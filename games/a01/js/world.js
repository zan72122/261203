'use strict';
// ---- the park: blurred playground backdrop, an old oak trunk with a hollow, leaf-litter ground ----
const World = (() => {
  const { add, sub, scl, mad, dot, cross, norm, len, mix, clamp, sstep, TAU, D2R } = M;
  let gl, pBg, pTrunk, pGround, pCav, pProp, pLeaf;
  let vaoBg, vaoTrunk, nTrunk, vaoGround, vaoCav, nCav, vaoFloor, nFloor;
  const TX = -20, TZ = -21, R0 = 20;
  const HOLE = { th: 22 * D2R, y: 34, ax: 6.0, ay: 6.6, depth: 6.2, floorY: 27.8 };
  // trunk surface: flare and root lobes near the ground
  const trunkR = (y, th) => R0 + 5.0 * Math.exp(-Math.max(y, 0) / 6.0) + 2.8 * Math.exp(-Math.max(y, 0) / 3.4) * (0.5 + 0.5 * Math.cos(5.0 * th + 0.8));
  const trunkP = (th, y, off) => { const r = trunkR(y, th) + (off || 0); return [TX + r * Math.sin(th), y, TZ + r * Math.cos(th)]; };
  const trunkN = (th, y) => {
    const e = 0.02, p = trunkP(th, y), a = sub(trunkP(th + e, y), p), b = sub(trunkP(th, y + e), p);
    return norm(cross(a, b));
  };
  const holeN = [Math.sin(HOLE.th), 0, Math.cos(HOLE.th)], holeT = [Math.cos(HOLE.th), 0, -Math.sin(HOLE.th)];
  const holeC = [TX + R0 * holeN[0], HOLE.y, TZ + R0 * holeN[2]];              // centre of the opening
  const cavC = mad(holeC, holeN, -HOLE.depth);                                 // centre of the cavity
  const CAV_R = [7.8, 8.0, 6.8];

  const COMMON_U = `
uniform mat4 u_vp;
`;
  const HOLEFN = `
const vec3 HOLE_C = vec3(${holeC.map(v => v.toFixed(4)).join(',')});
const vec3 HOLE_N = vec3(${holeN.map(v => v.toFixed(4)).join(',')});
const vec3 HOLE_T = vec3(${holeT.map(v => v.toFixed(4)).join(',')});
// sunlight that falls into the hollow through its opening
float holeLight(vec3 P){
  float dn = dot(L_KEY, HOLE_N);
  float t = dot(HOLE_C - P, HOLE_N)/dn;
  vec3 Q = P + L_KEY*t - HOLE_C;
  vec2 e = vec2(dot(Q,HOLE_T)/${HOLE.ax.toFixed(2)}, Q.y/${HOLE.ay.toFixed(2)});
  return (1.0 - smoothstep(0.75, 1.1, length(e))) * step(0.0, t);
}
`;
  const bgVS = `
layout(location=0) in vec2 a_p; out vec2 v_n;
void main(){ v_n = a_p; gl_Position = vec4(a_p, 0.9999, 1.0); }`;
  const bgFS = `
in vec2 v_n; out vec4 o;
uniform vec3 u_cr, u_cu, u_cf, u_bgc; uniform vec2 u_tan;
${SH.LIGHT}
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h); }
float soft(float d, float w, float b){ return 1.0 - smoothstep(w-b, w+b, d); }
vec3 bokeh(vec2 p, float s, float seed, float gate){
  vec2 g = p/s; vec2 id = floor(g); vec3 acc = vec3(0.);
  vec2 st = step(0.5, g - id) - 1.0;                       // only the four nearest cells can reach this pixel
  for (int j=0;j<=1;j++) for (int i=0;i<=1;i++){
    vec2 c = id + st + vec2(float(i), float(j));
    float h = h21(c+seed), h2 = h21(c*1.3+seed+4.7), h3 = h21(c*2.1+seed+8.3), h4 = h21(c*0.7+seed+1.9);
    if (h3 > gate) continue;
    vec2 ctr = c + 0.5 + (vec2(h,h2)-0.5)*0.6;
    float r = 0.30 + 0.2*h4, d = length(g-ctr);
    float disc = (1.0 - smoothstep(r-0.05, r, d)) * (0.72 + 0.28*smoothstep(r-0.16, r-0.03, d));
    float fl = 0.62 + 0.38*sin(u_time*(0.7+1.6*h) + h2*40.0);
    vec3 col = mix(mix(vec3(1.0,0.92,0.60), vec3(0.72,0.84,0.30), smoothstep(0.3,0.7,h)), vec3(1.0,0.66,0.24), smoothstep(0.75,0.95,h2));
    acc += col*disc*fl*(0.35+0.65*h4);
  }
  return acc;
}
void main(){
  vec3 d = normalize(u_cf + u_cr*v_n.x*u_tan.x + u_cu*v_n.y*u_tan.y);
  float az = atan(d.x, -d.z), el = asin(d.y);
  vec2 p = vec2(az, el);
  float up = smoothstep(-0.02, 0.05, el);
  vec3 lawn = mix(vec3(0.34,0.36,0.13), vec3(0.50,0.40,0.14), vn(p*vec2(14.,40.)));
  vec3 deep = mix(vec3(0.07,0.11,0.05), vec3(0.20,0.27,0.09), vn(p*9.0+2.0)*0.7+vn(p*21.0)*0.3);
  vec3 c = mix(lawn*0.75, deep, up);
  float n1 = fbm(p*8.0+11.0), n2 = fbm(p*5.5+3.0);
  c = mix(c, vec3(0.62,0.50,0.10), smoothstep(0.45,0.75,n1)*up*0.75);       // yellow leaves
  c = mix(c, vec3(0.62,0.26,0.07), smoothstep(0.55,0.8,n2)*up*0.6);         // orange leaves
  c = mix(c, vec3(0.9,0.95,0.85)*1.5, smoothstep(0.62,0.9,fbm(p*4.0+20.0))*smoothstep(0.08,0.3,el)); // sky showing through
  // far tree trunks
  float tr = 0.0;
  tr = max(tr, soft(abs(az-0.33+0.02*el), 0.035, 0.012));
  tr = max(tr, soft(abs(az+0.04-0.05*el), 0.014, 0.008)*0.8);
  tr = max(tr, soft(abs(az-0.12+0.03*el), 0.009, 0.006)*0.65);
  c = mix(c, vec3(0.07,0.055,0.04), tr*smoothstep(-0.03,0.0,el)*0.85);
  // --- playground, far away and out of focus: a slide and a swing ---
  float b = 0.0085;
  vec2 q = p - vec2(0.205, 0.0);
  float ladder = max(soft(seg(q, vec2(0.045,-0.012), vec2(0.035,0.062)), 0.0035, b), soft(seg(q, vec2(0.062,-0.012), vec2(0.052,0.062)), 0.0035, b));
  float chute = soft(seg(q, vec2(0.038,0.058), vec2(-0.055,-0.010)), 0.0075, b);
  float deck = soft(seg(q, vec2(0.032,0.064), vec2(0.06,0.064)), 0.006, b);
  c = mix(c, vec3(0.80,0.60,0.10), ladder*0.8);
  c = mix(c, vec3(0.16,0.32,0.60), deck*0.8);
  c = mix(c, vec3(0.70,0.12,0.09), chute*0.85);
  q = p - vec2(0.045, 0.0);
  float fr = 0.0;
  fr = max(fr, soft(seg(q, vec2(-0.05,0.082), vec2(0.05,0.082)), 0.0035, b));
  fr = max(fr, soft(seg(q, vec2(-0.05,0.082), vec2(-0.064,-0.012)), 0.0035, b));
  fr = max(fr, soft(seg(q, vec2(-0.05,0.082), vec2(-0.036,-0.012)), 0.0035, b));
  fr = max(fr, soft(seg(q, vec2(0.05,0.082), vec2(0.064,-0.012)), 0.0035, b));
  fr = max(fr, soft(seg(q, vec2(0.05,0.082), vec2(0.036,-0.012)), 0.0035, b));
  c = mix(c, vec3(0.14,0.30,0.58), fr*0.8);
  float sw = sin(u_time*0.9)*0.006;
  float ch = max(soft(seg(q, vec2(-0.022,0.082), vec2(-0.022+sw,0.016)), 0.0012, b*0.6), soft(seg(q, vec2(0.02,0.082), vec2(0.02-sw*0.6,0.016)), 0.0012, b*0.6));
  c = mix(c, vec3(0.5,0.5,0.52), ch*0.5);
  float seat = max(soft(seg(q, vec2(-0.03+sw,0.015), vec2(-0.014+sw,0.015)), 0.003, b*0.7), soft(seg(q, vec2(0.012-sw*0.6,0.015), vec2(0.028-sw*0.6,0.015)), 0.003, b*0.7));
  c = mix(c, vec3(0.75,0.22,0.10), seat*0.8);
  // bokeh: sun glinting through moving leaves
  vec3 bk = bokeh(p, 0.05, 1.0, 0.34)*0.34 + bokeh(p+vec2(0.31,0.17), 0.031, 7.0, 0.36)*0.24 + bokeh(p+vec2(0.11,0.53), 0.082, 13.0, 0.32)*0.18;
  c += bk * smoothstep(0.02, 0.16, el) * vec3(0.9,0.85,0.6);
  vec3 col = tonemap(c*0.95);
  col = mix(u_bgc, col, smoothstep(-0.012, 0.03, el));
  o = vec4(col, 1.0);
}`;
  const trunkVS = `
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec2 a_ty;
${COMMON_U}
out vec3 v_p, v_n; out vec2 v_ty;
void main(){ v_p=a_pos; v_n=a_nrm; v_ty=a_ty; gl_Position = u_vp*vec4(a_pos,1.0); }`;
  const trunkFS = `
in vec3 v_p, v_n; in vec2 v_ty; out vec4 o;
${SH.LIGHT}
float bark(vec2 w){
  // old oak bark: flat plates split by narrow, deep furrows that run up the trunk
  float u1 = w.x + vn(w*vec2(0.07,0.04))*6.0 + vn(w*vec2(0.5,0.1))*0.55;
  u1 += 0.85*sin(u1*0.37 + 1.3);                                             // uneven spacing
  float col = floor(u1/3.14159);
  float f1 = abs(sin(u1));
  float gap = smoothstep(0.25, 0.6, vn(vec2(col*7.3, w.y*0.09)));             // furrows open and close along their length
  float fw = mix(0.18, 0.5, h21(vec2(col, 3.0)));
  float plate = mix(smoothstep(0.0, fw, f1), 1.0, gap*0.55);
  float plate2 = smoothstep(0.0, 0.4, abs(sin(w.x*2.1 + vn(w*vec2(0.5,0.08)+4.0)*5.0)));
  float cross = smoothstep(0.0, 0.2, abs(2.0*vn(vec2(col*3.7 + w.x*0.15, w.y*0.23 + u1*0.3))-1.0));
  float grain = vn(w*vec2(5.0, 0.9))*0.55 + vn(w*vec2(17.0, 3.5))*0.45;
  return plate*(0.44 + 0.28*plate2 + 0.07*cross) + grain*0.2;
}
void main(){
  float th = v_ty.x, y = v_ty.y;
  vec2 s = vec2(th*${R0.toFixed(1)}, y);
  // the hollow: an old knot hole with a rolled lip
  vec2 hq = vec2((th-${HOLE.th.toFixed(4)})*${R0.toFixed(1)}/${HOLE.ax.toFixed(2)}, (y-${HOLE.y.toFixed(2)})/${HOLE.ay.toFixed(2)});
  float ha = atan(hq.y, hq.x);
  float hd = length(hq) * (1.0 + 0.07*sin(ha*3.0+1.0) + 0.04*sin(ha*7.0));
  if (hd < 1.0) discard;
  float lip = 1.0 - smoothstep(1.0, 1.75, hd);
  float h0 = bark(s);
  vec3 N = normalize(v_n);
  vec3 T = normalize(cross(vec3(0.,1.,0.), N)), Bt = vec3(0.,1.,0.);
  // relief from screen-space slopes of the height: one evaluation of the bark instead of three
  vec3 dpx = dFdx(v_p), dpy = dFdy(v_p);
  float hdx = dFdx(h0), hdy = dFdy(h0);
  vec3 r1 = cross(dpy, N), r2 = cross(N, dpx);
  float det = dot(dpx, r1);
  vec3 grad = (hdx*r1 + hdy*r2) * sign(det);
  h0 = mix(h0, 0.75 + 0.2*h0, lip);
  vec2 lipDir = normalize(hq + 1e-4);
  vec3 Np = normalize(abs(det)*N - grad*(1.0-lip)*0.62 - abs(det)*(T*lipDir.x + Bt*lipDir.y)*(0.9 - 2.2*smoothstep(1.0,1.75,hd))*lip*0.8);
  float moss = smoothstep(0.62, 0.86, vn(s*0.13+3.0)*0.75 + vn(s*0.5)*0.25 + 0.3*exp(-y/9.0) - 0.15*N.x) * smoothstep(0.3, 0.7, h0);
  float lich = smoothstep(0.74, 0.9, vn(s*0.45+17.0));
  vec3 alb = mix(vec3(0.085,0.062,0.045), vec3(0.38,0.32,0.26), smoothstep(0.06, 0.85, h0));
  alb *= 0.72 + 0.5*vn(s*vec2(0.9,0.3)) + 0.12*(vn(s*vec2(9.0,2.0))-0.5);
  alb = mix(alb, vec3(0.17,0.22,0.07), moss*0.75);
  alb = mix(alb, vec3(0.50,0.52,0.44), lich*0.3*(1.0-moss));
  alb = mix(alb, vec3(0.40,0.27,0.16), lip*0.6);                  // exposed wood on the lip
  alb = pow(alb, vec3(2.2))*1.15;
  float ao = mix(0.38, 1.0, smoothstep(0.05, 0.55, h0)) * (1.0 - 0.5*exp(-max(y,0.)/3.0));
  ao *= 1.0 - 0.5*(1.0 - smoothstep(1.0, 1.12, hd));
  float NL = max(dot(Np, L_KEY), 0.0);
  float sun = mix(0.14, 1.0, gobo(v_p)) * occl(v_p);
  vec3 c = alb*(C_KEY*NL*sun*ao + hemi(Np)*ao*0.9);
  float rim = pow(1.0 - max(dot(N, normalize(u_cam - v_p)), 0.0), 3.0);
  c += alb*C_RIM*rim*0.25;
  o = vec4(tonemap(c), 1.0);
}`;
  const cavFS = `
in vec3 v_p, v_n; in vec2 v_ty; out vec4 o;
${SH.LIGHT}
${HOLEFN}
void main(){
  vec3 N = normalize(v_n);
  vec2 s = v_p.xy*0.9 + v_p.z*0.7;
  float g = fbm(s*vec2(0.5,1.6)); float g2 = fbm(s*2.2+5.0);
  vec3 alb = v_ty.x > 0.5 ? mix(vec3(0.38,0.27,0.14), vec3(0.58,0.44,0.24), g2) : mix(vec3(0.20,0.13,0.075), vec3(0.42,0.29,0.17), g);
  alb = pow(alb, vec3(2.2))*1.6;
  float hl = holeLight(v_p) * occl(v_p + N*0.3);
  float depth = clamp(dot(HOLE_C - v_p, HOLE_N)/12.0, 0., 1.);
  vec3 amb = (C_SKY*0.7 + C_KEY*0.22) * mix(1.0, 0.3, depth);
  vec3 c = alb*(C_KEY*max(dot(N,L_KEY),0.15)*hl*0.9 + amb);
  o = vec4(tonemap(c), 1.0);
}`;
  const groundVS = `
layout(location=0) in vec3 a_pos;
${COMMON_U}
out vec3 v_p;
void main(){ v_p=a_pos; gl_Position = u_vp*vec4(a_pos,1.0); }`;
  const groundFS = `
in vec3 v_p; out vec4 o;
uniform vec3 u_bgc;
${SH.LIGHT}
vec3 leafPal(float h){
  vec3 c = mix(vec3(0.80,0.58,0.10), vec3(0.76,0.36,0.08), smoothstep(0.2,0.45,h));
  c = mix(c, vec3(0.50,0.20,0.08), smoothstep(0.45,0.65,h));
  c = mix(c, vec3(0.36,0.24,0.13), smoothstep(0.65,0.82,h));
  c = mix(c, vec3(0.62,0.50,0.30), smoothstep(0.86,0.96,h));
  return c;
}
// one layer of fallen leaves: every grid cell holds one leaf with its own turn, size and colour
vec4 leaves(vec2 p, float sc, float seed, out float tilt){
  vec2 g = p/sc; vec2 id = floor(g); vec2 f = fract(g)-0.5;
  float h = h21(id+seed), h2 = h21(id*1.7+seed+3.1), h3 = h21(id*2.3+seed+9.7), h4 = h21(id*0.61+seed+5.3);
  float a = h3*6.2831; vec2 cs = vec2(cos(a), sin(a));
  vec2 q = f - (vec2(h,h2)-0.5)*0.22; q = vec2(q.x*cs.x - q.y*cs.y, q.x*cs.y + q.y*cs.x) / (0.33+0.1*h2);
  float w = 0.46*(1.0-q.x*q.x)*(1.0+0.3*q.x);
  w *= 1.0 + 0.07*sin(q.x*26.0);                                   // serrated edge
  float d = abs(q.y) - w;
  float m = (1.0 - smoothstep(-0.03, 0.03, d)) * step(abs(q.x), 1.0);
  vec3 c = leafPal(h4);
  c *= 0.75 + 0.5*h;
  c = mix(c, c*0.55, 1.0 - smoothstep(0.0, 0.035, abs(q.y)));        // midrib
  float vv = abs(fract((q.x - abs(q.y)*0.9)*4.0)-0.5);
  c = mix(c, c*0.75, (1.0 - smoothstep(0.0, 0.08, vv))*0.6);         // side veins
  c *= 0.7 + 0.3*smoothstep(-0.2, -0.02, d);                          // darker rim
  c = mix(c, vec3(0.25,0.17,0.10), smoothstep(0.6,0.9,vn(q*5.0+h*30.0))*0.5); // blotches
  tilt = (q.y/max(w,0.05))*(h-0.5)*2.0;
  return vec4(c, m);
}
void main(){
  vec2 p = v_p.xz;
  float blur = smoothstep(16.0, 60.0, abs(v_p.z - 6.0));
  float soilN = vn(p*0.7)*0.65 + vn(p*2.3)*0.35;
  vec3 soil = mix(vec3(0.13,0.09,0.06), vec3(0.26,0.19,0.12), soilN);
  float t1, t2, t3;
  vec4 l1 = leaves(p + vec2(3.7,1.1), 9.5, 1.0, t1);
  vec4 l2 = leaves(p + vec2(0.3,4.9), 7.0, 5.0, t2);
  vec4 l3 = leaves(p*mat2(0.8,0.6,-0.6,0.8) + vec2(9.1,2.2), 8.2, 9.0, t3);
  vec3 alb = soil; float tilt = 0.0;
  alb = mix(alb, l1.rgb*0.55, l1.a); tilt = mix(tilt, t1, l1.a);
  alb = mix(alb*(1.0-0.35*l2.a), l2.rgb*0.7, l2.a); tilt = mix(tilt, t2, l2.a);
  alb = mix(alb*(1.0-0.3*l3.a), l3.rgb*0.85, l3.a); tilt = mix(tilt, t3, l3.a);
  // moss / short grass patches
  float gr = smoothstep(0.55, 0.75, vn(p*0.09+4.0)*0.7 + vn(p*0.31)*0.3);
  vec3 grass = mix(vec3(0.16,0.26,0.06), vec3(0.34,0.42,0.12), vn(p*vec2(3.0,0.7)));
  alb = mix(alb, grass, gr*0.7*(1.0 - 0.6*max(l2.a,l3.a)));
  // out of the focal plane everything melts into soft colour
  vec3 soft = mix(vec3(0.30,0.20,0.09), vec3(0.50,0.36,0.13), vn(p*0.045)*0.7 + vn(p*0.13)*0.3);
  soft = mix(soft, vec3(0.25,0.28,0.10), smoothstep(0.4,0.7,vn(p*0.026+7.0)));
  alb = mix(alb, soft, blur); tilt *= 1.0-blur;
  alb = pow(alb, vec3(2.2))*1.1;
  vec3 N = normalize(vec3(tilt*0.5, 1.0, tilt*0.3));
  float sun = mix(0.14, 1.0, mix(gobo(v_p), 0.55, blur*0.8)) * occl(v_p);
  // the tree stands on it: darker near the trunk
  float tb = length(p - vec2(${TX.toFixed(1)}, ${TZ.toFixed(1)}));
  float ao = 0.45 + 0.55*smoothstep(${(R0 + 4).toFixed(1)}, ${(R0 + 16).toFixed(1)}, tb);
  vec3 c = alb*(C_KEY*max(dot(N,L_KEY),0.0)*sun*ao + hemi(N)*ao);
  float far = smoothstep(90.0, 380.0, -v_p.z + 0.0);
  vec3 col = tonemap(c);
  col = mix(col, u_bgc, far);
  o = vec4(col, 1.0);
}`;
  // generic prop shader: acorns, seeds, shells
  const propVS = `
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in vec3 a_uvm;
${COMMON_U}
uniform mat4 u_m;
out vec3 v_p, v_n, v_l, v_uvm;
void main(){ vec4 w = u_m*vec4(a_pos,1.0); v_p=w.xyz; v_n=mat3(u_m)*a_nrm; v_l=a_pos; v_uvm=a_uvm; gl_Position = u_vp*w; }`;
  const propFS = `
in vec3 v_p, v_n, v_l, v_uvm; out vec4 o;
uniform float u_shade, u_inHole, u_seed, u_hud;
${SH.LIGHT}
${HOLEFN}
void main(){
  vec3 N = normalize(v_n), V = normalize(u_cam - v_p);
  float m = v_uvm.z; vec3 alb; float gloss = 0.0, sp = 40.0;
  float ang = atan(v_l.z, v_l.y);
  if (m < 0.5) {          // nut: polished chestnut brown with fine streaks
    float st = vn(vec2(ang*7.0 + u_seed*9.0, v_uvm.x*2.0));
    alb = mix(vec3(0.34,0.17,0.06), vec3(0.50,0.28,0.10), st);
    alb = mix(alb, vec3(0.62,0.42,0.18), smoothstep(0.72, 0.98, v_uvm.x)*0.8);   // pale base
    alb = mix(alb, vec3(0.25,0.12,0.05), 1.0 - smoothstep(0.0, 0.12, v_uvm.x));    // dark tip
    alb *= 0.85 + 0.3*vn(vec2(ang*2.0, v_uvm.x*5.0)+u_seed);
    gloss = 0.55; sp = 70.0;
  } else if (m < 1.5) {   // cap: rough overlapping scales
    vec2 sc = vec2(ang*4.5, v_uvm.x*9.0); sc.x += floor(sc.y)*0.5;
    vec2 f = fract(sc)-0.5; float bump = 1.0 - smoothstep(0.2, 0.52, length(f));
    alb = mix(vec3(0.30,0.23,0.15), vec3(0.47,0.39,0.28), bump);
    N = normalize(N + (normalize(cross(N, vec3(0.3,1.,0.2)))*f.x + vec3(0.,1.,0.)*f.y)*0.8*(1.0-bump));
    gloss = 0.05;
  } else if (m < 2.5) {   // sunflower seed: black and cream stripes
    float st = smoothstep(0.25, 0.4, abs(fract(v_uvm.y*3.5+0.25)-0.5));
    alb = mix(vec3(0.82,0.78,0.68), vec3(0.06,0.055,0.05), st);
    gloss = 0.25; sp = 30.0;
  } else if (m < 3.5) {   // seed kernel / shell inside: pale
    alb = vec3(0.86,0.78,0.60); gloss = 0.1;
  } else {                // turned wooden bowl
    float ring = vn(vec2(length(v_l.yz)*7.0 + vn(v_l.yz*2.0)*2.0, 0.5));
    alb = mix(vec3(0.50,0.32,0.16), vec3(0.72,0.52,0.30), ring);
    gloss = 0.18; sp = 24.0;
  }
  alb = pow(alb, vec3(2.2));
  float NL = dot(N, L_KEY); float wrap = clamp((NL+0.25)/1.25, 0., 1.);
  float sun = mix(0.14, 1.0, gobo(v_p)) * occl(v_p + N*0.25);
  vec3 amb = hemi(N);
  if (u_hud > 0.5) sun = 1.0;
  if (u_inHole > 0.5) { sun = holeLight(v_p)*0.9; amb = (amb*0.6 + C_KEY*0.16) * mix(1.0, 0.45, clamp(dot(HOLE_C - v_p, HOLE_N)/12.0, 0., 1.)); }
  vec3 H = normalize(L_KEY + V);
  float fres = 0.04 + 0.96*pow(1.0-max(dot(N,V),0.0), 5.0);
  vec3 R = reflect(-V, N);
  vec3 env = mix(C_GND*1.2, vec3(1.3,1.4,1.5), smoothstep(-0.1,0.6,R.y));
  vec3 c = alb*(C_KEY*wrap*sun + amb) + gloss*(C_KEY*pow(max(dot(N,H),0.0), sp)*sun*0.9 + env*fres*0.6*(u_inHole>0.5?0.3:1.0));
  o = vec4(tonemap(c*u_shade), 1.0);
}`;
  // falling / lying leaves as small bent cards
  const leafVS = `
layout(location=0) in vec2 a_uv;
${COMMON_U}
uniform mat4 u_m; uniform float u_curl;
out vec2 v_uv; out vec3 v_p, v_n;
void main(){
  vec2 q = a_uv*2.0-1.0;
  float z = u_curl*q.y*q.y + u_curl*0.5*q.x*q.x;
  vec4 w = u_m*vec4(q.x, z, q.y*0.6, 1.0);
  v_uv = q; v_p = w.xyz; v_n = normalize(mat3(u_m)*vec3(-u_curl*q.x, 1.0, -2.0*u_curl*q.y/0.6));
  gl_Position = u_vp*w;
}`;
  const leafFS = `
in vec2 v_uv; in vec3 v_p, v_n; out vec4 o;
uniform float u_hue;
${SH.LIGHT}
void main(){
  vec2 q = v_uv;
  float w = 0.9*(1.0-q.x*q.x)*(1.0+0.3*q.x); w *= 1.0 + 0.07*sin(q.x*26.0);
  float d = abs(q.y) - w;
  float a = (1.0 - smoothstep(-0.04, 0.04, d)) * step(abs(q.x), 1.0);
  if (a < 0.05) discard;
  vec3 c = mix(vec3(0.82,0.60,0.10), vec3(0.78,0.36,0.08), smoothstep(0.2,0.5,u_hue));
  c = mix(c, vec3(0.52,0.22,0.08), smoothstep(0.5,0.75,u_hue));
  c = mix(c, vec3(0.45,0.50,0.14), smoothstep(0.85,0.95,u_hue));
  c = mix(c, c*0.55, 1.0 - smoothstep(0.0, 0.05, abs(q.y)));
  float vv = abs(fract((q.x - abs(q.y)*0.5)*4.0)-0.5);
  c = mix(c, c*0.75, (1.0 - smoothstep(0.0, 0.08, vv))*0.6);
  c = pow(c, vec3(2.2))*1.2;
  vec3 N = normalize(v_n); vec3 V = normalize(u_cam - v_p); if (dot(N,V) < 0.0) N = -N;
  float NL = dot(N, L_KEY);
  float sun = mix(0.14, 1.0, gobo(v_p));
  vec3 col = c*(C_KEY*(max(NL,0.0) + max(-NL,0.0)*0.6)*sun + hemi(N));   // thin: light passes through
  o = vec4(tonemap(col), a);
}`;

  // ----- meshes -----
  let acornMesh, capMesh, seedMesh, bowlMesh, leafQuad;
  function lathe(profile, nSeg, matId, flatY) { // profile: [[x(axis), r]], axis = X
    const v = [], idx = [];
    const n = profile.length;
    for (let i = 0; i < n; i++) {
      const [x, r] = profile[i];
      const a = profile[Math.max(i - 1, 0)], b = profile[Math.min(i + 1, n - 1)];
      const dx = b[0] - a[0], dr = b[1] - a[1], l = Math.hypot(dx, dr) || 1;
      for (let j = 0; j <= nSeg; j++) {
        const ph = j / nSeg * TAU, cy = Math.cos(ph), sz = Math.sin(ph);
        const fy = flatY || 1;
        v.push(x, r * cy * fy, r * sz, -dr / l, dx / l * cy, dx / l * sz, i / (n - 1), j / nSeg, matId);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < nSeg; j++) {
      const a = i * (nSeg + 1) + j, b = a + 1, c = a + nSeg + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    return { v, idx };
  }
  function mkMesh(parts) {
    const v = [], idx = []; let base = 0;
    for (const p of parts) { v.push(...p.v); idx.push(...p.idx.map(i => i + base)); base += p.v.length / 9; }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    G.attribs(G.buf(new Float32Array(v)), 36, [{ loc: 0, size: 3, off: 0 }, { loc: 1, size: 3, off: 12 }, { loc: 2, size: 3, off: 24 }]);
    G.ibuf(new Uint16Array(idx)); gl.bindVertexArray(null);
    return { vao, n: idx.length };
  }

  function init() {
    gl = G.gl;
    pBg = G.prog(bgVS, bgFS); pTrunk = G.prog(trunkVS, trunkFS); pCav = G.prog(trunkVS, cavFS);
    pGround = G.prog(groundVS, groundFS); pProp = G.prog(propVS, propFS); pLeaf = G.prog(leafVS, leafFS);
    vaoBg = gl.createVertexArray(); gl.bindVertexArray(vaoBg);
    G.attribs(G.buf(new Float32Array([-1, -1, 3, -1, -1, 3])), 8, [{ loc: 0, size: 2, off: 0 }]);
    // trunk
    {
      const NT = 72, NY = 56, v = [], idx = [];
      const ys = []; for (let i = 0; i <= NY; i++) { const t = i / NY; ys.push(-1.5 + 100 * t * t * 0.55 + 100 * t * 0.45); }
      for (let i = 0; i <= NY; i++) for (let j = 0; j <= NT; j++) {
        const th = (-118 + 236 * j / NT) * D2R, y = ys[i], p = trunkP(th, y), n = trunkN(th, y);
        v.push(p[0], p[1], p[2], n[0], n[1], n[2], th, y);
      }
      for (let i = 0; i < NY; i++) for (let j = 0; j < NT; j++) { const a = i * (NT + 1) + j, b = a + 1, c = a + NT + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
      vaoTrunk = gl.createVertexArray(); gl.bindVertexArray(vaoTrunk);
      G.attribs(G.buf(new Float32Array(v)), 32, [{ loc: 0, size: 3, off: 0 }, { loc: 1, size: 3, off: 12 }, { loc: 2, size: 2, off: 24 }]);
      G.ibuf(new Uint16Array(idx)); nTrunk = idx.length;
    }
    // cavity (inside-out ellipsoid) + floor
    {
      const v = [], idx = [], NA = 20, NB = 28;
      for (let i = 0; i <= NA; i++) for (let j = 0; j <= NB; j++) {
        const th = i / NA * Math.PI, ph = j / NB * TAU;
        const e = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
        const p = add(cavC, add(scl(holeT, e[0] * CAV_R[0]), add([0, e[1] * CAV_R[1], 0], scl(holeN, e[2] * CAV_R[2]))));
        const n = norm(add(scl(holeT, -e[0] / CAV_R[0]), add([0, -e[1] / CAV_R[1], 0], scl(holeN, -e[2] / CAV_R[2]))));
        v.push(p[0], p[1], p[2], n[0], n[1], n[2], 0, 0);
      }
      for (let i = 0; i < NA; i++) for (let j = 0; j < NB; j++) { const a = i * (NB + 1) + j, b = a + 1, c = a + NB + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
      vaoCav = gl.createVertexArray(); gl.bindVertexArray(vaoCav);
      G.attribs(G.buf(new Float32Array(v)), 32, [{ loc: 0, size: 3, off: 0 }, { loc: 1, size: 3, off: 12 }, { loc: 2, size: 2, off: 24 }]);
      G.ibuf(new Uint16Array(idx)); nCav = idx.length;
      const fv = [], fi = [], c0 = [cavC[0], HOLE.floorY, cavC[2]];
      fv.push(c0[0], c0[1], c0[2], 0, 1, 0, 1, 0);
      for (let j = 0; j <= 32; j++) { const a = j / 32 * TAU; fv.push(c0[0] + Math.cos(a) * 6.1, c0[1], c0[2] + Math.sin(a) * 6.1, 0, 1, 0, 1, 0); if (j < 32) fi.push(0, j + 2, j + 1); }
      vaoFloor = gl.createVertexArray(); gl.bindVertexArray(vaoFloor);
      G.attribs(G.buf(new Float32Array(fv)), 32, [{ loc: 0, size: 3, off: 0 }, { loc: 1, size: 3, off: 12 }, { loc: 2, size: 2, off: 24 }]);
      G.ibuf(new Uint16Array(fi)); nFloor = fi.length;
    }
    // ground
    vaoGround = gl.createVertexArray(); gl.bindVertexArray(vaoGround);
    G.attribs(G.buf(new Float32Array([-400, 0, -700, -400, 0, 190, 400, 0, -700, 400, 0, -700, -400, 0, 190, 400, 0, 190])), 12, [{ loc: 0, size: 3, off: 0 }]);
    // acorn: nut (axis X, tip at x=-0.95, base at +0.75), cap, stem
    const nutP = [[-0.98, 0.0], [-0.95, 0.04], [-0.88, 0.07], [-0.80, 0.20], [-0.62, 0.40], [-0.35, 0.52], [0.0, 0.57], [0.35, 0.56], [0.6, 0.48], [0.76, 0.34], [0.8, 0.0]];
    acornMesh = mkMesh([lathe(nutP, 16, 0)]);
    const capP = [[0.22, 0.60], [0.3, 0.635], [0.5, 0.61], [0.7, 0.48], [0.84, 0.3], [0.9, 0.1], [0.92, 0.0]];
    const stemP = [[0.88, 0.07], [1.08, 0.06], [1.1, 0.0]];
    capMesh = mkMesh([lathe(capP, 16, 1), lathe(stemP, 6, 1)]);
    const seedP = [[-0.6, 0.0], [-0.5, 0.1], [-0.25, 0.26], [0.1, 0.32], [0.4, 0.24], [0.6, 0.0]];
    seedMesh = mkMesh([lathe(seedP, 10, 2, 0.5)]);
    kernelMesh = mkMesh([lathe(seedP, 10, 3, 0.5)]);
    bowlMesh = mkMesh([lathe([[0.0, 0.0], [0.0, 0.9], [0.1, 1.22], [0.36, 1.58], [0.6, 1.72], [0.66, 1.66], [0.52, 1.5], [0.24, 1.1], [0.15, 0.6], [0.14, 0.0]], 28, 4)]);
    leafQuad = gl.createVertexArray(); gl.bindVertexArray(leafQuad);
    { const v = [], N = 6; for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) { const x0 = i / N, x1 = (i + 1) / N, y0 = j / 2, y1 = (j + 1) / 2; v.push(x0, y0, x1, y0, x0, y1, x1, y0, x1, y1, x0, y1); } G.attribs(G.buf(new Float32Array(v)), 8, [{ loc: 0, size: 2, off: 0 }]); leafQuad.n = v.length / 2; }
    gl.bindVertexArray(null);
  }
  const setCommon = (p, env) => {
    gl.useProgram(p.p); const u = p.u;
    if (u.u_vp) gl.uniformMatrix4fv(u.u_vp, false, env.vp);
    if (u.u_cam) gl.uniform3fv(u.u_cam, env.cam);
    if (u.u_time) gl.uniform1f(u.u_time, env.time);
    if (u.u_occ) gl.uniform4fv(u.u_occ, env.occ);
    if (u.u_expo) gl.uniform1f(u.u_expo, env.expo);
    return u;
  };
  function drawBackground(env) {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    const u = setCommon(pBg, env);
    gl.uniform3fv(u.u_cr, env.cr); gl.uniform3fv(u.u_cu, env.cu); gl.uniform3fv(u.u_cf, env.cf); gl.uniform2fv(u.u_tan, env.tan); gl.uniform3fv(u.u_bgc, env.bgc);
    gl.bindVertexArray(vaoBg); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS); gl.depthMask(true);
  }
  function drawScene(env) {
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    let u = setCommon(pGround, env); gl.uniform3fv(u.u_bgc, env.bgc || [0.4, 0.38, 0.2]);
    gl.bindVertexArray(vaoGround); gl.drawArrays(gl.TRIANGLES, 0, 6);
    setCommon(pCav, env);
    gl.bindVertexArray(vaoCav); gl.drawElements(gl.TRIANGLES, nCav, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(vaoFloor); gl.drawElements(gl.TRIANGLES, nFloor, gl.UNSIGNED_SHORT, 0);
    setCommon(pTrunk, env);
    gl.bindVertexArray(vaoTrunk); gl.drawElements(gl.TRIANGLES, nTrunk, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
  // kind: 0 acorn with cap, 1 acorn without cap, 2 cap only, 3 sunflower seed
  let propU = null, kernelMesh;
  function beginProps(env, hud) { propU = setCommon(pProp, env); gl.uniform1f(propU.u_hud, hud ? 1 : 0); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
  function drawProp(kind, m, o) {
    const u = propU;
    gl.uniformMatrix4fv(u.u_m, false, m); gl.uniform1f(u.u_shade, o && o.shade != null ? o.shade : 1); gl.uniform1f(u.u_inHole, o && o.inHole ? 1 : 0); gl.uniform1f(u.u_seed, o && o.seed || 0);
    if (kind === 0 || kind === 1) { gl.bindVertexArray(acornMesh.vao); gl.drawElements(gl.TRIANGLES, acornMesh.n, gl.UNSIGNED_SHORT, 0); }
    if (kind === 0 || kind === 2) { gl.bindVertexArray(capMesh.vao); gl.drawElements(gl.TRIANGLES, capMesh.n, gl.UNSIGNED_SHORT, 0); }
    if (kind === 3 || kind === 5) { gl.bindVertexArray(seedMesh.vao); gl.drawElements(gl.TRIANGLES, seedMesh.n, gl.UNSIGNED_SHORT, 0); }
    if (kind === 4) { gl.bindVertexArray(kernelMesh.vao); gl.drawElements(gl.TRIANGLES, kernelMesh.n, gl.UNSIGNED_SHORT, 0); }
    if (kind === 6) { gl.bindVertexArray(bowlMesh.vao); gl.drawElements(gl.TRIANGLES, bowlMesh.n, gl.UNSIGNED_SHORT, 0); }
  }
  let leafU = null;
  function beginLeaves(env) { leafU = setCommon(pLeaf, env); gl.disable(gl.CULL_FACE); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.bindVertexArray(leafQuad); }
  function drawLeaf(m, hue, curl) { gl.uniformMatrix4fv(leafU.u_m, false, m); gl.uniform1f(leafU.u_hue, hue); gl.uniform1f(leafU.u_curl, curl); gl.drawArrays(gl.TRIANGLES, 0, leafQuad.n); }
  function endLeaves() { gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.bindVertexArray(null); }
  return { init, drawBackground, drawScene, beginProps, drawProp, beginLeaves, drawLeaf, endLeaves, trunkR, trunkP, trunkN, TX, TZ, R0, HOLE, holeC, holeN, holeT, cavC };
})();
