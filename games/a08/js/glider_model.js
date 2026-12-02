// a08 — procedural sugar glider: skeleton, lofted skin mesh, fur strand roots, patagium grid.
// Model space (bind pose = fully spread gliding posture): +X nose, +Y dorsal, +Z animal's right. Units: cm.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, clamp, sat, lerp, smooth, rng, noise3, fbm3, catmull } = A8;

  // ---------------- skeleton ----------------
  const B = {
    pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, jaw: 5, earR: 6, earL: 7, tail0: 8,
    armR: 16, armL: 20, legR: 24, legL: 28, lidUR: 32, lidUL: 33, lidLR: 34, lidLL: 35, tongue: 36,
  };
  const NB = 37;
  const TAIL_N = 8, TAIL_SEG = 2.35;
  const HJ = [11.2, 0.9, 0]; // head joint (skull base)
  const EYE_R = 0.86;
  const eyeLocal = (s) => [2.2, 0.62, 1.5 * s]; // head-local eye centre
  const eyeAxis = (s) => V.norm([0.6, 0.15, 0.78 * s]); // direction the eye looks
  const earBase = (s) => [0.1, 1.5, 1.6 * s];
  const earUp = (s) => V.norm([-0.14, 0.84, 0.52 * s]);
  const earFront = (s) => V.norm([0.85, 0.05, 0.52 * s]); // direction the open cup faces

  function limbDef(s, isArm) {
    if (isArm) {
      const S = [8.4, -0.5, 1.9 * s];
      const d1 = V.norm([0.5, -0.1, 0.86 * s]), d2 = V.norm([0.62, 0, 0.78 * s]), d3 = V.norm([0.8, 0, 0.6 * s]);
      const E = V.mad(S, d1, 3.0), W = V.mad(E, d2, 3.0), K = V.mad(W, d3, 0.85), T = V.mad(K, d3, 1.05);
      return { j: [S, E, W, K, T], d: [d1, d2, d3, d3], l: [3.0, 3.0, 0.85, 1.05] };
    }
    const H = [0.4, -0.6, 1.9 * s];
    const d1 = V.norm([-0.35, -0.1, 0.93 * s]), d2 = V.norm([-0.7, 0, 0.71 * s]), d3 = V.norm([-0.85, 0, 0.53 * s]);
    const Kn = V.mad(H, d1, 3.4), A = V.mad(Kn, d2, 3.6), K = V.mad(A, d3, 1.15), T = V.mad(K, d3, 1.15);
    return { j: [H, Kn, A, K, T], d: [d1, d2, d3, d3], l: [3.4, 3.6, 1.15, 1.15] };
  }

  function buildSkeleton() {
    const bones = new Array(NB);
    const set = (i, name, parent, pos, dir, up) => {
      bones[i] = { i, name, parent, pos, dir: dir || [1, 0, 0], up: up || [0, 1, 0] };
    };
    set(B.pelvis, 'pelvis', -1, [0, 0, 0]);
    set(B.spine, 'spine', B.pelvis, [3.2, 0.05, 0]);
    set(B.chest, 'chest', B.spine, [6.4, 0.1, 0]);
    set(B.neck, 'neck', B.chest, [9.6, 0.45, 0]);
    set(B.head, 'head', B.neck, HJ);
    set(B.jaw, 'jaw', B.head, V.add(HJ, [1.7, -0.62, 0]));
    set(B.earR, 'earR', B.head, V.add(HJ, earBase(1)), earUp(1), earFront(1));
    set(B.earL, 'earL', B.head, V.add(HJ, earBase(-1)), earUp(-1), earFront(-1));
    for (let i = 0; i < TAIL_N; i++) set(B.tail0 + i, 'tail' + i, i ? B.tail0 + i - 1 : B.pelvis, [-1.9 - TAIL_SEG * i, 0.2, 0], [-1, 0, 0]);
    const limb = (base, s, isArm, parent) => {
      const L = limbDef(s, isArm);
      for (let k = 0; k < 4; k++) set(base + k, (isArm ? 'arm' : 'leg') + (s > 0 ? 'R' : 'L') + k, k ? base + k - 1 : parent, L.j[k], L.d[k]);
    };
    limb(B.armR, 1, true, B.chest); limb(B.armL, -1, true, B.chest);
    limb(B.legR, 1, false, B.pelvis); limb(B.legL, -1, false, B.pelvis);
    const eR = V.add(HJ, eyeLocal(1)), eL = V.add(HJ, eyeLocal(-1));
    set(B.lidUR, 'lidUR', B.head, eR); set(B.lidUL, 'lidUL', B.head, eL);
    set(B.lidLR, 'lidLR', B.head, eR); set(B.lidLL, 'lidLL', B.head, eL);
    set(B.tongue, 'tongue', B.jaw, V.add(HJ, [2.4, -0.72, 0]));
    for (const b of bones) b.bindQi = Q.conj(Q.basis(b.dir, b.up));
    return bones;
  }

  // ---------------- mesh assembly ----------------
  // vertex: pos3 nrm3 col3 mat1 b0 b1 w  (13 floats)
  const VS = 13;
  function MeshBuilder() {
    this.v = []; this.idx = []; this.n = 0;
    this.tris = []; // furred triangles: {a,b,c, part}
    this.meta = []; // per vertex {ax, t, phi}
  }
  MeshBuilder.prototype.vert = function (p, n, col, mat, b0, b1, w, meta) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], mat, b0, b1, w);
    this.meta.push(meta || null);
    return this.n++;
  };
  MeshBuilder.prototype.get = function (i) {
    const o = i * VS, v = this.v;
    return { p: [v[o], v[o + 1], v[o + 2]], n: [v[o + 3], v[o + 4], v[o + 5]], b0: v[o + 10], b1: v[o + 11], w: v[o + 12], meta: this.meta[i] };
  };
  MeshBuilder.prototype.setCol = function (i, c) {
    const o = i * VS;
    this.v[o + 6] = c[0]; this.v[o + 7] = c[1]; this.v[o + 8] = c[2];
  };

  const MAT = { under: 0, skin: 1, nose: 2, ear: 3, mouth: 4, claw: 5, tooth: 6 };

  // Generalised cylinder through stations {c,hw,ht,hb,k,up?}.
  function loft(mb, st, o) {
    const segs = o.segs || 16, sub = o.sub || 3, chain = o.chain;
    const rings = [];
    const n = st.length;
    const g = (i) => st[clamp(i, 0, n - 1)];
    for (let i = 0; i < n - 1; i++) {
      const steps = i === n - 2 ? sub + 1 : sub;
      for (let s = 0; s < steps; s++) {
        const t = s / sub;
        const P = [g(i - 1), g(i), g(i + 1), g(i + 2)];
        const cm = (f) => catmull(f(P[0]), f(P[1]), f(P[2]), f(P[3]), t);
        const lin = (f) => lerp(f(P[1]), f(P[2]), t);
        rings.push({
          c: [cm((q) => q.c[0]), cm((q) => q.c[1]), cm((q) => q.c[2])],
          hw: Math.max(0.01, cm((q) => q.hw)), ht: Math.max(0.01, cm((q) => q.ht)), hb: Math.max(0.01, cm((q) => q.hb)),
          k: clamp(lin((q) => q.k), 0, chain.length - 1),
          t: (i + t) / (n - 1),
        });
      }
    }
    const R = rings.length, upRef = o.up || [0, 1, 0];
    const start = mb.n;
    const pts = [];
    for (let i = 0; i < R; i++) {
      const r = rings[i];
      const T = V.norm(V.sub(rings[Math.min(i + 1, R - 1)].c, rings[Math.max(i - 1, 0)].c));
      const U = V.tangent(upRef, T), Rt = V.cross(T, U);
      r.T = T; r.U = U; r.R = Rt;
      const row = [];
      for (let j = 0; j < segs; j++) {
        const phi = (j / segs) * Math.PI * 2, cs = Math.cos(phi), sn = Math.sin(phi);
        const h = cs >= 0 ? r.ht : r.hb;
        // superellipse-ish rounding keeps flanks full
        const e = o.sq || 1;
        const sx = Math.sign(sn) * Math.pow(Math.abs(sn), e), sy = Math.sign(cs) * Math.pow(Math.abs(cs), e);
        row.push(V.add(r.c, V.add(V.mul(Rt, r.hw * sx), V.mul(U, h * sy))));
      }
      pts.push(row);
    }
    for (let i = 0; i < R; i++) {
      const r = rings[i];
      const i0 = Math.floor(Math.min(r.k, chain.length - 1.0001)), w = r.k - i0;
      const b0 = chain[i0], b1 = chain[Math.min(i0 + 1, chain.length - 1)];
      for (let j = 0; j < segs; j++) {
        const pa = pts[Math.max(i - 1, 0)][j], pb = pts[Math.min(i + 1, R - 1)][j];
        const pc = pts[i][(j + segs - 1) % segs], pd = pts[i][(j + 1) % segs];
        let nn = V.cross(V.sub(pd, pc), V.sub(pb, pa));
        if (V.len(nn) < 1e-7) nn = V.sub(pts[i][j], r.c);
        nn = V.norm(nn);
        const phi = (j / segs) * Math.PI * 2;
        mb.vert(pts[i][j], nn, [0.2, 0.2, 0.2], o.mat || 0, b0, b1, w, { ax: r.T, t: r.t, phi, part: o.part });
      }
    }
    for (let i = 0; i < R - 1; i++)
      for (let j = 0; j < segs; j++) {
        const a = start + i * segs + j, b = start + (i + 1) * segs + j;
        const c = start + (i + 1) * segs + ((j + 1) % segs), d = start + i * segs + ((j + 1) % segs);
        mb.idx.push(a, c, b, a, d, c);
        if (o.fur !== false) { mb.tris.push([a, c, b, o.part]); mb.tris.push([a, d, c, o.part]); }
      }
    return { start, rings: R, segs };
  }

  function ellipsoid(mb, c, rad, o) {
    const segs = o.segs || 10, rings = o.rings || 7, start = mb.n;
    const ax = o.axes || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let i = 0; i <= rings; i++) {
      const th = (i / rings) * Math.PI;
      for (let j = 0; j < segs; j++) {
        const ph = (j / segs) * Math.PI * 2;
        const l = [Math.cos(th), Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph)];
        const p = V.add(c, V.add(V.add(V.mul(ax[0], l[0] * rad[0]), V.mul(ax[1], l[1] * rad[1])), V.mul(ax[2], l[2] * rad[2])));
        const nn = V.norm(V.add(V.add(V.mul(ax[0], l[0] / rad[0]), V.mul(ax[1], l[1] / rad[1])), V.mul(ax[2], l[2] / rad[2])));
        mb.vert(p, nn, o.col, o.mat, o.b0, o.b1 === undefined ? o.b0 : o.b1, o.w || 0, null);
      }
    }
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < segs; j++) {
        const a = start + i * segs + j, b = start + (i + 1) * segs + j;
        const c2 = start + (i + 1) * segs + ((j + 1) % segs), d = start + i * segs + ((j + 1) % segs);
        if (o.flip) mb.idx.push(a, c2, b, a, d, c2); else mb.idx.push(a, b, c2, a, c2, d);
      }
    return start;
  }

  // ---------------- colours & fur pattern ----------------
  const C = {
    greyTip: [0.52, 0.55, 0.62], greyRoot: [0.25, 0.26, 0.30],
    stripeTip: [0.115, 0.105, 0.11], stripeRoot: [0.045, 0.045, 0.05],
    creamTip: [0.975, 0.955, 0.905], creamRoot: [0.76, 0.72, 0.66],
    faceTip: [0.76, 0.765, 0.79], faceRoot: [0.44, 0.44, 0.47],
    darkTip: [0.10, 0.088, 0.085], darkRoot: [0.035, 0.035, 0.038],
    muzzTip: [0.88, 0.83, 0.81], muzzRoot: [0.70, 0.60, 0.58],
    pink: [0.95, 0.66, 0.64], pinkDeep: [0.80, 0.42, 0.44],
    earIn: [0.36, 0.31, 0.335], earOut: [0.2, 0.185, 0.2],
  };
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function segDist(p, a, b) {
    const ab = V.sub(b, a), t = sat(V.dot(V.sub(p, a), ab) / V.dot(ab, ab));
    return V.dist(p, V.mad(a, ab, t));
  }

  // returns {len, lift, tip, root, dens, flow, w}
  function furPattern(part, p, n, ax) {
    const nz = noise3(p[0] * 1.7 + 3.1, p[1] * 1.7 + 9.2, p[2] * 1.7 + 1.4);
    const nz2 = noise3(p[0] * 5.1 + 13.1, p[1] * 5.1, p[2] * 5.1 + 7.7);
    let tip = C.greyTip, root = C.greyRoot, len = 1.0, lift = 0.34, dens = 1, w = 1;
    let flow = V.neg(ax);
    if (part === 'head' || part === 'jaw') {
      const pl = V.sub(p, HJ), az = Math.abs(pl[2]), sgn = pl[2] >= 0 ? 1 : -1;
      const ps = [pl[0], pl[1], az];
      tip = C.faceTip; root = C.faceRoot; len = 0.62; lift = 0.3;
      flow = [-1, 0.0, 0];
      // cream cheeks / chin / throat
      const cr = smooth(0.2, -0.45, pl[1] + (nz - 0.5) * 0.35 - Math.max(0, pl[0] - 3.2) * 0.15);
      tip = mix3(tip, C.creamTip, cr); root = mix3(root, C.creamRoot, cr);
      len = lerp(len, 0.85, cr * smooth(3.4, 2.0, pl[0])); lift = lerp(lift, 0.5, cr);
      // muzzle: short velvety
      const mz = smooth(2.9, 3.9, pl[0]);
      tip = mix3(tip, C.muzzTip, mz * (1 - cr * 0.6)); root = mix3(root, C.muzzRoot, mz * (1 - cr * 0.6));
      len = lerp(len, 0.16, mz); lift = lerp(lift, 0.22, mz);
      // dorsal stripe: nose bridge → crown
      const x = pl[0];
      const sw = x > 2.8 ? lerp(0.42, 0.16, sat((x - 2.8) / 1.2)) : x > 1.0 ? lerp(0.8, 0.42, (x - 1.0) / 1.8) : 0.8;
      const st = (1 - smooth(sw * 0.6, sw * 1.2, az + (nz - 0.5) * 0.22)) * smooth(0.15, 0.6, n[1]) * smooth(3.95, 3.45, x);
      tip = mix3(tip, C.stripeTip, st); root = mix3(root, C.stripeRoot, st);
      // eye ring + eye→ear line + tear line + ear-base patch
      const ec = [eyeLocal(1)[0], eyeLocal(1)[1], eyeLocal(1)[2]];
      const de = V.dist(ps, ec);
      let dk = 1 - smooth(EYE_R + 0.1, EYE_R + 0.4, de + (nz2 - 0.5) * 0.12);
      dk = Math.max(dk, 1 - smooth(0.28, 0.6, segDist(ps, ec, [0.45, 1.6, 1.8]) + (nz2 - 0.5) * 0.12));
      dk = Math.max(dk, (1 - smooth(0.16, 0.36, segDist(ps, ec, [3.3, 0.25, 0.7]))) * 0.8);
      dk = Math.max(dk, 1 - smooth(0.3, 0.62, segDist(ps, [0.45, 1.6, 1.8], [-0.55, 1.15, 2.05]) + (nz - 0.5) * 0.15));
      tip = mix3(tip, C.darkTip, dk); root = mix3(root, C.darkRoot, dk);
      // around the eye: short, radiating away so the eyeball stays clear
      const near = 1 - smooth(EYE_R + 0.1, EYE_R + 0.95, de);
      len = lerp(len, 0.2, near);
      const rad = V.norm(V.sub(ps, ec));
      flow = V.norm(V.add(V.mul(flow, 1 - near * 0.85), [rad[0] * near, rad[1] * near, rad[2] * near * sgn]));
      if (de < EYE_R + 0.03) dens = 0;
      if (pl[0] > 4.5) dens = 0;
      root = mix3(tip, root, 0.4);
      if (part === 'jaw') { tip = C.creamTip; root = C.creamRoot; len = lerp(0.5, 0.14, smooth(2.4, 3.7, pl[0])); lift = 0.3; }
      // behind the skull the fur lengthens into the neck ruff
      len = lerp(len, 0.95, smooth(0.2, -1.0, pl[0]) * (1 - near));
      w = 0.9;
    } else if (part === 'torso') {
      const az = Math.abs(p[2]);
      len = 1.05; lift = 0.28;
      const belly = smooth(0.05, -0.4, n[1] + (nz - 0.5) * 0.3);
      tip = mix3(tip, C.creamTip, belly); root = mix3(root, C.creamRoot, belly);
      len = lerp(len, 1.2, belly); lift = lerp(lift, 0.42, belly);
      const st = (1 - smooth(0.42, 0.85, az + (nz - 0.5) * 0.3)) * smooth(0.45, 0.8, n[1]) * smooth(2.2, 5.0, p[0] + (nz2 - 0.5));
      tip = mix3(tip, C.stripeTip, st); root = mix3(root, C.stripeRoot, st);
      flow = V.norm([-1, -0.28 * sat(1 - Math.abs(n[1])), 0]);
      if (p[0] < -1.2) len *= 0.85;
    } else if (part === 'arm' || part === 'leg') {
      len = part === 'arm' ? 0.5 : 0.62; lift = 0.27;
      const under = smooth(0.0, -0.45, n[1] + (nz - 0.5) * 0.3);
      tip = mix3(tip, C.creamTip, under); root = mix3(root, C.creamRoot, under);
      flow = ax;
    } else if (part === 'hand' || part === 'foot') {
      // back of the hand: short pale fur, palm side bare
      len = 0.2; lift = 0.25; tip = [0.80, 0.78, 0.78]; root = [0.5, 0.45, 0.45];
      if (n[1] < 0.25) dens = 0;
      flow = ax; w = 0.8; dens *= 0.8;
    } else if (part === 'tail') {
      const d = sat((-1.9 - p[0]) / (TAIL_N * TAIL_SEG));
      len = lerp(1.2, 1.75, smooth(0.0, 0.3, d)) * lerp(1, 0.72, smooth(0.8, 1, d)); lift = 0.46;
      const blk = smooth(0.52, 0.8, d + (nz - 0.5) * 0.12);
      tip = mix3(C.greyTip, C.stripeTip, blk); root = mix3(C.greyRoot, C.stripeRoot, blk);
      tip = mix3(tip, [0.50, 0.52, 0.57], 0.35 * (1 - blk));
      flow = ax; w = 1.1;
    } else if (part === 'earBack') {
      len = 0.16; lift = 0.3; tip = [0.30, 0.27, 0.28]; root = [0.10, 0.09, 0.1]; dens = 0.55; w = 0.75;
      flow = ax;
    } else if (part === 'lid') {
      len = 0.2; lift = 0.3; tip = C.darkTip; root = C.darkRoot; flow = ax; w = 0.85;
    }
    const occl = part === 'head' || part === 'jaw' ? 0.82 : part === 'torso' ? 0.5 : 0.6;
    return { len, lift, tip, root, dens, flow, w, nz, nz2, occl };
  }

  // ---------------- build everything ----------------
  function buildGlider(opts) {
    opts = opts || {};
    const bones = buildSkeleton();
    const mb = new MeshBuilder();
    const st = (x, cy, hw, ht, hb, k) => ({ c: [x, cy, 0], hw, ht, hb, k });

    // torso (pelvis→neck), slim under-body: the coat adds the volume
    loft(mb, [
      st(-2.5, 0.15, 0.3, 0.3, 0.3, 0), st(-1.8, 0.1, 1.5, 1.35, 1.4, 0), st(-0.5, 0.0, 2.25, 1.95, 2.05, 0),
      st(1.2, -0.1, 2.55, 2.1, 2.3, 0.3), st(3.2, -0.15, 2.6, 2.12, 2.4, 1.0), st(5.2, -0.1, 2.48, 2.08, 2.3, 1.6),
      st(6.9, 0.0, 2.28, 2.0, 2.15, 2.0), st(8.4, 0.15, 2.02, 1.85, 1.9, 2.5), st(9.6, 0.4, 1.75, 1.6, 1.62, 3.0),
      st(10.6, 0.65, 1.55, 1.45, 1.4, 3.45), st(11.6, 0.9, 1.3, 1.25, 1.15, 3.9), st(12.5, 1.0, 0.4, 0.4, 0.4, 4.0),
    ], { segs: 22, sub: 3, chain: [B.pelvis, B.spine, B.chest, B.neck, B.head], part: 'torso', sq: 0.92 });

    // head (upper skull + muzzle)
    const hs = (x, cy, hw, ht, hb) => ({ c: [HJ[0] + x, HJ[1] + cy, 0], hw, ht, hb, k: 0 });
    loft(mb, [
      hs(-1.5, 0.2, 0.4, 0.4, 0.4), hs(-1.0, 0.3, 1.6, 1.5, 1.4), hs(-0.2, 0.45, 2.15, 1.9, 1.75),
      hs(0.8, 0.5, 2.4, 2.0, 1.85), hs(1.8, 0.4, 2.25, 1.85, 1.75), hs(2.7, 0.15, 1.75, 1.5, 1.15),
      hs(3.5, -0.08, 1.15, 1.02, 0.55), hs(4.1, -0.2, 0.72, 0.66, 0.36), hs(4.5, -0.27, 0.42, 0.4, 0.26), hs(4.72, -0.3, 0.14, 0.14, 0.12),
    ], { segs: 26, sub: 3, chain: [B.head], part: 'head', sq: 0.95 });

    // lower jaw
    const js = (x, cy, hw, ht, hb) => ({ c: [HJ[0] + x, HJ[1] + cy, 0], hw, ht, hb, k: 0 });
    loft(mb, [
      js(1.4, -0.95, 0.5, 0.3, 0.3), js(2.0, -0.98, 1.35, 0.42, 0.55), js(2.8, -0.9, 1.1, 0.38, 0.5),
      js(3.5, -0.78, 0.76, 0.3, 0.4), js(4.05, -0.66, 0.46, 0.22, 0.3), js(4.38, -0.6, 0.15, 0.1, 0.12),
    ], { segs: 12, sub: 2, chain: [B.jaw], part: 'jaw' });

    // mouth cavity (dark, inside), tongue, lower incisors
    ellipsoid(mb, V.add(HJ, [3.1, -0.5, 0]), [1.1, 0.22, 0.6], { col: [0.25, 0.07, 0.09], mat: MAT.mouth, b0: B.head, segs: 8, rings: 6 });
    ellipsoid(mb, V.add(HJ, [3.3, -0.6, 0]), [0.85, 0.09, 0.28], { col: [0.93, 0.5, 0.55], mat: MAT.mouth, b0: B.tongue, segs: 8, rings: 6 });
    for (const s of [-1, 1]) ellipsoid(mb, V.add(HJ, [4.2, -0.5, 0.07 * s]), [0.06, 0.15, 0.055], { col: [0.97, 0.95, 0.9], mat: MAT.tooth, b0: B.jaw, segs: 6, rings: 4 });

    // nose pad
    ellipsoid(mb, V.add(HJ, [4.66, -0.24, 0]), [0.24, 0.22, 0.3], { col: C.pink, mat: MAT.nose, b0: B.head, segs: 12, rings: 8 });

    // tail
    {
      const ts = [{ c: [-0.6, 0.15, 0], hw: 0.5, ht: 0.5, hb: 0.5, k: 0 }, { c: [-1.9, 0.2, 0], hw: 0.62, ht: 0.62, hb: 0.62, k: 0.6 }];
      for (let i = 1; i <= TAIL_N; i++) {
        const d = i / TAIL_N, r = lerp(0.55, 0.36, d);
        ts.push({ c: [-1.9 - TAIL_SEG * i + (i === TAIL_N ? 0.35 : 0), 0.2, 0], hw: r, ht: r, hb: r, k: Math.min(i + 0.5, TAIL_N) });
      }
      ts.push({ c: [-1.9 - TAIL_SEG * TAIL_N + 0.05, 0.2, 0], hw: 0.08, ht: 0.08, hb: 0.08, k: TAIL_N });
      const chain = [B.pelvis];
      for (let i = 0; i < TAIL_N; i++) chain.push(B.tail0 + i);
      loft(mb, ts, { segs: 9, sub: 3, chain, part: 'tail' });
    }

    // limbs + paws
    const paws = [];
    for (const isArm of [true, false])
      for (const s of [1, -1]) {
        const L = limbDef(s, isArm), base = isArm ? (s > 0 ? B.armR : B.armL) : (s > 0 ? B.legR : B.legL);
        const [J0, J1, J2] = L.j, [d1, d2, d3] = L.d;
        const r = isArm ? [0.72, 1.0, 0.86, 0.74, 0.7, 0.64, 0.52, 0.42, 0.36] : [0.9, 1.3, 1.12, 0.9, 0.82, 0.72, 0.56, 0.44, 0.38];
        const pt = (c, rr, k) => ({ c, hw: rr, ht: rr, hb: rr, k });
        loft(mb, [
          pt(V.mad(J0, d1, -0.9), r[0], 0), pt(J0, r[1], 0), pt(V.mad(J0, d1, L.l[0] * 0.5), r[2], 0),
          pt(V.mad(J1, d1, -0.55), r[3], 0.25), pt(V.lerp(V.mad(J1, d1, -0.1), V.mad(J1, d2, 0.1), 0.5), r[4], 0.5), pt(V.mad(J1, d2, 0.55), r[5], 0.75),
          pt(V.mad(J1, d2, L.l[1] * 0.55), r[6], 1), pt(V.mad(J2, d2, -0.45), r[7], 1.1), pt(V.mad(J2, d3, 0.1), r[8], 1.8), pt(V.mad(J2, d3, 0.3), 0.2, 2),
        ], { segs: 10, sub: 2, chain: [base, base + 1, base + 2], part: isArm ? 'arm' : 'leg' });

        // paw: pink palm + five digits (one shared curl bone)
        const side = V.norm(V.cross(d3, [0, 1, 0])); // lateral in the palm plane
        const palmC = V.mad(J2, d3, L.l[2] * 0.55);
        const palmStart = mb.n;
        ellipsoid(mb, palmC, [L.l[2] * 0.72, 0.2, isArm ? 0.44 : 0.4], { col: C.pink, mat: MAT.skin, b0: base + 2, segs: 10, rings: 6, axes: [d3, [0, 1, 0], side] });
        // fur on top of the paw
        for (let i = palmStart; i + 11 < mb.n - 10; i++) { /* palm verts are not lofted; add fur tris below */ }
        const K = L.j[3];
        const fan = isArm ? [-42, -20, 0, 20, 44] : [-50, -16, 0, 14, 28];
        const flen = isArm ? [0.55, 0.74, 0.8, 0.75, 0.6] : [0.5, 0.78, 0.84, 0.8, 0.68];
        for (let f = 0; f < 5; f++) {
          const a = (fan[f] * Math.PI) / 180 * (s > 0 ? 1 : -1) * (isArm ? 1 : 1);
          const fd = V.norm(V.add(V.mul(d3, Math.cos(a)), V.mul(side, Math.sin(a))));
          const b0 = V.add(V.mad(K, side, Math.sin(a) * 0.36), V.mul(d3, -0.2 + Math.cos(a) * 0.1));
          const fl = flen[f] * (L.l[3] / 1.05), fr = isArm ? 0.125 : 0.135;
          const fp = (t, rr, k) => ({ c: V.add(V.mad(b0, fd, fl * t), [0, -0.06 * t * t, 0]), hw: rr, ht: rr * 0.85, hb: rr * 0.85, k });
          const fi = loft(mb, [fp(-0.25, fr * 0.9, 0), fp(0.1, fr * 1.1, 0.15), fp(0.5, fr, 0.9), fp(0.88, fr * 1.15, 1), fp(1.04, fr * 0.6, 1)],
            { segs: 6, sub: 2, chain: [base + 2, base + 3], part: 'digit', mat: MAT.skin, fur: false });
          for (let i = fi.start; i < mb.n; i++) mb.setCol(i, C.pink);
          // claw (the hind "thumb" is clawless, as in the real animal)
          if (!(f === 0 && !isArm)) {
            const tipP = V.add(V.mad(b0, fd, fl * 1.0), [0, -0.05, 0]);
            const cs = mb.n;
            const cp = (t, rr) => ({ c: V.add(V.mad(tipP, fd, 0.2 * t), [0, 0.06 - 0.2 * t * t, 0]), hw: rr * 0.7, ht: rr, hb: rr, k: 0 });
            loft(mb, [cp(-0.1, 0.07), cp(0.3, 0.065), cp(0.7, 0.04), cp(1, 0.008)], { segs: 5, sub: 1, chain: [base + 3], part: 'claw', mat: MAT.claw, fur: false });
            for (let i = cs; i < mb.n; i++) mb.setCol(i, [0.86, 0.80, 0.72]);
          }
        }
        paws.push({ base, isArm, s, palmC, d3, side, len: L.l[2] });
      }

    // ears: cupped leaf, front (inner) + back shells
    const earInfo = [];
    for (const s of [1, -1]) {
      const bone = s > 0 ? B.earR : B.earL;
      const base = V.add(HJ, earBase(s)), U = earUp(s), F = earFront(s);
      const Sd = V.norm(V.cross(U, F)); // across the ear
      const H = 3.1, Wd = 1.3, NA = 16, NBv = 14;
      const grid = (shell) => {
        const startV = mb.n;
        for (let i = 0; i <= NA; i++) {
          const a = i / NA;
          const hwE = Wd * Math.pow(Math.sin(Math.PI * Math.min(1, a * 0.88 + 0.12)), 0.6) * (1 - 0.12 * a * a);
          for (let j = 0; j <= NBv; j++) {
            const b = (j / NBv) * 2 - 1;
            const cup = (1 - b * b) * Math.pow(Math.sin(Math.PI * Math.min(1, a * 0.85 + 0.15)), 0.6) * 0.52 + 0.1 * (1 - a);
            let p = V.add(base, V.add(V.add(V.mul(U, a * H - 0.25), V.mul(Sd, b * hwE)), V.mul(F, -cup + 0.18 * a)));
            // analytic-ish normal via finite difference later; store param for now
            const thick = 0.07 * (1 - 0.5 * a);
            if (shell < 0) p = V.mad(p, F, -thick);
            const rim = Math.max(Math.abs(b), a * a);
            const canal = (1 - smooth(0.05, 0.5, a)) * (1 - b * b);
            const col = shell > 0 ? mix3(mix3(C.earIn, [0.2, 0.17, 0.18], smooth(0.55, 1.0, rim)), [0.12, 0.09, 0.1], canal * 0.8) : C.earOut;
            mb.vert(p, [0, 0, 0], col, MAT.ear, bone, bone, 0, { ax: U, t: a, phi: b, part: 'earBack' });
          }
        }
        const W1 = NBv + 1;
        // normals
        for (let i = 0; i <= NA; i++)
          for (let j = 0; j <= NBv; j++) {
            const g = (ii, jj) => mb.get(startV + clamp(ii, 0, NA) * W1 + clamp(jj, 0, NBv)).p;
            let nn = V.norm(V.cross(V.sub(g(i, j + 1), g(i, j - 1)), V.sub(g(i + 1, j), g(i - 1, j))));
            if (V.dot(nn, F) < 0) nn = V.neg(nn);
            if (shell < 0) nn = V.neg(nn);
            const o = (startV + i * W1 + j) * VS;
            mb.v[o + 3] = nn[0]; mb.v[o + 4] = nn[1]; mb.v[o + 5] = nn[2];
          }
        for (let i = 0; i < NA; i++)
          for (let j = 0; j < NBv; j++) {
            const a = startV + i * W1 + j, b = a + 1, c = a + W1 + 1, d = a + W1;
            const fwd = V.dot(V.cross(V.sub(mb.get(b).p, mb.get(a).p), V.sub(mb.get(d).p, mb.get(a).p)), F) > 0;
            const front = shell > 0 ? fwd : !fwd;
            if (front) mb.idx.push(a, b, c, a, c, d); else mb.idx.push(a, c, b, a, d, c);
            if (shell < 0) { mb.tris.push([a, b, c, 'earBack']); mb.tris.push([a, c, d, 'earBack']); }
          }
      };
      grid(1); grid(-1);
      earInfo.push({ bone, base, U, F, Sd });
    }

    // eyelids: spherical shells hinged about the eye's horizontal axis
    const lidInfo = [];
    for (const s of [1, -1]) {
      const ec = V.add(HJ, eyeLocal(s)), A = eyeAxis(s);
      const Hx = V.norm(V.cross([0, 1, 0], A)); // hinge (horizontal, ⟂ gaze)
      const Up = V.cross(A, Hx);
      for (const upper of [true, false]) {
        const bone = upper ? (s > 0 ? B.lidUR : B.lidUL) : (s > 0 ? B.lidLR : B.lidLL);
        const startV = mb.n, NE = 7, NH = 9, r = EYE_R * 1.07;
        const e0 = upper ? 0.9 : -2.45, e1 = upper ? 2.45 : -0.82; // elevation band (rad) at rest (open)
        for (let i = 0; i <= NE; i++) {
          const el = lerp(e0, e1, i / NE);
          for (let j = 0; j <= NH; j++) {
            const hz = lerp(-1.25, 1.25, j / NH);
            const dir = V.add(V.add(V.mul(A, Math.cos(el) * Math.cos(hz)), V.mul(Up, Math.sin(el) * Math.cos(hz))), V.mul(Hx, Math.sin(hz)));
            mb.vert(V.mad(ec, dir, r), dir, [0.05, 0.045, 0.045], MAT.under, bone, bone, 0, { ax: V.mul(Up, upper ? -1 : 1), t: i / NE, phi: 0, part: 'lid' });
          }
        }
        const W1 = NH + 1;
        for (let i = 0; i < NE; i++)
          for (let j = 0; j < NH; j++) {
            const a = startV + i * W1 + j, b = a + 1, c = a + W1 + 1, d = a + W1;
            const pa = mb.get(a), pb = mb.get(b), pd = mb.get(d);
            const out = V.dot(V.cross(V.sub(pb.p, pa.p), V.sub(pd.p, pa.p)), pa.n) > 0;
            if (out) mb.idx.push(a, b, c, a, c, d); else mb.idx.push(a, c, b, a, d, c);
            mb.tris.push([a, b, c, 'lid']); mb.tris.push([a, c, d, 'lid']);
          }
        lidInfo.push({ bone, s, upper, ec, A, Hx, Up });
      }
    }

    // under-coat colour for furred vertices
    for (let i = 0; i < mb.n; i++) {
      const m = mb.meta[i];
      if (!m || !m.part || m.part === 'digit' || m.part === 'claw' || m.part === 'earBack') continue;
      const g = mb.get(i);
      const f = furPattern(m.part, g.p, g.n, m.ax);
      let c = mix3(f.root, f.tip, 0.5);
      if (m.part === 'head' && g.p[0] - HJ[0] > 4.25) c = C.pink;
      mb.setCol(i, [c[0] * f.occl, c[1] * f.occl, c[2] * f.occl]);
    }

    // ---------------- fur strands ----------------
    const N = opts.strands || 150000;
    const rand = rng(20261203);
    // instance: root3 nrm3 flow3 par4(len,lift,width,seed) | col0 rgba8 | col1 rgba8 | bone rgba8  => 52 + 12 = 64 bytes
    const STRIDE = 64;
    const maxInst = N + 400;
    const ibuf = new ArrayBuffer(maxInst * STRIDE), f32 = new Float32Array(ibuf), u8 = new Uint8Array(ibuf);
    let ni = 0;
    function pushStrand(p, n, flow, len, lift, width, tip, root, b0, b1, w, kind) {
      if (ni >= maxInst) return;
      const o = ni * 16, ob = ni * STRIDE;
      f32[o] = p[0]; f32[o + 1] = p[1]; f32[o + 2] = p[2];
      f32[o + 3] = n[0]; f32[o + 4] = n[1]; f32[o + 5] = n[2];
      f32[o + 6] = flow[0]; f32[o + 7] = flow[1]; f32[o + 8] = flow[2];
      f32[o + 9] = len; f32[o + 10] = lift; f32[o + 11] = width; f32[o + 12] = rand();
      const c = (x) => clamp(Math.round(x * 255), 0, 255);
      u8[ob + 52] = c(root[0]); u8[ob + 53] = c(root[1]); u8[ob + 54] = c(root[2]); u8[ob + 55] = kind;
      u8[ob + 56] = c(tip[0]); u8[ob + 57] = c(tip[1]); u8[ob + 58] = c(tip[2]); u8[ob + 59] = 0;
      u8[ob + 60] = b0; u8[ob + 61] = b1; u8[ob + 62] = c(w); u8[ob + 63] = 0;
      ni++;
    }
    // area × density CDF
    const partBoost = { head: 2.3, jaw: 1.6, torso: 1.0, arm: 1.0, leg: 0.95, tail: 1.5, earBack: 0.55, lid: 2.4, hand: 1.0, foot: 1.0 };
    const cdf = new Float64Array(mb.tris.length);
    let acc = 0;
    const tv = mb.tris.map((t) => [mb.get(t[0]), mb.get(t[1]), mb.get(t[2])]);
    for (let i = 0; i < mb.tris.length; i++) {
      const [a, b, c] = tv[i];
      const area = 0.5 * V.len(V.cross(V.sub(b.p, a.p), V.sub(c.p, a.p)));
      acc += area * (partBoost[mb.tris[i][3]] || 1);
      cdf[i] = acc;
    }
    let tries = 0;
    while (ni < N && tries < N * 4) {
      tries++;
      const r = rand() * acc;
      let lo = 0, hi = cdf.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid; }
      const [a, b, c] = tv[lo], part = mb.tris[lo][3];
      let u = rand(), v = rand();
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w0 = 1 - u - v;
      const p = [a.p[0] * w0 + b.p[0] * u + c.p[0] * v, a.p[1] * w0 + b.p[1] * u + c.p[1] * v, a.p[2] * w0 + b.p[2] * u + c.p[2] * v];
      const n = V.norm([a.n[0] * w0 + b.n[0] * u + c.n[0] * v, a.n[1] * w0 + b.n[1] * u + c.n[1] * v, a.n[2] * w0 + b.n[2] * u + c.n[2] * v]);
      const dom = w0 >= u && w0 >= v ? a : u >= v ? b : c;
      const ax = dom.meta.ax;
      const f = furPattern(part, p, n, ax);
      if (f.dens <= 0 || rand() > f.dens) continue;
      // clumping: low-frequency sideways lean + per-strand jitter
      const side = V.cross(n, f.flow);
      const lean = (noise3(p[0] * 2.3 + 40, p[1] * 2.3, p[2] * 2.3 + 9) - 0.5) * 0.9 + (rand() - 0.5) * 0.5;
      const flow = V.tangent(V.add(f.flow, V.mul(side, lean)), n);
      const lift = clamp(f.lift * (0.75 + 0.5 * f.nz) + (rand() - 0.5) * 0.14, 0.05, 0.95);
      const len = f.len * (0.72 + 0.56 * rand());
      const shade = 0.9 + 0.2 * rand();
      const tip = [f.tip[0] * shade, f.tip[1] * shade, f.tip[2] * shade];
      let bw = dom.w, b0 = dom.b0, b1 = dom.b1;
      if (a.b0 === b.b0 && b.b0 === c.b0 && a.b1 === b.b1 && b.b1 === c.b1) bw = a.w * w0 + b.w * u + c.w * v;
      pushStrand(p, n, flow, len, lift, 0.023 * f.w, tip, f.root, b0, b1, bw, 0);
    }
    // whiskers (kind 1): mystacial, brow, cheek
    const wr = rng(777);
    for (const s of [1, -1]) {
      for (let i = 0; i < 15; i++) {
        const row = i % 4, col = Math.floor(i / 4);
        const p = V.add(HJ, [4.15 - col * 0.22 + wr() * 0.08, -0.2 - row * 0.11 + wr() * 0.05, (0.36 + col * 0.11) * s]);
        const d = V.norm([-0.2 - col * 0.12 + (wr() - 0.5) * 0.3, 0.12 - row * 0.2 + (wr() - 0.5) * 0.15, s]);
        const dark = wr() < 0.45;
        pushStrand(p, d, V.tangent([-1, 0, 0], d), 2.0 + col * 0.55 + wr() * 0.9, 1, 0.017, dark ? [0.12, 0.1, 0.1] : [0.93, 0.92, 0.9], dark ? [0.05, 0.05, 0.05] : [0.7, 0.68, 0.66], B.head, B.head, 0, 1);
      }
      for (let i = 0; i < 3; i++) {
        const p = V.add(HJ, [2.9 - i * 0.2, 1.55, (1.0 + i * 0.12) * s]);
        pushStrand(p, V.norm([0.1 - i * 0.2, 0.85, 0.5 * s]), [-1, 0, 0], 1.3 + wr() * 0.7, 1, 0.014, [0.1, 0.09, 0.09], [0.04, 0.04, 0.04], B.head, B.head, 0, 1);
      }
      for (let i = 0; i < 3; i++) {
        const p = V.add(HJ, [1.5 + i * 0.15, -0.75 - i * 0.1, 2.05 * s]);
        pushStrand(p, V.norm([-0.45, -0.25 - i * 0.15, 0.85 * s]), [-1, 0, 0], 1.8 + wr() * 0.8, 1, 0.014, [0.92, 0.91, 0.9], [0.7, 0.68, 0.66], B.head, B.head, 0, 1);
      }
    }
    // shuffle (Fisher–Yates on 64-byte records) so any prefix is a uniform sample → cheap LOD
    {
      const sr = rng(4242), tmp = new Uint8Array(STRIDE);
      for (let i = ni - 1; i > 0; i--) {
        const j = Math.floor(sr() * (i + 1));
        if (i === j) continue;
        tmp.set(u8.subarray(i * STRIDE, i * STRIDE + STRIDE));
        u8.copyWithin(i * STRIDE, j * STRIDE, j * STRIDE + STRIDE);
        u8.set(tmp, j * STRIDE);
      }
    }

    // ---------------- patagium (gliding membrane) ----------------
    const MU = 14, MV = 20;
    const mverts = [], midx = [];
    for (const s of [1, -1])
      for (let i = 0; i <= MU; i++)
        for (let j = 0; j <= MV; j++) mverts.push(i / MU, j / MV, s);
    for (let sI = 0; sI < 2; sI++) {
      const off = sI * (MU + 1) * (MV + 1);
      for (let i = 0; i < MU; i++)
        for (let j = 0; j < MV; j++) {
          const a = off + i * (MV + 1) + j, b = a + 1, c = a + MV + 2, d = a + MV + 1;
          midx.push(a, b, c, a, c, d);
        }
    }
    // membrane fur: u v side face | seed len (6 floats)
    const MN = opts.memStrands || 34000;
    const mfur = new Float32Array(MN * 6);
    const mr = rng(99);
    for (let i = 0; i < MN; i++) {
      // bias a little toward the outer edge (the dark-edged fringe reads strongly)
      const u = Math.pow(mr(), 0.8), v = mr();
      mfur[i * 6] = u; mfur[i * 6 + 1] = v; mfur[i * 6 + 2] = mr() < 0.5 ? 1 : -1; mfur[i * 6 + 3] = mr() < 0.55 ? 1 : -1;
      mfur[i * 6 + 4] = mr(); mfur[i * 6 + 5] = 0.42 + 0.35 * mr();
    }
    // attachment points (bind space, with owning bone) used by the rig to pin the membrane
    const memAttach = (s) => ({
      S: { b: B.chest, p: [8.1, -0.75, 1.75 * s] }, H: { b: B.pelvis, p: [0.7, -0.8, 1.8 * s] },
      Bm: { b: B.spine, p: [4.4, -0.75, 2.3 * s] },
    });

    return {
      bones, NB, B, MAT, TAIL_N, TAIL_SEG, HJ, EYE_R,
      eyeLocal, eyeAxis, earInfo, lidInfo, paws, limbDef,
      mesh: { v: new Float32Array(mb.v), idx: new Uint16Array(mb.idx), stride: VS, count: mb.idx.length, nverts: mb.n },
      fur: { buf: ibuf, count: ni, stride: STRIDE },
      mem: { v: new Float32Array(mverts), idx: new Uint16Array(midx), count: midx.length, fur: mfur, furCount: MN, attach: [memAttach(1), memAttach(-1)] },
      // handy bind-space landmarks (head-local)
      mouthLocal: [4.0, -0.55, 0], noseLocal: [4.85, -0.24, 0],
    };
  }

  A8.buildGlider = buildGlider;
  A8.GB = B;
  A8.GNB = NB;
})();
