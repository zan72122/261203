// a07 — otter body controller: postures, gait, swimming trail, hands, head, tail, coat state.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var V = A.V, M = A.M, Rig = A.Rig, OM = A.OtterModel, W = A.World;
  var DEG = Math.PI / 180;

  // spine segment pitch templates (degrees above horizontal, pelvis → head)
  var ANG4 = [8, 3, -4, -9, 20, 34, 30];
  var ANGU = [58, 76, 86, 91, 84, 66, 44];
  var H4 = 0.106, HU = 0.080;
  var ARC = [0.385, 0.32, 0.255, 0.19, 0.125, 0.075, 0.035, 0]; // arc length from head to each node

  function Sp(x) { return { x: x || 0, v: 0 }; }

  function Otter() {
    var o = this;
    o.root = [W.STAGE[0], W.STAGE[1]];
    o.yaw = 0.25; o.yawV = 0;
    o.speed = 0;
    o.mode = 'land';
    o.upr = Sp(0); o.uprT = 0;
    o.lean = Sp(0); o.leanT = 0;         // forward lean (rad) while upright
    o.crouch = Sp(0); o.crouchT = 0;
    o.nl = []; o.nodes = [];
    for (var i = 0; i < 8; i++) { o.nl.push({ f: Sp(), y: Sp(), s: Sp() }); o.nodes.push([0, 0, 0]); }
    o.gyP = W.groundY(o.root[0], o.root[1]); o.gyC = o.gyP;
    o.feet = [];
    for (i = 0; i < 4; i++) o.feet.push({ plant: null, from: null, to: null, t: -1, air: 0, grounded: true, g: Sp(1) });
    o.hand = [{ free: Sp(0), pos: null, fwd: [0, 0, 1], up: [0, 1, 0] }, { free: Sp(0), pos: null, fwd: [0, 0, 1], up: [0, 1, 0] }];
    o.hands = { mode: 'foot', point: null, radius: 0.012, t: 0, custom: [null, null] };
    o.lookT = V.copy(W.EYE); o.lookYaw = Sp(0); o.lookPitch = Sp(0); o.lookW = 24;
    o.tilt = Sp(0); o.tiltT = 0;
    o.jaw = Sp(0); o.jawT = 0;
    o.lidU = Sp(0.84); o.lidL = Sp(-0.78); o.squint = 0; o.blinkT = 2; o.blink = 0;
    o.curl = [Sp(0.15), Sp(0.15)]; o.curlT = [0.15, 0.15];
    o.fan = Sp(0); o.fanT = 0;
    o.wet = 0; o.fluff = 1; o.fluffV = 0; o.submerged = 0;
    o.shake = null; o.shakeAmp = 0; o.shakePhase = 0;
    o.goal = null;
    // path (swim / slide / dive) state
    o.hp = [0, 0, 0]; o.hv = [0, 0, 0]; o.trail = []; o.path = null; o.swimT = null; o.swimSpeed = 0.8;
    o.roll = Sp(0); o.rollT = 0; o.tread = Sp(0); o.treadT = 0; o.cork = 0; o.corkS = 0;
    o.paddle = 0; o.gait = 0;
    o.time = 0;
    o.tail = null;
    o.world = [];
    o.pose = { nodes: o.nodes, dorsalP: [0, 1, 0], dorsalC: [0, 1, 0], roll: [0, 0, 0, 0, 0, 0, 0, 0], headFwd: [0, 0, 1], headUp: [0, 1, 0], jaw: 0, tail: null, limbs: [{}, {}, {}, {}] };
    o.events = [];   // {type, ...} consumed by the game (splashes, steps)
    o.headPos = [0, 0, 0]; o.mouthPos = [0, 0, 0]; o.chest = [0, 0, 0];
    o.snap();
  }
  A.Otter = Otter;
  var P = Otter.prototype;

  P.face = function () { return [Math.sin(this.yaw), 0, Math.cos(this.yaw)]; };
  P.right = function () { return [-Math.cos(this.yaw), 0, Math.sin(this.yaw)]; };

  // local template targets for the current posture → array of {f,y,s}
  P.template = function () {
    var o = this, u = o.upr.x, out = [];
    var f = 0, y = A.mix(H4, HU, u) - o.crouch.x * 0.03;
    var t = o.time;
    var breath = Math.sin(t * 9.5) * 0.0018;
    var bobH = Math.max(o.feet[2].air, o.feet[3].air), bobF = Math.max(o.feet[0].air, o.feet[1].air);
    var mv = A.sat(o.speed / 0.5);
    y += bobH * 0.016 * (1 - u);
    out.push({ f: f, y: y, s: 0 });
    for (var i = 0; i < 7; i++) {
      var a = A.mix(ANG4[i], ANGU[i], u) * DEG;
      a -= o.lean.x * (i < 4 ? 0.8 : 0.4) * u;
      // bounding arch when running
      if (i < 4) a += (i < 2 ? 1 : -1) * (bobH - bobF) * 0.22 * (1 - u) + (i < 2 ? 1 : -1) * mv * 0.05 * (1 - u);
      if (i >= 4) a += -o.crouch.x * 0.2 + mv * (1 - u) * -0.12;
      f += Math.cos(a) * Rig.SEG[i]; y += Math.sin(a) * Rig.SEG[i];
      var sway = u * A.noise1(t * 0.45 + 3) * 0.006 * (i + 1) / 7;
      out.push({ f: f, y: y + (i === 2 || i === 3 ? breath : 0), s: sway });
    }
    // head leads toward where it looks
    var ly = o.lookYaw.x;
    out[5].s += Math.sin(ly) * 0.004; out[6].s += Math.sin(ly) * 0.010; out[7].s += Math.sin(ly) * 0.016;
    out[7].y += Math.sin(o.lookPitch.x) * 0.008;
    // body bends into turns
    var bend = A.clamp(o.yawV * 0.02, -0.05, 0.05) * (1 - u);
    for (i = 3; i < 8; i++) out[i].s += -bend * (i - 2) / 5 * 0.0;
    return out;
  };

  P.snap = function () {
    var o = this, tp = o.template();
    for (var i = 0; i < 8; i++) { o.nl[i].f.x = tp[i].f; o.nl[i].y.x = tp[i].y; o.nl[i].s.x = tp[i].s; o.nl[i].f.v = o.nl[i].y.v = o.nl[i].s.v = 0; }
    o.localToWorld();
    var f = o.face();
    var base = V.addS(o.nodes[0], f, -0.045);
    o.tail = Rig.tailInit(base, [-f[0], -0.3, -f[2]]);
    for (i = 0; i < 4; i++) o.feet[i].plant = null;
  };

  P.localToWorld = function () {
    var o = this, f = o.face(), r = o.right();
    for (var i = 0; i < 8; i++) {
      var n = o.nl[i];
      var x = o.root[0] + f[0] * n.f.x + r[0] * n.s.x, z = o.root[1] + f[2] * n.f.x + r[2] * n.s.x;
      var gy = A.mix(o.gyP, o.gyC, A.sat(n.f.x / 0.26));
      o.nodes[i] = [x, gy + n.y.x, z];
    }
  };

  // ---------- commands ----------
  P.goTo = function (x, z, opt) {
    opt = opt || {};
    this.goal = { x: x, z: z, speed: opt.speed || 0.75, done: opt.done || null, faceYaw: opt.faceYaw, stopDist: opt.stopDist || 0.03 };
  };
  P.stop = function () { this.goal = null; };
  P.facePoint = function (p) { return Math.atan2(p[0] - this.root[0], p[2] - this.root[1]); };
  P.setHands = function (mode, point, radius) {
    this.hands.mode = mode; this.hands.point = point || null; this.hands.radius = radius || 0.012; this.hands.t = 0;
  };
  P.startShake = function (dur) { this.shake = { t: 0, dur: dur || 1.5 }; };

  // enter free 3D path mode (swim / dive / slide). pts: [{p:[x,y,z], v: speed}], done callback
  P.enterPath = function () {
    var o = this;
    if (o.mode === 'path') return;
    o.mode = 'path';
    o.hp = V.copy(o.nodes[7]);
    var d = V.norm(V.sub(o.nodes[7], o.nodes[6]));
    o.hv = V.scale(d, Math.max(o.speed, 0.2));
    o.trail = [];
    for (var i = 7; i >= 0; i--) o.trail.push(V.copy(o.nodes[i]));
    var ext = V.norm(V.sub(o.nodes[0], o.nodes[1]));
    o.trail.push(V.addS(o.nodes[0], ext, 0.1));
    o.goal = null; o.upr.x = 0; o.uprT = 0;
    o.roll.x = 0; o.rollT = 0;
  };
  P.followPath = function (pts, done) { this.enterPath(); this.path = { pts: pts, i: 0, done: done || null }; this.swimT = null; };
  P.swimTo = function (p, speed) { this.enterPath(); this.path = null; this.swimT = p; this.swimSpeed = speed || 0.8; };
  P.exitPath = function () {
    var o = this;
    if (o.mode !== 'path') return;
    o.mode = 'land';
    var n = o.nodes;
    o.root = [n[0][0], n[0][2]];
    var dx = n[4][0] - n[0][0], dz = n[4][2] - n[0][2];
    o.yaw = Math.atan2(dx, dz);
    o.gyP = W.groundY(o.root[0], o.root[1]);
    var f = o.face(), r = o.right();
    o.gyC = W.groundY(o.root[0] + f[0] * 0.26, o.root[1] + f[2] * 0.26);
    for (var i = 0; i < 8; i++) {
      var d = [n[i][0] - o.root[0], 0, n[i][2] - o.root[1]];
      var ff = V.dot(d, f);
      o.nl[i].f.x = ff; o.nl[i].s.x = V.dot(d, r);
      o.nl[i].y.x = n[i][1] - A.mix(o.gyP, o.gyC, A.sat(ff / 0.26));
      o.nl[i].f.v = o.nl[i].y.v = o.nl[i].s.v = 0;
    }
    o.speed = Math.min(V.len(o.hv), 0.6);
    o.path = null; o.swimT = null; o.tread.x = 0; o.treadT = 0; o.roll.x = 0; o.rollT = 0; o.cork = 0; o.corkS = 0;
  };

  // ---------- update ----------
  P.update = function (dt) {
    var o = this, i;
    o.time += dt;
    var t = o.time;
    A.spring(o.upr, o.uprT, 9, dt);
    A.spring(o.lean, o.leanT, 10, dt);
    A.spring(o.crouch, o.crouchT, 14, dt);
    A.spring(o.tilt, o.tiltT, 12, dt);
    A.spring(o.jaw, o.jawT, 38, dt);
    A.spring(o.fan, o.fanT, 20, dt);
    A.spring(o.curl[0], o.curlT[0], 18, dt); A.spring(o.curl[1], o.curlT[1], 18, dt);
    A.spring(o.roll, o.rollT, 7, dt);
    A.spring(o.tread, o.treadT, 5, dt);

    if (o.mode === 'land') o.updateLand(dt); else o.updatePath(dt);

    var n = o.nodes;
    // --- coat state ---
    var chestUnder = (n[4][1] < -0.02 && W.isWater(n[4][0], n[4][2])) ? 1 : 0;
    var headUnder = (n[7][1] < -0.01 && W.isWater(n[7][0], n[7][2])) ? 1 : 0;
    o.submerged = A.damp(o.submerged, chestUnder, 8, dt);
    o.headUnder = headUnder;
    if (chestUnder) { o.wet = Math.min(1, o.wet + dt * 6); o.fluff = A.damp(o.fluff, 1, 6, dt); }
    else o.wet = Math.max(0, o.wet - dt * 0.012);
    // fluff relaxes slowly back toward the normal coat
    if (o.fluff > 1) o.fluff = Math.max(1, o.fluff - dt * (o.fluff > 1.8 ? 0.035 : 0.02));

    // --- shake: a roll wave runs from the head down to the tail tip ---
    var pose = o.pose;
    o.shakeAmp = 0;
    if (o.shake) {
      var sh = o.shake; sh.t += dt;
      var k = sh.t / sh.dur;
      var env = A.smooth(0, 0.12, k) * A.smooth(1, 0.8, k);
      var freq = 9.5;
      o.shakePhase = sh.t * freq * 2 * Math.PI;
      for (i = 0; i < 8; i++) {
        var lag = (7 - i) * 0.42;
        // the wave reaches the hips a little later than the head
        var reach = A.smooth(0, 0.25, k - (7 - i) * 0.035);
        pose.roll[i] = Math.sin(o.shakePhase - lag) * (i === 7 ? 0.5 : 0.62) * env * reach;
      }
      o.shakeAmp = env;
      if (k >= 1) { o.shake = null; for (i = 0; i < 8; i++) pose.roll[i] = 0; }
    } else {
      for (i = 0; i < 8; i++) pose.roll[i] = 0;
    }

    // --- head ---
    var f = (o.mode === 'land') ? o.face() : V.norm([n[7][0] - n[5][0], 0, n[7][2] - n[5][2]]);
    var yawBase = Math.atan2(f[0], f[2]);
    var hp = n[7];
    var td = V.sub(o.lookT, hp);
    var tyaw = Math.atan2(td[0], td[2]) - yawBase;
    while (tyaw > Math.PI) tyaw -= 2 * Math.PI; while (tyaw < -Math.PI) tyaw += 2 * Math.PI;
    var tpitch = Math.atan2(td[1], Math.sqrt(td[0] * td[0] + td[2] * td[2]));
    tyaw = A.clamp(tyaw, -1.35, 1.35); tpitch = A.clamp(tpitch, -0.9, 1.0);
    if (o.mode === 'path' && o.tread.x < 0.5) { tyaw *= 0.25; tpitch = Math.atan2(n[7][1] - n[6][1], Math.max(0.01, Math.sqrt(Math.pow(n[7][0] - n[6][0], 2) + Math.pow(n[7][2] - n[6][2], 2)))) * 0.9; }
    A.spring(o.lookYaw, tyaw, o.lookW, dt); A.spring(o.lookPitch, tpitch, o.lookW, dt);
    var hy = yawBase + o.lookYaw.x, hpit = o.lookPitch.x + (o.headNod || 0);
    var hf = [Math.sin(hy) * Math.cos(hpit), Math.sin(hpit), Math.cos(hy) * Math.cos(hpit)];
    pose.headFwd = hf;
    var hup = [0, 1, 0];
    if (o.mode === 'path') hup = V.rot([0, 1, 0], V.norm(o.hv[0] || o.hv[2] ? o.hv : [0, 0, 1]), o.roll.x * (1 - o.tread.x));
    hup = V.rot(V.orth(hup, hf), hf, o.tilt.x);
    pose.headUp = hup;
    pose.jaw = o.jaw.x;

    // --- dorsal hints ---
    var u = o.upr.x;
    if (o.mode === 'land') {
      var dP = V.norm([-f[0] * u, 1 - u * 0.999, -f[2] * u]);
      pose.dorsalP = dP;
      // shoulders follow the head a little when upright
      var tw = o.lookYaw.x * 0.22 * u;
      var fc = [Math.sin(o.yaw + tw), 0, Math.cos(o.yaw + tw)];
      pose.dorsalC = V.norm([-fc[0] * u, 1 - u * 0.999, -fc[2] * u]);
    } else {
      var trav = V.norm(V.sub(n[4], n[0]));
      var upv = V.orth([0, 1, 0], trav, [0, 0, 1]);
      var treadD = V.norm([-f[0], 0.15, -f[2]]);
      var d0 = V.rot(upv, trav, o.roll.x);
      pose.dorsalP = V.norm(V.lerp(d0, treadD, o.tread.x));
      pose.dorsalC = pose.dorsalP;
    }

    // --- limbs ---
    o.updateLimbs(dt, f);

    // --- tail ---
    var x0 = V.norm(V.sub(n[1], n[0]));
    var tbase = V.addS(n[0], x0, -0.045);
    tbase = V.addS(tbase, pose.dorsalP, -0.006);
    var back = V.scale(x0, -1);
    var swim = o.mode === 'path' && o.submerged > 0.5;
    var opt;
    if (swim) {
      var dors = pose.dorsalP, ph = o.paddle, amp = 0.016 * A.sat(V.len(o.hv) / 0.5);
      opt = { grav: -0.15, damp: 0.002, stiff: 0.3, wave: function (j) { return V.scale(dors, Math.sin(ph - j * 0.9) * amp * (0.4 + j * 0.2)); } };
    } else {
      // on land the tail trails low; when upright it props the body
      back = V.norm([back[0], back[1] * (1 - u) - 0.35 - 0.3 * u, back[2]]);
      if (u > 0.3) back = V.norm(V.lerp(back, [-f[0], -0.25, -f[2]], u));
      var sw = o.shakeAmp, sph = o.shakePhase, rr = o.right();
      opt = { grav: -5, damp: 0.0005, stiff: 0.25, wave: sw > 0.01 ? function (j) { return V.scale(rr, Math.sin(sph - 3.2 - j * 0.6) * 0.02 * sw * (0.5 + j * 0.25)); } : null };
    }
    pose.tail = Rig.tailStep(o.tail, tbase, back, Math.min(dt, 0.033), swim ? null : W.groundY, opt);

    // --- eyes ---
    o.blinkT -= dt;
    if (o.blinkT < 0) { o.blink = 0.13; o.blinkT = 1.6 + Math.random() * 4.5; if (Math.random() < 0.2) o.blinkT = 0.3; }
    o.blink = Math.max(0, o.blink - dt);
    var cl = Math.max(o.blink > 0 ? 1 : 0, o.shakeAmp > 0.2 ? 1 : 0);
    var sq = o.squint;
    var lu = cl ? -0.18 : A.mix(0.84, 0.28, sq), ll = cl ? -0.2 : A.mix(-0.78, -0.30, sq);
    A.spring(o.lidU, lu, cl ? 60 : 30, dt); A.spring(o.lidL, ll, cl ? 60 : 30, dt);

    o.world = Rig.solve(pose, o.world);
    var hm = o.world[OM.B.HEAD];
    o.headPos = [hm[12], hm[13], hm[14]];
    o.mouthPos = M.tp(hm, [0.058, -0.026, 0]);
    o.nosePos = M.tp(hm, [0.082, -0.004, 0]);
    o.chest = n[4];
  };

  // ----- land: root locomotion + template with springs -----
  P.updateLand = function (dt) {
    var o = this, g = o.goal, i;
    var targetSpeed = 0;
    if (g) {
      var dx = g.x - o.root[0], dz = g.z - o.root[1], dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < g.stopDist) {
        if (g.faceYaw !== undefined) {
          var dy = g.faceYaw - o.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
          if (Math.abs(dy) < 0.06) { o.goal = null; if (g.done) g.done(); }
          else { o.yawV = A.damp(o.yawV, A.clamp(dy * 7, -5, 5), 12, dt); }
        } else { o.goal = null; if (g.done) g.done(); }
      } else {
        var want = Math.atan2(dx, dz), d2 = want - o.yaw;
        while (d2 > Math.PI) d2 -= 2 * Math.PI; while (d2 < -Math.PI) d2 += 2 * Math.PI;
        o.yawV = A.damp(o.yawV, A.clamp(d2 * 8, -6.5, 6.5), 14, dt);
        // slow down for sharp turns and on arrival
        targetSpeed = g.speed * A.sat(1.2 - Math.abs(d2) * 0.9) * A.sat(dist / 0.12 + 0.25);
        // can't run upright
        targetSpeed *= 1 - o.upr.x * 0.85;
      }
    } else {
      o.yawV = A.damp(o.yawV, 0, 10, dt);
    }
    o.speed = A.damp(o.speed, targetSpeed, targetSpeed > o.speed ? 7 : 10, dt);
    o.yaw += o.yawV * dt;
    var f = o.face();
    o.root[0] += f[0] * o.speed * dt; o.root[1] += f[2] * o.speed * dt;
    // keep on land
    o.root[0] = A.clamp(o.root[0], W.LEFT_X + 0.3, 0.16);
    o.root[1] = A.clamp(o.root[1], W.BACK_Z + 0.2, W.GLASS_Z - 0.12);
    var gp = W.groundY(o.root[0], o.root[1]);
    var gc = W.groundY(o.root[0] + f[0] * 0.26, o.root[1] + f[2] * 0.26);
    o.gyP = A.damp(o.gyP, gp, 14, dt);
    o.gyC = A.damp(o.gyC, A.mix(gc, gp, o.upr.x), 14, dt);
    var tp = o.template();
    for (i = 0; i < 8; i++) {
      var w = 20 - i * 0.9;
      A.spring(o.nl[i].f, tp[i].f, w, dt); A.spring(o.nl[i].y, tp[i].y, w, dt); A.spring(o.nl[i].s, tp[i].s, w, dt);
    }
    o.localToWorld();
    o.fixLengths(0);
  };

  P.fixLengths = function (from) {
    var n = this.nodes, i, d, l;
    if (from === 0) {
      for (i = 1; i < 8; i++) { d = V.sub(n[i], n[i - 1]); l = V.len(d) || 1e-6; n[i] = V.addS(n[i - 1], d, Rig.SEG[i - 1] / l); }
    } else {
      for (i = 6; i >= 0; i--) { d = V.sub(n[i], n[i + 1]); l = V.len(d) || 1e-6; n[i] = V.addS(n[i + 1], d, Rig.SEG[i] / l); }
    }
  };

  // ----- path: the head steers, the body follows its own trail -----
  P.updatePath = function (dt) {
    var o = this, i;
    var tgt = null, spd = o.swimSpeed, turn = 4.5;
    if (o.path) {
      var pt = o.path.pts[o.path.i];
      tgt = pt.p; spd = pt.v; turn = pt.turn || 9;
      if (V.dist(o.hp, tgt) < (pt.r || 0.06)) {
        o.path.i++;
        if (pt.on) pt.on();
        if (o.path && o.path.i >= o.path.pts.length) { var dn = o.path.done; o.path = null; if (dn) dn(); }
      }
    } else if (o.swimT) {
      tgt = o.swimT;
      var dd = V.dist(o.hp, tgt);
      spd *= A.sat(dd / 0.18);
    } else spd = 0;
    if (tgt) {
      var want = V.scale(V.norm(V.sub(tgt, o.hp)), spd);
      o.hv = A.dampV(o.hv, want, turn, dt);
    } else {
      o.hv = A.dampV(o.hv, [0, 0, 0], 2.5, dt);
    }
    // treading water: head drifts up to the surface
    if (o.tread.x > 0.02) {
      o.hv[1] = A.mix(o.hv[1], ((o.treadH || 0.035) - o.hp[1]) * 4, o.tread.x);
    }
    o.hp = V.addS(o.hp, o.hv, dt);
    // stay inside the pool volume while swimming freely
    if (!o.path) {
      var gy = W.groundY(o.hp[0], o.hp[2]);
      if (o.hp[1] < gy + 0.075) { o.hp[1] = gy + 0.075; if (o.hv[1] < 0) o.hv[1] *= 0.5; }
      if (o.tread.x < 0.3 && o.hp[1] > -0.045) { o.hp[1] = -0.045; if (o.hv[1] > 0) o.hv[1] = 0; }
      o.hp[0] = A.clamp(o.hp[0], 0.2, W.POOL_X1 - 0.3);
      o.hp[2] = A.clamp(o.hp[2], W.BACK_Z + 0.33, W.GLASS_Z - 0.14);
    }
    var sp = V.len(o.hv);
    o.speed = sp;
    // trail
    if (V.dist(o.hp, o.trail[0]) > 0.006) { o.trail.unshift(V.copy(o.hp)); if (o.trail.length > 160) o.trail.pop(); }
    // nodes by arc length along the trail
    var acc = 0, ti = 0, prev = o.hp, nodes = o.nodes;
    var tn = [];
    tn[7] = V.copy(o.hp);
    for (i = 6; i >= 0; i--) {
      var need = ARC[i];
      while (ti < o.trail.length) {
        var seg = V.dist(prev, o.trail[ti]);
        if (acc + seg >= need) { tn[i] = V.lerp(prev, o.trail[ti], seg > 1e-6 ? (need - acc) / seg : 0); break; }
        acc += seg; prev = o.trail[ti]; ti++;
      }
      if (!tn[i]) { var last = o.trail[o.trail.length - 1], pd = V.norm(V.sub(last, o.trail[Math.max(0, o.trail.length - 2)])); tn[i] = V.addS(last, pd, need - acc); }
    }
    // undulation: dorso-ventral wave travelling tailward, stronger with speed
    o.paddle += dt * (5 + sp * 9);
    var under = o.hp[1] < 0.02 ? 1 : 0;
    var trav = V.norm(V.sub(tn[7], tn[4]));
    var dors = V.rot(V.orth([0, 1, 0], trav, [0, 0, 1]), trav, o.roll.x);
    o.corkS = A.damp(o.corkS, o.cork || 0, 8, dt);
    for (i = 0; i < 7; i++) {
      var amp = 0.011 * A.sat(sp / 0.5) * under * (1 - i / 9);
      // (+ corkscrew play: the middle of the body bows out toward the back, and the bow goes round with the roll)
      tn[i] = V.addS(tn[i], dors, Math.sin(o.paddle - (7 - i) * 0.75) * amp + o.corkS * 0.026 * Math.sin(Math.PI * i / 7));
    }
    // treading posture: body hangs below the head
    var tr = o.tread.x;
    if (tr > 0.01) {
      var ff = V.norm([Math.sin(o.treadYaw || 0), 0, Math.cos(o.treadYaw || 0)]);
      for (i = 0; i < 8; i++) {
        var a = ARC[i];
        var bob = Math.sin(o.time * 2.3) * 0.006;
        var hang = [o.hp[0] - ff[0] * a * 0.42, o.hp[1] - a * 0.9 + bob * (i / 7), o.hp[2] - ff[2] * a * 0.42];
        tn[i] = V.lerp(tn[i], hang, tr);
      }
    }
    for (i = 0; i < 8; i++) nodes[i] = i === 7 ? tn[7] : A.dampV(nodes[i], tn[i], 30, dt);
    o.fixLengths(7);
    o.root = [nodes[0][0], nodes[0][2]];
    o.yaw = Math.atan2(nodes[4][0] - nodes[0][0], nodes[4][2] - nodes[0][2]);
  };

  // ----- limbs: planted & stepping when ground is in reach, tucked otherwise; arms can be free -----
  P.updateLimbs = function (dt, f) {
    var o = this, n = o.nodes, pose = o.pose, u = o.upr.x;
    var r = [-f[2], 0, f[0]];
    var xs4 = V.norm(V.sub(n[5], n[4])), xs0 = V.norm(V.sub(n[1], n[0]));
    var ventC = V.scale(pose.dorsalC, -1), ventP = V.scale(pose.dorsalP, -1);
    ventC = V.orth(ventC, xs4); ventP = V.orth(ventP, xs0);
    var rC = V.cross(xs4, pose.dorsalC), rP = V.cross(xs0, pose.dorsalP);
    var moving = o.speed > 0.05;
    o.hands.t += dt;
    var hm = o.hands.mode;
    for (var li = 0; li < 4; li++) {
      var isArm = li < 2, side = li % 2 ? 1 : -1;
      var ft = o.feet[li], L = pose.limbs[li];
      var J = isArm ? V.add(V.addS(n[4], ventC, 0.012), V.scale(rC, side * 0.034)) : V.add(V.addS(n[0], ventP, 0.018), V.scale(rP, side * 0.042));
      var reach = isArm ? 0.118 : 0.125;
      // home on the ground
      var lead = isArm ? 0.012 : A.mix(0.012, 0.045, u);
      var wide = isArm ? 0.008 : A.mix(0.010, 0.022, u);
      var home = [J[0] + f[0] * (lead + o.speed * 0.05) + r[0] * side * wide, 0, J[2] + f[2] * (lead + o.speed * 0.05) + r[2] * side * wide];
      home[1] = W.groundY(home[0], home[2]);
      var hgt = J[1] - home[1];
      var grounded = hgt < reach && hgt > -0.03 && !(o.mode === 'path' && o.path && o.path.tuck);
      if (o.mode === 'path' && o.submerged > 0.5 && W.depthAt(J[0], J[2]) > 0.16) grounded = false;
      A.spring(ft.g, grounded ? 1 : 0, 16, dt);
      if (!ft.plant || !grounded) { ft.plant = V.copy(home); ft.t = -1; ft.air = 0; }
      // stepping
      var pair = o.feet[li ^ 1];
      if (ft.t < 0) {
        var dd = V.dist(home, ft.plant);
        var thr = moving ? 0.032 : 0.014;
        if (dd > thr && pair.t < 0) {
          ft.t = 0; ft.from = V.copy(ft.plant);
          ft.to = [home[0] + f[0] * o.speed * 0.085, 0, home[2] + f[2] * o.speed * 0.085];
          ft.to[1] = W.groundY(ft.to[0], ft.to[2]);
          ft.dur = moving ? 0.1 : 0.15;
        } else if (dd > 0.11) { ft.plant = V.copy(home); }
      }
      var fpos = ft.plant;
      ft.air = 0;
      if (ft.t >= 0) {
        ft.t += dt / ft.dur;
        var k = A.ease(ft.t);
        fpos = V.lerp(ft.from, ft.to, k);
        ft.air = Math.sin(Math.PI * A.sat(ft.t));
        fpos[1] += ft.air * (moving ? 0.024 : 0.012);
        if (ft.t >= 1) { ft.plant = V.copy(ft.to); ft.t = -1; ft.air = 0; fpos = ft.plant; o.events.push({ type: 'step', p: V.copy(ft.plant), arm: isArm }); }
      }
      var gn = W.normal(fpos[0], fpos[2]);
      var gPos = V.addS(fpos, gn, isArm ? Rig.WRIST_UP : Rig.ANKLE_H);
      var toe = isArm ? 0.12 * side : A.mix(0.22, 0.55, u) * side;
      var gFwd = V.orth(V.add(f, V.scale(r, toe)), gn, f);
      var gPole = isArm ? V.add(V.add(V.scale(f, -1), V.scale(r, side * 0.35)), [0, 0.15, 0]) : V.add(V.add(f, V.scale(r, side * A.mix(0.5, 1.1, u))), [0, 0.3, 0]);
      // tucked (swimming) pose
      var tPos, tFwd, tUp, tPole;
      if (isArm) {
        tPos = V.add(V.add(V.addS(n[4], xs4, -0.070), V.scale(ventC, 0.050)), V.scale(rC, side * 0.036));
        tFwd = V.scale(xs4, -1); tUp = ventC; tPole = V.add(V.scale(rC, side), V.scale(ventC, 0.6));
      } else {
        var kick = Math.sin(o.paddle * 1.0 + (side > 0 ? 0 : Math.PI)) * A.sat(o.speed / 0.4);
        tPos = V.add(V.add(V.addS(n[0], xs0, -0.092 + kick * 0.02), V.scale(ventP, 0.012 + kick * 0.022)), V.scale(rP, side * 0.05));
        tFwd = V.scale(xs0, -1); tUp = ventP; tPole = V.add(V.scale(rP, side), V.scale(ventP, 0.5));
      }
      var g = ft.g.x;
      var pos = V.lerp(tPos, gPos, g), fwd = V.norm(V.lerp(tFwd, gFwd, g)), up = V.norm(V.lerp(tUp, gn, g)), pole = V.norm(V.lerp(tPole, gPole, g));
      // free arms (upright / handling things)
      if (isArm) {
        var H = o.hand[li];
        var wantFree = (hm !== 'foot' && (u > 0.35 || o.tread.x > 0.4)) ? 1 : 0;
        if (hm === 'custom') wantFree = o.hands.custom[li] ? 1 : 0;   // each paw is told what to do (works on all fours too)
        A.spring(H.free, wantFree, 13, dt);
        var fr = H.free.x;
        if (fr > 0.002) {
          var hp = o.handPose(li, side, J, xs4, ventC, rC, f);
          if (!H.pos) { H.pos = V.copy(pos); }
          H.pos = A.dampV(H.pos, hp.pos, hp.rate || 16, dt);
          H.fwd = V.norm(A.dampV(H.fwd, hp.fwd, hp.orate || 14, dt)); H.up = V.norm(A.dampV(H.up, hp.up, hp.orate || 14, dt));
          // keep the wrist within reach of the shoulder
          var dj = V.sub(H.pos, J), dl = V.len(dj);
          var pp = dl > 0.104 ? V.addS(J, dj, 0.104 / dl) : H.pos;
          pos = V.lerp(pos, pp, fr); fwd = V.norm(V.lerp(fwd, H.fwd, fr)); up = V.norm(V.lerp(up, H.up, fr));
          pole = V.norm(V.lerp(pole, hp.pole, fr));
        } else H.pos = null;
      }
      L.pos = pos; L.fwd = fwd; L.up = up; L.pole = pole;
    }
  };

  // free-hand programs. Returns wrist target + hand axes (fwd = toward fingertips, up = back of the hand)
  P.handPose = function (li, side, J, xs, vent, rC, f) {
    var o = this, hm = o.hands.mode, t = o.hands.t, n = o.nodes;
    var pole = V.add(V.add(V.scale(xs, -0.7), V.scale(rC, side * 0.9)), V.scale(vent, -0.15));
    var pos, fwd, up, rate = 16;
    var pt = o.hands.point, rad = o.hands.radius;
    function holdAt(c, wob) {
      // palms face each other around point c, fingers pointing up-forward
      var ax = V.norm(V.add(V.scale(xs, 0.75), V.scale(vent, 0.65)));
      var p = V.add(V.addS(c, rC, side * (rad + 0.007)), V.scale(ax, -0.022 + (wob || 0)));
      return { pos: p, fwd: V.norm(V.add(ax, V.scale(rC, -side * 0.25))), up: V.scale(rC, side) };
    }
    var cu = hm === 'custom' ? o.hands.custom[li] : null;
    if (cu) {
      // wrist target + hand axes given from outside (rock juggling, the pocket under the arm)
      if (cu.curl !== undefined) o.curlT[li] = cu.curl;
      return { pos: cu.pos, fwd: cu.fwd, up: cu.up, pole: cu.pole || pole, rate: cu.rate || 40, orate: cu.orate || 30 };
    }
    if (hm === 'reach' && pt) {
      // stretch both hands toward the offered thing, palms up-in
      var d = V.norm(V.sub(pt, J));
      pos = V.addS(J, d, Math.min(0.1, V.dist(pt, J) - 0.02));
      pos = V.addS(pos, rC, -side * 0.006);
      fwd = d; up = V.norm(V.add(V.scale(rC, side * 0.8), V.scale(vent, 0.3)));
      pole = V.add(V.add(V.scale(xs, -0.9), V.scale(rC, side * 0.5)), V.scale(vent, -0.1));
      o.curlT[li] = 0.25 + 0.2 * Math.sin(t * 9 + li);
      rate = 20;
    } else if ((hm === 'hold' || hm === 'mouth' || hm === 'rub') && pt) {
      var c = pt, wob = 0;
      if (hm === 'rub') { wob = Math.sin(t * 13 + (side > 0 ? 0 : Math.PI)) * 0.007; }
      var h = holdAt(c, wob);
      pos = h.pos; fwd = h.fwd; up = h.up;
      o.curlT[li] = hm === 'rub' ? 0.55 + 0.25 * Math.sin(t * 13 + li * 2) : 0.8;
      rate = 24;
    } else if (hm === 'banzai') {
      pos = V.add(V.add(V.addS(J, xs, 0.085), V.scale(vent, 0.03)), V.scale(rC, side * 0.03));
      fwd = V.norm(V.add(xs, V.scale(vent, 0.3))); up = V.scale(vent, -1);
      pole = V.add(V.scale(rC, side), V.scale(vent, 0.4));
      o.curlT[li] = 0.0;
    } else if (hm === 'face') {
      // rubbing its cheeks after a meal
      var mp = o.mouthPos, w = Math.sin(t * 11 + (side > 0 ? 0.6 : 0));
      pos = V.add(V.addS(mp, rC, side * 0.03), V.add(V.scale(xs, -0.012 + w * 0.012), V.scale(vent, 0.006)));
      fwd = V.norm(V.add(V.scale(xs, 0.9), V.scale(rC, -side * 0.45))); up = V.norm(V.add(V.scale(vent, 0.7), V.scale(rC, side * 0.6)));
      o.curlT[li] = 0.4; rate = 26;
    } else {
      // hang: little hands held in front of the chest
      var br = Math.sin(o.time * 9.5) * 0.0012;
      pos = V.add(V.add(V.addS(J, vent, 0.062 + br), V.scale(xs, -0.040)), V.scale(rC, -side * 0.012));
      fwd = V.norm(V.add(V.scale(vent, 0.55), V.scale(xs, -0.85)));
      up = V.norm(V.add(V.scale(vent, 0.85), V.scale(xs, 0.5)));
      o.curlT[li] = 0.5;
    }
    return { pos: pos, fwd: fwd, up: up, pole: pole, rate: rate };
  };

  // draw-state for the renderer
  P.drawState = function () {
    var o = this;
    var sh = o.shakeAmp;
    var fl = [0, 0, 0];
    if (o.mode === 'path' && o.submerged > 0.3) { var sp = V.len(o.hv); fl = V.scale(o.hv, -0.16 / Math.max(1, sp / 0.9)); }
    return {
      fluff: o.fluff, wet: A.sat(o.wet), submerged: o.submerged, curl: [o.curl[0].x, o.curl[1].x],
      shake: [sh * 1.5, o.shakePhase - 2.94, -7.64, 0],
      grav: [0, -0.10, 0], flowW: fl, lidU: o.lidU.x, lidL: o.lidL.x, look: [1, 0, 0], fan: o.fan.x
    };
  };
})();
