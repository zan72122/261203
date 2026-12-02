// a07 — math helpers (no libraries). Column-major 4x4 matrices, plain-array vec3.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});

  var V = {
    add: function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    sub: function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    scale: function (a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
    addS: function (a, b, s) { return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]; },
    dot: function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross: function (a, b) {
      return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    },
    len: function (a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); },
    dist: function (a, b) {
      var x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2];
      return Math.sqrt(x * x + y * y + z * z);
    },
    norm: function (a) {
      var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
      if (l < 1e-9) return [0, 1, 0];
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    lerp: function (a, b, t) {
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    },
    copy: function (a) { return [a[0], a[1], a[2]]; },
    // rotate v around unit axis k by angle
    rot: function (v, k, ang) {
      var c = Math.cos(ang), s = Math.sin(ang);
      var d = V.dot(k, v), cr = V.cross(k, v);
      return [
        v[0] * c + cr[0] * s + k[0] * d * (1 - c),
        v[1] * c + cr[1] * s + k[1] * d * (1 - c),
        v[2] * c + cr[2] * s + k[2] * d * (1 - c)
      ];
    },
    // remove component of a along unit n, normalise (fallback if degenerate)
    orth: function (a, n, fallback) {
      var d = V.dot(a, n);
      var r = [a[0] - n[0] * d, a[1] - n[1] * d, a[2] - n[2] * d];
      var l = V.len(r);
      if (l < 1e-5) {
        if (fallback) return V.orth(fallback, n, null);
        var t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        return V.orth(t, n, null);
      }
      return [r[0] / l, r[1] / l, r[2] / l];
    }
  };

  var M = {
    ident: function () {
      var m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m;
    },
    // basis vectors as columns + translation
    basis: function (x, y, z, p) {
      var m = new Float32Array(16);
      m[0] = x[0]; m[1] = x[1]; m[2] = x[2];
      m[4] = y[0]; m[5] = y[1]; m[6] = y[2];
      m[8] = z[0]; m[9] = z[1]; m[10] = z[2];
      m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; m[15] = 1;
      return m;
    },
    mul: function (a, b) {
      var o = new Float32Array(16);
      for (var c = 0; c < 4; c++) {
        var b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return o;
    },
    // inverse of a rigid/affine matrix (general 3x3 inverse + translation)
    invAffine: function (m) {
      var a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
      var A_ = e * i - f * h, B_ = -(d * i - f * g), C_ = d * h - e * g;
      var det = a * A_ + b * B_ + c * C_;
      var id = 1 / det;
      var o = new Float32Array(16);
      o[0] = A_ * id; o[4] = -(b * i - c * h) * id; o[8] = (b * f - c * e) * id;
      o[1] = B_ * id; o[5] = (a * i - c * g) * id; o[9] = -(a * f - c * d) * id;
      o[2] = C_ * id; o[6] = -(a * h - b * g) * id; o[10] = (a * e - b * d) * id;
      var tx = m[12], ty = m[13], tz = m[14];
      o[12] = -(o[0] * tx + o[4] * ty + o[8] * tz);
      o[13] = -(o[1] * tx + o[5] * ty + o[9] * tz);
      o[14] = -(o[2] * tx + o[6] * ty + o[10] * tz);
      o[15] = 1;
      return o;
    },
    persp: function (fovy, aspect, near, far) {
      var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      var o = new Float32Array(16);
      o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf;
      return o;
    },
    ortho: function (l, r, b, t, n, f) {
      var o = new Float32Array(16);
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
      return o;
    },
    lookAt: function (eye, at, up) {
      var z = V.norm(V.sub(eye, at));
      var x = V.norm(V.cross(up, z));
      var y = V.cross(z, x);
      var o = new Float32Array(16);
      o[0] = x[0]; o[4] = x[1]; o[8] = x[2];
      o[1] = y[0]; o[5] = y[1]; o[9] = y[2];
      o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
      o[12] = -V.dot(x, eye); o[13] = -V.dot(y, eye); o[14] = -V.dot(z, eye); o[15] = 1;
      return o;
    },
    tp: function (m, p) { // transform point
      return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
      ];
    },
    td: function (m, p) { // transform direction
      return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2]
      ];
    },
    // project to clip → ndc
    proj: function (m, p) {
      var x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
      var y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
      var z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
      var w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      return [x / w, y / w, z / w, w];
    },
    trans: function (x, y, z) { var m = M.ident(); m[12] = x; m[13] = y; m[14] = z; return m; },
    scl: function (x, y, z) { var m = M.ident(); m[0] = x; m[5] = y; m[10] = z; return m; },
    rotY: function (a) {
      var m = M.ident(), c = Math.cos(a), s = Math.sin(a);
      m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m;
    },
    rotX: function (a) {
      var m = M.ident(), c = Math.cos(a), s = Math.sin(a);
      m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m;
    },
    rotZ: function (a) {
      var m = M.ident(), c = Math.cos(a), s = Math.sin(a);
      m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m;
    }
  };

  // deterministic RNG
  function RNG(seed) {
    var s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function sat(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { var t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  function ease(t) { t = sat(t); return t * t * (3 - 2 * t); }
  // critically damped spring toward target; state {x,v}
  function spring(st, target, omega, dt) {
    var f = 1 + 2 * dt * omega, oo = omega * omega, hoo = dt * oo, hhoo = dt * hoo;
    var detInv = 1 / (f + hhoo);
    var detX = f * st.x + dt * st.v + hhoo * target;
    var detV = st.v + hoo * (target - st.x);
    st.x = detX * detInv; st.v = detV * detInv;
    return st.x;
  }
  // exponential approach
  function damp(a, b, rate, dt) { return a + (b - a) * (1 - Math.exp(-rate * dt)); }
  function dampV(a, b, rate, dt) {
    var k = 1 - Math.exp(-rate * dt);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }

  // 1D smooth value noise (for idle motion)
  function hash1(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function noise1(x) {
    var i = Math.floor(x), f = x - i; f = f * f * (3 - 2 * f);
    return mix(hash1(i), hash1(i + 1), f) * 2 - 1;
  }

  // 3D value noise + fbm (geometry displacement, patterns)
  function hash3(x, y, z) { var s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, y, z) {
    var ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    var fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    var a = hash3(ix, iy, iz), b = hash3(ix + 1, iy, iz), c = hash3(ix, iy + 1, iz), d = hash3(ix + 1, iy + 1, iz);
    var e = hash3(ix, iy, iz + 1), f = hash3(ix + 1, iy, iz + 1), g = hash3(ix, iy + 1, iz + 1), h = hash3(ix + 1, iy + 1, iz + 1);
    return mix(mix(mix(a, b, fx), mix(c, d, fx), fy), mix(mix(e, f, fx), mix(g, h, fx), fy), fz);
  }
  function fbm3(x, y, z, oct) {
    var s = 0, a = 0.5, t = 0;
    for (var i = 0; i < (oct || 4); i++) { s += a * vnoise(x, y, z); t += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
    return s / t;
  }
  A.vnoise = vnoise; A.fbm3 = fbm3; A.hash3 = hash3;

  A.V = V; A.M = M; A.RNG = RNG;
  A.clamp = clamp; A.sat = sat; A.mix = mix; A.smooth = smooth; A.ease = ease;
  A.spring = spring; A.damp = damp; A.dampV = dampV; A.noise1 = noise1; A.hash1 = hash1;
})();
