(function () {
  'use strict';

  const canvas = document.getElementById('stage');
  const btnReset = document.getElementById('btn-reset');
  const btnAudio = document.getElementById('btn-audio');

  const audio = new window.G06Audio();
  const sim = new window.G06Sim(audio);
  const renderer = new window.G06Renderer(canvas, sim);

  // Expose internal state for automated verification
  window.__G06 = { sim, renderer, audio };

  function handleResize() {
    renderer.resize(window.innerWidth, window.innerHeight);
  }
  handleResize();
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => setTimeout(handleResize, 120));

  // Active pointers map for full iPad multi-touch support
  const pointers = new Map();
  let swirlEnergy = 0;

  function pointInInnerDish(x, y, pad = 0) {
    const inner = renderer.layout.inner;
    return (
      x >= inner.x - pad &&
      x <= inner.x + inner.w + pad &&
      y >= inner.y - pad &&
      y <= inner.y + inner.h + pad
    );
  }

  function screenToUV(x, y) {
    const inner = renderer.layout.inner;
    return {
      u: Math.max(0.01, Math.min(0.99, (x - inner.x) / inner.w)),
      v: Math.max(0.01, Math.min(0.99, (y - inner.y) / inner.h))
    };
  }

  function hitTestBowl(x, y) {
    const bowls = renderer.layout.bowls;
    for (let i = 0; i < bowls.length; i++) {
      const b = bowls[i];
      if (Math.hypot(x - b.x, y - b.y) <= b.r * 1.32) {
        return { index: i, bowl: b };
      }
    }
    return null;
  }

  function hitTestLoupe(x, y) {
    const lp = renderer.loupe;
    if (Math.hypot(x - lp.x, y - lp.y) <= lp.r * 1.25) return true;
    // Also hit-test handle region (bottom-left at ~135 deg)
    const hx = lp.x + Math.cos(Math.PI * 0.74) * (lp.r * 1.55);
    const hy = lp.y + Math.sin(Math.PI * 0.74) * (lp.r * 1.55);
    if (Math.hypot(x - hx, y - hy) <= lp.r * 0.72) return true;
    return false;
  }

  function hitTestSpoon(x, y) {
    const sp = renderer.spoon;
    const len = renderer.layout.spoonHome.len;
    const dx = x - sp.x;
    const dy = y - sp.y;
    const cos = Math.cos(-sp.angle);
    const sin = Math.sin(-sp.angle);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    return Math.abs(lx) <= 34 && Math.abs(ly) <= len * 0.62;
  }

  function hitTestTeapot(x, y) {
    if (sim.pourState !== 'idle') return false;
    const pose = renderer.getTeapotPose();
    return Math.hypot(x - pose.x, y - pose.y) <= pose.r * 1.28;
  }

  function onPointerDown(e) {
    e.preventDefault();
    audio.unlock();

    const x = e.clientX;
    const y = e.clientY;
    const pid = e.pointerId;
    try {
      canvas.setPointerCapture(pid);
    } catch (_) {}

    // Priority 1: Sugar Bowls (tap or drag crystal!)
    const bowlHit = hitTestBowl(x, y);
    if (bowlHit) {
      renderer.bowlBounce[bowlHit.index] = 1.0;
      renderer.draggedCrystal = {
        species: bowlHit.bowl.species,
        x,
        y,
        pointerId: pid
      };
      pointers.set(pid, {
        mode: 'crystal',
        species: bowlHit.bowl.species,
        bowlIndex: bowlHit.index,
        bowlX: bowlHit.bowl.x,
        bowlY: bowlHit.bowl.y,
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        moved: false
      });
      return;
    }

    // Priority 2: Brass Magnifying Glass (only if not already grabbed)
    if (!renderer.loupe.active && hitTestLoupe(x, y)) {
      renderer.loupe.active = true;
      pointers.set(pid, {
        mode: 'loupe',
        offsetX: renderer.loupe.x - x,
        offsetY: renderer.loupe.y - y,
        lastX: x,
        lastY: y
      });
      return;
    }

    // Priority 3: Silver Teaspoon
    if (!renderer.spoon.active && hitTestSpoon(x, y)) {
      renderer.spoon.active = true;
      pointers.set(pid, {
        mode: 'spoon',
        offsetX: renderer.spoon.x - x,
        offsetY: renderer.spoon.y - y,
        lastX: x,
        lastY: y
      });
      return;
    }

    // Priority 4: Steaming Glass Teapot
    if (hitTestTeapot(x, y)) {
      sim.nudgeTeapot();
      pointers.set(pid, { mode: 'teapot', lastX: x, lastY: y });
      return;
    }

    // Priority 5: Direct Finger Interaction inside Glass Dish (stir water or tap ice wall!)
    if (pointInInnerDish(x, y, 16)) {
      const uv = screenToUV(x, y);
      const seg = Math.min(sim.ICE_SEGS - 1, Math.max(0, Math.floor(uv.v * sim.ICE_SEGS)));
      if (sim.iceThickness[seg] > 0.08 && Math.abs(uv.u - 0.5) < 0.065) {
        sim.nudgeIceWall(uv.v, 0.85);
      } else {
        sim.addRipple(uv.u, uv.v, 0.55);
        sim.injectRadialImpulse(uv.u, uv.v, 0.14, 0.09);
      }
      pointers.set(pid, {
        mode: 'water',
        lastX: x,
        lastY: y,
        lastU: uv.u,
        lastV: uv.v
      });
      return;
    }

    pointers.set(pid, { mode: 'none', lastX: x, lastY: y });
  }

  function onPointerMove(e) {
    const st = pointers.get(e.pointerId);
    if (!st) return;
    e.preventDefault();

    const x = e.clientX;
    const y = e.clientY;

    if (st.mode === 'crystal') {
      if (Math.hypot(x - st.startX, y - st.startY) > 18) {
        st.moved = true;
      }
      if (renderer.draggedCrystal && renderer.draggedCrystal.pointerId === e.pointerId) {
        renderer.draggedCrystal.x = x;
        renderer.draggedCrystal.y = y;
      }
    } else if (st.mode === 'loupe') {
      const pad = renderer.loupe.r * 0.55;
      renderer.loupe.x = Math.max(pad, Math.min(renderer.width - pad, x + st.offsetX));
      renderer.loupe.y = Math.max(pad, Math.min(renderer.height - pad, y + st.offsetY));
    } else if (st.mode === 'spoon') {
      renderer.spoon.x = x + st.offsetX;
      renderer.spoon.y = y + st.offsetY;
      // Gently tilt spoon toward movement direction
      const vx = x - st.lastX;
      renderer.spoon.angle = Math.max(-0.65, Math.min(0.45, -0.22 + vx * 0.015));

      // Tip of spoon bowl stirs water!
      const len = renderer.layout.spoonHome.len;
      const tipX = renderer.spoon.x + Math.sin(renderer.spoon.angle) * (len * 0.22);
      const tipY = renderer.spoon.y - Math.cos(renderer.spoon.angle) * (len * 0.22);
      if (pointInInnerDish(tipX, tipY, 8)) {
        const uv = screenToUV(tipX, tipY);
        const prevTipX = st.lastX + st.offsetX + Math.sin(renderer.spoon.angle) * (len * 0.22);
        const prevTipY = st.lastY + st.offsetY - Math.cos(renderer.spoon.angle) * (len * 0.22);
        const prevUV = screenToUV(prevTipX, prevTipY);
        const du = uv.u - prevUV.u;
        const dv = uv.v - prevUV.v;
        sim.injectStir(uv.u, uv.v, du, dv, 0.115, true);
        swirlEnergy = Math.min(1, swirlEnergy + Math.hypot(du, dv) * 14);
      }
    } else if (st.mode === 'water') {
      if (pointInInnerDish(x, y, 22)) {
        const uv = screenToUV(x, y);
        const du = uv.u - st.lastU;
        const dv = uv.v - st.lastV;
        sim.injectStir(uv.u, uv.v, du, dv, 0.088, false);
        swirlEnergy = Math.min(1, swirlEnergy + Math.hypot(du, dv) * 11);
        st.lastU = uv.u;
        st.lastV = uv.v;
      }
    }

    st.lastX = x;
    st.lastY = y;
  }

  function onPointerUp(e) {
    const st = pointers.get(e.pointerId);
    if (!st) return;
    e.preventDefault();

    const x = e.clientX;
    const y = e.clientY;

    if (st.mode === 'crystal') {
      if (renderer.draggedCrystal && renderer.draggedCrystal.pointerId === e.pointerId) {
        renderer.draggedCrystal = null;
      }
      if (st.moved && pointInInnerDish(x, y, 28)) {
        // Dropped directly into the dish!
        const uv = screenToUV(x, y);
        sim.dropCrystalDirectly(uv.u, uv.v, st.species);
      } else {
        // Effortless tap on a bowl -> launches a crystal in a cheerful arc into the dish!
        const iceUp = sim.getIceWallIntegrity() > 0.15;
        let targetU;
        if (iceUp) {
          if (st.species === 0) targetU = 0.14 + Math.random() * 0.26;
          else if (st.species === 1) targetU = 0.60 + Math.random() * 0.26;
          else targetU = Math.random() < 0.5 ? 0.18 + Math.random() * 0.22 : 0.60 + Math.random() * 0.22;
        } else {
          targetU = 0.14 + Math.random() * 0.72;
        }
        const targetV = 0.18 + Math.random() * 0.64;
        sim.launchCrystalFromBowl(st.species, st.bowlX, st.bowlY, targetU, targetV);
      }
    } else if (st.mode === 'loupe') {
      renderer.loupe.active = false;
      // If dropped outside the dish, gently snap back to resting corner on table
      if (!pointInInnerDish(renderer.loupe.x, renderer.loupe.y, renderer.loupe.r * 0.5)) {
        renderer.loupe.overDish = false;
      }
    } else if (st.mode === 'spoon') {
      renderer.spoon.active = false;
    }

    pointers.delete(e.pointerId);
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: false });
  canvas.addEventListener('pointermove', onPointerMove, { passive: false });
  canvas.addEventListener('pointerup', onPointerUp, { passive: false });
  canvas.addEventListener('pointercancel', onPointerUp, { passive: false });

  // Prevent iOS Safari bounce/gesture interference
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

  // Icon-only utility buttons
  btnReset.addEventListener('click', () => {
    audio.unlock();
    audio.playGlassClink(1.12);
    audio.updatePour(false, 0);
    sim.reset();
    renderer.loupe.overDish = false;
    renderer.loupe.active = false;
    renderer.spoon.active = false;
  });

  btnAudio.addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    btnAudio.classList.toggle('muted', muted);
    if (!muted) audio.playGlassClink(1.0);
  });

  // Main 60fps animation loop
  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    sim.step(dt);

    // Smoothly return silver spoon to its porcelain rest when released
    if (!renderer.spoon.active) {
      const k = 1 - Math.exp(-dt * 9);
      renderer.spoon.x += (renderer.spoon.homeX - renderer.spoon.x) * k;
      renderer.spoon.y += (renderer.spoon.homeY - renderer.spoon.y) * k;
      renderer.spoon.angle += (-0.22 - renderer.spoon.angle) * k;
    }

    // Smoothly return magnifying glass home if dropped off the dish
    if (!renderer.loupe.active && !renderer.loupe.overDish) {
      const k = 1 - Math.exp(-dt * 8);
      renderer.loupe.x += (renderer.loupe.homeX - renderer.loupe.x) * k;
      renderer.loupe.y += (renderer.loupe.homeY - renderer.loupe.y) * k;
    }

    // Smooth swirl audio envelope
    swirlEnergy *= Math.exp(-dt * 7.5);
    audio.updateSwirl(swirlEnergy);

    renderer.render();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
