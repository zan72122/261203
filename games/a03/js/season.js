// season.js — 季節の合図と、冬毛への生え変わり（ジャンガリアンハムスターの生態）
// 実在の行動：日が短くなると、灰褐色の夏毛から真っ白な冬毛へ生え変わる。春には元へ戻る。
// ゲームの着色：数週間かかる変化を十数秒に縮め、合図（夕ぐれ → 雪）をはっきり見せる。
// 進み具合は時計で決まるので、なでていても種をあげていても必ず起きる。台本はそれに合わせて「見せる」だけ。
(function () {
  'use strict';
  var H = window.HAM, V = H.V, B = H.BONE, G = H.Game;

  // ---------- 光の型 ----------
  var E0 = 0.8;   // 夏の太陽の高さ（initSeason で元の値に置きかえる）
  var LIGHTS = {
    SUMMER: { elev: E0, sun: [2.5, 2.2, 1.8], rim: [0.9, 0.95, 1.1], sky: [0.46, 0.52, 0.62], gnd: [0.36, 0.28, 0.19], exp: 1.0, room: 1.0 },
    SUNSET: { elev: 0.3, sun: [2.3, 1.25, 0.6], rim: [0.7, 0.6, 0.8], sky: [0.42, 0.38, 0.5], gnd: [0.3, 0.22, 0.17], exp: 0.95, room: 0.8 },
    DUSK: { elev: 0.25, sun: [0.25, 0.3, 0.5], rim: [0.4, 0.5, 0.85], sky: [0.26, 0.32, 0.52], gnd: [0.16, 0.18, 0.28], exp: 1.0, room: 0.42 },
    WINTER: { elev: 0.54, sun: [1.72, 1.76, 1.94], rim: [0.95, 1.05, 1.3], sky: [0.48, 0.57, 0.74], gnd: [0.42, 0.47, 0.6], exp: 0.8, room: 1.0 },
    DAWN: { elev: 0.42, sun: [3.0, 2.2, 1.4], rim: [1.1, 0.9, 0.8], sky: [0.56, 0.5, 0.52], gnd: [0.44, 0.36, 0.3], exp: 1.0, room: 1.1 }
  };
  // 合図の流れ（秒, 光の型）
  var KEY_COLD = [[0, 'SUMMER'], [1.3, 'SUNSET'], [2.5, 'DUSK'], [3.3, 'DUSK'], [5.6, 'WINTER']];   // 日が短くなる → 雪の朝
  var KEY_WARM = [[0, 'WINTER'], [1.8, 'DAWN'], [3.0, 'DAWN'], [5.2, 'SUMMER']];                    // あたたかい朝日 → 雪どけ
  // 生え変わりの3段階（合図からの秒）
  var STAGE_T = [6.6, 9.1, 11.6], STAGE_LEN = 1.2, SHOW_END = 15.2;
  var MOLT_COLD = [0, 0.36, 0.7, 1], MOLT_WARM = [1, 0.66, 0.3, 0];
  // 最初の合図は、無操作なら「頬袋の種を巣に出しおえて毛づくろいしている」ころ（約28.5秒）に来る
  var FIRST = 28.5, HOLD = 78;   // 最初の合図までの秒、季節の長さ

  function ramp(t, a, b) { return H.ease((t - a) / (b - a)); }

  G.prototype.initSeason = function () {
    var qs = H.qs || {};
    LIGHTS.SUMMER.elev = H.sunElev0;
    this.season = { phase: 'warm', sT: 0, next: qs.sfirst ? +qs.sfirst : FIRST, hold: qs.shold ? +qs.shold : HOLD, cue: false, stage: 0, cycles: 0 };
    if (qs.season === 'cold') { this.season.phase = 'cold'; this.season.next = this.season.hold; this.steadySeason(); }
  };

  // 光を2つの型の間でまぜる
  G.prototype.setLight = function (a, b, k) {
    var env = this.env, i;
    for (i = 0; i < 3; i++) {
      env.sunCol[i] = H.lerp(a.sun[i], b.sun[i], k); env.rimCol[i] = H.lerp(a.rim[i], b.rim[i], k);
      env.skyCol[i] = H.lerp(a.sky[i], b.sky[i], k); env.gndCol[i] = H.lerp(a.gnd[i], b.gnd[i], k);
    }
    env.focus[2] = H.lerp(a.exp, b.exp, k);
    this.scene.roomGain = H.lerp(a.room, b.room, k);
    H.setSun(H.lerp(a.elev, b.elev, k));
  };
  G.prototype.applyLight = function (keys, T) {
    var i = 0; while (i < keys.length - 2 && T > keys[i + 1][0]) i++;
    this.setLight(LIGHTS[keys[i][1]], LIGHTS[keys[i + 1][1]], H.ease((T - keys[i][0]) / (keys[i + 1][0] - keys[i][0])));
  };
  // 落ちついた季節の見た目
  G.prototype.steadySeason = function () {
    var cold = this.season.phase === 'cold', sc = this.scene, Lt = cold ? LIGHTS.WINTER : LIGHTS.SUMMER;
    this.setLight(Lt, Lt, 0);
    sc.snow = cold ? 1 : 0; sc.roomMix = cold ? 1 : 0; sc.fall = cold ? 0.3 : 0; sc.petal = 0;
    this.ham.molt = cold ? 1 : 0;
  };

  // 空（奥の窓のあたり）をタップしたら、次の季節を呼べる。切りかわりの最中と直後は受けつけない
  G.prototype.canCallSeason = function () {
    var S = this.season;
    return (S.phase === 'warm' || S.phase === 'cold') && this.t - (S.since || 0) > 8 && this.t > 8 && !(H.qs && H.qs.noseason);
  };
  // 季節を今すぐ切りかえる（合図を出す）
  G.prototype.startSeason = function () {
    var S = this.season;
    if (S.phase !== 'warm' && S.phase !== 'cold') return false;
    S.phase = S.phase === 'warm' ? 'toCold' : 'toWarm'; S.sT = 0; S.stage = 0; S.cue = true;
    if (H.audio && H.audio.season) H.audio.season(S.phase === 'toCold');
    return true;
  };

  // ---------- 毎フレーム：季節の時計 ----------
  G.prototype.updateSeason = function (dt) {
    var S = this.season, sc = this.scene, ham = this.ham, qs = H.qs || {}, i;
    sc.time = this.t;
    ham.puff = Math.max(0, (ham.puff || 0) - dt * (0.25 + ham.puff * 3.0));
    if (S.phase === 'warm' || S.phase === 'cold') {
      if (this.t >= S.next && !qs.noseason) this.startSeason();
      else { if (!S.steady) { this.steadySeason(); S.steady = true; } this.seasonDebug(); return; }
    }
    S.steady = false;
    S.sT += dt;
    var T = S.sT, cold = S.phase === 'toCold';
    this.applyLight(cold ? KEY_COLD : KEY_WARM, T);
    if (cold) {
      sc.fall = ramp(T, 2.0, 3.6) * (1 - 0.7 * ramp(T, 10, 15));   // 雪が降りはじめ、やがて小降りに
      sc.snow = ramp(T, 2.8, 6.2);                                     // 床が白くなる
      sc.roomMix = ramp(T, 2.4, 5.2); sc.petal = 0;
    } else {
      sc.fall = 0.3 * (1 - ramp(T, 0, 1.6));
      sc.petal = ramp(T, 0.8, 2.0) * (1 - ramp(T, 9, 14.5));         // 春の合図：花びら
      sc.snow = 1 - ramp(T, 1.4, 5.6);                                 // 雪どけ
      sc.roomMix = 1 - ramp(T, 1.0, 4.4);
    }
    // 生え変わり：3段階で進む（まだら → だいぶ → すっかり）
    var mv = cold ? MOLT_COLD : MOLT_WARM, m = mv[0];
    for (i = 0; i < 3; i++) m = H.lerp(m, mv[i + 1], ramp(T, STAGE_T[i], STAGE_T[i] + STAGE_LEN));
    ham.molt = m;
    if (S.stage < 3 && T >= STAGE_T[S.stage]) { S.stage++; this.moltBurst(S.stage, cold); }
    if (T >= SHOW_END) { S.phase = cold ? 'cold' : 'warm'; S.next = this.t + S.hold; S.since = this.t; S.cue = false; S.cycles++; }
    this.seasonDebug();
  };
  G.prototype.seasonDebug = function () {   // 検証用：?molt= ?snow= で固定
    var qs = H.qs || {};
    if (qs.molt != null) this.ham.molt = +qs.molt;
    if (qs.snow != null) { this.scene.snow = +qs.snow; this.scene.roomMix = +qs.snow; }
  };

  // 生え変わりの一段：毛がふわっとふくらみ、古い毛が舞う
  G.prototype.moltBurst = function (stage, cold) {
    var ham = this.ham, rng = this.rng, i;
    ham.puff = 0.3;
    if (H.audio && H.audio.molt) H.audio.molt(stage, cold);
    var bones = [B.pelvis, B.belly, B.chest, B.head], n = 16 + stage * 4;
    for (i = 0; i < n && this.parts.length < 380; i++) {
      var c = ham.bw[bones[stage === 3 ? 1 + (i % 3) : i % 3]].p, a = rng.next() * 6.2832, up = 0.3 + rng.next() * 0.9;
      var d = [Math.cos(a), up, Math.sin(a)], r = 2.6 + rng.next() * 0.8;
      var br = 0.92 + rng.next() * 0.08;
      // 冬へ：抜けるのは灰褐色の夏毛。春へ：抜けるのは白い冬毛
      var col = cold ? [0.62 * br, 0.55 * br, 0.48 * br] : [0.98 * br, 0.97 * br, 0.95 * br];
      this.parts.push({
        p: [c[0] + d[0] * r, c[1] + d[1] * r * 0.8, c[2] + d[2] * r], v: [d[0] * (3 + rng.next() * 5), 3 + rng.next() * 6, d[2] * (3 + rng.next() * 5)],
        g: 9, life: 1.0 + rng.next() * 0.9, size: 0.1, size0: 0.13 + rng.next() * 0.15, c: col, rot: 2 + rng.next(), floor: H.floorH(c[0], c[2]) + 0.2
      });
    }
  };

  // ぶるぶる（体をふるわせる）
  G.prototype.shake = function* (sec) {
    var e = 0; this.setPose('stand', 12);
    while (e < sec) {
      e += this.dt; var k = Math.sin(Math.min(1, e / sec) * Math.PI);
      this.tp.rootRoll = Math.sin(e * 46) * 0.17 * k; this.bp.rootRoll = this.tp.rootRoll;
      this.tp.headRoll = -Math.sin(e * 46 + 0.9) * 0.14 * k; this.bp.headRoll = this.tp.headRoll;
      this.tp.lid = 0.3; this.tp.earL = [0.45, 0]; this.tp.earR = [0.45, 0];
      this.moveSpeed = 0;
      yield;
    }
    this.setPose('stand', 10);
  };

  // ---------- 台本：合図に気づく → 体を見せながら3回ぶるぶる → こちらを向いてすわる ----------
  G.prototype.seasonShow = function* () {
    var g = this, ham = this.ham, S = this.season, rng = this.rng, i;
    function active() { return S.phase === 'toCold' || S.phase === 'toWarm'; }
    S.cue = false; this.chew = 0;
    // 奥や小物のかげにいたら、よく見える手前へ出てくる
    var dx = ham.pos[0] - 1.5, dz = ham.pos[2] - 1.0;
    if (dx * dx + dz * dz > 81 || ham.pos[2] < -5) {
      this.camMode = 'wide'; this.look = null;
      yield* this.walkTo(1.5, 1.0, 1.5, 17, function () { return S.sT > 5.4 || !active(); });
    }
    // 1) 空を見上げる（落ちてくる雪や花びらを目で追う）
    //    体はななめ後ろ向き：まだ色の変わっていない背中が、白くなっていく世界の中でよく見える
    if (active() && S.sT < 4.9) {
      this.camMode = 'wide'; this.look = null;
      yield* this.turnTo(this.camYaw(S.phase === 'toCold' ? 2.0 : -2.0), 6);
      this.setPose('tall', 8); this.sniff = 1;
      var nt = 0, fx = Math.sin(ham.yaw), fz = Math.cos(ham.yaw);
      while (active() && S.sT < 5.1) {
        nt -= this.dt;
        if (nt <= 0) { nt = 0.6 + rng.next() * 0.6; var sd = rng.gauss() * 7; this.look = [ham.pos[0] + fx * 9 + fz * sd, 13 + rng.next() * 9, ham.pos[2] + fz * 9 - fx * sd]; this.sniff = 1; }
        yield;
      }
    }
    // 2) 四つ足になり、変わっていくところ（おしり → 背中 → 頭）をこちらへ見せる
    this.look = null; this.setPose('stand', 10); this.camMode = 'molt';
    var cy = this.camYaw(0), yaws = [cy + 2.2, cy + 1.4, cy + 0.6];
    if (S.phase === 'toWarm') yaws.reverse();          // 春は頭から色がもどる
    for (i = 0; i < 3 && active(); i++) {
      if (S.stage > i) continue;                         // 出おくれたら、過ぎた段はとばす
      yield* this.turnTo(yaws[i], 5.5);
      while (active() && S.stage <= i) yield;
      yield* this.shake(0.9);
      while (active() && S.sT < STAGE_T[i] + STAGE_LEN + 0.3) yield;   // 変わったところを、同じ向きのまま少し見せる
    }
    // 3) こちらを向いてすわり、新しい毛をととのえる
    yield* this.turnTo(this.camYaw(0.2), 6);
    this.setPose('sitrest', 10); this.camMode = 'close'; this.look = this.cam.eye; this.happyT = 1.5;
    yield* this.wait(1.5);
    yield* this.groom(1.3);
  };
})();
