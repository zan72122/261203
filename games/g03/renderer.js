(() => {
  'use strict';

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  class ParkRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.w = 1194;
      this.h = 834;
      this.dpr = 1;

      // Offscreen cached layers for crisp 60fps painterly realism
      this.bgCanvas = document.createElement('canvas');
      this.bgCtx = this.bgCanvas.getContext('2d');
      this.carpetCanvas = document.createElement('canvas');
      this.carpetCtx = this.carpetCanvas.getContext('2d');

      // Pre-rendered cherry blossom & young spring-green leaf cluster sprites
      this.blossomSprites = [];
      this.leafSprites = [];
      this._buildSprites();

      // Static seeded clusters positioned along the cantilever bough & upper canopy
      this.canopyClusters = this._generateCanopyLayout();

      // Grass blades & clover details for park realism
      this.grassTufts = [];
      for (let i = 0; i < 160; i++) {
        this.grassTufts.push({
          x: Math.random(),
          y: 0.72 + Math.random() * 0.27,
          h: 6 + Math.random() * 11,
          lean: (Math.random() - 0.5) * 0.4,
          hue: Math.random(),
          clover: Math.random() < 0.14,
        });
      }

      // Drifting soft spring clouds
      this.clouds = [
        { x: 0.22, y: 0.13, scale: 1.05, speed: 0.0045 },
        { x: 0.62, y: 0.09, scale: 1.32, speed: 0.0032 },
        { x: 0.88, y: 0.18, scale: 0.85, speed: 0.0052 },
      ];

      this.touchRipples = [];
    }

    _buildSprites() {
      // 3 variations of lush Somei-Yoshino cherry blossom clusters
      const palettes = [
        { outer: '#ffdce6', mid: '#ffeff4', inner: '#f39db8', shadow: '#d998ad' },
        { outer: '#ffcfd9', mid: '#ffe6ee', inner: '#e888a8', shadow: '#cc89a0' },
        { outer: '#ffe8ef', mid: '#fff7f9', inner: '#f0a6be', shadow: '#d8a5b5' },
      ];

      for (let p = 0; p < 3; p++) {
        const c = document.createElement('canvas');
        c.width = 160;
        c.height = 140;
        const g = c.getContext('2d');
        const pal = palettes[p];

        // Soft shaded base puff
        const grad = g.createRadialGradient(78, 66, 12, 80, 74, 62);
        grad.addColorStop(0, pal.mid);
        grad.addColorStop(0.65, pal.outer);
        grad.addColorStop(1, 'rgba(235, 170, 190, 0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(80, 72, 62, 0, Math.PI * 2);
        g.fill();

        // Draw 22 crisp 5-petaled cherry blossoms inside each cluster!
        for (let i = 0; i < 22; i++) {
          const ang = (i * 2.39996) + p * 0.7;
          const dist = Math.sqrt(i / 22) * 44;
          const bx = 80 + Math.cos(ang) * dist;
          const by = 70 + Math.sin(ang) * dist * 0.82;
          const r = 7 + (i % 4) * 2.1;
          const shadeBottom = by > 78;

          g.save();
          g.translate(bx, by);
          g.rotate(ang);

          // 5 notched cherry petals
          g.fillStyle = shadeBottom ? pal.outer : (i % 3 === 0 ? '#ffffff' : pal.mid);
          for (let k = 0; k < 5; k++) {
            g.save();
            g.rotate((k * Math.PI * 2) / 5);
            g.beginPath();
            g.moveTo(0, 0);
            g.quadraticCurveTo(r * 0.55, -r * 0.55, r * 0.2, -r);
            g.lineTo(0, -r * 0.82); // iconic sakura notch!
            g.lineTo(-r * 0.2, -r);
            g.quadraticCurveTo(-r * 0.55, -r * 0.55, 0, 0);
            g.fill();
            g.restore();
          }

          // Rosy stamen center
          g.fillStyle = pal.inner;
          g.beginPath();
          g.arc(0, 0, r * 0.24, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
        this.blossomSprites.push(c);
      }

      // 2 variations of fresh bright spring-green young leaf clusters (revealed after blizzard!)
      for (let p = 0; p < 2; p++) {
        const c = document.createElement('canvas');
        c.width = 140;
        c.height = 120;
        const g = c.getContext('2d');
        for (let i = 0; i < 16; i++) {
          const ang = i * 2.39996 + p;
          const dist = Math.sqrt(i / 16) * 38;
          const lx = 70 + Math.cos(ang) * dist;
          const ly = 60 + Math.sin(ang) * dist * 0.78;
          g.save();
          g.translate(lx, ly);
          g.rotate(ang + 0.5);
          g.fillStyle = i % 2 === 0 ? '#8ac957' : '#a8db6e';
          g.beginPath();
          g.ellipse(0, 0, 12, 5.2, 0, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = 'rgba(72, 118, 42, 0.35)';
          g.lineWidth = 0.8;
          g.beginPath();
          g.moveTo(-10, 0);
          g.lineTo(10, 0);
          g.stroke();
          g.restore();
        }
        this.leafSprites.push(c);
      }
    }

    _generateCanopyLayout() {
      const clusters = [];
      // Along the hero springy bough (u in [0.05, 1.02]) + dense upper crown
      const defs = [
        // Upper crown near trunk (u near 0.05..0.38)
        { u: 0.04, ox: -0.02, oy: -0.14, s: 1.55, sp: 1, back: true },
        { u: 0.14, ox: 0.01,  oy: -0.16, s: 1.65, sp: 0, back: true },
        { u: 0.25, ox: 0.00,  oy: -0.13, s: 1.52, sp: 2, back: true },
        { u: 0.38, ox: 0.00,  oy: -0.12, s: 1.48, sp: 1, back: true },
        { u: 0.52, ox: 0.01,  oy: -0.11, s: 1.42, sp: 0, back: true },
        { u: 0.67, ox: 0.00,  oy: -0.10, s: 1.38, sp: 2, back: true },
        { u: 0.82, ox: 0.01,  oy: -0.09, s: 1.32, sp: 1, back: true },
        { u: 0.94, ox: 0.02,  oy: -0.06, s: 1.18, sp: 0, back: true },
        // Mid/Front rich blossom puffs hugging the bough
        { u: 0.08, ox: 0.02,  oy: -0.04, s: 1.35, sp: 2, back: false },
        { u: 0.20, ox: -0.01, oy: -0.06, s: 1.28, sp: 0, back: false },
        { u: 0.32, ox: 0.01,  oy: -0.03, s: 1.18, sp: 1, back: false },
        { u: 0.46, ox: -0.01, oy: -0.05, s: 1.16, sp: 2, back: false },
        { u: 0.59, ox: 0.01,  oy: -0.06, s: 1.12, sp: 0, back: false },
        { u: 0.72, ox: -0.02, oy: -0.04, s: 1.15, sp: 1, back: false },
        { u: 0.86, ox: 0.01,  oy: -0.03, s: 1.10, sp: 2, back: false },
        { u: 0.98, ox: 0.03,  oy: -0.01, s: 0.96, sp: 0, back: false },
        // Top-right overhanging canopy clusters (where giant swing sweeps up into!)
        { u: 0.78, ox: 0.05,  oy: -0.15, s: 1.38, sp: 0, back: true },
        { u: 0.90, ox: 0.04,  oy: -0.13, s: 1.28, sp: 2, back: true },
        { u: 1.00, ox: 0.05,  oy: -0.09, s: 1.14, sp: 1, back: false },
      ];
      for (const d of defs) {
        clusters.push({
          ...d,
          phase: Math.random() * Math.PI * 2,
          shedOrder: Math.random(),
        });
      }
      return clusters;
    }

    resize(w, h, dpr) {
      this.w = w;
      this.h = h;
      this.dpr = Math.min(dpr || 1, 2);

      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';

      this.bgCanvas.width = this.canvas.width;
      this.bgCanvas.height = this.canvas.height;
      this.carpetCanvas.width = this.canvas.width;
      this.carpetCanvas.height = this.canvas.height;

      this._renderStaticParkBackground();
    }

    clearCarpet() {
      this.carpetCtx.setTransform(1, 0, 0, 1, 0, 0);
      this.carpetCtx.clearRect(0, 0, this.carpetCanvas.width, this.carpetCanvas.height);
    }

    addTouchRipple(x, y, goodPhase) {
      this.touchRipples.push({
        x,
        y,
        age: 0,
        maxAge: 0.55,
        goodPhase,
      });
    }

    // Geometry helpers mapping cantilever u in [0, 1] -> screen (x, y)
    getBoughPoint(u, branchY) {
      const w = this.w;
      const h = this.h;
      const rootX = w * 0.075;
      const rootY = h * 0.28;
      const tipX = w * 0.84;
      // Natural graceful slight upward arch of a cherry tree bough
      const baseY = rootY - Math.sin(u * Math.PI * 0.85) * h * 0.072 - u * h * 0.025;
      const phi = window.cantileverPhi(u);
      // branchY is +UPWARD in meters; map 1 meter deflection ~ 0.28 * h
      const y = baseY - phi * branchY * h * 0.30;
      const x = lerp(rootX, tipX, u);
      return { x, y, phi };
    }

    // --- Render Static Real Neighborhood Park Background (Cached for 60fps!) ---
    _renderStaticParkBackground() {
      const ctx = this.bgCtx;
      const w = this.w;
      const h = this.h;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 1. Luminous Spring Sky Gradient
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.68);
      sky.addColorStop(0, '#6fb6e6');
      sky.addColorStop(0.45, '#a9d7f4');
      sky.addColorStop(0.82, '#dcedf7');
      sky.addColorStop(1, '#f4efe4');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Soft warm afternoon sun glow (upper left-center)
      const sun = ctx.createRadialGradient(w * 0.18, h * 0.12, 10, w * 0.18, h * 0.12, w * 0.42);
      sun.addColorStop(0, 'rgba(255, 252, 232, 0.72)');
      sun.addColorStop(0.35, 'rgba(255, 245, 214, 0.25)');
      sun.addColorStop(1, 'rgba(255, 245, 214, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h * 0.75);

      // 2. Distant Park Trees & Atmospheric Treeline (soft spring greens & distant cherry blush)
      const horizonY = h * 0.66;
      const distantTrees = [
        { x: 0.18, r: 0.095, col: '#9ec49b' },
        { x: 0.29, r: 0.085, col: '#e7c6d0' }, // distant cherry tree
        { x: 0.41, r: 0.105, col: '#95bd92' },
        { x: 0.54, r: 0.082, col: '#a2c69c' },
        { x: 0.68, r: 0.098, col: '#e5c1cc' }, // distant cherry tree
        { x: 0.81, r: 0.11,  col: '#8eb68c' },
        { x: 0.94, r: 0.10,  col: '#98bf95' },
      ];
      for (const dt of distantTrees) {
        const tx = dt.x * w;
        const tr = dt.r * w;
        const ty = horizonY - tr * 0.42;
        const tg = ctx.createRadialGradient(tx - tr * 0.2, ty - tr * 0.25, tr * 0.1, tx, ty, tr);
        tg.addColorStop(0, dt.col);
        tg.addColorStop(1, 'rgba(130, 165, 132, 0.72)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(tx, ty, tr, 0, Math.PI * 2);
        ctx.fill();
      }

      // Low park perimeter hedge & soft white wooden/metal park fence
      ctx.fillStyle = '#6f9c64';
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 8);
      for (let x = 0; x <= w; x += 28) {
        const bump = Math.sin(x * 0.045) * 6 + Math.cos(x * 0.09) * 3;
        ctx.lineTo(x, horizonY - 14 + bump);
      }
      ctx.lineTo(w, horizonY + 25);
      ctx.lineTo(0, horizonY + 25);
      ctx.closePath();
      ctx.fill();

      // Park lawn base (rich layered sunlit spring grass)
      const lawn = ctx.createLinearGradient(0, horizonY - 4, 0, h);
      lawn.addColorStop(0, '#96c26c');
      lawn.addColorStop(0.28, '#83b55c');
      lawn.addColorStop(0.68, '#6fa24d');
      lawn.addColorStop(1, '#588a3d');
      ctx.fillStyle = lawn;
      ctx.fillRect(0, horizonY - 4, w, h - horizonY + 4);

      // Gentle sunlit meadow hill highlight
      const hillGlow = ctx.createRadialGradient(w * 0.56, h * 0.78, w * 0.04, w * 0.56, h * 0.78, w * 0.44);
      hillGlow.addColorStop(0, 'rgba(202, 232, 134, 0.35)');
      hillGlow.addColorStop(1, 'rgba(202, 232, 134, 0)');
      ctx.fillStyle = hillGlow;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // 3. Winding Japanese Park Sand-Gravel Path (公園の土の小道)
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(w * 0.14, horizonY + h * 0.02);
      ctx.bezierCurveTo(w * 0.34, h * 0.71, w * 0.44, h * 0.76, w * 0.60, h * 0.80);
      ctx.bezierCurveTo(w * 0.78, h * 0.84, w * 0.92, h * 0.87, w * 1.02, h * 0.92);
      ctx.lineTo(w * 1.02, h * 1.02);
      ctx.lineTo(w * 0.25, h * 1.02);
      ctx.bezierCurveTo(w * 0.34, h * 0.89, w * 0.30, h * 0.78, w * 0.08, horizonY + h * 0.03);
      ctx.closePath();
      const pathGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      pathGrad.addColorStop(0, '#dfd4be');
      pathGrad.addColorStop(0.55, '#d5c6ab');
      pathGrad.addColorStop(1, '#c3b295');
      ctx.fillStyle = pathGrad;
      ctx.fill();

      // Subtle gravel speckles on the path
      ctx.fillStyle = 'rgba(128, 110, 86, 0.16)';
      for (let i = 0; i < 220; i++) {
        const px = w * (0.20 + Math.random() * 0.78);
        const py = h * (0.72 + Math.random() * 0.26);
        ctx.fillRect(px, py, 2.2, 1.5);
      }
      ctx.restore();

      // 4. Midground Real Park Landmarks (soft, realistic, unmistakable neighborhood park!)
      this._drawParkSlide(ctx, w * 0.825, h * 0.675, Math.min(w, h) * 0.13);
      this._drawParkBench(ctx, w * 0.30, h * 0.695, Math.min(w, h) * 0.115);
      this._drawParkDrinkingFountain(ctx, w * 0.44, h * 0.688, Math.min(w, h) * 0.065);
      this._drawParkSandbox(ctx, w * 0.86, h * 0.77, w * 0.13, h * 0.048);

      // 5. Grass tufts & tiny white clover blossoms in foreground lawn
      for (const gt of this.grassTufts) {
        const gx = gt.x * w;
        const gy = gt.y * h;
        // Skip center puddle area
        const pdx = (gt.x - 0.61) / 0.16;
        const pdy = (gt.y - 0.875) / 0.055;
        if (pdx * pdx + pdy * pdy < 1.15) continue;

        ctx.strokeStyle = gt.hue > 0.5 ? 'rgba(72, 118, 46, 0.52)' : 'rgba(116, 162, 72, 0.48)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.quadraticCurveTo(gx + gt.lean * 8, gy - gt.h * 0.6, gx + gt.lean * 14, gy - gt.h);
        ctx.stroke();

        if (gt.clover) {
          ctx.fillStyle = 'rgba(255, 252, 238, 0.82)';
          ctx.beginPath();
          ctx.arc(gx + gt.lean * 10, gy - gt.h * 0.75, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    _drawParkSlide(ctx, x, y, s) {
      ctx.save();
      ctx.translate(x, y);
      // Soft ground shadow
      ctx.fillStyle = 'rgba(42, 66, 34, 0.22)';
      ctx.beginPath();
      ctx.ellipse(s * 0.12, s * 0.12, s * 0.88, s * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ladder legs (classic park sky-blue painted steel)
      ctx.strokeStyle = '#538bb5';
      ctx.lineWidth = Math.max(2.5, s * 0.045);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s * 0.42, s * 0.08);
      ctx.lineTo(s * 0.28, -s * 0.78);
      ctx.moveTo(s * 0.60, s * 0.08);
      ctx.lineTo(s * 0.44, -s * 0.78);
      ctx.stroke();

      // Ladder rungs
      ctx.lineWidth = Math.max(2, s * 0.032);
      for (let i = 1; i <= 4; i++) {
        const t = i / 5;
        ctx.beginPath();
        ctx.moveTo(lerp(s * 0.42, s * 0.28, t), lerp(s * 0.08, -s * 0.78, t));
        ctx.lineTo(lerp(s * 0.60, s * 0.44, t), lerp(s * 0.08, -s * 0.78, t));
        ctx.stroke();
      }

      // Top safety rail (yellow)
      ctx.strokeStyle = '#e2b546';
      ctx.lineWidth = Math.max(2.5, s * 0.042);
      ctx.beginPath();
      ctx.moveTo(s * 0.28, -s * 0.78);
      ctx.lineTo(s * 0.28, -s * 1.02);
      ctx.lineTo(s * 0.44, -s * 1.02);
      ctx.lineTo(s * 0.44, -s * 0.78);
      ctx.stroke();

      // Shiny stainless-steel slide chute!
      const chuteGrad = ctx.createLinearGradient(-s * 0.65, 0, s * 0.30, -s * 0.78);
      chuteGrad.addColorStop(0, '#c8d3db');
      chuteGrad.addColorStop(0.45, '#f2f6f9');
      chuteGrad.addColorStop(1, '#aebcc6');
      ctx.fillStyle = chuteGrad;
      ctx.beginPath();
      ctx.moveTo(s * 0.28, -s * 0.78);
      ctx.quadraticCurveTo(-s * 0.14, -s * 0.35, -s * 0.62, s * 0.04);
      ctx.lineTo(-s * 0.48, s * 0.09);
      ctx.quadraticCurveTo(0.0, -s * 0.28, s * 0.42, -s * 0.74);
      ctx.closePath();
      ctx.fill();

      // Painted blue chute side edge
      ctx.strokeStyle = '#4a80a8';
      ctx.lineWidth = Math.max(2.4, s * 0.045);
      ctx.beginPath();
      ctx.moveTo(s * 0.28, -s * 0.78);
      ctx.quadraticCurveTo(-s * 0.14, -s * 0.35, -s * 0.62, s * 0.04);
      ctx.stroke();

      ctx.restore();
    }

    _drawParkBench(ctx, x, y, s) {
      ctx.save();
      ctx.translate(x, y);
      // Ground shadow
      ctx.fillStyle = 'rgba(42, 66, 34, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.11, s * 0.72, s * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cast iron legs
      ctx.strokeStyle = '#484d49';
      ctx.lineWidth = Math.max(2.2, s * 0.04);
      ctx.beginPath();
      ctx.moveTo(-s * 0.52, s * 0.08);
      ctx.lineTo(-s * 0.48, -s * 0.38);
      ctx.moveTo(s * 0.52, s * 0.08);
      ctx.lineTo(s * 0.48, -s * 0.38);
      ctx.stroke();

      // Wooden backrest slats
      ctx.fillStyle = '#a97a54';
      ctx.fillRect(-s * 0.62, -s * 0.38, s * 1.24, s * 0.11);
      ctx.fillStyle = '#976944';
      ctx.fillRect(-s * 0.62, -s * 0.24, s * 1.24, s * 0.10);

      // Wooden seat
      ctx.fillStyle = '#ba8b63';
      ctx.fillRect(-s * 0.65, -s * 0.09, s * 1.30, s * 0.09);
      ctx.restore();
    }

    _drawParkDrinkingFountain(ctx, x, y, s) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(42, 66, 34, 0.2)';
      ctx.beginPath();
      ctx.ellipse(0, s * 0.1, s * 0.32, s * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();

      // Concrete pedestal
      ctx.fillStyle = '#c8c4bb';
      ctx.fillRect(-s * 0.16, -s * 0.68, s * 0.32, s * 0.76);
      ctx.fillStyle = '#dbd7ce';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.68, s * 0.28, s * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
      // Chrome spout
      ctx.strokeStyle = '#e7edf2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-s * 0.06, -s * 0.72);
      ctx.lineTo(-s * 0.06, -s * 0.84);
      ctx.stroke();
      ctx.restore();
    }

    _drawParkSandbox(ctx, x, y, rx, ry) {
      ctx.save();
      ctx.translate(x, y);
      // Wooden border
      ctx.fillStyle = '#b48a62';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      // Warm park sand
      ctx.fillStyle = '#e6d3ad';
      ctx.beginPath();
      ctx.ellipse(0, -2, rx * 0.88, ry * 0.76, 0, 0, Math.PI * 2);
      ctx.fill();
      // Cute tiny forgotten red sand-shovel
      ctx.save();
      ctx.translate(-rx * 0.22, -ry * 0.1);
      ctx.rotate(-0.42);
      ctx.fillStyle = '#d9534f';
      ctx.fillRect(-2, -14, 4, 14);
      ctx.beginPath();
      ctx.ellipse(0, 2, 6, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }

    // Stamp newly landed petals onto the persistent pink carpet offscreen canvas!
    _flushSettledPetals(physics) {
      if (physics.settledPetalsQueue.length === 0) return;
      const ctx = this.carpetCtx;
      const w = this.w;
      const h = this.h;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      const shades = ['#ffd5e2', '#ffeaf0', '#f7b8cc', '#fff4f7'];
      while (physics.settledPetalsQueue.length > 0) {
        const p = physics.settledPetalsQueue.pop();
        const px = p.x * w;
        const py = p.y * h;
        const sz = 4.2 * p.size;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.52); // foreshortened lying flat on grass/path
        ctx.fillStyle = shades[Math.floor(p.shade * shades.length) % shades.length];
        ctx.beginPath();
        ctx.ellipse(0, 0, sz, sz * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // --- Main Render Frame ---
    render(physics, dt) {
      const ctx = this.ctx;
      const w = this.w;
      const h = this.h;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // 1. Static Park Background
      ctx.drawImage(this.bgCanvas, 0, 0, w, h);

      // 2. Soft Drifting Clouds
      this._drawClouds(ctx, dt);

      // 3. Rosy-Golden Afternoon Bloom during/after the Cherry Blossom Blizzard!
      if (physics.skyWarmth > 0.01) {
        const warm = ctx.createLinearGradient(0, 0, 0, h * 0.72);
        warm.addColorStop(0, `rgba(255, 220, 232, ${physics.skyWarmth * 0.24})`);
        warm.addColorStop(0.65, `rgba(255, 234, 218, ${physics.skyWarmth * 0.20})`);
        warm.addColorStop(1, 'rgba(255, 234, 218, 0)');
        ctx.fillStyle = warm;
        ctx.fillRect(0, 0, w, h * 0.72);
      }

      // 4. Persistent Pink Blossom Carpet Transformation (Before vs. After!)
      this._flushSettledPetals(physics);
      if (physics.carpetProgress > 0.01) {
        this._drawLushPinkCarpetBase(ctx, physics.carpetProgress);
      }
      ctx.drawImage(this.carpetCanvas, 0, 0, w, h);

      // 5. Dappled Tree Shadow & Moving Swing Ground Shadow
      const swingPivot = this.getBoughPoint(physics.swingU, physics.branchY);
      const swingLenPx = Math.min(w * 0.34, h * 0.455);
      const seatX = swingPivot.x + Math.sin(physics.swing.theta) * swingLenPx;
      const seatY = swingPivot.y + Math.cos(physics.swing.theta) * swingLenPx;

      const housePivot = this.getBoughPoint(physics.houseU, physics.branchY);
      const houseLenPx = swingLenPx * (physics.house.L / physics.swing.L);
      const houseX = housePivot.x + Math.sin(physics.house.theta) * houseLenPx;
      const houseY = housePivot.y + Math.cos(physics.house.theta) * houseLenPx;

      this._drawGroundShadows(ctx, physics, seatX, seatY, swingPivot);

      // 6. Sunlit Rain Puddle directly beneath the swing's center (theta = 0)!
      this._drawPuddle(ctx, physics, seatX, seatY, swingPivot);

      // 7. Back Layer of Cherry Blossom Canopy (flexes smoothly with cantilever bough!)
      this._drawCanopyLayer(ctx, physics, true);

      // 8. Giant Cherry Tree Trunk & Cantilever Springy Bough
      this._drawCherryTreeAndBough(ctx, physics);

      // 9. Secondary Short Wooden Birdhouse (Higher-frequency Mathieu Pendulum!)
      this._drawBirdhouse(ctx, physics, housePivot, houseX, houseY);

      // 10. Hero Wooden Park Swing + Yellow Sunhat + Verlet Red Ribbon
      this._drawWoodenSwing(ctx, physics, swingPivot, seatX, seatY);

      // 11. Real Park Sparrows & Pigeon perched/hopping on the flexing bough!
      this._drawBirds(ctx, physics);

      // 12. Front Layer of Cherry Blossom Canopy & Fresh Spring-Green Young Leaves
      this._drawCanopyLayer(ctx, physics, false);

      // 13. Soft Volumetric Komorebi Sunbeams slanting through blossoms
      this._drawSunbeams(ctx, physics);

      // 14. Sunlit Sparkle Dust at rope knot on resonant pumps
      this._drawSparkleDust(ctx, physics);

      // 15. Airborne 3D-Tumbling Cherry Blossom Petals (including full-park blizzard!)
      this._drawAirbornePetals(ctx, physics);

      // 16. Subtle organic touch feedback rings (pure light/water-like ring, zero UI text!)
      this._drawTouchRipples(ctx, dt);
    }

    _drawClouds(ctx, dt) {
      const w = this.w;
      const h = this.h;
      ctx.save();
      for (const cl of this.clouds) {
        cl.x += cl.speed * dt;
        if (cl.x > 1.18) cl.x = -0.18;
        const cx = cl.x * w;
        const cy = cl.y * h;
        const s = cl.scale * Math.min(w, h) * 0.065;
        ctx.fillStyle = 'rgba(255, 253, 248, 0.72)';
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.62, 0, Math.PI * 2);
        ctx.arc(cx + s * 0.65, cy + s * 0.08, s * 0.52, 0, Math.PI * 2);
        ctx.arc(cx - s * 0.62, cy + s * 0.12, s * 0.46, 0, Math.PI * 2);
        ctx.arc(cx + s * 0.18, cy - s * 0.25, s * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawLushPinkCarpetBase(ctx, progress) {
      const w = this.w;
      const h = this.h;
      const horizonY = h * 0.67;
      ctx.save();
      // Soft luminous pink petal blanket sweeping over the entire lawn, path, bench & slide!
      const grad = ctx.createLinearGradient(0, horizonY, 0, h);
      grad.addColorStop(0, `rgba(255, 224, 234, ${progress * 0.72})`);
      grad.addColorStop(0.35, `rgba(255, 212, 226, ${progress * 0.85})`);
      grad.addColorStop(0.8, `rgba(249, 194, 214, ${progress * 0.90})`);
      grad.addColorStop(1, `rgba(238, 174, 198, ${progress * 0.92})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 4);
      for (let x = 0; x <= w; x += 36) {
        const wave = Math.sin(x * 0.015) * 6;
        ctx.lineTo(x, horizonY + wave);
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Soft pink blossom drifts resting on top of the bench & slide!
      ctx.fillStyle = `rgba(255, 236, 242, ${progress * 0.88})`;
      const sBench = Math.min(w, h) * 0.115;
      ctx.beginPath();
      ctx.ellipse(w * 0.30, h * 0.695 - sBench * 0.11, sBench * 0.58, sBench * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sunlit dappled pink highlights on the carpet
      const shimmer = ctx.createRadialGradient(w * 0.55, h * 0.84, 20, w * 0.55, h * 0.84, w * 0.42);
      shimmer.addColorStop(0, `rgba(255, 248, 250, ${progress * 0.38})`);
      shimmer.addColorStop(1, 'rgba(255, 248, 250, 0)');
      ctx.fillStyle = shimmer;
      ctx.fillRect(0, horizonY, w, h - horizonY);
      ctx.restore();
    }

    _drawGroundShadows(ctx, physics, seatX, seatY, swingPivot) {
      const w = this.w;
      const h = this.h;
      const groundY = h * 0.875;
      ctx.save();

      // Big cherry tree dappled canopy shadow on the left-center lawn
      const shadowShift = physics.branchY * 18;
      const treeShade = ctx.createRadialGradient(
        w * 0.22, groundY + 12, w * 0.04,
        w * 0.28, groundY + shadowShift * 0.4, w * 0.34
      );
      const shadeAlpha = lerp(0.18, 0.08, 1 - physics.canopyFullness);
      treeShade.addColorStop(0, `rgba(48, 62, 54, ${shadeAlpha})`);
      treeShade.addColorStop(1, 'rgba(48, 62, 54, 0)');
      ctx.fillStyle = treeShade;
      ctx.beginPath();
      ctx.ellipse(w * 0.26, groundY + 8, w * 0.34, h * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dynamic moving ground shadow directly under the swinging wooden seat!
      const heightAboveGround = clamp((groundY - seatY) / (h * 0.65), 0.1, 1.3);
      const shadowAlpha = clamp(0.32 - heightAboveGround * 0.22, 0.05, 0.32);
      const shadowRx = (26 + heightAboveGround * 28) * (w / 1194);
      const shadowRy = (6 + heightAboveGround * 5) * (h / 834);
      ctx.fillStyle = `rgba(38, 52, 46, ${shadowAlpha})`;
      ctx.beginPath();
      ctx.ellipse(seatX, groundY, shadowRx, shadowRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawPuddle(ctx, physics, seatX, seatY, swingPivot) {
      const w = this.w;
      const h = this.h;
      const px = w * 0.61;
      const py = h * 0.875;
      const rx = w * 0.145;
      const ry = h * 0.042;

      ctx.save();
      // Wet darkened soil rim around the rain puddle
      ctx.fillStyle = physics.carpetProgress > 0.5
        ? 'rgba(196, 148, 164, 0.48)'
        : 'rgba(98, 86, 68, 0.34)';
      ctx.beginPath();
      ctx.ellipse(px, py + 2, rx * 1.07, ry * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      // Clip to organic puddle shape
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      ctx.save();
      ctx.clip();

      // Reflected spring sky + warm pink blossom reflection in the water!
      const waterGrad = ctx.createLinearGradient(px - rx, py - ry, px + rx, py + ry);
      if (physics.carpetProgress > 0.35) {
        waterGrad.addColorStop(0, '#c6dcf0');
        waterGrad.addColorStop(0.5, '#f2d9e4');
        waterGrad.addColorStop(1, '#b8d2ea');
      } else {
        waterGrad.addColorStop(0, '#8cc0e6');
        waterGrad.addColorStop(0.5, '#c6e2f5');
        waterGrad.addColorStop(1, '#7ab0d8');
      }
      ctx.fillStyle = waterGrad;
      ctx.fillRect(px - rx, py - ry, rx * 2, ry * 2);

      // Soft reflected cherry blossoms shimmering in the puddle
      ctx.fillStyle = `rgba(255, 222, 234, ${0.42 * physics.canopyFullness + 0.15})`;
      ctx.beginPath();
      ctx.ellipse(px - rx * 0.25, py - ry * 0.1, rx * 0.55, ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      // Inverted shimmering reflection of the swinging seat & yellow sunhat!
      const refAlpha = clamp(0.32 - Math.abs(physics.swing.theta) * 0.16, 0.05, 0.32);
      ctx.fillStyle = `rgba(122, 86, 56, ${refAlpha})`;
      ctx.beginPath();
      ctx.ellipse(seatX, py + (py - seatY) * 0.07, 22, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(246, 206, 62, ${refAlpha * 0.9})`;
      ctx.beginPath();
      ctx.ellipse(seatX + 16, py + (py - seatY) * 0.05, 9, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle natural sun-glint right at theta = 0 when the swing passes through bottom!
      // Acts as an organic, zero-UI visual cue for the 2*omega0 parametric pumping beat!
      const bottomGlint = Math.max(physics.swing.bottomPulse, clamp(1 - Math.abs(physics.swing.theta) / 0.24, 0, 1) * 0.45);
      if (bottomGlint > 0.04) {
        const glint = ctx.createRadialGradient(px, py, 2, px, py, rx * 0.52);
        glint.addColorStop(0, `rgba(255, 253, 240, ${bottomGlint * 0.65})`);
        glint.addColorStop(0.5, `rgba(255, 246, 220, ${bottomGlint * 0.22})`);
        glint.addColorStop(1, 'rgba(255, 250, 230, 0)');
        ctx.fillStyle = glint;
        ctx.fillRect(px - rx, py - ry, rx * 2, ry * 2);
      }

      // Concentric water ripples!
      for (const r of physics.ripples) {
        const t = r.age / r.maxAge;
        const radX = (0.012 + t * r.maxR) * w;
        const radY = radX * (ry / rx);
        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - t) * r.alpha})`;
        ctx.lineWidth = 1.6 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.ellipse(r.x * w, r.y * h, radX, radY, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Floating cherry petals on the water (transforms into swirling pink hanaikada raft!)
      const shades = ['#ffd5e2', '#fff1f5', '#f7b6cb', '#ffe3ec'];
      for (const pp of physics.puddlePetals) {
        const fx = px + Math.cos(pp.angle) * pp.radius * rx * 0.88;
        const fy = py + Math.sin(pp.angle) * pp.radius * ry * 0.84;
        const sz = 4.6 * pp.size;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(pp.rot);
        ctx.scale(1, 0.55);
        ctx.fillStyle = shades[Math.floor(pp.shade * shades.length) % shades.length];
        ctx.beginPath();
        ctx.ellipse(0, 0, sz, sz * 0.66, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore(); // end puddle clip

      // Crisp specular highlight rim along front edge of puddle
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, 0, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }

    _drawCherryTreeAndBough(ctx, physics) {
      const w = this.w;
      const h = this.h;
      ctx.save();

      // 1. Massive Ancient Cherry Tree Trunk on the left edge
      const trunkGrad = ctx.createLinearGradient(0, 0, w * 0.14, 0);
      trunkGrad.addColorStop(0, '#362724');
      trunkGrad.addColorStop(0.55, '#523b36');
      trunkGrad.addColorStop(0.88, '#6e524a');
      trunkGrad.addColorStop(1, '#4a3530');

      ctx.fillStyle = trunkGrad;
      ctx.beginPath();
      ctx.moveTo(-w * 0.02, h * 0.95);
      ctx.quadraticCurveTo(w * 0.04, h * 0.82, w * 0.02, h * 0.48);
      ctx.quadraticCurveTo(w * 0.01, h * 0.20, -w * 0.02, -h * 0.02);
      ctx.lineTo(w * 0.115, -h * 0.02);
      ctx.quadraticCurveTo(w * 0.105, h * 0.24, w * 0.118, h * 0.52);
      ctx.quadraticCurveTo(w * 0.132, h * 0.78, w * 0.175, h * 0.93);
      ctx.quadraticCurveTo(w * 0.08, h * 0.97, -w * 0.02, h * 0.95);
      ctx.closePath();
      ctx.fill();

      // Characteristic real cherry-bark horizontal lenticels (皮目) & moss near base
      ctx.strokeStyle = 'rgba(210, 178, 165, 0.22)';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 24; i++) {
        const ly = h * (0.06 + i * 0.036);
        const lx = w * (0.02 + ((i * 37) % 10) * 0.004);
        const len = w * (0.028 + ((i * 19) % 7) * 0.005);
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.quadraticCurveTo(lx + len * 0.5, ly + 2, lx + len, ly - 1);
        ctx.stroke();
      }
      // Subtle soft green moss at root
      ctx.fillStyle = 'rgba(98, 128, 66, 0.34)';
      ctx.beginPath();
      ctx.ellipse(w * 0.09, h * 0.88, w * 0.038, h * 0.022, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // 2. The Hero Springy Cantilever Bough!
      // Sample 24 points along cantilever curve so bending looks smoothly organic
      const samples = 24;
      const pts = [];
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const p = this.getBoughPoint(u, physics.branchY);
        const thickness = lerp(Math.min(w, h) * 0.044, Math.min(w, h) * 0.011, Math.pow(u, 0.78));
        pts.push({ x: p.x, y: p.y, r: thickness });
      }

      // Draw tapered bough polygon
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const p = pts[i];
        if (i === 0) ctx.moveTo(p.x, p.y - p.r);
        else ctx.lineTo(p.x, p.y - p.r);
      }
      for (let i = samples; i >= 0; i--) {
        const p = pts[i];
        ctx.lineTo(p.x, p.y + p.r);
      }
      ctx.closePath();

      const boughGrad = ctx.createLinearGradient(0, h * 0.14, 0, h * 0.34);
      boughGrad.addColorStop(0, '#74564d'); // sunlit upper bark
      boughGrad.addColorStop(0.55, '#523a34');
      boughGrad.addColorStop(1, '#362622'); // shaded underside
      ctx.fillStyle = boughGrad;
      ctx.fill();

      // Sunlit top rim along the bough
      ctx.strokeStyle = 'rgba(232, 198, 182, 0.34)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const p = pts[i];
        if (i === 0) ctx.moveTo(p.x, p.y - p.r + 1.5);
        else ctx.lineTo(p.x, p.y - p.r + 1.5);
      }
      ctx.stroke();

      // Secondary upper twigs branching upward into the canopy
      const twigUs = [0.22, 0.42, 0.62, 0.82, 0.94];
      ctx.strokeStyle = '#4e3832';
      ctx.lineCap = 'round';
      for (let idx = 0; idx < twigUs.length; idx++) {
        const u = twigUs[idx];
        const bp = this.getBoughPoint(u, physics.branchY);
        const dir = idx % 2 === 0 ? -1 : 1;
        ctx.lineWidth = lerp(8, 3.2, u);
        ctx.beginPath();
        ctx.moveTo(bp.x, bp.y);
        ctx.quadraticCurveTo(
          bp.x + w * 0.04 * dir,
          bp.y - h * 0.07,
          bp.x + w * 0.085 * dir,
          bp.y - h * 0.11
        );
        ctx.stroke();
      }

      // Subtle golden glow on the swing's hemp rope knot when pumping resonates!
      const swP = this.getBoughPoint(physics.swingU, physics.branchY);
      if (physics.swing.resonanceFlash > 0.05) {
        const glow = ctx.createRadialGradient(swP.x, swP.y, 4, swP.x, swP.y, 42);
        glow.addColorStop(0, `rgba(255, 240, 192, ${physics.swing.resonanceFlash * 0.68})`);
        glow.addColorStop(1, 'rgba(255, 240, 192, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(swP.x, swP.y, 42, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawCanopyLayer(ctx, physics, isBack) {
      const w = this.w;
      const h = this.h;
      const scaleUnit = Math.min(w, h) * 0.19;
      ctx.save();

      for (const cl of this.canopyClusters) {
        if (cl.back !== isBack) continue;
        const bp = this.getBoughPoint(cl.u, physics.branchY);
        const sway = Math.sin(physics.elapsed * 1.4 + cl.phase) * 3.5 + physics.blizzardShake * Math.sin(physics.elapsed * 32 + cl.phase) * 8;
        const cx = bp.x + cl.ox * w + sway;
        const cy = bp.y + cl.oy * h;
        const sz = cl.s * scaleUnit;

        // Fresh spring-green young leaves appear underneath as pink blossoms shed!
        const leafAlpha = clamp((1 - physics.canopyFullness) * 1.15, 0, 0.92);
        if (leafAlpha > 0.04) {
          const leafSp = this.leafSprites[cl.sp % this.leafSprites.length];
          ctx.globalAlpha = leafAlpha;
          ctx.drawImage(leafSp, cx - sz * 0.46, cy - sz * 0.40, sz * 0.92, sz * 0.80);
        }

        // Cherry blossom puff shrinks & thins realistically during the blizzard!
        const localFullness = clamp((physics.canopyFullness - cl.shedOrder * 0.25) / 0.75, 0.16, 1.0);
        const sprite = this.blossomSprites[cl.sp % this.blossomSprites.length];
        const bSz = sz * lerp(0.45, 1.0, localFullness);
        ctx.globalAlpha = lerp(0.28, 0.97, localFullness);
        ctx.drawImage(sprite, cx - bSz * 0.56, cy - bSz * 0.49, bSz * 1.12, bSz * 0.98);
      }

      ctx.globalAlpha = 1;
      ctx.restore();
    }

    _drawBirdhouse(ctx, physics, pivot, hx, hy) {
      const s = Math.min(this.w, this.h) * 0.056;
      ctx.save();

      // Rope knot on bough
      ctx.strokeStyle = '#9c805d';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(pivot.x - 4, pivot.y - 8);
      ctx.lineTo(pivot.x + 4, pivot.y + 8);
      ctx.stroke();

      // Jute cord
      ctx.strokeStyle = '#b49872';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(pivot.x, pivot.y + 4);
      ctx.lineTo(hx, hy - s * 0.45);
      ctx.stroke();

      // Wooden birdhouse rotated by its true Mathieu angle!
      ctx.translate(hx, hy);
      ctx.rotate(-physics.house.theta);

      // Subtle warm shimmer when fast-tapping hits the birdhouse's higher Mathieu resonance!
      if (physics.house.resonanceFlash > 0.08) {
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, s * 1.1);
        g.addColorStop(0, `rgba(255, 242, 196, ${physics.house.resonanceFlash * 0.48})`);
        g.addColorStop(1, 'rgba(255, 242, 196, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, s * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cedar box body
      ctx.fillStyle = '#c89a6c';
      ctx.strokeStyle = '#735032';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.rect(-s * 0.44, -s * 0.22, s * 0.88, s * 0.78);
      ctx.fill();
      ctx.stroke();

      // Side shading
      ctx.fillStyle = 'rgba(72, 44, 24, 0.14)';
      ctx.fillRect(s * 0.14, -s * 0.22, s * 0.30, s * 0.78);

      // Pitched dark-reddish cedar roof
      ctx.fillStyle = '#8b4e3c';
      ctx.beginPath();
      ctx.moveTo(-s * 0.62, -s * 0.16);
      ctx.lineTo(0, -s * 0.62);
      ctx.lineTo(s * 0.62, -s * 0.16);
      ctx.lineTo(s * 0.50, -s * 0.06);
      ctx.lineTo(0, -s * 0.46);
      ctx.lineTo(-s * 0.50, -s * 0.06);
      ctx.closePath();
      ctx.fill();

      // Round entrance hole
      ctx.fillStyle = '#36231a';
      ctx.beginPath();
      ctx.arc(0, s * 0.06, s * 0.16, 0, Math.PI * 2);
      ctx.fill();

      // Little wooden perch dowel
      ctx.fillStyle = '#8f623d';
      ctx.beginPath();
      ctx.roundRect(-s * 0.08, s * 0.28, s * 0.16, s * 0.08, 3);
      ctx.fill();

      ctx.restore();
    }

    _drawWoodenSwing(ctx, physics, pivot, seatX, seatY) {
      const s = Math.min(this.w, this.h) * 0.075;
      const th = physics.swing.theta;
      ctx.save();

      // Two slightly separated hemp ropes for realistic 3D wooden plank swing look
      const dx = Math.cos(th);
      const dy = -Math.sin(th);
      const topSep = s * 0.16;
      const seatSep = s * 0.44;

      const lx1 = pivot.x - topSep, ly1 = pivot.y + 4;
      const rx1 = pivot.x + topSep, ry1 = pivot.y + 4;
      const lx2 = seatX - dx * seatSep, ly2 = seatY - dy * seatSep;
      const rx2 = seatX + dx * seatSep, ry2 = seatY + dy * seatSep;

      // Hemp rope wraps knotted firmly around the cherry bough
      ctx.strokeStyle = '#a8875b';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      for (const kx of [lx1, rx1]) {
        ctx.beginPath();
        ctx.moveTo(kx - 4, pivot.y - 11);
        ctx.lineTo(kx + 4, pivot.y + 11);
        ctx.stroke();
      }

      // Draw twisted hemp ropes (back rope slightly darker for depth)
      const drawRope = (x1, y1, x2, y2, color, width) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        // Twisted highlight dashes
        ctx.strokeStyle = 'rgba(246, 232, 204, 0.42)';
        ctx.lineWidth = width * 0.45;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
      };

      drawRope(lx1, ly1, lx2, ly2, '#9c7e54', 4.6);
      drawRope(rx1, ry1, rx2, ry2, '#b8986b', 5.2);

      // Fluttering Red Ribbon (Verlet cloth chain!) trailing from the yellow sunhat
      if (physics.ribbonInitialized) {
        ctx.save();
        ctx.strokeStyle = '#d94848';
        ctx.lineWidth = 4.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < physics.ribbon.length; i++) {
          const rp = physics.ribbon[i];
          const px = rp.x * this.w;
          const py = rp.y * this.h;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 165, 165, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      // Weathered wooden swing seat
      ctx.save();
      ctx.translate(seatX, seatY);
      ctx.rotate(-th);

      // Wooden plank body with warm sunlight top & shaded underside
      const plankW = s * 1.24;
      const plankH = s * 0.24;
      const woodGrad = ctx.createLinearGradient(0, -plankH * 0.5, 0, plankH * 0.5);
      woodGrad.addColorStop(0, '#cfa06e');
      woodGrad.addColorStop(0.55, '#b27f4d');
      woodGrad.addColorStop(1, '#7c5330');
      ctx.fillStyle = woodGrad;
      ctx.strokeStyle = '#5e3c20';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-plankW * 0.5, -plankH * 0.5, plankW, plankH, 5);
      ctx.fill();
      ctx.stroke();

      // Wood grain lines
      ctx.strokeStyle = 'rgba(84, 52, 26, 0.25)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-plankW * 0.42, -2);
      ctx.lineTo(plankW * 0.42, -2);
      ctx.moveTo(-plankW * 0.36, 3);
      ctx.lineTo(plankW * 0.36, 3);
      ctx.stroke();

      // Rope knots under the plank
      ctx.fillStyle = '#9c7e54';
      ctx.beginPath();
      ctx.arc(-seatSep, plankH * 0.55, 5, 0, Math.PI * 2);
      ctx.arc(seatSep, plankH * 0.55, 5, 0, Math.PI * 2);
      ctx.fill();

      // Cheerful real Yellow Kindergarten Sunhat (黄色い帽子) tied naturally onto the right rope!
      ctx.save();
      ctx.translate(seatSep * 0.55, -plankH * 0.5 - s * 0.14);
      ctx.rotate(0.16);
      // Hat brim
      ctx.fillStyle = '#f2c738';
      ctx.strokeStyle = '#b98b18';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, s * 0.08, s * 0.38, s * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Hat dome
      const hatGrad = ctx.createRadialGradient(-s * 0.08, -s * 0.08, 2, 0, 0, s * 0.32);
      hatGrad.addColorStop(0, '#ffe473');
      hatGrad.addColorStop(0.7, '#f2c12e');
      hatGrad.addColorStop(1, '#d39f17');
      ctx.fillStyle = hatGrad;
      ctx.beginPath();
      ctx.arc(0, s * 0.06, s * 0.24, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Red hatband
      ctx.strokeStyle = '#d94848';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-s * 0.23, s * 0.04);
      ctx.quadraticCurveTo(0, s * 0.09, s * 0.23, s * 0.04);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
      ctx.restore();
    }

    _drawBirds(ctx, physics) {
      const w = this.w;
      const h = this.h;
      const baseScale = Math.min(w, h) * 0.026;

      for (const b of physics.birds) {
        if (!b.present && !b.arriving) continue;
        const bp = this.getBoughPoint(b.u, physics.branchY);
        const branchThick = lerp(Math.min(w, h) * 0.044, Math.min(w, h) * 0.011, Math.pow(b.u, 0.78));

        let bx, by, wingFlap = 0;
        if (b.arriving) {
          const t = b.flyProgress;
          const ease = 1 - Math.pow(1 - t, 3);
          bx = lerp(b.flyFromX * w, bp.x, ease);
          by = lerp(b.flyFromY * h, bp.y - branchThick, ease) - Math.sin(t * Math.PI) * h * 0.08;
          wingFlap = Math.sin(b.wingPhase);
        } else {
          bx = bp.x;
          by = bp.y - branchThick - b.hopY * h * 0.22;
          wingFlap = (b.hopY > 0.01 || b.spookedTime > 0) ? Math.sin(b.wingPhase) : 0;
        }

        ctx.save();
        ctx.translate(bx, by);
        const dir = b.arriving ? (bp.x > b.flyFromX * w ? 1 : -1) : b.facing;
        ctx.scale(dir, 1);

        const s = b.species === 'pigeon' ? baseScale * 1.48 : baseScale;
        const sqY = 1 - b.squash * 0.16;
        const sqX = 1 + b.squash * 0.12;
        ctx.scale(sqX, sqY);

        if (b.species === 'pigeon') {
          this._drawPigeonShape(ctx, s, wingFlap);
        } else {
          this._drawSparrowShape(ctx, s, wingFlap);
        }
        ctx.restore();
      }
    }

    _drawSparrowShape(ctx, s, wingFlap) {
      // Cute plump real Japanese sparrow (スズメ)
      // Tiny legs
      ctx.strokeStyle = '#6c5244';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-s * 0.15, 0);
      ctx.lineTo(-s * 0.18, -s * 0.24);
      ctx.moveTo(s * 0.12, 0);
      ctx.lineTo(s * 0.08, -s * 0.24);
      ctx.stroke();

      // Tail
      ctx.fillStyle = '#6b4730';
      ctx.beginPath();
      ctx.moveTo(-s * 0.52, -s * 0.45);
      ctx.lineTo(-s * 1.08, -s * 0.68);
      ctx.lineTo(-s * 0.96, -s * 0.34);
      ctx.closePath();
      ctx.fill();

      // Plump pale belly + chestnut back
      ctx.fillStyle = '#ede3d5';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.50, s * 0.62, s * 0.46, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Chestnut-brown back & cap
      ctx.fillStyle = '#8b5736';
      ctx.beginPath();
      ctx.ellipse(-s * 0.08, -s * 0.62, s * 0.56, s * 0.34, -0.18, Math.PI, Math.PI * 2);
      ctx.fill();

      // Head
      ctx.fillStyle = '#efe6da';
      ctx.beginPath();
      ctx.arc(s * 0.46, -s * 0.84, s * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7e482b';
      ctx.beginPath();
      ctx.arc(s * 0.44, -s * 0.88, s * 0.34, Math.PI * 1.05, Math.PI * 1.98);
      ctx.fill();

      // Iconic sparrow black cheek dot & bright eye
      ctx.fillStyle = '#261d19';
      ctx.beginPath();
      ctx.arc(s * 0.42, -s * 0.74, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s * 0.60, -s * 0.88, s * 0.065, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s * 0.62, -s * 0.90, s * 0.022, 0, Math.PI * 2);
      ctx.fill();

      // Little beak
      ctx.fillStyle = '#3a2d26';
      ctx.beginPath();
      ctx.moveTo(s * 0.76, -s * 0.84);
      ctx.lineTo(s * 1.02, -s * 0.79);
      ctx.lineTo(s * 0.76, -s * 0.72);
      ctx.closePath();
      ctx.fill();

      // Wing (flaps when hopping/flying!)
      ctx.save();
      ctx.translate(-s * 0.04, -s * 0.56);
      ctx.rotate(wingFlap * 0.75 - 0.1);
      ctx.fillStyle = '#78482a';
      ctx.beginPath();
      ctx.ellipse(-s * 0.14, 0, s * 0.42, s * 0.21, 0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawPigeonShape(ctx, s, wingFlap) {
      // Plump real park rock dove / pigeon (ドバト)
      ctx.strokeStyle = '#b95c5c';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-s * 0.12, 0);
      ctx.lineTo(-s * 0.14, -s * 0.24);
      ctx.moveTo(s * 0.12, 0);
      ctx.lineTo(s * 0.10, -s * 0.24);
      ctx.stroke();

      // Tail
      ctx.fillStyle = '#5e6872';
      ctx.beginPath();
      ctx.moveTo(-s * 0.48, -s * 0.42);
      ctx.lineTo(-s * 1.12, -s * 0.55);
      ctx.lineTo(-s * 1.02, -s * 0.28);
      ctx.closePath();
      ctx.fill();

      // Plump dove-grey body
      ctx.fillStyle = '#9aa5b0';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.52, s * 0.64, s * 0.44, -0.15, 0, Math.PI * 2);
      ctx.fill();

      // Iridescent green-violet neck sheen
      ctx.fillStyle = '#6f8f82';
      ctx.beginPath();
      ctx.ellipse(s * 0.38, -s * 0.78, s * 0.24, s * 0.28, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // Head
      ctx.fillStyle = '#7c8793';
      ctx.beginPath();
      ctx.arc(s * 0.46, -s * 1.02, s * 0.26, 0, Math.PI * 2);
      ctx.fill();

      // Eye + beak
      ctx.fillStyle = '#e59a32';
      ctx.beginPath();
      ctx.arc(s * 0.55, -s * 1.04, s * 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f1c1c';
      ctx.beginPath();
      ctx.arc(s * 0.56, -s * 1.04, s * 0.032, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4e5257';
      ctx.beginPath();
      ctx.moveTo(s * 0.68, -s * 1.01);
      ctx.lineTo(s * 0.92, -s * 0.95);
      ctx.lineTo(s * 0.68, -s * 0.91);
      ctx.closePath();
      ctx.fill();

      // Wing with iconic double dark pigeon bars
      ctx.save();
      ctx.translate(-s * 0.06, -s * 0.56);
      ctx.rotate(wingFlap * 0.72);
      ctx.fillStyle = '#85909b';
      ctx.beginPath();
      ctx.ellipse(-s * 0.10, 0, s * 0.46, s * 0.22, 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3b4248';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-s * 0.22, -s * 0.14);
      ctx.lineTo(-s * 0.14, s * 0.14);
      ctx.moveTo(-s * 0.36, -s * 0.12);
      ctx.lineTo(-s * 0.28, s * 0.12);
      ctx.stroke();
      ctx.restore();
    }

    _drawSunbeams(ctx, physics) {
      const w = this.w;
      const h = this.h;
      const shift = physics.branchY * 32;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const beams = [
        { x: 0.20, width: 0.13, alpha: 0.11 },
        { x: 0.44, width: 0.16, alpha: 0.10 },
        { x: 0.66, width: 0.11, alpha: 0.085 },
      ];
      for (const bm of beams) {
        const bx = bm.x * w + shift;
        const grad = ctx.createLinearGradient(bx, 0, bx + w * 0.22, h * 0.88);
        const boost = 1 + physics.skyWarmth * 0.45;
        grad.addColorStop(0, `rgba(255, 250, 226, ${bm.alpha * boost})`);
        grad.addColorStop(0.65, `rgba(255, 244, 218, ${bm.alpha * 0.42 * boost})`);
        grad.addColorStop(1, 'rgba(255, 244, 218, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx + bm.width * w, 0);
        ctx.lineTo(bx + bm.width * w + w * 0.26, h * 0.92);
        ctx.lineTo(bx + w * 0.20, h * 0.92);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    _drawSparkleDust(ctx, physics) {
      if (physics.sparkleDust.length === 0) return;
      const w = this.w;
      const h = this.h;
      ctx.save();
      for (const sp of physics.sparkleDust) {
        const t = sp.life / sp.maxLife;
        const a = Math.sin(t * Math.PI) * 0.85;
        ctx.fillStyle = `rgba(255, 248, 216, ${a})`;
        ctx.beginPath();
        ctx.arc(sp.x * w, sp.y * h, sp.size * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawAirbornePetals(ctx, physics) {
      const w = this.w;
      const h = this.h;
      const shades = ['#ffd3e1', '#ffedf2', '#f7b2c8', '#ffffff'];
      ctx.save();
      for (const p of physics.petals) {
        const px = p.x * w;
        const py = p.y * h;
        const sz = (5.2 + (p.isBlizzard ? 1.5 : 0)) * p.size;
        const flipScale = 0.25 + 0.75 * Math.abs(Math.cos(p.flip));

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.scale(1, flipScale);

        ctx.fillStyle = shades[Math.floor(p.shade * shades.length) % shades.length];
        // Iconic cherry blossom petal teardrop with delicate notch
        ctx.beginPath();
        ctx.moveTo(-sz * 0.8, 0);
        ctx.quadraticCurveTo(0, -sz * 0.72, sz * 0.82, -sz * 0.2);
        ctx.lineTo(sz * 0.56, 0);
        ctx.lineTo(sz * 0.82, sz * 0.2);
        ctx.quadraticCurveTo(0, sz * 0.72, -sz * 0.8, 0);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    _drawTouchRipples(ctx, dt) {
      if (this.touchRipples.length === 0) return;
      ctx.save();
      for (let i = this.touchRipples.length - 1; i >= 0; i--) {
        const r = this.touchRipples[i];
        r.age += dt;
        if (r.age >= r.maxAge) {
          this.touchRipples.splice(i, 1);
          continue;
        }
        const t = r.age / r.maxAge;
        const rad = 10 + t * 56;
        ctx.strokeStyle = r.goodPhase
          ? `rgba(255, 242, 206, ${(1 - t) * 0.65})`
          : `rgba(255, 255, 255, ${(1 - t) * 0.42})`;
        ctx.lineWidth = 2.4 * (1 - t);
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  window.ParkRenderer = ParkRenderer;
})();
