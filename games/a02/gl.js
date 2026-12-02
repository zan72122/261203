// a02: raw WebGL helpers + tiny math. No engine, no library.
'use strict';
(function () {
  const A = (window.A02 = window.A02 || {});

  // ---------- math ----------
  const M = {};
  M.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  M.lerp = (a, b, t) => a + (b - a) * t;
  M.smooth = (a, b, x) => { let t = M.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  M.damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
  M.angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  M.rand = (a, b) => a + Math.random() * (b - a);

  M.v3 = (x, y, z) => [x, y, z];
  M.add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  M.sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  M.mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  M.dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  M.cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  M.len = (a) => Math.hypot(a[0], a[1], a[2]);
  M.norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  M.mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // column-major 4x4
  M.ident = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  M.mmul = (a, b) => {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  };
  M.mmulN = function () { let m = arguments[0]; for (let i = 1; i < arguments.length; i++) m = M.mmul(m, arguments[i]); return m; };
  M.trans = (x, y, z) => { const m = M.ident(); m[12] = x; m[13] = y; m[14] = z; return m; };
  M.scale = (x, y, z) => { const m = M.ident(); m[0] = x; m[5] = y; m[10] = z; return m; };
  M.rotX = (a) => { const m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; };
  M.rotY = (a) => { const m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; };
  M.rotZ = (a) => { const m = M.ident(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; };
  M.tp = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  M.td = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
  M.persp = (fovy, aspect, n, f) => {
    const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
    m[0] = t / aspect; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f);
    return m;
  };
  M.ortho = (l, r, b, t, n, f) => {
    const m = M.ident();
    m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
    m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n);
    return m;
  };
  M.lookAt = (eye, at, up) => {
    const z = M.norm(M.sub(eye, at)), x = M.norm(M.cross(up, z)), y = M.cross(z, x), m = M.ident();
    m[0] = x[0]; m[4] = x[1]; m[8] = x[2]; m[12] = -M.dot(x, eye);
    m[1] = y[0]; m[5] = y[1]; m[9] = y[2]; m[13] = -M.dot(y, eye);
    m[2] = z[0]; m[6] = z[1]; m[10] = z[2]; m[14] = -M.dot(z, eye);
    return m;
  };
  M.invert = (a) => {
    const o = new Float32Array(16);
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
      a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11,
      b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30,
      b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    det = det ? 1 / det : 0;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return o;
  };
  // normal matrix (inverse transpose of upper 3x3) as Float32Array(9)
  M.nrmMat = (m) => {
    const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
    const A0 = e * i - f * h, B0 = f * g - d * i, C0 = d * h - e * g;
    let det = a * A0 + b * B0 + c * C0; det = det ? 1 / det : 0;
    return new Float32Array([A0 * det, B0 * det, C0 * det,
      (c * h - b * i) * det, (a * i - c * g) * det, (b * g - a * h) * det,
      (b * f - c * e) * det, (c * d - a * f) * det, (a * e - b * d) * det]);
  };
  // quaternions [x,y,z,w]
  M.qIdent = () => [0, 0, 0, 1];
  M.qAxis = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };
  M.qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  M.qNorm = (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
  M.qSlerp = (a, b, t) => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    let bb = b; if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
    if (d > 0.9995) return M.qNorm([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t]);
    const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
  };
  M.qMat = (q) => {
    const x = q[0], y = q[1], z = q[2], w = q[3], m = M.ident();
    m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y + z * w); m[2] = 2 * (x * z - y * w);
    m[4] = 2 * (x * y - z * w); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z + x * w);
    m[8] = 2 * (x * z + y * w); m[9] = 2 * (y * z - x * w); m[10] = 1 - 2 * (x * x + y * y);
    return m;
  };
  M.qRot = (q, v) => M.td(M.qMat(q), v);
  // shortest rotation taking unit a to unit b
  M.qFromTo = (a, b) => {
    const d = M.dot(a, b);
    if (d < -0.9999) { let ax = M.cross([1, 0, 0], a); if (M.len(ax) < 1e-3) ax = M.cross([0, 0, 1], a); return M.qAxis(M.norm(ax), Math.PI); }
    const c = M.cross(a, b); return M.qNorm([c[0], c[1], c[2], 1 + d]);
  };
  // deterministic rng
  M.rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // Catmull-Rom through [[x,y...],...] sorted by x; returns array of values
  M.spline = (pts, x) => {
    const n = pts.length; if (x <= pts[0][0]) return pts[0].slice(1); if (x >= pts[n - 1][0]) return pts[n - 1].slice(1);
    let i = 0; while (i < n - 2 && x > pts[i + 1][0]) i++;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    const t = (x - p1[0]) / (p2[0] - p1[0]), out = [];
    for (let k = 1; k < p1.length; k++) {
      const m1 = (p2[k] - p0[k]) / (p2[0] - p0[0]) * (p2[0] - p1[0]), m2 = (p3[k] - p1[k]) / (p3[0] - p1[0]) * (p2[0] - p1[0]);
      const t2 = t * t, t3 = t2 * t;
      out.push((2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m2);
    }
    return out;
  };
  A.M = M;

  // ---------- GL ----------
  const G = {};
  G.init = (canvas) => {
    const opts = { alpha: false, antialias: true, depth: true, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    let gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    let inst = gl && gl.getExtension('ANGLE_instanced_arrays');
    if (gl && inst) {
      gl.vertexAttribDivisor = (i, d) => inst.vertexAttribDivisorANGLE(i, d);
      gl.drawArraysInstanced = (m, f, c, n) => inst.drawArraysInstancedANGLE(m, f, c, n);
      gl.drawElementsInstanced = (m, c, t, o, n) => inst.drawElementsInstancedANGLE(m, c, t, o, n);
    } else {
      gl = canvas.getContext('webgl2', opts);
    }
    if (!gl) return null;
    gl.getExtension('OES_element_index_uint');
    G.aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    G.gl = gl; G.enabled = [];
    return gl;
  };
  G.program = (vs, fs, defines) => {
    const gl = G.gl, head = (defines || '');
    const mk = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        console.error('shader error', log, '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
        throw new Error('shader: ' + log);
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, head + vs));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, 'precision highp float;\n' + head + fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const prog = { p, u: {}, a: {} };
    const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < nu; i++) {
      const info = gl.getActiveUniform(p, i); const name = info.name.replace(/\[0\]$/, '');
      prog.u[name] = { loc: gl.getUniformLocation(p, info.name), type: info.type };
    }
    const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < na; i++) { const info = gl.getActiveAttrib(p, i); prog.a[info.name] = gl.getAttribLocation(p, info.name); }
    return prog;
  };
  G.use = (prog) => { G.gl.useProgram(prog.p); G.cur = prog; };
  G.set = (name, v) => {
    const gl = G.gl, u = G.cur.u[name]; if (!u) return;
    switch (u.type) {
      case gl.FLOAT: if (v.length) gl.uniform1fv(u.loc, v); else gl.uniform1f(u.loc, v); break;
      case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
      case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
      case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
      case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, v); break;
      case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
      case gl.SAMPLER_2D: case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, v); break;
    }
  };
  G.sets = (obj) => { for (const k in obj) G.set(k, obj[k]); };
  G.buffer = (data, target) => {
    const gl = G.gl, b = gl.createBuffer(), t = target || gl.ARRAY_BUFFER;
    gl.bindBuffer(t, b); gl.bufferData(t, data, gl.STATIC_DRAW); return b;
  };
  // specs: [{buf, name, size, stride, offset, div}]
  G.attribs = (specs) => {
    const gl = G.gl, prog = G.cur, on = [];
    for (const s of specs) {
      const loc = prog.a[s.name]; if (loc === undefined || loc < 0) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, s.size, gl.FLOAT, false, s.stride || 0, s.offset || 0);
      gl.vertexAttribDivisor(loc, s.div || 0);
      on[loc] = true;
    }
    for (let i = 0; i < G.enabled.length; i++) if (G.enabled[i] && !on[i]) { gl.vertexAttribDivisor(i, 0); gl.disableVertexAttribArray(i); }
    G.enabled = on;
  };
  G.texture = (w, h, data, opt) => {
    const gl = G.gl, t = gl.createTexture(); opt = opt || {};
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (data && (data instanceof HTMLCanvasElement)) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data || null);
    const wrap = opt.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, opt.nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, opt.nearest ? gl.NEAREST : (opt.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR));
    if (opt.mip && data) gl.generateMipmap(gl.TEXTURE_2D);
    if (opt.aniso && G.aniso) gl.texParameterf(gl.TEXTURE_2D, G.aniso.TEXTURE_MAX_ANISOTROPY_EXT, opt.aniso);
    return t;
  };
  G.fbo = (tex, w, h, depth) => {
    const gl = G.gl, f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (depth) {
      const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return f;
  };
  G.bindTex = (unit, tex) => { const gl = G.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
  A.G = G;

  // ---------- mesh builders (CPU) ----------
  // interleaved: pos3 nrm3 col4 w2 = 12 floats
  const Mesh = {};
  Mesh.STRIDE = 12;
  Mesh.build = (verts, idx) => {
    const gl = G.gl;
    return { vb: G.buffer(new Float32Array(verts)), ib: G.buffer(new Uint16Array(idx), gl.ELEMENT_ARRAY_BUFFER), n: idx.length };
  };
  // generic grid surface: fn(u,v) -> {p:[3], c:[4], w:[2]} ; normals computed numerically
  Mesh.grid = (nu, nv, fn, opt) => {
    opt = opt || {};
    const P = [], verts = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    const at = (i, j) => {
      if (opt.wrapU) i = (i + nu) % nu; else i = M.clamp(i, 0, nu);
      j = M.clamp(j, 0, nv); return P[j * (nu + 1) + i].p;
    };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = P[j * (nu + 1) + i];
      let n = q.n;
      if (!n) {
        const du = M.sub(at(i + 1, j), at(i - 1, j)), dv = M.sub(at(i, j + 1), at(i, j - 1));
        n = M.norm(M.cross(du, dv)); if (opt.flip) n = M.mul(n, -1);
        if (!isFinite(n[0]) || M.len(n) < 0.5) n = [0, 1, 0];
      }
      const c = q.c || [1, 1, 1, 0], w = q.w || [0, 0];
      verts.push(q.p[0], q.p[1], q.p[2], n[0], n[1], n[2], c[0], c[1], c[2], c[3], w[0], w[1]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (opt.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    return { verts, idx };
  };
  Mesh.merge = (list) => {
    const verts = [], idx = []; let base = 0;
    for (const m of list) { for (const v of m.verts) verts.push(v); for (const i of m.idx) idx.push(i + base); base += m.verts.length / Mesh.STRIDE; }
    return { verts, idx };
  };
  Mesh.sphere = (nu, nv, colFn) => Mesh.grid(nu, nv, (u, v) => {
    const th = v * Math.PI, ph = u * Math.PI * 2, s = Math.sin(th);
    const p = [s * Math.cos(ph), Math.cos(th), s * Math.sin(ph)];
    return { p, n: p.slice(), c: colFn ? colFn(p) : [1, 1, 1, 0] };
  });
  // lathe: profile [[r,y],...] revolved around y
  Mesh.lathe = (profile, nseg, colFn) => Mesh.grid(nseg, profile.length - 1, (u, v) => {
    const k = Math.round(v * (profile.length - 1)), ph = u * Math.PI * 2, r = profile[k][0], y = profile[k][1];
    const p = [r * Math.cos(ph), y, r * Math.sin(ph)];
    return { p, c: colFn ? colFn(p, k) : [1, 1, 1, 0] };
  }, { wrapU: true, flip: true });
  A.Mesh = Mesh;
})();
