'use strict';
// a04 eco: 小石の巣作り（ジェンツーペンギンの実際の行動）。
//  ・小石を1個ずつ くちばしでくわえて運び、輪に積んで巣にする
//  ・ときどき、となりの巣から1個こっそり持っていく（持ち主に見つかると、鳴いて追いはらわれる）
//  ・できあがった巣には、腹ばいですわる
// brain.js の Penguin に「拾う・置く・おこる・見まわる・巣にすわる」のステップを足し、
// だれがいつ運ぶかを決める。石そのもの（数・席・形）は nest.js。
(function () {
  const A = window.A04;
  const { clamp, damp, angDiff } = A;
  const T = A.Terrain, N = A.Nest, TAU = A.TAU, VIEW = A.VIEW;
  const PP = A.Penguin.prototype;
  const rnd = Math.random, rr = (a, b) => a + (b - a) * rnd();
  const Au = () => A.Audio;
  const sp = [0, 0, 0], wp = [0, 0], tgt = [0, 0, 0];

  const Eco = (A.Eco = { active: null, firstDone: false, sneak: null, ready: false, placed: 0, stolen: 0, lastStealT: -99, t: 0 });

  // ---------- 小道具
  function calm(p) { p.poseStand(); p.tg.puff = 0; p.tg.lid = 0; p.tg.headTilt = 0; p.tg.beak = 0; p.lookRate = 13; }
  // 巣を回りこむ途中の行き先。手前（水ぎわ・ガラス側）は通らず、奥から回る
  function route(p, n, tx, tz, out) {
    out[0] = tx; out[1] = tz;
    const cx = p.x - n.x, cz = p.z - n.z, cr = Math.hypot(cx, cz);
    if (cr > 1.5) return out;
    const ca = Math.atan2(cx, cz), ta = Math.atan2(tx - n.x, tz - n.z), d = angDiff(ca, ta);
    if (Math.abs(d) < 0.75) return out;
    let sg = d > 0 ? 1 : -1;
    if ((ca > 0) !== (ta > 0) && Math.abs(ca) + Math.abs(ta) < Math.PI) sg = -sg;
    const na = ca + sg * 0.7;
    let R = clamp(cr, 0.5, 0.62);
    out[0] = n.x + Math.sin(na) * R; out[1] = n.z + Math.cos(na) * R;
    const b = Eco.bucket;     // バケツに押し返されないよう、そのときは巣の近くを通る
    if (b && Math.hypot(out[0] - b.x, out[1] - b.z) < 0.4) { R = 0.44; out[0] = n.x + Math.sin(na) * R; out[1] = n.z + Math.cos(na) * R; }
    return out;
  }
  // 1.6秒ほとんど進んでいなければ true（だれかにふさがれている）
  function stuck(p, s, dt) {
    if (s.kx === undefined) { s.kx = p.x; s.kz = p.z; s.kt = 0; }
    s.kt += dt;
    if (s.kt < 1.6) return false;
    const m = Math.hypot(p.x - s.kx, p.z - s.kz);
    s.kt = 0; s.kx = p.x; s.kz = p.z;
    return m < 0.05;
  }
  // 足もとの物へ、体を深くたおして首をのばし、くちばしの先を pt の高さまで下ろす。
  // たおす角度は体の大きさと高さの差から決め、くちばしの先の実際の高さで少しずつ合わせる
  const REACH = 0.31;       // くちばしが届く水平距離（体の大きさ1あたり）
  function bend(p, pt, s, dt) {
    const a = p.add, o = p.P.out;
    const want = 0.87 + (0.151 - (pt[1] - p.groundY) * (0.93 / p.size)) / 0.36;
    if (Math.abs(p.ch.pitch - p.tg.pitch) < 0.06) s.fb = clamp((s.fb || 0) + (o.beakTip[1] - pt[1]) * 6 * dt, -0.3, 0.3);
    p.lookPt = pt;
    p.tg.pitch = clamp(want + (s.fb || 0), 0.3, 1.45);
    p.tg.neckExt = 1.42;
    a.fa[0] += 0.4; a.fa[1] += 0.4; a.fc[0] += 0.3; a.fc[1] += 0.3;
  }
  function turnTo(p, x, z, dt, rate) {
    const dy = angDiff(p.yaw, Math.atan2(x - p.x, z - p.z));
    p.yaw += clamp(dy, -rate * dt, rate * dt);
    p.gaitOn = Math.abs(dy) > 0.1; p.stepHz = 2.8;
    return Math.abs(dy);
  }

  // ---------- ステップ: 小石を1個くわえる（浜の石 s.peb / となりの巣 s.from）
  PP.in_pick = function (s) { calm(this); s.ph = 0; s.u = 0; };
  PP.do_pick = function (dt, s, W) {
    if (this.mode !== 'land' || this.carry) return true;
    const a = this.add, o = this.P.out, n = s.from;
    let peb = s.peb;
    if (s.ph < 4) {
      if (n) { // となりの巣の、いちばん上の石
        if (!s.slot || s.slot.peb !== peb || !N.removable(s.slot)) {
          s.slot = N.stealSlot(n, Math.atan2(this.x - n.x, this.z - n.z), 1.1);
          if (!s.slot) return true;
          if (peb && peb.claim === this) peb.claim = null;
          peb = s.peb = s.slot.peb; peb.claim = this;
          N.reach(n, s.slot, this.size, sp, 1.1); s.sx = sp[0]; s.sz = sp[1];
          if (s.ph > 0) { s.ph = 0; this.tg.pitch = 0; this.tg.neckExt = 1; }
        }
      } else {
        if (!peb || peb.state !== 'loose' || (peb.claim && peb.claim !== this)) {
          peb = s.peb = N.loose(this.x, this.z, this);
          if (!peb) return true;
          if (s.ph > 0) { s.ph = 0; this.tg.pitch = 0; this.tg.neckExt = 1; }
        }
        peb.claim = this;
        if (s.ph === 0) { // 来た方から石に近づく。そこに だれか立っていたら（換羽中）、まわりこむ
          const stop = REACH * this.size, a0 = Math.atan2(this.x - peb.pos[0], this.z - peb.pos[2]);
          for (let i = 0; i < 9; i++) {
            const aa = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.42;
            s.sx = peb.pos[0] + Math.sin(aa) * stop; s.sz = peb.pos[2] + Math.cos(aa) * stop;
            if (!N.blocked(s.sx, s.sz, this, 0.06) && T.dLand(s.sx, s.sz) > 0.07) break;
          }
        }
      }
    }
    const tp = peb.pos;
    if (s.ph === 0) { // 歩いていく
      const sneak = n && s.sneak && Math.hypot(this.x - n.x, this.z - n.z) < 0.82;
      let tx = s.sx, tz = s.sz;
      if (n) { route(this, n, tx, tz, wp); tx = wp[0]; tz = wp[1]; }
      this.walkCtl(dt, tx, tz, sneak ? 0.24 : s.v || 0.5, W, false);
      if (sneak) { // ぬき足さし足。首をすくめて、ときどき持ち主の方をうかがう
        const ow = n.owner;
        this.tg.neckExt = 0.9; a.pitch += 0.1; this.stepHz = 2.0; this.lookRate = 9;
        this.lookPt = ow && (s.t * 0.9) % 1 < 0.35 ? ow.P.out.head : tp;
      } else { tgt[0] = tp[0]; tgt[1] = tp[1] + 0.14; tgt[2] = tp[2]; this.lookPt = tgt; }
      const dd = Math.hypot(s.sx - this.x, s.sz - this.z);
      if (dd < 0.05 || (stuck(this, s, dt) && dd < 0.3)) { s.ph = 1; this.speed = 0; }
      else if (s.t > 18) { peb.claim = null; return true; }
      return false;
    }
    if (s.ph === 1) { // 石の方を向く
      this.lookPt = tp;
      if (turnTo(this, tp[0], tp[2], dt, 3.2) < 0.1) { s.ph = n && s.sneak ? 2 : 3; s.u = 0; this.gaitOn = false; }
      return false;
    }
    if (s.ph === 2) { // 左右をきょろきょろ（だれも見ていないかな）
      s.u += dt; this.gaitOn = false;
      const hp = o.head, ya = this.yaw + (s.u < 0.4 ? -1.5 : 1.5);
      tgt[0] = hp[0] + Math.sin(ya); tgt[1] = hp[1] + 0.05; tgt[2] = hp[2] + Math.cos(ya);
      this.lookPt = tgt; this.lookRate = 11; this.tg.neckExt = 1.12;
      if (s.u > 0.8) {
        this.lookRate = 13;
        const ow = n.owner;
        if (!s.bold && Eco.guarding(ow, n) && rnd() < 0.5) { // 持ち主がそばで見ていた: 鳴かれて、何も取らずに引き下がる
          Eco.scold(ow, this, n, 0.05);
          peb.claim = null;
          this.plan = [s, { type: 'flinch', from: n }];
          return true;
        }
        s.ph = 3; s.u = 0;
      }
      return false;
    }
    if (s.ph === 3) { // かがんで、くわえる
      s.u += dt; this.gaitOn = false;
      tgt[0] = tp[0]; tgt[1] = tp[1] + 0.012; tgt[2] = tp[2];
      bend(this, tgt, s, dt);
      this.tg.beak = s.u > 0.1 ? 0.5 : 0;
      const bt = o.beakTip, md = Math.hypot(bt[0] - tp[0], bt[1] - tgt[1], bt[2] - tp[2]);
      if ((s.u > 0.3 && md < 0.04) || s.u > 0.95) {
        N.grab(peb, this);
        s.ph = 4; s.u = 0;
        if (Au()) Au().pebble(0, this.z);
        if (n) Eco.onSteal(this, n, W);
      }
      return false;
    }
    // 体を起こす
    s.u += dt; this.gaitOn = false;
    this.tg.pitch = 0; this.tg.beak = 0; this.tg.neckExt = 1.12;
    const hp = o.neckBase;
    tgt[0] = hp[0] + Math.sin(this.yaw); tgt[1] = hp[1] + 0.32; tgt[2] = hp[2] + Math.cos(this.yaw);
    this.lookPt = tgt;
    if (s.u > (n ? 0.28 : 0.4)) { this.poseStand(); return true; }
    return false;
  };

  // ---------- ステップ: くわえた石を自分の巣へ運んで、輪に置く
  PP.in_place = function (s) { calm(this); s.ph = 0; s.u = 0; };
  PP.do_place = function (dt, s, W) {
    const peb = this.carry, n = s.nest, a = this.add;
    if (this.mode !== 'land') return true;
    if (s.ph >= 3) {
      const sl = s.slot;
      s.u += dt; this.gaitOn = false;
      if (s.ph === 3) { // くちばしで、こつこつと押しこむ
        tgt[0] = sl.x; tgt[1] = sl.y + 0.045; tgt[2] = sl.z;
        bend(this, tgt, s, dt);
        a.pitch += 0.05 * Math.sin(TAU * 3.4 * s.u);
        a.beak += 0.14;
        if (!s.tap && s.u > 0.32) { s.tap = true; if (Au()) Au().pebble(2, this.z); }
        if (s.u > 0.6) { s.ph = 4; s.u = 0; }
        return false;
      }
      // 体を起こして、できばえを見る
      this.tg.pitch = 0; this.tg.beak = 0; this.tg.neckExt = 1.1;
      tgt[0] = n.x; tgt[1] = n.y0 + 0.1; tgt[2] = n.z; this.lookPt = tgt;
      if (s.u > 0.38) {
        this.poseStand();
        if (n.fresh) { n.fresh = false; for (const st of Eco.restPlan(n, true)) this.plan.push(st); }      // できあがり
        else if (n.cheer) { n.cheer = false; this.plan.push({ type: 'act', name: 'happy', dur: 1.3, busy: true }); }    // 段がそろった
        else if (rnd() < 0.3) this.plan.push({ type: 'proud', nest: n, dur: 0.9 });
        return true;
      }
      return false;
    }
    if (!peb) return true;
    if (!s.slot || !N.avail(s.slot)) { // 置く席（下の段から。いま立っている側から）
      s.slot = N.pickSlot(n, Math.atan2(this.x - n.x, this.z - n.z));
      if (!s.slot) { N.drop(peb, this.x + Math.sin(this.yaw) * 0.2, this.z + Math.cos(this.yaw) * 0.2); return true; }
      N.reach(n, s.slot, this.size, sp); s.sx = sp[0]; s.sz = sp[1];
      if (s.ph > 0) { s.ph = 0; this.tg.pitch = 0; this.tg.neckExt = 1; }
    }
    const sl = s.slot;
    if (s.ph === 0) { // よちよち運ぶ。石をくわえて、あごを少し上げて
      route(this, n, s.sx, s.sz, wp);
      this.walkCtl(dt, wp[0], wp[1], s.hurry ? 0.62 : 0.48, W, false);
      if (s.hurry) { a.fa[0] += 0.3; a.fa[1] += 0.3; if (s.t < 1.2) this.tg.neckExt = 0.92; else this.tg.neckExt = 1; }
      tgt[0] = sl.x; tgt[1] = sl.y + 0.34 * this.size; tgt[2] = sl.z; this.lookPt = tgt;
      const dd = Math.hypot(s.sx - this.x, s.sz - this.z);
      if (dd < 0.05 || (stuck(this, s, dt) && dd < 0.3)) { s.ph = 1; this.speed = 0; }
      else if (s.t > 24) { N.drop(peb, this.x, this.z); return true; }
      return false;
    }
    if (s.ph === 1) {
      tgt[0] = sl.x; tgt[1] = sl.y + 0.1; tgt[2] = sl.z; this.lookPt = tgt;
      if (turnTo(this, sl.x, sl.z, dt, 3.2) < 0.1) { s.ph = 2; s.u = 0; this.gaitOn = false; }
      return false;
    }
    // かがんで、そっと置く
    s.u += dt; this.gaitOn = false;
    tgt[0] = sl.x; tgt[1] = sl.y + 0.035; tgt[2] = sl.z;
    bend(this, tgt, s, dt);
    const md = Math.hypot(peb.pos[0] - sl.x, peb.pos[1] - tgt[1], peb.pos[2] - sl.z);
    if ((s.u > 0.3 && md < 0.045) || s.u > 0.95) { N.release(peb, sl); this.workT = 0; s.busy = true; s.ph = 3; s.u = 0; s.fb = 0; }
    return false;
  };

  // ---------- ステップ: 置いたあと、巣をながめて しっぽをふる
  PP.in_proud = function () { calm(this); };
  PP.do_proud = function (dt, s) {
    if (this.mode !== 'land') return true;
    const n = s.nest, a = this.add, t = s.t, u = clamp(t / s.dur, 0, 1), env = Math.sin(Math.PI * u);
    this.gaitOn = false;
    if (u < 0.55) { tgt[0] = n.x; tgt[1] = n.y0 + 0.08; tgt[2] = n.z; this.lookPt = tgt; } else this.lookPt = VIEW;
    this.tg.neckExt = 1.14;
    a.tailWag += 0.6 * Math.sin(TAU * 7 * t) * env;
    const f = 0.22 * env * (1 + 0.5 * Math.sin(TAU * 6 * t));
    a.fa[0] += f; a.fa[1] += f;
    if (t >= s.dur) { this.poseStand(); return true; }
    return false;
  };

  // ---------- ステップ: 石を取られた持ち主が、首をのばして鳴いて追いはらう
  PP.in_scold = function (s) { calm(this); s.n = 0; };
  PP.do_scold = function (dt, s, W) {
    if (this.mode !== 'land') return true;
    const th = s.who, t = s.t, a = this.add;
    this.lookPt = th.P.out.head; this.lookRate = 16;
    if (t < 0.3) { // はっと気づく
      this.tg.neckExt = 1.34;
      turnTo(this, th.x, th.z, dt, 4.5);
      if (!s.n) { s.n = 1; this.hopV = 0.7; if (Au()) Au().huh(this.size); }
      return false;
    }
    const dist = Math.hypot(th.x - this.x, th.z - this.z);
    if (t < 1.5 && dist > 0.9) this.walkCtl(dt, th.x, th.z, 0.4, W, false);     // 2、3歩つめよる
    else { turnTo(this, th.x, th.z, dt, 3.5); this.speed = damp(this.speed, 0, 8, dt); }
    this.tg.pitch = 0.3; this.tg.neckExt = 1.36;
    const g = Math.max(0, Math.sin(TAU * 2.6 * (t - 0.3)));
    a.beak += 0.2 + 0.4 * g; a.breath += 1.2 * g;
    const f = 0.5 + 0.25 * Math.sin(TAU * 6 * t);
    a.fa[0] += f; a.fa[1] += f; a.fc[0] += 0.2; a.fc[1] += 0.2;
    if (s.n === 1 && t > 0.34) { s.n = 2; if (Au()) Au().squawk(this.size); }
    if (s.n === 2 && t > 1.25) { s.n = 3; if (Au()) Au().squawk(this.size); }
    if (t >= s.dur) { calm(this); return true; }
    return false;
  };

  // ---------- ステップ: 鳴かれて、びくっとあとずさる（何も取らない）
  PP.in_flinch = function () { calm(this); this.hopV = 0.9; };
  PP.do_flinch = function (dt, s) {
    if (this.mode !== 'land') return true;
    const n = s.from, ow = n.owner, a = this.add, t = s.t;
    this.gaitOn = false;
    this.lookPt = ow ? ow.P.out.head : null;
    this.tg.neckExt = 0.86;
    const f = 0.5 * clamp(1 - t / 0.5, 0, 1);
    a.fa[0] += f; a.fa[1] += f;
    if (t < 0.7) {
      const ux = this.x - n.x, uz = this.z - n.z, l = Math.hypot(ux, uz) || 1;
      const nx = this.x + (ux / l) * 0.32 * dt, nz = this.z + (uz / l) * 0.32 * dt;
      if (T.dLand(nx, nz) > 0.12 && nz > -4.3) { this.x = nx; this.z = nz; }
      this.gaitOn = true; this.stepHz = 3.4;
    }
    if (t > 1.15) { calm(this); return true; }
    return false;
  };

  // ---------- ステップ: 自分の巣を見まわって、石の向きをくちばしで直す（s.huh: 石がへったのに気づく）
  PP.in_inspect = function (s) { calm(this); s.ph = 0; s.u = 0; };
  PP.do_inspect = function (dt, s, W) {
    if (this.mode !== 'land') return true;
    const n = s.nest, a = this.add;
    if (s.ph === 0) {
      if (s.sx === undefined) {
        const sl = N.stealSlot(n, Math.atan2(this.x - n.x, this.z - n.z));
        if (!sl) return true;
        s.slot = sl; N.reach(n, sl, this.size, sp); s.sx = sp[0]; s.sz = sp[1];
      }
      route(this, n, s.sx, s.sz, wp);
      this.walkCtl(dt, wp[0], wp[1], s.huh ? 0.5 : 0.36, W, false);
      tgt[0] = n.x; tgt[1] = n.y0 + 0.2; tgt[2] = n.z; this.lookPt = tgt;
      const dd = Math.hypot(s.sx - this.x, s.sz - this.z);
      if (dd < 0.06 || (stuck(this, s, dt) && dd < 0.4)) { s.ph = 1; this.speed = 0; }
      else if (s.t > 12) return true;
      return false;
    }
    const sl = s.slot;
    if (s.ph === 1) {
      tgt[0] = n.x; tgt[1] = n.y0 + 0.1; tgt[2] = n.z; this.lookPt = tgt;
      if (turnTo(this, sl.x, sl.z, dt, 3.2) < 0.1) { s.ph = s.huh ? 2 : 3; s.u = 0; this.gaitOn = false; n.seen = n.robbed; }
      return false;
    }
    s.u += dt; this.gaitOn = false;
    if (s.ph === 2) { // あれ？ 首をかしげて巣を見る
      tgt[0] = n.x; tgt[1] = n.y0 + 0.08; tgt[2] = n.z; this.lookPt = tgt;
      this.tg.neckExt = 1.25;
      this.tg.headTilt = s.u < 0.55 ? 0.42 : -0.42;
      if (!s.q && s.u > 0.12) { s.q = true; if (Au()) Au().huh(this.size); }
      if (s.u > 1.1) { this.tg.headTilt = 0; s.ph = 3; s.u = 0; }
      return false;
    }
    if (s.ph === 3) { // 石をこつこつ直す
      const pb = sl.peb;
      tgt[0] = sl.x; tgt[1] = sl.y + 0.045; tgt[2] = sl.z;
      bend(this, tgt, s, dt);
      a.pitch += 0.05 * Math.sin(TAU * 3.2 * s.u);
      a.beak += 0.14;
      if (!s.tap && s.u > 0.45) { s.tap = true; if (Au()) Au().pebble(2, this.z); }
      if (s.tap && !s.tap2 && s.u > 0.8) { s.tap2 = true; if (Au()) Au().pebble(2, this.z); }
      if (pb && pb.state === 'slot' && s.u > 0.4) N.wiggle(pb, Math.sin(TAU * 3.2 * (s.u - 0.4)) * 0.16 * clamp((1.05 - s.u) / 0.3, 0, 1));
      if (s.u > 1.05) { if (pb && pb.state === 'slot') N.wiggle(pb, 0); s.ph = 4; s.u = 0; }
      return false;
    }
    this.tg.pitch = 0; this.tg.beak = 0; this.tg.neckExt = 1.1;
    if (s.u > 0.4) { this.poseStand(); return true; }
    return false;
  };

  // ---------- ステップ: 巣に入る → （鳴く）→ 腹ばいですわる
  PP.in_nestin = function (s) { calm(this); s.ph = 0; };
  PP.do_nestin = function (dt, s, W) {
    if (this.mode !== 'land') return true;
    const n = s.nest;
    const fy = Math.atan2(VIEW[0] - n.x, VIEW[2] - n.z) + n.heading;      // すわる向き（ななめにこちら向き）
    if (s.ph === 0) { // 奥のふちへ回る
      if (s.sx === undefined) { N.standAt(n, fy + Math.PI, 0.43, sp); s.sx = sp[0]; s.sz = sp[1]; }       // すわる向きの真後ろから入る
      route(this, n, s.sx, s.sz, wp);
      this.walkCtl(dt, wp[0], wp[1], 0.42, W, false);
      tgt[0] = n.x; tgt[1] = n.y0 + 0.25; tgt[2] = n.z; this.lookPt = tgt;
      const dd = Math.hypot(s.sx - this.x, s.sz - this.z);
      if (dd < 0.07 || (stuck(this, s, dt) && dd < 0.35)) { s.ph = 1; this.inNest = n; }
      else if (s.t > 14) return true;
      return false;
    }
    if (s.ph === 1) { // 石をまたいで、まん中へ
      const cx = n.x - Math.sin(fy) * 0.2 * this.size, cz = n.z - Math.cos(fy) * 0.2 * this.size;     // 奥のふちに立つ（ここから前へ腹ばいになる）
      const d = this.walkCtl(dt, cx, cz, 0.24, W, false);
      tgt[0] = n.x; tgt[1] = n.y0 + 0.15; tgt[2] = n.z + 0.3; this.lookPt = tgt;
      this.add.fa[0] += 0.3; this.add.fa[1] += 0.3;
      if (d < 0.035 || s.t > 20) { s.ph = 2; this.speed = 0; }
      return false;
    }
    const dy = angDiff(this.yaw, fy);
    this.yaw += clamp(dy, -2.6 * dt, 2.6 * dt);
    this.gaitOn = Math.abs(dy) > 0.08; this.stepHz = 2.6;
    this.lookPt = VIEW;
    return Math.abs(dy) < 0.07;
  };
  PP.in_nestlie = function () {
    if (this.mode !== 'land' || !this.inNest) return;
    const n = this.inNest;
    this.heading = this.yaw;
    this.x = n.x; this.z = n.z;          // 体のまん中が、巣のまん中に来るように
    this.vel[0] = this.vel[1] = this.vel[2] = 0; this.speed = 0; this.kick = 0;
    this.setMode('prone', 0.7);
    this.setT({ fa: [0.14, 0.14], fc: [0.05, 0.05], squash: 0.85 });    // 翼はたたむ
    if (Au()) Au().thud(0.2);
  };
  PP.do_nestlie = function (dt, s, W) {
    if (this.mode !== 'prone' || !this.inNest) return true;
    const a = this.add;
    this.speed = 0; this.kick = damp(this.kick, 0, 6, dt);
    if (s.busy && s.t > 6) s.busy = false;
    this.tg.puff = 0.5;
    this.gaze(dt, W);
    const q = this.sq;
    if (q) { // すわったまま、石を取りに来た相手に鳴く
      q.t += dt;
      this.lookPt = q.who.P.out.head;
      const g = Math.max(0, Math.sin(TAU * 2.6 * q.t));
      a.beak += 0.2 + 0.4 * g; a.breath += 1.2 * g;
      if (!q.s && q.t > 0.15) { q.s = true; if (Au()) Au().squawk(this.size); }
      if (q.t > 1.3) this.sq = null;
    }
    if (s.t >= s.dur) { this.tg.puff = 0; this.plan.splice(1, 0, { type: 'stand' }); return true; }
    return false;
  };

  // ---------- だれが、いつ、どこの石を運ぶか
  Eco.restPlan = function (n, first) {
    // できあがった時は、魚が飛んできても まず巣にすわる（busy）
    const pl = [{ type: 'nestin', nest: n, busy: !!first }];
    if (first) pl.push({ type: 'act', name: 'celebrate', dur: 2.7, busy: true });
    else if (rnd() < 0.4) pl.push({ type: 'act', name: 'call', dur: 2.3 });
    pl.push({ type: 'nestlie', nest: n, dur: first ? rr(10, 13) : rr(8, 16), busy: !!first });
    return pl;
  };
  Eco.guarding = function (ow, n) { // 持ち主が巣のそばで、手があいている
    if (!ow || ow.mode !== 'land' || ow.lock || ow.carry) return false;
    if (Math.hypot(ow.x - n.x, ow.z - n.z) > 0.8) return false;
    const st = ow.plan[0];
    return !st || st.type === 'wait' || st.type === 'inspect' || st.type === 'proud' || st.type === 'face';
  };
  Eco.scold = function (ow, th, n, delay) {
    if (!ow || ow.lock || ow.carry || ow.mode !== 'land') return false;
    const st = ow.plan[0];
    if (st && (st.fish || st.type === 'eat' || st.type === 'scold' || st.type === 'stand' || (st.type === 'act' && (st.name === 'land' || st.name === 'pet')))) return false;
    if (Math.hypot(ow.x - th.x, ow.z - th.z) > 2.6) return false;
    ow.setPlan([{ type: 'wait', dur: delay }, { type: 'scold', who: th, nest: n, dur: 2.3 }, { type: 'inspect', nest: n }]);
    n.seen = n.robbed;
    return true;
  };
  Eco.onSteal = function (th, n, W) {
    n.robbed++; Eco.stolen++; Eco.lastStealT = W.t;
    if (Eco.sneak) Eco.sneak = null;
    const ow = n.owner;
    if (!ow) return;
    if (ow.mode === 'prone' && ow.inNest === n) { ow.sq = { who: th, t: 0, s: false }; n.seen = n.robbed; return; }
    Eco.scold(ow, th, n, rr(0.25, 0.45));      // 見つからなければ、あとで巣を見て首をかしげる
  };
  function canSteal(n, W) {
    if (!Eco.firstDone || W.t < n.peaceT || n.count <= 6 || W.t - Eco.lastStealT < 11) return false;
    for (const s of n.slots) if (N.removable(s)) return true;
    return false;
  }
  // 1回分の「取りに行って、置く」。 force: 1=浜の石から 2=となりの巣から
  function tripPlan(p, W, force) {
    const n = p.nest, other = N.nests[1 - n.id];
    if (N.pending(n) >= n.cap) return null;
    const loose = N.loose(p.x, p.z, p);
    let steal = false;
    if (force === 2) steal = other.count > 2;
    else if (force !== 1 && Eco.active === p && canSteal(other, W)) steal = !loose || rnd() < 0.34;     // となりから取るのは、いま作っている方だけ
    if (steal) return [{ type: 'pick', from: other, sneak: true }, { type: 'place', nest: n, hurry: true }];
    if (!loose) return null;
    loose.claim = p;
    return [{ type: 'pick', peb: loose }, { type: 'place', nest: n }];
  }
  Eco.tripPlan = tripPlan;

  // 何もしていないとき（brain.js の idlePlan の最初に呼ばれる）。計画を立てたら true
  Eco.idle = function (p, W) {
    const n = p.nest;
    if (!n) { // 巣を持たない3羽目: はじめての「こっそり」のあいだは、手前をふさがないよう泳いでいる
      if (Eco.sneak && !p.lock && p.mode !== 'prone' && p.mode !== 'air') { p.plan = [{ type: 'cruise', dur: rr(7, 11) }]; return true; }
      return false;
    }
    if (p.mode !== 'land') {
      if (p.mode === 'swim' && p.workT > 0 && !W.show) { p.plan = [{ type: 'walk', x: n.watch[0], z: n.watch[1], v: 0.45 }]; return true; }   // 食べ終わったら、巣作りにもどる
      return false;
    }
    if (p.carry) { p.plan = [{ type: 'place', nest: n }]; return true; }
    if (p.inNest) return false;
    // 奥の巣のあたりは少し高い。本当の坂の上（巣から遠い）だけ、今までどおり腹すべりで下りる
    const high = T.h(p.x, p.z) > 0.5;
    if (high && Math.hypot(p.x - n.x, p.z - n.z) > 1.3) return false;
    // はじめての見せ場のあとの「こっそり」: 持ち主が羽づくろいをしている後ろで
    const sn = Eco.sneak;
    if (sn) {
      if (p === sn.from.owner && !sn.primed) {
        sn.primed = true;      // 自分の巣の左どなりへ戻って、巣に背を向けて羽づくろい
        const hm = n.home;
        p.plan = [{ type: 'walk', x: hm[0], z: hm[1], v: 0.46 }, { type: 'face', pt: [hm[0] - 0.6, hm[1] + 2.5] },
          { type: 'act', name: 'preen', v: 'chest', dur: 3.4 }, { type: 'act', name: 'preen', v: 'belly', dur: 3.2 }];
        if (p.wet > 0.5) p.plan.unshift({ type: 'act', name: 'shake', dur: 1.0 });
        return true;
      }
      if (p === sn.thief) {
        const pl = tripPlan(p, W, 2);
        if (pl) { pl[0].bold = true; p.plan = pl; return true; }
      }
    }
    if (p.wet > 0.5) {
      if (!high) return false;
      p.plan = [{ type: 'act', name: 'shake', dur: 1.0 }, { type: 'act', name: 'preen', dur: rr(2.5, 4) }];
      return true;
    }
    const act = Eco.active === p;
    if (W.show) {
      // はじめての見せ場のあいだは運ばず、巣のそばで見ている。2回目からは、すべり下りてくる間だけ道をあける
      if (W.show.hero === p) return false;
      const hs = W.show.hero.plan[0];
      const hot = !Eco.firstDone || (hs && (hs.type === 'face' || hs.type === 'slide' || (hs.type === 'act' && hs.name === 'peek')));
      if (hot) {
        if (!act) return false;
        const w = n.watch;
        if (Math.hypot(p.x - w[0], p.z - w[1]) > 0.3) p.plan = [{ type: 'walk', x: w[0], z: w[1], v: 0.42 }, { type: 'wait', dur: rr(1, 2) }];
        else p.plan = rnd() < 0.65 ? [{ type: 'wait', dur: rr(1.2, 2.6) }] : [{ type: 'act', name: 'preen', dur: rr(2.4, 3.4) }];
        return true;
      }
    }
    if (n.robbed > n.seen && rnd() < 0.5) { p.plan = [{ type: 'inspect', nest: n, huh: true }]; return true; }
    if (n.count >= n.cap - 4 && (!act || n.complete)) { // できあがった（ほぼできあがった）巣: ときどき すわりに行く
      if (n.fresh || W.t > (p.restT || 0)) { p.restT = W.t + rr(30, 50); p.plan = Eco.restPlan(n, n.fresh); n.fresh = false; return true; }
      if (n.complete) return false;
    }
    const want = p.eager > 0 ? 1 : act ? 0.88 : Eco.firstDone ? 0.03 : 0;
    if (rnd() < want) {
      const pl = tripPlan(p, W, 0);
      if (pl) { p.plan = pl; if (p.eager > 0) p.eager--; return true; }
      p.workT = 0;
    }
    if (n.count > 3 && rnd() < (act ? 0.22 : 0.08)) { p.plan = [{ type: 'inspect', nest: n }]; return true; }
    if (high || (act && !n.complete)) { // 巣のそばで ひと休み（作っている最中は、泳ぎには行かない）
      const r = rnd();
      if (r < 0.4) p.plan = [{ type: 'wait', dur: rr(1.0, 2.4) }];
      else if (r < 0.68) p.plan = [{ type: 'act', name: 'preen', dur: rr(2.4, 3.8) }];
      else if (r < 0.76) p.plan = [{ type: 'act', name: 'call', dur: 2.3 }];
      else if (r < 0.84) p.plan = [{ type: 'act', name: 'flap', dur: 1.6 }];
      else { const q = rnd() < 0.5 ? n.home : n.watch; p.plan = [{ type: 'walk', x: q[0] + rr(-0.12, 0.12), z: q[1] + rr(0, 0.3) }, { type: 'wait', dur: rr(0.6, 2) }]; }
      return true;
    }
    return false;
  };

  // タップ: 巣 → 持ち主がすぐ石を取りに行く / 小石の浜 → いま作っているペンギンが拾いに来る
  Eco.tapNest = function (n, W, loose) {
    const p = n.owner;
    if (!p || p.lock || p.carry) return true;
    const st = p.plan[0];
    if (st && (st.fish || st.type === 'pick' || st.type === 'place' || st.type === 'eat' || st.type === 'leap' || st.type === 'stand' || st.type === 'nestin' || st.type === 'nestlie' || st.type === 'scold')) return true;
    if (p.mode === 'swim') { p.setPlan([{ type: 'walk', x: n.watch[0], z: n.watch[1], v: 0.45 }]); p.eager = 2; }
    else if (p.mode === 'land') {
      let pl = n.complete ? Eco.restPlan(n, false) : tripPlan(p, W, loose ? 1 : 0);
      if (!pl) pl = [{ type: 'inspect', nest: n }];
      p.setPlan(pl); p.eager = 1;
    } else return true;
    p.pant = Math.min(1, p.pant + 0.3);
    if (Au()) Au().chirp(p.size);
    return true;
  };
  // 魚を食べたら、次は石をひとつ運ぶ（魚をたくさん投げてもらっても、巣作りが止まらないように。魚はほかのペンギンが食べに来る）
  Eco.onEat = function (p) {
    const n = p.nest;
    if (!n || Eco.active !== p || n.complete || N.pending(n) >= n.cap) return;
    p.workT = 28;                  // 石を置いたら 0 にもどる（place）。運べる石がないときも 0（idle）
    if (!(p.eager > 0)) p.eager = 1;
  };
  Eco.tapPatch = function (W) {
    if (!N.looseCount()) return false;
    const a = Eco.active, b = N.nests[1 - a.nest.id].owner;
    const p = !a.nest.complete ? a : b;
    return Eco.tapNest(p.nest, W, true);
  };

  function init(W) {
    Eco.ready = true;
    Eco.bucket = W.bucket;
    N.nests[0].owner = W.penguins[0]; W.penguins[0].nest = N.nests[0];
    N.nests[1].owner = W.penguins[1]; W.penguins[1].nest = N.nests[1];
    Eco.active = W.penguins[1];
    W.penguins[1].eager = 4;        // 始まってすぐ、つづけて運ぶ
    W.penguins[0].setPlan([{ type: 'wait', dur: 0.5 }, { type: 'inspect', nest: N.nests[0] }]);   // となりの巣の持ち主は、はじめに自分の巣を手入れしている
    N.onPlace = function (peb, slot) {
      const n = slot.nest;
      Eco.placed++;
      if (Au()) Au().pebble(1, slot.z);
      if (n.count < n.cap && n.tierCount[slot.tier] === N.tierSize(slot.tier)) n.cheer = true;
    };
    N.onLand = function (peb) { if (Au()) Au().pebble(1, peb.pos[2]); };
  }
  Eco.update = function (dt, W) {
    if (!Eco.ready) init(W);
    Eco.t = W.t;
    for (const n of N.nests) {
      n.bumpH = damp(n.bumpH, N.BUMP[N.topTier(n)], 4, dt);
      const full = n.count >= n.cap;
      if (n.low === undefined || n.count < n.low) n.low = n.count;
      if (full && !n.complete) { // できあがり。しばらくはだれも取りに来ない。こんどは となりが作る番
        n.complete = true; n.peaceT = W.t + 45;
        if (n.low <= n.cap - 4) n.fresh = true;       // 少し取られて また埋まっただけなら、大よろこびはしない
        n.low = n.cap;
        Eco.active = N.nests[1 - n.id].owner;
      } else if (!full && n.complete) n.complete = false;
    }
    for (const p of W.penguins) {
      if (p.carry && (p.lock || p.mode !== 'land')) N.drop(p.carry, p.x, p.z);
      if (p.workT > 0) p.workT -= dt;
      const st = p.plan[0];
      if (p.inNest && (p.mode === 'swim' || p.mode === 'air' || (Math.hypot(p.x - p.inNest.x, p.z - p.inNest.z) > 0.46 && !(st && st.type === 'nestin')))) p.inNest = null;
    }
    if (!Eco.firstDone && W.shows >= 1 && !W.show) {
      Eco.firstDone = true;
      const th = Eco.active, from = N.nests[1 - th.nest.id];
      if (from.count > 8) {
        Eco.sneak = { thief: th, from, until: W.t + 30, primed: false };
        for (const q of W.penguins) { // 巣を持たないペンギンが陸でぼんやりしていたら、泳ぎに行く
          const qs = q.plan[0];
          if (!q.nest && q.mode === 'land' && !q.lock && !q.busy() && (!qs || qs.type === 'wait' || qs.type === 'walk' || qs.type === 'act')) { q.plan.length = 0; calm(q); }
        }
        const st = th.plan[0];      // 見物していただけなら、すぐ動き出す
        if (!th.carry && !th.lock && th.mode === 'land' && (!st || st.type === 'wait' || (st.type === 'act' && st.name === 'preen'))) { th.plan.length = 0; calm(th); }
      }
    }
    if (Eco.sneak && W.t > Eco.sneak.until) Eco.sneak = null;
  };
})();
