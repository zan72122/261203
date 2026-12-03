// a08 — game loop, camera, director (who decides what the glider does next), input.
(function () {
  'use strict';
  const A8 = window.A8;
  const { V, Q, M, clamp, sat, lerp, smooth, damp, dampV, Spring, rng } = A8;
  const W = A8.W;
  const qs = new URLSearchParams(location.search);
  const num = (k, d) => (qs.has(k) ? parseFloat(qs.get(k)) : d);
  const canvas = document.getElementById('stage');
  const G = A8.initGL(canvas);
  if (!G) { document.body.style.background = '#0b1020'; return; }
  const gl = G.gl;

  const model = A8.buildGlider({ strands: num('strands', 150000), memStrands: num('mem', 34000) });
  const rig = new A8.Rig(model);
  const gpu = new A8.GliderGPU(G, model);
  const scene = new A8.Scene(G, gpu);
  const glider = new A8.Glider(rig, model);
  const R = rng(99);
  const foods = A8.Foods ? new A8.Foods(G) : null;
  const fx = A8.Fx ? new A8.Fx(G) : null;
  A8.foods = foods; A8.fx = fx;
  A8.app = { G, model, rig, gpu, scene, glider, foods, fx };
  const home = A8.Home ? new A8.Home(G, scene) : null;
  A8.home = home; A8.app.home = home;
  A8.care = A8.Care ? new A8.Care(A8.app) : null;
  A8.eco = A8.Eco && home ? new A8.Eco(A8.app) : null;

  // ---------------- lights ----------------
  const LAMP = W.lampPos, MOON = W.moonDir;
  const lampCol = [3.1, 2.62, 2.05], moonCol = [0.46, 0.6, 0.92];
  const skyCol = [0.036, 0.052, 0.088], gndCol = [0.014, 0.016, 0.018];
  const winDir = V.norm(V.sub(LAMP, [4, 6, 0]));
  const winX = V.norm(V.cross([0, 1, 0], winDir)), winY = V.cross(winDir, winX);

  // ---------------- view ----------------
  let Wd = 2, Hd = 2, dpr = 1, renderScale = 1;
  function resize() {
    // sharp on a retina tablet, but never more pixels than the fur can be drawn into smoothly
    dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.6e6 / Math.max(1, window.innerWidth * window.innerHeight))) * renderScale;
    Wd = canvas.width = Math.max(2, Math.round(window.innerWidth * dpr));
    Hd = canvas.height = Math.max(2, Math.round(window.innerHeight * dpr));
  }
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  const DEG = Math.PI / 180;
  const cam = { pos: W.camPos.slice(), tgt: [4, 4.6, 0], fov: 15 * DEG, blur: 0, VP: null, invVP: null, R: [1, 0, 0], U: [0, 1, 0], F: [0, 0, -1] };
  const careTgt = () => [glider.x * 0.45 + 0.6, 5.6 + glider.sit * 0.3, 0];
  let time = 0, expo = 1;

  function camUpdate(dt, snap) {
    const gp = glider.pos, dist = V.dist(gp, W.camPos);
    const farK = smooth(110, 420, dist);
    // far away we frame it a little off-centre so the moon shares the picture
    const tgtT = V.lerp(careTgt(), V.add(gp, [-13 * farK, 3 * farK, 0]), farK);
    // long lens that opens as it comes closer: its size on screen only ever grows on the way in
    const fovT = 2 * Math.atan(0.2126 * Math.pow(Math.max(dist, 78) / 78, -0.6));
    const blurT = 1 - smooth(130, 620, dist);
    const k = snap ? 1 : 1 - Math.exp(-(2.2 + farK * 3.5) * dt);
    // while it is busy with a leaf the viewer leans in: toward its tail, then toward the nest
    const fo = A8.eco && A8.eco.focus;
    cam.fk = lerp(cam.fk || 0, fo ? 1 : 0, snap ? 1 : 1 - Math.exp(-(fo ? 3.4 : 2.2) * dt));
    if (fo) { cam.fp = cam.fp && cam.fk > 0.02 ? V.lerp(cam.fp, fo.p, 1 - Math.exp(-5 * dt)) : fo.p.slice(); cam.fz = fo.zoom; }
    let tgtF = tgtT, fovF = fovT;
    if (cam.fk > 0.001 && cam.fp) { tgtF = V.lerp(tgtT, cam.fp, cam.fk); fovF = 2 * Math.atan(Math.tan(fovT / 2) / lerp(1, cam.fz, cam.fk)); }
    cam.tgt = V.lerp(cam.tgt, tgtF, k);
    cam.fov = lerp(cam.fov, fovF, snap ? 1 : 1 - Math.exp(-3.2 * dt));
    cam.blur = lerp(cam.blur, blurT, snap ? 1 : 1 - Math.exp(-3 * dt));
    expo = lerp(expo, lerp(1.0, 2.1, smooth(200, 800, dist)), snap ? 1 : 1 - Math.exp(-2 * dt));
    // the viewer straightens up to watch it out over the garden (and so sees past the near branch);
    // plus a hand-held breath of movement so the frame is never dead still
    cam.crane = lerp(cam.crane || 0, W.craneY * smooth(100, 500, dist), snap ? 1 : 1 - Math.exp(-4 * dt));
    cam.pos = V.add(W.camPos, [Math.sin(time * 0.31) * 0.35, cam.crane + Math.sin(time * 0.23 + 1) * 0.25, 0]);
    const aspect = Wd / Hd;
    let fov = cam.fov;
    if (aspect < 1.3) fov = 2 * Math.atan(Math.tan(fov / 2) * 1.3 / aspect);
    cam.fovEff = fov;
    const view = M.lookAt(cam.pos, cam.tgt, [0, 1, 0]);
    const proj = M.perspective(fov, aspect, 6, 9000);
    cam.VP = M.mul(proj, view);
    cam.invVP = M.invert(cam.VP);
    cam.F = V.norm(V.sub(cam.tgt, cam.pos));
    cam.R = V.norm(V.cross(cam.F, [0, 1, 0]));
    cam.U = V.cross(cam.R, cam.F);
  }
  function screenOf(p) {
    const q = M.project(cam.VP, p);
    return [(q[0] * 0.5 + 0.5) * window.innerWidth, (1 - (q[1] * 0.5 + 0.5)) * window.innerHeight, q[3]];
  }
  function rayOf(cx, cy) {
    const nx = (cx / window.innerWidth) * 2 - 1, ny = 1 - (cy / window.innerHeight) * 2;
    const m = cam.invVP, x = nx, y = ny, z = 1;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    const p = [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w];
    return { o: cam.pos.slice(), d: V.norm(V.sub(p, cam.pos)) };
  }

  // ---------------- shadow map (lamp → glider onto limb and itself) ----------------
  const SH = 1024;
  const shFbo = G.fbo(SH, SH, { depth: true });
  let shadowM = M.create(), shadowOn = 0;
  function shadowPass() {
    const c = glider.pos;
    if (V.dist(c, cam.pos) > 300) { shadowOn = 0; return; }
    shadowOn = 1;
    const L = V.norm(V.sub(LAMP, c));
    const eye = V.mad(c, L, 250);
    shadowM = M.mul(M.ortho(-27, 27, -27, 27, 190, 310), M.lookAt(eye, c, [0, 1, 0]));
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo.fb);
    gl.viewport(0, 0, SH, SH);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gpu.drawDepth(rig, shadowM);
    if (A8.foods) A8.foods.drawDepth(shadowM);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function setLights(p) {
    G.u3(p, 'uCam', cam.pos); G.u3(p, 'uLampPos', LAMP); G.u3(p, 'uLampCol', lampCol);
    G.u3(p, 'uMoonDir', MOON); G.u3(p, 'uMoonCol', moonCol);
    G.u3(p, 'uSkyCol', skyCol); G.u3(p, 'uGndCol', gndCol);
    G.u1(p, 'uExpo', expo);
    if (p.u.uShadow) {
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, shFbo.tex); gl.activeTexture(gl.TEXTURE0);
      G.ui(p, 'uShadow', 3); G.um(p, 'uShadowM', shadowM); G.u1(p, 'uShadowOn', shadowOn);
    }
  }

  // ---------------- director ----------------
  const D = { phase: 'intro', t: 0, careT: 0, idleT: 0, sinceGlide: 0, act: null, actT: 0, nextAct: 2.5 };
  const AUTO = num('auto', 36);
  const swaySpring = new Spring(0, 1.35, 0.16);
  let gust = 0;
  const perchX = 5;
  const perchPos = () => { const b = glider.limbTop(perchX); return [b.c[0], b.c[1] + b.r + 3.2, b.c[2]]; };
  const farHigh = 150, farLow = -70;

  rig.tailCollide = function (p, rad) {
    if (glider.mode !== 'limb') return;
    const b = glider.limbTop(p[0]);
    const dy = p[1] - b.c[1], dz = p[2] - b.c[2], d = Math.hypot(dy, dz), R0 = b.r + rad;
    if (d < R0 && d > 1e-4) { p[1] = b.c[1] + (dy / d) * R0; p[2] = b.c[2] + (dz / d) * R0; }
    if (p[1] < W.rail.y + 1.2 && p[2] > W.rail.z0 - 1.6) p[2] = W.rail.z0 - 1.6;
  };
  glider.farAnchor = scene.trunkAt(farHigh);
  glider.cling.flip = 1; glider.cling.flipT = 1;     // it starts out already turned to face us
  glider.lookPoint = W.camPos;
  glider.onLand = function (kind) {
    if (kind === 'in') {
      glider.setMode('limb');
      glider.x = perchX; glider.xT = perchX;
      glider.sit = 0; glider.sitT = 0;
      glider.squash.x = 0.2; glider.squash.v = 7.5;
      glider.handT = [null, null]; glider.footT = [null, null];
      glider.headingT = -0.55;
      glider.fluffT = 0.9; setTimeout(() => (glider.fluffT = 0), 900);
      swaySpring.v -= 9; gust = 1;
      D.phase = 'care'; D.t = 0; D.careT = 0; D.sinceGlide = 0; D.act = null; D.nextAct = 1.6;
      glider.lookPoint = W.camPos;
      glider.earFoldT = 0;
      if (A8.audio) A8.audio.land(1);
    } else {
      glider.farAnchor = scene.trunkAt(farLow);
      glider.cling.climb = 0;
      glider.setMode('far');
      glider.squash.x = 0.2; glider.squash.v = 6;
      glider.lookPoint = null;
      glider.cling.flip = 0; glider.cling.flipT = 0;
      D.phase = 'farwait'; D.t = 0; D.readyT = 0; D.hurry = false; D.climb = 0;
      if (A8.audio) A8.audio.land(0.25);
      if (A8.foods) A8.foods.refill();
    }
  };
  const IN_DUR = 4.0;
  function startIn() {
    const a = glider.farAnchor, from = V.add(V.add(a.p, [0, glider.cling.climb, 0]), V.mul(a.n, 3)), to = perchPos();
    glider.heading = Math.atan2(-(to[2] - from[2]), to[0] - from[0]);
    // the glide home is aimed so that, seen from the balcony, it sails straight across the moon
    const eye = V.add(W.camPos, [0, W.craneY, 0]);
    const zM = lerp(from[2], to[2], 0.27), via = V.mad(eye, MOON, (eye[2] - zM) / -MOON[2]);
    glider.prepNod = 0;
    glider.startFlight(from, to, 'in', IN_DUR, via);
    D.phase = 'in'; D.t = 0;
    if (A8.audio) A8.audio.whoosh(IN_DUR, true);
  }
  function startOut() {
    if (A8.eco && A8.eco.busy()) return;        // never in the middle of a leaf run
    D.phase = 'prep'; D.t = 0; D.act = null;
    const a = scene.trunkAt(farLow), to = V.mad(a.p, a.n, 3), pp = perchPos();
    glider.headingT = Math.atan2(-(to[2] - pp[2]), to[0] - pp[0]);
    glider.sitT = 0; glider.reach.p = null; glider.holdT = 0;
    glider.lookPoint = to; glider.xT = glider.x;
  }
  function doOut() {
    const a = scene.trunkAt(farLow), to = V.mad(a.p, a.n, 3);
    glider.crouch = 0;
    glider.startFlight(glider.pos.slice(), to, 'out', 2.9);
    D.phase = 'out'; D.t = 0;
    swaySpring.v += 7; gust = 0.8;
    if (A8.audio) A8.audio.whoosh(2.9, false);
  }
  const busy = () => D.act && D.act.busy;
  // judging the distance before a leap: a few quick, clear nods of the head (up–down), eased in and out
  const nod = (t, dur, amp) => (t > 0 && t < dur ? Math.sin(t * 15.2) * amp * smooth(0, 0.12, t) * (1 - smooth(dur - 0.16, dur, t)) : 0);

  // small self-motivated things it does while perched
  const acts = {
    lookViewer: { dur: 2.2, start() { glider.lookPoint = W.camPos; }, end() { glider.lookPoint = null; } },
    lookMoon: { dur: 2.4, start() { glider.lookPoint = V.mad(cam.pos, MOON, 500); }, end() { glider.lookPoint = null; } },
    lookDish: { dur: 2.6, start() { glider.lookPoint = V.add(W.dish.c, [0, 2, 0]); glider.sniff = 1; }, end() { glider.lookPoint = null; glider.sniff = 0; } },
    situp: { dur: 3.4, start() { glider.sitT = 1; }, end() { glider.sitT = 0; } },
    sniffAir: { dur: 1.8, start() { glider.sniff = 1; glider.lookPoint = V.add(glider.pos, [18, 16, 10]); }, end() { glider.sniff = 0; glider.lookPoint = null; } },
    blossom: {
      dur: 6.5, busy: false,
      start() { glider.xT = 12.2; },
      tick(t) {
        if (Math.abs(glider.x - 12.2) < 0.6) {
          const b = scene.blossoms[3] || scene.blossoms[scene.blossoms.length - 1], sw = swaySpring.x * W.swayK(20);
          glider.headingT = -0.25;
          glider.lookPoint = V.add(b.c, [0, sw + 0.4, 0]);
          glider.sniff = t < 3.2 ? 1 : 0.3;
          glider.tongue = t > 3.2 && t < 5.8 ? 0.5 + 0.5 * Math.sin(time * 26) : 0;   // lapping nectar
        }
      },
      end() { glider.sniff = 0; glider.tongue = 0; glider.lookPoint = null; glider.xT = perchX; glider.headingT = -0.55; },
    },
    flick: { dur: 0.8, start() { glider.tailFlick = 1; }, end() {} },
    groom: {
      dur: 3.6,
      start() { glider.sitT = 1; glider.holdT = 1; glider.holdW = 0.25; },
      tick(t) { glider.nibble = 0.5 + 0.5 * Math.sin(time * 9); glider.tongue = 0.35 + 0.35 * Math.sin(time * 18); glider.lookPoint = null; },
      end() { glider.sitT = 0; glider.holdT = 0; glider.nibble = 0; glider.tongue = 0; },
    },
  };
  function pickAct() {
    const r = R();
    const name = r < 0.22 ? 'lookViewer' : r < 0.36 ? 'situp' : r < 0.5 ? 'lookDish' : r < 0.62 ? 'sniffAir' : r < 0.74 ? 'groom' : r < 0.86 ? 'blossom' : r < 0.93 ? 'lookMoon' : 'flick';
    startAct(name);
  }
  function startAct(name) {
    endAct();
    D.act = Object.assign({ name }, acts[name]); D.actT = 0;
    if (D.act.start) D.act.start();
  }
  function endAct() {
    if (D.act && D.act.end) D.act.end();
    D.act = null; D.nextAct = 0.6 + R() * 2.2;
  }

  function direct(dt) {
    D.t += dt;
    swaySpring.step(0, dt);
    gust = damp(gust, 0, 1.6, dt);
    const sway = swaySpring.x + Math.sin(time * 0.83) * 0.22 + Math.sin(time * 1.37 + 1) * 0.12;
    scene.sway = sway; scene.gust = gust;
    glider.limbSwayY = sway;
    if (D.phase === 'intro') {
      glider.lookPoint = W.camPos;
      const T = num('intro', 2.8);
      // it sizes up the jump: the head bobs up and down to judge the distance
      glider.prepNod = nod(D.t - (T - 1.35), 1.25, 0.4);
      if (D.t > T) startIn();
    } else if (D.phase === 'care') {
      D.careT += dt; D.sinceGlide += dt;
      const interacting = A8.care && A8.care.tick(dt);
      const ecoOn = A8.eco && A8.eco.tick(dt, interacting);
      if (ecoOn) {
        // gathering a leaf for the nest: nothing else butts in, and the urge to glide waits until it is done
        if (D.act) endAct();
        D.sinceGlide = Math.min(D.sinceGlide, AUTO - 6);
      } else if (!interacting) {
        if (D.act) {
          D.actT += dt;
          if (D.act.tick) D.act.tick(D.actT);
          if (D.actT > D.act.dur) endAct();
        } else {
          D.nextAct -= dt;
          if (D.nextAct <= 0) pickAct();
        }
        // it gets the urge to glide again by itself (and always within the first minute)
        if (D.sinceGlide > AUTO && !(D.act && D.act.name === 'blossom')) startOut();
      } else if (D.act) endAct();
    } else if (D.phase === 'prep') {
      // turn to face the far tree, bob the head up and down to judge the distance, crouch, then leap
      glider.crouch = smooth(1.25, 1.95, D.t) * 1.0 + smooth(0.3, 0.6, D.t) * 0.15;
      glider.wander.yaw = 0;
      glider.prepNod = nod(D.t - 0.5, 1.3, 0.44);
      if (D.t > 2.1) { glider.prepNod = 0; doOut(); }
    } else if (D.phase === 'farwait') {
      // hop-climb up the trunk; at the top pivot round head-down, find us, bob to judge the distance, leap home
      const climbT = farHigh - farLow;
      if (D.t > 0.7 && D.climb < climbT) {
        const ph = (D.t - 0.7) * 3.2, hop = Math.max(0, Math.sin(ph * Math.PI));
        D.climb = Math.min(climbT, D.climb + hop * (D.hurry ? 420 : 250) * dt);
        glider.farAnchor = scene.trunkAt(farLow + D.climb);      // follows the lean of the trunk
        glider.squash.x = 0.25 * (1 - hop);
      } else if (D.climb >= climbT) {
        D.readyT += dt;
        glider.cling.flipT = 1; glider.lookPoint = W.camPos;
        const T = D.hurry ? 1.25 : num('farwait', 2.3);
        glider.prepNod = nod(D.readyT - (T - 1.1), 1.05, 0.4);
        if (D.readyT > T) startIn();
      }
    }
  }

  let quality = num('q', 1), last = 0, frames = 0, slow = 0, fast = 0, lost = false;

  // ---------------- input ----------------
  const ptr = { down: false, id: null, x: 0, y: 0, sx: 0, sy: 0, moved: 0, t0: 0, lastT: 0, mode: null };
  A8.ptr = ptr;
  function hitGlider(x, y) {
    if (glider.mode === 'glide') return null;
    const pts = [['head', rig.headPoint([1.5, 0.3, 0]), 3.4], ['body', rig.wp[rig.B.spine], 4.2], ['body', rig.wp[rig.B.pelvis], 3.6]];
    let best = null;
    for (const [name, p, rad] of pts) {
      const s = screenOf(p), pxPerCm = (window.innerHeight / (2 * Math.tan(cam.fovEff / 2))) / s[2];
      const d = Math.hypot(s[0] - x, s[1] - y);
      if (d < rad * pxPerCm * 1.25 + 12 && (!best || d < best.d)) best = { name, p, d };
    }
    return best;
  }
  function onDown(e) {
    if (ptr.down) {
      // a second finger: ignore it while the first is busy, but let it take over from a hand that is just resting
      if (time - ptr.lastT < 0.45) return;
      if (ptr.mode === 'care' && A8.care) A8.care.up(ptr.x, ptr.y);
      ptr.down = false;
    }
    ptr.lastT = time;
    ptr.down = true; ptr.id = e.pointerId; ptr.x = ptr.sx = e.clientX; ptr.y = ptr.sy = e.clientY; ptr.moved = 0; ptr.t0 = time; ptr.mode = null;
    if (A8.audio) A8.audio.unlock();
    if (D.phase === 'intro') { D.t = 99; return; }
    if (D.phase === 'farwait') { D.hurry = true; return; }
    if (D.phase !== 'care') return;
    if (A8.care && A8.care.down(e.clientX, e.clientY)) { ptr.mode = 'care'; return; }
    // a touch on the leafy spray or on the nest hollow: "another leaf for the nest"
    if (A8.eco && A8.eco.tap(e.clientX, e.clientY)) { ptr.mode = 'eco'; return; }
    ptr.mode = 'bg';
  }
  function onMove(e) {
    if (!ptr.down || e.pointerId !== ptr.id) return;
    const mv = Math.hypot(e.clientX - ptr.x, e.clientY - ptr.y);
    if (mv > 1.5) ptr.lastT = time;
    ptr.moved += mv;
    ptr.x = e.clientX; ptr.y = e.clientY;
    if (ptr.mode === 'care' && A8.care) A8.care.move(e.clientX, e.clientY);
  }
  function onUp(e) {
    if (A8.audio) A8.audio.unlock();
    if (!ptr.down || e.pointerId !== ptr.id) return;
    ptr.down = false;
    if (ptr.mode === 'care' && A8.care) A8.care.up(e.clientX, e.clientY);
    else if (ptr.mode === 'bg' && D.phase === 'care' && ptr.moved < 30 && !(A8.eco && A8.eco.busy())) {
      // tap on the limb → it bounds over; tap out in the night → it glides to the far tree
      const r = rayOf(e.clientX, e.clientY);
      const t = -r.o[2] / r.d[2], hx = r.o[0] + r.d[0] * t, hy = r.o[1] + r.d[1] * t;
      const b = glider.limbTop(hx);
      if (Math.abs(hy - b.c[1]) < b.r + 3 && hx > -24 && hx < 24) {
        endAct(); glider.xT = clamp(hx, -20, 20); D.nextAct = 2.5;
        glider.lookPoint = null;
      } else if (A8.eco && A8.eco.on && A8.eco.runs === 0) A8.eco.req = 2.5;   // its very first job is always the leaf for the nest
      else if (!(A8.care && A8.care.busy())) startOut();
    }
    ptr.mode = null;
  }
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // if the tablet takes the graphics context away (app switch, memory pressure), simply start afresh
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  document.addEventListener('visibilitychange', () => { last = 0; if (A8.audio) A8.audio.hush(document.hidden); });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  A8.game = { D, cam, screenOf, rayOf, startOut, endAct, startAct, hitGlider, swaySpring, perchX, autoT: AUTO, step: (dt) => step(dt), get time() { return time; }, addGust(g) { gust = Math.max(gust, g); } };

  // ---------------- frame ----------------
  function step(dt) {
    time += dt;
    direct(dt);
    glider.update(dt, time);
    if (A8.eco) A8.eco.post(dt);
    if (A8.foods) A8.foods.update(dt, time);
    if (home) home.update(dt);
    if (A8.fx) A8.fx.update(dt);
    camUpdate(dt, false);
  }
  function render() {
    shadowPass();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, Wd, Hd);
    gl.clearColor(0.01, 0.015, 0.03, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const dist = V.dist(glider.pos, cam.pos);
    const px = (2 * Math.tan(cam.fovEff / 2)) / Hd;
    const sv = V.mul(glider.vel, 0.0011), sl = V.len(sv);
    const fr = {
      VP: cam.VP, invVP: cam.invVP, cam: cam.pos, camR: cam.R, camU: cam.U, time, px, w: Wd, h: Hd, setLights,
      lod: clamp(lerp(1, 0.2, smooth(150, 650, dist)) * quality, 0.05, 1),
      fluff: glider.fluff, whisk: glider.whisk, vel: sl > 0.55 ? V.mul(sv, 0.55 / sl) : sv,
      winDir, winX, winY, farGlint: smooth(250, 700, dist), star: 1 - cam.blur * 0.85,
    };
    scene.drawBackground(fr, cam.blur * num('blur', 30) * (Hd / 1500));
    scene.drawNear(fr);
    if (home) home.draw(fr);
    if (A8.foods) A8.foods.draw(fr);
    gpu.draw(rig, fr);
    if (A8.fx) A8.fx.draw(fr);
  }


  const ff = num('ff', 0);
  if (qs.get('phase') === 'care') { D.t = 99; }
  camUpdate(0.016, true);
  if (ff > 0) for (let i = 0; i < ff * 60; i++) step(1 / 60);
  const freeze = qs.has('freeze');
  function frame(now) {
    const dtRaw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    const dt = Math.min(dtRaw, 1 / 20);
    if (lost) { requestAnimationFrame(frame); return; }
    if (!freeze) step(dt);
    render();
    frames++; window.__frames = frames;
    // adaptive quality: keep the coat as dense as the device comfortably allows
    if (frames > 30 && !qs.has('q')) {
      if (dtRaw > 1 / 40) slow++; else slow = Math.max(0, slow - 1);
      if (dtRaw < 1 / 55) fast++; else fast = 0;
      if (slow > 40 && quality > 0.3) { quality *= 0.8; slow = 0; if (quality < 0.55 && renderScale > 0.75) { renderScale = 0.75; resize(); } }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
