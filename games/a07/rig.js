// a07 — otter rig: spine nodes → bone frames, two-bone limb IK, verlet tail.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var V = A.V, M = A.M, OM = A.OtterModel, B = OM.B;
  var Rig = (A.Rig = {});

  var SEG = []; // spine segment lengths
  for (var i = 0; i < 7; i++) SEG.push(OM.SPX[i + 1] - OM.SPX[i]);
  Rig.SEG = SEG;
  var TSEG = 0.045;
  Rig.TSEG = TSEG;

  var armL = OM.arm(-1), armR = OM.arm(1), legL = OM.leg(-1), legR = OM.leg(1);
  Rig.L1A = V.dist(armL.S, armL.E); Rig.L2A = V.dist(armL.E, armL.W);
  Rig.L1L = V.dist(legL.S, legL.E); Rig.L2L = V.dist(legL.E, legL.W);
  // shoulder / hip offsets in chest / pelvis bone space
  Rig.SH = [[armL.S[0] - OM.SPX[4], armL.S[1], armL.S[2]], [armR.S[0] - OM.SPX[4], armR.S[1], armR.S[2]]];
  Rig.HIP = [[legL.S[0], legL.S[1], legL.S[2]], [legR.S[0], legR.S[1], legR.S[2]]];
  Rig.WRIST_H = OM.GROUND - armL.W[1];   // negative: wrist sits this far above the sole
  Rig.ANKLE_H = legL.W[1] - OM.GROUND;   // ankle height above the ground when the foot is flat
  Rig.WRIST_UP = armL.W[1] - OM.GROUND;

  // two-bone IK: returns elbow position. pole = preferred elbow direction (world)
  function ik2(S, T, l1, l2, pole) {
    var d = V.sub(T, S), dist = V.len(d);
    var maxR = (l1 + l2) * 0.999, minR = Math.abs(l1 - l2) * 1.05 + 0.002;
    var dir = dist > 1e-6 ? V.scale(d, 1 / dist) : [0, -1, 0];
    var dd = A.clamp(dist, minR, maxR);
    var a = (l1 * l1 - l2 * l2 + dd * dd) / (2 * dd);
    var h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    var perp = V.orth(pole, dir, [0, 0, 1]);
    var E = V.add(V.addS(S, dir, a), V.scale(perp, h));
    var W = V.addS(S, dir, dd);
    return { E: E, W: W };
  }
  Rig.ik2 = ik2;

  function frame(x, yHint, p) {
    var y = V.orth(yHint, x, [0, 1, 0]);
    var z = V.cross(x, y);
    return M.basis(x, y, z, p);
  }

  // pose → 27 world matrices
  // pose: nodes[8], dorsalP, dorsalC, roll[8], headFwd, headUp, jaw, tail[7], limbs[4]{pos,fwd,up,pole}
  Rig.solve = function (pose, out) {
    out = out || [];
    var n = pose.nodes, i;
    for (i = 0; i < 7; i++) {
      var x = V.norm(V.sub(n[i + 1], n[i]));
      var t = Math.min(1, i / 4);
      var dh = V.lerp(pose.dorsalP, pose.dorsalC, t);
      if (i > 4) dh = V.lerp(pose.dorsalC, pose.headUp, (i - 4) / 3);
      var y = V.orth(dh, x, [0, 1, 0]);
      if (pose.roll && pose.roll[i]) y = V.rot(y, x, pose.roll[i]);
      out[i] = M.basis(x, y, V.cross(x, y), n[i]);
    }
    var hf = V.norm(pose.headFwd);
    var hu = V.orth(pose.headUp, hf, [0, 1, 0]);
    if (pose.roll && pose.roll[7]) hu = V.rot(hu, hf, pose.roll[7]);
    out[B.HEAD] = M.basis(hf, hu, V.cross(hf, hu), n[7]);
    // jaw
    var jl = M.mul(M.trans(OM.JAW_H[0] - OM.HC[0], OM.JAW_H[1] - OM.HC[1], 0), M.rotZ(OM.JAW_OPEN0 - (pose.jaw || 0)));
    out[B.JAW] = M.mul(out[B.HEAD], jl);
    // tail: bones point from node j toward j+1 (backwards), local +x looks forward
    var tl = pose.tail;
    var px = out[0];
    var tUp = [px[4], px[5], px[6]];
    for (i = 0; i < 6; i++) {
      var tx = V.norm(V.sub(tl[i], tl[i + 1]));
      var ty = V.orth(tUp, tx, [0, 1, 0]);
      out[B.T0 + i] = M.basis(tx, ty, V.cross(tx, ty), tl[i]);
      tUp = ty;
    }
    // limbs
    for (var li = 0; li < 4; li++) {
      var L = pose.limbs[li], isArm = li < 2, side = li % 2;
      var parent = isArm ? out[B.SP4] : out[B.SP0];
      var S = M.tp(parent, isArm ? Rig.SH[side] : Rig.HIP[side]);
      var l1 = isArm ? Rig.L1A : Rig.L1L, l2 = isArm ? Rig.L2A : Rig.L2L;
      var r = ik2(S, L.pos, l1, l2, L.pole);
      var nrm = V.cross(V.sub(r.E, S), V.sub(r.W, r.E));
      if (V.len(nrm) < 1e-8) nrm = V.cross(V.sub(r.E, S), L.pole);
      nrm = V.norm(nrm);
      if (!isArm) nrm = V.scale(nrm, -1);
      var b0 = (isArm ? B.ARM_L : B.THI_L) + side * 3;
      out[b0] = OM.limbFrame(S, r.E, nrm);
      out[b0 + 1] = OM.limbFrame(r.E, r.W, nrm);
      var hx = V.norm(L.fwd), hy = V.orth(L.up, hx, [0, 1, 0]);
      out[b0 + 2] = M.basis(hx, hy, V.cross(hx, hy), r.W);
      L.S = S; L.E = r.E; L.W = r.W;
    }
    return out;
  };

  // ---- tail: verlet rope with bend stiffness, pinned to the pelvis ----
  Rig.tailInit = function (root, back) {
    var t = { p: [], q: [] };
    for (var i = 0; i < 7; i++) { var p = V.addS(root, back, i * TSEG); t.p.push(p); t.q.push(V.copy(p)); }
    return t;
  };
  // root: world pos of tail base, back: unit dir the tail leaves the body, groundY(x,z), stiff 0..1, wave(j)->vec3 offset
  Rig.tailStep = function (t, root, back, dt, groundY, opt) {
    opt = opt || {};
    var p = t.p, q = t.q, i;
    var damp = Math.pow(opt.damp === undefined ? 0.02 : opt.damp, dt);
    var grav = opt.grav === undefined ? -3.0 : opt.grav;
    var stiff = 1 - Math.pow(1 - (opt.stiff === undefined ? 0.22 : opt.stiff), dt * 60);
    p[0] = V.copy(root); q[0] = V.copy(root);
    for (i = 1; i < 7; i++) {
      var vel = V.scale(V.sub(p[i], q[i]), damp);
      q[i] = V.copy(p[i]);
      p[i] = V.add(p[i], vel);
      p[i][1] += grav * dt * dt;
    }
    for (var it = 0; it < 3; it++) {
      for (i = 1; i < 7; i++) {
        // bend stiffness: want to continue the previous segment (blended with body-back)
        var prevDir = i > 1 ? V.norm(V.sub(p[i - 1], p[i - 2])) : back;
        var want = V.norm(V.lerp(prevDir, back, i === 1 ? 1 : 0.18));
        var tgt = V.addS(p[i - 1], want, TSEG);
        if (opt.wave) tgt = V.add(tgt, opt.wave(i));
        p[i] = V.lerp(p[i], tgt, stiff * (i === 1 ? 2.2 : 1) > 1 ? 1 : stiff * (i === 1 ? 2.2 : 1));
        // length
        var d = V.sub(p[i], p[i - 1]), l = V.len(d) || 1e-6;
        p[i] = V.addS(p[i - 1], d, TSEG / l);
        // ground
        if (groundY) {
          var rad = 0.036 - i * 0.0042;
          var gy = groundY(p[i][0], p[i][2]) + rad;
          if (p[i][1] < gy) { p[i][1] = gy; q[i][0] = A.mix(q[i][0], p[i][0], 0.3); q[i][2] = A.mix(q[i][2], p[i][2], 0.3); }
        }
      }
    }
    return p;
  };
})();
