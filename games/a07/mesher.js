// a07 — implicit-surface modelling: smooth-blended primitives → surface-nets mesh.
// Everything the otter is made of is grown from this at load time (no model files).
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var Mesher = (A.Mesher = {});

  // ---------- primitives ----------
  // ellipsoid: {t:0, c:[x,y,z], r:[rx,ry,rz]}
  // round cone: {t:1, a:[..], b:[..], r1, r2, ys, zs}   (ys/zs: cross-section squash about the a-b axis line)
  // common: bone, k (blend radius), ws (weight softness), props {...}
  function prep(p) {
    if (p.t === 1) {
      var bax = p.b[0] - p.a[0], bay = p.b[1] - p.a[1], baz = p.b[2] - p.a[2];
      p.ys = p.ys || 1; p.zs = p.zs || 1;
      bay /= p.ys; baz /= p.zs;
      p._ba = [bax, bay, baz];
      p._l2 = bax * bax + bay * bay + baz * baz;
      p._rr = p.r1 - p.r2;
      p._a2 = p._l2 - p._rr * p._rr;
      p._il2 = 1 / p._l2;
    }
    if (p.k === undefined) p.k = 0.02;
    if (p.ws === undefined) p.ws = Math.max(p.k * 0.6, 0.004);
    return p;
  }

  function sdPrim(p, x, y, z) {
    if (p.t === 0) {
      var qx = x - p.c[0], qy = y - p.c[1], qz = z - p.c[2];
      var r = p.r;
      var ax = qx / r[0], ay = qy / r[1], az = qz / r[2];
      var k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      var bx = ax / r[0], by = ay / r[1], bz = az / r[2];
      var k1 = Math.sqrt(bx * bx + by * by + bz * bz);
      if (k1 < 1e-9) return -Math.min(r[0], r[1], r[2]);
      return k0 * (k0 - 1) / k1;
    }
    // round cone (iq)
    var pax = x - p.a[0], pay = (y - p.a[1]) / p.ys, paz = (z - p.a[2]) / p.zs;
    var ba = p._ba, l2 = p._l2, rr = p._rr, a2 = p._a2, il2 = p._il2;
    var yy = pax * ba[0] + pay * ba[1] + paz * ba[2];
    var zz = yy - l2;
    var vx = pax * l2 - ba[0] * yy, vy = pay * l2 - ba[1] * yy, vz = paz * l2 - ba[2] * yy;
    var x2 = vx * vx + vy * vy + vz * vz;
    var y2 = yy * yy * l2, z2 = zz * zz * l2;
    var kk = (rr > 0 ? 1 : (rr < 0 ? -1 : 0)) * rr * rr * x2;
    if ((zz > 0 ? 1 : -1) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - p.r2;
    if ((yy > 0 ? 1 : -1) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - p.r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - p.r1;
  }

  // Build an evaluator over a primitive list. Negative primitives (neg:true) carve.
  Mesher.field = function (prims) {
    for (var i = 0; i < prims.length; i++) prep(prims[i]);
    var n = prims.length;
    function sdf(x, y, z) {
      var d = 1e9;
      for (var i = 0; i < n; i++) {
        var p = prims[i];
        var di = sdPrim(p, x, y, z);
        if (p.neg) {
          // smooth subtraction
          var kk = p.k, h = Math.max(kk - Math.abs(-di - d), 0) / kk;
          d = Math.max(d, -di) + h * h * kk * 0.25;
        } else {
          var k = p.k, hh = Math.max(k - Math.abs(di - d), 0) / k;
          d = Math.min(d, di) - hh * hh * k * 0.25;
        }
      }
      return d;
    }
    return { sdf: sdf, prims: prims };
  };

  // ---------- surface nets over a uniform grid ----------
  // lo: min corner, cell: size, n: [nx,ny,nz] cells, keep(x,y,z): optional region predicate on cell centre
  Mesher.nets = function (field, lo, cell, n, keep) {
    var sdf = field.sdf;
    var nx = n[0] + 1, ny = n[1] + 1, nz = n[2] + 1;
    var vals = new Float32Array(nx * ny * nz);
    var B = 4, i, j, k;
    var halfDiag = cell * B * 0.87 * 1.6 + 0.012;
    for (var bk = 0; bk < nz; bk += B) for (var bj = 0; bj < ny; bj += B) for (var bi = 0; bi < nx; bi += B) {
      var ex = Math.min(B, nx - bi), ey = Math.min(B, ny - bj), ez = Math.min(B, nz - bk);
      var cx = lo[0] + cell * (bi + (ex - 1) * 0.5), cy = lo[1] + cell * (bj + (ey - 1) * 0.5), cz = lo[2] + cell * (bk + (ez - 1) * 0.5);
      var dc = sdf(cx, cy, cz);
      var far = Math.abs(dc) > halfDiag;
      for (k = 0; k < ez; k++) for (j = 0; j < ey; j++) for (i = 0; i < ex; i++) {
        var gi = (bi + i) + nx * ((bj + j) + ny * (bk + k));
        vals[gi] = far ? dc : sdf(lo[0] + cell * (bi + i), lo[1] + cell * (bj + j), lo[2] + cell * (bk + k));
      }
    }
    var cnx = n[0], cny = n[1], cnz = n[2];
    var vid = new Int32Array(cnx * cny * cnz);
    for (i = 0; i < vid.length; i++) vid[i] = -1;
    var pos = [];
    var cv = new Float32Array(8);
    var EA = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3], EB = [1, 3, 0, 2, 5, 7, 4, 6, 4, 5, 6, 7];
    // corner c: bit0=x, bit1=y, bit2=z
    for (k = 0; k < cnz; k++) for (j = 0; j < cny; j++) for (i = 0; i < cnx; i++) {
      var mask = 0;
      for (var c = 0; c < 8; c++) {
        var v = vals[(i + (c & 1)) + nx * ((j + ((c >> 1) & 1)) + ny * (k + ((c >> 2) & 1)))];
        cv[c] = v;
        if (v < 0) mask |= (1 << c);
      }
      if (mask === 0 || mask === 255) continue;
      var px = 0, py = 0, pz = 0, cnt = 0;
      for (var e = 0; e < 12; e++) {
        var a = EA[e], b = EB[e];
        var va = cv[a], vb = cv[b];
        if ((va < 0) === (vb < 0)) continue;
        var t = va / (va - vb);
        px += (a & 1) + t * ((b & 1) - (a & 1));
        py += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1));
        pz += ((a >> 2) & 1) + t * (((b >> 2) & 1) - ((a >> 2) & 1));
        cnt++;
      }
      var wx = lo[0] + cell * (i + px / cnt), wy = lo[1] + cell * (j + py / cnt), wz = lo[2] + cell * (k + pz / cnt);
      if (keep && !keep(wx, wy, wz)) continue;
      vid[i + cnx * (j + cny * k)] = pos.length / 3;
      pos.push(wx, wy, wz);
    }
    // quads
    var tris = [];
    function quad(a, b, c2, d) {
      if (a < 0 || b < 0 || c2 < 0 || d < 0) return;
      tris.push(a, b, c2, a, c2, d);
    }
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      var v0 = vals[i + nx * (j + ny * k)] < 0;
      // x edge
      if (i + 1 < nx && j > 0 && k > 0 && j < ny - 1 && k < nz - 1) {
        if (v0 !== (vals[(i + 1) + nx * (j + ny * k)] < 0)) {
          quad(vid[i + cnx * ((j - 1) + cny * (k - 1))], vid[i + cnx * (j + cny * (k - 1))], vid[i + cnx * (j + cny * k)], vid[i + cnx * ((j - 1) + cny * k)]);
        }
      }
      if (j + 1 < ny && i > 0 && k > 0 && i < nx - 1 && k < nz - 1) {
        if (v0 !== (vals[i + nx * ((j + 1) + ny * k)] < 0)) {
          quad(vid[(i - 1) + cnx * (j + cny * (k - 1))], vid[i + cnx * (j + cny * (k - 1))], vid[i + cnx * (j + cny * k)], vid[(i - 1) + cnx * (j + cny * k)]);
        }
      }
      if (k + 1 < nz && i > 0 && j > 0 && i < nx - 1 && j < ny - 1) {
        if (v0 !== (vals[i + nx * (j + ny * (k + 1))] < 0)) {
          quad(vid[(i - 1) + cnx * ((j - 1) + cny * k)], vid[i + cnx * ((j - 1) + cny * k)], vid[i + cnx * (j + cny * k)], vid[(i - 1) + cnx * (j + cny * k)]);
        }
      }
    }
    // project onto the true surface + gradient normals
    var nv = pos.length / 3;
    var P = new Float32Array(pos), N = new Float32Array(nv * 3);
    var eps = cell * 0.25;
    for (var q = 0; q < nv; q++) {
      var x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2], gx = 0, gy = 1, gz = 0;
      for (var it = 0; it < 3; it++) {
        var d = sdf(x, y, z);
        gx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
        gy = sdf(x, y + eps, z) - sdf(x, y - eps, z);
        gz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
        var gl2 = gx * gx + gy * gy + gz * gz;
        if (gl2 < 1e-16) break;
        if (it === 2) break;
        var sc = d * (2 * eps) / gl2;
        // limit step
        var st = Math.sqrt(gl2) * Math.abs(sc);
        if (st > cell) sc *= cell / st;
        x -= gx * sc; y -= gy * sc; z -= gz * sc;
      }
      var gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      P[q * 3] = x; P[q * 3 + 1] = y; P[q * 3 + 2] = z;
      N[q * 3] = gx / gl; N[q * 3 + 1] = gy / gl; N[q * 3 + 2] = gz / gl;
    }
    // fix winding against normals
    for (var ti = 0; ti < tris.length; ti += 3) {
      var a3 = tris[ti] * 3, b3 = tris[ti + 1] * 3, c3 = tris[ti + 2] * 3;
      var ux = P[b3] - P[a3], uy = P[b3 + 1] - P[a3 + 1], uz = P[b3 + 2] - P[a3 + 2];
      var wx2 = P[c3] - P[a3], wy2 = P[c3 + 1] - P[a3 + 1], wz2 = P[c3 + 2] - P[a3 + 2];
      var fx = uy * wz2 - uz * wy2, fy = uz * wx2 - ux * wz2, fz = ux * wy2 - uy * wx2;
      var dn = fx * (N[a3] + N[b3] + N[c3]) + fy * (N[a3 + 1] + N[b3 + 1] + N[c3 + 1]) + fz * (N[a3 + 2] + N[b3 + 2] + N[c3 + 2]);
      if (dn < 0) { var tmp = tris[ti + 1]; tris[ti + 1] = tris[ti + 2]; tris[ti + 2] = tmp; }
    }
    return { pos: P, nrm: N, tris: tris, nv: nv };
  };

  // per-vertex blend of primitive properties + bone weights (soft-min weights)
  // returns {bones:[i0,i1,i2], w:[..], props:{name:value}, flow:[x,y,z]}
  Mesher.blend = function (field, x, y, z, nBones, propNames) {
    var prims = field.prims, n = prims.length;
    var ds = Mesher._ds || (Mesher._ds = new Float64Array(256));
    var dmin = 1e9, i, nearest = prims[0], limb = 0;
    for (i = 0; i < n; i++) {
      if (prims[i].neg) { ds[i] = 1e9; continue; }
      ds[i] = sdPrim(prims[i], x, y, z);
      if (ds[i] < dmin) { dmin = ds[i]; nearest = prims[i]; }
    }
    var bw = Mesher._bw || (Mesher._bw = new Float64Array(64));
    for (i = 0; i < nBones; i++) bw[i] = 0;
    var props = {}, wsum = 0, fl = [0, 0, 0];
    for (var pn = 0; pn < propNames.length; pn++) props[propNames[pn]] = 0;
    for (i = 0; i < n; i++) {
      var p = prims[i];
      if (p.neg) continue;
      var w = Math.exp(-(ds[i] - dmin) / p.ws);
      if (w < 1e-4) continue;
      bw[p.bone] += w;
      // surface properties blend sharper than skin weights
      var w2 = Math.exp(-(ds[i] - dmin) / (p.ps || 0.004));
      wsum += w2;
      if (p.limb) limb += w2;
      for (pn = 0; pn < propNames.length; pn++) props[propNames[pn]] += w2 * (p.props[propNames[pn]] || 0);
      var f = p.flow;
      if (f) {
        var fx, fy, fz;
        if (f.radial) {
          fx = x - f.radial[0]; fy = y - f.radial[1]; fz = z - f.radial[2];
          var l = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1; fx /= l; fy /= l; fz /= l;
          if (f.add) { fx += f.add[0]; fy += f.add[1]; fz += f.add[2]; }
        } else { fx = f.v[0]; fy = f.v[1]; fz = f.v[2]; }
        fl[0] += w2 * fx; fl[1] += w2 * fy; fl[2] += w2 * fz;
      }
    }
    for (pn = 0; pn < propNames.length; pn++) props[propNames[pn]] /= wsum;
    return { bw: bw, props: props, flow: fl, nearest: nearest, limb: limb / wsum };
  };
  Mesher.top3 = function (bw, nBones) {
    var bi = [0, 0, 0], bv = [0, 0, 0];
    for (var i = 0; i < nBones; i++) {
      var v = bw[i];
      if (v > bv[0]) { bv[2] = bv[1]; bi[2] = bi[1]; bv[1] = bv[0]; bi[1] = bi[0]; bv[0] = v; bi[0] = i; }
      else if (v > bv[1]) { bv[2] = bv[1]; bi[2] = bi[1]; bv[1] = v; bi[1] = i; }
      else if (v > bv[2]) { bv[2] = v; bi[2] = i; }
    }
    var s = bv[0] + bv[1] + bv[2];
    return { bones: bi, w: [bv[0] / s, bv[1] / s, bv[2] / s] };
  };

  // simple parametric meshes -------------------------------------------------
  Mesher.sphere = function (r, seg, rings) {
    var pos = [], nrm = [], idx = [];
    for (var j = 0; j <= rings; j++) {
      var th = Math.PI * j / rings, st = Math.sin(th), ct = Math.cos(th);
      for (var i = 0; i <= seg; i++) {
        var ph = 2 * Math.PI * i / seg;
        var x = st * Math.cos(ph), y = ct, z = st * Math.sin(ph);
        pos.push(x * r, y * r, z * r); nrm.push(x, y, z);
      }
    }
    for (j = 0; j < rings; j++) for (i = 0; i < seg; i++) {
      var a = j * (seg + 1) + i, b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return { pos: pos, nrm: nrm, idx: idx };
  };
})();
