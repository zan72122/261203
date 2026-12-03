// a08 — pose solver: FK spine/head, analytic 2-bone IK limbs, verlet tail, membrane pinning.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, clamp, sat, lerp } = A8;

  function Rig(model) {
    const B = model.B;
    this.m = model; this.B = B; this.NB = model.NB;
    this.wp = []; this.wq = [];
    for (let i = 0; i < model.NB; i++) { this.wp.push([0, 0, 0]); this.wq.push([0, 0, 0, 1]); }
    this.BQ = new Float32Array(model.NB * 4);
    this.BT = new Float32Array(model.NB * 4);
    this.mem = new Float32Array(14 * 3);
    this.memUp = new Float32Array(6);
    this.memPar = new Float32Array(8);
    const limb = (s, isArm) => {
      const L = model.limbDef(s, isArm);
      return { t: L.j[2].slice(), pole: [0, 1, 0], hd: L.d[2].slice(), hu: [0, 1, 0], curl: 0, l1: L.l[0], l2: L.l[1], reach: 1 };
    };
    this.pose = {
      rootP: [0, 0, 0], rootQ: [0, 0, 0, 1],
      spine: [Q.id(), Q.id(), Q.id(), Q.id()], // spine, chest, neck, head (local deltas)
      jaw: 0, tongue: 0,
      ear: [{ sw: 0, fold: 0 }, { sw: 0, fold: 0 }], // R, L
      lidU: [0, 0], lidL: [0, 0],
      arm: [limb(1, true), limb(-1, true)],
      leg: [limb(1, false), limb(-1, false)],
      billow: 0, flutter: 0,
    };
    // tail simulation points (base + TAIL_N)
    this.tail = [];
    for (let i = 0; i <= model.TAIL_N; i++) this.tail.push({ p: [-1.9 - model.TAIL_SEG * i, 0.2, 0], o: [-1.9 - model.TAIL_SEG * i, 0.2, 0] });
    this.tailShape = { droop: 0.5, curl: 0, side: 0, stiff: 0.25 }; // set by the animator
    this.tailInit = false;
    this.time = 0;
    this.restSpan = [0, 0];
    // reference membrane spans in the fully spread bind pose
    for (let si = 0; si < 2; si++) {
      const s = si ? -1 : 1, a = model.limbDef(s, true), l = model.limbDef(s, false), at = model.mem.attach[si];
      this.restSpan[si] = V.dist(a.j[2], at.S.p) * V.dist(l.j[2], at.H.p);
    }
  }

  Rig.prototype.bindToWorld = function (bone, p) {
    const b = this.m.bones[bone];
    return V.add(this.wp[bone], Q.rot(this.wq[bone], V.sub(p, b.pos)));
  };
  Rig.prototype.headPoint = function (local) {
    return this.bindToWorld(this.B.head, V.add(this.m.HJ, local));
  };
  Rig.prototype.headDir = function (local) {
    return Q.rot(this.wq[this.B.head], local);
  };

  function fkChild(rig, child, parent, delta) {
    const b = rig.m.bones;
    rig.wq[child] = Q.norm(Q.mul(rig.wq[parent], delta));
    rig.wp[child] = V.add(rig.wp[parent], Q.rot(rig.wq[parent], V.sub(b[child].pos, b[parent].pos)));
  }

  Rig.prototype.solveSpine = function () {
    const B = this.B, P = this.pose;
    this.wp[B.pelvis] = P.rootP.slice(); this.wq[B.pelvis] = Q.norm(P.rootQ);
    fkChild(this, B.spine, B.pelvis, P.spine[0]);
    fkChild(this, B.chest, B.spine, P.spine[1]);
    fkChild(this, B.neck, B.chest, P.spine[2]);
    fkChild(this, B.head, B.neck, P.spine[3]);
  };

  Rig.prototype.solve = function (dt) {
    const B = this.B, P = this.pose, m = this.m, bones = m.bones;
    this.time += dt;
    this.solveSpine();
    // jaw / tongue
    fkChild(this, B.jaw, B.head, Q.axis([0, 0, 1], -P.jaw));
    fkChild(this, B.tongue, B.jaw, Q.axis([0, 0, 1], P.tongue * 0.25));
    this.wp[B.tongue] = V.add(this.wp[B.tongue], Q.rot(this.wq[B.jaw], [P.tongue * 1.25, P.tongue * 0.12, 0]));
    // ears: swivel about their own long axis, fold back about the cross axis
    for (let i = 0; i < 2; i++) {
      const e = m.earInfo[i], pe = P.ear[i];
      const d = Q.mul(Q.axis(e.Sd, -pe.fold * (i ? 1 : 1)), Q.axis(e.U, pe.sw * (i ? -1 : 1)));
      fkChild(this, e.bone, B.head, d);
    }
    // eyelids
    for (const L of m.lidInfo) {
      const si = L.s > 0 ? 0 : 1;
      const a = L.upper ? P.lidU[si] * 1.27 : -P.lidL[si] * 0.5;
      fkChild(this, L.bone, B.head, Q.axis(L.Hx, a));
    }
    // limbs
    const bodyUp = Q.rot(this.wq[B.chest], [0, 1, 0]);
    for (let si = 0; si < 2; si++) {
      this.solveLimb(si ? B.armL : B.armR, B.chest, P.arm[si], bodyUp);
      this.solveLimb(si ? B.legL : B.legR, B.pelvis, P.leg[si], Q.rot(this.wq[B.pelvis], [0, 1, 0]));
    }
    this.solveTail(dt);
    // pack skinning uniforms
    for (let i = 0; i < this.NB; i++) {
      const q = this.wq[i], t = V.sub(this.wp[i], Q.rot(q, bones[i].pos));
      this.BQ[i * 4] = q[0]; this.BQ[i * 4 + 1] = q[1]; this.BQ[i * 4 + 2] = q[2]; this.BQ[i * 4 + 3] = q[3];
      this.BT[i * 4] = t[0]; this.BT[i * 4 + 1] = t[1]; this.BT[i * 4 + 2] = t[2]; this.BT[i * 4 + 3] = 0;
    }
    this.solveMembrane();
  };

  Rig.prototype.solveLimb = function (base, parent, L, bodyUp) {
    const bones = this.m.bones;
    const S = this.bindToWorld(parent, bones[base].pos);
    let d = V.sub(L.t, S), dist = V.len(d);
    const l1 = L.l1, l2 = L.l2;
    const maxR = (l1 + l2) * 0.985, minR = Math.abs(l1 - l2) + 0.25;
    const dn = dist > 1e-5 ? V.mul(d, 1 / dist) : [1, 0, 0];
    dist = clamp(dist, minR, maxR);
    const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    let pole = V.sub(L.pole, V.mul(dn, V.dot(L.pole, dn)));
    if (V.len(pole) < 1e-4) pole = V.sub(bodyUp, V.mul(dn, V.dot(bodyUp, dn)));
    pole = V.norm(pole);
    const E = V.add(V.mad(S, dn, a), V.mul(pole, h));
    const W = V.mad(S, dn, dist);
    const up = V.norm(V.add(V.mul(bodyUp, 0.8), V.mul(pole, -0.35)));
    this.wp[base] = S; this.wq[base] = Q.mul(Q.basis(V.sub(E, S), up), bones[base].bindQi);
    this.wp[base + 1] = E; this.wq[base + 1] = Q.mul(Q.basis(V.sub(W, E), up), bones[base + 1].bindQi);
    this.wp[base + 2] = W; this.wq[base + 2] = Q.mul(Q.basis(L.hd, L.hu), bones[base + 2].bindQi);
    // digits: one shared curl hinge across the knuckles
    const hb = bones[base + 2], fb = bones[base + 3];
    const sideAx = V.norm(V.cross(hb.dir, [0, 1, 0]));
    this.wp[base + 3] = V.add(W, Q.rot(this.wq[base + 2], V.sub(fb.pos, hb.pos)));
    this.wq[base + 3] = Q.mul(this.wq[base + 2], Q.axis(sideAx, -L.curl * 1.35));
    L.E = E; L.W = W; L.S = S;
  };

  // The tail is a soft chain: each joint is pulled toward a posed target (droop/curl) and lags behind motion.
  Rig.prototype.solveTail = function (dt) {
    const m = this.m, B = this.B, n = m.TAIL_N, seg = m.TAIL_SEG, ts = this.tailShape;
    const pq = this.wq[B.pelvis];
    const base = this.bindToWorld(B.pelvis, m.bones[B.tail0].pos);
    // target shape built by accumulating pitch/yaw per joint in pelvis space
    const tgt = [base];
    let dir = Q.rot(pq, [-1, 0, 0]);
    const lat = Q.rot(pq, [0, 0, 1]);
    if (ts.pose) {
      // an explicit pose (the tail is holding something): a start direction, then a bend at every joint,
      // integrated in a moving frame so that a steady bend winds into a clean coil.
      // pit curls toward `up`; yaw swings toward the side the coil faces (dir × up).
      const tp = ts.pose;
      let T = V.norm(tp.dir), N = V.tangent(tp.up, T), B = V.cross(T, N);
      for (let i = 0; i < n; i++) {
        const yw = tp.yaw ? tp.yaw[i] || 0 : 0, pt = tp.pit ? tp.pit[i] || 0 : 0;
        if (yw) { const q = Q.axis(N, -yw); T = Q.rot(q, T); B = Q.rot(q, B); }
        if (pt) { const q = Q.axis(B, pt); T = Q.rot(q, T); N = Q.rot(q, N); }
        tgt.push(V.mad(tgt[i], T, seg));
      }
    } else
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      // droop toward gravity, curl about the lateral axis, sway sideways
      dir = V.norm(V.add(dir, [0, -ts.droop * (0.25 + 0.2 * f), 0]));
      if (ts.curl) dir = Q.rot(Q.axis(lat, ts.curl * (0.12 + 0.5 * f)), dir);
      if (ts.side) dir = V.norm(V.add(dir, V.mul(lat, ts.side * (0.1 + 0.3 * f))));
      tgt.push(V.mad(tgt[i], dir, seg));
    }
    if (!this.tailInit) {
      for (let i = 0; i <= n; i++) { this.tail[i].p = tgt[i].slice(); this.tail[i].o = tgt[i].slice(); }
      this.tailInit = true;
    }
    const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.012)));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      this.tail[0].p = base.slice(); this.tail[0].o = base.slice();
      for (let i = 1; i <= n; i++) {
        const t = this.tail[i];
        const vel = V.mul(V.sub(t.p, t.o), 0.9);
        t.o = t.p.slice();
        const k = sat((ts.stiff + 0.1 * (1 - i / n)) * h * 60);
        let np = V.add(t.p, vel);
        np[1] -= 30 * h * h * (1 - ts.stiff);
        np = V.lerp(np, tgt[i], k);
        t.p = np;
      }
      for (let it = 0; it < 2; it++)
        for (let i = 1; i <= n; i++) {
          const a = this.tail[i - 1].p, b = this.tail[i].p;
          const d = V.sub(b, a), l = V.len(d) || 1e-5;
          this.tail[i].p = V.mad(a, d, seg / l);
        }
      if (this.tailCollide) for (let i = 1; i <= n; i++) this.tailCollide(this.tail[i].p, 0.9);
    }
    // the "up" of each tail bone is carried along the chain, so even a full coil never twists the skin
    let up = Q.rot(pq, [0, 1, 0]);
    for (let i = 0; i < n; i++) {
      const d = V.sub(this.tail[i + 1].p, this.tail[i].p), dn = V.norm(d);
      const u2 = V.sub(up, V.mul(dn, V.dot(up, dn)));
      if (V.len(u2) > 0.05) up = V.norm(u2);
      this.wp[B.tail0 + i] = this.tail[i].p.slice();
      this.wq[B.tail0 + i] = Q.mul(Q.basis(d, up), m.bones[B.tail0 + i].bindQi);
    }
  };
  Rig.prototype.resetTail = function () { this.tailInit = false; };

  Rig.prototype.solveMembrane = function () {
    const m = this.m, B = this.B, P = this.pose;
    for (let si = 0; si < 2; si++) {
      const at = m.mem.attach[si], arm = P.arm[si], leg = P.leg[si], s = si ? -1 : 1;
      const Sx = this.bindToWorld(at.S.b, at.S.p), H = this.bindToWorld(at.H.b, at.H.p), Bmid = this.bindToWorld(at.Bm.b, at.Bm.p);
      // outer corners sit on the little-finger side of the wrist and on the ankle
      const hq = this.wq[(si ? B.armL : B.armR) + 2], fq = this.wq[(si ? B.legL : B.legR) + 2];
      const E = arm.E, K = leg.E, fold = P.memFold || 0;
      // at rest the patagium gathers into a loose fold from elbow to knee instead of following the paws
      const W = V.lerp(V.add(arm.W, Q.rot(hq, [0.25, -0.05, 0.25 * s])), V.lerp(E, arm.W, 0.22), fold);
      const A = V.lerp(V.add(leg.W, Q.rot(fq, [-0.2, -0.05, 0.2 * s])), V.lerp(K, leg.W, 0.3), fold);
      const ctl = V.sub(V.mul(Bmid, 2), V.mul(V.add(Sx, H), 0.5));
      const o = si * 21, pts = [Sx, E, W, H, K, A, ctl];
      for (let i = 0; i < 7; i++) { this.mem[o + i * 3] = pts[i][0]; this.mem[o + i * 3 + 1] = pts[i][1]; this.mem[o + i * 3 + 2] = pts[i][2]; }
      // dorsal direction of the sheet
      let up = V.cross(V.sub(W, H), V.sub(A, Sx));
      up = V.norm(V.mul(up, -s));
      const bu = Q.rot(this.wq[B.spine], [0, 1, 0]);
      if (V.dot(up, bu) < 0.15) up = V.norm(V.add(up, V.mul(bu, 0.6 - V.dot(up, bu))));
      this.memUp[si * 3] = up[0]; this.memUp[si * 3 + 1] = up[1]; this.memUp[si * 3 + 2] = up[2];
      const span = V.dist(W, Sx) * V.dist(A, H);
      const taut = sat((span / this.restSpan[si] - 0.25) / 0.6) * (1 - fold);
      const slack = (1 - taut);
      this.memPar[si * 4] = slack * 0.75;
      this.memPar[si * 4 + 1] = P.billow * taut;
      this.memPar[si * 4 + 2] = P.flutter * taut;
      this.memPar[si * 4 + 3] = this.time;
      this['taut' + si] = taut;
    }
  };

  A8.Rig = Rig;
})();
