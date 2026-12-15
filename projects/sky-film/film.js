/* 天空为什么是蓝的 — 杂志拼贴科普短片
 * 纯程序化 Canvas2D；每一帧是时间 t 的纯函数；12fps 定格步进 + 种子抖动。
 * 时间轴与旁白（SAPI 实测时长）对齐：
 *   s1 4.986  s2 4.530  s3 5.102  s4 5.884  s5 9.205  s6 6.066  s7 7.051  s8 4.199  s9 3.990
 */
(function () {
  'use strict';
  const W = 1920, H = 1080, PI = Math.PI, D = PI / 180;

  const CUES = { s1: 0.000, s2: 5.836, s3: 10.616, s4: 15.968, s5: 22.102, s6: 31.557, s7: 37.873, s8: 45.174, s9: 49.623 };
  const FILM_DUR = 55.0;

  const PAL = {
    cream: '#E9E0C9', cream2: '#F3ECDA', kraft: '#D9C9A8', dark: '#171310',
    red: '#C3352A', redDeep: '#96251C', orange: '#D9702B', blue: '#2F63AE',
    blueDeep: '#1D3F73', cyan: '#2F9CB0', green: '#4C8C46', yellow: '#E5B53F',
    violet: '#6B4E96', ink: '#171310', white: '#F7F2E4'
  };
  const SPECTRUM = [PAL.violet, PAL.blue, PAL.cyan, PAL.green, PAL.yellow, PAL.red];

  const cv = document.getElementById('c');
  const X = cv.getContext('2d', { alpha: false });

  // ---------------------------------------------------------------- maths
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, u) => a + (b - a) * u;
  const eOut = x => 1 - Math.pow(1 - clamp(x), 3);
  const eIn = x => Math.pow(clamp(x), 3);
  const eIO = x => (x = clamp(x), x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const eBack = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  const hash = (a, b = 0) => { let h = (a * 374761393 + b * 668265263 + 1013904223) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  const K = t => Math.floor(t * 12 + 1e-4);
  const Q = t => K(t) / 12;
  const ks = (t, t0) => K(t) - Math.round(t0 * 12);      // steps since a cue

  function jit(id, t, amp = 2, fps = 12) {
    const k = Math.floor(t * fps + 1e-4);
    return [(hash(id, k) * 2 - 1) * amp, (hash(id + 71, k) * 2 - 1) * amp, (hash(id + 913, k) * 2 - 1) * amp * 0.2 * D];
  }
  // 拍上纸面：来自镜头的物件在 t0 落地，落地帧挤压、影子收拢
  function slap(t, t0, pre = 3) {
    const k = ks(t, t0);
    if (k < -pre) return null;
    if (k < 0) { const u = -k / pre; return { s: 1 + 0.34 * u * u + 0.06 * u, lift: u, k, rise: u }; }
    if (k === 0) return { s: 0.968, lift: 0, k, sq: 1 };
    if (k === 1) return { s: 1.012, lift: 0.03, k };
    return { s: 1, lift: 0, k };
  }
  function shadow(c, lift = 0, a = 0.34) {
    c.shadowColor = `rgba(40,24,10,${a + 0.1 * Math.min(lift, 1)})`;
    c.shadowBlur = 6 + lift * 32; c.shadowOffsetX = 4 + lift * 22; c.shadowOffsetY = 6 + lift * 30;
  }
  const noShadow = c => { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; };
  const mk = (w, h) => { const n = document.createElement('canvas'); n.width = w; n.height = h; return n; };

  // ---------------------------------------------------------------- paper / ink textures
  function grainInto(c, w, h, seed, amount) {
    const img = c.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const p = (i / 4) | 0, n = (hash(seed + p, 7) - 0.5) * amount;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    c.putImageData(img, 0, 0);
  }
  function makePaper(w, h, base, seed, o = {}) {
    const n = mk(w, h), c = n.getContext('2d');
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    // 大块纸浆色差
    for (let i = 0; i < 34; i++) {
      const x = hash(seed + i, 1) * w, y = hash(seed + i, 2) * h, r = 180 + hash(seed + i, 3) * 620;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const tone = hash(seed + i, 4) > .5 ? '255,252,240' : '120,96,60';
      g.addColorStop(0, `rgba(${tone},${0.05 + hash(seed + i, 5) * 0.07})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 2 * PI); c.fill();
    }
    // 纸纤维
    c.lineCap = 'round';
    for (let i = 0; i < (o.fibers || 2400); i++) {
      const x = hash(seed + i * 3, 11) * w, y = hash(seed + i * 3, 12) * h;
      const a = hash(seed + i * 3, 13) * 2 * PI, l = 6 + hash(seed + i * 3, 14) * 46;
      c.globalAlpha = 0.05 + hash(seed + i * 3, 15) * 0.09;
      c.strokeStyle = hash(seed + i * 3, 16) > .55 ? 'rgba(255,250,235,1)' : 'rgba(96,74,44,1)';
      c.lineWidth = 0.7 + hash(seed + i * 3, 17) * 1.5;
      c.beginPath(); c.moveTo(x, y);
      c.quadraticCurveTo(x + Math.cos(a) * l * .6 + 3, y + Math.sin(a) * l * .6, x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
    }
    c.globalAlpha = 1;
    grainInto(c, w, h, seed, o.grain === undefined ? 13 : o.grain);
    return n;
  }
  function makeHalftone(col, spacing, r) {
    const s = spacing, n = mk(s, s), c = n.getContext('2d');
    c.fillStyle = col; c.beginPath(); c.arc(s / 2, s / 2, r, 0, 2 * PI); c.fill();
    return n;
  }
  // 半调网点天空：网点间距随高度变化，出现“印刷网屏”的渐变
  function makeSky(kind) {
    const w = W, h = H, n = mk(w, h), c = n.getContext('2d');
    c.fillStyle = kind === 'warm' ? '#E9D9BE' : '#E6E3D4'; c.fillRect(0, 0, w, h);
    const warm = kind === 'warm';
    for (let y = 0; y < h; y += 13) {
      const u = y / h;
      const dens = warm ? clamp((u - 0.15) / 0.8) : clamp(1 - u * 0.85);
      const rad = warm ? 1.1 + dens * 4.4 : 1.0 + dens * 3.9;
      if (rad < 0.4) continue;
      const step = warm ? 15 : 14;
      for (let x = (y % 2 ? 0 : step / 2); x < w; x += step) {
        const jx = (hash(x, y) - .5) * 1.6, jy = (hash(x + 5, y) - .5) * 1.6;
        c.globalAlpha = warm ? 0.16 + dens * 0.5 : 0.14 + dens * 0.5;
        c.fillStyle = warm ? (dens > 0.55 ? '#C0392B' : '#D9702B') : (dens > 0.5 ? '#2F63AE' : '#5E86BE');
        c.beginPath(); c.arc(x + jx, y + jy, rad, 0, 2 * PI); c.fill();
      }
    }
    c.globalAlpha = 1;
    // 天空底色薄涂
    const g = c.createLinearGradient(0, 0, 0, h);
    if (warm) { g.addColorStop(0, 'rgba(214,132,72,0.30)'); g.addColorStop(0.62, 'rgba(226,168,96,0.20)'); g.addColorStop(1, 'rgba(150,60,38,0.26)'); }
    else { g.addColorStop(0, 'rgba(64,110,178,0.34)'); g.addColorStop(0.7, 'rgba(120,164,206,0.16)'); g.addColorStop(1, 'rgba(233,224,201,0.05)'); }
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    grainInto(c, w, h, kind === 'warm' ? 91 : 37, 9);
    return n;
  }
  function makeGrainTile(seed) {
    const s = 256, n = mk(s, s), c = n.getContext('2d');
    c.clearRect(0, 0, s, s);
    for (let i = 0; i < 14000; i++) {
      const x = hash(seed + i, 1) * s, y = hash(seed + i, 2) * s;
      c.globalAlpha = 0.035 + hash(seed + i, 3) * 0.07;
      c.fillStyle = hash(seed + i, 4) > .5 ? '#fff' : '#000';
      c.fillRect(x, y, 1.6, 1.6);
    }
    return n;
  }

  const PAPER = makePaper(W, H, PAL.cream, 11, {});
  const PAPER_RED = makePaper(W, H, PAL.red, 77, { fibers: 1800 });
  const PAPER_KRAFT = makePaper(W, H, PAL.kraft, 23, { fibers: 2000 });
  const PAPER_BLACK = makePaper(W, H, '#12100D', 31, { fibers: 1500, grain: 8 });
  const GROUND = makePaper(W, 260, '#B9A583', 51, { fibers: 900 });
  const SKY = makeSky('cool'), SKYW = makeSky('warm');
  const HALF_BLUE = makeHalftone('rgba(30,64,120,0.85)', 12, 3.1);
  const HALF_RED = makeHalftone('rgba(150,37,28,0.85)', 12, 3.0);
  const GRAIN = [makeGrainTile(3), makeGrainTile(9), makeGrainTile(17)];
  const PAT_BLUE = X.createPattern(HALF_BLUE, 'repeat');
  const PAT_RED = X.createPattern(HALF_RED, 'repeat');

  // ---------------------------------------------------------------- primitives
  function tornPath(c, w, h, seed, amp = 7) {
    const steps = 22;
    c.beginPath();
    for (let i = 0; i <= steps; i++) { const x = -w / 2 + w * i / steps, y = -h / 2 + (hash(seed, i) - .5) * amp * 2; i ? c.lineTo(x, y) : c.moveTo(x, y); }
    for (let i = 1; i <= 6; i++) c.lineTo(w / 2 + (hash(seed + 1, i) - .5) * amp * 2.4, -h / 2 + h * i / 6);
    for (let i = 1; i <= steps; i++) c.lineTo(w / 2 - w * i / steps, h / 2 + (hash(seed + 2, i) - .5) * amp * 2);
    for (let i = 1; i <= 6; i++) c.lineTo(-w / 2 + (hash(seed + 3, i) - .5) * amp * 2.4, h / 2 - h * i / 6);
    c.closePath();
  }
  // 剪纸白描边：外扩的奶油白轮廓（剪刀剪出的纸边）
  function rim(c, pathFn, rimW, rimCol) {
    c.save(); noShadow(c); c.fillStyle = rimCol || PAL.white;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 2 * PI, dx = Math.cos(a) * rimW, dy = Math.sin(a) * rimW;
      c.save(); c.translate(dx, dy); pathFn(c); c.fill(); c.restore();
    }
    c.restore();
  }
  function fillPath(c, pathFn, fill) { c.save(); pathFn(c); c.fillStyle = fill; c.fill(); c.restore(); }
  function paperRect(c, x, y, w, h, o = {}) {
    const { rot = 0, seed = 1, fill = PAL.cream2, rimW = 3, tex = null, alpha = 1, shadowed = true, lift = 0, amp = 7 } = o;
    c.save(); c.translate(x, y); c.rotate(rot);
    if (shadowed) shadow(c, lift);
    rim(c, cc => { tornPath(cc, w, h, seed, amp); }, rimW, PAL.white);
    noShadow(c);
    c.save(); tornPath(c, w, h, seed, amp); c.clip();
    c.fillStyle = fill; c.fillRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8);
    if (tex) { c.globalAlpha = 0.55; c.drawImage(tex, -w / 2 - 40, -h / 2 - 40, w + 80, h + 80); c.globalAlpha = 1; }
    c.restore();
    c.restore();
  }
  function paperStrip(c, x0, y0, x1, y1, wid, o = {}) {
    const { fill = PAL.cream2, seed = 3, rimW = 3, tex = null, shadowed = true, lift = 0, taper = 0, alpha = 1, amp = 4 } = o;
    const ang = Math.atan2(y1 - y0, x1 - x0), len = Math.hypot(x1 - x0, y1 - y0);
    c.save(); c.translate((x0 + x1) / 2, (y0 + y1) / 2); c.rotate(ang);
    if (shadowed) shadow(c, lift);
    c.save();
    const off = rimW;
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * 2 * PI;
      c.save(); c.translate(Math.cos(a) * off, Math.sin(a) * off);
      tornPath(c, len, wid, seed, amp); c.fillStyle = PAL.white; c.fill(); c.restore();
    }
    c.restore();
    noShadow(c);
    c.save(); tornPath(c, len, wid, seed, amp); c.clip();
    c.fillStyle = fill; c.fillRect(-len / 2 - 4, -wid / 2 - 4, len + 8, wid + 8);
    if (taper) {
      const g = c.createLinearGradient(-len / 2, 0, len / 2, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${taper})`);
      c.fillStyle = g; c.fillRect(-len / 2 - 4, -wid / 2 - 4, len + 8, wid + 8);
    }
    if (tex) { c.globalAlpha = 0.5; c.drawImage(tex, -len / 2 - 40, -wid / 2 - 40, len + 80, wid + 80); c.globalAlpha = 1; }
    c.restore(); c.restore();
  }
  function chip(c, text, x, y, o = {}) {
    const { fs = 60, paper = PAL.cream2, ink = PAL.ink, rot = 0, seed = 5, padX = 34, padY = 20, family = 'SimHei', tex = null, shadowed = true, lift = 0, amp = 6, tracking = 0, weightBold = true, alpha = 1 } = o;
    c.save();
    c.font = `${fs}px "${family}"`;
    let tw = 0;
    if (tracking) { for (const ch of text) tw += c.measureText(ch).width + tracking; tw -= tracking; }
    else tw = c.measureText(text).width;
    const w = tw + padX * 2, h = fs * 1.16 + padY * 2;
    c.translate(x, y); c.rotate(rot);
    if (shadowed) shadow(c, lift);
    const path = cc => tornPath(cc, w, h, seed, amp);
    c.save(); for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * PI; c.save(); c.translate(Math.cos(a) * 3.5, Math.sin(a) * 3.5); path(c); c.fillStyle = PAL.white; c.fill(); c.restore(); } c.restore();
    noShadow(c);
    c.save(); path(c); c.clip();
    c.fillStyle = paper; c.fillRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8);
    if (tex) { c.globalAlpha = 0.35; c.drawImage(tex, -w / 2 - 30, -h / 2 - 30, w + 60, h + 60); c.globalAlpha = 1; }
    c.restore();
    c.fillStyle = ink; c.textBaseline = 'middle'; c.textAlign = 'left';
    c.font = `${fs}px "${family}"`;
    if (weightBold) { c.lineWidth = fs * 0.03; c.strokeStyle = ink; c.lineJoin = 'round'; }
    let cx = -w / 2 + padX;
    if (tracking) {
      for (const ch of text) { if (weightBold) c.strokeText(ch, cx, h * 0.02); c.fillText(ch, cx, h * 0.02); cx += c.measureText(ch).width + tracking; }
    } else if (weightBold) { c.strokeText(text, cx, h * 0.02); c.fillText(text, cx, h * 0.02); }
    else c.fillText(text, cx, h * 0.02);
    c.restore();
    return { w, h };
  }
  function band(c, text, x, y, o = {}) {
    const { fs = 96, rot = -0.09, seed = 8, bg = PAL.dark, fg = PAL.white, padX = 46, padY = 26, family = 'SimHei', shadowed = true, lift = 0, amp = 9, tracking = 2, tex = null, dark = 0.0 } = o;
    c.save(); c.font = `${fs}px "${family}"`;
    let tw = 0; for (const ch of text) tw += c.measureText(ch).width + tracking; tw -= tracking;
    const w = tw + padX * 2, h = fs * 1.2 + padY * 2;
    c.translate(x, y); c.rotate(rot);
    if (shadowed) shadow(c, lift);
    const path = cc => tornPath(cc, w, h, seed, amp);
    c.save(); for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * PI; c.save(); c.translate(Math.cos(a) * 4, Math.sin(a) * 4); path(c); c.fillStyle = fg; c.fill(); c.restore(); } c.restore();
    noShadow(c);
    c.save(); path(c); c.clip();
    c.fillStyle = bg; c.fillRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8);
    if (tex) { c.globalAlpha = 0.3; c.drawImage(tex, -w / 2 - 30, -h / 2 - 30, w + 60, h + 60); c.globalAlpha = 1; }
    c.restore();
    c.fillStyle = fg; c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = `${fs}px "${family}"`;
    c.lineWidth = fs * 0.028; c.strokeStyle = fg; c.lineJoin = 'round';
    let cx = -w / 2 + padX;
    for (const ch of text) { c.strokeText(ch, cx, h * 0.02); c.fillText(ch, cx, h * 0.02); cx += c.measureText(ch).width + tracking; }
    c.restore();
    return { w, h };
  }
  // 拉丁字体（Archivo Condensed Black）：只喂字母与数字，避免缺字
  function latin(c, str, x, y, o = {}) {
    const { fs = 100, fill = PAL.ink, align = 'center', base = 'middle', rot = 0, alpha = 1, track = 0, stroke = 0, strokeCol = null } = o;
    c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = alpha;
    c.font = `${fs}px "ArchivoCond"`; c.textAlign = align === 'left' ? 'left' : align === 'right' ? 'right' : 'center'; c.textBaseline = base;
    c.fillStyle = fill;
    if (stroke) { c.lineWidth = stroke; c.strokeStyle = strokeCol || fill; c.lineJoin = 'round'; c.strokeText(str, 0, 0); }
    if (track) { for (const ch of str) { /* 逐字间距 */ } }
    c.fillText(str, 0, 0);
    c.restore();
  }
  function spaced(c, str, x, y, o = {}) {
    const { fs = 26, fill = PAL.ink, track = 4, alpha = 1, family = 'Consolas', base = 'alphabetic', rot = 0 } = o;
    c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = alpha;
    c.font = `${fs}px "${family}"`; c.fillStyle = fill; c.textAlign = 'left'; c.textBaseline = base;
    let cx = 0;
    for (const ch of str) { c.fillText(ch, cx, 0); cx += c.measureText(ch).width + track; }
    c.restore();
    return cx;
  }
  function label(c, str, x, y, o = {}) {
    return spaced(c, str, x, y, Object.assign({ fs: 26, fill: 'rgba(23,19,16,0.62)', track: 5 }, o));
  }
  function flecks(c, pts, k, seed, n = 7) {
    if (k < 0 || k > 1) return;
    c.save(); noShadow(c); c.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const [px, py, dx, dy] = pts[i % pts.length];
      const a = Math.atan2(dy, dx) + (hash(seed, i) - .5) * 1.2, d = (14 + hash(seed + 1, i) * 26) * (k + 1);
      const x = px + Math.cos(a) * d, y = py + Math.sin(a) * d;
      c.globalAlpha = k ? 0.4 : 0.9;
      if (i % 3 === 2) { c.fillStyle = 'rgba(28,18,8,.8)'; c.beginPath(); c.arc(x, y, 2 + hash(seed + 2, i) * 3, 0, 2 * PI); c.fill(); }
      else {
        const L = 10 + hash(seed + 3, i) * 16, b = a + (hash(seed + 4, i) - .5) * 2.2;
        c.strokeStyle = PAL.white; c.lineWidth = 2.4;
        c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(b) * L * .6, y + Math.sin(b) * L * .6, x + Math.cos(a) * L, y + Math.sin(a) * L); c.stroke();
      }
    }
    c.restore();
  }
  function sun(c, x, y, r, o = {}) {
    const { warm = 0, rays = 10, rot = 0, alpha = 1, pulse = 0 } = o;
    c.save(); c.globalAlpha = alpha;
    // 光芒纸片
    noShadow(c);
    for (let i = 0; i < rays; i++) {
      const a = rot + i / rays * 2 * PI;
      const L = r * (1.24 + 0.62 * hash(i, 3) + pulse * 0.16), w0 = r * (0.085 + 0.075 * hash(i, 9));
      c.save(); c.translate(x, y); c.rotate(a);
      c.fillStyle = `rgba(${warm ? '215,120,60' : '232,186,90'},0.85)`;
      path2Ray(c, r * 0.95, L, w0); c.fill();
      c.restore();
    }
    // 白描边 + 纸面圆盘
    c.save(); c.translate(x, y);
    rim(c, cc => { cc.beginPath(); cc.arc(0, 0, r, 0, 2 * PI); }, 5, PAL.white);
    shadow(c, 0.15);
    c.beginPath(); c.arc(0, 0, r, 0, 2 * PI);
    const g = c.createRadialGradient(-r * .3, -r * .35, r * .1, 0, 0, r);
    if (warm) { g.addColorStop(0, '#F6C07A'); g.addColorStop(0.55, '#E08A44'); g.addColorStop(1, '#A8452A'); }
    else { g.addColorStop(0, '#FFF6D8'); g.addColorStop(0.55, '#F3CE72'); g.addColorStop(1, '#D99A34'); }
    c.fillStyle = g; c.fill();
    noShadow(c);
    c.save(); c.beginPath(); c.arc(0, 0, r, 0, 2 * PI); c.clip();
    c.globalAlpha = 0.22; c.fillStyle = warm ? PAT_RED : PAT_BLUE; c.fillRect(-r, -r, 2 * r, 2 * r); c.globalAlpha = 1;
    c.restore();
    c.restore();
    c.restore();
  }
  function path2Ray(c, r0, r1, w0) {
    c.beginPath();
    c.moveTo(r0 * 0.86, -w0); c.lineTo(r1, -w0 * 0.12); c.lineTo(r1, w0 * 0.12); c.lineTo(r0 * 0.86, w0);
    c.closePath();
  }
  function photon(c, x, y, ang, o = {}) {
    const { s = 1, alpha = 1, trail = 0 } = o;
    c.save(); c.translate(x, y); c.rotate(ang); c.globalAlpha = alpha;
    if (trail) {
      for (let i = 1; i <= 3; i++) {
        c.globalAlpha = alpha * (0.30 - i * 0.08);
        c.fillStyle = PAL.yellow;
        c.beginPath(); c.roundRect(-30 * i - 26, -9 * s, 26 * s, 18 * s, 8); c.fill();
      }
      c.globalAlpha = alpha;
    }
    c.save(); shadow(c, 0.25);
    c.fillStyle = PAL.white;
    c.beginPath(); c.roundRect(-30 * s - 3, -13 * s - 3, 66 * s, 26 * s + 6, 10 * s); c.fill();
    noShadow(c);
    c.fillStyle = PAL.yellow;
    c.beginPath(); c.roundRect(-30 * s, -13 * s, 60 * s, 26 * s, 8 * s); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.beginPath(); c.roundRect(-24 * s, -8 * s, 22 * s, 6 * s, 3 * s); c.fill();
    // 箭头
    c.fillStyle = PAL.white;
    c.beginPath(); c.moveTo(34 * s, 0); c.lineTo(20 * s, -11 * s); c.lineTo(20 * s, 11 * s); c.closePath(); c.fill();
    c.restore();
  }
  function needle(c, x0, y0, x1, y1, col, w) {
    c.save(); shadow(c, 0.2);
    c.strokeStyle = PAL.white; c.lineWidth = w + 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    noShadow(c);
    c.strokeStyle = col; c.lineWidth = w;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.restore();
  }
  function molecule(c, x, y, r, name, o = {}) {
    const { rot = 0, bob = 0, lift = 0 } = o;
    c.save(); c.translate(x, y + bob); c.rotate(rot);
    rim(c, cc => { cc.beginPath(); cc.arc(0, 0, r, 0, 2 * PI); }, 4, PAL.white);
    shadow(c, lift);
    c.beginPath(); c.arc(0, 0, r, 0, 2 * PI);
    c.fillStyle = PAL.cream2; c.fill();
    noShadow(c);
    c.strokeStyle = PAL.ink; c.lineWidth = 3.4; c.beginPath(); c.arc(0, 0, r - 2, 0, 2 * PI); c.stroke();
    c.save(); c.beginPath(); c.arc(0, 0, r - 4, 0, 2 * PI); c.clip();
    c.globalAlpha = 0.16; c.fillStyle = PAT_BLUE; c.fillRect(-r, -r, 2 * r, 2 * r); c.globalAlpha = 1; c.restore();
    c.fillStyle = PAL.ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `${Math.round(r * 0.62)}px "Microsoft YaHei"`;
    c.fillText(name, 0, r * 0.03);
    c.restore();
  }
  function eye(c, x, y, r, o = {}) {
    const { open = 1, irisCol = PAL.blue, alpha = 1, lift = 0 } = o;
    c.save(); c.translate(x, y); c.globalAlpha = alpha;
    const w = r, h = r * 0.60 * open;
    const path = cc => {
      cc.beginPath();
      cc.moveTo(-w, 0);
      cc.bezierCurveTo(-w * 0.55, -h * 1.5, w * 0.55, -h * 1.5, w, 0);
      cc.bezierCurveTo(w * 0.55, h * 1.5, -w * 0.55, h * 1.5, -w, 0);
      cc.closePath();
    };
    rim(c, path, 5, PAL.white);
    shadow(c, lift);
    c.save(); path(c); c.fillStyle = PAL.cream2; c.fill(); c.restore();
    noShadow(c);
    c.save(); path(c); c.clip();
    // 虹膜
    c.fillStyle = irisCol; c.beginPath(); c.arc(0, 0, r * 0.42, 0, 2 * PI); c.fill();
    c.globalAlpha = .3; c.fillStyle = PAT_BLUE; c.fillRect(-r, -r, 2 * r, 2 * r); c.globalAlpha = 1;
    c.fillStyle = PAL.ink; c.beginPath(); c.arc(0, 0, r * 0.19, 0, 2 * PI); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.arc(-r * 0.12, -r * 0.12, r * 0.07, 0, 2 * PI); c.fill();
    // 上眼睑阴影
    if (open < 0.98) { c.fillStyle = 'rgba(23,19,16,0.18)'; c.fillRect(-r, -r, 2 * r, r * 0.8 * (1 - open)); }
    c.restore();
    c.strokeStyle = PAL.ink; c.lineWidth = 5; path(c); c.stroke();
    c.restore();
  }
  function stamp(c, text, x, y, o = {}) {
    const { s = 1, rot = -0.16, fs = 78, col = PAL.red, k = 1, alpha = 1 } = o;
    c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
    c.globalAlpha = alpha * 0.94;
    c.strokeStyle = col; c.lineWidth = 9 * k; c.lineJoin = 'round';
    c.beginPath(); c.roundRect(-fs * 2.05, -fs * 0.86, fs * 4.1, fs * 1.72, 16); c.stroke();
    c.lineWidth = 4 * k; c.beginPath(); c.roundRect(-fs * 1.92, -fs * 0.74, fs * 3.84, fs * 1.48, 12); c.stroke();
    c.fillStyle = col; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `${fs}px "SimHei"`; c.lineWidth = 3; c.strokeStyle = col; c.lineJoin = 'round';
    c.strokeText(text, 0, fs * 0.03); c.fillText(text, 0, fs * 0.03);
    c.restore();
  }
  function noteStrip(c, text, x, y, o = {}) {
    const { fs = 30, rot = 0, family = 'Microsoft YaHei', bg = 'rgba(247,242,228,0.92)', ink = 'rgba(23,19,16,0.9)', pad = 18, seed = 21 } = o;
    c.save(); c.font = `${fs}px "${family}"`;
    const tw = c.measureText(text).width, w = tw + pad * 2, h = fs * 1.9;
    c.translate(x, y); c.rotate(rot);
    shadow(c, 0.1);
    c.save(); for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * PI; c.save(); c.translate(Math.cos(a) * 2.5, Math.sin(a) * 2.5); tornPath(c, w, h, seed, 3); c.fillStyle = PAL.white; c.fill(); c.restore(); } c.restore();
    noShadow(c);
    c.save(); tornPath(c, w, h, seed, 3); c.clip(); c.fillStyle = bg; c.fillRect(-w, -h, 2 * w, 2 * h); c.restore();
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 0, 1);
    c.restore();
    return w;
  }
  function bracket(c, x0, y0, x1, y1, o = {}) {
    const { col = 'rgba(23,19,16,0.8)', w = 3.5, tick = 14 } = o;
    c.save(); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'square';
    c.setLineDash([12, 9]);
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    c.setLineDash([]);
    c.restore();
  }
  function scribbleCircle(c, x, y, rx, ry, o = {}) {
    const { col = PAL.red, w = 7, rot = 0, seed = 31, prog = 1 } = o;
    c.save(); c.translate(x, y); c.rotate(rot);
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
    c.beginPath();
    const N = 46, span = 2 * PI * 1.06 * prog;
    for (let i = 0; i <= N; i++) {
      const a = -PI * 0.56 + span * i / N;
      const wob = 1 + (hash(seed, i) - .5) * 0.075;
      const px = Math.cos(a) * rx * wob, py = Math.sin(a) * ry * wob;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.stroke(); c.restore();
  }
  function tape(c, x, y, len, o = {}) {
    const { rot = 0, w = 44, alpha = 0.92 } = o;
    c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = alpha;
    c.fillStyle = 'rgba(238,228,200,0.86)';
    c.beginPath();
    c.moveTo(-len / 2, -w / 2);
    for (let i = 0; i <= 12; i++) c.lineTo(-len / 2 + len * i / 12, -w / 2 + (hash(4, i) - .5) * 5);
    for (let i = 0; i <= 12; i++) c.lineTo(len / 2 - len * i / 12, w / 2 + (hash(5, i) - .5) * 5);
    c.closePath(); c.fill();
    c.globalAlpha = 0.18; c.strokeStyle = '#fff'; c.lineWidth = 1;
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(-len / 2, -w / 2 + w * i / 4); c.lineTo(len / 2, -w / 2 + w * i / 4 + 2); c.stroke(); }
    c.restore();
  }
  function paperBackground(c, t) {
    c.drawImage(PAPER, 0, 0);
  }
  function vignette(c, strength = 0.35) {
    const g = c.createRadialGradient(W * 0.5, H * 0.48, H * 0.28, W * 0.5, H * 0.5, H * 0.92);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(38,24,10,${strength})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  function grain(c, t) {
    const i = Math.abs(Math.floor(t * 12)) % 3;
    c.save(); c.globalAlpha = 0.5; c.globalCompositeOperation = 'overlay';
    const ox = (hash(Math.floor(t * 12), 5) - .5) * 60, oy = (hash(Math.floor(t * 12), 6) - .5) * 60;
    for (let x = ox - 256; x < W + 256; x += 256) for (let y = oy - 256; y < H + 256; y += 256) c.drawImage(GRAIN[i], x, y);
    c.restore();
  }

  // ---------------------------------------------------------------- subtitles
  const SUBS = [
    [CUES.s1, CUES.s2, ['白天抬头，天是蓝的。', '可太阳光本身，并不是蓝的。']],
    [CUES.s2, CUES.s3, ['阳光里混着从红到紫的各种颜色。', '一块棱镜，就能把它拆开。']],
    [CUES.s3, CUES.s4, ['区别在波长。', '红光约 700 纳米，蓝光约 450 纳米。']],
    [CUES.s4, CUES.s5, ['光撞上空气里的氮、氧分子，', '向四面八方散开——这叫散射。']],
    [CUES.s5, CUES.s6, ['波长越短，散得越狠。', '瑞利散射强度约与波长的四次方成反比。']],
    [CUES.s6, CUES.s7, ['散进你眼睛的光，大部分是蓝的。']],
    [CUES.s7, CUES.s8, ['傍晚太阳斜下来，光要穿过更厚的大气。', '蓝光大半被散掉，只剩红橙光直达眼睛。']],
    [CUES.s8, CUES.s9, ['大气层之外没有分子散射，天空一片漆黑。']],
    [999, 999, []]
  ];
  function drawSubs(c, t) {
    for (const [a, b, lines] of SUBS) {
      if (t < a || t >= b || !lines.length) continue;
      const u = clamp((t - a) / 0.22) * clamp((b - t) / 0.2);
      c.save(); c.globalAlpha = clamp(u) * 0.97;
      const fs = 34, lh = 46;
      c.font = `${fs}px "Microsoft YaHei"`;
      let maxW = 0;
      for (const l of lines) maxW = Math.max(maxW, c.measureText(l).width);
      const w = maxW + 52, h = lines.length * lh + 22;
      const cx = W / 2, cy = 1006 - (lines.length - 1) * lh / 2;
      const k = slap(t, a + 0.02, 2);
      const sc = k ? k.s : 1;
      c.translate(cx, cy); c.scale(sc, sc);
      shadow(c, 0.12);
      c.save(); tornPath(c, w, h, 61, 4); c.fillStyle = 'rgba(20,16,12,0.78)'; c.fill(); c.restore();
      noShadow(c);
      c.fillStyle = PAL.white; c.textAlign = 'center'; c.textBaseline = 'middle';
      lines.forEach((l, i) => c.fillText(l, 0, -(lines.length - 1) * lh / 2 + i * lh + 1));
      c.restore();
    }
  }

  // ---------------------------------------------------------------- camera
  function withCam(c, cam, fn) {
    c.save();
    c.translate(cam.cx, cam.cy); c.rotate(cam.r || 0); c.scale(cam.z, cam.z); c.translate(-cam.cx, -cam.cy);
    c.translate(cam.x || 0, cam.y || 0);
    fn();
    c.restore();
  }

  // ================================================================ SCENE 1 · 封面
  function sc1(c, t) {
    paperBackground(c, t);
    const cam = { cx: 1060, cy: 520, z: lerp(1.0, 1.05, eIO((t - 0.8) / 4.6)), x: 0, y: 0 };
    withCam(c, cam, () => {
      // 刊头
      if (t > 0.05) {
        spaced(c, '科普小刊 · 第 07 期', 96, 96, { fs: 24, track: 4, fill: 'rgba(23,19,16,0.55)' });
        spaced(c, 'THE SCIENCE COLLAGE', 96, 132, { fs: 20, track: 6, fill: 'rgba(23,19,16,0.35)' });
      }
      // 红日纸盘
      const s0 = slap(t, 0.12, 3);
      if (s0) {
        const [, , jr] = jit(11, t, 1.6, 6);
        c.save(); c.translate(1552, 286);
        c.scale(s0.s, s0.s); c.rotate(jr);
        sun(c, 0, 0, 196, { rays: 14, rot: Q(t) * 0.10 + jr, warm: 0 });
        c.restore();
        if (s0.k === 0) flecks(c, [[1552, 286, -1, -1], [1552, 286, 1, 1], [1552, 286, 1, -1], [1552, 286, -1, 1]], 0, 71);
      }
      // 标题三片
      const chips = [
        ['天空', 300, 500, -5.5 * D, PAL.cream2, PAL.ink, 0.30, 152, 31],
        ['为什么', 742, 458, 2.4 * D, PAL.dark, PAL.cream2, 0.44, 152, 32],
        ['是蓝的？', 1360, 618, -2.2 * D, PAL.red, PAL.cream2, 0.58, 148, 33]
      ];
      for (const [txt, x, y, rot, bg, fg, t0, fs, seed] of chips) {
        const s = slap(t, t0, 3);
        if (!s) continue;
        const [jx, jy, jr] = jit(seed, t, s.lift > 0 ? 2 : 1.2, s.lift > 0 ? 12 : 6);
        c.save(); c.translate(x + jx, y + jy); c.rotate(rot + jr); c.scale(s.s, s.s);
        chip(c, txt, 0, 0, { fs, paper: bg, ink: fg, seed, rot: 0, padX: 40, padY: 26, lift: s.lift, shadowed: true, amp: 7 });
        c.restore();
        if (s.k === 0) flecks(c, [[x, y + 70, -1, 1], [x, y + 70, 1, 1], [x - 120, y + 60, -1, .6], [x + 120, y + 60, 1, .6]], 0, seed + 3);
      }
      // 红规线
      if (t > 1.12) {
        const u = eOut((t - 1.12) / 0.5);
        c.save(); c.globalAlpha = 0.9;
        paperStrip(c, 300, 700, 300 + 700 * u, 700, 12, { fill: PAL.red, seed: 41, rimW: 2, shadowed: false, amp: 2 });
        c.restore();
      }
      // 副题带
      const s1 = slap(t, 1.5, 3);
      if (s1) {
        const [, , jr] = jit(45, t, 1.1, 6);
        c.save(); c.translate(520, 800); c.rotate(-1.6 * D + jr); c.scale(s1.s, s1.s);
        chip(c, '一束白光 · 三个现象', 0, 0, { fs: 52, paper: PAL.kraft, ink: PAL.ink, seed: 46, tracking: 1, lift: s1.lift });
        c.restore();
      }
      // 阳光 ≠ 蓝光
      const s2 = slap(t, 3.42, 3);
      if (s2) {
        const [, , jr] = jit(51, t, 1.4, 12);
        c.save(); c.translate(1476, 792); c.rotate(3.0 * D + jr); c.scale(s2.s * 1.04, s2.s * 1.04);
        band(c, '太阳光 ≠ 蓝光', 0, 0, { fs: 46, rot: 0, seed: 52, bg: PAL.dark, fg: PAL.cream2, padX: 30, padY: 18, amp: 6 });
        c.restore();
        if (s2.k === 0) flecks(c, [[1476, 830, 0, 1], [1336, 820, -1, .7], [1616, 820, 1, .7]], 0, 53);
      }
      // 4.5 小字注
      if (t > 4.5) {
        const u = clamp((t - 4.5) / 0.3);
        c.save(); c.globalAlpha = u * 0.9;
        spaced(c, 'SCATTERING · RAYLEIGH', 96, 1010, { fs: 22, track: 7, fill: 'rgba(23,19,16,0.5)' });
        c.restore();
      }
    });
  }

  // ================================================================ SCENE 2 · 棱镜
  function sc2(c, t) {
    paperBackground(c, t);
    const cam = { cx: 900, cy: 520, z: lerp(1.0, 1.035, eIO((t - CUES.s2) / 4.0)) };
    withCam(c, cam, () => {
      label(c, '01 / 拆开阳光', 96, 96);
      // 入射白光
      const u = eOut((t - 6.02) / 0.5);
      if (u > 0) {
        const xs = lerp(-460, 96, u);
        paperStrip(c, xs, 470, 838, 470, 30, { fill: '#FBF6E7', seed: 61, rimW: 3, lift: 0.25 });
        c.save(); c.globalAlpha = clamp(u * 1.4);
        spaced(c, 'SUNLIGHT', xs + 170, 424, { fs: 22, track: 6, fill: 'rgba(23,19,16,0.55)' });
        c.restore();
      }
      // 棱镜
      const sp = slap(t, 6.52, 3);
      if (sp) {
        const [, , jr] = jit(63, t, sp.lift > 0 ? 2 : 1, 12);
        c.save(); c.translate(900, 512); c.rotate(jr); c.scale(sp.s, sp.s);
        const tri = cc => { cc.beginPath(); cc.moveTo(0, -150); cc.lineTo(170, 130); cc.lineTo(-170, 130); cc.closePath(); };
        rim(c, tri, 6, PAL.white);
        shadow(c, sp.lift);
        c.save(); tri(c); c.clip();
        const gg = c.createLinearGradient(0, -150, 0, 130);
        gg.addColorStop(0, '#E9DDC2'); gg.addColorStop(0.55, '#D5C3A2'); gg.addColorStop(1, '#BCAA88');
        c.fillStyle = gg; c.fillRect(-220, -220, 440, 440);
        c.globalAlpha = 0.24; c.fillStyle = PAT_BLUE; c.fillRect(-220, -220, 440, 440); c.globalAlpha = 1;
        // 棱镜内的折射（简化示意）
        c.strokeStyle = 'rgba(255,252,240,0.9)'; c.lineWidth = 15; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-66, -42); c.lineTo(112, 34); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 5;
        c.beginPath(); c.moveTo(112, 34); c.lineTo(150, 46); c.stroke();
        c.restore();
        noShadow(c);
        c.strokeStyle = 'rgba(23,19,16,0.82)'; c.lineWidth = 3.5; tri(c); c.stroke();
        c.restore();
        if (sp.k === 0) flecks(c, [[900, 640, 0, 1], [800, 630, -1, .8], [1000, 630, 1, .8]], 0, 64);
      }
      // 色散带
      const origin = [1012, 546];
      const T0 = 6.98;
      for (let i = 0; i < 6; i++) {
        const ti = T0 + i / 12;
        if (t < ti) continue;
        const u2 = eOut(clamp((t - ti) / 0.42));
        const ang = lerp(-30 * D, 31 * D, i / 5);
        const len = lerp(600, 545, i / 5) * u2;
        const w = 26;
        const ex = origin[0] + Math.cos(ang) * len, ey = origin[1] + Math.sin(ang) * len;
        c.save(); c.globalAlpha = 0.98;
        paperStrip(c, origin[0], origin[1], ex, ey, w, { fill: SPECTRUM[i], seed: 70 + i, rimW: 2.4, amp: 3, lift: 0.1 });
        c.restore();
      }
      // 色名小卡
      const names = ['紫', '蓝', '青', '绿', '黄', '红'];
      for (let i = 0; i < 6; i++) {
        const tn = 8.34 + i / 12;
        const s = slap(t, tn, 3);
        if (!s) continue;
        const ang = lerp(-30 * D, 31 * D, i / 5);
        const len = lerp(600, 545, i / 5);
        const ex = origin[0] + Math.cos(ang) * len + 44, ey = origin[1] + Math.sin(ang) * len + 2;
        const [, , jr] = jit(80 + i, t, 1, 6);
        c.save(); c.translate(ex, ey); c.rotate(ang * 0.25 + jr); c.scale(s.s, s.s);
        chip(c, names[i], 0, 0, { fs: 40, paper: PAL.cream2, ink: PAL.ink, seed: 90 + i, padX: 20, padY: 12 });
        c.restore();
      }
      // 注解
      const s3 = slap(t, 9.42, 3);
      if (s3) {
        const [, , jr] = jit(101, t, 1.2, 6);
        c.save(); c.translate(690, 846); c.rotate(-1.2 * D + jr); c.scale(s3.s, s3.s);
        chip(c, '阳光 = 各种颜色的混合', 0, 0, { fs: 54, paper: PAL.cream2, ink: PAL.ink, seed: 102, tracking: 1, lift: s3.lift });
        c.restore();
      }
      if (t > 9.9) {
        c.save(); c.globalAlpha = clamp((t - 9.9) / 0.3) * 0.85;
        spaced(c, '色散：不同波长被分开的角度不同', 96, 928, { fs: 22, track: 2, fill: 'rgba(23,19,16,0.55)' });
        c.restore();
      }
    });
  }

  // ================================================================ SCENE 3 · 波长
  function sc3(c, t) {
    paperBackground(c, t);
    const cam = { cx: 940, cy: 500, z: lerp(1.055, 1.015, eIO((t - CUES.s3) / 5.0)), x: lerp(24, -12, eIO((t - CUES.s3) / 5.2)), y: 0 };
    withCam(c, cam, () => {
      label(c, '02 / 波长不同', 96, 96);
      const s = slap(t, 10.76, 3);
      if (s) {
        const [, , jr] = jit(120, t, 1.1, 12);
        c.save(); c.translate(960, 486); c.rotate(-0.6 * D + jr); c.scale(s.s * (0.5 + 0.5 * s.s), s.s);
        // 光谱长条（六段纸片）
        const total = 1440, seg = total / 6, h = 152;
        const path = cc => tornPath(cc, total, h, 121, 6);
        c.save(); for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * PI; c.save(); c.translate(Math.cos(a) * 4, Math.sin(a) * 4); path(c); c.fillStyle = PAL.white; c.fill(); c.restore(); } c.restore();
        shadow(c, s.lift);
        c.save(); path(c); c.clip();
        for (let i = 0; i < 6; i++) { c.fillStyle = SPECTRUM[i]; c.fillRect(-total / 2 + i * seg, -h / 2, seg + 2, h); }
        c.globalAlpha = 0.16; c.fillStyle = PAT_BLUE; c.fillRect(-total / 2, -h / 2, total, h); c.globalAlpha = 1;
        c.restore();
        noShadow(c);
        c.restore();
        if (s.k === 0) flecks(c, [[200, 560, -1, 1], [1720, 560, 1, 1], [960, 640, 0, 1]], 0, 122);
      }
      // 蓝段 / 红段 标注（蓝段中心 600，红段中心 1560）
      const blueX = 600, redX = 1560;
      const sb = slap(t, 11.6, 3);
      if (sb) {
        c.save(); c.translate(blueX, 486); c.scale(sb.s, sb.s);
        c.strokeStyle = 'rgba(8,16,30,0.55)'; c.lineWidth = 8; c.lineJoin = 'round';
        c.font = '96px "ArchivoCond"'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.strokeText('450', 0, 4); c.fillStyle = PAL.white; c.fillText('450', 0, 4);
        c.restore();
        c.save(); c.globalAlpha = clamp((t - 11.6) * 3);
        c.font = '34px "Microsoft YaHei"'; c.fillStyle = 'rgba(23,19,16,0.85)'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('约 450 纳米', blueX, 690);
        c.restore();
        const sc = slap(t, 11.9, 3);
        if (sc) { c.save(); c.translate(blueX, 782); c.rotate(-2 * D); c.scale(sc.s, sc.s); chip(c, '蓝 · 短', 0, 0, { fs: 40, paper: PAL.cream2, ink: PAL.blueDeep, seed: 131, rot: 0 }); c.restore(); }
      }
      const sr = slap(t, 12.52, 3);
      if (sr) {
        c.save(); c.translate(redX, 486); c.scale(sr.s, sr.s);
        c.strokeStyle = 'rgba(30,8,6,0.55)'; c.lineWidth = 8; c.lineJoin = 'round';
        c.font = '96px "ArchivoCond"'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.strokeText('700', 0, 4); c.fillStyle = PAL.white; c.fillText('700', 0, 4);
        c.restore();
        c.save(); c.globalAlpha = clamp((t - 12.52) * 3);
        c.font = '34px "Microsoft YaHei"'; c.fillStyle = 'rgba(23,19,16,0.85)'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('约 700 纳米', redX, 690);
        c.restore();
        const sc = slap(t, 12.82, 3);
        if (sc) { c.save(); c.translate(redX, 782); c.rotate(2 * D); c.scale(sc.s, sc.s); chip(c, '红 · 长', 0, 0, { fs: 40, paper: PAL.cream2, ink: PAL.redDeep, seed: 132, rot: 0 }); c.restore(); }
      }
      // 双箭头 波长（置于光谱上方）
      if (t > 13.5) {
        const u = eOut((t - 13.5) / 0.45);
        const y = 386, xa = 240, xb = 240 + 1440 * u;
        bracket(c, xa, y, xb, y, { w: 3, col: 'rgba(23,19,16,0.62)' });
        c.save(); c.globalAlpha = clamp(u * 1.2);
        c.strokeStyle = PAL.ink; c.lineWidth = 3.4; c.fillStyle = PAL.ink;
        [[xa, -1], [xb, 1]].forEach(([x, dir]) => {
          c.beginPath(); c.moveTo(x + dir * 16, y - 11); c.lineTo(x, y); c.lineTo(x + dir * 16, y + 11); c.stroke();
        });
        c.restore();
        if (u > 0.2) {
          c.save(); c.globalAlpha = clamp((u - 0.2) * 2);
          spaced(c, '波长', 928, 358, { fs: 30, track: 8, family: 'Microsoft YaHei', fill: 'rgba(23,19,16,0.72)' });
          c.restore();
        }
      }
      // 提示带（引出下一场）
      const s4 = slap(t, 14.5, 3);
      if (s4) {
        const [, , jr] = jit(141, t, 1.1, 6);
        c.save(); c.translate(960, 892); c.rotate(0.8 * D + jr); c.scale(s4.s, s4.s);
        band(c, '波长越短 → 散射越强？', 0, 0, { fs: 48, rot: 0, seed: 142, bg: PAL.dark, fg: PAL.cream2, padX: 34, padY: 20, amp: 6 });
        c.restore();
      }
    });
  }

  // ================================================================ SCENE 4 · 散射
  function sc4(c, t) {
    paperBackground(c, t);
    // 天空纸片升起
    const rise = eOut(clamp((t - 15.98) / 0.55));
    const cam = { cx: 960, cy: 520, z: lerp(1.02, 1.0, rise), y: 0 };
    withCam(c, cam, () => {
      // 天空卡（升起的纸）
      c.save();
      c.beginPath(); c.rect(0, 0, W, H * rise); c.clip();
      c.drawImage(SKY, 0, 0);
      c.restore();
      label(c, '03 / 撞上分子', 96, 96, { fill: 'rgba(10,20,38,0.62)' });
      const mols = [
        { x: 430, y: 306, r: 62, n: 'N₂', hit: 1 },
        { x: 1186, y: 262, r: 58, n: 'O₂', hit: 0 },
        { x: 706, y: 648, r: 52, n: 'N₂', hit: 0 },
        { x: 1428, y: 700, r: 64, n: 'O₂', hit: 0 }
      ];
      // 分子入场
      mols.forEach((m, i) => {
        const s = slap(t, 16.16 + i * 0.14, 3);
        if (!s) return;
        const [jx, jy, jr] = jit(150 + i, t, 1, 6);
        const bob = Math.sin(Q(t) * 1.6 + i) * 5;
        c.save();
        c.translate(jx, jy);
        molecule(c, m.x, m.y + bob * (s.lift > 0 ? 0 : 1), m.r * s.s, m.n, { rot: jr + i * 0.2, lift: s.lift });
        c.restore();
      });
      // 光子飞行 + 撞击
      const shots = [
        { from: [80, 512], to: [706, 648], t0: 17.42, dur: 0.62, seed: 160 },
        { from: [80, 236], to: [1428, 700], t0: 19.28, dur: 0.66, seed: 170 }
      ];
      shots.forEach((sh, i) => {
        const u = (t - sh.t0) / sh.dur;
        if (u < 0 || u > 9) return;
        const uu = clamp(u);
        const px = lerp(sh.from[0], sh.to[0], uu), py = lerp(sh.from[1], sh.to[1], uu) - Math.sin(uu * PI) * 30 * (1 - uu);
        const ang = Math.atan2(sh.to[1] - sh.from[1], sh.to[0] - sh.from[0]);
        const sc = u > 1 ? clamp(1 - (u - 1) * 5) : 1;
        if (sc > 0) photon(c, px, py, ang, { s: 1, alpha: sc, trail: 1 });
        // 命中爆发
        const kh = ks(t, sh.t0 + sh.dur);
        if (kh >= 0 && kh <= 5) {
          const m = mols[i === 0 ? 2 : 3];
          for (let j = 0; j < 9; j++) {
            const a = (hash(sh.seed, j) * 2 - 1) * 2.5 + (j - 4) * 0.30;
            const L = (90 + hash(sh.seed + 1, j) * 170) * eOut((kh + 1) / 6);
            needle(c, m.x, m.y, m.x + Math.cos(a) * L, m.y + Math.sin(a) * L, j % 3 === 0 ? PAL.blue : PAL.cyan, 7);
          }
          flecks(c, [[m.x, m.y, 1, 0], [m.x, m.y, -1, 0], [m.x, m.y, 0, 1], [m.x, m.y, 0, -1]], kh === 0 ? 0 : 1, sh.seed + 5, 8);
        }
      });
      // 散射印章
      const st = slap(t, 20.58, 3);
      if (st) {
        const [, , jr] = jit(180, t, 0.8, 6);
        c.save(); c.translate(1498, 318); c.rotate(-13 * D + jr); c.scale(st.s * 1.18, st.s * 1.18);
        stamp(c, '散 射', 0, 0, { fs: 74, rot: 0 });
        c.restore();
        if (st.k === 0) flecks(c, [[1498, 318, 1, 1], [1420, 300, -1, 0], [1580, 350, 1, 0]], 0, 181);
      }
      // 说明
      const s5 = slap(t, 21.16, 3);
      if (s5) {
        c.save(); c.translate(300, 834); c.rotate(-0.8 * D); c.scale(s5.s, s5.s);
        noteStrip(c, '改变方向 ≠ 被吸收', 0, 0, { fs: 30 });
        c.restore();
      }
      if (t > 21.5) {
        c.save(); c.globalAlpha = clamp((t - 21.5) / 0.3) * 0.85;
        spaced(c, '氮/氧分子 ≈ 0.3 nm ≪ 可见光波长 400–700 nm', 96, 908, { fs: 24, track: 1, fill: 'rgba(12,26,48,0.72)' });
        c.restore();
      }
    });
  }

  // ================================================================ SCENE 5 · 1/λ⁴
  function sc5(c, t) {
    paperBackground(c, t);
    const cam = { cx: 900, cy: 520, z: lerp(1.0, 1.05, eIO((t - 29.2) / 2.2)) };
    withCam(c, cam, () => {
      label(c, '04 / 散得多狠', 96, 96);
      // 背景大字 1/λ⁴
      c.save(); c.translate(960, 560); c.rotate(lerp(-6, -3.4, (t - CUES.s5) / 9) * D);
      c.globalAlpha = 0.075; c.fillStyle = PAL.ink; c.font = '520px "ArchivoCond"'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('1/', -280, 0);
      c.strokeStyle = PAL.ink; c.lineWidth = 34; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-74, -188); c.lineTo(26, 188); c.stroke();
      c.beginPath(); c.moveTo(-10, 34); c.lineTo(112, 188); c.stroke();
      c.restore();
      c.save(); c.translate(960, 560); c.rotate(lerp(-6, -3.4, (t - CUES.s5) / 9) * D);
      latin(c, '4', 186, -186, { fs: 196, fill: PAL.ink, alpha: 0.075 });
      c.restore();
      // 坐标轴
      const ax0 = 244, ay0 = 806, ax1 = 1690, ay1 = 330;
      const sAx = slap(t, 22.5, 3);
      if (sAx) {
        c.save(); c.globalAlpha = clamp((t - 22.5) * 3);
        paperStrip(c, ax0, ay0, ax1, ay0, 10, { fill: PAL.ink, seed: 201, rimW: 2, amp: 1.5, shadowed: false });
        paperStrip(c, ax0, ay0, ax0, ay1, 10, { fill: PAL.ink, seed: 202, rimW: 2, amp: 1.5, shadowed: false });
        spaced(c, '散射强度', ax0 - 4, ay1 - 26, { fs: 22, track: 3, fill: 'rgba(23,19,16,0.6)' });
        c.restore();
      }
      const unit = 78, base = ay0;
      // 红柱
      const gR = eBack(clamp((t - 23.14) / 0.46));
      if (t > 23.1) {
        const h = unit * gR, w = 152;
        c.save(); c.translate(556, base);
        shadow(c, 0.2);
        c.fillStyle = PAL.red; c.fillRect(-w / 2, -h, w, h);
        noShadow(c);
        c.save(); c.beginPath(); c.rect(-w / 2, -h, w, h); c.clip();
        c.globalAlpha = 0.22; c.fillStyle = PAT_BLUE; c.fillRect(-w / 2, -h, w, h); c.globalAlpha = 1; c.restore();
        c.strokeStyle = PAL.white; c.lineWidth = 4; c.strokeRect(-w / 2, -h, w, h);
        c.restore();
        if (t > 23.6) {
          latin(c, '1.0', 556, base - unit - 46, { fs: 78, fill: PAL.redDeep });
          c.save(); c.globalAlpha = clamp((t - 23.6) * 3);
          c.font = '30px "Microsoft YaHei"'; c.fillStyle = 'rgba(23,19,16,0.75)'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText('红光 约 700nm', 556, base + 44);
          c.restore();
        }
      }
      // 蓝柱
      if (t > 24.24) {
        const u = clamp((t - 24.28) / 2.1);
        const grow = eBack(clamp(u));
        const h = unit * 5.86 * clamp(grow, 0, 1.06), w = 152;
        c.save(); c.translate(884, base);
        shadow(c, 0.25);
        c.fillStyle = PAL.blue; c.fillRect(-w / 2, -h, w, h);
        noShadow(c);
        c.save(); c.beginPath(); c.rect(-w / 2, -h, w, h); c.clip();
        c.globalAlpha = 0.2; c.fillStyle = PAT_RED; c.fillRect(-w / 2, -h, w, h); c.globalAlpha = 1; c.restore();
        c.strokeStyle = PAL.white; c.lineWidth = 4; c.strokeRect(-w / 2, -h, w, h);
        c.restore();
        const val = 5.86 * clamp(grow, 0, 1);
        latin(c, val.toFixed(2), 884, base - h - 48, { fs: 78, fill: PAL.blueDeep });
        c.save(); c.globalAlpha = clamp((t - 24.5) * 3);
        c.font = '30px "Microsoft YaHei"'; c.fillStyle = 'rgba(23,19,16,0.75)'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('蓝光 约 450nm', 884, base + 44);
        c.restore();
        if (u > 0 && t < 26.5) {
          const kk = ks(t, 24.28 + (2.1 * Math.ceil((t - 24.28) / (2.1 / 8))));
          flecks(c, [[884, base - h, 0, -1], [800, base - h, -0.7, -1], [968, base - h, 0.7, -1]], Math.max(0, Math.min(1, kk)), 210, 5);
        }
      }
      // 圈注 5.86
      if (t > 27.42) {
        const u = eOut(clamp((t - 27.42) / 0.5));
        scribbleCircle(c, 884, base - unit * 5.86 - 48, 128 * u + 20, 62, { prog: u, rot: -0.06, seed: 220 });
        if (t > 27.9) {
          const s = slap(t, 27.9, 2);
          c.save(); c.translate(1300, 232); c.scale(s ? s.s : 1, s ? s.s : 1);
          chip(c, '≈ 5.86 倍（相对红光）', 0, 0, { fs: 46, paper: PAL.cream2, ink: PAL.redDeep, seed: 221, rot: 3.2 * D });
          c.restore();
        }
      }
      // 公式条
      if (t > 28.86) {
        const s = slap(t, 28.86, 3);
        c.save(); c.translate(1290, 596); c.rotate(1.4 * D); c.scale(s ? s.s : 1, s ? s.s : 1);
        const w = 460, h = 190;
        paperRect(c, 0, 0, w, h, { fill: PAL.cream2, seed: 231, lift: s ? s.lift : 0 });
        c.save(); c.translate(-w / 2 + 28, -h / 2 + 30); c.textAlign = 'left'; c.textBaseline = 'top';
        spaced(c, '强度比 = (700 ÷ 450)', 0, 0, { fs: 30, track: 0, family: 'Microsoft YaHei', fill: 'rgba(23,19,16,0.85)' });
        latin(c, '4', 356, -6, { fs: 34, fill: PAL.ink, align: 'left', base: 'top' });
        spaced(c, '≈ 5.86（四次方：波长一短，散射暴涨）', 0, 58, { fs: 26, track: 0, family: 'Microsoft YaHei', fill: 'rgba(23,19,16,0.62)' });
        c.restore();
        c.restore();
      }
      // 印章 1/λ⁴
      if (t > 30.2) {
        const s = slap(t, 30.2, 2);
        c.save(); c.translate(1576, 706); c.rotate(-9 * D); c.scale(s ? s.s * 1.1 : 1.1, s ? s.s * 1.1 : 1.1);
        c.save(); c.globalAlpha = 0.9; c.strokeStyle = PAL.red; c.lineWidth = 8;
        c.beginPath(); c.roundRect(-190, -78, 380, 156, 14); c.stroke();
        c.restore();
        latin(c, '1/', -150, 4, { fs: 96, fill: PAL.redDeep, align: 'left', base: 'middle' });
        c.strokeStyle = PAL.redDeep; c.lineWidth = 9; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-56, -50); c.lineTo(16, 50); c.stroke();
        c.beginPath(); c.moveTo(-2, 2); c.lineTo(58, 50); c.stroke();
        latin(c, '4', 74, -46, { fs: 52, fill: PAL.redDeep, align: 'left', base: 'middle' });
        c.restore();
      }
    });
  }

  // ================================================================ SCENE 6 · 天空蓝
  function sc6(c, t) {
    paperBackground(c, t);
    const tilt = lerp(96, 0, eIO((t - 31.6) / 1.5));
    const cam = { cx: 960, cy: 620, z: lerp(1.0, 1.03, (t - CUES.s6) / 6), y: tilt };
    withCam(c, cam, () => {
      // 天空卡
      const rise = eOut(clamp((t - 31.62) / 0.5));
      c.save(); c.beginPath(); c.rect(0, 0, W, 900 * rise); c.clip();
      c.drawImage(SKY, 0, 0);
      c.restore();
      // 天空逐格加深：网屏叠加在天空之上、人物与分子之下
      const bk = clamp((t - 33.9) / 1.9);
      if (bk > 0) {
        const step = Math.floor(bk * 10) / 10;
        c.save(); c.beginPath(); c.rect(0, 0, W, 900); c.clip();
        const g = c.createLinearGradient(0, 0, 0, 900);
        g.addColorStop(0, `rgba(36,84,156,${0.46 * step})`);
        g.addColorStop(0.55, `rgba(74,126,186,${0.30 * step})`);
        g.addColorStop(1, `rgba(126,168,208,${0.16 * step})`);
        c.fillStyle = g; c.fillRect(0, 0, W, 900);
        c.globalAlpha = 0.28 * step; c.fillStyle = PAT_BLUE; c.fillRect(0, 0, W, 900);
        c.restore();
      }
      // 地面
      if (rise > 0.5) {
        c.save(); c.beginPath(); c.rect(0, 900, W, 240); c.clip();
        c.drawImage(GROUND, 0, 900, W, 260);
        c.restore();
        c.strokeStyle = 'rgba(60,44,24,0.5)'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(0, 902);
        for (let x = 0; x <= W; x += 64) c.lineTo(x, 902 + (hash(9, x) - .5) * 12);
        c.stroke();
      }
      label(c, '05 / 为什么是蓝的', 96, 96, { fill: 'rgba(10,20,38,0.72)' });
      // 太阳
      const ss = slap(t, 32.62, 3);
      if (ss) {
        c.save(); c.translate(960, 210); c.scale(ss.s, ss.s);
        sun(c, 0, 0, 92, { rays: 12, rot: Q(t) * 0.16, warm: 0 });
        c.restore();
      }
      // 分子与散射光
      const mols = [[300, 470, 38, 'N₂'], [1620, 400, 42, 'O₂'], [430, 690, 34, 'O₂'], [1480, 690, 36, 'N₂'], [1150, 470, 40, 'O₂']];
      mols.forEach(([x, y, r, n], i) => {
        const bob = Math.sin(Q(t) * 1.5 + i * 1.7) * 6;
        molecule(c, x, y + bob, r, n, { rot: i * 0.4 + Q(t) * 0.2 });
      });
      // 散射蓝针 → 眼睛
      const eyeAt = [960, 624];
      for (let i = 0; i < 5; i++) {
        const ti = 33.42 + i / 12;
        const u = clamp((t - ti) / 0.36);
        if (u <= 0) continue;
        const [mx, my] = mols[i];
        const ex = lerp(mx + (eyeAt[0] - mx) * 0.06, eyeAt[0] + (mx - eyeAt[0]) * 0.22, eOut(u * 0.8));
        const ey = lerp(my + (eyeAt[1] - my) * 0.06, eyeAt[1] + (my - eyeAt[1]) * 0.22, eOut(u * 0.8));
        needle(c, mx + (ex - mx) * 0.1, my + (ey - my) * 0.1, ex, ey, i % 2 ? PAL.blue : '#5C86C0', 6);
      }
      // 眼睛
      const se = slap(t, 32.94, 3);
      if (se) {
        c.save(); c.translate(eyeAt[0], eyeAt[1]); c.scale(se.s, se.s);
        const blinkPhase = (t - 35.5);
        const open = (blinkPhase > 0 && blinkPhase < 0.22) ? Math.abs(Math.cos(blinkPhase / 0.22 * PI)) * 0.9 + 0.1 : 1;
        eye(c, 0, 0, 196, { open, irisCol: PAL.blueDeep, lift: se.lift });
        c.restore();
        if (se.k === 0) flecks(c, [[eyeAt[0] - 180, eyeAt[1] + 40, -1, 0], [eyeAt[0] + 180, eyeAt[1] + 40, 1, 0]], 0, 240);
      }
      // 结论带
      const s6 = slap(t, 35.98, 3);
      if (s6) {
        const [, , jr] = jit(250, t, 1.1, 6);
        c.save(); c.translate(960, 800); c.rotate(-0.7 * D + jr); c.scale(s6.s, s6.s);
        band(c, '你看到的蓝 = 被散开的蓝光', 0, 0, { fs: 50, rot: 0, seed: 251, bg: PAL.dark, fg: PAL.cream2, padX: 36, padY: 20, amp: 6 });
        c.restore();
      }
      if (t > 36.9) {
        c.save(); c.globalAlpha = clamp((t - 36.9) / 0.35) * 0.92;
        noteStrip(c, '注：紫光散射更强，但日光中紫光较少，且人眼对紫光不敏感', 760, 892, { fs: 24, rot: 0.4 * D, seed: 255 });
        c.restore();
      }
    });
  }

  // ================================================================ SCENE 7 · 日落（英雄时刻）
  function sc7(c, t) {
    paperBackground(c, t);
    const cam = { cx: 1300, cy: 520, z: lerp(1.0, 1.06, eIO((t - CUES.s7) / 6.4)) };
    withCam(c, cam, () => {
      // 天空（蓝 + 暖）
      c.save(); c.beginPath(); c.rect(0, 0, W, 900); c.clip();
      c.drawImage(SKY, 0, 0);
      const warm = clamp((t - 41.9) / 1.5);
      if (warm > 0) { c.globalAlpha = Math.floor(warm * 8) / 8; c.drawImage(SKYW, 0, 0); c.globalAlpha = 1; }
      c.restore();
      // 地面
      c.save(); c.beginPath(); c.rect(0, 900, W, 240); c.clip(); c.drawImage(GROUND, 0, 900, W, 260); c.restore();
      c.strokeStyle = 'rgba(60,44,24,0.55)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, 902); for (let x = 0; x <= W; x += 64) c.lineTo(x, 902 + (hash(11, x) - .5) * 12); c.stroke();
      label(c, '06 / 日落为什么这么红', 96, 78, { fill: 'rgba(10,20,38,0.7)' });
      // 大气层：一条浅拱形纸带（示意“光在其中走很长一段”）
      if (t > 38.05) {
        const u = eOut(clamp((t - 38.05) / 0.6));
        const top = 664, bot = 810;
        const bandPath = cc => {
          cc.beginPath();
          cc.moveTo(-20, top + 46);
          cc.quadraticCurveTo(960, top - 34, W + 20, top + 46);
          cc.lineTo(W + 20, bot + 40);
          cc.quadraticCurveTo(960, bot - 36, -20, bot + 40);
          cc.closePath();
        };
        c.save(); c.globalAlpha = u;
        c.save(); shadow(c, 0.1); bandPath(c); c.fillStyle = 'rgba(247,242,228,0.34)'; c.fill(); noShadow(c); c.restore();
        c.save(); bandPath(c); c.clip();
        c.globalAlpha = u * 0.15; c.fillStyle = PAT_BLUE; c.fillRect(0, top - 60, W, bot - top + 120);
        c.restore();
        c.save(); c.strokeStyle = 'rgba(250,246,235,0.95)'; c.lineWidth = 4; bandPath(c); c.stroke(); c.restore();
        c.restore();
        c.save(); c.globalAlpha = u * 0.85;
        spaced(c, '大气层', 268, 742, { fs: 30, track: 10, family: 'Microsoft YaHei', fill: 'rgba(18,24,40,0.8)' });
        c.restore();
      }
      // 太阳沿弧下落
      const ud = clamp((t - 38.3) / 2.2);
      const sq = slap(t, 42.9, 2);
      const sunX = lerp(1532, 1498, eIO(ud)) + Math.sin(ud * PI) * 34;
      const sunY = lerp(292, 838, eIO(ud));
      const sSun = slack => slack;
      c.save();
      if (sq) { c.globalAlpha = 1; }
      sun(c, sunX, sunY, 84, { rays: 12, rot: Q(t) * 0.12, warm: clamp((t - 41.6) / 1.8) });
      c.restore();
      if (sq) {
        // 落山时压扁：补偿太阳圆盘
        c.save(); c.globalAlpha = 0.9;
        paperStrip(c, sunX - 150, 884, sunX + 150, 884, 30, { fill: 'rgba(214,120,50,0.55)', seed: 300, rimW: 0, shadowed: false, amp: 4 });
        c.restore();
      }
      // 光束（长光路）
      if (t > 38.5) {
        const u = clamp((t - 38.5) / 0.7);
        const ex = 250, ey = 902;
        const dx = ex - sunX, dy = ey - sunY;
        const L = Math.hypot(dx, dy) * eOut(u);
        const bx = sunX + dx / Math.hypot(dx, dy) * L, by = sunY + dy / Math.hypot(dx, dy) * L;
        // 光路白束
        c.save(); c.globalAlpha = 0.9;
        paperStrip(c, sunX, sunY, bx, by, 46, { fill: 'rgba(252,246,228,0.8)', seed: 310, rimW: 0, shadowed: false, amp: 3, taper: 0.35 });
        c.restore();
        // 谱线：蓝线在 41.2 后被“吃掉”
        const ang = Math.atan2(by - sunY, bx - sunX);
        const colors = [PAL.violet, PAL.blue, PAL.cyan, PAL.green, PAL.yellow, PAL.orange, PAL.red];
        colors.forEach((col, i) => {
          const off = (i - 3) * 6.5;
          const px0 = sunX + Math.cos(ang + PI / 2) * off, py0 = sunY + Math.sin(ang + PI / 2) * off;
          const kill = i < 3 ? clamp((t - (41.15 + i * 0.28)) / 0.3) : 0;
          if (kill >= 1) return;
          c.save(); c.globalAlpha = (1 - kill) * 0.95;
          c.strokeStyle = col; c.lineWidth = 6; c.lineCap = 'round';
          c.beginPath(); c.moveTo(px0, py0); c.lineTo(bx + Math.cos(ang + PI / 2) * off, by + Math.sin(ang + PI / 2) * off); c.stroke();
          c.restore();
        });
        // 蓝光被剥落的小纸片
        for (let i = 0; i < 4; i++) {
          const tk = ks(t, 41.15 + i * 0.3);
          if (tk < 0 || tk > 7) continue;
          const ux = 0.22 + i * 0.19;
          const px = lerp(sunX, bx, ux), py = lerp(sunY, by, ux);
          const fly = eOut(tk / 6);
          const fx = px + fly * (120 + i * 40), fy = py - fly * (150 + i * 30);
          c.save(); c.globalAlpha = clamp(1 - tk / 7);
          c.translate(fx, fy); c.rotate(fly * 1.8 + i);
          paperStrip(c, -26, 0, 26, 0, 14, { fill: i % 2 ? PAL.blue : '#5C86C0', seed: 320 + i, rimW: 2, shadowed: false, amp: 3 });
          c.restore();
        }
        if (t > 40.7) {
          const su = clamp((t - 40.7) / 0.4);
          c.save(); c.globalAlpha = su * 0.95;
          noteStrip(c, '光路更长：穿过的大气更厚', 700, 520, { fs: 30, rot: -1.5 * D, seed: 330 });
          c.restore();
        }
      }
      // 英雄时刻：整页撕纸翻色
      const hero = clamp((t - 42.62) / 0.42);
      if (hero > 0) {
        const edge = lerp(W + 300, -300, eIO(hero));
        c.save(); c.beginPath();
        c.moveTo(edge, 0);
        for (let y = 0; y <= H; y += 90) c.lineTo(edge + (hash(7, y) - .5) * 90, y);
        c.lineTo(W + 400, H + 400); c.lineTo(W + 400, -400); c.closePath();
        c.clip();
        c.save(); c.beginPath(); c.rect(0, 0, W, 900); c.clip(); c.drawImage(SKYW, 0, 0); c.restore();
        c.restore();
        // 撕边白线
        c.save(); c.strokeStyle = 'rgba(247,242,228,0.95)'; c.lineWidth = 7;
        c.beginPath(); c.moveTo(edge, 0);
        for (let y = 0; y <= H; y += 90) c.lineTo(edge + (hash(7, y) - .5) * 90, y);
        c.stroke(); c.restore();
      }
      // 落日的太阳压在暖色天空之上（撕纸之后重新落上去）
      if (t > 42.46) {
        const sqz = clamp((t - 42.46) / 0.5);
        c.save(); c.translate(sunX, sunY);
        c.scale(1 + 0.2 * sqz, 1 - 0.46 * sqz);
        sun(c, 0, 0, 84, { rays: 10, rot: Q(t) * 0.12, warm: 1 });
        c.restore();
        c.save(); c.globalAlpha = 0.55 * sqz;
        const hg = c.createLinearGradient(0, 826, 0, 902);
        hg.addColorStop(0, 'rgba(255,186,110,0)'); hg.addColorStop(1, 'rgba(255,186,110,0.9)');
        c.fillStyle = hg; c.fillRect(sunX - 460, 826, 920, 76);
        c.restore();
      }
      // 结论：日落
      const s7 = slap(t, 43.02, 3);
      if (s7) {
        const [, , jr] = jit(340, t, 1.4, 12);
        c.save(); c.translate(470, 372); c.rotate(-4.2 * D + jr); c.scale(s7.s, s7.s);
        chip(c, '日落', 0, 0, { fs: 168, paper: PAL.red, ink: PAL.cream2, seed: 341, padX: 46, padY: 26 });
        c.restore();
        if (s7.k === 0) flecks(c, [[470, 450, -1, 1], [470, 450, 1, 1], [300, 430, -1, .5], [640, 430, 1, .5]], 0, 342);
      }
      const s8 = slap(t, 43.42, 3);
      if (s8) {
        const [, , jr] = jit(350, t, 1.2, 6);
        c.save(); c.translate(520, 578); c.rotate(1.8 * D + jr); c.scale(s8.s, s8.s);
        band(c, '红橙光直达眼睛', 0, 0, { fs: 54, rot: 0, seed: 351, bg: PAL.dark, fg: PAL.cream2, padX: 32, padY: 18, amp: 6 });
        c.restore();
      }
      if (t > 43.9) {
        c.save(); c.globalAlpha = clamp((t - 43.9) / 0.35) * 0.9;
        spaced(c, '蓝光在长光路里被散掉大半 → 天空与太阳只剩红橙', 96, 912, { fs: 24, track: 1, fill: 'rgba(30,14,10,0.78)' });
        c.restore();
      }
    });
  }

  // ================================================================ SCENE 8 · 大气层外
  function sc8(c, t) {
    paperBackground(c, t);
    // 黑纸拍上
    const sBlack = slap(t, 45.2, 3);
    if (sBlack) {
      c.save(); c.translate(W / 2, H / 2); c.scale(sBlack.s, sBlack.s);
      shadow(c, sBlack.lift);
      c.drawImage(PAPER_BLACK, -W / 2, -H / 2);
      noShadow(c);
      // 纸边白线
      c.strokeStyle = 'rgba(247,242,228,0.5)'; c.lineWidth = 4;
      c.strokeRect(-W / 2 + 8, -H / 2 + 8, W - 16, H - 16);
      c.restore();
    }
    if (!sBlack) return;
    const cam = { cx: 960, cy: 540, z: lerp(1.05, 1.0, eIO((t - CUES.s8) / 4.2)) };
    withCam(c, cam, () => {
      // 星点
      for (let i = 0; i < 46; i++) {
        const t0 = 45.5 + hash(400 + i, 1) * 0.9;
        const s = slap(t, t0, 2);
        if (!s) continue;
        const x = 60 + hash(400 + i, 2) * (W - 120), y = 40 + hash(400 + i, 3) * 860;
        const r = 2.4 + hash(400 + i, 4) * 5.2;
        c.save(); c.globalAlpha = s.s > 0.99 ? 1 : 0.8;
        c.fillStyle = hash(400 + i, 5) > .7 ? PAL.yellow : PAL.cream2;
        c.beginPath(); c.arc(x, y, r, 0, 2 * PI); c.fill();
        if (r > 5.6) { c.globalAlpha = 0.35; c.beginPath(); c.arc(x, y, r * 2.6, 0, 2 * PI); c.fill(); }
        c.restore();
      }
      // 地球
      const sE = slap(t, 45.86, 3);
      if (sE) {
        const [jx, jy] = jit(420, t, 1, 6);
        c.save(); c.translate(360 + jx, 1046 + jy); c.scale(sE.s, sE.s);
        rim(c, cc => { cc.beginPath(); cc.arc(0, 0, 392, 0, 2 * PI); }, 7, PAL.white);
        shadow(c, 0.3);
        c.beginPath(); c.arc(0, 0, 392, 0, 2 * PI);
        const g = c.createRadialGradient(-140, -220, 60, 0, 0, 400);
        g.addColorStop(0, '#4C7FBE'); g.addColorStop(0.6, '#2F63AE'); g.addColorStop(1, '#16365F');
        c.fillStyle = g; c.fill();
        noShadow(c);
        c.save(); c.beginPath(); c.arc(0, 0, 392, 0, 2 * PI); c.clip();
        c.globalAlpha = 0.18; c.fillStyle = PAT_RED; c.fillRect(-400, -400, 800, 800); c.globalAlpha = 1;
        // 云带
        for (let i = 0; i < 5; i++) {
          c.globalAlpha = 0.22 + i * 0.02; c.fillStyle = PAL.cream2;
          c.beginPath(); c.ellipse(-160 + i * 90, -260 + i * 96, 190 + i * 20, 26 + i * 6, -0.22 + i * 0.06, 0, 2 * PI); c.fill();
        }
        c.globalAlpha = 1;
        c.restore();
        c.strokeStyle = 'rgba(247,242,228,0.85)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 392, 0, 2 * PI); c.stroke();
        c.restore();
      }
      label(c, '07 / 大气层之外', 96, 88, { fill: 'rgba(247,242,228,0.6)' });
      // 太阳
      const sSun = slap(t, 46.0, 2);
      if (sSun) {
        c.save(); c.translate(1648, 196); c.scale(sSun.s, sSun.s);
        sun(c, 0, 0, 62, { rays: 10, rot: Q(t) * 0.1 });
        c.restore();
      }
      // 直线光束（无散射）
      if (t > 46.4) {
        const u = eOut(clamp((t - 46.4) / 0.6));
        const ex = 470, ey = 940;
        const L = 1;
        c.save(); c.globalAlpha = 0.9;
        paperStrip(c, 1648, 196, lerp(1648, ex, u), lerp(196, ey, u), 20, { fill: 'rgba(250,240,210,0.8)', seed: 430, rimW: 0, shadowed: false, amp: 2, taper: 0.25 });
        c.restore();
      }
      // 说明
      const sN = slap(t, 47.18, 3);
      if (sN) {
        c.save(); c.translate(1080, 742); c.rotate(-1.2 * D); c.scale(sN.s, sN.s);
        noteStrip(c, '没有分子 · 没有散射', 0, 0, { fs: 32, bg: 'rgba(247,242,228,0.9)' });
        c.restore();
      }
      const sB = slap(t, 48.02, 3);
      if (sB) {
        const [, , jr] = jit(440, t, 1.2, 12);
        c.save(); c.translate(960, 470); c.rotate(-0.8 * D + jr); c.scale(sB.s, sB.s);
        band(c, '天空是黑的', 0, 0, { fs: 132, rot: 0, seed: 441, bg: PAL.cream2, fg: PAL.dark, padX: 52, padY: 26, amp: 8 });
        c.restore();
        if (sB.k === 0) flecks(c, [[960, 540, 0, 1], [700, 530, -1, .6], [1220, 530, 1, .6]], 0, 442);
      }
      if (t > 48.78) {
        c.save(); c.globalAlpha = clamp((t - 48.78) / 0.3) * 0.85;
        spaced(c, '地球大气层外看不到散射光，所以抬头是黑的', 96, 912, { fs: 24, track: 1, fill: 'rgba(247,242,228,0.68)' });
        c.restore();
      }
    });
  }

  // ================================================================ SCENE 9 · 尾卡
  function sc9(c, t) {
    paperBackground(c, t);
    const sRed = slap(t, 49.64, 3);
    if (sRed) {
      c.save(); c.translate(W / 2, H / 2); c.scale(sRed.s, sRed.s);
      shadow(c, sRed.lift * 0.6);
      c.drawImage(PAPER_RED, -W / 2, -H / 2);
      noShadow(c);
      c.restore();
    }
    if (!sRed) return;
    const cam = { cx: 960, cy: 540, z: lerp(1.0, 1.015, eIO((t - 50) / 5)) };
    withCam(c, cam, () => {
      // 刊头
      spaced(c, '科普小刊 · 第 07 期', 120, 108, { fs: 24, track: 4, fill: 'rgba(247,242,228,0.72)' });
      spaced(c, 'SKY · WHY BLUE', 120, 144, { fs: 20, track: 6, fill: 'rgba(247,242,228,0.45)' });
      // 标题（红版套印错位）
      const sT = slap(t, 49.9, 3);
      if (sT) {
        c.save(); c.translate(150, 300); c.scale(sT.s, sT.s);
        const draw = (dx, dy, col, alpha) => {
          c.save(); c.globalAlpha = alpha; c.fillStyle = col;
          c.font = '146px "SimHei"'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
          c.fillText('同一条阳光', dx, dy);
          c.restore();
        };
        draw(-6, 4, '#241010', 0.5);
        draw(5, -4, '#F0C24A', 0.28);
        c.fillStyle = PAL.cream2; c.font = '146px "SimHei"'; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        c.lineWidth = 4; c.strokeStyle = PAL.cream2; c.lineJoin = 'round';
        c.strokeText('同一条阳光', 0, 0); c.fillText('同一条阳光', 0, 0);
        c.restore();
      }
      const sT2 = slap(t, 50.16, 3);
      if (sT2) {
        c.save(); c.translate(150, 462); c.scale(sT2.s, sT2.s);
        c.save(); c.globalAlpha = 0.5; c.fillStyle = '#241010'; c.font = '146px "SimHei"'; c.textAlign = 'left';
        c.fillText('不同的天空', -6, 4); c.restore();
        c.fillStyle = PAL.cream2; c.font = '146px "SimHei"'; c.textAlign = 'left';
        c.lineWidth = 4; c.strokeStyle = PAL.cream2; c.lineJoin = 'round';
        c.strokeText('不同的天空', 0, 0); c.fillText('不同的天空', 0, 0);
        c.restore();
      }
      // 三条要点
      const rows = [
        ['01', '蓝光波长更短 → 散射更强 → 天空呈蓝'],
        ['02', '光路穿过更多大气 → 蓝光被散掉 → 日落偏红'],
        ['03', '没有大气 → 没有散射 → 太空漆黑']
      ];
      rows.forEach(([num, txt], i) => {
        const t0 = 50.86 + i * 0.34;
        const s = slap(t, t0, 3);
        if (!s) return;
        const [, , jr] = jit(500 + i, t, 0.8, 6);
        c.save(); c.translate(170, 640 + i * 92); c.rotate((i % 2 ? 0.5 : -0.5) * D + jr); c.scale(s.s, s.s);
        const w = 1180, h = 74;
        paperRect(c, w / 2, 0, w, h, { fill: PAL.cream2, seed: 510 + i, lift: s.lift, amp: 5 });
        c.fillStyle = PAL.redDeep; c.font = '34px "ArchivoCond"'; c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText(num, 38, 2);
        c.fillStyle = PAL.ink; c.font = '36px "Microsoft YaHei"'; c.textBaseline = 'middle';
        c.fillText(txt, 108, 2);
        c.restore();
      });
      if (t > 52.9) {
        c.save(); c.globalAlpha = clamp((t - 52.9) / 0.4) * 0.9;
        spaced(c, '数值均为近似值 · 瑞利散射（Rayleigh scattering）', 120, 986, { fs: 24, track: 1, family: 'Microsoft YaHei', fill: 'rgba(247,242,228,0.8)' });
        spaced(c, '杂志拼贴 · 12fps 定格', 120, 1022, { fs: 22, track: 2, family: 'Microsoft YaHei', fill: 'rgba(247,242,228,0.55)' });
        c.restore();
      }
    });
  }

  // ================================================================ transitions & frame
  function tornWipe(c, t, T, dir = 1, warm = false) {
    const span = 0.34, a = T - span / 2, b = T + span / 2;
    if (t < a || t > b) return;
    const u = eIO((t - a) / span);
    const edge = dir > 0 ? lerp(W + 240, -240, u) : lerp(-240, W + 240, u);
    c.save();
    c.beginPath(); c.moveTo(edge, -20);
    for (let y = -20; y <= H + 20; y += 70) c.lineTo(edge + (hash(3, y) - .5) * 110, y);
    if (dir > 0) { c.lineTo(W + 400, H + 60); c.lineTo(W + 400, -60); }
    else { c.lineTo(-400, H + 60); c.lineTo(-400, -60); }
    c.closePath(); c.clip();
    c.globalAlpha = 0.96; c.drawImage(warm ? PAPER_KRAFT : PAPER, 0, 0);
    // 纸边阴影
    c.globalAlpha = 0.35; c.fillStyle = 'rgba(40,24,10,0.9)';
    c.beginPath();
    for (let y = -20; y <= H + 20; y += 70) {
      const x = edge + (hash(3, y) - .5) * 110;
      y === -20 ? c.moveTo(x, y) : c.lineTo(x, y);
    }
    c.lineWidth = 26; c.strokeStyle = 'rgba(40,24,10,0.28)'; c.stroke();
    c.restore();
    // 白撕裂边
    c.save(); c.strokeStyle = 'rgba(247,242,228,0.9)'; c.lineWidth = 6;
    c.beginPath();
    for (let y = -20; y <= H + 20; y += 70) {
      const x = edge + (hash(3, y) - .5) * 110;
      y === -20 ? c.moveTo(x, y) : c.lineTo(x, y);
    }
    c.stroke(); c.restore();
  }

  const SCENES = [
    { a: 0, b: CUES.s2, draw: sc1 },
    { a: CUES.s2, b: CUES.s3, draw: sc2 },
    { a: CUES.s3, b: CUES.s4, draw: sc3 },
    { a: CUES.s4, b: CUES.s5, draw: sc4 },
    { a: CUES.s5, b: CUES.s6, draw: sc5 },
    { a: CUES.s6, b: CUES.s7, draw: sc6 },
    { a: CUES.s7, b: CUES.s8, draw: sc7 },
    { a: CUES.s8, b: CUES.s9, draw: sc8 },
    { a: CUES.s9, b: FILM_DUR + 0.1, draw: sc9 }
  ];

  function draw(t) {
    X.setTransform(1, 0, 0, 1, 0, 0);
    X.globalAlpha = 1;
    X.globalCompositeOperation = 'source-over';
    X.fillStyle = PAL.cream; X.fillRect(0, 0, W, H);
    for (const s of SCENES) if (t >= s.a && t < s.b) { s.draw(X, t); break; }
    // 场景切换的撕纸扫过
    if (t > CUES.s2 - 0.2 && t < CUES.s2 + 0.2) tornWipe(X, t, CUES.s2, 1);
    if (t > CUES.s3 - 0.2 && t < CUES.s3 + 0.2) tornWipe(X, t, CUES.s3, -1);
    if (t > CUES.s4 - 0.2 && t < CUES.s4 + 0.2) tornWipe(X, t, CUES.s4, 1);
    if (t > CUES.s6 - 0.2 && t < CUES.s6 + 0.2) tornWipe(X, t, CUES.s6, -1);
    if (t > CUES.s7 - 0.2 && t < CUES.s7 + 0.2) tornWipe(X, t, CUES.s7, 1, true);
    drawSubs(X, t);
    vignette(X, 0.30);
    grain(X, t);
  }

  const OFF = Number(window.__START || 0);
  window.renderAt = function (t) { draw(t + OFF); };
  window.__seek = window.renderAt;
  window.DEMO = { width: W, height: H, fps: 30, duration: FILM_DUR, motionBlur: { samples: 1, shutter: 0.5 } };
  window.__meta = { fps: 30, dur: FILM_DUR };

  (async function boot() {
    try { await document.fonts.load('900 120px "ArchivoCond"', 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.'); } catch (e) { }
    try { await document.fonts.ready; } catch (e) { }
    draw(OFF);
    window.__ready = true;
  })();
})();
