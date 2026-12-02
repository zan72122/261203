// Crystal Optics WebGL Renderer (Exact 9-Wavelength Jones Calculus)
(function (global) {
  'use strict';

  const MAX_TAPES = 28;

  const VERT_SRC = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision highp float;

    varying vec2 v_uv;

    uniform float u_aspect;
    uniform float u_time;
    uniform float u_bottomPol;

    // Hand-lens analyzer (Phase 1)
    uniform vec4 u_lens;       // (cx, cy, radius, active01)
    uniform float u_lensPol;

    // Giant hinged polarizing lid (Phase 2)
    uniform float u_lidDropY;  // leading edge in board coords (+0.52 = open, -0.52 = closed)
    uniform float u_lidPol;
    uniform float u_lidAlpha;  // 0..1 visibility of lid polarizer
    uniform float u_ambientDim; // 0 = bright sunny desk, 1 = shaded cozy room

    // Cellophane tape strips
    uniform int u_tapeCount;
    uniform vec4 u_tapeA[${MAX_TAPES}]; // (cx, cy, cosT, sinT)
    uniform vec4 u_tapeB[${MAX_TAPES}]; // (halfLen, halfWid, opdNm, seed)

    // 4 special clear objects: 0=spoon, 1=lid, 2=mica, 3=origami
    uniform vec4 u_objPos[4];   // (cx, cy, angle, activeScale)

    // Smooth minimum for spoon SDF
    float smin(float a, float b, float k) {
      float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
      return mix(b, a, h) - k * h * (1.0 - h);
    }

    float sdSegment(vec2 p, vec2 a, vec2 b) {
      vec2 pa = p - a, ba = b - a;
      float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
      return length(pa - ba * h);
    }

    float sdHex(vec2 p, float r) {
      const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
      p = abs(p);
      p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
      p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
      return length(p) * sign(p.y);
    }

    // Apply uniaxial birefringent retarder using precomputed (cosT, sinT)
    void applyRetarderCS(inout vec2 Ex, inout vec2 Ey, float opd, float c, float s, float invLambda) {
      vec2 Ef = Ex * c + Ey * s;
      vec2 Es = -Ex * s + Ey * c;
      float halfG = 3.14159265 * opd * invLambda;
      float cg = cos(halfG);
      float sg = sin(halfG);
      vec2 Ef2 = vec2(Ef.x * cg - Ef.y * sg, Ef.x * sg + Ef.y * cg);
      vec2 Es2 = vec2(Es.x * cg + Es.y * sg, -Es.x * sg + Es.y * cg);
      Ex = Ef2 * c - Es2 * s;
      Ey = Ef2 * s + Es2 * c;
    }

    // Evaluate transmitted intensity at one wavelength (nm) through 2..8 stacked layers
    float evalWavelengthMulti(
      float invLambda,
      float cb, float sb,
      float ca, float sa,
      int cnt,
      float o0, float c0, float s0,
      float o1, float c1, float s1,
      float o2, float c2, float s2,
      float o3, float c3, float s3,
      float o4, float c4, float s4,
      float o5, float c5, float s5,
      float o6, float c6, float s6,
      float o7, float c7, float s7
    ) {
      vec2 Ex = vec2(cb, 0.0);
      vec2 Ey = vec2(sb, 0.0);
      applyRetarderCS(Ex, Ey, o0, c0, s0, invLambda);
      applyRetarderCS(Ex, Ey, o1, c1, s1, invLambda);
      if (cnt > 2) applyRetarderCS(Ex, Ey, o2, c2, s2, invLambda);
      if (cnt > 3) applyRetarderCS(Ex, Ey, o3, c3, s3, invLambda);
      if (cnt > 4) applyRetarderCS(Ex, Ey, o4, c4, s4, invLambda);
      if (cnt > 5) applyRetarderCS(Ex, Ey, o5, c5, s5, invLambda);
      if (cnt > 6) applyRetarderCS(Ex, Ey, o6, c6, s6, invLambda);
      if (cnt > 7) applyRetarderCS(Ex, Ey, o7, c7, s7, invLambda);

      vec2 Eout = Ex * ca + Ey * sa;
      return dot(Eout, Eout);
    }

    // Exact Fresnel-Arago analytical single-layer formula (identical to 1-layer Jones calculus, 6x faster!)
    vec3 computeSingleLayerColor(float beta, float alpha, float opd, float theta) {
      float cab = cos(alpha - beta);
      float baseT = cab * cab;
      float s2 = sin(2.0 * (theta - beta)) * sin(2.0 * (theta - alpha));
      vec3 rgb = vec3(0.0);
      float t;
      t = sin(3.14159265 * opd / 410.0); rgb += (baseT - s2 * t * t) * vec3(+0.00967, -0.00811, +0.05724);
      t = sin(3.14159265 * opd / 440.0); rgb += (baseT - s2 * t * t) * vec3(+0.06899, -0.06594, +0.55168);
      t = sin(3.14159265 * opd / 470.0); rgb += (baseT - s2 * t * t) * vec3(-0.05055, +0.01133, +0.43933);
      t = sin(3.14159265 * opd / 500.0); rgb += (baseT - s2 * t * t) * vec3(-0.19952, +0.18985, +0.06858);
      t = sin(3.14159265 * opd / 530.0); rgb += (baseT - s2 * t * t) * vec3(-0.25811, +0.44506, -0.03713);
      t = sin(3.14159265 * opd / 560.0); rgb += (baseT - s2 * t * t) * vec3(+0.11692, +0.36570, -0.04683);
      t = sin(3.14159265 * opd / 590.0); rgb += (baseT - s2 * t * t) * vec3(+0.56744, +0.10698, -0.02408);
      t = sin(3.14159265 * opd / 620.0); rgb += (baseT - s2 * t * t) * vec3(+0.56659, -0.02812, -0.00741);
      t = sin(3.14159265 * opd / 650.0); rgb += (baseT - s2 * t * t) * vec3(+0.17857, -0.01677, -0.00136);
      float ext = 1.0 - baseT;
      return max(rgb, vec3(0.0)) + vec3(0.011, 0.013, 0.034) * ext;
    }

    // CIE 1931 D65-normalized 9-wavelength spectral integration -> linear sRGB
    vec3 computePolarizedColor(
      float beta,
      float alpha,
      int cnt,
      float o0, float a0,
      float o1, float a1,
      float o2, float a2,
      float o3, float a3,
      float o4, float a4,
      float o5, float a5,
      float o6, float a6,
      float o7, float a7
    ) {
      if (cnt == 0) {
        float c = cos(alpha - beta);
        float t = c * c;
        vec3 base = vec3(t);
        vec3 leak = vec3(0.014, 0.016, 0.042) * (1.0 - t);
        return base + leak;
      }
      if (cnt == 1) {
        return computeSingleLayerColor(beta, alpha, o0, a0);
      }

      float cb = cos(beta), sb = sin(beta);
      float ca = cos(alpha), sa = sin(alpha);
      float c0 = cos(a0), s0 = sin(a0);
      float c1 = cos(a1), s1 = sin(a1);
      float c2 = (cnt > 2) ? cos(a2) : 1.0, s2 = (cnt > 2) ? sin(a2) : 0.0;
      float c3 = (cnt > 3) ? cos(a3) : 1.0, s3 = (cnt > 3) ? sin(a3) : 0.0;
      float c4 = (cnt > 4) ? cos(a4) : 1.0, s4 = (cnt > 4) ? sin(a4) : 0.0;
      float c5 = (cnt > 5) ? cos(a5) : 1.0, s5 = (cnt > 5) ? sin(a5) : 0.0;
      float c6 = (cnt > 6) ? cos(a6) : 1.0, s6 = (cnt > 6) ? sin(a6) : 0.0;
      float c7 = (cnt > 7) ? cos(a7) : 1.0, s7 = (cnt > 7) ? sin(a7) : 0.0;

      vec3 rgb = vec3(0.0);
      rgb += evalWavelengthMulti(1.0/410.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(+0.00967, -0.00811, +0.05724);
      rgb += evalWavelengthMulti(1.0/440.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(+0.06899, -0.06594, +0.55168);
      rgb += evalWavelengthMulti(1.0/470.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(-0.05055, +0.01133, +0.43933);
      rgb += evalWavelengthMulti(1.0/500.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(-0.19952, +0.18985, +0.06858);
      rgb += evalWavelengthMulti(1.0/530.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(-0.25811, +0.44506, -0.03713);
      rgb += evalWavelengthMulti(1.0/560.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(+0.11692, +0.36570, -0.04683);
      rgb += evalWavelengthMulti(1.0/590.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(+0.56744, +0.10698, -0.02408);
      rgb += evalWavelengthMulti(1.0/620.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(+0.56659, -0.02812, -0.00741);
      rgb += evalWavelengthMulti(1.0/650.0, cb,sb,ca,sa, cnt, o0,c0,s0,o1,c1,s1,o2,c2,s2,o3,c3,s3,o4,c4,s4,o5,c5,s5,o6,c6,s6,o7,c7,s7) * vec3(+0.17857, -0.01677, -0.00136);

      float ext = 1.0 - cos(alpha - beta) * cos(alpha - beta);
      rgb = max(rgb, vec3(0.0)) + vec3(0.011, 0.013, 0.034) * ext;
      return rgb;
    }

    void main() {
      // Board space: y in [-0.5, 0.5], x in [-aspect/2, aspect/2]
      vec2 p = vec2((v_uv.x - 0.5) * u_aspect, (0.5 - v_uv.y));

      // Fixed 8-slot retarder stack (WebGL1 safe, zero dynamic array indexing)
      int cnt = 0;
      float o0=0.0,a0=0.0, o1=0.0,a1=0.0, o2=0.0,a2=0.0, o3=0.0,a3=0.0;
      float o4=0.0,a4=0.0, o5=0.0,a5=0.0, o6=0.0,a6=0.0, o7=0.0,a7=0.0;

      float clearEdge = 0.0;
      float clearSheen = 0.0;
      float clearTint = 0.0;
      float specularHi = 0.0;

      // 1) Evaluate all cellophane tape strips
      for (int i = 0; i < ${MAX_TAPES}; i++) {
        if (i >= u_tapeCount) break;
        vec4 ta = u_tapeA[i];
        vec4 tb = u_tapeB[i];
        vec2 d = p - ta.xy;
        float lx = d.x * ta.z + d.y * ta.w;
        float ly = -d.x * ta.w + d.y * ta.z;

        // Serrated dispenser tear edge on both ends
        float saw = abs(fract(ly / 0.0105 + 0.5) - 0.5) * 0.0075;
        float effHalfL = tb.x - saw;

        float dx = abs(lx) - effHalfL;
        float dy = abs(ly) - tb.y;
        float sdf = max(dx, dy);

        if (sdf < 0.004) {
          float inside = 1.0 - smoothstep(-0.0022, 0.0018, sdf);
          // Subtle glossy edge & realistic tape-film body visibility when unpolarized
          float edgeLine = exp(-abs(sdf) * 520.0);
          clearEdge = max(clearEdge, edgeLine * 0.85);
          clearTint += inside * 0.042;
          // Diagonal glossy highlight along tape strip
          float sheen = inside * (0.5 + 0.5 * sin(lx * 18.0 + ly * 28.0 + tb.w)) * 0.032;
          clearSheen += sheen;

          if (sdf < 0.0) {
            float opd = tb.z + 11.0 * sin(lx * 22.0 + tb.w) * cos(ly * 38.0 - tb.w * 0.7);
            float ang = atan(ta.w, ta.z);
            if (cnt == 0) { o0 = opd; a0 = ang; }
            else if (cnt == 1) { o1 = opd; a1 = ang; }
            else if (cnt == 2) { o2 = opd; a2 = ang; }
            else if (cnt == 3) { o3 = opd; a3 = ang; }
            else if (cnt == 4) { o4 = opd; a4 = ang; }
            else if (cnt == 5) { o5 = opd; a5 = ang; }
            else if (cnt == 6) { o6 = opd; a6 = ang; }
            else if (cnt == 7) { o7 = opd; a7 = ang; }
            if (cnt < 8) cnt++;
          }
        }
      }

      // 2) Object 0: Clear Plastic Spoon (injection-molding flow-stress isochromatics)
      if (u_objPos[0].w > 0.01) {
        vec2 dp = (p - u_objPos[0].xy) / u_objPos[0].w;
        float c = cos(u_objPos[0].z), s = sin(u_objPos[0].z);
        vec2 q = vec2(dp.x * c + dp.y * s, -dp.x * s + dp.y * c);

        // Spoon handle + oval bowl SDF
        float handleD = sdSegment(q, vec2(-0.175, 0.0), vec2(0.025, 0.0)) - mix(0.0155, 0.0105, smoothstep(-0.17, 0.02, q.x));
        vec2 bq = (q - vec2(0.095, 0.0)) / vec2(0.088, 0.056);
        float bowlD = (length(bq) - 1.0) * 0.062;
        float sdf = smin(handleD, bowlD, 0.018);

        if (sdf < 0.005) {
          float inside = 1.0 - smoothstep(-0.0025, 0.002, sdf);
          float rim = exp(-abs(sdf) * 420.0);
          float bowlConcave = exp(-abs(length(bq) - 0.78) * 18.0) * step(0.02, q.x) * inside;
          clearEdge = max(clearEdge, rim * 1.15);
          clearTint += inside * 0.075;
          specularHi = max(specularHi, (rim * 0.55 + bowlConcave * 0.45) * inside);

          if (sdf < 0.0) {
            // Authentic injection-molded stress distribution: intense at narrow neck & edges, sweeping contours in bowl
            float neckPeak = exp(-pow((q.x - 0.005) / 0.048, 2.0));
            float edgeStress = smoothstep(-0.035, 0.0, sdf);
            float bowlWave = length(bq * vec2(1.0, 1.35));
            float opd = 240.0
              + 820.0 * neckPeak * (0.45 + 0.85 * abs(q.y) / 0.018)
              + 520.0 * edgeStress
              + 440.0 * smoothstep(0.0, 1.0, bowlWave) * step(0.0, q.x)
              + 180.0 * abs(sin(q.x * 26.0)) * step(q.x, 0.02);
            // Flow streamline direction bends around neck and radiates into bowl
            vec2 flowDir = q.x < 0.02
              ? vec2(1.0, q.y * 12.0 * neckPeak)
              : normalize(vec2(0.75, q.y * 5.2) + 0.35 * bq);
            float ang = atan(flowDir.y, flowDir.x) + u_objPos[0].z;

            if (cnt == 0) { o0 = opd; a0 = ang; }
            else if (cnt == 1) { o1 = opd; a1 = ang; }
            else if (cnt == 2) { o2 = opd; a2 = ang; }
            else if (cnt == 3) { o3 = opd; a3 = ang; }
            else if (cnt == 4) { o4 = opd; a4 = ang; }
            else if (cnt == 5) { o5 = opd; a5 = ang; }
            else if (cnt == 6) { o6 = opd; a6 = ang; }
            else if (cnt == 7) { o7 = opd; a7 = ang; }
            if (cnt < 8) cnt++;
          }
        }
      }

      // 3) Object 1: Clear Plastic Cup Lid (radial stress -> Maltese Cross isogyre + rainbow rings!)
      if (u_objPos[1].w > 0.01) {
        vec2 dp = (p - u_objPos[1].xy) / u_objPos[1].w;
        float c = cos(u_objPos[1].z), s = sin(u_objPos[1].z);
        vec2 q = vec2(dp.x * c + dp.y * s, -dp.x * s + dp.y * c);
        float r = length(q);
        float R = 0.125;
        float sdf = r - R;

        if (sdf < 0.005) {
          float inside = 1.0 - smoothstep(-0.0025, 0.002, sdf);
          float outerRim = exp(-abs(r - R) * 440.0);
          float snapRim = exp(-abs(r - R * 0.87) * 340.0);
          float stepRim = exp(-abs(r - R * 0.66) * 280.0);
          float gateDot = exp(-abs(r - 0.010) * 420.0);
          // Tiny straw X-slit near slight offset
          vec2 sq = q - vec2(0.0, 0.0);
          float slit = (max(abs(sq.x), abs(sq.y)) < 0.022) ? max(exp(-abs(sq.x)*500.0), exp(-abs(sq.y)*500.0)) * 0.35 : 0.0;

          clearEdge = max(clearEdge, max(outerRim * 1.15, max(snapRim * 0.75, max(stepRim * 0.5, gateDot * 0.6))));
          clearTint += inside * 0.068;
          specularHi = max(specularHi, (outerRim * 0.55 + snapRim * 0.4 + slit) * inside);

          if (sdf < 0.0) {
            // Pure radial optic axis -> genuine Maltese cross dark isogyres!
            float radialNorm = r / R;
            float opd = 120.0
              + 1180.0 * pow(clamp(radialNorm, 0.0, 1.0), 0.92)
              + 160.0 * smoothstep(0.75, 0.92, radialNorm)
              + 90.0 * sin(radialNorm * 14.0);
            float ang = atan(q.y, q.x) + u_objPos[1].z;

            if (cnt == 0) { o0 = opd; a0 = ang; }
            else if (cnt == 1) { o1 = opd; a1 = ang; }
            else if (cnt == 2) { o2 = opd; a2 = ang; }
            else if (cnt == 3) { o3 = opd; a3 = ang; }
            else if (cnt == 4) { o4 = opd; a4 = ang; }
            else if (cnt == 5) { o5 = opd; a5 = ang; }
            else if (cnt == 6) { o6 = opd; a6 = ang; }
            else if (cnt == 7) { o7 = opd; a7 = ang; }
            if (cnt < 8) cnt++;
          }
        }
      }

      // 4) Object 2: Thin Clear Mica Crystal Flake (stepped hexagonal cleavage terraces)
      if (u_objPos[2].w > 0.01) {
        vec2 dp = (p - u_objPos[2].xy) / u_objPos[2].w;
        float c = cos(u_objPos[2].z), s = sin(u_objPos[2].z);
        vec2 q = vec2(dp.x * c + dp.y * s, -dp.x * s + dp.y * c);
        // Slightly elongated natural hexagonal mica plate
        vec2 mq = q * vec2(0.88, 1.08);
        float dOuter = sdHex(mq, 0.095);
        float dStep1 = sdHex(mq - vec2(0.012, 0.008), 0.072);
        float dStep2 = sdHex(mq - vec2(0.022, -0.006), 0.048);
        float dStep3 = sdHex(mq - vec2(0.015, -0.014), 0.026);

        if (dOuter < 0.005) {
          float inside = 1.0 - smoothstep(-0.0022, 0.0018, dOuter);
          float e0 = exp(-abs(dOuter) * 450.0);
          float e1 = exp(-abs(dStep1) * 400.0) * inside;
          float e2 = exp(-abs(dStep2) * 400.0) * inside;
          float e3 = exp(-abs(dStep3) * 400.0) * inside;
          clearEdge = max(clearEdge, max(e0 * 1.1, max(e1 * 0.65, max(e2 * 0.55, e3 * 0.45))));
          clearTint += inside * 0.085;
          specularHi = max(specularHi, (e0 * 0.5 + e1 * 0.35 + e2 * 0.25) * inside);

          if (dOuter < 0.0) {
            // Discrete atomic cleavage terraces jump OPD in crystalline steps
            float steps = 1.0;
            if (dStep1 < 0.0) steps += 1.0;
            if (dStep2 < 0.0) steps += 1.0;
            if (dStep3 < 0.0) steps += 1.0;
            float opd = steps * 275.0 + 35.0;
            float ang = u_objPos[2].z + 0.42;

            if (cnt == 0) { o0 = opd; a0 = ang; }
            else if (cnt == 1) { o1 = opd; a1 = ang; }
            else if (cnt == 2) { o2 = opd; a2 = ang; }
            else if (cnt == 3) { o3 = opd; a3 = ang; }
            else if (cnt == 4) { o4 = opd; a4 = ang; }
            else if (cnt == 5) { o5 = opd; a5 = ang; }
            else if (cnt == 6) { o6 = opd; a6 = ang; }
            else if (cnt == 7) { o7 = opd; a7 = ang; }
            if (cnt < 8) cnt++;
          }
        }
      }

      // 5) Object 3: Folded Clear Cellophane Origami Square (multi-angle crystalline facets)
      if (u_objPos[3].w > 0.01) {
        vec2 dp = (p - u_objPos[3].xy) / u_objPos[3].w;
        float c = cos(u_objPos[3].z), s = sin(u_objPos[3].z);
        vec2 q = vec2(dp.x * c + dp.y * s, -dp.x * s + dp.y * c);
        float halfS = 0.092;
        float sdf = max(abs(q.x), abs(q.y)) - halfS;

        if (sdf < 0.005) {
          float inside = 1.0 - smoothstep(-0.0022, 0.0018, sdf);
          float eBox = exp(-abs(sdf) * 440.0);
          // Crisp origami fold crease lines
          float crease1 = exp(-abs(q.x - q.y * 0.85) * 340.0) * inside;
          float crease2 = exp(-abs(q.x + q.y * 1.15 - 0.015) * 340.0) * inside;
          float crease3 = exp(-abs(q.y - 0.025) * 320.0) * inside;
          clearEdge = max(clearEdge, max(eBox * 1.05, max(crease1 * 0.7, max(crease2 * 0.65, crease3 * 0.55))));
          clearTint += inside * 0.062;
          specularHi = max(specularHi, (eBox * 0.45 + crease1 * 0.45 + crease2 * 0.4) * inside);

          if (sdf < 0.0) {
            float f1 = step(0.0, q.x - q.y * 0.85);
            float f2 = step(0.0, q.x + q.y * 1.15 - 0.015);
            float f3 = step(0.0, q.y - 0.025);
            float opd = 320.0 + f1 * 230.0 + f2 * 310.0 + f3 * 165.0;
            float ang = u_objPos[3].z + f1 * 0.48 - f2 * 0.36 + f3 * 0.28;

            if (cnt == 0) { o0 = opd; a0 = ang; }
            else if (cnt == 1) { o1 = opd; a1 = ang; }
            else if (cnt == 2) { o2 = opd; a2 = ang; }
            else if (cnt == 3) { o3 = opd; a3 = ang; }
            else if (cnt == 4) { o4 = opd; a4 = ang; }
            else if (cnt == 5) { o5 = opd; a5 = ang; }
            else if (cnt == 6) { o6 = opd; a6 = ang; }
            else if (cnt == 7) { o7 = opd; a7 = ang; }
            if (cnt < 8) cnt++;
          }
        }
      }

      // --- Unpolarized daylight frosted-glass view (outside any analyzer) ---
      // Warm sunlit frosted skylight plate (brighter toward upper-left window at y=-0.5)
      float sunGrad = 0.5 + 0.5 * dot(normalize(vec2(-0.60, -0.80)), p);
      vec3 brightGlass = mix(vec3(0.935, 0.922, 0.892), vec3(0.992, 0.985, 0.962), clamp(sunGrad, 0.0, 1.0));
      // Subtle frosted-glass vignette inside wood frame
      float borderDist = min(min(v_uv.x, 1.0 - v_uv.x), min(v_uv.y, 1.0 - v_uv.y));
      float innerAO = smoothstep(0.0, 0.055, borderDist);
      brightGlass *= mix(0.86, 1.0, innerAO);
      // Dim unpolarized glass slightly when room curtain dims
      brightGlass *= mix(1.0, 0.68, u_ambientDim);

      // Clear transparent film/plastic looks completely colorless without an analyzer!
      vec3 unpolColor = brightGlass;
      // Subtle translucent milky-blueish plastic refractive tint + glossy edges
      unpolColor = mix(unpolColor, vec3(0.89, 0.92, 0.95) * mix(1.0, 0.72, u_ambientDim), clamp(clearTint, 0.0, 0.24));
      unpolColor += vec3(clearSheen);
      unpolColor = mix(unpolColor, vec3(0.64, 0.68, 0.73) * mix(1.0, 0.75, u_ambientDim), clamp(clearEdge * 0.42, 0.0, 0.55));
      unpolColor += vec3(0.95, 0.97, 1.0) * specularHi * 0.42;

      // --- Determine analyzer coverage: Giant Lid (sweeps from top y=-0.5 to bottom y=+0.5) OR Round Hand-Lens ---
      float lidMask = u_lidAlpha * (1.0 - smoothstep(u_lidDropY - 0.012, u_lidDropY + 0.012, p.y));
      float lensDist = length(p - u_lens.xy);
      float lensMask = u_lens.w * (1.0 - smoothstep(u_lens.z - 0.004, u_lens.z + 0.004, lensDist));

      vec3 finalColor = unpolColor;

      // If pixel is covered by either analyzer, run exact 9-wavelength Jones calculus!
      float activeAnalyzer = max(lidMask, lensMask);
      if (activeAnalyzer > 0.002) {
        // Choose analyzer angle (lid takes precedence once covering)
        float alpha = (lidMask >= lensMask) ? u_lidPol : u_lensPol;

        vec3 linPol = computePolarizedColor(
          u_bottomPol, alpha, cnt,
          o0,a0, o1,a1, o2,a2, o3,a3, o4,a4, o5,a5, o6,a6, o7,a7
        );

        // Subtle physical luminous boost & warm sunlight tinting of the backlit panel
        linPol *= vec3(1.04, 1.02, 1.00) * mix(1.02, 1.15, u_ambientDim);
        // Gamma encode linear sRGB -> sRGB
        vec3 polSrgb = pow(clamp(linPol, 0.0, 1.0), vec3(1.0 / 2.2));

        // Keep crisp delicate specular edges of transparent objects visible on top of interference colors
        polSrgb += vec3(0.88, 0.93, 1.0) * (clearEdge * 0.14 + specularHi * 0.24);
        // Slight optical glass sheen across polarizer lens/lid
        float glassGlint = smoothstep(0.68, 0.98, 0.5 + 0.5 * sin(p.x * 3.1 - p.y * 2.4 + 0.7));
        polSrgb += vec3(0.035, 0.04, 0.05) * glassGlint;

        // Soft inner shadow right along the leading edge of descending lid
        float lidLeadingGlow = u_lidAlpha * exp(-abs(p.y - u_lidDropY) * 65.0) * step(u_lidDropY, 0.48) * step(-0.48, u_lidDropY);
        polSrgb += vec3(0.35, 0.45, 0.55) * lidLeadingGlow * 0.45;

        // Soft border darkening near glass edges when closed
        polSrgb *= mix(0.84, 1.0, innerAO);

        finalColor = mix(unpolColor, polSrgb, activeAnalyzer);
      }

      gl_FragColor = vec4(clamp(finalColor, 0.0, 1.0), 1.0);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('Optics shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  class OpticsRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.gl = canvas.getContext('webgl', {
        alpha: false,
        antialias: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
      }) || canvas.getContext('experimental-webgl', { preserveDrawingBuffer: true });

      this.ready = false;
      this.aspect = 1.25;
      this._lastSig = '';
      this.tapeABuf = new Float32Array(MAX_TAPES * 4);
      this.tapeBBuf = new Float32Array(MAX_TAPES * 4);
      this.objPosBuf = new Float32Array(4 * 4);

      if (!this.gl) {
        console.warn('WebGL unavailable, falling back to 2D approximation');
        return;
      }

      const gl = this.gl;
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (!vs || !fs) return;

      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.error('Optics program link error:', gl.getProgramInfoLog(prog));
        return;
      }

      this.prog = prog;
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        -1, -1, 1, -1, -1, 1,
        -1, 1, 1, -1, 1, 1,
      ]), gl.STATIC_DRAW);

      const locPos = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(locPos);
      gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

      this.u = {
        aspect: gl.getUniformLocation(prog, 'u_aspect'),
        time: gl.getUniformLocation(prog, 'u_time'),
        bottomPol: gl.getUniformLocation(prog, 'u_bottomPol'),
        lens: gl.getUniformLocation(prog, 'u_lens'),
        lensPol: gl.getUniformLocation(prog, 'u_lensPol'),
        lidDropY: gl.getUniformLocation(prog, 'u_lidDropY'),
        lidPol: gl.getUniformLocation(prog, 'u_lidPol'),
        lidAlpha: gl.getUniformLocation(prog, 'u_lidAlpha'),
        ambientDim: gl.getUniformLocation(prog, 'u_ambientDim'),
        tapeCount: gl.getUniformLocation(prog, 'u_tapeCount'),
        tapeA: gl.getUniformLocation(prog, 'u_tapeA[0]'),
        tapeB: gl.getUniformLocation(prog, 'u_tapeB[0]'),
        objPos: gl.getUniformLocation(prog, 'u_objPos[0]'),
      };

      this.ready = true;
    }

    resize(cssRect, dpr) {
      const scale = Math.min(dpr || 1, 2);
      const pw = Math.max(2, Math.round(cssRect.w * scale));
      const ph = Math.max(2, Math.round(cssRect.h * scale));
      this.canvas.style.left = cssRect.x + 'px';
      this.canvas.style.top = cssRect.y + 'px';
      this.canvas.style.width = cssRect.w + 'px';
      this.canvas.style.height = cssRect.h + 'px';
      if (this.canvas.width !== pw || this.canvas.height !== ph) {
        this.canvas.width = pw;
        this.canvas.height = ph;
      }
      this.aspect = cssRect.w / Math.max(1, cssRect.h);
      this._lastSig = '';
      if (this.ready) {
        this.gl.viewport(0, 0, pw, ph);
      }
    }

    render(state) {
      if (!this.ready) return;

      // Fast dirty check so resting frames don't burn GPU/CPU unnecessarily
      let sig = `${this.aspect.toFixed(4)}|${state.lensBoard.x.toFixed(4)},${state.lensBoard.y.toFixed(4)},${state.lensBoard.r.toFixed(4)},${state.lensBoard.active.toFixed(3)}|${state.lensPol.toFixed(4)}|${state.lidDropY.toFixed(4)}|${state.lidPol.toFixed(4)}|${state.lidAlpha.toFixed(3)}|${state.ambientDim.toFixed(3)}|${state.tapes.length}`;
      if (state.liveTape) {
        const lt = state.liveTape;
        sig += `|L:${lt.cx.toFixed(4)},${lt.cy.toFixed(4)},${lt.angle.toFixed(4)},${lt.halfLen.toFixed(4)}`;
      }
      if (state.tapes.length > 0) {
        const last = state.tapes[state.tapes.length - 1];
        sig += `|T:${last.cx.toFixed(3)},${last.cy.toFixed(3)},${last.seed.toFixed(2)}`;
      }
      for (let i = 0; i < 4; i++) {
        const o = state.objects[i];
        if (o && o.onBoardAlpha > 0.01) {
          sig += `|O${i}:${o.bx.toFixed(4)},${o.by.toFixed(4)},${o.angle.toFixed(4)},${o.onBoardAlpha.toFixed(3)}`;
        }
      }
      if (sig === this._lastSig) return;
      this._lastSig = sig;

      const gl = this.gl;
      gl.useProgram(this.prog);

      gl.uniform1f(this.u.aspect, this.aspect);
      gl.uniform1f(this.u.time, state.time);
      gl.uniform1f(this.u.bottomPol, state.bottomPol);

      // Hand lens in board coordinates
      gl.uniform4f(
        this.u.lens,
        state.lensBoard.x,
        state.lensBoard.y,
        state.lensBoard.r,
        state.lensBoard.active
      );
      gl.uniform1f(this.u.lensPol, state.lensPol);

      // Giant lid
      gl.uniform1f(this.u.lidDropY, state.lidDropY);
      gl.uniform1f(this.u.lidPol, state.lidPol);
      gl.uniform1f(this.u.lidAlpha, state.lidAlpha);
      gl.uniform1f(this.u.ambientDim, state.ambientDim);

      // Pack tape strips (plus live preview strip if drawing)
      let count = 0;
      const tapes = state.tapes;
      for (let i = 0; i < tapes.length && count < MAX_TAPES; i++) {
        const t = tapes[i];
        const idx = count * 4;
        this.tapeABuf[idx] = t.cx;
        this.tapeABuf[idx + 1] = t.cy;
        this.tapeABuf[idx + 2] = Math.cos(t.angle);
        this.tapeABuf[idx + 3] = Math.sin(t.angle);
        this.tapeBBuf[idx] = t.halfLen;
        this.tapeBBuf[idx + 1] = t.halfWid;
        this.tapeBBuf[idx + 2] = t.opd;
        this.tapeBBuf[idx + 3] = t.seed;
        count++;
      }
      if (state.liveTape && count < MAX_TAPES) {
        const t = state.liveTape;
        const idx = count * 4;
        this.tapeABuf[idx] = t.cx;
        this.tapeABuf[idx + 1] = t.cy;
        this.tapeABuf[idx + 2] = Math.cos(t.angle);
        this.tapeABuf[idx + 3] = Math.sin(t.angle);
        this.tapeBBuf[idx] = t.halfLen;
        this.tapeBBuf[idx + 1] = t.halfWid;
        this.tapeBBuf[idx + 2] = t.opd;
        this.tapeBBuf[idx + 3] = t.seed;
        count++;
      }

      gl.uniform1i(this.u.tapeCount, count);
      gl.uniform4fv(this.u.tapeA, this.tapeABuf);
      gl.uniform4fv(this.u.tapeB, this.tapeBBuf);

      // Pack 4 special clear objects (only active on/near board)
      for (let i = 0; i < 4; i++) {
        const o = state.objects[i];
        const idx = i * 4;
        if (o && o.onBoardAlpha > 0.01) {
          this.objPosBuf[idx] = o.bx;
          this.objPosBuf[idx + 1] = o.by;
          this.objPosBuf[idx + 2] = o.angle;
          this.objPosBuf[idx + 3] = o.scale * o.onBoardAlpha;
        } else {
          this.objPosBuf[idx] = 9.0;
          this.objPosBuf[idx + 1] = 9.0;
          this.objPosBuf[idx + 2] = 0.0;
          this.objPosBuf[idx + 3] = 0.0;
        }
      }
      gl.uniform4fv(this.u.objPos, this.objPosBuf);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  OpticsRenderer.MAX_TAPES = MAX_TAPES;
  global.OpticsRenderer = OpticsRenderer;
})(window);
