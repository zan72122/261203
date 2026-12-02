// Entry point & Multi-Touch iPad Pro Pointer Controller
(function () {
  const canvas = document.getElementById('stage');
  const btnSound = document.getElementById('btn-sound');
  const iconSoundOn = document.getElementById('icon-sound-on');
  const iconSoundOff = document.getElementById('icon-sound-off');
  const btnReset = document.getElementById('btn-reset');

  const audio = new window.BathAudio();
  const world = new window.BathWorld(audio);
  const renderer = new window.BathRenderer(canvas);

  // Expose world lightly for debugging/testing if needed (no visual impact)
  window.__bathWorld = world;

  function handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.resize(w, h);
    world.resize(w, h);
  }

  handleResize();
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => setTimeout(handleResize, 120));

  // Spawn a few gentle starter bubbles floating over the warm bath
  for (let i = 0; i < 4; i++) {
    world.spawnBubble(
      world.width * (0.28 + Math.random() * 0.48),
      world.tubRimY - 40 - Math.random() * 140,
      18 + Math.random() * 16
    );
  }

  // Multi-touch pointer state map: pointerId -> { ring, startX, startY, lastX, lastY, moved }
  const pointers = new Map();

  function getCanvasPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    canvas.setPointerCapture(e.pointerId);
    const pos = getCanvasPos(e);

    // Check if touching an un-grabbed bath ring
    const ring = world.hitTestRing(pos.x, pos.y);
    if (ring && !ring.dragging) {
      ring.dragging = true;
      ring.pointerId = e.pointerId;
      ring.dragOffsetX = ring.x - pos.x;
      ring.dragOffsetY = ring.y - pos.y;
      ring.vx = 0;
      ring.vy = 0;
      ring.filmWobble = Math.min(0.6, ring.filmWobble + 0.25);
      audio.playDrip(0.06);

      pointers.set(e.pointerId, {
        ring,
        startX: pos.x,
        startY: pos.y,
        lastX: pos.x,
        lastY: pos.y,
        moved: false
      });
    } else {
      pointers.set(e.pointerId, {
        ring: null,
        startX: pos.x,
        startY: pos.y,
        lastX: pos.x,
        lastY: pos.y,
        moved: false
      });
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const pos = getCanvasPos(e);
    const dx = pos.x - p.lastX;
    const dy = pos.y - p.lastY;

    if (!p.moved && Math.hypot(pos.x - p.startX, pos.y - p.startY) > 10) {
      p.moved = true;
    }

    if (p.ring) {
      const targetX = pos.x + p.ring.dragOffsetX;
      const targetY = pos.y + p.ring.dragOffsetY;
      p.ring.vx = (targetX - p.ring.x) * 14;
      p.ring.vy = (targetY - p.ring.y) * 14;
      p.ring.x = targetX;
      p.ring.y = targetY;
    } else {
      // Gentle finger breeze pushes floating soap bubbles around!
      world.breeze.active = true;
      world.breeze.x = pos.x;
      world.breeze.y = pos.y;
      world.breeze.vx = dx * 28;
      world.breeze.vy = dy * 28;

      // Dragging through the bathwater splashes gently!
      if (pos.y > world.tubRimY && Math.hypot(dx, dy) > 8 && Math.random() < 0.25) {
        world.waterWaves.push({ x: pos.x, r: 6, maxR: 75, alpha: 0.55 });
        world.spawnBubble(pos.x, world.waterY - 12, 12 + Math.random() * 14);
        world.addFoamCharge(0.02);
      }
    }

    p.lastX = pos.x;
    p.lastY = pos.y;
  });

  function endPointer(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const pos = getCanvasPos(e);

    if (p.ring) {
      p.ring.dragging = false;
      p.ring.pointerId = null;
      // Gentle tap on a ring itself -> cute bubble pop-out from the ring!
      if (!p.moved) {
        p.ring.filmWobble = 0.65;
        world.spawnBubble(p.ring.x, p.ring.y - p.ring.r * 0.4, p.ring.r * 0.38, (Math.random() - 0.5) * 20, -34);
        audio.playPop(p.ring.r * 0.85);
        world.addFoamCharge(0.05);
      }
    } else if (!p.moved) {
      // Pure tap -> pop film/bubble, splash tub, tap duck/soap/faucet, or pop Cathedral wall!
      world.handleTap(pos.x, pos.y);
    }

    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      world.breeze.active = false;
    }
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  // Prevent Safari double-tap zoom / gesture zoom
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  // Icon-only HUD buttons
  btnSound.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    const nextMuted = !audio.muted;
    audio.setMuted(nextMuted);
    iconSoundOn.classList.toggle('hidden', nextMuted);
    iconSoundOff.classList.toggle('hidden', !nextMuted);
  });

  btnReset.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    world.resetAll();
  });

  // Main 60fps animation loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    world.update(dt);
    renderer.render(world);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
