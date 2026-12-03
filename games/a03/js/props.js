// props.js — 小物（餌皿・砂浴び皿・回し車・木の家）とひまわりの種
(function () {
  'use strict';
  var H = window.HAM, V = H.V, Q = H.Q, M = H.M, G = H.G;
  function srgb(r, g, b) { return [Math.pow(r / 255, 2.2), Math.pow(g / 255, 2.2), Math.pow(b / 255, 2.2)]; }

  // 配置（ワールド座標）
  var L = H.LAYOUT = {
    bowl: [-8.5, 0, 4.0], bowlR: 3.3,
    sand: [12.0, 0, 5.0], sandR: 6.4,
    wheel: [-12.0, 0, -14.5], wheelR: 9.6, wheelW: 6.6, wheelYaw: 0.42,
    house: [15.0, 0, -16.0], houseYaw: -0.5,
    hoard: [5.0, 0, -4.5]
  };
  ['bowl', 'sand', 'wheel', 'house', 'hoard'].forEach(function (k) { L[k][1] = H.floorH(L[k][0], L[k][2]); });

  // ---------- 種（インスタンス描画） ----------
  var SEED_VS = H.GLSL_COMMON + [
    'attribute vec3 aPos; attribute vec3 aIPos; attribute vec4 aIQuat; attribute vec2 aIPar;',
    'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vType;',
    'vec3 qrot(vec4 q,vec3 v){ return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v); }',
    'void main(){',
    '  float k=aPos.z; float rad=(1.0-0.72*pow(max(k,0.0),1.7))*(1.0-0.22*pow(max(-k,0.0),2.0));',
    '  vec3 sc=vec3(0.36,0.2,0.66)*aIPar.x;',
    '  vec3 lp=vec3(aPos.x*rad,aPos.y*rad,aPos.z)*sc;',
    '  vec3 ln=normalize(vec3(aPos.x,aPos.y,aPos.z*0.5+0.25*max(k,0.0))/sc);',
    '  vW=aIPos+qrot(aIQuat,lp); vN=qrot(aIQuat,ln); vL=aPos; vType=aIPar.y;',
    '  gl_Position=uVP*vec4(vW,1.0);',
    '}'
  ].join('\n');
  var SEED_FS = H.GLSL_COMMON + [
    'varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vType;',
    'void main(){',
    '  vec3 N=normalize(vN); vec3 Vv=normalize(uCam-vW);',
    '  float a=atan(vL.y,vL.x);',
    // ひまわりの種：黒地に白いすじ
    '  float st=sin(a*3.0+vType*5.0+sin(vL.z*2.5+vType*9.0)*0.35)*0.5+0.5;',
    '  float s2=sin(a*11.0+vL.z*3.0)*0.5+0.5;',
    '  float stripe=smoothstep(0.52,0.78,st)*(0.75+0.25*s2)*smoothstep(1.0,0.55,vL.z)*smoothstep(-1.0,-0.6,vL.z);',
    '  vec3 alb=mix(vec3(0.028,0.024,0.022),vec3(0.62,0.58,0.5),stripe*0.85);',
    '  alb=mix(alb,vec3(0.5,0.46,0.4),smoothstep(0.75,1.0,vL.z)*0.5);',
    '  float nl=clamp(dot(N,uSunDir),0.0,1.0);',
    '  float sh=shadowSoft(vW+N*0.06,0.0025,2.5,gl_FragCoord.xy);',
    '  vec3 Hh=normalize(uSunDir+Vv);',
    '  vec3 c=alb*(hemi(N)*0.9+uSunCol*nl*sh)+uSunCol*pow(max(dot(N,Hh),0.0),36.0)*0.22*sh;',
    '  c+=uSkyCol*pow(1.0-max(dot(N,Vv),0.0),3.0)*0.12;',
    '  gl_FragColor=vec4(tone(c),cocOf(1.0/gl_FragCoord.w));',
    '}'
  ].join('\n');
  var DEPTH_FS = 'precision mediump float; void main(){ gl_FragColor=vec4(1.0); }';

  // ---------- 粒（砂・とびちるチップ） ----------
  var PART_VS = H.GLSL_COMMON + [
    'attribute vec2 aPos; attribute vec4 aIPos; attribute vec4 aICol;',
    'varying vec4 vC; varying vec3 vQ;',
    'void main(){',
    '  vec3 r=normalize(cross(vec3(0.0,1.0,0.0),uCam-aIPos.xyz)); vec3 u=vec3(0.0,1.0,0.0);',
    '  float a=aICol.a*6.2831; vec2 p=vec2(aPos.x*cos(a)-aPos.y*sin(a),aPos.x*sin(a)+aPos.y*cos(a));',
    '  vec3 wp=aIPos.xyz+(r*p.x+u*p.y)*aIPos.w;',
    '  gl_Position=uVP*vec4(wp,1.0);',
    '  float sh=shadow4(wp,0.003);',
    '  vec3 c=pow(aICol.rgb,vec3(2.2))*(hemi(vec3(0.0,1.0,0.0))+uSunCol*0.7*sh);',
    '  vC=vec4(tone(c),cocOf(gl_Position.w)); vQ=vec3(aPos,aICol.a);',
    '}'
  ].join('\n');
  // rot が 2 以上の粒は「抜けた毛のふさ」：ふちをぎざぎざにして、ふわっとした形にする
  var PART_FS = 'precision mediump float; varying vec4 vC; varying vec3 vQ; void main(){ float r2=dot(vQ.xy,vQ.xy); float lim=1.0;'
    + ' if(vQ.z>1.5){ float a=atan(vQ.y,vQ.x); float k=0.42+0.58*abs(sin(a*3.5+vQ.z*40.0))*abs(sin(a*6.5+vQ.z*17.0)); lim=k*k; }'
    + ' if(r2>lim) discard; gl_FragColor=vC; }';

  function box(w, h, d, faceUv) {
    // 中心が底面の中央。各面に 0..1 の UV
    var p = [], n = [], u = [], idx = [];
    function face(a, b, c, e, nn) {
      var bI = p.length / 3; [a, b, c, e].forEach(function (q) { p.push(q[0], q[1], q[2]); n.push(nn[0], nn[1], nn[2]); });
      u.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(bI, bI + 1, bI + 2, bI, bI + 2, bI + 3);
    }
    var x = w / 2, z = d / 2;
    face([-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], [0, 0, 1]);
    face([x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z], [0, 0, -1]);
    face([x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z], [1, 0, 0]);
    face([-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z], [-1, 0, 0]);
    face([-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z], [0, 1, 0]);
    face([-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], [0, -1, 0]);
    return { pos: p, nrm: n, uv: u, idx: idx };
  }
  function latheUv(profile, seg) {
    var m = H.lathe(profile, seg), uv = [], n = profile.length;
    for (var i = 0; i < n; i++) for (var j = 0; j <= seg; j++) uv.push(j / seg, i / (n - 1));
    m.uv = uv; return m;
  }

  function Props(gl, scene) {
    this.gl = gl; this.scene = scene;
    var mk = H.mkMesh;
    function mesh(m) { return mk(m.pos, m.nrm, m.uv || new Array(m.pos.length / 3 * 2).fill(0), m.idx); }
    // 餌皿
    this.bowl = mesh(latheUv([[0, 0], [2.3, 0], [2.9, 0.15], [3.25, 0.8], [3.4, 1.45], [3.34, 1.6], [3.16, 1.5], [2.9, 0.8], [2.3, 0.48], [0, 0.42]], 40));
    // 砂浴び皿（陶器）と砂
    var DS = L.sandR / 5.0;
    this.dish = mesh(latheUv([[0, 0], [4.0 * DS, 0], [4.9 * DS, 0.3], [5.3 * DS, 1.3], [5.4 * DS, 2.0], [5.3 * DS, 2.15], [5.05 * DS, 2.0], [4.9 * DS, 1.3], [0, 1.2]], 48));
    var sp = []; for (var i = 0; i <= 10; i++) { var r = i / 10 * 4.98 * DS; sp.push([r, 1.32 + 0.1 * Math.sin(r * 2.1) * (1 - i / 10)]); }
    this.sand = mesh(latheUv(sp, 36));
    // 回し車：回る部分（走る輪 + 奥の円板）は Y 軸が回転軸
    var R = L.wheelR, W = L.wheelW;
    var ring = latheUv([[R - 0.55, 0], [R + 0.12, 0], [R + 0.12, W], [R - 0.55, W], [R - 0.38, W - 0.15], [R, W - 0.3], [R, 0.3], [R - 0.38, 0.15], [R - 0.55, 0]], 64);
    this.wheelRing = mesh(ring);
    var disc = latheUv([[0, 0.1], [R * 0.5, 0.08], [R, 0.05], [R, -0.1], [0, -0.1]], 48);
    this.wheelDisc = mesh(disc);
    // スポーク模様のかわりに、円板にあけた丸い穴は描かず中央のハブだけ
    this.hub = mesh(latheUv([[0, -1.4], [1.1, -1.4], [1.1, 0.5], [0.7, 0.8], [0, 0.8]], 20));
    this.leg = mesh(box(1.1, 1, 0.9));
    // 家
    this.houseBody = mesh(box(11, 7.6, 9));
    this.houseRoof = mesh(box(12.6, 0.7, 10.6));
    this.unitBox = mesh(box(1, 1, 1));
    // 屋根につもる雪（角のまるいクッション形）
    var capS = H.sphere(28, 14), cap = { pos: [], nrm: [], idx: capS.idx };
    for (i = 0; i < capS.pos.length; i += 3) {
      var px = capS.pos[i], py = capS.pos[i + 1], pz = capS.pos[i + 2];
      var wob = 1 + 0.05 * Math.sin(Math.atan2(pz, px) * 5 + 1.3) + 0.03 * Math.sin(Math.atan2(pz, px) * 11);
      cap.pos.push((px < 0 ? -1 : 1) * Math.pow(Math.abs(px), 0.45) * 6.5 * wob, py > 0 ? Math.pow(py, 0.8) * 1.3 : py * 0.3, (pz < 0 ? -1 : 1) * Math.pow(Math.abs(pz), 0.45) * 5.5 * wob);
      var cn = V.norm([px * 0.55, (py > 0 ? 0.8 : -0.8) + py * 0.4, pz * 0.55]); cap.nrm.push(cn[0], cn[1], cn[2]);
    }
    this.snowCap = mesh(cap);

    // 種
    this.seedProg = G.program(SEED_VS, SEED_FS, ['aPos', 'aIPos', 'aIQuat', 'aIPar']);
    this.seedDepthProg = G.program(SEED_VS, DEPTH_FS, ['aPos', 'aIPos', 'aIQuat', 'aIPar']);
    var sph = H.sphere(14, 9);
    this.MAXS = 520; this.seedData = new Float32Array(this.MAXS * 9);
    this.seedBuf = G.buffer(this.seedData, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    this.seedVao = G.vao([
      { loc: 0, buf: G.buffer(new Float32Array(sph.pos)), size: 3 },
      { loc: 1, buf: this.seedBuf, size: 3, stride: 36, offset: 0, div: 1 },
      { loc: 2, buf: this.seedBuf, size: 4, stride: 36, offset: 12, div: 1 },
      { loc: 3, buf: this.seedBuf, size: 2, stride: 36, offset: 28, div: 1 }
    ], G.buffer(new Uint16Array(sph.idx), gl.ELEMENT_ARRAY_BUFFER));
    this.seedIdxN = sph.idx.length; this.seedN = 0;

    // 粒
    this.partProg = G.program(PART_VS, PART_FS, ['aPos', 'aIPos', 'aICol']);
    this.MAXP = 400; this.partData = new Float32Array(this.MAXP * 8); this.partN = 0;
    this.partBuf = G.buffer(this.partData, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    this.partVao = G.vao([
      { loc: 0, buf: G.buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])), size: 2 },
      { loc: 1, buf: this.partBuf, size: 4, stride: 32, offset: 0, div: 1 },
      { loc: 2, buf: this.partBuf, size: 4, stride: 32, offset: 16, div: 1 }
    ]);
    this.depthProg = G.program(H.STAT_VS, DEPTH_FS, ['aPos', 'aNrm', 'aUv']);
    this.wheelSpin = 0; this.m = M.create(); this.m2 = M.create();
    this.col = {
      bowl: srgb(244, 240, 232), dish: srgb(150, 190, 214), sand: srgb(226, 208, 176),
      ring: srgb(246, 244, 238), disc: srgb(250, 176, 170), stand: srgb(240, 238, 232), wood: srgb(214, 170, 112), roof: srgb(196, 146, 92)
    };
  }

  // 回し車の中心（軸の位置）
  Props.prototype.wheelCenter = function () { return [L.wheel[0], L.wheel[1] + L.wheelR + 1.0, L.wheel[2]]; };

  Props.prototype._drawStatic = function (prog, env, depth) {
    var gl = this.gl, self = this, c = this.col;
    function mat(kind, spec, a, b, col) { if (!depth) { gl.uniform4f(prog.u.uMat, kind, spec, a || 0, b || 0); gl.uniform3fv(prog.u.uCol, col); } }
    function draw(mesh, m) { gl.uniformMatrix4fv(prog.u.uModel, false, m); gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0); }
    var ONE = [1, 1, 1], qi = [0, 0, 0, 1];
    // 餌皿
    mat(3, 0.7, 1, 0, c.bowl); draw(this.bowl, M.trs(this.m, [L.bowl[0], L.bowl[1] - 0.15, L.bowl[2]], qi, ONE));
    // 砂浴び
    mat(3, 0.8, 0, 0, c.dish); draw(this.dish, M.trs(this.m, [L.sand[0], L.sand[1] - 0.25, L.sand[2]], qi, ONE));
    mat(5, 0, 0, 0, c.sand); draw(this.sand, this.m);
    // 回し車
    var wc = this.wheelCenter();
    var qAxis = Q.mul(Q.axis(0, 1, 0, L.wheelYaw), Q.axis(1, 0, 0, Math.PI / 2));       // Y 軸 → 手前向きの軸
    var qSpin = Q.mul(qAxis, Q.axis(0, 1, 0, this.wheelSpin));
    var back = Q.rot(qAxis, [0, -L.wheelW * 0.5, 0]);                                   // 奥の面
    var o = V.add(wc, back);
    mat(6, 0.5, 40, 1, c.ring); draw(this.wheelRing, M.trs(this.m, o, qSpin, ONE));
    mat(6, 0.6, 1, 0, c.disc); draw(this.wheelDisc, M.trs(this.m, o, qSpin, ONE));
    mat(6, 0.5, 1, 0, c.stand); draw(this.hub, M.trs(this.m, o, qAxis, ONE));
    // 支え（奥側の2本あし）
    var qy = Q.axis(0, 1, 0, L.wheelYaw);
    var hubBack = V.add(wc, Q.rot(qAxis, [0, -L.wheelW * 0.5 - 0.9, 0]));
    for (var s = -1; s <= 1; s += 2) {
      var foot = V.add([L.wheel[0], L.wheel[1] - 0.3, L.wheel[2]], Q.rot(qy, [s * 6.2, 0, -L.wheelW * 0.5 - 0.9]));
      var d = V.sub(hubBack, foot), len = V.len(d);
      var q = Q.fromTo([0, 1, 0], V.norm(d));
      draw(this.leg, M.trs(this.m, foot, q, [1, len, 1]));
    }
    var basePos = V.add([L.wheel[0], L.wheel[1] - 0.3, L.wheel[2]], Q.rot(qy, [0, 0, -L.wheelW * 0.5 - 0.9]));
    draw(this.unitBox, M.trs(this.m, basePos, qy, [14.5, 0.7, 1.6]));
    // 家
    var qh = Q.axis(0, 1, 0, L.houseYaw);
    var hp = [L.house[0], L.house[1] - 0.3, L.house[2]];
    mat(4, 0.12, 0.5, 1, c.wood); draw(this.houseBody, M.trs(this.m, hp, qh, ONE));
    mat(4, 0.12, 0.5, 0, c.roof); draw(this.houseRoof, M.trs(this.m, [hp[0], hp[1] + 7.6, hp[2]], qh, ONE));
    // 冬：屋根に雪がつもる
    var sn = this.scene.snow;
    if (sn > 0.03) { var ks = H.ease(sn); mat(7, 0, 0, 0, this.scene.colSnow); draw(this.snowCap, M.trs(this.m, [hp[0], hp[1] + 8.28, hp[2]], qh, [0.82 + 0.18 * ks, ks, 0.82 + 0.18 * ks])); }
  };

  Props.prototype.uploadSeeds = function (seeds) {
    var d = this.seedData, n = 0;
    for (var i = 0; i < seeds.length && n < this.MAXS; i++) {
      var s = seeds[i]; if (s.hidden) continue;
      var o = n * 9;
      d[o] = s.p[0]; d[o + 1] = s.p[1]; d[o + 2] = s.p[2];
      d[o + 3] = s.q[0]; d[o + 4] = s.q[1]; d[o + 5] = s.q[2]; d[o + 6] = s.q[3];
      d[o + 7] = s.s; d[o + 8] = s.t; n++;
    }
    this.seedN = n;
    var gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.seedBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * 9));
  };
  Props.prototype.uploadParticles = function (parts) {
    var d = this.partData, n = 0;
    for (var i = 0; i < parts.length && n < this.MAXP; i++) {
      var p = parts[i], o = n * 8;
      d[o] = p.p[0]; d[o + 1] = p.p[1]; d[o + 2] = p.p[2]; d[o + 3] = p.size;
      d[o + 4] = p.c[0]; d[o + 5] = p.c[1]; d[o + 6] = p.c[2]; d[o + 7] = p.rot; n++;
    }
    this.partN = n;
    var gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * 8));
  };

  Props.prototype.drawShadow = function (env) {
    var gl = this.gl, prog = this.depthProg;
    gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.uVP, false, env.vp);
    gl.disable(gl.CULL_FACE);
    this._drawStatic(prog, env, true);
    if (this.seedN) {
      prog = this.seedDepthProg; gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.uVP, false, env.vp);
      gl.bindVertexArray(this.seedVao); gl.drawElementsInstanced(gl.TRIANGLES, this.seedIdxN, gl.UNSIGNED_SHORT, 0, this.seedN);
    }
    gl.bindVertexArray(null);
  };
  Props.prototype.draw = function (env) {
    var gl = this.gl, prog = this.scene.statProg;
    H.setCommon(gl, prog, env);
    gl.disable(gl.CULL_FACE);
    this._drawStatic(prog, env, false);
    if (this.seedN) {
      prog = this.seedProg; H.setCommon(gl, prog, env);
      gl.bindVertexArray(this.seedVao); gl.drawElementsInstanced(gl.TRIANGLES, this.seedIdxN, gl.UNSIGNED_SHORT, 0, this.seedN);
    }
    if (this.partN) {
      prog = this.partProg; H.setCommon(gl, prog, env);
      gl.bindVertexArray(this.partVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.partN);
    }
    gl.bindVertexArray(null);
  };
  H.Props = Props;
})();
