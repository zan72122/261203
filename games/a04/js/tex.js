'use strict';
// a04 textures: すべて起動時にCanvas 2Dで自作する。
// 体の羽毛アトラスは「羽を一枚ずつ」瓦のように重ねて描く（白黒の境目も羽の単位でギザつく）。
(function () {
  const A = window.A04;
  const { clamp, lerp } = A;
  const PS = A.PS;

  function mk(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  // ---- 羽スプライト（先端が上、根元が下）
  function featherSprite(w, h, root, mid, tip, barbCol, barbA) {
    const c = mk(w, h), g = c.getContext('2d');
    g.beginPath();
    g.moveTo(w * 0.5, h * 0.02);
    g.bezierCurveTo(w * 0.97, h * 0.1, w * 1.0, h * 0.62, w * 0.84, h);
    g.lineTo(w * 0.16, h);
    g.bezierCurveTo(0, h * 0.62, w * 0.03, h * 0.1, w * 0.5, h * 0.02);
    g.closePath();
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, tip); gr.addColorStop(0.4, mid); gr.addColorStop(1, root);
    g.fillStyle = gr; g.fill();
    g.save(); g.clip();
    g.strokeStyle = barbCol; g.lineWidth = 1.2; g.globalAlpha = barbA;
    for (let y = -h * 0.3; y < h; y += 3.2) {
      g.beginPath();
      g.moveTo(w * 0.5, y + h * 0.28); g.lineTo(0, y);
      g.moveTo(w * 0.5, y + h * 0.28); g.lineTo(w, y);
      g.stroke();
    }
    g.globalAlpha = barbA * 1.6;
    g.beginPath(); g.moveTo(w * 0.5, h * 0.06); g.lineTo(w * 0.5, h); g.stroke();
    // 両脇をわずかに沈める
    const eg = g.createLinearGradient(0, 0, w, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0.28)'); eg.addColorStop(0.28, 'rgba(0,0,0,0)');
    eg.addColorStop(0.72, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.globalAlpha = 0.5; g.fillStyle = eg; g.fillRect(0, 0, w, h);
    g.restore();
    return c;
  }
  function shadowSprite(w, h, col) {
    const c = mk(w, h), g = c.getContext('2d');
    const gr = g.createRadialGradient(w * 0.5, h * 0.45, 1, w * 0.5, h * 0.45, w * 0.55);
    gr.addColorStop(0, col); gr.addColorStop(0.6, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.save(); g.translate(w * 0.5, h * 0.5); g.scale(1, h / w); g.translate(-w * 0.5, -w * 0.5);
    g.fillRect(0, 0, w, w);
    g.restore();
    return c;
  }
  function heightSprite(w, h) {
    const c = mk(w, h), g = c.getContext('2d');
    g.beginPath();
    g.moveTo(w * 0.5, h * 0.02);
    g.bezierCurveTo(w * 0.97, h * 0.1, w * 1.0, h * 0.62, w * 0.84, h);
    g.lineTo(w * 0.16, h);
    g.bezierCurveTo(0, h * 0.62, w * 0.03, h * 0.1, w * 0.5, h * 0.02);
    g.closePath();
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgb(215,215,215)'); gr.addColorStop(0.25, 'rgb(250,250,250)'); gr.addColorStop(1, 'rgb(70,70,70)');
    g.fillStyle = gr; g.fill();
    g.save(); g.clip();
    const eg = g.createLinearGradient(0, 0, w, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0.6)'); eg.addColorStop(0.35, 'rgba(0,0,0,0)');
    eg.addColorStop(0.65, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = eg; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(w * 0.5, h * 0.05); g.lineTo(w * 0.5, h); g.stroke();
    g.restore();
    return c;
  }

  // ---- ジェンツーの模様（θ: 腹中心=0, 背中心=±π / L: cm）: 1=白 0=黒
  const BON_R = 5.1, BON_XM = 5.5;
  function bonnetDist(a, L) { // 白い帯（左右の目の上をつなぐ）までの距離（cm, 内側は負）
    const x = (Math.PI - a) * BON_R;
    const Lc = 59.3 + 0.42 * x, hw = 0.8 + 0.36 * Math.min(x, BON_XM);
    const dL = Math.abs(L - Lc) - hw;
    const dx = x - BON_XM;
    if (dx > 0) return Math.hypot(Math.max(dL + 0.6, 0), dx) - 0.6;
    return dL;
  }
  function bellyEdge(L) {
    if (L < 4) return lerp(2.62, 2.2, L / 4);
    if (L < 20) return lerp(2.2, 2.02, (L - 4) / 16);
    if (L < 34) return lerp(2.02, 1.84, (L - 20) / 14);
    if (L < 40) return lerp(1.84, 1.52, (L - 34) / 6);
    if (L < 44.5) return lerp(1.52, 1.2, (L - 40) / 4.5);
    if (L < 48.1) return 1.2 * Math.sqrt(Math.max(0, 1 - Math.pow((L - 44.5) / 3.6, 2)));
    return -1;
  }
  function pattern(th, L, rnd) {
    const a = Math.abs(th);
    if (L < 48.2 && a < bellyEdge(L)) return 1;
    if (L > 55 && L < 68) {
      const d = bonnetDist(a, L);
      if (d < 0 && L < 64.4) return 1;
      if (d < 2.6 && L < 63.0 && rnd < 0.34 * Math.exp(-d / 0.75)) return 1; // 白い斑点
    }
    return 0;
  }

  function featherAtlas() {
    const W = 2048, H = 2048, HW = 1024, HH = 1024;
    const alb = mk(W, H), hgt = mk(HW, HH);
    const g = alb.getContext('2d'), gh = hgt.getContext('2d');
    const rnd = A.rng(20261203);
    // 下塗り
    const step = 8;
    for (let y = 0; y < H; y += step) {
      const L = (y / H) * PS.LTOT;
      for (let x = 0; x < W; x += step) {
        const th = -Math.PI + (x / W) * A.TAU;
        g.fillStyle = pattern(th, L, 1) ? 'rgb(236,239,244)' : 'rgb(14,15,19)';
        g.fillRect(x, y, step, step);
      }
    }
    gh.fillStyle = 'rgb(60,60,60)'; gh.fillRect(0, 0, HW, HH);

    // スプライト群
    const SW = 44, SH = 60;
    const blackS = [], headS = [], whiteS = [];
    for (let i = 0; i < 5; i++) {
      const k = 0.82 + i * 0.09;
      blackS.push(featherSprite(SW, SH, 'rgb(9,10,14)', `rgb(${22 * k | 0},${24 * k | 0},${32 * k | 0})`, `rgb(${52 * k | 0},${58 * k | 0},${74 * k | 0})`, 'rgb(120,135,165)', 0.22));
      headS.push(featherSprite(SW, SH, 'rgb(8,8,11)', `rgb(${17 * k | 0},${18 * k | 0},${23 * k | 0})`, `rgb(${40 * k | 0},${43 * k | 0},${53 * k | 0})`, 'rgb(110,120,145)', 0.18));
      const w = 0.972 + i * 0.007;
      whiteS.push(featherSprite(SW, SH, `rgb(${236 * w | 0},${239 * w | 0},${245 * w | 0})`, `rgb(${246 * w | 0},${248 * w | 0},${251 * w | 0})`, `rgb(${Math.min(255, 255 * w) | 0},${Math.min(255, 255 * w) | 0},${Math.min(255, 253 * w) | 0})`, 'rgb(190,198,215)', 0.1));
    }
    const shB = shadowSprite(SW, SH, 'rgba(0,0,0,0.5)');
    const shW = shadowSprite(SW, SH, 'rgba(90,104,140,0.055)');
    const hS = heightSprite(SW, SH);

    const pxPerCmV = H / PS.LTOT;
    let L = 0.5, row = 0;
    while (L < PS.LTOT - 0.25) {
      const head = A.smooth(50, 57, L);
      const pitch = lerp(0.47, 0.25, head) * (L < 5 ? lerp(0.6, 1, L / 5) : 1);
      const C = Math.PI * (PS.fRW(L) + 0.5 * (PS.fRF(L) + PS.fRB(L)));
      const n = Math.max(10, Math.round(C / pitch));
      const wpx = Math.min(90, (W / n) * 1.5);
      const hpx = pitch * 2.1 * pxPerCmV;
      const stag = (row & 1) * 0.5;
      for (let i = 0; i < n; i++) {
        const u = (i + stag + (rnd() - 0.5) * 0.4) / n;
        const Lf = L + (rnd() - 0.5) * pitch * 0.35;
        const th = -Math.PI + u * A.TAU;
        const cls = pattern(th + (rnd() - 0.5) * 0.02, Lf, rnd());
        const vi = (rnd() * 5) | 0;
        const spr = cls ? whiteS[vi] : head > 0.5 ? headS[vi] : blackS[vi];
        const x = u * W, y = (Lf / PS.LTOT) * H;
        const sz = 0.9 + rnd() * 0.25;
        const fw = wpx * sz, fh = hpx * sz;
        for (let wrap = -1; wrap <= 1; wrap++) {
          const xx = x + wrap * W;
          if (xx < -fw || xx > W + fw) continue;
          g.drawImage(cls ? shW : shB, xx - fw * 0.62, y - fh * 1.2, fw * 1.24, fh * 1.25);
          g.drawImage(spr, xx - fw * 0.5, y - fh * 0.88, fw, fh);
          gh.drawImage(hS, (xx - fw * 0.5) * 0.5, (y - fh * 0.88) * 0.5, fw * 0.5, fh * 0.5);
        }
      }
      L += pitch * 0.5;
      row++;
    }
    return { albedo: alb, height: hgt };
  }

  // ---- 翼と尾のアトラス: 左半分=翼(u: 0..0.5 外側, 0.5..1 内側 / v: 付け根→先), 右半分=尾
  function partsAtlas() {
    const W = 1024, H = 1024;
    const c = mk(W, H), g = c.getContext('2d');
    const rnd = A.rng(4242);
    g.fillStyle = 'rgb(14,15,19)'; g.fillRect(0, 0, W, H);
    const SW = 28, SH = 36;
    const flip = (cv) => { const d = mk(cv.width, cv.height), q = d.getContext('2d'); q.translate(0, cv.height); q.scale(1, -1); q.drawImage(cv, 0, 0); return d; };
    const bl = [], wh = [], pk = [];
    for (let i = 0; i < 4; i++) {
      const k = 0.85 + i * 0.1;
      bl.push(flip(featherSprite(SW, SH, 'rgb(9,10,13)', `rgb(${20 * k | 0},${22 * k | 0},${29 * k | 0})`, `rgb(${46 * k | 0},${51 * k | 0},${64 * k | 0})`, 'rgb(110,125,150)', 0.2)));
      const w = 0.95 + i * 0.012;
      wh.push(flip(featherSprite(SW, SH, `rgb(${186 * w | 0},${190 * w | 0},${204 * w | 0})`, `rgb(${234 * w | 0},${236 * w | 0},${241 * w | 0})`, `rgb(${254 * w | 0},${254 * w | 0},${251 * w | 0})`, 'rgb(150,160,180)', 0.2)));
      pk.push(flip(featherSprite(SW, SH, `rgb(${196 * w | 0},${176 * w | 0},${180 * w | 0})`, `rgb(${238 * w | 0},${222 * w | 0},${222 * w | 0})`, `rgb(${252 * w | 0},${242 * w | 0},${240 * w | 0})`, 'rgb(170,150,160)', 0.2)));
    }
    const fpat = (u, t) => { // 0 黒, 1 白, 2 うすいピンク
      if (u < 0.5) return Math.abs(u - 0.5) < 0.04 && t > 0.08 && t < 0.97 ? 1 : 0;
      if (t > 0.84 - 0.25 * Math.abs(u - 0.72)) return 0;
      if (u > 0.935 || u < 0.515 && t < 0.08) return u > 0.935 ? 0 : 1;
      if (Math.abs(u - 0.73) < 0.13 && t > 0.1 && t < 0.72) return 2;
      return 1;
    };
    // 下塗り
    for (let y = 0; y < H; y += 8) for (let x = 0; x < 512; x += 8) {
      const p = fpat(x / 512, y / H);
      g.fillStyle = p === 0 ? 'rgb(14,15,19)' : p === 1 ? 'rgb(222,225,232)' : 'rgb(232,214,214)';
      g.fillRect(x, y, 8, 8);
    }
    const pitch = 9.5;
    let row = 0;
    for (let y = H + 8; y > -8; y -= pitch * 0.55) {
      const n = Math.round(512 / pitch);
      for (let i = 0; i < n; i++) {
        const x = ((i + (row & 1) * 0.5 + (rnd() - 0.5) * 0.4) / n) * 512;
        const p = fpat(clamp(x / 512 + (rnd() - 0.5) * 0.012, 0, 0.999), clamp(y / H + (rnd() - 0.5) * 0.01, 0, 1));
        const spr = (p === 0 ? bl : p === 1 ? wh : pk)[(rnd() * 4) | 0];
        const fw = pitch * 1.5, fh = pitch * 2.0;
        if (x - fw * 0.5 < 512) {
          g.save(); g.beginPath(); g.rect(0, 0, 512, H); g.clip();
          g.drawImage(spr, x - fw * 0.5, y - fh * 0.12, fw, fh);
          if (x < fw) g.drawImage(spr, x + 512 - fw * 0.5, y - fh * 0.12, fw, fh);
          if (x > 512 - fw) g.drawImage(spr, x - 512 - fw * 0.5, y - fh * 0.12, fw, fh);
          g.restore();
        }
      }
      row++;
    }
    // 尾: 長くて硬い羽の束
    g.save(); g.beginPath(); g.rect(512, 0, 512, H); g.clip();
    g.fillStyle = 'rgb(13,14,18)'; g.fillRect(512, 0, 512, H);
    for (let i = 0; i < 46; i++) {
      const x = 512 + ((i + rnd() * 0.6) / 46) * 512;
      const k = 0.7 + rnd() * 0.7;
      const gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, `rgba(${30 * k | 0},${33 * k | 0},${42 * k | 0},0.95)`);
      gr.addColorStop(1, `rgba(${52 * k | 0},${54 * k | 0},${60 * k | 0},0.95)`);
      g.fillStyle = gr;
      const w = 9 + rnd() * 6;
      g.beginPath(); g.moveTo(x - w * 0.5, 0); g.lineTo(x + w * 0.5, 0); g.lineTo(x + w * 0.3 + (rnd() - 0.5) * 8, H); g.lineTo(x - w * 0.3, H); g.closePath(); g.fill();
      g.strokeStyle = `rgba(${78 * k | 0},${82 * k | 0},${92 * k | 0},0.7)`; g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rnd() - 0.5) * 6, H); g.stroke();
    }
    g.restore();
    return c;
  }

  // ---- 展示室の奥の壁（南極の絵が描かれた壁）
  function mural() {
    const W = 2048, H = 1024;
    const c = mk(W, H), g = c.getContext('2d');
    const rnd = A.rng(777);
    const hor = H * 0.64;
    // 空
    let gr = g.createLinearGradient(0, 0, 0, hor);
    gr.addColorStop(0, 'rgb(118,162,205)'); gr.addColorStop(0.55, 'rgb(170,203,228)'); gr.addColorStop(1, 'rgb(226,236,240)');
    g.fillStyle = gr; g.fillRect(0, 0, W, hor);
    // 雲（刷毛あと風）
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W, y = hor * (0.12 + rnd() * 0.62), w = 120 + rnd() * 320, h = 14 + rnd() * 30;
      const cg = g.createRadialGradient(x, y, 2, x, y, w * 0.5);
      cg.addColorStop(0, 'rgba(255,255,255,0.5)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); g.translate(x, y); g.scale(1, h / w * 2); g.translate(-x, -y);
      g.fillStyle = cg; g.fillRect(x - w, y - w, w * 2, w * 2); g.restore();
    }
    // 山並み
    const ridge = (base, amp, seed, colTop, colBot, facets) => {
      const pts = [];
      for (let x = -20; x <= W + 20; x += 14) {
        const n = A.fbm(x * 0.0042 + seed, seed * 1.7, 5);
        const j = A.vnoise(x * 0.05 + seed, 3.1) * 0.12;
        pts.push([x, base - amp * Math.pow(Math.max(0, n * 1.55 - 0.28 + j), 1.25)]);
      }
      g.beginPath(); g.moveTo(-20, hor + 4);
      for (const p of pts) g.lineTo(p[0], p[1]);
      g.lineTo(W + 20, hor + 4); g.closePath();
      const mg = g.createLinearGradient(0, base - amp, 0, hor);
      mg.addColorStop(0, colTop); mg.addColorStop(1, colBot);
      g.fillStyle = mg; g.fill();
      // 影の面
      g.save(); g.clip();
      for (let i = 0; i < facets; i++) {
        const k = (rnd() * (pts.length - 4)) | 0;
        const p = pts[k + 1];
        const w = 30 + rnd() * 90, h = 40 + rnd() * 150;
        g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] + w, p[1] + h); g.lineTo(p[0] + w * 0.2, p[1] + h * 1.2); g.closePath();
        g.fillStyle = `rgba(110,140,185,${0.1 + rnd() * 0.16})`; g.fill();
        g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(p[0] - w * 0.7, p[1] + h * 0.8); g.lineTo(p[0] - w * 0.1, p[1] + h); g.closePath();
        g.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.2})`; g.fill();
      }
      g.restore();
    };
    ridge(hor - 30, 300, 3.3, 'rgb(205,220,238)', 'rgb(214,228,240)', 60);
    ridge(hor - 6, 190, 9.1, 'rgb(236,243,250)', 'rgb(200,220,238)', 80);
    // 海
    gr = g.createLinearGradient(0, hor, 0, H);
    gr.addColorStop(0, 'rgb(150,190,214)'); gr.addColorStop(0.3, 'rgb(96,150,190)'); gr.addColorStop(1, 'rgb(70,124,170)');
    g.fillStyle = gr; g.fillRect(0, hor, W, H - hor);
    // 流氷と氷山
    for (let i = 0; i < 70; i++) {
      const y = hor + 6 + Math.pow(rnd(), 1.6) * (H - hor - 20);
      const sc = 0.25 + ((y - hor) / (H - hor)) * 1.3;
      const x = rnd() * W, w = (60 + rnd() * 170) * sc, h = (6 + rnd() * 10) * sc;
      g.fillStyle = 'rgba(244,249,252,0.95)';
      g.beginPath(); g.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, A.TAU); g.fill();
      g.fillStyle = 'rgba(120,165,200,0.5)';
      g.beginPath(); g.ellipse(x, y + h * 0.45, w * 0.48, h * 0.28, 0, 0, Math.PI); g.fill();
    }
    for (let i = 0; i < 7; i++) {
      const x = 90 + rnd() * (W - 180), y = hor + 4 + rnd() * 26, w = 90 + rnd() * 190, h = 40 + rnd() * 90;
      g.beginPath(); g.moveTo(x - w * 0.5, y);
      g.lineTo(x - w * 0.36, y - h * (0.5 + rnd() * 0.3)); g.lineTo(x - w * 0.1, y - h); g.lineTo(x + w * 0.16, y - h * (0.7 + rnd() * 0.25));
      g.lineTo(x + w * 0.4, y - h * 0.42); g.lineTo(x + w * 0.5, y); g.closePath();
      const ig = g.createLinearGradient(x - w * 0.5, 0, x + w * 0.5, 0);
      ig.addColorStop(0, 'rgb(250,253,255)'); ig.addColorStop(0.55, 'rgb(226,238,247)'); ig.addColorStop(1, 'rgb(170,202,228)');
      g.fillStyle = ig; g.fill();
      g.fillStyle = 'rgba(96,150,190,0.35)'; g.beginPath(); g.ellipse(x, y + 5, w * 0.5, 7, 0, 0, A.TAU); g.fill();
    }
    // 刷毛のムラ
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * W, y = rnd() * H, w = 30 + rnd() * 110;
      g.strokeStyle = rnd() < 0.5 ? `rgba(255,255,255,${rnd() * 0.05})` : `rgba(40,70,110,${rnd() * 0.04})`;
      g.lineWidth = 2 + rnd() * 5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + (rnd() - 0.5) * 8); g.stroke();
    }
    return c;
  }

  // ---- 魚（アジ/シシャモ系の小魚）u: 頭→尾, v: 背→側面→腹→側面→背
  function fish() {
    const W = 256, H = 128;
    const c = mk(W, H), g = c.getContext('2d');
    const rnd = A.rng(99);
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgb(48,74,92)'); gr.addColorStop(0.14, 'rgb(74,108,124)'); gr.addColorStop(0.22, 'rgb(176,196,204)');
    gr.addColorStop(0.36, 'rgb(226,232,236)'); gr.addColorStop(0.5, 'rgb(246,246,244)');
    gr.addColorStop(0.64, 'rgb(226,232,236)'); gr.addColorStop(0.78, 'rgb(176,196,204)'); gr.addColorStop(0.86, 'rgb(74,108,124)'); gr.addColorStop(1, 'rgb(48,74,92)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // うろこ
    for (let y = 0; y < H; y += 5) for (let x = 44 + ((y / 5) & 1) * 3; x < W - 30; x += 6) {
      g.strokeStyle = `rgba(255,255,255,${0.08 + rnd() * 0.16})`; g.lineWidth = 1;
      g.beginPath(); g.arc(x, y, 3, -1.1, 1.1); g.stroke();
    }
    for (const yy of [H * 0.25, H * 0.75]) {
      // 側線（金色がかった帯）
      g.fillStyle = 'rgba(214,200,140,0.35)'; g.fillRect(40, yy - 4, W - 80, 6);
      // えら
      g.strokeStyle = 'rgba(60,80,95,0.7)'; g.lineWidth = 2;
      g.beginPath(); g.arc(30, yy, 16, -1.0, 1.0); g.stroke();
      // 目
      g.fillStyle = 'rgb(236,238,232)'; g.beginPath(); g.arc(17, yy, 7.5, 0, A.TAU); g.fill();
      g.fillStyle = 'rgb(12,14,18)'; g.beginPath(); g.arc(17, yy, 4.4, 0, A.TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(15.5, yy - 1.6, 1.3, 0, A.TAU); g.fill();
    }
    // 尾びれ側は半透明っぽい灰色
    const tg = g.createLinearGradient(W - 40, 0, W, 0);
    tg.addColorStop(0, 'rgba(120,140,150,0)'); tg.addColorStop(1, 'rgba(96,116,128,0.9)');
    g.fillStyle = tg; g.fillRect(W - 40, 0, 40, H);
    return c;
  }

  // ---- タイル可能なノイズ（シェーダ用）R,G: なめらか（周期違い） B: 白色 A: なめらか細かめ
  function noise() {
    const N = 256, d = new Uint8Array(N * N * 4);
    const tile = (x, y, P, seed) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const h = (a, b) => A.hash2(((a % P) + P) % P + seed * 131, ((b % P) + P) % P + seed * 57);
      const a = h(xi, yi), b = h(xi + 1, yi), c2 = h(xi, yi + 1), d2 = h(xi + 1, yi + 1);
      return a + (b - a) * u + (c2 - a) * v + (a - b - c2 + d2) * u * v;
    };
    const rnd = A.rng(5);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 4;
      const r = tile(x / 32, y / 32, 8, 1) * 0.55 + tile(x / 16, y / 16, 16, 2) * 0.3 + tile(x / 8, y / 8, 32, 3) * 0.15;
      const g2 = tile(x / 16, y / 16, 16, 4) * 0.5 + tile(x / 8, y / 8, 32, 5) * 0.3 + tile(x / 4, y / 4, 64, 6) * 0.2;
      const a = tile(x / 4, y / 4, 64, 7) * 0.6 + tile(x / 2, y / 2, 128, 8) * 0.4;
      d[o] = clamp(r * 255, 0, 255); d[o + 1] = clamp(g2 * 255, 0, 255); d[o + 2] = (rnd() * 255) | 0; d[o + 3] = clamp(a * 255, 0, 255);
    }
    return { data: d, width: N, height: N };
  }

  A.Tex = { featherAtlas, partsAtlas, mural, fish, noise, pattern };
})();
