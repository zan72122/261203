// a06 — world rules: vegetables, the giant leaf, call-and-response, collisions, director.
(function () {
  'use strict';
  var A = window.A06, M = A.M, U = A.U, R = A.Render, Sc = A.Scene, PM = A.PigModel;
  var W = (A.world = { pigs: [], foods: [], giant: null, t: 0, hint: { x: 0, y: 0, a: 0 }, hungry: 0, chain: 0, fed: 0, plateWob: 0 });
  W.camPt = [0, 0.22, 0.7]; W.camX = 0;
  var GRIP_Y = 0.165;

  // ---------- play area ----------
  W.xMax = function (z) { return U.lerp(0.13, 0.4, U.clamp((0.1 - z) / 0.8, 0, 1)); };
  W.clampPt = function (p) {
    p[1] = U.clamp(p[1], -0.73, 0.08);
    var xm = W.xMax(p[1]); p[0] = U.clamp(p[0], -xm, xm);
    var PL = Sc.plate, dx = p[0] - PL.x, dz = p[1] - PL.z, d = Math.hypot(dx, dz), rr = PL.r + 0.07;
    if (d < rr) { p[0] = PL.x + dx / (d || 1) * rr; p[1] = PL.z + dz / (d || 1) * rr; }
    var T = Sc.tunnel, l = T.local(p[0], p[1]);
    if (Math.abs(l[0]) < T.len / 2 + 0.06 && Math.abs(l[1]) < T.hw + 0.08) { var w = T.world(l[0], T.hw + 0.1); p[0] = w[0]; p[1] = w[1]; }
    var fz = A.Hay.frontZ(p[0]) + 0.1; if (p[1] < fz) p[1] = fz;        // the hay corner: stay in front of the pile
    return p;
  };
  W.randomPoint = function (pig, range) {
    var a = Math.random() * 6.28, r = range * (0.4 + 0.6 * Math.random());
    return W.clampPt([pig.pos[0] + Math.cos(a) * r, pig.pos[2] + Math.sin(a) * r]);
  };
  // --- walking round things (tunnel = rotated rectangle, plate = circle) ---
  function segRect(a, b, hu, hv) {
    var t0 = 0, t1 = 1, dx = b[0] - a[0], dy = b[1] - a[1], p = [-dx, dx, -dy, dy], q = [a[0] + hu, hu - a[0], a[1] + hv, hv - a[1]];
    for (var i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-9) { if (q[i] < 0) return false; }
      else { var r = q[i] / p[i]; if (p[i] < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } }
    }
    return t0 < t1;
  }
  W.route = function (pig, tx, tz) {
    var T = Sc.tunnel, PL = Sc.plate, k = pig.scale / 0.27, out = [tx, tz], i;
    if (!(pig.state === 'tunnel' && pig.tunnelPhase === 1)) {
      var a = T.local(pig.pos[0], pig.pos[2]), b = T.local(tx, tz), hu = T.len / 2 + 0.055 * k, hv = T.hw + 0.075 * k;
      if (segRect(a, b, hu, hv)) {
        // shortest way round its corners — never by a corner outside the pen
        // (the gap behind the tunnel is closed off by the back wall, so that side is a dead end)
        var cu = hu + 0.06, cv = hv + 0.06, N = [a, [cu, cv], [cu, -cv], [-cu, cv], [-cu, -cv], b], ok = [true], db = [1e9, 1e9, 1e9, 1e9, 1e9, 0], nx = [], j, r;
        for (i = 1; i < 5; i++) { var cw = T.world(N[i][0], N[i][1]); ok[i] = cw[1] > -0.775 && cw[1] < 0.11 && Math.abs(cw[0]) < W.xMax(cw[1]) + 0.06; }
        for (r = 0; r < 4; r++) for (i = 4; i >= 0; i--) {
          if (!ok[i]) continue;
          for (j = 1; j < 6; j++) {
            if (j === i || db[j] > 1e8 || (j < 5 && !ok[j]) || segRect(N[i], N[j], hu * 0.97, hv * 0.97)) continue;
            var dd = Math.hypot(N[j][0] - N[i][0], N[j][1] - N[i][1]) + db[j];
            if (dd < db[i] - 1e-6) { db[i] = dd; nx[i] = j; }
          }
        }
        var best = nx[0] > 0 && nx[0] < 5 ? N[nx[0]] : null;
        if (best) out = T.world(best[0], best[1]);
      }
    }
    var dx = out[0] - pig.pos[0], dz = out[1] - pig.pos[2], L2 = dx * dx + dz * dz;
    if (L2 > 1e-6) {
      var t = ((PL.x - pig.pos[0]) * dx + (PL.z - pig.pos[2]) * dz) / L2;
      if (t > 0 && t < 1) {
        var ox = pig.pos[0] + dx * t - PL.x, oz = pig.pos[2] + dz * t - PL.z, od = Math.hypot(ox, oz), RR = PL.r + 0.075 * k;
        if (od < RR) { if (od < 1e-4) { ox = -dz; oz = dx; od = Math.hypot(ox, oz); } out = [PL.x + ox / od * (RR + 0.05), PL.z + oz / od * (RR + 0.05)]; }
      }
    }
    return out;
  };
  W.others = function (pig) { var o = []; for (var i = 0; i < W.pigs.length; i++) if (W.pigs[i] !== pig) o.push(W.pigs[i]); return o; };
  W.anyFood = function () { return W.foods.length > 0 || !!W.giant; };

  // ---------- voices: call and response ----------
  W.heard = function (pig, kind) {
    W.chain += 1;
    for (var i = 0; i < W.pigs.length; i++) {
      var o = W.pigs[i];
      if (o === pig || o.reply > 0 || o.call || o.state === 'pet' || o.nap) continue;
      var chance = (kind === 'wheek' ? 0.62 : 0.42) / (1 + W.chain * 0.45);
      if (Math.random() < chance) { o.reply = 0.28 + Math.random() * 0.55; o.replyKind = kind; }
    }
  };
  W.chorus = function (n, gap) {
    for (var i = 0; i < W.pigs.length; i++) {
      var o = W.pigs[i];
      if (o.state === 'pet' || o.nap && Math.random() < 0.3) continue;
      o.reply = 0.05 + i * (gap || 0.3) + Math.random() * 0.15; o.replyKind = 'wheek'; o.nap = 0;
      if (o.sub === 'nap') { o.sub = 'sit'; o.subT = 1; }
    }
    W.chain = 0;
  };

  // ---------- small vegetables ----------
  function Food(type, grip) {
    this.type = type; this.len = type === 'carrot' ? Sc.CARROT_L : Sc.LEAF_L;
    this.sA = 0; this.sB = this.len; this.D = [0, 1, 0]; this.up = [0, 0, 1];
    this.grip = grip.slice(); this.O = [grip[0], grip[1] - this.len, grip[2]];
    this.state = 'held'; this.eaters = { A: null, B: null }; this.attached = { A: false, B: false };
    this.done = false; this.vy = 0; this.variant = (Math.random() * 2) | 0; this.flop = 0; this.flutter = 0.02; this.age = 0;
    this.swing = [0, 0]; this.gv = [0, 0, 0]; this.hv = null;
  }
  var F = Food.prototype;
  F.rem = function () { return this.sB - this.sA; };
  F.endPoint = function (e) { var s = e === 'A' ? this.sA : this.sB; return [this.O[0] + this.D[0] * s, this.O[1] + this.D[1] * s, this.O[2] + this.D[2] * s]; };
  F.reachPoint = function (e) {
    var pig = this.eaters[e], k = pig ? pig.scale / 0.27 : 1, restY = 0.031 * k, m, p;
    if (this.state === 'held') {
      if (this.attached.A && pig) {
        m = pig.mouthWorld();
        var gx = this.grip[0] - m[0], gy = this.grip[1] - m[1], gz = this.grip[2] - m[2], gl = Math.hypot(gx, gy, gz) || 1, r = this.rem() * 0.9;
        return [this.grip[0] - gx / gl * r, Math.max(restY, this.grip[1] - gy / gl * r), this.grip[2] - gz / gl * r];
      }
      p = this.endPoint('A'); return p;
    }
    var both = this.attached.A && this.attached.B && this.eaters.A && this.eaters.B;
    if (both) {
      var a = this.eaters.A.mouthWorld(), b = this.eaters.B.mouthWorld(), mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2;
      var dx = b[0] - a[0], dz = b[2] - a[2], dl = Math.hypot(dx, dz) || 1, h = this.rem() / 2 * (e === 'A' ? -1 : 1);
      return [mx + dx / dl * h, restY, mz + dz / dl * h];
    }
    if (this.attached[e] && pig) { m = pig.mouthWorld(); return [m[0], restY, m[2]]; }
    p = this.endPoint(e); p[1] = Math.max(p[1], 0.012); return p;
  };
  F.consume = function (e, amt) {
    if (e === 'A') this.sA += amt; else this.sB -= amt;
    if (this.rem() < 0.007) this.done = true;
  };
  function norm3(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; }
  F.update = function (dt) {
    var a = this.eaters.A, b = this.eaters.B, mA, mB, D = this.D, O = this.O, rem = this.rem(), k;
    this.age += dt;
    if (a && (a.food !== this)) { this.eaters.A = a = null; this.attached.A = false; }
    if (b && (b.food !== this)) { this.eaters.B = b = null; this.attached.B = false; }
    var atA = a && this.attached.A, atB = b && this.attached.B;
    if (this.state === 'held') {
      if (atA) {
        mA = a.mouthWorld();
        var g = [this.grip[0] - mA[0], this.grip[1] - mA[1], this.grip[2] - mA[2]], gl = Math.hypot(g[0], g[1], g[2]);
        if (gl > rem * 1.35 + 0.03) { this.attached.A = false; }
        else {
          if (gl > 0.004) { norm3(g); for (k = 0; k < 3; k++) D[k] = U.damp(D[k], g[k], 18, dt); norm3(D); }
          for (k = 0; k < 3; k++) O[k] = mA[k] - D[k] * this.sA;
          this.up = [0, 0, 1]; this.flutter = 0.012; return;
        }
      }
      // dangling from the fingers, swinging a little with the hand
      this.swing[0] = U.damp(this.swing[0], U.clamp(-this.gv[0] * 0.9, -0.7, 0.7), 5, dt);
      this.swing[1] = U.damp(this.swing[1], U.clamp(-this.gv[2] * 0.9, -0.7, 0.7), 5, dt);
      var tgt = norm3([-this.swing[0] + Math.sin(W.t * 3.1) * 0.04, 1, -this.swing[1]]);
      for (k = 0; k < 3; k++) D[k] = U.damp(D[k], tgt[k], 12, dt);
      norm3(D);
      for (k = 0; k < 3; k++) O[k] = this.grip[k] - D[k] * this.sB;
      this.up = [0, 0, 1]; this.flutter = 0.02;
      return;
    }
    this.flutter = U.damp(this.flutter, atA || atB ? 0.01 : 0, 4, dt);
    if (atA && atB) {
      mA = a.mouthWorld(); mB = b.mouthWorld();
      var d = norm3([mB[0] - mA[0], mB[1] - mA[1], mB[2] - mA[2]]), mid = (this.sA + this.sB) / 2;
      for (k = 0; k < 3; k++) { D[k] = U.damp(D[k], d[k], 16, dt); }
      norm3(D);
      for (k = 0; k < 3; k++) O[k] = (mA[k] + mB[k]) / 2 - D[k] * mid;
      this.up = [0, 1, 0];
      return;
    }
    if (atA || atB) {
      var pig = atA ? a : b, m = pig.mouthWorld(), f = pig.fwd(), sgn = atA ? 1 : -1;
      var dy = U.clamp((0.008 - m[1]) / Math.max(rem, 0.02), -0.95, 0.1) * sgn, h = Math.sqrt(Math.max(0, 1 - dy * dy));
      var t2 = [f[0] * h * sgn, dy, f[1] * h * sgn];
      for (k = 0; k < 3; k++) D[k] = U.damp(D[k], t2[k], 9, dt);
      norm3(D);
      var s = atA ? this.sA : this.sB;
      for (k = 0; k < 3; k++) O[k] = m[k] - D[k] * s;
      this.up = [0, 1, 0];
      return;
    }
    // free: fall and settle flat on the mat
    var lowY = Math.min(O[1] + D[1] * this.sA, O[1] + D[1] * this.sB);
    if (this.state === 'fall' || lowY > 0.012 || Math.abs(D[1]) > 0.08) {
      this.vy -= 6 * dt; O[1] += this.vy * dt;
      if (this.hv) { O[0] += this.hv[0] * dt; O[2] += this.hv[1] * dt; }
      var flat = norm3([D[0] + (Math.abs(D[0]) + Math.abs(D[2]) < 0.05 ? 0.3 : 0), 0, D[2]]);
      var rate = lowY < 0.02 ? 9 : 2.5;
      for (k = 0; k < 3; k++) D[k] = U.damp(D[k], flat[k], rate, dt);
      norm3(D);
      lowY = Math.min(O[1] + D[1] * this.sA, O[1] + D[1] * this.sB);
      var rest = this.type === 'carrot' ? 0.012 : 0.004;
      if (lowY < rest) {
        O[1] += rest - lowY;
        if (this.vy <= 0) { if (this.vy < -0.4 && A.Audio) A.Audio.thump(0, 0.25); this.vy = 0; this.hv = null; if (Math.abs(D[1]) < 0.08) this.state = 'ground'; }
      }
      this.up = [0, 1, 0];
    }
  };
  W.spawnFood = function (type, grip) {
    if (W.foods.length >= 5) { var old = W.foods[0]; for (var i = 0; i < W.foods.length; i++) if (W.foods[i].state !== 'held') { old = W.foods[i]; break; } old.done = true; }
    var f = new Food(type, grip);
    W.foods.push(f);
    W.plateWob = 1; W.hungry = 1;
    if (W.t - (W.lastChorus || -9) > 3) { W.chorus(2, 0.22); W.lastChorus = W.t; }
    return f;
  };
  // let go of it: it drops where it is — unless that is somewhere little legs cannot go
  // (on the plate, by the front edge, on the tunnel, outside the pen): then it is a gentle toss onto the mat
  W.releaseFood = function (f, tapped) {
    f.state = 'fall'; f.vy = 0; f.hv = [U.clamp(f.gv[0], -0.5, 0.5) * 0.5, U.clamp(f.gv[2], -0.5, 0.5) * 0.5];
    var m = (f.sA + f.sB) / 2, cx = f.O[0] + f.D[0] * m, cy = f.O[1] + f.D[1] * m, cz = f.O[2] + f.D[2] * m;
    var T = Sc.tunnel, PL = Sc.plate, tl = T.local(cx, cz);
    var bad = tapped || cz > 0.07 || cz < -0.72 || Math.abs(cx) > W.xMax(cz) || Math.hypot(cx - PL.x, cz - PL.z) < PL.r + 0.07 ||
      (Math.abs(tl[0]) < T.len / 2 + 0.07 && Math.abs(tl[1]) < T.hw + 0.09) || cz < A.Hay.frontZ(cx) + 0.07;
    if (!bad) return;
    var best = W.pigs[0], bd = 1e9, i;
    for (i = 0; i < W.pigs.length; i++) { var p = W.pigs[i], d = Math.hypot(p.pos[0] - cx, p.pos[2] - cz) + (p.busy() ? 0.3 : 0); if (d < bd) { bd = d; best = p; } }
    var tx = U.clamp(U.lerp(cx, best.pos[0], 0.6), -0.11, 0.07) + (Math.random() - 0.5) * 0.03, tz = U.clamp(U.lerp(cz, best.pos[2], 0.6), -0.3, -0.03);
    f.vy = 0.95;
    var tf = (f.vy + Math.sqrt(f.vy * f.vy + 12 * Math.max(0, cy - 0.012))) / 6;
    f.hv = [(tx - cx) / tf, (tz - cz) / tf];
  };
  W.findFood = function (pig) {
    var best = null, bd = 1e9, m = pig.pos;
    for (var i = 0; i < W.foods.length; i++) {
      var f = W.foods[i];
      if (f.done || f.age < 0.25) continue;
      var ends = f.state === 'held' ? ['A'] : ['A', 'B'];
      if (f.rem() < 0.05 && (f.eaters.A || f.eaters.B)) continue;
      for (var e = 0; e < ends.length; e++) {
        if (f.eaters[ends[e]]) continue;
        var p = f.endPoint(ends[e]), d = Math.hypot(p[0] - m[0], p[2] - m[2]);
        if (d < bd) { bd = d; best = { food: f, end: ends[e] }; }
      }
    }
    return best;
  };
  W.foodDone = function (f, pig) {
    if (f.counted) return; f.counted = true; f.done = true;
    W.fed++;
    var a = f.eaters.A, b = f.eaters.B, both = a && b && f.attached.A && f.attached.B;
    [a, b].forEach(function (p, i) {
      if (!p) return;
      p.food = null; p.fat = Math.min(0.2, p.fat + 0.012); p.joy = 1;
      if (both) { p.setState('startle'); p.wait0 = 0.7; p.puffT = 0.4; p.speed = -0.25; if (i === 0 && A.Audio) A.Audio.kiss(p.pan()); }
      else if (Math.random() < 0.5) p.popcorn(1 + ((Math.random() * 2) | 0));
      else { p.setState('idle', 'sit'); p.subT = 1.2; p.lookPt = W.camPt; p.chewLinger = 1.2; if (Math.random() < 0.7) { p.reply = 0.5; p.replyKind = 'wheek'; } }
    });
  };

  // ---------- the giant leaf ----------
  W.startGiant = function () {
    if (W.giant) return;
    var G = Sc.GIANT, yaw = 0.25 + (Math.random() - 0.5) * 0.5, cx = -0.01 + (Math.random() - 0.5) * 0.06, cz = -0.26;
    W.giant = { mask: Sc.newGiantMask(), cx: cx, cz: cz, yaw: yaw, L: G.L, Wd: G.W, y: 0.95, t: 0, landed: false, finished: false, flutter: 0.05, model: new Float32Array(16), D: [Math.cos(yaw), 0, -Math.sin(yaw)], fade: 0 };
    W.giant.Z = [-W.giant.D[2], 0, W.giant.D[0]];
    if (A.Audio) A.Audio.rustle(1.4);
    for (var i = 0; i < W.pigs.length; i++) { var p = W.pigs[i]; if (p.state === 'idle' || p.state === 'goto' || p.state === 'beg') { p.setState('startle'); p.wait0 = 1.5 + i * 0.1; } }
    W.attention = [cx, 0.5, cz];
    W.chorus(3, 0.38);
    W.giantCount = (W.giantCount || 0) + 1;
  };
  function giantToWorld(gi, u, v) {
    var a = (u - 0.5) * gi.L, b = (v - 0.5) * gi.Wd;
    return [gi.cx + gi.D[0] * a + gi.Z[0] * b, 0.013, gi.cz + gi.D[2] * a + gi.Z[2] * b];
  }
  function worldToGiant(gi, p) {
    var dx = p[0] - gi.cx, dz = p[2] - gi.cz;
    return [(dx * gi.D[0] + dz * gi.D[2]) / gi.L + 0.5, (dx * gi.Z[0] + dz * gi.Z[2]) / gi.Wd + 0.5];
  }
  W.nearestLeafCell = function (pig) {
    var gi = W.giant, mk = gi.mask, m = pig.mouthWorld(), best = null, bd = 1e9, f = pig.fwd();
    for (var j = 0; j < mk.GH; j++) for (var i = 0; i < mk.GW; i++) {
      if (!mk.cells[j * mk.GW + i]) continue;
      var p = giantToWorld(gi, (i + 0.5) / mk.GW, (j + 0.5) / mk.GH);
      var dx = p[0] - m[0], dz = p[2] - m[2], d = dx * dx + dz * dz;
      // prefer what is in front of the nose, and keep off the others' patch
      d -= (dx * f[0] + dz * f[1]) * 0.012;
      for (var q = 0; q < W.pigs.length; q++) { var o = W.pigs[q]; if (o !== pig && o.leafCell) { var ox = p[0] - o.leafCell[0], oz = p[2] - o.leafCell[2]; if (ox * ox + oz * oz < 0.0064) d += 0.02; } }
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  W.biteLeaf = function (pig, cell) {
    var gi = W.giant, m = pig.mouthWorld(), f = pig.fwd();
    var uv = worldToGiant(gi, [m[0] + f[0] * 0.006, 0, m[2] + f[1] * 0.006]), r = 0.0225 * (pig.scale / 0.27);
    Sc.biteGiant(gi.mask, uv[0], uv[1], r / gi.L, r / gi.Wd);
    gi.flutter = 0.012; pig.fat = Math.min(0.2, pig.fat + 0.0035);
    if (A.Audio) A.Audio.crunch('leaf', pig.pan());
    if (gi.mask.count <= gi.mask.total * 0.05) { gi.finished = true; }
  };
  W.updateGiant = function (dt) {
    var gi = W.giant; if (!gi) return;
    gi.t += dt;
    if (!gi.landed) {
      var k = U.clamp((gi.t - 1.1) / 1.7, 0, 1), e = 1 - Math.pow(1 - k, 2.2);
      gi.y = 0.95 * (1 - e);
      gi.flutter = 0.05 * (1 - e) + 0.004;
      if (k >= 1) { gi.landed = true; gi.y = 0; if (A.Audio) A.Audio.thump(0, 0.5); W.attention = null; }
    }
    gi.flutter = U.damp(gi.flutter, 0, 2.5, dt);
    var tilt = gi.landed ? 0 : Math.sin(gi.t * 3.3) * 0.5 * (gi.y / 0.95 + 0.1), sway = gi.landed ? 0 : Math.sin(gi.t * 2.1) * 0.12 * gi.y;
    var up = [gi.Z[0] * Math.sin(tilt), Math.cos(tilt), gi.Z[2] * Math.sin(tilt)];
    var O = [gi.cx - gi.D[0] * gi.L / 2 + gi.Z[0] * sway, gi.y + 0.003, gi.cz - gi.D[2] * gi.L / 2 + gi.Z[2] * sway];
    gi.model.set(Sc.axisModel(O, gi.D, up, gi.L, gi.L, gi.Wd));
    if (gi.finished) {
      gi.fade += dt;
      if (gi.fade > 0.25 && !gi.celebrated) {
        gi.celebrated = true;
        Sc.biteGiant(gi.mask, 0.5, 0.5, 2, 2);
        for (var i = 0; i < W.pigs.length; i++) { var p = W.pigs[i]; p.leafCell = null; if (p.state === 'hay') continue; p.fat = Math.min(0.22, p.fat + 0.1); p.setState('startle'); p.wait0 = 0.35 + i * 0.3; p.afterStartle = 'popcorn'; p.lookPt = W.camPt; }
        W.chorus(2, 0.3);
      }
      if (gi.fade > 0.6) {
        W.giant = null; W.nextGiant = W.t + 70 + Math.random() * 25; W.zoom = 0;
        if (W.giantCount === 1 && W.tunnelShow === 0) W.tunnelShow = W.t + 14;     // the log tunnel train comes after the first feast now
      }
    }
  };

  // ---------- collisions ----------
  function inHay(p) { return p.state === 'hay' && p.hayPhase >= 2; }
  function circles(p) { var f = p.fwd(), k = p.scale / 0.27, o = 0.062 * k * (1 - 0.6 * U.clamp(p.pose.rear, 0, 1)); return [[p.pos[0] + f[0] * o, p.pos[2] + f[1] * o], [p.pos[0] - f[0] * 0.062 * k, p.pos[2] - f[1] * 0.062 * k], (0.058 + 0.05 * p.fat) * k]; }
  W.collide = function () {
    var T = Sc.tunnel, PL = Sc.plate, i, j, a, b;
    for (i = 0; i < W.pigs.length; i++) {
      var p = W.pigs[i];
      for (j = i + 1; j < W.pigs.length; j++) {
        var q = W.pigs[j];
        if (p.air || q.air || p.hidden || q.hidden) continue;
        var ca = circles(p), cb = circles(q), rr = ca[2] + cb[2], lp = inHay(p), lq = inHay(q), wp = lp ? 0 : lq ? 2 : 1, wq = lq ? 0 : lp ? 2 : 1;
        for (a = 0; a < 2; a++) for (b = 0; b < 2; b++) {
          var dx = cb[b][0] - ca[a][0], dz = cb[b][1] - ca[a][1], d = Math.hypot(dx, dz);
          if (d < rr && d > 1e-5) {
            var push = (rr - d) * 0.5, soft = (p.inTunnel || q.inTunnel) ? 0.15 : 0.6;
            dx /= d; dz /= d;
            p.pos[0] -= dx * push * soft * wp; p.pos[2] -= dz * push * soft * wp; q.pos[0] += dx * push * soft * wq; q.pos[2] += dz * push * soft * wq;
          }
        }
      }
      var c = circles(p), r = c[2];
      // tunnel walls
      var tl;
      if (p.state === 'tunnel' && p.tunnelPhase === 1) { tl = T.local(p.pos[0], p.pos[2]); var tw = T.world(tl[0], tl[1] * 0.7); p.pos[0] = tw[0]; p.pos[2] = tw[1]; }
      else {
        for (a = 0; a < 2; a++) {
          tl = T.local(c[a][0], c[a][1]);
          var ex = Math.abs(tl[0]) - (T.len / 2 + r * 0.6), ez = Math.abs(tl[1]) - (T.hw + 0.014 + r * 0.8);
          if (ex < 0 && ez < 0) {
            var du = 0, dv = 0;
            if (Math.abs(tl[0]) > T.len / 2 - 0.01) du = (tl[0] > 0 ? -ex : ex) * 0.6; else dv = (tl[1] > 0 ? -ez : ez) * 0.6;
            p.pos[0] += T.ax[0] * du - T.ax[1] * dv; p.pos[2] += T.ax[1] * du + T.ax[0] * dv;
          }
        }
      }
      // plate
      for (a = 0; a < 2; a++) {
        var px = c[a][0] - PL.x, pz = c[a][1] - PL.z, pd = Math.hypot(px, pz), pr = PL.r + r * 0.7;
        if (pd < pr) { p.pos[0] += px / (pd || 1) * (pr - pd) * 0.5; p.pos[2] += pz / (pd || 1) * (pr - pd) * 0.5; }
      }
      if (inHay(p)) continue;
      // the hay pile (once it is there)
      var Hy = A.Hay;
      if (Hy.grow > 0.02) for (a = 0; a < 2; a++) {
        var hd = Hy.dn0(c[a][0], c[a][1]), lim = 1 + r * 0.55 / Hy.b;
        if (hd < lim) { var hg = Hy.grad(c[a][0], c[a][1]), pen = (lim - hd) * Hy.b * 0.5 * Math.min(1, Hy.grow * 1.5); if (hg[1] < 0.2) { hg[0] = 0; hg[1] = 1; } p.pos[0] += hg[0] * pen; p.pos[2] += hg[1] * pen; }
      }
      // stay on stage
      p.pos[2] = U.clamp(p.pos[2], -0.76, 0.1);
      var xm = W.xMax(p.pos[2]) + 0.03;
      // (one that has just come out of the far end of the hay strolls back onto the mat, it does not jump there)
      if (p.softT > 0 && p.pos[0] > xm) p.pos[0] = Math.max(xm, p.pos[0] - 0.3 * (W.dt || 0.016));
      else p.pos[0] = U.clamp(p.pos[0], -xm, xm);
    }
  };

  // ---------- director ----------
  // order of the show when nobody touches anything: hay pile -> rumble strut -> giant leaf -> log tunnel train
  W.nextGiant = 34; W.lastTouch = 0; W.touches = 0; W.zoom = 0; W.zoomAmt = 0; W.focus = [0, 0.04, -0.2]; W.tunnelShow = 0;
  W.hayAt = 3; W.hayStage = 0; W.hayEndT = 0; W.strutAt = -1; W.hayCam = 0; W.otherTouch = -99;
  var HAY_EYE = [0.19, 0.215, 0.26], HAY_TGT = [0.325, 0.065, -0.66], PEEK_EYE = [0.36, 0.17, 0], PEEK_TGT = [0.42, 0.06, -0.47];
  W.peekCam = 0;

  // ---------- the hay pile + the rumble strut ----------
  W.hayPig = function () { for (var i = 0; i < W.pigs.length; i++) if (W.pigs[i].state === 'hay') return W.pigs[i]; return null; };
  W.hayFree = function () { return A.Hay.ready() && !W.hayPig() && !W.giant; };
  // the others turn round to watch the pile
  W.hayWatch = function (pig) {
    for (var i = 0; i < W.pigs.length; i++) {
      var o = W.pigs[i];
      if (o !== pig && o.state === 'idle' && o.sub !== 'nap') { o.sub = 'watch'; o.subT = 2 + Math.random() * 1.5; o.lookPt = pig.hayLook; o.earFlick = [1, 1]; }
    }
  };
  // the nearest calm one trots over and dives in at x (to come out at `out`)
  W.sendToHay = function (x, out, hero, force) {
    var Hy = A.Hay;
    if (!Hy.ready() || W.hayPig()) return null;
    x = U.clamp(x, Hy.X0, Hy.X1);
    var best = null, bd = 1e9, ez = Hy.frontZ(x) + 0.17, i, p, d, s;
    for (i = 0; i < W.pigs.length; i++) {
      p = W.pigs[i]; s = p.state;
      if (p.air || !(s === 'idle' || s === 'goto' || s === 'beg' || s === 'startle' || s === 'strut' || (force && (s === 'seek' || s === 'eat' || s === 'leaf')))) continue;
      d = Math.hypot(p.pos[0] - x, p.pos[2] - ez) + (p.sub === 'nap' ? 0.5 : 0) + (s === 'eat' ? 0.6 : 0);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) { best.goHay(W, { x: x, out: out, hero: hero }); if (best.callCool <= 0) best.putt(W, 3); }
    return best;
  };
  // a finger on the pile: somebody goes in; if somebody is in there already, that is where the face comes out
  W.hayTap = function (x) {
    var hp = W.hayPig(), Hy = A.Hay;
    if (hp) hp.hayPoke(W, x);
    else if (!W.giant) { if (x > Hy.XIN) W.sendToHay(Math.max(Hy.X0, x - 0.2), x); else W.sendToHay(x); }     // touched the far end: in at the near side, out where the finger was
  };
  W.strutMate = function (pig) {
    var best = null, bd = 0.62, i, o, d;
    for (i = 0; i < W.pigs.length; i++) {
      o = W.pigs[i];
      if (o === pig || o.hidden || o.air || (o.state !== 'idle' && o.state !== 'goto') || o.sub === 'nap') continue;
      d = Math.hypot(o.pos[0] - pig.pos[0], o.pos[2] - pig.pos[2]);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  };
  W.startStrut = function () {
    // the one nearest the front does it, so the swaying rump is easy to see
    var best = null, bm = null, i, p, m;
    for (i = 0; i < W.pigs.length; i++) {
      p = W.pigs[i];
      if (p.state !== 'idle' || p.sub === 'nap' || p.air) continue;
      m = W.strutMate(p);
      if (m && (!best || p.pos[2] > best.pos[2])) { best = p; bm = m; }
    }
    if (best) best.goStrut(W, bm, 6.4);
    return !!best;
  };
  var hintS = { t: -1, from: [0, 0], to: [0, 0] };
  W.direct = function (dt) {
    var i, p;
    W.chain = Math.max(0, W.chain - dt * 0.9);
    W.hungry = Math.max(0, W.hungry - dt * 0.05);
    W.plateWob = Math.max(0, W.plateWob - dt * 3);
    // the hay pile is poured in a few seconds after the start; then one of them shows what it is for
    var Hy = A.Hay, hp = W.hayPig();
    if (W.hayStage === 0 && W.hayAt >= 0 && W.t > W.hayAt && !W.giant) {
      W.hayStage = 1; Hy.pour();
      if (A.Audio) A.Audio.hay(2.6, 0.5, 1.2);
      for (i = 0; i < W.pigs.length; i++) {
        p = W.pigs[i];
        if (p.state === 'goto' || p.state === 'beg') p.setState('idle', 'sit');
        if (p.state === 'idle') { p.sub = 'watch'; p.subT = 2.7 + i * 0.15; p.lookPt = Hy.top; p.puffT = 0.4; p.earFlick = [1, 1]; p.nap = 0; }
      }
      W.chorus(2, 0.3);
    } else if (W.hayStage === 1 && Hy.ready()) W.hayStage = 2;
    else if (W.hayStage === 2) { if (W.sendToHay(0.215, 0.425, true, W.t > W.hayAt + 26)) W.hayStage = 3; }
    else if (W.hayStage === 3 && !hp) {
      W.hayStage = 4; W.hayEndT = W.t; W.strutAt = W.t + 2.4;
      if (!A.qs || A.qs.giant === undefined) W.nextGiant = W.t + 16;
    }
    var hayBusy = !!hp || (W.hayAt >= 0 && W.hayStage > 0 && W.hayStage < 4);
    var sp = null; for (i = 0; i < W.pigs.length; i++) if (W.pigs[i].state === 'strut') sp = W.pigs[i];
    // one thing at a time: no wandering off into the log / the hay / a strut while the pile has the stage
    W.quiet = hayBusy || (W.hayAt >= 0 && W.hayStage === 0) || W.strutAt > 0;
    W.hayShow = hp ? (hp.hayPhase === 6 ? null : hp.hayLook) : (W.hayStage === 1 || W.hayStage === 2 ? Hy.top : null);   // what the audience looks at
    if (hp) W.hayEndT = Math.max(W.hayEndT, W.t);
    // every so often somebody goes for another burrow by itself
    if (W.hayStage === 4 && !W.quiet && !W.giant && !sp && W.t - W.hayEndT > 38 && W.t - W.lastTouch > 3 && !W.anyFood() && W.t < W.nextGiant - 14) W.sendToHay(Hy.X0 + Math.random() * (Hy.XIN - Hy.X0));
    // ...then a rumble strut
    if (W.strutAt > 0 && W.t > W.strutAt && !W.giant && !hp) { if (W.startStrut() || W.t > W.strutAt + 20) W.strutAt = -1; }
    // show off the log tunnel (after the first feast)
    if (W.tunnelShow > 0 && W.t > W.tunnelShow) {
      W.tunnelShow = -1;
      var en = Sc.tunnel.world(-Sc.tunnel.len / 2 - 0.13, 0);
      var o = W.pigs.slice().sort(function (a, b) { return Math.hypot(a.pos[0] - en[0], a.pos[2] - en[1]) - Math.hypot(b.pos[0] - en[0], b.pos[2] - en[1]); });
      for (i = 0; i < o.length; i++) if (o[i].state === 'idle') o[i].goTunnel(W, 1, i * 1.1);
    }
    // the big leaf
    if (!W.giant && W.t > W.nextGiant && (!hayBusy || W.t > W.nextGiant + 15)) {
      var held = false; for (i = 0; i < W.foods.length; i++) if (W.foods[i].state === 'held') held = true;
      if (!held || W.t > W.nextGiant + 6) { for (i = 0; i < W.foods.length; i++) if (W.foods[i].state !== 'held') W.foods[i].done = true; W.startGiant(); }
    }
    W.updateGiant(dt);
    if (W.giant) { W.zoom = W.giant.landed ? 0.42 : 0.12; W.focus = [W.giant.cx, 0.03, W.giant.cz]; }
    else {
      var eat = null; for (i = 0; i < W.pigs.length; i++) if (W.pigs[i].state === 'eat') eat = W.pigs[i];
      var hold = false; for (i = 0; i < W.foods.length; i++) if (W.foods[i].state === 'held' && !W.foods[i].attached.A) hold = true;
      if (eat && !hold) { W.zoom = 0.2; W.focus = [eat.pos[0] * 0.7, 0.04, eat.pos[2]]; }
      else if (sp && sp.mate && !hold) { W.zoom = 0.48; W.focus = [(sp.pos[0] + sp.mate.pos[0]) * 0.5, 0.04, (sp.pos[2] + sp.mate.pos[2]) * 0.5]; }
      else W.zoom = 0;
    }
    // after-startle follow-ups
    for (i = 0; i < W.pigs.length; i++) { p = W.pigs[i]; if (p.afterStartle && p.state !== 'startle') { if (p.afterStartle === 'popcorn') p.popcorn(4 + (i % 2)); p.afterStartle = null; } }
    // begging when nobody has fed them for a while
    if (!W.anyFood() && !W.quiet && !sp && W.t - W.lastTouch > 9 && W.t > 8 && Math.random() < dt * 0.12) {
      p = W.pigs[(Math.random() * W.pigs.length) | 0];
      if (p.state === 'idle' && p.sub !== 'nap') { p.setState('beg'); }
    }
    // hint hand: drag from the plate to a pig
    var idle = W.t - W.lastTouch;
    if (hintS.t < 0 && !W.giant && !W.quiet && !sp && W.t > W.hayEndT + 1.5 && ((W.touches === 0 && W.t > 6 && idle > 6) || idle > 28) && W.t - (W.lastHint || -99) > 12) {
      var best = W.pigs[0];
      for (i = 0; i < W.pigs.length; i++) if (W.pigs[i].pos[2] > best.pos[2]) best = W.pigs[i];
      hintS.t = 0; hintS.pig = best; W.lastHint = W.t;
    }
    if (hintS.t >= 0) {
      hintS.t += dt;
      var a = R.project([Sc.plate.x, 0.02, Sc.plate.z]), hg = hintS.pig, b = R.project([hg.pos[0], 0.1, hg.pos[2]]);
      var k = U.smooth(0.6, 2.4, hintS.t);
      W.hint.x = U.lerp(a[0], b[0], k); W.hint.y = U.lerp(a[1], b[1], k) - Math.sin(k * Math.PI) * 30;
      W.hint.a = U.smooth(0, 0.35, hintS.t) * (1 - U.smooth(2.9, 3.4, hintS.t));
      if (hintS.t > 3.4 || idle < 0.5 || W.giant || hayBusy || sp) { hintS.t = -1; W.hint.a = 0; }
    }
    // camera: gentle breathing sway + slow push-in on the action
    W.zoomAmt = U.damp(W.zoomAmt, W.zoom, 0.9, dt);
    var z = W.zoomAmt, cam = R.cam, be = [0, 0.25, 0.70], bt = [0, 0.04, -0.18];
    var fe = [W.focus[0] * 0.6, 0.2, W.focus[2] + 0.62];
    cam.eye[0] = U.lerp(be[0], fe[0], z) + Math.sin(W.t * 0.37) * 0.004;
    cam.eye[1] = U.lerp(be[1], fe[1], z) + Math.sin(W.t * 0.51 + 1) * 0.003;
    cam.eye[2] = U.lerp(be[2], fe[2], z);
    cam.target[0] = U.lerp(bt[0], W.focus[0], z) + Math.sin(W.t * 0.29 + 2) * 0.003;
    cam.target[1] = U.lerp(bt[1], W.focus[1], z); cam.target[2] = U.lerp(bt[2], W.focus[2], z);
    // the hay corner gets the stage while the pile is poured and while somebody is in it
    // (not while a finger is busy somewhere else: then the plate and the others stay in reach)
    var hayOn = !W.giant && !hold && W.t - W.otherTouch > 3.5 && (W.hayStage === 1 || (hp && hp.hayPhase >= 1)) ? 1 : 0;
    W.hayCam = U.damp(W.hayCam, hayOn, hayOn ? 1.5 : 1.1, dt);
    var hc = U.smooth(0, 1, W.hayCam), ci;
    for (ci = 0; ci < 3; ci++) { cam.eye[ci] = U.lerp(cam.eye[ci], HAY_EYE[ci], hc); cam.target[ci] = U.lerp(cam.target[ci], HAY_TGT[ci], hc); }
    // ...and a little closer still on the face that pops out
    var pk = hayOn && hp && hp.hayPhase === 5 ? 1 : 0;
    if (pk) { PEEK_EYE[0] = hp.pos[0] - 0.07; PEEK_EYE[2] = hp.pos[2] + 0.56; PEEK_TGT[0] = hp.pos[0] - 0.03; PEEK_TGT[2] = hp.pos[2] + 0.1; }
    W.peekCam = U.damp(W.peekCam, pk, pk ? 1.3 : 1.8, dt);
    var pc = U.smooth(0, 1, W.peekCam) * 0.62;
    if (pc > 0.001) for (ci = 0; ci < 3; ci++) { cam.eye[ci] = U.lerp(cam.eye[ci], PEEK_EYE[ci], pc); cam.target[ci] = U.lerp(cam.target[ci], PEEK_TGT[ci], pc); }
    W.camPt = [cam.eye[0], cam.eye[1] - 0.02, cam.eye[2]]; W.camX = cam.eye[0];
  };

  W.update = function (dt) {
    var i;
    W.t += dt; W.dt = dt;
    W.direct(dt);
    for (i = 0; i < W.pigs.length; i++) W.pigs[i].think(dt, W);
    for (i = 0; i < W.pigs.length; i++) W.pigs[i].animate(dt, W);
    W.collide();
    A.Hay.update(dt, W);
    for (i = W.foods.length - 1; i >= 0; i--) {
      var f = W.foods[i];
      if (f.done) { for (var e in f.eaters) { var pg = f.eaters[e]; if (pg && pg.food === f) { if (!f.counted) { pg.food = null; pg.setState('idle', 'sit'); } } } W.foods.splice(i, 1); continue; }
      f.update(dt);
    }
    // level of detail: nearer pigs get every hair
    for (i = 0; i < W.pigs.length; i++) {
      var p = W.pigs[i], d = Math.hypot(p.pos[0] - R.cam.eye[0], p.pos[2] - R.cam.eye[2]);
      p.lod = U.clamp(1.25 - d * 0.42, 0.5, 1);
    }
  };
  W.GRIP_Y = GRIP_Y;
})();
