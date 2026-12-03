// a08 — caring for the glider: offering food (drag), it reaches, takes, nibbles; stroking its coat.
// Nothing here can fail: food let go anywhere just drops back to the plate, or the glider trots over to it.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, clamp, sat, lerp, smooth, damp, dampV, rng } = A8;
  const W = A8.W;

  function Care(app) {
    this.app = app;
    this.drag = null;        // {it, tgt}
    this.pet = null;         // {x,y, moved}
    this.eat = null;         // {it, phase, t, n}
    this.onLimb = null;      // item resting on the limb, waiting to be fetched
    this.idle = 0;
    this.fed = 0;
    this.rand = rng(4);
    this.touchK = [0, 0, 0];
    this.after = 0;
    this.locked = false;     // set while the glider is in the middle of a leaf run (see eco.js)
  }
  Care.prototype.busy = function () { return !!(this.drag || this.eat || this.onLimb); };

  // finger → a point on a gentle ramp that rises from the plate up to the limb
  Care.prototype.dragPoint = function (x, y) {
    const r = A8.game.rayOf(x, y), o = r.o, d = r.d;
    const zA = W.dish.c[2], zB = 3.0, yA = W.rail.y + 1.6, yB = 4.2, m = (zB - zA) / (yB - yA);
    let t = (zA + m * (o[1] - yA) - o[2]) / (d[2] - m * d[1]);
    let p = V.mad(o, d, t);
    if (p[1] < yA) { t = (zA - o[2]) / d[2]; p = V.mad(o, d, t); }
    else if (p[1] > yB) { t = (zB - o[2]) / d[2]; p = V.mad(o, d, t); }
    p[1] = Math.max(p[1], W.rail.y + 0.7);
    p[0] = clamp(p[0], -24, 26);
    return p;
  };

  Care.prototype.down = function (x, y) {
    const { foods, glider } = this.app, game = A8.game;
    // food first (generous target: anywhere near the plate picks the closest piece)
    let best = null;
    for (const it of foods.items) {
      if (it.state !== 'dish' && it.state !== 'limb' && it.state !== 'home') continue;
      const s = game.screenOf(it.p), d = Math.hypot(s[0] - x, s[1] - y);
      if (d < 74 && (!best || d < best.d)) best = { it, d };
    }
    if (best && !(this.eat && this.eat.it === best.it)) {
      const it = best.it;
      if (this.onLimb === it) this.onLimb = null;
      it.state = 'drag';
      this.drag = { it, tgt: this.dragPoint(x, y), t: 0 };
      this.idle = 0;
      if (A8.audio) A8.audio.pick();
      return true;
    }
    const hit = game.hitGlider(x, y);
    if (hit) {
      this.pet = { x, y, moved: 0, t: 0, part: hit.name, p: hit.p };
      this.idle = 0;
      this.stroke(hit.p, [0, 0, 0], 1);
      glider.petK = 1;
      if (A8.audio) A8.audio.chirp(0.5);
      return true;
    }
    return false;
  };
  Care.prototype.stroke = function (p, dir, k) {
    const gpu = this.app.gpu;
    // rotate the three ruffle slots so strokes leave a short trail in the coat
    for (let i = 2; i > 0; i--) {
      gpu.touch.copyWithin(i * 4, (i - 1) * 4, i * 4); gpu.touchDir.copyWithin(i * 3, (i - 1) * 3, i * 3);
      this.touchK[i] = this.touchK[i - 1];
    }
    gpu.touch.set([p[0], p[1], p[2], k], 0); gpu.touchDir.set(dir, 0);
    this.touchK[0] = k;
  };
  Care.prototype.move = function (x, y) {
    const { glider } = this.app, game = A8.game;
    if (this.drag) { this.drag.tgt = this.dragPoint(x, y); return; }
    if (this.pet) {
      const dx = x - this.pet.x, dy = y - this.pet.y, dl = Math.hypot(dx, dy);
      this.pet.moved += dl;
      if (dl > 5) {
        const hit = game.hitGlider(x, y);
        if (hit) {
          const cam = game.cam;
          const dir = V.norm(V.add(V.mul(cam.R, dx), V.mul(cam.U, -dy)));
          // estimate the touched spot on the coat: along the ray at the depth of the hit part
          const r = game.rayOf(x, y), t = V.dot(V.sub(hit.p, r.o), r.d);
          const sp = V.mad(V.mad(r.o, r.d, t), r.d, -1.6);
          this.stroke(sp, V.mul(dir, 0.9), 1);
          this.pet.p = sp;
          if (A8.audio) A8.audio.purr(1);
        }
        this.pet.x = x; this.pet.y = y;
      }
    }
  };
  Care.prototype.up = function (x, y) {
    const { glider, foods } = this.app;
    if (this.drag) {
      const it = this.drag.it; this.drag = null;
      // near the limb → set it down there (the glider will fetch it); otherwise it drops back to the plate
      const b = glider.limbTop(it.p[0]);
      const nearLimb = Math.abs(it.p[2] - b.c[2]) < 7.5 && it.p[1] > b.c[1] - 1 && it.p[1] < b.c[1] + b.r + 12 && Math.abs(it.p[0]) < 21;
      if (nearLimb && !this.onLimb) {
        it.state = 'limb'; it.t = 0; it.limbX = clamp(it.p[0], -19, 19); it.from = it.p.slice();
        this.onLimb = it;
      } else {
        // let go in mid-air: it drops, drifting just far enough to land on the rail, then hops back to the plate
        const h = Math.max(0.5, it.p[1] - (W.rail.y + it.kd.rest)), tf = Math.sqrt(2 * h / 620);
        it.state = 'fall'; it.v = [0, 0, (Math.max(it.p[2], 11.5) - it.p[2]) / tf];
      }
      glider.reach.p = null;
    }
    if (this.pet) {
      if (this.pet.moved < 14 && this.pet.t < 0.4) {
        // a little tap: it startles sweetly, perks up and looks at you
        glider.squash.v += 3.2; glider.blink.t = glider.blink.dur; glider.fluffT = 0.7;
        setTimeout(() => (glider.fluffT = 0), 500);
        glider.lookPoint = W.camPos; glider.wander.next = 1.6;
        if (A8.audio) A8.audio.chirp(1);
      }
      this.pet = null;
    }
  };

  Care.prototype.grab = function (it) {
    const { glider } = this.app;
    this.drag = null; if (this.onLimb === it) this.onLimb = null;
    it.state = 'held'; it.from = it.p.slice(); it.fromQ = it.q;
    this.eat = { it, phase: 'take', t: 0, n: 0, shift: 0, bitten: false };
    glider.reach.p = null; glider.sitT = 1; glider.holdT = 1; glider.holdW = it.kd.holdW;
    glider.xT = glider.x;
    glider.headingT = -0.78;
    glider.earFoldT = 0.2;
    if (A8.audio) A8.audio.chirp(0.8);
  };

  // where a held piece sits: cradled between the paws, just under the mouth
  Care.prototype.heldPose = function (e) {
    const { glider, rig } = this.app, it = e.it, k = it.kd.k;
    const hfw = rig.headDir([1, 0, 0]), hup = rig.headDir([0, 1, 0]), hx = rig.headDir([0, 0, 1]);
    const low = (1 - glider.nibble) * 0.3;      // lowered a touch between bites, lifted to the teeth for each one
    if (k === 0) {
      // apple wedge held like corn on the cob: long axis across the paws, core edge at the teeth, skin outward
      const X = V.norm(V.add(V.mul(hfw, 0.62), V.mul(hup, -0.78)));
      const q = Q.fromAxes(X, hx, V.cross(X, hx));
      const p = V.add(rig.headPoint([4.5, -0.95 - low, 0]), V.add(V.mul(hx, e.shift), V.mul(X, -e.n * 0.2)));
      return { p, q };
    }
    const hq = rig.wq[rig.B.head];
    if (k === 1) {
      const q = Q.mul(hq, Q.mul(Q.axis([0, 0, 1], -0.5), Q.axis(V.norm([0.25, 1, 0.1]), e.n * 1.3 + 0.4)));
      return { p: rig.headPoint([4.78 - e.n * 0.1, -1.32 - low + e.n * 0.07, 0]), q };
    }
    return { p: rig.headPoint([4.55, -1.0 - low, 0]), q: Q.mul(hq, Q.axis([0, 0, 1], -0.6)) };
  };

  Care.prototype.tick = function (dt) {
    const { glider, foods, rig, fx, gpu } = this.app, game = A8.game;
    let active = false;
    // coat ruffles relax
    for (let i = 0; i < 3; i++) { this.touchK[i] = damp(this.touchK[i], 0, this.pet && i === 0 ? 0.5 : 2.2, dt); gpu.touch[i * 4 + 3] = this.touchK[i]; }
    // --- stroking
    if (this.pet) {
      active = true; this.pet.t += dt;
      glider.petK = damp(glider.petK, 1, 6, dt);
      glider.happyT = this.pet.t > 0.35 ? 1 : 0.3; glider.earFoldT = 0.75;
      glider.lookPoint = null; glider.wander.yaw = -0.5; glider.wander.pitch = 0.12; glider.wander.roll = 0.22; glider.wander.next = 0.8;
      if (!this.eat) glider.sniff = 0;
    } else {
      glider.petK = damp(glider.petK, 0, 3, dt);
      if (!this.eat) { glider.happyT = this.after > 0 ? 1 : 0; if (!this.eat && this.after <= 0) glider.earFoldT = 0; }
      if (A8.audio) A8.audio.purr(0);
    }
    this.after = Math.max(0, this.after - dt);
    const mouth = rig.headPoint(this.app.model.mouthLocal);

    // --- food following the finger
    if (this.drag) {
      active = true;
      const it = this.drag.it; this.drag.t += dt;
      const prev = it.p;
      it.p = dampV(it.p, this.drag.tgt, 18, dt);
      const vel = V.mul(V.sub(it.p, prev), 1 / Math.max(dt, 1e-3));
      it.q = Q.nlerp(it.q, Q.mul(Q.axis([0, 0, 1], clamp(-vel[0] * 0.004, -0.5, 0.5)), it.homeQ), sat(8 * dt));
      // (while it is carrying a leaf home it finishes that first; the food simply waits in the fingers)
      if (!this.eat && !this.locked) {
        glider.lookPoint = it.p; glider.sniff = 1; glider.sitT = 0; glider.holdT = 0;
        const dist = V.dist(it.p, glider.pos);
        // trot along the limb to stay near what is being offered
        if (it.p[1] > -8) glider.xT = clamp(it.p[0] + (it.p[0] > glider.x ? -3.5 : 3.5), -15, 13.5);
        if (dist < 15) {
          glider.reach.p = it.p; glider.reachBoth = true;
          const h0 = rig.wp[rig.B.armR + 2], h1 = rig.wp[rig.B.armL + 2];
          const dm = Math.min(V.dist(mouth, it.p), V.dist(h0, it.p) + 0.6, V.dist(h1, it.p) + 0.6);
          // no aiming needed: hold it anywhere near and it stretches over and takes it by itself
          this.drag.near = dist < 11.5 ? (this.drag.near || 0) + dt : 0;
          if (dm < 2.6 + it.kd.r * 0.5 || (dist < 6.5 && this.drag.t > 0.25) || this.drag.near > 0.7) this.grab(it);
        } else glider.reach.p = null;
      } else glider.lookPoint = null;
    }

    // --- a piece set down on the limb: go and get it
    if (this.onLimb) {
      active = true;
      const it = this.onLimb;
      const b = glider.limbTop(it.limbX);
      const rest = [it.limbX, b.c[1] + b.r + it.kd.rest * 0.95, b.c[2] + 0.4];
      it.t += dt;
      const u = sat(it.t / 0.22);
      it.p = V.lerp(it.from, rest, u * u);
      if (!this.eat && !this.locked) {
        const side = it.limbX > glider.x ? -1 : 1;
        glider.xT = clamp(it.limbX + side * 5.4, -18, 16);
        glider.lookPoint = it.p; glider.sniff = 1; glider.sitT = 0;
        if (Math.abs(glider.x - glider.xT) < 0.8) {
          glider.reach.p = it.p; glider.reachBoth = true;
          it.wait = (it.wait || 0) + dt;
          if (it.wait > 0.55) { it.wait = 0; this.grab(it); }
        }
      }
    }

    // --- eating
    if (this.eat) {
      active = true;
      const e = this.eat, it = e.it, kd = it.kd;
      e.t += dt;
      const held = this.heldPose(e);
      glider.sitT = 1; glider.holdT = 1; glider.holdW = kd.holdW * it.scale;
      // it keeps its face toward us while it eats, with small glances about
      const gt = game.time;
      glider.lookPoint = [W.camPos[0] + 16 * Math.sin(gt * 0.53) + 6, W.camPos[1] - 14 + 6 * Math.sin(gt * 0.37 + 1), W.camPos[2]];
      glider.headingT = -0.78;
      glider.sniff = 0.3;
      if (e.phase === 'take') {
        const u = sat(e.t / 0.4), k = u * u * (3 - 2 * u);
        it.p = V.lerp(it.from, held.p, k); it.q = Q.nlerp(it.fromQ, held.q, k);
        if (u >= 1) { e.phase = 'bite'; e.t = 0; }
      } else if (e.phase === 'bite') {
        it.p = dampV(it.p, held.p, 22, dt); it.q = Q.nlerp(it.q, held.q, sat(14 * dt));
        const T = kd.k === 2 ? 0.55 : 0.74;
        const c = e.t;
        glider.nibble = c < 0.14 ? c / 0.14 : c < 0.3 ? 1 - (c - 0.14) / 0.16 : 0;
        glider.chew = c > 0.26 ? 1 : 0;
        if (c >= 0.14 && !e.bitten) {
          e.bitten = true;
          if (kd.k === 2) { e.phase = 'gulp'; e.t = 0; }
          else {
            // carve the bite exactly where the teeth are
            foods.bite(it, rig.headPoint([4.05, -0.5, 0]), kd.biteR * (1 + e.n * 0.05));
            if (fx) fx.burst(mouth, kd.k === 0 ? 5 : 3, kd.k === 0 ? [0.95, 0.9, 0.7] : [0.75, 0.9, 0.5], 22, kd.k === 0 ? 0.07 : 0.055);
          }
          if (A8.audio) A8.audio.crunch(kd.k);
        }
        if (c >= T && e.phase === 'bite') {
          e.t = 0; e.bitten = false; e.n++;
          // turn / slide the piece so fresh food comes to the mouth
          if (kd.k === 0) e.shift = [0, 0.62, -0.62, 1.15, -1.15, 0.3, -0.3][e.n % 7] || 0;
          it.scale = lerp(1, 0.86, e.n / kd.bites);
          if (e.n >= kd.bites) { e.phase = 'gulp'; }
        }
      } else if (e.phase === 'gulp') {
        // the last morsel goes in whole, cheeks working
        const u = sat(e.t / 0.3);
        it.p = V.lerp(it.p, mouth, sat(12 * dt)); it.scale = Math.max(0, it.scale - dt * 3.3);
        glider.nibble = 0.6 * (1 - u); glider.chew = 1;
        if (u >= 1) { it.state = 'gone'; it.scale = 0; e.phase = 'lick'; e.t = 0; this.fed++; if (A8.audio) A8.audio.chirp(1.2); }
      } else if (e.phase === 'lick') {
        glider.chew = e.t < 0.9 ? 1 : 0; glider.nibble = 0;
        glider.holdW = 0.25;
        glider.tongue = e.t > 0.9 ? 0.4 + 0.4 * Math.sin(game.time * 20) : 0;   // licking sweet juice off its paws
        if (e.t > 0.9) glider.nibble = 0.35 + 0.25 * Math.sin(game.time * 7);
        glider.happyT = 1; glider.earFoldT = 0.5;
        if (e.t > 2.1) {
          this.eat = null; this.after = 1.4;
          glider.chew = 0; glider.tongue = 0; glider.nibble = 0; glider.holdT = 0; glider.sniff = 0; glider.lookPoint = W.camPos;
          glider.sitT = 0; glider.headingT = -0.55; glider.xT = clamp(glider.x, -12, 12);
          glider.tailFlick = 1;
          A8.game.D.nextAct = 1.6;
          // plate empty → it will go for a glide and find the plate filled when it comes home
          if (foods.left() === 0 && !this.drag && !this.onLimb) A8.game.D.sinceGlide = Math.max(A8.game.D.sinceGlide, 33);
        }
      }
    }
    if (!active && !this.eat) {
      glider.reach.p = null;
      if (this.wasActive) { glider.sniff = 0; glider.lookPoint = null; glider.wander.next = 0.2; }
    }
    this.wasActive = active;

    // --- wordless hint: a little hand touches a piece of fruit and carries it up to the glider, over and over
    this.idle = active ? 0 : this.idle + dt;
    const wantHint = !active && foods.left() > 0 && A8.game.D.phase === 'care' && this.idle > (this.fed ? 14 : 5) && this.idle < (this.fed ? 26 : 32);
    if (fx) {
      fx.hint.want = wantHint;
      if (wantHint) {
        if (!this.hintIt || this.hintIt.state !== 'dish') this.hintIt = foods.items.find((i) => i.state === 'dish');
        const it = this.hintIt;
        if (it) {
          fx.hint.from = V.add(it.p, [0, it.kd.r * 0.5, 0.4]); fx.hint.to = V.add(mouth, [0, -1.2, 1.5]);
          const cyc = fx.hintPhase();
          if (cyc > 0.1 && cyc < 0.24) it.wob = 1;
        }
      } else if (fx.hint.on < 0.02) this.hintIt = null;
    }
    return active;
  };

  A8.Care = Care;
})();
