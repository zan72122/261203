// a05 — main loop (viewer stage: look development)
(function () {
  'use strict';
  var A = window.A05, M = A.M, G = A.G;
  var qs = {};
  location.search.replace(/[?&]([^=&]+)=([^&]*)/g, function (_, k, v) { qs[k] = decodeURIComponent(v); });

  var canvas = document.getElementById('gl');
  var gl = G.init(canvas);
  if (!gl) return;

  var density = qs.d ? parseFloat(qs.d) : 1;
  var t0 = performance.now();
  var rabbit = new A.Rabbit(density);
  var scene = new A.Scene(qs.g ? parseFloat(qs.g) : 1);
  console.log('build ms', Math.round(performance.now() - t0), 'long', rabbit.model.nLong, 'short', rabbit.model.nShort, 'blades', scene.nBlades);

  var cam = { eye: [0, 23, 100], at: [0, 9.5, 0], fov: 36 * Math.PI / 180 };
  if (qs.cam) {
    var c = qs.cam.split(',').map(parseFloat);
    cam.eye = [c[0], c[1], c[2]]; cam.at = [c[3], c[4], c[5]];
    if (c[6]) cam.fov = c[6] * Math.PI / 180;
  }
  var env = {
    vp: M.m4(), view: M.m4(), proj: M.m4(), camPos: cam.eye,
    sunDir: M.norm([-0.62, 0.62, -0.30]), sunCol: [2.9, 2.55, 2.0], skyCol: [0.50, 0.62, 0.80], gndCol: [0.16, 0.24, 0.07],
    wind: new Float32Array([0.8, 0.6, 0.10, 1.0]), projScale: 1, minPx: 1.0, noise: scene.noise, time: 0,
    camR: [1, 0, 0], camU: [0, 1, 0], camF: [0, 0, -1], occ: rabbit.occ
  };
  var pr = 1;
  function resize() {
    var cap = qs.pr ? parseFloat(qs.pr) : 1.5;
    pr = Math.min(window.devicePixelRatio || 1, cap);
    var w = Math.round(canvas.clientWidth * pr), h = Math.round(canvas.clientHeight * pr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  window.addEventListener('resize', resize);
  resize();

  rabbit.pos = [5, 0, 20];
  rabbit.yaw = qs.yaw ? parseFloat(qs.yaw) * Math.PI / 180 : 0.5;
  if (qs.pose) qs.pose.split(',').forEach(function (kv) { var a = kv.split(':'); rabbit.ctl[a[0]] = parseFloat(a[1]); });

  var last = performance.now(), time = 0, frames = 0;
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (qs.dt) dt = parseFloat(qs.dt);
    time += dt;
    resize();
    rabbit.pos[1] = scene.height(rabbit.pos[0], rabbit.pos[2]);
    rabbit.update(dt, time);

    var aspect = canvas.width / canvas.height;
    M.perspective(env.proj, cam.fov, aspect, 4, 2500);
    M.lookAt(env.view, cam.eye, cam.at, [0, 1, 0]);
    M.m4mul(env.vp, env.proj, env.view);
    env.camPos = cam.eye; env.time = time;
    env.projScale = canvas.height / (2 * Math.tan(cam.fov / 2));
    env.minPx = 0.9;
    var f = M.norm(M.sub(cam.at, cam.eye)), r = M.norm(M.cross(f, [0, 1, 0])), u = M.cross(r, f);
    var th = Math.tan(cam.fov / 2);
    env.camF = f; env.camR = M.mul(r, th * aspect); env.camU = M.mul(u, th);
    env.occ = rabbit.occ;
    env.catchDir = M.norm(M.add(M.add(M.mul(r, -0.35), M.mul(u, 0.55)), M.mul(f, -0.75)));
    // grass pressed under the body
    var pz = scene.press, bw = rabbit.boneWorld('pelvis', [0, 3, -2]), cw = rabbit.boneWorld('chest', [0, 3, 7]);
    pz[0] = bw[0]; pz[1] = bw[2]; pz[2] = 9; pz[3] = 1;
    pz[4] = cw[0]; pz[5] = cw[2]; pz[6] = 6.5; pz[7] = 0.9;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.4, 0.6, 0.3, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    scene.drawBackground(env);
    scene.drawGround(env);
    scene.drawGrass(env);
    rabbit.draw(env);
    rabbit.drawWhiskers(env);
    frames++;
    window.__frames = frames;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__a05 = { rabbit: rabbit, scene: scene, cam: cam, env: env };
})();
