(function () {
  'use strict';

  // Jewel-toned translucent pigment palettes (RGB for individual specks & crystals)
  const SPECIES_COLORS = [
    { r: 224, g: 44, b: 92, bright: '#ff7096', deep: '#a31542', crystal: '#e32b5f' },   // 0: Ruby Hibiscus
    { r: 34, g: 124, b: 236, bright: '#6cb8ff', deep: '#164ea8', crystal: '#297be8' },  // 1: Sapphire Butterfly-Pea
    { r: 242, g: 176, b: 28, bright: '#ffe169', deep: '#b87206', crystal: '#f0ab1a' }   // 2: Saffron Lemon Gold
  ];

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function roundedRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  class G06Renderer {
    constructor(canvas, sim) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.sim = sim;

      this.width = 1194;
      this.height = 834;
      this.dpr = 1;
      this.layout = null;

      // Offscreen cached oak table + linen placemat
      this.backdropCanvas = document.createElement('canvas');
      this.backdropCtx = this.backdropCanvas.getContext('2d');

      // Offscreen watercolor density buffer (104x64)
      this.densityCanvas = document.createElement('canvas');
      this.densityCanvas.width = sim.DENS_W;
      this.densityCanvas.height = sim.DENS_H;
      this.densityCtx = this.densityCanvas.getContext('2d');
      this.densityImg = this.densityCtx.createImageData(sim.DENS_W, sim.DENS_H);

      // Interactive visual states managed by main.js
      this.bowlBounce = [0, 0, 0];
      this.draggedCrystal = null; // { species, x, y }
      this.spoon = { x: 0, y: 0, angle: -0.22, active: false, homeX: 0, homeY: 0 };
      this.loupe = { x: 0, y: 0, homeX: 0, homeY: 0, r: 62, active: false, overDish: false };

      // Condensation droplets pre-seeded around glass rim
      this.condensationDrops = [];
      for (let i = 0; i < 64; i++) {
        this.condensationDrops.push({
          side: i % 4,
          t: Math.random(),
          offset: (Math.random() - 0.5) * 9,
          r: 1.3 + Math.random() * 2.8,
          thresh: Math.random() * 0.65
        });
      }

      // Pre-seeded sugar mounds inside each porcelain bowl
      this.bowlGrains = [[], [], []];
      for (let sp = 0; sp < 3; sp++) {
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2 + sp * 0.7;
          const d = (i < 5 ? 0.25 : 0.62) * (0.65 + (i * 37 % 10) * 0.04);
          this.bowlGrains[sp].push({
            dx: Math.cos(a) * d,
            dy: Math.sin(a) * d,
            sz: 0.16 + ((i * 19) % 7) * 0.018,
            rot: (i * 1.1) % Math.PI
          });
        }
      }
    }

    resize(w, h) {
      this.width = Math.max(320, w);
      this.height = Math.max(240, h);
      this.dpr = Math.min(2, window.devicePixelRatio || 1);

      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';

      this._computeLayout();
      this._buildBackdropCache();
    }

    _computeLayout() {
      const W = this.width;
      const H = this.height;
      const isPortrait = H > W * 1.05;

      // Hero glass dish dimensions (generous sunlit playfield)
      const dishW = isPortrait ? W * 0.84 : Math.min(W * 0.62, H * 0.94);
      const dishH = isPortrait ? Math.min(H * 0.48, dishW * 0.68) : Math.min(H * 0.60, dishW * 0.64);
      const dishX = isPortrait ? (W - dishW) * 0.5 : Math.max(W * 0.065, (W - dishW) * 0.34);
      const dishY = isPortrait ? H * 0.14 : Math.max(H * 0.085, (H - dishH) * 0.33);
      const dishRim = Math.max(10, Math.min(18, dishW * 0.021));
      const dishRadius = Math.max(22, Math.min(38, dishH * 0.08));

      const inner = {
        x: dishX + dishRim,
        y: dishY + dishRim,
        w: dishW - dishRim * 2,
        h: dishH - dishRim * 2,
        r: Math.max(14, dishRadius - dishRim * 0.55)
      };

      // Linen placemat framing the glass dish
      const matPadX = Math.max(26, dishW * 0.065);
      const matPadY = Math.max(22, dishH * 0.078);
      const mat = {
        x: dishX - matPadX,
        y: dishY - matPadY,
        w: dishW + matPadX * 2,
        h: dishH + matPadY * 2,
        r: 12
      };

      // 3 Porcelain Sugar Bowls below the dish
      const bowlR = Math.max(30, Math.min(48, Math.min(W * 0.044, H * 0.062)));
      const bowlY = Math.min(H - bowlR - 18, mat.y + mat.h + bowlR + Math.max(14, H * 0.025));
      const bowlCenterX = dishX + dishW * 0.52;
      const bowlGap = Math.min(dishW * 0.28, bowlR * 3.15);
      const bowls = [
        { species: 0, x: bowlCenterX - bowlGap, y: bowlY, r: bowlR },
        { species: 2, x: bowlCenterX, y: bowlY, r: bowlR },
        { species: 1, x: bowlCenterX + bowlGap, y: bowlY, r: bowlR }
      ];

      // Steaming Glass Teapot on upper-right cork coaster
      const rightAreaCenterX = isPortrait
        ? W * 0.80
        : Math.min(W - 95, mat.x + mat.w + (W - (mat.x + mat.w)) * 0.54);
      const teapotR = Math.max(46, Math.min(72, Math.min(W * 0.068, H * 0.095)));
      const teapotHome = {
        x: rightAreaCenterX,
        y: isPortrait ? H * 0.78 : Math.max(teapotR + 34, dishY + dishH * 0.28),
        r: teapotR
      };

      // Silver Teaspoon resting below the teapot on the right
      const spoonHome = {
        x: rightAreaCenterX + teapotR * 0.08,
        y: isPortrait ? H * 0.90 : Math.min(H - 58, dishY + dishH * 0.82),
        len: Math.max(105, Math.min(165, H * 0.20))
      };

      // Brass-rimmed Magnifying Glass resting on bottom-left
      const loupeR = Math.max(42, Math.min(64, Math.min(W * 0.056, H * 0.082)));
      const loupeHome = {
        x: Math.max(loupeR + 26, dishX - matPadX * 0.35 + loupeR * 0.45),
        y: Math.min(H - loupeR - 22, bowlY - 4),
        r: loupeR
      };
      // Keep magnifying glass well clear of the left bowl
      if (loupeHome.x + loupeR + 22 > bowls[0].x - bowlR) {
        loupeHome.x = Math.max(loupeR + 18, bowls[0].x - bowlR - loupeR - 22);
      }

      this.layout = {
        dish: { x: dishX, y: dishY, w: dishW, h: dishH, rim: dishRim, r: dishRadius },
        inner,
        mat,
        bowls,
        teapotHome,
        spoonHome,
        loupeHome
      };

      if (!this.spoon.active) {
        this.spoon.x = spoonHome.x;
        this.spoon.y = spoonHome.y;
      }
      this.spoon.homeX = spoonHome.x;
      this.spoon.homeY = spoonHome.y;

      if (!this.loupe.active && !this.loupe.overDish) {
        this.loupe.x = loupeHome.x;
        this.loupe.y = loupeHome.y;
      }
      this.loupe.homeX = loupeHome.x;
      this.loupe.homeY = loupeHome.y;
      this.loupe.r = loupeR;
    }

    _buildBackdropCache() {
      const W = this.width;
      const H = this.height;
      this.backdropCanvas.width = Math.round(W * this.dpr);
      this.backdropCanvas.height = Math.round(H * this.dpr);
      const ctx = this.backdropCtx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 1. Warm honey-oak wooden dining table planks
      const baseGrad = ctx.createLinearGradient(0, 0, W, H);
      baseGrad.addColorStop(0, '#d8b68c');
      baseGrad.addColorStop(0.45, '#c79f72');
      baseGrad.addColorStop(1, '#ae8356');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, W, H);

      // Horizontal oak planks & natural wood grain
      const plankCount = 7;
      const plankH = H / plankCount;
      for (let p = 0; p < plankCount; p++) {
        const py = p * plankH;
        // Subtle tone shift per plank
        const toneShift = ((p * 37) % 5) - 2;
        ctx.fillStyle = toneShift > 0
          ? `rgba(255, 236, 208, ${toneShift * 0.025})`
          : `rgba(85, 50, 22, ${-toneShift * 0.024})`;
        ctx.fillRect(0, py, W, plankH);

        // Wood grain fibers along each plank
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, py, W, plankH);
        ctx.clip();

        for (let g = 0; g < 26; g++) {
          const gy = py + (g / 26) * plankH;
          const phase = p * 2.3 + g * 0.65;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          for (let x = 0; x <= W; x += 60) {
            const wave = Math.sin(x * 0.0045 + phase) * 5.5 + Math.sin(x * 0.013 + phase * 1.7) * 2;
            ctx.lineTo(x, gy + wave);
          }
          ctx.strokeStyle = g % 3 === 0
            ? 'rgba(104, 64, 30, 0.075)'
            : 'rgba(130, 84, 42, 0.045)';
          ctx.lineWidth = g % 4 === 0 ? 1.6 : 0.9;
          ctx.stroke();
        }
        ctx.restore();

        // Subtle bevel seam between planks
        if (p > 0) {
          ctx.strokeStyle = 'rgba(78, 46, 20, 0.20)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(0, py);
          ctx.lineTo(W, py);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255, 238, 212, 0.14)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, py + 1.4);
          ctx.lineTo(W, py + 1.4);
          ctx.stroke();
        }
      }

      // Soft warm afternoon sunlight glow from upper-left window
      const sunGrad = ctx.createRadialGradient(W * 0.15, H * 0.08, 20, W * 0.35, H * 0.35, W * 0.95);
      sunGrad.addColorStop(0, 'rgba(255, 248, 224, 0.28)');
      sunGrad.addColorStop(0.45, 'rgba(255, 238, 204, 0.08)');
      sunGrad.addColorStop(1, 'rgba(65, 38, 16, 0.16)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, W, H);

      // 2. Woven cream linen placemat under the glass dish
      const mat = this.layout.mat;
      ctx.save();
      ctx.shadowColor = 'rgba(64, 38, 14, 0.24)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetX = 6;
      ctx.shadowOffsetY = 9;
      roundedRectPath(ctx, mat.x, mat.y, mat.w, mat.h, mat.r);
      const matGrad = ctx.createLinearGradient(mat.x, mat.y, mat.x + mat.w, mat.y + mat.h);
      matGrad.addColorStop(0, '#fbf6ec');
      matGrad.addColorStop(0.55, '#f5eee0');
      matGrad.addColorStop(1, '#ebe1ce');
      ctx.fillStyle = matGrad;
      ctx.fill();
      ctx.restore();

      // Linen cross-hatch weave texture
      ctx.save();
      roundedRectPath(ctx, mat.x, mat.y, mat.w, mat.h, mat.r);
      ctx.clip();
      ctx.strokeStyle = 'rgba(166, 144, 114, 0.09)';
      ctx.lineWidth = 1;
      for (let x = mat.x; x < mat.x + mat.w; x += 5) {
        ctx.beginPath();
        ctx.moveTo(x, mat.y);
        ctx.lineTo(x, mat.y + mat.h);
        ctx.stroke();
      }
      for (let y = mat.y; y < mat.y + mat.h; y += 5) {
        ctx.beginPath();
        ctx.moveTo(mat.x, y);
        ctx.lineTo(mat.x + mat.w, y);
        ctx.stroke();
      }
      // Subtle decorative hemstitch border
      ctx.strokeStyle = 'rgba(176, 152, 120, 0.34)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      roundedRectPath(ctx, mat.x + 11, mat.y + 11, mat.w - 22, mat.h - 22, 7);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // 3. Round woven cork coaster under teapot home position
      const tp = this.layout.teapotHome;
      ctx.save();
      ctx.shadowColor = 'rgba(64, 38, 14, 0.25)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetX = 4;
      ctx.shadowOffsetY = 6;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y + 6, tp.r * 0.98, 0, Math.PI * 2);
      const corkGrad = ctx.createRadialGradient(tp.x - 14, tp.y - 8, 6, tp.x, tp.y + 6, tp.r);
      corkGrad.addColorStop(0, '#c89b67');
      corkGrad.addColorStop(0.8, '#ae7e4b');
      corkGrad.addColorStop(1, '#946738');
      ctx.fillStyle = corkGrad;
      ctx.fill();
      ctx.restore();

      // Cork texture speckles
      ctx.save();
      ctx.beginPath();
      ctx.arc(tp.x, tp.y + 6, tp.r * 0.95, 0, Math.PI * 2);
      ctx.clip();
      for (let i = 0; i < 110; i++) {
        const ang = i * 2.39996;
        const dist = Math.sqrt(i / 110) * tp.r * 0.94;
        const cx = tp.x + Math.cos(ang) * dist;
        const cy = tp.y + 6 + Math.sin(ang) * dist;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 54, 22, 0.18)' : 'rgba(245, 218, 178, 0.16)';
        ctx.fillRect(cx, cy, 2.5, 2);
      }
      ctx.restore();

      // 4. Tiny porcelain spoon rest on the right
      const sp = this.layout.spoonHome;
      ctx.save();
      ctx.translate(sp.x, sp.y + sp.len * 0.22);
      ctx.rotate(-0.18);
      ctx.shadowColor = 'rgba(64, 38, 14, 0.2)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 15, 0, 0, Math.PI * 2);
      const restGrad = ctx.createLinearGradient(-22, -12, 22, 12);
      restGrad.addColorStop(0, '#ffffff');
      restGrad.addColorStop(1, '#e3ddd2');
      ctx.fillStyle = restGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 168, 150, 0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // Update the offscreen watercolor density canvas from real Brownian particle densities
    _updateDensityTexture() {
      const sim = this.sim;
      const W = sim.DENS_W;
      const H = sim.DENS_H;
      const data = this.densityImg.data;
      const dR = sim.densR;
      const dB = sim.densB;
      const dG = sim.densG;

      // Beer-Lambert jewel-toned optical transmittance over warm sunlit cream linen
      // Tuned so Red+Blue -> vibrant Royal Amethyst-Violet, Red+Gold -> Sunset Coral,
      // Blue+Gold -> Luminous Emerald, and All-3 -> glowing Rose-Plum Tea!
      for (let i = 0; i < W * H; i++) {
        const rConc = dR[i] * 0.42;
        const bConc = dB[i] * 0.42;
        const gConc = dG[i] * 0.42;
        const total = rConc + bConc + gConc;

        const p = i * 4;
        if (total < 0.008) {
          data[p] = 0;
          data[p + 1] = 0;
          data[p + 2] = 0;
          data[p + 3] = 0;
          continue;
        }

        // Optical absorption per channel (Red, Green, Blue)
        const absR = rConc * 0.06 + bConc * 0.96 + gConc * 0.05;
        const absG = rConc * 1.08 + bConc * 0.36 + gConc * 0.28;
        const absB = rConc * 0.44 + bConc * 0.05 + gConc * 1.25;

        // Luminous transmittance with gentle sunlit floor lift so mixed water always glows like stained glass
        let tr = Math.exp(-absR);
        let tg = Math.exp(-absG);
        let tb = Math.exp(-absB);

        // Soft saturation boost for rich fruit-tea brilliance
        const mean = (tr + tg + tb) / 3;
        tr = Math.min(1, Math.max(0, mean + (tr - mean) * 1.22));
        tg = Math.min(1, Math.max(0, mean + (tg - mean) * 1.22));
        tb = Math.min(1, Math.max(0, mean + (tb - mean) * 1.22));

        // Base linen radiance (250, 244, 232) modulated by transmittance
        data[p] = Math.round(tr * 250);
        data[p + 1] = Math.round(tg * 244);
        data[p + 2] = Math.round(tb * 238);

        // Smooth translucent alpha ramp: clear water stays transparent, concentrated areas become luminous jewel pools
        const alpha = 1 - Math.exp(-total * 1.65);
        data[p + 3] = Math.min(228, Math.round(alpha * 228));
      }

      this.densityCtx.putImageData(this.densityImg, 0, 0);
    }

    render() {
      const ctx = this.ctx;
      const sim = this.sim;
      const L = this.layout;

      for (let i = 0; i < 3; i++) {
        if (this.bowlBounce[i] > 0) this.bowlBounce[i] = Math.max(0, this.bowlBounce[i] - 0.06);
      }

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 1. Draw cached wooden dining table, linen placemat, coaster & spoon rest
      ctx.drawImage(this.backdropCanvas, 0, 0, this.width, this.height);

      // 2. Glass dish outer cast shadow onto linen placemat
      this._drawDishBaseShadow(ctx, L.dish);

      // 3. Inside glass dish (clipped)
      ctx.save();
      roundedRectPath(ctx, L.inner.x, L.inner.y, L.inner.w, L.inner.h, L.inner.r);
      ctx.clip();

      // Subtle clear water glass tint + sunlit water caustics
      this._drawWaterCaustics(ctx, L.inner, sim.time, sim.avgTemp);

      // Macroscopic watercolor density field (directly from Brownian particles!)
      this._updateDensityTexture();
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.densityCanvas, L.inner.x, L.inner.y, L.inner.w, L.inner.h);
      ctx.restore();

      // Thermal shimmer wave during hot pour
      if (sim.thermalWaveAlpha > 0.01) {
        const cx = L.inner.x + L.inner.w * 0.5;
        const cy = L.inner.y + L.inner.h * 0.48;
        const rad = sim.thermalWaveRadius * L.inner.w;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 244, 214, ${sim.thermalWaveAlpha * 0.55})`;
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(1, rad - 8), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${sim.thermalWaveAlpha * 0.35})`;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      // Solid dissolving sugar crystals resting on the dish bottom
      this._drawCrystals(ctx, L.inner);

      // Individual sunlit Brownian particles (microscopic random motion visible!)
      this._drawParticles(ctx, L.inner);

      // Sculpted translucent Crystal Ice Wall down the center
      this._drawIceWall(ctx, L.inner);

      // Melting ice sparkles
      this._drawIceSparkles(ctx, L.inner);

      // Interactive water surface ripples
      this._drawRipples(ctx, L.inner);

      // Subtle glossy water surface specular sweep
      const gloss = ctx.createLinearGradient(L.inner.x, L.inner.y, L.inner.x + L.inner.w * 0.65, L.inner.y + L.inner.h * 0.65);
      gloss.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
      gloss.addColorStop(0.28, 'rgba(255, 255, 255, 0.03)');
      gloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gloss;
      ctx.fillRect(L.inner.x, L.inner.y, L.inner.w, L.inner.h);

      ctx.restore(); // end inner dish clip

      // 4. Thick borosilicate glass dish walls, specular rims & post-pour condensation!
      this._drawGlassDishRim(ctx, L.dish, L.inner, sim.condensation);

      // 5. Rising translucent warm steam from heated dish
      this._drawDishSteam(ctx, L.inner);

      // 6. Porcelain sugar condiment bowls (Ruby, Gold, Sapphire)
      this._drawSugarBowls(ctx, L.bowls);

      // 7. Flying crystals arcing into dish + actively dragged crystal
      this._drawFlyingCrystals(ctx, L.inner);
      if (this.draggedCrystal) {
        this._drawSingleCrystal(ctx, this.draggedCrystal.x, this.draggedCrystal.y, 14, this.draggedCrystal.species, 0.4, 1.0, true);
      }

      // 8. Silver teaspoon (resting or actively stirring)
      this._drawSilverSpoon(ctx);

      // 9. Steaming Glass Teapot (and dramatic hot water pour stream!)
      this._drawGlassTeapot(ctx);

      // 10. Draggable Brass Magnifying Glass (live 3.2x microscopic Brownian lens!)
      this._drawMagnifyingGlass(ctx);

      // 11. Soft warm diagonal window sunlight wash unifying the whole dining table
      this._drawSunbeamOverlay(ctx);
    }

    _drawDishBaseShadow(ctx, dish) {
      ctx.save();
      ctx.shadowColor = 'rgba(56, 42, 24, 0.22)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetX = 8;
      ctx.shadowOffsetY = 12;
      roundedRectPath(ctx, dish.x + 2, dish.y + 2, dish.w - 4, dish.h - 4, dish.r);
      ctx.fillStyle = 'rgba(240, 247, 249, 0.42)';
      ctx.fill();
      ctx.restore();
    }

    _drawWaterCaustics(ctx, inner, t, avgTemp) {
      // Cool crystal tint when cold, faint cozy golden sheen when hot
      ctx.fillStyle = avgTemp < 0.35
        ? 'rgba(232, 246, 252, 0.22)'
        : `rgba(255, 244, 224, ${0.14 + avgTemp * 0.08})`;
      ctx.fillRect(inner.x, inner.y, inner.w, inner.h);

      // Animated soft sunlit water caustic light ribbons on the linen bottom
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 246, 0.28)';
      ctx.lineWidth = 2.4;
      const speed = 0.7 + avgTemp * 1.1;
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        const baseY = inner.y + ((k + 0.5) / 5) * inner.h;
        for (let x = 0; x <= inner.w; x += 28) {
          const nx = x / inner.w;
          const dy = Math.sin(nx * 7.5 + t * speed + k * 1.4) * 14 + Math.cos(nx * 13 - t * speed * 0.8 + k) * 6;
          if (x === 0) ctx.moveTo(inner.x + x, baseY + dy);
          else ctx.lineTo(inner.x + x, baseY + dy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawCrystals(ctx, inner) {
      const crystals = this.sim.crystals;
      for (let i = 0; i < crystals.length; i++) {
        const c = crystals[i];
        const x = inner.x + c.u * inner.w;
        const y = inner.y + c.v * inner.h;
        const radius = 5.5 + 11.5 * Math.sqrt(Math.max(0.05, c.mass));
        this._drawSingleCrystal(ctx, x, y, radius, c.species, c.rot, c.mass, false, c.facets, c.fizz);
      }
    }

    _drawSingleCrystal(ctx, x, y, radius, species, rot, mass, lifted, facets, fizz = 0) {
      const col = SPECIES_COLORS[species] || SPECIES_COLORS[0];
      ctx.save();
      ctx.translate(x, y);

      // Soft tinted shadow
      ctx.fillStyle = lifted ? 'rgba(60, 36, 18, 0.24)' : 'rgba(50, 30, 20, 0.14)';
      ctx.beginPath();
      ctx.ellipse(lifted ? 6 : 2.5, lifted ? 10 : 3.5, radius * 0.95, radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fizzy dissolving aura in hot water
      if (fizz > 0.35 && !lifted) {
        const g = ctx.createRadialGradient(0, 0, radius * 0.4, 0, 0, radius * 2.1);
        g.addColorStop(0, `rgba(${col.r}, ${col.g}, ${col.b}, ${0.32 * fizz})`);
        g.addColorStop(1, `rgba(${col.r}, ${col.g}, ${col.b}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.rotate(rot);

      // Faceted crystalline rock-sugar polygon
      ctx.beginPath();
      if (facets && facets.length) {
        for (let i = 0; i < facets.length; i++) {
          const f = facets[i];
          const px = Math.cos(f.a) * radius * f.r;
          const py = Math.sin(f.a) * radius * f.r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      } else {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const r = radius * (i % 2 === 0 ? 1.02 : 0.85);
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
      }
      ctx.closePath();

      const grad = ctx.createLinearGradient(-radius, -radius, radius, radius);
      grad.addColorStop(0, col.bright);
      grad.addColorStop(0.5, col.crystal);
      grad.addColorStop(1, col.deep);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Inner crystal facet glint
      ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.beginPath();
      ctx.moveTo(-radius * 0.42, -radius * 0.36);
      ctx.lineTo(radius * 0.14, -radius * 0.52);
      ctx.lineTo(radius * 0.05, -radius * 0.08);
      ctx.lineTo(-radius * 0.38, radius * 0.04);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    _drawParticles(ctx, inner) {
      const sim = this.sim;
      const n = sim.pCount;
      const pU = sim.pU;
      const pV = sim.pV;
      const pSp = sim.pSpecies;
      const pRad = sim.pRadius;
      const pPh = sim.pPhase;

      const x0 = inner.x;
      const y0 = inner.y;
      const w = inner.w;
      const h = inner.h;

      // Batch-friendly rendering of sparkling sunlit pigment grains
      // Every single dot is a genuine Brownian particle!
      const fills = [
        'rgba(218, 34, 86, 0.78)',
        'rgba(24, 114, 232, 0.78)',
        'rgba(236, 162, 16, 0.82)'
      ];
      const brightFills = [
        'rgba(255, 165, 192, 0.90)',
        'rgba(160, 214, 255, 0.90)',
        'rgba(255, 234, 138, 0.92)'
      ];

      for (let sp = 0; sp < 3; sp++) {
        ctx.fillStyle = fills[sp];
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          if (pSp[i] !== sp) continue;
          const px = x0 + pU[i] * w;
          const py = y0 + pV[i] * h;
          const r = pRad[i] * 1.45;
          ctx.moveTo(px + r, py);
          ctx.arc(px, py, r, 0, Math.PI * 2);
        }
        ctx.fill();

        // Sunlit twinkling specular flecks (subset that catch the sunbeam!)
        ctx.fillStyle = brightFills[sp];
        ctx.beginPath();
        for (let i = 0; i < n; i += 4) {
          if (pSp[i] !== sp) continue;
          if (Math.sin(pPh[i]) < 0.35) continue;
          const px = x0 + pU[i] * w;
          const py = y0 + pV[i] * h;
          const r = pRad[i] * 0.95;
          ctx.moveTo(px + r, py);
          ctx.arc(px, py, r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }

    _drawIceWall(ctx, inner) {
      const sim = this.sim;
      const segs = sim.ICE_SEGS;
      const thick = sim.iceThickness;
      const cracks = sim.iceCracks;
      const cx = inner.x + inner.w * 0.5;
      const segH = inner.h / segs;

      // Group contiguous alive ice segments so that when the hot pour breaches the middle,
      // the ice wall cleanly splits into top & bottom receding crystalline chunks!
      let j = 0;
      while (j < segs) {
        if (thick[j] <= 0.03) {
          j++;
          continue;
        }
        const start = j;
        while (j < segs && thick[j] > 0.03) j++;
        const end = j - 1;

        const leftPts = [];
        const rightPts = [];
        for (let k = start; k <= end; k++) {
          const y = inner.y + (k + 0.5) * segH;
          const hw = (0.008 + 0.028 * thick[k]) * inner.w;
          const jagL = Math.sin(k * 1.7 + 0.3) * 2.2 * thick[k];
          const jagR = Math.cos(k * 1.5 + 1.1) * 2.2 * thick[k];
          leftPts.push({ x: cx - hw + jagL, y, hw, t: thick[k], c: cracks[k] });
          rightPts.push({ x: cx + hw + jagR, y, hw, t: thick[k], c: cracks[k] });
        }

        const topY = start === 0 ? inner.y : inner.y + start * segH;
        const botY = end === segs - 1 ? inner.y + inner.h : inner.y + (end + 1) * segH;

        ctx.save();
        // Build sculpted crystalline ice block path
        ctx.beginPath();
        ctx.moveTo(leftPts[0].x, topY);
        for (let k = 0; k < leftPts.length; k++) {
          ctx.lineTo(leftPts[k].x, leftPts[k].y);
        }
        ctx.lineTo(leftPts[leftPts.length - 1].x, botY);
        ctx.lineTo(rightPts[rightPts.length - 1].x, botY);
        for (let k = rightPts.length - 1; k >= 0; k--) {
          ctx.lineTo(rightPts[k].x, rightPts[k].y);
        }
        ctx.lineTo(rightPts[0].x, topY);
        ctx.closePath();

        // Soft cool shadow onto dish floor
        ctx.shadowColor = 'rgba(30, 82, 120, 0.24)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetX = 5;
        ctx.shadowOffsetY = 3;

        // Translucent frosted glacier-ice fill
        const iceGrad = ctx.createLinearGradient(cx - 26, 0, cx + 26, 0);
        iceGrad.addColorStop(0, 'rgba(218, 244, 255, 0.88)');
        iceGrad.addColorStop(0.32, 'rgba(246, 252, 255, 0.94)');
        iceGrad.addColorStop(0.68, 'rgba(198, 234, 250, 0.84)');
        iceGrad.addColorStop(1, 'rgba(170, 218, 242, 0.88)');
        ctx.fillStyle = iceGrad;
        ctx.fill();
        ctx.shadowColor = 'transparent';

        // Crisp specular ice edge
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Clip inside ice chunk for internal facets & fracture cracks
        ctx.clip();

        // Diagonal icy facet sheen
        ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
        for (let k = start; k <= end; k += 3) {
          const y = inner.y + k * segH;
          ctx.beginPath();
          ctx.moveTo(cx - 28, y);
          ctx.lineTo(cx + 28, y - 16);
          ctx.lineTo(cx + 28, y - 4);
          ctx.lineTo(cx - 28, y + 12);
          ctx.closePath();
          ctx.fill();
        }

        // Bright sunlit fracture cracks (grow as teapot heats / melts the ice!)
        for (let k = 0; k < leftPts.length; k++) {
          const cr = leftPts[k].c;
          if (cr > 0.08) {
            const py = leftPts[k].y;
            const hw = leftPts[k].hw;
            ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(0.95, cr * 1.1)})`;
            ctx.lineWidth = 1.1 + cr * 0.9;
            ctx.beginPath();
            ctx.moveTo(cx - hw * 0.85, py - 4);
            ctx.lineTo(cx - hw * 0.15, py + 3);
            ctx.lineTo(cx + hw * 0.35, py - 2);
            ctx.lineTo(cx + hw * 0.85, py + 5);
            ctx.stroke();
          }
        }

        // Crisp left sunlit rim highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let k = 0; k < leftPts.length; k++) {
          if (k === 0) ctx.moveTo(leftPts[k].x + 2, leftPts[k].y);
          else ctx.lineTo(leftPts[k].x + 2, leftPts[k].y);
        }
        ctx.stroke();

        ctx.restore();
      }
    }

    _drawIceSparkles(ctx, inner) {
      const list = this.sim.iceSparkles;
      if (!list.length) return;
      ctx.save();
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const x = inner.x + s.u * inner.w;
        const y = inner.y + s.v * inner.h;
        ctx.fillStyle = `rgba(240, 252, 255, ${s.life * 0.95})`;
        ctx.beginPath();
        ctx.arc(x, y, s.size * s.life, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawRipples(ctx, inner) {
      const ripples = this.sim.ripples;
      if (!ripples.length) return;
      ctx.save();
      for (let i = 0; i < ripples.length; i++) {
        const r = ripples[i];
        const x = inner.x + r.u * inner.w;
        const y = inner.y + r.v * inner.h;
        const rad = r.radius * inner.w;

        ctx.strokeStyle = `rgba(255, 255, 255, ${r.alpha * 0.72})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.stroke();

        if (rad > 10) {
          ctx.strokeStyle = `rgba(255, 255, 255, ${r.alpha * 0.28})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, rad * 0.72, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawGlassDishRim(ctx, dish, inner, condensation) {
      ctx.save();

      // Thick translucent borosilicate glass wall ring (evenodd fill)
      ctx.beginPath();
      roundedRectPath(ctx, dish.x, dish.y, dish.w, dish.h, dish.r);
      const ir = inner.r;
      // Draw inner cutout counter-clockwise for evenodd
      ctx.moveTo(inner.x + ir, inner.y);
      ctx.arcTo(inner.x + inner.w, inner.y, inner.x + inner.w, inner.y + inner.h, ir);
      ctx.arcTo(inner.x + inner.w, inner.y + inner.h, inner.x, inner.y + inner.h, ir);
      ctx.arcTo(inner.x, inner.y + inner.h, inner.x, inner.y, ir);
      ctx.arcTo(inner.x, inner.y, inner.x + inner.w, inner.y, ir);
      ctx.closePath();

      const glassGrad = ctx.createLinearGradient(dish.x, dish.y, dish.x + dish.w, dish.y + dish.h);
      glassGrad.addColorStop(0, 'rgba(248, 255, 255, 0.72)');
      glassGrad.addColorStop(0.45, 'rgba(205, 232, 236, 0.45)');
      glassGrad.addColorStop(1, 'rgba(176, 208, 214, 0.58)');
      ctx.fillStyle = glassGrad;
      ctx.fill('evenodd');

      // Outer glass crisp stroke
      roundedRectPath(ctx, dish.x, dish.y, dish.w, dish.h, dish.r);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Outer subtle greenish borosilicate glass refraction line
      roundedRectPath(ctx, dish.x + 2, dish.y + 2, dish.w - 4, dish.h - 4, dish.r - 1);
      ctx.strokeStyle = 'rgba(128, 178, 184, 0.48)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Inner water meniscus edge
      roundedRectPath(ctx, inner.x, inner.y, inner.w, inner.h, inner.r);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Top-left sunlit specular glint along the glass rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(dish.x + dish.r + 16, dish.y + 4);
      ctx.lineTo(dish.x + dish.w * 0.44, dish.y + 4);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(dish.x + 4, dish.y + dish.r + 12);
      ctx.lineTo(dish.x + 4, dish.y + dish.h * 0.38);
      ctx.stroke();

      // Post-pour warm foggy condensation & tiny water beads around the glass rim!
      if (condensation > 0.04) {
        roundedRectPath(ctx, dish.x + 3, dish.y + 3, dish.w - 6, dish.h - 6, dish.r - 2);
        ctx.strokeStyle = `rgba(255, 252, 248, ${condensation * 0.32})`;
        ctx.lineWidth = dish.rim * 0.72;
        ctx.stroke();

        for (let i = 0; i < this.condensationDrops.length; i++) {
          const d = this.condensationDrops[i];
          if (condensation <= d.thresh) continue;
          const a = Math.min(1, (condensation - d.thresh) * 2.2);
          let dx, dy;
          if (d.side === 0) {
            dx = dish.x + dish.r + d.t * (dish.w - dish.r * 2);
            dy = dish.y + dish.rim * 0.5 + d.offset * 0.4;
          } else if (d.side === 1) {
            dx = dish.x + dish.r + d.t * (dish.w - dish.r * 2);
            dy = dish.y + dish.h - dish.rim * 0.5 + d.offset * 0.4;
          } else if (d.side === 2) {
            dx = dish.x + dish.rim * 0.5 + d.offset * 0.4;
            dy = dish.y + dish.r + d.t * (dish.h - dish.r * 2);
          } else {
            dx = dish.x + dish.w - dish.rim * 0.5 + d.offset * 0.4;
            dy = dish.y + dish.r + d.t * (dish.h - dish.r * 2);
          }
          ctx.fillStyle = `rgba(255, 255, 255, ${a * 0.55})`;
          ctx.beginPath();
          ctx.arc(dx, dy, d.r * (0.6 + 0.4 * a), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    _drawDishSteam(ctx, inner) {
      const steam = this.sim.steam;
      ctx.save();
      for (let i = 0; i < steam.length; i++) {
        const st = steam[i];
        if (st.kind !== 'dish') continue;
        const x = inner.x + st.u * inner.w;
        const y = inner.y + st.v * inner.h;
        const fade = Math.sin(st.life * Math.PI);
        const alpha = fade * 0.22;
        if (alpha <= 0.005) continue;

        const g = ctx.createRadialGradient(x, y, 2, x, y, st.size);
        g.addColorStop(0, `rgba(255, 252, 248, ${alpha})`);
        g.addColorStop(0.55, `rgba(255, 250, 245, ${alpha * 0.45})`);
        g.addColorStop(1, 'rgba(255, 250, 245, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, st.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawSugarBowls(ctx, bowls) {
      for (let i = 0; i < bowls.length; i++) {
        const b = bowls[i];
        const col = SPECIES_COLORS[b.species];
        const bounce = 1 + Math.sin(this.bowlBounce[i] * Math.PI) * 0.09;

        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.scale(bounce, bounce);

        // Soft cast shadow onto oak table
        ctx.shadowColor = 'rgba(64, 38, 14, 0.28)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetX = 5;
        ctx.shadowOffsetY = 8;

        // Glazed white porcelain outer rim
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        const outerGrad = ctx.createLinearGradient(-b.r, -b.r, b.r, b.r);
        outerGrad.addColorStop(0, '#ffffff');
        outerGrad.addColorStop(0.55, '#f2ede4');
        outerGrad.addColorStop(1, '#d7cfc2');
        ctx.fillStyle = outerGrad;
        ctx.fill();
        ctx.shadowColor = 'transparent';

        // Ceramic bowl interior concave shading
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 0.80, 0, Math.PI * 2);
        const innerGrad = ctx.createRadialGradient(b.r * 0.16, b.r * 0.18, b.r * 0.1, 0, 0, b.r * 0.84);
        innerGrad.addColorStop(0, '#fdfbf7');
        innerGrad.addColorStop(0.75, '#e6dfd3');
        innerGrad.addColorStop(1, '#cfc5b4');
        ctx.fillStyle = innerGrad;
        ctx.fill();

        // Subtle tinted reflection from sugar pile inside ceramic bowl
        ctx.fillStyle = `rgba(${col.r}, ${col.g}, ${col.b}, 0.12)`;
        ctx.beginPath();
        ctx.arc(0, 0, b.r * 0.72, 0, Math.PI * 2);
        ctx.fill();

        // Mound of glistening colored sugar crystals inside bowl
        const grains = this.bowlGrains[b.species];
        for (let g = 0; g < grains.length; g++) {
          const gr = grains[g];
          this._drawSingleCrystal(
            ctx,
            gr.dx * b.r * 0.65,
            gr.dy * b.r * 0.65,
            b.r * gr.sz,
            b.species,
            gr.rot,
            1,
            false
          );
        }

        // Porcelain rim highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, b.r - 1.5, Math.PI * 0.9, Math.PI * 1.65);
        ctx.stroke();

        ctx.restore();
      }
    }

    _drawFlyingCrystals(ctx, inner) {
      const list = this.sim.flyingCrystals;
      for (let i = 0; i < list.length; i++) {
        const fc = list[i];
        const t = fc.t;
        const endX = inner.x + fc.targetU * inner.w;
        const endY = inner.y + fc.targetV * inner.h;
        const x = fc.startX + (endX - fc.startX) * t;
        const arcLift = Math.sin(t * Math.PI) * 78;
        const y = fc.startY + (endY - fc.startY) * t - arcLift;
        const scale = 1 + Math.sin(t * Math.PI) * 0.32;
        this._drawSingleCrystal(ctx, x, y, 12.5 * scale, fc.species, fc.rot, 1, true);
      }
    }

    _drawSilverSpoon(ctx) {
      const sp = this.spoon;
      const len = this.layout.spoonHome.len;

      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.angle);

      // Shadow
      ctx.shadowColor = 'rgba(54, 34, 16, 0.28)';
      ctx.shadowBlur = sp.active ? 18 : 8;
      ctx.shadowOffsetX = sp.active ? 9 : 4;
      ctx.shadowOffsetY = sp.active ? 14 : 5;

      const metal = ctx.createLinearGradient(-16, -len * 0.5, 16, len * 0.5);
      metal.addColorStop(0, '#f8fafc');
      metal.addColorStop(0.28, '#c5cdd4');
      metal.addColorStop(0.5, '#ffffff');
      metal.addColorStop(0.75, '#9ea8b2');
      metal.addColorStop(1, '#dce2e8');

      // Handle
      ctx.beginPath();
      ctx.moveTo(-3.2, -len * 0.02);
      ctx.lineTo(-5.8, len * 0.44);
      ctx.quadraticCurveTo(0, len * 0.53, 5.8, len * 0.44);
      ctx.lineTo(3.2, -len * 0.02);
      ctx.closePath();
      ctx.fillStyle = metal;
      ctx.fill();

      // Spoon bowl (top tip dips into water when dragging)
      ctx.beginPath();
      ctx.ellipse(0, -len * 0.22, 14.5, 24, 0, 0, Math.PI * 2);
      ctx.fillStyle = metal;
      ctx.fill();

      ctx.shadowColor = 'transparent';

      // Concave bowl reflection
      const bowlGrad = ctx.createRadialGradient(-4, -len * 0.25, 2, 0, -len * 0.22, 20);
      bowlGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      bowlGrad.addColorStop(0.6, 'rgba(155, 166, 178, 0.45)');
      bowlGrad.addColorStop(1, 'rgba(240, 246, 252, 0.85)');
      ctx.fillStyle = bowlGrad;
      ctx.beginPath();
      ctx.ellipse(0, -len * 0.22, 11, 19, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    getTeapotPose() {
      const sim = this.sim;
      const home = this.layout.teapotHome;
      const inner = this.layout.inner;

      // Target hovering pose above the right-center of the dish, spout aimed right at the Ice Wall!
      const pourPosX = inner.x + inner.w * 0.68;
      const pourPosY = inner.y + inner.h * 0.25;
      const pourAngle = -0.82; // Tilted smoothly to pour left-downward

      let x = home.x;
      let y = home.y;
      let angle = 0;
      let lift = 0;

      if (sim.pourState === 'lifting') {
        const k = easeInOutCubic(Math.min(1, sim.pourTimer / 1.1));
        x = home.x + (pourPosX - home.x) * k;
        y = home.y + (pourPosY - home.y) * k - Math.sin(k * Math.PI) * 32;
        angle = pourAngle * k;
        lift = k;
      } else if (sim.pourState === 'pouring') {
        const wobble = Math.sin(sim.pourTimer * 1.9) * 14;
        x = pourPosX;
        y = pourPosY + wobble * 0.55;
        angle = pourAngle - 0.08 * Math.sin(sim.pourTimer * 2.2);
        lift = 1;
      } else if (sim.pourState === 'returning') {
        const k = easeInOutCubic(Math.min(1, sim.pourTimer / 1.2));
        x = pourPosX + (home.x - pourPosX) * k;
        y = pourPosY + (home.y - pourPosY) * k - Math.sin(k * Math.PI) * 26;
        angle = pourAngle * (1 - k);
        lift = 1 - k;
      } else {
        // Playful gentle nudge / simmering anticipation jiggle!
        const nudgeRot = Math.sin(sim.teapotNudge * Math.PI * 3) * 0.14 * sim.teapotNudge;
        const simmerShake = sim.heatProgress > 0.62
          ? Math.sin(sim.time * 28) * 0.015 * ((sim.heatProgress - 0.62) / 0.38)
          : 0;
        angle = nudgeRot + simmerShake;
      }

      const r = home.r;
      // Spout tip in local teapot coords is (-r * 1.18, -r * 0.22)
      const spoutLocalX = -r * 1.18;
      const spoutLocalY = -r * 0.22;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const spoutX = x + spoutLocalX * cos - spoutLocalY * sin;
      const spoutY = y + spoutLocalX * sin + spoutLocalY * cos;

      return { x, y, r, angle, lift, spoutX, spoutY };
    }

    _drawGlassTeapot(ctx) {
      const sim = this.sim;
      const pose = this.getTeapotPose();
      const inner = this.layout.inner;

      // 1. If actively pouring, draw the sparkling parabolic stream of steaming hot water FIRST (beneath spout tip)!
      if (sim.pourState === 'pouring') {
        const targetX = inner.x + (0.5 + Math.sin(sim.pourTimer * 3.1) * 0.022) * inner.w;
        const targetY = inner.y + (0.48 + Math.sin(sim.pourTimer * 1.9) * 0.22) * inner.h;

        ctx.save();
        // Outer luminous hot-water stream
        const ctrlX = (pose.spoutX + targetX) * 0.5 - 26;
        const ctrlY = Math.min(pose.spoutY, targetY) + 18;

        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pose.spoutX, pose.spoutY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, targetX, targetY);
        ctx.strokeStyle = 'rgba(235, 248, 255, 0.72)';
        ctx.lineWidth = 13 + Math.sin(sim.time * 26) * 1.6;
        ctx.stroke();

        // Bright sparkling core stream
        ctx.beginPath();
        ctx.moveTo(pose.spoutX, pose.spoutY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, targetX, targetY);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 5.5;
        ctx.stroke();

        // Frothy impact splash ring on the water/ice surface
        const splashR = 16 + Math.sin(sim.time * 24) * 5;
        const splashGrad = ctx.createRadialGradient(targetX, targetY, 2, targetX, targetY, splashR * 1.9);
        splashGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        splashGrad.addColorStop(0.5, 'rgba(235, 248, 255, 0.55)');
        splashGrad.addColorStop(1, 'rgba(235, 248, 255, 0)');
        ctx.fillStyle = splashGrad;
        ctx.beginPath();
        ctx.arc(targetX, targetY, splashR * 1.9, 0, Math.PI * 2);
        ctx.fill();

        // Tiny flying splash droplets
        for (let i = 0; i < 6; i++) {
          const a = sim.time * 9 + i * 1.05;
          const d = 12 + ((i * 17 + sim.time * 90) % 24);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.beginPath();
          ctx.arc(targetX + Math.cos(a) * d, targetY + Math.sin(a) * d * 0.75 - 4, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. Draw soft steam plumes rising from teapot spout
      ctx.save();
      for (let i = 0; i < sim.steam.length; i++) {
        const st = sim.steam[i];
        if (st.kind !== 'teapot') continue;
        const sx = pose.spoutX + st.x;
        const sy = pose.spoutY + st.y;
        const fade = Math.sin(st.life * Math.PI);
        const alpha = fade * (0.26 + sim.heatProgress * 0.16);
        const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, st.size);
        g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, st.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Draw the Clear Borosilicate Glass Teapot itself!
      const r = pose.r;
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);

      // Soft cast shadow (moves further when lifted!)
      ctx.save();
      ctx.shadowColor = 'rgba(54, 34, 14, 0.26)';
      ctx.shadowBlur = 14 + pose.lift * 24;
      ctx.shadowOffsetX = 6 + pose.lift * 16;
      ctx.shadowOffsetY = 9 + pose.lift * 22;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(240, 248, 252, 0.5)';
      ctx.fill();
      ctx.restore();

      // Curved glass handle on right
      ctx.strokeStyle = 'rgba(220, 238, 244, 0.86)';
      ctx.lineWidth = r * 0.14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(r * 0.72, 0, r * 0.42, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = r * 0.04;
      ctx.beginPath();
      ctx.arc(r * 0.74, -2, r * 0.40, -Math.PI * 0.4, Math.PI * 0.35);
      ctx.stroke();

      // Curved glass spout on left
      ctx.beginPath();
      ctx.moveTo(-r * 0.76, r * 0.12);
      ctx.quadraticCurveTo(-r * 1.12, r * 0.04, -r * 1.22, -r * 0.22);
      ctx.lineTo(-r * 1.08, -r * 0.30);
      ctx.quadraticCurveTo(-r * 0.94, -r * 0.12, -r * 0.72, -r * 0.24);
      ctx.closePath();
      ctx.fillStyle = 'rgba(232, 246, 252, 0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Main spherical glass carafe body
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      const bodyGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.08, 0, 0, r * 0.9);
      bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.78)');
      bodyGrad.addColorStop(0.55, 'rgba(224, 242, 248, 0.56)');
      bodyGrad.addColorStop(1, 'rgba(176, 210, 222, 0.72)');
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      // Inside teapot: warm shimmering water + rising boiling bubbles!
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.clip();

      // Water glow inside pot (warm amber-white hot water radiance!)
      const waterGrad = ctx.createRadialGradient(0, r * 0.15, 4, 0, 0, r * 0.82);
      waterGrad.addColorStop(0, `rgba(255, 246, 224, ${0.42 + sim.heatProgress * 0.24})`);
      waterGrad.addColorStop(0.7, 'rgba(218, 240, 250, 0.45)');
      waterGrad.addColorStop(1, 'rgba(182, 218, 232, 0.55)');
      ctx.fillStyle = waterGrad;
      const fillTop = r * (0.8 - sim.teapotWaterLevel * 1.45);
      ctx.fillRect(-r, fillTop, r * 2, r * 2);

      // Rising boiling bubbles inside glass teapot
      for (let i = 0; i < sim.teapotBubbles.length; i++) {
        const b = sim.teapotBubbles[i];
        const bx = b.x * r * 0.72;
        const by = fillTop + b.y * (r * 0.8 - fillTop + r * 0.2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Outer glass rim highlight
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Round glass lid + knob (gently rattles as heatProgress nears 1!)
      const lidJiggle = sim.pourState === 'idle' && sim.heatProgress > 0.65
        ? Math.sin(sim.time * 36) * 2.4 * ((sim.heatProgress - 0.65) / 0.35)
        : 0;
      ctx.save();
      ctx.translate(lidJiggle * 0.5, lidJiggle * 0.35);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      const lidGrad = ctx.createLinearGradient(-r * 0.35, -r * 0.35, r * 0.35, r * 0.35);
      lidGrad.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
      lidGrad.addColorStop(1, 'rgba(196, 222, 232, 0.72)');
      ctx.fillStyle = lidGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Wooden/glass top knob
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
      const knobGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, r * 0.15);
      knobGrad.addColorStop(0, '#f2d3a8');
      knobGrad.addColorStop(1, '#9c6638');
      ctx.fillStyle = knobGrad;
      ctx.fill();
      ctx.restore();

      // Curved glass specular arc
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, Math.PI * 1.05, Math.PI * 1.48);
      ctx.stroke();

      ctx.restore();
    }

    _drawMagnifyingGlass(ctx) {
      const lp = this.loupe;
      const inner = this.layout.inner;
      const sim = this.sim;
      const r = lp.r;

      // Determine whether lens overlaps the dish
      const overDish =
        lp.x + r * 0.6 > inner.x &&
        lp.x - r * 0.6 < inner.x + inner.w &&
        lp.y + r * 0.6 > inner.y &&
        lp.y - r * 0.6 < inner.y + inner.h;
      lp.overDish = overDish;

      ctx.save();
      ctx.translate(lp.x, lp.y);

      // 1. Turned walnut wood handle (extending bottom-left at ~135 deg)
      ctx.save();
      ctx.rotate(Math.PI * 0.74);
      ctx.shadowColor = 'rgba(54, 34, 14, 0.30)';
      ctx.shadowBlur = lp.active ? 16 : 9;
      ctx.shadowOffsetX = lp.active ? 6 : 3;
      ctx.shadowOffsetY = lp.active ? 10 : 5;

      // Brass collar
      ctx.fillStyle = '#c9a155';
      ctx.fillRect(r - 2, -6, 12, 12);

      // Wooden handle
      const hLen = r * 1.15;
      const hGrad = ctx.createLinearGradient(r + 8, -9, r + 8, 9);
      hGrad.addColorStop(0, '#966134');
      hGrad.addColorStop(0.35, '#bd834d');
      hGrad.addColorStop(1, '#5d3819');
      ctx.beginPath();
      ctx.moveTo(r + 8, -5.5);
      ctx.lineTo(r + hLen, -8.5);
      ctx.arc(r + hLen, 0, 8.5, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.lineTo(r + 8, 5.5);
      ctx.closePath();
      ctx.fillStyle = hGrad;
      ctx.fill();
      ctx.restore();

      // 2. Lens outer cast shadow
      ctx.save();
      ctx.shadowColor = 'rgba(54, 34, 14, 0.28)';
      ctx.shadowBlur = lp.active ? 20 : 11;
      ctx.shadowOffsetX = lp.active ? 8 : 4;
      ctx.shadowOffsetY = lp.active ? 12 : 6;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fill();
      ctx.restore();

      // 3. LIVE 3.2x MICROSCOPIC BROWNIAN MAGNIFICATION INSIDE LENS!
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, 0, Math.PI * 2);
      ctx.clip();

      if (overDish) {
        const zoom = 3.2;
        const centerU = (lp.x - inner.x) / inner.w;
        const centerV = (lp.y - inner.y) / inner.h;

        // Warm magnified sunlit water floor
        ctx.fillStyle = '#f8f2e7';
        ctx.fillRect(-r, -r, r * 2, r * 2);

        // Draw magnified density watercolor background
        const srcX = (centerU - (r / (inner.w * zoom))) * sim.DENS_W;
        const srcY = (centerV - (r / (inner.h * zoom))) * sim.DENS_H;
        const srcW = ((r * 2) / (inner.w * zoom)) * sim.DENS_W;
        const srcH = ((r * 2) / (inner.h * zoom)) * sim.DENS_H;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.densityCanvas, srcX, srcY, srcW, srcH, -r, -r, r * 2, r * 2);

        // Draw magnified Ice Wall edge if lens crosses center u = 0.5!
        const iceSeg = Math.min(sim.ICE_SEGS - 1, Math.max(0, Math.floor(centerV * sim.ICE_SEGS)));
        const iceT = sim.iceThickness[iceSeg];
        if (iceT > 0.04) {
          const iceScreenX = (0.5 - centerU) * inner.w * zoom;
          const iceHalfW = (0.008 + 0.028 * iceT) * inner.w * zoom;
          if (Math.abs(iceScreenX) < r + iceHalfW + 10) {
            ctx.fillStyle = 'rgba(220, 246, 255, 0.84)';
            ctx.fillRect(iceScreenX - iceHalfW, -r, iceHalfW * 2, r * 2);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(iceScreenX - iceHalfW, -r);
            ctx.lineTo(iceScreenX - iceHalfW, r);
            ctx.moveTo(iceScreenX + iceHalfW, -r);
            ctx.lineTo(iceScreenX + iceHalfW, r);
            ctx.stroke();
          }
        }

        // Draw ENLARGED, CRISP individual Brownian particles with subtle jitter motion trails!
        // This lets a 5-year-old literally WATCH random microscopic collisions & thermal dance!
        const n = sim.pCount;
        const pU = sim.pU;
        const pV = sim.pV;
        const pPrevU = sim.pPrevU;
        const pPrevV = sim.pPrevV;
        const pSp = sim.pSpecies;
        const pRad = sim.pRadius;

        const maxDu = (r + 12) / (inner.w * zoom);
        const maxDv = (r + 12) / (inner.h * zoom);

        for (let i = 0; i < n; i++) {
          const du = pU[i] - centerU;
          if (Math.abs(du) > maxDu) continue;
          const dv = pV[i] - centerV;
          if (Math.abs(dv) > maxDv) continue;

          const mx = du * inner.w * zoom;
          const my = dv * inner.h * zoom;
          if (mx * mx + my * my > (r + 8) * (r + 8)) continue;

          const col = SPECIES_COLORS[pSp[i]];
          const pr = pRad[i] * 3.1;

          // Subtle Brownian motion streak (elongated in hot water!)
          const pmx = (pPrevU[i] - centerU) * inner.w * zoom;
          const pmy = (pPrevV[i] - centerV) * inner.h * zoom;
          if (Math.hypot(mx - pmx, my - pmy) > 0.7) {
            ctx.strokeStyle = `rgba(${col.r}, ${col.g}, ${col.b}, 0.36)`;
            ctx.lineWidth = pr * 1.1;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(pmx, pmy);
            ctx.lineTo(mx, my);
            ctx.stroke();
          }

          // Crisp glistening micro-grain sphere
          ctx.fillStyle = `rgba(${col.r}, ${col.g}, ${col.b}, 0.90)`;
          ctx.beginPath();
          ctx.arc(mx, my, pr, 0, Math.PI * 2);
          ctx.fill();

          // Tiny specular glint on each magnified grain
          ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
          ctx.beginPath();
          ctx.arc(mx - pr * 0.3, my - pr * 0.3, pr * 0.36, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Resting on wooden table: subtle bright magnified wood tint
        ctx.fillStyle = 'rgba(255, 248, 232, 0.22)';
        ctx.fillRect(-r, -r, r * 2, r * 2);
      }

      // Subtle curved optical lens edge vignette & glass sheen
      const lensGrad = ctx.createRadialGradient(-r * 0.28, -r * 0.28, r * 0.1, 0, 0, r);
      lensGrad.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
      lensGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.02)');
      lensGrad.addColorStop(1, 'rgba(130, 165, 175, 0.28)');
      ctx.fillStyle = lensGrad;
      ctx.fillRect(-r, -r, r * 2, r * 2);

      // Curved glass crescent highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.76, Math.PI * 1.08, Math.PI * 1.46);
      ctx.stroke();
      ctx.restore();

      // 4. Warm brushed brass bezel ring
      const brassGrad = ctx.createLinearGradient(-r, -r, r, r);
      brassGrad.addColorStop(0, '#f3dca0');
      brassGrad.addColorStop(0.35, '#c99c4a');
      brassGrad.addColorStop(0.7, '#e6c57a');
      brassGrad.addColorStop(1, '#8c6525');
      ctx.strokeStyle = brassGrad;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 252, 236, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 1, Math.PI * 0.9, Math.PI * 1.65);
      ctx.stroke();

      ctx.restore();
    }

    _drawSunbeamOverlay(ctx) {
      const W = this.width;
      const H = this.height;
      ctx.save();
      const grad = ctx.createLinearGradient(0, 0, W * 0.75, H * 0.75);
      grad.addColorStop(0, 'rgba(255, 250, 232, 0.10)');
      grad.addColorStop(0.45, 'rgba(255, 246, 224, 0.03)');
      grad.addColorStop(1, 'rgba(80, 50, 20, 0.05)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  window.G06Renderer = G06Renderer;
})();
