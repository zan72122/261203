// a05 — all GLSL, hand written for this scene (raw WebGL1, no engine).
(function () {
  'use strict';
  var A = window.A05;
  var S = {};
  var NB = 27, NOCC = 20;
  S.NOCC = NOCC;

  var HEAD = 'precision highp float;\n';

  // shared lighting block -------------------------------------------------
  var LIGHT = [
    'uniform vec3 uSunDir;',
    'uniform vec3 uSunCol;',
    'uniform vec3 uSkyCol;',
    'uniform vec3 uGndCol;',
    'uniform vec3 uCamPos;',
    'uniform vec4 uOcc[' + NOCC + '];',
    'vec3 tonemap(vec3 c){',
    '  c = max(c, 0.0);',
    '  c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);',
    '  return pow(clamp(c,0.0,1.0), vec3(1.0/2.2));',
    '}',
    // soft sun shadow cast by the rabbit's body spheres (analytic, no shadow map)
    'float occShadow(vec3 p){',
    '  float s = 1.0;',
    '  for(int i=0;i<' + NOCC + ';i++){',
    '    vec4 o = uOcc[i];',
    '    vec3 d = o.xyz - p;',
    '    float t = dot(d, uSunDir);',
    '    float dist = length(d - uSunDir*t);',
    '    float pen = 0.10*o.w + max(t,0.0)*0.075 + 0.06;',
    '    float lit = smoothstep(o.w - pen, o.w + pen*0.7, dist);',
    '    s *= mix(1.0, lit, smoothstep(-0.2*o.w, 0.3*o.w, t));',
    '  }',
    '  return s;',
    '}',
    'float occAO(vec3 p, vec3 n){',
    '  float a = 0.0;',
    '  for(int i=0;i<' + NOCC + ';i++){',
    '    vec4 o = uOcc[i];',
    '    vec3 d = o.xyz - p;',
    '    float l2 = dot(d,d);',
    '    float nl = clamp(dot(n, d)*inversesqrt(l2)*0.6+0.4, 0.0, 1.0);',
    '    a += nl * o.w*o.w/(l2 + o.w*o.w*0.2);',
    '  }',
    '  return clamp(1.0 - a*0.55, 0.0, 1.0);',
    '}',
    ''
  ].join('\n');

  // ground height field: lawn undulation, dug holes, spoil mound.
  // (mirrored in scene.js for the CPU side)
  var TERRAIN = [
    'uniform vec4 uHoleA;', // x,z,radius,depth
    'uniform vec4 uHoleB;',
    'uniform vec4 uMound;', // x,z,radius,height
    'uniform vec4 uPatch;', // x,z,radius,amount  (bare soil patch)
    'float holeH(vec2 p, vec4 h){',
    '  float r = length(p - h.xy);',
    '  float rim = min(h.w,10.0)*0.16*exp(-pow((r - h.z*1.3)/(h.z*0.38), 2.0));',
    '  return -h.w*(1.0 - smoothstep(h.z*0.5, h.z*1.08, r)) + rim;',
    '}',
    'float moundH(vec2 p, vec4 m){',
    '  vec2 d = (p - m.xy)/max(m.z, 0.01);',
    '  float r2 = dot(d,d);',
    '  float lump = 0.05*sin(p.x*0.42)*sin(p.y*0.5+1.3) + 0.025*sin(p.x*0.9+p.y*0.7);',
    // a tipped heap: cone at the angle of repose, rounded crown, soft foot
    '  float c = max(0.0, (1.0198 - sqrt(r2 + 0.04))/0.8198);',
    '  c *= 1.0 - 0.35*(1.0 - c)*(1.0 - c)*smoothstep(0.55, 1.0, sqrt(r2));',
    '  return m.w*c*(1.0 + lump*(1.0 - c*c));',
    '}',
    'float lawnH(vec2 p){',
    '  return 0.5*sin(p.x*0.045+1.0)*sin(p.y*0.05+2.0) + 0.25*sin(p.x*0.13+p.y*0.11);',
    '}',
    'float terrainH(vec2 p){',
    '  return lawnH(p) + holeH(p, uHoleA) + holeH(p, uHoleB) + moundH(p, uMound);',
    '}',
    // 1 = bare soil (no grass)
    'float soilMask(vec2 p){',
    '  float a = (1.0 - smoothstep(uHoleA.z*1.35, uHoleA.z*2.1, length(p-uHoleA.xy)))*clamp(uHoleA.w*0.5,0.0,1.0);',
    '  float b = (1.0 - smoothstep(uHoleB.z*1.35, uHoleB.z*2.1, length(p-uHoleB.xy)))*clamp(uHoleB.w*0.5,0.0,1.0);',
    '  float m = (1.0 - smoothstep(0.80, 1.06, length(p-uMound.xy)/max(uMound.z,0.01)))*clamp(uMound.w*0.6,0.0,1.0);',
    '  vec2 q = p - uPatch.xy;',
    '  float wob = 1.0 + 0.18*sin(atan(q.y,q.x)*3.0+1.0) + 0.1*sin(atan(q.y,q.x)*7.0);',
    '  float pt = (1.0 - smoothstep(uPatch.z*0.75*wob, uPatch.z*1.1*wob, length(q)))*uPatch.w;',
    '  return max(max(a,b), max(m,pt));',
    '}',
    ''
  ].join('\n');
  S.TERRAIN = TERRAIN;

  var SKIN_FN = [
    'uniform vec4 uBones[' + (NB * 3) + '];',
    'vec3 bx(float bi, vec4 v){',
    '  int i = int(bi + 0.5)*3;',
    '  return vec3(dot(uBones[i],v), dot(uBones[i+1],v), dot(uBones[i+2],v));',
    '}',
    ''
  ].join('\n');

  // ---------------------------------------------------------------- FUR ---
  S.furVS = HEAD + LIGHT + SKIN_FN + [
    'attribute vec2 aCorner;',
    'attribute vec4 aRoot, aDir, aNrm, aCol;',
    'attribute vec3 aBone, aWgt;',
    'uniform mat4 uVP;',
    'uniform float uTime;',
    'uniform vec3 uPx;',       // projScale, minPx, widthMul
    'uniform vec3 uLag;',      // inertial lag of hair tips (world)
    'uniform vec4 uWind;',     // xz dir, strength, speed
    'uniform vec2 uFluff;',    // lift add, length mul
    'uniform vec4 uTouchP[3];',
    'uniform vec4 uTouchD[3];',
    'uniform float uDirt;',
    'varying vec4 vCol;',
    'varying vec3 vN, vT3, vPos;',
    'varying vec4 vK;',        // t, side, shadow, ao
    'varying vec2 vS;',        // seed, dirt
    'void main(){',
    '  vec4 rp = vec4(aRoot.xyz, 1.0);',
    '  vec3 root = bx(aBone.x, rp)*aWgt.x + bx(aBone.y, rp)*aWgt.y + bx(aBone.z, rp)*aWgt.z;',
    '  vec4 d4 = vec4(aDir.xyz, 0.0);',
    '  vec3 dir = bx(aBone.x, d4)*aWgt.x + bx(aBone.y, d4)*aWgt.y + bx(aBone.z, d4)*aWgt.z;',
    '  vec4 n4 = vec4(aNrm.xyz, 0.0);',
    '  vec3 nrm = normalize(bx(aBone.x, n4)*aWgt.x + bx(aBone.y, n4)*aWgt.y + bx(aBone.z, n4)*aWgt.z);',
    '  float len = aRoot.w * uFluff.y;',
    '  float seed = aDir.w;',
    '  dir = normalize(dir) + nrm*uFluff.x;',
    // finger strokes: comb the coat along the stroke and press it down
    '  for(int k=0;k<3;k++){',
    '    vec3 dp = root - uTouchP[k].xyz;',
    '    float f = uTouchD[k].w * exp(-dot(dp,dp)/(uTouchP[k].w*uTouchP[k].w));',
    '    dir += uTouchD[k].xyz*f*1.3 - nrm*f*0.75;',
    '  }',
    '  dir = normalize(dir);',
    '  float t = aCorner.x;',
    '  float ph = dot(root.xz, uWind.xy)*0.11 + uTime*uWind.w + seed*6.283;',
    '  vec3 bend = vec3(0.0,-0.20,0.0) + vec3(uWind.x,0.0,uWind.y)*uWind.z*(0.5+0.5*sin(ph))',
    '            + uLag*(0.6+0.8*seed) + (vec3(seed, fract(seed*7.3), fract(seed*13.7))-0.5)*0.22;',
    '  bend -= nrm*min(dot(bend, nrm), 0.0)*0.85;',
    '  vec3 P = root + len*(dir*t + bend*t*t);',
    '  vec3 T = normalize(dir + 2.0*t*bend);',
    '  vec3 V = normalize(uCamPos - P);',
    '  vec3 sd = normalize(cross(T, V));',
    '  vec4 clip = uVP*vec4(P,1.0);',
    '  float w = max(aNrm.w*uPx.z, uPx.y*clip.w/uPx.x);',
    '  P += sd*aCorner.y*w*0.5;',
    '  gl_Position = uVP*vec4(P,1.0);',
    '  vCol = aCol;',
    '  vN = nrm; vT3 = T; vPos = P;',
    '  float sh = occShadow(P + nrm*0.25);',
    '  float ao = occAO(root + nrm*0.6, nrm);',
    '  ao *= clamp(0.45 + root.y*0.14 + nrm.y*0.5, 0.35, 1.0);', // contact darkening near the lawn
    '  vK = vec4(t, aCorner.y, sh, ao);',
    // soil dust on nose, forehead and front paws after digging
    '  float dz = smoothstep(14.5, 18.5, aRoot.z)*smoothstep(10.5,12.5,aRoot.y) + smoothstep(9.0, 11.5, aRoot.z)*smoothstep(3.0, 0.5, aRoot.y);',
    '  vS = vec2(seed, clamp(dz,0.0,1.0)*uDirt*step(fract(seed*31.7), 0.75));',
    '}'
  ].join('\n');

  S.furFS = HEAD + LIGHT + [
    'varying vec4 vCol;',
    'varying vec3 vN, vT3, vPos;',
    'varying vec4 vK;',
    'varying vec2 vS;',
    'uniform vec3 uFurRoot, uFurMid, uFurTip, uFurWhite, uFurWarm;',
    'void main(){',
    '  float t = vK.x;',
    '  float white = vCol.x, warm = vCol.y, tipd = vCol.z, shade = vCol.w;',
    // agouti hair: slate base, tan band, black tip
    '  vec3 mid = mix(uFurMid, uFurWarm, warm);',
    '  vec3 c = mix(uFurRoot, mid, smoothstep(0.10, 0.48, t));',
    '  float guard = step(fract(vS.x*17.31), tipd);',
    '  c = mix(c, uFurTip, guard*smoothstep(0.55, 0.85, t));',
    '  vec3 wc = mix(uFurWhite*vec3(0.80,0.79,0.80), uFurWhite, smoothstep(0.0, 0.55, t));',
    '  c = mix(c, wc, white);',
    '  c = mix(c, vec3(0.20,0.13,0.08), vS.y*0.8);',
    '  c *= shade;',
    '  vec3 N = normalize(vN), T = normalize(vT3);',
    '  vec3 V = normalize(uCamPos - vPos), L = uSunDir;',
    '  float depth = mix(0.22 + 0.3*white, 1.0, smoothstep(0.0, 0.8, t));', // roots sit in each other's shade
    '  float NL = dot(N,L);',
    '  float wrap = clamp((NL + 0.5)/1.5, 0.0, 1.0);',
    '  float TL = dot(T,L);',
    '  float kd = sqrt(max(0.0, 1.0 - TL*TL));',
    '  float diff = wrap*mix(1.0, kd, 0.4);',
    '  vec3 H = normalize(L+V);',
    '  float TH = dot(T,H);',
    '  float spec = pow(sqrt(max(0.0, 1.0 - TH*TH)), 48.0)*wrap;',
    '  float back = pow(clamp(dot(V,-L)*0.5+0.5, 0.0, 1.0), 2.0);',
    '  float edge = pow(1.0 - abs(dot(N,V)), 2.0);',
    '  float rim = back*edge*smoothstep(0.25, 1.0, t);',
    '  vec3 amb = mix(uGndCol, uSkyCol, N.y*0.5+0.5);',
    '  float sh = vK.z, ao = vK.w;',
    '  vec3 col = c*(uSunCol*diff*sh*mix(depth,1.0,0.25) + amb*ao*depth);',
    '  col += uSunCol*spec*sh*(0.05 + 0.10*white)*depth;',
    '  col += uSunCol*mix(c, vec3(1.0,0.85,0.65), 0.35)*rim*1.5*sh;',
    '  float a = (1.0 - smoothstep(0.82, 1.0, t))*(1.0 - smoothstep(0.55, 1.0, abs(vK.y)));',
    '  gl_FragColor = vec4(tonemap(col), a);',
    '}'
  ].join('\n');

  // --------------------------------------------------------------- SKIN ---
  // under-coat volumes, ear leather (with backlit veins), nose leather
  S.skinVS = HEAD + LIGHT + SKIN_FN + [
    'attribute vec3 aPos, aNrm;',
    'attribute vec4 aCol;',
    'attribute vec3 aBone, aWgt;',
    'attribute vec3 aUV;', // u, v, material
    'uniform mat4 uVP;',
    'varying vec3 vN, vPos, vRest;',
    'varying vec4 vCol;',
    'varying vec3 vUV;',
    'varying vec2 vL;',
    'void main(){',
    '  vec4 rp = vec4(aPos, 1.0);',
    '  vec3 p = bx(aBone.x, rp)*aWgt.x + bx(aBone.y, rp)*aWgt.y + bx(aBone.z, rp)*aWgt.z;',
    '  vec4 n4 = vec4(aNrm, 0.0);',
    '  vec3 n = normalize(bx(aBone.x, n4)*aWgt.x + bx(aBone.y, n4)*aWgt.y + bx(aBone.z, n4)*aWgt.z);',
    '  vN = n; vPos = p; vRest = aPos; vCol = aCol; vUV = aUV;',
    '  vL = vec2(occShadow(p + n*0.3), occAO(p + n*0.5, n));',
    '  gl_Position = uVP*vec4(p,1.0);',
    '}'
  ].join('\n');

  S.skinFS = HEAD + LIGHT + [
    'varying vec3 vN, vPos, vRest;',
    'varying vec4 vCol;',
    'varying vec3 vUV;',
    'varying vec2 vL;',
    'uniform vec3 uFurRoot, uFurMid, uFurWhite, uFurWarm;',
    'uniform sampler2D uNoise;',
    'uniform vec3 uNoseC;',
    'uniform vec2 uNoseAnim;', // nostril flare, wetness
    'void main(){',
    '  vec3 N = normalize(vN);',
    '  vec3 V = normalize(uCamPos - vPos), L = uSunDir;',
    '  float mat = vUV.z;',
    '  vec3 amb0 = mix(uGndCol, uSkyCol, N.y*0.5+0.5);',
    '  vec3 col;',
    '  if(mat > 0.5 && mat < 1.5){',
    // ---- ear ----
    '    float u = vUV.x, v = vUV.y;',
    '    float inner = step(dot(N,V), 0.0);',
    '    vec3 Nf = mix(N, -N, inner);',
    '    float NL = dot(Nf, L);',
    '    float n1 = texture2D(uNoise, vec2(u*1.3, v*0.6)+0.13).r;',
    '    float n2 = texture2D(uNoise, vec2(u*3.1, v*1.7)).g;',
    // veins: a central artery with side branches, soft
    '    float art = abs(v - 0.10*sin(u*5.0+0.6) - (n1-0.5)*0.25);',
    '    float vein = smoothstep(0.075, 0.0, art)*smoothstep(0.02,0.12,u)*smoothstep(0.95,0.5,u);',
    '    float br = abs(fract(u*5.5 + abs(v)*1.6 + n2*0.9) - 0.5);',
    '    vein += 0.6*smoothstep(0.07, 0.0, br)*smoothstep(0.9,0.15,abs(v))*smoothstep(0.05,0.2,u)*smoothstep(0.92,0.6,u);',
    '    vein = clamp(vein, 0.0, 1.0);',
    '    vec3 flesh = mix(vec3(0.80,0.50,0.44), vec3(0.93,0.70,0.62), n1);',
    '    flesh = mix(flesh, vec3(0.50,0.17,0.17), vein*0.65);',
    '    float rimf = smoothstep(0.62, 0.98, abs(v)) + smoothstep(0.80, 1.0, u);',
    '    vec3 velvet = mix(uFurMid, uFurWarm, 0.3)*0.8;',
    '    vec3 inC = mix(flesh, mix(vec3(0.88,0.80,0.72), velvet, 0.25), clamp(rimf,0.0,1.0)*0.85);',
    '    float cup = mix(0.42, 1.0, smoothstep(0.0, 0.5, u))*mix(1.0, 0.72, smoothstep(0.7,0.0,abs(v)));',
    '    vec3 outC = velvet*0.55;',
    '    vec3 base = mix(outC, inC, inner);',
    '    float wrap = clamp((NL+0.4)/1.4, 0.0, 1.0);',
    // light shining through the thin ear
    '    float thru = clamp(-NL, 0.0, 1.0);',
    '    float thin = (1.0 - 0.75*clamp(rimf,0.0,1.0))*smoothstep(0.0, 0.25, u);',
    '    vec3 glow = vec3(1.0,0.34,0.20)*mix(1.0, 0.35, vein)*thru*thin;',
    '    col = base*(uSunCol*wrap*vL.x + amb0*mix(1.0,cup,inner)*vL.y)',
    '        + uSunCol*glow*mix(0.38, 0.75, inner)*vL.x;',
    '  } else {',
    // ---- under coat / nose ----
    '    float white = vCol.x;',
    '    vec3 c = mix(mix(uFurRoot, uFurMid, 0.25), uFurWhite*0.62, white);',
    '    float NL = dot(N,L);',
    '    float wrap = clamp((NL+0.5)/1.5, 0.0, 1.0);',
    '    col = c*(uSunCol*wrap*vL.x*0.5 + amb0*vL.y*0.45);',
    '    if(mat > 1.5){',
    '      vec3 q = vRest - uNoseC;',
    '      float ax = abs(q.x);',
    '      float halfW = 0.12 + (q.y+0.32)*0.68;',
    '      float m = smoothstep(halfW+0.10, halfW-0.03, ax)*smoothstep(0.34,0.22,q.y)*smoothstep(-0.40,-0.28,q.y)*smoothstep(-0.7,-0.3,q.z);',
    // nostrils: two slanted commas making the top of the Y
    '      float sl = abs((ax-0.05) - (q.y+0.20)*0.70);',
    '      float nost = smoothstep(0.07+0.05*uNoseAnim.x, 0.015, sl)*smoothstep(-0.22,-0.12,q.y)*smoothstep(0.24,0.10,q.y);',
    '      float phil = smoothstep(0.05, 0.0, ax)*smoothstep(-0.06,-0.2,q.y);',
    '      vec3 leather = mix(vec3(0.60,0.36,0.34), vec3(0.46,0.25,0.24), texture2D(uNoise, vRest.xy*0.9).r);',
    '      leather = mix(leather, vec3(0.14,0.06,0.06), clamp(nost+phil*0.8,0.0,1.0));',
    '      float sp = pow(max(dot(reflect(-L,N),V),0.0), 28.0)*0.35 + pow(1.0-max(dot(N,V),0.0), 3.0)*0.12;',
    '      vec3 lc = leather*(uSunCol*wrap*vL.x + amb0*0.9) + (uSunCol*vL.x + uSkyCol)*sp*(1.0-nost)*uNoseAnim.y;',
    '      col = mix(col, lc, m);',
    // mouth line under the pads
    '      float mo = smoothstep(0.16, 0.02, abs(vRest.y - 11.93 + 0.25*abs(vRest.x)))*smoothstep(1.3,0.4,ax)*step(17.0, vRest.z);',
    '      col = mix(col, vec3(0.05,0.02,0.02), mo*0.8*(1.0-m));',
    '    }',
    '  }',
    '  gl_FragColor = vec4(tonemap(col), 1.0);',
    '}'
  ].join('\n');

  // ---------------------------------------------------------------- EYE ---
  S.eyeVS = HEAD + [
    'attribute vec3 aPos;',
    'uniform mat4 uVP, uModel;',
    'varying vec3 vN, vPos, vLoc;',
    'void main(){',
    '  vec4 w = uModel*vec4(aPos,1.0);',
    '  vN = mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz)*aPos;',
    '  vPos = w.xyz; vLoc = aPos;',
    '  gl_Position = uVP*w;',
    '}'
  ].join('\n');
  S.eyeFS = HEAD + LIGHT + [
    'varying vec3 vN, vPos, vLoc;',
    'uniform vec4 uLid;',  // upper open, lower open, half width, side
    'uniform vec3 uLidCol;',
    'uniform vec3 uCatch;', // direction of the soft sky catch-light
    'uniform float uEyeSh;',
    'vec3 envMap(vec3 r){',
    '  float y = r.y;',
    '  vec3 sky = mix(vec3(0.95,0.97,1.0), vec3(0.42,0.62,0.95), smoothstep(0.0,0.9,y))*2.0;',
    '  vec3 hedge = vec3(0.07,0.14,0.05);',
    '  vec3 lawn = vec3(0.13,0.26,0.07)*(0.5+0.5*smoothstep(-1.0,0.0,y));',
    '  vec3 c = mix(lawn, hedge, smoothstep(-0.08,0.02,y));',
    '  c = mix(c, sky, smoothstep(0.12,0.34,y));',
    '  return c;',
    '}',
    'void main(){',
    '  vec3 N = normalize(vN);',
    '  vec3 V = normalize(uCamPos - vPos), L = uSunDir;',
    '  vec3 l = normalize(vLoc);',
    // eye frame: z = gaze axis (out of the head), y = up, x = along the head
    '  float x = l.x, y = l.y;',
    '  float ex = clamp(1.0 - (x*x)/(uLid.z*uLid.z), 0.0, 1.0);',
    '  float sq = sqrt(ex);',
    '  float top = uLid.x*sq - 0.02;',
    '  float bot = -uLid.y*sq - 0.02;',
    '  float dl = min(top - y, y - bot);',
    '  float open = smoothstep(-0.015, 0.02, dl)*step(0.001, ex);',
    '  float r = length(l.xy);',
    // dark brown iris around a wide pupil; reads almost black, like a wet bead
    '  float fib = 0.5 + 0.5*sin(atan(l.y,l.x)*41.0 + sin(r*23.0)*2.0);',
    '  vec3 iris = mix(vec3(0.004,0.003,0.003), vec3(0.075,0.036,0.016)*(0.6+0.4*fib), smoothstep(0.38, 0.56, r));',
    '  iris = mix(iris, vec3(0.015,0.01,0.008), smoothstep(0.66,0.80,r));',
    '  float NL = clamp(dot(N,L)*0.5+0.5, 0.0, 1.0);',
    '  vec3 R = reflect(-V, N);',
    '  float fres = 0.04 + 0.42*pow(1.0 - max(dot(N,V),0.0), 4.0);',
    '  vec3 env = envMap(R);',
    '  float sun = pow(max(dot(R,L),0.0), 420.0)*14.0;',
    '  float cl = max(dot(R, uCatch), 0.0);',
    '  float catchl = smoothstep(0.955, 0.985, cl)*1.6 + pow(cl, 12.0)*0.10;',
    '  vec3 eye = iris*(uSunCol*NL*uEyeSh + uSkyCol*0.7) + env*(fres + 0.03) + uSunCol*sun*uEyeSh + vec3(0.95,0.98,1.0)*catchl;',
    // the upper lid shades the top of the eyeball
    '  eye *= mix(0.35, 1.0, smoothstep(0.0, 0.30, top - y));',
    '  float rimd = smoothstep(0.10, 0.0, abs(dl));',
    '  float wr = clamp((dot(N,L)+0.5)/1.5,0.0,1.0);',
    '  vec3 lid = uLidCol*(uSunCol*wr*uEyeSh + mix(uGndCol,uSkyCol,N.y*0.5+0.5));',
    '  lid = mix(lid, vec3(0.03,0.02,0.018), rimd*0.92);',
    '  vec3 col = mix(lid, eye, open);',
    '  gl_FragColor = vec4(tonemap(col), 1.0);',
    '}'
  ].join('\n');

  // ------------------------------------------------------------ WHISKER ---
  S.whiskVS = HEAD + SKIN_FN + [
    'attribute vec3 aPos, aTan;',
    'attribute vec3 aSSB;', // side, s, bone
    'uniform mat4 uVP;',
    'uniform vec3 uCamPos;',
    'uniform vec3 uPx;',
    'uniform float uTime;',
    'uniform vec2 uTwitch;',
    'varying vec2 vS;',
    'void main(){',
    '  vec3 p = bx(aSSB.z, vec4(aPos,1.0));',
    '  vec3 t = normalize(bx(aSSB.z, vec4(aTan,0.0)));',
    '  float s = aSSB.y;',
    '  p.y += sin(uTime*uTwitch.x + aPos.z*3.0 + aPos.y*5.0)*uTwitch.y*s*s;',
    '  vec3 V = normalize(uCamPos - p);',
    '  vec3 sd = normalize(cross(t, V));',
    '  vec4 clip = uVP*vec4(p,1.0);',
    '  float w = max(0.022*(1.0 - 0.85*s), 1.1*clip.w/uPx.x);',
    '  p += sd*aSSB.x*w*0.5;',
    '  vS = vec2(s, aSSB.x);',
    '  gl_Position = uVP*vec4(p,1.0);',
    '}'
  ].join('\n');
  S.whiskFS = HEAD + [
    'varying vec2 vS;',
    'uniform vec3 uWCol;',
    'void main(){',
    '  float a = (1.0 - smoothstep(0.55, 1.0, vS.x))*(1.0 - smoothstep(0.3,1.0,abs(vS.y)))*0.85;',
    '  gl_FragColor = vec4(uWCol, a);',
    '}'
  ].join('\n');

  // ------------------------------------------------------------- GROUND ---
  S.groundVS = HEAD + TERRAIN + [
    'attribute vec2 aXZ;',
    'uniform mat4 uVP;',
    'varying vec3 vPos, vN;',
    'varying float vSoil;',
    'void main(){',
    '  float h = terrainH(aXZ);',
    '  float e = 0.8;',
    '  float hx = terrainH(aXZ + vec2(e,0.0)) - terrainH(aXZ - vec2(e,0.0));',
    '  float hz = terrainH(aXZ + vec2(0.0,e)) - terrainH(aXZ - vec2(0.0,e));',
    '  vN = normalize(vec3(-hx, 2.0*e, -hz));',
    '  vPos = vec3(aXZ.x, h, aXZ.y);',
    '  vSoil = soilMask(aXZ);',
    '  gl_Position = uVP*vec4(vPos,1.0);',
    '}'
  ].join('\n');
  S.groundFS = HEAD + LIGHT + [
    'varying vec3 vPos, vN;',
    'varying float vSoil;',
    'uniform sampler2D uNoise;',
    'uniform vec3 uFarCol;',
    'uniform vec4 uHoleA, uHoleB;',
    'void main(){',
    '  vec2 p = vPos.xz;',
    '  vec4 n1 = texture2D(uNoise, p*0.012);',
    '  vec4 n2 = texture2D(uNoise, p*0.09 + 0.37);',
    '  vec4 n3 = texture2D(uNoise, p*0.45 + 0.11);',
    '  vec3 thatch = mix(vec3(0.030,0.060,0.016), vec3(0.085,0.130,0.035), n2.r)*(0.7+0.6*n1.g);',
    '  thatch = mix(thatch, vec3(0.12,0.10,0.05), smoothstep(0.62,0.9,n3.g)*0.5);',
    '  vec3 soil = mix(vec3(0.085,0.052,0.030), vec3(0.20,0.13,0.075), n2.g);',
    '  soil = mix(soil, vec3(0.26,0.18,0.11), smoothstep(0.55,0.85,n3.r)*0.6);', // dry crumbs
    '  soil *= 0.75 + 0.5*n1.b;',
    '  float below = clamp(-vPos.y/14.0, 0.0, 1.0);',
    '  soil *= mix(1.0, 0.10, below);', // darkness down the burrow
    '  float sm = clamp(vSoil + (n3.b-0.5)*0.5*vSoil*(1.0-vSoil)*4.0, 0.0, 1.0);',
    '  vec3 alb = mix(thatch, soil, sm);',
    '  vec3 N = normalize(vN + vec3(n3.r-0.5, 0.0, n3.g-0.5)*mix(0.25, 1.1, sm));',
    '  float NL = clamp(dot(N, uSunDir), 0.0, 1.0);',
    '  float sh = occShadow(vPos);',
    '  float ao = occAO(vPos, vec3(0.0,1.0,0.0));',
    '  vec3 col = alb*(uSunCol*NL*sh + uSkyCol*(0.55+0.45*N.y)*ao*mix(1.0, 0.35, below));',
    '  float d = length(vPos - uCamPos);',
    '  col = mix(col, uFarCol, smoothstep(230.0, 520.0, d));',
    '  gl_FragColor = vec4(tonemap(col), 1.0);',
    '}'
  ].join('\n');

  // -------------------------------------------------------------- GRASS ---
  S.grassVS = HEAD + LIGHT + TERRAIN + [
    'attribute vec2 aCorner;',
    'attribute vec4 aRoot;',  // x, z, height, seed
    'attribute vec4 aPar;',   // lean dir angle, lean amount, width, hue
    'uniform mat4 uVP;',
    'uniform float uTime;',
    'uniform vec3 uPx;',
    'uniform vec4 uWind;',
    'uniform vec4 uPress[8];', // x, z, radius, strength : things lying on the lawn
    'varying vec4 vK;',  // t, side, shadow, ao
    'varying vec3 vC;',  // hue, seed, dist fade
    'varying vec3 vPos, vN;',
    'void main(){',
    '  vec2 xz = aRoot.xy;',
    '  float seed = aRoot.w;',
    '  float soil = soilMask(xz);',
    '  float h = aRoot.z*(1.0 - smoothstep(0.25, 0.75, soil + (seed-0.5)*0.3));',
    '  float y0 = terrainH(xz);',
    '  vec3 root = vec3(xz.x, y0, xz.y);',
    '  float ang = aPar.x;',
    '  vec2 ld = vec2(cos(ang), sin(ang));',
    '  float gust = sin(dot(xz, uWind.xy)*0.035 + uTime*uWind.w*0.6)*0.5 + 0.5;',
    '  float sway = sin(dot(xz, uWind.xy)*0.22 + uTime*uWind.w*1.9 + seed*6.283);',
    '  vec2 lean = ld*aPar.y + uWind.xy*uWind.z*(0.35 + 0.9*gust + 0.35*sway);',
    // trampled / pressed under bodies and paws
    '  float squash = 0.0;',
    '  for(int i=0;i<8;i++){',
    '    vec4 pr = uPress[i];',
    '    vec2 d = xz - pr.xy;',
    '    float l = length(d);',
    '    float f = (1.0 - smoothstep(pr.z*0.55, pr.z*1.25, l))*pr.w;',
    '    lean += (d/max(l,0.05))*f*1.25;',
    '    squash = max(squash, f*(1.0 - smoothstep(0.0, pr.z*0.8, l)));',
    '  }',
    '  h *= 1.0 - 0.72*squash;',
    '  float t = aCorner.x;',
    '  vec3 up = vec3(0.0,1.0,0.0);',
    '  vec3 lv = vec3(lean.x, 0.0, lean.y);',
    '  float ll = length(lv);',
    '  vec3 P = root + h*(up*t*(1.0 - 0.28*min(ll,1.4)*t) + lv*t*t*0.75);',
    '  vec3 T = normalize(up*(1.0-0.56*min(ll,1.4)*t) + lv*1.5*t);',
    '  vec3 V = normalize(uCamPos - P);',
    '  vec3 fixedS = vec3(-ld.y, 0.0, ld.x);',
    '  vec3 sd = normalize(mix(cross(T, V), fixedS, 0.35));',
    '  vec4 clip = uVP*vec4(P,1.0);',
    '  float dist = clip.w;',
    '  float w = aPar.z*(1.0 + dist*0.004)*uPx.z;',
    '  w = max(w, uPx.y*clip.w/uPx.x)*(t < 0.5 ? 1.0 : 0.72);',
    '  P += sd*aCorner.y*w*0.5;',
    '  gl_Position = uVP*vec4(P,1.0);',
    '  vN = normalize(cross(sd, T));',
    '  vPos = P;',
    '  float sh = occShadow(vec3(root.x, root.y + h*t*0.6, root.z));',
    '  float ao = occAO(root + vec3(0.0,1.0,0.0), up);',
    '  vK = vec4(t, aCorner.y, sh, ao);',
    '  vC = vec3(aPar.w, seed, smoothstep(230.0, 520.0, dist));',
    '}'
  ].join('\n');
  S.grassFS = HEAD + LIGHT + [
    'varying vec4 vK;',
    'varying vec3 vC;',
    'varying vec3 vPos, vN;',
    'uniform vec3 uFarCol;',
    'void main(){',
    '  float t = vK.x;',
    '  vec3 V = normalize(uCamPos - vPos), L = uSunDir;',
    '  vec3 N = normalize(vN);',
    '  N = faceforward(N, -V, N);',
    '  vec3 base = mix(vec3(0.012,0.034,0.010), vec3(0.060,0.150,0.028), smoothstep(0.0,0.55,t));',
    '  base = mix(base, vec3(0.135,0.235,0.055), smoothstep(0.45,1.0,t));',
    '  base = mix(base, base*vec3(1.35,1.12,0.55), smoothstep(0.55,1.0,vC.x));', // sun-dried blades
    '  base = mix(base, base*vec3(0.75,1.0,0.9), smoothstep(0.35,0.0,vC.x));',
    '  base *= 0.8 + 0.4*vC.y;',
    '  float mid = 1.0 - abs(vK.y);',
    '  base *= 0.82 + 0.18*mid;', // central rib
    '  float NL = dot(N,L);',
    '  float diff = clamp(NL*0.6+0.4, 0.0, 1.0);',
    '  float trans = pow(clamp(dot(V,-L)*0.5+0.5,0.0,1.0), 2.0)*clamp(-NL+0.6,0.0,1.0);',
    '  float depth = mix(0.25, 1.0, smoothstep(0.0, 0.7, t));',
    '  float sh = mix(1.0, vK.z, 0.92);',
    '  vec3 H = normalize(L+V);',
    '  float spec = pow(max(dot(N,H),0.0), 24.0)*0.20*t;',
    '  vec3 col = base*(uSunCol*diff*sh*depth + uSkyCol*0.55*depth*vK.w);',
    '  col += base*vec3(1.4,1.6,0.6)*uSunCol*trans*0.40*sh*depth;',
    '  col += uSunCol*spec*sh;',
    '  col = mix(col, uFarCol, vC.z);',
    '  float a = 1.0 - smoothstep(0.6,1.0,abs(vK.y))*0.6;',
    '  gl_FragColor = vec4(tonemap(col), a);',
    '}'
  ].join('\n');

  // --------------------------------------------------------- BACKGROUND ---
  // far garden, out of focus: hedge with bokeh, flower border, sky
  S.bgVS = HEAD + [
    'attribute vec2 aPos;',
    'uniform vec3 uCamR, uCamU, uCamF;',
    'varying vec3 vDir;',
    'void main(){',
    '  vDir = uCamF + uCamR*aPos.x + uCamU*aPos.y;',
    '  gl_Position = vec4(aPos, 0.9999, 1.0);',
    '}'
  ].join('\n');
  S.bgFS = HEAD + [
    'varying vec3 vDir;',
    'uniform sampler2D uNoise;',
    'uniform vec3 uFarCol;',
    'uniform vec3 uSunDir;',
    'uniform float uTime;',
    'vec3 tonemap(vec3 c){ c = max(c,0.0); c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0), vec3(1.0/2.2)); }',
    'float bokeh(vec2 uv, float sc, float seed, float thr){',
    '  vec2 g = uv*sc;',
    '  vec2 id = floor(g);',
    '  float acc = 0.0;',
    '  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){',
    '    vec2 c = id + vec2(float(i),float(j));',
    '    vec4 h = fract(sin(vec4(dot(c+seed, vec2(127.1,311.7)), dot(c+seed, vec2(269.5,183.3)), dot(c+seed, vec2(419.2,371.9)), dot(c+seed, vec2(97.3,157.1))))*43758.5453);',
    '    float on = step(thr, h.r);',
    '    vec2 ctr = c + 0.5 + (h.gb-0.5)*0.9;',
    '    float rad = 0.28 + 0.34*h.a;',
    '    float d = length(g - ctr);',
    '    float disc = smoothstep(rad, rad*0.55, d)*(0.8 + 0.2*smoothstep(rad*0.3, rad*0.9, d));',
    '    acc += on*disc*(0.4 + 0.6*h.g);',
    '  }',
    '  return acc;',
    '}',
    'void main(){',
    '  vec3 d = normalize(vDir);',
    '  float az = atan(d.x, -d.z);',
    '  float el = asin(d.y);',
    '  vec2 uv = vec2(az, el);',
    '  float sway = sin(uTime*0.6 + az*4.0)*0.004;',
    '  vec3 n1 = texture2D(uNoise, uv*vec2(0.55,1.1) + vec2(0.0, sway)).rgb;',
    '  vec3 n2 = texture2D(uNoise, uv*vec2(1.7,2.6) + 0.21).rgb;',
    // sky
    '  vec3 sky = mix(vec3(0.80,0.90,1.0), vec3(0.36,0.60,0.95), smoothstep(0.1,0.7,el))*1.25;',
    // trees above the hedge
    '  float treeTop = 0.36 + 0.16*n1.r + 0.05*n2.g;',
    '  vec3 tree = mix(vec3(0.045,0.105,0.030), vec3(0.20,0.34,0.08), n1.g*0.7+n2.r*0.5);',
    '  vec3 col = mix(tree, sky, smoothstep(treeTop-0.035, treeTop+0.035, el));',
    // hedge band
    '  float hedgeTop = 0.165 + 0.02*n1.b + 0.012*n2.r;',
    '  vec3 hedge = mix(vec3(0.018,0.050,0.016), vec3(0.075,0.16,0.040), n1.r*0.6+n2.g*0.6);',
    '  hedge *= 0.55 + 0.9*smoothstep(-0.05, hedgeTop, el);',
    '  col = mix(hedge, col, smoothstep(hedgeTop-0.02, hedgeTop+0.02, el));',
    '  float bk = bokeh(uv, 17.0, 3.0, 0.62) + 0.6*bokeh(uv, 29.0, 11.0, 0.70);',
    '  float inFol = smoothstep(treeTop+0.04, treeTop-0.03, el)*smoothstep(-0.03, 0.02, el);',
    '  col += vec3(0.42,0.58,0.20)*bk*inFol*0.22;',
    '  float gl2 = bokeh(uv + 0.5, 22.0, 23.0, 0.84);',
    '  col += vec3(1.0,0.97,0.80)*gl2*smoothstep(hedgeTop-0.03, hedgeTop+0.06, el)*smoothstep(treeTop+0.05, treeTop-0.05, el)*0.45;',
    // flower border at the foot of the hedge: big soft blurs of colour, no hard discs
    '  float bed = smoothstep(-0.05, -0.022, el)*smoothstep(0.085, 0.02, el);',
    '  vec3 fn = texture2D(uNoise, uv*vec2(2.3, 3.0) + 0.45).rgb;',
    '  vec3 fn2 = texture2D(uNoise, uv*vec2(5.1, 6.0) + 0.12).rgb;',
    '  float p1 = smoothstep(0.56, 0.72, fn.r + 0.25*fn2.g - 0.12);',
    '  float p2 = smoothstep(0.58, 0.74, fn.g + 0.25*fn2.b - 0.12);',
    '  float p3 = smoothstep(0.60, 0.76, fn.b + 0.25*fn2.r - 0.12);',
    '  col = mix(col, vec3(0.74,0.22,0.30), p1*bed*0.80);',
    '  col = mix(col, vec3(0.88,0.68,0.16), p2*bed*0.75);',
    '  col = mix(col, vec3(0.86,0.84,0.82), p3*bed*0.70);',
    '  float fb = bokeh(uv + 0.31, 19.0, 57.0, 0.72);',
    '  col += vec3(1.0,0.9,0.75)*fb*bed*0.10;',
    // far lawn
    '  col = mix(uFarCol, col, smoothstep(-0.05, -0.028, el));',
    // warm haze toward the sun
    '  float sd = max(dot(d, uSunDir), 0.0);',
    '  col += vec3(1.0,0.85,0.6)*pow(sd, 6.0)*0.25;',
    '  gl_FragColor = vec4(tonemap(col), 1.0);',
    '}'
  ].join('\n');

  A.Shaders = S;
})();
