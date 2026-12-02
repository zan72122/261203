// core.js — 数学と生WebGLの最小ヘルパー（ライブラリ不使用）
(function () {
  'use strict';
  var H = window.HAM = window.HAM || {};

  // ---------- 乱数（再現性のため固定シード） ----------
  function RNG(seed) { this.s = seed >>> 0; }
  RNG.prototype.next = function () {
    var t = (this.s += 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  RNG.prototype.range = function (a, b) { return a + (b - a) * this.next(); };
  RNG.prototype.gauss = function () {
    var u = 1 - this.next(), v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2831853 * v);
  };
  H.RNG = RNG;

  // ---------- スカラー ----------
  H.clamp = function (x, a, b) { return x < a ? a : (x > b ? b : x); };
  H.lerp = function (a, b, t) { return a + (b - a) * t; };
  H.smooth = function (a, b, x) {
    var t = (x - a) / (b - a); t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  };
  H.ease = function (t) { t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); };
  H.angDiff = function (a, b) { // b - a を -PI..PI に
    var d = (b - a) % 6.283185307; if (d > Math.PI) d -= 6.283185307; if (d < -Math.PI) d += 6.283185307; return d;
  };
  // 臨界減衰ばね風の追従（フレームレート非依存）
  H.damp = function (cur, target, rate, dt) { return cur + (target - cur) * (1 - Math.exp(-rate * dt)); };

  // 値ノイズ（3D）
  function hash3(x, y, z) {
    var h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 & 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  H.noise3 = function (x, y, z) {
    var xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    var xf = x - xi, yf = y - yi, zf = z - zi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
    var a = hash3(xi, yi, zi), b = hash3(xi + 1, yi, zi), c = hash3(xi, yi + 1, zi), d = hash3(xi + 1, yi + 1, zi);
    var e = hash3(xi, yi, zi + 1), f = hash3(xi + 1, yi, zi + 1), g = hash3(xi, yi + 1, zi + 1), h = hash3(xi + 1, yi + 1, zi + 1);
    var x1 = a + (b - a) * u, x2 = c + (d - c) * u, x3 = e + (f - e) * u, x4 = g + (h - g) * u;
    var y1 = x1 + (x2 - x1) * v, y2 = x3 + (x4 - x3) * v;
    return y1 + (y2 - y1) * w;
  };
  H.fbm3 = function (x, y, z) {
    return H.noise3(x, y, z) * 0.55 + H.noise3(x * 2.1 + 7, y * 2.1 + 3, z * 2.1 + 11) * 0.3 + H.noise3(x * 4.3 + 17, y * 4.3, z * 4.3 + 5) * 0.15;
  };

  // ---------- vec3（配列） ----------
  var V = H.V = {
    add: function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    sub: function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    mul: function (a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
    dot: function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross: function (a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; },
    len: function (a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); },
    norm: function (a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; },
    dist: function (a, b) { var x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.sqrt(x * x + y * y + z * z); }
  };

  // ---------- クォータニオン [x,y,z,w] ----------
  var Q = H.Q = {
    ident: function () { return [0, 0, 0, 1]; },
    axis: function (ax, ay, az, ang) { var s = Math.sin(ang / 2); return [ax * s, ay * s, az * s, Math.cos(ang / 2)]; },
    mul: function (a, b) {
      return [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    },
    // yaw(Y) → pitch(X) → roll(Z) の順に適用（回転 = Ry * Rx * Rz）
    euler: function (pitch, yaw, roll) {
      return Q.mul(Q.mul(Q.axis(0, 1, 0, yaw), Q.axis(1, 0, 0, pitch)), Q.axis(0, 0, 1, roll || 0));
    },
    rot: function (q, v) {
      var x = q[0], y = q[1], z = q[2], w = q[3];
      var tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
      return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
    },
    conj: function (q) { return [-q[0], -q[1], -q[2], q[3]]; },
    nlerp: function (a, b, t) {
      var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1;
      var q = [a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t, a[2] + (b[2] * s - a[2]) * t, a[3] + (b[3] * s - a[3]) * t];
      var l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
    },
    angle: function (a, b) { var d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); return 2 * Math.acos(d > 1 ? 1 : d); },
    // from → to へ向ける最短回転
    fromTo: function (a, b) {
      var d = V.dot(a, b);
      if (d > 0.99999) return [0, 0, 0, 1];
      if (d < -0.99999) { var ax = Math.abs(a[0]) < 0.9 ? V.norm(V.cross(a, [1, 0, 0])) : V.norm(V.cross(a, [0, 1, 0])); return [ax[0], ax[1], ax[2], 0]; }
      var c = V.cross(a, b); var q = [c[0], c[1], c[2], 1 + d];
      var l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
      return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
    }
  };

  // ---------- mat4（列優先 Float32Array(16)） ----------
  var M = H.M = {
    create: function () { var m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    mul: function (o, a, b) {
      var r = new Float32Array(16);
      for (var c = 0; c < 4; c++) for (var rI = 0; rI < 4; rI++) {
        r[c * 4 + rI] = a[rI] * b[c * 4] + a[4 + rI] * b[c * 4 + 1] + a[8 + rI] * b[c * 4 + 2] + a[12 + rI] * b[c * 4 + 3];
      }
      o.set(r); return o;
    },
    // 平行移動・回転（quat）・スケールから合成
    trs: function (o, t, q, s) {
      var x = q[0], y = q[1], z = q[2], w = q[3];
      var sx = s[0], sy = s[1], sz = s[2];
      o[0] = (1 - 2 * (y * y + z * z)) * sx; o[1] = (2 * (x * y + z * w)) * sx; o[2] = (2 * (x * z - y * w)) * sx; o[3] = 0;
      o[4] = (2 * (x * y - z * w)) * sy; o[5] = (1 - 2 * (x * x + z * z)) * sy; o[6] = (2 * (y * z + x * w)) * sy; o[7] = 0;
      o[8] = (2 * (x * z + y * w)) * sz; o[9] = (2 * (y * z - x * w)) * sz; o[10] = (1 - 2 * (x * x + y * y)) * sz; o[11] = 0;
      o[12] = t[0]; o[13] = t[1]; o[14] = t[2]; o[15] = 1; return o;
    },
    perspective: function (o, fovy, aspect, near, far) {
      var f = 1 / Math.tan(fovy / 2);
      o.fill(0); o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = 2 * far * near / (near - far); return o;
    },
    ortho: function (o, l, r, b, t, n, f) {
      o.fill(0); o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1; return o;
    },
    lookAt: function (o, eye, at, up) {
      var z = V.norm(V.sub(eye, at)), x = V.norm(V.cross(up, z)), y = V.cross(z, x);
      o[0] = x[0]; o[1] = y[0]; o[2] = z[0]; o[3] = 0;
      o[4] = x[1]; o[5] = y[1]; o[6] = z[1]; o[7] = 0;
      o[8] = x[2]; o[9] = y[2]; o[10] = z[2]; o[11] = 0;
      o[12] = -V.dot(x, eye); o[13] = -V.dot(y, eye); o[14] = -V.dot(z, eye); o[15] = 1; return o;
    },
    invert: function (o, m) {
      var a = m, b = new Float32Array(16);
      var a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
        a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      var b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11,
        b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30,
        b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) { o.set(m); return o; }
      det = 1 / det;
      b[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; b[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      b[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; b[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      b[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; b[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      b[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; b[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      b[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; b[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      b[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; b[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      b[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; b[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      b[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; b[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      o.set(b); return o;
    },
    point: function (m, p) {
      return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
    },
    dir: function (m, p) {
      return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
    }
  };

  // ---------- WebGL ----------
  var G = H.G = {};
  G.init = function (canvas) {
    var opts = { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    var gl = canvas.getContext('webgl2', opts);
    if (!gl) return null;
    G.gl = gl;
    return gl;
  };
  G.program = function (vsSrc, fsSrc, attribs) {
    var gl = G.gl;
    function sh(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        var log = gl.getShaderInfoLog(s);
        console.error('shader error', log, '\n' + src.split('\n').map(function (l, i) { return (i + 1) + ': ' + l; }).join('\n'));
        throw new Error('shader: ' + log);
      }
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vsSrc)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fsSrc));
    if (attribs) for (var i = 0; i < attribs.length; i++) gl.bindAttribLocation(p, i, attribs[i]);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); throw new Error('link: ' + gl.getProgramInfoLog(p)); }
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var k = 0; k < n; k++) {
      var info = gl.getActiveUniform(p, k); var name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p: p, u: u };
  };
  G.buffer = function (data, target, usage) {
    var gl = G.gl, b = gl.createBuffer(); target = target || gl.ARRAY_BUFFER;
    gl.bindBuffer(target, b); gl.bufferData(target, data, usage || gl.STATIC_DRAW); return b;
  };
  // attrs: [{loc, buf, size, type, norm, stride, offset, div}]
  G.vao = function (attrs, indexBuf) {
    var gl = G.gl, v = gl.createVertexArray(); gl.bindVertexArray(v);
    for (var i = 0; i < attrs.length; i++) {
      var a = attrs[i]; gl.bindBuffer(gl.ARRAY_BUFFER, a.buf); gl.enableVertexAttribArray(a.loc);
      gl.vertexAttribPointer(a.loc, a.size, a.type || gl.FLOAT, !!a.norm, a.stride || 0, a.offset || 0);
      if (a.div) gl.vertexAttribDivisor(a.loc, a.div);
    }
    if (indexBuf) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuf);
    gl.bindVertexArray(null); return v;
  };
  G.tex = function (w, h, opt) {
    var gl = G.gl, t = gl.createTexture(); opt = opt || {};
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (opt.source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, opt.source);
    else if (opt.depth) gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, opt.data || null);
    var f = opt.depth ? gl.NEAREST : (opt.filter || gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, opt.mip ? gl.LINEAR_MIPMAP_LINEAR : f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, opt.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, opt.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    if (opt.mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };

  // ---------- メッシュ生成の小道具 ----------
  // 回転体（プロファイル [[r,y],...] を Y 軸まわりに回す）
  H.lathe = function (profile, seg) {
    var pos = [], nrm = [], idx = [], n = profile.length;
    for (var i = 0; i < n; i++) {
      var p = profile[i], pa = profile[Math.max(0, i - 1)], pb = profile[Math.min(n - 1, i + 1)];
      var dr = pb[0] - pa[0], dy = pb[1] - pa[1], l = Math.sqrt(dr * dr + dy * dy) || 1;
      var nr = dy / l, ny = -dr / l;
      for (var j = 0; j <= seg; j++) {
        var a = j / seg * 6.2831853, c = Math.cos(a), s = Math.sin(a);
        pos.push(p[0] * c, p[1], p[0] * s); nrm.push(nr * c, ny, nr * s);
      }
    }
    for (i = 0; i < n - 1; i++) for (j = 0; j < seg; j++) {
      var a0 = i * (seg + 1) + j, b0 = a0 + seg + 1;
      idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
    return { pos: pos, nrm: nrm, idx: idx };
  };
  // UV球（半径1）
  H.sphere = function (seg, rings) {
    var pos = [], idx = [];
    for (var i = 0; i <= rings; i++) {
      var v = i / rings * Math.PI, sv = Math.sin(v), cv = Math.cos(v);
      for (var j = 0; j <= seg; j++) { var u = j / seg * 6.2831853; pos.push(sv * Math.cos(u), cv, sv * Math.sin(u)); }
    }
    for (i = 0; i < rings; i++) for (j = 0; j < seg; j++) {
      var a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return { pos: pos, nrm: pos.slice(), idx: idx };
  };
  // メッシュを変換して追加結合
  H.meshAppend = function (dst, src, fn) {
    var base = dst.pos.length / 3;
    for (var i = 0; i < src.pos.length; i += 3) {
      var r = fn ? fn([src.pos[i], src.pos[i + 1], src.pos[i + 2]], [src.nrm[i], src.nrm[i + 1], src.nrm[i + 2]]) : null;
      if (r) { dst.pos.push(r[0][0], r[0][1], r[0][2]); dst.nrm.push(r[1][0], r[1][1], r[1][2]); }
      else { dst.pos.push(src.pos[i], src.pos[i + 1], src.pos[i + 2]); dst.nrm.push(src.nrm[i], src.nrm[i + 1], src.nrm[i + 2]); }
    }
    for (i = 0; i < src.idx.length; i++) dst.idx.push(src.idx[i] + base);
    return dst;
  };
})();
