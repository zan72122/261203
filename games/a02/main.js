// a02: boot, loop, touch -> world rays, wordless finger hint.
'use strict';
(function () {
  const A = window.A02, M = A.M, G = A.G, Hog = A.Hog, W = A.World, Sim = A.Sim;
  const canvas = document.getElementById('stage');
  const gl = G.init(canvas);
  if (!gl) return;
  Hog.init(); W.init();

  let scale = 1, slow = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  window.addEventListener('resize', resize); resize();

  // ---- finger hint (a picture, never words) ----
  (function () {
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
    x.lineJoin = x.lineCap = 'round';
    const rr = (px, py, w, h, r, rot) => { x.save(); x.translate(px, py); x.rotate(rot || 0); x.beginPath(); x.moveTo(-w / 2 + r, -h / 2); x.arcTo(w / 2, -h / 2, w / 2, h / 2, r); x.arcTo(w / 2, h / 2, -w / 2, h / 2, r); x.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r); x.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r); x.closePath(); x.restore(); };
    const part = (fn) => { x.shadowColor = 'rgba(60,35,20,0.35)'; x.shadowBlur = 14; x.shadowOffsetY = 6; x.fillStyle = '#fff3e6'; fn(); x.fill(); x.shadowColor = 'transparent'; x.strokeStyle = 'rgba(150,105,80,0.9)'; x.lineWidth = 5; fn(); x.stroke(); };
    part(() => rr(150, 176, 104, 96, 34, 0.1));          // palm
    part(() => rr(196, 150, 40, 62, 20, 0.5));           // little fingers curled
    part(() => rr(170, 128, 42, 66, 21, 0.25));
    part(() => rr(88, 168, 44, 78, 22, -0.9));           // thumb
    part(() => rr(112, 92, 44, 150, 22, -0.14));         // index finger
    x.fillStyle = '#fff3e6'; rr(146, 170, 84, 78, 28, 0.1); x.fill();
    W.setHintTexture(c);
  })();
  const hint = { alpha: 0, x: 0, y: 0, w: 0.15, t: -1, from: [0, 0], to: [0, 0], next: 3.6 };
  function updateHint(dt, st, aspect) {
    const s = Sim.stats, H = Sim.H;
    if (!W.VP) return null;
    const sc = Sim.scent;
    if (hint.t < 0) {
      const free = Sim.time > hint.next && H.curl < 0.1 && npointers === 0 && Sim.cam0() && Sim.calm();
      const dishHint = free && !s.dragged && s.fed === 0 && Sim.idle() > 3.2;
      const flowerHint = free && sc.on && sc.st === 'rest' && !s.scentTouched && s.anoints > 0 && Sim.time - s.anointEnd > 24 && Sim.idle() > 6 && H.mode === 'wander';
      if (dishHint && !(flowerHint && hint.kind === 0)) {     // a child who only watches is shown the two in turn
        hint.t = 0; hint.kind = 0; hint.out = 1;
        hint.from = W.project([W.DISH.pos[0], 0.12, W.DISH.pos[2]]);
        const f = [Math.cos(H.yaw), -Math.sin(H.yaw)];
        hint.to = W.project([M.clamp(H.x + f[0] * 1.0, -1.0, 1.3), 0.05, M.clamp(H.z + f[1] * 1.0, -0.9, 0.9)]);
      } else if (flowerHint) {
        hint.t = 0; hint.kind = 1; hint.out = 1;        // "touch the flower": the smell is new again
        hint.from = hint.to = W.project([sc.pos[0], sc.pos[1] + 0.04, sc.pos[2]]);
      } else return null;
    }
    hint.t += dt; const t = hint.t;
    hint.out = Sim.calm() ? 1 : Math.max(0, (hint.out === undefined ? 1 : hint.out) - dt * 4);
    if (hint.out <= 0) { hint.t = -1; hint.out = 1; hint.next = Sim.time + 6; return null; }
    if (hint.kind === 1) {
      if (npointers > 0 || s.scentTouched || !sc.on || sc.st !== 'rest') { hint.t = -1; hint.next = Sim.time + 9; return null; }
      const a = M.smooth(0, 0.3, t) * M.smooth(2.5, 2.1, t), tap = Math.max(0, Math.sin((t - 0.5) * Math.PI * 2 / 0.8)) * (t > 0.5 && t < 2.1 ? 1 : 0);
      const w = hint.w * (1 - 0.10 * tap);
      if (t > 2.6) { hint.t = -1; hint.next = Sim.time + 9; }
      return { alpha: a * 0.92 * hint.out, x: hint.from[0] + w * 0.18, y: hint.from[1] - w * aspect * 0.82 + (1 - tap) * 0.035, w };
    }
    if (npointers > 0 || s.dragged) { hint.t = -1; hint.next = Sim.time + 7; return null; }
    const k = M.smooth(0.7, 2.2, t), p = [M.lerp(hint.from[0], hint.to[0], k), M.lerp(hint.from[1], hint.to[1], k) + Math.sin(k * Math.PI) * 0.10];
    const a = M.smooth(0, 0.35, t) * M.smooth(3.1, 2.6, t);
    const press = M.smooth(0.4, 0.6, t) * M.smooth(2.5, 2.3, t);
    const w = hint.w * (1 - 0.10 * press);
    if (t > 3.2) { hint.t = -1; hint.next = Sim.time + 6.5; }
    // fingertip sits at texture (0.41, 0.09) -> offset so the tip is on p
    return { alpha: a * 0.92 * hint.out, x: p[0] + w * 0.18, y: p[1] - w * aspect * 0.82, w };
  }
  Sim.cam0 = () => true;

  // ---- input ----
  let npointers = 0; const lastXY = {};
  function rayOf(e) {
    const r = canvas.getBoundingClientRect();
    return W.ray(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault(); A.Audio.unlock();
    if (!W.invVP) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
    lastXY[e.pointerId] = [e.clientX, e.clientY]; npointers = Object.keys(lastXY).length;
    Sim.pointerDown(e.pointerId, rayOf(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    const l = lastXY[e.pointerId]; if (!l) return; e.preventDefault();
    const d = Math.hypot(e.clientX - l[0], e.clientY - l[1]); l[0] = e.clientX; l[1] = e.clientY;
    Sim.pointerMove(e.pointerId, rayOf(e), d);
  });
  ['pointerup', 'touchend', 'click'].forEach((n) => window.addEventListener(n, () => A.Audio.unlock(), { passive: true }));
  const up = (e) => { if (!lastXY[e.pointerId]) return; delete lastXY[e.pointerId]; npointers = Object.keys(lastXY).length; Sim.pointerUp(e.pointerId); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  ['contextmenu', 'gesturestart', 'gesturechange', 'dblclick', 'selectstart'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  // ---- loop ----
  let last = 0;
  function frame(dt) {
    resize();
    const aspect = canvas.width / canvas.height;
    Sim.update(dt);
    W.updateMotes(dt, Sim.time);
    const st = Sim.state(aspect);
    st.hint = updateHint(dt, st, aspect);
    if (A.dbgCam) { st.cam = A.dbgCam(st); st.focus = M.len(M.sub(st.cam.eye, st.cam.at)); }
    W.render(st);
    A.st = st;
  }
  function loop(ms) {
    requestAnimationFrame(loop);
    if (A.dbg.manual) return;
    const now = ms / 1000; let dt = now - last; last = now;
    if (dt > 0.25) dt = 0.016; dt = Math.min(dt, 0.05);
    frame(dt);
    // gentle dynamic resolution so it stays smooth on any tablet
    if (dt > 0.026) slow++; else slow = Math.max(0, slow - 1);
    if (slow > 50 && scale > 0.62) { scale *= 0.86; slow = 0; }
  }
  A.dbg = {
    manual: /[?&]dbg/.test(location.search),
    run(sec, step) { step = step || 1 / 30; for (let t = 0; t < sec - 1e-6; t += step) { Sim.update(step); W.updateMotes(step, Sim.time); updateHint(step, null, canvas.width / canvas.height); } frame(1e-4); return Sim.H.mode; },
    hintKind: () => (hint.t >= 0 ? hint.kind : -1),
    frame,
  };
  requestAnimationFrame(loop);
})();
