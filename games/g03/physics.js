(() => {
  'use strict';

  // Cantilever beam mode shape phi(u) = 0.5 * u^2 * (3 - u), u in [0, 1]
  function cantileverPhi(u) {
    const c = Math.max(0, Math.min(1, u));
    return 0.5 * c * c * (3 - c);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  class ParkPhysics {
    constructor() {
      this.g = 9.81;
      this.reset();
    }

    reset() {
      this.elapsed = 0;
      this.lastUserActionTime = -10;
      this.userInteractionCount = 0;

      // --- Cantilever Cherry Tree Bough (vertical tip deflection y, +UPWARD in meters) ---
      this.branchY = 0;
      this.branchV = 0;
      this.branchA = 0;
      this.branchOmega = 8.9;     // ~0.71s natural bounce period (snappy springy bough!)
      this.branchZeta = 0.24;     // organic wood damping
      this.branchDragActive = false;
      this.branchDragTargetY = 0; // negative when pulled down
      this.branchImpulseTimer = 0;
      this.branchImpulseForce = 0;

      // Attachment ratios along cantilever u in [0, 1]
      this.houseU = 0.44;
      this.swingU = 0.78;
      this.housePhi = cantileverPhi(this.houseU);
      this.swingPhi = cantileverPhi(this.swingU);

      // --- Hero Long Wooden Swing (Nonlinear Mathieu Pendulum) ---
      this.swing = {
        L: 1.66,             // T0 ≈ 2.58s, 2*omega0 beat ≈ 1.29s
        theta: 0.16,         // gentle breeze initial angle (~9 deg)
        omega: 0.0,
        zeta: 0.011,         // very light air/rope damping
        prevTheta: 0.16,
        peakAngle: 0.16,
        energyNorm: 0.013,
        resonanceFlash: 0,   // visual glow/shimmer on positive parametric energy injection
        lastBottomTime: -5,
        bottomPulse: 0,      // peaks cleanly when sweeping past theta=0
        tensionRatio: 1.0,   // T / (m*g), grows up to 4.5+ at giant angles
      };

      // --- Secondary Short Wooden Birdhouse (Higher-frequency Mathieu Pendulum) ---
      this.house = {
        L: 0.42,             // T1 ≈ 1.30s, 2*omega1 beat ≈ 0.65s (resonates with fast taps!)
        theta: -0.08,
        omega: 0.0,
        zeta: 0.022,
        peakAngle: 0.08,
        energyNorm: 0.003,
        resonanceFlash: 0,
      };

      // --- Yellow Sunhat Ribbon (Verlet chain in normalized swing-relative/world meters) ---
      this.ribbon = [];
      for (let i = 0; i < 9; i++) {
        this.ribbon.push({ x: 0, y: 0, ox: 0, oy: 0 });
      }
      this.ribbonInitialized = false;

      // --- Sparrows & Pigeon on the Branch (Living Metronome + Auto-Trigger Safety Net) ---
      // Birds perch along the bough and hop in sync with the branch/swing rhythm
      this.birds = [
        this._makeBird(0, 'sparrow', 0.61, true, 0),
        this._makeBird(1, 'sparrow', 0.88, false, 6.5),
        this._makeBird(2, 'sparrow', 0.52, false, 13.0),
        this._makeBird(3, 'sparrow', 0.94, false, 19.5),
        this._makeBird(4, 'pigeon',  0.34, false, 26.0),
      ];
      this.lastAutoPumpTime = -5;

      // --- Climax State ("One Big Change": Park-Wide Cherry Blossom Blizzard) ---
      // phases: 'calm' -> 'blizzard' -> 'carpeted'
      this.phase = 'calm';
      this.blizzardTime = 0;
      this.canopyFullness = 1.0;  // 1.0 = packed pink blossoms, drops to ~0.18 revealing spring green buds
      this.carpetProgress = 0.0;  // 0.0 = green lawn, 1.0 = lush pink blossom carpet across entire park
      this.skyWarmth = 0.0;       // subtle warm sunlit pink bloom during/after blizzard
      this.blizzardShake = 0.0;

      // --- Gentle spring breeze ---
      this.windPhase = Math.random() * Math.PI * 2;
      this.windStrength = 0.0;

      // --- Events emitted this frame for audio/renderer ---
      this.events = [];

      // --- Dynamic Particles (in normalized screen-like coords: x in [0,1], y in [0,1]) ---
      this.petals = [];
      this.puddlePetals = [];
      this.ripples = [];
      this.settledPetalsQueue = []; // newly landed petals to stamp onto persistent carpet layer
      this.sparkleDust = [];        // sunlit pollen/petal-glint specks on resonant pump

      // Seed a few calm ambient petals
      for (let i = 0; i < 16; i++) {
        this.petals.push(this._makePetal(
          Math.random(),
          Math.random() * 0.72,
          (Math.random() - 0.3) * 0.04,
          0.02 + Math.random() * 0.03,
          false
        ));
      }
      // Seed 3 calm petals floating on the puddle
      for (let i = 0; i < 4; i++) {
        this.puddlePetals.push({
          angle: Math.random() * Math.PI * 2,
          radius: 0.2 + Math.random() * 0.65,
          angVel: 0,
          rot: Math.random() * Math.PI * 2,
          size: 0.75 + Math.random() * 0.5,
          shade: Math.random(),
        });
      }
    }

    _makeBird(id, species, u, present, arriveAt) {
      return {
        id,
        species,           // 'sparrow' | 'pigeon'
        u,                 // position along bough
        present,
        arriving: false,
        arriveAt,
        flyProgress: present ? 1 : 0,
        flyFromX: id % 2 === 0 ? 1.12 : -0.1,
        flyFromY: 0.05 + (id * 0.06),
        hopY: 0,           // upward hop offset in normalized units
        hopV: 0,
        squash: 0,         // squat anticipation before hopping
        facing: u > 0.7 ? -1 : 1,
        wingPhase: Math.random() * Math.PI * 2,
        headTilt: 0,
        chirpGlow: 0,
        spookedTime: 0,    // flutters excitedly during blizzard
      };
    }

    _makePetal(x, y, vx, vy, isBlizzard) {
      return {
        x,
        y,
        vx,
        vy,
        rot: Math.random() * Math.PI * 2,
        rotV: (Math.random() - 0.5) * (isBlizzard ? 7.5 : 3.2),
        flip: Math.random() * Math.PI * 2,
        flipV: (2.2 + Math.random() * 3.8) * (Math.random() < 0.5 ? 1 : -1),
        size: isBlizzard ? (0.7 + Math.random() * 0.85) : (0.75 + Math.random() * 0.55),
        shade: Math.random(), // picks among 4 realistic cherry petal tints
        isBlizzard,
        life: 0,
        settleY: 0.76 + Math.random() * 0.22,
      };
    }

    // --- Player Interactions (STRICTLY VERTICAL branch actuation!) ---
    triggerTap(normX, normY) {
      this.lastUserActionTime = this.elapsed;
      this.userInteractionCount++;

      // A tap gives a crisp downward pluck on the springy cherry bough,
      // which immediately rebounds upward via spring elasticity!
      const strength = 1.0;
      this.branchImpulseForce = -18.5 * strength;
      this.branchImpulseTimer = 0.08;
      // Also impart immediate crisp downward velocity so branch visibly dips at once
      this.branchV = Math.min(this.branchV, 0) - 1.65;

      // Check how well-aligned this tap is with the swing's parametric pumping phase
      const s = this.swing;
      // Ideal tap moment: swing approaching bottom (theta*omega < 0) or sweeping near bottom (|theta| < 0.55)
      const nearBottom = Math.abs(s.theta) < 0.62;
      const approachingBottom = (s.theta * s.omega) < 0 && Math.abs(s.theta) < 1.15;
      const goodPhase = nearBottom || approachingBottom;

      // Check birdhouse phase too (fast-tapping frequency selectivity!)
      const h = this.house;
      const houseNearBottom = Math.abs(h.theta) < 0.55 || (h.theta * h.omega < 0);

      // Gentle direct phase-aware energy note for audio/sparkle feedback
      this.events.push({
        type: 'branch_tap',
        x: normX,
        y: normY,
        goodPhase,
        houseGood: houseNearBottom,
        amplitude: s.peakAngle,
      });

      // Shake loose a realistic puff of cherry petals from the bough!
      const burstCount = this.phase === 'calm'
        ? (goodPhase ? 12 : 5)
        : 18;
      this._spawnBranchPetalPuff(burstCount, goodPhase ? 1.0 : 0.5);

      // If already carpeted, tapping also kicks up playful petals from the pink lawn!
      if (this.carpetProgress > 0.35) {
        this._spawnGroundKickup(normX, 14);
      }

      // Birds on the branch react with a cute hop!
      for (const b of this.birds) {
        if (b.present && b.hopY <= 0.001) {
          b.hopV = 0.22 + Math.random() * 0.08;
        }
      }
    }

    startDrag(normY) {
      this.lastUserActionTime = this.elapsed;
      this.userInteractionCount++;
      this.branchDragActive = true;
      this.branchDragStartNormY = normY;
      this.branchDragTargetY = this.branchY;
      this.events.push({ type: 'branch_grab' });
    }

    moveDrag(deltaNormY) {
      if (!this.branchDragActive) return;
      this.lastUserActionTime = this.elapsed;
      // Pulling DOWN on screen (deltaNormY > 0) bends branch DOWN (negative branchY in meters)
      // Max elastic bend ~0.48m down, ~0.18m up
      this.branchDragTargetY = clamp(-deltaNormY * 1.65, -0.48, 0.18);
    }

    endDrag() {
      if (!this.branchDragActive) return;
      this.branchDragActive = false;
      const pulledDepth = -this.branchY; // positive if pulled downward
      if (pulledDepth > 0.05) {
        // Release gives crisp natural elastic recoil!
        const s = this.swing;
        const goodPhase = Math.abs(s.theta) < 0.75 || (s.theta * s.omega) < 0;
        this.events.push({
          type: 'branch_release',
          depth: pulledDepth,
          goodPhase,
          amplitude: s.peakAngle,
        });
        this._spawnBranchPetalPuff(Math.round(8 + pulledDepth * 32), goodPhase ? 1.15 : 0.6);
      }
    }

    _spawnBranchPetalPuff(count, intensity) {
      const avail = this.phase === 'calm' ? 1.0 : 0.45;
      const n = Math.max(2, Math.round(count * avail));
      for (let i = 0; i < n; i++) {
        if (this.petals.length > 1350) break;
        const u = 0.28 + Math.random() * 0.68;
        const px = 0.08 + u * 0.72 + (Math.random() - 0.5) * 0.09;
        const py = 0.22 - cantileverPhi(u) * this.branchY * 0.22 + (Math.random() - 0.5) * 0.08;
        this.petals.push(this._makePetal(
          px,
          py,
          (Math.random() - 0.4) * 0.14 * intensity,
          (0.03 + Math.random() * 0.09) * intensity,
          false
        ));
      }
    }

    _spawnGroundKickup(centerX, count) {
      for (let i = 0; i < count; i++) {
        if (this.petals.length > 1350) break;
        const px = clamp(centerX + (Math.random() - 0.5) * 0.28, 0.05, 0.95);
        const py = 0.80 + Math.random() * 0.14;
        this.petals.push(this._makePetal(
          px,
          py,
          (Math.random() - 0.5) * 0.24,
          -(0.12 + Math.random() * 0.22),
          false
        ));
      }
    }

    _spawnSparkleAtKnot(count) {
      for (let i = 0; i < count; i++) {
        if (this.sparkleDust.length > 90) break;
        const angle = Math.random() * Math.PI * 2;
        const spd = 0.03 + Math.random() * 0.11;
        this.sparkleDust.push({
          x: 0.61 + (Math.random() - 0.5) * 0.04,
          y: 0.22 - this.swingPhi * this.branchY * 0.24 + (Math.random() - 0.5) * 0.03,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 0.04,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.45,
          size: 1.8 + Math.random() * 2.6,
        });
      }
    }

    _triggerBlizzard() {
      if (this.phase !== 'calm') return;
      this.phase = 'blizzard';
      this.blizzardTime = 0;
      this.blizzardShake = 1.0;

      this.events.push({ type: 'blizzard_start' });

      // Huge sudden eruption of cherry petals from the entire canopy!
      for (let i = 0; i < 480; i++) {
        const px = 0.02 + Math.random() * 0.94;
        const py = 0.01 + Math.random() * 0.34;
        const dir = this.swing.omega >= 0 ? 1 : -1;
        this.petals.push(this._makePetal(
          px,
          py,
          dir * (0.12 + Math.random() * 0.35) + (Math.random() - 0.5) * 0.18,
          0.04 + Math.random() * 0.18,
          true
        ));
      }

      // Birds flutter up joyously!
      for (const b of this.birds) {
        if (b.present) {
          b.hopV = 0.36 + Math.random() * 0.18;
          b.spookedTime = 2.6 + Math.random() * 1.2;
        }
      }
    }

    // Main fixed/substep update
    step(dtRaw) {
      const dt = Math.min(dtRaw, 0.05);
      this.events.length = 0;
      this.elapsed += dt;

      // Gentle organic park breeze
      this.windPhase += dt * 0.7;
      this.windStrength = 0.018 * Math.sin(this.windPhase) + 0.01 * Math.sin(this.windPhase * 2.3 + 1.1);

      // Update bird arrivals & auto-trigger rhythmic hopping safety net
      this._updateBirdsAndSafetyNet(dt);

      // Sub-stepped RK4 integration for rock-solid nonlinear Mathieu physics
      const substeps = 8;
      const h = dt / substeps;
      for (let i = 0; i < substeps; i++) {
        this._physicsSubstep(h);
      }

      // Update climax / blizzard evolution
      this._updateBlizzard(dt);

      // Update particles (petals advected by the giant swing's real velocity field!)
      this._updateParticles(dt);

      // Update puddle ripples
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.age += dt;
        if (r.age >= r.maxAge) {
          this.ripples.splice(i, 1);
        }
      }

      // Decay visual glows
      this.swing.resonanceFlash = Math.max(0, this.swing.resonanceFlash - dt * 1.6);
      this.house.resonanceFlash = Math.max(0, this.house.resonanceFlash - dt * 2.0);
      this.swing.bottomPulse = Math.max(0, this.swing.bottomPulse - dt * 2.6);
      this.blizzardShake = Math.max(0, this.blizzardShake - dt * 0.7);
    }

    _updateBirdsAndSafetyNet(dt) {
      const s = this.swing;
      const idleSec = this.elapsed - this.lastUserActionTime;

      // Birds gradually arrive to watch & join in (faster if player is watching quietly)
      for (const b of this.birds) {
        if (!b.present && !b.arriving) {
          const triggerTime = idleSec > 4 ? b.arriveAt * 0.78 : b.arriveAt * 1.15;
          if (this.elapsed >= triggerTime) {
            b.arriving = true;
            this.events.push({ type: 'bird_chirp', pitch: b.species === 'pigeon' ? 0.65 : 1.0 + b.id * 0.08 });
          }
        }
        if (b.arriving) {
          b.flyProgress += dt * 0.72;
          b.wingPhase += dt * 24;
          if (b.flyProgress >= 1) {
            b.flyProgress = 1;
            b.arriving = false;
            b.present = true;
            // Landing gives a tiny realistic dip to the branch!
            this.branchV -= (b.species === 'pigeon' ? 0.85 : 0.42);
            this._spawnBranchPetalPuff(4, 0.5);
          }
        }
        if (b.present) {
          // Bird vertical hop physics
          if (b.hopY > 0 || b.hopV !== 0) {
            b.hopY += b.hopV * dt;
            b.hopV -= 1.45 * dt;
            if (b.hopY <= 0) {
              b.hopY = 0;
              b.hopV = 0;
            }
          }
          if (b.spookedTime > 0) {
            b.spookedTime = Math.max(0, b.spookedTime - dt);
            b.wingPhase += dt * 28;
            if (b.hopY < 0.04) b.hopV = 0.25;
          } else {
            b.wingPhase += dt * 3;
          }
          b.squash = Math.max(0, b.squash - dt * 3.5);
          b.chirpGlow = Math.max(0, b.chirpGlow - dt * 2.4);
        }
      }

      // --- Auto-Sparrow Parametric Pumping Safety Net ---
      // Guarantees the Big Change occurs within ~44-50s even with zero or minimal player input,
      // strictly through real vertical branch hops at the swing's 2*omega0 frequency!
      if (this.phase === 'calm' && !this.branchDragActive) {
        // Compute gentle safety target envelope (calm early on, reaches climax threshold 1.85 rad by ~46s)
        const safetyEnv = 0.16 + 1.84 * Math.pow(smoothstep(7, 46, this.elapsed), 1.55);
        const behindSafety = s.peakAngle < safetyEnv;
        const quietAssist = (idleSec > 4.5 && this.elapsed > 7.0) || (this.elapsed > 14.0 && behindSafety);

        // Optimal parametric hop moment: swing falling toward bottom center!
        const fallingToBottom = (s.theta * s.omega < 0) && Math.abs(s.theta) > 0.03 && Math.abs(s.theta) < Math.max(0.42, s.peakAngle * 0.72);
        const cooldownOk = (this.elapsed - this.lastAutoPumpTime) > 0.92;

        if (quietAssist && fallingToBottom && cooldownOk && behindSafety) {
          this.lastAutoPumpTime = this.elapsed;

          // Count present birds
          const presentBirds = this.birds.filter(b => b.present);
          // Scale vertical hop impulse realistically so unattended climax hits ~44-50s
          const deficit = clamp((safetyEnv - s.peakAngle) * 2.2, 0.1, 1.8);
          const hopStrength = 0.85 + presentBirds.length * 0.14 + deficit * 0.95;

          // Pure vertical bounce on the branch!
          this.branchV -= clamp(hopStrength, 0.8, 2.35);
          this.branchImpulseForce = -9.5 * clamp(0.7 + deficit * 0.5, 0.7, 1.45);
          this.branchImpulseTimer = 0.065;

          // Birds visibly hop in happy sync!
          for (const b of presentBirds) {
            b.hopV = 0.22 + Math.random() * 0.09;
            b.squash = 0.55;
            b.chirpGlow = 1.0;
          }

          if (Math.random() < 0.55) {
            this.events.push({ type: 'bird_chirp', pitch: 0.95 + Math.random() * 0.22 });
          }
          this._spawnBranchPetalPuff(4, 0.6);
        }
      }
    }

    _physicsSubstep(h) {
      const s = this.swing;
      const bh = this.house;

      // 1. Update cantilever springy branch vertical ODE (+UPWARD y)
      let extForce = 0;
      if (this.branchImpulseTimer > 0) {
        extForce += this.branchImpulseForce;
        this.branchImpulseTimer = Math.max(0, this.branchImpulseTimer - h);
      }

      // Real centrifugal back-action from the big swing (oscillates visibly at 2*omega0!)
      const dynamicTension = (s.L * s.omega * s.omega * Math.cos(s.theta) - this.g * Math.sin(s.theta) * Math.sin(s.theta));
      const backActionForce = -0.055 * dynamicTension;
      s.tensionRatio = clamp((this.g * Math.cos(s.theta) + s.L * s.omega * s.omega) / this.g, 0.2, 5.5);

      let drivenA = 0;
      if (this.branchDragActive) {
        // Elastic hand-pull spring toward finger's vertical target
        const kGrab = 140;
        const cGrab = 18;
        this.branchA = kGrab * (this.branchDragTargetY - this.branchY) - cGrab * this.branchV;
        drivenA = this.branchA;
      } else {
        const w = this.branchOmega;
        const z = this.branchZeta;
        // Subtle gentle ambient breeze sway on branch
        const breezeF = 0.18 * Math.sin(this.windPhase * 1.7);
        // Blizzard shakes the branch dramatically
        const shakeF = this.blizzardShake > 0 ? Math.sin(this.elapsed * 38) * 12 * this.blizzardShake : 0;
        const springRestore = -w * w * this.branchY - 2 * z * w * this.branchV;
        this.branchA = springRestore + extForce + backActionForce + breezeF + shakeF;
        // Separate active vertical bounce acceleration from passive centrifugal flex so back-action never self-excites!
        drivenA = springRestore + extForce;
      }

      this.branchV += this.branchA * h;
      this.branchY += this.branchV * h;
      // Soft physical limits on branch deflection
      if (this.branchY < -0.56) {
        this.branchY = -0.56;
        if (this.branchV < 0) this.branchV *= -0.35;
      } else if (this.branchY > 0.42) {
        this.branchY = 0.42;
        if (this.branchV > 0) this.branchV *= -0.35;
      }

      // 2. Vertically-driven Nonlinear Mathieu Pendulum for HERO SWING
      // Exact ODE: theta'' + 2*zeta*theta' + ((g + a_pivot) / L) * sin(theta) = 0
      const rawAySwing = this.swingPhi * drivenA * 0.46;

      // Instantaneous parametric power: P_param = -a_y * sin(theta) * omega
      // Full authentic Mathieu acceleration when injecting energy (in-phase);
      // gently softened damping when off-beat so a 5-year-old sees rhythmic advantage without losing all progress!
      const sinT = Math.sin(s.theta);
      const paramPower = -rawAySwing * sinT * s.omega;
      let effAySwing = rawAySwing;
      if (paramPower > 0) {
        effAySwing = rawAySwing * 1.12;
        if (paramPower > 1.2) {
          s.resonanceFlash = Math.min(1, s.resonanceFlash + h * 3.8);
        }
      } else {
        effAySwing = rawAySwing * 0.48;
      }
      // Clamp effective gravity within realistic physical range
      const gEffSwing = clamp(this.g + effAySwing, 3.2, 22.0);

      // Soft aerodynamic ceiling above ~126 deg so the swing stays realistic (doesn't flip 360°)
      const extraDrag = s.energyNorm > 1.50 ? (s.energyNorm - 1.50) * 0.85 : 0;
      // Tiny park breeze seed so swing never dies completely to dead zero (theta=0 is unstable fixed point)
      const breezeSeed = (s.energyNorm < 0.015) ? 0.14 * Math.sin(this.elapsed * 2.43) : 0;

      // RK4 step for Hero Swing
      const derivSwing = (th, om) => -(gEffSwing / s.L) * Math.sin(th) - (2 * s.zeta + extraDrag) * om + breezeSeed;
      const k1t = s.omega;
      const k1o = derivSwing(s.theta, s.omega);
      const k2t = s.omega + 0.5 * h * k1o;
      const k2o = derivSwing(s.theta + 0.5 * h * k1t, k2t);
      const k3t = s.omega + 0.5 * h * k2o;
      const k3o = derivSwing(s.theta + 0.5 * h * k2t, k3t);
      const k4t = s.omega + h * k3o;
      const k4o = derivSwing(s.theta + h * k3t, k4t);

      s.prevTheta = s.theta;
      s.theta += (h / 6) * (k1t + 2 * k2t + 2 * k3t + k4t);
      s.omega += (h / 6) * (k1o + 2 * k2o + 2 * k3o + k4o);

      // Compute exact nonlinear mechanical energy & equivalent peak angle
      s.energyNorm = (0.5 * s.L * s.omega * s.omega) / this.g + (1 - Math.cos(s.theta));
      s.peakAngle = Math.acos(clamp(1 - s.energyNorm, -0.96, 1));

      // Detect bottom-center crossing (theta = 0): happens TWICE per full swing (2*omega0)!
      if ((s.prevTheta < 0 && s.theta >= 0) || (s.prevTheta > 0 && s.theta <= 0)) {
        s.lastBottomTime = this.elapsed;
        s.bottomPulse = 1.0;

        const speedNorm = clamp(Math.abs(s.omega) / 4.2, 0, 1.3);
        // Spawn a crisp concentric ripple on the puddle right below!
        this.ripples.push({
          x: 0.61 + (Math.random() - 0.5) * 0.02,
          y: 0.865,
          age: 0,
          maxAge: 1.15 + speedNorm * 0.5,
          maxR: 0.045 + speedNorm * 0.065,
          alpha: 0.28 + speedNorm * 0.42,
        });

        // Swirl floating puddle petals from the swing's air draft!
        const dir = s.omega >= 0 ? 1 : -1;
        for (const pp of this.puddlePetals) {
          pp.angVel += dir * (0.35 + speedNorm * 1.45) * (0.6 + Math.random() * 0.6);
        }

        // Emit whoosh + resonant chime event
        this.events.push({
          type: 'bottom_cross',
          speed: speedNorm,
          peakAngle: s.peakAngle,
          resonant: s.resonanceFlash > 0.25,
        });

        if (s.resonanceFlash > 0.22) {
          this._spawnSparkleAtKnot(Math.round(5 + speedNorm * 10));
        }

        // If swing is already big, every bottom pass shakes extra petals from the heavily loaded bough!
        if (s.peakAngle > 0.72 && this.phase === 'calm') {
          this._spawnBranchPetalPuff(Math.round(4 + s.peakAngle * 7), 0.9);
        }
      }

      // Check ONE BIG CHANGE trigger!
      // Triggers when nonlinear swing reaches giant resonant amplitude (>= 106 deg)
      // right as the wooden swing sweeps high up into the blossom canopy!
      if (this.phase === 'calm' && s.peakAngle >= 1.85 && Math.abs(s.theta) >= 1.42) {
        this._triggerBlizzard();
      }
      // Absolute failsafe before 55s just in case peakAngle hovered right below 1.85
      if (this.phase === 'calm' && this.elapsed >= 52.0 && Math.abs(s.theta) >= 0.85) {
        s.omega *= 1.35;
        this._triggerBlizzard();
      }

      // 3. Vertically-driven Nonlinear Mathieu Pendulum for SHORT BIRDHOUSE
      // Demonstrates frequency selectivity: fast tapping excites the short birdhouse!
      const rawAyHouse = this.housePhi * drivenA * 0.92;
      const pHouse = -rawAyHouse * Math.sin(bh.theta) * bh.omega;
      const effAyHouse = pHouse > 0 ? rawAyHouse * 1.18 : rawAyHouse * 0.65;
      if (pHouse > 0.9) {
        bh.resonanceFlash = Math.min(1, bh.resonanceFlash + h * 4.0);
      }
      const gEffHouse = clamp(this.g + effAyHouse, 3.0, 22.0);
      const houseSeed = bh.energyNorm < 0.008 ? 0.22 * Math.sin(this.elapsed * 4.8) : 0;
      const houseExtraDrag = bh.energyNorm > 0.85 ? (bh.energyNorm - 0.85) * 1.2 : 0;

      const derivHouse = (th, om) => -(gEffHouse / bh.L) * Math.sin(th) - (2 * bh.zeta + houseExtraDrag) * om + houseSeed;
      const h1t = bh.omega;
      const h1o = derivHouse(bh.theta, bh.omega);
      const h2t = bh.omega + 0.5 * h * h1o;
      const h2o = derivHouse(bh.theta + 0.5 * h * h1t, h2t);
      const h3t = bh.omega + 0.5 * h * h2o;
      const h3o = derivHouse(bh.theta + 0.5 * h * h2t, h3t);
      const h4t = bh.omega + h * h3o;
      const h4o = derivHouse(bh.theta + h * h3t, h4t);

      bh.theta += (h / 6) * (h1t + 2 * h2t + 2 * h3t + h4t);
      bh.omega += (h / 6) * (h1o + 2 * h2o + 2 * h3o + h4o);
      bh.energyNorm = (0.5 * bh.L * bh.omega * bh.omega) / this.g + (1 - Math.cos(bh.theta));
      bh.peakAngle = Math.acos(clamp(1 - bh.energyNorm, -0.95, 1));
    }

    _updateBlizzard(dt) {
      if (this.phase === 'blizzard') {
        this.blizzardTime += dt;
        // Canopy sheds ~82% of its pink blossoms over 5.5 seconds, revealing fresh spring green buds
        this.canopyFullness = clamp(1.0 - smoothstep(0.0, 5.2, this.blizzardTime) * 0.82, 0.18, 1.0);
        // Park ground transforms into a rich pink petal carpet
        this.carpetProgress = smoothstep(0.6, 6.2, this.blizzardTime);
        // Warm rosy-golden afternoon glow
        this.skyWarmth = smoothstep(0.0, 3.8, this.blizzardTime);

        // Continuous dense cascades of blossoms pouring from the shaken canopy for 5 seconds
        if (this.blizzardTime < 5.0) {
          const rate = this.blizzardTime < 2.2 ? 155 : 85;
          const toSpawn = Math.round(rate * dt);
          for (let i = 0; i < toSpawn; i++) {
            if (this.petals.length >= 1350) break;
            const px = 0.02 + Math.random() * 0.94;
            const py = -0.02 + Math.random() * 0.30;
            this.petals.push(this._makePetal(
              px,
              py,
              0.08 + Math.random() * 0.24 + this.swing.omega * 0.06,
              0.06 + Math.random() * 0.16,
              true
            ));
          }
        }

        // Fill the puddle into a lush pink hanaikada (floating petal raft)!
        if (this.puddlePetals.length < 75 && Math.random() < dt * 22) {
          this.puddlePetals.push({
            angle: Math.random() * Math.PI * 2,
            radius: 0.12 + Math.random() * 0.82,
            angVel: (Math.random() - 0.5) * 1.8,
            rot: Math.random() * Math.PI * 2,
            size: 0.7 + Math.random() * 0.65,
            shade: Math.random(),
          });
        }

        if (this.blizzardTime >= 6.5) {
          this.phase = 'carpeted';
        }
      } else if (this.phase === 'carpeted') {
        // Gentle lingering pink snowfall drifting through the transformed park
        if (this.petals.length < 75 && Math.random() < dt * 16) {
          this.petals.push(this._makePetal(
            Math.random(),
            -0.02,
            0.03 + Math.random() * 0.06,
            0.035 + Math.random() * 0.055,
            false
          ));
        }
      } else {
        // Calm park: occasional single drifting cherry petal
        if (this.petals.length < 22 && Math.random() < dt * 2.2) {
          this.petals.push(this._makePetal(
            0.12 + Math.random() * 0.72,
            0.05 + Math.random() * 0.24,
            0.015 + Math.random() * 0.03,
            0.025 + Math.random() * 0.035,
            false
          ));
        }
      }
    }

    _updateParticles(dt) {
      // Compute approximate normalized swing seat position & velocity for real aerodynamic wake!
      const pivotX = 0.61;
      const pivotY = 0.22 - this.swingPhi * this.branchY * 0.24;
      const normL = 0.44;
      const seatX = pivotX + Math.sin(this.swing.theta) * normL * 0.75;
      const seatY = pivotY + Math.cos(this.swing.theta) * normL;
      const seatVx = Math.cos(this.swing.theta) * this.swing.omega * normL * 0.75;
      const seatVy = -Math.sin(this.swing.theta) * this.swing.omega * normL;
      const swingSpeed = Math.hypot(seatVx, seatVy);

      // Update Verlet ribbon trailing from yellow sunhat on the swing rope
      const hatX = pivotX + Math.sin(this.swing.theta) * (normL * 0.78) * 0.75;
      const hatY = pivotY + Math.cos(this.swing.theta) * (normL * 0.78);
      if (!this.ribbonInitialized) {
        for (let i = 0; i < this.ribbon.length; i++) {
          this.ribbon[i].x = hatX + i * 0.008;
          this.ribbon[i].y = hatY + i * 0.012;
          this.ribbon[i].ox = this.ribbon[i].x;
          this.ribbon[i].oy = this.ribbon[i].y;
        }
        this.ribbonInitialized = true;
      } else {
        const segLen = 0.014;
        this.ribbon[0].x = hatX;
        this.ribbon[0].y = hatY;
        for (let i = 1; i < this.ribbon.length; i++) {
          const p = this.ribbon[i];
          const vx = (p.x - p.ox) * 0.91;
          const vy = (p.y - p.oy) * 0.91;
          p.ox = p.x;
          p.oy = p.y;
          // Gravity + gentle breeze flutter
          p.x += vx + (this.windStrength * 0.45 + Math.sin(this.elapsed * 9 + i) * 0.0005);
          p.y += vy + 0.34 * dt * dt;
        }
        for (let iter = 0; iter < 5; iter++) {
          this.ribbon[0].x = hatX;
          this.ribbon[0].y = hatY;
          for (let i = 1; i < this.ribbon.length; i++) {
            const a = this.ribbon[i - 1];
            const b = this.ribbon[i];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy) || 0.0001;
            const diff = (dist - segLen) / dist;
            if (i === 1) {
              b.x -= dx * diff;
              b.y -= dy * diff;
            } else {
              a.x += dx * diff * 0.35;
              a.y += dy * diff * 0.35;
              b.x -= dx * diff * 0.65;
              b.y -= dy * diff * 0.65;
            }
          }
        }
      }

      // Update airborne petals with swirling swing wake!
      const blizzardGust = this.phase === 'blizzard' ? (0.14 * Math.sin(this.blizzardTime * 1.4) + 0.09) : 0;
      for (let i = this.petals.length - 1; i >= 0; i--) {
        const p = this.petals[i];
        p.life += dt;

        // Fluttering leaf-fall physics
        const flutter = Math.sin(p.life * 4.5 + p.rot) * 0.08;
        p.vx += (this.windStrength * 1.8 + blizzardGust + flutter - p.vx * 1.65) * dt;
        p.vy += (0.095 - p.vy * 1.85) * dt;

        // Real aerodynamic vortex wake from the swinging seat!
        if (swingSpeed > 0.12) {
          const dx = p.x - seatX;
          const dy = p.y - seatY;
          const dist2 = dx * dx + dy * dy;
          if (dist2 < 0.048) {
            const influence = (1 - dist2 / 0.048) * dt * 5.2;
            // Push along swing velocity + swirl tangentially!
            p.vx += (seatVx * 0.65 - dy * swingSpeed * 1.8) * influence;
            p.vy += (seatVy * 0.65 + dx * swingSpeed * 1.8) * influence;
            p.rotV += swingSpeed * 2.5 * dt;
          }
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.rotV * dt;
        p.flip += p.flipV * dt;

        // Wrap slightly horizontally during blizzard so the whole screen stays full
        if (p.x > 1.06) p.x -= 1.12;
        if (p.x < -0.06) p.x += 1.12;

        // Landing on park ground or puddle
        if (p.y >= p.settleY) {
          // Check if it landed inside the rain puddle beneath the swing
          const pdx = (p.x - 0.61) / 0.145;
          const pdy = (p.y - 0.875) / 0.042;
          if (pdx * pdx + pdy * pdy < 1.0) {
            if (this.puddlePetals.length < 85) {
              this.puddlePetals.push({
                angle: Math.atan2(pdy, pdx),
                radius: Math.min(0.9, Math.hypot(pdx, pdy)),
                angVel: (Math.random() - 0.5) * 0.9,
                rot: p.rot,
                size: p.size,
                shade: p.shade,
              });
            }
            if (this.ripples.length < 18 && Math.random() < 0.25) {
              this.ripples.push({
                x: p.x,
                y: p.y,
                age: 0,
                maxAge: 0.75,
                maxR: 0.022,
                alpha: 0.26,
              });
            }
          } else if (this.phase !== 'calm' || Math.random() < 0.5) {
            // Stamp onto persistent pink carpet layer!
            if (this.settledPetalsQueue.length < 300) {
              this.settledPetalsQueue.push({
                x: p.x,
                y: p.y,
                rot: p.rot,
                size: p.size,
                shade: p.shade,
              });
            }
          }
          this.petals.splice(i, 1);
        }
      }

      // Update floating puddle petals (swirl gently!)
      for (const pp of this.puddlePetals) {
        pp.angle += pp.angVel * dt;
        pp.angVel *= Math.exp(-1.15 * dt);
        pp.rot += pp.angVel * 0.7 * dt;
      }

      // Update sunlit sparkle dust
      for (let i = this.sparkleDust.length - 1; i >= 0; i--) {
        const sp = this.sparkleDust[i];
        sp.life += dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 0.04 * dt;
        if (sp.life >= sp.maxLife) {
          this.sparkleDust.splice(i, 1);
        }
      }
    }
  }

  window.ParkPhysics = ParkPhysics;
  window.cantileverPhi = cantileverPhi;
})();
