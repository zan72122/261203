// a06 — the room: fleece mat on a wooden floor, soft-focus living room, pen wires,
// log tunnel, plate of vegetables, leaves (with bite masks), carrots, hay, dust in the sunbeam.
(function () {
  'use strict';
  var A = window.A06, M = A.M, U = A.U, G = A.G, S = A.Shaders, R = A.Render;
  var Sc = (A.Scene = {});
  var gl;

  var NOISE = [
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'float fbm(vec2 p){ float a = 0.5; float s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }'
  ].join('\n');
  var BLOBS = [
    'uniform vec4 uBlob[12];',
    'float blobAO(vec2 m){ float ao = 1.0;',
    '  for (int i = 0; i < 12; i++){ vec2 d = m - uBlob[i].xy; float r = uBlob[i].z; ao *= 1.0 - uBlob[i].w * exp(-dot(d, d) / (r * r)); }',
    '  return ao; }'
  ].join('\n');

  // ---------------- floor ----------------
  var floorV = [
    'attribute vec2 aPos;',
    'uniform mat4 uVP;',
    'varying vec3 vW;',
    'void main(){ vW = vec3(aPos.x, 0.0, aPos.y); gl_Position = uVP * vec4(vW, 1.0); }'
  ].join('\n');
  var floorF = [
    S.env, NOISE, BLOBS,
    'uniform vec3 uCam; uniform vec4 uMat;', // mat: x half, z near, z far, corner r
    'varying vec3 vW;',
    'void main(){',
    '  vec2 m = vW.xz;',
    '  vec3 V = normalize(uCam - vW);',
    '  vec2 mc = vec2(0.0, (uMat.y + uMat.z) * 0.5); vec2 mh = vec2(uMat.x, (uMat.y - uMat.z) * 0.5);',
    '  vec2 dq = abs(m - mc) - mh + uMat.w;',
    '  float md = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - uMat.w;',
    '  float aa = fwidth(md) + 0.0005;',
    '  float onMat = smoothstep(aa, -aa, md);',
    // fleece mat
    '  float n1 = fbm(m * 9.0); float n2 = fbm(m * 60.0 + 3.0); float fine = vnoise(m * 1400.0);',
    '  vec3 matA = vec3(0.27, 0.38, 0.37); vec3 matB = vec3(0.33, 0.44, 0.42);',
    '  vec3 alb = mix(matA, matB, n1 * 0.6 + n2 * 0.4);',
    '  vec2 g = m * 21.0; g.x += step(1.0, mod(floor(g.y), 2.0)) * 0.5;',
    '  vec2 gf = fract(g) - 0.5; float dd = length(gf);',
    '  float dotm = smoothstep(0.13, 0.10, dd + (n2 - 0.5) * 0.05);',
    '  alb = mix(alb, vec3(0.62, 0.64, 0.58), dotm * 0.85);',
    '  alb *= 0.86 + 0.28 * fine * (0.5 + 0.5 * n2);',
    '  vec2 wq = m * 7.0;',
    '  vec2 grad = vec2(cos(wq.x * 1.7 + sin(wq.y * 1.3) * 1.5) * 1.7, cos(wq.y * 2.1 + wq.x * 0.6) * 2.1 + cos(wq.x * 1.7 + sin(wq.y * 1.3) * 1.5) * cos(wq.y * 1.3) * 1.95);',
    '  vec3 N = normalize(vec3(-grad.x * 0.035, 1.0, -grad.y * 0.035));',
    // wooden floor outside the mat
    '  float plank = floor(m.x / 0.09); float pr = hash(vec2(plank, 3.0));',
    '  float zoff = pr * 1.7; float seam = abs(fract(m.x / 0.09) - 0.5);',
    '  float butt = abs(fract((m.y + zoff) / 0.9) - 0.5);',
    '  float grain = fbm(vec2(m.x * 160.0 + pr * 40.0, m.y * 9.0 + pr * 17.0));',
    '  vec3 wood = mix(vec3(0.42, 0.27, 0.15), vec3(0.56, 0.38, 0.22), grain) * (0.85 + 0.3 * pr);',
    '  wood *= 1.0 - 0.5 * smoothstep(0.485, 0.5, seam) - 0.4 * smoothstep(0.497, 0.5, butt);',
    '  float edge = smoothstep(0.035, 0.0, md) * (1.0 - onMat);',
    '  vec3 albF = mix(wood, alb, onMat);',
    '  vec3 Nn = normalize(mix(vec3(0.0, 1.0, 0.0), N, onMat));',
    '  float sh = shadowSoft(vW, 0.004, 0.006) * sunMask(vW);',
    '  float ndl = max(0.0, dot(Nn, uSunDir));',
    '  float ao = blobAO(m);',
    '  vec3 c = albF * (ambientAt(Nn) * ao * (1.0 - 0.4 * edge) + uSunCol * ndl * sh);',
    '  float fr = pow(1.0 - max(0.0, dot(Nn, V)), 4.0);',
    '  c += onMat * fr * 0.10 * (uSkyCol + uSunCol * sh * 0.3) * ao;',
    '  vec3 Rr = reflect(-V, Nn);',
    '  float glo = pow(max(0.0, dot(Rr, normalize(uFillDir + vec3(0.0, 0.25, 0.0)))), 12.0);',
    '  c += (1.0 - onMat) * (fr * 0.5 + 0.05) * (uSkyCol * 0.6 + uFillCol * glo * 2.5) * (0.6 + 0.4 * grain);',
    '  float fade = smoothstep(-1.55, -0.95, vW.z);',   // dissolve into the soft-focus room
    '  gl_FragColor = vec4(tone(c), fade);',
    '}'
  ].join('\n');

  // ---------------- soft-focus room behind the pen ----------------
  var backV = [
    'attribute vec2 aPos;',
    'uniform mat4 uIVP;',
    'varying vec3 vFar; varying vec3 vNear;',
    'void main(){',
    '  vec4 a = uIVP * vec4(aPos, -1.0, 1.0); vec4 b = uIVP * vec4(aPos, 1.0, 1.0);',
    '  vNear = a.xyz / a.w; vFar = b.xyz / b.w;',
    '  gl_Position = vec4(aPos, 0.9999, 1.0);',
    '}'
  ].join('\n');
  var backF = [
    S.env, NOISE,
    'varying vec3 vFar; varying vec3 vNear;',
    'float sbox(vec2 p, vec2 c, vec2 h, float s){ vec2 d = abs(p - c) - h; return smoothstep(s, -s, max(d.x, d.y)); }',
    'void main(){',
    '  vec3 ro = vNear; vec3 rd = normalize(vFar - vNear);',
    '  float ZW = -3.5;',
    '  float tW = (ZW - ro.z) / min(rd.z, -1e-4);',
    '  float tF = rd.y < -1e-4 ? -ro.y / rd.y : 1e9;',
    '  vec3 c;',
    '  if (tF < tW) {',
    '    vec3 P = ro + rd * tF;',
    '    float b = 0.0; vec3 wood = vec3(0.0);',
    '    for (int i = 0; i < 3; i++){ float pr = hash(vec2(floor(P.x / 0.09 + float(i - 1) * 0.5), 3.0)); wood += vec3(0.49, 0.32, 0.18) * (0.85 + 0.3 * pr) / 3.0; }',
    '    float sm = sunMask(P);',
    '    float nearWall = smoothstep(ZW + 0.5, ZW, P.z);',
    '    float sofaSh = sbox(P.xz, vec2(1.45, -3.0), vec2(1.05, 0.5), 0.25) * 0.55;',
    '    float potSh = smoothstep(0.42, 0.1, length(P.xz - vec2(-1.28, -3.0))) * 0.5;',
    '    c = wood * (ambientAt(vec3(0.0, 1.0, 0.0)) * (1.0 - 0.35 * nearWall) * (1.0 - sofaSh) * (1.0 - potSh) + uSunCol * uSunDir.y * sm);',
    '    float fr = pow(1.0 - max(0.0, -rd.y), 5.0);',
    '    c += fr * 0.55 * uSkyCol * (1.0 - sofaSh);',
    '  } else {',
    '    vec3 P = ro + rd * tW; vec2 q = P.xy;',
    '    vec3 wall = vec3(0.70, 0.64, 0.54) * (0.9 + 0.1 * smoothstep(-2.5, 1.5, q.x));',
    '    c = wall * (ambientAt(vec3(0.0, 0.0, 1.0)) * 1.25 + uFillCol * 0.5 * smoothstep(2.0, -2.0, q.x));',
    '    float base = smoothstep(0.105, 0.085, q.y);',
    '    c = mix(c, vec3(0.78, 0.76, 0.72) * (0.55 + 0.25 * smoothstep(0.0, 0.1, q.y)), base);',
    // sofa (soft blue-grey fabric) with a cushion seam and little wooden legs
    '    float sofa = sbox(q, vec2(1.45, 0.47), vec2(1.02, 0.36), 0.035);',
    '    vec3 fab = vec3(0.30, 0.38, 0.43) * (0.75 + 0.3 * smoothstep(0.1, 0.8, q.y));',
    '    fab *= 1.0 - 0.35 * smoothstep(0.03, 0.0, abs(q.y - 0.5)) - 0.25 * smoothstep(0.03, 0.0, abs(q.x - 1.4));',
    '    c = mix(c, fab * (uSkyCol + uFillCol) * 1.25, sofa);',
    '    float legs = max(sbox(q, vec2(0.55, 0.05), vec2(0.035, 0.06), 0.02), sbox(q, vec2(2.3, 0.05), vec2(0.035, 0.06), 0.02));',
    '    c = mix(c, vec3(0.16, 0.10, 0.06), legs * 0.9);',
    // potted plant
    '    float pot = sbox(q, vec2(-1.28, 0.17), vec2(0.16 - (0.3 - q.y) * 0.12, 0.17), 0.03);',
    '    c = mix(c, vec3(0.55, 0.27, 0.16) * (0.5 + 0.5 * smoothstep(-1.5, -1.1, q.x)), pot);',
    '    float lv = fbm(q * 5.0 + vec2(uTime * 0.03, 0.0));',
    '    float leaf = smoothstep(0.45, 0.2, length((q - vec2(-1.28, 0.72)) * vec2(1.0, 0.8)) + (lv - 0.5) * 0.45);',
    '    c = mix(c, mix(vec3(0.10, 0.22, 0.09), vec3(0.24, 0.40, 0.14), lv) * 1.1, leaf);',
    '  }',
    '  gl_FragColor = vec4(tone(c), 1.0);',
    '}'
  ].join('\n');

  // ---------------- generic lit props (vertex colours) ----------------
  var propV = [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aCol;',
    'uniform mat4 uVP; uniform mat4 uModel;',
    'varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying vec3 vL;',
    'void main(){ vec4 w = uModel * vec4(aPos, 1.0); vW = w.xyz; vN = (uModel * vec4(aNrm, 0.0)).xyz; vCol = aCol; vL = aPos; gl_Position = uVP * w; }'
  ].join('\n');
  var propF = [
    S.env, NOISE, BLOBS,
    'uniform vec3 uCam; uniform vec4 uMatl; uniform vec4 uClip; uniform vec3 uCore;', // matl: spec, gloss, grain, aoByBlob
    'varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying vec3 vL;',
    'void main(){',
    '  float jag = (vnoise(vL.yz * 900.0) - 0.5) * uClip.z;',
    '  if (vL.x < uClip.x + jag || vL.x > uClip.y + jag) discard;',
    '  vec3 N = normalize(vN); vec3 V = normalize(uCam - vW);',
    '  vec3 alb = vCol * (1.0 + uMatl.z * (fbm(vec2(vL.x * 30.0 + vL.z * 240.0, vL.y * 240.0)) - 0.5));',
    '  float inside = (gl_FrontFacing || uClip.z <= 0.0) ? 0.0 : 1.0;',
    '  if (inside > 0.5) { N = normalize(V + vec3(0.0, 0.4, 0.0)); alb = uCore * (0.9 + 0.2 * vnoise(vL.yz * 500.0)); }',
    '  float ndl = max(0.0, dot(N, uSunDir));',
    '  float sh = shadowAt(vW + N * 0.004, 0.005) * sunMask(vW);',
    '  float ao = mix(1.0, blobAO(vW.xz), uMatl.w) * mix(0.62, 1.0, smoothstep(0.0, 0.03, vW.y));',
    '  vec3 c = alb * (ambientAt(N) * ao + uSunCol * ndl * sh);',
    '  vec3 Rr = reflect(-V, N);',
    '  float fr = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(N, V)), 5.0);',
    '  c += uMatl.x * (1.0 - inside) * (uSunCol * sh * pow(max(0.0, dot(Rr, uSunDir)), uMatl.y) + uFillCol * 1.5 * pow(max(0.0, dot(Rr, uFillDir)), uMatl.y * 0.3) + uSkyCol * fr * 0.35) * ao;',
    '  gl_FragColor = vec4(tone(c), 1.0);',
    '}'
  ].join('\n');

  // ---------------- leaves ----------------
  var leafV = [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUV;',
    'uniform mat4 uVP; uniform mat4 uModel; uniform vec4 uFlop;', // x: droop bend, y: flutter phase, z: flutter amp
    'varying vec3 vW; varying vec3 vN; varying vec2 vUV;',
    'void main(){',
    '  vec3 p = aPos;',
    '  p.y += uFlop.z * sin(aUV.x * 9.0 + uFlop.y) * (aUV.y - 0.5) * 2.0 + uFlop.x * p.x * p.x;',
    '  vec4 w = uModel * vec4(p, 1.0); w.y = max(w.y, 0.0012);',
    '  vW = w.xyz; vN = (uModel * vec4(aNrm, 0.0)).xyz; vUV = aUV; gl_Position = uVP * w; }'
  ].join('\n');
  var leafF = [
    S.env, NOISE, BLOBS,
    'uniform vec3 uCam; uniform sampler2D uMask; uniform vec4 uCut; uniform vec3 uLeafA; uniform vec3 uLeafB;',
    'varying vec3 vW; varying vec3 vN; varying vec2 vUV;',
    'void main(){',
    '  vec4 m = texture2D(uMask, vUV);',
    '  float jag = (vnoise(vUV * vec2(30.0, 46.0)) - 0.5) * uCut.z;',
    '  if (m.a < 0.5 || vUV.x < uCut.x + jag || vUV.x > uCut.y + jag) discard;',
    '  vec3 N = normalize(vN); vec3 V = normalize(uCam - vW);',
    '  if (dot(N, V) < 0.0) N = -N;',
    '  float vein = m.r;',
    '  float nn = fbm(vUV * 26.0);',
    '  vec3 alb = mix(uLeafA, uLeafB, clamp(vein * 0.62 + smoothstep(0.4, 0.0, vUV.x) * 0.5 + (nn - 0.5) * 0.3 + (1.0 - abs(vUV.y - 0.5) * 2.0) * 0.12, 0.0, 1.0));',
    '  float rim = smoothstep(0.86, 0.5, m.a) + smoothstep(0.03, 0.0, min(vUV.x - uCut.x - jag, uCut.y + jag - vUV.x));',
    '  alb = mix(alb, uLeafB * 1.15, clamp(rim, 0.0, 1.0) * 0.7);',
    '  float ndl = dot(N, uSunDir);',
    '  float sh = shadowAt(vW + N * 0.004, 0.006) * sunMask(vW);',
    '  float ao = blobAO(vW.xz) * mix(0.75, 1.0, smoothstep(0.0, 0.02, vW.y));',
    '  vec3 c = alb * (ambientAt(N) * ao + uSunCol * max(ndl, 0.0) * sh);',
    '  c += alb * vec3(0.85, 1.0, 0.25) * uSunCol * max(-ndl, 0.0) * 0.75 * sh;',
    '  c += uSunCol * sh * 0.22 * pow(max(0.0, dot(reflect(-V, N), uSunDir)), 22.0) * (0.5 + nn);',
    '  c += uFillCol * 0.25 * pow(max(0.0, dot(reflect(-V, N), uFillDir)), 8.0) * ao;',
    '  gl_FragColor = vec4(tone(c), 1.0);',
    '}'
  ].join('\n');

  // ---------------- dust motes + screen sprites ----------------
  var dustV = [
    'attribute vec4 aSeed;',
    'uniform mat4 uVP; uniform float uPix;',
    S.env,
    'varying float vA;',
    'void main(){',
    '  float t = uTime * (0.012 + aSeed.w * 0.014);',
    '  vec3 p = vec3(-0.75 + fract(aSeed.x + t * 0.6) * 1.5, 0.03 + fract(aSeed.y + sin(t * 3.0 + aSeed.x * 20.0) * 0.04) * 0.42, -0.85 + fract(aSeed.z + t) * 1.15);',
    '  p.x += sin(uTime * 0.31 + aSeed.w * 40.0) * 0.02; p.y += sin(uTime * 0.23 + aSeed.x * 31.0) * 0.015;',
    '  vec4 c = uVP * vec4(p, 1.0);',
    '  vA = sunMask(p) * (0.35 + 0.65 * aSeed.w);',
    '  gl_Position = c; gl_PointSize = max(1.5, (0.0016 + aSeed.w * 0.0022) * uPix / c.w);',
    '}'
  ].join('\n');
  var dustF = [
    'varying float vA;',
    'void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.05, length(d)); gl_FragColor = vec4(vec3(1.0, 0.93, 0.78) * a * vA * 0.5, 1.0); }'
  ].join('\n');
  var sprV = [
    'attribute vec2 aPos;',
    'uniform vec4 uRect; uniform float uRot;', // centre xy (ndc), half size xy (ndc)
    'varying vec2 vUV;',
    'void main(){ vUV = aPos * 0.5 + 0.5; float c = cos(uRot); float s = sin(uRot); vec2 p = vec2(aPos.x * c - aPos.y * s, aPos.x * s + aPos.y * c);',
    '  gl_Position = vec4(uRect.xy + p * uRect.zw, 0.0, 1.0); }'
  ].join('\n');
  var sprF = [
    'uniform sampler2D uTex; uniform float uAlpha; varying vec2 vUV;',
    'void main(){ vec4 c = texture2D(uTex, vec2(vUV.x, 1.0 - vUV.y)); gl_FragColor = vec4(c.rgb, c.a * uAlpha); }'
  ].join('\n');
  var vigF = [
    'varying vec2 vUV;',
    'void main(){ vec2 d = vUV - 0.5; float v = smoothstep(0.42, 0.95, length(d * vec2(1.0, 0.86)) * 1.35); gl_FragColor = vec4(0.07, 0.04, 0.02, v * 0.42); }'
  ].join('\n');

  // ---------------- mesh building ----------------
  function MB() { this.p = []; this.n = []; this.c = []; this.i = []; }
  MB.prototype.v = function (p, n, c, m) {
    if (m) { p = M.xform(m, p); var o = M.xform(m, [0, 0, 0]), q = M.xform(m, n); n = [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; var l = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l]; }
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]);
    return this.p.length / 3 - 1;
  };
  // lathe around local x; prof = [[x, r], ...]; colFn(x, r, ang)
  MB.prototype.lathe = function (prof, segs, colFn, m, smoothProf) {
    for (var k = 0; k < prof.length - 1; k++) {
      var a = prof[k], b = prof[k + 1], dx = b[0] - a[0], dr = b[1] - a[1], l = Math.hypot(dx, dr) || 1;
      var nx = -dr / l, nr = dx / l, base = this.p.length / 3;
      var nxa = nx, nra = nr, nxb = nx, nrb = nr;
      if (smoothProf) {
        var p0 = prof[Math.max(0, k - 1)], p2 = prof[Math.min(prof.length - 1, k + 2)];
        var l1 = Math.hypot(b[0] - p0[0], b[1] - p0[1]) || 1, l2 = Math.hypot(p2[0] - a[0], p2[1] - a[1]) || 1;
        nxa = -(b[1] - p0[1]) / l1; nra = (b[0] - p0[0]) / l1; nxb = -(p2[1] - a[1]) / l2; nrb = (p2[0] - a[0]) / l2;
      }
      for (var j = 0; j <= segs; j++) {
        var an = (j / segs) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an);
        this.v([a[0], a[1] * cs, a[1] * sn], [nxa, nra * cs, nra * sn], colFn(a[0], a[1], an), m);
        this.v([b[0], b[1] * cs, b[1] * sn], [nxb, nrb * cs, nrb * sn], colFn(b[0], b[1], an), m);
      }
      for (j = 0; j < segs; j++) { var q = base + j * 2; this.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
  };
  MB.prototype.box = function (cx, cy, cz, hx, hy, hz, col) {
    var f = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (var k = 0; k < 6; k++) {
      var n = f[k], u = [n[1], n[2], n[0]], w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      var b = this.p.length / 3;
      for (var s = 0; s < 4; s++) {
        var a = s === 0 || s === 3 ? -1 : 1, c = s < 2 ? -1 : 1;
        this.v([cx + (n[0] + u[0] * a + w[0] * c) * hx, cy + (n[1] + u[1] * a + w[1] * c) * hy, cz + (n[2] + u[2] * a + w[2] * c) * hz], n, col);
      }
      this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  };
  MB.prototype.ellipsoid = function (cx, cy, cz, rx, ry, rz, col, na, nb) {
    na = na || 10; nb = nb || 7;
    var base = this.p.length / 3;
    for (var i = 0; i <= nb; i++) {
      var th = Math.PI * i / nb;
      for (var j = 0; j <= na; j++) {
        var ph = 2 * Math.PI * j / na, x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
        var n = [x / rx, y / ry, z / rz], l = Math.hypot(n[0], n[1], n[2]);
        this.v([cx + x * rx, cy + y * ry, cz + z * rz], [n[0] / l, n[1] / l, n[2] / l], col);
      }
    }
    for (i = 0; i < nb; i++) for (j = 0; j < na; j++) { var a = base + i * (na + 1) + j, b = a + na + 1; this.i.push(a, a + 1, b, a + 1, b + 1, b); }
  };
  MB.prototype.gpu = function () {
    return { pos: G.buffer(new Float32Array(this.p)), nrm: G.buffer(new Float32Array(this.n)), col: G.buffer(new Float32Array(this.c)), idx: G.buffer(new Uint16Array(this.i), gl.ELEMENT_ARRAY_BUFFER), count: this.i.length };
  };
  Sc.MB = MB;

  // layout (world metres)
  Sc.mat = [0.62, 0.42, -0.82, 0.07];
  Sc.tunnel = { x: -0.07, z: -0.6, yaw: -0.6, len: 0.3, hw: 0.084, h: 0.126 };
  Sc.tunnel.ax = [Math.cos(Sc.tunnel.yaw), -Math.sin(Sc.tunnel.yaw)];
  // world xz -> tunnel-local (u along the axis, v across)
  Sc.tunnel.local = function (x, z) { var T = Sc.tunnel, dx = x - T.x, dz = z - T.z; return [dx * T.ax[0] + dz * T.ax[1], -dx * T.ax[1] + dz * T.ax[0]]; };
  Sc.tunnel.world = function (u, v) { var T = Sc.tunnel; return [T.x + T.ax[0] * u - T.ax[1] * v, T.z + T.ax[1] * u + T.ax[0] * v]; };
  Sc.plate = { x: 0.135, z: 0.165, r: 0.088 };
  Sc.CARROT_L = 0.105; Sc.LEAF_L = 0.15; Sc.LEAF_W = 0.085;
  Sc.GIANT = { L: 0.44, W: 0.34 };

  function buildTunnel() {
    var mb = new MB(), T = Sc.tunnel, N = 11, rnd = U.rng(5);
    for (var k = 0; k < N; k++) {
      var a = Math.PI * (k + 0.5) / N, y = T.h * Math.sin(a) - 0.004, z = T.hw * Math.cos(a), r = 0.0135 + rnd() * 0.002, L = T.len / 2 + (rnd() - 0.5) * 0.012;
      var tint = 0.85 + rnd() * 0.3, m = M.trs(0, y, z, 0, 0, rnd() * 6, 1);
      var bark = U.srgb(150, 108, 70), cut = U.srgb(214, 178, 128);
      mb.lathe([[-L, 0.0001], [-L, r * 0.9], [-L + 0.004, r], [L - 0.004, r], [L, r * 0.9], [L, 0.0001]], 10, function (x, rr, an) {
        var end = Math.abs(x) > L - 0.001;
        var c = end ? cut : bark, v = tint * (end ? 0.75 + 0.25 * Math.cos(rr / r * 9) : 0.9 + 0.2 * Math.sin(an * 3 + x * 60));
        return [c[0] * v, c[1] * v, c[2] * v];
      }, m);
    }
    for (var q = 0; q < mb.p.length; q += 3) {
      var py = mb.p[q + 1] - 0.03, pz = mb.p[q + 2], pl = Math.hypot(py, pz) || 1;
      var inward = -(mb.n[q + 1] * py + mb.n[q + 2] * pz) / pl;
      var deep = 1 - Math.pow(Math.abs(mb.p[q]) / (T.len / 2), 3) * 0.5;
      var dk = 1 - 0.86 * U.smooth(-0.15, 0.55, inward) * deep;
      if (Math.abs(mb.n[q]) > 0.9) dk = 0.9;
      mb.c[q] *= dk; mb.c[q + 1] *= dk; mb.c[q + 2] *= dk;
    }
    return mb.gpu();
  }
  function buildPlate() {
    var mb = new MB(), P = Sc.plate, r = P.r, m = M.trs(0, 0, 0, 0, Math.PI / 2, 0, 1); // lathe x -> world y
    var white = U.srgb(236, 232, 222), blue = U.srgb(96, 150, 190);
    mb.lathe([[0.0, r * 0.62], [0.003, r * 0.66], [0.013, r * 0.985], [0.0155, r], [0.0135, r * 0.97], [0.006, r * 0.68], [0.0048, r * 0.6], [0.0045, 0.0001]], 40, function (x, rr) {
      return (rr > r * 0.9 && rr < r * 0.965 && x > 0.008) ? blue : white;
    }, m, true);
    return mb.gpu();
  }
  function buildWires() {
    var mb = new MB(), col = U.srgb(226, 224, 216), z = -0.875;
    for (var x = -0.7; x <= 0.701; x += 0.0295) mb.box(x, 0.22, z, 0.0012, 0.22, 0.0012, col);
    mb.box(0, 0.006, z, 0.72, 0.0022, 0.0022, col); mb.box(0, 0.44, z, 0.72, 0.0022, 0.0022, col); mb.box(0, 0.2, z, 0.72, 0.0016, 0.0016, col);
    mb.box(-0.71, 0.22, z, 0.004, 0.225, 0.004, col); mb.box(0.71, 0.22, z, 0.004, 0.225, 0.004, col);
    return mb.gpu();
  }
  function buildCarrot() {
    var mb = new MB(), L = Sc.CARROT_L, prof = [], n = 18;
    for (var i = 0; i <= n; i++) {
      var t = i / n, x = t * L * 0.93;
      var r = (0.0028 + 0.0092 * Math.pow(t, 0.75)) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), 9)), 0.5) * (1 + 0.03 * Math.sin(t * 40));
      prof.push([x, Math.max(0.0001, r)]);
    }
    var or = U.srgb(226, 98, 22), or2 = U.srgb(196, 78, 14), gr = U.srgb(92, 138, 52);
    mb.lathe(prof, 12, function (x, r, an) { var v = Math.sin(x * 620 + Math.sin(an * 2 + x * 90) * 1.5) > 0.82 ? 1 : 0; return [U.lerp(or[0], or2[0], v), U.lerp(or[1], or2[1], v), U.lerp(or[2], or2[2], v)]; }, null, true);
    mb.lathe([[L * 0.92, 0.0001], [L * 0.925, 0.004], [L, 0.0032], [L, 0.0001]], 8, function () { return gr; }, null, false);
    return mb.gpu();
  }
  function buildPaw() {
    var mb = new MB(), pink = U.srgb(226, 160, 150), pink2 = U.srgb(238, 182, 172);
    mb.ellipsoid(0, 0.0055, 0, 0.017, 0.0058, 0.011, pink, 8, 5);
    for (var k = -1; k <= 1; k++) mb.ellipsoid(0.019 - Math.abs(k) * 0.003, 0.0042, k * 0.0068, 0.009, 0.004, 0.0034, pink2, 6, 4);
    return mb.gpu();
  }
  function buildLeg() {
    var mb = new MB();
    mb.ellipsoid(0, 0, 0, 0.5, 1, 0.5, [1, 1, 1], 8, 6);
    return mb.gpu();
  }
  // leaf sheet: local x 0..1 (stem -> tip), z -0.5..0.5, y = ruffle. scaled by model matrix.
  function buildLeaf(nu, nv, ruffle, seed) {
    var pos = [], nrm = [], uv = [], idx = [], rnd = U.rng(seed), ph1 = rnd() * 6, ph2 = rnd() * 6;
    function h(u, v) {
      var e = Math.abs(v - 0.5) * 2, side = v < 0.5 ? ph1 : ph2;
      return ruffle * (Math.pow(e, 1.6) * (Math.sin(u * 21 + side) * 0.55 + Math.sin(u * 37 + side * 2.3) * 0.3 + 0.35) + 0.25 * Math.sin(u * 3.1 + ph1) * (1 - e) + 0.5 * e * e * u);
    }
    for (var i = 0; i <= nu; i++) for (var j = 0; j <= nv; j++) {
      var u = i / nu, v = j / nv, e = 0.01;
      var y = h(u, v), dyu = (h(u + e, v) - h(u - e, v)) / (2 * e), dyv = (h(u, v + e) - h(u, v - e)) / (2 * e);
      var n = [-dyu, 1, -dyv], l = Math.hypot(n[0], n[1], n[2]);
      pos.push(u, y, v - 0.5); nrm.push(n[0] / l, n[1] / l, n[2] / l); uv.push(u, v);
    }
    for (i = 0; i < nu; i++) for (j = 0; j < nv; j++) { var a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    return { pos: G.buffer(new Float32Array(pos)), nrm: G.buffer(new Float32Array(nrm)), uv: G.buffer(new Float32Array(uv)), idx: G.buffer(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER), count: idx.length };
  }
  // leaf outline + veins painted with canvas 2D into a mask (R = vein, A = present)
  function leafMaskCanvas(size, frill, seed) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    var g = c.getContext('2d'), rnd = U.rng(seed), n = 120, pts = [], i;
    function hw(u) { return 0.47 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.55) * (0.55 + 0.45 * Math.min(1, u * 3.2)); }
    for (i = 0; i <= n; i++) { var u = 0.02 + 0.96 * i / n; pts.push([u, 0.5 - hw((u - 0.02) / 0.96) * (1 + frill * (Math.sin(u * 70 + rnd() * 0.8) * 0.5 + (rnd() - 0.5) * 0.5))]); }
    for (i = n; i >= 0; i--) { u = 0.02 + 0.96 * i / n; pts.push([u, 0.5 + hw((u - 0.02) / 0.96) * (1 + frill * (Math.sin(u * 64 + 2 + rnd() * 0.8) * 0.5 + (rnd() - 0.5) * 0.5))]); }
    g.fillStyle = '#000'; g.beginPath();
    for (i = 0; i < pts.length; i++) { var x = pts[i][0] * size, y = U.clamp(pts[i][1], 0.012, 0.988) * size; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath(); g.fill();
    g.globalCompositeOperation = 'source-atop';
    g.strokeStyle = '#f00'; g.lineCap = 'round';
    // midrib
    g.lineWidth = size * 0.04; g.beginPath(); g.moveTo(0, size * 0.5); g.lineTo(size * 0.3, size * 0.5); g.stroke();
    g.lineWidth = size * 0.022; g.beginPath(); g.moveTo(size * 0.25, size * 0.5); g.lineTo(size * 0.7, size * 0.5); g.stroke();
    g.lineWidth = size * 0.012; g.beginPath(); g.moveTo(size * 0.65, size * 0.5); g.lineTo(size * 0.95, size * 0.5); g.stroke();
    for (i = 0; i < 9; i++) {
      var u0 = 0.06 + i * 0.095 + rnd() * 0.02;
      for (var s = -1; s <= 1; s += 2) {
        g.lineWidth = size * (0.011 - i * 0.0008);
        g.beginPath(); g.moveTo(u0 * size, size * 0.5);
        var ex = (u0 + 0.2 + rnd() * 0.06) * size, ey = (0.5 + s * (0.36 + rnd() * 0.1)) * size;
        g.quadraticCurveTo((u0 + 0.06) * size, (0.5 + s * 0.2) * size, ex, ey); g.stroke();
        g.lineWidth = size * 0.004;
        g.beginPath(); g.moveTo((u0 + 0.07) * size, (0.5 + s * 0.13) * size); g.lineTo((u0 + 0.2) * size, (0.5 + s * 0.14) * size); g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
    return c;
  }
  Sc.newGiantMask = function () {
    var c = leafMaskCanvas(256, 0.11, 77 + ((Math.random() * 100) | 0));
    var g = c.getContext('2d');
    // coarse occupancy grid for the pigs' brains
    var GW = 44, GH = 34, d = g.getImageData(0, 0, 256, 256).data, cells = new Uint8Array(GW * GH), count = 0;
    for (var j = 0; j < GH; j++) for (var i = 0; i < GW; i++) {
      var px = Math.floor((i + 0.5) / GW * 256), py = Math.floor((j + 0.5) / GH * 256);
      if (d[(py * 256 + px) * 4 + 3] > 128) { cells[j * GW + i] = 1; count++; }
    }
    if (!Sc.giantTex) Sc.giantTex = G.texture(256, 256, c, {});
    else { gl.bindTexture(gl.TEXTURE_2D, Sc.giantTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); }
    return { canvas: c, g: g, cells: cells, GW: GW, GH: GH, count: count, total: count, dirty: false };
  };
  // bite out of the giant leaf at mask uv, radius in uv units (ru along u, rv along v)
  Sc.biteGiant = function (mask, u, v, ru, rv) {
    var g = mask.g, n = 0;
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.ellipse(u * 256, v * 256, ru * 256, rv * 256, 0, 0, Math.PI * 2); g.fill();
    for (var k = 0; k < 3; k++) { var a = Math.random() * 6.28; g.beginPath(); g.ellipse((u + Math.cos(a) * ru * 0.8) * 256, (v + Math.sin(a) * rv * 0.8) * 256, ru * 110, rv * 110, 0, 0, Math.PI * 2); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    for (var j = 0; j < mask.GH; j++) for (var i = 0; i < mask.GW; i++) {
      if (!mask.cells[j * mask.GW + i]) continue;
      var du = ((i + 0.5) / mask.GW - u) / (ru * 1.08), dv = ((j + 0.5) / mask.GH - v) / (rv * 1.08);
      if (du * du + dv * dv < 1) { mask.cells[j * mask.GW + i] = 0; mask.count--; n++; }
    }
    mask.dirty = true;
    return n;
  };

  Sc.init = function () {
    gl = R.gl;
    Sc.prog = {
      floor: G.program(floorV, floorF), back: G.program(backV, backF), prop: G.program(propV, propF),
      leaf: G.program(leafV, leafF), dust: G.program(dustV, dustF), spr: G.program(sprV, sprF), vig: G.program(sprV, vigF)
    };
    Sc.floorBuf = G.buffer(new Float32Array([-3, -1.6, 3, -1.6, -3, 1.5, 3, -1.6, 3, 1.5, -3, 1.5]));
    Sc.quad = G.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]));
    Sc.blobs = new Float32Array(48);
    Sc.mesh = { tunnel: buildTunnel(), plate: buildPlate(), wires: buildWires(), carrot: buildCarrot(), paw: buildPaw(), leg: buildLeg() };
    Sc.leafMesh = buildLeaf(22, 12, 0.11, 3);
    Sc.giantMesh = buildLeaf(40, 26, 0.055, 9);
    Sc.leafTex = [G.texture(128, 128, leafMaskCanvas(128, 0.09, 21), {}), G.texture(128, 128, leafMaskCanvas(128, 0.12, 48), {})];
    // dust
    var rnd = U.rng(99), d = new Float32Array(70 * 4);
    for (var i = 0; i < d.length; i++) d[i] = rnd();
    Sc.dustBuf = G.buffer(d); Sc.dustN = 70;
    // scattered hay on the mat (drawn with the fur strand shader)
    var n = 300, F = new Float32Array(n * 13), Cb = new Uint8Array(n * 8);
    for (i = 0; i < n; i++) {
      var o = i * 13, cl = rnd() < 0.72, cx = cl ? 0.33 + (rnd() - 0.5) * 0.3 : (rnd() - 0.5) * 1.1, cz = cl ? -0.62 + (rnd() - 0.5) * 0.26 : -0.78 + rnd() * 1.05;
      var an = rnd() * 6.28, up = rnd() * 0.25;
      F[o] = cx; F[o + 1] = 0.001 + (cl ? rnd() * 0.012 : 0); F[o + 2] = cz; F[o + 3] = 0; F[o + 4] = 1; F[o + 5] = 0;
      F[o + 6] = Math.cos(an) * (1 - up); F[o + 7] = up; F[o + 8] = Math.sin(an) * (1 - up);
      F[o + 9] = 0.02 + rnd() * 0.045; F[o + 10] = 0.0006 + rnd() * 0.0006; F[o + 11] = rnd(); F[o + 12] = 0;
      var g2 = rnd(), col = [U.lerp(0.5, 0.36, g2), U.lerp(0.42, 0.4, g2), U.lerp(0.2, 0.16, g2)], q = i * 8;
      for (var k = 0; k < 3; k++) { Cb[q + k] = Math.sqrt(col[k] * 0.8) * 255; Cb[q + 4 + k] = Math.sqrt(col[k]) * 255; }
      Cb[q + 3] = 60; Cb[q + 7] = 255;
    }
    Sc.hay = { f: G.buffer(F), c: G.buffer(Cb), n: n };
    Sc.hayPig = { gpuFur: Sc.hay, pose: A.PigModel.newPose(), model: M.ident() };
    // hint hand sprite (drawn, not loaded)
    var hc = document.createElement('canvas'); hc.width = hc.height = 128;
    var hg = hc.getContext('2d');
    hg.translate(70, 80); hg.scale(0.74, 0.74); hg.lineJoin = 'round'; hg.lineCap = 'round';
    // a little carrot pinched in the fingers: carry this to them
    (function () {
      hg.save(); hg.translate(4, -56); hg.rotate(-2.6);
      hg.strokeStyle = 'rgba(60,40,30,0.35)'; hg.lineWidth = 9;
      hg.beginPath(); hg.moveTo(-4, -13); hg.quadraticCurveTo(-14, 0, -4, 13); hg.lineTo(62, 2); hg.quadraticCurveTo(66, 0, 62, -2); hg.closePath(); hg.stroke();
      hg.fillStyle = '#4f9a3a'; hg.beginPath(); hg.ellipse(-14, -5, 10, 4, -0.5, 0, 6.3); hg.ellipse(-15, 5, 10, 4, 0.5, 0, 6.3); hg.fill();
      hg.fillStyle = '#f08a2c'; hg.beginPath(); hg.moveTo(-4, -13); hg.quadraticCurveTo(-14, 0, -4, 13); hg.lineTo(62, 2); hg.quadraticCurveTo(66, 0, 62, -2); hg.closePath(); hg.fill();
      hg.strokeStyle = 'rgba(190,90,20,0.7)'; hg.lineWidth = 2;
      for (var q = 0; q < 4; q++) { hg.beginPath(); hg.moveTo(8 + q * 12, -7 + q * 1.6); hg.lineTo(10 + q * 12, -2 + q * 1.2); hg.stroke(); }
      hg.restore();
    })();
    function hand(fill, stroke, lw) {
      hg.beginPath();
      hg.moveTo(-10, -44); hg.quadraticCurveTo(0, -54, 10, -44); hg.lineTo(10, -8);
      hg.quadraticCurveTo(22, -14, 30, -6); hg.quadraticCurveTo(40, 4, 34, 24); hg.quadraticCurveTo(28, 46, 8, 48);
      hg.quadraticCurveTo(-16, 50, -26, 30); hg.quadraticCurveTo(-36, 12, -30, 2); hg.quadraticCurveTo(-22, -6, -10, 6); hg.closePath();
      if (stroke) { hg.strokeStyle = stroke; hg.lineWidth = lw; hg.stroke(); }
      hg.fillStyle = fill; hg.fill();
    }
    hand('rgba(60,40,30,0.35)', 'rgba(60,40,30,0.35)', 12);
    hand('#fffaf2', '#fffaf2', 5);
    Sc.handTex = G.texture(128, 128, hc, {});
  };

  function setBlobs(prog, world) {
    var b = Sc.blobs, k = 0, i;
    for (i = 0; i < 12; i++) b[i * 4 + 3] = 0;
    for (i = 0; i < world.pigs.length && k < 10; i++) {
      var pg = world.pigs[i], s = pg.scale / 0.27;
      if (pg.hidden) continue;
      var lift = U.clamp(1 - pg.pos[1] / 0.14, 0, 1);
      var fx = Math.cos(pg.yaw), fz = -Math.sin(pg.yaw), rearK = 1 - U.clamp(pg.pose.rear, 0, 1) * 0.7;
      b[k * 4] = pg.pos[0] - fx * 0.055 * s; b[k * 4 + 1] = pg.pos[2] - fz * 0.055 * s; b[k * 4 + 2] = 0.058 * s; b[k * 4 + 3] = 0.62 * lift; k++;
      b[k * 4] = pg.pos[0] + fx * 0.05 * s * rearK; b[k * 4 + 1] = pg.pos[2] + fz * 0.05 * s * rearK; b[k * 4 + 2] = 0.052 * s; b[k * 4 + 3] = 0.58 * lift * (0.4 + 0.6 * rearK); k++;
    }
    var T = Sc.tunnel;
    if (k < 12) { b[k * 4] = T.x - T.ax[0] * 0.07; b[k * 4 + 1] = T.z - T.ax[1] * 0.07; b[k * 4 + 2] = 0.085; b[k * 4 + 3] = 0.6; k++; }
    if (k < 12) { b[k * 4] = T.x + T.ax[0] * 0.07; b[k * 4 + 1] = T.z + T.ax[1] * 0.07; b[k * 4 + 2] = 0.085; b[k * 4 + 3] = 0.6; k++; }
    var Hy = A.Hay;
    if (Hy && Hy.scale > 0.02) for (i = -1; i <= 1 && k < 12; i++) { b[k * 4] = Hy.cx + i * 0.15; b[k * 4 + 1] = Hy.cz + 0.03; b[k * 4 + 2] = 0.15; b[k * 4 + 3] = 0.42 * Hy.scale; k++; }
    gl.uniform4fv(prog.u.uBlob, b);
  }
  var NOCLIP = [-1e6, 1e6, 0, 0];
  function drawMesh(mesh, model, matl, clip, core) {
    var p = Sc.prog.prop;
    gl.uniformMatrix4fv(p.u.uModel, false, model);
    gl.uniform4fv(p.u.uMatl, matl); gl.uniform4fv(p.u.uClip, clip || NOCLIP); gl.uniform3fv(p.u.uCore, core || [1, 1, 1]);
    R.attr('aPos', mesh.pos, 3); R.attr('aNrm', mesh.nrm, 3); R.attr('aCol', mesh.col, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }
  // model matrix from origin O, unit axis D (local x), and a preferred "up"; sx/sy/sz scale
  var _mm = new Float32Array(16);
  function axisModel(O, D, up, sx, sy, sz, out) {
    out = out || _mm;
    var zx = D[1] * up[2] - D[2] * up[1], zy = D[2] * up[0] - D[0] * up[2], zz = D[0] * up[1] - D[1] * up[0], l = Math.hypot(zx, zy, zz);
    if (l < 1e-4) { zx = 0; zy = 0; zz = 1; l = 1; }
    zx /= l; zy /= l; zz /= l;
    var yx = zy * D[2] - zz * D[1], yy = zz * D[0] - zx * D[2], yz = zx * D[1] - zy * D[0];
    out[0] = D[0] * sx; out[1] = D[1] * sx; out[2] = D[2] * sx; out[3] = 0;
    out[4] = yx * sy; out[5] = yy * sy; out[6] = yz * sy; out[7] = 0;
    out[8] = zx * sz; out[9] = zy * sz; out[10] = zz * sz; out[11] = 0;
    out[12] = O[0]; out[13] = O[1]; out[14] = O[2]; out[15] = 1;
    return out;
  }
  Sc.axisModel = axisModel;
  var tunnelM = null, IDENT = M.ident();
  var plateItems = null;

  Sc.drawShadow = function (world) {
    var p = R.prog.depth; R.use(p); R.setEnv(p);
    if (!tunnelM) tunnelM = M.trs(Sc.tunnel.x, 0, Sc.tunnel.z, Sc.tunnel.yaw, 0, 0, 1);
    gl.uniformMatrix4fv(p.u.uModel, false, tunnelM);
    R.attr('aPos', Sc.mesh.tunnel.pos, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, Sc.mesh.tunnel.idx);
    gl.drawElements(gl.TRIANGLES, Sc.mesh.tunnel.count, gl.UNSIGNED_SHORT, 0);
    if (A.Hay) A.Hay.drawShadow();
  };

  var LEAF_A = U.srgb(74, 140, 34), LEAF_B = U.srgb(196, 222, 128), GIANT_A = U.srgb(58, 128, 40), GIANT_B = U.srgb(206, 226, 150);
  var CARROT_CORE = U.srgb(250, 176, 84);
  function drawLeafItem(mesh, tex, model, cutA, cutB, jag, flop, big) {
    var p = Sc.prog.leaf;
    gl.uniformMatrix4fv(p.u.uModel, false, model);
    gl.uniform4f(p.u.uCut, cutA, cutB, jag, 0);
    gl.uniform4f(p.u.uFlop, flop[0], flop[1], flop[2], 0);
    gl.uniform3fv(p.u.uLeafA, big ? GIANT_A : LEAF_A); gl.uniform3fv(p.u.uLeafB, big ? GIANT_B : LEAF_B);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(p.u.uMask, 1); gl.activeTexture(gl.TEXTURE0);
    R.attr('aPos', mesh.pos, 3); R.attr('aNrm', mesh.nrm, 3); R.attr('aUV', mesh.uv, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  Sc.drawOpaque = function (world) {
    var p, i, P = Sc.plate;
    gl.disable(gl.CULL_FACE);
    // soft room
    p = Sc.prog.back; R.use(p); R.setEnv(p);
    gl.uniformMatrix4fv(p.u.uIVP, false, R.cam.ivp);
    gl.depthMask(false);
    R.attr('aPos', Sc.quad, 2); gl.drawArrays(gl.TRIANGLES, 0, 6);
    // floor (fades into the room)
    p = Sc.prog.floor; R.use(p); R.setEnv(p); setBlobs(p, world);
    gl.uniform4fv(p.u.uMat, Sc.mat);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    R.attr('aPos', Sc.floorBuf, 2); gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disable(gl.BLEND);
    // props
    p = Sc.prog.prop; R.use(p); R.setEnv(p); setBlobs(p, world);
    if (!tunnelM) tunnelM = M.trs(Sc.tunnel.x, 0, Sc.tunnel.z, Sc.tunnel.yaw, 0, 0, 1);
    drawMesh(Sc.mesh.wires, IDENT, [0.5, 30, 0, 0]);
    drawMesh(Sc.mesh.tunnel, tunnelM, [0.06, 8, 0.5, 0]);
    drawMesh(Sc.mesh.plate, M.trs(P.x, 0, P.z, 0, 0, 0, 1), [0.9, 60, 0, 1]);
    // carrots: on the plate + in play
    if (!plateItems) {
      plateItems = { carrots: [], leaves: [] };
      var cd = [[-0.058, 0.2, 0.3], [-0.04, -0.012, 0.75], [-0.062, 0.03, -0.25]];
      for (i = 0; i < cd.length; i++) { var a = cd[i][2]; plateItems.carrots.push(new Float32Array(axisModel([P.x + cd[i][0] - Math.cos(a) * 0.03, 0.017 + i * 0.004, P.z + cd[i][1] * 0.2 + Math.sin(a) * 0.03 - 0.01 + i * 0.022 - 0.02], [Math.cos(a), i === 1 ? 0.12 : 0.02, -Math.sin(a)], [0, 1, 0], 1, 1, 1))); }
      var ld = [[0.02, -0.02, 0.5], [0.035, 0.02, -0.4], [0.012, 0.03, 0.1]];
      for (i = 0; i < ld.length; i++) { a = ld[i][2]; plateItems.leaves.push(new Float32Array(axisModel([P.x + ld[i][0] - Math.cos(a) * 0.05, 0.012 + i * 0.006, P.z + ld[i][1] + Math.sin(a) * 0.05], [Math.cos(a), 0.06, -Math.sin(a)], [0, 1, 0], Sc.LEAF_L * 0.86, Sc.LEAF_L * 0.86, Sc.LEAF_W * 0.95))); }
    }
    var wob = world.plateWob || 0;
    for (i = 0; i < plateItems.carrots.length; i++) drawMesh(Sc.mesh.carrot, plateItems.carrots[i], [0.1, 10, 0.2, 0]);
    for (i = 0; i < world.foods.length; i++) {
      var f = world.foods[i];
      if (f.type !== 'carrot') continue;
      drawMesh(Sc.mesh.carrot, axisModel(f.O, f.D, f.up, 1, 1, 1), [0.1, 10, 0.2, 0], [f.sA, f.sB + 0.001, 0.004, 0], CARROT_CORE);
    }
    // paws + forelegs
    for (i = 0; i < world.pigs.length; i++) {
      var pg = world.pigs[i];
      if (!pg.paws || pg.hidden) continue;
      for (var k = 0; k < 4; k++) if (pg.paws[k].on) drawMesh(Sc.mesh.paw, pg.paws[k].m, [0.15, 10, 0, 0]);
    }
    // leaves
    p = Sc.prog.leaf; R.use(p); R.setEnv(p); setBlobs(p, world);
    for (i = 0; i < plateItems.leaves.length; i++) drawLeafItem(Sc.leafMesh, Sc.leafTex[i % 2], plateItems.leaves[i], -1, 2, 0, [0, 0, 0], false);
    for (i = 0; i < world.foods.length; i++) {
      f = world.foods[i];
      if (f.type !== 'leaf') continue;
      drawLeafItem(Sc.leafMesh, Sc.leafTex[f.variant], axisModel(f.O, f.D, f.up, Sc.LEAF_L, Sc.LEAF_L, Sc.LEAF_W), f.sA / Sc.LEAF_L, f.sB / Sc.LEAF_L, 0.03, [f.flop || 0, world.t * 5, f.flutter || 0], false);
    }
    var gi = world.giant;
    if (gi) {
      if (gi.mask.dirty) { gl.bindTexture(gl.TEXTURE_2D, Sc.giantTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gi.mask.canvas); gi.mask.dirty = false; }
      drawLeafItem(Sc.giantMesh, Sc.giantTex, gi.model, -1, 2, 0, [0, world.t * 4, gi.flutter || 0], true);
    }
    // hay bits (reuse the fur strand shader with a neutral pose)
    p = R.prog.fur; R.use(p); R.setEnv(p);
    gl.uniform4f(p.u.uP0, 0, 0, 0, 0); gl.uniform4f(p.u.uP1, 0, 0, 0, 0); gl.uniform4f(p.u.uP2, 0, 0, 0, 0); gl.uniform4f(p.u.uP3, 0, 0, 0, 0);
    gl.uniformMatrix4fv(p.u.uModel, false, IDENT);
    gl.uniform4f(p.u.uFur, 0.04, 0, 1, 1); gl.uniform3f(p.u.uSway, 0, 0, 0); gl.uniform3f(p.u.uTint, 1, 1, 1);
    gl.uniform4fv(p.u.uPet, new Float32Array(16)); gl.uniform3fv(p.u.uPetDir, new Float32Array(12));
    R.attr('aStrand', R.strand.v, 2);
    var F = gl.FLOAT, st = 52, h = Sc.hay;
    R.attr('aRoot', h.f, 3, F, false, st, 0, 1); R.attr('aNrm', h.f, 3, F, false, st, 12, 1); R.attr('aDir', h.f, 3, F, false, st, 24, 1); R.attr('aPrm', h.f, 4, F, false, st, 36, 1);
    R.attr('aColA', h.c, 4, gl.UNSIGNED_BYTE, true, 8, 0, 1); R.attr('aColB', h.c, 4, gl.UNSIGNED_BYTE, true, 8, 4, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.strand.idx);
    G.inst.drawElementsInstancedANGLE(gl.TRIANGLES, R.strand.count, gl.UNSIGNED_SHORT, 0, h.n);
    // the hay pile
    if (A.Hay) A.Hay.draw();
  };

  Sc.drawLate = function (world) {
    var p;
    gl.enable(gl.BLEND); gl.depthMask(false);
    // dust in the sunbeam
    p = Sc.prog.dust; R.use(p); R.setEnv(p);
    gl.blendFunc(gl.ONE, gl.ONE);
    R.attr('aSeed', Sc.dustBuf, 4); gl.drawArrays(gl.POINTS, 0, Sc.dustN);
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    // vignette
    p = Sc.prog.vig; R.use(p);
    gl.uniform4f(p.u.uRect, 0, 0, 1, 1); gl.uniform1f(p.u.uRot, 0);
    R.attr('aPos', Sc.quad, 2); gl.drawArrays(gl.TRIANGLES, 0, 6);
    // hint hand
    var h = world.hint;
    if (h && h.a > 0.01) {
      p = Sc.prog.spr; R.use(p);
      var sz = 0.2 * (1 + 0.06 * Math.sin(world.t * 6));
      gl.uniform4f(p.u.uRect, (h.x / R.cw) * 2 - 1 + sz * 0.25 * R.ch / R.cw, 1 - (h.y / R.ch) * 2 - sz * 0.8, sz * R.ch / R.cw, sz);
      gl.uniform1f(p.u.uRot, 0.35); gl.uniform1f(p.u.uAlpha, h.a * 0.92);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, Sc.handTex); gl.uniform1i(p.u.uTex, 0);
      R.attr('aPos', Sc.quad, 2); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
  };
})();
