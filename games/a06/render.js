// a06 — renderer: owns GL state, camera, light, shadow map, and draws pigs.
(function () {
  'use strict';
  var A = window.A06, M = A.M, U = A.U, G = A.G, S = A.Shaders, PM = A.PigModel;
  var R = (A.Render = {});
  var gl;

  R.sunDir = (function () { var v = [-0.52, 0.6, -0.6], l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();
  R.env = {
    sunCol: [2.9, 2.42, 1.8],
    skyCol: [0.62, 0.66, 0.74],
    gndCol: [0.40, 0.36, 0.31],
    fillDir: (function () { var v = [-0.75, 0.42, -0.28], l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })(),
    fillCol: [0.5, 0.47, 0.42],
    winX: -1.25,
    win: [-1.12, 1.12, 0.62, 0.62] // cz, cy, half z, half y
  };
  R.cam = { eye: [0, 0.25, 0.70], target: [0, 0.04, -0.18], fov: 31 * Math.PI / 180, vp: M.ident(), ivp: M.ident(), view: M.ident(), proj: M.ident() };
  R.time = 0;
  R.hairLod = 1;
  R.enabled = [];

  R.use = function (prog) {
    for (var i = 0; i < R.enabled.length; i++) { gl.disableVertexAttribArray(R.enabled[i]); G.inst.vertexAttribDivisorANGLE(R.enabled[i], 0); }
    R.enabled.length = 0;
    gl.useProgram(prog.p);
    R.cur = prog;
  };
  R.attr = function (name, buf, size, type, norm, stride, offset, divisor) {
    var loc = R.cur.a[name];
    if (loc === undefined || loc < 0) return;
    G.attr(R.cur, name, buf, size, type, norm, stride, offset, divisor);
    R.enabled.push(loc);
  };
  R.setEnv = function (prog) {
    var u = prog.u, e = R.env;
    if (u.uSunDir) gl.uniform3fv(u.uSunDir, R.sunDir);
    if (u.uSunCol) gl.uniform3fv(u.uSunCol, e.sunCol);
    if (u.uSkyCol) gl.uniform3fv(u.uSkyCol, e.skyCol);
    if (u.uGndCol) gl.uniform3fv(u.uGndCol, e.gndCol);
    if (u.uFillDir) gl.uniform3fv(u.uFillDir, e.fillDir);
    if (u.uFillCol) gl.uniform3fv(u.uFillCol, e.fillCol);
    if (u.uWin) gl.uniform4fv(u.uWin, e.win);
    if (u.uWinX) gl.uniform1f(u.uWinX, e.winX);
    if (u.uTime) gl.uniform1f(u.uTime, R.time);
    if (u.uShadowVP) gl.uniformMatrix4fv(u.uShadowVP, false, R.shadowVP);
    if (u.uShadow) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, R.pass === 'shadow' ? R.whiteTex : R.shadow.tex); gl.uniform1i(u.uShadow, 0); }
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, R.pass === 'shadow' ? R.shadowVP : R.cam.vp);
    if (u.uCam) gl.uniform3fv(u.uCam, R.cam.eye);
    if (u.uView) gl.uniform2f(u.uView, R.w, R.h);
    if (u.uPix) gl.uniform1f(u.uPix, R.cam.proj[5] * R.h * 0.5);
  };

  R.init = function (canvas) {
    gl = G.init(canvas);
    if (!gl) return false;
    R.canvas = canvas; R.gl = gl;
    R.prog = {
      fur: G.program(S.furV, S.furF),
      body: G.program(S.bodyV, S.bodyF),
      eye: G.program(S.eyeV, S.eyeF),
      ear: G.program(S.earV, S.earF),
      depthPig: G.program(S.depthPigV, S.depthF),
      depth: G.program(S.depthV, S.depthF)
    };
    R.shadow = G.fbo(1024, 1024);
    R.whiteTex = G.texture(1, 1, new Uint8Array([255, 255, 255, 255]), { nearest: true });
    var c = [0, 0, -0.26], L = R.sunDir;
    var lv = M.lookAt([c[0] + L[0] * 2, c[1] + L[1] * 2, c[2] + L[2] * 2], c, [0, 1, 0]);
    R.shadowVP = M.mul(M.ortho(-0.86, 0.86, -0.62, 0.62, 0.5, 3.5), lv);
    var st = PM.strandTemplate(3);
    R.strand = { v: G.buffer(st.v), idx: G.buffer(st.idx, gl.ELEMENT_ARRAY_BUFFER), count: st.count };
    var ears = PM.buildEars();
    R.ears = { pos: G.buffer(ears.pos), nrm: G.buffer(ears.nrm), ear: G.buffer(ears.ear), idx: G.buffer(ears.idx, gl.ELEMENT_ARRAY_BUFFER), count: ears.idx.length };
    R.earBaseL = PM.earBase(1).p; R.earBaseR = PM.earBase(-1).p;
    R.resize();
    return true;
  };

  R.resize = function () {
    var c = R.canvas, cw = c.clientWidth || window.innerWidth, ch = c.clientHeight || window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var budget = R.pixelBudget || 3.1e6;
    if (cw * ch * dpr * dpr > budget) dpr = Math.sqrt(budget / (cw * ch));
    var w = Math.max(2, Math.round(cw * dpr)), h = Math.max(2, Math.round(ch * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    R.w = w; R.h = h; R.cw = cw; R.ch = ch; R.dpr = dpr;
  };

  R.updateCamera = function () {
    var cam = R.cam, aspect = R.w / R.h;
    // keep the play area framed on narrower screens: widen fov a bit
    var fov = cam.fov * (aspect < 1.4 ? U.lerp(1.12, 1.0, U.clamp((aspect - 1.2) / 0.2, 0, 1)) : 1);
    cam.proj = M.perspective(fov, aspect, 0.08, 12);
    cam.view = M.lookAt(cam.eye, cam.target, [0, 1, 0]);
    cam.vp = M.mul(cam.proj, cam.view, cam.vp);
    cam.ivp = M.invert(cam.vp);
  };
  // screen (css px) -> world ray
  R.ray = function (sx, sy) {
    var nx = (sx / R.cw) * 2 - 1, ny = 1 - (sy / R.ch) * 2;
    var a = M.xform(R.cam.ivp, [nx, ny, -1]), b = M.xform(R.cam.ivp, [nx, ny, 1]);
    var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]);
    return { o: a, d: [d[0] / l, d[1] / l, d[2] / l] };
  };
  R.project = function (p) {
    var q = M.xform(R.cam.vp, p);
    return [(q[0] * 0.5 + 0.5) * R.cw, (1 - (q[1] * 0.5 + 0.5)) * R.ch, q[2]];
  };

  // ---------- pig GPU resources ----------
  R.buildPig = function (spec) {
    var body = PM.buildBody(spec.coat);
    var fur = PM.buildFur(spec);
    var eyes = PM.buildEyes(spec.eyeScale || 1);
    return {
      spec: spec,
      body: { pos: G.buffer(body.pos), nrm: G.buffer(body.nrm), col: G.buffer(body.col), idx: G.buffer(body.idx, gl.ELEMENT_ARRAY_BUFFER), count: body.idx.length },
      fur: { f: G.buffer(fur.f), c: G.buffer(fur.c), n: fur.n },
      eyes: { pos: G.buffer(eyes.pos), loc: G.buffer(eyes.loc), axis: G.buffer(eyes.axis), side: G.buffer(eyes.side), idx: G.buffer(eyes.idx, gl.ELEMENT_ARRAY_BUFFER), count: eyes.idx.length }
    };
  };

  function setPose(prog, pig) {
    var u = prog.u, p = pig.pose;
    gl.uniform4f(u.uP0, p.headYaw, p.headPitch, p.headRoll, p.bend);
    gl.uniform4f(u.uP1, p.rear, p.stretch, p.squash, p.fat);
    gl.uniform4f(u.uP2, p.jaw, p.chewSide, p.nose, p.breath);
    gl.uniform4f(u.uP3, p.twist, p.cheek, p.rumpBend, p.puff);
    gl.uniformMatrix4fv(u.uModel, false, pig.model);
  }
  var petBuf = new Float32Array(16), petDirBuf = new Float32Array(12);

  R.drawPig = function (pig) {
    if (pig.hidden) return;
    var g = pig.gpu, P = R.prog, prog, sp = g.spec;
    if (R.pass === 'shadow') {
      prog = P.depthPig; R.use(prog); R.setEnv(prog); setPose(prog, pig);
      R.attr('aPos', g.body.pos, 3);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.body.idx);
      gl.drawElements(gl.TRIANGLES, g.body.count, gl.UNSIGNED_SHORT, 0);
      R.attr('aPos', R.ears.pos, 3);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.ears.idx);
      gl.drawElements(gl.TRIANGLES, R.ears.count, gl.UNSIGNED_SHORT, 0);
      return;
    }
    var tint = pig.tint || [1, 1, 1];
    // undercoat
    prog = P.body; R.use(prog); R.setEnv(prog); setPose(prog, pig);
    gl.uniform3fv(prog.u.uSkin, sp.skin);
    gl.uniform4f(prog.u.uP2f, pig.pose.jaw, 0, 0, 0);
    gl.uniform3fv(prog.u.uTint, tint);
    R.attr('aPos', g.body.pos, 3); R.attr('aNrm', g.body.nrm, 3); R.attr('aCol', g.body.col, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.body.idx);
    gl.drawElements(gl.TRIANGLES, g.body.count, gl.UNSIGNED_SHORT, 0);
    // eyes
    prog = P.eye; R.use(prog); R.setEnv(prog); setPose(prog, pig);
    gl.uniform3fv(prog.u.uLidCol, sp.lidL); gl.uniform3fv(prog.u.uLidCol2, sp.lidR);
    gl.uniform1f(prog.u.uLid, pig.pose.lid);
    gl.uniform3fv(prog.u.uEyeCol, sp.eyeCol || [0.02, 0.012, 0.008]);
    R.attr('aPos', g.eyes.pos, 3); R.attr('aLoc', g.eyes.loc, 3); R.attr('aAxis', g.eyes.axis, 3); R.attr('aSide', g.eyes.side, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.eyes.idx);
    gl.drawElements(gl.TRIANGLES, g.eyes.count, gl.UNSIGNED_SHORT, 0);
    // ears
    prog = P.ear; R.use(prog); R.setEnv(prog); setPose(prog, pig);
    gl.uniform2f(prog.u.uEarAng, pig.pose.earL, pig.pose.earR);
    gl.uniform3fv(prog.u.uEarBaseL, R.earBaseL); gl.uniform3fv(prog.u.uEarBaseR, R.earBaseR);
    gl.uniform3fv(prog.u.uEarColL, sp.earL); gl.uniform3fv(prog.u.uEarColR, sp.earR);
    gl.disable(gl.CULL_FACE);
    R.attr('aPos', R.ears.pos, 3); R.attr('aNrm', R.ears.nrm, 3); R.attr('aEar', R.ears.ear, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.ears.idx);
    gl.drawElements(gl.TRIANGLES, R.ears.count, gl.UNSIGNED_SHORT, 0);
    // fur
    prog = P.fur; R.use(prog); R.setEnv(prog); setPose(prog, pig);
    var lod = U.clamp(R.hairLod * (pig.lod || 1), 0.2, 1);
    gl.uniform4f(prog.u.uFur, sp.curl, sp.droop, 1 / Math.sqrt(lod), 1);
    gl.uniform3fv(prog.u.uSway, pig.sway || [0, 0, 0]);
    gl.uniform3fv(prog.u.uTint, tint);
    var pets = pig.pets || [];
    for (var i = 0; i < 4; i++) {
      var pt = pets[i];
      petBuf[i * 4] = pt ? pt.p[0] : 0; petBuf[i * 4 + 1] = pt ? pt.p[1] : 0; petBuf[i * 4 + 2] = pt ? pt.p[2] : 0; petBuf[i * 4 + 3] = pt ? pt.w : 0;
      petDirBuf[i * 3] = pt ? pt.d[0] : 0; petDirBuf[i * 3 + 1] = pt ? pt.d[1] : 0; petDirBuf[i * 3 + 2] = pt ? pt.d[2] : 0;
    }
    gl.uniform4fv(prog.u.uPet, petBuf); gl.uniform3fv(prog.u.uPetDir, petDirBuf);
    R.attr('aStrand', R.strand.v, 2);
    var F = gl.FLOAT, st = 52;
    R.attr('aRoot', g.fur.f, 3, F, false, st, 0, 1);
    R.attr('aNrm', g.fur.f, 3, F, false, st, 12, 1);
    R.attr('aDir', g.fur.f, 3, F, false, st, 24, 1);
    R.attr('aPrm', g.fur.f, 4, F, false, st, 36, 1);
    R.attr('aColA', g.fur.c, 4, gl.UNSIGNED_BYTE, true, 8, 0, 1);
    R.attr('aColB', g.fur.c, 4, gl.UNSIGNED_BYTE, true, 8, 4, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.strand.idx);
    G.inst.drawElementsInstancedANGLE(gl.TRIANGLES, R.strand.count, gl.UNSIGNED_SHORT, 0, Math.max(32, Math.floor(g.fur.n * lod)));
    // a few stalks of hay still riding on its head and back
    var hat = R.hat, hn = hat ? Math.round(hat.n * U.clamp(pig.hayHat || 0, 0, 1)) : 0;
    if (hn > 0) {
      gl.uniform4f(prog.u.uFur, 0.34, 0.5, 1, 1);
      R.attr('aRoot', hat.f, 3, F, false, st, 0, 1); R.attr('aNrm', hat.f, 3, F, false, st, 12, 1); R.attr('aDir', hat.f, 3, F, false, st, 24, 1); R.attr('aPrm', hat.f, 4, F, false, st, 36, 1);
      R.attr('aColA', hat.c, 4, gl.UNSIGNED_BYTE, true, 8, 0, 1); R.attr('aColB', hat.c, 4, gl.UNSIGNED_BYTE, true, 8, 4, 1);
      G.inst.drawElementsInstancedANGLE(gl.TRIANGLES, R.strand.count, gl.UNSIGNED_SHORT, 0, hn);
    }
  };

  // ---------- frame ----------
  R.frame = function (world) {
    R.updateCamera();
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    // shadow pass
    R.pass = 'shadow';
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.shadow.fb);
    gl.viewport(0, 0, R.shadow.w, R.shadow.h);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var i;
    for (i = 0; i < world.pigs.length; i++) R.drawPig(world.pigs[i]);
    if (A.Scene) A.Scene.drawShadow(world);
    // main pass
    R.pass = 'main';
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, R.w, R.h);
    gl.clearColor(0.8, 0.78, 0.72, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (A.Scene) A.Scene.drawOpaque(world);
    for (i = 0; i < world.pigs.length; i++) R.drawPig(world.pigs[i]);
    if (A.Scene) A.Scene.drawLate(world);
  };
})();
