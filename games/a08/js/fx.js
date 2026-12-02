// a08 — tiny overlay layer: crumbs / juice specks, and the wordless "carry it up here" hand hint.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, sat, smooth, rng } = A8;
  const MAXP = 200;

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
varying vec2 vQ; varying vec4 vCol;
void main(){
  float a = smoothstep(1.0, 0.55, length(vQ));
  gl_FragColor = vec4(vCol.rgb*vCol.a*a, vCol.a*a);
}`;
  // a textured card that pivots about an anchor (the fingertip)
  const hvs = `
attribute vec2 aQ;
uniform mat4 uVP; uniform vec3 uCamR, uCamU, uPos; uniform vec4 uCard;   // size, angle, anchor.xy
varying vec2 vUV;
void main(){
  vUV = aQ*0.5 + 0.5;
  vec2 o = (aQ - uCard.zw)*uCard.x*0.5;
  float c = cos(uCard.y), s = sin(uCard.y);
  o = vec2(o.x*c - o.y*s, o.x*s + o.y*c);
  gl_Position = uVP*vec4(uPos + uCamR*o.x + uCamU*o.y, 1.0);
}`;
  const hfs = `
varying vec2 vUV; uniform sampler2D uTex; uniform float uAlpha;
void main(){
  vec4 t = texture2D(uTex, vUV);
  float a = t.a*uAlpha;
  gl_FragColor = vec4(t.rgb*a, a);
}`;

  // a small pointing hand, drawn once (index finger up, tip at 50,8 of 128)
  function handCanvas() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const c = cv.getContext('2d');
    const rr = (x, y, w, h, r) => { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    const shape = () => {
      c.beginPath();
      rr(39, 6, 22, 74, 11);            // index finger
      rr(60, 46, 14, 34, 7);            // curled fingers
      rr(72, 50, 13, 32, 6.5);
      rr(83, 56, 12, 30, 6);
      rr(33, 60, 63, 58, 20);           // back of the hand
      c.moveTo(40, 86); c.ellipse(27, 74, 9.5, 18, -0.55, 0, Math.PI * 2);   // thumb
    };
    c.lineJoin = 'round';
    shape(); c.strokeStyle = 'rgba(20,28,48,0.55)'; c.lineWidth = 7; c.stroke();
    shape(); c.fillStyle = '#fffaf2'; c.fill('nonzero');
    c.strokeStyle = 'rgba(120,110,105,0.5)'; c.lineWidth = 1.6; c.lineCap = 'round';
    for (const x of [60.5, 73, 84]) { c.beginPath(); c.moveTo(x, 60); c.lineTo(x, 78); c.stroke(); }
    return cv;
  }

  function Fx(G) {
    const gl = G.gl;
    this.G = G;
    this.prog = G.program(vs, fs, 'fx');
    this.hprog = G.program(hvs, hfs, 'fxHand');
    this.parts = [];
    this.buf = new Float32Array(MAXP * 8);
    G.bindVAO(null);
    this.qb = G.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    this.ib = G.buffer(this.buf, gl.DYNAMIC_DRAW);
    this.vao = G.createVAO(); G.bindVAO(this.vao);
    G.attribs(this.prog, this.qb, [{ name: 'aQ', size: 2, offset: 0 }], 8, 0);
    G.attribs(this.prog, this.ib, [{ name: 'aPS', size: 4, offset: 0 }, { name: 'aCol', size: 4, offset: 16 }], 32, 1);
    this.hvao = G.createVAO(); G.bindVAO(this.hvao);
    G.attribs(this.hprog, this.qb, [{ name: 'aQ', size: 2, offset: 0 }], 8, 0);
    G.bindVAO(null);
    this.handTex = G.texFromCanvas(handCanvas(), {});
    this.rand = rng(555);
    this.hint = { on: 0, want: false, t: 0, from: [0, 0, 0], to: [0, 0, 0] };
  }
  Fx.prototype.burst = function (p, n, col, speed, size, grav) {
    const R = this.rand;
    for (let i = 0; i < n && this.parts.length < MAXP - 8; i++) {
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
  // where the hinting fingertip is in its loop (0..1): touch the food, carry it up to the mouth, let go
  Fx.prototype.hintPhase = function () { return (this.hint.t % 3.0) / 3.0; };
  Fx.prototype.draw = function (fr) {
    const G = this.G, gl = G.gl, b = this.buf;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    let n = 0;
    for (const p of this.parts) {
      if (n >= MAXP) break;
      b.set([p.p[0], p.p[1], p.p[2], p.size, p.col[0], p.col[1], p.col[2], sat(1.4 * (1 - p.life / p.max))], n * 8); n++;
    }
    if (n) {
      const p = G.use(this.prog);
      G.um(p, 'uVP', fr.VP); G.u3(p, 'uCamR', fr.camR); G.u3(p, 'uCamU', fr.camU);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.subarray(0, n * 8));
      G.bindVAO(this.vao);
      G.drawArraysInst(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    const h = this.hint;
    if (h.on > 0.01) {
      const cyc = this.hintPhase();
      const u = smooth(0.26, 0.8, cyc);
      const pos = V.lerp(h.from, h.to, u);
      pos[1] += Math.sin(u * Math.PI) * 2.6;
      const press = smooth(0.1, 0.18, cyc) * (1 - smooth(0.82, 0.9, cyc));       // finger down on the food
      const fade = h.on * smooth(0.0, 0.08, cyc) * (1 - smooth(0.9, 1.0, cyc));
      const lift = (1 - press) * 1.1;
      const p = G.use(this.hprog);
      G.um(p, 'uVP', fr.VP); G.u3(p, 'uCamR', fr.camR); G.u3(p, 'uCamU', fr.camU);
      G.u3(p, 'uPos', V.add(V.add(pos, V.mul(fr.camU, lift - 0.2)), V.mul(fr.camR, 0.25)));
      G.u4(p, 'uCard', [6.4 * (1 - press * 0.07), 0.3, -0.219, 0.875]);
      G.u1(p, 'uAlpha', 0.93 * fade);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.handTex); G.ui(p, 'uTex', 0);
      gl.disable(gl.DEPTH_TEST);
      G.bindVAO(this.hvao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.disable(gl.BLEND); gl.depthMask(true);
    G.bindVAO(null);
  };
  A8.Fx = Fx;
})();
