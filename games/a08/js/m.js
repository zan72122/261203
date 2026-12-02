// a08 — tiny math kit (vec3 / quat / mat4 / springs / noise). No dependencies.
(function () {
  'use strict';
  const A8 = (window.A8 = window.A8 || {});

  // ---------- vec3 (plain arrays) ----------
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    norm: (a) => {
      const l = Math.hypot(a[0], a[1], a[2]);
      return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [1, 0, 0];
    },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    neg: (a) => [-a[0], -a[1], -a[2]],
    // remove component along n (n unit) and normalise
    tangent: (a, n) => {
      const d = a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
      return V.norm([a[0] - n[0] * d, a[1] - n[1] * d, a[2] - n[2] * d]);
    },
  };

  // ---------- quat [x,y,z,w] ----------
  const Q = {
    id: () => [0, 0, 0, 1],
    axis: (ax, ang) => {
      const a = V.norm(ax), s = Math.sin(ang / 2);
      return [a[0] * s, a[1] * s, a[2] * s, Math.cos(ang / 2)];
    },
    mul: (a, b) => [
      a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
      a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
      a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
    ],
    conj: (a) => [-a[0], -a[1], -a[2], a[3]],
    rot: (q, v) => {
      const x = q[0], y = q[1], z = q[2], w = q[3];
      const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
      return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
    },
    norm: (q) => {
      const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
    },
    nlerp: (a, b, t) => {
      const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
      const s = d < 0 ? -1 : 1;
      return Q.norm([
        a[0] + (b[0] * s - a[0]) * t, a[1] + (b[1] * s - a[1]) * t,
        a[2] + (b[2] * s - a[2]) * t, a[3] + (b[3] * s - a[3]) * t,
      ]);
    },
    // yaw (about Y), pitch (about Z: +x tips up toward +y), roll (about X)
    euler: (yaw, pitch, roll) => Q.mul(Q.mul(Q.axis([0, 1, 0], yaw), Q.axis([0, 0, 1], pitch)), Q.axis([1, 0, 0], roll || 0)),
    // orthonormal basis: x axis along d, y as close to up as possible
    basis: (d, up) => {
      const x = V.norm(d);
      let z = V.cross(x, up);
      if (V.len(z) < 1e-5) z = V.cross(x, [0.123, 0.9, 0.37]);
      z = V.norm(z);
      const y = V.cross(z, x);
      return Q.fromAxes(x, y, z);
    },
    fromAxes: (x, y, z) => {
      const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2];
      const tr = m00 + m11 + m22;
      let q;
      if (tr > 0) {
        const s = Math.sqrt(tr + 1) * 2;
        q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
      } else if (m00 > m11 && m00 > m22) {
        const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
        q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
      } else if (m11 > m22) {
        const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
        q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
      } else {
        const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
        q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
      }
      return Q.norm(q);
    },
    // shortest rotation taking unit a to unit b
    between: (a, b) => {
      const d = V.dot(a, b);
      if (d > 0.99999) return [0, 0, 0, 1];
      if (d < -0.99999) {
        let ax = V.cross(a, [0, 1, 0]);
        if (V.len(ax) < 1e-4) ax = V.cross(a, [1, 0, 0]);
        return Q.axis(ax, Math.PI);
      }
      const c = V.cross(a, b);
      return Q.norm([c[0], c[1], c[2], 1 + d]);
    },
  };

  // ---------- mat4 (column-major Float32Array) ----------
  const M = {
    create: () => {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    perspective: (fovy, aspect, near, far) => {
      const f = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
      m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far); m[11] = -1;
      m[14] = (2 * far * near) / (near - far);
      return m;
    },
    ortho: (l, r, b, t, n, f) => {
      const m = new Float32Array(16);
      m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
      m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); m[15] = 1;
      return m;
    },
    lookAt: (eye, at, up) => {
      const z = V.norm(V.sub(eye, at)), x = V.norm(V.cross(up, z)), y = V.cross(z, x);
      const m = new Float32Array(16);
      m[0] = x[0]; m[4] = x[1]; m[8] = x[2]; m[12] = -V.dot(x, eye);
      m[1] = y[0]; m[5] = y[1]; m[9] = y[2]; m[13] = -V.dot(y, eye);
      m[2] = z[0]; m[6] = z[1]; m[10] = z[2]; m[14] = -V.dot(z, eye);
      m[15] = 1;
      return m;
    },
    mul: (a, b) => {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++)
        for (let r = 0; r < 4; r++)
          o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return o;
    },
    fromQT: (q, t, s) => {
      const x = q[0], y = q[1], z = q[2], w = q[3], m = new Float32Array(16);
      const sx = s === undefined ? 1 : (s.length ? s[0] : s), sy = s === undefined ? 1 : (s.length ? s[1] : s), sz = s === undefined ? 1 : (s.length ? s[2] : s);
      m[0] = (1 - 2 * (y * y + z * z)) * sx; m[1] = 2 * (x * y + z * w) * sx; m[2] = 2 * (x * z - y * w) * sx;
      m[4] = 2 * (x * y - z * w) * sy; m[5] = (1 - 2 * (x * x + z * z)) * sy; m[6] = 2 * (y * z + x * w) * sy;
      m[8] = 2 * (x * z + y * w) * sz; m[9] = 2 * (y * z - x * w) * sz; m[10] = (1 - 2 * (x * x + y * y)) * sz;
      m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1;
      return m;
    },
    point: (m, p) => [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ],
    dir: (m, p) => [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
    ],
    // project to clip → NDC (returns [x,y,z,w])
    project: (m, p) => {
      const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
      const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
      const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14];
      const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      return [x / w, y / w, z / w, w];
    },
    invert: (a) => {
      const o = new Float32Array(16);
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
      const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
      const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
      const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
      const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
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
    },
  };

  // ---------- scalar helpers ----------
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  // frame-rate independent exponential approach
  const damp = (cur, tgt, lambda, dt) => cur + (tgt - cur) * (1 - Math.exp(-lambda * dt));
  const dampV = (cur, tgt, lambda, dt) => {
    const k = 1 - Math.exp(-lambda * dt);
    return [cur[0] + (tgt[0] - cur[0]) * k, cur[1] + (tgt[1] - cur[1]) * k, cur[2] + (tgt[2] - cur[2]) * k];
  };
  const dampQ = (cur, tgt, lambda, dt) => Q.nlerp(cur, tgt, 1 - Math.exp(-lambda * dt));

  // damped spring (value + velocity), semi-implicit
  function Spring(x, freq, zeta) {
    this.x = x; this.v = 0; this.f = freq; this.z = zeta === undefined ? 1 : zeta;
  }
  Spring.prototype.step = function (target, dt) {
    const w = this.f * 2 * Math.PI;
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-2 * this.z * w * this.v - w * w * (this.x - target)) * h;
      this.x += this.v * h;
    }
    return this.x;
  };

  // ---------- deterministic random + value noise ----------
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash3(x, y, z) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647 - 1274126177 + 1);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function noise3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let xf = x - xi, yf = y - yi, zf = z - zi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
    const c = (a, b, d) => hash3(xi + a, yi + b, zi + d);
    const x00 = lerp(c(0, 0, 0), c(1, 0, 0), xf), x10 = lerp(c(0, 1, 0), c(1, 1, 0), xf);
    const x01 = lerp(c(0, 0, 1), c(1, 0, 1), xf), x11 = lerp(c(0, 1, 1), c(1, 1, 1), xf);
    return lerp(lerp(x00, x10, yf), lerp(x01, x11, yf), zf);
  }
  function fbm3(x, y, z, oct) {
    let a = 0.5, s = 0, n = 0;
    for (let i = 0; i < (oct || 4); i++) {
      s += a * noise3(x, y, z); n += a;
      x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; z = z * 2.03 + 7.1; a *= 0.5;
    }
    return s / n;
  }
  // smooth 1D noise of time, range -1..1
  function wob(t, seed) {
    return noise3(t, seed * 17.13, seed * 3.7) * 2 - 1;
  }

  // Catmull-Rom on arrays of numbers
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }

  Object.assign(A8, { V, Q, M, clamp, sat, lerp, smooth, damp, dampV, dampQ, Spring, rng, hash3, noise3, fbm3, wob, catmull });
})();
