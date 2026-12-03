// scene.js — 舞台（ケージの中）：床材のウッドチップ、トレイの壁、奥にぼけた部屋
(function () {
  'use strict';
  var H = window.HAM, V = H.V, M = H.M, G = H.G;

  // 床のゆるい起伏
  H.floorH = function (x, z) {
    return 0.35 + 0.55 * (H.noise3(x * 0.11 + 5, 0.5, z * 0.11 + 9) - 0.5) + 0.2 * (H.noise3(x * 0.37, 2.5, z * 0.37) - 0.5);
  };
  var FLOOR = H.FLOOR = { x0: -30, x1: 30, z0: -24, z1: 22 };

  // ---------- 床材（カールした木のけずりくず） ----------
  var CHIP_VS = H.GLSL_COMMON + [
    'attribute vec2 aVert; attribute vec3 aIPos; attribute vec4 aIRot; attribute vec4 aICol; attribute vec4 aIPar;',
    'uniform vec4 uSnow;',  // x:雪の量(0〜1)
    'varying vec3 vN; varying vec3 vW; varying vec4 vC; varying vec4 vUv;',
    'void main(){',
    // 上の層のチップから先に雪をかぶる
    '  float sthr=mix(0.78,0.1,(aICol.a-0.42)/0.58)+(aIRot.w-0.5)*0.24;',
    '  float sn=smoothstep(sthr-0.12,sthr+0.12,uSnow.x*1.3-0.14);',
    '  float t=aVert.x*2.0-1.0; float len=aIPar.x; float wid=aIPar.y; float curl=aIPar.z;',
    '  float ang=t*curl; float k=max(abs(curl),0.05)*sign(curl+0.0001);',
    '  vec3 lp=vec3(sin(ang)/k*len*0.5, (1.0-cos(ang))/k*len*0.5, aVert.y*wid*0.5*(1.0-0.25*t*t))*(1.0-0.22*sn);',
    '  vec3 ln=vec3(-sin(ang),cos(ang),0.0);',
    // ねじれ
    '  float tw=aIPar.w*t; float ct=cos(tw), st=sin(tw);',
    '  lp=vec3(lp.x, lp.y*ct-lp.z*st, lp.y*st+lp.z*ct); ln=vec3(ln.x, ln.y*ct-ln.z*st, ln.y*st+ln.z*ct);',
    // 傾き（X軸・Z軸）→ ヨー
    '  float ca=cos(aIRot.y), sa=sin(aIRot.y); lp=vec3(lp.x*ca-lp.y*sa, lp.x*sa+lp.y*ca, lp.z); ln=vec3(ln.x*ca-ln.y*sa, ln.x*sa+ln.y*ca, ln.z);',
    '  float cb=cos(aIRot.z), sb=sin(aIRot.z); lp=vec3(lp.x, lp.y*cb-lp.z*sb, lp.y*sb+lp.z*cb); ln=vec3(ln.x, ln.y*cb-ln.z*sb, ln.y*sb+ln.z*cb);',
    '  float cy=cos(aIRot.x), sy=sin(aIRot.x); lp=vec3(lp.x*cy+lp.z*sy, lp.y, -lp.x*sy+lp.z*cy); ln=vec3(ln.x*cy+ln.z*sy, ln.y, -ln.x*sy+ln.z*cy);',
    '  vec3 wp=aIPos+lp; vW=wp; vN=ln; vC=aICol; vUv=vec4(aVert.x,aVert.y,aIRot.w,sn);',
    '  gl_Position=uVP*vec4(wp,1.0);',
    '}'
  ].join('\n');
  var CHIP_FS = H.GLSL_COMMON + [
    'varying vec3 vN; varying vec3 vW; varying vec4 vC; varying vec4 vUv;',
    'void main(){',
    '  vec3 N=normalize(vN); vec3 Vv=normalize(uCam-vW); float facing=dot(N,Vv); if(facing<0.0) N=-N;',
    '  float sn=vUv.w; N=normalize(mix(N,vec3(0.0,1.0,0.0),sn*0.55));',
    '  float nl=dot(N,uSunDir);',
    '  float sh=shadowSoft(vW+N*0.05,0.0022,3.2,gl_FragCoord.xy);',
    // 木目の細いすじ
    '  float g=sin(vUv.y*9.0+vUv.z*40.0+sin(vUv.x*5.0+vUv.z*20.0)*1.5)*0.5+0.5;',
    '  float g2=sin(vUv.y*31.0+vUv.z*77.0)*0.5+0.5;',
    '  vec3 alb=pow(vC.rgb,vec3(2.2))*(0.86+0.14*g)*(0.94+0.06*g2);',
    '  alb*=mix(0.8,1.0,smoothstep(1.0,0.75,abs(vUv.y)));',
    '  float ao=vC.a;',
    // 雪：白く、影は青く、ところどころきらめく
    '  alb=mix(alb,vec3(0.76,0.81,0.9)*(0.95+0.05*g2),sn); ao=mix(ao,0.62+0.38*ao,sn);',
    '  float diff=clamp(nl,0.0,1.0)+clamp(-nl,0.0,1.0)*0.28;', // 薄いので裏からも少し透ける
    '  vec3 c=alb*(hemi(N)*ao+uSunCol*diff*sh*mix(0.7,1.0,ao)+uRimCol*clamp(dot(N,uRimDir),0.0,1.0)*0.35*ao);',
    '  vec3 Hh=normalize(uSunDir+Vv); c+=uSunCol*pow(max(dot(N,Hh),0.0),18.0)*0.035*sh;',
    '  float glint=step(0.93,vUv.z)*pow(fract(vUv.z*61.0+dot(Vv,vec3(7.1,3.3,5.7))),12.0); c+=uSunCol*glint*sn*sh*1.6;',
    '  gl_FragColor=vec4(tone(c),cocOf(1.0/gl_FragCoord.w));',
    '}'
  ].join('\n');

  // ---------- 汎用の静的メッシュ（床の下地・壁など） ----------
  var STAT_VS = H.GLSL_COMMON + [
    'attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv;',
    'uniform mat4 uModel;',
    'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec2 vUv;',
    'void main(){ vec4 w=uModel*vec4(aPos,1.0); vW=w.xyz; vN=mat3(uModel)*aNrm; vL=aPos; vUv=aUv; gl_Position=uVP*w; }'
  ].join('\n');
  var STAT_FS = H.GLSL_COMMON + [
    'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec2 vUv;',
    'uniform vec4 uMat;',   // x:種類 y:つや z: w:
    'uniform vec3 uCol; uniform sampler2D uTex; uniform sampler2D uTex2;',
    'float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }',
    'void main(){',
    '  vec3 N=normalize(vN); vec3 Vv=normalize(uCam-vW); if(dot(N,Vv)<0.0) N=-N;',
    '  vec3 alb=uCol; float spec=uMat.y; float shin=40.0; float aoK=1.0; vec3 emis=vec3(0.0);',
    '  if(uMat.x<0.5){',
    // 床の下地：チップのすきまから見える暗い層
    '    float n=vn(vW.xz*3.0)*0.5+vn(vW.xz*9.0)*0.5; alb=uCol*(0.45+0.4*n); aoK=0.55;',
    '  } else if(uMat.x<1.5){',
    // トレイの壁（つやのあるプラスチック）
    '    alb=uCol*(0.96+0.04*vn(vW.xy*6.0)); shin=60.0;',
    '    aoK=mix(0.55,1.0,smoothstep(0.0,5.0,vW.y));',
    '  } else if(uMat.x<2.5){',
    // 奥の部屋（あらかじめぼかした絵）
    '    vec3 t=mix(texture2D(uTex,vUv).rgb,texture2D(uTex2,vUv).rgb,uMat.z)*uMat.w; gl_FragColor=vec4(t,1.0); return;',
    '  } else if(uMat.x<3.5){',
    // 陶器（うわぐすりのつや）
    '    alb=uCol*(0.97+0.03*vn(vL.xz*14.0)); shin=120.0;',
    '    alb=mix(alb,uCol*vec3(0.55,0.75,1.0)*0.9,smoothstep(0.86,0.9,vUv.y)*uMat.z);', // ふちの色
    '  } else if(uMat.x<4.5){',
    // 木（板の木目）
    '    vec3 q=vL*uMat.z; float gr=vn(vec2(q.x*0.6+vn(q.xy*0.7)*2.0,q.y*9.0))*0.6+vn(vec2(q.x*2.0,q.y*30.0+q.z*30.0))*0.4;',
    '    alb=uCol*(0.72+0.4*gr); alb=mix(alb,alb*vec3(0.8,0.7,0.6),smoothstep(0.6,0.9,vn(q.xy*vec2(0.3,3.0)+7.0)));',
    '    shin=14.0;',
    '    if(uMat.w>0.5){',   // 家の正面：アーチ形の入口（中は暗い）
    '      vec2 d=vec2(vUv.x-0.5,vUv.y); float arch=max(abs(d.x)-0.2, d.y-0.42); float r=length(vec2(d.x,max(d.y-0.42,0.0)));',
    '      float inside=step(abs(d.x),0.2)*step(d.y,0.42)+step(r,0.2)*step(0.42,d.y); inside=clamp(inside,0.0,1.0);',
    '      float edge=smoothstep(0.24,0.2,max(abs(d.x),r))*step(d.y,0.66);',
    '      alb=mix(alb,alb*0.7,edge*(1.0-inside)); alb=mix(alb,vec3(0.035,0.025,0.02)+uCol*0.05*smoothstep(0.3,0.0,d.y),inside); spec*=1.0-inside;',
    '    }',
    '  } else if(uMat.x<5.5){',
    // 砂（細かい粒ときらめき）
    '    float n=vn(vW.xz*7.0)*0.5+vn(vW.xz*23.0)*0.5; alb=uCol*(0.8+0.25*n);',
    '    float sp=step(0.992,hash21(floor(vW.xz*42.0))); spec=sp*2.5; shin=60.0;',
    '    N=normalize(N+vec3(vn(vW.xz*30.0)-0.5,0.0,vn(vW.xz*30.0+9.0)-0.5)*0.5);',
    '  } else if(uMat.x<6.5){',
    // 回し車（プラスチック）。走る面には細い横すじ
    '    float rid=smoothstep(0.35,0.5,abs(fract(vUv.x*uMat.z)-0.5)); alb=uCol*mix(1.0,0.82,rid*uMat.w); shin=50.0;',
    '  } else if(uMat.x<7.5){',
    // 雪（ふんわりした起伏・青い影・きらめき）
    '    float n=vn(vW.xz*1.7)*0.6+vn(vW.xz*6.0)*0.4; alb=uCol*(0.9+0.1*n);',
    '    N=normalize(N+vec3(vn(vW.xz*3.1)-0.5,0.0,vn(vW.xz*3.1+7.0)-0.5)*0.42+vec3(vn(vW.xz*11.0)-0.5,0.0,vn(vW.xz*11.0+3.0)-0.5)*0.2);',
    '    float cell=hash21(floor(vW.xz*24.0)); float tw=pow(fract(cell*37.0+dot(Vv,vec3(7.1,3.3,5.7))),14.0);',
    '    emis=uSunCol*step(0.9,cell)*tw*1.5; spec=0.0;',
    '  }',
    '  float nl=clamp(dot(N,uSunDir),0.0,1.0);',
    '  float sh=shadowSoft(vW+N*0.06,0.0025,3.5,gl_FragCoord.xy);',
    '  vec3 Hh=normalize(uSunDir+Vv);',
    '  vec3 c=alb*(hemi(N)*aoK+uSunCol*nl*sh)+uSunCol*pow(max(dot(N,Hh),0.0),shin)*spec*sh+emis*sh;',
    '  float fr=pow(1.0-max(dot(N,Vv),0.0),4.0); c+=uSkyCol*fr*spec*1.5;',
    '  gl_FragColor=vec4(tone(c),cocOf(1.0/gl_FragCoord.w));',
    '}'
  ].join('\n');
  H.STAT_VS = STAT_VS;

  // ---------- 降ってくるもの（雪・花びら）：位置は時間から頂点シェーダーで決める ----------
  var FLAKE_VS = H.GLSL_COMMON + [
    'attribute vec2 aPos; attribute vec4 aSeed;',
    'uniform vec4 uFlake;',  // x:量(0〜1) y:時間 z:種類(0雪 1花びら)
    'varying vec4 vC; varying vec2 vQ;',
    'void main(){',
    '  float pet=uFlake.z; float gate=fract(aSeed.w*7.13);',
    '  float sp=mix(mix(2.4,5.2,aSeed.w),mix(1.6,3.2,aSeed.w),pet);',
    '  float y=mod(aSeed.y*34.0-uFlake.y*sp,34.0)-1.0;',
    '  float ph=aSeed.w*40.0+uFlake.y*(0.7+aSeed.z);',
    '  vec3 wp=vec3(-34.0+aSeed.x*68.0+sin(ph)*mix(1.2,2.4,pet), y, -23.0+aSeed.z*47.0+cos(ph*0.8)*mix(0.9,1.8,pet));',
    '  float on=smoothstep(gate,gate+0.06,uFlake.x)*smoothstep(-0.9,0.7,y)*smoothstep(3.5,8.0,distance(uCam,wp));',
    '  float size=mix(0.085+0.13*fract(aSeed.w*3.7),0.2+0.14*fract(aSeed.w*3.7),pet)*on;',
    '  vec3 r=normalize(cross(vec3(0.0,1.0,0.0),uCam-wp)); vec3 u=vec3(0.0,1.0,0.0);',
    // 花びらはひらひら回る（細長い形）
    '  float a=ph*1.7*pet; vec2 q=vec2(aPos.x,aPos.y*mix(1.0,0.5+0.35*sin(ph*2.3),pet));',
    '  vec2 p=vec2(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a));',
    '  wp+=(r*p.x+u*p.y)*size;',
    '  gl_Position=uVP*vec4(wp,1.0);',
    '  vec3 alb=mix(vec3(0.92,0.95,1.0),mix(vec3(1.0,0.36,0.52),vec3(1.0,0.6,0.72),fract(aSeed.w*5.3)),pet);',
    '  vec3 c=alb*(hemi(vec3(0.0,1.0,0.0))+uSunCol*0.55)*mix(1.0,0.5,pet);',
    '  vC=vec4(tone(c),cocOf(gl_Position.w)); vQ=aPos;',
    '}'
  ].join('\n');
  var FLAKE_FS = 'precision mediump float; varying vec4 vC; varying vec2 vQ; void main(){ if(dot(vQ,vQ)>1.0) discard; gl_FragColor=vC; }';

  function srgb(r, g, b) { return [Math.pow(r / 255, 2.2), Math.pow(g / 255, 2.2), Math.pow(b / 255, 2.2)]; }

  // 奥の部屋の絵（やわらかい形だけ。ピントの外なので大きくぼかす）
  function paintRoom(winter) {
    var W = 512, Hh = 256, c = document.createElement('canvas'); c.width = W; c.height = Hh;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, Hh);
    if (winter) { g.addColorStop(0, '#dfe4ee'); g.addColorStop(0.55, '#ccd3e0'); g.addColorStop(1, '#8f93a6'); }
    else { g.addColorStop(0, '#e9dcc8'); g.addColorStop(0.55, '#e2d0b6'); g.addColorStop(1, '#b89a78'); }
    x.fillStyle = g; x.fillRect(0, 0, W, Hh);
    function blob(cx, cy, rx, ry, col, a) {
      var gr = x.createRadialGradient(cx, cy, 0, cx, cy, 1);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.save(); x.globalAlpha = a; x.translate(cx, cy); x.scale(rx, ry); x.translate(-cx, -cy); x.fillStyle = gr; x.fillRect(cx - 1, cy - 1, 2, 2); x.restore();
    }
    // 窓（左奥から光）
    if (winter) {
      // 窓の外は雪げしき（青白い空、下に積もった雪、降る雪のつぶ）
      var wg = x.createLinearGradient(0, 8, 0, 158); wg.addColorStop(0, '#c9dcf4'); wg.addColorStop(0.6, '#e6f0fb'); wg.addColorStop(1, '#ffffff');
      x.fillStyle = wg; x.fillRect(40, 8, 150, 150);
      x.fillStyle = '#ffffff'; x.beginPath(); x.ellipse(80, 160, 60, 26, 0, 0, 6.2832); x.ellipse(160, 164, 50, 22, 0, 0, 6.2832); x.fill();
      var fr = new H.RNG(99); for (var fI = 0; fI < 46; fI++) { x.globalAlpha = 0.9; x.beginPath(); x.arc(44 + fr.next() * 142, 12 + fr.next() * 140, 1.6 + fr.next() * 2.4, 0, 6.2832); x.fill(); }
      x.globalAlpha = 1;
      x.fillStyle = '#c2c8d6'; x.fillRect(110, 8, 8, 150); x.fillRect(40, 78, 150, 7);
      blob(115, 80, 190, 150, 'rgba(226,238,255,1)', 0.7);
      x.fillStyle = '#e6e6f0'; x.globalAlpha = 0.9; x.fillRect(190, 0, 38, 190); x.fillRect(8, 0, 34, 190); x.globalAlpha = 1;
    } else {
    x.fillStyle = '#fffaf0'; x.globalAlpha = 0.95; x.fillRect(40, 8, 150, 150); x.globalAlpha = 1;
    x.fillStyle = '#d9c6a8'; x.fillRect(110, 8, 8, 150); x.fillRect(40, 78, 150, 7);
    blob(115, 80, 190, 150, 'rgba(255,250,235,1)', 0.75);
    // カーテン
    x.fillStyle = '#f3e3cf'; x.globalAlpha = 0.9; x.fillRect(190, 0, 38, 190); x.fillRect(8, 0, 34, 190); x.globalAlpha = 1;
    }
    // 観葉植物
    blob(330, 110, 55, 70, 'rgba(92,130,78,1)', 0.85); blob(352, 80, 36, 44, 'rgba(120,160,92,1)', 0.8);
    blob(336, 190, 30, 40, 'rgba(180,120,90,1)', 0.8);
    // 冬はあたたかい明かりをともす
    if (winter) { blob(452, 30, 80, 70, 'rgba(255,196,120,1)', 0.85); blob(452, 30, 26, 24, 'rgba(255,240,200,1)', 0.95); }
    // 棚と本
    x.fillStyle = '#a98562'; x.globalAlpha = 0.8; x.fillRect(400, 60, 112, 12); x.fillRect(400, 150, 112, 12); x.globalAlpha = 1;
    var cols = ['#c9756a', '#6f93b5', '#e2c36a', '#8fb08a', '#b98ab0'];
    for (var i = 0; i < 9; i++) { x.fillStyle = cols[i % 5]; x.globalAlpha = 0.8; x.fillRect(408 + i * 11, 94 + (i % 3) * 4, 9, 56 - (i % 3) * 4); }
    x.globalAlpha = 1;
    // 床
    g = x.createLinearGradient(0, 200, 0, Hh); g.addColorStop(0, winter ? 'rgba(120,112,118,0)' : 'rgba(150,115,84,0)'); g.addColorStop(1, winter ? 'rgba(116,108,116,1)' : 'rgba(140,104,74,1)');
    x.fillStyle = g; x.fillRect(0, 200, W, 56);
    // ぼかす（縮小と拡大を重ねる。Safari は ctx.filter 非対応のため）
    var t = document.createElement('canvas'), tx = t.getContext('2d');
    for (var p = 0; p < 3; p++) {
      t.width = W / 8; t.height = Hh / 8; tx.imageSmoothingEnabled = true; tx.drawImage(c, 0, 0, t.width, t.height);
      x.imageSmoothingEnabled = true; x.globalAlpha = 1; x.drawImage(t, 0, 0, W, Hh);
    }
    // ケージの金網（縦のワイヤー、ぼけて白く）
    return c;
  }

  function Scene(gl) {
    this.gl = gl;
    var rng = new H.RNG(777);
    // ----- チップ -----
    var SEG = 4, strip = [];
    for (var i = 0; i <= SEG; i++) strip.push(i / SEG, -1, i / SEG, 1);
    this.chipStripN = (SEG + 1) * 2;
    var N = this.chipCount = 34000, FL = 15, data = new Float32Array(N * FL);
    var PAL = [[236, 208, 164], [244, 222, 184], [226, 192, 142], [214, 180, 132], [248, 232, 204], [232, 200, 150], [240, 214, 170]];
    for (i = 0; i < N; i++) {
      // 手前中央（遊ぶ場所）ほど密に
      var x, z, tries = 0;
      do {
        x = rng.range(FLOOR.x0, FLOOR.x1); z = rng.range(FLOOR.z0, FLOOR.z1);
        var d = Math.sqrt(x * x * 0.5 + (z - 2) * (z - 2)) / 30; tries++;
      } while (rng.next() > 1.0 - d * 0.75 && tries < 6);
      var far = H.smooth(4, -22, z);
      var layer = rng.next();
      var big = 1 + far * 0.9;
      var len = rng.range(0.9, 2.6) * big, wid = rng.range(0.35, 0.95) * big;
      var o = i * FL;
      data[o] = x; data[o + 1] = H.floorH(x, z) - 0.28 + layer * 0.42; data[o + 2] = z;
      data[o + 3] = rng.range(0, 6.283);                     // ヨー
      data[o + 4] = rng.gauss() * 0.22;                      // 傾き
      data[o + 5] = rng.gauss() * 0.28;
      data[o + 6] = rng.next();                              // 木目の種
      var pc = PAL[Math.floor(rng.next() * PAL.length)], br = rng.range(0.9, 1.06);
      data[o + 7] = Math.min(1, pc[0] / 255 * br); data[o + 8] = Math.min(1, pc[1] / 255 * br); data[o + 9] = Math.min(1, pc[2] / 255 * br);
      data[o + 10] = 0.42 + 0.58 * layer;                    // 下の層ほど暗い
      data[o + 11] = len; data[o + 12] = wid;
      data[o + 13] = rng.next() < 0.3 ? rng.range(1.2, 3.0) * (rng.next() < 0.5 ? -1 : 1) : rng.gauss() * 0.5; // カール
      data[o + 14] = rng.gauss() * 0.5;                      // ねじれ
    }
    this.chipProg = G.program(CHIP_VS, CHIP_FS, ['aVert', 'aIPos', 'aIRot', 'aICol', 'aIPar']);
    this.chipDepthProg = G.program(CHIP_VS, 'precision mediump float; void main(){ gl_FragColor=vec4(1.0); }', ['aVert', 'aIPos', 'aIRot', 'aICol', 'aIPar']);
    var ib = G.buffer(data), st = FL * 4;
    this.chipVao = G.vao([
      { loc: 0, buf: G.buffer(new Float32Array(strip)), size: 2 },
      { loc: 1, buf: ib, size: 3, stride: st, offset: 0, div: 1 },
      { loc: 2, buf: ib, size: 4, stride: st, offset: 12, div: 1 },
      { loc: 3, buf: ib, size: 4, stride: st, offset: 28, div: 1 },
      { loc: 4, buf: ib, size: 4, stride: st, offset: 44, div: 1 }
    ]);

    // ----- 静的メッシュ -----
    this.statProg = G.program(STAT_VS, STAT_FS, ['aPos', 'aNrm', 'aUv']);
    function mk(pos, nrm, uv, idx) {
      return { vao: G.vao([{ loc: 0, buf: G.buffer(new Float32Array(pos)), size: 3 }, { loc: 1, buf: G.buffer(new Float32Array(nrm)), size: 3 }, { loc: 2, buf: G.buffer(new Float32Array(uv)), size: 2 }], G.buffer(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER)), n: idx.length };
    }
    H.mkMesh = mk;
    // 床の下地（起伏つきの格子）
    var gp = [], gn = [], gu = [], gi = [], GX = 40, GZ = 32;
    for (var j = 0; j <= GZ; j++) for (i = 0; i <= GX; i++) {
      var fx = H.lerp(FLOOR.x0 - 6, FLOOR.x1 + 6, i / GX), fz = H.lerp(FLOOR.z0 - 2, FLOOR.z1 + 14, j / GZ);
      gp.push(fx, H.floorH(fx, fz) - 0.3, fz); gn.push(0, 1, 0); gu.push(i / GX, j / GZ);
    }
    for (j = 0; j < GZ; j++) for (i = 0; i < GX; i++) { var a = j * (GX + 1) + i, b = a + GX + 1; gi.push(a, b, a + 1, a + 1, b, b + 1); }
    this.ground = mk(gp, gn, gu, gi);
    // トレイの壁（奥と左右）
    var wp = [], wn = [], wu = [], wi = [];
    function quad(p0, p1, p2, p3, n) { var bI = wp.length / 3; [p0, p1, p2, p3].forEach(function (p) { wp.push(p[0], p[1], p[2]); wn.push(n[0], n[1], n[2]); }); wu.push(0, 0, 1, 0, 1, 1, 0, 1); wi.push(bI, bI + 1, bI + 2, bI, bI + 2, bI + 3); }
    var X0 = FLOOR.x0, X1 = FLOOR.x1, Z0 = FLOOR.z0, WH = 9.5;
    quad([X0, -1, Z0], [X1, -1, Z0], [X1, WH, Z0], [X0, WH, Z0], [0, 0, 1]);
    quad([X0, -1, 30], [X0, -1, Z0], [X0, WH, Z0], [X0, WH, 30], [1, 0, 0]);
    quad([X1, -1, Z0], [X1, -1, 30], [X1, WH, 30], [X1, WH, Z0], [-1, 0, 0]);
    // 壁のふち（上面）
    quad([X0 - 1.2, WH, Z0 - 1.2], [X1 + 1.2, WH, Z0 - 1.2], [X1 + 1.2, WH, Z0], [X0 - 1.2, WH, Z0], [0, 1, 0]);
    this.walls = mk(wp, wn, wu, wi);
    // 奥の部屋
    var bz = -95, bw = 85;
    this.backdrop = mk([-bw, -22, bz, bw, -22, bz, bw, 63, bz, -bw, 63, bz], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 1, 1, 1, 0, 0, 0], [0, 1, 2, 0, 2, 3]);
    this.roomTex = G.tex(0, 0, { source: paintRoom(false) });
    this.roomTexW = G.tex(0, 0, { source: paintRoom(true) });
    this.ident = M.create();
    this.colGround = srgb(196, 160, 112); this.colWall = srgb(168, 214, 206);

    // ----- 雪の層（床材の上にふんわり積もる。量に応じて下からせり上がる） -----
    var SX = 76, SZ = 60, sp = [], sn = [], su = [], si = [];
    function snowH(px, pz) {
      var hh = H.floorH(px, pz) + 0.2 * (H.noise3(px * 0.42 + 3, 1.5, pz * 0.42) - 0.5) + 0.09 * (H.noise3(px * 1.3, 7.5, pz * 1.3 + 4) - 0.5);
      hh += 0.55 * H.smooth(-18.5, -24, pz) + 0.4 * H.smooth(24, 30, Math.abs(px));    // 壁ぎわの吹きだまり
      // 皿のまわりは低く（中へ入りこまない）
      var LY = H.LAYOUT; if (LY) {
        var db = Math.sqrt((px - LY.bowl[0]) * (px - LY.bowl[0]) + (pz - LY.bowl[2]) * (pz - LY.bowl[2])); hh -= 0.5 * H.smooth(LY.bowlR + 0.9, LY.bowlR - 0.3, db);
        var ds = Math.sqrt((px - LY.sand[0]) * (px - LY.sand[0]) + (pz - LY.sand[2]) * (pz - LY.sand[2])); hh -= 0.5 * H.smooth(LY.sandR + 1.2, LY.sandR, ds);
      }
      return hh;
    }
    this.snowH = snowH;
    for (j = 0; j <= SZ; j++) for (i = 0; i <= SX; i++) {
      var sx = H.lerp(FLOOR.x0 - 6, FLOOR.x1 + 6, i / SX), sz = H.lerp(FLOOR.z0 - 2, FLOOR.z1 + 14, j / SZ), e = 0.4;
      var h0 = snowH(sx, sz), nx = snowH(sx - e, sz) - snowH(sx + e, sz), nz = snowH(sx, sz - e) - snowH(sx, sz + e), nl = Math.sqrt(nx * nx + 4 * e * e + nz * nz);
      sp.push(sx, h0, sz); sn.push(nx / nl, 2 * e / nl, nz / nl); su.push(i / SX, j / SZ);
    }
    for (j = 0; j < SZ; j++) for (i = 0; i < SX; i++) { a = j * (SX + 1) + i; b = a + SX + 1; si.push(a, b, a + 1, a + 1, b, b + 1); }
    this.snowMesh = mk(sp, sn, su, si);
    this.colSnow = [0.74, 0.79, 0.88];
    this.snowM = M.create();

    // ----- 降ってくる粒 -----
    var NF = this.flakeN = 720, fd = new Float32Array(NF * 4), frng = new H.RNG(31);
    for (i = 0; i < NF * 4; i++) fd[i] = frng.next();
    this.flakeProg = G.program(FLAKE_VS, FLAKE_FS, ['aPos', 'aSeed']);
    this.flakeVao = G.vao([
      { loc: 0, buf: G.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), size: 2 },
      { loc: 1, buf: G.buffer(fd), size: 4, div: 1 }
    ]);
    // 季節の状態（game.js が毎フレーム書きかえる）
    this.snow = 0;        // 床の雪の量
    this.roomMix = 0;     // 背景：0 あたたかい季節 〜 1 冬
    this.roomGain = 1;    // 背景の明るさ（夕ぐれで暗くなる）
    this.fall = 0;        // 降る雪の量
    this.petal = 0;       // 舞う花びらの量
    this.time = 0;
  }

  Scene.prototype.drawShadow = function (env) {
    var gl = this.gl, prog = this.chipDepthProg;
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.uVP, false, env.vp);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.chipVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, this.chipStripN, this.chipCount);
    gl.bindVertexArray(null);
  };
  Scene.prototype.draw = function (env) {
    var gl = this.gl, prog = this.statProg;
    H.setCommon(gl, prog, env);
    gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(prog.u.uModel, false, this.ident);
    // 奥の部屋
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.roomTex); gl.uniform1i(prog.u.uTex, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.roomTexW); gl.uniform1i(prog.u.uTex2, 2);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(prog.u.uMat, 2, 0, this.roomMix, this.roomGain); gl.uniform3f(prog.u.uCol, 1, 1, 1);
    gl.bindVertexArray(this.backdrop.vao); gl.drawElements(gl.TRIANGLES, this.backdrop.n, gl.UNSIGNED_SHORT, 0);
    // 壁
    gl.uniform4f(prog.u.uMat, 1, 0.35, 0, 0); gl.uniform3fv(prog.u.uCol, this.colWall);
    gl.bindVertexArray(this.walls.vao); gl.drawElements(gl.TRIANGLES, this.walls.n, gl.UNSIGNED_SHORT, 0);
    // 床の下地
    gl.uniform4f(prog.u.uMat, 0, 0, 0, 0); gl.uniform3fv(prog.u.uCol, this.colGround);
    gl.bindVertexArray(this.ground.vao); gl.drawElements(gl.TRIANGLES, this.ground.n, gl.UNSIGNED_SHORT, 0);
    // 雪の層
    if (this.snow > 0.01) {
      this.snowM[13] = -0.62 + 0.72 * H.ease(this.snow);
      gl.uniformMatrix4fv(prog.u.uModel, false, this.snowM);
      gl.uniform4f(prog.u.uMat, 7, 0, 0, 0); gl.uniform3fv(prog.u.uCol, this.colSnow);
      gl.bindVertexArray(this.snowMesh.vao); gl.drawElements(gl.TRIANGLES, this.snowMesh.n, gl.UNSIGNED_SHORT, 0);
    }
    // チップ
    prog = this.chipProg; H.setCommon(gl, prog, env);
    gl.uniform4f(prog.u.uSnow, this.snow, 0, 0, 0);
    gl.bindVertexArray(this.chipVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, this.chipStripN, this.chipCount);
    gl.bindVertexArray(null);
  };
  // 雪・花びら（ハムスターのあとに描く）
  Scene.prototype.drawFalling = function (env) {
    var gl = this.gl, prog = this.flakeProg;
    if (this.fall < 0.004 && this.petal < 0.004) return;
    H.setCommon(gl, prog, env);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.flakeVao);
    if (this.fall >= 0.004) { gl.uniform4f(prog.u.uFlake, this.fall, this.time, 0, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.flakeN); }
    if (this.petal >= 0.004) { gl.uniform4f(prog.u.uFlake, this.petal * 0.42, this.time + 50, 1, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.flakeN); }
    gl.bindVertexArray(null);
  };
  H.Scene = Scene;
})();
