'use strict';
// ---- GLSL, all hand written for this one scene ----
const SH = (() => {
  // shared light rig: warm low sun through leaves (key), cool sky, rim from behind
  const LIGHT = `
uniform float u_time;
uniform vec3 u_cam;
uniform vec4 u_occ[10];
uniform float u_expo;
const vec3 L_KEY = vec3(0.5507, 0.7209, 0.4205);
const vec3 C_KEY = vec3(3.5, 2.95, 2.2);
const vec3 L_RIM = vec3(-0.6004, 0.4503, -0.6604);
const vec3 C_RIM = vec3(1.5, 1.42, 1.3);
const vec3 C_SKY = vec3(0.46, 0.56, 0.66);
const vec3 C_GND = vec3(0.30, 0.21, 0.11);
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vn(p)*0.55 + vn(p*2.13+7.1)*0.28 + vn(p*4.7+3.3)*0.17; }
// dappled sunlight falling through the canopy, slowly swaying
float gobo(vec3 P){
  vec3 bx = normalize(cross(L_KEY, vec3(0.,0.,1.))); vec3 by = cross(L_KEY, bx);
  vec2 q = vec2(dot(P,bx), dot(P,by))*0.05;
  q += 0.05*vec2(sin(u_time*0.6+q.y*3.), cos(u_time*0.8+q.x*2.6));
  float n = vn(q)*0.6 + vn(q*2.3+7.1)*0.3 + vn(q*5.1+3.3)*0.1;
  return smoothstep(0.34, 0.56, n);
}
// soft shadows of a few spheres (the animal, acorns) along the sun direction
float occl(vec3 P){
  float s = 1.0;
  for (int i=0;i<10;i++){
    float r = u_occ[i].w; if (r <= 0.0) continue;
    vec3 d = u_occ[i].xyz - P; float b = dot(d, L_KEY);
    if (b > 0.0){ float q = sqrt(max(dot(d,d)-b*b, 0.0)); float pen = r*0.25 + b*0.16; s *= 1.0 - 0.9*(1.0 - smoothstep(r-pen, r+pen, q))*clamp(1.2 - b*0.02, 0.3, 1.0); }
  }
  return s;
}
vec3 hemi(vec3 N){ return mix(C_GND, C_SKY, N.y*0.5+0.5); }
vec3 tonemap(vec3 c){ c *= u_expo; c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.,1.), vec3(1./2.2)); }
`;
  const SKIN = `
uniform vec4 u_bones[96];
uniform vec4 u_lag[96];
uniform vec4 u_pouch[14];
uniform int u_pouchN;
vec3 bx(int b, vec3 p){ int i=b*3; vec4 v=vec4(p,1.); return vec3(dot(u_bones[i],v), dot(u_bones[i+1],v), dot(u_bones[i+2],v)); }
vec3 bd(int b, vec3 p){ int i=b*3; return vec3(dot(u_bones[i].xyz,p), dot(u_bones[i+1].xyz,p), dot(u_bones[i+2].xyz,p)); }
vec3 lx(int b, vec3 p){ int i=b*3; vec4 v=vec4(p,1.); return vec3(dot(u_lag[i],v), dot(u_lag[i+1],v), dot(u_lag[i+2],v)); }
// cheek pouches: the skin is pushed out so that it wraps the acorns carried inside.
// each acorn is a sphere; a skin point slides out along its normal to the far side of the sphere.
float pouch(inout vec3 P, inout vec3 N, float pw){
  float tm = 0.0; vec3 nn = N;
  for (int i=0;i<14;i++){
    if (i >= u_pouchN) break;
    vec3 d = u_pouch[i].xyz - P; float R = u_pouch[i].w;
    float b = dot(d, N); float h = R*R - (dot(d,d) - b*b);
    if (h > 0.0 && b < R*1.5){
      float t = (b + sqrt(h)) * smoothstep(0.0, R*R*0.55, h) * (1.0 - smoothstep(R*0.9, R*1.5, b));
      if (t > tm){ tm = t; nn = normalize(P + N*t - u_pouch[i].xyz); }
    }
  }
  tm *= pw;
  P += N*tm;
  N = normalize(mix(N, nn, clamp(tm*2.5, 0., 0.85)));
  return tm;
}
`;
  const furVS = `
layout(location=0) in vec2 a_t;
layout(location=1) in vec3 a_root;
layout(location=2) in vec3 a_norm;
layout(location=3) in vec3 a_flow;
layout(location=4) in vec4 a_bw;
layout(location=5) in vec4 a_par;
layout(location=6) in vec4 a_c0;
layout(location=7) in vec4 a_c1;
uniform mat4 u_vp;
uniform float u_px, u_wScale, u_shade, u_lenScale;
uniform vec3 u_wind;
out vec3 v_col; out vec2 v_sa;
${LIGHT}
${SKIN}
void main(){
  int b0 = int(a_bw.x), b1 = int(a_bw.y); float w = a_bw.z; float fl = a_bw.w;
  bool isWh = fl >= 4.0; bool isTail = fl >= 2.0 && !isWh; float pw = fl - (isWh ? 4.0 : (isTail ? 2.0 : 0.0));
  vec3 P = mix(bx(b1,a_root), bx(b0,a_root), w);
  vec3 Pl = mix(lx(b1,a_root), lx(b0,a_root), w);
  vec3 N = normalize(mix(bd(b1,a_norm), bd(b0,a_norm), w));
  vec3 F = normalize(mix(bd(b1,a_flow), bd(b0,a_flow), w));
  float stretch = 0.0;
  if (pw > 0.003) stretch = pouch(P, N, pw);
  float t = a_t.x, L = a_par.x * u_lenScale * (1.0 + stretch*0.35), lean = a_par.z, rnd = a_par.w;
  vec3 d0 = normalize(N*(1.0-lean*0.55) + F*lean);
  // tip: lies down along the flow, sags a little, moves with the air
  float wph = u_time*2.3 + rnd*6.28 + P.x*0.35 + P.y*0.2;
  vec3 sway = u_wind * (0.6+0.4*sin(wph)) + vec3(sin(wph*1.7), cos(wph*1.3), sin(wph*0.9+1.0))*0.035;
  float flex = isTail ? 1.0 : (isWh ? 0.35 : 0.5*(1.0 - clamp(stretch*1.5, 0., 0.8)));
  vec3 d1 = normalize(N*(1.0-lean)*0.55 + F*(0.35+lean) + vec3(0.,-0.22,0.)*flex + sway*flex*3.0);
  vec3 C = P + L*(d0*(t-0.5*t*t) + d1*(0.5*t*t));
  vec3 lagv = (Pl - P); float ll = length(lagv); if (ll > L*0.9) lagv *= L*0.9/ll;
  C += lagv * t*t * (isTail ? 0.9 : 0.6);
  vec3 T = normalize(mix(d0, d1, t) + lagv*t*0.6/max(L,0.01));
  vec3 Vv = normalize(u_cam - C);
  vec3 S = normalize(cross(T, Vv));
  float wd = a_par.y * u_wScale * (isWh ? (1.0-t*0.92) : (1.0 - pow(t,1.6)*0.93));
  vec4 clip = u_vp * vec4(C, 1.0);
  float px = wd * u_px / clip.w;            // on-screen half width in pixels
  float alpha = 1.0;
  float minpx = 0.6;
  if (px < minpx){ alpha = px/minpx; wd *= minpx/max(px,1e-4); }
  C += S * a_t.y * wd;
  gl_Position = u_vp * vec4(C, 1.0);
  // --- colour along the hair: dark underfur, coloured shaft, (black band), tip ---
  vec3 base = pow(a_c0.rgb, vec3(2.2)), tip = pow(a_c1.rgb, vec3(2.2));
  float under = a_c1.a;
  // stretched cheek skin: the coat thins out and the pale skin tone shows through
  float sk = clamp(stretch*0.9, 0., 1.);
  base = mix(base, vec3(0.88,0.74,0.56), sk*0.6);
  tip = mix(tip, vec3(0.95,0.86,0.72), sk*0.6);
  under = mix(under, 1.6, sk);
  vec3 col = mix(base*under*0.5, base, smoothstep(0.0, 0.42, t));
  col = mix(col, vec3(0.012,0.01,0.009), a_c0.a * smoothstep(0.40,0.56,t) * (1.0-smoothstep(0.80,0.92,t)));
  col = mix(col, tip, smoothstep(0.70, 0.96, t));
  // --- light ---
  float NL = dot(N, L_KEY); float wrap = clamp((NL+0.5)/1.5, 0., 1.); wrap *= wrap;
  float TL = dot(T, L_KEY); float kk = sqrt(max(1.0-TL*TL, 0.0));
  float sun = mix(0.16, 1.0, gobo(C)) * occl(C + N*0.4);
  float ao = mix(0.30, 1.0, smoothstep(0.0, 0.65, t));
  vec3 lit = C_KEY * wrap * mix(0.5, 1.0, kk) * sun;
  vec3 amb = hemi(N) * mix(0.55, 1.0, ao);
  float nv = abs(dot(N, Vv));
  float rim = pow(1.0-nv, 2.2) * clamp(dot(N, L_RIM)*0.6+0.5, 0., 1.) * smoothstep(0.2, 0.9, t);
  vec3 H = normalize(L_KEY + Vv); float TH = dot(T, H);
  float spec = pow(sqrt(max(1.0-TH*TH, 0.0)), 48.0) * wrap * sun * smoothstep(0.25, 0.8, t);
  vec3 c = col*(lit*ao + amb) + C_RIM*rim*(col*1.6+0.03) + C_KEY*spec*0.045*(0.4+col*3.0);
  v_col = c * u_shade;
  v_sa = vec2(a_t.y, alpha * (isWh ? 0.8 : 1.0) * (1.0 - smoothstep(0.86, 1.0, t)*0.7));
}`;
  const furFS = `
in vec3 v_col; in vec2 v_sa;
uniform float u_expo;
out vec4 o;
vec3 tonemap(vec3 c){ c *= u_expo; c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.,1.), vec3(1./2.2)); }
void main(){
  float e = 1.0 - smoothstep(0.55, 1.0, abs(v_sa.x));
  o = vec4(tonemap(v_col * (0.8+0.2*e)), v_sa.y * (0.35+0.65*e));
}`;
  const meshVS = `
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec4 a_bw;
layout(location=3) in vec3 a_aux;
layout(location=4) in vec4 a_col;
uniform mat4 u_vp;
out vec3 v_p, v_n, v_col, v_aux; out float v_mat, v_st;
uniform float u_noseTw;
${SKIN}
void main(){
  int b0 = int(a_bw.x), b1 = int(a_bw.y); float w = a_bw.z;
  vec3 P = mix(bx(b1,a_pos), bx(b0,a_pos), w);
  vec3 N = normalize(mix(bd(b1,a_nrm), bd(b0,a_nrm), w));
  float st = 0.0;
  if (a_bw.w > 0.003) st = pouch(P, N, a_bw.w);
  float mat = a_col.a*255.0;
  if (mat > 1.5 && mat < 2.5) P += N * u_noseTw;          // the nose never quite keeps still
  v_p = P; v_n = N; v_col = a_col.rgb; v_aux = a_aux; v_mat = mat; v_st = st;
  gl_Position = u_vp * vec4(P, 1.0);
}`;
  const meshFS = `
in vec3 v_p, v_n, v_col, v_aux; in float v_mat, v_st;
uniform vec4 u_lid;       // upper lid line, lower lid line (L), same (R)
uniform vec3 u_lidCol;
uniform float u_shade;
out vec4 o;
${LIGHT}
void main(){
  vec3 N = normalize(v_n), V = normalize(u_cam - v_p);
  vec3 alb = pow(v_col, vec3(2.2));
  float NL = dot(N, L_KEY);
  float sun = mix(0.16, 1.0, gobo(v_p)) * occl(v_p + N*0.4);
  vec3 c;
  if (v_mat < 0.5) {            // skin under the coat: dark, matte
    float wrap = clamp((NL+0.5)/1.5, 0., 1.); wrap *= wrap;
    float k = clamp(v_st*1.2, 0., 1.);
    alb = mix(alb, vec3(0.62,0.44,0.34), k*0.6);     // stretched pouch skin shows through, warm and pale
    c = alb * (C_KEY*wrap*sun*mix(0.55, 0.95, k) + hemi(N)*mix(0.5, 0.9, k));
  } else if (v_mat < 1.5) {     // eye: a wet black bead, with lids that slide over it
    vec3 e = normalize(v_aux);
    float side = v_p.x;
    float vy = e.y + 0.16*e.x;
    vec2 lid = u_lid.xy;
    float up = smoothstep(lid.x-0.05, lid.x+0.05, vy), lo = 1.0 - smoothstep(lid.y-0.05, lid.y+0.05, vy);
    float lidm = max(up, lo);
    vec3 R = reflect(-V, N);
    float fres = 0.05 + 0.95*pow(1.0 - max(dot(N,V),0.0), 4.0);
    vec3 env = mix(vec3(0.10,0.07,0.04), vec3(0.9,1.0,1.1), smoothstep(-0.15, 0.55, R.y));
    env *= 0.6 + 0.6*vn(R.xz*3.0 + R.y*2.0);                  // broken canopy reflection
    vec3 H = normalize(L_KEY + V);
    float sp = pow(max(dot(N,H),0.0), 260.0)*14.0 + pow(max(dot(N,H),0.0), 40.0)*0.35;
    vec3 H2 = normalize(normalize(vec3(-0.45,0.6,0.66)) + V);
    sp += pow(max(dot(N,H2),0.0), 120.0)*2.2;
    vec3 eye = vec3(0.012,0.007,0.004) + alb*max(NL,0.0)*0.6 + env*fres*0.9 + vec3(1.0,0.95,0.85)*sp*sun;
    float wrap = clamp((NL+0.5)/1.5, 0., 1.);
    vec3 lidc = pow(u_lidCol, vec3(2.2)) * (C_KEY*wrap*wrap*sun*0.8 + hemi(N)*0.8);
    float edge = max(1.0-abs(vy-lid.x)/0.09, 1.0-abs(vy-lid.y)/0.09);
    lidc *= 1.0 - 0.6*clamp(edge,0.,1.);
    float shutK = 1.0 - smoothstep(-0.1, 0.35, lid.x - lid.y);              // lids met: a soft dark lash line, curved like a sleeping eye
    float slit = 1.0 - smoothstep(0.07, 0.2, abs(vy - (lid.x+lid.y)*0.5 - 0.3*e.x*e.x));
    lidc *= mix(vec3(1.0), vec3(0.4, 0.36, 0.32), shutK) * (1.0 - 0.9*slit*shutK);
    c = mix(eye, lidc, lidm);
  } else if (v_mat < 2.5) {     // nose: moist leather
    vec3 H = normalize(L_KEY + V);
    float wrap = clamp((NL+0.4)/1.4, 0., 1.);
    c = alb*(C_KEY*wrap*sun*0.8 + hemi(N)) + pow(max(dot(N,H),0.0), 50.0)*sun*1.2;
    c *= 1.0 - 0.55*smoothstep(0.55, 0.8, abs(v_aux.z))*(1.0 - smoothstep(-0.5,-0.1,v_aux.y))*step(0.2, v_aux.x);   // nostrils
  } else if (v_mat < 3.5) {     // claws: horn
    vec3 H = normalize(L_KEY + V);
    float wrap = clamp((NL+0.3)/1.3, 0., 1.);
    c = alb*(C_KEY*wrap*sun + hemi(N)) + pow(max(dot(N,H),0.0), 30.0)*sun*0.9;
  } else {                      // bare skin (paws, ears): soft, light bleeds through thin parts
    float wrap = clamp((NL+0.6)/1.6, 0., 1.);
    float back = pow(clamp(dot(-N, L_KEY)*0.5+0.5, 0., 1.), 2.0);
    c = alb*(C_KEY*wrap*sun*0.9 + hemi(N)) + alb*vec3(1.0,0.45,0.3)*back*sun*0.9;
  }
  o = vec4(tonemap(c*u_shade), 1.0);
}`;
  return { LIGHT, SKIN, furVS, furFS, meshVS, meshFS };
})();
