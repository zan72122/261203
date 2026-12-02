// a06 — GLSL (ES 1.00) sources. All shading is hand written for this one animal.
(function () {
  'use strict';
  var A = window.A06;
  var S = (A.Shaders = {});

  // ---- shared: lighting environment ----
  S.env = [
    'uniform vec3 uSunDir;',        // toward the sun
    'uniform vec3 uSunCol;',
    'uniform vec3 uSkyCol;',
    'uniform vec3 uGndCol;',
    'uniform vec3 uFillDir;',       // soft window light
    'uniform vec3 uFillCol;',
    'uniform vec4 uWin;',           // window on plane x = uWinX : (cz, cy, hz, hy)
    'uniform float uWinX;',
    'uniform float uTime;',
    'uniform sampler2D uShadow;',
    'uniform mat4 uShadowVP;',
    'float sunMask(vec3 P){',
    '  float s = (uWinX - P.x) / uSunDir.x;',
    '  vec3 H = P + uSunDir * s;',
    '  vec2 c = (vec2(H.z, H.y) - uWin.xy) / uWin.zw;',
    '  vec2 soft = (0.012 + 0.016 * s) / uWin.zw;',
    '  vec2 e = smoothstep(vec2(1.0) + soft, vec2(1.0) - soft, abs(c));',
    '  float m = e.x * e.y;',
    '  vec2 bar = vec2(0.035, 0.045);',
    '  vec2 b = smoothstep(bar - soft, bar + soft, abs(c - vec2(0.0, 0.12)));',
    '  m *= mix(0.12, 1.0, b.x * b.y);',
    // swaying leaf dapple from the tree outside
    '  vec2 q = vec2(H.z, H.y) * 4.2;',
    '  float t = uTime;',
    '  float v = sin(q.x * 2.3 + t * 0.55 + sin(q.y * 1.9 + t * 0.31) * 1.6) * sin(q.y * 2.9 - t * 0.43 + sin(q.x * 1.3 - t * 0.2) * 1.4);',
    '  float v2 = sin(q.x * 5.1 - t * 0.7 + q.y * 1.7) * sin(q.y * 4.7 + t * 0.6);',
    '  float dap = smoothstep(-0.75, 0.15, v + v2 * 0.35);',
    '  return m * mix(0.38, 1.0, dap);',
    '}',
    'float unpackDepth(vec4 c){ return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }',
    'float shadowTap(vec3 sc, float bias){',
    '  float d = unpackDepth(texture2D(uShadow, sc.xy));',
    '  return smoothstep(-bias, bias * 0.2, d - sc.z + bias);',
    '}',
    'float shadowAt(vec3 P, float bias){',
    '  vec4 s4 = uShadowVP * vec4(P, 1.0);',
    '  vec3 sc = s4.xyz * 0.5 + 0.5;',
    '  if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0) return 1.0;',
    '  return shadowTap(sc, bias);',
    '}',
    'float shadowSoft(vec3 P, float bias, float rad){',
    '  vec4 s4 = uShadowVP * vec4(P, 1.0);',
    '  vec3 sc = s4.xyz * 0.5 + 0.5;',
    '  if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0) return 1.0;',
    '  float a = 0.0;',
    '  a += shadowTap(sc + vec3(-0.326, -0.406, 0.0) * rad, bias);',
    '  a += shadowTap(sc + vec3(-0.840, -0.074, 0.0) * rad, bias);',
    '  a += shadowTap(sc + vec3(-0.696, 0.457, 0.0) * rad, bias);',
    '  a += shadowTap(sc + vec3(-0.203, 0.621, 0.0) * rad, bias);',
    '  a += shadowTap(sc + vec3(0.962, -0.195, 0.0) * rad, bias);',
    '  a += shadowTap(sc + vec3(0.473, -0.480, 0.0) * rad, bias);',
    '  a += shadowTap(sc + vec3(0.519, 0.767, 0.0) * rad, bias);',
    '  a += shadowTap(sc + vec3(0.185, -0.893, 0.0) * rad, bias);',
    '  a += shadowTap(sc + vec3(0.0, 0.0, 0.0), bias);',
    '  return a / 9.0;',
    '}',
    'vec3 ambientAt(vec3 N){',
    '  vec3 a = mix(uGndCol, uSkyCol, N.y * 0.5 + 0.5);',
    '  float f = max(0.0, (dot(N, uFillDir) + 0.55) / 1.55);',
    '  return a + uFillCol * f * f;',
    '}',
    'vec3 tone(vec3 c){',
    '  c *= 0.92;',
    '  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);',
    '  return pow(clamp(c, 0.0, 1.0), vec3(0.4545));',
    '}'
  ].join('\n');

  // ---- shared: the guinea pig deformer (mirror of PigModel.deform) ----
  S.deform = [
    'uniform vec4 uP0;', // headYaw, headPitch, headRoll, bend
    'uniform vec4 uP1;', // rear, stretch, squash, fat
    'uniform vec4 uP2;', // jaw, chewSide, nose, breath
    'uniform vec4 uP3;', // twist, cheek, rumpBend, puff
    'uniform mat4 uModel;',
    'void rot(inout float a, inout float b, float c, float s){ float t = a * c - b * s; b = a * s + b * c; a = t; }',
    'void deform(inout vec3 p, inout vec3 d1, inout vec3 d2){',
    '  float bump = smoothstep(-0.5, -0.32, p.x) * (1.0 - smoothstep(0.02, 0.24, p.x));',
    '  p.z *= 1.0 + (uP1.w + uP2.w) * bump; p.y *= 1.0 + 0.45 * uP1.w * bump;',
    '  p.y *= 1.0 - uP1.z; p.z *= 1.0 + 0.55 * uP1.z;',
    '  float wj = smoothstep(0.27, 0.42, p.x) * (1.0 - smoothstep(0.11, 0.18, p.y));',
    '  p.y -= uP2.x * 0.028 * wj; p.z += uP2.y * 0.012 * wj;',
    '  float wc = smoothstep(0.2, 0.3, p.x) * (1.0 - smoothstep(0.38, 0.47, p.x)) * (1.0 - smoothstep(0.16, 0.28, p.y));',
    '  p.z += sign(p.z) * uP3.y * 0.014 * wc;',
    '  p.y += uP2.z * 0.007 * smoothstep(0.43, 0.5, p.x);',
    '  float k = 1.0 + uP1.y; float ik = inversesqrt(k); float xr = p.x;',
    '  p.x = -0.3 + (p.x + 0.3) * k; p.y *= ik; p.z *= ik;',
    '  float wh = smoothstep(0.04, 0.30, xr);',
    '  vec3 pv = vec3(-0.3 + 0.47 * k, 0.19 * ik, 0.0);',
    '  p -= pv;',
    '  float a = uP0.z * wh; float c = cos(a); float s = sin(a);',
    '  rot(p.y, p.z, c, s); rot(d1.y, d1.z, c, s); rot(d2.y, d2.z, c, s);',
    '  a = uP0.y * wh; c = cos(a); s = sin(a);',
    '  rot(p.x, p.y, c, s); rot(d1.x, d1.y, c, s); rot(d2.x, d2.y, c, s);',
    '  a = uP0.x * wh; c = cos(a); s = sin(a);',
    '  rot(p.x, p.z, c, s); rot(d1.x, d1.z, c, s); rot(d2.x, d2.z, c, s);',
    '  p += pv;',
    '  a = uP0.w * smoothstep(-0.32, 0.2, xr) - uP3.z * (1.0 - smoothstep(-0.42, -0.05, xr)); c = cos(a); s = sin(a);',
    '  float px = -0.3 + 0.2 * k;',
    '  p.x -= px; rot(p.x, p.z, c, s); p.x += px; rot(d1.x, d1.z, c, s); rot(d2.x, d2.z, c, s);',
    '  a = uP1.x * smoothstep(-0.38, 0.1, xr); c = cos(a); s = sin(a);',
    '  p.x += 0.27; p.y -= 0.06; rot(p.x, p.y, c, s); p.x -= 0.27; p.y += 0.06; rot(d1.x, d1.y, c, s); rot(d2.x, d2.y, c, s);',
    '  a = uP3.x * xr; c = cos(a); s = sin(a);',
    '  p.y -= 0.17; rot(p.y, p.z, c, s); p.y += 0.17; rot(d1.y, d1.z, c, s); rot(d2.y, d2.z, c, s);',
    '}'
  ].join('\n');

  // ---- fur strands (instanced ribbons) ----
  S.furV = [
    'attribute vec2 aStrand;',
    'attribute vec3 aRoot; attribute vec3 aNrm; attribute vec3 aDir;',
    'attribute vec4 aPrm;',          // len, width, rand, kind
    'attribute vec4 aColA; attribute vec4 aColB;',
    'uniform mat4 uVP; uniform vec3 uCam; uniform vec2 uView; uniform float uPix;',
    'uniform vec4 uFur;',            // curl, droop, widthMul, lenMul
    'uniform vec3 uSway;',           // world-space inertia
    'uniform vec4 uPet[4]; uniform vec3 uPetDir[4];', // rest-space stroke points (xyz, strength)
    'uniform vec3 uTint;',
    S.env, S.deform,
    'varying vec3 vAmb; varying vec3 vSun; varying vec3 vW;',
    'void main(){',
    '  float s = aStrand.x; float whisk = aPrm.w;',
    '  float len = aPrm.x * mix(uFur.w, 1.0, whisk);',
    '  vec3 N = aNrm; vec3 D = aDir;',
    '  float puff = uP3.w * (1.0 - whisk);',
    '  D = normalize(D + N * puff * 0.9);',
    '  vec3 pd = vec3(0.0); float press = 0.0;',
    '  for (int i = 0; i < 4; i++){',
    '    vec3 dv = aRoot - uPet[i].xyz; float w = uPet[i].w * exp(-dot(dv, dv) * 260.0);',
    '    pd += uPetDir[i] * w; press += w;',
    '  }',
    '  press = min(press, 1.0) * (1.0 - whisk);',
    '  D = normalize(D + (pd - N * dot(pd, N)) * 1.3 - N * press * 0.35);',
    '  float curl = mix(uFur.x, 0.12, whisk);',
    '  vec3 side = normalize(cross(N, D) + vec3(1e-4));',
    '  vec3 bendv = -N * curl + side * (aPrm.z - 0.5) * 0.5 * (1.0 - whisk);',
    '  vec3 p = aRoot + len * (D * s + bendv * s * s);',
    '  vec3 t = D + bendv * (2.0 * s);',
    '  vec3 n = N;',
    // whiskers quiver with the nose
    '  p.y += whisk * uP2.z * 0.02 * s; ',
    '  deform(p, t, n);',
    '  vec4 wp = uModel * vec4(p, 1.0);',
    '  vec3 T = normalize((uModel * vec4(t, 0.0)).xyz);',
    '  vec3 Nw = normalize((uModel * vec4(n, 0.0)).xyz);',
    '  float sc = length(uModel[0].xyz);',
    '  float flex = s * s * len * sc * mix(1.0, 0.35, whisk);',
    '  wp.xyz += uSway * flex; wp.y -= uFur.y * flex;',
    '  wp.y = max(wp.y, 0.0006 + s * 0.0012);',
    '  vec4 clip = uVP * wp;',
    '  vec4 clip2 = uVP * vec4(wp.xyz + T * 0.004, 1.0);',
    '  vec2 sd = (clip2.xy / clip2.w - clip.xy / clip.w) * uView + vec2(1e-5, 0.0);',
    '  sd = normalize(sd);',
    '  float taper = mix(1.0, 0.22, s);',
    '  float hw = max(aPrm.y * uFur.z * sc * uPix / clip.w, 0.55) * taper;',
    '  clip.xy += vec2(-sd.y, sd.x) * aStrand.y * hw * 2.0 / uView * clip.w;',
    '  gl_Position = clip;',
    // ---- shading (per vertex) ----
    '  vec3 V = normalize(uCam - wp.xyz);',
    '  vec3 colA = aColA.rgb * aColA.rgb; vec3 colB = aColB.rgb * aColB.rgb;',
    '  vec3 alb = mix(colA, colB, smoothstep(0.1, 0.75, s)) * uTint;',
    '  float specK = aColA.a;',
    '  float TL = dot(T, uSunDir); float sTL = sqrt(max(0.0, 1.0 - TL * TL));',
    '  float TV = dot(T, V); float sTV = sqrt(max(0.0, 1.0 - TV * TV));',
    '  float ndl = dot(Nw, uSunDir);',
    '  float wrap = clamp((ndl + 0.35) / 1.35, 0.0, 1.0);',
    '  float depth = mix(0.3, 1.0, smoothstep(0.0, 0.8, s));',
    '  float spec = pow(max(0.0, sTL * sTV - TL * TV), 26.0) * smoothstep(-0.1, 0.3, ndl);',
    '  float spec2 = pow(max(0.0, sTL * sTV - TL * TV), 7.0) * smoothstep(-0.1, 0.3, ndl);',
    '  float nv = abs(dot(Nw, V));',
    '  float back = clamp(dot(-V, uSunDir) * 0.5 + 0.5, 0.0, 1.0);',
    '  float rim = pow(1.0 - nv, 2.5) * (0.25 + back * back * 1.6) * s;',
    '  vec3 lum = vec3(dot(alb, vec3(0.3, 0.5, 0.2)));',
    '  vec3 trans = mix(alb, lum, 0.25) + vec3(0.03);',
    '  vSun = uSunCol * (alb * wrap * mix(0.55, 1.0, sTL) * depth + specK * (vec3(0.16) * spec + alb * 0.6 * spec2) * s + trans * rim * 0.55);',
    '  float aoG = mix(0.55, 1.0, smoothstep(0.0, 0.07, wp.y)) ;',
    '  vec3 amb = ambientAt(normalize(Nw + T * 0.25));',
    '  vAmb = alb * amb * depth * aoG + trans * uSkyCol * pow(1.0 - nv, 3.0) * 0.35 * s;',
    '  vAmb += specK * uFillCol * 0.25 * pow(max(0.0, sqrt(max(0.0, 1.0 - pow(dot(T, uFillDir), 2.0))) * sTV - dot(T, uFillDir) * TV), 14.0) * s;',
    '  vW = wp.xyz + Nw * 0.004;',
    '}'
  ].join('\n');
  S.furF = [
    S.env,
    'varying vec3 vAmb; varying vec3 vSun; varying vec3 vW;',
    'void main(){',
    '  float sh = shadowAt(vW, 0.006) * sunMask(vW);',
    '  gl_FragColor = vec4(tone(vAmb + vSun * sh), 1.0);',
    '}'
  ].join('\n');

  // ---- undercoat body mesh ----
  S.bodyV = [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aCol;',
    'uniform mat4 uVP;',
    S.deform,
    'varying vec3 vN; varying vec3 vW; varying vec3 vRest; varying vec3 vCol;',
    'void main(){',
    '  vec3 p = aPos; vec3 n = aNrm; vec3 t = vec3(1.0, 0.0, 0.0);',
    '  deform(p, n, t);',
    '  vec4 wp = uModel * vec4(p, 1.0);',
    '  wp.y = max(wp.y, 0.0);',
    '  vW = wp.xyz; vN = (uModel * vec4(n, 0.0)).xyz; vRest = aPos; vCol = aCol;',
    '  gl_Position = uVP * wp;',
    '}'
  ].join('\n');
  S.bodyF = [
    S.env,
    'uniform vec3 uCam; uniform vec3 uSkin; uniform vec4 uP2f; uniform vec3 uTint;',
    'varying vec3 vN; varying vec3 vW; varying vec3 vRest; varying vec3 vCol;',
    'void main(){',
    '  vec3 N = normalize(vN);',
    '  vec3 V = normalize(uCam - vW);',
    '  vec3 alb = vCol * mix(0.5, 0.95, smoothstep(0.40, 0.47, vRest.x)) * uTint;',
    // bare velvet nose + lips (mirror of PigModel.faceDetail)
    '  float az = abs(vRest.z); float fm = smoothstep(0.43, 0.46, vRest.x);',
    '  float pad = smoothstep(1.0, 0.55, length(vec2((vRest.y - 0.172) / 0.03, az / 0.04))) * fm;',
    '  alb = mix(alb, uSkin, pad * 0.9);',
    '  float nostril = smoothstep(1.0, 0.5, length(vec2((az - 0.021 - (vRest.y - 0.172) * 0.45) / 0.0085, (vRest.y - 0.172) / 0.0125))) * fm;',
    '  float phil = smoothstep(0.0042, 0.0014, az) * smoothstep(0.166, 0.158, vRest.y) * smoothstep(0.110, 0.118, vRest.y) * fm;',
    '  float my = 0.119 - 0.011 * sin(min(az, 0.034) * 92.4);',
    '  float mouth = smoothstep(0.0042 + uP2f.x * 0.012, 0.0014, abs(vRest.y - my + uP2f.x * 0.006)) * smoothstep(0.036, 0.03, az) * fm * 0.75;',
    '  float nose = pad;',
    '  alb *= 1.0 - 0.9 * max(nostril, max(phil, mouth));',
    '  float ndl = dot(N, uSunDir);',
    '  float sh = shadowAt(vW + N * 0.004, 0.006) * sunMask(vW);',
    '  vec3 c = alb * (ambientAt(N) * 0.8 + uSunCol * clamp((ndl + 0.2) / 1.2, 0.0, 1.0) * sh);',
    '  c += uSunCol * sh * nose * 0.05 * pow(max(0.0, dot(reflect(-V, N), uSunDir)), 20.0);',
    '  c *= mix(0.5, 1.0, smoothstep(0.0, 0.06, vW.y));',
    '  gl_FragColor = vec4(tone(c), 1.0);',
    '}'
  ].join('\n');

  // ---- eyes ----
  S.eyeV = [
    'attribute vec3 aPos; attribute vec3 aLoc; attribute vec3 aAxis; attribute float aSide;',
    'uniform mat4 uVP;',
    S.deform,
    'varying vec3 vN; varying vec3 vW; varying vec3 vLoc; varying vec3 vAxis; varying float vSide;',
    'void main(){',
    '  vec3 p = aPos; vec3 n = aLoc; vec3 t = aAxis;',
    '  deform(p, n, t);',
    '  vec4 wp = uModel * vec4(p, 1.0);',
    '  vW = wp.xyz; vN = (uModel * vec4(n, 0.0)).xyz; vLoc = aLoc; vAxis = aAxis; vSide = aSide;',
    '  gl_Position = uVP * wp;',
    '}'
  ].join('\n');
  S.eyeF = [
    S.env,
    'uniform vec3 uCam; uniform vec3 uLidCol; uniform vec3 uLidCol2; uniform float uLid; uniform vec3 uEyeCol;',
    'varying vec3 vN; varying vec3 vW; varying vec3 vLoc; varying vec3 vAxis; varying float vSide;',
    'void main(){',
    '  vec3 N = normalize(vN); vec3 V = normalize(uCam - vW);',
    '  vec3 L = normalize(vLoc);',
    '  float ax = dot(L, normalize(vAxis));',
    '  float sh = shadowAt(vW + N * 0.003, 0.006) * sunMask(vW);',
    // lids: upper comes down, lower rises a little
    '  float up = L.y - (ax - 0.5) * 0.3;',
    '  float lidTop = mix(0.80, -0.12, uLid); float lidBot = mix(-0.84, -0.2, uLid);',
    '  float lid = max(smoothstep(lidTop - 0.03, lidTop + 0.03, up), smoothstep(lidBot + 0.03, lidBot - 0.03, up));',
    '  lid = max(lid, smoothstep(0.50, 0.44, ax));',
    '  vec3 lidc = mix(uLidCol2, uLidCol, step(0.0, vSide));',
    '  float ndl = dot(N, uSunDir);',
    '  vec3 lc = lidc * (ambientAt(N) + uSunCol * clamp((ndl + 0.3) / 1.3, 0.0, 1.0) * sh) * 0.75;',
    // eyeball: deep brown-black, wet
    '  vec3 R = reflect(-V, N);',
    '  float fres = min(0.3, 0.03 + 0.97 * pow(1.0 - max(0.0, dot(N, V)), 5.0));',
    '  vec3 base = uEyeCol * (0.25 + 0.75 * clamp(ndl * 0.5 + 0.5, 0.0, 1.0)) * (ambientAt(N) + uSunCol * sh * 0.5);',
    // reflected room: bright window rectangle + pale floor + dark ceiling
    '  vec3 wd = normalize(uFillDir);',
    '  vec3 wr = normalize(cross(vec3(0.0, 1.0, 0.0), wd)); vec3 wu = cross(wd, wr);',
    '  vec2 wq = vec2(dot(R, wr), dot(R, wu) - 0.12) / max(0.2, dot(R, wd));',
    '  float win = smoothstep(0.34, 0.26, abs(wq.x)) * smoothstep(0.42, 0.34, abs(wq.y)) * step(0.0, dot(R, wd));',
    '  win *= 1.0 - 0.8 * (1.0 - smoothstep(0.015, 0.035, abs(wq.x))) ;',
    '  win *= 1.0 - 0.8 * (1.0 - smoothstep(0.015, 0.035, abs(wq.y - 0.05)));',
    '  vec3 envc = mix(uGndCol * 1.6, uSkyCol * 0.5, smoothstep(-0.25, 0.3, R.y));',
    '  vec3 ec = base + envc * fres * 0.8 + uFillCol * 5.5 * win + uSunCol * sh * pow(max(0.0, dot(R, uSunDir)), 180.0) * 3.0;',
    '  ec *= mix(0.45, 1.0, smoothstep(lidTop + 0.02, lidTop - 0.3, up));', // lid shadow on the eye
    '  vec3 c = mix(ec, lc, lid);',
    '  c *= mix(1.0, 0.35, smoothstep(0.1, 0.0, abs(ax - 0.47)) * (1.0 - lid) + lid * smoothstep(0.08, 0.0, min(abs(up - lidTop), abs(up - lidBot))) * 0.8);',
    '  gl_FragColor = vec4(tone(c), 1.0);',
    '}'
  ].join('\n');

  // ---- ears ----
  S.earV = [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aEar;',
    'uniform mat4 uVP; uniform vec2 uEarAng; uniform vec3 uEarBaseL; uniform vec3 uEarBaseR;',
    S.deform,
    'varying vec3 vN; varying vec3 vW; varying vec2 vEar;',
    'void main(){',
    '  vec3 p = aPos; vec3 n = aNrm; vec3 t = vec3(1.0, 0.0, 0.0);',
    '  vec3 b = aEar.y > 0.0 ? uEarBaseL : uEarBaseR;',
    '  float a = (aEar.y > 0.0 ? uEarAng.x : uEarAng.y) * aEar.x * aEar.y;',
    '  float c = cos(a); float s = sin(a);',
    '  p -= b; rot(p.y, p.z, c, s); p += b; rot(n.y, n.z, c, s);',
    '  deform(p, n, t);',
    '  vec4 wp = uModel * vec4(p, 1.0);',
    '  vW = wp.xyz; vN = (uModel * vec4(n, 0.0)).xyz; vEar = aEar;',
    '  gl_Position = uVP * wp;',
    '}'
  ].join('\n');
  S.earF = [
    S.env,
    'uniform vec3 uCam; uniform vec3 uEarColL; uniform vec3 uEarColR;',
    'varying vec3 vN; varying vec3 vW; varying vec2 vEar;',
    'void main(){',
    '  vec3 N = normalize(vN); vec3 V = normalize(uCam - vW);',
    '  if (dot(N, V) < 0.0) N = -N;',
    '  vec3 alb = vEar.y > 0.0 ? uEarColL : uEarColR;',
    '  float ndl = dot(N, uSunDir);',
    '  float sh = shadowAt(vW + N * 0.004, 0.006) * sunMask(vW);',
    '  vec3 c = alb * (ambientAt(N) + uSunCol * max(0.0, ndl) * sh);',
    // thin skin: light passing through glows warm pink
    '  vec3 sss = vec3(1.0, 0.36, 0.26) * (alb + 0.08) * max(0.0, -ndl) * 0.9 * sh * uSunCol;',
    '  c += sss + alb * uFillCol * 0.3 * max(0.0, -dot(N, uFillDir)) * vec3(1.0, 0.6, 0.5);',
    '  c *= mix(0.6, 1.0, smoothstep(0.0, 0.5, vEar.x));',
    '  c += uSkyCol * 0.06 * pow(1.0 - abs(dot(N, V)), 2.0);',
    '  gl_FragColor = vec4(tone(c), 1.0);',
    '}'
  ].join('\n');

  // ---- depth-only (shadow map) for deformed pig parts ----
  S.depthPigV = [
    'attribute vec3 aPos;',
    'uniform mat4 uVP;',
    S.deform,
    'varying float vZ;',
    'void main(){',
    '  vec3 p = aPos; vec3 a = vec3(0.0); vec3 b = vec3(0.0);',
    '  deform(p, a, b);',
    '  vec4 c = uVP * (uModel * vec4(p, 1.0));',
    '  vZ = c.z * 0.5 + 0.5; gl_Position = c;',
    '}'
  ].join('\n');
  S.depthV = [
    'attribute vec3 aPos;',
    'uniform mat4 uVP; uniform mat4 uModel;',
    'varying float vZ;',
    'void main(){ vec4 c = uVP * (uModel * vec4(aPos, 1.0)); vZ = c.z * 0.5 + 0.5; gl_Position = c; }'
  ].join('\n');
  S.depthF = [
    'varying float vZ;',
    'void main(){',
    '  vec4 e = fract(vZ * vec4(1.0, 255.0, 65025.0, 16581375.0));',
    '  e -= e.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);',
    '  gl_FragColor = e;',
    '}'
  ].join('\n');
})();
