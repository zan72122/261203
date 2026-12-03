'use strict';
// ---- the chipmunk's body language and behaviour ----
const Chip = (() => {
  const { add, sub, scl, mad, dot, cross, norm, len, dist, lerp3, mix, clamp, sstep, ease, qmul, qrot, qaa, qlook, qslerp, mpt, mdir, minvA, D2R, TAU } = M;
  const D = D2R, rnd = Math.random;
  const I = { PEL: 0, A: 3, Y: 8, R0: 13, RH: 14, H: 15, T: 18, FP: 21, FY: 22, HC: 23, HF: 24, HU: 27, HP: 30, LP: 33, TE: 36, TY: 43, N: 50 };
  const mk = o => {
    const p = new Float32Array(I.N);
    p.set(o.pel, 0); for (let i = 0; i < 5; i++) p[I.A + i] = o.A[i] * D;
    p.set(o.h, I.H); p.set(o.t, I.T); p[I.FP] = (o.fp || 0) * D; p[I.FY] = (o.fy || 0) * D; p[I.HC] = o.hc || 0;
    p.set(norm(o.hf || [1, 0, 0.12]), I.HF); p.set(norm(o.hu || [0, 1, 0]), I.HU); p.set(o.hp || [-1, 0.1, 0.4], I.HP); p.set(o.lp || [1, 0.2, 0.3], I.LP);
    for (let i = 0; i < 7; i++) { p[I.TE + i] = (o.te ? o.te[i] : 10) * D; p[I.TY + i] = (o.ty ? o.ty[i] : 0) * D; }
    return p;
  };
  const POSE = {
    fours: mk({ pel: [-3.5, 3.6, 0], A: [16, -8, -12, 10, -8], h: [2.9, 0.3, 1.35], t: [-1.6, 0.2, 1.85], fp: 14, fy: 8, te: [8, 12, 18, 26, 36, 48, 60] }),
    rest: mk({ pel: [-3.3, 3.25, 0], A: [22, -4, -20, 2, -6], h: [2.6, 0.3, 1.3], t: [-1.2, 0.2, 1.9], fp: 6, fy: 10, te: [0, 2, 4, 8, 14, 22, 30] }),
    sit: mk({ pel: [-0.9, 2.2, 0], A: [62, 78, 55, 20, -22], h: [5.3, 7.4, 0.55], t: [2.4, 0.2, 2.0], fp: 0, fy: 14, hf: [0.45, 0.8, -0.35], hu: [0.3, 0.1, 1], hp: [-0.5, -0.8, 0.45], lp: [1, 0.5, 0.45], hc: 0.5, te: [-2, 0, 4, 10, 22, 40, 58] }),
    stand: mk({ pel: [-0.3, 2.5, 0], A: [78, 88, 80, 58, 2], h: [2.5, 7.5, 0.75], t: [2.3, 0.2, 1.9], fp: 0, fy: 12, hf: [0.5, -0.85, 0], hu: [0.85, 0.5, 0], hp: [-0.6, -0.6, 0.5], lp: [1, 0.5, 0.45], hc: 0.6, te: [0, 0, 2, 6, 12, 20, 30] }),
    sniff: mk({ pel: [-3.5, 3.5, 0], A: [14, -12, -24, -30, -50], h: [3.0, 0.3, 1.3], t: [-1.6, 0.2, 1.85], fp: 14, fy: 8, te: [14, 18, 22, 26, 30, 34, 38] }),
    dig: mk({ pel: [-3.3, 3.6, 0], A: [10, -12, -20, -10, -35], h: [4.6, 0.2, 0.7], t: [-1.7, 0.2, 1.95], fp: 14, fy: 12, hp: [-0.6, 0.5, 0.75], te: [30, 40, 48, 52, 50, 44, 36] }),
    digOver: mk({ pel: [-3.2, 3.1, 0], A: [26, 14, 6, -18, -60], h: [4.8, 0.9, 0.8], t: [-1.7, 0.2, 2.0], fp: 10, fy: 14, hp: [-0.7, 0.4, 0.7], te: [16, 22, 28, 32, 34, 34, 32] }),
    digUp: mk({ pel: [-3.4, 3.45, 0], A: [16, -6, -14, -8, -24], h: [3.3, 0.3, 1.15], t: [-1.7, 0.2, 1.9], fp: 14, fy: 10, hc: 0.4, te: [20, 26, 32, 36, 38, 38, 36] }),
    climb: mk({ pel: [-3.2, 2.15, 0], A: [4, 0, 2, 14, 12], h: [5.4, 0.3, 2.2], t: [-3.6, 0.25, 2.6], fp: -4, fy: 40, hf: [0.85, 0, 0.5], hp: [-0.3, 0.4, 1], lp: [0.2, 0.4, 1], hc: 0.5, te: [-6, -6, -4, -2, 0, 2, 4] }),
    climbDown: mk({ pel: [-3.2, 2.15, 0], A: [4, 0, 2, 16, 22], h: [5.2, 0.3, 2.2], t: [-4.6, 0.25, 2.3], fp: -4, fy: 150, hf: [0.85, 0, 0.5], hp: [-0.3, 0.4, 1], lp: [-0.2, 0.4, 1], hc: 0.5, te: [-6, -6, -4, -2, 0, 2, 4] }),
    curl: mk({ pel: [-2.4, 2.25, 0], A: [28, 4, -28, -40, -20], h: [2.9, 0.25, 0.7], t: [-0.4, 0.2, 1.95], fp: 4, fy: 16, hc: 0.5, te: [-4, -2, 0, 2, 4, 6, 8], ty: [34, 70, 104, 132, 152, 166, 174] }),
    hop: [
      mk({ pel: [-3.9, 4.4, 0], A: [6, -2, -6, 6, -6], h: [5.4, 1.7, 1.0], t: [-5.7, 1.7, 1.5], fp: 110, fy: 6, te: [22, 26, 30, 32, 34, 36, 38] }),
      mk({ pel: [-3.6, 3.7, 0], A: [10, -6, -14, 4, -4], h: [3.6, 0.3, 1.2], t: [-4.6, 1.2, 1.6], fp: 80, fy: 6, te: [26, 32, 38, 42, 44, 46, 48] }),
      mk({ pel: [-2.6, 4.3, 0], A: [38, 4, -30, -4, -2], h: [2.0, 0.4, 1.1], t: [0.6, 0.25, 2.1], fp: 10, fy: 12, te: [34, 40, 46, 50, 52, 52, 50] }),
      mk({ pel: [-3.2, 4.2, 0], A: [22, 6, -8, 8, -4], h: [4.4, 2.0, 1.0], t: [-2.6, 0.2, 1.9], fp: 35, fy: 8, te: [28, 32, 36, 40, 42, 44, 44] }),
    ],
  };
  const HOPK = [0, 0.3, 0.55, 0.8];
  const hopPose = (ph, out) => {
    ph = ph - Math.floor(ph);
    let i = 3; for (let k = 0; k < 4; k++) if (ph >= HOPK[k]) i = k;
    const a = HOPK[i], b = i === 3 ? 1 : HOPK[i + 1], t = (ph - a) / (b - a);
    const p0 = POSE.hop[(i + 3) % 4], p1 = POSE.hop[i], p2 = POSE.hop[(i + 1) % 4], p3 = POSE.hop[(i + 2) % 4];
    const t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < I.N; c++) out[c] = 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3);
    return out;
  };

  const S = {
    lf: { p: [24, 0, 7], q: qlook([1, 0, 0.0001], [0, 1, 0]) }, heading: 0, surface: 'ground',
    x: new Float32Array(POSE.fours), v: new Float32Array(I.N), goal: new Float32Array(POSE.fours), w: 22, add: new Float32Array(I.N),
    look: { target: null, yaw: 0, pit: 0, vy: 0, vp: 0, wgt: 0 },
    blinkT: 2, blink: 0, squint: 0, shut: 0, larder: 0, wake: false, ear: [0, 0], earV: [0, 0], whisk: 0, sniff: 0, breath: 0, breathRate: 2.4,
    ov: [{ w: 0, p: [0, 0, 0], g: 0 }, { w: 0, p: [0, 0, 0], g: 0 }, { w: 0, p: [0, 0, 0], g: 0 }, { w: 0, p: [0, 0, 0], g: 0 }], // handL handR footL footR
    tail: null, tailPrev: null, tailKick: 0,
    pouch: [[], []], pouchW: new Float32Array(56), pouchN: 0, mode: 'free', claim: null, inHollow: false,
    held: null, heldScale: 1,
    hand: null, foot: null, sp: null, W: null, J: null,
    ev: [], dt: 0.016, time: 0, cam: { mode: 'wide', focus: [20, 6, 5] }, camPos: [20, 12, 175],
    busy: false, state: 'idle', shade: 1, pile: 0, wantReact: 0, jig: 0,
  };
  const ev = (type, p, v) => S.ev.push({ type, p: p || S.lf.p.slice(), v: v == null ? 1 : v });
  const setGoal = (p, w) => { S.goal.set(p); if (w) S.w = w; };
  const lfX = () => qrot(S.lf.q, [1, 0, 0]), lfY = () => qrot(S.lf.q, [0, 1, 0]), lfZ = () => qrot(S.lf.q, [0, 0, 1]);
  const toW = p => add(S.lf.p, qrot(S.lf.q, p));
  const groundQ = h => qlook([Math.cos(h), 0, Math.sin(h)], [0, 1, 0]);
  const headM = () => S.W[Rig.B.head];
  const mouthW = () => mpt(headM(), [2.55, -0.72, 0]);

  // ---------- cheek pouches ----------
  const SLOT = [[1.15, -0.52, 1.04, 0.78], [0.02, -0.62, 1.40, 0.84], [-1.08, -0.5, 1.52, 0.84], [-0.2, -1.32, 1.06, 0.78]];
  const MOUTHC = [2.0, -0.5, 0.5];
  const pouchCount = () => S.pouch[0].length + S.pouch[1].length;
  const slotPos = (side, k, n) => { const s = SLOT[k], sg = side ? 1 : -1; return [s[0], s[1], (s[2] + 0.12 * Math.max(0, n - 1 - k)) * sg]; };
  let headPrevP = null, headPrevV = [0, 0, 0];
  function pouchUpdate(dt) {
    const hm = headM(), hp = [hm[12], hm[13], hm[14]];
    let acc = [0, 0, 0];
    if (headPrevP && dt > 0) { const vel = scl(sub(hp, headPrevP), 1 / dt); acc = scl(sub(vel, headPrevV), 1 / dt); headPrevV = vel; }
    headPrevP = hp;
    const inv = minvA(hm), al = mdir(inv, acc);
    for (let k = 0; k < 3; k++) al[k] = clamp(al[k], -3000, 3000);
    let n = 0; const out = S.pouchW;
    for (let side = 0; side < 2; side++) {
      const list = S.pouch[side], sg = side ? 1 : -1;
      let cx = [0, 0, 0], cnt = 0;
      list.forEach((a, k) => {
        if (!a.free) { const tp = slotPos(side, k, list.length); for (let c = 0; c < 3; c++) a.pos[c] += (tp[c] - a.pos[c]) * (1 - Math.exp(-dt * 9)); a.r += (SLOT[k][3] - a.r) * (1 - Math.exp(-dt * 8)); }
        // wobble: the load lags behind when the head moves
        for (let c = 0; c < 3; c++) { a.jv[c] = (a.jv[c] + dt * (-a.j[c] * 420 - al[c] * 0.5)) / (1 + 16 * dt + 420 * dt * dt); a.j[c] = clamp(a.j[c] + a.jv[c] * dt, -0.3, 0.3); }
        const p = add(a.pos, a.j), w = mpt(hm, p);
        out[n * 4] = w[0]; out[n * 4 + 1] = w[1]; out[n * 4 + 2] = w[2]; out[n * 4 + 3] = a.r + 0.1; n++;
        if (!a.free) { cx = add(cx, p); cnt++; }
      });
      if (cnt >= 2) { // the sac skin spans between the lumps
        const c = scl(cx, 1 / cnt); c[2] -= 0.55 * sg; const w = mpt(hm, c);
        out[n * 4] = w[0]; out[n * 4 + 1] = w[1]; out[n * 4 + 2] = w[2]; out[n * 4 + 3] = 0.62 + 0.2 * cnt; n++;
      }
    }
    S.pouchN = n;
  }

  // ---------- per-frame body solve ----------
  const tmpPose = { pel: [0, 0, 0], A: [0, 0, 0, 0, 0], Y: [0, 0, 0, 0, 0], roll0: 0, rollH: 0 };
  function solve(dt) {
    const x = S.x, v = S.v, g = S.goal, w = S.w, z = 0.82;
    const sub2 = dt > 0.02 ? 2 : 1, h = dt / sub2, den = 1 / (1 + 2 * z * w * h + w * w * h * h);
    for (let s2 = 0; s2 < sub2; s2++) for (let c = 0; c < I.N; c++) { v[c] = (v[c] + h * w * w * (g[c] - x[c])) * den; x[c] += v[c] * h; }
    const ad = S.add;
    // look: head turns in quick snaps
    const L = S.look; let ty = 0, tp = x[I.A + 4] + ad[I.A + 4];
    if (L.target && S.sp) {
      const hp = S.sp.P[4], q3 = S.sp.Q[2];
      const d = norm(sub(L.target, add(hp, [0, 0.4, 0])));
      const iq = [-q3[0], -q3[1], -q3[2], q3[3]], dl = qrot(iq, d);
      // direction in the thorax frame -> yaw about the dorsal axis and pitch
      ty = clamp(Math.atan2(dl[2], Math.hypot(dl[0], dl[1])), -1.45, 1.45);
      const basePit = x[I.A + 2];
      tp = clamp(basePit + Math.atan2(dl[1], dl[0]), x[I.A + 4] - 0.9, x[I.A + 4] + 0.9);
      tp = mix(x[I.A + 4] + ad[I.A + 4], tp, L.wgt);
      ty *= L.wgt;
    }
    let r = M.spring(L.yaw, L.vy, ty, 30, 0.9, dt); L.yaw = r[0]; L.vy = r[1];
    r = M.spring(L.pit, L.vp, tp, 30, 0.9, dt); L.pit = r[0]; L.vp = r[1];
    const P = tmpPose;
    for (let i = 0; i < 3; i++) P.pel[i] = x[i] + ad[i];
    for (let i = 0; i < 5; i++) { P.A[i] = x[I.A + i] + ad[I.A + i]; P.Y[i] = x[I.Y + i] + ad[I.Y + i]; }
    P.A[4] = L.pit; P.Y[3] += L.yaw * 0.4; P.Y[4] += L.yaw * 0.6; P.A[3] += (L.pit - x[I.A + 4]) * 0.25;
    P.roll0 = x[I.R0] + ad[I.R0]; P.rollH = x[I.RH] + ad[I.RH] + L.yaw * 0.12;
    const sp = S.sp = Rig.spine(S.lf.p, S.lf.q, P);
    const q = S.lf.q;
    // limbs
    S.hand = S.hand || [{}, {}]; S.foot = S.foot || [{}, {}];
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1, hd = S.hand[s], ft = S.foot[s];
      let hp = toW([x[I.H] + ad[I.H], x[I.H + 1] + ad[I.H + 1], (x[I.H + 2] + ad[I.H + 2]) * sg]);
      const oh = S.ov[s]; if (oh.w > 0) hp = lerp3(hp, oh.p, oh.w);
      hd.p = hp; hd.fwd = qrot(q, [x[I.HF], x[I.HF + 1], x[I.HF + 2] * sg]); hd.up = qrot(q, [x[I.HU], x[I.HU + 1], x[I.HU + 2] * sg]);
      hd.pole = qrot(q, [x[I.HP], x[I.HP + 1], x[I.HP + 2] * sg]); hd.curl = x[I.HC] + oh.g;
      let tw = toW([x[I.T] + ad[I.T], x[I.T + 1] + ad[I.T + 1], (x[I.T + 2] + ad[I.T + 2]) * sg]);
      const of = S.ov[2 + s]; if (of.w > 0) tw = lerp3(tw, of.p, of.w);
      const fp = x[I.FP], fy = x[I.FY];
      ft.toe = tw; ft.dir = qrot(q, [Math.cos(fp) * Math.cos(fy), -Math.sin(fp), sg * Math.cos(fp) * Math.sin(fy)]); ft.up = qrot(q, [0, 1, 0]);
      ft.pole = qrot(q, [x[I.LP], x[I.LP + 1], x[I.LP + 2] * sg]); ft.curl = -x[I.FP] * 0.8 + of.g;
    }
    // tail: a chain that follows a target curve with lag
    const base = add(sp.P[0], qrot(sp.Q[0], Rig.TAILBASE));
    const bk = qrot(q, [-1, 0, 0]), up = qrot(q, [0, 1, 0]), rt = qrot(q, [0, 0, 1]);
    if (!S.tail) { S.tail = []; let tpn = base; for (let i = 0; i <= 7; i++) { S.tail.push(tpn); tpn = mad(tpn, bk, Rig.TAILSEG); } S.tailPrev = S.tail.map(p => p.slice()); }
    const T = S.tail, TP = S.tailPrev; let tg = base; T[0] = base;
    S.tailKick *= Math.exp(-dt * 7);
    for (let i = 1; i <= 7; i++) {
      const el = x[I.TE + i - 1] + S.tailKick * (i / 7) * Math.sin(S.time * 38 + i * 0.5), yw = x[I.TY + i - 1] + S.tailKick * 0.5 * Math.sin(S.time * 31 + i);
      const dir = add(add(scl(bk, Math.cos(el) * Math.cos(yw)), scl(up, Math.sin(el))), scl(rt, Math.cos(el) * Math.sin(yw)));
      tg = mad(tg, dir, Rig.TAILSEG);
      const vel = scl(sub(T[i], TP[i]), Math.pow(0.80, dt * 60)); TP[i] = T[i];
      let p = add(T[i], vel);
      const k = 1 - Math.exp(-dt * mix(70, 20, i / 7));
      p = lerp3(p, tg, k);
      const dd = sub(p, T[i - 1]); p = mad(T[i - 1], norm(dd), Rig.TAILSEG);
      if (S.surface === 'ground' && p[1] < 0.45) p[1] = 0.45;
      T[i] = p;
    }
    S.tailPts = T;
    // small involuntary life: breath, blink, ears, whiskers
    S.breath = Math.sin(S.time * TAU * S.breathRate) * 0.022 + Math.sin(S.time * TAU * 0.31) * 0.005;
    S.blinkT -= dt; if (S.blinkT < 0) { S.blinkT = 1.6 + rnd() * 4.5; S.blink = 1; }
    S.blink = Math.max(0, S.blink - dt * 7.5);
    for (let s = 0; s < 2; s++) { const rr = M.spring(S.ear[s], S.earV[s], 0, 40, 0.35, dt); S.ear[s] = rr[0]; S.earV[s] = rr[1]; if (rnd() < dt * 0.35) S.earV[s] -= 9 + rnd() * 8; }
    S.sniff = Math.max(0, S.sniff - dt * 1.2);
    const wk = (0.06 + 0.2 * S.sniff) * Math.sin(S.time * (40 + 20 * S.sniff)) * (0.4 + 0.6 * M.vnoise1(S.time * 1.7));
    S.whiskA = [wk, -wk]; S.earA = S.ear;
    const B = { sp, hand: S.hand, foot: S.foot, tailPts: T, ear: S.ear, earOut: [0, 0], whisk: [wk, wk], breath: S.breath, W: S.W, J: S.J };
    Rig.build(B); S.W = B.W; S.J = B.J;
    pouchUpdate(dt);
  }

  // ---------- behaviour, written as little scripts (generators) ----------
  function* wait(t) { let a = 0; while (a < t) { a += S.dt; yield; } }
  function* tween(dur, fn) { let a = 0; while (a < dur) { a += S.dt; fn(clamp(a / dur, 0, 1)); yield; } }
  const lookAt = (p, w) => { S.look.target = p; S.look.wgt = w == null ? 1 : w; };
  const lookCam = () => lookAt(S.camPos, 0.9);
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  const clampGround = (x, z, wide) => {      // wide: the bigger patch of ground used for hiding acorns
    x = clamp(x, -9, 50); z = wide === 2 ? clamp(z, -11, 34) : wide ? clamp(z, -11, 27) : clamp(z, 0.5, 15);      // 2: as far as the doors of the burrow
    const dx = x - World.TX, dz = z - World.TZ, d = Math.hypot(dx, dz), minD = World.R0 + 9;
    if (d < minD) { x = World.TX + dx / d * minD; z = World.TZ + dz / d * minD; }
    return [x, z];
  };
  const hopBuf = new Float32Array(I.N);
  function* faceTo(h, dur) {
    const h0 = S.heading, d = angDiff(h, h0); if (Math.abs(d) < 0.12) return;
    S.w = 44; dur = dur || (0.12 + Math.abs(d) * 0.07);
    yield* tween(dur, t => { S.heading = h0 + d * ease(t); S.lf.q = groundQ(S.heading); S.lf.p[1] = 0.9 * Math.sin(Math.PI * t); setGoal(hopPose(0.72 + 0.5 * t, hopBuf)); });
    S.lf.p[1] = 0; ev('step', null, 0.6);
  }
  function* goTo(tx, tz, stop, fast, wide, cam) {
    [tx, tz] = clampGround(tx, tz, wide);
    let dx = tx - S.lf.p[0], dz = tz - S.lf.p[2], d = Math.hypot(dx, dz) - (stop || 0);
    const hT = Math.atan2(dz, dx);
    if (d < 1.2) { yield* faceTo(hT); return; }
    if (Math.abs(angDiff(hT, S.heading)) > 1.0) yield* faceTo(hT);
    S.state = 'go'; S.cam.mode = cam || 'follow';
    setGoal(POSE.rest, 34); yield* wait(0.06);
    const n = Math.max(1, Math.round(d / 9.5)), stride = d / n, Tc = 0.25 + 0.03 * clamp(stride / 9, 0.4, 1.3);
    S.w = 48;
    let ph = 0.62; const end = 0.62 + n;
    let lastK = 0;
    while (ph < end) {
      const dph = S.dt / Tc; ph += dph;
      const f = ph - Math.floor(ph);
      const sp = stride / Tc * (1 + 0.55 * Math.cos(TAU * (f - 0.95)));
      const hd = angDiff(Math.atan2(tz - S.lf.p[2], tx - S.lf.p[0]), S.heading);
      const remain = Math.hypot(tx - S.lf.p[0], tz - S.lf.p[2]);
      if (remain > (stop || 0) + 2) S.heading += clamp(hd, -14 * S.dt, 14 * S.dt);
      S.lf.q = groundQ(S.heading);
      S.lf.p[0] += Math.cos(S.heading) * sp * S.dt; S.lf.p[2] += Math.sin(S.heading) * sp * S.dt;
      setGoal(hopPose(ph, hopBuf));
      const k = f < 0.3 ? 0 : f < 0.55 ? 1 : 2;
      if (k !== lastK) { if (k === 1) ev('step', null, 0.7); if (k === 2) ev('step', null, 1); lastK = k; }
      yield;
    }
    setGoal(POSE.fours, 26);
    S.state = 'idle';
  }
  // leap between surfaces (ground <-> trunk <-> hollow)
  function* leapTo(p1, q1, pose, dur, arc) {
    const p0 = S.lf.p.slice(), q0 = S.lf.q.slice();
    const n = norm(add(qrot(q0, [0, 1, 0]), qrot(q1, [0, 1, 0])));
    S.w = 40; ev('leap');
    yield* tween(dur, t => {
      const e = ease(t);
      S.lf.p = mad(lerp3(p0, p1, e), n, (arc == null ? 2.2 : arc) * Math.sin(Math.PI * t));
      S.lf.q = qslerp(q0, q1, e);
      setGoal(t < 0.55 ? POSE.hop[0] : pose);
    });
    S.lf.p = p1.slice(); S.lf.q = q1.slice(); setGoal(pose, 30);
  }
  const trunkLF = (th, y, sgn) => {
    const p = World.trunkP(th, y), n = World.trunkN(th, y);
    let f = sub([0, sgn, 0], scl(n, n[1] * sgn)); f = norm(f);
    return { p, q: qlook(f, n) };
  };
  const projTrunk = (w, off) => World.trunkP(Math.atan2(w[0] - World.TX, w[2] - World.TZ), w[1], off);

  // climbing with planted paws: each paw holds the bark until its turn to reach
  function* climbTo(th1, y1, sgn, hurry) {
    S.state = 'climb'; S.surface = 'trunk'; S.cam.mode = 'climb';
    const base = sgn > 0 ? POSE.climb : POSE.climbDown;
    setGoal(base, 30);
    let th = Math.atan2(S.lf.p[0] - World.TX, S.lf.p[2] - World.TZ), y = S.lf.p[1];
    const th0 = th, y0 = y, total = Math.hypot((th1 - th0) * World.R0, y1 - y0);
    const Dst = 3.6, n = Math.max(1, Math.round(total / Dst)), T = hurry ? 0.32 : 0.37;
    const homeL = (i, lf, lead) => {
      const sg = (i & 1) ? 1 : -1, hand = i < 2;
      const l = hand ? [base[I.H] + lead, 0.3, base[I.H + 2] * sg] : [base[I.T] + lead, 0.25, base[I.T + 2] * sg];
      return projTrunk(add(lf.p, qrot(lf.q, l)), hand ? 0.28 : 0.22);
    };
    const lfAt = s => trunkLF(mix(th0, th1, s), mix(y0, y1, s), sgn);
    const limbs = S.ov.map((o, i) => ({ o, i, t: -1, from: null, to: null, dur: 0.1 }));
    limbs.forEach(l => { l.o.p = homeL(l.i, S.lf, l.i < 2 ? -0.4 : 0.3); l.o.w = 1; l.o.g = 0.35; });
    const stepTo = (l, s, lead, dur) => { l.from = l.o.p.slice(); l.to = homeL(l.i, lfAt(s), lead); l.t = 0; l.dur = dur; l.o.g = -0.3; };
    const tick = () => {
      for (const l of limbs) if (l.t >= 0) {
        l.t += S.dt / l.dur;
        const e = ease(clamp(l.t, 0, 1)), nrm = lfY();
        l.o.p = mad(lerp3(l.from, l.to, e), nrm, 0.9 * Math.sin(Math.PI * clamp(l.t, 0, 1)));
        if (l.t >= 1) { l.t = -1; l.o.p = l.to; l.o.g = 0.45; ev('claw', l.to, l.i < 2 ? 1 : 0.7); }
      }
    };
    let sdone = 0, sinceRest = 0;
    for (let b = 0; b < n; b++) {
      const s0 = b / n, s1 = (b + 1) / n; let ph = 0; const fired = [0, 0, 0, 0];
      const trig = [0.02, 0.10, 0.50, 0.58];
      while (ph < 1) {
        ph += S.dt / T;
        const wv = 1 + 0.7 * Math.cos(TAU * (ph - 0.45));
        sdone = clamp(sdone + (wv / n) * (S.dt / T), s0, s1);
        const lf = lfAt(sdone); S.lf.p = lf.p; S.lf.q = lf.q;
        for (let i = 0; i < 4; i++) if (!fired[i] && ph >= trig[i]) { fired[i] = 1; stepTo(limbs[i], s1, i < 2 ? 1.2 : 1.6, (i < 2 ? 0.27 : 0.25) * T); }
        tick();
        // body: reach long, then bunch up; lean away from the paw that is in the air
        const reach = sstep(0, 0.15, ph) * (1 - sstep(0.3, 0.45, ph)), bunch = sstep(0.45, 0.6, ph) * (1 - sstep(0.8, 0.98, ph));
        const a = S.add; a.fill(0);
        a[I.A] = (-4 * reach + 13 * bunch) * D; a[I.A + 1] = 3 * bunch * D; a[I.A + 2] = (3 * reach - 12 * bunch) * D;
        a[I.PEL] = -0.3 * reach + 0.5 * bunch; a[I.PEL + 1] = 0.45 * bunch;
        const air = (limbs[0].t >= 0 ? 1 : 0) - (limbs[1].t >= 0 ? 1 : 0), airF = (limbs[2].t >= 0 ? 1 : 0) - (limbs[3].t >= 0 ? 1 : 0);
        a[I.PEL + 2] = 0.28 * air + 0.2 * airF; a[I.R0] = 0.1 * air; a[I.Y + 1] = 0.12 * air - 0.1 * airF; a[I.Y + 2] = -0.1 * air;
        yield;
      }
      sinceRest++;
      // the stillness between moves: freeze, listen, look
      if (!hurry && sinceRest >= 2 && b < n - 1 && rnd() < 0.6) {
        sinceRest = 0; S.add.fill(0);
        const lt = rnd() < 0.5 ? S.camPos : add(S.lf.p, [20 * (rnd() - 0.3), 10 * rnd(), 30]);
        lookAt(lt, 0.8); if (rnd() < 0.5) S.tailKick = 0.5;
        yield* wait(0.35 + rnd() * 0.6); lookAt(null);
      }
    }
    S.add.fill(0);
    while (limbs.some(l => l.t >= 0)) { tick(); yield; }
  }
  const releaseLimbs = () => { for (const o of S.ov) { o.w = 0; o.g = 0; } };
  function* fadeLimbs(dur) { const w0 = S.ov.map(o => o.w); yield* tween(dur, t => S.ov.forEach((o, i) => { o.w = w0[i] * (1 - t); })); releaseLimbs(); }

  // where the acorn sits while it is held in front of the mouth (head space)
  const HOLD = [2.95, -1.25, 0];
  let holdT = null;      // {from world pos, k 0..1}
  const heldPose = () => {
    const a = S.held; if (!a) return;
    const hm = headM();
    let p = mpt(hm, a.holdL || HOLD);
    if (holdT && holdT.k < 1) p = lerp3(holdT.from, p, ease(holdT.k));
    a.p = p;
    const hq = S.sp.Q[4];
    a.q = qmul(hq, qmul(qaa([0, 0, 1], -0.5), qaa([0, 0, 1], a.spin || 0)));
    // paws wrap it from both sides
    const side = mdir(hm, [0, 0, 1]), back = mdir(hm, [-0.6, -0.5, 0]);
    const sc = a.scale == null ? 1 : a.scale;
    for (let s = 0; s < 2; s++) { const sg = s ? 1 : -1; S.ov[s].p = add(p, add(scl(side, sg * (0.42 * a.rad * sc + 0.2)), scl(back, 0.55))); }
  };
  const faceCamHeading = () => (S.lf.p[0] < S.camPos[0] - 4 ? 42 : 138) * D;

  function* stuff(a) {
    // --- turn it over in the paws, bite the cap off, then push it into a cheek ---
    S.state = 'stuff'; S.cam.mode = 'close'; S.busy = true;
    for (let k = 0; k < 3; k++) {
      const s0 = a.spin || 0; S.sniff = 1;
      yield* tween(0.11, t => { a.spin = s0 + 2.1 * ease(t); });
      yield* wait(0.13 + rnd() * 0.08);
    }
    if (a.kind === 0 && a.cap) {
      yield* tween(0.12, t => { S.add[I.A + 4] = -0.25 * Math.sin(Math.PI * t); });
      a.cap = false; ev('crack', a.p); ev('cap', a.p);
      yield* wait(0.2);
    }
    const side = S.pouch[1].length < S.pouch[0].length ? 1 : S.pouch[0].length < S.pouch[1].length ? 0 : (mdir(headM(), [0, 0, 1])[2] > 0 ? 1 : 0);
    const sg = side ? 1 : -1, list = S.pouch[side];
    const lump = { pos: [MOUTHC[0], MOUTHC[1], MOUTHC[2] * sg], r: 0.25, j: [0, 0, 0], jv: [0, 0, 0], free: true, seed: a.seed };
    const h0 = (a.holdL || HOLD).slice();
    yield* tween(0.2, t => { const e = ease(t); a.holdL = lerp3(h0, [2.35, -0.55, 0], e); a.scale = 1 - 0.45 * e; S.add[I.RH] = -0.22 * sg * e; S.add[I.A + 4] = 0.12 * e; });
    list.push(lump); ev('stuff', a.p, pouchCount());
    const tp = slotPos(side, list.length - 1, list.length);
    yield* tween(0.34, t => {
      const e = ease(t);
      a.holdL = lerp3([2.35, -0.55, 0], [1.5, -0.3, 0], e); a.scale = 0.55 * (1 - e);
      lump.pos = lerp3([MOUTHC[0], MOUTHC[1], MOUTHC[2] * sg], tp, e); lump.r = mix(0.25, SLOT[list.length - 1][3], e);
      S.add[I.RH] = -0.22 * sg * (1 - e); S.add[I.A + 4] = 0.12 * (1 - e) - 0.1 * Math.sin(Math.PI * t);
    });
    lump.free = false; a.state = 'pouched'; S.held = null; a.holdL = null; holdT = null;
    // settle the load with a few quick chews; the cheeks wobble
    for (let k = 0; k < 3; k++) { for (const l of S.pouch[side]) l.jv[1] += 2.5; yield* tween(0.1, t => { S.add[I.A + 4] = -0.07 * Math.sin(Math.PI * t); }); yield* wait(0.05); }
    S.add.fill(0);
    yield* fadeLimbs(0.12);
    lookCam(); S.blink = 1; yield* wait(0.45);
    S.busy = false;
  }
  function* pick(a) {
    S.state = 'pick';
    lookAt(a.p, 1);
    yield* goTo(a.p[0], a.p[2], 6.5);
    if (a.state !== 'rest') { a.claimed = false; return; }
    yield* faceTo(Math.atan2(a.p[2] - S.lf.p[2], a.p[0] - S.lf.p[0]));
    lookAt(null); S.cam.mode = 'close'; S.busy = true;
    setGoal(POSE.sniff, 24); S.sniff = 1.5;
    yield* wait(0.3); S.sniff = 1.5; yield* wait(0.32);
    // both paws close around it
    for (let s = 0; s < 2; s++) S.ov[s].p = add(a.p, scl(lfZ(), (s ? 1 : -1) * 0.5));
    yield* tween(0.12, t => { S.ov[0].w = S.ov[1].w = t; });
    a.state = 'held'; S.held = a; a.spin = 0; a.scale = 1; holdT = { from: a.p.slice(), k: 0 }; ev('grab', a.p);
    const h0 = S.heading, h1 = faceCamHeading();
    setGoal(POSE.sit, 17);
    yield* tween(0.36, t => { holdT.k = t; S.heading = h0 + angDiff(h1, h0) * ease(t); S.lf.q = groundQ(S.heading); });
    yield* wait(0.18);
    yield* stuff(a);
  }
  // take food straight from the child's "hand"
  function* takeFromAir(a) {
    S.busy = true; S.cam.mode = 'close';
    a.state = 'held'; S.held = a; a.spin = 0; a.scale = 1; holdT = { from: a.p.slice(), k: 0 }; ev('grab', a.p);
    S.ov[0].w = S.ov[1].w = 1;
    const h0 = S.heading, h1 = faceCamHeading();
    setGoal(POSE.sit, 17); lookAt(null);
    yield* tween(0.3, t => { holdT.k = t; S.heading = h0 + angDiff(h1, h0) * ease(t); S.lf.q = groundQ(S.heading); });
    yield* wait(0.15);
    if (a.kind === 3) yield* nibble(a); else yield* stuff(a);
  }
  // sunflower seed: shelled and eaten on the spot
  function* nibble(a) {
    S.state = 'eat'; S.cam.mode = 'close'; S.busy = true;
    a.holdL = [2.75, -1.05, 0];
    for (let k = 0; k < 2; k++) { const s0 = a.spin || 0; yield* tween(0.1, t => { a.spin = s0 + 1.6 * ease(t); }); yield* wait(0.1); }
    let t0 = 0;
    while (t0 < 0.9) { t0 += S.dt; S.add[I.A + 4] = 0.05 * Math.sin(t0 * 62); S.sniff = 1; if (rnd() < S.dt * 9) ev('nib', a.p); if (rnd() < S.dt * 5) ev('husk', a.p); yield; }
    ev('husk', a.p); ev('husk', a.p);
    a.kind = 4; a.scale = 0.6;                            // the pale kernel
    yield* wait(0.15);
    yield* tween(0.18, t => { a.holdL = lerp3([2.75, -1.05, 0], [1.8, -0.4, 0], t); a.scale = 0.6 * (1 - t); });
    a.state = 'gone'; S.held = null; a.holdL = null; holdT = null;
    yield* fadeLimbs(0.12);
    // content chewing, eyes half shut
    let t1 = 0; S.squint = 1;
    while (t1 < 1.1) { t1 += S.dt; S.add[I.A + 4] = 0.035 * Math.sin(t1 * 50); if (rnd() < S.dt * 6) ev('nib', S.lf.p, 0.5); yield; }
    S.add.fill(0); S.squint = 0; S.busy = false; ev('happy'); lastMeal = Math.min(S.time, lastMeal + 8);
  }

  // ---------- the trip to the hollow ----------
  const TH0 = 24 * D;
  const hollowLF = () => {
    const H = World.HOLE, c = World.cavC, n = World.holeN, t = World.holeT;
    const p = add(add(c, scl(n, 3.0)), scl(t, -2.0)); p[1] = H.floorY;
    return { p, q: qlook(norm(add(scl(t, 0.82), scl(n, 0.57))), [0, 1, 0]) };
  };
  const peekLF = () => {
    const H = World.HOLE, c = World.cavC, n = World.holeN, t = World.holeT;
    const p = add(add(c, scl(n, 2.6)), scl(t, -0.6)); p[1] = H.floorY;
    return { p, q: qlook(norm(add(scl(n, 0.9), scl(t, 0.25))), [0, 1, 0]) };
  };
  const pileSlot = i => {
    const c = World.cavC, n = World.holeN, t = World.holeT, k = i % 14, layer = Math.floor(i / 14);
    const a = k * 2.39996 + layer, r = 0.75 * Math.sqrt(k + 0.4) * (1 - layer * 0.14);
    const p = add(add(c, scl(n, -0.8 + Math.sin(a) * r * 0.75)), scl(t, 3.9 + Math.cos(a) * r));
    p[1] = World.HOLE.floorY + 0.5 + layer * 0.78; return p;
  };
  function* unload(acorns) {
    S.state = 'unload'; S.cam.mode = 'hollow'; S.busy = true;
    setGoal(POSE.sit, 16); lookCam();
    yield* wait(0.55); lookAt(null);
    while (pouchCount() > 0) {
      const side = S.pouch[1].length >= S.pouch[0].length ? 1 : 0, sg = side ? 1 : -1, list = S.pouch[side];
      const lump = list[list.length - 1]; lump.free = true;
      const p0 = lump.pos.slice(), r0 = lump.r;
      // the paw squeezes the cheek from behind, the acorn slides to the mouth
      S.ov[side].w = 0;
      yield* tween(0.26, t => {
        const e = ease(t); lump.pos = lerp3(p0, [MOUTHC[0], MOUTHC[1], MOUTHC[2] * sg], e); lump.r = mix(r0, 0.3, e);
        S.ov[side].p = mpt(headM(), [p0[0] - 0.4 + 1.4 * e, p0[1] - 0.3, (Math.abs(p0[2]) + lump.r + 0.25) * sg]); S.ov[side].w = Math.min(1, t * 4);
        S.add[I.RH] = 0.2 * sg * Math.sin(Math.PI * t);
      });
      list.pop(); ev('pop', mouthW(), pouchCount());
      const a = acorns.find(q => q.state === 'pouched');
      if (!a) break;
      a.state = 'held'; S.held = a; a.cap = false; a.spin = 0; a.inHole = true; holdT = null;
      S.ov[0].w = S.ov[1].w = 1;
      yield* tween(0.14, t => { a.holdL = lerp3([1.9, -0.5, 0], HOLD, ease(t)); a.scale = 0.4 + 0.6 * t; });
      // lean over and add it to the hoard
      const si = S.pile < 56 ? S.pile : 42 + (S.pile % 14), slot = pileSlot(si);
      for (const o of acorns) if (o.state === 'pile' && o.slot === si) o.state = 'gone';
      yield* tween(0.16, t => { S.add[I.A + 2] = -10 * D * t; S.add[I.A + 3] = -14 * D * t; S.add[I.A + 4] = -10 * D * t; });
      const from = a.p.slice(); S.held = null; a.state = 'toss'; a.holdL = null;
      const q0 = a.q, q1 = qmul(qaa(norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), rnd() * 6), [0, 0, 0, 1]);
      S.ov[0].w = S.ov[1].w = 0;
      yield* tween(0.26, t => { a.p = lerp3(from, slot, t); a.p[1] += 1.6 * Math.sin(Math.PI * t); a.q = qslerp(q0, q1, t); S.add[I.A + 2] = -10 * D * (1 - t); S.add[I.A + 3] = -14 * D * (1 - t); S.add[I.A + 4] = -10 * D * (1 - t); });
      a.p = slot; a.state = 'pile'; a.slot = si; S.pile++; ev('clack', slot, S.pile);
      S.add.fill(0);
      yield* wait(0.08);
    }
    releaseLimbs(); S.busy = false;
    ev('happy');
  }
  // cheeks full: turn to face the watcher for a proud moment (the big before/after picture)
  function* showOff() {
    S.state = 'show'; S.cam.mode = 'close'; S.busy = true;
    yield* faceTo(86 * D);
    setGoal(POSE.stand, 22); lookCam(); S.blink = 1; ev('happy');
    let t = 0;
    while (t < 1.5) {
      t += S.dt; S.add[I.RH] = 0.14 * Math.sin(t * 9) * Math.exp(-t * 1.3);
      if (rnd() < S.dt * 6) for (const l of S.pouch[rnd() < 0.5 ? 0 : 1]) l.jv[1] += 2;
      yield;
    }
    S.add.fill(0); S.busy = false;
  }
  function* storeTrip(acorns) {
    if (pouchCount() >= 5) yield* showOff();
    S.state = 'toTree'; lookAt(null);
    const bp = World.trunkP(TH0, 0, 4.5);
    yield* goTo(bp[0] + 0.5, bp[2] + 1.0, 0, true);
    const tl = trunkLF(TH0, 6.5, 1);
    yield* faceTo(Math.atan2(tl.p[2] - S.lf.p[2], tl.p[0] - S.lf.p[0]));
    // a look up before the jump
    S.cam.mode = 'climb';
    setGoal(POSE.stand, 20); lookAt(World.holeC, 1); yield* wait(0.42); lookAt(null);
    setGoal(POSE.rest, 34); yield* wait(0.1);
    S.surface = 'trunk';
    yield* leapTo(tl.p, tl.q, POSE.climb, 0.24, 2.0);
    const H = World.HOLE;
    yield* climbTo(H.th - 2 * D, H.y - H.ay - 3.6, 1, false);
    yield* fadeLimbs(0.06);
    const hl = hollowLF(); S.surface = 'hollow';
    yield* leapTo(hl.p, hl.q, POSE.sit, 0.3, 1.6);
    S.inHollow = true;
    yield* unload(acorns);
    // peek out of the door, proud of the hoard
    const pl = peekLF();
    yield* leapTo(pl.p, pl.q, POSE.fours, 0.24, 0.8);
    S.cam.mode = 'hollow'; lookCam(); S.blink = 1;
    yield* wait(0.9); S.earV[0] -= 14; S.tailKick = 0.4; yield* wait(0.8);
    lookAt(null);
    yield* descend();
  }
  function* descend() {
    const H = World.HOLE;
    const dl = trunkLF(H.th + 2 * D, H.y - H.ay - 5.2, -1);
    S.surface = 'trunk'; S.inHollow = false; S.cam.mode = 'climb'; S.state = 'climb';
    yield* leapTo(dl.p, dl.q, POSE.climbDown, 0.3, 2.4);
    yield* climbTo(TH0 + 8 * D, 8.5, -1, false);
    yield* fadeLimbs(0.06);
    const gp = World.trunkP(TH0 + 12 * D, 0, 9.5);
    S.heading = 0.75; S.surface = 'ground';
    yield* leapTo([gp[0], 0, gp[2]], groundQ(S.heading), POSE.fours, 0.26, 2.2);
    S.lf.p[1] = 0; ev('step'); S.cam.mode = 'follow';
  }

  // ---------- small behaviours ----------
  function* groom() {
    S.state = 'groom'; S.cam.mode = 'close';
    const h1 = faceCamHeading(), h0 = S.heading;
    setGoal(POSE.sit, 17);
    yield* tween(0.3, t => { S.heading = h0 + angDiff(h1, h0) * ease(t); S.lf.q = groundQ(S.heading); });
    S.ov[0].w = S.ov[1].w = 1; S.squint = 1;
    // washing the face: both paws stroke from behind the ears down over the nose
    for (let k = 0; k < 4; k++) {
      yield* tween(0.24, t => {
        const hm = headM(), e = ease(t);
        for (let s = 0; s < 2; s++) { const sg = s ? 1 : -1; S.ov[s].p = mpt(hm, [mix(0.4, 3.0, e), mix(0.9, -0.5, e) + 0.3 * Math.sin(Math.PI * e), sg * mix(1.25, 0.45, e)]); }
        S.add[I.A + 4] = -0.25 * Math.sin(Math.PI * t) - 0.1;
      });
      ev('rub', null, 0.5);
      yield* tween(0.12, t => { const hm = headM(); for (let s = 0; s < 2; s++) { const sg = s ? 1 : -1; S.ov[s].p = mpt(hm, [mix(3.0, 0.4, t), mix(-0.5, 0.9, t) - 0.5 * Math.sin(Math.PI * t), sg * mix(0.45, 1.6, Math.sin(Math.PI * t * 0.5))]); } });
    }
    S.add.fill(0); S.squint = 0;
    yield* fadeLimbs(0.15);
  }
  function* alert(dur, target) {
    S.state = 'alert';
    setGoal(POSE.stand, 30); lookAt(target || S.camPos, 1); S.earV[0] -= 12; S.earV[1] -= 12; S.tailKick = 0.7;
    yield* wait(dur);
  }
  function* idle() {
    S.state = 'idle'; S.cam.mode = 'follow';
    const r = rnd();
    setGoal(r < 0.5 ? POSE.fours : r < 0.8 ? POSE.rest : POSE.stand, 22);
    const dur = 0.7 + rnd() * 1.4; let t = 0, nl = 0;
    while (t < dur) {
      t += S.dt; nl -= S.dt;
      if (nl <= 0) { nl = 0.3 + rnd() * 0.9; const k = rnd(); if (k < 0.35) lookCam(); else if (k < 0.85) lookAt(add(S.lf.p, [40 * (rnd() - 0.5), 12 * rnd(), 20 + 20 * rnd()]), 0.8); else lookAt(null); if (rnd() < 0.3) S.tailKick = 0.5; if (rnd() < 0.3) S.sniff = 1; }
      yield;
    }
  }
  function* wander() {
    const a = rnd() * TAU, d = 8 + rnd() * 14;
    yield* goTo(S.lf.p[0] + Math.cos(a) * d, S.lf.p[2] + Math.sin(a) * d * 0.5, 0);
    setGoal(POSE.sniff, 22); S.sniff = 2; yield* wait(0.6);
  }
  // the child holds food in the air: come, stand tall, reach, hop for it
  function* beg(G) {
    S.state = 'beg'; S.cam.mode = 'follow';
    while (G.drag && G.drag.item.state === 'drag') {
      const it = G.drag.item, tp = it.p;
      if (it.kind === 0 && pouchCount() >= 8) break;
      const dx = tp[0] - S.lf.p[0], dz = tp[2] - S.lf.p[2], d = Math.hypot(dx, dz);
      lookAt(tp, 1);
      if (d > 5.5) { yield* goToLive(() => G.drag && G.drag.item.state === 'drag' ? G.drag.item.p : null, 3.2); continue; }
      const hT = Math.atan2(dz, dx); if (Math.abs(angDiff(hT, S.heading)) > 0.5 && d > 1.5) yield* faceTo(hT);
      setGoal(POSE.stand, 26);
      const mouth = mouthW(), reach = dist(mouth, tp);
      // paws stretch up toward it
      for (let s = 0; s < 2; s++) { const o = S.ov[s], sh = S.J.sh[s], dir = norm(sub(tp, sh)); o.p = mad(sh, dir, Math.min(3.2, dist(tp, sh) - 0.4)); o.w = Math.min(1, o.w + S.dt * 6); }
      if (reach < 3.6 || (tp[1] < 11.5 && d < 5)) { yield* takeFromAir(it); return; }
      if (rnd() < S.dt * 1.4) { S.tailKick = 0.6; ev('squeak', null, 0.6); yield* tween(0.3, t => { S.lf.p[1] = 2.2 * Math.sin(Math.PI * t); }); S.lf.p[1] = 0; ev('step'); }
      yield;
    }
    yield* fadeLimbs(0.15);
  }
  function* goToLive(getP, stop) {
    S.w = 48; let ph = 0.62; const Tc = 0.27;
    setGoal(POSE.rest, 34); yield* wait(0.05); S.w = 48;
    while (true) {
      const tp = getP(); if (!tp) break;
      let [tx, tz] = clampGround(tp[0], tp[2]);
      const rem = Math.hypot(tx - S.lf.p[0], tz - S.lf.p[2]);
      const f = ph - Math.floor(ph);
      if (rem < stop && Math.abs(f - 0.62) < 0.08) break;
      ph += S.dt / Tc;
      const sp = Math.min(9.5, Math.max(rem - stop + 2, 3)) / Tc * (1 + 0.55 * Math.cos(TAU * (f - 0.95)));
      S.heading += clamp(angDiff(Math.atan2(tz - S.lf.p[2], tx - S.lf.p[0]), S.heading), -14 * S.dt, 14 * S.dt);
      S.lf.q = groundQ(S.heading);
      if (rem > stop * 0.6) { S.lf.p[0] += Math.cos(S.heading) * sp * S.dt; S.lf.p[2] += Math.sin(S.heading) * sp * S.dt; }
      setGoal(hopPose(ph, hopBuf));
      yield;
    }
    setGoal(POSE.fours, 26);
  }
  function* react(G) {
    lookCam(); ev('chirp');
    yield* alert(0.55);
    S.tailKick = 0.8; yield* wait(0.25);
    if (rnd() < 0.6) yield* groom(); else { ev('chirp'); yield* tween(0.3, t => { S.lf.p[1] = 2.6 * Math.sin(Math.PI * t); }); S.lf.p[1] = 0; ev('step'); }
  }
  function* comeTo(p) {
    lookAt(p, 1); yield* wait(0.12);
    yield* goTo(p[0], p[2], 5.5);
    setGoal(POSE.sniff, 22); S.sniff = 2; yield* wait(0.5);
    yield* alert(0.5);
  }

  // ---------- scatter hoarding: one acorn in one small hole, here and there over the ground ----------
  const DIGX = 6.0;                              // the hole lies this far in front of the animal
  const CACHE_MAX = 10, TRIP_MAX = 5;
  let spotQ = [], wish = [], cachedOnce = false, nextTrip = 'cache', lastMeal = 0, lastTrip = -99, firstRecall = false;
  const buried = () => G.caches.filter(c => c.st === 'buried');
  const canCache = () => G.caches.length < World.NSITE - 1 && buried().length < CACHE_MAX;
  const freeSpot = (x, z, gap) => { for (const c of G.caches) if (Math.hypot(c.p[0] - x, c.p[2] - z) < gap) return false; return true; };
  const inField = (x, z) => x > 0.5 && x < 46 && z > -2.6 && z < 29.2 && Math.hypot(x - World.TX, z - World.TZ) > World.R0 + 15 && !(x > 34.5 && z > 22.5) && Math.hypot(x - BUR.A[0], z - BUR.A[1]) > 10.5;     // not in the tree's roots, under the bowls, or on the doorstep of the burrow
  const hungerT = () => clamp(50 - 3 * buried().length, 26, 50);
  function pickSpot() {
    // spread them out, and make each run a fair way from the last place
    let best = null, bs = -1e9;
    for (let i = 0; i < 60; i++) {
      const x = 1.5 + rnd() * 44, z = -2.5 + rnd() * 31.5;
      if (!inField(x, z) || !freeSpot(x, z, 8.2)) continue;
      let dmin = 30; for (const c of G.caches) dmin = Math.min(dmin, Math.hypot(c.p[0] - x, c.p[2] - z));
      const dme = Math.hypot(x - S.lf.p[0], z - S.lf.p[2]);
      const sc = Math.min(dmin, 22) + Math.min(dme, 24) * 0.4 - (dme < 12 ? 25 : 0) + rnd() * 6;
      if (sc > bs) { bs = sc; best = [x, 0, z]; }
    }
    return best;
  }
  const newSite = (p, f) => { const c = { p: [p[0], 0, p[2]], dir: [f[0], f[2]], dig: 0, heap: 0, fill: 0, rs: 0, seed: rnd() * 10, st: 'work', item: null, age: 0, pulse: 0, left: 0 }; G.caches.push(c); return c; };
  // come up behind a spot, facing the watcher, so that the hole and the paws are in plain view
  function* approach(p, cam) {
    const hd = (S.lf.p[0] <= p[0] ? 64 : 116) * D, f = [Math.cos(hd), 0, Math.sin(hd)];
    const ax = p[0] - f[0] * DIGX, az = p[2] - f[2] * DIGX;
    lookAt(p, 1);
    yield* goTo(ax, az, 0, true, true, cam);
    yield* faceTo(hd);
    lookAt(null);
    // the last little shuffle, so that the paws are right over the place
    const p0 = S.lf.p.slice(), d = Math.hypot(ax - p0[0], az - p0[2]);
    if (d > 0.25) yield* tween(0.1 + d * 0.03, t => { const e = ease(t); S.lf.p = [mix(p0[0], ax, e), 0.5 * Math.sin(Math.PI * t), mix(p0[2], az, e)]; });
    S.lf.p = [ax, 0, az];
  }
  // forepaws scratching one after the other; fn(u) lets the caller move the earth while they work
  function* scratch(c, dur, cover, fn) {
    const f = lfX(), z = lfZ();
    let t = 0, ph = rnd(), half = -1;
    const w0 = [S.ov[0].w, S.ov[1].w];
    while (t < dur) {
      t += S.dt; fn(clamp(t / dur, 0, 1));
      ph += S.dt * (cover ? 5.2 : 7.2);
      const win = Math.min(1, t * 9);
      for (let s = 0; s < 2; s++) {
        const sg = s ? 1 : -1, a = TAU * (ph + s * 0.5), cs = Math.cos(a), sn = Math.sin(a);
        let hx, hy, hz;
        if (!cover) {      // rake the earth back out of the hole; the paw is lifted on its way forward again
          hx = -1.0 + 0.8 * cs; hy = 0.25 + 0.9 * Math.max(0, -sn) - 1.0 * c.dig * (1 - c.fill) * Math.max(0, cs); hz = sg * (0.5 + 0.12 * sn);
        } else {           // pull the loose earth in from the rim and over the acorn
          const rr = 1.4 + 1.0 * cs; hx = -1.25 - 0.15 * rr; hz = sg * (0.25 + rr * 0.85); hy = 0.3 + 1.5 * c.fill * Math.pow(Math.max(0, 1 - (hx * hx + hz * hz) / 10.9), 1.5) + 0.8 * Math.max(0, -sn);
        }
        const o = S.ov[s]; o.p = add(c.p, add(scl(f, hx), add([0, hy, 0], scl(z, hz)))); o.w = mix(w0[s], 1, win); o.g = 0.25 + 0.3 * Math.max(0, sn);
      }
      // the whole body works with the paws
      const a = S.add; a[I.PEL + 1] = 0.1 * Math.sin(TAU * ph * 2); a[I.Y + 1] = 0.07 * Math.sin(TAU * ph); a[I.Y + 2] = -0.05 * Math.sin(TAU * ph); a[I.R0] = 0.04 * Math.sin(TAU * ph);
      a[I.A + 4] = 0.07 * Math.sin(TAU * ph * 2 + 1) - (cover ? 0 : 0.2 * Math.pow(Math.max(0, Math.sin(t * 5.2)), 4)); a[I.A + 3] = cover ? 0 : -0.14 * Math.pow(Math.max(0, Math.sin(t * 5.2)), 4);
      const h = Math.floor(ph * 2);
      if (h !== half) { half = h; ev(cover ? 'rake' : 'dig', c.p, 0.7 + 0.3 * rnd()); if (!cover) S.tailKick = Math.max(S.tailKick, 0.35); }
      if (!cover) {        // earth flies out behind and to both sides
        const n = S.dt * 46; let k = Math.floor(n) + (rnd() < n - Math.floor(n) ? 1 : 0);
        while (k-- > 0) { const sd = rnd() < 0.5 ? -1 : 1; S.ev.push({ type: 'soil', p: add(c.p, add(scl(f, -0.6 - rnd() * 0.8), add([0, 0.35, 0], scl(z, sd * (0.6 + rnd() * 0.7))))), v: 1, vel: add(scl(f, -(rnd() * 30) + 8), add([0, 40 + rnd() * 85, 0], scl(z, sd * (16 + rnd() * 52)))) }); }
      }
      yield;
    }
    S.add.fill(0);
  }
  // one acorn is squeezed out of a cheek pouch and comes to the paws
  function* cheekOut() {
    const cs = mdir(headM(), [0, 0, 1])[2] > 0 ? 1 : 0;                       // the cheek the watcher can see, if it is no emptier than the other
    const side = S.pouch[cs].length >= S.pouch[1 - cs].length ? cs : 1 - cs, sg = side ? 1 : -1, list = S.pouch[side];
    if (!list.length) return null;
    const lump = list[list.length - 1]; lump.free = true;
    const p0 = lump.pos.slice(), r0 = lump.r, w0 = S.ov[side].w;
    yield* tween(0.24, t => {
      const e = ease(t); lump.pos = lerp3(p0, [MOUTHC[0], MOUTHC[1], MOUTHC[2] * sg], e); lump.r = mix(r0, 0.3, e);
      S.ov[side].p = mpt(headM(), [p0[0] - 0.4 + 1.4 * e, p0[1] - 0.3, (Math.abs(p0[2]) + lump.r + 0.25) * sg]); S.ov[side].w = Math.max(w0 * (1 - t * 4), Math.min(1, t * 4));
      S.add[I.RH] = 0.2 * sg * Math.sin(Math.PI * t);
    });
    list.pop(); ev('pop', mouthW(), pouchCount());
    const a = G.items.find(q => q.state === 'pouched');
    if (!a) return null;
    a.state = 'held'; S.held = a; a.cap = false; a.spin = 0; a.scale = 0.4; a.holdL = [1.9, -0.5, 0]; holdT = null;
    S.ov[0].w = S.ov[1].w = 1;
    yield* tween(0.14, t => { a.holdL = lerp3([1.9, -0.5, 0], HOLD, ease(t)); a.scale = 0.4 + 0.6 * t; });
    S.add.fill(0);
    return a;
  }
  // dig a little hole, put one acorn in, rake the earth back over it and pat it down
  function* bury(c, speed, close) {
    S.state = 'bury'; S.busy = true; S.cam.focus = c.p; if (close) S.cam.mode = 'dig';
    const k = 1 / speed, f = lfX(), z = lfZ();
    setGoal(POSE.dig, 26); lookAt(null); S.sniff = 1.5;
    yield* wait(0.22 * k);
    yield* scratch(c, 1.25 * k, false, u => { const e = ease(u); c.dig = e; c.heap = e; c.rs = 4.3 * Math.sqrt(u); });
    // the head comes up: out of the cheek, into the paws, for a moment in plain sight
    setGoal(POSE.digUp, 22);
    yield* wait(0.1 * k);
    const a = yield* cheekOut();
    if (!a) { c.st = 'empty'; c.left = 8; releaseLimbs(); S.busy = false; return; }
    yield* wait(0.22 * k);
    // down into the hole with it
    setGoal(POSE.dig, 24);
    S.held = null; a.state = 'toss'; a.holdL = null; holdT = null;
    const from = a.p.slice(), to = [c.p[0], -1.1, c.p[2]], q0 = a.q, q1 = qlook(norm([0.3, 1, 0.25]), [1, 0, 0]);
    yield* tween(0.2 * k, t => { const e = ease(t); a.p = lerp3(from, to, e); a.p[1] += 0.5 * Math.sin(Math.PI * t); a.q = qslerp(q0, q1, e); for (let s = 0; s < 2; s++) S.ov[s].p = add(a.p, add(scl(z, (s ? 1 : -1) * 0.75), scl(f, -0.5))); });
    a.p = to; a.state = 'buried'; c.item = a; ev('clack', to, 3);
    // two pushes with the nose to seat it
    for (let i = 0; i < 2; i++) { yield* tween(0.11 * k, t => { const sn = Math.sin(Math.PI * t); S.add[I.A + 4] = -0.3 * sn; S.add[I.A + 3] = -0.24 * sn; S.add[I.A + 2] = -0.08 * sn; a.p[1] = to[1] - 0.1 * (i + ease(t)); }); ev('pat', to, 0.5); }
    S.add.fill(0);
    setGoal(POSE.digOver, 20);                                       // up over the hole to rake the earth back in
    yield* scratch(c, 0.95 * k, true, u => { c.fill = ease(u); });
    c.fill = 1; a.hidden = true;
    // pat-pat-pat with both paws
    for (let i = 0; i < 3; i++) {
      yield* tween(0.13 * k, t => {
        const sn = Math.sin(Math.PI * t);
        for (let s = 0; s < 2; s++) S.ov[s].p = add(c.p, add(scl(f, -1.3), add([0, 2.3 - 1.05 * sn - 0.2 * sn, 0], scl(z, (s ? 1 : -1) * 0.75))));
        c.pulse = -0.2 * sn; S.add[I.A + 1] = -0.1 * sn; S.add[I.A + 2] = -0.08 * sn; S.add[I.PEL + 1] = -0.25 * sn; S.add[I.A + 4] = 0.1 * sn;
      });
      ev('pat', c.p, 1);
    }
    c.pulse = 0; c.st = 'buried'; S.add.fill(0);
    yield* fadeLimbs(0.1);
    S.busy = false;
  }
  // cheeks full: off across the ground, hiding the acorns one here, one there
  function* scatterTrip() {
    if (pouchCount() >= 5) yield* showOff();
    let n = 0;
    while (pouchCount() > 0 && n < TRIP_MAX && canCache()) {
      if (G.drag && G.drag.item.state === 'drag') break;
      let sp = null;
      while (spotQ.length && !sp) { const q = spotQ.shift(); if (inField(q[0], q[2]) && freeSpot(q[0], q[2], 7.6)) sp = q; }
      sp = sp || pickSpot(); if (!sp) break;
      yield* approach(sp, n === 0 ? 'follow' : 'map');
      const c = newSite(add(S.lf.p, scl(lfX(), DIGX)), lfX());
      yield* bury(c, n === 0 ? 1 : 1.5, n === 0);
      n++; cachedOnce = true;
      // a quick look about before running on; after the first one the view rises to take in the whole ground
      S.cam.mode = 'map'; S.state = 'idle';
      setGoal(POSE.fours, 26); lookAt(add(S.lf.p, [30 * (rnd() - 0.5), 8, 30]), 0.8); S.tailKick = 0.5;
      yield* wait(n === 1 ? 0.8 : 0.22); lookAt(null);
    }
    spotQ.length = 0; lastTrip = S.time;
    if (n && !(G.drag && G.drag.item.state === 'drag')) {      // done: sit up in the middle of it all
      S.cam.mode = 'map'; setGoal(POSE.stand, 22); lookCam(); S.blink = 1; ev('happy');
      yield* wait(1.9); lookAt(null);
    }
  }
  // gnaw the shell off an acorn and eat it
  function* gnaw(a) {
    S.state = 'eat'; S.cam.mode = 'close'; S.busy = true;
    const h0 = (a.holdL || HOLD).slice(), h1 = [2.8, -1.08, 0];
    for (let k = 0; k < 2; k++) { const s0 = a.spin || 0; S.sniff = 1; yield* tween(0.11, t => { a.spin = s0 + 2.1 * ease(t); a.holdL = lerp3(h0, h1, (k + t) / 2); }); yield* wait(0.1); }
    let t0 = 0; a.peel = 0.001;                                    // chips of shell fly, the pale kernel shows
    while (t0 < 1.5) { t0 += S.dt; a.peel = clamp(t0 / 1.4, 0.001, 1); a.spin += S.dt * 3.1; S.add[I.A + 4] = 0.05 * Math.sin(t0 * 62); S.sniff = 1; if (rnd() < S.dt * 11) ev('nib', a.p); if (rnd() < S.dt * 9) ev('shell', a.p); yield; }
    for (let k = 0; k < 4; k++) {                                  // then bite by bite
      const s0 = a.scale;
      yield* tween(0.12, t => { S.add[I.A + 4] = -0.13 * Math.sin(Math.PI * t); a.scale = s0 * (1 - 0.3 * ease(t)); });
      ev('crunch', a.p);
      let t1 = 0; while (t1 < 0.28) { t1 += S.dt; S.add[I.A + 4] = 0.04 * Math.sin(t1 * 55); yield; }
    }
    const s1 = a.scale;
    yield* tween(0.16, t => { a.holdL = lerp3(h1, [1.8, -0.4, 0], t); a.scale = s1 * (1 - t); });
    a.state = 'gone'; S.held = null; a.holdL = null; holdT = null;
    yield* fadeLimbs(0.12);
    let t2 = 0; S.squint = 1;                                      // content chewing, eyes half shut
    while (t2 < 1.0) { t2 += S.dt; S.add[I.A + 4] = 0.035 * Math.sin(t2 * 50); if (rnd() < S.dt * 6) ev('nib', S.lf.p, 0.5); yield; }
    S.add.fill(0); S.squint = 0; S.busy = false; ev('happy'); lastMeal = S.time; meals++;
  }
  // later: remember a place, go back to it, dig the acorn up again and eat it
  function* recover(c) {
    S.state = 'recall'; S.cam.mode = 'follow';
    setGoal(POSE.stand, 24); lookAt(World.holeC, 0.9); yield* wait(0.4);          // sit up, take a bearing: the tree... then the place
    lookAt(c.p, 1); S.earV[0] -= 10; S.earV[1] -= 10; yield* wait(0.45);
    yield* approach(c.p);
    if (c.st !== 'buried') return;
    S.busy = true; S.state = 'dig'; S.cam.focus = c.p; S.cam.mode = 'dig';
    setGoal(POSE.dig, 24); S.sniff = 2; yield* wait(0.3); S.sniff = 2; yield* wait(0.3);   // the nose checks first
    const a = c.item; c.st = 'work';
    yield* scratch(c, 1.2, false, u => { c.fill = 1 - ease(u); if (u > 0.3) a.hidden = false; });
    c.fill = 0; c.item = null; c.st = 'empty'; c.left = 0; a.hidden = false;
    // there it is: both paws close round it and lift it out
    for (let s = 0; s < 2; s++) S.ov[s].p = add(a.p, scl(lfZ(), (s ? 1 : -1) * 0.5));
    S.ov[0].w = S.ov[1].w = 1;
    a.state = 'held'; S.held = a; a.spin = 0; a.scale = 1; a.holdL = null; holdT = { from: a.p.slice(), k: 0 }; ev('grab', a.p); ev('found');
    const h0 = S.heading, h1 = faceCamHeading();
    setGoal(POSE.sit, 17); S.cam.mode = 'close';
    yield* tween(0.4, t => { holdT.k = Math.max(holdT.k, t); S.heading = h0 + angDiff(h1, h0) * ease(t); S.lf.q = groundQ(S.heading); });
    lookCam(); S.blink = 1; yield* wait(0.4); lookAt(null);
    yield* gnaw(a);
  }

  // ---------- the burrow: in at one door, acorns to the larder, a nap in the nest, out at the other door ----------
  const BUR = World.BUR;
  const BP = (() => { const P = BUR.path, s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { P, s, len: s[s.length - 1] }; })();
  const burAt = s => {                           // a point of the floor line, s cm along it
    s = clamp(s, 0, BP.len); let i = 1; while (i < BP.P.length - 1 && BP.s[i] < s) i++;
    const t = (s - BP.s[i - 1]) / (BP.s[i] - BP.s[i - 1]); return [mix(BP.P[i - 1][0], BP.P[i][0], t), mix(BP.P[i - 1][1], BP.P[i][1], t)];
  };
  const burLF = s => {                           // where the body is and how it lies: corners rounded, the back along the tunnel
    let x = 0, y = 0; for (let k = -2; k <= 2; k++) { const p = burAt(s + k * 0.8); x += p[0]; y += p[1]; }
    const a = burAt(s - 3.4), b = burAt(s + 3.4), f = norm([b[0] - a[0], b[1] - a[1], 0]);
    return { p: [x / 5, y / 5, BUR.zt], q: qlook(f, [-f[1], f[0], 0]) };
  };
  const larderSlot = i => { const k = i % 18, layer = Math.floor(k / 9), j = k % 9; return [BUR.larder[0] + (j % 3) * 1.15 + layer * 0.5 + 0.25 * Math.sin(i * 7.3), BUR.larder[1] + 0.5 + layer * 0.8, BUR.zb + 1.2 + Math.floor(j / 3) * 1.2 + layer * 0.5]; };
  // under a low roof the back is kept down and the tail trails behind
  const tunBuf = new Float32Array(I.N);
  const tunnelPose = (p, w) => {
    const k = clamp(-S.lf.p[1] / 2.5, 0, 1); tunBuf.set(p);
    tunBuf[1] = mix(p[1], Math.min(p[1], 3.75), k); for (let i = 0; i < 7; i++) tunBuf[I.TE + i] = p[I.TE + i] * mix(1, 0.2, k);
    setGoal(tunBuf, w);
  };
  function* burGo(s0, s1, speed) {
    const d = Math.abs(s1 - s0), n = Math.max(1, Math.round(d / 7.5)), stride = d / n, Tc = (0.27 + 0.03 * clamp(stride / 9, 0.4, 1.3)) / (speed || 1), dir = s1 > s0 ? 1 : -1;
    let ph = 0.62, s = s0, lastK = 0; const end = 0.62 + n; S.w = 48;
    while (ph < end) {
      ph += S.dt / Tc; const f = ph - Math.floor(ph);
      s += dir * stride / Tc * (1 + 0.55 * Math.cos(TAU * (f - 0.95))) * S.dt; if ((s - s1) * dir > 0) s = s1;
      const lf = burLF(s); S.lf.p = lf.p; S.lf.q = lf.q;
      tunnelPose(hopPose(ph, hopBuf));
      const k = f < 0.3 ? 0 : f < 0.55 ? 1 : 2; if (k !== lastK) { if (k) ev('step', null, 0.5); lastK = k; }
      yield;
    }
    const lf = burLF(s1); S.lf.p = lf.p; S.lf.q = lf.q; tunnelPose(POSE.fours, 26);
  }
  let lastNap = -999, meals = 0, nextStore = 'hollow';
  const napDue = () => meals >= 2 && S.time - lastNap > 150 && !(G.drag && G.drag.item.state === 'drag');
  function* burrowTrip() {
    S.mode = 'burrow'; lookAt(null);
    if (pouchCount() >= 5) yield* showOff();
    S.state = 'toDoor';
    const s2 = BP.s[BUR.at.dive], s3 = BP.s[BUR.at.dive + 1], s4 = BP.s[BUR.at.larder], s8 = BP.s[BUR.at.nest], s11 = BP.s[BUR.at.top];
    yield* goTo(BP.P[0][0], BUR.zt, 0, true, 2);
    yield* faceTo(0);
    { const p0 = S.lf.p.slice(), p1 = [BP.P[0][0], 0, BUR.zt]; yield* tween(0.12, t => { S.lf.p = lerp3(p0, p1, ease(t)); S.lf.p[1] = 0.4 * Math.sin(Math.PI * t); }); S.lf.p = p1; S.heading = 0; S.lf.q = groundQ(0); }
    // a sniff at the door, a look round, and in: head first
    S.cam.mode = 'follow'; setGoal(POSE.sniff, 24); S.sniff = 1.5; lookAt([BUR.A[0], 0, BUR.zt], 0.9); yield* wait(0.45);
    lookCam(); S.earV[0] -= 10; S.blink = 1; yield* wait(0.45); lookAt(null);
    S.surface = 'burrow'; S.state = 'burrow';
    yield* burGo(0, s2 + 4.5, 1);
    S.cam.mode = 'burrow'; S.tailKick = 0.9;                      // the ground in front lifts away: the burrow in section
    yield* wait(0.55);
    yield* burGo(s2 + 4.5, s3 - 0.5, 0.6);
    yield* burGo(s3 - 0.5, s4, 0.8);
    // the larder: everything out of the cheeks and onto the heap
    S.state = 'larder';
    if (pouchCount() > 0) {
      yield* wait(0.2);
      while (pouchCount() > 0) {
        const a = yield* cheekOut(); if (!a) break;
        const si = S.larder % 18, slot = larderSlot(S.larder);
        for (const o of G.items) if (o.state === 'larder' && o.slot === si) o.state = 'gone';
        S.held = null; a.state = 'toss'; a.holdL = null; holdT = null;
        const from = a.p.slice(), q0 = a.q, q1 = qaa(norm([rnd() - .5, rnd() - .5, rnd() - .5]), rnd() * 6);
        S.ov[0].w = S.ov[1].w = 0;
        yield* tween(0.24, t => { a.p = lerp3(from, slot, t); a.p[1] += 1.8 * Math.sin(Math.PI * t); a.q = qslerp(q0, q1, t); S.add[I.A + 4] = -0.12 * Math.sin(Math.PI * t); });
        a.p = slot; a.state = 'larder'; a.slot = si; S.larder++; ev('clack', slot, 3 + (S.larder % 5));
        yield* wait(0.06);
      }
      releaseLimbs(); S.add.fill(0); ev('happy');
      lookAt(larderSlot(S.larder - 1), 0.8); yield* wait(0.5); lookAt(null);
    } else {                                                      // nothing to add this time: a sniff to see that it is all still there
      tunnelPose(POSE.sniff, 22); S.sniff = 1.5; lookAt(larderSlot(Math.max(0, S.larder - 1)), 0.8); yield* wait(0.8); lookAt(null);
    }
    // the bedroom: down on the dry leaves, nose under, eyes shut
    S.state = 'burrow';
    yield* burGo(s4, s8, 0.8);
    S.state = 'sleep'; S.wake = false;
    setGoal(POSE.curl, 9); yield* wait(0.55); S.shut = 1; S.breathRate = 0.9;
    let t = 0;
    while (t < 4.8 && !(S.wake && t > 1.0)) { t += S.dt; const k = Math.min(1, t * 2); S.add[I.PEL + 1] = 0.13 * Math.sin(t * 2.5); S.add[I.A + 1] = 0.03 * Math.sin(t * 2.5); S.add[I.Y + 4] = 0.12 * k; S.add[I.RH] = -0.12 * k; if (rnd() < S.dt * 0.5) S.earV[rnd() < 0.5 ? 0 : 1] -= 8; yield; }
    S.add.fill(0); S.shut = 0; S.breathRate = 2.4; S.blink = 1; meals = 0;
    setGoal(POSE.fours, 13); lookCam(); yield* wait(0.65); S.earV[0] -= 12; S.earV[1] -= 12; S.tailKick = 0.5; yield* wait(0.25); lookAt(null);
    // up the other tunnel; under the door it waits for the ground to come back, then puts its head out for a look
    S.state = 'burrow';
    yield* burGo(s8, s11 - 10.5, 0.9);
    S.cam.mode = 'follow';
    yield* wait(0.95);
    yield* burGo(s11 - 10.5, s11 - 1.0, 0.8);
    S.state = 'peek'; lookAt(add(S.lf.p, [-25, 8, 20]), 1); S.earV[1] -= 10; yield* wait(0.55); lookCam(); S.blink = 1; S.earV[0] -= 12; yield* wait(0.65); lookAt(null);
    yield* burGo(s11 - 1.0, BP.len - 0.6, 1);
    S.surface = 'ground'; S.heading = 0; S.lf.p[1] = 0; S.lf.q = groundQ(0);
    setGoal(POSE.fours, 26); S.tailKick = 0.6; ev('happy'); S.state = 'idle';
    lastNap = S.time;
  }

  // ---------- the mind: what to do next ----------
  let cur = null, G = null, idleCount = 0, lastFood = 0, request = null;
  function* decide() {
    S.mode = 'free'; S.claim = null;
    if (S.surface !== 'ground') { yield* wait(0.1); return; }
    if (request) {
      const r = request; request = null;
      if (r.type === 'tap') { yield* react(G); return; }
      if (r.type === 'dig') { if (r.c.st === 'buried') { S.mode = 'recover'; yield* recover(r.c); } return; }
      if (r.type === 'burrow') { yield* burrowTrip(); return; }
      if (r.type === 'call') {
        const q = r.raw;       // a touch on open ground, with something in the cheeks: that is where the next acorn goes
        if (q && pouchCount() > 0 && canCache() && inField(q[0], q[2]) && freeSpot(q[0], q[2], 7.6)) {
          S.mode = 'cache'; yield* approach(q); const c = newSite(add(S.lf.p, scl(lfX(), DIGX)), lfX()); yield* bury(c, 1, true); cachedOnce = true;
          setGoal(POSE.fours, 26); lookCam(); S.tailKick = 0.5; yield* wait(0.5); lookAt(null); return;
        }
        yield* comeTo(r.p); return;
      }
    }
    if (wish.length) { const c = wish.shift(); if (c.st === 'buried') { S.mode = 'recover'; yield* recover(c); return; } }
    if (firstRecall) {          // the very first time: a short breath, then back to the first hiding place to fetch one
      firstRecall = false;
      if (!(G.drag && G.drag.item.state === 'drag') && buried().length) { S.cam.mode = 'follow'; setGoal(POSE.fours, 24); lookAt(add(S.lf.p, [16, 5, 30]), 0.8); yield* wait(0.6); S.mode = 'recover'; yield* recover(buried()[0]); return; }
    }
    const cnt0 = pouchCount();
    if (G.drag && G.drag.item.state === 'drag' && !(G.drag.item.kind === 0 && cnt0 >= 8)) { S.mode = 'beg'; yield* beg(G); return; }
    const foods = G.items.filter(a => a.state === 'rest' && !a.claimed && a.p[0] > -9 && a.p[0] < 52 && a.p[2] > 0.5 && a.p[2] < 17);
    const cnt = pouchCount();
    if (foods.length) lastFood = S.time;
    const seeds = foods.filter(a => a.kind === 3), acs = foods.filter(a => a.kind !== 3);
    const near = arr => arr.reduce((b, a) => (!b || dist(a.p, S.lf.p) < dist(b.p, S.lf.p)) ? a : b, null);
    if (seeds.length) { const a = near(seeds); a.claimed = true; S.mode = 'pick'; S.claim = a; lookAt(a.p, 1); yield* alert(0.22, a.p); yield* goTo(a.p[0], a.p[2], 6.5); if (a.state === 'rest') { yield* faceTo(Math.atan2(a.p[2] - S.lf.p[2], a.p[0] - S.lf.p[0])); setGoal(POSE.sniff, 24); S.sniff = 1.5; yield* wait(0.4); for (let s = 0; s < 2; s++) S.ov[s].p = a.p.slice(); yield* takeFromAir(a); } return; }
    const full = cnt >= 8 || (cnt >= 6 && !acs.length) || (cnt > 0 && !acs.length && S.time - lastFood > 7);
    const demo = !cachedOnce && (cnt >= 5 || (cnt >= 1 && S.time > 34));        // the first hiding trip comes early, so that it is sure to be seen
    if (full || demo) {
      if (canCache() && (demo || (nextTrip === 'cache' && CACHE_MAX - buried().length >= 3))) {
        const first = !cachedOnce;
        S.mode = 'cache'; yield* scatterTrip(); nextTrip = 'hollow';
        lastMeal = Math.max(lastMeal, S.time - hungerT() + 14); firstRecall = first && buried().length > 1;   // the first time, one is dug up again soon after; later, not straight away
      } else if (nextStore === 'burrow') { yield* burrowTrip(); nextTrip = 'cache'; nextStore = 'hollow'; }      // the hoard is kept in two places: up in the tree, and down in the burrow
      else { S.mode = 'store'; yield* storeTrip(G.items); nextTrip = 'cache'; nextStore = 'burrow'; }
      return;
    }
    if (napDue()) { yield* burrowTrip(); return; }                 // fed and sleepy: home for a nap
    const bur = buried();
    if (bur.length && cnt < 8 && S.time - lastMeal > hungerT() && S.time - lastTrip > 4.5) { S.mode = 'recover'; yield* recover(bur[0]); return; }
    if (acs.length && cnt < 8) { const a = near(acs); S.mode = 'pick'; S.claim = a; a.claimed = true; yield* alert(0.2, a.p); yield* pick(a); return; }
    idleCount++;
    const r = rnd();
    if (idleCount % 5 === 4 && r < 0.6) yield* groom(); else if (r < 0.25) yield* wander(); else yield* idle();
  }
  function init(game) { G = game; solve(0); solve(0); }
  function update(dt) {
    S.dt = dt; S.time += dt;
    if (!cur) cur = decide();
    let r = cur.next(); if (r.done) { cur = decide(); cur.next(); }
    if (S.held) { if (holdT && holdT.k < 1 && S.state !== 'pick') holdT.k = Math.min(1, holdT.k + dt * 4); }
    solve(dt);
    heldPose();
    S.shutS = (S.shutS || 0) + (S.shut - (S.shutS || 0)) * (1 - Math.exp(-dt * 8));
    S.shade += ((S.inHollow ? 0.62 : S.surface === 'burrow' && S.lf.p[1] < -3 ? 0.82 : 1) - S.shade) * (1 - Math.exp(-dt * 6));
  }
  // taps: interrupt only when the animal is free to respond; otherwise it answers with a twitch
  function poke(type, p, raw) {
    S.earV[0] -= 10 + rnd() * 6; S.earV[1] -= 10 + rnd() * 6; S.blink = 1;
    if (S.busy || S.surface !== 'ground' || S.mode === 'store' || S.mode === 'cache' || S.mode === 'burrow') {
      if (S.state === 'sleep') { S.wake = true; return false; }                                    // a touch wakes it
      if (type === 'tap') { ev('chirp'); S.tailKick = 0.8; lookCam(); }
      if (type === 'dig' && wish.length < 2 && wish.indexOf(p) < 0) wish.push(p);                 // remembered until the paws are free
      if (type === 'call' && S.mode === 'cache' && raw && spotQ.length < 3) spotQ.push(raw);       // "the next one here"
      return false;
    }
    if (type === 'burrow' && G.drag && G.drag.item.state === 'drag') return false;
    request = type === 'dig' ? { type, c: p } : { type, p, raw }; interrupt();
    return true;
  }
  function interrupt() { releaseLimbs(); S.add.fill(0); S.squint = 0; S.lf.p[1] = 0; S.lf.q = groundQ(S.heading); if (S.claim) S.claim.claimed = false; setGoal(POSE.fours, 26); cur = decide(); }
  function dragStarted() { if (!S.busy && S.surface === 'ground' && S.mode !== 'store' && S.mode !== 'cache' && S.mode !== 'burrow') interrupt(); }
  const lids = () => { const b = S.blink > 0 ? Math.pow(Math.sin(clamp(S.blink, 0, 1) * Math.PI), 0.6) : 0; const sq = S.squintS = (S.squintS || 0) + ((S.squint || 0) - (S.squintS || 0)) * 0.15; const c = Math.max(b, S.shutS || 0); return [mix(mix(0.93, 0.36, sq), -0.24, c), mix(mix(-0.95, -0.40, sq), -0.08, c)]; };
  return { S, POSE, I, init, update, poke, dragStarted, pouchCount, lids, mouthW, headM, pileSlot, larderSlot };
})();
