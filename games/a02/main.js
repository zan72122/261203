'use strict';
(function () {
  const A = window.A02, M = A.M, G = A.G, Hog = A.Hog, W = A.World;
  const canvas = document.getElementById('stage');
  const gl = G.init(canvas);
  if (!gl) return;
  Hog.init(); W.init();
  let scale = 1;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * scale;
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  window.addEventListener('resize', resize); resize();
  const st = { time: 0, cam: { eye: [0, 1.25, 4.3], at: [0, 0.22, 0], fov: 0.5 }, pose: Hog.defaultPose(), dishItems: [], treats: [], ball: { on: false }, focus: 4.4, crumbs: [], occluders: [] };
  A.st = st;
  A.dbg = { frame(t) { st.time = t; resize(); W.updateMotes(0.016, t); W.render(st); } };
  function loop(ms) { if (!A.dbg.manual) { st.time = ms / 1000; resize(); W.updateMotes(0.016, st.time); W.render(st); } requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
})();
