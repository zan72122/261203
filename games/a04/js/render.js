'use strict';
// a04 renderer: 影パス → 壁・地形・小物・ペンギン → 粒子 → 水面線とガラス
(function () {
  const A = window.A04;
  const { M, GL } = A;
  const PS = A.PS;
  const T = A.Terrain;

  const R = (A.Render = {});
  const SH_SIZE = 2048;
  const CAM_Z = 1.2;
  const HORIZON = 0.42;        // 水面線の画面内の高さ（下から）
  const MAX_PART = 2600;
  R.CAM_Z = CAM_Z;

  let gl, canvas;
  let progPenguin, progTerrain, progWall, progProp, progShadow, progPart, progOverlay;
  let texBody, texHgt, texParts, texMural, texFish, texNoise, texTrail;
  let shadowFbo;
  let terrain, wall, fishMesh, bucketMesh, handleMesh, quadBuf, partBuf, partData;
  let pebVB, pebIB;
  const gravArr = new Float32Array(4), nestArr = new Float32Array(8);
  let penguinIdx;
  const proj = M.create(), view = M.create(), vp = M.create(), ivp = M.create();
  const lightV = M.create(), lightP = M.create(), lightVP = M.create(), tmpM = M.create(), ident = M.create();
  const Ldir = [-0.52, 0.80, 0.30];
  { const l = Math.hypot(Ldir[0], Ldir[1], Ldir[2]); Ldir[0] /= l; Ldir[1] /= l; Ldir[2] /= l; }
  R.Ldir = Ldir;
  const cam = { x: 0, y: 0, z: CAM_Z, tanH: 0.512, tanUp: 0.4, tanDown: 0.3, override: null };
  R.cam = cam;
  let maxPt = 256;

  function mesh(m, stride) {
    return {
      vb: GL.buffer(gl.ARRAY_BUFFER, m.v), ib: GL.buffer(gl.ELEMENT_ARRAY_BUFFER, m.idx), n: m.idx.length, stride,
    };
  }

  R.init = function (cv) {
    canvas = cv;
    gl = GL.init(cv);
    if (!gl) return false;
    const S = A.Shaders;
    progPenguin = GL.program(S.penguinVS, S.penguinFS, ['a_pos', 'a_nrm', 'a_uv', 'a_axis']);
    progTerrain = GL.program(S.terrainVS, S.terrainFS, ['a_pos', 'a_nrm']);
    progWall = GL.program(S.terrainVS, S.wallFS, ['a_pos', 'a_nrm']);
    progProp = GL.program(S.propVS, S.propFS, ['a_pos', 'a_nrm', 'a_uv']);
    progShadow = GL.program(S.shadowVS, S.shadowFS, ['a_pos']);
    progPart = GL.program(S.partVS, S.partFS, ['a_pos', 'a_dat']);
    progOverlay = GL.program(S.screenVS, S.overlayFS, ['a_pos']);

    const fa = A.Tex.featherAtlas();
    texBody = GL.texture(fa.albedo, {});
    texHgt = GL.texture(fa.height, {});
    texParts = GL.texture(A.Tex.partsAtlas(), {});
    texMural = GL.texture(A.Tex.mural(), {});
    texFish = GL.texture(A.Tex.fish(), {});
    texNoise = GL.texture(A.Tex.noise(), { wrap: gl.REPEAT, aniso: false });
    texTrail = GL.texture(A.Trail.canvas, { mip: false });

    shadowFbo = GL.fbo(SH_SIZE, SH_SIZE);
    terrain = mesh(T.buildMesh(), 6);
    wall = mesh(T.buildWall(), 6);
    fishMesh = mesh(T.buildFish(), 8);
    bucketMesh = mesh(T.buildBucket(), 8);
    handleMesh = mesh(T.buildHandle(), 8);
    penguinIdx = GL.buffer(gl.ELEMENT_ARRAY_BUFFER, PS.INDICES);
    pebVB = GL.buffer(gl.ARRAY_BUFFER, A.Nest.data, gl.DYNAMIC_DRAW);
    pebIB = GL.buffer(gl.ELEMENT_ARRAY_BUFFER, A.Nest.indices);
    quadBuf = GL.buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    partData = new Float32Array(MAX_PART * 6);
    partBuf = GL.buffer(gl.ARRAY_BUFFER, partData, gl.DYNAMIC_DRAW);
    const pr = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
    maxPt = Math.min(pr ? pr[1] : 64, 420);

    // 光源の正射影（遊び場全体を覆う）
    const cx = 0, cy = 0.3, cz = -2.4;
    M.lookAt(lightV, cx + Ldir[0] * 12, cy + Ldir[1] * 12, cz + Ldir[2] * 12, cx, cy, cz, 0, 0, -1);
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    const o = [0, 0, 0, 0];
    for (const x of [-3.9, 3.9]) for (const y of [-1.4, 2.6]) for (const z of [-5.3, 0.3]) {
      M.xform(o, lightV, x, y, z, 1);
      for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], o[k]); mx[k] = Math.max(mx[k], o[k]); }
    }
    M.ortho(lightP, mn[0], mx[0], mn[1], mx[1], -mx[2] - 0.5, -mn[2] + 0.5);
    M.mul(lightVP, lightP, lightV);
    return true;
  };

  R.makePenguinBuffer = function () {
    const data = new Float32Array(PS.VCOUNT * PS.STRIDE);
    return { data, vb: GL.buffer(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW) };
  };

  R.resize = function (w, h) {
    canvas.width = w; canvas.height = h;
  };

  function setupCamera(sway) {
    const asp = canvas.width / canvas.height;
    const tanV = Math.max(0.512 / asp, 0.33);
    cam.tanH = tanV * asp;
    cam.tanDown = 2 * tanV * HORIZON; cam.tanUp = 2 * tanV * (1 - HORIZON);
    const n = 0.2, f = 40;
    if (cam.override) {
      const o = cam.override;
      const tv = o.tanV || 0.3;
      M.frustum(proj, -n * tv * asp, n * tv * asp, -n * tv, n * tv, n, f);
      M.lookAt(view, o.eye[0], o.eye[1], o.eye[2], o.at[0], o.at[1], o.at[2], 0, 1, 0);
      cam.x = o.eye[0]; cam.y = o.eye[1]; cam.z = o.eye[2];
    } else {
      cam.x = sway[0]; cam.y = sway[1]; cam.z = CAM_Z;
      M.frustum(proj, -n * cam.tanH, n * cam.tanH, -n * cam.tanDown, n * cam.tanUp, n, f);
      M.lookAt(view, cam.x, cam.y, cam.z, cam.x, cam.y, cam.z - 1, 0, 1, 0);
    }
    M.mul(vp, proj, view);
    M.invert(ivp, vp);
  }

  // 画面座標(0..1, 上が0) → ワールドのレイ
  const _a = [0, 0, 0, 0], _b = [0, 0, 0, 0];
  R.ray = function (sx, sy) {
    const nx = sx * 2 - 1, ny = 1 - sy * 2;
    M.xform(_a, ivp, nx, ny, -1, 1); M.xform(_b, ivp, nx, ny, 1, 1);
    const ox = _a[0] / _a[3], oy = _a[1] / _a[3], oz = _a[2] / _a[3];
    let dx = _b[0] / _b[3] - ox, dy = _b[1] / _b[3] - oy, dz = _b[2] / _b[3] - oz;
    const l = Math.hypot(dx, dy, dz);
    return { o: [ox, oy, oz], d: [dx / l, dy / l, dz / l] };
  };
  R.project = function (x, y, z) {
    M.xform(_a, vp, x, y, z, 1);
    return [(_a[0] / _a[3]) * 0.5 + 0.5, 0.5 - (_a[1] / _a[3]) * 0.5, _a[3]];
  };
  R.horizonNdc = () => HORIZON * 2 - 1;

  function common(p, time) {
    const u = p.u;
    gl.useProgram(p.p);
    if (u.u_vp) gl.uniformMatrix4fv(u.u_vp, false, vp);
    if (u.u_shMat) gl.uniformMatrix4fv(u.u_shMat, false, lightVP);
    if (u.u_cam) gl.uniform3f(u.u_cam, cam.x, cam.y, cam.z);
    if (u.u_L) gl.uniform3f(u.u_L, Ldir[0], Ldir[1], Ldir[2]);
    if (u.u_time) gl.uniform1f(u.u_time, time);
    if (u.u_shadowTexel) gl.uniform1f(u.u_shadowTexel, 1 / SH_SIZE);
    if (u.u_shadow) gl.uniform1i(u.u_shadow, 2);
    if (u.u_noise) gl.uniform1i(u.u_noise, 3);
  }
  function attribs(n) { for (let i = 0; i < 4; i++) { if (i < n) gl.enableVertexAttribArray(i); else gl.disableVertexAttribArray(i); } }

  let trailUploadT = 0;
  const blobArr = new Float32Array(16), ripArr = new Float32Array(24);

  R.frame = function (sc) {
    const time = sc.time;
    setupCamera(sc.sway || [0, 0]);

    // 雪の足あとテクスチャの更新
    if (A.Trail.dirty && time - trailUploadT > 0.1) {
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, texTrail);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, A.Trail.canvas);
      A.Trail.dirty = false; trailUploadT = time;
    }
    // ペンギン頂点の転送
    for (const pg of sc.penguins) {
      gl.bindBuffer(gl.ARRAY_BUFFER, pg.buf.vb);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pg.buf.data);
    }

    // 小石: 動いた分だけ転送
    const NS = A.Nest, nPeb = NS.pebbles.length;
    if (NS.d1 > NS.d0) {
      const fpp = NS.VPP * NS.STR;
      gl.bindBuffer(gl.ARRAY_BUFFER, pebVB);
      gl.bufferSubData(gl.ARRAY_BUFFER, NS.d0 * fpp * 4, NS.data.subarray(NS.d0 * fpp, NS.d1 * fpp));
      NS.d0 = 1e9; NS.d1 = 0;
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    // ---------- 影パス
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo.fb);
    gl.viewport(0, 0, SH_SIZE, SH_SIZE);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(progShadow.p);
    attribs(1);
    gl.uniformMatrix4fv(progShadow.u.u_mvp, false, lightVP);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, penguinIdx);
    for (const pg of sc.penguins) {
      gl.bindBuffer(gl.ARRAY_BUFFER, pg.buf.vb);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, PS.STRIDE * 4, 0);
      gl.drawElements(gl.TRIANGLES, PS.ICOUNT, gl.UNSIGNED_SHORT, 0);
    }
    for (const pr of sc.props) {
      const ms = pr.kind === 0 ? fishMesh : pr.kind === 1 ? bucketMesh : handleMesh;
      M.mul(tmpM, lightVP, pr.m);
      gl.uniformMatrix4fv(progShadow.u.u_mvp, false, tmpM);
      gl.bindBuffer(gl.ARRAY_BUFFER, ms.vb);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ms.ib);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.drawElements(gl.TRIANGLES, ms.n, gl.UNSIGNED_SHORT, 0);
    }
    if (nPeb > 0) {
      gl.uniformMatrix4fv(progShadow.u.u_mvp, false, lightVP);
      gl.bindBuffer(gl.ARRAY_BUFFER, pebVB);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pebIB);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.drawElements(gl.TRIANGLES, nPeb * NS.IPP, gl.UNSIGNED_SHORT, 0);
    }

    // ---------- 本描画
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.05, 0.2, 0.3, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shadowFbo.tex);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texNoise);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texTrail);

    // 壁
    common(progWall, time);
    attribs(2);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texMural);
    gl.uniform1i(progWall.u.u_mural, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, wall.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wall.ib);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.drawElements(gl.TRIANGLES, wall.n, gl.UNSIGNED_SHORT, 0);

    // 地形
    common(progTerrain, time);
    gl.uniform1i(progTerrain.u.u_trail, 4);
    gl.uniform4f(progTerrain.u.u_trailRect, A.Trail.x0, A.Trail.z0, 1 / A.Trail.w, 1 / A.Trail.h);
    blobArr.fill(0);
    for (let i = 0; i < Math.min(4, sc.penguins.length); i++) {
      const b = sc.penguins[i].blob;
      blobArr[i * 4] = b[0]; blobArr[i * 4 + 1] = b[1]; blobArr[i * 4 + 2] = b[2]; blobArr[i * 4 + 3] = b[3];
    }
    gl.uniform4fv(progTerrain.u.u_blob, blobArr);
    if (NS.patch) { gravArr[0] = NS.patch.x; gravArr[1] = NS.patch.z; gravArr[2] = NS.patch.rx + 0.12; gravArr[3] = NS.patch.rz + 0.1; }
    gl.uniform4fv(progTerrain.u.u_grav, gravArr);
    nestArr.fill(0);
    for (let i = 0; i < Math.min(2, NS.nests.length); i++) {
      const n = NS.nests[i];
      nestArr[i * 4] = n.x; nestArr[i * 4 + 1] = n.z; nestArr[i * 4 + 2] = n.R + 0.06; nestArr[i * 4 + 3] = Math.min(1, n.count / n.cap + 0.2);
    }
    gl.uniform4fv(progTerrain.u.u_nestG, nestArr);
    gl.bindBuffer(gl.ARRAY_BUFFER, terrain.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, terrain.ib);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.drawElements(gl.TRIANGLES, terrain.n, gl.UNSIGNED_SHORT, 0);

    // 小物
    common(progProp, time);
    attribs(3);
    gl.uniform1i(progProp.u.u_tex, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texFish);
    for (const pr of sc.props) {
      const ms = pr.kind === 0 ? fishMesh : pr.kind === 1 ? bucketMesh : handleMesh;
      gl.uniformMatrix4fv(progProp.u.u_model, false, pr.m);
      gl.uniform1i(progProp.u.u_kind, pr.kind);
      gl.uniform1f(progProp.u.u_wiggle, pr.wiggle || 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, ms.vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ms.ib);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      gl.drawElements(gl.TRIANGLES, ms.n, gl.UNSIGNED_SHORT, 0);
    }
    if (nPeb > 0) {
      gl.uniformMatrix4fv(progProp.u.u_model, false, ident);
      gl.uniform1i(progProp.u.u_kind, 3);
      gl.uniform1f(progProp.u.u_wiggle, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, pebVB); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pebIB);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      gl.drawElements(gl.TRIANGLES, nPeb * NS.IPP, gl.UNSIGNED_SHORT, 0);
    }

    // ペンギン
    common(progPenguin, time);
    attribs(4);
    const pu = progPenguin.u;
    gl.uniform1i(pu.u_tex, 0); gl.uniform1i(pu.u_hgt, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texHgt);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, penguinIdx);
    const st = PS.STRIDE * 4;
    for (const pg of sc.penguins) {
      gl.bindBuffer(gl.ARRAY_BUFFER, pg.buf.vb);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, st, 12);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, st, 24);
      gl.vertexAttribPointer(3, 3, gl.FLOAT, false, st, 32);
      gl.uniform1f(pu.u_wet, pg.wet);
      gl.uniform1f(pu.u_puff, pg.puff);
      gl.uniform2f(pu.u_molt, pg.shed || 0, pg.molt || 0);
      gl.uniform1f(pu.u_blink, pg.blink);
      gl.uniform1f(pu.u_groundY, pg.groundY);
      for (const g of PS.GROUPS) {
        gl.uniform1i(pu.u_part, g.part);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, g.part === 0 ? texBody : texParts);
        gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, g.start * 2);
      }
    }

    // ---------- 粒子
    const np = Math.min(sc.partCount | 0, MAX_PART);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (np > 0) {
      gl.useProgram(progPart.p);
      attribs(2);
      gl.uniformMatrix4fv(progPart.u.u_vp, false, vp);
      gl.uniform3f(progPart.u.u_cam, cam.x, cam.y, cam.z);
      gl.uniform1f(progPart.u.u_time, time);
      gl.uniform1f(progPart.u.u_pxScale, canvas.height / (cam.tanUp + cam.tanDown));
      gl.uniform1f(progPart.u.u_maxPt, maxPt);
      gl.bindBuffer(gl.ARRAY_BUFFER, partBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sc.partData.subarray(0, np * 6));
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.drawArrays(gl.POINTS, 0, np);
    }

    // ---------- 水面線・光のすじ・ガラス
    if (!cam.override) {
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(progOverlay.p);
      attribs(1);
      const ou = progOverlay.u;
      gl.uniform1f(ou.u_time, time);
      gl.uniform1f(ou.u_horizon, HORIZON * 2 - 1);
      gl.uniform2f(ou.u_res, canvas.width, canvas.height);
      gl.uniform1f(ou.u_slosh, sc.slosh || 0);
      ripArr.fill(0);
      const rp = sc.ripples || [];
      for (let i = 0; i < Math.min(6, rp.length); i++) { ripArr[i * 4] = rp[i].x; ripArr[i * 4 + 1] = rp[i].amp; ripArr[i * 4 + 2] = rp[i].age; ripArr[i * 4 + 3] = rp[i].w; }
      gl.uniform4fv(ou.u_rip, ripArr);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  };
  R.MAX_PART = MAX_PART;
})();
