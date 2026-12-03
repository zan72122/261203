'use strict';
// ---- game loop, camera, touch, acorns ----
(() => {
  const { add, sub, scl, mad, dot, cross, norm, len, dist, lerp3, mix, clamp, sstep, ease, qmul, qrot, qaa, qlook, qslerp, qnorm, mTRS, mmul, mpt, D2R, TAU } = M;
  const canvas = document.getElementById('c');
  const gl = G.init(canvas);
  if (!gl) return;
  const Q = new URLSearchParams(location.search), rnd = Math.random;
  const model = Model.build(7);
  ChipR.init(model); World.init();
  const game = { items: [], leaves: [], caches: [], drag: null, t: 0, sched: [], idleT: 0, cut: 0 };
  const BUR = World.BUR;
  game.doors = BUR.mounds.map((m, i) => ({ p: [m[0], 0, m[1]], dir: [1, 0], dig: 0, heap: 0, fill: 1, rs: 4.6, seed: 3.3 + i * 4.1, pulse: 0, stone: 1, st: 'door' }));
  const S = Chip.S;
  Chip.init(game);
  const ev = (type, v) => Snd.play(type, v);

  // ---------- camera: a long lens on a tripod, panning and zooming ----------
  const CAM = { pos: [20, 12, 175], tgt: [13, 17, 0], vh: 56 };
  const MAP = { t: [22, 0, 10.5], vh: 43, cy: 158, cz: 106 };   // looking down on the whole patch of ground: the "treasure map"
  let W = 1, H = 1, DPR = 1, aspect = 1.4, quality = Q.get('q') ? +Q.get('q') : 1, fixedQ = !!Q.get('q');
  let VP = M.mat(), PR = M.mat(), cf = [0, 0, -1], cr = [1, 0, 0], cu = [0, 1, 0], tanY = 0.1, tanX = 0.14;
  function camGoal() {
    const m = Q.get('cam') || S.cam.mode, lp = S.lf.p, head = S.sp ? S.sp.P[4] : lp;
    if (game.t < 2.0 && !Q.get('cam')) return { t: [13, 17, 0], vh: 56, w: 1.5 };
    switch (m) {
      case 'wide': return { t: [13, 17, 0], vh: 56, w: 2 };
      case 'close': return { t: [head[0], head[1] - 1.8, head[2]], vh: 17.5, w: 3.2 };
      case 'climb': return { t: [clamp(lp[0] * 0.8 + 1.5, -8, 30), Math.max(lp[1] + 4, 13), 0], vh: 38, w: 2.2, cy: 12 + clamp(lp[1], 0, 30) * 0.8 };
      case 'hollow': return { t: add(World.holeC, [1.2, -0.9, 0]), vh: 24, w: 2.6, cy: 43 };
      case 'dig': { const f = S.cam.focus; return { t: [clamp(f[0], 0, 44), 2.4, f[2] - 2.5], vh: 23, w: 2.6, cy: 46 }; }   // from a little above, to see into the hole
      case 'map': return { t: MAP.t, vh: MAP.vh, w: 1.9, cy: MAP.cy, cz: MAP.cz };
      case 'burrow': return { t: [BUR.view[0], BUR.view[1], BUR.zc], vh: 36, w: 2.3, cy: 5 };      // level with the ground, looking at the earth in section
      default: return { t: [clamp(lp[0], -4, 44), lp[1] + 6.5, lp[2]], vh: 31, w: 2.4 };
    }
  }
  function camUpdate(dt) {
    const g = camGoal(), k = 1 - Math.exp(-dt * g.w);
    CAM.tgt = lerp3(CAM.tgt, g.t, k);
    const kc = 1 - Math.exp(-dt * 1.8);
    CAM.pos = [20, mix(CAM.pos[1], g.cy || 12, kc), mix(CAM.pos[2], g.cz || 175, kc)];   // the photographer stands up to look into the hollow, or climbs high to look down
    CAM.vh = Math.exp(mix(Math.log(CAM.vh), Math.log(g.vh * Math.max(1, 1.36 / aspect)), k));
    const d = dist(CAM.pos, CAM.tgt), fov = 2 * Math.atan(CAM.vh / 2 / d);
    PR = M.persp(fov, aspect, 30, 1600);
    const V = M.lookAt(CAM.pos, CAM.tgt, [0, 1, 0]);
    VP = mmul(PR, V);
    cf = norm(sub(CAM.tgt, CAM.pos)); cr = norm(cross(cf, [0, 1, 0])); cu = cross(cr, cf);
    tanY = Math.tan(fov / 2); tanX = tanY * aspect;
    S.camPos = CAM.pos;
  }
  const rayAt = (x, y) => norm(add(cf, add(scl(cr, (x / W * 2 - 1) * tanX), scl(cu, (1 - y / H * 2) * tanY))));
  const project = p => {
    const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
    return [(x / w * 0.5 + 0.5) * W, (0.5 - y / w * 0.5) * H];
  };
  const pxPerCm = () => H / CAM.vh;

  // ---------- acorns, seeds and other small things with weight ----------
  const KSCALE = { 0: 0.95, 2: 0.95, 3: 0.78, 4: 0.6, 5: 0.5, 7: 0.3, 8: 0.3 }, KREST = { 0: 0.54, 2: 0.3, 3: 0.13, 4: 0.1, 5: 0.07, 7: 0.12, 8: 0.06 };
  function spawnItem(kind, p, v, o) {
    const it = Object.assign({
      kind, p: p.slice(), v: v ? v.slice() : [0, 0, 0], q: qaa(norm([rnd() - .5, rnd() - .5, rnd() - .5]), rnd() * 6), w: [(rnd() - .5) * 14, (rnd() - .5) * 14, (rnd() - .5) * 14],
      state: 'fall', cap: kind === 0 && rnd() < 0.8, seed: rnd() * 10, rad: kind === 3 ? 0.3 : 0.55, scale: 1, claimed: false, age: 0, rest: KREST[kind],
    }, o || {});
    game.items.push(it); return it;
  }
  function stepItem(it, dt) {
    it.age += dt;
    if (it.state === 'debris' && it.age > (it.life || 14)) { it.scale = Math.max(0, it.scale - dt * 0.8); if (it.scale <= 0) it.state = 'gone'; }
    if (it.state !== 'fall') return;
    it.v[1] -= 980 * dt;
    it.p = mad(it.p, it.v, dt);
    const wl = len(it.w); if (wl > 1e-3) it.q = qnorm(qmul(qaa(scl(it.w, 1 / wl), wl * dt), it.q));
    const r = it.rest;
    const dx = it.p[0] - World.TX, dz = it.p[2] - World.TZ, d = Math.hypot(dx, dz), tr = World.trunkR(it.p[1], Math.atan2(dx, dz)) + r;
    if (d < tr) { it.p[0] = World.TX + dx / d * tr; it.p[2] = World.TZ + dz / d * tr; it.v[0] += dx / d * 40; it.v[2] += dz / d * 40; }
    if (it.p[0] > 54) it.v[0] -= 200 * dt; if (it.p[0] < -9 && it.p[2] > 4) it.v[0] += 200 * dt;
    if (it.p[2] > 17) it.v[2] -= 200 * dt; if (it.p[2] < 1) it.v[2] += 200 * dt;
    const gh = it.kind === 7 ? 0 : moundH(it.p[0], it.p[2]);
    if (it.p[1] < r + gh) {
      it.p[1] = r + gh;
      if (gh > 0.3 && it.v[1] < -50) { for (const c of game.caches) { const dx = it.p[0] - c.p[0], dz = it.p[2] - c.p[2], d = Math.hypot(dx, dz); if (d < 3.3) { it.v[0] += dx / (d + 0.2) * 55; it.v[2] += dz / (d + 0.2) * 55; } } }   // it rolls off a mound
      if (it.v[1] < -50) {
        if (it.kind === 0) ev('tock', clamp(-it.v[1] / 300, 0.25, 1)); else if (it.kind !== 7) ev('husk');
        it.v[1] *= -0.3; it.v[0] = it.v[0] * 0.5 + (rnd() - .5) * 20; it.v[2] = it.v[2] * 0.5 + (rnd() - .5) * 10;
        it.w = [(rnd() - .5) * 22, (rnd() - .5) * 22, (rnd() - .5) * 22];
      } else {
        it.v = [0, 0, 0]; it.w = [0, 0, 0]; it.state = (it.kind === 2 || it.kind === 5 || it.kind >= 7) ? 'debris' : 'rest';
        if (it.kind !== 2 && it.kind !== 7) { const ax = qrot(it.q, [1, 0, 0]); ax[1] = 0; it.q = qmul(qlook(len(ax) > 0.05 ? norm(ax) : [1, 0, 0], [0, 1, 0]), qaa([1, 0, 0], it.kind === 0 ? rnd() * 6 : 0)); }
      }
    }
  }
  // what is kept down in the burrow: a few acorns already in the larder, and a bed of dry leaves
  { let a = 12345; const lr = () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; };
    for (let i = 0; i < 5; i++) { spawnItem(0, Chip.larderSlot(i), null, { state: 'larder', slot: i, cap: false, q: qaa(norm([lr() - .5, lr() - .5, lr() - .5]), lr() * 6), w: [0, 0, 0] }); S.larder++; }
    game.nest = [];
    for (let i = 0; i < 22; i++) {
      const u = lr() * 2 - 1, v = lr(), x = BUR.nest[0] + u * 5.2, z = mix(BUR.zb + 0.9, BUR.zc - 0.9, v), back = 1 - v;
      const y = BUR.nest[1] + 0.25 + 1.5 * u * u + 0.9 * back * back + lr() * 0.35;
      game.nest.push({ m: mTRS([x, y, z], qmul(qaa([0, 1, 0], lr() * 6.3), qmul(qaa([0, 0, 1], -u * 0.55), qaa([1, 0, 0], (lr() - .5) * 0.5 - back * 0.35))), [3.1, 3.1, 3.1].map(k => k * (0.8 + 0.45 * lr()))), hue: 0.25 + lr() * 0.5, curl: 0.2 + lr() * 0.35 });
    }
  }
  const crumbs = () => { let n = 0; for (const a of game.items) if (a.kind === 7) n++; return n; };
  const countAcorns = () => game.items.filter(a => a.kind === 0 && (a.state === 'rest' || a.state === 'fall' || a.state === 'drag')).length;
  let spawnT = 1.2;
  function autoSpawn(dt) {
    spawnT -= dt;
    const avail = countAcorns();
    if (spawnT <= 0 && avail < 2 && Chip.pouchCount() + avail < 6 && S.mode !== 'store') {
      spawnT = 2.2 + rnd() * 1.6;
      const cx = S.surface === 'ground' ? S.lf.p[0] : 18;
      const x = clamp(cx + (rnd() < 0.5 ? -1 : 1) * (9 + rnd() * 11), 3, 44), z = 3 + rnd() * 8;
      spawnItem(0, [x, 60 + rnd() * 8, z], [(rnd() - .5) * 8, 0, (rnd() - .5) * 5]);
      spawnLeaf([x + 3 * (rnd() - .5), 52, z + 2 * (rnd() - .5)]);
    }
  }
  // ---------- leaves that drift down ----------
  function spawnLeaf(p, o) {
    if (game.leaves.length > 26) return;
    game.leaves.push(Object.assign({ p: p.slice(), vy: -(16 + rnd() * 10), ph: rnd() * 6, hue: rnd(), size: 2.3 + rnd() * 1.5, yaw: rnd() * 6, roll: rnd() * 6, rv: (rnd() - .5) * 5, amp: 4 + rnd() * 5, state: 'fall', age: 0, curl: 0.15 + rnd() * 0.3, x0: p[0], z0: p[2] }, o || {}));
  }
  let leafT = 0.5;
  function stepLeaves(dt) {
    leafT -= dt;
    if (leafT <= 0) { leafT = 1.6 + rnd() * 2.6; spawnLeaf([-6 + rnd() * 58, 56 + rnd() * 8, -12 + rnd() * 26]); }
    for (const l of game.leaves) {
      l.age += dt;
      if (l.state === 'fall') {
        l.p[1] += l.vy * dt * (0.75 + 0.25 * Math.sin(l.age * 3.1 + l.ph));
        l.p[0] = l.x0 + Math.sin(l.age * 1.7 + l.ph) * l.amp; l.p[2] = l.z0 + Math.cos(l.age * 1.3 + l.ph) * l.amp * 0.4;
        l.roll += l.rv * dt; l.yaw += 0.8 * dt;
        const dx = l.p[0] - World.TX, dz = l.p[2] - World.TZ, d = Math.hypot(dx, dz), tr = World.trunkR(l.p[1], Math.atan2(dx, dz)) + 1;
        if (d < tr) { l.x0 += dx / d * (tr - d); l.z0 += dz / d * (tr - d); }
        const gh = 0.18 + moundH(l.p[0], l.p[2]);
        if (l.p[1] <= gh) { l.p[1] = gh; l.state = 'rest'; l.age = 0; l.roll = (rnd() - .5) * 0.3; if (Math.abs(l.p[2] - 6) < 14) ev('leaf', 0.5); }
      } else {
        for (const c of game.caches) if (c.st === 'work') {          // scratched aside
          const dx = l.p[0] - c.p[0], dz = l.p[2] - c.p[2], d = Math.hypot(dx, dz) || 0.01;
          if (d < 5.2) { const v = (5.6 - d) * 9 * dt; l.p[0] += dx / d * v; l.p[2] += dz / d * v; l.yaw += 5 * dt; }
        }
        l.p[1] = 0.18 + moundH(l.p[0], l.p[2]);
        if (l.age > 22) { l.size -= dt * 1.2; if (l.size <= 0.1) l.state = 'gone'; }
      }
    }
    game.leaves = game.leaves.filter(l => l.state !== 'gone');
  }
  // ---------- the places where acorns lie buried ----------
  function stepSites(dt) {
    let gone = false;
    for (const c of game.caches) {
      c.age += dt; c.pulse *= Math.exp(-dt * 8);
      if (c.st === 'empty') {                     // dug up and left behind: wind and leaves close it again
        c.left += dt;
        if (c.left > 9) { const k = dt / 5; c.dig = Math.max(0, c.dig - k); c.heap = Math.max(0, c.heap - k); c.rs = Math.max(0, c.rs - k * 4.2); if (c.rs <= 0) { c.st = 'gone'; gone = true; } }
      }
    }
    if (gone) game.caches = game.caches.filter(c => c.st !== 'gone');
  }
  const moundH = (x, z) => {
    let h = 0;
    for (const c of game.caches) if (c.fill > 0) { const dx = x - c.p[0], dz = z - c.p[2], t = 1 - (dx * dx + dz * dz) / 10.89; if (t > 0) h = Math.max(h, 1.6 * c.fill * t * Math.sqrt(t)); }
    for (const c of game.doors) { const dx = x - c.p[0], dz = z - c.p[2], t = 1 - (dx * dx + dz * dz) / 8.4; if (t > 0) h = Math.max(h, 1.9 * Math.pow(t, 0.55)); }   // the stone by each door
    return h;
  };
  const siteU = new Float32Array(World.NSITE * 4);
  function fillSites() {
    siteU.fill(0);
    const n = Math.min(game.caches.length, World.NSITE);
    for (let i = 0; i < n; i++) { const c = game.caches[i]; siteU[i * 4] = c.p[0]; siteU[i * 4 + 1] = c.p[2]; siteU[i * 4 + 2] = 1; siteU[i * 4 + 3] = c.rs; }
  }
  // ---------- touching the world ----------
  let shakeCd = 0;
  function shakeTree() {
    if (shakeCd > 0) { ev('leaf'); return; }
    shakeCd = 0.9; ev('rustle');
    const n = 2 + (rnd() < 0.5 ? 1 : 0), room = Math.max(0, 9 - countAcorns());
    for (let i = 0; i < Math.min(n, room); i++) game.sched.push({ t: game.t + 0.15 + i * 0.22 + rnd() * 0.15, fn: () => spawnItem(0, [6 + rnd() * 36, 58 + rnd() * 8, 3 + rnd() * 8], [(rnd() - .5) * 14, 0, (rnd() - .5) * 6]) });
    for (let i = 0; i < 9; i++) game.sched.push({ t: game.t + rnd() * 0.7, fn: () => spawnLeaf([-8 + rnd() * 56, 50 + rnd() * 14, -8 + rnd() * 22], { vy: -(24 + rnd() * 16) }) });
    Chip.poke('shake');
  }
  function handleEvents() {
    for (const e of S.ev) {
      if (e.type === 'cap') spawnItem(2, e.p, [(rnd() - .5) * 30, 25 + rnd() * 20, 8 + rnd() * 14], { cap: false });
      else if (e.type === 'husk') spawnItem(5, add(e.p, [0, 0.2, 0.3]), [(rnd() - .5) * 26, 14 + rnd() * 16, 6 + rnd() * 12], {});
      else if (e.type === 'soil') { if (crumbs() < 90) { const k = 0.35 + rnd() * rnd() * 1.1; spawnItem(7, e.p, e.vel, { sx: [k * (0.7 + rnd() * 0.8), k * (0.5 + rnd() * 0.5), k * (0.7 + rnd() * 0.8)], life: 2.5 + rnd() * 3, rad: 0.2 }); } continue; }
      else if (e.type === 'shell') { spawnItem(8, add(e.p, [0, -0.2, 0.3]), [(rnd() - .5) * 30, 10 + rnd() * 18, 6 + rnd() * 14], { sx: [0.7 + rnd() * 0.5, 0.22, 0.5 + rnd() * 0.4], life: 9 }); continue; }
      ev(e.type, e.v);
    }
    S.ev.length = 0;
  }
  // bowls of food in the corner (drawn as a little still life close to the lens)
  const DISH = [{ kind: 0, x: 0, y: 0 }, { kind: 3, x: 0, y: 0 }];
  let dishR = 52;
  function layoutHud() {
    dishR = clamp(Math.min(W, H) * 0.068, 40, 64);
    DISH[0].x = W - dishR * 3.55; DISH[0].y = H - dishR * 1.35;
    DISH[1].x = W - dishR * 1.3; DISH[1].y = H - dishR * 1.35;
  }
  const hitDish = (x, y) => { for (let i = 0; i < 2; i++) if (Math.hypot(x - DISH[i].x, y - DISH[i].y + dishR * 0.2) < dishR * 1.25) return i; return -1; };
  const dragPoint = (x, y) => {
    const d = rayAt(x, y - Math.max(36, dishR * 0.8)), zp = clamp(S.surface === 'ground' ? S.lf.p[2] : 7, 4, 10);
    const t = (zp - CAM.pos[2]) / d[2], p = mad(CAM.pos, d, t);
    p[1] = Math.max(p[1], 0.9); p[0] = clamp(p[0], -8, 54); return p;
  };
  // every finger is followed on its own; only one of them can carry food at a time
  const ptrs = new Map();
  const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const pressedDish = i => { for (const p of ptrs.values()) if (p.dish === i) return true; return false; };
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault(); Snd.start(); game.idleT = 0;
    const [x, y] = pos(e);
    const p = { x0: x, y0: y, x, y, moved: false, item: null, dish: hitDish(x, y) };
    ptrs.set(e.pointerId, p);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
    if (p.dish >= 0) ev('take');
  }, { passive: false });
  canvas.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return; e.preventDefault();
    const [x, y] = pos(e); p.x = x; p.y = y;
    if (Math.hypot(x - p.x0, y - p.y0) > 14) p.moved = true;
    if (p.dish >= 0 && p.moved && !p.item && !game.drag) {
      const k = DISH[p.dish].kind;
      p.item = spawnItem(k, dragPoint(x, y), null, { state: 'drag', cap: false, w: [0, 0, 0] });
      p.item.q = qlook([1, 0, 0.2], [0, 1, 0]);
      game.drag = { item: p.item }; Chip.dragStarted();
    }
    if (p.item && p.item.state === 'drag') { const d = dragPoint(x, y); p.item.v = scl(sub(d, p.item.p), 8); p.item.p = d; }
  }, { passive: false });
  const up = cancelled => e => {
    Snd.start();
    const p = ptrs.get(e.pointerId); if (!p) return; e.preventDefault(); ptrs.delete(e.pointerId);
    const [x, y] = pos(e);
    if (p.item) {
      if (p.item.state === 'drag') { p.item.state = 'fall'; p.item.v = [clamp(p.item.v[0], -60, 60), 0, 0]; p.item.w = [(rnd() - .5) * 10, (rnd() - .5) * 10, (rnd() - .5) * 10]; }
      if (game.drag && game.drag.item === p.item) game.drag = null;
    } else if (cancelled) { /* nothing */ }
    else if (p.dish >= 0) tossFromDish(p.dish);
    else if (!p.moved) tap(x, y);
  };
  canvas.addEventListener('pointerup', up(false), { passive: false });
  canvas.addEventListener('pointercancel', up(true), { passive: false });
  ['touchend', 'click'].forEach(n => document.addEventListener(n, () => Snd.start(), { passive: true }));
  ['touchstart', 'touchmove', 'gesturestart', 'contextmenu', 'dblclick', 'selectstart'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
  function tossFromDish(i) {
    // a tap on a bowl: one piece is tossed onto the ground near the animal
    const k = DISH[i].kind;
    if (k === 0 && countAcorns() >= 9) return;
    const from = dragPoint(DISH[i].x, DISH[i].y - dishR * 0.6);
    const tx = S.surface === 'ground' ? clamp(S.lf.p[0] + (S.lf.p[0] > 30 ? -1 : 1) * (9 + rnd() * 5), 3, 46) : 14 + rnd() * 10, tz = clamp(S.surface === 'ground' ? S.lf.p[2] + (rnd() - .5) * 4 : 6, 3, 11);
    const T = 0.45, vy = (0.6 - from[1]) / T + 0.5 * 980 * T;
    spawnItem(k, from, [(tx - from[0]) / T, vy, (tz - from[2]) / T], { cap: false });
    Chip.poke('toss');
  }
  function tap(x, y) {
    const c = project(S.sp.P[1]), hp = project(mpt(Chip.headM(), [1, 0, 0])), r = Math.max(48, pxPerCm() * 4.6);
    if (Math.hypot(x - c[0], y - c[1]) < r || Math.hypot(x - hp[0], y - hp[1]) < r * 0.75) { Chip.poke('tap'); return; }
    // a mound with an acorn under it? the animal comes and digs it up
    let near = null, nd = Math.max(44, pxPerCm() * 3.4);
    for (const m of game.caches) if (m.st === 'buried') { const q = project([m.p[0], 0.8, m.p[2]]), dd = Math.hypot(x - q[0], y - q[1]); if (dd < nd) { nd = dd; near = m; } }
    if (near) { near.pulse = 0.4; ev('pat', 0.8); Chip.poke('dig', near); return; }
    // one of the doors of the burrow? then down it goes
    if (game.cut <= 0) for (const h of [BUR.A, BUR.B, ...BUR.mounds]) { const q = project([h[0], 0.8, h[1]]); if (Math.hypot(x - q[0], y - q[1]) < Math.max(44, pxPerCm() * 3.2)) { ev('pat', 0.6); Chip.poke('burrow'); return; } }
    const d = rayAt(x, y), o = CAM.pos;
    // tree trunk?
    const ox = o[0] - World.TX, oz = o[2] - World.TZ, R = World.R0 + 1.5;
    const A = d[0] * d[0] + d[2] * d[2], Bq = 2 * (ox * d[0] + oz * d[2]), Cq = ox * ox + oz * oz - R * R, disc = Bq * Bq - 4 * A * Cq;
    if (disc > 0) { const t = (-Bq - Math.sqrt(disc)) / (2 * A); if (t > 0 && o[1] + d[1] * t > 0.5) { shakeTree(); return; } }
    if (d[1] < -1e-4) {
      const t = -o[1] / d[1], p = mad(o, d, t);
      if (p[2] > -9 && p[2] < 40 && p[0] > -12 && p[0] < 58) {
        ev('leaf', 1.2); for (let i = 0; i < 2; i++) spawnLeaf([p[0] + (rnd() - .5) * 3, 2.5 + rnd() * 2, clamp(p[2], 0, 16) + (rnd() - .5) * 2], { vy: -7, amp: 1.5, size: 1.8 + rnd() });
        Chip.poke('call', [p[0], 0, clamp(p[2], 1.5, 14)], [p[0], 0, p[2]]); return;
      }
    }
    // anywhere else: the wind brings a leaf down from there
    const t = (4 - o[2]) / d[2], p = mad(o, d, t);
    spawnLeaf(p, { vy: -(14 + rnd() * 8) }); ev('leaf', 1); shakeCd = Math.max(shakeCd, 0.1);
  }

  // ---------- simulation ----------
  function step(dt) {
    game.t += dt; game.idleT += dt; shakeCd -= dt;
    for (let i = game.sched.length - 1; i >= 0; i--) if (game.sched[i].t <= game.t) { game.sched[i].fn(); game.sched.splice(i, 1); }
    autoSpawn(dt);
    for (const it of game.items) stepItem(it, dt);
    stepSites(dt);
    if (game.drag && game.drag.item.state !== 'drag') { game.drag = null; }
    Chip.update(dt);
    game.cut = clamp(game.cut + ((Q.get('cam') || S.cam.mode) === 'burrow' ? dt / 0.9 : -dt / 0.75), 0, 1);     // the ground in front of the burrow lifts away, or comes back
    game.items = game.items.filter(a => a.state !== 'gone');
    stepLeaves(dt);
    handleEvents();
    camUpdate(dt);
    Snd.update(dt);
  }
  // ---------- drawing ----------
  const occ = new Float32Array(40), occNone = new Float32Array(40);
  function fillOcc() {
    occ.fill(0); let n = 0;
    const put = (p, r) => { if (n < 10) { occ[n * 4] = p[0]; occ[n * 4 + 1] = p[1]; occ[n * 4 + 2] = p[2]; occ[n * 4 + 3] = r; n++; } };
    const sp = S.sp;
    put(lerp3(sp.P[0], sp.P[1], 0.45), 2.3); put(lerp3(sp.P[1], sp.P[2], 0.8), 2.1); put(mpt(Chip.headM(), [0.9, 0, 0]), 1.45); put(S.tailPts[4], 0.9);
    for (const it of game.items) if ((it.kind === 0 || it.kind === 3) && (it.state === 'rest' || it.state === 'fall' || it.state === 'drag' || it.state === 'held') && n < 10) put(it.p, it.kind === 0 ? 0.6 : 0.35);
  }
  const hudM = (cx, cy, s, tilt, local) => mmul(mmul(mTRS([cx, H - cy, 0], qaa([1, 0, 0], tilt), [s, s, s]), local), M.mat());
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * (quality < 0.7 ? 0.8 : 1);
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    if (w !== W || h !== H || dpr !== DPR) {
      W = w; H = h; DPR = dpr; aspect = W / H;
      canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
      layoutHud();
    }
  }
  function render(dt) {
    resize();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.3, 0.33, 0.2, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    fillOcc();
    fillSites();
    const cut = game.cut * game.cut * (3 - 2 * game.cut), cutZ = game.cut > 0 ? mix(125, BUR.zc, cut) : 1e5;
    const env = { vp: VP, cam: CAM.pos, time: game.t, occ, expo: 1.0, cr, cu, cf, tan: [tanX, tanY], bgc: [0.50, 0.46, 0.25], sites: siteU, cutZ, cut };
    World.drawScene(env);
    World.drawSites(env, game.caches.length > World.NSITE ? game.caches.slice(0, World.NSITE) : game.caches);
    World.drawSites(env, game.doors);
    if (game.cut > 0) World.drawBurrow(env);
    World.beginProps(env, false);
    for (const it of game.items) {
      if (it.state === 'pouched' || it.state === 'gone' || it.hidden) continue;
      if (it.state === 'larder' ? game.cut <= 0 : (it.p[2] > cutZ - 0.4 && it.state !== 'drag')) continue;       // the larder shows only in section; nothing is left hanging where the ground was
      const s = KSCALE[it.kind] * it.scale * (it.state === 'drag' ? 1.25 : 1);
      if (s <= 0.01) continue;
      const k = it.kind === 0 ? (it.cap ? 0 : 1) : it.kind;
      World.drawProp(k, mTRS(it.p, it.q, it.sx ? [s * it.sx[0], s * it.sx[1], s * it.sx[2]] : [s, s, s]), { seed: it.seed, inHole: it.inHole && (it.state === 'pile' || it.state === 'toss' || it.state === 'held'), shade: it.state === 'held' ? S.shade : it.state === 'larder' ? 0.8 : 1, peel: it.peel });
    }
    ChipR.setBones(S.W, dt);
    const lod = clamp(pxPerCm() * DPR / 2 / 26, 0.3, 1) * quality;
    ChipR.draw({ vp: VP, cam: CAM.pos, time: game.t, occ, occSelf: occNone, expo: 1.0, px: PR[5] * canvas.height / 2, pouch: S.pouchW, pouchN: S.pouchN, lid: Chip.lids(), nose: (0.012 + 0.03 * Math.min(S.sniff, 1)) * Math.sin(game.t * 34) * (0.4 + 0.6 * M.vnoise1(game.t * 2.3)), shade: S.shade, lod: clamp(lod, 0.22, 1), wind: [0.02 * Math.sin(game.t * 0.7), 0, 0.012 * Math.sin(game.t * 0.9 + 1)] });
    World.beginLeaves(env);
    if (game.cut > 0) for (const l of game.nest) World.drawLeaf(l.m, l.hue, l.curl);
    for (const l of game.leaves) {
      if (l.p[2] > cutZ - 0.4) continue;
      const q = qmul(qaa([0, 1, 0], l.yaw), qmul(qaa([1, 0, 0], l.state === 'fall' ? l.roll : l.roll), qaa([0, 0, 1], l.state === 'fall' ? Math.sin(l.age * 2.3 + l.ph) * 0.9 : 0)));
      World.drawLeaf(mTRS(l.p, q, [l.size, l.size, l.size]), l.hue, l.curl);
    }
    World.endLeaves();
    World.drawBackground(env);      // last: only the pixels still empty pay for the bokeh
    // --- the bowls ---
    if (Q.get('hud') === '0') return;
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const HP = new Float32Array([2 / W, 0, 0, 0, 0, 2 / H, 0, 0, 0, 0, -1 / 900, 0, -1, -1, 0, 1]);
    const henv = { vp: HP, cam: [W / 2, H / 2, 4000], time: game.t, occ: occNone, expo: 1.0 };
    World.beginProps(henv, true);
    const tilt = 0.95, s = dishR / 1.72, hint = game.idleT > 9 ? 1 : 0;
    for (let i = 0; i < 2; i++) {
      const dsh = DISH[i], press = pressedDish(i) ? 0.93 : 1;
      World.drawProp(6, hudM(dsh.x, dsh.y, s * press, tilt, mTRS([0, 0, 0], qaa([0, 0, 1], Math.PI / 2))), { seed: i });
      const n = i === 0 ? 6 : 11;
      for (let k = 0; k < n; k++) {
        const a = k * 2.4 + i, rr = (i === 0 ? 0.72 : 0.8) * Math.sqrt((k + 0.3) / n), top = i === 0 ? (k === n - 1 ? 0.5 : 0) : (k > 7 ? 0.14 : 0);
        const hop = hint && k === n - 1 ? Math.abs(Math.sin(game.t * 5)) * 0.5 * Math.max(0, Math.sin(game.t * 1.2)) : 0;
        const lp = [Math.cos(a) * rr, 0.42 + top + hop, Math.sin(a) * rr], sc = i === 0 ? 0.62 : 0.66;
        const lq = qmul(qaa([0, 1, 0], a * 1.7 + 0.5), qaa([0, 0, 1], i === 0 ? (k === n - 1 ? 0.35 : 0.1 * Math.sin(k * 3)) : 0));
        World.drawProp(i === 0 ? (k % 3 === 0 ? 0 : 1) : 3, hudM(dsh.x, dsh.y, s * press, tilt, mTRS(lp, lq, [sc, sc, sc])), { seed: k * 1.3 + i });
      }
    }
    gl.bindVertexArray(null);
  }
  // ---------- main loop with a little self-tuning of the fur density ----------
  let last = performance.now(), avg = 16, slowT = 0, fastT = 0;
  function frame(now) {
    const raw = (now - last) / 1000; last = now;
    const dt = clamp(raw, 0.001, 0.05);
    step(dt); render(dt);
    if (!fixedQ) {
      avg += (raw * 1000 - avg) * 0.05;
      if (avg > 26) { slowT += raw; fastT = 0; } else if (avg < 18.5) { fastT += raw; slowT = 0; } else { slowT = 0; fastT = 0; }
      if (slowT > 1.5 && quality > 0.4) { quality = Math.max(0.4, quality - 0.15); slowT = 0; }
      if (fastT > 6 && quality < 1) { quality = Math.min(1, quality + 0.1); fastT = 0; }
    }
    if (!Q.get('still')) requestAnimationFrame(frame); else window.DONE = true;
  }
  document.addEventListener('visibilitychange', () => { Snd.pause(document.hidden); last = performance.now(); });
  window.addEventListener('resize', resize);
  resize(); camUpdate(0.016);
  const T0 = +(Q.get('t') || 0);
  while (game.t < T0) step(1 / 60);
  ChipR.snapLag();
  window.GAME = { game, S, CAM, tap: (x, y) => tap(x, y), step, draw: () => render(1 / 60), project, burrow: () => Chip.poke('burrow'), info: () => ({ t: game.t, cut: game.cut, state: S.state, mode: S.mode, pouch: Chip.pouchCount(), pile: S.pile, items: game.items.length, caches: game.caches.filter(c => c.st === 'buried').length, sites: game.caches.length, lf: S.lf.p.map(v => +v.toFixed(1)), quality, cam: S.cam.mode }) };
  requestAnimationFrame(frame);
})();
