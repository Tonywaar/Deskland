// Deskland · Constellations. The sky is still. A few places between the icons each hold one original figure at a time:
// it draws itself star by star, stays a while, fades, and another one takes its turn.
'use strict';

// Each figure: name, then strokes of x,y points in a 100 x 100 box. Shared points are shared stars. A stroke that returns to its start is filled faintly.
const FIGURES = [
  ['The Cat', '30,96 24,70 36,46 34,18 44,28 58,28 68,18 66,46 74,68 70,96 30,96', '70,96 90,88 94,66 84,54'],
  ['The Whale', '4,54 18,36 44,28 70,38 84,54 72,70 42,76 14,70 4,54', '84,54 96,34 88,40', '96,34 99,46', '30,28 28,12', '28,12 18,4', '28,12 40,5'],
  ['The Fox', '10,14 30,30 50,34 70,30 90,14 84,50 50,90 16,50 10,14', '16,50 36,56 50,90 64,56 84,50'],
  ['The Little Boat', '10,68 90,68 74,88 26,88 10,68', '48,68 48,8 84,58 48,58', '48,14 18,58 48,58'],
  ['The Owl', '26,12 38,24 62,24 74,12 80,46 66,84 50,94 34,84 20,46 26,12', '38,24 50,46 62,24', '34,84 50,66 66,84'],
  ['The Teapot', '26,38 70,38 80,60 68,84 30,84 18,60 26,38', '80,60 98,36', '18,60 4,56 6,38 26,38', '48,38 48,24'],
  ['The Rocket', '50,4 66,30 66,70 34,70 34,30 50,4', '34,52 16,82 34,70', '66,52 84,82 66,70', '44,70 50,96 56,70'],
  ['The Kite', '56,4 84,30 50,64 28,26 56,4', '56,4 50,64', '28,26 84,30', '50,64 40,74 48,84 34,96'],
  ['The Snail', '6,84 30,88 88,88 96,66 90,56', '96,66 100,54', '30,88 22,58 40,34 66,36 78,60 66,80 46,76 42,58 54,50 62,60'],
  ['The Umbrella', '6,48 22,20 50,10 78,20 94,48 72,42 50,48 28,42 6,48', '50,10 50,2', '50,48 50,88 40,96 32,88'],
  ['The Turtle', '20,60 30,34 54,26 76,38 82,60 20,60', '82,60 94,46 99,56 82,60', '32,60 26,78', '70,60 76,78', '30,34 50,60 76,38', '20,60 8,66'],
  ['The Crane', '4,30 22,24 36,40 48,58 72,52 96,62', '48,58 56,18 72,52', '48,58 62,80 72,52', '62,80 88,94'],
  ['The Mushroom', '6,50 20,22 50,8 80,22 94,50 6,50', '36,50 32,92 66,92 62,50', '34,30 46,24', '64,34 74,40'],
  ['The Butterfly', '50,40 24,8 6,24 18,50 50,56 82,50 94,24 76,8 50,40', '18,50 24,82 50,56 76,82 82,50', '50,40 50,84'],
  ['The Lantern', '32,28 68,28 80,54 68,80 32,80 20,54 32,28', '32,28 50,6 68,28', '50,28 50,80', '50,80 50,98'],
  ['The Hare', '34,96 26,70 40,48 34,8 46,40 56,10 56,46 70,58 62,72 70,96 34,96'],
].map(([name, ...rows]) => {
  const stars = [], strokes = rows.map(r => r.split(' ').map(p => {
    const [x, y] = p.split(',').map(Number);
    let i = stars.findIndex(s => s[0] === x && s[1] === y);
    if (i < 0) i = stars.push([x, y]) - 1;
    return i;
  }));
  const edges = [];
  for (const s of strokes) for (let i = 1; i < s.length; i++) edges.push([s[i - 1], s[i]]);
  const x = stars.map(s => s[0]), y = stars.map(s => s[1]);
  return { name, stars, strokes, edges, mid: [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2], low: Math.max(...y) };
});

const DRAW_EDGE = 0.75, FADE = 5;
let dust = [], bright = [], places = [], hills = [], meteor = null, craft = null, blinkers = [], gazer = null;
let nextMeteor = 6, nextCraft = 40, nextBlink = 0, starArt = null;
const TINTS = [[255, 255, 255], [214, 228, 255], [255, 236, 206], [190, 212, 255]];

function layoutStars() {
  const rnd = rngOf(seed), quiet = (x, y) => clamp((iconDist(x, y) - P.sigma * 0.4) / (P.sigma + 1), 0, 1);
  const tilt = 0.32 + rnd() * 0.3, off = rnd() * 0.3 - 0.15;
  layoutStars.band = (x, y) => { const d = (y / H - 0.45 - off + (x / W - 0.5) * tilt * 2) * 2.6; return Math.exp(-d * d * 2.2); };
  dust = []; bright = []; blinkers = [];
  for (let i = W * H / 620 * P.stars; i > 0; i--) {
    const x = rnd() * W, y = rnd() * H, k = rnd();
    if (rnd() > 0.35 + 0.65 * layoutStars.band(x, y) || rnd() > quiet(x, y)) continue;
    dust.push([x, y, 0.35 + k * k * k * 0.95, 0.25 + rnd() * 0.65, rnd() * 4 | 0]);
  }
  for (let i = W * H / 26000 * P.stars; i > 0; i--) { const x = rnd() * W, y = rnd() * H; if (quiet(x, y) > 0.8 && (!P.hill || y < H - 190)) bright.push({ x, y, r: 1.1 + rnd() * 1.1, c: rnd() * 4 | 0 }); }
  hills = [];
  if (P.hill) for (let k = 0; k < 2; k++) {
    const pts = [], a = rnd() * 99;
    for (let x = -10; x <= W + 20; x += 10) pts.push([x, H - 60 - (k ? 0 : 34) - (k ? 62 : 74) * fbm(a + x / 420, k * 9)]);
    hills.push(pts);
  }
  gazer = null;
  if (P.hill) for (let i = 0; i < 40 && !gazer; i++) { const n = 20 + rnd() * (hills[0].length - 40) | 0, p = hills[0][n]; if (iconDist(p[0], p[1] - 20) > 70 && hills[1][n][1] > p[1] + 14) gazer = p; }
  const old = places;
  places = [];
  const floor = H - (P.hill ? 190 : 60);
  for (let i = 0; i < P.figures; i++) {
    const room = (x, y) => Math.min(iconDist(x, y) - P.sigma, floor - y, x - 14, W - 14 - x, y - 10, ...places.map(p => Math.hypot(x - p.x, y - p.y) - p.r * 1.15));
    const s = findSpot(rnd, 62, 112 + rnd() * 46, room, 70);
    if (!s) break;
    places.push({ x: s[0], y: s[1], r: Math.min(room(s[0], s[1]), 150) * 0.94, n: i });
  }
  const used = new Set();
  for (const p of places) {                              // A figure whose place did not change stays
    const was = old.find(o => o.fig && Math.hypot(o.x - p.x, o.y - p.y) < 2 && Math.abs(o.r - p.r) < 2 && !used.has(o.fig));
    if (was) Object.assign(p, { fig: was.fig, t: was.t, stay: was.stay, wait: was.wait });
    else { choose(p, used, rnd); p.wait = 0.5 + p.n * 1.6; }
    used.add(p.fig);
  }
}
function choose(p, used, rnd) {
  const free = FIGURES.filter(f => !used.has(f) && f !== p.fig);
  p.fig = free[rnd() * free.length | 0]; p.t = 0; p.stay = 70 + rnd() * 90; p.wait = 3 + rnd() * 9; p.flip = rnd() < 0.5;
}
const secondsOf = f => f.edges.length * DRAW_EDGE + 1.5;

/* ---------------------------------------------------------------- Still scenery */

function stillStars(g) {
  const sky = rgbOf(P.sky), top = mix(sky, [0, 0, 8], 0.45), low = mix(sky, [92, 110, 190], 0.4);
  const w = Math.ceil(W / 4), h = Math.ceil(H / 4), lay = layerOf(w, h), l = lay.getContext('2d'), img = l.createImageData(w, h);
  const quiet = gridOf(20, 20, (x, y) => clamp((iconDist(x, y) + 20) / (P.sigma + 90), 0.25, 1));
  const warm = [176, 140, 190], cool = [120, 150, 230];
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) {
    const x = i * 4, y = j * 4, n = fbm(x / 210 + 7, y / 170), m = fbm(x / 80, y / 80 + 50), v = layoutStars.band(x + (n - 0.5) * 300, y + (n - 0.5) * 200);
    const base = mix(top, low, Math.pow(y / H, 1.7)), milk = v * clamp(n * 1.5 - 0.35, 0, 1) * (1 - 0.75 * clamp((m - 0.52) * 5, 0, 1) * v) * quiet.at(x, y) * 0.5;
    const c = mix(base, mix(cool, warm, m), milk), dith = hash2(i, j) * 2 - 1;
    img.data[o] = c[0] + dith; img.data[o + 1] = c[1] + dith; img.data[o + 2] = c[2] + dith; img.data[o + 3] = 255;
  }
  l.putImageData(img, 0, 0);
  g.imageSmoothingQuality = 'high';
  g.drawImage(lay, 0, 0, w * 4, h * 4);
  for (const [x, y, r, a, c] of dust) { g.fillStyle = css(TINTS[c], a); disc(g, x, y, r); }
  for (const b of bright) { glow(g, b.x, b.y, b.r * 5, 0.5); g.fillStyle = css(TINTS[b.c]); disc(g, b.x, b.y, b.r); }
  if (gazer) { g.save(); paintGazer(g, gazer[0], gazer[1] + 2, css(mix(sky, [0, 2, 10], 0.6))); g.restore(); }
  hills.forEach((pts, k) => {
    g.fillStyle = css(mix(sky, [0, 2, 10], k ? 0.86 : 0.6));
    trace(g, pts.concat([[W + 20, H + 5], [-10, H + 5]]), true); g.fill();
    const rnd = rngOf(seed + k * 7 + 3);
    for (let i = 0; i < W / (k ? 34 : 15); i++) {        // Small firs in loose groups
      const p = pts[rnd() * pts.length | 0]; if (gazer && Math.abs(p[0] - gazer[0]) < 80) continue;
      const s = (k ? 20 : 10) * (0.6 + rnd() * 0.7);
      if (noise(p[0] / 130, k * 5 + seed % 97) < 0.48) continue;
      g.beginPath(); for (let q = 0; q < 3; q++) { const y = p[1] + 3 - s * 0.42 * q, wd = s * (0.34 - q * 0.08); g.moveTo(p[0] - wd, y); g.lineTo(p[0], y - s * 0.75); g.lineTo(p[0] + wd, y); } g.fill();
    }
  });
}
function paintGazer(g, x, y, c) {
  g.translate(x, y); g.scale(1.35, 1.35);
  g.fillStyle = g.strokeStyle = c; g.lineCap = 'round';
  g.lineWidth = 1.4; g.beginPath(); g.moveTo(14, -14); g.lineTo(9, 1); g.moveTo(14, -14); g.lineTo(20, 1); g.moveTo(14, -14); g.lineTo(14, 1); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.moveTo(8, -11); g.lineTo(23, -22); g.stroke();
  g.lineWidth = 5.4; g.beginPath(); g.moveTo(21, -20.5); g.lineTo(27, -25); g.stroke();
  g.lineWidth = 6; g.beginPath(); g.moveTo(-1, -5); g.lineTo(0, -12); g.stroke();
  g.lineWidth = 2.6; g.beginPath(); g.moveTo(-2, -4); g.lineTo(-3, 1); g.moveTo(1, -4); g.lineTo(3, 1); g.moveTo(1, -12); g.lineTo(8, -10); g.stroke();
  disc(g, 2, -17.5, 3.6);
  g.beginPath(); g.ellipse(-16, -3, 5, 2.8, 0, 0, TAU); g.fill(); disc(g, -11, -7, 2.4);
  g.lineWidth = 1.4; g.beginPath(); g.moveTo(-20, -3); g.lineTo(-24, -7); g.moveTo(-19, -1); g.lineTo(-19, 1); g.moveTo(-13, -1); g.lineTo(-13, 1); g.moveTo(-12, -9); g.lineTo(-12, -11); g.stroke();
}
function glow(g, x, y, r, a) {
  if (!starArt) {
    starArt = layerOf(64, 64);
    const s = starArt.getContext('2d'), f = s.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, 'rgba(235,242,255,.9)'); f.addColorStop(0.25, 'rgba(190,212,255,.3)'); f.addColorStop(1, 'rgba(160,190,255,0)');
    s.fillStyle = f; s.fillRect(0, 0, 64, 64);
  }
  const was = g.globalAlpha;
  g.globalAlpha = was * a; g.drawImage(starArt, x - r, y - r, 2 * r, 2 * r); g.globalAlpha = was;
}

/* ---------------------------------------------------------------- What moves */

function stepStars(dt) {
  for (const p of places) {
    if (p.wait > 0) { p.wait -= dt; continue; }
    p.t += dt;
    if (p.t > secondsOf(p.fig) + p.stay + FADE) choose(p, new Set(places.map(q => q.fig)), Math.random);
  }
  if (bright.length && P.twinkle > 0 && T > nextBlink) {
    nextBlink = T + (0.1 + Math.random() * 0.5) / P.twinkle;
    const b = bright[Math.random() * bright.length | 0];
    if (!blinkers.some(k => k.b === b)) blinkers.push({ b, t: 0, d: 0.7 + Math.random() * 1.2 });
  }
  for (const k of blinkers) k.t += dt;
  blinkers = blinkers.filter(k => k.t < k.d);
  if (meteor && (meteor.t += dt) > meteor.d) meteor = null;
  if (P.meteors > 0 && T > nextMeteor) {
    nextMeteor = T + (7 + Math.random() * 22) / P.meteors;
    for (let i = 0; i < 12; i++) {                       // Its path stays clear of the icons
      const x = W * (0.1 + Math.random() * 0.8), y = H * Math.random() * 0.45, a = Math.random() < 0.5 ? 0.3 + Math.random() * 0.5 : 2.3 + Math.random() * 0.5, l = 260 + Math.random() * 280;
      let clear = true;
      for (let s = 0; s <= l; s += 40) if (iconDist(x + Math.cos(a) * s, y + Math.sin(a) * s) < 24) clear = false;
      if (clear) { meteor = { x, y, a, l, t: 0, d: 0.7 + Math.random() * 0.5 }; break; }
    }
  }
  if (craft) { craft.x += craft.vx * dt; craft.y += craft.vy * dt; if (craft.x < -20 || craft.x > W + 20) craft = null; }
  else if (T > nextCraft) { nextCraft = T + 120 + Math.random() * 240; const r = Math.random() < 0.5; craft = { x: r ? W + 10 : -10, y: H * (0.1 + Math.random() * 0.4), vx: r ? -13 : 13, vy: Math.random() * 5 - 2 }; }
}
function paintFigure(g, p) {
  const f = p.fig, k = p.r / 58, len = secondsOf(f), out = clamp((len + p.stay + FADE - p.t) / FADE, 0, 1);
  const at = i => [p.x + (f.stars[i][0] - f.mid[0]) * k * (p.flip ? -1 : 1), p.y + (f.stars[i][1] - f.mid[1]) * k];
  const done = p.t / DRAW_EDGE, line = rgbOf(P.ink), born = new Map();
  f.edges.forEach(([a, b], i) => { if (!born.has(a)) born.set(a, i); if (!born.has(b)) born.set(b, i + 1); });
  g.globalAlpha = out;
  const fill = clamp((p.t - f.edges.length * DRAW_EDGE) / 1.5, 0, 1);
  if (fill > 0) for (const s of f.strokes) if (s.length > 3 && s[0] === s[s.length - 1]) { g.fillStyle = css(line, 0.07 * fill); trace(g, s.map(at), true); g.fill(); }
  g.strokeStyle = css(line, 0.62); g.lineWidth = PREVIEW ? 2 : 1.15; g.lineCap = 'round';
  g.beginPath();
  f.edges.forEach(([a, b], i) => {
    const q = clamp(done - i, 0, 1);
    if (q <= 0) return;
    const [x, y] = at(a), [u, v] = at(b), d = Math.hypot(u - x, v - y), m = Math.min(5, d / 4) / d, e = m + (1 - 2 * m) * ease(q);
    g.moveTo(lerp(x, u, m), lerp(y, v, m)); g.lineTo(lerp(x, u, e), lerp(y, v, e));
  });
  g.stroke();
  for (const [i, n] of born) {
    const q = clamp(done - n + 0.4, 0, 1);
    if (q <= 0) continue;
    const [x, y] = at(i), r = (1.7 + hash2(i, f.name.length) * 1.3) * (0.4 + 0.6 * q + 0.9 * Math.sin(q * Math.PI));
    glow(g, x, y, r * 6, 0.8 * q); g.fillStyle = '#fff'; disc(g, x, y, r);
  }
  if (fill > 0 && P.names) {
    g.globalAlpha = out * fill * 0.72; g.fillStyle = css(line); g.textAlign = 'center'; g.font = 'italic ' + (PREVIEW ? 17 : 13) + 'px Georgia, serif';
    if ('letterSpacing' in g) g.letterSpacing = '1.5px';
    g.fillText(f.name, p.x, p.y + (f.low - f.mid[1]) * k + 25);
  }
}
function actorsStars() {
  const list = [];
  for (const k of blinkers) list.push({ id: k, box: around(k.b.x, k.b.y, 15), key: k.t, paint(g) {
    const a = Math.sin(k.t / k.d * Math.PI), r = 12 * a;
    glow(g, k.b.x, k.b.y, 13, a);
    g.strokeStyle = 'rgba(235,242,255,' + 0.6 * a + ')'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(k.b.x - r, k.b.y); g.lineTo(k.b.x + r, k.b.y); g.moveTo(k.b.x, k.b.y - r); g.lineTo(k.b.x, k.b.y + r); g.stroke();
  } });
  for (const p of places) {
    if (p.wait > 0) continue;
    const len = secondsOf(p.fig), rests = p.t > len && p.t < len + p.stay;
    list.push({ id: 'f' + p.n, box: around(p.x, p.y, p.r + 34), key: rests ? 'rest' + p.fig.name + P.ink + P.names : p.t, paint: g => paintFigure(g, p) });
  }
  if (meteor) {
    const m = meteor, k = m.t / m.d, head = m.l * k, tail = Math.max(0, head - 130), a = Math.sin(k * Math.PI), c = Math.cos(m.a), s = Math.sin(m.a);
    const x = m.x + c * head, y = m.y + s * head, u = m.x + c * tail, v = m.y + s * tail;
    list.push({ id: m, box: [Math.min(x, u) - 14, Math.min(y, v) - 14, Math.max(x, u) + 14, Math.max(y, v) + 14], key: m.t, paint(g) {
      const f = g.createLinearGradient(u, v, x, y); f.addColorStop(0, 'rgba(200,220,255,0)'); f.addColorStop(1, 'rgba(245,250,255,' + a + ')');
      g.strokeStyle = f; g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(u, v); g.lineTo(x, y); g.stroke(); glow(g, x, y, 12, a);
    } });
  }
  if (craft) list.push({ id: 'craft', box: around(craft.x, craft.y, 4), key: craft.x, paint(g) { g.fillStyle = 'rgba(255,244,220,.85)'; disc(g, craft.x, craft.y, 1.2); } });
  return list;
}

runTheme({
  params: [                                              // Keep in sync with themes.json
    { key: 'sigma', min: 10, max: 120, value: 36, on: 'layout' },
    { key: 'figures', min: 1, max: 9, value: 5, on: 'layout' },
    { key: 'names', min: 0, max: 1, value: 1, on: 'live' },
    { key: 'ink', min: 0, max: 0xffffff, value: 0xb9d0ff, on: 'live' },
    { key: 'stars', min: 0.2, max: 2, value: 1, on: 'layout' },
    { key: 'twinkle', min: 0, max: 2, value: 1, on: 'live' },
    { key: 'meteors', min: 0, max: 3, value: 1, on: 'live' },
    { key: 'hill', min: 0, max: 1, value: 1, on: 'layout' },
    { key: 'sky', min: 0, max: 0xffffff, value: 0x16224f, on: 'still' },
  ],
  warm: PREVIEW ? 32 : 0,
  layout: layoutStars,
  still: stillStars,
  step: stepStars,
  actors: actorsStars,
});
