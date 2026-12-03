'use strict';
// a04 brain: ペンギン1羽ぶんの体の動かし方と行動。
// 「プラン」（歩く・待つ・しぐさ・食べる・腹すべり・泳ぐ・追う・飛び出す…のステップ列）を順に実行する。
// 陸: よちよち歩き（足を雪面に固定して体を左右にゆらす）/ 腹ばい: トボガン（斜面の重力で滑る）
// 水中: 翼で羽ばたく「水中飛行」/ 空中: 水から飛び出す放物線
(function () {
  const A = window.A04;
  const { Q, clamp, lerp, smooth, ease, damp, angDiff } = A;
  const T = A.Terrain, PS = A.PS, FX = A.FX, Trail = A.Trail;
  const TAU = A.TAU, G = 9.8;
  const VIEW = [0, 0.32, 1.25];
  const rnd = Math.random;
  const rr = (a, b) => a + (b - a) * rnd();
  const Au = () => A.Audio;
  const tq = [0, 0, 0, 1], tq2 = [0, 0, 0, 1], tv = [0, 0, 0], tn = [0, 0, 0], tg2 = [0, 0];

  const CH = ['pitch', 'roll', 'curl', 'neckExt', 'beak', 'puff', 'squash', 'tailAng', 'headTilt', 'lid'];
  const RATE = { pitch: 9, roll: 10, curl: 7, neckExt: 9, beak: 16, puff: 5, squash: 9, tailAng: 8, headTilt: 9, lid: 14 };

  function rotTowards(out, cur, des, maxAng) {
    let d = cur[0] * des[0] + cur[1] * des[1] + cur[2] * des[2];
    d = clamp(d, -1, 1);
    const ang = Math.acos(d);
    if (ang <= maxAng || ang < 1e-4) { out[0] = des[0]; out[1] = des[1]; out[2] = des[2]; return ang; }
    const t = maxAng / ang, sn = Math.sin(ang);
    if (sn < 1e-4) { // 正反対: 適当に横へ
      out[0] = cur[0] + 0.1; out[1] = cur[1]; out[2] = cur[2] + 0.1;
    } else {
      const a = Math.sin((1 - t) * ang) / sn, b = Math.sin(t * ang) / sn;
      out[0] = cur[0] * a + des[0] * b; out[1] = cur[1] * a + des[1] * b; out[2] = cur[2] * a + des[2] * b;
    }
    const l = Math.hypot(out[0], out[1], out[2]) || 1;
    out[0] /= l; out[1] /= l; out[2] /= l;
    return ang;
  }

  function Penguin(id, o) {
    this.id = id;
    this.size = o.size || 1;
    this.P = PS.defaultPose();
    this.P.scale = 0.0108 * this.size;
    this.buf = A.Render.makePenguinBuffer();
    this.mode = o.mode || 'land';
    this.x = o.x; this.z = o.z; this.yaw = o.yaw || 0; this.speed = 0;
    this.c3 = [o.x, o.y === undefined ? -0.4 : o.y, o.z];
    this.vel = [0, 0, 0];
    this.fwd3 = [Math.sin(this.yaw), 0, Math.cos(this.yaw)];
    this.heading = this.yaw; this.bank = 0; this.bankSpin = 0;
    this.q = Q.create(); Q.ypr(this.q, this.yaw, 0, 0);
    this.ch = { pitch: 0, roll: 0, curl: -0.12, neckExt: 1, beak: 0, puff: 0, squash: 0, tailAng: -2.25, headTilt: 0, lid: 0, fa: [0.27, 0.27], fb: [0, 0], fc: [0.12, 0.12], fd: [0, 0], ff: [0, 0] };
    this.tg = JSON.parse(JSON.stringify(this.ch));
    this.add = { pitch: 0, roll: 0, yaw: 0, neckExt: 0, beak: 0, tailWag: 0, headTilt: 0, breath: 0, fa: [0, 0], fb: [0, 0], fc: [0, 0], fd: [0, 0], ff: [0, 0], hop: 0 };
    this.lookDir = [this.fwd3[0], 0.1, this.fwd3[2]];
    this.lookPt = null; this.lookRate = 13; this.headUp = 0.14;
    this.gazeT = 0; this.gazePt = null;
    this.feet = [];
    for (let m = 0; m < 2; m++) this.feet.push({ pos: [0, 0, 0], yaw: this.yaw, swing: -1, from: [0, 0, 0], lift: 0 });
    this.gait = 0; this.walkAmt = 0; this.gaitOn = false; this.footW = this.mode === 'land' ? 0 : 1;
    this.hopY = 0; this.hopV = 0;
    this.jig = { s: 0, vs: 0, t: 0, vt: 0, ps: 0, pv: 0 };
    this.wet = this.mode === 'land' ? 0 : 1;
    this.blink = 0; this.blinkT = rr(1, 4); this.blinkPh = -1;
    this.breathT = rnd() * 6; this.pant = 0;
    this.bulge = -1;
    this.strokePh = rnd() * 6; this.glide = 0; this.glideT = rr(2, 5); this.airFilm = 0; this.kick = 0;
    this.blend = { t: 1, dur: 0.3, off: [0, 0, 0], q: [0, 0, 0, 1] };
    this.plan = []; this.lock = false; this.full = 0; this.fishT = rnd() * 0.3;
    this.time = rnd() * 10; this.lastTrail = [o.x, o.z]; this.bubAcc = 0; this.snowAcc = 0;
    this.groundY = 0; this.blob = [0, 0, 0, 0];
    this.followOff = [(id - 1) * 0.28, (id % 2) * 0.12 - 0.06, -id * 0.09];
    this.placeFeet();
    if (this.mode === 'land') this.poseStand(true); else this.poseSwim(true);
  }
  const PP = Penguin.prototype;

  // ---------- 姿勢プリセット
  PP.setT = function (o, snap) {
    for (const k in o) {
      if (Array.isArray(o[k])) { this.tg[k][0] = o[k][0]; this.tg[k][1] = o[k][1]; if (snap) { this.ch[k][0] = o[k][0]; this.ch[k][1] = o[k][1]; } }
      else { this.tg[k] = o[k]; if (snap) this.ch[k] = o[k]; }
    }
  };
  PP.poseStand = function (snap) { this.setT({ pitch: 0, curl: -0.12, neckExt: 1, squash: 0, tailAng: -2.25, fa: [0.27, 0.27], fb: [0, 0], fc: [0.12, 0.12], fd: [0, 0], ff: [0, 0] }, snap); };
  PP.poseProne = function (snap) { this.setT({ pitch: 0, curl: 0.0, neckExt: 1.0, squash: 1, tailAng: -2.9, fa: [0.78, 0.78], fb: [0, 0], fc: [0.5, 0.5], fd: [0, 0], ff: [0, 0] }, snap); };
  PP.poseSwim = function (snap) { this.setT({ pitch: 0, curl: 0.0, neckExt: 1.08, squash: 0, tailAng: -3.05, fa: [1.3, 1.3], fb: [0, 0], fc: [0.1, 0.1], fd: [0, 0], ff: [0, 0] }, snap); };

  PP.fwd = function (o) { o[0] = Math.sin(this.yaw); o[1] = 0; o[2] = Math.cos(this.yaw); return o; };
  PP.headPos = function () { return this.P.out.head; };
  PP.center = function () { // 見た目の体の中心（タップ判定などに使う）
    return this.P.out.belly;
  };
  PP.inWater = function () { return this.mode === 'swim'; };

  PP.setMode = function (m, dur) {
    if (this.carry && m !== 'land' && A.Nest) A.Nest.drop(this.carry, this.x, this.z);
    const b = this.blend;
    b.t = 0; b.dur = dur || 0.3; b.pending = true;
    Q.copy(b.q, this.P.qRoot);
    b.off[0] = this.P.root[0]; b.off[1] = this.P.root[1]; b.off[2] = this.P.root[2];
    this.mode = m;
    if (m === 'land') { this.placeFeet(); this.poseStand(); this.speed = 0; this.gaitOn = false; }
    else if (m === 'prone') this.poseProne();
    else if (m === 'swim') this.poseSwim();
  };

  // 足もとの高さ。自分の巣の上にいるときは、積んだ石の分だけ高い
  PP.gh = function (x, z) {
    const h = T.h(x, z);
    // すわっている時は、石の輪に少し体をうずめる
    return this.inNest ? h + A.Nest.bump(this.inNest, x, z) - (this.mode === 'prone' ? 0.03 : 0) : h;
  };
  PP.footHome = function (m, o) {
    const sg = m === 0 ? 1 : -1, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), w = 0.058 * this.size;
    o[0] = this.x + cy * sg * w + sy * 0.014; o[2] = this.z - sy * sg * w + cy * 0.014;
    o[1] = this.gh(o[0], o[2]);
    return o;
  };
  PP.placeFeet = function () {
    for (let m = 0; m < 2; m++) { const f = this.feet[m]; this.footHome(m, f.pos); f.yaw = this.yaw; f.swing = -1; f.lift = 0; }
  };

  // ---------- プラン
  PP.setPlan = function (steps, lock) {
    const cur = this.plan[0];
    if (cur && cur.fish && cur.fish.claim === this && cur.fish.state !== 'held') cur.fish.claim = null;
    this.plan = steps; this.lock = !!lock;
  };
  PP.busy = function () {
    if (this.lock || this.carry) return true;
    const s = this.plan[0];
    if (!s) return false;
    if (s.fish || s.busy) return true;
    return s.type === 'leap' || s.type === 'stand' || s.type === 'roll' || this.mode === 'air' || (s.type === 'act' && (s.name === 'land' || s.name === 'pet'));
  };
  PP.landTarget = function () { // 陸の適当な行き先
    const p = [this.x + rr(-0.9, 0.9), this.z + rr(-0.7, 0.7)];
    if (this.mode !== 'land') { p[0] = rr(-1.4, 0.3); p[1] = rr(-2.6, -1.7); }
    p[0] = clamp(p[0], -2.5, 0.5); p[1] = clamp(p[1], -3.3, -1.5);
    T.clampLand(p);
    return A.Nest ? A.Nest.pushOut(p, 0.14) : p;
  };
  PP.idlePlan = function (W) {
    this.lock = false;
    if (A.Molt && A.Molt.idle(this, W)) return;   // 換羽（molt.js）
    if (A.Eco && A.Eco.idle(this, W)) return;     // 巣作り（eco.js）
    if (this.mode === 'swim') {
      if (W.countWater() > 1 && rnd() < 0.55 || rnd() < 0.25) {
        const p = this.landTarget();
        this.plan = [{ type: 'walk', x: p[0], z: p[1] }, { type: 'act', name: 'shake', dur: 1.0 }, { type: 'act', name: 'preen', dur: rr(2.5, 4) }];
      } else this.plan = [{ type: 'cruise', dur: rr(9, 18) }];
      return;
    }
    if (this.mode !== 'land') { this.plan = [{ type: 'wait', dur: 0.3 }]; return; }
    const r = rnd();
    if (T.h(this.x, this.z) > 0.5) { // 坂の上にいる: 腹すべりで下りる
      const ex = clamp(this.x + rr(0.6, 1.6), -1.0, 0.3);
      if (rnd() < 0.5 && W.countWater() < 2 && (this.id !== 0 || W.shows > 0)) this.plan = [{ type: 'slide', x: ex, z: T.shoreZ(ex) + 0.55, v0: 0.8 }, { type: 'cruise', dur: rr(8, 14) }];
      else this.plan = [{ type: 'slide', x: ex, z: T.shoreZ(ex) - 0.8, v0: 0.8 }];
      return;
    }
    if (this.wet > 0.5) { this.plan = [{ type: 'act', name: 'shake', dur: 1.0 }, { type: 'act', name: 'preen', dur: rr(2.5, 4) }]; return; }
    if (r < 0.3) this.plan = [{ type: 'wait', dur: rr(1.2, 3.4) }];
    else if (r < 0.52) { const p = this.landTarget(); this.plan = [{ type: 'walk', x: p[0], z: p[1] }, { type: 'wait', dur: rr(0.6, 2) }]; }
    else if (r < 0.70) this.plan = [{ type: 'act', name: 'preen', dur: rr(2.6, 4.4) }];
    else if (r < 0.77) this.plan = [{ type: 'act', name: 'shake', dur: 1.0 }];
    else if (r < 0.85) this.plan = [{ type: 'act', name: 'flap', dur: 1.6 }];
    else if (r < 0.90) this.plan = [{ type: 'act', name: 'call', dur: 2.3 }];
    else if (W.countWater() < 2 && (this.id !== 0 || W.shows > 0)) this.plan = [{ type: 'cruise', dur: rr(10, 20) }];
    else this.plan = [{ type: 'wait', dur: rr(1, 2.5) }];
  };
  PP.planForFish = function (f) {
    f.claim = this;
    if (f.water) this.setPlan([{ type: 'chase', fish: f }]);
    else this.setPlan([{ type: 'walk', fish: f, toFish: true, v: 0.44, r: 0.05 }, { type: 'eat', fish: f }]);
  };
  PP.bridgeToLand = function (x, z) {
    if (this.mode === 'swim') {
      if (rnd() < 0.5) this.plan.unshift({ type: 'leap', x, z, h: rr(0.3, 0.42) });
      else this.plan.unshift({ type: 'wade', x, z });
    } else if (this.mode === 'prone') this.plan.unshift({ type: 'stand' });
    else this.plan.unshift({ type: 'wait', dur: 0.1 });
  };
  PP.bridgeToWater = function (pt) {
    if (this.mode === 'land' || this.mode === 'prone') {
      const ex = clamp(this.x + (pt[0] - this.x) * 0.35, -1.0, 0.45);
      const ez = T.shoreZ(ex) + 0.5;
      if (this.mode === 'prone' || T.dLand(this.x, this.z) > 0.55) this.plan.unshift({ type: 'slide', x: ex, z: ez });
      else this.plan.unshift({ type: 'wadeIn', x: ex, z: ez });
    } else this.plan.unshift({ type: 'wait', dur: 0.1 });
  };

  PP.think = function (dt, W) {
    // 魚を探す
    this.fishT -= dt;
    if (this.fishT <= 0) {
      this.fishT = 0.25;
      if (!this.busy() && !(this.workT > 0)) { const f = W.claimFish(this); if (f) this.planForFish(f); }   // workT: 食べたあと、石をひとつ運ぶまで（eco.js）
    }
    if (!this.plan.length) this.idlePlan(W);
    const s = this.plan[0];
    if (!s.started) { s.started = true; s.t = 0; const fn = this['in_' + s.type]; if (fn) fn.call(this, s, W); }
    s.t += dt;
    if (this['do_' + s.type].call(this, dt, s, W)) {
      const i = this.plan.indexOf(s);
      if (i >= 0) this.plan.splice(i, 1);
      if (!this.plan.length) this.lock = false;
    }
  };

  // ---------- 視線
  PP.gaze = function (dt, W) {
    this.gazeT -= dt;
    if (this.gazeT <= 0) {
      const r = rnd();
      const hp = this.headPos();
      if (W.show && W.show.hero && W.show.hero !== this && rnd() < 0.8) this.gazePt = W.show.hero.P.out.head;
      else if (r < 0.3) this.gazePt = VIEW;
      else if (r < 0.44) { const o = W.penguins[(this.id + 1 + ((rnd() * 2) | 0)) % W.penguins.length]; this.gazePt = o !== this ? o.P.out.head : VIEW; }
      else if (r < 0.52) this.gazePt = [W.bucket.x, W.bucket.y + 0.3, W.bucket.z];
      else {
        const a = (this.mode === 'land' ? this.yaw : this.heading) + rr(-1.5, 1.5);
        this.gazePt = [hp[0] + Math.sin(a) * 2, hp[1] + rr(-0.6, 0.35), hp[2] + Math.cos(a) * 2];
      }
      this.gazeT = rnd() < 0.25 ? rr(1.4, 3.0) : rr(0.35, 1.2);
      this.tg.headTilt = rnd() < 0.28 ? rr(-0.32, 0.32) : 0;
    }
    this.lookPt = this.gazePt;
    if (W.gazePt && this.mode === 'land') this.lookPt = W.gazePt;
  };

  // ---------- 陸の歩行
  PP.walkCtl = function (dt, tx, tz, vmax, W, allowWater) {
    const dx = tx - this.x, dz = tz - this.z, dist = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    const dy = dist > 0.02 ? angDiff(this.yaw, want) : 0;
    const turn = clamp(dy, -2.7 * dt, 2.7 * dt);
    this.yaw += turn;
    const align = clamp(Math.cos(dy) * 1.5 - 0.5, 0, 1);
    T.grad(this.x, this.z, tg2);
    const slope = tg2[0] * Math.sin(this.yaw) + tg2[1] * Math.cos(this.yaw);
    const v = vmax * align * clamp(dist / 0.1, 0.2, 1) * clamp(1 - slope * 0.75, 0.6, 1.15);
    this.speed = damp(this.speed, v, 7, dt);
    let nx = this.x + Math.sin(this.yaw) * this.speed * dt, nz = this.z + Math.cos(this.yaw) * this.speed * dt;
    // ほかのペンギンとバケツを避ける
    if (W) {
      for (const o of W.penguins) {
        if (o === this || o.mode !== 'land') continue;
        const ox = nx - o.x, oz = nz - o.z, od = Math.hypot(ox, oz), rad = 0.33;
        if (od < rad && od > 1e-4) {
          const k = (rad - od) * 0.5;
          nx += (ox / od) * k; nz += (oz / od) * k;
          const st = o.plan[0];
          if (!o.lock && (!st || st.type === 'wait' || (st.type === 'act' && st.name !== 'land'))) {
            const qx = o.x - (ox / od) * k, qz = o.z - (oz / od) * k;
            if (T.dLand(qx, qz) > 0.16 && qz > -4.3) { o.x = qx; o.z = qz; }
          }
        }
      }
      const bx = nx - W.bucket.x, bz = nz - W.bucket.z, bd = Math.hypot(bx, bz);
      if (bd < 0.3 && bd > 1e-4) { nx += (bx / bd) * (0.3 - bd); nz += (bz / bd) * (0.3 - bd); }
    }
    if (A.Nest) { // 石の巣は回りこむ（自分が上にいる巣は別）
      tg2[0] = nx; tg2[1] = nz;
      A.Nest.walkAvoid(tg2, Math.sin(this.yaw), Math.cos(this.yaw), this.inNest, this);
      nx = tg2[0]; nz = tg2[1];
    }
    if (allowWater || T.h(nx, nz) > -0.3) { this.x = nx; this.z = nz; }
    this.gaitOn = this.speed > 0.03 || Math.abs(dy) > 0.12;
    this.stepHz = 1.9 + this.speed * 2.6;
    // 歩くときは翼を少し広げてバランスをとる
    const sp = Math.sin(Math.PI * this.gait) * this.walkAmt;
    const a = this.add;
    a.fa[0] += 0.26 * this.walkAmt + 0.10 * sp; a.fa[1] += 0.26 * this.walkAmt - 0.10 * sp;
    a.fc[0] += 0.10 * this.walkAmt - 0.12 * sp; a.fc[1] += 0.10 * this.walkAmt + 0.12 * sp;
    a.pitch += 0.07 * this.walkAmt + clamp(slope * 0.25, -0.05, 0.14);
    return dist;
  };

  // ---------- 腹すべり（トボガン）
  PP.proneCtl = function (dt, tx, tz, o) {
    const v = this.vel;
    T.grad(this.x, this.z, tg2);
    const k = 1 / (1 + tg2[0] * tg2[0] + tg2[1] * tg2[1]);
    let ax = -G * tg2[0] * k, az = -G * tg2[1] * k;
    let sp = Math.hypot(v[0], v[2]);
    const mu = 0.05 + (o.brake ? 0.45 : 0);
    if (sp > 1e-3) { ax -= (v[0] / sp) * (mu * G + 0.10 * sp * sp); az -= (v[2] / sp) * (mu * G + 0.10 * sp * sp); }
    let dx = tx - this.x, dz = tz - this.z;
    const dist = Math.hypot(dx, dz) || 1;
    dx /= dist; dz /= dist;
    const pushing = sp < (o.cruise || 1.1) && !o.brake;
    this.kick = damp(this.kick, pushing ? 1 : 0, 6, dt);
    if (pushing) {
      const pulse = 0.55 + 0.45 * Math.max(0, Math.sin(this.strokePh));
      ax += dx * (o.push || 2.2) * pulse; az += dz * (o.push || 2.2) * pulse;
    }
    this.strokePh += dt * TAU * 2.6;
    v[0] += ax * dt; v[2] += az * dt;
    if (A.Nest) { // 石の巣へ突っこまない: 内向きの速さを横へ逃がして回りこむ
      for (const n of A.Nest.nests) {
        const qx = this.x - n.x, qz = this.z - n.z, qd = Math.hypot(qx, qz), R = n.avoidR + 0.04;
        if (qd > R + 0.2 || qd < 1e-4) continue;
        const ux = qx / qd, uz = qz / qd, inward = -(v[0] * ux + v[2] * uz);
        if (inward > 0) {
          const k = clamp(1 - (qd - R) / 0.2, 0, 1), s0 = Math.hypot(v[0], v[2]);
          v[0] += ux * inward * k; v[2] += uz * inward * k;
          const s1 = Math.hypot(v[0], v[2]);
          if (s1 < 0.05) { v[0] = -uz * s0; v[2] = ux * s0; } else { v[0] *= s0 / s1; v[2] *= s0 / s1; }
        }
        if (qd < R) { this.x = n.x + ux * R; this.z = n.z + uz * R; }
      }
    }
    sp = Math.hypot(v[0], v[2]);
    if (sp > 0.05) {
      // 進行方向を目標へ寄せる（カービング）
      const cur = Math.atan2(v[0], v[2]), want = Math.atan2(dx, dz);
      const na = cur + clamp(angDiff(cur, want), -(o.steer || 1.5) * dt, (o.steer || 1.5) * dt);
      v[0] = Math.sin(na) * sp; v[2] = Math.cos(na) * sp;
      this.heading += clamp(angDiff(this.heading, na), -5 * dt, 5 * dt);
    } else this.heading += clamp(angDiff(this.heading, Math.atan2(dx, dz)), -2.5 * dt, 2.5 * dt);
    if (o.brake && sp < 0.08) { v[0] = 0; v[2] = 0; }
    this.x += v[0] * dt; this.z += v[2] * dt;
    this.speed = sp;
    if (o.W) { // 立っている仲間はすべってくるペンギンをよける
      for (const q of o.W.penguins) {
        if (q === this || q.mode !== 'land' || q.lock) continue;
        const qx = q.x - (this.x + v[0] * 0.25), qz = q.z - (this.z + v[2] * 0.25), qd = Math.hypot(qx, qz);
        if (qd < 0.5 && qd > 1e-4) {
          const nx2 = q.x + (qx / qd) * (0.5 - qd), nz2 = q.z + (qz / qd) * (0.5 - qd);
          if (T.dLand(nx2, nz2) > 0.16) { q.x = nx2; q.z = nz2; }
        }
      }
    }
    // 雪けむりと跡
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const gy = T.h(this.x, this.z);
    if (gy > 0.01) {
      this.snowAcc += dt * sp * 22;
      while (this.snowAcc > 1) { this.snowAcc -= 1; FX.snow(this.x + fx * 0.18, gy, this.z + fz * 0.18, fx, fz, 1, 0.5 + sp * 0.35); }
      const lx = this.lastTrail[0], lz = this.lastTrail[1];
      if (Math.hypot(this.x - lx, this.z - lz) > 0.035) { Trail.belly(lx, lz, this.x, this.z, 0.24 * this.size); this.lastTrail[0] = this.x; this.lastTrail[1] = this.z; }
    }
    // 翼と足でこぐ
    const a = this.add, row = Math.sin(this.strokePh) * this.kick;
    a.fc[0] += -0.35 * row; a.fc[1] += -0.35 * row; a.fa[0] += 0.12 * row; a.fa[1] += 0.12 * row;
    if (Au()) Au().slide(sp);
    // 水に入った
    if (gy < -0.045) {
      this.c3[0] = this.x; this.c3[1] = -0.03; this.c3[2] = this.z;
      v[1] = -(0.35 + 0.22 * sp);
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      this.fwd3[0] = v[0] / l; this.fwd3[1] = v[1] / l; this.fwd3[2] = v[2] / l;
      this.setMode('swim', 0.16);
      this.wet = 1; this.airFilm = 1;
      FX.splash(this.x, this.z, clamp(sp / 3.2, 0.25, 1.4), v[0], v[2]);
      if (Au()) { Au().splash(clamp(sp / 3.5, 0.2, 1)); Au().slide(0); }
    }
    return dist;
  };

  // ---------- 水中飛行
  PP.routeWater = function (p, t, out) { // 入り江の角を回りこむ
    out[0] = t[0]; out[1] = t[1]; out[2] = t[2];
    const L = Math.hypot(t[0] - p[0], t[2] - p[2]);
    for (let i = 1; i <= 8; i++) {
      const u = i / 9;
      if (u * L < 0.3) continue;
      if ((1 - u) * L < 0.5) break;      // 行き先のそば（浅瀬）は調べない
      const x = lerp(p[0], t[0], u), z = lerp(p[2], t[2], u);
      if (T.h(x, z) > -0.2) { out[0] = 1.45; out[1] = clamp(lerp(p[1], t[1], 0.5), -0.6, -0.25); out[2] = -0.72; break; }
    }
    return out;
  };
  const rt = [0, 0, 0], des = [0, 0, 0], nd = [0, 0, 0];
  PP.swimCtl = function (dt, tgt, speed, o) {
    o = o || {};
    const p = this.c3, v = this.vel;
    const t2 = o.noRoute ? tgt : this.routeWater(p, tgt, rt);
    let dx = t2[0] - p[0], dy = t2[1] - p[1], dz = t2[2] - p[2];
    const dist = Math.hypot(tgt[0] - p[0], tgt[1] - p[1], tgt[2] - p[2]);
    let l = Math.hypot(dx, dy, dz) || 1;
    des[0] = dx / l; des[1] = dy / l; des[2] = dz / l;
    let sp = Math.hypot(v[0], v[1], v[2]);
    const cur = this.fwd3;
    if (sp > 0.05) { cur[0] = v[0] / sp; cur[1] = v[1] / sp; cur[2] = v[2] / sp; }
    // 床・水面・ガラスをよける
    const fm = o.floorM === undefined ? 0.13 : o.floorM;   // 床からはなす距離
    if (!o.noFloor) {
      const fl = Math.max(T.h(p[0], p[2]), T.h(p[0] + cur[0] * 0.35, p[2] + cur[2] * 0.35));
      if (p[1] < fl + fm * 2) des[1] += (fl + fm * 2 - p[1]) * 7;
    }
    if (!o.surfaceOK && p[1] > -0.17) des[1] -= (p[1] + 0.17) * 7;
    if (p[2] > -0.26) des[2] -= (p[2] + 0.26) * 8;
    l = Math.hypot(des[0], des[1], des[2]) || 1; des[0] /= l; des[1] /= l; des[2] /= l;
    const maxTurn = (o.turn || 2.4 + speed * 0.45) * dt;
    const ang = rotTowards(nd, cur, des, maxTurn);
    // 横へ曲がる速さから体を傾ける
    const turnY = (cur[2] * nd[0] - cur[0] * nd[2]) / Math.max(dt, 1e-3);
    this.bank = damp(this.bank, clamp(-turnY * 0.3, -1.0, 1.0) * (o.calm ? 0.25 : 1), 5, dt);
    const tsp = speed * (0.55 + 0.45 * clamp(Math.cos(ang), 0, 1));
    sp = damp(sp, tsp, o.accel || 2.4, dt);
    // 羽ばたきの拍で少し伸び縮みする
    const hz = 1.25 + sp * 0.6;
    this.strokePh += dt * TAU * hz;
    const effort = clamp((tsp - sp) * 1.2 + 0.3 + sp * 0.12, 0.1, 1);
    this.glideT -= dt;
    if (this.glideT <= 0) { this.glide = this.glide > 0 ? 0 : rr(0.5, 1.1); this.glideT = this.glide > 0 ? this.glide : rr(1.6, 4.5); }
    const gl = (this.glide > 0 && sp > 0.5 && speed < 2.5) ? 1 : 0;
    this.glideK = damp(this.glideK || 0, gl, 6, dt);
    const amp = (0.26 + 0.5 * effort) * (1 - 0.85 * this.glideK) * (o.calm ? 0.35 : 1);
    const sph = Math.sin(this.strokePh), cph = Math.cos(this.strokePh);
    const a = this.add;
    a.fb[0] += amp * sph; a.fb[1] += amp * sph;
    a.fd[0] += -0.55 * amp * cph; a.fd[1] += -0.55 * amp * cph;
    a.ff[0] += -0.22 * amp * cph; a.ff[1] += -0.22 * amp * cph;
    a.fc[0] += 0.5 * this.glideK; a.fc[1] += 0.5 * this.glideK;
    a.pitch += 0.05 * amp * cph;
    const surge = 1 + 0.10 * amp * Math.max(0, cph);
    v[0] = nd[0] * sp * surge; v[1] = nd[1] * sp * surge; v[2] = nd[2] * sp * surge;
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    v[0] = nd[0] * sp; v[1] = nd[1] * sp; v[2] = nd[2] * sp;
    if (p[2] > -0.17) p[2] = -0.17;
    if (!o.surfaceOK && p[1] > -0.05) p[1] = -0.05;
    if (!o.noFloor) { const fl = T.h(p[0], p[2]); if (p[1] < fl + fm) p[1] = fl + fm; }
    this.fwd3[0] = nd[0]; this.fwd3[1] = nd[1]; this.fwd3[2] = nd[2];
    this.heading = Math.atan2(nd[0], nd[2]);
    this.speed = sp;
    // 羽毛から抜ける空気の泡の尾
    this.airFilm = Math.max(0, this.airFilm - dt * 0.4);
    this.bubAcc += dt * (sp * sp * 2.6 + this.airFilm * 60 + 0.4);
    while (this.bubAcc > 1) {
      this.bubAcc -= 1;
      const b = rr(-0.25, 0.1);
      FX.spawn(0, p[0] + nd[0] * b + rr(-0.07, 0.07), Math.min(-0.02, p[1] + nd[1] * b + rr(-0.05, 0.08)), p[2] + nd[2] * b + rr(-0.07, 0.07),
        v[0] * 0.15 + rr(-0.1, 0.1), 0.05, v[2] * 0.15 + rr(-0.1, 0.1), 0.003 + rnd() * rnd() * 0.009, rr(0.8, 2.2));
    }
    if (Au()) Au().swim(sp, p[2]);
    return dist;
  };

  // ---------- ステップ: 歩く
  PP.do_walk = function (dt, s, W) {
    if (s.fish) {
      const f = s.fish;
      if (f.state === 'eaten' || f.claim !== this) return true;
      if (f.water) { this.planForFish(f); return false; }
      const fx = f.state === 'fly' ? f.tgt[0] : f.pos[0], fz = f.state === 'fly' ? f.tgt[2] : f.pos[2];
      const ddx = fx - this.x, ddz = fz - this.z, dd = Math.hypot(ddx, ddz) || 1;
      const stop = 0.215 * this.size;
      s.x = fx - (ddx / dd) * stop; s.z = fz - (ddz / dd) * stop;
      s.fx = fx; s.fz = fz;
    }
    if (this.mode !== 'land') { this.bridgeToLand(s.x, s.z); return false; }
    const d = this.walkCtl(dt, s.x, s.z, s.v || 0.33, W, false);
    if (s.best === undefined || d < s.best - 0.01) { s.best = d; s.bt = s.t; }
    if (s.t - s.bt > 1.8) { this.gaitOn = false; this.speed = 0; return true; }
    this.lookPt = s.fish ? s.fish.pos : [s.x, T.h(s.x, s.z) + 0.42 * this.size, s.z];
    if (s.fish && d < 0.5) this.tg.neckExt = 1.12;
    if (d < (s.r || 0.07)) {
      if (s.fish) { // 魚の方を向く
        const want = Math.atan2(s.fx - this.x, s.fz - this.z);
        const dy = angDiff(this.yaw, want);
        if (Math.abs(dy) > 0.12) { this.yaw += clamp(dy, -3 * dt, 3 * dt); this.gaitOn = true; return false; }
      }
      this.gaitOn = false; this.speed = 0;
      return true;
    }
    return s.t > 25;
  };
  PP.do_face = function (dt, s, W) {
    if (this.mode !== 'land') return true;
    const want = s.pt ? Math.atan2(s.pt[0] - this.x, s.pt[1] - this.z) : s.yaw;
    const dy = angDiff(this.yaw, want);
    this.yaw += clamp(dy, -2.6 * dt, 2.6 * dt);
    this.gaitOn = Math.abs(dy) > 0.08; this.stepHz = 2.6;
    this.gaze(dt, W);
    return Math.abs(dy) < 0.06 || s.t > 3;
  };
  PP.do_wait = function (dt, s, W) {
    this.gaitOn = false;
    this.gaze(dt, W);
    if (this.mode === 'swim') this.swimCtl(dt, [this.c3[0] + this.fwd3[0], this.c3[1], this.c3[2] + this.fwd3[2]], 0.3, {});
    return s.t >= s.dur;
  };

  // ---------- ステップ: しぐさ
  PP.in_act = function (s, W) {
    if (s.name === 'preen') { s.v = s.v || ['chest', 'chest', 'flipL', 'flipR', 'back', 'belly'][(rnd() * 6) | 0]; s.jt = 0; s.jp = [0, 0, 0]; }
    if (s.name === 'happy' || s.name === 'react') { if (Au()) Au().chirp(this.size); }
    if (s.name === 'react') s.sgn = rnd() < 0.5 ? -1 : 1;
    if (s.name === 'call' || s.name === 'celebrate') s.sung = false;
    if (s.name === 'shake' && Au()) Au().shake();
    if (s.name === 'flap' && Au()) Au().flap(0.7);
  };
  PP.do_act = function (dt, s, W) {
    if (this.mode !== 'land') return true;
    const t = s.t, d = s.dur, u = clamp(t / d, 0, 1), a = this.add, o = this.P.out;
    this.gaitOn = false;
    const env = Math.sin(Math.PI * u);
    switch (s.name) {
      case 'happy': {
        const f = Math.sin(TAU * 7 * t) * smooth(0, 0.15, u) * smooth(1, 0.8, u);
        a.fa[0] += 0.5 + 0.38 * f; a.fa[1] += 0.5 + 0.38 * f;
        a.hop += 0.03 * Math.abs(Math.sin(TAU * 3.2 * t)) * env;
        a.tailWag += 0.5 * Math.sin(TAU * 8 * t) * env;
        a.headTilt += 0.22 * Math.sin(TAU * 1.6 * t);
        this.lookPt = VIEW; this.tg.neckExt = 1.1;
        break;
      }
      case 'react': {
        this.lookPt = VIEW;
        this.tg.headTilt = 0.42 * s.sgn * smooth(0.0, 0.2, u) * smooth(1, 0.75, u);
        this.tg.neckExt = 1.16;
        if (t > 0.3 && t < 1.15) { const f = Math.sin(TAU * 6.5 * t); a.fa[0] += 0.45 + 0.35 * f; a.fa[1] += 0.45 + 0.35 * f; }
        if ((t > 0.12 && t < 0.24) || (t > 0.5 && t < 0.62)) this.blink = 1;
        a.hop += 0.02 * Math.abs(Math.sin(TAU * 3 * t)) * env;
        a.tailWag += 0.4 * Math.sin(TAU * 7 * t) * env;
        break;
      }
      case 'flap': {
        this.tg.neckExt = 1.28; this.tg.curl = -0.28;
        const f = Math.sin(TAU * 5.2 * t) * env;
        a.fa[0] += (0.55 + 0.5 * f) * smooth(0, 0.2, u); a.fa[1] += (0.55 + 0.5 * f) * smooth(0, 0.2, u);
        a.ff[0] += 0.15 * f; a.ff[1] += 0.15 * f;
        const hp = o.head; this.lookPt = [hp[0] + Math.sin(this.yaw), hp[1] + 0.5, hp[2] + Math.cos(this.yaw)];
        break;
      }
      case 'shake': {
        a.roll += 0.10 * env * Math.sin(TAU * 9 * t);
        a.headTilt += 0.6 * env * Math.sin(TAU * 11 * t + 1);
        a.yaw += 0.12 * env * Math.sin(TAU * 9 * t + 0.7);
        this.tg.puff = u < 0.7 ? 0.9 : 0;
        a.fa[0] += 0.35 * env; a.fa[1] += 0.35 * env;
        a.tailWag += 0.7 * env * Math.sin(TAU * 12 * t);
        if (this.wet > 0.12) {
          const n = Math.round(90 * dt * this.wet * env + rnd() * 0.6);
          if (n > 0) { FX.drops(o.head[0], o.head[1], o.head[2], n, 0.9); FX.drops(o.belly[0], o.belly[1] + 0.12, o.belly[2], n, 1.1); }
          this.wet = Math.max(0.1, this.wet - dt * 0.75);
        }
        this.lookPt = null;
        break;
      }
      case 'call': case 'celebrate': {
        const hp = o.neckBase, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        const up = smooth(0.05, 0.3, u) * smooth(1, 0.8, u);
        this.lookPt = [hp[0] + fx * lerp(1, 0.22, up), hp[1] + lerp(0.2, 1.0, up), hp[2] + fz * lerp(1, 0.22, up)];
        this.tg.neckExt = lerp(1, 1.5, up); this.tg.curl = -0.12 - 0.12 * up;
        const sing = u > 0.25 && u < 0.82;
        a.beak += sing ? 0.3 + 0.18 * Math.sin(TAU * 9 * t) : 0;
        a.breath += sing ? 1.5 * Math.sin(TAU * 9 * t) : 0;
        const wv = s.name === 'celebrate' ? 0.45 * Math.sin(TAU * 5.5 * t) : 0.18 * Math.sin(TAU * 2.2 * t);
        a.fa[0] += up * (0.7 + wv); a.fa[1] += up * (0.7 + wv);
        if (s.name === 'celebrate') a.hop += 0.025 * Math.abs(Math.sin(TAU * 3 * t)) * env;
        if (sing && !s.sung) { s.sung = true; if (Au()) Au().call(this.size); }
        break;
      }
      case 'preen': {
        this.tg.puff = u < 0.85 ? 0.75 : 0;
        s.jt -= dt;
        if (s.jt <= 0) { s.jt = rr(0.22, 0.5); s.jp[0] = rr(-1, 1); s.jp[1] = rr(-1, 1); s.jp[2] = rr(-1, 1); }
        const nib = 0.1 + 0.1 * Math.sin(TAU * 7.5 * t);
        a.beak += nib;
        this.lookRate = 16;
        const S = o.rootS, Tt = o.rootT, F = o.rootF, sc = this.size;
        if (s.v === 'chest' || s.v === 'belly') {
          const hgt = s.v === 'chest' ? 0.30 : 0.2;
          this.lookPt = [o.belly[0] + F[0] * 0.15 * sc + Tt[0] * hgt * sc * 0.4 + S[0] * 0.06 * s.jp[0], o.belly[1] + (hgt - 0.14 + 0.05 * s.jp[1]) * sc, o.belly[2] + F[2] * 0.15 * sc + S[2] * 0.06 * s.jp[0]];
          this.tg.neckExt = 1.05; this.tg.curl = 0.02;
        } else if (s.v === 'flipL' || s.v === 'flipR') {
          const m = s.v === 'flipL' ? 0 : 1, sg = m ? -1 : 1, sh = o.shoulder[m];
          this.tg.fa[m] = 0.85; this.tg.fc[m] = -0.2;
          this.lookPt = [sh[0] + S[0] * sg * 0.10 * sc + F[0] * 0.05, sh[1] - (0.08 + 0.05 * (s.jp[1] + 1)) * sc, sh[2] + S[2] * sg * 0.10 * sc + F[2] * 0.05];
          this.tg.headTilt = 0.25 * sg; this.tg.neckExt = 1.1;
        } else {
          const sg = s.jp[0] > 0 ? 1 : -1;
          this.lookPt = [o.belly[0] - F[0] * 0.2 * sc + S[0] * sg * 0.13 * sc, o.belly[1] + (0.1 + 0.06 * s.jp[1]) * sc, o.belly[2] - F[2] * 0.2 * sc + S[2] * sg * 0.13 * sc];
          this.tg.neckExt = 1.2; a.tailWag += 0.3 * Math.sin(TAU * 3 * t);
        }
        if (u > 0.88) { this.lookPt = null; this.tg.fa[0] = this.tg.fa[1] = 0.27; this.tg.fc[0] = this.tg.fc[1] = 0.12; this.tg.headTilt = 0; }
        break;
      }
      case 'pet': {
        // なでられている: 羽をふくらませ、目を細める
        this.tg.puff = 1; this.tg.lid = 0.82; this.tg.neckExt = 0.9;
        a.roll += 0.05 * Math.sin(TAU * 0.9 * t);
        a.fa[0] += 0.12 + 0.04 * Math.sin(TAU * 5 * t); a.fa[1] += 0.12 + 0.04 * Math.sin(TAU * 5 * t + 1);
        a.tailWag += 0.35 * Math.sin(TAU * 4 * t);
        this.lookPt = VIEW; this.tg.headTilt = 0.2 * Math.sin(TAU * 0.4 * t);
        if (W.petting === this) s.dur = Math.max(s.dur, t + 0.5);
        if (t >= s.dur - 0.02) { this.tg.puff = 0; this.tg.lid = 0; this.tg.headTilt = 0; }
        break;
      }
      case 'peek': {
        // 坂の上から下をのぞきこみ、こちらを見る
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), hp = o.head;
        if (u < 0.45) { this.lookPt = [hp[0] + fx * 0.6, hp[1] - 0.5, hp[2] + fz * 0.6]; this.tg.neckExt = 1.3; a.pitch += 0.2 * smooth(0, 0.2, u); }
        else { this.lookPt = VIEW; this.tg.neckExt = 1.15; const f = Math.sin(TAU * 6.5 * t); a.fa[0] += 0.5 + 0.4 * f; a.fa[1] += 0.5 + 0.4 * f; a.hop += 0.02 * Math.abs(Math.sin(TAU * 3 * t)); }
        break;
      }
      case 'land': {
        a.fa[0] += 0.9 * (1 - u); a.fa[1] += 0.9 * (1 - u);
        if (s.wx !== undefined) this.walkCtl(dt, s.wx, s.wz, 0.5 * (1 - u), W, false);
        break;
      }
    }
    if (t >= d) {
      this.poseStand(); this.tg.puff = 0; this.tg.lid = 0; this.tg.headTilt = 0; this.lookRate = 13;
      return true;
    }
    return false;
  };

  // ---------- ステップ: 陸で魚を食べる（くわえる→頭から丸のみ→のどのふくらみが下りていく）
  PP.do_eat = function (dt, s, W) {
    const f = s.fish, t = s.t, a = this.add, o = this.P.out;
    if (this.mode !== 'land') return true;
    this.gaitOn = false;
    if (!s.got) {
      if (!f || f.state === 'eaten' || f.claim !== this || f.water) return true;
      if (f.state === 'fly') { s.t = 0; this.lookPt = f.pos; return false; }
      this.lookPt = f.pos;
      const dy = o.neckBase[1] - f.pos[1];
      this.tg.pitch = clamp(0.35 + dy * 1.5, 0.3, 1.05);
      this.tg.neckExt = 1.42;
      this.tg.beak = t > 0.12 ? 0.42 : 0;
      a.fa[0] += 0.35; a.fa[1] += 0.35; a.fc[0] += 0.3; a.fc[1] += 0.3;
      const bt = o.beakTip, md = Math.hypot(bt[0] - f.pos[0], bt[1] - f.pos[1], bt[2] - f.pos[2]);
      if ((t > 0.3 && md < 0.075) || t > 0.75) { s.got = true; s.gt = 0; f.state = 'held'; f.holder = this; f.k = 0; f.turn = 0; if (Au()) Au().peck(); }
      return false;
    }
    s.gt += dt;
    const g = s.gt, hp = o.neckBase, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.tg.pitch = 0;
    if (g < 0.55) { // 持ち上げて向きをそろえる
      this.lookPt = [hp[0] + fx, hp[1] + 0.45, hp[2] + fz];
      this.tg.neckExt = 1.2; this.tg.beak = 0.3;
      f.turn = smooth(0.1, 0.5, g);
    } else if (g < 1.1) { // 上を向いてのみこむ
      const k = smooth(0.55, 1.02, g);
      this.lookPt = [hp[0] + fx * 0.6, hp[1] + 1.0, hp[2] + fz * 0.6];
      this.tg.neckExt = 1.3; this.tg.beak = lerp(0.5, 0.1, k);
      f.turn = 1; f.k = k;
      if (k > 0.98 && f.state === 'held') { f.state = 'eaten'; this.bulge = 0; this.full++; W.onEat(this); if (Au()) Au().gulp(); }
    } else { // ごくん。頭を小さくふる
      this.tg.beak = 0; this.tg.neckExt = 1.05;
      this.lookPt = [hp[0] + fx, hp[1] + 0.3, hp[2] + fz];
      if (f.state === 'held') { f.state = 'eaten'; this.bulge = 0; this.full++; W.onEat(this); }
      a.headTilt += 0.3 * Math.sin(TAU * 6 * (g - 1.1)) * smooth(1.75, 1.2, g);
    }
    if (g > 1.75) {
      this.poseStand();
      this.plan.splice(1, 0, { type: 'act', name: 'happy', dur: 1.3 });
      return true;
    }
    return false;
  };

  // ---------- ステップ: 腹ばいになって滑る
  PP.do_slide = function (dt, s, W) {
    if (this.mode === 'swim') return true;
    if (this.mode === 'air') return false;
    if (this.mode === 'land') {
      const want = Math.atan2(s.x - this.x, s.z - this.z), dy = angDiff(this.yaw, want);
      this.yaw += clamp(dy, -3.2 * dt, 3.2 * dt);
      this.gaitOn = Math.abs(dy) > 0.1; this.stepHz = 3;
      this.lookPt = [s.x, T.h(s.x, s.z), s.z];
      if (Math.abs(dy) < 0.45) {
        s.f = (s.f || 0) + dt;
        this.tg.pitch = 1.5; this.tg.neckExt = 1.15;
        this.add.fa[0] += 0.7; this.add.fa[1] += 0.7;
        this.add.hop += 0.05 * Math.sin(Math.PI * clamp(s.f / 0.34, 0, 1));
        this.x += Math.sin(this.yaw) * 0.55 * dt; this.z += Math.cos(this.yaw) * 0.55 * dt;
        if (s.f > 0.34) {
          const k = 0.2 * this.size;
          this.x += Math.sin(this.yaw) * k; this.z += Math.cos(this.yaw) * k;
          this.heading = this.yaw;
          this.vel[0] = Math.sin(this.yaw) * (s.v0 || 0.7); this.vel[1] = 0; this.vel[2] = Math.cos(this.yaw) * (s.v0 || 0.7);
          this.lastTrail[0] = this.x; this.lastTrail[1] = this.z;
          this.setMode('prone', 0.24);
          FX.snow(this.x, T.h(this.x, this.z), this.z, Math.sin(this.yaw), Math.cos(this.yaw), 10, 1.1);
          if (Au()) Au().thud(0.6);
        }
      }
      return false;
    }
    const into = T.h(s.x, s.z) < 0;
    const dd = Math.hypot(s.x - this.x, s.z - this.z);
    const d = this.proneCtl(dt, s.x, s.z, { cruise: s.v || 1.15, push: s.push || 2.3, steer: s.steer, brake: !into && dd < 0.45, W });
    if (this.mode === 'swim') return true;
    this.lookPt = null;
    if (!into && d < 0.3 && this.speed < 0.3) { this.plan.splice(1, 0, { type: 'stand' }); return true; }
    return s.t > 20;
  };
  PP.in_stand = function (s) {
    if (this.mode !== 'prone') return;
    const k = 0.14 * this.size;
    this.yaw = this.heading;
    this.x -= Math.sin(this.yaw) * k; this.z -= Math.cos(this.yaw) * k;
    this.setMode('land', 0.5);
    this.ch.pitch = 1.3; this.tg.pitch = 0;
    if (Au()) Au().slide(0);
  };
  PP.do_stand = function (dt, s) {
    this.add.fa[0] += 0.6 * (1 - clamp(s.t / 0.6, 0, 1)); this.add.fa[1] += 0.6 * (1 - clamp(s.t / 0.6, 0, 1));
    return s.t > 0.6;
  };
  PP.do_wadeIn = function (dt, s, W) {
    if (this.mode !== 'land') return true;
    this.walkCtl(dt, s.x, s.z, 0.4, W, true);
    this.lookPt = [s.x, -0.2, s.z];
    const gy = T.h(this.x, this.z);
    if (gy < 0.0 && rnd() < dt * 6) FX.ripple(this.x, this.z, 1.5, 0.05);
    if (s.t > 12 && gy >= -0.2) return true;
    if (gy < -0.2) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      this.c3[0] = this.x + fx * 0.1; this.c3[1] = -0.1; this.c3[2] = this.z + fz * 0.1;
      this.vel[0] = fx * 0.8; this.vel[1] = -0.15; this.vel[2] = fz * 0.8;
      this.fwd3[0] = fx; this.fwd3[1] = -0.15; this.fwd3[2] = fz;
      this.setMode('swim', 0.4);
      this.wet = 1; this.airFilm = 0.7;
      FX.splash(this.x, this.z, 0.3, fx, fz);
      if (Au()) Au().splash(0.3);
      return true;
    }
    return false;
  };

  // ---------- ステップ: 泳ぐ
  PP.do_swim = function (dt, s, W) {
    if (this.mode === 'land' || this.mode === 'prone') { this.bridgeToWater(s.pts[0]); return false; }
    if (this.mode !== 'swim') return false;
    s.i = s.i || 0;
    const d = this.swimCtl(dt, s.pts[s.i], s.pts[s.i][3] || s.v || 1.3, s);
    this.lookPt = null;
    if (d < (s.r || 0.32)) {
      s.i++;
      if (s.i === s.rollAt) { this.bankSpin = TAU; this.airFilm = 1; if (Au()) Au().chirp(this.size); }
      if (s.i >= s.pts.length) return true;
    }
    return s.t > 30;
  };
  PP.do_cruise = function (dt, s, W) {
    if (this.mode === 'land' || this.mode === 'prone') { this.bridgeToWater(W.randomWater()); return false; }
    if (this.mode !== 'swim') return false;
    if (W.lure.active) { this.plan.unshift({ type: 'follow' }); return false; }
    if (!s.pt || s.reach) {
      s.reach = false;
      if (rnd() < 0.2) { s.float = rr(2.5, 5); s.pt = T.clampWater([this.c3[0] + rr(-0.6, 0.6), -0.07, this.c3[2] + rr(-0.3, 0.3)]); s.pt[1] = -0.075; }
      else { s.pt = W.randomWater(); s.v = rnd() < 0.3 ? rr(2.2, 3.2) : rr(0.8, 1.5); s.float = 0; }
    }
    if (s.float > 0) {
      s.float -= dt;
      const d = Math.hypot(s.pt[0] - this.c3[0], s.pt[2] - this.c3[2]);
      this.swimCtl(dt, s.pt, d > 0.25 ? 0.5 : 0.07, { surfaceOK: true, turn: 1.6, calm: true });
      this.c3[1] = Math.min(this.c3[1], -0.07);
      this.gaze(dt, W);
      this.tg.neckExt = 1.1; this.tg.fa[0] = this.tg.fa[1] = 0.55;
      if (s.float <= 0) s.reach = true;
    } else {
      const d = this.swimCtl(dt, s.pt, s.v, {});
      this.tg.fa[0] = this.tg.fa[1] = 1.3;
      this.lookPt = this.c3[2] > -0.9 && this.speed < 1.8 ? VIEW : null;
      if (d < 0.35) s.reach = true;
    }
    return s.t > s.dur;
  };
  PP.do_follow = function (dt, s, W) {
    if (this.mode !== 'swim') return true;
    const L = W.lure;
    if (L.active) s.idle = 0; else { s.idle = (s.idle || 0) + dt; if (s.idle > 1.1) return true; }
    const tgt = [L.pt[0] + this.followOff[0], L.pt[1] + this.followOff[1], L.pt[2] + this.followOff[2]];
    T.clampWater(tgt);
    const d = Math.hypot(tgt[0] - this.c3[0], tgt[1] - this.c3[1], tgt[2] - this.c3[2]);
    this.swimCtl(dt, tgt, clamp(d * 2.6, 0.12, 3.4), { turn: 5.5, accel: 4 });
    this.lookPt = d < 0.35 ? VIEW : L.pt;
    return false;
  };
  PP.do_chase = function (dt, s, W) {
    const f = s.fish;
    if (!f || (f.claim !== this) || (f.state === 'eaten' && !s.got)) return true;
    if (!f.water && f.state !== 'fly' && !s.got) { this.planForFish(f); return false; }
    if (this.mode === 'land' || this.mode === 'prone') { this.bridgeToWater(f.state === 'fly' ? f.tgt : f.pos); return false; }
    if (this.mode !== 'swim') return false;
    if (!s.got) {
      const tp = f.state === 'fly' ? [f.tgt[0], -0.3, f.tgt[2]] : f.pos;
      const d = this.swimCtl(dt, tp, f.state === 'fly' ? 1.6 : 3.3, { turn: 5.5, accel: 3.5, floorM: 0.085 });
      this.lookPt = f.pos;
      this.tg.beak = d < 0.55 ? 0.45 : 0; this.tg.neckExt = d < 0.55 ? 1.22 : 1.08;
      const m = this.P.out.beakTip, md = Math.hypot(m[0] - f.pos[0], m[1] - f.pos[1], m[2] - f.pos[2]);
      if (f.state !== 'fly' && (md < 0.14 || d < 0.22)) {
        s.got = true; s.gt = 0; f.state = 'held'; f.holder = this; f.k = 0; f.turn = 1;
        FX.bubbles(m[0], m[1], m[2], 14, 0.1, true);
        if (Au()) Au().gulp();
      }
      return s.t > 20;
    }
    s.gt += dt;
    f.k = clamp(s.gt / 0.32, 0, 1);
    this.swimCtl(dt, [this.c3[0] + this.fwd3[0], clamp(this.c3[1], -0.8, -0.3), this.c3[2] + this.fwd3[2] * 0.5 - 0.2], 1.6, {});
    this.tg.beak = lerp(0.4, 0, f.k);
    if (s.gt > 0.32 && f.state === 'held') { f.state = 'eaten'; this.bulge = 0; this.full++; W.onEat(this); }
    if (s.gt > 0.75) {
      this.tg.beak = 0; this.tg.neckExt = 1.08;
      this.plan.splice(1, 0, { type: 'roll', dur: 1.0 });
      return true;
    }
    return false;
  };
  PP.in_roll = function (s) { // うれしくて、くるっと回る
    this.bankSpin = TAU;
    const p = this.c3;
    s.pt = T.clampWater([p[0] + this.fwd3[0] * 1.6, clamp(p[1] + 0.1, -0.7, -0.3), p[2] + this.fwd3[2] * 1.6]);
    FX.bubbles(p[0], p[1], p[2], 16, 0.2, false);
    this.airFilm = Math.max(this.airFilm, 0.5);
  };
  PP.do_roll = function (dt, s) {
    if (this.mode !== 'swim') return true;
    this.swimCtl(dt, s.pt, 2.8, { accel: 4 });
    return s.t > s.dur;
  };
  // 浅瀬から歩いて上がる
  PP.in_wade = function (s) {
    const lx = clamp(s.x, -1.05, 0.4);
    s.W = [lx, -0.1, T.shoreZ(lx) + 0.2];
  };
  PP.do_wade = function (dt, s, W) {
    if (this.mode === 'land') return true;
    if (this.mode !== 'swim') return false;
    const d = this.swimCtl(dt, s.W, 1.1, { surfaceOK: true, noFloor: true, calm: true });
    this.c3[1] = Math.min(this.c3[1], -0.07);
    if (s.t > 12 && T.h(this.c3[0], this.c3[2]) < -0.4) { // たどり着けない: 飛び出して上がる
      this.plan[0] = { type: 'leap', x: s.x, z: s.z, h: 0.5 };
      return false;
    }
    if (T.h(this.c3[0], this.c3[2]) > -0.27 || d < 0.1 || s.t > 12) {
      this.x = this.c3[0]; this.z = this.c3[2];
      this.yaw = Math.atan2(this.fwd3[0], this.fwd3[2]);
      this.setMode('land', 0.5);
      this.ch.pitch = 1.15; this.tg.pitch = 0;
      FX.ripple(this.x, this.z, 3, 0.07);
      if (Au()) Au().splash(0.15);
      return true;
    }
    return false;
  };
  // 水中から勢いをつけて飛び出し、岸に着地する
  PP.in_leap = function (s) {
    let lx = clamp(s.x, -1.0, 0.35), lz = T.shoreZ(lx) - (s.back || 0.62);
    if (A.Nest) { // 石の巣の上には着地しない
      for (const n of A.Nest.nests) if (Math.hypot(lx - n.x, lz - n.z) < 0.47) { lx = n.x - 0.5; lz = T.shoreZ(lx) - (s.back || 0.62); }
    }
    let ex = lx + clamp((this.c3[0] - lx) * 0.3, -0.4, 0.4), ez = T.shoreZ(lx) + 0.45;
    while (T.h(ex, ez) > -0.36 && ez < -0.3) ez += 0.05;
    const gy = T.h(lx, lz), endY = gy + 0.254 * this.size;
    const H = (s.h || 0.55) + endY;
    const vy = Math.sqrt(2 * G * H), t1 = vy / G, t2 = Math.sqrt((2 * (H - endY)) / G);
    s.tf = t1 + t2;
    const dx = lx - ex, dz = lz - ez;
    s.L = [lx, gy, lz]; s.E = [ex, 0, ez];
    s.v0 = [dx / s.tf, vy, dz / s.tf];
    s.sp0 = Math.hypot(s.v0[0], vy, s.v0[2]);
    s.hd = Math.atan2(dx, dz);
    const run = 1.0;
    s.S = [ex - (s.v0[0] / s.sp0) * run, -(vy / s.sp0) * run, ez - (s.v0[2] / s.sp0) * run];
    if (s.S[2] > -0.22) s.S[2] = -0.22;
    const fl = T.h(s.S[0], s.S[2]);
    if (s.S[1] < fl + 0.16) s.S[1] = fl + 0.16;
    s.ph = 0;
  };
  PP.do_leap = function (dt, s, W) {
    if (this.mode === 'land' || this.mode === 'prone') return true;
    const p = this.c3, v = this.vel;
    if (W) { // 陸にいる仲間は、とび上がってくるペンギンの着地場所をあける
      for (const q of W.penguins) {
        if (q === this || q.mode !== 'land') continue;
        const qx = q.x - s.L[0], qz = q.z - s.L[2], qd = Math.hypot(qx, qz);
        if (qd < 0.48) {
          const k = Math.min(0.48 - qd, dt * (s.ph === 0 ? 0.7 : 1.3));
          const ux = qd > 1e-4 ? qx / qd : 0.8, uz = qd > 1e-4 ? qz / qd : -0.6;
          const nx2 = q.x + ux * k, nz2 = q.z + uz * k;
          if (T.dLand(nx2, nz2) > 0.16) { q.x = nx2; q.z = nz2; }
        }
      }
    }
    if (s.ph === 0) {
      const d = this.swimCtl(dt, s.S, 2.6, { noFloor: true });
      if (d < 0.28 || s.t > 6) { s.ph = 1; s.t1 = 0; }
    } else if (s.ph === 1) {
      s.t1 += dt;
      const aim = [s.E[0] + (s.v0[0] / s.sp0) * 0.4, 0.4 * (s.v0[1] / s.sp0), s.E[2] + (s.v0[2] / s.sp0) * 0.4];
      this.swimCtl(dt, aim, s.sp0 * 1.05, { surfaceOK: true, noFloor: true, noRoute: true, turn: 9, accel: 9 });
      this.airFilm = 1;
      if (p[1] >= -0.04 || s.t1 > 1.2) {
        p[0] = s.E[0]; p[1] = 0; p[2] = s.E[2];
        v[0] = s.v0[0]; v[1] = s.v0[1]; v[2] = s.v0[2];
        this.heading = s.hd;
        this.setMode('air', 0.1);
        this.setT({ fa: [0.5, 0.5], fc: [0.5, 0.5], tailAng: -2.9, neckExt: 1.1 });
        s.ph = 2; s.ta = 0;
        FX.splash(p[0], p[2], 1.0, v[0] * 0.3, v[2] * 0.3);
        if (Au()) Au().splash(0.8);
      }
    } else {
      s.ta += dt;
      p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
      v[1] -= G * dt;
      const u = clamp(s.ta / s.tf, 0, 1), sp = Math.hypot(v[0], v[1], v[2]) || 1;
      const k = ease(smooth(0.2, 0.92, u));
      let fx = lerp(v[0] / sp, 0, k), fy = lerp(v[1] / sp, 1, k), fz = lerp(v[2] / sp, 0, k);
      const l = Math.hypot(fx, fy, fz) || 1;
      this.fwd3[0] = fx / l; this.fwd3[1] = fy / l; this.fwd3[2] = fz / l;
      this.setT({ fa: [lerp(0.5, 1.0, k), lerp(0.5, 1.0, k)], fc: [0.3, 0.3], tailAng: lerp(-2.9, -2.3, k) });
      if (u < 0.5 && rnd() < dt * 70) FX.drops(p[0], p[1] - 0.1, p[2], 1, 0.35);
      this.lookPt = [s.L[0], s.L[1] + 0.3, s.L[2] - 0.5];
      if (s.ta >= s.tf) {
        this.x = s.L[0]; this.z = s.L[2]; this.yaw = s.hd;
        this.setMode('land', 0.12);
        this.hopV = -1.1; this.ch.pitch = 0.3; this.tg.pitch = 0;
        this.jig.vt = -0.25;
        FX.snow(this.x, s.L[1], this.z, Math.sin(s.hd), Math.cos(s.hd), 12, 0.9);
        FX.drops(this.x, s.L[1] + 0.3, this.z, 14, 0.8);
        Trail.foot(this.feet[0].pos[0], this.feet[0].pos[2], this.yaw, this.size); Trail.foot(this.feet[1].pos[0], this.feet[1].pos[2], this.yaw, this.size);
        if (Au()) Au().thud(1);
        const wp = T.clampLand([this.x + Math.sin(s.hd) * 0.22, this.z + Math.cos(s.hd) * 0.22]);
        this.plan.splice(1, 0, { type: 'act', name: 'land', dur: 0.7, wx: wp[0], wz: wp[1] });
        return true;
      }
    }
    return false;
  };

  // ---------- 毎フレーム
  PP.update = function (dt, W) {
    this.time += dt;
    if (this.mode === 'land' && T.h(this.x, this.z) < -0.34) { // 念のため: 深みに立っていたら泳ぎに切りかえる
      this.c3[0] = this.x; this.c3[1] = -0.12; this.c3[2] = this.z;
      this.fwd3[0] = Math.sin(this.yaw); this.fwd3[1] = 0; this.fwd3[2] = Math.cos(this.yaw);
      this.vel[0] = this.vel[1] = this.vel[2] = 0;
      this.setMode('swim', 0.4); this.wet = 1;
    }
    const a = this.add;
    a.pitch = a.roll = a.yaw = a.neckExt = a.beak = a.tailWag = a.headTilt = a.breath = a.hop = 0;
    for (let m = 0; m < 2; m++) a.fa[m] = a.fb[m] = a.fc[m] = a.fd[m] = a.ff[m] = 0;
    this.lookPt = null;
    this.think(dt, W);

    // ばね
    const ch = this.ch, tg = this.tg;
    for (const k of CH) ch[k] = damp(ch[k], tg[k], RATE[k], dt);
    for (let m = 0; m < 2; m++) {
      ch.fa[m] = damp(ch.fa[m], tg.fa[m], 10, dt); ch.fb[m] = damp(ch.fb[m], tg.fb[m], 10, dt);
      ch.fc[m] = damp(ch.fc[m], tg.fc[m], 10, dt); ch.fd[m] = damp(ch.fd[m], tg.fd[m], 10, dt); ch.ff[m] = damp(ch.ff[m], tg.ff[m], 10, dt);
    }
    this.walkAmt = damp(this.walkAmt, this.gaitOn && this.mode === 'land' ? 1 : 0, 7, dt);
    if (this.mode === 'land' && this.gaitOn) {
      const g0 = this.gait;
      this.gait = (this.gait + dt * (this.stepHz || 2.4)) % 2;
      const i0 = Math.floor(g0), i1 = Math.floor(this.gait);
      if (i0 !== i1 || this.gait < g0) this.startStep(i1 === 0 ? 0 : 1);
    }
    this.hopV += (-260 * this.hopY - 22 * this.hopV) * dt; this.hopY += this.hopV * dt;

    // ---- 体の根元の位置と向き
    const P = this.P, sc = this.size, root = tv;
    const sway = Math.sin(Math.PI * this.gait) * this.walkAmt;
    let gy = -9;
    if (this.mode === 'land') {
      gy = this.gh(this.x, this.z);
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const lat = -sway * 0.017 * sc;
      root[0] = this.x + cy * lat; root[2] = this.z - sy * lat;
      root[1] = gy + 0.034 * sc + 0.007 * Math.abs(sway) + this.hopY + a.hop;
      // 前かがみのときは腰を引いて、重心を足の上に保つ
      const lean = Math.sin(clamp(ch.pitch + a.pitch, 0, 1.5)) * 0.115 * sc;
      root[0] -= sy * lean; root[2] -= cy * lean; root[1] += lean * 0.22;
      Q.ypr(tq, this.yaw + a.yaw - 0.09 * Math.cos(Math.PI * this.gait) * this.walkAmt, ch.pitch + a.pitch, ch.roll + a.roll + sway * 0.165);
      Q.slerp(this.q, this.q, tq, 1 - Math.exp(-22 * dt));
    } else if (this.mode === 'prone') {
      gy = this.gh(this.x, this.z);
      T.normal(this.x, this.z, tn);
      T.grad(this.x, this.z, tg2);
      if (this.inNest) { tn[0] = 0; tn[1] = 1; tn[2] = 0; tg2[0] = 0; tg2[1] = 0; }   // 石の巣の上では、体を水平にしてすわる
      const hx = Math.sin(this.heading), hz = Math.cos(this.heading);
      let ty = tg2[0] * hx + tg2[1] * hz;
      const tl = Math.hypot(hx, ty, hz);
      const fx = hx / tl, fy = ty / tl, fz = hz / tl;
      const lift = 0.108 * sc + this.hopY;
      const bob = 0.004 * Math.sin(this.time * 31) * clamp(this.speed, 0, 1.5);
      root[0] = this.x + tn[0] * lift - fx * 0.21 * sc; root[1] = Math.max(gy, -0.02) + tn[1] * (lift + bob) - fy * 0.21 * sc; root[2] = this.z + tn[2] * lift - fz * 0.21 * sc;
      Q.fromYZ(tq, fx, fy, fz, -tn[0], -tn[1], -tn[2]);
      Q.slerp(this.q, this.q, tq, 1 - Math.exp(-12 * dt));
    } else {
      const f = this.fwd3;
      let sx, sz;
      if (this.mode === 'air') { sx = Math.cos(this.heading); sz = -Math.sin(this.heading); }
      else {
        sx = f[2]; sz = -f[0];
        const sl = Math.hypot(sx, sz);
        if (sl < 0.05) { sx = Math.cos(this.heading); sz = -Math.sin(this.heading); } else { sx /= sl; sz /= sl; }
      }
      // 背の向き = f × side、そこからバンクさせる
      let dx = f[1] * sz, dy = f[2] * sx - f[0] * sz, dz = -f[1] * sx;
      if (this.bankSpin > 0) this.bankSpin = Math.max(0, this.bankSpin - dt * TAU / 0.75);
      const b = this.bank + (this.bankSpin > 0 ? TAU - this.bankSpin : 0);
      const cb = Math.cos(b), sb = Math.sin(b);
      const ux = dx * cb + sx * sb, uy = dy * cb, uz = dz * cb + sz * sb;
      Q.fromYZ(tq, f[0], f[1], f[2], -ux, -uy, -uz);
      if (a.pitch) { Q.axis(tq2, 1, 0, 0, a.pitch); Q.mul(tq, tq, tq2); }
      Q.slerp(this.q, this.q, tq, 1 - Math.exp(-(this.mode === 'air' ? 30 : 14) * dt));
      root[0] = this.c3[0] - f[0] * 0.22 * sc; root[1] = this.c3[1] - f[1] * 0.22 * sc; root[2] = this.c3[2] - f[2] * 0.22 * sc;
      if (this.c3[1] > -0.25 && this.mode === 'swim') root[1] += 0.008 * Math.sin(this.time * 2.3 + this.id);
    }
    // モード切替のなじませ
    const bl = this.blend;
    if (bl.pending) { bl.pending = false; bl.off[0] -= root[0]; bl.off[1] -= root[1]; bl.off[2] -= root[2]; }
    if (bl.t < bl.dur) {
      bl.t += dt;
      const e = 1 - ease(clamp(bl.t / bl.dur, 0, 1));
      P.root[0] = root[0] + bl.off[0] * e; P.root[1] = root[1] + bl.off[1] * e; P.root[2] = root[2] + bl.off[2] * e;
      Q.slerp(P.qRoot, this.q, bl.q, e);
    } else {
      P.root[0] = root[0]; P.root[1] = root[1]; P.root[2] = root[2];
      Q.copy(P.qRoot, this.q);
    }
    this.groundY = gy;

    // ---- 胸
    Q.axis(tq, 1, 0, 0, ch.curl);
    Q.mul(P.qChest, P.qRoot, tq);

    // ---- 頭（視線）
    this.aimHead(dt);

    // ---- 足
    this.updateFeet(dt, W);

    // ---- そのほか
    this.breathT += dt * (1.9 + this.pant * 3.5 + (this.mode === 'swim' ? -0.9 : 0));
    this.pant = Math.max(0, this.pant - dt * 0.12);
    P.breath = Math.sin(this.breathT) * (1 + this.pant) + a.breath;
    P.puff = ch.puff; P.squash = ch.squash;
    P.molt = this.moltAmt || 0; P.shed = this.moltShed || 0;
    P.neckExt = ch.neckExt + a.neckExt;
    P.beakOpen = Math.max(0, ch.beak + a.beak);
    if (this.carry) P.beakOpen = Math.max(P.beakOpen, 0.5);          // 石をくわえている
    P.tailAng = ch.tailAng;
    P.tailWag = a.tailWag + (this.mode === 'land' ? 0.3 * Math.sin(Math.PI * this.gait + 0.7) * this.walkAmt : 0) + 0.06 * Math.sin(this.time * 1.3);
    for (let m = 0; m < 2; m++) {
      const fl = P.flip[m];
      fl.a = ch.fa[m] + a.fa[m] + 0.02 * Math.sin(this.time * 1.7 + m * 2);
      fl.b = ch.fb[m] + a.fb[m]; fl.c = ch.fc[m] + a.fc[m]; fl.d = ch.fd[m] + a.fd[m]; fl.flex = ch.ff[m] + a.ff[m];
    }
    // のどのふくらみが下りていく
    if (this.bulge >= 0) {
      this.bulge += dt / 0.75;
      if (this.bulge >= 1) { this.bulge = -1; P.bulgeAmp = 0; }
      else { P.bulgeL = lerp(58, 30, this.bulge); P.bulgeAmp = Math.sin(Math.PI * Math.min(1, this.bulge * 1.15)); }
    }
    // おなかのゆれ（歩行のゆれに少し遅れてついてくる）
    const j = this.jig, sv = (sway - j.ps) / Math.max(dt, 1e-3), acc = (sv - j.pv) / Math.max(dt, 1e-3);
    j.ps = sway; j.pv = sv;
    j.vs += (-clamp(acc, -400, 400) * 0.00011 - 320 * j.s - 16 * j.vs) * dt; j.s += j.vs * dt;
    j.vt += (-420 * j.t - 20 * j.vt + this.hopV * -6) * dt; j.t += j.vt * dt;
    P.jigS = clamp(j.s, -0.012, 0.012); P.jigT = clamp(j.t, -0.012, 0.012);
    // まばたき
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinkPh = 0; this.blinkT = rnd() < 0.2 ? 0.28 : rr(1.6, 5); }
    if (this.blinkPh >= 0) { this.blinkPh += dt / 0.16; if (this.blinkPh >= 1) this.blinkPh = -1; }
    const bk = this.blinkPh >= 0 ? Math.sin(Math.PI * this.blinkPh) : 0;
    this.blinkOut = Math.max(bk, ch.lid, this.blink);
    this.blink = 0;
    // 濡れ・乾き
    const hy = P.out.head[1];
    if (this.mode === 'swim') this.wet = 1;
    else this.wet = Math.max(0, this.wet - dt * 0.03);
    void hy;

    PS.build(P, this.buf.data);
    // 接地の影
    const bw = this.mode === 'land' ? 0.17 * sc : this.mode === 'prone' ? 0.24 * sc : 0;
    this.blob[0] = P.out.belly[0]; this.blob[1] = P.out.belly[2]; this.blob[2] = gy; this.blob[3] = bw;
  };

  const ld = [0, 0, 0], cS = [0, 0, 0], cT = [0, 0, 0], cF = [0, 0, 0];
  PP.aimHead = function (dt) {
    const P = this.P, hp = P.out.head, sc = this.size;
    Q.rot(cS, P.qChest, 1, 0, 0); Q.rot(cT, P.qChest, 0, 1, 0); Q.rot(cF, P.qChest, 0, 0, 1);
    let dx, dy, dz;
    const land = this.mode === 'land';
    if (this.lookPt) {
      const pt = this.lookPt;
      dx = pt[0] - hp[0]; dy = pt[1] - hp[1]; dz = pt[2] - hp[2];
      const l = Math.hypot(dx, dy, dz);
      if (l < 0.03) { dx = cF[0]; dy = cF[1]; dz = cF[2]; } else { dx /= l; dy /= l; dz /= l; }
    } else if (land) {
      const c = Math.cos(this.headUp), s = Math.sin(this.headUp);
      dx = Math.sin(this.yaw) * c; dy = s; dz = Math.cos(this.yaw) * c;
    } else {
      const a0 = this.mode === 'prone' ? 0.62 : this.mode === 'air' ? 1.0 : 0.06, c = Math.cos(a0), s = Math.sin(a0);
      dx = cT[0] * c - cF[0] * s; dy = cT[1] * c - cF[1] * s; dz = cT[2] * c - cF[2] * s;
    }
    // 胸に対する可動域
    let lx = dx * cS[0] + dy * cS[1] + dz * cS[2], ly = dx * cT[0] + dy * cT[1] + dz * cT[2], lz = dx * cF[0] + dy * cF[1] + dz * cF[2];
    if (land || this.mode === 'air') {
      let yw = Math.atan2(lx, lz), el = Math.asin(clamp(ly, -1, 1));
      yw = clamp(yw, -2.25, 2.25); el = clamp(el, -1.3, 1.25);
      const ce = Math.cos(el);
      lx = Math.sin(yw) * ce; ly = Math.sin(el); lz = Math.cos(yw) * ce;
    } else {
      // 体の軸(T)から背側へ少し起こした向きを基準に、円すいの中へ
      const a0 = this.mode === 'prone' ? 0.62 : 0.06, rx = 0, ry = Math.cos(a0), rz = -Math.sin(a0);
      const d = clamp(lx * rx + ly * ry + lz * rz, -1, 1), ang = Math.acos(d), mx = this.mode === 'prone' ? 1.0 : 1.15;
      if (ang > mx) {
        const t = mx / ang, sn = Math.sin(ang) || 1, ka = Math.sin((1 - t) * ang) / sn, kb = Math.sin(t * ang) / sn;
        lx = rx * ka + lx * kb; ly = ry * ka + ly * kb; lz = rz * ka + lz * kb;
      }
    }
    dx = cS[0] * lx + cT[0] * ly + cF[0] * lz; dy = cS[1] * lx + cT[1] * ly + cF[1] * lz; dz = cS[2] * lx + cT[2] * ly + cF[2] * lz;
    // サッカード: すばやく向いて、ぴたりと止まる
    const k = 1 - Math.exp(-this.lookRate * dt);
    ld[0] = this.lookDir[0] + (dx - this.lookDir[0]) * k; ld[1] = this.lookDir[1] + (dy - this.lookDir[1]) * k; ld[2] = this.lookDir[2] + (dz - this.lookDir[2]) * k;
    let l = Math.hypot(ld[0], ld[1], ld[2]);
    if (l < 1e-3) { ld[0] = dx; ld[1] = dy; ld[2] = dz; l = 1; }
    this.lookDir[0] = ld[0] / l; this.lookDir[1] = ld[1] / l; this.lookDir[2] = ld[2] / l;
    const d = this.lookDir;
    // 頭の「上」: 陸では真上、水中では体の背
    let ux, uy, uz;
    if (this.mode === 'swim') { ux = -cF[0] * 0.8; uy = -cF[1] * 0.8 + 0.2; uz = -cF[2] * 0.8; }
    else if (this.mode === 'air') { ux = -cF[0]; uy = -cF[1] + 0.3; uz = -cF[2]; }
    else { ux = 0; uy = 1; uz = 0; }
    const dd = ux * d[0] + uy * d[1] + uz * d[2];
    ux -= d[0] * dd; uy -= d[1] * dd; uz -= d[2] * dd;
    if (Math.hypot(ux, uy, uz) < 0.05) { ux = -cF[0]; uy = -cF[1]; uz = -cF[2]; }
    Q.fromYZ(P.qHead, d[0], d[1], d[2], -ux, -uy, -uz);
    const tilt = this.ch.headTilt + this.add.headTilt;
    if (tilt) { Q.axis(tq2, 0, 1, 0, tilt); Q.mul(P.qHead, P.qHead, tq2); }
    void sc;
  };

  PP.startStep = function (m) {
    const f = this.feet[m];
    if (f.swing >= 0) return;
    f.swing = 0; f.from[0] = f.pos[0]; f.from[1] = f.pos[1]; f.from[2] = f.pos[2];
  };
  const fh = [0, 0, 0], fS = [0, 0, 0], fT = [0, 0, 0], fF = [0, 0, 0], fq = [0, 0, 0, 1];
  PP.updateFeet = function (dt, W) {
    const P = this.P, sc = this.size;
    this.footW = damp(this.footW, this.mode === 'land' ? 0 : 1, 10, dt);
    const land = this.mode === 'land';
    Q.rot(fS, P.qRoot, 1, 0, 0); Q.rot(fT, P.qRoot, 0, 1, 0); Q.rot(fF, P.qRoot, 0, 0, 1);
    for (let m = 0; m < 2; m++) {
      const f = this.feet[m], out = P.foot[m], sg = m === 0 ? 1 : -1;
      if (land) {
        this.footHome(m, fh);
        const lead = this.speed * 0.24;
        fh[0] += Math.sin(this.yaw) * lead; fh[2] += Math.cos(this.yaw) * lead; fh[1] = this.gh(fh[0], fh[2]);
        if (f.swing < 0 && !this.gaitOn) {
          const o = this.feet[1 - m];
          const far = Math.hypot(f.pos[0] - fh[0], f.pos[2] - fh[2]) > 0.03 || Math.abs(angDiff(f.yaw, this.yaw)) > 0.4;
          if (far && o.swing < 0) this.startStep(m);
        }
        if (f.swing >= 0) {
          f.swing += dt / (0.24 / clamp((this.stepHz || 2.4) / 2.4, 0.8, 1.5));
          const u = clamp(f.swing, 0, 1), e = ease(u);
          f.pos[0] = lerp(f.from[0], fh[0], e); f.pos[2] = lerp(f.from[2], fh[2], e);
          f.lift = Math.sin(Math.PI * u) * 0.03 * sc;
          f.pos[1] = this.gh(f.pos[0], f.pos[2]) + f.lift;
          f.yaw += angDiff(f.yaw, this.yaw - sg * 0.1) * Math.min(1, dt * 14);
          if (f.swing >= 1) {
            f.swing = -1; f.lift = 0; f.pos[1] = this.gh(f.pos[0], f.pos[2]);
            if (f.pos[1] > 0.004) Trail.foot(f.pos[0], f.pos[2], f.yaw, sc);
            else FX.ripple(f.pos[0], f.pos[2], 1.2, 0.04);
            if (Au() && this.walkAmt > 0.3) Au().step(f.pos[1] > 0.004 ? 1 : 0, f.pos[2]);
          }
        } else f.pos[1] = this.gh(f.pos[0], f.pos[2]);
      }
      // 雪面に置いた足
      T.normal(f.pos[0], f.pos[2], tn);
      const toe = f.lift > 0 ? -0.5 * Math.sin(Math.PI * clamp(f.swing, 0, 1)) : 0;
      Q.fromYZ(fq, tn[0], tn[1], tn[2], Math.sin(f.yaw), toe, Math.cos(f.yaw));
      if (this.footW < 0.002) {
        out.pos[0] = f.pos[0]; out.pos[1] = f.pos[1]; out.pos[2] = f.pos[2];
        Q.copy(out.q, fq);
      } else {
        // 体についた足（腹ばい・水中）: 後ろへ流す。腹ばいでは交互にける
        const prone = this.mode === 'prone';
        const kick = prone ? Math.max(0, Math.sin(this.strokePh + m * Math.PI)) * this.kick : 0;
        const pad = this.mode === 'swim' && this.speed < 0.6 ? Math.sin(this.time * 5 + m * Math.PI) * 0.5 : 0;
        const bs = (prone ? 0.055 : 0.04) * sc * sg, bt = -(0.055 + 0.03 * kick) * sc, bf = (prone ? 0.05 : 0.012) * sc;
        const ax = P.root[0] + fS[0] * bs + fT[0] * bt + fF[0] * bf, ay = P.root[1] + fS[1] * bs + fT[1] * bt + fF[1] * bf, az = P.root[2] + fS[2] * bs + fT[2] * bt + fF[2] * bf;
        // 足の上面=背側(-F)、つま先=後ろ(-T)。けるとつま先が下がる
        const tw = 0.45 * kick + 0.35 * pad + (prone ? 0.25 : -0.1);
        Q.fromYZ(tq, -fF[0] + fT[0] * tw, -fF[1] + fT[1] * tw, -fF[2] + fT[2] * tw, -fT[0] - fS[0] * sg * 0.25, -fT[1] - fS[1] * sg * 0.25, -fT[2] - fS[2] * sg * 0.25);
        const w = this.footW;
        out.pos[0] = lerp(f.pos[0], ax, w); out.pos[1] = lerp(f.pos[1], ay, w); out.pos[2] = lerp(f.pos[2], az, w);
        Q.slerp(out.q, fq, tq, w);
      }
    }
  };

  // くわえた魚の位置と向き（main から呼ぶ）: out = mat4
  PP.fishMatrix = function (f, m) {
    const o = this.P.out, s = this.P.scale;
    const hT = o.headT, hS = o.headS, hF = o.headF;
    const k = f.k || 0, turn = f.turn === undefined ? 1 : f.turn;
    // 魚の長軸(+x=尾)を、横向き(S) → くちばしの向き(T)へ
    let ax = lerp(hS[0], hT[0], turn), ay = lerp(hS[1], hT[1], turn), az = lerp(hS[2], hT[2], turn);
    let l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
    // 上方向 = -F を直交化
    let ux = -hF[0], uy = -hF[1], uz = -hF[2];
    const d = ux * ax + uy * ay + uz * az; ux -= ax * d; uy -= ay * d; uz -= az * d;
    l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
    const zx = ay * uz - az * uy, zy = az * ux - ax * uz, zz = ax * uy - ay * ux;
    const sx = lerp(1, 0.35, smooth(0.3, 1, k));
    // くちばしの中ほど → のどの奥へ
    const mo = o.mouth, hd = o.head;
    const off = lerp(0.045, 0.0, turn) * 0;
    const px = lerp(mo[0], hd[0], k) + ax * (0.03 * turn * (1 - k)) + off, py = lerp(mo[1], hd[1], k) + ay * (0.03 * turn * (1 - k)), pz = lerp(mo[2], hd[2], k) + az * (0.03 * turn * (1 - k));
    m[0] = ax * sx; m[1] = ay * sx; m[2] = az * sx; m[3] = 0;
    m[4] = ux; m[5] = uy; m[6] = uz; m[7] = 0;
    m[8] = zx; m[9] = zy; m[10] = zz; m[11] = 0;
    m[12] = px; m[13] = py; m[14] = pz; m[15] = 1;
    void s;
    return m;
  };

  A.Penguin = Penguin;
  A.VIEW = VIEW;
})();
