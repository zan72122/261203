// a05 — the game: a rabbit on the lawn, a basket of greens, and one small hand.
window.A05.boot = function () {
  'use strict';
  var A = window.A05, M = A.M, G = A.G, Kit = A.FoodKit, Snd = A.Audio;
  var qs = {};
  location.search.replace(/[?&]([^=&]+)=([^&]*)/g, function (_, k, v) { qs[k] = decodeURIComponent(v); });

  var canvas = document.getElementById('gl'), ui = document.getElementById('ui');
  var gl = G.init(canvas);
  if (!gl) return;
  var uctx = ui.getContext('2d');

  // ------------------------------------------------------------------ world
  var small = Math.min(window.innerWidth, window.innerHeight) < 500;
  var density = qs.d ? parseFloat(qs.d) : (small ? 0.6 : 0.85);
  var rabbit = new A.Rabbit(density);
  var scene = new A.Scene(qs.g ? parseFloat(qs.g) : (small ? 0.6 : 1));
  var kit = new Kit();

  var HOME = [12, 0, 32];
  var BASKET = [-21, 0, 36];
  var HOLE_A = [scene.holeA[0], scene.holeA[1]], HOLE_B = [scene.holeB[0], scene.holeB[1]];
  var MOUND = [scene.mound[0], scene.mound[1]];
  var BOUND = { x0: -58, x1: 74, z0: -88, z1: 56 };
  var HOLD_PLANE_Z = 52;
  var DIG_DEPTH = 27, MOUND_H = 33, HOLE_B_DEPTH = 24;

  var env = {
    vp: M.m4(), view: M.m4(), proj: M.m4(), camPos: [0, 24, 105],
    sunDir: M.norm([-0.62, 0.62, -0.30]), sunCol: [2.9, 2.55, 2.0], skyCol: [0.50, 0.62, 0.80], gndCol: [0.16, 0.24, 0.07],
    wind: new Float32Array([0.8, 0.6, 0.10, 1.0]), projScale: 1, minPx: 0.9, noise: scene.noise, time: 0,
    camR: [1, 0, 0], camU: [0, 1, 0], camF: [0, 0, -1], occ: rabbit.occ, catchDir: [0, 1, 0]
  };
  var cam = {
    eye: [0, 24, 105], at: [0, 9, 10], fov: 38,
    tAt: [0, 9, 10], tFov: 38, aspect: 1.33
  };
  var debugCam = null;
  if (qs.cam) {
    var cc = qs.cam.split(',').map(parseFloat);
    debugCam = { eye: [cc[0], cc[1], cc[2]], at: [cc[3], cc[4], cc[5]], fov: cc[6] || 36 };
  }

  rabbit.pos = [HOME[0], 0, HOME[2]];
  rabbit.yaw = qs.yaw ? parseFloat(qs.yaw) * Math.PI / 180 : 0.35;

  // how far forward / how high the mouth sits for each posture mix
  var REACH = [];
  [[{ down: 1 }], [{ down: 0.66 }], [{ down: 0.33 }], [{}], [{ stand: 0.33 }], [{ stand: 0.66 }], [{ stand: 1 }]].forEach(function (e) {
    var m = rabbit.probe(e[0]);
    REACH.push({ w: e[0], y: m[1], z: m[2] });
  });
  function reachFor(y) {
    var i;
    if (y <= REACH[0].y) return { down: 1, stand: 0, z: REACH[0].z, y: REACH[0].y };
    for (i = 0; i < REACH.length - 1; i++) {
      var a = REACH[i], b = REACH[i + 1];
      if (y <= b.y) {
        var t = (y - a.y) / (b.y - a.y);
        return {
          down: M.lerp(a.w.down || 0, b.w.down || 0, t), stand: M.lerp(a.w.stand || 0, b.w.stand || 0, t),
          z: M.lerp(a.z, b.z, t), y: y
        };
      }
    }
    var l = REACH[REACH.length - 1];
    return { down: 0, stand: 1, z: l.z, y: l.y };
  }
  var MAX_REACH_Y = REACH[REACH.length - 1].y;

  // ------------------------------------------------------------------ helpers
  function quatFromBasis(x, y, z) {
    var m00 = x[0], m01 = y[0], m02 = z[0], m10 = x[1], m11 = y[1], m12 = z[1], m20 = x[2], m21 = y[2], m22 = z[2];
    var tr = m00 + m11 + m22, s;
    if (tr > 0) { s = Math.sqrt(tr + 1) * 2; return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s]; }
    if (m00 > m11 && m00 > m22) { s = Math.sqrt(1 + m00 - m11 - m22) * 2; return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
    if (m11 > m22) { s = Math.sqrt(1 + m11 - m00 - m22) * 2; return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
    s = Math.sqrt(1 + m22 - m00 - m11) * 2; return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  function qFromZ(dir, roll) {
    var z = M.norm(dir);
    var up = Math.abs(z[1]) > 0.92 ? [Math.sin(roll || 0), 0, Math.cos(roll || 0)] : [0, 1, 0];
    var x = M.norm(M.cross(up, z)), y = M.cross(z, x);
    return quatFromBasis(x, y, z);
  }
  function fwdOf(yaw) { return [Math.sin(yaw), 0, Math.cos(yaw)]; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clampToField(p) {
    p[0] = M.clamp(p[0], BOUND.x0, BOUND.x1); p[2] = M.clamp(p[2], BOUND.z0, BOUND.z1);
    // keep out of the basket
    var dx = p[0] - BASKET[0], dz = p[2] - BASKET[2], d = Math.sqrt(dx * dx + dz * dz);
    if (d < 19) { p[0] = BASKET[0] + dx / (d || 1) * 19; p[2] = BASKET[2] + dz / (d || 1) * 19; }
    return p;
  }

  var W = 1, H = 1, pr = 1, prCap = qs.pr ? parseFloat(qs.pr) : 1.5;
  function resize() {
    pr = Math.min(window.devicePixelRatio || 1, prCap);
    var cw = canvas.clientWidth || window.innerWidth, ch = canvas.clientHeight || window.innerHeight;
    var w = Math.max(2, Math.round(cw * pr)), h = Math.max(2, Math.round(ch * pr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (ui.width !== cw || ui.height !== ch) { ui.width = cw; ui.height = ch; }
    W = cw; H = ch;
  }
  window.addEventListener('resize', resize);
  resize();

  function updateCamera(dt) {
    var c = debugCam || cam;
    if (!debugCam) {
      var k = 1 - Math.exp(-dt * (cam.kAt || 2.2));
      cam.at = M.mix(cam.at, cam.tAt, k);
      cam.fov = M.lerp(cam.fov, cam.tFov, 1 - Math.exp(-dt * (cam.kFov || 1.8)));
    }
    var aspect = canvas.width / canvas.height;
    cam.aspect = aspect;
    var fovDeg = c.fov;
    // keep the horizontal view on narrow screens
    if (aspect < 1.3) fovDeg = 2 * Math.atan(Math.tan(fovDeg * Math.PI / 360) * 1.3 / aspect) * 180 / Math.PI;
    var fov = fovDeg * Math.PI / 180;
    M.perspective(env.proj, fov, aspect, 4, 2500);
    M.lookAt(env.view, c.eye, c.at, [0, 1, 0]);
    M.m4mul(env.vp, env.proj, env.view);
    env.camPos = c.eye;
    env.projScale = canvas.height / (2 * Math.tan(fov / 2));
    var f = M.norm(M.sub(c.at, c.eye)), r = M.norm(M.cross(f, [0, 1, 0])), u = M.cross(r, f);
    var th = Math.tan(fov / 2);
    env.camF = f; env.camR = M.mul(r, th * aspect); env.camU = M.mul(u, th);
    env.catchDir = M.norm(M.add(M.add(M.mul(r, -0.35), M.mul(u, 0.55)), M.mul(f, -0.75)));
  }
  function screenRay(px, py) {
    var nx = px / W * 2 - 1, ny = 1 - py / H * 2;
    return M.norm(M.add(env.camF, M.add(M.mul(env.camR, nx), M.mul(env.camU, ny))));
  }
  function project(p) {
    var m = env.vp;
    var x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
    var y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    var w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 0.01) return null;
    return [(x / w * 0.5 + 0.5) * W, (0.5 - y / w * 0.5) * H, w];
  }
  function rayGround(d) {
    var o = env.camPos;
    if (d[1] > -0.02) return null;
    var t = -o[1] / d[1], p = [o[0] + d[0] * t, 0, o[2] + d[2] * t];
    for (var i = 0; i < 2; i++) {
      var hgt = scene.height(p[0], p[2]);
      t = (hgt - o[1]) / d[1];
      p = [o[0] + d[0] * t, hgt, o[2] + d[2] * t];
    }
    return p;
  }
  function rayRabbit(d) {
    if (!rabbit.visible) return null;
    var o = env.camPos, best = null, occ = rabbit.occ, n = A.Rabbit.NOCC_OWN;
    for (var i = 0; i < n; i++) {
      var c = [occ[i * 4], occ[i * 4 + 1], occ[i * 4 + 2]], r = occ[i * 4 + 3] * 1.3 + 0.8;
      var oc = M.sub(o, c), b = M.dot(oc, d), cc = M.dot(oc, oc) - r * r, h = b * b - cc;
      if (h < 0) continue;
      var t = -b - Math.sqrt(h);
      if (t > 0 && (!best || t < best.t)) best = { t: t, i: i, p: M.add(o, M.mul(d, t)) };
    }
    return best;
  }
  function holdPoint(d) {
    var o = env.camPos;
    var t = (HOLD_PLANE_Z - o[2]) / d[2];
    var p = [o[0] + d[0] * t, o[1] + d[1] * t, HOLD_PLANE_Z];
    if (t < 0 || p[1] < 3.5) {
      var g = rayGround(d);
      if (g) p = [g[0], g[1] + 3.5, g[2]];
      else p[1] = 3.5;
    }
    p[0] = M.clamp(p[0], -75, 85); p[1] = Math.min(p[1], 44);
    p[2] = M.clamp(p[2], -80, 66);
    return p;
  }

  // ------------------------------------------------------------------ foods
  var foods = [];
  var SLOT_DEF = [
    { type: 'carrot', off: [-3.6, 0.8, 1.6], dir: M.norm([-0.26, 1, 0.14]) },
    { type: 'carrot', off: [0.4, 1.0, -2.6], dir: M.norm([0.07, 1, -0.2]) },
    { type: 'carrot', off: [3.7, 0.6, 2.4], dir: M.norm([0.3, 1, 0.2]) },
    { type: 'dand', off: [-5.6, 2.2, -1.6], dir: M.norm([-0.46, 1, -0.1]) },
    { type: 'dand', off: [5.9, 2.6, -1.2], dir: M.norm([0.5, 1, -0.05]) },
    { type: 'leaf', off: [-1.2, 18.2, 4.6], dir: M.norm([-0.1, -1, -0.3]) },
    { type: 'leaf', off: [2.6, 17.6, -4.9], dir: M.norm([0.14, -1, 0.32]) }
  ];
  var slots = SLOT_DEF.map(function (s, i) {
    return { type: s.type, off: s.off, dir: s.dir, grow: 1, wig: 0, id: i };
  });
  function slotOrigin(s) {
    var rise = (1 - M.easeOut(s.grow)) * 11;
    var up = s.dir[1] > 0 ? 1 : -1;
    return [BASKET[0] + s.off[0] - s.dir[0] * rise * up, s.off[1] - s.dir[1] * rise * up - (up < 0 ? rise * 0.2 : 0), BASKET[2] + s.off[2] - s.dir[2] * rise * up];
  }
  function slotHandle(s) {
    var o = slotOrigin(s), k = s.type === 'carrot' ? 16 : (s.type === 'dand' ? 13.5 : 3.5);
    return M.add(o, M.mul(s.dir, k));
  }
  var HOLD_Z = { carrot: 17.5, dand: 12.6, leaf: 13.5 };
  // seconds of chewing per whole food, and bite-sized steps for the crunchy root
  function newFood(type, origin, dir) {
    var f = {
      type: type, len: Kit.lengthOf(type), state: 'held', dir: dir.slice(), origin: origin.slice(),
      eaten: 0, vel: [0, 0, 0], bend: [0, 0], scale: 1, t: 0, roll: Math.random() * 6
    };
    foods.push(f);
    return f;
  }
  function bitePoint(f) { return M.add(f.origin, M.mul(f.dir, f.eaten * f.len)); }
  function foodCenter(f) { return M.add(f.origin, M.mul(f.dir, (f.eaten + (1 - f.eaten) * 0.5) * f.len)); }

  // ------------------------------------------------------------------ brain
  var B = {
    state: 'idle', t: 0, sub: '', subT: 0,
    hop: null, pause: 0, hopsInRow: 0,
    food: null, biteT: 0, bitePhase: '', fedCount: 0, everFed: false,
    bliss: 0, petting: false, petIdle: 0,
    act: 'look', actT: 0, actDur: 2, lookP: null, lookHold: 0,
    interest: null, interestT: 0,
    digDone: false, digging: false, digProg: 0, digT: 0,
    tunnelFrom: null, tunnelTo: null,
    earAim: { L: 0, R: 0 }, earBack: 0.12, earT: 0,
    gameT: 0, autoDigAt: qs.dig ? parseFloat(qs.dig) : 24, lastTouchT: -99, happyT: 0, nextBinky: false,
    yOff: 0, sink: 0, dirt: 0, excite: 0, hintT: 0, hintDone: false,
    // binky show / bunny flop
    bk: null, binkyN: 0, seenBinky: false, lastShowT: -99, fedSinceShow: 0, introHop: false,
    autoBinkyAt: qs.binky ? parseFloat(qs.binky) : 9, melt: 0,
    flopSide: 1, flopFrom: '', flopIdle: 0, flopDue: false, flopAt: 0, seenFlop: false, lastFlopT: -99, twitchT: 3,
    // nest material: how full the mouth is with grass (0..1), how many trips so far
    carry: 0, nestTrips: 0, nestPicks: 0, nestDue: false, nestAt: 0
  };

  function setState(s, sub) { B.state = s; B.t = 0; B.sub = sub || ''; B.subT = 0; }
  function setSub(s) { B.sub = s; B.subT = 0; }

  // ---- hopping: the only way a rabbit gets anywhere ----
  function startHop(tx, tz, opt) {
    opt = opt || {};
    var dx = tx - rabbit.pos[0], dz = tz - rabbit.pos[2];
    var dist = Math.sqrt(dx * dx + dz * dz);
    var yaw1 = opt.yaw !== undefined ? opt.yaw : (dist > 0.5 ? Math.atan2(dx, dz) : rabbit.yaw);
    var T = opt.T || (0.30 + dist * 0.0052);
    B.hop = {
      x0: rabbit.pos[0], z0: rabbit.pos[2], x1: tx, z1: tz,
      yaw0: rabbit.yaw, dyaw: M.angDiff(rabbit.yaw, yaw1), T: T, t: 0,
      h: opt.h !== undefined ? opt.h : (2.2 + dist * 0.24), amt: opt.amt !== undefined ? opt.amt : M.clamp(0.35 + dist / 22, 0.35, 1.0),
      binky: !!opt.binky, spin: opt.spin || 0, landed: false
    };
    if (opt.binky) { rabbit.ctl.kick = 1; rabbit.ctl.twist = opt.spin > 0 ? 1 : -1; }
  }
  function updateHop(dt) {
    var h = B.hop;
    if (!h) { rabbit.ctl.hop = -1; return; }
    h.t += dt;
    var ph = M.sat(h.t / h.T);
    rabbit.ctl.hop = ph; rabbit.ctl.hopAmt = h.amt;
    var u = M.sat((ph - 0.14) / 0.60);
    var us = u * u * (3 - 2 * u);
    rabbit.pos[0] = M.lerp(h.x0, h.x1, us); rabbit.pos[2] = M.lerp(h.z0, h.z1, us);
    B.yOff = h.h * 4 * u * (1 - u);
    rabbit.yaw = h.yaw0 + (h.dyaw + h.spin) * M.ease(M.sat(ph * 1.5));
    rabbit.ctl.tailUp = (ph > 0.1 && ph < 0.8) ? 1 : 0;
    if (!h.landed && ph > 0.72) {
      h.landed = true;
      Snd.thump(M.clamp(h.h / 10, 0.25, 1));
      if (h.binky) { rabbit.ctl.kick = 0; rabbit.ctl.twist = 0; }
    }
    if (ph >= 1) {
      rabbit.yaw = h.yaw0 + h.dyaw + h.spin;
      B.hop = null; rabbit.ctl.hop = -1; B.yOff = 0; rabbit.ctl.tailUp = 0;
      B.hopsInRow++;
    }
  }
  // returns true when within stopDist of (tx,tz)
  function moveToward(tx, tz, stopDist, eager) {
    if (B.hop) return false;
    var dx = tx - rabbit.pos[0], dz = tz - rabbit.pos[2];
    var dist = Math.sqrt(dx * dx + dz * dz);
    if (dist <= stopDist) return true;
    if (B.pause > 0) return false;
    var want = Math.atan2(dx, dz), dy = M.angDiff(rabbit.yaw, want);
    if (Math.abs(dy) > 1.25) {
      // pivot on the spot with a small hop
      startHop(rabbit.pos[0] + Math.sin(want) * 2, rabbit.pos[2] + Math.cos(want) * 2, { yaw: rabbit.yaw + M.clamp(dy, -1.7, 1.7), T: 0.26, h: 1.6, amt: 0.4 });
    } else {
      var L = Math.min(dist - stopDist * 0.6, eager ? 30 : 24);
      L = Math.max(L, 1.5);
      var p = clampToField([rabbit.pos[0] + dx / dist * L, 0, rabbit.pos[2] + dz / dist * L]);
      startHop(p[0], p[2], {});
    }
    // rabbits move in bursts: two or three hops, then a beat of stillness
    B.pause = eager ? rnd(0.03, 0.09) : (B.hopsInRow % 3 === 2 ? rnd(0.35, 0.8) : rnd(0.05, 0.16));
    return false;
  }
  function faceYaw(want, tol) {
    if (B.hop) return false;
    var dy = M.angDiff(rabbit.yaw, want);
    if (Math.abs(dy) < (tol || 0.2)) return true;
    if (B.pause > 0) return false;
    startHop(rabbit.pos[0], rabbit.pos[2], { yaw: rabbit.yaw + M.clamp(dy, -1.6, 1.6), T: 0.25, h: 1.5, amt: 0.38 });
    B.pause = 0.05;
    return false;
  }

  function headPos() { return rabbit.boneWorld('head', [0, 14, 14]); }
  function lookAtCamera() { return [env.camPos[0] * 0.5, env.camPos[1] * 0.9, env.camPos[2] * 0.7]; }

  function earsAlert(target) {
    // aim both dishes at a world point; each ear turns on its own
    if (!target) { B.earAim.L = 0; B.earAim.R = 0; return; }
    var dx = target[0] - rabbit.pos[0], dz = target[2] - rabbit.pos[2];
    var rel = M.angDiff(rabbit.yaw + rabbit.sLookY.x, Math.atan2(dx, dz));
    B.earAim.L = M.clamp(rel, -1.9, 1.9); B.earAim.R = M.clamp(-rel, -1.9, 1.9);
  }

  // ---- foods the rabbit could go for ----
  function pickFood() {
    var best = null, bd = 1e9;
    for (var i = 0; i < foods.length; i++) {
      var f = foods[i];
      if (f.state !== 'held' && f.state !== 'ground') continue;
      var d = M.dist(foodCenter(f), rabbit.pos) - (f.state === 'held' ? 30 : 0);
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  function happyBurst(big) {
    B.happyT = 1.6; rabbit.ctl.earFlick = 1;
    if (big) wantBinky(typeof big === 'number' ? big : 3);
  }
  // joy is queued here and bursts out the next time the rabbit has nothing else to do
  function wantBinky(n) { B.nextBinky = true; B.binkyN = Math.max(B.binkyN || 0, n); }

  // ------------------------------------------------------------------ states
  function idleUpdate(dt) {
    var c = rabbit.ctl;
    // food shows up -> go for it
    var f = pickFood();
    if (f) { B.food = f; setState('eat', 'approach'); return; }
    B.biteJoy = false;
    if (B.tunnelWant) { var tw = B.tunnelWant; B.tunnelWant = null; if (B.gameT - B.tunnelWantT < 8) { startTunnel(tw); return; } }
    if (B.nextBinky && !B.hop && !(B.swallowT > 0.3)) { var why = B.afterDig ? 'dig' : 'joy'; B.afterDig = false; startBinky(B.binkyN || 3, why); return; }
    if (B.interest) { setState('investigate'); return; }
    if (!B.digDone && B.gameT > B.autoDigAt && !pointer.down) { startDig(); return; }
    var untouched = !pointer.down && B.gameT - B.lastTouchT > 1.2;
    // nobody has made it happy yet: out on the lawn in the sun it cannot hold the joy in anyway
    if (!B.seenBinky && B.gameT > B.autoBinkyAt && untouched && !B.hop) { startBinky(3, 'auto'); return; }
    // ... and before that, a few ordinary little hops, so the difference is plain to see
    if (!B.introHop && !B.seenBinky && B.gameT > B.autoBinkyAt - 4.6 && B.gameT < B.autoBinkyAt - 2 && untouched) {
      B.introHop = true; B.act = 'wander'; B.actT = 0; B.actDur = 3.6;
      B.wanderP = clampToField([HOME[0] + 26, 0, HOME[2] - 15]);
    }
    // worn out and content after the big show: over it goes, onto its side
    // (not when the burrow is about to be dug: the flop needs its own quiet moment)
    if (B.flopDue && B.gameT > B.flopAt && untouched && !B.hop && B.gameT - B.lastTouchT > 2.5 && (B.digDone || B.gameT < B.autoDigAt - 5.5)) { B.flopDue = false; startFlop('auto'); return; }
    // the burrow is new: straight after the celebration it starts to furnish it
    if (B.nestDue && B.digDone && B.gameT > B.nestAt && untouched && !B.hop) { B.nestDue = false; startNest(); return; }

    B.actT += dt;
    if (B.actT > B.actDur) {
      B.actT = 0;
      var r = Math.random();
      var calm = B.gameT - B.lastTouchT > 8;
      // now and then it remembers its burrow and pops through on its own
      // (the first such trip comes sooner, and most trips it takes bedding along: a whole mouthful of grass)
      var gap = B.nestTrips ? 38 : 22;
      if (B.digDone && calm && !B.hop && B.gameT - (B.lastTunnelT || 0) > gap && B.gameT - B.lastFlopT > 6 && B.gameT - B.lastShowT > 5 && Math.random() < (B.nestTrips ? 0.3 : 0.6)) {
        if (!B.nestTrips || Math.random() < 0.65) startNest();
        else startTunnel(Math.random() < 0.6 ? HOLE_A : HOLE_B);
        return;
      }
      // left in peace: a burst of joy out of nowhere, or a sudden flop in the sun
      var settled = B.gameT - (B.lastTunnelT || 0) > 16;      // not straight after a trip through the burrow
      if (calm && settled && !B.hop && B.seenBinky && B.gameT - B.lastShowT > 26 && B.gameT - B.lastFlopT > 8 && Math.random() < 0.22) {
        startBinky(Math.random() < 0.5 ? 1 : 2, 'whim');
        return;
      }
      if (calm && settled && !B.hop && B.seenFlop && B.gameT - B.lastFlopT > 34 && B.gameT - B.lastShowT > 8 && Math.random() < 0.16) {
        startFlop('auto');
        return;
      }
      if (r < 0.34) { B.act = 'look'; B.actDur = rnd(1.2, 3.2); B.lookP = Math.random() < 0.55 ? lookAtCamera() : [rabbit.pos[0] + rnd(-90, 90), rnd(0, 30), rabbit.pos[2] + rnd(-60, 90)]; }
      else if (r < 0.46) { B.act = 'ear'; B.actDur = rnd(0.9, 1.8); B.earAim[Math.random() < 0.5 ? 'L' : 'R'] = rnd(-1.6, 1.6); }
      else if (r < 0.58) { B.act = 'stand'; B.actDur = rnd(2.0, 3.2); B.lookP = [rabbit.pos[0] + rnd(-80, 80), 30, rabbit.pos[2] + 80]; }
      else if (r < 0.70 && calm) { B.act = 'groom'; B.actDur = rnd(2.6, 4.0); }
      else if (r < 0.82) { B.act = 'graze'; B.actDur = rnd(2.4, 3.6); }
      else if (r < 0.93) {
        B.act = 'wander'; B.actDur = 3.5;
        var a = Math.random() * 6.28, d = rnd(14, 34);
        B.wanderP = clampToField([M.clamp(HOME[0] + Math.cos(a) * d, -6, 34), 0, M.clamp(HOME[2] + Math.sin(a) * d * 0.7, 2, 38)]);
      } else { B.act = 'sniffbasket'; B.actDur = 3.8; }
      if (!B.everFed && B.gameT > 5 && B.gameT < B.autoDigAt - 6 && Math.random() < 0.45) { B.act = 'sniffbasket'; B.actDur = 3.8; }
    }
    c.stand = 0; c.groom = 0; c.down = 0; c.chew = 0; c.noseRate = 3.2; c.lid = 0;
    c.look = B.lookP || lookAtCamera(); c.lookW = 1;
    switch (B.act) {
      case 'stand':
        c.stand = B.actT < B.actDur - 0.5 ? 1 : 0; c.noseRate = 6;
        if (Math.random() < dt * 0.8) B.lookP = [rabbit.pos[0] + rnd(-90, 90), rnd(20, 40), rabbit.pos[2] + rnd(20, 90)];
        break;
      case 'groom':
        c.groom = B.actT < B.actDur - 0.4 ? 1 : 0; c.lookW = 0; c.lid = 0.55;
        break;
      case 'graze':
        c.down = B.actT < B.actDur * 0.45 ? 1 : 0; c.lookW = c.down ? 0 : 1;
        c.chew = (B.actT > B.actDur * 0.3 && B.actT < B.actDur - 0.3) ? 1 : 0;
        c.noseRate = 5;
        if (c.chew && Math.random() < dt * 4.6) Snd.chew(0.25);
        break;
      case 'wander':
        if (B.wanderP && moveToward(B.wanderP[0], B.wanderP[2], 3)) { B.actT = B.actDur; B.lookP = lookAtCamera(); }
        if (B.wanderP) c.look = [B.wanderP[0], 6, B.wanderP[2]];
        break;
      case 'sniffbasket':
        // hint: go to the basket, stretch up at the greens, look back at the child
        var bp = [BASKET[0] + 21, 0, BASKET[2] + 4];
        if (moveToward(bp[0], bp[2], 4)) {
          if (faceYaw(Math.atan2(BASKET[0] - rabbit.pos[0], BASKET[2] - rabbit.pos[2]), 0.35)) {
            var ph = B.actT / B.actDur;
            c.stand = ph < 0.7 ? 0.6 : 0; c.noseRate = 8;
            c.look = ph < 0.7 ? [BASKET[0], 20, BASKET[2]] : lookAtCamera();
          }
        } else { B.actT = Math.min(B.actT, 1.0); c.look = [BASKET[0], 14, BASKET[2]]; }
        break;
      default: break;
    }
    // ears: mostly up and scanning; one drifts back to centre on its own time
    B.earT -= dt;
    if (B.earT < 0) { B.earT = rnd(1.5, 4); B.earAim.L *= 0.2; B.earAim.R *= 0.2; }
    B.earBack = 0.10;
  }

  function investigateUpdate(dt) {
    var c = rabbit.ctl, p = B.interest;
    if (!p) { setState('idle'); return; }
    var f = pickFood();
    if (f) { B.interest = null; B.food = f; setState('eat', 'approach'); return; }
    c.stand = 0; c.groom = 0; c.chew = 0;
    earsAlert(p);
    B.interestT += dt;
    if (B.interestT < 0.35) {      // freeze first: ears snap round, body still
      c.look = [p[0], 4, p[2]]; c.noseRate = 0.5; c.down = 0; return;
    }
    var fw = [p[0] - rabbit.pos[0], 0, p[2] - rabbit.pos[2]], d = M.len(fw);
    c.look = [p[0], 2, p[2]]; c.noseRate = 7;
    if (B.sub !== 'sniff') {
      var ip = clampToField([p[0] - fw[0] / (d || 1) * 15, 0, p[2] - fw[2] / (d || 1) * 15]);
      if (moveToward(ip[0], ip[2], 3, true) || B.interestT > 5) { setSub('sniff'); }
      c.down = 0;
    } else {
      B.subT += dt;
      c.down = B.subT < 1.3 ? 1 : 0; c.lookW = c.down ? 0.3 : 1;
      if (c.down && Math.random() < dt * 5) Snd.sniff();
      if (B.subT > 1.5) c.look = lookAtCamera();
      if (B.subT > 2.4) { B.interest = null; earsAlert(null); setState('idle'); B.act = 'look'; B.actT = 0; B.actDur = 1.5; B.lookP = lookAtCamera(); }
    }
  }

  var CHEW_RATE = { carrot: 0, dand: 0.40, leaf: 0.30 };  // fraction per second while munching
  function eatUpdate(dt) {
    var c = rabbit.ctl, f = B.food;
    if (!f || f.state === 'gone' || (f.state !== 'held' && f.state !== 'ground' && f.state !== 'mouth' && f.state !== 'fall' && f.state !== 'toss')) {
      B.food = pickFood();
      if (!B.food) { c.chew = 0; c.jawOpen = 0; c.lean = [0, 0, 0]; c.down = 0; c.stand = 0; setState('idle'); B.actT = 0; B.act = 'look'; B.actDur = 1.4; B.lookP = lookAtCamera(); }
      else if (B.biteJoy && !B.hop) {
        // more greens are waiting, but that one was too good: a single leap of joy first, then on to the next
        B.biteJoy = false; B.food = null; c.chew = 0; c.jawOpen = 0; c.lean = [0, 0, 0]; c.down = 0; c.stand = 0;
        startBinky(1, 'bite');
      }
      else setSub('approach');
      return;
    }
    c.groom = 0; B.earBack = 0.05;
    if (f.state === 'fall' || f.state === 'toss') {
      c.look = foodCenter(f); c.lookW = 1; c.noseRate = 7; c.down = 0; c.stand = 0; c.chew = 0; earsAlert(foodCenter(f));
      return;
    }
    if (f.state === 'mouth') {
      // munching with the food held in the teeth: watch the child while it shrinks
      c.down = 0; c.stand = 0; c.lean = [0, 0, 0];
      c.look = lookAtCamera(); c.lookW = 0.85; c.noseRate = 4.5;
      earsAlert(null);
      var camYaw = Math.atan2(env.camPos[0] * 0.5 - rabbit.pos[0], env.camPos[2] - rabbit.pos[2]);
      var offCam = M.angDiff(rabbit.yaw, camYaw);
      if (Math.abs(offCam) > 1.0) faceYaw(camYaw + (offCam > 0 ? -0.55 : 0.55), 0.3);
      B.biteT += dt;
      var crunchy = f.type === 'carrot' && f.eaten < Kit.CARROT_ROOT / Kit.CARROT_LEN - 0.01;
      if (crunchy) {
        // bite ... chew chew chew ... bite
        if (B.bitePhase === 'bite') {
          c.jawOpen = B.biteT < 0.14 ? 1 : 0; c.chew = 0;
          if (B.biteT > 0.2) {
            f.eaten = Math.min(1, f.eaten + 2.2 / f.len);
            Snd.crunch(1);
            crumbs(rabbit.mouthWorld(), [0.85, 0.36, 0.05], 5);
            B.bitePhase = 'chew'; B.biteT = 0; B.chewDur = rnd(0.85, 1.25);
          }
        } else {
          c.chew = 1; c.jawOpen = 0;
          if (Math.random() < dt * 4.6) Snd.chew(0.7);
          if (B.biteT > B.chewDur) { B.bitePhase = 'bite'; B.biteT = 0; }
        }
      } else {
        c.chew = 1; c.jawOpen = 0;
        var rate = f.type === 'carrot' ? 0.36 : CHEW_RATE[f.type];
        // typewriter rhythm: quick nibbling bursts, tiny rests
        var burst = (Math.sin(B.biteT * 5.2) > -0.55) ? 1.25 : 0.1;
        f.eaten = Math.min(1, f.eaten + rate * burst * dt);
        if (Math.random() < dt * 5) Snd.chew(f.type === 'leaf' ? 0.55 : 0.4);
        if (f.type === 'dand' && f.eaten > 0.9 && !f.popped) { f.popped = true; crumbs(rabbit.mouthWorld(), [0.98, 0.8, 0.1], 7); }
      }
      if (f.eaten >= 0.995) {
        f.state = 'gone'; B.fedCount++; B.everFed = true;
        c.chew = 1; B.food = null; B.swallowT = 0.9;
        B.fedSinceShow++; B.biteJoy = true;
        happyBurst(Math.min(5, 2 + B.fedSinceShow + (B.fedCount % 2)));
        Snd.happy();
      }
      return;
    }
    // --- held by the child or lying on the lawn: get the mouth to the bitten end ---
    var bp = bitePoint(f);
    var held = f.state === 'held';
    var gy = scene.walkHeight(rabbit.pos[0], rabbit.pos[2]);
    var ry = bp[1] - gy;
    var rc = reachFor(M.clamp(ry, 1.5, MAX_REACH_Y));
    var dx = bp[0] - rabbit.pos[0], dz = bp[2] - rabbit.pos[2], dist = Math.sqrt(dx * dx + dz * dz);
    var want = Math.atan2(dx, dz);
    c.look = bp; c.lookW = dist < 30 ? 0.55 : 1; c.noseRate = 8; c.chew = 0;
    earsAlert(bp);
    var near = dist < rc.z + 16;
    c.down = near ? rc.down : 0; c.stand = near ? rc.stand : 0;
    // where to sit so the mouth lands on the bitten end (never outside the lawn, never in the basket)
    var sp = clampToField([bp[0] - dx / (dist || 1) * rc.z, 0, bp[2] - dz / (dist || 1) * rc.z]);
    var off = Math.sqrt((sp[0] - rabbit.pos[0]) * (sp[0] - rabbit.pos[0]) + (sp[2] - rabbit.pos[2]) * (sp[2] - rabbit.pos[2]));
    if (!held) f.wait = (f.wait || 0) + dt;
    if (off > 3.2 || Math.abs(M.angDiff(rabbit.yaw, want)) > 0.6) {
      c.lean = [0, 0, 0]; c.jawOpen = 0;
      if (off > 3.2) moveToward(sp[0], sp[2], 2.2, true);
      else faceYaw(want, 0.5);
      B.biteT = 0;
      if (!held && f.wait > 7 && !B.hop) grabFood(f);   // could not get there: tug it over anyway
      return;
    }
    if (B.hop) return;
    // fine reach with the neck
    var m = rabbit.mouthWorld();
    var err = M.sub(bp, m);
    c.lean = [M.clamp(c.lean[0] + err[0] * 0.5, -3.5, 3.5), M.clamp(c.lean[1] + err[1] * 0.5, -3, 3.5), M.clamp(c.lean[2] + err[2] * 0.5, -3.5, 3.5)];
    var e3 = M.len(err);
    if (ry > MAX_REACH_Y + 5) {          // too high: beg on tiptoe
      c.noseRate = 9; c.jawOpen = 0;
      if (Math.random() < dt * 3) Snd.sniff();
      return;
    }
    B.biteT += dt;
    if (B.biteT < 0.5) { if (Math.random() < dt * 6) Snd.sniff(); return; }   // a careful sniff first
    if (e3 < 3.2 || (!held && B.biteT > 1.6)) {
      c.jawOpen = 1;
      if (B.biteT > 0.68) {
        if (held && f.type === 'carrot') {
          // eat from the hand, bite by bite
          f.eaten = Math.min(1, f.eaten + 2.2 / f.len);
          Snd.crunch(1); crumbs(m, [0.85, 0.36, 0.05], 5);
          B.everFed = true;
          B.handChew = rnd(0.8, 1.1); setSub('handchew'); B.subT = 0; c.jawOpen = 0;
          if (f.eaten >= Kit.CARROT_ROOT / Kit.CARROT_LEN - 0.02) { f.state = 'mouth'; B.bitePhase = 'chew'; B.biteT = 0; B.chewDur = 0.6; if (pointer.food === f) pointer.food = null; }
        } else {
          // take it
          f.state = 'mouth'; B.bitePhase = f.type === 'carrot' ? 'bite' : 'chew'; B.biteT = 0; B.chewDur = 0.6;
          if (pointer.food === f) pointer.food = null;
          B.everFed = true;
          Snd.crunch(f.type === 'carrot' ? 1 : 0.4);
        }
      }
    }
    if (B.sub === 'handchew') {
      B.subT += dt; c.chew = 1; c.jawOpen = 0;
      if (Math.random() < dt * 4.6) Snd.chew(0.7);
      if (B.subT > B.handChew) { setSub('approach'); B.biteT = 0.5; }
      else B.biteT = 0.5;
    }
  }

  function grabFood(f) {
    f.state = 'mouth'; B.bitePhase = f.type === 'carrot' ? 'bite' : 'chew'; B.biteT = 0; B.chewDur = 0.6;
    if (pointer.food === f) pointer.food = null;
    B.everFed = true;
    Snd.crunch(f.type === 'carrot' ? 1 : 0.4);
  }
  function crumbs(p, col, n) {
    for (var i = 0; i < n; i++) {
      kit.spawn([p[0] + rnd(-0.4, 0.4), p[1] + rnd(-0.3, 0.3), p[2] + rnd(-0.4, 0.4)],
        [rnd(-25, 25), rnd(10, 70), rnd(-25, 25)], rnd(0.10, 0.22), [col[0] * rnd(0.8, 1.1), col[1] * rnd(0.8, 1.1), col[2]], 1.6, 1);
    }
  }

  function petUpdate(dt) {
    var c = rabbit.ctl;
    c.stand = 0; c.groom = 0; c.down = 0; c.chew = 0; c.lean = [0, 0, 0];
    c.look = lookAtCamera(); c.lookW = 1 - 0.7 * B.bliss;
    c.noseRate = M.lerp(3.5, 1.2, B.bliss);
    B.earBack = 0.2 + 0.78 * M.smooth(0.0, 0.3, B.bliss); earsAlert(null);
    // melted flat and the hand still stroking: all at once it throws itself over onto its side
    if (B.petting && B.bliss >= 0.97 && B.melt > 0.34 && B.t > 1.0 && !B.hop) { startFlop('pet'); return; }
    if (!B.petting) {
      B.petIdle += dt;
      if (B.petIdle > 1.2) B.bliss = Math.max(0, B.bliss - dt * 0.55);
      if (B.petIdle > 1.5 && B.bliss < 0.08) {
        B.bliss = 0; B.melt = 0; setState('idle'); B.act = 'look'; B.actT = 0; B.actDur = 1.6; B.lookP = lookAtCamera();
        if (B.petTotal > 0.8) happyBurst(2); else if (B.petTotal > 0.25) happyBurst(false);
        B.petTotal = 0;
      }
      var f = pickFood();
      if (f && B.petIdle > 0.4) { B.bliss = 0; B.food = f; setState('eat', 'approach'); }
    }
  }

  // ---- binky: the joy leap. A rabbit that is happy suddenly jumps high and twists body and head in mid-air.
  // Here it comes as a little show of several leaps in a row; each one is far higher than any travelling hop.
  var STAGE = { x0: -3, x1: 46, z0: 3, z1: 34, cx: 19, cz: 20 };
  var G_AIR = 600;      // a touch less than real gravity, so the twist can be seen
  function startBinky(n, why) {
    var bite = why === 'bite';       // a quick single leap between two mouthfuls; the full show stays queued
    if (!bite) { B.nextBinky = false; B.binkyN = 0; B.fedSinceShow = 0; }
    B.seenBinky = true; B.lastShowT = B.gameT; B.biteJoy = false;
    B.interest = null; B.bliss = 0; B.melt = 0;
    var hTop = n > 1 ? 50 : (bite ? 40 : 44);
    B.bk = { n: n, i: 0, why: why || '', side: 0, hMax: hTop, L: null, sign: Math.random() < 0.5 ? -1 : 1 };
    setState('binky', 'ready');
    earsAlert(null);
  }
  function leapPlan(i, n) {
    var bk = B.bk, px = rabbit.pos[0], pz = rabbit.pos[2], last = i === n - 1;
    var h = n > 1 ? M.lerp(37, bk.hMax, i / (n - 1)) : bk.hMax;
    // off in a far corner: come bounding back to the middle. Otherwise zig-zag across in front of the child.
    var ox = STAGE.cx - px, oz = STAGE.cz - pz, od = Math.sqrt(ox * ox + oz * oz), dx, dz;
    var len = last && n > 1 ? rnd(9, 15) : rnd(23, 30);
    if (bk.why === 'bite') len = rnd(6, 12);        // between mouthfuls: straight up, more or less on the spot
    if (od > 36) { dx = ox / od; dz = oz / od; len = Math.min(34, od * 0.6); }
    else {
      bk.side = bk.side ? -bk.side : (px > STAGE.cx ? -1 : 1);
      dx = bk.side; dz = rnd(-0.3, 0.3) + (STAGE.cz - pz) * 0.025;
      var dl = Math.sqrt(dx * dx + dz * dz); dx /= dl; dz /= dl;
    }
    var tp = clampToField([M.clamp(px + dx * len, STAGE.x0, STAGE.x1), 0, M.clamp(pz + dz * len, STAGE.z0, STAGE.z1)]);
    bk.sign = -bk.sign;
    // it comes down facing somewhere else; a real binky turns up to about half a circle
    var spin = bk.sign * rnd(1.7, 2.8);
    if (last) {
      var camYaw = Math.atan2(env.camPos[0] - tp[0], env.camPos[2] - tp[2]);
      spin = M.angDiff(rabbit.yaw, camYaw + bk.sign * rnd(0.35, 0.7));
    }
    return {
      x0: px, z0: pz, x1: tp[0], z1: tp[2], h: h, Ta: 2 * Math.sqrt(2 * h / G_AIR),
      yaw0: rabbit.yaw, spin: spin, dir: bk.sign, kind: last && n > 1 ? 2 : (i % 2), amp: last ? 1 : 0.9, last: last
    };
  }
  function bump(u, a, b, c2, d) { return M.smooth(a, b, u) * (1 - M.smooth(c2, d, u)); }
  function twistAt(L, u) {
    var s = L.dir * L.amp;
    if (L.kind === 0) return s * bump(u, 0.07, 0.28, 0.62, 0.88);                         // one long wring
    if (L.kind === 1) return s * Math.sin(2 * Math.PI * M.sat((u - 0.07) / 0.86));          // this way, then that way
    return s * Math.sin(3 * Math.PI * M.sat((u - 0.05) / 0.90));                           // the big one: three wriggles
  }
  function grassBits(p, n, pow, vx, vz) {
    var gy = scene.height(p[0], p[2]);
    for (var i = 0; i < n; i++) {
      var g = rnd(0.7, 1.25);
      kit.spawn([p[0] + rnd(-5, 5), gy + rnd(0.5, 2.5), p[2] + rnd(-5, 5)],
        [rnd(-90, 90) * pow + (vx || 0), rnd(90, 300) * pow, rnd(-90, 90) * pow + (vz || 0)],
        rnd(0.26, 0.6), [0.10 * g, 0.33 * g, 0.04 * g], 1.5, 1);
    }
  }
  function takeoff() {
    var L = B.bk.L, dxl = L.x1 - L.x0, dzl = L.z1 - L.z0;
    Snd.boing(B.bk.i);
    grassBits(rabbit.pos, 14, 0.85, -dxl * 2.2, -dzl * 2.2);
  }
  function endBinkyPose() {
    var c = rabbit.ctl;
    c.leap = -1; c.bTwist = 0; c.bKick = 0; c.bFlick = 0; c.squash = 0; c.flat = 0; rabbit.roll = 0; B.yOff = 0;
  }
  function binkyUpdate(dt) {
    var c = rabbit.ctl, bk = B.bk, L = bk.L, u;
    c.stand = 0; c.down = 0; c.groom = 0; c.chew = 0; c.lean = [0, 0, 0]; c.jawOpen = 0; c.lid = 0;
    B.subT += dt;
    if (B.sub === 'ready') {
      // a held breath: ears up, eyes on the child, the hindquarters wind up with a wiggle
      u = B.subT / (bk.why === 'bite' ? 0.36 : 0.6);
      var wd = M.smooth(0.3, 1.0, u);
      c.look = lookAtCamera(); c.lookW = 1 - 0.6 * wd; c.noseRate = 10;
      c.flat = 0.32 * wd; c.leap = 0.13 * wd; c.squash = -0.6 * wd;
      B.earBack = 0.02 + 0.55 * M.smooth(0.55, 1.0, u);
      rabbit.roll = Math.sin(B.subT * 34) * 0.07 * bump(u, 0.25, 0.5, 0.85, 1.0);
      c.tailUp = Math.sin(B.subT * 44) > 0 ? 0.9 : 0.2;
      if (B.subT < dt * 1.5) { c.earFlick = 1; Snd.alert(); }
      if (u >= 1) { rabbit.roll = 0; bk.L = leapPlan(0, bk.n); takeoff(); setSub('air'); }
    } else if (B.sub === 'air') {
      u = B.subT / L.Ta;
      if (u >= 1) {
        // touch-down
        rabbit.pos[0] = L.x1; rabbit.pos[2] = L.z1; B.yOff = 0; rabbit.yaw = L.yaw0 + L.spin;
        c.bTwist = 0; c.bKick = 0; c.bFlick = 0; c.squash = -1; c.leap = 0.84;
        Snd.thump(1); Snd.hopNote(bk.i, L.last);
        grassBits(rabbit.pos, L.last ? 22 : 15, 1.0, 0, 0);
        bk.i++;
        setSub('land');
      } else {
        rabbit.pos[0] = M.lerp(L.x0, L.x1, u); rabbit.pos[2] = M.lerp(L.z0, L.z1, u);
        B.yOff = L.h * 4 * u * (1 - u);
        rabbit.yaw = L.yaw0 + L.spin * M.ease(M.sat((u - 0.05) / 0.84));
        c.leap = 0.16 + 0.68 * u;
        c.bTwist = twistAt(L, u);
        // the head leads the body round, with a quick shake at the very top
        c.bFlick = twistAt(L, Math.min(1, u + 0.07)) + (L.kind === 0 ? 0.45 * Math.sin(u * 46) * bump(u, 0.34, 0.44, 0.60, 0.70) : 0);
        c.bKick = bump(u, 0.14, 0.34, 0.66, 0.88);
        c.squash = u < 0.13 ? 0.9 : (u > 0.9 ? -0.4 : 0);
        c.tailUp = 1; c.lookW = 0; c.flat = 0; c.noseRate = 6;
        // ears: pinned back by the rush upwards, floating up and apart while it falls
        B.earBack = M.lerp(0.46, -0.04, M.smooth(0.36, 0.62, u)); B.earSpread = 0.55 * M.smooth(0.4, 0.7, u);
        c.earFlick = Math.max(c.earFlick, 0.7 * bump(u, 0.25, 0.4, 0.6, 0.8));
        if (!L.swish && u > 0.3) { L.swish = true; Snd.twirl(L.kind); }
      }
    } else if (B.sub === 'land') {
      var lastOne = bk.i >= bk.n || (bk.i >= 1 && !!pickFood()) || !!B.tunnelWant;
      var Tl = lastOne ? 0.30 : 0.15;
      u = B.subT / Tl;
      c.leap = lastOne ? 0.84 + 0.16 * M.ease(u) : 0.84 + 0.07 * M.sat(u);
      c.squash = lastOne ? -1 + M.sat(u * 1.6) : -1;
      c.tailUp = 0.6; B.earBack = 0.25;
      if (u >= 1) {
        if (lastOne) { endBinkyPose(); setSub('cheer'); Snd.yay(); c.earFlick = 1; B.happyT = 1.0; }
        else { bk.L = leapPlan(bk.i, bk.n); takeoff(); setSub('air'); }
      }
    } else {
      // landed: half up on its haunches, bright-eyed, looking straight at the child
      endBinkyPose();
      c.look = lookAtCamera(); c.lookW = 1; c.noseRate = 10;
      c.stand = B.subT > 0.12 && B.subT < 0.75 ? 0.42 : 0;
      B.earBack = 0.02;
      if (B.subT > (bk.why === 'bite' ? 0.3 : 1.05)) {
        if (bk.why === 'dig') { B.nestDue = true; B.nestAt = B.gameT + 1.0; }             // a new burrow wants bedding
        else if (bk.n > 1 && !B.seenFlop && !B.flopDue) { B.flopDue = true; B.flopAt = B.gameT + 1.5; }   // worn out and content
        B.lastShowT = B.gameT;
        setState('idle'); B.act = 'look'; B.actT = 0; B.actDur = 1.4; B.lookP = lookAtCamera();
      }
    }
  }

  // ---- bunny flop: a rabbit that feels completely safe suddenly throws itself over onto its side and lies there.
  function startFlop(from) {
    // show the white belly to the child: pick the flank, and swivel a little towards side-on while going over
    var camYaw = Math.atan2(env.camPos[0] - rabbit.pos[0], env.camPos[2] - rabbit.pos[2]);
    var dL = M.angDiff(rabbit.yaw, camYaw - Math.PI / 2), dR = M.angDiff(rabbit.yaw, camYaw + Math.PI / 2);
    // (a little head-towards-the-child looks best: aim 0.35 rad short of true side-on)
    if (Math.abs(dL) <= Math.abs(dR)) { B.flopSide = 1; B.flopYaw = rabbit.yaw + M.clamp(dL + 0.35, -1.1, 1.1); }
    else { B.flopSide = -1; B.flopYaw = rabbit.yaw + M.clamp(dR - 0.35, -1.1, 1.1); }
    B.flopFrom = from; B.flopIdle = 0; B.seenFlop = true; B.lastFlopT = B.gameT; B.flopDue = false;
    B.interest = null; B.twitchT = rnd(1.6, 2.6); B.flopThud = false;
    setState('flop', 'in');
    earsAlert(null);
  }
  function flopUpdate(dt) {
    var c = rabbit.ctl, sd = B.flopSide;
    c.stand = 0; c.groom = 0; c.down = 0; c.chew = 0; c.lean = [0, 0, 0]; c.jawOpen = 0; c.flat = 0;
    B.subT += dt; B.lastFlopT = B.gameT;
    B.bliss = Math.max(0, B.bliss - dt * 2.5);
    var food = pickFood();
    if (B.sub === 'in') {
      // a tiny lean the other way, then the whole rabbit tips over with a thump
      var go = B.subT > 0.20;
      c.flop = go ? sd : -sd * 0.09;
      c.look = lookAtCamera(); c.lookW = go ? 0 : 0.6; c.noseRate = 3;
      rabbit.yaw = M.damp(rabbit.yaw, B.flopYaw, go ? 7 : 2, dt);
      B.earBack = 0.35; c.lid = 0.15;
      if (go && !B.flopThud && B.subT > 0.36) {
        B.flopThud = true; Snd.flop();
        grassBits(rabbit.boneWorld('spine', [0, 6, 2]), 12, 0.7, 0, 0);
        c.earFlick = 1;
      }
      c.footTwitch = go && B.subT < 0.75 ? 1 : 0;      // the legs kick once as it lands
      if (B.subT > 1.0) { setSub('lie'); B.flopIdle = 0; }
    } else if (B.sub === 'lie') {
      c.flop = sd; c.lookW = 0; c.look = null;
      // out like a light: slow deep breaths, eyes shut, nose barely moving, now and then a dreaming foot
      c.lid = 0.92 * M.smooth(0.2, 1.4, B.subT); c.breath = 0.55; c.breathAmp = 2.8; c.noseRate = 1.3;
      B.earBack = 0.40; B.earSpread = 0.45;
      B.twitchT -= dt;
      c.footTwitch = (B.twitchT < 0.38 && B.twitchT > 0) ? 1 : 0;
      if (B.twitchT < -0.2) B.twitchT = rnd(2.2, 4.2);
      if (B.petting) { B.flopIdle = 0; if (Math.random() < dt * 8) Snd.purr(); }
      else B.flopIdle += dt;
      if (B.subT > 0.9 && Math.random() < dt * 0.28) Snd.sigh();
      var stay = B.flopFrom === 'pet' ? 3.4 : 4.4;
      var mustDig = !B.digDone && B.gameT > B.autoDigAt + 8;
      if (B.flopIdle > stay || (food && B.subT > 0.8 && !B.petting) || mustDig || B.tunnelWant || B.subT > 40) { setSub('up'); Snd.rustle(0.8); }
    } else {
      // roll back onto the feet, shake the grass out of the coat
      c.flop = 0; c.breath = 1; c.breathAmp = 1; c.footTwitch = 0;
      c.look = lookAtCamera(); c.lookW = M.sat(B.subT / 0.5); c.noseRate = 6;
      B.earBack = 0.1;
      var sh = B.subT > 0.42 && B.subT < 0.95;
      c.shake = sh ? 0.8 : 0; c.fluff = B.subT > 0.3 && B.subT < 1.0 ? 0.8 : 0; c.lid = sh ? 0.7 : 0;
      if (sh && !B.flopShook) { B.flopShook = true; Snd.shake(); }
      if (B.subT > 1.2) {
        c.shake = 0; c.fluff = 0; c.lid = 0; B.flopShook = false; B.petting = false; B.petTotal = 0; B.melt = 0;
        if (B.flopFrom === 'pet' && !food && !B.tunnelWant) wantBinky(2);
        setState('idle'); B.act = 'look'; B.actT = 0; B.actDur = 1.2; B.lookP = lookAtCamera();
      }
    }
  }

  // ---- the big one: dig a burrow, pile up a hill, vanish, pop up elsewhere ----
  function startDig() {
    B.digging = true; B.digProg = 0;
    setState('dig', 'go');
    B.interest = null;
    Snd.alert();
  }
  function soilSpray(n, from, power) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.28, rr = Math.sqrt(Math.random()) * scene.mound[2] * 0.5;
      var L = [MOUND[0] + Math.cos(a) * rr, 0, MOUND[1] + Math.sin(a) * rr];
      L[1] = scene.height(L[0], L[2]);
      var T = rnd(0.42, 0.62) * power;
      var p = [from[0] + rnd(-2, 2), from[1] + rnd(0, 2), from[2] + rnd(-3, 3)];
      var v = [(L[0] - p[0]) / T, (L[1] - p[1]) / T + 0.5 * 980 * T, (L[2] - p[2]) / T];
      var g = rnd(0.7, 1.15);
      kit.spawn(p, v, rnd(0.35, 1.0), [0.16 * g, 0.105 * g, 0.06 * g], 2.2, 0);
    }
  }
  function digUpdate(dt) {
    var c = rabbit.ctl;
    c.stand = 0; c.groom = 0; c.chew = 0; c.lean = [0, 0, 0]; c.flat = 0;
    B.subT += dt;
    var standP = [HOLE_A[0] - 13, HOLE_A[1]];
    var holeP = [HOLE_A[0], 0, HOLE_A[1]];
    switch (B.sub) {
      case 'go':
        c.look = holeP; c.lookW = 1; c.noseRate = 6; c.down = 0; earsAlert(holeP);
        if (moveToward(standP[0], standP[1], 2.5, true)) setSub('face');
        break;
      case 'face':
        if (faceYaw(Math.PI / 2, 0.16)) setSub('sniff');
        break;
      case 'sniff':
        c.down = 1; c.lookW = 0; c.noseRate = 9;
        if (Math.random() < dt * 6) Snd.sniff();
        if (B.subT > 1.0) { setSub('dig'); B.digT = 0; }
        break;
      case 'dig':
        B.digT += dt;
        var DUR = 8.6;
        var ph = B.digT / DUR;
        // two little breathers: head pops up, soil on the nose
        var rest = (ph > 0.33 && ph < 0.42) || (ph > 0.68 && ph < 0.76);
        if (!rest) {
          B.digProg = Math.min(1, B.digProg + dt / (DUR * 0.83));
          c.dig = 1; c.digRate = 9.5; c.down = 0.35; c.lookW = 0;
          var back = rabbit.boneWorld('pelvis', [0, 2, -9]);
          var n = Math.random() < dt * 85 ? 2 : (Math.random() < dt * 60 ? 1 : 0);
          if (n) soilSpray(n, back, 1);
          if (Math.random() < dt * 14) Snd.dig();
          B.dirt = Math.min(1, B.dirt + dt * 0.6);
        } else {
          c.dig = 0; c.digRate = 0; c.down = 0; c.look = lookAtCamera(); c.lookW = 1; c.noseRate = 9; c.earFlick = 0.6;
        }
        scene.holeA[3] = DIG_DEPTH * M.ease(B.digProg);
        // nose-first into the deepening hole
        rabbit.pos[0] = standP[0] + 7 * B.digProg; rabbit.pos[2] = standP[1];
        B.pitchT = 0.62 * M.ease(B.digProg) * (rest ? 0.45 : 1);
        B.sink = -5.5 * M.ease(B.digProg);
        if (ph >= 1) { setSub('dive'); Snd.whoosh(); }
        break;
      case 'dive':
        c.dig = 0.6; c.digRate = 10; c.down = 0.4; c.lookW = 0; c.tailUp = 1; c.kick = 0.4;
        var u = M.sat(B.subT / 1.25), ue = u * u;
        rabbit.pos[0] = standP[0] + 7 + 8 * ue;
        B.pitchT = 0.62 + 0.75 * ue;
        B.sink = -5.5 - 26 * ue;
        if (Math.random() < dt * 40) soilSpray(1, [HOLE_A[0] - 6, 2, HOLE_A[1]], 1);
        if (u >= 1) { rabbit.visible = false; c.kick = 0; setSub('under'); }
        break;
      case 'under':
        // the hill gets its last shovelfuls; somewhere else the lawn starts to move
        if (B.subT < 0.9 && Math.random() < dt * 30) soilSpray(1, [HOLE_A[0] - 2, 1, HOLE_A[1]], 1);
        if (B.subT > 1.0) {
          var k = M.sat((B.subT - 1.0) / 1.2);
          scene.holeB[3] = 5 * k;
          if (Math.random() < dt * 26) {
            kit.spawn([HOLE_B[0] + rnd(-5, 5), 1, HOLE_B[1] + rnd(-5, 5)], [rnd(-40, 40), rnd(60, 160), rnd(-40, 40)], rnd(0.3, 0.7), [0.16, 0.105, 0.06], 1.6, 0);
            Snd.soil(0.5);
          }
        }
        if (B.subT > 2.3) { beginEmerge(HOLE_B, true); }
        break;
      default: break;
    }
    if (B.sub === 'dig' || B.sub === 'dive' || B.sub === 'under') {
      // every clod that left the hole is on the hill
      var target = MOUND_H * M.sat(B.digProg * 0.9 + (B.sub === 'under' ? 0.1 * M.sat(B.subT / 0.9) : (B.sub === 'dive' ? 0.05 * M.sat(B.subT / 1.25) : 0)));
      scene.mound[3] = M.damp(scene.mound[3], target, 3, dt);
    }
  }

  // shared by the first dig and by later tunnel trips
  function beginEmerge(hole, first) {
    B.emHole = hole; B.emFirst = first;
    setState('emerge', 'ears');
    rabbit.visible = true;
    rabbit.pos[0] = hole[0]; rabbit.pos[2] = hole[1] - 1;
    rabbit.yaw = Math.atan2(env.camPos[0] - hole[0], env.camPos[2] - hole[1]) * 0.6;
    B.pitchT = 0; rabbit.pitch = 0;
    B.sink = -34;
    rabbit.w.stand = 1; rabbit.ctl.stand = 1; rabbit.w.dig = 0; rabbit.w.down = 0;
    B.dirt = 1;
    Snd.pop();
  }
  function emergeUpdate(dt) {
    var c = rabbit.ctl, hole = B.emHole, first = B.emFirst;
    var hsc = hole === HOLE_B ? scene.holeB : scene.holeA;
    var full = hole === HOLE_B ? HOLE_B_DEPTH : DIG_DEPTH;
    c.stand = 1; c.dig = 0; c.digRate = 0; c.down = 0; c.groom = 0; c.chew = 0; c.lean = [0, 0, 0]; c.kick = 0;
    B.subT += dt;
    var tEars = first ? 1.5 : 0.7, tHead = first ? 1.7 : 0.8;
    hsc[3] = M.damp(hsc[3], full, 3.5, dt);
    if (B.sub === 'ears') {
      // only the ears stand out of the ground, turning like two little radars
      B.sink = M.damp(B.sink, -27.5, 6, dt);
      c.look = null; c.noseRate = 6;
      B.earAim.L = Math.sin(B.subT * 5.2) * 1.3; B.earAim.R = Math.sin(B.subT * 4.1 + 2) * 1.3; B.earBack = 0;
      if (Math.random() < dt * 14) kit.spawn([hole[0] + rnd(-6, 6), 1, hole[1] + rnd(-6, 6)], [rnd(-50, 50), rnd(40, 150), rnd(-30, 60)], rnd(0.3, 0.7), [0.16, 0.105, 0.06], 1.5, 0);
      if (B.subT > tEars) { setSub('head'); Snd.pop2(); }
    } else if (B.sub === 'head') {
      // head and shoulders over the rim, leaning out towards the child
      B.sink = M.damp(B.sink, -19.5, 7, dt); B.pitchT = 0.34;
      c.look = [env.camPos[0] * 0.8, env.camPos[1] - 9, env.camPos[2]]; c.lookW = 1; c.noseRate = 9.5;
      earsAlert(null); B.earBack = 0;
      if (B.subT > 0.5 && B.subT < 0.75) rabbit.blink = 0.2;
      if (B.subT > tHead) { setSub('out'); }
    } else if (B.sub === 'out') {
      if (B.subT < 0.05) {
        // leap out sideways, towards the middle of the lawn (never into the lens)
        var d = M.norm([HOME[0] - 6 - hole[0], 0, HOME[2] - 4 - hole[1]]);
        var p = clampToField([hole[0] + d[0] * 23, 0, hole[1] + d[2] * 23]);
        startHop(p[0], p[2], { h: 12, T: 0.5, amt: 1 });
        B.sinkFrom = B.sink;
        Snd.whee();
      }
      c.stand = 0; B.pitchT = 0;
      B.sink = M.damp(B.sink, 0, 14, dt);
      if (!B.hop && B.subT > 0.2) { B.sink = 0; setSub('shake'); Snd.shake(); }
    } else if (B.sub === 'shake') {
      c.stand = 0; c.shake = B.subT < 0.75 ? 1 : 0; c.fluff = B.subT < 0.9 ? 1 : 0; c.lid = B.subT < 0.75 ? 0.8 : 0;
      if (B.subT < 0.75 && Math.random() < dt * 60) {
        var hp = rabbit.boneWorld('spine', [rnd(-5, 5), rnd(8, 12), rnd(-6, 10)]);
        kit.spawn(hp, [rnd(-120, 120), rnd(20, 160), rnd(-120, 120)], rnd(0.15, 0.4), [0.16, 0.105, 0.06], 1.2, 0);
      }
      B.dirt = Math.max(0, B.dirt - dt * 1.5);
      if (B.subT > 1.05) {
        c.shake = 0; c.fluff = 0; c.lid = 0;
        if (first) { B.digDone = true; B.digging = false; wantBinky(3); B.afterDig = true; B.lastTunnelT = B.gameT; Snd.fanfare(); }
        setState('idle'); B.act = 'look'; B.actT = 0; B.actDur = 1.2; B.lookP = lookAtCamera();
      }
    }
  }

  // ---- nest material: a rabbit furnishing its burrow tears off grass until its mouth is stuffed full
  // (blades sticking out on both sides like a huge moustache) and carries the lot down the hole.
  function startNest() {
    B.carry = 0; B.nestPicks = 0; B.nestTrips++; B.lastTunnelT = B.gameT; B.interest = null; B.nestDue = false;
    setState('nest', 'pick');
    earsAlert(null);
  }
  function dropCarry() {
    if (B.carry <= 0.01) { B.carry = 0; return; }
    if (rabbit.visible) grassBits(rabbit.mouthWorld(), Math.round(10 * B.carry), 0.35, 0, 0);
    B.carry = 0;
  }
  function nestUpdate(dt) {
    var c = rabbit.ctl;
    c.stand = 0; c.groom = 0; c.chew = 0; c.lean = [0, 0, 0];
    B.subT += dt; B.earBack = 0.08;
    var f = pickFood();
    if (f) { dropCarry(); B.food = f; setState('eat', 'approach'); return; }
    if (B.sub === 'pick') {
      // nose down into the lawn ... a tug ... and up comes another tuft
      var T = 0.82, k = Math.floor(B.subT / T), ph = B.subT / T - k;
      c.down = ph < 0.62 ? 1 : 0.45; c.lookW = 0; c.noseRate = 8;
      if (ph < 0.5 && Math.random() < dt * 6) Snd.sniff();
      if (ph >= 0.62 && B.nestPicks <= k && B.nestPicks < 3) {
        B.nestPicks = k + 1;
        B.carry = Math.min(1, B.nestPicks / 3);
        Snd.rip(); grassBits(rabbit.mouthWorld(), 5, 0.4, 0, 0);
        c.earFlick = 0.6;
      }
      if (B.subT >= 3 * T - 0.03) { B.carry = 1; setSub('show'); }
    } else if (B.sub === 'show') {
      // head up, cheeks bulging, a look at the child: "see how much I've got"
      c.down = 0; c.look = lookAtCamera(); c.lookW = 1; c.noseRate = 9;
      var camYaw = Math.atan2(env.camPos[0] * 0.5 - rabbit.pos[0], env.camPos[2] - rabbit.pos[2]);
      if (B.subT < 0.5 && Math.abs(M.angDiff(rabbit.yaw, camYaw)) > 0.9) faceYaw(camYaw, 0.6);
      if (B.subT > 1.25 && !B.hop) startTunnel(HOLE_B);
    }
  }

  // later trips through the burrow
  function startTunnel(from) {
    if (!B.digDone || B.state === 'tunnel' || B.state === 'emerge' || B.state === 'dig') return;
    // in mid-leap or flat on its side: it lands / gets up first, then goes
    if (B.state === 'binky' || B.state === 'flop') { B.tunnelWant = from; B.tunnelWantT = B.gameT; return; }
    B.tunnelWant = null; rabbit.ctl.down = 0;
    B.tunnelFrom = from; B.tunnelTo = (from === HOLE_A) ? HOLE_B : HOLE_A; B.lastTunnelT = B.gameT;
    setState('tunnel', 'go');
  }
  function tunnelUpdate(dt) {
    var c = rabbit.ctl, h = B.tunnelFrom;
    c.stand = 0; c.groom = 0; c.chew = 0; c.lean = [0, 0, 0];
    B.subT += dt;
    var side = h === HOLE_A ? -1 : 1;
    var sp = [h[0] + side * 13, h[1]];
    if (B.sub === 'go') {
      c.look = [h[0], 0, h[1]]; c.noseRate = 6; earsAlert([h[0], 0, h[1]]);
      if (moveToward(sp[0], sp[1], 2.5, true)) setSub('face');
    } else if (B.sub === 'face') {
      if (faceYaw(side < 0 ? Math.PI / 2 : -Math.PI / 2, 0.25)) { setSub('dive'); Snd.whoosh(); }
    } else if (B.sub === 'dive') {
      c.dig = 0.6; c.digRate = 10; c.down = 0.5; c.lookW = 0; c.tailUp = 1; c.kick = 0.4;
      var u = M.sat(B.subT / 0.95), ue = u * u;
      rabbit.pos[0] = sp[0] - side * 13 * ue;
      B.pitchT = 1.35 * ue; B.sink = -30 * ue;
      if (Math.random() < dt * 25) kit.spawn([h[0] + rnd(-5, 5), 1, h[1] + rnd(-5, 5)], [side * rnd(20, 120), rnd(60, 190), rnd(-60, 60)], rnd(0.3, 0.7), [0.16, 0.105, 0.06], 1.5, 0);
      if (u >= 1) { rabbit.visible = false; c.kick = 0; c.dig = 0; B.carry = 0; setSub('under'); }   // the bedding stays below
    } else if (B.sub === 'under') {
      if (B.subT > 0.8) beginEmerge(B.tunnelTo, false);
    }
  }

  // ------------------------------------------------------------------ input
  var pointer = { down: false, id: null, x: 0, y: 0, sx: 0, sy: 0, t0: 0, mode: null, food: null, moved: 0, lastHit: null, world: null };
  var strokes = [{ p: [0, -999, 0], d: [0, 0, 0], s: 0 }, { p: [0, -999, 0], d: [0, 0, 0], s: 0 }, { p: [0, -999, 0], d: [0, 0, 0], s: 0 }];
  var press = { p: [0, 0], s: 0 };

  function pickSlot(px, py) {
    var best = null, bd = 1e9, lim = Math.max(52, H * 0.085);
    slots.forEach(function (s) {
      if (s.grow < 0.6) return;
      var pts = [slotHandle(s), M.add(slotOrigin(s), M.mul(s.dir, s.type === 'leaf' ? 8 : 11))];
      pts.forEach(function (w) {
        var sp = project(w);
        if (!sp) return;
        var d = Math.hypot(sp[0] - px, sp[1] - py);
        if (d < bd) { bd = d; best = s; }
      });
    });
    // anywhere on the basket counts
    var bc = project([BASKET[0], 8, BASKET[2]]);
    if (bc && Math.hypot(bc[0] - px, bc[1] - py) < lim * 1.5 && bd > lim) bd = lim - 1;
    return bd < lim ? best : null;
  }
  function pickGroundFood(px, py) {
    var best = null, bd = Math.max(46, H * 0.07);
    foods.forEach(function (f) {
      if (f.state !== 'ground') return;
      var sp = project(foodCenter(f));
      if (!sp) return;
      var d = Math.hypot(sp[0] - px, sp[1] - py);
      if (d < bd) { bd = d; best = f; }
    });
    return best;
  }

  function onDown(px, py, id) {
    if (pointer.down) return;
    Snd.unlock();
    pointer.down = true; pointer.id = id; pointer.x = pointer.sx = px; pointer.y = pointer.sy = py;
    pointer.t0 = B.gameT; pointer.moved = 0; pointer.mode = null; pointer.food = null; pointer.lastHit = null;
    B.lastTouchT = B.gameT;
    var d = screenRay(px, py);
    // 1) a food lying on the lawn, 2) the basket, 3) the rabbit, 4) the lawn
    var gf = pickGroundFood(px, py);
    var slot = gf ? null : pickSlot(px, py);
    var hit = rayRabbit(d);
    if (gf) {
      gf.state = 'held'; pointer.mode = 'food'; pointer.food = gf; gf.slotFrom = null;
    } else if (slot) {
      var f = newFood(slot.type, slotOrigin(slot), slot.dir);
      f.slotFrom = slot; f.scale = 1;
      slot.grow = 0; slot.regrowIn = 1.1;
      pointer.mode = 'food'; pointer.food = f;
      Snd.pluck();
      B.hintDone = true;
    } else if (hit && B.state !== 'dig' && B.state !== 'tunnel' && B.state !== 'emerge' && B.state !== 'binky') {
      pointer.mode = 'pet'; pointer.lastHit = hit.p;
      if (B.state === 'flop') { /* stays on its side, enjoying it */ }
      else if (B.state !== 'eat' || !B.food || B.food.state !== 'mouth') { if (B.state !== 'pet') B.melt = 0; setState('pet'); }
      B.petting = true; B.petIdle = 0; B.petTotal = B.petTotal || 0;
    } else {
      pointer.mode = 'ground';
      var g = rayGround(d);
      pointer.world = g;
      if (g) { press.p = [g[0], g[2]]; press.s = 1; Snd.rustle(0.5); }
    }
  }
  function onMove(px, py, id) {
    if (!pointer.down || pointer.id !== id) return;
    var dxp = px - pointer.x, dyp = py - pointer.y;
    pointer.moved += Math.hypot(dxp, dyp);
    pointer.x = px; pointer.y = py;
    B.lastTouchT = B.gameT;
    var d = screenRay(px, py);
    if (pointer.mode === 'pet') {
      var hit = rayRabbit(d);
      if (hit) {
        if (pointer.lastHit) {
          var sv = M.sub(hit.p, pointer.lastHit), sl = M.len(sv);
          if (sl > 0.25) {
            // newest stroke in slot 0; older ones fade behind it
            strokes[2] = strokes[1]; strokes[1] = strokes[0];
            strokes[0] = { p: hit.p, d: M.mul(sv, 1 / sl), s: Math.min(1, 0.5 + sl * 0.2) };
            if (B.state === 'pet' || B.state === 'eat' || B.state === 'flop') {
              if (B.bliss >= 0.97) B.melt += sl * 0.012;
              B.bliss = Math.min(1, B.bliss + sl * 0.012);
              B.petTotal += sl * 0.02;
            }
            Snd.stroke(Math.min(1, sl * 0.25));
            pointer.lastHit = hit.p;
          }
        } else pointer.lastHit = hit.p;
      }
    } else if (pointer.mode === 'ground') {
      var g = rayGround(d);
      if (g) { press.p = [g[0], g[2]]; press.s = 1; pointer.world = g; if (Math.random() < 0.15) Snd.rustle(0.3); }
    }
  }
  function onUp(px, py, id) {
    Snd.unlock();   // on touch screens only the lift of the finger may start audio
    if (!pointer.down || (id !== undefined && pointer.id !== id)) return;
    pointer.down = false;
    var quick = (B.gameT - pointer.t0) < 0.32 && pointer.moved < Math.max(14, H * 0.02);
    if (pointer.mode === 'food' && pointer.food) {
      var f = pointer.food;
      if (f.state === 'held') {
        if (quick) {
          // a tap: toss it onto the lawn in front of the rabbit
          var fw = M.norm([env.camPos[0] * 0.4 - rabbit.pos[0] + rnd(-14, 14), 0, env.camPos[2] - rabbit.pos[2]]);
          var tgt = clampToField([M.clamp(rabbit.pos[0] + fw[0] * 23, 0, 38), 0, M.clamp(rabbit.pos[2] + fw[2] * 23, 12, 40)]);
          if (!rabbit.visible || B.state === 'dig' || B.state === 'tunnel' || B.state === 'emerge') tgt = [HOME[0] + rnd(-8, 8), 0, HOME[2] + 6];
          var c0 = foodCenter(f), T = 0.62;
          f.state = 'toss'; f.vel = [(tgt[0] - c0[0]) / T, (2 - c0[1]) / T + 0.5 * 980 * T, (tgt[2] - c0[2]) / T];
          f.spin = rnd(-4, 4);
        } else {
          // let go: it tumbles onto the lawn, a little way in from the very front edge
          var cF = foodCenter(f), zT = Math.min(cF[2], 45), hF = Math.max(0, cF[1] - 2), vy = 45;
          var tF = (vy + Math.sqrt(vy * vy + 2 * 980 * hF)) / 980;
          f.state = 'fall'; f.vel = [0, vy, (zT - cF[2]) / Math.max(tF, 0.12)];
        }
      }
    } else if (pointer.mode === 'pet') {
      B.petting = false; B.petIdle = 0;
      if (quick) {
        // boop
        rabbit.blink = 0.2; rabbit.ctl.earFlick = 1; B.happyT = Math.max(B.happyT, 0.7);
        rabbit.nosePause = 0; Snd.boop();
      }
    } else if (pointer.mode === 'ground' && quick && pointer.world) {
      var w = pointer.world;
      var dA = Math.hypot(w[0] - HOLE_A[0], w[2] - HOLE_A[1]), dB = Math.hypot(w[0] - HOLE_B[0], w[2] - HOLE_B[1]);
      if (!B.digDone && !B.digging && dA < 26 && (B.state === 'idle' || B.state === 'investigate' || B.state === 'pet')) { startDig(); }
      else if (B.digDone && dA < 20) startTunnel(HOLE_A);
      else if (B.digDone && dB < 18) startTunnel(HOLE_B);
      else if (B.state === 'idle' || B.state === 'investigate') {
        B.interest = clampToField([w[0], 0, w[2]]); B.interestT = 0;
        if (B.state === 'investigate') setSub('');
        Snd.tap();
      }
    }
    pointer.mode = null; pointer.food = null;
  }

  function evPos(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  if (window.PointerEvent) {
    canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); var p = evPos(e); onDown(p[0], p[1], e.pointerId); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } });
    canvas.addEventListener('pointermove', function (e) { e.preventDefault(); var p = evPos(e); onMove(p[0], p[1], e.pointerId); });
    canvas.addEventListener('pointerup', function (e) { e.preventDefault(); var p = evPos(e); onUp(p[0], p[1], e.pointerId); });
    canvas.addEventListener('pointercancel', function (e) { onUp(pointer.x, pointer.y, e.pointerId); });
  } else {
    canvas.addEventListener('touchstart', function (e) { e.preventDefault(); var t = e.changedTouches[0], r = canvas.getBoundingClientRect(); onDown(t.clientX - r.left, t.clientY - r.top, t.identifier); }, { passive: false });
    canvas.addEventListener('touchmove', function (e) { e.preventDefault(); for (var i = 0; i < e.changedTouches.length; i++) { var t = e.changedTouches[i], r = canvas.getBoundingClientRect(); onMove(t.clientX - r.left, t.clientY - r.top, t.identifier); } }, { passive: false });
    canvas.addEventListener('touchend', function (e) { e.preventDefault(); for (var i = 0; i < e.changedTouches.length; i++) onUp(0, 0, e.changedTouches[i].identifier); }, { passive: false });
    canvas.addEventListener('mousedown', function (e) { var p = evPos(e); onDown(p[0], p[1], 'm'); });
    window.addEventListener('mousemove', function (e) { var p = evPos(e); onMove(p[0], p[1], 'm'); });
    window.addEventListener('mouseup', function (e) { var p = evPos(e); onUp(p[0], p[1], 'm'); });
  }
  ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }, { passive: false }); });
  document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });

  // ------------------------------------------------------------------ foods update
  function updateFoods(dt) {
    var i;
    slots.forEach(function (s) {
      if (s.grow < 1) {
        if (s.regrowIn > 0) s.regrowIn -= dt;
        else s.grow = Math.min(1, s.grow + dt * 1.6);
      }
      s.wig = Math.max(0, s.wig - dt);
    });
    for (i = 0; i < foods.length; i++) {
      var f = foods[i];
      f.t += dt;
      // nobody is holding it any more (the rabbit ran off, the finger left): it drops onto the lawn
      if ((f.state === 'mouth' && (B.food !== f || B.state !== 'eat')) || (f.state === 'held' && pointer.food !== f)) {
        f.state = 'fall'; f.vel = [0, 0, 0]; f.wait = 0;
      }
      if (f.state === 'held') {
        var fp = holdPoint(screenRay(pointer.x, pointer.y));
        var hpos = rabbit.visible ? headPos() : [HOME[0], 12, HOME[2]];
        var want = M.sub(fp, hpos);
        want[1] *= 0.25; want[1] += 1.5;
        if (M.len(want) < 6) want = M.mul(fwdOf(rabbit.yaw), -1);
        want = M.norm(want);
        var k = 1 - Math.exp(-dt * 9);
        f.dir = M.norm(M.mix(f.dir, want, k));
        var hz = Math.max(HOLD_Z[f.type], f.eaten * f.len + 2.5);
        var o = M.sub(fp, M.mul(f.dir, hz));
        // never let the bitten end dip into the lawn
        var bp = M.add(o, M.mul(f.dir, f.eaten * f.len));
        var gy = scene.height(bp[0], bp[2]) + 1.6;
        if (bp[1] < gy) o[1] += gy - bp[1];
        f.origin = M.mix(f.origin, o, 1 - Math.exp(-dt * 22));
        f.bend = [0, 0];
      } else if (f.state === 'fall' || f.state === 'toss') {
        f.vel[1] -= 980 * dt;
        f.origin = M.add(f.origin, M.mul(f.vel, dt));
        // tumble toward lying flat
        var flat = M.norm([f.dir[0], 0, f.dir[2] + 1e-4]);
        f.dir = M.norm(M.mix(f.dir, flat, 1 - Math.exp(-dt * 6)));
        var c = foodCenter(f), g = scene.height(c[0], c[2]) + 1.3;
        if (c[1] < g && f.vel[1] < 0) {
          f.origin[1] += g - c[1];
          f.dir = flat; f.state = 'ground'; f.vel = [0, 0, 0];
          Snd.rustle(0.7);
        }
      } else if (f.state === 'ground') {
        var c2 = foodCenter(f), g2 = scene.height(c2[0], c2[2]) + 1.3;
        f.origin[1] += (g2 - c2[1]) * Math.min(1, dt * 10);
      } else if (f.state === 'mouth') {
        var m = rabbit.mouthWorld();
        var hf = rabbit.boneDir('head', [0, 0, 1]), hl = rabbit.boneDir('head', [1, 0, 0]);
        var toCam = M.sub(env.camPos, m);
        var sd = M.dot(hl, toCam) > 0 ? 1 : -1;
        var jig = Math.sin(rabbit.chewPh) * 0.06 * rabbit.chew;
        var dir;
        var gr = f.type === 'carrot' ? M.smooth(0.42, 0.62, f.eaten) : 0;
        if (f.type === 'carrot') dir = M.norm([hf[0] + hl[0] * (0.25 * sd + jig), hf[1] - 0.32 - 0.75 * gr + jig * 0.5, hf[2] + hl[2] * (0.25 * sd + jig)]);
        else dir = M.norm([hf[0] * 0.75 + hl[0] * (0.62 * sd + jig), hf[1] * 0.75 - 0.12 + jig, hf[2] * 0.75 + hl[2] * (0.62 * sd + jig)]);
        f.dir = M.norm(M.mix(f.dir, dir, 1 - Math.exp(-dt * 14)));
        f.origin = M.sub(M.add(m, M.mul(hf, 0.25)), M.mul(f.dir, f.eaten * f.len));
        var droop = f.type === 'carrot' ? 0.02 : 0.20 * (1 - f.eaten);
        f.bend = [Math.sin(rabbit.chewPh * 0.5) * 0.05 * rabbit.chew, -droop + Math.cos(rabbit.chewPh) * 0.03 * rabbit.chew];
      }
    }
    foods = foods.filter(function (f) { return f.state !== 'gone'; });
    // too many leftovers on the lawn: the oldest quietly goes
    var ground = foods.filter(function (f) { return f.state === 'ground'; });
    if (ground.length > 4) ground[0].state = 'gone';
  }

  // ------------------------------------------------------------------ frame logic
  var time = 0;
  function step(dt) {
    time += dt; B.gameT += dt; B.t += dt;
    if (B.pause > 0) B.pause -= dt;
    var c = rabbit.ctl;
    c.dig = 0; c.digRate = 0; c.lid = 0; c.jawOpen = 0; c.earFlick = Math.max(0, c.earFlick - dt * 2.2);
    if (B.state !== 'flop') { c.flop = 0; c.breath = 1; c.breathAmp = 1; c.footTwitch = 0; }
    if (B.state !== 'binky' && c.leap >= 0) endBinkyPose();
    cam.kAt = 0; cam.kFov = 0; B.earSpread = 0;
    switch (B.state) {
      case 'idle': idleUpdate(dt); break;
      case 'investigate': investigateUpdate(dt); break;
      case 'eat': eatUpdate(dt); break;
      case 'pet': petUpdate(dt); break;
      case 'binky': binkyUpdate(dt); break;
      case 'flop': flopUpdate(dt); break;
      case 'nest': nestUpdate(dt); break;
      case 'dig': digUpdate(dt); break;
      case 'emerge': emergeUpdate(dt); break;
      case 'tunnel': tunnelUpdate(dt); break;
      default: break;
    }
    // auto-dig must not wait forever behind a long meal or cuddle
    if (!B.digDone && !B.digging && B.gameT > B.autoDigAt + 8 && (B.state === 'eat' || B.state === 'pet' || B.state === 'investigate' || B.state === 'idle') && !B.hop) {
      if (B.food && B.food.state === 'mouth') B.food.state = 'gone';
      B.bliss = 0; B.petting = false; startDig();
    }
    if (B.swallowT > 0) { B.swallowT -= dt; if (B.state === 'idle') c.chew = 1; }
    if (B.carry > 0.01) {
      if (B.state !== 'nest' && B.state !== 'tunnel') dropCarry();     // stroked, startled, fed: it lets the grass fall
      else c.jawOpen = Math.max(c.jawOpen, 0.3);
    }
    // bliss drives the pancake, the ears and the eyelids
    if (B.state === 'flop' || B.state === 'binky') { /* these two own the pose */ }
    else if (B.state === 'pet' || B.bliss > 0.01) {
      if (B.state !== 'pet') B.bliss = Math.max(0, B.bliss - dt * 0.5);
      c.flat = M.smooth(0.25, 0.95, B.bliss);
      c.lid = Math.max(c.lid, 0.85 * M.smooth(0.3, 1.0, B.bliss));
      if (B.bliss > 0.45 && Math.random() < dt * 9 * B.bliss) Snd.purr();
    } else if (B.state !== 'binky') c.flat = 0;
    // happy wiggle after a treat
    if (B.happyT > 0) { B.happyT -= dt; c.noseRate = 9; c.tailUp = Math.sin(B.gameT * 30) > 0 ? 0.6 : 0.1; }
    else if (!B.hop && B.state !== 'dig' && B.state !== 'tunnel' && B.state !== 'binky') c.tailUp = 0;

    updateHop(dt);
    c.dirt = B.dirt;
    if (B.state !== 'emerge' && B.state !== 'dig' && B.dirt > 0) B.dirt = Math.max(0, B.dirt - dt * 0.05);

    // ears
    c.earL.sw = B.earAim.L; c.earR.sw = B.earAim.R;
    var back = B.earBack + (B.hop ? 0.25 : 0);
    c.earL.back = back; c.earR.back = back;
    var spread = Math.max(0.25 * B.bliss, B.earSpread || 0);
    c.earL.spread = spread; c.earR.spread = spread;

    // root height / pitch
    if (B.state !== 'dig' && B.state !== 'tunnel' && B.state !== 'emerge') { B.pitchT = 0; B.sink = M.damp(B.sink, 0, 10, dt); }
    rabbit.pitch = M.damp(rabbit.pitch, B.pitchT || 0, 9, dt);
    rabbit.pos[1] = scene.walkHeight(rabbit.pos[0], rabbit.pos[2]) + B.yOff + B.sink;

    // strokes fade; the coat springs back
    for (var i = 0; i < 3; i++) {
      var s = strokes[i];
      s.s = Math.max(0, s.s - dt * (pointer.mode === 'pet' && i === 0 ? 0.6 : 1.7));
      rabbit.touchP[i * 4] = s.p[0]; rabbit.touchP[i * 4 + 1] = s.p[1]; rabbit.touchP[i * 4 + 2] = s.p[2]; rabbit.touchP[i * 4 + 3] = 3.4;
      rabbit.touchD[i * 4] = s.d[0]; rabbit.touchD[i * 4 + 1] = s.d[1]; rabbit.touchD[i * 4 + 2] = s.d[2]; rabbit.touchD[i * 4 + 3] = s.s;
    }
    press.s = Math.max(0, press.s - dt * (pointer.mode === 'ground' ? 0 : 1.6));

    updateFoods(dt);
    rabbit.update(dt, time);
    kit.updateParticles(dt, function (x, z) { return scene.height(x, z); }, function (q) { if (q.kind === 0 && Math.random() < 0.3) Snd.soil(0.3); });

    // wind breathes
    env.wind[2] = 0.09 + 0.05 * Math.sin(time * 0.31) + 0.03 * Math.sin(time * 0.83 + 1);

    // --- camera direction ---
    var focus = [0, 9, 10], fov = 38;
    var rp = rabbit.pos;
    if (B.state === 'dig') {
      if (B.sub === 'go') { focus = [M.lerp(0, HOLE_A[0] - 10, 0.5), 9, M.lerp(10, HOLE_A[1], 0.5)]; fov = 38; }
      else { focus = [(HOLE_A[0] + MOUND[0]) * 0.5 + 2, 9 + scene.mound[3] * 0.22, HOLE_A[1]]; fov = 31; }
      if (B.sub === 'under' && B.subT > 1.0) { focus = [HOLE_B[0] * 0.8, 7, HOLE_B[1] - 20]; fov = 36; }
    } else if (B.state === 'emerge') {
      focus = [B.emHole[0] * 0.85, 9, B.emHole[1] - 8]; fov = B.emHole === HOLE_B ? 30 : 30;
      if (B.sub === 'out') { focus = [rp[0] * 0.8, 10, rp[2] - 12]; fov = 40; }
      if (B.sub === 'shake') { focus = [rp[0] * 0.8, 9, rp[2] - 10]; fov = 34; }
    } else if (B.state === 'tunnel') {
      var th = B.sub === 'under' ? B.tunnelTo : B.tunnelFrom;
      focus = [th[0] * 0.8, 8, th[1] - 10]; fov = 36;
      if (B.carry > 0.01 && B.sub === 'go') { focus = [M.lerp(rp[0], th[0], 0.5) * 0.8, 8, M.lerp(rp[2], th[1], 0.5) - 10]; cam.kAt = 5; cam.kFov = 4.5; }
    } else if (B.state === 'eat' && B.food && (B.food.state === 'mouth' || B.sub === 'handchew')) {
      var hp = headPos();
      focus = [hp[0] * 0.85, hp[1] - 2.5, hp[2] - 12]; fov = 25;
    } else if (B.state === 'pet') {
      focus = [rp[0] * 0.8, 7, rp[2] - 12]; fov = M.lerp(34, 26, B.bliss);
    } else if (B.state === 'binky') {
      // pull back so the lawn, the shadow and the top of the leap are all in the picture
      var dC = M.dist(cam.eye, [rp[0], 12, rp[2]]);
      // (the camera hardly follows the leap itself: the rabbit rises against a picture that stays put, lawn at the bottom)
      focus = [rp[0] * 0.86, 5 + B.bk.hMax * 0.44 + B.yOff * 0.22, rp[2] - 6];
      fov = M.clamp(2 * Math.atan((B.bk.hMax + 30) * 0.5 / dC) * 180 / Math.PI, 38, 52);
      // ... but never so little that the paws and ears leave the top of the screen
      var dHr = Math.hypot(rp[0] - cam.eye[0], rp[2] - cam.eye[2]), dHf = Math.hypot(focus[0] - cam.eye[0], focus[2] - cam.eye[2]);
      var aTop = Math.atan2(B.yOff + 30 - cam.eye[1], dHr) - fov * 0.5 * Math.PI / 180 + 0.04;
      focus[1] = Math.max(focus[1], cam.eye[1] + dHf * Math.tan(aTop));
      cam.kAt = 5.5; cam.kFov = 5;
    } else if (B.state === 'nest') {
      var hpn = headPos();
      focus = [hpn[0] * 0.85, hpn[1] - 3, hpn[2] - 12]; fov = B.sub === 'show' ? 25 : 28;
      cam.kAt = 3; cam.kFov = 2.6;
    } else if (B.state === 'flop') {
      var sp2 = rabbit.boneWorld('spine', [0, 6, 2]);
      focus = [sp2[0] * 0.85, 6, sp2[2] - 10]; fov = B.sub === 'lie' ? 27 : 31;
      cam.kAt = 3.2; cam.kFov = 2.6;
    } else {
      focus = [(rp[0] - HOME[0]) * 0.3, 9, 10 + (rp[2] - HOME[2]) * 0.3];
      // after the dig, keep the hill in the picture when the rabbit is over there
      if (B.digDone && rp[2] < -5) { focus = [rp[0] * 0.5, 11, rp[2] * 0.5]; fov = 38; }
    }
    if (B.state !== 'binky') focus[1] += B.yOff * 0.4;     // follow a hop a little
    cam.tAt = focus; cam.tFov = fov;
    updateCamera(dt);

    // lawn pressed under things
    var pz = scene.press, bw = rabbit.boneWorld('pelvis', [0, 3, -2]), cw = rabbit.boneWorld('chest', [0, 3, 7]);
    var on = rabbit.visible && B.yOff < 3 ? 1 : 0;
    pz[0] = bw[0]; pz[1] = bw[2]; pz[2] = 9; pz[3] = on;
    pz[4] = cw[0]; pz[5] = cw[2]; pz[6] = 6.5; pz[7] = 0.9 * on;
    pz[8] = press.p[0]; pz[9] = press.p[1]; pz[10] = 7; pz[11] = press.s;
    pz[12] = BASKET[0]; pz[13] = BASKET[2]; pz[14] = 10.5; pz[15] = 1;
    var gi = 0;
    for (var k = 4; k < 8; k++) { pz[k * 4 + 3] = 0; }
    foods.forEach(function (f) {
      if (f.state === 'ground' && gi < 4) {
        var c0 = foodCenter(f);
        pz[(4 + gi) * 4] = c0[0]; pz[(4 + gi) * 4 + 1] = c0[2]; pz[(4 + gi) * 4 + 2] = 4.5; pz[(4 + gi) * 4 + 3] = 0.8; gi++;
      }
    });
    // extra shadow casters: basket, hill, the food in hand
    rabbit.setExtraOccluder(0, BASKET[0], 5, BASKET[2], 8.6);
    rabbit.setExtraOccluder(1, BASKET[0], 12, BASKET[2], 6.5);
    var mh = scene.mound[3];
    rabbit.setExtraOccluder(2, MOUND[0], mh * 0.28 - 4, MOUND[1], mh > 1 ? mh * 0.62 : 0.01);
    var hf = null;
    foods.forEach(function (f) { if (f.state === 'held' || f.state === 'ground') hf = f; });
    if (hf) { var fc = foodCenter(hf); rabbit.setExtraOccluder(3, fc[0], fc[1], fc[2], 1.6); }
    env.occ = rabbit.occ;
    env.time = time;
  }

  // ------------------------------------------------------------------ rendering
  function render() {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.3, 0.5, 0.2, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    // level of detail: fewer, thicker hairs when the rabbit is far away
    var dist = M.dist(env.camPos, rabbit.pos);
    var lod = M.clamp(Math.pow(95 / dist, 1.1) * (40 / cam.fov), 0.3, 1) * quality.fur;
    rabbit.furFrac = lod; rabbit.widthMul = Math.min(3, 1 / Math.max(lod, 0.34));
    scene.grassFrac = quality.grass;
    scene.drawBackground(env);
    scene.drawGround(env);
    scene.drawGrass(env);
    // props
    kit.begin(env);
    kit.drawBasket([BASKET[0], scene.height(BASKET[0], BASKET[2]) - 0.4, BASKET[2]], 0.5);
    slots.forEach(function (s) {
      if (s.grow <= 0.02) return;
      var o = slotOrigin(s);
      var wob = s.wig > 0 ? Math.sin(s.wig * 26) * 0.12 * s.wig : 0;
      var d = M.norm([s.dir[0] + wob, s.dir[1], s.dir[2] + wob * 0.5]);
      kit.drawFood(s.type, o, qFromZ(d, s.id), 0, null, 0.55 + 0.45 * M.easeOut(s.grow));
    });
    foods.forEach(function (f) {
      if (f.state === 'gone') return;
      kit.drawFood(f.type, f.origin, qFromZ(f.dir, f.roll), f.eaten, f.bend, f.scale);
    });
    if (B.carry > 0.01 && rabbit.visible) {
      var hx = M.norm(rabbit.boneDir('head', [1, 0, 0])), hy = M.norm(rabbit.boneDir('head', [0, 1, 0])), hz = M.norm(rabbit.boneDir('head', [0, 0, 1]));
      var mp = M.add(rabbit.mouthWorld(), M.add(M.mul(hz, 0.45), M.mul(hy, -0.1)));
      kit.drawSheaf(mp, quatFromBasis(hx, hy, hz), B.carry);
    }
    kit.end();
    rabbit.draw(env);
    kit.drawParticles(env);
    rabbit.drawWhiskers(env);
    drawUI();
  }

  // ---- wordless hint: a small hand carries a carrot from the basket to the rabbit ----
  function drawHand(x, y, s, a) {
    var c = uctx;
    c.save();
    c.translate(x, y); c.scale(s, s); c.rotate(-0.35);
    c.globalAlpha = a;
    c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = 10; c.shadowOffsetY = 4;
    c.fillStyle = '#fff6ea'; c.strokeStyle = 'rgba(90,60,40,0.9)'; c.lineWidth = 3; c.lineJoin = 'round';
    c.beginPath();
    // index finger
    c.moveTo(-9, 6); c.lineTo(-9, -34); c.quadraticCurveTo(0, -46, 9, -34); c.lineTo(9, -8);
    // knuckles
    c.quadraticCurveTo(18, -16, 22, -6); c.quadraticCurveTo(31, -12, 34, 0); c.quadraticCurveTo(43, -3, 44, 10);
    c.lineTo(42, 34); c.quadraticCurveTo(38, 58, 12, 58); c.quadraticCurveTo(-10, 58, -22, 36);
    // thumb
    c.lineTo(-34, 16); c.quadraticCurveTo(-36, 4, -24, 6); c.lineTo(-9, 20);
    c.closePath();
    c.fill(); c.shadowColor = 'transparent'; c.stroke();
    c.restore();
  }
  function drawUI() {
    uctx.clearRect(0, 0, ui.width, ui.height);
    if (B.hintDone || debugCam || qs.nohint) return;
    var quiet = B.state === 'idle' && !pointer.down && rabbit.visible;
    if (!quiet || B.gameT < 3.5) { B.hintT = 0; return; }
    B.hintT += 1 / 60;
    var cyc = (B.hintT % 4.6) / 4.6;
    var s0 = slots[1];
    var a = project(slotHandle(s0)), b = project(rabbit.mouthWorld());
    if (!a || !b) return;
    if (cyc < 0.08 && s0.wig <= 0) s0.wig = 0.7;
    var u = M.sat((cyc - 0.15) / 0.5), ue = M.ease(u);
    var x = M.lerp(a[0], b[0] - 30, ue), y = M.lerp(a[1], b[1] + 20, ue) - Math.sin(ue * Math.PI) * H * 0.08;
    var alpha = M.sat(cyc / 0.1) * M.sat((0.85 - cyc) / 0.12) * 0.92;
    var sc = Math.max(1.1, H / 640) * (cyc < 0.15 ? 1 - 0.12 * Math.sin(cyc / 0.15 * Math.PI) : 1);
    drawHand(x + 14, y + 30, sc, alpha);
  }

  // ---- quality governor: never let the frame rate sag on the device ----
  var quality = { fur: 1, grass: 1, level: 0, acc: 0, n: 0, slow: 0, hold: 2.5 };
  function govern(rawDt) {
    if (qs.dt || qs.noq) return;
    if (quality.hold > 0) { quality.hold -= rawDt; return; }
    // judge by the share of slow frames, so one hiccup (a tab switch, a GC pause) changes nothing
    quality.acc += Math.min(rawDt, 0.1); quality.n++;
    if (rawDt > 1 / 45) quality.slow++;
    if (quality.acc < 1.5) return;
    var slowShare = quality.slow / quality.n;
    quality.acc = 0; quality.n = 0; quality.slow = 0;
    if (slowShare > 0.6 && quality.level < 6) {
      quality.level++;
      switch (quality.level) {
        case 1: prCap = Math.min(prCap, 1.25); break;
        case 2: quality.fur = 0.72; quality.grass = 0.8; break;
        case 3: prCap = Math.min(prCap, 1.0); break;
        case 4: quality.fur = 0.5; quality.grass = 0.6; break;
        case 5: prCap = Math.min(prCap, 0.8); break;
        default: quality.fur = 0.38; quality.grass = 0.45; break;
      }
      quality.hold = 1.0;
      resize();
    }
  }

  var last = performance.now(), frames = 0;
  function frame(now) {
    var raw = (now - last) / 1000; last = now;
    var dt = Math.min(0.05, Math.max(0.001, raw));
    if (qs.dt) dt = parseFloat(qs.dt);
    govern(raw);
    resize();
    if (window.__a05.hold) { updateCamera(dt); /* test hook: the game is frozen between sim() calls */ }
    else if (!qs.still) step(dt);
    else { time += dt; rabbit.pos[1] = scene.walkHeight(rabbit.pos[0], rabbit.pos[2]) + (qs.lift ? parseFloat(qs.lift) : 0); rabbit.update(dt, time); updateCamera(dt); env.occ = rabbit.occ; env.time = time; }
    render();
    frames++; window.__frames = frames;
    if (frames === 2) { var ld = document.getElementById('load'); if (ld && ld.parentNode) ld.parentNode.removeChild(ld); }
    requestAnimationFrame(frame);
  }
  if (qs.pose) qs.pose.split(',').forEach(function (kv) { var a = kv.split(':'); rabbit.ctl[a[0]] = parseFloat(a[1]); });
  updateCamera(0.016);
  cam.at = cam.tAt.slice();
  requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', function () { last = performance.now(); Snd.visible(!document.hidden); });

  window.__a05 = {
    rabbit: rabbit, scene: scene, cam: cam, env: env, B: B, foods: foods, slots: slots, kit: kit, quality: quality,
    sim: function (sec, dt) { dt = dt || 1 / 30; for (var t = 0; t < sec; t += dt) step(dt); },
    down: onDown, move: onMove, up: onUp, project: project, slotHandle: slotHandle, startDig: startDig,
    getFoods: function () { return foods; }, pointer: pointer, hold: !!qs.hold, startBinky: startBinky, startFlop: startFlop, startNest: startNest,
    setCam: function (a) { debugCam = a ? { eye: [a[0], a[1], a[2]], at: [a[3], a[4], a[5]], fov: a[6] || 36 } : null; },
    dbg: function () { var f = B.food; if (!f) return null; var bp = bitePoint(f), gy = scene.walkHeight(rabbit.pos[0], rabbit.pos[2]); return { bp: bp, m: rabbit.mouthWorld(), lean: rabbit.ctl.lean, down: rabbit.ctl.down, st: f.state, sub: B.sub, biteT: B.biteT, hop: !!B.hop, pause: B.pause, pos: rabbit.pos, yaw: rabbit.yaw, rc: reachFor(M.clamp(bp[1] - gy, 1.5, MAX_REACH_Y)), ry: bp[1] - gy }; }, beginEmerge: beginEmerge, HOLE_A: HOLE_A, HOLE_B: HOLE_B
  };
};
// let the page paint its little waiting hop first, then grow the fur
requestAnimationFrame(function () { setTimeout(window.A05.boot, 30); });
