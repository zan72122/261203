// a06 — the room: fleece mat on a wooden floor, soft backdrop, props.
(function () {
  'use strict';
  var A = window.A06, M = A.M, U = A.U, G = A.G, S = A.Shaders, R = A.Render;
  var Sc = (A.Scene = {});
  var gl;

  var NOISE = [
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'float fbm(vec2 p){ float a = 0.5; float s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }'
  ].join('\n');
  Sc.NOISE = NOISE;

  var floorV = [
    'attribute vec2 aPos;',
    'uniform mat4 uVP;',
    'varying vec3 vW;',
    'void main(){ vW = vec3(aPos.x, 0.0, aPos.y); gl_Position = uVP * vec4(vW, 1.0); }'
  ].join('\n');
  var floorF = [
    S.env, NOISE,
    'uniform vec3 uCam; uniform vec4 uBlob[8]; uniform vec4 uMat;', // mat: x half, z near, z far, corner r
    'varying vec3 vW;',
    'void main(){',
    '  vec2 m = vW.xz;',
    '  vec3 V = normalize(uCam - vW);',
    // rounded-rect mat mask
    '  vec2 mc = vec2(0.0, (uMat.y + uMat.z) * 0.5); vec2 mh = vec2(uMat.x, (uMat.y - uMat.z) * 0.5);',
    '  vec2 dq = abs(m - mc) - mh + uMat.w;',
    '  float md = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - uMat.w;',
    '  float aa = fwidth(md) + 0.0005;',
    '  float onMat = smoothstep(aa, -aa, md);',
    // --- fleece mat ---
    '  float n1 = fbm(m * 9.0); float n2 = fbm(m * 60.0 + 3.0); float fine = vnoise(m * 1400.0);',
    '  vec3 matA = vec3(0.27, 0.38, 0.37); vec3 matB = vec3(0.33, 0.44, 0.42);',
    '  vec3 alb = mix(matA, matB, n1 * 0.6 + n2 * 0.4);',
    '  vec2 g = m * 21.0; g.x += step(1.0, mod(floor(g.y), 2.0)) * 0.5;',
    '  vec2 gf = fract(g) - 0.5; float dd = length(gf);',
    '  float dotm = smoothstep(0.13, 0.10, dd + (n2 - 0.5) * 0.05);',
    '  alb = mix(alb, vec3(0.62, 0.64, 0.58), dotm * 0.85);',
    '  alb *= 0.86 + 0.28 * fine * (0.5 + 0.5 * n2);',
    // soft wrinkles
    '  vec2 wq = m * 7.0;',
    '  vec2 grad = vec2(cos(wq.x * 1.7 + sin(wq.y * 1.3) * 1.5) * 1.7, cos(wq.y * 2.1 + wq.x * 0.6) * 2.1 + cos(wq.x * 1.7 + sin(wq.y * 1.3) * 1.5) * cos(wq.y * 1.3) * 1.95);',
    '  vec3 N = normalize(vec3(-grad.x * 0.035, 1.0, -grad.y * 0.035));',
    // --- wooden floor outside the mat ---
    '  float plank = floor(m.x / 0.09); float pr = hash(vec2(plank, 3.0));',
    '  float zoff = pr * 1.7; float seam = abs(fract(m.x / 0.09) - 0.5);',
    '  float butt = abs(fract((m.y + zoff) / 0.9) - 0.5);',
    '  float grain = fbm(vec2(m.x * 160.0 + pr * 40.0, m.y * 9.0 + pr * 17.0));',
    '  vec3 wood = mix(vec3(0.50, 0.33, 0.19), vec3(0.64, 0.45, 0.27), grain) * (0.85 + 0.3 * pr);',
    '  wood *= 1.0 - 0.5 * smoothstep(0.485, 0.5, seam) - 0.4 * smoothstep(0.497, 0.5, butt);',
    '  vec3 Nw = vec3(0.0, 1.0, 0.0);',
    '  float edge = smoothstep(0.03, 0.0, md) * (1.0 - onMat);',  // mat casts a soft contact shadow on wood
    '  vec3 albF = mix(wood, alb, onMat);',
    '  vec3 Nn = normalize(mix(Nw, N, onMat));',
    '  float sh = shadowSoft(vW, 0.004, 0.006) * sunMask(vW);',
    '  float ndl = max(0.0, dot(Nn, uSunDir));',
    '  float ao = 1.0;',
    '  for (int i = 0; i < 8; i++){',
    '    vec2 d = m - uBlob[i].xy; float r = uBlob[i].z;',
    '    ao *= 1.0 - uBlob[i].w * exp(-dot(d, d) / (r * r));',
    '  }',
    '  vec3 c = albF * (ambientAt(Nn) * ao * (1.0 - 0.35 * edge) + uSunCol * ndl * sh);',
    // fleece sheen at grazing angles / wood gloss
    '  float fr = pow(1.0 - max(0.0, dot(Nn, V)), 4.0);',
    '  c += onMat * fr * 0.10 * (uSkyCol + uSunCol * sh * 0.3) * ao;',
    '  vec3 Rr = reflect(-V, Nn);',
    '  float gl = pow(max(0.0, dot(Rr, normalize(uFillDir + vec3(0.0, 0.25, 0.0)))), 12.0);',
    '  c += (1.0 - onMat) * (fr * 0.5 + 0.05) * (uSkyCol * 0.6 + uFillCol * gl * 2.5) * (0.6 + 0.4 * grain);',
    '  gl_FragColor = vec4(tone(c), 1.0);',
    '}'
  ].join('\n');

  Sc.mat = [0.62, 0.36, -0.82, 0.07];

  Sc.init = function () {
    gl = R.gl;
    Sc.prog = { floor: G.program(floorV, floorF) };
    Sc.floorBuf = G.buffer(new Float32Array([-6, -8, 6, -8, -6, 1.5, 6, -8, 6, 1.5, -6, 1.5]));
    Sc.blobs = new Float32Array(32);
  };
  Sc.drawShadow = function (world) { };
  Sc.drawOpaque = function (world) {
    var p = Sc.prog.floor;
    R.use(p); R.setEnv(p);
    // contact shadows under each pig (two blobs each)
    var b = Sc.blobs, k = 0;
    for (var i = 0; i < 8; i++) b[i * 4 + 3] = 0;
    for (i = 0; i < world.pigs.length && k < 8; i++) {
      var pg = world.pigs[i], s = pg.scale, lift = U.clamp(1 - pg.pos[1] / 0.12, 0, 1);
      var fx = Math.cos(pg.yaw), fz = -Math.sin(pg.yaw);
      var rearK = 1 - U.clamp(pg.pose.rear, 0, 1) * 0.6;
      b[k * 4] = pg.pos[0] - fx * 0.2 * s; b[k * 4 + 1] = pg.pos[2] - fz * 0.2 * s; b[k * 4 + 2] = 0.2 * s; b[k * 4 + 3] = 0.6 * lift; k++;
      b[k * 4] = pg.pos[0] + fx * 0.17 * s * rearK; b[k * 4 + 1] = pg.pos[2] + fz * 0.17 * s * rearK; b[k * 4 + 2] = 0.19 * s; b[k * 4 + 3] = 0.55 * lift * rearK; k++;
    }
    gl.uniform4fv(p.u.uBlob, b);
    gl.uniform4fv(p.u.uMat, Sc.mat);
    R.attr('aPos', Sc.floorBuf, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
  Sc.drawLate = function (world) { };
})();
