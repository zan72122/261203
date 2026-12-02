'use strict';
// a04 core: 名前空間・数学・WebGLユーティリティ（すべて自作、外部ライブラリなし）
(function () {
  const A = (window.A04 = window.A04 || {});
  const TAU = Math.PI * 2;
  A.TAU = TAU;

  // ---------- scalar helpers
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  A.clamp = clamp;
  A.lerp = lerp;
  A.smooth = smooth;
  A.ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  A.damp = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);
  A.angDiff = (from, to) => {
    let d = (to - from) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };
  A.rng = function (seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // 2D value noise (JS側: 地形・テクスチャ用)
  const hash2 = (x, y) => {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  A.hash2 = hash2;
  const vnoise = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  A.vnoise = vnoise;
  A.fbm = (x, y, oct) => {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < (oct || 4); i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; }
    return s;
  };

  // ---------- quaternion [x,y,z,w]（out引数スタイルでGCを避ける）
  const Q = {
    create() { return [0, 0, 0, 1]; },
    copy(o, a) { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; o[3] = a[3]; return o; },
    axis(o, ax, ay, az, ang) {
      const s = Math.sin(ang * 0.5);
      o[0] = ax * s; o[1] = ay * s; o[2] = az * s; o[3] = Math.cos(ang * 0.5);
      return o;
    },
    mul(o, a, b) {
      const ax = a[0], ay = a[1], az = a[2], aw = a[3];
      const bx = b[0], by = b[1], bz = b[2], bw = b[3];
      o[0] = aw * bx + ax * bw + ay * bz - az * by;
      o[1] = aw * by - ax * bz + ay * bw + az * bx;
      o[2] = aw * bz + ax * by - ay * bx + az * bw;
      o[3] = aw * bw - ax * bx - ay * by - az * bz;
      return o;
    },
    norm(o) {
      const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1;
      o[0] /= l; o[1] /= l; o[2] /= l; o[3] /= l;
      return o;
    },
    slerp(o, a, b, t) {
      let bx = b[0], by = b[1], bz = b[2], bw = b[3];
      let c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
      if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
      let s0, s1;
      if (c > 0.9995) { s0 = 1 - t; s1 = t; }
      else {
        const th = Math.acos(c), sn = Math.sin(th);
        s0 = Math.sin((1 - t) * th) / sn; s1 = Math.sin(t * th) / sn;
      }
      o[0] = a[0] * s0 + bx * s1; o[1] = a[1] * s0 + by * s1;
      o[2] = a[2] * s0 + bz * s1; o[3] = a[3] * s0 + bw * s1;
      return Q.norm(o);
    },
    // rotate vector (x,y,z) by q -> o[3]
    rot(o, q, x, y, z) {
      const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
      const ix = qw * x + qy * z - qz * y;
      const iy = qw * y + qz * x - qx * z;
      const iz = qw * z + qx * y - qy * x;
      const iw = -qx * x - qy * y - qz * z;
      o[0] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
      o[1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
      o[2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
      return o;
    },
    // 直交基底（列ベクトル X,Y,Z）から
    fromBasis(o, xx, xy, xz, yx, yy, yz, zx, zy, zz) {
      const tr = xx + yy + zz;
      if (tr > 0) {
        const s = Math.sqrt(tr + 1) * 2;
        o[3] = 0.25 * s; o[0] = (yz - zy) / s; o[1] = (zx - xz) / s; o[2] = (xy - yx) / s;
      } else if (xx > yy && xx > zz) {
        const s = Math.sqrt(1 + xx - yy - zz) * 2;
        o[3] = (yz - zy) / s; o[0] = 0.25 * s; o[1] = (yx + xy) / s; o[2] = (zx + xz) / s;
      } else if (yy > zz) {
        const s = Math.sqrt(1 + yy - xx - zz) * 2;
        o[3] = (zx - xz) / s; o[0] = (yx + xy) / s; o[1] = 0.25 * s; o[2] = (zy + yz) / s;
      } else {
        const s = Math.sqrt(1 + zz - xx - yy) * 2;
        o[3] = (xy - yx) / s; o[0] = (zx + xz) / s; o[1] = (zy + yz) / s; o[2] = 0.25 * s;
      }
      return Q.norm(o);
    },
    // Y軸(up)と希望Z(front)から基底を作る: Y優先
    fromYZ(o, yx, yy, yz, zx, zy, zz) {
      let l = Math.hypot(yx, yy, yz) || 1; yx /= l; yy /= l; yz /= l;
      const d = zx * yx + zy * yy + zz * yz;
      zx -= d * yx; zy -= d * yy; zz -= d * yz;
      l = Math.hypot(zx, zy, zz);
      if (l < 1e-5) { // 退化: 適当な直交方向
        if (Math.abs(yy) < 0.9) { zx = -yx * yy; zy = 1 - yy * yy; zz = -yz * yy; }
        else { zx = 1 - yx * yx; zy = -yy * yx; zz = -yz * yx; }
        l = Math.hypot(zx, zy, zz);
      }
      zx /= l; zy /= l; zz /= l;
      const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx;
      return Q.fromBasis(o, xx, xy, xz, yx, yy, yz, zx, zy, zz);
    },
    // Ry(yaw) * Rx(pitch) * Rz(roll)
    ypr(o, yaw, pitch, roll) {
      const a = _qa, b = _qb;
      Q.axis(a, 0, 1, 0, yaw); Q.axis(b, 1, 0, 0, pitch); Q.mul(o, a, b);
      Q.axis(b, 0, 0, 1, roll); Q.mul(o, o, b);
      return o;
    },
  };
  const _qa = [0, 0, 0, 1], _qb = [0, 0, 0, 1];
  A.Q = Q;

  // ---------- mat4 (column-major Float32Array)
  const M = {
    create() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    frustum(o, l, r, b, t, n, f) {
      o.fill(0);
      o[0] = (2 * n) / (r - l); o[5] = (2 * n) / (t - b);
      o[8] = (r + l) / (r - l); o[9] = (t + b) / (t - b);
      o[10] = -(f + n) / (f - n); o[11] = -1; o[14] = (-2 * f * n) / (f - n);
      return o;
    },
    ortho(o, l, r, b, t, n, f) {
      o.fill(0);
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
      return o;
    },
    lookAt(o, ex, ey, ez, cx, cy, cz, ux, uy, uz) {
      let zx = ex - cx, zy = ey - cy, zz = ez - cz;
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
      o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
      o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
      o[12] = -(xx * ex + xy * ey + xz * ez);
      o[13] = -(yx * ex + yy * ey + yz * ez);
      o[14] = -(zx * ex + zy * ey + zz * ez);
      o[15] = 1;
      return o;
    },
    mul(o, a, b) {
      const r = _mt;
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        r[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        r[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        r[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        r[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      o.set(r);
      return o;
    },
    invert(o, m) {
      const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
      const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
      const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
      const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
      const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return null;
      det = 1 / det;
      o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
      o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
      o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
      o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
      o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
      o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
      o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
      o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
      o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return o;
    },
    // 同次変換 -> o[4]
    xform(o, m, x, y, z, w) {
      o[0] = m[0] * x + m[4] * y + m[8] * z + m[12] * w;
      o[1] = m[1] * x + m[5] * y + m[9] * z + m[13] * w;
      o[2] = m[2] * x + m[6] * y + m[10] * z + m[14] * w;
      o[3] = m[3] * x + m[7] * y + m[11] * z + m[15] * w;
      return o;
    },
  };
  const _mt = new Float32Array(16);
  A.M = M;

  // ---------- WebGL helpers
  const GL = {
    gl: null,
    init(canvas) {
      const opts = { antialias: true, alpha: false, depth: true, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' };
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) return null;
      GL.gl = gl;
      GL.deriv = !!gl.getExtension('OES_standard_derivatives');
      GL.aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      GL.maxAniso = GL.aniso ? gl.getParameter(GL.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
      GL.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      return gl;
    },
    shader(type, src) {
      const gl = GL.gl, s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        const lines = src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n');
        console.error('shader compile error\n' + log + '\n' + lines);
        throw new Error('shader: ' + log);
      }
      return s;
    },
    program(vsSrc, fsSrc, attribs) {
      const gl = GL.gl, p = gl.createProgram();
      gl.attachShader(p, GL.shader(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(p, GL.shader(gl.FRAGMENT_SHADER, fsSrc));
      if (attribs) attribs.forEach((n, i) => gl.bindAttribLocation(p, i, n));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const log = gl.getProgramInfoLog(p);
        console.error('link error', log);
        throw new Error('link: ' + log);
      }
      const u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(p, i);
        const name = info.name.replace(/\[0\]$/, '');
        u[name] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    },
    buffer(target, data, usage) {
      const gl = GL.gl, b = gl.createBuffer();
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, usage || gl.STATIC_DRAW);
      return b;
    },
    texture(src, o) {
      const gl = GL.gl;
      o = o || {};
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const fmt = o.format || gl.RGBA;
      if (src && src.data && src.width) gl.texImage2D(gl.TEXTURE_2D, 0, fmt, src.width, src.height, 0, fmt, gl.UNSIGNED_BYTE, src.data);
      else gl.texImage2D(gl.TEXTURE_2D, 0, fmt, fmt, gl.UNSIGNED_BYTE, src);
      const wrap = o.wrap || gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, o.wrapS || wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, o.wrapT || wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.mag || gl.LINEAR);
      if (o.mip !== false) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (GL.aniso && o.aniso !== false) gl.texParameterf(gl.TEXTURE_2D, GL.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, GL.maxAniso));
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.min || gl.LINEAR);
      }
      return t;
    },
    fbo(w, h) {
      const gl = GL.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { fb, tex, w, h, ok };
    },
  };
  A.GL = GL;

  // ---------- 格子メッシュ共通（すべての部位は nu×nv の格子）
  // 位置から法線を中心差分で計算。wrapU: u方向が閉じている（最後の列=最初の列の複製）
  A.gridNormals = function (buf, stride, v0, nu, nv, wrapU, flip) {
    const sgn = flip ? -1 : 1;
    for (let j = 0; j < nv; j++) {
      const j0 = j > 0 ? j - 1 : j, j1 = j < nv - 1 ? j + 1 : j;
      for (let i = 0; i < nu; i++) {
        let i0, i1;
        if (wrapU) { i0 = i > 0 ? i - 1 : nu - 2; i1 = i < nu - 1 ? i + 1 : 1; }
        else { i0 = i > 0 ? i - 1 : i; i1 = i < nu - 1 ? i + 1 : i; }
        const a = (v0 + j * nu + i0) * stride, b = (v0 + j * nu + i1) * stride;
        const c = (v0 + j0 * nu + i) * stride, d = (v0 + j1 * nu + i) * stride;
        const ux = buf[b] - buf[a], uy = buf[b + 1] - buf[a + 1], uz = buf[b + 2] - buf[a + 2];
        const vx = buf[d] - buf[c], vy = buf[d + 1] - buf[c + 1], vz = buf[d + 2] - buf[c + 2];
        let nx = (uy * vz - uz * vy) * sgn, ny = (uz * vx - ux * vz) * sgn, nz = (ux * vy - uy * vx) * sgn;
        const l = Math.hypot(nx, ny, nz);
        const o = (v0 + j * nu + i) * stride;
        if (l > 1e-12) { buf[o + 3] = nx / l; buf[o + 4] = ny / l; buf[o + 5] = nz / l; }
        else { buf[o + 3] = NaN; }
      }
    }
    // 退化点（キャップ）の穴埋め: 同じ行の有効な法線の平均 → なければ隣の行
    for (let j = 0; j < nv; j++) {
      let sx = 0, sy = 0, sz = 0, bad = 0;
      for (let i = 0; i < nu; i++) {
        const o = (v0 + j * nu + i) * stride;
        if (buf[o + 3] !== buf[o + 3]) bad++;
        else { sx += buf[o + 3]; sy += buf[o + 4]; sz += buf[o + 5]; }
      }
      if (!bad) continue;
      if (bad === nu) { // 行全体が退化: 隣接行の平均を使う
        const jn = j === 0 ? 1 : j - 1;
        for (let i = 0; i < nu; i++) {
          const o = (v0 + jn * nu + i) * stride;
          if (buf[o + 3] === buf[o + 3]) { sx += buf[o + 3]; sy += buf[o + 4]; sz += buf[o + 5]; }
        }
      }
      const l = Math.hypot(sx, sy, sz) || 1;
      for (let i = 0; i < nu; i++) {
        const o = (v0 + j * nu + i) * stride;
        if (buf[o + 3] !== buf[o + 3] || bad === nu) { buf[o + 3] = sx / l; buf[o + 4] = sy / l; buf[o + 5] = sz / l; }
      }
    }
  };
  A.gridIndices = function (arr, off, v0, nu, nv, flip) {
    let k = off;
    for (let j = 0; j < nv - 1; j++) {
      for (let i = 0; i < nu - 1; i++) {
        const a = v0 + j * nu + i, b = a + 1, c = a + nu, d = c + 1;
        if (flip) { arr[k++] = a; arr[k++] = c; arr[k++] = b; arr[k++] = b; arr[k++] = c; arr[k++] = d; }
        else { arr[k++] = a; arr[k++] = b; arr[k++] = c; arr[k++] = b; arr[k++] = d; arr[k++] = c; }
      }
    }
    return k;
  };
})();
