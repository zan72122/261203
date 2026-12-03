// hamster.js — 骨格（FK）とハムスターの描画（地肌・毛・目・鼻・耳・手足・ひげ）
(function () {
  'use strict';
  var H = window.HAM, V = H.V, Q = H.Q, M = H.M, G = H.G, B = H.BONE, PIV = H.PIVOT;

  // ---------- 共有GLSL ----------
  H.GLSL_COMMON = [
    'precision highp float;',
    'uniform mat4 uVP; uniform vec3 uCam;',
    'uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uRimDir; uniform vec3 uRimCol; uniform vec3 uSkyCol; uniform vec3 uGndCol;',
    'uniform mat4 uShVP; uniform sampler2D uShTex; uniform vec2 uShTexel;',
    'uniform vec4 uFocus;', // x:ピント距離 y:1/ぼけ幅 z:露出 w:時間
    'vec3 tone(vec3 c){ c*=uFocus.z; c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0),vec3(0.4545)); }',
    'float cocOf(float d){ float x=(d-uFocus.x)*uFocus.y; return clamp(abs(x)-0.16,0.0,1.0); }',
    'vec3 hemi(vec3 n){ return mix(uGndCol,uSkyCol,n.y*0.5+0.5); }',
    'float shadow4(vec3 wp,float bias){',
    '  vec4 sp=uShVP*vec4(wp,1.0); vec3 s=sp.xyz*0.5+0.5; float z=s.z-bias; float r=0.0;',
    '  r+=step(z,texture2D(uShTex,s.xy+vec2(-1.1,0.5)*uShTexel).r);',
    '  r+=step(z,texture2D(uShTex,s.xy+vec2(0.6,1.2)*uShTexel).r);',
    '  r+=step(z,texture2D(uShTex,s.xy+vec2(1.2,-0.6)*uShTexel).r);',
    '  r+=step(z,texture2D(uShTex,s.xy+vec2(-0.5,-1.1)*uShTexel).r);',
    '  return r*0.25; }',
    'float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }',
    // やわらかい影（ポアソン12点＋画素ごとに回転）
    'float shadowSoft(vec3 wp,float bias,float rad,vec2 seed){',
    '  vec4 sp=uShVP*vec4(wp,1.0); vec3 s=sp.xyz*0.5+0.5; float z=s.z-bias; float a=hash21(seed)*6.2831; float r=0.0;',
    '  for(int i=0;i<8;i++){ float fi=float(i); float rr=sqrt((fi+0.5)/8.0)*rad; float an=a+fi*2.39996;',
    '    r+=step(z,texture2D(uShTex,s.xy+vec2(cos(an),sin(an))*rr*uShTexel).r); }',
    '  return r/8.0; }',
    ''
  ].join('\n');

  H.GLSL_SKIN = [
    'uniform vec4 uBones[' + (B.COUNT * 3) + '];',
    'uniform vec4 uCheek;', // x:左の詰まり y:右の詰まり
    'void skinRows(vec4 bi,vec4 bw,out vec4 r0,out vec4 r1,out vec4 r2){',
    '  int a=int(bi.x+0.5)*3; int b=int(bi.y+0.5)*3; int c=int(bi.z+0.5)*3; int d=int(bi.w+0.5)*3;',
    '  r0=uBones[a]*bw.x+uBones[b]*bw.y+uBones[c]*bw.z+uBones[d]*bw.w;',
    '  r1=uBones[a+1]*bw.x+uBones[b+1]*bw.y+uBones[c+1]*bw.z+uBones[d+1]*bw.w;',
    '  r2=uBones[a+2]*bw.x+uBones[b+2]*bw.y+uBones[c+2]*bw.z+uBones[d+2]*bw.w; }',
    // 頬袋の中身のでこぼこ（種の形が浮く）
    'float cheekF(vec4 bi,vec4 bw){',
    '  float wl=dot(bw,vec4(equal(bi,vec4(5.0)))); float wr=dot(bw,vec4(equal(bi,vec4(6.0))));',
    '  return wl*uCheek.x+wr*uCheek.y; }',
    'float cheekLump(vec3 p,vec4 bi,vec4 bw){',
    '  float f=cheekF(bi,bw);',
    '  float l=sin(p.x*4.3+p.y*2.9+1.0)*sin(p.y*4.1+p.z*4.9)*sin(p.z*3.7+p.x*2.3+2.0);',
    '  return f*(0.04+l*0.2); }',
    ''
  ].join('\n');

  // ---------- 毛（ストランド） ----------
  var FUR_VS = H.GLSL_COMMON + H.GLSL_SKIN + [
    'attribute vec2 aVert; attribute vec3 aRoot; attribute vec4 aNrm; attribute vec4 aDir; attribute vec4 aPar; attribute vec4 aTip; attribute vec4 aRootC; attribute vec4 aBi; attribute vec4 aBw;',
    'uniform vec4 uFur;',   // x:長さ倍率 y:太さ倍率 z:曲がり w:ひげの振れ
    'uniform vec4 uTouch;', // xyz:指の位置 w:半径
    'uniform vec4 uFur2;',  // x:ぬれ/砂(未使用) y:スペキュラ z:根もとの暗さ w:明るさ
    'uniform vec4 uMolt;',  // x:冬毛への進み(0夏〜1冬)
    'varying vec4 vCol;',
    'void main(){',
    '  vec4 r0,r1,r2; skinRows(aBi,aBw,r0,r1,r2);',
    '  vec3 P=vec3(dot(r0,vec4(aRoot,1.0)),dot(r1,vec4(aRoot,1.0)),dot(r2,vec4(aRoot,1.0)));',
    '  vec3 N=normalize(vec3(dot(r0.xyz,aNrm.xyz),dot(r1.xyz,aNrm.xyz),dot(r2.xyz,aNrm.xyz)));',
    '  vec3 D=normalize(vec3(dot(r0.xyz,aDir.xyz),dot(r1.xyz,aDir.xyz),dot(r2.xyz,aDir.xyz)));',
    '  P+=N*cheekLump(aRoot,aBi,aBw);',
    '  float t=aVert.x; float L=aPar.x*2.0*uFur.x*(1.0+cheekF(aBi,aBw)*0.25);',
    '  float wsw=sin(uFocus.w*31.0+aDir.w*9.0)*uFur.w + sin(uFocus.w*2.3+aNrm.w*7.0)*uFur.w*0.6;',
    '  D=normalize(D+cross(vec3(0.0,1.0,0.0),D)*wsw);',
    '  vec3 Dt=D-N*dot(D,N);',
    '  vec3 bend=(Dt*0.4-N*0.3+cross(N,D)*aNrm.w*0.5)*uFur.z+vec3(0.0,-0.1,0.0);',
    '  vec3 pos=P+L*(D*t+bend*t*t);',
    '  vec3 T=normalize(D+2.0*bend*t);',
    // 指でなでると毛が寝て分かれる
    '  vec3 tp=pos-uTouch.xyz; float td=length(tp); float push=smoothstep(uTouch.w,uTouch.w*0.25,td)*t;',
    '  pos+=(tp/max(td,0.001))*push*L*0.4-N*push*L*0.38;',
    '  vec3 Vv=normalize(uCam-pos);',
    '  vec3 S=normalize(cross(T,Vv));',
    '  float cf=cheekF(aBi,aBw); float w=aPar.y*0.1*uFur.y*(1.0-0.92*t*t)*(1.0+cf*0.55);',
    '  pos+=S*aVert.y*w;',
    // 色：根もと(下毛)→中ほど→先(差し毛)
    '  vec3 tipc=pow(aTip.rgb,vec3(2.2)); vec3 rootc=pow(aRootC.rgb,vec3(2.2));',
    // 冬毛：毛ごとの順番(aTip.a)が来たら白くなる。量(aRootC.a)が小さい毛は色が残る
    '  float mo=smoothstep(aTip.a-0.05,aTip.a+0.05,uMolt.x*1.1-0.05)*aRootC.a;',
    '  tipc=mix(tipc,vec3(0.89,0.885,0.865)*(0.93+0.07*aNrm.w),mo); rootc=mix(rootc,vec3(0.5,0.51,0.56),mo);',
    '  vec3 base=mix(rootc,tipc,smoothstep(0.02,0.5,t));',
    '  base=mix(base,base*vec3(0.34,0.27,0.24),aPar.z*(1.0-mo)*smoothstep(0.6,0.98,t));',
    '  base=mix(base,max(base,vec3(0.56,0.5,0.42)),clamp(cf*0.8,0.0,1.0));',
    '  float ao=mix(mix(uFur2.z,1.0,clamp(cf*0.6+aPar.w*0.34,0.0,1.0)),1.0,smoothstep(0.0,0.75,t));',
    '  float TL=dot(T,uSunDir); float kd=sqrt(max(0.0,1.0-TL*TL));',
    '  float nl=dot(N,uSunDir); float wrap=clamp(nl*0.62+0.38,0.0,1.0);',
    '  float diff=mix(wrap,kd*smoothstep(-0.55,0.25,nl),0.42);',
    '  float sh=shadow4(pos+N*0.25+uSunDir*0.25,0.0025); sh=mix(sh,1.0,0.12+0.2*aPar.w);',
    '  vec3 Hh=normalize(uSunDir+Vv); float TH=dot(T,Hh);',
    '  float spec=pow(max(0.0,1.0-TH*TH),28.0)*uFur2.y*smoothstep(0.2,0.9,t)*smoothstep(-0.2,0.4,nl);',
    '  float nv=abs(dot(N,Vv)); float rim=pow(1.0-nv,2.6)*(dot(uRimDir,N)*0.5+0.5);',
    '  float TR=dot(T,uRimDir); float kr=sqrt(max(0.0,1.0-TR*TR))*clamp(dot(N,uRimDir)*0.7+0.5,0.0,1.0);',
    '  vec3 c=base*(hemi(N)*ao+uSunCol*diff*sh*mix(0.55,1.0,ao)+uRimCol*(kr*0.5+rim*1.4)*t)*uFur2.w;',
    '  c+=uSunCol*spec*sh*(0.35+0.65*base);',
    '  gl_Position=uVP*vec4(pos,1.0);',
    '  vCol=vec4(tone(c),cocOf(gl_Position.w));',
    '}'
  ].join('\n');
  var FUR_FS = 'precision mediump float; varying vec4 vCol; void main(){ gl_FragColor=vCol; }';

  // ---------- 地肌（毛の奥） ----------
  var SKIN_VS = H.GLSL_COMMON + H.GLSL_SKIN + [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec4 aCol; attribute vec4 aBi; attribute vec4 aBw; attribute float aLen; attribute vec2 aWin;',
    'uniform float uInflate; uniform vec4 uMolt;',
    'varying vec3 vN; varying vec3 vW; varying vec3 vC; varying vec3 vR;',
    'void main(){',
    '  vec4 r0,r1,r2; skinRows(aBi,aBw,r0,r1,r2); vR=aPos;',
    '  vec3 P=vec3(dot(r0,vec4(aPos,1.0)),dot(r1,vec4(aPos,1.0)),dot(r2,vec4(aPos,1.0)));',
    '  vec3 N=normalize(vec3(dot(r0.xyz,aNrm),dot(r1.xyz,aNrm),dot(r2.xyz,aNrm)));',
    '  P+=N*(cheekLump(aPos,aBi,aBw)+uInflate*aLen);',
    '  float mo=smoothstep(aWin.x-0.07,aWin.x+0.07,uMolt.x*1.1-0.05)*aWin.y;',
    '  float cf=cheekF(aBi,aBw); vC=mix(pow(aCol.rgb,vec3(2.2)),vec3(0.9,0.89,0.87),mo)*(1.0+cf*0.5); vC=mix(vC,max(vC,vec3(0.56,0.5,0.42)),clamp(cf*0.8,0.0,1.0));',
    '  vN=N; vW=P;',
    '  gl_Position=uVP*vec4(P,1.0);',
    '}'
  ].join('\n');
  var SKIN_FS = H.GLSL_COMMON + [
    'varying vec3 vN; varying vec3 vW; varying vec3 vC; varying vec3 vR;',
    'void main(){',
    '  vec3 N=normalize(vN); float nl=clamp(dot(N,uSunDir)*0.6+0.4,0.0,1.0);',
    // 毛のすき間から見える地肌にも、ねた毛のすじを入れる（つるっとした面に見せない）
    '  float st=sin(vR.x*31.0+sin(vR.y*13.0+vR.z*9.0)*2.6)*0.5+0.5; float st2=sin(vR.y*47.0+vR.z*39.0+sin(vR.x*17.0)*2.0)*0.5+0.5;',
    '  float rimS=clamp(dot(N,uRimDir)*0.7+0.5,0.0,1.0);',
    '  vec3 c=vC*(0.86+0.18*st*st2+0.07*st)*(hemi(N)*0.92+uSunCol*nl*0.42+uRimCol*rimS*0.42);',
    '  gl_FragColor=vec4(tone(c),cocOf(1.0/gl_FragCoord.w));',
    '}'
  ].join('\n');
  var DEPTH_FS = 'precision mediump float; void main(){ gl_FragColor=vec4(1.0); }';

  // ---------- 剛体パーツ（目・鼻・耳・手足） ----------
  var PART_VS = H.GLSL_COMMON + [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv;',
    'uniform mat4 uModel;',
    'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec2 vUv;',
    'void main(){ vec4 w=uModel*vec4(aPos,1.0); vW=w.xyz; vN=mat3(uModel)*aNrm; vL=aPos; vUv=aUv; gl_Position=uVP*w; }'
  ].join('\n');
  // 目：ぬれた黒いビーズ。窓の映り込みとまぶた。
  var EYE_FS = H.GLSL_COMMON + [
    'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec2 vUv;',
    'uniform vec4 uLid;',   // x:開き(0閉〜1開) y:うれしい目 z:左右
    'uniform vec3 uLidCol; uniform vec3 uWinDir; uniform vec3 uEyeH;',
    'vec3 env(vec3 r){',
    '  vec3 c=mix(uGndCol*0.55,uSkyCol*0.35,smoothstep(-0.25,0.35,r.y));',
    '  vec3 wz=uWinDir; vec3 wx=normalize(cross(vec3(0.0,1.0,0.0),wz)); vec3 wy=cross(wz,wx);',
    '  float d=dot(r,wz); vec2 q=vec2(dot(r,wx),dot(r,wy))/max(d,0.001);',
    '  float win=step(0.0,d)*smoothstep(0.56,0.46,abs(q.x))*smoothstep(0.7,0.6,abs(q.y));',
    '  win*=0.25+0.75*smoothstep(0.02,0.07,abs(q.x))*smoothstep(0.02,0.07,abs(q.y+0.1));',
    '  c+=vec3(9.0,8.6,7.8)*win;',
    '  vec3 w2=normalize(vec3(-wz.x*1.4,0.3,wz.z*0.2+0.9)); c+=vec3(1.6,1.7,1.9)*smoothstep(0.9,0.97,dot(r,w2));',
    '  return c; }',
    'void main(){',
    '  vec3 N=normalize(vN); vec3 Vv=normalize(uCam-vW);',
    '  float y=vL.y; float open=uLid.x; float hx=dot(vL,uEyeH);',
    // うれしいときは下まぶたが弓なりに上がる（∩ の形）
    '  float hTop=0.5-1.25*hx*hx; float hBot=hTop-0.24;',
    '  float top=mix(mix(-0.1,1.02,open),hTop,uLid.y); float bot=mix(mix(-0.2,-1.02,open),hBot,uLid.y);',
    '  float e=min(top-y,y-bot);',  // >0 なら眼球が見える
    '  vec3 c;',
    '  if(e>0.0){',
    '    float nv=max(dot(N,Vv),0.0); float fr=0.045+0.955*pow(1.0-nv,5.0);',
    '    vec3 r=reflect(-Vv,N);',
    '    vec3 baseC=vec3(0.012,0.008,0.006)+vec3(0.05,0.022,0.01)*pow(1.0-nv,2.0)*max(dot(N,uSunDir),0.0);',
    '    c=baseC+env(r)*fr*1.6;',
    '    c*=smoothstep(0.0,0.1,e)*0.75+0.25;',  // まぶたの影
    '  } else {',
    '    float nl=clamp(dot(N,uSunDir)*0.6+0.4,0.0,1.0);',
    // まぶた：まわりの毛になじむ細かい毛すじ。合わせ目は暗い線
    '    float st=sin(hx*46.0+sin(y*9.0)*2.0)*0.5+0.5; float st2=sin(hx*113.0+y*17.0)*0.5+0.5;',
    '    vec3 lc=uLidCol*(0.86+0.08*st+0.07*st2);',
    '    c=lc*(hemi(N)*0.8+uSunCol*nl*0.75)*mix(0.12,1.0,smoothstep(0.0,-0.13,e));',
    '  }',
    '  gl_FragColor=vec4(tone(c),cocOf(1.0/gl_FragCoord.w));',
    '}'
  ].join('\n');
  // 鼻・手足・耳の地肌（うすいピンクの皮ふ）
  var FLESH_FS = H.GLSL_COMMON + [
    'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec2 vUv;',
    'uniform vec4 uFlesh;', // x:種類(0手足 1鼻 2耳) y:ぬれ z: w:
    'uniform vec3 uFleshCol;',
    'void main(){',
    '  vec3 N=normalize(vN); vec3 Vv=normalize(uCam-vW); if(dot(N,Vv)<0.0) N=-N;',
    '  float nl=dot(N,uSunDir); float wrap=clamp(nl*0.55+0.45,0.0,1.0);',
    '  float sh=shadowSoft(vW+N*0.08,0.0025,2.5,gl_FragCoord.xy);',
    '  vec3 alb=uFleshCol; float spec=0.0; vec3 extra=vec3(0.0);',
    '  if(uFlesh.x>1.5){',
    // 耳：ふちは薄く、逆光で血の色が透ける
    '    float rr=vUv.x; float inner=step(0.0,dot(normalize(vN),Vv)*1.0);',
    '    alb=mix(vec3(0.5,0.3,0.27),vec3(0.3,0.2,0.18),smoothstep(0.2,1.0,rr));',
    '    alb=mix(alb*0.75,alb,inner);',
    '    float thin=smoothstep(0.1,0.9,rr);',
    '    float back=clamp(-dot(normalize(vN)*(inner*2.0-1.0),uSunDir)*0.8+0.3,0.0,1.0);',
    '    float backR=clamp(-dot(normalize(vN)*(inner*2.0-1.0),uRimDir)*0.8+0.3,0.0,1.0);',
    '    extra=vec3(1.0,0.34,0.2)*(uSunCol*back+uRimCol*backR*1.3)*0.34*thin;',
    '    spec=0.06;',
    '  } else if(uFlesh.x>0.5){',
    // 鼻：しめった光沢と鼻の穴
    '    vec2 q=vL.xy; float nost=smoothstep(0.13,0.06,length((q-vec2(0.15,-0.02))*vec2(1.0,1.5)))+smoothstep(0.13,0.06,length((q+vec2(0.15,0.02))*vec2(1.0,1.5)));',
    '    float groove=smoothstep(0.05,0.015,abs(q.x))*smoothstep(0.02,-0.1,q.y);',
    '    alb=mix(alb,vec3(0.2,0.07,0.07),clamp(nost*0.85+groove*0.6,0.0,1.0)*step(0.0,vL.z));',
    '    spec=0.5;',
    '  } else { spec=0.12; alb*=mix(0.82,1.0,smoothstep(-0.25,0.05,vL.y)); }',
    '  vec3 Hh=normalize(uSunDir+Vv);',
    '  vec3 c=alb*(hemi(N)*0.9+uSunCol*wrap*sh+uRimCol*clamp(dot(N,uRimDir),0.0,1.0)*0.5)+extra;',
    '  c+=alb*vec3(0.5,0.12,0.08)*uSunCol*pow(1.0-max(dot(N,Vv),0.0),2.0)*0.25;', // 皮ふのやわらかい透け
    '  c+=uSunCol*pow(max(dot(N,Hh),0.0),40.0)*spec*sh;',
    '  gl_FragColor=vec4(tone(c),cocOf(1.0/gl_FragCoord.w));',
    '}'
  ].join('\n');

  // ---------- 姿勢（ポーズ）の既定値 ----------
  function defaultPose() {
    return {
      rootY: 0, rootZ: 0, rootPitch: 0, rootRoll: 0, rootYaw: 0,
      bellyPitch: 0, bellyYaw: 0, chestPitch: 0, chestYaw: 0,
      headPitch: 0.08, headYaw: 0, headRoll: 0, neck: 0,
      pelvisS: [1, 1, 1], bellyS: [1, 1, 1], chestS: [1, 1, 1], headS: [1, 1, 1],
      cheekL: 0, cheekR: 0, cheekJigL: [0, 0, 0], cheekJigR: [0, 0, 0],
      earL: [0, 0], earR: [0, 0],          // [後ろへ倒す, ぴくっ]
      nose: [0, 0], jaw: 0,
      // 手：地面の位置(モデル空間) と 口もとの位置(頭の静止座標) を up で混ぜる
      handL: { g: [2.0, 0.45, 4.5], h: [0.55, 2.0, 7.9], up: 0, spin: 0 },
      handR: { g: [-2.0, 0.45, 4.5], h: [-0.55, 2.0, 7.9], up: 0, spin: 0 },
      footL: [2.4, 0.45, -1.7], footR: [-2.4, 0.45, -1.7], footPitchL: 0, footPitchR: 0,
      tail: 0, lid: 1, happy: 0, bodyRoll: 0
    };
  }
  H.defaultPose = defaultPose;

  // ---------- ハムスター ----------
  function Hamster(gl, opt) {
    this.gl = gl;
    var body = this.body = H.buildBody(opt || {});
    this.pos = [0, 0, 0]; this.yaw = 0;
    this.pose = defaultPose();
    this.palette = new Float32Array(B.COUNT * 12);
    this.bw = []; for (var i = 0; i < B.COUNT; i++) this.bw.push({ p: [0, 0, 0], q: [0, 0, 0, 1], m: M.create() });
    this.touch = [0, -100, 0, 1];
    this.furScale = 1;
    this.molt = 0;        // 冬毛への進み（0:夏毛 〜 1:冬毛）
    this.puff = 0;        // 毛をふくらませる（ぶるぶるの瞬間）

    // --- 毛 ---
    this.furProg = G.program(FUR_VS, FUR_FS, ['aVert', 'aRoot', 'aNrm', 'aDir', 'aPar', 'aTip', 'aRootC', 'aBi', 'aBw']);
    var SEG = 3, strip = [];
    for (i = 0; i <= SEG; i++) { strip.push(i / SEG, -1, i / SEG, 1); }
    this.stripN = (SEG + 1) * 2;
    var stripBuf = G.buffer(new Float32Array(strip));
    var sb = G.buffer(body.strandBuf), st = body.stride;
    function furVao(vb, ib) {
      return G.vao([
        { loc: 0, buf: vb, size: 2 },
        { loc: 1, buf: ib, size: 3, stride: st, offset: 0, div: 1 },
        { loc: 2, buf: ib, size: 4, type: gl.BYTE, norm: true, stride: st, offset: 12, div: 1 },
        { loc: 3, buf: ib, size: 4, type: gl.BYTE, norm: true, stride: st, offset: 16, div: 1 },
        { loc: 4, buf: ib, size: 4, type: gl.UNSIGNED_BYTE, norm: true, stride: st, offset: 20, div: 1 },
        { loc: 5, buf: ib, size: 4, type: gl.UNSIGNED_BYTE, norm: true, stride: st, offset: 24, div: 1 },
        { loc: 6, buf: ib, size: 4, type: gl.UNSIGNED_BYTE, norm: true, stride: st, offset: 28, div: 1 },
        { loc: 7, buf: ib, size: 4, type: gl.UNSIGNED_BYTE, norm: false, stride: st, offset: 32, div: 1 },
        { loc: 8, buf: ib, size: 4, type: gl.UNSIGNED_BYTE, norm: true, stride: st, offset: 36, div: 1 }
      ]);
    }
    this.furVao = furVao(stripBuf, sb);
    this.strandCount = body.strandCount;

    // --- ひげ（同じシェーダー、節を多く） ---
    var WSEG = 9, wstrip = [];
    for (i = 0; i <= WSEG; i++) wstrip.push(i / WSEG, -1, i / WSEG, 1);
    this.wStripN = (WSEG + 1) * 2;
    var wn = body.whiskers.length, wbuf = new ArrayBuffer(wn * st), wf = new Float32Array(wbuf), wu = new Uint8Array(wbuf), wi8 = new Int8Array(wbuf);
    for (i = 0; i < wn; i++) {
      var wk = body.whiskers[i], o = i * st;
      wf[i * 10] = wk.root[0]; wf[i * 10 + 1] = wk.root[1]; wf[i * 10 + 2] = wk.root[2];
      var nn = H.sdfGrad(wk.root[0], wk.root[1], wk.root[2]);
      wi8[o + 12] = nn[0] * 127; wi8[o + 13] = nn[1] * 127; wi8[o + 14] = nn[2] * 127; wi8[o + 15] = (wk.r * 2 - 1) * 127;
      wi8[o + 16] = wk.dir[0] * 127; wi8[o + 17] = wk.dir[1] * 127; wi8[o + 18] = wk.dir[2] * 127; wi8[o + 19] = wk.side * 100;
      wu[o + 20] = H.clamp(wk.len / 4.0, 0, 1) * 255; wu[o + 21] = 0.13 * 255; wu[o + 22] = 0; wu[o + 23] = 255;
      wu[o + 24] = 250; wu[o + 25] = 246; wu[o + 26] = 240; wu[o + 27] = 255; wu[o + 28] = 236; wu[o + 29] = 228; wu[o + 30] = 220; wu[o + 31] = 0;
      wu[o + 32] = B.nose; wu[o + 33] = B.head; wu[o + 36] = 200; wu[o + 37] = 55;
    }
    this.whiskVao = furVao(G.buffer(new Float32Array(wstrip)), G.buffer(wbuf)); this.whiskN = wn;

    // --- 地肌 ---
    var m = body.mesh;
    this.skinProg = G.program(SKIN_VS, SKIN_FS, ['aPos', 'aNrm', 'aCol', 'aBi', 'aBw', 'aLen', 'aWin']);
    this.skinDepthProg = G.program(SKIN_VS, DEPTH_FS, ['aPos', 'aNrm', 'aCol', 'aBi', 'aBw', 'aLen', 'aWin']);
    this.skinVao = G.vao([
      { loc: 0, buf: G.buffer(m.pos), size: 3 }, { loc: 1, buf: G.buffer(m.nrm), size: 3 },
      { loc: 2, buf: G.buffer(m.col), size: 4, type: gl.UNSIGNED_BYTE, norm: true },
      { loc: 3, buf: G.buffer(m.bi), size: 4, type: gl.UNSIGNED_BYTE }, { loc: 4, buf: G.buffer(m.bw), size: 4, type: gl.UNSIGNED_BYTE, norm: true },
      { loc: 5, buf: G.buffer(m.flen), size: 1 },
      { loc: 6, buf: G.buffer(m.win), size: 2, type: gl.UNSIGNED_BYTE, norm: true }
    ], G.buffer(m.idx, gl.ELEMENT_ARRAY_BUFFER));
    this.skinCount = m.idx.length;

    // --- 剛体パーツ ---
    this.eyeProg = G.program(PART_VS, EYE_FS, ['aPos', 'aNrm', 'aUv']);
    this.fleshProg = G.program(PART_VS, FLESH_FS, ['aPos', 'aNrm', 'aUv']);
    this.partDepthProg = G.program(PART_VS, DEPTH_FS, ['aPos', 'aNrm', 'aUv']);
    function partVao(mesh) {
      var uv = mesh.uv ? new Float32Array(mesh.uv) : new Float32Array(mesh.pos.length / 3 * 2);
      return { vao: G.vao([{ loc: 0, buf: G.buffer(new Float32Array(mesh.pos)), size: 3 }, { loc: 1, buf: G.buffer(new Float32Array(mesh.nrm)), size: 3 }, { loc: 2, buf: G.buffer(uv), size: 2 }], G.buffer(new Uint16Array(mesh.idx), gl.ELEMENT_ARRAY_BUFFER)), n: mesh.idx.length };
    }
    this.sphere = partVao(H.sphere(28, 20));
    this.earVao = [partVao(body.ears[0]), partVao(body.ears[1])];
    this.pawF = partVao(body.pawFront); this.pawH = partVao(body.pawHind);
    this.tmpM = M.create(); this.tmpM2 = M.create();
  }

  // ----- FK：ポーズ → 各骨のワールド変換とスキニング行列 -----
  Hamster.prototype.solve = function () {
    var P = this.pose, bw = this.bw, self = this;
    var mq = Q.mul(Q.axis(0, 1, 0, this.yaw), Q.axis(0, 0, 1, P.bodyRoll));
    var mp = this.pos;
    function child(i, par, off, q) {
      var b = bw[i], pb = bw[par];
      var o = Q.rot(pb.q, off); b.p = [pb.p[0] + o[0], pb.p[1] + o[1], pb.p[2] + o[2]]; b.q = Q.mul(pb.q, q);
    }
    function off(a, b) { return V.sub(PIV[a], PIV[b]); }
    // 骨盤（モデルの根）
    var rp = V.add(PIV[B.pelvis], [0, P.rootY, P.rootZ]);
    // 寝ころがり用：体の軸まわりに回す
    var rr = Q.rot(Q.axis(0, 0, 1, P.bodyRoll), [rp[0], rp[1] - 3.0, rp[2]]); rr[1] += 3.0;
    var o0 = Q.rot(Q.axis(0, 1, 0, this.yaw), rr);
    bw[B.pelvis].p = [mp[0] + o0[0], mp[1] + o0[1], mp[2] + o0[2]];
    bw[B.pelvis].q = Q.mul(mq, Q.euler(P.rootPitch, P.rootYaw, P.rootRoll));
    child(B.belly, B.pelvis, off(B.belly, B.pelvis), Q.euler(P.bellyPitch, P.bellyYaw, 0));
    child(B.chest, B.belly, off(B.chest, B.belly), Q.euler(P.chestPitch, P.chestYaw, 0));
    child(B.head, B.chest, V.add(off(B.head, B.chest), [0, 0, P.neck || 0]), P.headQ || Q.euler(P.headPitch, P.headYaw, P.headRoll));
    child(B.nose, B.head, off(B.nose, B.head), Q.euler(P.nose[0], P.nose[1], 0));
    child(B.jaw, B.head, off(B.jaw, B.head), Q.euler(P.jaw, 0, 0));
    child(B.cheekL, B.head, V.add(off(B.cheekL, B.head), P.cheekJigL), [0, 0, 0, 1]);
    child(B.cheekR, B.head, V.add(off(B.cheekR, B.head), P.cheekJigR), [0, 0, 0, 1]);
    child(B.earL, B.head, off(B.earL, B.head), Q.mul(Q.axis(1, 0, 0, -P.earL[0] * 0.9), Q.axis(0, 0, 1, -P.earL[0] * 0.5 + P.earL[1])));
    child(B.earR, B.head, off(B.earR, B.head), Q.mul(Q.axis(1, 0, 0, -P.earR[0] * 0.9), Q.axis(0, 0, 1, P.earR[0] * 0.5 - P.earR[1])));
    child(B.tail, B.pelvis, off(B.tail, B.pelvis), Q.euler(-P.tail, 0, 0));

    // 手：地面と口もとを混ぜる
    var headB = bw[B.head], chestB = bw[B.chest], pelB = bw[B.pelvis];
    var qRoll = Q.axis(0, 0, 1, P.bodyRoll), qYaw = Q.axis(0, 1, 0, this.yaw);
    function modelPt(p) { var a = Q.rot(qRoll, [p[0], p[1] - 3.0, p[2]]); a[1] += 3.0; var r = Q.rot(qYaw, a); return [mp[0] + r[0], mp[1] + r[1], mp[2] + r[2]]; }
    function headPt(p) { var r = Q.rot(headB.q, V.sub(p, PIV[B.head])); return V.add(headB.p, r); }
    function hand(bi, armI, hp, sgn) {
      var g = modelPt(hp.g), h = headPt(hp.h), u = hp.up;
      if (hp.hc) { var hcp = V.add(chestB.p, Q.rot(chestB.q, V.sub(hp.h, PIV[B.chest]))); h = V.lerp(h, hcp, hp.hc); }
      var p = V.lerp(g, h, u);
      // 口もとでは手のひらを内に向け、指を上へ
      var qUp = Q.mul(headB.q, Q.mul(Q.axis(1, 0, 0, -1.25 + hp.spin), Q.axis(0, 0, 1, -sgn * 1.2)));
      var qg = mq;
      var q = [qg[0] + (qUp[0] - qg[0]) * u, qg[1] + (qUp[1] - qg[1]) * u, qg[2] + (qUp[2] - qg[2]) * u, qg[3] + (qUp[3] - qg[3]) * u];
      if (V.dot(qg, qUp) + qg[3] * qUp[3] < 0) q = [qg[0] - (qUp[0] + qg[0]) * u, qg[1] - (qUp[1] + qg[1]) * u, qg[2] - (qUp[2] + qg[2]) * u, qg[3] - (qUp[3] + qg[3]) * u];
      var l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]); q = [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
      bw[bi].p = p; bw[bi].q = q;
      // 腕は肩から手へ向ける
      var sh = V.add(chestB.p, Q.rot(chestB.q, off(armI, B.chest)));
      var a0 = V.norm(off(bi, armI));
      var loc = Q.rot([-chestB.q[0], -chestB.q[1], -chestB.q[2], chestB.q[3]], V.norm(V.sub(p, sh)));
      bw[armI].p = sh; bw[armI].q = Q.mul(chestB.q, Q.fromTo(a0, loc));
    }
    hand(B.handL, B.armL, P.handL, 1); hand(B.handR, B.armR, P.handR, -1);
    function foot(bi, thI, fp, pitch) {
      var p = modelPt(fp); bw[bi].p = p; bw[bi].q = Q.mul(mq, Q.axis(1, 0, 0, pitch));
      var hip = V.add(pelB.p, Q.rot(pelB.q, off(thI, B.pelvis)));
      var a0 = V.norm(off(bi, thI));
      var loc = Q.rot([-pelB.q[0], -pelB.q[1], -pelB.q[2], pelB.q[3]], V.norm(V.sub(p, hip)));
      bw[thI].p = hip; bw[thI].q = Q.mul(pelB.q, Q.fromTo(a0, loc));
    }
    foot(B.footL, B.thighL, P.footL, P.footPitchL); foot(B.footR, B.thighR, P.footR, P.footPitchR);

    // スキニング行列（3行ぶん）
    var ONE = [1, 1, 1], pal = this.palette, tm = this.tmpM;
    function cs(f) { // 頬袋のふくらみ：横へ大きく、後ろへものびる
      return [1 + f * 1.8, 1 + f * 1.0, 1 + f * 1.0];
    }
    for (var i = 0; i < B.COUNT; i++) {
      var s = ONE;
      if (i === B.pelvis) s = P.pelvisS; else if (i === B.belly) s = P.bellyS; else if (i === B.chest) s = P.chestS; else if (i === B.head) s = P.headS;
      else if (i === B.cheekL) s = cs(P.cheekL); else if (i === B.cheekR) s = cs(P.cheekR);
      M.trs(bw[i].m, bw[i].p, bw[i].q, ONE);
      M.trs(tm, bw[i].p, bw[i].q, s);
      var pv = PIV[i];
      var tx = tm[12] - (tm[0] * pv[0] + tm[4] * pv[1] + tm[8] * pv[2]);
      var ty = tm[13] - (tm[1] * pv[0] + tm[5] * pv[1] + tm[9] * pv[2]);
      var tz = tm[14] - (tm[2] * pv[0] + tm[6] * pv[1] + tm[10] * pv[2]);
      var o = i * 12;
      pal[o] = tm[0]; pal[o + 1] = tm[4]; pal[o + 2] = tm[8]; pal[o + 3] = tx;
      pal[o + 4] = tm[1]; pal[o + 5] = tm[5]; pal[o + 6] = tm[9]; pal[o + 7] = ty;
      pal[o + 8] = tm[2]; pal[o + 9] = tm[6]; pal[o + 10] = tm[10]; pal[o + 11] = tz;
    }
  };
  // 静止姿勢の点（どの骨に付くか指定）→ ワールド
  Hamster.prototype.restToWorld = function (bone, p) {
    var b = this.bw[bone]; var r = Q.rot(b.q, V.sub(p, PIV[bone])); return V.add(b.p, r);
  };
  Hamster.prototype.mouthWorld = function () { return this.restToWorld(B.head, [0, 2.45, 7.75]); };
  Hamster.prototype.headWorld = function () { return this.restToWorld(B.head, [0, 3.6, 5.6]); };

  function setCommon(gl, prog, env) {
    var u = prog.u;
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(u.uVP, false, env.vp);
    if (u.uCam) gl.uniform3fv(u.uCam, env.cam);
    if (u.uSunDir) gl.uniform3fv(u.uSunDir, env.sunDir);
    if (u.uSunCol) gl.uniform3fv(u.uSunCol, env.sunCol);
    if (u.uRimDir) gl.uniform3fv(u.uRimDir, env.rimDir);
    if (u.uRimCol) gl.uniform3fv(u.uRimCol, env.rimCol);
    if (u.uSkyCol) gl.uniform3fv(u.uSkyCol, env.skyCol);
    if (u.uGndCol) gl.uniform3fv(u.uGndCol, env.gndCol);
    if (u.uShVP) gl.uniformMatrix4fv(u.uShVP, false, env.shVP);
    if (u.uShTexel) gl.uniform2fv(u.uShTexel, env.shTexel);
    if (u.uShTex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, env.shTex); gl.uniform1i(u.uShTex, 0); }
    if (u.uFocus) gl.uniform4fv(u.uFocus, env.focus);
  }
  H.setCommon = setCommon;

  Hamster.prototype.partMatrix = function (bone, restCenter, scale) {
    // 骨に付いた剛体：world = Bone * T(restCenter - pivot) * S
    var b = this.bw[bone], m = this.tmpM2;
    var o = V.add(b.p, Q.rot(b.q, V.sub(restCenter, PIV[bone])));
    return M.trs(m, o, b.q, scale);
  };

  Hamster.prototype.drawParts = function (env, depthOnly) {
    var gl = this.gl, F = this.body.features, P = this.pose, self = this, R = this.body.eyeR;
    var prog;
    gl.disable(gl.CULL_FACE);
    if (!depthOnly) {
      // 目
      prog = this.eyeProg; setCommon(gl, prog, env);
      var lw = H.smooth(0.6, 0.9, this.molt);   // 目のまわりは生え変わりがおそい
      gl.uniform3fv(prog.u.uLidCol, [H.lerp(0.2, 0.8, lw), H.lerp(0.15, 0.78, lw), H.lerp(0.115, 0.74, lw)]);
      gl.uniform3fv(prog.u.uWinDir, env.winDir);
      gl.bindVertexArray(this.sphere.vao);
      [1, -1].forEach(function (s) {
        var b = self.bw[B.head];
        var c = s > 0 ? F.eyeL : F.eyeR;
        var o = V.add(b.p, Q.rot(b.q, V.sub(c, PIV[B.head])));
        // 目の向き：外向きに少し傾ける（まぶたが水平になるように頭の回転を使う）
        var m = M.trs(self.tmpM2, o, b.q, [R, R, R]);
        gl.uniformMatrix4fv(prog.u.uModel, false, m);
        gl.uniform4f(prog.u.uLid, P.lid, P.happy, s, 0);
        var eo = V.norm(V.sub(c, [0, 3.7, 5.3])), eh = V.norm(V.cross([0, 1, 0], eo));
        gl.uniform3fv(prog.u.uEyeH, eh);
        gl.drawElements(gl.TRIANGLES, self.sphere.n, gl.UNSIGNED_SHORT, 0);
      });
    }
    prog = depthOnly ? this.partDepthProg : this.fleshProg; setCommon(gl, prog, env);
    function flesh(kind, col) { if (!depthOnly) { gl.uniform4f(prog.u.uFlesh, kind, 0, 0, 0); gl.uniform3fv(prog.u.uFleshCol, col); } }
    // 鼻
    if (!depthOnly) {
      flesh(1, [0.78, 0.36, 0.36]);
      gl.bindVertexArray(this.sphere.vao);
      gl.uniformMatrix4fv(prog.u.uModel, false, this.partMatrix(B.nose, [F.nose[0], F.nose[1] + 0.02, F.nose[2] - 0.2], [0.36, 0.27, 0.3]));
      gl.drawElements(gl.TRIANGLES, this.sphere.n, gl.UNSIGNED_SHORT, 0);
    }
    // 耳
    flesh(2, [0.5, 0.3, 0.28]);
    for (var e = 0; e < 2; e++) {
      var bone = e === 0 ? B.earL : B.earR, b = this.bw[bone];
      var m = M.trs(this.tmpM2, V.sub(b.p, Q.rot(b.q, PIV[bone])), b.q, [1, 1, 1]);
      gl.uniformMatrix4fv(prog.u.uModel, false, m);
      gl.bindVertexArray(this.earVao[e].vao); gl.drawElements(gl.TRIANGLES, this.earVao[e].n, gl.UNSIGNED_SHORT, 0);
    }
    // 手足
    flesh(0, [0.86, 0.5, 0.47]);
    var paws = [[B.handL, this.pawF, 1], [B.handR, this.pawF, -1], [B.footL, this.pawH, 1], [B.footR, this.pawH, -1]];
    for (var i = 0; i < 4; i++) {
      var pb = this.bw[paws[i][0]];
      var pm = M.trs(this.tmpM2, pb.p, pb.q, [paws[i][2] * 1.25, 1.25, 1.25]);
      gl.uniformMatrix4fv(prog.u.uModel, false, pm);
      gl.bindVertexArray(paws[i][1].vao); gl.drawElements(gl.TRIANGLES, paws[i][1].n, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
  };

  Hamster.prototype.drawShadow = function (env) {
    var gl = this.gl, prog = this.skinDepthProg;
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.u.uVP, false, env.vp);
    gl.uniform4fv(prog.u.uBones, this.palette);
    gl.uniform4f(prog.u.uCheek, this.pose.cheekL, this.pose.cheekR, 0, 0);
    gl.uniform1f(prog.u.uInflate, 0.5);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.bindVertexArray(this.skinVao); gl.drawElements(gl.TRIANGLES, this.skinCount, gl.UNSIGNED_INT, 0);
    this.drawParts(env, true);
  };

  Hamster.prototype.draw = function (env, quality) {
    var gl = this.gl, prog, P = this.pose;
    // 地肌
    prog = this.skinProg; setCommon(gl, prog, env);
    gl.uniform4fv(prog.u.uBones, this.palette);
    gl.uniform4f(prog.u.uCheek, P.cheekL, P.cheekR, 0, 0);
    gl.uniform1f(prog.u.uInflate, 0.0);
    gl.uniform4f(prog.u.uMolt, this.molt, 0, 0, 0);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.bindVertexArray(this.skinVao); gl.drawElements(gl.TRIANGLES, this.skinCount, gl.UNSIGNED_INT, 0);
    this.drawParts(env, false);
    // 毛
    gl.disable(gl.CULL_FACE);
    prog = this.furProg; setCommon(gl, prog, env);
    gl.uniform4fv(prog.u.uBones, this.palette);
    gl.uniform4f(prog.u.uCheek, P.cheekL, P.cheekR, 0, 0);
    gl.uniform4fv(prog.u.uTouch, this.touch);
    var frac = quality || 1;
    // 冬毛は密でふかふか：少し長く、寝ぐせを弱くして立たせる
    var fluff = this.molt * 0.12 + this.puff;
    gl.uniform4f(prog.u.uMolt, this.molt, 0, 0, 0);
    gl.uniform4f(prog.u.uFur, this.furScale * (1 + fluff), 1.0 / Math.sqrt(frac), 1.0 - 0.25 * this.molt - Math.min(0.5, this.puff * 1.6), 0.0);
    gl.uniform4f(prog.u.uFur2, 0, 0.16, 0.3, 1.0);
    gl.bindVertexArray(this.furVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, this.stripN, Math.floor(this.strandCount * frac));
    // ひげ
    gl.uniform4f(prog.u.uFur, 2.0, 1.0, 0.6, this.whiskAmp || 0.03);
    gl.uniform4f(prog.u.uFur2, 0, 0.4, 0.9, 0.95);
    gl.bindVertexArray(this.whiskVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, this.wStripN, this.whiskN);
    gl.bindVertexArray(null);
  };

  H.Hamster = Hamster;
})();
