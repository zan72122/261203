// Kitchen Romanesco — Fractal Geometry (Self-Similarity) Tactile Toy
// Controls: Tap and Drag only. Zero text. Realistic sunlit kitchen physics.

(() => {
  const GOLDEN_ANGLE = window.GOLDEN_ANGLE || Math.PI * (3 - Math.sqrt(5));

  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { alpha: false });
  const btnZoomIn = document.getElementById('btn-zoom-in');
  const btnZoomOut = document.getElementById('btn-zoom-out');
  const btnReset = document.getElementById('btn-reset');
  const depthStrip = document.getElementById('depth-strip');

  const audio = new window.KitchenAudio();
  const sprites = new window.KitchenSprites();

  // Viewport & cached kitchen layer canvases
  let W = window.innerWidth;
  let H = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  let layout = {};
  let backdropCanvas = null;
  let boardAsset = null;
  let bowlAsset = null;

  // Game world state
  const MAX_FREE_FLORETS = 92;
  const AUTO_TRIGGER_SECONDS = 38.0; // Guaranteed Big Change well within 60s even untouched

  let depthStack = []; // Saved parent scenes for seamless Macro Zoom In / Out
  let fractalDepth = 0;

  let state = null;
  let camera = {
    mode: 'idle', // 'idle' | 'zoom-in' | 'zoom-out'
    t: 0,
    duration: 1.05,
    targetX: 0,
    targetY: 0,
    targetRadius: 40,
    fromZoom: 1,
    toZoom: 1,
    onMidpointDone: false,
  };

  // Active pointer interaction
  let pointer = {
    active: false,
    id: null,
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    startTime: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    moved: false,
    mode: null, // 'attached' | 'free' | 'water' | 'board'
    target: null,
    creakPlayed: false,
    lastWaterRipple: 0,
  };

  // Double-tap detection on free florets for intuitive macro dive
  let lastTapInfo = { time: 0, floretId: null };
  let nextFloretId = 1;

  function computeLayout() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';

    const landscape = W >= H;
    if (landscape) {
      const boardX = W * 0.095;
      const boardY = H * 0.145;
      const boardW = W * 0.565;
      const boardH = H * 0.785;
      const romX = boardX + boardW * 0.49;
      const romY = boardY + boardH * 0.51;
      const romR = Math.min(boardW, boardH) * 0.305;

      const bowlR = Math.min(W * 0.145, H * 0.315);
      const bowlX = W * 0.83;
      const bowlY = H * 0.54;

      layout = {
        board: { x: boardX, y: boardY, w: boardW, h: boardH },
        rom: { x: romX, y: romY, r: romR },
        bowl: { x: bowlX, y: bowlY, r: bowlR, innerR: bowlR * 0.875 },
      };
    } else {
      // Graceful fallback if ever viewed in portrait
      const boardX = W * 0.07;
      const boardY = H * 0.13;
      const boardW = W * 0.86;
      const boardH = H * 0.54;
      const romX = boardX + boardW * 0.5;
      const romY = boardY + boardH * 0.5;
      const romR = Math.min(boardW, boardH) * 0.30;

      const bowlR = Math.min(W * 0.25, H * 0.145);
      const bowlX = W * 0.5;
      const bowlY = H * 0.82;

      layout = {
        board: { x: boardX, y: boardY, w: boardW, h: boardH },
        rom: { x: romX, y: romY, r: romR },
        bowl: { x: bowlX, y: bowlY, r: bowlR, innerR: bowlR * 0.875 },
      };
    }

    backdropCanvas = sprites.createKitchenBackdrop(W, H, dpr);
    boardAsset = sprites.createCuttingBoard(layout.board.w, layout.board.h, dpr);
    bowlAsset = sprites.createCeramicBowl(layout.bowl.r, dpr);
  }

  // Build a fresh Whole Romanesco (32 live Level-1 florets + Fibonacci branching tree skeleton)
  function createFreshState() {
    const count = 32;
    const attached = [];
    const R = layout.rom.r;

    for (let i = 0; i < count; i++) {
      const t = Math.sqrt((i + 0.35) / count); // 0 = crown apex, ~1 = outer base
      const angle = i * GOLDEN_ANGLE;
      const dist = R * 0.82 * t;
      const radius = R * (0.195 + 0.17 * t);

      // Fibonacci parastichy parent link (authentic self-similar vascular tree!)
      let parentIdx = -1;
      if (i >= 5) {
        // Connect to closest inner spiral neighbor (prefer i-5 or i-8)
        const candA = i - 5;
        const candB = i >= 8 ? i - 8 : -1;
        const x0 = Math.cos(angle) * dist;
        const y0 = Math.sin(angle) * dist;
        const pA = attached[candA];
        const dA = Math.hypot(x0 - pA.ox, y0 - pA.oy);
        if (candB >= 0) {
          const pB = attached[candB];
          const dB = Math.hypot(x0 - pB.ox, y0 - pB.oy);
          parentIdx = dB < dA * 1.08 ? candB : candA;
        } else {
          parentIdx = candA;
        }
      }

      attached.push({
        idx: i,
        t,
        angle,
        dist,
        ox: Math.cos(angle) * dist,
        oy: Math.sin(angle) * dist,
        radius,
        parentIdx,
        detached: false,
        pullX: 0,
        pullY: 0,
        wobble: 0,
        wobbleV: 0,
        highlight: 0,
        stemPop: 0, // spring recoil on bare stem after detachment
      });
    }

    return {
      elapsed: 0,
      phase: 'calm', // 'calm' | 'anticipation' | 'cascading' | 'aftermath'
      phaseTime: 0,
      tension: 0,
      playerPlucks: 0,
      autoCue1Done: false,
      autoCue2Done: false,
      introDewDone: false,
      attached,
      freeFlorets: [],
      ripples: [],
      droplets: [],
      cascadeQueue: [],
      cascadeTimer: 0,
      treeSway: 0,
      treeSwayV: 0,
      sunBoost: 0,
      bigChangeTriggeredAt: null,
    };
  }

  function levelRadius(level) {
    const base = layout.rom.r * 0.31;
    const factors = { 1: 1.0, 2: 0.62, 3: 0.39, 4: 0.25 };
    return base * (factors[level] || 0.25);
  }

  function isInBowl(x, y, margin = 0) {
    const dx = x - layout.bowl.x;
    const dy = y - layout.bowl.y;
    return Math.hypot(dx, dy) < layout.bowl.innerR - margin;
  }

  function addRipple(x, y, strength = 1.0) {
    if (!isInBowl(x, y, -8)) return;
    if (state.ripples.length > 28) state.ripples.shift();
    state.ripples.push({
      x,
      y,
      r: 4,
      maxR: layout.bowl.innerR * (0.45 + 0.55 * Math.min(1.4, strength)),
      alpha: Math.min(0.85, 0.35 + strength * 0.42),
      speed: 72 + strength * 58,
    });

    // Gently push nearby floating florets outward from ripple origin
    for (const f of state.freeFlorets) {
      if (!f.inWater) continue;
      const dx = f.x - x;
      const dy = f.y - y;
      const d = Math.hypot(dx, dy);
      if (d > 2 && d < layout.bowl.innerR * 1.1) {
        const push = (1 - d / (layout.bowl.innerR * 1.1)) * 75 * strength;
        f.vx += (dx / d) * push;
        f.vy += (dy / d) * push;
        f.bobV += 1.6 * strength;
      }
    }
  }

  function spawnDroplets(x, y, count, color = 'rgba(225, 245, 250, 0.9)', speed = 130) {
    for (let i = 0; i < count; i++) {
      if (state.droplets.length > 130) state.droplets.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      state.droplets.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 25,
        z: 4 + Math.random() * 10,
        vz: 85 + Math.random() * 120,
        r: 2 + Math.random() * 3.2,
        life: 0,
        maxLife: 0.38 + Math.random() * 0.32,
        color,
      });
    }
  }

  // Compute live screen position of an attached floret on the Whole Romanesco
  function getAttachedPos(node) {
    const loose = 1 + state.tension * 0.14 + (state.phase === 'anticipation' ? 0.08 * Math.sin(state.phaseTime * 28) : 0);
    const swayX = Math.sin(state.treeSway) * 5 * node.t;
    const swayY = Math.cos(state.treeSway * 1.3) * 2.5 * node.t;
    const wobX = Math.cos(node.angle) * node.wobble * 6;
    const wobY = Math.sin(node.angle) * node.wobble * 6;
    // Slight crown height lift toward top-left
    const elev = (1 - node.t) * layout.rom.r * 0.08;

    return {
      x: layout.rom.x + node.ox * loose - elev * 0.35 + swayX + wobX + node.pullX,
      y: layout.rom.y + node.oy * loose - elev * 0.55 + swayY + wobY + node.pullY,
    };
  }

  function spawnFreeFloret(opts) {
    if (state.freeFlorets.length >= MAX_FREE_FLORETS) {
      // Gently retire oldest smallest resting floret to keep 60fps silky
      let removeIdx = state.freeFlorets.findIndex((f) => f.level === 4 && !f.dragging);
      if (removeIdx < 0) removeIdx = state.freeFlorets.findIndex((f) => f.level === 3 && !f.dragging);
      if (removeIdx < 0) removeIdx = 0;
      state.freeFlorets.splice(removeIdx, 1);
    }

    const level = Math.min(4, Math.max(1, opts.level || 1));
    const floret = {
      id: nextFloretId++,
      level,
      x: opts.x,
      y: opts.y,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      z: opts.z != null ? opts.z : 10,
      vz: opts.vz != null ? opts.vz : 130,
      radius: opts.radius || levelRadius(level),
      rot: opts.rot != null ? opts.rot : Math.random() * Math.PI * 2,
      vrot: opts.vrot != null ? opts.vrot : (Math.random() - 0.5) * 4,
      splitsLeft: level === 1 ? 5 : level === 2 ? 4 : level === 3 ? 3 : 0,
      inWater: false,
      bob: 0,
      bobV: 0,
      scalePop: 0.72,
      dragging: false,
      splitOnLand: !!opts.splitOnLand,
    };
    state.freeFlorets.push(floret);
    return floret;
  }

  // Pluck one attached floret off the Whole Romanesco
  function detachAttachedFloret(node, options = {}) {
    if (node.detached) return null;
    const pos = getAttachedPos(node);
    node.detached = true;
    node.pullX = 0;
    node.pullY = 0;
    node.stemPop = 1.0;

    // Gentle recoil ripple to neighboring attached florets & inner tree
    state.treeSwayV += (Math.cos(node.angle) * 2.2);
    for (const other of state.attached) {
      if (other.detached) continue;
      const d = Math.hypot(other.ox - node.ox, other.oy - node.oy);
      if (d < layout.rom.r * 0.55) {
        other.wobbleV += 7.5 * (1 - d / (layout.rom.r * 0.55));
      }
    }

    // Determine launch velocity
    let vx = options.vx;
    let vy = options.vy;
    let vz = options.vz;
    if (vx == null || vy == null) {
      const outAngle = node.angle + (Math.random() - 0.5) * 0.42;
      const speed = options.speed || (185 + Math.random() * 145);
      vx = Math.cos(outAngle) * speed;
      vy = Math.sin(outAngle) * speed;
      vz = options.vz != null ? options.vz : (145 + Math.random() * 85);
    }

    const floret = spawnFreeFloret({
      level: 1,
      x: pos.x,
      y: pos.y,
      vx,
      vy,
      z: options.held ? 18 : 12,
      vz: options.held ? 0 : vz,
      radius: Math.max(levelRadius(1) * 0.85, node.radius * 0.96),
      rot: node.angle,
      vrot: (Math.random() - 0.5) * 4.5,
      splitOnLand: !!options.splitOnLand,
    });

    // Crisp veggie snap & fresh dew spray
    audio.playSnap(1, options.volume != null ? options.volume : 0.85);
    spawnDroplets(pos.x, pos.y, options.quiet ? 4 : 8, 'rgba(218, 242, 168, 0.92)', 115);

    if (options.byPlayer) {
      state.playerPlucks++;
      addTension(0.115);
    }

    updateHUD();
    return floret;
  }

  // Split a free floret into a smaller self-similar child floret!
  function splitFreeFloret(parent, byPlayer = true) {
    if (parent.level >= 4 || parent.splitsLeft <= 0) {
      // Micro floret happy hop!
      parent.vz = Math.max(parent.vz, 130);
      parent.vrot += (Math.random() - 0.5) * 7;
      parent.scalePop = 1.24;
      audio.playSnap(4, 0.72);
      spawnDroplets(parent.x, parent.y, 6, 'rgba(232, 248, 175, 0.95)', 105);
      return null;
    }

    parent.splitsLeft--;
    parent.scalePop = 1.18;
    parent.vz = Math.max(parent.vz, 95);
    // Slightly trim parent radius subtly as buds come off, keeping it unmistakably a Romanesco
    parent.radius = Math.max(levelRadius(parent.level) * 0.78, parent.radius * 0.955);

    const childLevel = parent.level + 1;
    const outAngle = Math.random() * Math.PI * 2;
    const speed = parent.inWater ? 85 + Math.random() * 55 : 135 + Math.random() * 115;

    // Gentle recoil on parent
    parent.vx -= Math.cos(outAngle) * speed * 0.25;
    parent.vy -= Math.sin(outAngle) * speed * 0.25;

    const child = spawnFreeFloret({
      level: childLevel,
      x: parent.x + Math.cos(outAngle) * parent.radius * 0.52,
      y: parent.y + Math.sin(outAngle) * parent.radius * 0.52,
      vx: Math.cos(outAngle) * speed,
      vy: Math.sin(outAngle) * speed,
      z: parent.z + 8,
      vz: 135 + Math.random() * 70,
      rot: outAngle,
      vrot: (Math.random() - 0.5) * 6,
    });
    child.inWater = parent.inWater;

    audio.playSnap(childLevel, 0.82);
    spawnDroplets(parent.x, parent.y, 7, 'rgba(222, 246, 170, 0.92)', 110);

    if (parent.inWater) {
      addRipple(parent.x, parent.y, 0.45);
    }
    if (byPlayer && state.phase === 'calm') {
      addTension(0.045);
    }

    updateHUD();
    return child;
  }

  function addTension(amount) {
    if (state.phase !== 'calm') return;
    state.tension = Math.min(1, state.tension + amount);
    if (state.tension >= 1) {
      beginBigChange();
    }
  }

  // Trigger ONE BIG CHANGE: Grand Golden-Spiral Cascade!
  function beginBigChange() {
    if (state.phase !== 'calm') return;
    state.phase = 'anticipation';
    state.phaseTime = 0;
    state.tension = 1;
    state.bigChangeTriggeredAt = state.elapsed;
    audio.playCreak(0.95);
  }

  function startCascadeWave() {
    state.phase = 'cascading';
    state.phaseTime = 0;
    // Queue all remaining attached florets from outer rim -> inner apex along Fibonacci spiral!
    state.cascadeQueue = state.attached
      .filter((n) => !n.detached)
      .sort((a, b) => b.idx - a.idx);
    state.cascadeTimer = 0;
    audio.playCreak(1.0);
  }

  // Update purely icon-only HUD visibility (zero text)
  function updateHUD() {
    const hasBoardFloret = state.freeFlorets.some((f) => f.level <= 2 && !f.inWater);
    const showZoomIn = (state.phase === 'aftermath' || state.playerPlucks >= 4) && hasBoardFloret && fractalDepth < 4;
    const showZoomOut = fractalDepth > 0;
    const showReset = state.phase === 'aftermath' || state.playerPlucks >= 3 || fractalDepth > 0;

    btnZoomIn.classList.toggle('hidden', !showZoomIn);
    btnZoomIn.classList.toggle('pulse', showZoomIn && state.phase === 'aftermath' && fractalDepth === 0);
    btnZoomOut.classList.toggle('hidden', !showZoomOut);
    btnReset.classList.toggle('hidden', !showReset);

    // Update pure-icon nested jade-cone depth strip (zero text/numbers)
    depthStrip.classList.toggle('visible', fractalDepth > 0);
    const desiredCount = fractalDepth + 1;
    if (depthStrip.childElementCount !== (fractalDepth > 0 ? desiredCount : 0)) {
      depthStrip.innerHTML = '';
      if (fractalDepth > 0) {
        for (let d = 0; d < desiredCount; d++) {
          const badge = document.createElement('div');
          badge.className = 'depth-badge';
          const scale = Math.max(0.54, 1 - d * 0.14);
          badge.innerHTML = `<svg viewBox="0 0 32 32" width="22" height="22" style="transform:scale(${scale})">
            <polygon points="16,4 6,25 26,25" fill="#7cb342" stroke="#3b6e28" stroke-width="2.2" stroke-linejoin="round"/>
            <polygon points="16,9.5 11,21 21,21" fill="#dce775"/>
          </svg>`;
          depthStrip.appendChild(badge);
        }
      }
    }
  }

  // Macro Zoom IN onto a plucked mini-Romanesco on the cutting board!
  function triggerMacroZoomIn(specificFloret = null) {
    if (camera.mode !== 'idle' || fractalDepth >= 4) return;
    let target = specificFloret;
    if (!target) {
      // Pick the nicest resting Level 1 or Level 2 floret on the cutting board
      const candidates = state.freeFlorets.filter((f) => f.level <= 2 && !f.inWater);
      if (candidates.length === 0) return;
      candidates.sort((a, b) => {
        const da = Math.hypot(a.x - layout.rom.x, a.y - layout.rom.y);
        const db = Math.hypot(b.x - layout.rom.x, b.y - layout.rom.y);
        return (a.level - b.level) * 200 + (da - db);
      });
      target = candidates[0];
    }

    audio.unlock();
    audio.playZoom(true);

    camera.mode = 'zoom-in';
    camera.t = 0;
    camera.duration = 1.05;
    camera.targetX = target.x;
    camera.targetY = target.y;
    camera.targetRadius = target.radius;
    camera.onMidpointDone = false;
  }

  // Macro Zoom OUT back to parent kitchen scale
  function triggerMacroZoomOut() {
    if (camera.mode !== 'idle' || depthStack.length === 0) return;
    audio.unlock();
    audio.playZoom(false);

    camera.mode = 'zoom-out';
    camera.t = 0;
    camera.duration = 0.95;
    camera.onMidpointDone = false;
  }

  function triggerReset() {
    if (camera.mode !== 'idle') return;
    audio.unlock();
    audio.playWoodTap(1, 0.7);
    depthStack = [];
    fractalDepth = 0;
    state = createFreshState();
    updateHUD();
  }

  // Wire pure-icon HUD buttons
  btnZoomIn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    triggerMacroZoomIn();
  });
  btnZoomOut.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    triggerMacroZoomOut();
  });
  btnReset.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    triggerReset();
  });

  // Hit-testing helpers (generous 5-year-old friendly hit radii!)
  function findHitFreeFloret(x, y) {
    // Check top-most (last rendered) first
    for (let i = state.freeFlorets.length - 1; i >= 0; i--) {
      const f = state.freeFlorets[i];
      const hitR = Math.max(30, f.radius * 1.25);
      if (Math.hypot(x - f.x, y - (f.y - f.z * 0.45)) <= hitR) {
        return f;
      }
    }
    return null;
  }

  function findHitAttachedFloret(x, y) {
    let best = null;
    let bestDist = Infinity;
    for (const node of state.attached) {
      if (node.detached) continue;
      const pos = getAttachedPos(node);
      const d = Math.hypot(x - pos.x, y - pos.y);
      const hitR = Math.max(34, node.radius * 1.18);
      if (d <= hitR && d < bestDist) {
        best = node;
        bestDist = d;
      }
    }
    return best;
  }

  // Pointer interaction (Tap & Drag only)
  function getPointerCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (camera.mode !== 'idle') return;
    if (pointer.active) return;

    const pt = getPointerCoords(e);
    canvas.setPointerCapture(e.pointerId);

    pointer.active = true;
    pointer.id = e.pointerId;
    pointer.x = pointer.startX = pointer.prevX = pt.x;
    pointer.y = pointer.startY = pointer.prevY = pt.y;
    pointer.startTime = performance.now();
    pointer.vx = 0;
    pointer.vy = 0;
    pointer.moved = false;
    pointer.creakPlayed = false;

    // Priority 1: Free floret (so player can pick up or split florets sitting near Romanesco)
    const freeHit = findHitFreeFloret(pt.x, pt.y);
    if (freeHit) {
      pointer.mode = 'free';
      pointer.target = freeHit;
      freeHit.dragging = true;
      freeHit.vx = 0;
      freeHit.vy = 0;
      // Bring grabbed floret to front
      const idx = state.freeFlorets.indexOf(freeHit);
      if (idx >= 0) {
        state.freeFlorets.splice(idx, 1);
        state.freeFlorets.push(freeHit);
      }
      return;
    }

    // Priority 2: Attached bud on Whole Romanesco
    const attHit = findHitAttachedFloret(pt.x, pt.y);
    if (attHit) {
      pointer.mode = 'attached';
      pointer.target = attHit;
      attHit.highlight = 1;
      attHit.wobbleV += 5.5;
      return;
    }

    // Priority 3: Water bowl splash!
    if (isInBowl(pt.x, pt.y, -4)) {
      pointer.mode = 'water';
      pointer.target = null;
      addRipple(pt.x, pt.y, 0.85);
      spawnDroplets(pt.x, pt.y, 7, 'rgba(230, 248, 255, 0.92)', 110);
      audio.playWaterPlop(2, 0.65);
      pointer.lastWaterRipple = performance.now();
      return;
    }

    // Priority 4: Tapping cutting board or exposed fractal tree -> gentle wooden tap & sway!
    pointer.mode = 'board';
    pointer.target = null;
    audio.playWoodTap(1, 0.45);
    state.treeSwayV += (pt.x < layout.rom.x ? 2.4 : -2.4);
    for (const node of state.attached) {
      if (!node.detached) node.wobbleV += 3.2;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointer.active || e.pointerId !== pointer.id) return;
    e.preventDefault();
    const pt = getPointerCoords(e);
    const dx = pt.x - pointer.prevX;
    const dy = pt.y - pointer.prevY;
    pointer.vx = pointer.vx * 0.55 + dx * 28;
    pointer.vy = pointer.vy * 0.55 + dy * 28;
    pointer.prevX = pointer.x;
    pointer.prevY = pointer.y;
    pointer.x = pt.x;
    pointer.y = pt.y;

    const totalDist = Math.hypot(pt.x - pointer.startX, pt.y - pointer.startY);
    if (totalDist > 12) pointer.moved = true;

    if (pointer.mode === 'attached' && pointer.target) {
      const node = pointer.target;
      if (node.detached) return;
      const pullDx = pt.x - pointer.startX;
      const pullDy = pt.y - pointer.startY;
      const pullMag = Math.hypot(pullDx, pullDy);

      // Elastic stretch before snapping off!
      node.pullX = pullDx * 0.46;
      node.pullY = pullDy * 0.46;

      if (pullMag > 14 && !pointer.creakPlayed) {
        pointer.creakPlayed = true;
        audio.playCreak(0.35);
      }

      if (pullMag >= 30) {
        // SNAP FREE right into the child's dragging hand!
        const freed = detachAttachedFloret(node, {
          byPlayer: true,
          held: true,
          vx: 0,
          vy: 0,
          vz: 0,
        });
        if (freed) {
          freed.x = pt.x;
          freed.y = pt.y;
          freed.dragging = true;
          pointer.mode = 'free';
          pointer.target = freed;
        }
      }
    } else if (pointer.mode === 'free' && pointer.target) {
      const f = pointer.target;
      f.x = pt.x;
      f.y = pt.y;
      f.z = Math.min(24, f.z + 3.2);
      f.vz = 0;

      // Water swish while dragging a floret across the bowl
      const nowInBowl = isInBowl(f.x, f.y, f.radius * 0.3);
      if (nowInBowl && !f.inWater) {
        f.inWater = true;
        addRipple(f.x, f.y, 0.85);
        spawnDroplets(f.x, f.y, 8, 'rgba(228, 248, 255, 0.95)', 125);
        audio.playWaterPlop(f.level, 0.72);
      } else if (!nowInBowl && f.inWater) {
        f.inWater = false;
        spawnDroplets(f.x, f.y, 5, 'rgba(228, 248, 255, 0.9)', 85);
      } else if (nowInBowl && performance.now() - pointer.lastWaterRipple > 110) {
        addRipple(f.x, f.y, 0.42);
        pointer.lastWaterRipple = performance.now();
      }

      // Gently push neighboring florets out of the way while dragging!
      for (const other of state.freeFlorets) {
        if (other === f) continue;
        const odx = other.x - f.x;
        const ody = other.y - f.y;
        const dist = Math.hypot(odx, ody);
        const minDist = f.radius + other.radius;
        if (dist > 0.5 && dist < minDist) {
          const push = (minDist - dist) * 10;
          other.vx += (odx / dist) * push;
          other.vy += (ody / dist) * push;
          other.vrot += (Math.random() - 0.5) * 1.5;
        }
      }
    } else if (pointer.mode === 'water') {
      if (isInBowl(pt.x, pt.y, -4) && performance.now() - pointer.lastWaterRipple > 90) {
        addRipple(pt.x, pt.y, 0.55);
        spawnDroplets(pt.x, pt.y, 2, 'rgba(232, 249, 255, 0.85)', 75);
        pointer.lastWaterRipple = performance.now();
      }
    }
  });

  function endPointer(e) {
    if (!pointer.active || e.pointerId !== pointer.id) return;
    const elapsedMs = performance.now() - pointer.startTime;
    const wasTap = !pointer.moved && elapsedMs < 320;

    if (pointer.mode === 'attached' && pointer.target) {
      const node = pointer.target;
      node.pullX = 0;
      node.pullY = 0;
      if (!node.detached) {
        // Even a quick tap cleanly snaps the bud off!
        detachAttachedFloret(node, { byPlayer: true });
      }
    } else if (pointer.mode === 'free' && pointer.target) {
      const f = pointer.target;
      f.dragging = false;

      if (wasTap) {
        const now = performance.now();
        const isDoubleTap =
          lastTapInfo.floretId === f.id &&
          now - lastTapInfo.time < 340 &&
          f.level <= 2 &&
          !f.inWater &&
          fractalDepth < 4;

        if (isDoubleTap && state.phase === 'aftermath') {
          lastTapInfo = { time: 0, floretId: null };
          triggerMacroZoomIn(f);
        } else {
          lastTapInfo = { time: now, floretId: f.id };
          splitFreeFloret(f, true);
        }
      } else {
        // Release with gentle capped throw velocity
        const maxSpeed = 680;
        const speed = Math.hypot(pointer.vx, pointer.vy);
        if (speed > maxSpeed) {
          f.vx = (pointer.vx / speed) * maxSpeed;
          f.vy = (pointer.vy / speed) * maxSpeed;
        } else {
          f.vx = pointer.vx * 0.72;
          f.vy = pointer.vy * 0.72;
        }
        f.vrot = (pointer.vx * 0.012);
        f.vz = Math.min(140, 45 + speed * 0.14);
      }
    }

    pointer.active = false;
    pointer.id = null;
    pointer.mode = null;
    pointer.target = null;
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  // Main physics & animation update
  function update(dt) {
    // 1. Camera Macro Zoom animation
    if (camera.mode === 'zoom-in' || camera.mode === 'zoom-out') {
      camera.t += dt;
      const p = Math.min(1, camera.t / camera.duration);
      if (p >= 0.56 && !camera.onMidpointDone) {
        camera.onMidpointDone = true;
        if (camera.mode === 'zoom-in') {
          depthStack.push(state);
          fractalDepth++;
          state = createFreshState();
          updateHUD();
        } else if (camera.mode === 'zoom-out' && depthStack.length > 0) {
          state = depthStack.pop();
          fractalDepth = Math.max(0, fractalDepth - 1);
          updateHUD();
        }
      }
      if (p >= 1) {
        camera.mode = 'idle';
        camera.t = 0;
      }
    }

    state.elapsed += dt;
    state.phaseTime += dt;

    // 2. Gentle opening dewdrop cue at 1.3s to silently invite touch
    if (!state.introDewDone && state.elapsed >= 1.3 && state.phase === 'calm') {
      state.introDewDone = true;
      const outer = state.attached[state.attached.length - 3];
      if (outer && !outer.detached) {
        outer.wobbleV += 8.5;
        const pos = getAttachedPos(outer);
        spawnDroplets(pos.x, pos.y, 4, 'rgba(232, 250, 255, 0.95)', 65);
      }
    }

    // 3. Calm phase auto-buildup safety net (ensures Big Change < 60s even untouched!)
    if (state.phase === 'calm') {
      state.tension = Math.min(1, state.tension + dt / AUTO_TRIGGER_SECONDS);

      // Natural settling cue #1 (~13s if barely touched): pops 1 outer bud gently onto board
      if (!state.autoCue1Done && state.elapsed >= 13 && state.playerPlucks === 0) {
        state.autoCue1Done = true;
        const outer = state.attached.slice().reverse().find((n) => !n.detached);
        if (outer) {
          audio.playCreak(0.45);
          detachAttachedFloret(outer, { byPlayer: false, speed: 210, volume: 0.72 });
        }
      }

      // Natural settling cue #2 (~25s if barely touched): pops 2 buds, aiming one near water!
      if (!state.autoCue2Done && state.elapsed >= 25 && state.playerPlucks < 3) {
        state.autoCue2Done = true;
        audio.playCreak(0.6);
        const remaining = state.attached.filter((n) => !n.detached);
        if (remaining.length > 2) {
          const n1 = remaining[remaining.length - 1];
          const n2 = remaining[remaining.length - 2];
          detachAttachedFloret(n1, {
            byPlayer: false,
            vx: (layout.bowl.x - layout.rom.x) * 0.92,
            vy: (layout.bowl.y - layout.rom.y) * 0.8 + (Math.random() - 0.5) * 60,
            vz: 245,
            volume: 0.75,
          });
          detachAttachedFloret(n2, { byPlayer: false, speed: 230, volume: 0.7 });
        }
      }

      // Trigger Big Change if tension reaches 1.0 OR all but 5 buds are gone
      const remainingCount = state.attached.filter((n) => !n.detached).length;
      if (state.tension >= 1.0 || remainingCount <= 5) {
        beginBigChange();
      }
    } else if (state.phase === 'anticipation') {
      // Dramatic 1.15s organic tension tremble & warm sunlit anticipation
      state.treeSwayV += Math.sin(state.phaseTime * 42) * 1.4;
      state.sunBoost = Math.min(1, state.phaseTime / 1.15);
      for (const node of state.attached) {
        if (!node.detached) {
          node.wobbleV += (Math.random() - 0.5) * 16 * dt * 60;
        }
      }
      if (state.phaseTime >= 1.15) {
        startCascadeWave();
      }
    } else if (state.phase === 'cascading') {
      state.sunBoost = Math.min(1, state.sunBoost + dt * 1.5);
      state.cascadeTimer -= dt;
      while (state.cascadeQueue.length > 0 && state.cascadeTimer <= 0) {
        const node = state.cascadeQueue.shift();
        if (!node.detached) {
          // Send ~30% of cascading florets flying gracefully into the ceramic water bowl!
          const toBowl = (node.idx % 3 === 0) && (Math.cos(node.angle) > -0.25);
          let vx, vy, vz;
          if (toBowl) {
            const tx = layout.bowl.x + (Math.random() - 0.5) * layout.bowl.innerR * 1.15;
            const ty = layout.bowl.y + (Math.random() - 0.5) * layout.bowl.innerR * 1.15;
            const pos = getAttachedPos(node);
            const flightTime = 0.62 + Math.random() * 0.22;
            vx = (tx - pos.x) / flightTime;
            vy = (ty - pos.y) / flightTime;
            vz = 260 + Math.random() * 90;
          } else {
            const spreadA = node.angle + (Math.random() - 0.5) * 0.32;
            const spd = 230 + Math.random() * 250;
            vx = Math.cos(spreadA) * spd;
            vy = Math.sin(spreadA) * spd;
            vz = 175 + Math.random() * 140;
          }

          // Half of the bursting outer florets also cascade-split into medium/small identical copies on landing!
          const shouldSplit = node.idx >= 10 && node.idx % 2 === 0;
          detachAttachedFloret(node, {
            byPlayer: false,
            vx,
            vy,
            vz,
            splitOnLand: shouldSplit,
            quiet: true,
            volume: 0.68,
          });
        }
        // Accelerating Golden-Spiral wave cadence (~85ms -> 48ms)
        const progress = 1 - state.cascadeQueue.length / 32;
        state.cascadeTimer += 0.082 - progress * 0.036;
      }

      if (state.cascadeQueue.length === 0 && state.phaseTime > 1.2) {
        state.phase = 'aftermath';
        state.phaseTime = 0;
        updateHUD();
      }
    } else if (state.phase === 'aftermath') {
      state.sunBoost = Math.max(0.45, state.sunBoost - dt * 0.25);
    }

    // 4. Spring physics for inner fractal tree & attached buds
    state.treeSwayV += -state.treeSway * 26 * dt;
    state.treeSwayV *= Math.exp(-4.2 * dt);
    state.treeSway += state.treeSwayV * dt;

    for (const node of state.attached) {
      node.wobbleV += -node.wobble * 68 * dt;
      node.wobbleV *= Math.exp(-6.5 * dt);
      node.wobble += node.wobbleV * dt;
      node.highlight = Math.max(0, node.highlight - dt * 4);
      node.stemPop = Math.max(0, node.stemPop - dt * 3.2);
    }

    // 5. Free floret physics (3D arc, wooden board bounce/roll, water buoyancy, collisions)
    const gravity = 860;
    const margin = 24;

    for (const f of state.freeFlorets) {
      // Smooth elastic pop-in scale
      f.scalePop += (1 - f.scalePop) * Math.min(1, dt * 14);

      if (f.dragging) {
        f.bob = 0;
        continue;
      }

      // Vertical 3D hop physics
      if (f.z > 0 || f.vz > 0) {
        f.vz -= gravity * dt;
        f.z += f.vz * dt;

        if (f.z <= 0) {
          f.z = 0;
          const impact = Math.abs(f.vz);
          const landedInWater = isInBowl(f.x, f.y, f.radius * 0.35);

          if (landedInWater) {
            f.inWater = true;
            f.vz = 0;
            f.bobV = -Math.min(7, impact * 0.025);
            f.vx *= 0.42;
            f.vy *= 0.42;
            addRipple(f.x, f.y, Math.min(1.3, 0.4 + impact / 240));
            spawnDroplets(f.x, f.y, Math.min(12, Math.floor(4 + impact / 45)), 'rgba(232, 249, 255, 0.94)', 135);
            audio.playWaterPlop(f.level, Math.min(1, 0.35 + impact / 320));
            if (state.phase === 'calm') addTension(0.025);
          } else {
            f.inWater = false;
            if (impact > 95) {
              f.vz = impact * 0.34;
              audio.playWoodTap(f.level, Math.min(0.9, impact / 320));
              // Cascade secondary self-similar fracture on impact!
              if (f.splitOnLand && f.level <= 2) {
                f.splitOnLand = false;
                const child = splitFreeFloret(f, false);
                if (child && child.level === 2 && Math.random() < 0.65) {
                  child.splitOnLand = true; // Level 2 also spawns a tiny Level 3!
                }
              }
            } else {
              f.vz = 0;
            }
          }
        }
      }

      // Horizontal motion + medium-dependent drag
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vrot * dt;

      if (f.z <= 0.5) {
        if (f.inWater) {
          // Buoyant water bobbing & gentle drift
          f.bobV += -f.bob * 14 * dt;
          f.bobV *= Math.exp(-2.8 * dt);
          f.bob += f.bobV * dt;
          f.vx *= Math.exp(-2.1 * dt);
          f.vy *= Math.exp(-2.1 * dt);
          f.vrot *= Math.exp(-1.9 * dt);
          // Subtle ambient water float motion
          f.vx += Math.sin(state.elapsed * 0.9 + f.id) * 4 * dt;
          f.vy += Math.cos(state.elapsed * 0.8 + f.id * 1.3) * 4 * dt;

          // Keep floating florets smoothly inside ceramic bowl rim
          const bdx = f.x - layout.bowl.x;
          const bdy = f.y - layout.bowl.y;
          const bdist = Math.hypot(bdx, bdy);
          const maxR = layout.bowl.innerR - f.radius * 0.82;
          if (bdist > maxR && bdist > 0.1) {
            const nx = bdx / bdist;
            const ny = bdy / bdist;
            f.x = layout.bowl.x + nx * maxR;
            f.y = layout.bowl.y + ny * maxR;
            const dot = f.vx * nx + f.vy * ny;
            if (dot > 0) {
              f.vx -= 1.45 * dot * nx;
              f.vy -= 1.45 * dot * ny;
              addRipple(f.x, f.y, 0.35);
            }
          }
        } else {
          // Oak cutting board / counter rolling friction
          const drag = Math.exp(-4.6 * dt);
          f.vx *= drag;
          f.vy *= drag;
          f.vrot *= Math.exp(-4.2 * dt);

          // Check if floret rolled over rim into bowl
          if (isInBowl(f.x, f.y, f.radius * 0.55)) {
            f.inWater = true;
            addRipple(f.x, f.y, 0.72);
            spawnDroplets(f.x, f.y, 6, 'rgba(232, 249, 255, 0.92)', 100);
            audio.playWaterPlop(f.level, 0.65);
          }
        }
      } else {
        // Gentle air drag while arcing
        f.vx *= Math.exp(-0.55 * dt);
        f.vy *= Math.exp(-0.55 * dt);
      }

      // Soft screen boundaries (never lose a floret off-screen!)
      const topBound = H * 0.12 + f.radius;
      if (f.x < margin + f.radius) {
        f.x = margin + f.radius;
        f.vx = Math.abs(f.vx) * 0.5;
      } else if (f.x > W - margin - f.radius) {
        f.x = W - margin - f.radius;
        f.vx = -Math.abs(f.vx) * 0.5;
      }
      if (f.y < topBound) {
        f.y = topBound;
        f.vy = Math.abs(f.vy) * 0.5;
      } else if (f.y > H - margin - f.radius) {
        f.y = H - margin - f.radius;
        f.vy = -Math.abs(f.vy) * 0.5;
      }
    }

    // 6. Soft elastic floret-floret collisions (for tactile piles & floating clusters!)
    const n = state.freeFlorets.length;
    for (let i = 0; i < n; i++) {
      const a = state.freeFlorets[i];
      if (a.z > 14) continue;
      for (let j = i + 1; j < n; j++) {
        const b = state.freeFlorets[j];
        if (b.z > 14 || a.inWater !== b.inWater) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = (a.radius + b.radius) * 0.88;
        if (dist > 0.1 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) * 0.5;
          if (!a.dragging) {
            a.x -= nx * overlap;
            a.y -= ny * overlap;
          }
          if (!b.dragging) {
            b.x += nx * overlap;
            b.y += ny * overlap;
          }
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const sepVel = rvx * nx + rvy * ny;
          if (sepVel < 0) {
            const imp = -sepVel * 0.42;
            if (!a.dragging) {
              a.vx -= nx * imp;
              a.vy -= ny * imp;
            }
            if (!b.dragging) {
              b.vx += nx * imp;
              b.vy += ny * imp;
            }
          }
        }
      }
    }

    // 7. Update water ripples
    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const rp = state.ripples[i];
      rp.r += rp.speed * dt;
      rp.alpha -= dt * 0.72;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        state.ripples.splice(i, 1);
      }
    }

    // 8. Update droplets / mist sparkles
    for (let i = state.droplets.length - 1; i >= 0; i--) {
      const d = state.droplets[i];
      d.life += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vz -= 520 * dt;
      d.z = Math.max(0, d.z + d.vz * dt);
      d.vx *= Math.exp(-2.2 * dt);
      d.vy *= Math.exp(-2.2 * dt);
      if (d.life >= d.maxLife) {
        state.droplets.splice(i, 1);
      }
    }
  }

  // Draw the recursive Fibonacci branching stem tree underneath the Romanesco!
  function drawFractalStemTree(ctx) {
    const cx = layout.rom.x;
    const cy = layout.rom.y;
    const R = layout.rom.r;
    const swayX = Math.sin(state.treeSway) * 3;
    const swayY = Math.cos(state.treeSway * 1.3) * 1.5;

    ctx.save();
    // Soft shadow under the inner fractal stem tree
    ctx.shadowColor = 'rgba(42, 62, 22, 0.28)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 9;

    // Draw recursive tapered pale-celadon branches from center stalk -> outer twigs
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = state.attached.length - 1; i >= 0; i--) {
      const node = state.attached[i];
      const pos = getAttachedPos(node);
      let px = cx + swayX;
      let py = cy + swayY;
      if (node.parentIdx >= 0) {
        const parent = state.attached[node.parentIdx];
        const pPos = getAttachedPos(parent);
        px = pPos.x;
        py = pPos.y;
      }

      // Taper thickness geometrically with branch depth (thick core -> delicate outer twigs!)
      const thickness = Math.max(4.5, R * (0.145 * (1 - node.t * 0.68)));

      // Organic slight curve midpoint
      const mx = (px + pos.x) * 0.5 - (pos.y - py) * 0.08;
      const my = (py + pos.y) * 0.5 + (pos.x - px) * 0.08;

      // Darker celadon edge stroke for crisp 3D cylindrical stem volume
      ctx.strokeStyle = '#97ba6b';
      ctx.lineWidth = thickness + 2.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(mx, my, pos.x, pos.y);
      ctx.stroke();

      // Luminous creamy-celadon inner stem body
      ctx.strokeStyle = '#d7e7b4';
      ctx.lineWidth = thickness;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.quadraticCurveTo(mx, my, pos.x, pos.y);
      ctx.stroke();

      // Sunlit highlight ridge along top-left side of stem
      ctx.strokeStyle = 'rgba(248, 253, 232, 0.68)';
      ctx.lineWidth = Math.max(1.6, thickness * 0.32);
      ctx.beginPath();
      ctx.moveTo(px - 1.5, py - 1.5);
      ctx.quadraticCurveTo(mx - 1.5, my - 1.5, pos.x - 1.5, pos.y - 1.5);
      ctx.stroke();
    }

    ctx.shadowColor = 'transparent';

    // Central sturdy creamy-celadon stalk hub
    const hubR = R * 0.17;
    const hubG = ctx.createRadialGradient(cx - hubR * 0.25, cy - hubR * 0.25, 2, cx, cy, hubR);
    hubG.addColorStop(0, '#f3f8e0');
    hubG.addColorStop(0.6, '#d3e5ac');
    hubG.addColorStop(1, '#98bc6d');
    ctx.fillStyle = hubG;
    ctx.beginPath();
    ctx.arc(cx + swayX, cy + swayY, hubR, 0, Math.PI * 2);
    ctx.fill();

    // Clean, smooth pale-celadon circular stem tips wherever a bud has snapped off (no dark holes!)
    for (const node of state.attached) {
      if (!node.detached) continue;
      const pos = getAttachedPos(node);
      const tipR = Math.max(4.5, R * (0.062 * (1 - node.t * 0.45))) * (1 + node.stemPop * 0.35);

      ctx.fillStyle = '#97ba6b';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, tipR + 1.4, 0, Math.PI * 2);
      ctx.fill();

      const tg = ctx.createRadialGradient(pos.x - tipR * 0.25, pos.y - tipR * 0.25, 0.5, pos.x, pos.y, tipR);
      tg.addColorStop(0, '#f6fbe7');
      tg.addColorStop(0.7, '#dceab9');
      tg.addColorStop(1, '#b5d388');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, tipR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Draw shimmering morning water caustics & live ripples inside the ceramic bowl
  function drawWaterSurfaceEffects(ctx) {
    const { x: bx, y: by, innerR } = layout.bowl;
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, innerR, 0, Math.PI * 2);
    ctx.clip();

    // Gentle animated morning sunlight caustics on ceramic bowl floor
    const t = state.elapsed;
    ctx.strokeStyle = 'rgba(255, 255, 250, 0.24)';
    ctx.lineWidth = 3.2;
    for (let k = 0; k < 4; k++) {
      const ang = t * 0.32 + k * 1.57;
      const rx = bx + Math.cos(ang) * innerR * 0.24;
      const ry = by + Math.sin(ang * 0.8) * innerR * 0.22;
      ctx.beginPath();
      ctx.ellipse(
        rx,
        ry,
        innerR * (0.28 + 0.08 * Math.sin(t + k)),
        innerR * (0.16 + 0.06 * Math.cos(t * 1.1 + k)),
        ang * 0.5,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    // Live interactive expanding circular water ripples
    for (const rp of state.ripples) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${rp.alpha * 0.72})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();

      if (rp.r > 12) {
        ctx.strokeStyle = `rgba(110, 165, 185, ${rp.alpha * 0.34})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r - 5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Soft bright window reflection arc on water surface
    ctx.fillStyle = 'rgba(255, 253, 244, 0.24)';
    ctx.beginPath();
    ctx.ellipse(
      bx - innerR * 0.34,
      by - innerR * 0.36,
      innerR * 0.26,
      innerR * 0.11,
      -0.65,
      0,
      Math.PI * 2
    );
    ctx.fill();

    ctx.restore();
  }

  function drawFreeFloret(ctx, f) {
    const sprite = sprites.florets[f.level] || sprites.florets[4];
    const bobOffset = f.inWater ? Math.sin(state.elapsed * 3.1 + f.id) * 2.2 + f.bob * 2.5 : 0;
    const drawX = f.x;
    const drawY = f.y - f.z * 0.52 + bobOffset;
    const drawR = f.radius * f.scalePop * (1 + f.z * 0.004);

    // 1. Ground or water shadow
    ctx.save();
    if (f.inWater) {
      // Soft aqua ring & subtle underwater shadow
      ctx.fillStyle = 'rgba(34, 72, 82, 0.18)';
      ctx.beginPath();
      ctx.arc(f.x + 4, f.y + 6, drawR * 0.94, 0, Math.PI * 2);
      ctx.fill();

      // Shimmering water meniscus ring hugging floating floret
      ctx.strokeStyle = 'rgba(245, 253, 255, 0.52)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(drawX, drawY, drawR * 0.98, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const shadowScale = Math.max(0.7, 1 - f.z * 0.006);
      const shadowAlpha = Math.max(0.11, 0.28 - f.z * 0.003);
      ctx.fillStyle = `rgba(48, 36, 18, ${shadowAlpha})`;
      ctx.beginPath();
      ctx.ellipse(
        f.x + 5 + f.z * 0.35,
        f.y + 7 + f.z * 0.38,
        drawR * 0.92 * shadowScale,
        drawR * 0.82 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.restore();

    // 2. Self-similar Romanesco floret sprite
    ctx.save();
    ctx.translate(drawX, drawY);
    ctx.rotate(f.rot);
    ctx.drawImage(sprite, -drawR, -drawR, drawR * 2, drawR * 2);
    ctx.restore();
  }

  function render() {
    ctx.save();
    ctx.scale(dpr, dpr);

    // Apply smooth Macro Zoom camera transform when diving into or out of a mini-Romanesco!
    let fadeOverlay = 0;
    if (camera.mode === 'zoom-in' || camera.mode === 'zoom-out') {
      const p = Math.min(1, camera.t / camera.duration);
      const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;

      if (camera.mode === 'zoom-in') {
        if (!camera.onMidpointDone) {
          const z = 1 + ease * 3.8;
          const focusX = layout.rom.x + (camera.targetX - layout.rom.x) * Math.min(1, ease * 1.8);
          const focusY = layout.rom.y + (camera.targetY - layout.rom.y) * Math.min(1, ease * 1.8);
          ctx.translate(W * 0.5, H * 0.5);
          ctx.scale(z, z);
          ctx.translate(-focusX, -focusY);
        } else {
          // Settle into the new scale smoothly from slightly wide -> 1.0
          const settle = (p - 0.56) / 0.44;
          const z = 0.72 + 0.28 * (1 - Math.pow(1 - settle, 3));
          ctx.translate(layout.rom.x, layout.rom.y);
          ctx.scale(z, z);
          ctx.translate(-layout.rom.x, -layout.rom.y);
        }
      } else {
        if (!camera.onMidpointDone) {
          const z = Math.max(0.45, 1 - ease * 0.75);
          ctx.translate(layout.rom.x, layout.rom.y);
          ctx.scale(z, z);
          ctx.translate(-layout.rom.x, -layout.rom.y);
        } else {
          const settle = (p - 0.56) / 0.44;
          const z = 2.0 - 1.0 * (1 - Math.pow(1 - settle, 3));
          ctx.translate(layout.rom.x, layout.rom.y);
          ctx.scale(z, z);
          ctx.translate(-layout.rom.x, -layout.rom.y);
        }
      }

      // Soft warm sunlit cross-dissolve right at midpoint
      fadeOverlay = Math.max(0, 1 - Math.abs(p - 0.56) / 0.22);
    }

    // 1. Kitchen Countertop + Backsplash Tiles + Folded Linen Dishcloth
    ctx.drawImage(backdropCanvas, 0, 0, W, H);

    // 2. Warm Oak Cutting Board
    ctx.drawImage(
      boardAsset.canvas,
      layout.board.x - boardAsset.pad,
      layout.board.y - boardAsset.pad,
      layout.board.w + boardAsset.pad * 2,
      layout.board.h + boardAsset.pad * 2
    );

    // 3. Ceramic Bowl of Clear Water
    const bowlHalf = bowlAsset.size * 0.5;
    ctx.drawImage(
      bowlAsset.canvas,
      layout.bowl.x - bowlHalf,
      layout.bowl.y - bowlHalf,
      bowlAsset.size,
      bowlAsset.size
    );
    drawWaterSurfaceEffects(ctx);

    // 4. Ground shadow under the Whole Romanesco
    const remainingRatio = state.attached.filter((n) => !n.detached).length / state.attached.length;
    const romShadowR = layout.rom.r * (0.55 + 0.52 * remainingRatio);
    const romShadow = ctx.createRadialGradient(
      layout.rom.x + 12,
      layout.rom.y + 16,
      romShadowR * 0.1,
      layout.rom.x + 12,
      layout.rom.y + 16,
      romShadowR * 1.15
    );
    romShadow.addColorStop(0, `rgba(42, 34, 16, ${0.18 + 0.22 * remainingRatio})`);
    romShadow.addColorStop(0.65, `rgba(42, 34, 16, ${0.08 + 0.1 * remainingRatio})`);
    romShadow.addColorStop(1, 'rgba(42, 34, 16, 0)');
    ctx.fillStyle = romShadow;
    ctx.beginPath();
    ctx.arc(layout.rom.x + 12, layout.rom.y + 16, romShadowR * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // 5. Hidden Recursive Fractal Branching Stem Tree (revealed as buds pop off!)
    drawFractalStemTree(ctx);

    // 6. Attached Level-1 Romanesco Florets (outer rim -> inner apex for crisp 3D overlap)
    const spriteL1 = sprites.florets[1];
    for (let i = state.attached.length - 1; i >= 0; i--) {
      const node = state.attached[i];
      if (node.detached) continue;
      const pos = getAttachedPos(node);
      const r = node.radius;

      // Soft AO shadow beneath each attached spiral bud
      ctx.fillStyle = 'rgba(20, 48, 14, 0.34)';
      ctx.beginPath();
      ctx.arc(pos.x + r * 0.12, pos.y + r * 0.15, r * 0.94, 0, Math.PI * 2);
      ctx.fill();

      // Draw crisp self-similar Level-1 fractal cone
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate(node.angle + node.wobble * 0.08);
      const stretchScale = 1 + Math.min(0.12, Math.hypot(node.pullX, node.pullY) * 0.004);
      ctx.scale(stretchScale, stretchScale);
      ctx.drawImage(spriteL1, -r, -r, r * 2, r * 2);

      // Gentle warm rim glow when touched
      if (node.highlight > 0.02) {
        ctx.strokeStyle = `rgba(252, 255, 200, ${node.highlight * 0.55})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Free Florets (resting/rolling on board & floating in ceramic water bowl)
    // Render grounded/water florets first, then airborne/dragged florets on top
    for (const f of state.freeFlorets) {
      if (!f.dragging && f.z <= 2) drawFreeFloret(ctx, f);
    }
    for (const f of state.freeFlorets) {
      if (f.dragging || f.z > 2) drawFreeFloret(ctx, f);
    }

    // 8. Sparkling Water & Fresh Dew Droplets
    for (const d of state.droplets) {
      const alpha = Math.max(0, 1 - d.life / d.maxLife);
      ctx.fillStyle = d.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(d.x, d.y - d.z * 0.45, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 9. Warm Diagonal Morning Kitchen Window Sunbeam Overlay
    ctx.save();
    const beamAlpha = 0.095 + state.sunBoost * 0.11;
    const sunG = ctx.createLinearGradient(0, 0, W * 0.72, H * 0.78);
    sunG.addColorStop(0, `rgba(255, 248, 214, ${beamAlpha * 1.4})`);
    sunG.addColorStop(0.55, `rgba(255, 245, 205, ${beamAlpha * 0.55})`);
    sunG.addColorStop(1, 'rgba(255, 245, 205, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(0, 0, W, H);

    // Subtle macro bokeh rim when zoomed inside a mini-Romanesco (fractalDepth > 0)
    if (fractalDepth > 0) {
      const vig = ctx.createRadialGradient(
        layout.rom.x, layout.rom.y, Math.min(W, H) * 0.34,
        layout.rom.x, layout.rom.y, Math.max(W, H) * 0.72
      );
      vig.addColorStop(0, 'rgba(255, 250, 232, 0)');
      vig.addColorStop(1, 'rgba(78, 62, 34, 0.16)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();

    // Soft sunlit glow veil during macro zoom transition
    if (fadeOverlay > 0.01) {
      ctx.fillStyle = `rgba(248, 244, 226, ${fadeOverlay * 0.65})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  // Expose lightweight read-only telemetry for automated verification (zero visual footprint)
  window.__gameDebug = {
    getStatus: () => ({
      elapsed: Number(state.elapsed.toFixed(2)),
      phase: state.phase,
      tension: Number(state.tension.toFixed(3)),
      playerPlucks: state.playerPlucks,
      attachedRemaining: state.attached.filter((n) => !n.detached).length,
      freeCount: state.freeFlorets.length,
      inWaterCount: state.freeFlorets.filter((f) => f.inWater).length,
      levelsPresent: Array.from(new Set(state.freeFlorets.map((f) => f.level))).sort(),
      fractalDepth,
      bigChangeTriggeredAt: state.bigChangeTriggeredAt,
      layout: {
        rom: layout.rom,
        bowl: layout.bowl,
      },
    }),
  };

  // Boot
  computeLayout();
  state = createFreshState();
  updateHUD();

  window.addEventListener('resize', () => {
    const oldRom = layout.rom;
    const oldBowl = layout.bowl;
    computeLayout();
    if (state && oldRom && oldBowl) {
      // Gently remap free floret positions on orientation/resize
      const rx = layout.rom.x - oldRom.x;
      const ry = layout.rom.y - oldRom.y;
      for (const f of state.freeFlorets) {
        if (f.inWater) {
          f.x = layout.bowl.x + (f.x - oldBowl.x) * (layout.bowl.r / oldBowl.r);
          f.y = layout.bowl.y + (f.y - oldBowl.y) * (layout.bowl.r / oldBowl.r);
        } else {
          f.x = Math.min(W - 30, Math.max(30, f.x + rx));
          f.y = Math.min(H - 30, Math.max(H * 0.14, f.y + ry));
        }
      }
    }
  });

  // 60fps simulation loop
  let lastTime = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
