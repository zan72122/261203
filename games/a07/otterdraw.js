// a07 — otter rendering: shell fur grown on the skinned implicit mesh, eyes, lids, whiskers.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var G = A.G, V = A.V, M = A.M, OM = A.OtterModel;
  var OD = (A.OtterDraw = {});
  var gl;

  // ---------- procedural textures ----------
  function voronoi(S, K, seed) {
    var rnd = A.RNG(seed);
    var px = new Float32Array(K * K), py = new Float32Array(K * K), r1 = new Float32Array(K * K), r2 = new Float32Array(K * K);
    for (var i = 0; i < K * K; i++) {
      px[i] = ((i % K) + 0.15 + rnd() * 0.7) / K; py[i] = (Math.floor(i / K) + 0.15 + rnd() * 0.7) / K;
      r1[i] = rnd(); r2[i] = rnd();
    }
    return { S: S, K: K, px: px, py: py, r1: r1, r2: r2 };
  }
  function strandTex(S, K, seed) {
    var v = voronoi(S, K, seed), d = new Uint8Array(S * S * 4);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var u = (x + 0.5) / S, w = (y + 0.5) / S, cx = Math.floor(u * K), cy = Math.floor(w * K);
      var best = 9, bi = 0;
      for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
        var gx = (cx + ox + K) % K, gy = (cy + oy + K) % K, id = gx + gy * K;
        var dx = v.px[id] - u, dy = v.py[id] - w;
        dx -= Math.round(dx); dy -= Math.round(dy);
        var dd = dx * dx + dy * dy;
        if (dd < best) { best = dd; bi = id; }
      }
      var o = (x + y * S) * 4;
      d[o] = Math.min(255, Math.sqrt(best) * K * 255);
      d[o + 1] = v.r1[bi] * 255; d[o + 2] = v.r2[bi] * 255; d[o + 3] = 255;
    }
    return d;
  }
  function clumpTex(S, K, seed) {
    var v = voronoi(S, K, seed), d = new Uint8Array(S * S * 4);
    for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
      var u = (x + 0.5) / S, w = (y + 0.5) / S, cx = Math.floor(u * K), cy = Math.floor(w * K);
      var b1 = 9, b2 = 9, bx = 0, by = 0, bi = 0;
      for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
        var gx = (cx + ox + K) % K, gy = (cy + oy + K) % K, id = gx + gy * K;
        var dx = v.px[id] - u, dy = v.py[id] - w;
        dx -= Math.round(dx); dy -= Math.round(dy);
        var dd = dx * dx + dy * dy;
        if (dd < b1) { b2 = b1; b1 = dd; bx = dx; by = dy; bi = id; } else if (dd < b2) b2 = dd;
      }
      var o = (x + y * S) * 4;
      // vector to the clump centre, in tile units, range ±0.25
      d[o] = A.clamp(0.5 + bx / 0.5, 0, 1) * 255; d[o + 1] = A.clamp(0.5 + by / 0.5, 0, 1) * 255;
      d[o + 2] = v.r1[bi] * 255;
      var s1 = Math.sqrt(b1), s2 = Math.sqrt(b2);
      d[o + 3] = Math.min(255, 2 * s1 / (s1 + s2) * 255);
    }
    return d;
  }
  // tileable value-noise fbm, RGBA = 4 decorrelated channels
  function noiseTex(S, seed) {
    var d = new Uint8Array(S * S * 4);
    for (var ch = 0; ch < 4; ch++) {
      var acc = new Float32Array(S * S), amp = 1, tot = 0;
      for (var oct = 0; oct < 6; oct++) {
        var K = 4 << oct; if (K > S) break;
        var rnd = A.RNG(seed + ch * 101 + oct * 13), g = new Float32Array(K * K);
        for (var i = 0; i < K * K; i++) g[i] = rnd();
        for (var y = 0; y < S; y++) for (var x = 0; x < S; x++) {
          var fx = x / S * K, fy = y / S * K, ix = Math.floor(fx), iy = Math.floor(fy);
          var tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
          var a = g[ix % K + (iy % K) * K], b = g[(ix + 1) % K + (iy % K) * K], c = g[ix % K + ((iy + 1) % K) * K], e = g[(ix + 1) % K + ((iy + 1) % K) * K];
          acc[x + y * S] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + e) * tx * ty);
        }
        tot += amp; amp *= 0.5;
      }
      for (var q = 0; q < S * S; q++) d[q * 4 + ch] = A.clamp(acc[q] / tot, 0, 1) * 255;
    }
    return d;
  }
  OD.noiseTex = noiseTex;

  // ---------- shared GLSL ----------
  // Frame uniforms + lighting helpers used by every material in the exhibit.
  A.GLSL_COMMON = [
    'uniform vec3 uCam;',
    'uniform vec3 uSun;',      // direction toward the key light
    'uniform vec3 uSunC;',
    'uniform vec3 uSkyC;',
    'uniform vec3 uGndC;',
    'uniform float uTime;',
    'uniform sampler2D uShadow;',
    'uniform mat4 uShadowM;',
    'uniform sampler2D uNoise;',
    'uniform vec4 uWater;',    // x: glass z, y: pool min x, z: enable(1)/reflection pass(-1), w: fog density
    'uniform vec4 uRip[6];',   // ripple sources: x, z, start time, strength
    'float unpackD(vec4 c){ return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }',
    'float shadowAt(vec3 wp, float bias){',
    '  vec4 sp = uShadowM * vec4(wp, 1.0);',
    '  vec3 s = sp.xyz * 0.5 + 0.5;',
    '  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;',
    '  float acc = 0.0; float tx = 1.0 / 1024.0;',
    '  for (int i = 0; i < 4; i++) {',
    '    vec2 o = vec2(mod(float(i), 2.0) - 0.5, floor(float(i) / 2.0) - 0.5) * 1.6 * tx;',
    '    acc += step(s.z - bias, unpackD(texture2D(uShadow, s.xy + o)));',
    '  }',
    '  return acc * 0.25;',
    '}',
    // water surface height field (shared by surface mesh, waterline and tint tests)
    'float waveH(vec2 p){',
    '  float t = uTime;',
    '  float h = sin(p.x * 9.0 + t * 1.7) * 0.0022 + sin(p.y * 13.0 - t * 2.1 + p.x * 4.0) * 0.0016 + sin((p.x + p.y) * 21.0 + t * 3.3) * 0.0009;',
    '  for (int i = 0; i < 6; i++) {',
    '    vec4 r = uRip[i];',
    '    float age = t - r.z;',
    '    if (r.w > 0.0 && age > 0.0 && age < 6.0) {',
    '      float d = distance(p, r.xy);',
    '      float front = age * 0.55;',
    '      float env = exp(-age * 0.75) * smoothstep(front + 0.05, front - 0.12, d) / (1.0 + d * 5.0);',
    '      h += sin((d - front) * 46.0) * 0.011 * r.w * env;',
    '    }',
    '  }',
    '  return h;',
    '}',
    'float caustic(vec3 wp){',
    '  vec2 p = wp.xz * 3.1 + wp.y * 0.6;',
    '  float t = uTime * 0.35;',
    '  float a = texture2D(uNoise, p * 0.23 + vec2(t * 0.11, t * 0.07)).r;',
    '  float b = texture2D(uNoise, p * 0.31 - vec2(t * 0.09, -t * 0.05) + a * 0.25).g;',
    '  float c = 1.0 - abs(a + b - 1.0) * 3.2;',
    '  c = clamp(c, 0.0, 1.0);',
    '  return c * c * c * 1.9;',
    '}',
    // light reaching a point: key (with caustics under water) — returns multiplier for the key light
    'float underwater(vec3 wp){ return (uWater.z > 0.5 && wp.y < 0.0 && wp.x > uWater.y - 0.02) ? 1.0 : 0.0; }',
    'vec3 keyLight(vec3 wp){',
    '  float uw = underwater(wp);',
    '  if (uw < 0.5) return uSunC;',
    '  float dep = clamp(-wp.y, 0.0, 1.0);',
    '  return uSunC * mix(vec3(1.0), vec3(0.55, 0.85, 0.9), clamp(dep * 1.6, 0.0, 1.0)) * (0.45 + caustic(wp) * smoothstep(0.0, 0.06, dep));',
    '}',
    // absorption + scattering along the view path inside the pool
    'vec3 waterFog(vec3 col, vec3 wp){',
    '  if (uWater.z < 0.5 || wp.y > 0.0 || wp.x < uWater.y - 0.02) return col;',
    '  vec3 rd = wp - uCam; float len = length(rd); rd /= len;',
    '  float tEnter = 0.0;',
    '  float tg = (uWater.x - uCam.z) / rd.z;',        // front glass
    '  float ts = (0.0 - uCam.y) / rd.y;',             // top surface
    '  vec3 gp = uCam + rd * tg;',
    '  if (gp.y < 0.0) tEnter = tg; else tEnter = max(ts, 0.0);',
    '  float path = max(len - tEnter, 0.0);',
    '  vec3 ext = vec3(1.9, 0.55, 0.42) * uWater.w;',
    '  vec3 tr = exp(-ext * path);',
    '  vec3 scat = vec3(0.10, 0.34, 0.36) * uSunC * 0.55;',
    '  return col * tr + scat * (1.0 - tr);',
    '}',
    'vec3 tone(vec3 c){',
    '  c = max(c, 0.0);',
    '  c = c * (1.0 + c * 0.18) / (1.0 + c * 0.72);',  // soft shoulder
    '  return sqrt(c);',
    '}'
  ].join('\n');

  var SKIN_VS = [
    'attribute vec3 aPos, aNrm, aFlow, aBone, aWgt;',
    'attribute vec4 aFur, aExt;',
    'uniform vec4 uB[81];',
    'uniform vec2 uCurl;',
    'uniform vec3 uKnuckle;',
    'vec3 bw(float fi, vec4 p){ int i = int(fi + 0.5) * 3; return vec3(dot(uB[i], p), dot(uB[i + 1], p), dot(uB[i + 2], p)); }',
    'vec2 rot2(vec2 v, float a){ float c = cos(a), s = sin(a); return vec2(v.x * c + v.y * s, -v.x * s + v.y * c); }',
    'void skin(out vec3 wp, out vec3 wn, out vec3 wf, out vec3 wax){',
    '  vec3 p = aPos, n = aNrm, f = aFlow;',
    '  if (aExt.y != 0.0) {',
    '    float curl = aExt.y < 0.0 ? uCurl.x : uCurl.y;',
    '    float d = p.x - uKnuckle.x;',
    '    float a2 = curl * 1.15 * smoothstep(uKnuckle.z - 0.003, uKnuckle.z + 0.003, d);',
    '    vec2 pv = vec2(uKnuckle.x + uKnuckle.z, uKnuckle.y);',
    '    p.xy = rot2(p.xy - pv, a2) + pv; n.xy = rot2(n.xy, a2); f.xy = rot2(f.xy, a2);',
    '    float a1 = curl * 0.95 * smoothstep(-0.004, 0.003, d);',
    '    pv = uKnuckle.xy;',
    '    p.xy = rot2(p.xy - pv, a1) + pv; n.xy = rot2(n.xy, a1); f.xy = rot2(f.xy, a1);',
    '  }',
    '  vec4 p4 = vec4(p, 1.0), n4 = vec4(n, 0.0), f4 = vec4(f, 0.0);',
    '  wp = bw(aBone.x, p4) * aWgt.x + bw(aBone.y, p4) * aWgt.y + bw(aBone.z, p4) * aWgt.z;',
    '  wn = normalize(bw(aBone.x, n4) * aWgt.x + bw(aBone.y, n4) * aWgt.y + bw(aBone.z, n4) * aWgt.z);',
    '  wf = normalize(bw(aBone.x, f4) * aWgt.x + bw(aBone.y, f4) * aWgt.y + bw(aBone.z, f4) * aWgt.z);',
    '  wax = normalize(bw(aBone.x, vec4(1.0, 0.0, 0.0, 0.0)));',
    '}'
  ].join('\n');

  var FUR_VS = SKIN_VS + '\n' + [
    'uniform mat4 uVP;',
    'uniform float uShell, uFluff, uWet, uSubmerged;',
    'uniform vec4 uShake;',    // roll-rate amp, phase, k along body, head-shake amp
    'uniform vec3 uGrav;',
    'uniform float uTime;',
    'uniform vec3 uFlowW;',    // water flow past the body (world) when swimming
    'varying vec3 vRest, vRN, vW, vN, vT;',
    'varying vec4 vFur;',
    'varying vec2 vMisc;',
    'void main(){',
    '  vec3 wp, wn, wf, wax; skin(wp, wn, wf, wax);',
    '  float fl = mix(1.0, uFluff, aFur.w);',
    '  float len = aFur.x * fl * mix(1.0, 0.62, uWet);',
    '  float lay = mix(mix(0.74, 0.2, clamp((fl - 1.0) * 0.8, 0.0, 1.0)), 0.88, uWet);',
    '  float h = uShell;',
    '  vec3 d0 = normalize(wn * (1.0 - lay) + wf * lay);',
    '  vec3 bend = (wf * 0.4 - wn * 0.22) * lay + uGrav * (0.35 + 0.65 * uWet) + uFlowW * uSubmerged;',
    // shake: fur whips opposite to the roll velocity travelling down the body
    '  float w = uShake.x * cos(uShake.y - uShake.z * aPos.x);',
    '  bend += cross(wax, wn) * (-w);',
    '  vec3 off = d0 * h + bend * (h * h);',
    '  wp += off * len;',
    '  vT = normalize(d0 + bend * (2.0 * h));',
    '  vRest = aPos; vRN = aNrm; vW = wp; vN = wn;',
    '  vFur = vec4(len, aFur.y, aFur.z, aExt.z);',
    '  vMisc = vec2(aExt.w, fl);',
    '  gl_Position = uVP * vec4(wp, 1.0);',
    '}'
  ].join('\n');

  var FUR_FS = [
    A.GLSL_COMMON,
    'uniform sampler2D uStrand, uClump;',
    'uniform float uShell, uWet, uSubmerged, uStep;',
    'uniform vec4 uFreq;',     // strand tiles/m for lod A, lod B, mix, clump tiles/m
    'uniform vec3 uNoseRest;',
    'varying vec3 vRest, vRN, vW, vN, vT;',
    'varying vec4 vFur;',
    'varying vec2 vMisc;',
    'void main(){',
    '  float h = uShell;',
    '  float naked = vFur.z;',
    '  vec3 an = abs(vRN);',
    '  vec2 uv = (an.x > an.y && an.x > an.z) ? vRest.zy : ((an.y > an.z) ? vRest.xz : vRest.xy);',
    '  float sr = 0.5, sr2 = 0.5, rel = 0.0, clumpEdge = 0.0;',
    '  if (h > 0.0) {',
    '    if (vFur.x < 0.0005 || naked > 0.5) discard;',
    '    float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);',
    '    h = max(h - jit * uStep, 0.004);',
    '    float wetC = uWet * (1.0 - 0.9 * uSubmerged);',
    '    vec4 cl = texture2D(uClump, uv * uFreq.w);',
    '    float ck = mix(0.10, 0.88, wetC) * pow(h, 0.8);',
    '    float inv = 1.0 / (1.0 - ck);',
    '    if (cl.a * inv > 1.0 + (1.0 - wetC) * 4.0) discard;',
    '    clumpEdge = min(cl.a * inv, 1.0);',
    '    vec2 root = uv - (cl.rg - 0.5) * (0.5 / uFreq.w) * (inv - 1.0);',
    '    float fq = cl.b < uFreq.z ? uFreq.y : uFreq.x;',
    '    vec4 st = texture2D(uStrand, root * fq);',
    '    float H = mix(0.42, 1.0, st.g);',
    '    rel = h / H;',
    '    if (rel > 1.0) discard;',
    '    float rad = 0.92 * (1.0 - rel * rel * mix(0.95, 0.8, uWet));',
    '    if (st.r > rad) discard;',
    '    sr = st.b; sr2 = st.g;',
    '  }',
    '  vec3 N = normalize(vN), T = normalize(vT), Vv = normalize(uCam - vW), L = uSun;',
    '  float pale = vFur.y, dark = vFur.w;',
    '  float mott = texture2D(uNoise, uv * 9.0).r;',
    // coat colours (linear)
    '  vec3 cDark = mix(vec3(0.085, 0.055, 0.037), vec3(0.125, 0.082, 0.054), mott);',
    '  vec3 cTip  = vec3(0.215, 0.150, 0.100);',
    '  vec3 cPale = mix(vec3(0.60, 0.53, 0.44), vec3(0.72, 0.66, 0.57), mott);',
    '  vec3 base = mix(cDark, cPale, pale);',
    '  vec3 tip = mix(cTip, cPale * 1.18, pale);',
    '  float tipK = smoothstep(0.35, 1.0, rel) * (1.0 - uWet * 0.75);',
    '  vec3 alb = mix(base, tip, tipK * (0.45 + 0.55 * sr));',
    '  alb *= mix(0.82, 1.18, sr2);',
    '  alb *= 1.0 - dark * 0.6;',
    '  alb *= mix(1.0, 0.56, uWet * (1.0 - 0.5 * pale));',
    '  float fluffK = clamp((vMisc.y - 1.0) * 0.6, 0.0, 1.0);',
    '  alb = mix(alb, alb * 1.25 + 0.02, fluffK * h);',
    '  vec3 keyC = keyLight(vW);',
    '  float sh = shadowAt(vW + N * 0.004, 0.006);',
    '  float NL = dot(N, L);',
    '  float wrap = clamp((NL + 0.5) / 1.5, 0.0, 1.0);',
    '  float TL = dot(T, L);',
    '  float kd = sqrt(max(0.0, 1.0 - TL * TL));',
    '  float diff = wrap * mix(1.0, kd, 0.55);',
    '  vec3 Hh = normalize(L + Vv);',
    '  float TH = dot(T, Hh);',
    '  float sinTH = sqrt(max(0.0, 1.0 - TH * TH));',
    '  float gate = smoothstep(-0.25, 0.35, NL);',
    '  float spec = pow(sinTH, mix(26.0, 120.0, uWet)) * mix(0.16, 0.62, uWet) + pow(sinTH, 7.0) * 0.07;',
    '  float occ = mix(0.22, 1.0, pow(h, 0.75));',
    '  occ *= mix(1.0, 0.72 + 0.28 * (1.0 - clumpEdge), uWet * step(0.001, h));',
    '  vec3 amb = mix(uGndC, uSkyC, N.y * 0.5 + 0.5);',
    '  float fres = pow(1.0 - max(dot(N, Vv), 0.0), 3.0);',
    '  vec3 col;',
    '  if (naked > 0.5) {',
    // bare skin: nose leather, paw pads, eyelid rims, mouth
    '    float bump = texture2D(uNoise, uv * 55.0).g;',
    '    vec3 skinC = vec3(0.075, 0.050, 0.045) * (0.7 + 0.6 * bump);',     // nose / lids
    '    float gloss = mix(0.06, 0.55, smoothstep(0.034, 0.018, length(vRest - uNoseRest)));',
    '    if (vRest.y < -0.1) { skinC = vec3(0.20, 0.125, 0.11) * (0.75 + 0.5 * bump); gloss = 0.18; }',  // pads
    '    if (naked > 1.5) { skinC = vec3(0.34, 0.11, 0.10) * (0.8 + 0.3 * bump); gloss = 0.5; }',        // mouth
    // nostrils: two dark commas on the nose pad
    '    vec3 q = vRest - uNoseRest;',
    '    float nost = smoothstep(0.0034, 0.0020, length(vec2(abs(q.z) - 0.0052, q.y + 0.0014) * vec2(1.0, 1.25))) * step(0.0, q.x + 0.004);',
    '    skinC *= 1.0 - 0.85 * nost;',
    '    float nl = clamp(NL * 0.7 + 0.3, 0.0, 1.0);',
    '    float sp = pow(max(dot(N, Hh), 0.0), 60.0) * gloss * 1.6 * (1.0 - nost);',
    '    col = skinC * (amb + keyC * nl * sh) + keyC * sp * sh + uSkyC * fres * 0.25 * gloss;',
    '  } else {',
    '    float under = h > 0.0 ? 1.0 : mix(0.55, 0.8, uWet);',     // base layer = dense underfur
    '    col = alb * under * (amb * occ + keyC * diff * sh * occ);',
    '    col += keyC * spec * gate * sh * mix(vec3(0.75, 0.62, 0.48), vec3(1.0, 0.93, 0.84), uWet) * (0.25 + 0.75 * h) * (0.4 + 0.6 * pale + 0.35 * uWet);',
    // back-light rim through the outer hairs
    '    col += (uSkyC * 0.6 + keyC * 0.35 * clamp(dot(-Vv, L) * 0.5 + 0.6, 0.0, 1.0)) * alb * fres * h * (2.2 - 1.2 * uWet);',
    // trapped air: silvery film when submerged
    '    float uw = underwater(vW) * uSubmerged;',
    '    col = mix(col, col * 0.8 + vec3(0.20, 0.27, 0.28) * uSunC * (fres * 0.85 + 0.035) * (0.5 + 0.5 * mott), uw);',
    '  }',
    '  col = waterFog(col, vW);',
    '  gl_FragColor = vec4(tone(col), 1.0);',
    '}'
  ].join('\n');

  // depth-only (shadow map) skinned
  var DEPTH_VS = SKIN_VS + '\n' + [
    'uniform mat4 uVP;',
    'uniform float uFluff, uWet;',
    'varying float vD;',
    'void main(){ vec3 wp, wn, wf, wax; skin(wp, wn, wf, wax);',
    '  wp += wn * aFur.x * mix(1.0, uFluff, aFur.w) * mix(0.45, 0.25, uWet);',
    '  gl_Position = uVP * vec4(wp, 1.0); vD = gl_Position.z * 0.5 + 0.5; }'
  ].join('\n');
  var DEPTH_FS = [
    'varying float vD;',
    'vec4 packD(float d){ vec4 e = fract(d * vec4(1.0, 255.0, 65025.0, 16581375.0)); e -= e.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0); return e; }',
    'void main(){ gl_FragColor = packD(clamp(vD, 0.0, 0.999)); }'
  ].join('\n');
  A.GLSL_PACKD = 'vec4 packD(float d){ vec4 e = fract(d * vec4(1.0, 255.0, 65025.0, 16581375.0)); e -= e.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0); return e; }';

  // eyes: glossy dark beads; lids are a slightly larger shell cut by angle
  var EYE_VS = [
    'attribute vec3 aPos, aNrm;',
    'uniform mat4 uVP, uHead;',
    'uniform vec3 uCenter;',
    'uniform float uScale;',
    'varying vec3 vN, vW, vL;',
    'void main(){ vec4 w = uHead * vec4(uCenter + aPos * uScale, 1.0); vW = w.xyz; vN = (uHead * vec4(aNrm, 0.0)).xyz; vL = aNrm;',
    '  gl_Position = uVP * w; }'
  ].join('\n');
  var EYE_FS = [
    A.GLSL_COMMON,
    'uniform vec4 uLid;',      // upper lid angle limit (cos), lower lid, isLid, side
    'uniform vec3 uLook;',     // pupil direction in eye-local space
    'uniform float uWet;',
    'varying vec3 vN, vW, vL;',
    'void main(){',
    '  vec3 N = normalize(vN), Vv = normalize(uCam - vW);',
    '  vec3 l = normalize(vL);',
    '  vec3 keyC = keyLight(vW);',
    '  vec3 col;',
    '  if (uLid.z > 0.5) {',
    // lid: covers from the top down to uLid.x and from the bottom up to uLid.y (measured on local Y, tilted)
    '    float yy = l.y * 0.96 + l.x * 0.12 - abs(l.z) * 0.02;',
    '    if (yy < uLid.x && yy > uLid.y) discard;',
    '    float edge = min(abs(yy - uLid.x), abs(yy - uLid.y));',
    '    vec3 c = vec3(0.085, 0.056, 0.040) * (0.55 + 0.45 * smoothstep(0.0, 0.25, edge));',
    '    float nl = clamp(dot(N, uSun) * 0.6 + 0.4, 0.0, 1.0);',
    '    col = c * (mix(uGndC, uSkyC, N.y * 0.5 + 0.5) + keyC * nl * 0.42);',     // lids sit in the shade of the brow fur
    '  } else {',
    '    float iris = smoothstep(0.80, 0.93, dot(l, normalize(uLook)));',
    '    vec3 c = mix(vec3(0.030, 0.019, 0.013), vec3(0.008, 0.006, 0.006), iris);',
    '    float nl = clamp(dot(N, uSun) * 0.5 + 0.5, 0.0, 1.0);',
    '    col = c * (uSkyC + keyC * nl);',
    '    vec3 R = reflect(-Vv, N);',
    // key light glint + soft window + sky dome reflection
    '    float g1 = pow(max(dot(R, uSun), 0.0), 260.0) * 7.0;',
    '    float g2 = smoothstep(0.93, 0.98, dot(R, normalize(uSun + vec3(-0.5, 0.25, 0.2)))) * 0.2;',
    '    float fr = pow(1.0 - max(dot(N, Vv), 0.0), 4.0);',
    '    vec3 env = mix(uGndC * 0.6, uSkyC * 1.3, smoothstep(-0.2, 0.6, R.y));',
    '    col += keyC * (g1 + g2) + env * (0.08 + 0.16 * fr);',
    '  }',
    '  col = waterFog(col, vW);',
    '  gl_FragColor = vec4(tone(col), 1.0);',
    '}'
  ].join('\n');

  var WHISK_VS = [
    'attribute vec3 aRoot, aDir;',
    'attribute vec4 aPar;',     // t, side, length, droop+phase*10
    'uniform mat4 uVP, uHead;',
    'uniform vec3 uCam;',
    'uniform float uTime, uFan, uWet, uPx;',
    'varying float vT;',
    'void main(){',
    '  float t = aPar.x, len = aPar.z;',
    '  float droop = fract(aPar.w), ph = floor(aPar.w) * 0.1;',
    '  vec3 d = aDir;',
    '  d.x += uFan * 0.5; d = normalize(d);',
    '  float tw = sin(uTime * 11.0 + ph * 40.0) * 0.012 * (0.3 + abs(uFan) * 2.0) + sin(uTime * 1.7 + ph * 9.0) * 0.01;',
    '  vec3 p = aRoot + d * (len * t) + vec3(-0.25, -droop - uWet * 0.5, 0.0) * (len * t * t * 0.55) + vec3(0.0, tw, tw * 0.5) * t;',
    '  vec4 w = uHead * vec4(p, 1.0);',
    '  vec3 wd = normalize((uHead * vec4(d + vec3(-0.25, -droop, 0.0) * t, 0.0)).xyz);',
    '  vec3 side = normalize(cross(wd, normalize(uCam - w.xyz)));',
    '  float wid = mix(1.0, 0.2, t) * uPx;',
    '  w.xyz += side * aPar.y * wid;',
    '  vT = t;',
    '  gl_Position = uVP * w;',
    '}'
  ].join('\n');
  var WHISK_FS = [
    A.GLSL_COMMON,
    'varying float vT;',
    'uniform float uAlpha;',
    'void main(){',
    '  vec3 c = mix(vec3(0.62, 0.58, 0.52), vec3(0.95, 0.93, 0.88), smoothstep(0.0, 0.25, vT)) * (uSkyC + uSunC * 0.7);',
    '  gl_FragColor = vec4(tone(c), uAlpha * (1.0 - vT * 0.5));',
    '}'
  ].join('\n');

  // ---------- init ----------
  OD.init = function () {
    gl = G.gl;
    var model = OM.build();
    OD.mesh = G.mesh(model.attrs, model.index);
    OD.bindInv = OM.bindMatrices().map(function (m) { return M.invAffine(m); });
    OD.texStrand = G.texture(256, 256, strandTex(256, 32, 11), { mip: false });
    OD.texClump = G.texture(128, 128, clumpTex(128, 8, 29), { mip: false });
    var attribs = ['aPos', 'aNrm', 'aFlow', 'aBone', 'aWgt', 'aFur', 'aExt'];
    OD.pFur = G.program('fur', FUR_VS, FUR_FS, attribs);
    OD.pDepth = G.program('otterDepth', DEPTH_VS, DEPTH_FS, attribs);
    var sp = A.Mesher.sphere(1, 20, 14);
    OD.eyeMesh = G.mesh({ aPos: { data: new Float32Array(sp.pos), size: 3 }, aNrm: { data: new Float32Array(sp.nrm), size: 3 } }, new Uint16Array(sp.idx));
    OD.pEye = G.program('eye', EYE_VS, EYE_FS, ['aPos', 'aNrm']);
    var wh = OM.buildWhiskers();
    OD.whiskMesh = G.mesh(wh.attrs, wh.index);
    OD.pWhisk = G.program('whisk', WHISK_VS, WHISK_FS, ['aRoot', 'aDir', 'aPar']);
    OD.boneBuf = new Float32Array(81 * 4);
    OD.headM = M.ident();
  };

  // world bone matrices (27 × mat4) → skinning palette (3 rows per bone)
  OD.setPose = function (world) {
    var buf = OD.boneBuf;
    for (var i = 0; i < OM.B.N; i++) {
      var m = M.mul(world[i], OD.bindInv[i]);
      var o = i * 12;
      buf[o] = m[0]; buf[o + 1] = m[4]; buf[o + 2] = m[8]; buf[o + 3] = m[12];
      buf[o + 4] = m[1]; buf[o + 5] = m[5]; buf[o + 6] = m[9]; buf[o + 7] = m[13];
      buf[o + 8] = m[2]; buf[o + 9] = m[6]; buf[o + 10] = m[10]; buf[o + 11] = m[14];
      if (i === OM.B.HEAD) OD.headM = m;
    }
  };

  // st: {fluff, wet, submerged, curl:[l,r], shake:[..], grav:[..], flowW, lidU, lidL, look, fan}
  OD.draw = function (F, st, shells, depthPass) {
    var p, u;
    if (depthPass) {
      p = OD.pDepth; gl.useProgram(p.prog); u = p.u;
      gl.uniformMatrix4fv(u.uVP, false, F.vp);
      gl.uniform4fv(u.uB, OD.boneBuf);
      gl.uniform2f(u.uCurl, st.curl[0], st.curl[1]);
      gl.uniform3f(u.uKnuckle, OM.KNUCKLE_X, OM.KNUCKLE_Y, OM.FINGER_MID);
      gl.uniform1f(u.uFluff, st.fluff); gl.uniform1f(u.uWet, st.wet);
      G.draw(p, OD.mesh);
      return;
    }
    p = OD.pFur; gl.useProgram(p.prog); u = p.u;
    F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    gl.uniform4fv(u.uB, OD.boneBuf);
    gl.uniform2f(u.uCurl, st.curl[0], st.curl[1]);
    gl.uniform3f(u.uKnuckle, OM.KNUCKLE_X, OM.KNUCKLE_Y, OM.FINGER_MID);
    gl.uniform1f(u.uFluff, st.fluff); gl.uniform1f(u.uWet, st.wet);
    gl.uniform1f(u.uSubmerged, st.submerged || 0);
    gl.uniform4f(u.uShake, st.shake[0], st.shake[1], st.shake[2], st.shake[3]);
    gl.uniform3f(u.uGrav, st.grav[0], st.grav[1], st.grav[2]);
    gl.uniform3f(u.uFlowW, st.flowW[0], st.flowW[1], st.flowW[2]);
    gl.uniform3f(u.uNoseRest, OM.HC[0] + 0.0630 * OM.HEAD_SCALE, OM.HC[1] - 0.001 * OM.HEAD_SCALE, 0);
    // strand LOD: keep a strand cell ≈ 3.2 px on screen
    var pxPerM = F.pxPerM;
    var cell0 = 0.00042;                       // finest strand spacing (m)
    var lod = Math.max(0, Math.log(2.9 / (cell0 * pxPerM)) / Math.LN2);
    var l0 = Math.floor(lod), lf = lod - l0;
    var f0 = 1 / (32 * cell0 * Math.pow(2, l0));
    gl.uniform4f(u.uFreq, f0, f0 * 0.5, A.smooth(0.15, 0.85, lf), 1 / (8 * 0.006));
    G.tex(0, OD.texStrand, u.uStrand); G.tex(1, OD.texClump, u.uClump);
    G.bindMesh(p, OD.mesh);
    // outermost shells first so the dense inner layers fail the depth test early
    gl.uniform1f(u.uStep, 1 / shells);
    gl.uniform1f(u.uShell, 0); G.drawMesh(OD.mesh);
    for (var i = shells; i >= 1; i--) {
      gl.uniform1f(u.uShell, i / shells);
      G.drawMesh(OD.mesh);
    }
    // eyes + lids
    p = OD.pEye; gl.useProgram(p.prog); u = p.u;
    F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    gl.uniformMatrix4fv(u.uHead, false, OD.headM);
    G.bindMesh(p, OD.eyeMesh);
    for (var s = -1; s <= 1; s += 2) {
      var e = OM.eyePos(s);
      gl.uniform3f(u.uCenter, e[0], e[1], e[2]);
      gl.uniform1f(u.uScale, OM.EYE_R);
      gl.uniform4f(u.uLid, 0, 0, 0, s);
      gl.uniform3f(u.uLook, st.look[0], st.look[1], st.look[2] + s * 0.25);
      G.drawMesh(OD.eyeMesh);
      gl.uniform1f(u.uScale, OM.EYE_R * 1.13);
      gl.uniform4f(u.uLid, st.lidU, st.lidL, 1, s);
      G.drawMesh(OD.eyeMesh);
    }
  };

  OD.drawWhiskers = function (F, st) {
    var p = OD.pWhisk, u = p.u;
    gl.useProgram(p.prog);
    F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    gl.uniformMatrix4fv(u.uHead, false, OD.headM);
    gl.uniform1f(u.uFan, st.fan || 0);
    gl.uniform1f(u.uWet, st.wet);
    gl.uniform1f(u.uPx, Math.max(0.00016, 0.62 / F.pxPerM));
    gl.uniform1f(u.uAlpha, 0.62);
    G.draw(p, OD.whiskMesh);
  };
})();
