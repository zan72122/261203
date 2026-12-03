// a02: all GLSL (ES 1.00) — hand-written for one hedgehog on a sunlit wooden floor.
'use strict';
(function () {
  const A = window.A02;
  const S = (A.SH = {});

  // ---- shared: light, window-shaped sun patch with swaying leaf shadows, soft shadow map, tone ----
  S.LIGHT = `
uniform vec3 uCam;
uniform vec3 uSun;
uniform mat4 uShM;
uniform sampler2D uShT;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uShTexel;
uniform vec4 uWin;     // sun patch on floor: center xz, half size
uniform float uWinRot;
const vec3 SUNC = vec3(1.0, 0.905, 0.76) * 3.4;
const vec3 SKYC = vec3(0.60, 0.65, 0.76) * 0.30;
const vec3 BNCC = vec3(0.66, 0.47, 0.30) * 0.40;
const vec3 FILLD = vec3(0.42, 0.52, 0.74);
const vec3 FILLC = vec3(0.86, 0.86, 0.92) * 0.50;
vec4 packD(float d){ vec4 e = fract(d * vec4(1.0, 255.0, 65025.0, 16581375.0)); e -= e.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0); return e; }
float unpackD(vec4 c){ return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
float shTap(vec2 uv, float z){ return step(z, unpackD(texture2D(uShT, uv))); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float shadowSoft(vec3 wp, float bias, float rad){
  vec4 s = uShM * vec4(wp, 1.0);
  if(s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998) return 1.0;
  float z = s.z - bias;
  float a = hash12(gl_FragCoord.xy) * 6.2831853;
  float ca = cos(a), sa = sin(a);
  mat2 R = mat2(ca, sa, -sa, ca);
  float r = rad * uShTexel;
  float sum = 0.0;
  sum += shTap(s.xy + R * vec2(-0.326, -0.406) * r, z);
  sum += shTap(s.xy + R * vec2(-0.840, -0.074) * r, z);
  sum += shTap(s.xy + R * vec2(-0.696,  0.457) * r, z);
  sum += shTap(s.xy + R * vec2(-0.203,  0.621) * r, z);
  sum += shTap(s.xy + R * vec2( 0.962, -0.195) * r, z);
  sum += shTap(s.xy + R * vec2( 0.473, -0.480) * r, z);
  sum += shTap(s.xy + R * vec2( 0.519,  0.767) * r, z);
  sum += shTap(s.xy + R * vec2( 0.185, -0.893) * r, z);
  return sum * 0.125;
}
float shadow4(vec3 wp, float bias, float rad){
  vec4 s = uShM * vec4(wp, 1.0);
  if(s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998) return 1.0;
  float z = s.z - bias, r = rad * uShTexel;
  float a = hash12(gl_FragCoord.xy) * 6.2831853;
  vec2 o = vec2(cos(a), sin(a)) * r;
  return 0.25 * (shTap(s.xy + o, z) + shTap(s.xy - o, z) + shTap(s.xy + vec2(-o.y, o.x) * 0.55, z) + shTap(s.xy - vec2(-o.y, o.x) * 0.55, z));
}
float sunMask(vec3 wp){
  vec2 q = wp.xz - uSun.xz * (wp.y / uSun.y);
  vec2 d = q - uWin.xy;
  float c = cos(uWinRot), s = sin(uWinRot);
  vec2 r = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  vec2 e = abs(r) - uWin.zw;
  float pen = 0.20;
  float box = (1.0 - smoothstep(-pen, pen, e.x)) * (1.0 - smoothstep(-pen, pen, e.y));
  float bar = smoothstep(0.02, 0.15, abs(r.x + uWin.z * 0.42));
  vec2 lq = q * 0.36;
  float sway = sin(uTime * 0.55) * 0.5 + sin(uTime * 0.83 + 1.3) * 0.3;
  float n1 = texture2D(uNoise, lq + vec2(uTime * 0.0030 + sway * 0.010, sway * 0.007)).r;
  float n2 = texture2D(uNoise, lq * 2.3 + vec2(-uTime * 0.0045, sway * 0.016)).g;
  float leaf = smoothstep(0.38, 0.56, n1 * 0.66 + n2 * 0.34);
  float region = smoothstep(0.44, 0.60, texture2D(uNoise, q * 0.085 + vec2(0.37, 0.11) + uTime * 0.0008).b);
  leaf = mix(1.0, mix(0.22, 1.0, leaf), region);
  return box * mix(0.45, 1.0, bar) * leaf;
}
vec3 ambient(vec3 N){
  float f = max(dot(N, FILLD) * 0.62 + 0.38, 0.0);
  return mix(BNCC, SKYC, N.y * 0.5 + 0.5) + FILLC * f * f;
}
vec3 tone(vec3 c){
  c *= 0.60;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(0.4545));
}
// blurry room seen in reflections: one big bright window on the far-left wall
vec3 envRoom(vec3 p, vec3 R, float blur){
  vec3 col = mix(vec3(0.30, 0.25, 0.20), vec3(0.50, 0.47, 0.44), smoothstep(-0.1, 0.5, R.y));
  if(R.z < -0.02){
    float t = (-9.0 - p.z) / R.z; vec3 h = p + R * t;
    float wx = smoothstep(-8.6 - blur, -8.6 + blur, h.x) * (1.0 - smoothstep(-1.6 - blur, -1.6 + blur, h.x));
    float wy = smoothstep(1.1 - blur, 1.1 + blur, h.y) * (1.0 - smoothstep(5.2 - blur, 5.2 + blur, h.y));
    float bar = smoothstep(0.0, 0.12 + blur * 0.6, abs(h.x + 5.1)) * smoothstep(0.0, 0.10 + blur * 0.6, abs(h.y - 3.1));
    col = mix(col, vec3(2.9, 2.75, 2.5), wx * wy * mix(0.55, 1.0, bar));
  }
  return col;
}
`;

  // ---- hedgehog body: ONE function family drives skin, belly, every spine and every belly hair ----
  // The spiny mantle is a cap on an ellipsoid; curling = the cap's rim draws down like a purse string
  // (what the real orbicularis muscle does) while the ellipsoid becomes a sphere.
  S.BODY = `
uniform float uCurl, uHood, uSplat, uBreath, uBend;
uniform vec4 uDim;
// sideways C-curve of the trunk (the self-anointing twist): every cross-section turns about the vertical axis
vec3 bendV(vec3 v, float x){
  float a = uBend * (1.0 - uCurl) * x;
  float c = cos(a), s = sin(a);
  return vec3(c * v.x - s * v.z, v.y, s * v.x + c * v.z);
}
float thetaMax(float phi){
  float cp = cos(phi);
  float side = 1.80;
  float front = 1.00 + uHood * 0.46;
  float rear = 2.10;
  float t0 = cp > 0.0 ? mix(side, front, pow(cp, 1.7)) : mix(side, rear, pow(-cp, 1.4));
  return mix(t0, 2.84, uCurl);
}
vec3 radii(){
  vec3 r0 = vec3(uDim.x, uDim.y * (1.0 - 0.16 * uSplat), uDim.z * (1.0 + 0.12 * uSplat));
  r0 *= vec3(1.0 + uBreath * 0.2, 1.0 + uBreath, 1.0 + uBreath * 0.9);
  return mix(r0, vec3(uDim.w) * (1.0 + uBreath * 0.55), uCurl);
}
vec3 dirOf(float th, float ph){ float s = sin(th); return vec3(s * cos(ph), cos(th), s * sin(ph)); }
vec3 bodyPt(vec3 d){
  vec3 r = radii();
  float egg = 1.0 - 0.17 * (1.0 - uCurl) * d.x;
  vec3 p = vec3(r.x * d.x, r.y * egg * d.y, r.z * egg * d.z);
  if(d.y < 0.0) p.y *= mix(0.78, 1.0, uCurl);
  return bendV(p, p.x);
}
vec3 bodyNrm(vec3 d){
  vec3 n = d / radii();
  if(d.y < 0.0) n.y *= mix(1.28, 1.0, uCurl);
  return bendV(normalize(n), radii().x * d.x);
}
`;

  const RIBBON = `
uniform mat4 uVP;
uniform vec3 uCam;
uniform vec3 uSun;
uniform float uOrtho;
vec3 ribbonSide(vec3 p, vec3 T){
  vec3 V = uOrtho > 0.5 ? uSun : normalize(uCam - p);
  vec3 s = cross(T, V); float l = length(s);
  return l > 1e-4 ? s / l : vec3(0.0);
}
`;

  // ---- spines ----
  S.SPINE_VS = S.BODY + RIBBON + `
attribute vec3 aQ;   // t, side, width factor
attribute vec4 aS0;  // cap fraction, phi, length scale, band strength
attribute vec4 aS1;  // jitterA, jitterB, band pos, tone
attribute float aFoam; // how much froth has been licked onto this spine
uniform mat4 uBody;
uniform float uErect, uSpineLen, uSpineW, uFoamFade;
uniform vec4 uTouch[4];
varying vec3 vW; varying vec3 vT; varying vec4 vA; varying vec4 vB;
void main(){
  float ph = aS0.y;
  float th = aS0.x * thetaMax(ph);
  vec3 d = dirOf(th, ph);
  vec3 root = bodyPt(d);
  vec3 n = bodyNrm(d);
  float e = uErect;
  for(int i = 0; i < 4; i++){
    float w = smoothstep(0.82, 0.99, dot(d, uTouch[i].xyz));
    e += uTouch[i].w * w;
  }
  float ep = clamp(e, 0.0, 1.0), en = clamp(-e, 0.0, 1.0);
  float edge = smoothstep(1.0, 0.78, aS0.x);
  float brow = smoothstep(0.55, 1.0, aS0.x) * smoothstep(0.3, 0.95, cos(ph)) * (1.0 - uCurl);
  float len = uSpineLen * aS0.z * mix(0.62, 1.0, edge) * (1.0 - 0.28 * brow);
  vec3 back = bendV(vec3(-1.0, -0.20, 0.0), radii().x * d.x);
  vec3 tb = back - n * dot(back, n);
  float tl = length(tb);
  tb = tl > 1e-3 ? tb / tl : vec3(0.0, 0.0, 1.0);
  vec3 bt = cross(n, tb);
  float alpha = mix(1.04 + aS1.x * 0.15, 0.14 + abs(aS1.x) * 0.52, ep) + en * 0.30;
  alpha *= mix(0.35, 1.0, smoothstep(0.0, 0.45, tl));
  float beta = aS1.y * mix(0.40, 3.14159, ep);
  vec3 D = normalize(n * cos(alpha) + (tb * cos(beta) + bt * sin(beta)) * sin(alpha));
  vec3 wroot = (uBody * vec4(root, 1.0)).xyz;
  vec3 wD = normalize((uBody * vec4(D, 0.0)).xyz);
  vec3 p = wroot + wD * len * aQ.x;
  float fo = smoothstep(uFoamFade, uFoamFade + 0.25, aFoam) * step(0.004, aFoam);
  float coat = fo * smoothstep(0.04, 0.40, aQ.x);
  // a frothed spine swells into a soft club with a round end instead of a point
  float capx = max(aQ.x - 0.55, 0.0) / 0.45;
  float wq = mix(aQ.z, 2.2 * sqrt(max(1.0 - capx * capx, 0.0)), coat);
  p += ribbonSide(p, wD) * aQ.y * wq * uSpineW * (0.7 + 0.3 * aS0.z);
  vW = p; vT = wD;
  vA = vec4(aQ.x, aQ.y, aS1.z, aS1.w);
  vB = vec4(mix(0.20, 0.50, ep), aS0.w, ep, fo);
  gl_Position = uVP * vec4(p, 1.0);
}`;
  S.SPINE_FS = S.LIGHT + `
varying vec3 vW; varying vec3 vT; varying vec4 vA; varying vec4 vB;
void main(){
#ifdef SHADOW
  gl_FragColor = packD(gl_FragCoord.z);
#else
  vec3 V = normalize(uCam - vW);
  vec3 T = normalize(vT);
  vec3 Sd = normalize(cross(T, V) + vec3(1e-5));
  vec3 F = normalize(cross(Sd, T));
  float s = clamp(vA.y, -1.0, 1.0);
  vec3 N = normalize(Sd * s + F * sqrt(max(1.0 - s * s, 0.0)));
  float t = vA.x;
  float b0 = 0.30 + vA.z * 0.14, b1 = b0 + 0.38 + vA.w * 0.08;
  float band = smoothstep(b0 - 0.06, b0 + 0.05, t) * (1.0 - smoothstep(b1 - 0.05, b1 + 0.04, t));
  vec3 ivory = vec3(0.80, 0.72, 0.58), dark = vec3(0.10, 0.065, 0.045), tipc = vec3(0.90, 0.86, 0.76);
  vec3 alb = mix(ivory, tipc, smoothstep(0.55, 1.0, t));
  alb = mix(alb, dark, band * vB.y);
  alb *= mix(vec3(0.72, 0.62, 0.50), vec3(1.0), smoothstep(0.0, 0.28, t));
  alb *= 0.92 + 0.16 * vA.w;
  // froth clinging to the outer part of the spine
  float foam = vB.w * smoothstep(0.05, 0.38, t);
  alb = mix(alb, vec3(0.95, 0.96, 0.97), foam);
  float ao = mix(vB.x, 1.0, smoothstep(0.05, 0.80, t));
  ao = mix(ao, max(ao, 0.92), foam);
  float sh = shadow4(vW, 0.0022, 1.7);
  float mask = sunMask(vW) * sh;
  float ndl = dot(N, uSun);
  float dif = max(ndl * 0.62 + 0.38, 0.0);
  vec3 col = alb * (SUNC * dif * mask + ambient(N) * 1.15) * ao;
  vec3 H = normalize(V + uSun);
  float th = dot(T, H);
  float spec = pow(max(1.0 - th * th, 0.0), 46.0);
  col += SUNC * spec * 0.22 * mask * ao * (1.0 - band * vB.y * 0.6) * (1.0 - 0.7 * foam);
  float back = pow(max(dot(-V, uSun), 0.0), 2.0);
  col += alb * SUNC * back * 0.55 * mask * (1.0 - band * vB.y * 0.85 * (1.0 - foam)) * smoothstep(0.15, 1.0, t) * (1.0 - 0.5 * foam);
  gl_FragColor = vec4(tone(col), 1.0);
#endif
}`;

  // ---- mantle skin + furry underbody mesh ----
  S.BODY_VS = S.BODY + `
attribute vec3 aP;   // fraction, phi, kind (0 mantle skin, 1 underbody)
uniform mat4 uBody, uVP;
varying vec3 vW; varying vec3 vN; varying vec3 vK;
void main(){
  float ph = aP.y;
  float th = aP.z < 0.5 ? aP.x * thetaMax(ph) : aP.x * 3.14159265;
  vec3 d = dirOf(th, ph);
  vec3 p = bodyPt(d) * (aP.z < 0.5 ? 1.0 : 0.95);
  vW = (uBody * vec4(p, 1.0)).xyz;
  vN = (uBody * vec4(bodyNrm(d), 0.0)).xyz;
  vK = vec3(aP.z, d.y, d.x);
  gl_Position = uVP * vec4(vW, 1.0);
}`;
  S.BODY_FS = S.LIGHT + `
varying vec3 vW; varying vec3 vN; varying vec3 vK;
void main(){
#ifdef SHADOW
  gl_FragColor = packD(gl_FragCoord.z);
#else
  vec3 N = normalize(vN);
  vec3 alb = vK.x < 0.5 ? vec3(0.27, 0.19, 0.15) : vec3(0.62, 0.55, 0.45);
  float ao = vK.x < 0.5 ? 0.50 : mix(0.45, 0.85, smoothstep(-1.0, 0.2, vK.y));
  float sh = shadowSoft(vW, 0.004, 1.6);
  float mask = sunMask(vW) * sh;
  float ndl = dot(N, uSun);
  vec3 col = alb * (SUNC * max(ndl * 0.7 + 0.3, 0.0) * mask + ambient(N)) * ao;
  gl_FragColor = vec4(tone(col), 1.0);
#endif
}`;

  // ---- belly / skirt fur on the morphing body ----
  S.BFUR_VS = S.BODY + RIBBON + `
attribute vec3 aQ;
attribute vec4 aF0;  // theta, phi, len, rand
attribute vec4 aF1;  // jA, jB, tone, width
uniform mat4 uBody;
varying vec3 vW; varying vec3 vT; varying vec3 vN; varying vec4 vA; varying vec3 vC;
void main(){
  vec3 d = dirOf(aF0.x, aF0.y);
  float capf = aF0.x / thetaMax(aF0.y);
  float vis = smoothstep(0.975, 1.02, capf);
  float cph = cos(aF0.y);
  float fringe = 1.0 + 1.1 * (1.0 - smoothstep(1.02, 1.28, capf)) * (1.0 - uCurl) * (1.0 - smoothstep(-0.1, 0.55, cph));
  // (bare where the head normally sits; furred over when she twists her head away from it)
  vis *= 1.0 - (1.0 - uCurl) * smoothstep(0.45, 0.75, d.x) * smoothstep(-0.75, -0.3, d.y) * (1.0 - smoothstep(0.25, 1.1, abs(uBend)));
  vec3 root = bodyPt(d) * 0.95;
  vec3 n = bodyNrm(d);
  vec3 flow = bendV(vec3(-0.75, -0.66, 0.0), radii().x * d.x);
  flow = flow - n * dot(flow, n);
  float fl = length(flow); flow = fl > 1e-3 ? flow / fl : vec3(0.0, 0.0, 1.0);
  vec3 bt = cross(n, flow);
  float el = 0.62 + aF1.x * 0.25;
  vec3 D = normalize(flow * cos(el) + n * sin(el) + bt * aF1.y * 0.5);
  float len = aF0.z * fringe * vis;
  vec3 wroot = (uBody * vec4(root, 1.0)).xyz;
  vec3 wD = normalize((uBody * vec4(D, 0.0)).xyz);
  float t = aQ.x;
  vec3 droop = vec3(0.0, -1.0, 0.0);
  vec3 p = wroot + wD * len * t + droop * len * 0.30 * t * t;
  vec3 T = normalize(wD + droop * 0.6 * t);
  p += ribbonSide(p, T) * aQ.y * aQ.z * aF1.w * vis;
  vW = p; vT = T; vN = (uBody * vec4(n, 0.0)).xyz;
  vA = vec4(t, aQ.y, aF1.z, aF0.w);
  vC = mix(vec3(0.86, 0.81, 0.71), vec3(0.74, 0.66, 0.54), aF1.z * 0.8);
  gl_Position = uVP * vec4(p, 1.0);
}`;

  // ---- static-root fur (face, ears, whiskers) with jaw / sniff deformation ----
  const HEADDEF = `
uniform vec3 uJawHinge;
uniform float uJaw, uSniff;
vec3 headDef(vec3 p, float jw, float sw){
  p.y += uSniff * 0.017 * sw * sw;
  p.x -= abs(uSniff) * 0.007 * sw;
  if(jw > 0.5){
    vec3 q = p - uJawHinge; float c = cos(uJaw), s = sin(uJaw);
    p = vec3(c * q.x + s * q.y, -s * q.x + c * q.y, q.z) + uJawHinge;
  }
  return p;
}
vec3 headDefDir(vec3 v, float jw){
  if(jw > 0.5){ float c = cos(uJaw), s = sin(uJaw); v = vec3(c * v.x + s * v.y, -s * v.x + c * v.y, v.z); }
  return v;
}
`;
  S.RFUR_VS = RIBBON + HEADDEF + `
attribute vec3 aQ;
attribute vec4 aI0;  // root, len
attribute vec4 aI1;  // dir, width
attribute vec4 aI2;  // surface normal, rand (+2 => jaw)
attribute vec4 aI3;  // color, snout weight
uniform mat4 uModel;
uniform float uDroop;
varying vec3 vW; varying vec3 vT; varying vec3 vN; varying vec4 vA; varying vec3 vC;
void main(){
  float jw = step(1.5, aI2.w);
  float rnd = aI2.w - 2.0 * jw;
  vec3 root = headDef(aI0.xyz, jw, aI3.w);
  vec3 D = headDefDir(aI1.xyz, jw);
  vec3 wroot = (uModel * vec4(root, 1.0)).xyz;
  vec3 wD = normalize((uModel * vec4(D, 0.0)).xyz);
  float sc = length((uModel * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  float t = aQ.x, len = aI0.w * sc;
  vec3 droop = vec3(0.0, -1.0, 0.0) * uDroop;
  vec3 p = wroot + wD * len * t + droop * len * t * t;
  vec3 T = normalize(wD + droop * 2.0 * t);
  p += ribbonSide(p, T) * aQ.y * aQ.z * aI1.w * sc;
  vW = p; vT = T; vN = (uModel * vec4(headDefDir(aI2.xyz, jw), 0.0)).xyz;
  vA = vec4(t, aQ.y, 0.0, rnd);
  vC = aI3.rgb;
  gl_Position = uVP * vec4(p, 1.0);
}`;
  S.FUR_FS = S.LIGHT + `
varying vec3 vW; varying vec3 vT; varying vec3 vN; varying vec4 vA; varying vec3 vC;
uniform float uFurAO;
void main(){
#ifdef SHADOW
  gl_FragColor = packD(gl_FragCoord.z);
#else
  vec3 V = normalize(uCam - vW);
  vec3 T = normalize(vT), N = normalize(vN);
  float t = vA.x;
  vec3 alb = vC * (0.84 + 0.30 * vA.w);
  float ao = mix(uFurAO, 1.0, smoothstep(0.0, 0.9, t));
  float sh = shadow4(vW, 0.0035, 1.7);
  float mask = sunMask(vW) * sh;
  float ndl = dot(N, uSun);
  float tl = dot(T, uSun);
  float dif = mix(max(ndl * 0.75 + 0.25, 0.0), sqrt(max(1.0 - tl * tl, 0.0)), 0.35);
  vec3 col = alb * (SUNC * dif * mask + ambient(N) * 1.1) * ao;
  vec3 H = normalize(V + uSun);
  float thh = dot(T, H);
  col += SUNC * pow(max(1.0 - thh * thh, 0.0), 30.0) * 0.10 * mask * ao * (alb + 0.2);
  float rim = pow(1.0 - abs(dot(N, V)), 2.5);
  float back = max(dot(-V, uSun), 0.0);
  col += alb * SUNC * rim * (0.10 + 0.55 * back * back) * mask * smoothstep(0.2, 1.0, t);
  float al = (1.0 - smoothstep(0.30, 1.0, abs(vA.y))) * (1.0 - 0.6 * smoothstep(0.7, 1.0, t));
  gl_FragColor = vec4(tone(col), al);
#endif
}`;

  // ---- rigid meshes: head, jaw, ears, legs, paws, eyes, nose, dish, treats, toy ball ----
  S.RIGID_VS = HEADDEF + `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec4 aCol; attribute vec2 aW;
uniform mat4 uModel, uVP; uniform mat3 uNM;
varying vec3 vW; varying vec3 vN; varying vec4 vC; varying vec3 vL;
void main(){
  vec3 p = headDef(aPos, aW.x, aW.y);
  vL = aPos;
  vW = (uModel * vec4(p, 1.0)).xyz;
  vN = uNM * headDefDir(aNrm, aW.x);
  vC = aCol;
  gl_Position = uVP * vec4(vW, 1.0);
}`;
  S.RIGID_FS = S.LIGHT + `
varying vec3 vW; varying vec3 vN; varying vec4 vC; varying vec3 vL;
uniform vec4 uTint;
uniform vec4 uMat;   // gloss, fuzz, sss, kind
uniform vec4 uLid;   // eye: upper, lower, squint, -
uniform vec3 uLidCol;
uniform float uTwo;
void main(){
#ifdef SHADOW
  gl_FragColor = packD(gl_FragCoord.z);
#else
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vW);
  if(uTwo > 0.5 && dot(N, V) < 0.0) N = -N;
  vec3 alb = vC.rgb * uTint.rgb;
  float gloss = uMat.x, fuzz = uMat.y, sss = uMat.z, kind = uMat.w;
  float wet = 0.0;
  if(kind > 0.5 && kind < 1.5){            // eye bead with lids
    // lids: blink closes straight; a happy squint leaves a little upward arc
    float arc = 0.55 * vL.x * vL.x;
    float up = mix(mix(1.3, 0.34 - arc, uLid.z), -0.10, uLid.x);
    float lo = mix(mix(-1.3, 0.12 - arc, uLid.z), -0.16, uLid.x);
    if(vL.y > up || vL.y < lo){
      float edge = min(abs(vL.y - up), abs(vL.y - lo));
      alb = mix(vec3(0.16, 0.11, 0.09), uLidCol, smoothstep(0.03, 0.16, edge)); gloss = 0.05; fuzz = 0.6;
    } else { wet = 1.0; float lidSh = smoothstep(up - 0.30, up, vL.y); alb *= 1.0 - 0.6 * lidSh; }
  } else if(kind > 1.5 && kind < 2.5){     // wet leathery nose
    float n = texture2D(uNoise, vL.xy * 9.0).r + texture2D(uNoise, vL.zy * 9.0).g;
    N = normalize(N + (n - 1.0) * 0.22);
    wet = 0.55;
  } else if(kind > 2.5 && kind < 3.5){     // toy ball: soft two-tone swirl so rolling is visible
    float sw = sin(vL.y * 5.0 + atan(vL.z, vL.x) * 2.0);
    alb = mix(vec3(0.98, 0.50, 0.55), vec3(0.99, 0.93, 0.80), smoothstep(-0.12, 0.12, sw));
    alb = mix(alb, vec3(0.45, 0.78, 0.86), smoothstep(0.82, 0.86, abs(vL.y)));
  } else if(kind > 3.5){                   // glazed ceramic
    wet = 0.30;
  }
  float ao = 1.0 - vC.a;
  float sh = shadowSoft(vW, 0.0035, 1.6);
  float mask = sunMask(vW) * sh;
  float ndl = dot(N, uSun);
  float dif = max((ndl + fuzz * 0.5) / (1.0 + fuzz * 0.5), 0.0);
  vec3 col = alb * (SUNC * dif * mask + ambient(N)) * ao;
  vec3 H = normalize(V + uSun);
  float sp = pow(max(dot(N, H), 0.0), mix(10.0, 260.0, gloss)) * gloss * (0.25 + 2.2 * gloss);
  col += SUNC * sp * mask * step(0.0, ndl) * ao;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  col += alb * rim * fuzz * (ambient(N) * 1.2 + SUNC * 0.35 * mask * max(dot(-V, uSun) * 0.5 + 0.5, 0.0));
  col += alb * vec3(1.0, 0.55, 0.42) * sss * SUNC * mask * (max(-ndl, 0.0) * 0.55 + 0.12);
  if(wet > 0.0){
    vec3 R = reflect(-V, N);
    float fr = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 env = envRoom(vW, R, 0.5);
    if(kind < 2.5) env = max(env - 0.55, 0.0) * 0.8 + env * 0.10;
    col += env * mix(0.10, 0.34, wet) * (0.4 + fr) * ao;
    col += SUNC * pow(max(dot(N, H), 0.0), 420.0) * 1.6 * wet * mask;
    // a catchlight that always finds the bead eye / wet nose
    vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), V));
    vec3 Lc = normalize(V * 0.80 + vec3(0.0, 1.0, 0.0) * 0.52 - rt * 0.34);
    float cl = pow(max(dot(N, normalize(Lc + V)), 0.0), 900.0) * 2.6 + pow(max(dot(N, normalize(Lc + V)), 0.0), 60.0) * 0.10;
    col += vec3(1.0, 0.98, 0.94) * cl * (kind < 1.5 ? 1.0 : 0.35);
  }
  gl_FragColor = vec4(tone(col), 1.0);
#endif
}`;

  // ---- froth: soft white blobs (instanced spheres) at the mouth, on the tongue tip and on the spines ----
  S.FOAM_VS = `
attribute vec3 aPos;
attribute vec4 aB0;   // centre xyz, radius
attribute vec4 aB1;   // surface normal it sits on, random
uniform mat4 uVP;
varying vec3 vW; varying vec3 vN; varying vec4 vL;
void main(){
  vec3 q = aPos - aB1.xyz * dot(aPos, aB1.xyz) * 0.22;   // sits a little flattened on what it clings to
  vec3 p = aB0.xyz + q * aB0.w;
  vW = p; vN = aPos + aB1.xyz * dot(aPos, aB1.xyz) * 0.25; vL = vec4(aPos, aB1.w);
  gl_Position = uVP * vec4(p, 1.0);
}`;
  S.FOAM_FS = S.LIGHT + `
varying vec3 vW; varying vec3 vN; varying vec4 vL;
void main(){
#ifdef SHADOW
  gl_FragColor = packD(gl_FragCoord.z);
#else
  vec3 N0 = normalize(vN);
  vec3 V = normalize(uCam - vW);
  // froth = a heap of tiny bubbles: a cell pattern on each blob, every cell a little dome with its own glint
  vec3 an = abs(vL.xyz);
  vec2 uv = (an.z > an.x && an.z > an.y ? vL.xy : (an.x > an.y ? vL.zy : vL.xz)) * 3.4 + vL.w * vec2(13.1, 7.7);
  vec2 ci = floor(uv), cf = fract(uv);
  float dmin = 9.0; vec2 dvec = vec2(0.0);
  for(int j = -1; j <= 1; j++) for(int i = -1; i <= 1; i++){
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(hash12(ci + g), hash12(ci + g + 17.3)) * 0.8 + 0.1;
    vec2 d = g + o - cf; float dd = dot(d, d);
    if(dd < dmin){ dmin = dd; dvec = d; }
  }
  float dist = sqrt(dmin);
  vec3 tx = normalize(cross(N0, vec3(0.31, 0.83, 0.46))), ty = cross(N0, tx);
  vec3 N = normalize(N0 - (tx * dvec.x + ty * dvec.y) * 0.75);
  float seam = smoothstep(0.30, 0.62, dist);
  vec3 alb = mix(vec3(0.985, 0.985, 0.98), vec3(0.80, 0.85, 0.92), seam * 0.75);
  float sh = shadow4(vW, 0.0045, 1.8);
  float mask = sunMask(vW) * sh;
  float ndl = dot(N, uSun);
  float dif = max(ndl * 0.42 + 0.58, 0.0);
  float under = mix(0.86, 1.0, smoothstep(-0.9, 0.3, N0.y));
  vec3 col = alb * (SUNC * dif * mask * 0.80 + ambient(N0) * 1.45) * under;
  vec3 H = normalize(V + uSun);
  col += SUNC * pow(max(dot(N, H), 0.0), 140.0) * 0.55 * mask;
  float rim = pow(1.0 - max(dot(N0, V), 0.0), 2.5);
  col += vec3(0.92, 0.95, 1.0) * rim * (0.12 + 0.30 * mask);
  gl_FragColor = vec4(tone(col), 1.0);
#endif
}`;

  // ---- floor ----
  S.FLOOR_VS = `
attribute vec3 aPos; uniform mat4 uVP; varying vec3 vW;
void main(){ vW = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`;
  S.FLOOR_FS = S.LIGHT + `
varying vec3 vW;
uniform sampler2D uWood;
uniform float uFocus, uPx;
uniform vec4 uHogC;   // center xyz, curl
uniform vec4 uHogR;   // a, b, w, clearance
uniform vec2 uHogF;   // forward xz
uniform vec4 uOcc[4]; // sphere-ish props
uniform vec3 uHogCol;
void main(){
  vec3 Vv = uCam - vW; float dist = length(Vv); vec3 V = Vv / dist;
  float blurPx = uPx * abs(dist - uFocus) / dist;
  float bias = log2(1.0 + blurPx * 0.55);
  vec2 uv = vec2(vW.x / 4.0, vW.z / 8.0);
  vec4 wood = texture2D(uWood, uv, bias);
  vec3 alb = wood.rgb;
  vec3 N = vec3(0.0, 1.0, 0.0);
  float sh = shadowSoft(vW, 0.0015, 2.2 + blurPx * 0.25);
  float mask = sunMask(vW) * sh;
  // contact occlusion under the hedgehog (ellipse) and props
  vec3 dh = vW - uHogC.xyz;
  vec2 lh = vec2(dot(dh.xz, uHogF), dot(dh.xz, vec2(-uHogF.y, uHogF.x)));
  float k = length(lh / (uHogR.xz * 1.12));
  float ao = mix(0.30, 1.0, smoothstep(0.35, 1.55, k));
  for(int i = 0; i < 4; i++){
    vec3 d = vW - uOcc[i].xyz;
    float kk = length(d.xz) / max(uOcc[i].w, 1e-4);
    ao *= mix(mix(0.35, 1.0, clamp(uOcc[i].y / (uOcc[i].w * 3.0), 0.0, 1.0)), 1.0, smoothstep(0.5, 1.7, kk));
  }
  vec3 col = alb * (SUNC * uSun.y * mask + ambient(N) * ao);
  // glossy floor: blurred room reflection + soft reflection of the hedgehog
  vec3 R = vec3(-V.x, V.y, -V.z);
  float fr = 0.035 + 0.965 * pow(1.0 - V.y, 5.0);
  vec3 env = envRoom(vW, R, 0.9);
  vec3 rl = vec3(dot(R.xz, uHogF), R.y, dot(R.xz, vec2(-uHogF.y, uHogF.x)));
  vec3 rr = vec3(uHogR.x, uHogR.y, uHogR.z) * 1.05;
  vec3 o = vec3(lh.x, -uHogC.y, lh.y) / rr;
  vec3 dr = rl / rr; float dl = length(dr); dr /= dl;
  float tc = -dot(o, dr);
  float dmin = length(o + dr * max(tc, 0.0));
  float occ = (1.0 - smoothstep(0.72, 1.18, dmin)) * step(0.0, tc);
  env = mix(env, uHogCol * (ambient(-R) * 1.2 + SUNC * 0.25), occ);
  for(int i = 0; i < 4; i++){
    vec3 oo = vW - uOcc[i].xyz; float t2 = -dot(oo, R);
    float dm = length(oo + R * max(t2, 0.0)) / max(uOcc[i].w, 1e-4);
    env = mix(env, vec3(0.45, 0.36, 0.30), (1.0 - smoothstep(0.75, 1.25, dm)) * step(0.0, t2) * 0.8);
  }
  col += env * fr * wood.a * 0.62;
  col = mix(col, vec3(0.30, 0.22, 0.15), smoothstep(-7.2, -9.0, vW.z) * 0.85);
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // ---- far wall (always defocused) ----
  S.WALL_FS = S.LIGHT + `
varying vec3 vW;
void main(){
  float y = vW.y, x = vW.x;
  vec3 wall = vec3(0.52, 0.45, 0.36);
  vec3 base = vec3(0.66, 0.62, 0.56);
  float b = 1.0 - smoothstep(0.55, 1.05, y);
  vec3 alb = mix(wall, base, b);
  float glow = exp(-pow((x + 5.0) / 4.5, 2.0)) * 0.9;
  float sway = sin(uTime * 0.5 + x * 0.6) * 0.5 + 0.5;
  float cur = smoothstep(-9.5, -7.5, x) * (1.0 - smoothstep(-2.6, -1.2, x)) * smoothstep(0.25, 0.85, y);
  float folds = 0.5 + 0.5 * sin(x * 5.2 + sin(uTime * 0.6) * 0.5 + y * 0.3);
  vec3 col = alb * (ambient(vec3(0.0, 0.2, 1.0)) * 1.5 + vec3(1.0, 0.92, 0.8) * glow * 0.8);
  col = mix(col, vec3(1.5, 1.38, 1.15) * (0.55 + 0.45 * folds) * (0.9 + 0.1 * sway), cur * 0.8);
  // a sofa far across the room, only ever seen as soft shapes
  float sofa = smoothstep(2.2, 3.6, x) * (1.0 - smoothstep(11.5, 13.0, x));
  float under = sofa * (1.0 - smoothstep(0.35, 0.95, y));
  col = mix(col, vec3(0.34, 0.40, 0.46) * (0.55 + 0.25 * sin(x * 1.3)), sofa * smoothstep(0.55, 1.15, y) * 0.9);
  col = mix(col, vec3(0.05, 0.04, 0.035), under * 0.85);
  col *= mix(0.72, 1.0, smoothstep(0.0, 0.5, y));
  col = mix(vec3(0.30, 0.22, 0.15), col, smoothstep(-0.05, 0.38, y));
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // ---- wood bake (runs once into a texture) ----
  S.BAKE_VS = `attribute vec2 aP; varying vec2 vUv; void main(){ vUv = aP * 0.5 + 0.5; gl_Position = vec4(aP, 0.0, 1.0); }`;
  S.WOOD_FS = `
varying vec2 vUv;
float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p, vec2 per){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = h21(mod(i, per)), b = h21(mod(i + vec2(1.0, 0.0), per)), c = h21(mod(i + vec2(0.0, 1.0), per)), d = h21(mod(i + vec2(1.0, 1.0), per));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p, vec2 per){ float s = 0.0, a = 0.5; for(int i = 0; i < 4; i++){ s += a * vn(p, per); p *= 2.0; per *= 2.0; a *= 0.5; } return s; }
void main(){
  float X = vUv.x * 4.0, Z = vUv.y * 8.0;      // world units; 8 planks across, tile 8 long
  float pi = floor(X / 0.5), px = fract(X / 0.5);
  float off = h21(vec2(pi, 3.0)) * 8.0;
  float zz = mod(Z + off, 8.0);
  float seg = floor(zz / 4.0), pz = fract(zz / 4.0);
  float id = pi * 7.0 + seg * 13.0;
  float tone = h21(vec2(id, 1.0)), tone2 = h21(vec2(id, 9.0));
  vec2 g = vec2(px * 0.5 + id * 3.17, zz + id * 5.3);
  float fig = fbm(vec2(g.x * 3.0, g.y * 0.35), vec2(64.0, 64.0));
  float ringc = g.x * 22.0 + fig * 9.0 + sin(g.y * 0.8 + tone * 6.0) * 1.2;
  float ring = 0.5 + 0.5 * sin(ringc * 6.2831);
  ring = pow(ring, 2.2);
  float pores = vn(vec2(g.x * 520.0, g.y * 14.0), vec2(4096.0)) * 0.6 + vn(vec2(g.x * 210.0, g.y * 5.0), vec2(4096.0)) * 0.4;
  vec3 cA = vec3(0.56, 0.35, 0.18), cB = vec3(0.44, 0.26, 0.125), cC = vec3(0.63, 0.42, 0.23);
  vec3 col = mix(cA, cB, smoothstep(0.25, 0.8, fig));
  col = mix(col, cC, tone * 0.45);
  col *= 0.90 + 0.16 * tone2;
  col *= 1.0 - 0.17 * ring * (0.5 + 0.5 * fig);
  col *= 0.90 + 0.14 * pores;
  float ex = min(px, 1.0 - px) * 0.5, ez = min(pz, 1.0 - pz) * 4.0;
  float groove = (1.0 - smoothstep(0.002, 0.007, ex)) + (1.0 - smoothstep(0.002, 0.007, ez));
  groove = clamp(groove, 0.0, 1.0);
  float bevel = (1.0 - smoothstep(0.004, 0.018, ex));
  col *= 1.0 - 0.72 * groove;
  col *= 1.0 + 0.06 * bevel * (1.0 - groove);
  float gloss = (0.86 - 0.20 * pores * ring - 0.08 * tone) * (1.0 - groove);
  gl_FragColor = vec4(col, gloss);
}`;

  // ---- dust motes & crumbs (points) ----
  S.PT_VS = `
attribute vec4 aP;   // xyz, size
attribute vec4 aC;   // rgb, alpha
uniform mat4 uVP; uniform float uPxScale;
varying vec4 vC; varying vec3 vW;
void main(){ vW = aP.xyz; vC = aC; vec4 c = uVP * vec4(aP.xyz, 1.0); gl_Position = c; gl_PointSize = max(aP.w * uPxScale / c.w, 1.0); }`;
  S.PT_FS = S.LIGHT + `
varying vec4 vC; varying vec3 vW;
uniform float uSoft;
void main(){
  vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0;
  if(r > 1.0) discard;
  float m = sunMask(vW);
  if(uSoft > 1.5){
    float a = 1.0 - smoothstep(0.15, 1.0, r);
    gl_FragColor = vec4(vC.rgb * (0.85 + 0.30 * m), a * vC.a);
  } else if(uSoft > 0.5){
    float a = (1.0 - smoothstep(0.2, 1.0, r)) * vC.a * (0.02 + m) * 0.45;
    gl_FragColor = vec4(vC.rgb * a, a);
  } else {
    vec3 col = vC.rgb * (SUNC * 0.7 * m * shadowSoft(vW, 0.003, 1.5) + ambient(vec3(0.0, 1.0, 0.0))) * (1.0 - 0.35 * r);
    gl_FragColor = vec4(tone(col), 1.0);
  }
}`;

  // ---- screen-space hint sprite ----
  S.SPR_VS = `
attribute vec2 aP; uniform vec4 uRect; varying vec2 vUv;
void main(){ vUv = aP * 0.5 + 0.5; gl_Position = vec4(uRect.xy + aP * uRect.zw, 0.0, 1.0); }`;
  S.SPR_FS = `
varying vec2 vUv; uniform sampler2D uTex; uniform float uAlpha;
void main(){ vec4 c = texture2D(uTex, vec2(vUv.x, 1.0 - vUv.y)); gl_FragColor = vec4(c.rgb, c.a * uAlpha); }`;
})();
