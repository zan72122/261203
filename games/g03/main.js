(() => {
  'use strict';

  const canvas = document.getElementById('stage');
  const btnSound = document.getElementById('btn-sound');
  const btnReset = document.getElementById('btn-reset');

  const physics = new window.ParkPhysics();
  const audio = new window.ParkAudio();
  const renderer = new window.ParkRenderer(canvas);

  // Expose state reference for clean playtest inspection (zero UI impact)
  window.__parkState = physics;

  function handleResize() {
    const w = window.innerWidth || 1194;
    const h = window.innerHeight || 834;
    renderer.resize(w, h, window.devicePixelRatio || 1);
  }
  handleResize();
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => setTimeout(handleResize, 120));

  // Pointer / Touch Interaction: Tap anywhere OR Drag vertically to bend & release the springy cherry bough!
  let activePointerId = null;
  let downX = 0;
  let downY = 0;
  let dragging = false;

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();

    if (activePointerId !== null) return;
    activePointerId = e.pointerId;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }

    downX = e.clientX;
    downY = e.clientY;
    dragging = false;

    // Immediate crisp elastic tap response on touch-down so iPad feels zero-latency!
    const normX = e.clientX / Math.max(1, renderer.w);
    const normY = e.clientY / Math.max(1, renderer.h);
    const s = physics.swing;
    const goodPhase = Math.abs(s.theta) < 0.65 || (s.theta * s.omega) < 0;
    physics.triggerTap(normX, normY);
    renderer.addTouchRipple(e.clientX, e.clientY, goodPhase);
  }, { passive: false });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activePointerId) return;
    e.preventDefault();
    const dy = e.clientY - downY;
    const dx = e.clientX - downX;
    if (!dragging && Math.abs(dy) > 16 && Math.abs(dy) >= Math.abs(dx) * 0.5) {
      dragging = true;
      physics.startDrag(downY / Math.max(1, renderer.h));
    }
    if (dragging) {
      physics.moveDrag(dy / Math.max(1, renderer.h));
    }
  }, { passive: false });

  function finishPointer(e) {
    if (e.pointerId !== activePointerId) return;
    if (dragging) {
      physics.endDrag();
    }
    activePointerId = null;
    dragging = false;
  }

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);

  // Prevent iOS Safari accidental double-tap zoom / gesture scroll
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  // Icon-only sound toggle button
  btnSound.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    const muted = audio.toggleMute();
    btnSound.classList.toggle('muted', muted);
  });

  // Icon-only reset button
  btnReset.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    physics.reset();
    renderer.clearCarpet();
  });

  // Main animation loop
  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    physics.step(dt);
    audio.handleEvents(physics.events, physics);
    renderer.render(physics, dt);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
