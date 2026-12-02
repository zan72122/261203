// Procedural realistic textures & tactile real-world objects for the sunlit Engawa
window.EngawaTextures = (function () {
  // Deterministic PRNG for consistent organic wood grain & garden details
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Generate warm Japanese cedar (sugi) engawa floorboards offscreen canvas
  function createWoodFloorCanvas(width, height, seed = 42) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.floor(width));
    c.height = Math.max(1, Math.floor(height));
    const ctx = c.getContext('2d');
    const rand = mulberry32(seed);

    // Base warm honey-cedar gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, c.height);
    bgGrad.addColorStop(0, '#c89763');
    bgGrad.addColorStop(0.5, '#d5a670');
    bgGrad.addColorStop(1, '#c7935d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, c.width, c.height);

    // Horizontal planks (typical engawa long cedar boards)
    const plankCount = Math.max(7, Math.round(c.height / 76));
    const plankH = c.height / plankCount;

    for (let i = 0; i < plankCount; i++) {
      const y0 = i * plankH;
      const tone = (rand() - 0.5) * 16;
      const r = Math.min(255, Math.max(0, 210 + tone));
      const g = Math.min(255, Math.max(0, 160 + tone * 0.85));
      const b = Math.min(255, Math.max(0, 105 + tone * 0.65));

      const pGrad = ctx.createLinearGradient(0, y0, 0, y0 + plankH);
      pGrad.addColorStop(0, `rgb(${r + 5}, ${g + 4}, ${b + 2})`);
      pGrad.addColorStop(0.5, `rgb(${r}, ${g}, ${b})`);
      pGrad.addColorStop(1, `rgb(${r - 7}, ${g - 6}, ${b - 4})`);
      ctx.fillStyle = pGrad;
      ctx.fillRect(0, y0, c.width, plankH);

      // Fine organic wood grain streaks
      const grainLines = 24;
      for (let gIdx = 0; gIdx < grainLines; gIdx++) {
        const gy = y0 + (gIdx + rand()) * (plankH / grainLines);
        const alpha = 0.035 + rand() * 0.065;
        ctx.strokeStyle = rand() > 0.35
          ? `rgba(115, 68, 28, ${alpha})`
          : `rgba(255, 228, 185, ${alpha * 0.8})`;
        ctx.lineWidth = 0.7 + rand() * 1.4;
        ctx.beginPath();
        const waveFreq = 0.004 + rand() * 0.007;
        const waveAmp = 1.2 + rand() * 3.5;
        const phase = rand() * Math.PI * 2;
        for (let x = 0; x <= c.width; x += 28) {
          const wy = gy + Math.sin(x * waveFreq + phase) * waveAmp;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }

      // Occasional subtle cedar wood knot
      if (rand() < 0.42) {
        const kx = c.width * (0.12 + rand() * 0.76);
        const ky = y0 + plankH * (0.25 + rand() * 0.5);
        const krx = 12 + rand() * 16;
        const kry = 4 + rand() * 5;
        ctx.save();
        ctx.translate(kx, ky);
        ctx.rotate((rand() - 0.5) * 0.14);
        const kGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, krx);
        kGrad.addColorStop(0, 'rgba(92, 52, 22, 0.38)');
        kGrad.addColorStop(0.55, 'rgba(118, 68, 30, 0.18)');
        kGrad.addColorStop(1, 'rgba(118, 68, 30, 0)');
        ctx.scale(1, kry / krx);
        ctx.fillStyle = kGrad;
        ctx.beginPath();
        ctx.arc(0, 0, krx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Plank seam groove + faint bevel highlight
      ctx.fillStyle = 'rgba(72, 40, 16, 0.38)';
      ctx.fillRect(0, y0, c.width, 1.6);
      ctx.fillStyle = 'rgba(255, 232, 198, 0.24)';
      ctx.fillRect(0, y0 + 1.6, c.width, 1.2);
    }

    // Subtle soft varnish sheen across the engawa
    const sheen = ctx.createLinearGradient(0, 0, c.width * 0.8, c.height);
    sheen.addColorStop(0, 'rgba(255, 245, 220, 0.08)');
    sheen.addColorStop(0.45, 'rgba(255, 244, 214, 0.15)');
    sheen.addColorStop(1, 'rgba(120, 74, 32, 0.08)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, c.width, c.height);

    return c;
  }

  // Generate woven bamboo tray (take-zaru) offscreen canvas
  function createBambooTrayCanvas(radius) {
    const pad = 20;
    const size = Math.ceil((radius + pad) * 2);
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const cx = size / 2;
    const cy = size / 2;

    // Ground contact shadow on wood
    ctx.save();
    ctx.shadowColor = 'rgba(58, 32, 10, 0.36)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = -6;
    ctx.shadowOffsetY = 9;
    ctx.fillStyle = '#cfa464';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Clipped woven bamboo interior
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
    ctx.clip();

    const baseGrad = ctx.createRadialGradient(cx + radius * 0.2, cy - radius * 0.2, radius * 0.1, cx, cy, radius);
    baseGrad.addColorStop(0, '#edd094');
    baseGrad.addColorStop(0.75, '#d5aa62');
    baseGrad.addColorStop(1, '#a97b3c');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

    // Woven bamboo strips
    const step = Math.max(10, radius * 0.125);
    ctx.lineWidth = step * 0.44;
    for (let y = -radius; y <= radius; y += step) {
      for (let x = -radius; x <= radius; x += step) {
        const ix = Math.round((x + radius) / step);
        const iy = Math.round((y + radius) / step);
        const horiz = (ix + iy) % 2 === 0;
        ctx.fillStyle = horiz ? 'rgba(246, 222, 168, 0.55)' : 'rgba(176, 128, 62, 0.42)';
        if (horiz) {
          ctx.fillRect(cx + x - step * 0.48, cy + y - step * 0.24, step * 0.96, step * 0.48);
        } else {
          ctx.fillRect(cx + x - step * 0.24, cy + y - step * 0.48, step * 0.48, step * 0.96);
        }
        ctx.strokeStyle = 'rgba(115, 76, 28, 0.18)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx + x - step * 0.46, cy + y - step * 0.46, step * 0.92, step * 0.92);
      }
    }

    // Concave interior rim shadow
    const innerShadow = ctx.createRadialGradient(cx, cy, radius * 0.62, cx, cy, radius);
    innerShadow.addColorStop(0, 'rgba(90, 52, 16, 0)');
    innerShadow.addColorStop(0.84, 'rgba(90, 52, 16, 0.18)');
    innerShadow.addColorStop(1, 'rgba(65, 34, 8, 0.42)');
    ctx.fillStyle = innerShadow;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();

    // Thick wrapped bamboo rim
    ctx.save();
    ctx.lineWidth = Math.max(7, radius * 0.085);
    const rimGrad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    rimGrad.addColorStop(0, '#f0d599');
    rimGrad.addColorStop(0.5, '#c7974f');
    rimGrad.addColorStop(1, '#9a6b31');
    ctx.strokeStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2);
    ctx.stroke();

    // Rim lashing ties
    ctx.strokeStyle = 'rgba(108, 66, 24, 0.55)';
    ctx.lineWidth = 2;
    const ties = 24;
    for (let i = 0; i < ties; i++) {
      const a = (i / ties) * Math.PI * 2;
      const r1 = radius - 7.5;
      const r2 = radius + 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a + 0.04) * r2, cy + Math.sin(a + 0.04) * r2);
      ctx.stroke();
    }
    ctx.restore();

    return c;
  }

  // Draw upper shoji paper door & wooden rail (shikii)
  function drawShojiEdge(ctx, width, shojiH) {
    // Creamy sunlit washi shoji panels
    const panelH = shojiH * 0.66;
    const washiGrad = ctx.createLinearGradient(0, 0, 0, panelH);
    washiGrad.addColorStop(0, '#f8f2e2');
    washiGrad.addColorStop(1, '#eee3c9');
    ctx.fillStyle = washiGrad;
    ctx.fillRect(0, 0, width, panelH);

    // Subtle warm paper glow & kumiko hinoki wood lattice bars
    const cellW = Math.max(76, width / 14);
    ctx.fillStyle = '#cfa97a';
    for (let x = 0; x < width + cellW; x += cellW) {
      ctx.fillRect(x, 0, 5, panelH);
      ctx.fillStyle = 'rgba(115, 76, 36, 0.2)';
      ctx.fillRect(x + 5, 0, 2, panelH);
      ctx.fillStyle = '#cfa97a';
    }
    ctx.fillRect(0, panelH * 0.48, width, 4.5);

    // Lower shoji wood rail (kamachi)
    const railGrad = ctx.createLinearGradient(0, panelH, 0, shojiH);
    railGrad.addColorStop(0, '#c69966');
    railGrad.addColorStop(0.35, '#b68652');
    railGrad.addColorStop(0.55, '#9d6f3f');
    railGrad.addColorStop(1, '#bc8e5a');
    ctx.fillStyle = railGrad;
    ctx.fillRect(0, panelH, width, shojiH - panelH);

    // Recessed wooden sliding grooves (shikii no mizo)
    ctx.fillStyle = 'rgba(72, 42, 16, 0.45)';
    ctx.fillRect(0, panelH + (shojiH - panelH) * 0.28, width, 3.5);
    ctx.fillRect(0, panelH + (shojiH - panelH) * 0.62, width, 3.5);
    ctx.fillStyle = 'rgba(255, 236, 200, 0.28)';
    ctx.fillRect(0, panelH + (shojiH - panelH) * 0.28 + 3.5, width, 1.2);
    ctx.fillRect(0, panelH + (shojiH - panelH) * 0.62 + 3.5, width, 1.2);

    // Soft cast shadow onto the cedar floor
    const shadow = ctx.createLinearGradient(0, shojiH, 0, shojiH + 22);
    shadow.addColorStop(0, 'rgba(65, 36, 12, 0.26)');
    shadow.addColorStop(1, 'rgba(65, 36, 12, 0)');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, shojiH, width, 22);
  }

  // Draw bottom veranda edge & sunlit Japanese garden (moss, stepping stone, hydrangea)
  function drawGardenEdge(ctx, width, height, gardenY, time) {
    const gh = height - gardenY;

    // Thick outer wooden veranda beam (engamachi)
    const beamH = Math.min(24, gh * 0.22);
    const beamGrad = ctx.createLinearGradient(0, gardenY, 0, gardenY + beamH);
    beamGrad.addColorStop(0, '#d8aa72');
    beamGrad.addColorStop(0.25, '#c18e56');
    beamGrad.addColorStop(0.82, '#996939');
    beamGrad.addColorStop(1, '#714a24');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, gardenY, width, beamH);

    // Sunlight highlight along top edge of beam
    ctx.fillStyle = 'rgba(255, 244, 214, 0.42)';
    ctx.fillRect(0, gardenY, width, 2);

    // Sunlit mossy garden earth & warm gravel below
    const gTop = gardenY + beamH;
    const gardenGrad = ctx.createLinearGradient(0, gTop, 0, height);
    gardenGrad.addColorStop(0, '#4d6c36');
    gardenGrad.addColorStop(0.25, '#688c44');
    gardenGrad.addColorStop(0.75, '#7ba050');
    gardenGrad.addColorStop(1, '#587837');
    ctx.fillStyle = gardenGrad;
    ctx.fillRect(0, gTop, width, height - gTop);

    // Soft sunlit moss mounds
    const mounds = [
      [0.08, 0.55, 110, '#7ea64e'],
      [0.24, 0.72, 130, '#89b256'],
      [0.44, 0.65, 115, '#709644'],
      [0.68, 0.78, 145, '#86af52'],
      [0.88, 0.60, 125, '#769f48']
    ];
    for (const [mx, my, mr, col] of mounds) {
      const gx = width * mx;
      const gy = gTop + (height - gTop) * my;
      const mg = ctx.createRadialGradient(gx, gy - mr * 0.2, mr * 0.1, gx, gy, mr);
      mg.addColorStop(0, col);
      mg.addColorStop(1, 'rgba(85, 122, 48, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.ellipse(gx, gy, mr, mr * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flat river stepping stone (kutsunugi-ishi / tobi-ishi)
    const sx = width * 0.54;
    const sy = gTop + (height - gTop) * 0.56;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.fillStyle = 'rgba(34, 48, 22, 0.35)';
    ctx.beginPath();
    ctx.ellipse(3, 6, 74, 30, -0.05, 0, Math.PI * 2);
    ctx.fill();

    const stGrad = ctx.createLinearGradient(-60, -24, 60, 24);
    stGrad.addColorStop(0, '#cbc9c0');
    stGrad.addColorStop(0.55, '#adaea7');
    stGrad.addColorStop(1, '#84867f');
    ctx.fillStyle = stGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 72, 27, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 252, 240, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(-4, -3, 62, 20, -0.05, Math.PI * 1.05, Math.PI * 1.9);
    ctx.stroke();
    ctx.restore();

    // Gently swaying hydrangea bushes on bottom-left and bottom-right corners
    const sway = Math.sin(time * 1.1) * 4;
    drawGardenHydrangea(ctx, width * 0.12 + sway * 0.5, height - 8, 1.0, time);
    drawGardenHydrangea(ctx, width * 0.89 - sway * 0.6, height - 10, 1.15, time + 1.3);

    // Shadow cast under the engawa beam onto the garden
    const bShadow = ctx.createLinearGradient(0, gTop, 0, gTop + 18);
    bShadow.addColorStop(0, 'rgba(32, 42, 16, 0.45)');
    bShadow.addColorStop(1, 'rgba(32, 42, 16, 0)');
    ctx.fillStyle = bShadow;
    ctx.fillRect(0, gTop, width, 18);
  }

  function drawGardenHydrangea(ctx, x, y, scale, time) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    const sway = Math.sin(time * 1.25) * 0.04;
    ctx.rotate(sway);

    // Lush leaves
    const leaves = [
      [-46, -12, -0.5, 34, 18, '#3f6f33'],
      [40, -14, 0.45, 36, 19, '#487d39'],
      [-22, -32, -0.25, 32, 17, '#538a40'],
      [18, -30, 0.3, 30, 16, '#4c823b']
    ];
    for (const [lx, ly, rot, rx, ry, col] of leaves) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 224, 130, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.7, 0);
      ctx.lineTo(rx * 0.7, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Blue-periwinkle hydrangea flower cluster
    const florets = [
      [-16, -24, '#8db4ee'],
      [2, -30, '#a1c4f7'],
      [18, -22, '#87ace8'],
      [-6, -14, '#7ea3e3'],
      [10, -13, '#9cbdf2']
    ];
    for (const [fx, fy, col] of florets) {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.fillStyle = col;
      for (let p = 0; p < 4; p++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(5.5, 0, 5.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f8f6dc';
      ctx.beginPath();
      ctx.arc(0, 0, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Definitions of our 7 real Japanese engawa treasures
  // Most are deliberately chiral/asymmetric so mirror reflections visibly reverse handedness!
  const TREASURE_TYPES = [
    {
      id: 'marble',
      radius: 21,
      friction: 0.986,
      bounciness: 0.88,
      sound: 'glass',
      causticColor: 'rgba(72, 178, 255, 0.42)'
    },
    {
      id: 'camellia',
      radius: 25,
      friction: 0.935,
      bounciness: 0.42,
      sound: 'flutter',
      causticColor: null
    },
    {
      id: 'crane',
      radius: 24,
      friction: 0.94,
      bounciness: 0.48,
      sound: 'flutter',
      causticColor: null
    },
    {
      id: 'ohajiki',
      radius: 22,
      friction: 0.968,
      bounciness: 0.72,
      sound: 'glass',
      causticColor: 'rgba(56, 232, 206, 0.46)'
    },
    {
      id: 'shell',
      radius: 22,
      friction: 0.955,
      bounciness: 0.56,
      sound: 'wood',
      causticColor: null
    },
    {
      id: 'button',
      radius: 20,
      friction: 0.96,
      bounciness: 0.65,
      sound: 'wood',
      causticColor: null
    },
    {
      id: 'bell',
      radius: 20,
      friction: 0.972,
      bounciness: 0.78,
      sound: 'bell',
      causticColor: 'rgba(255, 224, 118, 0.30)'
    }
  ];

  // Render a single real treasure at (0, 0) in local coords (already translated & rotated by obj.angle)
  // sunBoost increases caustic glow when sunlight intensifies
  function drawTreasure(ctx, typeId, radius, opts = {}) {
    const r = radius;
    const sunBoost = opts.sunBoost || 0;
    const lifted = opts.lifted || 0; // 0..1 when dragged
    const scale = 1 + lifted * 0.14;

    ctx.save();
    ctx.scale(scale, scale);

    // 1. Directional sunlit caustic glow for glass/translucent items
    if (typeId === 'marble' || typeId === 'ohajiki' || typeId === 'bell') {
      const cOffX = r * 0.52;
      const cOffY = -r * 0.48;
      const cRad = r * (1.25 + sunBoost * 0.55);
      const cg = ctx.createRadialGradient(cOffX, cOffY, r * 0.1, cOffX, cOffY, cRad);
      if (typeId === 'marble') {
        cg.addColorStop(0, `rgba(110, 215, 255, ${0.42 + sunBoost * 0.28})`);
        cg.addColorStop(0.55, `rgba(60, 150, 255, ${0.22 + sunBoost * 0.16})`);
        cg.addColorStop(1, 'rgba(60, 150, 255, 0)');
      } else if (typeId === 'ohajiki') {
        cg.addColorStop(0, `rgba(118, 255, 228, ${0.45 + sunBoost * 0.28})`);
        cg.addColorStop(0.55, `rgba(38, 214, 188, ${0.22 + sunBoost * 0.16})`);
        cg.addColorStop(1, 'rgba(38, 214, 188, 0)');
      } else {
        cg.addColorStop(0, `rgba(255, 232, 130, ${0.28 + sunBoost * 0.25})`);
        cg.addColorStop(1, 'rgba(255, 215, 90, 0)');
      }
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cOffX, cOffY, cRad, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Realistic soft contact shadow on the wooden floor
    const shOffX = -3.5 - lifted * 5;
    const shOffY = 4.5 + lifted * 7;
    ctx.fillStyle = `rgba(56, 30, 10, ${0.28 - lifted * 0.08})`;
    ctx.beginPath();
    ctx.ellipse(shOffX, shOffY, r * 0.96, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Draw the specific real treasure
    switch (typeId) {
      case 'marble':
        drawMarble(ctx, r);
        break;
      case 'camellia':
        drawCamellia(ctx, r);
        break;
      case 'crane':
        drawOrigamiCrane(ctx, r);
        break;
      case 'ohajiki':
        drawOhajiki(ctx, r);
        break;
      case 'shell':
        drawSakuraShell(ctx, r);
        break;
      case 'button':
        drawRedButton(ctx, r);
        break;
      case 'bell':
        drawBrassBell(ctx, r);
        break;
    }

    ctx.restore();
  }

  function drawMarble(ctx, r) {
    // Translucent glass sphere
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.32, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#c6f1ff');
    g.addColorStop(0.28, '#4ba8e8');
    g.addColorStop(0.76, '#1a5ea8');
    g.addColorStop(1, '#0e3466');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Asymmetric internal cat's-eye glass ribbon swirl
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
    ctx.clip();

    ctx.strokeStyle = 'rgba(255, 250, 215, 0.82)';
    ctx.lineWidth = r * 0.32;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.72, -r * 0.18);
    ctx.bezierCurveTo(-r * 0.2, -r * 0.65, r * 0.32, r * 0.58, r * 0.72, r * 0.08);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(110, 245, 220, 0.75)';
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.moveTo(-r * 0.64, r * 0.16);
    ctx.bezierCurveTo(-r * 0.15, -r * 0.32, r * 0.25, r * 0.42, r * 0.65, -r * 0.22);
    ctx.stroke();
    ctx.restore();

    // Crisp rim reflection + sunlit specular glint
    ctx.strokeStyle = 'rgba(210, 244, 255, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.36, r * 0.26, r * 0.14, -0.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(180, 238, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(r * 0.35, r * 0.36, r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCamellia(ctx, r) {
    // Asymmetric glossy dark-green camellia leaf sticking out to upper-right
    ctx.save();
    ctx.rotate(-0.55);
    ctx.translate(r * 0.68, -r * 0.22);
    const lg = ctx.createLinearGradient(-r * 0.4, -r * 0.2, r * 0.5, r * 0.2);
    lg.addColorStop(0, '#2a6b31');
    lg.addColorStop(0.6, '#3f8c43');
    lg.addColorStop(1, '#225828');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, 0);
    ctx.quadraticCurveTo(0, -r * 0.44, r * 0.55, -r * 0.05);
    ctx.quadraticCurveTo(0, r * 0.42, -r * 0.42, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(182, 230, 140, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.34, 0);
    ctx.lineTo(r * 0.44, -r * 0.04);
    ctx.stroke();
    ctx.restore();

    // 5 lush crimson outer petals
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 5);
      const pg = ctx.createRadialGradient(r * 0.22, -r * 0.05, r * 0.06, r * 0.38, 0, r * 0.65);
      pg.addColorStop(0, '#f4475a');
      pg.addColorStop(0.65, '#d6243d');
      pg.addColorStop(1, '#9f1328');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(r * 0.42, 0, r * 0.48, r * 0.39, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle silky petal highlight
      ctx.fillStyle = 'rgba(255, 190, 200, 0.24)';
      ctx.beginPath();
      ctx.ellipse(r * 0.46, -r * 0.1, r * 0.24, r * 0.14, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Golden stamen cluster
    ctx.fillStyle = '#f8c93e';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff0a8';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.14, Math.sin(a) * r * 0.14, r * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawOrigamiCrane(ctx, r) {
    // Hand-folded saffron-gold origami paper crane — strongly chiral/asymmetric!
    // Head pointing upper-left, tail lower-right, wings swept
    // Back wing
    ctx.fillStyle = '#e5a324';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.12);
    ctx.lineTo(r * 0.95, -r * 0.56);
    ctx.lineTo(r * 0.28, r * 0.25);
    ctx.closePath();
    ctx.fill();

    // Front wing (bright sunlit side)
    const wg = ctx.createLinearGradient(-r * 0.2, -r * 0.2, r * 0.4, r * 0.9);
    wg.addColorStop(0, '#ffe378');
    wg.addColorStop(0.55, '#f6be37');
    wg.addColorStop(1, '#dd981c');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, r * 0.06);
    ctx.lineTo(r * 0.34, r * 0.96);
    ctx.lineTo(r * 0.42, r * 0.02);
    ctx.closePath();
    ctx.fill();

    // Tail pointing right-bottom
    ctx.fillStyle = '#cf8615';
    ctx.beginPath();
    ctx.moveTo(r * 0.15, -r * 0.05);
    ctx.lineTo(r * 0.94, r * 0.46);
    ctx.lineTo(r * 0.35, r * 0.25);
    ctx.closePath();
    ctx.fill();

    // Neck & crisp folded head pointing left-up (classic chiral marker!)
    ctx.fillStyle = '#f8ca46';
    ctx.beginPath();
    ctx.moveTo(-r * 0.05, r * 0.06);
    ctx.lineTo(-r * 0.76, -r * 0.48);
    ctx.lineTo(-r * 0.98, -r * 0.22); // beak
    ctx.lineTo(-r * 0.62, -r * 0.24);
    ctx.lineTo(-r * 0.18, r * 0.22);
    ctx.closePath();
    ctx.fill();

    // Center body diamond with crisp paper crease lines
    ctx.fillStyle = '#ffdf6b';
    ctx.beginPath();
    ctx.moveTo(-r * 0.25, -r * 0.08);
    ctx.lineTo(r * 0.28, -r * 0.18);
    ctx.lineTo(r * 0.34, r * 0.18);
    ctx.lineTo(-r * 0.14, r * 0.22);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(148, 86, 12, 0.38)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-r * 0.74, -r * 0.46);
    ctx.lineTo(r * 0.88, r * 0.42);
    ctx.moveTo(0, 0);
    ctx.lineTo(r * 0.34, r * 0.94);
    ctx.stroke();
  }

  function drawOhajiki(ctx, r) {
    // Translucent scalloped turquoise glass ohajiki disc
    ctx.save();
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
    g.addColorStop(0, 'rgba(182, 255, 242, 0.88)');
    g.addColorStop(0.55, 'rgba(42, 206, 186, 0.74)');
    g.addColorStop(0.86, 'rgba(18, 152, 146, 0.84)');
    g.addColorStop(1, 'rgba(14, 114, 116, 0.92)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Fluted glass ridges around outer edge (classic Japanese ohajiki texture)
    ctx.strokeStyle = 'rgba(220, 255, 250, 0.45)';
    ctx.lineWidth = 1.5;
    const ribs = 16;
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.64, Math.sin(a) * r * 0.64);
      ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
      ctx.stroke();
    }

    // Concave dimple center + colorful swirl stripe
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
    ctx.stroke();

    // Asymmetric milky-white glass swirl inside
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.lineWidth = r * 0.14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(r * 0.08, -r * 0.05, r * 0.32, 0.2, Math.PI * 1.25);
    ctx.stroke();

    // Crisp glossy highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.38, r * 0.24, r * 0.11, -0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSakuraShell(ctx, r) {
    // Pearlescent sakura-pink curved shell (asymmetric sweeping fan)
    const sg = ctx.createRadialGradient(-r * 0.35, r * 0.15, r * 0.1, 0, 0, r * 1.1);
    sg.addColorStop(0, '#fff4f5');
    sg.addColorStop(0.45, '#f8b9c6');
    sg.addColorStop(0.85, '#e68aa0');
    sg.addColorStop(1, '#c96b83');

    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(-r * 0.76, r * 0.42); // curved hinge beak (asymmetric!)
    ctx.bezierCurveTo(-r * 0.92, -r * 0.46, r * 0.25, -r * 1.05, r * 0.88, -r * 0.22);
    ctx.bezierCurveTo(r * 0.96, r * 0.55, r * 0.15, r * 0.94, -r * 0.76, r * 0.42);
    ctx.closePath();
    ctx.fill();

    // Radiating pearlescent shell ribs from hinge
    ctx.strokeStyle = 'rgba(255, 240, 244, 0.55)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      const a = -0.9 + i * 0.28;
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, r * 0.35);
      ctx.lineTo(-r * 0.65 + Math.cos(a) * r * 1.38, r * 0.35 + Math.sin(a) * r * 1.22);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(176, 86, 108, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.76, r * 0.42);
    ctx.bezierCurveTo(-r * 0.92, -r * 0.46, r * 0.25, -r * 1.05, r * 0.88, -r * 0.22);
    ctx.bezierCurveTo(r * 0.96, r * 0.55, r * 0.15, r * 0.94, -r * 0.76, r * 0.42);
    ctx.stroke();
  }

  function drawRedButton(ctx, r) {
    // Playful curved cream cotton thread peeking out one side (asymmetric!)
    ctx.strokeStyle = '#faf0d6';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 0.18, -r * 0.18);
    ctx.bezierCurveTo(r * 0.85, -r * 0.95, r * 1.22, -r * 0.18, r * 0.74, r * 0.28);
    ctx.stroke();

    // Glossy cherry-red button body
    const bg = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    bg.addColorStop(0, '#ff6a78');
    bg.addColorStop(0.55, '#db243b');
    bg.addColorStop(1, '#921022');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.fill();

    // Raised outer rim bevel
    ctx.strokeStyle = 'rgba(255, 165, 175, 0.55)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
    ctx.stroke();

    // 4 buttonholes + cross-stitched cream thread
    const holeOff = r * 0.24;
    const holes = [
      [-holeOff, -holeOff],
      [holeOff, -holeOff],
      [-holeOff, holeOff],
      [holeOff, holeOff]
    ];
    ctx.fillStyle = '#5c0c18';
    for (const [hx, hy] of holes) {
      ctx.beginPath();
      ctx.arc(hx, hy, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#fbf2da';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(-holeOff, -holeOff);
    ctx.lineTo(holeOff, holeOff);
    ctx.moveTo(holeOff, -holeOff);
    ctx.lineTo(-holeOff, holeOff);
    ctx.stroke();

    // Glossy highlight arc
    ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.38, -r * 0.38, r * 0.22, r * 0.1, -0.75, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBrassBell(ctx, r) {
    // Twisted vermilion silk cord loop on one side (asymmetric!)
    ctx.strokeStyle = '#d93829';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.65, -r * 0.12);
    ctx.bezierCurveTo(-r * 1.25, -r * 0.65, -r * 1.15, r * 0.45, -r * 0.62, r * 0.14);
    ctx.stroke();

    // Brass eyelet loop
    ctx.strokeStyle = '#b68324';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(-r * 0.74, 0, r * 0.18, 0, Math.PI * 2);
    ctx.stroke();

    // Polished golden brass bell sphere (suzu)
    const g = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.08, 0, 0, r * 0.92);
    g.addColorStop(0, '#fff7c4');
    g.addColorStop(0.32, '#f4ca52');
    g.addColorStop(0.76, '#c68d22');
    g.addColorStop(1, '#7a500c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.fill();

    // Center equatorial ridge
    ctx.strokeStyle = 'rgba(130, 82, 12, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.84);
    ctx.lineTo(0, r * 0.84);
    ctx.stroke();

    // Classic dark bell slit + round end-holes on right half
    ctx.strokeStyle = '#3d2505';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r * 0.46, -r * 0.34);
    ctx.quadraticCurveTo(r * 0.66, 0, r * 0.46, r * 0.34);
    ctx.stroke();
    ctx.fillStyle = '#3d2505';
    ctx.beginPath();
    ctx.arc(r * 0.46, -r * 0.34, r * 0.1, 0, Math.PI * 2);
    ctx.arc(r * 0.46, r * 0.34, r * 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Specular glint
    ctx.fillStyle = 'rgba(255, 255, 240, 0.85)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.26, -r * 0.34, r * 0.22, r * 0.11, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    TREASURE_TYPES,
    createWoodFloorCanvas,
    createBambooTrayCanvas,
    drawShojiEdge,
    drawGardenEdge,
    drawTreasure
  };
})();
