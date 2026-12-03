// a07 — water surface, waterline on the acrylic, particles (droplets, bubbles, motes), drops on the glass, final composite.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var G = A.G, V = A.V, M = A.M, W = A.World;
  var FX = (A.FX = {});
  var gl;

  var WATER_VS = [
    'attribute vec3 aPos;',      // x, z, depth
    'uniform mat4 uVP;',
    'uniform float uTime;',
    'uniform vec4 uRip[6];',
    'varying vec3 vW; varying float vDepth;',
    'float waveHv(vec2 p){',
    '  float t = uTime;',
    '  float h = sin(p.x * 9.0 + t * 1.7) * 0.0022 + sin(p.y * 13.0 - t * 2.1 + p.x * 4.0) * 0.0016 + sin((p.x + p.y) * 21.0 + t * 3.3) * 0.0009;',
    '  for (int i = 0; i < 6; i++) {',
    '    vec4 r = uRip[i]; float age = t - r.z;',
    '    if (r.w > 0.0 && age > 0.0 && age < 6.0) {',
    '      float d = distance(p, r.xy); float front = age * 0.55;',
    '      float env = exp(-age * 0.75) * smoothstep(front + 0.05, front - 0.12, d) / (1.0 + d * 5.0);',
    '      h += sin((d - front) * 46.0) * 0.011 * r.w * env;',
    '    }',
    '  }',
    '  return h;',
    '}',
    'void main(){ vec3 w = vec3(aPos.x, waveHv(aPos.xy), aPos.y); vW = w; vDepth = aPos.z; gl_Position = uVP * vec4(w, 1.0); }'
  ].join('\n');
  var WATER_FS = [
    A.GLSL_COMMON,
    'uniform sampler2D uRefl;',
    'uniform vec3 uReflOn;',      // enabled, 1/w, 1/h
    'varying vec3 vW; varying float vDepth;',
    'void main(){',
    '  vec2 p = vW.xz; float e = 0.012;',
    '  float h0 = waveH(p), hx = waveH(p + vec2(e, 0.0)), hz = waveH(p + vec2(0.0, e));',
    '  vec3 N = normalize(vec3(-(hx - h0) / e, 1.0, -(hz - h0) / e));',
    '  vec4 d1 = texture2D(uNoise, p * 1.3 + vec2(uTime * 0.021, uTime * 0.013));',
    '  vec4 d2 = texture2D(uNoise, p * 3.7 - vec2(uTime * 0.034, -uTime * 0.027));',
    '  N = normalize(N + vec3(d1.r + d2.r - 1.0, 0.0, d1.g + d2.g - 1.0) * 0.13);',
    '  vec3 Vv = normalize(uCam - vW);',
    '  float fr = 0.02 + 0.98 * pow(1.0 - max(dot(N, Vv), 0.0), 5.0);',
    '  vec3 R = reflect(-Vv, N);',
    '  vec3 env = mix(vec3(0.085, 0.078, 0.068), vec3(0.33, 0.36, 0.38), smoothstep(-0.05, 0.6, R.y)) * 1.2;',
    '  if (uReflOn.x > 0.5) {',
    '    vec2 suv = gl_FragCoord.xy * uReflOn.yz;',
    '    suv += N.xz * vec2(0.035, 0.09);',
    '    vec3 rc = texture2D(uRefl, vec2(suv.x, suv.y)).rgb;',
    '    env = rc * rc;',          // stored tone-mapped
    '  }',
    '  float sd = max(dot(R, uSun), 0.0);',
    '  env += uSunC * (pow(sd, 420.0) * 7.0 + pow(sd, 40.0) * 0.10);',
    '  float shallow = smoothstep(0.0, 0.03, vDepth);',
    '  float a = clamp(fr * 1.05 + 0.06, 0.0, 1.0) * shallow;',
    // gentle shore foam line
    '  float foam = smoothstep(0.03, 0.006, vDepth) * smoothstep(0.0, 0.006, vDepth) * (0.5 + 0.5 * sin(uTime * 1.6 + p.y * 30.0)) * d2.b;',
    '  vec3 col = tone(env);',
    '  col = mix(col, vec3(0.9), foam * 0.5);',
    '  gl_FragColor = vec4(col, max(a, foam * 0.4));',
    '}'
  ].join('\n');

  // meniscus line where the surface meets the front acrylic
  var LINE_VS = [
    'attribute vec2 aPos;',     // x, v (0 top .. 1 bottom)
    'uniform mat4 uVP;',
    'uniform vec4 uRip[6];',
    'uniform float uTime, uZ;',
    'varying float vV;',
    'float waveHv(vec2 p){',
    '  float t = uTime;',
    '  float h = sin(p.x * 9.0 + t * 1.7) * 0.0022 + sin(p.y * 13.0 - t * 2.1 + p.x * 4.0) * 0.0016 + sin((p.x + p.y) * 21.0 + t * 3.3) * 0.0009;',
    '  for (int i = 0; i < 6; i++) {',
    '    vec4 r = uRip[i]; float age = t - r.z;',
    '    if (r.w > 0.0 && age > 0.0 && age < 6.0) {',
    '      float d = distance(p, r.xy); float front = age * 0.55;',
    '      float env = exp(-age * 0.75) * smoothstep(front + 0.05, front - 0.12, d) / (1.0 + d * 5.0);',
    '      h += sin((d - front) * 46.0) * 0.011 * r.w * env;',
    '    }',
    '  }',
    '  return h;',
    '}',
    'void main(){ float y = waveHv(vec2(aPos.x, uZ)) * 1.6 + mix(0.006, -0.02, aPos.y); vV = aPos.y; gl_Position = uVP * vec4(aPos.x, y, uZ + 0.001, 1.0); }'
  ].join('\n');
  var LINE_FS = [
    'varying float vV;',
    'void main(){',
    '  float line = smoothstep(0.0, 0.18, vV) * smoothstep(0.42, 0.22, vV);',
    '  float under = smoothstep(0.3, 0.5, vV) * (1.0 - vV);',
    '  vec3 c = vec3(0.85, 0.95, 0.95) * line + vec3(0.02, 0.07, 0.07) * under;',
    '  gl_FragColor = vec4(c, line * 0.75 + under * 0.5);',
    '}'
  ].join('\n');

  var PART_VS = [
    'attribute vec3 aPos;',
    'attribute vec4 aPar;',     // size(m), kind, alpha, seed
    'uniform mat4 uVP;',
    'uniform float uPxK;',
    'varying vec4 vPar; varying vec3 vW;',
    'void main(){',
    '  vec4 c = uVP * vec4(aPos, 1.0);',
    '  gl_Position = c;',
    '  gl_PointSize = clamp(aPar.x * uPxK / max(c.w, 0.01), 1.0, 220.0);',
    '  vPar = aPar; vW = aPos;',
    '}'
  ].join('\n');
  var PART_FS = [
    A.GLSL_COMMON,
    'varying vec4 vPar; varying vec3 vW;',
    'void main(){',
    '  vec2 q = gl_PointCoord * 2.0 - 1.0;',
    '  float r2 = dot(q, q);',
    '  if (r2 > 1.0) discard;',
    '  float kind = vPar.y, a = vPar.z;',
    '  vec3 col; float al;',
    '  vec3 key = uSunC;',
    '  if (kind < 0.5) {',           // airborne water drop: tiny lens, bright speck + dark lower rim
    '    float z = sqrt(1.0 - r2);',
    '    vec3 n = vec3(q.x, -q.y, z);',
    '    float sp = pow(max(dot(n, normalize(vec3(-0.4, 0.75, 0.55))), 0.0), 18.0);',
    '    float rim = smoothstep(0.35, 1.0, r2);',
    '    col = mix(vec3(0.55, 0.62, 0.64), vec3(0.92, 0.97, 1.0), smoothstep(-0.9, 0.4, -n.y)) * (uSkyC * 1.5 + key * 0.42) + key * sp * 2.2;',
    '    al = a * (0.16 + 0.5 * rim + sp);',
    '  } else if (kind < 1.5) {',    // bubble under water: bright ring, clear middle
    '    float ring = smoothstep(0.45, 0.95, r2);',
    '    float sp = smoothstep(0.25, 0.0, length(q - vec2(-0.35, -0.4)));',
    '    col = vec3(0.75, 0.92, 0.95) * (0.35 + ring) * key * 0.6 + vec3(1.0) * sp;',
    '    al = a * (0.18 + 0.6 * ring + sp);',
    '    col = waterFog(col, vW);',
    '  } else if (kind < 2.5) {',    // spray / foam puff
    '    col = vec3(0.86, 0.90, 0.92) * (uSkyC * 1.6 + key * 0.45);',
    '    al = a * (1.0 - r2) * (1.0 - r2);',
    '  } else if (kind < 3.5) {',    // drifting mote in the water
    '    col = waterFog(vec3(0.75, 0.80, 0.70) * key * 0.5, vW);',
    '    al = a * (1.0 - r2);',
    '  } else if (kind < 4.5) {',    // crumb / sand grain
    '    col = vec3(0.50, 0.42, 0.30) * (uSkyC + key * 0.7);',
    '    al = a;',
    '  } else {',                    // glint of light off something wet
    '    vec2 aq = abs(q);',
    '    float ray = exp(-aq.x * 5.0 - aq.y * 42.0) + exp(-aq.y * 5.0 - aq.x * 42.0);',
    '    col = vec3(2.6, 2.5, 2.2);',
    '    al = a * clamp(exp(-r2 * 26.0) + ray * 0.85, 0.0, 1.0) * (1.0 - r2);',
    '  }',
    '  gl_FragColor = vec4(tone(col), al);',
    '}'
  ].join('\n');

  // drops sitting on the acrylic → normal/thickness buffer
  var DROP_VS = [
    'attribute vec2 aPos; attribute vec4 aPar;',   // corner, (cx, cy, rx, ry)
    'varying vec2 vQ; varying float vR;',
    'void main(){ vQ = aPos; vR = aPar.w * 0.5; gl_Position = vec4(aPar.xy + aPos * aPar.zw, 0.0, 1.0); }'
  ].join('\n');
  var DROP_FS = [
    'varying vec2 vQ; varying float vR;',
    'void main(){',
    '  float r2 = dot(vQ, vQ); if (r2 > 1.0) discard;',
    '  vec2 n = vQ * (0.35 + 0.65 * r2);',
    '  gl_FragColor = vec4(n * 0.5 + 0.5, clamp(vR / 0.06, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  var POST_VS = 'attribute vec2 aPos; varying vec2 vUv; void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';
  var POST_FS = [
    'uniform sampler2D uScene, uDrops;',
    'uniform vec4 uPost;',      // drops on, aspect, vignette, time
    'varying vec2 vUv;',
    'void main(){',
    '  vec2 uv = vUv;',
    '  vec3 add = vec3(0.0); float dark = 0.0;',
    '  if (uPost.x > 0.5) {',
    '    vec4 d = texture2D(uDrops, uv);',
    '    if (d.a > 0.02) {',
    '      vec2 n = (d.rg - 0.5) * 2.0;',
    // a drop is a small lens: it shows the scene behind it upside-down and shrunken
    '      float R = d.b * 0.06, nl = length(n);',
    '      uv = uv - n * vec2(R / uPost.y, R) * 1.9;',
    '      float sp = smoothstep(0.30, 0.0, length(n - vec2(-0.30, 0.42)));',
    '      add = vec3(0.95, 0.98, 1.0) * sp * 0.85 + vec3(0.5, 0.55, 0.55) * smoothstep(0.35, 0.9, dot(n, vec2(0.25, -0.85))) * 0.35;',
    '      dark = smoothstep(0.25, 0.95, dot(n, vec2(-0.2, 0.8))) * 0.30 + smoothstep(0.80, 1.0, nl) * 0.30;',
    '    }',
    '  }',
    '  vec3 c = texture2D(uScene, clamp(uv, 0.001, 0.999)).rgb;',
    '  c = c * (1.0 - dark) + add;',
    // viewing through a thick acrylic panel: faint cool lift + vignette
    '  vec2 q = vUv - 0.5;',
    '  float vig = 1.0 - dot(q, q) * uPost.z;',
    '  c *= vig;',
    '  c = mix(c, c * c * (3.0 - 2.0 * c), 0.35);',
    '  gl_FragColor = vec4(c, 1.0);',
    '}'
  ].join('\n');

  var MAXP = 1400, MAXD = 90;
  FX.init = function () {
    gl = G.gl;
    FX.pWater = G.program('water', WATER_VS, WATER_FS, ['aPos']);
    FX.pLine = G.program('wline', LINE_VS, LINE_FS, ['aPos']);
    FX.pPart = G.program('part', PART_VS, PART_FS, ['aPos', 'aPar']);
    FX.pDrop = G.program('drop', DROP_VS, DROP_FS, ['aPos', 'aPar']);
    FX.pPost = G.program('post', POST_VS, POST_FS, ['aPos']);
    // water grid
    var x0 = -0.02, x1 = W.POOL_X1 + 0.12, z0 = W.BACK_Z - 0.05, z1 = W.GLASS_Z, nx = 60, nz = 56;
    var pos = [], idx = [], i, j;
    for (j = 0; j <= nz; j++) for (i = 0; i <= nx; i++) {
      var x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
      pos.push(x, z, Math.max(0, -A.Scene.terrainH(x, z)));
    }
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
      var a = j * (nx + 1) + i, b = a + nx + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    FX.water = G.mesh({ aPos: { data: new Float32Array(pos), size: 3 } }, new Uint16Array(idx));
    // waterline ribbon
    var lp = [], li = [], NL = 120;
    var sx = 0.105;
    for (i = 0; i <= NL; i++) {
      var xx = A.mix(sx, x1, i / NL);
      lp.push(xx, 0, xx, 1);
      if (i < NL) li.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    FX.line = G.mesh({ aPos: { data: new Float32Array(lp), size: 2 } }, new Uint16Array(li));
    // particles
    FX.pp = new Float32Array(MAXP * 3); FX.pa = new Float32Array(MAXP * 4);
    FX.pmesh = G.mesh({ aPos: { data: FX.pp, size: 3 }, aPar: { data: FX.pa, size: 4 } }, null, true);
    FX.parts = [];
    // glass drops (two triangles each)
    FX.dq = new Float32Array(MAXD * 12); FX.dpar = new Float32Array(MAXD * 24);
    var corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
    for (i = 0; i < MAXD; i++) for (j = 0; j < 12; j++) FX.dq[i * 12 + j] = corners[j];
    FX.dmesh = G.mesh({ aPos: { data: FX.dq, size: 2 }, aPar: { data: FX.dpar, size: 4 } }, null, true);
    FX.drops = [];
    FX.dropT = G.target(1024, 768, false, { clamp: true });
    FX.rip = new Float32Array(24); FX.ripI = 0;
    // motes drifting in the pool forever
    for (i = 0; i < 70; i++) FX.parts.push(mote(true));
  };

  function mote() {
    return { k: 3, p: [A.mix(0.3, W.POOL_X1 - 0.1, Math.random()), -0.05 - Math.random() * 0.45, A.mix(W.BACK_Z + 0.2, W.GLASS_Z - 0.05, Math.random())], v: [0, 0, 0], s: 0.004 + Math.random() * 0.005, a: 0.25 + Math.random() * 0.3, life: 1e9, seed: Math.random() * 100 };
  }

  // ---------- emitters ----------
  FX.ripple = function (x, z, strength) {
    var i = FX.ripI; FX.ripI = (FX.ripI + 1) % 6;
    FX.rip[i * 4] = x; FX.rip[i * 4 + 1] = z; FX.rip[i * 4 + 2] = FX.time; FX.rip[i * 4 + 3] = strength;
  };
  FX.emit = function (o) { if (FX.parts.length < MAXP - 4) FX.parts.push(o); };
  FX.splash = function (p, power) {
    var n = Math.floor(26 * power) + 8, i;
    for (i = 0; i < n; i++) {
      var a = Math.random() * 6.283, sp = (0.3 + Math.random() * 1.5) * Math.sqrt(power), up = (0.9 + Math.random() * 1.7) * Math.sqrt(power);
      FX.emit({ k: 0, p: [p[0] + Math.cos(a) * 0.03, 0.005, p[2] + Math.sin(a) * 0.03], v: [Math.cos(a) * sp * 0.5, up, Math.sin(a) * sp * 0.5], s: 0.0035 + Math.random() * 0.0065 * Math.min(power, 1.8), a: 0.95, life: 2.5, g: 1 });
    }
    for (i = 0; i < 8 * power + 3; i++) {
      FX.emit({ k: 2, p: [p[0] + (Math.random() - 0.5) * 0.1, 0.02, p[2] + (Math.random() - 0.5) * 0.1], v: [(Math.random() - 0.5) * 0.3, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3], s: 0.07 + Math.random() * 0.09 * power, a: 0.55, life: 0.5 + Math.random() * 0.4, fade: 1 });
    }
    for (i = 0; i < 30 * power + 6; i++) {
      FX.emit({ k: 1, p: [p[0] + (Math.random() - 0.5) * 0.12, -0.02 - Math.random() * 0.22 * power, p[2] + (Math.random() - 0.5) * 0.12], v: [(Math.random() - 0.5) * 0.2, -0.3 * Math.random(), (Math.random() - 0.5) * 0.2], s: 0.004 + Math.random() * 0.011, a: 0.9, life: 4, seed: Math.random() * 100 });
    }
    FX.ripple(p[0], p[2], Math.min(2.2, 0.8 + power));
  };
  FX.bubble = function (p, size) {
    FX.emit({ k: 1, p: [p[0], p[1], p[2]], v: [(Math.random() - 0.5) * 0.05, 0.02, (Math.random() - 0.5) * 0.05], s: size || (0.0025 + Math.random() * 0.004), a: 0.85, life: 5, seed: Math.random() * 100 });
  };
  FX.drop = function (p, v, size) {
    FX.emit({ k: 0, p: [p[0], p[1], p[2]], v: [v[0], v[1], v[2]], s: size || 0.006, a: 0.9, life: 2.5, g: 1 });
  };
  FX.crumb = function (p) {
    FX.emit({ k: 4, p: [p[0], p[1], p[2]], v: [(Math.random() - 0.5) * 0.3, 0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3], s: 0.003 + Math.random() * 0.003, a: 1, life: 1.2, g: 1 });
  };
  // a drop landing on the acrylic at world (x, y) on the glass plane
  FX.glassDrop = function (x, y, r) {
    if (FX.drops.length >= MAXD) FX.drops.shift();
    FX.drops.push({ x: x, y: y, r: r, vy: 0, life: 9 + Math.random() * 8, wob: Math.random() * 10, hold: 0.4 + Math.random() * 2.5 });
  };

  FX.update = function (dt, time) {
    FX.time = time;
    var ps = FX.parts, i, p;
    for (i = ps.length - 1; i >= 0; i--) {
      p = ps[i];
      p.life -= dt;
      if (p.k === 0 || p.k === 4) {
        p.v[1] -= 6.5 * dt;
        p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
        var gy = W.baseY(p.p[0], p.p[2]);
        if (p.p[2] > W.GLASS_Z - 0.01 && p.k === 0) {
          // hits the acrylic and stays there as a bead
          if (p.glass !== false && Math.random() < 0.6) FX.glassDrop(p.p[0], p.p[1], Math.min(0.0075, p.s * (0.7 + Math.random() * 0.9)));
          p.life = -1;
        } else if (gy < 0 && p.p[1] < 0 && p.v[1] < 0) {
          if (p.s > 0.009 && Math.random() < 0.25) FX.ripple(p.p[0], p.p[2], 0.25);
          p.life = -1;
        } else if (p.p[1] < gy) { p.life = -1; }
      } else if (p.k === 1) {
        p.v[1] = A.damp(p.v[1], 0.22 + p.s * 22, 4, dt);
        p.v[0] = A.damp(p.v[0], Math.sin(time * 7 + p.seed) * 0.05, 5, dt);
        p.v[2] = A.damp(p.v[2], Math.cos(time * 6 + p.seed) * 0.05, 5, dt);
        p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
        if (p.p[1] > -0.004) p.life = -1;
      } else if (p.k === 2) {
        p.v[1] -= 2.5 * dt;
        p.p[0] += p.v[0] * dt; p.p[1] += p.v[1] * dt; p.p[2] += p.v[2] * dt;
        p.a = Math.max(0, p.a - dt * 1.1); p.s += dt * 0.12;
      } else if (p.k === 5) {
        p.a = Math.sin(Math.PI * A.sat(p.life / p.life0));
      } else if (p.k === 3) {
        p.p[0] += Math.sin(time * 0.23 + p.seed) * 0.012 * dt; p.p[1] += Math.cos(time * 0.31 + p.seed * 1.3) * 0.008 * dt; p.p[2] += Math.sin(time * 0.17 + p.seed * 2.1) * 0.01 * dt;
      }
      if (p.life <= 0) { ps[i] = ps[ps.length - 1]; ps.pop(); }
    }
    // beads on the glass: sit, then run down
    var ds = FX.drops;
    for (i = ds.length - 1; i >= 0; i--) {
      var d = ds[i];
      d.life -= dt; d.hold -= dt;
      if (d.hold < 0) { d.vy = Math.min(0.5, d.vy + dt * (0.08 + d.r * 14)); d.y -= d.vy * dt; d.x += Math.sin(time * 3 + d.wob) * 0.004 * dt * (d.vy * 10); if (Math.random() < dt * 0.6) { d.hold = 0.2 + Math.random() * 1.2; d.vy *= 0.2; } }
      if (d.life < 0 || d.y < W.FLOOR_Y - 0.2) { ds.splice(i, 1); }
    }
  };

  FX.drawWater = function (F, reflTex) {
    var p = FX.pWater, u = p.u;
    gl.useProgram(p.prog); F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    if (reflTex) { G.tex(3, reflTex.tex, u.uRefl); gl.uniform3f(u.uReflOn, 1, 1 / F.w, 1 / F.h); }
    else { G.tex(3, F.shadowTex, u.uRefl); gl.uniform3f(u.uReflOn, 0, 0, 0); }
    G.draw(p, FX.water);
    p = FX.pLine; u = p.u;
    gl.useProgram(p.prog);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    gl.uniform1f(u.uTime, F.time); gl.uniform1f(u.uZ, W.GLASS_Z);
    gl.uniform4fv(u.uRip, F.rip);
    G.draw(p, FX.line);
  };

  // which: 0 = underwater kinds (bubbles, motes), 1 = airborne
  FX.drawParticles = function (F, which) {
    var ps = FX.parts, n = 0, pp = FX.pp, pa = FX.pa;
    for (var i = 0; i < ps.length && n < MAXP; i++) {
      var q = ps[i];
      var uw = (q.k === 1 || q.k === 3) ? 0 : 1;
      if (uw !== which) continue;
      pp[n * 3] = q.p[0]; pp[n * 3 + 1] = q.p[1]; pp[n * 3 + 2] = q.p[2];
      pa[n * 4] = q.s; pa[n * 4 + 1] = q.k; pa[n * 4 + 2] = q.a * (q.fade ? A.sat(q.life * 3) : 1); pa[n * 4 + 3] = q.seed || 0;
      n++;
    }
    if (!n) return;
    var p = FX.pPart, u = p.u;
    gl.useProgram(p.prog); F.apply(p);
    gl.uniformMatrix4fv(u.uVP, false, F.vp);
    gl.uniform1f(u.uPxK, F.pxK);
    gl.bindBuffer(gl.ARRAY_BUFFER, FX.pmesh.attrs.aPos.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pp.subarray(0, n * 3));
    gl.bindBuffer(gl.ARRAY_BUFFER, FX.pmesh.attrs.aPar.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pa.subarray(0, n * 4));
    G.bindMesh(p, FX.pmesh);
    gl.drawArrays(gl.POINTS, 0, n);
  };

  // render beads into the drop buffer; returns true if any
  FX.renderDrops = function (F) {
    var ds = FX.drops;
    if (!ds.length) return false;
    var n = 0, par = FX.dpar;
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      var c = M.proj(F.vp, [d.x, d.y, W.GLASS_Z]);
      if (c[3] <= 0) continue;
      var ry = d.r * F.pxPerGlass / F.h * 2 * (1 + Math.min(0.5, d.vy * 3)), rx = d.r * F.pxPerGlass / F.w * 2;
      var fade = A.sat(d.life * 0.7);
      for (var k = 0; k < 6; k++) { par[n * 24 + k * 4] = c[0]; par[n * 24 + k * 4 + 1] = c[1]; par[n * 24 + k * 4 + 2] = rx * fade; par[n * 24 + k * 4 + 3] = ry * fade; }
      n++;
    }
    G.bindTarget(FX.dropT);
    gl.clearColor(0.5, 0.5, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!n) return false;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    var p = FX.pDrop;
    gl.useProgram(p.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, FX.dmesh.attrs.aPar.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, par.subarray(0, n * 24));
    G.bindMesh(p, FX.dmesh);
    gl.drawArrays(gl.TRIANGLES, 0, n * 6);
    return true;
  };

  FX.post = function (sceneT, hasDrops, cw, ch, time) {
    G.bindTarget(null, cw, ch);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    var p = FX.pPost, u = p.u;
    gl.useProgram(p.prog);
    G.tex(0, sceneT.tex, u.uScene); G.tex(1, FX.dropT.tex, u.uDrops);
    gl.uniform4f(u.uPost, hasDrops ? 1 : 0, cw / ch, 0.55, time);
    G.draw(p, G.fsTri());
  };
})();
