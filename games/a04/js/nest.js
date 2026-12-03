'use strict';
// a04 nest: 小石（1個ずつの実体）と、小石を輪に積んだ巣。
// 小石はいつも「浜に転がっている / 巣の席にある / くわえられている / 動いている途中」のどれか1つで、
// 総数は変わらない（浜の石がへれば巣がふえ、となりの巣から持っていけば となりがへる）。
// 巣の席は 3段の輪（13・11・9個）。上の段の席は、下の段の2個がそろうと置けるようになる。
(function () {
  const A = window.A04;
  const { clamp, lerp, Q, angDiff, ease } = A;
  const T = A.Terrain, TAU = A.TAU;
  const rnd = A.rng(88001);          // 配置は毎回同じ
  const rr = (a, b) => a + (b - a) * rnd();

  const NU = 10, NV = 7, VPP = NU * NV, IPP = (NU - 1) * (NV - 1) * 6, STR = 8, MAXP = 72;
  const N = (A.Nest = {
    VPP, IPP, STR, MAXP, pebbles: [], nests: [], patch: null,
    data: new Float32Array(MAXP * VPP * STR), indices: new Uint16Array(MAXP * IPP), d0: 1e9, d1: 0,
    onPlace: null, onLand: null,
  });
  for (let k = 0; k < MAXP; k++) A.gridIndices(N.indices, k * IPP, k * VPP, NU, NV, false);

  // ---- 石の形（角のとれた、少しいびつな楕円体）を4種類
  const VAR = [], UU = new Float32Array(VPP), VV = new Float32Array(VPP);
  for (let k = 0; k < 4; k++) {
    const v = new Float32Array(VPP * 6), sd = k * 7.3 + 1.7;
    for (let j = 0; j < NV; j++) {
      const lat = -Math.PI / 2 + (Math.PI * j) / (NV - 1), cl = Math.cos(lat), sl = Math.sin(lat);
      for (let i = 0; i < NU; i++) {
        const lon = (TAU * (i % (NU - 1))) / (NU - 1);
        let x = cl * Math.cos(lon), y = sl, z = cl * Math.sin(lon);
        const e = 1 + 0.34 * (A.vnoise(x * 1.4 + sd, y * 1.4 + z * 0.8 + sd * 1.7) - 0.5) + 0.22 * (A.vnoise(z * 1.9 - sd, x * 1.3 - y * 1.6 + sd) - 0.5);
        // 少し箱っぽく（川原の石の平たい面）
        x = Math.sign(x) * Math.pow(Math.abs(x), 0.82) * e; y = Math.sign(y) * Math.pow(Math.abs(y), 0.9) * e; z = Math.sign(z) * Math.pow(Math.abs(z), 0.82) * e;
        const o = (j * NU + i) * 6;
        v[o] = x; v[o + 1] = y; v[o + 2] = z;
        UU[j * NU + i] = (i / (NU - 1)) * 0.9 + 0.05; VV[j * NU + i] = j / (NV - 1);
      }
    }
    A.gridNormals(v, 6, 0, NU, NV, true, false);
    for (let q = 0; q < VPP; q++) {
      const o = q * 6, j = (q / NU) | 0;
      if (j === 0) { v[o + 3] = 0; v[o + 4] = -1; v[o + 5] = 0; continue; }
      if (j === NV - 1) { v[o + 3] = 0; v[o + 4] = 1; v[o + 5] = 0; continue; }
      if (v[o] * v[o + 3] + v[o + 1] * v[o + 4] + v[o + 2] * v[o + 5] < 0) { v[o + 3] = -v[o + 3]; v[o + 4] = -v[o + 4]; v[o + 5] = -v[o + 5]; }
    }
    VAR.push(v);
  }

  function newPebble(sc) {
    sc = sc || 1;
    const p = {
      id: N.pebbles.length, a: rr(0.037, 0.047) * sc, b: rr(0.026, 0.033) * sc, c: rr(0.031, 0.040) * sc,
      vr: (rnd() * 4) | 0, pal: (rnd() * 24) | 0, pos: [0, 0, 0], q: [0, 0, 0, 1],
      state: 'loose', slot: null, holder: null, claim: null, anim: null, hb: 1, from: [0, 0, 0], qFrom: [0, 0, 0, 1], dirty: true,
    };
    N.pebbles.push(p);
    return p;
  }

  // ---- 頂点の書きこみ（ワールド座標）
  N.write = function (p) {
    const q = p.q, x = q[0], y = q[1], z = q[2], w = q[3];
    const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w);
    const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
    const m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y);
    const src = VAR[p.vr], d = N.data, px = p.pos[0], py = p.pos[1], pz = p.pos[2];
    const ia = 1 / p.a, ib = 1 / p.b, ic = 1 / p.c;
    let o = p.id * VPP * STR;
    for (let k = 0, s = 0; k < VPP; k++, s += 6, o += STR) {
      const lx = src[s] * p.a, ly = src[s + 1] * p.b, lz = src[s + 2] * p.c;
      d[o] = px + m00 * lx + m01 * ly + m02 * lz;
      d[o + 1] = py + m10 * lx + m11 * ly + m12 * lz;
      d[o + 2] = pz + m20 * lx + m21 * ly + m22 * lz;
      const nx = src[s + 3] * ia, ny = src[s + 4] * ib, nz = src[s + 5] * ic;
      const wx = m00 * nx + m01 * ny + m02 * nz, wy = m10 * nx + m11 * ny + m12 * nz, wz = m20 * nx + m21 * ny + m22 * nz;
      const l = 1 / (Math.hypot(wx, wy, wz) || 1);
      d[o + 3] = wx * l; d[o + 4] = wy * l; d[o + 5] = wz * l;
      d[o + 6] = p.pal + UU[k]; d[o + 7] = VV[k];
    }
    if (p.id < N.d0) N.d0 = p.id;
    if (p.id + 1 > N.d1) N.d1 = p.id + 1;
    p.dirty = false;
  };

  // ---- 巣
  const TIERS = [[13, 0.200, 0.021], [11, 0.164, 0.071], [9, 0.130, 0.121]];
  const wrap = (a) => angDiff(0, a);
  function makeNest(id, x, z, heading) {
    const n = {
      id, x, z, y0: T.h(x, z), R: 0.2, avoidR: 0.33, heading, front: 0.72,
      slots: [], count: 0, cap: 0, owner: null, complete: false, robbed: 0, seen: 0, peaceT: -99, tierCount: [0, 0, 0], watch: [x, z],
    };
    let a0 = rr(0, TAU);
    TIERS.forEach((tr, k) => {
      for (let i = 0; i < tr[0]; i++) {
        const ang = a0 + (TAU * i) / tr[0] + rr(-0.03, 0.03), R = tr[1] + rr(-0.008, 0.008);
        const sx = x + Math.sin(ang) * R, sz = z + Math.cos(ang) * R;
        const q = [0, 0, 0, 1];
        // 長い軸を輪の向きにそろえ、上の段ほど内側へ少しもたれさせる
        Q.ypr(q, ang + rr(-0.4, 0.4), rr(-0.22, 0.22) + 0.12 * k, rr(-0.22, 0.22));
        n.slots.push({ nest: n, tier: k, ang: wrap(ang), x: sx, y: T.h(sx, sz) + tr[2] + rr(-0.004, 0.004), z: sz, q, peb: null, res: null, sup: [], dep: [] });
      }
      a0 += Math.PI / tr[0] + rr(-0.06, 0.06);
    });
    for (const s of n.slots) {
      if (s.tier === 0) continue;
      const lower = n.slots.filter((o) => o.tier === s.tier - 1).sort((p, q) => Math.abs(angDiff(s.ang, p.ang)) - Math.abs(angDiff(s.ang, q.ang)));
      s.sup = [lower[0], lower[1]];
      lower[0].dep.push(s); lower[1].dep.push(s);
    }
    n.cap = n.slots.length;
    // 巣の底にしいた小さな石（動かない）
    for (let i = 0; i < 5; i++) {
      const p = newPebble(0.72), a = (TAU * i) / 5 + rr(-0.4, 0.4), R = i === 0 ? 0 : rr(0.055, 0.085);
      p.state = 'floor';
      p.pos[0] = x + Math.sin(a) * R; p.pos[2] = z + Math.cos(a) * R; p.pos[1] = T.h(p.pos[0], p.pos[2]) + p.b * 0.55;
      Q.ypr(p.q, rr(0, TAU), rr(-0.15, 0.15), rr(-0.15, 0.15));
    }
    return n;
  }
  const avail = (s) => !s.peb && !s.res && s.sup.every((o) => o.peb);
  const removable = (s) => !!s.peb && s.dep.every((o) => !o.peb && !o.res);
  N.removable = removable;
  N.avail = avail;
  const edge = (a, w) => (Math.abs(a) < w ? (a < 0 ? -w : w) : a);
  // 置く席: 下の段から。同じ段なら近い方から（手前の席は立ちにくいので少しあと）
  N.pickSlot = function (n, ang) {
    let best = null, bs = 1e9;
    ang = edge(wrap(ang), n.front);
    for (const s of n.slots) {
      if (!avail(s)) continue;
      const sc = s.tier * 10 + Math.abs(angDiff(s.ang, ang)) + (Math.abs(s.ang) < n.front ? 0.5 : 0);
      if (sc < bs) { bs = sc; best = s; }
    }
    return best;
  };
  // 持っていく石: 上の段から。同じ段なら近い方から。 w: 立たない手前のくさび
  N.stealSlot = function (n, ang, w) {
    let best = null, bs = 1e9;
    w = w || n.front;
    ang = edge(wrap(ang), w);
    for (const s of n.slots) {
      if (!removable(s)) continue;
      const sc = -s.tier * 10 + Math.abs(angDiff(s.ang, ang)) + (Math.abs(s.ang) < w ? 1.5 : 0);
      if (sc < bs) { bs = sc; best = s; }
    }
    return best;
  };
  // 席にくちばしがとどく立ち位置 out=[x,z,角度]。手前のくさび(±w)には立たず、石の輪もふまない
  N.reach = function (n, s, size, out, w) {
    const R0 = Math.hypot(s.x - n.x, s.z - n.z), rch = 0.31 * size;
    let a = edge(s.ang, w || n.front);
    for (let i = 0; i < 12; i++) {
      const c = Math.cos(angDiff(a, s.ang)), disc = rch * rch - R0 * R0 * (1 - c * c);
      const R = Math.max(R0 * c + (disc > 0 ? Math.sqrt(disc) : 0), 0.345);
      out[0] = n.x + Math.sin(a) * R; out[1] = n.z + Math.cos(a) * R;
      if (T.dLand(out[0], out[1]) > 0.07 && Math.abs(out[0]) < T.visX(out[1]) * 1.2) break;
      a = wrap(a + (a < 0 ? -0.22 : 0.22));
    }
    out[2] = a;
    return out;
  };
  N.pending = (n) => { let c = n.count; for (const s of n.slots) if (s.res) c++; return c; };
  N.topTier = (n) => (n.tierCount[2] ? 2 : n.tierCount[1] ? 1 : 0);
  // 巣のふちで立てる場所。手前（ガラス側）からは近づかない: 見えにくいし、足が水に入る
  N.standAt = function (n, ang, R, out) {
    let a = wrap(ang);
    if (Math.abs(a) < n.front) a = a < 0 ? -n.front : n.front;
    for (let i = 0; i < 9; i++) {
      out[0] = n.x + Math.sin(a) * R; out[1] = n.z + Math.cos(a) * R;
      if (T.dLand(out[0], out[1]) > 0.06 && out[0] > -T.visX(out[1]) * 1.2) break;
      a = wrap(a + (a < 0 ? -0.25 : 0.25));
    }
    out[2] = a;
    return out;
  };
  // 巣の上に立つ・ねそべるときの高さ（積んだ段の分だけ高い）
  N.BUMP = [0.02, 0.075, 0.128];
  N.tierSize = (k) => TIERS[k][0];
  N.bump = function (n, x, z) {
    const r = Math.hypot(x - n.x, z - n.z);
    return n.bumpH * A.smooth(0.29, 0.17, r);
  };

  function seat(p, s) {
    p.slot = s; s.peb = p; s.res = null; p.state = 'slot';
    p.pos[0] = s.x; p.pos[1] = s.y + (p.b - 0.0295) * 0.7; p.pos[2] = s.z;
    Q.copy(p.q, s.q);
    s.nest.count++; s.nest.tierCount[s.tier]++;
    p.dirty = true;
  }

  // ---- 動かす
  N.grab = function (p, holder) {
    if (p.slot) { const s = p.slot; s.peb = null; s.nest.count--; s.nest.tierCount[s.tier]--; p.slot = null; }
    p.claim = null; p.anim = null; p.state = 'held'; p.holder = holder; p.hb = 0;
    p.from[0] = p.pos[0]; p.from[1] = p.pos[1]; p.from[2] = p.pos[2]; Q.copy(p.qFrom, p.q);
    holder.carry = p;
  };
  N.release = function (p, s) { // くちばしから席へ。ことんと落ちつく
    if (p.holder) p.holder.carry = null;
    p.holder = null; p.state = 'move'; s.res = p;
    p.anim = { t: 0, dur: 0.2, from: [p.pos[0], p.pos[1], p.pos[2]], q0: [p.q[0], p.q[1], p.q[2], p.q[3]], to: [s.x, s.y + (p.b - 0.0295) * 0.7, s.z], q1: s.q, hop: 0.012, slot: s };
  };
  N.drop = function (p, x, z) { // 足もとに落とす（浜の石にもどる）
    if (p.holder) p.holder.carry = null;
    p.holder = null; p.state = 'move';
    const g = T.clampLand([x, z]);
    const q1 = [0, 0, 0, 1];
    Q.ypr(q1, Math.random() * TAU, 0.1, 0.1);
    p.anim = { t: 0, dur: 0.3, from: [p.pos[0], p.pos[1], p.pos[2]], q0: [p.q[0], p.q[1], p.q[2], p.q[3]], to: [g[0], T.h(g[0], g[1]) + p.b * 0.7, g[1]], q1, hop: 0.02, slot: null };
  };
  // 浜の石（落ちている石も含む）でいちばん近いもの
  N.loose = function (x, z, who) {
    let best = null, bd = 1e9;
    for (const p of N.pebbles) {
      if (p.state !== 'loose' || (p.claim && p.claim !== who)) continue;
      const d = Math.hypot(p.pos[0] - x, p.pos[2] - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  N.looseCount = function () { let c = 0; for (const p of N.pebbles) if (p.state === 'loose') c++; return c; };

  const tq = [0, 0, 0, 1], anchor = [0, 0, 0];
  function heldXform(p) {
    const o = p.holder.P.out, bt = o.beakTip, mo = o.mouth, hT = o.headT, hF = o.headF, hS = o.headS;
    // 上くちばしの先と、下くちばしの中ほどの間にはさむ
    const k = 0.6;
    for (let i = 0; i < 3; i++) anchor[i] = lerp(mo[i], bt[i], k) + hF[i] * 0.005;
    // 石の長い軸を横(S)、うすい軸を頭の上下(-F)、残りをくちばしの向き(T)に
    Q.fromBasis(tq, hS[0], hS[1], hS[2], -hF[0], -hF[1], -hF[2], hT[0], hT[1], hT[2]);
  }
  N.update = function (dt) {
    for (const p of N.pebbles) {
      if (p.state === 'held') {
        heldXform(p);
        if (p.hb < 1) {
          p.hb = Math.min(1, p.hb + dt / 0.1);
          const e = ease(p.hb);
          p.pos[0] = lerp(p.from[0], anchor[0], e); p.pos[1] = lerp(p.from[1], anchor[1], e); p.pos[2] = lerp(p.from[2], anchor[2], e);
          Q.slerp(p.q, p.qFrom, tq, e);
        } else { p.pos[0] = anchor[0]; p.pos[1] = anchor[1]; p.pos[2] = anchor[2]; Q.copy(p.q, tq); }
        p.dirty = true;
      } else if (p.state === 'move') {
        const a = p.anim;
        a.t += dt;
        const u = clamp(a.t / a.dur, 0, 1), e = u * u;
        p.pos[0] = lerp(a.from[0], a.to[0], u); p.pos[2] = lerp(a.from[2], a.to[2], u);
        p.pos[1] = lerp(a.from[1], a.to[1], e) + a.hop * 4 * u * (1 - u);
        Q.slerp(p.q, a.q0, a.q1, u);
        p.dirty = true;
        if (u >= 1) {
          p.anim = null;
          if (a.slot) { seat(p, a.slot); if (N.onPlace) N.onPlace(p, a.slot); }
          else { p.state = 'loose'; if (N.onLand) N.onLand(p); }
        }
      } else if (p.claim) {
        // 取りに来るはずのペンギンが別のことを始めていたら、予約をとく
        let ok = false;
        for (const s of p.claim.plan) if (s.peb === p) { ok = true; break; }
        if (!ok) p.claim = null;
      }
    }
  };
  // 席の石を、その場で少し回す（くちばしで向きを直しているとき）
  const wq = [0, 0, 0, 1];
  N.wiggle = function (p, ang) {
    if (!p.slot) return;
    Q.axis(wq, 0, 1, 0, ang);
    Q.mul(p.q, wq, p.slot.q);
    p.dirty = true;
  };
  N.flush = function () { for (const p of N.pebbles) if (p.dirty) N.write(p); };

  // ---- 立ち入り
  // 点 (x,z) を巣の外へ出す（魚を落とす場所・歩く行き先など）
  N.pushOut = function (p, margin) {
    for (let i = 0; i <= N.nests.length; i++) {
      const n = i < N.nests.length ? N.nests[i] : N.block;
      if (!n) continue;
      const dx = p[0] - n.x, dz = p[1] - n.z, d = Math.hypot(dx, dz), R = n.avoidR + (margin || 0);
      if (d < R) {
        // 手前は水ぎわなので、横か奥へ出す
        let ux = d > 1e-3 ? dx / d : -1, uz = d > 1e-3 ? dz / d : 0;
        if (uz > 0.3) { uz = 0.3; const l = Math.hypot(ux, uz) || 1; ux = (ux || -1) / l; uz /= l; }
        p[0] = n.x + ux * R; p[1] = n.z + uz * R;
      }
    }
    return p;
  };
  // 歩いているペンギンを巣のまわりへ回らせる。 pass: 入ってよい巣
  N.block = null;        // { x, z, avoidR, who }: 歩くときによける相手（who 自身はよけない）
  N.blocked = (x, z, who, margin) => { const b = N.block; return !!b && b.who !== who && Math.hypot(x - b.x, z - b.z) < b.avoidR + (margin || 0); };
  N.walkAvoid = function (o, hx, hz, pass, who) {
    for (let i = 0; i <= N.nests.length; i++) {
      const n = i < N.nests.length ? N.nests[i] : N.block;
      if (!n || n === pass || (n.who && n.who === who)) continue;
      const dx = o[0] - n.x, dz = o[1] - n.z, d = Math.hypot(dx, dz), R = n.avoidR;
      if (d >= R || d < 1e-4) continue;
      const ux = dx / d, uz = dz / d, pen = R - d;
      o[0] += ux * pen; o[1] += uz * pen;
      // まっすぐ巣へ向かっているときは、横へすべらせて回りこむ
      const toward = -(hx * ux + hz * uz);
      if (toward > 0.5) {
        const side = hx * uz - hz * ux >= 0 ? 1 : -1;
        o[0] += uz * side * pen * 1.4 * toward; o[1] += -ux * side * pen * 1.4 * toward;
      }
    }
    return o;
  };

  // 撮影・確認用: 巣の石をふやす
  N.debugFill = function (n, cnt, ang) {
    for (let i = 0; i < cnt; i++) {
      const s = N.pickSlot(n, ang === undefined ? 0 : ang), p = N.loose(n.x, n.z, null) || (N.pebbles.length < MAXP ? newPebble() : null);
      if (s && p) seat(p, s);
    }
    N.flush();
  };

  // ---- はじめの配置
  N.init = function () {
    N.patch = { x: -1.2, z: -1.68, rx: 0.25, rz: 0.22 };
    // heading: 巣にすわるときの向き（こちら向きから左右へふる角度）。横顔に近いほうが、すわっているのが分かりやすい
    const n0 = makeNest(0, T.NESTS[0][0], T.NESTS[0][1], 0.95), n1 = makeNest(1, T.NESTS[1][0], T.NESTS[1][1], -1.05);
    N.nests.push(n0, n1);
    const fill = (n, cnt, ang) => { for (let i = 0; i < cnt; i++) { const s = N.pickSlot(n, ang); if (s) seat(newPebble(), s); } };
    fill(n0, 22, Math.PI);      // となりの巣: 1段目はそろい、2段目もだいぶできている
    fill(n1, 11, 1.95);         // 主役の巣: まだ輪もとじていない（左手前が2個分あいている）
    for (const n of N.nests) n.bumpH = N.BUMP[N.topTier(n)];
    n0.watch = [-0.6, -2.92]; n1.watch = [0.5, -2.0];      // 見せ場のあいだ、持ち主が立って見ている所
    n0.home = [-1.53, -3.14]; n1.home = [-0.38, -1.95];    // 持ち主がよく立っている、巣の左どなり
    // 小石の浜: 水ぎわの、雪がとけて石が見えている所
    const P = N.patch, pts = [];
    for (let tries = 0; pts.length < 16 && tries < 4000; tries++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd());
      const x = P.x + Math.cos(a) * r * P.rx, z = P.z + Math.sin(a) * r * P.rz;
      if (T.dLand(x, z) < 0.09) continue;
      if (x > -0.80 + 0.597 * (z + 1.8) - 0.24) continue;      // 腹すべりの通り道はあけておく
      if (x < -(1.2 - z) * 0.512 + 0.07) continue;             // 画面の左はしより内側
      let ok = true;
      for (const q of pts) if (Math.hypot(q[0] - x, q[1] - z) < 0.078) { ok = false; break; }
      if (ok) pts.push([x, z]);
    }
    for (const q of pts) {
      const p = newPebble();
      p.pos[0] = q[0]; p.pos[2] = q[1]; p.pos[1] = T.h(q[0], q[1]) + p.b * 0.62;
      Q.ypr(p.q, rnd() * TAU, rr(-0.2, 0.2), rr(-0.2, 0.2));
    }
    N.flush();
  };
})();
