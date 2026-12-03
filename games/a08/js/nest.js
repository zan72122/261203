// a08 — the glider's home: a gum trunk with a nest hollow just behind the perch limb, the leafy spray it
// gathers from, and the leaves themselves (growing on the spray, carried in the tail, laid in the nest).
// Same hand-written bark and leaf shaders as the rest of the garden; nothing is loaded.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, clamp, sat, lerp, smooth, damp, rng } = A8;
  const W = A8.W, S = A8.S;
  const UP = [0, 1, 0];

  // ---------------- layout (cm) ----------------
  const N = (W.nest = { zc: -13.2, R0: 8.6, yh: 14.6, a: 4.3, b: 4.6, n: V.norm([0.27, 0, 0.963]), xStand: -12.2, full: 5, max: 8 });
  N.t = V.norm(V.cross(UP, N.n));                       // across the opening, toward the viewer's right
  N.axisX = (y) => -15.2 - 0.022 * (y - N.yh);          // the trunk leans a touch
  N.rad = (y, ang) => N.R0 * (1 + 0.035 * Math.sin(2 * ang + y * 0.045 + 1.3) + 0.02 * Math.sin(3 * ang - y * 0.09));
  N.surf = (y, ang) => { const r = N.rad(y, ang); return [N.axisX(y) + r * Math.sin(ang), y, N.zc + r * Math.cos(ang)]; };
  N.c = N.surf(N.yh, Math.atan2(N.n[0], N.n[2]));       // centre of the opening, on the bark
  // a point given in the opening's own frame: u to the right, v up, d into the wood
  N.at = (u, v, d) => [N.c[0] + N.t[0] * u - N.n[0] * d, N.c[1] + v, N.c[2] + N.t[2] * u - N.n[2] * d];
  // … and the same (u,v) carried along the hollow's axis onto the bark itself
  N.onSurf = function (u, v) {
    let w = 0, q = null;
    for (let i = 0; i < 7; i++) {
      q = N.at(u, v, -w);
      const dx = q[0] - N.axisX(q[1]), dz = q[2] - N.zc, r = Math.hypot(dx, dz);
      w += (N.rad(q[1], Math.atan2(dx, dz)) - r) / Math.max((dx * N.n[0] + dz * N.n[2]) / r, 0.3);
    }
    return q;
  };
  N.normalAt = function (p) { return V.norm([p[0] - N.axisX(p[1]), 0, p[2] - N.zc]); };
  N.lip = N.onSurf(0, -N.b);                            // lowest point of the rim: the doorstep
  // where a leaf lies once it is in the nest: [u, v, d] of its stalk end and the way it points (t, up, n)
  const SLOTS = [
    [[-0.9, -1.0, 5.6], [-0.20, -0.30, 0.93], 0.6, 9.4],      // spills out over the doorstep
    [[-3.6, -3.7, 3.4], [0.93, 0.26, -0.10], -0.5, 8.6],      // lies across the floor inside
    [[1.5, -0.9, 5.4], [0.30, -0.31, 0.90], -0.6, 9.2],
    [[3.7, -3.1, 2.7], [-0.92, 0.30, -0.12], 0.6, 8.6],
    [[0.2, -0.5, 6.0], [0.04, -0.33, 0.94], 0.4, 9.6],
    [[-1.6, -1.2, 4.4], [-0.38, -0.24, 0.89], 0.8, 8.8],
    [[2.0, -1.1, 4.2], [0.40, -0.25, 0.88], -0.8, 8.8],
    [[-3.9, -2.3, 4.2], [0.90, 0.36, 0.0], -0.4, 8.8],
  ];
  // the spray that hangs in from the limb above; the lowest five leaves are the ones it picks
  const TWIG = [[0.6, 44, 1.8], [0.2, 33, 2.2], [-0.6, 25.5, 2.6], [-0.9, 20.5, 2.5]];
  const SPRAY = [
    { p: [-0.9, 20.5, 2.5], d: [0.10, -1, 0.10], len: 9.6, pick: true },
    { p: [-0.85, 21.0, 2.5], d: [0.42, -0.9, 0.12], len: 9.4, pick: true },
    { p: [-0.8, 21.2, 2.5], d: [-0.38, -0.92, 0.05], len: 9.8, pick: true },
    { p: [-0.5, 23.5, 2.55], d: [-0.2, -0.97, 0.2], len: 10.2, pick: true },
    { p: [-0.5, 24.0, 2.55], d: [0.3, -0.95, -0.1], len: 10.0, pick: true },
    { p: [-0.3, 27, 2.4], d: [-0.6, -0.75, 0.2], len: 10.0 },
    { p: [0.0, 29, 2.3], d: [0.6, -0.78, 0.1], len: 10.5 },
    { p: [0.1, 31, 2.2], d: [-0.3, -0.9, -0.3], len: 10.0 },
  ];

  // ---------------- shaders: the garden's own bark and leaf, with small additions ----------------
  const swap = (src, a, b) => { if (src.indexOf(a) < 0) throw new Error('nest shader patch: ' + a); return src.split(a).join(b); };
  let barkFS = swap(S.barkFS, 'void main(){', `uniform vec3 uHoleC, uHoleT, uHoleN, uHoleAB; uniform float uLimbAO;
void main(){
  vec3 hd = vOP - uHoleC; vec2 huv = vec2(dot(hd,uHoleT)/uHoleAB.x, hd.y/uHoleAB.y);
  float hr = length(huv), hfront = step(-6.0, dot(hd,uHoleN))*step(0.5, uHoleAB.z);
  if (hr < 1.0 && hfront > 0.5) discard;`);
  barkFS = swap(barkFS, 'gl_FragColor = vec4(tone(col), 1.0);', `col *= mix(1.0, mix(0.5, 1.0, smoothstep(1.0, 1.9, hr)), hfront);
  float ly = 0.09*vOP.x + 0.0004*vOP.x*vOP.x;
  col *= 1.0 - uLimbAO*0.5*smoothstep(8.0, 1.5, abs(vOP.y - ly + 1.0))*smoothstep(-13.0, -6.0, vOP.z);
  gl_FragColor = vec4(tone(col), 1.0);`);
  let leafVS = swap(S.leafVS, 'attribute vec4 aLP;', 'attribute vec4 aLP; attribute vec2 aLQ; varying float vTint;');
  leafVS = swap(leafVS, 'float w = 0.088*pow(', 'float w = 0.088*aLP.w*pow(');
  leafVS = swap(leafVS, '*(1.0+uGust*3.0);', '*(1.0+uGust*3.0)*aLQ.x;');
  leafVS = swap(leafVS, 'wp.y += aLP.w*uSway*pow(max(aBase.x - uTrunkX, 0.0)/75.0, 1.5);', 'vTint = aLQ.y;');
  let leafFS = swap(S.leafFS, 'varying vec3 vN, vPos; varying vec3 vLT;', 'varying vec3 vN, vPos; varying vec3 vLT; varying float vTint;');
  // young, broad, fresh-green leaves; the grain stays put on the blade while it is carried about
  leafFS = swap(leafFS, 'base *= 0.85 + 0.3*vnoise(vPos*3.0);', `base = mix(base, base*vec3(1.5,1.7,0.95) + vec3(0.03,0.07,0.0), max(vTint,0.0));
  base *= 1.0 + min(vTint,0.0)*0.6;
  base *= 0.85 + 0.3*vnoise(vec3(vLT.x*9.0, vLT.y*2.0, vLT.z*5.0));`);

  const MAXL = 24, LS = 13;

  function Home(G, scene) {
    const gl = G.gl, kit = A8.meshKit;
    this.G = G; this.scene = scene;
    this.pBark = G.program(S.barkVS, barkFS, 'homeBark');
    this.pLeaf = G.program(leafVS, leafFS, 'homeLeaf');
    const bark = (v, idx) => {
      const o = { n: idx.length };
      G.bindVAO(null);
      const vb = G.buffer(new Float32Array(v)), ib = G.buffer(new Uint16Array(idx), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
      o.vao = G.createVAO(); G.bindVAO(o.vao);
      G.attribs(this.pBark, vb, [{ name: 'aPos', size: 3, offset: 0 }, { name: 'aNrm', size: 3, offset: 12 }, { name: 'aAxis', size: 3, offset: 24 }], 36, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      G.bindVAO(null);
      return o;
    };

    // ---- the trunk
    {
      const v = [], idx = [], NS = 30, y0 = -60, y1 = 84, NY = 48, ax = V.norm([-0.022, 1, 0]);
      for (let i = 0; i <= NY; i++) {
        const y = lerp(y0, y1, i / NY);
        for (let j = 0; j < NS; j++) {
          const a = (j / NS) * Math.PI * 2, p = N.surf(y, a);
          const nn = V.norm(V.cross(V.sub(N.surf(y, a + 0.03), N.surf(y, a - 0.03)), V.sub(N.surf(y + 0.5, a), N.surf(y - 0.5, a))));
          v.push(p[0], p[1], p[2], nn[0], nn[1], nn[2], ax[0], ax[1], ax[2]);
        }
      }
      for (let i = 0; i < NY; i++) for (let j = 0; j < NS; j++) {
        const a = i * NS + j, d = i * NS + ((j + 1) % NS), b = a + NS, c = d + NS;
        idx.push(a, d, b, d, c, b);
      }
      this.trunk = bark(v, idx);
    }
    // ---- the rolled lip of old wound-wood around the opening, and the picking spray's twig
    {
      const v = [], idx = [], NT = 40, NP = 8;
      for (let i = 0; i <= NT; i++) {
        const th = (i / NT) * Math.PI * 2, e = 0.3;
        const c = N.onSurf((N.a + e) * Math.cos(th), (N.b + e) * Math.sin(th));
        const c2 = N.onSurf((N.a + e) * Math.cos(th + 0.05), (N.b + e) * Math.sin(th + 0.05));
        const tau = V.norm(V.sub(c2, c)), ns = N.normalAt(c), be = V.norm(V.cross(tau, ns));
        const rho = 0.82 + 0.2 * Math.sin(th * 3 + 1) + 0.12 * Math.sin(th * 7);
        for (let j = 0; j < NP; j++) {
          const ph = (j / NP) * Math.PI * 2, d = V.add(V.mul(ns, Math.cos(ph)), V.mul(be, Math.sin(ph)));
          const p = V.add(c, V.add(V.mul(ns, Math.cos(ph) * rho * 0.62 - 0.12), V.mul(be, Math.sin(ph) * rho)));
          v.push(p[0], p[1], p[2], d[0], d[1], d[2], tau[0], tau[1], tau[2]);
        }
      }
      for (let i = 0; i < NT; i++) for (let j = 0; j < NP; j++) {
        const a = i * NP + j, d = i * NP + ((j + 1) % NP), b = a + NP, c = d + NP;
        idx.push(a, d, b, d, c, b);
      }
      this.lip = bark(v, idx);
      const tv = [], ti = [];
      kit.tube(tv, ti, TWIG.map((p, i) => ({ p, r: 0.46 * lerp(1, 0.35, i / (TWIG.length - 1)) })), 7, 3);
      for (const s of SPRAY) {
        const tip = V.mad(s.p, V.norm(s.d), 0.9);
        kit.tube(tv, ti, [{ p: V.mad(s.p, [0, 1, 0], 0.3), r: 0.12 }, { p: s.p, r: 0.1 }, { p: tip, r: 0.07 }], 5, 1);
      }
      this.twig = bark(tv, ti);
    }
    // ---- the hollow itself: a pouch of dark heartwood opening at the rim (prop vertex format)
    {
      const v = [], idx = [], NS = 32;
      const prof = [[0, 1.0, 0], [0.6, 1.12, -0.1], [2.0, 1.3, -0.3], [5.0, 1.38, -0.6], [8.0, 1.3, -0.6], [9.4, 1.0, -0.5], [9.9, 0.5, -0.4], [10.0, 0.0, -0.4]];
      const ring = (k, j) => {
        const th = (j / NS) * Math.PI * 2, P = prof[k];
        // depth is measured from the bark itself, so the pouch never pokes out where the trunk curves away
        return V.mad(N.onSurf(N.a * P[1] * Math.cos(th), N.b * P[1] * Math.sin(th) + P[2]), N.n, -P[0]);
      };
      for (let k = 0; k < prof.length; k++) for (let j = 0; j < NS; j++) {
        const p = ring(k, j);
        const nn = V.norm(V.cross(V.sub(ring(k, j + 1), ring(k, j - 1 + NS)), V.sub(ring(Math.min(k + 1, prof.length - 1), j), ring(Math.max(k - 1, 0), j))));
        const f = Math.pow(sat(prof[k][0] / 4.5), 0.7), col = [lerp(0.15, 0.010, f), lerp(0.10, 0.007, f), lerp(0.065, 0.006, f)];
        // the flat back wall simply faces the door (its own rings are too small to give a normal)
        const nb = V.norm(V.lerp(nn, N.n, smooth(8.0, 9.6, prof[k][0])));
        v.push(p[0], p[1], p[2], nb[0], nb[1], nb[2], col[0], col[1], col[2], 3);
      }
      for (let k = 0; k < prof.length - 1; k++) for (let j = 0; j < NS; j++) {
        const a = k * NS + j, d = k * NS + ((j + 1) % NS), b = a + NS, c = d + NS;
        idx.push(a, d, b, d, c, b);
      }
      this.pouchN = idx.length;
      G.bindVAO(null);
      const vb = G.buffer(new Float32Array(v)), ib = G.buffer(new Uint16Array(idx), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
      this.pouchVAO = G.createVAO(); G.bindVAO(this.pouchVAO);
      G.attribs(scene.pProp, vb, [{ name: 'aPos', size: 3, offset: 0 }, { name: 'aNrm', size: 3, offset: 12 }, { name: 'aCol', size: 3, offset: 24 }, { name: 'aMat', size: 1, offset: 36 }], 40, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      G.bindVAO(null);
    }
    // ---- leaves (a small pool of instances, rewritten every frame)
    {
      const NT = 11, lt = [], li = [];
      for (let i = 0; i < NT; i++) for (const s of [-1, 0, 1]) lt.push(i / (NT - 1), s);
      for (let i = 0; i < NT - 1; i++) { const a = i * 3; li.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
      this.leafIdxN = li.length;
      this.inst = new Float32Array(MAXL * LS);
      G.bindVAO(null);
      const tb = G.buffer(new Float32Array(lt));
      this.instBuf = G.buffer(this.inst, gl.DYNAMIC_DRAW);
      const ib = G.buffer(new Uint16Array(li), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
      this.leafVAO = G.createVAO(); G.bindVAO(this.leafVAO);
      G.attribs(this.pLeaf, tb, [{ name: 'aLT', size: 2, offset: 0 }], 8, 0);
      G.attribs(this.pLeaf, this.instBuf, [{ name: 'aBase', size: 3, offset: 0 }, { name: 'aQuat', size: 4, offset: 12 }, { name: 'aLP', size: 4, offset: 28 }, { name: 'aLQ', size: 2, offset: 44 }], LS * 4, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      G.bindVAO(null);
    }

    const R = rng(61);
    const face = V.norm([0.15, 0.2, 1]);                 // blades turn their broad side to the balcony
    this.spray = SPRAY.map((s, i) => {
      const d = V.norm(s.d);
      return { i, home: s.p, d, q0: Q.basis(d, V.add(face, [(R() - 0.5) * 0.9, 0, 0])), len: s.len, pick: !!s.pick, phase: R() * 6.28, curve: (R() < 0.5 ? -1 : 1) * (0.45 + R() * 0.5), grow: 1, away: 0, pull: 0 };
    });
    this.bed = [];           // leaves lying in the nest, oldest first
    this.carried = null;     // the one on its way: {p, q, len, phase, curve}
    this.slot = (i) => {
      const s = SLOTS[i % SLOTS.length], d = V.norm(V.add(V.add(V.mul(N.t, s[1][0]), V.mul(UP, s[1][1])), V.mul(N.n, s[1][2])));
      return { p: N.at(s[0][0], s[0][1], s[0][2]), q: Q.basis(d, V.add(V.mul(N.n, 0.8), V.mul(UP, 0.6))), curve: s[2], len: s[3] };
    };
    this.time = 0;
    this.press = 0; this.pressT = 0;
  }

  // the lowest leaf still on the spray (and fully grown), nearest first
  Home.prototype.pickable = function () {
    return this.spray.find((l) => l.pick && l.away <= 0 && l.grow > 0.98) || null;
  };
  Home.prototype.tipOf = function (l) { return V.mad(V.add(l.home, [0, -l.pull, 0]), l.d, l.len); };
  // the leaf comes off: from now on it is "carried" (the caller moves it); a new one will grow in its place
  Home.prototype.pluck = function (l) {
    l.away = 7.5; l.grow = 0; l.pull = 0;
    this.carried = { p: l.home.slice(), q: l.q0, len: l.len, phase: l.phase, curve: l.curve, flut: 0.35 };
    return this.carried;
  };
  Home.prototype.addToBed = function (c) {
    const i = this.bed.length < N.max ? this.bed.length : Math.floor(this.time * 7) % N.max;
    const s = this.slot(i), b = { from: c.p.slice(), fromQ: c.q, to: s.p, toQ: s.q, t: 0, len: c.len, len0: c.len, len1: s.len, phase: c.phase, curve: s.curve, p: c.p.slice(), q: c.q };
    if (this.bed.length < N.max) this.bed.push(b); else this.bed[i] = b;
    this.carried = null;
    return b;
  };
  Home.prototype.fill = function (n) {
    this.bed = [];
    for (let i = 0; i < n; i++) { const s = this.slot(i); this.bed.push({ to: s.p, toQ: s.q, t: 9, len: s.len, phase: i * 1.7, curve: s.curve, p: s.p, q: s.q }); }
  };
  Home.prototype.update = function (dt) {
    this.time += dt;
    this.press = damp(this.press, this.pressT, 5, dt);
    for (const l of this.spray) {
      if (l.away > 0) l.away -= dt; else l.grow = Math.min(1, l.grow + dt / 2.2);
    }
    for (const b of this.bed) {
      if (b.t < 0.45) {
        b.t += dt;
        const u = sat(b.t / 0.45), k = u * u * (3 - 2 * u);
        b.p = V.lerp(b.from, b.to, k); b.q = Q.nlerp(b.fromQ, b.toQ, k); b.len = lerp(b.len0, b.len1, k);
      } else { b.p = b.to; b.q = b.toQ; }
    }
  };

  Home.prototype.draw = function (fr) {
    const G = this.G, gl = G.gl, sc = this.scene;
    gl.disable(gl.CULL_FACE);
    let p = G.use(this.pBark);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); G.u1(p, 'uSwayOn', 0); G.u1(p, 'uSway', 0); G.u1(p, 'uTrunkX', W.trunkX);
    G.u1(p, 'uBarkS', 0.85); G.u1(p, 'uNear', 1.0); G.u1(p, 'uAmbK', 1.0);
    G.u3(p, 'uHoleC', N.c); G.u3(p, 'uHoleT', N.t); G.u3(p, 'uHoleN', N.n); G.u3(p, 'uHoleAB', [N.a, N.b, 1]); G.u1(p, 'uLimbAO', 1);
    G.bindVAO(this.trunk.vao);
    gl.drawElements(gl.TRIANGLES, this.trunk.n, gl.UNSIGNED_SHORT, 0);
    G.u3(p, 'uHoleAB', [N.a, N.b, 0]); G.u1(p, 'uLimbAO', 0); G.u1(p, 'uBarkS', 1.6);
    G.bindVAO(this.lip.vao);
    gl.drawElements(gl.TRIANGLES, this.lip.n, gl.UNSIGNED_SHORT, 0);
    G.u1(p, 'uBarkS', 2.0); G.u1(p, 'uNear', 0.5);
    G.bindVAO(this.twig.vao);
    gl.drawElements(gl.TRIANGLES, this.twig.n, gl.UNSIGNED_SHORT, 0);
    // the hollow's inside
    p = G.use(sc.pProp);
    fr.setLights(p); G.um(p, 'uVP', fr.VP); G.u1(p, 'uSway', 0); G.u1(p, 'uTrunkX', W.trunkX);
    G.u4(p, 'uDish', [W.dish.c[0], W.dish.c[1], W.dish.c[2], W.dish.r]);
    G.bindVAO(this.pouchVAO);
    gl.drawElements(gl.TRIANGLES, this.pouchN, gl.UNSIGNED_SHORT, 0);
    // leaves
    const b = this.inst;
    let n = 0;
    const put = (pos, q, len, phase, curve, wide, flut, tint) => {
      if (n >= MAXL || len < 0.05) return;
      b.set([pos[0], pos[1], pos[2], q[0], q[1], q[2], q[3], len, phase, curve, wide, flut, tint], n * LS); n++;
    };
    for (const l of this.spray) {
      if (l.grow <= 0.01) continue;
      const g = l.grow * l.grow * (3 - 2 * l.grow);
      put(V.add(l.home, [0, -l.pull, 0]), l.q0, l.len * g, l.phase, l.curve, 1.7, l.pull > 0.01 ? 0.2 : 1, l.pick ? 0.62 : 0.35);
    }
    // the bed gives a little under the animal lying on it
    const pr = this.press * 1.0;
    for (const l of this.bed) put(pr > 0.001 && l.t >= 0.45 ? [l.p[0], l.p[1] - pr, l.p[2]] : l.p, l.q, l.len, l.phase, l.curve, 1.7, 0.22, 0.45);
    const c = this.carried;
    if (c) put(c.p, c.q, c.len, c.phase, c.curve, 1.7, c.flut, 0.7);
    if (n) {
      p = G.use(this.pLeaf);
      fr.setLights(p); G.um(p, 'uVP', fr.VP); G.u1(p, 'uTime', fr.time); G.u1(p, 'uGust', sc.gust);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.subarray(0, n * LS));
      G.bindVAO(this.leafVAO);
      G.drawElementsInst(gl.TRIANGLES, this.leafIdxN, gl.UNSIGNED_SHORT, 0, n);
    }
    G.bindVAO(null);
  };

  A8.Home = Home;
})();
