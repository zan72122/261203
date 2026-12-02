// Mathematically exact Dihedral Group (D_n) & Infinite Coxeter Triangle Reflection Engine
window.SymmetryEngine = (function () {
  // Supported dihedral click-stops in Open Mode (generously spaced for 5yo touch; free drag still hits all angles!)
  const DIHEDRAL_STOPS = [
    { n: 2, theta: Math.PI / 2 },
    { n: 3, theta: Math.PI / 3 },
    { n: 4, theta: Math.PI / 4 },
    { n: 6, theta: Math.PI / 6 }
  ];

  // Exact Euclidean triangle reflection groups for Infinite Mode (3 closed mirrors)
  // hex6:  (60, 60, 60) -> D3 hexagon on hex lattice (p6m)
  // sq8:   (45, 45, 90) -> D4 square on square lattice (p4m)
  // hex12: (30, 60, 90) -> D6 hexagon on hex lattice (p6m)
  const INFINITE_MODES = {
    hex6: {
      id: 'hex6',
      n: 3,
      theta: Math.PI / 3,
      isRightTriangle: false,
      lattice: 'hex'
    },
    sq8: {
      id: 'sq8',
      n: 4,
      theta: Math.PI / 4,
      isRightTriangle: true,
      lattice: 'square'
    },
    hex12: {
      id: 'hex12',
      n: 6,
      theta: Math.PI / 6,
      isRightTriangle: true,
      lattice: 'hex'
    }
  };

  function getPhi0(theta, isRightTriangle) {
    return isRightTriangle ? Math.PI / 2 : Math.PI / 2 - theta / 2;
  }

  // Convert screen (sx, sy) to wedge local (u, v) given hinge (ox, oy), scale, and phi0
  function screenToWedge(sx, sy, ox, oy, phi0, camScale = 1) {
    const dx = (sx - ox) / camScale;
    const dy = (sy - oy) / camScale;
    const c = Math.cos(-phi0);
    const s = Math.sin(-phi0);
    return {
      u: dx * c - dy * s,
      v: dx * s + dy * c
    };
  }

  // Convert wedge local (u, v) to screen (sx, sy)
  function wedgeToScreen(u, v, ox, oy, phi0, camScale = 1) {
    const c = Math.cos(phi0);
    const s = Math.sin(phi0);
    return {
      x: ox + (u * c - v * s) * camScale,
      y: oy + (u * s + v * c) * camScale
    };
  }

  // Return triangle vertices [O, A, B] in Wedge Frame for current geometry
  // For symmetric wedge (open or hex6): O=(0,0), A=(R,0), B=(R*cos(theta), R*sin(theta)), apothem h = R*cos(theta/2)
  // For right triangle (sq8, hex12):    O=(0,0), A=(h,0), B=(h, h*tan(theta))
  function getTriangleGeometry(theta, R, isRightTriangle) {
    if (!isRightTriangle) {
      const h = R * Math.cos(theta / 2);
      const A = { u: R, v: 0 };
      const B = { u: R * Math.cos(theta), v: R * Math.sin(theta) };
      return {
        O: { u: 0, v: 0 },
        A,
        B,
        h,
        R,
        // 3 inward-pointing wall half-planes: dot(p, n) >= d_min (here offset from 0: dot(p, n) + c >= 0)
        walls: [
          { nx: 0, ny: 1, c: 0, wallId: 0 }, // Mirror 1: psi = 0
          { nx: Math.sin(theta), ny: -Math.cos(theta), c: 0, wallId: 1 }, // Mirror 2: psi = theta
          { nx: -Math.cos(theta / 2), ny: -Math.sin(theta / 2), c: h, wallId: 2 } // Front / Mirror 3
        ]
      };
    } else {
      // Choose apothem h so the visual tile size feels lush & generous on iPad
      const h = R * 0.866; // matches hex6 apothem seamlessly!
      const A = { u: h, v: 0 };
      const B = { u: h, v: h * Math.tan(theta) };
      const outerR = Math.hypot(B.u, B.v);
      return {
        O: { u: 0, v: 0 },
        A,
        B,
        h,
        R: outerR,
        walls: [
          { nx: 0, ny: 1, c: 0, wallId: 0 }, // Mirror 1: psi = 0
          { nx: Math.sin(theta), ny: -Math.cos(theta), c: 0, wallId: 1 }, // Mirror 2: psi = theta
          { nx: -1, ny: 0, c: h, wallId: 2 } // Mirror 3: u = h (perpendicular to Mirror 1)
        ]
      };
    }
  }

  // Return centroid of the fundamental triangle (safe drop spot)
  function getTriangleCentroid(geom) {
    return {
      u: (geom.O.u + geom.A.u + geom.B.u) / 3,
      v: (geom.O.v + geom.A.v + geom.B.v) / 3
    };
  }

  // Test if (u, v) is inside the fundamental triangle (with optional margin >= 0 to expand hit area)
  function isPointInTriangle(u, v, geom, expandMargin = 0) {
    for (const w of geom.walls) {
      if (u * w.nx + v * w.ny + w.c < -expandMargin) return false;
    }
    return true;
  }

  // Clamp and reflect object physics inside the 3 walls of the fundamental triangle
  // Returns list of wall impact events { wallId, u, v, speed }
  function constrainAndBounce(obj, geom, isClosed, padExtra = 2) {
    const impacts = [];
    const r = obj.radius + padExtra;

    // 2 iterations guarantees clean corner resolution near the hinge O
    for (let iter = 0; iter < 2; iter++) {
      for (const w of geom.walls) {
        const dist = obj.u * w.nx + obj.v * w.ny + w.c;
        // Near the narrow hinge corner, allow slight soft squeeze so nothing gets stuck
        const effectiveR = r;
        if (dist < effectiveR) {
          const push = effectiveR - dist;
          obj.u += w.nx * push;
          obj.v += w.ny * push;

          const vn = obj.vu * w.nx + obj.vv * w.ny;
          if (vn < 0) {
            const bounce = (w.wallId === 2 && !isClosed) ? 0.45 : obj.bounciness;
            obj.vu -= (1 + bounce) * vn * w.nx;
            obj.vv -= (1 + bounce) * vn * w.ny;

            // Tangential spin coupling for marbles/discs
            const tx = -w.ny;
            const ty = w.nx;
            const vt = obj.vu * tx + obj.vv * ty;
            obj.vAngle += vt * 0.008;

            if (iter === 0 && Math.abs(vn) > 38) {
              impacts.push({
                wallId: w.wallId,
                u: obj.u - w.nx * obj.radius,
                v: obj.v - w.ny * obj.radius,
                speed: Math.abs(vn)
              });
            }
          }
        }
      }
    }

    // Extra safety clamp: ensure object never escapes past the sharp hinge vertex O
    const distFromO = Math.hypot(obj.u, obj.v);
    const minDist = (r + 4) / Math.max(0.24, Math.sin(Math.atan2(geom.B.v, geom.B.u) / 2));
    if (distFromO < Math.min(minDist, geom.h * 0.34)) {
      const c = getTriangleCentroid(geom);
      const du = c.u - obj.u;
      const dv = c.v - obj.v;
      const dl = Math.hypot(du, dv) || 1;
      obj.u += (du / dl) * 2.5;
      obj.v += (dv / dl) * 2.5;
    }

    return impacts;
  }

  // Clamp a dragged point cleanly inside the fundamental triangle
  function clampPointInside(u, v, geom, radius) {
    let cu = u;
    let cv = v;
    const r = radius + 2;
    for (let iter = 0; iter < 3; iter++) {
      for (const w of geom.walls) {
        const dist = cu * w.nx + cv * w.ny + w.c;
        if (dist < r) {
          const push = r - dist;
          cu += w.nx * push;
          cv += w.ny * push;
        }
      }
    }
    return { u: cu, v: cv };
  }

  // Elastic soft collision between pairs of real objects inside the wedge
  function resolveObjectCollisions(objects, onCollide) {
    for (let i = 0; i < objects.length; i++) {
      const a = objects[i];
      for (let j = i + 1; j < objects.length; j++) {
        const b = objects[j];
        const du = b.u - a.u;
        const dv = b.v - a.v;
        const dist = Math.hypot(du, dv);
        const minDist = a.radius + b.radius + 1;
        if (dist > 0.001 && dist < minDist) {
          const nx = du / dist;
          const ny = dv / dist;
          const overlap = minDist - dist;

          // If one is currently dragged, push only the other one!
          if (a.dragging && !b.dragging) {
            b.u += nx * overlap;
            b.v += ny * overlap;
            b.vu += nx * overlap * 12;
            b.vv += ny * overlap * 12;
          } else if (b.dragging && !a.dragging) {
            a.u -= nx * overlap;
            a.v -= ny * overlap;
            a.vu -= nx * overlap * 12;
            a.vv -= ny * overlap * 12;
          } else {
            a.u -= nx * overlap * 0.5;
            a.v -= ny * overlap * 0.5;
            b.u += nx * overlap * 0.5;
            b.v += ny * overlap * 0.5;

            const rvu = b.vu - a.vu;
            const rvv = b.vv - a.vv;
            const velAlongNormal = rvu * nx + rvv * ny;
            if (velAlongNormal < 0) {
              const e = Math.min(a.bounciness, b.bounciness);
              const jImp = -(1 + e) * velAlongNormal * 0.5;
              a.vu -= jImp * nx;
              a.vv -= jImp * ny;
              b.vu += jImp * nx;
              b.vv += jImp * ny;

              if (Math.abs(velAlongNormal) > 42 && onCollide) {
                onCollide(a, b, Math.abs(velAlongNormal));
              }
            }
          }
        }
      }
    }
  }

  // Helper to apply unified Dihedral Group element k transform around origin
  // Even k: pure rotation k * theta (orientation preserving: r^m)
  // Odd k:  reflection (k + 1) * theta followed by y-flip (orientation reversing: r^m s)
  function applyDihedralTransform(ctx, k, theta) {
    if ((k & 1) === 0) {
      ctx.rotate(k * theta);
    } else {
      ctx.rotate((k + 1) * theta);
      ctx.scale(1, -1);
    }
  }

  // Offscreen rosette renderer for blazing-fast 60fps infinite lattice tiling
  let rosetteCanvas = null;
  let rosetteCtx = null;

  function ensureRosetteCanvas(pixelSize) {
    const s = Math.max(64, Math.ceil(pixelSize));
    if (!rosetteCanvas || rosetteCanvas.width !== s || rosetteCanvas.height !== s) {
      rosetteCanvas = document.createElement('canvas');
      rosetteCanvas.width = s;
      rosetteCanvas.height = s;
      rosetteCtx = rosetteCanvas.getContext('2d');
    }
    return { canvas: rosetteCanvas, ctx: rosetteCtx, size: s };
  }

  // Render the complete central rosette (hex6 / sq8 / hex12) into the offscreen canvas
  // drawWedgeFn(ctx, geom, reflectionDepth, isMirrored) renders the fundamental triangle
  function renderRosetteOffscreen(modeCfg, geom, dpr, drawWedgeFn) {
    const outerRadius = geom.R + 4;
    const cssSize = Math.ceil(outerRadius * 2 + 8);
    const { canvas, ctx, size } = ensureRosetteCanvas(cssSize * dpr);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const phi0 = getPhi0(modeCfg.theta, modeCfg.isRightTriangle);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dpr, dpr);
    ctx.rotate(phi0);

    const totalSectors = modeCfg.n * 2;
    for (let k = 0; k < totalSectors; k++) {
      ctx.save();
      applyDihedralTransform(ctx, k, modeCfg.theta);

      // Clip cleanly to slightly expanded triangle to guarantee zero hairline seams
      const pad = 0.75;
      const g = geom;
      const cU = (g.O.u + g.A.u + g.B.u) / 3;
      const cV = (g.O.v + g.A.v + g.B.v) / 3;
      const expand = (pt) => {
        const du = pt.u - cU;
        const dv = pt.v - cV;
        const l = Math.hypot(du, dv) || 1;
        return { u: pt.u + (du / l) * pad, v: pt.v + (dv / l) * pad };
      };
      const pO = expand(g.O);
      const pA = expand(g.A);
      const pB = expand(g.B);

      ctx.beginPath();
      ctx.moveTo(pO.u, pO.v);
      ctx.lineTo(pA.u, pA.v);
      ctx.lineTo(pB.u, pB.v);
      ctx.closePath();
      ctx.clip();

      const depth = Math.min(k, totalSectors - k);
      const isMirrored = (k & 1) === 1;
      drawWedgeFn(ctx, geom, depth, isMirrored, true, phi0);

      // Subtle mirror-silver bevel shimmer along triangle seams
      ctx.strokeStyle = 'rgba(255, 250, 232, 0.14)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(g.O.u, g.O.v);
      ctx.lineTo(g.A.u, g.A.v);
      ctx.lineTo(g.B.u, g.B.v);
      ctx.closePath();
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
    return { canvas, cssSize };
  }

  // Stamp the offscreen rosette across the ENTIRE viewport using exact Euclidean lattice vectors!
  function drawInfiniteTiling(ctx, width, height, ox, oy, camScale, modeCfg, geom, rosetteObj, alpha = 1) {
    const h = geom.h * camScale;
    const drawSize = rosetteObj.cssSize * camScale;
    const half = drawSize / 2;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (modeCfg.lattice === 'hex') {
      const stepX = h * Math.sqrt(3);
      const stepY = h * 2;
      const maxP = Math.ceil((Math.max(ox, width - ox) + half) / stepX) + 1;
      const maxQ = Math.ceil((Math.max(oy, height - oy) + half) / stepY) + 2;

      for (let p = -maxP; p <= maxP; p++) {
        const cx = ox + p * stepX;
        if (cx + half < -4 || cx - half > width + 4) continue;
        const yOffset = ((p % 2) + 2) % 2 === 1 ? h : 0;
        for (let q = -maxQ; q <= maxQ; q++) {
          const cy = oy + q * stepY + yOffset;
          if (cy + half < -4 || cy - half > height + 4) continue;
          ctx.drawImage(rosetteObj.canvas, cx - half, cy - half, drawSize, drawSize);
        }
      }
    } else {
      // Exact square lattice (2h, 2h) for sq8 (45-45-90)
      const step = h * 2;
      const maxP = Math.ceil((Math.max(ox, width - ox) + half) / step) + 1;
      const maxQ = Math.ceil((Math.max(oy, height - oy) + half) / step) + 1;

      for (let p = -maxP; p <= maxP; p++) {
        const cx = ox + p * step;
        if (cx + half < -4 || cx - half > width + 4) continue;
        for (let q = -maxQ; q <= maxQ; q++) {
          const cy = oy + q * step;
          if (cy + half < -4 || cy - half > height + 4) continue;
          ctx.drawImage(rosetteObj.canvas, cx - half, cy - half, drawSize, drawSize);
        }
      }
    }

    ctx.restore();
  }

  return {
    DIHEDRAL_STOPS,
    INFINITE_MODES,
    getPhi0,
    screenToWedge,
    wedgeToScreen,
    getTriangleGeometry,
    getTriangleCentroid,
    isPointInTriangle,
    constrainAndBounce,
    clampPointInside,
    resolveObjectCollisions,
    applyDihedralTransform,
    renderRosetteOffscreen,
    drawInfiniteTiling
  };
})();
