// a07 — the exhibit: sand bank, artificial rockwork, pool basin, slide, plants, props.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var G = A.G, V = A.V, M = A.M, W = A.World;
  var S = (A.Scene = {});
  var gl;

  // ---------------- terrain / rock shader ----------------
  var TERR_VS = [
    'attribute vec3 aPos, aNrm;',
    'attribute vec4 aMat;',     // sand, pebble floor, ao, wall
    'uniform mat4 uVP;',
    'varying vec3 vW, vN; varying vec4 vMat;',
    'void main(){ vW = aPos; vN = aNrm; vMat = aMat; gl_Position = uVP * vec4(aPos, 1.0); }'
  ].join('\n');
  var TERR_FS = [
    A.GLSL_COMMON,
    'uniform sampler2D uPeb;',
    'uniform vec4 uWetSpot;',   // x, z, radius, strength (where the otter dripped)
    'varying vec3 vW, vN; varying vec4 vMat;',
    'void main(){',
    '  vec3 P = vW; vec3 N = normalize(vN);',
    '  vec3 an = abs(N);',
    '  float steep = smoothstep(0.45, 0.75, 1.0 - an.y);',
    '  vec2 uvA = P.xz; vec2 uvB = an.x > an.z ? P.zy : P.xy;',
    '  vec2 wpA = (texture2D(uNoise, uvA * 0.171 + 0.31).rg - 0.5) * 0.5, wpB = (texture2D(uNoise, uvB * 0.171 + 0.31).rg - 0.5) * 0.5;',
    '  vec4 n1 = mix(texture2D(uNoise, uvA * 0.283 + wpA), texture2D(uNoise, uvB * 0.283 + wpB), steep);',
    '  vec4 n2 = mix(texture2D(uNoise, uvA * 1.37 + wpA * 0.7 + 0.37), texture2D(uNoise, uvB * 1.37 + wpB * 0.7 + 0.37), steep);',
    '  vec4 n3 = mix(texture2D(uNoise, uvA * 7.3 + n1.rg * 0.2), texture2D(uNoise, uvB * 7.3 + n1.rg * 0.2), steep);',
    '  vec4 n4 = mix(texture2D(uNoise, uvA * 31.0), texture2D(uNoise, uvB * 31.0), steep);',
    '  float sandK = vMat.x, pebK = vMat.y, ao = vMat.z;',
    // moulded rockwork: layered strata, pitted, slightly warm grey
    '  float strata = sin(P.y * 26.0 + n1.r * 9.0 + n2.g * 4.0 + P.x * 2.0) * 0.5 + 0.5;',
    '  vec3 rock = mix(vec3(0.135, 0.118, 0.100), vec3(0.300, 0.262, 0.215), smoothstep(0.25, 0.75, n1.g * 0.5 + n2.r * 0.35 + n3.g * 0.15));',
    '  rock = mix(rock, rock * vec3(1.12, 0.98, 0.82), smoothstep(0.45, 0.7, n2.a));',
    '  rock *= mix(0.90, 1.05, strata) * (0.86 + 0.28 * n3.b) * (0.90 + 0.20 * n4.r);',
    '  float crack = smoothstep(0.022, 0.004, abs(n2.b - 0.5)) * smoothstep(0.45, 0.7, n1.a);',
    '  rock *= 1.0 - 0.28 * crack;',
    // algae film near the water + faint moss on shaded rock
    '  float alg = smoothstep(0.16, 0.0, abs(P.y - 0.01)) * (0.4 + 0.6 * n2.b) * (1.0 - sandK * 0.6);',
    '  rock = mix(rock, vec3(0.105, 0.135, 0.070), alg * 0.55 + smoothstep(0.58, 0.8, n1.b) * 0.22 * (1.0 - steep * 0.5));',
    // sand: fine grains, darker damp patches
    '  vec3 sand = mix(vec3(0.36, 0.290, 0.205), vec3(0.54, 0.455, 0.340), n2.b * 0.5 + n1.a * 0.3 + n3.r * 0.2);',
    '  sand *= (0.80 + 0.40 * n4.a) * (0.92 + 0.16 * n3.a);',
    '  sand *= mix(1.0, 0.80, smoothstep(0.5, 0.7, n2.r));',
    '  float grit = smoothstep(0.80, 0.90, n4.g) * smoothstep(0.4, 0.6, n3.b);',
    '  sand = mix(sand, vec3(0.20, 0.17, 0.14), grit * 0.6);',
    // pool floor: river pebbles from a voronoi field
    '  vec4 pb = texture2D(uPeb, P.xz * 2.6 + n1.rg * 0.05);',
    '  vec3 peb = mix(vec3(0.20, 0.19, 0.17), vec3(0.50, 0.47, 0.42), pb.b) * mix(vec3(1.0, 0.92, 0.80), vec3(0.85, 0.95, 1.0), fract(pb.b * 7.31));',
    '  float gap = smoothstep(0.62, 0.98, pb.a);',
    '  peb *= (1.0 - 0.75 * gap) * (0.85 + 0.3 * n4.r);',
    '  vec3 alb = mix(rock, sand, sandK);',
    '  alb = mix(alb, peb, pebK);',
    // normal detail
    '  vec3 nd = vec3(n3.r - 0.5, 0.0, n3.g - 0.5) * 0.9 + vec3(n4.r - 0.5, 0.0, n4.g - 0.5) * 0.7;',
    '  nd *= mix(1.0, 0.45, sandK);',
    '  vec2 pg = (pb.rg - 0.5) * 2.0;',
    '  nd += vec3(-pg.x, 0.0, -pg.y) * pebK * 1.6 * smoothstep(0.1, 0.9, pb.a);',
    '  N = normalize(N + nd * 0.55);',
    // dampness: shoreline + where the otter dripped
    '  float wetK = smoothstep(0.035, 0.0, P.y) * step(uWater.y - 0.3, P.x);',
    '  float dsp = distance(P.xz, uWetSpot.xy);',
    '  wetK = max(wetK, smoothstep(uWetSpot.z, uWetSpot.z * 0.35, dsp) * uWetSpot.w * (0.55 + 0.45 * n3.a));',
    '  float uw = underwater(P);',
    '  wetK = max(wetK, uw);',
    '  alb *= mix(1.0, 0.52, wetK);',
    '  vec3 Vv = normalize(uCam - P);',
    '  vec3 keyC = keyLight(P);',
    '  float sh = shadowAt(P + vN * 0.004, 0.0035);',
    '  sh = mix(sh, 1.0, uw * 0.45);',
    '  float NL = max(dot(N, uSun), 0.0);',
    '  vec3 amb = mix(uGndC, uSkyC, N.y * 0.5 + 0.5) * ao;',
    '  vec3 col = alb * (amb + keyC * NL * sh * (0.55 + 0.45 * ao));',
    '  vec3 Hh = normalize(uSun + Vv);',
    '  col += keyC * pow(max(dot(N, Hh), 0.0), 40.0) * 0.35 * wetK * sh * (1.0 - uw);',
    '  col *= mix(1.0, 0.42, smoothstep(0.45, 1.5, P.y)) * mix(0.72, 1.0, smoothstep(-1.25, -0.35, P.z));',
    '  col = waterFog(col, P);',
    '  gl_FragColor = vec4(tone(col), 1.0);',
    '}'
  ].join('\n');

  // ---------------- generic lit props ----------------
  var PROP_VS = [
    'attribute vec3 aPos, aNrm, aCol;',
    'uniform mat4 uVP, uModel;',
    'uniform vec4 uSway;',      // amplitude, frequency, phase, base height
    'uniform float uTime;',
    'varying vec3 vW, vN, vC, vL;',
    'void main(){',
    '  vec3 p = aPos;',
    '  vec4 w = uModel * vec4(p, 1.0);',
    '  float k = max(0.0, aPos.y - uSway.w);',
    '  w.x += sin(uTime * uSway.y + uSway.z + w.z * 3.0) * uSway.x * k * k;',
    '  w.z += cos(uTime * uSway.y * 0.8 + uSway.z + w.x * 2.0) * uSway.x * 0.6 * k * k;',
    '  vW = w.xyz; vN = (uModel * vec4(aNrm, 0.0)).xyz; vC = aCol; vL = aPos;',
    '  gl_Position = uVP * w;',
    '}'
  ].join('\n');
  var PROP_FS = [
    A.GLSL_COMMON,
    'uniform vec4 uMatl;',      // kind, spec strength, spec power, noise scale
    'uniform vec4 uTint;',
    'uniform float uClip;',
    'varying vec3 vW, vN, vC, vL;',
    'void main(){',
    '  if (vL.x > uClip) discard;',
    '  vec3 N = normalize(vN);',
    '  bool cut = (!gl_FrontFacing) && uClip < 10.0;',
    '  if (!gl_FrontFacing) N = -N;',
    '  vec3 Vv = normalize(uCam - vW);',
    '  float kind = uMatl.x;',
    '  vec3 alb = vC * uTint.rgb;',
    '  vec4 n1 = texture2D(uNoise, vL.xz * uMatl.w + vL.y * uMatl.w * 0.7);',
    '  vec4 n2 = texture2D(uNoise, vL.xy * uMatl.w * 4.0 + vL.z);',
    '  float spec = uMatl.y, spow = uMatl.z;',
    '  vec3 extra = vec3(0.0);',
    '  if (kind < 0.5) {',           // stone / pebble
    '    alb *= 0.72 + 0.5 * n1.r; alb = mix(alb, alb * vec3(1.1, 1.0, 0.86), n2.g);',
    '    alb *= 1.0 - 0.3 * smoothstep(0.6, 0.75, n2.b);',
    '  } else if (kind < 1.5) {',    // wood / bark
    '    float grain = sin(vL.x * 70.0 + n1.r * 14.0) * 0.5 + 0.5;',
    '    alb *= 0.65 + 0.35 * grain + 0.3 * (n2.r - 0.5);',
    '    N = normalize(N + vec3(n2.r - 0.5, n2.g - 0.5, n2.b - 0.5) * 0.5);',
    '  } else if (kind < 2.5) {',    // slide plastic with a running film of water
    '    float film = texture2D(uNoise, vec2(vL.z * 9.0, vL.x * 1.2 - uTime * 0.55)).r;',
    '    float film2 = texture2D(uNoise, vec2(vL.z * 21.0 + 0.3, vL.x * 2.3 - uTime * 0.9)).g;',
    '    float wetl = smoothstep(0.35, 0.75, film * 0.6 + film2 * 0.4) * uTint.a;',
    '    alb *= 0.92 + 0.12 * n1.r;',
    '    alb = mix(alb, alb * 0.72, wetl);',
    '    spec = mix(spec, 2.0, wetl); spow = mix(spow, 180.0, wetl);',
    '    N = normalize(N + vec3(film - 0.5, 0.0, film2 - 0.5) * 0.22 * uTint.a);',
    '  } else if (kind < 3.5) {',    // leaf
    '    alb *= 0.75 + 0.5 * n1.g;',
    '    float back = max(dot(-N, uSun), 0.0);',
    '    extra = alb * uSunC * back * 0.55 * vec3(0.9, 1.1, 0.5);',
    '  } else if (kind < 4.5) {',    // little silver fish
    '    float irid = 0.5 + 0.5 * sin(vL.x * 46.0 + N.y * 5.0);',
    '    alb = vC * mix(vec3(0.92, 1.0, 1.06), vec3(1.06, 0.98, 0.90), irid) * (0.9 + 0.2 * n2.r);',
    '    float ed = length(vec2(vL.x - 0.400, vL.y - 0.022));',
    '    alb = mix(alb, vec3(0.95, 0.93, 0.85), smoothstep(0.034, 0.028, ed));',
    '    alb = mix(alb, vec3(0.015), smoothstep(0.021, 0.016, ed));',
    '    alb *= 1.0 - 0.25 * smoothstep(0.012, 0.004, abs(vL.x - 0.33 + vL.y * vL.y * 2.0)) * step(abs(vL.y), 0.08);',
    '    if (cut) { alb = vec3(0.86, 0.64, 0.58) * (0.9 + 0.2 * n2.g); spec = 0.05; }',
    '    else { vec3 R4 = reflect(-Vv, N); extra = uSkyC * alb * smoothstep(-0.2, 0.8, R4.y) * 0.45; }',
    '  } else if (kind > 5.5) {',    // front wall: vertical boards with a cap rail
    '    float bx = vL.x * 9.0; float bid = floor(bx); float bf = fract(bx);',
    '    float tone1 = fract(sin(bid * 12.9898) * 43758.5453);',
    '    vec4 g1 = texture2D(uNoise, vec2(vL.x * 6.0 + tone1 * 3.0, vL.y * 0.55 + tone1));',
    '    vec4 g2 = texture2D(uNoise, vec2(vL.x * 31.0, vL.y * 2.1 + tone1 * 5.0));',
    '    float grain = sin((vL.x * 9.0 + g1.r * 0.9) * 26.0) * 0.5 + 0.5;',
    '    alb = mix(vec3(0.150, 0.095, 0.058), vec3(0.270, 0.180, 0.110), tone1 * 0.6 + g1.g * 0.4);',
    '    alb *= 0.80 + 0.20 * grain + 0.25 * (g2.r - 0.5);',
    '    float gap = smoothstep(0.035, 0.0, min(bf, 1.0 - bf));',
    '    alb *= 1.0 - 0.75 * gap;',
    '    float rail = step(-0.045, vL.y);',
    '    alb = mix(alb, vec3(0.215, 0.140, 0.085) * (0.8 + 0.4 * g2.g), rail);',
    '    N = normalize(N + vec3((bf - 0.5) * -0.5 * gap, (g2.g - 0.5) * 0.3, 0.0));',
    '    alb *= 0.55 + 0.45 * smoothstep(-0.75, 0.0, vL.y);',
    '  } else {',                    // brushed steel (bucket)
    '    vec3 R = reflect(-Vv, N);',
    '    float streak = texture2D(uNoise, vec2(vL.y * 3.0, atan(vL.x, vL.z) * 6.0)).r;',
    '    vec3 env = mix(vec3(0.10, 0.09, 0.08), vec3(0.95, 0.97, 1.0), smoothstep(-0.35, 0.75, R.y + (streak - 0.5) * 0.5));',
    '    env += vec3(1.2, 1.1, 0.95) * pow(max(dot(R, uSun), 0.0), 24.0);',
    '    float fr = 0.55 + 0.45 * pow(1.0 - max(dot(N, Vv), 0.0), 4.0);',
    '    extra = env * fr * alb * 1.15; alb *= 0.12;',
    '  }',
    '  vec3 keyC = keyLight(vW);',
    '  float sh = uTint.a < -0.5 ? 1.0 : shadowAt(vW + N * 0.004, 0.0035);',
    '  float NL = max(dot(N, uSun), 0.0);',
    '  vec3 amb = mix(uGndC, uSkyC, N.y * 0.5 + 0.5);',
    '  vec3 col = alb * (amb + keyC * NL * sh) + extra;',
    '  vec3 Hh = normalize(uSun + Vv);',
    '  col += keyC * pow(max(dot(N, Hh), 0.0), spow) * spec * sh;',
    '  col = waterFog(col, vW);',
    '  gl_FragColor = vec4(tone(col), 1.0);',
    '}'
  ].join('\n');

  var SDEPTH_VS = [
    'attribute vec3 aPos;',
    'uniform mat4 uVP, uModel;',
    'varying float vD;',
    'void main(){ gl_Position = uVP * uModel * vec4(aPos, 1.0); vD = gl_Position.z * 0.5 + 0.5; }'
  ].join('\n');
  var SDEPTH_FS = ['varying float vD;', A.GLSL_PACKD, 'void main(){ gl_FragColor = packD(clamp(vD, 0.0, 0.999)); }'].join('\n');

  // ---------------- mesh builders ----------------
  function MB() { this.pos = []; this.nrm = []; this.col = []; this.idx = []; }
  MB.prototype.v = function (p, n, c) { this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]); return this.pos.length / 3 - 1; };
  MB.prototype.quad = function (a, b, c, d) { this.idx.push(a, b, c, a, c, d); };
  MB.prototype.mesh = function () {
    return G.mesh({ aPos: { data: new Float32Array(this.pos), size: 3 }, aNrm: { data: new Float32Array(this.nrm), size: 3 }, aCol: { data: new Float32Array(this.col), size: 3 } },
      this.pos.length / 3 > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx));
  };
  S.MB = MB;
  // tube along a point list with per-point radius; frames by parallel transport
  MB.prototype.tube = function (pts, rad, seg, colFn, arc0, arc1, capEnds) {
    var up = [0, 1, 0], base = this.pos.length / 3, n = pts.length, i, j;
    arc0 = arc0 === undefined ? 0 : arc0; arc1 = arc1 === undefined ? Math.PI * 2 : arc1;
    var closed = Math.abs(arc1 - arc0 - Math.PI * 2) < 1e-4;
    var segs = seg + 1;
    var prevN = null;
    for (i = 0; i < n; i++) {
      var t = V.norm(V.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
      var nn = prevN ? V.orth(prevN, t, up) : V.orth(up, t, [1, 0, 0]);
      prevN = nn;
      var bb = V.cross(t, nn);
      var r = typeof rad === 'function' ? rad(i / (n - 1)) : rad;
      for (j = 0; j < segs; j++) {
        var a = arc0 + (arc1 - arc0) * j / seg;
        var d = V.add(V.scale(nn, Math.cos(a)), V.scale(bb, Math.sin(a)));
        this.v(V.addS(pts[i], d, r), d, colFn ? colFn(i / (n - 1), j / seg) : [1, 1, 1]);
      }
    }
    for (i = 0; i < n - 1; i++) for (j = 0; j < seg; j++) {
      var q = base + i * segs + j;
      this.quad(q, q + segs, q + segs + 1, q + 1);
    }
    return closed;
  };
  MB.prototype.ellipsoid = function (c, r, seg, rings, colFn) {
    var base = this.pos.length / 3;
    for (var j = 0; j <= rings; j++) {
      var th = Math.PI * j / rings, st = Math.sin(th), ct = Math.cos(th);
      for (var i = 0; i <= seg; i++) {
        var ph = 2 * Math.PI * i / seg;
        var d = [st * Math.cos(ph), ct, st * Math.sin(ph)];
        var nn = V.norm([d[0] / r[0], d[1] / r[1], d[2] / r[2]]);
        this.v([c[0] + d[0] * r[0], c[1] + d[1] * r[1], c[2] + d[2] * r[2]], nn, colFn ? colFn(d) : [1, 1, 1]);
      }
    }
    for (j = 0; j < rings; j++) for (i = 0; i < seg; i++) {
      var a = base + j * (seg + 1) + i, b = a + seg + 1;
      this.idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  };

  function terrainMesh() {
    var x0 = W.LEFT_X - 0.1, x1 = W.POOL_X1 + 0.1, z0 = W.BACK_Z - 0.02, z1 = W.GLASS_Z;
    var nx = 150, nz = 74;
    var pos = [], nrm = [], mat = [], idx = [];
    function h(x, z) {
      var y = W.baseY(x, z);
      // rock relief away from the sand stage
      var sandK = sandAt(x, z, y);
      var rk = (1 - sandK);
      var n = A.fbm3(x * 3.1, y * 2.0, z * 3.1, 4) - 0.5;
      var ridged = 1 - Math.abs(A.fbm3(x * 5.3 + 4, 0.3, z * 5.3, 3) * 2 - 1);
      return y + rk * (n * 0.07 + (ridged - 0.6) * 0.035) * A.smooth(0.0, 0.5, rk);
    }
    function sandAt(x, z, y) {
      var onLand = A.smooth(0.30, 0.16, x) * A.smooth(-0.46, -0.24, z) * A.smooth(-1.25, -1.0, x);
      var beach = A.smooth(0.46, 0.2, x) * A.smooth(-0.6, -0.3, z);
      return A.sat(Math.max(onLand, beach * 0.9));
    }
    S.sandAt = sandAt;
    S.terrainH = h;
    for (var j = 0; j <= nz; j++) for (var i = 0; i <= nx; i++) {
      var x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
      var y = h(x, z);
      var e = 0.012;
      var dx = h(x + e, z) - h(x - e, z), dz = h(x, z + e) - h(x, z - e);
      var n = V.norm([-dx, 2 * e, -dz]);
      pos.push(x, y, z); nrm.push(n[0], n[1], n[2]);
      var base = W.baseY(x, z);
      var sandK = sandAt(x, z, base);
      var pebK = A.smooth(-0.3, -0.5, base) * A.smooth(-0.95, -0.8, z);
      // cheap AO: concavity + depth under overhanging terrace
      var ao = A.clamp(0.75 + (y - (h(x + 0.06, z) + h(x - 0.06, z) + h(x, z + 0.06) + h(x, z - 0.06)) * 0.25) * 9, 0.35, 1);
      mat.push(sandK * (1 - pebK), pebK, ao, 0);
    }
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
      var a = j * (nx + 1) + i, b = a + nx + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    // front face of the bank, cut by the acrylic
    var fb = pos.length / 3;
    for (i = 0; i <= nx; i++) {
      var xx = x0 + (x1 - x0) * i / nx, top = h(xx, z1);
      for (var k = 0; k <= 6; k++) {
        var yy = A.mix(top, W.FLOOR_Y - 0.12, k / 6);
        pos.push(xx, yy, z1 - 0.0005); nrm.push(0, 0, 1);
        mat.push(0, 0, 0.55 + 0.35 * (1 - k / 6), 1);
      }
    }
    for (i = 0; i < nx; i++) for (k = 0; k < 6; k++) {
      var q = fb + i * 7 + k;
      idx.push(q, q + 1, q + 7, q + 7, q + 1, q + 8);
    }
    return G.mesh({ aPos: { data: new Float32Array(pos), size: 3 }, aNrm: { data: new Float32Array(nrm), size: 3 }, aMat: { data: new Float32Array(mat), size: 4 } }, new Uint16Array(idx));
  }

  // rock walls: back + two sides, displaced toward the viewer
  function wallMesh() {
    var pos = [], nrm = [], mat = [], idx = [];
    function panel(p0, ux, len, nrmDir, nu, nv, hgt) {
      var base = pos.length / 3;
      function P(u, v) {
        var x = p0[0] + ux[0] * u * len, z = p0[2] + ux[2] * u * len, y = p0[1] + v * hgt;
        var d = (A.fbm3(x * 2.3 + z * 2.3, y * 2.8, z * 1.3 + 7, 4) - 0.45) * 0.34 + (1 - Math.abs(A.fbm3(x * 5 + z * 5, y * 6, 3.3, 3) * 2 - 1)) * 0.07;
        // ledges
        d += Math.max(0, Math.sin(y * 7.0 + A.vnoise(x * 2, 0, z * 2) * 4)) * 0.07;
        return [x + nrmDir[0] * d, y, z + nrmDir[2] * d];
      }
      for (var j = 0; j <= nv; j++) for (var i = 0; i <= nu; i++) {
        var u = i / nu, v = j / nv, p = P(u, v);
        var e = 0.012, pu = P(u + e, v), pv = P(u, v + e);
        var n = V.norm(V.cross(V.sub(pv, p), V.sub(pu, p)));
        if (V.dot(n, nrmDir) < 0) n = V.scale(n, -1);
        pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]);
        mat.push(0, 0, A.clamp(0.55 + v * 0.5, 0, 1), 1);
      }
      for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
        var a = base + j * (nu + 1) + i, b = a + nu + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    panel([W.LEFT_X - 0.4, -0.7, W.BACK_Z - 0.12], [1, 0, 0], W.POOL_X1 - W.LEFT_X + 0.8, [0, 0, 1], 110, 60, 2.9);
    panel([W.LEFT_X - 0.1, -0.7, W.BACK_Z - 0.2], [0, 0, 1], W.GLASS_Z - W.BACK_Z + 0.2, [1, 0, 0], 50, 60, 2.9);
    panel([W.POOL_X1 + 0.1, -0.7, W.BACK_Z - 0.2], [0, 0, 1], W.GLASS_Z - W.BACK_Z + 0.2, [-1, 0, 0], 50, 60, 2.9);
    return G.mesh({ aPos: { data: new Float32Array(pos), size: 3 }, aNrm: { data: new Float32Array(nrm), size: 3 }, aMat: { data: new Float32Array(mat), size: 4 } }, new Uint16Array(idx));
  }

  function slideMesh() {
    var mb = new MB(), pts = [], N = 48, i;
    for (i = 0; i <= N; i++) pts.push(W.slideAt(i / N));
    var colIn = [0.16, 0.50, 0.62], colOut = [0.11, 0.36, 0.46];
    // inner trough (faces up) and outer shell
    var R = W.SLIDE_R;
    var A0 = Math.PI * 0.5 + 0.62, A1 = Math.PI * 1.5 + 0.30;   // near wall low, far wall high
    // parallel-transport frame starts with n = up; arc measured from n toward binormal. The trough is the lower half.
    mb.tube(pts, R, 18, function () { return colIn; }, A0, A1);
    // flip normals inward for the trough
    for (i = 0; i < mb.nrm.length; i++) mb.nrm[i] = -mb.nrm[i];
    var start = mb.pos.length / 3;
    mb.tube(pts, R + 0.007, 18, function () { return colOut; }, A0, A1);
    // rolled lips
    [A0, A1].forEach(function (a) {
      var lp = [], prevN = null;
      for (var q = 0; q <= N; q++) {
        var t = V.norm(V.sub(pts[Math.min(N, q + 1)], pts[Math.max(0, q - 1)]));
        var nn = prevN ? V.orth(prevN, t, [0, 1, 0]) : V.orth([0, 1, 0], t, [1, 0, 0]); prevN = nn;
        var bb = V.cross(t, nn);
        lp.push(V.add(pts[q], V.scale(V.add(V.scale(nn, Math.cos(a)), V.scale(bb, Math.sin(a))), R + 0.0035)));
      }
      mb.tube(lp, 0.008, 6, function () { return [0.20, 0.56, 0.68]; });
    });
    S.slideSplit = start;
    return mb.mesh();
  }
  function slidePosts() {
    var mb = new MB();
    [0.3, 0.62, 0.86].forEach(function (u) {
      var p = W.slideAt(u), gy = W.groundY(p[0], p[2]);
      mb.tube([[p[0], gy - 0.05, p[2] - 0.02], [p[0], p[1] - W.SLIDE_R * 0.9, p[2] - 0.01]], 0.014, 8, function () { return [0.30, 0.22, 0.14]; });
    });
    return mb.mesh();
  }

  function logMesh() {
    var mb = new MB(), pts = [];
    for (var i = 0; i <= 14; i++) {
      var t = i / 14;
      var x = A.mix(-1.42, -0.86, t), z = A.mix(-0.02, -0.34, t);
      pts.push([x, W.groundY(x, z) + 0.055 + Math.sin(t * 3.0) * 0.012, z]);
    }
    mb.tube(pts, function (t) { return 0.062 - t * 0.012 + A.vnoise(t * 9, 1, 2) * 0.008; }, 14, function (t, a) { var k = 0.8 + 0.4 * A.vnoise(t * 14, a * 9, 3); return [0.37 * k, 0.265 * k, 0.17 * k]; });
    // cut ends
    mb.ellipsoid(pts[14], [0.012, 0.05, 0.05], 12, 6, function () { return [0.50, 0.40, 0.27]; });
    mb.ellipsoid(pts[0], [0.012, 0.062, 0.062], 12, 6, function () { return [0.48, 0.38, 0.26]; });
    return mb.mesh();
  }

  function plantMesh() {
    var mb = new MB(), rnd = A.RNG(404);
    var clumps = [[-1.18, -0.62, 1.0], [-0.20, -0.86, 0.85], [0.95, -0.95, 0.9], [-1.5, 0.2, 0.9], [1.45, -0.7, 0.7], [-1.05, -0.94, 0.7]];
    clumps.forEach(function (c) {
      var gy = S.terrainH(c[0], c[1]);
      var nb = 15;
      for (var b = 0; b < nb; b++) {
        var ang = rnd() * Math.PI * 2, lean = 0.25 + rnd() * 0.75, len = (0.20 + rnd() * 0.22) * c[2], wid = 0.011 + rnd() * 0.009;
        var dir = [Math.cos(ang), 0, Math.sin(ang)], side = [-dir[2], 0, dir[0]];
        var g = 0.75 + rnd() * 0.5;
        var col = [0.10 * g, 0.26 * g, 0.07 * g];
        var base = mb.pos.length / 3, SEGS = 6;
        for (var s = 0; s <= SEGS; s++) {
          var t = s / SEGS;
          var p = [c[0] + dir[0] * lean * len * t * t * 0.9, gy + len * (t - 0.42 * lean * t * t), c[1] + dir[2] * lean * len * t * t * 0.9];
          var w = wid * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.12)) * (1 - t * 0.35);
          var n = V.norm([dir[0] * -0.6, 0.5 + t, dir[2] * -0.6]);
          var cc = [col[0] * (0.7 + t * 0.6), col[1] * (0.7 + t * 0.6), col[2] * (0.7 + t * 0.5)];
          mb.v(V.addS(p, side, -w), n, cc); mb.v(V.addS(p, side, w), n, cc);
          if (s < SEGS) mb.quad(base + s * 2, base + s * 2 + 1, base + s * 2 + 3, base + s * 2 + 2);
        }
      }
    });
    return mb.mesh();
  }

  function pebbleMesh() {
    var mb = new MB();
    mb.ellipsoid([0, 0, 0], [1, 1, 1], 16, 10, null);
    return mb.mesh();
  }

  // little silver fish (smelt): lathe body + tail fin, local +X = head
  function fishMesh() {
    var mb = new MB(), SEG = 14, RING = 10, L = 1.0;
    function prof(u) { // radius along body, u 0 (tail root) → 1 (snout)
      return 0.105 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72) * 0.94 + 0.08), 0.85) * (0.55 + 0.45 * u) + 0.012;
    }
    for (var i = 0; i <= SEG; i++) {
      var u = i / SEG, x = (u - 0.5) * L * 0.86 + 0.07, r = prof(u);
      for (var j = 0; j <= RING; j++) {
        var a = 2 * Math.PI * j / RING, cy = Math.cos(a), cz = Math.sin(a);
        var p = [x, cy * r * 1.25, cz * r * 0.62];
        var n = V.norm([-(prof(Math.min(1, u + 0.02)) - prof(Math.max(0, u - 0.02))) * 12, cy / 1.25, cz / 0.62]);
        // colour: dark olive back, silver flank with a bright stripe, white belly
        var bk = A.smooth(0.25, 0.8, cy);
        var c = [A.mix(0.84, 0.16, bk), A.mix(0.88, 0.25, bk), A.mix(0.92, 0.33, bk)];
        if (cy < -0.3) c = [0.95, 0.95, 0.93];
        mb.v(p, n, c);
      }
    }
    for (i = 0; i < SEG; i++) for (j = 0; j < RING; j++) {
      var q = i * (RING + 1) + j;
      mb.quad(q, q + 1, q + RING + 2, q + RING + 1);
    }
    // tail fin (two-sided thin fan)
    var b = mb.pos.length / 3, tx = -0.36, fc = [0.62, 0.68, 0.70];
    mb.v([tx, 0, 0], [0, 0, 1], fc); mb.v([tx - 0.15, 0.15, 0], [0, 0, 1], fc); mb.v([tx - 0.085, 0, 0], [0, 0, 1], fc); mb.v([tx - 0.15, -0.15, 0], [0, 0, 1], fc);
    mb.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    // dorsal fin
    b = mb.pos.length / 3;
    mb.v([0.10, 0.11, 0], [0, 0, 1], fc); mb.v([-0.02, 0.19, 0], [0, 0, 1], fc); mb.v([-0.08, 0.10, 0], [0, 0, 1], fc);
    mb.idx.push(b, b + 1, b + 2);
    return mb.mesh();
  }

  // steel bucket: lathe, open top, with rim + bail handle
  function bucketMesh() {
    var mb = new MB(), SEG = 28, i, j;
    var prof = [[0.0, 0.0], [0.36, 0.0], [0.40, 0.03], [0.50, 0.88], [0.53, 0.90], [0.53, 0.94], [0.49, 0.94], [0.47, 0.90], [0.375, 0.06], [0.0, 0.05]];
    for (i = 0; i < prof.length; i++) {
      var pr = prof[i], nx = 1, ny = 0;
      var pa = prof[Math.max(0, i - 1)], pb = prof[Math.min(prof.length - 1, i + 1)];
      var tx = pb[0] - pa[0], ty = pb[1] - pa[1], l = Math.sqrt(tx * tx + ty * ty) || 1;
      nx = ty / l; ny = -tx / l;
      for (j = 0; j <= SEG; j++) {
        var a = 2 * Math.PI * j / SEG;
        mb.v([Math.cos(a) * pr[0], pr[1], Math.sin(a) * pr[0]], [Math.cos(a) * nx, ny, Math.sin(a) * nx], [0.86, 0.87, 0.88]);
      }
    }
    for (i = 0; i < prof.length - 1; i++) for (j = 0; j < SEG; j++) {
      var q = i * (SEG + 1) + j;
      mb.quad(q, q + SEG + 1, q + SEG + 2, q + 1);
    }
    return mb.mesh();
  }

  function sillMesh() {
    var mb = new MB(), c = [0.20, 0.135, 0.085];
    var y = W.FLOOR_Y - 0.10, x0 = -3, x1 = 3, z0 = W.GLASS_Z, z1 = W.GLASS_Z + 0.9;
    var a = mb.v([x0, y, z0], [0, 1, 0], c), b = mb.v([x1, y, z0], [0, 1, 0], c), d = mb.v([x1, y, z1], [0, 1, 0], c), e = mb.v([x0, y, z1], [0, 1, 0], c);
    mb.quad(a, e, d, b);
    return mb.mesh();
  }

  // the visitor-side wall under the land half of the window: boards + cap rail
  function facadeMesh() {
    var mb = new MB(), c = [1, 1, 1];
    var x0 = -3.2, x1 = 0.055, yT = 0.060, yB = W.FLOOR_Y - 0.12, z = W.GLASS_Z + 0.035;
    function q(a, b, cc, d, n) { var i0 = mb.v(a, n, c), i1 = mb.v(b, n, c), i2 = mb.v(cc, n, c), i3 = mb.v(d, n, c); mb.quad(i0, i1, i2, i3); }
    // local coords = world shifted so that y = 0 is the top of the rail
    q([x0, yB - yT, z], [x1, yB - yT, z], [x1, -0.045, z], [x0, -0.045, z], [0, 0, 1]);                       // boards
    q([x0, -0.045, z + 0.018], [x1 + 0.012, -0.045, z + 0.018], [x1 + 0.012, 0, z + 0.018], [x0, 0, z + 0.018], [0, 0, 1]);   // rail front
    q([x0, 0, z + 0.018], [x1 + 0.012, 0, z + 0.018], [x1 + 0.012, 0, z - 0.04], [x0, 0, z - 0.04], [0, 1, 0]);               // rail top
    q([x0, -0.045, z], [x1 + 0.012, -0.045, z], [x1 + 0.012, -0.045, z + 0.018], [x0, -0.045, z + 0.018], [0, -1, 0]);        // rail underside
    q([x1, yB - yT, z], [x1, yB - yT, z - 0.04], [x1, -0.045, z - 0.04], [x1, -0.045, z], [1, 0, 0]);         // end of the wall
    q([x1 + 0.012, -0.045, z + 0.018], [x1 + 0.012, -0.045, z - 0.04], [x1 + 0.012, 0, z - 0.04], [x1 + 0.012, 0, z + 0.018], [1, 0, 0]);
    S.facadeM = M.trans(0, yT, 0);
    return mb.mesh();
  }

  S.init = function () {
    gl = G.gl;
    S.pTerr = G.program('terrain', TERR_VS, TERR_FS, ['aPos', 'aNrm', 'aMat']);
    S.pProp = G.program('prop', PROP_VS, PROP_FS, ['aPos', 'aNrm', 'aCol']);
    S.pDepth = G.program('sdepth', SDEPTH_VS, SDEPTH_FS, ['aPos']);
    S.terrain = terrainMesh();
    W.groundY = S.terrainH;   // feet, props and the tail now rest on the sculpted surface
    S.walls = wallMesh();
    S.slide = slideMesh();
    S.posts = slidePosts();
    S.log = logMesh();
    S.plants = plantMesh();
    S.pebble = pebbleMesh();
    S.fish = fishMesh();
    S.bucket = bucketMesh();
    S.sill = sillMesh();
    S.facade = facadeMesh();
    // pebble voronoi texture (centre vector + id + edge)
    S.texPeb = (function () {
      var Sz = 256, K = 14, rnd = A.RNG(61), px = [], py = [], r1 = [];
      for (var i = 0; i < K * K; i++) { px.push(((i % K) + 0.2 + rnd() * 0.6) / K); py.push((Math.floor(i / K) + 0.2 + rnd() * 0.6) / K); r1.push(rnd()); }
      var d = new Uint8Array(Sz * Sz * 4);
      for (var y = 0; y < Sz; y++) for (var x = 0; x < Sz; x++) {
        var u = (x + 0.5) / Sz, w = (y + 0.5) / Sz, cx = Math.floor(u * K), cy = Math.floor(w * K), b1 = 9, b2 = 9, bx = 0, by = 0, bi = 0;
        for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
          var id = (cx + ox + K) % K + ((cy + oy + K) % K) * K, dx = px[id] - u, dy = py[id] - w;
          dx -= Math.round(dx); dy -= Math.round(dy);
          var dd = dx * dx + dy * dy;
          if (dd < b1) { b2 = b1; b1 = dd; bx = dx; by = dy; bi = id; } else if (dd < b2) b2 = dd;
        }
        var o = (x + y * Sz) * 4, s1 = Math.sqrt(b1), s2 = Math.sqrt(b2);
        d[o] = A.clamp(0.5 + bx * K * 0.5, 0, 1) * 255; d[o + 1] = A.clamp(0.5 + by * K * 0.5, 0, 1) * 255; d[o + 2] = r1[bi] * 255; d[o + 3] = Math.min(255, 2 * s1 / (s1 + s2) * 255);
      }
      return G.texture(Sz, Sz, d, { mip: true });
    })();
    S.wetSpot = [0, 0, 0.2, 0];
    S.identity = M.ident();
  };

  S.setProp = function (F, model, kind, spec, spow, nscale, tint, sway) {
    var u = S.pProp.u;
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniform4f(u.uMatl, kind, spec, spow, nscale);
    gl.uniform4f(u.uTint, tint[0], tint[1], tint[2], tint[3] === undefined ? 1 : tint[3]);
    if (sway) gl.uniform4f(u.uSway, sway[0], sway[1], sway[2], sway[3]); else gl.uniform4f(u.uSway, 0, 0, 0, 0);
    gl.uniform1f(u.uClip, 99);
  };

  // static environment (opaque)
  S.draw = function (F) {
    var p = S.pTerr, u = p.u;
    gl.useProgram(p.prog); F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    G.tex(2, S.texPeb, u.uPeb);
    gl.uniform4fv(u.uWetSpot, S.wetSpot);
    G.draw(p, S.terrain);
    G.draw(p, S.walls);
    p = S.pProp; u = p.u;
    gl.useProgram(p.prog); F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    gl.disable(gl.CULL_FACE);
    S.setProp(F, S.identity, 2, 0.5, 60, 2.0, [1, 1, 1, 1]);
    G.draw(p, S.slide);
    S.setProp(F, S.identity, 1, 0.05, 12, 3.0, [1, 1, 1, 1]);
    G.draw(p, S.posts);
    G.draw(p, S.log);
    S.setProp(F, S.identity, 1, 0.12, 20, 1.3, [1, 1, 1, -1]);
    G.draw(p, S.sill);
    S.setProp(F, S.facadeM, 6, 0.10, 18, 1.0, [1, 1, 1, -1]);
    G.draw(p, S.facade);
    S.setProp(F, S.identity, 3, 0.12, 24, 6.0, [1, 1, 1, 1], [0.05, 1.6, 0.0, 0.1]);
    G.draw(p, S.plants);
    gl.enable(gl.CULL_FACE);
  };
  S.drawDepth = function (F) {
    var p = S.pDepth;
    gl.useProgram(p.prog);
    gl.uniformMatrix4fv(p.u.uVP, false, F.vp);
    gl.uniformMatrix4fv(p.u.uModel, false, S.identity);
    gl.disable(gl.CULL_FACE);
    G.draw(p, S.slide); G.draw(p, S.posts); G.draw(p, S.log); G.draw(p, S.plants);
    gl.enable(gl.CULL_FACE);
  };
})();
