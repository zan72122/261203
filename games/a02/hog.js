// a02: the hedgehog — procedural geometry + drawing. Everything here exists only for this one animal.
'use strict';
(function () {
  const A = window.A02, M = A.M, G = A.G, Mesh = A.Mesh, S = A.SH;
  const Hog = (A.Hog = {});
  const PI = Math.PI;

  // body proportions (1 unit ~ 16cm): half-length, half-height, half-width, ball radius
  const DIM = (Hog.DIM = [0.50, 0.30, 0.35, 0.365]);
  const LH = 0.47;             // head length
  const SPINE_LEN = 0.118, SPINE_W = 0.0086;
  Hog.SPINE_LEN = SPINE_LEN;
  const HIPS = (Hog.HIPS = [[0.22, -0.15, 0.15], [0.22, -0.15, -0.15], [-0.25, -0.14, 0.19], [-0.25, -0.14, -0.19]]);
  Hog.FEET_REST = [[0.29, 0, 0.17], [0.29, 0, -0.17], [-0.27, 0, 0.215], [-0.27, 0, -0.215]];

  // rest cap rim (must mirror GLSL thetaMax at curl 0, hood 0)
  function theta0(phi) {
    const cp = Math.cos(phi), side = 1.80, front = 1.00, rear = 2.10;
    return cp > 0 ? M.lerp(side, front, Math.pow(cp, 1.7)) : M.lerp(side, rear, Math.pow(-cp, 1.4));
  }
  Hog.theta0 = theta0;

  // ---- head surface (head-local: +x to nose, +y up, +z right) ----
  const PROF = [
    [0.00, 0.172, 0.202, 0.000],
    [0.18, 0.170, 0.200, 0.000],
    [0.36, 0.152, 0.180, -0.004],
    [0.52, 0.120, 0.134, -0.012],
    [0.68, 0.082, 0.086, -0.021],
    [0.82, 0.054, 0.056, -0.024],
    [0.93, 0.037, 0.039, -0.018],
    [1.00, 0.024, 0.027, -0.010]];
  function headPt(t, psi, sc) {
    const r = M.spline(PROF, t), s = Math.sin(psi), c = Math.cos(psi); sc = sc || 1;
    const yy = (s > 0 ? s * r[0] : s * r[0] * 0.80) * sc;
    return [LH * t, r[2] + yy, c * r[1] * (1 - 0.12 * Math.max(-s, 0)) * sc];
  }
  function headFrame(t, psi) {
    const p = headPt(t, psi), e = 0.004;
    const dt = M.sub(headPt(Math.min(t + e, 1), psi), headPt(Math.max(t - e, 0), psi));
    const dp = M.sub(headPt(t, psi + e), headPt(t, psi - e));
    const n = M.norm(M.cross(dt, dp));
    return { p, n, fwd: M.norm(dt) };
  }
  Hog.headPt = headPt;
  const EYE_T = 0.53, EYE_PSI = 0.56, EYE_R = 0.039;
  const EAR_T = 0.335, EAR_PSI = 0.74, EAR_R = 0.088;
  const JAW_PSI0 = 0.40, JAW_T0 = 0.50, JAW_T1 = 0.945;
  const JAW_HINGE = [LH * 0.50, -0.055, 0];

  function faceColor(t, psi) {
    const s = Math.sin(psi);
    let c = [0.87, 0.83, 0.74];
    const mask = M.smooth(0.40, 0.75, t) * M.smooth(-0.75, 0.05, s);
    c = M.mix3(c, [0.64, 0.50, 0.37], mask * 0.62);
    c = M.mix3(c, [0.36, 0.25, 0.19], M.smooth(0.86, 0.99, t) * M.smooth(-0.7, 0.1, s));
    const fore = M.smooth(0.42, 0.12, t) * M.smooth(0.2, 0.9, s);
    c = M.mix3(c, [0.70, 0.60, 0.48], fore * 0.6);
    return c;
  }

  let P = {}, B = {};

  Hog.init = function () {
    const gl = G.gl, rnd = M.rng(20261203);
    // programs (main + shadow variants)
    const mk = (vs, fs) => ({ main: G.program(vs, fs, ''), shadow: G.program(vs, fs, '#define SHADOW\n') });
    P.spine = mk(S.SPINE_VS, S.SPINE_FS);
    P.body = mk(S.BODY_VS, S.BODY_FS);
    P.bfur = mk(S.BFUR_VS, S.FUR_FS);
    P.rfur = mk(S.RFUR_VS, S.FUR_FS);
    P.rigid = mk(S.RIGID_VS, S.RIGID_FS);
    Hog.P = P;

    // ribbon base shapes: [t, side, widthFactor] triangles
    const ribbon = (levels) => {
      const v = [];
      for (let i = 0; i < levels.length - 1; i++) {
        const a = levels[i], b = levels[i + 1];
        if (b[1] <= 0) { v.push(a[0], -1, a[1], a[0], 1, a[1], b[0], 0, 0); }
        else v.push(a[0], -1, a[1], a[0], 1, a[1], b[0], -1, b[1], a[0], 1, a[1], b[0], 1, b[1], b[0], -1, b[1]);
      }
      return { buf: G.buffer(new Float32Array(v)), n: v.length / 3 };
    };
    B.spineRib = ribbon([[0, 0.55], [0.10, 1.0], [0.62, 0.80], [1, 0]]);
    B.furRib = ribbon([[0, 1.0], [0.5, 0.8], [1, 0]]);

    // ---- spines: jittered golden-angle lattice on the rest cap ----
    {
      const N = 7000, arr = [], ga = PI * (3 - Math.sqrt(5));
      const cmin = Math.cos(2.12);
      for (let i = 0; i < N; i++) {
        const cz = 1 - (i + 0.5) / N * (1 - cmin);
        let th = Math.acos(cz) + (rnd() - 0.5) * 0.02, ph = i * ga + (rnd() - 0.5) * 0.12;
        ph = Math.atan2(Math.sin(ph), Math.cos(ph));
        const t0 = theta0(ph); if (th > t0) continue;
        const f = th / t0;
        const white = rnd() < 0.16 ? 0.0 : (0.8 + rnd() * 0.2);
        arr.push(f, ph, 0.82 + rnd() * 0.36, white, rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
      }
      B.spineInst = G.buffer(new Float32Array(arr)); B.spineN = arr.length / 8;
    }
    // ---- mantle skin + underbody grids ----
    {
      const v = [], idx = []; let base = 0;
      const grid = (nu, nv, kind, fmax) => {
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) v.push(j / nv * fmax, i / nu * PI * 2 - PI, kind);
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
        base += (nu + 1) * (nv + 1);
      };
      grid(56, 22, 0, 1.0); grid(48, 26, 1, 1.0);
      B.bodyV = G.buffer(new Float32Array(v)); B.bodyI = G.buffer(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER); B.bodyN = idx.length;
    }
    // ---- belly / skirt fur ----
    {
      const arr = []; let n = 0;
      while (n < 24000) {
        const cz = rnd() * 2 - 1, th = Math.acos(cz), ph = rnd() * PI * 2 - PI;
        const t0 = theta0(ph);
        if (th < t0 * 0.90) continue;
        if (cz < -0.86 && rnd() < 0.7) continue;        // bottom of belly is rarely seen
        arr.push(th, ph, 0.040 + rnd() * 0.034, rnd(), rnd() * 2 - 1, rnd() * 2 - 1, rnd(), 0.0036 + rnd() * 0.002);
        n++;
      }
      B.bfurInst = G.buffer(new Float32Array(arr)); B.bfurN = n;
    }
    // ---- head mesh ----
    {
      const m = Mesh.grid(32, 30, (u, v) => {
        const psi = u * PI * 2, t = v, p = headPt(t, psi), fc = faceColor(t, psi);
        return { p, c: [fc[0] * 0.66, fc[1] * 0.61, fc[2] * 0.55, 0.25], w: [0, M.smooth(0.55, 1.0, t)] };
      }, { wrapU: true, flip: true });
      // mouth roof patch (shown only when the jaw swings down)
      const roof = Mesh.grid(8, 8, (u, v) => {
        const psi = PI + JAW_PSI0 + 0.16 + u * (PI - 2 * JAW_PSI0 - 0.32), t = 0.60 + v * 0.31;
        return { p: headPt(t, psi, 1.012), c: [0.42, 0.15, 0.15, 0.3], w: [0, M.smooth(0.55, 1.0, t)] };
      }, { flip: true });
      B.head = Mesh.build.apply(null, Object.values(Mesh.merge([m, roof])));
    }
    // ---- jaw mesh (rotates about hinge) ----
    {
      const outer = Mesh.grid(12, 12, (u, v) => {
        const psi = PI + JAW_PSI0 + u * (PI - 2 * JAW_PSI0), t = JAW_T0 + v * (JAW_T1 - JAW_T0);
        const sc = 1.05 * (1 - 0.5 * M.smooth(0.85, 1.0, v));
        const p = headPt(t, psi, sc);
        if (v > 0.999) { p[2] *= 0.3; }
        return { p, c: [0.82, 0.77, 0.70, 0.2], w: [1, 0] };
      }, { flip: true });
      const lid = Mesh.grid(8, 12, (u, v) => {
        const t = JAW_T0 + v * (JAW_T1 - JAW_T0), sc = 1.05 * (1 - 0.5 * M.smooth(0.85, 1.0, v));
        const a = headPt(t, PI + JAW_PSI0, sc), b = headPt(t, 2 * PI - JAW_PSI0, sc);
        const p = M.mix3(a, b, u); p[1] += 0.006 * Math.sin(u * PI) - 0.004;
        const tongue = M.smooth(0.0, 0.3, Math.sin(u * PI)) * M.smooth(0.15, 0.4, v);
        return { p, n: [0, 1, 0], c: M.mix3([0.40, 0.14, 0.15], [0.90, 0.48, 0.50], tongue).concat([0.15]), w: [1, 0] };
      });
      B.jaw = Mesh.build.apply(null, Object.values(Mesh.merge([outer, lid])));
    }
    // ---- nose (baked in head-local so it sniffs with the snout) ----
    {
      const C = [LH * 1.0 + 0.010, PROF[7][3] + 0.004, 0], R = [0.036, 0.031, 0.038];
      const m = Mesh.grid(20, 14, (u, v) => {
        const th = v * PI, ph = u * PI * 2, s = Math.sin(th), d = [s * Math.cos(ph), Math.cos(th), s * Math.sin(ph)];
        const p = [C[0] + d[0] * R[0], C[1] + d[1] * R[1], C[2] + d[2] * R[2]];
        const nl = Math.max(M.dot(d, M.norm([0.72, 0.02, 0.69])), M.dot(d, M.norm([0.72, 0.02, -0.69])));
        const dark = M.smooth(0.93, 0.975, nl);
        const col = M.mix3([0.050, 0.034, 0.032], [0.008, 0.006, 0.006], dark);
        return { p, n: M.norm([d[0] / R[0], d[1] / R[1], d[2] / R[2]]), c: col.concat([dark * 0.5]), w: [0, 1] };
      });
      B.nose = Mesh.build(m.verts, m.idx);
    }
    // ---- unit meshes ----
    { const m = Mesh.sphere(24, 16); B.sphere = Mesh.build(m.verts, m.idx); }
    {
      const m = Mesh.grid(12, 4, (u, v) => { const a = u * PI * 2, r = 1 - 0.3 * v; return { p: [Math.cos(a) * r, v, Math.sin(a) * r] }; }, { wrapU: true, flip: true });
      B.cone = Mesh.build(m.verts, m.idx);
    }
    // paw: palm + 4 toes, paw-local (+x toes forward, y up, sits on y=0)
    {
      const parts = [];
      const ell = (c, r, col) => Mesh.grid(10, 8, (u, v) => {
        const th = v * PI, ph = u * PI * 2, s = Math.sin(th), d = [s * Math.cos(ph), Math.cos(th), s * Math.sin(ph)];
        return { p: [c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]], n: M.norm([d[0] / r[0], d[1] / r[1], d[2] / r[2]]), c: col };
      });
      parts.push(ell([0.0, 0.016, 0], [0.036, 0.017, 0.027], [0.80, 0.58, 0.53, 0]));
      for (let k = 0; k < 4; k++) {
        const a = (k - 1.5) * 0.36;
        parts.push(ell([0.034 * Math.cos(a) + 0.006, 0.010, 0.036 * Math.sin(a)], [0.018, 0.009, 0.0078], [0.82, 0.61, 0.56, 0]));
        parts.push(ell([0.052 * Math.cos(a) + 0.006, 0.006, 0.054 * Math.sin(a)], [0.007, 0.004, 0.0035], [0.86, 0.82, 0.74, 0]));
      }
      const m = Mesh.merge(parts); B.paw = Mesh.build(m.verts, m.idx);
    }
    // ear: shallow cup, ear-local (z = facing, y = up)
    {
      const m = Mesh.grid(18, 6, (u, v) => {
        const a = u * PI * 2, r = v;
        const p = [EAR_R * r * Math.cos(a), EAR_R * r * Math.sin(a) * 1.08, -0.020 * (1 - r * r) + 0.004 * r * r];
        const col = M.mix3([0.62, 0.40, 0.36], [0.40, 0.28, 0.23], M.smooth(0.6, 1.0, r));
        return { p, c: col.concat([0.25 * (1 - r)]) };
      }, { wrapU: true });
      B.ear = Mesh.build(m.verts, m.idx);
    }
    // ---- face fur ----
    {
      const arr = []; let n = 0;
      const eyeC = [headFrame(EYE_T, EYE_PSI).p, headFrame(EYE_T, PI - EYE_PSI).p];
      const push = (root, len, dir, wid, nrm, rw, col, sw) => { arr.push(root[0], root[1], root[2], len, dir[0], dir[1], dir[2], wid, nrm[0], nrm[1], nrm[2], rw, col[0], col[1], col[2], sw); n++; };
      let guard = 0;
      while (n < 17000 && guard++ < 400000) {
        const t = 0.10 + Math.pow(rnd(), 0.8) * 0.885, psi = rnd() * PI * 2;
        const r = M.spline(PROF, t); if (rnd() > (r[0] + r[1]) / 0.38 + 0.12) continue;
        const s = Math.sin(psi);
        const inJaw = (psi > PI + JAW_PSI0 + 0.05 && psi < 2 * PI - JAW_PSI0 - 0.05 && t > JAW_T0 + 0.02 && t < JAW_T1);
        if (inJaw) continue;
        const fr = headFrame(t, psi);
        const de = Math.min(M.len(M.sub(fr.p, eyeC[0])), M.len(M.sub(fr.p, eyeC[1])));
        if (de < EYE_R * 0.86) continue;
        let col = faceColor(t, psi);
        const rim = 1 - M.smooth(EYE_R * 0.9, EYE_R * 1.35, de);
        col = M.mix3(col, [0.34, 0.25, 0.19], rim * 0.55);
        const back = M.mul(fr.fwd, -1), bt = M.cross(fr.n, back);
        const el = M.lerp(0.26, 0.62, M.smooth(0.9, 0.3, t)) + (rnd() - 0.5) * 0.2;
        const j = (rnd() - 0.5) * 0.9;
        let dir = M.norm(M.add(M.add(M.mul(back, Math.cos(el)), M.mul(fr.n, Math.sin(el))), M.mul(bt, j)));
        if (s < -0.2) dir = M.norm(M.add(dir, [0, -0.25, 0]));
        let len = M.lerp(0.013, 0.058, M.smooth(0.97, 0.30, t)) * (0.75 + rnd() * 0.5) * (1 - 0.5 * rim);
        const wid = M.lerp(0.0024, 0.0040, M.smooth(0.95, 0.4, t));
        push(fr.p, len, dir, wid, fr.n, rnd(), col, M.smooth(0.55, 1.0, t));
      }
      // jaw / chin fur
      let nj = 0;
      while (nj < 1800) {
        const u = rnd(), v = rnd();
        const psi = PI + JAW_PSI0 + u * (PI - 2 * JAW_PSI0), t = JAW_T0 + v * (JAW_T1 - JAW_T0);
        const sc = 1.05 * (1 - 0.5 * M.smooth(0.85, 1.0, v)), e = 0.004;
        const p = headPt(t, psi, sc);
        const dt = M.sub(headPt(t + e, psi, sc), headPt(t - e, psi, sc)), dp = M.sub(headPt(t, psi + e, sc), headPt(t, psi - e, sc));
        const nn = M.norm(M.cross(dt, dp)), back = M.norm(M.mul(dt, -1));
        const dir = M.norm(M.add(M.add(M.mul(back, 0.85), M.mul(nn, 0.45)), [0, -0.2, (rnd() - 0.5) * 0.5]));
        push(p, 0.022 + rnd() * 0.022, dir, 0.0034, nn, rnd() + 2, [0.87, 0.83, 0.75], 0);
        nj++;
      }
      // ear-edge tufts
      B.rfurInst = G.buffer(new Float32Array(arr)); B.rfurN = n;
      // whiskers
      const wa = []; let wn = 0;
      for (let side = -1; side <= 1; side += 2) for (let k = 0; k < 8; k++) {
        const t = 0.80 + rnd() * 0.12, psi0 = -0.45 + rnd() * 0.75, psi = side > 0 ? psi0 : PI - psi0;
        const fr = headFrame(t, psi);
        const dir = M.norm([-0.25 + rnd() * 0.5, -0.05 + (rnd() - 0.4) * 0.6, side * (0.9 + rnd() * 0.3)]);
        wa.push(fr.p[0], fr.p[1], fr.p[2], 0.09 + rnd() * 0.11, dir[0], dir[1], dir[2], 0.0021, fr.n[0], fr.n[1], fr.n[2], rnd(), 0.20, 0.15, 0.12, 1.0); wn++;
      }
      B.whInst = G.buffer(new Float32Array(wa)); B.whN = wn;
    }
    // precomputed feature frames
    Hog.eyeFrames = [headFrame(EYE_T, EYE_PSI), headFrame(EYE_T, PI - EYE_PSI)];
    Hog.earFrames = [headFrame(EAR_T, EAR_PSI), headFrame(EAR_T, PI - EAR_PSI)];
  };

  // ---- pose -> matrices ----
  Hog.defaultPose = () => ({
    pos: [0, 0], yaw: -0.5, bodyY: 0.285, pitch: 0, roll: 0, ballQ: M.qIdent(),
    curl: 0, erect: 0.08, hood: 0, splat: 0, breath: 0,
    headYaw: 0, headPitch: -0.1, headRoll: 0, sniff: 0, jaw: 0, blink: 0, squint: 0, ear: [0, 0],
    feet: null, touches: [[0, 1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0]],
  });
  Hog.matrices = function (pose) {
    const c = pose.curl;
    const root = M.mmulN(M.trans(pose.pos[0], pose.bodyY, pose.pos[1]), M.qMat(pose.ballQ), M.rotY(pose.yaw));
    const body = M.mmulN(root, M.rotZ(pose.pitch), M.rotX(pose.roll));
    const J = M.mix3([0.305, -0.045, 0], [0.13, 0.02, 0], c);
    const hs = M.lerp(1, 0.86, c);
    const hp = M.lerp(pose.headPitch, -1.92, M.smooth(0, 1, c));
    const head = M.mmulN(body, M.trans(J[0], J[1], J[2]), M.rotY(pose.headYaw * (1 - c)), M.rotZ(hp), M.rotX(pose.headRoll * (1 - c)), M.scale(hs, hs, hs));
    return { root, body, head, hs };
  };
  Hog.noseWorld = function (pose) { const m = Hog.matrices(pose); return M.tp(m.head, [LH + 0.03, -0.01, 0]); };
  Hog.mouthWorld = function (pose) { const m = Hog.matrices(pose); return M.tp(m.head, [LH * 0.93, -0.055, 0]); };

  function tubeMat(a, b, r) {
    const d = M.sub(b, a), l = M.len(d) || 1e-4, y = M.mul(d, 1 / l);
    let x = M.cross(y, [0, 0, 1]); if (M.len(x) < 1e-3) x = [1, 0, 0]; x = M.norm(x);
    const z = M.cross(x, y), m = M.ident();
    m[0] = x[0] * r; m[1] = x[1] * r; m[2] = x[2] * r;
    m[4] = d[0]; m[5] = d[1]; m[6] = d[2];
    m[8] = z[0] * r; m[9] = z[1] * r; m[10] = z[2] * r;
    m[12] = a[0]; m[13] = a[1]; m[14] = a[2];
    return m;
  }
  function basisMat(o, x, y, z, s) {
    const m = M.ident();
    m[0] = x[0] * s; m[1] = x[1] * s; m[2] = x[2] * s; m[4] = y[0] * s; m[5] = y[1] * s; m[6] = y[2] * s;
    m[8] = z[0] * s; m[9] = z[1] * s; m[10] = z[2] * s; m[12] = o[0]; m[13] = o[1]; m[14] = o[2];
    return m;
  }

  const MSTRIDE = Mesh.STRIDE * 4;
  function drawMesh(mesh, model, tint, mat, extra) {
    const gl = G.gl;
    G.attribs([
      { buf: mesh.vb, name: 'aPos', size: 3, stride: MSTRIDE, offset: 0 },
      { buf: mesh.vb, name: 'aNrm', size: 3, stride: MSTRIDE, offset: 12 },
      { buf: mesh.vb, name: 'aCol', size: 4, stride: MSTRIDE, offset: 24 },
      { buf: mesh.vb, name: 'aW', size: 2, stride: MSTRIDE, offset: 40 }]);
    G.set('uModel', model); G.set('uNM', M.nrmMat(model));
    G.set('uTint', tint || [1, 1, 1, 1]); G.set('uMat', mat || [0.1, 0.3, 0, 0]);
    if (extra) G.sets(extra);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
    gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0);
  }
  Hog.drawMesh = drawMesh;
  Hog.B_sphere = () => B.sphere;
  Hog.tubeMat = tubeMat;

  // pass: 'main' | 'shadow'; setCommon(prog) binds camera/light uniforms
  Hog.draw = function (pass, pose, setCommon) {
    const gl = G.gl, mats = Hog.matrices(pose), c = pose.curl;
    const bodyU = { uCurl: c, uHood: pose.hood, uSplat: pose.splat, uBreath: pose.breath, uDim: DIM, uBody: mats.body };
    const use = (p) => { G.use(p[pass]); setCommon(); };

    // skin + underbody
    use(P.body); G.sets(bodyU);
    G.attribs([{ buf: B.bodyV, name: 'aP', size: 3 }]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B.bodyI);
    gl.drawElements(gl.TRIANGLES, B.bodyN, gl.UNSIGNED_SHORT, 0);

    // rigid parts
    use(P.rigid);
    G.sets({ uJawHinge: JAW_HINGE, uJaw: 0, uSniff: 0, uLid: [2, -2, 0, 0], uLidCol: [0.8, 0.7, 0.6] });
    // legs + paws
    const feet = pose.feet, fold = M.smooth(0.15, 0.85, c);
    for (let i = 0; i < 4; i++) {
      const hipL = HIPS[i], side = hipL[2] > 0 ? 1 : -1, front = i < 2;
      const hip = M.tp(mats.body, [hipL[0] * (1 - 0.35 * fold), hipL[1], hipL[2] * (1 - 0.4 * fold)]);
      let foot = feet ? feet[i].slice() : M.tp(mats.root, [Hog.FEET_REST[i][0], -pose.bodyY, Hog.FEET_REST[i][2]]);
      const tuck = M.tp(mats.body, [front ? 0.10 : -0.06, -0.26, side * 0.07]);
      foot = M.mix3(foot, tuck, fold);
      const fy = pose.yaw + (feet && feet[i][3] !== undefined ? 0 : 0);
      const fwd = M.td(mats.root, [1, 0, 0]);
      const ankle = [foot[0] - fwd[0] * 0.02, foot[1] + 0.03, foot[2] - fwd[2] * 0.02];
      const mid = M.mix3(hip, ankle, 0.5);
      const knee = [mid[0] + fwd[0] * (front ? 0.02 : -0.04), mid[1] + 0.01, mid[2] + fwd[2] * (front ? 0.02 : -0.04)];
      drawMesh(B.cone, tubeMat(hip, knee, 0.050), [0.66, 0.60, 0.50, 1], [0.03, 0.9, 0.0, 0]);
      drawMesh(B.cone, tubeMat(knee, ankle, 0.021), [0.74, 0.58, 0.52, 1], [0.05, 0.9, 0.1, 0]);
      const ps = M.lerp(1, 0.75, fold);
      const pm = M.mmulN(M.trans(foot[0], foot[1], foot[2]), M.qMat(M.qSlerp(M.qIdent(), pose.ballQ, fold)), M.rotY(pose.yaw + (front ? 0 : 0) + side * -0.12), M.rotZ((feet && feet[i][4]) || 0), M.scale(front ? ps : ps * 1.12, ps, ps));
      drawMesh(B.paw, pm, [1, 1, 1, 1], [0.12, 0.5, 0.25, 0]);
    }
    // head
    G.sets({ uJaw: pose.jaw * 0.50, uSniff: pose.sniff });
    drawMesh(B.head, mats.head, [1, 1, 1, 1], [0.03, 0.8, 0.0, 0]);
    drawMesh(B.jaw, mats.head, [1, 1, 1, 1], [0.10, 0.6, 0.1, 0]);
    drawMesh(B.nose, mats.head, [1, 1, 1, 1], [0.55, 0.0, 0.0, 2]);
    G.sets({ uJaw: 0, uSniff: 0 });
    // eyes
    for (let k = 0; k < 2; k++) {
      const fr = Hog.eyeFrames[k], zl = fr.n, xl = M.norm(M.sub([1, 0, 0], M.mul(zl, zl[0]))), yl = M.cross(zl, xl);
      const cpos = M.sub(fr.p, M.mul(zl, EYE_R * 0.30));
      const em = M.mmul(mats.head, basisMat(cpos, xl, yl, zl, EYE_R));
      const b = pose.blink, sq = pose.squint;
      drawMesh(B.sphere, em, [0.012, 0.008, 0.007, 1], [0.95, 0, 0, 1], { uLid: [M.lerp(1.2, -0.12, b), M.lerp(-1.2, -0.18, b), sq, 0], uLidCol: [0.50, 0.38, 0.30] });
    }
    // ears
    for (let k = 0; k < 2; k++) {
      const fr = Hog.earFrames[k], side = k === 0 ? 1 : -1;
      const zl = M.norm(M.add(M.add(M.mul(fr.n, 0.75), [0.65, 0.0, 0]), [0, 0, side * 0.35]));
      const yl0 = M.norm(M.add([-0.30, 1, 0], [0, 0, side * 0.45]));
      const xl = M.norm(M.cross(yl0, zl)), yl = M.cross(zl, xl);
      const basePt = M.add(fr.p, M.mul(fr.n, 0.004));
      const tw = pose.ear[k] * 0.45 - c * 0.5;
      const em = M.mmulN(mats.head, basisMat(basePt, xl, yl, zl, 1), M.rotX(-0.15 + tw), M.trans(0, EAR_R * 0.80, 0));
      G.set('uTwo', 1);
      drawMesh(B.ear, em, [1, 1, 1, 1], [0.15, 0.6, 0.9, 0]);
      G.set('uTwo', 0);
    }

    // fur + spines (thin geometry)
    const rib = (base, inst, layout) => {
      const specs = [{ buf: base.buf, name: 'aQ', size: 3 }];
      for (const l of layout) specs.push({ buf: inst, name: l[0], size: 4, stride: layout.length * 16, offset: l[1], div: 1 });
      G.attribs(specs);
    };
    if (pass === 'main') {
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      use(P.rfur);
      G.sets({ uModel: mats.head, uJawHinge: JAW_HINGE, uJaw: pose.jaw * 0.50, uSniff: pose.sniff, uDroop: 0.10, uFurAO: 0.45 });
      rib(B.furRib, B.rfurInst, [['aI0', 0], ['aI1', 16], ['aI2', 32], ['aI3', 48]]);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, B.furRib.n, B.rfurN);
      G.sets({ uDroop: 0.22, uFurAO: 0.9 });
      rib(B.furRib, B.whInst, [['aI0', 0], ['aI1', 16], ['aI2', 32], ['aI3', 48]]);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, B.furRib.n, B.whN);

      use(P.bfur); G.sets(bodyU); G.set('uFurAO', 0.40);
      rib(B.furRib, B.bfurInst, [['aF0', 0], ['aF1', 16]]);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, B.furRib.n, B.bfurN);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    }
    use(P.spine); G.sets(bodyU);
    G.sets({ uErect: pose.erect, uSpineLen: SPINE_LEN, uSpineW: pass === 'shadow' ? SPINE_W * 1.5 : SPINE_W });
    const tv = new Float32Array(16); for (let i = 0; i < 4; i++) tv.set(pose.touches[i], i * 4);
    G.set('uTouch', tv);
    rib(B.spineRib, B.spineInst, [['aS0', 0], ['aS1', 16]]);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, B.spineRib.n, B.spineN);
  };
})();
