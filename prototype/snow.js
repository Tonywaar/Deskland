// Deskland · Snowy Night, part 2: the world, snow physics, play with the cursor, drawing, and the host bridge.
// step(dt) moves the world and never draws. draw() paints the current state at any canvas size and never moves the world.
// The sky and the snow piles sit in one still layer; a pile repaints only its own box, a few times a second at most.
// Falling snow, snowballs, snowmen, the plow, and animals are drawn over it every frame.
'use strict';

const QS = new URLSearchParams(location.search);
const WALL = QS.has('wallpaper');
const PREVIEW = QS.has('preview');
// Keep public defaults and ranges in sync with themes.json
const P = { snow: 1, wind: 0.6, accum: 1, drift: 34, sigma: 4, plow: 1, wildlife: 1, icicles: 1, time: 0, cursor: 1, sweep: 0, quality: 2, cap30: true };
const DEFAULTS = Object.assign({}, P);
const SLIDERS = [
  { key: 'snow', min: 0, max: 2 },
  { key: 'wind', min: 0, max: 2 },
  { key: 'accum', min: 0, max: 3 },
  { key: 'drift', min: 8, max: 80 },
  { key: 'sigma', min: 0, max: 30 },
  { key: 'plow', min: 0, max: 2 },     // 0 off, 1 now and then, 2 busy
  { key: 'wildlife', min: 0, max: 1 },
  { key: 'icicles', min: 0, max: 1 },
  { key: 'time', min: 0, max: 2 },     // 0 follow the clock, 1 day, 2 night
  { key: 'cursor', min: 0, max: 1 },
  { key: 'sweep', min: 0, max: 999999 },   // A press counter: each new value sends the plows to clear everything
];
const CELL_W = 76, CELL_H = 100, GRID_X0 = 4, GRID_Y0 = 6;   // share.js lays out its demo with these
const SENTINEL = 9.5;                // Set on the context after a paint; a canvas resize resets it

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const rr = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
function hash1(n) { n = Math.imul(n | 0, 374761393) ^ 0x5bd1e995; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
function noise1(x) { const i = Math.floor(x), f = x - i; return lerp(hash1(i), hash1(i + 1), f * f * (3 - 2 * f)); }
const fbm1 = x => noise1(x) * 0.6 + noise1(x * 2.3 + 11) * 0.28 + noise1(x * 5.1 + 37) * 0.12;
function rngOf(n) {
  let a = (n | 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rgb = n => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const mixc = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const css = (c, a = 1) => a >= 1 ? 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')' : 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + Math.max(0, a).toFixed(3) + ')';
function layerOf(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

const cv = document.getElementById('art');
let W = innerWidth, H = innerHeight, sx = 1, sy = 1;
let U = 1;                           // Size unit: 1 on a 1080-pixel-high screen
let TB = 0, GROUND = 0, TASKBAR = 0; // Taskbar height, the line the drifts sit on (its top), and the same for share.js
let icons = [], seed = (Math.random() * 1e6) | 0;
let paused = false, dirty = true, lastT = 0, lastDraw = 0, frameN = 0;   // share.js reads paused and counts frames with frameN
let T = 0, started = false, warming = false;
let pal = null, sky = null, still = null, everything = true;
let ground = null, bank = null, caps = [], cols = [];
const CW = 8;                        // Column width of the lookup from x to the caps above it
let flakes = [], crystals = [], parts = [], balls = [], snowmen = [], marks = [], tracks = [], smoke = [];
let twinkles = [], shooting = null, fogs = [], cabin = null, duneW = null, duneAt = -9;
let nextPal = 0, nextTB = 0, nextShoot = 0, nextCrystal = 0, nextSmoke = 0, clearing = 0, gotSettings = false, ballId = 0;
const wind = { x: 0, dir: 1, aim: 1, next: 0, shift: 0 };
const cur = { on: false, down: false, x: 0, y: 0, t: 0, hist: [], queue: [], held: null, knock: false, carve: null };
const G = () => 1500 * U;            // Gravity

/* ---------------------------------------------------------------- Time of day */

// Four looks; the clock blends between them. night: 0 day to 1 deep night. warm: the low sun glow at dawn and evening.
const LOOKS = {
  night: { top: 0x09122e, mid: 0x182850, low: 0x334774, far: 0x2a3b62, hill: 0x8494bd, pine: 0x0e182b, snow: 0xc8d4ee, shade: 0x7084b6, glow: 0x6d7fb8, fog: 0x7d8dbd, night: 1, warm: 0 },
  dawn: { top: 0x3a4776, mid: 0xab88a8, low: 0xf0b69c, far: 0x8a86a8, hill: 0xd6c6d8, pine: 0x323856, snow: 0xf6ecf1, shade: 0xa8a2cc, glow: 0xffb08c, fog: 0xe6c6d2, night: 0.3, warm: 1 },
  day: { top: 0x8aa2bd, mid: 0xbfccda, low: 0xdfe6ec, far: 0xa4b3c4, hill: 0xe6ecf2, pine: 0x3b4f60, snow: 0xfafcff, shade: 0xaebfd6, glow: 0xffffff, fog: 0xe4eaf1, night: 0, warm: 0 },
  evening: { top: 0x33457a, mid: 0xc98f78, low: 0xf6c07a, far: 0x977f95, hill: 0xeed4c4, pine: 0x2f2b45, snow: 0xfdefdf, shade: 0xb09ab8, glow: 0xffaf58, fog: 0xeec8aa, night: 0.24, warm: 1 },
};
const CLOCK = [[0, 'night'], [5.3, 'night'], [6.7, 'dawn'], [8.4, 'day'], [15.4, 'day'], [17, 'evening'], [18.5, 'night'], [24, 'night']];
const hourNow = () => { if (QS.has('hour')) return +QS.get('hour'); const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
function lookNow() {
  const h = P.time === 1 ? 12 : P.time === 2 ? 23 : hourNow();
  let a = LOOKS.night, b = a, k = 0;
  for (let i = 1; i < CLOCK.length; i++) if (h < CLOCK[i][0]) {
    a = LOOKS[CLOCK[i - 1][1]]; b = LOOKS[CLOCK[i][1]]; k = ease((h - CLOCK[i - 1][0]) / (CLOCK[i][0] - CLOCK[i - 1][0]));
    break;
  }
  const o = { hour: h };
  for (const key in a) o[key] = typeof a[key] === 'number' && key !== 'night' && key !== 'warm' ? mixc(rgb(a[key]), rgb(b[key]), k) : lerp(a[key], b[key], k);
  o.light = mixc(o.snow, [255, 255, 255], 0.5);                       // Top of the snow
  o.ink = mixc(o.shade, [20, 26, 48], 0.55);                          // Outlines and carved marks
  o.tag = [o.top, o.mid, o.snow, o.pine].map(c => c.map(v => v / 4 | 0).join('.')).join('|') + '|' + Math.round(o.night * 30) + '|' + Math.round(o.warm * 20);
  return o;
}
// Colors of creatures and the plow, darkened toward the night sky
const tintCache = new Map();
function tint(hex) {
  let v = tintCache.get(hex);
  if (!v) { v = css(mixc(mixc(rgb(hex), pal.top, pal.night * 0.42), pal.mid, 0.06)); tintCache.set(hex, v); }
  return v;
}

/* ---------------------------------------------------------------- Screen, taskbar, and the backdrop */

// The taskbar covers the bottom of the wallpaper; its top edge is where the drifts lie. The work area tells us how tall it is.
function taskbarH() {
  if (QS.has('taskbar')) return Math.max(0, +QS.get('taskbar'));
  if (!WALL && !PREVIEW) return 48;
  const sh = screen.height || H, ah = screen.availHeight || sh, top = screen.availTop || 0;
  let tb = top > 0 ? 0 : clamp(sh - ah, 0, 200);
  if (PREVIEW) tb = Math.round((tb || 48) * H / sh);
  return tb;
}
const farY = x => GROUND - H * 0.25 - H * 0.1 * fbm1(x / (W * 0.17) + (seed % 97));
const hillY = x => GROUND - H * 0.115 - H * 0.055 * fbm1(x / (W * 0.12) + (seed % 89) + 40);

// A pine: dark tiers with snow lying on each one
function pine(g, x, base, h, col, snowCol) {
  const tiers = h > 40 * U ? 5 : 4, w0 = h * 0.62;
  g.fillStyle = col;
  g.fillRect(x - h * 0.03, base - h * 0.16, h * 0.06, h * 0.16);
  for (let t = 0; t < tiers; t++) {
    const k = t / tiers, w = w0 * (1 - k * 0.72), y = base - h * 0.12 - k * h * 0.78, th = h * 0.34;
    g.fillStyle = col;
    g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x, y - th); g.lineTo(x + w / 2, y); g.quadraticCurveTo(x, y - th * 0.12, x - w / 2, y); g.fill();
    g.fillStyle = snowCol;
    g.beginPath(); g.moveTo(x - w * 0.36, y - th * 0.24); g.lineTo(x, y - th); g.lineTo(x + w * 0.4, y - th * 0.2);
    g.quadraticCurveTo(x + w * 0.1, y - th * 0.36, x - w * 0.08, y - th * 0.28); g.quadraticCurveTo(x - w * 0.2, y - th * 0.36, x - w * 0.36, y - th * 0.24); g.fill();
  }
}
function paintCabin(g) {
  const c = cabin, s = c.s, x = c.x, y = c.y;
  const wall = css(mixc(mixc([116, 74, 50], pal.top, pal.night * 0.5), pal.far, 0.18)), roofSnow = css(mixc(pal.hill, [255, 255, 255], 0.3));
  g.fillStyle = css(mixc([70, 46, 36], pal.top, pal.night * 0.5)); g.fillRect(x + 12 * s, y - 40 * s, 6 * s, 14 * s);   // Chimney
  g.fillStyle = wall; g.fillRect(x - 24 * s, y - 24 * s, 48 * s, 24 * s);
  g.fillStyle = css(mixc([88, 56, 40], pal.top, pal.night * 0.5));
  for (let i = 1; i < 5; i++) g.fillRect(x - 24 * s, y - 24 * s + i * 5 * s, 48 * s, 0.8 * s);   // Logs
  g.fillStyle = roofSnow;                                                                        // Thick snow on the roof
  g.beginPath(); g.moveTo(x - 31 * s, y - 22 * s); g.lineTo(x, y - 42 * s); g.lineTo(x + 31 * s, y - 22 * s);
  g.quadraticCurveTo(x + 28 * s, y - 17 * s, x + 22 * s, y - 20 * s); g.quadraticCurveTo(x, y - 17 * s, x - 22 * s, y - 20 * s); g.quadraticCurveTo(x - 29 * s, y - 17 * s, x - 31 * s, y - 22 * s); g.fill();
  g.fillRect(x + 11 * s, y - 42 * s, 8 * s, 3 * s);
  const lit = 0.18 + 0.82 * pal.night, glass = mixc([60, 72, 96], [255, 196, 110], lit);
  for (const wx of [-15, 7]) { g.fillStyle = css(glass); g.fillRect(x + wx * s, y - 17 * s, 8 * s, 7 * s); g.fillStyle = wall; g.fillRect(x + (wx + 3.6) * s, y - 17 * s, 0.8 * s, 7 * s); }
  g.fillStyle = css(mixc([58, 38, 30], pal.top, pal.night * 0.5)); g.fillRect(x - 4 * s, y - 15 * s, 7 * s, 15 * s);
  if (pal.night > 0.15) {                                                                        // Warm light on the snow outside
    g.globalCompositeOperation = 'lighter';
    const f = g.createRadialGradient(x, y - 12 * s, 0, x, y - 12 * s, 46 * s);
    f.addColorStop(0, 'rgba(255,170,80,' + (0.34 * pal.night) + ')'); f.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = f; g.fillRect(x - 50 * s, y - 60 * s, 100 * s, 70 * s);
    g.globalCompositeOperation = 'source-over';
  }
}
function paintSky(g) {
  const f = g.createLinearGradient(0, 0, 0, GROUND);
  f.addColorStop(0, css(pal.top)); f.addColorStop(0.6, css(pal.mid)); f.addColorStop(1, css(pal.low));
  g.fillStyle = f; g.fillRect(-2, -2, W + 4, H + 4);
  if (pal.warm > 0.02) {                                         // Low sun behind the haze
    const gx = pal.hour < 12 ? W * 0.18 : W * 0.82, gy = GROUND - H * 0.24, s = g.createRadialGradient(gx, gy, 0, gx, gy, W * 0.6);
    s.addColorStop(0, css(pal.glow, 0.5 * pal.warm)); s.addColorStop(0.35, css(pal.glow, 0.16 * pal.warm)); s.addColorStop(1, css(pal.glow, 0));
    g.fillStyle = s; g.fillRect(0, 0, W, GROUND);
  }
  if (pal.night > 0.05) {                                        // Still stars; a few of them twinkle on top
    const r = rngOf(seed + 7);
    for (let i = W * H / 3600; i > 0; i--) {
      const x = r() * W, y = r() * r() * (GROUND - H * 0.3), k = r(), a = pal.night * (0.2 + 0.7 * r());
      g.fillStyle = 'rgba(232,238,255,' + a.toFixed(3) + ')';
      g.fillRect(x, y, (0.6 + k * k * 1.3) * Math.max(U, 0.6), (0.6 + k * k * 1.3) * Math.max(U, 0.6));
    }
  }
  g.beginPath(); g.moveTo(-2, GROUND);                           // Far mountains with white tops
  for (let x = -2; x <= W + 8; x += 6) g.lineTo(x, farY(x));
  g.lineTo(W + 8, GROUND); g.closePath();
  const m = g.createLinearGradient(0, GROUND - H * 0.36, 0, GROUND - H * 0.12);
  m.addColorStop(0, css(mixc(pal.snow, pal.far, 0.3))); m.addColorStop(1, css(pal.far));
  g.fillStyle = m; g.fill();
  const fogY = GROUND - H * 0.2, fb = g.createLinearGradient(0, fogY - H * 0.08, 0, fogY + H * 0.06);
  fb.addColorStop(0, css(pal.fog, 0)); fb.addColorStop(0.6, css(pal.fog, 0.42)); fb.addColorStop(1, css(pal.fog, 0.1));
  g.fillStyle = fb; g.fillRect(0, fogY - H * 0.08, W, H * 0.14);
  g.beginPath(); g.moveTo(-2, GROUND);                           // Near snowy hills
  for (let x = -2; x <= W + 8; x += 5) g.lineTo(x, hillY(x));
  g.lineTo(W + 8, GROUND); g.closePath();
  const hg = g.createLinearGradient(0, GROUND - H * 0.18, 0, GROUND);
  hg.addColorStop(0, css(pal.hill)); hg.addColorStop(1, css(mixc(mixc(pal.hill, pal.shade, 0.75), pal.pine, 0.22)));
  g.fillStyle = hg; g.fill();
  const rp = rngOf(seed + 21), farPine = css(mixc(pal.pine, pal.far, 0.42)), farSnow = css(mixc(pal.hill, pal.far, 0.15));
  for (let x = -10; x < W + 10; x += (5 + rp() * 16) * U) {      // Small pines on the hills, in groves
    if (fbm1(x / (300 * U) + 7) < 0.47) continue;
    if (cabin && Math.abs(x - cabin.x) < 40 * cabin.s) continue;
    pine(g, x, hillY(x) + 4 * U, (12 + rp() * 24) * U, farPine, farSnow);
  }
  if (cabin) paintCabin(g);
  const low = g.createLinearGradient(0, GROUND - H * 0.08, 0, GROUND);   // Mist over the snowfield
  low.addColorStop(0, css(pal.fog, 0)); low.addColorStop(1, css(pal.fog, 0.3));
  g.fillStyle = low; g.fillRect(0, GROUND - H * 0.08, W, H * 0.08);
  const near = css(pal.pine), nearSnow = css(mixc(pal.snow, pal.shade, 0.18));
  const band = g.createLinearGradient(0, GROUND - 34 * U, 0, GROUND);   // Dark undergrowth, so the drifts stand out
  band.addColorStop(0, css(pal.pine, 0)); band.addColorStop(1, css(pal.pine, 0.85));
  g.fillStyle = band; g.fillRect(0, GROUND - 34 * U, W, 34 * U + 2);
  for (let x = -20; x < W + 30; x += (9 + rp() * 18) * U) {      // The edge of the forest, right behind the taskbar drifts
    const k = fbm1(x / (480 * U) + 3);
    if (k < 0.18) continue;
    pine(g, x, GROUND + 10 * U, (34 + rp() * 70) * U * (0.45 + k * 0.95), near, nearSnow);
  }
}

/* ---------------------------------------------------------------- Snow surfaces */

// A surface is a row of snow heights on a flat base: one per icon top (a cap), the taskbar drift, and the plowed heaps behind it (the bank).
function newSurf(kind, x0, x1, base, dx) {
  const n = Math.max(2, Math.ceil((x1 - x0) / dx));
  return { kind, x0, x1: x0 + n * dx, base, dx, n, h: new Float32Array(n), max: new Float32Array(n), spillL: 0, spillR: 0, dirty: true, urgent: false, painted: -9, ic: null, icicles: [], box: null, room: 0 };
}
const keyOf = ic => Math.round(ic.x) + ',' + Math.round(ic.y) + ',' + Math.round(ic.w) + ',' + Math.round(ic.h);
const hAt = (s, x) => { const i = Math.floor((x - s.x0) / s.dx); return i >= 0 && i < s.n ? s.h[i] : 0; };
const topAt = (s, x) => s.base - hAt(s, x);
function peakOf(s) { let m = 0; for (let i = 0; i < s.n; i++) if (s.h[i] > m) m = s.h[i]; return m; }
function capsNear(x, r) { const out = []; for (const c of caps) if (x + r > c.x0 && x - r < c.x1) out.push(c); return out; }
// Plan the surfaces for the current icons. Caps of icons that stayed keep their snow; caps of icons that moved fall off.
function layout(first) {
  TB = taskbarH(); TASKBAR = TB; GROUND = H - TB; U = clamp(H / 1080, 0.3, 2.4);
  cabin = { x: W * (0.7 + 0.1 * hash1(seed)), y: 0, s: U * 1.05 };
  cabin.y = hillY(cabin.x) + 3 * U;
  const old = new Map();
  for (const c of caps) old.set(keyOf(c.ic), c);
  const next = [];
  for (const ic of icons) {
    const k = keyOf(ic);
    let c = old.get(k);
    if (c) { old.delete(k); c.ic = ic; }
    else {
      const cx = ic.x + ic.w / 2, half = ic.w * 0.36;
      c = newSurf('cap', cx - half, cx + half, ic.y + Math.min(5, ic.h * 0.05), 2);
      c.ic = ic;
    }
    next.push(c);
  }
  if (!first) for (const c of old.values()) shake(c);
  caps = next;
  for (const c of caps) {                                        // Room above each cap: never into the label of the icon above
    let top = 0;
    for (const o of icons) if (o !== c.ic && o.x < c.x1 + 2 && o.x + o.w > c.x0 - 2 && o.y + o.h <= c.base + 2) top = Math.max(top, o.y + o.h);
    c.room = clamp(Math.min(P.drift * U * 0.8, c.base - top - P.sigma * U), 0, 400);
    for (let i = 0; i < c.n; i++) { c.max[i] = c.room; if (c.h[i] > c.room) c.h[i] = c.room; }
    if (!c.icicles.length) {
      const r = rngOf(keyOf(c.ic).length * 131 + Math.round(c.x0) * 7 + seed);
      for (const x of [c.x0 + 1, c.x0 + 3.5, c.x1 - 3.5, c.x1 - 1]) if (r() < 0.75) c.icicles.push({ x: x + (r() - 0.5), len: 0, max: (5 + r() * 10) * U, w: (1.6 + r()) * U, drip: 4 + r() * 18, drawn: -1 });
    }
    c.box = [c.x0 - 10 * U, c.base - c.room - 8 * U, c.x1 + 10 * U, c.base + 18 * U];
    c.dirty = c.urgent = true;
  }
  const n = Math.ceil(W / 3) + 1;
  if (!ground || ground.n !== n || ground.base !== GROUND) {
    const g0 = ground, b0 = bank;
    ground = newSurf('ground', 0, n * 3, GROUND, 3);
    bank = newSurf('bank', 0, n * 3, GROUND, 3);
    if (g0) for (let i = 0; i < n; i++) { const j = Math.min(g0.n - 1, Math.floor(i * g0.n / n)); ground.h[i] = g0.h[j]; bank.h[i] = b0.h[j]; }
  }
  let mx = 0;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * 3;
    let m = P.drift * U * 1.5 * (0.62 + 0.76 * fbm1(x / (260 * U) + (seed % 50))), mb = P.drift * U * 1.5;
    for (const ic of icons) if (x > ic.x - 4 && x < ic.x + ic.w + 4) { const room = GROUND - (ic.y + ic.h) - P.sigma * U; m = Math.min(m, room); mb = Math.min(mb, room); }
    ground.max[i] = Math.max(0, m); bank.max[i] = Math.max(0, mb);
    if (ground.h[i] > ground.max[i]) ground.h[i] = ground.max[i];
    if (bank.h[i] > bank.max[i]) bank.h[i] = bank.max[i];
    mx = Math.max(mx, ground.max[i], bank.max[i]);
  }
  ground.box = bank.box = [0, GROUND - mx - 10 * U, W, GROUND + 2];
  ground.dirty = true;
  cols = [];
  for (let i = 0; i * CW < W + CW; i++) cols.push([]);
  for (const c of caps) for (let i = Math.max(0, Math.floor(c.x0 / CW)); i <= Math.min(cols.length - 1, Math.floor(c.x1 / CW)); i++) cols[i].push(c);
  placeTwinkles();
  fogs = [0, 1, 2].map(i => ({ x: rr(0, W), y: GROUND - H * (0.13 + 0.08 * i), w: W * rr(0.35, 0.6), v: rr(4, 9) * U * (i % 2 ? 1 : -1), a: rr(0.5, 1) }));
  duneAt = -9;
  everything = true;
  dirty = true;
}
function commit() { layout(false); }                       // share.js calls this after its demo moves an icon
function placeTwinkles() {
  twinkles = [];
  const r = rngOf(seed + 99);
  for (let i = 0; i < 60; i++) {
    const x = r() * W, y = r() * r() * (GROUND - H * 0.32);
    if (icons.some(ic => x > ic.x - 12 && x < ic.x + ic.w + 12 && y > ic.y - 30 && y < ic.y + ic.h + 6)) continue;
    twinkles.push({ x, y, f: 0.6 + r() * 2.2, ph: r() * TAU, s: 0.8 + r() * 1.4 });
  }
}
// Snow lands at x: spread over three columns, never above the limit
function deposit(s, x, area) {
  const i = Math.floor((x - s.x0) / s.dx);
  for (let d = -1; d <= 1; d++) {
    const j = i + d;
    if (j < 0 || j >= s.n) continue;
    s.h[j] = Math.min(s.max[j], s.h[j] + area * (d ? 0.25 : 0.5) / s.dx);
  }
  s.dirty = true;
}
// Take up to `area` of snow around x; returns what was taken
function scoop(s, x, area, r) {
  let got = 0;
  const i0 = Math.floor((x - r - s.x0) / s.dx), i1 = Math.floor((x + r - s.x0) / s.dx);
  for (let pass = 0; pass < 3 && got < area; pass++) for (let i = Math.max(0, i0); i <= Math.min(s.n - 1, i1) && got < area; i++) {
    const t = Math.min(s.h[i], (area - got) / s.dx, 3 * U);
    s.h[i] -= t; got += t * s.dx;
  }
  if (got) s.dirty = s.urgent = true;
  return got;
}
// An icon moved or disappeared: its cap tumbles down and lands on whatever is below
function shake(c) {
  for (let i = 0; i < c.n; i += 3) {
    let a = 0;
    for (let j = i; j < Math.min(c.n, i + 3); j++) a += c.h[j] * c.dx;
    if (a > 0.6) chunk(c.x0 + (i + 1.5) * c.dx, c.base - c.h[i] * 0.5, a, rr(-40, 40) * U, rr(-90, 0) * U);
  }
  for (const k of c.icicles) if (k.len > 2 * U) shard(k.x, c.base + k.len / 2, k.len);
  for (const b of balls) if (b.ground === c) b.ground = null;
  for (const m of snowmen) if (m.s === c) m.s = null;
}
// Settling: snow cannot stand steeper than its angle of repose, and it slides off the ends of a cap.
function relax(s) {
  const h = s.h, n = s.n, lim = s.dx * (s.kind === 'bank' ? 1.25 : 1.05);
  let moved = 0;
  for (let i = 0; i < n - 1; i++) {
    const d = h[i] - h[i + 1];
    if (d > lim) { const m = (d - lim) * 0.45; h[i] -= m; h[i + 1] = Math.min(s.max[i + 1] + 2, h[i + 1] + m); moved += m; }
    else if (d < -lim) { const m = (-d - lim) * 0.45; h[i + 1] -= m; h[i] = Math.min(s.max[i] + 2, h[i] + m); moved += m; }
  }
  for (let i = 1; i < n - 1; i++) h[i] += (h[i - 1] + h[i + 1] - 2 * h[i]) * 0.03;   // Soft, rounded tops
  if (s.kind === 'cap') {
    const edge = lim * 1.5;
    if (h[0] > edge) { const e = (h[0] - edge) * 0.3; h[0] -= e; s.spillL += e * s.dx; }
    if (h[n - 1] > edge) { const e = (h[n - 1] - edge) * 0.3; h[n - 1] -= e; s.spillR += e * s.dx; }
    if (s.spillL > 7 * U) { chunk(s.x0 - 1, s.base - 2, s.spillL, -rr(5, 30) * U, 0); s.spillL = 0; }
    if (s.spillR > 7 * U) { chunk(s.x1 + 1, s.base - 2, s.spillR, rr(5, 30) * U, 0); s.spillR = 0; }
  }
  if (moved > 0.02) s.dirty = true;
}
// Snow that is not drawn as a flake still piles up: a steady fall, more in the lee of the wind
function accumulate(dt) {
  const rate = 0.05 * U * P.snow * P.accum * dt * (PREVIEW ? 3 : 1);
  if (rate <= 0) return;
  if (T - duneAt > 2 || !duneW || duneW.length !== ground.n) {
    duneAt = T;
    duneW = duneW && duneW.length === ground.n ? duneW : new Float32Array(ground.n);
    for (let i = 0; i < ground.n; i++) duneW[i] = 0.35 + 1.3 * fbm1((i * 3) / (230 * U) + (seed % 40) + wind.shift);
  }
  const g = ground;
  for (let i = 0; i < g.n; i++) if (g.h[i] < g.max[i]) g.h[i] = Math.min(g.max[i], g.h[i] + rate * duneW[i]);
  g.dirty = true;
  for (const c of caps) {
    if (c.room < 0.5) continue;
    for (let i = 0; i < c.n; i++) if (c.h[i] < c.max[i]) c.h[i] = Math.min(c.max[i], c.h[i] + rate * 0.9);
    c.dirty = true;
  }
}
// The first picture already has some snow on it
function prefill(k) {
  for (let i = 0; i < ground.n; i++) ground.h[i] = ground.max[i] * k * (0.45 + 0.75 * fbm1(i * 3 / (230 * U) + (seed % 40)));
  for (const c of caps) for (let i = 0; i < c.n; i++) c.h[i] = c.max[i] * k * 1.1;
  for (let j = 0; j < 160; j++) { relax(ground); for (const c of caps) relax(c); }
  for (const c of caps) { c.spillL = c.spillR = 0; for (const k2 of c.icicles) k2.len = P.icicles ? k2.max * rr(0.2, 0.7) : 0; }
  parts = [];
}

/* ---------------------------------------------------------------- Falling snow */

const LAYERS = [
  { z: 0.35, r: [0.7, 1.25], v: [20, 32], a: 0.5, share: 0.5 },
  { z: 0.65, r: [1.2, 2.0], v: [34, 52], a: 0.78, share: 0.32 },
  { z: 1, r: [2.0, 3.4], v: [56, 82], a: 0.95, share: 0.18 },
];
const flakeTarget = () => Math.round(W * H / 6500 * P.snow);
function newFlake(f, top) {
  const u = Math.random(), L = u < LAYERS[0].share ? LAYERS[0] : u < LAYERS[0].share + LAYERS[1].share ? LAYERS[1] : LAYERS[2], k = Math.random();
  f = f || {};
  f.L = L; f.x = rr(-40, W + 40); f.y = top ? rr(-30, -4) : rr(-20, GROUND);
  f.r = lerp(L.r[0], L.r[1], k) * U * (PREVIEW ? 1.6 : 1); f.v = lerp(L.v[0], L.v[1], k) * U * rr(0.85, 1.15);
  f.ph = rr(0, TAU); f.sw = rr(4, 16) * U; f.f = rr(0.5, 1.6);
  return f;
}
// The first surface a falling thing crosses between y0 and y at x: a cap, or the taskbar drift
function landing(x, y0, y) {
  const col = cols[Math.floor(x / CW)];
  if (col) for (const c of col) {
    if (x < c.x0 || x >= c.x1) continue;
    const t = c.base - hAt(c, x);
    if (y0 <= t && y >= t) return c;
  }
  if (ground && y >= GROUND - hAt(ground, x)) return ground;
  return null;
}
function stepFlakes(dt) {
  const target = flakeTarget();
  for (let i = 0; i < 12 && flakes.length < target; i++) flakes.push(newFlake(null, started && !warming));
  for (let i = flakes.length - 1; i >= 0; i--) {
    const f = flakes[i], y0 = f.y;
    f.x += (wind.x * f.L.z + Math.cos(T * f.f + f.ph) * f.sw * 0.6) * dt;
    f.y += f.v * dt;
    if (f.x < -40) f.x += W + 80; else if (f.x > W + 40) f.x -= W + 80;
    let gone = f.y > GROUND + 4;
    if (!gone && f.L.z > 0.6 && f.y > 0) {
      const s = landing(f.x, y0, f.y);
      if (s) { deposit(s, f.x, f.r * f.r * 1.3 * P.accum); gone = true; }
    }
    if (gone) { if (flakes.length > target) flakes.splice(i, 1); else newFlake(f, true); }
  }
  if (P.snow > 0 && T > nextCrystal && crystals.length < 3) {            // Now and then a large, detailed flake
    nextCrystal = T + rr(6, 16) / Math.max(0.3, P.snow);
    crystals.push({ x: rr(0, W), y: -20 * U, r: rr(6, 11) * U * (PREVIEW ? 1.5 : 1), v: rr(24, 38) * U, rot: rr(0, TAU), vr: rr(-0.7, 0.7), ph: rr(0, TAU), n: Math.random() * 3 | 0 });
  }
  for (const c of crystals) { c.x += (wind.x * 0.85 + Math.cos(T * 0.8 + c.ph) * 14 * U) * dt; c.y += c.v * dt; c.rot += c.vr * dt; }
  crystals = crystals.filter(c => { if (c.y < GROUND - hAt(ground, c.x) && c.x > -30 && c.x < W + 30) return true; deposit(ground, clamp(c.x, 0, W - 1), c.r * 2); return false; });
}
function stepWind(dt) {
  if (T > wind.next) { wind.next = T + rr(25, 70); if (Math.random() < 0.55) wind.aim = -wind.aim; }
  wind.dir += (wind.aim - wind.dir) * Math.min(1, dt * 0.25);
  const gust = 0.5 + 1.1 * Math.pow(noise1(T * 0.11 + 5), 2);
  wind.x = P.wind * 62 * U * wind.dir * gust;
  wind.shift += wind.x * dt * 0.00003;
}

/* ---------------------------------------------------------------- Bits of snow, ice, and water */

// Kinds: 0 powder puff, 1 snow clump (lands and piles up), 2 water drip, 3 icicle shard, 4 a snowman's hat, 5 a "beep" from the plow
function puff(x, y, vx, vy, r, life) { if (parts.length < 900) parts.push({ k: 0, x, y, vx, vy, r, life: life || rr(0.5, 1.1), age: 0 }); }
function chunk(x, y, area, vx, vy) { if (parts.length < 900 && area > 0.2) parts.push({ k: 1, x, y, vx, vy, r: Math.min(5 * U, 0.8 + Math.sqrt(area) * 0.42), area, stick: !clearing, life: 8, age: 0, rot: rr(0, TAU) }); }
function shard(x, y, len) { if (parts.length < 900) parts.push({ k: 3, x, y, vx: rr(-20, 20) * U, vy: rr(-30, 10) * U, len, rot: rr(-0.3, 0.3), vr: rr(-5, 5), life: 6, age: 0 }); }
function beep(x, y) { parts.push({ k: 5, x, y, vx: 0, vy: -16 * U, life: 1.1, age: 0, r: 1 }); }
function burst(x, y, n, r, spread) { for (let i = 0; i < n; i++) { const a = rr(0, TAU), v = rr(0.3, 1) * spread; puff(x, y, Math.cos(a) * v, Math.sin(a) * v - spread * 0.3, r * rr(0.6, 1.3)); } }
function stepParts(dt) {
  const g = G();
  for (const p of parts) {
    p.age += dt;
    const x0 = p.x, y0 = p.y;
    if (p.k === 0) { p.vx += (wind.x * 0.5 - p.vx) * Math.min(1, dt * 2.2); p.vy += 50 * U * dt; p.vy *= 1 - dt * 1.6; }
    else if (p.k === 5) { p.vy *= 1 - dt * 2; }
    else { p.vy += g * (p.k === 4 ? 0.8 : 1) * dt; p.vx *= 1 - 0.5 * dt; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.rot !== undefined && p.vr) p.rot += p.vr * dt;
    if (p.k === 0 || p.k === 5 || p.landed) continue;
    if (p.y > GROUND + 30 * U || p.x < -30 || p.x > W + 30) { p.age = p.life; continue; }
    const s = landing(p.x, y0, p.y);
    if (!s) continue;
    if (p.k === 1) { if (p.stick) deposit(s, clamp(p.x, s.x0, s.x1 - 0.1), p.area); else burst(p.x, p.y, 2, 2 * U, 30 * U); burst(p.x, topAt(s, p.x), 1, p.r * 1.2, 25 * U); p.age = p.life; }
    else if (p.k === 2) { puff(p.x, topAt(s, p.x), rr(-12, 12) * U, -20 * U, 1.2 * U, 0.35); p.age = p.life; }
    else if (p.k === 3) { burst(p.x, topAt(s, p.x), 3, 1.4 * U, 40 * U); p.age = p.life; }
    else if (p.k === 4) { p.landed = true; p.y = topAt(s, p.x) - 3 * U; p.vx = p.vy = p.vr = 0; p.life = p.age + 2.5; }
  }
  parts = parts.filter(p => p.age < p.life);
}
function stepIcicles(dt) {
  for (const c of caps) {
    const avg = c.n ? (c.h[1] + c.h[c.n >> 1] + c.h[c.n - 2]) / 3 : 0;
    for (const k of c.icicles) {
      if (!P.icicles) { if (k.len > 0) { k.len = 0; c.dirty = true; } continue; }
      if (avg > 2.5 * U && k.len < k.max) k.len = Math.min(k.max, k.len + k.max / 420 * dt * (0.5 + P.accum * 0.5));
      if (k.len > 3 * U && (k.drip -= dt) <= 0) { k.drip = rr(6, 24); if (parts.length < 900) parts.push({ k: 2, x: k.x, y: c.base + k.len, vx: 0, vy: 0, life: 4, age: 0, r: 1 }); }
      const d = Math.round(k.len * 2 / U);
      if (d !== k.drawn) { k.drawn = d; c.dirty = true; }
    }
  }
}
function snapIcicles(c, x, r) {
  for (const k of c.icicles) if (k.len > 2 * U && Math.abs(k.x - x) < r) { shard(k.x, c.base + k.len * 0.5, k.len); k.len = 0; c.dirty = c.urgent = true; }
}

/* ---------------------------------------------------------------- Play: sweeping, carving, snowballs, snowmen */

function newBall(x, y, r) { const b = { id: 'b' + ballId++, x, y, r, vx: 0, vy: 0, held: false, on: null, up: null, ground: null, rot: rr(0, TAU), born: T }; balls.push(b); return b; }
function dropStack(b) { if (b.up) { b.up.on = null; b.up = null; } if (b.on) { b.on.up = null; b.on = null; } }
// The resting height of a ball's center at x: on the taskbar drift, or on a cap below it
function support(x, r, y) {
  let best = GROUND - hAt(ground, x) - r * 0.9, bs = ground;
  for (const d of [-0.5, 0.5]) { const v = GROUND - hAt(ground, x + d * r) - r * 0.87; if (v < best) best = v; }
  for (const c of capsNear(x, r * 0.3)) {
    if (y > c.base - r * 0.3) continue;
    let cy = Infinity;
    for (const d of [-0.5, 0, 0.5]) { const xx = x + d * r; if (xx < c.x0 || xx >= c.x1) continue; const v = c.base - hAt(c, xx) - r * (d ? 0.87 : 0.92); if (v < cy) cy = v; }
    if (cy < best && cy >= y - r * 0.7) { best = cy; bs = c; }
  }
  return [best, bs];
}
// Where the cursor touches snow: on a pile or just above it
function snowAt(x, y) {
  for (const c of capsNear(x, 0)) if (x >= c.x0 && x < c.x1 && hAt(c, x) > 1.2 * U && y > topAt(c, x) - 12 * U && y < c.base + 4 * U) return c;
  if (hAt(ground, x) > 1.5 * U && y > topAt(ground, x) - 14 * U) return ground;
  return null;
}
function pointer(on, x, y, down) {
  if (!P.cursor) { cur.on = cur.down = false; cur.held = null; return; }
  if (!Number.isFinite(x) || !Number.isFinite(y)) { x = cur.x; y = cur.y; on = false; }
  const now = performance.now() / 1000;
  if ((on || down) && (cur.on || cur.down)) cur.queue.push([cur.x, cur.y, x, y, Math.max(0.016, now - cur.t), down]);
  if (on || down) { cur.hist.push([now, x, y]); while (cur.hist.length && now - cur.hist[0][0] > 0.25) cur.hist.shift(); }
  const wasDown = cur.down;
  cur.on = on; cur.x = x; cur.y = y; cur.t = now; cur.down = down;
  if (down && !wasDown) cur.queue.push(['press', x, y]);
  if (!down && wasDown) cur.queue.push(['release']);
}
function press(x, y) {
  cur.knock = false;
  for (let i = balls.length - 1; i >= 0; i--) {                // Pick up a ball
    const b = balls[i];
    if (Math.hypot(x - b.x, y - b.y) < b.r + 6 * U) { dropStack(b); b.held = true; b.vx = b.vy = 0; cur.held = b; return; }
  }
  if (snowmen.some(m => manHit(m, x, y))) { cur.knock = true; return; }
  const s = snowAt(x, y);
  if (!s) return;
  const r = 5 * U, b = newBall(x, Math.min(y, topAt(s, x) - r * 0.4), r);   // Scoop a handful and start rolling
  scoop(s, x, Math.PI * r * r * 0.8, 8 * U);
  b.held = true; cur.held = b;
  burst(x, topAt(s, x), 3, 2 * U, 40 * U);
  limitBalls();
}
function release() {
  const b = cur.held;
  cur.held = null; cur.knock = false; cur.carve = null;
  if (!b || !balls.includes(b)) return;
  b.held = false;
  const h = cur.hist, now = performance.now() / 1000;
  let vx = 0, vy = 0;
  const recent = h.filter(e => now - e[0] < 0.14);
  if (recent.length > 1) { const a = recent[0], z = recent[recent.length - 1], dt = z[0] - a[0]; if (dt > 0.02) { vx = (z[1] - a[1]) / dt; vy = (z[2] - a[2]) / dt; } }
  const v = Math.hypot(vx, vy), cap = 1700 * U;
  if (v > cap) { vx *= cap / v; vy *= cap / v; }
  b.vx = vx * 0.75; b.vy = vy * 0.75; b.thrown = v > 300 * U;
  if (b.r < 4.5 * U) crumble(b);
}
function crumble(b) {
  balls.splice(balls.indexOf(b), 1);
  dropStack(b);
  const a = Math.PI * b.r * b.r;
  for (let i = 0; i < 5; i++) chunk(b.x + rr(-b.r, b.r) * 0.6, b.y + rr(-b.r, b.r) * 0.6, a / 5, b.vx * 0.3 + rr(-50, 50) * U, b.vy * 0.3 - rr(20, 120) * U);
  burst(b.x, b.y, 6, b.r * 0.4, 70 * U);
}
function limitBalls() {
  while (balls.length > 8) { const old = balls.find(b => !b.held && !b.up); if (!old) break; crumble(old); }
}
// Brushing the cursor through snow: caps are swept clean, taskbar snow takes carved marks, hard flicks throw it about
function sweep(x0, y0, x1, y1, dt, down) {
  const len = Math.hypot(x1 - x0, y1 - y0), speed = len / dt, vx = (x1 - x0) / dt, vy = (y1 - y0) / dt;
  for (const m of snowmen.slice()) if ((down || speed > 1400 * U) && segHitsMan(m, x0, y0, x1, y1)) knock(m, vx * 0.4);
  for (const b of birds) if (Math.hypot(b.x - x1, b.y - y1) < 70 * U) startle(b);
  if (cur.held || speed < 60 * U) return;
  const steps = Math.max(1, Math.ceil(len / (4 * U)));
  for (let s = 1; s <= steps; s++) {
    const x = lerp(x0, x1, s / steps), y = lerp(y0, y1, s / steps), R = (9 + Math.min(speed, 1500 * U) / (160 * U)) * U;
    for (const c of capsNear(x, R)) {
      if (y < topAt(c, x) - 6 * U || y > c.base + 6 * U) continue;
      let got = 0;
      for (let i = Math.max(0, Math.floor((x - R - c.x0) / c.dx)); i < Math.min(c.n, Math.ceil((x + R - c.x0) / c.dx)); i++) {
        const k = 1 - Math.abs(c.x0 + (i + 0.5) * c.dx - x) / R;
        if (k <= 0) continue;
        const t = Math.min(c.h[i], (0.5 + speed / (280 * U)) * k * U);
        c.h[i] -= t; got += t * c.dx;
      }
      snapIcicles(c, x, R * 0.6);
      if (got > 0.4) {
        c.dirty = c.urgent = true;
        const n = Math.min(4, Math.ceil(got / (8 * U)));
        for (let j = 0; j < n; j++) chunk(x + rr(-3, 3) * U, topAt(c, x) - 2 * U, got * 0.7 / n, vx * 0.3 + rr(-40, 40) * U, Math.min(0, vy * 0.2) - rr(60, 200) * U);
        burst(x, topAt(c, x) - 2 * U, 2 + n, 2.2 * U, 50 * U + speed * 0.05);
      }
    }
    const gt = topAt(ground, x);
    if (y > gt - 5 * U && y < GROUND + 2 && hAt(ground, x) > 1) carve(x, y, speed, vx, vy);
  }
}
// Marks in the taskbar drift. New snow fills them in again.
function carve(x, y, speed, vx, vy) {
  const R = 6 * U, depth = Math.min(3.2 * U, 0.8 * U + speed / (600 * U) * U), g = ground;
  for (let i = Math.max(0, Math.floor((x - R) / g.dx)); i < Math.min(g.n, Math.ceil((x + R) / g.dx)); i++) {
    const k = 1 - Math.abs((i + 0.5) * g.dx - x) / R;
    if (k > 0) g.h[i] = Math.max(0, g.h[i] - depth * k * 0.35);
  }
  g.dirty = true;
  if (T - g.painted > 0.12) g.urgent = true;
  const now = T;
  if (!cur.carve || now - cur.carve.t > 0.35) { cur.carve = { pts: [], t: now, born: now }; marks.push(cur.carve); if (marks.length > 40) marks.shift(); }
  const m = cur.carve, dy = clamp(GROUND - y, 2 * U, Math.max(2 * U, hAt(g, x) - 1.5 * U));
  const last = m.pts[m.pts.length - 1];
  if (!last || Math.hypot(last[0] - x, last[1] - dy) > 3 * U) m.pts.push([x, dy]);
  m.t = now;
  if (Math.random() < 0.35) puff(x, GROUND - hAt(g, x), vx * 0.15 + rr(-20, 20) * U, -rr(20, 70) * U, rr(1.4, 2.6) * U);
  if (speed > 1600 * U && Math.random() < 0.4) chunk(x, GROUND - hAt(g, x) - 2, 10 * U, vx * 0.35, -rr(100, 260) * U);
}
function stepHeld(dt) {
  const b = cur.held;
  if (!b) return;
  if (!balls.includes(b)) { cur.held = null; return; }
  const px = b.x, py = b.y;
  b.x += (cur.x - b.x) * Math.min(1, dt * 16);
  b.y += (cur.y - b.y) * Math.min(1, dt * 16);
  b.x = clamp(b.x, b.r, W - b.r);
  b.y = Math.min(b.y, GROUND - b.r * 0.85);
  for (const c of capsNear(b.x, 0)) if (py <= c.base - b.r * 0.6 && b.y > c.base - b.r && cur.y < c.base + b.r * 1.5) b.y = c.base - b.r;   // Rests on an icon top while the cursor is just below it
  let got = 0;
  for (const s of [ground, ...capsNear(b.x, b.r)]) {
    for (let i = Math.max(0, Math.floor((b.x - b.r - s.x0) / s.dx)); i < Math.min(s.n, Math.ceil((b.x + b.r - s.x0) / s.dx)); i++) {
      const xc = s.x0 + (i + 0.5) * s.dx, d = xc - b.x;
      if (Math.abs(d) >= b.r || s.base < b.y - b.r) continue;
      const bottom = b.y + Math.sqrt(b.r * b.r - d * d), top = s.base - s.h[i];
      if (bottom <= top) continue;
      const t = Math.min(s.h[i], bottom - top);
      s.h[i] -= t; got += t * s.dx;
    }
    if (got) s.dirty = s.urgent = true;
  }
  if (got > 0) {
    b.r = Math.min(36 * U, Math.sqrt(b.r * b.r + got * 0.5 / Math.PI));   // Half of what it rolls over is packed down, not picked up
    if (Math.random() < 0.3) puff(b.x - Math.sign(b.x - px) * b.r * 0.7, b.y + b.r * 0.7, rr(-20, 20) * U, -rr(10, 40) * U, rr(1.5, 3) * U);
  }
  b.rot += (b.x - px) / b.r;
  b.vx = (b.x - px) / dt; b.vy = (b.y - py) / dt;
}
function stepBalls(dt) {
  const g = G();
  for (let i = balls.length - 1; i >= 0; i--) if (!Number.isFinite(balls[i].x + balls[i].y + balls[i].r)) { const b = balls.splice(i, 1)[0]; dropStack(b); if (cur.held === b) cur.held = null; }   // Never keep a broken ball
  for (const b of balls) {
    if (b.held) continue;
    if (b.on) {                                                  // Sitting on another ball
      const l = b.on;
      if (!balls.includes(l)) { b.on = null; continue; }
      b.x += (l.x - b.x) * Math.min(1, dt * 10); b.y = l.y - l.r * 0.86 - b.r * 0.86; b.vx = b.vy = 0;
      continue;
    }
    const py = b.y;
    b.vy += g * dt; b.vx *= 1 - 0.25 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.4; }
    if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.4; }
    const [rest, s] = support(b.x, b.r, py);
    if (b.y >= rest) {
      b.y = rest;
      if (b.vy > 220 * U) { b.vy *= -0.28; burst(b.x, b.y + b.r * 0.8, 3, 2 * U, 40 * U); }
      else b.vy = 0;
      b.ground = s; b.thrown = false;
      const l = topAt(s, b.x - b.r * 0.6), r = topAt(s, b.x + b.r * 0.6), slope = (r - l) / (1.2 * b.r);
      b.vx += slope * g * 0.45 * dt; b.vx *= 1 - 3 * dt;
      if (Math.abs(b.vx) < 4 * U && Math.abs(slope) < 0.1) b.vx = 0;
    } else b.ground = null;
    b.rot += b.vx * dt / b.r;
    if (Math.hypot(b.vx, b.vy) > 380 * U && !b.ground) {          // A thrown ball bursts on an icon and knocks some of its snow loose
      const ic = icons.find(i => b.x + b.r * 0.6 > i.x && b.x - b.r * 0.6 < i.x + i.w && b.y + b.r * 0.6 > i.y && b.y - b.r * 0.6 < i.y + i.h);
      if (ic) { splat(b, ic); continue; }
      const m = snowmen.find(m => manHit(m, b.x, b.y, b.r * 0.6));
      if (m) { m.kick = 0.25 * Math.sign(b.vx || 1); burst(b.x, b.y, 12, 2.4 * U, 140 * U); balls.splice(balls.indexOf(b), 1); continue; }
    }
  }
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    const a = balls[i], b = balls[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
    if (d >= a.r + b.r - 1 || a.on === b || b.on === a) continue;
    const up = a.y < b.y ? a : b, low = up === a ? b : a;
    if (!up.held && !low.held && !low.up && !up.up && !up.on && (low.ground || low.on) && Math.abs(up.x - low.x) < low.r * 0.75 && up.y < low.y - low.r * 0.25 && up.vy >= -30 * U && depth(low) < 3) { stackOn(up, low); return; }
    const nx = dx / d, ny = dy / d, o = a.r + b.r - d;
    const wa = a.held || a.on ? 0 : b.held || b.on ? 1 : 0.5, wb = 1 - wa;
    a.x -= nx * o * wa; a.y -= ny * o * wa; b.x += nx * o * wb; b.y += ny * o * wb;
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rv < 0) { a.vx += nx * rv * 0.6 * (wa ? 1 : 0); a.vy += ny * rv * 0.6 * (wa ? 1 : 0); b.vx -= nx * rv * 0.6 * (wb ? 1 : 0); b.vy -= ny * rv * 0.6 * (wb ? 1 : 0); }
  }
}
const depth = b => 1 + (b.on ? depth(b.on) : 0);
function stackOn(up, low) {
  up.on = low; low.up = up; up.vx = up.vy = 0;
  burst(up.x, up.y + up.r * 0.8, 4, 1.8 * U, 40 * U);
  if (low.on && !low.on.on) {                                    // Three high: a snowman, if each ball is smaller than the one below
    const bottom = low.on;
    if (bottom.r > low.r * 1.04 && low.r > up.r * 1.04) makeSnowman(bottom, low, up);
    else { up.on = null; low.up = null; up.vx = (Math.random() < 0.5 ? -1 : 1) * 90 * U; up.vy = -140 * U; }
  }
}
function splat(b, ic) {
  balls.splice(balls.indexOf(b), 1);
  dropStack(b);
  burst(b.x, b.y, 16, b.r * 0.35 + 1.5 * U, 160 * U);
  const c = caps.find(c => c.ic === ic);
  if (c) {
    for (let i = 0; i < c.n; i += 2) { const t = c.h[i] * 0.5; if (t > 0.3) { c.h[i] -= t; if (i + 1 < c.n) c.h[i + 1] *= 0.5; chunk(c.x0 + i * c.dx, c.base - c.h[i], t * c.dx * 2, rr(-50, 50) * U + b.vx * 0.1, -rr(40, 140) * U); } }
    snapIcicles(c, (c.x0 + c.x1) / 2, 99);
    c.dirty = c.urgent = true;
  }
}

/* ---------------------------------------------------------------- The frame */

function step(dt) {
  T += dt;
  if (T > nextPal) {                                             // The sky moves on with the clock; repaint only when it looks different
    nextPal = T + 20;
    const p = lookNow();
    if (!pal || p.tag !== pal.tag) { pal = p; tintCache.clear(); sky = null; everything = true; }
  }
  if (T > nextTB) { nextTB = T + 10; if (taskbarH() !== TB) layout(true); }
  stepWind(dt);
  stepFlakes(dt);
  if (!warming || T % 0.2 < dt) accumulate(warming ? 0.2 : dt);
  for (const q of cur.queue) {
    if (q[0] === 'press') press(q[1], q[2]);
    else if (q[0] === 'release') release();
    else sweep(q[0], q[1], q[2], q[3], q[4], q[5]);
  }
  cur.queue = [];
  stepHeld(dt);
  stepBalls(dt);
  stepSnowmen(dt);
  stepParts(dt);
  stepIcicles(dt);
  stepLife(dt);
  if (clearing && T > clearing) clearing = 0;
  relax(ground); relax(bank);
  for (const c of caps) relax(c);
  if (T % 5 < dt && peakOf(bank) > 0.3) { for (let i = 0; i < bank.n; i++) bank.h[i] *= 1 - 5 / 2400; bank.dirty = true; }   // Plowed heaps settle slowly
  for (const f of fogs) { f.x += f.v * dt; if (f.x > W + f.w) f.x = -f.w; if (f.x < -f.w) f.x = W + f.w; }
  if (cabin && T > nextSmoke) { nextSmoke = T + rr(0.5, 0.9); smoke.push({ x: cabin.x + 15 * cabin.s, y: cabin.y - 42 * cabin.s, r: 2.5 * U, age: 0, life: rr(4, 6) }); }
  for (const s of smoke) { s.age += dt; s.y -= 12 * U * dt; s.x += (wind.x * 0.25 + 3 * U) * dt; s.r += 2.2 * U * dt; }
  smoke = smoke.filter(s => s.age < s.life);
  if (pal.night > 0.6 && !shooting && T > nextShoot) {
    nextShoot = T + rr(35, 110);
    if (nextShoot > 0 && T > 5) { const a = rr(0.25, 0.5), dir = Math.random() < 0.5 ? -1 : 1; shooting = { x: rr(0.15, 0.85) * W, y: rr(0.05, 0.3) * GROUND, vx: Math.cos(a) * 700 * U * dir, vy: Math.sin(a) * 700 * U, t: 0, d: 0.8 }; }
  }
  if (shooting && (shooting.t += dt) > shooting.d) shooting = null;
  for (const m of marks) if (T - m.t > 40) m.dead = true;
  marks = marks.filter(m => !m.dead);
  tracks = tracks.filter(t => T - t.t < 200);
}
function warm(secs) { warming = true; for (let t = 0; t < secs; t += 1 / 20) step(1 / 20); warming = false; parts = parts.filter(p => p.k !== 5); }
function busy() {
  return P.snow > 0 || parts.length || plows.length || birds.length || critters.length || cur.held || shooting || crystals.length ||
    balls.some(b => !b.on && (b.vx || b.vy || !b.ground));
}

/* ---------------------------------------------------------------- Drawing */

let dot = null, crystalArt = [];
function sprites() {
  dot = layerOf(32, 32);
  const d = dot.getContext('2d'), f = d.createRadialGradient(16, 16, 0, 16, 16, 16);
  f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.45, 'rgba(255,255,255,.75)'); f.addColorStop(1, 'rgba(255,255,255,0)');
  d.fillStyle = f; d.fillRect(0, 0, 32, 32);
  crystalArt = [0, 1, 2].map(v => {
    const c = layerOf(64, 64), g = c.getContext('2d');
    g.translate(32, 32); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineCap = 'round';
    g.shadowColor = 'rgba(190,215,255,.9)'; g.shadowBlur = 3;
    for (let a = 0; a < 6; a++) {
      g.save(); g.rotate(a * TAU / 6);
      g.lineWidth = 2.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -27); g.stroke();
      g.lineWidth = 1.6;
      const br = [[-9, 7 + v * 2], [-16, 6 - v], [-22, 4]];
      for (const [y, l] of br) { g.beginPath(); g.moveTo(0, y); g.lineTo(-l, y - l * 0.9); g.moveTo(0, y); g.lineTo(l, y - l * 0.9); g.stroke(); }
      if (v === 1) { g.beginPath(); g.moveTo(-4, -12); g.lineTo(0, -15); g.lineTo(4, -12); g.stroke(); }
      g.restore();
    }
    g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(0, 0, 3.4, 0, TAU); g.fill();
    return c;
  });
}
function paintPile(g, s) {
  const peak = peakOf(s);
  if (s.kind === 'cap') paintIcicles(g, s);
  if (peak < 0.35) return;
  const base = s.base, ov = s.kind === 'cap' ? Math.min(3.2 * U, peak * 0.4) : 0, bank = s.kind === 'bank';
  g.beginPath();
  g.moveTo(s.x0 - ov, base + (s.kind === 'cap' ? 0.6 : 3));
  let px = s.x0 + s.dx * 0.5, py = base - s.h[0];
  g.quadraticCurveTo(s.x0 - ov, py, px, py);
  for (let i = 1; i < s.n; i++) {
    const x = s.x0 + (i + 0.5) * s.dx, y = base - s.h[i];
    g.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
    px = x; py = y;
  }
  g.quadraticCurveTo(s.x1 + ov, py, s.x1 + ov, base + (s.kind === 'cap' ? 0.6 : 3));
  g.closePath();
  const f = g.createLinearGradient(0, base - peak, 0, base);
  const light = bank ? mixc(pal.light, pal.shade, 0.25) : pal.light, mid = bank ? mixc(pal.snow, pal.shade, 0.35) : pal.snow, low = bank ? mixc(pal.shade, pal.ink, 0.2) : pal.shade;
  f.addColorStop(0, css(light)); f.addColorStop(Math.min(0.6, 5 * U / Math.max(peak, 1)), css(mid)); f.addColorStop(1, css(low));
  g.fillStyle = f; g.fill();
  g.strokeStyle = css(pal.ink, s.kind === 'cap' ? 0.4 : 0.3); g.lineWidth = Math.max(0.6, 0.8 * U); g.stroke();
  if (s.kind === 'ground') {                                      // A bright rim along the top of the drift
    g.save(); g.clip(); g.strokeStyle = css([255, 255, 255], 0.55 + 0.25 * pal.night); g.lineWidth = 2.2 * U; g.translate(0, 1.2 * U); g.stroke(); g.restore();
  }
  if (s.kind === 'ground') { paintMarks(g, s); paintTracks(g); }
}
function paintIcicles(g, c) {
  for (const k of c.icicles) {
    if (k.len < 0.8 * U) continue;
    const y = c.base - 0.4, f = g.createLinearGradient(k.x - k.w, 0, k.x + k.w, 0);
    f.addColorStop(0, 'rgba(200,225,250,.55)'); f.addColorStop(0.45, 'rgba(250,253,255,.95)'); f.addColorStop(1, 'rgba(160,195,235,.6)');
    g.fillStyle = f;
    g.beginPath(); g.moveTo(k.x - k.w / 2, y); g.lineTo(k.x + k.w / 2, y); g.quadraticCurveTo(k.x + k.w * 0.15, y + k.len * 0.6, k.x + 0.2, y + k.len); g.quadraticCurveTo(k.x - k.w * 0.25, y + k.len * 0.5, k.x - k.w / 2, y); g.fill();
  }
}
function paintMarks(g, s) {
  for (const m of marks) {
    const a = clamp(1 - (T - m.t) / 40, 0, 1) * 0.55;
    if (a < 0.02) continue;
    if (m.kind === 'print') {
      g.fillStyle = css(pal.ink, a);
      const y = GROUND - hAt(s, m.x) + 1.4 * U;
      g.beginPath(); g.ellipse(m.x, y, 1.9 * U, 0.9 * U, 0, 0, TAU); g.fill();
      continue;
    }
    if (m.pts.length < 2) continue;
    g.strokeStyle = css(pal.ink, a); g.lineWidth = 1.6 * U; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    m.pts.forEach(([x, dy], i) => { const y = GROUND - Math.min(dy, Math.max(1.5 * U, hAt(s, x) - 1.2 * U)); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.stroke();
  }
}
function paintTracks(g) {
  for (const t of tracks) {
    const a = clamp(1 - (T - t.t) / 200, 0, 1) * 0.5;
    if (a < 0.02) continue;
    g.fillStyle = css(pal.ink, a);
    for (let x = Math.min(t.x0, t.x1); x < Math.max(t.x0, t.x1); x += 5 * U) {
      const h = hAt(ground, x);
      if (h > 3.5 * U) continue;
      g.fillRect(x, GROUND - h - 0.4 * U, 2.6 * U, 1.1 * U);
    }
  }
}
// Repaint the still layer inside a box (CSS px): backdrop, then every pile that reaches into it
function paintBox(b) {
  const g = still.getContext('2d');
  const x = clamp(Math.floor(b[0] * sx) - 1, 0, still.width), y = clamp(Math.floor(b[1] * sy) - 1, 0, still.height);
  const w = clamp(Math.ceil(b[2] * sx) + 1, 0, still.width) - x, h = clamp(Math.ceil(b[3] * sy) + 1, 0, still.height) - y;
  if (w <= 0 || h <= 0) return;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.drawImage(sky, x, y, w, h, x, y, w, h);
  g.setTransform(sx, 0, 0, sy, 0, 0);
  const l = x / sx, t = y / sy, r = (x + w) / sx, d = (y + h) / sy;
  if (ground.box[1] < d && ground.box[3] > t) { paintPile(g, bank); paintPile(g, ground); }
  for (const c of caps) if (c.box[0] < r && c.box[2] > l && c.box[1] < d && c.box[3] > t) paintPile(g, c);
  g.restore();
}
function freshStill() {
  if (!sky || sky.width !== cv.width || sky.height !== cv.height) {
    if (!pal) pal = lookNow();
    sky = layerOf(cv.width, cv.height);
    const g = sky.getContext('2d');
    g.setTransform(sx, 0, 0, sy, 0, 0);
    paintSky(g);
    everything = true;
  }
  if (!still || still.width !== cv.width || still.height !== cv.height) { still = layerOf(cv.width, cv.height); everything = true; }
  if (everything) {
    everything = false;
    paintBox([0, 0, W, H]);
    for (const s of [ground, bank, ...caps]) { s.dirty = s.urgent = false; s.painted = T; }
    return;
  }
  const boxes = [];
  for (const s of [ground, bank, ...caps]) {
    if (!s.dirty) continue;
    if (!s.urgent && T - s.painted < (s.kind === 'cap' ? 0.4 : 0.3)) continue;
    s.dirty = s.urgent = false; s.painted = T;
    if (s === bank) { ground.dirty = false; ground.painted = T; }
    if (s === ground) { bank.dirty = false; bank.painted = T; }
    if (!boxes.includes(s.box)) boxes.push(s.box);
  }
  for (const b of boxes) paintBox(b);
}
function paintFlakes(g, layer) {
  g.globalAlpha = LAYERS[layer].a * (PREVIEW ? 1 : 0.95);
  const L = LAYERS[layer];
  for (const f of flakes) if (f.L === L) g.drawImage(dot, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
  g.globalAlpha = 1;
}
function paintAmbient(g) {
  if (pal.night > 0.05) {
    for (const s of twinkles) {
      const k = 0.5 + 0.5 * Math.sin(T * s.f + s.ph), a = pal.night * (0.25 + 0.75 * k * k * k), r = s.s * U * (PREVIEW ? 1.4 : 1);
      g.globalAlpha = a; g.drawImage(dot, s.x - r * 1.6, s.y - r * 1.6, r * 3.2, r * 3.2);
      if (s.s > 1.8 && k > 0.8) { g.fillStyle = 'rgba(235,242,255,' + (a * 0.6).toFixed(3) + ')'; g.fillRect(s.x - r * 3, s.y - 0.3 * U, r * 6, 0.6 * U); g.fillRect(s.x - 0.3 * U, s.y - r * 3, 0.6 * U, r * 6); }
    }
    g.globalAlpha = 1;
  }
  if (shooting) {
    const s = shooting, k = s.t / s.d, x = s.x + s.vx * s.t, y = s.y + s.vy * s.t, tail = 90 * U;
    const l = Math.hypot(s.vx, s.vy), tx = x - s.vx / l * tail, ty = y - s.vy / l * tail, f = g.createLinearGradient(tx, ty, x, y);
    const a = Math.sin(k * Math.PI) * pal.night;
    f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(1, 'rgba(255,255,255,' + (0.85 * a).toFixed(3) + ')');
    g.strokeStyle = f; g.lineWidth = 1.4 * U; g.lineCap = 'round'; g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke();
  }
  for (const f of fogs) {                                        // Soft fog drifting along the hills
    const a = (0.1 + 0.12 * pal.warm + 0.05 * pal.night) * f.a;
    g.save(); g.translate(f.x, f.y); g.scale(1, 0.18);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, f.w / 2);
    r.addColorStop(0, css(pal.fog, a)); r.addColorStop(1, css(pal.fog, 0));
    g.fillStyle = r; g.fillRect(-f.w / 2, -f.w / 2, f.w, f.w);
    g.restore();
  }
  const sc = mixc(pal.fog, [235, 235, 240], 0.4);
  for (const s of smoke) { const a = Math.sin(s.age / s.life * Math.PI) * 0.3; g.fillStyle = css(sc, a); g.beginPath(); g.arc(s.x, s.y, s.r, 0, TAU); g.fill(); }
}
function paintBall(g, b) {
  g.fillStyle = css(pal.ink, 0.22);                              // Contact shadow
  if (b.ground) { g.beginPath(); g.ellipse(b.x, b.y + b.r * 0.9, b.r * 0.8, b.r * 0.16, 0, 0, TAU); g.fill(); }
  const f = g.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.1, b.x, b.y, b.r);
  f.addColorStop(0, css(pal.light)); f.addColorStop(0.65, css(pal.snow)); f.addColorStop(1, css(pal.shade));
  g.fillStyle = f; g.beginPath(); g.arc(b.x, b.y, b.r, 0, TAU); g.fill();
  g.strokeStyle = css(pal.ink, 0.35); g.lineWidth = Math.max(0.6, 0.8 * U); g.stroke();
  g.strokeStyle = css(pal.shade, 0.7); g.lineWidth = Math.max(0.6, b.r * 0.06);   // Lumps that turn as it rolls
  for (let i = 0; i < 4; i++) {
    const a = b.rot + i * 1.7, rr2 = b.r * (0.45 + 0.12 * (i % 2));
    g.beginPath(); g.arc(b.x + Math.cos(a) * rr2, b.y + Math.sin(a) * rr2, b.r * 0.18, a + 0.6, a + 2.2); g.stroke();
  }
}
function paintParts(g) {
  const pc = css(pal.light);
  for (const p of parts) {
    const k = p.age / p.life;
    if (p.k === 0) { g.globalAlpha = (1 - k) * 0.8; g.drawImage(dot, p.x - p.r * 1.4, p.y - p.r * 1.4, p.r * 2.8, p.r * 2.8); }
    else if (p.k === 1) { g.globalAlpha = 1; g.fillStyle = pc; g.beginPath(); g.arc(p.x, p.y, p.r, 0, TAU); g.fill(); g.fillStyle = css(pal.shade, 0.6); g.beginPath(); g.arc(p.x + p.r * 0.2, p.y + p.r * 0.3, p.r * 0.6, 0, TAU); g.fill(); }
    else if (p.k === 2) { g.globalAlpha = 0.85; g.fillStyle = 'rgba(205,228,255,1)'; g.beginPath(); g.ellipse(p.x, p.y, 0.9 * U, 1.6 * U, 0, 0, TAU); g.fill(); }
    else if (p.k === 3) { g.globalAlpha = 0.9; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = 'rgba(225,240,255,1)'; g.beginPath(); g.moveTo(-1.2 * U, -p.len / 2); g.lineTo(1.2 * U, -p.len / 2); g.lineTo(0, p.len / 2); g.fill(); g.restore(); }
    else if (p.k === 4) { g.globalAlpha = p.landed ? clamp((p.life - p.age) / 1.2, 0, 1) : 1; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); paintHat(g, p.hat, p.r, p.col); g.restore(); }
    else if (p.k === 5) {
      g.globalAlpha = clamp(Math.min(p.age * 8, (p.life - p.age) * 4), 0, 1);
      const s = U * (PREVIEW ? 1.4 : 1);
      g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.ellipse(p.x, p.y, 15 * s, 7.5 * s, 0, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(p.x - 3 * s, p.y + 6 * s); g.lineTo(p.x - 7 * s, p.y + 11 * s); g.lineTo(p.x + 2 * s, p.y + 6.5 * s); g.fill();
      g.fillStyle = '#2b3550'; g.font = '600 ' + (8.5 * s).toFixed(1) + 'px Segoe UI, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('beep!', p.x, p.y + 0.4 * s);
    }
  }
  g.globalAlpha = 1;
}
function draw() {                                        // share.js wraps this while it records
  const g = cv.getContext('2d');
  sx = cv.width / W; sy = cv.height / H;                 // CSS px to real backing pixels; W and H may be fractional
  if (!pal) pal = lookNow();
  freshStill();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(still, 0, 0);
  g.setTransform(sx, 0, 0, sy, 0, 0);
  paintAmbient(g);
  paintFlakes(g, 0);
  for (const c of critters) paintCritter(g, c);
  for (const m of snowmen) paintSnowman(g, m);
  for (const b of balls) paintBall(g, b);
  for (const p of plows) paintPlow(g, p);
  for (const b of birds) paintBird(g, b);
  paintParts(g);
  paintFlakes(g, 1);
  for (const c of crystals) { g.save(); g.translate(c.x, c.y); g.rotate(c.rot); g.globalAlpha = 0.95; g.drawImage(crystalArt[c.n], -c.r, -c.r, c.r * 2, c.r * 2); g.restore(); }
  paintFlakes(g, 2);
  if (!WALL && TB > 0) {                                 // The plain page and the preview get a stand-in taskbar, so the drifts have something to sit on
    g.fillStyle = 'rgba(24,28,40,.92)'; g.fillRect(0, GROUND, W, TB);
    g.fillStyle = 'rgba(255,255,255,.18)';
    for (let i = -2; i <= 2; i++) g.fillRect(W / 2 + i * TB * 0.9 - TB * 0.25, GROUND + TB * 0.25, TB * 0.5, TB * 0.5);
  }
  g.miterLimit = SENTINEL;
  lastDraw = performance.now();
}
function frame(now) {
  requestAnimationFrame(frame);
  if (!started) return;
  if (paused) {                                          // Resident wallpaper: no work while paused. An icon or setting change still lands in one frame.
    lastT = 0;
    if (dirty) { dirty = false; draw(); }
    return;
  }
  if (P.cap30 && lastT && now - lastT < 31) return;
  const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 1 / 30;
  lastT = now;
  frameN++;
  step(dt);
  if (dirty || busy() || now - lastDraw > 95 || cv.getContext('2d').miterLimit !== SENTINEL) { dirty = false; draw(); }   // A quiet scene (no snowfall, nothing moving) draws ten times a second for the twinkles
}

/* ---------------------------------------------------------------- Host bridge */

function resize() {
  const scale = PREVIEW ? 0.45 : Math.min(devicePixelRatio || 1, P.quality);
  const box = cv.getBoundingClientRect();
  W = box.width || innerWidth;
  H = box.height || innerHeight;
  if (W < 2 || H < 2) { W = Math.max(W, 2); H = Math.max(H, 2); }
  cv.width = Math.round(W * scale);
  cv.height = Math.round(H * scale);
  cv._scale = scale;
  sky = null;
  layout(true);
  dirty = true;
}
function drawGhosts() {
  document.getElementById('ghosts').innerHTML = icons.map(ic => '<div class="ghost" style="left:' + ic.x + 'px;top:' + ic.y + 'px;width:' + ic.w + 'px;height:' + ic.h + 'px"><i></i><b></b></div>').join('');
}
function clampParam(key, value) {
  const spec = SLIDERS.find(s => s.key === key);
  if (!spec || typeof value !== 'number' || !isFinite(value)) return;
  P[key] = Math.min(spec.max, Math.max(spec.min, value));
}
// Each new press of Clear all snow changes the counter. Its first value (and a reset to 0) does nothing.
function applySettings(v) {
  if (!v) return;
  let plan = false;
  if (typeof v.seed === 'number' && (v.seed | 0) !== seed) { seed = v.seed | 0; plan = true; sky = null; }
  for (const s of SLIDERS) {
    const n = v[s.key];
    if (typeof n !== 'number' || !isFinite(n) || n === P[s.key]) continue;
    const was = P[s.key];
    clampParam(s.key, n);
    dirty = true;
    if (s.key === 'sweep') { if (gotSettings && P.sweep !== 0 && P.sweep !== was) clearAll(); continue; }
    if (s.key === 'drift' || s.key === 'sigma') plan = true;
    if (s.key === 'time') { nextPal = T + 20; pal = lookNow(); tintCache.clear(); sky = null; }
    if (s.key === 'cursor') wantPointer();
    if (s.key === 'icicles') for (const c of caps) c.dirty = c.urgent = true;
  }
  gotSettings = true;
  if (plan) layout(true);
}
// Ask the host for the pointer: its position and drags that start on the desktop (level 2), or nothing.
let pointerSent = 0;
function wantPointer() {
  if (!P.cursor) { cur.on = cur.down = false; cur.held = null; }
  const host = WALL && window.chrome && window.chrome.webview, level = P.cursor ? 2 : 0;
  if (!host || !started || pointerSent === level) return;
  pointerSent = level;
  host.postMessage('pointer|' + level);
}
function begin() {
  prefill(0.55);
  warm(QS.has('warm') ? +QS.get('warm') : 5);
  if (PREVIEW || QS.get('snowman') === '1') showpiece();
}
function startHostedMode() {
  document.body.classList.add('wall');
  if (PREVIEW) document.body.classList.add('preview');
  icons = [];
  layout(true);
  const handle = m => {
    if (!m) return;
    const k = window.devicePixelRatio || 1;
    if (m.t === 'pointer') { pointer(!!m.on, m.x / k, m.y / k, !!m.down); return; }
    if (m.t === 'pause') { paused = PREVIEW ? false : !!m.v; dirty = true; if (paused && cur.held) release(); return; }
    if (m.t === 'settings') { applySettings(m.v || {}); return; }
    if (m.t === 'reset') { applySettings(Object.assign({ seed: seed }, DEFAULTS, { sweep: 0 }, m.v || {})); return; }
    if (m.t !== 'icons') return;
    icons = m.vis ? m.r.map(([l, t, r, b]) => ({ x: l / k, y: t / k, w: (r - l) / k, h: (b - t) / k })) : [];
    if (PREVIEW) drawGhosts();
    layout(!started);
    if (!started) { started = true; begin(); wantPointer(); }
  };
  if (PREVIEW) {
    addEventListener('message', ev => { if (ev.source === parent) handle(typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data); });
    parent.postMessage(JSON.stringify({ t: 'ready' }), '*');
    return;
  }
  const host = window.chrome && window.chrome.webview;
  if (!host) return;
  host.addEventListener('message', ev => handle(JSON.parse(ev.data)));
  host.postMessage('ready');
}
// Plain page: sample icons. Shift-drag moves an icon (its snow falls off); a plain drag on snow rolls a snowball.
function startStandalone() {
  document.body.classList.add('preview');
  const put = (c, r) => icons.push({ x: GRID_X0 + 8 + c * CELL_W, y: GRID_Y0 + 8 + r * CELL_H, w: CELL_W, h: 92 });
  for (let i = 0; i < 6; i++) put(0, i);
  for (let i = 0; i < 3; i++) put(1, i);
  for (let i = 0; i < 4; i++) put(7 + (i % 2), 3 + (i >> 1));
  for (const s of SLIDERS) if (QS.has(s.key)) clampParam(s.key, +QS.get(s.key));
  if (QS.has('seed')) seed = +QS.get('seed') | 0;
  drawGhosts();
  layout(true);
  started = true;
  begin();
  let moving = null;
  const on = ev => {
    if (ev.type === 'pointerdown' && ev.shiftKey) { const ic = icons.find(i => ev.clientX > i.x && ev.clientX < i.x + i.w && ev.clientY > i.y && ev.clientY < i.y + i.h); if (ic) { moving = { ic, dx: ev.clientX - ic.x, dy: ev.clientY - ic.y }; return; } }
    if (moving) {
      if (ev.type === 'pointerup') { moving.ic.x = ev.clientX - moving.dx; moving.ic.y = ev.clientY - moving.dy; moving = null; drawGhosts(); layout(false); }
      return;
    }
    pointer(true, ev.clientX, ev.clientY, (ev.buttons & 1) === 1);
  };
  for (const t of ['pointerdown', 'pointermove', 'pointerup']) addEventListener(t, on);
  document.addEventListener('pointerleave', () => pointer(false, cur.x, cur.y, false));
}

let resizeT = 0;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(resize, 80); });
sprites();
resize();
pal = lookNow();
if (WALL || PREVIEW) startHostedMode(); else startStandalone();
requestAnimationFrame(frame);
