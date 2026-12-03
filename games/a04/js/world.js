'use strict';
// a04 world: 展示室の地形（雪の浜がガラスに向かって下り、水中のプール床へ続く高さ場）と小物メッシュ。
// 座標: x 右, y 上, z 手前（ガラスは z=0、水面は y=0、観客の目は水面の高さ）。単位はメートル。
(function () {
  const A = window.A04;
  const { clamp, lerp, smooth } = A;

  const T = {};
  T.shoreZ = (x) => -1.32 - 0.12 * Math.sin(x * 1.1 + 0.6) - 0.05 * Math.sin(x * 2.7);
  T.bayX = (z) => 0.82 + 0.16 * Math.sin(z * 1.4 + 1.0);
  const smin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
  // 岸からの距離（陸側が正）
  T.dLand = (x, z) => smin(T.shoreZ(x) - z, T.bayX(z) - x, 0.5);
  // 巣の場所 [x, z] と、そのすぐ奥の雪のこぶ [x, z, 高さ, 広がり]。
  // 観客の目は水面の高さなので、平らな所に石の輪を置くと線にしか見えない。
  // こぶの手前の斜面に巣をのせて、輪がこちらへ少し傾いて見えるようにする。
  T.NESTS = [[-1.05, -3.25], [0.1, -1.78]];
  T.MOUNDS = [[-1.05, -3.59, 0.11, 0.46], [0.1, -2.1, 0.15, 0.46]];
  T.h = (x, z) => {
    const dA = T.dLand(x, z);
    let yA;
    if (dA >= 0) {
      // 奥ほど急になる雪のスロープ（観客から全面が見える形）
      yA = 0.16 * Math.pow(dA, 1.5) + 0.03 * dA;
      const hx = (x + 2.3) / 1.5, hz = (z + 4.7) / 1.25;
      yA += 0.5 * Math.exp(-(hx * hx + hz * hz)) * smooth(0.2, 1.3, dA);
      yA += (A.fbm(x * 1.9 + 3, z * 1.9 + 7, 3) - 0.47) * 0.05 * smooth(0.08, 0.6, dA);
      for (let i = 0; i < T.MOUNDS.length; i++) {
        const m = T.MOUNDS[i], mx = x - m[0], mz = z - m[1], d2 = (mx * mx + mz * mz) / (m[3] * m[3]);
        if (d2 < 9) yA += m[2] * Math.exp(-d2) * smooth(0.05, 0.35, dA);
      }
    } else {
      yA = -1.25 * (1 - Math.exp(dA * 0.95));
      yA += (A.fbm(x * 1.3 + 11, z * 1.3 + 5, 3) - 0.5) * 0.07 * smooth(0, -0.7, dA);
    }
    // 入り江の奥の氷の崖
    const dB = -4.5 + 0.1 * Math.sin(2.3 * x) - z;
    const yB = dB >= 0 ? 0.55 * (1 - Math.exp(-dB * 6)) + 0.1 * dB : -1.25 * (1 - Math.exp(dB * 3.5));
    return Math.max(yA, yB);
  };
  T.normal = (x, z, out) => {
    const e = 0.03;
    const hx = T.h(x + e, z) - T.h(x - e, z), hz = T.h(x, z + e) - T.h(x, z - e);
    let nx = -hx, ny = 2 * e, nz = -hz;
    const l = Math.hypot(nx, ny, nz);
    out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
    return out;
  };
  T.grad = (x, z, out) => {
    const e = 0.04;
    out[0] = (T.h(x + e, z) - T.h(x - e, z)) / (2 * e);
    out[1] = (T.h(x, z + e) - T.h(x, z - e)) / (2 * e);
    return out;
  };
  T.isLand = (x, z) => T.h(x, z) > 0.0;
  // 陸で歩ける範囲に丸める
  // ガラスごしに見える左右の範囲（奥ほど広い）。観客の目は z=+1.2、水平の画角は tan=0.512 以上
  T.visX = (z) => (1.2 - z) * 0.512 * 0.8;
  T.clampLand = (p) => {
    p[1] = clamp(p[1], -4.3, -1.2);
    p[0] = clamp(p[0], Math.max(-2.75, -T.visX(p[1])), 0.6);
    for (let i = 0; i < 20 && T.dLand(p[0], p[1]) < 0.16; i++) { p[1] -= 0.06; p[0] -= 0.03; }
    p[0] = Math.max(p[0], Math.max(-2.75, -T.visX(p[1])));
    return p;
  };
  // 水中で泳げる範囲に丸める [x,y,z]
  T.clampWater = (p) => {
    p[0] = clamp(p[0], -2.9, 3.0);
    p[2] = clamp(p[2], -4.2, -0.22);
    for (let i = 0; i < 30 && T.h(p[0], p[2]) > -0.42; i++) {
      // 深い方へ寄せる
      if (p[0] < 0.9) p[2] += 0.06; else p[2] += 0.03;
      if (p[2] > -0.22) { p[2] = -0.22; p[0] += 0.06; }
    }
    const fl = T.h(p[0], p[2]);
    p[1] = clamp(p[1], fl + 0.2, -0.14);
    return p;
  };
  A.Terrain = T;

  const X0 = -6.2, X1 = 6.2, Z0 = -5.3, Z1 = 0.02;
  T.buildMesh = function () {
    const dx = 0.05, nx = Math.round((X1 - X0) / dx) + 1, nz = Math.round((Z1 - Z0) / dx) + 1;
    const v = new Float32Array(nx * nz * 6);
    const hs = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) hs[j * nx + i] = T.h(X0 + i * dx, Z0 + j * dx);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const o = (j * nx + i) * 6;
      v[o] = X0 + i * dx; v[o + 1] = hs[j * nx + i]; v[o + 2] = Z0 + j * dx;
      const hl = hs[j * nx + Math.max(i - 1, 0)], hr = hs[j * nx + Math.min(i + 1, nx - 1)];
      const hd = hs[Math.max(j - 1, 0) * nx + i], hu = hs[Math.min(j + 1, nz - 1) * nx + i];
      const ax = -(hr - hl), ay = 2 * dx, az = -(hu - hd), l = Math.hypot(ax, ay, az);
      v[o + 3] = ax / l; v[o + 4] = ay / l; v[o + 5] = az / l;
    }
    const idx = new Uint16Array((nx - 1) * (nz - 1) * 6);
    A.gridIndices(idx, 0, 0, nx, nz, false);
    return { v, idx };
  };

  // 奥の壁
  T.buildWall = function () {
    const z = -5.28, x0 = -9, x1 = 9, y0 = -1.5, y1 = 6;
    const v = new Float32Array([x0, y0, z, 0, 0, 1, x1, y0, z, 0, 0, 1, x0, y1, z, 0, 0, 1, x1, y1, z, 0, 0, 1]);
    return { v, idx: new Uint16Array([0, 1, 2, 1, 3, 2]) };
  };

  // ---- 魚（頭 -x → 尾 +x, 長さ約13cm）stride 8: pos3 nrm3 uv2
  function kf(keys, t) {
    for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const a = keys[i - 1], b = keys[i]; return lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0])); }
    return keys[keys.length - 1][1];
  }
  function gridMesh(nu, nv, fn) {
    const v = new Float32Array(nu * nv * 8);
    const tmp = new Float32Array(nu * nv * 6);
    const p = [0, 0, 0, 0, 0];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      fn(i / (nu - 1), j / (nv - 1), p);
      const o = (j * nu + i) * 6;
      tmp[o] = p[0]; tmp[o + 1] = p[1]; tmp[o + 2] = p[2];
      const o8 = (j * nu + i) * 8;
      v[o8 + 6] = p[3]; v[o8 + 7] = p[4];
    }
    A.gridNormals(tmp, 6, 0, nu, nv, true, false);
    for (let k = 0; k < nu * nv; k++) for (let c = 0; c < 6; c++) v[k * 8 + c] = tmp[k * 6 + c];
    const idx = new Uint16Array((nu - 1) * (nv - 1) * 6);
    A.gridIndices(idx, 0, 0, nu, nv, false);
    return { v, idx, nu, nv };
  }
  function fixOutward(m, cx, cy, cz) { // 法線を中心から外向きに
    for (let k = 0; k < m.v.length; k += 8) {
      // 断面中心は x軸上と仮定せず、渡された関数で
      const c = cx(m.v[k], m.v[k + 1], m.v[k + 2]);
      const d = (m.v[k] - c[0]) * m.v[k + 3] + (m.v[k + 1] - c[1]) * m.v[k + 4] + (m.v[k + 2] - c[2]) * m.v[k + 5];
      if (d < 0) { m.v[k + 3] = -m.v[k + 3]; m.v[k + 4] = -m.v[k + 4]; m.v[k + 5] = -m.v[k + 5]; }
    }
    return m;
  }
  T.buildFish = function () {
    const LEN = 0.135;
    const HH = [[0, 0.15], [0.07, 0.8], [0.28, 1.4], [0.55, 1.22], [0.8, 0.62], [0.9, 0.3], [0.95, 0.95], [1, 1.55]];
    const HW = [[0, 0.12], [0.07, 0.52], [0.28, 0.82], [0.55, 0.68], [0.8, 0.3], [0.9, 0.11], [0.95, 0.045], [1, 0.03]];
    const m = gridMesh(13, 15, (u, t, p) => {
      const ph = u * A.TAU;
      const hh = kf(HH, t) * 0.01, hw = kf(HW, t) * 0.01;
      p[0] = (t - 0.5) * LEN; p[1] = Math.cos(ph) * hh; p[2] = Math.sin(ph) * hw;
      p[3] = t; p[4] = u;
    });
    return fixOutward(m, (x) => [x, 0, 0]);
  };
  // ---- バケツ（回転体）
  T.buildBucket = function () {
    const PR = [[0, 0], [0.105, 0], [0.108, 0.01], [0.135, 0.26], [0.143, 0.262], [0.143, 0.27], [0.133, 0.272], [0.128, 0.225], [0.06, 0.222], [0, 0.222]];
    const VV = [0, 0.05, 0.1, 0.7, 0.72, 0.73, 0.74, 0.8, 0.95, 1.0];
    const m = gridMesh(25, PR.length, (u, t, p) => {
      const k = Math.round(t * (PR.length - 1));
      const ph = u * A.TAU;
      p[0] = Math.cos(ph) * PR[k][0]; p[1] = PR[k][1]; p[2] = Math.sin(ph) * PR[k][0];
      p[3] = u; p[4] = VV[k];
    });
    // 外向き: 外壁は軸から外、内壁は軸へ。プロファイルの進行方向から決める
    for (let j = 0; j < m.nv; j++) for (let i = 0; i < m.nu; i++) {
      const k = (j * m.nu + i) * 8;
      const out = j <= 5;
      const rx = m.v[k], rz = m.v[k + 2];
      let d = rx * m.v[k + 3] + rz * m.v[k + 5];
      if (j === 0 || j === 1) d = -m.v[k + 4];           // 底は下向き
      if (j >= 8) d = m.v[k + 4];                          // 中身は上向き
      else if (!out) d = -d;
      if (d < 0) { m.v[k + 3] = -m.v[k + 3]; m.v[k + 4] = -m.v[k + 4]; m.v[k + 5] = -m.v[k + 5]; }
    }
    return m;
  };
  // 取っ手（半円のチューブ、バケツの外に倒れている）
  T.buildHandle = function () {
    const R = 0.146, r = 0.005;
    const m = gridMesh(9, 21, (u, t, p) => {
      const a = t * Math.PI;                   // 半円
      const cx = Math.cos(a) * R, cz = 0.02 + Math.sin(a) * R * 0.98, cy = 0.262 - Math.sin(a) * 0.075;
      const ph = u * A.TAU;
      const nx = Math.cos(a), nz = Math.sin(a);
      p[0] = cx + nx * Math.cos(ph) * r; p[1] = cy + Math.sin(ph) * r; p[2] = cz + nz * Math.cos(ph) * r;
      p[3] = u; p[4] = t;
    });
    return m;
  };
})();
