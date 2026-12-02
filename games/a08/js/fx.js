// a08 — tiny particle layer: crumbs, juice drops, drifting pollen, and the wordless finger hint.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, clamp, sat, lerp, smooth, rng } = A8;
  const MAXP = 256;

  const vs = `
attribute vec2 aQ;
attribute vec4 aPS;   // xyz, size
attribute vec4 aCol;
uniform mat4 uVP; uniform vec3 uCamR, uCamU;
varying vec2 vQ; varying vec4 vCol;
void main(){
  vQ = aQ; vCol = aCol;
  vec3 wp = aPS.xyz + (uCamR*aQ.x + uCamU*aQ.y)*aPS.w;
  gl_Position = uVP*vec4(wp,1.0);
}`;
  const fs = `
varying vec2 vQ; varying vec4 vCol; uniform float uSoft;
void main(){
  float r = length(vQ);
  float a = smoothstep(1.0, uSoft, r);
  gl_FragColor = vec4(vCol.rgb*vCol.a*a, vCol.a*a);
}`;

  function Fx(G) {
    const gl = G.gl;
    this.G = G;
    this.prog = G.program(vs, fs, 'fx');
    this.parts = [];
    this.buf = new Float32Array(MAXP * 8);
    G.bindVAO(null);
    this.qb = G.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    this.ib = G.buffer(this.buf, gl.DYNAMIC_DRAW);
    this.vao = G.createVAO(); G.bindVAO(this.vao);
    G.attribs(this.prog, this.qb, [{ name: 'aQ', size: 2, offset: 0 }], 8, 0);
    G.attribs(this.prog, this.ib, [{ name: 'aPS', size: 4, offset: 0 }, { name: 'aCol', size: 4, offset: 16 }], 32, 1);
    G.bindVAO(null);
    this.rand = rng(555);
    this.hint = { on: 0, t: 0, from: [0, 0, 0], to: [0, 0, 0] };
    this.glow = [];   // soft additive discs rebuilt every frame
  }
  Fx.prototype.burst = function (p, n, col, speed, size, grav) {
    const R = this.rand;
    for (let i = 0; i < n && this.parts.length < 180; i++) {
      const d = V.norm([R() - 0.5, R() * 0.8 + 0.1, R() - 0.3]);
      this.parts.push({ p: p.slice(), v: V.mul(d, speed * (0.4 + R() * 0.8)), life: 0, max: 0.5 + R() * 0.6, size: size * (0.6 + R() * 0.8), col, grav: grav === undefined ? 500 : grav });
    }
  };
  Fx.prototype.update = function (dt) {
    for (const p of this.parts) {
      p.life += dt; p.v[1] -= p.grav * dt;
      p.v = V.mul(p.v, 1 - 1.5 * dt);
      p.p = V.mad(p.p, p.v, dt);
    }
    this.parts = this.parts.filter((p) => p.life < p.max);
    const h = this.hint;
    h.on = A8.damp(h.on, h.want ? 1 : 0, 5, dt);
    if (h.on > 0.01) h.t += dt; else h.t = 0;
  };
  Fx.prototype.draw = function (fr) {
    const G = this.G, gl = G.gl, b = this.buf;
    let n = 0;
    const put = (p, size, c, a) => { if (n >= MAXP) return; b.set([p[0], p[1], p[2], size, c[0], c[1], c[2], a], n * 8); n++; };
    for (const p of this.parts) put(p.p, p.size, p.col, sat(1.4 * (1 - p.life / p.max)));
    const nSolid = n;
    // finger hint: a pale fingertip that presses the food and carries it up to the glider, again and again
    const h = this.hint;
    if (h.on > 0.01) {
      const cyc = (h.t % 2.6) / 2.6;
      const u = smooth(0.12, 0.8, cyc);
      const p = V.lerp(h.from, h.to, u);
      p[1] += Math.sin(u * Math.PI) * 3.2;
      p[2] += 1.2;
      const fade = h.on * smooth(0.0, 0.1, cyc) * (1 - smooth(0.86, 1.0, cyc));
      const press = 1 - 0.18 * smooth(0.0, 0.1, cyc) * (1 - smooth(0.1, 0.2, cyc));
      const down = V.add(V.mul(fr.camU, -1), V.mul(fr.camR, 0.35));
      const c = [1.0, 0.93, 0.84];
      put(V.mad(p, down, 0.2), 0.95 * press, c, 0.55 * fade);          // fingertip
      put(V.mad(p, down, 1.3), 1.0, c, 0.5 * fade);
      put(V.mad(p, down, 2.5), 1.05, c, 0.45 * fade);
      put(V.mad(p, down, 3.7), 1.1, c, 0.36 * fade);
      put(V.mad(p, down, 5.0), 1.15, c, 0.22 * fade);
      // faint trail of where it is going
      for (let i = 1; i <= 5; i++) {
        const uu = sat(u + i * 0.07), q = V.lerp(h.from, h.to, uu);
        q[1] += Math.sin(uu * Math.PI) * 3.2; q[2] += 1.2;
        put(q, 0.22, [1, 0.95, 0.8], 0.35 * fade * (1 - i / 6));
      }
    }
    if (!n) return;
    const p = G.use(this.prog);
    G.um(p, 'uVP', fr.VP); G.u3(p, 'uCamR', fr.camR); G.u3(p, 'uCamU', fr.camU);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.subarray(0, n * 8));
    G.bindVAO(this.vao);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (nSolid) { G.u1(p, 'uSoft', 0.55); G.drawArraysInst(gl.TRIANGLE_STRIP, 0, 4, nSolid); }
    if (n > nSolid) {
      // hint discs live in a second range of the same buffer
      gl.disable(gl.DEPTH_TEST);
      G.u1(p, 'uSoft', 0.25);
      for (const L of ['aPS', 'aCol']) { /* offsets set below */ }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
      gl.vertexAttribPointer(p.a.aPS, 4, gl.FLOAT, false, 32, nSolid * 32);
      gl.vertexAttribPointer(p.a.aCol, 4, gl.FLOAT, false, 32, nSolid * 32 + 16);
      G.drawArraysInst(gl.TRIANGLE_STRIP, 0, 4, n - nSolid);
      gl.vertexAttribPointer(p.a.aPS, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(p.a.aCol, 4, gl.FLOAT, false, 32, 16);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.disable(gl.BLEND); gl.depthMask(true);
    G.bindVAO(null);
  };
  A8.Fx = Fx;
})();
