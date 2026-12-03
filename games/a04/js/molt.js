'use strict';
// a04 molt: 全身換羽（かんう）
// ペンギンは年に1回、古い羽がいっぺんに抜けて新しい羽に生えかわる。新しい羽が下から押し上げるので
// 体はモコモコにふくらんで見え、抜けおわるまでは水に入らない（古い羽では水をはじけないため）。
// ここでは巣を持たない3羽目が、はじめの「こっそり」の場面のあとに陸へ上がって換羽する。
//   come: 陸の真ん中へ → puff: ぷく、ぷく、ぷく とふくらむ → shed: 羽づくろい・身ぶるいのたびに古い羽が抜ける
//   → last: 大きな身ぶるいで残りがごっそり抜け、体がすっと細くなる → done: つやのある新しい羽
(function () {
  const A = window.A04, FX = A.FX, N = A.Nest;
  const { clamp, lerp, damp, TAU } = A;
  const rnd = Math.random, rr = (a, b) => a + (b - a) * rnd();
  const Au = () => A.Audio;
  const PP = A.Penguin.prototype;
  const SPOT = [-0.68, -1.5];       // 水ぎわの手前。小石の浜と手前の巣のあいだ（石を運ぶ1番は うしろを通る）

  const M = (A.Molt = { who: null, state: 'wait', t: 0, amt: 0, amtT: 0, shed: 0, goal: 0, k: 0, pokeT: 0, emit: 0, spot: SPOT, force: false, blk: null });
  M.active = (p) => M.who === p && M.state !== 'wait' && M.state !== 'done';
  const standing = () => M.state === 'puff' || M.state === 'shed' || M.state === 'last';
  const facePt = () => [A.VIEW[0] + 1.3, A.VIEW[2]];      // ななめ前を向く（白いおなかと黒い背中の両方が見える）

  // 体のまわり（at があれば その点）から、抜けた羽を散らす。腹側は白、背中側は灰色
  function feathers(p, n, power, at) {
    const o = p.P.out, sz = p.size, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, sx = Math.sin(a), sc = Math.cos(a);
      let x, y, z, dark;
      if (at) { x = at[0] + rr(-0.03, 0.03); y = at[1] + rr(-0.03, 0.03); z = at[2] + rr(-0.03, 0.03); dark = rnd() < 0.5; }
      else {
        const h = rnd(), r = (0.085 + 0.045 * Math.sin(h * Math.PI)) * sz;
        x = lerp(o.belly[0], o.neckBase[0], h) + sx * r; y = lerp(o.belly[1] - 0.09 * sz, o.neckBase[1], h); z = lerp(o.belly[2], o.neckBase[2], h) + sc * r;
        dark = sx * fx + sc * fz < 0.25;
      }
      const sp = rr(0.25, 1.0) * power;
      FX.feather(x, y, z, sx * sp, rr(0.15, 1.0) * power, sc * sp * 0.7, dark);
    }
  }

  M.update = function (dt, W) {
    const p = M.who || (M.who = W.penguins[2]);
    M.pokeT -= dt;
    if (M.state === 'wait') {
      const E = A.Eco;
      const ready = M.force || (E && E.firstDone && !E.sneak && W.t - E.lastStealT > 4) || W.t > 62;    // 「こっそり」が終わってから
      if (!ready || p.lock || (W.show && W.show.hero === p)) return;
      M.state = 'come'; M.t = 0;
    }
    M.t += dt;
    const s = p.plan[0];
    if (M.state === 'come') { // 泳いだり ぼんやりしていたら、切り上げて陸の真ん中へ
      if (s && !s.molt && !p.busy() && (s.type === 'cruise' || s.type === 'wait' || (s.type === 'walk' && !s.fish) || (s.type === 'act' && (s.name === 'preen' || s.name === 'call' || s.name === 'flap')))) {
        p.setPlan([{ type: 'walk', x: SPOT[0], z: SPOT[1], v: 0.46, molt: true }]);
      }
    }
    // 羽づくろい・身ぶるいのたびに、古い羽が抜けていく
    if (s && s.type === 'act' && s.molt && s.started && p.mode === 'land') {
      const u = clamp(s.t / s.dur, 0, 1);
      if (s.name === 'preen') {
        if (u > 0.15 && u < 0.9) {
          M.goal += (0.10 / (0.75 * s.dur)) * dt;
          M.emit += 9 * dt;
          while (M.emit >= 1) { M.emit -= 1; feathers(p, 1, 0.55, p.P.out.beakTip); }
        }
      } else if (s.name === 'shake') {
        const big = s.molt === 2;
        if (u > 0.08 && u < 0.85) {
          M.goal += ((big ? 1 : 0.19) / (0.77 * s.dur)) * dt;
          M.emit += (big ? 75 : 42) * dt;
          let n = 0;
          while (M.emit >= 1) { M.emit -= 1; n++; }
          if (n) feathers(p, n, big ? 1.25 : 1.0);
          if (!s.fl && Au()) { s.fl = true; Au().fluff(); }
        }
      }
    }
    M.goal = Math.min(M.goal, M.state === 'last' || M.state === 'done' ? 1 : 0.9);
    M.shed = damp(M.shed, M.goal, 5, dt);
    M.amt = damp(M.amt, M.amtT, M.amtT > M.amt ? 9 : 2.2, dt);
    p.moltAmt = M.amt; p.moltShed = M.shed;
    // 立っているあいだ、ほかのペンギンは よけて歩く
    if (standing() && p.mode === 'land') {
      const b = M.blk || (M.blk = { x: 0, z: 0, avoidR: 0.24, who: p });
      b.x = p.x; b.z = p.z; N.block = b;
    } else N.block = null;
  };

  // 何もしていないとき（brain.js の idlePlan の最初に呼ばれる）。計画を立てたら true
  M.idle = function (p, W) {
    if (p !== M.who || !M.active(p)) return false;
    if (p.mode !== 'land' && p.mode !== 'swim') return false;
    if (p.mode === 'swim' || Math.hypot(p.x - SPOT[0], p.z - SPOT[1]) > 0.2) {
      p.plan = [{ type: 'walk', x: SPOT[0], z: SPOT[1], v: 0.46, molt: true }];
      return true;
    }
    if (M.state === 'come') {
      if (p.wet > 0.5) { p.plan = [{ type: 'act', name: 'shake', dur: 1.0 }]; return true; }
      M.state = 'puff'; M.t = 0;
    }
    if (M.state === 'puff') { p.plan = [{ type: 'face', pt: facePt() }, { type: 'molt' }]; return true; }
    if (M.state === 'shed') {
      if (M.goal >= 0.86) { // 最後は大きな身ぶるいで、残りがごっそり
        M.state = 'last';
        p.plan = [{ type: 'face', pt: facePt() }, { type: 'wait', dur: 0.5 }, { type: 'act', name: 'shake', dur: 1.4, molt: 2 }, { type: 'molt' }];
        return true;
      }
      const k = M.k++;
      if (k % 2 === 0) p.plan = [{ type: 'face', pt: facePt() }, { type: 'wait', dur: rr(0.5, 0.9) }, { type: 'act', name: 'preen', v: ['chest', 'flipL', 'belly', 'flipR'][(k >> 1) % 4], dur: 2.3, molt: 1 }];
      else p.plan = [{ type: 'wait', dur: rr(0.4, 0.7) }, { type: 'act', name: 'shake', dur: 1.0, molt: 1 }];
      return true;
    }
    if (M.state === 'last') { p.plan = [{ type: 'molt' }]; return true; }
    return false;
  };

  // タップ・なでる: 浮いた古い羽が ぱらぱら抜ける
  M.poke = function (p) {
    if (p !== M.who || (M.state !== 'shed' && M.state !== 'puff') || p.mode !== 'land' || M.pokeT > 0 || M.amt < 0.5) return;
    M.pokeT = 0.45;
    feathers(p, 12, 0.9);
    if (M.state === 'shed') M.goal += 0.05;
    if (Au()) Au().fluff();
  };

  PP.in_molt = function (s) { s.u = 0; s.n = 0; s.kick = 0; this.poseStand(); };
  PP.do_molt = function (dt, s, W) {
    if (this.mode !== 'land' || M.who !== this) return true;
    const a = this.add, o = this.P.out;
    this.gaitOn = false;
    s.u += dt;
    if (M.state === 'puff') {
      // ぷく、ぷく、ぷく と3回にわけてふくらむ
      const T0 = [0.45, 1.25, 2.05];
      while (s.n < 3 && s.u >= T0[s.n]) {
        s.n++; s.kick = 1;
        M.amtT = Math.max(M.amtT, s.n / 3);
        this.pant = Math.min(1, this.pant + 0.3);
        if (Au()) Au().poof(s.n);
      }
      s.kick = Math.max(0, s.kick - dt * 3.2);
      this.tg.puff = 1; this.tg.neckExt = 0.92 - 0.06 * M.amt;
      a.fa[0] += 0.25 * M.amt + 0.5 * s.kick; a.fa[1] += 0.25 * M.amt + 0.5 * s.kick;       // ひれが体から浮く
      a.hop += 0.012 * s.kick;
      a.tailWag += 0.5 * s.kick * Math.sin(TAU * 9 * s.u);
      // 自分のおなかを見て、それからこちらを見る
      this.lookPt = s.u < 2.3 ? [o.belly[0] + Math.sin(this.yaw) * 0.25, o.belly[1] - 0.05, o.belly[2] + Math.cos(this.yaw) * 0.25] : A.VIEW;
      if (s.u > 3.3) { M.state = 'shed'; M.k = 0; M.amtT = 1; this.tg.puff = 0; this.tg.neckExt = 1; return true; }
      return false;
    }
    if (M.state === 'last') {
      // すっかり抜けた: 体がすっと細くなり、新しい羽を見せる
      if (!s.n) {
        s.n = 1;
        if (M.goal < 0.97) { feathers(this, 40, 1.2); if (Au()) Au().fluff(); }
        M.goal = 1; M.amtT = 0;
      }
      this.lookPt = A.VIEW; this.tg.neckExt = 1.15;
      if (s.u > 1.0) {
        M.state = 'done';
        this.plan.push({ type: 'act', name: 'flap', dur: 1.7 }, { type: 'act', name: 'happy', dur: 1.4 });
        return true;
      }
      return false;
    }
    return true;
  };
})();
