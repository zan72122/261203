// a08 — real food on a real plate: apple wedges, green grapes, blueberries.
// Bites are true holes: spheres subtracted in the fragment shader, the inside wall shaded as wet flesh.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, M, clamp, sat, lerp, smooth, damp, dampV, rng } = A8;
  const W = A8.W, S = A8.S;
  const MAXB = 10;

  const vs = `
attribute vec3 aPos, aNrm; attribute float aMat;
uniform mat4 uVP, uModel;
varying vec3 vOP, vN, vPos; varying float vMat;
void main(){
  vec4 wp = uModel*vec4(aPos,1.0);
  vOP = aPos; vN = mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz)*aNrm; vPos = wp.xyz; vMat = aMat;
  gl_Position = uVP*wp;
}`;
  const fs = S.light + S.noise + `
varying vec3 vOP, vN, vPos; varying float vMat;
uniform vec4 uBite[${MAXB}];
uniform float uKind, uSeed;
void main(){
  // bitten away? (slightly scalloped by tiny teeth)
  float inside = 0.0;
  for (int i=0;i<${MAXB};i++){
    vec3 d = vOP - uBite[i].xyz; float l = length(d);
    float r = uBite[i].w*(1.0 + 0.07*sin(atan(d.y,d.x)*7.0 + float(i)) + 0.06*sin(atan(d.z,d.x)*6.0));
    if (l < r) discard;
    inside = max(inside, smoothstep(r+0.22, r, l));
  }
  vec3 Vd = normalize(uCam - vPos);
  vec3 N = normalize(vN);
  bool back = dot(N,Vd) < 0.0;
  if (back) N = -N;
  vec3 base; float gloss = 0.3, shin = 40.0; vec3 thru = vec3(0.0); float wet = 0.0;
  if (uKind < 0.5) {             // apple wedge
    vec3 flesh = vec3(0.97,0.94,0.80)*(0.93+0.1*vnoise(vOP*9.0));
    flesh = mix(flesh, vec3(0.90,0.93,0.70), smoothstep(0.80,0.98,length(vOP)/2.3)*0.5);
    float streak = vnoise(vec3(atan(vOP.z,vOP.x)*9.0+uSeed, vOP.y*1.2, uSeed));
    vec3 skin = mix(vec3(0.72,0.06,0.07), vec3(0.88,0.50,0.16), smoothstep(0.55,0.9,streak)*0.8);
    skin = mix(skin, vec3(0.85,0.75,0.3), smoothstep(0.86,1.0,abs(vOP.y)/2.3)*0.7);
    skin *= 0.9 + 0.2*vnoise(vOP*30.0);
    bool isSkin = vMat < 0.5 && !back;
    base = isSkin ? skin : flesh;
    gloss = isSkin ? 0.55 : 0.12; shin = isSkin ? 60.0 : 14.0;
    wet = isSkin ? 0.0 : 0.35 + inside*0.4;
    thru = isSkin ? vec3(0.0) : vec3(0.9,0.85,0.6)*0.10;
    // seeds' hollow near the core on the cut faces
    if (vMat > 0.5 && vMat < 1.5) base = mix(base, vec3(0.80,0.74,0.55), smoothstep(0.75,0.35,length(vOP.xz)/2.3)*0.5);
  } else if (uKind < 1.5) {      // green grape
    if (vMat > 3.5) { base = vec3(0.35,0.27,0.14); gloss = 0.05; }
    else {
      vec3 skin = vec3(0.56,0.70,0.22)*(0.92+0.16*vnoise(vOP*5.0+uSeed));
      skin = mix(skin, vec3(0.70,0.78,0.42), 0.35*vnoise(vOP*2.2+uSeed));   // waxy bloom
      vec3 pulp = vec3(0.74,0.84,0.46);
      base = back ? pulp : mix(skin, pulp, inside*0.7);
      gloss = back ? 0.5 : 0.75; shin = back ? 30.0 : 90.0;
      thru = vec3(0.55,0.78,0.20)*0.55; wet = back ? 0.7 : inside*0.5;
    }
  } else {                       // blueberry
    float crown = smoothstep(0.80,0.93, vOP.y/0.62);
    float star = 0.5+0.5*cos(atan(vOP.z,vOP.x)*5.0);
    vec3 skin = vec3(0.06,0.09,0.26);
    float bloom = 0.35 + 0.5*vnoise(vOP*6.0+uSeed);
    base = mix(skin, vec3(0.38,0.46,0.68), bloom*0.55);
    base = mix(base, vec3(0.03,0.03,0.08), crown*(0.6+0.4*star));
    if (back) base = vec3(0.45,0.20,0.40);
    gloss = 0.18; shin = 30.0;
  }
  base = lin(base);
  vec3 Lv = uLampPos - vPos; float ld = length(Lv); vec3 L = Lv/ld; float att = lampAtt(ld);
  float sh = shadowAt(vPos + N*0.25, 0.005);
  float nl = dot(N,L), nm = dot(N,uMoonDir);
  vec3 Hh = normalize(L+Vd), Hm = normalize(uMoonDir+Vd);
  float fr = 0.04 + 0.96*pow(1.0-clamp(dot(N,Vd),0.0,1.0),5.0);
  float ao = back ? 0.62 : 1.0;
  vec3 col = uLampCol*att*sh*(base*clamp(nl,0.0,1.0)*ao + thru*clamp(0.6-nl,0.0,1.0) + (gloss+wet)*pow(max(dot(N,Hh),0.0),shin))
           + uMoonCol*(base*clamp(nm,0.0,1.0)*ao + thru*clamp(0.5-nm,0.0,1.0)*1.3 + (gloss+wet)*pow(max(dot(N,Hm),0.0),shin)*1.2)
           + base*hemi(N)*ao + uSkyCol*fr*(gloss+wet)*1.5;
  gl_FragColor = vec4(tone(col), 1.0);
}`;
  const dvs = `attribute vec3 aPos; uniform mat4 uVP, uModel; void main(){ gl_Position = uVP*uModel*vec4(aPos,1.0); }`;

  // ---- meshes (pos3 nrm3 mat1) ----
  function appleMesh() {
    // a wedge of an apple: skin patch + two flat cut faces. Local Y = core axis, +X = outward through the skin.
    const R = 2.3, HA = 0.42, v = [], idx = [];
    const NT = 14, NP = 8;
    const shape = (th) => R * (0.82 + 0.18 * Math.sin(th)) * (1 - 0.1 * Math.pow(Math.cos(th), 4)); // apple-ish profile
    const sp = (th, ph, rho) => { const rr = shape(th) * rho; return [rr * Math.sin(th) * Math.cos(ph), rr * Math.cos(th) * 1.02, rr * Math.sin(th) * Math.sin(ph)]; };
    const th0 = 0.18, th1 = Math.PI - 0.18;
    // skin
    let b = 0;
    for (let i = 0; i <= NT; i++) for (let j = 0; j <= NP; j++) {
      const th = lerp(th0, th1, i / NT), ph = lerp(-HA, HA, j / NP), p = sp(th, ph, 1), n = V.norm([p[0], p[1] * 0.9, p[2]]);
      v.push(p[0], p[1], p[2], n[0], n[1], n[2], 0);
    }
    for (let i = 0; i < NT; i++) for (let j = 0; j < NP; j++) { const a = b + i * (NP + 1) + j, c = a + NP + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    // cut faces
    for (const sgn of [-1, 1]) {
      b = v.length / 7;
      const ph = HA * sgn, NR = 5;
      for (let i = 0; i <= NT; i++) for (let k = 0; k <= NR; k++) {
        const th = lerp(th0, th1, i / NT), p = sp(th, ph, lerp(0.1, 1, k / NR));
        v.push(p[0], p[1], p[2], -Math.sin(HA), 0, sgn * Math.cos(HA), 1);
      }
      for (let i = 0; i < NT; i++) for (let k = 0; k < NR; k++) {
        const a = b + i * (NR + 1) + k, c = a + NR + 1;
        if (sgn > 0) idx.push(a, c, a + 1, a + 1, c, c + 1); else idx.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
    // core strip (inner edge) + end caps are small; close the core
    b = v.length / 7;
    for (let i = 0; i <= NT; i++) for (const sgn of [-1, 1]) {
      const th = lerp(th0, th1, i / NT), p = sp(th, HA * sgn, 0.1);
      v.push(p[0], p[1], p[2], -1, 0, 0, 1);
    }
    for (let i = 0; i < NT; i++) { const a = b + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    // top & bottom end caps (fans)
    for (const end of [0, 1]) {
      b = v.length / 7;
      const th = end ? th1 : th0, c = sp(th, 0, 0.5);
      v.push(c[0], c[1], c[2], 0, end ? -1 : 1, 0, 1);
      for (let j = 0; j <= NP; j++) { const p = sp(th, lerp(-HA, HA, j / NP), 1); v.push(p[0], p[1], p[2], 0, end ? -1 : 1, 0, 1); }
      const p0 = sp(th, HA, 0.1), p1 = sp(th, -HA, 0.1);
      v.push(p0[0], p0[1], p0[2], 0, end ? -1 : 1, 0, 1, p1[0], p1[1], p1[2], 0, end ? -1 : 1, 0, 1);
      for (let j = 1; j <= NP + 3; j++) idx.push(b, b + j, b + (j % (NP + 3)) + 1);
    }
    return { v: new Float32Array(v), idx: new Uint16Array(idx), half: 1.1, r: 2.0 };
  }
  function ballMesh(rx, ry, rz, stem) {
    const v = [], idx = [], NS = 20, NR = 14;
    for (let i = 0; i <= NR; i++) for (let j = 0; j <= NS; j++) {
      const th = (i / NR) * Math.PI, ph = (j / NS) * Math.PI * 2;
      const l = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const n = V.norm([l[0] / rx, l[1] / ry, l[2] / rz]);
      v.push(l[0] * rx, l[1] * ry, l[2] * rz, n[0], n[1], n[2], 2);
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) { const a = i * (NS + 1) + j, c = a + NS + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    if (stem) {
      const b = v.length / 7;
      for (let i = 0; i <= 3; i++) for (let j = 0; j < 6; j++) {
        const a = (j / 6) * Math.PI * 2, r = 0.09 - i * 0.012, y = ry - 0.05 + i * 0.16;
        v.push(Math.cos(a) * r + i * 0.03, y, Math.sin(a) * r, Math.cos(a), 0.2, Math.sin(a), 4);
      }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) { const a = b + i * 6 + j, c = b + (i + 1) * 6 + j, d = b + (i + 1) * 6 + ((j + 1) % 6), e = b + i * 6 + ((j + 1) % 6); idx.push(a, c, d, a, d, e); }
    }
    return { v: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  function Foods(G) {
    const gl = G.gl;
    this.G = G;
    this.prog = G.program(vs, fs, 'food');
    this.progD = G.program(dvs, S.depthFS, 'foodDepth');
    const mk = (m) => {
      const o = { n: m.idx.length };
      G.bindVAO(null);
      const vb = G.buffer(m.v), ib = G.buffer(m.idx, gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
      const lay = [{ name: 'aPos', size: 3, offset: 0 }, { name: 'aNrm', size: 3, offset: 12 }, { name: 'aMat', size: 1, offset: 24 }];
      o.vao = G.createVAO(); G.bindVAO(o.vao); G.attribs(this.prog, vb, lay, 28, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      o.vaoD = G.createVAO(); G.bindVAO(o.vaoD); G.attribs(this.progD, vb, lay, 28, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      G.bindVAO(null);
      return o;
    };
    this.mesh = { apple: mk(appleMesh()), grape: mk(ballMesh(1.02, 1.25, 1.02, true)), berry: mk(ballMesh(0.66, 0.6, 0.66, false)) };
    // kinds: radius (for holding / resting), bites needed
    this.kinds = {
      apple: { k: 0, r: 1.25, holdW: 1.0, bites: 7, biteR: 0.82, rest: 0.95 },
      grape: { k: 1, r: 1.1, holdW: 0.85, bites: 5, biteR: 0.62, rest: 1.02 },
      berry: { k: 2, r: 0.62, holdW: 0.42, bites: 1, biteR: 0.5, rest: 0.6 },
    };
    const D = W.dish, py = D.c[1] + 0.5 * (D.r / 6.6);
    const lay = [
      ['apple', [-2.0, 0.0], Q.mul(Q.axis([0, 1, 0], 0.6), Q.axis([0, 0, 1], Math.PI / 2 - 0.42))],
      ['apple', [1.6, -1.9], Q.mul(Q.axis([0, 1, 0], 2.5), Q.axis([0, 0, 1], Math.PI / 2 - 0.42))],
      ['grape', [2.5, 1.2], Q.axis([1, 0, 0.3], 1.2)],
      ['grape', [0.3, 2.3], Q.axis([0.2, 0, 1], 1.35)],
      ['berry', [-2.9, 2.4], Q.axis([1, 0, 0], 0.4)],
      ['berry', [-0.7, -2.9], Q.axis([0, 0, 1], 0.6)],
      ['berry', [3.4, -0.6], Q.axis([1, 0, 1], -0.5)],
    ];
    this.items = lay.map((L, i) => {
      const kd = this.kinds[L[0]];
      const home = [D.c[0] + L[1][0] * (D.r / 6.6), py + kd.rest, D.c[2] + L[1][1] * (D.r / 6.6)];
      return { id: i, kind: L[0], kd, home, homeQ: L[2], p: home.slice(), q: L[2], v: [0, 0, 0], state: 'dish', scale: 1, bites: new Float32Array(MAXB * 4), nb: 0, seed: i * 3.7 + 1, t: 0, wob: 0 };
    });
    for (const it of this.items) for (let i = 0; i < MAXB; i++) it.bites[i * 4] = 999;
    this.modelM = M.create();
  }
  Foods.prototype.refill = function () {
    for (const it of this.items) if (it.state === 'gone') {
      it.state = 'dish'; it.p = it.home.slice(); it.q = it.homeQ; it.scale = 1; it.nb = 0; it.v = [0, 0, 0];
      for (let i = 0; i < MAXB; i++) { it.bites[i * 4] = 999; it.bites[i * 4 + 3] = 0; }
    }
  };
  Foods.prototype.left = function () { return this.items.filter((i) => i.state === 'dish').length; };
  // add a bite at a world position
  Foods.prototype.bite = function (it, wp, r) {
    if (it.nb >= MAXB) return;
    const l = Q.rot(Q.conj(it.q), V.mul(V.sub(wp, it.p), 1 / it.scale));
    it.bites.set([l[0], l[1], l[2], r], it.nb * 4); it.nb++;
  };
  Foods.prototype.update = function (dt, time) {
    const rail = W.rail;
    for (const it of this.items) {
      it.t += dt;
      it.wob = Math.max(0, it.wob - dt * 2.5);
      if (it.state === 'fall') {
        it.v[1] -= 620 * dt;
        it.p = V.mad(it.p, it.v, dt);
        it.q = Q.norm(Q.mul(Q.axis([0.3, 0.1, 1], dt * 4), it.q));
        const floor = rail.y + it.kd.rest;
        if (it.p[1] < floor && it.v[1] < 0) {
          it.p[1] = floor;
          if (A8.audio) A8.audio.tap(Math.min(1, Math.abs(it.v[1]) / 120));
          it.v = [0, 0, 0]; it.state = 'home'; it.t = 0; it.from = it.p.slice(); it.fromQ = it.q;
        }
      } else if (it.state === 'home') {
        // one little hop back onto the plate
        const u = sat(it.t / 0.42), e = u * u * (3 - 2 * u);
        it.p = V.lerp(it.from, it.home, e); it.p[1] += Math.sin(u * Math.PI) * 2.2;
        it.q = Q.nlerp(it.fromQ, it.homeQ, e);
        if (u >= 1) { it.state = 'dish'; if (A8.audio) A8.audio.tap(0.25); }
      } else if (it.state === 'dish') {
        it.p = it.home.slice(); it.q = it.homeQ;
        if (it.wob > 0) it.p[1] += Math.abs(Math.sin(it.t * 14)) * 0.5 * it.wob;
      }
    }
  };
  Foods.prototype.setModel = function (p, it) {
    const m = M.fromQT(it.q, it.p, it.scale);
    this.G.um(p, 'uModel', m);
  };
  Foods.prototype.draw = function (fr) {
    const G = this.G, gl = G.gl, p = G.use(this.prog);
    fr.setLights(p); G.um(p, 'uVP', fr.VP);
    gl.disable(gl.CULL_FACE);
    for (const it of this.items) {
      if (it.state === 'gone' || it.scale < 0.02) continue;
      this.setModel(p, it);
      G.u4v(p, 'uBite', it.bites); G.u1(p, 'uKind', it.kd.k); G.u1(p, 'uSeed', it.seed);
      const m = this.mesh[it.kind];
      G.bindVAO(m.vao);
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    }
    G.bindVAO(null);
  };
  Foods.prototype.drawDepth = function (VP) {
    const G = this.G, gl = G.gl, p = G.use(this.progD);
    G.um(p, 'uVP', VP);
    for (const it of this.items) {
      if (it.state === 'gone' || it.state === 'dish' || it.scale < 0.05) continue;
      this.setModel(p, it);
      const m = this.mesh[it.kind];
      G.bindVAO(m.vaoD);
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    }
    G.bindVAO(null);
  };

  A8.Foods = Foods;
})();
