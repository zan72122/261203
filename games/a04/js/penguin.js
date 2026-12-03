'use strict';
// a04 penguin geometry: ジェンツーペンギン専用のロフトメッシュ。
// 尾の付け根→胴→首→頭→くちばしの付け根まで1本の「背骨」に沿って卵形断面を並べ、
// 毎フレーム姿勢から作り直す（スキニングではなく再ロフト）。翼・足・尾・くちばし・目も
// すべて格子メッシュとして同じ頂点バッファ（ワールド座標）に書き込む。
(function () {
  const A = window.A04;
  const { Q, clamp, lerp, ease } = A;
  const TAU = A.TAU;

  // ---- 体の断面キー: [L(cm, 背骨に沿った距離), rf(前=腹/あご側), rb(後=背/頭頂側), rw(横)]
  const KEYS = [
    [0, 0.2, 0.2, 0.2],
    [0.7, 4.4, 3.6, 4.6],
    [2.0, 7.3, 5.6, 7.4],
    [4.0, 10.0, 7.4, 9.8],
    [7.0, 12.4, 8.9, 11.4],
    [11, 13.9, 9.9, 12.4],
    [16, 14.5, 10.3, 12.8],
    [21, 14.2, 10.3, 12.7],
    [27, 13.2, 10.0, 12.1],
    [33, 11.8, 9.5, 11.2],
    [38, 10.4, 9.0, 10.3],
    [42, 9.2, 8.6, 9.3],
    [45.5, 8.1, 8.2, 8.2],
    [48.5, 7.2, 7.8, 7.2],
    [51.5, 6.5, 7.3, 6.4],
    [54.5, 5.9, 6.6, 5.8],
    [57.5, 5.3, 5.9, 5.4],
    [60, 4.9, 5.5, 5.15],
    [62.3, 4.5, 5.15, 4.6],
    [64.0, 3.8, 4.45, 3.75],
    [65.3, 2.9, 3.45, 2.8],
    [66.1, 1.9, 2.3, 1.85],
    [66.6, 0.9, 1.1, 1.0],
    [66.8, 0.15, 0.15, 0.15],
  ];
  const LTOT = 66.8;
  const LB0 = 6.0;   // ここまでは骨盤フレーム
  const LB1 = 42.6;  // 胸フレーム（首の付け根）
  const LN1 = 58.0;  // ここから頭フレーム（剛体）
  const NODE_L = [0, 0.3, 0.8, 1.6, 2.7, 4.1, 5.8, 7.8, 10.1, 12.7, 15.5, 18.5, 21.6, 24.8, 28.0, 31.2, 34.3, 37.3, 40.1, 42.6, 44.2,
    45.5, 47.3, 49.1, 50.9, 52.7, 54.5, 56.3, 58.0, 59.4, 60.7, 61.9, 63.0, 64.0, 64.8, 65.5, 66.0, 66.4, 66.65, 66.8];
  const NB = NODE_L.length;
  const SEG = 44, NU = SEG + 1;
  const STRIDE = 11; // pos3 nrm3 uv2 axis3

  // 単調3次補間（オーバーシュートしない）
  function makeInterp(keys, col) {
    const n = keys.length, xs = keys.map((k) => k[0]), ys = keys.map((k) => k[col]);
    const d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return function (x) {
      if (x <= xs[0]) return ys[0];
      if (x >= xs[n - 1]) return ys[n - 1];
      let i = 0;
      while (x > xs[i + 1]) i++;
      const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
    };
  }
  const fRF = makeInterp(KEYS, 1), fRB = makeInterp(KEYS, 2), fRW = makeInterp(KEYS, 3);
  const RF = new Float32Array(NB), RB = new Float32Array(NB), RW = new Float32Array(NB);
  const W_BODY = new Float32Array(NB), W_CHEST = new Float32Array(NB), W_JIG = new Float32Array(NB), W_NECK = new Float32Array(NB);
  for (let i = 0; i < NB; i++) {
    const L = NODE_L[i];
    RF[i] = fRF(L); RB[i] = fRB(L); RW[i] = fRW(L);
    W_BODY[i] = A.smooth(52, 40, L) * A.smooth(0, 5, L);
    W_CHEST[i] = Math.exp(-Math.pow((L - 30) / 11, 2));
    W_JIG[i] = Math.exp(-Math.pow((L - 13) / 9, 2));
    W_NECK[i] = A.smooth(43, 48, L) * A.smooth(60, 55, L);
  }
  const CS = new Float32Array(NU), SN = new Float32Array(NU);
  for (let j = 0; j < NU; j++) { const th = -Math.PI + (TAU * j) / SEG; CS[j] = Math.cos(th); SN[j] = Math.sin(th); }

  // 小さなキー補間（線形）
  function kf(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) {
        const a = keys[i - 1], b = keys[i], u = (t - a[0]) / (b[0] - a[0]);
        const s = u * u * (3 - 2 * u);
        return a[1] + (b[1] - a[1]) * (0.5 * u + 0.5 * s);
      }
    }
    return keys[keys.length - 1][1];
  }
  const BK_UW = [[0, 1.25], [0.3, 0.98], [0.7, 0.62], [0.9, 0.36], [1, 0.1]];
  const BK_UH = [[0, 1.4], [0.3, 1.1], [0.7, 0.72], [0.9, 0.42], [1, 0.12]];
  const BK_LW = [[0, 1.15], [0.3, 0.9], [0.7, 0.56], [0.9, 0.3], [1, 0.08]];
  const BK_LH = [[0, 0.95], [0.3, 0.75], [0.7, 0.5], [0.9, 0.27], [1, 0.08]];
  const FL_C = [[0, 2.2], [0.12, 3.3], [0.35, 4.1], [0.6, 3.8], [0.85, 2.7], [0.96, 1.5], [1, 0.2]];
  const FL_T = [[0, 1.7], [0.12, 1.25], [0.35, 0.9], [0.7, 0.6], [1, 0.2]];
  const TL_W = [[0, 3.0], [0.3, 3.3], [0.7, 2.6], [1, 1.5]];
  const TL_T = [[0, 1.7], [0.3, 0.9], [1, 0.3]];
  const FLIP_LEN = 27.0, TAIL_LEN = 14.0, BEAK_U_LEN = 8.6, BEAK_L_LEN = 8.1;
  const BEAK_BASE_L = 63.6, HINGE_L = 61.8;
  const EYE_L = 61.9, EYE_S = 3.84, EYE_UP = 1.3, EYE_R = 1.1;
  const SHOULDER_L = 40.1;
  const toeF = (a) => {
    const t0 = Math.exp(-Math.pow((a + 0.8) / 0.21, 2)), t1 = Math.exp(-Math.pow(a / 0.21, 2)), t2 = Math.exp(-Math.pow((a - 0.8) / 0.21, 2));
    return Math.max(t0, t1 * 1.12, t2);
  };

  // ---- 部位レイアウト
  const PARTS = [
    { name: 'body', nu: NU, nv: NB, part: 0, wrap: true },
    { name: 'beakU', nu: 13, nv: 9, part: 1, wrap: true },
    { name: 'beakL', nu: 13, nv: 9, part: 1, wrap: true },
    { name: 'eyeL', nu: 13, nv: 7, part: 2, wrap: true },
    { name: 'eyeR', nu: 13, nv: 7, part: 2, wrap: true },
    { name: 'flipL', nu: 17, nv: 15, part: 3, wrap: true },
    { name: 'flipR', nu: 17, nv: 15, part: 3, wrap: true },
    { name: 'tail', nu: 13, nv: 9, part: 4, wrap: true },
    { name: 'legL', nu: 11, nv: 4, part: 5, wrap: true },
    { name: 'legR', nu: 11, nv: 4, part: 5, wrap: true },
    { name: 'footL', nu: 17, nv: 9, part: 5, wrap: true },
    { name: 'footR', nu: 17, nv: 9, part: 5, wrap: true },
  ];
  let vCount = 0, iCount = 0;
  const PM = {};
  for (const p of PARTS) {
    p.v0 = vCount; p.i0 = iCount;
    vCount += p.nu * p.nv;
    iCount += (p.nu - 1) * (p.nv - 1) * 6;
    p.ni = (p.nu - 1) * (p.nv - 1) * 6;
    PM[p.name] = p;
  }
  const INDICES = new Uint16Array(iCount);
  for (const p of PARTS) A.gridIndices(INDICES, p.i0, p.v0, p.nu, p.nv, false);
  // 描画グループ（part idごとに連続）
  const GROUPS = [];
  for (const p of PARTS) {
    const g = GROUPS[GROUPS.length - 1];
    if (g && g.part === p.part) g.count += p.ni;
    else GROUPS.push({ part: p.part, start: p.i0, count: p.ni });
  }

  // ---- 作業用
  const vS = [0, 0, 0], vT = [0, 0, 0], vF = [0, 0, 0], tq = [0, 0, 0, 1], tq2 = [0, 0, 0, 1], tq3 = [0, 0, 0, 1];
  const X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0];
  const nodeC = new Float32Array(NB * 3);

  function put(buf, o, x, y, z, u, v, ax, ay, az) {
    buf[o] = x; buf[o + 1] = y; buf[o + 2] = z;
    buf[o + 6] = u; buf[o + 7] = v;
    buf[o + 8] = ax; buf[o + 9] = ay; buf[o + 10] = az;
  }
  // 法線の向きを基準点で確認して必要なら反転
  function orient(buf, p, sampleIdx, rx, ry, rz) {
    const o = (p.v0 + sampleIdx) * STRIDE;
    const d = (buf[o] - rx) * buf[o + 3] + (buf[o + 1] - ry) * buf[o + 4] + (buf[o + 2] - rz) * buf[o + 5];
    if (d < 0) {
      const e = (p.v0 + p.nu * p.nv) * STRIDE;
      for (let k = p.v0 * STRIDE; k < e; k += STRIDE) { buf[k + 3] = -buf[k + 3]; buf[k + 4] = -buf[k + 4]; buf[k + 5] = -buf[k + 5]; }
    }
  }

  function defaultPose() {
    return {
      scale: 0.0108,           // m / cm
      root: [0, 0.05, 0],      // 体の底（尾の付け根側のキャップ）ワールド座標
      qRoot: [0, 0, 0, 1],
      qChest: [0, 0, 0, 1],
      qHead: [0, 0, 0, 1],
      neckExt: 1.0,
      breath: 0, puff: 0, squash: 0,
      molt: 0, shed: 0,        // 換羽: ふくらみ 0..1 / 古い羽が抜けた割合 0..1（shaders.js の moltOrd と同じ模様）
      bulgeL: -10, bulgeAmp: 0,
      jigS: 0, jigT: 0,
      beakOpen: 0,
      flip: [{ a: 0.2, b: 0, c: 0.15, d: 0, flex: 0 }, { a: 0.2, b: 0, c: 0.15, d: 0, flex: 0 }],
      foot: [{ pos: [0.055, 0, 0.01], q: [0, 0, 0, 1] }, { pos: [-0.055, 0, 0.01], q: [0, 0, 0, 1] }],
      tailAng: -2.25, tailWag: 0,
      out: {
        head: [0, 0, 0], beakTip: [0, 0, 0], mouth: [0, 0, 0], chest: [0, 0, 0], belly: [0, 0, 0],
        shoulder: [[0, 0, 0], [0, 0, 0]], neckBase: [0, 0, 0], headT: [0, 0, 1], headF: [0, -1, 0], headS: [1, 0, 0],
        rootS: [1, 0, 0], rootT: [0, 1, 0], rootF: [0, 0, 1], tailTip: [0, 0, 0],
      },
    };
  }

  // ---- メッシュ構築
  function build(P, buf) {
    const s = P.scale, out = P.out;
    const body = PM.body;
    let cx = P.root[0], cy = P.root[1], cz = P.root[2];
    let pTx = 0, pTy = 1, pTz = 0;
    let shS = [1, 0, 0], shT = [0, 1, 0], shF = [0, 0, 1], shC = [0, 0, 0], shRw = 9;
    const neckThin = Math.pow(P.neckExt, -0.4);
    for (let i = 0; i < NB; i++) {
      const L = NODE_L[i];
      let q;
      if (L <= LB0) q = P.qRoot;
      else if (L < LB1) q = Q.slerp(tq, P.qRoot, P.qChest, ease((L - LB0) / (LB1 - LB0)));
      else if (L < LN1) q = Q.slerp(tq, P.qChest, P.qHead, ease((L - LB1) / (LN1 - LB1)));
      else q = P.qHead;
      Q.rot(vS, q, 1, 0, 0); Q.rot(vT, q, 0, 1, 0); Q.rot(vF, q, 0, 0, 1);
      if (i > 0) {
        let dL = L - NODE_L[i - 1];
        const Lm = (L + NODE_L[i - 1]) * 0.5;
        if (Lm > LB1 - 2.5 && Lm < LN1 + 0.5) dL *= P.neckExt;
        let mx = pTx + vT[0], my = pTy + vT[1], mz = pTz + vT[2];
        const ml = Math.hypot(mx, my, mz) || 1;
        cx += (mx / ml) * dL * s; cy += (my / ml) * dL * s; cz += (mz / ml) * dL * s;
      }
      pTx = vT[0]; pTy = vT[1]; pTz = vT[2];
      nodeC[i * 3] = cx; nodeC[i * 3 + 1] = cy; nodeC[i * 3 + 2] = cz;
      let rf = RF[i], rb = RB[i], rw = RW[i];
      const wb = W_BODY[i], wc = W_CHEST[i], wn = W_NECK[i];
      const br = P.breath;
      rf *= 1 + br * 0.022 * wc; rw *= 1 + br * 0.014 * wc; rb *= 1 + br * 0.008 * wc;
      const pf = 1 + P.puff * (0.075 * wb + 0.05 * (1 - wb));
      rf *= pf; rb *= pf; rw *= pf;
      if (P.squash) { rf *= 1 - 0.24 * P.squash * wb; rw *= 1 + 0.13 * P.squash * wb; }
      if (wn > 0) { const k = lerp(1, neckThin, wn); rf *= k; rb *= k; rw *= k; }
      if (P.bulgeAmp > 0.001) {
        const g = P.bulgeAmp * Math.exp(-Math.pow((L - P.bulgeL) / 2.4, 2));
        rf *= 1 + g * 0.42; rw *= 1 + g * 0.3; rb *= 1 + g * 0.1;
      }
      const jw = W_JIG[i];
      const ccx = cx + (vS[0] * P.jigS + vT[0] * P.jigT) * jw;
      const ccy = cy + (vS[1] * P.jigS + vT[1] * P.jigT) * jw;
      const ccz = cz + (vS[2] * P.jigS + vT[2] * P.jigT) * jw;
      const v = L / LTOT;
      const mA = P.molt > 0.001 ? P.molt * (1 - A.smooth(0.86, 0.95, v)) * A.smooth(0.0, 0.07, v) : 0;
      const mTh = P.shed * 1.1 - 0.05;
      let o = (body.v0 + i * NU) * STRIDE;
      for (let j = 0; j < NU; j++, o += STRIDE) {
        const cs = CS[j], sn = SN[j];
        let f = (cs > 0 ? rf : rb) * cs * s, w = rw * sn * s;
        if (mA > 0) {
          const u = j / SEG;
          const k = 0.5 + 0.20 * Math.sin(TAU * 2 * u + 7.0 * v + 0.7) + 0.16 * Math.sin(TAU * 3 * u - 11.0 * v + 2.1) + 0.10 * Math.sin(TAU * 5 * u + 23.0 * v + 4.2);
          const od = A.smooth(mTh - 0.05, mTh + 0.05, 0.6 * k + 0.4 * v);
          const lump = 0.5 + 0.5 * Math.sin(TAU * 7 * u + 31 * v) * Math.sin(TAU * 4 * u - 47 * v + 1.3);
          const mf = 1 + mA * (od * (0.09 + 0.07 * lump) + 0.012);
          f *= mf; w *= mf;
        }
        buf[o] = ccx + vF[0] * f + vS[0] * w;
        buf[o + 1] = ccy + vF[1] * f + vS[1] * w;
        buf[o + 2] = ccz + vF[2] * f + vS[2] * w;
        buf[o + 6] = j / SEG; buf[o + 7] = v;
        buf[o + 8] = vT[0]; buf[o + 9] = vT[1]; buf[o + 10] = vT[2];
      }
      if (Math.abs(L - SHOULDER_L) < 0.01) {
        shS = [vS[0], vS[1], vS[2]]; shT = [vT[0], vT[1], vT[2]]; shF = [vF[0], vF[1], vF[2]];
        shC = [cx, cy, cz]; shRw = rw; Q.copy(tq3, q);
      }
      if (Math.abs(L - 28.0) < 0.01) { out.chest[0] = cx + vF[0] * rf * s; out.chest[1] = cy + vF[1] * rf * s; out.chest[2] = cz + vF[2] * rf * s; }
      if (Math.abs(L - 15.5) < 0.01) { out.belly[0] = cx; out.belly[1] = cy; out.belly[2] = cz; }
      if (Math.abs(L - LB1) < 0.01) { out.neckBase[0] = cx; out.neckBase[1] = cy; out.neckBase[2] = cz; }
    }
    A.gridNormals(buf, STRIDE, body.v0, NU, NB, true, false);
    {
      const mid = 12;
      orient(buf, body, mid * NU + 3, nodeC[mid * 3], nodeC[mid * 3 + 1], nodeC[mid * 3 + 2]);
    }
    const shQ = [tq3[0], tq3[1], tq3[2], tq3[3]];

    // ---- 根元フレーム
    Q.rot(vS, P.qRoot, 1, 0, 0); Q.rot(vT, P.qRoot, 0, 1, 0); Q.rot(vF, P.qRoot, 0, 0, 1);
    const rS = [vS[0], vS[1], vS[2]], rT = [vT[0], vT[1], vT[2]], rF = [vF[0], vF[1], vF[2]];
    out.rootS = rS; out.rootT = rT; out.rootF = rF;

    // ---- 頭フレーム
    const iH = NODE_L.indexOf(LN1);
    const hx = nodeC[iH * 3], hy = nodeC[iH * 3 + 1], hz = nodeC[iH * 3 + 2];
    Q.rot(vS, P.qHead, 1, 0, 0); Q.rot(vT, P.qHead, 0, 1, 0); Q.rot(vF, P.qHead, 0, 0, 1);
    const hS = [vS[0], vS[1], vS[2]], hT = [vT[0], vT[1], vT[2]], hF = [vF[0], vF[1], vF[2]];
    out.headS = hS; out.headT = hT; out.headF = hF;
    const hp = (L, sOff, fOff, o3) => {
      const d = (L - LN1) * s;
      o3[0] = hx + hT[0] * d + hS[0] * sOff * s + hF[0] * fOff * s;
      o3[1] = hy + hT[1] * d + hS[1] * sOff * s + hF[1] * fOff * s;
      o3[2] = hz + hT[2] * d + hS[2] * sOff * s + hF[2] * fOff * s;
      return o3;
    };
    hp(60.5, 0, 0, out.head);

    // ---- くちばし（上下）
    const hinge = hp(HINGE_L, 0, 0.5, [0, 0, 0]);
    for (let m = 0; m < 2; m++) {
      const part = m === 0 ? PM.beakU : PM.beakL;
      const ang = m === 0 ? -P.beakOpen * 0.22 : P.beakOpen;
      Q.axis(tq2, 1, 0, 0, ang); Q.mul(tq, P.qHead, tq2);
      Q.rot(X, tq, 1, 0, 0); Q.rot(Y, tq, 0, 1, 0); Q.rot(Z, tq, 0, 0, 1);
      const len = m === 0 ? BEAK_U_LEN : BEAK_L_LEN;
      const base = BEAK_BASE_L - HINGE_L;
      for (let k = 0; k < part.nv; k++) {
        const t = k / (part.nv - 1);
        const along = (base + t * len) * s;
        let w, h, droop;
        if (m === 0) { w = kf(BK_UW, t); h = kf(BK_UH, t); droop = -0.5 + 0.2 + 1.0 * t * t * t; }
        else { w = kf(BK_LW, t); h = kf(BK_LH, t); droop = -0.5 + 0.34 + 0.25 * t * t; }
        const bx = hinge[0] + Y[0] * along + Z[0] * droop * s, by = hinge[1] + Y[1] * along + Z[1] * droop * s, bz = hinge[2] + Y[2] * along + Z[2] * droop * s;
        for (let j = 0; j < part.nu; j++) {
          const ph = (TAU * j) / (part.nu - 1), c = Math.cos(ph), sn = Math.sin(ph);
          let zz;
          if (m === 0) zz = sn > 0 ? -h * sn : -h * 0.14 * sn;   // 上: ドームは背側(-F)
          else zz = sn > 0 ? -h * 0.14 * sn : -h * sn;           // 下: ドームはあご側(+F)
          const xx = w * c * (1 - 0.12 * Math.abs(sn));
          const o = (part.v0 + k * part.nu + j) * STRIDE;
          put(buf, o, bx + X[0] * xx * s + Z[0] * zz * s, by + X[1] * xx * s + Z[1] * zz * s, bz + X[2] * xx * s + Z[2] * zz * s,
            j / (part.nu - 1), t + (m ? 2 : 0), Y[0], Y[1], Y[2]);
        }
        if (k === part.nv - 1 && m === 0) { out.beakTip[0] = bx; out.beakTip[1] = by; out.beakTip[2] = bz; }
        if (k === 5 && m === 1) { out.mouth[0] = bx; out.mouth[1] = by; out.mouth[2] = bz; }
      }
      A.gridNormals(buf, STRIDE, part.v0, part.nu, part.nv, true, false);
      const mid = 4;
      const cxm = hinge[0] + Y[0] * (base + 0.5 * len) * s, cym = hinge[1] + Y[1] * (base + 0.5 * len) * s, czm = hinge[2] + Y[2] * (base + 0.5 * len) * s;
      // 上あごは背側、下あごはあご側の頂点で向きを確認
      const sj = m === 0 ? 3 : 9;
      const zoff = m === 0 ? 0.0 : 0.0;
      orient(buf, part, mid * part.nu + sj, cxm + Z[0] * zoff, cym + Z[1] * zoff, czm + Z[2] * zoff);
    }

    // ---- 目（左右）
    for (let m = 0; m < 2; m++) {
      const part = m === 0 ? PM.eyeL : PM.eyeR;
      const sg = m === 0 ? 1 : -1;
      const ec = hp(EYE_L, sg * EYE_S, -EYE_UP, [0, 0, 0]);
      let ax = hS[0] * sg + hT[0] * 0.48 - hF[0] * 0.1, ay = hS[1] * sg + hT[1] * 0.48 - hF[1] * 0.1, az = hS[2] * sg + hT[2] * 0.48 - hF[2] * 0.1;
      let l = Math.hypot(ax, ay, az); ax /= l; ay /= l; az /= l;
      let d = hT[0] * ax + hT[1] * ay + hT[2] * az;
      let ux = hT[0] - ax * d, uy = hT[1] - ay * d, uz = hT[2] - az * d;
      l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
      // V = 頭頂方向(-F)に近い向き
      d = hF[0] * ax + hF[1] * ay + hF[2] * az;
      let wx = -(hF[0] - ax * d), wy = -(hF[1] - ay * d), wz = -(hF[2] - az * d);
      l = Math.hypot(wx, wy, wz); wx /= l; wy /= l; wz /= l;
      const R = EYE_R * s;
      for (let k = 0; k < part.nv; k++) {
        const al = (k / (part.nv - 1)) * 1.75, ca = Math.cos(al), sa = Math.sin(al);
        for (let j = 0; j < part.nu; j++) {
          const ph = (TAU * j) / (part.nu - 1), c = Math.cos(ph), sn = Math.sin(ph);
          const o = (part.v0 + k * part.nu + j) * STRIDE;
          const dx = ca * ax + sa * (c * ux + sn * wx), dy = ca * ay + sa * (c * uy + sn * wy), dz = ca * az + sa * (c * uz + sn * wz);
          // uv: 目のローカル平面座標 (前方向, 上方向) を -1..1 で
          put(buf, o, ec[0] + dx * R, ec[1] + dy * R, ec[2] + dz * R, sa * c, sa * sn, ax, ay, az);
          buf[o + 3] = dx; buf[o + 4] = dy; buf[o + 5] = dz;
        }
      }
    }

    // ---- 翼（フリッパー）
    for (let m = 0; m < 2; m++) {
      const part = m === 0 ? PM.flipL : PM.flipR;
      const sg = m === 0 ? 1 : -1;
      const fp = P.flip[m];
      const sx = shC[0] + shS[0] * sg * shRw * 0.86 * s - shF[0] * 1.3 * s;
      const sy = shC[1] + shS[1] * sg * shRw * 0.86 * s - shF[1] * 1.3 * s;
      const sz = shC[2] + shS[2] * sg * shRw * 0.86 * s - shF[2] * 1.3 * s;
      out.shoulder[m][0] = sx; out.shoulder[m][1] = sy; out.shoulder[m][2] = sz;
      // q = qSh * Ry(-sg*b) * Rz(sg*a) * Rx(c) * Ry(sg*d)
      Q.axis(tq2, 0, 1, 0, -sg * fp.b); Q.mul(tq, shQ, tq2);
      Q.axis(tq2, 0, 0, 1, sg * fp.a); Q.mul(tq, tq, tq2);
      Q.axis(tq2, 1, 0, 0, fp.c); Q.mul(tq, tq, tq2);
      Q.axis(tq2, 0, 1, 0, sg * fp.d); Q.mul(tq, tq, tq2);
      Q.rot(X, tq, 1, 0, 0); Q.rot(Y, tq, 0, 1, 0); Q.rot(Z, tq, 0, 0, 1);
      for (let k = 0; k < part.nv; k++) {
        const t = k / (part.nv - 1);
        const c = kf(FL_C, t), th = kf(FL_T, t);
        const zc = 0.6 - 5.2 * Math.pow(t, 1.7);
        const fl = t > 0.35 ? Math.pow((t - 0.35) / 0.65, 2) * fp.flex * FLIP_LEN : 0;
        const yy = -FLIP_LEN * t;
        for (let j = 0; j < part.nu; j++) {
          const ph = (TAU * j) / (part.nu - 1), cph = Math.cos(ph), sph = Math.sin(ph);
          const lx = sg * (th * sph * (0.58 + 0.42 * cph) + fl), lz = zc + c * cph;
          const o = (part.v0 + k * part.nu + j) * STRIDE;
          put(buf, o,
            sx + (X[0] * lx + Y[0] * yy + Z[0] * lz) * s,
            sy + (X[1] * lx + Y[1] * yy + Z[1] * lz) * s,
            sz + (X[2] * lx + Y[2] * yy + Z[2] * lz) * s,
            (j / (part.nu - 1)) * 0.5, t, -Y[0], -Y[1], -Y[2]);
        }
      }
      A.gridNormals(buf, STRIDE, part.v0, part.nu, part.nv, true, false);
      const mid = 6, tm = mid / (part.nv - 1);
      const zc = 0.6 - 5.2 * Math.pow(tm, 1.7), yy = -FLIP_LEN * tm;
      orient(buf, part, mid * part.nu + 4,
        sx + (Y[0] * yy + Z[0] * zc) * s, sy + (Y[1] * yy + Z[1] * zc) * s, sz + (Y[2] * yy + Z[2] * zc) * s);
    }

    // ---- 尾
    {
      const part = PM.tail;
      const tb = 2.4;
      const bx = P.root[0] + (rT[0] * tb - rF[0] * 4.6) * s, by = P.root[1] + (rT[1] * tb - rF[1] * 4.6) * s, bz = P.root[2] + (rT[2] * tb - rF[2] * 4.6) * s;
      Q.axis(tq2, 1, 0, 0, P.tailAng); Q.mul(tq, P.qRoot, tq2);
      Q.axis(tq2, 0, 0, 1, P.tailWag); Q.mul(tq, tq, tq2);
      Q.rot(X, tq, 1, 0, 0); Q.rot(Y, tq, 0, 1, 0); Q.rot(Z, tq, 0, 0, 1);
      for (let k = 0; k < part.nv; k++) {
        const t = k / (part.nv - 1);
        const w = kf(TL_W, t), th = kf(TL_T, t);
        const yy = TAIL_LEN * t;
        for (let j = 0; j < part.nu; j++) {
          const ph = (TAU * j) / (part.nu - 1);
          const lx = w * Math.cos(ph), lz = th * Math.sin(ph);
          const o = (part.v0 + k * part.nu + j) * STRIDE;
          put(buf, o, bx + (X[0] * lx + Y[0] * yy + Z[0] * lz) * s, by + (X[1] * lx + Y[1] * yy + Z[1] * lz) * s, bz + (X[2] * lx + Y[2] * yy + Z[2] * lz) * s,
            0.5 + 0.5 * (j / (part.nu - 1)), t, Y[0], Y[1], Y[2]);
        }
      }
      out.tailTip[0] = bx + Y[0] * TAIL_LEN * s; out.tailTip[1] = by + Y[1] * TAIL_LEN * s; out.tailTip[2] = bz + Y[2] * TAIL_LEN * s;
      A.gridNormals(buf, STRIDE, part.v0, part.nu, part.nv, true, false);
      orient(buf, part, 4 * part.nu + 3, bx + Y[0] * TAIL_LEN * 0.5 * s, by + Y[1] * TAIL_LEN * 0.5 * s, bz + Y[2] * TAIL_LEN * 0.5 * s);
    }

    // ---- 脚と足
    for (let m = 0; m < 2; m++) {
      const sg = m === 0 ? 1 : -1;
      const ft = P.foot[m];
      Q.rot(X, ft.q, 1, 0, 0); Q.rot(Y, ft.q, 0, 1, 0); Q.rot(Z, ft.q, 0, 0, 1);
      const fx = ft.pos[0], fy = ft.pos[1], fz = ft.pos[2];
      const foot = m === 0 ? PM.footL : PM.footR;
      for (let k = 0; k < foot.nv; k++) {
        const r = k === 0 ? -1 : (k - 1) / (foot.nv - 2);
        for (let j = 0; j < foot.nu; j++) {
          const jj = j === foot.nu - 1 ? 0 : j;
          let a, top;
          if (jj <= 8) { a = -1 + jj / 4; top = true; } else { a = 1 - (jj - 8) / 4; top = false; }
          let lx, ly, lz, u;
          if (r < 0) { lx = 0; ly = 0.45; lz = -1.7; }
          else {
            const al = a * 0.6, tf = toeF(a);
            const len = 6.9 + 2.7 * tf;
            const rho = 1.5 + r * (len - 1.5);
            lx = Math.sin(al) * rho; lz = Math.cos(al) * rho - 1.5;
            if (top) {
              const edge = 1 - Math.pow(Math.abs(a), 6);
              ly = 0.28 + ((0.2 + 1.0 * tf) * (1 - 0.62 * r) + 1.5 * Math.exp(-Math.pow(rho - 1.5, 2) / 3.2) * (1 - Math.abs(a) * 0.35)) * edge;
            } else ly = 0.0;
          }
          u = top ? (a + 1) * 0.5 : 1 + (a + 1) * 0.5;
          lx *= sg;
          const o = (foot.v0 + k * foot.nu + j) * STRIDE;
          put(buf, o, fx + (X[0] * lx + Y[0] * ly + Z[0] * lz) * s, fy + (X[1] * lx + Y[1] * ly + Z[1] * lz) * s, fz + (X[2] * lx + Y[2] * ly + Z[2] * lz) * s,
            u, Math.max(r, 0), Z[0], Z[1], Z[2]);
        }
      }
      A.gridNormals(buf, STRIDE, foot.v0, foot.nu, foot.nv, true, false);
      orient(buf, foot, 5 * foot.nu + 4, fx + Z[0] * 3 * s, fy + Z[1] * 3 * s, fz + Z[2] * 3 * s);
      // 脚（足首→腰）
      const leg = m === 0 ? PM.legL : PM.legR;
      const ax = fx + (Y[0] * 0.9 - Z[0] * 0.4) * s, ay = fy + (Y[1] * 0.9 - Z[1] * 0.4) * s, az = fz + (Y[2] * 0.9 - Z[2] * 0.4) * s;
      const hxp = P.root[0] + (rS[0] * sg * 5.2 + rT[0] * 4.0 + rF[0] * 1.5) * s;
      const hyp = P.root[1] + (rS[1] * sg * 5.2 + rT[1] * 4.0 + rF[1] * 1.5) * s;
      const hzp = P.root[2] + (rS[2] * sg * 5.2 + rT[2] * 4.0 + rF[2] * 1.5) * s;
      let dx = hxp - ax, dy = hyp - ay, dz = hzp - az;
      let l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      // 直交2軸
      let px = dy * rF[2] - dz * rF[1], py = dz * rF[0] - dx * rF[2], pz = dx * rF[1] - dy * rF[0];
      let pl = Math.hypot(px, py, pz);
      if (pl < 1e-4) { px = rS[0]; py = rS[1]; pz = rS[2]; pl = 1; }
      px /= pl; py /= pl; pz /= pl;
      const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px;
      for (let k = 0; k < leg.nv; k++) {
        const t = k / (leg.nv - 1);
        const rad = lerp(2.0, 3.6, t) * s;
        const bx = lerp(ax, hxp, t), by = lerp(ay, hyp, t), bz = lerp(az, hzp, t);
        for (let j = 0; j < leg.nu; j++) {
          const ph = (TAU * j) / (leg.nu - 1), c = Math.cos(ph) * rad, sn = Math.sin(ph) * rad;
          const o = (leg.v0 + k * leg.nu + j) * STRIDE;
          put(buf, o, bx + px * c + qx * sn, by + py * c + qy * sn, bz + pz * c + qz * sn, j / (leg.nu - 1), 2 + t, dx, dy, dz);
        }
      }
      A.gridNormals(buf, STRIDE, leg.v0, leg.nu, leg.nv, true, false);
      orient(buf, leg, leg.nu + 2, lerp(ax, hxp, 1 / 3), lerp(ay, hyp, 1 / 3), lerp(az, hzp, 1 / 3));
    }
  }

  A.PS = {
    KEYS, LTOT, LB0, LB1, LN1, NODE_L, NB, SEG, NU, STRIDE, PARTS, PM, INDICES, GROUPS,
    VCOUNT: vCount, ICOUNT: iCount, fRF, fRB, fRW,
    EYE_L, EYE_TH: Math.atan2(EYE_S, -EYE_UP), FLIP_LEN, TAIL_LEN,
    defaultPose, build, nodeC,
  };
})();
