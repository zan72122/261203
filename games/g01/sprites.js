// Procedural high-DPI fractal Romanesco sprites & realistic kitchen textures
// True bottom-up self-similar Golden-Angle (137.507764 deg) phyllotaxis generator.

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~2.3999632297 rad

class KitchenSprites {
  constructor() {
    this.florets = {}; // keyed 1 (large) .. 4 (tiny)
    this.buildFractalFlorets();
  }

  // Deterministic pseudo-random for rich, repeatable natural wood/stone textures
  static hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  buildFractalFlorets() {
    // Bottom-up true recursive construction:
    // L4 (micro-pyramid) -> L3 (spiral of L4) -> L2 (spiral of L3) -> L1 (spiral of L2)
    // And in game.js, L0 (Whole Romanesco) is a live interactive spiral of L1!
    this.florets[4] = this._renderBaseMicroCone(76);
    this.florets[3] = this._renderRecursiveCone(148, this.florets[4], 19, 0.34, 0.25);
    this.florets[2] = this._renderRecursiveCone(240, this.florets[3], 24, 0.32, 0.26);
    this.florets[1] = this._renderRecursiveCone(320, this.florets[2], 29, 0.30, 0.26);
  }

  // Level 4: crisp faceted sunlit miniature Romanesco pyramid tip
  _renderBaseMicroCone(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const cx = size * 0.5;
    const cy = size * 0.5;
    const R = size * 0.44;

    // Soft mossy base under-glow so sub-buds fuse seamlessly into a lush solid cone
    const baseGrad = ctx.createRadialGradient(cx - R * 0.18, cy - R * 0.18, R * 0.05, cx, cy, R);
    baseGrad.addColorStop(0, '#c6e265');
    baseGrad.addColorStop(0.55, '#6ba433');
    baseGrad.addColorStop(0.88, '#3d6f26');
    baseGrad.addColorStop(1, 'rgba(42, 82, 26, 0)');
    ctx.fillStyle = baseGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    // 13 tiny pointed buds in exact Golden-Angle spiral (outer -> inner)
    const count = 13;
    for (let i = count - 1; i >= 0; i--) {
      const t = Math.sqrt((i + 0.3) / count);
      const angle = i * GOLDEN_ANGLE;
      const dist = R * 0.68 * t;
      const bx = cx + Math.cos(angle) * dist;
      const by = cy + Math.sin(angle) * dist;
      const budR = R * (0.20 + 0.22 * t);

      // Sun direction from top-left (-0.68, -0.73)
      const lightDot = (-Math.cos(angle) * 0.65 - Math.sin(angle) * 0.72) * t + (1 - t) * 0.85;
      const lit = Math.max(0, Math.min(1, 0.5 + lightDot * 0.55));

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(angle);

      // Subtle crevice shadow beneath each tiny pyramid
      ctx.fillStyle = 'rgba(26, 56, 18, 0.42)';
      ctx.beginPath();
      ctx.arc(budR * 0.18, budR * 0.14, budR * 1.04, 0, Math.PI * 2);
      ctx.fill();

      // Pointed outward pyramidal bud
      const g = ctx.createRadialGradient(-budR * 0.2, -budR * 0.2, budR * 0.05, 0, 0, budR * 1.15);
      const rHi = Math.round(195 + lit * 50);
      const gHi = Math.round(220 + lit * 30);
      const bHi = Math.round(92 + lit * 78);
      const rMid = Math.round(98 + lit * 56);
      const gMid = Math.round(156 + lit * 44);
      const bMid = Math.round(42 + lit * 32);
      g.addColorStop(0, `rgb(${rHi},${gHi},${bHi})`);
      g.addColorStop(0.62, `rgb(${rMid},${gMid},${bMid})`);
      g.addColorStop(1, '#315d21');

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(budR * 1.15, 0); // outward pointed tip
      ctx.quadraticCurveTo(budR * 0.2, budR * 0.98, -budR * 0.78, budR * 0.65);
      ctx.quadraticCurveTo(-budR * 0.98, 0, -budR * 0.78, -budR * 0.65);
      ctx.quadraticCurveTo(budR * 0.2, -budR * 0.98, budR * 1.15, 0);
      ctx.closePath();
      ctx.fill();

      // Tiny sunlit specular dot on peak
      if (lit > 0.42) {
        ctx.fillStyle = `rgba(248, 253, 198, ${(lit - 0.35) * 0.75})`;
        ctx.beginPath();
        ctx.arc(budR * 0.18, -budR * 0.1, budR * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // Bright pointed crown apex
    const tipG = ctx.createRadialGradient(cx - R * 0.06, cy - R * 0.06, 0, cx, cy, R * 0.24);
    tipG.addColorStop(0, '#f5fabe');
    tipG.addColorStop(0.6, '#cde369');
    tipG.addColorStop(1, 'rgba(130, 185, 58, 0)');
    ctx.fillStyle = tipG;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.24, 0, Math.PI * 2);
    ctx.fill();

    return c;
  }

  // Recursive builder: arranges `count` copies of `childSprite` in a Golden-Angle spiral
  // with realistic 3D pyramidal elevation, ambient occlusion crevices, and warm sunlit tip.
  _renderRecursiveCone(size, childSprite, count, minSubScale, maxExtraScale) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const cx = size * 0.5;
    const cy = size * 0.5;
    const R = size * 0.45;

    // Warm deep verdant core cushion behind sub-cones so silhouette is lush and cohesive
    const coreG = ctx.createRadialGradient(cx - R * 0.14, cy - R * 0.14, R * 0.05, cx, cy, R * 0.88);
    coreG.addColorStop(0, '#96c949');
    coreG.addColorStop(0.65, '#4c7e2b');
    coreG.addColorStop(0.92, '#2d571e');
    coreG.addColorStop(1, 'rgba(35, 68, 22, 0)');
    ctx.fillStyle = coreG;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.88, 0, Math.PI * 2);
    ctx.fill();

    // Draw sub-cones from outer rim (i = count-1) inward to sharp apex (i = 0)
    for (let i = count - 1; i >= 0; i--) {
      const t = Math.sqrt((i + 0.35) / count); // 0 at apex, ~1 at rim
      const angle = i * GOLDEN_ANGLE;
      const dist = R * 0.72 * t;
      // Subtle 3D crown elevation offset toward top-left light for sculptural height
      const elev = (1 - t) * R * 0.09;
      const bx = cx + Math.cos(angle) * dist - elev * 0.35;
      const by = cy + Math.sin(angle) * dist - elev * 0.55;

      const subSize = size * (minSubScale + maxExtraScale * t);
      const subR = subSize * 0.5;

      // Soft ambient occlusion shadow under each sub-cone
      ctx.save();
      ctx.translate(bx + subR * 0.12, by + subR * 0.14);
      const ao = ctx.createRadialGradient(0, 0, subR * 0.15, 0, 0, subR * 0.96);
      ao.addColorStop(0, 'rgba(20, 46, 14, 0.52)');
      ao.addColorStop(0.68, 'rgba(22, 50, 15, 0.24)');
      ao.addColorStop(1, 'rgba(22, 50, 15, 0)');
      ctx.fillStyle = ao;
      ctx.beginPath();
      ctx.arc(0, 0, subR * 0.96, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Draw the self-similar child cone rotated outward along its spiral arm
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(angle);
      ctx.drawImage(childSprite, -subR, -subR, subSize, subSize);

      // Directional shading overlay: shaded on bottom-right side, warm sunlit on top-left & apex
      const shadeDot = (Math.cos(angle) * 0.62 + Math.sin(angle) * 0.78) * t;
      if (shadeDot > 0.05) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = `rgba(22, 52, 16, ${Math.min(0.36, shadeDot * 0.38)})`;
        ctx.fillRect(-subR, -subR, subSize, subSize);
      } else if (shadeDot < -0.05 || t < 0.35) {
        const warm = Math.min(0.28, Math.max(0, -shadeDot * 0.22) + (1 - t) * 0.16);
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = `rgba(246, 252, 178, ${warm})`;
        ctx.fillRect(-subR, -subR, subSize, subSize);
      }
      ctx.restore();
    }

    // Crisp luminous crown peak right at the spiral center
    const apexX = cx - R * 0.04;
    const apexY = cy - R * 0.06;
    const apexG = ctx.createRadialGradient(apexX, apexY, 0, apexX, apexY, R * 0.26);
    apexG.addColorStop(0, 'rgba(248, 253, 198, 0.85)');
    apexG.addColorStop(0.5, 'rgba(208, 234, 108, 0.38)');
    apexG.addColorStop(1, 'rgba(140, 196, 62, 0)');
    ctx.fillStyle = apexG;
    ctx.beginPath();
    ctx.arc(apexX, apexY, R * 0.26, 0, Math.PI * 2);
    ctx.fill();

    return c;
  }

  // Generate realistic kitchen backdrop (counter + backsplash tiles + folded linen towel)
  createKitchenBackdrop(width, height, dpr) {
    const c = document.createElement('canvas');
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);

    // 1. Warm light stone kitchen countertop
    const counterGrad = ctx.createLinearGradient(0, 0, width, height);
    counterGrad.addColorStop(0, '#f4ede1');
    counterGrad.addColorStop(0.55, '#ece2d2');
    counterGrad.addColorStop(1, '#dfd2be');
    ctx.fillStyle = counterGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle matte stone mineral flecks
    const speckCount = Math.floor((width * height) / 320);
    for (let i = 0; i < speckCount; i++) {
      const x = KitchenSprites.hash(i * 3.1) * width;
      const y = KitchenSprites.hash(i * 7.3) * height;
      const r = 0.6 + KitchenSprites.hash(i * 11.7) * 1.4;
      const dark = KitchenSprites.hash(i * 5.9) > 0.45;
      ctx.fillStyle = dark ? 'rgba(135, 118, 96, 0.085)' : 'rgba(255, 252, 245, 0.22)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Top glossy cream ceramic kitchen backsplash tiles (~10% height)
    const tileAreaH = Math.max(64, height * 0.105);
    ctx.fillStyle = '#e7dfd2';
    ctx.fillRect(0, 0, width, tileAreaH);

    const tileW = Math.max(92, width * 0.088);
    const tileH = tileAreaH * 0.5;
    const grout = 3;

    for (let row = 0; row < 2; row++) {
      const offsetX = row % 2 === 1 ? -tileW * 0.5 : 0;
      for (let x = offsetX; x < width + tileW; x += tileW) {
        const tx = x + grout * 0.5;
        const ty = row * tileH + grout * 0.5;
        const tw = tileW - grout;
        const th = tileH - grout;

        const tg = ctx.createLinearGradient(tx, ty, tx + tw * 0.2, ty + th);
        tg.addColorStop(0, '#fcfaf5');
        tg.addColorStop(0.5, '#f6f1e8');
        tg.addColorStop(1, '#ece5d8');
        ctx.fillStyle = tg;
        this._roundRect(ctx, tx, ty, tw, th, 3);
        ctx.fill();

        // Top gloss highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.fillRect(tx + 2, ty + 1.5, tw - 4, 2);
      }
    }

    // Shadow lip where backsplash meets kitchen counter
    const lipShadow = ctx.createLinearGradient(0, tileAreaH, 0, tileAreaH + 18);
    lipShadow.addColorStop(0, 'rgba(92, 74, 52, 0.22)');
    lipShadow.addColorStop(0.4, 'rgba(92, 74, 52, 0.08)');
    lipShadow.addColorStop(1, 'rgba(92, 74, 52, 0)');
    ctx.fillStyle = lipShadow;
    ctx.fillRect(0, tileAreaH, width, 18);

    // Subtle silicone caulk highlight along seam
    ctx.strokeStyle = 'rgba(255, 252, 246, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, tileAreaH);
    ctx.lineTo(width, tileAreaH);
    ctx.stroke();

    // 3. Folded sage-and-cream striped linen kitchen towel on the far left
    const towelW = Math.max(76, width * 0.082);
    const towelX = -14;
    const towelY = tileAreaH + height * 0.07;
    const towelH = height * 0.72;

    ctx.save();
    ctx.translate(towelX, towelY);
    ctx.rotate(-0.025);

    // Drop shadow under folded cloth
    ctx.shadowColor = 'rgba(72, 54, 34, 0.18)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 8;

    const clothGrad = ctx.createLinearGradient(0, 0, towelW, 0);
    clothGrad.addColorStop(0, '#f3efe6');
    clothGrad.addColorStop(0.82, '#ebe5d8');
    clothGrad.addColorStop(1, '#dfd7c6');
    ctx.fillStyle = clothGrad;
    this._roundRect(ctx, 0, 0, towelW, towelH, 12);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Clip to cloth for woven stripes & fine linen weave
    ctx.save();
    this._roundRect(ctx, 0, 0, towelW, towelH, 12);
    ctx.clip();

    // Sage green kitchen towel stripes
    ctx.fillStyle = 'rgba(130, 158, 120, 0.28)';
    ctx.fillRect(towelW * 0.56, 0, towelW * 0.14, towelH);
    ctx.fillStyle = 'rgba(130, 158, 120, 0.18)';
    ctx.fillRect(towelW * 0.76, 0, towelW * 0.05, towelH);

    // Horizontal fine linen threads
    ctx.strokeStyle = 'rgba(120, 108, 90, 0.07)';
    ctx.lineWidth = 1;
    for (let y = 3; y < towelH; y += 4.5) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(towelW, y);
      ctx.stroke();
    }
    // Vertical fine linen threads
    for (let x = 3; x < towelW; x += 5) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, towelH);
      ctx.stroke();
    }

    // Stitched hem line near right folded edge
    ctx.strokeStyle = 'rgba(132, 120, 102, 0.3)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(towelW - 9, 8);
    ctx.lineTo(towelW - 9, towelH - 8);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    ctx.restore();

    return c;
  }

  // Generate warm oak butcher-block wooden cutting board
  createCuttingBoard(boardW, boardH, dpr) {
    const pad = 28;
    const c = document.createElement('canvas');
    c.width = Math.round((boardW + pad * 2) * dpr);
    c.height = Math.round((boardH + pad * 2) * dpr);
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);

    const bx = pad;
    const by = pad;
    const radius = Math.min(boardW, boardH) * 0.065;

    // Grounded soft shadow on counter
    ctx.save();
    ctx.shadowColor = 'rgba(68, 48, 24, 0.28)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 9;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#c89b63';
    this._roundRect(ctx, bx, by, boardW, boardH, radius);
    ctx.fill();
    ctx.restore();

    // Lower thickness edge (gives 3D wooden slab depth)
    ctx.fillStyle = '#a47742';
    this._roundRect(ctx, bx + 2, by + 7, boardW, boardH, radius);
    ctx.fill();

    // Clip to top face of cutting board
    ctx.save();
    this._roundRect(ctx, bx, by, boardW, boardH, radius);
    ctx.clip();

    // 6 horizontal glued oak planks with subtle tone variation
    const planks = 6;
    const plankH = boardH / planks;
    const tones = ['#dfb881', '#d7ae74', '#e3bf8a', '#d3a66b', '#deb57d', '#d8ae73'];

    for (let p = 0; p < planks; p++) {
      const py = by + p * plankH;
      const pg = ctx.createLinearGradient(bx, py, bx + boardW, py + plankH);
      pg.addColorStop(0, tones[p]);
      pg.addColorStop(0.5, tones[(p + 2) % planks]);
      pg.addColorStop(1, '#cfa166');
      ctx.fillStyle = pg;
      ctx.fillRect(bx, py, boardW, plankH + 1);

      // Organic wood grain lines along each plank
      const grainLines = 18;
      for (let g = 0; g < grainLines; g++) {
        const seed = p * 41 + g * 13;
        const gyBase = py + (g + 0.5) * (plankH / grainLines);
        const amp = 1.4 + KitchenSprites.hash(seed) * 3.4;
        const freq = 0.004 + KitchenSprites.hash(seed + 1) * 0.006;
        const phase = KitchenSprites.hash(seed + 2) * Math.PI * 2;

        ctx.strokeStyle = g % 3 === 0
          ? 'rgba(136, 90, 42, 0.14)'
          : 'rgba(165, 118, 64, 0.09)';
        ctx.lineWidth = 0.8 + KitchenSprites.hash(seed + 3) * 1.4;
        ctx.beginPath();
        for (let x = bx; x <= bx + boardW; x += 18) {
          const y = gyBase + Math.sin(x * freq + phase) * amp;
          if (x === bx) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Faint plank join line
      if (p > 0) {
        ctx.strokeStyle = 'rgba(122, 82, 38, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx, py);
        ctx.lineTo(bx + boardW, py);
        ctx.stroke();
      }
    }

    // Subtle warm sunlit sheen from top-left
    const sheen = ctx.createRadialGradient(
      bx + boardW * 0.22, by + boardH * 0.18, boardW * 0.05,
      bx + boardW * 0.45, by + boardH * 0.45, boardW * 0.85
    );
    sheen.addColorStop(0, 'rgba(255, 248, 224, 0.24)');
    sheen.addColorStop(0.55, 'rgba(255, 244, 210, 0.04)');
    sheen.addColorStop(1, 'rgba(92, 58, 24, 0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(bx, by, boardW, boardH);

    // Subtle juice groove inset around cutting board perimeter
    const grooveInset = Math.min(boardW, boardH) * 0.042;
    ctx.strokeStyle = 'rgba(126, 84, 38, 0.22)';
    ctx.lineWidth = 2.4;
    this._roundRect(
      ctx,
      bx + grooveInset,
      by + grooveInset,
      boardW - grooveInset * 2,
      boardH - grooveInset * 2,
      radius * 0.72
    );
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 242, 214, 0.26)';
    ctx.lineWidth = 1.2;
    this._roundRect(
      ctx,
      bx + grooveInset + 1.5,
      by + grooveInset + 1.5,
      boardW - grooveInset * 2,
      boardH - grooveInset * 2,
      radius * 0.72
    );
    ctx.stroke();

    ctx.restore();

    // Chamfered top-left light edge highlight
    ctx.strokeStyle = 'rgba(255, 244, 218, 0.5)';
    ctx.lineWidth = 1.6;
    this._roundRect(ctx, bx + 1, by + 1, boardW - 2, boardH - 2, radius);
    ctx.stroke();

    // Rounded thumb-hole handle on left center
    const holeX = bx + boardW * 0.055;
    const holeY = by + boardH * 0.5;
    const holeW = Math.max(14, boardW * 0.025);
    const holeH = Math.max(58, boardH * 0.17);
    ctx.save();
    ctx.fillStyle = '#e7dccb';
    this._roundRect(ctx, holeX - holeW * 0.5, holeY - holeH * 0.5, holeW, holeH, holeW * 0.5);
    ctx.fill();
    // Inner wood thickness shadow inside handle hole
    ctx.strokeStyle = '#9a6e3b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    return { canvas: c, pad };
  }

  // Generate handcrafted speckled stoneware bowl base (water caustics & ripples animate on top!)
  createCeramicBowl(radius, dpr) {
    const pad = 26;
    const size = (radius + pad) * 2;
    const c = document.createElement('canvas');
    c.width = Math.round(size * dpr);
    c.height = Math.round(size * dpr);
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);

    const cx = size * 0.5;
    const cy = size * 0.5;

    // Grounded ceramic drop shadow
    ctx.save();
    ctx.shadowColor = 'rgba(60, 44, 28, 0.27)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 10;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#e8dfd0';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Outer stoneware rim gradient
    const rimG = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    rimG.addColorStop(0, '#fcf8f0');
    rimG.addColorStop(0.55, '#ece4d6');
    rimG.addColorStop(1, '#d3c7b4');
    ctx.fillStyle = rimG;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    // Hand-painted warm indigo ceramic rim band
    const innerR = radius * 0.875;
    ctx.strokeStyle = 'rgba(72, 102, 128, 0.42)';
    ctx.lineWidth = radius * 0.032;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.925, 0, Math.PI * 2);
    ctx.stroke();

    // Concave glazed interior filled with cool clear kitchen water
    const waterG = ctx.createRadialGradient(
      cx + radius * 0.14, cy + radius * 0.16, radius * 0.08,
      cx, cy, innerR
    );
    waterG.addColorStop(0, '#dff1f2');
    waterG.addColorStop(0.62, '#c8e4e8');
    waterG.addColorStop(0.88, '#accfd6');
    waterG.addColorStop(1, '#8fb4be');
    ctx.fillStyle = waterG;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fill();

    // Soft inner ceramic shadow on top-left wall (recessed depth)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.clip();

    const depthShadow = ctx.createRadialGradient(
      cx + radius * 0.16, cy + radius * 0.18, innerR * 0.62,
      cx + radius * 0.08, cy + radius * 0.08, innerR * 1.06
    );
    depthShadow.addColorStop(0, 'rgba(42, 74, 88, 0)');
    depthShadow.addColorStop(0.8, 'rgba(42, 74, 88, 0.14)');
    depthShadow.addColorStop(1, 'rgba(32, 60, 74, 0.34)');
    ctx.fillStyle = depthShadow;
    ctx.fillRect(cx - innerR, cy - innerR, innerR * 2, innerR * 2);

    // Subtle concentric glazed ring on ceramic floor beneath water
    ctx.strokeStyle = 'rgba(72, 106, 128, 0.16)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR * 0.56, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Stoneware iron speckles on the cream rim
    for (let i = 0; i < 65; i++) {
      const a = KitchenSprites.hash(i * 9.1) * Math.PI * 2;
      const rr = innerR + (radius - innerR) * (0.15 + KitchenSprites.hash(i * 4.3) * 0.72);
      const sx = cx + Math.cos(a) * rr;
      const sy = cy + Math.sin(a) * rr;
      ctx.fillStyle = 'rgba(116, 94, 72, 0.28)';
      ctx.beginPath();
      ctx.arc(sx, sy, 0.8 + KitchenSprites.hash(i * 2.7) * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp glazed rim highlight arc on top-left
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.96, Math.PI * 0.85, Math.PI * 1.65);
    ctx.stroke();

    return { canvas: c, size, innerR };
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
}

window.KitchenSprites = KitchenSprites;
window.GOLDEN_ANGLE = GOLDEN_ANGLE;
