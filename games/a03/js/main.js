// main.js — 描画パイプライン（影 → 本描画(MSAA) → 被写界深度）・カメラ・入力・ループ
(function () {
  'use strict';
  var H = window.HAM, V = H.V, M = H.M, G = H.G;
  var canvas = document.getElementById('stage');
  var gl = G.init(canvas);
  if (!gl) { document.body.className = 'nogl'; return; }

  var qs = {}; location.search.replace(/[?&]([^=&]+)=([^&]*)/g, function (_, k, v) { qs[k] = decodeURIComponent(v); });
  H.qs = qs;

  // ---------- 後処理（ピントの外をぼかす） ----------
  var POST_VS = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv=aPos*0.5+0.5; gl_Position=vec4(aPos,0.0,1.0); }';
  var POST_FS = [
    'precision highp float; varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uPx; uniform vec4 uPost;',
    'float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }',
    'void main(){',
    '  vec4 c0=texture2D(uTex,vUv); float coc=c0.a; vec3 acc=c0.rgb; float ws=1.0;',
    '  if(coc>0.02){',
    '    float a=hash21(gl_FragCoord.xy)*6.2831; float R=uPost.x*coc;',
    '    for(int i=0;i<22;i++){ float fi=float(i)+0.5; float r=sqrt(fi/22.0); float an=a+fi*2.39996;',
    '      vec4 s=texture2D(uTex,vUv+vec2(cos(an),sin(an))*r*R*uPx);',
    '      float w=clamp(s.a/max(coc*r,0.001)+0.15,0.0,1.0); acc+=s.rgb*w; ws+=w; }',
    '  }',
    '  vec3 c=acc/ws;',
    '  vec2 q=vUv-0.5; float vig=1.0-dot(q,q)*uPost.y; c*=vig;',
    '  c+=(hash21(gl_FragCoord.xy+uPost.w)-0.5)*0.012;',
    '  gl_FragColor=vec4(c,1.0);',
    '}'
  ].join('\n');
  var postProg = G.program(POST_VS, POST_FS, ['aPos']);
  var quadVao = G.vao([{ loc: 0, buf: G.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), size: 2 }]);

  // ---------- 描画ターゲット ----------
  var RT = { w: 0, h: 0 };
  var SH = 2048;
  var shTex = G.tex(SH, SH, { depth: true });
  var shFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  function allocTargets(w, h) {
    if (RT.w === w && RT.h === h) return;
    if (RT.msFbo) { gl.deleteFramebuffer(RT.msFbo); gl.deleteRenderbuffer(RT.msCol); gl.deleteRenderbuffer(RT.msDep); gl.deleteFramebuffer(RT.fbo); gl.deleteTexture(RT.tex); }
    RT.w = w; RT.h = h;
    var samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    RT.msFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, RT.msFbo);
    RT.msCol = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, RT.msCol);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, RT.msCol);
    RT.msDep = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, RT.msDep);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, RT.msDep);
    RT.tex = G.tex(w, h, {});
    RT.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, RT.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, RT.tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---------- 画面サイズ ----------
  var view = { w: 1, h: 1, scale: 1 };
  // 画質の段階（重ければ下げ、余裕が続けば上げる）
  var LEVELS = [[1.0, 1.0], [0.8, 1.0], [0.8, 0.75], [0.62, 0.75], [0.62, 0.55], [0.48, 0.5], [0.38, 0.4]];
  var qLevel = qs.q ? +qs.q : 1, qFail = [0, 0, 0, 0, 0, 0, 0];
  var quality = { res: LEVELS[qLevel][0], fur: LEVELS[qLevel][1] };
  function setLevel(i) { qLevel = Math.max(0, Math.min(LEVELS.length - 1, i)); quality.res = LEVELS[qLevel][0]; quality.fur = LEVELS[qLevel][1]; resize(); }
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = canvas.clientWidth || window.innerWidth, ch = canvas.clientHeight || window.innerHeight;
    var maxPix = 2.6e6 * quality.res;                       // 内部解像度の上限（iPad Pro で 60fps を守る）
    var s = Math.min(dpr, Math.sqrt(maxPix / (cw * ch)));
    var w = Math.max(2, Math.round(cw * s)), h = Math.max(2, Math.round(ch * s));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    view.w = w; view.h = h; view.cw = cw; view.ch = ch;
  }
  window.addEventListener('resize', resize); window.addEventListener('orientationchange', function () { setTimeout(resize, 200); });
  resize();
  // 画面を離れたら音を止め、戻ったら再開。描画コンテキストを失ったら読み込み直す
  document.addEventListener('visibilitychange', function () { if (H.audio && H.audio.pause) H.audio.pause(document.hidden); });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
  canvas.addEventListener('webglcontextrestored', function () { location.reload(); });

  // ---------- 光 ----------
  var env = {
    vp: M.create(), cam: [0, 0, 0],
    sunDir: V.norm([-0.5, 0.72, 0.48]), sunCol: [2.5, 2.2, 1.8],
    rimDir: V.norm([0.62, 0.42, -0.66]), rimCol: [0.9, 0.95, 1.1],
    skyCol: [0.46, 0.52, 0.62], gndCol: [0.36, 0.28, 0.19],
    shVP: M.create(), shTex: shTex, shTexel: [1 / SH, 1 / SH],
    focus: [40, 0.05, 1.0, 0], winDir: V.norm([-0.5, 0.55, 0.67])
  };
  var shEnv = { vp: env.shVP };
  // 太陽の高さを変える（季節の合図で使う）。方位はそのまま、影の行列も作り直す
  var shView = M.create(), shProj = M.ortho(M.create(), -36, 36, -30, 30, 10, 130);
  var sunAz = (function () { var d = env.sunDir, l = Math.sqrt(d[0] * d[0] + d[2] * d[2]); return [d[0] / l, d[2] / l]; })();
  H.sunElev0 = Math.asin(env.sunDir[1]);
  H.setSun = function (el) {
    var cE = Math.cos(el); env.sunDir = [sunAz[0] * cE, Math.sin(el), sunAz[1] * cE];
    var c = [0, 0, -1], eye = V.add(c, V.mul(env.sunDir, 70));
    M.lookAt(shView, eye, c, [0, 1, 0]); M.mul(env.shVP, shProj, shView);
  };
  H.setSun(H.sunElev0);
  H.env = env;

  // ---------- カメラ ----------
  var cam = H.cam = { eye: [0, 12, 40], at: [0, 3.5, 0], fov: 30 * Math.PI / 180, proj: M.create(), view: M.create(), inv: M.create() };
  function updateCamera() {
    M.perspective(cam.proj, cam.fov, view.w / view.h, 2, 400);
    M.lookAt(cam.view, cam.eye, cam.at, [0, 1, 0]);
    M.mul(env.vp, cam.proj, cam.view);
    M.invert(cam.inv, env.vp);
    env.cam = cam.eye;
  }
  // 画面座標 → 光線
  H.screenRay = function (cx, cy) {
    var x = cx / view.cw * 2 - 1, y = 1 - cy / view.ch * 2, m = cam.inv;
    function un(z) { var w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]; }
    var a = un(-1), b = un(1); return { o: a, d: V.norm(V.sub(b, a)) };
  };
  H.worldToScreen = function (p) {
    var m = env.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5) * view.cw, (0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5) * view.ch];
  };

  // ---------- 世界 ----------
  var scene = H.scene = new H.Scene(gl);
  var ham = H.ham = new H.Hamster(gl, { strands: qs.strands ? +qs.strands : 170000 });
  var game = H.Game ? new H.Game(ham, scene, cam, env) : null;
  H.game = game;

  // ---------- ループ ----------
  var last = 0, time = 0, frameAvg = 16, slowT = 0, fastT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    if (qs.freeze) dt = 0;
    time += dt;
    // 負荷に応じて解像度と毛の本数を調整
    var ft = dt * 1000; frameAvg += (ft - frameAvg) * 0.05;
    if (!qs.freeze && !qs.noadapt && now > 2500) {
      if (frameAvg > 22) { slowT += dt; fastT = 0; } else if (frameAvg < 18) { fastT += dt; slowT = 0; } else { slowT = 0; fastT = 0; }
      if (slowT > 1.0) { slowT = 0; frameAvg = 17; qFail[qLevel]++; setLevel(qLevel + 1); }
      if (fastT > 9 && qLevel > 0 && qFail[qLevel - 1] < 2) { fastT = 0; setLevel(qLevel - 1); }
    }
    if (game) {
      if (qs.at && !H.warped) { // 検証用：指定時刻まで早送りして止める
        H.warped = true; var T = +qs.at, st = 1 / 60; time = 0;
        while (time < T) { time += st; game.update(st, time); if (H.warpHook) H.warpHook(time, game); }
        qs.freeze = 1;
      }
      game.update(dt, time);
    }
    else { ham.pos[1] = H.floorH(0, 0) - 0.1; ham.solve(); }
    if (H.debugHook) H.debugHook(time);
    if (qs.cam) { var cv = qs.cam.split(',').map(Number); cam.eye = [cv[0], cv[1], cv[2]]; cam.at = [cv[3], cv[4], cv[5]]; if (cv[6]) cam.fov = cv[6] * Math.PI / 180; }
    updateCamera();
    // ピントはハムスターの顔に合わせる
    var hw = ham.headWorld(), fd = V.dot(V.sub(hw, cam.eye), V.norm(V.sub(cam.at, cam.eye)));
    env.focus[0] = fd; env.focus[1] = 1.6 / fd;
    env.focus[3] = time;
    if (!qs.norender) render();
  }
  function render() {
    // 1) 影
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.viewport(0, 0, SH, SH);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2.0);
    if (qs.chipsh) scene.drawShadow(shEnv);   // 床材は影を落とさない（受けるだけ）。見た目の差が小さく、頂点数を大きく節約できる
    ham.drawShadow(shEnv);
    if (game) game.drawShadow(shEnv);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);
    // 2) 本描画
    allocTargets(view.w, view.h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, RT.msFbo); gl.viewport(0, 0, view.w, view.h);
    gl.clearColor(0.8, 0.75, 0.66, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    scene.draw(env);
    if (game) game.draw(env);
    // 遠いときは毛の本数を減らして太くする（見た目はほぼ同じ）
    var hd = V.dist(cam.eye, ham.headWorld());
    ham.draw(env, quality.fur * Math.max(0.5, Math.min(1, 30 / hd)));
    if (game && game.drawLate) game.drawLate(env);
    // 3) 解決 → 後処理
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, RT.msFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, RT.fbo);
    gl.blitFramebuffer(0, 0, view.w, view.h, 0, 0, view.w, view.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, view.w, view.h);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(postProg.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, RT.tex); gl.uniform1i(postProg.u.uTex, 0);
    gl.uniform2f(postProg.u.uPx, 1 / view.w, 1 / view.h);
    gl.uniform4f(postProg.u.uPost, view.h * 0.02, 0.5, 0, time * 60 % 100);
    gl.bindVertexArray(quadVao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
  }
  H.renderOnce = function () {
    updateCamera();
    var hw = ham.headWorld(), fd = V.dot(V.sub(hw, cam.eye), V.norm(V.sub(cam.at, cam.eye)));
    env.focus[0] = fd; env.focus[1] = 1.6 / fd; env.focus[3] = time; render();
  };
  // 検証用：ゲーム内時間を進める
  H.advance = function (sec) { var st = 1 / 60, n = Math.round(sec * 60); for (var i = 0; i < n; i++) { time += st; game.update(st, time); } return time; };
  H.quality = quality;
  requestAnimationFrame(frame);
  H.ready = true;
})();
