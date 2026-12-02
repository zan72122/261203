// a05 — raw WebGL1 helpers (no engine). Programs, buffers, instancing.
(function () {
  'use strict';
  var G = {};

  G.init = function (canvas) {
    var opts = { antialias: true, alpha: false, depth: true, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    var gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) return null;
    G.gl = gl;
    G.inst = gl.getExtension('ANGLE_instanced_arrays');
    G.uint = gl.getExtension('OES_element_index_uint');
    gl.getExtension('OES_standard_derivatives');
    return gl;
  };

  G.program = function (vsSrc, fsSrc, name) {
    var gl = G.gl;
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        var log = gl.getShaderInfoLog(s);
        console.error('shader compile error [' + name + ']', log);
        var lines = src.split('\n');
        var m = /ERROR: \d+:(\d+)/.exec(log || '');
        if (m) {
          var ln = parseInt(m[1], 10);
          console.error(lines.slice(Math.max(0, ln - 3), ln + 2).join('\n'));
        }
        throw new Error('shader ' + name);
      }
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('link error [' + name + ']', gl.getProgramInfoLog(p));
      throw new Error('link ' + name);
    }
    var prog = { p: p, u: {}, a: {}, name: name };
    var nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < nu; i++) {
      var info = gl.getActiveUniform(p, i);
      var nm = info.name.replace(/\[0\]$/, '');
      prog.u[nm] = gl.getUniformLocation(p, info.name);
    }
    var na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (var j = 0; j < na; j++) {
      var ai = gl.getActiveAttrib(p, j);
      prog.a[ai.name] = gl.getAttribLocation(p, ai.name);
    }
    return prog;
  };

  G.buffer = function (data, target, usage) {
    var gl = G.gl;
    var b = gl.createBuffer();
    target = target || gl.ARRAY_BUFFER;
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage || gl.STATIC_DRAW);
    return b;
  };

  // Bind interleaved attributes.
  // layout: [[name, size], ...]; stride computed (floats). divisor optional.
  G.bindAttribs = function (prog, buf, layout, divisor) {
    var gl = G.gl, stride = 0, i;
    for (i = 0; i < layout.length; i++) stride += layout[i][1];
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    var off = 0;
    for (i = 0; i < layout.length; i++) {
      var loc = prog.a[layout[i][0]];
      if (loc !== undefined && loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, layout[i][1], gl.FLOAT, false, stride * 4, off * 4);
        G.inst.vertexAttribDivisorANGLE(loc, divisor || 0);
      }
      off += layout[i][1];
    }
  };
  G.unbindAttribs = function (prog) {
    var gl = G.gl;
    for (var k in prog.a) {
      var loc = prog.a[k];
      if (loc >= 0) {
        G.inst.vertexAttribDivisorANGLE(loc, 0);
        gl.disableVertexAttribArray(loc);
      }
    }
  };

  G.texture = function (w, h, data, opts) {
    var gl = G.gl;
    opts = opts || {};
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    var wrap = opts.clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (opts.mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    return t;
  };

  // Tileable 4-channel value-noise texture (generated, no external resource).
  G.noiseTexture = function (size, seed) {
    var M = window.A05.M;
    var rnd = M.rng(seed || 7);
    var data = new Uint8Array(size * size * 4);
    for (var c = 0; c < 4; c++) {
      var oct = [4, 8, 16, 32, 64];
      var grids = [];
      for (var o = 0; o < oct.length; o++) {
        var n = oct[o], g = new Float32Array(n * n);
        for (var i = 0; i < n * n; i++) g[i] = rnd();
        grids.push(g);
      }
      for (var y = 0; y < size; y++) {
        for (var x = 0; x < size; x++) {
          var v = 0, amp = 0.5, tot = 0;
          for (var oo = 0; oo < oct.length; oo++) {
            var nn = oct[oo], gg = grids[oo];
            var fx = x / size * nn, fy = y / size * nn;
            var ix = Math.floor(fx), iy = Math.floor(fy);
            var tx = fx - ix, ty = fy - iy;
            tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
            var x1 = (ix + 1) % nn, y1 = (iy + 1) % nn;
            var a = gg[iy * nn + ix], b = gg[iy * nn + x1];
            var d = gg[y1 * nn + ix], e = gg[y1 * nn + x1];
            v += amp * (a + (b - a) * tx + ((d + (e - d) * tx) - (a + (b - a) * tx)) * ty);
            tot += amp;
            amp *= (c === 3 ? 0.75 : 0.5);
          }
          data[(y * size + x) * 4 + c] = Math.max(0, Math.min(255, Math.round(v / tot * 255)));
        }
      }
    }
    return G.texture(size, size, data, { mip: true });
  };

  window.A05.G = G;
})();
