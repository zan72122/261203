// a07 — main loop: passes, camera, input plumbing, quality governor.
(function () {
  'use strict';
  function boot() {
  var A = window.A07, G = A.G, V = A.V, M = A.M, OM = A.OtterModel, OD = A.OtterDraw, W = A.World, S = A.Scene, FX = A.FX;
  var canvas = document.getElementById('stage');
  var gl = G.init(canvas);
  if (!gl) return;
  // Safari may drop the GL context when the tab is backgrounded: start over cleanly when it returns
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
  canvas.addEventListener('webglcontextrestored', function () { location.reload(); });
  var Q = {};
  location.search.replace(/[?&]([^=&]+)=([^&]*)/g, function (_, k, v) { Q[k] = decodeURIComponent(v); });
  A.Q = Q;

  OD.init();
  S.init();
  FX.init();
  var noise = G.texture(256, 256, OD.noiseTex(256, 5), { mip: true });
  var SH = 2048;
  var shadowT = G.target(SH, SH, true, { clamp: true, nearest: true });
  var sceneT = null, reflT = null;

  var F = {
    vp: M.ident(), cam: V.copy(W.EYE), pxPerM: 1000, pxK: 1000, pxPerGlass: 1000, time: 0, w: 1, h: 1,
    sun: V.norm([-0.50, 0.78, 0.52]), sunC: [1.9, 1.72, 1.45], skyC: [0.26, 0.31, 0.37], gndC: [0.15, 0.125, 0.10],
    shadowM: M.ident(), shadowTex: shadowT.tex, water: [W.GLASS_Z, W.POOL_X0, 1, 1], rip: FX.rip,
    apply: function (p) {
      var u = p.u;
      if (u.uCam) gl.uniform3fv(u.uCam, F.cam);
      if (u.uSun) gl.uniform3fv(u.uSun, F.sun);
      if (u.uSunC) gl.uniform3fv(u.uSunC, F.sunC);
      if (u.uSkyC) gl.uniform3fv(u.uSkyC, F.skyC);
      if (u.uGndC) gl.uniform3fv(u.uGndC, F.gndC);
      if (u.uTime) gl.uniform1f(u.uTime, F.time);
      if (u.uShadowM) gl.uniformMatrix4fv(u.uShadowM, false, F.shadowM);
      if (u.uWater) gl.uniform4fv(u.uWater, F.water);
      if (u.uRip) gl.uniform4fv(u.uRip, F.rip);
      if (u.uShadow) G.tex(6, F.shadowTex, u.uShadow);
      if (u.uNoise) G.tex(5, noise, u.uNoise);
    }
  };
  A.F = F;

  // light-space matrix (static: covers the whole exhibit)
  (function () {
    var c = [0.0, 0.0, -0.2];
    var eye = V.addS(c, F.sun, 4);
    var view = M.lookAt(eye, c, [0, 1, 0]);
    F.shadowVP = M.mul(M.ortho(-2.0, 2.0, -1.5, 1.5, 0.5, 8), view);
    F.shadowM = F.shadowVP;
  })();

  // ---------- quality governor ----------
  var qual = { scale: (window.devicePixelRatio || 1) >= 1.5 ? 0.72 : 1, shells: 26, acc: 0, n: 0, cool: 0 };
  if (Q.scale) qual.scale = parseFloat(Q.scale);
  if (Q.shells) qual.shells = parseInt(Q.shells, 10);
  A.qual = qual;
  var dpr = 1, cw = 1, ch = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    cw = w; ch = h;
    var sw = Math.max(2, Math.round(w * qual.scale)), sh = Math.max(2, Math.round(h * qual.scale));
    if (!sceneT || sceneT.w !== sw || sceneT.h !== sh) {
      G.freeTarget(sceneT); sceneT = G.target(sw, sh, true, { clamp: true });
    }
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------- camera: a visitor standing at the glass, turning and zooming ----------
  var cam = { look: [-0.1, 0.16, 0.1], fov: 0.38, lookT: [-0.1, 0.16, 0.1], fovT: 0.38, lv: [0, 0, 0], fv: 0 };
  A.cam = cam;
  cam.frame = function (center, viewH, snap) {
    cam.lookT = V.copy(center);
    var d = V.dist(W.EYE, center);
    cam.fovT = 2 * Math.atan(viewH / 2 / d);
    if (snap) { cam.look = V.copy(cam.lookT); cam.fov = cam.fovT; cam.lv = [0, 0, 0]; cam.fv = 0; }
  };
  function camUpdate(dt) {
    var w = 3.1;
    for (var i = 0; i < 3; i++) {
      var st = { x: cam.look[i], v: cam.lv[i] };
      A.spring(st, cam.lookT[i], w, dt); cam.look[i] = st.x; cam.lv[i] = st.v;
    }
    var sf = { x: cam.fov, v: cam.fv };
    A.spring(sf, cam.fovT, 2.8, dt); cam.fov = sf.x; cam.fv = sf.v;
  }
  function camMatrices(tw, th) {
    var eye = W.EYE;
    // breathing hand-held drift keeps the frame alive
    var t = F.time;
    var look = [cam.look[0] + A.noise1(t * 0.21) * 0.006, cam.look[1] + A.noise1(t * 0.17 + 5) * 0.005, cam.look[2]];
    if (Q.cam) { var c = Q.cam.split(',').map(parseFloat); look = [c[0], c[1], c[2]]; cam.fov = c[3] * Math.PI / 180; }
    var view = M.lookAt(eye, look, [0, 1, 0]);
    // tall / narrow windows: widen so the framed width is never less than on a 4:3 screen
    var asp = tw / th, fovE = cam.fov;
    if (asp < 1.3) fovE = 2 * Math.atan(Math.tan(cam.fov / 2) * 1.3 / asp);
    var proj = M.persp(fovE, asp, 0.3, 14);
    F.view = view; F.proj = proj;
    F.vp = M.mul(proj, view);
    F.cam = eye;
    F.w = tw; F.h = th;
    var dist = V.dist(eye, look);
    F.pxPerM = th / (2 * dist * Math.tan(fovE / 2));
    F.pxK = th / (2 * Math.tan(fovE / 2));
    F.pxPerGlass = th / (2 * (eye[2] - W.GLASS_Z) * Math.tan(fovE / 2));
    F.fwd = V.norm(V.sub(look, eye));
    F.rightV = V.norm(V.cross(F.fwd, [0, 1, 0]));
    F.upV = V.cross(F.rightV, F.fwd);
    F.tanF = Math.tan(fovE / 2);
  }
  // screen (css px) → world ray
  A.screenRay = function (sx, sy) {
    var nx = (sx / canvas.clientWidth) * 2 - 1, ny = 1 - (sy / canvas.clientHeight) * 2;
    var asp = canvas.clientWidth / canvas.clientHeight;
    var d = V.add(V.add(F.fwd, V.scale(F.rightV, nx * F.tanF * asp)), V.scale(F.upV, ny * F.tanF));
    return { o: V.copy(W.EYE), d: V.norm(d) };
  };
  A.project = function (p) { var c = M.proj(F.vp, p); return [(c[0] * 0.5 + 0.5) * canvas.clientWidth, (0.5 - c[1] * 0.5) * canvas.clientHeight, c[3]]; };

  // ---------- game ----------
  var otter = new A.Otter();
  A.otter = otter;
  var game = A.Game ? new A.Game(otter, cam, canvas) : null;
  A.game = game;
  if (Q.upr) { otter.uprT = parseFloat(Q.upr); otter.setHands(Q.hands || 'hang'); }
  if (Q.oyaw) otter.yaw = parseFloat(Q.oyaw);
  if (Q.wet) otter.wet = parseFloat(Q.wet);
  if (Q.fluff) otter.fluff = parseFloat(Q.fluff);
  var simT = 0;
  function step(dt) {
    simT += dt;
    if (game) game.update(dt, simT);
    otter.update(dt);
    if (game && game.late) game.late(dt);     // things held in the paws follow the solved hands
    if (Q.wet) otter.wet = parseFloat(Q.wet);
    if (Q.fluff) otter.fluff = parseFloat(Q.fluff);
    FX.update(dt, simT);
    camUpdate(dt);
  }
  A.advance = function (sec) { for (var k = 0; k < sec * 60; k++) step(1 / 60); return simT; };
  var ff = parseFloat(Q.ff || '0');
  step(1 / 60);
  for (var k = 0; k < ff * 60; k++) step(1 / 60);
  cam.look = V.copy(cam.lookT); cam.fov = cam.fovT;

  function drawOpaque(st, shells) {
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND);
    S.draw(F);
    if (game) game.drawProps(F, false);
    OD.draw(F, st, shells, false);
  }

  var last = 0, lastReal = 0;
  function frame(tms) {
    resize();
    var t = tms / 1000;
    var real = Math.max(0.001, t - last); last = t;
    var dt = Math.min(0.034, real);
    if (!Q.freeze) step(dt);
    F.time = simT;
    var st = otter.drawState();
    OD.setPose(otter.world);

    // 1. shadow map
    G.bindTarget(shadowT);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    var Fs = { vp: F.shadowVP };
    OD.draw(Fs, st, 0, true);
    S.drawDepth(Fs);
    if (game) game.drawProps(Fs, true);

    // 2. scene
    G.bindTarget(sceneT);
    camMatrices(sceneT.w, sceneT.h);
    gl.clearColor(0.03, 0.035, 0.035, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    drawOpaque(st, qual.shells);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    FX.drawParticles(F, 0);
    FX.drawWater(F, reflT);
    OD.drawWhiskers(F, st);
    FX.drawParticles(F, 1);
    gl.depthMask(true);
    if (game) game.drawOverlay(F);

    // 3. beads on the acrylic + composite
    var hasDrops = FX.renderDrops(F);
    FX.post(sceneT, hasDrops, cw, ch, simT);

    // governor (skip under software GL / debug)
    if (!Q.scale && !Q.freeze) {
      qual.acc += real; qual.n++;
      if (qual.n >= 40) {
        var avg = qual.acc / qual.n; qual.acc = 0; qual.n = 0;
        if (qual.cool > 0) qual.cool--;
        else if (avg > 0.024) {
          if (qual.scale > 0.62) { qual.scale = Math.max(0.6, qual.scale - 0.1); qual.cool = 2; }
          else if (qual.shells > 14) { qual.shells -= 3; qual.cool = 2; }
        } else if (avg < 0.0175 && !qual.locked) {
          if (qual.shells < 26) { qual.shells += 2; qual.cool = 3; }
          else if (qual.scale < 1) { qual.scale = Math.min(1, qual.scale + 0.05); qual.cool = 4; }
        }
      }
    }
    A.frames = (A.frames || 0) + 1;
    if (A.frames === 2) { var ld = document.getElementById('wait'); if (ld) ld.className = 'gone'; }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  }
  // let the page paint once (the waiting ripple) before the heavy model build
  requestAnimationFrame(function () { setTimeout(boot, 30); });
})();
