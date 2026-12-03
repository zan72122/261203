// a06 — guinea pig brain + body animation. One instance per animal.
(function () {
  'use strict';
  var A = window.A06, M = A.M, U = A.U, PM = A.PigModel;

  function Pig(o) {
    this.gpu = o.gpu; this.name = o.name; this.scale = o.scale; this.voice = o.voice; this.idx = o.idx;
    this.pos = [o.x, 0, o.z]; this.yaw = o.yaw; this.pitch = 0; this.roll = 0;
    this.model = M.ident(); this.pose = PM.newPose(); this.sway = [0, 0, 0]; this.pets = []; this.lod = 1;
    this.speed = 0; this.yawRate = 0; this.vy = 0; this.air = false; this.spin = 0;
    this.state = 'idle'; this.sub = 'sit'; this.stateT = 0; this.subT = 1 + Math.random() * 2;
    this.target = [o.x, o.z]; this.look = null; this.lookYaw = 0; this.lookPitch = 0;
    this.chewing = 0; this.chewPh = Math.random() * 6; this.chewAmt = 0;
    this.call = null; this.callCool = 0; this.reply = 0;
    this.earFlick = [0, 0]; this.earT = 1 + Math.random() * 3; this.blinkT = 2 + Math.random() * 4; this.blink = 0;
    this.gait = Math.random() * 6; this.reachPitch = 0; this.rearT = 0;
    this.food = null; this.end = null; this.fat = 0; this.joy = 0; this.hops = 0; this.hopT = 0;
    this.squashV = 0; this.squashX = 0; this.petT = 0; this.petting = false; this.bliss = 0;
    this.sniff = 0; this.puffT = 0; this.tunnelDir = 1; this.tunnelPhase = 0; this.wait = 0;
    this.leafCell = null; this.leafScan = 0; this.biteT = 0; this.lidT = 0; this.nap = 0; this.yawn = 0;
    this.paws = [{ on: true, m: M.ident() }, { on: true, m: M.ident() }, { on: true, m: M.ident() }, { on: true, m: M.ident() }];
    this.prev = [o.x, 0, o.z]; this.lookCam = 0;
    // hay pile + rumble strut
    this.hidden = false; this.hayPhase = 0; this.hayT = 0; this.hayHat = 0; this.hatN = 0; this.hayLook = [o.x, 0.13, o.z];
    this.softT = 0; this.wig = 0; this.dive = 0; this.strutAmt = 0; this.strutPh = 0; this.rumpBase = 0; this.twistBase = 0; this.pitchX = 0; this.rollX = 0;
    this.updateModel();
  }
  A.Pig = Pig;
  var P = Pig.prototype;

  P.updateModel = function () { M.trs(this.pos[0], this.pos[1], this.pos[2], this.yaw, this.pitch + this.pitchX, this.roll + this.rollX, this.scale, this.model); };
  P.fwd = function () { return [Math.cos(this.yaw), -Math.sin(this.yaw)]; };
  P.mouthWorld = function () { return M.xform(this.model, PM.deform(this.pose, PM.MOUTH)); };
  P.toLocal = function (q) {
    var dx = q[0] - this.pos[0], dy = q[1] - this.pos[1], dz = q[2] - this.pos[2], c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = 1 / this.scale;
    return [(dx * c - dz * s) * k, dy * k, (dx * s + dz * c) * k];
  };
  P.busy = function () { return this.state !== 'idle' && this.state !== 'goto'; };

  P.setState = function (s, sub) {
    if (this.food && s !== 'seek' && s !== 'eat') { if (this.food.eaters[this.end] === this) this.food.eaters[this.end] = null; this.food = null; }
    if (this.state === 'hay' && s !== 'hay') { this.hidden = false; this.hayPhase = 0; this.softT = 1.6; if (A.Hay && A.Hay.user === this) A.Hay.user = null; }
    this.state = s; this.sub = sub || ''; this.stateT = 0; this.chewing = 0;
    if (s !== 'seek' && s !== 'eat' && s !== 'leaf') { this.rearTarget = 0; }
    this.wait = 0;
  };

  // ---- voice ----
  P.wheek = function (W, n, strength) {
    if (this.call && this.call.t < this.call.dur * 0.6) return;
    n = n || 1; strength = strength || 1;
    this.call = { t: 0, dur: 0.34 * n + 0.1, n: n, kind: 'wheek' };
    this.callCool = 1.2;
    if (A.Audio) A.Audio.wheek(this.voice, n, strength, this.pan());
    W.heard(this, 'wheek');
  };
  P.putt = function (W, n) {
    if (this.call) return;
    n = n || 2 + ((Math.random() * 3) | 0);
    this.call = { t: 0, dur: 0.13 * n, n: n, kind: 'putt' };
    this.callCool = 0.8;
    if (A.Audio) A.Audio.putt(this.voice, n, this.pan());
    W.heard(this, 'putt');
  };
  P.pan = function () { return U.clamp(this.pos[0] / 0.45, -1, 1); };

  // ---- movement primitives ----
  P.steer = function (tx, tz, maxSpeed, arrive, dt) {
    var d = Math.hypot(tx - this.pos[0], tz - this.pos[2]);
    var w = A.world.route(this, tx, tz), via = w[0] !== tx || w[1] !== tz;
    var dx = w[0] - this.pos[0], dz = w[1] - this.pos[2], dw = Math.hypot(dx, dz);
    var diff = dw > 0.008 ? U.angDiff(this.yaw, Math.atan2(-dz, dx)) : 0;
    this.yawRate = U.damp(this.yawRate, U.clamp(diff * 6.5, -5.5, 5.5), 10, dt);
    var sp = d > arrive ? maxSpeed * (via ? 1 : U.clamp((d - arrive) / 0.07, 0.2, 1)) * U.clamp(1 - Math.abs(diff) / 1.5, 0.08, 1) : 0;
    this.speed = U.damp(this.speed, sp, 9, dt);
    return d;
  };
  P.face = function (tx, tz, dt) {
    var dx = tx - this.pos[0], dz = tz - this.pos[2];
    var diff = U.angDiff(this.yaw, Math.atan2(-dz, dx));
    this.yawRate = U.damp(this.yawRate, U.clamp(diff * 5, -4, 4), 10, dt);
    this.speed = U.damp(this.speed, 0, 9, dt);
    return Math.abs(diff);
  };
  // servo the mouth onto world point T; returns remaining distance
  P.reach = function (T, dt, maxSp) {
    var m = this.mouthWorld(), f = this.fwd();
    var mouthFwd = (m[0] - this.pos[0]) * f[0] + (m[2] - this.pos[2]) * f[1];
    var dx = T[0] - this.pos[0], dz = T[2] - this.pos[2], d = Math.hypot(dx, dz);
    if (d > 0.2) { var w = A.world.route(this, T[0], T[2]); if (w[0] !== T[0] || w[1] !== T[2]) { dx = w[0] - this.pos[0]; dz = w[1] - this.pos[2]; d = Math.max(d, 0.3); } }
    var diff = d > 0.02 ? U.angDiff(this.yaw, Math.atan2(-dz, dx)) : 0;
    this.yawRate = U.damp(this.yawRate, U.clamp(diff * 7, -5.5, 5.5), 12, dt);
    var err = d - mouthFwd;
    var sp = U.clamp(err * 6, -0.1, maxSp || 0.34) * U.clamp(1 - Math.abs(diff) / 1.1, 0.04, 1);
    this.speed = U.damp(this.speed, sp, 12, dt);
    var ey = T[1] - m[1], near = Math.abs(err) < 0.09;
    if (near) {
      var step = U.clamp(Math.abs(ey) * 30, 0, 1);
      if (ey > 0.003) { if (this.reachPitch < 0.4) this.reachPitch += 2.4 * step * dt; else this.rearTarget = Math.min(1.05, (this.rearTarget || 0) + 1.7 * step * dt); }
      else if (ey < -0.003) { if ((this.rearTarget || 0) > 0) this.rearTarget = Math.max(0, this.rearTarget - 1.7 * step * dt); else this.reachPitch -= 2.4 * step * dt; }
    } else { this.rearTarget = U.damp(this.rearTarget || 0, 0, 3, dt); this.reachPitch = U.damp(this.reachPitch, 0, 3, dt); }
    this.reachPitch = U.clamp(this.reachPitch, -0.6, 0.42);
    this.reaching = 1;
    return Math.hypot(T[0] - m[0], T[1] - m[1], T[2] - m[2]);
  };
  P.hop = function (v, spin) {
    if (this.air) return;
    this.air = true; this.vy = v; this.spin = spin || 0; this.twistV = (Math.random() - 0.5) * 2;
    if (A.Audio) A.Audio.hop(this.voice, this.pan());
  };
  P.popcorn = function (n) { this.setState('popcorn'); this.hops = n || 2; this.hopT = 0.05; this.joy = 1; };

  // ---- brain ----
  P.think = function (dt, W) {
    var T = A.Scene.tunnel, PL = A.Scene.plate, s, d, f;
    this.stateT += dt; this.subT -= dt; this.softT = Math.max(0, this.softT - dt);
    this.look = null; this.reaching = 0;
    this.wiggle = 0; this.diving = 0; this.strut = 0; this.hayHumpT = 0; this.hayCoverT = 0; this.hayShakeT = 0;
    var st = this.state;

    // a giant leaf trumps everything calm
    if (W.giant && W.giant.landed && (st === 'idle' || st === 'goto' || st === 'beg' || st === 'strut') && !this.air) { this.setState('leaf'); st = 'leaf'; this.leafScan = 0; }
    // notice food
    if ((st === 'idle' || st === 'goto' || st === 'beg' || st === 'strut') && !W.giant) {
      f = W.findFood(this);
      if (f) { this.setState('seek'); this.food = f.food; this.end = f.end; f.food.eaters[f.end] = this; st = 'seek'; if (Math.random() < 0.6 && this.callCool <= 0) this.wheek(W, 1 + ((Math.random() * 2) | 0), 0.8); }
    }

    if (st === 'idle') {
      // while the hay pile has the stage nobody wanders in front of it
      if (W.hayShow && this.pos[0] > 0.075 && this.sub !== 'watch' && this.sub !== 'nap') { this.sub = 'watch'; this.subT = 2 + Math.random(); this.lookPt = W.hayShow; }
      if (this.subT <= 0) this.pickIdle(W);
      s = this.sub;
      if (s === 'sit') { this.speed = U.damp(this.speed, 0, 8, dt); this.yawRate = U.damp(this.yawRate, 0, 8, dt); this.look = this.lookPt; }
      else if (s === 'watch') {
        if (W.hayShow && this.pos[0] > 0.075) {
          // the audience sits to one side so the view of the pile stays clear
          var seat = W.clampPt([0.04 - this.idx * 0.1, -0.36 + this.idx * 0.08]);
          this.steer(seat[0], seat[1], 0.3, 0.02, dt);
        } else if (this.lookPt) this.face(this.lookPt[0], this.lookPt[2], dt); else this.subT = 0;
        this.look = this.lookPt;
      }
      else if (s === 'walk' || s === 'sniff') {
        d = this.steer(this.target[0], this.target[1], s === 'sniff' ? 0.09 : 0.2, 0.03, dt);
        if (s === 'sniff') { this.sniff = 1; this.look = [this.pos[0] + Math.cos(this.yaw) * 0.2, -0.02, this.pos[2] - Math.sin(this.yaw) * 0.2]; }
        if (d < 0.035) { this.sub = 'sit'; this.subT = 0.6 + Math.random() * 1.6; this.lookPt = null; }
      } else if (s === 'follow') {
        var L = this.leader, lf = L.fwd();
        d = this.steer(L.pos[0] - lf[0] * 0.2, L.pos[2] - lf[1] * 0.2, 0.3, 0.02, dt);
        this.look = L.pos;
        if (L.state === 'tunnel' && this.subT > 0.2) { this.goTunnel(W, L.tunnelDir); }
      } else if (s === 'nap') {
        this.speed = U.damp(this.speed, 0, 8, dt); this.yawRate = U.damp(this.yawRate, 0, 8, dt); this.nap = 1;
      }
      if (this.callCool <= 0 && Math.random() < dt * 0.11 && s !== 'nap') this.putt(W);
    } else if (st === 'goto') {
      d = this.steer(this.target[0], this.target[1], 0.42, 0.03, dt);
      if (d < 0.04 || this.stateT > 4) { this.setState('idle', 'sniff'); this.target = [this.pos[0] + Math.cos(this.yaw) * 0.03, this.pos[2] - Math.sin(this.yaw) * 0.03]; this.subT = 1.6; }
    } else if (st === 'beg') {
      // trot to the plate, sit up and ask
      var bx = PL.x - 0.14 - this.idx * 0.035, bz = PL.z - 0.1 - this.idx * 0.075;
      d = Math.hypot(bx - this.pos[0], bz - this.pos[2]);
      if (d > 0.05 && this.sub !== 'ask') this.steer(bx, bz, 0.3, 0.03, dt);
      else {
        this.sub = 'ask'; this.face(W.camX, 0.8, dt); this.look = W.camPt; this.rearTarget = 0.38;
        this.wait -= dt;
        if (this.wait <= 0) { this.wheek(W, 2 + ((Math.random() * 2) | 0), 1); this.wait = 1.6 + Math.random() * 1.4; }
      }
      if (this.stateT > 7) this.setState('idle', 'sit');
    } else if (st === 'seek' || st === 'eat') {
      f = this.food;
      if (!f || f.done || f.eaters[this.end] !== this) { this.food = null; this.setState('idle', 'sit'); this.subT = 0.4; }
      else {
        var tp = f.reachPoint(this.end);
        d = this.reach(tp, dt, f.state === 'held' ? 0.42 : 0.36);
        this.look = tp;
        if (d < 0.02 || (f.attached[this.end] && d < 0.05)) {
          if (this.state !== 'eat') { this.state = 'eat'; this.stateT = 0; f.attached[this.end] = true; if (A.Audio) A.Audio.crunch(f.type, this.pan()); }
          this.chewing = 1;
          f.consume(this.end, dt * (f.type === 'carrot' ? 0.021 : 0.036));
        } else if (this.state === 'eat' && d > 0.06) { this.state = 'seek'; f.attached[this.end] = false; this.chewing = 0; }
        else if (this.state === 'eat') this.chewing = 1;
        if (this.stateT > 14 && this.state === 'seek') { this.setState('idle', 'sit'); }
        if (f.done) { W.foodDone(f, this); }
      }
    } else if (st === 'leaf') {
      var gi = W.giant;
      if (!gi || gi.finished) { this.leafCell = null; if (this.state === 'leaf') this.setState('idle', 'sit'); this.subT = 0.5; }
      else {
        this.leafScan -= dt;
        if (this.leafScan <= 0 || !this.leafCell) { this.leafCell = W.nearestLeafCell(this); this.leafScan = 0.3; }
        if (this.leafCell) {
          d = this.reach(this.leafCell, dt, 0.4);
          this.look = this.leafCell;
          if (d < 0.024) {
            this.chewing = 1; this.biteT -= dt;
            if (this.biteT <= 0) { W.biteLeaf(this, this.leafCell); this.biteT = 0.4 + Math.random() * 0.16; this.leafScan = 0; this.dip = 1; }
          }
        }
      }
    } else if (st === 'pet') {
      this.speed = U.damp(this.speed, 0, 10, dt); this.yawRate = U.damp(this.yawRate, 0, 10, dt);
      this.bliss = U.damp(this.bliss, 1, 1.2, dt);
      if (!this.petting) { this.petT -= dt; if (this.petT <= 0) { if (this.bliss > 0.7 && Math.random() < 0.6) this.popcorn(1); else this.setState('idle', 'sit'); this.subT = 1; } }
    } else if (st === 'tunnel') {
      var en = T.world(-this.tunnelDir * (T.len / 2 + 0.13), 0), ou = T.world(this.tunnelDir * (T.len / 2 + 0.16), 0);
      if (this.wait > 0) { this.wait -= dt; this.speed = U.damp(this.speed, 0, 8, dt); this.yawRate = U.damp(this.yawRate, 0, 8, dt); this.look = [T.x, 0.05, T.z]; }
      else if (this.tunnelPhase === 0) {
        // take turns: the nearest goes in first, the others line up nose to tail behind it
        var q = 0, dme = Math.hypot(en[0] - this.pos[0], en[1] - this.pos[2]), oi, op, od, near = false;
        for (oi = 0; oi < W.pigs.length; oi++) {
          op = W.pigs[oi];
          if (op === this || op.state !== 'tunnel' || op.wait > 0) continue;
          od = Math.hypot(en[0] - op.pos[0], en[1] - op.pos[2]);
          if (op.tunnelPhase === 1) { if (od < 0.15) near = true; }
          else if (od < dme || (od === dme && op.idx < this.idx)) q++;
        }
        if (near) q++;
        if (q > 0) {
          var wp = W.clampPt(T.world(-this.tunnelDir * (T.len / 2 + 0.13 + 0.17 * q), 0));
          this.steer(wp[0], wp[1], 0.34, 0.03, dt); this.look = [en[0], 0.05, en[1]];
        } else {
          d = this.steer(en[0], en[1], 0.38, 0.02, dt);
          if (d < 0.05) this.tunnelPhase = 1;
        }
        if (this.stateT > 14) this.setState('idle', 'sit');
      } else {
        d = this.steer(ou[0], ou[1], 0.4, 0.01, dt);
        this.inTunnel = Math.abs(T.local(this.pos[0], this.pos[2])[0]) < T.len / 2 + 0.09;
        // out the far end (a whole body clear of it): trot on a little so the next one has room to come out
        if (T.local(this.pos[0], this.pos[2])[0] * this.tunnelDir > T.len / 2 + 0.1 || d < 0.04 || this.stateT > 16) {
          this.inTunnel = false; this.joy = 0.6; if (Math.random() < 0.6) this.putt(W, 3);
          this.setState('goto'); this.target = W.clampPt([U.clamp(this.pos[0] * 0.4 + (Math.random() - 0.5) * 0.3, -0.2, 0.2), -0.34 + Math.random() * 0.3]);
        }
      }
    } else if (st === 'popcorn') {
      this.speed = U.damp(this.speed, 0, 6, dt);
      if (!this.air) {
        this.hopT -= dt;
        if (this.hopT <= 0) {
          if (this.hops > 0) { this.hops--; this.hop(1.25 + Math.random() * 0.5, (Math.random() - 0.5) * 9); this.hopT = 0.16 + Math.random() * 0.12; }
          else { this.setState('idle', 'sit'); this.subT = 0.8; }
        }
      }
    } else if (st === 'startle') {
      this.speed = U.damp(this.speed, 0, 10, dt); this.yawRate = U.damp(this.yawRate, 0, 10, dt);
      this.look = W.attention || W.camPt;
      if (this.stateT > this.wait0) this.setState('idle', 'sit');
    } else if (st === 'hay') {
      this.thinkHay(dt, W);
    } else if (st === 'strut') {
      this.thinkStrut(dt, W);
    }
    if (this.state !== 'tunnel') this.inTunnel = false;
    if (this.state !== 'pet') this.bliss = U.damp(this.bliss, 0, 0.8, dt);
    if (this.state !== 'idle' || this.sub !== 'nap') this.nap = 0;
  };

  P.pickIdle = function (W) {
    var r = Math.random(), T = A.Scene.tunnel, hp = W.hayPig(), ot;
    this.lookPt = null;
    if (W.hayShow) {
      // the others mostly sit and watch
      if (r < 0.8) { this.sub = 'watch'; this.subT = 1.4 + Math.random() * 1.6; this.lookPt = W.hayShow; }
      else { this.sub = 'sit'; this.subT = 0.8 + Math.random(); this.lookPt = Math.random() < 0.5 ? W.camPt : W.hayShow; }
      return;
    }
    if (this.fat > 0.06 && r < 0.5) { this.sub = 'nap'; this.subT = 5 + Math.random() * 5; return; }
    if (W.hungry > 0.5 && r < 0.3 && !W.anyFood() && !W.quiet) { this.setState('beg'); return; }
    if (r < 0.26) { this.sub = 'sit'; this.subT = 1.2 + Math.random() * 2.2; var o = W.others(this); this.lookPt = Math.random() < 0.4 ? W.camPt : (o.length && Math.random() < 0.6 ? o[(Math.random() * o.length) | 0].pos : null); if (Math.random() < 0.12) this.yawn = 1.1; }
    else if (r < 0.54) { this.sub = 'sniff'; this.target = W.randomPoint(this, 0.22); this.subT = 3 + Math.random() * 2; }
    else if (r < 0.76) { this.sub = 'walk'; this.target = W.randomPoint(this, 0.6); this.subT = 4; }
    else if (r < 0.84 && !W.quiet) { this.goTunnel(W); }
    else if (r < 0.91 && !W.quiet && W.hayFree() && W.t - W.hayEndT > 12) { this.goHay(W, {}); }
    else if (r < 0.95 && !W.quiet && !W.giant && W.t - (W.lastStrut || -99) > 24 && W.strutMate(this)) { this.goStrut(W, W.strutMate(this)); }
    else { ot = W.others(this); if (ot.length) { this.sub = 'follow'; this.leader = ot[(Math.random() * ot.length) | 0]; this.subT = 3 + Math.random() * 3; } else { this.sub = 'sit'; this.subT = 1; } }
  };
  P.goTunnel = function (W, dir, delay) {
    var T = A.Scene.tunnel;
    this.setState('tunnel');
    this.tunnelDir = dir || (T.local(this.pos[0], this.pos[2])[0] < 0 ? 1 : -1);
    // never head-on: go the same way as anyone already on their way through
    for (var i = 0; i < W.pigs.length; i++) { var o = W.pigs[i]; if (o !== this && o.state === 'tunnel') { this.tunnelDir = o.tunnelDir; break; } }
    this.tunnelPhase = 0; this.wait = delay || 0;
  };
  // ---- the hay pile: in head first, along underneath, peek out somewhere else ----
  var FACE_IN = Math.PI / 2, FACE_OUT = -Math.PI / 2;
  P.goHay = function (W, o) {
    var Hy = A.Hay;
    this.setState('hay'); this.hayPhase = 0; this.hayT = 0; this.wait = o.delay || 0; this.nap = 0;
    this.hayIn = U.clamp(o.x !== undefined ? o.x : this.pos[0], Hy.X0, Hy.XIN);      // (the right-hand end of the pile is past the edge of the mat: nobody can walk up to it, they only come OUT there)
    this.hayOut = o.out !== undefined ? U.clamp(o.out, Hy.X0, Hy.X1) : Hy.otherX(this.hayIn);
    this.hayHero = !!o.hero; this.hayPeeks = 0; this.hayPath = null; this.hayPause = 0; this.emitT = 0;
    Hy.user = this;
  };
  P.turnTo = function (yaw, dt, gain) { this.yawRate = U.damp(this.yawRate, U.clamp(U.angDiff(this.yaw, yaw) * (gain || 6), -5, 5), 10, dt); };
  // way points under the pile: [x, z, speed, pause on arrival]
  P.makeHayPath = function (outX, wander) {
    var Hy = A.Hay, k = this.scale / 0.27, zb = Hy.cz - 0.05 - Math.random() * 0.03, x = this.pos[0], path = [];
    var v = wander && this.hayHero ? 0.62 : 1;                                                 // the first one takes its time: the moving hump is the show
    if (wander) {
      path.push([x + (outX > x ? 0.02 : -0.02), zb, 0.17 * v, 0.3]);                           // straight in toward the back...
      path.push([(x + outX) / 2 + (Math.random() - 0.5) * 0.04, zb + 0.045, 0.2 * v, 0.55 / v]); // ...along under the top, a stop half way...
    }
    path.push([outX, zb + 0.01, 0.24 * v, 0.12]);                                              // ...on to where it will come out
    path.push([outX, Hy.frontZ(outX) - 0.21 * k, 0.15, 0]);
    return path;
  };
  P.thinkHay = function (dt, W) {
    var Hy = A.Hay, k = this.scale / 0.27, ph = this.hayPhase, ez, dep, d, wp, dx, dz;
    this.hayT += dt;
    this.hayLook[0] = this.pos[0]; this.hayLook[2] = this.pos[2];
    if (ph === 0) {
      // trot up to the pile
      ez = Hy.frontZ(this.hayIn);
      if (this.wait > 0) { this.wait -= dt; this.speed = U.damp(this.speed, 0, 8, dt); this.yawRate = U.damp(this.yawRate, 0, 8, dt); this.look = Hy.top; this.stateT = 0; return; }
      d = this.steer(this.hayIn, ez + 0.17 * k, 0.4, 0.02, dt);
      this.look = [this.hayIn, 0.06, ez - 0.03];
      if (d < 0.035) { this.hayPhase = 1; this.hayT = 0; }
      else if (this.stateT > 8) this.setState('idle', 'sit');
    } else if (ph === 1) {
      // nose to the hay: a sniff, a wiggle of the rump...
      ez = Hy.frontZ(this.pos[0]);
      d = Math.abs(U.angDiff(this.yaw, FACE_IN));
      this.turnTo(FACE_IN, dt); this.speed = U.damp(this.speed, 0, 9, dt);
      this.sniff = 1; this.look = [this.pos[0], 0.03, ez - 0.02];
      if (d < 0.6) this.wiggle = 1;
      if ((this.hayT > 0.8 && d < 0.2) || this.hayT > 1.9) {
        this.hayPhase = 2; this.hayT = 0; this.emitT = 0;
        Hy.puff(this.pos[0], 0.03, ez, 10, 0.55, 0, 0.5);
        if (A.Audio) A.Audio.hay(0.5, this.pan(), 1);
        W.hayWatch(this);
      }
    } else if (ph === 2) {
      // ...and in it goes, head first; the rump is the last thing to disappear
      ez = Hy.frontZ(this.pos[0]); dep = ez - this.pos[2];
      this.turnTo(FACE_IN, dt);
      this.speed = U.damp(this.speed, this.hayT < 0.2 ? 0.55 : 0.16, 14, dt);
      this.wiggle = 1; this.diving = 1; this.hayCoverT = 1; this.hayShakeT = 0.8;
      this.emitT -= dt;
      if (this.emitT <= 0) { this.emitT = 0.07; Hy.puff(this.pos[0], 0.05, ez + 0.01, 2, 0.45, 0, 0.6); }
      if (dep > 0.2 * k) {
        this.hidden = true; this.hayPhase = 3; this.hayT = 0; this.hayPath = this.makeHayPath(this.hayOut, true); this.hayPause = 0.15;
        Hy.puff(this.pos[0], 0.06, ez, 8, 0.5, 0, 0.5); Hy.resetTrail(this);
        if (A.Audio) A.Audio.hay(0.35, this.pan(), 0.8);
      }
    } else if (ph === 3) {
      // gone. only the heaving of the pile shows where it is
      this.hayCoverT = 1; this.yawRate = 0;
      wp = this.hayPath[0]; dx = wp[0] - this.pos[0]; dz = wp[1] - this.pos[2]; d = Math.hypot(dx, dz);
      if (this.hayPause > 0) {
        this.hayPause -= dt; this.speed = U.damp(this.speed, 0, 14, dt);
        this.hayHumpT = 0.062 * k * (1 + 0.14 * Math.sin(W.t * 13)); this.hayShakeT = 0.45;
      } else {
        this.yaw += U.angDiff(this.yaw, Math.atan2(-dz, dx)) * Math.min(1, dt * 10);
        this.speed = U.damp(this.speed, wp[2], 9, dt);
        this.hayHumpT = 0.074 * k * (1 + 0.2 * Math.sin(W.t * 11)); this.hayShakeT = 1.15;
        this.emitT -= dt;
        if (this.emitT <= 0) {
          this.emitT = 0.12 + Math.random() * 0.14;
          Hy.puff(this.pos[0], Hy.heightAt(this.pos[0], this.pos[2]) + 0.07, this.pos[2], 1, 0.5);
          if (A.Audio) A.Audio.hayTick(this.pan());
        }
        if (d < 0.022) { this.hayPause = wp[3] || 0; this.hayPath.shift(); if (!this.hayPath.length) { this.hayPhase = 4; this.hayT = 0; } }
      }
      // a muffled call from inside (the others answer)
      if (this.callCool <= 0 && Math.random() < dt * 0.45) this.putt(W, 2);
      if (this.stateT > 40) this.hayPhase = 4;
    } else if (ph === 4) {
      // just inside the edge, facing out: the hay trembles for a moment...
      this.hayCoverT = 1; this.speed = U.damp(this.speed, 0, 14, dt); this.yawRate = 0;
      this.yaw += U.angDiff(this.yaw, FACE_OUT) * Math.min(1, dt * 12);
      this.hayHumpT = 0.06 * k * (1 + 0.3 * Math.sin(W.t * 27)); this.hayShakeT = 1.5;
      if (this.hayT > (this.hayHero && !this.hayPeeks ? 0.8 : 0.45)) {
        // ...and out pops a face
        ez = Hy.frontZ(this.pos[0]);
        this.hidden = false; this.hayPhase = 5; this.hayT = 0; this.hayPeeks++; this.yaw = FACE_OUT;
        this.hayHat = 1; this.earFlick = [1, 1]; this.joy = 0.6; this.blinkT = 0.6;
        this.peekDur = this.hayHero && this.hayPeeks === 1 ? 3.4 : 2.3 + Math.random() * 0.8;
        Hy.puff(this.pos[0], 0.07, ez, 12, 0.7, 0, 0.9);
        if (A.Audio) { A.Audio.pop(this.pan()); A.Audio.hay(0.25, this.pan(), 1); }
        this.call = null; this.wheek(W, 1, 1);
      }
    } else if (ph === 5) {
      // peeking: head out, body still under the hay
      ez = Hy.frontZ(this.pos[0]); dep = ez - this.pos[2];
      this.hayCoverT = 1; this.hayHumpT = 0.012 * k;
      this.turnTo(FACE_OUT, dt);
      this.speed = U.damp(this.speed, U.clamp((dep - 0.02 * k) * 16, -0.2, 0.8), 22, dt);
      d = this.hayT; dx = d > 0.9 && d < 1.55 ? -0.45 : d >= 1.55 && d < 2.2 ? 0.45 : 0;
      this.look = [W.camPt[0] + dx, W.camPt[1], W.camPt[2]];
      if (d > 2.2) this.chewing = 1;
      if (this.hayT > this.peekDur) { this.hayPhase = 6; this.hayT = 0; this.emitT = 0; }
    } else if (ph === 6) {
      // all the way out
      ez = Hy.frontZ(this.pos[0]); dep = ez - this.pos[2];
      // (heading back toward the middle of the mat if it came out at the far end)
      this.hayCoverT = 1; this.turnTo(FACE_OUT - U.clamp((this.pos[0] - 0.3) * 6, 0, 0.7) * U.smooth(0.02, 0.1, -dep / k + 0.02), dt);
      this.speed = U.damp(this.speed, 0.27, 8, dt);
      this.emitT -= dt;
      if (this.emitT <= 0 && dep > -0.08 * k) { this.emitT = 0.1; Hy.puff(this.pos[0], 0.05, ez, 1, 0.4, 0, 0.8); }
      if (dep < -0.16 * k) {
        var hero = this.hayHero;
        this.joy = 1;
        if (hero || Math.random() < 0.6) this.popcorn(hero ? 2 : 1); else { this.setState('idle', 'sit'); this.subT = 1; this.lookPt = W.camPt; }
      }
    } else if (ph === 7) {
      // ducking back under (peekaboo)
      ez = Hy.frontZ(this.pos[0]); dep = ez - this.pos[2];
      this.hayCoverT = 1; this.turnTo(FACE_OUT, dt);
      this.speed = U.damp(this.speed, -0.45, 16, dt);
      if (dep > 0.2 * k) {
        this.hidden = true; this.speed = 0; this.hayPhase = 3; this.hayT = 0; this.hayPause = 0.1;
        this.hayOut = Hy.otherX(this.pos[0]); this.hayPath = this.makeHayPath(this.hayOut, false);
        Hy.resetTrail(this);
      }
    }
  };
  // a finger on the pile / on the peeking face
  P.hayPoke = function (W, x) {
    var Hy = A.Hay;
    if (this.hayPhase === 3 && x !== undefined) { this.hayOut = U.clamp(x, Hy.X0, Hy.X1); this.hayPath = this.makeHayPath(this.hayOut, false); this.hayPause = 0; }
    else if (this.hayPhase === 5 && this.hayT > 0.25) { this.hayPhase = 7; this.hayT = 0; if (A.Audio) A.Audio.hay(0.25, this.pan(), 0.8); }
  };

  // ---- rumble strut: a low purring rumble, hips swaying, slowly round another pig ----
  P.goStrut = function (W, mate, dur) {
    var dx = this.pos[0] - mate.pos[0];
    this.setState('strut'); W.lastStrut = W.t; this.mate = mate; this.strutDur = dur || 4.8 + Math.random() * 1.2; this.rumbleT = 0.3; this.nap = 0;
    this.strutRight = Math.abs(dx) > 0.03 ? dx > 0 : mate.pos[0] < 0; this.strutSide = 1;
    if (mate.state === 'idle') { mate.sub = 'watch'; mate.subT = this.strutDur + 0.5; mate.lookPt = this.pos; mate.nap = 0; }
  };
  P.thinkStrut = function (dt, W) {
    var o = this.mate, ok = o && !o.hidden && !o.air && o.state !== 'tunnel' && o.state !== 'hay';
    if (!ok || this.stateT > this.strutDur || W.giant) {
      this.setState('idle', 'sit'); this.subT = 1.2; this.lookPt = o ? o.pos : null;
      if (ok && o.state === 'idle') { o.reply = 0.25; o.replyKind = 'putt'; o.sub = 'walk'; o.target = W.randomPoint(o, 0.35); o.subT = 3; }
      return;
    }
    // to and fro along an arc beside the other one, on the side nearer the front (never hidden behind it)
    var mx = this.strutRight ? 1 : -1, cur = Math.atan2(this.pos[2] - o.pos[2], (this.pos[0] - o.pos[0]) * mx);
    if (cur < -0.2) this.strutSide = 1; else if (cur > 1.25) this.strutSide = -1;
    var ang = cur + this.strutSide * 0.8;
    var tp = W.clampPt([o.pos[0] + Math.cos(ang) * 0.2 * mx, o.pos[2] + Math.sin(ang) * 0.2]);
    if (this.steer(tp[0], tp[1], 0.075, 0.01, dt) < 0.07) this.strutSide = -this.strutSide;     // something in the way (the hay, the edge of the mat): turn back
    this.look = o.pos; this.strut = 1;
    this.rumbleT -= dt;
    if (this.rumbleT <= 0) { this.rumbleT = 1.6; this.rumbling = 1.4; if (A.Audio) A.Audio.rumble(this.voice, 1.4, this.pan()); }
  };

  P.startle = function (dur) { if (this.state === 'idle' || this.state === 'goto') { this.setState('startle'); this.wait0 = dur || 0.8; this.puffT = 0.5; } };

  // ---- body: integrate motion + build the pose ----
  P.animate = function (dt, W) {
    var p = this.pose, t = W.t, i;
    // integrate
    this.yaw += this.yawRate * dt;
    var f = this.fwd();
    this.pos[0] += f[0] * this.speed * dt; this.pos[2] += f[1] * this.speed * dt;
    // jump physics
    if (this.air) {
      this.vy -= 9.8 * dt; this.pos[1] += this.vy * dt; this.yaw += this.spin * dt;
      if (this.pos[1] <= 0 && this.vy < 0) { this.pos[1] = 0; this.air = false; this.squashV = -2.6; this.spin = 0; if (A.Audio) A.Audio.thump(this.pan()); }
    }
    // landing squash spring
    this.squashV += (-this.squashX * 220 - this.squashV * 16) * dt; this.squashX += this.squashV * dt;
    var spN = U.clamp(Math.abs(this.speed) / 0.3, 0, 1.4);
    this.gait += dt * (6 + 22 * spN) * (this.speed >= 0 ? 1 : -1);
    var bob = this.air ? 0 : Math.abs(Math.sin(this.gait)) * 0.0035 * spN * (this.scale / 0.27);
    if (!this.air) this.pos[1] = bob;
    // head look
    var ly = 0, lp = 0, lk = this.look;
    if (lk) {
      var q = this.toLocal(lk), hx = q[0] - 0.17, hy = q[1] - 0.2;
      ly = U.clamp(Math.atan2(q[2], Math.max(0.05, hx)), -0.95, 0.95);
      lp = U.clamp(Math.atan2(hy, Math.hypot(hx, q[2])), -0.6, 0.6);
    }
    this.lookYaw = U.damp(this.lookYaw, ly, 7, dt); this.lookPitch = U.damp(this.lookPitch, lp, 7, dt);
    // chew cycle
    this.chewAmt = U.damp(this.chewAmt, this.chewing, 10, dt);
    this.chewPh += dt * 6.283 * (4.6 + 0.8 * Math.sin(t * 1.3 + this.idx));
    var ch = this.chewAmt, cs = Math.sin(this.chewPh);
    // calls
    var callOpen = 0, callPulse = 0;
    if (this.call) {
      var c = this.call; c.t += dt;
      var per = c.kind === 'wheek' ? 0.34 : 0.13, ph = (c.t % per) / per;
      if (c.kind === 'wheek') { callOpen = Math.sin(Math.min(1, ph * 1.25) * Math.PI); callPulse = callOpen; }
      else { callOpen = 0.25 * Math.sin(ph * Math.PI); callPulse = callOpen * 0.5; }
      if (c.t >= c.dur) this.call = null;
    }
    this.callCool -= dt;
    if (this.reply > 0) { this.reply -= dt; if (this.reply <= 0 && !this.call && this.state !== 'pet' && !this.nap) { if (this.replyKind === 'wheek') this.wheek(W, 1 + ((Math.random() * 2) | 0), 0.9); else this.putt(W); } }
    // yawn
    var yw = 0;
    if (this.yawn > 0) { this.yawn -= dt; yw = Math.sin(U.clamp(1 - this.yawn / 1.1, 0, 1) * Math.PI); }
    // nose: constant twitch, faster when sniffing
    this.sniff = U.damp(this.sniff, 0, 2, dt);
    var nz = Math.sin(t * (17 + 14 * this.sniff) + this.idx * 2.1) * (0.45 + 0.55 * this.sniff) * (0.6 + 0.4 * Math.sin(t * 0.7 + this.idx));
    // blink + lids
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 0.16; this.blinkT = 2.5 + Math.random() * 5; }
    if (this.blink > 0) this.blink -= dt;
    var lid = this.blink > 0 ? Math.sin((0.16 - this.blink) / 0.16 * Math.PI) : 0;
    lid = Math.max(lid, this.bliss * 0.62, this.nap ? 0.93 : 0, yw * 0.8, this.joy > 0.5 && this.air ? 0.3 : 0);
    this.lidT = U.damp(this.lidT, lid, this.blink > 0 ? 40 : 5, dt);
    // ears
    this.earT -= dt;
    if (this.earT <= 0) { this.earFlick[Math.random() < 0.5 ? 0 : 1] = 1; if (Math.random() < 0.4) this.earFlick = [1, 1]; this.earT = 0.8 + Math.random() * 3.5; }
    for (i = 0; i < 2; i++) this.earFlick[i] = Math.max(0, this.earFlick[i] - dt * 7);
    var earBase = 0.12 * ch * cs + callPulse * 0.5 - this.bliss * 0.25 + (this.air ? 0.5 : 0) - spN * 0.12;
    p.earL = earBase + Math.sin(this.earFlick[0] * Math.PI) * 0.55; p.earR = earBase + Math.sin(this.earFlick[1] * Math.PI) * 0.55;
    // rear-up + reach
    var rt = this.reaching || this.state === 'beg' ? (this.rearTarget || 0) : 0;
    p.rear = U.damp(p.rear, rt + (this.air ? 0.25 * Math.sin(t * 20) : 0), 7, dt);
    if (!this.reaching) this.reachPitch = U.damp(this.reachPitch, 0, 4, dt);
    this.dip = U.damp(this.dip || 0, 0, 7, dt);
    // hay pile (rump wiggle, nose-down dive) and the rumble strut (slow sway of the hips)
    this.wig = U.damp(this.wig, this.wiggle || 0, 9, dt); this.dive = U.damp(this.dive, this.diving || 0, 7, dt);
    this.strutAmt = U.damp(this.strutAmt, this.strut || 0, 4, dt);
    this.strutPh += dt * 6.283 * 1.5;
    this.rumbling = Math.max(0, (this.rumbling || 0) - dt);
    var wg = Math.sin(t * 19 + this.idx) * this.wig, sw = Math.sin(this.strutPh) * this.strutAmt;
    this.pitchX = -0.13 * this.dive; this.rollX = wg * 0.045 + sw * 0.17;
    // compose pose
    var napK = this.nap ? 1 : 0;
    this.napAmt = U.damp(this.napAmt || 0, napK, 1.5, dt);
    p.headYaw = this.lookYaw * (1 - this.napAmt);
    p.headPitch = (this.reaching ? this.reachPitch : this.lookPitch * 0.9) - this.dive * 0.32 - this.strutAmt * 0.06 + callPulse * 0.22 + yw * 0.3 - ch * 0.04 * cs - this.dip * 0.12 - this.sniff * 0.05 * Math.sin(t * 9) - this.napAmt * 0.2 + this.bliss * 0.12;
    p.headRoll = U.damp(p.headRoll, (this.state === 'startle' || (this.sub === 'sit' && this.lookPt === W.camPt) ? 0.22 * (this.idx % 2 ? 1 : -1) : 0) + ch * 0.03 * Math.sin(this.chewPh * 0.5), 5, dt);
    p.bend = U.damp(p.bend, U.clamp(-this.yawRate * 0.11, -0.5, 0.5), 8, dt);
    this.rumpBase = U.damp(this.rumpBase, U.clamp(-this.yawRate * 0.06, -0.3, 0.3) + Math.sin(this.gait) * 0.05 * spN, 8, dt);
    p.rumpBend = this.rumpBase + wg * 0.3 + sw * 0.5;
    p.jaw = Math.max(ch * (0.5 + 0.5 * cs) * 0.75, callOpen * 0.9, yw * 1.3);
    p.chewSide = ch * Math.sin(this.chewPh * 0.5 + 0.6) * 0.9;
    p.cheek = ch * (0.35 + 0.3 * Math.sin(this.chewPh + 1.2));
    p.nose = nz + ch * 0.5 * cs;
    p.breath = (this.nap ? 0.02 : 0.011) * Math.sin(t * (this.nap ? 3.2 : 8.5 + 6 * spN) + this.idx * 1.7) + this.bliss * 0.006 * Math.sin(t * 70) + (this.rumbling > 0 ? this.strutAmt * 0.007 * Math.sin(t * 72) : 0);
    this.fat = Math.max(0, this.fat - dt * 0.0022);
    p.fat = U.damp(p.fat, this.fat, 1.2, dt);
    var tun = this.inTunnel ? 0.1 : 0;
    p.squash = U.damp(p.squash, tun + this.bliss * 0.13 + this.napAmt * 0.12 + this.wig * (1 - this.dive) * 0.07 + this.strutAmt * 0.04, 5, dt) * 1.0;
    p.squash = U.clamp(p.squash + this.squashX * 0.9 * 0.2, -0.12, 0.3);
    p.stretch = U.damp(p.stretch, (this.reaching ? U.clamp(p.rear * 0.16, 0, 0.16) : 0) + this.napAmt * 0.07 + spN * 0.03 + (this.air ? 0.1 : 0) + callPulse * 0.03 + yw * 0.1, 6, dt);
    this.puffT = Math.max(0, this.puffT - dt);
    p.puff = U.damp(p.puff, this.bliss * 0.18 + (this.puffT > 0 ? 0.3 : 0) + (this.air ? 0.15 : 0) + this.strutAmt * 0.2, 6, dt);
    this.twistBase = U.damp(this.twistBase, this.air ? (this.twistV || 0) * 0.9 : 0, 9, dt);
    p.twist = this.twistBase - sw * 0.4 + wg * 0.1;
    p.lid = this.lidT;
    this.pitch = U.damp(this.pitch, this.air ? U.clamp(this.vy * 0.12, -0.3, 0.3) : Math.sin(this.gait * 2) * 0.012 * spN, 10, dt);
    this.roll = U.damp(this.roll, Math.sin(this.gait) * 0.035 * spN, 10, dt);
    this.joy = Math.max(0, this.joy - dt * 0.4);
    // fur inertia: hair lags behind motion
    var vx = (this.pos[0] - this.prev[0]) / Math.max(dt, 1e-3), vyy = (this.pos[1] - this.prev[1]) / Math.max(dt, 1e-3), vz = (this.pos[2] - this.prev[2]) / Math.max(dt, 1e-3);
    this.sway[0] = U.damp(this.sway[0], U.clamp(-vx * 0.5, -0.5, 0.5), 9, dt);
    this.sway[1] = U.damp(this.sway[1], U.clamp(-vyy * 0.35, -0.6, 0.6), 9, dt);
    this.sway[2] = U.damp(this.sway[2], U.clamp(-vz * 0.5, -0.5, 0.5), 9, dt);
    this.prev[0] = this.pos[0]; this.prev[1] = this.pos[1]; this.prev[2] = this.pos[2];
    // petting strokes fade
    for (i = this.pets.length - 1; i >= 0; i--) { this.pets[i].w -= dt * 0.7; if (this.pets[i].w <= 0) this.pets.splice(i, 1); }
    this.updateModel();
    this.updatePaws(spN);
    // stalks of hay riding on its head drop off one by one once it is out (sooner if it jumps)
    if (this.hayHat > 0 && this.state !== 'hay') this.hayHat = Math.max(0, this.hayHat - dt * (this.air ? 0.6 : 0.085));
    var hat = A.Render.hat, hn = hat ? Math.round(hat.n * Math.min(1, this.hayHat)) : 0;
    if (hn < this.hatN && !this.hidden && A.Hay) { var hw = M.xform(this.model, PM.deform(this.pose, [0.2, 0.37, 0])); A.Hay.puff(hw[0], hw[1], hw[2], 1, 0.12); }
    this.hatN = hn;
  };

  var PAW = [[0.215, 0.118, 0.35], [0.215, -0.118, -0.35], [-0.2, 0.172, 0.9], [-0.2, -0.172, -0.9]];
  P.updatePaws = function (spN) {
    var c = Math.cos(this.yaw), s = Math.sin(this.yaw), sc = this.scale, k = sc / 0.27 * 0.86, rear = this.pose.rear, sq = 1 + 0.55 * this.pose.squash + this.pose.fat;
    for (var i = 0; i < 4; i++) {
      var d = PAW[i], pw = this.paws[i], ph = this.gait + (i === 0 || i === 3 ? 0 : Math.PI);
      var lx = d[0] + Math.sin(ph) * 0.03 * spN, lz = d[1] * (i < 2 ? 1 : sq), y = this.pos[1] + Math.max(0, Math.cos(ph)) * 0.004 * spN * k;
      var pitch = 0, yawOff = d[2];
      if (i > 1 && this.strutAmt > 0.01) y += Math.max(0, (i === 2 ? 1 : -1) * Math.sin(this.strutPh)) * 0.011 * k * this.strutAmt;
      if (i < 2 && rear > 0.1) {
        var q = M.xform(this.model, PM.deform(this.pose, [0.2, 0.035, d[1] * 0.62]));
        M.trs(q[0], q[1], q[2], this.yaw - yawOff * 0.3, -0.5 + rear * 0.2, 0, k, pw.m);
        continue;
      }
      if (this.air) { y = this.pos[1] + 0.01 * k; pitch = i < 2 ? 0.5 : -0.6; }
      var wx = this.pos[0] + (lx * c + lz * s) * sc, wz = this.pos[2] + (-lx * s + lz * c) * sc;
      M.trs(wx, y, wz, this.yaw - yawOff, pitch, 0, k, pw.m);
    }
  };
})();
