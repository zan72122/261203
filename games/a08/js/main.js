// a08 — temporary model viewer (will become the game loop)
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, M } = A8;
  const qs = new URLSearchParams(location.search);
  const num = (k, d) => (qs.has(k) ? parseFloat(qs.get(k)) : d);
  const canvas = document.getElementById('stage');
  const G = A8.initGL(canvas);
  const gl = G.gl;
  const model = A8.buildGlider({ strands: num('strands', 110000), memStrands: num('mem', 30000) });
  const rig = new A8.Rig(model);
  const gpu = new A8.GliderGPU(G, model);
  A8.dbg = { model, rig, gpu };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  }
  resize();
  window.addEventListener('resize', resize);

  const pose = qs.get('pose') || 'bind';
  function applyPose(t) {
    const P = rig.pose, B = model.B;
    if (pose === 'bind') {
      P.rootP = [0, 0, 0]; P.rootQ = Q.euler(0, 0, 0);
      for (let si = 0; si < 2; si++) {
        const s = si ? -1 : 1;
        const a = model.limbDef(s, true), l = model.limbDef(s, false);
        P.arm[si].t = a.j[2]; P.arm[si].pole = [-0.3, 0.2, 0]; P.arm[si].hd = a.d[2]; P.arm[si].hu = [0, 1, 0];
        P.leg[si].t = l.j[2]; P.leg[si].pole = [0.3, 0.2, 0]; P.leg[si].hd = l.d[2]; P.leg[si].hu = [0, 1, 0];
      }
      P.billow = 1.0; P.flutter = 0.5;
      rig.tailShape = { droop: 0.0, curl: 0, side: 0, stiff: 0.6 };
    } else if (pose === 'perch') {
      P.rootP = [-2.5, 2.9, 0]; P.rootQ = Q.euler(0, 0.6, 0);
      P.spine = [Q.euler(0, -0.4, 0), Q.euler(0, -0.45, 0), Q.euler(0, 0.15, 0), Q.euler(num('hy', 0.5), 0.2, 0)];
      for (let si = 0; si < 2; si++) {
        const s = si ? -1 : 1;
        P.arm[si].t = [5.2, 0.25, 1.7 * s]; P.arm[si].pole = [-0.6, 0.5, 0.7 * s]; P.arm[si].hd = [1, 0, 0.15 * s]; P.arm[si].hu = [0, 1, 0]; P.arm[si].curl = 0.3;
        P.leg[si].t = [-1.2, 0.25, 2.5 * s]; P.leg[si].pole = [0.6, 0.6, 0.8 * s]; P.leg[si].hd = [1, 0, 0.35 * s]; P.leg[si].hu = [0, 1, 0]; P.leg[si].curl = 0.3;
      }
      rig.tailShape = { droop: 0.9, curl: 0.0, side: 0.2, stiff: 0.2 };
    } else if (pose === 'situp') {
      P.rootP = [-1.5, 2.6, 0]; P.rootQ = Q.euler(0, 1.15, 0);
      P.spine = [Q.euler(0, -0.2, 0), Q.euler(0, -0.3, 0), Q.euler(0, -0.3, 0), Q.euler(num('hy', 0.3), -0.45, 0)];
      rig.solveSpine();
      const mouth = rig.headPoint([4.0, -1.2, 0]);
      for (let si = 0; si < 2; si++) {
        const s = si ? -1 : 1;
        const hx = rig.headDir([0, 0, 1]);
        P.arm[si].t = V.add(mouth, V.mul(hx, 0.9 * s)); P.arm[si].pole = [-0.2, -0.8, 0.6 * s];
        P.arm[si].hd = V.norm(V.add(rig.headDir([0.3, 0.9, 0]), V.mul(hx, -0.3 * s))); P.arm[si].hu = V.mul(hx, s); P.arm[si].curl = 0.6;
        P.leg[si].t = [0.4, 0.25, 2.3 * s]; P.leg[si].pole = [0.8, 0.5, 0.6 * s]; P.leg[si].hd = [1, 0, 0.4 * s]; P.leg[si].hu = [0, 1, 0]; P.leg[si].curl = 0.3;
      }
      rig.tailShape = { droop: 0.8, curl: 0.0, side: 0.3, stiff: 0.2 };
    }
    P.lidU = [num('blink', 0), num('blink', 0)]; P.lidL = [num('blink', 0), num('blink', 0)];
    P.jaw = num('jaw', 0);
  }

  let t0 = performance.now(), frames = 0;
  function frame(now) {
    const time = (now - t0) / 1000;
    applyPose(time);
    rig.solve(1 / 60);
    const W = canvas.width, H = canvas.height;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.03, 0.045, 0.08, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const yaw = num('yaw', 0.6) + (qs.has('spin') ? time * 0.5 : 0), pitch = num('pitch', 0.15), dist = num('dist', 60);
    const tgt = [num('tx', 5), num('ty', 4), 0];
    const cam = [tgt[0] + Math.sin(yaw) * Math.cos(pitch) * dist, tgt[1] + Math.sin(pitch) * dist, tgt[2] + Math.cos(yaw) * Math.cos(pitch) * dist];
    const fov = (num('fov', 30) * Math.PI) / 180;
    const VP = M.mul(M.perspective(fov, W / H, 2, 5000), M.lookAt(cam, tgt, [0, 1, 0]));
    const lamp = [num('lx', -50), num('ly', 55), num('lz', 110)];
    const moon = V.norm([0.45, 0.5, -0.74]);
    const winDir = V.norm(V.sub(lamp, [0, 5, 0]));
    const winX = V.norm(V.cross([0, 1, 0], winDir)), winY = V.cross(winDir, winX);
    const fr = {
      VP, cam, time, px: (2 * Math.tan(fov / 2)) / H, lod: num('lod', 1), fluff: num('fluff', 0), whisk: 0.3, vel: [0, 0, 0],
      winDir, winX, winY,
      setLights: (p) => {
        G.u3(p, 'uCam', cam); G.u3(p, 'uLampPos', lamp); G.u3(p, 'uLampCol', [3.0 * 1.0, 3.0 * 0.86, 3.0 * 0.68]);
        G.u3(p, 'uMoonDir', moon); G.u3(p, 'uMoonCol', [0.42, 0.55, 0.85]);
        G.u3(p, 'uSkyCol', [0.035, 0.05, 0.085]); G.u3(p, 'uGndCol', [0.012, 0.014, 0.016]);
        G.u1(p, 'uExpo', num('expo', 1.0)); G.u1(p, 'uShadowOn', 0);
      },
    };
    gpu.draw(rig, fr);
    frames++;
    window.__frames = frames;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
