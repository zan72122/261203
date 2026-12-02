// a07 — raw WebGL1 helpers (no engine). Programs, buffers, textures, render targets.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var G = (A.G = {});
  var gl = null;

  G.init = function (canvas) {
    var opts = { alpha: false, antialias: false, depth: true, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
    gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) return null;
    G.gl = gl;
    G.extDeriv = gl.getExtension('OES_standard_derivatives');
    G.extUint = gl.getExtension('OES_element_index_uint');
    G.maxVU = gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS);
    return gl;
  };

  function compile(type, src, name) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(s);
      console.error('shader compile error [' + name + ']: ' + log);
      var lines = src.split('\n');
      var m = /ERROR: \d+:(\d+)/.exec(log || '');
      if (m) {
        var ln = parseInt(m[1], 10);
        for (var i = Math.max(0, ln - 3); i < Math.min(lines.length, ln + 2); i++) console.error((i + 1) + ': ' + lines[i]);
      }
      throw new Error('shader ' + name);
    }
    return s;
  }

  // returns {prog, u:{name:loc}, a:{name:loc}}
  G.program = function (name, vs, fs, attribs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs, name + '.vs'));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, 'precision highp float;\n' + fs, name + '.fs'));
    if (attribs) for (var i = 0; i < attribs.length; i++) gl.bindAttribLocation(p, i, attribs[i]);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('link error [' + name + ']: ' + gl.getProgramInfoLog(p));
      throw new Error('link ' + name);
    }
    var o = { prog: p, u: {}, a: {}, name: name };
    var nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var k = 0; k < nu; k++) {
      var info = gl.getActiveUniform(p, k);
      var nm = info.name.replace(/\[0\]$/, '');
      o.u[nm] = gl.getUniformLocation(p, info.name);
    }
    var na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (var j = 0; j < na; j++) {
      var ai = gl.getActiveAttrib(p, j);
      o.a[ai.name] = gl.getAttribLocation(p, ai.name);
    }
    return o;
  };

  G.buffer = function (data, target, usage) {
    var b = gl.createBuffer();
    target = target || gl.ARRAY_BUFFER;
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage || gl.STATIC_DRAW);
    return b;
  };

  // mesh: {attrs:{name:{data:Float32Array,size:n}}, index:Uint16Array|Uint32Array}
  G.mesh = function (attrs, index, dynamic) {
    var m = { attrs: {}, count: 0, indexed: false };
    for (var k in attrs) {
      var at = attrs[k];
      m.attrs[k] = { buf: G.buffer(at.data, gl.ARRAY_BUFFER, dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW), size: at.size };
      if (!index) m.count = at.data.length / at.size;
    }
    if (index) {
      m.ibuf = G.buffer(index, gl.ELEMENT_ARRAY_BUFFER);
      m.count = index.length;
      m.indexed = true;
      m.itype = (index instanceof Uint32Array) ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    }
    return m;
  };

  var enabled = [];
  G.bindMesh = function (prog, mesh) {
    var want = [];
    for (var name in prog.a) {
      var loc = prog.a[name];
      if (loc < 0) continue;
      var at = mesh.attrs[name];
      if (!at) { gl.disableVertexAttribArray(loc); gl.vertexAttrib4f(loc, 0, 0, 0, 0); continue; }
      gl.bindBuffer(gl.ARRAY_BUFFER, at.buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, at.size, gl.FLOAT, false, 0, 0);
      want[loc] = true;
    }
    for (var i = 0; i < enabled.length; i++) if (enabled[i] && !want[i]) gl.disableVertexAttribArray(i);
    enabled = want;
    if (mesh.indexed) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibuf);
  };
  G.drawMesh = function (mesh, mode) {
    if (mesh.indexed) gl.drawElements(mode === undefined ? gl.TRIANGLES : mode, mesh.count, mesh.itype, 0);
    else gl.drawArrays(mode === undefined ? gl.TRIANGLES : mode, 0, mesh.count);
  };
  G.draw = function (prog, mesh, mode) { G.bindMesh(prog, mesh); G.drawMesh(mesh, mode); };

  G.texture = function (w, h, data, o) {
    o = o || {};
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    var fmt = o.format || gl.RGBA;
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, fmt, gl.UNSIGNED_BYTE, data || null);
    var wrap = o.clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, o.nearest ? gl.NEAREST : gl.LINEAR);
    if (o.mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.nearest ? gl.NEAREST : gl.LINEAR);
    }
    return t;
  };

  // colour render target with optional depth renderbuffer
  G.target = function (w, h, depth, o) {
    var t = { w: w, h: h };
    t.tex = G.texture(w, h, null, o || { clamp: true });
    t.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (depth) {
      t.rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.rb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return t;
  };
  G.freeTarget = function (t) {
    if (!t) return;
    gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); if (t.rb) gl.deleteRenderbuffer(t.rb);
  };
  G.bindTarget = function (t, cw, ch) {
    if (t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, t.w, t.h); }
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch); }
  };

  G.tex = function (unit, tex, loc) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (loc) gl.uniform1i(loc, unit);
  };

  // full-screen triangle
  G.fsTri = function () {
    if (!G._fs) G._fs = G.mesh({ aPos: { data: new Float32Array([-1, -1, 3, -1, -1, 3]), size: 2 } });
    return G._fs;
  };
})();
