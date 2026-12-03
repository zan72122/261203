// a08 — the night garden seen from a first-floor balcony: sky, moon, far gum trees, the near branch,
// hanging leaves, gum blossoms, the balcony rail and the little plate. All procedural, raw WebGL.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, M, clamp, sat, lerp, smooth, rng, noise3, catmull } = A8;
  const S = A8.S;

  // ---------------- world layout (cm) ----------------
  const W = (A8.W = {
    camPos: [0, 8, 78],
    groundY: -420,
    moonDir: V.norm([Math.sin(0.237) * Math.cos(0.125), Math.sin(0.125), -Math.cos(0.237) * Math.cos(0.125)]),
    craneY: 34,   // the viewer rises a little to follow the glider out over the garden
    lampPos: [-70, 85, 150],
    farTree: { x: 230, z: -880 },
    rail: { y: -4.6, z0: 8.5, z1: 22 },
    dish: { c: [-8.5, -4.6, 15], r: 6.2 },
    trunkX: -70,
  });
  W.branch = function (x) {
    const y = 0.09 * x + 0.0004 * x * x, z = -0.03 * x - 0.0005 * x * x;
    const r = lerp(4.4, 2.0, sat((x + 70) / 150)) + 0.14 * Math.sin(x * 0.31) + 0.1 * Math.sin(x * 0.83 + 1);
    return { p: [x, y, z], r, t: V.norm([1, 0.09 + 0.0008 * x, -0.03 - 0.001 * x]) };
  };
  // the whole limb flexes from the trunk; amp is in cm at the perch
  W.swayK = function (x) { return Math.pow(Math.max(x - W.trunkX, 0) / 75, 1.5); };

  // ---------------- small mesh helpers ----------------
  // tube through points [{p,r}] → interleaved pos3 nrm3 axis3 (9 floats)
  function tube(out, idx, pts, segs, sub) {
    const n = pts.length, rings = [];
    const g = (i) => pts[clamp(i, 0, n - 1)];
    for (let i = 0; i < n - 1; i++) {
      const steps = i === n - 2 ? sub + 1 : sub;
      for (let s = 0; s < steps; s++) {
        const t = s / sub, P = [g(i - 1), g(i), g(i + 1), g(i + 2)];
        const c = [0, 1, 2].map((k) => catmull(P[0].p[k], P[1].p[k], P[2].p[k], P[3].p[k], t));
        rings.push({ c, r: Math.max(0.02, catmull(P[0].r, P[1].r, P[2].r, P[3].r, t)) });
      }
    }
    const R = rings.length, base = out.length / 9;
    let prevU = null;
    for (let i = 0; i < R; i++) {
      const T = V.norm(V.sub(rings[Math.min(i + 1, R - 1)].c, rings[Math.max(i - 1, 0)].c));
      let U = prevU ? V.tangent(prevU, T) : V.tangent(Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], T);
      prevU = U;
      const B = V.cross(T, U);
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2, nn = V.add(V.mul(U, Math.cos(a)), V.mul(B, Math.sin(a)));
        const p = V.mad(rings[i].c, nn, rings[i].r);
        out.push(p[0], p[1], p[2], nn[0], nn[1], nn[2], T[0], T[1], T[2]);
      }
    }
    for (let i = 0; i < R - 1; i++)
      for (let j = 0; j < segs; j++) {
        const a = base + i * segs + j, b = base + (i + 1) * segs + j, c = base + (i + 1) * segs + ((j + 1) % segs), d = base + i * segs + ((j + 1) % segs);
        idx.push(a, c, b, a, d, c);
      }
  }
  // lathe (surface of revolution about +Y at centre c): profile [[r,y],...] → prop verts pos3 nrm3 col3 mat1
  function lathe(out, idx, c, prof, segs, col, mat) {
    const base = out.length / 10, n = prof.length;
    for (let i = 0; i < n; i++) {
      const a = prof[Math.max(i - 1, 0)], b = prof[Math.min(i + 1, n - 1)];
      let nr = b[1] - a[1], ny = -(b[0] - a[0]);
      const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l;
      for (let j = 0; j < segs; j++) {
        const an = (j / segs) * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an);
        const cc = typeof col === 'function' ? col(i, prof[i]) : col;
        out.push(c[0] + prof[i][0] * cs, c[1] + prof[i][1], c[2] + prof[i][0] * sn, nr * cs, ny, nr * sn, cc[0], cc[1], cc[2], mat);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < segs; j++) {
        const a = base + i * segs + j, b = base + (i + 1) * segs + j, c2 = base + (i + 1) * segs + ((j + 1) % segs), d = base + i * segs + ((j + 1) % segs);
        idx.push(a, b, c2, a, c2, d);
      }
  }
  function box(out, idx, mn, mx, col, mat) {
    const f = [
      [[0, 1, 0], [mn[0], mx[1], mx[2]], [mx[0], mx[1], mx[2]], [mx[0], mx[1], mn[2]], [mn[0], mx[1], mn[2]]],
      [[0, 0, 1], [mn[0], mn[1], mx[2]], [mx[0], mn[1], mx[2]], [mx[0], mx[1], mx[2]], [mn[0], mx[1], mx[2]]],
      [[0, -1, 0], [mn[0], mn[1], mn[2]], [mx[0], mn[1], mn[2]], [mx[0], mn[1], mx[2]], [mn[0], mn[1], mx[2]]],
      [[0, 0, -1], [mx[0], mn[1], mn[2]], [mn[0], mn[1], mn[2]], [mn[0], mx[1], mn[2]], [mx[0], mx[1], mn[2]]],
    ];
    for (const q of f) {
      const b = out.length / 10;
      for (let k = 1; k <= 4; k++) out.push(q[k][0], q[k][1], q[k][2], q[0][0], q[0][1], q[0][2], col[0], col[1], col[2], mat);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }

  // ---------------- shaders ----------------
  const backVS = `
attribute vec2 aPos; uniform mat4 uInvVP; uniform vec3 uCamB; varying vec3 vDir;
void main(){ vec4 w = uInvVP*vec4(aPos,1.0,1.0); vDir = w.xyz/w.w - uCamB; gl_Position = vec4(aPos,0.99995,1.0); }`;
  const backFS = S.light + S.noise + `
varying vec3 vDir; uniform float uTime, uGroundY, uCloud, uStar; uniform vec3 uCamB;
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(vec3(0.022,0.035,0.070), vec3(0.004,0.008,0.024), pow(h, 0.45));
  float md = dot(d, uMoonDir);
  float ang = sqrt(max(0.0, 2.0-2.0*md));
  // stars (hidden near the moon's glare)
  vec3 sp = d*150.0; vec3 cell = floor(sp); float hs = hash1(cell);
  vec3 sf = fract(sp)-0.5 - (vec3(hash1(cell+3.1),hash1(cell+7.7),hash1(cell+1.3))-0.5)*0.6;
  float star = step(0.955, hs)*smoothstep(0.16,0.0,length(sf))*(0.55+0.45*sin(uTime*(1.5+hs*40.0)+hs*90.0));
  col += vec3(0.75,0.82,1.0)*star*(0.4+2.2*fract(hs*57.0))*smoothstep(0.05,0.3,ang)*smoothstep(0.02,0.12,d.y)*uStar;
  // moon glow
  col += vec3(0.30,0.38,0.52)*(exp(-ang*9.0)*0.22 + exp(-ang*40.0)*0.5);
  // thin drifting cloud, silver-lined near the moon
  vec2 cp = d.xz/(d.y+0.3)*1.3 + vec2(uTime*0.004, uTime*0.0013);
  float cl = smoothstep(0.50,0.82,fbm(vec3(cp, uTime*0.003)))*smoothstep(0.02,0.2,d.y)*uCloud;
  vec3 cc = vec3(0.045,0.058,0.09) + vec3(0.55,0.62,0.8)*exp(-ang*5.0)*0.55;
  col = mix(col, cc, cl*0.8);
  // the moon
  const float mr = 0.0185;
  vec3 mx = normalize(cross(vec3(0.0,1.0,0.0), uMoonDir)); vec3 my = cross(uMoonDir, mx);
  vec2 q = vec2(dot(d,mx), dot(d,my))/mr;
  float disc = smoothstep(1.0, 0.94, length(q))*step(0.0, md);
  float maria = smoothstep(0.42,0.62,fbm(vec3(q*1.6+vec2(2.0,5.0), 3.0)));
  // seen through the long lens it is exposed for its own surface (the seas show); out of focus it simply glows
  float mk = mix(5.5, 0.95, smoothstep(0.35,1.0,uStar));
  vec3 moon = vec3(1.0,0.97,0.9)*mk*(1.0 - 0.55*maria)*(0.75+0.25*sqrt(max(0.0,1.0-dot(q,q))));
  col = mix(col, moon, disc*(1.0-cl*0.55));
  // far tree line on the horizon
  float yaw = atan(d.x, -d.z);
  float tl = 0.028 + 0.035*fbm(vec3(yaw*7.0, 1.0, 2.0)) + 0.012*vnoise(vec3(yaw*70.0,3.0,1.0));
  float sil = smoothstep(tl+0.004, tl-0.002, d.y);
  col = mix(col, vec3(0.0045,0.0075,0.0095)*(0.8+0.6*vnoise(vec3(yaw*40.0,d.y*90.0,4.0))), sil);
  if (d.y < -0.0005) {
    float t = (uGroundY - uCamB.y)/d.y; vec3 hp = uCamB + d*t;
    float far = smoothstep(4000.0, 1500.0, t);
    float gr = 0.55 + 0.9*fbm(vec3(hp.xz*0.012, 1.0)) ;
    vec3 lawn = vec3(0.010,0.019,0.013)*gr;
    // moon sheen on dewy grass (we look toward the moon)
    vec3 rf = reflect(d, vec3(0.0,1.0,0.0));
    lawn += vec3(0.10,0.13,0.17)*pow(max(dot(rf,uMoonDir),0.0), 14.0)*(0.5+vnoise(vec3(hp.xz*0.4,2.0)));
    // long tree shadows reaching toward us
    float sh = 0.0;
    vec2 sd = normalize(vec2(-uMoonDir.x, -uMoonDir.z));
    for (int i=0;i<3;i++){
      vec2 tp = i==0 ? vec2(230.0,-880.0) : (i==1 ? vec2(-520.0,-1500.0) : vec2(760.0,-1350.0));
      vec2 r = hp.xz - tp; float al = dot(r, sd); float pe = abs(r.x*sd.y - r.y*sd.x);
      sh = max(sh, smoothstep(0.0,60.0,al)*smoothstep(1700.0,300.0,al)*smoothstep(40.0+al*0.22, 10.0+al*0.08, pe + 30.0*vnoise(vec3(hp.xz*0.02,5.0))));
    }
    lawn *= 1.0 - sh*0.75;
    // warm spill from the neighbour's window
    vec2 wv = hp.xz - vec2(-490.0,-2250.0);
    lawn += vec3(0.20,0.11,0.04)*exp(-dot(wv,wv)/(260.0*260.0))*0.35*gr;
    col = mix(col, lawn, far*step(hp.z, 40.0)*step(-2040.0, hp.z));
    // garden fence (backlit pickets)
    if (d.z < 0.0) {
      float tf = (-2040.0 - uCamB.z)/d.z; vec3 fp = uCamB + d*tf;
      float py = fp.y - uGroundY;
      float picket = step(0.12, fract(fp.x/16.0));
      float top = 150.0 + 7.0*(1.0-abs(fract(fp.x/16.0)-0.56)*2.3);
      float inF = step(0.0, py)*step(py, top)*picket;
      vec3 fc = vec3(0.012,0.014,0.017)*(0.7+0.5*vnoise(vec3(fp.x*0.3,py*0.05,1.0))) + vec3(0.10,0.13,0.18)*smoothstep(top-5.0, top, py)*0.8;
      col = mix(col, fc, inF);
      // neighbour's house with one lit window (and the faint blue of a television upstairs)
      float th = (-2550.0 - uCamB.z)/d.z; vec3 hq = uCamB + d*th;
      float hx = hq.x + 650.0, hy = hq.y - uGroundY;
      float roof = 640.0 + 170.0*(1.0 - abs(hx)/360.0);
      float inH = step(abs(hx), 330.0)*step(hy, roof)*step(160.0, hy)*(1.0-inF);
      vec3 wall = vec3(0.012,0.013,0.016)*(0.8+0.3*vnoise(vec3(hq.xy*0.02,2.0)));
      wall += vec3(0.07,0.09,0.13)*smoothstep(roof-10.0, roof, hy)*step(0.0,abs(hx))*0.7;
      vec2 w1 = vec2(hx-160.0, hy-430.0);
      float win1 = step(abs(w1.x), 62.0)*step(abs(w1.y), 50.0);
      float mull = step(2.5, abs(w1.x))*step(2.5, abs(w1.y-8.0));
      vec3 glow = vec3(1.0,0.60,0.25)*(2.4 + 0.5*sin(w1.y*0.05))*(0.72+0.28*smoothstep(-62.0,62.0,w1.x));
      wall = mix(wall, glow*mull + vec3(0.25,0.13,0.05)*(1.0-mull), win1);
      vec2 w2 = vec2(hx+170.0, hy-440.0);
      float win2 = step(abs(w2.x), 40.0)*step(abs(w2.y), 34.0);
      float tv = 0.5 + 0.5*sin(uTime*2.3)*sin(uTime*5.1+1.0);
      wall = mix(wall, vec3(0.10,0.16,0.30)*(0.6+0.8*tv), win2);
      col = mix(col, wall, inH);
    }
  }
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // bark tube (near limb & far trees)
  const barkVS = `
attribute vec3 aPos, aNrm, aAxis;
uniform mat4 uVP; uniform float uSway, uTrunkX, uSwayOn;
varying vec3 vOP, vN, vT, vPos;
void main(){
  vec3 p = aPos;
  p.y += uSwayOn*uSway*pow(max(p.x - uTrunkX, 0.0)/75.0, 1.5);
  vOP = aPos; vN = aNrm; vT = aAxis; vPos = p;
  gl_Position = uVP*vec4(p,1.0);
}`;
  const barkFS = S.light + S.noise + `
varying vec3 vOP, vN, vT, vPos;
uniform float uBarkS, uNear, uAmbK;
float barkH(vec3 q){ return fbm(q); }
void main(){
  vec3 N = normalize(vN), T = normalize(vT), Vd = normalize(uCam - vPos);
  // anisotropic domain: features run along the limb
  vec3 q = (vOP - T*dot(vOP,T)*0.80)*uBarkS;
  float n1 = barkH(q*0.42 + 3.0);
  float n2 = barkH(q*1.05 + 11.0);
  float n3 = vnoise(q*4.0);
  // smooth gum bark: cream ground, shed patches in pink-grey and olive, thin dark seams
  vec3 cA = vec3(0.64,0.60,0.54), cB = vec3(0.55,0.48,0.44), cC = vec3(0.47,0.47,0.41), cD = vec3(0.30,0.26,0.23);
  float pA = smoothstep(0.46,0.50,n1), pB = smoothstep(0.50,0.53,n2);
  vec3 base = mix(cA, cB, pA);
  base = mix(base, cC, pB*0.8);
  float seam = (1.0-smoothstep(0.0,0.018,abs(n1-0.48))) + (1.0-smoothstep(0.0,0.014,abs(n2-0.515)))*0.7;
  base = mix(base, cD, clamp(seam,0.0,1.0)*0.5);
  base *= 0.86 + 0.28*n3;
  // fine fibres and rain streaks run along the wood, whichever way it grows (close-up detail only)
  float al = dot(vOP,T); vec3 pp = vOP - T*al; float fibK = step(0.45, uNear);
  float fib = vnoise(T*(al*0.5) + pp*13.0*uBarkS);
  base *= 1.0 + (0.24*fib - 0.12)*fibK;
  float speck = smoothstep(0.78,0.86,vnoise(q*9.0));
  base = mix(base, cD, speck*0.45);
  float streak = smoothstep(0.62,0.7, vnoise((T*(al*0.05) + pp*2.2*uBarkS)*1.3));
  base *= 1.0 - streak*0.22*fibK;
  // tiny height steps where bark has peeled
  float e = 0.35/uBarkS;
  vec3 B = normalize(cross(N,T));
  float h0 = pA*0.6 + pB*0.4 + n3*0.15;
  vec3 qa = q + B*e*uBarkS, qb = q + T*e*uBarkS*0.3;
  float ha = smoothstep(0.46,0.50,barkH(qa*0.42+3.0))*0.6 + smoothstep(0.50,0.53,barkH(qa*1.05+11.0))*0.4 + vnoise(qa*4.0)*0.15;
  float hb = smoothstep(0.46,0.50,barkH(qb*0.42+3.0))*0.6 + smoothstep(0.50,0.53,barkH(qb*1.05+11.0))*0.4 + vnoise(qb*4.0)*0.15;
  N = normalize(N - (B*(ha-h0) + T*(hb-h0))*0.9*uNear);
  base = lin(base);
  vec3 Lv = uLampPos - vPos; float ld = length(Lv); vec3 L = Lv/ld; float att = lampAtt(ld);
  float sh = shadowAt(vPos + N*0.3, 0.005);
  float nl = clamp(dot(N,L),0.0,1.0);
  float nm = clamp(dot(N,uMoonDir),0.0,1.0);
  vec3 Hh = normalize(L+Vd);
  float sp = pow(max(dot(N,Hh),0.0), 18.0)*0.08;
  float rim = pow(1.0-clamp(dot(N,Vd),0.0,1.0), 3.0)*clamp(dot(-uMoonDir,Vd)*0.5+0.6,0.0,1.0);
  vec3 col = uLampCol*att*sh*(base*nl + sp) + uMoonCol*(base*nm + (base*0.5+0.02)*rim*0.6) + base*hemi(N)*uAmbK;
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // single gum leaves (near): instanced, falcate, waxy, back-lit by the moon
  const leafVS = `
attribute vec2 aLT;                 // t along (0..1), side (-1..1)
attribute vec3 aBase; attribute vec4 aQuat; attribute vec4 aLP;   // len, phase, curve, onBranch
uniform mat4 uVP; uniform float uTime, uSway, uTrunkX, uGust;
varying vec3 vN, vPos; varying vec3 vLT;
vec3 qrot(vec4 q, vec3 v){ return v + 2.0*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
vec3 leafP(float t, float sd){
  float w = 0.088*pow(max(sin(3.14159*pow(t,0.62)),0.0), 0.85)*(1.0-0.25*t);
  float x = t, z = sd*w + aLP.z*t*t*0.35, y = -abs(sd)*w*0.22 + 0.06*sin(t*3.1)*aLP.z;
  return vec3(x,y,z)*aLP.x;
}
void main(){
  float t = aLT.x, sd = aLT.y;
  vec3 p = leafP(t,sd);
  float tn = clamp(t, 0.08, 0.95);
  vec3 pn = leafP(tn,sd);
  vec3 dx = leafP(tn+0.02,sd)-pn, dz = leafP(tn,sd+0.05)-pn;
  vec3 n = normalize(cross(dz,dx));
  // pendulum sway about the stalk, a little twist flutter toward the tip
  float ph = aLP.y;
  float a1 = (sin(uTime*1.1+ph)*0.07 + sin(uTime*2.3+ph*1.7)*0.035)*(1.0+uGust*3.0);
  float a2 = sin(uTime*1.7+ph*2.3)*0.10*(1.0+uGust*3.0);
  float c1 = cos(a1*t*1.6+a1), s1 = sin(a1*t*1.6+a1);
  p = vec3(p.x*c1 - p.z*s1, p.y, p.x*s1 + p.z*c1); n = vec3(n.x*c1 - n.z*s1, n.y, n.x*s1 + n.z*c1);
  float c2 = cos(a2*t), s2 = sin(a2*t);
  p = vec3(p.x, p.y*c2 - p.z*s2, p.y*s2 + p.z*c2); n = vec3(n.x, n.y*c2 - n.z*s2, n.y*s2 + n.z*c2);
  vec3 wp = aBase + qrot(aQuat, p);
  wp.y += aLP.w*uSway*pow(max(aBase.x - uTrunkX, 0.0)/75.0, 1.5);
  vN = qrot(aQuat, n); vPos = wp; vLT = vec3(t, sd, ph);
  gl_Position = uVP*vec4(wp,1.0);
}`;
  const leafFS = S.light + S.noise + `
varying vec3 vN, vPos; varying vec3 vLT;
void main(){
  vec3 Vd = normalize(uCam - vPos);
  vec3 N = normalize(vN); if (dot(N,Vd) < 0.0) N = -N;
  float t = vLT.x, sd = vLT.y;
  float mid = 1.0-smoothstep(0.0,0.07,abs(sd));
  float vein = (1.0-smoothstep(0.0,0.25,abs(fract((t*9.0 - abs(sd)*2.2))-0.5)))*0.12*(1.0-mid);
  float tint = hash1(vec3(vLT.z*13.0,1.0,2.0));
  vec3 base = mix(vec3(0.16,0.24,0.21), vec3(0.21,0.27,0.20), tint);
  base = mix(base, vec3(0.34,0.37,0.26), mid*0.7 + vein);
  base = mix(base, vec3(0.38,0.24,0.18), smoothstep(0.86,1.0,abs(sd))*0.5);   // reddish margin
  base *= 0.85 + 0.3*vnoise(vPos*3.0);
  base = lin(base);
  vec3 Lv = uLampPos - vPos; float ld = length(Lv); vec3 L = Lv/ld; float att = lampAtt(ld);
  float nl = dot(N,L), nm = dot(N,uMoonDir);
  vec3 Hh = normalize(L+Vd);
  float sp = pow(max(dot(N,Hh),0.0), 30.0)*0.16 + pow(max(dot(N,Hh),0.0), 6.0)*0.03;   // waxy bloom
  vec3 Hm = normalize(uMoonDir+Vd);
  float spm = pow(max(dot(N,Hm),0.0), 24.0)*0.5;
  vec3 thru = vec3(0.34,0.46,0.16);
  vec3 col = uLampCol*att*(base*clamp(nl,0.0,1.0) + thru*base*4.0*clamp(-nl,0.0,1.0)*0.5 + sp)
           + uMoonCol*(base*clamp(nm,0.0,1.0) + thru*clamp(-nm,0.0,1.0)*0.55 + spm) + base*hemi(N);
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // far foliage: billboard sprays cut from a canvas-painted texture
  const cardVS = `
attribute vec2 aQ;
attribute vec4 aCP;      // xyz centre, size
attribute vec4 aCR;      // roll, phase, shade, flip
uniform mat4 uVP; uniform vec3 uCamR, uCamU; uniform float uTime, uGust;
varying vec2 vUV; varying vec3 vPos; varying float vShade;
void main(){
  float a = aCR.x + sin(uTime*0.8 + aCR.y)*0.05*(1.0+uGust*3.0);
  vec2 q = vec2(aQ.x*cos(a) - (aQ.y-0.5)*sin(a), aQ.x*sin(a) + (aQ.y-0.5)*cos(a) + 0.5);
  vec3 wp = aCP.xyz + (uCamR*q.x + uCamU*(q.y-1.0))*aCP.w;
  wp.x += sin(uTime*0.6 + aCR.y*1.3)*1.2*(1.0+uGust*4.0);
  vUV = vec2(aQ.x*aCR.w*0.5+0.5, aQ.y); vPos = wp; vShade = aCR.z;
  gl_Position = uVP*vec4(wp,1.0);
}`;
  const cardFS = S.light + `
uniform sampler2D uTex;
varying vec2 vUV; varying vec3 vPos; varying float vShade;
void main(){
  vec4 t = texture2D(uTex, vUV);
  if (t.a < 0.42) discard;
  vec3 Vd = normalize(uCam - vPos);
  vec3 base = lin(t.rgb)*vShade;
  float back = clamp(dot(-uMoonDir,Vd)*0.5+0.5,0.0,1.0);
  // crowns are lit from behind: leaves glow at their thin parts, silhouettes elsewhere
  vec3 col = base*hemi(vec3(0.0,0.6,0.0))*1.5 + uMoonCol*(base*0.35 + vec3(0.25,0.34,0.16)*t.g*back*0.55*smoothstep(0.4,0.9,vShade));
  vec3 Lv = uLampPos - vPos; float ld = length(Lv);
  col += uLampCol*lampAtt(ld)*base*0.6;
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // props: rail wood, plate ceramic, gumnuts, twigs' bits
  const propVS = `
attribute vec3 aPos, aNrm, aCol; attribute float aMat;
uniform mat4 uVP; uniform float uSway, uTrunkX;
varying vec3 vN, vPos, vCol, vOP; varying float vMat;
void main(){
  vec3 p = aPos;
  if (aMat > 1.5) p.y += uSway*pow(max(p.x - uTrunkX, 0.0)/75.0, 1.5);
  vN = aNrm; vPos = p; vOP = aPos; vCol = aCol; vMat = aMat;
  gl_Position = uVP*vec4(p,1.0);
}`;
  const propFS = S.light + S.noise + `
varying vec3 vN, vPos, vCol, vOP; varying float vMat;
uniform vec4 uDish;   // xyz centre, r
void main(){
  vec3 N = normalize(vN), Vd = normalize(uCam - vPos);
  vec3 base = vCol; float gloss = 0.05, shin = 12.0;
  if (vMat < 0.5) {            // weathered timber rail
    float g = fbm(vec3(vOP.x*0.035, vOP.z*1.3 + 0.2*sin(vOP.x*0.05), vOP.y*1.3));
    float ring = abs(fract(g*9.0)-0.5)*2.0;
    base = mix(vec3(0.36,0.27,0.19), vec3(0.24,0.17,0.12), smoothstep(0.25,0.85,ring));
    base *= 0.82 + 0.3*vnoise(vOP*vec3(0.6,5.0,5.0));
    float gap = smoothstep(0.22, 0.05, abs(vOP.z - 15.6))*step(0.5, N.y);
    base *= 1.0 - gap*0.85;
    // contact shadow under the plate
    vec2 dd = vOP.xz - uDish.xz;
    base *= 1.0 - 0.55*smoothstep(uDish.w*1.25, uDish.w*0.75, length(dd))*step(0.5,N.y);
    N = normalize(N + vec3(0.0,0.0,(ring-0.5)*0.12));
    gloss = 0.07; shin = 20.0;
  } else if (vMat < 1.5) {     // glazed plate
    gloss = 0.9; shin = 120.0;
    float rr = length(vOP.xz - uDish.xz)/uDish.w;
    base = mix(base, vec3(0.16,0.27,0.48), (smoothstep(0.905,0.92,rr)-smoothstep(0.945,0.96,rr))*step(0.0,N.y+0.3));
  } else if (vMat < 2.5) {     // gumnut / bud (woody, matte)
    base *= 0.8 + 0.4*vnoise(vOP*6.0);
    gloss = 0.12; shin = 16.0;
  }
  base = lin(base);
  vec3 Lv = uLampPos - vPos; float ld = length(Lv); vec3 L = Lv/ld; float att = lampAtt(ld);
  float sh = shadowAt(vPos + N*0.3, 0.005);
  float nl = clamp(dot(N,L),0.0,1.0), nm = clamp(dot(N,uMoonDir),0.0,1.0);
  vec3 Hh = normalize(L+Vd), Hm = normalize(uMoonDir+Vd);
  float fr = 0.04 + 0.96*pow(1.0-clamp(dot(N,Vd),0.0,1.0),5.0);
  vec3 col = uLampCol*att*sh*(base*nl + gloss*pow(max(dot(N,Hh),0.0),shin)) + uMoonCol*(base*nm + gloss*pow(max(dot(N,Hm),0.0),shin)*1.5) + base*hemi(N);
  if (vMat > 0.5 && vMat < 1.5) col += (uSkyCol*2.0 + uMoonCol*0.06)*fr;
  gl_FragColor = vec4(tone(col), 1.0);
}`;

  // depth-of-field: golden-angle disc blur in (approx.) linear light, then composite
  const postVS = `attribute vec2 aPos; varying vec2 vUV; void main(){ vUV = aPos*0.5+0.5; gl_Position = vec4(aPos,0.0,1.0); }`;
  const blurFS = `
varying vec2 vUV; uniform sampler2D uTex; uniform vec2 uR; uniform float uRot;
void main(){
  vec3 acc = vec3(0.0); float wsum = 0.0;
  for (int i=0;i<30;i++){
    float fi = float(i);
    float r = sqrt((fi+0.5)/30.0); float a = fi*2.39996 + uRot;
    vec3 c = texture2D(uTex, vUV + vec2(cos(a),sin(a))*r*uR).rgb;
    c = c*c;
    float w = 1.0 + dot(c, vec3(4.0));      // bright points bloom into discs
    acc += c*w; wsum += w;
  }
  gl_FragColor = vec4(sqrt(acc/wsum), 1.0);
}`;
  const copyFS = `varying vec2 vUV; uniform sampler2D uTex; uniform float uVig; uniform float uFade;
void main(){
  vec3 c = texture2D(uTex, vUV).rgb;
  gl_FragColor = vec4(c*uFade, 1.0);
}`;

  // shared with the nest module (same bark, same leaves)
  Object.assign(S, { barkVS, barkFS, leafVS, leafFS });
  A8.meshKit = { tube, lathe, box };

  // ---------------- canvas-painted foliage spray (self-made texture) ----------------
  function paintSpray() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const c = cv.getContext('2d'), r = rng(31);
    c.clearRect(0, 0, 256, 256);
    c.lineCap = 'round';
    // twig from the top centre, drooping
    c.strokeStyle = '#3a3026'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(128, 0); c.quadraticCurveTo(120, 50, 132, 92); c.stroke();
    const leaves = 17;
    for (let i = 0; i < leaves; i++) {
      const f = i / (leaves - 1);
      const ax = 128 + (r() - 0.5) * 26, ay = 6 + f * 86 + r() * 8;
      const ang = Math.PI / 2 + (r() - 0.5) * 1.5, len = 95 + r() * 55, wd = 9 + r() * 6, bend = (r() - 0.5) * 60;
      c.save(); c.translate(ax, ay); c.rotate(ang - Math.PI / 2);
      const g = c.createLinearGradient(-wd, 0, wd, 0);
      const l1 = 86 + Math.floor(r() * 40), l2 = 110 + Math.floor(r() * 40);
      g.addColorStop(0, `rgb(${52 + (r() * 20) | 0},${l1},${70 + (r() * 16) | 0})`);
      g.addColorStop(0.5, `rgb(${92 + (r() * 20) | 0},${l2 + 12},${92})`);
      g.addColorStop(1, `rgb(${46},${l1 - 10},${62})`);
      c.fillStyle = g;
      c.beginPath(); c.moveTo(0, 0);
      c.bezierCurveTo(wd * 1.5, len * 0.25, wd * 1.2 + bend * 0.5, len * 0.7, bend, len);
      c.bezierCurveTo(-wd * 1.2 + bend * 0.5, len * 0.7, -wd * 1.5, len * 0.25, 0, 0);
      c.fill();
      c.strokeStyle = 'rgba(150,170,120,0.55)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(bend * 0.3, len * 0.55, bend, len); c.stroke();
      c.restore();
    }
    return cv;
  }

  // ---------------- tree skeleton growth ----------------
  function growTree(seed, base, height, r0, opt) {
    const r = rng(seed), tubes = [], sprays = [];
    function limb(p0, dir, len, rad, depth) {
      const pts = [], n = depth === 0 ? 7 : 5;
      let p = p0.slice(), d = V.norm(dir);
      for (let i = 0; i <= n; i++) {
        const f = i / n;
        pts.push({ p: p.slice(), r: rad * lerp(1, depth === 0 ? 0.42 : 0.3, Math.pow(f, 0.8)) });
        d = V.norm(V.add(d, [(r() - 0.5) * 0.35, depth === 0 ? 0.05 : 0.12 - f * 0.1, (r() - 0.5) * 0.35]));
        p = V.mad(p, d, len / n);
        if (depth < opt.depth && i > (depth === 0 ? 2 : 1) && i < n && r() < (depth === 0 ? 0.85 : 0.6)) {
          const side = V.norm([r() - 0.5, 0.25 + r() * 0.5, (r() - 0.5) * 0.8]);
          const cd = V.norm(V.add(V.mul(d, 0.45), side));
          limb(p, cd, len * (0.45 + r() * 0.25), rad * lerp(1, 0.35, f) * 0.55, depth + 1);
        }
        if (depth >= 1 && i >= 2) {
          const k = depth === opt.depth ? 3 : 1;
          for (let s = 0; s < k; s++) sprays.push({ p: V.add(p, [(r() - 0.5) * 70, (r() - 0.3) * 50, (r() - 0.5) * 70]), size: 85 + r() * 60 });
        }
      }
      tubes.push(pts);
    }
    limb(base, [0.03, 1, 0.0], height, r0, 0);
    return { tubes, sprays };
  }

  // ---------------- Scene ----------------
  function Scene(G, glider) {
    const gl = G.gl, self = this;
    this.G = G;
    this.pBack = G.program(backVS, backFS, 'back');
    this.pBark = G.program(barkVS, barkFS, 'bark');
    this.pLeaf = G.program(leafVS, leafFS, 'leaf');
    this.pCard = G.program(cardVS, cardFS, 'card');
    this.pProp = G.program(propVS, propFS, 'prop');
    this.pBlur = G.program(postVS, blurFS, 'blur');
    this.pCopy = G.program(postVS, copyFS, 'copy');
    this.sway = 0; this.gust = 0;

    const mkTube = (list, segs, sub) => {
      const v = [], idx = [];
      for (const pts of list) tube(v, idx, pts, segs, sub);
      const o = { n: idx.length };
      o.buf = G.buffer(new Float32Array(v));
      o.idx = G.buffer(G.uintIndex ? new Uint32Array(idx) : new Uint16Array(idx), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
      o.type = G.uintIndex ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      o.vao = G.createVAO(); G.bindVAO(o.vao);
      G.attribs(self.pBark, o.buf, [{ name: 'aPos', size: 3, offset: 0 }, { name: 'aNrm', size: 3, offset: 12 }, { name: 'aAxis', size: 3, offset: 24 }], 36, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.idx);
      G.bindVAO(null);
      return o;
    };

    // ---- near limb + twigs
    const R = rng(8);
    const limbPts = [];
    for (let x = -120; x <= 104; x += 8) { const b = W.branch(x); limbPts.push({ p: b.p, r: x > 96 ? 0.9 : b.r }); }
    const twigs = [];
    const leaves = []; // {base, quat, len, phase, curve, onBranch}
    const addLeaf = (base, dir, len, onB) => {
      const d = V.norm(dir);
      const q = Q.mul(Q.basis(d, [R() - 0.5, 0.2, R() + 0.3]), Q.axis([1, 0, 0], (R() - 0.5) * 2.4));
      leaves.push({ base, q, len, phase: R() * 6.28, curve: (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.8), onB: onB ? 1 : 0 });
    };
    const twig = (pts, r0, onB, leafN, leafLen) => {
      const tp = pts.map((p, i) => ({ p, r: r0 * lerp(1, 0.3, i / (pts.length - 1)) }));
      twigs.push(tp);
      for (let i = 0; i < leafN; i++) {
        const f = 0.35 + 0.65 * (i / Math.max(1, leafN - 1));
        const k = f * (pts.length - 1), i0 = Math.min(Math.floor(k), pts.length - 2);
        const base = V.lerp(pts[i0], pts[i0 + 1], k - i0);
        addLeaf(base, [(R() - 0.5) * 0.9, -1 + R() * 0.35, (R() - 0.5) * 0.9], leafLen * (0.8 + R() * 0.4), onB);
      }
    };
    this.blossomTwig = [];
    {
      // the flowering twig beside the perch
      const b = W.branch(16.5);
      const t0 = [16.5, b.p[1] + b.r * 0.85, b.p[2] - 0.6];
      const pts = [t0, [18.2, t0[1] + 3.0, t0[2] - 1.0], [19.2, t0[1] + 6.2, t0[2] - 0.8], [20.8, t0[1] + 9.2, t0[2] - 1.6], [24.0, t0[1] + 11.4, t0[2] - 2.6]];
      twig(pts, 0.55, true, 0, 0);
      addLeaf(pts[4], [0.75, -0.6, 0.15], 10.5, true); addLeaf(pts[3], [0.2, -0.95, 0.5], 9.5, true); addLeaf(pts[4], [0.3, -0.5, -0.8], 11, true);
      addLeaf(pts[2], [-0.5, -0.85, -0.4], 8.5, true);
      this.blossomTwig = pts;
      // twig on the left
      const c = W.branch(-27);
      const u0 = [-27, c.p[1] + c.r * 0.8, c.p[2] + 1.0];
      twig([u0, [-30, u0[1] + 5, u0[2] + 2.5], [-35, u0[1] + 9.5, u0[2] + 3.5], [-41, u0[1] + 12, u0[2] + 4.5]], 0.6, true, 5, 10.5);
      // sprays hanging in from the limb above (out of frame)
      twig([[-33, 40, 9], [-32.5, 31, 10], [-33.5, 25, 11], [-32.5, 21, 11.5]], 0.5, false, 7, 10.5);
      twig([[-24.5, 44, 3], [-24, 35, 4.5], [-25, 28.5, 5]], 0.45, false, 5, 11);
      twig([[-4, 44, -6], [-3.5, 36, -5.5], [-4.5, 30, -5]], 0.4, false, 4, 10);
    }
    this.limb = mkTube([limbPts], 20, 2);

    // ---- near leaves
    {
      const NT = 9, lt = [];
      for (let i = 0; i < NT; i++) for (const s of [-1, 0, 1]) lt.push(i / (NT - 1), s);
      const li = [];
      for (let i = 0; i < NT - 1; i++) { const a = i * 3; li.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
      const inst = new Float32Array(leaves.length * 11);
      leaves.forEach((L, i) => inst.set([L.base[0], L.base[1], L.base[2], L.q[0], L.q[1], L.q[2], L.q[3], L.len, L.phase, L.curve, L.onB], i * 11));
      this.leafN = leaves.length; this.leafIdxN = li.length;
      const tb = G.buffer(new Float32Array(lt)), ib = G.buffer(inst);
      this.leafVAO = G.createVAO(); G.bindVAO(this.leafVAO);
      G.attribs(this.pLeaf, tb, [{ name: 'aLT', size: 2, offset: 0 }], 8, 0);
      G.attribs(this.pLeaf, ib, [{ name: 'aBase', size: 3, offset: 0 }, { name: 'aQuat', size: 4, offset: 12 }, { name: 'aLP', size: 4, offset: 28 }], 44, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.buffer(new Uint16Array(li), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER));
      G.bindVAO(null);
    }

    // ---- props: rail, plate, gumnuts & buds; blossoms as strand puffs
    {
      const v = [], idx = [];
      box(v, idx, [-400, W.rail.y - 4.5, W.rail.z0], [400, W.rail.y, W.rail.z1], [0.3, 0.22, 0.16], 0);
      const D = W.dish;
      const dk = D.r / 6.6;
      const prof = [[0.01, 0.0], [3.6, 0.02], [4.2, 0.3], [5.6, 0.82], [6.5, 1.42], [6.6, 1.62], [6.45, 1.55], [5.6, 1.05], [4.3, 0.62], [2.6, 0.5], [0.01, 0.55]].map((q) => [q[0] * dk, q[1] * dk]);
      lathe(v, idx, D.c, prof, 40, [0.93, 0.93, 0.9], 1);
      // gum blossoms: cups (hypanthium) on the flowering twig, plus unopened buds and old gumnuts
      const bt = this.blossomTwig;
      this.blossoms = [];
      const cup = (c, up, sc, col) => {
        // tiny lathe aligned to "up": build around +Y then rotate
        const q = Q.between([0, 1, 0], V.norm(up)), b0 = v.length / 10;
        lathe(v, idx, [0, 0, 0], [[0.02, -0.9 * sc], [0.2 * sc, -0.8 * sc], [0.42 * sc, -0.3 * sc], [0.5 * sc, 0.0], [0.4 * sc, 0.04 * sc], [0.02, -0.05 * sc]], 9, col, 2);
        for (let i = b0; i < v.length / 10; i++) {
          const p = Q.rot(q, [v[i * 10], v[i * 10 + 1], v[i * 10 + 2]]), n = Q.rot(q, [v[i * 10 + 3], v[i * 10 + 4], v[i * 10 + 5]]);
          v[i * 10] = p[0] + c[0]; v[i * 10 + 1] = p[1] + c[1]; v[i * 10 + 2] = p[2] + c[2];
          v[i * 10 + 3] = n[0]; v[i * 10 + 4] = n[1]; v[i * 10 + 5] = n[2];
        }
      };
      const stalk = (a, b) => twigs.push([{ p: a, r: 0.13 }, { p: V.lerp(a, b, 0.5), r: 0.11 }, { p: b, r: 0.1 }]);
      const spots = [
        { at: 2, off: [-1.9, 1.0, 1.7], up: [-0.55, 0.6, 0.6], kind: 'flower' },
        { at: 2, off: [0.7, 1.9, 2.1], up: [0.1, 0.75, 0.65], kind: 'flower' },
        { at: 3, off: [-1.7, 1.7, 1.5], up: [-0.35, 0.85, 0.4], kind: 'flower' },
        { at: 3, off: [1.3, 1.6, 1.9], up: [0.45, 0.7, 0.55], kind: 'bud' },
        { at: 1, off: [-1.6, 0.8, 1.4], up: [-0.7, 0.45, 0.5], kind: 'flower' },
        { at: 1, off: [1.5, -0.2, 1.6], up: [0.6, -0.5, 0.6], kind: 'nut' },
        { at: 2, off: [1.9, -0.6, -1.0], up: [0.7, -0.6, -0.3], kind: 'nut' },
        { at: 3, off: [0.2, 2.3, -0.9], up: [0.0, 0.9, -0.4], kind: 'bud' },
      ];
      for (const s of spots) {
        const c = V.add(bt[s.at], s.off), up = V.norm(s.up);
        stalk(bt[s.at], V.mad(c, up, -0.8));
        if (s.kind === 'flower') { cup(c, up, 1.0, [0.42, 0.44, 0.3]); this.blossoms.push({ c, up }); }
        else if (s.kind === 'bud') { cup(c, up, 0.85, [0.45, 0.5, 0.36]); cup(V.mad(c, up, 0.05), V.neg(up), 0.62, [0.62, 0.6, 0.42]); }
        else cup(c, up, 1.15, [0.33, 0.25, 0.19]);
      }
      this.twigs = mkTube(twigs, 7, 2); // rebuilt with the flower stalks
      this.propN = idx.length;
      const vb = G.buffer(new Float32Array(v));
      this.propVAO = G.createVAO(); G.bindVAO(this.propVAO);
      G.attribs(this.pProp, vb, [{ name: 'aPos', size: 3, offset: 0 }, { name: 'aNrm', size: 3, offset: 12 }, { name: 'aCol', size: 3, offset: 24 }, { name: 'aMat', size: 1, offset: 36 }], 40, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.buffer(new Uint16Array(idx), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER));
      G.bindVAO(null);

      // stamens: reuse the fur strand program with an identity "skeleton"
      const per = 150, n = this.blossoms.length * per, STR = 64;
      const buf = new ArrayBuffer(n * STR), f32 = new Float32Array(buf), u8 = new Uint8Array(buf), r2 = rng(5);
      let k = 0;
      for (const b of this.blossoms) {
        const q = Q.between([0, 1, 0], b.up);
        for (let i = 0; i < per; i++) {
          const th = Math.acos(lerp(1, -0.15, r2())), ph = r2() * 6.283;
          const d = Q.rot(q, [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]);
          const ring = Q.rot(q, [Math.cos(ph) * 0.4, 0.02, Math.sin(ph) * 0.4]);
          const p = V.add(b.c, V.mul(ring, 0.55 + 0.45 * r2()));
          const o = k * 16, ob = k * STR;
          f32.set([p[0], p[1], p[2], d[0], d[1], d[2]], o);
          const fl = V.tangent([0, -1, 0], d);
          f32.set([fl[0], fl[1], fl[2], 0.95 + 0.5 * r2(), 1.0, 0.02, r2()], o + 6);
          u8.set([232, 226, 190, 0, 255, 240, 170, 0, 0, 0, 0, 0], ob + 52);
          k++;
        }
      }
      this.stamenN = n;
      const sb = G.buffer(new Uint8Array(buf));
      const F = gl.FLOAT, UB = gl.UNSIGNED_BYTE, pf = glider.pFur;
      this.stamenVAO = G.createVAO(); G.bindVAO(this.stamenVAO);
      G.attribs(pf, glider.tplBuf, [{ name: 'aSV', size: 2, offset: 0 }], 8, 0);
      G.attribs(pf, sb, [
        { name: 'aRoot', size: 3, offset: 0 }, { name: 'aNrm', size: 3, offset: 12 }, { name: 'aFlow', size: 3, offset: 24 }, { name: 'aPar', size: 4, offset: 36 },
        { name: 'aC0', size: 4, type: UB, norm: true, offset: 52 }, { name: 'aC1', size: 4, type: UB, norm: true, offset: 56 }, { name: 'aBone', size: 4, type: UB, norm: false, offset: 60 },
      ], 64, 1);
      G.bindVAO(null);
      this.identQ = new Float32Array(37 * 4); this.identT = new Float32Array(37 * 4);
      for (let i = 0; i < 37; i++) this.identQ[i * 4 + 3] = 1;
      this.glider = glider;
    }

    // ---- far trees
    {
      const gy = W.groundY;
      const hero = growTree(11, [W.farTree.x, gy - 20, W.farTree.z], 1150, 25, { depth: 2 });
      const t2 = growTree(23, [-520, gy - 20, -1500], 1300, 30, { depth: 2 });
      const t3 = growTree(37, [760, gy - 20, -1350], 1200, 27, { depth: 2 });
      this.heroTree = hero;
      // fine samples of the hero trunk (same spline as the rendered tube) for landing spots
      {
        const tp = hero.tubes[hero.tubes.length - 1], smp = [];
        const g = (i) => tp[clamp(i, 0, tp.length - 1)];
        for (let i = 0; i < tp.length - 1; i++)
          for (let k = 0; k < 12; k++) {
            const t = k / 12, P4 = [g(i - 1), g(i), g(i + 1), g(i + 2)];
            smp.push({ p: [0, 1, 2].map((a) => catmull(P4[0].p[a], P4[1].p[a], P4[2].p[a], P4[3].p[a], t)), r: catmull(P4[0].r, P4[1].r, P4[2].r, P4[3].r, t) });
          }
        this.heroTrunk = smp;
      }
      this.far = mkTube([].concat(hero.tubes, t2.tubes, t3.tubes), 10, 2);
      const sprays = [].concat(hero.sprays, t2.sprays, t3.sprays);
      const r3 = rng(77), inst = new Float32Array(sprays.length * 8);
      sprays.forEach((s, i) => inst.set([s.p[0], s.p[1], s.p[2], s.size * 1.9, (r3() - 0.5) * 0.9, r3() * 6.28, 0.45 + 0.75 * r3(), r3() < 0.5 ? -1 : 1], i * 8));
      this.cardN = sprays.length;
      const qb = G.buffer(new Float32Array([-0.5, 0, 0.5, 0, -0.5, 1, 0.5, 1])), ib = G.buffer(inst);
      this.cardVAO = G.createVAO(); G.bindVAO(this.cardVAO);
      G.attribs(this.pCard, qb, [{ name: 'aQ', size: 2, offset: 0 }], 8, 0);
      G.attribs(this.pCard, ib, [{ name: 'aCP', size: 4, offset: 0 }, { name: 'aCR', size: 4, offset: 16 }], 32, 1);
      G.bindVAO(null);
      this.sprayTex = G.texFromCanvas(paintSpray(), { flip: true });
    }
    this.fbo = null; this.fboB = null;
  }

  Scene.prototype.ensureFbo = function (w, h) {
    const G = this.G;
    const fw = Math.max(64, Math.round(w / 2)), fh = Math.max(64, Math.round(h / 2));
    if (this.fbo && this.fbo.w === fw && this.fbo.h === fh) return;
    G.freeFbo(this.fbo); G.freeFbo(this.fboB); G.freeFbo(this.fboC);
    this.fbo = G.fbo(fw, fh, { depth: true });
    this.fboB = G.fbo(fw, fh); this.fboC = G.fbo(fw, fh);
  };

  // sky + garden + far trees (into whatever target is bound)
  Scene.prototype.drawFar = function (fr) {
    const G = this.G, gl = G.gl;
    let p = G.use(this.pBack);
    fr.setLights(p);
    G.um(p, 'uInvVP', fr.invVP); G.u3(p, 'uCamB', fr.cam); G.u1(p, 'uTime', fr.time); G.u1(p, 'uGroundY', W.groundY); G.u1(p, 'uCloud', 1); G.u1(p, 'uStar', fr.star === undefined ? 1 : fr.star);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    G.fsTri(p);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    p = G.use(this.pBark);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); G.u1(p, 'uSwayOn', 0); G.u1(p, 'uBarkS', 0.09); G.u1(p, 'uNear', 0.4); G.u1(p, 'uShadowOn', 0); G.u1(p, 'uAmbK', 3.2);
    G.bindVAO(this.far.vao);
    gl.drawElements(gl.TRIANGLES, this.far.n, this.far.type, 0);
    gl.disable(gl.CULL_FACE);
    p = G.use(this.pCard);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); G.u3(p, 'uCamR', fr.camR); G.u3(p, 'uCamU', fr.camU); G.u1(p, 'uTime', fr.time); G.u1(p, 'uGust', this.gust);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sprayTex); G.ui(p, 'uTex', 0);
    G.bindVAO(this.cardVAO);
    G.drawArraysInst(gl.TRIANGLE_STRIP, 0, 4, this.cardN);
    G.bindVAO(null);
  };

  // background with depth-of-field. blurPx is the bokeh radius in output pixels.
  Scene.prototype.drawBackground = function (fr, blurPx) {
    const G = this.G, gl = G.gl;
    if (blurPx < 0.75) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, fr.w, fr.h);
      this.drawFar(fr);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      return;
    }
    this.ensureFbo(fr.w, fr.h);
    const f = this.fbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
    gl.viewport(0, 0, f.w, f.h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawFar(fr);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    let p = G.use(this.pBlur);
    const rad = blurPx * 0.5;
    gl.activeTexture(gl.TEXTURE0); G.ui(p, 'uTex', 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB.fb);
    gl.bindTexture(gl.TEXTURE_2D, f.tex);
    G.u2(p, 'uR', rad / f.w, rad / f.h); G.u1(p, 'uRot', 0);
    G.fsTri(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboC.fb);
    gl.bindTexture(gl.TEXTURE_2D, this.fboB.tex);
    G.u2(p, 'uR', (rad * 0.34) / f.w, (rad * 0.34) / f.h); G.u1(p, 'uRot', 1.3);
    G.fsTri(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, fr.w, fr.h);
    p = G.use(this.pCopy);
    gl.bindTexture(gl.TEXTURE_2D, this.fboC.tex); G.ui(p, 'uTex', 0); G.u1(p, 'uFade', 1);
    G.fsTri(p);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  };

  Scene.prototype.drawNear = function (fr) {
    const G = this.G, gl = G.gl;
    gl.enable(gl.CULL_FACE);
    let p = G.use(this.pBark);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); G.u1(p, 'uSwayOn', 1); G.u1(p, 'uSway', this.sway); G.u1(p, 'uTrunkX', W.trunkX);
    G.u1(p, 'uBarkS', 1.0); G.u1(p, 'uNear', 1.0); G.u1(p, 'uAmbK', 1.0);
    G.bindVAO(this.limb.vao);
    gl.drawElements(gl.TRIANGLES, this.limb.n, this.limb.type, 0);
    G.u1(p, 'uBarkS', 2.0); G.u1(p, 'uNear', 0.5);
    G.bindVAO(this.twigs.vao);
    gl.drawElements(gl.TRIANGLES, this.twigs.n, this.twigs.type, 0);
    p = G.use(this.pProp);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); G.u1(p, 'uSway', this.sway); G.u1(p, 'uTrunkX', W.trunkX);
    G.u4(p, 'uDish', [W.dish.c[0], W.dish.c[1], W.dish.c[2], W.dish.r]);
    G.bindVAO(this.propVAO);
    gl.drawElements(gl.TRIANGLES, this.propN, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.CULL_FACE);
    p = G.use(this.pLeaf);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); G.u1(p, 'uTime', fr.time); G.u1(p, 'uSway', this.sway); G.u1(p, 'uTrunkX', W.trunkX); G.u1(p, 'uGust', this.gust);
    G.bindVAO(this.leafVAO);
    G.drawElementsInst(gl.TRIANGLES, this.leafIdxN, gl.UNSIGNED_SHORT, 0, this.leafN);
    // blossom stamens
    const pf = G.use(this.glider.pFur);
    fr.setLights(pf); G.um(pf, 'uVP', fr.VP);
    this.identT[1] = this.sway * W.swayK(20);
    G.u4v(pf, 'uBQ', this.identQ); G.u4v(pf, 'uBT', this.identT);
    G.u1(pf, 'uTime', fr.time); G.u1(pf, 'uFluff', 0); G.u1(pf, 'uWidthK', 1); G.u1(pf, 'uPx', fr.px); G.u1(pf, 'uWhisk', 0); G.u3(pf, 'uVel', [0, 0, 0]);
    G.u4v(pf, 'uTouch', this.zero12 || (this.zero12 = new Float32Array(12))); G.u3v(pf, 'uTouchDir', this.zero9 || (this.zero9 = new Float32Array(9)));
    if (G.msaa) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    G.bindVAO(this.stamenVAO);
    G.drawArraysInst(gl.TRIANGLE_STRIP, 0, this.glider.tplN, this.stamenN);
    if (G.msaa) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    G.bindVAO(null);
  };

  // point on the hero trunk's surface facing the balcony, at world height y
  // a point on the hero trunk's bark at height y, on the side facing the balcony (interpolated along the trunk)
  Scene.prototype.trunkAt = function (y) {
    const T = this.heroTrunk;
    let lo = T[0], hi = T[T.length - 1];
    for (let i = 0; i + 1 < T.length; i++) {
      const a = T[i], b = T[i + 1];
      if ((a.p[1] - y) * (b.p[1] - y) <= 0 && a.p[1] !== b.p[1]) { lo = a; hi = b; break; }
    }
    const k = lo === hi || hi.p[1] === lo.p[1] ? 0 : A8.sat((y - lo.p[1]) / (hi.p[1] - lo.p[1]));
    const c = V.lerp(lo.p, hi.p, k), r = A8.lerp(lo.r, hi.r, k);
    const n = V.norm([W.camPos[0] - c[0], 0, W.camPos[2] - c[2]]);
    return { p: V.mad(c, n, r), n, c, r };
  };
  A8.Scene = Scene;
})();
