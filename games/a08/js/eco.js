// a08 — nest building. A sugar glider gathers leaves for its nest and carries them home in its coiled tail,
// keeping all four feet free for the branch. Here: it plucks a leaf with its hands, passes it to the tail
// (the tail closes round the stalk), trots along the limb with the leaf dangling, climbs into the hollow
// and lays it down. Leaf by leaf the hollow fills into a bed; when it is soft enough, it curls up in it.
// Nothing to aim at and nothing that can fail: it does this by itself, and a touch on the leaves or the
// hollow asks for another one.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, clamp, sat, lerp, smooth, damp, dampV } = A8;
  const W = A8.W, UP = [0, 1, 0], Z = [0, 0, 1];
  const qs = new URLSearchParams(location.search);
  const FACE = V.norm([0.1, 0.22, 1]);            // carried leaves keep their broad side to the balcony

  function Eco(app) {
    this.app = app;
    this.on = qs.get('eco') !== '0';
    this.state = 'idle'; this.t = 0;
    this.runs = 0;            // leaf runs started so far
    this.since = 0;           // quiet time since the last one
    this.clock = 0;           // time on the near limb altogether (the first run is guaranteed early)
    this.req = 0;             // a touch asked for a run (counts down)
    this.sel = null;          // the leaf on the spray it is going for
    this.leafAt = null;       // 'take' | 'hands' | 'pass' | 'tail'
    this.lk = 0;
    this.from = null;
    this.tip = null; this.tipV = [0, 0, 0]; this.dir = [0, -1, 0];
    this.tailMode = null;     // 'pass' | 'carry' | 'nest'
    this.wrapK = 0; this.cOff = null; this.cM = Z.slice();
    this.focus = null;
    this.snugs = 0;
    this.did = {};
    app.glider.preSolve = (dt) => this.pre(dt);
    const bed = parseInt(qs.get('bed') || '0', 10);
    if (bed > 0 && app.home) app.home.fill(Math.min(bed, W.nest.max));
  }
  Eco.prototype.busy = function () { return this.state !== 'idle'; };

  Eco.prototype.frame = function () {
    const g = this.app.glider, h = g.heading, fwd = A8.fwdOf(h), lat = A8.latOf(h);
    const top = g.limbTop(g.x), O = V.add(top.c, [0, top.r, 0]);
    return { h, fwd, lat, O, cam: lat[2] >= 0 ? lat : V.mul(lat, -1) };
  };
  // the middle of the ring the tail has closed
  Eco.prototype.coilCentre = function () {
    const tl = this.app.rig.tail, n = tl.length - 1;
    let c = [0, 0, 0];
    for (let i = n - 5; i < n; i++) c = V.add(c, tl[i].p);
    return V.mul(c, 0.2);
  };

  // ---- the tail: where its coil should be (called once the body pose of this frame is known) ----
  Eco.prototype.pre = function (dt) {
    const { glider, rig } = this.app, ts = rig.tailShape, N = W.nest;
    const mode = this.tailMode;
    this.wrapK = damp(this.wrapK, mode ? 1 : 0, mode ? 7 : 4.5, dt);
    if (this.wrapK < 0.003) { ts.wrapK = 0; ts.wrap = null; this.cOff = null; return; }
    const base = rig.bindToWorld(rig.B.pelvis, rig.m.bones[rig.B.tail0].pos);
    const F = this.frame();
    let off = this.cOff, m = this.cM, bow = UP;
    if (mode === 'pass') {
      // brought forward along the flank that faces us, to where the hands are holding the leaf
      off = V.sub(this.passPoint(F), base); m = V.norm([0.05, 0.3, 1]); bow = V.add(F.cam, V.mul(F.fwd, -0.4));
    } else if (mode === 'nest') {
      // trailing out behind as it climbs in: the leaf is the last thing through the door
      off = V.add(V.add(V.mul(N.n, 4.1), V.mul(N.t, 2.3)), [0, -0.2, 0]); m = N.n; bow = UP;
    } else if (mode === 'carry') {
      // held out behind and to our side of the limb, high enough for the leaf to swing free
      const back = V.mul(F.fwd, -1), H = V.norm(V.add(V.mul(back, 0.55), V.mul(Z, 0.85)));
      const bounce = glider.moving * Math.abs(Math.sin(glider.gait)) * 0.5;
      off = V.add(V.mul(H, 4.9), [0, 1.9 + bounce, 0]); m = V.norm([0.05, 0.15, 1]); bow = V.add(UP, V.mul(H, 0.3));
    }
    if (!off) { ts.wrapK = 0; ts.wrap = null; return; }
    this.cOff = this.cOff ? dampV(this.cOff, off, 6.5, dt) : off;
    this.cM = V.norm(dampV(this.cM, m, 6, dt));
    ts.wrap = { c: V.add(base, this.cOff), m: this.cM, over: UP, bow, rise: 1.0 };
    ts.wrapK = this.wrapK;
  };
  Eco.prototype.passPoint = function (F) {
    return V.add(V.add(V.add(F.O, V.mul(F.fwd, 1.6)), V.mul(F.cam, 3.7)), [0, 2.9, 0]);
  };

  // ---- the carried leaf ----
  Eco.prototype.handPose = function (F) {
    const { rig, glider } = this.app, B = rig.B;
    const mid = V.mul(V.add(rig.wp[B.armR + 2], rig.wp[B.armL + 2]), 0.5);
    const low = smooth(8.5, 5.0, mid[1] - F.O[1]);
    const dDown = V.add(V.add([0, -0.92, 0], V.mul(F.fwd, 0.3)), V.mul(F.cam, 0.25));
    const dFwd = V.add(V.add(V.mul(F.fwd, 0.85), [0, -0.22, 0]), V.mul(F.cam, 0.4));
    const dir = V.norm(V.lerp(dDown, dFwd, low));
    return { p: V.mad(V.add(mid, [0, -0.2, 0]), dir, -0.6), dir };
  };
  Eco.prototype.swing = function (base, len, dt) {
    const g = this.app.glider, N = W.nest, L = len * 0.8;
    if (!this.tip) { this.tip = V.mad(base, this.dir, L); this.tipV = [0, 0, 0]; }
    const prev = this.tip;
    const v = V.mul(this.tipV, Math.exp(-2.4 * dt));
    v[1] -= 430 * dt;
    let p = V.mad(prev, v, dt);
    for (let it = 0; it < 2; it++) {
      // keep the blade off the limb and off the trunk
      for (const f of [0.55, 1.0]) {
        const q = V.lerp(base, p, f);
        const b = g.limbTop(q[0]);
        let dy = q[1] - b.c[1], dz = q[2] - b.c[2], d = Math.hypot(dy, dz), R0 = b.r + 0.55;
        if (d < R0 && d > 1e-3) { p[1] += (dy / d) * (R0 - d) / f; p[2] += (dz / d) * (R0 - d) / f; }
        if (g.mode !== 'nest') {
          const dx = q[0] - N.axisX(q[1]); dz = q[2] - N.zc; d = Math.hypot(dx, dz); R0 = N.R0 + 0.7;
          if (d < R0 && d > 1e-3) { p[0] += (dx / d) * (R0 - d) / f; p[2] += (dz / d) * (R0 - d) / f; }
        }
      }
      const dd = V.sub(p, base), l = V.len(dd) || 1;
      p = V.mad(base, dd, L / l);
    }
    let nv = V.mul(V.sub(p, prev), 1 / Math.max(dt, 1e-3));
    const sp = V.len(nv);
    if (sp > 160) nv = V.mul(nv, 160 / sp);
    this.tipV = nv; this.tip = p;
    return V.norm(V.sub(p, base));
  };
  Eco.prototype.tailPose = function (dt, len) {
    const g = this.app.glider, N = W.nest;
    const c = this.coilCentre();
    let dir = this.swing(c, len, dt);
    if (g.mode === 'nest') {
      // dragged in over the doorstep, stalk first
      const depth = V.dot(V.sub(N.c, c), N.n);
      const over = V.norm(V.sub(N.at(0, -N.b + 1.5, -0.8), c));
      dir = V.norm(V.lerp(dir, over, smooth(-1.2, 1.6, depth)));
    }
    this.dir = dir;
    return { p: V.mad(c, dir, -0.9), dir };
  };
  // after the glider has been posed and solved: put the leaf where it is being held
  Eco.prototype.post = function (dt) {
    const home = this.app.home, c = home && home.carried;
    if (!c || !this.leafAt) return;
    const F = this.frame();
    let a = null;
    const quat = (o) => Q.basis(o.dir, FACE);
    if (this.leafAt === 'take') {
      const h = this.handPose(F), k = this.lk;
      c.p = V.lerp(this.from.p, h.p, k); c.q = Q.nlerp(this.from.q, quat(h), k);
      this.dir = h.dir; this.tip = null;
    } else if (this.leafAt === 'hands') {
      a = this.handPose(F); c.p = a.p; c.q = quat(a);
      this.dir = a.dir; this.tip = null;
    } else if (this.leafAt === 'pass') {
      const h = this.handPose(F);
      if (!this.tip) this.dir = h.dir;
      const t = this.tailPose(dt, c.len), k = this.lk;
      c.p = V.lerp(h.p, t.p, k); c.q = Q.nlerp(quat(h), quat(t), k);
    } else {
      a = this.tailPose(dt, c.len); c.p = a.p; c.q = quat(a);
    }
    c.flut = 0.3;
  };

  // ---- touch: the leaves and the hollow both ask for "another leaf, please" ----
  Eco.prototype.tap = function (x, y) {
    const game = A8.game, home = this.app.home, N = W.nest;
    if (!home || !this.on) return false;
    const seg = (a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
      const u = sat(((x - a[0]) * dx + (y - a[1]) * dy) / l2);
      return Math.hypot(x - (a[0] + dx * u), y - (a[1] + dy * u));
    };
    let hit = false;
    for (const l of home.spray) {
      if (!l.pick) continue;
      if (seg(game.screenOf(l.home), game.screenOf(home.tipOf(l))) < 48) hit = true;
    }
    const c = game.screenOf(N.c), e = game.screenOf(N.at(N.a, 0, 0)), f = game.screenOf(N.at(0, N.b, 0));
    const rx = Math.abs(e[0] - c[0]) * 1.2 + 16, ry = Math.abs(f[1] - c[1]) * 1.2 + 16;
    const dx = (x - c[0]) / rx, dy = (y - c[1]) / ry;
    if (dx * dx + dy * dy < 1) hit = true;
    if (!hit) return false;
    game.addGust(0.9);
    if (A8.audio) A8.audio.rustle(0.7);
    if (this.state === 'idle') this.req = 2.5;
    else if (this.state === 'snug' && this.snugDur) this.t = Math.max(this.t, this.snugDur - 0.75);   // wakes it
    return true;
  };

  Eco.prototype.restore = function () {
    const g = this.app.glider;
    g.sitT = 0; g.holdT = 0; g.reach.p = null; g.tallT = 0; g.sleepT = 0; g.walkSpeed = 30; g.sniff = 0; g.jaw = 0;
    g.happyT = 0; g.earFoldT = 0;
    this.tailMode = null; this.focus = null;
    if (A8.care) A8.care.locked = false;
  };
  Eco.prototype.abort = function () {
    if (this.sel) this.sel.pull = 0;
    this.restore();
    this.app.glider.xT = this.app.glider.x; this.app.glider.lookPoint = null;
    this.state = 'idle'; this.t = 0; this.since = -2; this.runs = Math.max(0, this.runs - 1);
    return false;
  };

  // ---- the run itself; returns true while it is under way ----
  Eco.prototype.tick = function (dt, interacting) {
    const { glider, rig, home, fx } = this.app, game = A8.game, D = game.D, care = A8.care, N = W.nest, au = A8.audio;
    if (!home || !this.on) return false;
    this.clock += dt; this.t += dt;
    this.req = Math.max(0, this.req - dt);
    const go = (s) => { this.state = s; this.t = 0; this.did = {}; };
    const once = (k) => { if (this.did[k]) return false; this.did[k] = true; return true; };
    const hin = Math.atan2(N.n[2], -N.n[0]);
    const st = this.state, t = this.t;

    if (st === 'idle') {
      this.since += dt;
      this.focus = null; this.tailMode = null; home.pressT = 0;
      const eating = care && care.eat;
      const forced = this.runs === 0 && this.clock > 20;
      const gap = this.runs === 0 ? 1.3 : home.bed.length < N.full ? 6 : 15;
      const auto = this.since > gap && D.careT > 1.3 && D.sinceGlide < game.autoT - 10;
      if ((this.req > 0 || auto || forced) && glider.mode === 'limb' && !glider.blend && !eating && (!interacting || forced || (this.req > 0 && care && !care.drag && !care.onLimb))) {
        const pool = home.spray.filter((l) => l.pick && l.away <= 0 && l.grow > 0.98);
        const sel = pool.length ? pool[this.runs % Math.min(pool.length, 3)] : null;
        if (!sel) return false;
        this.sel = sel; this.runs++; this.first = this.runs === 1; this.forced = forced || this.req > 0;
        this.req = 0;
        this.G0 = V.mad(home.tipOf(sel), sel.d, -2.0);
        const side = glider.x >= this.G0[0] - 0.5 ? 1 : -1;
        this.xPick = clamp(this.G0[0] + side * 2.5, -14, 14);
        this.face = side > 0 ? Math.PI + 0.45 : -0.45;
        game.endAct();
        go('go');
        return true;
      }
      return false;
    }

    if (care) care.idle = 0;
    home.pressT = glider.mode === 'nest' && glider.nest.turn > 0.5 ? 1 : 0;
    const F = this.frame();
    const hollowView = { p: V.add(N.c, [2.2, -2.6, 0]), zoom: 1.32 };
    // the whole animal, its tail and the dangling leaf in one picture
    const tailView = (z) => ({ p: [glider.x + (Math.cos(F.h) < 0 ? 2.3 : -2.3), F.O[1] + 4.2, 0], zoom: z });

    if (st === 'go') {
      if (interacting && !this.forced) return this.abort();
      glider.xT = this.xPick; glider.walkSpeed = 24; glider.sitT = 0; glider.holdT = 0;
      glider.lookPoint = this.G0;
      if (Math.abs(glider.x - this.xPick) < 0.35 || t > 4) go('reach');
    } else if (st === 'reach') {
      if (interacting && !this.forced && t < 0.45) return this.abort();
      // up on its hind feet, both hands to the leaf
      glider.xT = glider.x; glider.headingT = this.face; glider.sitT = 1; glider.tallT = 1;
      glider.reach.p = this.G0; glider.reachBoth = true; glider.lookPoint = this.G0; glider.sniff = 1;
      if (t > 0.75) go('tug');
    } else if (st === 'tug') {
      const k = smooth(0, 0.3, t);
      this.sel.pull = k * 1.5;
      glider.reach.p = V.add(this.G0, [0, -k * 1.5, 0]); glider.reachBoth = true; glider.lookPoint = glider.reach.p;
      if (t > 0.34) {
        const pulled = V.add(this.sel.home, [0, -this.sel.pull, 0]);
        const c = home.pluck(this.sel);
        c.p = pulled;
        this.from = { p: pulled, q: c.q };
        this.leafAt = 'take'; this.lk = 0; this.tip = null;
        if (care) care.locked = true;
        if (au) au.pluck();
        game.addGust(0.9);
        go('take');
      }
    } else if (st === 'take') {
      // down to its chest, held in both hands like a piece of fruit
      glider.reach.p = null; glider.tallT = 0; glider.sitT = 1; glider.holdT = 1; glider.holdW = 0.32;
      glider.headingT = this.face; glider.sniff = 1;
      this.lk = smooth(0, 0.45, t);
      glider.lookPoint = home.carried ? V.mad(home.carried.p, this.dir, 2) : null;
      if (t > 0.5) { this.leafAt = 'hands'; go('sniff'); }
    } else if (st === 'sniff') {
      glider.sitT = 1; glider.holdT = 1; glider.holdW = 0.32; glider.sniff = 1;
      glider.lookPoint = V.mad(home.carried.p, this.dir, 2.5);
      if (t > (this.first ? 0.9 : 0.55)) go('pass');
    } else if (st === 'pass') {
      // hands lower the leaf to its side; the tail comes round and closes on the stalk
      const C = this.passPoint(F);
      this.tailMode = 'pass';
      glider.holdT = 0; glider.sitT = 0.85; glider.sniff = 0;
      glider.reach.p = V.add(C, [0, 1.7, 0]); glider.reachBoth = true;
      glider.lookPoint = C;
      if (t > 0.5 && this.leafAt === 'hands') { this.leafAt = 'pass'; this.tip = null; }
      if (this.leafAt === 'pass') this.lk = smooth(0.5, 0.82, t);
      if (t > 0.55 && once('curl') && au) au.curl();
      if (t > 0.84) this.leafAt = 'tail';
      this.focus = tailView(this.first ? 1.36 : 1.18);
      if (t > 1.0) go('show');
    } else if (st === 'show') {
      // hands empty — the tail has it. It looks round at its own tail, then at us.
      const dur = this.first ? 2.0 : 0.95;
      const cc = this.coilCentre();
      this.tailMode = t > 0.22 ? 'carry' : 'pass';
      glider.reach.p = null; glider.holdT = 0; glider.sitT = t < dur - 0.3 ? 1 : 0;
      glider.lookPoint = t < dur * 0.55 ? cc : W.camPos;
      glider.happyT = t > dur * 0.55 ? 0.7 : 0;
      if (t > dur * 0.55 && once('chirp') && au) au.chirp(1.2);
      this.focus = tailView(this.first ? 1.36 : 1.18);
      if (t > dur) go('carry');
    } else if (st === 'carry') {
      // all four feet on the bark, the leaf swinging from the tail
      this.tailMode = 'carry';
      glider.sitT = 0; glider.walkSpeed = 10.5; glider.xT = N.xStand;
      glider.lookPoint = null; glider.wander.yaw = 0; glider.wander.pitch = 0.05; glider.wander.roll = 0; glider.wander.next = 0.4;
      this.focus = tailView(1.16);
      if (Math.abs(glider.x - N.xStand) < 0.3 || t > 7) go('mount');
    } else if (st === 'mount') {
      // turns to the trunk and puts its hands up on the doorstep
      this.tailMode = 'carry';
      glider.xT = glider.x; glider.headingT = hin;
      if (t > 0.25) {
        glider.sitT = 1; glider.tallT = 1;
        glider.reach.p = V.add(V.mad(N.lip, N.n, 0.7), [0, 1.0, 0]); glider.reachBoth = true;
      }
      glider.lookPoint = N.at(0, 0.5, 5);
      this.focus = hollowView;
      if (t > 0.95) {
        glider.reach.p = null; glider.tallT = 0;
        glider.nest.dp = -6.5; glider.nest.turn = 0; glider.nest.rest = 0; glider.nest.paws = 0; glider.nest.v = -1.4;
        glider.blendTo('nest', 0.55);
        go('enter');
      }
    } else if (st === 'enter') {
      // in it goes, head first; the tail and its leaf follow last
      this.tailMode = 'nest';
      glider.nest.dp = lerp(-6.5, 12.6, smooth(0.05, 1.3, t));
      glider.lookPoint = N.at(0, 0, 16);
      this.focus = hollowView;
      if (t > 1.35) go('place');
    } else if (st === 'place') {
      if (once('lay')) {
        if (home.carried) {
          const b = home.addToBed(home.carried);
          if (fx) fx.burst(V.mad(b.to, N.n, 1.5), 7, [0.62, 0.88, 0.42], 13, 0.085, 70);
        }
        this.leafAt = null;
        if (au) au.rustle(1);
      }
      this.focus = hollowView;
      if (t > 0.5) go('turn');
    } else if (st === 'turn') {
      glider.nest.turn = smooth(0, 0.85, t);
      if (t > 0.4) this.tailMode = null;        // the tail stays tucked in until it has turned round
      glider.nest.dp = lerp(12.6, 12.0, sat(t / 0.85));
      glider.lookPoint = W.camPos;
      this.focus = hollowView;
      if (t > 0.9) go('peek');
    } else if (st === 'peek') {
      // a face at the door, paws on the doorstep
      glider.nest.turn = 1;
      glider.nest.paws = damp(glider.nest.paws, 1, 7, dt);
      glider.nest.dp = damp(glider.nest.dp, 11.2, 5, dt);
      glider.lookPoint = W.camPos; glider.earFoldT = 0;
      glider.happyT = t > 0.45 ? 0.5 : 0;
      if (t > 0.4 && once('chirp') && au) au.chirp(1.2);
      this.focus = hollowView;
      if (t > 1.5) {
        if (home.bed.length >= N.full) { this.snugDur = this.snugs === 0 ? 5.6 : 3.4; this.snugs++; go('snug'); }
        else go('exit');
      }
    } else if (st === 'snug') {
      // the bed is soft enough: chin down on the leaves, eyes closing
      const dur = this.snugDur, wake = t > dur - 0.75;
      glider.nest.turn = 1;
      glider.nest.rest = damp(glider.nest.rest, wake ? 0 : 1, wake ? 5 : 2.6, dt);
      glider.nest.paws = damp(glider.nest.paws, wake ? 1 : 0.7, 4, dt);
      glider.nest.dp = damp(glider.nest.dp, wake ? 11.2 : 13.0, 3, dt);
      glider.sleepT = !wake && t > 1.0 ? 1 : 0;
      glider.happyT = 1; glider.earFoldT = wake ? 0 : 0.65;
      glider.lookPoint = wake ? W.camPos : null;
      if (!wake) { glider.wander.yaw = 0; glider.wander.pitch = -0.1; glider.wander.roll = 0; glider.wander.next = 0.5; }
      glider.jaw = wake ? 0.55 * Math.sin(sat((t - (dur - 0.75)) / 0.6) * Math.PI) : 0;       // a little yawn on waking
      if (!wake && t > 1.0 && au) au.purr(1);
      this.focus = { p: V.add(N.c, [0.4, -0.9, 0]), zoom: 1.85 };
      if (t > dur) { glider.jaw = 0; glider.sleepT = 0; go('exit'); }
    } else if (st === 'exit') {
      // hops back down onto the limb
      if (once('hop')) {
        glider.nest.rest = 0;
        glider.x = N.xStand + 0.9; glider.xT = glider.x;
        glider.heading = hin - Math.PI; glider.headingT = -0.3;
        glider.sit = 0; glider.sitT = 0; glider.happyT = 0;
        glider.blendTo('limb', 0.5, [0, 2.0, 1.6]);
        glider.lookPoint = null;
      }
      if (t > 0.42 && once('land')) {
        glider.squash.v += 4.5; game.swaySpring.v -= 3.5;
        if (au) au.land(0.45);
      }
      this.focus = t < 0.3 ? hollowView : null;
      if (t > 0.7) go('home');
    } else if (st === 'home') {
      this.focus = null;
      glider.walkSpeed = 30; glider.xT = game.perchX;
      if (Math.abs(glider.x - game.perchX) < 0.5 || t > 3 || interacting) {
        this.restore();
        glider.headingT = -0.55; glider.lookPoint = W.camPos; glider.tailFlick = 1;
        D.nextAct = 1.4;
        this.state = 'idle'; this.t = 0; this.since = 0;
        return false;
      }
    }
    return true;
  };

  A8.Eco = Eco;
})();
