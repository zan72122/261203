'use strict';
// a04 fx: 粒子（泡・しぶき・雪けむり）と、雪面の足あと/腹すべり跡テクスチャ
(function () {
  const A = window.A04;
  const T = A.Terrain;

  // ---- 雪面の跡（Canvas 2D に描いてテクスチャとして使う）
  const Trail = (A.Trail = { x0: -4.3, z0: -5.3, w: 6.0, h: 4.7, N: 512, dirty: true });
  Trail.canvas = document.createElement('canvas');
  Trail.canvas.width = Trail.canvas.height = Trail.N;
  const tg = Trail.canvas.getContext('2d');
  tg.fillStyle = '#000'; tg.fillRect(0, 0, Trail.N, Trail.N);
  const tx = (x) => ((x - Trail.x0) / Trail.w) * Trail.N, tz = (z) => ((z - Trail.z0) / Trail.h) * Trail.N;
  Trail.foot = function (x, z, yaw, size) {
    const px = tx(x), pz = tz(z), s = (size || 1) * Trail.N / Trail.w * 0.085;
    tg.save();
    tg.translate(px, pz);
    // キャンバスの縦は z。yaw=0 は +z 向き
    tg.rotate(-yaw);
    tg.scale(1, Trail.w / Trail.h);
    tg.strokeStyle = 'rgba(255,255,255,0.55)'; tg.lineCap = 'round'; tg.lineWidth = Math.max(1.2, s * 0.22);
    tg.beginPath();
    for (const a of [-0.5, 0, 0.5]) { tg.moveTo(0, 0); tg.lineTo(Math.sin(a) * s, Math.cos(a) * s); }
    tg.stroke();
    tg.restore();
    Trail.dirty = true;
  };
  Trail.belly = function (xa, za, xb, zb, width) {
    const w = (width * Trail.N) / Trail.w;
    tg.lineCap = 'round';
    tg.strokeStyle = 'rgba(255,255,255,0.20)'; tg.lineWidth = w;
    tg.beginPath(); tg.moveTo(tx(xa), tz(za)); tg.lineTo(tx(xb), tz(zb)); tg.stroke();
    tg.strokeStyle = 'rgba(255,255,255,0.28)'; tg.lineWidth = w * 0.55;
    tg.beginPath(); tg.moveTo(tx(xa), tz(za)); tg.lineTo(tx(xb), tz(zb)); tg.stroke();
    Trail.dirty = true;
  };
  Trail.fade = function () { // 雪が少しずつ戻る
    tg.fillStyle = 'rgba(0,0,0,0.045)'; tg.fillRect(0, 0, Trail.N, Trail.N);
    Trail.dirty = true;
  };

  // ---- 粒子
  const MAX = 2400;
  const px = new Float32Array(MAX), py = new Float32Array(MAX), pz = new Float32Array(MAX);
  const vx = new Float32Array(MAX), vy = new Float32Array(MAX), vz = new Float32Array(MAX);
  const sz = new Float32Array(MAX), kind = new Uint8Array(MAX), life = new Float32Array(MAX), ml = new Float32Array(MAX), seed = new Float32Array(MAX);
  const rot = new Float32Array(MAX), spn = new Float32Array(MAX);      // 抜けた羽の回転
  const FX = (A.FX = { n: 0, data: new Float32Array(MAX * 6), ripples: [], slosh: 0, onPop: null });
  const rnd = Math.random;

  FX.spawn = function (k, x, y, z, ax, ay, az, size, lifeT) {
    let i = FX.n;
    if (i >= MAX) { i = (rnd() * MAX) | 0; } else FX.n++;
    px[i] = x; py[i] = y; pz[i] = z; vx[i] = ax; vy[i] = ay; vz[i] = az;
    sz[i] = size; kind[i] = k; life[i] = lifeT; ml[i] = lifeT; seed[i] = rnd() * 100;
    rot[i] = rnd() * A.TAU; spn[i] = (rnd() - 0.5) * 12;
  };
  function kill(i) {
    const j = --FX.n;
    px[i] = px[j]; py[i] = py[j]; pz[i] = pz[j]; vx[i] = vx[j]; vy[i] = vy[j]; vz[i] = vz[j];
    sz[i] = sz[j]; kind[i] = kind[j]; life[i] = life[j]; ml[i] = ml[j]; seed[i] = seed[j];
    rot[i] = rot[j]; spn[i] = spn[j];
  }
  FX.update = function (dt, time) {
    for (let i = FX.n - 1; i >= 0; i--) {
      life[i] -= dt;
      if (life[i] <= 0) { kill(i); continue; }
      const k = kind[i];
      if (k === 0) { // 泡: 浮力で上がり、ゆらゆら揺れる
        const up = 0.25 + sz[i] * 26;
        vy[i] += (up - vy[i]) * Math.min(1, dt * 5);
        vx[i] += (-vx[i]) * Math.min(1, dt * 3) + Math.sin(time * 9 + seed[i]) * dt * 0.5;
        vz[i] += (-vz[i]) * Math.min(1, dt * 3) + Math.cos(time * 7 + seed[i] * 1.3) * dt * 0.4;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        if (pz[i] > -0.03) pz[i] = -0.03;
        if (py[i] > -0.008) { kill(i); continue; }
      } else if (k === 1) { // しぶき: 放物線
        vy[i] -= 9.8 * dt;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        if (pz[i] > -0.02) { pz[i] = -0.02; vz[i] = -Math.abs(vz[i]) * 0.2; }
        if (vy[i] < 0 && py[i] < Math.max(0, T.h(px[i], pz[i]))) { kill(i); continue; }
      } else if (k === 2) { // 雪けむり
        vy[i] -= 2.2 * dt;
        const d = Math.min(1, dt * 2.5);
        vx[i] -= vx[i] * d; vz[i] -= vz[i] * d; vy[i] -= vy[i] * d * 0.5;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        sz[i] += dt * 0.05;
        const g = T.h(px[i], pz[i]);
        if (py[i] < g) { py[i] = g; vy[i] = 0; }
      } else if (k >= 4) { // 抜けた羽: ひらひら落ちて、雪の上にしばらく残る（水に落ちたら流れて消える）
        const h = T.h(px[i], pz[i]), g = Math.max(h, 0) + 0.012;
        if (spn[i] !== 0) {
          vy[i] += (-0.40 - vy[i]) * Math.min(1, dt * 2.4);
          const d = Math.min(1, dt * 1.8);
          vx[i] += (0.07 + Math.sin(time * 2.3 + seed[i]) * 0.26 - vx[i]) * d;
          vz[i] += (Math.cos(time * 1.9 + seed[i] * 1.7) * 0.20 - vz[i]) * d;
          px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
          rot[i] += spn[i] * dt;
          if (pz[i] > -0.06) { pz[i] = -0.06; vz[i] = -Math.abs(vz[i]); }
          if (vy[i] < 0 && py[i] <= g) { // 着地: 細く寝かせる
            py[i] = g; spn[i] = 0; rot[i] = (rnd() - 0.5) * 0.5;
            if (h < -0.01) life[i] = Math.min(life[i], 2.5);
          }
        } else if (h < -0.01) { px[i] += 0.03 * dt; }
      } else { // 白い泡のもや（水中）
        const d = Math.min(1, dt * 3.5);
        vx[i] -= vx[i] * d; vz[i] -= vz[i] * d; vy[i] += (0.12 - vy[i]) * d;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        sz[i] += dt * 0.09;
        if (py[i] > -0.01) py[i] = -0.01;
        if (pz[i] > -0.03) pz[i] = -0.03;
      }
    }
    for (let i = FX.ripples.length - 1; i >= 0; i--) {
      const r = FX.ripples[i];
      r.age += dt;
      if (r.age > 3.2) FX.ripples.splice(i, 1);
    }
    FX.slosh = Math.max(0, FX.slosh - dt * 0.25);
  };
  FX.fill = function () {
    const d = FX.data;
    for (let i = 0; i < FX.n; i++) {
      const o = i * 6, t = life[i] / ml[i];
      d[o] = px[i]; d[o + 1] = py[i]; d[o + 2] = pz[i];
      d[o + 3] = sz[i]; d[o + 4] = kind[i];
      let a;
      if (kind[i] === 0) a = Math.min(1, t * 6) * Math.min(1, (1 - t) * 30 + 0.2);
      else if (kind[i] >= 4) { // 羽: 小数部に回転（0..1）を入れて渡す
        let f = (rot[i] / A.TAU) % 1; if (f < 0) f += 1;
        d[o + 4] = kind[i] + Math.min(f, 0.999);
        a = Math.min(1, life[i] / 4);
      }
      else if (kind[i] === 1) a = Math.min(1, t * 5);
      else a = t * Math.min(1, (1 - t) * 8);
      d[o + 5] = a;
    }
    return FX.n;
  };
  FX.ripple = function (x, z, amp, w) {
    const p = A.Render.project(x, 0, z);
    const depthK = A.clamp(1.6 / Math.max(0.6, p[2]), 0.25, 1.6);
    FX.ripples.push({ x: p[0] * 2 - 1, amp: amp * depthK, age: 0, w: (w || 0.12) * depthK });
    if (FX.ripples.length > 6) FX.ripples.shift();
    FX.slosh = Math.min(1, FX.slosh + amp * 0.03);
  };

  // ---- 効果のまとまり
  FX.bubbles = function (x, y, z, n, spread, big) {
    for (let i = 0; i < n; i++) {
      const s = (big ? 0.006 : 0.003) + rnd() * rnd() * (big ? 0.014 : 0.007);
      FX.spawn(0, x + (rnd() - 0.5) * spread, Math.min(-0.02, y + (rnd() - 0.5) * spread), z + (rnd() - 0.5) * spread,
        (rnd() - 0.5) * 0.3, rnd() * 0.2, (rnd() - 0.5) * 0.3, s, 1.2 + rnd() * 2.4);
    }
  };
  FX.splash = function (x, z, power, dx, dz) {
    const n = Math.round(14 + power * 34);
    for (let i = 0; i < n; i++) {
      const a = rnd() * A.TAU, sp = (0.4 + rnd() * 1.3) * (0.5 + power * 0.6);
      FX.spawn(1, x + Math.cos(a) * 0.05, 0.01, z + Math.sin(a) * 0.05,
        Math.cos(a) * sp * 0.55 + (dx || 0) * 0.5 * rnd(), (1.3 + rnd() * 2.4) * (0.45 + power * 0.5), Math.sin(a) * sp * 0.55 + (dz || 0) * 0.5 * rnd(),
        0.006 + rnd() * 0.016, 2.5);
    }
    const nb = Math.round(10 + power * 40);
    for (let i = 0; i < nb; i++) {
      FX.spawn(0, x + (rnd() - 0.5) * 0.3, -0.03 - rnd() * (0.15 + power * 0.35), z + (rnd() - 0.5) * 0.3,
        (rnd() - 0.5) * 0.8 + (dx || 0) * 0.4, -rnd() * (0.6 + power), (rnd() - 0.5) * 0.8 + (dz || 0) * 0.4,
        0.004 + rnd() * rnd() * 0.02, 1.0 + rnd() * 2.2);
    }
    const nf = Math.round(4 + power * 9);
    for (let i = 0; i < nf; i++) {
      FX.spawn(3, x + (rnd() - 0.5) * 0.25, -0.04 - rnd() * (0.1 + power * 0.25), z + (rnd() - 0.5) * 0.25,
        (rnd() - 0.5) * 0.5 + (dx || 0) * 0.5, -rnd() * 0.5 * power, (rnd() - 0.5) * 0.5 + (dz || 0) * 0.5,
        0.07 + rnd() * 0.10, 0.9 + rnd() * 0.9);
    }
    FX.ripple(x, z, 3 + power * 7, 0.10 + power * 0.08);
  };
  FX.snow = function (x, y, z, dx, dz, n, power) {
    for (let i = 0; i < n; i++) {
      const s = rnd() - 0.5;
      FX.spawn(2, x + (rnd() - 0.5) * 0.12, y + 0.02 + rnd() * 0.04, z + (rnd() - 0.5) * 0.12,
        dx * (0.2 + rnd() * 0.5) * power - dz * s * power * 0.9, 0.3 + rnd() * 0.9 * power, dz * (0.2 + rnd() * 0.5) * power + dx * s * power * 0.9,
        0.03 + rnd() * 0.05, 0.5 + rnd() * 0.7);
    }
  };
  // 抜けた羽（dark: 背中の灰色の羽）
  FX.feather = function (x, y, z, ax, ay, az, dark) {
    FX.spawn(dark ? 5 : 4, x, y, z, ax, ay, az, 0.05 + rnd() * 0.035, 26 + rnd() * 12);
  };
  FX.drops = function (x, y, z, n, power) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * A.TAU, sp = (0.5 + rnd() * 1.2) * power;
      FX.spawn(1, x, y, z, Math.cos(a) * sp, 0.4 + rnd() * 1.4 * power, Math.sin(a) * sp, 0.004 + rnd() * 0.008, 1.6);
    }
  };
})();
