// a07 — the Asian small-clawed otter, defined as blended primitives on a skeleton.
// Rest pose: +X = nose, +Y = back (dorsal), +Z = animal's right. Units: metres.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var V = A.V, M = A.M, Mesher = A.Mesher;
  var OM = (A.OtterModel = {});

  // ---------------- skeleton (rest joints) ----------------
  var B = {
    SP0: 0, SP1: 1, SP2: 2, SP3: 3, SP4: 4, NK0: 5, NK1: 6, HEAD: 7, JAW: 8,
    T0: 9, T1: 10, T2: 11, T3: 12, T4: 13, T5: 14,
    ARM_L: 15, FORE_L: 16, HAND_L: 17, ARM_R: 18, FORE_R: 19, HAND_R: 20,
    THI_L: 21, SHIN_L: 22, FOOT_L: 23, THI_R: 24, SHIN_R: 25, FOOT_R: 26,
    N: 27
  };
  OM.B = B;

  var SPX = [0, 0.065, 0.13, 0.195, 0.26, 0.31, 0.35, 0.385]; // spine node x (pelvis → head)
  OM.SPX = SPX;
  var HC = [0.385, 0.004, 0];           // head bone origin
  OM.HC = HC;
  var JAW_H = [HC[0] - 0.004 * 1.13, HC[1] - 0.019 * 1.13, 0]; // jaw hinge (scaled with the head)
  OM.JAW_H = JAW_H;
  OM.JAW_OPEN0 = 0.26;
  OM.HEAD_SCALE = 1.13;                  // bind pose has the mouth this far open (rad)
  var TLX = [-0.045, -0.09, -0.135, -0.18, -0.225, -0.27, -0.32]; // tail nodes
  OM.TLX = TLX;
  var GROUND = -0.113;
  OM.GROUND = GROUND;

  // limbs (side s = -1 left, +1 right)
  function arm(s) {
    return {
      S: [0.255, -0.012, 0.034 * s], E: [0.243, -0.058, 0.040 * s], W: [0.252, -0.100, 0.040 * s],
      n: [0, 0, 1]
    };
  }
  function leg(s) {
    return {
      S: [0.0, -0.018, 0.042 * s], E: [0.034, -0.062, 0.052 * s], W: [-0.010, -0.096, 0.050 * s],
      n: [0, 0, 1]
    };
  }
  OM.arm = arm; OM.leg = leg;
  OM.KNUCKLE_X = 0.2735;   // finger bend pivots (rest space)
  OM.KNUCKLE_Y = -0.1055;
  OM.FINGER_MID = 0.011;   // distance from knuckle to 2nd joint

  // frame of a limb bone: x along bone, z = bend-plane normal, y = z × x
  OM.limbFrame = function (p0, p1, nHint) {
    var x = V.norm(V.sub(p1, p0));
    var z = V.orth(nHint, x, [0, 0, 1]);
    var y = V.cross(z, x);
    return M.basis(x, y, z, p0);
  };

  OM.bindMatrices = function () {
    var bind = [], i;
    for (i = 0; i < 7; i++) bind[i] = M.trans(SPX[i], 0, 0);
    bind[B.HEAD] = M.trans(HC[0], HC[1], HC[2]);
    bind[B.JAW] = M.trans(JAW_H[0], JAW_H[1], JAW_H[2]);
    for (i = 0; i < 6; i++) bind[B.T0 + i] = M.trans(TLX[i], 0, 0);
    [-1, 1].forEach(function (s, si) {
      var a = arm(s), l = leg(s);
      var ab = B.ARM_L + si * 3, lb = B.THI_L + si * 3;
      bind[ab] = OM.limbFrame(a.S, a.E, a.n);
      bind[ab + 1] = OM.limbFrame(a.E, a.W, a.n);
      bind[ab + 2] = M.trans(a.W[0], a.W[1], a.W[2]);
      bind[lb] = OM.limbFrame(l.S, l.E, l.n);
      bind[lb + 1] = OM.limbFrame(l.E, l.W, l.n);
      bind[lb + 2] = M.trans(l.W[0], l.W[1], l.W[2]);
    });
    return bind;
  };

  // ---------------- primitives ----------------
  function E(bone, c, r, k, props, flow, extra) {
    var p = { t: 0, bone: bone, c: c, r: r, k: k, props: props, flow: flow };
    if (extra) for (var q in extra) p[q] = extra[q];
    return p;
  }
  function C(bone, a, b, r1, r2, k, props, flow, extra) {
    var p = { t: 1, bone: bone, a: a, b: b, r1: r1, r2: r2, k: k, props: props, flow: flow };
    if (extra) for (var q in extra) p[q] = extra[q];
    return p;
  }
  // props: fur (dry length m), pale (0..1), naked (0/1), fluff (0..1 how much it poofs), dark (0..1 extra darkening)
  function P(fur, pale, naked, fluff, dark) { return { fur: fur, pale: pale || 0, naked: naked || 0, fluff: fluff === undefined ? 1 : fluff, dark: dark || 0 }; }

  function rotZ(p, piv, ang) {
    var c = Math.cos(ang), s = Math.sin(ang), x = p[0] - piv[0], y = p[1] - piv[1];
    return [piv[0] + x * c - y * s, piv[1] + x * s + y * c, p[2]];
  }

  OM.buildPrims = function () {
    var pr = [];
    var back = { v: [-1, -0.25, 0] };
    var bodyP = P(0.010, 0.0, 0, 1.0);
    var rad = [0.0525, 0.054, 0.053, 0.0505, 0.048, 0.0445, 0.0415, 0.039];
    var i;
    // torso + neck
    for (i = 0; i < 7; i++) {
      pr.push(C(i, [SPX[i], i < 5 ? 0 : (i - 4) * 0.001, 0], [SPX[i + 1], i < 4 ? 0 : (i - 3) * 0.001, 0], rad[i], rad[i + 1], 0.03,
        P(i < 5 ? 0.010 : 0.009, 0, 0, i < 5 ? 1 : 0.9), back, { ws: 0.026, zs: i < 4 ? 1.06 : 1.0 }));
    }
    // rump
    pr.push(E(B.SP0, [-0.010, -0.004, 0], [0.050, 0.050, 0.055], 0.03, bodyP, back, { ws: 0.026 }));
    // belly sag
    pr.push(E(B.SP2, [0.12, -0.016, 0], [0.08, 0.040, 0.050], 0.03, P(0.010, 0.1, 0, 1.0), back, { ws: 0.026 }));
    // chest
    pr.push(E(B.SP4, [0.262, -0.011, 0], [0.040, 0.040, 0.045], 0.03, P(0.010, 0.0, 0, 0.95), back, { ws: 0.026 }));

    // tail
    var trad = [0.040, 0.036, 0.031, 0.0255, 0.0195, 0.0135, 0.0075];
    pr.push(C(B.SP0, [-0.01, -0.006, 0], [TLX[0], -0.008, 0], 0.044, trad[0], 0.03, P(0.009, 0, 0, 0.9), { v: [-1, 0, 0] }, { ws: 0.022, ys: 0.9 }));
    for (i = 0; i < 6; i++) {
      pr.push(C(B.T0 + i, [TLX[i], -0.008, 0], [TLX[i + 1], -0.008, 0], trad[i], trad[i + 1], 0.02,
        P(0.008 - i * 0.0009, 0, 0, 0.8 - i * 0.05), { v: [-1, 0, 0] }, { ws: 0.02, ys: 0.86 }));
    }

    // ---- head ---- (broad, flat skull; short blunt muzzle; big nose pad)
    var hx = HC[0], hy = HC[1];
    var nose = [hx + 0.068, hy - 0.002, 0];
    var hflow = { radial: nose, add: [-0.35, 0.05, 0] };
    pr.push(E(B.HEAD, [hx - 0.002, hy + 0.003, 0], [0.046, 0.0290, 0.040], 0.02, P(0.0042, 0, 0, 0.5), hflow, { ws: 0.016 }));
    // muzzle block
    pr.push(E(B.HEAD, [hx + 0.034, hy - 0.006, 0], [0.027, 0.0195, 0.0265], 0.016, P(0.0022, 0, 0, 0.2), hflow, { ws: 0.012 }));
    // nose bridge
    pr.push(E(B.HEAD, [hx + 0.044, hy + 0.005, 0], [0.019, 0.011, 0.014], 0.012, P(0.0018, 0, 0, 0.15), hflow, { ws: 0.012 }));
    [-1, 1].forEach(function (s) {
      // whisker pads
      pr.push(E(B.HEAD, [hx + 0.0485, hy - 0.0125, 0.013 * s], [0.0155, 0.0135, 0.0150], 0.008, P(0.0018, 0.9, 0, 0.15), hflow, { ws: 0.012 }));
      // cheeks
      pr.push(E(B.HEAD, [hx + 0.004, hy - 0.010, 0.027 * s], [0.026, 0.020, 0.0185], 0.018, P(0.006, 0.6, 0, 0.85), hflow, { ws: 0.016 }));
      // brows
      pr.push(E(B.HEAD, [hx + 0.020, hy + 0.017, 0.0165 * s], [0.012, 0.007, 0.011], 0.012, P(0.003, 0, 0, 0.3), hflow, { ws: 0.012 }));
      // ear: small round shell low on the side of the head
      pr.push(E(B.HEAD, [hx - 0.021, hy + 0.0165, 0.0405 * s], [0.0080, 0.0100, 0.0048], 0.005, P(0.0012, 0.15, 0, 0.1, 0.25), hflow, { ws: 0.012 }));
      pr.push(E(B.HEAD, [hx - 0.0195, hy + 0.0160, 0.0478 * s], [0.0045, 0.0062, 0.0032], 0.003, P(0, 0, 0, 0, 0.5), hflow, { ws: 0.012, neg: true }));
    });
    // nose pad (naked leather)
    pr.push(E(B.HEAD, [hx + 0.0630, hy - 0.001, 0], [0.0082, 0.0082, 0.0120], 0.004, P(0, 0, 1, 0, 0), hflow, { ws: 0.012 }));
    // upper lip centre tuck
    pr.push(E(B.HEAD, [hx + 0.056, hy - 0.0135, 0], [0.008, 0.007, 0.006], 0.006, P(0.0014, 0.85, 0, 0.1), hflow, { ws: 0.012 }));
    // throat (keeps the neck thick under the skull)
    pr.push(E(B.NK1, [hx - 0.022, hy - 0.019, 0], [0.034, 0.024, 0.034], 0.022, P(0.008, 1.0, 0, 0.9), back, { ws: 0.02 }));
    // lower jaw (modelled open by JAW_OPEN0, rotates about the hinge)
    var jo = -OM.JAW_OPEN0;
    var JH0 = [hx - 0.004, hy - 0.019, 0];
    var j0 = rotZ([hx + 0.002, hy - 0.0255, 0], JH0, jo), j1 = rotZ([hx + 0.043, hy - 0.0255, 0], JH0, jo);
    pr.push(C(B.JAW, j0, j1, 0.0165, 0.0100, 0.0035, P(0.002, 1.0, 0, 0.15), hflow, { ws: 0.007, zs: 1.3, ys: 0.8 }));
    var j2 = rotZ([hx + 0.0485, hy - 0.0245, 0], JH0, jo);
    pr.push(E(B.JAW, j2, [0.0072, 0.0058, 0.0100], 0.0035, P(0.0014, 1.0, 0, 0.1), hflow, { ws: 0.007 }));

    // ---- limbs ----
    [-1, 1].forEach(function (s, si) {
      var a = arm(s), l = leg(s);
      var ab = B.ARM_L + si * 3, lb = B.THI_L + si * 3;
      var down = { v: [0.1, -1, 0] };
      pr.push(C(ab, a.S, a.E, 0.025, 0.019, 0.03, P(0.007, 0, 0, 0.7), down, { ws: 0.014, limb: 1 }));
      pr.push(C(ab + 1, a.E, a.W, 0.018, 0.012, 0.014, P(0.004, 0, 0, 0.35), down, { ws: 0.011, limb: 1 }));
      // hand: palm + 5 fingers along +X
      var hw = a.W, toTip = { v: [1, -0.1, 0] };
      pr.push(E(ab + 2, [hw[0] + 0.0105, hw[1] - 0.0035, hw[2]], [0.0165, 0.0078, 0.0135], 0.008, P(0.0013, 0, 0, 0.05, 0.3), toTip, { ws: 0.006, limb: 1 }));
      var fl = [0.0175, 0.0225, 0.0245, 0.0225, 0.0185];
      for (var f = 0; f < 5; f++) {
        var fz = hw[2] + (f - 2) * 0.0054;
        var spread = (f - 2) * 0.0032;
        var kx = OM.KNUCKLE_X - Math.abs(f - 2) * 0.0018;
        pr.push(C(ab + 2, [kx - 0.004, OM.KNUCKLE_Y + 0.0005, fz], [kx + fl[f], OM.KNUCKLE_Y - 0.0015, fz + spread], 0.0041, 0.003, 0.0022,
          P(0.0008, 0, 0, 0, 0.35), toTip, { ws: 0.004, limb: 1 }));
      }
      // hind leg
      pr.push(C(lb, l.S, l.E, 0.033, 0.024, 0.035, P(0.009, 0, 0, 0.85), down, { ws: 0.018, limb: 1 }));
      pr.push(C(lb + 1, l.E, l.W, 0.021, 0.013, 0.016, P(0.0045, 0, 0, 0.35), down, { ws: 0.012, limb: 1 }));
      var fw = l.W;
      pr.push(E(lb + 2, [fw[0] + 0.026, fw[1] - 0.0075, fw[2]], [0.031, 0.0088, 0.0165], 0.009, P(0.0014, 0, 0, 0.05, 0.3), toTip, { ws: 0.007, limb: 1 }));
      // webbed toes
      pr.push(E(lb + 2, [fw[0] + 0.052, fw[1] - 0.0105, fw[2]], [0.0155, 0.0042, 0.0185], 0.005, P(0.0007, 0, 0, 0, 0.4), toTip, { ws: 0.007, limb: 1 }));
      for (var t = 0; t < 5; t++) {
        var tz = fw[2] + (t - 2) * 0.0066;
        pr.push(C(lb + 2, [fw[0] + 0.045, fw[1] - 0.010, tz], [fw[0] + 0.066 - Math.abs(t - 2) * 0.003, fw[1] - 0.0115, tz + (t - 2) * 0.0026], 0.0044, 0.0033, 0.0025,
          P(0.0007, 0, 0, 0, 0.4), toTip, { ws: 0.007, limb: 1 }));
      }
    });
    return pr;
  };

  // eye centres (rest space): found by marching outward to the skin so the bead sits proud of the fur
  OM.EYE_R = 0.0071;
  var eyeCache = null;
  OM.placeEyes = function (field) {
    eyeCache = {};
    [-1, 1].forEach(function (s) {
      var a = [HC[0] + 0.014, HC[1] + 0.002, 0.008 * s], d = V.norm([0.60, 0.42, 0.47 * s]);
      var t = 0;
      for (var i = 0; i < 400; i++) { t += 0.00025; if (field.sdf(a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t) > 0) break; }
      eyeCache[s] = V.addS(a, d, t - OM.EYE_R * 0.62);
      eyeCache['d' + s] = d;
    });
  };
  OM.eyePos = function (s) { return eyeCache[s]; };
  OM.eyeDir = function (s) { return eyeCache['d' + s]; };

  // ---------------- meshing ----------------
  function hashN(x, y, z) {
    var s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return s - Math.floor(s);
  }
  function vnoise(x, y, z) {
    var ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    var fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    function h(a, b, c) { return hashN(ix + a, iy + b, iz + c); }
    return A.mix(A.mix(A.mix(h(0, 0, 0), h(1, 0, 0), fx), A.mix(h(0, 1, 0), h(1, 1, 0), fx), fy),
      A.mix(A.mix(h(0, 0, 1), h(1, 0, 1), fx), A.mix(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
  }

  // axial chain (tail tip → neck): each bone owns [lo, hi] along rest x
  var CHAIN = [];
  (function () {
    var i;
    for (i = 5; i >= 0; i--) CHAIN.push({ bone: B.T0 + i, lo: TLX[i + 1], hi: TLX[i] });
    CHAIN.push({ bone: B.SP0, lo: TLX[0], hi: SPX[1] });
    for (i = 1; i < 7; i++) CHAIN.push({ bone: i, lo: SPX[i], hi: SPX[i + 1] });
    CHAIN[0].lo = -9; CHAIN[CHAIN.length - 1].hi = 9;
  })();
  function chainW(c, x) {
    var C = CHAIN[c], w = 1;
    if (c > 0) { var hl = 0.42 * Math.min(C.hi - C.lo, CHAIN[c - 1].hi - CHAIN[c - 1].lo); if (C.lo < -1) hl = 0.02; w *= A.smooth(C.lo - hl, C.lo + hl, x); }
    if (c < CHAIN.length - 1) { var hh = 0.42 * Math.min(C.hi - C.lo, CHAIN[c + 1].hi - CHAIN[c + 1].lo); if (C.hi > 1) hh = 0.02; w *= 1 - A.smooth(C.hi - hh, C.hi + hh, x); }
    return w;
  }

  OM.build = function () {
    var t0 = Date.now();
    var prims = OM.buildPrims();
    // a slightly larger head reads as a young, round-faced otter
    prims.forEach(function (p) {
      if (p.bone !== B.HEAD && p.bone !== B.JAW) return;
      var k = OM.HEAD_SCALE;
      function sc(v) { return [HC[0] + (v[0] - HC[0]) * k, HC[1] + (v[1] - HC[1]) * k, v[2] * k]; }
      if (p.t === 0) { p.c = sc(p.c); p.r = [p.r[0] * k, p.r[1] * k, p.r[2] * k]; }
      else { p.a = sc(p.a); p.b = sc(p.b); p.r1 *= k; p.r2 *= k; }
    });
    var field = Mesher.field(prims);
    var hx = HC[0], hy = HC[1];

    // region predicates (partition of space); finer grids where the detail lives
    function inHand(x, y, z) { return y < -0.090 && x > 0.232 && x < 0.31 && Math.abs(Math.abs(z) - 0.040) < 0.024; }
    function inFoot(x, y, z) { return y < -0.084 && x > -0.033 && x < 0.064 && Math.abs(Math.abs(z) - 0.050) < 0.03; }
    function inHead(x, y, z) { return x > 0.338; }
    var parts = [];
    function part(lo, hi, cell, keep) {
      var n = [Math.ceil((hi[0] - lo[0]) / cell), Math.ceil((hi[1] - lo[1]) / cell), Math.ceil((hi[2] - lo[2]) / cell)];
      parts.push(Mesher.nets(field, lo, cell, n, keep));
    }
    var ov = 0.010;
    // body
    part([-0.34, -0.125, -0.09], [0.36, 0.075, 0.09], 0.0058, function (x, y, z) {
      return !(x > 0.338 + ov) && !inHandS(x, y, z, 0.008) && !inFootS(x, y, z, 0.008);
    });
    function inHandS(x, y, z, m) { return y < -0.090 - m && x > 0.232 + m && x < 0.31 && Math.abs(Math.abs(z) - 0.040) < 0.024 - m; }
    function inFootS(x, y, z, m) { return y < -0.084 - m && x > -0.033 + m && x < 0.064 && Math.abs(Math.abs(z) - 0.050) < 0.03 - m; }
    // head
    part([0.330, -0.062, -0.058], [0.47, 0.052, 0.058], 0.0025, function (x, y, z) { return inHead(x, y, z); });
    // hands
    [-1, 1].forEach(function (s) {
      part([0.228, -0.118, 0.040 * s - 0.027], [0.305, -0.086, 0.040 * s + 0.027], 0.0015, inHand);
      part([-0.038, -0.118, 0.050 * s - 0.033], [0.068, -0.080, 0.050 * s + 0.033], 0.0026, inFoot);
    });

    var nv = 0, nt = 0, i;
    parts.forEach(function (p) { nv += p.nv; nt += p.tris.length; });
    var pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), flow = new Float32Array(nv * 3);
    var bone = new Float32Array(nv * 3), wgt = new Float32Array(nv * 3);
    var fur = new Float32Array(nv * 4), ext = new Float32Array(nv * 4);
    var idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt);
    var vo = 0, io = 0;
    var names = ['fur', 'pale', 'naked', 'fluff', 'dark'];
    OM.placeEyes(field);
    var eyeL = OM.eyePos(-1), eyeR = OM.eyePos(1);
    parts.forEach(function (p) {
      for (i = 0; i < p.tris.length; i++) idx[io + i] = p.tris[i] + vo;
      io += p.tris.length;
      for (var v = 0; v < p.nv; v++) {
        var x = p.pos[v * 3], y = p.pos[v * 3 + 1], z = p.pos[v * 3 + 2];
        var nx = p.nrm[v * 3], ny = p.nrm[v * 3 + 1], nz = p.nrm[v * 3 + 2];
        var o = vo + v;
        pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
        nrm[o * 3] = nx; nrm[o * 3 + 1] = ny; nrm[o * 3 + 2] = nz;
        var bl = Mesher.blend(field, x, y, z, B.N, names);
        // spine + tail weights: redistribute along the body axis so exactly two neighbours blend at each joint
        var bwA = bl.bw, wAx = 0, bq;
        for (bq = 0; bq < 7; bq++) { wAx += bwA[bq]; bwA[bq] = 0; }
        for (bq = B.T0; bq <= B.T5; bq++) { wAx += bwA[bq]; bwA[bq] = 0; }
        if (wAx > 0) {
          for (var cq = 0; cq < CHAIN.length; cq++) {
            var cw = chainW(cq, x);
            if (cw > 0) bwA[CHAIN[cq].bone] += wAx * cw;
          }
        }
        var t3 = Mesher.top3(bwA, B.N);
        bl.bones = t3.bones; bl.w = t3.w;
        bone[o * 3] = bl.bones[0]; bone[o * 3 + 1] = bl.bones[1]; bone[o * 3 + 2] = bl.bones[2];
        wgt[o * 3] = bl.w[0]; wgt[o * 3 + 1] = bl.w[1]; wgt[o * 3 + 2] = bl.w[2];
        var fl = V.orth(bl.flow, [nx, ny, nz], [-1, 0, 0]);
        flow[o * 3] = fl[0]; flow[o * 3 + 1] = fl[1]; flow[o * 3 + 2] = fl[2];

        var pr = bl.props;
        var furLen = pr.fur, pale = pr.pale, naked = bl.nearest.props.naked ? 1 : 0, fluff = pr.fluff, dark = pr.dark;
        var limbK = bl.limb;
        var nz1 = vnoise(x * 90, y * 90, z * 90) - 0.5, nz2 = vnoise(x * 35 + 9, y * 35, z * 35) - 0.5;

        // --- coat pattern: pale face / throat / chest ---
        var HS = OM.HEAD_SCALE, lx = (x - hx) / HS, ly = (y - hy) / HS, az = Math.abs(z) / HS;
        if (x > 0.30) {
          // boundary line through the face: under the nose → under the eye → below the ear → down the neck
          var line = lx > 0.03 ? A.mix(0.001, -0.005, A.sat((lx - 0.03) / 0.035)) : A.mix(-0.008, 0.001, A.sat((lx + 0.04) / 0.07));
          var facePale = A.smooth(0.0045, -0.0045, ly - line + nz1 * 0.004);
          pale = Math.max(pale * 0.6, facePale);
        }
        if (x <= 0.345) {
          // throat → chest bib, fading toward the belly
          var bibLine = A.mix(-0.03, -0.006, A.sat((x - 0.20) / 0.14));
          var bib = A.smooth(0.006, -0.008, y - bibLine + nz2 * 0.012) * A.smooth(0.165, 0.27, x + nz2 * 0.03);
          var belly = A.smooth(-0.2, -0.75, ny) * 0.22;
          bib *= 1 - A.smooth(0.25, 0.7, limbK); belly *= 1 - limbK;
          pale = Math.max(pale, bib, x <= 0.30 ? belly : 0);
          if (x > 0.30) pale = Math.max(pale, bib);
        }
        // eye rims: short dark fur, then bare lid skin
        var de = Math.min(V.dist([x, y, z], eyeL), V.dist([x, y, z], eyeR));
        var rim = A.smooth(0.017, 0.009, de);
        furLen *= A.mix(1, 0.15, rim);
        dark = Math.max(dark, rim * 0.55);
        pale *= 1 - A.smooth(0.014, 0.009, de);
        if (de < OM.EYE_R * 0.98) { naked = 1; dark = 1; }
        // nostrils / nose detail handled in shader via rest position
        // paw pads: underside of hands and feet are bare
        var extD = 0, side = 0;
        var isHandV = inHand(x, y, z), isFootV = inFoot(x, y, z);
        if (isHandV) {
          side = z < 0 ? -1 : 1;
          extD = Math.max(0, x - OM.KNUCKLE_X);
          if (ny < -0.5 && y < OM.KNUCKLE_Y + 0.003) { naked = 1; }
          if (x > OM.KNUCKLE_X + 0.004) furLen *= 0.6;
        }
        if (isFootV) {
          if (ny < -0.35 && y < -0.099) { naked = 1; }
        }
        // mouth interior (between jaws, facing each other)
        var inMouth = lx > 0.004 && lx < 0.056 && az < 0.02 && ly < -0.0155 && ly > -0.05;
        if (inMouth) {
          // upper palate faces down & lies under the muzzle; lower jaw top faces up
          var jawTopY = (JAW_H[1]) + (x - JAW_H[0]) * Math.tan(-OM.JAW_OPEN0) + 0.004;
          if ((ny < -0.55 && y > jawTopY + 0.004) || (ny > 0.55 && y < jawTopY + 0.004 && bl.bones[0] === B.JAW && bl.w[0] > 0.5)) {
            naked = 2;
          }
        }
        // tail tip + feet slightly darker; fluff decreases on naked
        if (naked) { furLen = 0; fluff = 0; }
        fur[o * 4] = furLen; fur[o * 4 + 1] = A.sat(pale); fur[o * 4 + 2] = naked; fur[o * 4 + 3] = fluff;
        ext[o * 4] = extD; ext[o * 4 + 1] = side; ext[o * 4 + 2] = A.sat(dark); ext[o * 4 + 3] = hashN(x * 51, y * 37, z * 29);
      }
      vo += p.nv;
    });
    OM.stats = { verts: nv, tris: nt / 3, ms: Date.now() - t0 };
    return {
      attrs: {
        aPos: { data: pos, size: 3 }, aNrm: { data: nrm, size: 3 }, aFlow: { data: flow, size: 3 },
        aBone: { data: bone, size: 3 }, aWgt: { data: wgt, size: 3 }, aFur: { data: fur, size: 4 }, aExt: { data: ext, size: 4 }
      },
      index: idx
    };
  };

  // ---------------- whiskers ----------------
  // each whisker: root (rest space, on the head), direction, length, curl. Rendered as screen-facing ribbons.
  OM.buildWhiskers = function () {
    var rnd = A.RNG(77);
    var hx = HC[0], hy = HC[1];
    var root = [], dir = [], par = [], idx = [];
    var SEG = 7, n = 0;
    function add(r, d, len, droop, ph) {
      var hs = OM.HEAD_SCALE;
      r = [hx + (r[0] - hx) * hs, hy + (r[1] - hy) * hs, r[2] * hs];
      var base = n * (SEG + 1) * 2;
      for (var i = 0; i <= SEG; i++) {
        for (var sd = -1; sd <= 1; sd += 2) {
          root.push(r[0], r[1], r[2]);
          dir.push(d[0], d[1], d[2]);
          par.push(i / SEG, sd, len, droop + ph * 10);
        }
        if (i < SEG) {
          var a = base + i * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      n++;
    }
    [-1, 1].forEach(function (s) {
      // mystacial whiskers: rows on the pad
      for (var row = 0; row < 4; row++) for (var c = 0; c < 6; c++) {
        var u = c / 5, v = row / 3;
        var r = [hx + 0.058 - u * 0.016 + (rnd() - 0.5) * 0.002, hy - 0.007 - v * 0.012 + (rnd() - 0.5) * 0.0015, s * (0.017 + u * 0.011 - v * 0.0015)];
        var d = V.norm([0.55 - u * 0.75 + (rnd() - 0.5) * 0.2, 0.12 - v * 0.42 + (rnd() - 0.5) * 0.15, s * (0.75 + u * 0.3)]);
        add(r, d, 0.03 + u * 0.03 + rnd() * 0.012 - v * 0.004, 0.25 + v * 0.3, rnd());
      }
      // brows
      for (var b = 0; b < 3; b++) {
        add([hx + 0.022 + b * 0.004, hy + 0.027, s * (0.014 + b * 0.003)], V.norm([0.25 - b * 0.2, 0.75, s * (0.35 + b * 0.25)]), 0.022 + rnd() * 0.01, 0.1, rnd());
      }
      // cheek tufts
      for (var q = 0; q < 2; q++) {
        add([hx + 0.006, hy - 0.016 - q * 0.006, s * 0.044], V.norm([-0.1, -0.25 - q * 0.2, s]), 0.03 + rnd() * 0.012, 0.3, rnd());
      }
    });
    // chin
    for (var c2 = 0; c2 < 4; c2++) {
      add([hx + 0.036 + rnd() * 0.01, hy - 0.034, (rnd() - 0.5) * 0.016], V.norm([0.3, -0.9, (rnd() - 0.5) * 0.8]), 0.018 + rnd() * 0.008, 0.1, rnd());
    }
    return {
      attrs: { aRoot: { data: new Float32Array(root), size: 3 }, aDir: { data: new Float32Array(dir), size: 3 }, aPar: { data: new Float32Array(par), size: 4 } },
      index: new Uint16Array(idx)
    };
  };
})();
