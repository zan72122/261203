// a06 — the hay pile: a big mound of loose hay in the corner of the pen. Guinea pigs push
// themselves into it head first, travel underneath (the pile heaves where they are) and
// peek out somewhere else. Mound + every stalk are generated and drawn here; nothing is loaded.
(function () {
  'use strict';
  var A = window.A06, M = A.M, U = A.U, G = A.G, S = A.Shaders, R = A.Render, PM = A.PigModel;
  var H = (A.Hay = { cx: 0.335, cz: -0.705, a: 0.245, b: 0.165, hmax: 0.15, n: 2.6, X0: 0.205, X1: 0.43, XIN: 0.31, grow: 0, scale: 0, pouring: false, parts: [], user: null });
  var gl, P = {}, mesh, strands, pb, PF, PC, MAXP = 160, ST = 64;
  var bump = new Float32Array(12), bumpP = new Float32Array(12), ZERO12 = new Float32Array(12);
  var b0 = { x: H.cx, z: H.cz, fx: 0, fz: 1, k: 1, hump: 0, cover: 0, shake: 0 }, trail = [[H.cx, H.cz], [H.cx, H.cz]];
  H.top = [H.cx, 0.2, H.cz];

  // ---------- shape ----------
  H.dn0 = function (x, z) { var u = Math.abs((x - H.cx) / H.a), v = Math.abs((z - H.cz) / H.b); return Math.pow(Math.pow(u, H.n) + Math.pow(v, H.n), 1 / H.n); };
  // outward direction of the (smooth) outline
  H.grad = function (x, z) {
    var dx = x - H.cx, dz = z - H.cz, gx = (dx < 0 ? -1 : 1) * Math.pow(Math.abs(dx / H.a), H.n - 1) / H.a, gz = (dz < 0 ? -1 : 1) * Math.pow(Math.abs(dz / H.b), H.n - 1) / H.b, l = Math.hypot(gx, gz) || 1;
    return [gx / l, gz / l];
  };
  // the real outline is a little ragged
  H.dn = function (x, z) {
    var an = Math.atan2((z - H.cz) / H.b, (x - H.cx) / H.a);
    return H.dn0(x, z) * (1 + 0.04 * Math.sin(an * 5 + 1.3) + 0.028 * Math.sin(an * 9 + 4.1) + 0.016 * Math.sin(an * 15 + 0.7));
  };
  H.base = function (x, z) {
    var d = H.dn(x, z); if (d >= 1) return 0;
    var prof = Math.pow(1 - Math.pow(d, 2.3), 0.6);
    var lump = 0.84 + 0.24 * U.noise3(x * 8 + 3.1, 1.7, z * 8 + 8.2) + 0.1 * U.noise3(x * 21 + 1, 4.2, z * 21 + 5);
    var back = 1 + 0.14 * U.clamp((H.cz - z) / H.b, -1, 1);
    return H.hmax * prof * lump * back;
  };
  H.mask = function (x, z) { return U.smooth(1.0, 0.85, H.dn(x, z)); };
  H.heightAt = function (x, z) { return H.base(x, z) * H.scale; };
  // z of the front (camera side) edge at x; -9 beside the pile
  var FT = null, FN = 96;
  function frontExact(x) {
    var lo = H.cz, hi = H.cz + H.b * 1.3;
    for (var i = 0; i < 20; i++) { var m = (lo + hi) / 2; if (H.dn(x, m) < 1) lo = m; else hi = m; }
    return lo;
  }
  H.frontZ = function (x) {
    var u = (x - (H.cx - H.a)) / (2 * H.a) * FN;
    if (u <= 2 || u >= FN - 2) return -9;
    var i = Math.floor(u), f = u - i;
    return FT[i] + (FT[i + 1] - FT[i]) * f;
  };
  // somewhere else along the front, well away from x
  H.otherX = function (x) {
    var mid = (H.X0 + H.X1) / 2, gap = 0.16;
    return x < mid ? U.lerp(Math.min(H.X1, x + gap), H.X1, Math.random()) : U.lerp(H.X0, Math.max(H.X0, x - gap), Math.random());
  };
  // finger on the pile? (generous) -> [x, z]
  H.hit = function (ray) {
    if (H.grow < 1) return null;
    var ys = [0.15, 0.1, 0.05, 0.012];
    for (var i = 0; i < ys.length; i++) {
      if (ray.d[1] > -1e-4) return null;
      var t = (ys[i] - ray.o[1]) / ray.d[1], x = ray.o[0] + ray.d[0] * t, z = ray.o[2] + ray.d[2] * t;
      if (H.dn(x, z) < 1.06 && H.base(x, z) + 0.035 >= ys[i]) return [x, z];
    }
    return null;
  };

  // ---------- GLSL ----------
  var NOISE = [
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'float fbm(vec2 p){ float a = 0.5; float s = 0.0; for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }'
  ].join('\n');
  // height of the hay at p: the pile itself, pushed up by whoever is underneath
  var HAYH = [
    'uniform vec4 uBump[3];',    // x, z, facing x, facing z (slot 0 = the animal, 1-2 = the wake it leaves)
    'uniform vec4 uBumpP[3];',   // body size, hump height, cover 0..1, rustle
    'float gShake;',
    'float hayHeight(vec2 p, float B, float m){',
    '  float cov = 0.0; float hump = 0.0; gShake = 0.0;',
    '  for (int i = 0; i < 3; i++){',
    '    vec4 q = uBumpP[i]; vec2 d = p - uBump[i].xy; vec2 f = uBump[i].zw;',
    '    float t = clamp(dot(d, f), -0.085 * q.x, 0.085 * q.x);',
    '    float dist = length(d - f * t);',
    '    cov = max(cov, q.z * (0.118 * q.x + 0.016) * (1.0 - smoothstep(0.058 * q.x, 0.128 * q.x, dist)));',
    '    vec2 hc = d - f * 0.025 * q.x;',
    '    float g = exp(-dot(hc, hc) / (0.0072 * q.x * q.x + 1e-6));',
    '    hump = max(hump, q.y * g); gShake = max(gShake, q.w * g);',
    '  }',
    '  return max(B + m * hump, m * cov);',
    '}'
  ].join('\n');
  var moundV = [
    'attribute vec2 aPos; attribute vec4 aB;',   // B, dB/dx, dB/dz, cover mask
    'uniform mat4 uVP; uniform vec4 uGrow;',
    HAYH,
    'varying vec3 vW; varying vec3 vN; varying float vH;',
    'void main(){',
    '  float B = aB.x * uGrow.y; float e = 0.006;',
    '  float h = hayHeight(aPos, B, aB.w);',
    '  float hx = hayHeight(aPos + vec2(e, 0.0), B + aB.y * uGrow.y * e, aB.w);',
    '  float hz = hayHeight(aPos + vec2(0.0, e), B + aB.z * uGrow.y * e, aB.w);',
    '  vH = h; vW = vec3(aPos.x, h, aPos.y);',
    '  vN = vec3(-(hx - h) / e, 1.0, -(hz - h) / e);',
    '  gl_Position = uVP * vec4(vW, 1.0);',
    '}'
  ].join('\n');
  var moundF = [
    S.env, NOISE,
    'uniform vec3 uCam;',
    'varying vec3 vW; varying vec3 vN; varying float vH;',
    'void main(){',
    '  if (vH < 0.004) discard;',
    '  vec3 N = normalize(vN);',
    // packed stalks seen between the loose ones on top: crossing streaks, dark in the gaps
    '  float n1 = fbm(vec2(vW.x * 300.0 + vW.y * 120.0, vW.z * 30.0));',
    '  float n2 = fbm(vec2(vW.x * 34.0 - 7.0, vW.z * 280.0 + vW.y * 150.0));',
    '  float n3 = fbm(vW.xz * 22.0 + 4.0);',
    '  float fib = smoothstep(0.32, 0.7, max(n1, n2));',
    '  vec3 alb = mix(vec3(0.10, 0.085, 0.03), mix(vec3(0.36, 0.30, 0.12), vec3(0.24, 0.27, 0.09), n3), fib);',
    '  float ndl = max(0.0, dot(N, uSunDir));',
    '  float sh = shadowAt(vW + N * 0.006, 0.008) * sunMask(vW);',
    '  float ao = mix(0.45, 1.0, smoothstep(0.0, 0.08, vW.y));',
    '  vec3 c = alb * (ambientAt(N) * ao + uSunCol * ndl * sh);',
    '  gl_FragColor = vec4(tone(c), 1.0);',
    '}'
  ].join('\n');
  var moundDepthV = [
    'attribute vec2 aPos; attribute vec4 aB;',
    'uniform mat4 uVP; uniform vec4 uGrow;',
    HAYH,
    'varying float vZ; varying float vH;',
    'void main(){ float h = hayHeight(aPos, aB.x * uGrow.y, aB.w); vH = h; vec4 c = uVP * vec4(aPos.x, h, aPos.y, 1.0); vZ = c.z * 0.5 + 0.5; gl_Position = c; }'
  ].join('\n');
  var moundDepthF = [
    'varying float vZ; varying float vH;',
    'void main(){',
    '  if (vH < 0.006) discard;',
    '  vec4 e = fract(vZ * vec4(1.0, 255.0, 65025.0, 16581375.0));',
    '  e -= e.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);',
    '  gl_FragColor = e;',
    '}'
  ].join('\n');
  // one stalk = one instanced ribbon (same template as the fur)
  var hayV = [
    'attribute vec2 aStrand;',
    'attribute vec3 aRoot; attribute vec3 aNrm; attribute vec3 aDir;',
    'attribute vec4 aPrm;',          // length, width, random, when it lands while the pile is poured
    'attribute vec3 aExt;',          // cover mask, where along the stalk its anchor is, spare
    'attribute vec4 aColA; attribute vec4 aColB;',
    'uniform mat4 uVP; uniform vec3 uCam; uniform vec2 uView; uniform float uPix;',
    'uniform vec4 uGrow;',           // poured amount, height scale, time, width mul
    S.env, HAYH,
    'varying vec3 vAmb; varying vec3 vSun; varying vec3 vW;',
    'void main(){',
    '  float s = aStrand.x;',
    '  float land = clamp((uGrow.x - aPrm.w) / 0.22, 0.0, 1.0);',
    '  vAmb = vec3(0.0); vSun = vec3(0.0); vW = vec3(0.0);',
    '  if (land <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }',
    '  vec3 N = aNrm; vec3 D = aDir;',
    '  float B = aRoot.y * uGrow.y;',
    '  float h = hayHeight(aRoot.xz, B, aExt.x);',
    '  float w = clamp((h - B) / 0.035, 0.0, 1.0);',
    // whatever moves underneath lifts and shakes the stalks above it
    '  float jig = sin(uGrow.z * 34.0 + aPrm.z * 60.0) * min(gShake, 1.6);',
    '  D = normalize(D + N * (0.3 * w + 0.55 * jig) + vec3(jig * 0.5, 0.0, -jig * 0.4) * (0.4 + aPrm.z));',
    // tumbling down while the pile is being poured
    '  float fall = 1.0 - land;',
    '  float a = aPrm.z * 50.0 + uGrow.z * 7.0;',
    '  D = normalize(D + fall * 1.6 * vec3(sin(a), cos(a * 1.3), cos(a)));',
    '  vec3 side = normalize(cross(N, D) + vec3(1e-4));',
    '  float sc = s - aExt.y;',
    '  vec3 bendv = -N * 0.12 + side * (aPrm.z - 0.5) * 0.3;',
    '  vec3 p = vec3(aRoot.x, h, aRoot.z) + N * 0.004 + aPrm.x * (D * sc + bendv * sc * sc);',
    '  vec3 T = normalize(D + bendv * (2.0 * sc));',
    '  p.y += fall * (0.35 + 0.65 * fall) * 0.85;',
    '  p.y = max(p.y, 0.0012 + s * 0.001);',
    '  vec4 clip = uVP * vec4(p, 1.0);',
    '  vec4 clip2 = uVP * vec4(p + T * 0.004, 1.0);',
    '  vec2 sd = normalize((clip2.xy / clip2.w - clip.xy / clip.w) * uView + vec2(1e-5, 0.0));',
    '  float hw = max(aPrm.y * uGrow.w * uPix / clip.w, 0.6) * mix(1.0, 0.5, s);',
    '  clip.xy += vec2(-sd.y, sd.x) * aStrand.y * hw * 2.0 / uView * clip.w;',
    '  gl_Position = clip;',
    '  vec3 V = normalize(uCam - p);',
    '  vec3 alb = mix(aColA.rgb * aColA.rgb, aColB.rgb * aColB.rgb, s) * (1.0 + 0.3 * w * (0.5 + 0.5 * s));',   // lifted, ruffled hay catches the light
    '  float TL = dot(T, uSunDir); float sTL = sqrt(max(0.0, 1.0 - TL * TL));',
    '  float TV = dot(T, V); float sTV = sqrt(max(0.0, 1.0 - TV * TV));',
    '  float ndl = dot(N, uSunDir);',
    '  float wrap = clamp((ndl + 0.45) / 1.45, 0.0, 1.0);',
    '  float spec = pow(max(0.0, sTL * sTV - TL * TV), 18.0) * smoothstep(-0.1, 0.3, ndl);',
    '  vSun = uSunCol * (alb * wrap * mix(0.6, 1.0, sTL) + vec3(0.09, 0.08, 0.045) * spec);',
    '  vAmb = alb * ambientAt(normalize(N + T * 0.3)) * mix(0.6, 1.0, smoothstep(0.0, 0.05, p.y));',
    '  vW = p + N * 0.004;',
    '}'
  ].join('\n');

  // ---------- geometry ----------
  var COLS = [[214, 196, 124], [198, 182, 110], [176, 172, 100], [150, 154, 86], [228, 214, 158], [172, 144, 92], [126, 136, 76], [190, 186, 118], [206, 190, 128]].map(function (c) { return U.srgb(c[0], c[1], c[2]); });
  function buildMesh() {
    var NX = 76, NZ = 56, x0 = H.cx - H.a * 1.1, x1 = H.cx + H.a * 1.1, z0 = H.cz - H.b * 1.12, z1 = H.cz + H.b * 1.12;
    var nv = (NX + 1) * (NZ + 1), pos = new Float32Array(nv * 2), att = new Float32Array(nv * 4), idx = [], k = 0, e = 0.004, i, j;
    for (j = 0; j <= NZ; j++) for (i = 0; i <= NX; i++) {
      var x = U.lerp(x0, x1, i / NX), z = U.lerp(z0, z1, j / NZ);
      pos[k * 2] = x; pos[k * 2 + 1] = z;
      att[k * 4] = H.base(x, z);
      att[k * 4 + 1] = (H.base(x + e, z) - H.base(x - e, z)) / (2 * e);
      att[k * 4 + 2] = (H.base(x, z + e) - H.base(x, z - e)) / (2 * e);
      att[k * 4 + 3] = H.mask(x, z);
      k++;
    }
    for (j = 0; j < NZ; j++) for (i = 0; i < NX; i++) {
      var a = j * (NX + 1) + i, b = a + NX + 1;
      if (att[a * 4 + 3] + att[(a + 1) * 4 + 3] + att[b * 4 + 3] + att[(b + 1) * 4 + 3] + att[a * 4] + att[(a + 1) * 4] + att[b * 4] + att[(b + 1) * 4] <= 0) continue;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return { pos: G.buffer(pos), att: G.buffer(att), idx: G.buffer(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER), count: idx.length };
  }
  function putStalk(F, C, k, root, N, D, len, wid, r, arrive, mask, anchor, col, v) {
    var o = k * 16, q = k * 8, i;
    F[o] = root[0]; F[o + 1] = root[1]; F[o + 2] = root[2];
    F[o + 3] = N[0]; F[o + 4] = N[1]; F[o + 5] = N[2];
    F[o + 6] = D[0]; F[o + 7] = D[1]; F[o + 8] = D[2];
    F[o + 9] = len; F[o + 10] = wid; F[o + 11] = r; F[o + 12] = arrive;
    F[o + 13] = mask; F[o + 14] = anchor; F[o + 15] = 0;
    for (i = 0; i < 3; i++) { C[q + i] = Math.min(255, Math.sqrt(col[i] * v * 0.82) * 255); C[q + 4 + i] = Math.min(255, Math.sqrt(col[i] * v) * 255); }
    C[q + 3] = 255; C[q + 7] = 255;
  }
  function buildStrands(n) {
    var rnd = U.rng(4242), F = new Float32Array(n * 16), C = new Uint8Array(n * 8), k = 0, tries = 0, e = 0.004;
    while (k < n && tries < n * 60) {
      tries++;
      var x = H.cx + (rnd() * 2 - 1) * H.a * 1.1, z = H.cz + (rnd() * 2 - 1) * H.b * 1.12;
      var d = H.dn(x, z);
      if (d > 1.05) continue;                         // a few stragglers lie on the floor just outside
      var B = H.base(x, z), bx = (H.base(x + e, z) - H.base(x - e, z)) / (2 * e), bz = (H.base(x, z + e) - H.base(x, z - e)) / (2 * e);
      bx = U.clamp(bx, -3, 3); bz = U.clamp(bz, -3, 3);
      var slope = Math.sqrt(1 + bx * bx + bz * bz);
      if (rnd() * 3.4 > slope) continue;              // steeper = more surface = more stalks
      var N = [-bx / slope, 1 / slope, -bz / slope];
      var az = rnd() * 6.283, tx = Math.cos(az), tz = Math.sin(az), dt = tx * N[0] + tz * N[2];
      var T = [tx - dt * N[0], -dt * N[1], tz - dt * N[2]], tl = Math.hypot(T[0], T[1], T[2]) || 1;
      T[0] /= tl; T[1] /= tl; T[2] /= tl;
      var poke = rnd() > 0.86, el = poke ? 0.45 + rnd() * 0.8 : (rnd() - 0.42) * 0.36;
      var D = [T[0] * Math.cos(el) + N[0] * Math.sin(el), T[1] * Math.cos(el) + N[1] * Math.sin(el), T[2] * Math.cos(el) + N[2] * Math.sin(el)];
      var blade = rnd() < 0.4, len = (poke ? 0.04 + rnd() * 0.06 : 0.055 + rnd() * 0.08) * (blade ? 0.85 : 1.25), wid = blade ? 0.0016 + rnd() * 0.0013 : 0.0007 + rnd() * 0.0007;
      var v = 0.5 + 0.62 * rnd() * (0.55 + 0.45 * U.smooth(0.0, 0.07, B));    // deeper, lower stalks sit in shade
      putStalk(F, C, k, [x, B, z], N, D, len, wid, rnd(), 0.02 + 0.98 * rnd(), H.mask(x, z), poke ? 0.1 : 0.4, COLS[(rnd() * COLS.length) | 0], v);
      k++;
    }
    return { f: G.buffer(F), c: G.buffer(C), n: k };
  }
  // a few stalks that ride on a pig's head and back after it has been under the pile (pig rest space, fur shader)
  function buildHat() {
    var n = 9, rnd = U.rng(77), F = new Float32Array(n * 13), C = new Uint8Array(n * 8), a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
    for (var k = 0; k < n; k++) {
      var x = k < 5 ? 0.14 + rnd() * 0.16 : -0.3 + rnd() * 0.4, phi = (rnd() - 0.5) * 1.1, e = 0.004;
      PM.surf(x, phi, a); PM.surf(x + e, phi, b); PM.surf(x, phi + e, c);
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var N = [vy * uz - vz * uy, vz * ux - vx * uz, vx * uy - vy * ux], nl = Math.hypot(N[0], N[1], N[2]) || 1;
      N[0] /= nl; N[1] /= nl; N[2] /= nl; if (N[1] < 0) { N[0] = -N[0]; N[1] = -N[1]; N[2] = -N[2]; }
      var az = rnd() * 6.283, D = [Math.cos(az) * 0.5, 0.12, Math.sin(az)], dl = Math.hypot(D[0], D[1], D[2]);
      D[0] /= dl; D[1] /= dl; D[2] /= dl;
      var len = 0.17 + rnd() * 0.16, o = k * 13, q = k * 8, col = COLS[(rnd() * COLS.length) | 0];
      F[o] = a[0] + N[0] * 0.02 - D[0] * len * 0.5; F[o + 1] = a[1] + N[1] * 0.02 - D[1] * len * 0.5; F[o + 2] = a[2] + N[2] * 0.02 - D[2] * len * 0.5;
      F[o + 3] = N[0]; F[o + 4] = N[1]; F[o + 5] = N[2]; F[o + 6] = D[0]; F[o + 7] = D[1]; F[o + 8] = D[2];
      F[o + 9] = len; F[o + 10] = 0.0062; F[o + 11] = 0.5 + (rnd() - 0.5) * 0.3; F[o + 12] = 0;
      for (var i = 0; i < 3; i++) { C[q + i] = Math.sqrt(col[i] * 0.85) * 255; C[q + 4 + i] = Math.sqrt(col[i]) * 255; }
      C[q + 3] = 60; C[q + 7] = 255;
    }
    return { f: G.buffer(F), c: G.buffer(C), n: n };
  }

  H.init = function () {
    gl = R.gl;
    var i;
    FT = new Float32Array(FN + 1);
    for (i = 0; i <= FN; i++) FT[i] = frontExact(H.cx - H.a + 2 * H.a * i / FN);
    P.mound = G.program(moundV, moundF); P.depth = G.program(moundDepthV, moundDepthF); P.hay = G.program(hayV, S.furF);
    mesh = buildMesh();
    strands = buildStrands(17000);
    PF = new Float32Array(MAXP * 16); PC = new Uint8Array(MAXP * 8);
    pb = { f: G.buffer(PF, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW), c: G.buffer(PC, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW) };
    R.hat = buildHat();
  };

  // ---------- the pile is poured in ----------
  H.pour = function () { if (H.grow > 0) return; H.pouring = true; H.grow = 0.001; };
  H.ready = function () { return H.grow >= 1.2; };

  // ---------- loose bits kicked up ----------
  H.puff = function (x, y, z, n, pow, dx, dz) {
    for (var i = 0; i < n && H.parts.length < MAXP; i++) {
      var a = Math.random() * 6.283, sp = pow * (0.4 + Math.random() * 0.8), b = Math.random() * 6.283, el = (Math.random() - 0.5) * 1.2;
      H.parts.push({
        p: [x + (Math.random() - 0.5) * 0.05, y + Math.random() * 0.02, z + (Math.random() - 0.5) * 0.04],
        v: [Math.cos(a) * sp * 0.45 + (dx || 0) * sp, sp * (0.7 + Math.random() * 0.9), Math.sin(a) * sp * 0.45 + (dz || 0) * sp],
        d: [Math.cos(b) * Math.cos(el), Math.sin(el), Math.sin(b) * Math.cos(el)],
        w: [(Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16],
        age: 0, life: 0.9 + Math.random() * 0.8, len: 0.03 + Math.random() * 0.045, wid: 0.0013 + Math.random() * 0.0013, c: (Math.random() * COLS.length) | 0, r: Math.random(), v0: 0.75 + Math.random() * 0.35
      });
    }
  };
  H.resetTrail = function (pig) { trail[0][0] = trail[1][0] = pig.pos[0]; trail[0][1] = trail[1][1] = pig.pos[2]; };

  H.update = function (dt, W) {
    var i, k;
    if (H.pouring) { H.grow += dt * 0.43; if (H.grow >= 1.25) { H.grow = 1.25; H.pouring = false; } }
    H.scale = Math.pow(U.smooth(0, 1, H.grow / 1.08), 0.75);
    // who is underneath?
    var pg = null;
    for (i = 0; i < W.pigs.length; i++) if (W.pigs[i].state === 'hay' && W.pigs[i].hayPhase >= 2) pg = W.pigs[i];
    if (pg) {
      var f = pg.fwd();
      b0.x = pg.pos[0]; b0.z = pg.pos[2]; b0.fx = f[0]; b0.fz = f[1]; b0.k = pg.scale / 0.27;
      b0.hump = U.damp(b0.hump, pg.hayHumpT || 0, 9, dt); b0.cover = U.damp(b0.cover, pg.hayCoverT || 0, 14, dt); b0.shake = U.damp(b0.shake, pg.hayShakeT || 0, 8, dt);
    } else { b0.hump = U.damp(b0.hump, 0, 7, dt); b0.cover = U.damp(b0.cover, 0, 6, dt); b0.shake = U.damp(b0.shake, 0, 5, dt); }
    // the hay it has just passed under settles a moment later: two lagging humps
    trail[0][0] = U.damp(trail[0][0], b0.x, 3.4, dt); trail[0][1] = U.damp(trail[0][1], b0.z, 3.4, dt);
    trail[1][0] = U.damp(trail[1][0], trail[0][0], 2.6, dt); trail[1][1] = U.damp(trail[1][1], trail[0][1], 2.6, dt);
    var tk = pg && pg.hidden ? 1 : 0;
    H.trailAmt = U.damp(H.trailAmt || 0, tk, 4, dt);
    bump[0] = b0.x; bump[1] = b0.z; bump[2] = b0.fx; bump[3] = b0.fz;
    bumpP[0] = b0.k; bumpP[1] = b0.hump; bumpP[2] = b0.cover; bumpP[3] = b0.shake;
    for (k = 0; k < 2; k++) {
      var o = 4 + k * 4;
      bump[o] = trail[k][0]; bump[o + 1] = trail[k][1]; bump[o + 2] = b0.fx; bump[o + 3] = b0.fz;
      bumpP[o] = b0.k; bumpP[o + 1] = b0.hump * (k ? 0.34 : 0.6) * H.trailAmt; bumpP[o + 2] = 0; bumpP[o + 3] = b0.shake * (k ? 0.3 : 0.6) * H.trailAmt;
    }
    // loose bits
    for (i = H.parts.length - 1; i >= 0; i--) {
      var q = H.parts[i];
      q.age += dt;
      if (q.age > q.life) { H.parts.splice(i, 1); continue; }
      if (!q.rest) {
        var dr = Math.exp(-1.7 * dt);
        q.v[1] -= 3.4 * dt; q.v[0] *= dr; q.v[1] *= dr; q.v[2] *= dr;
        q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt;
        var d = q.d, w = q.w, cx = w[1] * d[2] - w[2] * d[1], cy = w[2] * d[0] - w[0] * d[2], cz = w[0] * d[1] - w[1] * d[0];
        d[0] += cx * dt; d[1] += cy * dt; d[2] += cz * dt;
        var dl = Math.hypot(d[0], d[1], d[2]) || 1; d[0] /= dl; d[1] /= dl; d[2] /= dl;
        var fl = 0.004 + (H.dn(q.p[0], q.p[2]) < 1 ? H.heightAt(q.p[0], q.p[2]) : 0);
        if (q.p[1] < fl && q.v[1] < 0) { q.p[1] = fl; q.rest = true; d[1] *= 0.15; q.life = Math.min(q.life, q.age + 0.5); }
      }
    }
  };

  function setU(p, grow, scale, wmul, bumps) {
    gl.uniform4f(p.u.uGrow, grow, scale, R.time, wmul);
    gl.uniform4fv(p.u.uBump, bumps ? bump : ZERO12); gl.uniform4fv(p.u.uBumpP, bumps ? bumpP : ZERO12);
  }
  function bindStalks(buf) {
    var F = gl.FLOAT;
    R.attr('aRoot', buf.f, 3, F, false, ST, 0, 1); R.attr('aNrm', buf.f, 3, F, false, ST, 12, 1); R.attr('aDir', buf.f, 3, F, false, ST, 24, 1);
    R.attr('aPrm', buf.f, 4, F, false, ST, 36, 1); R.attr('aExt', buf.f, 3, F, false, ST, 52, 1);
    R.attr('aColA', buf.c, 4, gl.UNSIGNED_BYTE, true, 8, 0, 1); R.attr('aColB', buf.c, 4, gl.UNSIGNED_BYTE, true, 8, 4, 1);
  }
  H.drawShadow = function () {
    if (H.grow <= 0.02) return;
    var p = P.depth; R.use(p); R.setEnv(p); setU(p, H.grow, H.scale, 1, true);
    R.attr('aPos', mesh.pos, 2); R.attr('aB', mesh.att, 4);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  };
  H.draw = function () {
    var np = H.parts.length, p, i;
    if (H.grow <= 0 && !np) return;
    if (H.grow > 0.02) {
      p = P.mound; R.use(p); R.setEnv(p); setU(p, H.grow, H.scale, 1, true);
      R.attr('aPos', mesh.pos, 2); R.attr('aB', mesh.att, 4);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }
    p = P.hay; R.use(p); R.setEnv(p);
    R.attr('aStrand', R.strand.v, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.strand.idx);
    if (H.grow > 0) {
      var lod = U.clamp(R.hairLod * 1.4, 0.55, 1);
      setU(p, H.grow, H.scale, 1 / Math.sqrt(lod), true);
      bindStalks(strands);
      G.inst.drawElementsInstancedANGLE(gl.TRIANGLES, R.strand.count, gl.UNSIGNED_SHORT, 0, Math.floor(strands.n * lod));
    }
    if (np) {
      for (i = 0; i < np; i++) {
        var q = H.parts[i], fade = U.smooth(q.life, q.life - 0.35, q.age);
        putStalk(PF, PC, i, q.p, [0, 1, 0], q.d, q.len * fade, q.wid, q.r, -1, 0, 0.5, COLS[q.c], q.v0);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, pb.f); gl.bufferSubData(gl.ARRAY_BUFFER, 0, PF.subarray(0, np * 16));
      gl.bindBuffer(gl.ARRAY_BUFFER, pb.c); gl.bufferSubData(gl.ARRAY_BUFFER, 0, PC.subarray(0, np * 8));
      setU(p, 2, 1, 1, false);
      bindStalks(pb);
      G.inst.drawElementsInstancedANGLE(gl.TRIANGLES, R.strand.count, gl.UNSIGNED_SHORT, 0, np);
    }
  };
})();
