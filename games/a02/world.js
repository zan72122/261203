// a02: the room — sunlit wooden floor, blurred wall, dish, treats, toy ball, dust; and the frame renderer.
'use strict';
(function () {
  const A = window.A02, M = A.M, G = A.G, Mesh = A.Mesh, S = A.SH, Hog = A.Hog;
  const W = (A.World = {});
  const PI = Math.PI;
  const SH_SIZE = 2048;
  const SUN = M.norm([-0.60, 0.66, -0.40]);
  W.SUN = SUN;
  W.DISH = { pos: [-0.90, 0, 1.02], r: 0.34 };
  W.BALL_R = 0.135;
  W.FLOWER_S = 1.0;
  let P = {}, B = {}, T = {}, F = {};
  let shadowM, lightVP;

  function noiseTex() {
    const n = 256, d = new Uint8Array(n * n * 4), rnd = M.rng(77);
    for (let ch = 0; ch < 3; ch++) {
      const acc = new Float32Array(n * n);
      let amp = 0.5, tot = 0;
      for (let per = 4; per <= 64; per *= 2) {
        const g = new Float32Array(per * per); for (let i = 0; i < g.length; i++) g[i] = rnd();
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          const fx = x / n * per, fy = y / n * per, ix = Math.floor(fx), iy = Math.floor(fy);
          let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
          const a = g[iy * per + ix], b = g[iy * per + (ix + 1) % per], c = g[((iy + 1) % per) * per + ix], e = g[((iy + 1) % per) * per + (ix + 1) % per];
          acc[y * n + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + e) * tx * ty);
        }
        tot += amp; amp *= 0.5;
      }
      for (let i = 0; i < n * n; i++) d[i * 4 + ch] = Math.max(0, Math.min(255, (acc[i] / tot - 0.5) * 1.9 * 255 + 127.5));
    }
    for (let i = 0; i < n * n; i++) d[i * 4 + 3] = 255;
    return G.texture(n, n, d, { repeat: true, mip: true });
  }

  W.init = function () {
    const gl = G.gl;
    P.floor = G.program(S.FLOOR_VS, S.FLOOR_FS, '');
    P.wall = G.program(S.FLOOR_VS, S.WALL_FS, '');
    P.pt = G.program(S.PT_VS, S.PT_FS, '');
    P.spr = G.program(S.SPR_VS, S.SPR_FS, '');
    T.noise = noiseTex();
    // bake wood
    {
      const size = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE));
      T.wood = G.texture(size, size, null, { repeat: true });
      const f = G.fbo(T.wood, size, size, false), pb = G.program(S.BAKE_VS, S.WOOD_FS, '');
      B.quad = G.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]));
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, size, size);
      gl.disable(gl.DEPTH_TEST);
      G.use(pb); G.attribs([{ buf: B.quad, name: 'aP', size: 2 }]); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, T.wood); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (G.aniso) gl.texParameterf(gl.TEXTURE_2D, G.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    T.shadow = G.texture(SH_SIZE, SH_SIZE, null, { nearest: true });
    F.shadow = G.fbo(T.shadow, SH_SIZE, SH_SIZE, true);
    B.floor = G.buffer(new Float32Array([-18, 0, 7, 18, 0, 7, -18, 0, -9, 18, 0, 7, 18, 0, -9, -18, 0, -9]));
    B.wall = G.buffer(new Float32Array([-18, 0, -9, 18, 0, -9, -18, 7, -9, 18, 0, -9, 18, 7, -9, -18, 7, -9]));
    // light matrices (fixed: stable, never shimmers)
    const c = [0, 0, 0.1], eye = M.add(c, M.mul(SUN, 8));
    const lv = M.lookAt(eye, c, [0, 1, 0]), lp = M.ortho(-2.9, 2.9, -2.3, 2.3, 4.5, 11.5);
    lightVP = M.mmul(lp, lv);
    shadowM = M.mmulN(M.trans(0.5, 0.5, 0.5), M.scale(0.5, 0.5, 0.5), lightVP);

    // ---- props ----
    {
      const prof = [[0.001, 0], [0.20, 0], [0.245, 0.012], [0.305, 0.066], [0.332, 0.104], [0.343, 0.116], [0.336, 0.121], [0.322, 0.112], [0.295, 0.082], [0.24, 0.044], [0.17, 0.030], [0.001, 0.027]];
      const m = Mesh.lathe(prof, 40, (p, k) => (k >= 3 && k <= 4) ? [0.62, 0.80, 0.86, 0] : [0.95, 0.94, 0.90, k > 8 ? 0.15 : 0]);
      B.dish = Mesh.build(m.verts, m.idx);
    }
    {
      // apple wedge: sphere sector; skin red, cut faces cream
      const a = 0.42, parts = [];
      parts.push(Mesh.grid(8, 12, (u, v) => {
        const az = -a + u * 2 * a, th = 0.10 * PI + v * 0.80 * PI, s = Math.sin(th);
        const r = 1 - 0.10 * Math.pow(Math.abs(Math.cos(th)), 3);
        const p = [s * Math.cos(az) * r, Math.cos(th) * r * 0.92, s * Math.sin(az) * r];
        const blush = 0.5 + 0.5 * Math.sin(th * 3 + az * 5);
        return { p, n: M.norm(p), c: [0.80 + 0.08 * blush, 0.10 + 0.10 * blush, 0.09, 0] };
      }));
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        parts.push(Mesh.grid(5, 12, (u, v) => {
          const az = sgn * a, th = 0.10 * PI + v * 0.80 * PI, s = Math.sin(th), r = (1 - 0.10 * Math.pow(Math.abs(Math.cos(th)), 3));
          const core = 0.13 * s;
          const rr = core + (r - core) * u;
          const p = [s * Math.cos(az) * rr, Math.cos(th) * r * 0.92 * (0.94 + 0.06 * u), s * Math.sin(az) * rr];
          const n = [-Math.sin(az) * sgn, 0, Math.cos(az) * sgn];
          const edge = M.smooth(0.9, 1.0, u);
          return { p, n, c: M.mix3([0.985, 0.95, 0.76], [0.80, 0.14, 0.10], edge * 0.9).concat([0.12 * (1 - u)]) };
        }));
      }
      parts.push(Mesh.grid(4, 12, (u, v) => {
        const th = 0.10 * PI + v * 0.80 * PI, s = Math.sin(th), core = 0.13 * s, az = -a + u * 2 * a;
        const r = (1 - 0.10 * Math.pow(Math.abs(Math.cos(th)), 3));
        return { p: [s * Math.cos(az) * core, Math.cos(th) * r * 0.92 * 0.94, s * Math.sin(az) * core], n: [-1, 0, 0], c: [0.93, 0.86, 0.62, 0.2] };
      }));
      const m = Mesh.merge(parts); B.apple = Mesh.build(m.verts, m.idx);
    }
    {
      const m = Mesh.sphere(18, 12, (p) => {
        const crown = M.smooth(0.90, 0.97, p[1]);
        return M.mix3([0.17, 0.20, 0.42], [0.06, 0.06, 0.14], crown).concat([crown * 0.4]);
      });
      B.berry = Mesh.build(m.verts, m.idx);
    }
    // ---- the flower: bloom at the origin facing +y, stem hanging down -y (three colours = three new smells) ----
    {
      const KINDS = [
        { pet: [0.99, 0.62, 0.78], deep: [0.92, 0.28, 0.54], ctr: [0.99, 0.80, 0.22] },
        { pet: [1.00, 0.87, 0.30], deep: [0.98, 0.58, 0.10], ctr: [0.72, 0.38, 0.12] },
        { pet: [0.76, 0.63, 0.99], deep: [0.48, 0.32, 0.86], ctr: [0.99, 0.84, 0.30] }];
      B.flower = KINDS.map((K, ki) => {
        const rnd = M.rng(900 + ki), parts = [], NP = 11, R0 = 0.026, L = 0.108;
        for (let k = 0; k < NP; k++) {
          const az = (k + (rnd() - 0.5) * 0.25) / NP * PI * 2, el = 0.26 + rnd() * 0.16, len = L * (0.92 + rnd() * 0.16), wd = 0.027 + rnd() * 0.004;
          const ca = Math.cos(az), sa = Math.sin(az);
          parts.push(Mesh.grid(4, 7, (u, v) => {
            const sx = (u - 0.5) * 2;
            const w = wd * Math.pow(Math.sin(PI * (0.08 + 0.92 * Math.pow(v, 0.72))), 0.7);      // slim at the base, round at the tip
            const r = R0 * 0.6 + len * v * Math.cos(el);
            const y = len * v * Math.sin(el) - 0.050 * v * v + 0.010 * sx * sx * (1 - 0.5 * v);  // lifts, then droops; a little cupped
            const lz = sx * w, col = M.mix3(K.deep, K.pet, M.smooth(0.0, 0.55, v)), vein = 1 - 0.07 * Math.abs(Math.sin(sx * 5.5));
            return { p: [r * ca - lz * sa, y + 0.004, r * sa + lz * ca], c: [col[0] * vein, col[1] * vein, col[2] * vein, 0.30 * (1 - M.smooth(0.0, 0.5, v))] };
          }));
        }
        parts.push(Mesh.grid(14, 6, (u, v) => {          // centre: a low dome of tiny florets
          const th = v * PI * 0.5, ph = u * PI * 2, s = Math.sin(th), r = R0 * 1.25, bump = 1 + 0.06 * Math.sin(ph * 9) * Math.sin(th * 7);
          const d = [s * Math.cos(ph), Math.cos(th), s * Math.sin(ph)];
          return { p: [d[0] * r * bump, 0.004 + d[1] * 0.020 * bump, d[2] * r * bump], n: d, c: M.mix3(K.ctr, [K.ctr[0] * 0.62, K.ctr[1] * 0.50, K.ctr[2] * 0.35], M.smooth(0.3, 1.0, s) * 0.8).concat([0.15 * s]) };
        }, { wrapU: true }));
        const stemP = (t) => [0.030 * Math.sin(t * 2.2), -0.205 * t, 0];
        parts.push(Mesh.grid(6, 8, (u, v) => {
          const c0 = stemP(v), a = u * PI * 2, r = 0.0075 * (1 - 0.25 * v);
          return { p: [c0[0] + Math.cos(a) * r, c0[1], c0[2] + Math.sin(a) * r], n: [Math.cos(a), 0, Math.sin(a)], c: [0.36, 0.56, 0.22, 0.1] };
        }, { wrapU: true }));
        parts.push(Mesh.grid(10, 3, (u, v) => {          // calyx
          const a = u * PI * 2, r = M.lerp(0.008, R0 * 1.05, v);
          return { p: [Math.cos(a) * r, -0.024 * (1 - v) + 0.002, Math.sin(a) * r], c: [0.33, 0.52, 0.20, 0.2] };
        }, { wrapU: true }));
        const lb = stemP(0.55);
        parts.push(Mesh.grid(4, 7, (u, v) => {           // one leaf
          const sx = (u - 0.5) * 2, w = 0.025 * Math.sin(PI * Math.pow(v, 0.8)), len = 0.10 * v;
          return { p: [lb[0] + len * 0.86, lb[1] - len * 0.42 - 0.02 * v * v, lb[2] + sx * w], c: [0.40 - 0.06 * Math.abs(sx), 0.63 - 0.10 * Math.abs(sx), 0.24, 0.1] };
        }));
        const m = Mesh.merge(parts); return Mesh.build(m.verts, m.idx);
      });
    }
    // ---- dry leaves (three sorts): blade along x, centred, lying in the xz plane; the stalk is the -x end ----
    {
      const KINDS = [
        { a: [0.80, 0.43, 0.13], b: [0.55, 0.23, 0.08], w: 0.30, lobes: 0 },    // russet
        { a: [0.88, 0.64, 0.20], b: [0.68, 0.40, 0.10], w: 0.27, lobes: 4 },    // ochre, wavy-edged
        { a: [0.63, 0.37, 0.17], b: [0.42, 0.22, 0.10], w: 0.33, lobes: 0 }];   // brown
      B.leaf = KINDS.map((K, ki) => {
        const parts = [];
        parts.push(Mesh.grid(8, 12, (u, v) => {
          const sx = (u - 0.5) * 2;
          let w = K.w * Math.pow(Math.sin(PI * Math.pow(0.03 + 0.97 * v, 0.80)), 0.75);
          if (K.lobes) w *= 0.80 + 0.20 * Math.cos(v * PI * 2 * K.lobes);
          const y = 0.17 * sx * sx * (w / K.w) + 0.06 * Math.sin(v * 4.2 + ki) * (0.4 + v) - 0.07 * v * v;   // cupped, wavy, the tip curling
          const vein = 1 - 0.24 * Math.exp(-sx * sx * 70) - 0.10 * Math.pow(Math.abs(Math.sin((v * 6 - Math.abs(sx) * 1.6) * PI)), 10);
          const col = M.mix3(K.a, K.b, M.clamp(Math.abs(sx) * 0.75 + 0.25 * Math.sin(v * 9 + ki * 2), 0, 1));
          return { p: [-0.42 + 0.92 * v, y + 0.012, sx * w], c: [col[0] * vein, col[1] * vein, col[2] * vein, 0.05] };
        }));
        parts.push(Mesh.grid(5, 3, (u, v) => {
          const a = u * PI * 2, r = 0.011;
          return { p: [-0.56 + v * 0.16, 0.014 + Math.cos(a) * r, Math.sin(a) * r], n: [0, Math.cos(a), Math.sin(a)], c: [K.b[0] * 0.8, K.b[1] * 0.8, K.b[2] * 0.8, 0.05] };
        }, { wrapU: true }));
        const m = Mesh.merge(parts); return Mesh.build(m.verts, m.idx);
      });
    }
    // dust motes
    W.motes = [];
    for (let i = 0; i < 70; i++) W.motes.push({ p: [M.rand(-2.6, 2.6), M.rand(0.05, 1.5), M.rand(-2.2, 1.6)], v: [M.rand(-0.02, 0.02), M.rand(-0.012, 0.012), M.rand(-0.02, 0.02)], s: M.rand(0.006, 0.016), ph: M.rand(0, 6.28) });
    B.pts = gl.createBuffer();
    W.T = T;
  };

  // prop drawing (program P.rigid already bound by caller)
  const mat4TRS = (p, q, s) => M.mmulN(M.trans(p[0], p[1], p[2]), M.qMat(q), M.scale(s[0], s[1], s[2]));
  W.drawTreat = function (t) {
    const s = t.scale === undefined ? 1 : t.scale;
    if (t.type === 0) Hog.drawMesh(B.apple, mat4TRS(t.pos, t.q, [0.125 * s, 0.125 * s, 0.125 * s]), [1, 1, 1, 1], [0.35, 0.15, 0.25, 0]);
    else if (t.type === 1) Hog.drawMesh(B.berry, mat4TRS(t.pos, t.q, [0.052 * s, 0.047 * s, 0.052 * s]), [1, 1, 1, 1], [0.22, 0.9, 0.0, 0]);
    else Hog.drawMesh(Hog.B_sphere(), mat4TRS(t.pos, t.q, [0.036 * s, 0.024 * s, 0.036 * s]), [0.42, 0.25, 0.13, 1], [0.05, 0.4, 0, 0]);
  };

  function drawProps(st) {
    // dish
    const d = W.DISH;
    Hog.drawMesh(B.dish, M.trans(d.pos[0], 0, d.pos[2]), [1, 1, 1, 1], [0.92, 0.0, 0.0, 4]);
    for (const t of st.dishItems) W.drawTreat(t);
    for (const t of st.treats) W.drawTreat(t);
    if (st.ball && st.ball.on) Hog.drawMesh(Hog.B_sphere(), mat4TRS(st.ball.pos, st.ball.q, [W.BALL_R, W.BALL_R, W.BALL_R]), [1, 1, 1, 1], [0.55, 0.1, 0.1, 3]);
    if (st.flower) {
      const f = st.flower, k = (f.scale || 1) * W.FLOWER_S;
      Hog.drawMesh(B.flower[f.kind % B.flower.length], mat4TRS(f.pos, f.q, [k, k, k]), [1, 1, 1, 1], [0.10, 0.55, 0.50, 0], { uTwo: 1 });
      G.set('uTwo', 0);
    }
    if (st.leaves && st.leaves.length) {
      for (const l of st.leaves) Hog.drawMesh(B.leaf[l.kind % B.leaf.length], mat4TRS(l.pos, l.q, [l.s, l.s, l.s]), l.tint, [0.07, 0.55, 0.40, 0], { uTwo: 1 });
      G.set('uTwo', 0);
    }
  }

  W.render = function (st) {
    const gl = G.gl, cw = gl.drawingBufferWidth, ch = gl.drawingBufferHeight;
    const cam = st.cam;
    const view = M.lookAt(cam.eye, cam.at, [0, 1, 0]), proj = M.persp(cam.fov, cw / ch, 0.25, 60);
    const VP = M.mmul(proj, view);
    W.VP = VP; W.invVP = M.invert(VP);
    let pass = 'shadow';
    const setCommon = () => {
      G.sets({ uVP: pass === 'shadow' ? lightVP : VP, uCam: cam.eye, uSun: SUN, uOrtho: pass === 'shadow' ? 1 : 0 });
      if (pass === 'main') G.sets({ uShM: shadowM, uShT: 0, uNoise: 1, uTime: st.time, uShTexel: 1 / SH_SIZE, uWin: [0.35, -0.25, 2.7, 1.75], uWinRot: 0.42 });
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true);

    // ---- shadow pass ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.shadow); gl.viewport(0, 0, SH_SIZE, SH_SIZE);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    Hog.draw('shadow', st.pose, setCommon);
    G.use(Hog.P.rigid.shadow); setCommon(); G.sets({ uJaw: 0, uSniff: 0, uJawHinge: [0, 0, 0] });
    drawProps(st);

    // ---- main pass ----
    pass = 'main';
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch);
    gl.clearColor(0.5, 0.45, 0.4, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    G.bindTex(0, T.shadow); G.bindTex(1, T.noise); G.bindTex(2, T.wood);

    G.use(P.wall); setCommon();
    G.attribs([{ buf: B.wall, name: 'aPos', size: 3 }]); gl.drawArrays(gl.TRIANGLES, 0, 6);

    const pose = st.pose, hc = [pose.pos[0], pose.bodyY, pose.pos[1]];
    const c = pose.curl, D = Hog.DIM;
    const fwd = M.qRot(pose.ballQ, [Math.cos(pose.yaw), 0, -Math.sin(pose.yaw)]);
    const fl = Math.hypot(fwd[0], fwd[2]) || 1;
    const occ = new Float32Array(16);
    const occl = st.occluders || [];
    for (let i = 0; i < 4; i++) { const o = occl[i]; if (o) occ.set(o, i * 4); else occ.set([0, 50, 0, 0.001], i * 4); }
    G.use(P.floor); setCommon();
    G.sets({
      uWood: 2, uFocus: st.focus, uPx: 8.0 * ch / 800,
      uHogC: [hc[0], hc[1], hc[2], c],
      uHogR: [M.lerp(D[0] * 1.12, D[3], c), M.lerp(D[1], D[3], c), M.lerp(D[2], D[3], c), 0],
      uHogF: c > 0.6 ? [1, 0] : [fwd[0] / fl, fwd[2] / fl], uOcc: occ, uHogCol: [0.42, 0.34, 0.27],
    });
    G.attribs([{ buf: B.floor, name: 'aPos', size: 3 }]); gl.drawArrays(gl.TRIANGLES, 0, 6);

    G.use(Hog.P.rigid.main); setCommon(); G.sets({ uJaw: 0, uSniff: 0, uJawHinge: [0, 0, 0], uLid: [0, 0, 0, 0], uTwo: 0 });
    drawProps(st);

    Hog.draw('main', st.pose, setCommon);

    // ---- points: crumbs (opaque) then dust (additive) ----
    const pts = [], cols = [];
    for (const k of (st.crumbs || [])) { pts.push(k.p[0], k.p[1], k.p[2], k.s); cols.push(k.c[0], k.c[1], k.c[2], 1); }
    G.use(P.pt); setCommon(); G.set('uPxScale', ch / (2 * Math.tan(cam.fov / 2)));
    if (pts.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER, B.pts); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts.concat(cols)), gl.DYNAMIC_DRAW);
      G.attribs([{ buf: B.pts, name: 'aP', size: 4, offset: 0 }, { buf: B.pts, name: 'aC', size: 4, offset: pts.length * 4 }]);
      G.set('uSoft', 0); gl.drawArrays(gl.POINTS, 0, pts.length / 4);
    }
    const dp = [], dc = [];
    for (const m of W.motes) { const tw = 0.55 + 0.45 * Math.sin(st.time * 1.7 + m.ph); dp.push(m.p[0], m.p[1], m.p[2], m.s * 2.2); dc.push(1.0, 0.93, 0.78, 0.5 * tw); }
    gl.bindBuffer(gl.ARRAY_BUFFER, B.pts); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dp.concat(dc)), gl.DYNAMIC_DRAW);
    G.attribs([{ buf: B.pts, name: 'aP', size: 4, offset: 0 }, { buf: B.pts, name: 'aC', size: 4, offset: dp.length * 4 }]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    G.set('uSoft', 1); gl.drawArrays(gl.POINTS, 0, dp.length / 4);
    // scent wisps: soft specks in the flower's own colour
    if (st.wisps && st.wisps.length) {
      const wp = [], wc = [];
      for (const w of st.wisps) { const a = Math.sin(PI * Math.min(1, w.life / w.max)); wp.push(w.p[0], w.p[1], w.p[2], w.s * (0.6 + 0.6 * w.life / w.max)); wc.push(w.c[0], w.c[1], w.c[2], 0.78 * a); }
      gl.bindBuffer(gl.ARRAY_BUFFER, B.pts); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(wp.concat(wc)), gl.DYNAMIC_DRAW);
      G.attribs([{ buf: B.pts, name: 'aP', size: 4, offset: 0 }, { buf: B.pts, name: 'aC', size: 4, offset: wp.length * 4 }]);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      G.set('uSoft', 2); gl.drawArrays(gl.POINTS, 0, wp.length / 4);
    }
    gl.depthMask(true);

    // ---- hint sprite ----
    if (st.hint && st.hint.alpha > 0.01 && T.hint) {
      gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      G.use(P.spr); G.bindTex(3, T.hint);
      G.sets({ uTex: 3, uAlpha: st.hint.alpha, uRect: [st.hint.x, st.hint.y, st.hint.w, st.hint.w * cw / ch] });
      G.attribs([{ buf: B.quad, name: 'aP', size: 2 }]); gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.disable(gl.BLEND);
  };

  W.updateMotes = function (dt, t) {
    for (const m of W.motes) {
      m.p[0] += (m.v[0] + Math.sin(t * 0.3 + m.ph) * 0.006) * dt; m.p[1] += (m.v[1] + Math.cos(t * 0.23 + m.ph * 2) * 0.006) * dt; m.p[2] += m.v[2] * dt;
      if (m.p[0] > 2.7) m.p[0] = -2.7; if (m.p[0] < -2.7) m.p[0] = 2.7;
      if (m.p[1] > 1.6) m.p[1] = 0.05; if (m.p[1] < 0.04) m.p[1] = 1.6;
      if (m.p[2] > 1.7) m.p[2] = -2.2; if (m.p[2] < -2.3) m.p[2] = 1.7;
    }
  };
  // screen (ndc) -> world ray
  W.ray = function (nx, ny, cam) {
    const inv = W.invVP, a = [nx, ny, -1, 1], b = [nx, ny, 1, 1];
    const tf = (v) => { const o = [0, 0, 0, 0]; for (let r = 0; r < 4; r++) o[r] = inv[r] * v[0] + inv[4 + r] * v[1] + inv[8 + r] * v[2] + inv[12 + r] * v[3]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; };
    const p0 = tf(a), p1 = tf(b);
    return { o: p0, d: M.norm(M.sub(p1, p0)) };
  };
  W.project = function (p) {
    const m = W.VP, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [x / w, y / w];
  };
  W.setHintTexture = function (canvas) { T.hint = G.texture(0, 0, canvas, {}); };
})();
