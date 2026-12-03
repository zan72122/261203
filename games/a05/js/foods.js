// a05 — things from the garden: carrot, dandelion, leaf, wicker basket, soil crumbs.
// Every mesh is generated here by hand; no models, no textures.
(function () {
  'use strict';
  var A = window.A05, M = A.M, G = A.G, S = A.Shaders;

  // ---------------------------------------------------------------- shader
  var VS = 'precision highp float;\n' + [
    'attribute vec3 aPos, aNrm;',
    'attribute vec4 aCol;', // rgb, along(0..1 on the eating axis)
    'attribute vec2 aUV;',
    'uniform mat4 uVP, uModel;',
    'uniform vec4 uBend;',  // xy bend vector (local), z = axis length, w = sway phase
    'varying vec3 vN, vPos, vLoc;',
    'varying vec4 vCol;',
    'varying vec2 vUV;',
    'void main(){',
    '  vec3 p = aPos;',
    '  float s = clamp(p.z/max(uBend.z, 0.01), 0.0, 1.5);',
    '  p.xy += uBend.xy*s*s*uBend.z;',
    '  vec4 w = uModel*vec4(p,1.0);',
    '  vN = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz)*aNrm);',
    '  vPos = w.xyz; vLoc = aPos; vCol = aCol; vUV = aUV;',
    '  gl_Position = uVP*w;',
    '}'
  ].join('\n');
  var FS = '#extension GL_OES_standard_derivatives : enable\nprecision highp float;\n' + [
    'uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol, uCamPos;',
    'uniform vec4 uOcc[' + S.NOCC + '];',
    'uniform sampler2D uNoise;',
    'uniform vec3 uMat;',   // material id, eaten (along units), shadow strength
    'varying vec3 vN, vPos, vLoc;',
    'varying vec4 vCol;',
    'varying vec2 vUV;',
    'vec3 tonemap(vec3 c){ c = max(c,0.0); c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0), vec3(1.0/2.2)); }',
    'float occShadow(vec3 p){',
    '  float s = 1.0;',
    '  for(int i=0;i<' + S.NOCC + ';i++){',
    '    vec4 o = uOcc[i];',
    '    vec3 d = o.xyz - p;',
    '    float t = dot(d, uSunDir);',
    '    float dist = length(d - uSunDir*t);',
    '    float pen = 0.10*o.w + max(t,0.0)*0.075 + 0.06;',
    '    float lit = smoothstep(o.w - pen, o.w + pen*0.7, dist);',
    '    s *= mix(1.0, lit, smoothstep(-0.2*o.w, 0.3*o.w, t));',
    '  }',
    '  return s;',
    '}',
    'void main(){',
    '  float mat = uMat.x;',
    '  if(vCol.a < uMat.y) discard;',
    '  vec3 N = normalize(vN);',
    '  vec3 V = normalize(uCamPos - vPos), L = uSunDir;',
    '  vec3 alb = vCol.rgb;',
    '  float spec = 0.0, trans = 0.0, rough = 20.0;',
    '  if(mat < 0.5){',
    // carrot: fine root rings, a few darker pores
    '    float n = texture2D(uNoise, vec2(vUV.x*1.5, vUV.y*0.35)).r;',
    '    float n2 = texture2D(uNoise, vec2(vUV.x*5.0, vUV.y*1.9)).g;',
    '    float ring = smoothstep(0.6, 0.95, sin(vUV.y*52.0 + n*3.0 + n2*2.0)*0.5+0.5);',
    '    alb *= 1.0 - 0.30*ring*(0.4 + 0.6*n2);',
    '    alb *= 0.93 + 0.08*n + 0.08*n2;',
    '    spec = 0.10; rough = 14.0;',
    '  } else if(mat < 1.5){',
    // leaves / stems: veins, light through the blade
    '    if(!gl_FrontFacing) N = -N;',
    '    float n = texture2D(uNoise, vUV*vec2(1.3,2.1)).g;',
    '    float vein = smoothstep(0.10, 0.0, abs(fract(vUV.y*7.0 + abs(vUV.x-0.5)*5.0) - 0.5))*smoothstep(0.03, 0.2, abs(vUV.x-0.5));',
    '    alb *= 0.85 + 0.3*n;',
    '    alb = mix(alb, alb*1.5 + 0.04, vein*0.35);',
    '    trans = 0.9; spec = 0.12; rough = 26.0;',
    '  } else if(mat < 2.5){',
    // wicker weave
    '    vec2 g = vUV*vec2(46.0, 15.0);',
    '    float row = floor(g.y);',
    '    float u = g.x + mod(row, 2.0)*0.5;',
    '    float over = sin(u*3.14159);',
    '    float strand = abs(fract(g.y) - 0.5);',
    '    float hgt = over*0.5 + (0.5 - strand);',
    '    float n = texture2D(uNoise, vUV*vec2(9.0, 5.0)).b;',
    '    alb *= 0.55 + 0.55*clamp(hgt + 0.35, 0.0, 1.0);',
    '    alb *= 0.8 + 0.4*n;',
    '    alb *= mix(0.45, 1.0, smoothstep(0.0, 0.14, strand));',
    '    N = normalize(N + vec3(0.0, (0.5 - fract(g.y))*0.6, 0.0)*abs(over));',
    '    spec = 0.10; rough = 18.0;',
    '  } else if(mat < 3.5){',
    // petals: soft, a bit of glow
    '    if(!gl_FrontFacing) N = -N;',
    '    trans = 0.7; spec = 0.03;',
    '  } else if(mat < 4.5){',
    // cut carrot face: pale core with a star
    '    float r = length(vUV - 0.5)*2.0;',
    '    float a = atan(vUV.y-0.5, vUV.x-0.5);',
    '    vec3 core = mix(vec3(0.95,0.60,0.20), vec3(0.90,0.42,0.07), smoothstep(0.25, 0.55, r + 0.08*sin(a*7.0)));',
    '    alb = mix(core, vec3(0.86,0.36,0.05), smoothstep(0.7,0.95,r));',
    '    spec = 0.2; rough = 30.0;',
    '  }',
    '  else { spec = 0.0; }',
    '  float NL = dot(N,L);',
    '  float sh = mix(1.0, occShadow(vPos), uMat.z);',
    '  float diff = clamp((NL+0.25)/1.25, 0.0, 1.0);',
    '  vec3 amb = mix(uGndCol, uSkyCol, N.y*0.5+0.5);',
    '  vec3 H = normalize(L+V);',
    '  vec3 col = alb*(uSunCol*diff*sh + amb*0.9);',
    '  col += alb*vec3(1.2,1.4,0.5)*uSunCol*clamp(-NL,0.0,1.0)*trans*0.5*sh;',
    '  col += uSunCol*pow(max(dot(N,H),0.0), rough)*spec*sh;',
    '  gl_FragColor = vec4(tonemap(col), 1.0);',
    '}'
  ].join('\n');

  // particles (soil clods, crumbs, dust): instanced camera-facing discs
  var PVS = 'precision highp float;\n' + [
    'attribute vec2 aCorner;',
    'attribute vec4 aP;',  // xyz, size
    'attribute vec4 aC;',  // rgb, alpha
    'uniform mat4 uVP;',
    'uniform vec3 uCamR, uCamU;',
    'varying vec2 vQ;',
    'varying vec4 vC;',
    'void main(){',
    '  vec3 p = aP.xyz + (uCamR*aCorner.x + uCamU*aCorner.y)*aP.w;',
    '  vQ = aCorner; vC = aC;',
    '  gl_Position = uVP*vec4(p,1.0);',
    '}'
  ].join('\n');
  var PFS = 'precision highp float;\n' + [
    'varying vec2 vQ;',
    'varying vec4 vC;',
    'uniform vec3 uSunCol, uSkyCol;',
    'uniform vec2 uLd;',
    'vec3 tonemap(vec3 c){ c = max(c,0.0); c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0), vec3(1.0/2.2)); }',
    'void main(){',
    '  float r2 = dot(vQ,vQ);',
    '  if(r2 > 1.0) discard;',
    '  float z = sqrt(1.0 - r2);',
    '  float soft = step(vC.a, 0.99);', // alpha<1 => soft dust puff
    '  float nl = clamp(dot(vec3(vQ, z), normalize(vec3(uLd, 0.55)))*0.6+0.4, 0.0, 1.0);',
    '  vec3 col = vC.rgb*(uSunCol*mix(nl, 0.7, soft) + uSkyCol*0.6);',
    '  float a = mix(1.0, vC.a*(1.0 - r2), soft);',
    '  gl_FragColor = vec4(tonemap(col), a);',
    '}'
  ].join('\n');

  // ---------------------------------------------------------------- mesh kit
  function MeshB() { this.v = []; this.i = []; }
  MeshB.prototype.vert = function (p, n, c, along, u, v) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], along, u, v);
    return this.v.length / 12 - 1;
  };
  MeshB.prototype.quad = function (a, b, c, d) { this.i.push(a, b, c, b, d, c); };
  // tube along a path: fn(t) -> {p:[x,y,z], r:radius, c:[r,g,b], along}
  MeshB.prototype.tube = function (fn, segs, sides, capEnd) {
    var rings = [], k, j;
    var prevU = null;
    for (k = 0; k <= segs; k++) {
      var t = k / segs, a = fn(t), b = fn(Math.min(1, t + 0.01)), a0 = fn(Math.max(0, t - 0.01));
      var tan = M.norm(M.sub(b.p, a0.p));
      var up = prevU || (Math.abs(tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
      var sx = M.norm(M.cross(up, tan)), sy = M.cross(tan, sx);
      prevU = sy;
      var ring = [];
      // slope of the radius for the normal
      var dr = (b.r - a0.r) / Math.max(1e-4, M.dist(b.p, a0.p));
      for (j = 0; j <= sides; j++) {
        var ang = j / sides * Math.PI * 2;
        var nn = M.add(M.mul(sx, Math.cos(ang)), M.mul(sy, Math.sin(ang)));
        var pos = M.add(a.p, M.mul(nn, a.r));
        var nrm = M.norm(M.sub(nn, M.mul(tan, dr)));
        ring.push(this.vert(pos, nrm, a.c, a.along, j / sides, t));
      }
      rings.push(ring);
    }
    for (k = 0; k < segs; k++) for (j = 0; j < sides; j++)
      this.quad(rings[k][j], rings[k][j + 1], rings[k + 1][j], rings[k + 1][j + 1]);
    if (capEnd) {
      var e = fn(1), e0 = fn(0.98), tn = M.norm(M.sub(e.p, e0.p));
      var ci = this.vert(M.add(e.p, M.mul(tn, e.r * 0.35)), tn, e.c, e.along, 0.5, 1);
      for (j = 0; j < sides; j++) this.i.push(rings[segs][j], rings[segs][j + 1], ci);
    }
  };
  MeshB.prototype.flat = function (p0, p1, p2, p3, n, c0, c1, al0, al1) {
    var a = this.vert(p0, n, c0, al0, 0, 0), b = this.vert(p1, n, c0, al0, 1, 0);
    var c = this.vert(p2, n, c1, al1, 0, 1), d = this.vert(p3, n, c1, al1, 1, 1);
    this.quad(a, b, c, d);
  };
  MeshB.prototype.build = function () {
    return { vb: G.buffer(new Float32Array(this.v)), ib: G.buffer(new Uint16Array(this.i), G.gl.ELEMENT_ARRAY_BUFFER), n: this.i.length };
  };

  // ---- carrot: tip at z=0 (bitten first), crown at 13, feathery top to 23 ----
  var CARROT_ROOT = 13, CARROT_LEN = 23;
  function carrotR(z) {
    var t = z / CARROT_ROOT;
    var r = 0.22 + 1.42 * Math.pow(M.sat(t), 0.62);
    r *= 1 - 0.55 * M.smooth(0.93, 1.0, t);       // rounded shoulder
    r *= 1 + 0.03 * Math.sin(z * 3.1) + 0.02 * Math.sin(z * 7.7);
    return r;
  }
  function makeCarrot(rnd) {
    var root = new MeshB(), top = new MeshB();
    root.tube(function (t) {
      var z = t * CARROT_ROOT;
      var k = 0.9 + 0.1 * Math.sin(z * 1.7);
      return { p: [0.12 * Math.sin(z * 0.35), 0.08 * Math.sin(z * 0.5 + 1), z], r: carrotR(z),
        c: [0.80 * k, 0.27 * k, 0.03], along: z / CARROT_LEN };
    }, 26, 16, true);
    // greens: thin stalks with paired leaflets
    for (var s = 0; s < 9; s++) {
      (function () {
        var ang = s / 9 * Math.PI * 2 + rnd(), spread = 0.10 + rnd() * 0.25, len = 7.5 + rnd() * 3;
        var dir = [Math.cos(ang) * spread, Math.sin(ang) * spread, 1];
        var bow = [Math.cos(ang) * (0.8 + rnd()), Math.sin(ang) * (0.8 + rnd()) - 0.6, 0];
        var path = function (t) {
          return [dir[0] * len * t + bow[0] * t * t * 2.2, dir[1] * len * t + bow[1] * t * t * 2.2, CARROT_ROOT - 0.3 + dir[2] * len * t * (1 - 0.15 * t)];
        };
        top.tube(function (t) {
          var p = path(t);
          return { p: p, r: 0.13 * (1 - 0.6 * t), c: [0.20, 0.42, 0.10], along: p[2] / CARROT_LEN };
        }, 6, 4, false);
        for (var k = 0; k < 9; k++) {
          var t = 0.3 + k / 9 * 0.7, p = path(t), p2 = path(Math.min(1, t + 0.05));
          var tan = M.norm(M.sub(p2, p));
          var sideV = M.norm(M.cross(tan, [Math.cos(ang + 1.3), Math.sin(ang + 1.3), 0.2]));
          for (var sg = -1; sg <= 1; sg += 2) {
            var out = M.norm(M.add(M.mul(sideV, sg), M.mul(tan, 0.7)));
            var w = M.norm(M.cross(out, tan));
            var L = (1.1 + rnd() * 0.8) * (1 - 0.4 * t), wd = 0.38;
            var q0 = M.add(p, M.mul(w, -wd * 0.3)), q1 = M.add(p, M.mul(w, wd * 0.3));
            var e = M.add(p, M.mul(out, L));
            var q2 = M.add(e, M.mul(w, -wd)), q3 = M.add(e, M.mul(w, wd));
            var g = 0.8 + rnd() * 0.4;
            top.flat(q0, q1, q2, q3, M.norm(M.cross(out, w)), [0.07 * g, 0.26 * g, 0.045 * g], [0.13 * g, 0.36 * g, 0.06 * g], p[2] / CARROT_LEN, e[2] / CARROT_LEN);
          }
        }
      })();
    }
    return { root: root.build(), top: top.build(), len: CARROT_LEN };
  }

  // ---- dandelion: cut stem at z=0, flower head at the far end ----
  var DAND_LEN = 14.5, DAND_STEM = 13;
  function makeDandelion(rnd) {
    var stem = new MeshB(), fl = new MeshB();
    function sp(t) { return [0.5 * Math.sin(t * 2.4), 0.35 * Math.sin(t * 3.1 + 0.5), t * DAND_STEM]; }
    stem.tube(function (t) {
      var k = 0.85 + 0.3 * t;
      return { p: sp(t), r: 0.21 - 0.05 * t, c: [0.36 * k + 0.10 * (1 - t), 0.50 * k, 0.20 * k], along: t * DAND_STEM / DAND_LEN };
    }, 14, 7, false);
    var c0 = sp(1);
    // green cup under the flower
    stem.tube(function (t) {
      return { p: [c0[0], c0[1], DAND_STEM - 0.1 + t * 0.9], r: 0.2 + 0.95 * Math.sin(t * 1.4), c: [0.16, 0.34, 0.08], along: (DAND_STEM + t * 0.9) / DAND_LEN };
    }, 4, 8, false);
    // ray florets: hundreds of narrow yellow straps
    for (var k = 0; k < 240; k++) {
      var a = rnd() * Math.PI * 2, e = Math.pow(rnd(), 0.7);       // 0 = centre (upright), 1 = outer (flat)
      var elev = M.lerp(1.25, 0.12, e);
      var L = M.lerp(1.0, 2.5, e) * (0.85 + rnd() * 0.3);
      var d = [Math.cos(a) * Math.cos(elev), Math.sin(a) * Math.cos(elev), Math.sin(elev)];
      var w = M.norm(M.cross(d, [0, 0, 1])), n = M.norm(M.cross(w, d));
      var b = [c0[0] + d[0] * 0.15, c0[1] + d[1] * 0.15, DAND_STEM + 0.7 + d[2] * 0.15];
      var tp = M.add(b, M.mul(d, L)), wd = 0.15;
      var g = 0.85 + rnd() * 0.3;
      fl.flat(M.add(b, M.mul(w, -wd * 0.6)), M.add(b, M.mul(w, wd * 0.6)), M.add(tp, M.mul(w, -wd)), M.add(tp, M.mul(w, wd)), n,
        [0.92 * g, 0.50 * g, 0.02], [0.98 * g, 0.80 * g, 0.06], (DAND_STEM + 0.4) / DAND_LEN, Math.min(1, (DAND_STEM + 0.7 + d[2] * L) / DAND_LEN));
    }
    return { stem: stem.build(), flower: fl.build(), len: DAND_LEN };
  }

  // ---- leaf (komatsuna-like): leafy tip at z=0, pale stalk at the far end ----
  var LEAF_LEN = 16;
  function makeLeaf(rnd) {
    var m = new MeshB(), NU = 18, NV = 10, i, j, grid = [];
    function halfW(s) { return 4.3 * Math.pow(Math.sin(Math.PI * Math.pow(M.sat(s), 0.62)), 0.75) * (1 - 0.25 * M.smooth(0.55, 1.0, s)); }
    for (i = 0; i <= NU; i++) {
      var s = i / NU * 0.88;           // blade occupies 88% of the length
      var z = s * LEAF_LEN, w = Math.max(0.05, halfW(s / 0.88));
      var row = [];
      for (j = 0; j <= NV; j++) {
        var v = j / NV * 2 - 1;
        var x = v * w;
        var y = -0.32 * (1 - v * v) * w * 0.35 + 0.28 * Math.sin(s * 34 + v * 3) * v * v + 0.18 * Math.sin(s * 9.0);
        var nrm = M.norm([0.45 * v + 0.2 * Math.sin(s * 34), 1, 0.15 * Math.cos(s * 9)]);
        var rib = Math.exp(-v * v * 30);
        var g = 0.85 + 0.25 * Math.sin(s * 21 + v * 5);
        var col = [0.07 * g + 0.25 * rib, 0.27 * g + 0.22 * rib, 0.035 * g + 0.10 * rib];
        row.push(m.vert([x, y, z], nrm, col, z / LEAF_LEN, j / NV, s * 3));
      }
      grid.push(row);
    }
    for (i = 0; i < NU; i++) for (j = 0; j < NV; j++) m.quad(grid[i][j], grid[i][j + 1], grid[i + 1][j], grid[i + 1][j + 1]);
    // juicy pale stalk
    m.tube(function (t) {
      var z = LEAF_LEN * (0.70 + 0.30 * t);
      var k = M.smooth(0.0, 0.7, t);
      return { p: [0, -0.1 + 0.18 * Math.sin(z * 0.6), z], r: 0.2 + 0.2 * k,
        c: [M.lerp(0.20, 0.42, k), M.lerp(0.42, 0.62, k), M.lerp(0.10, 0.24, k)], along: z / LEAF_LEN };
    }, 8, 7, true);
    void rnd;
    return { mesh: m.build(), len: LEAF_LEN };
  }

  // ---- wicker basket with an arched handle ----
  var BASKET_H = 9.5, BASKET_R0 = 7.4, BASKET_R1 = 9.8;
  function makeBasket() {
    var m = new MeshB(), inner = new MeshB(), NS = 40, NH = 8, i, j;
    var col = [0.50, 0.33, 0.15];
    var rows = [];
    for (j = 0; j <= NH; j++) {
      var t = j / NH, r = M.lerp(BASKET_R0, BASKET_R1, Math.pow(t, 0.8)) + 0.35 * Math.sin(t * Math.PI), row = [];
      for (i = 0; i <= NS; i++) {
        var a = i / NS * Math.PI * 2;
        var n = M.norm([Math.cos(a), -0.22, Math.sin(a)]);
        row.push(m.vert([Math.cos(a) * r, t * BASKET_H, Math.sin(a) * r], n, col, 1, i / NS, t));
      }
      rows.push(row);
    }
    for (j = 0; j < NH; j++) for (i = 0; i < NS; i++) m.quad(rows[j][i], rows[j + 1][i], rows[j][i + 1], rows[j + 1][i + 1]);
    // rolled rim
    m.tube(function (t) {
      var a = t * Math.PI * 2;
      return { p: [Math.cos(a) * (BASKET_R1 + 0.1), BASKET_H, Math.sin(a) * (BASKET_R1 + 0.1)], r: 0.62, c: [0.44, 0.28, 0.12], along: 1 };
    }, 44, 8, false);
    // handle
    m.tube(function (t) {
      var a = t * Math.PI;
      return { p: [Math.cos(a) * (BASKET_R1 + 0.1), BASKET_H + Math.sin(a) * 10.5, 0], r: 0.55, c: [0.46, 0.30, 0.13], along: 1 };
    }, 26, 8, false);
    // dark inside: inner wall + a bed of leaves just below the rim
    var di = [0.05, 0.045, 0.03];
    var r0 = [], r1 = [];
    for (i = 0; i <= NS; i++) {
      var a2 = i / NS * Math.PI * 2;
      r0.push(inner.vert([Math.cos(a2) * (BASKET_R1 - 0.5), BASKET_H, Math.sin(a2) * (BASKET_R1 - 0.5)], [-Math.cos(a2), 0.3, -Math.sin(a2)], [0.16, 0.11, 0.05], 1, 0, 0));
      r1.push(inner.vert([Math.cos(a2) * (BASKET_R1 - 1.8), BASKET_H - 2.6, Math.sin(a2) * (BASKET_R1 - 1.8)], [-Math.cos(a2), 0.5, -Math.sin(a2)], di, 1, 0, 0));
    }
    var ctr = inner.vert([0, BASKET_H - 2.2, 0], [0, 1, 0], [0.06, 0.12, 0.04], 1, 0, 0);
    for (i = 0; i < NS; i++) {
      inner.quad(r0[i], r0[i + 1], r1[i], r1[i + 1]);
      inner.i.push(r1[i], r1[i + 1], ctr);
    }
    return { weave: m.build(), inner: inner.build() };
  }

  // ---- a mouthful of long grass for the nest: a sheaf held crosswise in the teeth (local +X = the rabbit's left).
  // Every blade carries its own "along" value, so the same mesh can show a third, two thirds or a whole mouthful.
  function makeSheaf(rnd) {
    var m = new MeshB(), N = 76, SEG = 3;
    for (var k = 0; k < N; k++) {
      var sgn = k % 2 ? 1 : -1;
      var along = 1 - (k + 0.5) / N;
      var L = (k % 4 === 3 ? 3.2 : 5.5) + rnd() * 5.5, w = 0.3 + rnd() * 0.22;
      var d = M.norm([sgn, (rnd() - 0.42) * 0.95, (rnd() - 0.3) * 0.75]);
      // each blade starts a little on the far side of the mouth, so the middle is a thick wad
      var start = [-sgn * (0.5 + rnd() * 1.3), (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 1.0];
      var droop = 0.4 + rnd() * 1.0, g = 0.62 + rnd() * 0.42;
      var side = M.norm(M.cross(d, [0.2 * (rnd() - 0.5), 1, 0.5 * (rnd() - 0.5)]));
      var nrm = M.norm(M.cross(side, d));
      var prev = null;
      for (var q = 0; q <= SEG; q++) {
        var t = q / SEG;
        var pp = [start[0] + d[0] * L * t, start[1] + d[1] * L * t - droop * t * t * L * 0.2, start[2] + d[2] * L * t];
        var wd = w * (1 - 0.8 * t * t);
        var col = [M.lerp(0.055, 0.135, t) * g, M.lerp(0.15, 0.245, t) * g, M.lerp(0.03, 0.055, t) * g];
        var a = m.vert(M.add(pp, M.mul(side, -wd)), nrm, col, along, 0.25, t * 0.2);
        var b = m.vert(M.add(pp, M.mul(side, wd)), nrm, col, along, 0.75, t * 0.2);
        if (prev) m.quad(prev[0], prev[1], a, b);
        prev = [a, b];
      }
    }
    return m.build();
  }

  function makeDisc() {
    var m = new MeshB(), n = 16, c = m.vert([0, 0, 0], [0, 0, -1], [1, 1, 1], 1, 0.5, 0.5), ring = [], i;
    for (i = 0; i <= n; i++) {
      var a = i / n * Math.PI * 2;
      ring.push(m.vert([Math.cos(a), Math.sin(a), 0], [0, 0, -1], [1, 1, 1], 1, 0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)));
    }
    for (i = 0; i < n; i++) m.i.push(c, ring[i + 1], ring[i]);
    return m.build();
  }

  var LAYOUT = [['aPos', 3], ['aNrm', 3], ['aCol', 4], ['aUV', 2]];

  function Kit() {
    var rnd = M.rng(99);
    this.prog = G.program(VS, FS, 'prop');
    this.pPart = G.program(PVS, PFS, 'particles');
    this.carrot = makeCarrot(rnd);
    this.dand = makeDandelion(rnd);
    this.leaf = makeLeaf(rnd);
    this.basket = makeBasket();
    this.disc = makeDisc();
    this.sheaf = makeSheaf(rnd);
    this.model = M.m4();
    // particles
    this.MAXP = 700;
    this.pData = new Float32Array(this.MAXP * 8);
    this.pBuf = G.buffer(this.pData, G.gl.ARRAY_BUFFER, G.gl.DYNAMIC_DRAW);
    this.pCorn = G.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    this.parts = [];
  }
  Kit.CARROT_LEN = CARROT_LEN; Kit.CARROT_ROOT = CARROT_ROOT; Kit.carrotR = carrotR;
  Kit.DAND_LEN = DAND_LEN; Kit.LEAF_LEN = LEAF_LEN; Kit.BASKET_H = BASKET_H; Kit.BASKET_R = BASKET_R1;
  Kit.lengthOf = function (type) { return type === 'carrot' ? CARROT_LEN : (type === 'dand' ? DAND_LEN : LEAF_LEN); };

  Kit.prototype.begin = function (env) {
    var gl = G.gl, p = this.prog;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, env.vp);
    gl.uniform3fv(p.u.uSunDir, env.sunDir); gl.uniform3fv(p.u.uSunCol, env.sunCol);
    gl.uniform3fv(p.u.uSkyCol, env.skyCol); gl.uniform3fv(p.u.uGndCol, env.gndCol);
    gl.uniform3fv(p.u.uCamPos, env.camPos);
    gl.uniform4fv(p.u.uOcc, env.occ);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, env.noise);
    gl.uniform1i(p.u.uNoise, 0);
    gl.disable(gl.CULL_FACE);
  };
  Kit.prototype._draw = function (mesh, mat, eaten, shadow, bend) {
    var gl = G.gl, p = this.prog;
    gl.uniformMatrix4fv(p.u.uModel, false, this.model);
    gl.uniform3f(p.u.uMat, mat, eaten, shadow);
    gl.uniform4f(p.u.uBend, bend ? bend[0] : 0, bend ? bend[1] : 0, bend ? bend[2] : 1, 0);
    G.bindAttribs(p, mesh.vb, LAYOUT);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib);
    gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0);
  };
  // pos = world position of local origin, q = orientation, eaten = 0..1, bend = [bx, by]
  Kit.prototype.drawFood = function (type, pos, q, eaten, bend, scale) {
    var sc = scale || 1;
    M.m4trs(this.model, pos, q, [sc, sc, sc]);
    var e = eaten > 0.001 ? eaten : -1;
    if (type === 'carrot') {
      var b = bend ? [bend[0] * 0.15, bend[1] * 0.15, CARROT_LEN] : null;
      this._draw(this.carrot.root, 0, e, 1, b);
      this._draw(this.carrot.top, 1, e, 1, bend ? [bend[0], bend[1], CARROT_LEN] : null);
      var z = eaten * CARROT_LEN;
      if (eaten > 0.001 && z < CARROT_ROOT - 0.2) {
        // bitten face
        var r = carrotR(z) * 0.985;
        var lm = M.m4trs(M.m4(), [0, 0, z], [0, 0, 0, 1], [r, r, 1]);
        var keep = this.model;
        this.model = M.m4mul(M.m4(), keep, lm);
        this._draw(this.disc, 4, -1, 1, null);
        this.model = keep;
      }
    } else if (type === 'dand') {
      var bd = bend ? [bend[0], bend[1], DAND_LEN] : null;
      this._draw(this.dand.stem, 1, e, 1, bd);
      this._draw(this.dand.flower, 3, e, 1, bd);
    } else {
      this._draw(this.leaf.mesh, 1, e, 1, bend ? [bend[0], bend[1], LEAF_LEN] : null);
    }
  };
  // amount 0..1 = how full the mouth is
  Kit.prototype.drawSheaf = function (pos, q, amount) {
    M.m4trs(this.model, pos, q, null);
    this._draw(this.sheaf, 1, amount >= 0.999 ? -1 : 1 - amount, 1, null);
  };
  Kit.prototype.drawBasket = function (pos, yaw) {
    M.m4trs(this.model, pos, M.qEuler(0, yaw, 0), null);
    this._draw(this.basket.weave, 2, -1, 1, null);
    this._draw(this.basket.inner, 5, -1, 0.3, null);
  };
  Kit.prototype.end = function () { G.unbindAttribs(this.prog); };

  // ---- particles ----
  // kind: 0 soil clod (falls, lands), 1 crumb, 2 dust puff
  Kit.prototype.spawn = function (p, v, size, col, life, kind) {
    if (this.parts.length >= this.MAXP) this.parts.shift();
    this.parts.push({ p: p.slice(), v: v.slice(), s: size, c: col, life: life, age: 0, kind: kind || 0 });
  };
  Kit.prototype.updateParticles = function (dt, groundFn, onLand) {
    var out = [], i;
    for (i = 0; i < this.parts.length; i++) {
      var q = this.parts[i];
      q.age += dt;
      if (q.age > q.life) continue;
      if (q.kind === 2) {
        q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt;
        q.v[0] *= 1 - 2.5 * dt; q.v[1] *= 1 - 2.5 * dt; q.v[2] *= 1 - 2.5 * dt;
        q.s += dt * 6;
      } else if (!q.rest) {
        q.v[1] -= 980 * dt;
        q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt;
        var gy = groundFn(q.p[0], q.p[2]) + q.s * 0.5;
        if (q.p[1] < gy && q.v[1] < 0) {
          q.p[1] = gy;
          if (Math.abs(q.v[1]) > 90 && !q.bounced) {
            q.bounced = true; q.v[1] *= -0.22; q.v[0] *= 0.4; q.v[2] *= 0.4;
          } else {
            q.rest = true; q.life = Math.min(q.life, q.age + 0.9);
            if (onLand) onLand(q);
          }
        }
      }
      out.push(q);
    }
    this.parts = out;
  };
  Kit.prototype.drawParticles = function (env) {
    var n = this.parts.length;
    if (!n) return;
    var gl = G.gl, p = this.pPart, d = this.pData, i;
    for (i = 0; i < n; i++) {
      var q = this.parts[i], o = i * 8;
      var fade = M.sat((q.life - q.age) / 0.35);
      d[o] = q.p[0]; d[o + 1] = q.p[1]; d[o + 2] = q.p[2]; d[o + 3] = q.s * (q.kind === 2 ? 1 : (0.4 + 0.6 * fade));
      d[o + 4] = q.c[0]; d[o + 5] = q.c[1]; d[o + 6] = q.c[2];
      d[o + 7] = q.kind === 2 ? 0.5 * fade * M.sat(q.age / 0.1) : 1;
    }
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, env.vp);
    gl.uniform3fv(p.u.uCamR, M.norm(env.camR)); gl.uniform3fv(p.u.uCamU, M.norm(env.camU));
    gl.uniform3fv(p.u.uSunCol, env.sunCol); gl.uniform3fv(p.u.uSkyCol, env.skyCol);
    gl.uniform2f(p.u.uLd, M.dot(env.sunDir, M.norm(env.camR)), M.dot(env.sunDir, M.norm(env.camU)));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * 8));
    G.bindAttribs(p, this.pCorn, [['aCorner', 2]]);
    G.bindAttribs(p, this.pBuf, [['aP', 4], ['aC', 4]], 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    G.inst.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.disable(gl.BLEND);
    G.unbindAttribs(p);
  };

  A.FoodKit = Kit;
})();
