// Physically-inspired Bathroom & Thin-Film Interference Soap Renderer (HTML5 Canvas 2D)

function thinFilmRGB(phase) {
  // Physically-inspired Newton thin-film interference palette (cyan, rose, gold, violet, mint)
  const r = Math.round(168 + 84 * Math.sin(phase));
  const g = Math.round(176 + 76 * Math.sin(phase + 2.094));
  const b = Math.round(196 + 58 * Math.sin(phase + 4.188));
  return `${r},${g},${b}`;
}

function thinFilmRGBA(phase, a) {
  return `rgba(${thinFilmRGB(phase)},${a.toFixed(3)})`;
}

// Compute circular arc control point / midpoint offset for a chord (ax,ay)->(bx,by) with signed bulge curvature k
// Positive k bulges toward right-hand normal (ty, -tx) in canvas Y-down coords (outward from cellL)
function computeArcQuadControl(ax, ay, bx, by, bulgeFactor) {
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1e-3) return { cx: mx, cy: my };
  const nx = dy / len;
  const ny = -dx / len;
  // Quadratic Bezier control point offset = 2 * midpoint sagitta
  const sag = bulgeFactor * len * 0.42;
  return {
    cx: mx + nx * sag * 2,
    cy: my + ny * sag * 2
  };
}

class BathRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = 1;
    this.tileCache = null;
    this.cacheW = 0;
    this.cacheH = 0;
  }

  resize(w, h) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this._buildTileCache(w, h);
  }

  // Pre-render the warm sunlit tiled bathroom wall for crisp 60fps performance
  _buildTileCache(w, h) {
    const off = document.createElement('canvas');
    off.width = Math.round(w * this.dpr);
    off.height = Math.round(h * this.dpr);
    const ctx = off.getContext('2d');
    ctx.scale(this.dpr, this.dpr);

    // Warm sunlit bathroom wall gradient (soft morning sky-cream to warm porcelain)
    const wallGrad = ctx.createLinearGradient(0, 0, w * 0.9, h * 0.85);
    wallGrad.addColorStop(0, '#eef7fb');
    wallGrad.addColorStop(0.45, '#f6f9fb');
    wallGrad.addColorStop(1, '#e8f1f6');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    // Ceramic square wall tiles
    const tileSize = Math.max(54, Math.min(76, Math.round(Math.min(w, h) / 11.5)));
    const rows = Math.ceil(h / tileSize) + 1;
    const cols = Math.ceil(w / tileSize) + 1;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tileSize;
        const y = r * tileSize;
        // Subtle natural ceramic glaze tint variation
        const shade = ((r * 7 + c * 13) % 5 - 2) * 1.6;
        const isAccentRow = r === 2;
        if (isAccentRow) {
          ctx.fillStyle = `rgb(${216 + shade}, ${236 + shade}, ${245 + shade})`;
        } else {
          ctx.fillStyle = `rgb(${243 + shade}, ${248 + shade}, ${251 + shade})`;
        }
        ctx.fillRect(x + 1.5, y + 1.5, tileSize - 3, tileSize - 3);

        // Soft glossy ceramic bevel highlight on top-left of each tile
        ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.fillRect(x + 2, y + 2, tileSize - 4, 2.5);
        ctx.fillRect(x + 2, y + 2, 2.5, tileSize - 4);

        // Delicate bottom-right tile glaze shadow
        ctx.fillStyle = 'rgba(130, 165, 188, 0.14)';
        ctx.fillRect(x + 2, y + tileSize - 3.5, tileSize - 4, 2);
      }
    }

    // Subtle grout lines
    ctx.strokeStyle = 'rgba(164, 192, 209, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const x = c * tileSize;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let r = 0; r <= rows; r++) {
      const y = r * tileSize;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Warm sunlit bathroom window glow from top-right (diagonal light rays)
    const sunGrad = ctx.createRadialGradient(w * 0.88, h * 0.08, 10, w * 0.78, h * 0.22, w * 0.75);
    sunGrad.addColorStop(0, 'rgba(255, 252, 236, 0.62)');
    sunGrad.addColorStop(0.45, 'rgba(255, 249, 232, 0.18)');
    sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle soft window reflection panes on glossy tiles
    ctx.save();
    ctx.translate(w * 0.76, h * 0.17);
    ctx.rotate(-0.18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(-110, -45, 95, 78);
    ctx.fillRect(4, -45, 95, 78);
    ctx.fillRect(-110, 48, 95, 78);
    ctx.fillRect(4, 48, 95, 78);
    ctx.restore();

    this.tileCache = off;
    this.cacheW = w;
    this.cacheH = h;
  }

  render(world) {
    const ctx = this.ctx;
    const w = world.width;
    const h = world.height;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Cached sunlit ceramic tile bathroom wall
    if (this.tileCache) {
      ctx.drawImage(this.tileCache, 0, 0, w, h);
    }

    // 2. Soft drifting warm bathroom steam
    this._drawSteam(ctx, world);

    // 3. Subtle rainbow caustic glow on tiles when Giant Cathedral is active!
    if (world.cathedral.phase === 'active' || world.cathedral.phase === 'rising') {
      this._drawCathedralTileCaustics(ctx, world);
    }

    // 4. Chrome towel rail across the upper bathroom wall
    this._drawTowelRail(ctx, world);

    // 5. Chrome bath faucet, water stream/drips, and pink soap bar in porcelain dish
    this._drawFaucetAndSoap(ctx, world);

    // 6. Background layer of bathwater & soft back foam
    this._drawBathtubBack(ctx, world);

    // 7. MINIMAL SURFACES!
    if (world.cathedral.phase === 'active') {
      this._drawFoamCathedral(ctx, world);
    } else if (world.cathedral.phase === 'rising') {
      this._drawRisingGiantDome(ctx, world);
    } else {
      this._drawSteinerClusters(ctx, world);
      this._drawCatenoids(ctx, world);
    }

    // 8. Chunky glossy pastel bath rings (always clearly visible & grabbable!)
    this._drawBathRings(ctx, world);

    // 9. Floating soap bubbles & exact Plateau Double-Bubbles
    this._drawDoubleBubbles(ctx, world);
    this._drawSingleBubbles(ctx, world);

    // 10. Foreground bathtub porcelain rim, creamy foam crests & floating rubber duck!
    this._drawBathtubFront(ctx, world);
    this._drawRubberDuck(ctx, world);

    // 11. Sparkling soap pop droplets
    this._drawDroplets(ctx, world);

    ctx.restore();
  }

  _drawSteam(ctx, world) {
    const w = world.width;
    const h = world.height;
    for (const s of world.steam) {
      const sx = s.x * w + Math.sin(world.time * 0.4 + s.phase) * 26;
      const sy = s.y * h;
      const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, s.r);
      g.addColorStop(0, `rgba(255, 255, 255, ${s.alpha})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawCathedralTileCaustics(ctx, world) {
    const strength = world.cathedral.phase === 'rising'
      ? world.cathedral.riseProgress * 0.75
      : 1.0;
    const w = world.width;
    const h = world.height;
    const t = world.time;

    ctx.save();
    // Subtle luminous stained-glass atmospheric shift across the whole room!
    const g = ctx.createLinearGradient(0, world.railY, w, world.tubRimY);
    g.addColorStop(0, thinFilmRGBA(t * 0.45 + 0.2, 0.14 * strength));
    g.addColorStop(0.35, thinFilmRGBA(t * 0.45 + 2.3, 0.13 * strength));
    g.addColorStop(0.7, thinFilmRGBA(t * 0.45 + 4.4, 0.14 * strength));
    g.addColorStop(1, thinFilmRGBA(t * 0.45 + 6.1, 0.12 * strength));
    ctx.fillStyle = g;
    ctx.fillRect(0, world.railY, w, world.tubRimY - world.railY);
    ctx.restore();
  }

  _drawTowelRail(ctx, world) {
    const w = world.width;
    const y = world.railY;
    const margin = Math.max(24, w * 0.038);

    ctx.save();
    // Soft shadow on tiles beneath chrome bar
    ctx.fillStyle = 'rgba(72, 102, 124, 0.16)';
    ctx.beginPath();
    ctx.roundRect(margin, y + 5, w - margin * 2, 12, 6);
    ctx.fill();

    // Metallic chrome cylindrical bar
    const barGrad = ctx.createLinearGradient(0, y - 6, 0, y + 8);
    barGrad.addColorStop(0, '#c8d6e0');
    barGrad.addColorStop(0.28, '#ffffff');
    barGrad.addColorStop(0.55, '#a2b7c6');
    barGrad.addColorStop(0.82, '#e6eff5');
    barGrad.addColorStop(1, '#7a92a4');
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(margin, y - 6, w - margin * 2, 13, 6.5);
    ctx.fill();

    // Left & right chrome wall brackets
    for (const bx of [margin + 4, w - margin - 4]) {
      const bg = ctx.createRadialGradient(bx - 3, y - 3, 2, bx, y, 16);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.5, '#b8cad6');
      bg.addColorStop(1, '#6f8798');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(bx, y + 0.5, 13.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawFaucetAndSoap(ctx, world) {
    const f = world.faucet;
    const sb = world.soapBar;

    ctx.save();

    // --- Porcelain Soap Dish on the tub ledge ---
    ctx.fillStyle = 'rgba(76, 108, 128, 0.16)';
    ctx.beginPath();
    ctx.ellipse(sb.x + 2, sb.y + 13, sb.rx * 1.24, sb.ry * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    const dishGrad = ctx.createLinearGradient(sb.x - sb.rx, sb.y, sb.x + sb.rx, sb.y + 14);
    dishGrad.addColorStop(0, '#ffffff');
    dishGrad.addColorStop(0.65, '#e8f1f6');
    dishGrad.addColorStop(1, '#c8dae5');
    ctx.fillStyle = dishGrad;
    ctx.beginPath();
    ctx.ellipse(sb.x, sb.y + 8, sb.rx * 1.22, sb.ry * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(170, 198, 215, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // --- Real Pastel Pink Bar of Soap (no text!) ---
    const wob = Math.sin(world.time * 24) * sb.wobble * 2.5;
    ctx.save();
    ctx.translate(sb.x, sb.y + wob * 0.4);
    ctx.scale(1 + sb.wobble * 0.05, 1 - sb.wobble * 0.05);

    const soapGrad = ctx.createRadialGradient(-sb.rx * 0.3, -sb.ry * 0.35, 4, 0, 0, sb.rx * 1.15);
    soapGrad.addColorStop(0, '#ffd4e2');
    soapGrad.addColorStop(0.55, '#f99ab8');
    soapGrad.addColorStop(1, '#dd6f94');
    ctx.fillStyle = soapGrad;
    ctx.beginPath();
    ctx.roundRect(-sb.rx, -sb.ry, sb.rx * 2, sb.ry * 1.85, sb.ry * 0.85);
    ctx.fill();

    // Glossy wet highlight on soap bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.beginPath();
    ctx.ellipse(-sb.rx * 0.28, -sb.ry * 0.38, sb.rx * 0.48, sb.ry * 0.24, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Little bubbly suds clinging to the wet soap bar (grow as foamCharge rises!)
    const sudCount = 4 + Math.floor(world.foamCharge * 5);
    for (let i = 0; i < sudCount; i++) {
      const a = (i / sudCount) * Math.PI * 1.4 - 0.2;
      const sx = Math.cos(a) * sb.rx * 0.78;
      const sy = Math.sin(a) * sb.ry * 0.48 + sb.ry * 0.25;
      const sr = 5 + (i % 3) * 2.4 + world.foamCharge * 3.5;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // --- Running / Dripping Water Stream from Chrome Faucet ---
    if (world.faucetGush > 0.05 || world.foamCharge > 0.55) {
      const streamWidth = 4 + world.faucetGush * 11 + Math.max(0, world.foamCharge - 0.55) * 7;
      const sg = ctx.createLinearGradient(f.spoutX, f.spoutY, f.spoutX, sb.y);
      sg.addColorStop(0, 'rgba(220, 247, 255, 0.82)');
      sg.addColorStop(0.5, 'rgba(175, 234, 252, 0.65)');
      sg.addColorStop(1, 'rgba(255, 255, 255, 0.75)');
      ctx.strokeStyle = sg;
      ctx.lineWidth = streamWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(f.spoutX, f.spoutY + 4);
      const sway = Math.sin(world.time * 18) * 2.2;
      ctx.quadraticCurveTo(f.spoutX + sway, (f.spoutY + sb.y) * 0.5, sb.x - 4, sb.y - sb.ry * 0.5);
      ctx.stroke();
    }

    // Individual glistening water drips
    for (const d of world.drips) {
      ctx.fillStyle = 'rgba(195, 238, 255, 0.88)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.r * 0.82, d.r * 1.25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(d.x - d.r * 0.25, d.y - d.r * 0.3, d.r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- Chrome Wall Faucet ---
    // Wall shadow
    ctx.fillStyle = 'rgba(68, 98, 120, 0.16)';
    ctx.beginPath();
    ctx.arc(f.x - 10, f.y + 8, 26, 0, Math.PI * 2);
    ctx.fill();

    // Wall escutcheon plate
    const plateGrad = ctx.createRadialGradient(f.x - 18, f.y - 8, 4, f.x - 12, f.y, 28);
    plateGrad.addColorStop(0, '#ffffff');
    plateGrad.addColorStop(0.55, '#c2d3df');
    plateGrad.addColorStop(1, '#7992a4');
    ctx.fillStyle = plateGrad;
    ctx.beginPath();
    ctx.arc(f.x - 12, f.y, 24, 0, Math.PI * 2);
    ctx.fill();

    // Curved chrome spout
    const spoutGrad = ctx.createLinearGradient(f.x, f.y - 16, f.x, f.y + 34);
    spoutGrad.addColorStop(0, '#ffffff');
    spoutGrad.addColorStop(0.4, '#b8cad7');
    spoutGrad.addColorStop(0.78, '#e8f2f8');
    spoutGrad.addColorStop(1, '#6f8798');
    ctx.strokeStyle = spoutGrad;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(f.x - 10, f.y);
    ctx.quadraticCurveTo(f.spoutX, f.y - 4, f.spoutX, f.spoutY);
    ctx.stroke();

    // Specular highlight along top of spout
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(f.x - 6, f.y - 5);
    ctx.quadraticCurveTo(f.spoutX - 3, f.y - 8, f.spoutX - 2, f.spoutY - 12);
    ctx.stroke();

    // Faucet lever handle (tilts open visually as foam builds up!)
    const leverAngle = -0.35 - f.openAmount * 0.42 - f.pulse * 0.18;
    ctx.save();
    ctx.translate(f.x - 8, f.y - 14);
    ctx.rotate(leverAngle);
    const levGrad = ctx.createLinearGradient(0, -6, 0, 8);
    levGrad.addColorStop(0, '#ffffff');
    levGrad.addColorStop(0.5, '#b6c8d5');
    levGrad.addColorStop(1, '#758e9f');
    ctx.fillStyle = levGrad;
    ctx.beginPath();
    ctx.roundRect(-8, -7, 46, 13, 6.5);
    ctx.fill();
    // Little warm-red / cool-blue indicator dot (no text!)
    ctx.fillStyle = '#ff7d95';
    ctx.beginPath();
    ctx.arc(3, -0.5, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  _drawBathtubBack(ctx, world) {
    const w = world.width;
    const h = world.height;
    const rimY = world.tubRimY;
    const waterY = world.waterY;

    ctx.save();
    // Soft bathtub rim back wall
    const rimBackGrad = ctx.createLinearGradient(0, rimY - 8, 0, waterY + 20);
    rimBackGrad.addColorStop(0, '#f7fbfe');
    rimBackGrad.addColorStop(1, '#d8ebf5');
    ctx.fillStyle = rimBackGrad;
    ctx.fillRect(0, rimY - 4, w, h - rimY + 4);

    // Warm clear-aqua shimmering bathwater
    const waterGrad = ctx.createLinearGradient(0, waterY - 8, 0, h);
    waterGrad.addColorStop(0, '#9be4f5');
    waterGrad.addColorStop(0.4, '#6ccfe8');
    waterGrad.addColorStop(1, '#4ab6d6');
    ctx.fillStyle = waterGrad;
    ctx.beginPath();
    ctx.moveTo(0, waterY);
    for (let x = 0; x <= w; x += 28) {
      const wave = Math.sin(x * 0.014 + world.time * 2.2) * 3.5 +
        Math.cos(x * 0.028 - world.time * 1.6) * 1.8;
      ctx.lineTo(x, waterY + wave);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Iridescent soapy sheen spreading across the bathwater surface as foamCharge builds!
    if (world.foamCharge > 0.05) {
      const sheenGrad = ctx.createLinearGradient(0, waterY, w, waterY);
      const a = 0.12 + world.foamCharge * 0.28;
      sheenGrad.addColorStop(0, thinFilmRGBA(world.time * 0.9, a));
      sheenGrad.addColorStop(0.33, thinFilmRGBA(world.time * 0.9 + 2.1, a));
      sheenGrad.addColorStop(0.66, thinFilmRGBA(world.time * 0.9 + 4.2, a));
      sheenGrad.addColorStop(1, thinFilmRGBA(world.time * 0.9 + 6.0, a));
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(0, waterY - 4, w, 24);
    }

    // Expanding water ripples
    for (const wv of world.waterWaves) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${wv.alpha * 0.7})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(wv.x, waterY + 6, wv.r, wv.r * 0.18, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawRubberDuck(ctx, world) {
    const d = world.duck;
    const bob = Math.sin(d.bobPhase) * 3.2;
    const sq = d.squish * 0.14;

    ctx.save();
    ctx.translate(d.x, d.y + bob);
    ctx.rotate(d.tilt);
    ctx.scale(1 + sq, 1 - sq);

    // Water reflection under duck
    ctx.fillStyle = 'rgba(255, 215, 70, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 34, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Duck body
    const bodyGrad = ctx.createRadialGradient(-8, -10, 4, 0, 0, 38);
    bodyGrad.addColorStop(0, '#fff28c');
    bodyGrad.addColorStop(0.55, '#ffd43b');
    bodyGrad.addColorStop(1, '#e8a815');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(2, 0, 31, 20, -0.04, 0, Math.PI * 2);
    ctx.fill();

    // Tail curve
    ctx.beginPath();
    ctx.moveTo(24, -4);
    ctx.quadraticCurveTo(39, -15, 34, -2);
    ctx.quadraticCurveTo(31, 8, 22, 8);
    ctx.fill();

    // Wing contour
    ctx.strokeStyle = 'rgba(218, 148, 12, 0.48)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(6, 2, 14, 0.15, Math.PI * 0.82);
    ctx.stroke();

    // Head
    const headGrad = ctx.createRadialGradient(-20, -28, 3, -15, -22, 22);
    headGrad.addColorStop(0, '#fff59c');
    headGrad.addColorStop(0.6, '#ffd640');
    headGrad.addColorStop(1, '#e5a412');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.arc(-15, -21, 17.5, 0, Math.PI * 2);
    ctx.fill();

    // Glossy specular shine on head
    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.beginPath();
    ctx.ellipse(-20, -29, 7, 4, -0.45, 0, Math.PI * 2);
    ctx.fill();

    // Orange beak
    ctx.fillStyle = '#ff7b38';
    ctx.beginPath();
    ctx.ellipse(-33, -19, 9, 4.8, 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff9c63';
    ctx.beginPath();
    ctx.ellipse(-34, -20.5, 5.5, 2.2, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Friendly glossy eye
    ctx.fillStyle = '#2c2520';
    ctx.beginPath();
    ctx.arc(-21, -24, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-22.1, -25.1, 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Soft rosy cheek
    ctx.fillStyle = 'rgba(255, 130, 145, 0.38)';
    ctx.beginPath();
    ctx.ellipse(-15, -16, 4.2, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawBathtubFront(ctx, world) {
    const w = world.width;
    const h = world.height;
    const rimY = world.tubRimY;
    const waterY = world.waterY;

    ctx.save();

    // Organic creamy layered bath-foam clouds — VISIBLY SWELL as foamCharge rises 0 -> 1!
    const foamLevel = world.cathedral.phase === 'idle' ? world.foamCharge : 0.78;
    const foamLift = foamLevel * 24;

    // Back creamy white foam pillow band
    ctx.beginPath();
    ctx.moveTo(-20, waterY + 26);
    const backPuffs = Math.ceil(w / 54) + 2;
    for (let i = 0; i <= backPuffs; i++) {
      const px = (i / backPuffs) * (w + 40) - 20;
      const r = 18 + ((i * 19) % 11) + foamLevel * 18;
      const bob = Math.sin(world.time * 1.4 + i * 1.1) * 2.2;
      const py = waterY + 4 - foamLift * (0.55 + 0.45 * Math.sin(i * 1.3)) + bob;
      ctx.arc(px, py, r, Math.PI * 1.08, Math.PI * 1.92, false);
    }
    ctx.lineTo(w + 20, waterY + 32);
    ctx.closePath();

    const cloudGrad = ctx.createLinearGradient(0, waterY - 38, 0, waterY + 28);
    cloudGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    cloudGrad.addColorStop(0.58, 'rgba(246, 252, 255, 0.92)');
    cloudGrad.addColorStop(1, 'rgba(182, 232, 246, 0.35)');
    ctx.fillStyle = cloudGrad;
    ctx.fill();

    // Soft pearlescent iridescence kissing the crest of the creamy suds
    const crestCount = Math.ceil(w / 72);
    for (let i = 0; i <= crestCount; i++) {
      const px = (i / crestCount) * w + Math.sin(i * 3.1) * 14;
      const r = 12 + ((i * 23) % 10) + foamLevel * 11;
      const bob = Math.sin(world.time * 1.8 + i * 0.85) * 2.5;
      const py = waterY + 8 - foamLift * (0.42 + 0.38 * Math.cos(i * 1.9)) + bob;

      const fg = ctx.createRadialGradient(px - r * 0.25, py - r * 0.35, 2, px, py, r);
      fg.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      fg.addColorStop(0.75, 'rgba(248, 253, 255, 0.82)');
      fg.addColorStop(1, thinFilmRGBA(world.time * 0.65 + i * 0.75, 0.24 + foamLevel * 0.24));
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp glossy white porcelain front edge of the bathtub at bottom of viewport
    const lipY = h - Math.max(24, h * 0.042);
    const lipGrad = ctx.createLinearGradient(0, lipY - 6, 0, h);
    lipGrad.addColorStop(0, '#ffffff');
    lipGrad.addColorStop(0.45, '#f2f7fa');
    lipGrad.addColorStop(1, '#d8e6ef');
    ctx.fillStyle = lipGrad;
    ctx.beginPath();
    ctx.roundRect(-12, lipY, w + 24, h - lipY + 12, 18);
    ctx.fill();

    // Subtle porcelain specular stripe
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, lipY + 4);
    ctx.lineTo(w, lipY + 4);
    ctx.stroke();

    // Left & right subtle side tub-rim corner hint
    ctx.strokeStyle = 'rgba(176, 206, 224, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, rimY);
    ctx.lineTo(w, rimY);
    ctx.stroke();

    ctx.restore();
  }

  // =========================================================================
  // 1) EXACT 3D CATENOID HOURGLASS SOAP BRIDGES (r(z) = a cosh(z/a))
  // =========================================================================
  _drawCatenoids(ctx, world) {
    for (const c of world.catenoids) {
      const rA = world.rings.find(r => r.id === c.idA);
      const rB = world.rings.find(r => r.id === c.idB);
      if (!rA || !rB) continue;

      const dx = rB.x - rA.x;
      const dy = rB.y - rA.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 6) continue;

      const ang = Math.atan2(dy, dx);
      const R = rA.r * 0.82;
      const rimInset = Math.min(dist * 0.34, rA.r * 0.62);
      const spanDist = Math.max(8, dist - rimInset * 2);
      const u = c.profile.u;
      const tension = c.profile.tension;

      // Exact catenoid radius profile r(s) spanning cleanly from Ring A's inner rim to Ring B's inner rim
      const steps = 26;
      const topPts = [];
      const botPts = [];

      const pinchFactor = c.pinching ? Math.max(0.02, 1 - c.pinchProgress * c.pinchProgress) : 1;

      for (let i = 0; i <= steps; i++) {
        const s = (i / steps) * 2 - 1; // -1 at Ring A rim, +1 at Ring B rim
        const localX = (s * 0.5) * spanDist;
        // True catenoid equation: r(s) = R * cosh(u * s) / cosh(u)
        let rad = R * (Math.cosh(u * s) / Math.cosh(u));
        if (c.pinching) {
          // Smooth Rayleigh-Plateau neck pinch-off centered at s = 0
          const bell = Math.exp(-s * s * 4.5);
          rad *= (1 - bell * (1 - pinchFactor));
        }
        topPts.push({ x: localX, y: -rad });
        botPts.push({ x: localX, y: rad });
      }

      ctx.save();
      ctx.translate((rA.x + rB.x) * 0.5, (rA.y + rB.y) * 0.5);
      ctx.rotate(ang);

      // Build smooth closed hourglass silhouette path with curved end-caps hugging the rings!
      const capCurve = Math.min(20, rA.r * 0.28);
      ctx.beginPath();
      ctx.moveTo(topPts[0].x, topPts[0].y);
      for (let i = 1; i < topPts.length; i++) ctx.lineTo(topPts[i].x, topPts[i].y);
      // Smooth curved cap along Ring B's rim
      ctx.quadraticCurveTo(topPts[steps].x + capCurve, 0, botPts[steps].x, botPts[steps].y);
      for (let i = botPts.length - 2; i >= 0; i--) ctx.lineTo(botPts[i].x, botPts[i].y);
      // Smooth curved cap along Ring A's rim
      ctx.quadraticCurveTo(botPts[0].x - capCurve, 0, topPts[0].x, topPts[0].y);
      ctx.closePath();

      // Transverse Fresnel gradient: translucent center, luminous iridescent curved grazing edges!
      const ph = c.shimmerPhase;
      const transGrad = ctx.createLinearGradient(0, -R, 0, R);
      transGrad.addColorStop(0.0, thinFilmRGBA(ph + 0.3, 0.78));
      transGrad.addColorStop(0.18, thinFilmRGBA(ph + 1.9, 0.42));
      transGrad.addColorStop(0.5, thinFilmRGBA(ph + 3.8, 0.18 + tension * 0.14));
      transGrad.addColorStop(0.82, thinFilmRGBA(ph + 5.1, 0.42));
      transGrad.addColorStop(1.0, thinFilmRGBA(ph + 0.9, 0.78));
      ctx.fillStyle = transGrad;
      ctx.fill();

      // Axial thin-film interference shimmer bands (narrowing & brightening at the pinched waist!)
      ctx.save();
      ctx.clip();
      const bandGrad = ctx.createLinearGradient(-spanDist * 0.5, 0, spanDist * 0.5, 0);
      bandGrad.addColorStop(0.0, thinFilmRGBA(ph + 0.0, 0.34));
      bandGrad.addColorStop(0.28, thinFilmRGBA(ph + 2.2, 0.28));
      bandGrad.addColorStop(0.5, tension > 0.72
        ? `rgba(235, 250, 255, ${(0.42 + tension * 0.34).toFixed(3)})`
        : thinFilmRGBA(ph + 4.3, 0.42));
      bandGrad.addColorStop(0.72, thinFilmRGBA(ph + 2.2, 0.28));
      bandGrad.addColorStop(1.0, thinFilmRGBA(ph + 0.0, 0.34));
      ctx.fillStyle = bandGrad;
      ctx.fillRect(-spanDist * 0.65, -R * 1.1, spanDist * 1.3, R * 2.2);

      // Delicate 3D specular highlight curve along upper saddle slope
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      for (let i = 0; i < topPts.length; i++) {
        const px = topPts[i].x;
        const py = topPts[i].y * 0.68;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Subtle waist ring highlight (visually accentuates the minimal-area hourglass neck!)
      const waistR = Math.abs(topPts[Math.floor(steps / 2)].y);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.28 + tension * 0.45).toFixed(3)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(3, waistR * 0.26), waistR, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Crisp iridescent top & bottom catenary rim curves
      for (const pts of [topPts, botPts]) {
        ctx.strokeStyle = thinFilmRGBA(ph + 1.4, 0.88);
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  // =========================================================================
  // 2) EXACT 120-DEGREE STEINER / PLATEAU MINIMAL SOAP WEBS (3–4 Rings)
  // =========================================================================
  _drawSteinerClusters(ctx, world) {
    const t = world.time;
    const ringR = world.rings[0] ? world.rings[0].r : 52;

    for (const cl of world.steinerClusters) {
      // Draw each minimal soap ribbon arm anchored cleanly to the ring's rim edge!
      for (let idx = 0; idx < cl.segments.length; idx++) {
        const seg = cl.segments[idx];
        const rawDx = seg.bx - seg.ax;
        const rawDy = seg.by - seg.ay;
        const rawLen = Math.sqrt(rawDx * rawDx + rawDy * rawDy);
        if (rawLen < 6) continue;

        const ux = rawDx / rawLen;
        const uy = rawDy / rawLen;
        const startInset = seg.fromRing >= 0 ? Math.min(rawLen * 0.42, ringR * 0.78) : 0;
        const endInset = seg.toRing >= 0 ? Math.min(rawLen * 0.42, ringR * 0.78) : 0;
        const ax = seg.ax + ux * startInset;
        const ay = seg.ay + uy * startInset;
        const bx = seg.bx - ux * endInset;
        const by = seg.by - uy * endInset;

        const dx = bx - ax;
        const dy = by - ay;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 4) continue;

        const ang = Math.atan2(dy, dx);
        const startW = seg.fromRing >= 0 ? ringR * 0.56 : ringR * 0.24;
        const endW = seg.toRing >= 0 ? ringR * 0.56 : ringR * 0.24;
        const midW = Math.min(startW, endW) * 0.65;
        const ph = t * 1.4 + idx * 1.3;

        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);

        // Curved minimal-surface soap ribbon profile (smoothly cinched waist!)
        ctx.beginPath();
        ctx.moveTo(0, -startW);
        ctx.quadraticCurveTo(len * 0.5, -midW, len, -endW);
        ctx.lineTo(len, endW);
        ctx.quadraticCurveTo(len * 0.5, midW, 0, startW);
        ctx.closePath();

        const g = ctx.createLinearGradient(0, -Math.max(startW, endW), 0, Math.max(startW, endW));
        g.addColorStop(0.0, thinFilmRGBA(ph, 0.78));
        g.addColorStop(0.24, thinFilmRGBA(ph + 1.8, 0.36));
        g.addColorStop(0.5, thinFilmRGBA(ph + 3.7, 0.24));
        g.addColorStop(0.76, thinFilmRGBA(ph + 5.2, 0.36));
        g.addColorStop(1.0, thinFilmRGBA(ph + 0.7, 0.78));
        ctx.fillStyle = g;
        ctx.fill();

        // Luminous top & bottom curved soap edges
        ctx.strokeStyle = thinFilmRGBA(ph + 1.2, 0.9);
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.moveTo(0, -startW);
        ctx.quadraticCurveTo(len * 0.5, -midW, len, -endW);
        ctx.moveTo(0, startW);
        ctx.quadraticCurveTo(len * 0.5, midW, len, endW);
        ctx.stroke();

        // Center iridescent liquid ridge line (highlights the exact 120-deg Steiner geodesic!)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.84)';
        ctx.lineWidth = seg.isBridge ? 3.5 : 2.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, 0);
        ctx.stroke();

        ctx.restore();
      }

      // Draw luminous 120-degree Plateau Triple-Junction meniscus beads!
      for (const j of cl.junctions) {
        const jGrad = ctx.createRadialGradient(j.x, j.y, 1, j.x, j.y, 24);
        jGrad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
        jGrad.addColorStop(0.38, thinFilmRGBA(t * 2.2, 0.72));
        jGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = jGrad;
        ctx.beginPath();
        ctx.arc(j.x, j.y, 24, 0, Math.PI * 2);
        ctx.fill();

        // Crisp glowing prism center bead
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(j.x, j.y, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = thinFilmRGBA(t * 2.2 + 2.4, 0.9);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  // =========================================================================
  // 3) THE BIG 60-SECOND EVENT: RISING GIANT DOME & WALL-TO-WALL CATHEDRAL
  // =========================================================================
  _drawRisingGiantDome(ctx, world) {
    const p = world.cathedral.riseProgress;
    // Smooth ease-out-cubic rise from the full width of the bathtub up to the chrome towel rail!
    const ease = 1 - Math.pow(1 - p, 3);
    const b = world.cathedral.bounds;
    const cx = (b.left + b.right) * 0.5;
    const baseW = (b.right - b.left) * (0.45 + 0.58 * ease);
    const topY = world.tubRimY - (world.tubRimY - b.top) * ease;
    const t = world.time;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - baseW * 0.5, world.tubRimY + 12);
    ctx.bezierCurveTo(
      cx - baseW * 0.58, topY + (world.tubRimY - topY) * 0.12,
      cx + baseW * 0.58, topY + (world.tubRimY - topY) * 0.12,
      cx + baseW * 0.5, world.tubRimY + 12
    );
    ctx.closePath();

    // Dazzling swirling thin-film rainbow dome fill
    const domeGrad = ctx.createRadialGradient(
      cx - baseW * 0.15, topY + (world.tubRimY - topY) * 0.3, 20,
      cx, (topY + world.tubRimY) * 0.5, baseW * 0.65
    );
    domeGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.22)');
    domeGrad.addColorStop(0.45, thinFilmRGBA(t * 2.1, 0.28));
    domeGrad.addColorStop(0.76, thinFilmRGBA(t * 2.1 + 2.2, 0.44));
    domeGrad.addColorStop(0.95, thinFilmRGBA(t * 2.1 + 4.3, 0.68));
    domeGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.92)');
    ctx.fillStyle = domeGrad;
    ctx.fill();

    // Thick luminous rainbow rim
    ctx.strokeStyle = thinFilmRGBA(t * 2.5 + 1.0, 0.92);
    ctx.lineWidth = 6.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Preview faint glowing internal honeycomb mesh fading in as the dome catches the rings (p > 0.55)
    if (p > 0.55) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = (p - 0.55) / 0.45;
      this._drawCathedralEdgesOnly(ctx, world);
      ctx.restore();
    }

    ctx.restore();
  }

  _drawFoamCathedral(ctx, world) {
    const cath = world.cathedral;
    const t = world.time;

    ctx.save();

    // 1. Render each alive soap chamber with subtle iridescent thin-film stained-glass sheen!
    for (const cell of cath.cells) {
      if (!cell.alive || cell.verts.length < 3) continue;
      const vs = cell.verts;

      // Build curved-edge chamber path using live Young-Laplace edge curvatures!
      ctx.beginPath();
      const v0 = cath.verts[vs[0]];
      ctx.moveTo(v0.x, v0.y);
      let cx = 0, cy = 0;

      for (let i = 0; i < vs.length; i++) {
        const u = vs[i];
        const v = vs[(i + 1) % vs.length];
        const va = cath.verts[u];
        const vb = cath.verts[v];
        cx += va.x;
        cy += va.y;

        const key = u < v ? `${u}:${v}` : `${v}:${u}`;
        const rawCurv = cath.edgeCurvatures.get(key) || 0;
        const signedCurv = u < v ? rawCurv : -rawCurv;
        const ctrl = computeArcQuadControl(va.x, va.y, vb.x, vb.y, signedCurv);
        ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, vb.x, vb.y);
      }
      ctx.closePath();

      cx /= vs.length;
      cy /= vs.length;
      const rad = Math.sqrt(Math.max(1500, cell.area) / Math.PI) * 1.15;
      const ph = cell.hueSeed + t * 0.65 + cell.pressure * 0.9;

      const cg = ctx.createRadialGradient(cx - rad * 0.22, cy - rad * 0.22, rad * 0.08, cx, cy, rad);
      const baseAlpha = 0.14 + cell.ripple * 0.18 + cath.lockFlash * 0.16;
      cg.addColorStop(0.0, 'rgba(255, 255, 255, 0.06)');
      cg.addColorStop(0.58, thinFilmRGBA(ph, baseAlpha));
      cg.addColorStop(0.88, thinFilmRGBA(ph + 2.2, baseAlpha + 0.16));
      cg.addColorStop(1.0, thinFilmRGBA(ph + 4.1, baseAlpha + 0.28));
      ctx.fillStyle = cg;
      ctx.fill();

      // Soft curved window specular reflection inside each big soap dome chamber!
      ctx.save();
      ctx.clip();
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.2 + cell.ripple * 0.2).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(cx - rad * 0.34, cy - rad * 0.34, rad * 0.22, rad * 0.11, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Render all luminous curved Plateau soap walls & 120-degree junction beads!
    this._drawCathedralEdgesOnly(ctx, world);

    // 3. Initial shimmering flash when the Giant Cathedral locks into place
    if (cath.lockFlash > 0.01) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(cath.lockFlash * 0.26).toFixed(3)})`;
      ctx.fillRect(0, 0, world.width, world.height);
    }

    ctx.restore();
  }

  _drawCathedralEdgesOnly(ctx, world) {
    const cath = world.cathedral;
    const t = world.time;
    const edges = cath.getEdges();
    const activeVerts = new Set();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const va = cath.verts[e.vA];
      const vb = cath.verts[e.vB];
      activeVerts.add(e.vA);
      activeVerts.add(e.vB);

      const curv = cath.edgeCurvatures.get(e.key) || 0;
      const ctrl = computeArcQuadControl(va.x, va.y, vb.x, vb.y, curv);
      const isOuter = e.cellL === -1 || e.cellR === -1;
      const ph = t * 1.1 + i * 0.55;

      // Outer rainbow soap-film halo
      ctx.strokeStyle = thinFilmRGBA(ph, isOuter ? 0.78 : 0.68);
      ctx.lineWidth = isOuter ? 10 : 8.5;
      ctx.beginPath();
      ctx.moveTo(va.x, va.y);
      ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, vb.x, vb.y);
      ctx.stroke();

      // Secondary interference band
      ctx.strokeStyle = thinFilmRGBA(ph + 2.3, 0.82);
      ctx.lineWidth = isOuter ? 5.2 : 4.4;
      ctx.stroke();

      // Crisp liquid white Plateau meniscus core
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = isOuter ? 2.2 : 1.9;
      ctx.stroke();
    }

    // Luminous glowing 120-degree Plateau triple-junction beads & 90-degree rail contacts!
    for (const vid of activeVerts) {
      const v = cath.verts[vid];
      if (!v || v.pinRingId !== -1) continue; // Ring renders on top of pinned vertices!

      const isInterior = v.boundary === 'none';
      const glowR = isInterior ? 16 : 11;
      const jg = ctx.createRadialGradient(v.x, v.y, 1, v.x, v.y, glowR);
      jg.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      jg.addColorStop(0.45, thinFilmRGBA(t * 1.8 + vid * 0.7, 0.65));
      jg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = jg;
      ctx.beginPath();
      ctx.arc(v.x, v.y, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(v.x, v.y, isInterior ? 4.4 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // =========================================================================
  // 4) CHUNKY GLOSSY PASTEL BATH RINGS + FLAT MINIMAL-AREA SOAP DISKS
  // =========================================================================
  _drawBathRings(ctx, world) {
    const t = world.time;

    for (const r of world.rings) {
      ctx.save();
      ctx.translate(r.x, r.y);

      // Subtle 3D foreshortening when tilted by catenoid surface tension!
      const tilt = r.tiltAmount;
      const scaleX = 1 - tilt * 0.24;
      const wob = r.filmWobble * 0.08;

      // Soft cast shadow on tiled wall behind ring
      ctx.save();
      ctx.translate(6, 12);
      ctx.rotate(r.tiltAngle);
      ctx.scale(scaleX, 1);
      ctx.strokeStyle = 'rgba(65, 98, 120, 0.16)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(0, 0, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      ctx.rotate(r.tiltAngle);
      ctx.scale(scaleX * (1 + wob), 1 - wob);

      // Inner flat minimal-area iridescent soap film disk inside the ring!
      if (r.soapy > 0.4) {
        const ph = t * 1.1 + r.id * 1.5;
        const dg = ctx.createRadialGradient(-r.r * 0.25, -r.r * 0.25, 4, 0, 0, r.r * 0.94);
        dg.addColorStop(0.0, `rgba(255, 255, 255, ${(0.22 * r.soapy).toFixed(3)})`);
        dg.addColorStop(0.55, thinFilmRGBA(ph, 0.22 * r.soapy));
        dg.addColorStop(0.88, thinFilmRGBA(ph + 2.3, 0.36 * r.soapy));
        dg.addColorStop(1.0, thinFilmRGBA(ph + 4.4, 0.55 * r.soapy));
        ctx.fillStyle = dg;
        ctx.beginPath();
        ctx.arc(0, 0, r.r - 5, 0, Math.PI * 2);
        ctx.fill();

        // Swirling sheen highlight across flat soap disk
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.28 * r.soapy).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(-r.r * 0.26, -r.r * 0.28, r.r * 0.32, r.r * 0.14, -0.55, 0, Math.PI * 2);
        ctx.fill();
      }

      // Chunky 3D glossy plastic bath hoop body
      const tubeW = Math.max(11, r.r * 0.23);

      // Outer shaded base of plastic torus
      ctx.strokeStyle = r.shade;
      ctx.lineWidth = tubeW + 2;
      ctx.beginPath();
      ctx.arc(0, 0, r.r, 0, Math.PI * 2);
      ctx.stroke();

      // Main vibrant pastel ring body
      ctx.strokeStyle = r.color;
      ctx.lineWidth = tubeW - 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r.r, 0, Math.PI * 2);
      ctx.stroke();

      // Inner soft light bevel
      ctx.strokeStyle = r.hi;
      ctx.lineWidth = tubeW * 0.42;
      ctx.beginPath();
      ctx.arc(0, 0, r.r - tubeW * 0.08, -Math.PI * 0.85, Math.PI * 0.18);
      ctx.stroke();

      // Crisp wet glossy specular reflection arc
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r.r - tubeW * 0.12, -Math.PI * 0.78, -Math.PI * 0.32);
      ctx.stroke();

      // Subtle glow pulse when grabbed by child's finger
      if (r.dragging) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r.r + tubeW * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  // =========================================================================
  // 5) FLOATING SOAP BUBBLES & EXACT ANALYTICAL PLATEAU DOUBLE-BUBBLES
  // =========================================================================
  _drawSingleBubbles(ctx, world) {
    const t = world.time;
    for (const b of world.bubbles) {
      const wob = Math.sin(b.wobblePhase) * b.wobble * 0.12;
      const rx = b.r * (1 + wob);
      const ry = b.r * (1 - wob);
      const ph = b.hueSeed + t * 1.3;

      ctx.save();
      ctx.translate(b.x, b.y);

      const g = ctx.createRadialGradient(-rx * 0.28, -ry * 0.28, rx * 0.08, 0, 0, Math.max(rx, ry));
      g.addColorStop(0.0, 'rgba(255, 255, 255, 0.08)');
      g.addColorStop(0.65, thinFilmRGBA(ph, 0.14));
      g.addColorStop(0.88, thinFilmRGBA(ph + 2.1, 0.42));
      g.addColorStop(1.0, thinFilmRGBA(ph + 4.3, 0.78));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Window highlight & opposite bounce glint
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.ellipse(-rx * 0.34, -ry * 0.36, rx * 0.22, ry * 0.12, -0.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(rx * 0.36, ry * 0.38, rx * 0.09, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  // Exact Plateau Double-Bubble with 120-deg junctions & Laplace-Young curved septum!
  _drawDoubleBubbles(ctx, world) {
    const t = world.time;
    for (const db of world.doubleBubbles) {
      const r1 = db.r1;
      const r2 = db.r2;
      const d = db.dEq; // sqrt(r1^2 + r2^2 - r1*r2)
      const ph = db.hueSeed + t * 1.2;

      ctx.save();
      ctx.translate(db.cx, db.cy);
      ctx.rotate(db.angle);

      const x1 = -d * 0.5;
      const x2 = d * 0.5;

      // Exact intersection x-coordinate of the two outer circles (Plateau seam circle!)
      const xi = (r1 * r1 - r2 * r2) / (2 * d);
      const yi = Math.sqrt(Math.max(1, r1 * r1 - (xi - x1) * (xi - x1)));

      // Angles on circle 1 and circle 2 to the intersection points (xi, +/-yi)
      const a1 = Math.atan2(yi, xi - x1);
      const a2 = Math.atan2(yi, xi - x2);

      // Draw outer silhouette of the two fused soap spheres (meeting at exact 120 deg!)
      ctx.beginPath();
      ctx.arc(x1, 0, r1, a1, -a1, false);
      ctx.arc(x2, 0, r2, -a2, a2, false);
      ctx.closePath();

      const grad = ctx.createRadialGradient(-d * 0.25, -Math.max(r1, r2) * 0.3, 4, 0, 0, d * 0.5 + Math.max(r1, r2));
      grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.12)');
      grad.addColorStop(0.55, thinFilmRGBA(ph, 0.22));
      grad.addColorStop(0.85, thinFilmRGBA(ph + 2.3, 0.48));
      grad.addColorStop(1.0, thinFilmRGBA(ph + 4.4, 0.82));
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Exact Young-Laplace shared internal soap septum!
      // Curvature: 1/Rw = |1/r1 - 1/r2|, bulging INTO the larger bubble!
      ctx.beginPath();
      if (Math.abs(r1 - r2) < 1.2) {
        // Equal radii -> equal pressure -> perfectly FLAT shared wall!
        ctx.moveTo(xi, -yi);
        ctx.lineTo(xi, yi);
      } else {
        const Rw = (r1 * r2) / Math.abs(r1 - r2);
        // Center of shared arc lies on the x-axis on the side of the SMALLER bubble so arc bulges INTO LARGER bubble!
        const sign = r1 < r2 ? -1 : 1; // if r1 < r2, center is to the left of xi so arc bows right into bubble 2!
        const hSq = Math.max(0, Rw * Rw - yi * yi);
        const xw = xi + sign * Math.sqrt(hSq);
        const angTop = Math.atan2(-yi, xi - xw);
        const angBot = Math.atan2(yi, xi - xw);
        ctx.arc(xw, 0, Rw, angTop, angBot, sign > 0);
      }

      ctx.strokeStyle = thinFilmRGBA(ph + 1.4, 0.9);
      ctx.lineWidth = 4.2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 1.7;
      ctx.stroke();

      // Glowing 120-degree seam nodes at top & bottom Plateau border
      for (const py of [-yi, yi]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(xi, py, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Specular highlights on both lobes
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.beginPath();
      ctx.ellipse(x1 - r1 * 0.3, -r1 * 0.34, r1 * 0.22, r1 * 0.11, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(x2 - r2 * 0.22, -r2 * 0.34, r2 * 0.2, r2 * 0.1, -0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  _drawDroplets(ctx, world) {
    for (const p of world.droplets) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = `hsla(${p.hue}, 88%, 82%, ${(a * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 255, 255, ${(a * 0.85).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x - p.r * 0.25, p.y - p.r * 0.25, p.r * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

window.BathRenderer = BathRenderer;
