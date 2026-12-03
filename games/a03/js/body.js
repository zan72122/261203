// body.js — ハムスター本体の造形（SDF → サーフェスネット）、骨ウェイト、毛色パターン、毛（ストランド）の生成
// 静止姿勢：四つ足で +Z を向く。単位はおよそ cm。左 = +X。
(function () {
  'use strict';
  var H = window.HAM, V = H.V;

  // 骨の番号
  var B = H.BONE = {
    pelvis: 0, belly: 1, chest: 2, head: 3, nose: 4, cheekL: 5, cheekR: 6, earL: 7, earR: 8,
    armL: 9, handL: 10, armR: 11, handR: 12, thighL: 13, footL: 14, thighR: 15, footR: 16, tail: 17, jaw: 18, COUNT: 19
  };
  // 各骨の回転中心（静止姿勢・モデル空間）
  var PIV = H.PIVOT = [];
  PIV[B.pelvis] = [0, 3.0, -3.0]; PIV[B.belly] = [0, 3.0, -0.8]; PIV[B.chest] = [0, 3.0, 1.6]; PIV[B.head] = [0, 3.3, 4.2];
  PIV[B.nose] = [0, 3.0, 7.4]; PIV[B.cheekL] = [0.95, 3.0, 6.6]; PIV[B.cheekR] = [-0.95, 3.0, 6.6];
  PIV[B.earL] = [1.62, 5.0, 4.7]; PIV[B.earR] = [-1.62, 5.0, 4.7];
  PIV[B.armL] = [1.8, 2.4, 2.9]; PIV[B.handL] = [2.0, 0.45, 4.5]; PIV[B.armR] = [-1.8, 2.4, 2.9]; PIV[B.handR] = [-2.0, 0.45, 4.5];
  PIV[B.thighL] = [2.0, 2.4, -2.8]; PIV[B.footL] = [2.4, 0.45, -1.7]; PIV[B.thighR] = [-2.0, 2.4, -2.8]; PIV[B.footR] = [-2.4, 0.45, -1.7];
  PIV[B.tail] = [0, 2.4, -6.2]; PIV[B.jaw] = [0, 2.5, 5.6];
  H.PARENT = [-1, 0, 1, 2, 3, 3, 3, 3, 3, 2, 2, 2, 2, 0, 0, 0, 0, 0, 3];

  // ---------- SDF プリミティブ ----------
  var prims = [];
  function ell(c, r, bone) { prims.push({ t: 0, c: c, r: r, b: bone, ir: [1 / r[0], 1 / r[1], 1 / r[2]], ir2: [1 / (r[0] * r[0]), 1 / (r[1] * r[1]), 1 / (r[2] * r[2])] }); }
  function cap(a, b, r, bone) { prims.push({ t: 1, a: a, ba: V.sub(b, a), r: r, b: bone, bb: V.dot(V.sub(b, a), V.sub(b, a)) }); }
  function mir(p) { return [-p[0], p[1], p[2]]; }

  ell([0, 3.05, -3.3], [3.2, 2.95, 3.2], B.pelvis);
  ell([0, 3.0, -0.3], [3.2, 2.9, 3.2], B.belly);
  ell([0, 3.0, 2.3], [2.85, 2.6, 2.6], B.chest);
  ell([0, 3.6, 5.0], [2.3, 2.25, 2.4], B.head);
  ell([0, 3.1, 6.9], [1.12, 1.05, 1.75], B.head);       // 鼻先へのびるマズル
  ell([0, 2.45, 6.3], [0.95, 0.7, 1.2], B.head);        // あご
  [1, -1].forEach(function (s) {
    var L = s > 0;
    ell([0.42 * s, 2.72, 8.0], [0.56, 0.52, 0.6], B.head);         // ひげ袋（ω の形）
    ell([1.2 * s, 2.85, 5.6], [1.1, 1.05, 1.4], B.head);            // 頬（ふだんは小さい）
    cap([1.9 * s, 2.3, 2.9], [2.1 * s, 1.0, 3.6], 0.82, L ? B.armL : B.armR);
    cap([2.1 * s, 1.0, 3.6], [2.0 * s, 0.5, 4.45], 0.52, L ? B.handL : B.handR);
    ell([2.15 * s, 2.15, -2.6], [1.5, 2.0, 2.1], L ? B.thighL : B.thighR);
    cap([2.4 * s, 1.1, -2.1], [2.4 * s, 0.5, -1.7], 0.6, L ? B.footL : B.footR);
  });
  cap([0, 2.5, -6.2], [0, 2.75, -7.0], 0.34, B.tail);

  var KS = 0.42; // なめらか結合の強さ
  var dtmp = new Float64Array(prims.length);
  function primDist(pr, x, y, z) {
    if (pr.t === 0) {
      var px = x - pr.c[0], py = y - pr.c[1], pz = z - pr.c[2];
      var k0 = Math.sqrt(px * px * pr.ir2[0] + py * py * pr.ir2[1] + pz * pz * pr.ir2[2]);
      var qx = px * pr.ir2[0], qy = py * pr.ir2[1], qz = pz * pr.ir2[2];
      var k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
      return k1 < 1e-6 ? -Math.min(pr.r[0], pr.r[1], pr.r[2]) : k0 * (k0 - 1) / k1;
    }
    var ax = x - pr.a[0], ay = y - pr.a[1], az = z - pr.a[2];
    var h = (ax * pr.ba[0] + ay * pr.ba[1] + az * pr.ba[2]) / pr.bb; h = h < 0 ? 0 : (h > 1 ? 1 : h);
    var dx = ax - pr.ba[0] * h, dy = ay - pr.ba[1] * h, dz = az - pr.ba[2] * h;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - pr.r;
  }
  function sdf(x, y, z) {
    var s = 0, m = 1e9;
    for (var i = 0; i < prims.length; i++) { var d = primDist(prims[i], x, y, z); dtmp[i] = d; if (d < m) m = d; }
    for (i = 0; i < prims.length; i++) s += Math.exp(-(dtmp[i] - m) / KS);
    return m - KS * Math.log(s);
  }
  function grad(x, y, z) {
    var e = 0.03;
    var gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    var l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    return [gx / l, gy / l, gz / l];
  }
  // 点から方向へ進んで表面を探す（内部から外へ）
  function castOut(o, d) {
    var t = 0;
    for (var i = 0; i < 80; i++) { var v = sdf(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v > -0.002) break; t += Math.max(0.01, -v * 0.8); }
    return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  }
  H.sdf = sdf; H.sdfGrad = grad; H.castOut = castOut;

  // ---------- 骨ウェイト ----------
  var KW = 0.75;
  function gauss3(x, y, z, c, r) {
    var a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2];
    return Math.exp(-(a * a + b * b + d * d));
  }
  function weightsAt(x, y, z) {
    var w = new Float64Array(B.COUNT), m = 1e9, i;
    for (i = 0; i < prims.length; i++) { var d = primDist(prims[i], x, y, z); dtmp[i] = d; if (d < m) m = d; }
    for (i = 0; i < prims.length; i++) w[prims[i].b] += Math.exp(-(dtmp[i] - m) / KW);
    // 重ね骨：頬・鼻・あご（頭の一部の領域を担当）
    function overlay(bone, g) {
      if (g < 0.003) return; if (g > 1) g = 1;
      var sum = 0; for (var k = 0; k < B.COUNT; k++) sum += w[k];
      for (k = 0; k < B.COUNT; k++) w[k] = w[k] / sum * (1 - g);
      w[bone] += g;
    }
    var hz = H.smooth(3.2, 4.6, z); // 頭側だけ
    var ym = H.smooth(4.05, 3.25, y) * H.smooth(0.25, 0.9, Math.abs(x)); // 目より下だけ・正中は動かさない
    if (x > 0) overlay(B.cheekL, 1.25 * hz * ym * gauss3(x, y, z, [1.9, 2.55, 5.2], [1.3, 1.25, 1.9]));
    else overlay(B.cheekR, 1.25 * hz * ym * gauss3(x, y, z, [-1.9, 2.55, 5.2], [1.3, 1.25, 1.9]));
    overlay(B.jaw, 0.9 * gauss3(x, y, z, [0, 2.0, 6.7], [1.0, 0.75, 1.3]));
    overlay(B.nose, 1.1 * gauss3(x, y, z, [0, 2.95, 8.5], [1.1, 0.95, 1.0]));
    // 上位4つ
    var idx = [0, 0, 0, 0], val = [0, 0, 0, 0];
    for (var k = 0; k < B.COUNT; k++) {
      var wv = w[k];
      for (var s = 0; s < 4; s++) if (wv > val[s]) { for (var q = 3; q > s; q--) { val[q] = val[q - 1]; idx[q] = idx[q - 1]; } val[s] = wv; idx[s] = k; break; }
    }
    var sum = val[0] + val[1] + val[2] + val[3];
    return { i: idx, w: [val[0] / sum, val[1] / sum, val[2] / sum, val[3] / sum] };
  }

  // ---------- サーフェスネット ----------
  function buildMesh(cell) {
    var ox = -4.4, oy = -0.7, oz = -8.0;
    var nx = Math.ceil(8.8 / cell) + 1, ny = Math.ceil(7.6 / cell) + 1, nz = Math.ceil(17.4 / cell) + 1;
    var f = new Float32Array(nx * ny * nz), i, j, k;
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) f[i + nx * (j + ny * k)] = sdf(ox + i * cell, oy + j * cell, oz + k * cell);
    var cv = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
    var pos = [];
    var EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    var cval = new Float32Array(8);
    for (k = 0; k < nz - 1; k++) for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
      var neg = 0;
      for (var c = 0; c < 8; c++) {
        var v = f[(i + (c & 1)) + nx * ((j + ((c >> 1) & 1)) + ny * (k + ((c >> 2) & 1)))];
        cval[c] = v; if (v < 0) neg++;
      }
      if (neg === 0 || neg === 8) continue;
      var sx = 0, sy = 0, sz = 0, n = 0;
      for (var e = 0; e < 12; e++) {
        var a = EDGES[e][0], b = EDGES[e][1], va = cval[a], vb = cval[b];
        if ((va < 0) === (vb < 0)) continue;
        var t = va / (va - vb);
        sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t; n++;
      }
      cv[i + (nx - 1) * (j + (ny - 1) * k)] = pos.length / 3;
      pos.push(ox + (i + sx / n) * cell, oy + (j + sy / n) * cell, oz + (k + sz / n) * cell);
    }
    function cidx(i, j, k) { return cv[i + (nx - 1) * (j + (ny - 1) * k)]; }
    var idx = [];
    function quad(a, b, c, d) { if (a < 0 || b < 0 || c < 0 || d < 0) return; idx.push(a, b, c, a, c, d); }
    for (k = 1; k < nz - 1; k++) for (j = 1; j < ny - 1; j++) for (i = 1; i < nx - 1; i++) {
      var v0 = f[i + nx * (j + ny * k)] < 0;
      if (v0 !== (f[i + 1 + nx * (j + ny * k)] < 0)) quad(cidx(i, j - 1, k - 1), cidx(i, j, k - 1), cidx(i, j, k), cidx(i, j - 1, k));
      if (v0 !== (f[i + nx * (j + 1 + ny * k)] < 0)) quad(cidx(i - 1, j, k - 1), cidx(i, j, k - 1), cidx(i, j, k), cidx(i - 1, j, k));
      if (v0 !== (f[i + nx * (j + ny * (k + 1))] < 0)) quad(cidx(i - 1, j - 1, k), cidx(i, j - 1, k), cidx(i, j, k), cidx(i - 1, j, k));
    }
    // 表面へ寄せて法線を求める
    var nv = pos.length / 3, nrm = new Float32Array(nv * 3);
    for (i = 0; i < nv; i++) {
      var x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      var g = grad(x, y, z), d = sdf(x, y, z);
      x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      g = grad(x, y, z); nrm[i * 3] = g[0]; nrm[i * 3 + 1] = g[1]; nrm[i * 3 + 2] = g[2];
    }
    // 面の向きを法線にそろえる
    for (i = 0; i < idx.length; i += 3) {
      var a3 = idx[i] * 3, b3 = idx[i + 1] * 3, c3 = idx[i + 2] * 3;
      var ux = pos[b3] - pos[a3], uy = pos[b3 + 1] - pos[a3 + 1], uz = pos[b3 + 2] - pos[a3 + 2];
      var wx = pos[c3] - pos[a3], wy = pos[c3 + 1] - pos[a3 + 1], wz = pos[c3 + 2] - pos[a3 + 2];
      var fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
      if (fx * nrm[a3] + fy * nrm[a3 + 1] + fz * nrm[a3 + 2] < 0) { var tmp = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = tmp; }
    }
    return { pos: new Float32Array(pos), nrm: nrm, idx: new Uint32Array(idx) };
  }

  // ---------- 目・鼻の位置（表面から求める） ----------
  var EYE_R = 0.6;
  function findFeatures() {
    var F = {};
    var hc = [0, 3.7, 5.3];
    [1, -1].forEach(function (s) {
      var d = V.norm([0.7 * s, 0.3, 0.66]);
      var p = castOut(hc, d), n = grad(p[0], p[1], p[2]);
      F[s > 0 ? 'eyeL' : 'eyeR'] = V.sub(p, V.mul(n, EYE_R * 0.62));
    });
    var np = castOut([0, 3.12, 7.0], V.norm([0, 0.0, 1]));
    F.nose = np;
    F.mouth = castOut([0, 2.6, 7.0], V.norm([0, -0.55, 1]));
    F.eyeR_ = EYE_R;
    return F;
  }

  // ---------- 毛色パターン（ジャンガリアンハムスターの夏毛） ----------
  // 灰褐色の背・背中の黒い線・白いおなか・わき腹で白がせり上がる3つのアーチ。
  // 冬毛（ほぼ真っ白）への生え変わりは、毛ごとに持たせた「順番 wOrder」と「白くなる量 wAmt」でシェーダーが行う。
  function srgb(r, g, b) { return [r / 255, g / 255, b / 255]; }
  var C_DORS = srgb(124, 106, 92), C_DORS_D = srgb(92, 78, 68), C_DORS_L = srgb(162, 146, 128);
  var C_STRIPE = srgb(36, 30, 28), C_EDGE = srgb(66, 54, 46);
  var C_WHITE = srgb(252, 247, 238), C_CREAM = srgb(246, 232, 208);
  var C_TICK = srgb(92, 74, 60);
  var C_UNDER = srgb(86, 84, 92), C_UNDER_W = srgb(226, 220, 212);
  var C_PINK = srgb(236, 176, 170);
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function segDist2(py, pz, ay, az, by, bz) {
    var vy = by - ay, vz = bz - az, wy = py - ay, wz = pz - az;
    var t = (wy * vy + wz * vz) / (vy * vy + vz * vz); t = t < 0 ? 0 : (t > 1 ? 1 : t);
    var dy = wy - vy * t, dz = wz - vz * t; return [Math.sqrt(dy * dy + dz * dz), t];
  }
  // p: 静止姿勢の位置, n: 法線 → {tip, root, tick, len, lift, dens, white, wOrder, wAmt}
  function coat(p, n, F) {
    var x = p[0], y = p[1], z = p[2], ax = Math.abs(x);
    var n1 = H.fbm3(x * 0.9 + 3, y * 0.9, z * 0.9), n2 = H.noise3(x * 2.3, y * 2.3 + 9, z * 2.3);
    var head = H.smooth(3.6, 4.8, z);
    // 白い部分：おなか・のど・口まわり・足。わき腹では白が3つのアーチ（肩・わき腹・腰）になってせり上がる
    function bump(c, w) { var d = (z - c) / w; return Math.exp(-d * d); }
    var arch = Math.max(bump(2.3, 1.0), bump(-0.7, 1.15) * 1.1, bump(-3.8, 1.1));
    var yb = 1.7 + arch * 1.5 + (n1 - 0.5) * 0.55 + H.smooth(2.8, 4.6, z) * 1.3 - H.smooth(-4.8, -6.4, z) * 0.3;
    var white = H.smooth(yb + 0.3, yb - 0.3, y) * (1 - head);
    // 顔：ひたい・鼻すじ・目のまわりは灰褐色、マズルの横・頬の下・あごは白
    var yh = 2.95 + (n1 - 0.5) * 0.4 + H.smooth(6.6, 8.2, z) * 0.5;
    var wHead = H.smooth(yh + 0.3, yh - 0.3, y - ax * 0.08);
    white = Math.max(white, wHead * head);
    // 手足は白
    white = Math.max(white, H.smooth(1.7, 1.0, y));
    // 頬のうしろ（首のわき）の明るい三日月
    var side = H.smooth(1.0, 1.7, ax);
    var cres = segDist2(y, z, 4.0, 3.0, 2.4, 2.3);
    var crescent = H.smooth(0.7, 0.3, cres[0] + (n2 - 0.5) * 0.35) * side * H.smooth(4.4, 3.6, y);
    white = Math.max(white, crescent * 0.8);
    // 白との境目のすぐ上は、こげ茶のふちどり
    var eb = y - Math.max(yb * (1 - head) + yh * head, 1.35);
    var edge = H.smooth(0.0, 0.3, eb) * H.smooth(1.05, 0.4, eb) * side * (1 - head * 0.6);
    // 背中の黒い線（頭のてっぺんから尾のつけ根まで）と、ひたいの濃い色
    var upN = H.smooth(-0.3, 0.15, n[1]);
    var stripe = H.smooth(0.62, 0.2, ax + (n2 - 0.5) * 0.22) * upN * H.smooth(2.4, 3.4, y) * H.smooth(5.9, 4.4, z);
    var crown = H.smooth(1.25, 0.3, ax) * H.smooth(3.9, 4.7, z) * H.smooth(6.9, 5.6, z) * H.smooth(4.7, 5.4, y);
    // 灰褐色の濃淡：背の高いところは濃く、白に近いわき腹は明るい
    var hiBack = H.smooth(3.6, 5.4, y) * (1 - head * 0.5);
    var dors = mix3(C_DORS, C_DORS_D, H.clamp(hiBack * 0.75 + (n2 - 0.5) * 0.5, 0, 1));
    dors = mix3(dors, C_DORS_L, H.smooth(yb + 1.6, yb + 0.5, y) * 0.55 * (1 - head) + head * H.smooth(4.4, 3.3, y) * 0.4);
    dors = mix3(dors, C_EDGE, edge * 0.6);
    dors = mix3(dors, C_STRIPE, Math.max(stripe, crown * 0.45) * 0.92);
    var tip = mix3(dors, mix3(C_WHITE, C_CREAM, n2 * 0.6), white);
    var dark = (1 - white);
    var root = mix3(C_UNDER_W, C_UNDER, dark);
    var tick = dark * (0.4 + hiBack * 0.38 + stripe * 0.2);
    // 冬毛への生え変わり：おしり・わき腹から始まり、背中へ上がり、頭と背中の線が最後。むらを入れて「まだら」にする
    var up = H.smooth(yb + 0.2, 5.8, y) * (1 - head) + head * H.smooth(yh, 5.6, y);
    var wOrder = 0.05 + (0.36 - 0.12 * head) * up + 0.2 * H.smooth(-6.5, 4.0, z) + 0.4 * head;
    wOrder += (H.noise3(x * 0.55 + 31, y * 0.55 + 7, z * 0.55 + 13) - 0.5) * 0.62 + (n2 - 0.5) * 0.16;
    wOrder = H.clamp(Math.max(wOrder, stripe * 0.9, crown * 0.82), 0.03, 0.97);
    var wAmt = 1 - 0.6 * stripe - 0.25 * crown;      // 背中の線は冬もうっすら残る
    // 毛の長さ
    var len = 1.12 + H.smooth(-1, -5, z) * 0.22 + white * (1 - head) * 0.12;
    len = H.lerp(len, 0.62, head);
    len = H.lerp(len, 0.4, H.smooth(6.4, 7.6, z));
    len *= 0.35 + 0.65 * H.smooth(1.3, 2.4, y + H.smooth(4.0, 5.0, z) * 2.0); // 手足は短い
    // 目のまわり・鼻先は短い
    var de = Math.min(V.dist(p, F.eyeL), V.dist(p, F.eyeR));
    len *= 0.16 + 0.84 * H.smooth(EYE_R * 0.95, EYE_R * 2.4, de);
    var dn = V.dist(p, F.nose);
    len *= H.smooth(0.3, 1.5, dn) * 0.92 + 0.08;
    var dm = V.dist(p, [F.mouth[0], F.mouth[1] - 0.1, F.mouth[2] - 0.1]);
    len *= 0.5 + 0.5 * H.smooth(0.2, 0.9, dm);
    // 鼻先の地肌はピンク
    var pink = H.smooth(0.75, 0.3, dn);
    tip = mix3(tip, C_PINK, pink); root = mix3(root, C_PINK, pink * 0.8); wAmt *= 1 - pink;
    // 鼻の下のすじ（口もと）
    var phil = H.smooth(0.1, 0.03, ax) * H.smooth(F.nose[1] - 0.12, F.nose[1] - 0.3, y) * H.smooth(F.mouth[1] - 0.5, F.mouth[1] - 0.1, y) * H.smooth(7.0, 7.6, z);
    tip = mix3(tip, srgb(150, 96, 92), phil * 0.8); root = mix3(root, srgb(120, 70, 70), phil); len *= 1 - phil * 0.6; wAmt *= 1 - phil;
    // 目のふちは少し暗い
    var rim = H.smooth(EYE_R * 1.5, EYE_R * 1.0, de);
    tip = mix3(tip, mix3(C_TICK, tip, white * 0.6 + 0.25), rim * 0.55);
    var lift = 0.62 - head * 0.12 + white * (1 - head) * 0.2;
    var dens = 1.0 + head * 2.4 + H.smooth(1.6, 0.8, y) * 0.8;
    // 頬袋は大きくのびるので、毛を多めに生やしておく
    dens += 4.0 * H.smooth(3.2, 4.6, z) * H.smooth(4.05, 3.25, y) * gauss3(ax, y, z, [1.9, 2.55, 5.2], [1.3, 1.25, 1.9]);
    // 首すじ〜肩のくぼみ：腕を動かすと開いて地肌が見えやすいので、毛を多めに植える
    dens += 3.0 * gauss3(ax, y, z, [2.1, 2.5, 3.7], [1.1, 1.5, 1.3]);
    return { tip: tip, root: root, tick: tick, len: len, lift: lift, dens: dens, white: white, wOrder: wOrder, wAmt: wAmt };
  }

  // 毛の流れ（鼻先から後ろへ、わき腹は少し下へ、足は下へ）
  function flow(p, n, rng) {
    var x = p[0], y = p[1], z = p[2];
    var f = V.norm([x * 1.0, (y - 3.3) * 0.7, z - 9.6]);
    var sideDown = H.smooth(1.2, 3.0, Math.abs(x)) * 0.38;
    f[1] -= sideDown;
    var limb = H.smooth(1.9, 0.9, y);
    f = V.lerp(f, [0, -0.9, 0.35], limb);
    var d = V.dot(f, n), t = [f[0] - n[0] * d, f[1] - n[1] * d, f[2] - n[2] * d];
    var l = V.len(t);
    if (l < 0.2) { var g = [0, -1, 0]; d = V.dot(g, n); var t2 = [g[0] - n[0] * d, g[1] - n[1] * d, g[2] - n[2] * d]; t = V.lerp(t2, t, l / 0.2); l = V.len(t); if (l < 1e-4) { t = [1, 0, 0]; l = 1; } }
    return [t[0] / l, t[1] / l, t[2] / l];
  }

  // ---------- 耳（薄いお椀形の膜） ----------
  function buildEar(side) {
    var NU = 10, NV = 22, pos = [], nrm = [], idx = [], uv = [];
    function P(r, a) {
      var s = Math.sin(a) * r, t = -Math.cos(a) * r;          // t=-1 がつけ根側
      var w = 0.5 + 0.5 * H.smooth(-1.0, -0.1, t);
      var x = s * 1.02 * w, y = (t + 0.86) * 1.06;
      var zc = -0.42 * Math.pow(Math.max(0, 1 - r * r), 0.7) - 0.1 * (1 - t) * 0.5;
      return [x, y, zc];
    }
    for (var i = 0; i <= NU; i++) for (var j = 0; j <= NV; j++) {
      var r = i / NU, a = j / NV * 6.2831853;
      var p = P(r, a); pos.push(p[0], p[1], p[2]); uv.push(r, a);
    }
    for (i = 0; i < NU; i++) for (j = 0; j < NV; j++) { var a0 = i * (NV + 1) + j, b0 = a0 + NV + 1; idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); }
    // 法線（数値微分）
    for (i = 0; i <= NU; i++) for (j = 0; j <= NV; j++) {
      r = Math.max(0.02, i / NU); a = j / NV * 6.2831853;
      var p0 = P(r, a), pr = P(r + 0.02, a), pa = P(r, a + 0.02);
      var nn = V.norm(V.cross(V.sub(pa, p0), V.sub(pr, p0)));
      if (nn[2] < 0) nn = V.mul(nn, -1); // 表（くぼんだ側）が +Z
      nrm.push(nn[0], nn[1], nn[2]);
    }
    // 頭への取りつけ（外向き・やや後ろ倒し）
    var q = H.Q.mul(H.Q.axis(0, 1, 0, side * 0.72), H.Q.mul(H.Q.axis(0, 0, 1, -side * 0.42), H.Q.axis(1, 0, 0, -0.3)));
    var base = PIV[side > 0 ? B.earL : B.earR];
    var out = { pos: [], nrm: [], idx: idx, uv: uv, edge: [] };
    for (i = 0; i < pos.length; i += 3) {
      var pp = H.Q.rot(q, [pos[i], pos[i + 1] - 0.12, pos[i + 2]]), nq = H.Q.rot(q, [nrm[i], nrm[i + 1], nrm[i + 2]]);
      out.pos.push(pp[0] + base[0], pp[1] + base[1], pp[2] + base[2]); out.nrm.push(nq[0], nq[1], nq[2]);
    }
    return out;
  }

  // ---------- 手足（ピンクの小さな指） ----------
  function capsuleMesh(a, b, r, seg) {
    var sp = H.sphere(seg || 8, 6), m = { pos: [], nrm: [], idx: [] };
    var d = V.sub(b, a), l = V.len(d), q = H.Q.fromTo([0, 1, 0], V.norm(d));
    H.meshAppend(m, sp, function (p, n) {
      var pp = [p[0] * r, p[1] * r + (p[1] > 0 ? l : 0), p[2] * r];
      return [V.add(a, H.Q.rot(q, pp)), H.Q.rot(q, n)];
    });
    return m;
  }
  function ellMesh(c, r, seg) {
    var sp = H.sphere(seg || 10, 8), m = { pos: [], nrm: [], idx: [] };
    H.meshAppend(m, sp, function (p, n) { return [[c[0] + p[0] * r[0], c[1] + p[1] * r[1], c[2] + p[2] * r[2]], V.norm([n[0] / r[0], n[1] / r[1], n[2] / r[2]])]; });
    return m;
  }
  // 手首を原点とした手（+Z が指先、-Y が手のひら側）
  function buildPaw(hind) {
    var m = { pos: [], nrm: [], idx: [] };
    var palmL = hind ? 0.95 : 0.42, palmW = hind ? 0.4 : 0.36;
    H.meshAppend(m, ellMesh([0, -0.1, palmL * 0.55], [palmW, 0.2, palmL * 0.72], 12));
    var nf = hind ? 5 : 4;
    for (var i = 0; i < nf; i++) {
      var u = (i / (nf - 1) - 0.5) * 2;
      var ang = u * (hind ? 0.42 : 0.5);
      var a = [u * palmW * 0.72, -0.1, palmL * 1.05 - Math.abs(u) * 0.12];
      var fl = (hind ? 0.42 : 0.4) * (1 - Math.abs(u) * 0.22);
      var mid = [a[0] + Math.sin(ang) * fl * 0.6, a[1] + 0.0, a[2] + Math.cos(ang) * fl * 0.6];
      var b = [a[0] + Math.sin(ang) * fl, a[1] - 0.11, a[2] + Math.cos(ang) * fl];
      H.meshAppend(m, capsuleMesh(a, mid, 0.105, 7));
      H.meshAppend(m, capsuleMesh(mid, b, 0.092, 7));
    }
    return m;
  }

  // ---------- 全体の生成 ----------
  H.buildBody = function (opt) {
    var t0 = performance.now();
    var mesh = buildMesh(opt.cell || 0.17);
    var F = findFeatures();
    var nv = mesh.pos.length / 3;
    var bi = new Uint8Array(nv * 4), bw = new Uint8Array(nv * 4), col = new Uint8Array(nv * 4), flen = new Float32Array(nv), win = new Uint8Array(nv * 2);
    var vcoat = new Array(nv), vw = new Array(nv), i;
    for (i = 0; i < nv; i++) {
      var p = [mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]], n = [mesh.nrm[i * 3], mesh.nrm[i * 3 + 1], mesh.nrm[i * 3 + 2]];
      var w = weightsAt(p[0], p[1], p[2]); vw[i] = w;
      var c = coat(p, n, F); vcoat[i] = c;
      for (var k = 0; k < 4; k++) { bi[i * 4 + k] = w.i[k]; bw[i * 4 + k] = Math.round(w.w[k] * 255); }
      // 地肌（毛の奥）の色：根もと色を暗く
      var sk = mix3(c.root, c.tip, 0.9);
      col[i * 4] = sk[0] * 255; col[i * 4 + 1] = sk[1] * 255; col[i * 4 + 2] = sk[2] * 255; col[i * 4 + 3] = 255;
      flen[i] = c.len; win[i * 2] = c.wOrder * 255; win[i * 2 + 1] = c.wAmt * 255;
    }
    mesh.bi = bi; mesh.bw = bw; mesh.col = col; mesh.flen = flen; mesh.win = win;

    // ----- 毛の根を表面にばらまく -----
    var rng = new H.RNG(20261203);
    var nt = mesh.idx.length / 3, cum = new Float64Array(nt), acc = 0;
    for (i = 0; i < nt; i++) {
      var a = mesh.idx[i * 3], b = mesh.idx[i * 3 + 1], c2 = mesh.idx[i * 3 + 2];
      var ux = mesh.pos[b * 3] - mesh.pos[a * 3], uy = mesh.pos[b * 3 + 1] - mesh.pos[a * 3 + 1], uz = mesh.pos[b * 3 + 2] - mesh.pos[a * 3 + 2];
      var wx = mesh.pos[c2 * 3] - mesh.pos[a * 3], wy = mesh.pos[c2 * 3 + 1] - mesh.pos[a * 3 + 1], wz = mesh.pos[c2 * 3 + 2] - mesh.pos[a * 3 + 2];
      var cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
      var area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      acc += area * (vcoat[a].dens + vcoat[b].dens + vcoat[c2].dens) / 3; cum[i] = acc;
    }
    var N = opt.strands || 130000, NE = opt.earStrands || 2600;
    var total = N + NE * 2;
    var STRIDE = 40, buf = new ArrayBuffer(total * STRIDE), f32 = new Float32Array(buf), u8 = new Uint8Array(buf), i8 = new Int8Array(buf);
    function put(s, root, nrm, dir, len, wid, r1, r2, tip, tick, rootc, soft, wi, ww, wOrder, wAmt) {
      var o = s * STRIDE, fo = s * 10;
      f32[fo] = root[0]; f32[fo + 1] = root[1]; f32[fo + 2] = root[2];
      i8[o + 12] = nrm[0] * 127; i8[o + 13] = nrm[1] * 127; i8[o + 14] = nrm[2] * 127; i8[o + 15] = (r1 * 2 - 1) * 127;
      i8[o + 16] = dir[0] * 127; i8[o + 17] = dir[1] * 127; i8[o + 18] = dir[2] * 127; i8[o + 19] = (r2 * 2 - 1) * 127;
      u8[o + 20] = H.clamp(len / 2.0, 0, 1) * 255; u8[o + 21] = H.clamp(wid / 0.1, 0, 1) * 255; u8[o + 22] = tick * 255; u8[o + 23] = soft * 255;
      u8[o + 24] = tip[0] * 255; u8[o + 25] = tip[1] * 255; u8[o + 26] = tip[2] * 255; u8[o + 27] = H.clamp(wOrder, 0, 1) * 255;
      u8[o + 28] = rootc[0] * 255; u8[o + 29] = rootc[1] * 255; u8[o + 30] = rootc[2] * 255; u8[o + 31] = H.clamp(wAmt, 0, 1) * 255;
      for (var k = 0; k < 4; k++) { u8[o + 32 + k] = wi[k]; u8[o + 36 + k] = Math.round(ww[k] * 255); }
    }
    var wAcc = new Float32Array(B.COUNT);
    function blendW(wa, a, wb, b, wc, c) {
      var k, j; for (k = 0; k < B.COUNT; k++) wAcc[k] = 0;
      for (k = 0; k < 4; k++) { wAcc[wa.i[k]] += wa.w[k] * a; wAcc[wb.i[k]] += wb.w[k] * b; wAcc[wc.i[k]] += wc.w[k] * c; }
      var oi = [0, 0, 0, 0], ow = [0, 0, 0, 0], sum = 0;
      for (j = 0; j < 4; j++) {
        var best = 0, bv = -1;
        for (k = 0; k < B.COUNT; k++) if (wAcc[k] > bv) { bv = wAcc[k]; best = k; }
        oi[j] = best; ow[j] = Math.max(0, bv); sum += ow[j]; wAcc[best] = -1;
      }
      if (sum > 0) for (j = 0; j < 4; j++) ow[j] /= sum;
      return { i: oi, w: ow };
    }
    for (var s = 0; s < N; s++) {
      var r = rng.next() * acc, lo = 0, hi = nt - 1;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
      var ia = mesh.idx[lo * 3], ib = mesh.idx[lo * 3 + 1], ic = mesh.idx[lo * 3 + 2];
      var u = rng.next(), v = rng.next(); if (u + v > 1) { u = 1 - u; v = 1 - v; } var w0 = 1 - u - v;
      var P = [0, 0, 0], Nn = [0, 0, 0];
      for (k = 0; k < 3; k++) {
        P[k] = mesh.pos[ia * 3 + k] * w0 + mesh.pos[ib * 3 + k] * u + mesh.pos[ic * 3 + k] * v;
        Nn[k] = mesh.nrm[ia * 3 + k] * w0 + mesh.nrm[ib * 3 + k] * u + mesh.nrm[ic * 3 + k] * v;
      }
      Nn = V.norm(Nn);
      var ct = coat(P, Nn, F);
      // 骨ウェイトは三角形の3頂点から補間する（頬袋が大きくふくらんでも毛が束にならず、地肌にそって広がる）
      var wsel = blendW(vw[ia], w0, vw[ib], u, vw[ic], v);
      var fl = flow(P, Nn, rng);
      var bt = V.cross(Nn, fl);
      var nz1 = H.noise3(P[0] * 1.5 + 20, P[1] * 1.5, P[2] * 1.5) - 0.5, nz2 = H.noise3(P[0] * 3.1, P[1] * 3.1 + 40, P[2] * 3.1) - 0.5;
      var swirl = nz1 * 0.9 + nz2 * 0.5 + rng.gauss() * 0.16;
      var lift = ct.lift + nz2 * 0.35 + rng.gauss() * 0.1;
      var cl = Math.cos(lift), sl = Math.sin(lift);
      var dir = V.norm([(fl[0] + bt[0] * swirl) * cl + Nn[0] * sl, (fl[1] + bt[1] * swirl) * cl + Nn[1] * sl, (fl[2] + bt[2] * swirl) * cl + Nn[2] * sl]);
      var len = ct.len * (0.78 + rng.next() * 0.44);
      var tipc = ct.tip.slice(), br = 0.9 + rng.next() * 0.2 + (nz2) * 0.12;
      tipc[0] = H.clamp(tipc[0] * br, 0, 1); tipc[1] = H.clamp(tipc[1] * br, 0, 1); tipc[2] = H.clamp(tipc[2] * br, 0, 1);
      var tick = rng.next() < ct.tick ? 0.55 + rng.next() * 0.45 : rng.next() * 0.15 * (1 - ct.white);
      var wid = (0.025 + rng.next() * 0.012) * (0.75 + 0.25 * H.clamp(len, 0, 1));
      put(s, P, Nn, dir, len, wid, rng.next(), rng.next(), tipc, tick, ct.root, ct.white, wsel.i, wsel.w, ct.wOrder + rng.gauss() * 0.045, ct.wAmt);
    }
    // ----- 耳 -----
    var ears = [buildEar(1), buildEar(-1)];
    var C_EARFUR = srgb(150, 134, 124), C_EARROOT = srgb(96, 84, 82);
    ears.forEach(function (ear, e) {
      var bone = e === 0 ? B.earL : B.earR, nvE = ear.pos.length / 3, ntE = ear.idx.length / 3;
      for (var q = 0; q < NE; q++) {
        var tI = Math.floor(rng.next() * ntE);
        var ja = ear.idx[tI * 3], jb = ear.idx[tI * 3 + 1], jc = ear.idx[tI * 3 + 2];
        var u = rng.next(), v = rng.next(); if (u + v > 1) { u = 1 - u; v = 1 - v; } var w0 = 1 - u - v;
        var P = [0, 0, 0], Nn = [0, 0, 0];
        for (var k = 0; k < 3; k++) { P[k] = ear.pos[ja * 3 + k] * w0 + ear.pos[jb * 3 + k] * u + ear.pos[jc * 3 + k] * v; Nn[k] = ear.nrm[ja * 3 + k] * w0 + ear.nrm[jb * 3 + k] * u + ear.nrm[jc * 3 + k] * v; }
        Nn = V.norm(Nn);
        var rad = ear.uv[ja * 2];
        var back = rng.next() < 0.55; if (back) Nn = V.mul(Nn, -1);
        var up = V.norm(V.sub(P, PIV[bone]));
        var d = V.dot(up, Nn), t = V.norm([up[0] - Nn[0] * d, up[1] - Nn[1] * d, up[2] - Nn[2] * d]);
        var dir = V.norm([t[0] * 0.85 + Nn[0] * 0.5, t[1] * 0.85 + Nn[1] * 0.5, t[2] * 0.85 + Nn[2] * 0.5]);
        var len = (back ? 0.2 : 0.11) * (0.6 + rng.next() * 0.8) * (0.6 + 0.4 * rad);
        put(N + e * NE + q, P, Nn, dir, len, 0.016, rng.next(), rng.next(), C_EARFUR, 0, C_EARROOT, 1, [bone, 0, 0, 0], [1, 0, 0, 0], 0.72 + rng.next() * 0.2, 0.6);
      }
    });

    // ----- ひげ -----
    var whisk = [];
    [1, -1].forEach(function (sd) {
      for (var q = 0; q < 13; q++) {
        var row = q % 4, colI = Math.floor(q / 4);
        var o = [0.5 * sd, 2.75, 7.9];
        var d0 = V.norm([sd * (0.9 + colI * 0.1), (row - 1.5) * 0.3 + 0.05, 0.75 - colI * 0.3]);
        var root = castOut(o, d0);
        var dir = V.norm([sd * 1.0, (row - 1.6) * 0.3 + rng.gauss() * 0.05, 0.3 - colI * 0.22 + rng.gauss() * 0.05]);
        whisk.push({ root: root, dir: dir, len: 2.3 + colI * 0.8 + rng.next() * 0.9 - Math.abs(row - 1.5) * 0.3, side: sd, r: rng.next() });
      }
      // まゆ毛にあたる長い毛
      for (q = 0; q < 0; q++) {
        var e = sd > 0 ? F.eyeL : F.eyeR;
        var root2 = castOut([e[0] * 0.6, e[1] + 0.3, e[2] - 0.2], V.norm([sd * 0.5, 0.8, 0.25 - q * 0.3]));
        whisk.push({ root: root2, dir: V.norm([sd * 0.7, 0.75, 0.1 - q * 0.3]), len: 1.3 + rng.next() * 0.4, side: sd, r: rng.next() });
      }
    });

    console.log('body build ms', Math.round(performance.now() - t0), 'verts', nv, 'tris', nt, 'strands', total);
    return {
      mesh: mesh, strandBuf: buf, strandCount: total, stride: STRIDE, features: F, eyeR: EYE_R,
      ears: ears, whiskers: whisk, pawFront: buildPaw(false), pawHind: buildPaw(true)
    };
  };
})();
