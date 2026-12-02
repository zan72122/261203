// a07 — exhibit layout shared by the scene mesher and the otter's brain.
// World: +X right (pool side), +Y up, +Z toward the visitor. Water surface at y = 0.
(function () {
  'use strict';
  var A = (window.A07 = window.A07 || {});
  var V = A.V;
  var W = (A.World = {});

  W.GLASS_Z = 0.62;      // acrylic front
  W.BACK_Z = -1.05;      // rock wall
  W.POOL_X0 = 0.10;      // shoreline (approx)
  W.POOL_X1 = 1.75;
  W.LEFT_X = -1.75;
  W.FLOOR_Y = -0.56;
  W.STAGE = [-0.42, 0.24];          // where the otter comes to meet the visitor
  W.EXIT = [0.0, 0.18];             // where it climbs out
  W.EYE = [0.02, 0.40, 3.45];       // visitor's eye (camera position)

  // shore profile along x (piecewise smooth)
  var PX = [-0.06, 0.10, 0.24, 0.48, 0.74], PY = [0.085, 0.012, -0.065, -0.36, -0.56];
  function shore(x) {
    if (x <= PX[0]) return PY[0];
    for (var i = 0; i < PX.length - 1; i++) {
      if (x < PX[i + 1]) {
        var t = (x - PX[i]) / (PX[i + 1] - PX[i]);
        // hermite with matched slopes (finite differences) for a smooth bank
        var m0 = i > 0 ? (PY[i + 1] - PY[i - 1]) / (PX[i + 1] - PX[i - 1]) : 0;
        var m1 = i < PX.length - 2 ? (PY[i + 2] - PY[i]) / (PX[i + 2] - PX[i]) : 0;
        var dx = PX[i + 1] - PX[i];
        var t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * PY[i] + (t3 - 2 * t2 + t) * dx * m0 + (-2 * t3 + 3 * t2) * PY[i + 1] + (t3 - t2) * dx * m1;
      }
    }
    return PY[PY.length - 1];
  }

  W.groundY = function (x, z) {
    var y = shore(x);
    var landK = A.smooth(0.2, -0.06, x);
    // soft undulation of the sand / rock
    y += (0.010 * Math.sin(x * 5.1 + 1.0) * Math.cos(z * 4.3) + 0.004 * Math.sin(x * 13.0 + z * 9.0)) * (0.35 + 0.65 * landK);
    // rock terrace at the back-left (the slide starts up there)
    var tz = A.smooth(-0.30, -0.66, z), tx = A.smooth(0.02, -0.50, x);
    y += tz * tx * 0.34;
    // back of the pool rises into the rock wall
    var bw = A.smooth(-0.86, -1.06, z);
    y += bw * bw * 0.9;
    return y;
  };
  W.baseY = W.groundY;   // smooth profile; Scene swaps groundY for the sculpted terrain once it exists
  W.normal = function (x, z) {
    var e = 0.01;
    var dx = W.groundY(x + e, z) - W.groundY(x - e, z), dz = W.groundY(x, z + e) - W.groundY(x, z - e);
    return V.norm([-dx, 2 * e, -dz]);
  };
  W.isWater = function (x, z) { return x > W.POOL_X0 && W.groundY(x, z) < -0.03; };
  W.depthAt = function (x, z) { return Math.max(0, -W.groundY(x, z)); };

  // the slide: a half-pipe from the terrace down into the pool
  W.SLIDE = [
    [-0.80, 0.560, -0.80], [-0.56, 0.525, -0.78], [-0.30, 0.44, -0.72], [-0.02, 0.31, -0.62],
    [0.24, 0.185, -0.50], [0.46, 0.095, -0.38], [0.60, 0.060, -0.30]
  ];
  // Catmull-Rom sample, u in 0..1
  W.slideAt = function (u) {
    var P = W.SLIDE, n = P.length - 1;
    var f = A.clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
    var p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(n, i + 2)];
    var o = [0, 0, 0];
    for (var k = 0; k < 3; k++) {
      o[k] = 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t);
    }
    return o;
  };
  W.SLIDE_R = 0.105;
})();
