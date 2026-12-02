// Sunlit Window-Side Wooden Desk & Tactile Foreground Renderer
(function (global) {
  'use strict';

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // Deterministic pseudo-random for consistent wood grain
  function hash(n) {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  class DeskScene {
    constructor(bgCanvas, fgCanvas) {
      this.bgCanvas = bgCanvas;
      this.fgCanvas = fgCanvas;
      this.bgCtx = bgCanvas.getContext('2d');
      this.fgCtx = fgCanvas.getContext('2d');

      this.woodCache = document.createElement('canvas');
      this.woodW = 0;
      this.woodH = 0;

      // Floating sunlit dust motes
      this.motes = [];
      for (let i = 0; i < 28; i++) {
        this.motes.push({
          x: hash(i * 3.1 + 1),
          y: hash(i * 5.7 + 2),
          r: 1.1 + hash(i * 7.3) * 2.1,
          vx: 0.004 + hash(i * 2.3) * 0.008,
          vy: 0.002 + hash(i * 4.1) * 0.006,
          phase: hash(i * 9.1) * Math.PI * 2,
        });
      }
    }

    resize(W, H, dpr) {
      const scale = Math.min(dpr || 1, 2);
      this.W = W;
      this.H = H;
      this.dpr = scale;

      for (const c of [this.bgCanvas, this.fgCanvas]) {
        c.width = Math.max(2, Math.round(W * scale));
        c.height = Math.max(2, Math.round(H * scale));
      }
      this.bgCtx.setTransform(scale, 0, 0, scale, 0, 0);
      this.fgCtx.setTransform(scale, 0, 0, scale, 0, 0);

      this._buildWoodCache(W, H, scale);
    }

    _buildWoodCache(W, H, scale) {
      const cw = Math.max(2, Math.round(W * scale));
      const ch = Math.max(2, Math.round(H * scale));
      if (this.woodW === cw && this.woodH === ch) return;
      this.woodW = cw;
      this.woodH = ch;
      this.woodCache.width = cw;
      this.woodCache.height = ch;

      const ctx = this.woodCache.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      // Warm honey-oak wooden desk base gradient (brighter toward top-left sunlit window)
      const baseGrad = ctx.createLinearGradient(0, 0, W * 0.85, H);
      baseGrad.addColorStop(0.0, '#e3be92');
      baseGrad.addColorStop(0.35, '#d5a876');
      baseGrad.addColorStop(0.75, '#c2915f');
      baseGrad.addColorStop(1.0, '#ae7c4d');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, W, H);

      // Subtle oak plank seams (horizontal wide boards)
      const plankCount = 5;
      const plankH = H / plankCount;
      for (let p = 0; p < plankCount; p++) {
        const y0 = p * plankH;
        const shade = (hash(p * 17.3) - 0.5) * 0.055;
        ctx.fillStyle = shade > 0 ? `rgba(255,240,210,${shade})` : `rgba(88,48,18,${-shade})`;
        ctx.fillRect(0, y0, W, plankH);

        if (p > 0) {
          ctx.fillStyle = 'rgba(84, 48, 20, 0.17)';
          ctx.fillRect(0, y0 - 1, W, 1.5);
          ctx.fillStyle = 'rgba(255, 240, 215, 0.14)';
          ctx.fillRect(0, y0 + 0.8, W, 1);
        }
      }

      // Organic flowing honey-oak wood grain lines
      ctx.lineCap = 'round';
      for (let i = 0; i < 165; i++) {
        const yBase = hash(i * 11.7) * H;
        const amp = 2 + hash(i * 3.9) * 9;
        const freq = 0.002 + hash(i * 6.3) * 0.005;
        const phase = hash(i * 8.1) * Math.PI * 2;
        const isDark = hash(i * 13.3) > 0.35;
        const alpha = 0.03 + hash(i * 5.1) * 0.065;
        ctx.strokeStyle = isDark
          ? `rgba(105, 62, 26, ${alpha})`
          : `rgba(255, 238, 206, ${alpha * 0.7})`;
        ctx.lineWidth = 0.7 + hash(i * 19.1) * 2.2;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 28) {
          const y = yBase + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.3 - phase) * (amp * 0.35);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // A couple of subtle natural wood knots
      for (let k = 0; k < 3; k++) {
        const kx = (0.1 + hash(k * 23.1) * 0.8) * W;
        const ky = (0.22 + hash(k * 31.7) * 0.68) * H;
        const rx = 24 + hash(k * 7.7) * 26;
        const ry = 7 + hash(k * 13.1) * 7;
        for (let ring = 4; ring >= 1; ring--) {
          ctx.strokeStyle = `rgba(102, 58, 24, ${0.06 + (5 - ring) * 0.025})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(kx, ky, rx * (ring / 4), ry * (ring / 4), (hash(k) - 0.5) * 0.15, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Top window sill (painted warm cream-white wooden window ledge)
      const sillH = Math.max(44, H * 0.072);
      // Warm sunlit sky strip at very top (0 .. sillH*0.36)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, sillH * 0.42);
      skyGrad.addColorStop(0, '#cfe8fa');
      skyGrad.addColorStop(1, '#fff7e6');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, sillH * 0.42);

      // Painted wood window sill ledge
      const sillY = sillH * 0.38;
      const ledgeH = sillH * 0.62;
      const sillGrad = ctx.createLinearGradient(0, sillY, 0, sillY + ledgeH);
      sillGrad.addColorStop(0, '#fcf8f1');
      sillGrad.addColorStop(0.75, '#efe7da');
      sillGrad.addColorStop(1, '#d9cebd');
      ctx.fillStyle = sillGrad;
      ctx.fillRect(0, sillY, W, ledgeH);

      // Window sill drop shadow onto the oak desk
      const sillSh = ctx.createLinearGradient(0, sillY + ledgeH, 0, sillY + ledgeH + 22);
      sillSh.addColorStop(0, 'rgba(65, 38, 16, 0.28)');
      sillSh.addColorStop(1, 'rgba(65, 38, 16, 0.0)');
      ctx.fillStyle = sillSh;
      ctx.fillRect(0, sillY + ledgeH, W, 22);
    }

    renderBackground(state) {
      const ctx = this.bgCtx;
      const W = this.W;
      const H = this.H;
      const b = state.boardRect;

      // 1) Draw cached honey-oak desk & window sill
      ctx.drawImage(this.woodCache, 0, 0, W, H);

      // 2) Warm afternoon sunlight pool on the desk (bright in Phase 1, fades as curtain closes)
      const sunStrength = 1.0 - state.ambientDim * 0.85;
      if (sunStrength > 0.02) {
        ctx.save();
        const sunPool = ctx.createRadialGradient(W * 0.28, H * 0.12, H * 0.05, W * 0.48, H * 0.48, W * 0.72);
        sunPool.addColorStop(0, `rgba(255, 250, 225, ${0.26 * sunStrength})`);
        sunPool.addColorStop(0.55, `rgba(255, 244, 210, ${0.10 * sunStrength})`);
        sunPool.addColorStop(1, 'rgba(255, 240, 200, 0)');
        ctx.fillStyle = sunPool;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      // 3) Room shading overlay when window curtain draws across (Phase 2 dramatic contrast!)
      if (state.ambientDim > 0.005) {
        ctx.save();
        const dim = state.ambientDim;
        const shadeGrad = ctx.createRadialGradient(
          b.x + b.w * 0.5, b.y + b.h * 0.5, Math.min(b.w, b.h) * 0.32,
          b.x + b.w * 0.5, b.y + b.h * 0.5, Math.max(W, H) * 0.72
        );
        shadeGrad.addColorStop(0, `rgba(28, 22, 34, ${0.42 * dim})`);
        shadeGrad.addColorStop(0.55, `rgba(24, 18, 28, ${0.58 * dim})`);
        shadeGrad.addColorStop(1, `rgba(14, 10, 18, ${0.72 * dim})`);
        ctx.fillStyle = shadeGrad;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      // 4) Stained-glass rainbow light caustics spilling onto the shaded oak desk around the board!
      if (state.lidProgress > 0.55) {
        const spill = Math.min(1, (state.lidProgress - 0.55) / 0.45);
        // Shift caustic hues smoothly as the giant polarizer rotates!
        const deg = (((state.lidPol - state.bottomPol) * 180 / Math.PI) * 2) % 360;
        const hues = [
          (deg + 195) % 360,
          (deg + 315) % 360,
          (deg + 45) % 360,
          (deg + 135) % 360,
        ];
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.5;
        const spots = [
          { x: b.x - 18, y: cy - b.h * 0.18, r: b.h * 0.34, h: hues[0] },
          { x: b.x + b.w + 20, y: cy + b.h * 0.12, r: b.h * 0.34, h: hues[1] },
          { x: cx - b.w * 0.16, y: b.y + b.h + 16, r: b.w * 0.32, h: hues[2] },
          { x: cx + b.w * 0.22, y: b.y + b.h + 14, r: b.w * 0.28, h: hues[3] },
        ];
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (const sp of spots) {
          const g = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, sp.r);
          g.addColorStop(0, `hsla(${sp.h}, 90%, 62%, ${0.26 * spill})`);
          g.addColorStop(0.5, `hsla(${sp.h}, 85%, 55%, ${0.10 * spill})`);
          g.addColorStop(1, `hsla(${sp.h}, 85%, 55%, 0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5) Realistic soft drop shadow beneath the wooden craft board frame
      const fw = state.frameWidth;
      ctx.save();
      ctx.shadowColor = 'rgba(32, 16, 6, 0.38)';
      ctx.shadowBlur = 26;
      ctx.shadowOffsetX = 6;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = 'rgba(120, 82, 46, 0.9)';
      roundRectPath(ctx, b.x - fw, b.y - fw, b.w + fw * 2, b.h + fw * 2, 16);
      ctx.fill();
      ctx.restore();
    }

    renderForeground(state) {
      const ctx = this.fgCtx;
      const W = this.W;
      const H = this.H;
      ctx.clearRect(0, 0, W, H);

      // 1) Beechwood craft board frame + brass hinges
      this._drawBoardFrame(ctx, state);

      // 2) Live pulling cellophane tape trail (if dragging from dispenser or glass)
      if (state.pullingFromDispenser && state.liveTapeScreen) {
        this._drawPullingTapeTrail(ctx, state);
      }

      // 3) Desktop Cellophane Tape Dispenser on the left wooden desk
      this._drawTapeDispenser(ctx, state);

      // 4) Clear everyday objects sitting on the desk OR lifted while dragging
      this._drawDeskObjects(ctx, state);

      // 5) Round Wooden & Brass Polarizing Hand-Lens (Phase 1 / docked aside in Phase 2)
      this._drawHandLens(ctx, state);

      // 6) Hinged Giant Polarizing Lid (folded open at top, swinging down 3D, or closed with rotating brass dial!)
      this._drawGiantLid(ctx, state);

      // 7) Gentle tactile ripples (purely visual feedback on taps/drops)
      this._drawRipples(ctx, state);

      // 8) Sunlit window-side atmosphere: swaying sheer linen curtain + leaf-dapple sunbeams + dust motes
      this._drawWindowAtmosphere(ctx, state);
    }

    _drawBoardFrame(ctx, state) {
      const b = state.boardRect;
      const fw = state.frameWidth;
      const ox = b.x - fw;
      const oy = b.y - fw;
      const ow = b.w + fw * 2;
      const oh = b.h + fw * 2;

      ctx.save();
      // Outer beechwood frame shape with inner glass cutout (evenodd)
      ctx.beginPath();
      roundRectPath(ctx, ox, oy, ow, oh, 16);
      // Inner rect cutout
      ctx.rect(b.x, b.y, b.w, b.h);
      const woodGrad = ctx.createLinearGradient(ox, oy, ox + ow, oy + oh);
      woodGrad.addColorStop(0.0, '#ebd3b0');
      woodGrad.addColorStop(0.45, '#d7b384');
      woodGrad.addColorStop(1.0, '#ba8e5d');
      ctx.fillStyle = woodGrad;
      ctx.fill('evenodd');

      // Subtle sunlit bevel along outer top-left and inner bottom-right
      ctx.strokeStyle = 'rgba(255, 248, 232, 0.55)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, ox + 1, oy + 1, ow - 2, oh - 2, 15);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(72, 42, 18, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x - 0.5, b.y - 0.5, b.w + 1, b.h + 1);

      // Mitered corner lines for authentic woodworking look
      ctx.strokeStyle = 'rgba(110, 72, 36, 0.25)';
      ctx.lineWidth = 1.2;
      const corners = [
        [ox + 5, oy + 5, b.x, b.y],
        [ox + ow - 5, oy + 5, b.x + b.w, b.y],
        [ox + 5, oy + oh - 5, b.x, b.y + b.h],
        [ox + ow - 5, oy + oh - 5, b.x + b.w, b.y + b.h],
      ];
      for (const [x1, y1, x2, y2] of corners) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Two brushed brass hinges on the top bar of the frame
      const hingeXs = [b.x + b.w * 0.22, b.x + b.w * 0.78];
      for (const hx of hingeXs) {
        const hw = 34;
        const hh = 13;
        const hy = oy - 3;
        const hg = ctx.createLinearGradient(hx - hw / 2, hy, hx + hw / 2, hy + hh);
        hg.addColorStop(0, '#f3d991');
        hg.addColorStop(0.5, '#c99f49');
        hg.addColorStop(1, '#8d6928');
        ctx.fillStyle = hg;
        roundRectPath(ctx, hx - hw / 2, hy, hw, hh, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(72, 46, 12, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        // Hinge knuckle pin
        ctx.fillStyle = '#fae7ab';
        ctx.fillRect(hx - hw / 2 + 2, hy + 2, hw - 4, 3);
        // Tiny brass screws
        for (const sx of [hx - 10, hx + 10]) {
          ctx.fillStyle = '#73531c';
          ctx.beginPath();
          ctx.arc(sx, hy + hh * 0.68, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    _drawTapeDispenser(ctx, state) {
      const d = state.dispenser;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(-0.08);

      const scale = d.scale;
      ctx.scale(scale, scale);

      // Soft cast shadow on wooden desk
      ctx.save();
      ctx.shadowColor = 'rgba(34, 18, 6, 0.34)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetX = 5;
      ctx.shadowOffsetY = 9;
      ctx.fillStyle = '#89b4a2';
      roundRectPath(ctx, -56, -34, 114, 68, 26);
      ctx.fill();
      ctx.restore();

      // Main classic weighted pastel-sage desktop tape dispenser body
      const bodyGrad = ctx.createLinearGradient(-52, -34, 52, 34);
      bodyGrad.addColorStop(0.0, '#b5d8c8');
      bodyGrad.addColorStop(0.45, '#89b8a5');
      bodyGrad.addColorStop(1.0, '#62907e');
      ctx.fillStyle = bodyGrad;
      roundRectPath(ctx, -56, -34, 114, 68, 26);
      ctx.fill();

      // Top glossy rim highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, -54, -32, 110, 64, 24);
      ctx.stroke();

      // Recessed center well holding the cellophane tape roll
      ctx.fillStyle = '#4c7163';
      roundRectPath(ctx, -40, -18, 62, 36, 12);
      ctx.fill();

      // Translucent warm-amber cellophane tape roll inside the well
      const rollGrad = ctx.createLinearGradient(-34, -14, 16, 14);
      rollGrad.addColorStop(0.0, '#f4e6be');
      rollGrad.addColorStop(0.35, '#fbf5df');
      rollGrad.addColorStop(0.65, '#dfd0a5');
      rollGrad.addColorStop(1.0, '#f6ebd0');
      ctx.fillStyle = rollGrad;
      roundRectPath(ctx, -35, -14, 52, 28, 8);
      ctx.fill();
      // Subtle wound-film lines on tape roll
      ctx.strokeStyle = 'rgba(165, 138, 84, 0.3)';
      ctx.lineWidth = 1;
      for (let rx = -28; rx <= 10; rx += 6) {
        ctx.beginPath();
        ctx.moveTo(rx, -13);
        ctx.lineTo(rx, 13);
        ctx.stroke();
      }
      // Cream inner hub
      ctx.fillStyle = '#f8f2e4';
      ctx.beginPath();
      ctx.arc(-9, 0, 8, 0, Math.PI * 2);
      ctx.fill();

      // Front tape bridge & silver serrated cutter blade
      ctx.fillStyle = '#d8dee2';
      ctx.fillRect(46, -15, 7, 30);
      // Tiny silver sawtooth cutter teeth
      ctx.fillStyle = '#eff4f7';
      ctx.beginPath();
      for (let ty = -14; ty < 14; ty += 4) {
        ctx.moveTo(53, ty);
        ctx.lineTo(57, ty + 2);
        ctx.lineTo(53, ty + 4);
      }
      ctx.fill();

      // Fluttering transparent cellophane tape tab sticking out to invite dragging/tapping!
      const flutter = Math.sin(state.time * 2.8) * 2.5;
      const tabPulse = state.dispenserPulse;
      ctx.save();
      ctx.translate(48, 0);
      ctx.fillStyle = `rgba(242, 250, 255, ${0.42 + tabPulse * 0.25})`;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.78 + tabPulse * 0.2})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-28, -11);
      ctx.lineTo(28 + tabPulse * 6, -11 + flutter * 0.6);
      // Serrated tip
      ctx.lineTo(25 + tabPulse * 6, -6 + flutter * 0.6);
      ctx.lineTo(28 + tabPulse * 6, 0 + flutter * 0.6);
      ctx.lineTo(25 + tabPulse * 6, 6 + flutter * 0.6);
      ctx.lineTo(28 + tabPulse * 6, 11 + flutter * 0.6);
      ctx.lineTo(-28, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Delicate rainbow glint on the cellophane tab as a gentle wordless hint
      const glint = 0.22 + 0.14 * Math.sin(state.time * 2.2);
      const rg = ctx.createLinearGradient(0, -10, 26, 10);
      rg.addColorStop(0, `rgba(120, 230, 255, ${glint})`);
      rg.addColorStop(0.5, `rgba(255, 160, 230, ${glint})`);
      rg.addColorStop(1, `rgba(255, 235, 130, ${glint})`);
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    _drawPullingTapeTrail(ctx, state) {
      const s = state.liveTapeScreen;
      if (!s) return;
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const len = Math.hypot(dx, dy);
      if (len < 6) return;
      const ang = Math.atan2(dy, dx);
      const halfW = state.boardRect.h * 0.044;

      ctx.save();
      ctx.translate((s.x1 + s.x2) * 0.5, (s.y1 + s.y2) * 0.5);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(245, 252, 255, 0.24)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-len * 0.5, -halfW, len, halfW * 2);
      ctx.strokeRect(-len * 0.5, -halfW, len, halfW * 2);

      // Soft fingertip anchor glow
      ctx.fillStyle = 'rgba(255, 252, 240, 0.55)';
      ctx.beginPath();
      ctx.arc(len * 0.5, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawDeskObjects(ctx, state) {
      for (let i = 0; i < state.objects.length; i++) {
        const obj = state.objects[i];
        // Visibility on foreground canvas: full when off-board, subtle lifted highlight when dragged on board
        const offAlpha = 1.0 - obj.onBoardAlpha * 0.88;
        const dragBoost = obj.dragging ? 0.45 : 0.0;
        const alpha = Math.min(1, offAlpha + dragBoost);
        if (alpha < 0.03) continue;

        ctx.save();
        ctx.translate(obj.sx, obj.sy);
        ctx.rotate(obj.angle);
        const liftScale = obj.dragging ? 1.07 : 1.0;
        const pxScale = state.boardRect.h * obj.scale * liftScale;
        ctx.scale(pxScale, pxScale);
        ctx.globalAlpha = alpha;

        // Realistic cast shadow on desk (or lifted shadow while dragging)
        ctx.shadowColor = obj.dragging ? 'rgba(22, 12, 4, 0.30)' : 'rgba(42, 22, 8, 0.22)';
        ctx.shadowBlur = obj.dragging ? 18 : 9;
        ctx.shadowOffsetX = obj.dragging ? 8 : 4;
        ctx.shadowOffsetY = obj.dragging ? 14 : 6;

        if (i === 0) {
          this._drawClearSpoonShape(ctx);
        } else if (i === 1) {
          this._drawClearLidShape(ctx);
        } else if (i === 2) {
          this._drawClearMicaShape(ctx);
        } else if (i === 3) {
          this._drawClearOrigamiShape(ctx);
        }

        ctx.restore();
      }
    }

    _drawClearSpoonShape(ctx) {
      ctx.beginPath();
      // Handle + smooth oval spoon bowl in normalized board units
      ctx.moveTo(-0.175, -0.015);
      ctx.lineTo(0.018, -0.011);
      ctx.bezierCurveTo(0.035, -0.038, 0.072, -0.058, 0.115, -0.055);
      ctx.bezierCurveTo(0.165, -0.052, 0.186, -0.025, 0.186, 0);
      ctx.bezierCurveTo(0.186, 0.025, 0.165, 0.052, 0.115, 0.055);
      ctx.bezierCurveTo(0.072, 0.058, 0.035, 0.038, 0.018, 0.011);
      ctx.lineTo(-0.175, 0.015);
      ctx.arc(-0.175, 0, 0.015, Math.PI * 0.5, Math.PI * 1.5);
      ctx.closePath();

      const g = ctx.createLinearGradient(-0.17, -0.05, 0.18, 0.05);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.44)');
      g.addColorStop(0.5, 'rgba(225, 240, 250, 0.25)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0.48)');
      ctx.fillStyle = g;
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 0.0055;
      ctx.stroke();

      // Glossy concave bowl specular crescent
      ctx.beginPath();
      ctx.ellipse(0.105, -0.012, 0.052, 0.024, -0.1, Math.PI * 1.05, Math.PI * 1.9);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 0.005;
      ctx.stroke();

      // Handle spine highlight
      ctx.beginPath();
      ctx.moveTo(-0.16, -0.004);
      ctx.lineTo(0.015, -0.003);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 0.004;
      ctx.stroke();
    }

    _drawClearLidShape(ctx) {
      const R = 0.125;
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      const g = ctx.createRadialGradient(-R * 0.3, -R * 0.3, R * 0.08, 0, 0, R);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
      g.addColorStop(0.7, 'rgba(225, 238, 248, 0.22)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0.50)');
      ctx.fillStyle = g;
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 0.0055;
      ctx.stroke();

      // Concentric molded snap-rim & inner plateau ring
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.87, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 0.004;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, R * 0.66, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.lineWidth = 0.003;
      ctx.stroke();

      // Center injection gate dimple & subtle straw X-slit
      ctx.beginPath();
      ctx.moveTo(-0.018, 0);
      ctx.lineTo(0.018, 0);
      ctx.moveTo(0, -0.018);
      ctx.lineTo(0, 0.018);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.lineWidth = 0.003;
      ctx.stroke();
    }

    _drawClearMicaShape(ctx) {
      const drawHex = (cx, cy, r) => {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + Math.PI / 6;
          const x = cx + Math.cos(a) * (r / 0.88);
          const y = cy + Math.sin(a) * (r / 1.08);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      };

      drawHex(0, 0, 0.095);
      const g = ctx.createLinearGradient(-0.1, -0.08, 0.1, 0.09);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.54)');
      g.addColorStop(0.5, 'rgba(232, 240, 248, 0.28)');
      g.addColorStop(1, 'rgba(255, 252, 242, 0.50)');
      ctx.fillStyle = g;
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
      ctx.lineWidth = 0.0055;
      ctx.stroke();

      // Cleavage terrace step edges
      for (const [ox, oy, sr] of [[0.013, 0.007, 0.072], [0.025, -0.005, 0.048]]) {
        drawHex(ox, oy, sr);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
        ctx.lineWidth = 0.0035;
        ctx.stroke();
      }
    }

    _drawClearOrigamiShape(ctx) {
      const s = 0.092;
      ctx.beginPath();
      ctx.rect(-s, -s, s * 2, s * 2);
      const g = ctx.createLinearGradient(-s, -s, s, s);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.48)');
      g.addColorStop(0.5, 'rgba(225, 242, 252, 0.22)');
      g.addColorStop(1, 'rgba(255, 250, 240, 0.46)');
      ctx.fillStyle = g;
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 0.005;
      ctx.stroke();

      // Folded cellophane crease lines
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, -s);
      ctx.lineTo(s * 0.85, s);
      ctx.moveTo(s, -s * 0.85);
      ctx.lineTo(-s * 0.82, s);
      ctx.moveTo(-s, 0.025);
      ctx.lineTo(s, 0.025);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 0.0038;
      ctx.stroke();
    }

    _drawHandLens(ctx, state) {
      const lens = state.lensScreen;
      if (lens.opacity < 0.02) return;

      ctx.save();
      ctx.globalAlpha = lens.opacity;
      ctx.translate(lens.x, lens.y);

      const R = lens.r;
      const rimW = Math.max(8, R * 0.125);
      const handleAng = lens.handleAngle != null ? lens.handleAngle : 0.78;

      // Cast shadow under the lens ring & handle
      ctx.save();
      ctx.shadowColor = 'rgba(28, 16, 6, 0.34)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetX = 4;
      ctx.shadowOffsetY = 8;

      // Wooden handle extending out from brass collar
      ctx.save();
      ctx.rotate(handleAng);
      // Brass neck collar
      ctx.fillStyle = '#c9a04c';
      roundRectPath(ctx, R + rimW * 0.55, -10, 20, 20, 4);
      ctx.fill();
      // Turned beechwood handle
      const hGrad = ctx.createLinearGradient(R + 18, -14, R + 18, 14);
      hGrad.addColorStop(0, '#ebd0a8');
      hGrad.addColorStop(0.5, '#c69760');
      hGrad.addColorStop(1, '#986c3c');
      ctx.fillStyle = hGrad;
      roundRectPath(ctx, R + rimW * 0.55 + 16, -12, R * 0.92, 24, 12);
      ctx.fill();
      ctx.restore();

      // Outer wooden & brass circular ring (hollow inside so WebGL shows through!)
      ctx.beginPath();
      ctx.arc(0, 0, R + rimW, 0, Math.PI * 2);
      ctx.arc(0, 0, R, 0, Math.PI * 2, true);
      const rimGrad = ctx.createLinearGradient(-R - rimW, -R - rimW, R + rimW, R + rimW);
      rimGrad.addColorStop(0.0, '#f4dfbc');
      rimGrad.addColorStop(0.35, '#d4a972');
      rimGrad.addColorStop(0.75, '#a87c49');
      rimGrad.addColorStop(1.0, '#7c572e');
      ctx.fillStyle = rimGrad;
      ctx.fill('evenodd');
      ctx.restore();

      // Inner brushed brass rotating optical bezel (rotates with lensPol!)
      ctx.save();
      ctx.rotate(state.lensPol);
      ctx.beginPath();
      ctx.arc(0, 0, R + 4.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#dfba68';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Subtle optical axis tick notches on the brass bezel (purely geometric, zero text!)
      for (let t = 0; t < 12; t++) {
        const a = (t * Math.PI * 2) / 12;
        const isMain = t % 3 === 0;
        const r0 = R + 1.5;
        const r1 = R + (isMain ? 7.5 : 4.5);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.strokeStyle = isMain ? '#fff6d8' : 'rgba(92, 62, 22, 0.55)';
        ctx.lineWidth = isMain ? 2.4 : 1.3;
        ctx.stroke();
      }
      ctx.restore();

      // Subtle glass crescent reflection inside the round lens (purely transparent highlight)
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, R - 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.beginPath();
      ctx.arc(-R * 0.25, -R * 0.28, R * 0.85, Math.PI * 1.12, Math.PI * 1.56);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // If docked off-board on the wooden desk in Phase 2, show real dark-tinted polarizing glass
      if (state.lidProgress > 0.35) {
        ctx.fillStyle = `rgba(22, 26, 38, ${0.46 * Math.min(1, (state.lidProgress - 0.35) / 0.45)})`;
        ctx.fillRect(-R, -R, R * 2, R * 2);
      }
      ctx.restore();

      ctx.restore();
    }

    _drawGiantLid(ctx, state) {
      const b = state.boardRect;
      const fw = state.frameWidth;
      const p = state.lidProgress; // 0 = folded open at top, 1 = closed flat over board

      // Hinge pivot line along the top outer bar of the beechwood frame
      const hingeY = b.y - fw * 0.65;
      const leftX = b.x - fw * 0.72;
      const rightX = b.x + b.w + fw * 0.72;
      const fullW = rightX - leftX;
      const fullH = b.h + fw * 1.35;

      // Phase A: Open or swinging up toward vertical (p in [0, 0.36])
      if (p < 0.36) {
        const t = p / 0.36; // 0 -> 1
        // Foreshortened upper folded lid sitting above the hinges toward the window sill
        const openH = Math.min(74, Math.max(46, hingeY - 24));
        const curH = openH * (1.0 - t * 0.82);
        const topY = hingeY - curH;
        const inset = (1.0 - t) * 14;

        ctx.save();
        // Subtle anticipation gleam as child accumulates actions toward transformation!
        const anticipation = state.anticipation;

        ctx.beginPath();
        ctx.moveTo(leftX + inset, topY);
        ctx.lineTo(rightX - inset, topY);
        ctx.lineTo(rightX, hingeY);
        ctx.lineTo(leftX, hingeY);
        ctx.closePath();

        // Dark-tinted optical polarizing glass resting folded open
        const glassG = ctx.createLinearGradient(leftX, topY, rightX, hingeY);
        glassG.addColorStop(0, 'rgba(38, 44, 58, 0.62)');
        glassG.addColorStop(0.45, 'rgba(72, 82, 102, 0.44)');
        glassG.addColorStop(1, 'rgba(32, 36, 48, 0.66)');
        ctx.fillStyle = glassG;
        ctx.fill();

        // Subtle iridescent edge shimmer as progress builds toward the big reveal
        if (anticipation > 0.05) {
          const pulse = 0.5 + 0.5 * Math.sin(state.time * 4.2);
          const rg = ctx.createLinearGradient(leftX, topY, rightX, topY);
          rg.addColorStop(0, `rgba(90, 225, 255, ${0.35 * anticipation * (0.6 + 0.4 * pulse)})`);
          rg.addColorStop(0.5, `rgba(255, 130, 225, ${0.42 * anticipation * (0.6 + 0.4 * pulse)})`);
          rg.addColorStop(1, `rgba(255, 220, 100, ${0.35 * anticipation * (0.6 + 0.4 * pulse)})`);
          ctx.fillStyle = rg;
          ctx.fill();
        }

        // Slim walnut & brass frame outline of the open polarizing lid
        ctx.strokeStyle = '#6c4d32';
        ctx.lineWidth = 6.5;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.strokeStyle = 'rgba(235, 200, 128, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Little brass lift-tab centered at top edge of folded lid
        const tabX = (leftX + rightX) * 0.5;
        ctx.fillStyle = '#d9b15e';
        roundRectPath(ctx, tabX - 24, topY - 6, 48, 9, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(76, 52, 18, 0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Phase B: Swinging downward over the craft glass (p in [0.36, 0.999])
      if (p < 0.995) {
        const s = (p - 0.36) / 0.64; // 0 (top edge) -> 1 (fully landed!)
        // Smooth ease-out landing
        const eased = 1 - Math.pow(1 - s, 2.4);
        const curBottomY = hingeY + fullH * eased;
        const perspInset = (1 - eased) * 16;

        ctx.save();
        // Sweeping shadow cast ahead of the descending lid onto the glass
        const shGrad = ctx.createLinearGradient(0, curBottomY, 0, curBottomY + 42);
        shGrad.addColorStop(0, `rgba(18, 12, 24, ${0.38 * (1 - eased * 0.5)})`);
        shGrad.addColorStop(1, 'rgba(18, 12, 24, 0)');
        ctx.fillStyle = shGrad;
        ctx.fillRect(b.x, curBottomY, b.w, Math.min(42, b.y + b.h - curBottomY));

        // Frame sides + leading bottom walnut-and-brass bar sweeping down
        ctx.beginPath();
        ctx.moveTo(leftX, hingeY);
        ctx.lineTo(rightX, hingeY);
        ctx.lineTo(rightX + perspInset, curBottomY);
        ctx.lineTo(leftX - perspInset, curBottomY);
        ctx.closePath();
        ctx.strokeStyle = '#5a3d24';
        ctx.lineWidth = 9;
        ctx.lineJoin = 'round';
        ctx.stroke();

        ctx.strokeStyle = '#d6ae5e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Phase C: Fully closed! Sleek walnut-and-brass polarizing canopy + chunky rotating brass dial ring!
      ctx.save();
      // Walnut outer frame seated over the beechwood craft board
      ctx.strokeStyle = '#5a3d24';
      ctx.lineWidth = 10;
      roundRectPath(ctx, leftX, hingeY, fullW, fullH, 14);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(232, 198, 122, 0.72)';
      ctx.lineWidth = 2.2;
      roundRectPath(ctx, leftX + 2, hingeY + 2, fullW - 4, fullH - 4, 12);
      ctx.stroke();

      // Tactile brass circular rotating polarizer bezel track centered on the board
      const cx = b.x + b.w * 0.5;
      const cy = b.y + b.h * 0.5;
      const ringR = Math.min(b.w, b.h) * 0.485;

      // Subtle dashed/etched brushed brass guide ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(state.lidPol);

      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(244, 214, 142, 0.45)';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Delicate optical degree ticks around the brass ring (no numbers, no text!)
      for (let t = 0; t < 36; t++) {
        const a = (t * Math.PI * 2) / 36;
        const major = t % 9 === 0;
        const r0 = ringR - (major ? 8 : 4);
        const r1 = ringR + (major ? 8 : 4);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.strokeStyle = major ? 'rgba(255, 244, 205, 0.85)' : 'rgba(235, 200, 128, 0.36)';
        ctx.lineWidth = major ? 2.5 : 1.2;
        ctx.stroke();
      }

      // Two chunky, tactile turned-wood & brass turning knobs on opposite sides of the dial!
      const knobPulse = 1.0 + Math.sin(state.time * 3.0) * (state.hasRotatedLid ? 0.0 : 0.08);
      for (const side of [0, Math.PI]) {
        const kx = Math.cos(side) * ringR;
        const ky = Math.sin(side) * ringR;
        ctx.save();
        ctx.translate(kx, ky);
        ctx.scale(knobPulse, knobPulse);

        ctx.shadowColor = 'rgba(12, 8, 20, 0.45)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;

        // Brass base collar
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        const kg = ctx.createRadialGradient(-5, -5, 2, 0, 0, 17);
        kg.addColorStop(0, '#fff4cf');
        kg.addColorStop(0.55, '#d6a94e');
        kg.addColorStop(1, '#8c6422');
        ctx.fillStyle = kg;
        ctx.fill();

        // Warm wooden grip center
        ctx.shadowColor = 'transparent';
        ctx.beginPath();
        ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
        const wg = ctx.createRadialGradient(-3, -3, 1, 0, 0, 10.5);
        wg.addColorStop(0, '#f0d5ad');
        wg.addColorStop(1, '#a97743');
        ctx.fillStyle = wg;
        ctx.fill();

        // Tiny bright specular pearl dot
        ctx.beginPath();
        ctx.arc(-3.5, -3.5, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fill();

        ctx.restore();
      }
      ctx.restore();

      // Small brass lift-tab at the top-center bar so the child can re-open the lid anytime!
      const tabX = cx;
      const tabY = hingeY - 1;
      ctx.fillStyle = '#e1bc6a';
      roundRectPath(ctx, tabX - 28, tabY - 8, 56, 13, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(72, 46, 14, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Tiny grip ridge on the brass tab
      ctx.strokeStyle = 'rgba(255, 250, 230, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tabX - 10, tabY - 2);
      ctx.lineTo(tabX + 10, tabY - 2);
      ctx.stroke();

      ctx.restore();
    }

    _drawRipples(ctx, state) {
      if (!state.ripples || state.ripples.length === 0) return;
      ctx.save();
      for (const r of state.ripples) {
        const t = r.age / r.maxAge;
        const rad = 10 + t * 52;
        const alpha = (1 - t) * 0.55;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.strokeStyle = r.color || `rgba(255, 250, 232, ${alpha})`;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.6 * (1 - t * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawWindowAtmosphere(ctx, state) {
      const W = this.W;
      const H = this.H;
      const t = state.time;
      const sunAmt = 1.0 - state.ambientDim * 0.82;

      // 1) Soft diagonal afternoon window sunbeams & gentle swaying leaf dapples (Phase 1)
      if (sunAmt > 0.04) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let i = 0; i < 3; i++) {
          const sway = Math.sin(t * 0.65 + i * 1.9) * 18;
          const x0 = W * (0.08 + i * 0.28) + sway;
          const beamW = W * (0.14 + (i % 2) * 0.05);
          const grad = ctx.createLinearGradient(x0, 0, x0 + W * 0.24, H * 0.82);
          grad.addColorStop(0.0, `rgba(255, 252, 232, ${0.12 * sunAmt})`);
          grad.addColorStop(0.6, `rgba(255, 248, 218, ${0.04 * sunAmt})`);
          grad.addColorStop(1.0, 'rgba(255, 248, 218, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x0 + beamW, 0);
          ctx.lineTo(x0 + beamW + W * 0.26, H * 0.85);
          ctx.lineTo(x0 + W * 0.26, H * 0.85);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 2) Floating sunlit dust motes drifting lazily in the afternoon window air
      ctx.save();
      for (const m of this.motes) {
        const mx = ((m.x + t * m.vx) % 1.05 - 0.025) * W;
        const my = ((m.y + t * m.vy + Math.sin(t * 0.8 + m.phase) * 0.015) % 1.05) * H;
        const tw = 0.45 + 0.55 * Math.sin(t * 1.7 + m.phase);
        const alpha = tw * (0.28 * sunAmt + 0.14 * state.ambientDim);
        ctx.fillStyle = `rgba(255, 248, 224, ${alpha})`;
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3) Sheer pleated white linen window curtain along the upper window edge
      // In Phase 1, tucked softly at upper-left & upper-right corners; glides smoothly across top window in Phase 2!
      const cClose = state.curtainClose; // 0 -> 1
      const curtainMaxH = Math.max(54, H * 0.088) + cClose * Math.max(24, H * 0.04);
      const leftSpan = W * (0.22 + cClose * 0.30);
      const rightSpan = W * (0.18 + cClose * 0.34);

      this._drawCurtainHalf(ctx, 0, leftSpan, curtainMaxH, t, 1, cClose);
      this._drawCurtainHalf(ctx, W, -rightSpan, curtainMaxH, t, -1, cClose);
    }

    _drawCurtainHalf(ctx, anchorX, spanX, height, t, dir, closeAmt) {
      const folds = 6;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(anchorX, 0);
      ctx.lineTo(anchorX + spanX, 0);

      // Gentle draped bottom edge of sheer linen curtain swaying in the breeze
      for (let i = folds; i >= 0; i--) {
        const u = i / folds;
        const x = anchorX + spanX * u;
        const sway = Math.sin(t * 1.35 + u * 4.5 * dir) * (4.5 - closeAmt * 1.8);
        const drape = height * (0.55 + 0.45 * (1 - u * (0.55 - closeAmt * 0.45)));
        const foldDip = Math.sin(u * Math.PI * folds) * 4.5;
        ctx.lineTo(x, drape + sway + foldDip);
      }
      ctx.closePath();

      const cg = ctx.createLinearGradient(anchorX, 0, anchorX, height + 10);
      cg.addColorStop(0, `rgba(252, 249, 242, ${0.86 + closeAmt * 0.1})`);
      cg.addColorStop(0.7, `rgba(244, 238, 228, ${0.68 + closeAmt * 0.18})`);
      cg.addColorStop(1, `rgba(232, 224, 212, ${0.46 + closeAmt * 0.28})`);
      ctx.fillStyle = cg;
      ctx.fill();

      // Soft vertical linen pleats
      for (let i = 1; i < folds; i++) {
        const u = i / folds;
        const x = anchorX + spanX * u;
        const sway = Math.sin(t * 1.35 + u * 4.5 * dir) * 3.5;
        const drape = height * (0.52 + 0.42 * (1 - u * (0.55 - closeAmt * 0.45)));
        ctx.strokeStyle = 'rgba(182, 168, 148, 0.24)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.quadraticCurveTo(x + sway * 0.5, drape * 0.5, x + sway, drape);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  global.DeskScene = DeskScene;
})(window);
