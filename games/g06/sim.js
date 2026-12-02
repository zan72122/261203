(function () {
  'use strict';

  const GRID_W = 64;
  const GRID_H = 40;
  const DENS_W = 104;
  const DENS_H = 64;
  const ICE_SEGS = 32;
  const MAX_PARTICLES = 3600;

  // Box-Muller normal random cache
  let spareRand = null;
  function randn() {
    if (spareRand !== null) {
      const v = spareRand;
      spareRand = null;
      return v;
    }
    let u = 0, v = 0, s = 0;
    do {
      u = Math.random() * 2 - 1;
      v = Math.random() * 2 - 1;
      s = u * u + v * v;
    } while (s >= 1 || s === 0);
    const m = Math.sqrt((-2.0 * Math.log(s)) / s);
    spareRand = v * m;
    return u * m;
  }

  class G06Sim {
    constructor(audio) {
      this.audio = audio;

      // Velocity and temperature grids
      this.GRID_W = GRID_W;
      this.GRID_H = GRID_H;
      this.vx = new Float32Array(GRID_W * GRID_H);
      this.vy = new Float32Array(GRID_W * GRID_H);
      this.vxTmp = new Float32Array(GRID_W * GRID_H);
      this.vyTmp = new Float32Array(GRID_W * GRID_H);
      this.temp = new Float32Array(GRID_W * GRID_H);
      this.tempTmp = new Float32Array(GRID_W * GRID_H);

      // Macroscopic density grids (computed directly from Brownian particles)
      this.DENS_W = DENS_W;
      this.DENS_H = DENS_H;
      this.densR = new Float32Array(DENS_W * DENS_H);
      this.densB = new Float32Array(DENS_W * DENS_H);
      this.densG = new Float32Array(DENS_W * DENS_H);
      this.densInstR = new Float32Array(DENS_W * DENS_H);
      this.densInstB = new Float32Array(DENS_W * DENS_H);
      this.densInstG = new Float32Array(DENS_W * DENS_H);

      // Brownian particles (TypedArrays)
      this.MAX_PARTICLES = MAX_PARTICLES;
      this.pCount = 0;
      this.pCursor = 0;
      this.pU = new Float32Array(MAX_PARTICLES);
      this.pV = new Float32Array(MAX_PARTICLES);
      this.pPrevU = new Float32Array(MAX_PARTICLES);
      this.pPrevV = new Float32Array(MAX_PARTICLES);
      this.pVx = new Float32Array(MAX_PARTICLES);
      this.pVy = new Float32Array(MAX_PARTICLES);
      this.pSpecies = new Uint8Array(MAX_PARTICLES); // 0: ruby, 1: sapphire, 2: gold
      this.pRadius = new Float32Array(MAX_PARTICLES);
      this.pPhase = new Float32Array(MAX_PARTICLES);

      // Ice wall segments along center u = 0.5
      this.ICE_SEGS = ICE_SEGS;
      this.iceThickness = new Float32Array(ICE_SEGS);
      this.iceBaseShape = new Float32Array(ICE_SEGS);
      this.iceCracks = new Float32Array(ICE_SEGS);

      this.reset();
    }

    reset() {
      this.time = 0;
      this.avgTemp = 0.06;
      this.heatProgress = 0; // 0 -> 1 triggers big hot teapot pour!
      this.pourState = 'idle'; // 'idle' | 'lifting' | 'pouring' | 'returning' | 'done'
      this.pourTimer = 0;
      this.teapotNudge = 0;
      this.teapotWaterLevel = 0.86;
      this.condensation = 0; // Foggy glass rim after hot pour
      this.thermalWaveRadius = 0;
      this.thermalWaveAlpha = 0;

      // Clear fields
      this.vx.fill(0);
      this.vy.fill(0);
      this.temp.fill(0.06);
      this.densR.fill(0);
      this.densB.fill(0);
      this.densG.fill(0);

      // Build organic crystalline ice wall down the center
      for (let j = 0; j < ICE_SEGS; j++) {
        const edge = Math.min(j, ICE_SEGS - 1 - j) / 4;
        const organic = 0.88 + 0.14 * Math.sin(j * 0.72 + 0.4) + 0.06 * Math.cos(j * 1.9);
        this.iceBaseShape[j] = Math.min(1.05, organic * (edge < 1 ? 0.94 + 0.06 * edge : 1));
        this.iceThickness[j] = this.iceBaseShape[j];
        this.iceCracks[j] = 0;
      }

      // Reset particles
      this.pCount = 0;
      this.pCursor = 0;

      // Solid dissolving sugar crystals resting in the dish
      this.crystals = [];
      // Flying crystals arcing from porcelain bowls into dish
      this.flyingCrystals = [];
      // Interactive water ripples
      this.ripples = [];
      // Melting ice chips / sparkles
      this.iceSparkles = [];
      // Rising steam particles (teapot + dish)
      this.steam = [];
      // Internal teapot rising bubbles
      this.teapotBubbles = [];
      for (let i = 0; i < 16; i++) {
        this.teapotBubbles.push({
          x: (Math.random() - 0.5) * 0.72,
          y: Math.random(),
          r: 1.5 + Math.random() * 2.8,
          speed: 0.25 + Math.random() * 0.45
        });
      }

      // Seed neat separated initial crystals:
      // Left chamber: Ruby-Red sugar crystals
      this._addCrystal(0.21, 0.36, 0, 1.0);
      this._addCrystal(0.16, 0.55, 0, 0.95);
      this._addCrystal(0.27, 0.66, 0, 0.92);

      // Right chamber: Sapphire-Blue sugar crystals
      this._addCrystal(0.79, 0.36, 1, 1.0);
      this._addCrystal(0.84, 0.55, 1, 0.95);
      this._addCrystal(0.73, 0.66, 1, 0.92);

      // Pre-seed gentle initial halo of Brownian particles around the initial crystals
      // so the scene is immediately vivid, alive, and unmistakably separated (Red | ICE | Blue)
      for (let i = 0; i < 300; i++) {
        const c = this.crystals[i % 3];
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.abs(randn()) * 0.055;
        this.spawnParticle(
          Math.max(0.03, Math.min(0.43, c.u + Math.cos(ang) * rad)),
          Math.max(0.05, Math.min(0.95, c.v + Math.sin(ang) * rad * 1.4)),
          0
        );
      }
      for (let i = 0; i < 300; i++) {
        const c = this.crystals[3 + (i % 3)];
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.abs(randn()) * 0.055;
        this.spawnParticle(
          Math.max(0.57, Math.min(0.97, c.u + Math.cos(ang) * rad)),
          Math.max(0.05, Math.min(0.95, c.v + Math.sin(ang) * rad * 1.4)),
          1
        );
      }

      // Immediately accumulate initial density field so frame 0 looks crisp
      for (let k = 0; k < 5; k++) {
        this._updateDensityField(0.45);
      }
    }

    _addCrystal(u, v, species, mass = 1.0) {
      const facets = [];
      const n = 6 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
        const r = 0.78 + Math.random() * 0.32;
        facets.push({ a, r });
      }
      this.crystals.push({
        u,
        v,
        species,
        mass,
        initialMass: mass,
        rot: Math.random() * Math.PI * 2,
        facets,
        emitAccum: 0,
        fizz: 0
      });
    }

    spawnParticle(u, v, species, vx = 0, vy = 0) {
      let idx;
      if (this.pCount < MAX_PARTICLES) {
        idx = this.pCount++;
      } else {
        idx = this.pCursor;
        this.pCursor = (this.pCursor + 1) % MAX_PARTICLES;
      }
      this.pU[idx] = u;
      this.pV[idx] = v;
      this.pPrevU[idx] = u;
      this.pPrevV[idx] = v;
      this.pVx[idx] = vx;
      this.pVy[idx] = vy;
      this.pSpecies[idx] = species;
      this.pRadius[idx] = 0.65 + Math.random() * 1.15;
      this.pPhase[idx] = Math.random() * Math.PI * 2;
    }

    // Launch a crystal from a bowl (screen coords handled in renderer/main via start/end normalized)
    launchCrystalFromBowl(species, startX, startY, targetU, targetV) {
      // Avoid landing directly inside thick ice wall
      let u = Math.max(0.06, Math.min(0.94, targetU));
      let v = Math.max(0.08, Math.min(0.92, targetV));
      const seg = Math.min(ICE_SEGS - 1, Math.max(0, Math.floor(v * ICE_SEGS)));
      if (this.iceThickness[seg] > 0.08 && Math.abs(u - 0.5) < 0.06) {
        u = u < 0.5 ? 0.42 : 0.58;
      }
      this.flyingCrystals.push({
        species,
        startX,
        startY,
        targetU: u,
        targetV: v,
        t: 0,
        duration: 0.36,
        rot: Math.random() * Math.PI * 2
      });
    }

    dropCrystalDirectly(u, v, species) {
      let cu = Math.max(0.06, Math.min(0.94, u));
      let cv = Math.max(0.08, Math.min(0.92, v));
      const seg = Math.min(ICE_SEGS - 1, Math.max(0, Math.floor(cv * ICE_SEGS)));
      if (this.iceThickness[seg] > 0.08 && Math.abs(cu - 0.5) < 0.055) {
        cu = cu < 0.5 ? 0.43 : 0.57;
      }

      const localT = this.sampleTemp(cu, cv);
      const isHot = localT > 0.42;
      this._addCrystal(cu, cv, species, 1.0);

      // Instant burst of Brownian specks upon splash
      const burstCount = isHot ? 140 : 65;
      for (let i = 0; i < burstCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = (isHot ? 0.14 : 0.05) * Math.random();
        const r = Math.random() * (isHot ? 0.025 : 0.015);
        this.spawnParticle(
          Math.max(0.02, Math.min(0.98, cu + Math.cos(a) * r)),
          Math.max(0.03, Math.min(0.97, cv + Math.sin(a) * r * 1.4)),
          species,
          Math.cos(a) * sp,
          Math.sin(a) * sp * 1.4
        );
      }

      this.addRipple(cu, cv, isHot ? 0.95 : 0.68, species);
      this.injectRadialImpulse(cu, cv, isHot ? 0.25 : 0.12, 0.08);
      if (this.audio) this.audio.playPlop(species, isHot);

      // Dropping crystals gently builds toward the big hot pour
      if (this.pourState === 'idle') {
        this.heatProgress = Math.min(1, this.heatProgress + 0.085);
      }
    }

    addRipple(u, v, strength = 0.7, tint = -1) {
      if (this.ripples.length > 26) this.ripples.shift();
      this.ripples.push({
        u,
        v,
        radius: 0.008,
        maxRadius: 0.14 + strength * 0.22,
        speed: 0.22 + strength * 0.16,
        alpha: 0.55 * strength,
        tint
      });
    }

    injectStir(u, v, du, dv, radius = 0.085, isSpoon = false) {
      const gxCenter = u * (GRID_W - 1);
      const gyCenter = v * (GRID_H - 1);
      const rGrid = radius * GRID_W;
      const r2 = rGrid * rGrid;
      const minX = Math.max(1, Math.floor(gxCenter - rGrid));
      const maxX = Math.min(GRID_W - 2, Math.ceil(gxCenter + rGrid));
      const minY = Math.max(1, Math.floor(gyCenter - rGrid));
      const maxY = Math.min(GRID_H - 2, Math.ceil(gyCenter + rGrid));

      const gain = isSpoon ? 1.45 : 1.05;
      const maxVel = 1.6;
      const pushX = Math.max(-maxVel, Math.min(maxVel, du * 24 * gain));
      const pushY = Math.max(-maxVel, Math.min(maxVel, dv * 24 * gain));

      // Check if touching the intact ice wall
      const seg = Math.min(ICE_SEGS - 1, Math.max(0, Math.floor(v * ICE_SEGS)));
      if (this.iceThickness[seg] > 0.08 && Math.abs(u - 0.5) < 0.048) {
        this.nudgeIceWall(v, isSpoon ? 0.9 : 0.55);
      }

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const dx = x - gxCenter;
          const dy = y - gyCenter;
          const d2 = dx * dx + dy * dy;
          if (d2 < r2) {
            const w = Math.exp(-d2 / (r2 * 0.38));
            const idx = y * GRID_W + x;
            this.vx[idx] += pushX * w * 0.42;
            this.vy[idx] += pushY * w * 0.42;
          }
        }
      }

      const speed = Math.hypot(du, dv);
      if (speed > 0.004 && Math.random() < 0.25) {
        this.addRipple(u, v, Math.min(0.65, speed * 14));
      }

      if (this.pourState === 'idle') {
        this.heatProgress = Math.min(1, this.heatProgress + Math.min(0.014, speed * 0.32));
      }
    }

    injectRadialImpulse(u, v, strength, radius) {
      const gxCenter = u * (GRID_W - 1);
      const gyCenter = v * (GRID_H - 1);
      const rGrid = radius * GRID_W;
      const r2 = rGrid * rGrid;
      const minX = Math.max(1, Math.floor(gxCenter - rGrid));
      const maxX = Math.min(GRID_W - 2, Math.ceil(gxCenter + rGrid));
      const minY = Math.max(1, Math.floor(gyCenter - rGrid));
      const maxY = Math.min(GRID_H - 2, Math.ceil(gyCenter + rGrid));

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const dx = x - gxCenter;
          const dy = y - gyCenter;
          const d2 = dx * dx + dy * dy;
          if (d2 > 0.01 && d2 < r2) {
            const d = Math.sqrt(d2);
            const w = Math.exp(-d2 / (r2 * 0.45));
            const idx = y * GRID_W + x;
            this.vx[idx] += (dx / d) * strength * w;
            this.vy[idx] += (dy / d) * strength * w;
          }
        }
      }
    }

    nudgeIceWall(v, strength = 0.6) {
      const seg = Math.min(ICE_SEGS - 1, Math.max(0, Math.floor(v * ICE_SEGS)));
      if (this.iceThickness[seg] <= 0.08) return;

      for (let j = Math.max(0, seg - 2); j <= Math.min(ICE_SEGS - 1, seg + 2); j++) {
        const w = 1 - Math.abs(j - seg) * 0.32;
        this.iceCracks[j] = Math.min(0.85, this.iceCracks[j] + 0.09 * strength * w);
        // Gently chip surface without fully breaking before the hot teapot pour!
        this.iceThickness[j] = Math.max(0.52, this.iceThickness[j] - 0.018 * strength * w);
      }

      // Emit chilly ice sparkles
      for (let i = 0; i < 6; i++) {
        this.iceSparkles.push({
          u: 0.5 + (Math.random() - 0.5) * 0.05,
          v: v + (Math.random() - 0.5) * 0.09,
          vx: (Math.random() - 0.5) * 0.14,
          vy: (Math.random() - 0.5) * 0.16,
          life: 1.0,
          size: 1.5 + Math.random() * 2.5
        });
      }
      this.addRipple(0.5, v, 0.45);
      if (this.audio) this.audio.playIceCrack(strength);

      if (this.pourState === 'idle') {
        this.heatProgress = Math.min(1, this.heatProgress + 0.045 * strength);
      }
    }

    nudgeTeapot() {
      this.teapotNudge = 1.0;
      if (this.audio) this.audio.playTeapotNudge();

      // Emit playful puff of steam from teapot
      for (let i = 0; i < 5; i++) {
        this.steam.push({
          kind: 'teapot',
          x: (Math.random() - 0.5) * 14,
          y: 0,
          vx: (Math.random() - 0.5) * 14 - 8,
          vy: -28 - Math.random() * 24,
          size: 10 + Math.random() * 14,
          life: 1.0,
          maxLife: 1.4 + Math.random() * 0.7
        });
      }

      if (this.pourState === 'idle') {
        this.heatProgress = Math.min(1, this.heatProgress + 0.22);
      }
    }

    triggerPourNow() {
      if (this.pourState !== 'idle') return;
      this.heatProgress = 1.0;
      this.pourState = 'lifting';
      this.pourTimer = 0;
      if (this.audio) this.audio.playPourStartChime();
    }

    sampleTemp(u, v) {
      const fx = Math.max(0, Math.min(GRID_W - 1.001, u * (GRID_W - 1)));
      const fy = Math.max(0, Math.min(GRID_H - 1.001, v * (GRID_H - 1)));
      const x0 = fx | 0;
      const y0 = fy | 0;
      const tx = fx - x0;
      const ty = fy - y0;
      const i00 = y0 * GRID_W + x0;
      const t0 = this.temp[i00] * (1 - tx) + this.temp[i00 + 1] * tx;
      const t1 = this.temp[i00 + GRID_W] * (1 - tx) + this.temp[i00 + GRID_W + 1] * tx;
      return t0 * (1 - ty) + t1 * ty;
    }

    getIceWallIntegrity() {
      let sum = 0;
      for (let j = 0; j < ICE_SEGS; j++) sum += this.iceThickness[j];
      return sum / ICE_SEGS;
    }

    // Internal statistical mechanics mixing entropy (0 = completely separated, 1 = completely mixed)
    // Used purely for subtle audio/visual polish & verification — never shown as text!
    getMixingEntropy() {
      let leftR = 0, leftB = 0, rightR = 0, rightB = 0;
      for (let i = 0; i < this.pCount; i++) {
        const sp = this.pSpecies[i];
        const left = this.pU[i] < 0.5;
        if (sp === 0) {
          if (left) leftR++; else rightR++;
        } else if (sp === 1) {
          if (left) leftB++; else rightB++;
        }
      }
      const totL = leftR + leftB;
      const totR = rightR + rightB;
      if (totL < 10 || totR < 10) return 0;
      const pLR = leftR / totL;
      const pLB = leftB / totL;
      const pRR = rightR / totR;
      const pRB = rightB / totR;
      const h = (p) => (p > 1e-6 && p < 1 - 1e-6 ? -p * Math.log2(p) : 0);
      const hL = h(pLR) + h(pLB);
      const hR = h(pRR) + h(pRB);
      return 0.5 * (hL + hR); // 0 to 1 bits
    }

    step(dtRaw) {
      const dt = Math.min(0.033, Math.max(0.001, dtRaw));
      this.time += dt;

      if (this.teapotNudge > 0) {
        this.teapotNudge = Math.max(0, this.teapotNudge - dt * 2.8);
      }

      // 1. Update flying crystals from bowls
      for (let i = this.flyingCrystals.length - 1; i >= 0; i--) {
        const fc = this.flyingCrystals[i];
        fc.t += dt / fc.duration;
        fc.rot += dt * 5.2;
        if (fc.t >= 1) {
          this.dropCrystalDirectly(fc.targetU, fc.targetV, fc.species);
          this.flyingCrystals.splice(i, 1);
        }
      }

      // 2. Heat progress & guaranteed < 60s Hot Teapot Pour!
      // Passive auto-advance reaches 1.0 in ~40 seconds even with zero interaction,
      // ensuring full dramatic melting + mixing completes well inside 60 seconds!
      if (this.pourState === 'idle') {
        this.heatProgress = Math.min(1, this.heatProgress + dt / 40.0);

        // Subtle warming crackle buildup in the ice wall as teapot approaches boil
        if (this.heatProgress > 0.55) {
          const targetCrack = (this.heatProgress - 0.55) * 0.85;
          for (let j = 0; j < ICE_SEGS; j++) {
            const centerBoost = 1 - Math.abs(j / (ICE_SEGS - 1) - 0.5) * 1.2;
            const tc = Math.max(0, targetCrack * (0.4 + 0.6 * centerBoost));
            if (this.iceCracks[j] < tc) {
              this.iceCracks[j] += dt * 0.25;
            }
          }
        }

        // Trigger the big event once heatProgress hits 1.0 (and at least 8s have passed so Before state was seen)
        if (this.heatProgress >= 1.0 && this.time >= 8.0) {
          this.triggerPourNow();
        }
      } else if (this.pourState === 'lifting') {
        this.pourTimer += dt;
        if (this.pourTimer >= 1.1) {
          this.pourState = 'pouring';
          this.pourTimer = 0;
          this.thermalWaveRadius = 0.02;
          this.thermalWaveAlpha = 0.9;
        }
      } else if (this.pourState === 'pouring') {
        this.pourTimer += dt;
        const pourDur = 4.8;
        const pProg = Math.min(1, this.pourTimer / pourDur);
        this.teapotWaterLevel = Math.max(0.24, 0.86 - pProg * 0.62);
        this.condensation = Math.min(1, this.condensation + dt * 0.16);

        // Pour target gently sweeps up & down along the Ice Wall to melt every bit cleanly!
        const pourU = 0.5 + Math.sin(this.pourTimer * 3.1) * 0.022;
        const pourV = 0.48 + Math.sin(this.pourTimer * 1.9) * 0.22;

        // Inject piping-hot water & strong outward + swirling thermal currents!
        this._injectHotPour(pourU, pourV, dt, pProg);

        // Rapidly melt ice wall from the pour impact outward!
        for (let j = 0; j < ICE_SEGS; j++) {
          const segV = (j + 0.5) / ICE_SEGS;
          const dist = Math.abs(segV - pourV);
          const directHit = Math.exp(-(dist * dist) / 0.065);
          const meltRate = (0.28 + 0.85 * directHit) * dt;
          const prev = this.iceThickness[j];
          if (prev > 0) {
            this.iceThickness[j] = Math.max(0, prev - meltRate);
            this.iceCracks[j] = Math.min(1, this.iceCracks[j] + meltRate * 1.8);
            if (prev > 0.08 && this.iceThickness[j] <= 0.08) {
              if (this.audio) this.audio.playIceCrack(0.85);
              for (let k = 0; k < 4; k++) {
                this.iceSparkles.push({
                  u: 0.5 + (Math.random() - 0.5) * 0.04,
                  v: segV + (Math.random() - 0.5) * 0.04,
                  vx: (Math.random() - 0.5) * 0.28,
                  vy: (Math.random() - 0.5) * 0.25,
                  life: 1.0,
                  size: 2 + Math.random() * 3
                });
              }
            }
          }
        }

        if (Math.random() < 0.38) {
          this.addRipple(pourU + (Math.random() - 0.5) * 0.03, pourV + (Math.random() - 0.5) * 0.03, 0.9);
        }

        if (this.audio) this.audio.updatePour(true, pProg);

        if (this.pourTimer >= pourDur) {
          // Ensure any residual thin ice vanishes cleanly
          this.iceThickness.fill(0);
          this.pourState = 'returning';
          this.pourTimer = 0;
          if (this.audio) this.audio.updatePour(false, 1);
        }
      } else if (this.pourState === 'returning') {
        this.pourTimer += dt;
        this.condensation = Math.min(1, this.condensation + dt * 0.06);
        if (this.pourTimer >= 1.2) {
          this.pourState = 'done';
          this.pourTimer = 0;
        }
      } else if (this.pourState === 'done') {
        this.pourTimer += dt;
        this.condensation = Math.min(1, this.condensation + dt * 0.015);
      }

      // Expand visible thermal shimmer wave
      if (this.thermalWaveAlpha > 0.005) {
        this.thermalWaveRadius += dt * 0.34;
        this.thermalWaveAlpha = Math.max(0, this.thermalWaveAlpha - dt * 0.28);
      }

      // 3. Step fluid velocity & temperature grids
      this._stepFluidAndTemp(dt);

      // 4. Dissolve solid sugar crystals into Brownian particles
      this._stepCrystals(dt);

      // 5. Step Brownian particle ensemble (Underdamped Langevin + advection + Ice Wall collisions)
      this._stepParticles(dt);

      // 6. Rebuild macroscopic watercolor density field directly from particles
      this._updateDensityField(0.24);

      // 7. Update ripples, ice sparkles, steam & teapot bubbles
      this._stepVisualEffects(dt);
    }

    _injectHotPour(pourU, pourV, dt, pProg) {
      const gxC = pourU * (GRID_W - 1);
      const gyC = pourV * (GRID_H - 1);
      const rad = 0.22 * GRID_W;
      const r2 = rad * rad;

      // Alternating large-scale figure-8 thermal convection swirl so red & blue sweep into each other gorgeously!
      const swirlSign = Math.sin(pProg * Math.PI * 2.2) >= 0 ? 1 : -1;

      for (let y = 1; y < GRID_H - 1; y++) {
        for (let x = 1; x < GRID_W - 1; x++) {
          const dx = x - gxC;
          const dy = y - gyC;
          const d2 = dx * dx + dy * dy;
          const idx = y * GRID_W + x;

          // Global warm bath heating during pour
          this.temp[idx] = Math.min(1.0, this.temp[idx] + dt * 0.14);

          if (d2 < r2) {
            const d = Math.sqrt(d2) + 0.5;
            const w = Math.exp(-d2 / (r2 * 0.42));
            this.temp[idx] = Math.min(1.0, this.temp[idx] + dt * 1.9 * w);

            // Outward splash + smooth vortex mixing across the melted barrier
            const outX = (dx / d) * 0.65 * w;
            const outY = (dy / d) * 0.65 * w;
            const tanX = (-dy / d) * 1.15 * swirlSign * w;
            const tanY = (dx / d) * 1.15 * swirlSign * w;
            this.vx[idx] += (outX + tanX) * dt * 6.5;
            this.vy[idx] += (outY + tanY) * dt * 6.5;
          }
        }
      }

      // Gentle cross-dish figure-8 thermal circulation right after barrier opens
      if (pProg > 0.25) {
        const cx = GRID_W * 0.5;
        const cy = GRID_H * 0.5;
        for (let y = 2; y < GRID_H - 2; y++) {
          for (let x = 2; x < GRID_W - 2; x++) {
            const idx = y * GRID_W + x;
            const nx = (x - cx) / cx;
            const ny = (y - cy) / cy;
            // Smooth gentle convection loop crossing the center
            this.vx[idx] += Math.cos(ny * Math.PI * 0.85) * 0.42 * dt;
            this.vy[idx] -= Math.sin(nx * Math.PI * 0.9) * 0.35 * dt;
          }
        }
      }
    }

    _stepFluidAndTemp(dt) {
      const W = GRID_W;
      const H = GRID_H;
      const midX = (W / 2) | 0;
      const damp = Math.pow(0.24, dt); // smooth viscous drag
      const diffV = Math.min(0.22, dt * 3.8);
      const diffT = Math.min(0.24, dt * 5.2);

      let tempSum = 0;

      for (let y = 1; y < H - 1; y++) {
        const seg = Math.min(ICE_SEGS - 1, Math.floor((y / H) * ICE_SEGS));
        const hasIce = this.iceThickness[seg] > 0.05;

        for (let x = 1; x < W - 1; x++) {
          const idx = y * W + x;

          // Keep fluid & heat blocked across solid ice wall
          if (hasIce && (x === midX || x === midX - 1)) {
            this.vxTmp[idx] = 0;
            this.vyTmp[idx] = this.vy[idx] * damp * 0.7;
            // Ice chills adjacent water
            this.tempTmp[idx] = Math.max(0.02, this.temp[idx] * 0.96);
            tempSum += this.tempTmp[idx];
            continue;
          }

          const lapVx =
            this.vx[idx - 1] + this.vx[idx + 1] + this.vx[idx - W] + this.vx[idx + W] - 4 * this.vx[idx];
          const lapVy =
            this.vy[idx - 1] + this.vy[idx + 1] + this.vy[idx - W] + this.vy[idx + W] - 4 * this.vy[idx];
          const lapT =
            this.temp[idx - 1] + this.temp[idx + 1] + this.temp[idx - W] + this.temp[idx + W] - 4 * this.temp[idx];

          this.vxTmp[idx] = (this.vx[idx] + lapVx * diffV) * damp;
          this.vyTmp[idx] = (this.vy[idx] + lapVy * diffV) * damp;

          // Keep water warmly hot after pour (very gentle cooling floor at 0.84)
          let nt = this.temp[idx] + lapT * diffT;
          if (this.pourState === 'done') {
            nt = Math.max(0.84, nt - dt * 0.004);
          }
          this.tempTmp[idx] = Math.max(0.02, Math.min(1.0, nt));
          tempSum += this.tempTmp[idx];
        }
      }

      // Swap buffers
      let t = this.vx; this.vx = this.vxTmp; this.vxTmp = t;
      t = this.vy; this.vy = this.vyTmp; this.vyTmp = t;
      t = this.temp; this.temp = this.tempTmp; this.tempTmp = t;

      this.avgTemp = tempSum / ((W - 2) * (H - 2));
    }

    _stepCrystals(dt) {
      for (let i = this.crystals.length - 1; i >= 0; i--) {
        const c = this.crystals[i];
        const localT = this.sampleTemp(c.u, c.v);

        // Dissolution rate skyrockets with temperature!
        // Cold (~0.06): calm gentle shedding (~10 particles/s)
        // Hot (~0.90): rapid exhilarating bloom (~150 particles/s)
        const rate = 8 + 165 * Math.pow(localT, 1.35);
        c.emitAccum += rate * dt;
        c.fizz = localT;

        const massLoss = (0.011 + 0.34 * Math.pow(localT, 1.35)) * dt;
        c.mass = Math.max(0, c.mass - massLoss);

        while (c.emitAccum >= 1) {
          c.emitAccum -= 1;
          const ang = Math.random() * Math.PI * 2;
          const rad = (0.008 + 0.014 * Math.sqrt(Math.max(0.05, c.mass))) * Math.random();
          const kick = 0.02 + localT * 0.14;
          const pu = Math.max(0.02, Math.min(0.98, c.u + Math.cos(ang) * rad));
          const pv = Math.max(0.03, Math.min(0.97, c.v + Math.sin(ang) * rad * 1.45));
          this.spawnParticle(pu, pv, c.species, Math.cos(ang) * kick, Math.sin(ang) * kick * 1.45);
        }

        if (c.mass <= 0.02) {
          this.crystals.splice(i, 1);
        }
      }
    }

    _stepParticles(dt) {
      const n = this.pCount;
      const W = GRID_W;
      const H = GRID_H;
      const sqrtDt = Math.sqrt(dt);
      const aspect = 1.56; // Dish is wider than tall, so scale v-step by aspect for isotropic physical diffusion

      for (let i = 0; i < n; i++) {
        let u = this.pU[i];
        let v = this.pV[i];
        this.pPrevU[i] = u;
        this.pPrevV[i] = v;

        // Sample fluid velocity & temperature
        const gx = Math.max(0, Math.min(W - 1.001, u * (W - 1)));
        const gy = Math.max(0, Math.min(H - 1.001, v * (H - 1)));
        const x0 = gx | 0;
        const y0 = gy | 0;
        const idx = y0 * W + x0;

        const fu = this.vx[idx];
        const fv = this.vy[idx];
        const localT = this.temp[idx];

        // Underdamped Langevin Brownian Motion:
        // Stokes-Einstein D(T) surges dramatically with water temperature T!
        // Cold (T=0.06): gentle microscopic shimmer & slow spreading
        // Hot  (T=0.92): vigorous thermal jitter & rapid irreversible homogenization!
        const sigma = 0.10 + 0.88 * Math.pow(localT, 1.15);
        const drag = Math.exp(-dt * (5.2 - localT * 1.2));

        let pvx = this.pVx[i] * drag + fu * (1 - drag) * 1.35 + randn() * sigma * sqrtDt;
        let pvy = this.pVy[i] * drag + fv * (1 - drag) * 1.35 * aspect + randn() * sigma * aspect * sqrtDt;

        // Clamp extreme thermal outliers
        const maxSpd = 0.42 + localT * 0.95;
        const spd2 = pvx * pvx + pvy * pvy;
        if (spd2 > maxSpd * maxSpd) {
          const inv = maxSpd / Math.sqrt(spd2);
          pvx *= inv;
          pvy *= inv;
        }

        const oldU = u;
        u += pvx * dt;
        v += pvy * dt;

        // Dish boundary reflection
        if (u < 0.015) {
          u = 0.015 + (0.015 - u) * 0.5;
          pvx = Math.abs(pvx) * 0.6;
        } else if (u > 0.985) {
          u = 0.985 - (u - 0.985) * 0.5;
          pvx = -Math.abs(pvx) * 0.6;
        }
        if (v < 0.022) {
          v = 0.022 + (0.022 - v) * 0.5;
          pvy = Math.abs(pvy) * 0.6;
        } else if (v > 0.978) {
          v = 0.978 - (v - 0.978) * 0.5;
          pvy = -Math.abs(pvy) * 0.6;
        }

        // Solid Ice Wall elastic reflection (impermeable partition while ice exists!)
        const seg = Math.min(ICE_SEGS - 1, Math.max(0, (v * ICE_SEGS) | 0));
        const iceT = this.iceThickness[seg];
        if (iceT > 0.05) {
          const halfW = 0.008 + 0.028 * iceT;
          const leftFace = 0.5 - halfW;
          const rightFace = 0.5 + halfW;
          if (oldU <= 0.5 && u > leftFace) {
            u = leftFace - (u - leftFace) * 0.4;
            pvx = -Math.abs(pvx) * 0.7;
          } else if (oldU > 0.5 && u < rightFace) {
            u = rightFace + (rightFace - u) * 0.4;
            pvx = Math.abs(pvx) * 0.7;
          }
        }

        this.pU[i] = u;
        this.pV[i] = v;
        this.pVx[i] = pvx;
        this.pVy[i] = pvy;
        this.pPhase[i] += dt * (2.0 + localT * 6.5);
      }
    }

    _updateDensityField(blendAlpha) {
      const W = DENS_W;
      const H = DENS_H;
      const instR = this.densInstR;
      const instB = this.densInstB;
      const instG = this.densInstG;
      instR.fill(0);
      instB.fill(0);
      instG.fill(0);

      // Deposit each Brownian particle into a soft 3x3 Gaussian splat
      const n = this.pCount;
      for (let i = 0; i < n; i++) {
        const cx = Math.max(1, Math.min(W - 2, (this.pU[i] * (W - 1)) | 0));
        const cy = Math.max(1, Math.min(H - 2, (this.pV[i] * (H - 1)) | 0));
        const sp = this.pSpecies[i];
        const target = sp === 0 ? instR : sp === 1 ? instB : instG;
        const idx = cy * W + cx;

        target[idx] += 0.42;
        target[idx - 1] += 0.16;
        target[idx + 1] += 0.16;
        target[idx - W] += 0.16;
        target[idx + W] += 0.16;
        target[idx - W - 1] += 0.07;
        target[idx - W + 1] += 0.07;
        target[idx + W - 1] += 0.07;
        target[idx + W + 1] += 0.07;
      }

      // Extra smooth 1-pass spatial diffusion on the instantaneous watercolor splat
      const keep = 1 - blendAlpha;
      const dR = this.densR;
      const dB = this.densB;
      const dG = this.densG;

      for (let y = 1; y < H - 1; y++) {
        const row = y * W;
        for (let x = 1; x < W - 1; x++) {
          const i = row + x;
          const sR = (instR[i] * 4 + instR[i - 1] + instR[i + 1] + instR[i - W] + instR[i + W]) * 0.125;
          const sB = (instB[i] * 4 + instB[i - 1] + instB[i + 1] + instB[i - W] + instB[i + W]) * 0.125;
          const sG = (instG[i] * 4 + instG[i - 1] + instG[i + 1] + instG[i - W] + instG[i + W]) * 0.125;

          dR[i] = dR[i] * keep + sR * blendAlpha;
          dB[i] = dB[i] * keep + sB * blendAlpha;
          dG[i] = dG[i] * keep + sG * blendAlpha;
        }
      }
    }

    _stepVisualEffects(dt) {
      // Ripples
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.radius += r.speed * dt;
        r.alpha *= Math.pow(0.16, dt);
        if (r.radius >= r.maxRadius || r.alpha < 0.012) {
          this.ripples.splice(i, 1);
        }
      }

      // Ice sparkles
      for (let i = this.iceSparkles.length - 1; i >= 0; i--) {
        const s = this.iceSparkles[i];
        s.u += s.vx * dt;
        s.v += s.vy * dt;
        s.vx *= Math.pow(0.15, dt);
        s.vy *= Math.pow(0.15, dt);
        s.life -= dt * 1.4;
        if (s.life <= 0) this.iceSparkles.splice(i, 1);
      }

      // Teapot internal bubbles (more vigorous as heatProgress builds!)
      const boilFactor = this.pourState === 'idle' ? 0.35 + this.heatProgress * 1.65 : 1.5;
      for (let i = 0; i < this.teapotBubbles.length; i++) {
        const b = this.teapotBubbles[i];
        b.y -= b.speed * boilFactor * dt;
        b.x += Math.sin(this.time * 5 + i) * 0.06 * dt;
        if (b.y < 0.05) {
          b.y = 0.96;
          b.x = (Math.random() - 0.5) * 0.68;
          b.r = 1.4 + Math.random() * (2.0 + boilFactor * 1.4);
        }
      }

      // Emit teapot spout steam
      const teapotSteamRate = this.pourState === 'idle' ? 2.2 + this.heatProgress * 6.5 : 8.5;
      if (Math.random() < teapotSteamRate * dt) {
        this.steam.push({
          kind: 'teapot',
          x: (Math.random() - 0.5) * 8,
          y: 0,
          vx: -10 - Math.random() * 14,
          vy: -24 - Math.random() * 22,
          size: 10 + Math.random() * 14,
          life: 1.0,
          maxLife: 1.5 + Math.random() * 0.9
        });
      }

      // Emit dish rising steam once water warms up!
      if (this.avgTemp > 0.28) {
        const dishSteamRate = (this.avgTemp - 0.25) * 14;
        if (Math.random() < dishSteamRate * dt) {
          this.steam.push({
            kind: 'dish',
            u: 0.08 + Math.random() * 0.84,
            v: 0.12 + Math.random() * 0.76,
            vx: 6 + Math.random() * 10,
            vy: -18 - Math.random() * 18,
            size: 18 + Math.random() * 28,
            life: 1.0,
            maxLife: 2.2 + Math.random() * 1.4
          });
        }
      }

      // Update steam particles
      for (let i = this.steam.length - 1; i >= 0; i--) {
        const st = this.steam[i];
        st.life -= dt / st.maxLife;
        if (st.kind === 'teapot') {
          st.x += st.vx * dt;
          st.y += st.vy * dt;
          st.vx *= 0.98;
          st.size += dt * 16;
        } else {
          st.u += (st.vx * dt) / 650;
          st.v += (st.vy * dt) / 420;
          st.size += dt * 14;
        }
        if (st.life <= 0) this.steam.splice(i, 1);
      }
    }
  }

  window.G06Sim = G06Sim;
})();
