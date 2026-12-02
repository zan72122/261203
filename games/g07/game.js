(() => {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const btnSound = document.getElementById('btn-sound');
  const btnReset = document.getElementById('btn-reset');

  const sound = new window.SoundEngine();

  const TAU = Math.PI * 2;
  const FOUR_PI = Math.PI * 4;
  const N_SEG = 120; // 60 per 2pi loop, 120 for the full double-cover t in [0, 4pi)
  const HALF_N = N_SEG / 2;

  const CRAYONS = [
    { hex: '#ff5c8a', light: '#ff96b5', dark: '#c7325e', wrap: '#ffd6e2' }, // Coral Pink
    { hex: '#3da9fc', light: '#87cbff', dark: '#1c74bd', wrap: '#d6eeff' }, // Sky Blue
    { hex: '#ffb703', light: '#ffd966', dark: '#cc8900', wrap: '#fff0bf' }, // Sunny Gold
    { hex: '#2ec4b6', light: '#7de3d8', dark: '#188a80', wrap: '#d1f5f1' }, // Mint Green
    { hex: '#9b5de5', light: '#c79ef7', dark: '#6a2fb8', wrap: '#ebdcff' }, // Lavender
  ];

  const STICKER_KINDS = ['star', 'heart', 'flower'];
  const STICKER_COLORS = ['#ffd166', '#ff6b9d', '#63c5ff', '#7ae582', '#c77dff', '#ff9f59'];

  // Math helpers
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutBack = (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  };

  function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }
  function vLen(a) { return Math.hypot(a[0], a[1], a[2]); }
  function vNorm(a) {
    const l = vLen(a);
    return l > 1e-6 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function shadeRgb(rgb, factor, tint = [255, 245, 232], tintAmt = 0) {
    const r = clamp(Math.round(lerp(rgb[0] * factor, tint[0], tintAmt)), 0, 255);
    const g = clamp(Math.round(lerp(rgb[1] * factor, tint[1], tintAmt)), 0, 255);
    const b = clamp(Math.round(lerp(rgb[2] * factor, tint[2], tintAmt)), 0, 255);
    return `rgb(${r},${g},${b})`;
  }

  const LIGHT_DIR = vNorm([-0.55, 0.78, 0.42]);
  const PAPER_BASE_RGB = [253, 246, 232];
  const PAPER_EDGE_RGB = [235, 218, 192];

  // Game State
  let W = 1194;
  let H = 834;
  let DPR = 1;

  const state = {
    phase: 'mobius', // 'mobius' | 'ready' | 'cutting' | 'unfolding' | 'giant'
    time: 0,
    phaseTime: 0,
    roundTime: 0,
    morph: 0,        // 0 = intact Mobius strip, 1 = unfolded giant 2-twist loop
    cutProgress: 0,  // 0..1 along the center line u in [0, 2pi]
    cutApproach: 0,  // 0..1 scissors flying from desk to cut start
    cutSnipAcc: 0,

    // Camera orbit (gentle, bounded)
    camYaw: -0.14,
    camPitch: 0.42,
    targetYaw: -0.14,
    targetPitch: 0.42,
    camDist: 7.45,
    targetCamDist: 7.45,

    // Toy car state
    carT: 0.12,           // Continuous angle t in [0, 4pi)
    carTotalDist: 0,      // Total angle traveled
    carBaseSpeed: 0.45,   // ~14s per 2pi lap on auto-drive (~29s for both sides)
    carBoost: 0,          // Extra speed from taps/drags
    carHop: 0,            // Cute hop along surface normal
    carHopVel: 0,
    carFlipPause: 0,      // Brief playful bounce at 1st lap flip (u = 2pi)
    carFlipCelebrated: false,
    carLap2Celebrated: false,
    carCrayonIdx: 0,
    carLastSeg: -1,
    carEtaOffset: 0,      // Slides cleanly onto outer half-band during cut!

    // Palette / Stickers
    selectedCrayon: 0,
    selectedSticker: 0,
    stickerCycle: 0,

    // Ribbon paint data (for N_SEG segments around t in [0, 4pi))
    segments: [],
    stickers: [],
    particles: [],
    dustMotes: [],

    // Desk prop interactive hit rects (computed every frame for responsive layout)
    crayonRects: [],
    stickerRects: [],
    scissorsRect: { x: 0, y: 0, r: 70 },
    carScreenPos: { x: 0, y: 0, r: 50 },
    ribbonHitCache: [],

    // Pointer state
    pointerDown: false,
    pointerId: null,
    pointerMode: null, // 'orbit' | 'paint'
    pointerStartX: 0,
    pointerStartY: 0,
    pointerLastX: 0,
    pointerLastY: 0,
    pointerMoved: false,
    lastPaintSeg: -1,
  };

  function initDustMotes() {
    state.dustMotes = [];
    for (let i = 0; i < 28; i++) {
      state.dustMotes.push({
        x: Math.random(),
        y: Math.random() * 0.65,
        r: 1.5 + Math.random() * 2.8,
        speedX: 0.004 + Math.random() * 0.008,
        speedY: -0.002 + Math.random() * 0.006,
        phase: Math.random() * TAU,
      });
    }
  }

  function resetRound() {
    state.phase = 'mobius';
    state.phaseTime = 0;
    state.roundTime = 0;
    state.morph = 0;
    state.cutProgress = 0;
    state.cutApproach = 0;
    state.cutSnipAcc = 0;

    state.targetYaw = -0.14;
    state.targetPitch = 0.42;
    state.targetCamDist = 7.45;

    state.carT = 0.06;
    state.carTotalDist = 0;
    state.carBoost = 0;
    state.carHop = 0;
    state.carHopVel = 0;
    state.carFlipPause = 0;
    state.carFlipCelebrated = false;
    state.carLap2Celebrated = false;
    state.carLastSeg = -1;
    state.carEtaOffset = 0;

    state.segments = [];
    for (let i = 0; i < N_SEG; i++) {
      state.segments.push({
        paintPos: null,   // { rgb, hex, jitter }
        paintNeg: null,
        grain: (Math.sin(i * 12.9898) * 43758.5453) % 1,
      });
    }

    // Place the landmark Gold Star right next to the masking tape seam on side +1!
    state.stickers = [
      {
        t: 0.24,
        etaFrac: 0.32,
        side: 1,
        kind: 'star',
        color: '#ffb703',
        scale: 1.22,
        targetScale: 1.22,
        rot: 0.15,
        landmark: true,
      },
    ];

    state.particles = [];
    btnReset.classList.remove('pulse');
  }

  // =========================================================================
  // 3D GEOMETRY: Exact Mobius Strip -> Cut & Unfolded Giant 2-Twist Loop
  // =========================================================================
  const R0 = 1.48;      // Compact Mobius radius (fits neatly inside craft mat)
  const R1 = 3.22;      // Giant unfolded loop radius (>2x! overflows across the desk!)
  const W_FULL = 0.60;  // Half-width of intact Mobius strip (full width = 1.20)
  const W_HALF = W_FULL * 0.5; // Half-width of each half-band (0.30)
  const Y0 = 0.72;      // Elevation of intact Mobius centerline
  const Y1 = 0.92;      // Elevation of giant unfolded centerline

  // Centerline C(t, morph) for t in [0, 4pi)
  function evalCenterline(t, morph) {
    // Intact Mobius double-cover wraps circle twice for t in [0, 4pi)
    const c0x = R0 * Math.sin(t);
    const c0y = Y0;
    const c0z = R0 * Math.cos(t);

    if (morph <= 0.0001) {
      return [c0x, c0y, c0z];
    }

    // Giant unfolded circle wraps once for t in [0, 4pi) -> angle theta = t/2
    const th = t * 0.5;
    const c1x = R1 * Math.sin(th);
    const c1y = Y1 + 0.14 * Math.sin(t);
    const c1z = R1 * Math.cos(th);

    if (morph >= 0.9999) {
      return [c1x, c1y, c1z];
    }

    const s = easeInOutCubic(clamp(morph, 0, 1));
    const arc = Math.sin(Math.PI * s);

    // Elastic unfolding arc: t=2pi arches UP and OVER to the back instead of passing through origin!
    const swingX = 0.72 * R0 * Math.sin(th) * arc;
    const swingY = (0.35 + 0.85 * (1 - Math.cos(th)) * 0.5) * R0 * arc;
    const swingZ = 0.15 * R0 * Math.sin(t) * arc;

    return [
      lerp(c0x, c1x, s) + swingX,
      lerp(c0y, c1y, s) + swingY,
      lerp(c0z, c1z, s) + swingZ,
    ];
  }

  // Exact orthonormal frame { c, tVec, wVec, nVec } on the continuous half-band t in [0, 4pi)
  function evalRibbonFrame(t, morph) {
    const c = evalCenterline(t, morph);

    // Numeric tangent along centerline
    const eps = 0.006;
    const cPrev = evalCenterline(t - eps, morph);
    const cNext = evalCenterline(t + eps, morph);
    const tVec = vNorm(vSub(cNext, cPrev));

    // State 0 width vector: 1 half-twist per 2pi
    const r0 = [Math.sin(t), 0, Math.cos(t)];
    const halfT = t * 0.5;
    const w0 = [
      Math.cos(halfT) * r0[0],
      Math.sin(halfT),
      Math.cos(halfT) * r0[2],
    ];

    // State 1 width vector: 2 full twists (4 half-twists) over the giant circle
    const r1 = [Math.sin(halfT), 0, Math.cos(halfT)];
    const w1 = [
      Math.cos(t) * r1[0],
      Math.sin(t),
      Math.cos(t) * r1[2],
    ];

    let wRaw;
    if (morph <= 0.0001) {
      wRaw = w0;
    } else if (morph >= 0.9999) {
      wRaw = w1;
    } else {
      const s = easeInOutCubic(clamp(morph, 0, 1));
      wRaw = [
        lerp(w0[0], w1[0], s),
        lerp(w0[1], w1[1], s),
        lerp(w0[2], w1[2], s),
      ];
    }

    // Gram-Schmidt orthogonalize against tVec
    const proj = vDot(wRaw, tVec);
    const wVec = vNorm(vSub(wRaw, vScale(tVec, proj)));
    const nVec = vNorm(vCross(wVec, tVec));

    return { c, tVec, wVec, nVec };
  }

  // Evaluate a point on the half-band at (t, etaFrac in [-1, 1])
  // etaFrac = -1 is the cut/centerline edge, etaFrac = +1 is the outer paper boundary!
  function evalStripPoint(t, etaFrac, morph, cutGap) {
    const f = evalRibbonFrame(t, morph);
    const s = easeInOutCubic(clamp(morph, 0, 1));
    // Before unfolding, half-band center sits at +W_HALF along wVec (so etaFrac=-1 hits centerline v=0!)
    // As morph -> 1, the half-band centers right on C1(t) (offset shrinks to 0!)
    // When cut behind the scissors (cutGap > 0), the two halves separate slightly with a flutter!
    const bandOffset = (1 - s) * (W_HALF + cutGap * 0.14);
    const flutter = cutGap > 0 && morph < 0.05
      ? Math.sin(state.time * 12 + t * 3) * 0.025 * cutGap
      : 0;
    const dist = bandOffset + etaFrac * W_HALF;
    const p = vAdd(
      vAdd(f.c, vScale(f.wVec, dist)),
      vScale(f.nVec, flutter)
    );
    return { p, frame: f };
  }

  // Camera & Projection
  let camPos = [0, 3, 7];
  let camRight = [1, 0, 0];
  let camUp = [0, 1, 0];
  let camFwd = [0, 0, -1];
  let focalLen = 900;
  let projCx = 600;
  let projCy = 420;

  function updateCamera() {
    const yaw = state.camYaw;
    const pitch = state.camPitch;
    const dist = state.camDist;

    const lookAt = [0, 0.72, 0];
    camPos = [
      lookAt[0] + dist * Math.sin(yaw) * Math.cos(pitch),
      lookAt[1] + dist * Math.sin(pitch),
      lookAt[2] + dist * Math.cos(yaw) * Math.cos(pitch),
    ];

    camFwd = vNorm(vSub(lookAt, camPos));
    camRight = vNorm(vCross(camFwd, [0, 1, 0]));
    camUp = vCross(camRight, camFwd);

    const minDim = Math.min(W, H);
    focalLen = minDim * 1.18;
    projCx = W * 0.5;
    projCy = H * 0.53;
  }

  function project(p) {
    const rel = vSub(p, camPos);
    const z = vDot(rel, camFwd);
    if (z < 0.15) return null;
    const x = vDot(rel, camRight);
    const y = vDot(rel, camUp);
    const scale = focalLen / z;
    return {
      x: projCx + x * scale,
      y: projCy - y * scale,
      z,
      scale,
    };
  }

  // Project a 3D point onto the desk plane Y = 0.01 along the sunlit window light direction
  function projectShadowToDesk(p) {
    const h = Math.max(0.01, p[1] - 0.01);
    const k = h / Math.max(0.25, LIGHT_DIR[1]);
    return [
      p[0] - LIGHT_DIR[0] * k,
      0.01,
      p[2] - LIGHT_DIR[2] * k,
    ];
  }

  // =========================================================================
  // PAINTING, STICKERS & PARTICLES
  // =========================================================================
  function paintCenterlineAt(carT, crayonIdx) {
    const normT = ((carT % FOUR_PI) + FOUR_PI) % FOUR_PI;
    const segIdx = Math.floor((normT / FOUR_PI) * N_SEG) % N_SEG;
    const partnerIdx = (segIdx + HALF_N) % N_SEG;
    const c = CRAYONS[crayonIdx];
    const rgb = hexToRgb(c.hex);

    const paintData = () => ({
      rgb,
      hex: c.hex,
      light: c.light,
      dark: c.dark,
      wobble: (Math.random() - 0.5) * 0.18,
    });

    if (state.phase === 'giant' || state.phase === 'unfolding') {
      state.segments[segIdx].paintPos = paintData();
      return;
    }

    // On intact Mobius strip:
    // Segment segIdx has normal +n(carT) -> toy is on side +1
    // Partner segment (segIdx + HALF_N) has normal -n(carT) -> toy is on side -1
    const changed = !state.segments[segIdx].paintPos || !state.segments[partnerIdx].paintNeg;
    state.segments[segIdx].paintPos = paintData();
    state.segments[partnerIdx].paintNeg = paintData();
    if (changed && Math.random() < 0.45) {
      sound.playCrayonScribble();
    }
  }

  function getPaintedFraction() {
    let painted = 0;
    const total = N_SEG * 2;
    for (let i = 0; i < N_SEG; i++) {
      if (state.segments[i].paintPos) painted++;
      if (state.segments[i].paintNeg) painted++;
    }
    return painted / total;
  }

  function spawnSparkles(sx, sy, count, colors, speed = 130) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const sp = (0.35 + Math.random() * 0.85) * speed;
      state.particles.push({
        kind: Math.random() < 0.5 ? 'star' : 'dot',
        x: sx,
        y: sy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 35,
        size: 5 + Math.random() * 8,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
        rot: Math.random() * TAU,
        vrot: (Math.random() - 0.5) * 8,
        gravity: 170,
      });
    }
  }

  function spawnConfetti(sx, sy, count, spread = 240) {
    const palette = ['#ff5c8a', '#ffd166', '#3da9fc', '#2ec4b6', '#c77dff', '#fff5e4', '#ff9f59'];
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.4;
      const sp = (0.45 + Math.random() * 0.95) * spread;
      state.particles.push({
        kind: 'confetti',
        x: sx + (Math.random() - 0.5) * 40,
        y: sy + (Math.random() - 0.5) * 30,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 80,
        size: 7 + Math.random() * 8,
        color: palette[Math.floor(Math.random() * palette.length)],
        life: 0,
        maxLife: 1.5 + Math.random() * 1.3,
        rot: Math.random() * TAU,
        vrot: (Math.random() - 0.5) * 11,
        gravity: 190,
        flutter: Math.random() * TAU,
      });
    }
  }

  function spawnPaperSnip(sx, sy) {
    const col = Math.random() < 0.5 ? '#fdf6e8' : CRAYONS[state.selectedCrayon].hex;
    for (let i = 0; i < 3; i++) {
      state.particles.push({
        kind: 'confetti',
        x: sx,
        y: sy,
        vx: (Math.random() - 0.5) * 180,
        vy: -70 - Math.random() * 120,
        size: 5 + Math.random() * 5,
        color: col,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.45,
        rot: Math.random() * TAU,
        vrot: (Math.random() - 0.5) * 14,
        gravity: 340,
        flutter: Math.random() * TAU,
      });
    }
  }

  function startCuttingPhase() {
    if (state.phase === 'cutting' || state.phase === 'unfolding' || state.phase === 'giant') return;
    // Ensure all segments have lovely paint before cutting!
    const fallback = CRAYONS[state.carCrayonIdx];
    const rgb = hexToRgb(fallback.hex);
    for (let i = 0; i < N_SEG; i++) {
      if (!state.segments[i].paintPos) {
        state.segments[i].paintPos = { rgb, hex: fallback.hex, light: fallback.light, dark: fallback.dark, wobble: 0 };
      }
      if (!state.segments[i].paintNeg) {
        state.segments[i].paintNeg = { rgb, hex: fallback.hex, light: fallback.light, dark: fallback.dark, wobble: 0 };
      }
    }
    state.phase = 'cutting';
    state.phaseTime = 0;
    state.cutProgress = 0;
    state.cutApproach = 0;
    state.cutSnipAcc = 0;
    sound.playSnip();
  }

  // =========================================================================
  // UPDATE LOOP
  // =========================================================================
  function update(dt) {
    state.time += dt;
    state.phaseTime += dt;
    state.roundTime += dt;

    // Smooth camera spring
    state.camYaw = lerp(state.camYaw, state.targetYaw, Math.min(1, dt * 6.5));
    state.camPitch = lerp(state.camPitch, state.targetPitch, Math.min(1, dt * 6.5));
    state.camDist = lerp(state.camDist, state.targetCamDist, Math.min(1, dt * 4.5));

    // Gentle camera breathing when not dragging
    if (!state.pointerDown && state.phase === 'giant') {
      state.targetYaw = Math.sin(state.time * 0.25) * 0.16;
    }

    // Update dust motes
    for (const d of state.dustMotes) {
      d.x = (d.x + d.speedX * dt + 1) % 1;
      d.y = (d.y + d.speedY * dt + 0.65) % 0.65;
    }

    // Update toy car hop physics
    if (state.carHop > 0 || state.carHopVel !== 0) {
      state.carHop += state.carHopVel * dt;
      state.carHopVel -= 6.8 * dt;
      if (state.carHop <= 0) {
        state.carHop = 0;
        state.carHopVel = 0;
      }
    }

    // Update stickers pop-in scale
    for (const st of state.stickers) {
      st.scale = lerp(st.scale, st.targetScale, Math.min(1, dt * 11));
    }

    // Decay boost
    state.carBoost = Math.max(0, state.carBoost - dt * 1.45);

    // Phase-specific logic
    if (state.phase === 'mobius') {
      if (state.carFlipPause > 0) {
        state.carFlipPause -= dt;
      } else {
        const speed = state.carBaseSpeed + state.carBoost;
        const prevT = state.carT;
        state.carT += speed * dt;
        state.carTotalDist += speed * dt;

        // Paint intermediate segments smoothly even during fast boosts
        const steps = Math.max(1, Math.ceil((state.carT - prevT) / 0.06));
        for (let k = 1; k <= steps; k++) {
          const sampleT = lerp(prevT, state.carT, k / steps);
          paintCenterlineAt(sampleT, state.carCrayonIdx);
        }

        // Celebrate the 1st-lap Mobius UPSIDE-DOWN flip at carT = 2pi!
        if (!state.carFlipCelebrated && state.carT >= TAU) {
          state.carFlipCelebrated = true;
          state.carFlipPause = 1.25;
          state.carHopVel = 1.8;
          // Switch crayon color automatically for Lap 2 so the "other side" contrast pops visually!
          state.carCrayonIdx = (state.carCrayonIdx + 1) % CRAYONS.length;
          state.selectedCrayon = state.carCrayonIdx;
          sound.playFlipSurprise();
          spawnSparkles(state.carScreenPos.x, state.carScreenPos.y, 18, ['#ffd166', '#ff5c8a', '#3da9fc', '#ffffff'], 165);
        }

        // Celebrate finishing Lap 2 (back right-side up!)
        if (!state.carLap2Celebrated && state.carT >= FOUR_PI - 0.12) {
          state.carLap2Celebrated = true;
          state.carHopVel = 2.0;
          sound.playLapComplete();
          spawnSparkles(state.carScreenPos.x, state.carScreenPos.y, 22, ['#ffd166', '#ff5c8a', '#2ec4b6', '#ffffff'], 180);
        }
      }

      // Check readiness for the Big Change (both sides painted OR safety timer at 30s!)
      const paintedFrac = getPaintedFraction();
      if (paintedFrac >= 0.92 || state.roundTime >= 30.0) {
        state.phase = 'ready';
        state.phaseTime = 0;
        sound.playLapComplete();
      }
    } else if (state.phase === 'ready') {
      // Toy keeps cruising joyfully while scissors wiggle eagerly on the desk
      const speed = state.carBaseSpeed * 0.9 + state.carBoost;
      const prevT = state.carT;
      state.carT += speed * dt;
      const steps = Math.max(1, Math.ceil((state.carT - prevT) / 0.08));
      for (let k = 1; k <= steps; k++) {
        paintCenterlineAt(lerp(prevT, state.carT, k / steps), state.carCrayonIdx);
      }

      // Auto-trigger safety net! Guarantees Big Change completes around ~40s even untouched!
      if (state.phaseTime >= 3.4) {
        startCuttingPhase();
      }
    } else if (state.phase === 'cutting') {
      // Move toy car safely onto outer half-band so scissors cut cleanly down the middle
      state.carEtaOffset = lerp(state.carEtaOffset, 0.55, Math.min(1, dt * 6));
      state.carT += 0.28 * dt;

      if (state.cutApproach < 1) {
        state.cutApproach = Math.min(1, state.cutApproach + dt / 0.55);
      } else {
        const cutSpeed = 1 / 4.0; // 4.0 seconds to zip all the way around!
        state.cutProgress = Math.min(1, state.cutProgress + cutSpeed * dt);
        state.cutSnipAcc += dt;
        if (state.cutSnipAcc >= 0.18) {
          state.cutSnipAcc = 0;
          sound.playSnip();
          // Spawn little paper snippets right at the scissor blade!
          const cutU = state.cutProgress * TAU;
          const pt = evalStripPoint(cutU, -1, 0, 0);
          const sc = project(pt.p);
          if (sc) spawnPaperSnip(sc.x, sc.y);
        }

        if (state.cutProgress >= 1) {
          // Final SNIP -> LAUNCH THE BIG UNFOLDING!!
          state.phase = 'unfolding';
          state.phaseTime = 0;
          state.targetCamDist = 8.2;
          state.targetPitch = 0.45;
          state.targetYaw = 0.0;
          sound.playUnfoldFanfare();
          spawnConfetti(W * 0.5, H * 0.46, 64, 360);
        }
      }
    } else if (state.phase === 'unfolding') {
      const unfoldDur = 2.0;
      const raw = clamp(state.phaseTime / unfoldDur, 0, 1);
      // Smooth elastic spring open!
      state.morph = clamp(raw < 0.85 ? easeInOutCubic(raw / 0.85) : 1 + Math.sin(((raw - 0.85) / 0.15) * Math.PI) * 0.04, 0, 1.05);
      state.carEtaOffset = lerp(state.carEtaOffset, 0, Math.min(1, dt * 5));
      state.carT += 0.6 * dt;

      if (raw >= 1) {
        state.morph = 1;
        state.phase = 'giant';
        state.phaseTime = 0;
        state.carHopVel = 2.4;
        spawnConfetti(W * 0.5, H * 0.36, 40, 290);
      }
    } else if (state.phase === 'giant') {
      state.morph = 1;
      state.carEtaOffset = 0;
      const speed = 1.05 + state.carBoost * 1.4;
      state.carT = (state.carT + speed * dt) % FOUR_PI;

      // Gentle celebration confetti occasionally
      if (state.phaseTime > 3.5) {
        btnReset.classList.add('pulse');
      }
    }

    // Update particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        state.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      if (p.kind === 'confetti') {
        p.vx *= 1 - 0.8 * dt;
        p.x += (p.vx + Math.sin(state.time * 7 + p.flutter) * 35) * dt;
      } else {
        p.x += p.vx * dt;
      }
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
    }
  }

  // =========================================================================
  // DRAWING: KIDS' ROOM BACKDROP & REALISTIC DESK PROPS (ZERO TEXT!)
  // =========================================================================
  function drawKidsRoom() {
    const deskY = H * 0.34;

    // 1. Warm sunlit bedroom wall
    const wallGrad = ctx.createLinearGradient(0, 0, W, deskY);
    wallGrad.addColorStop(0, '#fff4e1');
    wallGrad.addColorStop(0.55, '#fae6d3');
    wallGrad.addColorStop(1, '#f2d6c0');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, W, deskY + 4);

    // Subtle soft wallpaper dots (cozy kids' room texture, zero text!)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    const dotStep = 48;
    for (let gx = 24; gx < W; gx += dotStep) {
      for (let gy = 22; gy < deskY - 12; gy += dotStep) {
        const off = ((Math.floor(gy / dotStep) % 2) * dotStep) / 2;
        ctx.beginPath();
        ctx.arc(gx + off, gy, 3.2, 0, TAU);
        ctx.fill();
      }
    }

    // 2. Wooden-framed sunlit window on upper-left
    const winX = W * 0.03;
    const winY = H * 0.02;
    const winW = W * 0.21;
    const winH = deskY - H * 0.04;

    // Sky outside window
    const skyGrad = ctx.createLinearGradient(winX, winY, winX, winY + winH);
    skyGrad.addColorStop(0, '#bfe6ff');
    skyGrad.addColorStop(0.65, '#e8f6ff');
    skyGrad.addColorStop(1, '#fff6d8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(winX, winY, winW, winH);

    // Soft puffy cloud outside
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.beginPath();
    ctx.arc(winX + winW * 0.42, winY + winH * 0.38, winW * 0.13, 0, TAU);
    ctx.arc(winX + winW * 0.54, winY + winH * 0.34, winW * 0.16, 0, TAU);
    ctx.arc(winX + winW * 0.67, winY + winH * 0.4, winW * 0.12, 0, TAU);
    ctx.fill();

    // Window wooden mullions
    ctx.strokeStyle = '#fff9f0';
    ctx.lineWidth = 10;
    ctx.strokeRect(winX, winY, winW, winH);
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(winX + winW * 0.5, winY);
    ctx.lineTo(winX + winW * 0.5, winY + winH);
    ctx.moveTo(winX, winY + winH * 0.54);
    ctx.lineTo(winX + winW, winY + winH * 0.54);
    ctx.stroke();

    // Gently swaying pastel curtain on the left side of the window
    const sway = Math.sin(state.time * 0.9) * 7;
    ctx.fillStyle = 'rgba(255, 222, 229, 0.92)';
    ctx.beginPath();
    ctx.moveTo(winX - 10, 0);
    ctx.lineTo(winX + winW * 0.34, 0);
    ctx.quadraticCurveTo(winX + winW * 0.24 + sway, winH * 0.55, winX + winW * 0.31 + sway * 1.4, deskY);
    ctx.lineTo(winX - 10, deskY);
    ctx.closePath();
    ctx.fill();
    // Curtain folds
    ctx.strokeStyle = 'rgba(232, 175, 188, 0.55)';
    ctx.lineWidth = 3;
    for (let f = 1; f <= 3; f++) {
      ctx.beginPath();
      ctx.moveTo(winX + winW * 0.08 * f, 0);
      ctx.quadraticCurveTo(winX + winW * 0.06 * f + sway * 0.8, winH * 0.55, winX + winW * 0.08 * f + sway, deskY);
      ctx.stroke();
    }

    // 3. Low birch-wood kids' shelf in background right-center (real toys, ZERO text!)
    const shelfX = W * 0.58;
    const shelfY = deskY - H * 0.11;
    const shelfW = W * 0.34;
    const shelfH = H * 0.11;

    ctx.fillStyle = '#e6c39c';
    ctx.fillRect(shelfX, shelfY, shelfW, shelfH);
    ctx.fillStyle = '#d4aa7d';
    ctx.fillRect(shelfX - 8, shelfY - 9, shelfW + 16, 12);
    // Shelf cubby shadow
    ctx.fillStyle = 'rgba(130, 88, 52, 0.16)';
    ctx.fillRect(shelfX + 12, shelfY + 8, shelfW * 0.45, shelfH - 12);
    ctx.fillRect(shelfX + shelfW * 0.52, shelfY + 8, shelfW * 0.44, shelfH - 12);

    // Real toys on top of the shelf:
    // a) Colorful wooden building blocks (no letters!)
    const bx = shelfX + 26;
    const by = shelfY - 9;
    ctx.fillStyle = '#f28482';
    ctx.fillRect(bx, by - 28, 28, 28);
    ctx.fillStyle = '#84a59d';
    ctx.fillRect(bx + 32, by - 28, 28, 28);
    ctx.fillStyle = '#f6bd60';
    ctx.beginPath();
    ctx.moveTo(bx + 10, by - 28);
    ctx.lineTo(bx + 30, by - 56);
    ctx.lineTo(bx + 50, by - 28);
    ctx.closePath();
    ctx.fill();

    // b) Stack of colorful picture books (shape motifs only, ZERO text!)
    const bookX = shelfX + shelfW * 0.34;
    const bookColors = ['#ff8fab', '#74c0fc', '#ffd166', '#69db7c', '#b197fc'];
    bookColors.forEach((col, i) => {
      const bw = 16;
      const bh = 52 + (i % 3) * 9;
      ctx.fillStyle = col;
      ctx.fillRect(bookX + i * 18, by - bh, bw, bh);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(bookX + i * 18 + 3, by - bh + 9, bw - 6, 5);
      ctx.beginPath();
      ctx.arc(bookX + i * 18 + bw / 2, by - 14, 3.5, 0, TAU);
      ctx.fill();
    });

    // c) Soft plush bunny sitting quietly on the right of the shelf
    const bunX = shelfX + shelfW * 0.78;
    const bunY = by;
    // Bunny ears
    ctx.fillStyle = '#fff5ea';
    ctx.beginPath();
    ctx.ellipse(bunX - 11, bunY - 68, 7, 22, -0.18, 0, TAU);
    ctx.ellipse(bunX + 11, bunY - 66, 7, 22, 0.22, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffc8d6';
    ctx.beginPath();
    ctx.ellipse(bunX - 11, bunY - 67, 3.5, 14, -0.18, 0, TAU);
    ctx.ellipse(bunX + 11, bunY - 65, 3.5, 14, 0.22, 0, TAU);
    ctx.fill();
    // Bunny body & head
    ctx.fillStyle = '#fff5ea';
    ctx.beginPath();
    ctx.ellipse(bunX, bunY - 18, 22, 20, 0, 0, TAU);
    ctx.arc(bunX, bunY - 42, 18, 0, TAU);
    ctx.fill();
    // Cute rose scarf/ribbon
    ctx.fillStyle = '#ff8fab';
    ctx.fillRect(bunX - 13, bunY - 29, 26, 6);
    // Tiny eyes & nose
    ctx.fillStyle = '#5a3d31';
    ctx.beginPath();
    ctx.arc(bunX - 6, bunY - 44, 2.2, 0, TAU);
    ctx.arc(bunX + 6, bunY - 44, 2.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ff9ebb';
    ctx.beginPath();
    ctx.arc(bunX, bunY - 40, 2.5, 0, TAU);
    ctx.fill();

    // 4. Warm sunlit honey-oak wooden play desk
    const deskGrad = ctx.createLinearGradient(0, deskY, 0, H);
    deskGrad.addColorStop(0, '#e3be92');
    deskGrad.addColorStop(0.28, '#d9af7e');
    deskGrad.addColorStop(1, '#c59561');
    ctx.fillStyle = deskGrad;
    ctx.fillRect(0, deskY, W, H - deskY);

    // Desk top back edge highlight
    ctx.fillStyle = '#f2d8b6';
    ctx.fillRect(0, deskY, W, 5);
    ctx.fillStyle = 'rgba(105, 68, 36, 0.16)';
    ctx.fillRect(0, deskY - 2, W, 3);

    // Realistic gentle wood grain lines across desk
    ctx.strokeStyle = 'rgba(130, 82, 42, 0.08)';
    ctx.lineWidth = 2;
    for (let gy = deskY + 24; gy < H; gy += 28) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let gx = 0; gx <= W; gx += 120) {
        ctx.lineTo(gx, gy + Math.sin(gx * 0.008 + gy * 0.05) * 4);
      }
      ctx.stroke();
    }

    // 5. Perspective Mint Craft Mat sitting right under the 3D Mobius strip (grid lines only, zero numbers!)
    drawCraftMat();

    // 6. Warm diagonal sunbeam from the window + floating golden dust motes
    ctx.save();
    const beamGrad = ctx.createLinearGradient(winX, winY, W * 0.58, H * 0.85);
    beamGrad.addColorStop(0, 'rgba(255, 250, 224, 0.24)');
    beamGrad.addColorStop(0.55, 'rgba(255, 245, 210, 0.09)');
    beamGrad.addColorStop(1, 'rgba(255, 245, 210, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(winX, winY);
    ctx.lineTo(winX + winW, winY);
    ctx.lineTo(W * 0.72, H);
    ctx.lineTo(W * 0.15, H);
    ctx.closePath();
    ctx.fill();

    // Dust motes twinkling in the sunbeam
    for (const d of state.dustMotes) {
      const mx = d.x * W * 0.65;
      const my = d.y * H;
      const alpha = 0.22 + 0.28 * Math.sin(state.time * 1.8 + d.phase);
      ctx.fillStyle = `rgba(255, 250, 225, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(mx, my, d.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCraftMat() {
    // 3D rectangle on the desk plane Y = 0!
    const matW = 3.55;
    const matD = 2.55;
    const corners = [
      project([-matW, 0, -matD]),
      project([matW, 0, -matD]),
      project([matW, 0, matD]),
      project([-matW, 0, matD]),
    ];
    if (corners.some((c) => !c)) return;

    // Soft mat drop shadow
    ctx.save();
    ctx.fillStyle = 'rgba(92, 58, 30, 0.16)';
    ctx.beginPath();
    ctx.moveTo(corners[0].x + 4, corners[0].y + 7);
    ctx.lineTo(corners[1].x + 6, corners[1].y + 7);
    ctx.lineTo(corners[2].x + 8, corners[2].y + 9);
    ctx.lineTo(corners[3].x + 4, corners[3].y + 9);
    ctx.closePath();
    ctx.fill();

    // Mat base fill (real soft mint cutting mat)
    const matGrad = ctx.createLinearGradient(corners[0].x, corners[0].y, corners[2].x, corners[2].y);
    matGrad.addColorStop(0, '#c6e8da');
    matGrad.addColorStop(0.5, '#b6dfd0');
    matGrad.addColorStop(1, '#a3d3c2');
    ctx.fillStyle = matGrad;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[1].x, corners[1].y);
    ctx.lineTo(corners[2].x, corners[2].y);
    ctx.lineTo(corners[3].x, corners[3].y);
    ctx.closePath();
    ctx.fill();

    // Crisp subtle white mat border & grid (ZERO numbers!)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 1.5;
    for (let gx = -3; gx <= 3; gx++) {
      const a = project([gx * 1.05, 0.002, -matD + 0.18]);
      const b = project([gx * 1.05, 0.002, matD - 0.18]);
      if (a && b) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    for (let gz = -2; gz <= 2; gz++) {
      const a = project([-matW + 0.2, 0.002, gz * 1.05]);
      const b = project([matW - 0.2, 0.002, gz * 1.05]);
      if (a && b) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[1].x, corners[1].y);
    ctx.lineTo(corners[2].x, corners[2].y);
    ctx.lineTo(corners[3].x, corners[3].y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // Real wax crayons resting in a cute wooden tray on the bottom-left of the desk!
  function drawDeskCrayons() {
    const baseX = Math.max(26, W * 0.025);
    const baseY = H - 108;
    const spacing = Math.min(54, W * 0.046);
    const trayW = CRAYONS.length * spacing + 26;

    // Wooden crayon tray
    ctx.save();
    ctx.fillStyle = 'rgba(84, 52, 28, 0.22)';
    roundRect(ctx, baseX - 6, baseY + 18, trayW + 10, 74, 18);
    ctx.fill();

    const trayGrad = ctx.createLinearGradient(baseX, baseY, baseX, baseY + 86);
    trayGrad.addColorStop(0, '#f0cda4');
    trayGrad.addColorStop(1, '#d8a876');
    ctx.fillStyle = trayGrad;
    roundRect(ctx, baseX - 10, baseY + 12, trayW + 10, 72, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 245, 232, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();

    state.crayonRects = [];
    CRAYONS.forEach((c, idx) => {
      const selected = state.selectedCrayon === idx;
      const cx = baseX + 24 + idx * spacing;
      const lift = selected ? -20 : 0;
      const cy = baseY + lift;

      state.crayonRects.push({ x: cx - 22, y: cy - 34, w: 44, h: 112, idx });

      // Shadow
      ctx.fillStyle = 'rgba(70, 44, 22, 0.2)';
      roundRect(ctx, cx - 12, baseY + 6, 26, 70, 8);
      ctx.fill();

      // Crayon wax tip (conical)
      ctx.fillStyle = c.hex;
      ctx.beginPath();
      ctx.moveTo(cx - 11, cy + 4);
      ctx.lineTo(cx - 5, cy - 22);
      ctx.lineTo(cx + 5, cy - 22);
      ctx.lineTo(cx + 11, cy + 4);
      ctx.closePath();
      ctx.fill();
      // Highlight on tip
      ctx.fillStyle = c.light;
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 3);
      ctx.lineTo(cx - 3, cy - 20);
      ctx.lineTo(cx + 1, cy - 20);
      ctx.lineTo(cx - 2, cy + 3);
      ctx.closePath();
      ctx.fill();

      // Crayon body
      ctx.fillStyle = c.hex;
      roundRect(ctx, cx - 12, cy + 2, 24, 70, 6);
      ctx.fill();

      // Paper wrapper (pure stripes, ZERO text!)
      ctx.fillStyle = c.wrap;
      ctx.fillRect(cx - 12, cy + 14, 24, 46);
      ctx.fillStyle = c.dark;
      ctx.fillRect(cx - 12, cy + 18, 24, 4);
      ctx.fillRect(cx - 12, cy + 52, 24, 4);
      // Cute wavy stripe in middle of wrapper
      ctx.strokeStyle = c.hex;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy + 37);
      ctx.quadraticCurveTo(cx - 5, cy + 31, cx, cy + 37);
      ctx.quadraticCurveTo(cx + 5, cy + 43, cx + 10, cy + 37);
      ctx.stroke();

      // Selection soft halo
      if (selected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.5;
        roundRect(ctx, cx - 16, cy - 26, 32, 102, 12);
        ctx.stroke();
      }
    });
    ctx.restore();
  }

  // Glossy craft sticker sheet on the right-middle of the desk
  function drawStickerSheet() {
    const sheetW = 68;
    const sheetH = 196;
    const sx = W - sheetW - Math.max(20, W * 0.02);
    const sy = H * 0.44 - sheetH * 0.5;

    ctx.save();
    // Sheet shadow
    ctx.fillStyle = 'rgba(84, 52, 28, 0.18)';
    roundRect(ctx, sx + 4, sy + 6, sheetW, sheetH, 16);
    ctx.fill();

    // Glossy white backing paper
    ctx.fillStyle = '#fffdf8';
    roundRect(ctx, sx, sy, sheetW, sheetH, 16);
    ctx.fill();
    ctx.strokeStyle = '#ecdcc9';
    ctx.lineWidth = 2;
    ctx.stroke();

    state.stickerRects = [];
    const colors = ['#ffb703', '#ff5c8a', '#3da9fc'];
    STICKER_KINDS.forEach((kind, i) => {
      const cx = sx + sheetW * 0.5;
      const cy = sy + 36 + i * 62;
      const selected = state.selectedSticker === i;

      state.stickerRects.push({ x: cx - 28, y: cy - 28, w: 56, h: 56, idx: i });

      if (selected) {
        ctx.fillStyle = 'rgba(255, 214, 102, 0.34)';
        ctx.beginPath();
        ctx.arc(cx, cy, 26, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#ffb703';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      drawStickerShape(ctx, kind, cx, cy, selected ? 20 : 17, colors[i], 0);
    });
    ctx.restore();
  }

  // Chunky pastel-yellow child-safe craft scissors resting on the bottom-right of the desk!
  function drawDeskScissors() {
    // Hidden from desk while flying/cutting in 3D!
    if (state.phase === 'cutting' && state.cutApproach > 0.05) return;

    const cx = W - Math.max(92, W * 0.088);
    const cy = H - 96;
    state.scissorsRect = { x: cx, y: cy, r: 74 };

    const ready = state.phase === 'ready';
    const wiggle = ready ? Math.sin(state.time * 10) * 0.16 : 0;
    const hop = ready ? Math.abs(Math.sin(state.time * 5)) * 12 : 0;
    const openAmt = ready ? 0.28 + Math.abs(Math.sin(state.time * 7)) * 0.35 : 0.18;

    ctx.save();
    ctx.translate(cx, cy - hop);

    // Inviting golden sparkle glow when ready to cut!
    if (ready) {
      const glowR = 66 + Math.sin(state.time * 6) * 8;
      const glow = ctx.createRadialGradient(0, 0, 12, 0, 0, glowR);
      glow.addColorStop(0, 'rgba(255, 224, 102, 0.65)');
      glow.addColorStop(0.6, 'rgba(255, 198, 70, 0.25)');
      glow.addColorStop(1, 'rgba(255, 198, 70, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, TAU);
      ctx.fill();

      // Orbiting little sparkle dots
      for (let i = 0; i < 4; i++) {
        const a = state.time * 2.4 + (i * TAU) / 4;
        drawStickerShape(ctx, 'star', Math.cos(a) * 56, Math.sin(a) * 46, 8, '#ffd166', a);
      }
    }

    // Shadow on wooden desk
    ctx.save();
    ctx.translate(5, 14 + hop);
    ctx.scale(1, 0.42);
    ctx.fillStyle = 'rgba(72, 44, 20, 0.22)';
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.rotate(-0.45 + wiggle);
    drawScissorsGraphic(ctx, 1.24, openAmt);
    ctx.restore();
  }

  function drawScissorsGraphic(c, scale, openAmt) {
    c.save();
    c.scale(scale, scale);

    // Upper blade + handle
    c.save();
    c.rotate(-openAmt);
    // Brushed steel blade (rounded safe child tip!)
    c.fillStyle = '#dce4ec';
    c.strokeStyle = '#8b99a8';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-4, -5);
    c.lineTo(44, -9);
    c.quadraticCurveTo(56, -7, 54, 1);
    c.lineTo(-4, 3);
    c.closePath();
    c.fill();
    c.stroke();
    // Yellow plastic handle loop
    c.strokeStyle = '#ffb703';
    c.lineWidth = 10;
    c.beginPath();
    c.ellipse(-28, -14, 21, 13, -0.25, 0, TAU);
    c.stroke();
    c.strokeStyle = '#ffe082';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(-29, -16, 17, 9, -0.25, -Math.PI * 0.8, 0);
    c.stroke();
    c.restore();

    // Lower blade + handle
    c.save();
    c.rotate(openAmt);
    c.fillStyle = '#edf2f7';
    c.strokeStyle = '#8b99a8';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(-4, -3);
    c.lineTo(54, -1);
    c.quadraticCurveTo(56, 7, 44, 9);
    c.lineTo(-4, 5);
    c.closePath();
    c.fill();
    c.stroke();
    // Yellow plastic handle loop
    c.strokeStyle = '#f5a600';
    c.lineWidth = 10;
    c.beginPath();
    c.ellipse(-28, 14, 21, 13, 0.25, 0, TAU);
    c.stroke();
    c.strokeStyle = '#ffe082';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(-29, 12, 17, 9, 0.25, -Math.PI * 0.7, 0);
    c.stroke();
    c.restore();

    // Center pivot screw (cute glossy silver dot)
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#7f8c9a';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 5.5, 0, TAU);
    c.fill();
    c.stroke();

    c.restore();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function drawStickerShape(c, kind, x, y, r, color, rot = 0) {
    c.save();
    c.translate(x, y);
    c.rotate(rot);

    // Subtle white sticker border
    c.lineJoin = 'round';
    c.lineCap = 'round';

    if (kind === 'star') {
      const drawStarPath = (rad) => {
        c.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const dist = i % 2 === 0 ? rad : rad * 0.46;
          const px = Math.cos(a) * dist;
          const py = Math.sin(a) * dist;
          if (i === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.closePath();
      };
      drawStarPath(r * 1.15);
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.fill();
      drawStarPath(r);
      c.fillStyle = color;
      c.fill();
      // Glossy highlight dot
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.beginPath();
      c.arc(-r * 0.2, -r * 0.22, r * 0.18, 0, TAU);
      c.fill();
    } else if (kind === 'heart') {
      const drawHeartPath = (rad) => {
        c.beginPath();
        c.moveTo(0, rad * 0.82);
        c.bezierCurveTo(-rad * 1.25, rad * 0.1, -rad * 1.1, -rad * 0.95, 0, -rad * 0.35);
        c.bezierCurveTo(rad * 1.1, -rad * 0.95, rad * 1.25, rad * 0.1, 0, rad * 0.82);
        c.closePath();
      };
      drawHeartPath(r * 1.14);
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.fill();
      drawHeartPath(r);
      c.fillStyle = color;
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.48)';
      c.beginPath();
      c.ellipse(-r * 0.36, -r * 0.25, r * 0.22, r * 0.13, -0.5, 0, TAU);
      c.fill();
    } else {
      // Daisy flower
      c.fillStyle = 'rgba(255,255,255,0.94)';
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        c.beginPath();
        c.arc(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56, r * 0.5, 0, TAU);
        c.fill();
      }
      c.fillStyle = color;
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        c.beginPath();
        c.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.38, 0, TAU);
        c.fill();
      }
      c.fillStyle = '#ffe066';
      c.beginPath();
      c.arc(0, 0, r * 0.34, 0, TAU);
      c.fill();
    }
    c.restore();
  }

  // =========================================================================
  // DRAWING: 3D RIBBON, SHADOW, STICKERS, WOODEN TOY CAR & FLYING SCISSORS
  // =========================================================================
  function getSegCutGap(segIdx) {
    if (state.phase === 'mobius' || state.phase === 'ready') return 0;
    if (state.phase === 'unfolding' || state.phase === 'giant') return 1;
    // During cutting: open smoothly like a real slit behind the scissors,
    // tapering gently at both ends until the final snip completes!
    const uFrac = (segIdx % HALF_N) / HALF_N;
    if (uFrac > state.cutProgress) return 0;
    const distFromTip = clamp((state.cutProgress - uFrac) * 7.5, 0, 1);
    const startRelease = clamp((state.cutProgress - 0.88) / 0.12, 0, 1);
    const distFromStart = Math.max(startRelease, clamp(uFrac * 7.5, 0, 1));
    return distFromTip * distFromStart;
  }

  function drawRibbonDropShadow() {
    // Project ribbon onto the desk plane Y = 0.01 along window light for realistic grounding!
    ctx.save();
    ctx.fillStyle = 'rgba(54, 42, 30, 0.14)';
    for (let i = 0; i < N_SEG; i++) {
      const t0 = (i / N_SEG) * FOUR_PI;
      const t1 = ((i + 1) / N_SEG) * FOUR_PI;
      const gap = getSegCutGap(i);
      const p00 = project(projectShadowToDesk(evalStripPoint(t0, -1, state.morph, gap).p));
      const p01 = project(projectShadowToDesk(evalStripPoint(t0, 1, state.morph, gap).p));
      const p11 = project(projectShadowToDesk(evalStripPoint(t1, 1, state.morph, gap).p));
      const p10 = project(projectShadowToDesk(evalStripPoint(t1, -1, state.morph, gap).p));
      if (!p00 || !p01 || !p11 || !p10) continue;

      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p01.x, p01.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function render3DScene() {
    drawRibbonDropShadow();

    const drawList = [];
    state.ribbonHitCache = [];

    // 1. Build all 3D ribbon quads
    for (let i = 0; i < N_SEG; i++) {
      const t0 = (i / N_SEG) * FOUR_PI;
      const t1 = ((i + 1) / N_SEG) * FOUR_PI;
      const tMid = (t0 + t1) * 0.5;
      const gap0 = getSegCutGap(i);
      const gap1 = getSegCutGap((i + 1) % N_SEG);

      const s00 = evalStripPoint(t0, -1, state.morph, gap0);
      const s01 = evalStripPoint(t0, 1, state.morph, gap0);
      const s11 = evalStripPoint(t1, 1, state.morph, gap1);
      const s10 = evalStripPoint(t1, -1, state.morph, gap1);

      const p00 = project(s00.p);
      const p01 = project(s01.p);
      const p11 = project(s11.p);
      const p10 = project(s10.p);
      if (!p00 || !p01 || !p11 || !p10) continue;

      const center3D = vScale(vAdd(vAdd(s00.p, s01.p), vAdd(s11.p, s10.p)), 0.25);
      const frameMid = evalRibbonFrame(tMid, state.morph);

      // Determine which side (+1 or -1) is facing the camera!
      const toCam = vNorm(vSub(camPos, center3D));
      const facingDot = vDot(frameMid.nVec, toCam);
      const visibleSide = facingDot >= 0 ? 1 : -1;
      const litNormal = visibleSide === 1 ? frameMid.nVec : vScale(frameMid.nVec, -1);

      // Soft warm sunlit paper shading
      const ndl = vDot(litNormal, LIGHT_DIR);
      const diffuse = clamp(ndl * 0.5 + 0.5, 0, 1);
      const bounce = clamp((-litNormal[1] * 0.5 + 0.5) * 0.14, 0, 0.14);
      const lightFactor = 0.64 + diffuse * 0.36 + bounce;

      const avgZ = (p00.z + p01.z + p11.z + p10.z) * 0.25;
      const seg = state.segments[i];
      const paintVis = visibleSide === 1 ? seg.paintPos : seg.paintNeg;
      const paintOpp = visibleSide === 1 ? seg.paintNeg : seg.paintPos;

      // Masking tape seam sits at t ~ 0 (i=0,1,119) AND t ~ 2pi (i=59,60,61)
      // When cut & unfolded, the single piece of tape splits cleanly into two opposite halves!
      const isTape = i <= 1 || i === N_SEG - 1 || (i >= HALF_N - 1 && i <= HALF_N + 1);

      // Store screen hit quad for responsive tap/drag painting & sticker stamping
      state.ribbonHitCache.push({
        i,
        tMid,
        side: visibleSide,
        z: avgZ,
        pts: [p00, p01, p11, p10],
      });

      drawList.push({
        z: avgZ,
        kind: 'quad',
        i,
        p00,
        p01,
        p11,
        p10,
        lightFactor,
        paintVis,
        paintOpp,
        isTape,
        gap: gap0,
        visibleSide,
      });
    }

    // 2. Add stickers attached to the 3D paper surface
    for (const st of state.stickers) {
      const segIdx = Math.floor((((st.t % FOUR_PI) + FOUR_PI) % FOUR_PI) / FOUR_PI * N_SEG) % N_SEG;
      const gap = getSegCutGap(segIdx);
      const sp = evalStripPoint(st.t, st.etaFrac, state.morph, gap);
      const f = sp.frame;

      // Offset slightly off the paper along its sticker side so it sorts cleanly in front of its quad!
      const surfN = vScale(f.nVec, st.side);
      const pos3D = vAdd(sp.p, vScale(surfN, 0.025));
      const toCam = vNorm(vSub(camPos, pos3D));
      const dot = vDot(surfN, toCam);
      if (dot <= 0.06) continue; // Sticker is on the hidden back side of the paper!

      const pCenter = project(pos3D);
      const pT = project(vAdd(pos3D, vScale(f.tVec, 0.16)));
      const pW = project(vAdd(pos3D, vScale(f.wVec, 0.16)));
      if (!pCenter || !pT || !pW) continue;

      drawList.push({
        z: pCenter.z - 0.03,
        kind: 'sticker',
        st,
        pCenter,
        dxT: pT.x - pCenter.x,
        dyT: pT.y - pCenter.y,
        dxW: pW.x - pCenter.x,
        dyW: pW.y - pCenter.y,
      });
    }

    // 3. Add the Hero Wooden Toy Car + Teddy Bear with Tall Yellow Hat!
    const toyDraw = buildToyCarDrawItem();
    if (toyDraw) drawList.push(toyDraw);

    // 4. Add animated 3D Craft Scissors during the cut!
    if (state.phase === 'cutting') {
      const scDraw = buildCuttingScissorsDrawItem();
      if (scDraw) drawList.push(scDraw);
    }

    // Painter's algorithm: farthest first!
    drawList.sort((a, b) => b.z - a.z);

    // Draw everything in exact 3D depth order
    for (const item of drawList) {
      if (item.kind === 'quad') {
        drawRibbonQuad(item);
      } else if (item.kind === 'sticker') {
        draw3DSticker(item);
      } else if (item.kind === 'toy') {
        drawToyCar3D(item);
      } else if (item.kind === 'scissors') {
        drawCuttingScissors3D(item);
      }
    }
  }

  function drawRibbonQuad(q) {
    const { p00, p01, p11, p10, lightFactor, paintVis, paintOpp, isTape, i, gap } = q;

    // Slight paper translucency: opposite-side crayon bleeds very subtly (13%) through sunlit cream paper!
    let baseRgb = PAPER_BASE_RGB;
    if (!paintVis && paintOpp) {
      baseRgb = [
        lerp(PAPER_BASE_RGB[0], paintOpp.rgb[0], 0.14),
        lerp(PAPER_BASE_RGB[1], paintOpp.rgb[1], 0.14),
        lerp(PAPER_BASE_RGB[2], paintOpp.rgb[2], 0.14),
      ];
    }

    const fillStyle = shadeRgb(baseRgb, lightFactor);

    // Base cream craft paper quad (stroke slightly with same fill to prevent subpixel cracks!)
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y);
    ctx.lineTo(p01.x, p01.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.lineTo(p10.x, p10.y);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.strokeStyle = fillStyle;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Lush waxy crayon stripe along the inner/center portion of this half-band!
    // Use continuous per-vertex organic width so adjacent segments meet seamlessly with zero stair-step!
    if (paintVis) {
      const bandBase = state.morph > 0.5 ? 0.58 : 0.50;
      const wStart = clamp(bandBase + Math.sin(i * 1.35) * 0.035, 0.36, 0.72);
      const wEnd = clamp(bandBase + Math.sin(((i + 1) % N_SEG) * 1.35) * 0.035, 0.36, 0.72);
      const q01x = lerp(p00.x, p01.x, wStart);
      const q01y = lerp(p00.y, p01.y, wStart);
      const q11x = lerp(p10.x, p11.x, wEnd);
      const q11y = lerp(p10.y, p11.y, wEnd);

      const crayonFill = shadeRgb(paintVis.rgb, clamp(lightFactor * 1.06, 0.55, 1.12));
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(q01x, q01y);
      ctx.lineTo(q11x, q11y);
      ctx.lineTo(p10.x, p10.y);
      ctx.closePath();
      ctx.fillStyle = crayonFill;
      ctx.fill();
      ctx.strokeStyle = crayonFill;
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Subtle waxy highlight streak
      const h0x = lerp(p00.x, p01.x, wStart * 0.54);
      const h0y = lerp(p00.y, p01.y, wStart * 0.54);
      const h1x = lerp(p10.x, p11.x, wEnd * 0.54);
      const h1y = lerp(p10.y, p11.y, wEnd * 0.54);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(h0x, h0y);
      ctx.lineTo(h1x, h1y);
      ctx.stroke();
    }

    // Striped red-and-cream masking tape seam!
    if (isTape) {
      const stripeColor = (i % 2 === 0)
        ? shadeRgb([244, 108, 114], lightFactor)
        : shadeRgb([255, 245, 232], lightFactor);
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p01.x, p01.y);
      ctx.lineTo(p11.x, p11.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.closePath();
      ctx.fillStyle = stripeColor;
      ctx.fill();
    }

    // Shimmering dashed scissor-cut guide line along the center edge when ready/cutting!
    if ((state.phase === 'ready' || (state.phase === 'cutting' && gap < 0.1)) && (i % 2 === 0)) {
      const pulse = 0.55 + 0.45 * Math.sin(state.time * 8 - i * 0.35);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.75 * pulse).toFixed(2)})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.stroke();
    }

    // Crisp outer paper boundary edge (the single continuous edge of the Mobius strip!)
    ctx.strokeStyle = shadeRgb(PAPER_EDGE_RGB, lightFactor * 0.92);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(p01.x, p01.y);
    ctx.lineTo(p11.x, p11.y);
    ctx.stroke();

    // Inner freshly cut edge highlight once separated!
    if (gap > 0.15 || state.morph > 0.05) {
      ctx.strokeStyle = shadeRgb(PAPER_EDGE_RGB, lightFactor * 0.96);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p00.x, p00.y);
      ctx.lineTo(p10.x, p10.y);
      ctx.stroke();
    }
  }

  function draw3DSticker(item) {
    const { st, pCenter, dxT, dyT, dxW, dyW } = item;
    const sc = st.scale;
    // Project sticker smoothly onto the tangent plane of the 3D ribbon!
    ctx.save();
    ctx.transform(
      (dxT / 18) * sc,
      (dyT / 18) * sc,
      (dxW / 18) * sc,
      (dyW / 18) * sc,
      pCenter.x,
      pCenter.y
    );
    drawStickerShape(ctx, st.kind, 0, 0, 18, st.color, st.rot);
    ctx.restore();
  }

  // =========================================================================
  // HERO TOY: 3D-ORIENTED WOODEN MAGNETIC CAR + TEDDY BEAR + TALL YELLOW HAT
  // =========================================================================
  function buildToyCarDrawItem() {
    const t = state.carT;
    let pos3D, f;

    if (state.morph < 0.02) {
      // Intact Mobius strip: rides right along centerline v = 0 (or shifts onto outer half during cut!)
      const frame = evalRibbonFrame(t, 0);
      const gap = getSegCutGap(Math.floor((((t % FOUR_PI) + FOUR_PI) % FOUR_PI) / FOUR_PI * N_SEG) % N_SEG);
      const lat = state.carEtaOffset * (W_HALF + gap * 0.14);
      pos3D = vAdd(frame.c, vScale(frame.wVec, lat));
      f = frame;
    } else {
      // Unfolding / Giant loop: rides right down the center of the unfolded narrow ribbon!
      const sp = evalStripPoint(t, 0, state.morph, 1);
      pos3D = sp.p;
      f = sp.frame;
    }

    // Apply cheerful bounce hop along the toy's LOCAL UP vector nVec!
    // (When upside down on Lap 1, hopping along nVec makes it hop DOWNWARD toward the desk — super funny!)
    const flipWobble = state.carFlipPause > 0 ? Math.sin(state.time * 24) * 0.04 : 0;
    const basePos = vAdd(pos3D, vScale(f.nVec, 0.03 + state.carHop * 0.25 + flipWobble));
    const centerPos = vAdd(basePos, vScale(f.nVec, 0.24));
    const projBase = project(basePos);
    const projCenter = project(centerPos);
    if (!projBase || !projCenter) return null;

    state.carScreenPos = { x: projCenter.x, y: projCenter.y, r: 58 };

    // Sort depth slightly toward camera along normal so car renders cleanly on top of the paper patch beneath it,
    // while still being properly occluded behind the front arch when driving along the back!
    const toCam = vNorm(vSub(camPos, centerPos));
    const normalTowardCam = vDot(f.nVec, toCam);
    const sortBias = normalTowardCam >= 0 ? -0.18 : 0.14;

    return {
      z: projCenter.z + sortBias,
      kind: 'toy',
      basePos,
      f,
      projBase,
      projCenter,
    };
  }

  function drawToyCar3D(item) {
    const { basePos, f } = item;
    const { tVec, wVec, nVec } = f;

    // Helper: local toy coordinates (fwd, right, up) -> 3D -> 2D screen point
    const localPt = (fwd, side, up) => {
      const p3 = vAdd(
        basePos,
        vAdd(
          vAdd(vScale(tVec, fwd), vScale(wVec, side)),
          vScale(nVec, up)
        )
      );
      return project(p3);
    };

    const pRef = project(basePos);
    if (!pRef) return;
    const unitPx = pRef.scale; // pixels per 1 world unit at toy's depth

    const parts = [];
    const addSphere = (fwd, side, up, radius, color, stroke = null, highlight = true, extra = null) => {
      const p = localPt(fwd, side, up);
      if (!p) return;
      parts.push({ z: p.z, kind: 'sphere', p, r: radius * p.scale, color, stroke, highlight, extra });
    };

    const addSegment = (a, b, thickness, color, cap = 'round') => {
      const pa = localPt(a[0], a[1], a[2]);
      const pb = localPt(b[0], b[1], b[2]);
      if (!pa || !pb) return;
      parts.push({
        z: (pa.z + pb.z) * 0.5,
        kind: 'seg',
        pa,
        pb,
        w: thickness * ((pa.scale + pb.scale) * 0.5),
        color,
        cap,
      });
    };

    // Soft contact shadow directly on the paper ribbon underneath the wheels
    const pShadow = localPt(0, 0, 0.005);
    if (pShadow) {
      parts.push({ z: pShadow.z + 0.12, kind: 'shadow', p: pShadow, r: 0.24 * pShadow.scale });
    }

    // 1. Four glossy wooden wheels hugging the paper strip!
    const wheelOffsets = [
      [0.16, 0.15], [0.16, -0.15],
      [-0.16, 0.15], [-0.16, -0.15],
    ];
    for (const [wf, ws] of wheelOffsets) {
      addSphere(wf, ws, 0.075, 0.078, '#5c3c28', '#3e2618', false);
      addSphere(wf, ws * 1.15, 0.075, 0.036, '#ffe082', null, false);
    }

    // 2. Chunky painted cherry-red wooden car chassis (thick rounded capsule)
    addSegment([-0.21, 0, 0.14], [0.22, 0, 0.14], 0.26, '#e63946');
    addSegment([-0.16, 0, 0.19], [0.18, 0, 0.19], 0.18, '#ff5964');
    // Cute cream headlights on the front!
    addSphere(0.31, 0.075, 0.14, 0.042, '#fff5cc', '#d4a359', true);
    addSphere(0.31, -0.075, 0.14, 0.042, '#fff5cc', '#d4a359', true);

    // 3. Mounted Wax Crayon in the rear holder (actively touching the paper!)
    const crayon = CRAYONS[state.carCrayonIdx];
    addSegment([-0.34, 0, 0.04], [-0.18, 0, 0.30], 0.088, crayon.hex);
    addSegment([-0.29, 0, 0.12], [-0.21, 0, 0.24], 0.092, crayon.wrap);
    addSphere(-0.35, 0, 0.025, 0.04, crayon.hex, null, false);

    // 4. Chunky Wooden Teddy Bear driver sitting proudly in the car!
    // Bear torso
    addSphere(0.01, 0, 0.26, 0.125, '#c98a55', '#8c5830', true);
    // Bear round head
    addSphere(0.02, 0, 0.42, 0.135, '#d69962', '#8c5830', true, 'bearFace');
    // Round bear ears
    addSphere(0.0, 0.115, 0.52, 0.052, '#c98a55', '#8c5830', false);
    addSphere(0.0, -0.115, 0.52, 0.052, '#c98a55', '#8c5830', false);
    addSphere(0.02, 0.115, 0.52, 0.028, '#f5c29b', null, false);
    addSphere(0.02, -0.115, 0.52, 0.028, '#f5c29b', null, false);

    // 5. TALL BRIGHT YELLOW PARTY / SUN HAT + BOUNCING RED POM-POM!
    // Makes RIGHT-SIDE-UP vs UPSIDE-DOWN 100% unmistakable from across the room!!
    const hatSway = Math.sin(state.time * 7) * 0.03 + (state.carFlipPause > 0 ? Math.sin(state.time * 28) * 0.08 : 0);
    const pHatL = localPt(0.02, -0.11, 0.52);
    const pHatR = localPt(0.02, 0.11, 0.52);
    const pHatF = localPt(0.12, 0, 0.52);
    const pHatB = localPt(-0.08, 0, 0.52);
    const pHatTip = localPt(0.02 + hatSway, hatSway * 0.7, 0.80);
    if (pHatL && pHatR && pHatF && pHatB && pHatTip) {
      parts.push({
        z: (pHatL.z + pHatR.z + pHatTip.z) / 3 - 0.01,
        kind: 'hat',
        basePts: [pHatL, pHatF, pHatR, pHatB],
        tip: pHatTip,
      });
    }
    // Bouncing coral pom-pom at the very top of the tall hat!
    addSphere(0.02 + hatSway * 1.2, hatSway * 0.8, 0.82, 0.068, '#ff5c8a', '#c9335e', true);

    // Sort toy parts back-to-front!
    parts.sort((a, b) => b.z - a.z);

    for (const part of parts) {
      if (part.kind === 'shadow') {
        ctx.fillStyle = 'rgba(65, 42, 24, 0.22)';
        ctx.beginPath();
        ctx.arc(part.p.x, part.p.y, part.r, 0, TAU);
        ctx.fill();
      } else if (part.kind === 'seg') {
        ctx.strokeStyle = part.color;
        ctx.lineWidth = Math.max(2, part.w);
        ctx.lineCap = part.cap;
        ctx.beginPath();
        ctx.moveTo(part.pa.x, part.pa.y);
        ctx.lineTo(part.pb.x, part.pb.y);
        ctx.stroke();
      } else if (part.kind === 'hat') {
        // Bright sunny yellow cone hat with cute white polka dots
        ctx.save();
        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = '#d99b16';
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Silhouette triangle using outermost base points relative to tip
        let minAng = Infinity, maxAng = -Infinity, leftP = part.basePts[0], rightP = part.basePts[1];
        const baseCx = (part.basePts[0].x + part.basePts[2].x) * 0.5;
        const baseCy = (part.basePts[0].y + part.basePts[2].y) * 0.5;
        const dxAxis = part.tip.x - baseCx;
        const dyAxis = part.tip.y - baseCy;
        const perpX = -dyAxis;
        const perpY = dxAxis;
        let minProj = Infinity, maxProj = -Infinity;
        for (const bp of part.basePts) {
          const pr = (bp.x - baseCx) * perpX + (bp.y - baseCy) * perpY;
          if (pr < minProj) { minProj = pr; leftP = bp; }
          if (pr > maxProj) { maxProj = pr; rightP = bp; }
        }
        ctx.moveTo(leftP.x, leftP.y);
        ctx.lineTo(part.tip.x, part.tip.y);
        ctx.lineTo(rightP.x, rightP.y);
        ctx.quadraticCurveTo(baseCx, baseCy + (baseCy - part.tip.y) * 0.14, leftP.x, leftP.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Cute coral stripe band on the hat
        ctx.strokeStyle = '#ff5c8a';
        ctx.lineWidth = Math.max(2, unitPx * 0.032);
        ctx.beginPath();
        ctx.moveTo(lerp(leftP.x, part.tip.x, 0.24), lerp(leftP.y, part.tip.y, 0.24));
        ctx.lineTo(lerp(rightP.x, part.tip.x, 0.24), lerp(rightP.y, part.tip.y, 0.24));
        ctx.stroke();
        ctx.restore();
      } else if (part.kind === 'sphere') {
        const r = Math.max(1.5, part.r);
        ctx.fillStyle = part.color;
        ctx.beginPath();
        ctx.arc(part.p.x, part.p.y, r, 0, TAU);
        ctx.fill();
        if (part.stroke) {
          ctx.strokeStyle = part.stroke;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        if (part.highlight) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
          ctx.beginPath();
          ctx.arc(part.p.x - r * 0.28, part.p.y - r * 0.28, r * 0.34, 0, TAU);
          ctx.fill();
        }
        // Cute bear eyes, rosy cheeks & snout projected cleanly!
        if (part.extra === 'bearFace') {
          const pSnout = localPt(0.13, 0, 0.40);
          const pEyeL = localPt(0.11, 0.052, 0.44);
          const pEyeR = localPt(0.11, -0.052, 0.44);
          const pCheekL = localPt(0.10, 0.085, 0.40);
          const pCheekR = localPt(0.10, -0.085, 0.40);
          if (pSnout && pSnout.z < part.z + 0.08) {
            ctx.fillStyle = '#fae1c3';
            ctx.beginPath();
            ctx.arc(pSnout.x, pSnout.y, Math.max(2, 0.052 * pSnout.scale), 0, TAU);
            ctx.fill();
            ctx.fillStyle = '#4a2d1d';
            ctx.beginPath();
            ctx.arc(pSnout.x, pSnout.y, Math.max(1.5, 0.022 * pSnout.scale), 0, TAU);
            ctx.fill();
          }
          [pCheekL, pCheekR].forEach((pc) => {
            if (pc && pc.z < part.z + 0.07) {
              ctx.fillStyle = 'rgba(255, 118, 150, 0.55)';
              ctx.beginPath();
              ctx.arc(pc.x, pc.y, Math.max(1.5, 0.028 * pc.scale), 0, TAU);
              ctx.fill();
            }
          });
          [pEyeL, pEyeR].forEach((pe) => {
            if (pe && pe.z < part.z + 0.07) {
              ctx.fillStyle = '#2d1c14';
              ctx.beginPath();
              ctx.arc(pe.x, pe.y, Math.max(1.5, 0.022 * pe.scale), 0, TAU);
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(pe.x - 1, pe.y - 1, Math.max(0.8, 0.008 * pe.scale), 0, TAU);
              ctx.fill();
            }
          });
        }
      }
    }
  }

  // Animated 3D Craft Scissors zipping cleanly around the Mobius center line!
  function buildCuttingScissorsDrawItem() {
    const cutU = state.cutProgress * TAU;
    const f = evalRibbonFrame(cutU, 0);
    const target3D = vAdd(f.c, vScale(f.nVec, 0.08));
    const pTarget = project(target3D);
    const pAhead = project(vAdd(target3D, vScale(f.tVec, 0.4)));
    if (!pTarget || !pAhead) return null;

    // Interpolate from desk resting spot to the cut start during cutApproach
    const deskX = W - Math.max(92, W * 0.088);
    const deskY = H - 96;
    const ap = easeInOutCubic(state.cutApproach);
    const sx = lerp(deskX, pTarget.x, ap);
    const sy = lerp(deskY, pTarget.y, ap);
    const angle = lerp(-0.45, Math.atan2(pAhead.y - pTarget.y, pAhead.x - pTarget.x), ap);

    return {
      z: pTarget.z - 0.25,
      kind: 'scissors',
      sx,
      sy,
      angle,
      scale: clamp(pTarget.scale / 145, 0.72, 1.35),
    };
  }

  function drawCuttingScissors3D(item) {
    const openAmt = state.cutApproach < 1
      ? 0.42
      : 0.08 + Math.abs(Math.sin(state.time * 26)) * 0.45;
    ctx.save();
    ctx.translate(item.sx, item.sy);
    ctx.rotate(item.angle);
    drawScissorsGraphic(ctx, item.scale, openAmt);
    ctx.restore();
  }

  // =========================================================================
  // PARTICLES
  // =========================================================================
  function drawParticles() {
    for (const p of state.particles) {
      const alpha = clamp(1 - p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (p.kind === 'confetti') {
        const flip = Math.cos(state.time * 10 + p.flutter);
        ctx.scale(1, Math.max(0.22, Math.abs(flip)));
        ctx.fillStyle = p.color;
        roundRect(ctx, -p.size * 0.6, -p.size * 0.35, p.size * 1.2, p.size * 0.7, 2);
        ctx.fill();
      } else if (p.kind === 'star') {
        drawStickerShape(ctx, 'star', 0, 0, p.size * 0.7, p.color, 0);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.45, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // =========================================================================
  // INPUT: TAP & DRAG ONLY (FORGIVING, JOYFUL, ZERO PRECISION REQUIRED!)
  // =========================================================================
  function pointInQuad(px, py, pts) {
    let pos = 0, neg = 0;
    for (let i = 0; i < 4; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % 4];
      const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
      if (cross > 0) pos++;
      else if (cross < 0) neg++;
    }
    return pos === 0 || neg === 0;
  }

  function hitTestRibbon(sx, sy) {
    let best = null;
    for (const q of state.ribbonHitCache) {
      if (pointInQuad(sx, sy, q.pts)) {
        if (!best || q.z < best.z) best = q;
      }
    }
    if (best) return best;

    // Forgiving proximity fallback for 5-year-old fingers (within 34px of ribbon!)
    let nearest = null;
    let minD = 34;
    for (const q of state.ribbonHitCache) {
      const cx = (q.pts[0].x + q.pts[1].x + q.pts[2].x + q.pts[3].x) * 0.25;
      const cy = (q.pts[0].y + q.pts[1].y + q.pts[2].y + q.pts[3].y) * 0.25;
      const d = Math.hypot(sx - cx, sy - cy);
      if (d < minD) {
        minD = d;
        nearest = q;
      }
    }
    return nearest;
  }

  function paintRibbonSegment(hit) {
    if (!hit) return;
    const c = CRAYONS[state.selectedCrayon];
    const rgb = hexToRgb(c.hex);
    const paintObj = { rgb, hex: c.hex, light: c.light, dark: c.dark, wobble: (Math.random() - 0.5) * 0.2 };
    const seg = state.segments[hit.i];
    if (hit.side === 1) seg.paintPos = paintObj;
    else seg.paintNeg = paintObj;

    // Paint partner inner half too when intact so finger-painting looks wide and luscious!
    if (state.morph < 0.1) {
      const partner = state.segments[(hit.i + HALF_N) % N_SEG];
      if (hit.side === 1) partner.paintNeg = paintObj;
      else partner.paintPos = paintObj;
    }
  }

  function stampStickerOnRibbon(hit, sx, sy) {
    if (!hit) return;
    // Keep sticker count tidy
    if (state.stickers.length > 36) {
      const idx = state.stickers.findIndex((s) => !s.landmark);
      if (idx >= 0) state.stickers.splice(idx, 1);
    }
    const kind = STICKER_KINDS[state.selectedSticker];
    const color = STICKER_COLORS[state.stickerCycle % STICKER_COLORS.length];
    state.stickerCycle++;
    state.stickers.push({
      t: hit.tMid,
      etaFrac: -0.2 + Math.random() * 0.8,
      side: hit.side,
      kind,
      color,
      scale: 0.05,
      targetScale: 0.92 + Math.random() * 0.28,
      rot: (Math.random() - 0.5) * 0.7,
      landmark: false,
    });
    paintRibbonSegment(hit);
    sound.playSticker();
    spawnSparkles(sx, sy, 10, [color, '#ffffff', '#ffd166'], 125);
  }

  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function handlePointerDown(e) {
    e.preventDefault();
    sound.ensureContext();
    const { x, y } = getCanvasCoords(e);

    // 1. Check crayon tray tap
    for (const cr of state.crayonRects) {
      if (x >= cr.x && x <= cr.x + cr.w && y >= cr.y && y <= cr.y + cr.h) {
        state.selectedCrayon = cr.idx;
        state.carCrayonIdx = cr.idx;
        sound.playCrayonPick(cr.idx);
        spawnSparkles(cr.x + cr.w * 0.5, cr.y + 18, 9, [CRAYONS[cr.idx].hex, '#ffffff'], 110);
        return;
      }
    }

    // 2. Check sticker sheet tap
    for (const sr of state.stickerRects) {
      if (x >= sr.x && x <= sr.x + sr.w && y >= sr.y && y <= sr.y + sr.h) {
        state.selectedSticker = sr.idx;
        sound.playPop(620 + sr.idx * 90);
        spawnSparkles(sr.x + sr.w * 0.5, sr.y + sr.h * 0.5, 8, ['#ffd166', '#ff5c8a', '#ffffff'], 95);
        return;
      }
    }

    // 3. Check yellow craft scissors tap!
    const scDist = Math.hypot(x - state.scissorsRect.x, y - state.scissorsRect.y);
    if (scDist <= state.scissorsRect.r && state.phase !== 'cutting' && state.phase !== 'unfolding' && state.phase !== 'giant') {
      if (state.phase === 'ready' || state.carTotalDist >= TAU * 1.15 || state.roundTime >= 16) {
        startCuttingPhase();
      } else {
        // Playful early snip wiggle -> cheers the toy car to zoom faster!
        sound.playSnip();
        state.carBoost = Math.min(2.6, state.carBoost + 1.45);
        state.carHopVel = 1.6;
        spawnSparkles(state.scissorsRect.x, state.scissorsRect.y, 12, ['#ffd166', '#ffffff'], 135);
      }
      return;
    }

    // 4. Check wooden toy car tap!
    const carDist = Math.hypot(x - state.carScreenPos.x, y - state.carScreenPos.y);
    if (carDist <= state.carScreenPos.r) {
      state.carBoost = Math.min(2.8, state.carBoost + 1.35);
      state.carHopVel = 2.15;
      sound.playToyHonk();
      spawnSparkles(state.carScreenPos.x, state.carScreenPos.y, 14, ['#ffd166', '#ff5c8a', '#3da9fc', '#ffffff'], 150);
      return;
    }

    // 5. Ribbon touch vs background camera-orbit touch
    state.pointerDown = true;
    state.pointerId = e.pointerId;
    state.pointerStartX = x;
    state.pointerStartY = y;
    state.pointerLastX = x;
    state.pointerLastY = y;
    state.pointerMoved = false;
    state.lastPaintSeg = -1;

    const hit = hitTestRibbon(x, y);
    if (hit) {
      state.pointerMode = 'paint';
      if (state.phase === 'ready') {
        startCuttingPhase();
        return;
      }
      paintRibbonSegment(hit);
      state.lastPaintSeg = hit.i;
      state.carBoost = Math.min(2.6, state.carBoost + 0.85);
    } else {
      state.pointerMode = 'orbit';
    }
  }

  function handlePointerMove(e) {
    if (!state.pointerDown || e.pointerId !== state.pointerId) return;
    e.preventDefault();
    const { x, y } = getCanvasCoords(e);
    const dx = x - state.pointerLastX;
    const dy = y - state.pointerLastY;
    state.pointerLastX = x;
    state.pointerLastY = y;

    if (Math.hypot(x - state.pointerStartX, y - state.pointerStartY) > 10) {
      state.pointerMoved = true;
    }

    if (state.pointerMode === 'paint') {
      const hit = hitTestRibbon(x, y);
      if (hit && hit.i !== state.lastPaintSeg) {
        paintRibbonSegment(hit);
        state.lastPaintSeg = hit.i;
        state.carBoost = Math.min(2.8, state.carBoost + 0.35);
        sound.playCrayonScribble();
        spawnSparkles(x, y, 2, [CRAYONS[state.selectedCrayon].hex, '#ffffff'], 70);
      }
    } else if (state.pointerMode === 'orbit') {
      state.targetYaw = clamp(state.targetYaw - dx * 0.006, -0.78, 0.78);
      state.targetPitch = clamp(state.targetPitch + dy * 0.005, 0.2, 0.78);
    }
  }

  function handlePointerUp(e) {
    if (!state.pointerDown || e.pointerId !== state.pointerId) return;
    const { x, y } = getCanvasCoords(e);
    const wasTap = !state.pointerMoved;

    if (wasTap && state.pointerMode === 'paint') {
      const hit = hitTestRibbon(x, y);
      if (hit) {
        stampStickerOnRibbon(hit, x, y);
        if (state.phase === 'giant') {
          spawnConfetti(x, y, 16, 180);
          state.carBoost = Math.min(2.6, state.carBoost + 1.1);
        }
      }
    } else if (wasTap && state.pointerMode === 'orbit') {
      // Gentle playful sparkle anywhere she taps on the desk!
      sound.playPop(580 + Math.random() * 200);
      spawnSparkles(x, y, 7, ['#ffd166', '#ff8fab', '#87cbff', '#ffffff'], 95);
      if (state.phase === 'giant') {
        spawnConfetti(x, y, 14, 170);
      } else {
        state.carBoost = Math.min(2.0, state.carBoost + 0.55);
      }
    }

    state.pointerDown = false;
    state.pointerId = null;
    state.pointerMode = null;
  }

  canvas.addEventListener('pointerdown', handlePointerDown, { passive: false });
  window.addEventListener('pointermove', handlePointerMove, { passive: false });
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerUp);

  btnSound.addEventListener('click', (e) => {
    e.stopPropagation();
    const muted = sound.toggleMute();
    btnSound.classList.toggle('muted', muted);
  });

  btnReset.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.ensureContext();
    sound.playPop(720);
    resetRound();
    spawnSparkles(W * 0.5, H * 0.5, 18, ['#ffd166', '#ff5c8a', '#3da9fc', '#ffffff'], 160);
  });

  // =========================================================================
  // RESIZE & MAIN LOOP
  // =========================================================================
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  window.addEventListener('resize', resize);

  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    update(dt);
    updateCamera();

    ctx.clearRect(0, 0, W, H);
    drawKidsRoom();
    render3DScene();
    drawDeskCrayons();
    drawStickerSheet();
    drawDeskScissors();
    drawParticles();

    requestAnimationFrame(frame);
  }

  // Expose tiny read-only state inspector on window for our own automated playtest verification
  window.__GAME_DEBUG__ = () => ({
    phase: state.phase,
    roundTime: Number(state.roundTime.toFixed(2)),
    morph: Number(state.morph.toFixed(3)),
    cutProgress: Number(state.cutProgress.toFixed(3)),
    carT: Number(state.carT.toFixed(2)),
    paintedFraction: Number(getPaintedFraction().toFixed(3)),
    stickerCount: state.stickers.length,
    carFlippedOnce: state.carFlipCelebrated,
  });

  resize();
  initDustMotes();
  resetRound();
  requestAnimationFrame(frame);
})();
