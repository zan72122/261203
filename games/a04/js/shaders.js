'use strict';
// a04 shaders: すべて自作GLSL（WebGL1）。
(function () {
  const A = window.A04;
  const S = (A.Shaders = {});

  // ---- 共通（ライティング・影・コースティクス・水中フォグ・トーンマップ）
  S.common = `
precision highp float;
uniform vec3 u_cam;
uniform vec3 u_L;
uniform float u_time;
uniform float u_shadowTexel;
uniform sampler2D u_shadow;
uniform sampler2D u_noise;
varying vec3 v_pos;
varying vec4 v_sh;

const vec3 KEY = vec3(1.34, 1.29, 1.20);
const vec3 SKY = vec3(0.46, 0.55, 0.68);
const vec3 GND = vec3(0.50, 0.55, 0.62);

float unpackD(vec4 c) { return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
float shTap(vec2 uv, float z) { return step(z, unpackD(texture2D(u_shadow, uv))); }
float shadow(float bias) {
  vec3 p = v_sh.xyz * 0.5 + 0.5;
  if (p.x < 0.002 || p.x > 0.998 || p.y < 0.002 || p.y > 0.998 || p.z > 1.0) return 1.0;
  float z = p.z - bias;
  float t = u_shadowTexel * 1.6;
  float s = shTap(p.xy, z);
  s += shTap(p.xy + vec2( 0.94,  0.34) * t, z);
  s += shTap(p.xy + vec2(-0.34,  0.94) * t, z);
  s += shTap(p.xy + vec2(-0.94, -0.34) * t, z);
  s += shTap(p.xy + vec2( 0.34, -0.94) * t, z);
  s += shTap(p.xy + vec2( 1.5,  -1.3) * t, z);
  s += shTap(p.xy + vec2(-1.3,  -1.5) * t, z);
  s += shTap(p.xy + vec2(-1.5,   1.3) * t, z);
  s += shTap(p.xy + vec2( 1.3,   1.5) * t, z);
  return s / 9.0;
}

// 水面の波（正弦波の和）による光の集束: 屈折した光線の写像のヤコビアンの逆数
float caustic(vec2 p, float d) {
  float t = u_time;
  p += 0.13 * vec2(sin(p.y * 1.7 + t * 0.6), cos(p.x * 1.5 - t * 0.5));
  vec3 H = vec3(0.0);
  float s;
  s = sin( 3.1 * p.x + 1.3 * p.y + 1.25 * t      ) * 0.050; H += s * vec3( 9.61,  1.69,  4.03);
  s = sin(-1.9 * p.x + 3.6 * p.y + 1.05 * t + 1.7) * 0.048; H += s * vec3( 3.61, 12.96, -6.84);
  s = sin( 4.9 * p.x - 3.2 * p.y + 1.90 * t + 3.1) * 0.022; H += s * vec3(24.01, 10.24,-15.68);
  s = sin(-5.6 * p.x - 2.4 * p.y + 1.60 * t + 0.6) * 0.020; H += s * vec3(31.36,  5.76, 13.44);
  s = sin( 1.2 * p.x + 6.7 * p.y + 2.20 * t + 4.4) * 0.016; H += s * vec3( 1.44, 44.89,  8.04);
  s = sin( 7.3 * p.x + 2.9 * p.y + 2.60 * t + 2.3) * 0.011; H += s * vec3(53.29,  8.41, 21.17);
  float J = (1.0 - d * H.x) * (1.0 - d * H.y) - d * d * H.z * H.z;
  return min(1.0 / (abs(J) + 0.14), 5.5);
}
// 水中の点に届くキーライト（コースティクス込み、深さで赤が抜ける）
vec3 waterLight(vec3 wp) {
  float depth = max(-wp.y, 0.0);
  vec2 cp = wp.xz - u_L.xz / max(u_L.y, 0.2) * wp.y * 0.6;
  float c = caustic(cp * 2.6, clamp(0.42 + depth * 1.05, 0.0, 1.5));
  float ci = 0.40 + 0.34 * pow(c * 0.62, 1.25);
  return ci * exp(-depth * vec3(0.42, 0.11, 0.07));
}
// ガラス(z=0)から水中の点までの水の厚みで霞ませる
vec3 waterFog(vec3 col, vec3 wp) {
  float tz = clamp(-wp.z / max(u_cam.z - wp.z, 0.001), 0.0, 1.0);
  float d = length(wp - u_cam) * tz;
  vec3 ext = exp(-d * vec3(0.58, 0.19, 0.12));
  float avgY = wp.y * 0.5;
  vec3 ins = vec3(0.025, 0.25, 0.40) * exp(avgY * 0.7);
  return col * ext + ins * (1.0 - exp(-d * 0.30));
}
vec3 finish(vec3 c) {
  c = max(c, 0.0);
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  return pow(clamp(c, 0.0, 1.0), vec3(0.4545));
}
`;

  // ---- 影パス（深度をRGBAに詰める）
  S.shadowVS = `
attribute vec3 a_pos;
uniform mat4 u_mvp;
void main() { gl_Position = u_mvp * vec4(a_pos, 1.0); }
`;
  S.shadowFS = `
precision highp float;
void main() {
  float d = gl_FragCoord.z;
  vec4 e = fract(d * vec4(1.0, 255.0, 65025.0, 16581375.0));
  e -= e.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0);
  gl_FragColor = e;
}
`;

  // ---- ペンギン
  S.penguinVS = `
attribute vec3 a_pos;
attribute vec3 a_nrm;
attribute vec2 a_uv;
attribute vec3 a_axis;
uniform mat4 u_vp;
uniform mat4 u_shMat;
varying vec3 v_pos;
varying vec3 v_nrm;
varying vec3 v_axis;
varying vec2 v_uv;
varying vec4 v_sh;
void main() {
  v_pos = a_pos; v_nrm = a_nrm; v_axis = a_axis; v_uv = a_uv;
  v_sh = u_shMat * vec4(a_pos + a_nrm * 0.008, 1.0);
  gl_Position = u_vp * vec4(a_pos, 1.0);
}
`;
  S.penguinFS = S.common + `
uniform sampler2D u_tex;
uniform sampler2D u_hgt;
uniform int u_part;
uniform float u_wet;
uniform float u_puff;
uniform float u_blink;
uniform float u_groundY;
uniform float u_side;
uniform vec2 u_molt;         // 換羽: x=古い羽が抜けた割合, y=古い羽の浮き（0=ふだん）
varying vec3 v_nrm;
varying vec3 v_axis;
varying vec2 v_uv;

float toeF(float a) {
  float t0 = exp(-pow((a + 0.8) / 0.21, 2.0));
  float t1 = exp(-pow(a / 0.21, 2.0)) * 1.12;
  float t2 = exp(-pow((a - 0.8) / 0.21, 2.0));
  return max(t0, max(t1, t2));
}

// 換羽の順番（小さい所から先に抜ける）。penguin.js の build と同じ式
float moltOrd(vec2 uv) {
  float k = 0.5 + 0.20 * sin(6.2831853 * 2.0 * uv.x + 7.0 * uv.y + 0.7) + 0.16 * sin(6.2831853 * 3.0 * uv.x - 11.0 * uv.y + 2.1) + 0.10 * sin(6.2831853 * 5.0 * uv.x + 23.0 * uv.y + 4.2);
  return 0.6 * k + 0.4 * uv.y;
}

void main() {
  vec3 N = normalize(v_nrm);
  vec3 V = normalize(u_cam - v_pos);
  vec3 ax = v_axis - N * dot(v_axis, N);
  vec3 TL = normalize(ax + vec3(1e-5));
  vec3 TT = cross(N, TL);
  vec3 alb = vec3(0.5);
  float feather = 0.0;   // 羽毛らしさ（ラップ拡散とシーン）
  float gloss = 0.0;     // 鋭いハイライトの強さ
  float shin = 60.0;
  vec3 emis = vec3(0.0);
  float sss = 0.0;
  float isEye = 0.0;
  float whiteness = 0.0;

  if (u_part == 0) {
    vec3 t = texture2D(u_tex, v_uv).rgb;
    alb = pow(t, vec3(2.2));
    whiteness = smoothstep(0.25, 0.7, t.g);
    float e = 1.0 / 1024.0;
    float h0 = texture2D(u_hgt, v_uv).r;
    float hu = texture2D(u_hgt, v_uv + vec2(e, 0.0)).r;
    float hv = texture2D(u_hgt, v_uv + vec2(0.0, e)).r;
    float cap = 1.0 - smoothstep(0.945, 0.985, v_uv.y);   // 顔の先は羽毛が細かく、凹凸を出さない
    float bs = (1.1 + u_puff * 1.3) * (1.0 - 0.78 * whiteness) * cap;
    N = normalize(N + bs * ((hu - h0) * TT - (hv - h0) * TL));
    // 羽の重なりの微小な遮蔽
    alb *= mix(mix(0.86, 0.97, whiteness), 1.0, h0);
    feather = 1.0;
  } else if (u_part == 3 || u_part == 4) {
    vec3 t = texture2D(u_tex, v_uv).rgb;
    alb = pow(t, vec3(2.2));
    whiteness = smoothstep(0.25, 0.7, t.g);
    feather = 0.8;
  } else if (u_part == 1) {
    // くちばし: 橙赤の側面 + 黒い峰と先端。平らな面は口の中
    float lower = step(1.5, v_uv.y);
    float t = v_uv.y - lower * 2.0;
    float u = v_uv.x;
    vec3 orange = vec3(0.80, 0.135, 0.022);
    vec3 dark = vec3(0.018, 0.017, 0.02);
    vec3 mouth = vec3(0.50, 0.17, 0.15);
    float nz = texture2D(u_noise, vec2(u * 3.0, t * 0.6)).g;
    float domeC = mix(0.25, 0.75, lower);
    float dd = abs(u - domeC);
    float culmen = (1.0 - lower) * smoothstep(0.105 + t * 0.05, 0.07 + t * 0.03, dd);
    float tip = smoothstep(0.80, 0.93, t + (nz - 0.5) * 0.08);
    float flat_ = smoothstep(0.235, 0.265, dd);
    alb = mix(orange * (0.85 + 0.3 * nz), dark, max(culmen, tip));
    alb = mix(alb, mix(mouth, dark, tip * 0.7), flat_);
    gloss = mix(0.55, 0.12, flat_);
    shin = 90.0;
    sss = 0.25 * (1.0 - max(culmen, tip)) * (1.0 - flat_);
  } else if (u_part == 2) {
    // 目: 茶色の虹彩 + 黒い瞳 + 白いアイリング。まぶたは白い輪が閉じる
    vec2 e = v_uv;
    float r = length(e);
    vec3 iris = mix(vec3(0.22, 0.085, 0.025), vec3(0.34, 0.15, 0.05), smoothstep(0.2, 0.55, r));
    float ang = atan(e.y, e.x);
    iris *= 0.8 + 0.25 * sin(ang * 23.0) * sin(ang * 7.0 + 1.0);
    alb = mix(vec3(0.004), iris, smoothstep(0.32, 0.38, r));
    alb = mix(alb, vec3(0.01), smoothstep(0.56, 0.62, r));
    vec3 ring = vec3(0.80, 0.80, 0.78);
    float ringM = smoothstep(0.60, 0.65, r) * (1.0 - smoothstep(0.84, 0.90, r));
    alb = mix(alb, ring, ringM);
    alb = mix(alb, vec3(0.012), smoothstep(0.86, 0.92, r));
    float lidTop = mix(0.95, 0.04, u_blink);
    float lidBot = mix(-0.95, -0.02, u_blink);
    float lid = max(smoothstep(lidTop - 0.03, lidTop + 0.03, e.y), smoothstep(lidBot + 0.03, lidBot - 0.03, e.y));
    lid *= (1.0 - smoothstep(0.84, 0.90, r));
    isEye = (1.0 - ringM) * (1.0 - smoothstep(0.60, 0.64, r)) * (1.0 - lid);
    alb = mix(alb, ring * 0.93, lid);
    gloss = isEye * 1.6;
    shin = 260.0;
  } else {
    // 脚と足: 桃色がかった橙の皮ふ、うろこ状のしわ、黒い爪、足裏は黒っぽい
    vec3 skin = vec3(0.82, 0.30, 0.14);
    vec3 skinD = vec3(0.50, 0.15, 0.08);
    if (v_uv.y >= 1.5) {
      float t = v_uv.y - 2.0;
      float nz = texture2D(u_noise, vec2(v_uv.x * 4.0, t * 2.0)).a;
      vec3 fe = vec3(0.86, 0.87, 0.9) * (0.8 + 0.2 * nz);
      alb = mix(mix(skinD, skin, nz), fe, smoothstep(0.25, 0.7, t + (nz - 0.5) * 0.3));
      feather = smoothstep(0.3, 0.7, t);
    } else {
      float top = step(v_uv.x, 1.0);
      float a = (v_uv.x - (1.0 - top)) * 2.0 - 1.0;
      float r = v_uv.y;
      float tf = toeF(a);
      vec4 nz = texture2D(u_noise, vec2(a * 2.2, r * 3.5));
      float scales = smoothstep(0.35, 0.65, texture2D(u_noise, vec2(a * 7.0, r * 16.0)).a);
      alb = mix(skinD, skin, 0.35 + 0.65 * scales);
      float web = (1.0 - smoothstep(0.25, 0.7, tf)) * smoothstep(0.2, 0.5, r);
      alb = mix(alb, vec3(0.74, 0.22, 0.10), web * 0.6);
      float claw = smoothstep(0.86, 0.93, r) * smoothstep(0.55, 0.8, tf);
      alb = mix(alb, vec3(0.02, 0.018, 0.018), claw);
      alb = mix(vec3(0.07, 0.045, 0.04) * (0.7 + 0.6 * nz.r), alb, top);
      gloss = 0.10 + 0.5 * claw;
      shin = 40.0;
      sss = web * 0.6 * top;
    }
  }

  // ---- 換羽: 古い羽は色あせて ふわふわに浮き、抜けた所から つやのある新しい羽が出る
  float oldF = 0.0, fresh = 0.0;
  if (feather > 0.5 && (u_molt.x > 0.002 || u_molt.y > 0.002)) {
    vec4 n1 = texture2D(u_noise, v_uv * vec2(13.0, 17.0));
    vec4 n2 = texture2D(u_noise, v_uv * vec2(58.0, 76.0));
    float face = u_part == 0 ? 1.0 - smoothstep(0.86, 0.955, v_uv.y) : 1.0;
    float ord = moltOrd(v_uv) + (n1.r - 0.5) * 0.08 + (n2.g - 0.5) * 0.04;
    float th = u_molt.x * 1.1 - 0.05;
    float o = smoothstep(th - 0.012, th + 0.012, ord);
    float o2 = smoothstep(th - 0.05, th - 0.02, ord);
    oldF = o * u_molt.y * face;
    vec3 oldD = vec3(0.060, 0.050, 0.043) * (0.6 + 0.8 * n2.g);           // 色あせた こげ茶
    vec3 oldW = alb * vec3(0.96, 0.91, 0.80) * (0.80 + 0.30 * n2.g);      // 少し黄ばんだ白
    alb = mix(alb, mix(oldD, oldW, whiteness), oldF);
    N = normalize(N + oldF * ((n2.r - 0.5) * TT + (n2.a - 0.5) * TL) * 1.5);
    alb *= 1.0 - mix(0.32, 0.10, whiteness) * (o2 - o) * u_molt.y * face;      // 浮いた古い羽のへりの影
    fresh = (1.0 - o) * u_molt.x;
  }

  // ---- 濡れ: 暗く、つややかに。水滴がところどころ光る
  float wet = u_wet;
  float bead = 0.0;
  if (feather > 0.5) {
    alb *= mix(1.0, 0.72, wet * (1.0 - 0.6 * whiteness));
    vec2 cu = v_uv * vec2(190.0, 230.0);
    vec2 ci = floor(cu), cf = fract(cu) - 0.5;
    vec4 hsh = texture2D(u_noise, (ci + 0.5) / 256.0);
    float has = step(hsh.b, wet * 0.42);
    vec2 bo = (hsh.rg - 0.5) * 0.5;
    float bd = length(cf - bo);
    bead = has * smoothstep(0.26, 0.12, bd);
    N = normalize(N + bead * ((cf.x - bo.x) * TT + (cf.y - bo.y) * TL) * 2.2);
  }

  float under = step(v_pos.y, 0.0);
  float sh = shadow(0.0016);
  float ndl = dot(N, u_L);
  float wrap = mix(0.08, 0.34, feather);
  float diff = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  vec3 key = KEY * diff * mix(sh, 1.0, 0.0);
  vec3 skyC = SKY, gndC = GND;
  if (under > 0.5) {
    key *= waterLight(v_pos) * 1.15;
    skyC = vec3(0.16, 0.42, 0.55) * exp(v_pos.y * 0.25);
    gndC = vec3(0.07, 0.24, 0.33);
  }
  // 接地の遮蔽（雪からの照り返しは残す）
  float hgt = clamp((v_pos.y - u_groundY) / 0.17, 0.0, 1.0);
  float ao = mix(mix(0.42, 1.0, hgt), 1.0, clamp(N.y * 0.6 + 0.6, 0.0, 1.0));
  vec3 amb = mix(gndC, skyC, N.y * 0.5 + 0.5) * ao;
  vec3 col = alb * (key + amb);

  // 皮ふ・くちばしの透け
  col += alb * KEY * sss * clamp(dot(-N, u_L) * 0.6 + 0.4, 0.0, 1.0) * 0.35 * sh;

  // ハイライト
  vec3 Hh = normalize(u_L + V);
  float nh = max(dot(N, Hh), 0.0);
  float lit = sh * smoothstep(-0.1, 0.25, ndl);
  vec3 keyS = under > 0.5 ? KEY * waterLight(v_pos) : KEY;
  // 羽毛のサテン光沢（羽の流れに沿った異方性）
  float th = dot(TL, Hh);
  float aniso = pow(max(1.0 - th * th, 0.0), 22.0) * max(dot(N, Hh), 0.0);
  float fsp = feather * (0.055 + 0.10 * wet) * (1.0 - 0.75 * whiteness) * (1.0 - 0.85 * oldF) * (1.0 + 1.3 * fresh);
  col += keyS * lit * aniso * fsp;
  col += keyS * lit * pow(nh, mix(shin, 140.0, feather)) * (gloss + feather * wet * 0.5 * (1.0 - 0.6 * whiteness));
  col += keyS * lit * bead * pow(max(dot(N, Hh), 0.0), 26.0) * 1.6;
  // 目のキャッチライト（空の映り込み）
  if (isEye > 0.0) {
    vec3 R = reflect(-V, N);
    float skyRef = smoothstep(0.1, 0.8, R.y);
    col += isEye * (0.05 + 0.25 * skyRef) * skyC * (0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 3.0) + 0.25);
  }
  // 輪郭のけば立ち（産毛が光をひろう）
  float fr = pow(1.0 - max(dot(N, V), 0.0), 3.2);
  float rimAmt = feather * mix(0.30, 0.14, whiteness) * (u_part == 3 ? 0.45 : 1.0) * (1.0 + 1.5 * oldF) + gloss * 0.15;
  vec3 rimC = under > 0.5 ? vec3(0.34, 0.72, 0.85) * 1.5 : skyC * (0.55 + 0.45 * N.y) + KEY * 0.25 * sh * max(ndl + 0.3, 0.0);
  col += fr * rimC * rimAmt;
  // 水中では羽毛にとじこめた空気の膜が銀色に光る
  if (under > 0.5 && feather > 0.5) col += vec3(0.25, 0.42, 0.5) * pow(1.0 - max(dot(N, V), 0.0), 1.6) * 0.16 * (1.0 - whiteness);

  if (under > 0.5) col = waterFog(col, v_pos);
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

  // ---- 地形（雪の浜〜水中のプール床）
  S.terrainVS = `
attribute vec3 a_pos;
attribute vec3 a_nrm;
uniform mat4 u_vp;
uniform mat4 u_shMat;
varying vec3 v_pos;
varying vec3 v_nrm;
varying vec4 v_sh;
void main() {
  v_pos = a_pos; v_nrm = a_nrm;
  v_sh = u_shMat * vec4(a_pos + a_nrm * 0.012, 1.0);
  gl_Position = u_vp * vec4(a_pos, 1.0);
}
`;
  S.terrainFS = S.common + `
uniform sampler2D u_trail;
uniform vec4 u_trailRect;
uniform vec4 u_blob[4];
uniform vec4 u_grav;         // 小石の浜: 中心xz, 半径xz
uniform vec4 u_nestG[2];     // 巣: 中心xz, 半径, 石の多さ(0..1)
varying vec3 v_nrm;
void main() {
  vec3 N = normalize(v_nrm);
  vec3 V = normalize(u_cam - v_pos);
  float y = v_pos.y;
  vec4 n1 = texture2D(u_noise, v_pos.xz * 0.21);
  vec4 n2 = texture2D(u_noise, v_pos.xz * 1.7);
  vec4 n3 = texture2D(u_noise, v_pos.xz * 9.0);
  vec3 col;
  // ペンギンの足もとの接地遮蔽
  float blob = 1.0;
  for (int i = 0; i < 4; i++) {
    vec4 b = u_blob[i];
    vec2 d = v_pos.xz - b.xy;
    float dy = max(b.z - y, 0.0);
    blob *= 1.0 - 0.5 * exp(-dot(d, d) / (b.w * b.w)) * exp(-dy * 9.0) * step(0.001, b.w);
  }
  if (y > 0.0) {
    vec2 tuv = (v_pos.xz - u_trailRect.xy) * u_trailRect.zw;
    float te = 1.0 / 512.0;
    float tr = texture2D(u_trail, tuv).r;
    float trx = texture2D(u_trail, tuv + vec2(te, 0.0)).r - tr;
    float trz = texture2D(u_trail, tuv + vec2(0.0, te)).r - tr;
    vec4 n4 = texture2D(u_noise, v_pos.xz * vec2(0.55, 1.9) + 0.37);   // 風でできた雪のうね
    vec3 Nn = normalize(N + vec3(n3.r - 0.5, 0.0, n3.g - 0.5) * 0.34 + vec3(n2.r - 0.5, 0.0, n2.g - 0.5) * 0.30 + vec3(n4.r - 0.5, 0.0, n4.g - 0.5) * 0.26 + vec3(trx, 0.0, trz) * 2.4);
    float steep = 1.0 - N.y;
    float iceAmt = smoothstep(0.30, 0.55, steep + (n2.a - 0.5) * 0.25);
    vec3 snow = vec3(0.885, 0.915, 0.955) * (0.95 + 0.07 * n2.b) * (0.97 + 0.05 * n4.a);
    vec3 ice = vec3(0.52, 0.72, 0.86) * (0.75 + 0.5 * n1.r);
    vec3 alb = mix(snow, ice, iceAmt);
    alb *= 1.0 - 0.16 * tr;
    float wetB = smoothstep(0.075, 0.0, y + (n2.r - 0.5) * 0.03);
    alb *= mix(vec3(1.0), vec3(0.62, 0.74, 0.82), wetB);
    // 小石の浜: 雪がとけて、ぬれた砂利が顔を出している
    vec4 gf = texture2D(u_noise, v_pos.xz * 23.0);
    vec2 gd = (v_pos.xz - u_grav.xy) / u_grav.zw;
    float gm = 1.0 - smoothstep(0.62, 1.12, length(gd) + (n2.g - 0.5) * 0.55 + (n3.r - 0.5) * 0.25);
    vec3 grv = mix(vec3(0.20, 0.215, 0.24), vec3(0.47, 0.46, 0.44), smoothstep(0.3, 0.75, gf.a)) * (0.8 + 0.4 * gf.r);
    grv = mix(grv, vec3(0.62, 0.60, 0.56), step(0.80, gf.g) * 0.6);
    alb = mix(alb, grv * mix(1.0, 0.8, wetB), gm * 0.93);
    // 巣のまわり: ふみかためられた雪と、こぼれた砂利
    float nestM = 0.0;
    for (int i = 0; i < 2; i++) {
      vec4 ng = u_nestG[i];
      float rN = length(v_pos.xz - ng.xy) / max(ng.z, 0.01);
      float m = 1.0 - smoothstep(0.75, 1.45, rN + (n2.g - 0.5) * 0.5);
      nestM = max(nestM, m * (0.55 + 0.45 * ng.w));
    }
    alb = mix(alb, alb * vec3(0.80, 0.83, 0.88), nestM * 0.75);
    alb = mix(alb, grv, nestM * smoothstep(0.62, 0.8, gf.a) * 0.55);
    float sh = shadow(0.0022);
    float ndl = dot(Nn, u_L);
    float diff = clamp((ndl + 0.3) / 1.3, 0.0, 1.0);
    vec3 key = KEY * sh * diff;
    vec3 amb = SKY * (0.72 + 0.28 * Nn.y) * blob;
    col = alb * (key + amb);
    // 雪は影の中で青く透ける
    col += alb * vec3(0.01, 0.035, 0.085) * (1.0 - sh * diff);
    // 雪のきらめき
    vec3 Hh = normalize(u_L + V);
    vec4 g = texture2D(u_noise, v_pos.xz * 41.0);
    vec3 mn = normalize(Nn + (g.rga - 0.5) * 1.6);
    float glint = pow(max(dot(mn, Hh), 0.0), 90.0) * step(0.93, g.b) * (1.0 - iceAmt) * (1.0 - wetB) * (1.0 - gm);
    col += KEY * sh * glint * 2.6;
    // 氷・ぬれた縁のつや
    float sp = pow(max(dot(Nn, Hh), 0.0), 70.0) * (iceAmt * 0.5 + wetB * 0.7);
    col += KEY * sh * sp;
    // 水面で反射した光のゆらぎが水ぎわを照らす
    float refl = caustic(v_pos.xz * 1.1 + vec2(y * 2.0, y * 3.0), 0.75);
    col += alb * vec3(0.55, 0.75, 0.85) * 0.07 * (refl - 0.6) * smoothstep(0.5, 0.0, y);
  } else {
    // 水中: 水色に塗られたプールの底。コースティクスが踊る
    vec3 Nn = normalize(N + vec3(n2.r - 0.5, 0.0, n2.g - 0.5) * 0.35);
    vec3 alb = vec3(0.36, 0.54, 0.62) * (0.66 + 0.5 * n1.g) * (0.92 + 0.16 * n3.a);
    alb = mix(alb, vec3(0.20, 0.30, 0.28), smoothstep(0.50, 0.78, n1.r * 0.6 + n2.a * 0.5) * 0.6);
    alb *= 0.82 + 0.36 * smoothstep(0.35, 0.65, n2.b);
    float sh = shadow(0.0022);
    float ndl = clamp(dot(Nn, normalize(u_L + vec3(0.0, 0.9, 0.0))) * 0.8 + 0.2, 0.0, 1.0);
    vec3 key = KEY * waterLight(v_pos) * ndl * mix(0.35, 1.0, sh) * 1.25;
    vec3 amb = vec3(0.06, 0.21, 0.31) * exp(y * 0.45) * blob;
    col = alb * (key + amb);
    col = waterFog(col, v_pos);
  }
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

  // ---- 奥の壁（南極の絵）と水中の壁
  S.wallFS = S.common + `
uniform sampler2D u_mural;
void main() {
  float y = v_pos.y;
  vec3 col;
  if (y > 0.0) {
    vec2 uv = vec2(v_pos.x / 13.0 + 0.5, 1.0 - y / 3.6);
    vec3 m = pow(texture2D(u_mural, uv).rgb, vec3(2.2));
    vec4 n = texture2D(u_noise, v_pos.xy * 0.9);
    // 天井の照明が上から壁をなめる。下の方は雪の照り返し
    float wash = 0.62 + 0.22 * smoothstep(0.2, 2.6, y) + 0.10 * exp(-pow((v_pos.x + 0.6) / 2.6, 2.0));
    col = m * wash * (0.93 + 0.14 * n.r) * vec3(1.06, 1.05, 1.02) * 1.05;
    col += m * vec3(0.5, 0.7, 0.8) * 0.05 * (caustic(v_pos.xy * vec2(1.0, 1.6) + vec2(0.0, u_time * 0.02), 0.7) - 0.6) * smoothstep(1.6, 0.2, y);
  } else {
    vec3 alb = vec3(0.42, 0.60, 0.66);
    col = alb * (KEY * waterLight(v_pos) * 0.5 + vec3(0.05, 0.19, 0.29));
    col = waterFog(col, v_pos);
  }
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

  // ---- 小物（魚・バケツ）: モデル行列つき
  S.propVS = `
attribute vec3 a_pos;
attribute vec3 a_nrm;
attribute vec2 a_uv;
uniform mat4 u_vp;
uniform mat4 u_model;
uniform mat4 u_shMat;
uniform float u_wiggle;
varying vec3 v_pos;
varying vec3 v_nrm;
varying vec2 v_uv;
varying vec4 v_sh;
void main() {
  vec3 p = a_pos;
  p.z += sin(a_pos.x * 38.0 + u_wiggle) * 0.012 * smoothstep(-0.03, 0.065, a_pos.x) * step(0.0001, abs(u_wiggle));
  vec4 w = u_model * vec4(p, 1.0);
  v_pos = w.xyz;
  v_nrm = normalize(mat3(u_model) * a_nrm);
  v_uv = a_uv;
  v_sh = u_shMat * vec4(w.xyz + v_nrm * 0.006, 1.0);
  gl_Position = u_vp * w;
}
`;
  S.propFS = S.common + `
uniform sampler2D u_tex;
uniform int u_kind;
varying vec3 v_nrm;
varying vec2 v_uv;
void main() {
  vec3 N = normalize(v_nrm);
  vec3 V = normalize(u_cam - v_pos);
  if (dot(N, V) < 0.0) N = -N;
  vec3 alb; float gloss = 0.3; float shin = 50.0;
  if (u_kind == 0) {
    alb = pow(texture2D(u_tex, v_uv).rgb, vec3(2.2));
    gloss = 0.9; shin = 36.0;
  } else if (u_kind == 1) {
    // 青いポリバケツ
    float v = v_uv.y;
    alb = vec3(0.045, 0.24, 0.62);
    alb *= 0.9 + 0.2 * texture2D(u_noise, v_uv * vec2(2.0, 0.5)).r;
    if (v > 0.90) { // 中身: 氷まじりの水
      vec4 n = texture2D(u_noise, v_pos.xz * 9.0);
      alb = mix(vec3(0.55, 0.72, 0.8), vec3(0.92, 0.96, 0.98), smoothstep(0.45, 0.6, n.a));
      gloss = 0.8; shin = 120.0;
    } else if (v > 0.74) alb *= 0.55;
    gloss = max(gloss, 0.45); shin = 70.0;
  } else if (u_kind == 2) {
    alb = vec3(0.55, 0.57, 0.6); gloss = 0.9; shin = 120.0; // 取っ手（金属）
  } else {
    // 小石: 1個ごとに色あいがちがう（灰・青灰・茶・白っぽい石）。こまかい斑点と、ときどき白いすじ
    float id = floor(v_uv.x);
    vec2 q = vec2(fract(v_uv.x), v_uv.y);
    float h1 = fract(sin(id * 12.9898) * 43758.5453), h2 = fract(sin(id * 78.233) * 12543.123), h3 = fract(sin(id * 39.425) * 9631.77);
    alb = mix(vec3(0.115, 0.125, 0.15), vec3(0.47, 0.465, 0.45), h1 * h1 * 0.85 + 0.12);
    alb = mix(alb, alb * vec3(1.25, 0.98, 0.76), smoothstep(0.55, 0.9, h2));
    alb = mix(alb, alb * vec3(0.82, 0.96, 1.18), smoothstep(0.45, 0.1, h2) * 0.7);
    vec4 sp = texture2D(u_noise, q * vec2(1.6, 1.1) + vec2(h1, h2) * 7.0);
    vec4 sf = texture2D(u_noise, q * vec2(5.5, 3.6) + vec2(h2, h3) * 5.0);
    alb *= 0.74 + 0.5 * sp.a;
    alb = mix(alb, alb * 1.7 + 0.05, step(0.74, sf.g) * 0.35);
    alb = mix(alb, alb * 0.55, step(0.78, sf.a) * 0.4);
    float vein = smoothstep(0.045, 0.0, abs(q.y - 0.5 + (sp.r - 0.5) * 0.5 - (h3 - 0.5) * 0.4)) * step(0.62, h3);
    alb = mix(alb, vec3(0.74, 0.74, 0.72), vein * 0.75);
    // 石どうし・雪とのすきまは暗い
    alb *= mix(0.55, 1.0, clamp(N.y * 0.6 + 0.62, 0.0, 1.0));
    float wetS = smoothstep(0.05, 0.0, v_pos.y);
    alb *= mix(1.0, 0.7, wetS);
    gloss = mix(0.10, 0.5, wetS); shin = mix(22.0, 60.0, wetS);
  }
  float under = step(v_pos.y, 0.0);
  float sh = shadow(0.0018);
  float ndl = dot(N, u_L);
  vec3 key = KEY * clamp(ndl * 0.9 + 0.1, 0.0, 1.0) * sh;
  vec3 skyC = SKY, gndC = GND;
  vec3 keyS = KEY;
  if (under > 0.5) {
    vec3 wl = waterLight(v_pos);
    key *= wl * 1.2; keyS *= wl;
    skyC = vec3(0.16, 0.42, 0.55) * exp(v_pos.y * 0.25);
    gndC = vec3(0.07, 0.24, 0.33);
  }
  vec3 col = alb * (key + mix(gndC, skyC, N.y * 0.5 + 0.5));
  vec3 Hh = normalize(u_L + V);
  col += keyS * sh * pow(max(dot(N, Hh), 0.0), shin) * gloss * smoothstep(-0.1, 0.2, ndl);
  col += pow(1.0 - max(dot(N, V), 0.0), 4.0) * skyC * gloss * 0.5;
  if (under > 0.5) col = waterFog(col, v_pos);
  gl_FragColor = vec4(finish(col), 1.0);
}
`;

  // ---- 粒子（泡・水しぶき・雪けむり）
  S.partVS = `
attribute vec3 a_pos;
attribute vec3 a_dat;   // size(m), kind, alpha
uniform mat4 u_vp;
uniform float u_pxScale;
uniform float u_maxPt;
varying vec3 v_dat;
varying vec3 v_wp;
varying float v_fade;
void main() {
  vec4 c = u_vp * vec4(a_pos, 1.0);
  gl_Position = c;
  float ps = a_dat.x * u_pxScale / max(c.w, 0.05);
  v_fade = clamp(ps / 1.5, 0.0, 1.0);
  gl_PointSize = clamp(ps, 1.5, u_maxPt);
  v_dat = a_dat;
  v_wp = a_pos;
}
`;
  S.partFS = `
precision highp float;
uniform vec3 u_cam;
uniform float u_time;
varying vec3 v_dat;
varying vec3 v_wp;
varying float v_fade;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float kind = v_dat.y;
  vec4 col;
  if (kind < 0.5) {
    // 泡: ふちが明るく、上に空の映り込み
    float rim = smoothstep(0.55, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));
    float hl = smoothstep(0.35, 0.0, length(p - vec2(-0.3, -0.42)));
    float low = smoothstep(0.5, 0.0, length(p - vec2(0.2, 0.5))) * 0.35;
    float a = rim * 0.55 + hl * 0.9 + low + 0.07;
    col = vec4(vec3(0.72, 0.92, 0.98) * a + vec3(1.0) * hl * 0.5, a);
  } else if (kind < 1.5) {
    // 水しぶきの粒
    float a = smoothstep(1.0, 0.6, r);
    float hl = smoothstep(0.5, 0.0, length(p - vec2(-0.25, -0.35)));
    col = vec4(vec3(0.80, 0.90, 0.95) * a * 0.75 + vec3(1.0) * hl * 0.6, a * 0.8);
  } else if (kind < 2.5) {
    // 雪けむり
    float a = pow(1.0 - r, 1.5) * 0.55;
    col = vec4(vec3(0.95, 0.97, 1.0) * a, a);
  } else if (kind < 3.5) {
    // 水面の白い泡・水中の白濁
    float a = pow(1.0 - r, 1.2) * 0.5;
    col = vec4(vec3(0.82, 0.94, 0.97) * a, a);
  } else {
    // 抜けた羽（4=白っぽい, 5=灰色）。小数部が回転。ひらひら返りながら落ち、雪の上では細く寝る
    float ang = fract(kind) * 6.2831853;
    float cs = cos(ang), sn = sin(ang);
    vec2 q = vec2(cs * p.x + sn * p.y, -sn * p.x + cs * p.y);
    float wd = 0.44 * (0.25 + 0.75 * abs(sin(ang * 1.5)));
    float tp = 1.0 - 0.5 * smoothstep(-0.3, 1.0, q.x);
    float d = length(vec2(q.x / 0.96, q.y / (wd * tp)));
    float a = smoothstep(1.0, 0.7, d);
    float dark = step(4.5, kind);
    // 根もとは ふわふわの灰色の綿毛、先は 白（おなかの羽）か 黒（背中の羽）
    float tip = smoothstep(-0.1, 0.55, q.x);
    vec3 base = vec3(0.80, 0.81, 0.84);
    vec3 c = mix(base, mix(vec3(0.93, 0.94, 0.95), vec3(0.13, 0.13, 0.15), dark), tip);
    c = mix(c, c * mix(0.82, 1.6, dark * tip), smoothstep(0.16, 0.0, abs(q.y) / wd) * 0.45);     // 羽の軸
    a *= mix(0.65, 1.0, tip);
    col = vec4(c * a, a);
  }
  float al = v_dat.z * v_fade;
  // 水中の粒はガラスからの距離で霞む
  if (v_wp.y < 0.0) {
    float tz = clamp(-v_wp.z / max(u_cam.z - v_wp.z, 0.001), 0.0, 1.0);
    float d = length(v_wp - u_cam) * tz;
    al *= exp(-d * 0.22);
    col.rgb *= vec3(0.7, 0.95, 1.0);
  }
  gl_FragColor = col * al;
}
`;

  // ---- 画面空間: 水面の線（ガラスに接するメニスカス）、水中の光のすじ、ガラスの映り込み
  S.screenVS = `
attribute vec2 a_pos;
varying vec2 v_ndc;
void main() { v_ndc = a_pos; gl_Position = vec4(a_pos, 0.0, 1.0); }
`;
  S.overlayFS = `
precision highp float;
uniform float u_time;
uniform float u_horizon;     // ndc y of the waterline
uniform vec2 u_res;
uniform vec4 u_rip[6];       // x(ndc), amp(px), age(s), width
uniform float u_slosh;
varying vec2 v_ndc;
float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
void main() {
  float asp = u_res.x / u_res.y;
  float x = v_ndc.x * asp;
  float px = 2.0 / u_res.y;                 // 1px in ndc
  float sc = u_res.y / 1024.0;              // 解像度に依らない太さ
  float t = u_time;
  // 水面のゆれ（px）
  float wv = sin(x * 9.0 + t * 1.3) * 1.3 + sin(x * 21.0 - t * 2.1) * 0.7 + sin(x * 47.0 + t * 3.3) * 0.35;
  wv *= 1.0 + u_slosh * 1.5;
  for (int i = 0; i < 6; i++) {
    vec4 r = u_rip[i];
    float dx = (v_ndc.x - r.x) * asp;
    float env = exp(-dx * dx / (r.w * r.w + 0.0001)) * r.y * exp(-r.z * 1.4);
    wv += env * sin(abs(dx) * 34.0 - r.z * 11.0);
  }
  float d = (v_ndc.y - u_horizon) / px / sc - wv;   // 水面より上なら正（px, 1024基準）
  vec3 col = vec3(0.0);
  float a = 0.0;
  // 水面の厚み: ガラス越しに見る水の縁は暗い青緑の帯
  float band = smoothstep(-15.0, -2.0, d) * (1.0 - smoothstep(-1.0, 0.6, d));
  col += vec3(0.03, 0.20, 0.27) * band * 0.55;
  a += band * 0.55;
  // すぐ下に水面裏の明るい反射
  float under = smoothstep(-30.0, -10.0, d) * (1.0 - smoothstep(-10.0, -3.0, d));
  col += vec3(0.25, 0.55, 0.62) * under * 0.20;
  a += under * 0.10;
  // メニスカスの明るい線
  float line = smoothstep(-1.8, -0.2, d) * (1.0 - smoothstep(0.6, 2.2, d));
  float glit = 0.65 + 0.35 * sin(x * 60.0 + t * 4.0 + sin(x * 13.0 - t) * 3.0);
  col += vec3(0.86, 0.96, 1.0) * line * glit * 0.9;
  a += line * 0.85;
  // 水中に差しこむ光のすじ
  if (d < 0.0) {
    float depth = -d / 430.0;
    float sx = x * 5.0 + depth * 1.6;
    float ray = pow(0.5 + 0.5 * sin(sx * 2.3 + sin(sx * 0.7 + t * 0.21) * 2.5 + t * 0.13), 5.0);
    ray += 0.6 * pow(0.5 + 0.5 * sin(sx * 5.1 - t * 0.17 + sin(sx * 1.3 - t * 0.3) * 2.0), 7.0);
    float fade = exp(-depth * 3.2) * smoothstep(0.0, 0.05, depth);
    col += vec3(0.30, 0.62, 0.70) * ray * fade * 0.085;
  }
  // ガラス: ふちの減光とうっすらした映り込み
  vec2 q = v_ndc;
  float vig = smoothstep(0.75, 1.5, length(q * vec2(0.92, 1.0)));
  a = a + (1.0 - a) * vig * 0.34;
  float st = smoothstep(0.12, 0.0, abs(q.x * 0.55 - q.y * 0.4 - 0.52 + 0.02 * sin(q.y * 3.0))) * 0.022;
  st += smoothstep(0.05, 0.0, abs(q.x * 0.55 - q.y * 0.4 - 0.26)) * 0.014;
  col += vec3(0.9, 0.95, 1.0) * st * smoothstep(-0.9, 0.3, q.y);
  gl_FragColor = vec4(col, a);
}
`;
})();
