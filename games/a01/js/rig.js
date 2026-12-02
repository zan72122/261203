'use strict';
// ---- chipmunk skeleton: a position-based rig made only for this animal ----
// Bone frame convention: X = along the bone, Y = dorsal, Z = the animal's right side.
const Rig = (() => {
  const { add, sub, scl, dot, cross, norm, len, qmul, qrot, qaa, qX, qY, qZ, qlook, qbasis, mTRS, D2R, clamp } = M;
  const NB = 32;
  const B = { pelvis: 0, s1: 1, s2: 2, neck: 3, head: 4, earL: 5, earR: 6, tail: 7, armL: 14, armR: 18, legL: 22, legR: 26, whL: 30, whR: 31 };
  const LEN = [2.6, 2.8, 2.0, 1.3];      // pelvis->s1->s2->neck->head joint
  const ARM = [1.7, 1.8], LEG = [2.6, 2.7], FOOT = 2.3, KNUCK = 0.55;
  const SHOULDER = [1.6, -0.9, 1.25], HIP = [0.3, -0.4, 1.5], TAILBASE = [-2.1, 0.45, 0], TAILSEG = 1.5, NT = 7;
  const EAR = [-0.05, 0.98, 0.84], WHISK = [2.4, -0.22, 0.36];

  // "fours" = the neutral crouch on all four feet, also used as the bind pose
  const FOURS = () => ({
    pel: [-3.5, 3.6, 0],
    A: [16 * D2R, -8 * D2R, -12 * D2R, 10 * D2R, -8 * D2R],
    Y: [0, 0, 0, 0, 0], roll0: 0, rollH: 0,
  });

  function spine(lfPos, lfQ, pose) {
    const A = pose.A, Y = pose.Y, P = [], Q = [];
    let q = qmul(qmul(qY(-Y[0]), qZ(A[0])), qX(pose.roll0 || 0));
    let p = pose.pel.slice();
    for (let i = 0; i < 5; i++) {
      if (i > 0) { q = qmul(q, qmul(qY(-Y[i]), qZ(A[i] - A[i - 1]))); if (i === 4) q = qmul(q, qX(pose.rollH || 0)); }
      P.push(add(lfPos, qrot(lfQ, p))); Q.push(qmul(lfQ, q));
      if (i < 4) p = add(p, qrot(q, [LEN[i], 0, 0]));
    }
    return { P, Q };
  }

  // analytic two-bone IK. returns joint positions and the bend-plane normal
  function ik2(a, t, l1, l2, pole) {
    const d = sub(t, a), dl = len(d);
    const dir = dl > 1e-6 ? scl(d, 1 / dl) : [1, 0, 0];
    const dc = clamp(dl, Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.985);
    const aa = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc);
    const h = Math.sqrt(Math.max(l1 * l1 - aa * aa, 0));
    let po = sub(pole, scl(dir, dot(pole, dir)));
    if (len(po) < 1e-4) po = [0, 1, 0];
    po = norm(po);
    const mid = add(a, add(scl(dir, aa), scl(po, h)));
    const end = add(a, scl(dir, dc));
    return { mid, end, n: norm(cross(dir, po)) };
  }
  const frameXZ = (x, z) => { const X = norm(x); let Z = sub(z, scl(X, dot(z, X))); Z = norm(Z); return qbasis(X, cross(Z, X), Z); };

  function tailFrames(pts, q0) {
    let q = q0; const out = [];
    for (let i = 0; i < NT; i++) {
      const dir = norm(sub(pts[i + 1], pts[i])), cur = qrot(q, [1, 0, 0]);
      const ax = cross(cur, dir), s = len(ax), c = dot(cur, dir);
      if (s > 1e-6) q = qmul(qaa(scl(ax, 1 / s), Math.atan2(s, c)), q);
      out.push(q);
    }
    return out;
  }

  // S: { sp:{P,Q}, hand:[{p,fwd,up,curl,pole}x2], foot:[{toe,dir,up,curl,pole}x2], tailPts[8], ear:[l,r], whisk:[l,r], breath }
  // side index 0 = L (z<0), 1 = R (z>0)
  function build(S) {
    const W = S.W || (S.W = Array.from({ length: NB }, () => new Float32Array(16)));
    const sp = S.sp, J = S.J || (S.J = {});
    const br = 1 + (S.breath || 0);
    for (let i = 0; i < 5; i++) W[i] = mTRS(sp.P[i], sp.Q[i], (i === 1 || i === 2) ? [1, br, br] : null);
    // ears + whisker pads
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1;
      const ep = add(sp.P[4], qrot(sp.Q[4], [EAR[0], EAR[1], EAR[2] * sg]));
      const eq = qmul(sp.Q[4], qmul(qZ((S.ear ? S.ear[s] : 0)), qX(-sg * (S.earOut ? S.earOut[s] : 0))));
      W[B.earL + s] = mTRS(ep, eq);
      const wp = add(sp.P[4], qrot(sp.Q[4], [WHISK[0], WHISK[1], WHISK[2] * sg]));
      W[B.whL + s] = mTRS(wp, qmul(sp.Q[4], qY(sg * (S.whisk ? S.whisk[s] : 0))));
    }
    // tail
    const tq = tailFrames(S.tailPts, qmul(sp.Q[0], qY(Math.PI)));
    for (let i = 0; i < NT; i++) W[B.tail + i] = mTRS(S.tailPts[i], tq[i]);
    // limbs
    J.sh = []; J.el = []; J.wr = []; J.hip = []; J.kn = []; J.an = []; J.toe = []; J.handQ = []; J.footQ = [];
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1;
      // fore limb
      const h = S.hand[s];
      const sh = add(sp.P[2], qrot(sp.Q[2], [SHOULDER[0], SHOULDER[1], SHOULDER[2] * sg]));
      const ik = ik2(sh, h.p, ARM[0], ARM[1], h.pole);
      const b0 = B.armL + s * 4;
      W[b0] = mTRS(sh, frameXZ(sub(ik.mid, sh), ik.n));
      W[b0 + 1] = mTRS(ik.mid, frameXZ(sub(ik.end, ik.mid), ik.n));
      const hq = qlook(h.fwd, h.up);
      W[b0 + 2] = mTRS(ik.end, hq);
      W[b0 + 3] = mTRS(add(ik.end, qrot(hq, [KNUCK, 0, 0])), qmul(hq, qZ(-(h.curl || 0))));
      J.sh[s] = sh; J.el[s] = ik.mid; J.wr[s] = ik.end; J.handQ[s] = hq;
      // hind limb
      const f = S.foot[s];
      const hip = add(sp.P[0], qrot(sp.Q[0], [HIP[0], HIP[1], HIP[2] * sg]));
      const fd = norm(f.dir);
      const ank = sub(f.toe, scl(fd, FOOT));
      const ik3 = ik2(hip, ank, LEG[0], LEG[1], f.pole);
      const c0 = B.legL + s * 4;
      W[c0] = mTRS(hip, frameXZ(sub(ik3.mid, hip), ik3.n));
      W[c0 + 1] = mTRS(ik3.mid, frameXZ(sub(ik3.end, ik3.mid), ik3.n));
      const fq = qlook(fd, f.up);
      W[c0 + 2] = mTRS(ik3.end, fq);
      W[c0 + 3] = mTRS(add(ik3.end, qrot(fq, [FOOT, 0, 0])), qmul(fq, qZ(-(f.curl || 0))));
      J.hip[s] = hip; J.kn[s] = ik3.mid; J.an[s] = ik3.end; J.toe[s] = add(ik3.end, qrot(fq, [FOOT, 0, 0])); J.footQ[s] = fq;
    }
    return S;
  }

  // limb targets of the neutral crouch, expressed in the locomotion frame
  const foursLimbs = () => ({
    hand: [-1, 1].map(sg => ({ p: [2.9, 0.3, 1.35 * sg], fwd: [1, 0, 0.12 * sg], up: [0, 1, 0], curl: 0, pole: [-1, 0.1, 0.4 * sg] })),
    foot: [-1, 1].map(sg => ({ toe: [-1.6, 0.2, 1.85 * sg], dir: [Math.cos(20 * D2R), -Math.sin(20 * D2R), 0.12 * sg], up: [0, 1, 0], curl: -0.3, pole: [1, 0.2, 0.3 * sg] })),
  });
  const straightTail = (sp, up) => {
    const base = add(sp.P[0], qrot(sp.Q[0], TAILBASE));
    const dir = qrot(sp.Q[0], norm([-1, up || 0.15, 0]));
    return Array.from({ length: NT + 1 }, (_, i) => add(base, scl(dir, i * TAILSEG)));
  };
  function bindState() {
    const S = { sp: spine([0, 0, 0], [0, 0, 0, 1], FOURS()) };
    const l = foursLimbs(); S.hand = l.hand; S.foot = l.foot;
    S.tailPts = straightTail(S.sp);
    return build(S);
  }
  return { NB, B, LEN, ARM, LEG, FOOT, KNUCK, SHOULDER, HIP, TAILBASE, TAILSEG, NT, EAR, WHISK, FOURS, spine, ik2, build, foursLimbs, straightTail, bindState };
})();
