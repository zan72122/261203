// a05 — the rabbit itself: skeleton, body volumes, and every hair.
// Nothing here is generic: bones, fur flow, agouti banding, ear cups, the Y nose
// are all written for one small garden rabbit sitting on a lawn.
(function () {
  'use strict';
  var A = window.A05, M = A.M;
  var R = {};

  // ------------------------------------------------------------------
  // Skeleton (bind pose = relaxed sitting crouch, facing +Z, +X = its left)
  // ------------------------------------------------------------------
  var EAR_LEN = 8.4;
  function earAxis(s) { return M.norm([0.20 * s, 1.0, -0.20]); }
  function earBase(s) { return [1.6 * s, 17.15, 11.9]; }
  function earMid(s) { return M.add(earBase(s), M.mul(earAxis(s), EAR_LEN * 0.42)); }

  var BONE_DEF = [
    ['root', null, [0, 0, 0]],
    ['pelvis', 'root', [0, 6.2, -3.5]],
    ['spine', 'pelvis', [0, 6.6, 0.5]],
    ['chest', 'spine', [0, 7.4, 6.0]],
    ['neck', 'chest', [0, 9.4, 9.2]],
    ['head', 'neck', [0, 12.2, 11.2]],
    ['jaw', 'head', [0, 11.9, 13.4]],
    ['nose', 'head', [0, 13.3, 17.4]],
    ['padL', 'head', [1.0, 12.5, 16.6]],
    ['padR', 'head', [-1.0, 12.5, 16.6]],
    ['earL', 'head', earBase(1)],
    ['earL2', 'earL', earMid(1)],
    ['earR', 'head', earBase(-1)],
    ['earR2', 'earR', earMid(-1)],
    ['thighL', 'pelvis', [3.4, 7.2, -4.6]],
    ['shinL', 'thighL', [4.5, 3.6, 2.8]],
    ['footL', 'shinL', [4.7, 1.5, -5.0]],
    ['thighR', 'pelvis', [-3.4, 7.2, -4.6]],
    ['shinR', 'thighR', [-4.5, 3.6, 2.8]],
    ['footR', 'shinR', [-4.7, 1.5, -5.0]],
    ['armL', 'chest', [2.7, 7.4, 8.6]],
    ['forearmL', 'armL', [3.1, 4.5, 8.2]],
    ['pawL', 'forearmL', [3.0, 1.4, 10.8]],
    ['armR', 'chest', [-2.7, 7.4, 8.6]],
    ['forearmR', 'armR', [-3.1, 4.5, 8.2]],
    ['pawR', 'forearmR', [-3.0, 1.4, 10.8]],
    ['tail', 'pelvis', [0, 6.0, -9.3]]
  ];
  var BONES = [], BI = {};
  BONE_DEF.forEach(function (d, i) {
    BI[d[0]] = i;
    BONES.push({ name: d[0], parent: d[1] === null ? -1 : BI[d[1]], pivot: d[2] });
  });
  R.BONES = BONES; R.BI = BI; R.NB = BONES.length;
  R.EAR_LEN = EAR_LEN;

  var EYE_R = 1.3;
  function eyeCenter(s) { return [2.2 * s, 14.65, 14.7]; }
  R.EYE_R = EYE_R; R.eyeCenter = eyeCenter;
  var NOSE_C = [0, 13.18, 18.95];
  R.NOSE_C = NOSE_C;
  R.MOUTH = [0, 12.0, 18.3];

  // ------------------------------------------------------------------
  // Body volumes (ellipsoids). grp = rigid-ish cluster for smooth union.
  // fur: len(cm), lift(deg), w(cm), den(strands / cm^2), flow id
  // ------------------------------------------------------------------
  var PR = [];
  function prim(o) {
    o.q = o.rot ? M.qEuler(o.rot[0], o.rot[1], o.rot[2]) : [0, 0, 0, 1];
    o.qi = [-o.q[0], -o.q[1], -o.q[2], o.q[3]];
    o.maxR = Math.max(o.r[0], o.r[1], o.r[2]);
    o.bone = BI[o.b];
    o.sig = o.sig || 1.2;
    PR.push(o);
    return o;
  }
  function both(o) {
    [1, -1].forEach(function (s) {
      var c = { name: o.name + (s > 0 ? 'L' : 'R'), b: o.b + (s > 0 ? 'L' : 'R'),
        c: [o.c[0] * s, o.c[1], o.c[2]], r: o.r.slice(), grp: o.grp + (o.sideGrp ? (s > 0 ? 'L' : 'R') : ''),
        fur: o.fur, sig: o.sig, flow: o.flow, side: s };
      if (o.rot) c.rot = [o.rot[0], o.rot[1] * s, o.rot[2] * s];
      prim(c);
    });
  }
  var F_BACK = { len: 2.3, lift: 30, w: 0.058, den: 105 };
  var F_SIDE = { len: 2.5, lift: 33, w: 0.058, den: 100 };
  var F_CHEST = { len: 2.7, lift: 42, w: 0.058, den: 100 };
  var F_NECK = { len: 2.0, lift: 34, w: 0.052, den: 120 };
  var F_SKULL = { len: 1.15, lift: 27, w: 0.040, den: 240 };
  var F_BROW = { len: 0.8, lift: 22, w: 0.034, den: 330 };
  var F_MUZ = { len: 0.55, lift: 20, w: 0.030, den: 430 };
  var F_PAD = { len: 0.5, lift: 30, w: 0.028, den: 480 };
  var F_CHEEK = { len: 1.35, lift: 30, w: 0.042, den: 230 };
  var F_CHIN = { len: 0.9, lift: 30, w: 0.036, den: 300 };
  var F_ARM = { len: 1.8, lift: 32, w: 0.050, den: 130 };
  var F_FORE = { len: 1.0, lift: 26, w: 0.040, den: 220 };
  var F_PAW = { len: 0.75, lift: 24, w: 0.036, den: 260 };
  var F_SHIN = { len: 1.2, lift: 28, w: 0.045, den: 170 };
  var F_FOOT = { len: 0.85, lift: 24, w: 0.038, den: 240 };
  var F_TAIL = { len: 2.9, lift: 68, w: 0.055, den: 150 };

  prim({ name: 'pelvis', b: 'pelvis', c: [0, 6.2, -3.6], r: [5.7, 5.9, 6.6], grp: 'torso', fur: F_BACK, sig: 1.6, flow: 'body' });
  prim({ name: 'belly', b: 'spine', c: [0, 6.3, 2.6], r: [5.4, 5.7, 6.2], grp: 'torso', fur: F_SIDE, sig: 1.8, flow: 'body' });
  prim({ name: 'chest', b: 'chest', c: [0, 7.3, 7.4], r: [4.5, 5.2, 4.9], grp: 'torso', fur: F_CHEST, sig: 1.6, flow: 'body' });
  prim({ name: 'dewlap', b: 'chest', c: [0, 6.3, 10.2], r: [3.5, 3.9, 2.7], grp: 'torso', fur: F_CHEST, sig: 1.2, flow: 'down' });
  prim({ name: 'neck', b: 'neck', c: [0, 10.5, 10.3], r: [3.5, 3.9, 3.6], grp: 'torso', fur: F_NECK, sig: 1.3, flow: 'body' });
  both({ name: 'thigh', b: 'thigh', c: [4.3, 5.0, -2.2], r: [3.1, 5.0, 5.9], grp: 'torso', fur: F_SIDE, sig: 1.4, flow: 'haunch' });
  both({ name: 'shin', b: 'shin', c: [4.6, 2.7, -1.0], r: [1.5, 1.7, 4.4], grp: 'shin', sideGrp: true, fur: F_SHIN, sig: 0.8, flow: 'leg', rot: [-0.25, 0, 0] });
  both({ name: 'foot', b: 'foot', c: [4.85, 1.05, -0.3], r: [1.5, 1.05, 4.9], grp: 'foot', sideGrp: true, fur: F_FOOT, sig: 0.7, flow: 'toe' });
  both({ name: 'arm', b: 'arm', c: [2.9, 6.0, 8.9], r: [1.9, 3.0, 2.3], grp: 'torso', fur: F_ARM, sig: 1.0, flow: 'leg' });
  both({ name: 'forearm', b: 'forearm', c: [3.05, 3.0, 9.6], r: [1.3, 2.5, 1.45], grp: 'fore', sideGrp: true, fur: F_FORE, sig: 0.7, flow: 'leg', rot: [-0.62, 0, 0] });
  both({ name: 'paw', b: 'paw', c: [3.0, 0.95, 12.0], r: [1.35, 0.95, 2.1], grp: 'fore', sideGrp: true, fur: F_PAW, sig: 0.6, flow: 'toe' });
  prim({ name: 'tail', b: 'tail', c: [0, 5.7, -10.0], r: [2.2, 2.3, 2.3], grp: 'tail', fur: F_TAIL, sig: 0.9, flow: 'tail' });
  // head
  prim({ name: 'skull', b: 'head', c: [0, 14.3, 12.8], r: [3.55, 3.7, 4.3], grp: 'head', fur: F_SKULL, sig: 0.9, flow: 'head' });
  prim({ name: 'brow', b: 'head', c: [0, 14.35, 15.5], r: [2.35, 2.4, 3.3], grp: 'head', fur: F_BROW, sig: 0.5, flow: 'head', rot: [0.25, 0, 0] });
  prim({ name: 'muzzle', b: 'head', c: [0, 13.0, 16.7], r: [1.65, 1.6, 2.4], grp: 'head', fur: F_MUZ, sig: 0.4, flow: 'head' });
  both({ name: 'cheek', b: 'head', c: [2.3, 12.35, 12.6], r: [1.85, 2.2, 2.8], grp: 'head', fur: F_CHEEK, sig: 0.5, flow: 'cheek' });
  PR[PR.length - 2].b = 'head'; PR[PR.length - 1].b = 'head';
  PR[PR.length - 2].bone = BI.head; PR[PR.length - 1].bone = BI.head;
  both({ name: 'pad', b: 'pad', c: [0.78, 12.35, 17.95], r: [0.95, 0.85, 1.0], grp: 'head', fur: F_PAD, sig: 0.35, flow: 'pad' });
  prim({ name: 'nosetip', b: 'nose', c: [0, 13.2, 18.6], r: [0.82, 0.66, 0.72], grp: 'head', fur: F_PAD, sig: 0.3, flow: 'head' });
  prim({ name: 'chin', b: 'jaw', c: [0, 11.6, 16.5], r: [1.25, 0.85, 1.7], grp: 'head', fur: F_CHIN, sig: 0.4, flow: 'chin' });
  R.PRIMS = PR;

  var GROUP_K = { torso: 0.9, head: 0.34, tail: 0.5 };

  function sdPrim(o, p) {
    var x = p[0] - o.c[0], y = p[1] - o.c[1], z = p[2] - o.c[2];
    if (o.rot) { var l = M.qRot(o.qi, [x, y, z]); x = l[0]; y = l[1]; z = l[2]; }
    var r = o.r;
    var ax = x / r[0], ay = y / r[1], az = z / r[2];
    var k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    if (k0 < 1e-5) return -Math.min(r[0], r[1], r[2]);
    var bx = ax / r[0], by = ay / r[1], bz = az / r[2];
    var k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k0 * (k0 - 1) / k1;
  }
  R.sdPrim = sdPrim;

  var groups = {};
  PR.forEach(function (o, i) { (groups[o.grp] = groups[o.grp] || []).push(i); });

  function sdGroup(g, p) {
    var list = groups[g], k = GROUP_K[g] || 0.4, s = 0, mn = 1e9;
    for (var i = 0; i < list.length; i++) {
      var o = PR[list[i]];
      var dx = p[0] - o.c[0], dy = p[1] - o.c[1], dz = p[2] - o.c[2];
      var far = Math.sqrt(dx * dx + dy * dy + dz * dz) - o.maxR;
      if (far > 6 * k + 1.0) { if (far < mn) mn = far; continue; }
      var d = sdPrim(o, p);
      if (d < mn) mn = d;
      s += Math.exp(-d / k);
    }
    if (s <= 0) return mn;
    return -k * Math.log(s);
  }
  function gradGroup(g, p) {
    var e = 0.02;
    var a = sdGroup(g, [p[0] + e, p[1] - e, p[2] - e]);
    var b = sdGroup(g, [p[0] - e, p[1] - e, p[2] + e]);
    var c = sdGroup(g, [p[0] - e, p[1] + e, p[2] - e]);
    var d = sdGroup(g, [p[0] + e, p[1] + e, p[2] + e]);
    return M.norm([a - b - c + d, -a - b + c + d, -a + b - c + d]);
  }

  // ---- skin weights: proximity to each bone's volumes ----
  var EXTRA_W = []; // {bone, c, r, sig} virtual spheres (ear bases etc.)
  function weightsAt(p, forceBone) {
    var w = new Float32Array(R.NB), i;
    for (i = 0; i < PR.length; i++) {
      var o = PR[i];
      var dx = p[0] - o.c[0], dy = p[1] - o.c[1], dz = p[2] - o.c[2];
      if (dx * dx + dy * dy + dz * dz > (o.maxR + 4 * o.sig) * (o.maxR + 4 * o.sig)) continue;
      var d = Math.max(0, sdPrim(o, p));
      var v = Math.exp(-(d * d) / (2 * o.sig * o.sig));
      if (v > w[o.bone]) w[o.bone] = v;
    }
    if (forceBone !== undefined) w[forceBone] = Math.max(w[forceBone], 1.0);
    // keep top 3
    var best = [-1, -1, -1], bw = [0, 0, 0];
    for (i = 0; i < R.NB; i++) {
      var x = w[i] * w[i] * w[i];
      if (x > bw[0]) { bw[2] = bw[1]; best[2] = best[1]; bw[1] = bw[0]; best[1] = best[0]; bw[0] = x; best[0] = i; }
      else if (x > bw[1]) { bw[2] = bw[1]; best[2] = best[1]; bw[1] = x; best[1] = i; }
      else if (x > bw[2]) { bw[2] = x; best[2] = i; }
    }
    var tot = bw[0] + bw[1] + bw[2];
    if (tot <= 0) return { b: [0, 0, 0], w: [1, 0, 0] };
    for (i = 0; i < 3; i++) { if (best[i] < 0) { best[i] = best[0]; bw[i] = 0; } }
    return { b: best, w: [bw[0] / tot, bw[1] / tot, bw[2] / tot] };
  }
  R.weightsAt = weightsAt;

  // ------------------------------------------------------------------
  // Coat pattern (wild-type agouti with white belly, cream eye ring, warm nape)
  // returns [white, warm, tipDark, shade]
  // ------------------------------------------------------------------
  function coatAt(p, n, o, rnd) {
    var white = 0, warm = 0, tip = 0.75, shade = 0.9 + rnd() * 0.2;
    var name = o ? o.name : '';
    var ax = Math.abs(p[0]);
    // belly / underside
    var under = M.smooth(-0.15, -0.6, n[1]);
    if (o && (o.grp === 'torso')) {
      white = Math.max(white, under * M.smooth(8.5, 6.0, p[1]));
      // chest bib
      if (p[2] > 8.5) white = Math.max(white, M.smooth(8.5, 5.5, p[1]) * M.smooth(0.2, 0.75, n[2]) * 0.85);
    }
    if (name.indexOf('dewlap') === 0) white = Math.max(white, M.smooth(8.2, 5.6, p[1]) * 0.9);
    // sides get less ticking, back gets more
    tip = 0.35 + 0.6 * M.smooth(-0.2, 0.8, n[1]);
    // flank is a little paler and warmer
    if (o && o.grp === 'torso') warm = 0.25 * M.smooth(0.5, -0.3, n[1]);
    // nape: warm buff triangle behind the ears
    var nape = M.smooth(3.0, 0.5, ax) * M.smooth(12.0, 10.0, p[2]) * M.smooth(9.5, 12.5, p[1]) * M.smooth(5.0, 8.0, p[2]);
    warm = Math.max(warm, nape * 0.9);
    tip *= 1 - nape * 0.8;
    if (name.indexOf('tail') === 0) {
      // cotton tail: white below & behind, dark on top
      var tw = M.smooth(0.55, 0.0, n[1]);
      white = Math.max(white, tw);
      tip = 0.9 * (1 - tw);
    }
    if (name.indexOf('chin') === 0) { white = 0.95; tip = 0; }
    if (name.indexOf('cheek') === 0) {
      white = Math.max(white, M.smooth(11.0, 10.0, p[1]) * 0.8);
      warm = Math.max(warm, 0.25);
      tip *= 0.8;
    }
    if (name.indexOf('pad') === 0) { white = Math.max(white, 0.10 + 0.75 * M.smooth(12.2, 11.6, p[1])); warm = 0.45; tip = 0.15; }
    if (name.indexOf('muzzle') === 0) {
      white = Math.max(white, M.smooth(11.9, 11.2, p[1]) * 0.85);
      warm = Math.max(warm, 0.35); tip *= 0.7;
    }
    if (name.indexOf('nosetip') === 0) { white = Math.max(white, 0.35); warm = 0.3; tip = 0.1; }
    // eye ring
    if (o && o.grp === 'head') {
      var s = p[0] >= 0 ? 1 : -1, ec = eyeCenter(s);
      var de = M.dist(p, ec) / EYE_R;
      var ring = M.smooth(1.6, 1.1, de);
      white = Math.max(white, ring * 0.12);
      warm = Math.max(warm, ring * 0.75);
      tip *= 1 - ring * 0.85;
      // darker forehead blaze / between ears
      if (p[1] > 16.0 && ax < 2.2) tip = Math.min(1, tip + 0.15);
    }
    if (name.indexOf('paw') === 0 || name.indexOf('foot') === 0) {
      warm = Math.max(warm, 0.55); tip = 0.08;
      white = Math.max(white, 0.25 + 0.5 * M.smooth(0.2, -0.5, n[1]));
    }
    if (name.indexOf('forearm') === 0) { warm = Math.max(warm, 0.5); tip *= 0.4; }
    if (name.indexOf('shin') === 0) { warm = Math.max(warm, 0.4); tip *= 0.4; white = Math.max(white, under * 0.8); }
    if (name.indexOf('thigh') === 0) {
      white = Math.max(white, M.smooth(3.2, 1.2, p[1]) * M.smooth(0.2, -0.5, n[1]));
    }
    if (name.indexOf('arm') === 0) { warm = Math.max(warm, 0.3); white = Math.max(white, M.smooth(0.2, 0.9, n[2]) * M.smooth(7.5, 5.0, p[1]) * 0.7); }
    tip *= (1 - white);
    return [white, warm * (1 - white * 0.8), tip, shade];
  }

  // nose leather mask in rest space (1 = bare skin)
  function noseMask(p) {
    var x = Math.abs(p[0]), y = p[1] - NOSE_C[1], z = p[2];
    if (z < 18.3) return 0;
    // inverted triangle, wide on top
    var halfW = 0.12 + (y + 0.32) * 0.68;
    if (halfW <= 0) return 0;
    var m = M.smooth(halfW + 0.06, halfW - 0.06, x) * M.smooth(0.30, 0.22, y) * M.smooth(-0.36, -0.28, y);
    return m * M.smooth(18.3, 18.6, z);
  }
  R.noseMask = noseMask;

  function flowAt(kind, p, n, o) {
    var f;
    switch (kind) {
      case 'body': f = [0, -0.3 - 0.7 * Math.abs(n[0]), -1]; break;
      case 'haunch': f = [0, -0.75, -0.75]; break;
      case 'down': f = [0, -1, 0.15]; break;
      case 'leg': f = [0, -1, 0.25]; break;
      case 'toe': f = [0, -0.15, 1]; break;
      case 'tail': f = [0, 0.55, -1]; break;
      case 'cheek': f = [p[0] > 0 ? 0.35 : -0.35, -0.55, -1]; break;
      case 'chin': f = [0, -0.4, -1]; break;
      case 'pad': f = [p[0] > 0 ? 0.6 : -0.6, -0.5, -0.5]; break;
      case 'head':
      default:
        f = M.sub(p, [0, 13.0, 19.6]);
        f[1] += 0.6;
        break;
    }
    // remove normal component
    var d = M.dot(f, n);
    f = M.sub(f, M.mul(n, d));
    return M.norm(f);
  }

  // ------------------------------------------------------------------
  // Hair generation
  // ------------------------------------------------------------------
  var STR = 22; // floats per strand
  R.STRAND_FLOATS = STR;

  function ellArea(r) {
    var p = 1.6075;
    var a = Math.pow(r[0], p), b = Math.pow(r[1], p), c = Math.pow(r[2], p);
    return 4 * Math.PI * Math.pow((a * b + a * c + b * c) / 3, 1 / p);
  }

  function pushStrand(arr, root, dir, nrm, len, width, seed, col, bw) {
    arr.push(root[0], root[1], root[2], len,
      dir[0], dir[1], dir[2], seed,
      nrm[0], nrm[1], nrm[2], width,
      col[0], col[1], col[2], col[3],
      bw.b[0], bw.b[1], bw.b[2],
      bw.w[0], bw.w[1], bw.w[2]);
  }

  function genBodyFur(density, rnd, longArr, shortArr) {
    var up = [0, 1, 0];
    for (var pi = 0; pi < PR.length; pi++) {
      var o = PR[pi], fur = o.fur;
      var count = Math.round(ellArea(o.r) * fur.den * density);
      var a = o.r[0], b = o.r[1], c = o.r[2];
      var maxF = Math.max(b * c, a * c, a * b);
      var glist = groups[o.grp];
      for (var k = 0; k < count; k++) {
        // area-uniform sample on the ellipsoid
        var u = rnd() * 2 - 1, ph = rnd() * Math.PI * 2, sr = Math.sqrt(1 - u * u);
        var nx = sr * Math.cos(ph), ny = u, nz = sr * Math.sin(ph);
        var af = Math.sqrt(nx * b * c * nx * b * c + ny * a * c * ny * a * c + nz * a * b * nz * a * b);
        if (rnd() * maxF > af) continue;
        var lp = [nx * a, ny * b, nz * c];
        if (o.rot) lp = M.qRot(o.q, lp);
        var p = [lp[0] + o.c[0], lp[1] + o.c[1], lp[2] + o.c[2]];
        // buried inside a neighbour?
        var buried = false, j;
        for (j = 0; j < PR.length && !buried; j++) {
          if (j === pi) continue;
          var q = PR[j];
          var dx = p[0] - q.c[0], dy = p[1] - q.c[1], dz = p[2] - q.c[2];
          if (dx * dx + dy * dy + dz * dz > q.maxR * q.maxR) continue;
          var dj = sdPrim(q, p);
          var margin = (q.grp === o.grp) ? 0.22 : Math.max(0.45, fur.len * 0.55);
          if (dj < -margin) buried = true;
        }
        if (buried) continue;
        // project on the smooth union of its cluster
        var n = null, ok = true;
        for (var it = 0; it < 4; it++) {
          var f = sdGroup(o.grp, p);
          n = gradGroup(o.grp, p);
          p = [p[0] - n[0] * f, p[1] - n[1] * f, p[2] - n[2] * f];
          if (Math.abs(f) < 0.01) break;
          if (it === 3 && Math.abs(f) > 0.08) ok = false;
        }
        if (!ok) continue;
        n = gradGroup(o.grp, p);
        if (glist.length === 1 && !n) continue;

        var len = fur.len * (0.75 + rnd() * 0.5), lift = fur.lift * (0.8 + rnd() * 0.4);
        var width = fur.w * (0.8 + rnd() * 0.4);
        var flow = flowAt(o.flow, p, n, o);
        var col = coatAt(p, n, o, rnd);

        if (o.grp === 'head') {
          // nose leather: no hair; velvet around it
          var nm = noseMask(p);
          if (nm > 0.35) continue;
          var dn = M.dist(p, NOSE_C);
          var near = M.smooth(0.5, 2.6, dn);
          len *= 0.35 + 0.65 * near;
          // eyes: clear the opening, comb the surrounding fur radially away
          var s = p[0] >= 0 ? 1 : -1, ec = eyeCenter(s);
          var de = M.dist(p, ec) / EYE_R;
          if (de < 0.98) continue;
          if (de < 2.0) {
            var away = M.norm(M.sub(p, ec));
            away = M.norm(M.sub(away, M.mul(n, M.dot(away, n))));
            var t = M.smooth(2.0, 1.0, de);
            flow = M.norm(M.mix(flow, away, t * 0.9));
            len *= 0.6 + 0.4 * (1 - t);
            lift *= 1 - 0.6 * t;
          }
          // mouth slit between pads and chin
          var dm = M.dist(p, [0, 11.95, 17.9]);
          if (dm < 0.5 && Math.abs(p[0]) < 0.5) len *= 0.5;
        }
        // soles: thick fur pads under the feet (rabbits have no paw pads)
        if ((o.name.indexOf('foot') === 0 || o.name.indexOf('paw') === 0) && n[1] < -0.5) len *= 0.7;
        // ground-pressed underside: flatten so it never pokes through the lawn
        if (p[1] < 1.2 && n[1] < -0.3) { lift *= 0.4; }

        var lr = lift * Math.PI / 180;
        // random azimuthal jitter so the coat isn't combed too perfectly
        var side = M.cross(n, flow);
        var jit = (rnd() - 0.5) * 0.7;
        var fl = M.norm([flow[0] + side[0] * jit, flow[1] + side[1] * jit, flow[2] + side[2] * jit]);
        var dir = M.norm([
          n[0] * Math.sin(lr) + fl[0] * Math.cos(lr),
          n[1] * Math.sin(lr) + fl[1] * Math.cos(lr),
          n[2] * Math.sin(lr) + fl[2] * Math.cos(lr)]);
        var bw = weightsAt(p);
        var target = len < 0.85 ? shortArr : longArr;
        pushStrand(target, p, dir, n, len, width, rnd(), col, bw);
      }
    }
    void up;
  }

  // ------------------------------------------------------------------
  // Ears: cupped leaf surface. (u along length, v across)
  // ------------------------------------------------------------------
  function earFrame(s) {
    var Ax = earAxis(s);
    var F = [0.62 * s, 0, 0.78];
    F = M.norm(M.sub(F, M.mul(Ax, M.dot(F, Ax))));
    var S = M.cross(Ax, F);
    return { A: Ax, F: F, S: S, B: earBase(s) };
  }
  function earHalfW(u) {
    var tip = u < 0.52 ? 1 : Math.pow(Math.max(0, 1 - Math.pow((u - 0.52) / 0.48, 2)), 0.55);
    return 2.05 * M.lerp(0.60, 1, M.smooth(0.0, 0.5, u)) * tip;
  }
  function earAlpha(u) { return M.lerp(2.35, 0.72, M.smooth(0.0, 0.7, u)); }
  function earPoint(fr, u, v) {
    var w = Math.max(earHalfW(u), 0.02), al = earAlpha(u), rho = w / al;
    var c = M.add(fr.B, M.add(M.mul(fr.A, EAR_LEN * u), M.mul(fr.F, -0.7 * u * u)));
    var ph = v * al;
    var radial = M.add(M.mul(fr.S, Math.sin(ph)), M.mul(fr.F, -Math.cos(ph)));
    var pos = M.add(c, M.add(M.mul(radial, rho), M.mul(fr.F, rho * Math.cos(al))));
    return { p: pos, out: radial };
  }
  function earWeights(s, u) {
    var b1 = BI[s > 0 ? 'earL' : 'earR'], b2 = BI[s > 0 ? 'earL2' : 'earR2'];
    var wh = (1 - M.smooth(0.0, 0.16, u)) * 0.55;
    var w2 = M.smooth(0.28, 0.62, u);
    return { b: [b1, b2, BI.head], w: [(1 - w2) * (1 - wh), w2 * (1 - wh), wh] };
  }
  R.earPoint = function (s, u, v) { return earPoint(earFrame(s), u, v); };

  // skin vertex: pos3 nrm3 col4 bone3 wgt3 uv2 mat1 = 19
  var SKV = 19;
  R.SKIN_FLOATS = SKV;

  function genEarMesh(verts, idx) {
    var NU = 26, NV = 14;
    [1, -1].forEach(function (s) {
      var fr = earFrame(s), base = verts.length / SKV;
      for (var i = 0; i <= NU; i++) {
        var u = i / NU;
        var bw = earWeights(s, u);
        for (var j = 0; j <= NV; j++) {
          var v = j / NV * 2 - 1;
          var e = earPoint(fr, u, v);
          // normal from finite differences (robust near the tip)
          var e1 = earPoint(fr, Math.min(1, u + 0.01), v), e0 = earPoint(fr, Math.max(0, u - 0.01), v);
          var f1 = earPoint(fr, u, Math.min(1, v + 0.02)), f0 = earPoint(fr, u, Math.max(-1, v - 0.02));
          var n = M.norm(M.cross(M.sub(f1.p, f0.p), M.sub(e1.p, e0.p)));
          if (M.dot(n, e.out) < 0) n = M.mul(n, -1);
          verts.push(e.p[0], e.p[1], e.p[2], n[0], n[1], n[2],
            0, 0, 0.6, 1,
            bw.b[0], bw.b[1], bw.b[2], bw.w[0], bw.w[1], bw.w[2],
            u, v, 1);
        }
      }
      for (i = 0; i < NU; i++) {
        for (j = 0; j < NV; j++) {
          var a = base + i * (NV + 1) + j, b = a + 1, c = a + NV + 1, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
    });
  }

  function genEarFur(density, rnd, shortArr, longArr) {
    [1, -1].forEach(function (s) {
      var fr = earFrame(s);
      // outer velvet
      var n = Math.round(40 * 430 * density), k;
      for (k = 0; k < n; k++) {
        var u = Math.pow(rnd(), 0.9), v = rnd() * 2 - 1;
        if (rnd() > earHalfW(u) / 2.05) continue;
        var e = earPoint(fr, u, v), e1 = earPoint(fr, Math.min(1, u + 0.02), v);
        var flow = M.norm(M.sub(e1.p, e.p));
        var nrm = e.out;
        var len = (0.34 + rnd() * 0.2) * (1 + 2.2 * M.smooth(0.22, 0.0, u));
        var lift = (16 + rnd() * 10) * Math.PI / 180;
        var dir = M.norm(M.add(M.mul(nrm, Math.sin(lift)), M.mul(flow, Math.cos(lift))));
        var edge = M.smooth(0.72, 1.0, Math.abs(v));
        var tipd = M.smooth(0.55, 0.95, u);
        // agouti outer ear, dark lacing on the rim near the tip, warm base
        var col = [0, 0.35 * (1 - u), Math.min(1, 0.45 + 0.5 * tipd * (0.4 + 0.6 * edge)), 0.85 + rnd() * 0.25];
        var root = M.add(e.p, M.mul(nrm, 0.015));
        pushStrand(len < 0.85 ? shortArr : longArr, root, dir, nrm, len, 0.03, rnd(), col, earWeights(s, u));
      }
      // rim fringe
      n = Math.round(2600 * density);
      for (k = 0; k < n; k++) {
        var u2 = 0.04 + rnd() * 0.96, sv = rnd() < 0.5 ? -1 : 1;
        var v2 = sv * (0.965 + rnd() * 0.035);
        var p0 = earPoint(fr, u2, v2), p1 = earPoint(fr, u2, sv * 0.90), p2 = earPoint(fr, Math.min(1, u2 + 0.03), v2);
        var outw = M.norm(M.sub(p0.p, p1.p));
        var along = M.norm(M.sub(p2.p, p0.p));
        var d2 = M.norm(M.add(M.mul(outw, 0.75), M.mul(along, 0.65)));
        var c2 = [0.1, 0.2, 0.25 + 0.6 * M.smooth(0.5, 0.95, u2), 0.9 + rnd() * 0.2];
        pushStrand(shortArr, p0.p, d2, M.norm(M.add(p0.out, outw)), 0.26 + rnd() * 0.2, 0.028, rnd(), c2, earWeights(s, u2));
      }
      // pale inner furnishings near the base, growing across the opening
      n = Math.round(1500 * density);
      for (k = 0; k < n; k++) {
        var u3 = 0.03 + Math.pow(rnd(), 1.6) * 0.5, sv3 = rnd() < 0.5 ? -1 : 1;
        var v3 = sv3 * (0.55 + rnd() * 0.45);
        var q0 = earPoint(fr, u3, v3);
        var inn = M.mul(q0.out, -1);
        var q1 = earPoint(fr, u3, v3 - sv3 * 0.2);
        var acr = M.norm(M.sub(q1.p, q0.p));
        var d3 = M.norm(M.add(M.add(M.mul(inn, 0.45), M.mul(acr, 0.5)), M.mul(fr.A, 0.75)));
        var c3 = [0.9, 0.1, 0, 0.95 + rnd() * 0.1];
        pushStrand(shortArr, M.add(q0.p, M.mul(inn, 0.02)), d3, inn, 0.5 + rnd() * 0.55, 0.026, rnd(), c3, earWeights(s, u3));
      }
    });
  }

  // ------------------------------------------------------------------
  // Under-skin mesh: every volume as a shrunken ellipsoid (hidden under the coat,
  // painted with the same coat pattern so thin spots never look bald)
  // ------------------------------------------------------------------
  function genSkin(verts, idx, rnd) {
    var NLat = 12, NLon = 18;
    for (var pi = 0; pi < PR.length; pi++) {
      var o = PR[pi], base = verts.length / SKV;
      var shrink = o.grp === 'head' ? 0.10 : 0.22;
      if (o.name === 'nosetip') shrink = -0.02;
      if (o.name.indexOf('pad') === 0) shrink = 0.03;
      for (var i = 0; i <= NLat; i++) {
        var th = i / NLat * Math.PI;
        for (var j = 0; j <= NLon; j++) {
          var ph = j / NLon * Math.PI * 2;
          var n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
          var lp = [n[0] * (o.r[0] - shrink), n[1] * (o.r[1] - shrink), n[2] * (o.r[2] - shrink)];
          var ln = M.norm([n[0] / o.r[0], n[1] / o.r[1], n[2] / o.r[2]]);
          if (o.rot) { lp = M.qRot(o.q, lp); ln = M.qRot(o.q, ln); }
          var p = [lp[0] + o.c[0], lp[1] + o.c[1], lp[2] + o.c[2]];
          var col = coatAt(p, ln, o, function () { return 0.5; });
          var bw = weightsAt(p);
          var mat = (o.grp === 'head') ? 2 : 0;
          verts.push(p[0], p[1], p[2], ln[0], ln[1], ln[2], col[0], col[1], col[2], col[3],
            bw.b[0], bw.b[1], bw.b[2], bw.w[0], bw.w[1], bw.w[2], j / NLon, i / NLat, mat);
        }
      }
      for (i = 0; i < NLat; i++) {
        for (j = 0; j < NLon; j++) {
          var a = base + i * (NLon + 1) + j, b = a + 1, c = a + NLon + 1, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
    }
    void rnd;
  }

  // ------------------------------------------------------------------
  // Whiskers: long tapered guard hairs from the whisker pads + brows
  // vertex: pos3 tan3 side1 s1 bone1 = 9
  // ------------------------------------------------------------------
  R.WHISKER_FLOATS = 9;
  function genWhiskers(rnd) {
    var verts = [], idx = [], SEG = 9;
    function add(root, dir, len, droop, bone, wscale) {
      var base = verts.length / 9, pts = [];
      for (var i = 0; i <= SEG; i++) {
        var s = i / SEG;
        pts.push([root[0] + dir[0] * len * s, root[1] + dir[1] * len * s - droop * len * s * s, root[2] + dir[2] * len * s]);
      }
      for (i = 0; i <= SEG; i++) {
        var t = M.norm(M.sub(pts[Math.min(SEG, i + 1)], pts[Math.max(0, i - 1)]));
        for (var sd = -1; sd <= 1; sd += 2) {
          verts.push(pts[i][0], pts[i][1], pts[i][2], t[0], t[1], t[2], sd * wscale, i / SEG, bone);
        }
      }
      for (i = 0; i < SEG; i++) {
        var a = base + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    [1, -1].forEach(function (s) {
      var bone = BI[s > 0 ? 'padL' : 'padR'];
      for (var row = 0; row < 4; row++) {
        for (var k = 0; k < 4; k++) {
          var y = 12.75 - row * 0.3 + (rnd() - 0.5) * 0.08;
          var z = 18.25 - k * 0.38 + (rnd() - 0.5) * 0.1;
          var x = s * (1.55 + k * 0.2 - Math.abs(row - 1.5) * 0.1);
          var dir = M.norm([s * 1.0, 0.22 - row * 0.2 + (rnd() - 0.5) * 0.12, 0.28 - k * 0.24 + (rnd() - 0.5) * 0.1]);
          var len = (3.8 + k * 1.1 + rnd() * 1.1) * (row === 0 || row === 3 ? 0.8 : 1);
          add([x, y, z], dir, len, 0.10 + rnd() * 0.1, bone, 1);
        }
      }
      // brow whiskers above the eye
      for (var b = 0; b < 3; b++) {
        var ec = eyeCenter(s);
        add([ec[0] - s * 0.5 + b * s * 0.12, ec[1] + 1.25, ec[2] + 0.6 - b * 0.5],
          M.norm([s * 0.75, 0.75, 0.2 - b * 0.2]), 2.4 + rnd() * 1.4, 0.25, BI.head, 0.8);
      }
      // a few cheek feelers
      for (var c = 0; c < 2; c++) {
        add([s * 3.9, 12.4 - c * 0.5, 14.2], M.norm([s * 0.95, -0.15 - c * 0.2, -0.25]), 3.0 + rnd(), 0.2, BI.head, 0.8);
      }
    });
    return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
  }

  // unit sphere for the eyes
  function genSphere(nLat, nLon) {
    var v = [], idx = [];
    for (var i = 0; i <= nLat; i++) {
      var th = i / nLat * Math.PI;
      for (var j = 0; j <= nLon; j++) {
        var ph = j / nLon * Math.PI * 2;
        v.push(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      }
    }
    for (i = 0; i < nLat; i++) {
      for (j = 0; j < nLon; j++) {
        var a = i * (nLon + 1) + j, b = a + 1, c = a + nLon + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    return { verts: new Float32Array(v), idx: new Uint16Array(idx) };
  }
  R.genSphere = genSphere;

  function shuffleStrands(arr, rnd) {
    var n = arr.length / STR, tmp = new Float32Array(STR);
    for (var i = n - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      if (i === j) continue;
      tmp.set(arr.subarray(i * STR, i * STR + STR));
      arr.copyWithin(i * STR, j * STR, j * STR + STR);
      arr.set(tmp, j * STR);
    }
  }

  // Build everything. density ~1 = full coat.
  R.build = function (density) {
    var rnd = M.rng(20261203);
    var longArr = [], shortArr = [];
    genBodyFur(density, rnd, longArr, shortArr);
    genEarFur(density, rnd, shortArr, longArr);
    var longF = new Float32Array(longArr), shortF = new Float32Array(shortArr);
    shuffleStrands(longF, rnd);
    shuffleStrands(shortF, rnd);
    var sv = [], si = [];
    genSkin(sv, si, rnd);
    var skinSplit = si.length;
    genEarMesh(sv, si);
    void EXTRA_W;
    return {
      long: longF, short: shortF,
      nLong: longF.length / STR, nShort: shortF.length / STR,
      skinVerts: new Float32Array(sv), skinIdx: new Uint16Array(si), skinSplit: skinSplit,
      whiskers: genWhiskers(rnd),
      sphere: genSphere(18, 24)
    };
  };

  A.RabbitModel = R;
})();
