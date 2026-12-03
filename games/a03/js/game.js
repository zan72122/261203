// game.js — ハムスターの行動（お世話への反応・頬袋・巣への貯め込み・回し車・砂浴び）、種の物理、入力、カメラ
(function () {
  'use strict';
  var H = window.HAM, V = H.V, Q = H.Q, M = H.M, B = H.BONE, L = H.LAYOUT;
  var TAU = 6.283185307;

  // ---------- ポーズの型 ----------
  var HAND_MOUTH_L = [0.6, 1.7, 8.5], HAND_MOUTH_R = [-0.6, 1.7, 8.5];
  var HAND_CHEST_L = [1.25, 0.15, 2.7], HAND_CHEST_R = [-1.25, 0.15, 2.7];
  function preset(name) {
    var p = H.defaultPose();
    p.handL.hc = 0; p.handR.hc = 0;
    if (name === 'low') { p.rootPitch = 0.05; p.chestPitch = 0.1; p.headPitch = 0.55; p.rootY = -0.1; }
    else if (name === 'sit' || name === 'sitrest') {
      p.rootPitch = -0.6; p.bellyPitch = -0.32; p.chestPitch = -0.3; p.headPitch = 1.0; p.rootY = -0.2; p.rootZ = 0.8; p.neck = -0.8;
      p.pelvisS = [1.14, 0.95, 1.02]; p.bellyS = [1.1, 1.0, 1.0];
      p.footL = [2.6, 0.45, -0.6]; p.footR = [-2.6, 0.45, -0.6];
      p.handL.up = 1; p.handR.up = 1; p.handL.h = HAND_MOUTH_L.slice(); p.handR.h = HAND_MOUTH_R.slice();
      if (name === 'sitrest') { p.handL.h = HAND_CHEST_L.slice(); p.handR.h = HAND_CHEST_R.slice(); p.handL.hc = 1; p.handR.hc = 1; }
    } else if (name === 'tall') {
      p.rootPitch = -0.98; p.bellyPitch = -0.26; p.chestPitch = -0.2; p.headPitch = 1.15; p.rootY = 0.35; p.rootZ = 1.6; p.neck = -0.4;
      p.bellyS = [0.96, 1.0, 1.06]; p.pelvisS = [1.06, 1.0, 1.0];
      p.footL = [2.5, 0.45, -0.2]; p.footR = [-2.5, 0.45, -0.2];
      p.handL.up = 1; p.handR.up = 1; p.handL.h = HAND_CHEST_L.slice(); p.handR.h = HAND_CHEST_R.slice(); p.handL.hc = 1; p.handR.hc = 1;
    } else if (name === 'flat') {
      p.rootY = -0.55; p.pelvisS = [1.16, 0.8, 1.05]; p.bellyS = [1.2, 0.78, 1.06]; p.chestS = [1.14, 0.82, 1.02]; p.headPitch = 0.12; p.headS = [1.03, 0.95, 1];
      p.earL = [0.7, 0]; p.earR = [0.7, 0];
      p.handL.g = [2.3, 0.4, 4.9]; p.handR.g = [-2.3, 0.4, 4.9];
    } else if (name === 'run') { p.rootPitch = -0.04; p.headPitch = -0.05; p.bellyS = [0.97, 0.97, 1.06]; }
    return p;
  }
  H.preset = preset;
  function dampV(a, b, k) { for (var i = 0; i < a.length; i++) a[i] += (b[i] - a[i]) * k; }
  function dampPose(a, b, dt, rate) {
    var k = 1 - Math.exp(-rate * dt), kh = 1 - Math.exp(-rate * 1.5 * dt);
    for (var key in b) {
      var bv = b[key];
      if (typeof bv === 'number') a[key] += (bv - a[key]) * k;
      else if (Array.isArray(bv)) dampV(a[key], bv, k);
      else { dampV(a[key].g, bv.g, kh); dampV(a[key].h, bv.h, kh); a[key].up += (bv.up - a[key].up) * kh; a[key].spin += (bv.spin - a[key].spin) * kh; a[key].hc += ((bv.hc || 0) - a[key].hc) * kh; }
    }
  }
  function clonePose(p) {
    var o = {};
    for (var k in p) { var v = p[k]; o[k] = typeof v === 'number' ? v : (Array.isArray(v) ? v.slice() : { g: v.g.slice(), h: v.h.slice(), up: v.up, spin: v.spin, hc: v.hc || 0 }); }
    return o;
  }

  var CAP_GO = 16, CAP_MAX = 22, PER_CHEEK = 8;

  function Game(ham, scene, cam, env) {
    var g = this;
    this.ham = ham; this.scene = scene; this.cam = cam; this.env = env;
    this.props = new H.Props(ham.gl, scene);
    this.rng = new H.RNG(4242);
    this.t = 0; this.dt = 0.016;
    this.tp = preset('stand'); this.bp = clonePose(this.tp); this.poseRate = 11;
    ham.pose = clonePose(this.tp);
    ham.pos = [1.5, H.floorH(1.5, 1) - 0.1, 1]; ham.yaw = 0.35;
    this.extraY = 0;
    this.moveSpeed = 0; this.turnRate = 0; this.gait = 0;
    this.look = null; this.lookW = 0; this.headYaw = 0; this.headPitch = 0;
    this.sniff = 0.5; this.sniffT = 0; this.chew = 0; this.blinkT = 2; this.blink = 0; this.earT = [1, 2]; this.earV = [0, 0];
    this.breath = 0; this.breathHz = 1.5;
    this.cheek = [0, 0]; this.cheekVis = [0, 0]; this.cheekVel = [0, 0]; this.jig = [0, 0, 0]; this.jigV = [0, 0, 0]; this.lastHead = null;
    this.squash = 0; this.squashV = 0;
    this.seeds = []; this.parts = [];
    this.bowlSlots = []; this.bowlCount = 0;
    this.pile = []; this.pileN = 0;
    this.request = null; this.lastSeedT = -10; this.nextBowlT = 2.2; this.lastHoardT = 0; this.idleN = 0;
    this.pet = null; this.petAmt = 0; this.pointers = {};
    this.camMode = 'wide'; this.camEye = cam.eye.slice(); this.camAt = cam.at.slice();
    this.inWheel = false; this.wheelVel = 0;
    this.lastInput = -100; this.everInput = false;
    this.makeBowl(30);
    this.initSeason();
    this.script = this.mainLoop();
    this.bindInput();
    this.updateCamera(1, true);
  }

  // ---------- 餌皿の中の種 ----------
  Game.prototype.makeBowl = function (n) {
    var rng = this.rng;
    for (var i = this.bowlSlots.length; i < 40; i++) {
      var layer = i < 16 ? 0 : (i < 30 ? 1 : 2);
      var rr = (layer === 0 ? 2.3 : (layer === 1 ? 1.7 : 1.0)) * Math.sqrt(rng.next());
      var a = rng.next() * TAU;
      var p = [L.bowl[0] + Math.cos(a) * rr, L.bowl[1] + 0.5 + layer * 0.3 + (1 - rr / 2.5) * 0.2, L.bowl[2] + Math.sin(a) * rr];
      var q = Q.mul(Q.axis(0, 1, 0, rng.next() * TAU), Q.mul(Q.axis(1, 0, 0, rng.gauss() * 0.3), Q.axis(0, 0, 1, rng.gauss() * 0.6)));
      this.bowlSlots.push({ p: p, q: q });
    }
    for (i = 0; i < n; i++) this.addBowlSeed(false);
  };
  Game.prototype.addBowlSeed = function (drop) {
    if (this.bowlCount >= 40) return null;
    var sl = this.bowlSlots[this.bowlCount++];
    var s = this.newSeed(sl.p.slice(), 'bowl'); s.q = sl.q.slice(); s.slot = sl;
    if (drop) { s.state = 'pour'; s.p = [sl.p[0] + this.rng.gauss() * 0.5, sl.p[1] + 9 + this.rng.next() * 7, sl.p[2] + this.rng.gauss() * 0.5]; s.v = [0, -4, 0]; }
    return s;
  };
  Game.prototype.newSeed = function (p, state) {
    var rng = this.rng;
    var s = { p: p, v: [0, 0, 0], q: Q.axis(0, 1, 0, rng.next() * TAU), w: [rng.gauss(), rng.gauss(), rng.gauss()], s: 0.92 + rng.next() * 0.2, t: rng.next(), state: state, age: 0, bounces: 0 };
    this.seeds.push(s); return s;
  };
  Game.prototype.removeSeed = function (s) { var i = this.seeds.indexOf(s); if (i >= 0) this.seeds.splice(i, 1); };
  Game.prototype.groundSeeds = function () { return this.seeds.filter(function (s) { return s.state === 'rest' || s.state === 'fall'; }); };
  Game.prototype.cheekTotal = function () { return this.cheek[0] + this.cheek[1]; };

  // 種の動き
  Game.prototype.updateSeeds = function (dt) {
    var g = this, ham = this.ham;
    for (var i = this.seeds.length - 1; i >= 0; i--) {
      var s = this.seeds[i]; s.age += dt;
      if (s.state === 'fall' || s.state === 'pour' || s.state === 'spill') {
        s.v[1] -= 120 * dt;
        s.p[0] += s.v[0] * dt; s.p[1] += s.v[1] * dt; s.p[2] += s.v[2] * dt;
        var wl = V.len(s.w) || 1; s.q = Q.mul(Q.axis(s.w[0] / wl, s.w[1] / wl, s.w[2] / wl, wl * 6 * dt), s.q);
        var gy;
        if (s.state === 'fall') gy = H.floorH(s.p[0], s.p[2]) + 0.16; else gy = s.slot.p[1];
        if (s.state !== 'fall') { s.p[0] += (s.slot.p[0] - s.p[0]) * Math.min(1, dt * 7); s.p[2] += (s.slot.p[2] - s.p[2]) * Math.min(1, dt * 7); }
        if (s.p[1] < gy && s.v[1] < 0) {
          s.p[1] = gy; s.bounces++;
          if (s.bounces > 2 || Math.abs(s.v[1]) < 9) {
            if (s.state === 'fall') { s.state = 'rest'; s.q = Q.mul(Q.axis(0, 1, 0, g.rng.next() * TAU), Q.axis(0, 0, 1, g.rng.gauss() * 0.25)); }
            else { s.state = s.state === 'pour' ? 'bowl' : 'pile'; s.p = s.slot.p.slice(); s.q = s.slot.q.slice(); }
            if (H.audio) H.audio.tick(0.5 + g.rng.next() * 0.4, 0.25);
          } else {
            s.v[1] = -s.v[1] * 0.32; s.v[0] = s.v[0] * 0.5 + g.rng.gauss() * 1.5; s.v[2] = s.v[2] * 0.5 + g.rng.gauss() * 1.5;
            s.w = [g.rng.gauss() * 2, g.rng.gauss() * 2, g.rng.gauss() * 2];
            if (H.audio) H.audio.tick(0.7 + g.rng.next() * 0.5, 0.5);
          }
        }
      } else if (s.state === 'held') {
        // 指でつまんでいる：ふわっと追従
        var k = Math.min(1, dt * 18);
        s.p[0] += (s.target[0] - s.p[0]) * k; s.p[1] += (s.target[1] - s.p[1]) * k; s.p[2] += (s.target[2] - s.p[2]) * k;
        s.q = Q.mul(Q.axis(0, 1, 0, dt * 1.2), s.q);
      } else if (s.state === 'mouth') {
        // 口と手ではさんでいる
        s.grab = Math.min(1, (s.grab || 0) + dt * 9);
        var mw = ham.restToWorld(B.head, [0, 1.95 + 0.08 * Math.sin(g.t * 23), 8.85 - s.inT * 1.0]);
        s.p = V.lerp(s.p0, mw, H.ease(s.grab));
        var hq = ham.bw[B.head].q;
        s.q = Q.mul(hq, Q.mul(Q.axis(1, 0, 0, -1.2), Q.axis(0, 0, 1, g.t * 9 * (s.inT > 0 ? 1 : 0.2))));
        s.s = s.s0 * (1 - 0.75 * H.ease(s.inT));
      }
    }
  };

  // 粒（砂など）
  Game.prototype.updateParts = function (dt) {
    for (var i = this.parts.length - 1; i >= 0; i--) {
      var p = this.parts[i]; p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.v[1] -= (p.g != null ? p.g : 60) * dt; p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
      if (p.p[1] < p.floor) { p.p[1] = p.floor; p.v = [0, 0, 0]; p.life = Math.min(p.life, 0.15); }
      p.size = p.size0 * Math.min(1, p.life * 8);
    }
  };
  Game.prototype.sandBurst = function (n, pow) {
    var rng = this.rng, c = [L.sand[0], L.sand[1] + 1.3, L.sand[2]];
    for (var i = 0; i < n && this.parts.length < 380; i++) {
      var a = rng.next() * TAU, r = rng.next() * 3.2, sp = (3 + rng.next() * 9) * pow;
      var br = 0.8 + rng.next() * 0.2;
      this.parts.push({ p: [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r], v: [Math.cos(a) * sp * 0.6, 6 + rng.next() * 12 * pow, Math.sin(a) * sp * 0.6], life: 0.5 + rng.next() * 0.5, size: 0.08, size0: 0.05 + rng.next() * 0.07, c: [0.9 * br, 0.83 * br, 0.7 * br], rot: rng.next(), floor: c[1] - 0.1 });
    }
  };

  // ---------- 巣の貯めこみ場所 ----------
  Game.prototype.pileSlot = function (i) {
    var rng = this.rng, R = 0.62 * Math.pow(i + 1, 0.36) + 0.5;
    var r = R * Math.sqrt(rng.next()) * 0.95, a = rng.next() * TAU;
    var h = Math.max(0, (R - r)) * 0.62;
    var p = [L.hoard[0] + Math.cos(a) * r, L.hoard[1] + 0.12 + h, L.hoard[2] + Math.sin(a) * r * 0.9];
    return { p: p, q: Q.mul(Q.axis(0, 1, 0, rng.next() * TAU), Q.mul(Q.axis(1, 0, 0, rng.gauss() * 0.5), Q.axis(0, 0, 1, rng.gauss() * 0.5))) };
  };

  // ---------- 行動スクリプト（ジェネレータ） ----------
  Game.prototype.setPose = function (name, rate) { this.tp = preset(name); this.poseName = name; this.poseRate = rate || 11; };
  Game.prototype.wait = function* (sec) { var e = 0; while (e < sec) { e += this.dt; yield; } };
  Game.prototype.heavy = function () { return H.clamp(this.cheekTotal() / CAP_MAX, 0, 1); };

  // その場で向きを変える
  Game.prototype.turnTo = function* (yaw, rate) {
    var ham = this.ham, n = 0;
    while (n++ < 200) {
      var d = H.angDiff(ham.yaw, yaw); if (Math.abs(d) < 0.06) break;
      var st = H.clamp(d, -(rate || 5) * this.dt, (rate || 5) * this.dt); ham.yaw += st; this.turnRate = st / this.dt; this.moveSpeed = 1.2;
      yield;
    }
    this.turnRate = 0; this.moveSpeed = 0;
  };
  // 目標へ歩く。reach: 目標からこの距離で止まる。brk(): 途中でやめる条件
  Game.prototype.walkTo = function* (x, z, reach, speed, brk) {
    var ham = this.ham, n = 0; reach = reach || 0.6;
    if (this.poseName !== 'stand' && this.poseName !== 'run') { this.setPose('stand'); yield* this.wait(0.12); }
    var bestD = 1e9, stuck = 0;
    while (n++ < 900) {
      var dx = x - ham.pos[0], dz = z - ham.pos[2], d = Math.sqrt(dx * dx + dz * dz);
      var want = Math.atan2(dx, dz), diff = H.angDiff(ham.yaw, want);
      if (d < bestD - 0.05) { bestD = d; stuck = 0; } else { stuck += this.dt; if (stuck > 0.8) break; }
      if (d <= reach && Math.abs(diff) < 0.3) break;
      if (d <= reach * 0.5) break;
      var maxT = 6.5 * this.dt; var st = H.clamp(diff, -maxT, maxT); ham.yaw += st; this.turnRate = st / this.dt;
      var sp = (speed || 15) * (1 - 0.5 * this.heavy());
      var al = Math.abs(diff) > 1.0 ? 0.08 : Math.cos(diff);
      if (d <= reach) al = 0.05;
      sp *= al * Math.min(1, (d - reach * 0.5) / 2.5 + 0.35);
      this.moveSpeed = Math.max(sp, 1.0);
      ham.pos[0] += Math.sin(ham.yaw) * sp * this.dt; ham.pos[2] += Math.cos(ham.yaw) * sp * this.dt;
      this.collide();
      if (brk && brk()) { this.moveSpeed = 0; this.turnRate = 0; return false; }
      yield;
    }
    this.moveSpeed = 0; this.turnRate = 0; return true;
  };
  // 小物をよける
  Game.prototype.collide = function () {
    var ham = this.ham, p = ham.pos, R = 2.6;
    function push(cx, cz, r) { var dx = p[0] - cx, dz = p[2] - cz, d = Math.sqrt(dx * dx + dz * dz); if (d < r + R && d > 0.001) { var k = (r + R) / d; p[0] = cx + dx * k; p[2] = cz + dz * k; } }
    if (!this.noCollide) {
      push(L.bowl[0], L.bowl[2], L.bowlR + 0.2);
      push(L.sand[0], L.sand[2], L.sandR + 0.5);
      push(L.house[0], L.house[2], 6.2);
      var ax = Math.cos(L.wheelYaw), az = -Math.sin(L.wheelYaw);
      for (var i = -1; i <= 1; i++) push(L.wheel[0] + ax * i * 5, L.wheel[2] + az * i * 5, 3.0);
    }
    p[0] = H.clamp(p[0], -24, 24); p[2] = H.clamp(p[2], -18, 13);
  };
  Game.prototype.camYaw = function (off) { var ham = this.ham; return Math.atan2(this.cam.eye[0] - ham.pos[0], this.cam.eye[2] - ham.pos[2]) + (off || 0); };

  // 口に入れて頬袋へ詰める
  Game.prototype.stuff = function* (seed, quick) {
    var g = this, ham = this.ham;
    seed.inT = 0;
    this.setPose('sit', 14); this.look = this.cam.eye; this.camMode = 'close';
    var e = 0, dur = quick ? 0.2 : 0.34;
    while (e < dur) { e += this.dt; yield; }
    this.chew = 1;
    e = 0; dur = quick ? 0.26 : 0.42;
    while (e < dur) { e += this.dt; seed.inT = e / dur; this.tp.handL.spin = Math.sin(this.t * 30) * 0.25; this.tp.handR.spin = -Math.sin(this.t * 30) * 0.25; yield; }
    this.removeSeed(seed);
    var side = this.cheek[0] <= this.cheek[1] ? 0 : 1;
    this.cheek[side]++; this.cheekVel[side] += 4.5;
    this.lastSeedT = this.t; this.chew = 0.4;
    if (H.audio) H.audio.pop(this.cheekTotal());
    yield* this.wait(quick ? 0.06 : 0.14);
    this.chew = 0;
  };
  Game.prototype.grabSeed = function (seed) {
    seed.state = 'mouth'; seed.p0 = seed.p.slice(); seed.grab = 0; seed.inT = 0; seed.s0 = seed.s;
    if (seed.pointer != null && this.pointers[seed.pointer]) this.pointers[seed.pointer].seed = null;
  };
  // 床に落ちた種をひろいに行く
  Game.prototype.fetchSeed = function* (seed) {
    var g = this, ham = this.ham;
    this.look = seed.p; this.sniff = 1;
    function gone() { return seed.state !== 'rest' && seed.state !== 'fall'; }
    var ok = yield* this.walkTo(seed.p[0], seed.p[2], 7.9, 17, gone);
    if (!ok || gone()) return;
    this.setPose('low', 16); this.look = seed.p;
    yield* this.wait(0.2);
    if (gone()) return;
    this.grabSeed(seed);
    yield* this.wait(0.1);
    // 見せるようにこちらへ体を向けながら詰める
    var cy = this.camYaw(this.rng.range(-0.5, 0.5));
    if (Math.abs(H.angDiff(ham.yaw, cy)) > 0.9) { var t = this.turnTo(ham.yaw + H.clamp(H.angDiff(ham.yaw, cy), -1.3, 1.3), 7); var r; while (!(r = t.next()).done) yield; }
    yield* this.stuff(seed, this.groundSeeds().length > 3);
  };
  // 指でつまんだ種をおねだり
  Game.prototype.beg = function* () {
    var g = this, ham = this.ham;
    function held() { for (var k in g.pointers) if (g.pointers[k].seed && g.pointers[k].seed.state === 'held') return g.pointers[k].seed; return null; }
    var s, tOut = 0;
    while ((s = held())) {
      this.look = s.p; this.sniff = 1;
      var dx = s.p[0] - ham.pos[0], dz = s.p[2] - ham.pos[2], d = Math.sqrt(dx * dx + dz * dz);
      if (d > 8.5) { yield* this.walkTo(s.p[0], s.p[2], 7.4, 17, function () { return !held() || held() !== s; }); continue; }
      var want = Math.atan2(dx, dz), diff = H.angDiff(ham.yaw, want);
      var st = H.clamp(diff, -5 * this.dt, 5 * this.dt); ham.yaw += st; this.turnRate = st / this.dt;
      if (this.poseName !== 'tall') this.setPose('tall', 9);
      // 手をのばす
      this.tp.handL.h = [0.6, 2.6, 7.6]; this.tp.handR.h = [-0.6, 2.6, 7.6]; this.tp.handL.hc = 0; this.tp.handR.hc = 0;
      var mw = ham.mouthWorld();
      if (V.dist(mw, s.p) < 3.4) { this.grabSeed(s); yield* this.wait(0.12); yield* this.stuff(s, false); return; }
      tOut += this.dt; yield;
    }
    this.turnRate = 0;
  };
  // 餌皿からつぎつぎ詰める
  Game.prototype.bowlSession = function* () {
    var g = this, ham = this.ham;
    // 皿の奥側に立ち、こちらを向く
    var ok = yield* this.walkTo(L.bowl[0] + 1.6, L.bowl[2] - 7.1, 0.8, 14, function () { return g.wantBreak(); });
    if (!ok) return;
    yield* this.turnTo(Math.atan2(L.bowl[0] + 0.3 - ham.pos[0], L.bowl[2] - ham.pos[2]), 6);
    this.camMode = 'close';
    var n = 0;
    while (this.bowlCount > 0 && this.cheekTotal() < CAP_GO) {
      if (this.wantBreak()) return;
      // 皿へ顔をつっこむ
      this.setPose('low', 15); this.tp.headPitch = 0.75; this.tp.chestPitch = 0.2; this.tp.rootZ = 1.0;
      this.look = null; this.sniff = 1;
      yield* this.wait(n === 0 ? 0.5 : 0.24);
      var seed = null;
      for (var i = this.seeds.length - 1; i >= 0; i--) if (this.seeds[i].state === 'bowl') { seed = this.seeds[i]; break; }
      if (!seed) break;
      this.bowlCount--; this.grabSeed(seed);
      yield* this.wait(0.08);
      yield* this.stuff(seed, n > 2);
      n++;
    }
    this.nextBowlT = this.t + 30;
  };
  // 巣へ運んで、頬袋から出す（大きな変化の後半）
  Game.prototype.hoard = function* () {
    var g = this, ham = this.ham;
    this.camMode = 'wide'; this.look = null;
    yield* this.walkTo(L.hoard[0] - 1.6, L.hoard[2] - 7.0, 0.8, 13, null);
    yield* this.turnTo(Math.atan2(L.hoard[0] - ham.pos[0], L.hoard[2] - ham.pos[2]) , 6);
    this.setPose('sit', 12); this.camMode = 'close';
    yield* this.wait(0.45);
    while (this.cheekTotal() > 0) {
      // 手で頬を後ろから前へ押す
      var fl = this.cheekVis[0], fr = this.cheekVis[1];
      this.tp.handL.h = [1.6 + fl * 1.6, 2.5, 5.6]; this.tp.handR.h = [-1.6 - fr * 1.6, 2.5, 5.6];
      this.tp.headPitch = 1.12;
      yield* this.wait(0.2);
      this.tp.handL.h = [0.7, 2.0, 7.7]; this.tp.handR.h = [-0.7, 2.0, 7.7];
      this.tp.headPitch = 0.92;
      yield* this.wait(0.1);
      var k = Math.min(this.cheekTotal(), 2 + (this.rng.next() < 0.4 ? 1 : 0));
      for (var i = 0; i < k; i++) {
        var side = this.cheek[0] >= this.cheek[1] ? 0 : 1;
        this.cheek[side]--; this.cheekVel[side] -= 2.5;
        var sl = this.pileSlot(this.pileN++);
        var mw = ham.mouthWorld();
        var s = this.newSeed([mw[0], mw[1] - 0.2, mw[2]], 'spill'); s.slot = sl;
        // 山が大きくなりすぎたら、いちばん古い種（山の底）から片づける
        if (this.pileN > 150) { for (var j = 0; j < this.seeds.length; j++) if (this.seeds[j].state === 'pile') { this.seeds.splice(j, 1); this.pileN--; break; } }
        var fw = [Math.sin(ham.yaw), Math.cos(ham.yaw)];
        s.v = [fw[0] * (5 + this.rng.next() * 4) + this.rng.gauss() * 2, 6 + this.rng.next() * 8, fw[1] * (5 + this.rng.next() * 4) + this.rng.gauss() * 2];
        if (H.audio) H.audio.plip(this.cheekTotal());
        yield* this.wait(0.045);
      }
      yield* this.wait(0.12);
    }
    this.lastHoardT = this.t;
    this.setPose('sitrest', 10);
    // 古い種が増えすぎたら間引く
    var piles = this.seeds.filter(function (s) { return s.state === 'pile'; });
    while (piles.length > 230) { this.removeSeed(piles.shift()); }
    this.look = this.cam.eye; this.happyT = 1.2;
    yield* this.wait(0.9);
    yield* this.groom(1.6);
  };
  // 顔を洗う（毛づくろい）
  Game.prototype.groom = function* (sec) {
    var e = 0; this.setPose('sit', 12); this.look = null; this.camMode = this.camMode === 'wide' ? 'wide' : 'close';
    while (e < sec) {
      if (this.wantBreak()) break;
      e += this.dt;
      var ph = e * 13, a = Math.sin(ph), c = Math.cos(ph);
      // 耳のうしろ → 目 → 鼻先 へなでおろす
      var u = 0.5 + 0.5 * a, hxp = H.lerp(0.7, 1.75, u), hyp = H.lerp(2.3, 4.3, u), hzp = H.lerp(9.2, 7.4, u) + 0.3 * c;
      this.tp.handL.h = [hxp, hyp, hzp]; this.tp.handR.h = [-hxp, hyp, hzp];
      this.tp.headPitch = 1.25 + 0.14 * a; this.tp.lid = 0.12 + 0.3 * (1 - u); this.tp.happy = 0.8; this.tp.earL = [0.5, 0]; this.tp.earR = [0.5, 0];
      yield;
    }
    this.setPose('sitrest', 10);
    yield* this.wait(0.3);
  };
  // 巣の種を1つ食べる（食べ方が見える）
  Game.prototype.eatOne = function* () {
    var g = this, ham = this.ham;
    yield* this.walkTo(L.hoard[0] - 1.6, L.hoard[2] - 7.0, 0.9, 13, function () { return g.wantBreak(); });
    var seed = null; for (var i = this.seeds.length - 1; i >= 0; i--) if (this.seeds[i].state === 'pile') { seed = this.seeds[i]; break; }
    if (!seed) { yield* this.lookAround(1.2); return; }
    yield* this.turnTo(Math.atan2(seed.p[0] - ham.pos[0], seed.p[2] - ham.pos[2]), 6);
    this.setPose('low', 14); yield* this.wait(0.3);
    this.grabSeed(seed); this.pileN = Math.max(0, this.pileN - 1);
    this.setPose('sit', 12); this.camMode = 'close';
    yield* this.turnTo(this.camYaw(0.3), 5);
    // カリカリかじる
    var e = 0; this.chew = 1;
    while (e < 2.6) {
      e += this.dt; seed.inT = 0.25 + 0.2 * Math.sin(e * 3); seed.s0 = Math.max(0.2, seed.s0 - this.dt * 0.22);
      this.tp.handL.spin = Math.sin(this.t * 24) * 0.2; this.tp.handR.spin = -Math.sin(this.t * 24) * 0.2;
      if (H.audio && Math.floor(e * 9) !== Math.floor((e - this.dt) * 9)) H.audio.crunch();
      yield;
    }
    this.removeSeed(seed); this.chew = 0;
    yield* this.groom(1.0);
  };
  // きょろきょろ（立ち上がって見まわす）
  Game.prototype.lookAround = function* (sec) {
    this.setPose(this.rng.next() < 0.5 ? 'tall' : 'sitrest', 8); this.sniff = 1;
    var e = 0, nt = 0;
    while (e < sec) {
      if (this.wantBreak()) break;
      e += this.dt; nt -= this.dt;
      if (nt <= 0) { nt = 0.5 + this.rng.next() * 0.8; this.look = this.rng.next() < 0.5 ? this.cam.eye : [this.ham.pos[0] + this.rng.gauss() * 20, 4 + this.rng.next() * 8, this.ham.pos[2] + 10 + this.rng.gauss() * 12]; }
      yield;
    }
  };
  // くんくん歩きまわる
  Game.prototype.wander = function* () {
    var g = this, rng = this.rng;
    var x = H.clamp(this.ham.pos[0] + rng.gauss() * 9, -14, 14), z = H.clamp(this.ham.pos[2] + rng.gauss() * 6, -7, 8);
    this.look = [x, 0.5, z]; this.sniff = 1;
    yield* this.walkTo(x, z, 1.0, 8, function () { return g.wantBreak(); });
    this.setPose('low', 9); yield* this.wait(0.5 + rng.next() * 0.6);
  };
  // 回し車
  Game.prototype.wheelRun = function* (sec) {
    var g = this, ham = this.ham, wc = this.props.wheelCenter();
    var ax = [Math.sin(L.wheelYaw), Math.cos(L.wheelYaw)];             // 回転軸（手前向き）
    var front = [L.wheel[0] + ax[0] * (L.wheelW * 0.5 + 5.5), L.wheel[2] + ax[1] * (L.wheelW * 0.5 + 5.5)];
    var ok = yield* this.walkTo(front[0], front[1], 1.0, 15, function () { return g.wantBreak(); });
    if (!ok) return;
    yield* this.turnTo(Math.atan2(-ax[0], -ax[1]), 7);
    // とび乗る
    this.noCollide = true; this.camMode = 'wheel'; this.look = null;
    var p0 = ham.pos.slice(), inside = [L.wheel[0] + ax[0] * 0.3, L.wheel[2] + ax[1] * 0.3];
    var tyaw = L.wheelYaw + Math.PI / 2, y0 = ham.yaw, e = 0;
    var baseY = (wc[1] - L.wheelR + 0.25) - (H.floorH(inside[0], inside[1]) - 0.1);
    this.squashV = -3;
    while (e < 0.4) {
      e += this.dt; var k = H.ease(e / 0.4);
      ham.pos[0] = H.lerp(p0[0], inside[0], k); ham.pos[2] = H.lerp(p0[2], inside[1], k);
      this.extraY = baseY * k + Math.sin(k * Math.PI) * 1.6; ham.yaw = y0 + H.angDiff(y0, tyaw) * k; this.moveSpeed = 8;
      yield;
    }
    this.inWheel = true; this.setPose('run', 10); this.breathHz = 2.6;
    e = 0; var target = 13 + this.rng.next() * 4;
    while (e < sec) {
      e += this.dt;
      var sp = e < sec - 1.2 ? target : target * Math.max(0, (sec - e) / 1.2);
      this.wheelVel += (sp - this.wheelVel) * Math.min(1, this.dt * 1.6);
      this.moveSpeed = this.wheelVel * 1.35;
      // 走ると車の前寄りに少しのぼる
      var climb = this.wheelVel / 17 * 0.2;
      this.wheelClimb = climb;
      if (H.audio) H.audio.wheel(this.wheelVel / 17);
      if (this.wantBreak() && e > 1.0 && e < sec - 1.2) e = sec - 1.2;
      yield;
    }
    this.inWheel = false; this.wheelClimb = 0; this.moveSpeed = 0; if (H.audio) H.audio.wheel(0);
    // 降りる
    p0 = ham.pos.slice(); y0 = ham.yaw; e = 0; var outYaw = Math.atan2(ax[0], ax[1]);
    this.setPose('stand', 10);
    while (e < 0.45) {
      e += this.dt; k = H.ease(e / 0.45);
      ham.pos[0] = H.lerp(p0[0], front[0], k); ham.pos[2] = H.lerp(p0[2], front[1], k);
      this.extraY = baseY * (1 - k) + Math.sin(k * Math.PI) * 1.2; ham.yaw = y0 + H.angDiff(y0, outYaw) * k; this.moveSpeed = 8;
      yield;
    }
    this.extraY = 0; this.noCollide = false; this.moveSpeed = 0; this.squashV = -2.5; this.camMode = 'wide'; this.breathHz = 2.4;
  };
  // 砂浴び
  Game.prototype.sandBath = function* () {
    var g = this, ham = this.ham;
    var from = [L.sand[0] - 7.0, L.sand[2] - 7.0];
    var ok = yield* this.walkTo(from[0], from[1], 1.2, 15, function () { return g.wantBreak(); });
    if (!ok) return;
    yield* this.turnTo(Math.atan2(L.sand[0] - ham.pos[0], L.sand[2] - ham.pos[2]), 7);
    this.noCollide = true; this.camMode = 'sand'; this.look = null;
    var p0 = ham.pos.slice(), e = 0, baseY = 1.15;
    this.squashV = -3;
    var fwd = [Math.sin(ham.yaw), Math.cos(ham.yaw)];
    while (e < 0.4) { e += this.dt; var k = H.ease(e / 0.4); ham.pos[0] = H.lerp(p0[0], L.sand[0] - fwd[0] * 0.8, k); ham.pos[2] = H.lerp(p0[2], L.sand[2] - fwd[1] * 0.8, k); this.extraY = baseY * k + Math.sin(k * Math.PI) * 1.5; this.moveSpeed = 7; yield; }
    this.moveSpeed = 0; this.setPose('flat', 10); this.tp.earL = [0.2, 0]; this.tp.earR = [0.2, 0];
    yield* this.wait(0.35);
    // ごろんごろん（背中を砂にこすりつける）
    for (var r = 0; r < 3; r++) {
      if (this.season.cue && r > 0) break;
      var dir = r % 2 === 0 ? 1 : -1; e = 0;
      while (e < 1.25) {
        e += this.dt; var u = e / 1.25;
        var roll = dir * (H.ease(Math.min(1, u * 2.2)) * Math.PI + Math.sin(e * 22) * 0.22 * H.smooth(0.3, 0.5, u) * H.smooth(0.95, 0.8, u));
        if (u > 0.82) roll = dir * H.lerp(Math.PI, 0, H.ease((u - 0.82) / 0.18));
        this.tp.bodyRoll = roll; this.bp.bodyRoll = roll;
        this.tp.lid = 0.3; this.tp.rootY = -0.2 + Math.abs(Math.sin(roll)) * 0.5;
        // あおむけのとき手足をばたばた
        var up = H.smooth(1.2, 2.6, Math.abs(roll)), fl = Math.sin(e * 26) * 0.5 * up;
        this.tp.handL.g = [1.5, 0.45 - up * 1.3, 4.6 + fl]; this.tp.handR.g = [-1.5, 0.45 - up * 1.3, 4.6 - fl];
        this.tp.footL = [1.9, 0.45 - up * 1.2, -1.9 - fl]; this.tp.footR = [-1.9, 0.45 - up * 1.2, -1.9 + fl];
        this.tp.happy = up;
        if (this.rng.next() < this.dt * 30) this.sandBurst(3, 0.5 + Math.abs(Math.sin(e * 22)) * 0.6);
        if (H.audio && Math.floor(e * 7) !== Math.floor((e - this.dt) * 7)) H.audio.sand();
        yield;
      }
      this.tp.bodyRoll = 0; this.bp.bodyRoll = 0; this.setPose('flat', 12);
      yield* this.wait(0.2);
    }
    // ぶるぶる
    e = 0; this.setPose('stand', 12);
    while (e < 0.55) { e += this.dt; this.tp.rootRoll = Math.sin(e * 46) * 0.16; this.bp.rootRoll = this.tp.rootRoll; if (this.rng.next() < this.dt * 40) this.sandBurst(2, 0.5); yield; }
    this.tp.rootRoll = 0;
    p0 = ham.pos.slice(); e = 0;
    while (e < 0.4) { e += this.dt; k = H.ease(e / 0.4); ham.pos[0] = H.lerp(p0[0], from[0], k); ham.pos[2] = H.lerp(p0[2], from[1], k); this.extraY = baseY * (1 - k) + Math.sin(k * Math.PI) * 1.4; this.moveSpeed = 7; ham.yaw += H.angDiff(ham.yaw, Math.atan2(from[0] - L.sand[0], from[1] - L.sand[2])) * Math.min(1, this.dt * 8); yield; }
    this.extraY = 0; this.noCollide = false; this.moveSpeed = 0; this.camMode = 'wide'; this.squashV = -2;
  };

  // 中断したいか（食べ物が最優先）
  Game.prototype.wantBreak = function () {
    if (this.request || this.season.cue) return true;
    if (this.cheekTotal() >= CAP_MAX) return false;
    var s = this.seeds;
    for (var i = 0; i < s.length; i++) if (s[i].state === 'rest' || s[i].state === 'fall' || s[i].state === 'held') return true;
    return false;
  };
  Game.prototype.nearestSeed = function () {
    var best = null, bd = 1e9, ham = this.ham, s = this.seeds;
    for (var i = 0; i < s.length; i++) if (s[i].state === 'rest' || (s[i].state === 'fall' && s[i].age > 0.1)) {
      var d = (s[i].p[0] - ham.pos[0]) * (s[i].p[0] - ham.pos[0]) + (s[i].p[2] - ham.pos[2]) * (s[i].p[2] - ham.pos[2]);
      if (d < bd) { bd = d; best = s[i]; }
    }
    return best;
  };
  Game.prototype.mainLoop = function* () {
    var g = this;
    // はじめ：こちらに気づく
    this.setPose('sitrest', 8); this.look = this.cam.eye; this.sniff = 1;
    yield* this.wait(1.4);
    while (true) {
      this.look = null; this.chew = 0; this.camMode = 'wide'; this.breathHz += (1.5 - this.breathHz) * 0.5;
      var total = this.cheekTotal(), held = false;
      for (var k in this.pointers) if (this.pointers[k].seed && this.pointers[k].seed.state === 'held') held = true;
      var seed = this.nearestSeed();
      if (this.season.cue) { yield* this.seasonShow(); continue; }   // 季節の合図：毛の生え変わりを見せる
      if (total >= CAP_MAX) { yield* this.hoard(); continue; }
      if (seed) { yield* this.fetchSeed(seed); continue; }
      if (held) { yield* this.beg(); continue; }
      if (total >= CAP_GO || (total > 0 && this.t - this.lastSeedT > 1.6)) { yield* this.hoard(); continue; }
      if (this.request) {
        var rq = this.request; this.request = null;
        if (rq === 'wheel') yield* this.wheelRun(6.5); else if (rq === 'sand') yield* this.sandBath(); else if (rq === 'bowl') { this.nextBowlT = 0; } else if (rq === 'house') yield* this.eatOne();
        continue;
      }
      if (this.bowlCount > 0 && this.t >= this.nextBowlT) { yield* this.bowlSession(); continue; }
      // ひまなとき：いろいろな仕草
      var n = this.idleN++, r = n % 6;
      if (r === 0) yield* this.lookAround(1.6);
      else if (r === 1) yield* this.wheelRun(5.5);
      else if (r === 2) yield* this.wander();
      else if (r === 3) yield* this.sandBath();
      else if (r === 4) yield* this.groom(2.2);
      else yield* this.eatOne();
      yield* this.wait(0.25);
    }
  };

  // ---------- 毎フレーム ----------
  Game.prototype.update = function (dt, time) {
    var g = this, ham = this.ham, rng = this.rng;
    this.dt = dt; this.t = time;
    if (dt <= 0) { this.applyPose(0); return; }
    // なでられている間は台本を止める
    var petting = !!this.pet;
    this.petAmt = H.damp(this.petAmt, petting ? 1 : 0, petting ? 9 : 5, dt);
    this.updateSeason(dt);
    if (H.qs.pose) { this.tp = preset(H.qs.pose); this.poseName = H.qs.pose; this.camMode = H.qs.cm || 'close'; if (H.qs.look) this.look = this.cam.eye; }
    else if (!petting || this.inWheel) {
      var r = this.script.next();
      if (r.done) this.script = this.mainLoop();
    } else { this.moveSpeed = 0; this.turnRate = 0; }
    // 回し車
    if (!this.inWheel) this.wheelVel *= Math.exp(-dt * 1.3);
    this.props.wheelSpin += this.wheelVel / L.wheelR * dt;
    this.updateSeeds(dt); this.updateParts(dt);
    this.applyPose(dt);
    this.updateCamera(dt);
    this.props.uploadSeeds(this.seeds); this.props.uploadParticles(this.parts);
    if (this.hint) this.hint(time);
  };

  Game.prototype.applyPose = function (dt) {
    var g = this, ham = this.ham, rng = this.rng, t = this.t;
    dampPose(this.bp, this.tp, dt, this.poseRate);
    var P = clonePose(this.bp);
    var heavy = this.heavy();
    // 位置
    var onY = H.floorH(ham.pos[0], ham.pos[2]) - 0.1 + this.extraY;
    ham.pos[1] = onY;
    // 歩き：足の運びと体のゆれ
    var sp = this.moveSpeed;
    this.gaitAmp = H.damp(this.gaitAmp || 0, H.clamp(sp / 9, 0, 1), 12, dt);
    this.gait += dt * (5 + sp * 1.25) * (sp > 0.1 ? 1 : 0);
    var ga = this.gaitAmp, ph = this.gait;
    if (ga > 0.01) {
      var stride = 0.75 + 0.5 * H.clamp(sp / 16, 0, 1.4);
      var run = this.inWheel ? 1 : 0;
      // 走るときは前足・後ろ足がそろう（ギャロップ）、歩くときは対角
      var phFL = ph, phFR = ph + Math.PI * (1 - run * 0.85), phHL = ph + Math.PI * (1 - run * 0.1), phHR = ph + Math.PI * run * 0.9;
      function leg(base, p, st) { return [base[0], base[1] + Math.max(0, Math.cos(p)) * 0.5 * ga, base[2] + Math.sin(p) * st * ga]; }
      P.handL.g = leg(P.handL.g, phFL, stride); P.handR.g = leg(P.handR.g, phFR, stride);
      P.footL = leg(P.footL, phHL, stride * 1.1); P.footR = leg(P.footR, phHR, stride * 1.1);
      P.rootY += Math.sin(ph * 2) * 0.1 * ga + run * Math.sin(ph) * 0.22 * ga;
      P.rootRoll += Math.sin(ph) * (0.035 + heavy * 0.09) * ga;
      P.rootPitch += run * Math.sin(ph + 0.6) * 0.07 * ga; P.chestPitch += run * Math.sin(ph + 1.4) * 0.09 * ga;
      P.bellyYaw += Math.sin(ph) * 0.05 * ga; P.headYaw += -Math.sin(ph) * 0.04 * ga;
      P.bellyS[2] *= 1 + run * Math.sin(ph + 0.3) * 0.07 * ga;
      P.tail += Math.sin(ph * 2) * 0.2 * ga;
    }
    // 曲がるとき体をしならせる
    this.bend = H.damp(this.bend || 0, H.clamp(this.turnRate * 0.07, -0.4, 0.4), 10, dt);
    P.bellyYaw += this.bend * 0.6; P.chestYaw += this.bend * 0.7; P.headYaw += this.bend * 0.8;
    // 回し車の中：輪のカーブに沿って体を弓なりにし、走るほど前寄りへのぼる
    this.wheelIn = H.damp(this.wheelIn || 0, this.inWheel ? 1 : 0, 8, dt);
    if (this.wheelIn > 0.01) {
      var wi = this.wheelIn, phi = (this.wheelClimb || 0), WR = L.wheelR - 0.3;
      P.rootPitch += (0.2 - phi) * wi; P.bellyPitch += -0.2 * wi; P.chestPitch += -0.2 * wi; P.headPitch += -0.12 * wi;
      P.rootY += (WR * (1 - Math.cos(phi)) + 0.55) * wi; P.rootZ += (WR * Math.sin(phi) - 1.2) * wi;
    }
    // 呼吸（小さく速い）
    this.breath += dt * TAU * this.breathHz;
    var br = Math.sin(this.breath), br2 = Math.sin(this.breath - 0.7);
    P.chestS[0] *= 1 + 0.02 * br; P.chestS[1] *= 1 + 0.017 * br; P.bellyS[0] *= 1 + 0.022 * br2; P.bellyS[1] *= 1 + 0.014 * br2;
    // はずみ（着地など）
    this.squashV += (-this.squash * 190 - this.squashV * 13) * dt; this.squash += this.squashV * dt;
    var sq = this.squash;
    P.pelvisS[1] *= 1 + sq; P.bellyS[1] *= 1 + sq; P.bellyS[0] *= 1 - sq * 0.6; P.rootY += sq * 1.5;
    // なでられる：ぺたんとして目を細める
    var pa = this.petAmt;
    if (pa > 0.001) {
      var F = preset(this.poseName === 'sit' || this.poseName === 'sitrest' || this.poseName === 'tall' ? 'sitrest' : 'flat');
      P.rootY = H.lerp(P.rootY, P.rootY - 0.45, pa);
      for (var i = 0; i < 3; i++) { P.pelvisS[i] = H.lerp(P.pelvisS[i], P.pelvisS[i] * [1.1, 0.85, 1.03][i], pa); P.bellyS[i] = H.lerp(P.bellyS[i], P.bellyS[i] * [1.14, 0.82, 1.04][i], pa); P.chestS[i] = H.lerp(P.chestS[i], P.chestS[i] * [1.1, 0.86, 1.0][i], pa); }
      P.earL[0] = H.lerp(P.earL[0], 0.42, pa); P.earR[0] = H.lerp(P.earR[0], 0.42, pa);
      P.happy = Math.max(P.happy, pa);
      P.headPitch += 0.1 * pa * Math.sin(t * 3);
    }
    if (this.happyT > 0) { this.happyT -= dt; P.happy = Math.max(P.happy, H.clamp(this.happyT * 3, 0, 1)); }
    // 視線：頭を目標へ向ける（首をかしげすぎないよう、ワールドの上を保つ）
    P.headRoll += Math.sin(t * 0.9) * 0.03;
    var qBase = Q.euler(P.headPitch, P.headYaw, P.headRoll), qT = qBase;
    if (this.look) {
      var cb = ham.bw[B.chest], hp = ham.bw[B.head].p, d = V.sub(this.look, hp);
      var qW = Q.euler(Math.atan2(-d[1], Math.sqrt(d[0] * d[0] + d[2] * d[2])), Math.atan2(d[0], d[2]), 0);
      var qL = Q.mul(Q.conj(cb.q), qW), ang = Q.angle(qBase, qL);
      qT = Q.nlerp(qBase, qL, ang > 1.0 ? 1.0 / ang : 1);
    }
    this.headQ = this.headQ ? Q.nlerp(this.headQ, qT, 1 - Math.exp(-10 * dt)) : qT;
    this.nod = 0;
    // くんくん：鼻とひげ
    this.sniffT -= dt;
    if (this.sniffT <= 0) { this.sniffT = 0.5 + rng.next() * 1.6; this.sniffGoal = rng.next() < 0.6 ? 1 : 0.15; }
    this.sniffNow = H.damp(this.sniffNow || 0, Math.max(this.sniffGoal || 0, this.moveSpeed > 1 ? 1 : 0) * this.sniff, 8, dt);
    this.sniff = Math.max(0.55, this.sniff - dt * 0.2);
    var sn = this.sniffNow;
    P.nose[0] += Math.sin(t * 41) * 0.09 * sn - 0.04 * sn; P.nose[1] += Math.sin(t * 23) * 0.04 * sn;
    ham.whiskAmp = 0.025 + 0.085 * sn;
    this.nod += Math.sin(t * 20.5) * 0.012 * sn;
    // もぐもぐ
    this.chewNow = H.damp(this.chewNow || 0, this.chew, 14, dt);
    var ch = this.chewNow;
    P.jaw += (Math.sin(t * 44) * 0.5 + 0.5) * 0.22 * ch; this.nod += Math.sin(t * 44) * 0.018 * ch;
    // まばたき
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinkT = 1.6 + rng.next() * 3.6; this.blink = 1; }
    this.blink = Math.max(0, this.blink - dt * 7.5);
    P.lid *= 1 - Math.sin(Math.min(1, this.blink) * Math.PI);
    // 耳をぴくっ
    for (i = 0; i < 2; i++) {
      this.earT[i] -= dt; if (this.earT[i] <= 0) { this.earT[i] = 0.8 + rng.next() * 3.5; this.earV[i] = 1; }
      this.earV[i] = Math.max(0, this.earV[i] - dt * 6);
      var tw = Math.sin(this.earV[i] * Math.PI) * 0.22;
      if (i === 0) P.earL[1] += tw; else P.earR[1] += tw;
    }
    // 頬袋：ばねでぽこっとふくらむ
    for (i = 0; i < 2; i++) {
      var goal = this.cheek[i] / PER_CHEEK;
      this.cheekVel[i] += ((goal - this.cheekVis[i]) * 150 - this.cheekVel[i] * 11) * dt;
      this.cheekVis[i] = Math.max(0, this.cheekVis[i] + this.cheekVel[i] * dt);
    }
    if (H.qs.cheek) { this.cheekVis[0] = this.cheekVis[1] = +H.qs.cheek; }
    P.cheekL = this.cheekVis[0]; P.cheekR = this.cheekVis[1];
    // 重い頬はゆれる
    var hw = ham.bw[B.head].p;
    if (this.lastHead && dt > 0) {
      var hv = V.mul(V.sub(hw, this.lastHead), 1 / dt), fill = (this.cheekVis[0] + this.cheekVis[1]) * 0.5;
      var locv = Q.rot([-ham.bw[B.head].q[0], -ham.bw[B.head].q[1], -ham.bw[B.head].q[2], ham.bw[B.head].q[3]], hv);
      for (i = 0; i < 3; i++) {
        this.jigV[i] += (-this.jig[i] * 220 - this.jigV[i] * 9 - (locv[i] - (this.lastLocV ? this.lastLocV[i] : locv[i])) * 3.2) * dt;
        this.jig[i] = H.clamp(this.jig[i] + this.jigV[i] * dt, -0.6, 0.6);
      }
      this.lastLocV = locv;
      var jm = Math.min(1.2, fill) * 1.0;
      P.cheekJigL = [this.jig[0] * jm, this.jig[1] * jm, this.jig[2] * jm]; P.cheekJigR = [this.jig[0] * jm, this.jig[1] * jm, this.jig[2] * jm];
    }
    this.lastHead = hw.slice();
    // 頬が重いと頭が少し下がる
    this.nod += heavy * 0.06;
    P.headQ = Q.mul(this.headQ, Q.axis(1, 0, 0, this.nod));
    ham.pose = P;
    // 指の位置（毛が寝る）
    if (this.pet && this.pet.hit) ham.touch = [this.pet.hit[0], this.pet.hit[1], this.pet.hit[2], 1.7]; else ham.touch = [0, -100, 0, 1];
    ham.solve();
  };

  // ---------- カメラ ----------
  Game.prototype.updateCamera = function (dt, snap) {
    var ham = this.ham, cam = this.cam, hp = ham.pos, eye, at;
    var aspect = (window.innerWidth || 4) / (window.innerHeight || 3), wide = H.clamp(1.35 / aspect, 0.9, 1.6);
    var mode = this.pet ? 'close' : this.camMode;
    var hx = hp[0], hz = hp[2];
    if (mode === 'close') {
      // 立ち上がって背が高くなったら、頭が切れないよう少し見上げる
      var hc2 = Math.max(0, ham.headWorld()[1] - hp[1] - 8.4);
      at = [hx + Math.sin(ham.yaw) * 2.6, hp[1] + 5.1 + hc2 * 0.8, hz + Math.cos(ham.yaw) * 2.6];
      eye = [at[0] * 0.8 + 0.6, at[1] + 2.9, at[2] + 24.5 * wide];
    } else if (mode === 'wheel') {
      var wc = this.props.wheelCenter();
      at = [wc[0] + 1.5, wc[1] - 2.8, wc[2]]; eye = [wc[0] + 9, wc[1] + 1.5, wc[2] + 30 * wide];
    } else if (mode === 'sand') {
      at = [L.sand[0] - 0.5, L.sand[1] + 3.2, L.sand[2] - 0.5]; eye = [L.sand[0] - 4, L.sand[1] + 11.5, L.sand[2] + 25 * wide];
    } else if (mode === 'molt') {
      // 毛の生え変わりを見せる：背中が見えるよう、ななめ上から
      at = [hx, hp[1] + 2.6, hz]; eye = [hx * 0.85 - 1.5, hp[1] + 16.5, hz + 24.5 * wide];
    } else {
      var hh = ham.headWorld()[1] - hp[1];                       // 立ち上がったら少し見上げる
      at = [hx * 0.72, 3.4 + Math.max(0, hh - 4.5) * 0.45, hz * 0.62 - 1.0]; eye = [hx * 0.5, 11.5, hz * 0.45 + 35.5 * wide];
    }
    var k = snap ? 1 : 1 - Math.exp(-dt * (mode === 'wide' ? 1.5 : 2.1));
    for (var i = 0; i < 3; i++) { this.camEye[i] += (eye[i] - this.camEye[i]) * k; this.camAt[i] += (at[i] - this.camAt[i]) * k; }
    // 手持ちカメラのようなごく小さなゆれ（画面が止まらない）
    var t = this.t;
    cam.eye = [this.camEye[0] + Math.sin(t * 0.31) * 0.14, this.camEye[1] + Math.sin(t * 0.43 + 1) * 0.1, this.camEye[2] + Math.sin(t * 0.23 + 2) * 0.12];
    cam.at = this.camAt.slice();
  };

  // ---------- 入力 ----------
  Game.prototype.pick = function (cx, cy) {
    var ray = H.screenRay(cx, cy), ham = this.ham, best = null;
    function sph(c, r) {
      var oc = V.sub(ray.o, c), b = V.dot(oc, ray.d), cc = V.dot(oc, oc) - r * r, disc = b * b - cc;
      if (disc < 0) return -1; return -b - Math.sqrt(disc);
    }
    // ハムスター
    var cands = [[ham.headWorld(), 3.1 + (this.cheekVis[0] + this.cheekVis[1]) * 1.2], [ham.bw[B.belly].p, 3.9], [ham.bw[B.pelvis].p, 3.7]];
    var tHam = 1e9;
    for (var i = 0; i < cands.length; i++) { var th = sph(cands[i][0], cands[i][1]); if (th > 0 && th < tHam) tHam = th; }
    if (tHam < 1e9) return { kind: 'ham', p: V.add(ray.o, V.mul(ray.d, tHam + 0.6)) };
    var wc = this.props.wheelCenter();
    var tw = sph(wc, L.wheelR + 0.6); if (tw > 0) return { kind: 'wheel' };
    var th2 = sph([L.house[0], L.house[1] + 4, L.house[2]], 6.6); if (th2 > 0) return { kind: 'house' };
    // 空（奥の壁より上＝窓や部屋が見えるところ）：次の季節を呼ぶ
    if (ray.d[2] < -0.01 && this.canCallSeason()) {
      var tz = (H.FLOOR.z0 - ray.o[2]) / ray.d[2];
      if (ray.o[1] + ray.d[1] * tz > 10.8) return { kind: 'sky' };
    }
    // 床
    var gy = 0.45, tg = (gy - ray.o[1]) / ray.d[1];
    if (ray.d[1] > -0.01 || tg < 0 || tg > 140) { tg = 70; }
    var gp = V.add(ray.o, V.mul(ray.d, tg));
    gp[0] = H.clamp(gp[0], -23, 23); gp[2] = H.clamp(gp[2], -17, 14);
    function inC(c, r) { var dx = gp[0] - c[0], dz = gp[2] - c[2]; return dx * dx + dz * dz < r * r; }
    if (inC(L.bowl, L.bowlR + 1.4)) return { kind: 'bowl', p: gp };
    if (inC(L.sand, L.sandR + 0.9)) return { kind: 'sand', p: gp };
    if (inC(L.hoard, 3.2) && this.pileN > 3) return { kind: 'house' };
    gp[1] = H.floorH(gp[0], gp[2]);
    return { kind: 'floor', p: gp, ray: ray };
  };
  Game.prototype.seedTargetFor = function (hit, ray) {
    // つまんだ種は床の少し上。ハムスターの近くでは口の高さへ寄せる
    var ham = this.ham, p = hit.p, mw = ham.mouthWorld();
    var d = Math.sqrt((p[0] - mw[0]) * (p[0] - mw[0]) + (p[2] - mw[2]) * (p[2] - mw[2]));
    var y = H.lerp(Math.max(mw[1], 5.0), p[1] + 3.6, H.smooth(2.5, 9, d));
    var tgt = [p[0], y, p[2]];
    // 画面上で顔に重ねたら、そのまま口もとへ届く（奥の床へ行ってしまわない）
    if (ray) {
      var tc = V.dot(V.sub(mw, ray.o), ray.d), pc = V.add(ray.o, V.mul(ray.d, tc)), dd = V.dist(pc, mw);
      var k = H.smooth(6.5, 3.0, dd);
      if (k > 0) { pc[1] = Math.max(pc[1], H.floorH(pc[0], pc[2]) + 1.0); tgt = V.lerp(tgt, pc, k); }
    }
    return tgt;
  };
  Game.prototype.bindInput = function () {
    var g = this, c = this.ham.gl.canvas;
    function pos(e) { var r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    function down(e) {
      e.preventDefault();
      if (H.audio) H.audio.unlock();
      g.lastInput = g.t; g.everInput = true;
      var xy = pos(e), hit = g.pick(xy[0], xy[1]), ptr = { x: xy[0], y: xy[1], t: g.t, seed: null, kind: hit.kind };
      g.pointers[e.pointerId] = ptr;
      if (hit.kind === 'ham') { g.pet = { id: e.pointerId, hit: hit.p, t: g.t }; if (H.audio) H.audio.squeak(); }
      else if (hit.kind === 'wheel') { g.request = 'wheel'; g.poke(L.wheel); }
      else if (hit.kind === 'sand') { g.request = 'sand'; g.poke(L.sand); }
      else if (hit.kind === 'house') { g.request = 'house'; g.poke(L.hoard); }
      else if (hit.kind === 'sky') { g.startSeason(); }
      else if (hit.kind === 'bowl') {
        // 皿に種をざらざら入れる
        var n = 0; for (var i = 0; i < 12; i++) { var s = g.addBowlSeed(true); if (s) { s.p[1] += i * 1.3; n++; } }
        g.request = 'bowl'; g.nextBowlT = 0;
        if (n === 0) g.poke(L.bowl);
      } else {
        // 床：種をつまんで置く（ドラッグで運べる）
        var grounds = g.groundSeeds();
        if (grounds.length > 36) g.removeSeed(grounds[0]);
        var tgt = g.seedTargetFor(hit, hit.ray);
        var s2 = g.newSeed([tgt[0], tgt[1] + 2.5, tgt[2]], 'held'); s2.target = tgt; s2.pointer = e.pointerId; ptr.seed = s2;
      }
      try { c.setPointerCapture(e.pointerId); } catch (err) { }
    }
    function move(e) {
      var ptr = g.pointers[e.pointerId]; if (!ptr) return;
      e.preventDefault(); g.lastInput = g.t;
      var xy = pos(e); ptr.x = xy[0]; ptr.y = xy[1];
      if (g.pet && g.pet.id === e.pointerId) {
        var hit = g.pick(xy[0], xy[1]);
        if (hit.kind === 'ham') { g.pet.hit = hit.p; if (H.audio && g.rng.next() < 0.02) H.audio.squeak(); } else g.pet.hit = null;
      } else if (ptr.seed && ptr.seed.state === 'held') {
        var ray = H.screenRay(xy[0], xy[1]), tg = (0.45 - ray.o[1]) / ray.d[1];
        if (ray.d[1] > -0.01 || tg < 0 || tg > 140) tg = 70;
        var gp = V.add(ray.o, V.mul(ray.d, tg)); gp[0] = H.clamp(gp[0], -23, 23); gp[2] = H.clamp(gp[2], -17, 14); gp[1] = H.floorH(gp[0], gp[2]);
        ptr.seed.target = g.seedTargetFor({ p: gp }, ray);
      }
    }
    function up(e) {
      var ptr = g.pointers[e.pointerId]; if (!ptr) return;
      delete g.pointers[e.pointerId];
      if (g.pet && g.pet.id === e.pointerId) { g.pet = null; g.happyT = 0.8; }
      if (ptr.seed && ptr.seed.state === 'held') { ptr.seed.state = 'fall'; ptr.seed.v = [0, -2, 0]; ptr.seed.bounces = 0; ptr.seed.age = 0; }
    }
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    // iOS は指を離した瞬間でないと音が解錠されないことがある
    ['pointerup', 'touchend', 'click', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { if (H.audio) H.audio.unlock(); }, true); });
    ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'contextmenu', 'dblclick'].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }, { passive: false }); });
  };
  // 文字のない案内：しばらく触られないと、指のしるしが床をトントンする
  Game.prototype.hint = function (t) {
    var el = this.hintEl || (this.hintEl = document.getElementById('hint')); if (!el) return;
    var show = (!this.everInput && t > 6) || (this.everInput && t - this.lastInput > 40);
    if (show !== this.hintOn) { this.hintOn = show; el.className = show ? 'on' : ''; this.hintXY = null; }
    if (show) {
      // 指先が、ハムスターの手前の床（皿や砂場でないところ）を指すように置く
      var hp = this.ham.pos, x = H.clamp(hp[0] + 3.2, -14, 14), z = H.clamp(hp[2] + 6.0, -6, 11.5);
      var dx = x - L.bowl[0], dz = z - L.bowl[2]; if (dx * dx + dz * dz < Math.pow(L.bowlR + 1.6, 2)) x = L.bowl[0] + L.bowlR + 2.2;
      dx = x - L.sand[0]; dz = z - L.sand[2]; if (dx * dx + dz * dz < Math.pow(L.sandR + 1.3, 2)) x = L.sand[0] - L.sandR - 2.0;
      var sp = H.worldToScreen([x, H.floorH(x, z) + 0.2, z]), W = window.innerWidth, Hh = window.innerHeight;
      var bw = el.offsetWidth, bh = el.offsetHeight;
      var sx = H.clamp(sp[0], W * 0.12, W * 0.88), sy = H.clamp(sp[1], Hh * 0.3, Hh * 0.84);
      if (!this.hintXY) this.hintXY = [sx, sy];
      this.hintXY[0] += (sx - this.hintXY[0]) * 0.08; this.hintXY[1] += (sy - this.hintXY[1]) * 0.08;
      el.style.left = (this.hintXY[0] - bw * 34 / 120).toFixed(1) + 'px'; el.style.top = (this.hintXY[1] - bh * 38 / 150).toFixed(1) + 'px';
    }
  };
  // 触った場所のほうを見る
  Game.prototype.poke = function (p) { this.look = [p[0], p[1] + 2, p[2]]; this.sniff = 1; };

  Game.prototype.drawShadow = function (env) { this.props.drawShadow(env); };
  Game.prototype.draw = function (env) { this.props.draw(env); };
  Game.prototype.drawLate = function (env) { this.scene.drawFalling(env); };
  H.Game = Game;
})();
