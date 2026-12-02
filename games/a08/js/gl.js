// a08 — raw WebGL wrapper (WebGL2 preferred, WebGL1 + extensions fallback). No libraries.
(function () {
  'use strict';
  const A8 = (window.A8 = window.A8 || {});

  function initGL(canvas) {
    const opts = { antialias: true, alpha: false, depth: true, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false };
    let gl = canvas.getContext('webgl2', opts);
    let v2 = !!gl;
    if (!gl) gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    if (!gl) return null;
    const G = { gl, v2 };
    if (v2) {
      G.createVAO = () => gl.createVertexArray();
      G.bindVAO = (v) => gl.bindVertexArray(v);
      G.divisor = (loc, d) => gl.vertexAttribDivisor(loc, d);
      G.drawArraysInst = (mode, first, count, n) => gl.drawArraysInstanced(mode, first, count, n);
      G.drawElementsInst = (mode, count, type, off, n) => gl.drawElementsInstanced(mode, count, type, off, n);
      G.uintIndex = true;
      G.depthTex = true;
    } else {
      const ia = gl.getExtension('ANGLE_instanced_arrays');
      const va = gl.getExtension('OES_vertex_array_object');
      if (!ia || !va) return null;
      G.createVAO = () => va.createVertexArrayOES();
      G.bindVAO = (v) => va.bindVertexArrayOES(v);
      G.divisor = (loc, d) => ia.vertexAttribDivisorANGLE(loc, d);
      G.drawArraysInst = (mode, first, count, n) => ia.drawArraysInstancedANGLE(mode, first, count, n);
      G.drawElementsInst = (mode, count, type, off, n) => ia.drawElementsInstancedANGLE(mode, count, type, off, n);
      G.uintIndex = !!gl.getExtension('OES_element_index_uint');
      G.depthTex = !!gl.getExtension('WEBGL_depth_texture');
      gl.getExtension('OES_standard_derivatives');
    }
    G.msaa = gl.getParameter(gl.SAMPLES) > 1;

    // ---- programs ----
    G.program = function (vsSrc, fsSrc, name) {
      const mk = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          const log = gl.getShaderInfoLog(s);
          const lines = src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n');
          console.error('[a08] shader compile failed: ' + name + '\n' + log + '\n' + lines);
          throw new Error('shader ' + name + ': ' + log);
        }
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, mk(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(p, mk(gl.FRAGMENT_SHADER, 'precision highp float;\n' + fsSrc));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error('[a08] link failed: ' + name + '\n' + gl.getProgramInfoLog(p));
        throw new Error('link ' + name);
      }
      const prog = { p, name, a: {}, u: {} };
      const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
      for (let i = 0; i < na; i++) {
        const info = gl.getActiveAttrib(p, i);
        prog.a[info.name] = gl.getAttribLocation(p, info.name);
      }
      const nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < nu; i++) {
        const info = gl.getActiveUniform(p, i);
        const nm = info.name.replace(/\[0\]$/, '');
        prog.u[nm] = gl.getUniformLocation(p, info.name);
      }
      return prog;
    };
    let curProg = null;
    G.use = function (prog) {
      if (curProg !== prog) { gl.useProgram(prog.p); curProg = prog; }
      return prog;
    };
    // uniform setters that silently ignore missing names
    G.u1 = (pr, n, x) => { const l = pr.u[n]; if (l) gl.uniform1f(l, x); };
    G.u2 = (pr, n, x, y) => { const l = pr.u[n]; if (l) gl.uniform2f(l, x, y); };
    G.u3 = (pr, n, v) => { const l = pr.u[n]; if (l) gl.uniform3f(l, v[0], v[1], v[2]); };
    G.u4 = (pr, n, v) => { const l = pr.u[n]; if (l) gl.uniform4f(l, v[0], v[1], v[2], v[3]); };
    G.ui = (pr, n, x) => { const l = pr.u[n]; if (l) gl.uniform1i(l, x); };
    G.um = (pr, n, m) => { const l = pr.u[n]; if (l) gl.uniformMatrix4fv(l, false, m); };
    G.u4v = (pr, n, arr) => { const l = pr.u[n]; if (l) gl.uniform4fv(l, arr); };
    G.u3v = (pr, n, arr) => { const l = pr.u[n]; if (l) gl.uniform3fv(l, arr); };
    G.u1v = (pr, n, arr) => { const l = pr.u[n]; if (l) gl.uniform1fv(l, arr); };

    // ---- buffers / VAOs ----
    G.buffer = function (data, usage, target) {
      const b = gl.createBuffer();
      const t = target || gl.ARRAY_BUFFER;
      gl.bindBuffer(t, b);
      gl.bufferData(t, data, usage || gl.STATIC_DRAW);
      return b;
    };
    // layout: [{name, size, type, norm, offset}], stride in bytes
    G.attribs = function (prog, buf, layout, stride, divisor) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (const L of layout) {
        const loc = prog.a[L.name];
        if (loc === undefined || loc < 0) continue;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, L.size, L.type || gl.FLOAT, !!L.norm, stride, L.offset);
        G.divisor(loc, divisor || 0);
      }
    };

    // ---- textures / FBO ----
    G.texFromCanvas = function (cv, o) {
      o = o || {};
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, o.flip === false ? 0 : 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      const pot = (cv.width & (cv.width - 1)) === 0 && (cv.height & (cv.height - 1)) === 0;
      const mip = o.mip !== false && (v2 || pot);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const wrap = o.repeat && (v2 || pot) ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      return t;
    };
    G.fbo = function (w, h, o) {
      o = o || {};
      const f = { w, h };
      f.fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb);
      if (!o.depthOnly) {
        f.tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, f.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.tex, 0);
      }
      if (o.depth) {
        f.rb = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, f.rb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, f.rb);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return f;
    };
    G.freeFbo = function (f) {
      if (!f) return;
      gl.deleteFramebuffer(f.fb);
      if (f.tex) gl.deleteTexture(f.tex);
      if (f.rb) gl.deleteRenderbuffer(f.rb);
    };

    // fullscreen triangle
    const fsBuf = G.buffer(new Float32Array([-1, -1, 3, -1, -1, 3]));
    G.fsTri = function (prog) {
      G.bindVAO(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, fsBuf);
      const loc = prog.a.aPos;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      G.divisor(loc, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    return G;
  }

  A8.initGL = initGL;
})();
