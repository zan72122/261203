// a02: behaviour — one hedgehog that sniffs things out, eats, and rolls into a ball.
'use strict';
(function () {
  const A = window.A02, M = A.M, Hog = A.Hog, W = A.World;
  const Sim = (A.Sim = {});
  const PI = Math.PI;
  const ROAM = { x0: -1.25, x1: 1.28, z0: -1.2, z1: 0.66 };
  const STAND_Y = 0.285, BALL_Y = 0.435, STANDOFF = 0.80, STRIDE = 0.21;
  const DISH = W.DISH;
  const SND = (n, a, b) => { if (A.Audio && A.Audio[n]) A.Audio[n](a, b); };

  let H, toy, treats, crumbs, pointers, time, lastInput, treatSeq, stats;
  let cam, scent, wisps;
  const Foam = Hog.Foam;
  // self-anointing: the stages, in the order the real animal goes through them
  const AN = { NOTICE: 0, GO: 1, SNIFF: 2, LICK: 3, FROTH: 4, TWIST: 5, DONE: 6 };
  const FOAM_HOLD = 34, FOAM_FADE = 30;          // the coat stays, then pops away bubble by bubble
  const SCENT_REST_Y = 0.109, SCENT_STAND_Y = 0.215, SCENT_LEVER = 0.17;
  const SCENT_COL = [[1.0, 0.50, 0.74], [1.0, 0.80, 0.22], [0.70, 0.55, 1.0]];

  Sim.reset = function () {
    time = 0; lastInput = -100; treatSeq = 0;
    treats = []; crumbs = []; pointers = {};
    stats = { curled: 0, fed: 0, dragged: false, show: 0, showT: 0, toyEvent: false, toyAt: 25, selfFed: -100, toySniffed: false,
      scentEvent: false, scentAt: 8, scentN: 0, anoints: 0, anointEnd: -100, scentTouched: false, scentTouchAt: -100, popSnd: 0 };
    H = {
      x: 0.85, z: -0.35, yaw: PI * 0.92, v: 0, w: 0, mode: 'wander', mt: 0, sub: 0, st: 0,
      target: [0.1, -0.1], pause: null, pauseT: 0,
      curl: 0, curlTo: 0, erect: 0.08, erectTo: 0.08, hood: 0, hoodTo: 0, splat: 0, splatTo: 0,
      pitch: 0, pitchTo: 0, roll: 0, dy: 0, vy: 0,
      headYaw: 0, headPitch: -0.15, look: null, lookK: 1,
      sniffAmp: 0.25, sniffTo: 0.25, sniffPh: 0, sniffSnd: 0,
      jaw: 0, jawTo: 0, chewing: false, chewT: 0, biteT: 0,
      blink: 0, blinkAt: 2.5, squint: 0, squintTo: 0, ear: [0, 0], earAt: 1.5,
      gait: 0, gaitIdle: true, feet: null, feetFrom: [null, null, null, null],
      ballQ: M.qIdent(), ballV: [0, 0], ballT: 0, qFrom: null, qTo: null,
      touches: [{ d: [0, 1, 0], s: 0 }, { d: [0, 1, 0], s: 0 }, { d: [0, 1, 0], s: 0 }, { d: [0, 1, 0], s: 0 }], touchI: 0,
      food: null, petT: 0, trust: 0, wiggle: 0,
      bend: 0, bendTo: 0, neck: 0, neckTo: 0, hroll: 0, hrollTo: 0, lean: 0, leanTo: 0, hov: null,
      tng: { ext: 0, to: 0, tip: [0, 0, 0], bow: [0, 0, 0], fwd: 0.5 }, an: null,
    };
    scent = { on: false, st: 'none', kind: 0, pos: [0, 5, 0], q: M.qIdent(), az: 0, fresh: false, t: 0, vel: [0, 0, 0], wob: 0, scale: 1, puff: 0 };
    wisps = [];
    if (Foam.amt) Foam.clear(); Foam.mouth = 0; Foam.tip = 0;
    H.feet = idealFeet();
    toy = { on: false, pos: [3, 1, 0], vel: [0, 0, 0], q: M.qIdent(), grab: false, rest: false, lastHit: -10 };
    cam = { at: [0, 0.2, 0], dist: 4.48, pitch: 0.353, zoom: 0, zoomTo: 0, lift: 0 };
    Sim.H = H; Sim.toy = toy; Sim.stats = stats; Sim.scent = scent;
  };

  // ---------- helpers ----------
  const fwd = () => [Math.cos(H.yaw), -Math.sin(H.yaw)];
  function rootMat() { return M.mmul(M.trans(H.x, 0, H.z), M.rotY(H.yaw)); }
  function idealFeet() {      // where the feet want to be; they shuffle round when the trunk bends
    const r = rootMat(), P = { bend: H.bend, curl: 0 }, sp = 1 + 0.22 * Math.min(1, Math.abs(H.bend));
    return Hog.FEET_REST.map((f, i) => M.tp(r, Hog.bendPt([f[0], f[1], f[2] * (i < 2 ? sp : 1)], f[0], P)));
  }
  const absorbed = () => H.mode === 'anoint' && H.sub >= AN.LICK;   // lost in it: a poke will not stop her
  function setMode(m) { H.mode = m; H.mt = 0; H.sub = 0; H.st = 0; }
  Sim.setMode = setMode;
  function dishItems() {
    if (Sim._dish) return Sim._dish;
    const rnd = M.rng(5), out = [], c = DISH.pos;
    for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, r = rnd() * 0.17; out.push({ type: 2, pos: [c[0] + Math.cos(a) * r, 0.045 + rnd() * 0.012, c[2] + Math.sin(a) * r], q: M.qAxis([0, 1, 0], rnd() * 6), scale: 1 }); }
    const aq = (yaw, tilt) => M.qMul(M.qMul(M.qAxis([0, 1, 0], yaw), M.qAxis([0, 0, 1], 0.42 + tilt)), M.qAxis([1, 0, 0], -PI / 2));
    out.push({ type: 0, pos: [c[0] - 0.09, 0.060, c[2] - 0.07], q: aq(1.2, 0.25), scale: 1 });
    out.push({ type: 0, pos: [c[0] + 0.07, 0.075, c[2] - 0.02], q: aq(2.0, 0.45), scale: 1 });
    out.push({ type: 1, pos: [c[0] + 0.02, 0.085, c[2] + 0.14], q: M.qAxis([1, 0, 0], 0.5), scale: 1 });
    out.push({ type: 1, pos: [c[0] - 0.05, 0.09, c[2] + 0.10], q: M.qAxis([0, 0, 1], 0.9), scale: 1 });
    out.push({ type: 1, pos: [c[0] + 0.15, 0.08, c[2] - 0.10], q: M.qAxis([0, 0, 1], -0.4), scale: 1 });
    return (Sim._dish = out);
  }
  function addTouch(d, s) {
    const t = H.touches[H.touchI]; H.touchI = (H.touchI + 1) % 4; t.d = d; t.s = s;
  }
  function crumb(p, col, n, life) {
    for (let i = 0; i < n; i++) crumbs.push({ p: p.slice(), v: [M.rand(-0.35, 0.35), M.rand(0.2, 0.8), M.rand(-0.35, 0.35)], s: M.rand(0.008, 0.016), c: col, life: life ? M.rand(life * 0.6, life) : M.rand(5, 9), rest: false });
    if (crumbs.length > 90) crumbs.splice(0, crumbs.length - 90);
  }

  // ---------- public input API (world-space) ----------
  Sim.pointerDown = function (id, ray) {
    lastInput = time;
    const p = { id, role: 'floor', t0: time, moved: 0, floor: floorHit(ray, 0), last: null };
    pointers[id] = p;
    // toy ball
    if (toy.on) {
      const h = raySphere(ray, toy.pos, W.BALL_R * 2.0);
      if (h) { p.role = 'toy'; toy.grab = true; toy.rest = false; p.vel = [0, 0]; return p; }
    }
    // the flower
    if (scent.on && (scent.st === 'rest' || scent.st === 'held')) {
      const h = raySphere(ray, scent.pos, 0.20);
      if (h) {
        p.role = 'scent'; scent.st = 'held'; scent.vel = [0, 0, 0]; SND('pick');
        stats.scentTouched = true; stats.scentTouchAt = time; scentWake();
        return p;
      }
    }
    // hedgehog
    const hh = hogHit(ray);
    if (hh) {
      p.role = 'hog'; p.dir = hh.dir; p.ballGrab = H.curl > 0.6;
      p.last = floorHit(ray, H.curl > 0.6 ? BALL_Y : 0.25);
      addTouch(hh.dir, H.curl > 0.5 ? 0 : 0.9);
      return p;
    }
    // dish -> pick up a treat
    const f = p.floor;
    const dd = f ? Math.hypot(f[0] - DISH.pos[0], f[2] - DISH.pos[2]) : 9;
    const dh = raySphere(ray, [DISH.pos[0], 0.08, DISH.pos[2]], DISH.r * 1.25);
    if (dd < DISH.r * 1.35 || dh) {
      const type = [0, 1, 0, 2, 1][treatSeq++ % 5];
      const hp = floorHit(ray, 0.24) || [DISH.pos[0], 0.24, DISH.pos[2]];
      p.role = 'treat';
      p.treat = { type, pos: hp, vel: [0, 0, 0], q: randTreatQ(type), scale: 0.01, grow: 1, held: true, bites: type === 0 ? 6 : 3, max: type === 0 ? 6 : 3, id: Math.random() };
      treats.push(p.treat); SND('pick');
      return p;
    }
    // a treat lying on the floor
    if (f) {
      let best = null, bd = 0.26;
      for (const t of treats) { if (t.held || t.eating) continue; const d = Math.hypot(t.pos[0] - f[0], t.pos[2] - f[2]); if (d < bd) { bd = d; best = t; } }
      if (best) { p.role = 'treat'; p.treat = best; best.held = true; best.rest = false; SND('pick'); return p; }
    }
    p.role = 'floor'; if (f) SND('knock');
    return p;
  };
  Sim.pointerMove = function (id, ray, pxMoved) {
    const p = pointers[id]; if (!p) return;
    lastInput = time; p.moved += pxMoved;
    p.floor = floorHit(ray, 0) || p.floor;
    if (p.role === 'treat') {
      const hp = floorHit(ray, 0.24);
      if (hp) { clampPt(hp, 0.25); p.treat.pos = M.mix3(p.treat.pos, hp, 0.6); }
      if (p.moved > 30) stats.dragged = true;
    } else if (p.role === 'scent') {
      const hp = floorHit(ray, 0.26);
      if (hp && p.moved > 10) { clampPt(hp, 0.2); scent.pos = M.mix3(scent.pos, hp, 0.6); }
    } else if (p.role === 'toy') {
      const hp = floorHit(ray, W.BALL_R + 0.02);
      if (hp) {
        clampPt(hp, 0.3);
        const dx = hp[0] - toy.pos[0], dz = hp[2] - toy.pos[2];
        p.vel = [M.lerp(p.vel[0], dx / 0.016, 0.3), M.lerp(p.vel[1], dz / 0.016, 0.3)];
        spinToy(dx, dz); toy.pos = [hp[0], hp[1], hp[2]];
      }
    } else if (p.role === 'hog') {
      if (H.curl > 0.6) {            // roll the ball under the finger
        const hp = floorHit(ray, BALL_Y);
        if (hp && p.last) {
          let dx = M.clamp(hp[0] - p.last[0], -0.2, 0.2), dz = M.clamp(hp[2] - p.last[2], -0.2, 0.2);
          H.ballV = [M.lerp(H.ballV[0], dx / 0.016, 0.35), M.lerp(H.ballV[1], dz / 0.016, 0.35)];
          moveBall(dx, dz); p.rolled = (p.rolled || 0) + Math.hypot(dx, dz);
        }
        p.last = hp;
        if (H.mode === 'ball') H.ballT = Math.max(H.ballT, 1.1);
      } else {
        const hh = hogHit(ray);
        if (hh && p.moved > 14) {     // stroking
          addTouch(hh.dir, -0.9);
          if (H.mode !== 'petted' && H.mode !== 'startle' && H.mode !== 'ball' && !absorbed()) { setMode('petted'); }
          H.petT = time; p.pet = true;
          if (Foam.any && !absorbed()) {   // a stroking hand wipes the froth away
            const cd = Hog.dirToCanon(Sim.pose(), hh.dir);
            if (cd) Foam.wipe(cd, 0.42, 0.16);
          }
        }
      }
    }
  };
  Sim.pointerUp = function (id) {
    const p = pointers[id]; if (!p) return;
    delete pointers[id]; lastInput = time;
    if (p.role === 'treat') {
      const t = p.treat; t.held = false; t.vel = [0, 0, 0]; t.rest = false;
      const dd = Math.hypot(t.pos[0] - DISH.pos[0], t.pos[2] - DISH.pos[2]);
      if (t.eating) {
        // let go while it was nibbling from the hand: it simply keeps the treat and goes on eating
        if (H.mode === 'follow' && H.curl < 0.3) { H.food = t; setMode('seek'); H.sub = 3; H.st = 0.5; }
        else t.eating = false;
      } else if (dd < DISH.r * 1.05) {
        // just a tap on the dish: the treat hops out toward the hedgehog
        let dx = H.x - DISH.pos[0], dz = H.z - DISH.pos[2]; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
        if (dz > 0.2) { dz = -0.2; }
        const k = M.clamp((d - 1.0) * 0.9 + 1.9, 1.9, 3.0);
        t.vel = [dx * k + M.rand(-0.2, 0.2), 4.6, dz * k + M.rand(-0.2, 0.2)]; stats.dragged = stats.dragged || stats.fed > 0;
      }
    } else if (p.role === 'scent') {
      // let go: it drops; a mere tap makes it hop and give off a fresh puff of scent
      const tap = p.moved < 14;
      scent.st = 'drop'; scent.vel = [0, tap ? 3.3 : 0, 0];
      if (tap) { if (scent.fresh) scent.puff = 14; SND('pof', 0.6); }
    } else if (p.role === 'toy') {
      toy.grab = false; const v = p.vel || [0, 0], sp = Math.hypot(v[0], v[1]), k = sp > 3.2 ? 3.2 / sp : 1;
      toy.vel = [v[0] * k, 0, v[1] * k];
    } else if (p.role === 'hog') {
      if (!p.pet && !(p.rolled > 0.05)) Sim.poke(p.dir);
    } else if (p.role === 'floor') {
      if (p.floor && H.mode === 'wander' && time - p.t0 < 0.5) { H.target = clampXZ([p.floor[0], p.floor[2]]); H.sub = 1; H.pause = 'sniffFloor'; }
    }
  };
  Sim.poke = function (dir) {
    if (absorbed()) { H.vy = 0.5; SND('huff', 0.25); return; }
    if (H.mode === 'ball' || H.mode === 'peek' || H.mode === 'startle') {
      if (H.mode === 'peek') { setMode('ball'); }
      H.ballT = Math.max(H.ballT, 1.7); H.vy = 0.9; SND('huff', 0.6);
      return;
    }
    startle();
  };
  function startle() {
    if (H.mode === 'ball' || H.mode === 'startle' || absorbed()) return;
    if (H.food) { H.food.eating = false; if (!H.food.held) H.food.rest = false; H.food = null; }
    H.chewing = false;
    setMode('startle'); H.vy = 1.5; SND('huff', 1);
    stats.curled++;
    if (stats.show === 0) { stats.show = 1; stats.showT = time; }
  }
  Sim.startle = startle;

  function randTreatQ(type) {
    if (type === 0) return M.qMul(M.qMul(M.qAxis([0, 1, 0], PI / 2 + M.rand(-0.7, 0.7)), M.qAxis([0, 0, 1], 0.42)), M.qAxis([1, 0, 0], -PI / 2));
    return M.qAxis(M.norm([M.rand(-1, 1), M.rand(-1, 1), M.rand(-1, 1)]), M.rand(0, 3));
  }
  function floorHit(ray, y) {
    if (ray.d[1] > -0.02) { // above horizon: pin to far floor
      const t = 9; return [ray.o[0] + ray.d[0] * t, y, Math.min(ray.o[2] + ray.d[2] * t, 0)];
    }
    const t = (y - ray.o[1]) / ray.d[1];
    return [ray.o[0] + ray.d[0] * t, y, ray.o[2] + ray.d[2] * t];
  }
  function clampPt(p, m) { p[0] = M.clamp(p[0], ROAM.x0 - 0.6 - m, ROAM.x1 + 0.5 + m); p[2] = M.clamp(p[2], ROAM.z0 - 0.8 - m, ROAM.z1 + 0.7 + m); }
  function clampXZ(p) { return [M.clamp(p[0], ROAM.x0, ROAM.x1), M.clamp(p[1], ROAM.z0, ROAM.z1)]; }
  function raySphere(ray, c, r) {
    const oc = M.sub(ray.o, c), b = M.dot(oc, ray.d), cc = M.dot(oc, oc) - r * r, disc = b * b - cc;
    if (disc < 0) return null; const t = -b - Math.sqrt(disc); return t > 0 ? M.add(ray.o, M.mul(ray.d, t)) : null;
  }
  function hogHit(ray) {
    const pose = Sim.pose(), mats = Hog.matrices(pose), inv = M.invert(mats.body);
    const o = M.tp(inv, ray.o), d = M.td(inv, ray.d), c = H.curl, D = Hog.DIM;
    const r = [M.lerp(D[0], D[3], c) + 0.12, M.lerp(D[1], D[3], c) + 0.12, M.lerp(D[2], D[3], c) + 0.12];
    const os = [o[0] / r[0], o[1] / r[1], o[2] / r[2]], ds = [d[0] / r[0], d[1] / r[1], d[2] / r[2]];
    const a = M.dot(ds, ds), b = M.dot(os, ds), cc = M.dot(os, os) - 1, disc = b * b - a * cc;
    let best = null;
    if (disc >= 0) { const t = (-b - Math.sqrt(disc)) / a; if (t > 0) best = { t, dir: M.norm([os[0] + ds[0] * t, os[1] + ds[1] * t, os[2] + ds[2] * t]) }; }
    if (c < 0.5) {
      const hc = [0.56, -0.04, 0], oc = M.sub(o, hc), bb = M.dot(oc, d), c2 = M.dot(oc, oc) - 0.27 * 0.27, d2 = bb * bb - c2;
      if (d2 >= 0) { const t = -bb - Math.sqrt(d2); if (t > 0 && (!best || t < best.t)) best = { t, dir: M.norm([0.75, 0.6, 0]) }; }
    }
    return best;
  }
  function moveBall(dx, dz) {
    const nx = M.clamp(H.x + dx, ROAM.x0 - 0.15, ROAM.x1 + 0.15), nz = M.clamp(H.z + dz, ROAM.z0 - 0.15, ROAM.z1 + 0.2);
    let ax = nx - DISH.pos[0], az = nz - DISH.pos[2]; const ad = Math.hypot(ax, az), ar = DISH.r + 0.44;
    let px = nx, pz = nz; if (ad < ar && ad > 1e-4) { px = DISH.pos[0] + ax / ad * ar; pz = DISH.pos[2] + az / ad * ar; }
    dx = px - H.x; dz = pz - H.z; const d = Math.hypot(dx, dz); if (d < 1e-5) return;
    H.ballQ = M.qNorm(M.qMul(M.qAxis([dz / d, 0, -dx / d], d / BALL_Y), H.ballQ));
    H.x += dx; H.z += dz;
  }
  function spinToy(dx, dz) {
    const d = Math.hypot(dx, dz); if (d < 1e-5) return;
    toy.q = M.qNorm(M.qMul(M.qAxis([dz / d, 0, -dx / d], d / W.BALL_R), toy.q));
  }

  // ---------- locomotion ----------
  function steer(dt, tx, tz, vmax, arrive) {
    const dx = tx - H.x, dz = tz - H.z, d = Math.hypot(dx, dz);
    const want = Math.atan2(-dz, dx), da = M.angDiff(H.yaw, want);
    let vT = 0, wT = 0;
    if (d > 0.02) wT = M.clamp(da * 5.0, -2.9, 2.9);
    if (d > arrive + 0.02) {
      const align = Math.max(0, Math.cos(da));
      vT = vmax * (Math.abs(da) > 1.0 ? 0.10 : align * align) * M.clamp((d - arrive) * 5 + 0.3, 0, 1);
    } else if (d < arrive - 0.14) { vT = -0.22; }
    else if (Math.abs(da) < 0.10) wT = 0;
    H.v = M.damp(H.v, vT, 7, dt); H.w = M.damp(H.w, wT, 10, dt);
    return d <= arrive + 0.05 && Math.abs(da) < 0.22;
  }
  function halt(dt) { H.v = M.damp(H.v, 0, 9, dt); H.w = M.damp(H.w, 0, 10, dt); }
  function integrate(dt) {
    if (H.curl > 0.25) { H.v = 0; H.w = 0; return; }
    H.yaw += H.w * dt;
    H.x += Math.cos(H.yaw) * H.v * dt; H.z += -Math.sin(H.yaw) * H.v * dt;
    H.x = M.clamp(H.x, ROAM.x0 - 0.1, ROAM.x1 + 0.1); H.z = M.clamp(H.z, ROAM.z0 - 0.1, ROAM.z1 + 0.1);
    const dx = H.x - DISH.pos[0], dz = H.z - DISH.pos[2], d = Math.hypot(dx, dz), rr = DISH.r + 0.47;
    if (d < rr && d > 1e-3) { H.x = DISH.pos[0] + dx / d * rr; H.z = DISH.pos[2] + dz / d * rr; }
  }
  function gait(dt) {
    if (H.curl > 0.3) { H.gaitIdle = true; return; }
    const ideal = idealFeet(), f = fwd();
    const moving = Math.abs(H.v) + Math.abs(H.w) * 0.20;
    let hp = H.gait * 2, s = hp - Math.floor(hp);
    let adv = moving / STRIDE * 2 * dt;
    if (moving < 0.04) {
      if (H.gaitIdle) {
        let dev = 0; for (let i = 0; i < 4; i++) dev = Math.max(dev, Math.hypot(H.feet[i][0] - ideal[i][0], H.feet[i][2] - ideal[i][2]));
        if (dev > 0.07) { H.gaitIdle = false; startSwing(Math.floor(hp + 1e-6) % 2); adv = 5 * dt; } else adv = 0;
      } else adv = 5.5 * dt;
    } else if (H.gaitIdle) { H.gaitIdle = false; startSwing(Math.floor(hp + 1e-6) % 2); }
    if (adv > 0) {
      const before = Math.floor(hp + 1e-6); hp += adv; const after = Math.floor(hp + 1e-6);
      if (after > before) {
        landPair(before % 2, ideal);
        if (moving < 0.04) { hp = after; H.gaitIdle = true; }
        else startSwing(after % 2);
      }
      H.gait = hp / 2; s = hp - Math.floor(hp + 1e-6);
      if (!H.gaitIdle) {
        const pair = Math.floor(hp + 1e-6) % 2, lead = moving > 0.04 ? (H.v / Math.max(moving, 0.05)) * STRIDE * 0.25 : 0;
        const e = s * s * (3 - 2 * s);
        for (const i of (pair === 0 ? [0, 3] : [1, 2])) {
          const from = H.feetFrom[i] || H.feet[i], to = [ideal[i][0] + f[0] * lead, 0, ideal[i][2] + f[1] * lead];
          H.feet[i] = [M.lerp(from[0], to[0], e), Math.sin(PI * s) * 0.034, M.lerp(from[2], to[2], e), 0, Math.sin(PI * s) * -0.5 + (s < 0.5 ? 0.3 : -0.1) * Math.sin(PI * s)];
        }
      }
    }
  }
  function startSwing(pair) { for (const i of (pair === 0 ? [0, 3] : [1, 2])) H.feetFrom[i] = H.feet[i].slice(); }
  function landPair(pair, ideal) {
    for (const i of (pair === 0 ? [0, 3] : [1, 2])) { H.feet[i][1] = 0; H.feet[i][4] = 0; }
    SND('step', Math.min(1, 0.35 + Math.abs(H.v)));
  }

  // ---------- behaviour ----------
  function nearestTreat() {
    let best = null, bd = 1e9;
    for (const t of treats) { if (t.held || t.gone || !t.rest) continue; const d = Math.hypot(t.pos[0] - H.x, t.pos[2] - H.z); if (d < bd) { bd = d; best = t; } }
    return best;
  }
  function heldTreat() { for (const k in pointers) if (pointers[k].role === 'treat') return pointers[k].treat; return null; }
  function floorPointer() { for (const k in pointers) { const p = pointers[k]; if (p.role === 'floor' && p.floor && time - p.t0 > 0.25) return p.floor; } return null; }

  function behave(dt) {
    H.mt += dt; H.st += dt;
    H.look = null; H.sniffTo = 0.22; H.pitchTo = 0; H.squintTo = 0; H.splatTo = 0; H.jawTo = 0; H.chewing = false;
    H.bendTo = 0; H.neckTo = 0; H.hrollTo = 0; H.leanTo = 0; H.hov = null; H.tng.to = 0;
    const m = H.mode;
    // a strange new smell comes before everything except the mouthful she is already chewing
    if (scentCalls() && (m === 'wander' || m === 'follow' || m === 'dish' || m === 'toy' || (m === 'seek' && H.sub < 2))) {
      if (H.food) { H.food.eating = false; H.food = null; }
      setMode('anoint'); H.an = { licks: 0, bub: 0, plan: null, i: 0, t: 0, snd: false, faced: false, tt: 0 }; return;
    }
    if (m === 'anoint') { anoint(dt); }
    else if (m === 'wander') {
      const ht = heldTreat(), fp = floorPointer(), nt = nearestTreat();
      if (nt) { H.food = nt; setMode('seek'); return; }
      if (ht || fp) { setMode('follow'); return; }
      if (stats.toySniffed && time - stats.toySniffAt > 50) stats.toySniffed = false;
      if (toy.on && !stats.toySniffed && toy.rest && !toy.grab && stats.show >= 3) { setMode('toy'); return; }
      if (time - lastInput > 6 && time - stats.selfFed > 34 && time - (stats.lastFed || -99) > 16 && stats.toyEvent && time - stats.anointEnd > 8 && scent.st !== 'fall') { stats.selfFed = time; setMode('dish'); return; }
      // a flower she already knows: a passing sniff when it has just been touched
      if (scent.on && !scent.fresh && scent.st === 'rest' && time - stats.scentTouchAt < 0.6 && H.sub !== 1) { H.target = clampXZ(standBy(scent.pos, STANDOFF)); H.sub = 1; H.pause = 'sniffFloor'; H.mt = 0; }
      if (H.sub === 0) {
        H.target = [M.rand(ROAM.x0 + 0.2, ROAM.x1 - 0.2), M.rand(ROAM.z0 + 0.2, ROAM.z1 - 0.15)];
        H.pause = ['sniffFloor', 'sniffAir', 'look', 'sniffFloor', 'yawn'][Math.floor(Math.random() * 4.6)];
        H.sub = 1;
      }
      if (H.sub === 1) {
        const arrived = steer(dt, H.target[0], H.target[1], 0.42, 0.08) || H.mt > 9;
        H.sniffTo = 0.45; H.look = [H.x + fwd()[0] * 0.9, 0.0, H.z + fwd()[1] * 0.9]; H.lookK = 0.5;
        if (Math.hypot(H.target[0] - H.x, H.target[1] - H.z) < 0.12 || arrived) { H.sub = 2; H.st = 0; H.pauseT = M.rand(1.4, 2.6); }
      } else if (H.sub === 2) {
        halt(dt); pauseAnim(H.pause, H.st, H.pauseT);
        if (H.st > H.pauseT) { H.sub = 0; H.mt = 0; }
      }
    } else if (m === 'seek') {
      const t = H.food;
      if (!t || t.gone) { H.food = null; setMode('wander'); return; }
      if (t.held) { H.food = null; setMode('follow'); return; }
      H.look = t.pos; H.lookK = 1;
      if (H.sub === 0) {           // caught the scent
        halt(dt); H.sniffTo = 1; H.pitchTo = 0.10; H.look = [t.pos[0], 0.5, t.pos[2]];
        if (H.st > 0.75) { H.sub = 1; H.st = 0; }
      } else if (H.sub === 1) {    // track it down, nose to the floor
        H.sniffTo = 0.8; H.pitchTo = -0.05;
        const wob = Math.sin(time * 5.5) * 0.10 * M.clamp(Math.hypot(t.pos[0] - H.x, t.pos[2] - H.z) - 0.9, 0, 1);
        const f = fwd();
        if (steer(dt, t.pos[0] - f[1] * wob, t.pos[2] + f[0] * wob, 0.66, STANDOFF)) { H.sub = 2; H.st = 0; }
        if (H.st > 5.5) { H.sub = 2; H.st = 0; }
      } else if (H.sub === 2) {    // found it
        halt(dt); H.sniffTo = 1; H.pitchTo = -0.05;
        if (t.type === 1 && H.st < 0.05 && !t.nosed) { t.nosed = true; const f = fwd(); t.vel = [f[0] * 0.5, 0.0, f[1] * 0.5]; t.rest = false; H.sub = 1; }
        if (H.st > 0.55) { H.sub = 3; H.st = 0; t.eating = true; H.biteT = 0.25; }
      } else { eat(dt, t, false); }
    } else if (m === 'follow') {
      const ht = heldTreat(), fp = floorPointer(), nt = nearestTreat();
      if (!ht && !fp) { if (nt) { H.food = nt; setMode('seek'); H.sub = 1; } else { setMode('wander'); H.sub = 2; H.pause = 'sniffAir'; H.pauseT = 1.2; } return; }
      const p = ht ? ht.pos : fp;
      H.look = [p[0], ht ? p[1] : 0.10, p[2]]; H.lookK = 1; H.sniffTo = 0.9;
      // stops with the nose just short of a treat in the fingers, sniffs it, then takes it
      const arrived = steer(dt, p[0], p[2], 0.72, ht ? STANDOFF + 0.13 : STANDOFF - 0.02);
      if (ht && arrived && Math.abs(H.v) < 0.25) {
        H.handT = (H.handT || 0) + dt; H.sniffTo = 1;
        if (H.handT > 0.5) { takeFromHand(ht); return; }
      } else H.handT = 0;
      if (!ht && arrived) H.pitchTo = 0.06;
    } else if (m === 'dish') {
      if (heldTreat() || nearestTreat() || floorPointer()) { setMode('wander'); return; }
      const dx = H.x - DISH.pos[0], dz = H.z - DISH.pos[2], d = Math.hypot(dx, dz) || 1;
      H.look = [DISH.pos[0], 0.06, DISH.pos[2]]; H.lookK = 1;
      if (H.sub === 0) {
        H.sniffTo = 0.7;
        if (steer(dt, DISH.pos[0], DISH.pos[2], 0.5, DISH.r + 0.50) || H.st > 8) { H.sub = 1; H.st = 0; }
      } else {
        halt(dt); H.chewing = true; H.sniffTo = 0.3; H.pitchTo = -0.06;
        H.look = [DISH.pos[0] + dx / d * 0.20, 0.07, DISH.pos[2] + dz / d * 0.20];
        if (H.st > 4.6) { setMode('happy'); }
      }
    } else if (m === 'startle') {
      halt(dt); H.curlTo = 1; H.erectTo = 1; H.hoodTo = 1;
      if (H.mt > 0.14) { setMode('ball'); H.ballT = stats.curled <= 1 ? 3.3 : Math.max(1.5, 2.7 - H.trust * 0.25); }
    } else if (m === 'ball') {
      H.curlTo = 1; H.erectTo = 1; H.hoodTo = 1;
      const nt = nearestTreat() || heldTreat();
      const near = nt && Math.hypot(nt.pos[0] - H.x, nt.pos[2] - H.z) < 1.4;
      H.ballT -= dt * (near ? 1.8 : 1);
      // rolling inertia
      const sp = Math.hypot(H.ballV[0], H.ballV[1]);
      let grabbed = false; for (const k in pointers) if (pointers[k].role === 'hog') grabbed = true;
      if (!grabbed && sp > 0.01) { moveBall(H.ballV[0] * dt, H.ballV[1] * dt); const k = Math.max(0, 1 - 2.6 * dt); H.ballV = [H.ballV[0] * k, H.ballV[1] * k]; }
      if (H.ballT <= 0 && sp < 0.12 && !grabbed) { setMode('peek'); H.qFrom = H.ballQ.slice(); const up = M.qRot(H.ballQ, [0, 1, 0]); H.qTo = M.qNorm(M.qMul(M.qFromTo(M.norm(up), [0, 1, 0]), H.ballQ)); }
    } else if (m === 'peek') {
      H.erectTo = 1; H.hoodTo = 1;
      if (H.sub === 0) {           // roll back onto its feet side
        H.curlTo = 1;
        const k = M.smooth(0, 0.5, H.st); H.ballQ = M.qSlerp(H.qFrom, H.qTo, k);
        if (H.st >= 0.5) {
          const f = M.qRot(H.qTo, [Math.cos(H.yaw), 0, -Math.sin(H.yaw)]);
          H.yaw = Math.atan2(-f[2], f[0]); H.ballQ = M.qIdent(); H.sub = 1; H.st = 0;
          const a = -PI / 2 + 0.62, b = -PI / 2 - 0.62;
          H.yawTo = Math.abs(M.angDiff(H.yaw, a)) < Math.abs(M.angDiff(H.yaw, b)) ? a : b;
        }
      } else if (H.sub === 1) {    // shuffle round inside the ball
        H.curlTo = 1; const da = M.angDiff(H.yaw, H.yawTo);
        H.yaw += M.clamp(da * 6, -3.0, 3.0) * dt;
        if (Math.abs(da) < 0.12 || H.st > 1.0) { H.sub = 2; H.st = 0; SND('sniff'); }
      } else if (H.sub === 2) {    // nose first
        H.curlTo = 0.62; H.pitchTo = 0.42; H.sniffTo = 1;
        const nt = nearestTreat() || heldTreat();
        const hold = (stats.curled <= 1 ? 1.7 : 1.1) * (nt ? 0.7 : 1);
        if (H.st > hold) { H.sub = 3; H.st = 0; }
      } else {                     // then two eyes under the spiky fringe
        H.curlTo = 0.40; H.pitchTo = 0.30; H.sniffTo = 0.9; H.hoodTo = 0.85;
        if (toy.on) { H.look = toy.pos; H.lookK = 0.6; }
        if (H.st > (stats.curled <= 1 ? 1.3 : 0.8)) { setMode('uncurl'); }
      }
    } else if (m === 'uncurl') {
      H.curlTo = 0; H.erectTo = H.mt < 1.4 ? 0.55 : 0.08; H.hoodTo = H.mt < 0.9 ? 0.7 : 0; H.sniffTo = 0.8;
      if (H.curl < 0.3 && !H.unfolded) { H.feet = idealFeet(); H.unfolded = true; H.gaitIdle = true; }
      if (H.curl < 0.06) {
        H.unfolded = false; H.trust = Math.min(4, H.trust + 0.5);
        if (stats.show === 1) stats.show = 2;
        if (stats.show === 2) stats.show = 3;
        setMode('wander'); H.sub = 2; H.pause = 'sniffAir'; H.pauseT = 1.0;
      }
    } else if (m === 'toy') {
      if (!toy.on || toy.grab) { setMode('wander'); return; }
      if (nearestTreat() || heldTreat()) { setMode('wander'); return; }
      H.look = toy.pos; H.lookK = 1; H.sniffTo = 0.9;
      if (H.sub === 0) { if (steer(dt, toy.pos[0], toy.pos[2], 0.5, STANDOFF + 0.05) || H.st > 7) { H.sub = 1; H.st = 0; } }
      else if (H.sub === 1) { halt(dt); H.sniffTo = 1; if (H.st > 1.1) { H.sub = 2; H.st = 0; const f = fwd(); toy.vel = [f[0] * 0.75, 0, f[1] * 0.75]; toy.rest = false; SND('bounce', 0.25); } }
      else { halt(dt); H.pitchTo = 0.08; if (H.st > 1.6) { stats.toySniffed = true; stats.toySniffAt = time; setMode('wander'); } }
    } else if (m === 'watch') {      // something is coming... freeze, ears up, nose working
      H.look = [toy.pos[0], Math.min(toy.pos[1], 0.6), toy.pos[2]]; H.lookK = 1; H.sniffTo = 0.7; H.pitchTo = 0.06;
      const da = M.angDiff(H.yaw, Math.atan2(-(toy.pos[2] - H.z), toy.pos[0] - H.x));
      H.v = M.damp(H.v, 0, 9, dt); H.w = M.damp(H.w, Math.abs(da) > 0.5 ? M.clamp(da * 3.5, -2.4, 2.4) : 0, 8, dt);
      const td = Math.hypot(toy.pos[0] - H.x, toy.pos[2] - H.z);
      if (!toy.on) { setMode('wander'); return; }
      if (td < 1.25 || toy.rest || H.mt > 4.5) { startle(); return; }
    } else if (m === 'petted') {
      halt(dt); H.splatTo = 1; H.squintTo = 0.9; H.erectTo = 0.0; H.sniffTo = 0.12;
      H.look = [H.x + fwd()[0], 0.12, H.z + fwd()[1]]; H.lookK = 0.6;
      const active = time - H.petT < 0.35;
      SND('purr', active ? 1 : 0);
      if (time - H.petT > 1.5) { SND('purr', 0); H.trust = Math.min(4, H.trust + 0.5); H.erectTo = 0.08; setMode(Math.random() < 0.5 ? 'happy' : 'wander'); if (H.mode === 'wander') { H.sub = 2; H.pause = 'yawn'; H.pauseT = 1.7; } }
    } else if (m === 'happy') {
      halt(dt); H.squintTo = 1; H.pitchTo = 0.14; H.sniffTo = 0.5;
      H.look = [H.x + fwd()[0] * 0.5 + 0.0, 0.75, H.z + fwd()[1] * 0.5 + 0.6]; H.lookK = 1;
      H.wiggle = Math.sin(H.mt * 16) * M.smooth(1.5, 0.2, H.mt);
      if (H.mt < 0.05 && H.st < 0.05) SND('chirp');
      if (H.mt > 1.5) { H.wiggle = 0; setMode('wander'); }
    }
    if (m !== 'ball' && m !== 'peek' && m !== 'startle' && m !== 'uncurl') { H.curlTo = 0; if (m !== 'petted') H.erectTo = m === 'watch' ? 0.3 : 0.08; H.hoodTo = m === 'watch' ? 0.35 : 0; }
  }
  // ---------- the flower: a strange new smell that drifts in on the breeze ----------
  function scentCalls() { return scent.on && scent.fresh && scent.st !== 'leave' && H.curl < 0.1; }
  function scentWake() {       // handled again after a while: the smell is strong and new once more
    if (!scent.fresh && H.mode !== 'anoint' && time - stats.anointEnd > 12) scent.fresh = true;
  }
  function standBy(p, r) { const dx = H.x - p[0], dz = H.z - p[2], d = Math.hypot(dx, dz) || 1; return [p[0] + dx / d * r, p[2] + dz / d * r]; }
  const scentH = () => [Math.sin(scent.az), 0, Math.cos(scent.az)];
  function scentRestQ() {      // lying on its side: stem on the floor, the bloom tipped up towards us
    const h = scentH();
    return M.qMul(M.qAxis([h[2], 0, -h[0]], 0.995), M.qAxis([0, 1, 0], scent.spin || 0));
  }
  const SCENT_HELD_Q = M.qAxis([1, 0, 0], 0.42);
  function launchScent() {
    stats.scentEvent = true;
    // it comes down a little towards us from her, so she ends up three-quarter on while she works
    const side = H.x > 0.2 ? -1 : 1;
    let tx = M.clamp(H.x + side * 1.10, -0.95, 1.05), tz = M.clamp(H.z + 0.80, -0.70, 0.74);
    const dx = tx - DISH.pos[0], dz = tz - DISH.pos[2], dd = Math.hypot(dx, dz);
    if (dd < 0.95) { tx = DISH.pos[0] + 0.95; tz = Math.min(tz, 0.55); }
    scent.on = true; scent.st = 'fall'; scent.t = 0; scent.kind = stats.scentN++ % 3; scent.fresh = true; scent.scale = 1; scent.wob = 0;
    scent.az = M.rand(-0.45, 0.45) - side * 0.25; scent.spin = scent.az + (Math.random() < 0.5 ? 0 : PI) + M.rand(-0.3, 0.3);   // leaf lies flat
    const h = scentH();
    scent.to = [tx - h[0] * SCENT_LEVER, SCENT_STAND_Y, tz - h[2] * SCENT_LEVER];
    scent.from = [scent.to[0] - 1.9, 3.0, scent.to[2] - 1.5];
    scent.pos = scent.from.slice(); scent.q = M.qIdent();
    SND('breeze');
  }
  Sim.launchScent = launchScent;
  function scentPhysics(dt) {
    if (!scent.on) return;
    const sc = scent; sc.t += dt; sc.wob = Math.max(0, sc.wob - dt * 2.4);
    if (sc.st === 'fall') {            // a slow, swaying, spinning drift down
      const T = 3.3, u = Math.min(1, sc.t / T), e = 1 - Math.pow(1 - u, 1.7), k = 1 - u;
      sc.pos = [M.lerp(sc.from[0], sc.to[0], u * u * (3 - 2 * u)) + Math.sin(u * 10.5) * 0.24 * k, M.lerp(sc.from[1], sc.to[1], e), M.lerp(sc.from[2], sc.to[2], u) + Math.cos(u * 8.0) * 0.12 * k];
      const tilt = M.qAxis([Math.cos(u * 10.5), 0, Math.sin(u * 7.0)], 0.30 * k + 0.05);
      sc.q = M.qMul(tilt, M.qAxis([0, 1, 0], sc.spin + (1 - e) * 9.0));
      if (u >= 1) startTopple();
    } else if (sc.st === 'held') {
      sc.q = M.qSlerp(sc.q, SCENT_HELD_Q, 1 - Math.exp(-10 * dt));
    } else if (sc.st === 'drop') {
      sc.vel[1] -= G * 0.55 * dt; sc.pos[1] += sc.vel[1] * dt;
      sc.q = M.qSlerp(sc.q, SCENT_HELD_Q, 1 - Math.exp(-6 * dt));
      if (sc.pos[1] <= SCENT_STAND_Y && sc.vel[1] <= 0) { sc.pos[1] = SCENT_STAND_Y; startTopple(); }
    } else if (sc.st === 'topple') {   // the stem touches, and it tips over onto its side
      const u = Math.min(1, sc.t / 0.42), e = u * u * (3 - 2 * u);
      sc.pos = M.mix3(sc.p0, sc.p1, e); sc.pos[1] += Math.sin(Math.PI * u) * 0.012;
      sc.q = M.qSlerp(sc.q0, sc.q1, e);
      if (u >= 1) { sc.st = 'rest'; sc.wob = 0.6; SND('pof', 0.5); }
    } else if (sc.st === 'leave') {    // the breeze takes it away again
      sc.vel[0] += 2.6 * dt; sc.vel[1] += 1.1 * dt;
      sc.pos = [sc.pos[0] + sc.vel[0] * dt, sc.pos[1] + sc.vel[1] * dt, sc.pos[2] - 0.25 * dt];
      sc.q = M.qNorm(M.qMul(M.qAxis([0.3, 0.2, 0.93], -5.0 * dt), sc.q));
      if (sc.pos[0] > 3.4 || sc.t > 4) { sc.on = false; sc.st = 'none'; stats.scentNext = time + 1.2; }
    }
    if (sc.st === 'rest' && !(H.mode === 'anoint' && H.sub >= AN.SNIFF && H.sub <= AN.LICK)) {
      // she never ends up sitting on it: a foot or a rolling ball just nudges it along the floor
      const f = fwd(), dx = sc.pos[0] - H.x, dz = sc.pos[2] - H.z, c = H.curl;
      const rx = M.lerp(Hog.DIM[0], Hog.DIM[3], c) + 0.10, rz = M.lerp(Hog.DIM[2], Hog.DIM[3], c) + 0.10;
      const lx = (dx * f[0] + dz * f[1]) / rx, lz = (-dx * f[1] + dz * f[0]) / rz, l = Math.hypot(lx, lz);
      if (l < 1) {
        const ux = l > 0.02 ? lx / l : 0, uz = l > 0.02 ? lz / l : 1, k = Math.min(1, 9 * dt) * (1 - l);
        const px = ux * rx * k, pz = uz * rz * k;
        sc.pos[0] = M.clamp(sc.pos[0] + px * f[0] - pz * f[1], ROAM.x0 - 0.25, ROAM.x1 + 0.35);
        sc.pos[2] = M.clamp(sc.pos[2] + px * f[1] + pz * f[0], ROAM.z0 - 0.4, ROAM.z1 + 0.5);
        sc.wob = Math.max(sc.wob, 0.25);
      }
    }
    // scent you can see: soft specks rising from a flower that still smells new
    if (sc.fresh && (sc.st === 'rest' || sc.st === 'held' || sc.st === 'topple')) sc.puff += dt * 9;
    while (sc.puff >= 1) {
      sc.puff -= 1; if (wisps.length > 70) break;
      const a = M.rand(0, 6.28), r = M.rand(0, 0.07);
      wisps.push({ p: [sc.pos[0] + Math.cos(a) * r, sc.pos[1] + 0.02, sc.pos[2] + Math.sin(a) * r], v: [M.rand(-0.05, 0.05), M.rand(0.10, 0.22), M.rand(-0.05, 0.05)], life: 0, max: M.rand(1.4, 2.3), s: M.rand(0.040, 0.075), ph: M.rand(0, 6.28), c: SCENT_COL[sc.kind] });
    }
    const drawn = H.mode === 'anoint' && H.sub === AN.SNIFF && H.curl < 0.3;
    const nose = drawn ? Hog.noseWorld(Sim.pose()) : null;
    for (let i = wisps.length - 1; i >= 0; i--) {
      const w = wisps[i]; w.life += dt;
      w.v[0] += Math.sin(time * 2.3 + w.ph) * 0.25 * dt; w.v[2] += Math.cos(time * 1.9 + w.ph * 1.7) * 0.25 * dt;
      if (nose) {                       // ...and drawn in by a busy nose
        const d = M.sub(nose, w.p), l = M.len(d);
        if (l < 0.6) { const k = 2.6 * dt / Math.max(l, 0.08); w.v = M.add(M.mul(w.v, 1 - 2.5 * dt), M.mul(d, k)); if (l < 0.04) w.life = Math.max(w.life, w.max - 0.12); }
      }
      w.p = M.add(w.p, M.mul(w.v, dt));
      if (w.life >= w.max) wisps.splice(i, 1);
    }
  }
  function startTopple() {
    const sc = scent, h = scentH();
    sc.st = 'topple'; sc.t = 0; sc.p0 = sc.pos.slice(); sc.q0 = sc.q.slice(); sc.q1 = scentRestQ();
    sc.p1 = [M.clamp(sc.pos[0] + h[0] * SCENT_LEVER, ROAM.x0 - 0.25, ROAM.x1 + 0.35), SCENT_REST_Y, M.clamp(sc.pos[2] + h[2] * SCENT_LEVER, ROAM.z0 - 0.4, ROAM.z1 + 0.5)];
  }

  // ---------- self-anointing ----------
  // What a real hedgehog does, in its real order: a strange new smell -> sniff -> lick it -> chew up a white froth
  // in the mouth -> twist right round and spread the froth over its own spines with a long tongue.
  // (Played up for the game: how much froth there is, and how often it happens.)
  function dabPlan(s) {        // s: which flank first (+1 = her right). f / ph: where on the mantle the tongue wipes
    const side = (k) => [
      { s: k, f: 0.66, ph: 1.20, df: -0.12, dph: 0.62, roll: 0.34, bend: 1.70, rad: 0.60 },   // shoulder, back along the upper flank
      { s: k, f: 0.34, ph: 1.25, df: -0.06, dph: 1.00, roll: 0.44, bend: 1.90, rad: 0.62 },   // up over the back
      { s: k, f: 0.86, ph: 1.65, df: -0.20, dph: 0.62, roll: 0.36, bend: 2.00, rad: 0.60 },   // low on the flank, further back
    ];
    return side(s).concat(side(-s));
  }
  function anoint(dt) {
    const an = H.an, f = fwd(), sp = scent.pos, sd = Math.hypot(sp[0] - H.x, sp[2] - H.z);
    const reach = STANDOFF + 0.12;
    if (H.sub <= AN.LICK && !scentCalls()) { setMode('wander'); return; }
    if (H.sub === AN.NOTICE) {            // something new is in the air
      H.look = sp; H.lookK = 1; H.sniffTo = 1; H.pitchTo = 0.08;
      const da = M.angDiff(H.yaw, Math.atan2(-(sp[2] - H.z), sp[0] - H.x));
      H.v = M.damp(H.v, 0, 9, dt); H.w = M.damp(H.w, Math.abs(da) > 0.5 ? M.clamp(da * 3.2, -2.3, 2.3) : 0, 8, dt);
      if (scent.st !== 'fall' && H.st > 0.7) { H.sub = AN.GO; H.st = 0; }
    } else if (H.sub === AN.GO) {         // nose down, straight to it
      H.look = sp; H.lookK = 1; H.sniffTo = 0.9; H.pitchTo = -0.04;
      if (scent.st === 'drop' || scent.st === 'topple') { halt(dt); return; }
      const arrived = steer(dt, sp[0], sp[2], 0.64, reach + (scent.st === 'held' ? 0.06 : 0));
      if (arrived && Math.abs(H.v) < 0.22) { H.sub = AN.SNIFF; H.st = 0; }
      else if (H.st > 9 && scent.st === 'rest') { H.sub = AN.SNIFF; H.st = 0; }
    } else if (H.sub === AN.SNIFF) {      // sniff, sniff, sniff
      halt(dt); H.look = sp; H.lookK = 1; H.sniffTo = 1; H.pitchTo = -0.05;
      if (sd > reach + 0.30 || sd < reach - 0.30) { H.sub = AN.GO; H.st = 0; return; }
      if (H.st > 1.5) { H.sub = AN.LICK; H.st = 0; an.licks = 0; for (const w of wisps) w.max = Math.min(w.max, w.life + 0.3); }
    } else if (H.sub === AN.LICK) {       // a few long licks
      halt(dt); H.look = [sp[0], sp[1] + 0.05, sp[2]]; H.lookK = 1; H.sniffTo = 0.3; H.pitchTo = -0.05;
      if (sd > reach + 0.32 || sd < reach - 0.32) { H.sub = AN.GO; H.st = 0; return; }
      const T = 0.60, k = Math.floor(H.st / T), u = H.st / T - k;
      H.jawTo = 0.62;
      H.tng.to = k < 3 ? Math.sin(Math.PI * M.clamp(u * 1.12, 0, 1)) : 0;
      H.tng.tip = [sp[0] - f[0] * 0.02, sp[1] + 0.015, sp[2] - f[1] * 0.02]; H.tng.bow = [0, 0.012, 0]; H.tng.fwd = 0.5;
      if (k < 3 && u > 0.40 && an.licks === k) { an.licks++; SND('lick'); scent.wob = 1; }
      if (H.st > T * 3 + 0.12) { scent.fresh = false; H.sub = AN.FROTH; H.st = 0; Foam.settle(); }
    } else if (H.sub === AN.FROTH) {      // chewing it up: white froth swells round the mouth
      halt(dt); H.chewing = true; H.sniffTo = 0.12; H.pitchTo = 0.05; H.squintTo = 0.30;
      H.look = [H.x + f[0] * 0.9, 0.34, H.z + f[1] * 0.9]; H.lookK = 0.9;
      Foam.mouth = Math.min(1, Foam.mouth + dt / 2.2);
      an.bub -= dt; if (an.bub <= 0) { an.bub = M.rand(0.07, 0.17); SND('bubble', 0.5 + 0.5 * Foam.mouth); }
      if (H.st > 2.7) {
        H.sub = AN.TWIST; H.st = 0; an.i = 0; an.t = 0; an.snd = false; an.faced = false; an.tt = 0;
        an.plan = dabPlan(Math.cos(H.yaw) >= 0 ? 1 : -1);      // the flank we can see goes first
      }
    } else if (H.sub === AN.TWIST) { twist(dt); }
    else {                                // done: straighten up, lick the lips
      halt(dt); H.sniffTo = 0.5; H.pitchTo = 0.06; H.jawTo = H.st < 0.7 ? 0.35 : 0;
      H.look = [H.x + f[0] * 0.9, 0.30, H.z + f[1] * 0.9]; H.lookK = 0.8;
      const nose = Hog.noseWorld(Sim.pose());
      H.tng.to = H.st > 0.15 && H.st < 0.6 ? 0.9 : 0; H.tng.tip = [nose[0], nose[1] + 0.03, nose[2]]; H.tng.bow = [0, -0.03, 0]; H.tng.fwd = 0.5;
      if (H.st > 1.1) { stats.anoints++; stats.anointEnd = time; H.trust = Math.min(4, H.trust + 0.5); setMode('happy'); }
    }
  }
  function twist(dt) {
    const an = H.an, d = an.plan[an.i], f = fwd();
    if (!d) { halt(dt); H.sub = AN.DONE; H.st = 0; return; }
    const s = d.s, newSide = an.i === 0 || an.plan[an.i - 1].s !== s;
    H.jawTo = 0.62; H.squintTo = 0.25; H.sniffTo = 0.1;
    if (newSide && !an.faced) {           // shuffle round so the flank she is about to do is the one we can see
      const da = M.angDiff(H.yaw, -PI / 2 + s * 0.93);
      an.tt = (an.tt || 0) + dt;
      H.v = M.damp(H.v, 0, 9, dt); H.w = M.damp(H.w, M.clamp(da * 4.5, -2.6, 2.6), 9, dt);
      H.look = [H.x + f[0] * 0.9, 0.26, H.z + f[1] * 0.9]; H.lookK = 0.8;
      if (Math.abs(da) < 0.07 || an.tt > 3) { an.faced = true; an.t = 0; }
      return;
    }
    halt(dt);
    an.t += dt;
    const Tin = newSide ? 0.55 : 0, Tr = 0.38, Ts = 0.62, Tb = 0.18;
    H.bendTo = s * d.bend; H.leanTo = s * 0.10; H.hrollTo = -s * d.roll; H.neckTo = 0.05; H.pitchTo = -0.02;
    const pose = Sim.pose(), mats = Hog.matrices(pose);
    const t = an.t - Tin, u = M.clamp((t - Tr) / Ts, 0, 1), e = u * u * (3 - 2 * u);
    const fc = d.f + d.df * e, pc = s * (d.ph + d.dph * e);
    const tgt = Hog.mantleWorld(pose, mats, fc, pc, Hog.tipHeight(pose) * 0.80);
    // the head goes as far round as the neck allows, aiming at where the tongue lands
    const l = M.tp(M.invert(mats.neck), tgt.p);
    H.hov = [M.clamp(Math.atan2(-l[2], l[0]), -1.27, 1.27), M.clamp(Math.atan2(l[1], Math.hypot(l[0], l[2])), -0.15, 0.60)];
    if (t < 0) return;
    H.tng.tip = tgt.p; H.tng.bow = [tgt.n[0] * 0.07, tgt.n[1] * 0.07 + 0.02, tgt.n[2] * 0.07]; H.tng.fwd = 0.22;
    if (t < Tr) { H.tng.to = 1; Foam.tip = Math.min(1, Foam.tip + dt * 6); }
    else if (t < Tr + Ts) {               // the tongue wipes along the spines and the froth goes on
      H.tng.to = 1;
      Foam.paint(Hog.canon(fc, pc), d.rad, dt * 5.2);
      Foam.tip = Math.max(0.2, Foam.tip - dt * 1.5);
      Foam.mouth = Math.max(0.05, Foam.mouth - dt * 0.92 / (an.plan.length * Ts));
      if (!an.snd) { an.snd = true; SND('smear'); }
    } else {
      H.tng.to = 0; Foam.tip = Math.max(0, Foam.tip - dt * 7);
      if (t > Tr + Ts + Tb) { an.i++; an.t = 0; an.snd = false; if (an.plan[an.i] && an.plan[an.i].s !== s) { an.faced = false; an.tt = 0; } }
    }
  }
  Sim.AN = AN;

  function pauseAnim(kind, t, T) {
    const env = M.smooth(0, 0.3, t) * M.smooth(T, T - 0.3, t), f = fwd();
    if (kind === 'sniffFloor') { H.sniffTo = 1; H.pitchTo = -0.07 * env; H.look = [H.x + f[0] * 0.78 + Math.sin(time * 2.1) * 0.12 * f[1], 0.0, H.z + f[1] * 0.78 - Math.sin(time * 2.1) * 0.12 * f[0]]; H.lookK = env; }
    else if (kind === 'sniffAir') { H.sniffTo = 1; H.pitchTo = 0.10 * env; H.look = [H.x + f[0] * 0.8, 0.75, H.z + f[1] * 0.8]; H.lookK = env; }
    else if (kind === 'look') { H.sniffTo = 0.4; H.look = [cam.at[0] * 0.5, 0.9, 3.2]; H.lookK = env; }
    else if (kind === 'yawn') { const y = M.smooth(0.2, 0.7, t) * M.smooth(T, T - 0.5, t); H.jawTo = y * 1.25; H.squintTo = y; H.pitchTo = 0.10 * y; H.look = [H.x + f[0] * 0.8, 0.5, H.z + f[1] * 0.8]; H.lookK = env; H.sniffTo = 0.05; }
  }
  function takeFromHand(t) {
    for (const k in pointers) if (pointers[k].treat === t) pointers[k].role = 'idle';
    t.held = false; t.eating = true; t.rest = true; H.food = t; H.handT = 0; stats.dragged = true;
    setMode('seek'); H.sub = 3; H.biteT = 0.3;
  }
  function eat(dt, t, fromHand) {
    halt(dt); H.chewing = true; H.sniffTo = 0.25; H.lookK = 1; H.pitchTo = fromHand ? 0 : -0.03;
    H.biteT -= dt;
    const mouth = Hog.mouthWorld(Sim.pose()), f = fwd();
    if (fromHand) H.look = t.pos;
    else {
      // picks it up and munches with the head a little raised, the way they do
      const lift = M.smooth(0.0, 0.5, H.st);
      H.look = [H.x + f[0] * 0.95, M.lerp(0.02, 0.13, lift), H.z + f[1] * 0.95];
      const hold = [mouth[0] + f[0] * 0.035, Math.max(mouth[1] - 0.012, 0.02), mouth[2] + f[1] * 0.035];
      t.pos = M.mix3(t.pos, hold, 1 - Math.exp(-14 * dt)); t.rest = true;
    }
    if (H.biteT <= 0) {
      H.biteT = 0.46; t.bites--; SND('crunch', t.type === 0 ? 1 : 0.6);
      t.scaleTo = Math.pow(Math.max(t.bites, 0) / t.max, 0.55);
      const col = t.type === 0 ? [0.95, 0.90, 0.68] : t.type === 1 ? [0.25, 0.20, 0.45] : [0.45, 0.28, 0.14];
      crumb(mouth, col, t.type === 0 ? 3 : 2);
      if (t.bites <= 0) {
        t.gone = true; t.eating = false; H.food = null; stats.fed++; stats.lastFed = time; H.trust = Math.min(4, H.trust + 1);
        setMode('happy');
      }
    }
  }

  // ---------- toy ball / treats / crumbs physics ----------
  const G = 34;
  function physics(dt) {
    // toy ball
    if (toy.on && !toy.grab) {
      const R = W.BALL_R;
      if (!toy.rest) {
        toy.vel[1] -= G * dt;
        const dx = toy.vel[0] * dt, dz = toy.vel[2] * dt;
        toy.pos[0] += dx; toy.pos[1] += toy.vel[1] * dt; toy.pos[2] += dz;
        if (toy.pos[1] <= R) {
          toy.pos[1] = R;
          if (toy.vel[1] < -0.9) { SND('bounce', Math.min(1, -toy.vel[1] / 5)); toy.vel[1] *= -0.66; toy.vel[0] *= 0.86; toy.vel[2] *= 0.86; toyThump(-toy.vel[1]); }
          else { toy.vel[1] = 0; const sp = Math.hypot(toy.vel[0], toy.vel[2]), k = Math.max(0, sp - 1.5 * dt) / (sp || 1); toy.vel[0] *= k; toy.vel[2] *= k; if (sp < 0.02) toy.rest = true; }
          spinToy(dx, dz);
        } else spinToy(dx * 0.6, dz * 0.6);
        // soft unseen furniture
        if (toy.pos[0] < -1.75 && toy.vel[0] < 0) toy.vel[0] *= -0.5; if (toy.pos[0] > 1.8 && toy.vel[0] > 0 && stats.toyLanded) toy.vel[0] *= -0.5;
        if (toy.pos[2] < -1.9 && toy.vel[2] < 0) toy.vel[2] *= -0.5; if (toy.pos[2] > 1.25 && toy.vel[2] > 0) toy.vel[2] *= -0.5;
        // dish
        let ddx = toy.pos[0] - DISH.pos[0], ddz = toy.pos[2] - DISH.pos[2], dd = Math.hypot(ddx, ddz), rr = DISH.r + R * 0.8;
        if (dd < rr && toy.pos[1] < 0.3) { ddx /= dd; ddz /= dd; toy.pos[0] = DISH.pos[0] + ddx * rr; toy.pos[2] = DISH.pos[2] + ddz * rr; const vn = toy.vel[0] * ddx + toy.vel[2] * ddz; if (vn < 0) { toy.vel[0] -= 1.6 * vn * ddx; toy.vel[2] -= 1.6 * vn * ddz; SND('clink', Math.min(1, -vn)); } }
      }
      // hedgehog
      let hx = toy.pos[0] - H.x, hz = toy.pos[2] - H.z, hd = Math.hypot(hx, hz), hr = (H.curl > 0.5 ? 0.46 : 0.52) + R * 0.7;
      if (hd < hr && toy.pos[1] < 0.6 && hd > 1e-3) {
        hx /= hd; hz /= hd; toy.pos[0] = H.x + hx * hr; toy.pos[2] = H.z + hz * hr;
        const vn = toy.vel[0] * hx + toy.vel[2] * hz;
        if (vn < 0) { toy.vel[0] -= 1.4 * vn * hx; toy.vel[2] -= 1.4 * vn * hz; if (-vn > 0.5 && H.curl < 0.3) startle(); }
        toy.rest = false;
      }
    } else if (toy.grab) {
      toy.vel = [0, 0, 0];
      const hx = toy.pos[0] - H.x, hz = toy.pos[2] - H.z, hd = Math.hypot(hx, hz);
      if (hd < 0.55 && H.curl < 0.3 && H.mode !== 'startle') startle();
    }
    // treats
    for (const t of treats) {
      if (t.grow !== undefined && t.scale < 1 && !t.scaleTo) t.scale = Math.min(1, t.scale + dt * 7);
      if (t.scaleTo !== undefined) t.scale = M.damp(t.scale, t.scaleTo, 14, dt);
      if (t.held || t.eating || t.rest) continue;
      const h = t.type === 0 ? 0.012 : t.type === 1 ? 0.047 : 0.024;
      t.vel[1] -= G * dt; t.pos[0] += t.vel[0] * dt; t.pos[1] += t.vel[1] * dt; t.pos[2] += t.vel[2] * dt;
      if (t.pos[1] <= h) {
        t.pos[1] = h;
        if (t.vel[1] < -1.2) { t.vel[1] *= -0.28; if (t.type === 1) { t.vel[0] *= 0.75; t.vel[2] *= 0.75; } SND('plop', 0.6); }
        else {
          t.vel[1] = 0; const sp = Math.hypot(t.vel[0], t.vel[2]), fr = t.type === 1 ? 1.0 : 3.0, k = Math.max(0, sp - fr * dt) / (sp || 1);
          if (t.type === 1 && sp > 0.01) { const d = sp * dt; t.q = M.qNorm(M.qMul(M.qAxis([t.vel[2] / sp, 0, -t.vel[0] / sp], d / 0.05), t.q)); }
          t.vel[0] *= k; t.vel[2] *= k; if (sp < 0.03) { t.rest = true; t.pos[0] = M.clamp(t.pos[0], ROAM.x0 - 0.3, ROAM.x1 + 0.4); t.pos[2] = M.clamp(t.pos[2], ROAM.z0 - 0.5, ROAM.z1 + 0.55); }
        }
      }
    }
    for (let i = treats.length - 1; i >= 0; i--) if (treats[i].gone) treats.splice(i, 1);
    if (treats.length > 7) { const old = treats.find((t) => !t.held && !t.eating); if (old) old.gone = true; }
    // crumbs
    for (let i = crumbs.length - 1; i >= 0; i--) {
      const c = crumbs[i]; c.life -= dt;
      if (!c.rest) { c.v[1] -= G * 0.5 * dt; c.p[0] += c.v[0] * dt; c.p[1] += c.v[1] * dt; c.p[2] += c.v[2] * dt; if (c.p[1] < 0.006) { c.p[1] = 0.006; c.rest = true; } }
      if (c.life < 1) c.s *= Math.exp(-3 * dt);
      if (c.life <= 0) crumbs.splice(i, 1);
    }
  }
  function toyThump(v) {
    stats.toyLanded = true;
    const d = Math.hypot(toy.pos[0] - H.x, toy.pos[2] - H.z);
    if (v > 1.0 && d < 1.9 && H.curl < 0.3 && H.mode !== 'startle') startle();
  }
  // free flight + bounce + roll of the toy alone: where does it come to rest?
  function toyRestZ(z0, y0, vz) {
    let z = z0, y = y0, vy = 0; const R = W.BALL_R, dt = 1 / 120;
    for (let i = 0; i < 1500; i++) {
      vy -= G * dt; z += vz * dt; y += vy * dt;
      if (y <= R) { y = R; if (vy < -0.9) { vy *= -0.66; vz *= 0.86; } else { vy = 0; vz = Math.max(0, vz - 1.5 * dt); if (vz < 0.02) break; } }
    }
    return z;
  }
  function launchToy() {
    stats.toyEvent = true; toy.on = true; toy.rest = false; toy.grab = false; stats.toyLanded = false;
    // it comes bouncing from the far end of the room, in full view, and rolls to a stop beside her
    const side = H.x > 0.2 ? -1 : 1;
    if (H.mode !== 'ball' && H.mode !== 'peek' && H.mode !== 'startle' && H.mode !== 'uncurl' && !H.chewing) setMode('watch');
    const tx = H.x + side * 0.84, tz = Math.min(H.z + 0.25, 0.8), z0 = tz - 3.5, y0 = 1.25;
    let lo = 1.0, hi = 9.0;
    for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (toyRestZ(z0, y0, mid) < tz) lo = mid; else hi = mid; }
    toy.pos = [tx - side * 0.12, y0, z0];
    toy.vel = [side * 0.12 * 0.3, 0, (lo + hi) / 2];
  }
  Sim.launchToy = launchToy;

  // ---------- frame update ----------
  Sim.update = function (dt) {
    time += dt;
    // the 60-second set piece: a toy ball bounces in (waits a moment if she is busy feeding)
    // (it now waits until the flower and the froth have had their moment: one big thing at a time)
    const hands = Object.keys(pointers).length > 0, anointing = H.mode === 'anoint';
    if (!stats.toyEvent) {
      const busy = H.mode === 'seek' && H.sub >= 2 || (H.mode === 'follow' && H.chewing) || H.curl > 0.2 || hands || anointing || scent.st === 'fall';
      const due = Math.max(stats.toyAt, stats.anointEnd + 9);
      if ((time > due && !busy && (stats.anoints > 0 || time > 48)) || (time > 56 && !anointing)) launchToy();
    }
    // the first flower drifts in a few seconds after the start; later ones when the last is long forgotten
    if (!stats.scentEvent) {
      const busy = H.mode === 'seek' && H.sub >= 2 || H.curl > 0.2 || hands || H.mode === 'petted';
      if ((time > stats.scentAt && !busy) || time > stats.scentAt + 10) launchScent();
    } else if (!scent.on) {
      if (time > (stats.scentNext || 0) && !hands && H.curl < 0.2) launchScent();
    } else if (scent.st === 'rest' && !scent.fresh && stats.anoints > 0 && time - stats.anointEnd > 100 && time - lastInput > 9 && time - stats.scentTouchAt > 30
      && H.mode === 'wander' && !Foam.any && stats.toyEvent && toy.rest) {
      scent.st = 'leave'; scent.t = 0; scent.vel = [0.3, 0.9, 0]; SND('breeze');
    }
    behave(dt);
    integrate(dt);
    gait(dt);
    physics(dt);
    scentPhysics(dt);

    // froth: stays a good while, then pops away; the moustache goes as soon as she has finished
    if (!anointing) {
      Foam.mouth = Math.max(0, Foam.mouth - dt * 0.9); Foam.tip = 0;
      if (Foam.any && time - stats.anointEnd > FOAM_HOLD) Foam.fade = Math.min(1, Foam.fade + dt / FOAM_FADE);
    }
    Foam.update(dt);
    if (Foam.pops.length) {
      const pose = Sim.pose(), mats = Hog.matrices(pose);
      for (const b of Foam.pops.splice(0, 6)) crumb(Hog.mantleWorld(pose, mats, b.f, b.ph, 0.08).p, [0.93, 0.95, 0.98], 1, 1.3);
      Foam.pops.length = 0;
      if (time - stats.popSnd > 0.09) { stats.popSnd = time; SND('pop'); }
    }
    H.bend = M.damp(H.bend, H.curl > 0.1 ? 0 : H.bendTo, 5.5, dt);
    H.neck = M.damp(H.neck, H.neckTo, 7, dt);
    H.hroll = M.damp(H.hroll, H.hrollTo, 6, dt);
    H.lean = M.damp(H.lean, H.leanTo, 5, dt);
    H.tng.ext = M.damp(H.tng.ext, H.curl > 0.1 ? 0 : H.tng.to, H.tng.to > H.tng.ext ? 15 : 20, dt);

    // smooth pose channels
    H.curl = M.damp(H.curl, H.curlTo, H.curlTo > H.curl ? 17 : 2.6, dt);
    H.erect = M.damp(H.erect, H.erectTo, H.erectTo > H.erect ? 22 : 1.6, dt);
    H.hood = M.damp(H.hood, H.hoodTo, 5, dt);
    H.splat = M.damp(H.splat, H.splatTo, 3.5, dt);
    H.pitch = M.damp(H.pitch, H.pitchTo, 5, dt);
    H.squint = M.damp(H.squint, H.squintTo, 7, dt);
    H.sniffAmp = M.damp(H.sniffAmp, H.sniffTo, 6, dt);
    H.sniffPh += dt * (5.0 + 4.5 * H.sniffAmp) * 2 * PI;
    if (H.sniffAmp > 0.7 && H.curl < 0.85) { H.sniffSnd -= dt; if (H.sniffSnd <= 0) { H.sniffSnd = M.rand(0.42, 0.7); SND('sniff'); } }
    // jaw: chewing or yawning
    if (H.chewing) { H.chewT += dt; const c = Math.sin(H.chewT * 2 * PI * 4.4); H.jaw = M.damp(H.jaw, 0.25 + 0.42 * Math.max(0, c), 30, dt); }
    else H.jaw = M.damp(H.jaw, H.jawTo, 8, dt);
    // hop (startle / poke) spring
    H.vy -= 26 * dt; H.dy += H.vy * dt; if (H.dy < 0) { H.dy = 0; H.vy = 0; }
    // blink & ears
    if (time > H.blinkAt) { H.blinkS = time; H.blinkAt = time + M.rand(2.2, 6); }
    H.blink = H.blinkS !== undefined ? Math.max(0, 1 - Math.abs((time - H.blinkS) / 0.075 - 1)) : 0;
    if (time > H.earAt) { H.earS = time; H.earK = Math.random() < 0.5 ? 0 : 1; H.earAt = time + M.rand(1.2, 4.5); }
    const et = H.earS !== undefined ? (time - H.earS) : 9;
    H.ear = [0, 0]; if (et < 0.3) H.ear[H.earK] = Math.sin(et / 0.3 * PI * 2) * Math.exp(-et * 6);
    for (const t of H.touches) t.s *= Math.exp(-(t.s > 0 ? 2.2 : 0.9) * dt);
    // head look
    const pose = Sim.pose();
    let hy = 0, hp = -0.12;
    if (H.look && H.curl < 0.5) {
      const mats = Hog.matrices(Object.assign({}, pose, { headYaw: 0, headPitch: 0, headRoll: 0 }));
      const inv = M.invert(mats.body), l = M.sub(M.tp(inv, H.look), [0.305, -0.045, 0]);
      hy = M.clamp(Math.atan2(-l[2], l[0]), -0.95, 0.95) * H.lookK;
      hp = M.lerp(-0.12, M.clamp(Math.atan2(l[1], Math.hypot(l[0], l[2])), -0.80, 0.70), H.lookK);
    }
    if (H.hov && H.curl < 0.5) { hy = H.hov[0]; hp = H.hov[1]; }      // the twist drives the head directly
    const sn = H.sniffAmp > 0.5 ? Math.sin(H.sniffPh * 0.5) * 0.035 * H.sniffAmp : 0;
    H.headYaw = M.damp(H.headYaw, hy, 7, dt); H.headPitch = M.damp(H.headPitch, hp + sn + (H.chewing ? Math.sin(H.chewT * 2 * PI * 4.4) * 0.03 : 0), 9, dt);

    // camera: gentle follow; pushes in for the ball show and a little for meals
    const dragging = Object.keys(pointers).length > 0;
    let z = 0, lift = 0, foc = null;
    if (anointing) {                    // close on the face for the licking and the froth, then the whole twisting body
      const ff = fwd();
      z = [0.30, 0.50, 0.84, 0.92, 0.92, 0.80, 0.62][H.sub];
      if (H.sub >= AN.SNIFF && H.sub <= AN.FROTH) foc = [H.x + ff[0] * 0.42, 0.23, H.z + ff[1] * 0.42];
      if (H.sub === AN.TWIST) lift = 0.12;
    }
    else if (H.mode === 'startle' || H.mode === 'ball' || H.mode === 'peek') z = stats.curled <= 1 ? 1 : 0.6;
    else if (H.mode === 'uncurl') z = stats.curled <= 1 ? 0.7 : 0.35;
    else if (H.chewing || H.mode === 'happy' || H.mode === 'petted') z = 0.42;
    if (dragging) z = Math.min(z, cam.zoom); else cam.zoomTo = z;
    if (!dragging) cam.zoom = M.damp(cam.zoom, cam.zoomTo, cam.zoomTo > cam.zoom ? 2.2 : 0.9, dt);
    const e = cam.zoom * cam.zoom * (3 - 2 * cam.zoom);
    const at = M.mix3([H.x * 0.14 - 0.05, 0.2, H.z * 0.18 - 0.02], foc || [H.x, 0.27, H.z], e);
    cam.lift = M.damp(cam.lift, lift, 2.0, dt);
    const kk = 1 - Math.exp(-(dragging ? 0.6 : 3.2) * dt);
    cam.at = M.mix3(cam.at, at, kk);
    Sim.time = time;
  };

  Sim.pose = function () {
    const c = H.curl, br = Math.sin(time * 2 * PI * (c > 0.5 ? 1.9 : 1.45));
    const hp = H.gait * 2, bob = H.gaitIdle ? 0 : Math.abs(Math.sin(PI * hp)) * 0.006;
    const tremble = c > 0.8 ? Math.sin(time * 37) * 0.0016 : 0;
    return {
      pos: [H.x, H.z], yaw: H.yaw + H.wiggle * 0.035,
      bodyY: M.lerp(STAND_Y - 0.028 * H.splat + bob, BALL_Y, M.smooth(0, 1, c)) + H.dy + tremble,
      pitch: H.pitch, roll: (H.gaitIdle ? 0 : Math.sin(PI * hp) * 0.022) + H.wiggle * 0.03 + H.lean, ballQ: H.ballQ,
      curl: c, erect: H.erect, hood: H.hood, splat: H.splat, breath: br * (c > 0.5 ? 0.012 : 0.009),
      headYaw: H.headYaw, headPitch: H.headPitch, headRoll: H.wiggle * 0.06 + H.hroll,
      bend: H.bend, neck: H.neck, time, tongue: H.tng.ext > 0.03 ? H.tng : null,
      sniff: Math.sin(H.sniffPh) * (0.25 + 0.75 * H.sniffAmp), jaw: H.jaw, blink: H.blink, squint: H.squint, ear: H.ear,
      feet: H.feet, touches: H.touches.map((t) => [t.d[0], t.d[1], t.d[2], t.s]),
    };
  };

  Sim.camera = function (aspect) {
    const z = cam.zoom, e = z * z * (3 - 2 * z);
    const dist = M.lerp(4.62, 2.95, e), pitch = M.lerp(0.353, 0.17, e) + cam.lift;
    const sway = [Math.sin(time * 0.37) * 0.012, Math.sin(time * 0.29 + 1) * 0.008];
    const eye = [cam.at[0] + sway[0], cam.at[1] + Math.sin(pitch) * dist + sway[1], cam.at[2] + Math.cos(pitch) * dist];
    // keep the same horizontal field on any screen shape
    const hf = Math.tan(0.25) * 1.4317;
    const fov = 2 * Math.atan(Math.max(Math.tan(0.25), hf / aspect));
    return { eye, at: cam.at.slice(), fov };
  };

  Sim.state = function (aspect) {
    const pose = Sim.pose(), c = Sim.camera(aspect);
    const occ = [];
    if (toy.on) occ.push([toy.pos[0], toy.pos[1], toy.pos[2], W.BALL_R]);
    occ.push([DISH.pos[0], 0.02, DISH.pos[2], DISH.r * 0.92]);
    if (scent.on && occ.length < 4 && scent.pos[1] < 0.6) occ.push([scent.pos[0], Math.max(0, scent.pos[1] - 0.10), scent.pos[2], 0.10]);
    for (const t of treats) if (occ.length < 4) occ.push([t.pos[0], t.pos[1], t.pos[2], 0.07 * (t.scale || 1)]);
    let flower = null;
    if (scent.on) {
      const wq = scent.wob > 0 ? M.qMul(scent.q, M.qAxis([1, 0, 0.3], Math.sin(time * 34) * 0.10 * scent.wob)) : scent.q;
      flower = { pos: scent.pos, q: wq, kind: scent.kind, scale: scent.scale };
    }
    return {
      time, cam: c, pose, dishItems: dishItems(), treats, ball: toy, crumbs, occluders: occ, flower, wisps,
      focus: M.len(M.sub(c.eye, [H.x, 0.25, H.z])),
    };
  };
  Sim.idle = () => time - lastInput;
  // nothing big going on (so a hint may be shown)
  Sim.calm = () => H.mode !== 'anoint' && scent.st !== 'fall' && scent.st !== 'topple' && !(scent.on && scent.fresh) && time - stats.anointEnd > 5;
  Sim.foam = Foam;
  Sim.reset();
})();
