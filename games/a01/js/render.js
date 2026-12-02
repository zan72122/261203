'use strict';
// ---- chipmunk renderer: skinned under-body + instanced fur strands ----
const ChipR = (() => {
  let gl, pFur, pMesh, model, vaoMesh, vaoFur, vaoLong, nIdx;
  const KS = 3, KL = 7; // segments per short hair / long hair
  const strip = K => { const a = []; for (let i = 0; i <= K; i++) { const t = Math.pow(i / K, 0.85); a.push(t, -1, t, 1); } return new Float32Array(a); };
  const bonesFlat = new Float32Array(96 * 4), lagFlat = new Float32Array(96 * 4);
  let lagM = null;

  function init(m) {
    gl = G.gl; model = m;
    pFur = G.prog(SH.furVS, SH.furFS);
    pMesh = G.prog(SH.meshVS, SH.meshFS);
    // mesh
    vaoMesh = gl.createVertexArray(); gl.bindVertexArray(vaoMesh);
    const S = m.mesh.stride;
    G.attribs(G.buf(m.mesh.buf), S, [{ loc: 0, size: 3, off: 0 }, { loc: 1, size: 3, off: 12 }, { loc: 2, size: 4, off: 24 }, { loc: 3, size: 3, off: 40 }, { loc: 4, size: 4, type: gl.UNSIGNED_BYTE, norm: true, off: 52 }]);
    G.ibuf(m.mesh.idx); nIdx = m.mesh.idx.length;
    const mkFur = (data, K) => {
      const v = gl.createVertexArray(); gl.bindVertexArray(v);
      G.attribs(G.buf(strip(K)), 8, [{ loc: 0, size: 2, off: 0 }]);
      const st = data.stride;
      G.attribs(G.buf(data.buf), st, [{ loc: 1, size: 3, off: 0 }, { loc: 2, size: 3, off: 12 }, { loc: 3, size: 3, off: 24 }, { loc: 4, size: 4, off: 36 }, { loc: 5, size: 4, off: 52 },
        { loc: 6, size: 4, type: gl.UNSIGNED_BYTE, norm: true, off: 68 }, { loc: 7, size: 4, type: gl.UNSIGNED_BYTE, norm: true, off: 72 }], 1);
      return v;
    };
    vaoFur = mkFur(m.fur, KS); vaoLong = mkFur(m.long, KL);
    gl.bindVertexArray(null);
  }
  // world bone matrices -> skin matrices (3x4 rows)
  const tmp = new Float32Array(16);
  function setBones(W, dt) {
    if (!lagM) lagM = W.map(w => new Float32Array(w));
    const k = dt > 0 ? 1 - Math.exp(-dt * 16) : 1;
    for (let b = 0; b < Rig.NB; b++) {
      const lm = lagM[b], w = W[b];
      for (let i = 0; i < 16; i++) lm[i] += (w[i] - lm[i]) * k;
      M.mmul(w, model.invBind[b], tmp);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) bonesFlat[(b * 3 + r) * 4 + c] = tmp[c * 4 + r];
      M.mmul(lm, model.invBind[b], tmp);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) lagFlat[(b * 3 + r) * 4 + c] = tmp[c * 4 + r];
    }
  }
  function snapLag() { lagM = null; }
  // env: {vp, cam, time, occ(Float32Array 40), expo, px, pouch(Float32Array), pouchN, lid:[u,l], lidCol, wind, shade, lod(0..1)}
  function draw(env) {
    const common = (p) => {
      gl.useProgram(p.p); const u = p.u;
      gl.uniformMatrix4fv(u.u_vp, false, env.vp); gl.uniform3fv(u.u_cam, env.cam); gl.uniform1f(u.u_time, env.time);
      gl.uniform4fv(u.u_occ, env.occSelf || env.occ); gl.uniform1f(u.u_expo, env.expo);
      gl.uniform4fv(u.u_bones, bonesFlat); if (u.u_lag) gl.uniform4fv(u.u_lag, lagFlat);
      gl.uniform4fv(u.u_pouch, env.pouch); gl.uniform1i(u.u_pouchN, env.pouchN);
      gl.uniform1f(u.u_shade, env.shade == null ? 1 : env.shade);
      return u;
    };
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
    let u = common(pMesh);
    gl.uniform4f(u.u_lid, env.lid[0], env.lid[1], env.lid[0], env.lid[1]);
    gl.uniform1f(u.u_noseTw, env.nose || 0);
    gl.uniform3fv(u.u_lidCol, env.lidCol || [0.70, 0.56, 0.38]);
    gl.bindVertexArray(vaoMesh); gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_INT, 0);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    u = common(pFur);
    gl.uniform1f(u.u_px, env.px); gl.uniform3fv(u.u_wind, env.wind || [0, 0, 0]);
    const lod = env.lod == null ? 1 : env.lod;
    const n = Math.max(1000, Math.floor(model.fur.count * lod));
    gl.uniform1f(u.u_wScale, 1 / Math.sqrt(lod)); gl.uniform1f(u.u_lenScale, 1);
    gl.bindVertexArray(vaoFur); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (KS + 1) * 2, n);
    gl.uniform1f(u.u_wScale, 1);
    gl.bindVertexArray(vaoLong); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (KL + 1) * 2, model.long.count);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
  }
  return { init, setBones, snapLag, draw };
})();
