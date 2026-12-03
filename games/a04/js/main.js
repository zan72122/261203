'use strict';
// a04 main: 世界（ペンギン3羽・魚・バケツ）、入力（タップ=魚をなげる / なでる / 水中で指を追う）、
// 60秒以内の見せ場（坂をよちよち登る→腹すべり→飛びこむ→水中飛行→飛び出す）の進行、ループ。
(function () {
  const A = window.A04;
  const { clamp, lerp, damp } = A;
  const T = A.Terrain, R = A.Render, FX = A.FX, Trail = A.Trail, M = A.M;
  const TAU = A.TAU, G = 9.8, rnd = Math.random;
  const rr = (a, b) => a + (b - a) * rnd();
  const FISH_S = 1.5, MAX_FISH = 10;

  const canvas = document.getElementById('c');
  const qs = new URLSearchParams(location.search);
  let W = null, time = 0, last = 0, running = false;
  let scale = 1, fixedScale = false, cssW = 1, cssH = 1;
  const views = [];

  // ---------- 行列
  function setMat(m, X, Y, Z, px, py, pz, s) {
    m[0] = X[0] * s; m[1] = X[1] * s; m[2] = X[2] * s; m[3] = 0;
    m[4] = Y[0] * s; m[5] = Y[1] * s; m[6] = Y[2] * s; m[7] = 0;
    m[8] = Z[0] * s; m[9] = Z[1] * s; m[10] = Z[2] * s; m[11] = 0;
    m[12] = px; m[13] = py; m[14] = pz; m[15] = 1;
    return m;
  }
  const vX = [1, 0, 0], vY = [0, 1, 0], vZ = [0, 0, 1], vn = [0, 1, 0];
  function cross(o, a, b) { o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; return o; }
  function norm(o) { const l = Math.hypot(o[0], o[1], o[2]) || 1; o[0] /= l; o[1] /= l; o[2] /= l; return o; }

  // ---------- 世界
  function makeWorld() {
    const bucket = { x: 0.43, z: -2.62 };     // 手前の巣と重ならないよう、少し右奥へ
    bucket.y = T.h(bucket.x, bucket.z) - 0.012;
    W = {
      t: 0, penguins: [], fish: [], bucket, props: [],
      lure: { active: false, pt: [0, -0.4, -0.7] }, gazePt: null, gazeT: 0, petting: null, show: null,
      lastInput: -99, inputs: 0, shows: 0,
    };
    W.claimFish = claimFish; W.onEat = onEat; W.countWater = countWater; W.randomWater = randomWater;
    // 0番: 奥の巣（となりの巣）の持ち主で、最初の見せ場の主役。 1番: 手前の巣を作っている
    W.penguins.push(new A.Penguin(0, { x: -1.56, z: -3.12, yaw: 1.4, size: 1.0 }));
    W.penguins.push(new A.Penguin(1, { x: -0.55, z: -1.9, yaw: -1.35, size: 0.93 }));
    W.penguins.push(new A.Penguin(2, { mode: 'swim', x: 1.3, y: -0.4, z: -1.5, yaw: -0.6, size: 1.05 }));
    for (const p of W.penguins) views.push({ buf: p.buf, wet: 0, puff: 0, blink: 0, groundY: 0, blob: p.blob });
    A.Nest.init();
    W.nests = A.Nest.nests;
    // バケツと取っ手、中の魚
    const bm = M.create();
    const ca = Math.cos(0.6), sa = Math.sin(0.6);
    setMat(bm, [ca, 0, -sa], [0, 1, 0], [sa, 0, ca], bucket.x, bucket.y, bucket.z, 1);
    W.bucketProps = [{ kind: 1, m: bm, wiggle: 0 }, { kind: 2, m: bm, wiggle: 0 }];
    const inB = [[0.035, 0.6, 1.1], [-0.04, 2.5, 1.25], [0.01, 4.4, 0.95], [0.06, 5.4, 1.35]];
    for (const b of inB) {
      const m = M.create(), yaw = b[1], el = b[2];
      const X = [Math.cos(yaw) * Math.cos(el), Math.sin(el), Math.sin(yaw) * Math.cos(el)];
      const Z = [-Math.sin(yaw), 0, Math.cos(yaw)];
      const Y = cross([0, 0, 0], Z, X);
      setMat(m, X, Y, Z, bucket.x + Math.cos(yaw) * 0.05 + b[0] * 0.3, bucket.y + 0.235, bucket.z + Math.sin(yaw) * 0.05, FISH_S);
      W.bucketProps.push({ kind: 0, m, wiggle: 0 });
    }
    A.Eco.update(0, W);          // 巣の持ち主を決めてから、最初の一歩
    for (const p of W.penguins) p.update(1 / 60, W);
  }
  function countWater() { let n = 0; for (const p of W.penguins) if (p.mode !== 'land' && p.mode !== 'prone') n++; return n; }
  function randomWater() {
    let p;
    // ほとんどはガラスごしに見える範囲。ときどき画面の外まで泳いで、また戻ってくる
    const wide = rnd() < 0.22 ? 2.3 : 1.0;
    if (rnd() < 0.62) p = [rr(-1.05, 1.05) * wide, rr(-0.6, -0.2), rr(-1.0, -0.45)];
    else { const z = rr(-3.6, -1.5); p = [rr(1.15, Math.max(1.4, T.visX(z))), rr(-0.7, -0.2), z]; }
    return T.clampWater(p);
  }
  function fishScore(p, f) {
    if (f.water && p.id === 0 && D.shows === 0 && W.t > 8) return 1e9;   // 最初の見せ場の主役は陸で待つ
    if (A.Molt && A.Molt.active(p)) return 1e9;                // 換羽のあいだは水に入らず、何も食べない
    const tx = f.state === 'fly' ? f.tgt[0] : f.pos[0], tz = f.state === 'fly' ? f.tgt[2] : f.pos[2];
    const onLand = p.mode === 'land' || p.mode === 'prone';
    const px = onLand ? p.x : p.c3[0], pz = onLand ? p.z : p.c3[2];
    let s = Math.hypot(tx - px, tz - pz);
    if (f.water && onLand) s += 1.4 + (p.plan[0] && p.plan[0].type === 'pick' ? 1.2 : 0);   // 石を取りに行く途中なら、水の魚はほかのペンギンにまかせる
    if (!f.water && !onLand) s += 1.4;
    return s;
  }
  // いちばん近くにいる手のあいたペンギンが取りに行く
  function claimFish(p) {
    let best = null, bs = 1e8;
    for (const f of W.fish) {
      if (f.claim || f.state === 'held' || f.state === 'eaten') continue;
      const s = fishScore(p, f);
      if (s >= bs) continue;
      let nearer = false;
      for (const o of W.penguins) if (o !== p && !o.busy() && !(o.workT > 0) && fishScore(o, f) < s - 0.01) { nearer = true; break; }
      if (!nearer) { bs = s; best = f; }
    }
    return best;
  }
  function onEat(p) {
    p.pant = Math.min(1, p.pant + 0.4);
    if (A.Eco) A.Eco.onEat(p);
    // まわりのペンギンがちらっと見る
    for (const o of W.penguins) if (o !== p) { o.gazePt = p.P.out.head; o.gazeT = rr(0.6, 1.4); }
  }

  // ---------- 魚
  function throwFish(tx, ty, tz, water) {
    if (W.fish.length >= MAX_FISH) return null;
    const sx = clamp(tx * 0.6 + rr(-0.25, 0.25), -2.4, 2.4), sy = 2.35, sz = Math.min(-0.3, tz * 0.4 - 0.25);
    const vy0 = 0.5, fall = sy - ty;
    const tt = (vy0 + Math.sqrt(vy0 * vy0 + 2 * G * fall)) / G;
    const f = {
      state: 'fly', pos: [sx, sy, sz], vel: [(tx - sx) / tt, vy0, (tz - sz) / tt], tgt: [tx, ty, tz], water,
      claim: null, holder: null, k: 0, turn: 0, yaw: rr(0, TAU), spin: rr(5, 10) * (rnd() < 0.5 ? -1 : 1), tumble: rr(0, TAU),
      roll: 0, m: M.create(), age: 0, ph: rr(0, 6), slide: [0, 0],
    };
    W.fish.push(f);
    W.gazePt = f.pos; W.gazeT = tt + 0.35;
    if (A.Audio) A.Audio.toss();
    return f;
  }
  function fishMatrix(f) {
    const p = f.pos;
    if (f.state === 'held') {
      f.holder.fishMatrix(f, f.m);
      for (let i = 0; i < 11; i++) if ((i & 3) !== 3) f.m[i] *= FISH_S;
      return;
    }
    if (f.state === 'fly') {
      const a = f.tumble, cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), ca = Math.cos(a), sa = Math.sin(a);
      vX[0] = ca * cy; vX[1] = sa; vX[2] = ca * sy;
      vZ[0] = -sy; vZ[1] = 0; vZ[2] = cy;
      vY[0] = -cy * sa; vY[1] = ca; vY[2] = -sy * sa;
    } else if (f.state === 'sink') {
      const pt = 0.5 + 0.2 * Math.sin(f.age * 1.7 + f.ph), cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), cp = Math.cos(pt), sp = Math.sin(pt);
      vX[0] = cp * cy; vX[1] = sp; vX[2] = cp * sy;
      const z0 = [-sy, 0, cy], y0 = cross([0, 0, 0], z0, vX);
      const cr = Math.cos(f.roll), sr = Math.sin(f.roll);
      for (let i = 0; i < 3; i++) { vY[i] = y0[i] * cr + z0[i] * sr; vZ[i] = -y0[i] * sr + z0[i] * cr; }
    } else { // 雪の上・水底: 横だおし
      T.normal(p[0], p[2], vn);
      vX[0] = Math.cos(f.yaw); vX[1] = 0; vX[2] = Math.sin(f.yaw);
      const d = vX[0] * vn[0] + vX[1] * vn[1] + vX[2] * vn[2];
      vX[0] -= vn[0] * d; vX[1] -= vn[1] * d; vX[2] -= vn[2] * d; norm(vX);
      vZ[0] = vn[0]; vZ[1] = vn[1]; vZ[2] = vn[2];
      cross(vY, vZ, vX);
    }
    setMat(f.m, vX, vY, vZ, p[0], p[1], p[2], FISH_S);
  }
  function updateFish(dt) {
    for (let i = W.fish.length - 1; i >= 0; i--) {
      const f = W.fish[i], p = f.pos, v = f.vel;
      f.age += dt;
      if (f.state === 'eaten') { W.fish.splice(i, 1); continue; }
      // 取りに来るはずのペンギンが別のことを始めていたら、ほかのペンギンにゆずる
      if (f.claim && f.state !== 'held') {
        let ok = false;
        for (const s of f.claim.plan) if (s.fish === f) { ok = true; break; }
        if (!ok) f.claim = null;
      }
      if (f.state === 'fly') {
        v[1] -= G * dt;
        p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
        f.tumble += f.spin * dt;
        const gy = T.h(p[0], p[2]);
        if (f.water || gy < -0.02) {
          if (p[1] <= 0) {
            f.water = true; p[1] = -0.015; f.state = 'sink';
            FX.splash(p[0], p[2], 0.2, v[0] * 0.2, v[2] * 0.2);
            v[0] *= 0.2; v[2] *= 0.2; v[1] = -0.8;
            f.yaw = Math.atan2(v[2], v[0]) + Math.PI; f.roll = 0;
            if (A.Audio) A.Audio.plop();
          }
        } else if (p[1] <= gy + 0.014) {
          p[1] = gy + 0.014; f.state = 'ground'; f.water = false;
          f.slide[0] = v[0] * 0.3; f.slide[1] = v[2] * 0.3;
          const l = Math.hypot(v[0], v[2]) || 1;
          FX.snow(p[0], gy, p[2], v[0] / l, v[2] / l, 5, 0.5);
          if (A.Audio) A.Audio.thud(0.18);
        }
      } else if (f.state === 'sink') {
        const k = Math.exp(-2.5 * dt);
        v[0] *= k; v[2] *= k; v[1] = damp(v[1], -0.17, 3, dt);
        p[0] += (v[0] + Math.sin(f.age * 2.1 + f.ph) * 0.03) * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
        f.yaw += 0.45 * dt; f.roll = damp(f.roll, 1.2, 0.5, dt);
        if (p[2] > -0.1) p[2] = -0.1;
        const fl = T.h(p[0], p[2]) + 0.018;
        if (fl > -0.05) { p[2] += 0.3 * dt; }
        if (p[1] <= fl) { p[1] = fl; f.state = 'rest'; }
        if (rnd() < dt * 3) FX.spawn(0, p[0], p[1], p[2], 0, 0.05, 0, 0.002 + rnd() * 0.003, rr(0.6, 1.4));
      } else if (f.state === 'ground') {
        const k = Math.exp(-7 * dt);
        p[0] += f.slide[0] * dt; p[2] += f.slide[1] * dt; f.slide[0] *= k; f.slide[1] *= k;
        const gy = T.h(p[0], p[2]);
        p[1] = gy + 0.014;
        if (gy < -0.02) { f.state = 'sink'; f.water = true; v[0] = v[1] = v[2] = 0; }
      }
      fishMatrix(f);
    }
  }

  // ---------- 見せ場: よちよち登る → 腹すべり → 飛びこむ → 水中飛行 → 飛び出す
  const D = { auto: [6.0, 11.0], nextShow: 14.0, shows: 0, fadeT: 0, bubT: 0, ripT: 2 };
  function startShow(hero) {
    W.show = { hero, t0: W.t };
    D.shows++; W.shows = D.shows;
    hero.setPlan([
      { type: 'walk', x: -2.12, z: -4.08, v: 0.52, r: 0.14 },
      { type: 'face', pt: [-1.55, -1.0] },
      { type: 'act', name: 'peek', dur: 2.0 },
      { type: 'slide', x: -0.25, z: -0.82, v: 1.3, push: 2.6, v0: 1.0, steer: 1.2 },
      // ガラスのすぐ前を右へ → 入り江をひとまわり → ガラスの前を左へ → 戻ってくる
      // ガラスのすぐ前を右へ・左へ・また右へと行き来する（向きを変えるのは画面の外）
      { type: 'swim', v: 3.0, r: 0.3, accel: 3.6, rollAt: 7, noRoute: true, turn: 8.0, floorM: 0.085, pts: [
        [0.6, -0.30, -0.47, 3.0], [1.3, -0.36, -0.52, 2.8], [1.75, -0.42, -0.92, 2.5], [2.15, -0.42, -0.78, 2.4], [2.0, -0.36, -0.44, 2.4],
        [1.3, -0.30, -0.44, 2.6], [0.55, -0.27, -0.45, 2.6], [-0.55, -0.27, -0.45, 2.6],
        [-1.2, -0.28, -0.52, 2.2], [-1.5, -0.26, -0.72, 1.7], [-1.82, -0.27, -0.6, 1.6], [-1.7, -0.28, -0.42, 1.8],
        [-1.2, -0.28, -0.44, 2.4], [-0.55, -0.27, -0.45, 2.6], [0.6, -0.28, -0.46, 2.6],
        [1.3, -0.36, -0.52, 2.8], [1.75, -0.42, -0.92, 2.5], [2.15, -0.42, -0.78, 2.4], [2.0, -0.36, -0.46, 2.4],
        [1.3, -0.32, -0.46, 2.8], [0.5, -0.32, -0.48, 3.0], [0.0, -0.34, -0.5, 3.0]] },
      { type: 'leap', x: -0.4, h: 0.4, back: 0.72 },
      { type: 'act', name: 'shake', dur: 1.0 },
      { type: 'face', pt: [0, 1.2] },
      { type: 'act', name: 'celebrate', dur: 2.7 },
    ], true);
  }
  function autoFish(i) {
    if (i === 0) {
      const h = W.penguins[0];
      const p = h.mode === 'land' ? landSpot(h.x + 0.45, h.z + 0.38) : landSpot(-0.3, -1.75);
      throwFish(p[0], T.h(p[0], p[1]), p[1], false);
    } else throwFish(rr(-0.2, 0.5), 0, -0.72, true);
  }
  function director(dt) {
    const t = W.t;
    if (W.gazeT > 0) { W.gazeT -= dt; if (W.gazeT <= 0) W.gazePt = holdGaze; }
    if (D.auto.length && t >= D.auto[0]) {
      const i = 2 - D.auto.length; D.auto.shift();
      if (t - W.lastInput > 4) autoFish(i);
    }
    if (!W.show && t >= D.nextShow) {
      const late = t - D.nextShow;
      let hero = null;
      const order = D.shows === 0 ? [0, 1, 2] : [1, 2, 0].sort(() => rnd() - 0.5);
      for (const i of order) { const p = W.penguins[i]; if (A.Molt && A.Molt.active(p)) continue; if (!p.busy() || late > 7) { hero = p; break; } }
      if (hero) startShow(hero);
    }
    if (W.show && !W.show.hero.lock) { W.show = null; D.nextShow = t + rr(55, 80); }
    // 雪の跡は少しずつ消える
    D.fadeT += dt;
    if (D.fadeT > 4) { D.fadeT = 0; Trail.fade(); }
    // 水槽の底からのぼる小さな泡
    D.bubT -= dt;
    if (D.bubT <= 0) {
      D.bubT = rr(0.05, 0.16);
      const s = rnd() < 0.5 ? [2.45, -1.15] : [-2.55, -0.55];
      const x = s[0] + rr(-0.03, 0.03), z = s[1] + rr(-0.03, 0.03);
      FX.spawn(0, x, T.h(x, z) + 0.03, z, 0, 0.1, 0, 0.002 + rnd() * rnd() * 0.006, 4.5);
    }
    D.ripT -= dt;
    if (D.ripT <= 0) { D.ripT = rr(1.8, 4.5); FX.ripple(rr(-2.6, 2.6), rr(-1.1, -0.3), rr(0.5, 1.4), 0.08); }
  }

  // ---------- 画面の点 → 世界の点
  function landSpot(x, z) {
    const p = T.clampLand([x, z]);
    A.Nest.pushOut(p, 0.1);      // 石の巣の中には落とさない
    // バケツやペンギンの真下には落とさない
    const bx = p[0] - W.bucket.x, bz = p[1] - W.bucket.z, bd = Math.hypot(bx, bz);
    if (bd < 0.42) { const k = bd < 1e-3 ? 1 : 0.42 / bd; p[0] = W.bucket.x + (bd < 1e-3 ? 0.42 : bx * k); p[1] = W.bucket.z + bz * k; T.clampLand(p); }
    for (const o of W.penguins) {
      if (o.mode !== 'land') continue;
      const ox = p[0] - o.x, oz = p[1] - o.z, od = Math.hypot(ox, oz);
      if (od < 0.24) { const yw = od < 1e-3 ? o.yaw : Math.atan2(ox, oz); p[0] = o.x + Math.sin(yw) * 0.26; p[1] = o.z + Math.cos(yw) * 0.26; T.clampLand(p); }
    }
    return p;
  }
  function pick(nx, ny) {
    const ray = R.ray(nx, ny), o = ray.o, d = ray.d;
    if (d[1] < 0.004) { // 水の中
      const dz = Math.min(d[2], -0.05);
      const tEnd = (-0.78 - o[2]) / dz;
      let t = 0.2, x = o[0], y = Math.min(o[1], -0.1), z = -0.2;
      for (; t <= tEnd; t += 0.05) {
        const px = o[0] + d[0] * t, py = o[1] + d[1] * t, pz = o[2] + d[2] * t;
        if (pz < -0.15 && py < T.h(px, pz) + 0.12) break;
        x = px; y = py; z = pz;
      }
      return { water: true, p: T.clampWater([x, Math.min(y, -0.12), z]) };
    }
    let hx = 0, hy = 0, hz = 0, hit = false;
    for (let t = 1.0; t < 10; t += 0.04) {
      hx = o[0] + d[0] * t; hy = o[1] + d[1] * t; hz = o[2] + d[2] * t;
      if (hz < -5.2) break;
      if (hy < T.h(hx, hz)) { hit = true; break; }
    }
    if (hit && T.dLand(hx, hz) > 0.1 && hz > -4.45) { const p = landSpot(hx, hz); return { water: false, p: [p[0], T.h(p[0], p[1]), p[1]] }; }
    if (hx > 0.7) return { water: true, p: T.clampWater([clamp(hx, 1.2, 2.8), -0.4, clamp(hz, -3.7, -1.1)]) };
    const p = landSpot(hx, Math.max(hz, -4.2));
    return { water: false, p: [p[0], T.h(p[0], p[1]), p[1]] };
  }
  function hitPenguin(nx, ny, slack) {
    let best = null, bd = 1e9;
    const px = nx * cssW, py = ny * cssH;
    for (const p of W.penguins) {
      const o = p.P.out;
      const a = R.project(o.belly[0], o.belly[1], o.belly[2]), b = R.project(o.head[0], o.head[1], o.head[2]);
      if (a[2] < 0.3) continue;
      const ax = a[0] * cssW, ay = a[1] * cssH, bx = b[0] * cssW, by = b[1] * cssH;
      const rad = (0.2 * p.size * cssW * 0.5) / (a[2] * R.cam.tanH);
      const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1;
      const u = clamp(((px - ax) * ex + (py - ay) * ey) / l2, -0.35, 1.1);
      const dd = Math.hypot(px - ax - ex * u, py - ay - ey * u);
      if (dd < rad * (slack || 1.2) + 8 && a[2] < bd) { best = p; bd = a[2]; }
    }
    return best;
  }

  // ---------- 入力
  const ptrs = new Map();
  let holdGaze = null, lureOwner = null;
  function npos(e) { const r = canvas.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; }
  function tapPenguin(p) {
    if (p.lock) { p.pant = 1; if (A.Audio) A.Audio.chirp(p.size); return; }
    if (p.mode === 'prone' && p.inNest) { p.pant = 1; p.gazePt = A.VIEW; p.gazeT = 1.8; if (A.Audio) A.Audio.chirp(p.size); return; }   // 巣にすわっている: こちらを見て鳴く
    A.Molt.poke(p);        // 換羽の最中なら、古い羽がぱらぱら抜ける
    if (p.mode === 'land') {
      const s = p.plan[0];
      if (s && (s.type === 'eat' || (s.type === 'act' && s.name === 'react'))) return;
      p.setPlan([{ type: 'act', name: 'react', dur: 1.5 }]);
    } else if (p.mode === 'swim') {
      const s = p.plan[0];
      if (s && (s.fish || s.type === 'leap' || s.type === 'roll')) return;
      p.setPlan([{ type: 'roll', dur: 1.0 }]);
      if (A.Audio) A.Audio.chirp(p.size);
    }
  }
  function petPenguin(p) {
    if (p.lock) return;
    A.Molt.poke(p);
    if (p.mode === 'land') {
      const s = p.plan[0];
      if (s && s.type === 'act' && s.name === 'pet') return;
      if (s && s.type === 'eat') return;
      const pl = [{ type: 'act', name: 'pet', dur: 1.4 }];
      if (!p.carry) pl.push({ type: 'act', name: 'preen', dur: rr(2.4, 3.6) });     // 石をくわえているときは、なでられたあと そのまま運ぶ
      p.setPlan(pl);
      if (A.Audio) A.Audio.coo(p.size);
    } else if (p.mode === 'swim') tapPenguin(p);
    else if (p.inNest) tapPenguin(p);
  }
  // 石の巣・小石の浜に指がふれたか
  function hitEco(nx, ny) {
    const px = nx * cssW, py = ny * cssH, NS = A.Nest;
    for (const n of NS.nests) {
      const a = R.project(n.x, n.y0 + 0.07, n.z);
      if (a[2] < 0.3) continue;
      const rx = (0.27 * cssW * 0.5) / (a[2] * R.cam.tanH), ry = rx * 0.6;
      const dx = (px - a[0] * cssW) / rx, dy = (py - a[1] * cssH) / ry;
      if (dx * dx + dy * dy < 1) return n;
    }
    const P = NS.patch, a = R.project(P.x, T.h(P.x, P.z), P.z);
    const rx = ((P.rx + 0.06) * cssW * 0.5) / (a[2] * R.cam.tanH), ry = rx * 0.42;
    const dx = (px - a[0] * cssW) / rx, dy = (py - a[1] * cssH) / ry;
    return dx * dx + dy * dy < 1 ? 'patch' : null;
  }
  function tapEco(nx, ny) {
    const e = hitEco(nx, ny);
    if (!e) return false;
    return e === 'patch' ? A.Eco.tapPatch(W) : A.Eco.tapNest(e, W);
  }
  function onDown(e) {
    e.preventDefault();
    if (!W) return;
    if (A.Audio) A.Audio.start();
    const n = npos(e);
    const rec = { x0: n[0], y0: n[1], x: n[0], y: n[1], t0: performance.now(), moved: 0, peng: hitPenguin(n[0], n[1]), mode: null };
    ptrs.set(e.pointerId, rec);
    W.lastInput = W.t; W.inputs++;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 古い環境 */ }
  }
  function onMove(e) {
    const rec = ptrs.get(e.pointerId);
    if (!rec || !W) return;
    e.preventDefault();
    const n = npos(e);
    rec.moved += Math.hypot((n[0] - rec.x) * cssW, (n[1] - rec.y) * cssH);
    rec.x = n[0]; rec.y = n[1];
    W.lastInput = W.t;
  }
  function onUp(e) {
    if (A.Audio) A.Audio.start();     // iOS では指を離したときに音が解禁される
    const rec = ptrs.get(e.pointerId);
    if (!rec || !W) return;
    ptrs.delete(e.pointerId);
    const held = (performance.now() - rec.t0) / 1000;
    if (rec.mode === 'pet') { if (W.petting === rec.peng) W.petting = null; }
    else if (rec.mode === 'lure') { if (lureOwner === rec) { lureOwner = null; W.lure.active = false; } }
    else if (rec.mode === 'gaze') { holdGaze = null; if (W.gazeT <= 0) W.gazePt = null; }
    if (e.type === 'pointercancel') return;
    if (!rec.mode && rec.moved < 18 && held < 0.7) {
      if (rec.peng) tapPenguin(rec.peng);
      else if (tapEco(rec.x, rec.y)) { /* 巣・小石の浜: 持ち主が石を取りに行く */ }
      else {
        const pk = pick(rec.x, rec.y);
        if (pk.water) throwFish(pk.p[0], 0, pk.p[2], true);
        else throwFish(pk.p[0], pk.p[1], pk.p[2], false);
      }
    }
    W.lastInput = W.t;
  }
  function updatePointers() {
    const now = performance.now();
    for (const rec of ptrs.values()) {
      const held = (now - rec.t0) / 1000;
      if (!rec.mode && (rec.moved > 18 || held > 0.7)) {
        if (rec.peng) rec.mode = 'pet';
        else { const pk = pick(rec.x, rec.y); rec.mode = pk.water ? 'lure' : 'gaze'; }
      }
      if (rec.mode === 'pet') {
        const p = hitPenguin(rec.x, rec.y, 1.7);
        if (p === rec.peng) { W.petting = p; petPenguin(p); } else if (W.petting === rec.peng) W.petting = null;
        if (!p) { const q = hitPenguin(rec.x, rec.y); if (q) rec.peng = q; }
      } else if (rec.mode === 'lure') {
        const pk = pick(rec.x, rec.y);
        if (pk.water) { W.lure.active = true; lureOwner = rec; W.lure.pt[0] = pk.p[0]; W.lure.pt[1] = pk.p[1]; W.lure.pt[2] = pk.p[2]; }
        const p = hitPenguin(rec.x, rec.y);
        if (p && p.mode === 'land') { rec.mode = 'pet'; rec.peng = p; W.lure.active = false; lureOwner = null; }
      } else if (rec.mode === 'gaze') {
        const pk = pick(rec.x, rec.y);
        if (pk.water) { rec.mode = 'lure'; holdGaze = null; if (W.gazeT <= 0) W.gazePt = null; }
        else {
          holdGaze = holdGaze || [0, 0, 0];
          holdGaze[0] = pk.p[0]; holdGaze[1] = pk.p[1] + 0.25; holdGaze[2] = pk.p[2];
          if (W.gazeT <= 0) W.gazePt = holdGaze;
          const p = hitPenguin(rec.x, rec.y);
          if (p) { rec.mode = 'pet'; rec.peng = p; holdGaze = null; if (W.gazeT <= 0) W.gazePt = null; }
        }
      }
    }
  }

  // ---------- 進行と描画
  function step(dt) {
    W.t += dt; time += dt;
    director(dt);
    A.Eco.update(dt, W);
    A.Molt.update(dt, W);
    for (const p of W.penguins) p.update(dt, W);
    A.Nest.update(dt);
    updateFish(dt);
    FX.update(dt, time);
    if (A.Audio) A.Audio.update(dt);
  }
  const scene = { time: 0, sway: [0, 0], penguins: views, props: [], partCount: 0, partData: FX.data, ripples: FX.ripples, slosh: 0 };
  function render() {
    for (let i = 0; i < W.penguins.length; i++) {
      const p = W.penguins[i], v = views[i];
      v.wet = p.wet; v.puff = p.P.puff; v.blink = p.blinkOut || 0; v.groundY = p.groundY;
      v.molt = p.moltAmt || 0; v.shed = p.moltShed || 0;
    }
    const props = scene.props;
    props.length = 0;
    for (const b of W.bucketProps) props.push(b);
    for (const f of W.fish) if (f.state !== 'eaten') props.push({ kind: 0, m: f.m, wiggle: 0 });
    scene.time = time;
    scene.sway[0] = 0.012 * Math.sin(time * 0.31) + 0.006 * Math.sin(time * 0.83 + 1);
    scene.partCount = FX.fill();
    scene.slosh = FX.slosh;
    A.Nest.flush();
    R.frame(scene);
  }
  let slowAcc = 0, slowN = 0;
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    let dt = (now - last) / 1000;
    last = now;
    if (!(dt > 0)) dt = 1 / 60;
    if (dt > 0.25) dt = 1 / 60;       // 復帰直後
    // 重いときは解像度を下げる
    if (!fixedScale) {
      slowAcc += dt; slowN++;
      if (slowN >= 80 || slowAcc > 1.6) {
        const avg = slowAcc / slowN;
        if (avg > 0.024 && scale > 1.0) { scale = Math.max(1.0, scale * (avg > 0.045 ? 0.7 : 0.84)); resize(); }
        slowAcc = 0; slowN = 0;
      }
    }
    dt = Math.min(dt, 0.1);
    updatePointers();
    const n = Math.max(1, Math.ceil(dt / (1 / 45)));
    for (let i = 0; i < n; i++) step(dt / n);
    render();
  }
  function resize() {
    cssW = Math.max(1, window.innerWidth); cssH = Math.max(1, window.innerHeight);
    const w = Math.round(cssW * scale), h = Math.round(cssH * scale);
    if (canvas.width !== w || canvas.height !== h) R.resize(w, h);
  }

  function init() {
    if (!R.init(canvas)) return;
    const dpr = window.devicePixelRatio || 1;
    if (qs.get('q')) { scale = parseFloat(qs.get('q')) || 1; fixedScale = true; }
    else scale = clamp(dpr, 1, 2) * (dpr > 1.5 ? 0.85 : 1);
    resize();
    makeWorld();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', () => setTimeout(resize, 250));
    canvas.addEventListener('pointerdown', onDown, { passive: false });
    canvas.addEventListener('pointermove', onMove, { passive: false });
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'contextmenu', 'dblclick', 'selectstart'])
      document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { running = false; if (A.Audio) A.Audio.pause(true); }
      else if (!running) { running = true; last = performance.now(); if (A.Audio) A.Audio.pause(false); requestAnimationFrame(loop); }
    });
    render();
    const ld = document.getElementById('ld');
    if (ld) ld.className = 'off';
    // デバッグ・撮影用
    window.__a04 = {
      W, D, step(sec, h) { const n = Math.round(sec / (h || 1 / 60)); for (let i = 0; i < n; i++) step(h || 1 / 60); render(); return W.t; },
      render, pick, throwFish, startShow, tapPenguin, petPenguin, tapEco, hitEco, R,
      sim(dt) { step(dt); },
      tick(sec) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { updatePointers(); step(1 / 60); } render(); return W.t; },
      stop() { running = false; }, go() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } },
    };
    if (!qs.get('manual')) { running = true; last = performance.now(); requestAnimationFrame(loop); }
    window.__ready = true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 30));
  else setTimeout(init, 30);
})();
