// a05 — the living rabbit: pose layers, procedural motion, GL drawing.
(function () {
  'use strict';
  var A = window.A05, M = A.M, G = A.G, RM = A.RabbitModel, S = A.Shaders;
  var BI = RM.BI, NB = RM.NB, BONES = RM.BONES;
  var D2R = Math.PI / 180;

  // ------------------------------------------------------------------
  // Static pose library. bone: [rx,ry,rz (deg), tx,ty,tz (cm)]
  // '*' suffix = both sides (ry, rz, tx mirrored for the right side)
  // ------------------------------------------------------------------
  var POSES = {
    // up on the hind legs, looking around (periscope)
    stand: {
      pelvis: [-58, 0, 0, 0, 2.2, 1.5], spine: [-10, 0, 0], chest: [-8, 0, 0],
      neck: [34, 0, 0], head: [40, 0, 0],
      'thigh*': [50, 0, 0, 0, 0, 0], 'shin*': [4, 0, 0], 'foot*': [4, 0, 0],
      'arm*': [28, 0, 6], 'forearm*': [-58, 0, 0], 'paw*': [62, 0, 0], tail: [40, 0, 0]
    },
    // pressed flat on the lawn, melting under a stroking hand
    flat: {
      pelvis: [3, 0, 0, 0, -1.6, -0.5], spine: [2, 0, 0, 0, -0.4, 0.5], chest: [8, 0, 0, 0, -0.5, 0.8],
      neck: [22, 0, 0, 0, -0.6, 1.2], head: [-22, 0, 0, 0, -0.4, 0.6],
      'arm*': [-30, 0, 10], 'forearm*': [-32, 0, 0], 'paw*': [10, 0, 0],
      'thigh*': [0, 0, 6, 0.4, 0, 0]
    },
    // nose to the ground (sniffing, eating from the lawn)
    down: {
      pelvis: [7, 0, 0, 0, 0.3, 0], spine: [7, 0, 0], chest: [13, 0, 0, 0, -0.6, 0],
      neck: [22, 0, 0, 0, -0.8, 1.2], head: [-2, 0, 0], 'thigh*': [-8, 0, 0],
      'arm*': [-12, 0, 0], 'forearm*': [-10, 0, 0]
    },
    // digging stance: rump high, chest low, head tucked
    dig: {
      pelvis: [20, 0, 0, 0, 1.8, 0], spine: [8, 0, 0], chest: [10, 0, 0],
      neck: [16, 0, 0], head: [14, 0, 0], 'thigh*': [-22, 0, 0], 'shin*': [-8, 0, 0], 'foot*': [10, 0, 0],
      tail: [-35, 0, 0]
    },
    // stretched reach forward (long neck)
    reach: {
      pelvis: [0, 0, 0, 0, 0.3, 1.5], spine: [-2, 0, 0, 0, 0, 0.8], chest: [-2, 0, 0, 0, 0.2, 1.0],
      neck: [20, 0, 0, 0, 0.2, 1.4], head: [-16, 0, 0, 0, 0, 0.6]
    },
    // sitting up to wash the face
    groom: {
      pelvis: [-34, 0, 0, 0, 1.2, 0.8], spine: [-4, 0, 0], chest: [4, 0, 0],
      neck: [30, 0, 0], head: [34, 0, 0], 'thigh*': [30, 0, 0],
      'arm*': [-52, 0, -4], 'forearm*': [-74, 0, 14], 'paw*': [40, 0, 0]
    }
  };

  // flopped over on one flank: legs let go, neck long, chin forward (root roll is added in update)
  POSES.side = {
    pelvis: [4, 0, 0], spine: [-5, 0, 0], chest: [-7, 0, 0],
    neck: [2, 0, 0, 0, 0.3, 1.0], head: [10, 0, 0],
    'thigh*': [56, 0, 0], 'shin*': [-50, 0, 0], 'foot*': [64, 0, 0],
    'arm*': [-42, 0, 0], 'forearm*': [22, 0, 0], 'paw*': [36, 0, 0], tail: [-20, 0, 0]
  };

  // hop cycle keyframes: phase -> channel values
  // channels: pelvis pitch, pelvis y, spine, chest, neck, head, thigh, shin, foot, arm, forearm, paw
  var HOP_KEYS = [
    //  ph   pPit  pY    sp   ch   nk    hd   th    sh    ft    arm   fa   paw
    [0.00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0.12, 6, -0.9, 3, 4, -6, -4, -8, 0, 0, 10, -8, 0],
    [0.30, -20, 1.0, -8, -8, 10, 10, 62, -48, 70, -42, -32, 30],
    [0.50, -4, 1.2, -4, -4, 4, 4, 86, -78, 92, -66, -20, 34],
    [0.68, 16, 0.6, 4, 6, -10, -8, 50, -40, 50, -34, 6, 6],
    [0.84, 13, -0.2, 9, 8, -12, -8, -14, 4, 0, 12, 10, 0],
    [1.00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  ];
  // the binky leap: wind-up crouch (0..0.16), in the air (0.16..0.84), touch-down (0.84..1)
  // same channels as the hop; the mid-air twist and kick are layered on top in update()
  var LEAP_KEYS = [
    //  ph   pPit  pY    sp   ch   nk    hd   th    sh    ft    arm   fa   paw
    [0.00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0.13, 12, -1.9, 7, 9, -10, -8, -16, 0, 0, 16, -12, 0],
    [0.22, -34, 0.8, -10, -10, 12, 12, 70, -54, 78, -26, -34, 30],
    [0.36, -20, 1.2, -8, -6, 6, 6, 88, -80, 94, -62, -22, 34],
    [0.52, -2, 0.9, 0, 0, 0, 0, 58, -56, 70, -44, -8, 22],
    [0.70, 12, 0.6, 6, 6, -8, -6, 34, -34, 36, -36, 4, 8],
    [0.84, 15, -0.3, 9, 8, -12, -8, -6, 2, 0, 4, 10, 0],
    [0.91, 12, -1.5, 8, 9, -10, -8, -16, 0, 0, 16, -10, 0],
    [1.00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  ];
  function hopSample(ph, keys) {
    ph = M.sat(ph);
    keys = keys || HOP_KEYS;
    var i = 0;
    while (i < keys.length - 2 && keys[i + 1][0] < ph) i++;
    var a = keys[i], b = keys[i + 1];
    var t = (ph - a[0]) / (b[0] - a[0]);
    t = t * t * (3 - 2 * t);
    var out = [];
    for (var k = 1; k < a.length; k++) out.push(a[k] + (b[k] - a[k]) * t);
    return out;
  }

  function Spring(v) { this.x = v || 0; this.v = 0; }
  Spring.prototype.step = function (target, w, z, dt) {
    // damped spring, semi-implicit; w = angular freq, z = damping ratio
    // (stiff springs are sub-stepped, so a slow frame can never make them ring)
    var n = Math.max(1, Math.ceil(w * dt / 0.45)), h = dt / n;
    for (var i = 0; i < n; i++) {
      var a = -2 * z * w * this.v - w * w * (this.x - target);
      this.v += a * h; this.x += this.v * h;
    }
    return this.x;
  };

  function Rabbit(density) {
    var gl = G.gl;
    this.model = RM.build(density);
    var m = this.model;
    this.bufLong = G.buffer(m.long);
    this.bufShort = G.buffer(m.short);
    this.cornLong = G.buffer(new Float32Array([0, -1, 0, 1, 0.45, -0.85, 0.45, 0.85, 1, 0]));
    this.idxLong = G.buffer(new Uint16Array([0, 1, 2, 1, 3, 2, 2, 3, 4]), gl.ELEMENT_ARRAY_BUFFER);
    this.cornShort = G.buffer(new Float32Array([0, -1, 0, 1, 1, 0]));
    this.bufSkin = G.buffer(m.skinVerts);
    this.idxSkin = G.buffer(m.skinIdx, gl.ELEMENT_ARRAY_BUFFER);
    this.bufWh = G.buffer(m.whiskers.verts);
    this.idxWh = G.buffer(m.whiskers.idx, gl.ELEMENT_ARRAY_BUFFER);
    this.bufEye = G.buffer(m.sphere.verts);
    this.idxEye = G.buffer(m.sphere.idx, gl.ELEMENT_ARRAY_BUFFER);

    this.pFur = G.program(S.furVS, S.furFS, 'fur');
    this.pSkin = G.program(S.skinVS, S.skinFS, 'skin');
    this.pEye = G.program(S.eyeVS, S.eyeFS, 'eye');
    this.pWh = G.program(S.whiskVS, S.whiskFS, 'whisker');

    // transform state
    this.pos = [0, 0, 0]; this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.rot = []; this.tr = []; this.sc = []; this.qOver = [];
    this.world = [];
    for (var i = 0; i < NB; i++) {
      this.rot.push([0, 0, 0]); this.tr.push([0, 0, 0]); this.sc.push([1, 1, 1]);
      this.qOver.push(null); this.world.push(M.m4());
    }
    this.skin = new Float32Array(NB * 12);
    this.tmp = M.m4(); this.tmp2 = M.m4();
    this.occ = new Float32Array(S.NOCC * 4);

    // high-level controls (set by the brain), smoothed here
    this.ctl = {
      stand: 0, flat: 0, down: 0, dig: 0, reach: 0, groom: 0,
      look: null, lookW: 1,
      earL: { sw: 0, back: 0, spread: 0 }, earR: { sw: 0, back: 0, spread: 0 },
      noseRate: 3.0, noseAmp: 1, chew: 0, lid: 0, breath: 1.0,
      hop: -1, hopAmt: 1, tailUp: 0, shake: 0, digRate: 0, jawOpen: 0,
      fluff: 0, dirt: 0, kick: 0, twist: 0, lean: [0, 0, 0], earFlick: 0,
      // binky: leap phase (-1 = not leaping), signed body twist, sideways kick, head flick, squash(-)/stretch(+)
      leap: -1, bTwist: 0, bKick: 0, bFlick: 0, squash: 0,
      // bunny flop: -1 / +1 = lying on one flank or the other; breathAmp deepens the flank movement
      flop: 0, breathAmp: 1, footTwitch: 0
    };
    this.leanV = [0, 0, 0];
    this.w = { stand: 0, flat: 0, down: 0, dig: 0, reach: 0, groom: 0 };
    this.sLookY = new Spring(0); this.sLookP = new Spring(0);
    this.sTwist = new Spring(0); this.sFlick = new Spring(0); this.sFlop = new Spring(0); this.sSquash = new Spring(0);
    this.bKick = 0; this.flopRoll = 0; this.breathAmp = 1;
    this.ear = {
      L: { sw: new Spring(0), back: new Spring(0), spread: new Spring(0), flopX: new Spring(0), flopZ: new Spring(0) },
      R: { sw: new Spring(0), back: new Spring(0), spread: new Spring(0), flopX: new Spring(0), flopZ: new Spring(0) }
    };
    this.lid = 0; this.blinkT = 3 + Math.random() * 4; this.blink = 0;
    this.nosePh = 0; this.noseRate = 3; this.noseAmp = 1; this.nosePause = 0; this.noseY = 0; this.flare = 0;
    this.chew = 0; this.chewPh = 0;
    this.breathPh = 0;
    this.digPh = 0; this.shakePh = 0; this.shake = 0;
    this.time = 0;
    this.headVel = [0, 0, 0]; this.prevHead = null; this.prevHeadVel = [0, 0, 0];
    this.lag = [0, 0, 0]; this.prevPos = [0, 0, 0];
    this.fluff = 0; this.tailUp = 0; this.jawOpen = 0; this.kick = 0; this.twist = 0;
    this.touchP = new Float32Array(12); this.touchD = new Float32Array(12);
    this.furFrac = 1; this.widthMul = 1;
    this.visible = true;
    this.computeMatrices();
  }

  Rabbit.prototype.addPose = function (name, w) {
    if (w <= 0.0005) return;
    var p = POSES[name];
    for (var key in p) {
      var v = p[key];
      if (key.charAt(key.length - 1) === '*') {
        var b = key.slice(0, -1);
        this._add(BI[b + 'L'], v, w, 1); this._add(BI[b + 'R'], v, w, -1);
      } else this._add(BI[key], v, w, 1);
    }
  };
  Rabbit.prototype._add = function (bi, v, w, s) {
    var r = this.rot[bi], t = this.tr[bi];
    r[0] += v[0] * w * D2R; r[1] += v[1] * w * s * D2R; r[2] += v[2] * w * s * D2R;
    if (v.length > 3) { t[0] += v[3] * w * s; t[1] += v[4] * w; t[2] += v[5] * w; }
  };
  Rabbit.prototype.addRot = function (name, rx, ry, rz) {
    var r = this.rot[BI[name]];
    r[0] += rx * D2R; r[1] += ry * D2R; r[2] += rz * D2R;
  };

  Rabbit.prototype.computeMatrices = function () {
    var i, T = this.tmp;
    for (i = 0; i < NB; i++) {
      var b = BONES[i], q, t;
      if (i === 0) {
        q = M.qEuler(this.pitch, this.yaw, this.roll + this.flopRoll);
        q = M.qMul(q, M.qEuler(this.rot[0][0], this.rot[0][1], this.rot[0][2]));
        t = [this.pos[0] + this.tr[0][0], this.pos[1] + this.tr[0][1], this.pos[2] + this.tr[0][2]];
        M.m4trs(this.world[0], t, q, this.sc[0]);
      } else {
        var pp = BONES[b.parent].pivot;
        q = this.qOver[i] || M.qEuler(this.rot[i][0], this.rot[i][1], this.rot[i][2]);
        t = [b.pivot[0] - pp[0] + this.tr[i][0], b.pivot[1] - pp[1] + this.tr[i][1], b.pivot[2] - pp[2] + this.tr[i][2]];
        M.m4trs(T, t, q, this.sc[i]);
        M.m4mul(this.world[i], this.world[b.parent], T);
      }
    }
    // skin = world * T(-pivot); store 3 rows
    var sk = this.skin;
    for (i = 0; i < NB; i++) {
      var w = this.world[i], pv = BONES[i].pivot;
      var tx = w[12] - (w[0] * pv[0] + w[4] * pv[1] + w[8] * pv[2]);
      var ty = w[13] - (w[1] * pv[0] + w[5] * pv[1] + w[9] * pv[2]);
      var tz = w[14] - (w[2] * pv[0] + w[6] * pv[1] + w[10] * pv[2]);
      var o = i * 12;
      sk[o] = w[0]; sk[o + 1] = w[4]; sk[o + 2] = w[8]; sk[o + 3] = tx;
      sk[o + 4] = w[1]; sk[o + 5] = w[5]; sk[o + 6] = w[9]; sk[o + 7] = ty;
      sk[o + 8] = w[2]; sk[o + 9] = w[6]; sk[o + 10] = w[10]; sk[o + 11] = tz;
    }
  };

  // rest-space point carried by a bone -> world
  Rabbit.prototype.boneWorld = function (name, restP) {
    var i = BI[name] * 12, s = this.skin;
    return [
      s[i] * restP[0] + s[i + 1] * restP[1] + s[i + 2] * restP[2] + s[i + 3],
      s[i + 4] * restP[0] + s[i + 5] * restP[1] + s[i + 6] * restP[2] + s[i + 7],
      s[i + 8] * restP[0] + s[i + 9] * restP[1] + s[i + 10] * restP[2] + s[i + 11]
    ];
  };
  Rabbit.prototype.boneDir = function (name, d) {
    var i = BI[name] * 12, s = this.skin;
    return [
      s[i] * d[0] + s[i + 1] * d[1] + s[i + 2] * d[2],
      s[i + 4] * d[0] + s[i + 5] * d[1] + s[i + 6] * d[2],
      s[i + 8] * d[0] + s[i + 9] * d[1] + s[i + 10] * d[2]
    ];
  };
  Rabbit.prototype.mouthWorld = function () { return this.boneWorld('head', RM.MOUTH); };
  // where would the mouth be (in root space) for a given static pose mix?
  Rabbit.prototype.probe = function (weights) {
    var i, sp = this.pos, sy = this.yaw, spi = this.pitch, sr = this.roll, sf = this.flopRoll;
    this.flopRoll = 0;
    for (i = 0; i < NB; i++) {
      this.rot[i][0] = this.rot[i][1] = this.rot[i][2] = 0;
      this.tr[i][0] = this.tr[i][1] = this.tr[i][2] = 0;
      this.sc[i][0] = this.sc[i][1] = this.sc[i][2] = 1;
      this.qOver[i] = null;
    }
    this.pos = [0, 0, 0]; this.yaw = 0; this.pitch = 0; this.roll = 0;
    for (var k in weights) this.addPose(k, weights[k]);
    this.computeMatrices();
    var m = this.mouthWorld();
    this.pos = sp; this.yaw = sy; this.pitch = spi; this.roll = sr; this.flopRoll = sf;
    return m;
  };
  Rabbit.prototype.noseWorld = function () { return this.boneWorld('nose', RM.NOSE_C); };

  var OCC_DEF = [
    ['pelvis', [0, 6.2, -3.6], 6.0], ['spine', [0, 6.3, 2.6], 5.7], ['chest', [0, 7.3, 7.6], 4.9],
    ['neck', [0, 10.5, 10.3], 3.6], ['head', [0, 14.2, 13.2], 4.1], ['head', [0, 12.9, 16.9], 2.2],
    ['thighL', [4.3, 5.0, -2.2], 3.9], ['thighR', [-4.3, 5.0, -2.2], 3.9],
    ['tail', [0, 5.7, -10.0], 2.3],
    ['earL', RM.earPoint(1, 0.30, 0).p, 1.25], ['earL2', RM.earPoint(1, 0.70, 0).p, 1.45],
    ['earR', RM.earPoint(-1, 0.30, 0).p, 1.25], ['earR2', RM.earPoint(-1, 0.70, 0).p, 1.45],
    ['pawL', [3.0, 1.5, 11.0], 1.5], ['pawR', [-3.0, 1.5, 11.0], 1.5]
  ];
  Rabbit.NOCC_OWN = OCC_DEF.length;
  Rabbit.prototype.fillOccluders = function () {
    var o = this.occ, i;
    for (i = 0; i < S.NOCC; i++) { o[i * 4] = 0; o[i * 4 + 1] = -9999; o[i * 4 + 2] = 0; o[i * 4 + 3] = 0.01; }
    if (!this.visible) return;
    for (i = 0; i < OCC_DEF.length; i++) {
      var d = OCC_DEF[i], p = this.boneWorld(d[0], d[1]);
      o[i * 4] = p[0]; o[i * 4 + 1] = p[1]; o[i * 4 + 2] = p[2]; o[i * 4 + 3] = d[2];
    }
  };
  Rabbit.prototype.setExtraOccluder = function (k, x, y, z, r) {
    var i = (OCC_DEF.length + k) * 4;
    if (i + 3 >= this.occ.length) return;
    this.occ[i] = x; this.occ[i + 1] = y; this.occ[i + 2] = z; this.occ[i + 3] = r;
  };

  // ------------------------------------------------------------------
  // Per-frame animation
  // ------------------------------------------------------------------
  Rabbit.prototype.update = function (dt, time) {
    var c = this.ctl, i, k;
    this.time = time;
    for (i = 0; i < NB; i++) {
      this.rot[i][0] = this.rot[i][1] = this.rot[i][2] = 0;
      this.tr[i][0] = this.tr[i][1] = this.tr[i][2] = 0;
      this.sc[i][0] = this.sc[i][1] = this.sc[i][2] = 1;
      this.qOver[i] = null;
    }
    // pose weights ease toward their targets (each at its own tempo)
    var rate = { stand: 5.5, flat: 2.6, down: 7, dig: 7, reach: 7, groom: 5 };
    for (k in this.w) this.w[k] = M.damp(this.w[k], c[k], rate[k], dt);
    for (k in this.w) this.addPose(k, M.ease(this.w[k]));

    // ---- hop / binky leap: one gait table or the other drives the same channels ----
    var hopping = c.hop >= 0, leaping = c.leap >= 0;
    if (hopping || leaping) {
      var h = leaping ? hopSample(c.leap, LEAP_KEYS) : hopSample(c.hop), a = leaping ? 1 : c.hopAmt;
      this.addRot('pelvis', h[0] * a, 0, 0); this.tr[BI.pelvis][1] += h[1] * a;
      this.addRot('spine', h[2] * a, 0, 0); this.addRot('chest', h[3] * a, 0, 0);
      this.addRot('neck', h[4] * a, 0, 0); this.addRot('head', h[5] * a, 0, 0);
      var kick = this.kick;
      ['L', 'R'].forEach(function (sd, si) {
        var sg = si ? -1 : 1;
        this.addRot('thigh' + sd, h[6] * a, 0, sg * kick * 30);
        this.addRot('shin' + sd, h[7] * a, 0, 0);
        this.addRot('foot' + sd, h[8] * a, 0, 0);
        this.addRot('arm' + sd, h[9] * a, 0, 0);
        this.addRot('forearm' + sd, h[10] * a, 0, 0);
        this.addRot('paw' + sd, h[11] * a, 0, 0);
      }, this);
    }
    this.kick = M.damp(this.kick, c.kick, 10, dt);
    this.twist = M.damp(this.twist, c.twist, 10, dt);
    if (Math.abs(this.twist) > 0.001) {
      this.addRot('spine', 0, 18 * this.twist, 14 * this.twist);
      this.addRot('chest', 0, 14 * this.twist, 10 * this.twist);
      this.addRot('head', 0, -20 * this.twist, -25 * this.twist);
    }

    // ---- binky: hips roll one way, shoulders the other, the head whips, the hind feet fly out ----
    // (springs, so every snap overshoots a little and the body catches up with itself)
    var tw = this.sTwist.step(c.bTwist, 30, 0.62, dt);
    var fk = this.sFlick.step(c.bFlick, 34, 0.5, dt);
    this.bKick = M.damp(this.bKick, c.bKick, 20, dt);
    if (Math.abs(tw) > 0.002) {
      this.addRot('pelvis', 0, -16 * tw, 42 * tw);
      this.addRot('spine', 0, 17 * tw, -36 * tw);
      this.addRot('chest', 0, 15 * tw, -34 * tw);
      this.addRot('tail', 0, 26 * tw, 0);
    }
    if (Math.abs(fk) > 0.002) {
      this.addRot('neck', 0, 13 * fk, -8 * fk);
      this.addRot('head', 0, 24 * fk, -17 * fk);
    }
    var bk = this.bKick;
    if (bk > 0.002) {
      // both hind legs swing out to the side the hips have rolled to, toes spread; forepaws fling wide
      this.addRot('thighL', 14 * bk, 0, (24 + 20 * tw) * bk); this.addRot('thighR', 14 * bk, 0, (-24 + 20 * tw) * bk);
      this.addRot('shinL', 10 * bk, 0, 0); this.addRot('shinR', 10 * bk, 0, 0);
      this.addRot('footL', -12 * bk, 8 * bk, 0); this.addRot('footR', -12 * bk, -8 * bk, 0);
      this.addRot('armL', -6 * bk, 0, (26 - 12 * tw) * bk); this.addRot('armR', -6 * bk, 0, (-26 - 12 * tw) * bk);
    }
    // push-off stretch (+) and touch-down squash (-): the whole body, a few percent
    var sq = this.sSquash.step(c.squash, 26, 0.5, dt);
    if (Math.abs(sq) > 0.002) {
      var sy0 = 1 + 0.10 * sq, sxz = 1 / Math.sqrt(sy0);
      this.sc[0][0] *= sxz; this.sc[0][1] *= sy0; this.sc[0][2] *= sxz;
    }

    // ---- bunny flop: thrown over onto one flank ----
    var fl = this.sFlop.step(c.flop, 11.5, 0.46, dt);
    if (Math.abs(fl) > 0.0015 || Math.abs(c.flop) > 0) {
      var fa = Math.min(1.25, Math.abs(fl)), fsg = fl >= 0 ? 1 : -1;
      var th = fl * 1.38;                           // root roll (rad): positive = left flank up
      this.flopRoll = th;
      // roll about the long axis of the body, not about the feet: keep the body's middle over the same grass
      var cy0 = 6.3, lieY = 5.5, st = Math.sin(th), ct = Math.cos(th);
      var offX = cy0 * st, offY = (cy0 + (lieY - cy0) * st * st) - cy0 * ct;
      var cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw);
      this.tr[0][0] += offX * cyw; this.tr[0][1] += offY; this.tr[0][2] += -offX * syw;
      var fw = M.sat(fa);
      this.addPose('side', M.ease(fw));
      // the legs on the top side hang a little lower / further forward than the ones lying on the grass
      var up = fsg > 0 ? 'L' : 'R', lo = fsg > 0 ? 'R' : 'L';
      this.addRot('thigh' + up, -10 * fw, 0, -fsg * 9 * fw); this.addRot('thigh' + lo, 6 * fw, 0, -fsg * 4 * fw);
      this.addRot('arm' + up, -12 * fw, 0, -fsg * 12 * fw); this.addRot('arm' + lo, 8 * fw, 0, -fsg * 5 * fw);
      // the head does not roll all the way with the body: it rests on one cheek, upper eye to the sky
      this.addRot('neck', 0, fsg * 4 * fw, -fsg * 17 * fw); this.addRot('head', 0, fsg * 7 * fw, -fsg * 26 * fw);
      // a dreaming hind foot
      if (c.footTwitch > 0.01) {
        var ft = Math.sin(time * 34) * c.footTwitch;
        this.addRot('foot' + up, 14 * ft, 0, 0); this.addRot('shin' + up, -8 * ft, 0, 0);
      }
    } else this.flopRoll = 0;

    // ---- lean: stretch the front of the body toward something (world vector, cm) ----
    {
      var cyl = Math.cos(-this.yaw), syl = Math.sin(-this.yaw);
      var lxw = c.lean[0] * cyl + c.lean[2] * syl, lzw = -c.lean[0] * syl + c.lean[2] * cyl;
      this.leanV[0] = M.damp(this.leanV[0], lxw, 9, dt);
      this.leanV[1] = M.damp(this.leanV[1], c.lean[1], 9, dt);
      this.leanV[2] = M.damp(this.leanV[2], lzw, 9, dt);
      var tc = this.tr[BI.chest], tn = this.tr[BI.neck];
      tc[0] += this.leanV[0] * 0.5; tc[1] += this.leanV[1] * 0.5; tc[2] += this.leanV[2] * 0.5;
      tn[0] += this.leanV[0] * 0.5; tn[1] += this.leanV[1] * 0.5; tn[2] += this.leanV[2] * 0.5;
    }

    // ---- breathing: quick shallow flank flutter ----
    this.breathPh += dt * c.breath * 2 * Math.PI * 1.25;
    var br = Math.sin(this.breathPh) * 0.5 + 0.5;
    this.breathAmp = M.damp(this.breathAmp, c.breathAmp, 3, dt);
    var bs = 1 + 0.022 * br * this.breathAmp;
    this.sc[BI.spine][0] *= bs; this.sc[BI.spine][1] *= 1 + 0.012 * br * this.breathAmp;
    this.sc[BI.chest][0] *= 1 + 0.012 * br * this.breathAmp;

    // ---- digging: forepaws scrabble alternately, body judders ----
    if (c.digRate > 0.01 && this.w.dig > 0.3) {
      this.digPh += dt * c.digRate * 2 * Math.PI;
      var dp = this.digPh, dw = this.w.dig;
      var sL = Math.sin(dp), sR = Math.sin(dp + Math.PI);
      this.addRot('armL', (-18 + 40 * sL) * dw, 0, 0); this.addRot('forearmL', (-25 + 38 * Math.cos(dp)) * dw, 0, 0);
      this.addRot('armR', (-18 + 40 * sR) * dw, 0, 0); this.addRot('forearmR', (-25 - 38 * Math.cos(dp)) * dw, 0, 0);
      this.addRot('pawL', 30 * dw, 0, 0); this.addRot('pawR', 30 * dw, 0, 0);
      this.tr[BI.pelvis][1] += Math.sin(dp * 2) * 0.22 * dw;
      this.addRot('chest', Math.sin(dp * 2) * 2.5 * dw, Math.sin(dp) * 5 * dw, 0);
      this.addRot('head', Math.sin(dp * 2 + 1) * 3 * dw, 0, 0);
      this.addRot('tail', Math.sin(dp * 2) * 8 * dw, 0, 0);
    }

    // ---- face washing ----
    if (this.w.groom > 0.05) {
      var gw = M.ease(this.w.groom), gp = time * 2 * Math.PI * 3.1;
      var st = Math.sin(gp), ct = Math.cos(gp);
      this.addRot('armL', st * 12 * gw, 0, ct * 5 * gw); this.addRot('armR', st * 12 * gw, 0, -ct * 5 * gw);
      this.addRot('forearmL', ct * 16 * gw, 0, 0); this.addRot('forearmR', ct * 16 * gw, 0, 0);
      this.addRot('head', st * 7 * gw, 0, 0); this.addRot('neck', st * 3 * gw, 0, 0);
    }

    // ---- shake off (after digging): whole-body roll oscillation, travelling nose to tail ----
    this.shake = M.damp(this.shake, c.shake, 9, dt);
    if (this.shake > 0.01) {
      this.shakePh += dt * 2 * Math.PI * 9.5;
      var sp = this.shakePh, sw = this.shake;
      this.addRot('head', 0, 0, Math.sin(sp) * 26 * sw);
      this.addRot('neck', 0, 0, Math.sin(sp - 0.7) * 12 * sw);
      this.addRot('chest', 0, 0, Math.sin(sp - 1.4) * 9 * sw);
      this.addRot('spine', 0, 0, Math.sin(sp - 2.1) * 8 * sw);
      this.addRot('pelvis', 0, 0, Math.sin(sp - 2.8) * 5 * sw);
    }

    // ---- look-at: quick saccade-like head turns (chest 15%, neck 35%, head 50%) ----
    var ly = 0, lp = 0;
    if (c.look) {
      var dx = c.look[0] - this.pos[0], dz = c.look[2] - this.pos[2];
      var cy = Math.cos(-this.yaw), sy = Math.sin(-this.yaw);
      var lx = dx * cy + dz * sy, lz = -dx * sy + dz * cy; // into body space
      var hy = c.look[1] - (this.pos[1] + 13.5);
      lz -= 12;
      ly = M.clamp(Math.atan2(lx, Math.max(lz, 2)), -1.35, 1.35) * c.lookW;
      lp = M.clamp(-Math.atan2(hy, Math.sqrt(lx * lx + lz * lz) + 4), -0.75, 0.9) * c.lookW;
    }
    var yv = this.sLookY.step(ly, 17, 0.85, dt), pv = this.sLookP.step(lp, 17, 0.85, dt);
    var damp = 1 - 0.5 * this.w.flat;
    this.rot[BI.chest][1] += yv * 0.15 * damp; this.rot[BI.neck][1] += yv * 0.38 * damp; this.rot[BI.head][1] += yv * 0.47 * damp;
    this.rot[BI.chest][0] += pv * 0.12 * damp; this.rot[BI.neck][0] += pv * 0.38 * damp; this.rot[BI.head][0] += pv * 0.5 * damp;
    // head tilts a touch into the turn, like a real rabbit sizing something up
    this.rot[BI.head][2] += -yv * 0.12;

    // ---- nose: the famous twitch. bursts, pauses, speeds up when interested ----
    this.noseRate = M.damp(this.noseRate, c.noseRate, 3, dt);
    this.noseAmp = M.damp(this.noseAmp, c.noseAmp, 3, dt);
    if (this.nosePause > 0) this.nosePause -= dt;
    else {
      this.nosePh += dt * this.noseRate;
      if (Math.random() < dt * 0.12 * (this.noseRate < 4.5 ? 1 : 0)) this.nosePause = 0.25 + Math.random() * 0.9;
    }
    var nf = this.nosePh - Math.floor(this.nosePh);
    var nw = nf < 0.35 ? M.ease(nf / 0.35) : 1 - M.ease((nf - 0.35) / 0.65); // quick up, slow down
    var ntarget = (this.nosePause > 0 ? 0 : nw) * this.noseAmp;
    this.noseY = M.damp(this.noseY, ntarget, 40, dt);
    this.flare = this.noseY;
    this.tr[BI.nose][1] += this.noseY * 0.17; this.tr[BI.nose][2] -= this.noseY * 0.06;
    this.rot[BI.nose][0] += -this.noseY * 0.10;
    this.tr[BI.padL][1] += this.noseY * 0.07; this.tr[BI.padR][1] += this.noseY * 0.07;
    this.tr[BI.padL][0] += this.noseY * 0.03; this.tr[BI.padR][0] -= this.noseY * 0.03;

    // ---- chewing: fast sideways grind, cheeks and whisker pads ride along ----
    this.chew = M.damp(this.chew, c.chew, 8, dt);
    this.jawOpen = M.damp(this.jawOpen, c.jawOpen, 14, dt);
    this.chewPh += dt * 2 * Math.PI * 4.6;
    var cw = this.chew, cs = Math.sin(this.chewPh), cc = Math.cos(this.chewPh);
    this.tr[BI.jaw][0] += cs * 0.16 * cw; this.tr[BI.jaw][1] += (-0.10 - 0.10 * cc) * cw - this.jawOpen * 0.45;
    this.rot[BI.jaw][0] += (3 + 3 * cc) * cw * D2R + this.jawOpen * 22 * D2R;
    this.tr[BI.padL][0] += cs * 0.05 * cw; this.tr[BI.padR][0] += cs * 0.05 * cw;
    this.tr[BI.padL][1] += cc * 0.04 * cw; this.tr[BI.padR][1] -= cc * 0.04 * cw;
    this.tr[BI.nose][0] += cs * 0.03 * cw;
    this.rot[BI.head][0] += cc * 0.6 * cw * D2R;

    // ---- eyelids: rabbits blink rarely; they half-close when content ----
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blinkT = 5 + Math.random() * 9; this.blink = 0.22; }
    if (this.blink > 0) this.blink -= dt;
    var bl = this.blink > 0 ? Math.sin(Math.PI * (1 - this.blink / 0.22)) : 0;
    this.lid = M.damp(this.lid, c.lid, 5, dt);
    this.lidNow = Math.max(this.lid, bl);

    // ---- tail ----
    this.tailUp = M.damp(this.tailUp, c.tailUp, 9, dt);
    this.rot[BI.tail][0] += (-55 * this.tailUp + Math.sin(time * 1.3) * 2) * D2R;
    this.tr[BI.tail][1] += 0.8 * this.tailUp;

    // ---- first pass: where is the head? (ear inertia needs its acceleration) ----
    this.computeMatrices();
    var hp = this.boneWorld('head', [0, 16, 12]);
    if (!this.prevHead) this.prevHead = hp;
    var inv = dt > 0 ? 1 / dt : 0;
    var hv = [(hp[0] - this.prevHead[0]) * inv, (hp[1] - this.prevHead[1]) * inv, (hp[2] - this.prevHead[2]) * inv];
    var ha = [(hv[0] - this.headVel[0]) * inv, (hv[1] - this.headVel[1]) * inv, (hv[2] - this.headVel[2]) * inv];
    this.headVel = hv; this.prevHead = hp;
    // acceleration into head space
    var fx = this.boneDir('head', [1, 0, 0]), fz = this.boneDir('head', [0, 0, 1]);
    var ax = M.clamp(-M.dot(ha, fx) * 0.00035, -0.9, 0.9), az = M.clamp(-M.dot(ha, fz) * 0.00035 - M.dot(hv, fz) * 0.004, -1.2, 0.9);

    // ---- ears: independent radar dishes + floppy tips ----
    var self = this;
    ['L', 'R'].forEach(function (sd, si) {
      var sg = si ? -1 : 1, e = self.ear[sd], t = c['ear' + sd];
      var fl = c.earFlick > 0 ? Math.sin(time * 55 + si * 2) * c.earFlick * 0.5 : 0;
      var sw = e.sw.step(t.sw + fl, 22, 0.7, dt), bk = e.back.step(t.back, 13, 0.75, dt), spd = e.spread.step(t.spread + fl * 0.3, 13, 0.8, dt);
      var fxs = e.flopX.step(az, 16, 0.32, dt), fzs = e.flopZ.step(ax, 16, 0.32, dt);
      var axis = M.norm([0.20 * sg, 1.0, -0.20]);
      var q = M.qAxis([1, 0, 0], (-104 * bk + fxs * 16) * D2R);
      q = M.qMul(q, M.qAxis([0, 0, 1], (-spd * 34 * sg + fzs * 12) * D2R));
      q = M.qMul(q, M.qAxis(axis, sw * sg));
      self.qOver[BI['ear' + sd]] = q;
      self.qOver[BI['ear' + sd + '2']] = M.qEuler((fxs * 34 - bk * 10) * D2R, 0, (fzs * 30) * D2R);
    });
    this.computeMatrices();

    // hair tips trail behind fast body motion
    var vel = [(this.pos[0] - this.prevPos[0]) * inv, (this.pos[1] - this.prevPos[1]) * inv, (this.pos[2] - this.prevPos[2]) * inv];
    this.prevPos = this.pos.slice();
    for (i = 0; i < 3; i++) this.lag[i] = M.damp(this.lag[i], M.clamp(-vel[i] * 0.006, -0.45, 0.45), 9, dt);
    this.fluff = M.damp(this.fluff, c.fluff, 4, dt);
    this.fillOccluders();
  };

  // ------------------------------------------------------------------
  // Drawing
  // ------------------------------------------------------------------
  var L_STR = [['aRoot', 4], ['aDir', 4], ['aNrm', 4], ['aCol', 4], ['aBone', 3], ['aWgt', 3]];
  var L_SKIN = [['aPos', 3], ['aNrm', 3], ['aCol', 4], ['aBone', 3], ['aWgt', 3], ['aUV', 3]];
  var L_WH = [['aPos', 3], ['aTan', 3], ['aSSB', 3]];

  Rabbit.PALETTE = {
    root: [0.075, 0.068, 0.075], mid: [0.40, 0.245, 0.115], tip: [0.028, 0.02, 0.016],
    white: [0.80, 0.76, 0.70], warm: [0.52, 0.27, 0.095]
  };

  Rabbit.prototype.draw = function (env) {
    if (!this.visible) return;
    var gl = G.gl, ext = G.inst, p, P = Rabbit.PALETTE;

    function common(p) {
      gl.uniformMatrix4fv(p.u.uVP, false, env.vp);
      if (p.u.uBones) gl.uniform4fv(p.u.uBones, this.skin);
      if (p.u.uSunDir) gl.uniform3fv(p.u.uSunDir, env.sunDir);
      if (p.u.uSunCol) gl.uniform3fv(p.u.uSunCol, env.sunCol);
      if (p.u.uSkyCol) gl.uniform3fv(p.u.uSkyCol, env.skyCol);
      if (p.u.uGndCol) gl.uniform3fv(p.u.uGndCol, env.gndCol);
      if (p.u.uCamPos) gl.uniform3fv(p.u.uCamPos, env.camPos);
      if (p.u.uOcc) gl.uniform4fv(p.u.uOcc, this.occ);
    }

    // --- under-coat volumes, ears, nose ---
    p = this.pSkin;
    gl.useProgram(p.p);
    common.call(this, p);
    gl.uniform3fv(p.u.uFurRoot, P.root); gl.uniform3fv(p.u.uFurMid, P.mid);
    gl.uniform3fv(p.u.uFurWhite, P.white); gl.uniform3fv(p.u.uFurWarm, P.warm);
    gl.uniform3fv(p.u.uNoseC, RM.NOSE_C);
    gl.uniform2f(p.u.uNoseAnim, this.flare, 1.0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, env.noise);
    gl.uniform1i(p.u.uNoise, 0);
    G.bindAttribs(p, this.bufSkin, L_SKIN);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxSkin);
    gl.disable(gl.CULL_FACE);
    gl.drawElements(gl.TRIANGLES, this.model.skinIdx.length, gl.UNSIGNED_SHORT, 0);
    G.unbindAttribs(p);

    // --- eyes ---
    p = this.pEye;
    gl.useProgram(p.p);
    common.call(this, p);
    G.bindAttribs(p, this.bufEye, [['aPos', 3]]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxEye);
    var lidOpen = 1 - this.lidNow;
    for (var s = 1; s >= -1; s -= 2) {
      var ec = RM.eyeCenter(s), er = RM.EYE_R;
      // eye frame: z = outward gaze, y = up, x = along head
      var z = M.norm([0.88 * s, 0.14, 0.45]);
      var x = M.norm(M.cross([0, 1, 0], z));
      var y = M.cross(z, x);
      var hw = this.world[BI.head], hp = BONES[BI.head].pivot;
      var loc = this.tmp2;
      loc[0] = x[0] * er; loc[1] = x[1] * er; loc[2] = x[2] * er; loc[3] = 0;
      loc[4] = y[0] * er; loc[5] = y[1] * er; loc[6] = y[2] * er; loc[7] = 0;
      loc[8] = z[0] * er; loc[9] = z[1] * er; loc[10] = z[2] * er; loc[11] = 0;
      loc[12] = ec[0] - hp[0]; loc[13] = ec[1] - hp[1]; loc[14] = ec[2] - hp[2]; loc[15] = 1;
      var mm = M.m4mul(this.tmp, hw, loc);
      gl.uniformMatrix4fv(p.u.uModel, false, mm);
      gl.uniform4f(p.u.uLid, 0.60 * lidOpen - 0.06 * this.lidNow, 0.52 * lidOpen - 0.04, 0.70, s);
      gl.uniform3fv(p.u.uCatch, env.catchDir);
      gl.uniform3f(p.u.uLidCol, 0.135, 0.092, 0.058);
      gl.uniform1f(p.u.uEyeSh, 1.0);
      gl.drawElements(gl.TRIANGLES, this.model.sphere.idx.length, gl.UNSIGNED_SHORT, 0);
    }
    G.unbindAttribs(p);

    // --- the coat: every hair is its own tapered ribbon ---
    p = this.pFur;
    gl.useProgram(p.p);
    common.call(this, p);
    gl.uniform1f(p.u.uTime, this.time);
    gl.uniform3f(p.u.uPx, env.projScale, env.minPx, this.widthMul);
    gl.uniform3fv(p.u.uLag, this.lag);
    gl.uniform4f(p.u.uWind, env.wind[0], env.wind[1], env.wind[2] * 0.5, env.wind[3] * 2.2);
    gl.uniform2f(p.u.uFluff, this.fluff * 0.5, 1 + this.fluff * 0.12);
    gl.uniform4fv(p.u.uTouchP, this.touchP); gl.uniform4fv(p.u.uTouchD, this.touchD);
    gl.uniform1f(p.u.uDirt, this.ctl.dirt);
    gl.uniform3fv(p.u.uFurRoot, P.root); gl.uniform3fv(p.u.uFurMid, P.mid); gl.uniform3fv(p.u.uFurTip, P.tip);
    gl.uniform3fv(p.u.uFurWhite, P.white); gl.uniform3fv(p.u.uFurWarm, P.warm);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    // long guard hairs (curved, 3 triangles each)
    G.bindAttribs(p, this.cornLong, [['aCorner', 2]]);
    G.bindAttribs(p, this.bufLong, L_STR, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxLong);
    var nL = Math.max(1, Math.floor(this.model.nLong * this.furFrac));
    ext.drawElementsInstancedANGLE(gl.TRIANGLES, 9, gl.UNSIGNED_SHORT, 0, nL);
    // short velvet (face, ears, paws: one triangle each)
    G.bindAttribs(p, this.cornShort, [['aCorner', 2]]);
    G.bindAttribs(p, this.bufShort, L_STR, 1);
    var nS = Math.max(1, Math.floor(this.model.nShort * this.furFrac));
    ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, 3, nS);
    G.unbindAttribs(p);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  };

  Rabbit.prototype.drawWhiskers = function (env) {
    if (!this.visible) return;
    var gl = G.gl, p = this.pWh;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, env.vp);
    gl.uniform4fv(p.u.uBones, this.skin);
    gl.uniform3fv(p.u.uCamPos, env.camPos);
    gl.uniform3f(p.u.uPx, env.projScale, env.minPx, 1);
    gl.uniform1f(p.u.uTime, this.time);
    gl.uniform2f(p.u.uTwitch, 6.0 + this.noseRate * 2.0, 0.02 + 0.05 * this.noseY + 0.05 * this.chew);
    gl.uniform3f(p.u.uWCol, 0.93, 0.90, 0.84);
    G.bindAttribs(p, this.bufWh, L_WH);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxWh);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawElements(gl.TRIANGLES, this.model.whiskers.idx.length, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    G.unbindAttribs(p);
  };

  Rabbit.POSES = POSES;
  Rabbit.HOP_KEYS = HOP_KEYS;
  Rabbit.LEAP_KEYS = LEAP_KEYS;
  A.Rabbit = Rabbit;
})();
