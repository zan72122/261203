// High-DPI Sunlit Living Room & Crystal Double-Pendulum Renderer (Zero Text)
(function (global) {
  'use strict';

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRGB(c1, c2, t) {
    const r = Math.round(lerp(c1[0], c2[0], t));
    const g = Math.round(lerp(c1[1], c2[1], t));
    const b = Math.round(lerp(c1[2], c2[2], t));
    return `rgb(${r},${g},${b})`;
  }

  function rgba(rgb, a) {
    return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
  }

  class LivingRoomRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.w = 1200;
      this.h = 800;
      this.dpr = 1;

      // Cached procedural textures for realistic plaster & wood grain
      this.plasterPattern = null;
      this.woodPattern = null;
      this.hitZones = {};

      // Floating sunlit dust motes
      this.motes = [];
      for (let i = 0; i < 42; i++) {
        this.motes.push({
          x: Math.random(),
          y: 0.1 + Math.random() * 0.72,
          r: 1.0 + Math.random() * 2.2,
          vx: 0.004 + Math.random() * 0.01,
          vy: -0.002 + Math.random() * 0.005,
          phase: Math.random() * Math.PI * 2,
        });
      }

      this._buildTextures();
    }

    _buildTextures() {
      // Subtle matte plaster wall noise tile
      const pCan = document.createElement('canvas');
      pCan.width = 128;
      pCan.height = 128;
      const pCtx = pCan.getContext('2d');
      const img = pCtx.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = 235 + Math.floor(Math.random() * 20);
        img.data[i] = n;
        img.data[i + 1] = n - 4;
        img.data[i + 2] = n - 10;
        img.data[i + 3] = 22;
      }
      pCtx.putImageData(img, 0, 0);
      this.plasterPattern = this.ctx.createPattern(pCan, 'repeat');

      // Warm oak wood grain tile
      const wCan = document.createElement('canvas');
      wCan.width = 256;
      wCan.height = 64;
      const wCtx = wCan.getContext('2d');
      wCtx.fillStyle = '#B8895A';
      wCtx.fillRect(0, 0, 256, 64);
      for (let y = 0; y < 64; y += 2) {
        wCtx.strokeStyle = y % 4 === 0 ? 'rgba(92, 58, 28, 0.14)' : 'rgba(245, 218, 182, 0.11)';
        wCtx.lineWidth = 1.2;
        wCtx.beginPath();
        wCtx.moveTo(0, y);
        for (let x = 0; x <= 256; x += 32) {
          wCtx.lineTo(x, y + Math.sin(x * 0.04 + y * 0.25) * 1.6);
        }
        wCtx.stroke();
      }
      this.woodPattern = this.ctx.createPattern(wCan, 'repeat');
    }

    resize(world) {
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.w = global.innerWidth;
      this.h = global.innerHeight;
      this.canvas.width = Math.round(this.w * this.dpr);
      this.canvas.height = Math.round(this.h * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Compute balanced living-room layout
      const pivotX = this.w * 0.52;
      const pivotY = this.h * 0.44;
      const scalePx = Math.min(this.h * 0.172, this.w * 0.132);
      world.setLayout(pivotX, pivotY, scalePx);

      this.hitZones = {
        window: { x: 0, y: this.h * 0.095, w: this.w * 0.245, h: this.h * 0.69 },
        sofa: { x: this.w * 0.04, y: this.h * 0.62, w: this.w * 0.30, h: this.h * 0.25 },
        mug: { x: this.w * 0.555, y: this.h * 0.72, w: this.w * 0.075, h: this.h * 0.09 },
        plant: { x: this.w * 0.77, y: this.h * 0.43, w: this.w * 0.20, h: this.h * 0.45 },
        perch: {
          x: pivotX + scalePx * 0.85,
          y: pivotY - scalePx * 1.48,
          r: scalePx * 0.65,
        },
        pendulum: {
          x: pivotX,
          y: pivotY,
          r: scalePx * 2.15,
        },
      };
    }

    render(world, dt) {
      const ctx = this.ctx;
      const w = this.w;
      const h = this.h;
      const g = world.sunGold; // 0 = calm afternoon, 1 = golden hour symphony

      ctx.clearRect(0, 0, w, h);

      // 1. Living Room Back Wall & Soft Afternoon -> Golden Hour Lighting
      this._drawWallAndFloor(ctx, w, h, g);

      // 2. Left Sunlit Terrace Window & Outdoors
      this._drawWindow(ctx, w, h, world, g);

      // 2b. Sheer Animated Curtains (positioned authentically behind the sofa!)
      this._drawCurtains(ctx, w, h, world, g);

      // 3. Soft Diagonal Sunbeam Shafts on Wall & Floor (behind sculpture)
      this._drawWallSunbeams(ctx, w, h, world, g);

      // 4. Minimalist Wooden Wall Clock (zero numbers, brass dots only)
      this._drawWallClock(ctx, w, h, world, g);

      // 5. Ceiling Beam, Brass Pulleys, Braided Cord & Descending Counterweight
      this._drawCeilingBeamAndPulleySystem(ctx, w, h, world, g);

      // 6. Sunlit Caustic Prism Light Ribbons projected onto the plaster wall!
      this._drawCausticTrails(ctx, world, g);

      // 7. Central Wall Medallion, Rotating Brass Ratchet Gear & Wooden Stopper Arm
      this._drawPendulumMountAndStopper(ctx, world, g);

      // 8. Articulated Double-Pendulum Arms & Faceted Crystal Prisms (with real wall drop shadows)
      this._drawDoublePendulums(ctx, world, g);

      // 9. Sparkling Prism Light Flecks & Touch Ripples
      this._drawSparklesAndRipples(ctx, world);

      // 10. Foreground Living Room Furniture (Sofa, Woven Rug, Oak Coffee Table, Ceramic Mug, Potted Plant)
      this._drawRugAndFurniture(ctx, w, h, world, g);

      // 11. Real Refracted Suncatcher Rainbow Spots dancing across the golden-hour living room!
      if (g > 0.05) {
        this._drawRoomRainbowSpots(ctx, w, h, world, g);
      }

      // 12. Atmospheric Sunbeam Dust Motes & Subtle Golden Rim Glow
      this._drawDustMotes(ctx, w, h, world, g, dt);

      // 13. Gentle Zero-Text Idle Invitation Shimmer before first touch
      if (!world.hasInteracted && world.idleTime > 3.2 && world.phase === 'calm') {
        this._drawIdleShimmer(ctx, world);
      }
    }

    _drawWallAndFloor(ctx, w, h, g) {
      const floorY = h * 0.785;

      // Plaster wall gradient: warm cream afternoon -> rich warm amber-peach golden hour
      const wallGrad = ctx.createLinearGradient(0, 0, w * 0.9, floorY);
      wallGrad.addColorStop(0, lerpRGB([246, 240, 229], [250, 226, 188], g));
      wallGrad.addColorStop(0.55, lerpRGB([236, 228, 214], [229, 198, 158], g));
      wallGrad.addColorStop(1, lerpRGB([221, 211, 196], [194, 160, 128], g));
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, w, floorY);

      // Subtle plaster grain
      if (this.plasterPattern) {
        ctx.fillStyle = this.plasterPattern;
        ctx.fillRect(0, 0, w, floorY);
      }

      // Soft ambient occlusion near ceiling & right corner
      const cornerAO = ctx.createRadialGradient(w * 0.42, h * 0.42, h * 0.12, w * 0.5, h * 0.45, w * 0.72);
      cornerAO.addColorStop(0, 'rgba(255,255,255,0)');
      cornerAO.addColorStop(1, `rgba(74, 48, 26, ${lerp(0.11, 0.24, g)})`);
      ctx.fillStyle = cornerAO;
      ctx.fillRect(0, 0, w, floorY);

      // Baseboard trim
      ctx.fillStyle = lerpRGB([232, 222, 206], [216, 194, 166], g);
      ctx.fillRect(0, floorY - h * 0.022, w, h * 0.022);
      ctx.fillStyle = 'rgba(100, 74, 48, 0.18)';
      ctx.fillRect(0, floorY - h * 0.022, w, 1.5);

      // Hardwood oak floor
      const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
      floorGrad.addColorStop(0, lerpRGB([194, 156, 114], [198, 146, 94], g));
      floorGrad.addColorStop(1, lerpRGB([160, 122, 84], [156, 108, 66], g));
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, floorY, w, h - floorY);

      // Subtle oak floorboard plank lines with gentle perspective
      ctx.strokeStyle = 'rgba(88, 56, 28, 0.16)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 5; i++) {
        const y = floorY + Math.pow(i / 5, 1.25) * (h - floorY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      for (let i = -2; i <= 9; i++) {
        const topX = (i / 8) * w;
        const botX = w * 0.5 + (topX - w * 0.5) * 1.42;
        ctx.beginPath();
        ctx.moveTo(topX, floorY);
        ctx.lineTo(botX, h);
        ctx.stroke();
      }
    }

    _drawWindow(ctx, w, h, world, g) {
      const winX = 0;
      const winY = h * 0.11;
      const winW = w * 0.22;
      const winH = h * 0.675;

      // Exterior sky through terrace glass: soft sky blue -> radiant golden-hour sunset
      const skyGrad = ctx.createLinearGradient(winX, winY, winX + winW, winY + winH);
      skyGrad.addColorStop(0, lerpRGB([165, 210, 236], [255, 182, 108], g));
      skyGrad.addColorStop(0.55, lerpRGB([218, 238, 246], [255, 214, 142], g));
      skyGrad.addColorStop(1, lerpRGB([242, 246, 235], [255, 235, 178], g));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(winX, winY, winW, winH);

      // Glowing golden afternoon sun orb visible outside when curtain opens
      if (g > 0.05) {
        const sunX = winW * 0.42;
        const sunY = winY + winH * 0.26;
        const sunHalo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, winW * 0.9);
        sunHalo.addColorStop(0, `rgba(255, 252, 228, ${g * 0.92})`);
        sunHalo.addColorStop(0.28, `rgba(255, 215, 128, ${g * 0.55})`);
        sunHalo.addColorStop(1, 'rgba(255, 190, 95, 0)');
        ctx.fillStyle = sunHalo;
        ctx.fillRect(winX, winY, winW, winH);
      }

      // Soft distant garden tree canopy outside the window (swaying slightly in breeze)
      ctx.save();
      ctx.beginPath();
      ctx.rect(winX, winY, winW, winH);
      ctx.clip();
      const sway = Math.sin(world.elapsed * 1.1) * 4 + world.breeze * 3;
      ctx.fillStyle = lerpRGB([152, 186, 140], [186, 168, 104], g);
      ctx.beginPath();
      ctx.arc(winW * 0.22 + sway * 0.5, winY + winH * 0.72, winW * 0.42, 0, Math.PI * 2);
      ctx.arc(winW * 0.74 + sway * 0.8, winY + winH * 0.64, winW * 0.36, 0, Math.PI * 2);
      ctx.arc(winW * 0.48 + sway * 0.6, winY + winH * 0.85, winW * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Natural oak window frame & glass mullions
      const frameColor = lerpRGB([188, 148, 106], [176, 126, 78], g);
      ctx.strokeStyle = frameColor;
      ctx.lineWidth = Math.max(8, w * 0.0085);
      ctx.strokeRect(winX - 4, winY, winW + 4, winH);

      // Inner mullions
      ctx.lineWidth = Math.max(4, w * 0.0042);
      ctx.beginPath();
      ctx.moveTo(winW * 0.5, winY);
      ctx.lineTo(winW * 0.5, winY + winH);
      ctx.moveTo(winX, winY + winH * 0.38);
      ctx.lineTo(winW, winY + winH * 0.38);
      ctx.moveTo(winX, winY + winH * 0.72);
      ctx.lineTo(winW, winY + winH * 0.72);
      ctx.stroke();

      // Subtle window sill & frame shadow on wall
      ctx.fillStyle = 'rgba(72, 46, 22, 0.14)';
      ctx.fillRect(winW + 4, winY, 8, winH);
    }

    _drawWallSunbeams(ctx, w, h, world, g) {
      const floorY = h * 0.785;
      const open = world.curtainOpen; // 0.14 -> 1.0

      ctx.save();
      // Main diagonal sunbeam sheet pouring from the window across the sunlit wall
      const beamAlpha = lerp(0.08, 0.34, g) * (0.4 + 0.6 * open);
      const beamGrad = ctx.createLinearGradient(w * 0.15, h * 0.12, w * 0.82, floorY);
      beamGrad.addColorStop(0, `rgba(255, ${Math.round(lerp(248, 224, g))}, ${Math.round(lerp(220, 145, g))}, ${beamAlpha})`);
      beamGrad.addColorStop(0.65, `rgba(255, ${Math.round(lerp(244, 210, g))}, ${Math.round(lerp(210, 125, g))}, ${beamAlpha * 0.52})`);
      beamGrad.addColorStop(1, 'rgba(255, 215, 130, 0)');

      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.12, h * 0.11);
      ctx.lineTo(w * (0.24 + open * 0.28), h * 0.11);
      ctx.lineTo(w * (0.64 + open * 0.30), floorY);
      ctx.lineTo(w * 0.22, floorY);
      ctx.closePath();
      ctx.fill();

      // Distinct crisp golden window-pane light patches cast across wall & hardwood floor in Golden Hour!
      if (g > 0.04) {
        const patchAlpha = g * 0.22 * open;
        ctx.fillStyle = `rgba(255, 232, 162, ${patchAlpha})`;
        for (let i = 0; i < 3; i++) {
          const y0 = h * (0.14 + i * 0.21);
          const y1 = y0 + h * 0.17;
          ctx.beginPath();
          ctx.moveTo(w * 0.22, y0);
          ctx.lineTo(w * 0.74, y0 + h * 0.16);
          ctx.lineTo(w * 0.70, y1 + h * 0.16);
          ctx.lineTo(w * 0.22, y1);
          ctx.closePath();
          ctx.fill();
        }

        // Bright warm sunlight pool on the hardwood floor
        const floorSun = ctx.createLinearGradient(w * 0.18, floorY, w * 0.76, h);
        floorSun.addColorStop(0, `rgba(255, 226, 146, ${g * 0.36})`);
        floorSun.addColorStop(1, 'rgba(255, 212, 118, 0)');
        ctx.fillStyle = floorSun;
        ctx.beginPath();
        ctx.moveTo(w * 0.22, floorY);
        ctx.lineTo(w * 0.76, floorY);
        ctx.lineTo(w * 0.92, h);
        ctx.lineTo(w * 0.32, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawWallClock(ctx, w, h, world, g) {
      const cx = w * 0.86;
      const cy = h * 0.24;
      const r = Math.min(w, h) * 0.056;

      ctx.save();
      // Drop shadow on wall
      ctx.fillStyle = `rgba(70, 46, 24, ${lerp(0.14, 0.22, g)})`;
      ctx.beginPath();
      ctx.arc(cx + 5, cy + 7, r + 3, 0, Math.PI * 2);
      ctx.fill();

      // Turned oak rim
      ctx.fillStyle = lerpRGB([176, 134, 90], [168, 118, 70], g);
      ctx.beginPath();
      ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
      ctx.fill();

      // Cream dial face (NO numbers — brass dots only!)
      ctx.fillStyle = lerpRGB([252, 248, 240], [255, 240, 214], g);
      ctx.beginPath();
      ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
      ctx.fill();

      // 12 brass hour dots (zero text!)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const dotR = i % 3 === 0 ? r * 0.068 : r * 0.04;
        ctx.fillStyle = i % 3 === 0 ? '#A67C46' : '#C8A572';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * (r * 0.78), cy + Math.sin(a) * (r * 0.78), dotR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Afternoon time hands (~3:20 -> gently advancing toward sunset!)
      const secAngle = (world.clockTickPhase / 60) * Math.PI * 2 - Math.PI / 2;
      const minAngle = ((20 + world.clockTickPhase / 60) / 60) * Math.PI * 2 - Math.PI / 2;
      const hrAngle = ((3.35 + g * 1.4) / 12) * Math.PI * 2 - Math.PI / 2;

      ctx.lineCap = 'round';
      // Hour hand
      ctx.strokeStyle = '#5C432A';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(hrAngle) * r * 0.46, cy + Math.sin(hrAngle) * r * 0.46);
      ctx.stroke();

      // Minute hand
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(minAngle) * r * 0.66, cy + Math.sin(minAngle) * r * 0.66);
      ctx.stroke();

      // Thin brass second hand
      ctx.strokeStyle = '#C97F36';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(secAngle) * r * 0.72, cy + Math.sin(secAngle) * r * 0.72);
      ctx.stroke();

      // Center pin
      ctx.fillStyle = '#B88948';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawCeilingBeamAndPulleySystem(ctx, w, h, world, g) {
      const beamTop = h * 0.036;
      const beamH = h * 0.056;
      const beamBot = beamTop + beamH;

      // Ceiling strip above beam
      ctx.fillStyle = lerpRGB([242, 236, 226], [244, 224, 194], g);
      ctx.fillRect(0, 0, w, beamTop);

      // Solid oak ceiling beam
      ctx.save();
      ctx.fillStyle = lerpRGB([170, 126, 84], [156, 108, 66], g);
      ctx.fillRect(0, beamTop, w, beamH);
      if (this.woodPattern) {
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = this.woodPattern;
        ctx.fillRect(0, beamTop, w, beamH);
        ctx.globalAlpha = 1;
      }
      // Beam bottom shadow on wall
      const bShadow = ctx.createLinearGradient(0, beamBot, 0, beamBot + 16);
      bShadow.addColorStop(0, 'rgba(66, 42, 20, 0.24)');
      bShadow.addColorStop(1, 'rgba(66, 42, 20, 0)');
      ctx.fillStyle = bShadow;
      ctx.fillRect(0, beamBot, w, 16);
      ctx.restore();

      // --- Real Physical Braided Cord, Brass Pulleys & Descending Counterweight ---
      // Connects: Counterweight (left-of-center) -> Left Ceiling Pulley -> Center Pulley -> Pivot Ratchet
      // AND Center Pulley -> Right Ceiling Pulley -> Wooden Stopper Latch Peg -> Curtain Sash!
      const px = world.pivotX;
      const py = world.pivotY;
      const scale = world.scalePx;

      const pulleyY = beamBot + 8;
      const leftPulleyX = w * 0.30;
      const centerPulleyX = px;
      const rightPulleyX = px + scale * 1.02;
      const curtainPulleyX = w * 0.215;

      // Stopper latch peg anchor
      const pegBaseX = px + scale * 1.02;
      const pegBaseY = py - scale * 1.60;
      const pegPull = world.latchProgress; // 0 -> 1 slides peg up toward ceiling pulley!
      const pegY = pegBaseY - pegPull * 22 - world.stopperAngle * 14;

      // Descending brass counterweight (moves smoothly down as latchProgress advances!)
      const cwX = leftPulleyX;
      const cwY = lerp(beamBot + h * 0.09, beamBot + h * 0.38, world.latchProgress);

      ctx.save();
      // Braided natural cotton cord
      ctx.strokeStyle = lerpRGB([224, 210, 184], [244, 224, 182], g);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Cord shadow
      ctx.save();
      ctx.strokeStyle = 'rgba(72, 48, 24, 0.16)';
      ctx.beginPath();
      ctx.moveTo(cwX + 4, cwY + 4);
      ctx.lineTo(leftPulleyX + 4, pulleyY + 4);
      ctx.lineTo(rightPulleyX + 4, pulleyY + 4);
      ctx.lineTo(pegBaseX + 4, pegY + 4);
      ctx.moveTo(centerPulleyX + 4, pulleyY + 4);
      ctx.lineTo(px + 4, py - 18 + 4);
      ctx.stroke();
      ctx.restore();

      // Main cord paths
      ctx.beginPath();
      // Counterweight up to left pulley -> across beam -> right pulley -> down to latch peg
      ctx.moveTo(cwX, cwY);
      ctx.lineTo(leftPulleyX, pulleyY);
      ctx.lineTo(rightPulleyX, pulleyY);
      ctx.lineTo(pegBaseX, pegY);
      // Center pulley down to pivot brass ratchet
      ctx.moveTo(centerPulleyX, pulleyY);
      ctx.lineTo(px, py - 20);
      // Curtain release sash from left pulley to curtain rod edge
      ctx.moveTo(leftPulleyX, pulleyY);
      ctx.lineTo(curtainPulleyX, pulleyY);
      ctx.lineTo(curtainPulleyX, h * 0.14);
      ctx.stroke();

      // Draw brass pulleys along the ceiling beam
      const pulleys = [curtainPulleyX, leftPulleyX, centerPulleyX, rightPulleyX];
      for (const plx of pulleys) {
        // Bracket
        ctx.fillStyle = '#8F6A38';
        ctx.fillRect(plx - 3, beamBot - 2, 6, 11);
        // Brass wheel
        ctx.fillStyle = '#D6AE68';
        ctx.strokeStyle = '#7E5A28';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(plx, pulleyY, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Rotating spoke showing motion
        ctx.strokeStyle = '#6E4C1E';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(plx - Math.cos(world.ratchetAngle) * 5.5, pulleyY - Math.sin(world.ratchetAngle) * 5.5);
        ctx.lineTo(plx + Math.cos(world.ratchetAngle) * 5.5, pulleyY + Math.sin(world.ratchetAngle) * 5.5);
        ctx.stroke();
      }

      // Draw turned brass counterweight cylinder + warm cream tassel
      ctx.save();
      // Shadow
      ctx.fillStyle = 'rgba(72, 48, 24, 0.16)';
      ctx.beginPath();
      ctx.roundRect(cwX - 8 + 5, cwY + 4, 16, 36, 5);
      ctx.fill();

      const cwGrad = ctx.createLinearGradient(cwX - 9, cwY, cwX + 9, cwY);
      cwGrad.addColorStop(0, '#A5793B');
      cwGrad.addColorStop(0.38, '#F2D28E');
      cwGrad.addColorStop(0.75, '#C4954E');
      cwGrad.addColorStop(1, '#855E2A');
      ctx.fillStyle = cwGrad;
      ctx.beginPath();
      ctx.roundRect(cwX - 8.5, cwY, 17, 36, 5);
      ctx.fill();

      // Top brass loop
      ctx.strokeStyle = '#9C7238';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cwX, cwY - 2, 4, 0, Math.PI * 2);
      ctx.stroke();

      // Glowing tiny progress bead on the top cord traveling toward the latch!
      const beadX = lerp(leftPulleyX + 18, rightPulleyX - 18, world.latchProgress);
      ctx.fillStyle = world.phase === 'symphony' ? '#FFE078' : '#E87356';
      ctx.beginPath();
      ctx.arc(beadX, pulleyY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.arc(beadX - 1.5, pulleyY - 1.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    _drawCausticTrails(ctx, world, g) {
      const maxAge = world.phase === 'symphony' ? 3.1 : 2.8;
      const brightnessBoost = lerp(1.0, 1.45, g);

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Batch consecutive segments into smooth quadratic-curve bands so there are ZERO bead dots!
      const BANDS = 10;

      for (const p of world.pendulums) {
        const pts = p.trail;
        const n = pts.length;
        if (n < 4) continue;

        const rgb = p.spec.rgb;
        const baseW = world.phase === 'symphony' ? 5.6 : 8.4;

        for (let b = 0; b < BANDS; b++) {
          const iStart = Math.floor((b / BANDS) * (n - 2));
          const iEnd = Math.min(n - 1, Math.floor(((b + 1) / BANDS) * (n - 1)) + 1);
          if (iEnd - iStart < 1) continue;

          const midPt = pts[Math.floor((iStart + iEnd) * 0.5)];
          const life = Math.max(0, 1 - midPt.age / maxAge);
          if (life <= 0.02) continue;

          const speedFactor = Math.min(1, 0.42 + midPt.speed * 0.055);
          const alpha = Math.pow(life, 1.4) * speedFactor * (world.phase === 'symphony' ? 0.58 : 0.66) * brightnessBoost;
          const width = baseW * Math.pow(life, 0.8) + Math.min(3.5, midPt.speed * 0.14);

          // Build one continuous silky quadratic spline path for this band
          const buildPath = () => {
            ctx.beginPath();
            const p0 = pts[iStart];
            const p1 = pts[iStart + 1];
            ctx.moveTo((p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5);
            for (let i = iStart + 1; i < iEnd; i++) {
              const cur = pts[i];
              const nxt = pts[i + 1];
              const mx = (cur.x + nxt.x) * 0.5;
              const my = (cur.y + nxt.y) * 0.5;
              ctx.quadraticCurveTo(cur.x, cur.y, mx, my);
            }
            if (iEnd === n - 1) {
              ctx.lineTo(pts[n - 1].x, pts[n - 1].y);
            }
          };

          // 1. Soft diffused prism halo on plaster wall
          buildPath();
          ctx.strokeStyle = rgba(rgb, Math.min(0.42, alpha * 0.36));
          ctx.lineWidth = width * 2.1;
          ctx.stroke();

          // 2. Crisp vibrant sunlit caustic core
          buildPath();
          ctx.strokeStyle = rgba(rgb, Math.min(0.92, alpha));
          ctx.lineWidth = width * 0.68;
          ctx.stroke();

          // 3. Bright sunlit white-gold center glint on freshest bands
          if (life > 0.55) {
            buildPath();
            ctx.strokeStyle = `rgba(255, 252, 240, ${Math.min(0.65, (life - 0.55) * 0.95 * brightnessBoost)})`;
            ctx.lineWidth = Math.max(1.2, width * 0.22);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    _drawPendulumMountAndStopper(ctx, world, g) {
      const px = world.pivotX;
      const py = world.pivotY;
      const scale = world.scalePx;

      // --- 1. Wooden Curved Stopper Arm & Latch Peg (holds the 10 rainbow prisms in Phase 1!) ---
      // Positioned cleanly beneath the perched prisms at upper-right; swings cleanly right & down out of the sweep circle!
      const mountX = px + scale * 1.48;
      const mountY = py - scale * 1.24;
      const swingDrop = world.stopperAngle * 2.35; // Swings cleanly downward-right outside the swing zone!

      ctx.save();
      ctx.translate(mountX, mountY);

      // Wall bracket pin shadow
      ctx.fillStyle = 'rgba(65, 42, 20, 0.18)';
      ctx.beginPath();
      ctx.arc(4, 5, 11, 0, Math.PI * 2);
      ctx.fill();

      // Rotating wooden stopper cradle arm
      ctx.save();
      ctx.rotate(swingDrop);

      // Arm shadow
      ctx.strokeStyle = 'rgba(65, 42, 20, 0.18)';
      ctx.lineWidth = 13;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, 5);
      ctx.quadraticCurveTo(-scale * 0.28 + 4, -scale * 0.18 + 5, -scale * 0.52 + 4, -scale * 0.34 + 5);
      ctx.stroke();

      // Turned oak stopper arm
      ctx.strokeStyle = lerpRGB([178, 134, 88], [166, 118, 70], g);
      ctx.lineWidth = 11.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-scale * 0.28, -scale * 0.18, -scale * 0.52, -scale * 0.34);
      ctx.stroke();

      // Soft cream felt cushion pad where the glass prisms rest
      ctx.strokeStyle = '#F6EFE2';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-scale * 0.10, -scale * 0.06);
      ctx.quadraticCurveTo(-scale * 0.28, -scale * 0.18, -scale * 0.46, -scale * 0.30);
      ctx.stroke();

      // Small brass eyelet ring at tip of stopper arm
      ctx.strokeStyle = '#C99B4E';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-scale * 0.52, -scale * 0.34, 6, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();

      // Brass hinge bolt of stopper arm
      ctx.fillStyle = '#D8AF67';
      ctx.strokeStyle = '#7E5A28';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Wooden Latch Peg (visibly pulls upward out of the brass eyelet as latchProgress -> 1!)
      const pegX = px + scale * 1.02;
      const pegY = py - scale * 1.60 - world.latchProgress * 22 - world.stopperAngle * 14;
      ctx.save();
      ctx.fillStyle = '#C89254';
      ctx.strokeStyle = '#7B4F24';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(pegX - 4.5, pegY - 12, 9, 24, 4);
      ctx.fill();
      ctx.stroke();
      // Peg brass collar
      ctx.fillStyle = '#E4BC72';
      ctx.fillRect(pegX - 5.5, pegY - 12, 11, 5);
      ctx.restore();

      // --- 2. Central Sculptural Wall Mount & Rotating Brass Ratchet Wheel ---
      ctx.save();
      ctx.translate(px, py);

      // Soft circular drop shadow on plaster wall
      ctx.fillStyle = `rgba(62, 40, 20, ${lerp(0.18, 0.28, g)})`;
      ctx.beginPath();
      ctx.arc(6, 8, 30, 0, Math.PI * 2);
      ctx.fill();

      // Turned walnut medallion base
      const medGrad = ctx.createRadialGradient(-6, -6, 4, 0, 0, 28);
      medGrad.addColorStop(0, '#9E6E42');
      medGrad.addColorStop(0.75, '#734A26');
      medGrad.addColorStop(1, '#543418');
      ctx.fillStyle = medGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();

      // Rotating 12-tooth brass ratchet wheel behind pivot pin
      ctx.save();
      ctx.rotate(world.ratchetAngle);
      ctx.fillStyle = '#D9AE62';
      ctx.strokeStyle = '#7C5722';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const teeth = 12;
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const rad = i % 2 === 0 ? 22 : 17.5;
        const tx = Math.cos(a) * rad;
        const ty = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Subtle glowing sunlight ring around mount when dragging or symphony active
      if (world.isDragging || world.phase === 'symphony') {
        ctx.strokeStyle = `rgba(255, 224, 136, ${world.isDragging ? 0.55 : 0.35 * g})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 32, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    _drawDoublePendulums(ctx, world, g) {
      const px = world.pivotX;
      const py = world.pivotY;
      const shadowDx = lerp(9, 14, g);
      const shadowDy = lerp(11, 13, g);

      // Draw perched (back) pendulums first, then active pendulums back-to-front
      // so the front twins / rainbow stack layer naturally on the brass axle!
      const ordered = [...world.pendulums].sort((a, b) => {
        if (a.perched !== b.perched) return a.perched ? -1 : 1;
        return b.id - a.id;
      });

      // 1. Pass 1: Soft physical wall drop shadows for all arms & crystals
      ctx.save();
      ctx.lineCap = 'round';
      for (const p of ordered) {
        const alpha = p.perched ? 0.06 : world.phase === 'symphony' ? 0.075 : 0.14;
        ctx.strokeStyle = `rgba(68, 44, 22, ${alpha})`;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(px + shadowDx, py + shadowDy);
        ctx.lineTo(p.x1 + shadowDx, p.y1 + shadowDy);
        ctx.lineTo(p.x2 + shadowDx, p.y2 + shadowDy);
        ctx.stroke();

        // Crystal bob tinted sun-shadow on wall
        ctx.fillStyle = rgba(p.spec.rgb, p.perched ? 0.08 : lerp(0.16, 0.28, g));
        ctx.beginPath();
        ctx.arc(p.x2 + shadowDx * 1.15, p.y2 + shadowDy * 1.15, p.perched ? 10 : 14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 2. Pass 2: Real wood & brass jointed pendulum arms + brass elbow hinge pins
      for (const p of ordered) {
        const isFront = !p.perched;
        const armAlpha = p.perched ? 0.72 : world.phase === 'symphony' ? 0.88 : 1.0;

        ctx.save();
        ctx.globalAlpha = armAlpha;
        ctx.lineCap = 'round';

        // Upper wooden arm (Pivot -> Joint 1)
        this._drawWoodenArm(ctx, px, py, p.x1, p.y1, isFront ? 8.2 : 6.4, p.spec, g);

        // Lower wooden/brass arm (Joint 1 -> Crystal Bob)
        this._drawWoodenArm(ctx, p.x1, p.y1, p.x2, p.y2, isFront ? 6.6 : 5.2, p.spec, g);

        // Gleaming Brass Elbow Hinge Pin (clearly highlights Joint #2!)
        const elbowR = isFront ? 7.2 : 5.2;
        const elGrad = ctx.createRadialGradient(p.x1 - 2, p.y1 - 2, 1, p.x1, p.y1, elbowR);
        elGrad.addColorStop(0, '#FFF1C2');
        elGrad.addColorStop(0.5, '#D8AD5E');
        elGrad.addColorStop(1, '#7F5922');
        ctx.fillStyle = elGrad;
        ctx.beginPath();
        ctx.arc(p.x1, p.y1, elbowR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(72, 46, 18, 0.45)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Tiny inner pivot rivet
        ctx.fillStyle = '#5D3E16';
        ctx.beginPath();
        ctx.arc(p.x1, p.y1, elbowR * 0.28, 0, Math.PI * 2);
        ctx.fill();

        // Faceted Colored Glass Crystal Prism Bob at tip!
        const bobR = isFront ? (world.phase === 'symphony' ? 14.5 : 17.5) : 12.5;
        this._drawCrystalPrism(ctx, p.x2, p.y2, p.th2, bobR, p.spec, p.glow, g, p.perched);

        ctx.restore();
      }

      // 3. Central Protruding Brass Axle Cap (on top of all arms at the pivot!)
      ctx.save();
      const capGrad = ctx.createRadialGradient(px - 3, py - 3, 1.5, px, py, 12.5);
      capGrad.addColorStop(0, '#FFF6D4');
      capGrad.addColorStop(0.45, '#E2B86A');
      capGrad.addColorStop(0.85, '#9E7030');
      capGrad.addColorStop(1, '#68461A');
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.arc(px, py, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(72, 44, 16, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    _drawWoodenArm(ctx, x0, y0, x1, y1, thickness, spec, g) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 1) return;
      const ang = Math.atan2(dy, dx);

      ctx.save();
      ctx.translate(x0, y0);
      ctx.rotate(ang);

      // Tapered satin oak arm with thin colored inlay stripe so each twin's arms are easy to track!
      const grad = ctx.createLinearGradient(0, -thickness * 0.5, 0, thickness * 0.5);
      grad.addColorStop(0, lerpRGB([234, 200, 156], [244, 204, 146], g));
      grad.addColorStop(0.45, lerpRGB([198, 154, 106], [202, 148, 92], g));
      grad.addColorStop(1, lerpRGB([142, 100, 62], [138, 90, 50], g));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -thickness * 0.55);
      ctx.lineTo(len, -thickness * 0.38);
      ctx.arc(len, 0, thickness * 0.38, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(0, thickness * 0.55);
      ctx.arc(0, 0, thickness * 0.55, Math.PI / 2, -Math.PI / 2);
      ctx.closePath();
      ctx.fill();

      // Subtle border
      ctx.strokeStyle = 'rgba(84, 52, 24, 0.32)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Delicate colored enamel accent line down the center of the arm (helps 5yo trace each twin!)
      ctx.strokeStyle = rgba(spec.rgb, 0.72);
      ctx.lineWidth = Math.max(1.8, thickness * 0.26);
      ctx.beginPath();
      ctx.moveTo(len * 0.14, 0);
      ctx.lineTo(len * 0.84, 0);
      ctx.stroke();

      ctx.restore();
    }

    _drawCrystalPrism(ctx, x, y, angle, r, spec, glow, g, perched) {
      ctx.save();
      ctx.translate(x, y);

      // Luminous sun-refraction aura around the faceted glass prism
      const auraR = r * (2.2 + glow * 1.15 + g * 0.55);
      const auraAlpha = (perched ? 0.18 : 0.34 + glow * 0.42 + g * 0.22);
      const aura = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, auraR);
      aura.addColorStop(0, rgba(spec.rgb, Math.min(0.85, auraAlpha)));
      aura.addColorStop(0.45, rgba(spec.rgb, auraAlpha * 0.35));
      aura.addColorStop(1, rgba(spec.rgb, 0));
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();

      // Rotate prism slightly with arm orientation
      ctx.rotate(-angle);

      // Tiny brass claw bezel holding the crystal to the arm
      ctx.fillStyle = '#D5A95A';
      ctx.strokeStyle = '#7C5722';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(-4.5, -r - 3, 9, 6, 2);
      ctx.fill();
      ctx.stroke();

      // Octagonal cut glass crystal shape
      const sides = 8;
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 + Math.PI / 8;
        const rad = i % 2 === 0 ? r : r * 0.94;
        const vx = Math.cos(a) * rad;
        const vy = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();

      // Translucent jewel glass fill
      const glassGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.32, r * 0.1, 0, 0, r * 1.05);
      glassGrad.addColorStop(0, '#FFFFFF');
      glassGrad.addColorStop(0.24, spec.light);
      glassGrad.addColorStop(0.68, spec.hex);
      glassGrad.addColorStop(1, spec.dark);
      ctx.fillStyle = glassGrad;
      ctx.fill();

      // Crisp crystal rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Inner cut-glass table facet polygon
      ctx.beginPath();
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 + Math.PI / 8;
        const vx = Math.cos(a) * r * 0.52;
        const vy = Math.sin(a) * r * 0.52;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Bright sunlit star glint on upper-left facet
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.32, r * 0.24, r * 0.13, -Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();

      // Sparkle cross flare when glowing fast!
      if (glow > 0.35) {
        const flare = (glow - 0.35) * r * 1.9;
        ctx.strokeStyle = `rgba(255, 255, 240, ${(glow - 0.35) * 0.95})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-flare, 0);
        ctx.lineTo(flare, 0);
        ctx.moveTo(0, -flare);
        ctx.lineTo(0, flare);
        ctx.stroke();
      }

      ctx.restore();
    }

    _drawSparklesAndRipples(ctx, world) {
      ctx.save();
      // Prism sparkles
      for (const s of world.sparkles) {
        const a = Math.max(0, s.life);
        ctx.fillStyle = rgba(s.rgb, a * 0.85);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * a, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(255, 255, 245, ${a * 0.9})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * a * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle touch/drag ripples
      for (const r of world.ripples) {
        const a = Math.max(0, r.life);
        ctx.strokeStyle = r.warm
          ? `rgba(255, 224, 138, ${a * 0.65})`
          : `rgba(255, 250, 240, ${a * 0.55})`;
        ctx.lineWidth = 2.4 * a;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Soft warm fingertip halo while dragging
      if (world.isDragging) {
        const halo = ctx.createRadialGradient(world.dragX, world.dragY, 4, world.dragX, world.dragY, 44);
        halo.addColorStop(0, 'rgba(255, 248, 224, 0.52)');
        halo.addColorStop(1, 'rgba(255, 232, 170, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(world.dragX, world.dragY, 44, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawRugAndFurniture(ctx, w, h, world, g) {
      const floorY = h * 0.785;

      // 1. Soft woven cream-oatmeal living room rug
      ctx.save();
      ctx.fillStyle = lerpRGB([236, 226, 208], [234, 210, 174], g);
      ctx.beginPath();
      ctx.ellipse(w * 0.53, floorY + h * 0.115, w * 0.30, h * 0.088, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = lerpRGB([212, 198, 176], [208, 178, 138], g);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      // 2. Cozy Linen Sofa on the lower-left (squishes playfully when tapped!)
      this._drawSofa(ctx, w, h, world, g);

      // 3. Low Nordic Oak Coffee Table + Linen Books + Steaming Ceramic Mug
      this._drawCoffeeTable(ctx, w, h, world, g);

      // 4. Potted Monstera / Ficus Plant on the right (sways in breeze & wobbles on tap!)
      this._drawPottedPlant(ctx, w, h, world, g);
    }

    _drawSofa(ctx, w, h, world, g) {
      const sx = w * 0.04;
      const sw = w * 0.295;
      const baseY = h * 0.855;
      const squish = world.sofaSquish * 4.5;

      ctx.save();
      // Floor shadow
      ctx.fillStyle = 'rgba(58, 36, 18, 0.22)';
      ctx.beginPath();
      ctx.ellipse(sx + sw * 0.5, baseY + 5, sw * 0.52, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Turned oak legs
      ctx.fillStyle = '#7E5430';
      ctx.fillRect(sx + sw * 0.08, baseY - 22, 10, 24);
      ctx.fillRect(sx + sw * 0.86, baseY - 22, 10, 24);

      // Sofa backrest
      const backColor = lerpRGB([214, 206, 192], [218, 194, 162], g);
      ctx.fillStyle = backColor;
      ctx.beginPath();
      ctx.roundRect(sx + sw * 0.04, baseY - h * 0.215 + squish * 0.4, sw * 0.92, h * 0.135, 18);
      ctx.fill();

      // Plush seat cushions
      ctx.fillStyle = lerpRGB([228, 220, 206], [232, 208, 176], g);
      ctx.beginPath();
      ctx.roundRect(sx + sw * 0.05, baseY - h * 0.115 + squish, sw * 0.44, h * 0.068 - squish * 0.4, 12);
      ctx.roundRect(sx + sw * 0.50, baseY - h * 0.115 + squish, sw * 0.44, h * 0.068 - squish * 0.4, 12);
      ctx.fill();

      // Sofa lower apron
      ctx.fillStyle = lerpRGB([198, 188, 174], [198, 172, 142], g);
      ctx.beginPath();
      ctx.roundRect(sx + sw * 0.03, baseY - h * 0.062, sw * 0.94, h * 0.044, 8);
      ctx.fill();

      // Side armrests
      ctx.fillStyle = lerpRGB([216, 208, 194], [220, 196, 164], g);
      ctx.beginPath();
      ctx.roundRect(sx, baseY - h * 0.155, sw * 0.11, h * 0.135, 12);
      ctx.roundRect(sx + sw * 0.89, baseY - h * 0.155, sw * 0.11, h * 0.135, 12);
      ctx.fill();

      // Accent throw cushions (muted warm terracotta & soft sage)
      ctx.save();
      ctx.translate(sx + sw * 0.23, baseY - h * 0.14 + squish * 0.9);
      ctx.rotate(-0.14);
      ctx.fillStyle = lerpRGB([206, 128, 108], [218, 126, 94], g);
      ctx.beginPath();
      ctx.roundRect(-24, -22, 48, 44, 10);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(sx + sw * 0.74, baseY - h * 0.138 + squish * 0.8);
      ctx.rotate(0.12);
      ctx.fillStyle = lerpRGB([148, 174, 152], [164, 174, 128], g);
      ctx.beginPath();
      ctx.roundRect(-22, -20, 44, 40, 10);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    _drawCoffeeTable(ctx, w, h, world, g) {
      const tx = w * 0.42;
      const tw = w * 0.23;
      const topY = h * 0.815;

      ctx.save();
      // Floor shadow
      ctx.fillStyle = 'rgba(58, 36, 18, 0.2)';
      ctx.beginPath();
      ctx.ellipse(tx + tw * 0.5, topY + h * 0.088, tw * 0.52, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tapered Nordic oak legs
      ctx.strokeStyle = '#8F6238';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx + tw * 0.14, topY + 6);
      ctx.lineTo(tx + tw * 0.09, topY + h * 0.084);
      ctx.moveTo(tx + tw * 0.86, topY + 6);
      ctx.lineTo(tx + tw * 0.91, topY + h * 0.084);
      ctx.stroke();

      // Tabletop
      const topGrad = ctx.createLinearGradient(tx, topY - 4, tx, topY + 14);
      topGrad.addColorStop(0, lerpRGB([212, 170, 122], [224, 172, 112], g));
      topGrad.addColorStop(1, lerpRGB([164, 120, 76], [164, 112, 62], g));
      ctx.fillStyle = topGrad;
      ctx.beginPath();
      ctx.roundRect(tx, topY - 4, tw, 15, 7);
      ctx.fill();

      // Stack of two plain linen-bound books (NO text!)
      ctx.fillStyle = '#7B93A4';
      ctx.beginPath();
      ctx.roundRect(tx + tw * 0.14, topY - 14, tw * 0.28, 10, 2);
      ctx.fill();
      ctx.fillStyle = '#EFE9DD';
      ctx.fillRect(tx + tw * 0.15, topY - 11.5, tw * 0.25, 5);

      ctx.fillStyle = '#D59B76';
      ctx.beginPath();
      ctx.roundRect(tx + tw * 0.17, topY - 22, tw * 0.23, 8, 2);
      ctx.fill();

      // Cute warm ceramic mug (hops & tinks on tap!)
      const mx = tx + tw * 0.72;
      const my = topY - 4 - Math.abs(world.mugHop) * 4;
      ctx.save();
      ctx.translate(mx, my);
      // Mug handle
      ctx.strokeStyle = '#F3EBE0';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(11, -10, 5.5, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      // Mug body
      ctx.fillStyle = '#F7F0E6';
      ctx.beginPath();
      ctx.roundRect(-11, -21, 22, 21, [3, 3, 6, 6]);
      ctx.fill();
      // Soft coral glaze band
      ctx.fillStyle = '#DF8778';
      ctx.fillRect(-11, -13, 22, 5.5);

      // Gentle curling steam wisp above mug
      ctx.strokeStyle = `rgba(255, 252, 245, ${0.32 + Math.abs(world.mugHop) * 0.3})`;
      ctx.lineWidth = 1.6;
      for (let s = 0; s < 2; s++) {
        const sx = -4 + s * 8;
        const wave = Math.sin(world.elapsed * 2.2 + s * 2) * 3.5;
        ctx.beginPath();
        ctx.moveTo(sx, -24);
        ctx.quadraticCurveTo(sx + wave, -34, sx - wave * 0.7, -44);
        ctx.stroke();
      }
      ctx.restore();

      ctx.restore();
    }

    _drawPottedPlant(ctx, w, h, world, g) {
      const px = w * 0.865;
      const baseY = h * 0.855;
      const potW = Math.min(w, h) * 0.115;
      const potH = potW * 0.92;
      const sway = world.plantWobble * 0.045;

      ctx.save();
      // Floor shadow
      ctx.fillStyle = 'rgba(58, 36, 18, 0.22)';
      ctx.beginPath();
      ctx.ellipse(px, baseY + 4, potW * 0.62, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Botanical stems & lush rubber-plant/ficus leaves swaying gently from the pot rim
      const rimY = baseY - potH;
      const leaves = [
        { ang: -0.95, len: potH * 1.75, size: 1.0, col: [72, 118, 76] },
        { ang: -0.52, len: potH * 2.35, size: 1.15, col: [84, 134, 82] },
        { ang: -0.14, len: potH * 2.65, size: 1.1, col: [66, 110, 70] },
        { ang: 0.24,  len: potH * 2.25, size: 1.05, col: [92, 144, 86] },
        { ang: 0.65,  len: potH * 1.85, size: 0.95, col: [76, 122, 74] },
        { ang: -0.74, len: potH * 1.4,  size: 0.82, col: [98, 150, 90] },
        { ang: 0.42,  len: potH * 1.45, size: 0.85, col: [68, 114, 72] },
      ];

      for (let i = 0; i < leaves.length; i++) {
        const lf = leaves[i];
        const localSway = sway * (1 + i * 0.14) + Math.sin(world.elapsed * 1.6 + i) * 0.015;
        const a = lf.ang + localSway;
        const tipX = px + Math.sin(a) * lf.len;
        const tipY = rimY - Math.cos(a) * lf.len;

        // Stem
        ctx.strokeStyle = '#4B6B44';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(px, rimY + 4);
        ctx.quadraticCurveTo(px + Math.sin(a) * lf.len * 0.45, rimY - lf.len * 0.5, tipX, tipY);
        ctx.stroke();

        // Glossy botanical leaf blade
        ctx.save();
        ctx.translate(tipX, tipY);
        ctx.rotate(a);
        const lw = 21 * lf.size;
        const lh = 42 * lf.size;
        const leafColor = lerpRGB(lf.col, [lf.col[0] + 34, lf.col[1] + 22, lf.col[2] - 8], g);
        ctx.fillStyle = leafColor;
        ctx.beginPath();
        ctx.moveTo(0, lh * 0.45);
        ctx.bezierCurveTo(-lw, lh * 0.15, -lw * 0.9, -lh * 0.55, 0, -lh * 0.85);
        ctx.bezierCurveTo(lw * 0.9, -lh * 0.55, lw, lh * 0.15, 0, lh * 0.45);
        ctx.fill();

        // Sunlit center vein
        ctx.strokeStyle = 'rgba(218, 236, 184, 0.36)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, lh * 0.38);
        ctx.lineTo(0, -lh * 0.72);
        ctx.stroke();
        ctx.restore();
      }

      // Warm matte terracotta pot
      const potGrad = ctx.createLinearGradient(px - potW * 0.5, rimY, px + potW * 0.5, rimY);
      potGrad.addColorStop(0, lerpRGB([206, 124, 88], [220, 128, 78], g));
      potGrad.addColorStop(0.55, lerpRGB([184, 102, 68], [192, 102, 58], g));
      potGrad.addColorStop(1, lerpRGB([142, 74, 48], [142, 68, 38], g));
      ctx.fillStyle = potGrad;
      ctx.beginPath();
      ctx.moveTo(px - potW * 0.48, rimY);
      ctx.lineTo(px + potW * 0.48, rimY);
      ctx.lineTo(px + potW * 0.36, baseY);
      ctx.lineTo(px - potW * 0.36, baseY);
      ctx.closePath();
      ctx.fill();

      // Pot rim collar
      ctx.fillStyle = lerpRGB([212, 132, 94], [224, 136, 84], g);
      ctx.beginPath();
      ctx.roundRect(px - potW * 0.53, rimY - 8, potW * 1.06, 15, 5);
      ctx.fill();

      ctx.restore();
    }

    _drawCurtains(ctx, w, h, world, g) {
      const rodY = h * 0.108;
      const winW = w * 0.235;
      const curH = h * 0.695;
      const open = world.curtainOpen; // 0.14 (mostly closed) -> 1.0 (swept wide open!)

      // Width of the sheer curtain covering the window shrinks dramatically when opened!
      const coverW = lerp(winW * 0.94, winW * 0.28, open);
      const billow = (Math.sin(world.elapsed * 2.1) * 8 + world.curtainWave * 9) * (0.35 + 0.85 * open);

      ctx.save();
      // Brass curtain rod
      ctx.fillStyle = '#B88D48';
      ctx.fillRect(0, rodY - 3, winW + 24, 6);
      // Rod finial ball
      ctx.fillStyle = '#D9AE62';
      ctx.beginPath();
      ctx.arc(winW + 24, rodY, 7, 0, Math.PI * 2);
      ctx.fill();

      // Sheer translucent sunlit linen curtain with soft animated folds
      const folds = 5;
      for (let f = 0; f < folds; f++) {
        const fx0 = (f / folds) * coverW;
        const fx1 = ((f + 1) / folds) * coverW;
        const midX = (fx0 + fx1) * 0.5;
        const swayBot = billow * (0.4 + 0.85 * (f / folds));

        const foldGrad = ctx.createLinearGradient(fx0, rodY, fx1 + swayBot * 0.3, rodY);
        const warmTint = g * 24;
        foldGrad.addColorStop(0, `rgba(${255}, ${Math.round(250 - warmTint * 0.3)}, ${Math.round(240 - warmTint)}, ${lerp(0.76, 0.86, open)})`);
        foldGrad.addColorStop(0.55, `rgba(${242}, ${Math.round(234 - warmTint * 0.4)}, ${Math.round(220 - warmTint)}, ${lerp(0.58, 0.72, open)})`);
        foldGrad.addColorStop(1, `rgba(${255}, ${Math.round(246 - warmTint * 0.2)}, ${Math.round(232 - warmTint)}, ${lerp(0.72, 0.82, open)})`);

        ctx.fillStyle = foldGrad;
        ctx.beginPath();
        ctx.moveTo(fx0, rodY + 4);
        ctx.lineTo(fx1, rodY + 4);
        ctx.bezierCurveTo(
          fx1 + swayBot * 0.35, rodY + curH * 0.35,
          fx1 + swayBot * 0.9, rodY + curH * 0.72,
          fx1 + swayBot, rodY + curH
        );
        ctx.lineTo(fx0 + swayBot * 0.82, rodY + curH);
        ctx.bezierCurveTo(
          fx0 + swayBot * 0.7, rodY + curH * 0.72,
          fx0 + swayBot * 0.25, rodY + curH * 0.35,
          fx0, rodY + 4
        );
        ctx.closePath();
        ctx.fill();

        // Brass curtain ring at top of fold
        ctx.strokeStyle = '#C4964B';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(midX, rodY, 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawRoomRainbowSpots(ctx, w, h, world, g) {
      // Real suncatcher rainbow light spots projected across the golden-hour rug, sofa & wall
      // driven directly by the chaotic angles of the swinging crystal prisms!
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < world.pendulums.length; i++) {
        const p = world.pendulums[i];
        if (p.perched) continue;
        // Refracted sunlight casts spots down-right onto the room surfaces
        const rx = w * 0.30 + ((Math.sin(p.th2 * 1.35 + i * 0.4) * 0.5 + 0.5) * w * 0.56);
        const ry = h * 0.62 + ((Math.cos(p.th1 * 1.15 - i * 0.3) * 0.5 + 0.5) * h * 0.29);
        const spotR = 14 + (i % 3) * 5;
        const grad = ctx.createRadialGradient(rx, ry, 2, rx, ry, spotR);
        grad.addColorStop(0, rgba(p.spec.rgb, 0.34 * g));
        grad.addColorStop(0.55, rgba(p.spec.rgb, 0.14 * g));
        grad.addColorStop(1, rgba(p.spec.rgb, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(rx, ry, spotR * 1.45, spotR * 0.72, -0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawDustMotes(ctx, w, h, world, g, dt) {
      ctx.save();
      const speedMult = 1 + g * 1.4 + Math.abs(world.breeze) * 0.6;
      for (const m of this.motes) {
        m.x += m.vx * dt * speedMult;
        m.y += (m.vy + Math.sin(world.elapsed * 0.9 + m.phase) * 0.004) * dt;
        if (m.x > 0.92) {
          m.x = 0.08;
          m.y = 0.12 + Math.random() * 0.65;
        }
        if (m.y < 0.10) m.y = 0.76;
        if (m.y > 0.78) m.y = 0.12;

        const mx = m.x * w;
        const my = m.y * h;
        const twinkle = 0.45 + 0.55 * Math.sin(world.elapsed * 2.4 + m.phase);
        const alpha = lerp(0.14, 0.58, g) * twinkle;
        ctx.fillStyle = `rgba(255, ${Math.round(lerp(248, 228, g))}, ${Math.round(lerp(220, 148, g))}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(mx, my, m.r * lerp(0.85, 1.35, g), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawIdleShimmer(ctx, world) {
      const p = world.pendulums[0];
      const pulse = (world.elapsed * 0.85) % 1;
      const r = 22 + pulse * 36;
      const alpha = Math.sin(pulse * Math.PI) * 0.55;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 250, 236, ${alpha})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(p.x2, p.y2, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  global.LivingRoomRenderer = LivingRoomRenderer;
})(window);
