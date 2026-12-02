// Minimal-Surface & Plateau's Problem Physics Engine
// Implements:
//  1) Exact Catenoid variational profile r(z) = a cosh(z/a) & Goldschmidt pinch-off
//  2) Exact 120-degree Steiner / Plateau minimal network (3-ring Fermat-Torricelli & 4-ring T1 flip)
//  3) Exact Plateau Double-Bubble fusion with Young-Laplace curved septum
//  4) Giant Wall-to-Wall Plateau Foam Cathedral with live 120-degree tension relaxation,
//     90-degree free-boundary sliding, pressure-driven CMC arcs, T1 flips, and wall-pop merging.

const U_STAR = 1.199678640257734; // u * tanh(u) = 1
const LAMBDA_STAR = U_STAR / Math.cosh(U_STAR); // ~0.6627434193491816

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hypot(dx, dy) {
  return Math.sqrt(dx * dx + dy * dy);
}

// Solve u / cosh(u) = lambda on the stable catenoid branch u in [0, U_STAR]
function solveCatenoidU(lambda) {
  if (lambda <= 0.0001) return 0.0001;
  if (lambda >= LAMBDA_STAR) return null; // Beyond Goldschmidt limit!
  // Initial guess on stable branch (0 < u < U_STAR)
  let u = Math.min(U_STAR * 0.96, lambda * (1 + 0.52 * lambda * lambda));
  for (let i = 0; i < 10; i++) {
    const ch = Math.cosh(u);
    const sh = Math.sinh(u);
    const f = u - lambda * ch;
    const df = 1 - lambda * sh;
    if (Math.abs(df) < 1e-6) break;
    const step = f / df;
    u = clamp(u - step, 0.0001, U_STAR - 1e-5);
    if (Math.abs(step) < 1e-8) break;
  }
  return u;
}

// Compute exact catenoid cross-section radii along t in [0, 1]
function computeCatenoidProfile(dist, ringR, effectiveScale = 0.44) {
  // Effective axial distance between inner rims mapped to physical catenoid parameter
  const span = Math.max(4, dist - ringR * 0.55);
  const Lmath = span * effectiveScale;
  const lambda = Lmath / (2 * ringR);

  if (lambda >= LAMBDA_STAR * 0.992) {
    return {
      stable: false,
      lambda,
      tension: 1.0,
      waistRatio: 0.552,
      u: U_STAR
    };
  }
  const u = solveCatenoidU(lambda);
  const waistRatio = 1 / Math.cosh(u);
  const tension = clamp(lambda / LAMBDA_STAR, 0, 1);
  return {
    stable: true,
    lambda,
    tension,
    waistRatio,
    u
  };
}

// Exact Fermat-Torricelli point for 3 points (all angles < 120 deg -> exact 120-deg Steiner point)
function computeFermatPoint(p0, p1, p2) {
  const pts = [p0, p1, p2];
  // Check if any vertex angle >= 120 deg (cos <= -0.5)
  for (let i = 0; i < 3; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 3];
    const c = pts[(i + 2) % 3];
    const abx = b.x - a.x, aby = b.y - a.y;
    const acx = c.x - a.x, acy = c.y - a.y;
    const lab = hypot(abx, aby);
    const lac = hypot(acx, acy);
    if (lab < 1e-3 || lac < 1e-3) return { x: a.x, y: a.y, collapsedTo: i };
    const cosA = (abx * acx + aby * acy) / (lab * lac);
    if (cosA <= -0.5) {
      return { x: a.x, y: a.y, collapsedTo: i };
    }
  }
  // Weiszfeld iteration converges rapidly to exact 120-deg Fermat-Torricelli point
  let sx = (p0.x + p1.x + p2.x) / 3;
  let sy = (p0.y + p1.y + p2.y) / 3;
  for (let iter = 0; iter < 24; iter++) {
    let wx = 0, wy = 0, wsum = 0;
    for (let i = 0; i < 3; i++) {
      const dx = pts[i].x - sx;
      const dy = pts[i].y - sy;
      const d = Math.max(1e-3, hypot(dx, dy));
      const w = 1 / d;
      wx += pts[i].x * w;
      wy += pts[i].y * w;
      wsum += w;
    }
    sx = wx / wsum;
    sy = wy / wsum;
  }
  return { x: sx, y: sy, collapsedTo: -1 };
}

// Solve 4-terminal Full Steiner Tree for a given pairing ((a,b), (c,d))
// Returns { s1, s2, totalLen, bridgeLen, valid }
function solveSteiner4Pairing(pa, pb, pc, pd, initS1, initS2) {
  let s1x = initS1 ? initS1.x : (pa.x + pb.x) * 0.42 + (pc.x + pd.x) * 0.08;
  let s1y = initS1 ? initS1.y : (pa.y + pb.y) * 0.42 + (pc.y + pd.y) * 0.08;
  let s2x = initS2 ? initS2.x : (pc.x + pd.x) * 0.42 + (pa.x + pb.x) * 0.08;
  let s2y = initS2 ? initS2.y : (pc.y + pd.y) * 0.42 + (pa.y + pb.y) * 0.08;

  for (let iter = 0; iter < 30; iter++) {
    // Relax s1 toward (pa, pb, s2)
    let wx = 0, wy = 0, ws = 0;
    const n1 = [pa, pb, { x: s2x, y: s2y }];
    for (let k = 0; k < 3; k++) {
      const d = Math.max(1.5, hypot(n1[k].x - s1x, n1[k].y - s1y));
      const w = 1 / d;
      wx += n1[k].x * w;
      wy += n1[k].y * w;
      ws += w;
    }
    s1x = wx / ws;
    s1y = wy / ws;

    // Relax s2 toward (pc, pd, s1)
    wx = 0; wy = 0; ws = 0;
    const n2 = [pc, pd, { x: s1x, y: s1y }];
    for (let k = 0; k < 3; k++) {
      const d = Math.max(1.5, hypot(n2[k].x - s2x, n2[k].y - s2y));
      const w = 1 / d;
      wx += n2[k].x * w;
      wy += n2[k].y * w;
      ws += w;
    }
    s2x = wx / ws;
    s2y = wy / ws;
  }

  const bridgeLen = hypot(s2x - s1x, s2y - s1y);
  const totalLen =
    hypot(pa.x - s1x, pa.y - s1y) +
    hypot(pb.x - s1x, pb.y - s1y) +
    hypot(pc.x - s2x, pc.y - s2y) +
    hypot(pd.x - s2x, pd.y - s2y) +
    bridgeLen;

  return {
    s1: { x: s1x, y: s1y },
    s2: { x: s2x, y: s2y },
    totalLen,
    bridgeLen
  };
}

// =========================================================================
// GIANT WALL-TO-WALL PLATEAU FOAM CATHEDRAL (Cellular Variational Mesh)
// =========================================================================

// Sutherland-Hodgman polygon clip against half-plane (p - mid) . normal <= 0
function clipPolygonHalfPlane(poly, mx, my, nx, ny) {
  if (poly.length < 3) return [];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = (a.x - mx) * nx + (a.y - my) * ny;
    const db = (b.x - mx) * nx + (b.y - my) * ny;
    if (da <= 0) {
      out.push(a);
      if (db > 0) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    } else if (db <= 0) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

function polygonSignedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a * 0.5;
}

function polygonCentroid(pts) {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const f = p.x * q.y - q.x * p.y;
    a += f;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  if (Math.abs(a) < 1e-4) {
    let sx = 0, sy = 0;
    for (const p of pts) { sx += p.x; sy += p.y; }
    return { x: sx / pts.length, y: sy / pts.length };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

class FoamCathedral {
  constructor() {
    this.active = false;
    this.phase = 'idle'; // 'idle' | 'rising' | 'active' | 'clearing'
    this.riseProgress = 0;
    this.lockFlash = 0;
    this.bounds = { left: 20, right: 1000, top: 80, bottom: 600 };
    this.verts = []; // { id, x, y, vx, vy, pinRingId, boundary, alive }
    this.cells = []; // { id, verts: [vid...], alive, targetArea, area, pressure, hueSeed, ripple }
    this.edgeCurvatures = new Map(); // "u:v" -> smoothed curvature
    this.lastT1Time = 0;
    this.totalPopped = 0;
    this.initialCellCount = 0;
  }

  reset() {
    this.active = false;
    this.phase = 'idle';
    this.riseProgress = 0;
    this.lockFlash = 0;
    this.verts = [];
    this.cells = [];
    this.edgeCurvatures.clear();
    this.totalPopped = 0;
    this.initialCellCount = 0;
  }

  // Build clipped Voronoi cellular foam across the entire bathroom and pin bath rings to vertices
  build(bounds, rings) {
    this.bounds = { ...bounds };
    const { left, right, top, bottom } = bounds;
    const w = right - left;
    const h = bottom - top;

    // Seed 15 organic soap chambers across the bathroom (jittered grid)
    const cols = 5;
    const rows = 3;
    let seeds = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const jx = (Math.random() - 0.5) * 0.42;
        const jy = (Math.random() - 0.5) * 0.42;
        seeds.push({
          x: left + ((c + 0.5 + jx) / cols) * w,
          y: top + ((r + 0.5 + jy) / rows) * h
        });
      }
    }

    const baseRect = [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom }
    ];

    // 2 steps of Lloyd relaxation for natural soap-foam proportions
    let polys = [];
    for (let step = 0; step < 3; step++) {
      polys = [];
      for (let i = 0; i < seeds.length; i++) {
        let poly = baseRect.slice();
        for (let j = 0; j < seeds.length; j++) {
          if (i === j) continue;
          const mx = (seeds[i].x + seeds[j].x) * 0.5;
          const my = (seeds[i].y + seeds[j].y) * 0.5;
          const nx = seeds[j].x - seeds[i].x;
          const ny = seeds[j].y - seeds[i].y;
          poly = clipPolygonHalfPlane(poly, mx, my, nx, ny);
          if (poly.length < 3) break;
        }
        polys.push(poly);
      }
      if (step < 2) {
        for (let i = 0; i < seeds.length; i++) {
          if (polys[i].length >= 3) {
            const c = polygonCentroid(polys[i]);
            // Keep slight organic variety in cell sizes so pressure differences visibly curve walls!
            const blend = 0.72;
            seeds[i].x = seeds[i].x * (1 - blend) + c.x * blend;
            seeds[i].y = seeds[i].y * (1 - blend) + c.y * blend;
          }
        }
      }
    }

    // Deduplicate vertices & classify boundary flags
    this.verts = [];
    this.cells = [];
    this.edgeCurvatures.clear();

    const eps = 3.0;
    const findOrAddVert = (x, y) => {
      for (let i = 0; i < this.verts.length; i++) {
        const v = this.verts[i];
        if (Math.abs(v.x - x) < eps && Math.abs(v.y - y) < eps) {
          return v.id;
        }
      }
      const onLeft = Math.abs(x - left) < 4;
      const onRight = Math.abs(x - right) < 4;
      const onTop = Math.abs(y - top) < 4;
      const onBottom = Math.abs(y - bottom) < 4;
      let boundary = 'none';
      if ((onLeft || onRight) && (onTop || onBottom)) {
        boundary = 'corner';
      } else if (onTop) {
        boundary = 'top';
      } else if (onBottom) {
        boundary = 'bottom';
      } else if (onLeft) {
        boundary = 'left';
      } else if (onRight) {
        boundary = 'right';
      }
      const id = this.verts.length;
      this.verts.push({
        id,
        x: clamp(x, left, right),
        y: clamp(y, top, bottom),
        vx: 0,
        vy: 0,
        pinRingId: -1,
        boundary,
        alive: true
      });
      return id;
    };

    for (let i = 0; i < polys.length; i++) {
      let poly = polys[i];
      if (poly.length < 3) continue;
      // Ensure CCW orientation (positive signed area in standard coords; in canvas Y-down, area > 0 is CW, let's standardize area > 0)
      if (polygonSignedArea(poly) < 0) poly = poly.slice().reverse();

      const vids = [];
      for (let k = 0; k < poly.length; k++) {
        const vid = findOrAddVert(poly[k].x, poly[k].y);
        if (vids.length === 0 || vids[vids.length - 1] !== vid) {
          vids.push(vid);
        }
      }
      if (vids.length > 1 && vids[0] === vids[vids.length - 1]) vids.pop();
      if (vids.length < 3) continue;

      const area = Math.abs(polygonSignedArea(vids.map(id => this.verts[id])));
      if (area < 300) continue;

      this.cells.push({
        id: this.cells.length,
        verts: vids,
        alive: true,
        // Slightly randomize targetArea +/-18% so adjacent chambers have natural Laplace pressure differences & curved walls!
        targetArea: area * (0.86 + Math.random() * 0.28),
        area,
        pressure: 0,
        hueSeed: Math.random() * Math.PI * 2,
        ripple: 1.0
      });
    }

    // Pin each bath ring to the nearest available interior vertex so dragging any ring bends the entire cathedral!
    const usedVerts = new Set();
    for (const ring of rings) {
      let bestId = -1;
      let bestD = Infinity;
      for (const v of this.verts) {
        if (v.boundary !== 'none' || usedVerts.has(v.id)) continue;
        const d = hypot(v.x - ring.x, v.y - ring.y);
        if (d < bestD) {
          bestD = d;
          bestId = v.id;
        }
      }
      if (bestId !== -1) {
        usedVerts.add(bestId);
        this.verts[bestId].pinRingId = ring.id;
        // Gently pull ring toward this junction initially (or vice-versa)
        this.verts[bestId].x = this.verts[bestId].x * 0.4 + ring.x * 0.6;
        this.verts[bestId].y = this.verts[bestId].y * 0.4 + ring.y * 0.6;
      }
    }

    this.initialCellCount = this.cells.length;
    this.totalPopped = 0;
  }

  // Derive unique active edges from alive cells
  getEdges() {
    const edgeMap = new Map();
    for (const cell of this.cells) {
      if (!cell.alive || cell.verts.length < 3) continue;
      const vs = cell.verts;
      const n = vs.length;
      for (let i = 0; i < n; i++) {
        const u = vs[i];
        const v = vs[(i + 1) % n];
        if (u === v) continue;
        const key = u < v ? `${u}:${v}` : `${v}:${u}`;
        let e = edgeMap.get(key);
        if (!e) {
          e = {
            key,
            vA: u < v ? u : v,
            vB: u < v ? v : u,
            cellL: -1, // cell where directed edge goes vA -> vB
            cellR: -1  // cell where directed edge goes vB -> vA
          };
          edgeMap.set(key, e);
        }
        if (u < v) {
          e.cellL = cell.id;
        } else {
          e.cellR = cell.id;
        }
      }
    }
    return Array.from(edgeMap.values());
  }

  // Run variational surface-tension + Young-Laplace pressure relaxation!
  step(dt, rings, nowSec, onT1Flip) {
    if (this.phase === 'rising') {
      this.riseProgress += dt / 2.6;
      if (this.riseProgress >= 1) {
        this.riseProgress = 1;
        this.phase = 'active';
        this.active = true;
        this.lockFlash = 1.0;
        return 'locked';
      }
      return null;
    }

    if (this.phase !== 'active') return null;
    if (this.lockFlash > 0) this.lockFlash = Math.max(0, this.lockFlash - dt * 1.4);

    // Sync pinned vertices to their bath rings (or gently pull un-dragged rings to equilibrium!)
    const ringMap = new Map();
    for (const r of rings) ringMap.set(r.id, r);

    const { left, right, top, bottom } = this.bounds;
    const substeps = 4;
    const subDt = Math.min(dt, 0.033) / substeps;

    let cachedEdges = null;

    for (let s = 0; s < substeps; s++) {
      // 1. Update cell areas & Young-Laplace pressures
      for (const cell of this.cells) {
        if (!cell.alive || cell.verts.length < 3) continue;
        const pts = cell.verts.map(id => this.verts[id]);
        const area = Math.max(400, Math.abs(polygonSignedArea(pts)));
        cell.area = area;
        // Smaller cells + compressed cells have higher internal pressure (Laplace-Young!)
        const compression = (cell.targetArea - area) / Math.max(2000, cell.targetArea);
        const laplace = 36 / Math.sqrt(area);
        cell.pressure = clamp(compression * 2.4 + laplace, -1.2, 2.2);
        if (cell.ripple > 0) cell.ripple = Math.max(0, cell.ripple - subDt * 1.6);
      }

      // 2. Collect edges & accumulate exact Plateau surface tension (sum of unit tangents -> 120 deg!)
      //    plus Young-Laplace normal pressure force!
      const edges = this.getEdges();
      cachedEdges = edges;

      const fx = new Float64Array(this.verts.length);
      const fy = new Float64Array(this.verts.length);
      const deg = new Int32Array(this.verts.length);

      for (const e of edges) {
        const va = this.verts[e.vA];
        const vb = this.verts[e.vB];
        const dx = vb.x - va.x;
        const dy = vb.y - va.y;
        const len = Math.max(1e-2, hypot(dx, dy));
        const tx = dx / len;
        const ty = dy / len;

        // Unit surface tension force: minimizes total soap film length/area (forces 120-deg junctions!)
        const isBoundaryEdge = (e.cellL === -1 || e.cellR === -1) &&
          va.boundary !== 'none' && vb.boundary !== 'none';
        const tensionStrength = isBoundaryEdge ? 12 : 125;

        fx[e.vA] += tx * tensionStrength;
        fy[e.vA] += ty * tensionStrength;
        fx[e.vB] -= tx * tensionStrength;
        fy[e.vB] -= ty * tensionStrength;
        deg[e.vA]++;
        deg[e.vB]++;

        // Pressure difference across edge: pushes edge outward from higher-pressure cell
        const pL = e.cellL >= 0 ? this.cells[e.cellL].pressure : 0;
        const pR = e.cellR >= 0 ? this.cells[e.cellR].pressure : 0;
        const dP = pL - pR;
        // Normal pointing from cellL (inside CCW/canvas-CW right side) toward cellR
        // In canvas Y-down coords, for positive signedArea polygon going vA -> vB,
        // outward normal from cellL is (ty, -tx)
        const nx = ty;
        const ny = -tx;
        const pForce = clamp(dP * len * 0.42, -160, 160);
        fx[e.vA] += nx * pForce;
        fy[e.vA] += ny * pForce;
        fx[e.vB] += nx * pForce;
        fy[e.vB] += ny * pForce;
      }

      // 3. Integrate vertex positions with smooth viscous soap damping
      for (const v of this.verts) {
        if (!v.alive || deg[v.id] === 0) continue;

        if (v.pinRingId !== -1) {
          const ring = ringMap.get(v.pinRingId);
          if (ring) {
            if (ring.dragging) {
              // Follow dragged ring smoothly
              v.x += (clamp(ring.x, left + 28, right - 28) - v.x) * 0.42;
              v.y += (clamp(ring.y, top + 28, bottom - 28) - v.y) * 0.42;
              v.vx = 0;
              v.vy = 0;
            } else {
              // Un-dragged ring feels real surface tension tugging it gently!
              v.vx = (v.vx + fx[v.id] * subDt * 0.75) * 0.86;
              v.vy = (v.vy + fy[v.id] * subDt * 0.75) * 0.86;
              v.x = clamp(v.x + v.vx * subDt * 18, left + 36, right - 36);
              v.y = clamp(v.y + v.vy * subDt * 18, top + 36, bottom - 36);
              ring.x += (v.x - ring.x) * 0.28;
              ring.y += (v.y - ring.y) * 0.28;
            }
            continue;
          }
        }

        if (v.boundary === 'corner') continue;

        v.vx = (v.vx + fx[v.id] * subDt) * 0.82;
        v.vy = (v.vy + fy[v.id] * subDt) * 0.82;
        const maxStep = 10;
        const stepX = clamp(v.vx * subDt * 22, -maxStep, maxStep);
        const stepY = clamp(v.vy * subDt * 22, -maxStep, maxStep);

        // Free-boundary 90-degree sliding along walls, chrome rail, and tub water!
        if (v.boundary === 'top') {
          v.x = clamp(v.x + stepX, left + 16, right - 16);
          v.y = top;
          v.vy = 0;
        } else if (v.boundary === 'bottom') {
          v.x = clamp(v.x + stepX, left + 16, right - 16);
          v.y = bottom;
          v.vy = 0;
        } else if (v.boundary === 'left') {
          v.x = left;
          v.y = clamp(v.y + stepY, top + 16, bottom - 16);
          v.vx = 0;
        } else if (v.boundary === 'right') {
          v.x = right;
          v.y = clamp(v.y + stepY, top + 16, bottom - 16);
          v.vx = 0;
        } else {
          v.x = clamp(v.x + stepX, left + 12, right - 12);
          v.y = clamp(v.y + stepY, top + 12, bottom - 12);
        }
      }
    }

    // 4. Update smoothed edge curvatures (Young-Laplace arcs!) & check for T1 flips!
    if (cachedEdges) {
      for (const e of cachedEdges) {
        const va = this.verts[e.vA];
        const vb = this.verts[e.vB];
        const isWallBorder = (e.cellL === -1 || e.cellR === -1) &&
          va.boundary !== 'none' && vb.boundary !== 'none';

        let targetCurv = 0;
        if (!isWallBorder) {
          const pL = e.cellL >= 0 ? this.cells[e.cellL].pressure : 0;
          const pR = e.cellR >= 0 ? this.cells[e.cellR].pressure : 0;
          // Open air boundary bulges more dramatically!
          const scale = (e.cellL === -1 || e.cellR === -1) ? 0.34 : 0.24;
          targetCurv = clamp((pL - pR) * scale, -0.36, 0.36);
        }
        const prev = this.edgeCurvatures.get(e.key) ?? 0;
        this.edgeCurvatures.set(e.key, prev + (targetCurv - prev) * Math.min(1, dt * 10));
      }

      // Check for T1 topological transition on short interior edges!
      if (nowSec - this.lastT1Time > 0.35) {
        for (const e of cachedEdges) {
          if (e.cellL < 0 || e.cellR < 0) continue;
          const va = this.verts[e.vA];
          const vb = this.verts[e.vB];
          if (va.boundary !== 'none' || vb.boundary !== 'none') continue;
          if (va.pinRingId !== -1 && vb.pinRingId !== -1) continue;
          const len = hypot(vb.x - va.x, vb.y - va.y);
          if (len < 22) {
            if (this._tryT1Flip(e, nowSec)) {
              if (onT1Flip) onT1Flip((va.x + vb.x) * 0.5, (va.y + vb.y) * 0.5);
              break;
            }
          }
        }
      }
    }

    return null;
  }

  // Execute topological T1 neighbor-swap on a pinched interior edge
  _tryT1Flip(edge, nowSec) {
    const u = edge.vA;
    const v = edge.vB;
    const cellA = this.cells[edge.cellL]; // has ..., u, v, ...
    const cellB = this.cells[edge.cellR]; // has ..., v, u, ...
    if (!cellA || !cellB || !cellA.alive || !cellB.alive) return false;
    if (cellA.verts.length <= 3 || cellB.verts.length <= 3) return false;

    // Find the two cells touching u (cellC) and v (cellD) other than cellA, cellB
    let cellC = null;
    let cellD = null;
    for (const c of this.cells) {
      if (!c.alive || c.id === cellA.id || c.id === cellB.id) continue;
      const hasU = c.verts.includes(u);
      const hasV = c.verts.includes(v);
      if (hasU && !hasV) cellC = c;
      else if (hasV && !hasU) cellD = c;
    }
    if (!cellC || !cellD) return false;

    // Verify exact order in cellA (u -> v) and cellB (v -> u)
    const idxAu = cellA.verts.indexOf(u);
    const idxAv = cellA.verts.indexOf(v);
    if (idxAu === -1 || (idxAu + 1) % cellA.verts.length !== idxAv) return false;

    const idxBv = cellB.verts.indexOf(v);
    const idxBu = cellB.verts.indexOf(u);
    if (idxBv === -1 || (idxBv + 1) % cellB.verts.length !== idxBu) return false;

    // Rotate edge (u, v) 90 degrees around its midpoint to length 34px
    const vu = this.verts[u];
    const vv = this.verts[v];
    const mx = (vu.x + vv.x) * 0.5;
    const my = (vu.y + vv.y) * 0.5;
    const dx = vv.x - vu.x;
    const dy = vv.y - vu.y;
    const d = Math.max(1e-2, hypot(dx, dy));
    // Perpendicular vector
    const px = (-dy / d) * 18;
    const py = (dx / d) * 18;

    // Update vertex cycles for the 4 cells:
    // cellA drops v, cellB drops u, cellC inserts v after u, cellD inserts u after v
    const newA = cellA.verts.filter(id => id !== v);
    const newB = cellB.verts.filter(id => id !== u);

    const idxCu = cellC.verts.indexOf(u);
    const newC = cellC.verts.slice();
    newC.splice(idxCu + 1, 0, v);

    const idxDv = cellD.verts.indexOf(v);
    const newD = cellD.verts.slice();
    newD.splice(idxDv + 1, 0, u);

    // Choose rotation sign that keeps all 4 cells non-inverted (positive signed area)
    const oldPos = { ux: vu.x, uy: vu.y, vx: vv.x, vy: vv.y };
    let flipped = false;
    for (const sign of [1, -1]) {
      vu.x = clamp(mx - px * sign, this.bounds.left + 16, this.bounds.right - 16);
      vu.y = clamp(my - py * sign, this.bounds.top + 16, this.bounds.bottom - 16);
      vv.x = clamp(mx + px * sign, this.bounds.left + 16, this.bounds.right - 16);
      vv.y = clamp(my + py * sign, this.bounds.top + 16, this.bounds.bottom - 16);

      const okA = polygonSignedArea(newA.map(id => this.verts[id])) > 200;
      const okB = polygonSignedArea(newB.map(id => this.verts[id])) > 200;
      const okC = polygonSignedArea(newC.map(id => this.verts[id])) > 200;
      const okD = polygonSignedArea(newD.map(id => this.verts[id])) > 200;
      if (okA && okB && okC && okD) {
        flipped = true;
        break;
      }
    }

    if (!flipped) {
      vu.x = oldPos.ux; vu.y = oldPos.uy;
      vv.x = oldPos.vx; vv.y = oldPos.vy;
      return false;
    }

    cellA.verts = newA;
    cellB.verts = newB;
    cellC.verts = newC;
    cellD.verts = newD;
    cellA.ripple = 0.8;
    cellB.ripple = 0.8;
    cellC.ripple = 0.95;
    cellD.ripple = 0.95;
    this.lastT1Time = nowSec;
    return true;
  }

  // Point-in-polygon helper
  _pointInCell(cell, x, y) {
    const vs = cell.verts;
    let inside = false;
    for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
      const pi = this.verts[vs[i]];
      const pj = this.verts[vs[j]];
      const intersect =
        ((pi.y > y) !== (pj.y > y)) &&
        (x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y + 1e-6) + pi.x);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  // Distance from point to segment
  _distToSeg(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const len2 = abx * abx + aby * aby;
    if (len2 < 1e-4) return hypot(px - ax, py - ay);
    const t = clamp(((px - ax) * abx + (py - ay) * aby) / len2, 0, 1);
    return hypot(px - (ax + abx * t), py - (ay + aby * t));
  }

  // Tap inside the Giant Cathedral:
  //  - If near an interior soap wall -> POP that wall & MERGE the two chambers!
  //  - Else if inside a chamber -> burst that chamber open to air so neighbors bulge outward!
  handleTap(x, y) {
    if (this.phase !== 'active') return null;

    const edges = this.getEdges();
    let bestEdge = null;
    let bestDist = 34;

    for (const e of edges) {
      if (e.cellL < 0 || e.cellR < 0) continue; // Interior shared wall only
      const va = this.verts[e.vA];
      const vb = this.verts[e.vB];
      const d = this._distToSeg(x, y, va.x, va.y, vb.x, vb.y);
      if (d < bestDist) {
        bestDist = d;
        bestEdge = e;
      }
    }

    if (bestEdge) {
      const merged = this._mergeCellsAcrossEdge(bestEdge);
      if (merged) {
        const va = this.verts[bestEdge.vA];
        const vb = this.verts[bestEdge.vB];
        this.totalPopped++;
        return {
          type: 'wall-pop',
          x: (va.x + vb.x) * 0.5,
          y: (va.y + vb.y) * 0.5,
          size: hypot(vb.x - va.x, vb.y - va.y),
          remainingCells: this.cells.filter(c => c.alive).length
        };
      }
    }

    // Otherwise, pop the tapped chamber open to the bathroom air!
    for (const cell of this.cells) {
      if (!cell.alive || cell.verts.length < 3) continue;
      if (this._pointInCell(cell, x, y)) {
        cell.alive = false;
        this.totalPopped++;
        // Trigger ripple on remaining cells
        for (const other of this.cells) {
          if (other.alive) other.ripple = Math.max(other.ripple, 0.7);
        }
        const c = polygonCentroid(cell.verts.map(id => this.verts[id]));
        return {
          type: 'chamber-pop',
          x: c.x,
          y: c.y,
          size: Math.sqrt(cell.area),
          remainingCells: this.cells.filter(c => c.alive).length
        };
      }
    }

    return null;
  }

  _mergeCellsAcrossEdge(edge) {
    const cellA = this.cells[edge.cellL]; // has u -> v
    const cellB = this.cells[edge.cellR]; // has v -> u
    if (!cellA || !cellB || !cellA.alive || !cellB.alive) return false;

    const u = edge.vA;
    const v = edge.vB;
    const a = cellA.verts;
    const b = cellB.verts;

    // Collect all shared contiguous vertices? For simple 2-cell merge along single edge (u->v in A, v->u in B):
    const ia = a.indexOf(u);
    const ib = b.indexOf(v);
    if (ia === -1 || ib === -1) return false;
    if (a[(ia + 1) % a.length] !== v || b[(ib + 1) % b.length] !== u) return false;

    // Build merged cycle: start at v in A, walk A around to u, then walk B from after u around to before v
    const merged = [];
    for (let k = 1; k < a.length; k++) {
      merged.push(a[(ia + k) % a.length]); // starts at v, ends at u? Wait: k=1 is v, k=a.length-1 is prev(u), k=a.length is u
    }
    merged.push(u);
    for (let k = 2; k < b.length; k++) {
      const vid = b[(ib + k) % b.length]; // ib+1 is u, ib+2 is next after u, ..., ib+b.length-1 is prev(v)
      if (vid !== merged[0] && vid !== merged[merged.length - 1]) {
        merged.push(vid);
      }
    }

    // Deduplicate any accidental back-and-forth spikes (p, q, p)
    let cleaned = merged.slice();
    let changed = true;
    while (changed && cleaned.length >= 3) {
      changed = false;
      for (let i = 0; i < cleaned.length; i++) {
        const prev = cleaned[(i - 1 + cleaned.length) % cleaned.length];
        const curr = cleaned[i];
        const next = cleaned[(i + 1) % cleaned.length];
        if (curr === next) {
          cleaned.splice(i, 1);
          changed = true;
          break;
        }
        if (prev === next) {
          cleaned.splice(i, 1);
          changed = true;
          break;
        }
      }
    }

    if (cleaned.length < 3) return false;

    cellA.verts = cleaned;
    cellA.targetArea = cellA.targetArea + cellB.targetArea;
    cellA.ripple = 1.0;
    cellB.alive = false;

    // Ripple neighbors
    for (const c of this.cells) {
      if (c.alive) c.ripple = Math.max(c.ripple, 0.45);
    }
    return true;
  }
}

// =========================================================================
// MAIN BATHROOM PHYSICS WORLD
// =========================================================================

class BathWorld {
  constructor(audio) {
    this.audio = audio;
    this.width = 1194;
    this.height = 834;
    this.time = 0;
    this.elapsedSinceStart = 0;

    // Bathroom layout coordinates (computed in resize)
    this.railY = 92;
    this.tubRimY = 672;
    this.waterY = 702;
    this.faucet = { x: 118, y: 545, spoutX: 162, spoutY: 576, openAmount: 0.25, pulse: 0 };
    this.soapBar = { x: 166, y: 652, rx: 46, ry: 22, wobble: 0 };
    this.duck = { x: 960, y: 696, vx: 0, tilt: 0, vt: 0, bobPhase: 0, squish: 0 };

    // Big 60-second transformation state (causal tub foam buildup -> Giant Soap Cathedral)
    this.foamCharge = 0; // 0..1; triggers Giant Cathedral at 1.0!
    this.cathedral = new FoamCathedral();
    this.cathedralCount = 0;
    this.faucetGush = 0; // surges when cathedral rises

    // Movable pastel bath rings
    this.rings = [];
    this.nextRingId = 1;

    // Active minimal-surface structures between rings (when cathedral is not active)
    this.catenoids = []; // { idA, idB, profile, pinchState, pinchProgress, shimmerPhase }
    this.steinerClusters = []; // 3-ring or 4-ring minimal networks
    this.pairingCache = new Map(); // clusterKey -> { pairingIdx, s1, s2 }

    // Floating soap bubbles & exact Plateau Double-Bubbles
    this.bubbles = [];
    this.doubleBubbles = [];

    // Particles (water drips, sparkles, pop droplets, steam wisps, finger breeze)
    this.drips = [];
    this.droplets = [];
    this.steam = [];
    this.waterWaves = [];
    this.dripTimer = 0;
    this.breeze = { x: 0, y: 0, vx: 0, vy: 0, active: false };

    this._initSteam();
  }

  _initSteam() {
    this.steam = [];
    for (let i = 0; i < 16; i++) {
      this.steam.push({
        x: Math.random(),
        y: Math.random(),
        r: 45 + Math.random() * 85,
        speed: 0.012 + Math.random() * 0.016,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.06 + Math.random() * 0.07
      });
    }
  }

  resize(w, h) {
    const prevW = this.width || w;
    const prevH = this.height || h;
    this.width = w;
    this.height = h;

    this.railY = clamp(h * 0.105, 68, 108);
    this.tubRimY = h * 0.805;
    this.waterY = h * 0.835;

    this.faucet.x = clamp(w * 0.085, 68, 130);
    this.faucet.y = this.tubRimY - clamp(h * 0.145, 95, 135);
    this.faucet.spoutX = this.faucet.x + clamp(w * 0.052, 46, 68);
    this.faucet.spoutY = this.faucet.y + 30;

    this.soapBar.x = this.faucet.spoutX + 4;
    this.soapBar.y = this.tubRimY - 12;
    this.soapBar.rx = clamp(w * 0.038, 34, 48);
    this.soapBar.ry = this.soapBar.rx * 0.48;

    this.duck.x = clamp(this.duck.x * (w / prevW), w * 0.55, w * 0.89);
    this.duck.y = this.waterY - 6;

    const ringR = clamp(Math.min(w, h) * 0.068, 42, 58);

    if (this.rings.length === 0) {
      this._createInitialRings(ringR);
    } else {
      for (const r of this.rings) {
        r.x = clamp((r.x / prevW) * w, ringR + 24, w - ringR - 24);
        r.y = clamp((r.y / prevH) * h, this.railY + ringR + 12, this.tubRimY - 10);
        r.r = ringR;
      }
    }

    if (this.cathedral.phase === 'active') {
      this.cathedral.bounds = this.getCathedralBounds();
    }
  }

  getCathedralBounds() {
    return {
      left: clamp(this.width * 0.045, 24, 62),
      right: this.width - clamp(this.width * 0.045, 24, 62),
      top: this.railY + 8,
      bottom: this.tubRimY - 8
    };
  }

  _createInitialRings(ringR) {
    const cx = this.width * 0.52;
    const cy = (this.railY + this.tubRimY) * 0.48;
    const spread = Math.max(ringR * 2.15, 118);

    // 3 rings in an open equilateral triangle (instant crystal-clear 120-deg Y-junction!)
    // + 4th ring waiting nearby on the right to drag in for 4-ring T1 flips or 2-ring catenoids!
    const configs = [
      { x: cx - spread * 0.96, y: cy - spread * 0.56, color: '#ff7b9c', hi: '#ffc6d5', shade: '#d44c72' }, // Coral Pink
      { x: cx + spread * 0.68, y: cy - spread * 0.62, color: '#ffd14d', hi: '#fff1b8', shade: '#d49a1a' }, // Sunny Lemon
      { x: cx - spread * 0.14, y: cy + spread * 0.88, color: '#56d6c0', hi: '#c7f8ee', shade: '#289e8c' }, // Mint Aqua
      { x: cx + spread * 2.15, y: cy + spread * 0.25, color: '#7ea6ff', hi: '#d1e1ff', shade: '#486fd4' }  // Periwinkle Blue
    ];

    this.rings = configs.map((c, idx) => ({
      id: idx + 1,
      x: c.x,
      y: c.y,
      vx: 0,
      vy: 0,
      r: ringR,
      color: c.color,
      hi: c.hi,
      shade: c.shade,
      soapy: 1.0,
      filmWobble: 0.25,
      wobbleVel: 0,
      dragging: false,
      pointerId: null,
      dragOffsetX: 0,
      dragOffsetY: 0,
      floatPhase: idx * 1.7 + 0.4,
      tiltAngle: 0,
      tiltAmount: 0,
      inWater: false
    }));
  }

  resetAll() {
    this.foamCharge = 0;
    this.elapsedSinceStart = 0;
    this.faucetGush = 0;
    this.cathedral.reset();
    this.catenoids = [];
    this.steinerClusters = [];
    this.pairingCache.clear();
    this.bubbles = [];
    this.doubleBubbles = [];
    this.droplets = [];
    this.rings = [];
    const ringR = clamp(Math.min(this.width, this.height) * 0.068, 42, 58);
    this._createInitialRings(ringR);
    // Spawn a few cheerful starter bubbles
    for (let i = 0; i < 4; i++) {
      this.spawnBubble(
        this.width * (0.28 + Math.random() * 0.52),
        this.tubRimY - 30 - Math.random() * 140,
        18 + Math.random() * 16
      );
    }
    this.audio.playSplash(0.5);
  }

  spawnBubble(x, y, r, vx = 0, vy = -24) {
    if (this.bubbles.length + this.doubleBubbles.length * 2 > 34) {
      this.bubbles.shift();
    }
    this.bubbles.push({
      x,
      y,
      vx: vx + (Math.random() - 0.5) * 14,
      vy: vy - Math.random() * 14,
      r,
      wobble: 0.26,
      wobblePhase: Math.random() * Math.PI * 2,
      hueSeed: Math.random() * Math.PI * 2,
      age: 0,
      swayPhase: Math.random() * Math.PI * 2
    });
  }

  spawnDroplets(x, y, count = 10, hueBase = 195) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 65 + Math.random() * 150;
      this.droplets.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        r: 2.2 + Math.random() * 3.5,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.75,
        hue: (hueBase + Math.random() * 120) % 360
      });
    }
  }

  addFoamCharge(amount) {
    if (this.cathedral.phase !== 'idle') return;
    this.foamCharge = clamp(this.foamCharge + amount, 0, 1);
    if (this.foamCharge >= 1) {
      this.triggerGiantCathedral();
    }
  }

  triggerGiantCathedral() {
    if (this.cathedral.phase !== 'idle') return;
    this.foamCharge = 1;
    this.faucetGush = 1.0;
    this.cathedralCount++;
    // Build cellular minimal-surface cathedral spanning the whole bathroom
    this.cathedral.build(this.getCathedralBounds(), this.rings);
    this.cathedral.phase = 'rising';
    this.cathedral.riseProgress = 0;
    this.catenoids = [];
    this.steinerClusters = [];
    this.audio.playCathedralRise();

    // Release a celebratory wave of bubbles from the surging tub
    for (let i = 0; i < 8; i++) {
      this.spawnBubble(
        this.width * (0.14 + Math.random() * 0.72),
        this.tubRimY - 12 - Math.random() * 40,
        16 + Math.random() * 18,
        (Math.random() - 0.5) * 30,
        -45 - Math.random() * 35
      );
    }
  }

  // Main simulation update
  update(dt) {
    dt = Math.min(dt, 0.04);
    this.time += dt;
    this.elapsedSinceStart += dt;

    // 1. Dripping chrome faucet onto the pink soap bar (causal buildup + guaranteed <=40s auto-trigger!)
    if (this.cathedral.phase === 'idle') {
      // Passive drip fills foamCharge in ~36 seconds even with zero player input!
      this.addFoamCharge(dt / 36);
    }
    this.faucet.openAmount = this.cathedral.phase === 'rising'
      ? 1.0
      : 0.25 + this.foamCharge * 0.65;
    if (this.faucet.pulse > 0) this.faucet.pulse = Math.max(0, this.faucet.pulse - dt * 2.5);
    if (this.faucetGush > 0) this.faucetGush = Math.max(0, this.faucetGush - dt * 0.35);
    if (this.soapBar.wobble > 0) this.soapBar.wobble = Math.max(0, this.soapBar.wobble - dt * 3.0);

    // Spawn water drips from faucet onto soap bar
    const dripInterval = this.faucetGush > 0.1
      ? 0.05
      : clamp(0.68 - this.foamCharge * 0.46, 0.16, 0.68);
    this.dripTimer += dt;
    if (this.dripTimer >= dripInterval) {
      this.dripTimer = 0;
      this.drips.push({
        x: this.faucet.spoutX + (Math.random() - 0.5) * 4,
        y: this.faucet.spoutY + 6,
        vx: (Math.random() - 0.5) * 8,
        vy: 55 + this.foamCharge * 75,
        r: 3.5 + this.foamCharge * 2.2,
        hitSoap: false
      });
    }

    // Update water drips
    for (let i = this.drips.length - 1; i >= 0; i--) {
      const d = this.drips[i];
      d.vy += 460 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;

      if (!d.hitSoap && d.y >= this.soapBar.y - this.soapBar.ry * 0.65 && Math.abs(d.x - this.soapBar.x) < this.soapBar.rx) {
        d.hitSoap = true;
        d.vy = -45 - Math.random() * 35;
        d.vx = (Math.random() < 0.5 ? -1 : 1) * (35 + Math.random() * 55);
        this.soapBar.wobble = Math.min(1, this.soapBar.wobble + 0.35);
        if (Math.random() < 0.45) this.audio.playDrip(0.045);
        if (Math.random() < 0.28 + this.foamCharge * 0.3) {
          this.spawnBubble(
            this.soapBar.x + (Math.random() - 0.5) * 40,
            this.soapBar.y - 20,
            11 + Math.random() * 14,
            18 + Math.random() * 25,
            -35 - Math.random() * 25
          );
        }
      } else if (d.y >= this.waterY) {
        this.waterWaves.push({ x: d.x, r: 4, maxR: 55, alpha: 0.5 });
        this.drips.splice(i, 1);
      }
    }

    // 2. Update rubber duck bobbing on bathwater
    this.duck.bobPhase += dt * 2.4;
    this.duck.x += this.duck.vx * dt;
    this.duck.vx *= Math.pow(0.25, dt);
    const minDuckX = this.width * 0.34;
    const maxDuckX = this.width * 0.90;
    if (this.duck.x < minDuckX) { this.duck.x = minDuckX; this.duck.vx = Math.abs(this.duck.vx) * 0.6; }
    if (this.duck.x > maxDuckX) { this.duck.x = maxDuckX; this.duck.vx = -Math.abs(this.duck.vx) * 0.6; }
    const targetTilt = Math.sin(this.duck.bobPhase * 0.85) * 0.08 + this.duck.vx * 0.002;
    this.duck.vt += (targetTilt - this.duck.tilt) * 28 * dt;
    this.duck.vt *= Math.pow(0.06, dt);
    this.duck.tilt += this.duck.vt * dt;
    if (this.duck.squish > 0) this.duck.squish = Math.max(0, this.duck.squish - dt * 4.5);

    // 3. Update movable bath rings
    this._updateRings(dt);

    // 4. Either run Giant Soap Cathedral OR normal Catenoid + 120-deg Steiner minimal surfaces!
    if (this.cathedral.phase !== 'idle') {
      const res = this.cathedral.step(dt, this.rings, this.time, (fx, fy) => {
        this.audio.playFuse(1.18);
        this.spawnDroplets(fx, fy, 8, 290);
      });
      if (res === 'locked') {
        this.audio.playCathedralLock();
      }
      this.audio.updateStretch(0, false);
    } else {
      this._updateMinimalNetworks(dt);
    }

    // 5. Update floating bubbles & Plateau Double-Bubble fusion!
    this._updateBubbles(dt);

    // 6. Update droplets, steam, and water ripples
    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const p = this.droplets[i];
      p.vy += 320 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.droplets.splice(i, 1);
    }

    for (let i = this.waterWaves.length - 1; i >= 0; i--) {
      const wv = this.waterWaves[i];
      wv.r += 75 * dt;
      wv.alpha -= dt * 0.65;
      if (wv.alpha <= 0) this.waterWaves.splice(i, 1);
    }

    for (const s of this.steam) {
      s.y -= s.speed * dt;
      if (s.y < -0.15) {
        s.y = 1.05;
        s.x = Math.random();
      }
    }

    this.breeze.vx *= Math.pow(0.04, dt);
    this.breeze.vy *= Math.pow(0.04, dt);
  }

  _updateRings(dt) {
    const padX = 52;
    const minY = this.railY + 42;
    const maxY = this.waterY + 14;

    for (const r of this.rings) {
      // Elastic film wobble harmonic decay
      r.wobbleVel += -r.filmWobble * 120 * dt;
      r.wobbleVel *= Math.pow(0.03, dt);
      r.filmWobble += r.wobbleVel * dt;

      // Gentle steam recoating so rings always stay joyfully soapy
      if (r.soapy < 1) {
        r.soapy = Math.min(1, r.soapy + dt * 0.14);
      }

      if (!r.dragging) {
        // Gentle buoyant hover in warm humid air
        r.floatPhase += dt * 1.15;
        r.vx *= Math.pow(0.08, dt);
        r.vy *= Math.pow(0.08, dt);
        r.x += (r.vx + Math.cos(r.floatPhase * 0.7) * 4.5) * dt;
        r.y += (r.vy + Math.sin(r.floatPhase) * 5.0) * dt;

        // Soft buoyancy pushing back up if left submerged in tub
        if (r.y > this.tubRimY - r.r * 0.35) {
          r.vy -= (r.y - (this.tubRimY - r.r * 0.35)) * 6 * dt;
        }
      }

      // Keep inside bathroom walls
      r.x = clamp(r.x, padX, this.width - padX);
      r.y = clamp(r.y, minY, maxY);

      // Dip into soapy bathwater -> splash & recoat with thick soap film!
      const nowInWater = r.y + r.r * 0.75 > this.tubRimY + 6;
      if (nowInWater && !r.inWater) {
        r.soapy = 1.0;
        r.filmWobble = 0.55;
        this.audio.playSplash(0.65);
        this.waterWaves.push({ x: r.x, r: 10, maxR: 110, alpha: 0.75 });
        this.spawnDroplets(r.x, this.tubRimY, 9, 190);
        this.addFoamCharge(0.11);
        for (let k = 0; k < 2; k++) {
          this.spawnBubble(r.x + (Math.random() - 0.5) * 45, this.tubRimY - 15, 14 + Math.random() * 14);
        }
      }
      r.inWater = nowInWater;

      // Soft repulsion only so two rings don't completely sit on the exact same pixel
      for (const o of this.rings) {
        if (o.id <= r.id) continue;
        const dx = o.x - r.x;
        const dy = o.y - r.y;
        const d = hypot(dx, dy);
        const minD = r.r * 1.28;
        if (d < minD && d > 0.01) {
          const push = (minD - d) * 0.25;
          const nx = dx / d;
          const ny = dy / d;
          if (!r.dragging) { r.x -= nx * push; r.y -= ny * push; }
          if (!o.dragging) { o.x += nx * push; o.y += ny * push; }
          // Touching transfers soap!
          if (r.soapy > 0.7 || o.soapy > 0.7) {
            r.soapy = Math.max(r.soapy, 0.95);
            o.soapy = Math.max(o.soapy, 0.95);
          }
        }
      }

      // Decay 3D perspective tilt smoothly toward neutral
      r.tiltAmount *= Math.pow(0.05, dt);
    }
  }

  _updateMinimalNetworks(dt) {
    const ringR = this.rings[0] ? this.rings[0].r : 52;
    const connectDist = ringR * 4.35; // generous tactile reach on iPad Pro
    const breakDist = ringR * 5.05;

    // Track previously connected pairs for hysteresis & pinching animations
    const prevCatenoidMap = new Map();
    for (const c of this.catenoids) {
      const key = `${Math.min(c.idA, c.idB)}:${Math.max(c.idA, c.idB)}`;
      prevCatenoidMap.set(key, c);
    }

    // Build adjacency among soapy rings
    const adj = new Map();
    for (const r of this.rings) adj.set(r.id, []);

    const activePairKeys = new Set();
    for (let i = 0; i < this.rings.length; i++) {
      for (let j = i + 1; j < this.rings.length; j++) {
        const a = this.rings[i];
        const b = this.rings[j];
        if (a.soapy < 0.5 || b.soapy < 0.5) continue;
        const d = hypot(b.x - a.x, b.y - a.y);
        const key = `${a.id}:${b.id}`;
        const existed = prevCatenoidMap.has(key) || this._wasInSameCluster(a.id, b.id);
        const thresh = existed ? breakDist : connectDist;
        if (d < thresh) {
          adj.get(a.id).push(b.id);
          adj.get(b.id).push(a.id);
          activePairKeys.add(key);
        }
      }
    }

    // Find connected components
    const visited = new Set();
    const newCatenoids = [];
    const newClusters = [];
    let maxTension = 0;
    let anyStretching = false;

    for (const r of this.rings) {
      if (visited.has(r.id)) continue;
      const comp = [];
      const queue = [r.id];
      visited.add(r.id);
      while (queue.length) {
        const cur = queue.shift();
        comp.push(cur);
        for (const nxt of adj.get(cur)) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            queue.push(nxt);
          }
        }
      }

      if (comp.length === 2) {
        const rA = this.rings.find(x => x.id === comp[0]);
        const rB = this.rings.find(x => x.id === comp[1]);
        const key = `${Math.min(rA.id, rB.id)}:${Math.max(rA.id, rB.id)}`;
        const prev = prevCatenoidMap.get(key);
        const d = hypot(rB.x - rA.x, rB.y - rA.y);
        const prof = computeCatenoidProfile(d, rA.r, 0.36);

        if (!prev) {
          this.audio.playFuse(0.95);
          rA.filmWobble = 0.35;
          rB.filmWobble = 0.35;
        }

        // Aim both rings subtly toward each other in 3D perspective (surface tension torque!)
        const ang = Math.atan2(rB.y - rA.y, rB.x - rA.x);
        rA.tiltAngle = ang;
        rA.tiltAmount = Math.min(0.42, 0.16 + prof.tension * 0.25);
        rB.tiltAngle = ang + Math.PI;
        rB.tiltAmount = rA.tiltAmount;

        // Gentle surface-tension pull between un-dragged rings
        const pull = 32 * (0.4 + prof.tension * 0.6);
        const nx = (rB.x - rA.x) / Math.max(1, d);
        const ny = (rB.y - rA.y) / Math.max(1, d);
        if (!rA.dragging && d > rA.r * 1.7) { rA.vx += nx * pull * dt; rA.vy += ny * pull * dt; }
        if (!rB.dragging && d > rB.r * 1.7) { rB.vx -= nx * pull * dt; rB.vy -= ny * pull * dt; }

        if (rA.dragging || rB.dragging) {
          anyStretching = true;
          maxTension = Math.max(maxTension, prof.tension);
          this.addFoamCharge(dt * 0.025);
        }

        const cat = {
          idA: rA.id,
          idB: rB.id,
          profile: prof,
          pinching: prev ? prev.pinching : false,
          pinchProgress: prev ? prev.pinchProgress : 0,
          shimmerPhase: (prev ? prev.shimmerPhase : Math.random() * 6) + dt * (1.2 + prof.tension * 2.2)
        };

        // Check Goldschmidt critical catenoid limit -> dynamic pinch-off!
        if (!prof.stable && !cat.pinching) {
          cat.pinching = true;
          cat.pinchProgress = 0.01;
        }

        if (cat.pinching) {
          cat.pinchProgress += dt / 0.19;
          if (cat.pinchProgress >= 1) {
            // SNAP! Catenoid collapses into two flat disks + buds a round minimal-area soap bubble!
            const mx = (rA.x + rB.x) * 0.5;
            const my = (rA.y + rB.y) * 0.5;
            this.spawnBubble(mx, my, rA.r * 0.48, (Math.random() - 0.5) * 18, -32);
            this.spawnDroplets(mx, my, 12, 200);
            rA.filmWobble = 0.72;
            rB.filmWobble = 0.72;
            this.audio.playPinchOff();
            this.addFoamCharge(0.11);
            // Temporarily separate slightly if barely over threshold so it doesn't instantly re-glue
            if (!rA.dragging) { rA.vx -= nx * 45; rA.vy -= ny * 45; }
            if (!rB.dragging) { rB.vx += nx * 45; rB.vy += ny * 45; }
            continue;
          }
        }
        newCatenoids.push(cat);
      } else if (comp.length === 3) {
        const rs = comp.map(id => this.rings.find(x => x.id === id));
        const fermat = computeFermatPoint(rs[0], rs[1], rs[2]);
        const cKey = comp.slice().sort().join('-');
        const prev = this.pairingCache.get(cKey);
        if (!prev) {
          this.audio.playFuse(1.12);
          this.addFoamCharge(0.07);
        }

        // Smooth junction glide
        const sx = prev ? prev.s1.x + (fermat.x - prev.s1.x) * Math.min(1, dt * 18) : fermat.x;
        const sy = prev ? prev.s1.y + (fermat.y - prev.s1.y) * Math.min(1, dt * 18) : fermat.y;
        this.pairingCache.set(cKey, { s1: { x: sx, y: sy }, pairingIdx: 0 });

        let anyDrag = false;
        for (const ring of rs) {
          if (ring.dragging) anyDrag = true;
          const ang = Math.atan2(sy - ring.y, sx - ring.x);
          ring.tiltAngle = ang;
          ring.tiltAmount = 0.22;
        }
        if (anyDrag) {
          anyStretching = true;
          maxTension = Math.max(maxTension, 0.52);
          this.addFoamCharge(dt * 0.028);
        }

        const segments = [];
        if (fermat.collapsedTo >= 0) {
          const hub = rs[fermat.collapsedTo];
          for (let k = 0; k < 3; k++) {
            if (k !== fermat.collapsedTo) {
              segments.push({ ax: hub.x, ay: hub.y, bx: rs[k].x, by: rs[k].y, fromRing: hub.id, toRing: rs[k].id });
            }
          }
        } else {
          for (const ring of rs) {
            segments.push({ ax: sx, ay: sy, bx: ring.x, by: ring.y, fromRing: -1, toRing: ring.id });
          }
        }

        newClusters.push({
          type: 3,
          ringIds: comp,
          junctions: fermat.collapsedTo >= 0 ? [] : [{ x: sx, y: sy }],
          segments
        });
      } else if (comp.length >= 4) {
        const rs = comp.slice(0, 4).map(id => this.rings.find(x => x.id === id));
        const cKey = comp.slice(0, 4).sort().join('-');
        const prev = this.pairingCache.get(cKey);

        const pairings = [
          [0, 1, 2, 3],
          [0, 2, 1, 3],
          [0, 3, 1, 2]
        ];

        let activeIdx = prev ? prev.pairingIdx : 0;
        let sol = solveSteiner4Pairing(
          rs[pairings[activeIdx][0]],
          rs[pairings[activeIdx][1]],
          rs[pairings[activeIdx][2]],
          rs[pairings[activeIdx][3]],
          prev ? prev.s1 : null,
          prev ? prev.s2 : null
        );

        // Check T1 flip whenever bridge shrinks or on first creation!
        if (!prev || sol.bridgeLen < 20) {
          let bestIdx = activeIdx;
          let bestSol = sol;
          for (let p = 0; p < 3; p++) {
            if (p === activeIdx && prev) continue;
            const cand = solveSteiner4Pairing(
              rs[pairings[p][0]],
              rs[pairings[p][1]],
              rs[pairings[p][2]],
              rs[pairings[p][3]]
            );
            if (cand.totalLen < bestSol.totalLen - 2.5) {
              bestIdx = p;
              bestSol = cand;
            }
          }
          if (bestIdx !== activeIdx) {
            activeIdx = bestIdx;
            sol = bestSol;
            if (prev) {
              // T1 Topological Flip happened!
              this.audio.playFuse(1.26);
              this.spawnDroplets((sol.s1.x + sol.s2.x) * 0.5, (sol.s1.y + sol.s2.y) * 0.5, 10, 280);
              this.addFoamCharge(0.09);
            }
          }
        }

        const s1x = prev ? prev.s1.x + (sol.s1.x - prev.s1.x) * Math.min(1, dt * 16) : sol.s1.x;
        const s1y = prev ? prev.s1.y + (sol.s1.y - prev.s1.y) * Math.min(1, dt * 16) : sol.s1.y;
        const s2x = prev ? prev.s2.x + (sol.s2.x - prev.s2.x) * Math.min(1, dt * 16) : sol.s2.x;
        const s2y = prev ? prev.s2.y + (sol.s2.y - prev.s2.y) * Math.min(1, dt * 16) : sol.s2.y;

        this.pairingCache.set(cKey, {
          pairingIdx: activeIdx,
          s1: { x: s1x, y: s1y },
          s2: { x: s2x, y: s2y }
        });

        const pair = pairings[activeIdx];
        const segments = [
          { ax: s1x, ay: s1y, bx: rs[pair[0]].x, by: rs[pair[0]].y, fromRing: -1, toRing: rs[pair[0]].id },
          { ax: s1x, ay: s1y, bx: rs[pair[1]].x, by: rs[pair[1]].y, fromRing: -1, toRing: rs[pair[1]].id },
          { ax: s2x, ay: s2y, bx: rs[pair[2]].x, by: rs[pair[2]].y, fromRing: -1, toRing: rs[pair[2]].id },
          { ax: s2x, ay: s2y, bx: rs[pair[3]].x, by: rs[pair[3]].y, fromRing: -1, toRing: rs[pair[3]].id },
          { ax: s1x, ay: s1y, bx: s2x, by: s2y, fromRing: -1, toRing: -1, isBridge: true }
        ];

        for (const ring of rs) {
          if (ring.dragging) {
            anyStretching = true;
            maxTension = Math.max(maxTension, 0.62);
            this.addFoamCharge(dt * 0.03);
          }
        }

        newClusters.push({
          type: 4,
          ringIds: comp,
          junctions: [{ x: s1x, y: s1y }, { x: s2x, y: s2y }],
          segments
        });
      }
    }

    // Keep still-pinching catenoids alive until they finish snapping
    for (const prev of this.catenoids) {
      if (prev.pinching) {
        const key = `${Math.min(prev.idA, prev.idB)}:${Math.max(prev.idA, prev.idB)}`;
        const already = newCatenoids.some(c => `${Math.min(c.idA, c.idB)}:${Math.max(c.idA, c.idB)}` === key);
        if (!already) {
          prev.pinchProgress += dt / 0.16;
          if (prev.pinchProgress >= 1) {
            const rA = this.rings.find(x => x.id === prev.idA);
            const rB = this.rings.find(x => x.id === prev.idB);
            if (rA && rB) {
              const mx = (rA.x + rB.x) * 0.5;
              const my = (rA.y + rB.y) * 0.5;
              this.spawnBubble(mx, my, rA.r * 0.46, 0, -34);
              this.spawnDroplets(mx, my, 12, 200);
              rA.filmWobble = 0.7;
              rB.filmWobble = 0.7;
              this.audio.playPinchOff();
              this.addFoamCharge(0.11);
            }
          } else {
            newCatenoids.push(prev);
          }
        }
      }
    }

    this.catenoids = newCatenoids;
    this.steinerClusters = newClusters;
    this.audio.updateStretch(maxTension, anyStretching);
  }

  _wasInSameCluster(idA, idB) {
    for (const cl of this.steinerClusters) {
      if (cl.ringIds.includes(idA) && cl.ringIds.includes(idB)) return true;
    }
    return false;
  }

  _updateBubbles(dt) {
    // Update single bubbles
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      b.age += dt;
      b.swayPhase += dt * 1.9;
      b.wobblePhase += dt * 14;
      b.wobble *= Math.pow(0.06, dt);

      // Gentle upward buoyancy + finger breeze
      b.vy += (-16 - b.vy) * 1.2 * dt;
      b.vx += (Math.sin(b.swayPhase) * 16 - b.vx) * 1.5 * dt;

      if (this.breeze.active) {
        const d = hypot(b.x - this.breeze.x, b.y - this.breeze.y);
        if (d < 160) {
          const f = (1 - d / 160) * 1.8;
          b.vx += this.breeze.vx * f * dt;
          b.vy += this.breeze.vy * f * dt;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.x < b.r + 12) { b.x = b.r + 12; b.vx = Math.abs(b.vx) * 0.6; }
      if (b.x > this.width - b.r - 12) { b.x = this.width - b.r - 12; b.vx = -Math.abs(b.vx) * 0.6; }

      // Gently pop if drifting above ceiling
      if (b.y < -b.r * 2 || b.age > 24) {
        this.bubbles.splice(i, 1);
      }
    }

    // Fuse touching single bubbles into EXACT Plateau Double-Bubbles (120-deg junctions + Laplace curved septum!)
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      for (let j = i - 1; j >= 0; j--) {
        const a = this.bubbles[i];
        const b = this.bubbles[j];
        if (!a || !b) continue;
        if (a.age < 0.25 || b.age < 0.25) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = hypot(dx, dy);
        if (d < (a.r + b.r) * 0.94 && this.doubleBubbles.length < 7) {
          // Exact Plateau equilibrium distance: d_eq = sqrt(r1^2 + r2^2 - r1*r2)
          const r1 = a.r;
          const r2 = b.r;
          const dEq = Math.sqrt(r1 * r1 + r2 * r2 - r1 * r2);
          const ang = Math.atan2(dy, dx);
          const w1 = r1 * r1;
          const w2 = r2 * r2;
          const cx = (a.x * w1 + b.x * w2) / (w1 + w2);
          const cy = (a.y * w1 + b.y * w2) / (w1 + w2);

          this.doubleBubbles.push({
            cx,
            cy,
            vx: (a.vx + b.vx) * 0.5,
            vy: (a.vy + b.vy) * 0.5,
            r1,
            r2,
            dEq,
            angle: ang,
            angVel: (Math.random() - 0.5) * 0.45,
            wobble: 0.35,
            hueSeed: (a.hueSeed + b.hueSeed) * 0.5,
            age: 0,
            swayPhase: Math.random() * Math.PI * 2
          });

          this.bubbles.splice(i, 1);
          this.bubbles.splice(j, 1);
          this.audio.playFuse(1.3);
          break;
        }
      }
    }

    // Update Plateau Double-Bubbles
    for (let i = this.doubleBubbles.length - 1; i >= 0; i--) {
      const db = this.doubleBubbles[i];
      db.age += dt;
      db.swayPhase += dt * 1.4;
      db.wobble *= Math.pow(0.08, dt);
      db.angle += db.angVel * dt;
      db.angVel *= Math.pow(0.4, dt);
      db.vy += (-13 - db.vy) * 1.1 * dt;
      db.vx += (Math.sin(db.swayPhase) * 12 - db.vx) * 1.2 * dt;

      if (this.breeze.active) {
        const d = hypot(db.cx - this.breeze.x, db.cy - this.breeze.y);
        if (d < 170) {
          const f = (1 - d / 170) * 1.5;
          db.vx += this.breeze.vx * f * dt;
          db.vy += this.breeze.vy * f * dt;
        }
      }

      db.cx += db.vx * dt;
      db.cy += db.vy * dt;

      const span = db.r1 + db.r2;
      if (db.cx < span) { db.cx = span; db.vx = Math.abs(db.vx) * 0.6; }
      if (db.cx > this.width - span) { db.cx = this.width - span; db.vx = -Math.abs(db.vx) * 0.6; }
      if (db.cy < -span * 2 || db.age > 26) {
        this.doubleBubbles.splice(i, 1);
      }
    }
  }

  // Exact centers of the two lobes of a Plateau Double-Bubble
  getDoubleBubbleLobes(db) {
    const half = db.dEq * 0.5;
    const ca = Math.cos(db.angle);
    const sa = Math.sin(db.angle);
    return {
      x1: db.cx - ca * half,
      y1: db.cy - sa * half,
      x2: db.cx + ca * half,
      y2: db.cy + sa * half
    };
  }

  // =========================================================================
  // INTERACTION HANDLERS (Tap & Multi-Touch Drag)
  // =========================================================================

  hitTestRing(x, y) {
    let best = null;
    let bestD = Infinity;
    for (const r of this.rings) {
      const d = hypot(x - r.x, y - r.y);
      if (d <= r.r * 1.38 && d < bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  handleTap(x, y) {
    // 1. Tap the rubber duck -> cute squeak & bob!
    if (hypot(x - this.duck.x, y - (this.duck.y - 16)) < 58) {
      this.duck.squish = 1.0;
      this.duck.vx = (x < this.duck.x ? 1 : -1) * 70;
      this.duck.vt = (Math.random() - 0.5) * 8;
      this.audio.playDuckSqueak();
      this.waterWaves.push({ x: this.duck.x, r: 10, maxR: 90, alpha: 0.7 });
      this.spawnBubble(this.duck.x, this.duck.y - 42, 16 + Math.random() * 12);
      this.addFoamCharge(0.06);
      return true;
    }

    // 2. Tap the chrome faucet or pink soap bar -> warm soapy splash & bubble burst!
    const hitFaucet = hypot(x - this.faucet.spoutX, y - this.faucet.spoutY) < 72;
    const hitSoap = hypot((x - this.soapBar.x) / 1.4, y - this.soapBar.y) < this.soapBar.rx * 1.25;
    if (hitFaucet || hitSoap) {
      this.faucet.pulse = 1.0;
      this.soapBar.wobble = 1.0;
      this.audio.playSplash(0.8);
      for (let i = 0; i < 4; i++) {
        this.spawnBubble(
          this.soapBar.x + (Math.random() - 0.25) * 90,
          this.soapBar.y - 26 - Math.random() * 35,
          14 + Math.random() * 18,
          38 + Math.random() * 75,
          -52 - Math.random() * 45
        );
      }
      this.spawnDroplets(this.soapBar.x, this.soapBar.y - 12, 12, 330);

      // If Giant Cathedral is already active and player taps faucet/soap, refresh a brand new Giant Cathedral!
      if (this.cathedral.phase === 'active') {
        this.cathedral.reset();
        this.foamCharge = 0.99;
        this.triggerGiantCathedral();
      } else {
        this.addFoamCharge(0.16);
      }
      return true;
    }

    // 3. Tap a Plateau Double-Bubble -> pop one lobe, surviving lobe snaps back to a sphere!
    for (let i = this.doubleBubbles.length - 1; i >= 0; i--) {
      const db = this.doubleBubbles[i];
      const { x1, y1, x2, y2 } = this.getDoubleBubbleLobes(db);
      const d1 = hypot(x - x1, y - y1);
      const d2 = hypot(x - x2, y - y2);
      if (d1 < db.r1 * 1.25 || d2 < db.r2 * 1.25) {
        const popFirst = d1 <= d2;
        const px = popFirst ? x1 : x2;
        const py = popFirst ? y1 : y2;
        const pr = popFirst ? db.r1 : db.r2;
        const sx = popFirst ? x2 : x1;
        const sy = popFirst ? y2 : y1;
        const sr = popFirst ? db.r2 : db.r1;

        this.audio.playPop(pr);
        this.spawnDroplets(px, py, 10, 195);
        // Surviving bubble snaps back into a perfect minimal-area sphere!
        this.spawnBubble(sx, sy, sr, db.vx + (sx - px) * 0.6, db.vy - 12);
        this.doubleBubbles.splice(i, 1);
        this.addFoamCharge(0.06);
        return true;
      }
    }

    // 4. Tap a single floating soap bubble -> POP!
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (hypot(x - b.x, y - b.y) < b.r * 1.45) {
        this.audio.playPop(b.r);
        this.spawnDroplets(b.x, b.y, 10, 210);
        this.bubbles.splice(i, 1);
        this.addFoamCharge(0.05);
        return true;
      }
    }

    // 5. If Giant Soap Cathedral is active -> pop tapped soap wall or chamber!
    if (this.cathedral.phase === 'active') {
      const res = this.cathedral.handleTap(x, y);
      if (res) {
        this.audio.playPop(res.size * 0.45);
        this.spawnDroplets(res.x, res.y, 14, 240);
        this.spawnBubble(res.x, res.y, 18 + Math.random() * 14);
        // If almost all chambers have been popped, gracefully clear back to open tiles so another surge can build!
        if (res.remainingCells <= 2) {
          this.cathedral.reset();
          this.foamCharge = 0.15;
          for (let k = 0; k < 6; k++) {
            this.spawnBubble(
              this.width * (0.18 + Math.random() * 0.64),
              this.height * (0.25 + Math.random() * 0.45),
              18 + Math.random() * 18
            );
          }
        }
        return true;
      }
    }

    // 6. Tap a catenoid bridge or Steiner film -> POP & snap!
    if (this.cathedral.phase === 'idle') {
      for (let i = this.catenoids.length - 1; i >= 0; i--) {
        const c = this.catenoids[i];
        const rA = this.rings.find(r => r.id === c.idA);
        const rB = this.rings.find(r => r.id === c.idB);
        if (!rA || !rB) continue;
        const d = this.cathedral._distToSeg(x, y, rA.x, rA.y, rB.x, rB.y);
        if (d < rA.r * 0.85) {
          const mx = (rA.x + rB.x) * 0.5;
          const my = (rA.y + rB.y) * 0.5;
          this.audio.playPop(rA.r);
          this.spawnDroplets(mx, my, 14, 185);
          rA.filmWobble = 0.8;
          rB.filmWobble = 0.8;
          // Nudge rings gently apart so pop visually clears the bridge!
          const dx = rB.x - rA.x, dy = rB.y - rA.y;
          const len = Math.max(1, hypot(dx, dy));
          rA.vx -= (dx / len) * 90; rA.vy -= (dy / len) * 90;
          rB.vx += (dx / len) * 90; rB.vy += (dy / len) * 90;
          this.catenoids.splice(i, 1);
          this.addFoamCharge(0.08);
          return true;
        }
      }
    }

    // 7. Tap the bathwater -> gentle splash & rising soap bubbles!
    if (y >= this.tubRimY - 12) {
      this.audio.playSplash(0.6);
      this.waterWaves.push({ x, r: 8, maxR: 120, alpha: 0.75 });
      this.spawnDroplets(x, this.waterY - 6, 8, 195);
      for (let k = 0; k < 2; k++) {
        this.spawnBubble(x + (Math.random() - 0.5) * 40, this.waterY - 20, 15 + Math.random() * 17);
      }
      this.addFoamCharge(0.07);
      return true;
    }

    // 8. Tap empty bathroom air -> gentle little soap bubble pops out from fingertip!
    this.spawnBubble(x, y, 16 + Math.random() * 14, (Math.random() - 0.5) * 20, -28);
    this.audio.playDrip(0.06);
    this.addFoamCharge(0.04);
    return true;
  }
}

window.BathWorld = BathWorld;
window.computeCatenoidProfile = computeCatenoidProfile;
