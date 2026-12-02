// a05 — the garden: lawn height field, every grass blade, far hedge, soil.
(function () {
  'use strict';
  var A = window.A05, M = A.M, G = A.G, S = A.Shaders;

  function Scene(grassDensity) {
    var gl = G.gl;
    this.pGround = G.program(S.groundVS, S.groundFS, 'ground');
    this.pGrass = G.program(S.grassVS, S.grassFS, 'grass');
    this.pBg = G.program(S.bgVS, S.bgFS, 'bg');
    this.noise = G.noiseTexture(256, 11);

    // dig state (x, z, radius, depth/height)
    this.holeA = new Float32Array([32, -38, 9.5, 0]);
    this.holeB = new Float32Array([26, 50, 9.0, 0]);
    this.mound = new Float32Array([-14, -41, 36, 0]);
    this.patch = new Float32Array([33, -38, 15, 1]);
    this.press = new Float32Array(8 * 4);
    this.farCol = [0.20, 0.36, 0.085];

    // ---- ground grid: fine where the rabbit plays, coarse far away ----
    function axis(lo, hi, fineLo, fineHi, step) {
      var a = [], x = fineLo, s;
      for (; x <= fineHi + 1e-6; x += step) a.push(x);
      s = step; x = fineHi;
      while (x < hi) { s *= 1.28; x = Math.min(hi, x + s); a.push(x); }
      s = step; x = fineLo;
      while (x > lo) { s *= 1.28; x = Math.max(lo, x - s); a.unshift(x); }
      return a;
    }
    var xs = axis(-900, 900, -135, 150, 1.6), zs = axis(-560, 130, -120, 78, 1.6);
    var nx = xs.length, nz = zs.length;
    var v = new Float32Array(nx * nz * 2), k = 0, i, j;
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) { v[k++] = xs[i]; v[k++] = zs[j]; }
    var useInt = nx * nz > 65535 && G.uint;
    var idx = useInt ? new Uint32Array((nx - 1) * (nz - 1) * 6) : new Uint16Array((nx - 1) * (nz - 1) * 6);
    k = 0;
    for (j = 0; j < nz - 1; j++) for (i = 0; i < nx - 1; i++) {
      var a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
    this.gBuf = G.buffer(v);
    this.gIdx = G.buffer(idx, gl.ELEMENT_ARRAY_BUFFER);
    this.gCount = idx.length;
    this.gType = useInt ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;

    // ---- grass blades (instanced) ----
    var rnd = M.rng(4242);
    var blades = [];
    var nCore = Math.round(78000 * grassDensity), nOuter = Math.round(52000 * grassDensity);
    function blade(x, z, scale) {
      var hgt = (3.2 + rnd() * 3.4) * (0.8 + 0.4 * rnd()) * scale;
      // mown-lawn patchiness
      hgt *= 0.8 + 0.4 * (Math.sin(x * 0.07 + 1.3) * Math.sin(z * 0.09 + 0.4) * 0.5 + 0.5);
      blades.push(x, z, hgt, rnd(), rnd() * Math.PI * 2, 0.15 + rnd() * 0.5, (0.32 + rnd() * 0.22) * scale, rnd());
    }
    for (i = 0; i < nCore; i++) blade(-128 + rnd() * 270, -112 + rnd() * 196, 1);
    var made = 0, guard = 0;
    while (made < nOuter && guard++ < nOuter * 40) {
      var x = -520 + rnd() * 1040, z = -540 + rnd() * 640;
      if (x > -128 && x < 142 && z > -112 && z < 84) continue;
      var dd = Math.sqrt(x * x * 0.5 + (z + 10) * (z + 10));
      var pr = 1 / (1 + Math.pow(dd / 190, 2.2));
      if (rnd() > pr) continue;
      blade(x, z, 1 + dd * 0.0045);
      made++;
    }
    this.nBlades = blades.length / 8;
    // shuffled, so that drawing only the first part (on a slow device) thins the whole lawn evenly
    var nB = this.nBlades, order = new Uint32Array(nB), packed = new Float32Array(nB * 8), q;
    for (i = 0; i < nB; i++) order[i] = i;
    for (i = nB - 1; i > 0; i--) { j = Math.floor(rnd() * (i + 1)); q = order[i]; order[i] = order[j]; order[j] = q; }
    for (i = 0; i < nB; i++) for (q = 0; q < 8; q++) packed[i * 8 + q] = blades[order[i] * 8 + q];
    this.bladeBuf = G.buffer(packed);
    this.bladeCorn = G.buffer(new Float32Array([0, -1, 0, 1, 0.5, -1, 0.5, 1, 1, 0]));
    this.bladeIdx = G.buffer(new Uint16Array([0, 1, 2, 1, 3, 2, 2, 3, 4]), gl.ELEMENT_ARRAY_BUFFER);
    this.grassFrac = 1;

    this.bgBuf = G.buffer(new Float32Array([-1, -1, 3, -1, -1, 3]));
  }

  // ---- CPU mirror of the GLSL terrain ----
  function holeH(x, z, h) {
    var r = Math.sqrt((x - h[0]) * (x - h[0]) + (z - h[1]) * (z - h[1]));
    var rim = Math.min(h[3], 10) * 0.16 * Math.exp(-Math.pow((r - h[2] * 1.3) / (h[2] * 0.38), 2));
    return -h[3] * (1 - M.smooth(h[2] * 0.5, h[2] * 1.08, r)) + rim;
  }
  function moundH(x, z, m) {
    var dx = (x - m[0]) / Math.max(m[2], 0.01), dz = (z - m[1]) / Math.max(m[2], 0.01);
    var r2 = dx * dx + dz * dz;
    var lump = 0.05 * Math.sin(x * 0.42) * Math.sin(z * 0.5 + 1.3) + 0.025 * Math.sin(x * 0.9 + z * 0.7);
    var c = Math.max(0, (1.0198 - Math.sqrt(r2 + 0.04)) / 0.8198);
    c *= 1 - 0.35 * (1 - c) * (1 - c) * M.smooth(0.55, 1.0, Math.sqrt(r2));
    return m[3] * c * (1 + lump * (1 - c * c));
  }
  function lawnH(x, z) {
    return 0.5 * Math.sin(x * 0.045 + 1.0) * Math.sin(z * 0.05 + 2.0) + 0.25 * Math.sin(x * 0.13 + z * 0.11);
  }
  Scene.prototype.height = function (x, z) {
    return lawnH(x, z) + holeH(x, z, this.holeA) + holeH(x, z, this.holeB) + moundH(x, z, this.mound);
  };
  Scene.prototype.lawnHeight = lawnH;
  // surface the rabbit hops on: never falls into a burrow by accident
  Scene.prototype.walkHeight = function (x, z) {
    return lawnH(x, z) + Math.max(0, holeH(x, z, this.holeA)) + Math.max(0, holeH(x, z, this.holeB)) + moundH(x, z, this.mound);
  };

  Scene.prototype.setTerrainUniforms = function (p) {
    var gl = G.gl;
    gl.uniform4fv(p.u.uHoleA, this.holeA);
    gl.uniform4fv(p.u.uHoleB, this.holeB);
    gl.uniform4fv(p.u.uMound, this.mound);
    gl.uniform4fv(p.u.uPatch, this.patch);
  };

  function light(p, env) {
    var gl = G.gl;
    if (p.u.uSunDir) gl.uniform3fv(p.u.uSunDir, env.sunDir);
    if (p.u.uSunCol) gl.uniform3fv(p.u.uSunCol, env.sunCol);
    if (p.u.uSkyCol) gl.uniform3fv(p.u.uSkyCol, env.skyCol);
    if (p.u.uGndCol) gl.uniform3fv(p.u.uGndCol, env.gndCol);
    if (p.u.uCamPos) gl.uniform3fv(p.u.uCamPos, env.camPos);
    if (p.u.uOcc) gl.uniform4fv(p.u.uOcc, env.occ);
  }
  Scene.light = light;

  Scene.prototype.drawBackground = function (env) {
    var gl = G.gl, p = this.pBg;
    gl.useProgram(p.p);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.uniform3fv(p.u.uCamR, env.camR); gl.uniform3fv(p.u.uCamU, env.camU); gl.uniform3fv(p.u.uCamF, env.camF);
    gl.uniform3fv(p.u.uFarCol, this.farCol);
    gl.uniform3fv(p.u.uSunDir, env.sunDir);
    gl.uniform1f(p.u.uTime, env.time);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(p.u.uNoise, 0);
    G.bindAttribs(p, this.bgBuf, [['aPos', 2]]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    G.unbindAttribs(p);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  };

  Scene.prototype.drawGround = function (env) {
    var gl = G.gl, p = this.pGround;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, env.vp);
    light(p, env);
    this.setTerrainUniforms(p);
    gl.uniform3fv(p.u.uFarCol, this.farCol);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.noise);
    gl.uniform1i(p.u.uNoise, 0);
    G.bindAttribs(p, this.gBuf, [['aXZ', 2]]);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.gIdx);
    gl.drawElements(gl.TRIANGLES, this.gCount, this.gType, 0);
    G.unbindAttribs(p);
  };

  Scene.prototype.drawGrass = function (env) {
    var gl = G.gl, p = this.pGrass;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, env.vp);
    light(p, env);
    this.setTerrainUniforms(p);
    gl.uniform3fv(p.u.uFarCol, this.farCol);
    gl.uniform1f(p.u.uTime, env.time);
    gl.uniform3f(p.u.uPx, env.projScale, env.minPx * 1.2, Math.min(1.7, 1 / Math.sqrt(Math.max(this.grassFrac, 0.2))));
    gl.uniform4fv(p.u.uWind, env.wind);
    gl.uniform4fv(p.u.uPress, this.press);
    G.bindAttribs(p, this.bladeCorn, [['aCorner', 2]]);
    G.bindAttribs(p, this.bladeBuf, [['aRoot', 4], ['aPar', 4]], 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bladeIdx);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    G.inst.drawElementsInstancedANGLE(gl.TRIANGLES, 9, gl.UNSIGNED_SHORT, 0, Math.floor(this.nBlades * this.grassFrac));
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    G.unbindAttribs(p);
  };

  A.Scene = Scene;
})();
