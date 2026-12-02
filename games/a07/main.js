// a07 — main loop (bootstrap version: model viewer)
(function () {
  'use strict';
  var A = window.A07, G = A.G, V = A.V, M = A.M, OM = A.OtterModel, OD = A.OtterDraw;
  var canvas = document.getElementById('stage');
  var gl = G.init(canvas);
  if (!gl) return;
  var Q = {};
  location.search.replace(/[?&]([^=&]+)=([^&]*)/g, function (_, k, v) { Q[k] = decodeURIComponent(v); });
  A.Q = Q;

  OD.init();
  console.log('otter mesh', JSON.stringify(OM.stats), 'maxVU', G.maxVU);
  var noise = G.texture(256, 256, OD.noiseTex(256, 5), { mip: true });
  var white = G.texture(1, 1, new Uint8Array([255, 255, 255, 255]));

  var F = {
    vp: M.ident(), cam: [0, 0, 1], pxPerM: 1000, time: 0,
    sun: V.norm([-0.45, 0.8, 0.55]), sunC: [1.75, 1.6, 1.38], skyC: [0.30, 0.36, 0.42], gndC: [0.16, 0.13, 0.10],
    shadowM: M.ident(), shadowTex: white, water: [0.6, 0.05, 0, 1], rip: new Float32Array(24),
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

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  window.addEventListener('resize', resize);
  resize();

  var bind = OM.bindMatrices();
  var st = { fluff: 1, wet: 0, submerged: 0, curl: [0, 0], shake: [0, 0, 0, 0], grav: [0, -0.12, 0], flowW: [0, 0, 0], lidU: 0.84, lidL: -0.78, look: [1, 0, 0], fan: 0 };
  A.dbg = { st: st, yaw: parseFloat(Q.yaw || '0.6'), pitch: parseFloat(Q.pitch || '0.15'), dist: parseFloat(Q.dist || '1.1'), at: (Q.at || '0.1,-0.02,0').split(',').map(parseFloat), shells: parseInt(Q.shells || '28', 10), jaw: parseFloat(Q.jaw || '0') };
  if (Q.wet) st.wet = parseFloat(Q.wet);
  if (Q.fluff) st.fluff = parseFloat(Q.fluff);
  if (Q.curl) st.curl = [parseFloat(Q.curl), parseFloat(Q.curl)];

  function frame(tms) {
    resize();
    var t = tms / 1000; F.time = t;
    var d = A.dbg;
    var w = canvas.width, h = canvas.height;
    var fov = 0.35;
    var eye = [d.at[0] + Math.sin(d.yaw) * Math.cos(d.pitch) * d.dist, d.at[1] + Math.sin(d.pitch) * d.dist, d.at[2] + Math.cos(d.yaw) * Math.cos(d.pitch) * d.dist];
    var view = M.lookAt(eye, d.at, [0, 1, 0]);
    F.vp = M.mul(M.persp(fov, w / h, 0.05, 20), view);
    F.cam = eye;
    F.pxPerM = h / (2 * d.dist * Math.tan(fov / 2));
    // pose: bind with jaw closed
    var world = bind.map(function (m) { return m; });
    var jh = OM.JAW_H;
    world[OM.B.JAW] = M.mul(M.trans(jh[0], jh[1], jh[2]), M.rotZ(OM.JAW_OPEN0 - d.jaw));
    OD.setPose(world);
    G.bindTarget(null, w, h);
    gl.clearColor(0.45, 0.47, 0.46, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    gl.disable(gl.BLEND);
    OD.draw(F, st, d.shells, false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    OD.drawWhiskers(F, st);
    gl.depthMask(true);
    A.frames = (A.frames || 0) + 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
