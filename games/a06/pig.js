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
    this.updateModel();
  }
  A.Pig = Pig;
  var P = Pig.prototype;

  P.updateModel = function () { M.trs(this.pos[0], this.pos[1], this.pos[2], this.yaw, this.pitch, this.roll, this.scale, this.model); };
  P.fwd = function () { return [Math.cos(this.yaw), -Math.sin(this.yaw)]; };
  P.mouthWorld = function () { return M.xform(this.model, PM.deform(this.pose, PM.MOUTH)); };
  P.toLocal = function (q) {
    var dx = q[0] - this.pos[0], dy = q[1] - this.pos[1], dz = q[2] - this.pos[2], c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = 1 / this.scale;
    return [(dx * c - dz * s) * k, dy * k, (dx * s + dz * c) * k];
  };
  P.busy = function () { return this.state !== 'idle' && this.state !== 'goto'; };

  P.setState = function (s, sub) {
    if (this.food && s !== 'seek' && s !== 'eat') { if (this.food.eaters[this.end] === this) this.food.eaters[this.end] = null; this.food = null; }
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
    this.stateT += dt; this.subT -= dt;
    this.look = null; this.reaching = 0;
    var st = this.state;

    // a giant leaf trumps everything calm
    if (W.giant && W.giant.landed && (st === 'idle' || st === 'goto' || st === 'beg') && !this.air) { this.setState('leaf'); st = 'leaf'; this.leafScan = 0; }
    // notice food
    if ((st === 'idle' || st === 'goto' || st === 'beg') && !W.giant) {
      f = W.findFood(this);
      if (f) { this.setState('seek'); this.food = f.food; this.end = f.end; f.food.eaters[f.end] = this; st = 'seek'; if (Math.random() < 0.6 && this.callCool <= 0) this.wheek(W, 1 + ((Math.random() * 2) | 0), 0.8); }
    }

    if (st === 'idle') {
      if (this.subT <= 0) this.pickIdle(W);
      s = this.sub;
      if (s === 'sit') { this.speed = U.damp(this.speed, 0, 8, dt); this.yawRate = U.damp(this.yawRate, 0, 8, dt); this.look = this.lookPt; }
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
    }
    if (this.state !== 'tunnel') this.inTunnel = false;
    if (this.state !== 'pet') this.bliss = U.damp(this.bliss, 0, 0.8, dt);
    if (this.state !== 'idle' || this.sub !== 'nap') this.nap = 0;
  };

  P.pickIdle = function (W) {
    var r = Math.random(), T = A.Scene.tunnel;
    this.lookPt = null;
    if (this.fat > 0.06 && r < 0.5) { this.sub = 'nap'; this.subT = 5 + Math.random() * 5; return; }
    if (W.hungry > 0.5 && r < 0.3 && !W.anyFood()) { this.setState('beg'); return; }
    if (r < 0.26) { this.sub = 'sit'; this.subT = 1.2 + Math.random() * 2.2; var o = W.others(this); this.lookPt = Math.random() < 0.4 ? W.camPt : (o.length && Math.random() < 0.6 ? o[(Math.random() * o.length) | 0].pos : null); if (Math.random() < 0.12) this.yawn = 1.1; }
    else if (r < 0.54) { this.sub = 'sniff'; this.target = W.randomPoint(this, 0.22); this.subT = 3 + Math.random() * 2; }
    else if (r < 0.78) { this.sub = 'walk'; this.target = W.randomPoint(this, 0.6); this.subT = 4; }
    else if (r < 0.88) { this.goTunnel(W); }
    else { var ot = W.others(this); if (ot.length) { this.sub = 'follow'; this.leader = ot[(Math.random() * ot.length) | 0]; this.subT = 3 + Math.random() * 3; } else { this.sub = 'sit'; this.subT = 1; } }
  };
  P.goTunnel = function (W, dir, delay) {
    var T = A.Scene.tunnel;
    this.setState('tunnel');
    this.tunnelDir = dir || (T.local(this.pos[0], this.pos[2])[0] < 0 ? 1 : -1);
    // never head-on: go the same way as anyone already on their way through
    for (var i = 0; i < W.pigs.length; i++) { var o = W.pigs[i]; if (o !== this && o.state === 'tunnel') { this.tunnelDir = o.tunnelDir; break; } }
    this.tunnelPhase = 0; this.wait = delay || 0;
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
    // compose pose
    var napK = this.nap ? 1 : 0;
    this.napAmt = U.damp(this.napAmt || 0, napK, 1.5, dt);
    p.headYaw = this.lookYaw * (1 - this.napAmt);
    p.headPitch = (this.reaching ? this.reachPitch : this.lookPitch * 0.9) + callPulse * 0.22 + yw * 0.3 - ch * 0.04 * cs - this.dip * 0.12 - this.sniff * 0.05 * Math.sin(t * 9) - this.napAmt * 0.2 + this.bliss * 0.12;
    p.headRoll = U.damp(p.headRoll, (this.state === 'startle' || (this.sub === 'sit' && this.lookPt === W.camPt) ? 0.22 * (this.idx % 2 ? 1 : -1) : 0) + ch * 0.03 * Math.sin(this.chewPh * 0.5), 5, dt);
    p.bend = U.damp(p.bend, U.clamp(-this.yawRate * 0.11, -0.5, 0.5), 8, dt);
    p.rumpBend = U.damp(p.rumpBend, U.clamp(-this.yawRate * 0.06, -0.3, 0.3) + Math.sin(this.gait) * 0.05 * spN, 8, dt);
    p.jaw = Math.max(ch * (0.5 + 0.5 * cs) * 0.75, callOpen * 0.9, yw * 1.3);
    p.chewSide = ch * Math.sin(this.chewPh * 0.5 + 0.6) * 0.9;
    p.cheek = ch * (0.35 + 0.3 * Math.sin(this.chewPh + 1.2));
    p.nose = nz + ch * 0.5 * cs;
    p.breath = (this.nap ? 0.02 : 0.011) * Math.sin(t * (this.nap ? 3.2 : 8.5 + 6 * spN) + this.idx * 1.7) + this.bliss * 0.006 * Math.sin(t * 70);
    this.fat = Math.max(0, this.fat - dt * 0.0022);
    p.fat = U.damp(p.fat, this.fat, 1.2, dt);
    var tun = this.inTunnel ? 0.1 : 0;
    p.squash = U.damp(p.squash, tun + this.bliss * 0.13 + this.napAmt * 0.12, 5, dt) * 1.0;
    p.squash = U.clamp(p.squash + this.squashX * 0.9 * 0.2, -0.12, 0.3);
    p.stretch = U.damp(p.stretch, (this.reaching ? U.clamp(p.rear * 0.16, 0, 0.16) : 0) + this.napAmt * 0.07 + spN * 0.03 + (this.air ? 0.1 : 0) + callPulse * 0.03 + yw * 0.1, 6, dt);
    this.puffT = Math.max(0, this.puffT - dt);
    p.puff = U.damp(p.puff, this.bliss * 0.18 + (this.puffT > 0 ? 0.3 : 0) + (this.air ? 0.15 : 0), 6, dt);
    p.twist = U.damp(p.twist, this.air ? (this.twistV || 0) * 0.9 : 0, 9, dt);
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
  };

  var PAW = [[0.215, 0.118, 0.35], [0.215, -0.118, -0.35], [-0.2, 0.172, 0.9], [-0.2, -0.172, -0.9]];
  P.updatePaws = function (spN) {
    var c = Math.cos(this.yaw), s = Math.sin(this.yaw), sc = this.scale, k = sc / 0.27 * 0.86, rear = this.pose.rear, sq = 1 + 0.55 * this.pose.squash + this.pose.fat;
    for (var i = 0; i < 4; i++) {
      var d = PAW[i], pw = this.paws[i], ph = this.gait + (i === 0 || i === 3 ? 0 : Math.PI);
      var lx = d[0] + Math.sin(ph) * 0.03 * spN, lz = d[1] * (i < 2 ? 1 : sq), y = this.pos[1] + Math.max(0, Math.cos(ph)) * 0.004 * spN * k;
      var pitch = 0, yawOff = d[2];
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
