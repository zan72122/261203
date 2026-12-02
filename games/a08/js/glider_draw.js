// a08 — GPU side of the glider: buffers, VAOs, draw calls (skin, patagium, eyes, instanced fur).
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q } = A8;

  function GliderGPU(G, model) {
    const gl = G.gl, S = A8.S;
    this.G = G; this.m = model;
    this.pFur = G.program(S.furVS, S.furFS, 'fur');
    this.pMemFur = G.program(S.memFurVS, S.furFS, 'memfur');
    this.pSkin = G.program(S.skinVS, S.skinFS, 'skin');
    this.pMem = G.program(S.memVS, S.memFS, 'mem');
    this.pEye = G.program(S.eyeVS, S.eyeFS, 'eye');
    this.pSkinD = G.program(S.skinDepthVS, S.depthFS, 'skinDepth');
    this.pMemD = G.program(S.memDepthVS, S.depthFS, 'memDepth');

    // strand template: 5 levels × 2 sides (triangle strip)
    const tpl = [];
    for (let i = 0; i < 5; i++) tpl.push(i / 4, -1, i / 4, 1);
    this.tplBuf = G.buffer(new Float32Array(tpl));
    this.tplN = 10;

    const F = gl.FLOAT, UB = gl.UNSIGNED_BYTE;
    // body fur
    this.furBuf = G.buffer(new Uint8Array(model.fur.buf));
    this.furVAO = G.createVAO();
    G.bindVAO(this.furVAO);
    G.attribs(this.pFur, this.tplBuf, [{ name: 'aSV', size: 2, offset: 0 }], 8, 0);
    G.attribs(this.pFur, this.furBuf, [
      { name: 'aRoot', size: 3, offset: 0 }, { name: 'aNrm', size: 3, offset: 12 }, { name: 'aFlow', size: 3, offset: 24 },
      { name: 'aPar', size: 4, offset: 36 },
      { name: 'aC0', size: 4, type: UB, norm: true, offset: 52 }, { name: 'aC1', size: 4, type: UB, norm: true, offset: 56 },
      { name: 'aBone', size: 4, type: UB, norm: false, offset: 60 },
    ], 64, 1);
    // membrane fur
    this.mfurBuf = G.buffer(model.mem.fur);
    this.mfurVAO = G.createVAO();
    G.bindVAO(this.mfurVAO);
    G.attribs(this.pMemFur, this.tplBuf, [{ name: 'aSV', size: 2, offset: 0 }], 8, 0);
    G.attribs(this.pMemFur, this.mfurBuf, [{ name: 'aMF', size: 4, offset: 0 }, { name: 'aMG', size: 2, offset: 16 }], 24, 1);
    // skin mesh
    this.skinBuf = G.buffer(model.mesh.v);
    G.bindVAO(null);
    this.skinIdx = G.buffer(model.mesh.idx, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
    const skinLayout = [
      { name: 'aPos', size: 3, offset: 0 }, { name: 'aNrm', size: 3, offset: 12 }, { name: 'aCol', size: 3, offset: 24 },
      { name: 'aMat', size: 1, offset: 36 }, { name: 'aBW', size: 3, offset: 40 },
    ];
    const mkSkinVAO = (prog) => {
      const v = G.createVAO();
      G.bindVAO(v);
      G.attribs(prog, this.skinBuf, skinLayout, 52, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.skinIdx);
      return v;
    };
    this.skinVAO = mkSkinVAO(this.pSkin);
    this.skinDVAO = mkSkinVAO(this.pSkinD);
    // membrane sheet
    this.memBuf = G.buffer(model.mem.v);
    G.bindVAO(null);
    this.memIdx = G.buffer(model.mem.idx, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
    const mkMemVAO = (prog) => {
      const v = G.createVAO();
      G.bindVAO(v);
      G.attribs(prog, this.memBuf, [{ name: 'aUVS', size: 3, offset: 0 }], 12, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.memIdx);
      return v;
    };
    this.memVAO = mkMemVAO(this.pMem);
    this.memDVAO = mkMemVAO(this.pMemD);
    // eye sphere
    const ev = [], ei = [], ES = 20, ER = 14;
    for (let i = 0; i <= ER; i++) {
      const th = (i / ER) * Math.PI;
      for (let j = 0; j <= ES; j++) {
        const ph = (j / ES) * Math.PI * 2;
        ev.push(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
      }
    }
    for (let i = 0; i < ER; i++)
      for (let j = 0; j < ES; j++) {
        const a = i * (ES + 1) + j, b = a + ES + 1;
        ei.push(a, a + 1, b, a + 1, b + 1, b);
      }
    this.eyeBuf = G.buffer(new Float32Array(ev));
    G.bindVAO(null);
    this.eyeIdx = G.buffer(new Uint16Array(ei), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
    this.eyeN = ei.length;
    this.eyeVAO = G.createVAO();
    G.bindVAO(this.eyeVAO);
    G.attribs(this.pEye, this.eyeBuf, [{ name: 'aPos', size: 3, offset: 0 }], 12, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.eyeIdx);
    G.bindVAO(null);

    this.touch = new Float32Array(12);
    this.touchDir = new Float32Array(9);
  }

  GliderGPU.prototype.setRig = function (prog, rig) {
    const G = this.G;
    G.u4v(prog, 'uBQ', rig.BQ); G.u4v(prog, 'uBT', rig.BT);
  };
  GliderGPU.prototype.setMem = function (prog, rig) {
    const G = this.G;
    G.u3v(prog, 'uMem', rig.mem); G.u3v(prog, 'uMemUp', rig.memUp); G.u4v(prog, 'uMemPar', rig.memPar);
  };

  // fr: {VP, cam, px, time, setLights(prog), lod (0..1], fluff, vel, whisk}
  GliderGPU.prototype.draw = function (rig, fr) {
    const G = this.G, gl = G.gl, m = this.m;
    let p;
    // --- skin
    p = G.use(this.pSkin);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); this.setRig(p, rig);
    G.bindVAO(this.skinVAO);
    gl.enable(gl.CULL_FACE);
    gl.drawElements(gl.TRIANGLES, m.mesh.count, gl.UNSIGNED_SHORT, 0);
    // --- patagium sheet (two-sided)
    p = G.use(this.pMem);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); this.setMem(p, rig);
    G.bindVAO(this.memVAO);
    gl.disable(gl.CULL_FACE);
    gl.drawElements(gl.TRIANGLES, m.mem.count, gl.UNSIGNED_SHORT, 0);
    // --- eyes
    p = G.use(this.pEye);
    fr.setLights(p); G.um(p, 'uVP', fr.VP);
    G.u3(p, 'uWinDir', fr.winDir); G.u3(p, 'uWinX', fr.winX); G.u3(p, 'uWinY', fr.winY);
    G.u1(p, 'uEyeR', m.EYE_R); G.u1(p, 'uLidShade', 0.75); G.u1(p, 'uFarGlint', fr.farGlint || 0);
    G.bindVAO(this.eyeVAO);
    gl.enable(gl.CULL_FACE);
    for (const s of [1, -1]) {
      G.u3(p, 'uEyeC', rig.headPoint(m.eyeLocal(s)));
      G.u3(p, 'uEyeAxis', rig.headDir(m.eyeAxis(s)));
      G.u3(p, 'uEyeUp', rig.headDir([0, 1, 0]));
      gl.drawElements(gl.TRIANGLES, this.eyeN, gl.UNSIGNED_SHORT, 0);
    }
    // --- fur
    gl.disable(gl.CULL_FACE);
    if (G.msaa) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    const lod = fr.lod || 1, wk = (fr.widthK || 1) / Math.sqrt(lod);
    const furU = (pr) => {
      fr.setLights(pr); G.um(pr, 'uVP', fr.VP);
      G.u1(pr, 'uTime', fr.time); G.u1(pr, 'uFluff', fr.fluff || 0); G.u1(pr, 'uWidthK', wk);
      G.u1(pr, 'uPx', fr.px); G.u1(pr, 'uWhisk', fr.whisk || 0); G.u3(pr, 'uVel', fr.vel || [0, 0, 0]);
      G.u4v(pr, 'uTouch', this.touch); G.u3v(pr, 'uTouchDir', this.touchDir);
    };
    p = G.use(this.pFur);
    furU(p); this.setRig(p, rig);
    G.bindVAO(this.furVAO);
    G.drawArraysInst(gl.TRIANGLE_STRIP, 0, this.tplN, Math.max(1, Math.floor(m.fur.count * lod)));
    p = G.use(this.pMemFur);
    furU(p); this.setMem(p, rig);
    G.bindVAO(this.mfurVAO);
    G.drawArraysInst(gl.TRIANGLE_STRIP, 0, this.tplN, Math.max(1, Math.floor(m.mem.furCount * lod)));
    if (G.msaa) gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    G.bindVAO(null);
  };

  // depth-only pass for the shadow map (skin + membrane; fur silhouettes are close enough)
  GliderGPU.prototype.drawDepth = function (rig, VP) {
    const G = this.G, gl = G.gl, m = this.m;
    let p = G.use(this.pSkinD);
    G.um(p, 'uVP', VP); this.setRig(p, rig);
    G.bindVAO(this.skinDVAO);
    gl.disable(gl.CULL_FACE);
    gl.drawElements(gl.TRIANGLES, m.mesh.count, gl.UNSIGNED_SHORT, 0);
    p = G.use(this.pMemD);
    G.um(p, 'uVP', VP); this.setMem(p, rig);
    G.bindVAO(this.memDVAO);
    gl.drawElements(gl.TRIANGLES, m.mem.count, gl.UNSIGNED_SHORT, 0);
    G.bindVAO(null);
  };

  A8.GliderGPU = GliderGPU;
})();
