// Main game loop, engawa stage, touch interactions, and 60s Big Change choreography
(function () {
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const Audio = window.EngawaAudio;
  const Tex = window.EngawaTextures;
  const Sym = window.SymmetryEngine;

  // Viewport & cached background textures
  let W = window.innerWidth;
  let H = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let woodCanvas = null;
  let wedgeWoodCanvas = null;
  let bambooTrayCanvas = null;

  // Layout parameters computed on resize
  let layout = {
    shojiH: 88,
    gardenY: 660,
    openOx: 680,
    openOy: 350,
    infOx: 620,
    infOy: 310,
    mirrorR: 265,
    trayX: 168,
    trayY: 420,
    trayR: 118
  };

  // Game mode & Big Change state
  // mode: 'open' | 'closing' | 'infinite' | 'opening'
  let mode = 'open';
  let transitionT = 0; // 0 = open, 1 = infinite
  let bigChangeTriggeredOnce = false;
  let bigChangeProgress = 0; // 0..1; auto-reaches 1 in ~40s, faster (~15-25s) with play!
  let lastActionCreditTime = -10;
  let elapsedTime = 0;
  let sunBoost = 0; // 0..1 extra golden caustic brilliance in infinite mode

  // Symmetry state
  let currentTheta = Math.PI / 3; // Starts at D_3 (60 deg)
  let targetTheta = Math.PI / 3;
  let activeDihedralN = 3;
  let infiniteModeId = 'hex6'; // 'hex6' | 'sq8' | 'hex12'
  let resonanceFlash = 0; // 0..1 golden ring glow on exact D_n snap

  // Real objects living inside the fundamental domain (in Wedge Frame u, v)
  let objects = [];
  let nextObjId = 1;
  const MAX_OBJECTS = 9;

  // Visual effects (sparkles, ripples, floating sun-motes, hopping tray animations)
  let sparkles = [];
  let ripples = [];
  let dustMotes = [];
  let flyingDrops = [];

  // Pointer interaction state
  let activePointer = null;
  // { id, kind: 'obj' | 'mirror' | 'tray' | 'bg', obj, trayType, mirrorSide, startX, startY, x, y, lastU, lastV, moved, downTime }

  // Icon button hitboxes (computed dynamically each frame/resize; ZERO text!)
  let uiButtons = [];

  function initDustMotes() {
    dustMotes = [];
    for (let i = 0; i < 24; i++) {
      dustMotes.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1.4 + Math.random() * 2.4,
        vx: 4 + Math.random() * 7,
        vy: -2 - Math.random() * 4,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    const minDim = Math.min(W, H);
    layout.shojiH = Math.round(H * 0.115);
    layout.gardenY = Math.round(H * 0.87);

    // Generous rosette radius with comfortable breathing room above the garden beam
    layout.mirrorR = Math.round(Math.min(H * 0.33, W * 0.265));
    layout.openOx = Math.round(W * 0.59);
    layout.openOy = Math.round(layout.shojiH + (layout.gardenY - layout.shojiH) * 0.445);

    // In infinite mode, center the central real triangle nicely right of the compact side tray
    layout.infOx = Math.round(W * 0.54);
    layout.infOy = Math.round(H * 0.42);

    // Woven bamboo tray on the left side of the engawa
    layout.trayR = Math.round(Math.min(minDim * 0.16, W * 0.125));
    layout.trayX = Math.round(Math.max(layout.trayR + 28, W * 0.145));
    layout.trayY = Math.round(layout.shojiH + (layout.gardenY - layout.shojiH) * 0.52);

    // Rebuild cached procedural textures
    woodCanvas = Tex.createWoodFloorCanvas(W, H, 42);
    wedgeWoodCanvas = Tex.createWoodFloorCanvas(
      Math.ceil(layout.mirrorR * 2.4),
      Math.ceil(layout.mirrorR * 2.4),
      77
    );
    bambooTrayCanvas = Tex.createBambooTrayCanvas(layout.trayR);

    if (dustMotes.length === 0) initDustMotes();
    recomputeButtons();
  }

  function recomputeButtons() {
    uiButtons = [];
    const btnR = Math.round(Math.max(26, Math.min(32, H * 0.038)));
    const pad = Math.round(btnR + 18);
    const gap = btnR * 2 + 14;

    // Always-present top-right icons: Sound toggle & Breeze button
    uiButtons.push({
      id: 'sound',
      x: W - pad,
      y: pad,
      r: btnR,
      visible: true
    });
    uiButtons.push({
      id: 'breeze',
      x: W - pad - gap,
      y: pad,
      r: btnR,
      visible: true
    });

    // Open/Close 3rd Mirror toggle (appears after Big Change has been discovered!)
    if (bigChangeTriggeredOnce || mode === 'infinite' || mode === 'closing') {
      uiButtons.push({
        id: 'toggleMode',
        x: W - pad - gap * 2,
        y: pad,
        r: btnR,
        visible: true
      });
    }

    // In Infinite Mode, 3 pure-shape symmetry selector icons stacked gently on top-right column
    if (transitionT > 0.5) {
      const shapes = ['hex6', 'sq8', 'hex12'];
      shapes.forEach((sid, idx) => {
        uiButtons.push({
          id: 'shape_' + sid,
          shapeId: sid,
          x: W - pad,
          y: pad + gap * (idx + 1.15),
          r: btnR,
          visible: true
        });
      });
    }
  }

  // Helper: current effective symmetry configuration & triangle geometry
  function getActiveConfig() {
    const isRight = transitionT > 0.15 && Sym.INFINITE_MODES[infiniteModeId].isRightTriangle;
    const theta = currentTheta;
    const phi0 = Sym.getPhi0(theta, isRight);
    const geom = Sym.getTriangleGeometry(theta, layout.mirrorR, isRight);
    const ease = smoothstep(transitionT);
    const ox = lerp(layout.openOx, layout.infOx, ease);
    const oy = lerp(layout.openOy, layout.infOy, ease);
    const camScale = lerp(1.0, 1.08, ease);
    return { isRight, theta, phi0, geom, ox, oy, camScale, ease };
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(t) {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
  }

  // Spawn a real treasure inside the fundamental triangle
  function spawnObject(typeId, u, v, vu = 0, vv = 0) {
    const def = Tex.TREASURE_TYPES.find((t) => t.id === typeId) || Tex.TREASURE_TYPES[0];
    const scaleFactor = Math.max(0.78, Math.min(1.12, layout.mirrorR / 260));
    const obj = {
      id: nextObjId++,
      typeId: def.id,
      radius: def.radius * scaleFactor,
      friction: def.friction,
      bounciness: def.bounciness,
      sound: def.sound,
      u,
      v,
      vu,
      vv,
      angle: (Math.random() - 0.5) * 0.9,
      vAngle: (Math.random() - 0.5) * 1.2,
      dragging: false,
      lift: 0,
      spawnPop: 1.0
    };
    const cfg = getActiveConfig();
    const clamped = Sym.clampPointInside(obj.u, obj.v, cfg.geom, obj.radius);
    obj.u = clamped.u;
    obj.v = clamped.v;

    if (objects.length >= MAX_OBJECTS) {
      objects.shift();
    }
    objects.push(obj);
    return obj;
  }

  // Populate initial charming engawa arrangement inside the real D_3 mirror wedge
  function populateInitialTreasures() {
    objects = [];
    const cfg = getActiveConfig();
    const h = cfg.geom.h;

    // 4 visually distinct, high-contrast real treasures (mostly asymmetric!)
    spawnObject('marble', h * 0.62, h * 0.16, 48, 86);
    spawnObject('crane', h * 0.44, h * 0.14, 0, 0);
    spawnObject('camellia', h * 0.78, h * 0.31, 0, 0);
    spawnObject('ohajiki', h * 0.75, h * 0.08, -16, 18);

    // Give the crane a crisp readable orientation so mirror flip is immediately clear
    if (objects[1]) objects[1].angle = -0.22;
    if (objects[2]) objects[2].angle = 0.35;
  }

  // Credit player's simple action toward the Big Change (with brief throttle so it feels organic)
  function creditPlayAction(amount = 0.12) {
    if (bigChangeTriggeredOnce || mode !== 'open') return;
    if (elapsedTime - lastActionCreditTime < 0.65) return;
    lastActionCreditTime = elapsedTime;
    bigChangeProgress = Math.min(1, bigChangeProgress + amount);
    if (bigChangeProgress >= 1) {
      triggerBigChange();
    }
  }

  // Trigger the Big Change: 3rd mirror closes -> Infinite Kaleidoscope!
  function triggerBigChange() {
    if (mode === 'closing' || mode === 'infinite') return;
    bigChangeTriggeredOnce = true;
    bigChangeProgress = 1;
    mode = 'closing';

    // Pick the nearest exact Euclidean triangle reflection group to current mirror angle
    if (currentTheta > (Math.PI / 3 + Math.PI / 4) / 2) {
      infiniteModeId = 'hex6';
    } else if (currentTheta > (Math.PI / 4 + Math.PI / 6) / 2) {
      infiniteModeId = 'sq8';
    } else {
      infiniteModeId = 'hex12';
    }
    const infCfg = Sym.INFINITE_MODES[infiniteModeId];
    targetTheta = infCfg.theta;
    activeDihedralN = infCfg.n;

    Audio.playBigChangeBloom();
    recomputeButtons();

    // Burst golden prism sparkles along the closing mirror edge
    const cfg = getActiveConfig();
    for (let i = 0; i < 18; i++) {
      const f = i / 17;
      const u = lerp(cfg.geom.A.u, cfg.geom.B.u, f);
      const v = lerp(cfg.geom.A.v, cfg.geom.B.v, f);
      emitSparkleWedge(u, v, '#fff2b0', 1.35);
    }

    // Gentle breeze impulse after click-shut so hundreds of reflected treasures glide smoothly!
    setTimeout(() => {
      if (mode === 'closing' || mode === 'infinite') {
        applyGentleBreeze(0.85, false);
      }
    }, 520);
  }

  // Open the 3rd mirror back out to the full sunlit engawa
  function openBackToEngawa() {
    if (mode === 'open' || mode === 'opening') return;
    mode = 'opening';
    // Return to matching dihedral open angle
    const infCfg = Sym.INFINITE_MODES[infiniteModeId];
    targetTheta = infCfg.theta;
    activeDihedralN = infCfg.n;
    Audio.playOpenMirrors();
    recomputeButtons();
  }

  // Switch between the 3 infinite kaleidoscope symmetry groups (hex6 / sq8 / hex12)
  function switchInfiniteShape(shapeId) {
    if (!Sym.INFINITE_MODES[shapeId]) return;
    infiniteModeId = shapeId;
    const infCfg = Sym.INFINITE_MODES[shapeId];
    targetTheta = infCfg.theta;
    activeDihedralN = infCfg.n;
    resonanceFlash = 1.0;
    Audio.playDihedralSnap(infCfg.n);
    applyGentleBreeze(0.5, false);
  }

  // Gentle real engawa breeze nudging all treasures to roll & flutter in symmetry
  function applyGentleBreeze(strength = 1.0, playSound = true) {
    if (playSound) Audio.playBreeze();
    const cfg = getActiveConfig();
    const baseAngle = Math.random() * Math.PI * 2;
    for (const obj of objects) {
      if (obj.dragging) continue;
      const a = baseAngle + (Math.random() - 0.5) * 1.4;
      const speed = (145 + Math.random() * 145) * strength;
      obj.vu += Math.cos(a) * speed;
      obj.vv += Math.sin(a) * speed;
      obj.vAngle += (Math.random() - 0.5) * 6.5 * strength;
    }
    // Emit a soft ripple at centroid
    const c = Sym.getTriangleCentroid(cfg.geom);
    ripples.push({ u: c.u, v: c.v, r: 8, maxR: cfg.geom.h * 0.9, alpha: 0.75 });
  }

  function emitSparkleWedge(u, v, color = '#fff5c8', scale = 1) {
    sparkles.push({
      u,
      v,
      vu: (Math.random() - 0.5) * 45,
      vv: (Math.random() - 0.5) * 45,
      life: 1.0,
      decay: 1.3 + Math.random() * 0.9,
      size: (4 + Math.random() * 4.5) * scale,
      color
    });
  }

  function playObjectSound(obj, intensity = 0.65) {
    if (obj.sound === 'glass') Audio.playGlassClink(intensity, 0.9 + (obj.id % 4) * 0.08);
    else if (obj.sound === 'bell') Audio.playBellChime(intensity);
    else if (obj.sound === 'flutter') Audio.playFlutter();
    else Audio.playWoodTap(intensity);
  }

  // Compute positions of the 7 treasures resting inside the woven bamboo tray
  // (Adapts seamlessly between round tray on open engawa and sleek left crescent shelf in infinite mode!)
  function getTrayItemPositions() {
    const items = [];
    const types = Tex.TREASURE_TYPES;
    const ease = smoothstep(transitionT);

    if (ease < 0.5) {
      // Round bamboo tray on the sunlit engawa
      const cx = layout.trayX;
      const cy = layout.trayY;
      const ringR = layout.trayR * 0.56;
      const itemR = Math.max(17, Math.min(23, layout.trayR * 0.195));
      // 1 in center, 6 around ring
      items.push({ typeId: types[0].id, x: cx, y: cy, r: itemR });
      for (let i = 1; i < types.length; i++) {
        const a = -Math.PI / 2 + ((i - 1) / 6) * Math.PI * 2;
        items.push({
          typeId: types[i].id,
          x: cx + Math.cos(a) * ringR,
          y: cy + Math.sin(a) * ringR,
          r: itemR
        });
      }
    } else {
      // Compact vertical wooden-bamboo crescent shelf along left edge in Infinite Mode
      const shelfX = 48;
      const totalH = Math.min(H * 0.72, 480);
      const startY = (H - totalH) / 2 + totalH / (types.length * 2);
      const stepY = totalH / types.length;
      const itemR = Math.max(17, Math.min(22, stepY * 0.34));
      for (let i = 0; i < types.length; i++) {
        items.push({
          typeId: types[i].id,
          x: shelfX,
          y: startY + i * stepY,
          r: itemR
        });
      }
    }
    return items;
  }

  // Compute screen positions of the 4 inlaid brass angle studs on the wood floor (Open Mode)
  function getBrassStudPositions() {
    const studs = [];
    const studR = layout.mirrorR + 40;
    for (const stop of Sym.DIHEDRAL_STOPS) {
      // Placed cleanly along the right-side mirror sweep arc with generous touch spacing
      const angle = Math.PI / 2 - stop.theta / 2;
      studs.push({
        n: stop.n,
        theta: stop.theta,
        x: layout.openOx + Math.cos(angle) * studR,
        y: layout.openOy + Math.sin(angle) * studR,
        r: 15
      });
    }
    return studs;
  }

  // ==================== INPUT HANDLING (TAP & DRAG ONLY) ====================

  function getPointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  function handlePointerDown(e) {
    e.preventDefault();
    Audio.unlock();
    const pos = getPointerPos(e);
    const cfg = getActiveConfig();

    // 1. Check minimal icon-only UI buttons first
    for (const b of uiButtons) {
      if (!b.visible) continue;
      if (Math.hypot(pos.x - b.x, pos.y - b.y) <= b.r + 12) {
        if (b.id === 'sound') {
          Audio.setEnabled(!Audio.isEnabled());
          if (Audio.isEnabled()) Audio.playWoodTap(0.5, 1.15);
        } else if (b.id === 'breeze') {
          applyGentleBreeze(1.0, true);
          creditPlayAction(0.14);
        } else if (b.id === 'toggleMode') {
          if (mode === 'infinite' || mode === 'closing') openBackToEngawa();
          else triggerBigChange();
        } else if (b.shapeId) {
          switchInfiniteShape(b.shapeId);
        }
        return;
      }
    }

    // 2. Check Bamboo Tray treasures (tap or drag to add into real wedge!)
    const trayItems = getTrayItemPositions();
    for (const item of trayItems) {
      if (Math.hypot(pos.x - item.x, pos.y - item.y) <= item.r + 14) {
        Audio.playPickup();
        activePointer = {
          id: e.pointerId,
          kind: 'tray',
          trayType: item.typeId,
          startX: pos.x,
          startY: pos.y,
          x: pos.x,
          y: pos.y,
          moved: false,
          downTime: performance.now()
        };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    // 3. In Open Mode: Check Mirror Brass Handles, Brass Angle Studs, and Rising 3rd Mirror Flap
    if (mode === 'open') {
      const tipA = Sym.wedgeToScreen(cfg.geom.A.u, cfg.geom.A.v, cfg.ox, cfg.oy, cfg.phi0, cfg.camScale);
      const tipB = Sym.wedgeToScreen(cfg.geom.B.u, cfg.geom.B.v, cfg.ox, cfg.oy, cfg.phi0, cfg.camScale);

      if (Math.hypot(pos.x - tipA.x, pos.y - tipA.y) <= 36) {
        Audio.playWoodTap(0.45, 1.1);
        activePointer = { id: e.pointerId, kind: 'mirror', mirrorSide: 'A', x: pos.x, y: pos.y };
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (Math.hypot(pos.x - tipB.x, pos.y - tipB.y) <= 36) {
        Audio.playWoodTap(0.45, 1.1);
        activePointer = { id: e.pointerId, kind: 'mirror', mirrorSide: 'B', x: pos.x, y: pos.y };
        canvas.setPointerCapture(e.pointerId);
        return;
      }

      // Check brass angle click-studs inlaid in the wood floor
      const studs = getBrassStudPositions();
      for (const st of studs) {
        if (Math.hypot(pos.x - st.x, pos.y - st.y) <= 28) {
          targetTheta = st.theta;
          activeDihedralN = st.n;
          resonanceFlash = 1.0;
          Audio.playDihedralSnap(st.n);
          creditPlayAction(0.16);
          return;
        }
      }

      // Check tapping the rising 3rd mirror flap (once somewhat lifted, tapping it closes it!)
      const flapY = cfg.oy + cfg.geom.h * cfg.camScale;
      const halfSpan = Math.abs(tipA.x - tipB.x) * 0.5;
      if (
        bigChangeProgress >= 0.32 &&
        Math.abs(pos.x - cfg.ox) <= halfSpan + 14 &&
        pos.y >= flapY - 12 &&
        pos.y <= flapY + 56
      ) {
        triggerBigChange();
        return;
      }
    }

    // 4. Check real treasures inside the fundamental triangle (generous hit radius for 5-year-old!)
    const wPt = Sym.screenToWedge(pos.x, pos.y, cfg.ox, cfg.oy, cfg.phi0, cfg.camScale);
    let bestObj = null;
    let bestDist = Infinity;
    for (const obj of objects) {
      const d = Math.hypot(wPt.u - obj.u, wPt.v - obj.v);
      if (d <= obj.radius + 22 && d < bestDist) {
        bestDist = d;
        bestObj = obj;
      }
    }

    if (bestObj) {
      bestObj.dragging = true;
      bestObj.vu = 0;
      bestObj.vv = 0;
      Audio.playPickup();
      activePointer = {
        id: e.pointerId,
        kind: 'obj',
        obj: bestObj,
        startX: pos.x,
        startY: pos.y,
        x: pos.x,
        y: pos.y,
        lastU: wPt.u,
        lastV: wPt.v,
        velU: 0,
        velV: 0,
        moved: false,
        downTime: performance.now()
      };
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    // 5. Tapping/swirling anywhere else (empty wedge OR reflected mirror space!)
    // Always creates a joyful immediate physical response — zero dead zones!
    const clampedTap = Sym.clampPointInside(wPt.u, wPt.v, cfg.geom, 14);
    const inWedge = Sym.isPointInTriangle(wPt.u, wPt.v, cfg.geom, 24);
    const rippleU = inWedge ? clampedTap.u : Sym.getTriangleCentroid(cfg.geom).u;
    const rippleV = inWedge ? clampedTap.v : Sym.getTriangleCentroid(cfg.geom).v;

    ripples.push({ u: rippleU, v: rippleV, r: 6, maxR: cfg.geom.h * 0.72, alpha: 0.85 });
    for (let i = 0; i < 6; i++) emitSparkleWedge(rippleU, rippleV, '#fff6cc', 0.9);

    // Gently push nearby objects radially away from the tap (or swirl them in mirror space)
    for (const obj of objects) {
      const du = obj.u - rippleU;
      const dv = obj.v - rippleV;
      const d = Math.hypot(du, dv) || 1;
      const kick = inWedge ? Math.max(70, 220 - d * 0.7) : 135;
      obj.vu += (du / d) * kick + (Math.random() - 0.5) * 45;
      obj.vv += (dv / d) * kick + (Math.random() - 0.5) * 45;
      obj.vAngle += (Math.random() - 0.5) * 6;
    }
    Audio.playGlassClink(0.45, 1.15);
    creditPlayAction(0.11);

    activePointer = {
      id: e.pointerId,
      kind: 'bg',
      startX: pos.x,
      startY: pos.y,
      x: pos.x,
      y: pos.y,
      lastX: pos.x,
      lastY: pos.y
    };
    canvas.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e) {
    if (!activePointer || activePointer.id !== e.pointerId) return;
    e.preventDefault();
    const pos = getPointerPos(e);
    const cfg = getActiveConfig();

    if (Math.hypot(pos.x - activePointer.startX, pos.y - activePointer.startY) > 10) {
      activePointer.moved = true;
    }
    activePointer.x = pos.x;
    activePointer.y = pos.y;

    if (activePointer.kind === 'obj') {
      const wPt = Sym.screenToWedge(pos.x, pos.y, cfg.ox, cfg.oy, cfg.phi0, cfg.camScale);
      const clamped = Sym.clampPointInside(wPt.u, wPt.v, cfg.geom, activePointer.obj.radius);
      const du = clamped.u - activePointer.obj.u;
      const dv = clamped.v - activePointer.obj.v;
      activePointer.velU = activePointer.velU * 0.5 + du * 24;
      activePointer.velV = activePointer.velV * 0.5 + dv * 24;
      activePointer.obj.u = clamped.u;
      activePointer.obj.v = clamped.v;
      activePointer.obj.angle += (du - dv) * 0.012;
      activePointer.lastU = clamped.u;
      activePointer.lastV = clamped.v;
      if (Math.hypot(du, dv) > 3 && Math.random() < 0.35) {
        emitSparkleWedge(clamped.u, clamped.v, '#fff5cc', 0.7);
      }
    } else if (activePointer.kind === 'mirror' && mode === 'open') {
      // Compute smooth angle symmetrically around straight-down (+PI/2)
      const ang = Math.atan2(pos.y - cfg.oy, pos.x - cfg.ox);
      let half = Math.abs(ang - Math.PI / 2);
      if (half > Math.PI) half = Math.PI * 2 - half;
      const newTheta = Math.max(Math.PI / 6.5, Math.min(Math.PI / 1.85, half * 2));
      currentTheta = newTheta;
      targetTheta = newTheta;

      // Subtle chime if crossing an exact dihedral stop
      for (const stop of Sym.DIHEDRAL_STOPS) {
        if (Math.abs(newTheta - stop.theta) < 0.025 && activeDihedralN !== stop.n) {
          activeDihedralN = stop.n;
          resonanceFlash = 0.7;
          Audio.playDihedralSnap(stop.n);
        }
      }
    } else if (activePointer.kind === 'bg') {
      // Gentle finger-swirl across the reflected world nudges the real objects softly!
      const dx = pos.x - activePointer.lastX;
      const dy = pos.y - activePointer.lastY;
      activePointer.lastX = pos.x;
      activePointer.lastY = pos.y;
      if (Math.hypot(dx, dy) > 2) {
        for (const obj of objects) {
          obj.vu += dy * 2.2;
          obj.vv -= dx * 2.2;
          obj.vAngle += (dx + dy) * 0.03;
        }
      }
    }
  }

  function handlePointerUp(e) {
    if (!activePointer || activePointer.id !== e.pointerId) return;
    e.preventDefault();
    const pos = getPointerPos(e);
    const cfg = getActiveConfig();

    if (activePointer.kind === 'obj') {
      const obj = activePointer.obj;
      obj.dragging = false;
      if (!activePointer.moved) {
        // Playful tap-spin & pop!
        const a = Math.random() * Math.PI * 2;
        const speed = obj.typeId === 'marble' ? 240 : 145;
        obj.vu = Math.cos(a) * speed;
        obj.vv = Math.sin(a) * speed;
        obj.vAngle = (Math.random() > 0.5 ? 1 : -1) * 8.5;
        obj.spawnPop = 0.55;
        playObjectSound(obj, 0.85);
        for (let i = 0; i < 5; i++) emitSparkleWedge(obj.u, obj.v, '#fff2b4', 0.9);
      } else {
        // Gentle flick velocity (clamped to keep physics lush and realistic)
        const maxV = 420;
        const speed = Math.hypot(activePointer.velU, activePointer.velV);
        const s = speed > maxV ? maxV / speed : 1;
        obj.vu = activePointer.velU * s;
        obj.vv = activePointer.velV * s;
        playObjectSound(obj, Math.min(0.8, 0.35 + speed / 500));
      }
      creditPlayAction(0.12);
    } else if (activePointer.kind === 'tray') {
      const c = Sym.getTriangleCentroid(cfg.geom);
      const wPt = Sym.screenToWedge(pos.x, pos.y, cfg.ox, cfg.oy, cfg.phi0, cfg.camScale);

      if (activePointer.moved && Sym.isPointInTriangle(wPt.u, wPt.v, cfg.geom, 35)) {
        // Dropped right into the real wedge!
        const dropped = spawnObject(activePointer.trayType, wPt.u, wPt.v, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60);
        playObjectSound(dropped, 0.8);
        for (let i = 0; i < 6; i++) emitSparkleWedge(dropped.u, dropped.v, '#fff4bf', 1.0);
      } else {
        // Tapped on tray -> hop in a charming physical arc into the real wedge!
        const jitterU = (Math.random() - 0.5) * cfg.geom.h * 0.35;
        const jitterV = (Math.random() - 0.5) * cfg.geom.h * 0.25;
        const target = Sym.clampPointInside(c.u + jitterU, c.v + jitterV, cfg.geom, 24);
        const endScreen = Sym.wedgeToScreen(target.u, target.v, cfg.ox, cfg.oy, cfg.phi0, cfg.camScale);
        flyingDrops.push({
          typeId: activePointer.trayType,
          sx: pos.x,
          sy: pos.y,
          ex: endScreen.x,
          ey: endScreen.y,
          targetU: target.u,
          targetV: target.v,
          t: 0
        });
      }
      creditPlayAction(0.14);
    } else if (activePointer.kind === 'mirror' && mode === 'open') {
      // Gently snap to the nearest exact Dihedral Group D_n angle on release!
      let nearest = Sym.DIHEDRAL_STOPS[1];
      let bestDiff = Infinity;
      for (const stop of Sym.DIHEDRAL_STOPS) {
        const diff = Math.abs(currentTheta - stop.theta);
        if (diff < bestDiff) {
          bestDiff = diff;
          nearest = stop;
        }
      }
      targetTheta = nearest.theta;
      activeDihedralN = nearest.n;
      resonanceFlash = 1.0;
      Audio.playDihedralSnap(nearest.n);
      creditPlayAction(0.16);
    }

    activePointer = null;
  }

  canvas.addEventListener('pointerdown', handlePointerDown, { passive: false });
  canvas.addEventListener('pointermove', handlePointerMove, { passive: false });
  canvas.addEventListener('pointerup', handlePointerUp, { passive: false });
  canvas.addEventListener('pointercancel', handlePointerUp, { passive: false });

  // ==================== UPDATE SIMULATION ====================

  function update(dt, realDt) {
    elapsedTime += realDt;

    // 1. Passive safety-net progression toward Big Change (uses wall-clock time: guaranteed < 40s even untouched!)
    if (!bigChangeTriggeredOnce && mode === 'open') {
      bigChangeProgress += realDt / 38.0;
      if (bigChangeProgress >= 1.0) {
        triggerBigChange();
      }
    }

    // 2. Smooth mode transitions (open <-> infinite)
    const prevAboveHalf = transitionT > 0.5;
    if (mode === 'closing') {
      transitionT = Math.min(1, transitionT + realDt / 1.45);
      if (transitionT >= 1) {
        mode = 'infinite';
        recomputeButtons();
      }
    } else if (mode === 'opening') {
      transitionT = Math.max(0, transitionT - realDt / 1.05);
      if (transitionT <= 0) {
        mode = 'open';
        recomputeButtons();
      }
    }
    if ((transitionT > 0.5) !== prevAboveHalf) {
      recomputeButtons();
    }

    // Smooth sun caustic intensity
    const targetSun = mode === 'infinite' || mode === 'closing' ? 1 : bigChangeProgress * 0.35;
    sunBoost += (targetSun - sunBoost) * Math.min(1, dt * 3.5);

    // Smooth dihedral angle glide (unless actively dragging mirror)
    if (!activePointer || activePointer.kind !== 'mirror') {
      currentTheta += (targetTheta - currentTheta) * Math.min(1, dt * 9.5);
    }
    resonanceFlash = Math.max(0, resonanceFlash - dt * 1.4);

    const cfg = getActiveConfig();
    const isClosed = transitionT > 0.25;

    // 3. Update flying tray-to-wedge arc drops
    for (let i = flyingDrops.length - 1; i >= 0; i--) {
      const f = flyingDrops[i];
      f.t += dt * 2.5;
      if (f.t >= 1) {
        const dropped = spawnObject(f.typeId, f.targetU, f.targetV, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90);
        playObjectSound(dropped, 0.78);
        for (let k = 0; k < 6; k++) emitSparkleWedge(dropped.u, dropped.v, '#fff4be', 1.0);
        flyingDrops.splice(i, 1);
      }
    }

    // 4. Physics update for all real treasures inside the fundamental triangle
    for (const obj of objects) {
      obj.lift += ((obj.dragging ? 1 : 0) - obj.lift) * Math.min(1, dt * 14);
      obj.spawnPop = Math.max(0, obj.spawnPop - dt * 3.2);

      if (!obj.dragging) {
        obj.u += obj.vu * dt;
        obj.v += obj.vv * dt;
        obj.angle += obj.vAngle * dt;

        // Rolling marbles spin visually in sync with movement
        if (obj.typeId === 'marble') {
          obj.angle += (obj.vu - obj.vv) * dt * 0.032;
        }

        const drag = Math.pow(obj.friction, dt * 60);
        obj.vu *= drag;
        obj.vv *= drag;
        obj.vAngle *= Math.pow(0.94, dt * 60);

        if (Math.hypot(obj.vu, obj.vv) < 2) {
          obj.vu = 0;
          obj.vv = 0;
        }
      }

      const impacts = Sym.constrainAndBounce(obj, cfg.geom, isClosed, 2);
      for (const imp of impacts) {
        const intensity = Math.min(1, imp.speed / 280);
        playObjectSound(obj, intensity * 0.75);
        emitSparkleWedge(imp.u, imp.v, '#ffffff', 0.85);
      }
    }

    // Object-to-object elastic collisions
    Sym.resolveObjectCollisions(objects, (a, b, relSpeed) => {
      const intensity = Math.min(0.85, relSpeed / 260);
      playObjectSound(a.sound === 'glass' || a.sound === 'bell' ? a : b, intensity);
      emitSparkleWedge((a.u + b.u) * 0.5, (a.v + b.v) * 0.5, '#fff6d0', 0.75);
    });

    // 5. Update sparkles & ripples
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i];
      s.u += s.vu * dt;
      s.v += s.vv * dt;
      s.life -= s.decay * dt;
      if (s.life <= 0) sparkles.splice(i, 1);
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += dt * 185;
      rp.alpha -= dt * 1.15;
      if (rp.alpha <= 0 || rp.r > rp.maxR) ripples.splice(i, 1);
    }

    // 6. Gentle floating sunlit dust motes
    for (const m of dustMotes) {
      m.x += m.vx * dt;
      m.y += (m.vy + Math.sin(elapsedTime * 1.2 + m.phase) * 4) * dt;
      if (m.x > W + 10) m.x = -10;
      if (m.y < -10) m.y = H + 10;
      if (m.y > H + 10) m.y = -10;
    }
  }

  // ==================== RENDERING ====================

  // Draws the contents of the fundamental wedge/triangle in local Wedge Frame (u, v)
  function drawWedgeContents(targetCtx, geom, depth, isMirrored, isInfiniteTile, phi0) {
    const r = geom.R;

    // 1. Real cedar wood floor inside the wedge (counter-rotated by -phi0 so k=0 aligns horizontally with real engawa!)
    if (wedgeWoodCanvas) {
      targetCtx.save();
      if (typeof phi0 === 'number') {
        targetCtx.rotate(-phi0);
      }
      targetCtx.drawImage(wedgeWoodCanvas, -r * 1.15, -r * 0.2, r * 2.3, r * 2.3);
      targetCtx.restore();
    } else {
      targetCtx.fillStyle = '#d3a26c';
      targetCtx.fillRect(-10, -10, r + 20, r + 20);
    }

    // 2. Warm diagonal sunlight patch inside the wedge (brightens beautifully in Infinite Mode!)
    const sunGrad = targetCtx.createLinearGradient(0, 0, geom.h, geom.h * 0.5);
    sunGrad.addColorStop(0, `rgba(255, 246, 206, ${0.14 + sunBoost * 0.22})`);
    sunGrad.addColorStop(0.55, `rgba(255, 232, 168, ${0.06 + sunBoost * 0.12})`);
    sunGrad.addColorStop(1, 'rgba(255, 224, 150, 0)');
    targetCtx.fillStyle = sunGrad;
    targetCtx.fillRect(-10, -10, r + 20, r + 20);

    // 3. Soft touch ripples inside the wedge
    for (const rp of ripples) {
      targetCtx.save();
      targetCtx.strokeStyle = `rgba(255, 248, 210, ${Math.max(0, rp.alpha * 0.72)})`;
      targetCtx.lineWidth = 2.4;
      targetCtx.beginPath();
      targetCtx.arc(rp.u, rp.v, rp.r, 0, Math.PI * 2);
      targetCtx.stroke();
      targetCtx.restore();
    }

    // 4. All real treasures
    for (const obj of objects) {
      targetCtx.save();
      targetCtx.translate(obj.u, obj.v);
      targetCtx.rotate(obj.angle);
      const popScale = 1 + Math.sin(obj.spawnPop * Math.PI) * 0.16;
      targetCtx.scale(popScale, popScale);
      Tex.drawTreasure(targetCtx, obj.typeId, obj.radius, {
        sunBoost,
        lifted: obj.lift
      });
      targetCtx.restore();
    }

    // 5. Mirror-impact & sun sparkles
    for (const s of sparkles) {
      targetCtx.save();
      targetCtx.globalAlpha = Math.max(0, s.life);
      targetCtx.fillStyle = s.color;
      targetCtx.translate(s.u, s.v);
      targetCtx.beginPath();
      const sz = s.size;
      targetCtx.moveTo(0, -sz);
      targetCtx.lineTo(sz * 0.28, -sz * 0.28);
      targetCtx.lineTo(sz, 0);
      targetCtx.lineTo(sz * 0.28, sz * 0.28);
      targetCtx.lineTo(0, sz);
      targetCtx.lineTo(-sz * 0.28, sz * 0.28);
      targetCtx.lineTo(-sz, 0);
      targetCtx.lineTo(-sz * 0.28, -sz * 0.28);
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.restore();
    }

    // 6. Authentic silvered-glass mirror optical depth!
    // Real wedge (depth 0) is warmest & brightest; each mirror bounce adds subtle real silver-emerald glass depth
    if (depth > 0) {
      const tintAlpha = Math.min(0.28, 0.055 + depth * 0.032);
      targetCtx.fillStyle = `rgba(175, 212, 210, ${tintAlpha * 0.45})`;
      targetCtx.fillRect(-10, -10, r + 20, r + 20);
      targetCtx.fillStyle = `rgba(34, 48, 54, ${tintAlpha * 0.52})`;
      targetCtx.fillRect(-10, -10, r + 20, r + 20);
    }
  }

  // Draw Open Mode circular D_n rosette centered at (ox, oy)
  function drawOpenRosette(cfg) {
    const { ox, oy, theta, phi0, geom, camScale } = cfg;
    const R = geom.R * camScale;

    // Soft circular base shadow on the cedar floor
    ctx.save();
    ctx.fillStyle = 'rgba(62, 34, 12, 0.22)';
    ctx.beginPath();
    ctx.arc(ox - 5, oy + 9, R + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Clipped circular mirror reflection field
    ctx.save();
    ctx.beginPath();
    ctx.arc(ox, oy, R, 0, Math.PI * 2);
    ctx.clip();

    ctx.translate(ox, oy);
    ctx.scale(camScale, camScale);
    ctx.rotate(phi0);

    // Draw all reflected sectors k != 0 around the circle
    const maxK = Math.ceil(Math.PI / theta) + 1;
    // Draw furthest reflections first, closest last
    const sectorOrder = [];
    for (let d = maxK; d >= 1; d--) {
      sectorOrder.push(d);
      sectorOrder.push(-d);
    }

    for (const k of sectorOrder) {
      // Check if sector falls completely past back seam +/- PI from wedge center (theta/2)
      const secCenter = k * theta + theta / 2;
      const diffFromCenter = secCenter - theta / 2;
      if (Math.abs(diffFromCenter) > Math.PI + theta) continue;

      ctx.save();
      // Clip to half-plane side so non-integer angles meet cleanly at the back seam (angle theta/2 + PI)
      const backAngle = theta / 2 + Math.PI;
      if (Math.abs(diffFromCenter) > Math.PI - theta) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        if (k > 0) {
          ctx.arc(0, 0, geom.R + 10, theta / 2, backAngle, false);
        } else {
          ctx.arc(0, 0, geom.R + 10, backAngle, theta / 2 + Math.PI * 2, false);
        }
        ctx.closePath();
        ctx.clip();
      }

      Sym.applyDihedralTransform(ctx, k, theta);

      // Clip to sector [0, theta] with tiny overlap pad to prevent seams
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, geom.R + 2, -0.004, theta + 0.004);
      ctx.closePath();
      ctx.clip();

      drawWedgeContents(ctx, geom, Math.abs(k), (k & 1) === 1, false, phi0);

      // Subtle beveled mirror reflection seam line
      ctx.strokeStyle = 'rgba(255, 248, 224, 0.16)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(geom.R, 0);
      ctx.stroke();

      ctx.restore();
    }

    // Subtle glass specular reflection sweep across the mirrored area (excluding real wedge)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, geom.R, theta, Math.PI * 2, false);
    ctx.closePath();
    ctx.clip();

    const glassSheen = ctx.createLinearGradient(-geom.R, -geom.R, geom.R, geom.R);
    glassSheen.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    glassSheen.addColorStop(0.35, 'rgba(235, 250, 255, 0.04)');
    glassSheen.addColorStop(0.55, 'rgba(255, 255, 255, 0.11)');
    glassSheen.addColorStop(1, 'rgba(180, 220, 220, 0.03)');
    ctx.fillStyle = glassSheen;
    ctx.fillRect(-geom.R, -geom.R, geom.R * 2, geom.R * 2);
    ctx.restore();

    // Draw the REAL fundamental wedge k = 0 on top (100% warm, crisp, un-tinted!)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, geom.R + 2, -0.002, theta + 0.002);
    ctx.closePath();
    ctx.clip();
    drawWedgeContents(ctx, geom, 0, false, false, phi0);
    ctx.restore();

    ctx.restore(); // end circular clip

    // Golden resonance shimmer ring when mirrors lock into an exact D_n angle!
    if (resonanceFlash > 0.01) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 234, 142, ${resonanceFlash * 0.78})`;
      ctx.lineWidth = 4 + resonanceFlash * 6;
      ctx.beginPath();
      ctx.arc(ox, oy, R + (1 - resonanceFlash) * 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle rim framing the reflected mirror horizon
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 245, 220, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox, oy, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Draw the real wooden-framed hinged mirrors (2 open mirrors + rising/closing 3rd mirror!)
  function drawWoodenMirrorFrames(cfg) {
    const { ox, oy, phi0, geom, camScale, ease } = cfg;
    const O = { x: ox, y: oy };
    const A = Sym.wedgeToScreen(geom.A.u, geom.A.v, ox, oy, phi0, camScale);
    const B = Sym.wedgeToScreen(geom.B.u, geom.B.v, ox, oy, phi0, camScale);
    const C = { x: (O.x + A.x + B.x) / 3, y: (O.y + A.y + B.y) / 3 };

    // Helper: draw one thick walnut/hinoki wooden mirror wall cleanly on the OUTSIDE of the real triangle,
    // with the bright reflective silver-glass edge facing strictly INWARD toward centroid C!
    function drawMirrorBar(p1, p2) {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);
      // 2D cross product: > 0 means centroid C is on +Y side (inward = +Y, outward = -Y)
      const cross = dx * (C.y - p1.y) - dy * (C.x - p1.x);
      const outSign = cross >= 0 ? -1 : 1; // direction extending OUTSIDE the real triangle

      ctx.save();
      ctx.translate(p1.x, p1.y);
      ctx.rotate(ang);

      const barH = 11.5;
      const yStart = outSign > 0 ? 0 : -barH;

      // Soft wooden shadow cast on the outside
      ctx.fillStyle = 'rgba(54, 28, 8, 0.34)';
      ctx.fillRect(-2, yStart + (outSign > 0 ? 3 : -3), len + 4, barH + 2);

      // Warm walnut-hinoki wooden mirror frame bar
      const wGrad = ctx.createLinearGradient(0, yStart, 0, yStart + barH);
      wGrad.addColorStop(0, '#a66f40');
      wGrad.addColorStop(0.35, '#845128');
      wGrad.addColorStop(0.75, '#683c1b');
      wGrad.addColorStop(1, '#522e12');
      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.roundRect(-3, yStart, len + 6, barH, 4);
      ctx.fill();

      // Specular bevel highlight along the outer wooden ridge
      ctx.strokeStyle = 'rgba(246, 210, 162, 0.48)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(2, yStart + barH * 0.5);
      ctx.lineTo(len - 2, yStart + barH * 0.5);
      ctx.stroke();

      // Bright silver-glass mirror reflection strip along the exact inward mirror line (y = 0)
      ctx.fillStyle = '#edf8fa';
      ctx.fillRect(0, outSign > 0 ? 0 : -2.4, len, 2.4);

      ctx.restore();
    }

    // Mirror 1 (O -> A) and Mirror 2 (O -> B)
    drawMirrorBar(O, A);
    drawMirrorBar(O, B);

    // 3rd Mirror Panel along A <-> B:
    // In Open Mode, lies hinged on the floor and lifts gradually with bigChangeProgress!
    // In Infinite Mode, stands fully upright as the 3rd wooden mirror wall!
    if (ease > 0.35) {
      drawMirrorBar(A, B);
    } else {
      // Draw the hinged 3rd wooden mirror flap resting on the floorboards & tilting up!
      const lift = Math.max(0.08, bigChangeProgress); // 0.08 .. 1.0
      const flapDepth = lerp(34, 13, lift); // foreshortens as it stands upright!
      const glow = Math.max(0, (bigChangeProgress - 0.25) / 0.75);
      const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3.8);

      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const len = Math.hypot(dx, dy) || 1;
      const ang = Math.atan2(dy, dx);

      ctx.save();
      ctx.translate(A.x, A.y);
      ctx.rotate(ang);

      // Shadow under rising 3rd mirror flap
      ctx.fillStyle = `rgba(52, 26, 8, ${0.22 + lift * 0.2})`;
      ctx.beginPath();
      ctx.roundRect(-2, -flapDepth - 4 - lift * 6, len + 4, flapDepth + 7, 5);
      ctx.fill();

      // Wooden outer bezel of the 3rd mirror panel (note: from A to B in screen coords goes right-to-left, so -Y is DOWNWARD/outward!)
      const frameGrad = ctx.createLinearGradient(0, 0, 0, -flapDepth);
      frameGrad.addColorStop(0, '#784822');
      frameGrad.addColorStop(0.5, '#996437');
      frameGrad.addColorStop(1, '#5e3516');
      ctx.fillStyle = frameGrad;
      ctx.beginPath();
      ctx.roundRect(-3, -flapDepth, len + 6, flapDepth, 5);
      ctx.fill();

      // Glass surface of the rising 3rd mirror catching warm afternoon sky & sunlight!
      if (flapDepth > 14) {
        const glassPad = 4;
        const gGrad = ctx.createLinearGradient(0, -glassPad, len, -flapDepth + glassPad);
        gGrad.addColorStop(0, `rgba(218, 240, 248, ${0.72 + glow * 0.22})`);
        gGrad.addColorStop(0.5, `rgba(255, 246, 214, ${0.75 + glow * 0.22})`);
        gGrad.addColorStop(1, `rgba(196, 226, 236, ${0.72 + glow * 0.22})`);
        ctx.fillStyle = gGrad;
        ctx.beginPath();
        ctx.roundRect(glassPad, -flapDepth + glassPad, len - glassPad * 2, flapDepth - glassPad * 2, 3);
        ctx.fill();

        // Sweeping golden sunlight glint across the rising mirror
        const glintX = ((elapsedTime * 0.32) % 1.4 - 0.2) * len;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(glassPad, -flapDepth + glassPad, len - glassPad * 2, flapDepth - glassPad * 2, 3);
        ctx.clip();
        ctx.fillStyle = `rgba(255, 252, 228, ${0.28 + glow * 0.45 * pulse})`;
        ctx.beginPath();
        ctx.moveTo(glintX, 0);
        ctx.lineTo(glintX + 36, 0);
        ctx.lineTo(glintX + 14, -flapDepth);
        ctx.lineTo(glintX - 22, -flapDepth);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Two tiny brass floor hinges along the pivot line A-B
      ctx.fillStyle = '#e5be5c';
      ctx.strokeStyle = '#7e5612';
      ctx.lineWidth = 1.2;
      for (const frac of [0.22, 0.78]) {
        ctx.beginPath();
        ctx.roundRect(len * frac - 9, -4, 18, 8, 2);
        ctx.fill();
        ctx.stroke();
      }

      // Warm golden readiness glow as it approaches lifting shut
      if (glow > 0.05) {
        ctx.strokeStyle = `rgba(255, 232, 138, ${glow * (0.45 + 0.45 * pulse)})`;
        ctx.lineWidth = 2.5 + glow * 2;
        ctx.beginPath();
        ctx.roundRect(-5, -flapDepth - 2, len + 10, flapDepth + 4, 6);
        ctx.stroke();
      }

      ctx.restore();
    }

    // Polished brass pivot hinge at O
    drawBrassKnob(O.x, O.y, 12.5, false);

    // Polished brass handle knobs at A and B (bigger & gently glinting in Open Mode so child wants to grab them!)
    const knobR = ease < 0.35 ? 14 : 10.5;
    drawBrassKnob(A.x, A.y, knobR, ease < 0.35);
    drawBrassKnob(B.x, B.y, knobR, ease < 0.35);
  }

  function drawBrassKnob(x, y, r, showPulse) {
    ctx.save();
    if (showPulse) {
      const p = 0.5 + 0.5 * Math.sin(elapsedTime * 3.0);
      ctx.strokeStyle = `rgba(255, 238, 165, ${0.25 + p * 0.38})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r + 4 + p * 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(54, 28, 6, 0.35)';
    ctx.beginPath();
    ctx.arc(x - 1.5, y + 3, r, 0, Math.PI * 2);
    ctx.fill();

    const bg = ctx.createRadialGradient(x - r * 0.32, y - r * 0.32, r * 0.1, x, y, r);
    bg.addColorStop(0, '#fff7c6');
    bg.addColorStop(0.35, '#efc450');
    bg.addColorStop(0.8, '#b57e1c');
    bg.addColorStop(1, '#734a08');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(110, 68, 10, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 240, 0.85)';
    ctx.beginPath();
    ctx.arc(x - r * 0.32, y - r * 0.32, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Draw the 5 brass angle click-studs inlaid along the wooden engawa arc (Open Mode)
  function drawBrassAngleStuds(alpha) {
    if (alpha <= 0.02) return;
    const studs = getBrassStudPositions();
    ctx.save();
    ctx.globalAlpha = alpha;

    // Subtle inlaid wooden compass arc connecting the studs
    const arcR = layout.mirrorR + 40;
    ctx.strokeStyle = 'rgba(120, 72, 28, 0.24)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(layout.openOx, layout.openOy, arcR, Math.PI / 2 - Math.PI / 4, Math.PI / 2 - Math.PI / 12);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const st of studs) {
      const isActive = Math.abs(targetTheta - st.theta) < 0.04;
      if (isActive) {
        ctx.fillStyle = 'rgba(255, 232, 130, 0.42)';
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r + 7, 0, Math.PI * 2);
        ctx.fill();
      }
      const g = ctx.createRadialGradient(st.x - 3, st.y - 3, 1, st.x, st.y, st.r);
      g.addColorStop(0, isActive ? '#fff9ce' : '#f2d99b');
      g.addColorStop(0.55, isActive ? '#eab93d' : '#c69546');
      g.addColorStop(1, '#7a5218');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(st.x, st.y, isActive ? st.r : st.r * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(84, 50, 14, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Tiny visual symmetry-petal dot pattern inside each stud (pure icon, ZERO numbers!)
      ctx.fillStyle = 'rgba(92, 54, 10, 0.55)';
      const dotR = isActive ? 5.2 : 4.2;
      for (let i = 0; i < st.n; i++) {
        const a = (i / st.n) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(st.x + Math.cos(a) * dotR, st.y + Math.sin(a) * dotR, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Draw the bamboo tray (Open Mode) or sleek curved side shelf (Infinite Mode)
  function drawBambooTrayAndItems() {
    const ease = smoothstep(transitionT);
    const items = getTrayItemPositions();

    if (ease < 0.5) {
      const a = 1 - ease * 2;
      ctx.save();
      ctx.globalAlpha = a;
      if (bambooTrayCanvas) {
        ctx.drawImage(
          bambooTrayCanvas,
          layout.trayX - bambooTrayCanvas.width / 2,
          layout.trayY - bambooTrayCanvas.height / 2
        );
      }
      for (const it of items) {
        ctx.save();
        ctx.translate(it.x, it.y);
        Tex.drawTreasure(ctx, it.typeId, it.r, { sunBoost: 0.15 });
        ctx.restore();
      }
      ctx.restore();
    } else {
      const a = (ease - 0.5) * 2;
      ctx.save();
      ctx.globalAlpha = a;

      // Sleek curved bamboo-wood side shelf along the left edge
      const shelfH = Math.min(H * 0.78, 520);
      const topY = (H - shelfH) / 2;
      ctx.fillStyle = 'rgba(62, 34, 12, 0.32)';
      ctx.beginPath();
      ctx.roundRect(10, topY + 4, 78, shelfH, 39);
      ctx.fill();

      const sg = ctx.createLinearGradient(12, 0, 86, 0);
      sg.addColorStop(0, 'rgba(232, 198, 134, 0.92)');
      sg.addColorStop(0.75, 'rgba(208, 166, 98, 0.9)');
      sg.addColorStop(1, 'rgba(176, 130, 66, 0.92)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.roundRect(10, topY, 76, shelfH, 38);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 240, 200, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      for (const it of items) {
        ctx.save();
        ctx.translate(it.x, it.y);
        Tex.drawTreasure(ctx, it.typeId, it.r, { sunBoost: 0.35 });
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // Draw swaying dappled sunlight (komorebi) shafts across the engawa
  function drawKomorebiLight(alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const sway = Math.sin(elapsedTime * 0.65) * 18;

    // Warm golden diagonal afternoon sunbeams from garden side
    const beams = [
      [W * 0.25 + sway, 0.22],
      [W * 0.56 - sway * 0.7, 0.32],
      [W * 0.84 + sway * 0.5, 0.20]
    ];
    for (const [bx, bwRatio] of beams) {
      const bw = W * bwRatio;
      const g = ctx.createLinearGradient(bx - bw * 0.3, H, bx + bw * 0.4, 0);
      g.addColorStop(0, `rgba(255, 244, 196, ${0.14 + bigChangeProgress * 0.08})`);
      g.addColorStop(0.55, `rgba(255, 236, 175, ${0.09 + bigChangeProgress * 0.06})`);
      g.addColorStop(1, 'rgba(255, 232, 165, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx - bw * 0.5, H);
      ctx.lineTo(bx + bw * 0.45, H);
      ctx.lineTo(bx + bw * 0.95, 0);
      ctx.lineTo(bx - bw * 0.05, 0);
      ctx.closePath();
      ctx.fill();
    }

    // Floating sunlit dust motes
    for (const m of dustMotes) {
      const twinkle = 0.35 + 0.65 * Math.sin(elapsedTime * 2.1 + m.phase);
      ctx.fillStyle = `rgba(255, 250, 218, ${twinkle * 0.48})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Draw minimal icon-only buttons (ZERO text, ZERO letters, ZERO numbers!)
  function drawIconButtons() {
    for (const b of uiButtons) {
      if (!b.visible) continue;
      const isSelected = b.shapeId && b.shapeId === infiniteModeId;

      ctx.save();
      ctx.translate(b.x, b.y);

      // Soft warm drop shadow
      ctx.fillStyle = 'rgba(54, 28, 8, 0.26)';
      ctx.beginPath();
      ctx.arc(0, 3, b.r, 0, Math.PI * 2);
      ctx.fill();

      // Tactile cream-wood medallion button
      const bg = ctx.createRadialGradient(-b.r * 0.25, -b.r * 0.25, 2, 0, 0, b.r);
      if (isSelected) {
        bg.addColorStop(0, '#fff7cf');
        bg.addColorStop(1, '#ecc152');
      } else {
        bg.addColorStop(0, 'rgba(255, 250, 236, 0.94)');
        bg.addColorStop(1, 'rgba(232, 210, 174, 0.92)');
      }
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isSelected ? '#9c6712' : 'rgba(138, 92, 42, 0.48)';
      ctx.lineWidth = isSelected ? 2.6 : 1.8;
      ctx.stroke();

      // Pure visual icon inside
      const s = b.r * 0.52;
      ctx.strokeStyle = '#5c3714';
      ctx.fillStyle = '#5c3714';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (b.id === 'sound') {
        // Speaker cone
        ctx.beginPath();
        ctx.moveTo(-s * 0.72, -s * 0.3);
        ctx.lineTo(-s * 0.3, -s * 0.3);
        ctx.lineTo(s * 0.12, -s * 0.68);
        ctx.lineTo(s * 0.12, s * 0.68);
        ctx.lineTo(-s * 0.3, s * 0.3);
        ctx.lineTo(-s * 0.72, s * 0.3);
        ctx.closePath();
        ctx.fill();

        if (Audio.isEnabled()) {
          ctx.beginPath();
          ctx.arc(s * 0.16, 0, s * 0.42, -0.75, 0.75);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(s * 0.16, 0, s * 0.74, -0.75, 0.75);
          ctx.stroke();
        } else {
          ctx.strokeStyle = '#b9342c';
          ctx.beginPath();
          ctx.moveTo(-s * 0.78, -s * 0.78);
          ctx.lineTo(s * 0.78, s * 0.78);
          ctx.stroke();
        }
      } else if (b.id === 'breeze') {
        // 3 graceful swirling wind lines
        ctx.beginPath();
        ctx.moveTo(-s * 0.8, -s * 0.35);
        ctx.lineTo(s * 0.25, -s * 0.35);
        ctx.arc(s * 0.25, -s * 0.62, s * 0.27, Math.PI / 2, -Math.PI * 0.85, true);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-s * 0.62, s * 0.08);
        ctx.lineTo(s * 0.56, s * 0.08);
        ctx.arc(s * 0.56, -s * 0.16, s * 0.24, Math.PI / 2, -Math.PI * 0.75, true);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-s * 0.52, s * 0.52);
        ctx.lineTo(s * 0.28, s * 0.52);
        ctx.arc(s * 0.28, s * 0.74, s * 0.22, -Math.PI / 2, Math.PI * 0.75, false);
        ctx.stroke();
      } else if (b.id === 'toggleMode') {
        const isInf = mode === 'infinite' || mode === 'closing';
        if (isInf) {
          // Open 2-mirror V icon
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-s * 0.65, s * 0.55);
          ctx.lineTo(0, -s * 0.62);
          ctx.lineTo(s * 0.65, s * 0.55);
          ctx.stroke();
          // Small open dashed curve at bottom
          ctx.lineWidth = 1.8;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(-s * 0.5, s * 0.55);
          ctx.lineTo(s * 0.5, s * 0.55);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          // Closed 3-mirror triangle icon with glowing center
          ctx.fillStyle = 'rgba(235, 184, 52, 0.45)';
          ctx.beginPath();
          ctx.moveTo(0, -s * 0.68);
          ctx.lineTo(s * 0.7, s * 0.56);
          ctx.lineTo(-s * 0.7, s * 0.56);
          ctx.closePath();
          ctx.fill();
          ctx.lineWidth = 2.8;
          ctx.stroke();
        }
      } else if (b.shapeId === 'hex6') {
        // 6-fold hexagon rosette icon
        drawPolyStarIcon(ctx, 6, s * 0.82);
      } else if (b.shapeId === 'sq8') {
        // 8-fold square/octagon star icon
        drawPolyStarIcon(ctx, 4, s * 0.82, true);
      } else if (b.shapeId === 'hex12') {
        // 12-petal snowflake star icon
        drawPolyStarIcon(ctx, 12, s * 0.85);
      }

      ctx.restore();
    }
  }

  function drawPolyStarIcon(ctx, sides, rad, isSquareStar = false) {
    ctx.lineWidth = 1.9;
    if (isSquareStar) {
      // Square with diagonal symmetry axes
      const a = rad * 0.78;
      ctx.strokeRect(-a, -a, a * 2, a * 2);
      ctx.beginPath();
      ctx.moveTo(-a, -a);
      ctx.lineTo(a, a);
      ctx.moveTo(a, -a);
      ctx.lineTo(-a, a);
      ctx.moveTo(0, -a);
      ctx.lineTo(0, a);
      ctx.moveTo(-a, 0);
      ctx.lineTo(a, 0);
      ctx.stroke();
    } else if (sides === 6) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 - Math.PI / 6;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const ang = (i / 6) * Math.PI * 2 - Math.PI / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        ctx.lineTo(-Math.cos(ang) * rad, -Math.sin(ang) * rad);
        ctx.stroke();
      }
    } else {
      // 12-spoke snowflake star
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const len = i % 2 === 0 ? rad : rad * 0.65;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, rad * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cfg = getActiveConfig();
    const ease = cfg.ease;

    // 1. Open Engawa Background (visible when transitionT < 1)
    if (ease < 0.995) {
      if (woodCanvas) {
        ctx.drawImage(woodCanvas, 0, 0, W, H);
      }
      Tex.drawShojiEdge(ctx, W, layout.shojiH);
      Tex.drawGardenEdge(ctx, W, H, layout.gardenY, elapsedTime);
      drawBrassAngleStuds(1 - Math.min(1, ease * 2.2));
      drawOpenRosette(cfg);
    }

    // 2. Infinite Kaleidoscope Tiling Layer (expands smoothly across the entire screen during Big Change!)
    if (ease > 0.02) {
      const modeCfg = Sym.INFINITE_MODES[infiniteModeId];
      const infGeom = Sym.getTriangleGeometry(modeCfg.theta, layout.mirrorR, modeCfg.isRightTriangle);
      const rosetteObj = Sym.renderRosetteOffscreen(modeCfg, infGeom, dpr, drawWedgeContents);

      // Dramatic expanding circular mirror-world reveal during transition
      const maxRadius = Math.hypot(W, H) * 1.05;
      const revealR = lerp(layout.mirrorR * 0.98, maxRadius, smoothstep((ease - 0.08) / 0.92));

      ctx.save();
      if (ease < 0.99) {
        ctx.beginPath();
        ctx.arc(cfg.ox, cfg.oy, Math.max(10, revealR), 0, Math.PI * 2);
        ctx.clip();
      }

      // Stamp the infinite Euclidean reflection tiling edge-to-edge!
      Sym.drawInfiniteTiling(ctx, W, H, cfg.ox, cfg.oy, cfg.camScale, modeCfg, infGeom, rosetteObj, 1);

      // Subtle optical silver-mirror radial vignette (real kaleidoscope depth: brightest at central real triangle!)
      const vig = ctx.createRadialGradient(
        cfg.ox,
        cfg.oy + infGeom.h * 0.45 * cfg.camScale,
        infGeom.h * 0.95 * cfg.camScale,
        cfg.ox,
        cfg.oy,
        Math.max(W, H) * 0.85
      );
      vig.addColorStop(0, 'rgba(255, 248, 224, 0)');
      vig.addColorStop(0.45, 'rgba(32, 48, 52, 0.14)');
      vig.addColorStop(1, 'rgba(18, 30, 36, 0.36)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      // Crisp warm sunlit glow highlighting the SINGLE REAL central triangle!
      ctx.save();
      ctx.translate(cfg.ox, cfg.oy);
      ctx.scale(cfg.camScale, cfg.camScale);
      ctx.rotate(cfg.phi0);
      ctx.beginPath();
      ctx.moveTo(infGeom.O.u, infGeom.O.v);
      ctx.lineTo(infGeom.A.u, infGeom.A.v);
      ctx.lineTo(infGeom.B.u, infGeom.B.v);
      ctx.closePath();
      ctx.clip();
      drawWedgeContents(ctx, infGeom, 0, false, false, cfg.phi0);
      ctx.restore();

      ctx.restore();
    }

    // 3. Real Wooden Mirror Frames & Brass Hinges (always drawn crisply on top of the real wedge!)
    drawWoodenMirrorFrames(cfg);

    // 4. Dappled Komorebi Sunlight & Floating Sun-Motes
    drawKomorebiLight(ease < 0.5 ? 1.0 : 0.7);

    // 5. Woven Bamboo Tray (Open Mode) / Sleek Side Shelf (Infinite Mode)
    drawBambooTrayAndItems();

    // 6. Flying arc drops from tray -> wedge
    for (const f of flyingDrops) {
      const t = smoothstep(f.t);
      const x = lerp(f.sx, f.ex, t);
      const y = lerp(f.sy, f.ey, t) - Math.sin(t * Math.PI) * 95;
      ctx.save();
      ctx.translate(x, y);
      Tex.drawTreasure(ctx, f.typeId, 22, { lifted: Math.sin(t * Math.PI) });
      ctx.restore();
    }

    // 7. Dragged preview item from bamboo tray
    if (activePointer && activePointer.kind === 'tray' && activePointer.moved) {
      ctx.save();
      ctx.translate(activePointer.x, activePointer.y);
      Tex.drawTreasure(ctx, activePointer.trayType, 24, { lifted: 1, sunBoost: 0.4 });
      ctx.restore();
    }

    // 8. Minimal Icon-Only Buttons (ZERO text!)
    drawIconButtons();
  }

  // ==================== MAIN LOOP ====================

  let lastTime = performance.now();
  function frame(now) {
    const realDt = Math.min(0.5, Math.max(0.001, (now - lastTime) / 1000));
    const dt = Math.min(0.05, realDt);
    lastTime = now;
    update(dt, realDt);
    render();
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  resize();
  populateInitialTreasures();

  // Expose tiny read-only debug hook ONLY for automated playtest verification (renders zero UI)
  window.__g08Debug = function () {
    return {
      mode,
      transitionT,
      bigChangeProgress,
      bigChangeTriggeredOnce,
      elapsedTime,
      activeDihedralN,
      infiniteModeId,
      objectCount: objects.length,
      layout
    };
  };

  requestAnimationFrame(frame);
})();
