// a06 — boot, touch input, main loop.
(function () {
  'use strict';
  var A = window.A06, M = A.M, U = A.U, R = A.Render, PM = A.PigModel, Sc = A.Scene, W = A.world;
  var canvas = document.getElementById('stage');
  var qs = {};
  location.search.replace(/[?&]([^=&]+)=([^&]*)/g, function (_, k, v) { qs[k] = decodeURIComponent(v); });
  A.qs = qs;
  if (!R.init(canvas)) return;
  Sc.init();
  A.Hay.init();

  var C = PM.C, hairK = +qs.hair || 1;
  var specs = {
    mike: { coat: PM.coats.mike, n: Math.round(90000 * hairK), len: 0.085, lean: 0.42, width: 0.0024, curl: 0.3, droop: 0.25, seed: 11, skin: C.pink, lidL: C.red, lidR: C.black, earL: U.srgb(214, 150, 140), earR: U.srgb(70, 54, 52) },
    abby: { coat: PM.coats.abby, n: Math.round(90000 * hairK), len: 0.105, lean: 0.5, width: 0.0025, curl: 0.34, droop: 0.4, seed: 23, skin: C.pink, lidL: C.gold, lidR: C.gold, earL: U.srgb(190, 128, 112), earR: U.srgb(190, 128, 112),
      rosettes: [[-0.3, 0.37, 0.1, 0.085], [-0.3, 0.37, -0.1, 0.085], [-0.08, 0.37, 0.09, 0.08], [-0.08, 0.37, -0.09, 0.08], [0.1, 0.3, 0.14, 0.07], [0.1, 0.3, -0.14, 0.07], [-0.38, 0.2, 0.2, 0.08], [-0.38, 0.2, -0.2, 0.08], [0.25, 0.335, 0.0, 0.05]] },
    dutch: { coat: PM.coats.dutch, n: Math.round(80000 * hairK), len: 0.08, lean: 0.4, width: 0.0026, curl: 0.3, droop: 0.25, seed: 37, skin: C.pink, lidL: C.black, lidR: C.black, earL: U.srgb(60, 48, 46), earR: U.srgb(60, 48, 46), eyeScale: 1.08 }
  };
  var cast = [
    { k: 'mike', x: -0.16, z: -0.2, yaw: 0.3, scale: 0.27, voice: 1.0 },
    { k: 'abby', x: 0.22, z: -0.4, yaw: 2.7, scale: 0.262, voice: 0.86 },
    { k: 'dutch', x: -0.02, z: -0.02, yaw: 1.3, scale: 0.205, voice: 1.28 }
  ];
  var which = (qs.pigs || 'mike,abby,dutch').split(',');
  for (var i = 0; i < cast.length; i++) {
    var c = cast[i];
    if (which.indexOf(c.k) < 0) continue;
    W.pigs.push(new A.Pig({ gpu: R.buildPig(specs[c.k]), name: c.k, idx: W.pigs.length, x: c.x, z: c.z, yaw: qs.yaw !== undefined ? +qs.yaw : c.yaw, scale: c.scale, voice: c.voice }));
  }
  if (qs.giant) W.nextGiant = +qs.giant;
  if (qs.notunnel) W.tunnelShow = -1;
  // test hooks: ?hay=<seconds> when the pile is poured, ?nohay=1 the show as it was before the pile, ?strut=<seconds>
  if (qs.hay !== undefined) W.hayAt = +qs.hay;
  if (qs.nohay) { W.hayAt = -1; W.nextGiant = qs.giant ? +qs.giant : 16; if (!qs.notunnel) W.tunnelShow = 5; }
  if (qs.strut !== undefined) W.strutAt = +qs.strut;

  // ---------- input ----------
  var ptrs = {};
  function floorHit(ray, y) { if (ray.d[1] > -1e-4) return null; var t = (y - ray.o[1]) / ray.d[1]; return [ray.o[0] + ray.d[0] * t, y, ray.o[2] + ray.d[2] * t]; }
  function pigHit(ray) {
    var best = null, bt = 1e9;
    for (var i = 0; i < W.pigs.length; i++) {
      var p = W.pigs[i], c = Math.cos(p.yaw), s = Math.sin(p.yaw), k = 1 / p.scale;
      if (p.hidden) continue;                 // under the hay: the pile takes the touch
      var ox = ray.o[0] - p.pos[0], oy = ray.o[1] - p.pos[1], oz = ray.o[2] - p.pos[2];
      var o = [(ox * c - oz * s) * k, oy * k, (ox * s + oz * c) * k], d = [ray.d[0] * c - ray.d[2] * s, ray.d[1], ray.d[0] * s + ray.d[2] * c];
      // ellipsoid around the body (a little generous for small fingers)
      var rx = 0.56, ry = 0.25 + p.pose.rear * 0.3, rz = 0.27, cy = 0.2 + p.pose.rear * 0.2;
      var qx = o[0] / rx, qy = (o[1] - cy) / ry, qz = o[2] / rz, dx = d[0] / rx, dy = d[1] / ry, dz = d[2] / rz;
      var a = dx * dx + dy * dy + dz * dz, b = 2 * (qx * dx + qy * dy + qz * dz), cc = qx * qx + qy * qy + qz * qz - 1, disc = b * b - 4 * a * cc;
      if (disc < 0) continue;
      var t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t > 0 && t < bt) { bt = t; best = { pig: p, local: [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], ld: d }; }
    }
    return best;
  }
  function gripPoint(ray, lift) {
    var y = U.lerp(0.03, W.GRIP_Y, lift), h = floorHit(ray, y);
    if (!h) h = [ray.o[0] + ray.d[0] * 1.6, y, ray.o[2] + ray.d[2] * 1.6];
    h[2] = U.clamp(h[2], -0.8, 0.3); h[0] = U.clamp(h[0], -0.6, 0.6);
    return h;
  }
  function xy(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function down(id, x, y) {
    A.Audio.unlock();
    W.lastTouch = W.t; W.touches++;
    // a finger busy with anything but the hay pile gets the whole stage back (see the camera in game.js)
    var prevOther = W.otherTouch; W.otherTouch = W.t;
    var ray = R.ray(x, y), P = Sc.plate, T = Sc.tunnel, fh = floorHit(ray, 0.012);
    var pt = { x: x, y: y, x0: x, y0: y, t0: W.t, moved: 0, mode: 'none', lift: 0 };
    ptrs[id] = pt;
    if (fh && Math.hypot(fh[0] - P.x, fh[2] - P.z) < P.r + 0.03) {
      pt.mode = 'food';
      pt.food = W.spawnFood(fh[0] < P.x - 0.012 ? 'carrot' : 'leaf', gripPoint(ray, 0));
      return;
    }
    var ph = pigHit(ray);
    if (ph) { pt.mode = 'pet'; pt.pig = ph.pig; pt.last = ph.local; if (ph.pig.state === 'hay') W.otherTouch = prevOther; return; }
    // the hay pile?
    var hh = A.Hay.hit(ray);
    if (hh) {
      // (the touched spot rustles and a few stalks fly up, whether or not anybody is free to go in)
      A.Hay.puff(hh[0], A.Hay.heightAt(hh[0], hh[1]) + 0.03, hh[1], 4, 0.6);
      A.Audio.hay(0.2, U.clamp(hh[0] * 1.6, -1, 1), 0.6);
      W.otherTouch = prevOther; W.hayTap(hh[0]); return;
    }
    // tunnel?
    var th = floorHit(ray, T.h * 0.5);
    var tl = th ? T.local(th[0], th[2]) : null;
    if (tl && Math.abs(tl[0]) < T.len / 2 + 0.03 && Math.abs(tl[1]) < T.hw + 0.05) {
      var k = 0, sorted = W.pigs.slice().sort(function (a, b) { return Math.hypot(a.pos[0] - T.x, a.pos[2] - T.z) - Math.hypot(b.pos[0] - T.x, b.pos[2] - T.z); });
      var dir = T.local(sorted[0].pos[0], sorted[0].pos[2])[0] < 0 ? 1 : -1;
      for (var i = 0; i < sorted.length; i++) { var p = sorted[i]; if (p.state === 'idle' || p.state === 'goto' || p.state === 'beg') { p.goTunnel(W, dir, k * 0.75); k++; } }
      return;
    }
    if (fh && !W.giant) {
      var tp = W.clampPt([fh[0], fh[2]]), best = null, bd = 1e9;
      for (i = 0; i < W.pigs.length; i++) { p = W.pigs[i]; if (p.state !== 'idle' && p.state !== 'goto') continue; var d = Math.hypot(p.pos[0] - tp[0], p.pos[2] - tp[1]); if (d < bd) { bd = d; best = p; } }
      if (best) { best.setState('goto'); best.target = tp; best.nap = 0; if (best.callCool <= 0 && Math.random() < 0.5) best.putt(W, 2); }
      for (i = 0; i < W.pigs.length; i++) { p = W.pigs[i]; if (p !== best && p.state === 'idle' && p.sub !== 'nap') { p.sub = 'sit'; p.subT = 1.2; p.lookPt = [tp[0], 0.02, tp[1]]; } }
      return;
    }
    // anywhere else: ears prick up and somebody answers
    var who = W.pigs[(Math.random() * W.pigs.length) | 0];
    for (i = 0; i < W.pigs.length; i++) W.pigs[i].earFlick = [1, 1];
    if (who.callCool <= 0 && !who.call) { if (who.state === 'idle') { who.sub = 'sit'; who.subT = 1.2; who.lookPt = W.camPt; } who.putt(W, 3); }
  }
  function move(id, x, y) {
    var pt = ptrs[id]; if (!pt) return;
    pt.moved += Math.hypot(x - pt.x, y - pt.y); pt.x = x; pt.y = y;
    W.lastTouch = W.t;
    if (pt.mode === 'food' || (pt.mode === 'pet' && pt.pig.state !== 'hay')) W.otherTouch = W.t;
    if (pt.mode === 'pet') {
      var ph = pigHit(R.ray(x, y));
      if (ph && ph.pig === pt.pig && pt.moved > 10) {
        var p = pt.pig, l = ph.local, dx = l[0] - pt.last[0], dy = l[1] - pt.last[1], dz = l[2] - pt.last[2], dl = Math.hypot(dx, dy, dz);
        if (dl > 0.02) {
          if (p.state !== 'pet' && !p.air && p.state !== 'tunnel' && p.state !== 'hay') { p.setState('pet'); }
          p.petting = true; p.petT = 1.3;
          p.pets.push({ p: l, d: [dx / dl, dy / dl, dz / dl], w: 1 });
          if (p.pets.length > 4) p.pets.shift();
          pt.last = l;
        }
      }
    }
  }
  function up(id) {
    A.Audio.unlock();
    var pt = ptrs[id]; if (!pt) return;
    delete ptrs[id];
    if (pt.mode === 'food' && pt.food && !pt.food.done) { if (!pt.food.attached.A) W.releaseFood(pt.food, pt.moved < 16 && W.t - pt.t0 < 0.7); else pt.food.state = 'ground'; }
    if (pt.mode === 'pet') {
      var p = pt.pig; p.petting = false;
      if (pt.moved < 14 && W.t - pt.t0 < 0.5) {
        // a tap: it answers, and gets bouncy if you keep tapping
        p.taps = (W.t - (p.lastTap || -9) < 1.6) ? (p.taps || 0) + 1 : 1; p.lastTap = W.t;
        p.nap = 0; if (p.sub === 'nap') { p.sub = 'sit'; p.subT = 1.5; }
        if (!p.air && p.state !== 'tunnel') {
          if (p.taps >= 2 && (p.state === 'idle' || p.state === 'goto' || p.state === 'startle' || p.state === 'pet' || p.state === 'beg')) p.popcorn(1 + (p.taps > 2 ? 1 : 0));
          else if (p.state === 'idle' || p.state === 'goto') { p.setState('startle'); p.wait0 = 1.1; W.attention = null; }
        }
        if (p.state === 'hay') p.hayPoke(W);          // peekaboo: the peeking face ducks back and comes out somewhere else
        p.call = null; p.wheek(W, 1 + (p.taps > 1 ? 1 : 0), 1);
        p.earFlick = [1, 1];
      }
    }
  }
  if (window.PointerEvent) {
    canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (er) { } var p = xy(e); down(e.pointerId, p[0], p[1]); });
    canvas.addEventListener('pointermove', function (e) { e.preventDefault(); var p = xy(e); move(e.pointerId, p[0], p[1]); });
    var end = function (e) { e.preventDefault(); up(e.pointerId); };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  } else {
    canvas.addEventListener('touchstart', function (e) { e.preventDefault(); for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i], p = xy(t); down(t.identifier, p[0], p[1]); } }, { passive: false });
    canvas.addEventListener('touchmove', function (e) { e.preventDefault(); for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i], p = xy(t); move(t.identifier, p[0], p[1]); } }, { passive: false });
    var tend = function (e) { e.preventDefault(); for (var i = 0; i < e.changedTouches.length; i++) up(e.changedTouches[i].identifier); };
    canvas.addEventListener('touchend', tend, { passive: false }); canvas.addEventListener('touchcancel', tend, { passive: false });
    canvas.addEventListener('mousedown', function (e) { var p = xy(e); down('m', p[0], p[1]); });
    window.addEventListener('mousemove', function (e) { var p = xy(e); move('m', p[0], p[1]); });
    window.addEventListener('mouseup', function () { up('m'); });
  }
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('resize', function () { R.resize(); });
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
  canvas.addEventListener('webglcontextrestored', function () { location.reload(); });

  // held vegetables follow the finger
  function updateHeld(dt) {
    for (var id in ptrs) {
      var pt = ptrs[id];
      if (pt.mode !== 'food' || !pt.food) continue;
      if (pt.food.done) { pt.food = null; continue; }
      pt.lift = Math.min(1, pt.lift + dt * 4);
      var g = gripPoint(R.ray(pt.x, pt.y), U.smooth(0, 1, pt.lift)), f = pt.food;
      for (var k = 0; k < 3; k++) { f.gv[k] = U.damp(f.gv[k], (g[k] - f.grip[k]) / Math.max(dt, 1e-3), 12, dt); f.grip[k] = g[k]; }
      W.lastTouch = W.t;
    }
  }

  // ---------- loop ----------
  var last = performance.now(), acc = 0, slow = 0, fastT = 0, purr = 0, lodCap = 1, capT = 0;
  var fixedLod = qs.lod !== undefined ? +qs.lod : 0;
  R.hairLod = fixedLod || 0.75;
  function frame(now) {
    var raw = (now - last) / 1000; last = now;
    var dt = Math.min(0.05, Math.max(0.001, raw));
    R.resize();
    var steps = qs.speed ? +qs.speed : 1;      // test hook: fast-forward
    if (qs.speed) dt = 0.033;
    for (var st = 0; st < steps; st++) { updateHeld(dt); W.update(dt); }
    // chewing sounds + purr
    var pl = 0, pv = 1;
    for (var i = 0; i < W.pigs.length; i++) {
      var p = W.pigs[i], tick = Math.floor(p.chewPh / 6.283);
      if (tick !== p.chewTick) { p.chewTick = tick; if (p.chewAmt > 0.6 && A.Audio.on) A.Audio.munch(p.food ? p.food.type : 'leaf', p.pan()); }
      if (p.state === 'pet' && p.bliss > pl) { pl = p.bliss; pv = p.voice; }
    }
    if (Math.abs(pl - purr) > 0.02) { purr = pl; A.Audio.purr(pl, pv); }
    R.time = W.t;
    R.frame(W);
    // keep it smooth: thin the fur a little if the device struggles, restore when it has headroom
    if (!fixedLod && W.t > 1.5) {
      var rw = Math.min(raw, 0.1);
      acc = acc * 0.92 + rw * 0.08;
      if (acc > 0.027) { slow += rw; fastT = 0; } else if (acc < 0.0185) { fastT += rw; slow = 0; } else { slow = 0; fastT = 0; }
      // remember where it started to struggle so the coat does not pump thicker and thinner
      if (slow > 0.8) { R.hairLod = Math.max(0.3, R.hairLod * 0.85); lodCap = R.hairLod; capT = 0; slow = 0; }
      capT += rw; if (capT > 45) { lodCap = Math.min(1, lodCap * 1.12); capT = 0; }
      if (fastT > 3) { R.hairLod = Math.min(lodCap, R.hairLod * 1.12); fastT = 0; }
    }
    A.frames = (A.frames || 0) + 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', function () { last = performance.now(); });
})();
