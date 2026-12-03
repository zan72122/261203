// a07 — rock juggling: the favourite stone, the two forepaws that work it, and the pocket under the arm.
// Real behaviour (Asian small-clawed otter): fast, erratic passing of a pebble between the forepaws (sometimes up to the
// mouth), close to the body; a favourite stone is kept in a pouch of loose skin under the foreleg and taken out again later.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var G = A.G, V = A.V, M = A.M, OM = A.OtterModel, W = A.World, S = A.Scene, FX = A.FX;

  function Snd(name) { var au = A.Audio; if (au && au[name]) au[name].apply(au, Array.prototype.slice.call(arguments, 1)); }

  // ---- hand geometry ----
  var GX = 0.020, GY = 0.0113;        // where a held thing sits in the hand frame: along the fingers / below the palm pad
  var RG = 0.0125;                    // the stone's half-thickness when it lies in one palm
  var RL = 0.0150;                    // ...and when it is clamped between two palms
  var STONE_R = [0.0175, 0.0125, 0.0150];
  // ---- places in the chest frame (R = the otter's right, U = up the spine, F = out of the chest) ----
  var C0 = [0, 0.022, 0.100];         // where the paws work the stone
  var SHOW = [0, 0.034, 0.112];       // held out for the visitor to see
  var PX = 0.027, PY = 0.016, PZ = 0.100;                   // each cupped paw during passes
  var PK_OUT = [-0.036, -0.018, 0.072];                     // in front of the left armpit
  var PK_SURF = [-0.034, -0.020, 0.056];
  var PK_IN = [-0.018, -0.018, 0.020];                      // inside the pocket (hidden in the body)
  var REACH = 0.0885;
  var REACH_G = 0.315;                // on all fours: how far ahead of the hips a forepaw comes down
  var POCKET = 0, TUCKER = 1;         // pocket is under the left arm; the right paw does the tucking

  // ---------------- the stone mesh: a smooth river pebble, blue-grey with one white band ----------------
  function stoneMesh() {
    var mb = new S.MB(), seg = 34, rings = 22, i, j;
    var ax = V.norm([0.42, 0.30, 0.86]);
    function P(th, ph) {
      var st = Math.sin(th), d = [st * Math.cos(ph), Math.cos(th), st * Math.sin(ph)];
      var k = 1 + (A.fbm3(d[0] * 1.2 + 3.1, d[1] * 1.2 + 0.7, d[2] * 1.2 + 7.3, 3) - 0.5) * 0.20;
      return [d[0] * k * STONE_R[0], d[1] * k * STONE_R[1], d[2] * k * STONE_R[2]];
    }
    for (j = 0; j <= rings; j++) for (i = 0; i <= seg; i++) {
      var th = Math.PI * j / rings, ph = 2 * Math.PI * i / seg, e = 0.02;
      var p = P(th, ph), n;
      if (j === 0 || j === rings) n = [0, j === 0 ? 1 : -1, 0];
      else {
        n = V.norm(V.cross(V.sub(P(th, ph + e), p), V.sub(P(th + e, ph), p)));
        if (V.dot(n, p) < 0) n = V.scale(n, -1);
      }
      var d = V.norm([p[0] / STONE_R[0], p[1] / STONE_R[1], p[2] / STONE_R[2]]);
      var wob = (A.fbm3(d[0] * 2.3 + 11, d[1] * 2.3, d[2] * 2.3 + 5, 3) - 0.5) * 0.22;
      var band = A.smooth(0.20, 0.13, Math.abs(V.dot(d, ax) - 0.10 + wob));
      var speck = A.smooth(0.74, 0.80, A.vnoise(d[0] * 7 + 2, d[1] * 7 + 9, d[2] * 7));
      var deep = 0.80 + 0.40 * A.fbm3(d[0] * 3 + 1, d[1] * 3 + 4, d[2] * 3 + 8, 2);
      var c = [0.075 * deep, 0.185 * deep, 0.400 * deep];
      c = V.lerp(c, [0.93, 0.91, 0.85], Math.max(band, speck * 0.75));
      mb.v(p, n, c);
    }
    for (j = 0; j < rings; j++) for (i = 0; i < seg; i++) {
      var a = j * (seg + 1) + i, b = a + seg + 1;
      mb.idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return mb.mesh();
  }

  // ====================================================================================================
  //  Jug: turns "what the paws are doing with the stone" into wrist targets, and keeps the stone in them
  // ====================================================================================================
  function Jug(otter, stone) {
    var j = this;
    j.o = otter; j.st = stone;
    j.fr = { O: [0, 0, 0], R: [1, 0, 0], U: [0, 1, 0], F: [0, 0, 1] };
    j.gr = RL;
    j.speed = 1; j.boost = 0;
    j.playing = false; j.pat = ''; j.patT = 0; j.patDur = 1; j.sinceMouth = 0;
    j.ph = 0; j.tb = 0.3; j.thr = 0; j.cat = 1; j.self = false; j.beats = 0; j.beatsMax = 7; j.lastStart = 0;
    j.rubPh = 0; j.rubHalf = 0;
    j.glance = 0; j.glanceT = 1.6;
    j.seen = 0;          // seconds of juggling shown so far
    j.act = null;        // running stow / take-out
    j.events = [];
  }
  A.Jug = Jug;
  var Jp = Jug.prototype;

  // chest frame from the pose solved last frame
  Jp.frame = function () {
    var o = this.o, n = o.nodes, fr = this.fr;
    var U = V.norm(V.sub(n[5], n[4]));
    var D = V.orth(o.pose.dorsalC, U, [0, 0, -1]);
    fr.O = n[4]; fr.U = U; fr.F = V.scale(D, -1); fr.R = V.cross(U, D);
    return fr;
  };
  Jp.pt = function (l) { var f = this.fr; return [f.O[0] + f.R[0] * l[0] + f.U[0] * l[1] + f.F[0] * l[2], f.O[1] + f.R[1] * l[0] + f.U[1] * l[1] + f.F[1] * l[2], f.O[2] + f.R[2] * l[0] + f.U[2] * l[1] + f.F[2] * l[2]]; };
  Jp.dr = function (l) { var f = this.fr; return V.norm([f.R[0] * l[0] + f.U[0] * l[1] + f.F[0] * l[2], f.R[1] * l[0] + f.U[1] * l[1] + f.F[1] * l[2], f.R[2] * l[0] + f.U[2] * l[1] + f.F[2] * l[2]]); };
  // where to point the nose so that it looks at a place on its own chest without burying the face
  Jp.eyeOn = function (l) { return this.pt([l[0] * 2.4, l[1] + 0.02, l[2] + 0.10]); };
  Jp.loc = function (p) { var f = this.fr, d = V.sub(p, f.O); return [V.dot(d, f.R), V.dot(d, f.U), V.dot(d, f.F)]; };

  // wrist target from: wrist (chest-local), finger direction, palm normal
  Jp.handW = function (li, Wl, f, pn, curl, o2) {
    var s = li ? 1 : -1, sh = [s * 0.034, -0.005, 0.012];
    var d = V.sub(Wl, sh), l = V.len(d);
    if (l > REACH) Wl = V.addS(sh, d, REACH / l);
    var fw = this.dr(f), uw = V.orth(V.scale(this.dr(pn), -1), fw);
    this.o.hands.custom[li] = {
      pos: this.pt(Wl), fwd: fw, up: uw, curl: curl,
      rate: (o2 && o2.rate) || 55, orate: (o2 && o2.orate) || 34, pole: o2 && o2.pole ? this.dr(o2.pole) : null
    };
  };
  // paw placed so that a stone centred at sc (chest-local) sits in its palm
  Jp.gripAt = function (li, sc, f, pn, curl, o2) {
    var fl = V.norm(f), ul = V.orth(V.scale(V.norm(pn), -1), fl);
    var d = GY + (o2 && o2.r !== undefined ? o2.r : RG);
    this.handW(li, V.add(V.addS(sc, fl, -GX), V.scale(ul, d)), fl, V.scale(ul, -1), curl, o2);
  };
  // ...and where that palm really is after the arm has been solved
  Jp.gripPoint = function (li, r) {
    var m = this.o.world[li ? OM.B.HAND_R : OM.B.HAND_L];
    var d = GY + (r === undefined ? RG : r);
    return [m[12] + m[0] * GX - m[4] * d, m[13] + m[1] * GX - m[5] * d, m[14] + m[2] * GX - m[6] * d];
  };

  Jp.setMode = function (mode, gr) {
    var st = this.st;
    if (gr !== undefined) this.gr = gr;
    if (st.mode === mode) return;
    st.mode = mode; st.snap = true;
  };
  Jp.take = function (li) { this.st.holder = li; this.setMode('hand'); };
  Jp.inPaws = function () { var m = this.st.mode; return m === 'hand' || m === 'both' || m === 'air'; };

  // ---- paw shapes ----
  // both palms facing each other with the stone between; a / b rub them against each other
  Jp.clamp = function (c, a, b, curl, rate) {
    for (var li = 0; li < 2; li++) {
      var s = li ? 1 : -1;
      this.gripAt(li, [c[0], c[1] + s * a, c[2] + s * (b || 0)], [-s * 0.22, 0.78, 0.60], [-s, 0.10, -0.05], curl, { r: RL, rate: rate });
    }
  };
  // one paw cupped under the stone
  Jp.cup = function (li, sc, curl, o2) {
    var s = li ? 1 : -1;
    this.gripAt(li, sc, [-s * 0.55, 0.12, 0.80], [-s * 0.45, 0.88, -0.12], curl, o2);
  };
  // k 0→1: from the clamp to both palms turned up, side by side, holding the stone out
  Jp.offer = function (k, c) {
    var st = this.st;
    for (var li = 0; li < 2; li++) {
      var s = li ? 1 : -1;
      var f = V.lerp([-s * 0.22, 0.78, 0.60], [-s * 0.14, 0.24, 0.96], k), pn = V.lerp([-s, 0.10, -0.05], [-s * 0.28, 0.95, 0.0], k);
      this.gripAt(li, [c[0] + s * 0.011 * k, c[1], c[2]], f, pn, A.mix(0.5, 0.22, k), { r: A.mix(RL, RG, k), rate: 30 });
    }
    this.gr = A.mix(RL, RG, k);
    if (st.mode !== 'both') this.setMode('both');
  };
  // the left arm lifted like a wing so the armpit opens; k 0 = hanging, 1 = lifted; squeeze presses it back onto the side
  Jp.wing = function (k, squeeze) {
    var hang = [-0.022, -0.040, 0.074], up = [-0.090, 0.026, 0.046];
    var Wl = V.lerp(hang, up, k);
    Wl[0] += (squeeze || 0) * 0.010; Wl[2] -= (squeeze || 0) * 0.012;
    this.handW(POCKET, Wl, V.lerp([0, -0.85, 0.55], [-0.35, -0.55, 0.75], k), V.lerp([0, -0.5, -0.85], [0.55, -0.65, -0.5], k), 0.42,
      { rate: 16, orate: 16, pole: V.lerp([-0.9, -0.7, -0.15], [-1, 1.0, 0], A.smooth(0, 0.6, k)) });
  };
  // open, empty paws held up in front of the chest
  Jp.empty = function (li, k, t) {
    var s = li ? 1 : -1;
    var Wl = V.lerp([s * 0.022, -0.040, 0.074], [s * 0.043, 0.012, 0.082], k);
    var f = V.lerp([0, -0.85, 0.55], [s * 0.22, 0.93, 0.30], k), pn = V.lerp([0, -0.5, -0.85], [-s * 0.05, -0.20, 1.0], k);
    Wl[1] += Math.sin(t * 5.2 + li * 1.9) * 0.003 * k;
    this.handW(li, Wl, f, pn, A.mix(0.45, 0.03, k), { rate: 20, orate: 18 });
  };
  Jp.hangPose = function (li) {
    var s = li ? 1 : -1;
    this.handW(li, [s * 0.022, -0.040, 0.074], [0, -0.85, 0.55], [0, -0.5, -0.85], 0.5, { rate: 16, orate: 14 });
  };

  // ---------------- picking it up off the ground (on all fours) ----------------
  Jp.grabGround = function (li, k) {
    var o = this.o, st = this.st;
    this.frame();
    o.hands.mode = 'custom';
    o.hands.custom[1 - li] = null;                 // the other paw stays planted
    var f = o.face();
    var fw = V.norm([f[0], -0.30, f[2]]), uw = V.orth([0, 1, 0], fw);
    var over = V.add(st.p, [0, 0.032 * (1 - A.smooth(0.25, 0.9, k)), 0]);
    o.hands.custom[li] = { pos: V.add(V.addS(over, fw, -GX), V.scale(uw, GY + RG)), fwd: fw, up: uw, curl: A.mix(0.05, 0.62, A.smooth(0.6, 1, k)), rate: 24, orate: 22 };
  };
  // standing up with it: carried in one paw, then the other paw comes to meet it
  Jp.raise = function (li, k) {
    var o = this.o, s = li ? 1 : -1;
    this.frame();
    o.hands.mode = 'custom';
    var e = A.smooth(0.15, 0.95, k);
    var f = V.lerp([0, 0.95, 0.30], [-s * 0.22, 0.78, 0.60], e), pn = V.lerp([-s * 0.1, 0.1, 1.0], [-s, 0.10, -0.05], e);
    var sc = V.lerp([s * 0.030, -0.012, 0.078], C0, e);
    this.gripAt(li, sc, f, pn, 0.6, { r: A.mix(RG, RL, e), rate: 26 });
    if (k > 0.45) {
      var q = A.smooth(0.45, 1, k), t = -s;
      this.gripAt(1 - li, V.lerp([t * 0.040, -0.02, 0.080], C0, q), [-t * 0.22, 0.78, 0.60], [-t, 0.10, -0.05], A.mix(0.2, 0.5, q), { r: RL, rate: 26 });
    } else o.hands.custom[1 - li] = null;
    if (k >= 0.98 && this.st.mode !== 'both') this.setMode('both', RL);
  };

  // ---------------- juggling ----------------
  Jp.playStart = function () {
    var j = this;
    j.frame();
    j.playing = true; j.speed = 1; j.rubPh = 0; j.rubHalf = 0; j.glance = 0; j.glanceT = 1.4 + Math.random();
    j.sinceMouth = 2.5;
    j.enter('roll', 0.75 + Math.random() * 0.25);
  };
  Jp.playEnd = function () {
    var j = this, o = j.o;
    j.playing = false; j.boost = 0;
    o.jawT = 0; o.fanT = 0; o.headNod = 0; o.squint = 0; o.leanT = 0;
    if (j.st.mode !== 'both') j.setMode('both', RL);
  };
  Jp.canEnd = function () { return this.st.mode === 'both' || (this.st.mode === 'hand' && this.pat === 'pass' && this.ph > 0.7); };
  Jp.enter = function (pat, dur) {
    var j = this, st = j.st;
    j.pat = pat; j.patT = 0; j.patDur = dur || 1;
    if (pat === 'pass') {
      var h = j.lastStart ? 0 : 1; j.lastStart = h;
      st.holder = h; j.setMode('hand', RG);
      j.ph = 0.62; j.tb = 0.30; j.thr = 1 - h; j.cat = h; j.self = false;
      j.beats = 0; j.beatsMax = 6 + Math.floor(Math.random() * 4);
    } else {
      if (st.mode !== 'both') j.setMode('both', RL);
      j.sniffed = false;
    }
  };
  Jp.nextPat = function () {
    var j = this;
    if (j.pat === 'roll') {
      if (j.sinceMouth > 6.5 && Math.random() < 0.7) { j.sinceMouth = 0; j.enter('mouth', 1.0); }
      else j.enter('pass');
    } else if (j.pat === 'pass') j.enter('roll', 0.7 + Math.random() * 0.5);
    else j.enter('pass');
  };

  Jp.play = function (dt) {
    var j = this, o = j.o, st = j.st;
    j.frame();
    o.hands.mode = 'custom';
    j.boost = Math.max(0, j.boost - dt);
    j.speed = A.damp(j.speed, j.boost > 0 ? 1.55 : 1, 7, dt);
    var sdt = dt * j.speed;
    j.patT += sdt; j.seen += dt; j.sinceMouth += dt;
    o.leanT = 0.07; o.uprT = 1;
    if (j.pat === 'roll') j.doRoll(sdt);
    else if (j.pat === 'pass') j.doPass(sdt);
    else j.doMouth(sdt);
    // eyes on the stone, with quick glances up at the visitor
    j.glanceT -= dt;
    if (j.glanceT < 0) { j.glance = 0.55; j.glanceT = 2.4 + Math.random() * 1.8; }
    j.glance = Math.max(0, j.glance - dt);
    var mid = j.pt([0, C0[1] + 0.004, C0[2]]);
    o.lookT = (j.glance > 0 && j.pat !== 'mouth') ? V.copy(W.EYE) : V.addS(V.lerp(mid, st.p, 0.7), j.fr.F, 0.085);
    o.lookW = 26;
    o.squint = j.boost > 0 ? 0.30 : 0;
  };

  // rolled between the two palms
  Jp.doRoll = function (dt) {
    var j = this, st = j.st, fr = j.fr;
    var f = 5.4, amp = 0.0125 * A.smooth(0, 0.16, j.patT);
    j.rubPh += dt * f * 2 * Math.PI;
    var a = Math.sin(j.rubPh) * amp, da = Math.cos(j.rubPh) * amp * f * 2 * Math.PI * j.speed;
    var b = Math.cos(j.rubPh) * 0.005;
    var c = [C0[0] + Math.sin(j.patT * 2.3) * 0.005, C0[1] + Math.sin(j.patT * 3.7 + 1) * 0.005, C0[2]];
    j.clamp(c, a, b, 0.50 + 0.10 * Math.sin(j.rubPh * 0.5));
    if (st.mode !== 'both') j.setMode('both', RL);
    // the right palm going up and the left going down turns it like a wheel facing the visitor
    st.w = V.add(V.scale(V.cross(fr.R, fr.U), da / RL), V.scale(fr.U, 2.2));
    var half = Math.floor(j.rubPh / Math.PI);
    if (half !== j.rubHalf) { j.rubHalf = half; j.events.push('rub'); }
    if (j.patT > j.patDur) j.nextPat();
  };

  // passed from paw to paw in little hops
  Jp.doPass = function (dt) {
    var j = this, st = j.st, li;
    j.ph += dt / j.tb;
    if (j.ph >= 1) {
      if (st.mode === 'hand') {
        if (j.beats >= j.beatsMax) { j.nextPat(); return; }
        j.ph -= 1; j.beats++;
        j.tb = 0.265 + Math.random() * 0.085;
        var from = st.holder;
        j.self = j.beats > 1 && Math.random() < 0.15;
        var to = j.self ? from : 1 - from;
        j.thr = from; j.cat = to;
        j.toss(to, 0.62 * j.tb / j.speed, j.self ? 0.030 + Math.random() * 0.010 : 0.020 + Math.random() * 0.013);
      } else j.ph = 0.999;
    }
    var ph = j.ph;
    for (li = 0; li < 2; li++) {
      var s = li ? 1 : -1, dx = 0, dy = 0, curl;
      var holding = st.mode === 'hand' && st.holder === li;
      if (li === j.cat) {
        if (!holding) {
          if (j.self) { dy = -0.008 * Math.sin(Math.PI * A.sat(ph / 0.62)); curl = 0.30; }
          else { dy = A.mix(-0.003, 0.004, A.smooth(0.1, 0.6, ph)); dx = s * 0.003 * (1 - A.sat(ph / 0.62)); curl = 0.20; }
        } else {
          var v = A.sat((ph - 0.62) / 0.38);
          dy = 0.004 * (1 - v) - 0.011 * Math.sin(Math.PI * v) + 0.006 * A.smooth(0.6, 1, v);
          dx = -s * 0.004 * A.smooth(0.5, 1, v);
          curl = 0.55;
        }
      } else if (j.self) { dy = -0.003; curl = 0.28; }
      else {
        dy = A.mix(0.006, -0.003, A.smooth(0, 0.8, ph)) + 0.007 * Math.sin(Math.PI * A.sat(ph / 0.45));
        dx = -s * 0.004 * (1 - A.smooth(0, 0.6, ph));
        curl = 0.16;
      }
      j.cup(li, [s * PX + dx, PY + dy, PZ], curl);
    }
  };
  Jp.toss = function (to, T, h) {
    var st = this.st, fr = this.fr;
    var dir = to === st.holder ? 0 : (to ? 1 : -1);
    st.mode = 'air'; st.to = to; st.ft = 0; st.fT = Math.max(0.05, T); st.fh = h; st.p0 = V.copy(st.p); st.snap = false; st.off = [0, 0, 0];
    // it tumbles the way it travels
    st.w = V.add(V.scale(V.cross(fr.U, fr.R), dir * (14 + Math.random() * 7)), V.scale(fr.R, dir === 0 ? 11 : 3 + Math.random() * 4));
    this.events.push('toss');
  };

  // up to the mouth for a sniff and a nibble, then back down
  Jp.doMouth = function (dt) {
    var j = this, o = j.o, st = j.st, k = j.patT / j.patDur;
    var up = A.smooth(0, 0.26, k) * (1 - A.smooth(0.74, 1, k));
    var ml = j.loc(o.mouthPos);
    var tgt = [A.clamp(ml[0], -0.008, 0.008), A.clamp(ml[1] - 0.017, 0.030, 0.056), A.clamp(ml[2] - 0.002, 0.086, 0.104)];
    j.clamp(V.lerp(C0, tgt, up), Math.sin(j.patT * 31) * 0.003 * up, 0, 0.6);
    if (st.mode !== 'both') j.setMode('both', RL);
    st.w = V.scale(j.fr.R, 6 * up);
    o.jawT = up > 0.85 ? 0.13 + 0.09 * Math.sin(j.patT * 27) : 0;
    o.fanT = up > 0.5 ? 1 : 0;
    if (!j.sniffed && up > 0.7) { j.sniffed = true; j.events.push('sniff'); }
    if (k >= 1) { o.jawT = 0; o.fanT = 0; j.nextPat(); }
  };

  // ---------------- into the pocket, and out of it again ----------------
  function camYaw(o) { return Math.atan2(W.EYE[0] - o.root[0], W.EYE[2] - o.root[1]) * 0.6; }
  function turnTo(o, yaw) { o.goTo(o.root[0], o.root[1], { faceYaw: yaw }); }
  // the tucking paw: k 0 = at the chest centre, 1 = at the armpit
  Jp.tuckPaw = function (k, curl, sc2) {
    var sc = sc2 || V.lerp([0.004, 0.014, 0.094], PK_OUT, k);
    if (!sc2) sc[1] += Math.sin(Math.PI * k) * 0.010;
    this.gripAt(TUCKER, sc, V.lerp([-0.75, 0.15, 0.55], [-0.80, 0.36, 0.22], k), V.lerp([-0.35, 0.90, -0.15], [-0.74, 0.28, -0.55], k), curl, { rate: 30, orate: 26 });
  };
  Jp.stowStart = function (fast) { this.act = { kind: 'stow', t: 0, fast: !!fast, f: {} }; };
  // returns true when finished
  Jp.stowRun = function (dt) {
    var j = this, o = j.o, st = j.st, a = j.act;
    j.frame();
    o.hands.mode = 'custom';
    o.uprT = 1; o.leanT = 0; o.jawT = 0;
    var q = a.fast ? 0.40 : 1, t;
    a.t += dt; t = a.t;
    var T0 = a.fast ? 0 : 0.62;                 // hold it out
    var T1 = T0 + 0.42 * q;                     // one paw takes it, the other arm lifts
    var T2 = T1 + 0.62 * q;                     // across to the armpit
    var T3 = T2 + 0.30 * q;                     // pushed into the fur
    var T4 = T3 + (a.fast ? 0.14 : 0.62);       // the arm closes over it
    var T5 = T4 + (a.fast ? 0 : 1.15);          // empty paws
    var mid = j.eyeOn(C0), pk = j.eyeOn(PK_OUT);
    if (t < T0) {
      j.offer(A.smooth(0, 0.28, t), V.lerp(C0, SHOW, A.smooth(0, 0.28, t)));
      o.lookT = t > 0.22 ? V.copy(W.EYE) : mid;
      if (!a.f.sq && t > 0.24) { a.f.sq = 1; j.events.push('show'); }
    } else if (t < T1) {
      var k1 = A.smooth(T0, T1, t);
      if (!a.f.grab) { a.f.grab = 1; st.holder = TUCKER; st.mode = 'hand'; st.snap = true; }     // the right paw has it now
      if (!a.f.turn) { a.f.turn = 1; turnTo(o, camYaw(o) - 0.42); }
      j.tuckPaw(0, 0.6);
      j.wing(k1, 0);
      o.lookT = V.lerp(mid, pk, k1);
    } else if (t < T2) {
      j.tuckPaw(A.ease((t - T1) / (T2 - T1)), 0.6);
      j.wing(1, 0);
      o.lookT = pk;
    } else if (t < T3) {
      var k3 = A.ease((t - T2) / (T3 - T2));
      if (st.mode !== 'path') { st.mode = 'path'; a.from = j.loc(st.p); j.events.push('tuck'); }
      st.p = j.pt(V.lerp(a.from, PK_IN, k3));
      j.tuckPaw(1, 0.35, V.lerp(PK_OUT, PK_SURF, k3));
      j.wing(1, 0);
      o.lookT = pk;
    } else if (t < T4) {
      var k4 = (t - T3) / (T4 - T3);
      if (st.mode !== 'stowed') { st.mode = 'stowed'; st.w = [0, 0, 0]; }
      // the arm comes down and gives the pocket two little squeezes
      var sqz = a.fast ? 0 : Math.max(0, Math.sin(k4 * Math.PI * 2 - 0.9)) * A.smooth(0.25, 0.45, k4);
      if (!a.fast && !a.f.p1 && k4 > 0.42) { a.f.p1 = 1; j.events.push('pat'); }
      if (!a.fast && !a.f.p2 && k4 > 0.90) { a.f.p2 = 1; j.events.push('pat'); }
      j.wing(1 - A.smooth(0, 0.45, k4), sqz);
      var back = A.smooth(0, 0.6, k4);
      j.handW(TUCKER, V.lerp([0.004, -0.018, 0.076], [0.022, -0.040, 0.074], back), V.lerp([-0.80, 0.36, 0.22], [0, -0.85, 0.55], back), V.lerp([-0.74, 0.28, -0.55], [0, -0.5, -0.85], back), 0.4, { rate: 18, orate: 16 });
      o.lookT = k4 < 0.6 ? pk : V.copy(W.EYE);
    } else if (t < T5) {
      var t5 = t - T4, k5 = A.smooth(0, 0.30, t5) * (1 - A.smooth(0.95, 1.15, t5));
      if (!a.f.back) { a.f.back = 1; turnTo(o, camYaw(o)); }
      j.empty(0, k5, t5); j.empty(1, k5, t5);
      // a look at each empty paw, then at the visitor
      o.lookT = t5 < 0.30 ? j.eyeOn([-0.045, 0.01, 0.085]) : (t5 < 0.55 ? j.eyeOn([0.045, 0.01, 0.085]) : V.copy(W.EYE));
      o.tiltT = t5 > 0.55 && t5 < 1.0 ? 0.32 : 0;
      if (!a.f.sq2 && t5 > 0.60) { a.f.sq2 = 1; j.events.push('empty'); }
    } else {
      o.tiltT = 0;
      if (a.fast && !a.f.back) turnTo(o, camYaw(o));
      j.act = null;
      return true;
    }
    return false;
  };
  // an interrupted tuck simply ends in the pocket
  Jp.stowNow = function () { var st = this.st; st.mode = 'stowed'; st.w = [0, 0, 0]; this.act = null; this.playing = false; };

  Jp.takeStart = function () { this.act = { kind: 'take', t: 0, f: {} }; };
  Jp.takeRun = function (dt) {
    var j = this, o = j.o, st = j.st, a = j.act;
    j.frame();
    o.hands.mode = 'custom';
    o.uprT = 1; o.leanT = 0;
    a.t += dt;
    var t = a.t;
    var T0 = 0.42, T1 = 0.80, T2 = 1.08, T3 = 1.58, T4 = 2.30;
    if (!a.f.turn) { a.f.turn = 1; turnTo(o, camYaw(o) - 0.42); }
    var pk = j.eyeOn(PK_OUT);
    if (t < T0) {
      var k0 = A.smooth(0, T0, t);
      j.wing(k0, 0);
      j.tuckPaw(1, 0.15, V.lerp([0.020, -0.030, 0.085], PK_SURF, k0));
      o.lookT = pk;
    } else if (t < T1) {
      // feeling about in the pocket
      var wg = t - T0;
      if (!a.f.rus) { a.f.rus = 1; j.events.push('tuck'); }
      j.wing(1, 0);
      j.tuckPaw(1, 0.3, [PK_SURF[0] + Math.sin(wg * 44) * 0.004, PK_SURF[1] + Math.cos(wg * 37) * 0.004, PK_SURF[2]]);
      o.lookT = pk;
    } else if (t < T2) {
      var k2 = A.ease((t - T1) / (T2 - T1));
      if (st.mode === 'stowed') { st.mode = 'path'; j.events.push('out'); }
      var sc = V.lerp(PK_SURF, PK_OUT, k2);
      st.p = j.pt(V.lerp(PK_IN, sc, k2));
      j.tuckPaw(1, A.mix(0.3, 0.6, k2), sc);
      j.wing(1, 0);
      o.lookT = pk;
    } else if (t < T3) {
      var k3 = A.ease((t - T2) / (T3 - T2));
      if (st.mode === 'path') { st.holder = TUCKER; st.mode = 'hand'; st.snap = true; }
      if (!a.f.back) { a.f.back = 1; turnTo(o, camYaw(o)); }
      j.tuckPaw(1 - k3, 0.6);
      j.wing(1 - A.smooth(0, 0.8, k3), 0);
      o.lookT = j.eyeOn(j.loc(st.p));
    } else if (t < T4) {
      var k4 = A.smooth(T3, T3 + 0.30, t);
      j.offer(k4, V.lerp([0.004, 0.014, 0.094], SHOW, k4));
      o.lookT = t > T3 + 0.22 ? V.copy(W.EYE) : j.eyeOn(C0);
      if (!a.f.sq && t > T3 + 0.26) { a.f.sq = 1; j.events.push('show'); }
    } else { j.act = null; return true; }
    return false;
  };
  // from the offering back to the working clamp
  Jp.gather = function (k) {
    this.frame();
    this.o.hands.mode = 'custom';
    this.offer(1 - k, V.lerp(SHOW, C0, k));
    this.o.lookT = this.eyeOn(C0);
  };

  // ---------------- after the arms are solved: the stone goes where the paws really are ----------------
  Jp.late = function (dt) {
    var j = this, st = j.st, tgt = null;
    if (st.mode === 'hand') tgt = j.gripPoint(st.holder, RG);
    else if (st.mode === 'both') tgt = V.lerp(j.gripPoint(0, j.gr), j.gripPoint(1, j.gr), 0.5);
    else if (st.mode === 'air') {
      st.ft += dt / st.fT;
      var k = Math.min(1, st.ft), land = j.gripPoint(st.to, RG);
      st.p = V.addS(V.lerp(st.p0, land, k), j.fr.U, st.fh * 4 * k * (1 - k));
      if (k >= 1) { st.mode = 'hand'; st.holder = st.to; st.w = V.scale(st.w, 0.3); j.events.push('catch'); }
    } else if (st.mode === 'stowed') { j.frame(); st.p = j.pt(PK_IN); }
    if (tgt) {
      if (st.snap) { st.off = V.sub(st.p, tgt); st.snap = false; }
      st.off = V.scale(st.off, Math.exp(-26 * dt));
      st.p = V.add(tgt, st.off);
    }
    var wl = V.len(st.w);
    if (wl > 0.02) {
      var ax = V.scale(st.w, 1 / wl), ang = wl * dt;
      st.bx = V.norm(V.rot(st.bx, ax, ang));
      st.by = V.orth(V.rot(st.by, ax, ang), st.bx);
      st.bz = V.cross(st.bx, st.by);
    }
    if (st.mode !== 'air' && !(j.playing && st.mode === 'both')) st.w = V.scale(st.w, Math.exp(-9 * dt));
  };

  // ====================================================================================================
  //  the game side: when it happens, what the child's touches do
  // ====================================================================================================
  var GP = A.Game.prototype;
  function wait(sec) { return function (dt, g, s) { return s.t >= sec; }; }
  function call(fn) { return function (dt, g) { fn.call(g); return true; }; }
  // give up the rest of this sequence when a fish is waiting
  function bailIfFish() { return function (dt, g) { if (g.drag || g.freeFish()) { g.o.setHands('hang'); g.favCam = null; g.seq = null; g.seqName = ''; } return true; }; }

  GP.favInit = function () {
    var g = this;
    if (!S.favStone) S.favStone = stoneMesh();
    var x = -0.02, z = 0.30;
    g.fav = { p: [x, S.terrainH(x, z) + RG * 0.92, z], bx: [0.8, 0, 0.6], by: [0, 1, 0], bz: [-0.6, 0, 0.8], w: [0, 0, 0], off: [0, 0, 0], mode: 'ground', holder: 1, snap: false };
    g.jug = new Jug(g.o, g.fav);
    g.favAgain = false;    // the opening's second half (pocket → walk → out again) has been played
    g.favCam = null;
    g.favTwinkle = 1.2;
  };
  GP.favHard = function () { return this.seqName === 'fav' && (this.jug.seen < 3.5 || this.fav.mode === 'path'); };
  GP.late = function (dt) {
    var g = this, J = g.jug, ev = J.events, i;
    J.late(dt);
    for (i = 0; i < ev.length; i++) {
      var e = ev[i];
      if (e === 'catch') Snd('tok', J.boost > 0 ? 1.2 : 1);
      else if (e === 'rub') { if (Math.random() < 0.6) Snd('tok', 0.45); }
      else if (e === 'sniff') Snd('sniff');
      else if (e === 'tuck' || e === 'out') Snd('tuck');
      else if (e === 'pat') Snd('pat');
      else if (e === 'show') { Snd('squeak', 1.18); g.o.jawT = 0.32; g.jawShut = 0.15; }
      else if (e === 'empty') { Snd('squeak', 0.92); g.o.jawT = 0.25; g.jawShut = 0.13; }
    }
    ev.length = 0;
    if (g.jawShut > 0) { g.jawShut -= dt; if (g.jawShut <= 0) g.o.jawT = 0; }
    // a glint off the wet stone while it still lies on the sand
    if (g.fav.mode === 'ground' && g.where === 'land') {
      g.favTwinkle -= dt;
      if (g.favTwinkle < 0) { g.favTwinkle = 1.5 + Math.random() * 1.5; FX.emit({ k: 5, p: V.add(g.fav.p, [0.003, 0.012, 0.022]), v: [0, 0, 0], s: 0.075, a: 0, life: 0.6, life0: 0.6 }); }
    }
  };

  // called from setSeq: whatever comes next, the stone is not thrown away — it goes into the pocket first
  GP.favBefore = function (name, steps) {
    var g = this, o = g.o, J = g.jug;
    if (!J) return steps;
    if (g.fav.mode === 'path') J.stowNow();
    if (name === 'fav') return steps;
    g.favCam = null;
    if (J.inPaws()) {
      J.playEnd();
      J.stowStart(true);
      return [function (dt) { return J.stowRun(dt); }, call(function () { o.setHands('hang'); })].concat(steps);
    }
    J.playing = false; J.act = null;
    if (o.hands.mode === 'custom') o.setHands(o.uprT > 0.5 ? 'hang' : 'foot');
    return steps;
  };

  GP.favPlayStep = function (dur) {
    var started = false;
    return function (dt, g, s) {
      var J = g.jug;
      if (!started) { started = true; J.playStart(); g.favCam = { kind: 'close' }; }
      J.play(dt);
      var want = dur;
      if ((g.drag || g.freeFish()) && J.seen > 3.5) want = 0;       // someone is offering a fish
      if (s.t >= want && J.canEnd()) { J.playEnd(); return true; }
      return false;
    };
  };
  GP.favStowSteps = function () {
    var g = this, o = g.o, J = g.jug;
    return [
      call(function () { J.stowStart(!!(g.drag || g.freeFish())); g.favCam = { kind: 'stow' }; }),
      function (dt) { return J.stowRun(dt); },
      call(function () { o.setHands('hang'); o.lookT = V.copy(W.EYE); })
    ];
  };

  // finds it on the sand → picks it up → juggles → pockets it
  GP.seqFavFind = function (dur) {
    var g = this, o = g.o, fv = g.fav, J = g.jug, gh = 1, goal = null;
    var steps = [
      call(function () {
        // walk straight up to it (it lies off to the side, so this is side-on to the visitor);
        // the paw that takes it is the one nearer the glass
        var dx = fv.p[0] - o.root[0], dz = fv.p[2] - o.root[1], d = Math.hypot(dx, dz), yaw, gs, stay = false;
        if (d >= REACH_G) yaw = Math.atan2(dx, dz);
        else if (d > REACH_G - 0.05) { yaw = Math.atan2(dx, dz); stay = true; }      // near enough: just turn to it
        else yaw = fv.p[0] - REACH_G > W.LEFT_X + 0.4 ? 1.40 : -1.40;               // standing on top of it: step back first
        gh = Math.sin(yaw) >= 0 ? 1 : 0; gs = gh ? 1 : -1;                           // otter.right() points at the glass when sin(yaw) > 0
        yaw += gs * Math.asin(Math.min(0.6, 0.026 / Math.max(d, 0.1))) * (d >= REACH_G - 0.05 ? 1 : 0);
        var f = [Math.sin(yaw), Math.cos(yaw)], r = [-Math.cos(yaw), Math.sin(yaw)];
        goal = stay ? [o.root[0], o.root[1], yaw] : [fv.p[0] - f[0] * REACH_G - r[0] * gs * 0.026, fv.p[2] - f[1] * REACH_G - r[1] * gs * 0.026, yaw];
        o.stop(); o.uprT = 0; o.setHands('foot');
        o.lookT = V.copy(fv.p); o.lookW = 30; o.fanT = 1;
        g.favCam = { kind: 'find' }; g.closeUp = 0;
        Snd('squeak', 1.12); o.jawT = 0.3;
      }),
      wait(0.14), call(function () { o.jawT = 0; }),
      wait(0.36),
      call(function () { o.fanT = 0; o.goTo(goal[0], goal[1], { speed: 0.8, faceYaw: goal[2], stopDist: 0.02 }); }),
      function (dt, g2, s) { o.lookT = V.copy(fv.p); return !o.goal || s.t > 4.5; },
      call(function () { o.stop(); Snd('sniff'); o.fanT = 1; }),
      function (dt, g2, s) { o.lookT = V.copy(fv.p); o.headNod = Math.sin(s.t * 38) * 0.04; return s.t > 0.45; },
      call(function () { o.headNod = 0; o.fanT = 0; }),
      function (dt, g2, s) { J.grabGround(gh, A.sat(s.t / 0.26)); o.lookT = V.copy(fv.p); return s.t > 0.30; },
      call(function () {
        J.take(gh); Snd('pebble');
        o.uprT = 1; o.goTo(o.root[0], o.root[1], { faceYaw: g.faceCamYawAt(o.root[0], o.root[1]) });
        g.favCam = { kind: 'close' };
      }),
      function (dt, g2, s) { J.raise(gh, A.sat(s.t / 0.6)); o.lookT = o.upr.x > 0.6 ? J.eyeOn(C0) : V.copy(fv.p); return s.t > 0.75 && o.upr.x > 0.9; },
      g.favPlayStep(dur || 5.6)
    ];
    return steps.concat(g.favStowSteps());
  };

  // takes it out of the pocket → juggles → pockets it again. walk: first trot a little way, hands free
  GP.seqFavOut = function (dur, walk) {
    var g = this, o = g.o, J = g.jug, steps = [];
    if (walk) {
      steps.push(call(function () {
        var tx = A.clamp(o.root[0] - 0.30, -0.80, -0.30), tz = 0.27;
        if (Math.abs(tx - o.root[0]) < 0.15) tx = A.clamp(o.root[0] + 0.30, -0.80, -0.12);
        o.uprT = 0; o.setHands('foot'); g.closeUp = 0;
        // wide enough to watch the whole trot — all four paws busy walking, no stone anywhere
        g.favCam = { kind: 'walk', c: [tx - 0.11, W.groundY(tx, tz) + 0.225, tz], h: 0.80 };
        o.goTo(tx, tz, { speed: 0.72, faceYaw: g.faceCamYawAt(tx, tz) });
        o.lookT = [tx, 0.2, tz + 0.6];
      }));
      steps.push(function (dt, g2, s) { return !o.goal || s.t > 4; });
      steps.push(bailIfFish());
    } else {
      steps.push(call(function () { o.stop(); }));
    }
    // the camera closes in while it stands up, so the pocket is already large in view when the paw goes for it
    steps.push(call(function () { o.uprT = 1; o.setHands('hang'); o.lookT = V.copy(W.EYE); g.favCam = { kind: 'stow', early: true }; }));
    steps.push(function (dt, g2, s) { return (o.upr.x > 0.85 && s.t > (walk ? 0.85 : 0.5)) || s.t > 1.4; });
    steps.push(call(function () { J.takeStart(); }));
    steps.push(function (dt) { return J.takeRun(dt); });
    steps.push(call(function () { g.favCam = { kind: 'close' }; }));
    steps.push(function (dt, g2, s) { J.gather(A.sat(s.t / 0.22)); return s.t > 0.24; });
    steps.push(g.favPlayStep(dur || 5));
    return steps.concat(g.favStowSteps());
  };

  // on land with nothing else pressing: is it time for the stone?
  GP.favDecide = function (fish) {
    var g = this, fv = g.fav, J = g.jug;
    var overdue = J.seen < 3.5 && g.t > 20;          // it is shown in the first minute, come what may
    if (!overdue && (g.drag || fish)) return false;
    if (J.seen < 3.5) {
      if (g.t < 3.4 && !overdue) return false;
      g.setSeq('fav', fv.mode === 'ground' ? g.seqFavFind(5.6) : g.seqFavOut(5.2, false));
      return true;
    }
    // second half of the opening: carried about in the pocket, then taken out again
    if (!g.favAgain && fv.mode === 'stowed' && g.swims === 0 && g.t < 34) {
      g.favAgain = true;
      g.setSeq('fav', g.seqFavOut(3.6, true));
      return true;
    }
    return false;
  };
  GP.favIdle = function () {
    var g = this;
    if (g.fav.mode === 'ground') g.setSeq('fav', g.seqFavFind(5 + Math.random() * 2));
    else if (g.fav.mode === 'stowed') g.setSeq('fav', g.seqFavOut(4.5 + Math.random() * 2.5, false));
  };

  // touches. returns true when the touch has been dealt with
  GP.favTap = function (hit) {
    var g = this, o = g.o, fv = g.fav, J = g.jug;
    if (hit.kind === 'otter' && o.fluff > 1.5) o.fluff = Math.min(3.6, o.fluff + 0.25);       // a freshly fluffed coat jiggles when poked
    if (g.seqName === 'fav') {
      if (hit.kind === 'otter' || hit.kind === 'fav') {
        // a touch while it juggles: faster for a moment
        if (J.playing) { J.boost = 2.4; Snd('squeak', 1.25); o.jawT = 0.3; g.jawShut = 0.14; }
        else Snd('squeak', 1.0 + Math.random() * 0.3);
        return true;
      }
      if (hit.kind === 'ground' || hit.kind === 'none' || hit.kind === 'pebble') { Snd('tick'); return true; }
      return false;
    }
    if (g.where !== 'land' || g.busyHard()) return false;
    if (hit.kind === 'fav') { g.setSeq('fav', g.seqFavFind(5 + Math.random() * 2)); return true; }
    if (hit.kind === 'otter' && fv.mode === 'stowed' && hit.i !== undefined && hit.i <= 4 && o.wet < 0.5) {
      g.setSeq('fav', g.seqFavOut(5 + Math.random() * 2, false));
      return true;
    }
    return false;
  };

  // camera while the stone is the subject; returns null when it is not
  GP.favFrame = function () {
    var g = this, o = g.o, n = o.nodes, k = g.favCam;
    if (g.seqName !== 'fav' || !k) return null;
    if (k.kind === 'find') {
      var c = V.lerp(n[4], g.fav.p, 0.5);
      return { c: [c[0], W.groundY(o.root[0], o.root[1]) + 0.20, c[2]], h: 0.62 };
    }
    if (k.kind === 'walk') return { c: k.c, h: k.h };
    if (o.upr.x < 0.5 && !k.early) return null;
    if (k.kind === 'close') return { c: V.add(V.lerp(n[4], n[7], 0.36), [0, 0.004, 0]), h: 0.335 };
    return { c: V.add(V.lerp(n[4], n[7], 0.22), [0.012, 0, 0]), h: 0.40 };
  };

  GP.favDraw = function (F, depth, p) {
    var fv = this.fav, u = p.u;
    if (!fv || fv.mode === 'stowed') return;
    var m = M.basis(fv.bx, fv.by, fv.bz, fv.p);
    if (depth) G.gl.uniformMatrix4fv(u.uModel, false, m);
    else S.setProp(F, m, 0, 1.1, 90, 14.0, [1, 1, 1, 1]);
    G.draw(p, S.favStone);
  };
})();
