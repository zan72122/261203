// Main Game Loop, Tactile Touch/Drag Interactions & Big Transformation Choreography
(function (global) {
  'use strict';

  const BOTTOM_POL_ANGLE = 0.314159; // ~18 deg (aligned with upper-left afternoon window light)
  const AUTO_TRANSFORM_SEC = 32.0;   // Guaranteed automatic Big Transformation well under 60s
  const ACTION_TRANSFORM_GOAL = 5.5; // ~5-6 simple taps/drags trigger it naturally earlier

  const bgCanvas = document.getElementById('bg-canvas');
  const opticsCanvas = document.getElementById('optics-canvas');
  const fgCanvas = document.getElementById('fg-canvas');
  const btnUndo = document.getElementById('btn-undo');
  const btnClear = document.getElementById('btn-clear');
  const btnSound = document.getElementById('btn-sound');

  const optics = new global.OpticsRenderer(opticsCanvas);
  const scene = new global.DeskScene(bgCanvas, fgCanvas);
  const audio = new global.SoundEngine();

  let W = window.innerWidth;
  let H = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Core state
  const state = {
    time: 0,
    elapsedSinceStart: 0,
    bottomPol: BOTTOM_POL_ANGLE,
    boardRect: { x: 200, y: 120, w: 600, h: 500 },
    frameWidth: 20,

    // Phase & Big Transformation
    phase: 'open', // 'open' | 'transforming' | 'closed' | 'opening'
    hasTransformedOnce: false,
    transformT: 0,
    lidProgress: 0,      // 0 = open, 1 = closed
    lidDropY: -0.56,     // board-space leading edge (-0.56 = open, +0.56 = closed)
    lidAlpha: 0,
    lidPol: BOTTOM_POL_ANGLE + Math.PI * 0.5,
    lidPolTarget: BOTTOM_POL_ANGLE + Math.PI * 0.5,
    lidShowcaseActive: false,
    lidShowcaseStartPol: 0,
    lidShowcaseT: 0,
    hasRotatedLid: false,

    curtainClose: 0,
    ambientDim: 0,
    actionProgress: 0,
    anticipation: 0,

    // Round polarizing hand-lens (Phase 1)
    lensBoard: { x: -0.15, y: 0.03, r: 0.215, active: 1 },
    lensScreen: { x: 400, y: 400, r: 100, opacity: 1, handleAngle: 0.78 },
    lensHomeScreen: { x: 900, y: 500, r: 54 }, // resting spot on right desk when lid closes
    lensDocked: false,
    lensPol: BOTTOM_POL_ANGLE + Math.PI * 0.5,
    lensPolTarget: BOTTOM_POL_ANGLE + Math.PI * 0.5,

    // Tape strips (in board coordinates)
    tapes: [],
    liveTape: null,
    liveTapeScreen: null,
    pullingFromDispenser: false,
    autoTapeIndex: 0,

    // Desktop tape dispenser
    dispenser: { x: 110, y: 240, scale: 1 },
    dispenserPulse: 0,

    // 4 special clear everyday objects:
    // 0: Clear Plastic Spoon, 1: Clear Plastic Cup Lid, 2: Clear Mica Crystal, 3: Folded Cellophane Origami
    objects: [],

    // Subtle visual tap ripples
    ripples: [],
  };

  // --- Coordinate helpers (Screen CSS px <-> Board normalized space: y in [-0.5, 0.5]) ---
  function screenToBoard(sx, sy) {
    const b = state.boardRect;
    const cx = b.x + b.w * 0.5;
    const cy = b.y + b.h * 0.5;
    return {
      x: (sx - cx) / b.h,
      y: (sy - cy) / b.h,
    };
  }

  function boardToScreen(bx, by) {
    const b = state.boardRect;
    const cx = b.x + b.w * 0.5;
    const cy = b.y + b.h * 0.5;
    return {
      x: cx + bx * b.h,
      y: cy + by * b.h,
    };
  }

  function isPointOnBoard(sx, sy, pad) {
    const b = state.boardRect;
    const p = pad || 0;
    return sx >= b.x - p && sx <= b.x + b.w + p && sy >= b.y - p && sy <= b.y + b.h + p;
  }

  function clampBoardPoint(bx, by, margin) {
    const halfAspect = (state.boardRect.w / state.boardRect.h) * 0.5;
    const m = margin || 0.04;
    return {
      x: Math.max(-halfAspect + m, Math.min(halfAspect - m, bx)),
      y: Math.max(-0.5 + m, Math.min(0.5 - m, by)),
    };
  }

  function computeLayout() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    const frameW = Math.max(15, Math.min(24, Math.round(Math.min(W, H) * 0.025)));
    state.frameWidth = frameW;

    // Generous central craft glass board leaving room for window sill + folded lid on top
    // and left/right wooden desk spaces for the tape dispenser & clear everyday objects.
    const topSpace = Math.max(115, H * 0.195);
    const botSpace = Math.max(58, H * 0.095);
    const sideMin = Math.max(150, W * 0.185);

    const maxH = Math.max(220, H - topSpace - botSpace);
    const maxW = Math.max(280, W - sideMin * 2);

    let bh = maxH;
    let bw = Math.min(maxW, bh * 1.24);
    if (bw / bh < 1.05) {
      bh = Math.min(maxH, bw / 1.05);
    }

    const bx = Math.round((W - bw) * 0.5);
    const by = Math.round(topSpace + (maxH - bh) * 0.45);
    state.boardRect = { x: bx, y: by, w: Math.round(bw), h: Math.round(bh) };

    // Left desk: tape dispenser + spoon + mica
    const leftCenter = Math.max(76, bx * 0.5 - frameW * 0.3);
    const rightCenter = Math.min(W - 76, bx + bw + frameW + (W - (bx + bw + frameW)) * 0.5);

    state.dispenser = {
      x: leftCenter,
      y: by + bh * 0.16,
      scale: Math.max(0.76, Math.min(1.06, Math.min(bx / 225, bh / 520))),
    };

    // Resting spot for hand lens on right desk during Phase 2 (fits cleanly with generous margin)
    const rightSpace = Math.max(120, W - (bx + bw + frameW));
    const dockR = Math.max(42, Math.min(58, rightSpace * 0.29));
    state.lensHomeScreen = {
      x: rightCenter,
      y: by + bh * 0.68,
      r: dockR,
    };

    // Update home positions of the 4 clear objects
    const homes = [
      { x: leftCenter + 12, y: by + bh * 0.52, angle: -0.78 }, // 0: Clear Plastic Spoon
      { x: rightCenter, y: by + bh * 0.44, angle: 0.15 },      // 1: Clear Plastic Cup Lid (starts on board)
      { x: leftCenter, y: by + bh * 0.81, angle: 0.22 },       // 2: Clear Mica Crystal
      { x: rightCenter, y: by + bh * 0.20, angle: 0.34 },      // 3: Folded Cellophane Origami
    ];

    if (state.objects.length === 0) {
      for (let i = 0; i < 4; i++) {
        state.objects.push({
          id: i,
          homeX: homes[i].x,
          homeY: homes[i].y,
          sx: homes[i].x,
          sy: homes[i].y,
          targetSx: homes[i].x,
          targetSy: homes[i].y,
          bx: 9,
          by: 9,
          angle: homes[i].angle,
          targetAngle: homes[i].angle,
          scale: 1.0,
          onBoard: false,
          onBoardAlpha: 0,
          dragging: false,
        });
      }
      // Place the Clear Plastic Cup Lid right onto the upper-right of the glass from Frame 1
      // so the Maltese Cross is waiting to be discovered!
      const lidStart = boardToScreen(0.28, -0.14);
      const lidObj = state.objects[1];
      lidObj.onBoard = true;
      lidObj.sx = lidObj.targetSx = lidStart.x;
      lidObj.sy = lidObj.targetSy = lidStart.y;
      lidObj.onBoardAlpha = 1;
      syncObjectBoardCoords(lidObj);
    } else {
      for (let i = 0; i < 4; i++) {
        const obj = state.objects[i];
        obj.homeX = homes[i].x;
        obj.homeY = homes[i].y;
        if (!obj.onBoard && !obj.dragging) {
          obj.sx = obj.targetSx = homes[i].x;
          obj.sy = obj.targetSy = homes[i].y;
        } else if (obj.onBoard) {
          const p = boardToScreen(obj.bx, obj.by);
          obj.sx = obj.targetSx = p.x;
          obj.sy = obj.targetSy = p.y;
        }
      }
    }

    // Sync hand-lens screen coords
    const lp = state.lensDocked
      ? state.lensHomeScreen
      : boardToScreen(state.lensBoard.x, state.lensBoard.y);
    state.lensScreen.x = lp.x;
    state.lensScreen.y = lp.y;
    state.lensScreen.r = state.lensBoard.r * state.boardRect.h;

    scene.resize(W, H, dpr);
    optics.resize(state.boardRect, dpr);
  }

  function syncObjectBoardCoords(obj) {
    const bp = screenToBoard(obj.sx, obj.sy);
    obj.bx = bp.x;
    obj.by = bp.y;
  }

  function initStarterCollage() {
    // Starter cellophane tape strips designed to immediately reveal crystal-optics principles:
    // - Aligned overlaps (1->2->3 layers: warm gold -> electric cyan -> jewel magenta!)
    // - Perpendicular 90-degree cross (subtractive cancellation back to deep velvet!)
    // - Extending both inside and outside the initial round hand-lens for instant wordless BEFORE/AFTER contrast!
    const a45 = BOTTOM_POL_ANGLE + Math.PI * 0.25;  // maximum brilliance axis (~63 deg)
    const a135 = BOTTOM_POL_ANGLE + Math.PI * 0.75; // perpendicular subtraction axis (~153 deg)

    state.tapes = [
      // Long diagonal strip spanning right through the hand-lens edge
      { cx: -0.12, cy: 0.04, angle: a45, halfLen: 0.36, halfWid: 0.048, opd: 335, seed: 1.3 },
      // Second nearly-parallel strip overlapping the first -> 2 layers (electric cyan!)
      { cx: -0.06, cy: 0.07, angle: a45 + 0.08, halfLen: 0.33, halfWid: 0.046, opd: 340, seed: 2.9 },
      // Third slightly fanned strip creating a 3-layer core -> vivid jewel magenta!
      { cx: -0.17, cy: -0.02, angle: a45 - 0.12, halfLen: 0.29, halfWid: 0.044, opd: 332, seed: 4.7 },
      // Perpendicular crossing strip -> subtractive optical cancellation right where it crosses!
      { cx: -0.08, cy: 0.14, angle: a135, halfLen: 0.31, halfWid: 0.046, opd: 338, seed: 6.1 },
      // A graceful sunlit ribbon toward the right side waiting for the Big Transformation reveal!
      { cx: 0.18, cy: 0.16, angle: a45 - 0.32, halfLen: 0.28, halfWid: 0.046, opd: 342, seed: 8.4 },
      { cx: 0.14, cy: 0.21, angle: a45 - 0.22, halfLen: 0.25, halfWid: 0.045, opd: 335, seed: 10.2 },
    ];
  }

  function addRipple(x, y, color) {
    state.ripples.push({ x, y, age: 0, maxAge: 0.55, color: color || null });
  }

  function registerPlayerAction(weight) {
    if (state.hasTransformedOnce) return;
    state.actionProgress += weight;
    if (state.actionProgress >= ACTION_TRANSFORM_GOAL && state.phase === 'open') {
      triggerBigTransformation();
    }
  }

  function triggerBigTransformation() {
    if (state.phase === 'transforming' || state.phase === 'closed') return;
    state.phase = 'transforming';
    state.hasTransformedOnce = true;
    state.transformT = 0;
    state.lidPol = state.bottomPol + Math.PI * 0.5;
    state.lidPolTarget = state.lidPol;
    state.lidShowcaseActive = false;
    state.lensDocked = true;
    audio.playBigTransformation();
  }

  function toggleGiantLid() {
    if (state.phase === 'open') {
      triggerBigTransformation();
    } else if (state.phase === 'closed') {
      state.phase = 'opening';
      state.transformT = 0;
      state.lidShowcaseActive = false;
      state.lensDocked = false;
      audio.playLidOpen();
    }
  }

  function addTapeStrip(cx, cy, angle, halfLen) {
    const clampedLen = Math.max(0.085, Math.min(0.46, halfLen));
    const tape = {
      cx,
      cy,
      angle,
      halfLen: clampedLen,
      halfWid: 0.042 + (Math.random() - 0.5) * 0.008,
      opd: 332 + (Math.random() - 0.5) * 18,
      seed: Math.random() * 40,
    };
    if (state.tapes.length >= global.OpticsRenderer.MAX_TAPES - 1) {
      state.tapes.shift();
    }
    state.tapes.push(tape);
    audio.playTapeStick();
    const sp = boardToScreen(cx, cy);
    addRipple(sp.x, sp.y);
    registerPlayerAction(1.0);
  }

  function spawnAutoTapeFromDispenser() {
    state.dispenserPulse = 1.0;
    const idx = state.autoTapeIndex++;
    // Fan pleasing angles around the maximum-brilliance 45-deg optical axis + occasional 90-deg cross
    const golden = (idx * 2.39996) % (Math.PI * 2);
    const r = 0.04 + (idx % 4) * 0.075;
    const cx = Math.cos(golden) * r * 1.15;
    const cy = Math.sin(golden) * r * 0.85;
    const baseAngle = BOTTOM_POL_ANGLE + Math.PI * 0.25;
    const angleOffsets = [0.05, -0.18, 0.28, Math.PI * 0.5, -0.06, 0.42];
    const ang = baseAngle + angleOffsets[idx % angleOffsets.length] + (Math.random() - 0.5) * 0.14;
    const halfLen = 0.19 + Math.random() * 0.12;
    addTapeStrip(cx, cy, ang, halfLen);
  }

  // --- Pointer / Touch Interaction ---
  const drag = {
    active: false,
    pointerId: null,
    mode: null, // 'lens' | 'lidKnob' | 'object' | 'tape' | 'dispenserTape'
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    movedDist: 0,
    objIndex: -1,
    offsetX: 0,
    offsetY: 0,
    lastTickAngle: 0,
    tapeStartBoard: null,
    knobStartAngle: 0,
    lidPolAtDragStart: 0,
  };

  function hitTest(x, y) {
    const b = state.boardRect;
    const fw = state.frameWidth;
    const cx = b.x + b.w * 0.5;
    const cy = b.y + b.h * 0.5;

    // 1) Top folded open lid / closed lid brass lift-tab
    const hingeY = b.y - fw * 0.65;
    if (state.phase === 'open') {
      if (x >= b.x - fw && x <= b.x + b.w + fw && y >= hingeY - 82 && y <= hingeY + 8) {
        return { type: 'lidToggle' };
      }
    } else if (state.phase === 'closed') {
      if (Math.abs(x - cx) < 54 && Math.abs(y - (hingeY - 2)) < 26) {
        return { type: 'lidToggle' };
      }
    }

    // 2) Phase 2 Giant Polarizer Dial Knobs or Circular Brass Track
    if (state.phase === 'closed' && state.lidProgress > 0.95) {
      const ringR = Math.min(b.w, b.h) * 0.485;
      for (const side of [0, Math.PI]) {
        const kx = cx + Math.cos(state.lidPol + side) * ringR;
        const ky = cy + Math.sin(state.lidPol + side) * ringR;
        if (Math.hypot(x - kx, y - ky) < 42) {
          return { type: 'lidKnob' };
        }
      }
      const distC = Math.hypot(x - cx, y - cy);
      if (Math.abs(distC - ringR) < 22) {
        return { type: 'lidKnob' };
      }
    }

    // 3) Phase 1 Round Polarizing Hand-Lens (rim, interior, or wooden handle)
    if (state.phase === 'open' && !state.lensDocked) {
      const l = state.lensScreen;
      const dLens = Math.hypot(x - l.x, y - l.y);
      // Check wooden handle segment too
      const hx = l.x + Math.cos(0.78) * (l.r * 1.48);
      const hy = l.y + Math.sin(0.78) * (l.r * 1.48);
      const dHandle = Math.hypot(x - hx, y - hy);
      // Prioritize grabbing the lens by its rim/handle or interior (unless an object is sitting right on top? objects checked next)
      if ((dLens <= l.r + 22 && dLens >= l.r - 36) || dHandle < 48) {
        return { type: 'lens' };
      }
    }

    // 4) 4 Everyday Clear Objects (check reverse order so top object wins)
    for (let i = state.objects.length - 1; i >= 0; i--) {
      const obj = state.objects[i];
      const hitR = Math.max(46, state.boardRect.h * (i === 0 ? 0.13 : 0.115));
      if (Math.hypot(x - obj.sx, y - obj.sy) < hitR) {
        return { type: 'object', index: i };
      }
    }

    // 4b) Also allow dragging the Phase 1 Hand-Lens from its center interior if no object was hit!
    if (state.phase === 'open' && !state.lensDocked) {
      const l = state.lensScreen;
      if (Math.hypot(x - l.x, y - l.y) < l.r + 14) {
        return { type: 'lens' };
      }
    }

    // 5) Desktop Tape Dispenser on left wooden desk
    const d = state.dispenser;
    if (Math.hypot(x - d.x, y - d.y) < 76 * d.scale) {
      return { type: 'dispenser' };
    }

    // 6) Directly on the glass craft board -> pull & stick a clear cellophane tape strip!
    if (isPointOnBoard(x, y, 8)) {
      return { type: 'boardTape' };
    }

    return null;
  }

  function onPointerDown(e) {
    if (drag.active) return;
    audio.unlock();

    const rect = fgCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const hit = hitTest(x, y);
    if (!hit) return;

    fgCanvas.setPointerCapture(e.pointerId);
    drag.active = true;
    drag.pointerId = e.pointerId;
    drag.startX = x;
    drag.startY = y;
    drag.lastX = x;
    drag.lastY = y;
    drag.movedDist = 0;

    if (hit.type === 'lidToggle') {
      drag.mode = 'lidToggle';
      return;
    }

    if (hit.type === 'lidKnob') {
      const b = state.boardRect;
      const cx = b.x + b.w * 0.5;
      const cy = b.y + b.h * 0.5;
      drag.mode = 'lidKnob';
      drag.knobStartAngle = Math.atan2(y - cy, x - cx);
      drag.lidPolAtDragStart = state.lidPol;
      drag.lastTickAngle = state.lidPol;
      state.lidShowcaseActive = false;
      state.hasRotatedLid = true;
      return;
    }

    if (hit.type === 'lens') {
      drag.mode = 'lens';
      drag.offsetX = state.lensScreen.x - x;
      drag.offsetY = state.lensScreen.y - y;
      return;
    }

    if (hit.type === 'object') {
      const obj = state.objects[hit.index];
      drag.mode = 'object';
      drag.objIndex = hit.index;
      drag.offsetX = obj.sx - x;
      drag.offsetY = obj.sy - y;
      obj.dragging = true;
      audio.playObjectTouch(hit.index, false);
      return;
    }

    if (hit.type === 'dispenser') {
      drag.mode = 'dispenserTape';
      state.dispenserPulse = 1.0;
      state.pullingFromDispenser = true;
      state.liveTapeScreen = { x1: state.dispenser.x + 56 * state.dispenser.scale, y1: state.dispenser.y, x2: x, y2: y };
      audio.startTapePeel();
      return;
    }

    if (hit.type === 'boardTape') {
      drag.mode = 'tape';
      const bp = screenToBoard(x, y);
      drag.tapeStartBoard = clampBoardPoint(bp.x, bp.y, 0.02);
      audio.startTapePeel();
    }
  }

  function onPointerMove(e) {
    if (!drag.active || e.pointerId !== drag.pointerId) return;
    const rect = fgCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const stepDist = Math.hypot(x - drag.lastX, y - drag.lastY);
    drag.movedDist += stepDist;
    drag.lastX = x;
    drag.lastY = y;

    if (drag.mode === 'lidKnob') {
      const b = state.boardRect;
      const cx = b.x + b.w * 0.5;
      const cy = b.y + b.h * 0.5;
      const curA = Math.atan2(y - cy, x - cx);
      let delta = curA - drag.knobStartAngle;
      state.lidPol = drag.lidPolAtDragStart + delta;
      state.lidPolTarget = state.lidPol;
      if (Math.abs(state.lidPol - drag.lastTickAngle) > 0.34) {
        drag.lastTickAngle = state.lidPol;
        audio.playPolarizerTick(state.lidPol);
      }
      return;
    }

    if (drag.mode === 'lens') {
      const nx = x + drag.offsetX;
      const ny = y + drag.offsetY;
      const bp = clampBoardPoint(screenToBoard(nx, ny).x, screenToBoard(nx, ny).y, -0.02);
      state.lensBoard.x = bp.x;
      state.lensBoard.y = bp.y;
      const sp = boardToScreen(bp.x, bp.y);
      state.lensScreen.x = sp.x;
      state.lensScreen.y = sp.y;
      return;
    }

    if (drag.mode === 'object') {
      const obj = state.objects[drag.objIndex];
      obj.sx = obj.targetSx = Math.max(36, Math.min(W - 36, x + drag.offsetX));
      obj.sy = obj.targetSy = Math.max(54, Math.min(H - 36, y + drag.offsetY));
      obj.onBoard = isPointOnBoard(obj.sx, obj.sy, 14);
      syncObjectBoardCoords(obj);
      return;
    }

    if (drag.mode === 'dispenserTape') {
      const d = state.dispenser;
      const startX = d.x + 56 * d.scale;
      const startY = d.y;
      state.liveTapeScreen = { x1: startX, y1: startY, x2: x, y2: y };
      const b = state.boardRect;
      audio.updateTapePeel(stepDist / 24, Math.hypot(x - startX, y - startY) / b.w);

      // Once finger enters the glass board, preview a live tape strip right on the glass!
      if (isPointOnBoard(x, y, 0)) {
        const bp = clampBoardPoint(screenToBoard(x, y).x, screenToBoard(x, y).y, 0.02);
        const entryScreenX = b.x + 12;
        const entryScreenY = Math.max(b.y + 18, Math.min(b.y + b.h - 18, y));
        const ep = screenToBoard(entryScreenX, entryScreenY);
        const dx = bp.x - ep.x;
        const dy = bp.y - ep.y;
        const len = Math.hypot(dx, dy);
        if (len > 0.06) {
          state.liveTape = {
            cx: (ep.x + bp.x) * 0.5,
            cy: (ep.y + bp.y) * 0.5,
            angle: Math.atan2(dy, dx),
            halfLen: Math.min(0.45, len * 0.5),
            halfWid: 0.044,
            opd: 336,
            seed: 5.5,
          };
        }
      } else {
        state.liveTape = null;
      }
      return;
    }

    if (drag.mode === 'tape') {
      const curBp = clampBoardPoint(screenToBoard(x, y).x, screenToBoard(x, y).y, 0.02);
      const sp0 = drag.tapeStartBoard;
      const dx = curBp.x - sp0.x;
      const dy = curBp.y - sp0.y;
      const len = Math.hypot(dx, dy);
      audio.updateTapePeel(stepDist / 20, len / 0.8);
      if (len > 0.04) {
        state.liveTape = {
          cx: (sp0.x + curBp.x) * 0.5,
          cy: (sp0.y + curBp.y) * 0.5,
          angle: Math.atan2(dy, dx),
          halfLen: Math.min(0.46, len * 0.5),
          halfWid: 0.044,
          opd: 336,
          seed: 3.7,
        };
      }
    }
  }

  function onPointerUp(e) {
    if (!drag.active || e.pointerId !== drag.pointerId) return;
    const isShortTap = drag.movedDist < 15;

    if (drag.mode === 'lidToggle') {
      if (isShortTap) toggleGiantLid();
    } else if (drag.mode === 'lidKnob') {
      if (isShortTap) {
        // Snap-rotate giant polarizer by 45 deg for instant complementary color flip!
        state.lidPolTarget = state.lidPol + Math.PI * 0.25;
        audio.playPolarizerTick(state.lidPolTarget);
        addRipple(drag.lastX, drag.lastY);
      }
    } else if (drag.mode === 'lens') {
      if (isShortTap) {
        // Tap round hand-lens -> rotate polarizer by 45 deg to flip complementary colors!
        state.lensPolTarget = state.lensPol + Math.PI * 0.25;
        audio.playPolarizerTick(state.lensPolTarget);
        addRipple(state.lensScreen.x, state.lensScreen.y);
        registerPlayerAction(0.9);
      } else if (drag.movedDist > 42) {
        registerPlayerAction(0.8);
      }
    } else if (drag.mode === 'object') {
      const obj = state.objects[drag.objIndex];
      obj.dragging = false;
      if (isShortTap) {
        if (!obj.onBoard) {
          // Friendly 5-year-old tap on desk object -> hop gracefully onto the glass!
          const spots = [
            { bx: -0.22, by: -0.18 },
            { bx: 0.26, by: -0.14 },
            { bx: -0.24, by: 0.22 },
            { bx: 0.24, by: 0.20 },
          ];
          const sp = boardToScreen(spots[obj.id].bx, spots[obj.id].by);
          obj.onBoard = true;
          obj.targetSx = sp.x;
          obj.targetSy = sp.y;
          obj.targetAngle = obj.angle + 0.35;
          audio.playObjectTouch(obj.id, true);
          addRipple(sp.x, sp.y);
          registerPlayerAction(1.0);
        } else {
          // Tap object on glass -> smooth 30-deg rotation to explore birefringence angles!
          obj.targetAngle = obj.angle + Math.PI / 6;
          audio.playObjectTouch(obj.id, true);
          addRipple(obj.sx, obj.sy);
          registerPlayerAction(0.8);
        }
      } else {
        if (!obj.onBoard) {
          // Gently return to its home tray spot on the oak desk
          obj.targetSx = obj.homeX;
          obj.targetSy = obj.homeY;
        } else {
          addRipple(obj.sx, obj.sy);
          registerPlayerAction(1.0);
        }
      }
    } else if (drag.mode === 'dispenserTape') {
      audio.stopTapePeel();
      state.pullingFromDispenser = false;
      state.liveTapeScreen = null;
      if (isShortTap) {
        spawnAutoTapeFromDispenser();
      } else if (state.liveTape) {
        addTapeStrip(state.liveTape.cx, state.liveTape.cy, state.liveTape.angle, state.liveTape.halfLen);
      } else if (isPointOnBoard(drag.lastX, drag.lastY, 16)) {
        const bp = clampBoardPoint(screenToBoard(drag.lastX, drag.lastY).x, screenToBoard(drag.lastX, drag.lastY).y, 0.04);
        addTapeStrip(bp.x, bp.y, BOTTOM_POL_ANGLE + Math.PI * 0.25 + (Math.random() - 0.5) * 0.6, 0.2);
      }
      state.liveTape = null;
    } else if (drag.mode === 'tape') {
      audio.stopTapePeel();
      if (state.liveTape && !isShortTap) {
        addTapeStrip(state.liveTape.cx, state.liveTape.cy, state.liveTape.angle, state.liveTape.halfLen);
      } else if (isShortTap && drag.tapeStartBoard) {
        // Even a simple tap on the glass lays a neat clear tape strip at a fresh optical angle!
        const idx = state.autoTapeIndex++;
        const ang = BOTTOM_POL_ANGLE + Math.PI * 0.25 + ((idx % 5) - 2) * 0.28;
        addTapeStrip(drag.tapeStartBoard.x, drag.tapeStartBoard.y, ang, 0.19);
      }
      state.liveTape = null;
    }

    try {
      fgCanvas.releasePointerCapture(e.pointerId);
    } catch (_) {}
    drag.active = false;
    drag.pointerId = null;
    drag.mode = null;
  }

  fgCanvas.addEventListener('pointerdown', onPointerDown);
  fgCanvas.addEventListener('pointermove', onPointerMove);
  fgCanvas.addEventListener('pointerup', onPointerUp);
  fgCanvas.addEventListener('pointercancel', onPointerUp);

  // Subtle icon-only corner buttons (zero text!)
  btnUndo.addEventListener('click', () => {
    audio.unlock();
    if (state.tapes.length > 0) {
      state.tapes.pop();
      audio.playUndo();
    }
  });

  btnClear.addEventListener('click', () => {
    audio.unlock();
    state.tapes = [];
    // Gently return desk objects to their home trays
    for (const obj of state.objects) {
      obj.onBoard = false;
      obj.targetSx = obj.homeX;
      obj.targetSy = obj.homeY;
    }
    audio.playUndo();
  });

  btnSound.addEventListener('click', () => {
    const nextMuted = !audio.muted;
    audio.setMuted(nextMuted);
    btnSound.classList.toggle('muted', nextMuted);
    if (!nextMuted) {
      audio.unlock();
      audio.playPolarizerTick(state.lidPol);
    }
  });

  // --- Main Animation Loop ---
  const startPerfTime = performance.now();
  let lastTs = startPerfTime;

  function step(ts) {
    const dt = Math.min(0.12, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    state.time += dt;
    state.elapsedSinceStart = (ts - startPerfTime) / 1000;

    // 1) Automatic 60s-safety Big Transformation fallback timer (triggers at 32s even with zero touches!)
    if (!state.hasTransformedOnce && state.phase === 'open') {
      const timeFrac = state.elapsedSinceStart / AUTO_TRANSFORM_SEC;
      const actFrac = state.actionProgress / ACTION_TRANSFORM_GOAL;
      state.anticipation = Math.max(0, Math.min(1, Math.max(actFrac, (timeFrac - 0.55) / 0.45)));

      if (state.elapsedSinceStart >= AUTO_TRANSFORM_SEC) {
        triggerBigTransformation();
      }
    }

    // 2) Big Transformation Animation (Open -> Closed)
    if (state.phase === 'transforming') {
      state.transformT += dt;
      // Curtain sweeps closed smoothly over 0.0s .. 1.35s
      const curT = Math.min(1, state.transformT / 1.35);
      state.curtainClose = curT * curT * (3 - 2 * curT);
      state.ambientDim = state.curtainClose;

      // Giant hinged lid rises and swings down across the glass over 0.18s .. 1.48s
      const lidT = Math.max(0, Math.min(1, (state.transformT - 0.18) / 1.30));
      state.lidProgress = lidT;
      if (lidT > 0.36) {
        const s = (lidT - 0.36) / 0.64;
        const eased = 1 - Math.pow(1 - s, 2.4);
        state.lidAlpha = 1.0;
        // Sweep leading polarizing waterfall edge from top (-0.54) to bottom (+0.56)!
        state.lidDropY = -0.54 + eased * 1.10;
      } else {
        state.lidAlpha = 0.0;
        state.lidDropY = -0.56;
      }

      if (state.transformT >= 1.50) {
        state.phase = 'closed';
        state.lidProgress = 1.0;
        state.lidAlpha = 1.0;
        state.lidDropY = 0.58;
        state.curtainClose = 1.0;
        state.ambientDim = 1.0;
        // Kick off gentle hypnotic showcase rotation so child watches complementary colors breathe!
        state.lidShowcaseActive = true;
        state.lidShowcaseStartPol = state.lidPol;
        state.lidShowcaseT = 0;
        const b = state.boardRect;
        addRipple(b.x + b.w * 0.5, b.y + b.h * 0.5, 'rgba(130, 235, 255, 0.7)');
      }
    } else if (state.phase === 'opening') {
      state.transformT += dt;
      const t = Math.min(1, state.transformT / 0.85);
      const inv = 1 - t;
      state.lidProgress = inv;
      state.curtainClose = inv;
      state.ambientDim = inv;
      if (inv > 0.36) {
        const s = (inv - 0.36) / 0.64;
        state.lidAlpha = 1.0;
        state.lidDropY = -0.54 + s * 1.10;
      } else {
        state.lidAlpha = 0.0;
        state.lidDropY = -0.56;
      }
      if (t >= 1) {
        state.phase = 'open';
        state.lidProgress = 0;
        state.lidAlpha = 0;
        state.lidDropY = -0.56;
        state.curtainClose = 0;
        state.ambientDim = 0;
      }
    }

    // 3) Showcase gentle polarizer sweep right after Big Transformation lands
    if (state.lidShowcaseActive && state.phase === 'closed') {
      state.lidShowcaseT += dt;
      // Pause 0.45s so the initial crossed-polarizer jewel burst sinks in, then smoothly rotate PI over 3.2s
      if (state.lidShowcaseT > 0.45) {
        const u = Math.min(1, (state.lidShowcaseT - 0.45) / 3.2);
        const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
        state.lidPol = state.lidShowcaseStartPol + smooth * Math.PI;
        state.lidPolTarget = state.lidPol;
        if (u >= 1) {
          state.lidShowcaseActive = false;
        }
      }
    } else {
      // Smooth spring interpolation for tapped polarizer rotations
      state.lidPol += (state.lidPolTarget - state.lidPol) * Math.min(1, dt * 10);
    }

    state.lensPol += (state.lensPolTarget - state.lensPol) * Math.min(1, dt * 11);

    // 4) Smoothly dock/undock the small round hand-lens on the right wooden desk
    const targetLensScreen = state.lensDocked
      ? state.lensHomeScreen
      : boardToScreen(state.lensBoard.x, state.lensBoard.y);
    const targetLensR = state.lensDocked
      ? state.lensHomeScreen.r
      : state.lensBoard.r * state.boardRect.h;
    const targetHandleAng = state.lensDocked ? 1.50 : 0.78;
    if (drag.mode !== 'lens') {
      state.lensScreen.x += (targetLensScreen.x - state.lensScreen.x) * Math.min(1, dt * 7);
      state.lensScreen.y += (targetLensScreen.y - state.lensScreen.y) * Math.min(1, dt * 7);
    }
    state.lensScreen.r += (targetLensR - state.lensScreen.r) * Math.min(1, dt * 7);
    state.lensScreen.handleAngle += (targetHandleAng - state.lensScreen.handleAngle) * Math.min(1, dt * 7);
    const lbCur = screenToBoard(state.lensScreen.x, state.lensScreen.y);
    // Keep WebGL hand-lens synced with its animated screen position, fading out once lid covers
    const activeLens = Math.max(0, 1 - state.lidProgress * 2.2);
    const prevLBx = state.lensBoard.x;
    const prevLBy = state.lensBoard.y;
    const renderLensBoard = {
      x: lbCur.x,
      y: lbCur.y,
      r: state.lensBoard.r,
      active: activeLens,
    };

    // 5) Smooth motion & crossfade of the 4 everyday clear objects
    for (const obj of state.objects) {
      if (!obj.dragging) {
        obj.sx += (obj.targetSx - obj.sx) * Math.min(1, dt * 11);
        obj.sy += (obj.targetSy - obj.sy) * Math.min(1, dt * 11);
      }
      obj.angle += (obj.targetAngle - obj.angle) * Math.min(1, dt * 12);
      const targetBoardAlpha = obj.onBoard ? 1.0 : 0.0;
      obj.onBoardAlpha += (targetBoardAlpha - obj.onBoardAlpha) * Math.min(1, dt * 14);
      syncObjectBoardCoords(obj);
    }

    // 6) Dispenser pulse & ripples decay
    state.dispenserPulse = Math.max(0, state.dispenserPulse - dt * 2.8);
    for (let i = state.ripples.length - 1; i >= 0; i--) {
      state.ripples[i].age += dt;
      if (state.ripples[i].age >= state.ripples[i].maxAge) {
        state.ripples.splice(i, 1);
      }
    }

    // 7) Render all 3 stacked layers
    scene.renderBackground(state);
    optics.render({
      time: state.time,
      bottomPol: state.bottomPol,
      lensBoard: renderLensBoard,
      lensPol: state.lensPol,
      lidDropY: state.lidDropY,
      lidPol: state.lidPol,
      lidAlpha: state.lidAlpha,
      ambientDim: state.ambientDim,
      tapes: state.tapes,
      liveTape: state.liveTape,
      objects: state.objects,
    });
    scene.renderForeground(state);

    // Restore logical lensBoard anchor when docked so re-opening returns it nicely onto the glass
    if (state.lensDocked) {
      state.lensBoard.x = prevLBx;
      state.lensBoard.y = prevLBy;
    }

    requestAnimationFrame(step);
  }

  window.addEventListener('resize', computeLayout);
  computeLayout();
  initStarterCollage();

  // Expose tiny read-only debug hook for our automated playtest verification
  global.__GAME_STATE__ = state;

  requestAnimationFrame(step);
})(window);
