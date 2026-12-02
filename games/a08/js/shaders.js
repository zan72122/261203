// a08 — all GLSL (ES 1.00 so it runs on WebGL1 and WebGL2 alike). Hand-written, no libraries.
(function () {
  'use strict';
  const A8 = window.A8;
  const S = (A8.S = {});

  // ---------- shared chunks ----------
  S.skin = `
#define NB 37
uniform vec4 uBQ[NB];
uniform vec4 uBT[NB];
vec3 qrot(vec4 q, vec3 v){ return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
vec3 skinP(vec3 p, vec3 bw){
  int i0 = int(bw.x + 0.5); int i1 = int(bw.y + 0.5);
  vec3 a = qrot(uBQ[i0], p) + uBT[i0].xyz;
  vec3 b = qrot(uBQ[i1], p) + uBT[i1].xyz;
  return mix(a, b, bw.z);
}
vec3 skinD(vec3 d, vec3 bw){
  int i0 = int(bw.x + 0.5); int i1 = int(bw.y + 0.5);
  return normalize(mix(qrot(uBQ[i0], d), qrot(uBQ[i1], d), bw.z));
}
`;

  S.light = `
uniform vec3 uCam;
uniform vec3 uLampPos; uniform vec3 uLampCol;
uniform vec3 uMoonDir; uniform vec3 uMoonCol;
uniform vec3 uSkyCol; uniform vec3 uGndCol;
uniform float uExpo;
uniform sampler2D uShadow; uniform mat4 uShadowM; uniform float uShadowOn;
vec3 tone(vec3 c){
  c *= uExpo;
  c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);
  return pow(clamp(c,0.0,1.0), vec3(0.4545));
}
vec3 lin(vec3 c){ return c*c*(c*0.305306011 + 0.682171111) + c*0.012522878; }
vec3 hemi(vec3 n){ return mix(uGndCol, uSkyCol, n.y*0.5+0.5); }
float lampAtt(float d){ return 1.0/(1.0 + d*d/(240.0*240.0)); }
float unpackD(vec4 c){ return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
float shadowAt(vec3 wp, float bias){
  if (uShadowOn < 0.5) return 1.0;
  vec4 sp = uShadowM * vec4(wp, 1.0);
  vec3 q = sp.xyz/sp.w*0.5+0.5;
  if (q.x<0.0||q.x>1.0||q.y<0.0||q.y>1.0||q.z>1.0) return 1.0;
  float s = 0.0;
  const float e = 1.0/1024.0;
  for (int i=0;i<4;i++){
    vec2 o = vec2(i==0||i==3 ? -1.0 : 1.0, i<2 ? -1.0 : 1.0)*e*1.3;
    float d = unpackD(texture2D(uShadow, q.xy+o));
    s += smoothstep(0.0, 0.0025, d + bias - q.z);
  }
  return s*0.25;
}
`;

  S.noise = `
float hash1(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash1(i), hash1(i+vec3(1,0,0)), f.x), mix(hash1(i+vec3(0,1,0)), hash1(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash1(i+vec3(0,0,1)), hash1(i+vec3(1,0,1)), f.x), mix(hash1(i+vec3(0,1,1)), hash1(i+vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + vec3(7.1,3.3,5.7); a *= 0.5; } return s; }
`;

  // patagium surface (Coons patch between arm line, leg line, flank line and the free outer edge)
  S.mem = `
uniform vec3 uMem[14];      // per side: S,E,W,H,K,A,Bm(bezier ctl)
uniform vec3 uMemUp[2];     // dorsal direction of the sheet
uniform vec4 uMemPar[2];    // slack, billow, flutter, time
vec3 mpoly(vec3 a, vec3 b, vec3 c, float t){ return t<0.5 ? mix(a,b,t*2.0) : mix(b,c,t*2.0-1.0); }
vec3 mbez(vec3 a, vec3 b, vec3 c, float t){ float s=1.0-t; return a*s*s + b*2.0*s*t + c*t*t; }
vec3 memP(float u, float v, float side){
  int o = side > 0.0 ? 0 : 7;
  vec3 Sx=uMem[o], E=uMem[o+1], W=uMem[o+2], H=uMem[o+3], K=uMem[o+4], A=uMem[o+5], Bm=uMem[o+6];
  vec3 f = mpoly(Sx,E,W,u), b = mpoly(H,K,A,u);
  vec3 inn = mbez(Sx,Bm,H,v);
  int si0 = side > 0.0 ? 0 : 1;
  vec3 mid = mix((W+A)*0.5, (Sx+H)*0.5, 0.30 + 0.9*uMemPar[si0].x);
  vec3 outr = mbez(W, mid, A, v);
  vec3 p = mix(f,b,v) + mix(inn,outr,u) - mix(mix(Sx,H,v), mix(W,A,v), u);
  int si = side > 0.0 ? 0 : 1;
  vec4 par = uMemPar[si];
  float bell = sin(3.14159*u)*sin(3.14159*v);
  float edge = u*sin(3.14159*v);
  // taut & lifted by the air when gliding
  p += uMemUp[si]*par.y*bell;
  p += uMemUp[si]*par.z*edge*(sin(v*17.0 - par.w*31.0 + u*5.0)*0.22 + sin(v*9.0 + par.w*23.0)*0.15);
  // slack: drapes under gravity and gathers into soft folds along the flank
  p.y -= par.x*(0.9*pow(bell,0.7) + 0.3*edge);
  p += uMemUp[si]*par.x*u*(0.22*sin(v*25.0 + u*4.0) + 0.16*sin(v*11.0 + 1.7))*sin(3.14159*v);
  return p;
}
`;

  // strand expansion shared by body fur and membrane fur
  S.strand = `
uniform mat4 uVP;
uniform float uTime, uFluff, uWidthK, uPx, uWhisk;
uniform vec3 uVel;
uniform vec4 uTouch[3];
uniform vec3 uTouchDir[3];
varying vec3 vT, vN, vPos, vC0, vC1;
varying vec4 vMisc;
varying float vLen;
void strand(vec3 root, vec3 n, vec3 f, float len, float lift, float width, float seed, float kind, vec2 sv){
  float s = sv.x;
  vec3 dir, bend; float taper;
  vec3 cam = uCam;
  if (kind > 0.5) {
    float tw = sin(uTime*21.0 + seed*40.0)*0.05*uWhisk + sin(uTime*1.3 + seed*9.0)*0.025;
    dir = normalize(n + f*tw + vec3(0.0, tw*0.6, 0.0));
    bend = vec3(0.0,-0.09,0.0) + f*0.10;
    taper = 1.0 - s*0.92;
  } else {
    lift = clamp(lift + uFluff*0.28, 0.02, 0.98);
    vec3 push = vec3(0.0);
    for (int i=0;i<3;i++){
      vec3 d = root - uTouch[i].xyz;
      float k = uTouch[i].w*exp(-dot(d,d)/2.6);
      push += uTouchDir[i]*k;
      lift = mix(lift, lift*0.35, clamp(k,0.0,1.0));
    }
    float wind = sin(uTime*1.9 + root.x*0.7 + root.z*0.9 + seed*2.0)*0.02;
    dir = normalize(mix(f, n, lift) + push*0.9);
    bend = -n*0.20 + vec3(wind, -0.13*(0.5+len*0.5), wind) - uVel*(0.5+0.5*seed) + push*0.4;
    taper = 1.0 - s*s*0.88;
  }
  vec3 p = root + len*(dir*s + bend*s*s);
  vec3 tg = normalize(dir + 2.0*bend*s);
  vec3 toCam = cam - p; float dist = length(toCam);
  vec3 sd = normalize(cross(tg, toCam));
  float w = width*uWidthK;
  float minW = uPx*dist*0.6;
  float wEff = max(w, minW);
  p += sd*sv.y*wEff*taper;
  vT = tg; vN = n; vPos = p; vLen = len;
  vMisc = vec4(s, seed, clamp(w/wEff,0.0,1.0), kind);
  // drop strands rooted well onto the far side of the body
  float facing = dot(n, normalize(cam - root));
  if (facing < -0.3 - 0.22*len && kind < 0.5) gl_Position = vec4(2.0,2.0,2.0,1.0);
  else gl_Position = uVP*vec4(p,1.0);
}
`;

  S.furFragBody = `
varying vec3 vT, vN, vPos, vC0, vC1;
varying vec4 vMisc;
varying float vLen;
void main(){
  vec3 T = normalize(vT), N = normalize(vN), Vd = normalize(uCam - vPos);
  float s = vMisc.x;
  float whisk = step(0.5, vMisc.w);
  vec3 base = lin(mix(vC0, vC1, smoothstep(0.0, 0.55, s)));
  base *= 0.93 + 0.14*vMisc.y;
  float ao = mix(mix(mix(0.8, 0.34, smoothstep(0.15, 0.95, vLen)), 1.0, smoothstep(0.0, 0.75, s)), 1.0, whisk);
  // room-window lamp (warm key)
  vec3 Lv = uLampPos - vPos; float ld = length(Lv); vec3 L = Lv/ld;
  float att = lampAtt(ld);
  float sh = mix(shadowAt(vPos + N*0.25, 0.004), 1.0, whisk*0.7);
  float wrap = clamp((dot(N,L)+0.42)/1.42, 0.0, 1.0);
  float tl = dot(T,L); float kd = sqrt(max(0.0, 1.0-tl*tl));
  float dif = wrap*wrap*mix(1.0, kd, 0.5)*1.15;
  vec3 Hh = normalize(L+Vd); float th = dot(T,Hh);
  float sp = pow(max(0.0, 1.0-th*th), 34.0)*wrap;
  vec3 col = uLampCol*att*sh*(base*dif + (base*0.55+0.05)*sp*0.55)*ao;
  // moon (cool, behind): hair diffuse + strong silhouette back-scatter
  vec3 M = uMoonDir;
  float wm = clamp((dot(N,M)+0.3)/1.3, 0.0, 1.0);
  float tm = dot(T,M); float km = sqrt(max(0.0, 1.0-tm*tm));
  vec3 Hm = normalize(M+Vd); float thm = dot(T,Hm);
  float spm = pow(max(0.0, 1.0-thm*thm), 22.0);
  float nv = clamp(dot(N,Vd), 0.0, 1.0);
  float back = clamp(dot(-M,Vd)*0.5+0.62, 0.0, 1.0);
  float rim = pow(1.0-nv, 2.4)*back*smoothstep(0.25, 0.95, s);
  col += uMoonCol*(base*(wm*km*0.9 + spm*0.5*wm)*ao + (base*0.75+0.10)*rim*1.9);
  col += base*hemi(N)*ao;
  float a = vMisc.z*(1.0 - 0.75*smoothstep(0.72, 1.0, s));
  gl_FragColor = vec4(tone(col), a);
}
`;

  // ---------- programs ----------
  S.furVS = `
attribute vec2 aSV;
attribute vec3 aRoot, aNrm, aFlow;
attribute vec4 aPar, aC0, aC1, aBone;
uniform vec3 uCam;
` + S.skin + S.strand + `
void main(){
  vec3 bw = vec3(aBone.x, aBone.y, aBone.z/255.0);
  vec3 root = skinP(aRoot, bw), n = skinD(aNrm, bw), f = skinD(aFlow, bw);
  vC0 = aC0.rgb; vC1 = aC1.rgb;
  strand(root, n, f, aPar.x, aPar.y, aPar.z, aPar.w, aC0.a*255.0, aSV);
}`;
  S.furFS = S.light + S.furFragBody;

  S.memFurVS = `
attribute vec2 aSV;
attribute vec4 aMF;   // u v side face
attribute vec2 aMG;   // seed len
uniform vec3 uCam;
` + S.mem + S.strand + `
void main(){
  float u = aMF.x, v = aMF.y, side = aMF.z, face = aMF.w;
  vec3 p0 = memP(u,v,side);
  vec3 pu = memP(u+0.02,v,side) - p0, pv = memP(u,v+0.02,side) - p0;
  vec3 dn = normalize(cross(pu,pv))*(-side);
  vec3 n = dn*face;
  vec3 f = normalize(normalize(pv) + normalize(pu)*0.35);
  float edge = smoothstep(0.80, 0.93, u);
  float fringe = smoothstep(0.955, 0.985, u);
  vec3 grey0 = vec3(0.15,0.155,0.185), grey1 = vec3(0.56,0.59,0.65);
  vec3 dk0 = vec3(0.04,0.04,0.045), dk1 = vec3(0.12,0.11,0.115);
  vec3 cr0 = vec3(0.70,0.645,0.57), cr1 = vec3(0.985,0.955,0.885);
  float sh = 0.82 + 0.36*fract(aMG.x*7.31);
  if (face > 0.0) { vC0 = mix(mix(grey0, dk0, edge), cr0, fringe); vC1 = mix(mix(grey1, dk1, edge), cr1, fringe)*sh; }
  else { vC0 = cr0; vC1 = cr1*sh; }
  float len = aMG.y*mix(1.0, 1.25, fringe)*(face > 0.0 ? 1.0 : 0.8);
  // thin toward the limbs' leading edges so it blends into the arm/leg coat
  strand(p0 + n*0.03, n, f, len, 0.30, 0.03, aMG.x, 0.0, aSV);
}`;

  S.skinVS = `
attribute vec3 aPos, aNrm, aCol;
attribute float aMat;
attribute vec3 aBW;
uniform mat4 uVP;
` + S.skin + `
varying vec3 vN, vPos, vCol, vBP;
varying float vMat;
void main(){
  vec3 p = skinP(aPos, aBW);
  vN = skinD(aNrm, aBW); vPos = p; vCol = aCol; vMat = aMat; vBP = aPos;
  gl_Position = uVP*vec4(p,1.0);
}`;
  S.skinFS = S.light + S.noise + `
varying vec3 vN, vPos, vCol, vBP;
varying float vMat;
void main(){
  vec3 N = normalize(vN), Vd = normalize(uCam - vPos);
  vec3 base = lin(vCol);
  vec3 Lv = uLampPos - vPos; float ld = length(Lv); vec3 L = Lv/ld; float att = lampAtt(ld);
  vec3 M = uMoonDir;
  float nl = dot(N,L), nm = dot(N,M);
  float sh = shadowAt(vPos + N*0.15, 0.004);
  vec3 col;
  if (vMat < 0.5) {            // skin under the coat: mostly hidden, keep it dark & matte
    col = base*(uLampCol*att*sh*clamp(nl*0.6+0.4,0.0,1.0) + uMoonCol*clamp(nm,0.0,1.0)*0.5 + hemi(N));
  } else if (vMat < 1.5 || (vMat > 4.5 && vMat < 6.5)) {     // bare pink skin / claw / tooth
    float wr = clamp((nl+0.35)/1.35,0.0,1.0);
    vec3 sss = vec3(0.9,0.25,0.18)*clamp((nl+0.9)/1.9,0.0,1.0)*(1.0-wr)*0.35;
    vec3 Hh = normalize(L+Vd);
    float sp = pow(max(dot(N,Hh),0.0), vMat > 4.5 ? 60.0 : 26.0)*(vMat > 4.5 ? 0.5 : 0.16);
    float fine = 0.9 + 0.2*vnoise(vBP*38.0);
    col = uLampCol*att*sh*(base*fine*(wr + sss) + sp) + uMoonCol*base*clamp(nm*0.7+0.3,0.0,1.0)*0.8 + base*hemi(N);
    col += uMoonCol*pow(1.0-clamp(dot(N,Vd),0.0,1.0),3.0)*0.25*base;
  } else if (vMat < 2.5) {     // wet nose
    float wr = clamp((nl+0.3)/1.3,0.0,1.0);
    vec3 Hh = normalize(L+Vd);
    float sp = pow(max(dot(N,Hh),0.0), 90.0)*1.6 + pow(max(dot(N,Hh),0.0), 12.0)*0.10;
    vec3 hl = vBP - vec3(15.86, 0.66, 0.0);
    float nostril = smoothstep(0.075, 0.04, length(vec2(abs(hl.z)-0.13, hl.y*1.1+0.02)))*step(0.0, hl.x+0.05);
    float pores = 0.88 + 0.24*vnoise(vBP*60.0);
    base = mix(base*pores, vec3(0.05,0.012,0.015), nostril);
    col = uLampCol*att*sh*(base*(wr + vec3(0.5,0.12,0.1)*(1.0-wr)*0.3) + sp*(1.0-nostril)) + uMoonCol*(base*clamp(nm*0.7+0.3,0.0,1.0) + pow(max(dot(N,normalize(M+Vd)),0.0),70.0)) + base*hemi(N);
  } else if (vMat < 3.5) {     // ear: thin, veined, glows when lit from behind
    float wr = clamp((nl+0.25)/1.25,0.0,1.0);
    float veins = smoothstep(0.58, 0.62, fbm(vBP*vec3(7.0,2.5,7.0) + vec3(3.0)))*0.25;
    float fine = 0.9 + 0.2*vnoise(vBP*30.0);
    vec3 b2 = base*fine*(1.0 - veins*0.35);
    vec3 thru = vec3(0.9,0.40,0.32)*(1.0 - veins*0.5)*0.6;
    float tl = clamp(-nl,0.0,1.0), tm = clamp(-nm,0.0,1.0);
    vec3 Hh = normalize(L+Vd);
    float sp = pow(max(dot(N,Hh),0.0), 22.0)*0.10;
    col = uLampCol*att*(b2*wr*sh + thru*tl*0.40 + sp*sh) + uMoonCol*(b2*clamp(nm,0.0,1.0) + thru*tm*0.85) + b2*hemi(N);
  } else {                     // mouth interior / tongue
    float wr = clamp((nl+0.5)/1.5,0.0,1.0);
    vec3 Hh = normalize(L+Vd);
    col = uLampCol*att*(base*wr*0.8 + pow(max(dot(N,Hh),0.0),40.0)*0.25) + base*hemi(N)*0.6;
  }
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  S.memVS = `
attribute vec3 aUVS;
uniform mat4 uVP;
` + S.mem + `
varying vec3 vPos, vDN; varying vec2 vUV;
void main(){
  float u = aUVS.x, v = aUVS.y, side = aUVS.z;
  vec3 p0 = memP(u,v,side);
  vec3 pu = memP(u+0.02,v,side) - p0, pv = memP(u,v+0.02,side) - p0;
  vDN = normalize(cross(pu,pv))*(-side);
  vPos = p0; vUV = vec2(u,v);
  gl_Position = uVP*vec4(p0,1.0);
}`;
  S.memFS = S.light + `
varying vec3 vPos, vDN; varying vec2 vUV;
void main(){
  vec3 Vd = normalize(uCam - vPos);
  vec3 dn = normalize(vDN);
  float top = step(0.0, dot(dn,Vd));
  vec3 N = dn*(top*2.0-1.0);
  float edge = smoothstep(0.80,0.93,vUV.x);
  vec3 base = top > 0.5 ? mix(vec3(0.36,0.37,0.42), vec3(0.09,0.085,0.09), edge) : vec3(0.84,0.80,0.74);
  base = lin(base)*0.7;
  vec3 Lv = uLampPos - vPos; float ld = length(Lv); vec3 L = Lv/ld; float att = lampAtt(ld);
  float nl = dot(N,L), nm = dot(N,uMoonDir);
  vec3 thru = vec3(0.9,0.5,0.4)*0.10;
  vec3 col = uLampCol*att*(base*clamp(nl*0.7+0.3,0.0,1.0) + thru*clamp(-nl,0.0,1.0)) + uMoonCol*(base*clamp(nm*0.7+0.3,0.0,1.0) + thru*clamp(-nm,0.0,1.0)*1.6) + base*hemi(N);
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // glossy all-black eye with real reflections: room window behind the viewer, the moon, the night garden
  S.eyeVS = `
attribute vec3 aPos;
uniform mat4 uVP; uniform vec3 uEyeC; uniform float uEyeR;
varying vec3 vN, vPos;
void main(){ vN = aPos; vPos = uEyeC + aPos*uEyeR; gl_Position = uVP*vec4(vPos,1.0); }`;
  S.eyeFS = S.light + `
varying vec3 vN, vPos;
uniform vec3 uEyeAxis, uEyeUp, uWinDir, uWinX, uWinY;
uniform float uLidShade, uFarGlint;
void main(){
  vec3 N = normalize(vN), Vd = normalize(uCam - vPos);
  vec3 R = reflect(-Vd, N);
  float nv = clamp(dot(N,Vd),0.0,1.0);
  float fres = 0.035 + 0.965*pow(1.0-nv, 5.0);
  // deep brown-black eye, faint warm iris ring when the lamp reaches in
  vec3 Lv = uLampPos - vPos; float ld = length(Lv); vec3 L = Lv/ld; float att = lampAtt(ld);
  float ax = dot(N, uEyeAxis);
  vec3 base = vec3(0.010,0.007,0.006) + vec3(0.03,0.015,0.006)*smoothstep(0.45,0.9,ax)*(1.0-smoothstep(0.93,0.995,ax))*clamp(dot(N,L)*0.6+0.4,0.0,1.0)*att;
  // environment
  float h = R.y;
  vec3 env = mix(vec3(0.018,0.03,0.06), vec3(0.004,0.008,0.02), clamp(h,0.0,1.0));
  env = mix(env, vec3(0.006,0.009,0.008), smoothstep(0.05,-0.25,h));
  // lit window of the room behind us: rectangle with a cross mullion
  float wd = dot(R, uWinDir);
  vec2 wp = vec2(dot(R,uWinX), dot(R,uWinY))/max(wd,0.001);
  float win = step(0.0,wd)*smoothstep(0.40,0.36,abs(wp.x))*smoothstep(0.60,0.56,abs(wp.y));
  win *= smoothstep(0.012,0.03,abs(wp.x))*smoothstep(0.012,0.03,abs(wp.y+0.04));
  env += uLampCol*att*win*1.35;
  env += uLampCol*att*step(0.0,wd)*exp(-dot(wp,wp)*2.2)*0.05;
  // the moon as a tiny hard disc + bloom
  float md = max(dot(R,uMoonDir),0.0);
  env += uMoonCol*(smoothstep(0.9990,0.9996,md)*22.0 + pow(md,180.0)*0.5);
  vec3 col = base + env*fres*1.0 + env*0.55*smoothstep(0.2,1.0,nv)*0.35;
  // lids & brow shade the top of the eyeball
  float lid = smoothstep(0.15,0.95,dot(N,uEyeUp));
  col *= 1.0 - lid*uLidShade;
  // far away the specular glint would vanish; keep a tiny real moon/window glint alive
  col += (uMoonCol*0.9 + uLampCol*att*0.6)*uFarGlint*pow(max(dot(N, normalize(Vd + vec3(0.0,0.5,0.0))),0.0), 20.0);
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // depth-only (shadow map) versions, depth packed into RGBA8
  S.depthFS = `
vec4 packD(float d){ vec4 e = fract(d*vec4(1.0,255.0,65025.0,16581375.0)); e -= e.yzww*vec4(1.0/255.0,1.0/255.0,1.0/255.0,0.0); return e; }
void main(){ gl_FragColor = packD(gl_FragCoord.z); }`;
  S.skinDepthVS = `
attribute vec3 aPos; attribute vec3 aBW; uniform mat4 uVP;
` + S.skin + `
void main(){ gl_Position = uVP*vec4(skinP(aPos,aBW),1.0); }`;
  S.memDepthVS = `
attribute vec3 aUVS; uniform mat4 uVP;
` + S.mem + `
void main(){ gl_Position = uVP*vec4(memP(aUVS.x,aUVS.y,aUVS.z),1.0); }`;
})();
