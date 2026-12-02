// Main Loop, Unified Touch/Pointer Controls & Audio Event Dispatch
(function (global) {
  'use strict';

  const canvas = document.getElementById('stage');
  const btnLaunch = document.getElementById('btn-launch');
  const btnSound = document.getElementById('btn-sound');
  const btnReset = document.getElementById('btn-reset');

  const world = new global.PendulumPhysics.PendulumWorld();
  const renderer = new global.LivingRoomRenderer(canvas);
  const audio = new global.LivingRoomAudio();

  function handleResize() {
    renderer.resize(world);
  }

  handleResize();
  global.addEventListener('resize', handleResize);
  global.addEventListener('orientationchange', () => setTimeout(handleResize, 120));

  function dispatchEvents(events) {
    if (!events || events.length === 0) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'chime':
          audio.playChime(ev.noteIdx, ev.intensity, ev.flip);
          break;
        case 'grab':
          audio.playGrab();
          break;
        case 'release':
          audio.playRelease(ev.height, ev.count);
          break;
        case 'flick':
          audio.playFlick(ev.count);
          break;
        case 'ratchet':
          audio.playRatchet(ev.notch);
          break;
        case 'perchTap':
          audio.playPerchTap();
          break;
        case 'transform':
          audio.playBigTransformation();
          break;
        case 'curtain':
          audio.playCurtain();
          break;
        case 'plant':
          audio.playPlant();
          break;
        case 'sofa':
          audio.playSofa();
          break;
        case 'mug':
          audio.playMug();
          break;
      }
    }
  }

  function inRect(x, y, rect) {
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  function inCircle(x, y, c) {
    return Math.hypot(x - c.x, y - c.y) <= c.r;
  }

  // Unified pointer interaction (tap OR drag, ultra-forgiving for 5yo hands on iPad Pro)
  let activePointerId = null;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let pointerDownTime = 0;
  let dragEngaged = false;
  let downOnProp = null;

  function getCanvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (activePointerId !== null) return;
    e.preventDefault();
    audio.ensureContext();

    activePointerId = e.pointerId;
    canvas.setPointerCapture(e.pointerId);

    const pt = getCanvasPoint(e);
    pointerDownX = pt.x;
    pointerDownY = pt.y;
    pointerDownTime = performance.now();
    dragEngaged = false;
    downOnProp = null;

    const hz = renderer.hitZones;

    // Check interactive props first (if user taps them without dragging into pendulums)
    if (world.phase === 'calm' && inCircle(pt.x, pt.y, hz.perch)) {
      downOnProp = 'perch';
    } else if (inRect(pt.x, pt.y, hz.mug)) {
      downOnProp = 'mug';
    } else if (inRect(pt.x, pt.y, hz.sofa)) {
      downOnProp = 'sofa';
    } else if (inRect(pt.x, pt.y, hz.plant)) {
      downOnProp = 'plant';
    } else if (inRect(pt.x, pt.y, hz.window)) {
      downOnProp = 'window';
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activePointerId) return;
    e.preventDefault();
    const pt = getCanvasPoint(e);
    const moved = Math.hypot(pt.x - pointerDownX, pt.y - pointerDownY);

    if (!dragEngaged && moved > 12) {
      // Begin smooth tactile dragging of the double pendulums!
      dragEngaged = true;
      downOnProp = null;
      canvas.classList.add('dragging');
      const evs = [];
      world.startDrag(pt.x, pt.y, evs);
      dispatchEvents(evs);
    }

    if (dragEngaged) {
      world.moveDrag(pt.x, pt.y);
    }
  });

  function finishPointer(e) {
    if (e.pointerId !== activePointerId) return;
    e.preventDefault();
    const pt = getCanvasPoint(e);
    const evs = [];

    if (dragEngaged) {
      world.endDrag(evs);
      canvas.classList.remove('dragging');
    } else {
      // Quick tap!
      if (downOnProp === 'perch') {
        world.tapPerched(pt.x, pt.y, evs);
      } else if (downOnProp === 'mug') {
        world.tapMug(pt.x, pt.y, evs);
      } else if (downOnProp === 'sofa') {
        world.tapSofa(pt.x, pt.y, evs);
      } else if (downOnProp === 'plant') {
        world.tapPlant(pt.x, pt.y, evs);
      } else if (downOnProp === 'window') {
        world.tapCurtain(pt.x, pt.y, evs);
      } else {
        // Anywhere on the sunlit wall / pendulum zone -> joyful chaotic flick!
        world.tapFlick(pt.x, pt.y, evs);
      }
    }

    dispatchEvents(evs);
    activePointerId = null;
    dragEngaged = false;
    downOnProp = null;
  }

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);

  // Prevent iOS Safari bounce / double-tap zoom gestures
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  // Icon-only top-right buttons
  btnLaunch.addEventListener('click', () => {
    audio.ensureContext();
    const evs = [];
    world.triggerAutoLaunch(evs);
    dispatchEvents(evs);
  });

  btnSound.addEventListener('click', () => {
    audio.ensureContext();
    const muted = audio.toggleMute();
    btnSound.classList.toggle('muted', muted);
  });

  btnReset.addEventListener('click', () => {
    audio.ensureContext();
    world.reset();
    renderer.resize(world);
    audio.playGrab();
  });

  // Main 60fps animation loop
  let lastTime = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    // Also engage drag smoothly if the player holds down a finger steadily on the pendulum zone (>170ms)
    if (
      activePointerId !== null &&
      !dragEngaged &&
      !downOnProp &&
      now - pointerDownTime > 170
    ) {
      dragEngaged = true;
      canvas.classList.add('dragging');
      const evs = [];
      world.startDrag(pointerDownX, pointerDownY, evs);
      dispatchEvents(evs);
    }

    const events = world.step(dt);
    dispatchEvents(events);
    renderer.render(world, dt);

    global.requestAnimationFrame(tick);
  }

  global.requestAnimationFrame(tick);

  // Lightweight inspection handle for automated playtesting (no visual impact)
  global.__g04 = { world, renderer, audio };
})(window);
