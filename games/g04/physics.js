// Exact Lagrangian RK4 Nonlinear Double Pendulum Engine & Causal Latch System
(function (global) {
  'use strict';

  const TWO_PI = Math.PI * 2;

  // Real stained-glass crystal prism palette:
  // Indices 0..1 are the front twin pair (active from the start).
  // Indices 2..11 are the 10 rainbow prisms perched on the wooden stopper arm,
  // released simultaneously during the Big Transformation.
  const PRISM_SPECTRUM = [
    { name: 'ruby',       hex: '#E44E6A', light: '#FF9EB0', dark: '#9B243B', rgb: [232, 78, 106],  noteIdx: 0,  sortOrder: 0 },
    { name: 'aqua',       hex: '#1FA5B8', light: '#92ECF5', dark: '#116370', rgb: [31, 165, 184],  noteIdx: 7,  sortOrder: 7 },
    { name: 'crimson',    hex: '#E84A5F', light: '#FF9BA8', dark: '#9A2031', rgb: [232, 74, 95],   noteIdx: 1,  sortOrder: 1 },
    { name: 'tangerine',  hex: '#F27A35', light: '#FFC196', dark: '#A64612', rgb: [242, 122, 53],  noteIdx: 2,  sortOrder: 2 },
    { name: 'amber',      hex: '#F4A626', light: '#FFE099', dark: '#A66A08', rgb: [244, 166, 38],  noteIdx: 3,  sortOrder: 3 },
    { name: 'gold',       hex: '#E5C62E', light: '#FFF2A6', dark: '#9A810B', rgb: [229, 198, 46],  noteIdx: 4,  sortOrder: 4 },
    { name: 'lime',       hex: '#84C63E', light: '#D1F5A4', dark: '#4B7D16', rgb: [132, 198, 62],  noteIdx: 5,  sortOrder: 5 },
    { name: 'emerald',    hex: '#28B674', light: '#99F2C6', dark: '#127044', rgb: [40, 182, 116],  noteIdx: 6,  sortOrder: 6 },
    { name: 'teal',       hex: '#19A7B2', light: '#8CECF2', dark: '#0B636A', rgb: [25, 167, 178],  noteIdx: 8,  sortOrder: 8 },
    { name: 'cerulean',   hex: '#3185DC', light: '#A0D0FF', dark: '#164E8A', rgb: [49, 133, 220],  noteIdx: 9,  sortOrder: 9 },
    { name: 'indigo',     hex: '#5D6AE6', light: '#B4BCFF', dark: '#2E3899', rgb: [93, 106, 230],  noteIdx: 10, sortOrder: 10 },
    { name: 'orchid',     hex: '#A85CE8', light: '#DDB5FF', dark: '#632896', rgb: [168, 92, 232],  noteIdx: 11, sortOrder: 11 },
  ];

  function wrapAngle(a) {
    a = ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
    return a;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpAngle(a, b, t) {
    let diff = wrapAngle(b - a);
    return a + diff * t;
  }

  // Exact coupled nonlinear double pendulum accelerations (Lagrangian mechanics)
  // Angles measured from straight down (0 = down, +pi/2 = right, pi = up)
  function computeAccelerations(th1, w1, th2, w2, m1, m2, L1, L2, g, windTorque) {
    const delta = th1 - th2;
    const sinD = Math.sin(delta);
    const cosD = Math.cos(delta);
    const denom = 2 * m1 + m2 - m2 * Math.cos(2 * delta);

    const num1 =
      -g * (2 * m1 + m2) * Math.sin(th1) -
      m2 * g * Math.sin(th1 - 2 * th2) -
      2 * sinD * m2 * (w2 * w2 * L2 + w1 * w1 * L1 * cosD);

    const num2 =
      2 *
      sinD *
      (w1 * w1 * L1 * (m1 + m2) +
        g * (m1 + m2) * Math.cos(th1) +
        w2 * w2 * L2 * m2 * cosD);

    const a1 = num1 / (L1 * denom) + windTorque * Math.cos(th1) * 0.45;
    const a2 = num2 / (L2 * denom) + windTorque * Math.cos(th2) * 0.85;
    return [a1, a2];
  }

  function rk4Step(p, dt, g, damping, windTorque) {
    const { m1, m2, L1, L2 } = p;
    const th1 = p.th1;
    const w1 = p.w1;
    const th2 = p.th2;
    const w2 = p.w2;

    const [a1_1, a2_1] = computeAccelerations(th1, w1, th2, w2, m1, m2, L1, L2, g, windTorque);
    const k1_th1 = w1;
    const k1_w1 = a1_1;
    const k1_th2 = w2;
    const k1_w2 = a2_1;

    const dt2 = dt * 0.5;
    const [a1_2, a2_2] = computeAccelerations(
      th1 + k1_th1 * dt2,
      w1 + k1_w1 * dt2,
      th2 + k1_th2 * dt2,
      w2 + k1_w2 * dt2,
      m1, m2, L1, L2, g, windTorque
    );
    const k2_th1 = w1 + k1_w1 * dt2;
    const k2_w1 = a1_2;
    const k2_th2 = w2 + k1_w2 * dt2;
    const k2_w2 = a2_2;

    const [a1_3, a2_3] = computeAccelerations(
      th1 + k2_th1 * dt2,
      w1 + k2_w1 * dt2,
      th2 + k2_th2 * dt2,
      w2 + k2_w2 * dt2,
      m1, m2, L1, L2, g, windTorque
    );
    const k3_th1 = w1 + k2_w1 * dt2;
    const k3_w1 = a1_3;
    const k3_th2 = w2 + k2_w2 * dt2;
    const k3_w2 = a2_3;

    const [a1_4, a2_4] = computeAccelerations(
      th1 + k3_th1 * dt,
      w1 + k3_w1 * dt,
      th2 + k3_th2 * dt,
      w2 + k3_w2 * dt,
      m1, m2, L1, L2, g, windTorque
    );
    const k4_th1 = w1 + k3_w1 * dt;
    const k4_w1 = a1_4;
    const k4_th2 = w2 + k3_w2 * dt;
    const k4_w2 = a2_4;

    p.th1 = wrapAngle(th1 + (dt / 6) * (k1_th1 + 2 * k2_th1 + 2 * k3_th1 + k4_th1));
    p.w1 = clamp(w1 + (dt / 6) * (k1_w1 + 2 * k2_w1 + 2 * k3_w1 + k4_w1), -21, 21);
    p.th2 = wrapAngle(th2 + (dt / 6) * (k1_th2 + 2 * k2_th2 + 2 * k3_th2 + k4_th2));
    p.w2 = clamp(w2 + (dt / 6) * (k1_w2 + 2 * k2_w2 + 2 * k3_w2 + k4_w2), -25, 25);

    // Very light realistic bearing/air drag so chaotic orbits stay vivid
    const drag = Math.exp(-damping * dt);
    p.w1 *= drag;
    p.w2 *= drag;
  }

  // 2-bone inverse kinematics for tactile finger dragging of the double pendulum
  function solveTwoBoneIK(dx, dy, L1px, L2px, preferSign) {
    const distRaw = Math.hypot(dx, dy);
    const maxR = L1px + L2px - 1;
    const minR = Math.abs(L1px - L2px) + 4;
    const dist = clamp(distRaw, minR, maxR);

    // Target angle from straight down (+y is down, +x is right)
    const baseAngle = Math.atan2(dx, dy);

    if (distRaw >= maxR * 0.985) {
      return { th1: baseAngle, th2: baseAngle };
    }

    const cosA = clamp(
      (L1px * L1px + dist * dist - L2px * L2px) / (2 * L1px * dist),
      -1,
      1
    );
    const angleA = Math.acos(cosA);
    const th1 = wrapAngle(baseAngle + preferSign * angleA);

    const ex = L1px * Math.sin(th1);
    const ey = L1px * Math.cos(th1);
    const th2 = Math.atan2(dx - ex, dy - ey);
    return { th1, th2 };
  }

  class PendulumWorld {
    constructor() {
      this.g = 15.2;
      this.L1 = 1.0;
      this.L2 = 0.92;
      this.m1 = 1.05;
      this.m2 = 0.95;

      // Normalized geometry (updated by renderer on resize)
      this.pivotX = 500;
      this.pivotY = 360;
      this.scalePx = 155; // pixels per meter

      this.reset();
    }

    reset() {
      this.elapsed = 0;
      this.phase = 'calm'; // 'calm' -> 'symphony'
      this.latchProgress = 0; // 0..1 (reaches 1 within <=42s auto, or ~20-32s with play)
      this.lastNotch = 0;
      this.transformT = 0; // 0..1 smooth animation of curtains + golden light + stopper
      this.stopperAngle = 0; // 0 = holding perched prisms, 1 = swung fully clear
      this.curtainOpen = 0.14; // 0.14 = softly filtered afternoon, 1.0 = wide open golden hour
      this.sunGold = 0; // 0 = crisp warm afternoon, 1 = dramatic golden hour sunbeams
      this.breeze = 0;
      this.breezeImpulse = 0;
      this.ratchetAngle = 0;
      this.perchJiggle = 0;
      this.flipCreditCooldown = 0;
      this.divergence = 0; // visual measure of twin separation

      // Auto-gather & drop animation state (for the Launch icon button)
      this.autoGather = null;
      this.launchSide = -1;

      // Drag state
      this.isDragging = false;
      this.dragX = this.pivotX;
      this.dragY = this.pivotY;
      this.dragSign = 1;
      this.dragStartHeight = 0;
      this.dragLastTh1 = 0;
      this.dragLastTh2 = 0;

      // Sparks / caustic light flecks emitted on high-speed chaotic whips
      this.sparkles = [];
      // Subtle touch ripple rings
      this.ripples = [];
      // Room prop animations (curtain wave, plant wobble, sofa squish, mug steam/tink)
      this.plantWobble = 0;
      this.plantVel = 0;
      this.sofaSquish = 0;
      this.sofaVel = 0;
      this.mugHop = 0;
      this.mugVel = 0;
      this.clockTickPhase = 0;
      this.curtainWave = 0;
      this.curtainWaveVel = 0;

      // Idle invitation shimmer before first touch
      this.hasInteracted = false;
      this.idleTime = 0;

      // Build all 12 pendulums mounted on the exact same central brass axle
      this.pendulums = PRISM_SPECTRUM.map((spec, idx) => {
        const isFrontTwin = idx < 2;
        // Front twins start freshly launched from high upper-left with tiny ~1.8-deg separation
        // so within ~2.5s of opening the page, the player sees them swing together and split chaotically!
        const startTh1 = isFrontTwin
          ? -2.56 + (idx === 1 ? 0.032 : 0)
          : 2.54 + (idx - 2) * 0.0115;
        const startTh2 = isFrontTwin
          ? -2.52 + (idx === 1 ? 0.032 : 0)
          : 2.58 + (idx - 2) * 0.0115;

        return {
          id: idx,
          spec,
          m1: this.m1,
          m2: this.m2,
          L1: this.L1,
          L2: this.L2,
          th1: startTh1,
          w1: 0,
          th2: startTh2,
          w2: 0,
          perched: !isFrontTwin, // Indices 2..11 rest on the wooden stopper arm in Phase 1
          trail: [], // { x, y, speed, age }
          chimeCooldown: 0.4 + idx * 0.08,
          prevCos2: Math.cos(startTh2),
          glow: 0,
          x1: 0,
          y1: 0,
          x2: 0,
          y2: 0,
        };
      });

      this.updatePositions();
    }

    setLayout(pivotX, pivotY, scalePx) {
      const dx = pivotX - this.pivotX;
      const dy = pivotY - this.pivotY;
      this.pivotX = pivotX;
      this.pivotY = pivotY;
      this.scalePx = scalePx;

      // Shift existing trails cleanly on resize
      if (dx !== 0 || dy !== 0) {
        for (const p of this.pendulums) {
          for (const pt of p.trail) {
            pt.x += dx;
            pt.y += dy;
          }
        }
      }
      this.updatePositions();
    }

    updatePositions() {
      const L1px = this.L1 * this.scalePx;
      const L2px = this.L2 * this.scalePx;
      for (const p of this.pendulums) {
        p.x1 = this.pivotX + L1px * Math.sin(p.th1);
        p.y1 = this.pivotY + L1px * Math.cos(p.th1);
        p.x2 = p.x1 + L2px * Math.sin(p.th2);
        p.y2 = p.y1 + L2px * Math.cos(p.th2);
      }
    }

    getActivePendulums() {
      return this.pendulums.filter((p) => !p.perched);
    }

    addLatchProgress(amount, events) {
      if (this.phase !== 'calm') return;
      this.latchProgress = clamp(this.latchProgress + amount, 0, 1);
      const notch = Math.floor(this.latchProgress * 10);
      if (notch > this.lastNotch && notch < 10) {
        this.lastNotch = notch;
        this.perchJiggle = Math.min(1, this.perchJiggle + 0.65);
        if (events) events.push({ type: 'ratchet', notch });
      }
      if (this.latchProgress >= 1) {
        this.triggerBigTransformation(events);
      }
    }

    triggerBigTransformation(events) {
      if (this.phase !== 'calm') return;
      this.phase = 'symphony';
      this.latchProgress = 1;
      this.autoGather = null;
      this.isDragging = false;

      // Release all 10 perched rainbow prisms simultaneously from almost the exact same high pose!
      // High angle near inverted equilibrium (~2.58 rad) + tiny 0.65-degree (0.0115 rad) spacing:
      // 0..1s unified comet -> 1..1.8s rainbow peacock fan -> 2s+ dazzling 12-pendulum chaos!
      for (let i = 2; i < this.pendulums.length; i++) {
        const p = this.pendulums[i];
        const k = i - 2;
        p.perched = false;
        p.th1 = 2.54 + k * 0.0115;
        p.th2 = 2.58 + k * 0.0115;
        p.w1 = -0.35;
        p.w2 = -0.25;
        p.trail = [];
        p.glow = 1.0;
      }

      // Also gently align/boost the 2 front twins with a breeze gust so all 12 sing together
      this.breezeImpulse = 1.6;
      this.curtainWaveVel += 4.2;
      this.plantVel += 3.5;

      // Emit celebratory golden sun sparkles from the latch
      for (let s = 0; s < 26; s++) {
        const ang = Math.random() * TWO_PI;
        const spd = 45 + Math.random() * 140;
        const spec = PRISM_SPECTRUM[s % PRISM_SPECTRUM.length];
        this.sparkles.push({
          x: this.pivotX + this.scalePx * 1.15,
          y: this.pivotY - this.scalePx * 1.25,
          vx: Math.cos(ang) * spd - 35,
          vy: Math.sin(ang) * spd + 20,
          life: 1.0,
          maxLife: 0.9 + Math.random() * 0.8,
          size: 3 + Math.random() * 4.5,
          rgb: spec.rgb,
        });
      }

      if (events) events.push({ type: 'transform' });
    }

    startDrag(x, y, events) {
      this.hasInteracted = true;
      this.idleTime = 0;
      this.autoGather = null;
      this.isDragging = true;
      this.dragX = x;
      this.dragY = y;
      this.dragSign = x >= this.pivotX ? 1 : -1;

      const active = this.getActivePendulums();
      if (active.length > 0) {
        this.dragLastTh1 = active[0].th1;
        this.dragLastTh2 = active[0].th2;
      }

      this.ripples.push({ x, y, r: 8, maxR: 72, life: 1.0, warm: this.phase === 'symphony' });
      if (events) events.push({ type: 'grab' });
    }

    moveDrag(x, y) {
      if (!this.isDragging) return;
      this.dragX = x;
      this.dragY = y;
      // Flip elbow preference smoothly only when crossing well past vertical center
      if (x > this.pivotX + 35) this.dragSign = 1;
      else if (x < this.pivotX - 35) this.dragSign = -1;
    }

    endDrag(events) {
      if (!this.isDragging) return;
      this.isDragging = false;

      const active = this.getActivePendulums();
      const count = active.length;
      const dx = this.dragX - this.pivotX;
      const dy = this.dragY - this.pivotY;
      const ik = solveTwoBoneIK(dx, dy, this.L1 * this.scalePx, this.L2 * this.scalePx, this.dragSign);

      // How high did the player lift the prisms? (0 at bottom, 1 at very top)
      const liftRatio = clamp((1 - Math.cos(ik.th1)) * 0.5, 0, 1);

      // Sort active pendulums in rainbow spectrum order so the fan-out forms a crisp rainbow!
      const ordered = [...active].sort((a, b) => a.spec.sortOrder - b.spec.sortOrder);
      const spacing = count <= 2 ? 0.028 : 0.0105; // ~1.6 deg for twins, ~0.6 deg for 12-fan

      for (let i = 0; i < ordered.length; i++) {
        const p = ordered[i];
        const offset = (i - (ordered.length - 1) * 0.5) * spacing;
        p.th1 = wrapAngle(ik.th1 + offset);
        p.th2 = wrapAngle(ik.th2 + offset * 1.15);
        // Release cleanly from rest (identical zero initial angular velocity)
        // so sensitive dependence on the tiny angle offset is crystal clear!
        p.w1 = 0;
        p.w2 = 0;
        p.glow = 0.85;
      }

      if (events) {
        events.push({ type: 'release', height: liftRatio, count });
      }

      // Advance the causal pulley latch based on how energetically they played
      if (this.phase === 'calm') {
        this.addLatchProgress(0.095 + liftRatio * 0.075, events);
      }
    }

    // Tap-flick impulse: makes even tap-only play super juicy & chaotic
    tapFlick(x, y, events) {
      this.hasInteracted = true;
      this.idleTime = 0;
      this.autoGather = null;
      this.ripples.push({ x, y, r: 10, maxR: 92, life: 1.0, warm: this.phase === 'symphony' });

      const active = this.getActivePendulums();
      const dir = x < this.pivotX ? 1 : -1;

      for (let i = 0; i < active.length; i++) {
        const p = active[i];
        // Slight per-prism perturbation amplifies chaotic divergence!
        const tinyDiff = (i - (active.length - 1) * 0.5) * 0.05;
        p.w1 = clamp(p.w1 + dir * (4.6 + tinyDiff), -16, 16);
        p.w2 = clamp(p.w2 - dir * (5.2 - tinyDiff * 1.3), -19, 19);
        p.glow = 1.0;

        // Burst a few prism sparkles from the bob
        for (let s = 0; s < (active.length <= 2 ? 6 : 2); s++) {
          const ang = Math.random() * TWO_PI;
          const spd = 40 + Math.random() * 90;
          this.sparkles.push({
            x: p.x2,
            y: p.y2,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 1.0,
            maxLife: 0.55 + Math.random() * 0.45,
            size: 2.5 + Math.random() * 3,
            rgb: p.spec.rgb,
          });
        }
      }

      if (events) events.push({ type: 'flick', count: active.length });
      if (this.phase === 'calm') {
        this.addLatchProgress(0.085, events);
      }
    }

    // Tap the perched rainbow prisms in Phase 1 -> rattle eagerly & nudge latch
    tapPerched(x, y, events) {
      this.hasInteracted = true;
      this.idleTime = 0;
      this.perchJiggle = 1.0;
      this.ripples.push({ x, y, r: 8, maxR: 68, life: 1.0, warm: true });
      for (let s = 0; s < 8; s++) {
        const spec = PRISM_SPECTRUM[2 + (s % 10)];
        const ang = Math.random() * TWO_PI;
        const spd = 30 + Math.random() * 75;
        this.sparkles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 1.0,
          maxLife: 0.65,
          size: 3 + Math.random() * 2.5,
          rgb: spec.rgb,
        });
      }
      if (events) events.push({ type: 'perchTap' });
      if (this.phase === 'calm') {
        this.addLatchProgress(0.095, events);
      }
    }

    // Smooth auto-gather & simultaneous drop (triggered by the Launch icon button)
    triggerAutoLaunch(events) {
      this.hasInteracted = true;
      this.idleTime = 0;
      this.isDragging = false;
      this.launchSide = -this.launchSide;
      const targetTh1 = this.launchSide * (2.32 + Math.random() * 0.22);
      const targetTh2 = targetTh1 + this.launchSide * 0.08;
      this.autoGather = {
        t: 0,
        duration: 0.68,
        hold: 0.16,
        targetTh1,
        targetTh2,
        released: false,
      };
      if (events) events.push({ type: 'grab' });
    }

    // Interactive living-room props
    tapCurtain(x, y, events) {
      this.hasInteracted = true;
      this.curtainWaveVel += 5.0;
      this.breezeImpulse = Math.min(2.2, this.breezeImpulse + 1.15);
      this.plantVel += 2.1;
      this.ripples.push({ x, y, r: 8, maxR: 80, life: 1.0, warm: true });
      if (events) events.push({ type: 'curtain' });
      if (this.phase === 'calm') {
        this.addLatchProgress(0.09, events);
      }
    }

    tapPlant(x, y, events) {
      this.hasInteracted = true;
      this.plantVel += 5.5;
      this.ripples.push({ x, y, r: 6, maxR: 58, life: 1.0, warm: false });
      if (events) events.push({ type: 'plant' });
    }

    tapSofa(x, y, events) {
      this.hasInteracted = true;
      this.sofaVel += 5.2;
      this.ripples.push({ x, y, r: 6, maxR: 55, life: 1.0, warm: false });
      if (events) events.push({ type: 'sofa' });
    }

    tapMug(x, y, events) {
      this.hasInteracted = true;
      this.mugVel += 5.8;
      this.ripples.push({ x, y, r: 5, maxR: 48, life: 1.0, warm: true });
      if (events) events.push({ type: 'mug' });
    }

    step(dtRaw) {
      const dt = clamp(dtRaw, 0.001, 0.035);
      const events = [];

      this.elapsed += dt;
      this.clockTickPhase += dt;
      if (!this.hasInteracted) this.idleTime += dt;
      if (this.flipCreditCooldown > 0) this.flipCreditCooldown -= dt;

      // Passive automatic safety net (保険):
      // Even with ZERO interaction, the descending brass counterweight & gentle window breeze
      // steadily advance the pulley latch so the Big Transformation triggers at ~42s (< 60s).
      if (this.phase === 'calm') {
        this.addLatchProgress(dt / 42.0, events);
      } else {
        // Smooth transformation ramp (~2.2s)
        this.transformT = clamp(this.transformT + dt / 2.2, 0, 1);
        const eased = 1 - Math.pow(1 - this.transformT, 3);
        this.stopperAngle = clamp(this.transformT * 2.6, 0, 1);
        this.curtainOpen = lerp(0.14, 1.0, eased);
        this.sunGold = eased;
      }

      // Ratchet wheel angle smoothly tracks latchProgress
      const targetRatchet = this.latchProgress * Math.PI * 5.0;
      this.ratchetAngle = lerp(this.ratchetAngle, targetRatchet, Math.min(1, dt * 8));

      // Decay perch jiggle
      this.perchJiggle = Math.max(0, this.perchJiggle - dt * 2.2);

      // Gentle ambient breeze (stronger after curtains open wide!)
      this.breezeImpulse *= Math.exp(-1.9 * dt);
      const baseWind = this.phase === 'symphony'
        ? Math.sin(this.elapsed * 0.95) * 0.45 + Math.sin(this.elapsed * 2.3) * 0.25 + 0.22
        : Math.sin(this.elapsed * 0.8) * 0.14;
      this.breeze = baseWind + this.breezeImpulse;

      // Living room prop spring physics
      this.plantVel += (-24 * this.plantWobble - 3.6 * this.plantVel + this.breeze * 1.4) * dt;
      this.plantWobble += this.plantVel * dt;

      this.sofaVel += (-34 * this.sofaSquish - 5.2 * this.sofaVel) * dt;
      this.sofaSquish += this.sofaVel * dt;

      this.mugVel += (-42 * this.mugHop - 5.8 * this.mugVel) * dt;
      this.mugHop += this.mugVel * dt;

      this.curtainWaveVel += (-12 * this.curtainWave - 2.4 * this.curtainWaveVel + this.breeze * 2.2) * dt;
      this.curtainWave += this.curtainWaveVel * dt;

      // Handle auto-gather animation
      if (this.autoGather) {
        const ag = this.autoGather;
        ag.t += dt;
        const active = this.getActivePendulums();
        const ordered = [...active].sort((a, b) => a.spec.sortOrder - b.spec.sortOrder);
        const spacing = ordered.length <= 2 ? 0.022 : 0.0058;

        if (ag.t < ag.duration + ag.hold) {
          const blend = Math.min(1, dt * 11);
          for (let i = 0; i < ordered.length; i++) {
            const p = ordered[i];
            const offset = (i - (ordered.length - 1) * 0.5) * spacing;
            p.th1 = lerpAngle(p.th1, ag.targetTh1 + offset, blend);
            p.th2 = lerpAngle(p.th2, ag.targetTh2 + offset * 1.15, blend);
            p.w1 = 0;
            p.w2 = 0;
            p.glow = 0.7;
          }
        } else {
          // Simultaneous release!
          for (let i = 0; i < ordered.length; i++) {
            const p = ordered[i];
            const offset = (i - (ordered.length - 1) * 0.5) * spacing;
            p.th1 = wrapAngle(ag.targetTh1 + offset);
            p.th2 = wrapAngle(ag.targetTh2 + offset * 1.15);
            p.w1 = 0;
            p.w2 = 0;
            p.glow = 1.0;
          }
          events.push({ type: 'release', height: 0.9, count: ordered.length });
          if (this.phase === 'calm') {
            this.addLatchProgress(0.2, events);
          }
          this.autoGather = null;
        }
      } else if (this.isDragging) {
        // Smoothly pull all active pendulums toward the finger with 2-bone IK
        const active = this.getActivePendulums();
        const ordered = [...active].sort((a, b) => a.spec.sortOrder - b.spec.sortOrder);
        const spacing = ordered.length <= 2 ? 0.022 : 0.0058;
        const dx = this.dragX - this.pivotX;
        const dy = this.dragY - this.pivotY;
        const ik = solveTwoBoneIK(dx, dy, this.L1 * this.scalePx, this.L2 * this.scalePx, this.dragSign);
        const follow = Math.min(1, dt * 20);

        for (let i = 0; i < ordered.length; i++) {
          const p = ordered[i];
          const offset = (i - (ordered.length - 1) * 0.5) * spacing;
          p.th1 = lerpAngle(p.th1, ik.th1 + offset, follow);
          p.th2 = lerpAngle(p.th2, ik.th2 + offset * 1.15, follow);
          p.w1 = 0;
          p.w2 = 0;
          p.glow = Math.max(p.glow, 0.55);
        }
      } else {
        // Free nonlinear double pendulum RK4 integration (6 substeps for crisp accuracy)
        const substeps = 6;
        const subDt = dt / substeps;
        const damping = this.phase === 'symphony' ? 0.036 : 0.044;

        // Compute average kinetic energy to gently sustain motion via window breeze if almost still
        let totalKin = 0;
        let activeCount = 0;
        for (const p of this.pendulums) {
          if (!p.perched) {
            totalKin += p.w1 * p.w1 + p.w2 * p.w2;
            activeCount++;
          }
        }
        const avgKin = activeCount > 0 ? totalKin / activeCount : 0;
        const sustainPush = avgKin < 2.2 ? Math.sin(this.elapsed * 2.15) * (this.phase === 'symphony' ? 2.1 : 1.35) : 0;

        const L1px = this.L1 * this.scalePx;
        const L2px = this.L2 * this.scalePx;
        const maxTrailPts = this.phase === 'symphony' ? 190 : 210;

        for (const p of this.pendulums) {
          if (p.perched) {
            // Perched prisms shiver slightly when the cord tightens or gets tapped
            const k = p.id - 2;
            const jib = Math.sin(this.elapsed * 28 + k * 1.3) * this.perchJiggle * 0.045;
            p.th1 = 2.54 + k * 0.0115 + jib;
            p.th2 = 2.58 + k * 0.0115 + jib * 1.3;
            p.w1 = 0;
            p.w2 = 0;
            continue;
          }

          const localWind = this.breeze * 0.95 + sustainPush;
          for (let s = 0; s < substeps; s++) {
            rk4Step(p, subDt, this.g, damping, localWind);
            // Sample smooth sub-frame trail points during RK4 so high-speed whips are silky curves!
            if (s === 1 || s === 3 || s === 5) {
              const sx1 = this.pivotX + L1px * Math.sin(p.th1);
              const sy1 = this.pivotY + L1px * Math.cos(p.th1);
              const sx2 = sx1 + L2px * Math.sin(p.th2);
              const sy2 = sy1 + L2px * Math.cos(p.th2);
              const last = p.trail.length > 0 ? p.trail[p.trail.length - 1] : null;
              if (!last || Math.hypot(sx2 - last.x, sy2 - last.y) > 2.6) {
                const spd = Math.hypot(p.w1 * this.L1, p.w2 * this.L2);
                p.trail.push({ x: sx2, y: sy2, speed: spd, age: (substeps - 1 - s) * subDt });
                if (p.trail.length > maxTrailPts) {
                  p.trail.shift();
                }
              }
            }
          }

          if (p.chimeCooldown > 0) p.chimeCooldown -= dt;
          p.glow = Math.max(0, p.glow - dt * 1.4);

          // Detect energetic over-the-top flips or whip peaks -> crystal chime + sparkles!
          const cos2 = Math.cos(p.th2);
          const speed = Math.abs(p.w2) + Math.abs(p.w1) * 0.5;
          const flippedOverTop = p.prevCos2 > -0.78 && cos2 <= -0.78 && speed > 4.2;
          const fastWhip = speed > 10.5 && Math.abs(p.w2) > 7.5;
          p.prevCos2 = cos2;

          if ((flippedOverTop || fastWhip) && p.chimeCooldown <= 0) {
            p.chimeCooldown = this.phase === 'symphony' ? 0.42 : 0.34;
            p.glow = 1.0;
            events.push({
              type: 'chime',
              noteIdx: p.spec.noteIdx,
              intensity: clamp(speed / 15, 0.25, 1.0),
              flip: flippedOverTop,
            });

            // Credit a small brass ratchet tick on dramatic flips in Phase 1
            if (flippedOverTop && this.phase === 'calm' && this.flipCreditCooldown <= 0) {
              this.flipCreditCooldown = 1.1;
              this.addLatchProgress(0.025, events);
            }

            // Emit sun-prism sparkles at the crystal tip
            const sparkCount = this.phase === 'symphony' ? 2 : 4;
            for (let sp = 0; sp < sparkCount; sp++) {
              const ang = Math.random() * TWO_PI;
              const spd = 25 + Math.random() * 85;
              this.sparkles.push({
                x: p.x2,
                y: p.y2,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                life: 1.0,
                maxLife: 0.45 + Math.random() * 0.45,
                size: 2.2 + Math.random() * 2.8,
                rgb: p.spec.rgb,
              });
            }
          }
        }
      }

      // Update world pixel coordinates & age caustic wall trails
      this.updatePositions();

      const maxTrailAge = this.phase === 'symphony' ? 3.1 : 2.8;
      const maxTrailPts = this.phase === 'symphony' ? 190 : 210;

      for (const p of this.pendulums) {
        for (let i = p.trail.length - 1; i >= 0; i--) {
          p.trail[i].age += dt;
          if (p.trail[i].age > maxTrailAge) {
            p.trail.splice(i, 1);
          }
        }
        // When dragging or auto-gathering, still record gentle trail points
        if (!p.perched && (this.isDragging || this.autoGather)) {
          const last = p.trail.length > 0 ? p.trail[p.trail.length - 1] : null;
          if (!last || Math.hypot(p.x2 - last.x, p.y2 - last.y) > 3.2) {
            p.trail.push({ x: p.x2, y: p.y2, speed: 2.5, age: 0 });
            if (p.trail.length > maxTrailPts) {
              p.trail.shift();
            }
          }
        }
      }

      // Compute divergence between twin 0 & twin 1 (useful for subtle visual accent)
      const d1 = Math.abs(wrapAngle(this.pendulums[0].th1 - this.pendulums[1].th1));
      const d2 = Math.abs(wrapAngle(this.pendulums[0].th2 - this.pendulums[1].th2));
      this.divergence = clamp((d1 + d2) / (Math.PI * 1.6), 0, 1);

      // Update sparkles
      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const s = this.sparkles[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 35 * dt;
        s.vx *= Math.exp(-2.2 * dt);
        s.life -= dt / s.maxLife;
        if (s.life <= 0) this.sparkles.splice(i, 1);
      }
      if (this.sparkles.length > 140) {
        this.sparkles.splice(0, this.sparkles.length - 140);
      }

      // Update ripples
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.life -= dt * 2.1;
        r.r = lerp(r.maxR, 8, Math.max(0, r.life));
        if (r.life <= 0) this.ripples.splice(i, 1);
      }

      return events;
    }
  }

  global.PendulumPhysics = {
    PendulumWorld,
    PRISM_SPECTRUM,
  };
})(window);
