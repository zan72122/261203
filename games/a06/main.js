// a06 — boot + loop (prototype stage)
(function () {
  'use strict';
  var A = window.A06, M = A.M, U = A.U, R = A.Render, PM = A.PigModel;
  var canvas = document.getElementById('stage');
  var qs = {};
  location.search.replace(/[?&]([^=&]+)=([^&]*)/g, function (_, k, v) { qs[k] = decodeURIComponent(v); });
  A.qs = qs;
  if (!R.init(canvas)) return;
  A.Scene.init();

  var C = PM.C;
  var specs = {
    mike: { coat: PM.coats.mike, n: +qs.n || 90000, len: 0.085, lean: 0.42, width: 0.0024, curl: 0.3, droop: 0.25, seed: 11, skin: C.pink, lidL: C.red, lidR: C.black, earL: U.srgb(214, 150, 140), earR: U.srgb(70, 54, 52) },
    abby: { coat: PM.coats.abby, n: +qs.n || 90000, len: 0.11, lean: 0.6, width: 0.0026, curl: 0.2, droop: 0.4, seed: 23, skin: C.pink, lidL: C.gold, lidR: C.gold, earL: U.srgb(190, 128, 112), earR: U.srgb(190, 128, 112),
      rosettes: [[-0.3, 0.37, 0.1, 0.085], [-0.3, 0.37, -0.1, 0.085], [-0.08, 0.37, 0.09, 0.08], [-0.08, 0.37, -0.09, 0.08], [0.1, 0.3, 0.14, 0.07], [0.1, 0.3, -0.14, 0.07], [-0.38, 0.2, 0.2, 0.08], [-0.38, 0.2, -0.2, 0.08], [0.25, 0.335, 0.0, 0.05]] },
    dutch: { coat: PM.coats.dutch, n: +qs.n || 80000, len: 0.08, lean: 0.4, width: 0.0026, curl: 0.3, droop: 0.25, seed: 37, skin: C.pink, lidL: C.black, lidR: C.black, earL: U.srgb(60, 48, 46), earR: U.srgb(60, 48, 46), eyeScale: 1.08 }
  };
  function makePig(spec, x, z, yaw, scale) {
    return { gpu: R.buildPig(spec), pos: [x, 0, z], yaw: yaw, pitch: 0, roll: 0, scale: scale, pose: PM.newPose(), model: M.ident(), sway: [0, 0, 0], pets: [], lod: 1 };
  }
  var world = (A.world = { pigs: [], t: 0 });
  var which = (qs.pigs || 'mike,abby,dutch').split(',');
  var layout = [[-0.18, -0.2, 0.3, 0.27], [0.2, -0.36, 2.6, 0.265], [0.12, 0.02, 1.2, 0.21]];
  for (var i = 0; i < which.length; i++) {
    var L = layout[i];
    world.pigs.push(makePig(specs[which[i]], L[0], L[1], qs.yaw !== undefined ? +qs.yaw : L[2], L[3]));
  }
  if (qs.eye) { var e = qs.eye.split(',').map(Number); R.cam.eye = e.slice(0, 3); R.cam.target = e.slice(3, 6); }

  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    world.t += dt; R.time = world.t;
    R.resize();
    for (var i = 0; i < world.pigs.length; i++) {
      var p = world.pigs[i];
      p.pose.breath = 0.012 * Math.sin(world.t * 9 + i);
      p.pose.nose = Math.sin(world.t * 22 + i * 2);
      M.trs(p.pos[0], p.pos[1], p.pos[2], p.yaw, p.pitch, p.roll, p.scale, p.model);
    }
    R.frame(world);
    A.frames = (A.frames || 0) + 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
