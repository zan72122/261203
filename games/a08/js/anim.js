// a08 — the glider's behaviour: perching, looking, reaching, eating, bounding along the limb,
// leaping and gliding. Everything is procedural (no keyframe data): a pose spec is generated per frame
// and eased, so every transition is continuous and the animal never freezes.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, clamp, sat, lerp, smooth, damp, dampV, Spring, wob, rng } = A8;
  const W = A8.W;
  const UP = [0, 1, 0];

  const fwdOf = (h) => [Math.cos(h), 0, -Math.sin(h)];
  const latOf = (h) => [Math.sin(h), 0, Math.cos(h)];
  const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const bez = (a, b, c, d, t) => {
    const s = 1 - t;
    return [0, 1, 2].map((k) => s * s * s * a[k] + 3 * s * s * t * b[k] + 3 * s * t * t * c[k] + t * t * t * d[k]);
  };
  const bezD = (a, b, c, d, t) => {
    const s = 1 - t;
    return [0, 1, 2].map((k) => 3 * s * s * (b[k] - a[k]) + 6 * s * t * (c[k] - b[k]) + 3 * t * t * (d[k] - c[k]));
  };

  function Glider(rig, model) {
    this.rig = rig; this.m = model;
    this.rand = rng(1234);
    this.mode = 'far';
    this.mt = 0;                  // time in mode
    this.x = 5;                   // position along the limb (cm)
    this.heading = -0.5;          // world yaw; 0 = +X (screen right), negative = toward the viewer
    this.headingT = -0.5;
    this.sit = 0;                 // 0 all fours … 1 sitting up
    this.sitT = 0;
    this.gait = 0;                // bounding phase
    this.moving = 0;
    this.squash = new Spring(0, 3.2, 0.42);   // landing compression
    this.spread = 0;              // 0 limbs tucked … 1 fully spread (patagium open)
    this.air = 0;                 // 0 on the limb … 1 airborne pose
    this.look = { yaw: 0, pitch: 0, roll: 0 };
    this.lookS = { yaw: new Spring(0, 3.4, 0.75), pitch: new Spring(0, 3.4, 0.75), roll: new Spring(0, 2.2, 0.8) };
    this.lookPoint = null;        // world point to look at (or null → wander)
    this.wander = { yaw: 0, pitch: 0, roll: 0, next: 0 };
    this.ear = [{ sw: 0, fold: 0, next: 0, tsw: 0 }, { sw: 0, fold: 0, next: 0, tsw: 0 }];
    this.earFoldT = 0;
    this.blink = { t: 0, next: 1.5, dur: 0.13 };
    this.happy = 0;               // squint / contented
    this.happyT = 0;
    this.jaw = 0; this.tongue = 0;
    this.reach = { p: null, k: 0 };
    this.hold = 0;                // hands brought together in front of the mouth
    this.holdW = 1.0;             // half-width of what is being held
    this.sniff = 0;
    this.fluff = 0; this.fluffT = 0;
    this.whisk = 0.3;
    this.vel = [0, 0, 0];
    this.pos = [0, 0, 0];         // body centre (world), for camera / picking
    this.petK = 0;
    this.flight = null;           // {a,b,c,d, t, dur, kind}
    this.rootP = [0, 0, 0]; this.rootQ = Q.id();
    this.farAnchor = null;        // set by the director: where it clings on the far trunk
    this.cling = { climb: 0 };
    this.ps = null;
    this.handT = [null, null];    // eased hand/foot targets
    this.footT = [null, null];
    this.time = 0;
    this.nibble = 0;              // 0..1 bite motion (head dips, jaw opens)
    this.chew = 0;                // chewing intensity
    this.limbSwayY = 0;
    this.onLand = null;           // callbacks
    this.tailFlick = 0;
  }

  // ---- limb surface helpers (the perch moves with the swaying limb) ----
  Glider.prototype.limbTop = function (x) {
    const b = W.branch(x), dy = this.limbSwayY * W.swayK(x);
    return { c: [b.p[0], b.p[1] + dy, b.p[2]], r: b.r, t: b.t };
  };
  // plant a point given desired world x,z onto the limb's upper surface
  Glider.prototype.plant = function (px, pz) {
    const b = this.limbTop(px);
    const a = Math.asin(clamp((pz - b.c[2]) / b.r, -0.93, 0.93));
    const n = [0, Math.cos(a), Math.sin(a)];
    return { p: V.mad(b.c, n, b.r + 0.12), n };
  };

  Glider.prototype.setMode = function (m) { this.mode = m; this.mt = 0; };

  // ---- flights ----
  Glider.prototype.startFlight = function (from, to, kind, dur, via) {
    const d = V.sub(to, from), dh = [d[0], 0, d[2]], D = V.len(dh), dir = V.mul(dh, 1 / (D || 1));
    let c1 = V.add(V.mad(from, dir, D * 0.22), [0, 55, 0]);
    const c2 = V.add(V.mad(to, dir, -D * 0.24), [0, kind === 'out' ? -28 : -22, 0]);
    // optional way-point the curve must pass through at u = 0.3
    if (via) c1 = V.mul(V.sub(V.sub(V.sub(via, V.mul(from, 0.343)), V.mul(c2, 0.189)), V.mul(to, 0.027)), 1 / 0.441);
    this.flight = { a: from.slice(), b: c1, c: c2, d: to.slice(), t: 0, dur, kind, dir, D, q0: this.rootQ.slice() };
    this.setMode('glide');
    this.rig.pose.billow = 0;
  };

  // ---- per-frame ----
  Glider.prototype.update = function (dt, time) {
    this.time = time; this.mt += dt;
    const R = this.rand;
    // blinking
    const bl = this.blink;
    bl.next -= dt;
    if (bl.next <= 0) { bl.t = bl.dur; bl.next = 1.6 + R() * 4.2; if (R() < 0.18) bl.next = 0.28; }
    bl.t = Math.max(0, bl.t - dt);
    // wandering gaze: quick jerks, then stillness — like a real small mammal
    const wd = this.wander;
    wd.next -= dt;
    if (wd.next <= 0) {
      wd.next = 0.7 + R() * 2.6;
      const r = R();
      if (r < 0.3) { wd.yaw = -0.5 + (R() - 0.5) * 0.4; wd.pitch = (R() - 0.5) * 0.2; }      // toward the viewer
      else { wd.yaw = (R() - 0.5) * 1.7; wd.pitch = (R() - 0.35) * 0.7; }
      wd.roll = R() < 0.3 ? (R() - 0.5) * 0.5 : 0;
    }
    // ears: independent radar swivels
    for (let i = 0; i < 2; i++) {
      const e = this.ear[i];
      e.next -= dt;
      if (e.next <= 0) { e.next = 0.4 + R() * 2.2; e.tsw = (R() - 0.5) * 0.9; }
      e.sw = damp(e.sw, e.tsw, 16, dt);
      e.fold = damp(e.fold, this.earFoldT, 9, dt);
    }
    this.happy = damp(this.happy, this.happyT, 5, dt);
    this.fluff = damp(this.fluff, this.fluffT, 4, dt);
    this.sit = damp(this.sit, this.sitT, 6.5, dt);
    this.reach.k = damp(this.reach.k, this.reach.p ? 1 : 0, 7, dt);
    this.hold = damp(this.hold, this.holdT || 0, 9, dt);
    this.heading += angDiff(this.headingT, this.heading) * (1 - Math.exp(-6 * dt));
    this.squash.step(0, dt);
    this.tailFlick = Math.max(0, this.tailFlick - dt * 2.5);

    const prev = this.pos.slice();
    if (this.mode === 'glide') this.poseFlight(dt);
    else if (this.mode === 'far') this.poseCling(dt);
    else this.poseLimb(dt);
    const v = V.mul(V.sub(this.pos, prev), 1 / Math.max(dt, 1e-3));
    this.vel = dampV(this.vel, v, 12, dt);
    this.rig.solve(dt);
  };

  // common face/ear/eye channels
  Glider.prototype.applyFace = function (dt) {
    const P = this.rig.pose, bl = this.blink;
    const b = bl.t > 0 ? Math.sin((1 - bl.t / bl.dur) * Math.PI) : 0;
    const sq = this.happy;
    const lu = Math.max(b, sq * 0.55 + this.petK * 0.3), ll = Math.max(b, sq * 0.85);
    P.lidU = [lu, lu]; P.lidL = [ll, ll];
    for (let i = 0; i < 2; i++) { P.ear[i].sw = this.ear[i].sw; P.ear[i].fold = this.ear[i].fold; }
    // sniffing: tiny fast nose bobs + whisker shiver
    const sn = this.sniff;
    this.whisk = damp(this.whisk, 0.25 + sn * 0.9 + this.chew * 0.5, 8, dt);
    const chewJ = this.chew * (0.07 + 0.07 * Math.sin(this.time * 34));
    P.jaw = Math.max(0, this.jaw + chewJ + this.nibble * 0.34);
    P.tongue = this.tongue;
  };

  // gaze → neck/head deltas
  Glider.prototype.gaze = function (dt, chestQ, headPos, baseN, baseH, quick) {
    let ty, tp, tr = 0;
    if (this.lookPoint) {
      const d = V.norm(V.sub(this.lookPoint, headPos));
      const l = Q.rot(Q.conj(chestQ), d);
      ty = Math.atan2(-l[2], l[0]);
      tp = Math.atan2(l[1], Math.hypot(l[0], l[2])) - (baseN + baseH);
      tr = this.wander.roll * 0.6;
    } else { ty = this.wander.yaw; tp = this.wander.pitch; tr = this.wander.roll; }
    ty = clamp(ty, -1.55, 1.55); tp = clamp(tp, -1.0, 0.9);
    const f = quick || 1;
    this.lookS.yaw.f = 3.4 * f; this.lookS.pitch.f = 3.4 * f;
    const y = this.lookS.yaw.step(ty, dt) + (this.prepBob || 0), p = this.lookS.pitch.step(tp, dt), r = this.lookS.roll.step(tr, dt);
    const sniffBob = this.sniff * Math.sin(this.time * 41) * 0.035;
    return {
      neck: Q.euler(y * 0.4, baseN + p * 0.4, r * 0.3),
      head: Q.euler(y * 0.6, baseH + p * 0.6 + sniffBob - this.nibble * 0.3, r * 0.7),
    };
  };

  // ---- on the limb: crouch ⇄ sit-up, reach, hold, bound ----
  Glider.prototype.poseLimb = function (dt) {
    const P = this.rig.pose, rig = this.rig, t = this.time;
    const h = this.heading, fwd = fwdOf(h), lat = latOf(h), sit = this.sit;
    // walking
    let mv = 0;
    if (this.xT !== undefined && Math.abs(this.xT - this.x) > 0.15) {
      const dir = Math.sign(this.xT - this.x), sp = 30;
      const step = Math.min(Math.abs(this.xT - this.x), sp * dt);
      this.x += dir * step; this.gait += step / 5.2 * Math.PI; mv = 1;
      this.headingT = dir > 0 ? -0.12 : Math.PI + 0.12;
    }
    this.moving = damp(this.moving, mv, 10, dt);
    const mvk = this.moving, gs = Math.sin(this.gait), gc = Math.cos(this.gait);

    const top = this.limbTop(this.x);
    // across-the-limb offset so the body centre stays over the wood whichever way it faces
    const O = V.add(top.c, [0, top.r, 0]);
    const sq = this.squash.x + (this.crouch || 0) * 0.75;
    const breath = Math.sin(t * 13.5) * 0.012;
    const rk = this.reach.k;
    let lean = [0, 0, 0], reachPitch = 0, reachDist = 0;
    if (this.reach.p && rk > 0.01) {
      const to = V.sub(this.reach.p, V.add(O, [0, 3.5, 0]));
      reachDist = V.len(to);
      const n = V.norm(to);
      lean = V.mul([n[0], Math.min(0, n[1]) * 0.5, n[2]], Math.min(3.0, reachDist * 0.3) * rk);
      reachPitch = clamp(Math.atan2(n[1], Math.hypot(n[0], n[2])), -1.0, 0.8);
    }
    const bob = mvk * Math.abs(gs) * 0.7;
    const pelvis = V.add(V.add(O, lean), V.add(V.mul(UP, lerp(2.45, 2.3, sit) - sq * 1.1 + bob + breath * 2), V.mul(fwd, -lerp(2.2, 0.5, sit))));
    const pitch = lerp(0.6, 1.16, sit) - sq * 0.25 + rk * (1 - sit) * (reachPitch < 0 ? reachPitch * 0.55 : reachPitch * 0.3) + mvk * gs * 0.12;
    this.rootP = pelvis; this.rootQ = Q.euler(h, pitch, Math.sin(t * 0.7) * 0.02);
    P.rootP = pelvis; P.rootQ = this.rootQ;
    const ext = rk * (1 - sit) * 0.8 + mvk * (0.25 + 0.3 * gc);
    const s0 = lerp(-0.4, -0.2, sit) + ext * 0.3 + sq * 0.2 + breath, s1 = lerp(-0.45, -0.3, sit) + ext * 0.32 + sq * 0.2 - breath;
    const bN = lerp(0.15, -0.3, sit) + ext * 0.12, bH = lerp(0.2, -0.42, sit);
    P.spine[0] = Q.euler(0, s0, 0); P.spine[1] = Q.euler(0, s1, 0);
    const chestQ = Q.mul(Q.mul(this.rootQ, P.spine[0]), P.spine[1]);
    const headPos = rig.wp[rig.B.head];
    const gz = this.gaze(dt, chestQ, headPos, bN, bH, this.reach.p ? 1.5 : 1);
    P.spine[2] = gz.neck; P.spine[3] = gz.head;
    rig.solveSpine();

    // feet & hands
    const footF = lerp(-1.0, 0.9, sit), footL = lerp(2.4, 2.3, sit);
    const handF = 5.2, handL = 1.7;
    const mouth = rig.headPoint([4.0, -1.25 - this.holdW * 0.25, 0]);
    this.holdPoint = mouth;
    const hx = rig.headDir([0, 0, 1]), hfw = rig.headDir([1, 0, 0]), hup = rig.headDir([0, 1, 0]);
    const chestP = rig.wp[rig.B.chest], chU = Q.rot(chestQ, [0, 1, 0]), chF = Q.rot(chestQ, [1, 0, 0]), chR = Q.rot(chestQ, [0, 0, 1]);
    for (let si = 0; si < 2; si++) {
      const s = si ? -1 : 1;
      // --- hind foot
      const st = mvk * (-1.7 * gc);
      const fp = this.plant(O[0] + fwd[0] * (footF + st) + lat[0] * footL * s, O[2] + fwd[2] * (footF + st) + lat[2] * footL * s);
      let fpos = V.add(fp.p, V.mul(fp.n, mvk * Math.max(0, -gs) * 1.1));
      this.footT[si] = this.footT[si] ? dampV(this.footT[si], fpos, 30, dt) : fpos;
      const L = P.leg[si];
      L.t = this.footT[si];
      L.pole = V.add(V.add(V.mul(fwd, 0.7), V.mul(UP, 0.6)), V.mul(lat, 0.75 * s));
      L.hd = V.tangent(V.add(fwd, V.mul(lat, 0.45 * s)), fp.n); L.hu = fp.n; L.curl = 0.42;
      // --- hand
      const sh = mvk * (1.7 * gc);
      const hp = this.plant(O[0] + lean[0] * 1.2 + fwd[0] * (handF + sh) + lat[0] * handL * s, O[2] + lean[2] * 1.2 + fwd[2] * (handF + sh) + lat[2] * handL * s);
      let hpos = V.add(hp.p, V.mul(hp.n, mvk * Math.max(0, gs) * 1.1));
      let hd = V.tangent(V.add(fwd, V.mul(lat, 0.2 * s)), hp.n), hu = hp.n, curl = 0.38;
      let pole = V.add(V.add(V.mul(fwd, -0.6), V.mul(UP, 0.5)), V.mul(lat, 0.7 * s));
      // free hands when sitting: tucked at the chest, or brought together to hold food at the mouth
      if (sit > 0.01 || this.hold > 0.01) {
        const tuck = V.add(V.add(V.add(chestP, V.mul(chF, 2.3)), V.mul(chU, -2.4)), V.mul(chR, 1.05 * s));
        const holdP = V.add(mouth, V.mul(hx, (this.holdW + 0.22) * s));
        const free = V.lerp(tuck, holdP, this.hold);
        const k = Math.max(sit, this.hold);
        hpos = V.lerp(hpos, free, smooth(0, 1, k));
        const fhd = V.norm(V.add(V.add(V.mul(hup, 0.85), V.mul(hfw, 0.35)), V.mul(hx, -0.35 * s)));
        hd = V.norm(V.lerp(hd, V.lerp(V.norm(V.add(V.mul(chF, 0.8), V.mul(chU, -0.5))), fhd, this.hold), k));
        hu = V.norm(V.lerp(hu, V.lerp(chU, V.mul(hx, s), this.hold), k));
        curl = lerp(curl, lerp(0.75, 0.62, this.hold), k);
        pole = V.lerp(pole, V.add(V.add(V.mul(chF, -0.3), V.mul(chU, -0.8)), V.mul(chR, 0.7 * s)), k);
      }
      // reaching for something offered
      if (this.reach.p && rk > 0.01) {
        const want = V.add(this.reach.p, V.mul(lat, 0.9 * s));
        const kk = rk * (si === this.reachHand || this.reachBoth ? 1 : 0.0) * sat(1.4 - reachDist * 0.06);
        hpos = V.lerp(hpos, want, kk);
        const dirR = V.norm(V.sub(this.reach.p, chestP));
        hd = V.norm(V.lerp(hd, dirR, kk)); curl = lerp(curl, 0.15, kk);
        hu = V.norm(V.lerp(hu, V.add(UP, V.mul(lat, -0.5 * s)), kk));
      }
      this.handT[si] = this.handT[si] ? dampV(this.handT[si], hpos, 26, dt) : hpos;
      const A = P.arm[si];
      A.t = this.handT[si]; A.pole = pole; A.hd = hd; A.hu = hu; A.curl = curl;
    }
    // tail: draped over the limb, slow sway, occasional flick; props the body when sitting
    const ts = rig.tailShape;
    ts.droop = lerp(0.85, 0.55, sit); ts.curl = lerp(0.0, -0.25, sit) + this.tailFlick * 0.5;
    ts.side = Math.sin(t * 0.55) * 0.35 + wob(t * 0.3, 3) * 0.25 + this.tailFlick * Math.sin(t * 20) * 0.5;
    ts.stiff = 0.16;
    P.billow = 0; P.flutter = 0; P.memFold = 1;
    this.pos = V.add(O, [0, 3.2 + sit * 1.5, 0]);
    this.applyFace(dt);
  };

  // ---- airborne ----
  Glider.prototype.poseFlight = function (dt) {
    const P = this.rig.pose, rig = this.rig, f = this.flight, t = this.time;
    f.t += dt;
    const u0 = sat(f.t / f.dur);
    // timing: explosive leap, long glide, braking flare
    const u = u0 < 0.5 ? 0.5 * Math.pow(u0 * 2, 1.25) : 1 - 0.5 * Math.pow((1 - u0) * 2, 1.55);
    const p = bez(f.a, f.b, f.c, f.d, u);
    let d = V.norm(bezD(f.a, f.b, f.c, f.d, clamp(u, 0.02, 0.98)));
    const yaw = Math.atan2(-f.dir[2], f.dir[0]);
    const pathPitch = Math.asin(clamp(d[1], -1, 1));
    // membrane snaps open just after take-off, folds on touch-down
    const open = smooth(0.07, 0.17, u0), close = smooth(0.93, 1.0, u0);
    this.spread = open * (1 - close);
    const flare = smooth(0.78, 0.97, u0);
    const pitch = lerp(lerp(pathPitch * 0.6 + 0.5 * (1 - open), pathPitch * 0.35 + 0.1, open), f.kind === 'out' ? 1.25 : 0.95, flare);
    const roll = (Math.sin(t * 2.3) * 0.07 + wob(t * 0.9, 7) * 0.08) * this.spread * (1 - flare);
    this.rootQ = Q.euler(yaw + wob(t * 0.7, 11) * 0.05 * this.spread, pitch, roll);
    if (f.t < 0.3) this.rootQ = Q.nlerp(f.q0, this.rootQ, smooth(0, 0.3, f.t));   // the push-off turns it into the air
    // root is the pelvis; keep the body centre on the path
    const bodyF = Q.rot(this.rootQ, [1, 0, 0]);
    this.rootP = V.mad(p, bodyF, -4.5);
    P.rootP = this.rootP; P.rootQ = this.rootQ;
    const sp = this.spread;
    P.spine[0] = Q.euler(0, lerp(-0.35, 0.04, sp) - flare * 0.2, 0);
    P.spine[1] = Q.euler(0, lerp(-0.4, 0.05, sp) - flare * 0.25, 0);
    const chestQ = Q.mul(Q.mul(this.rootQ, P.spine[0]), P.spine[1]);
    // look where it is going (the landing spot)
    const savedLook = this.lookPoint;
    this.lookPoint = f.d;
    const gz = this.gaze(dt, chestQ, rig.wp[rig.B.head], 0.1, 0.22, 2);
    this.lookPoint = savedLook;
    P.spine[2] = gz.neck; P.spine[3] = gz.head;
    rig.solveSpine();
    const m = this.m;
    for (let si = 0; si < 2; si++) {
      const s = si ? -1 : 1;
      const aD = m.limbDef(s, true), lD = m.limbDef(s, false);
      const steer = Math.sin(t * 3.1 + si * 2) * 0.25 * sp;
      // spread targets = bind pose (the true gliding posture); tucked = pulled in under the body
      const armS = V.add(aD.j[2], [0.2, steer * 0.6 + 0.25, 0.3 * s]), armT = [8.6, -1.9, 1.5 * s];
      const legS = V.add(lD.j[2], [0, 0.2, 0.3 * s]), legT = [-0.3, -2.1, 1.7 * s];
      // on the flare all four reach forward for the landing
      const armL = [12.2, -3.4, 2.2 * s], legL = [3.6, -4.4, 2.6 * s];
      let ab = V.lerp(V.lerp(armT, armS, sp), armL, flare * 0.85), lb = V.lerp(V.lerp(legT, legS, sp), legL, flare * 0.85);
      const A = P.arm[si], L = P.leg[si];
      A.t = rig.bindToWorld(rig.B.chest, ab); L.t = rig.bindToWorld(rig.B.pelvis, lb);
      const cq = rig.wq[rig.B.chest], pq = rig.wq[rig.B.pelvis];
      A.pole = Q.rot(cq, [-0.4, lerp(-0.6, 0.35, sp), 0.3 * s]); L.pole = Q.rot(pq, [0.5, lerp(-0.2, 0.35, sp), 0.4 * s]);
      A.hd = Q.rot(cq, V.lerp([0.8, -0.3, 0.3 * s], aD.d[2], sp)); A.hu = Q.rot(cq, [0, 1, 0]); A.curl = lerp(0.6, 0.0, sp);
      L.hd = Q.rot(pq, V.lerp([0.6, -0.6, 0.3 * s], lD.d[2], sp)); L.hu = Q.rot(pq, [0, 1, 0]); L.curl = lerp(0.6, 0.0, sp);
      this.handT[si] = A.t.slice(); this.footT[si] = L.t.slice();
    }
    P.billow = sp * (1.0 + 0.25 * Math.sin(t * 7)); P.memFold = 1 - sat(sp * 2.5);
    P.flutter = sp * (0.35 + 0.3 * (1 - flare));
    const ts = rig.tailShape;
    ts.droop = lerp(0.3, 0.0, sp); ts.curl = flare * 0.3; ts.side = Math.sin(t * 2.3) * 0.25 * sp; ts.stiff = lerp(0.3, 0.75, sp);
    this.pos = p;
    this.earFoldT = 0.55 * sp;
    this.applyFace(dt);
    if (u0 >= 1) {
      this.flight = null; this.spread = 0;
      if (this.onLand) this.onLand(f.kind);
    }
  };

  // ---- clinging to the far trunk: head-up after landing and while it hop-climbs; then it pivots round
  //      head-down, lifts its face toward us and sizes up the leap home ----
  Glider.prototype.poseCling = function (dt) {
    const P = this.rig.pose, rig = this.rig, t = this.time, a = this.farAnchor, cl = this.cling;
    const n = a.n, side0 = V.norm(V.cross(UP, n));
    cl.flip = damp(cl.flip || 0, cl.flipT || 0, 4.2, dt);
    const fl = smooth(0, 1, cl.flip), R = Q.axis(n, Math.PI * fl);
    const up = Q.rot(R, UP), side = Q.rot(R, side0);
    const sq = this.squash.x;
    const surf = V.add(a.p, [0, cl.climb, 0]);
    const q = Q.mul(R, Q.fromAxes(UP, n, V.cross(UP, n)));
    this.rootQ = Q.mul(q, Q.euler(0, lerp(-0.12, 0.2, fl) - sq * 0.2, Math.sin(t * 0.8) * 0.03));
    this.rootP = V.add(V.add(surf, V.mul(n, 2.3 - sq * 0.8 + 0.5 * fl)), V.mul(up, -4));
    P.rootP = this.rootP; P.rootQ = this.rootQ;
    P.spine[0] = Q.euler(0, 0.1, 0); P.spine[1] = Q.euler(0, 0.12, 0);
    const chestQ = Q.mul(Q.mul(this.rootQ, P.spine[0]), P.spine[1]);
    const gz = this.gaze(dt, chestQ, rig.wp[rig.B.head], 0.35, 0.55, 1);
    P.spine[2] = gz.neck; P.spine[3] = gz.head;
    rig.solveSpine();
    for (let si = 0; si < 2; si++) {
      const s = si ? -1 : 1;
      const A = P.arm[si], L = P.leg[si];
      A.t = V.add(V.add(surf, V.mul(up, 6.2)), V.add(V.mul(side, -3.4 * s), V.mul(n, 0.3)));
      L.t = V.add(V.add(surf, V.mul(up, -6.5)), V.add(V.mul(side, -3.6 * s), V.mul(n, 0.3)));
      A.pole = V.add(V.mul(n, 0.8), V.mul(side, -0.6 * s)); L.pole = V.add(V.mul(n, 0.8), V.mul(side, -0.6 * s));
      A.hd = V.norm(V.add(up, V.mul(side, -0.4 * s))); A.hu = n; A.curl = 0.5;
      L.hd = V.norm(V.add(V.mul(up, 0.3), V.mul(side, -0.9 * s))); L.hu = n; L.curl = 0.5;
      this.handT[si] = A.t.slice(); this.footT[si] = L.t.slice();
    }
    const ts = rig.tailShape;
    ts.droop = lerp(0.9, 0.06, fl); ts.curl = 0.1 * fl; ts.side = Math.sin(t * 0.9) * 0.3; ts.stiff = lerp(0.2, 0.5, fl);
    P.billow = 0; P.flutter = 0; P.memFold = 1;
    this.pos = V.add(surf, V.mul(n, 3));
    this.earFoldT = 0;
    this.applyFace(dt);
  };

  A8.Glider = Glider;
  A8.fwdOf = fwdOf; A8.latOf = latOf;
})();
