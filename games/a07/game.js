// a07 — care-play logic: what the otter decides to do, what the child's touches cause, the props.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var G = A.G, V = A.V, M = A.M, W = A.World, S = A.Scene, FX = A.FX;
  var FISH_L = 0.088;
  var OV_FOV = 0.40, OV_D = 1.5;

  function Snd(name) { var au = A.Audio; if (au && au[name]) au[name].apply(au, Array.prototype.slice.call(arguments, 1)); }

  function Game(otter, cam, canvas) {
    var g = this;
    g.o = otter; g.cam = cam; g.canvas = canvas;
    g.t = 0;
    g.fishes = [];
    g.pebbles = [
      { p: [-0.70, 0, 0.36], r: [0.020, 0.013, 0.016], col: [0.56, 0.54, 0.50], rot: 0.4, held: false },
      { p: [-0.16, 0, 0.40], r: [0.016, 0.011, 0.014], col: [0.42, 0.36, 0.30], rot: 1.9, held: false },
      { p: [-0.60, 0, -0.02], r: [0.022, 0.014, 0.018], col: [0.62, 0.58, 0.50], rot: 2.7, held: false }
    ];
    g.pebbles.forEach(function (pb) { pb.p[1] = S.terrainH(pb.p[0], pb.p[2]) + pb.r[1] * 0.8; pb.home = V.copy(pb.p); });
    g.seq = null; g.seqName = '';
    g.where = 'land';
    g.idleT = 0; g.idleNext = 2.5; g.lookTimer = 0;
    g.nextSwimAt = 12.5; g.swimUntil = 0; g.swimTgtT = 0; g.swims = 0;
    g.needShake = false; g.shakes = 0;
    g.drag = null;            // fish being dragged
    g.pointer = { down: false, x: 0, y: 0, sx: 0, sy: 0, t0: 0, moved: false, water: false, id: null };
    g.bucketWiggle = 0; g.bucketHop = 0; g.attractT = 6;
    g.closeUp = 0; g.focus = null;
    g.dripT = 0;
    g.lastInput = 0;
    g.begging = false;
    g.started = false;
    // the otter begins up by the log and scampers down to say hello
    otter.root = [-0.95, -0.02]; otter.yaw = 1.2;
    otter.gyP = W.groundY(otter.root[0], otter.root[1]); otter.gyC = W.groundY(otter.root[0] + Math.sin(1.2) * 0.26, otter.root[1] + Math.cos(1.2) * 0.26);
    otter.snap();
    g.favInit();              // the favourite stone + the paws that juggle it (juggle.js)
    g.spinAt = 0; g.spin = null;
    g.setSeq('welcome', g.seqWelcome());
    g.bindInput();
    g.frameCam(0, true);
  }
  A.Game = Game;
  var P = Game.prototype;

  // ---------------- sequences ----------------
  P.setSeq = function (name, steps) {
    // whatever was in the hands gets dropped when the otter changes its mind
    this.pebbles.forEach(function (pb) { if (pb.held) { pb.held = false; pb.v = [0, 0.2, 0.15]; } });
    // ...except the favourite stone: that one is tucked into the pocket under the arm first
    steps = this.favBefore(name, steps);
    if (this.spin) this.endSpin();
    this.seq = { steps: steps, i: 0, t: 0 }; this.seqName = name;
  };
  function wait(sec) { return function (dt, g, s) { return s.t >= sec; }; }
  function call(fn) { return function (dt, g) { fn.call(g); return true; }; }
  function until(pred) { return function (dt, g, s) { return pred.call(g, s); }; }
  function during(sec, fn) { return function (dt, g, s) { fn.call(g, s.t / sec, dt); return s.t >= sec; }; }

  P.busyHard = function () {
    var n = this.seqName;
    return n === 'eat' || n === 'shake' || n === 'slide' || n === 'dive' || n === 'exit' || n === 'welcome' || this.favHard();
  };

  P.faceCamYaw = function () { var o = this.o; return Math.atan2(W.EYE[0] - o.root[0], W.EYE[2] - o.root[1]); };

  P.seqWelcome = function () {
    var g = this, o = g.o;
    return [
      call(function () { o.goTo(W.STAGE[0], W.STAGE[1], { speed: 0.85, faceYaw: 0.12 }); o.lookT = V.copy(W.EYE); }),
      until(function () { return !o.goal; }),
      call(function () { o.uprT = 1; o.setHands('hang'); }),
      wait(0.55),
      call(function () { Snd('squeak', 1.0); o.jawT = 0.35; o.tiltT = 0.3; }),
      wait(0.16), call(function () { o.jawT = 0; }),
      wait(0.5), call(function () { o.tiltT = 0; })
    ];
  };

  // go to the front spot and stand
  P.seqComeFront = function () {
    var g = this, o = g.o;
    return [
      call(function () { o.uprT = 0; o.setHands('foot'); o.goTo(W.STAGE[0] + (Math.random() - 0.5) * 0.2, W.STAGE[1], { speed: 0.8, faceYaw: g.faceCamYawAt(W.STAGE[0], W.STAGE[1]) }); }),
      until(function () { return !o.goal; }),
      call(function () { o.uprT = 1; o.setHands('hang'); })
    ];
  };
  P.faceCamYawAt = function (x, z) { return Math.atan2(W.EYE[0] - x, W.EYE[2] - z) * 0.6; };

  // eat a fish that is (about to be) in the hands. Works standing on land or treading water.
  P.seqEat = function (f) {
    var g = this, o = g.o;
    var bites = 4;
    var steps = [
      call(function () { o.stop(); if (o.mode === 'land') o.uprT = 1; else o.treadH = 0.085; o.setHands('reach', V.copy(f.p)); g.closeUp = 6; }),
      until(function () { o.hands.point = V.copy(f.p); o.lookT = V.copy(f.p); return f.state === 'held'; }),
      call(function () { o.setHands('hold', g.holdPoint(), 0.014); o.lookT = V.addS(g.holdPoint(), [0, -0.3, 0.6], 1); Snd('pat'); }),
      during(0.45, function () { o.hands.point = g.holdPoint(); o.fanT = 0.6; }),
      call(function () { o.setHands('mouth', g.mouthHold(), 0.014); f.atMouth = true; o.fanT = 0; })
    ];
    for (var b = 0; b < bites; b++) {
      (function (b) {
        steps.push(during(0.16, function () { o.hands.point = g.mouthHold(); o.jawT = 0.5; o.squint = 0.3; o.lookT = g.eatLook(0); }));
        steps.push(call(function () {
          o.jawT = 0; f.bite = (b + 1) / bites * 0.86 + 0.04; Snd('crunch', 1);
          for (var c = 0; c < 4; c++) FX.crumb(o.mouthPos);
        }));
        steps.push(during(0.62, function (k) {
          o.hands.point = g.mouthHold();
          o.squint = 0.85;
          var ph = k * 0.62 * 7.5 * 2 * Math.PI;
          o.jawT = 0.10 + 0.10 * Math.sin(ph);
          o.tiltT = (b % 2 ? 1 : -1) * 0.20;
          o.headNod = Math.sin(ph) * 0.03;
          o.lookT = g.eatLook((b % 2 ? 1 : -1) * 0.25);
          if (Math.sin(ph) > 0.95 && Math.random() < 0.3) Snd('chew');
        }));
      })(b);
    }
    steps.push(call(function () { f.state = 'gone'; o.jawT = 0; o.headNod = 0; o.tiltT = 0; o.setHands('face'); Snd('lick'); }));
    steps.push(during(0.9, function () { o.squint = 1; }));
    steps.push(call(function () { o.setHands('hang'); o.squint = 0; o.lookT = V.copy(W.EYE); Snd('squeak', 1.15); o.jawT = 0.3; g.eaten = (g.eaten || 0) + 1; }));
    steps.push(wait(0.14));
    steps.push(call(function () { o.jawT = 0; o.treadH = 0.035; if (o.mode === 'path') { o.treadT = 0; g.swimUntil = Math.max(g.swimUntil, g.t + 2.5); } }));
    steps.push(wait(0.35));
    return steps;
  };
  P.holdPoint = function () {
    var o = this.o, n = o.nodes;
    var xs = V.norm(V.sub(n[5], n[4])), vent = V.scale(o.pose.dorsalC, -1);
    return V.add(V.addS(n[4], vent, 0.105), V.scale(xs, 0.03));
  };
  P.fishAxis = function () {
    var o = this.o, hm = o.world[A.OtterModel.B.HEAD];
    var hf = [hm[0], hm[1], hm[2]], hu = [hm[4], hm[5], hm[6]];
    return V.norm(V.add(V.scale(hu, 0.8), V.scale(hf, -0.5)));
  };
  P.mouthHold = function () { return V.addS(this.o.mouthPos, this.fishAxis(), -0.04); };
  P.eatLook = function (side) {
    var o = this.o, f = o.face(), r = o.right();
    return V.add(V.add(o.headPos, V.scale(f, 0.6)), V.add(V.scale(r, side), [0, -0.12, 0]));
  };

  // swimming session; entry: 'slide' | 'dive' | 'in'
  P.seqSlide = function () {
    var g = this, o = g.o;
    var steps = [
      call(function () { o.uprT = 0; o.setHands('foot'); o.goTo(-0.62, -0.42, { speed: 0.95 }); g.closeUp = 0; }),
      until(function () { return !o.goal; }),
      call(function () { o.goTo(-1.10, -0.745, { speed: 0.85, faceYaw: 1.5 }); }),
      until(function () { return !o.goal; }),
      call(function () {
        var pts = [], i;
        var s0 = W.slideAt(0.04);
        pts.push({ p: [s0[0], s0[1] + 0.03, s0[2] + 0.01], v: 0.5, turn: 8, r: 0.05 });
        for (i = 1; i <= 12; i++) {
          var u = i / 12, sp = W.slideAt(u);
          pts.push({ p: [sp[0], sp[1] - W.SLIDE_R + 0.062, sp[2]], v: 0.55 + 1.75 * u, turn: 14, r: 0.07 });
        }
        var e = W.slideAt(1), e2 = W.slideAt(0.96), d = V.norm(V.sub(e, e2));
        pts.push({ p: [e[0] + d[0] * 0.26, -0.06, e[2] + d[2] * 0.26], v: 2.3, turn: 9, r: 0.09, on: function () { g.splashAt([e[0] + d[0] * 0.24, 0, e[2] + d[2] * 0.24], 2.4); } });
        pts.push({ p: [1.02, -0.30, -0.02], v: 1.5, turn: 5, r: 0.12 });
        o.followPath(pts, null); o.path.tuck = true;
        g.seqName = 'slide'; Snd('slide');
      }),
      until(function () {
        // spray off the wet chute while it rides
        if (o.path && o.hp[1] > 0.03 && Math.random() < 0.5) FX.drop(V.add(o.nodes[3], [0, -0.03, 0]), [(Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 0.5, 0.3 + Math.random() * 0.4], 0.004 + Math.random() * 0.004);
        return !o.path;
      }),
      call(function () { g.startSwim(g.swims === 0 ? 7.6 : 8.5); })
    ];
    return steps;
  };
  P.seqDive = function (tx, tz, swimFor) {
    var g = this, o = g.o;
    var z0 = A.clamp(tz === undefined ? 0.18 : tz, -0.25, 0.36);
    return [
      call(function () { o.uprT = 0; o.setHands('foot'); o.goTo(-0.02, z0, { speed: 0.95, faceYaw: 1.57 }); g.closeUp = 0; }),
      until(function () { return !o.goal; }),
      call(function () {
        o.followPath([
          { p: [0.20, 0.13, z0], v: 0.9, turn: 9, r: 0.05 },
          { p: [0.40, -0.04, z0], v: 1.4, turn: 9, r: 0.07, on: function () { g.splashAt([0.40, 0, z0], 1.3); } },
          { p: [0.66, -0.26, z0 * 0.6], v: 1.2, turn: 6, r: 0.1 }
        ], null);
        g.seqName = 'dive';
      }),
      until(function () { return !o.path; }),
      call(function () { g.startSwim(swimFor || 7); })
    ];
  };
  P.startSwim = function (dur) {
    var g = this;
    g.swimUntil = g.t + dur; g.swimTgtT = 0; g.swims++;
    g.spinAt = g.t + 1.1;      // the first twirl comes soon after it is in
    g.where = 'water';
  };
  P.splashAt = function (p, power) {
    FX.splash(p, power); Snd('splash', power);
    // the biggest splashes throw a few beads onto the acrylic
    if (power > 1.8) for (var i = 0; i < 7; i++) FX.glassDrop(p[0] + (Math.random() - 0.5) * 0.9, 0.05 + Math.random() * 0.45, 0.003 + Math.random() * 0.004);
  };
  P.seqExit = function () {
    var g = this, o = g.o;
    var z0 = 0.2;
    return [
      call(function () { o.treadT = 0; o.swimTo([0.50, -0.10, z0], 0.95); }),
      until(function (s) { return V.dist(o.hp, [0.50, -0.10, z0]) < 0.12 || s.t > 4; }),
      call(function () {
        o.followPath([
          { p: [0.30, 0.02, z0], v: 0.75, turn: 8, r: 0.05 },
          { p: [0.12, 0.125, z0], v: 0.7, turn: 8, r: 0.05 },
          { p: [-0.06, 0.20, z0 + 0.01], v: 0.6, turn: 8, r: 0.05 }
        ], null);
        Snd('slosh');
        FX.ripple(0.22, z0, 0.9);
      }),
      until(function () { return !o.path; }),
      call(function () { o.exitPath(); g.where = 'land'; g.needShake = true; g.dripT = 6; })
    ];
  };
  // THE moment: soaked and skinny → shake → enormous fluff
  P.seqShake = function () {
    var g = this, o = g.o;
    return [
      call(function () { o.uprT = 0; o.setHands('foot'); o.goTo(W.STAGE[0], W.STAGE[1] + 0.02, { speed: 0.7, faceYaw: 0.95 }); g.closeUp = 30; o.lookT = V.copy(W.EYE); }),
      until(function () { return !o.goal; }),
      wait(1.9),
      call(function () { o.crouchT = 1; o.lookT = V.add(o.headPos, V.add(V.scale(o.face(), 0.5), [0, -0.1, 0])); o.squint = 1; }),
      wait(0.28),
      call(function () { o.crouchT = 0.3; o.startShake(1.6); Snd('shake', 1.6); g.shakeGlass = 0; }),
      until(function () {
        var amp = o.shakeAmp;
        if (o.shake) {
          var k = o.shake.t / o.shake.dur;
          o.wet = Math.min(o.wet, A.mix(1.0, 0.10, A.smooth(0.15, 0.95, k)));
          // water whips off tangentially all along the body
          var n = Math.floor(7 * amp + Math.random());
          for (var i = 0; i < n; i++) {
            var ni = Math.floor(Math.random() * 8), c = o.nodes[ni];
            var ax = V.norm(V.sub(o.nodes[Math.min(7, ni + 1)], o.nodes[Math.max(0, ni - 1)]));
            var a = Math.random() * 6.283;
            var rad = V.rot(V.orth([0, 1, 0], ax), ax, a);
            var sp = 1.0 + Math.random() * 1.9;
            var vel = V.add(V.scale(rad, sp), [0, 0.5, 0]);
            FX.drop(V.addS(c, rad, 0.06), vel, 0.0025 + Math.random() * 0.0055);
          }
          // and a good many land on the glass in front of us
          g.shakeGlass += amp * 0.9;
          while (g.shakeGlass > 1) {
            g.shakeGlass -= 1;
            FX.glassDrop(o.nodes[4][0] + (Math.random() - 0.5) * 1.1, o.nodes[4][1] + (Math.random() - 0.35) * 0.6, 0.0025 + Math.random() * Math.random() * 0.0065);
          }
          S.wetSpot = [o.root[0] + o.face()[0] * 0.13, o.root[1] + o.face()[2] * 0.13, 0.42, 1];
        }
        return !o.shake;
      }),
      call(function () { o.fluff = 3.4; o.wet = 0.06; o.crouchT = 0; o.squint = 0; g.needShake = false; g.shakes++; g.dripT = 0; Snd('poof'); }),
      wait(0.25),
      call(function () { o.uprT = 1; o.setHands('hang'); o.lookT = V.copy(W.EYE); o.goTo(o.root[0], o.root[1], { faceYaw: g.faceCamYawAt(o.root[0], o.root[1]) }); }),
      wait(0.7),
      call(function () { Snd('squeak', 1.25); o.jawT = 0.4; o.setHands('banzai'); }),
      wait(0.18), call(function () { o.jawT = 0; }),
      wait(0.8), call(function () { o.setHands('hang'); g.closeUp = 4.5; g.nextSwimAt = g.t + 40 + Math.random() * 25; })
    ];
  };
  P.seqPebble = function (pb) {
    var g = this, o = g.o;
    return [
      call(function () { o.uprT = 0; o.setHands('foot'); var a = Math.atan2(W.EYE[0] - pb.p[0], W.EYE[2] - pb.p[2]); o.goTo(pb.p[0] - 0.02, pb.p[2] - 0.13, { speed: 0.8, faceYaw: 0.1, stopDist: 0.04 }); o.lookT = V.copy(pb.p); }),
      until(function (s) { return !o.goal || s.t > 5; }),
      call(function () { o.uprT = 1; o.setHands('hold', g.holdPoint(), pb.r[2]); pb.held = true; Snd('pebble'); g.closeUp = 7; }),
      during(4.6, function (k, dt) {
        var hp = g.holdPoint();
        var tt = k * 4.6;
        // roll it between the palms, with tiny tosses now and then
        var toss = Math.max(0, Math.sin(tt * 5.2)) * (Math.sin(tt * 1.3) > 0.2 ? 0.028 : 0.006);
        o.hands.mode = 'rub'; o.hands.point = hp; o.hands.radius = pb.r[2];
        pb.p = A.dampV(pb.p, V.add(hp, [0, toss, 0]), 30, dt);
        pb.rot += dt * 9;
        o.lookT = k < 0.75 ? V.copy(pb.p) : V.copy(W.EYE);
        if (Math.sin(tt * 5.2) > 0.97 && Math.random() < 0.25) Snd('pebble');
      }),
      call(function () {
        pb.held = false; pb.v = [0, 0.4, 0.35]; o.setHands('hang'); Snd('squeak', 0.95); o.jawT = 0.3;
      }),
      wait(0.15), call(function () { o.jawT = 0; })
    ];
  };
  P.seqTapReact = function () {
    var g = this, o = g.o, kind = Math.floor(Math.random() * 3);
    var steps = [call(function () { o.lookT = V.copy(W.EYE); Snd('squeak', 0.9 + Math.random() * 0.4); o.jawT = 0.38; if (o.mode === 'land') { o.uprT = 1; } })];
    if (kind === 0) steps.push(call(function () { o.setHands('banzai'); }));
    else if (kind === 1) steps.push(call(function () { o.tiltT = (Math.random() < 0.5 ? -1 : 1) * 0.5; if (o.hands.mode === 'foot') o.setHands('hang'); }));
    else steps.push(call(function () { o.setHands('face'); o.squint = 1; }));
    steps.push(wait(0.15)); steps.push(call(function () { o.jawT = 0; }));
    steps.push(wait(0.75));
    steps.push(call(function () { o.tiltT = 0; o.squint = 0; o.setHands('hang'); }));
    return steps;
  };
  P.seqGoSniff = function (x, z) {
    var g = this, o = g.o;
    return [
      call(function () { o.uprT = 0; o.setHands('foot'); o.goTo(x, z, { speed: 0.85, stopDist: 0.1 }); o.lookT = [x, S.terrainH(x, z), z]; }),
      until(function (s) { return !o.goal || s.t > 4; }),
      call(function () { o.stop(); o.fanT = 1; Snd('sniff'); }),
      during(0.9, function (k) { o.headNod = Math.sin(k * 40) * 0.05; }),
      call(function () { o.headNod = 0; o.fanT = 0; o.lookT = V.copy(W.EYE); })
    ];
  };
  // fetch a fish lying on the ground
  P.seqFetchLand = function (f) {
    var g = this, o = g.o;
    return [
      call(function () { o.uprT = 0; o.setHands('foot'); o.goTo(f.p[0] - 0.05, f.p[2] - 0.12, { speed: 0.95, stopDist: 0.05, faceYaw: 0.1 }); o.lookT = V.copy(f.p); }),
      until(function (s) { return !o.goal || s.t > 5; }),
      call(function () { f.state = 'held'; g.setSeq('eat', g.seqEat(f)); })
    ];
  };

  // ---------------- per-frame brain ----------------
  P.update = function (dt, t) {
    var g = this, o = g.o;
    g.t = t;
    g.where = o.mode === 'path' ? 'water' : 'land';
    // run sequence
    if (g.seq) {
      var s = g.seq, guard = 0;
      while (g.seq === s && s.i < s.steps.length && guard++ < 8) {
        s.t += guard === 1 ? dt : 0;
        if (s.steps[s.i](dt, g, s)) { s.i++; s.t = 0; } else break;
      }
      if (g.seq === s && s.i >= s.steps.length) { g.seq = null; g.seqName = ''; }
    }
    if (!g.seq) g.decide(dt);
    g.updateFish(dt);
    g.updatePebbles(dt);
    g.ambient(dt);
    g.frameCam(dt, false);
    // consume otter events
    for (var i = 0; i < o.events.length; i++) {
      var e = o.events[i];
      if (e.type === 'step') { Snd('step', o.wet > 0.4 ? 1 : 0); if (o.wet > 0.5 && Math.random() < 0.5) FX.drop(V.add(e.p, [0, 0.02, 0]), [(Math.random() - 0.5) * 0.4, 0.5, (Math.random() - 0.5) * 0.4], 0.004); }
    }
    o.events.length = 0;
  };

  P.freeFish = function () {
    for (var i = 0; i < this.fishes.length; i++) { var f = this.fishes[i]; if (f.state === 'ground' || f.state === 'sink') return f; }
    return null;
  };

  P.decide = function (dt) {
    var g = this, o = g.o, f;
    if (g.where === 'water') { g.swimTick(dt); return; }
    // --- on land ---
    f = g.freeFish();
    if (g.needShake && !g.drag) { g.setSeq('shake', g.seqShake()); return; }
    // the favourite stone: found, juggled and pocketed early on
    if (g.favDecide(f)) return;
    // however busy the feeding gets, the first slide-and-swim happens early
    if (g.shakes === 0 && g.swims === 0 && g.t > 27 && !g.drag) { g.nextSwimAt = g.t + 999; g.setSeq('slide', g.seqSlide()); return; }
    if (f && !g.drag) {
      if (f.state === 'ground') g.setSeq('fetch', g.seqFetchLand(f));
      else g.setSeq('dive', g.seqDive(f.p[0], f.p[2], 6));
      return;
    }
    if (g.drag) { g.begTick(dt); return; }
    g.begging = false;
    if (g.t > g.nextSwimAt) {
      g.nextSwimAt = g.t + 999;
      if (g.swims === 0) g.setSeq('slide', g.seqSlide());
      else if (Math.random() < 0.5) g.setSeq('slide', g.seqSlide());
      else g.setSeq('dive', g.seqDive(undefined, (Math.random() - 0.3) * 0.5, 7));
      return;
    }
    g.idleTick(dt);
  };

  P.idleTick = function (dt) {
    var g = this, o = g.o;
    g.idleT += dt; g.lookTimer -= dt;
    // drift back to the front where the child is
    var dStage = Math.hypot(o.root[0] - W.STAGE[0], o.root[1] - W.STAGE[1]);
    if (!o.goal && dStage > 0.38) { g.setSeq('front', g.seqComeFront()); return; }
    if (g.lookTimer < 0) {
      var r = Math.random();
      if (r < 0.5) o.lookT = [W.EYE[0] + (Math.random() - 0.5) * 0.5, W.EYE[1] + (Math.random() - 0.5) * 0.3, W.EYE[2]];
      else if (r < 0.7) o.lookT = [-1.3, -0.2, 2.6];            // the bucket
      else o.lookT = [o.root[0] + (Math.random() - 0.5) * 2.5, 0.1 + Math.random() * 0.5, o.root[1] + 0.5 + Math.random()];
      o.lookW = 34;
      g.lookTimer = 0.5 + Math.random() * 2.2;
      if (Math.random() < 0.3) { o.fanT = 1; setTimeout(function () { o.fanT = 0; }, 400); }
    }
    if (g.idleT > g.idleNext) {
      g.idleT = 0; g.idleNext = 3 + Math.random() * 4;
      var k = Math.random();
      if (k < 0.22) { o.uprT = o.uprT > 0.5 ? 0 : 1; o.setHands(o.uprT > 0.5 ? 'hang' : 'foot'); }
      else if (k < 0.40) { o.tiltT = (Math.random() < 0.5 ? -1 : 1) * 0.4; setTimeout(function () { o.tiltT = 0; }, 900); Snd('squeak', 0.9 + Math.random() * 0.3); o.jawT = 0.3; setTimeout(function () { o.jawT = 0; }, 150); }
      else if (k < 0.64 && !g.pointer.down) { g.favIdle(); }
      else if (k < 0.78) { g.setSeq('sniff', g.seqGoSniff(W.STAGE[0] + (Math.random() - 0.5) * 0.5, W.STAGE[1] - Math.random() * 0.25)); }
      else { o.uprT = 1; o.setHands(Math.random() < 0.5 ? 'face' : 'hang'); if (o.hands.mode === 'face') { o.squint = 1; setTimeout(function () { o.setHands('hang'); o.squint = 0; }, 1100); } }
    }
  };

  // a fish is being offered: come close, stand tall, reach for it
  P.begTick = function (dt) {
    var g = this, o = g.o, f = g.drag;
    if (!g.begging) { g.begging = true; Snd('squeak', 1.1); o.jawT = 0.3; setTimeout(function () { o.jawT = 0; }, 140); }
    var tx = A.clamp(g.dragWorld ? g.dragWorld[0] : W.STAGE[0], -1.0, -0.12);
    var d = Math.hypot(o.root[0] - tx, o.root[1] - 0.3);
    if (d > 0.22) { o.uprT = 0; o.setHands('foot'); if (!o.goal || Math.abs(o.goal.x - tx) > 0.12) o.goTo(tx, 0.3, { speed: 1.0, stopDist: 0.12 }); }
    else {
      o.stop();
      var want = Math.atan2(f.wp[0] - o.root[0], f.wp[2] - o.root[1]);
      var dy = want - o.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      o.yaw += A.clamp(dy, -1, 1) * Math.min(1, dt * 5);
      o.uprT = 1; o.leanT = 0.12;
      if (o.hands.mode !== 'reach') o.setHands('reach', V.copy(f.wp));
      o.hands.point = V.copy(f.wp);
    }
    o.lookT = V.copy(f.wp); o.lookW = 30;
    g.closeUp = 0;
  };

  // corkscrew play: a few quick rolls in a row while it swims along the glass, shedding a spiral of bubbles
  P.startSpin = function (turns) {
    var g = this, o = g.o;
    if (g.spin || o.mode !== 'path' || o.path || o.tread.x > 0.3) return false;
    var dirX = o.hp[0] < 0.9 ? 1 : -1;
    if (Math.abs(o.hv[0]) > 0.25) {
      // keep going the way it is heading while there is room
      var ahead = o.hv[0] > 0 ? 1 : -1;
      if ((ahead > 0 && o.hp[0] < 1.05) || (ahead < 0 && o.hp[0] > 0.75)) dirX = ahead;
    }
    g.spin = { t: 0, dur: 0.70 * turns, turns: turns, dir: Math.random() < 0.5 ? 1 : -1, r0: o.rollT, dirX: dirX, bub: 0, n: 0 };
    o.treadT = 0;
    Snd('swirl');
    return true;
  };
  P.spinTick = function (dt) {
    var g = this, o = g.o, sp = g.spin, n = o.nodes;
    sp.t += dt;
    var k = A.sat(sp.t / sp.dur), e = k * k * (3 - 2 * k), w = Math.sin(Math.PI * k);
    o.rollT = sp.r0 + sp.dir * 2 * Math.PI * sp.turns * e;
    o.cork = w;                                   // the body bows a little, so the roll reads as a corkscrew
    // along the glass at mid-depth, turning back at the ends of the pool
    if ((sp.dirX > 0 && o.hp[0] > 1.32) || (sp.dirX < 0 && o.hp[0] < 0.52)) sp.dirX = -sp.dirX;
    o.swimTo([A.clamp(o.hp[0] + sp.dirX * 0.5, 0.45, 1.42), -0.25, 0.05], 0.66);
    // two streams of bubbles leave opposite sides of the coat and are wound into a double spiral
    var trav = V.norm(V.sub(n[6], n[2])), side = V.orth([0, 1, 0], trav, [0, 0, 1]);
    sp.bub += dt * 150 * w;
    while (sp.bub > 1) {
      sp.bub -= 1; sp.n++;
      var ni = 1 + (sp.n % 5), a = o.roll.x + (sp.n % 2) * Math.PI;
      FX.bubble(V.addS(n[ni], V.rot(side, trav, a), 0.05), 0.0035 + Math.random() * 0.004);
    }
    o.lookT = V.addS(o.hp, trav, 0.5);
    if (k >= 1) g.endSpin();
  };
  // stop on a whole number of turns, belly down again
  P.endSpin = function () {
    var g = this, o = g.o, sp = g.spin;
    if (!sp) return;
    var k = A.sat(sp.t / sp.dur), e = k * k * (3 - 2 * k);
    o.rollT = sp.r0 + sp.dir * 2 * Math.PI * Math.round(sp.turns * e);
    g.spin = null; o.cork = 0; g.spinAt = g.t + 3.4 + Math.random() * 3; g.spins = (g.spins || 0) + 1;
  };

  P.swimTick = function (dt) {
    var g = this, o = g.o, f = g.freeFish();
    if (g.spin && (f || g.drag)) g.endSpin();
    // the stone has not been shown yet and time is getting on: out of the water, whatever else is going on
    if (g.jug.seen < 3.5 && g.t > 20) { g.setSeq('exit', g.seqExit()); return; }
    // a fish in the water: go get it
    if (f && f.state === 'sink') {
      o.treadT = 0;
      o.swimTo(V.copy(f.p), 1.25);
      if (V.dist(o.mouthPos, f.p) < 0.085 || V.dist(o.hp, f.p) < 0.09) {
        f.state = 'mouth'; Snd('gulp');
        g.setSeq('eat', g.seqEatWater(f));
      }
      return;
    }
    if (f && f.state === 'ground') { g.setSeq('exit', g.seqExit()); return; }
    if (g.drag) {
      // come up near the glass under the offered fish and tread water
      var tx = A.clamp(g.dragWorld ? g.dragWorld[0] : 0.7, 0.4, 1.45);
      var tp = [tx, -0.01, 0.40];
      if (V.dist(o.hp, tp) > 0.15) { o.treadT = 0; o.swimTo(tp, 1.1); }
      else { o.swimTo(tp, 0.3); o.treadT = 1; o.treadYaw = Math.atan2(W.EYE[0] - o.hp[0], W.EYE[2] - o.hp[2]); if (o.hands.mode !== 'reach') o.setHands('reach', V.copy(g.drag.wp)); o.hands.point = V.copy(g.drag.wp); }
      o.lookT = V.copy(g.drag.wp);
      g.swimUntil = Math.max(g.swimUntil, g.t + 2);
      return;
    }
    if (o.hands.mode !== 'foot') o.setHands('foot');
    o.treadT = 0;
    if (g.spin) { g.spinTick(dt); return; }
    if (g.t > g.swimUntil && !g.pointer.water) { g.setSeq('exit', g.seqExit()); return; }
    if (g.t > g.spinAt && !g.pointer.water && g.swimUntil - g.t > 2.4) {
      // a twirl is due: get under first, then go
      if (o.hp[1] < -0.15) { if (g.startSpin(3)) return; }
      else { o.swimTo([A.clamp(o.hp[0] + (o.hp[0] < 0.9 ? 0.3 : -0.3), 0.45, 1.42), -0.27, 0.05], 1.0); o.lookT = V.copy(o.swimT); return; }
    }
    // finger in the water: chase it like otters chase a hand on the glass
    if (g.pointer.down && g.pointer.water && g.pointer.wp) {
      o.swimTo(g.pointer.wp, 1.45);
      g.swimUntil = Math.max(g.swimUntil, g.t + 3);
    } else {
      g.swimTgtT -= dt;
      if (g.swimTgtT < 0 || (o.swimT && V.dist(o.hp, o.swimT) < 0.14)) {
        g.swimTgtT = 1.1 + Math.random() * 1.4;
        var tp2 = [A.mix(0.45, 1.45, Math.random()), A.mix(-0.44, -0.07, Math.random()), A.mix(-0.45, 0.42, Math.pow(Math.random(), 0.6))];
        o.swimTo(tp2, 0.95 + Math.random() * 0.45);
        if (Math.random() < 0.28) { o.rollT += (Math.random() < 0.5 ? 1 : -1) * Math.PI * 2; }
      }
    }
    o.lookT = V.addS(o.hp, V.norm(o.hv[0] || o.hv[2] ? o.hv : [1, 0, 0]), 0.5);
  };
  P.seqEatWater = function (f) {
    var g = this, o = g.o;
    var tp = [A.clamp(o.hp[0], 0.45, 1.35), -0.01, 0.38];
    var pre = [
      call(function () { o.swimTo(tp, 1.0); o.treadT = 0; }),
      until(function (s) { return V.dist(o.hp, tp) < 0.14 || s.t > 3; }),
      call(function () { o.swimTo(tp, 0.25); o.treadT = 1; o.treadYaw = Math.atan2(W.EYE[0] - o.hp[0], W.EYE[2] - o.hp[2]); FX.ripple(tp[0], tp[2], 0.7); Snd('slosh'); }),
      wait(0.7),
      call(function () { f.state = 'held'; })
    ];
    return pre.concat(g.seqEat(f));
  };

  // ---------------- props ----------------
  P.updateFish = function (dt) {
    var g = this, o = g.o, i;
    for (i = g.fishes.length - 1; i >= 0; i--) {
      var f = g.fishes[i];
      f.age += dt;
      if (f.state === 'fly') {
        f.ft += dt / f.dur;
        var k = A.sat(f.ft);
        var tgt = f.toHands ? g.holdPoint() : f.to;
        f.p = V.lerp(f.from, tgt, k); f.p[1] += 4 * f.arc * k * (1 - k);
        f.spin += dt * 9;
        f.fwd = V.norm([Math.cos(f.spin), Math.sin(f.spin) * 0.6, 0.3]); f.up = [0, 0, 1];
        if (k >= 1) {
          if (f.toHands) { f.state = 'held'; }
          else if (f.toWater) { f.state = 'sink'; g.splashAt([f.p[0], 0, f.p[2]], 0.45); f.v = [0, -0.35, 0]; }
          else { f.state = 'ground'; f.p[1] = S.terrainH(f.p[0], f.p[2]) + 0.012; f.fwd = V.norm([Math.cos(f.spin), 0, Math.sin(f.spin)]); f.up = [0, 0.3, 1]; Snd('pat'); }
        }
      } else if (f.state === 'sink') {
        var gy = W.groundY(f.p[0], f.p[2]) + 0.02;
        f.v[1] = A.damp(f.v[1], -0.16, 3, dt);
        f.p[1] = Math.max(gy, f.p[1] + f.v[1] * dt);
        f.p[0] += Math.sin(f.age * 3.1) * 0.03 * dt;
        var wob = Math.sin(f.age * 2.6) * 0.5;
        f.fwd = V.norm([Math.cos(wob + f.spin), -0.25, Math.sin(wob + f.spin)]); f.up = V.norm([0, 0.5, 0.9]);
        if (f.p[1] > gy + 0.01 && Math.random() < dt * 3) FX.bubble(f.p, 0.002);
      } else if (f.state === 'mouth') {
        f.p = V.copy(o.mouthPos); f.fwd = o.right(); f.up = [0, 1, 0];
      } else if (f.state === 'held') {
        var ax = g.fishAxis();
        if (f.atMouth) {
          // the bitten end stays at the lips while the rest is fed upward by the hands
          var cutX = f.bite > 0 ? (0.5 - f.bite) : 0.5;
          f.p = A.dampV(f.p, V.addS(o.mouthPos, ax, -cutX * FISH_L + 0.004), 26, dt);
          f.fwd = V.norm(A.dampV(f.fwd, ax, 16, dt)); f.up = o.right();
        } else {
          f.p = A.dampV(f.p, g.holdPoint(), 26, dt);
          f.fwd = V.norm(A.dampV(f.fwd, V.norm(V.add(ax, V.scale(o.right(), 0.4))), 12, dt)); f.up = V.add(o.right(), [0, -0.4, 0]);
        }
      } else if (f.state === 'gone') { g.fishes.splice(i, 1); }
    }
  };
  P.updatePebbles = function (dt) {
    this.pebbles.forEach(function (pb) {
      if (pb.held || !pb.v) return;
      pb.v[1] -= 6 * dt;
      pb.p = V.addS(pb.p, pb.v, dt);
      var gy = S.terrainH(pb.p[0], pb.p[2]) + pb.r[1] * 0.8;
      if (pb.p[1] < gy) { pb.p[1] = gy; if (Math.abs(pb.v[1]) > 0.5) Snd('pebble'); pb.v = Math.abs(pb.v[1]) > 0.4 ? [pb.v[0] * 0.4, -pb.v[1] * 0.3, pb.v[2] * 0.4] : null; }
    });
  };

  // little continuous details: bubbles off the coat, drips, wet sand, bucket attract
  P.ambient = function (dt) {
    var g = this, o = g.o, i;
    if (o.submerged > 0.5) {
      var sp = V.len(o.hv);
      var n = sp * 22 * dt + (o.fluffStream || 0);
      o.fluffStream = n - Math.floor(n);
      for (i = 0; i < Math.floor(n); i++) {
        var ni = Math.floor(Math.random() * 7);
        FX.bubble(V.add(o.nodes[ni], [(Math.random() - 0.5) * 0.08, 0.03 + Math.random() * 0.03, (Math.random() - 0.5) * 0.08]));
      }
      if (o.headUnder && Math.random() < dt * 2.5) FX.bubble(o.nosePos, 0.005);
    }
    // surface breaks → ripples
    var hy = o.nodes[7][1];
    if (o.mode === 'path' && W.isWater(o.hp[0], o.hp[2])) {
      if (g.prevHy !== undefined && ((g.prevHy < 0) !== (hy < 0))) { FX.ripple(o.hp[0], o.hp[2], 0.8); if (V.len(o.hv) > 0.9) { FX.splash([o.hp[0], 0, o.hp[2]], 0.35); Snd('plop'); } }
      if (o.tread.x > 0.5 && Math.random() < dt * 1.5) FX.ripple(o.hp[0], o.hp[2], 0.3);
    }
    g.prevHy = hy;
    // dripping after a swim
    if (g.dripT > 0 && o.mode === 'land') {
      g.dripT -= dt;
      if (Math.random() < dt * 22 * o.wet) {
        var c = o.nodes[Math.floor(Math.random() * 8)];
        FX.drop([c[0] + (Math.random() - 0.5) * 0.08, c[1] - 0.04, c[2] + (Math.random() - 0.5) * 0.08], [0, -0.1, 0], 0.004 + Math.random() * 0.004);
      }
      S.wetSpot[0] = A.damp(S.wetSpot[0], o.root[0], 2, dt); S.wetSpot[1] = A.damp(S.wetSpot[1], o.root[1], 2, dt);
      S.wetSpot[2] = 0.22; S.wetSpot[3] = Math.max(S.wetSpot[3], 0.8);
    }
    S.wetSpot[3] = Math.max(0, S.wetSpot[3] - dt * 0.03);
    // bucket: the fish on top flips now and then to invite a touch
    g.attractT -= dt;
    if (g.attractT < 0) { g.attractT = 5 + Math.random() * 4; g.bucketHop = 1; }
    g.bucketHop = Math.max(0, g.bucketHop - dt * 1.6);
    g.bucketWiggle = Math.max(0, g.bucketWiggle - dt * 2.5);
    if (g.closeUp > 0) g.closeUp -= dt;
  };

  // ---------------- camera framing ----------------
  P.frameCam = function (dt, snap) {
    var g = this, o = g.o, cam = g.cam;
    var c, h, n = o.nodes;
    var gy = W.groundY(o.root[0], o.root[1]);
    var fc = g.favFrame();
    if (fc) { c = fc.c; h = fc.h; }
    else if (g.seqName === 'slide' && (o.mode !== 'path' || o.hp[1] > 0.02)) {
      // the whole chute, top to splash
      c = [-0.10, 0.24, -0.3]; h = 1.16;
    } else if (g.seqName === 'exit' && o.path) {
      // climbing out: keep both the shore and the place it is heading for in view
      c = [A.clamp(n[4][0] - 0.12, -0.3, 0.5), 0.10, 0.1]; h = 0.92;
    } else if (g.where === 'water' || g.seqName === 'dive') {
      c = [A.clamp(n[4][0] * 0.55 + 0.32, 0.25, 0.95), -0.12, 0]; h = 1.0;
      if (o.tread.x > 0.5) { c = [n[5][0], -0.06, n[5][2]]; h = 0.62; }
      else if (g.spin) { c = [A.clamp(n[4][0], 0.5, 1.2), -0.20, 0]; h = 0.84; }
    } else if (g.seqName === 'eat') {
      // close on the face and the busy hands
      c = V.lerp(n[4], n[7], 0.5); h = 0.44;
    } else if (g.seqName === 'pebble' && o.upr.x > 0.5) {
      c = V.lerp(n[4], n[7], 0.35); h = 0.50;
    } else if (g.closeUp > 0 && !g.drag) {
      c = [o.root[0] + 0.01, gy + 0.245, o.root[1]]; h = 0.70;
    } else {
      c = [A.clamp(o.root[0] * 0.8 - 0.02, -0.9, 0.0), 0.285, o.root[1]]; h = 0.84;
    }
    cam.frame(c, h, snap);
  };

  // ---------------- input ----------------
  P.bindInput = function () {
    var g = this, cv = g.canvas;
    function pos(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function down(e) {
      e.preventDefault();
      if (g.pointer.down) return;
      var p = pos(e);
      if (A.Audio) A.Audio.unlock();
      g.started = true; g.lastInput = g.t;
      g.pointer.down = true; g.pointer.id = e.pointerId; g.pointer.x = g.pointer.sx = p[0]; g.pointer.y = g.pointer.sy = p[1]; g.pointer.t0 = g.t; g.pointer.moved = false; g.pointer.water = false;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (g.inBucket(p[0], p[1])) { g.startDrag(p[0], p[1]); return; }
      var hit = g.pick(p[0], p[1]);
      g.pointer.hit = hit;
      if (hit.kind === 'water') { g.pointer.water = true; g.pointer.wp = hit.p; g.touchWater(hit, true); }
    }
    function move(e) {
      if (!g.pointer.down || e.pointerId !== g.pointer.id) return;
      e.preventDefault();
      var p = pos(e);
      g.pointer.x = p[0]; g.pointer.y = p[1];
      if (Math.hypot(p[0] - g.pointer.sx, p[1] - g.pointer.sy) > 14) g.pointer.moved = true;
      if (g.drag) { g.moveDrag(p[0], p[1]); return; }
      if (g.pointer.water) {
        var hit = g.pick(p[0], p[1]);
        if (hit.kind === 'water') { g.pointer.wp = hit.p; if (Math.random() < 0.15) FX.ripple(hit.p[0], hit.p[2], 0.25); }
      } else {
        // the otter watches the finger
        var ray = A.screenRay(p[0], p[1]);
        if (!g.busyHard()) { g.o.lookT = V.addS(ray.o, ray.d, 2.6); g.lookTimer = 1.2; }
      }
    }
    function up(e) {
      if (!g.pointer.down || (e.pointerId !== undefined && e.pointerId !== g.pointer.id)) return;
      e.preventDefault();
      var p = [g.pointer.x, g.pointer.y];
      g.pointer.down = false;
      if (g.drag) { g.endDrag(p[0], p[1]); return; }
      if (g.pointer.water) { g.pointer.water = false; return; }
      if (!g.pointer.moved || g.t - g.pointer.t0 < 0.35) g.tap(g.pointer.hit || g.pick(p[0], p[1]));
    }
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    document.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  };

  P.inBucket = function (x, y) {
    var w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return x < w * 0.27 && y > h * 0.62;
  };

  // what is under the finger?
  P.pick = function (sx, sy) {
    var g = this, o = g.o, ray = A.screenRay(sx, sy), i;
    function distRay(p) { var d = V.sub(p, ray.o), t = V.dot(d, ray.d); return { d: V.dist(V.addS(ray.o, ray.d, t), p), t: t }; }
    // otter
    var bestI = -1, bestD = 0.10 + (o.fluff - 1) * 0.02;
    for (i = 0; i < 8; i += 1) { var dr = distRay(o.nodes[i]); if (dr.d < bestD) { bestD = dr.d; bestI = i; } }
    if (bestI >= 0) return { kind: 'otter', p: o.nodes[bestI], i: bestI };
    // the favourite stone, while it lies on the sand
    if (g.fav.mode === 'ground' && distRay(g.fav.p).d < 0.075) return { kind: 'fav' };
    // pebbles
    for (i = 0; i < g.pebbles.length; i++) { if (!g.pebbles[i].held && distRay(g.pebbles[i].p).d < 0.065) return { kind: 'pebble', pb: g.pebbles[i] }; }
    // slide
    for (i = 1; i <= 10; i++) { if (distRay(W.slideAt(i / 10)).d < 0.12) return { kind: 'slide' }; }
    // water through the front acrylic, or the surface from above
    var tg = (W.GLASS_Z - ray.o[2]) / ray.d[2];
    var gp = V.addS(ray.o, ray.d, tg);
    if (gp[0] > W.POOL_X0 + 0.03 && gp[1] < 0 && gp[1] > W.FLOOR_Y - 0.05) {
      var tin = (0.12 - ray.o[2]) / ray.d[2], ip = V.addS(ray.o, ray.d, tin);
      ip[0] = A.clamp(ip[0], 0.3, W.POOL_X1 - 0.25);
      ip[1] = A.clamp(ip[1], W.groundY(ip[0], ip[2]) + 0.08, -0.05);
      return { kind: 'water', p: ip, sx: gp[0] };
    }
    var ts = (0 - ray.o[1]) / ray.d[1];
    if (ts > 0) {
      var sp = V.addS(ray.o, ray.d, ts);
      if (sp[2] < W.GLASS_Z && sp[2] > W.BACK_Z + 0.1 && W.isWater(sp[0], sp[2]) && sp[0] < W.POOL_X1) {
        return { kind: 'water', p: [A.clamp(sp[0], 0.3, W.POOL_X1 - 0.25), -0.06, A.clamp(sp[2], W.BACK_Z + 0.35, W.GLASS_Z - 0.15)], surface: true };
      }
    }
    // ground: march the ray behind the glass
    for (var t = tg; t < tg + 2.6; t += 0.02) {
      var q = V.addS(ray.o, ray.d, t);
      if (q[2] < W.BACK_Z + 0.05) break;
      if (q[1] < S.terrainH(q[0], q[2])) {
        if (q[0] < 0.08 && q[0] > W.LEFT_X + 0.35 && q[2] > W.BACK_Z + 0.25 && q[1] > 0.02) return { kind: 'ground', p: q };
        break;
      }
    }
    return { kind: 'none', gp: gp };
  };

  P.tap = function (hit) {
    var g = this, o = g.o;
    if (!hit) return;
    if (g.favTap(hit)) return;
    if (hit.kind === 'otter') {
      if (g.where === 'water') { if (g.seq || !g.startSpin(2)) o.rollT += Math.PI * 2; Snd('squeak', 1.2); for (var i = 0; i < 12; i++) FX.bubble(V.add(o.nodes[3], [(Math.random() - 0.5) * 0.1, 0.02, (Math.random() - 0.5) * 0.1])); return; }
      if (!g.busyHard()) g.setSeq('react', g.seqTapReact());
      else { Snd('squeak', 1.0 + Math.random() * 0.3); }
      return;
    }
    if (g.busyHard()) { Snd('tick'); return; }
    if (hit.kind === 'pebble' && g.where === 'land') { g.setSeq('pebble', g.seqPebble(hit.pb)); return; }
    if (hit.kind === 'slide' && g.where === 'land') { g.nextSwimAt = g.t + 999; g.setSeq('slide', g.seqSlide()); return; }
    if (hit.kind === 'ground' && g.where === 'land') { g.setSeq('sniff', g.seqGoSniff(hit.p[0], hit.p[2])); return; }
    if (hit.kind === 'none') { o.lookT = V.copy(W.EYE); Snd('tick'); }
  };
  P.touchWater = function (hit, first) {
    var g = this, o = g.o;
    FX.ripple(hit.p[0], hit.surface ? hit.p[2] : W.GLASS_Z - 0.06, 0.6);
    Snd('plop');
    if (g.where === 'land' && !g.busyHard() && !g.drag) { g.nextSwimAt = g.t + 999; g.setSeq('dive', g.seqDive(hit.p[0], hit.p[2], 7)); }
  };

  // --- fish offering ---
  P.newFish = function () {
    return { state: 'drag', p: [0, 0, 0], wp: [0, 0, 0], fwd: [1, 0, 0], up: [0, 1, 0], bite: 0, age: 0, spin: Math.random() * 6, scr: [0, 0] };
  };
  P.startDrag = function (sx, sy) {
    var g = this;
    if (g.fishes.length >= 4) { g.bucketWiggle = 1; Snd('tick'); g.pointer.bucketTap = true; return; }
    var f = g.newFish();
    g.drag = f; g.fishes.push(f);
    g.bucketWiggle = 1; Snd('pick');
    g.moveDrag(sx, sy);
  };
  P.moveDrag = function (sx, sy) {
    var g = this, f = g.drag;
    f.scr = [sx, sy];
    var ray = A.screenRay(sx, sy);
    f.wp = V.addS(ray.o, ray.d, 1.25);
    // where the offering points at inside the exhibit (on the otter's depth)
    var o = g.o, tz = (o.nodes[4][2] - ray.o[2]) / ray.d[2];
    g.dragWorld = V.addS(ray.o, ray.d, tz);
  };
  P.endDrag = function (sx, sy) {
    var g = this, f = g.drag, o = g.o;
    g.drag = null;
    var tapped = !g.pointer.moved;
    var hit = g.pick(sx, sy);
    f.from = V.copy(f.wp); f.ft = 0; f.state = 'fly';
    var canHand = !g.busyHard() || g.seqName === 'welcome';
    var near = g.dragWorld && Math.abs(g.dragWorld[0] - o.nodes[4][0]) < 0.75;
    if (tapped || g.inBucket(sx, sy)) {
      // just a tap on the bucket: toss one straight to the otter
      near = true; hit = { kind: 'none' };
    }
    if (hit.kind === 'water' && !(g.where === 'water' && o.tread.x > 0.5)) {
      f.toWater = true; f.to = [hit.p[0], -0.02, hit.surface ? hit.p[2] : 0.25]; f.dur = 0.6; f.arc = 0.28;
      return;
    }
    if (canHand && (near || hit.kind === 'otter') && (g.where === 'land' || o.tread.x > 0.4)) {
      f.toHands = true; f.dur = g.jug.inPaws() ? 1.05 : 0.5; f.arc = 0.16;
      if (g.where === 'land' && g.seqName === 'welcome') o.stop();
      g.setSeq('eat', g.seqEat(f));
      return;
    }
    // otherwise it lands near where it was let go: on the sand, or in the pool
    var gx = g.dragWorld ? g.dragWorld[0] : o.root[0];
    if (g.where === 'water' || gx > 0.12) { f.toWater = true; f.to = [A.clamp(gx, 0.4, 1.4), -0.02, 0.25]; f.dur = 0.6; f.arc = 0.28; }
    else { f.to = [A.clamp(gx, -1.1, -0.1), 0, 0.34]; f.to[1] = S.terrainH(f.to[0], f.to[2]) + 0.012; f.dur = 0.55; f.arc = 0.22; }
  };

  // ---------------- drawing ----------------
  function fishMatrix(p, fwd, up, s) {
    var x = V.norm(fwd), y = V.orth(up, x), z = V.cross(x, y);
    return M.basis(V.scale(x, s), V.scale(y, s), V.scale(z, s), p);
  }
  P.drawProps = function (F, depth) {
    var g = this, gl = G.gl, i;
    var p = depth ? S.pDepth : S.pProp, u = p.u;
    gl.useProgram(p.prog);
    if (!depth) F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    // pebbles
    for (i = 0; i < g.pebbles.length; i++) {
      var pb = g.pebbles[i];
      var m = M.mul(M.mul(M.trans(pb.p[0], pb.p[1], pb.p[2]), M.rotY(pb.rot)), M.mul(M.rotX(pb.held ? pb.rot * 0.7 : 0), M.scl(pb.r[0], pb.r[1], pb.r[2])));
      if (depth) gl.uniformMatrix4fv(u.uModel, false, m);
      else S.setProp(F, m, 0, 0.25, 30, 14.0, [pb.col[0], pb.col[1], pb.col[2], 1]);
      G.draw(p, S.pebble);
    }
    g.favDraw(F, depth, p);
    // fish inside the exhibit
    gl.disable(gl.CULL_FACE);
    for (i = 0; i < g.fishes.length; i++) {
      var f = g.fishes[i];
      if (f.state === 'drag' || f.state === 'gone') continue;
      var fm = fishMatrix(f.p, f.fwd, f.up, FISH_L);
      if (depth) gl.uniformMatrix4fv(u.uModel, false, fm);
      else { S.setProp(F, fm, 4, 1.3, 70, 9.0, [1, 1, 1, 1]); gl.uniform1f(u.uClip, f.bite > 0 ? 0.5 - f.bite : 99); }
      G.draw(p, S.fish);
    }
    gl.enable(gl.CULL_FACE);
  };

  // keeper's bucket + the fish in the child's fingers: drawn in front of everything
  P.drawOverlay = function (F) {
    var g = this, gl = G.gl, i;
    var asp = F.w / F.h, tf = Math.tan(OV_FOV / 2);
    var proj = M.persp(OV_FOV, asp, 0.1, 10);
    var save = { vp: F.vp, cam: F.cam, w2: F.water[2] };
    F.vp = proj; F.cam = [0, 0, 0]; F.water[2] = 0;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    var p = S.pProp, u = p.u;
    gl.useProgram(p.prog); F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    gl.disable(gl.CULL_FACE);
    var bs = 0.17;
    var bx = -tf * asp * OV_D * 0.74, by = -tf * OV_D * 1.0;
    var wig = Math.sin(g.t * 30) * 0.03 * g.bucketWiggle;
    var bm = M.mul(M.mul(M.trans(bx, by, -OV_D), M.rotX(0.36)), M.mul(M.rotZ(-0.10 + wig), M.scl(bs, bs, bs)));
    S.setProp(F, bm, 5, 0.6, 50, 1.0, [1, 1, 1, -1]);
    G.draw(p, S.bucket);
    // fish heaped in the bucket
    var rnd = A.RNG(9);
    for (i = 0; i < 7; i++) {
      var a = i * 0.898 + 0.3, rr = 0.05 + rnd() * 0.17;
      var hop = (i === 6) ? Math.sin(Math.min(1, (1 - g.bucketHop)) * Math.PI) * g.bucketHop * 0.5 : 0;
      if (i === 6) { a = 1.1; rr = 0.04; }
      var lean = 0.28 + rnd() * 0.3;
      var lp = [Math.cos(a) * rr, 0.66 + rnd() * 0.10 + hop + (i === 6 ? 0.10 : 0), Math.sin(a) * rr];
      var lf = V.norm([Math.cos(a) * lean, 1, Math.sin(a) * lean]);
      var fmat = M.mul(bm, fishMatrix(lp, lf, [Math.sin(a + i), 0, Math.cos(a + i)], 0.58));
      S.setProp(F, fmat, 4, 1.3, 70, 9.0, [1, 1, 1, -1]);
      G.draw(p, S.fish);
    }
    // the fish being carried by the finger
    if (g.drag) {
      var f = g.drag;
      var nx = (f.scr[0] / g.canvas.clientWidth) * 2 - 1, ny = 1 - (f.scr[1] / g.canvas.clientHeight) * 2;
      var fp = [nx * tf * asp * OV_D, ny * tf * OV_D + 0.03, -OV_D];
      var sw = Math.sin(g.t * 7) * 0.25;
      var dm = fishMatrix(fp, [Math.sin(sw) * 0.45, 1, 0.1], [-1, 0, 0.25], 0.17);
      S.setProp(F, dm, 4, 1.3, 70, 9.0, [1, 1, 1, -1]);
      G.draw(p, S.fish);
    }
    gl.enable(gl.CULL_FACE);
    F.vp = save.vp; F.cam = save.cam; F.water[2] = save.w2;
  };
})();
