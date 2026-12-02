// a06 — guinea pig geometry: lofted potato body, per-strand fur, ears, eyes, whiskers.
// Everything is generated procedurally; nothing is loaded.
(function () {
  'use strict';
  var A = window.A06, U = A.U;
  var PM = (A.PigModel = {});

  // ---- body profile: x (rump -0.5 .. nose +0.5), top, bottom, half width ----
  var KEYS = [
    [-0.50, 0.300, 0.030, 0.160],
    [-0.40, 0.357, 0.000, 0.198],
    [-0.28, 0.388, 0.000, 0.216],
    [-0.12, 0.386, 0.000, 0.213],
    [0.03, 0.362, 0.000, 0.190],
    [0.15, 0.342, 0.010, 0.166],
    [0.26, 0.334, 0.028, 0.156],
    [0.36, 0.306, 0.046, 0.135],
    [0.43, 0.274, 0.062, 0.114],
    [0.48, 0.243, 0.076, 0.097],
    [0.50, 0.230, 0.082, 0.091]
  ];
  var KT = [];
  (function () {
    for (var i = 0; i < KEYS.length; i++) {
      var a = KEYS[Math.max(0, i - 1)], b = KEYS[Math.min(KEYS.length - 1, i + 1)];
      var dt = b[0] - a[0];
      KT.push([0, (b[1] - a[1]) / dt, (b[2] - a[2]) / dt, (b[3] - a[3]) / dt]);
    }
  })();
  function section(x) {
    if (x < -0.5) x = -0.5; if (x > 0.5) x = 0.5;
    var i = 0;
    while (i < KEYS.length - 2 && x > KEYS[i + 1][0]) i++;
    var a = KEYS[i], b = KEYS[i + 1], ta = KT[i], tb = KT[i + 1];
    var h = b[0] - a[0], t = (x - a[0]) / h, t2 = t * t, t3 = t2 * t;
    var h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    var top = h00 * a[1] + h10 * h * ta[1] + h01 * b[1] + h11 * h * tb[1];
    var bot = h00 * a[2] + h10 * h * ta[2] + h01 * b[2] + h11 * h * tb[2];
    var w = h00 * a[3] + h10 * h * ta[3] + h01 * b[3] + h11 * h * tb[3];
    if (bot < 0) bot = 0;
    var mid = bot + 0.42 * (top - bot);
    // rounded caps
    var u = U.clamp(1 - (x + 0.5) / 0.15, 0, 1), c = Math.sqrt(Math.max(0, 1 - u * u));
    var u2 = U.clamp(1 - (0.5 - x) / 0.072, 0, 1), c2 = Math.sqrt(Math.max(0, 1 - u2 * u2));
    c *= c2;
    return { top: mid + (top - mid) * c, bot: mid - (mid - bot) * c, w: w * c, mid: mid };
  }
  function surf(x, phi, out) {
    var s = section(x), c = Math.cos(phi), sn = Math.sin(phi);
    out = out || [0, 0, 0];
    out[0] = x;
    if (c >= 0) {
      out[1] = s.mid + (s.top - s.mid) * c;
      out[2] = s.w * sn;
    } else {
      var k = U.lerp(0.24, 0.06, U.smooth(0.05, 0.3, x));
      var g = 1 + k * Math.pow(Math.sin(2 * phi), 2);
      out[1] = s.mid + (s.mid - s.bot) * c * g;
      if (out[1] < s.bot) out[1] = s.bot + (out[1] - s.bot) * 0.15;
      out[2] = s.w * sn * g;
    }
    return out;
  }
  var XE = 0.4995;
  function surfN(x, phi, P, N, Tx) {
    var e = 0.002, a = [0, 0, 0], b = [0, 0, 0];
    surf(x, phi, P);
    var x0 = Math.max(-XE, x - e), x1 = Math.min(XE, x + e);
    surf(x0, phi, a); surf(x1, phi, b);
    var tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    surf(x, phi - e, a); surf(x, phi + e, b);
    var px = b[0] - a[0], py = b[1] - a[1], pz = b[2] - a[2];
    // normal = dP/dphi x dP/dx  (outward)
    var nx = py * tz - pz * ty, ny = pz * tx - px * tz, nz = px * ty - py * tx;
    var l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) { nx = x > 0 ? 1 : -1; ny = 0; nz = 0; l = 1; }
    N[0] = nx / l; N[1] = ny / l; N[2] = nz / l;
    if (Tx) { l = Math.hypot(tx, ty, tz) || 1; Tx[0] = tx / l; Tx[1] = ty / l; Tx[2] = tz / l; }
  }
  PM.surf = surf; PM.section = section;

  // landmarks in rest space
  var EYE_X = 0.3, EYE_PHI = 1.06, EYE_R = 0.03;
  var EAR_X = 0.2, EAR_PHI = 0.74;
  function landmark(x, phi, side, inset) {
    var P = [0, 0, 0], N = [0, 0, 0];
    surfN(x, phi * side, P, N);
    return { p: [P[0] - N[0] * inset, P[1] - N[1] * inset, P[2] - N[2] * inset], n: N };
  }
  PM.eyeR = EYE_R;
  PM.eye = function (side) { return landmark(EYE_X, EYE_PHI, side, EYE_R * 0.52); };
  PM.MOUTH = [0.478, 0.112, 0];
  PM.NOSE = [0.5, 0.15, 0];
  // face paint shared by fur colour + undercoat shader (mirror of bodyF): returns [pink, dark]
  PM.faceDetail = function (p) {
    var x = p[0], y = p[1], z = Math.abs(p[2]);
    if (x < 0.43) return [0, 0];
    var fm = U.smooth(0.43, 0.46, x);
    var pad = U.smooth(1.0, 0.55, Math.hypot((y - 0.172) / 0.03, z / 0.04)) * fm;
    var nq = Math.hypot((z - 0.021 - (y - 0.172) * 0.45) / 0.0085, (y - 0.172) / 0.0125);
    var nostril = U.smooth(1.0, 0.5, nq) * fm;
    var phil = U.smooth(0.0042, 0.0014, z) * U.smooth(0.166, 0.158, y) * U.smooth(0.110, 0.118, y) * fm;
    var my = 0.119 - 0.011 * Math.sin(Math.min(z, 0.034) * 92.4);
    var mouth = U.smooth(0.0042, 0.0014, Math.abs(y - my)) * U.smooth(0.036, 0.03, z) * fm * 0.75;
    return [pad, Math.max(nostril, phil, mouth)];
  };

  // ---- body base mesh (undercoat) ----
  PM.buildBody = function (coat) {
    var NX = 76, NP = 60;
    var pos = new Float32Array((NX + 1) * (NP + 1) * 3), nrm = new Float32Array(pos.length), col = new Float32Array(pos.length);
    var P = [0, 0, 0], N = [0, 0, 0], k = 0;
    for (var i = 0; i <= NX; i++) {
      var x = -XE * Math.cos(Math.PI * i / NX);
      for (var j = 0; j <= NP; j++) {
        var phi = (j / NP) * Math.PI * 2;
        surfN(x, phi, P, N);
        if (i === 0 || i === NX) { var sc0 = section(x); P[0] = i === 0 ? -0.5 : 0.5; P[1] = sc0.mid; P[2] = 0; N[0] = i === 0 ? -1 : 1; N[1] = 0; N[2] = 0; }
        var c = coat(P, 0.5);
        pos[k] = P[0]; pos[k + 1] = P[1]; pos[k + 2] = P[2];
        nrm[k] = N[0]; nrm[k + 1] = N[1]; nrm[k + 2] = N[2];
        col[k] = c.b[0]; col[k + 1] = c.b[1]; col[k + 2] = c.b[2];
        k += 3;
      }
    }
    var idx = new Uint16Array(NX * NP * 6); k = 0;
    for (i = 0; i < NX; i++) for (j = 0; j < NP; j++) {
      var a = i * (NP + 1) + j, b = a + NP + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = a + 1;
      idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1;
    }
    return { pos: pos, nrm: nrm, col: col, idx: idx };
  };

  // ---- coats ----
  var C = {
    white: U.srgb(240, 233, 220), red: U.srgb(192, 108, 42), black: U.srgb(30, 26, 24),
    gold: U.srgb(205, 148, 74), cream: U.srgb(233, 208, 164), choc: U.srgb(84, 50, 30),
    slate: U.srgb(70, 62, 58), pink: U.srgb(232, 168, 160)
  };
  PM.C = C;
  function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function scl(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function blazeW(x) { return 0.01 + 0.034 * U.smooth(0.2, 0.36, x) + 0.05 * U.smooth(0.38, 0.5, x); }

  // returns {a: root colour, b: tip colour, k: kind 0 white 1 red 2 black}
  PM.coats = {
    // tricolour smooth coat: white / ginger / black
    mike: function (p, r) {
      var x = p[0], y = p[1], z = p[2];
      var n1 = U.noise3(x * 3.3 + 7.3, y * 3.3 + 1.2, z * 3.3 + 4.4);
      var n2 = U.noise3(x * 9 + 2.1, y * 9 + 9.2, z * 9 + 3.3);
      var wob = (n2 - 0.5) * 0.045, kind;
      if (x > 0.185 + wob) {
        kind = Math.abs(z + wob * 0.3) < blazeW(x) ? 0 : (z > 0 ? 1 : 2);
        if (x > 0.455) kind = 0;
      } else {
        var b = x + (n1 - 0.5) * 0.3 + z * 0.25;
        if (b > -0.03) kind = 0;
        else if (b > -0.27) kind = (z * 1.2 + (n1 - 0.5) * 0.5 + wob > -0.03) ? 1 : 0;
        else kind = (n1 + z * 0.9 > 0.7) ? 1 : 2;
      }
      var tip = kind === 0 ? C.white : kind === 1 ? C.red : C.black;
      var v = 0.84 + r * 0.3;
      if (kind === 2) v = 0.7 + r * 0.9;
      var root = kind === 0 ? scl(C.white, 0.8) : kind === 1 ? scl(C.red, 0.62) : scl(C.black, 0.6);
      return { a: scl(root, v), b: scl(tip, v), k: kind };
    },
    // golden agouti abyssinian with white blaze + white shoulder splash
    abby: function (p, r) {
      var x = p[0], y = p[1], z = p[2];
      var n1 = U.noise3(x * 3.0 + 1.3, y * 3.0 + 6.2, z * 3.0 + 2.4);
      var n2 = U.noise3(x * 9 + 5.1, y * 9 + 1.2, z * 9 + 7.3);
      var wob = (n2 - 0.5) * 0.05, kind = 1;
      if (x > 0.2 + wob && Math.abs(z + wob * 0.3) < blazeW(x) * 1.15) kind = 0;
      if (x > 0.45) kind = 0;
      var d = Math.hypot(x - 0.02, (z + 0.1) * 0.8, (y - 0.3) * 0.5);
      if (d + (n1 - 0.5) * 0.14 < 0.13) kind = 0;
      var v = 0.8 + r * 0.4;
      if (kind === 0) return { a: scl(C.white, 0.8 * v), b: scl(C.white, v), k: 0 };
      var tip = mixc(C.gold, C.red, U.clamp(n1 * 0.9 + (r - 0.5) * 0.5, 0, 1) * 0.6);
      if (r > 0.82) tip = scl(tip, 0.45);
      return { a: scl(C.choc, 0.8 * v), b: scl(tip, v), k: 1 };
    },
    // dutch pattern: black cheeks + rump, white blaze + collar
    dutch: function (p, r) {
      var x = p[0], y = p[1], z = p[2];
      var n2 = U.noise3(x * 8 + 3.1, y * 8 + 4.2, z * 8 + 1.3);
      var wob = (n2 - 0.5) * 0.035, kind;
      if (x > 0.2 + wob) {
        kind = Math.abs(z) < blazeW(x) * 1.5 + 0.004 ? 0 : 2;
        if (x > 0.44 || y < 0.12 + (x - 0.2) * 0.05) kind = 0;
      } else if (x > -0.12 + wob * 1.5) kind = 0;
      else kind = 2;
      var v = kind === 2 ? 0.7 + r * 0.9 : 0.86 + r * 0.26;
      var tip = kind === 0 ? C.white : C.black;
      return { a: scl(tip, (kind === 0 ? 0.8 : 0.6) * v), b: scl(tip, v), k: kind };
    }
  };

  // ---- fur ----
  // spec: {coat, n, len, lean, rosettes:[...], seed}
  PM.buildFur = function (spec) {
    var rnd = U.rng(spec.seed || 7);
    var NXc = 220, NPc = 128;
    var cdf = new Float32Array(NXc * NPc), acc = 0;
    var P = [0, 0, 0], N = [0, 0, 0], T = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
    var eyeL = PM.eye(1).p, eyeRt = PM.eye(-1).p;
    function lenAt(p) {
      var x = p[0];
      var L = spec.len;
      L *= 1 + 0.28 * (1 - U.smooth(-0.46, -0.2, x));
      L = U.lerp(L, Math.min(L, 0.036), U.smooth(0.13, 0.33, x));
      L = U.lerp(L, 0.014, U.smooth(0.36, 0.46, x));
      if (x > 0.43) L = U.lerp(0.0035, L, U.smooth(0.022, 0.06, Math.hypot(p[1] - 0.160, p[2] * 0.85)) * 0.999 + 0.001 * 0);
      var de = Math.min(Math.hypot(p[0] - eyeL[0], p[1] - eyeL[1], p[2] - eyeL[2]), Math.hypot(p[0] - eyeRt[0], p[1] - eyeRt[1], p[2] - eyeRt[2]));
      L *= U.lerp(0.25, 1, U.smooth(EYE_R * 1.0, EYE_R * 2.6, de));
      return L;
    }
    function densAt(p) {
      var L = lenAt(p);
      return Math.min(7, Math.pow(spec.len / L, 0.85));
    }
    for (var i = 0; i < NXc; i++) {
      var x0 = -XE + (2 * XE) * i / NXc, x1 = -XE + (2 * XE) * (i + 1) / NXc;
      for (var j = 0; j < NPc; j++) {
        var p0 = (j / NPc) * Math.PI * 2, p1 = ((j + 1) / NPc) * Math.PI * 2;
        surf(x0, p0, a); surf(x1, p0, b); surf(x0, p1, c);
        var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        var ar = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        surf((x0 + x1) / 2, (p0 + p1) / 2, P);
        acc += ar * densAt(P);
        cdf[i * NPc + j] = acc;
      }
    }
    var n = spec.n, NW = 22;
    var F = new Float32Array(n * 13), Cb = new Uint8Array(n * 8);
    var k = 0, tries = 0;
    var ros = spec.rosettes || [];
    function put(root, nrm, dir, len, wid, r, kind, ca, cb, specK) {
      var o = k * 13;
      F[o] = root[0]; F[o + 1] = root[1]; F[o + 2] = root[2];
      F[o + 3] = nrm[0]; F[o + 4] = nrm[1]; F[o + 5] = nrm[2];
      F[o + 6] = dir[0]; F[o + 7] = dir[1]; F[o + 8] = dir[2];
      F[o + 9] = len; F[o + 10] = wid; F[o + 11] = r; F[o + 12] = kind;
      var q = k * 8;
      // store sqrt (gamma-ish) for precision in bytes
      Cb[q] = Math.min(255, Math.sqrt(ca[0]) * 255); Cb[q + 1] = Math.min(255, Math.sqrt(ca[1]) * 255); Cb[q + 2] = Math.min(255, Math.sqrt(ca[2]) * 255); Cb[q + 3] = specK * 255;
      Cb[q + 4] = Math.min(255, Math.sqrt(cb[0]) * 255); Cb[q + 5] = Math.min(255, Math.sqrt(cb[1]) * 255); Cb[q + 6] = Math.min(255, Math.sqrt(cb[2]) * 255); Cb[q + 7] = 255;
      k++;
    }
    // whiskers first (so LOD never drops them)
    for (var s = -1; s <= 1; s += 2) {
      for (var w = 0; w < NW / 2; w++) {
        var wr = w / (NW / 2 - 1);
        var wx = 0.445 + rnd() * 0.035, wphi = (1.32 + wr * 0.62 + (rnd() - 0.5) * 0.12) * s;
        surfN(wx, wphi, P, N, T);
        var d = [0.28 + rnd() * 0.3, 0.42 - wr * 0.95 + (rnd() - 0.5) * 0.2, s * 1.0];
        var l = Math.hypot(d[0], d[1], d[2]); d[0] /= l; d[1] /= l; d[2] /= l;
        var wl = 0.07 + rnd() * 0.1 + 0.04 * Math.sin(wr * 3.14);
        var cw = spec.whisker || [0.82, 0.8, 0.76];
        put([P[0], P[1], P[2]], [N[0], N[1], N[2]], d, wl, 0.00075, rnd(), 1, scl(cw, 0.8), cw, 0.6);
      }
    }
    while (k < n && tries < n * 30) {
      tries++;
      // pick cell by cdf
      var u = rnd() * acc, lo = 0, hi = NXc * NPc - 1;
      while (lo < hi) { var m = (lo + hi) >> 1; if (cdf[m] < u) lo = m + 1; else hi = m; }
      var ci = (lo / NPc) | 0, cj = lo % NPc;
      var x = -XE + (2 * XE) * (ci + rnd()) / NXc, phi = ((cj + rnd()) / NPc) * Math.PI * 2;
      surfN(x, phi, P, N, T);
      if (N[1] < -0.6 && P[1] < 0.035 && P[0] < -0.12) continue;   // hind belly sits on the floor; chest shows when it stands up
      var de = Math.min(Math.hypot(P[0] - eyeL[0], P[1] - eyeL[1], P[2] - eyeL[2]), Math.hypot(P[0] - eyeRt[0], P[1] - eyeRt[1], P[2] - eyeRt[2]));
      if (de < EYE_R * 0.98) continue;
      var r1 = rnd(), r2 = rnd(), r3 = rnd();
      var L = lenAt(P);
      // flow: toward rump along surface, combed down the flanks
      var fx = -T[0], fy = -T[1] - 0.42 * (1 - Math.abs(N[1])), fz = -T[2];
      // clumps: low-frequency swirl
      var cn = U.noise3(P[0] * 14 + 3, P[1] * 14 + 7, P[2] * 14 + 1) - 0.5;
      var cn2 = U.noise3(P[0] * 31 + 9, P[1] * 31 + 2, P[2] * 31 + 5) - 0.5;
      var lean = spec.lean;
      // rosettes (abyssinian whorls): hair radiates away from each centre
      var rw = 0, rx = 0, ry = 0, rz = 0;
      for (var q = 0; q < ros.length; q++) {
        var rc = ros[q], dx = P[0] - rc[0], dy = P[1] - rc[1], dz = P[2] - rc[2];
        var d2 = dx * dx + dy * dy + dz * dz, wgt = Math.exp(-d2 / (rc[3] * rc[3]));
        var dl = Math.sqrt(d2) + 1e-4;
        rx += dx / dl * wgt; ry += dy / dl * wgt; rz += dz / dl * wgt; rw += wgt;
      }
      if (rw > 0.001) {
        var mixr = Math.min(1, rw * 1.6);
        var fl = Math.hypot(fx, fy, fz) || 1;
        fx = fx / fl * (1 - mixr) + rx / Math.max(rw, 0.3) * mixr;
        fy = fy / fl * (1 - mixr) + ry / Math.max(rw, 0.3) * mixr;
        fz = fz / fl * (1 - mixr) + rz / Math.max(rw, 0.3) * mixr;
        lean = U.lerp(lean, spec.lean + 0.14, mixr);
        L *= 1 + 0.25 * mixr;
      }
      // tangent-plane basis for jitter
      var bx = N[1] * fz - N[2] * fy, by = N[2] * fx - N[0] * fz, bz = N[0] * fy - N[1] * fx;
      var jit = cn * 0.9 + cn2 * 0.5 + (r1 - 0.5) * 0.35;
      fx += bx * jit; fy += by * jit; fz += bz * jit;
      // project to tangent plane
      var dn = fx * N[0] + fy * N[1] + fz * N[2];
      fx -= dn * N[0]; fy -= dn * N[1]; fz -= dn * N[2];
      var l2 = Math.hypot(fx, fy, fz) || 1; fx /= l2; fy /= l2; fz /= l2;
      lean *= 0.75 + r2 * 0.5 + cn2 * 0.5;
      var cl = Math.cos(lean), sl = Math.sin(lean);
      var dir = [fx * cl + N[0] * sl, fy * cl + N[1] * sl, fz * cl + N[2] * sl];
      var col = spec.coat(P, r3);
      var fd = PM.faceDetail(P);
      if (fd[0] > 0 || fd[1] > 0) {
        var sk = spec.skin, dk = 1 - 0.9 * fd[1];
        col = { a: scl(mixc(col.a, sk, fd[0] * 0.9), dk), b: scl(mixc(col.b, sk, fd[0] * 0.9), dk), k: col.k };
      }
      var len = L * (0.72 + r2 * 0.5 + cn * 0.35);
      var wid = spec.width * (0.75 + r1 * 0.5) * U.lerp(1, 0.6, U.smooth(0.3, 0.47, P[0]));
      var spk = col.k === 2 ? 0.95 : col.k === 1 ? 0.55 : 0.4;
      put([P[0], P[1], P[2]], [N[0], N[1], N[2]], dir, len, wid, r1, 0, col.a, col.b, spk);
    }
    return { f: F, c: Cb, n: k };
  };

  // strand ribbon template: (s, side)
  PM.strandTemplate = function (segs) {
    var v = [], idx = [];
    for (var i = 0; i < segs; i++) { var s = i === 0 ? 0 : Math.pow(i / segs, 0.85); v.push(s, -1, s, 1); }
    v.push(1, 0);
    for (i = 0; i < segs - 1; i++) { var a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    var e = (segs - 1) * 2; idx.push(e, e + 1, e + 2);
    return { v: new Float32Array(v), idx: new Uint16Array(idx), count: idx.length };
  };

  // ---- eyes: two spheres; attr: pos, local normal, axis ----
  PM.buildEyes = function (scale) {
    var NA = 18, NB = 12, pos = [], loc = [], axis = [], side = [], idx = [];
    for (var s = 1; s >= -1; s -= 2) {
      var e = PM.eye(s), base = pos.length / 3, r = EYE_R * (scale || 1);
      for (var i = 0; i <= NB; i++) {
        var th = Math.PI * i / NB;
        for (var j = 0; j <= NA; j++) {
          var ph = 2 * Math.PI * j / NA;
          var nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
          pos.push(e.p[0] + nx * r, e.p[1] + ny * r, e.p[2] + nz * r);
          loc.push(nx, ny, nz); axis.push(e.n[0], e.n[1], e.n[2]); side.push(s);
        }
      }
      for (i = 0; i < NB; i++) for (j = 0; j < NA; j++) {
        var a = base + i * (NA + 1) + j, b = a + NA + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    return { pos: new Float32Array(pos), loc: new Float32Array(loc), axis: new Float32Array(axis), side: new Float32Array(side), idx: new Uint16Array(idx) };
  };

  // ---- ears: petal flaps. attr: pos, nrm, ear(a, side) ----
  PM.earBase = function (s) { return landmark(EAR_X, EAR_PHI, s, 0.014); };
  PM.buildEars = function () {
    var NA = 10, NB = 14, pos = [], nrm = [], ear = [], idx = [];
    var P = [0, 0, 0], N = [0, 0, 0], Q = [0, 0, 0];
    for (var s = 1; s >= -1; s -= 2) {
      var base = pos.length / 3, grid = [];
      // the pinna grows from a base line that runs around the head (along phi), opens forward and flops back/down
      surfN(EAR_X, EAR_PHI * s, P, N);
      surf(EAR_X, (EAR_PHI + 0.01) * s, Q);
      var tx = Q[0] - P[0], ty = Q[1] - P[1], tz = Q[2] - P[2], tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
      var B = [P[0] - N[0] * 0.012, P[1] - N[1] * 0.012, P[2] - N[2] * 0.012];
      var Lf = 0.105, cx = 0, cn = 0;
      for (var i = 0; i <= NA; i++) {
        var a = i / NA;
        var th = 0.15 + a * 1.25;                         // angle from the outward normal toward the back
        if (i > 0) { var thm = 0.15 + (a - 0.5 / NA) * 1.25; cn += Math.cos(thm) * Lf / NA; cx += Math.sin(thm) * Lf / NA; }
        var wx = a < 0.4 ? U.lerp(0.034, 0.064, U.smooth(0, 0.4, a)) : 0.064 * Math.sqrt(Math.max(0.0, 1 - Math.pow((a - 0.4) / 0.605, 2)));
        for (var j = 0; j <= NB; j++) {
          var b = (j / NB) * 2 - 1;
          var cup = (b * b - 0.35) * 0.024 * (0.35 + a) + Math.sin(b * 4.0 + a * 3.0) * 0.003 * a;
          var fn = Math.sin(th), fx = Math.cos(th);       // flap-face normal (in n / +x plane)
          var on = cn + fn * cup, ox = -cx + fx * cup;
          var bb = b * wx + 0.012 * a;                    // slides down the side a little toward the tip
          grid.push([
            B[0] + N[0] * on + ox + tx * bb,
            B[1] + N[1] * on + ty * bb - 0.035 * a * a,
            B[2] + N[2] * on + tz * bb
          ]);
          ear.push(a, s);
        }
      }
      for (i = 0; i <= NA; i++) for (j = 0; j <= NB; j++) {
        var p = grid[i * (NB + 1) + j];
        var pa = grid[Math.min(NA, i + 1) * (NB + 1) + j], pb = grid[Math.max(0, i - 1) * (NB + 1) + j];
        var pc = grid[i * (NB + 1) + Math.min(NB, j + 1)], pd = grid[i * (NB + 1) + Math.max(0, j - 1)];
        var ux = pa[0] - pb[0], uy = pa[1] - pb[1], uz = pa[2] - pb[2], vx = pc[0] - pd[0], vy = pc[1] - pd[1], vz = pc[2] - pd[2];
        var nx = uy * vz - uz * vy, nyy = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, nyy, nz) || 1;
        pos.push(p[0], p[1], p[2]); nrm.push(nx / l, nyy / l, nz / l);
      }
      for (i = 0; i < NA; i++) for (j = 0; j < NB; j++) {
        var q = base + i * (NB + 1) + j, rI = q + NB + 1;
        idx.push(q, rI, q + 1, q + 1, rI, rI + 1);
      }
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), ear: new Float32Array(ear), idx: new Uint16Array(idx) };
  };

  // ---- pose + CPU mirror of the GLSL deformer (must stay in sync with shaders.js) ----
  PM.newPose = function () {
    return { headYaw: 0, headPitch: 0, headRoll: 0, bend: 0, rear: 0, stretch: 0, squash: 0, fat: 0, jaw: 0, chewSide: 0, nose: 0, breath: 0, twist: 0, cheek: 0, rumpBend: 0, puff: 0, earL: 0, earR: 0, lid: 0 };
  };
  function sst(a, b, x) { var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  PM.deform = function (pose, p0) {
    var x = p0[0], y = p0[1], z = p0[2];
    var bump = sst(-0.5, -0.32, x) * (1 - sst(0.02, 0.24, x));
    z *= 1 + (pose.fat + pose.breath) * bump; y *= 1 + 0.45 * pose.fat * bump;
    y *= 1 - pose.squash; z *= 1 + 0.55 * pose.squash;
    var wj = sst(0.27, 0.42, x) * (1 - sst(0.11, 0.18, y));
    y -= pose.jaw * 0.028 * wj; z += pose.chewSide * 0.012 * wj;
    var wc = sst(0.2, 0.3, x) * (1 - sst(0.38, 0.47, x)) * (1 - sst(0.16, 0.28, y));
    z += (z > 0 ? 1 : -1) * pose.cheek * 0.014 * wc;
    y += pose.nose * 0.007 * sst(0.43, 0.5, x);
    var k = 1 + pose.stretch, ik = 1 / Math.sqrt(k), xr = x;
    x = -0.3 + (x + 0.3) * k; y *= ik; z *= ik;
    var wh = sst(0.04, 0.30, xr), px = -0.3 + 0.47 * k, py = 0.19 * ik, c, s, t;
    // roll (about x)
    var a = pose.headRoll * wh; c = Math.cos(a); s = Math.sin(a);
    t = (y - py) * c - z * s; z = (y - py) * s + z * c; y = py + t;
    // pitch (about z): positive = nose up
    a = pose.headPitch * wh; c = Math.cos(a); s = Math.sin(a);
    t = (x - px) * c - (y - py) * s; y = py + (x - px) * s + (y - py) * c; x = px + t;
    // yaw (about y): positive = toward +z
    a = pose.headYaw * wh; c = Math.cos(a); s = Math.sin(a);
    t = (x - px) * c - z * s; z = (x - px) * s + z * c; x = px + t;
    // body bend
    a = pose.bend * sst(-0.32, 0.2, xr) - pose.rumpBend * (1 - sst(-0.42, -0.05, xr)); c = Math.cos(a); s = Math.sin(a);
    px = -0.3 + 0.2 * k;
    t = (x - px) * c - z * s; z = (x - px) * s + z * c; x = px + t;
    // rear up
    a = pose.rear * sst(-0.38, 0.1, xr); c = Math.cos(a); s = Math.sin(a);
    px = -0.27; py = 0.06;
    t = (x - px) * c - (y - py) * s; y = py + (x - px) * s + (y - py) * c; x = px + t;
    // twist
    a = pose.twist * xr; c = Math.cos(a); s = Math.sin(a);
    t = (y - 0.17) * c - z * s; z = (y - 0.17) * s + z * c; y = 0.17 + t;
    return [x, y, z];
  };
})();
