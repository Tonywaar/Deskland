// Deskland · Rainy Window. Two layers: the blurred city outside (`city`) and the wet glass in front (`glass`: mist and small beads).
// A running drop wipes the glass where it passes, and the mist slowly creeps back. Drops steer around the icons.
// With `daylight` on, the sky follows the device clock: dawn, morning, noon, evening, then the chosen night look.
// With `storm` on, clouds close in, the rain gets heavier, and soft lightning lights the sky behind the buildings.
'use strict';

const TILE = 120;
let city = null, sharp = null, glass = null, clean = null, room = null, builtFor = '', pal = null;
let lights = [], buildings = [], trees = [], drops = [], flashes = [], tiles = [], pend = [];
let nextDrop = 0, nextTile = 0, nextFlick = 0, nextClock = 0, nextStrike = 0, strike = null, dropId = 0;
const MOODS = [                      // Night looks, picked with City lights
  { top: 0x2b2f52, mid: 0x7a5470, low: 0xd98a62, wall: 0x2a2540, bulbs: [0xffc46b, 0xffe2a8, 0xff8f57, 0xffd9c0, 0xf56f5a] },
  { top: 0x131d3a, mid: 0x2b3a68, low: 0x75607f, wall: 0x101935, bulbs: [0xffb454, 0xffd58a, 0xff7a45, 0x9fc4ff, 0xfff0cf, 0xf24f3d] },
  { top: 0x1b1038, mid: 0x3c1a70, low: 0x8a2f96, wall: 0x110a24, bulbs: [0xff3fa0, 0x35e0ff, 0x8a5bff, 0xffd34f, 0x3dffb5, 0xff5f6d] },
];
// Times of day. lit: how much of the city is lit from inside (1 at night)
const LOOKS = {
  dawn: { top: 0x4a5684, mid: 0xc8919a, low: 0xf3bf8e, wall: 0x403e5a, lit: 0.5 },
  morning: { top: 0x6f96c8, mid: 0xb5cbe0, low: 0xf0dcc2, wall: 0x6c7690, lit: 0.06 },
  noon: { top: 0x5d8fc8, mid: 0xa6c4de, low: 0xdde6ec, wall: 0x7a8698, lit: 0 },
  evening: { top: 0x34406e, mid: 0xa76d7e, low: 0xee985f, wall: 0x352f4c, lit: 0.62 },
};
const CLOCK = [[0, 'night'], [5, 'night'], [6.3, 'dawn'], [8, 'morning'], [11.5, 'noon'], [15.5, 'noon'], [17.8, 'evening'], [19.6, 'night'], [24, 'night']];
const MATS = [[184, 180, 171], [126, 151, 173], [160, 112, 90], [205, 187, 152], [77, 95, 114], [217, 216, 210], [143, 138, 128]];   // Concrete, blue glass, brick, sandstone, dark glass, white, stone

const hourNow = () => { if (QS.has('hour')) return +QS.get('hour'); const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
// The colors outside right now
function lookNow() {
  const m = MOODS[P.city | 0], night = { top: m.top, mid: m.mid, low: m.low, wall: m.wall, lit: 1 };
  let a = night, b = night, k = 0;
  const h = P.daylight ? hourNow() : 0;
  if (P.daylight) for (let i = 1; i < CLOCK.length; i++) if (h < CLOCK[i][0]) {
    const p = CLOCK[i - 1], q = CLOCK[i];
    a = LOOKS[p[1]] || night; b = LOOKS[q[1]] || night; k = ease((h - p[0]) / (q[0] - p[0]));
    break;
  }
  const c = key => mix(rgbOf(a[key]), rgbOf(b[key]), k);
  const out = { top: c('top'), mid: c('mid'), low: c('low'), wall: c('wall'), lit: lerp(a.lit, b.lit, k), bulbs: m.bulbs, hour: h, storm: !!P.storm };
  if (out.storm) {                                       // Heavy cloud: gray, darker, and more lights on in the day
    for (const key of ['top', 'mid', 'low', 'wall']) { const v = out[key], l = luma(v) * 255; out[key] = mix(v, [l * 0.88, l * 0.92, l * 1.02], 0.62).map(x => x * (0.66 + 0.12 * out.lit)); }
    out.lit = Math.min(1, out.lit + 0.22 * (1 - out.lit));
  }
  out.day = 1 - out.lit;
  return out;
}

/* ---------------------------------------------------------------- Plan */

function layoutRain() {
  const rnd = rngOf(seed);
  buildings = []; lights = []; trees = [];
  for (let layer = 0; layer < 3; layer++) for (let x = -40; x < W + 40;) {
    const w = [52, 60, 72][layer] + rnd() * [90, 105, 115][layer], h = H * (0.62 - layer * 0.13) * (0.55 + rnd() * 0.55);
    const b = { x, y: H - h, w, h, layer, mat: MATS[rnd() * MATS.length | 0], seed: rnd() * 1e6 | 0, side: 0.12 + rnd() * 0.12, top: null, roof: '' };
    if (rnd() < 0.45 && h > 130) { const tw = w * (0.48 + rnd() * 0.3); b.top = { x: x + (w - tw) * (0.2 + rnd() * 0.6), w: tw, h: h * (0.06 + rnd() * 0.13) }; }
    const r = rnd();
    b.roof = r < 0.1 && layer < 2 && h > H * 0.3 ? 'spire' : r < 0.34 ? 'antenna' : r < 0.5 && layer > 0 ? 'tank' : r < 0.74 ? 'boxes' : '';
    b.at = rnd();
    buildings.push(b);
    x += w * (0.75 + rnd() * 0.5);
  }
  for (let x = -20; x < W + 20; x += 16 + rnd() * 44) if (rnd() < 0.6) trees.push([x, H - 20 - rnd() * 12, 13 + rnd() * 17, rnd()]);
  for (let i = W / 15; i > 0; i--) {                     // Street lights and signs, far out of focus
    const k = rnd(), y = H * (0.98 - Math.pow(rnd(), 1.5) * 0.78);
    lights.push({ x: rnd() * W, y, r: 10 + k * k * 38, n: rnd() * 99 | 0, a: 0.24 + rnd() * 0.5 });
  }
  room = gridOf(8, 60, iconDist);
  drops = drops.filter(d => iconDist(d.x, d.y) > d.r);
  strike = null;
}
const skyline = x => { let y = H; for (const b of buildings) { if (x >= b.x && x <= b.x + b.w) y = Math.min(y, b.y); if (b.top && x >= b.top.x && x <= b.top.x + b.top.w) y = Math.min(y, b.y - b.top.h); } return y; };

/* ---------------------------------------------------------------- The city */

function paintSky(g) {
  const f = g.createLinearGradient(0, 0, 0, H);
  f.addColorStop(0, css(pal.top)); f.addColorStop(0.55, css(pal.mid)); f.addColorStop(1, css(pal.low));
  g.fillStyle = f; g.fillRect(-60, -60, W + 120, H + 120);
  const h = pal.hour, up = clamp((h - 6) / 12, -0.08, 1.08);
  if (P.daylight && pal.day > 0.2 && !pal.storm) {        // A soft sun behind the haze
    const x = W * (0.06 + 0.88 * up), y = H * (0.64 - 0.5 * Math.sin(clamp(up, 0, 1) * Math.PI)), c = mix(pal.low, [255, 247, 226], 0.6), k = clamp((pal.day - 0.2) / 0.5, 0, 1);
    const s = g.createRadialGradient(x, y, 0, x, y, H * 0.5);
    s.addColorStop(0, css(c, 0.75 * k)); s.addColorStop(0.08, css(c, 0.45 * k)); s.addColorStop(0.4, css(c, 0.12 * k)); s.addColorStop(1, css(c, 0));
    g.fillStyle = s; g.fillRect(0, 0, W, H);
    g.fillStyle = css([255, 252, 240], 0.85 * k); disc(g, x, y, 24);
  }
  // Clouds: a coarse field drawn smooth. Thicker and darker in a storm.
  const cw = Math.ceil(W / 8), ch = Math.ceil(H * 0.72 / 8), lay = layerOf(cw, ch), l = lay.getContext('2d'), img = l.createImageData(cw, ch);
  const cover = pal.storm ? 0.3 : 0.5, lightC = pal.storm ? mix(pal.mid, [190, 196, 210], 0.25) : mix(mix(pal.mid, pal.low, 0.4), [255, 255, 255], 0.6 * pal.day), darkC = mix(pal.top, [10, 12, 20], pal.storm ? 0.35 : 0.15), z = seed % 97;
  for (let j = 0, o = 0; j < ch; j++) for (let i = 0; i < cw; i++, o += 4) {
    const x = i * 8, y = j * 8, n = fbm(x / 380 + z, y / 130 + z * 0.3), a = clamp((n - cover) * 3.2, 0, 1) * clamp(1.2 - y / (H * 0.62), 0, 1);
    const c = mix(lightC, darkC, clamp((n - cover) * 2.2 + y / H, 0, 1) * (pal.storm ? 0.75 : 0.45));
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255 * a * (pal.storm ? 0.92 : 0.3 + 0.55 * pal.day);
  }
  l.putImageData(img, 0, 0);
  g.imageSmoothingQuality = 'high'; g.drawImage(lay, 0, 0, cw * 8, ch * 8);
}
// One block of a building: wall, shaded side, and a grid of windows
function block(g, b, x, y, w, h, face) {
  const sunLeft = !P.daylight || pal.hour < 12.5, d = pal.day;
  g.fillStyle = css(face); g.fillRect(x, y, w, h);
  const sw = w * b.side;
  g.fillStyle = css(face.map(v => v * (0.8 + 0.12 * pal.lit)));
  g.fillRect(sunLeft ? x + w - sw : x, y, sw, h);
  g.fillStyle = css(mix(face, [255, 255, 255], 0.18 * d)); g.fillRect(x, y, w, 2);                   // Lit roof edge
  const [cw, ch] = [[8, 11], [11, 15], [15, 20]][b.layer], cols = Math.floor((w - 8) / cw), rows = Math.floor((h - 12) / ch);
  if (cols < 1 || rows < 1) return;
  const x0 = x + (w - cols * cw) / 2, ww = cw * (b.at < 0.3 ? 0.78 : 0.6), wh = ch * (b.at > 0.8 ? 0.45 : 0.64);
  const sky = mix(pal.mid, pal.top, 0.35), dark = face.map(v => v * (0.5 + 0.1 * b.layer)), on = 0.02 + 0.2 * pal.lit + ((P.city | 0) === 2 ? 0.05 : 0);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const n = hash2(b.seed + i * 31, j * 17 + b.layer), wx = x0 + i * cw + (cw - ww) / 2, wy = y + 8 + j * ch;
    if (n < on) { g.fillStyle = css(rgbOf(pal.bulbs[(n * 997 | 0) % pal.bulbs.length]), 0.25 + 0.65 * pal.lit + 0.2 * hash2(i, j + b.seed)); }
    else g.fillStyle = css(mix(dark, sky, d * (0.12 + 0.4 * hash2(b.seed, i + j * 7))));    // In daylight the panes show the sky
    g.fillRect(wx, wy, ww, wh);
  }
}
function paintBuilding(g, b) {
  const d = pal.day, haze = Math.min(0.85, [0.52, 0.3, 0.12][b.layer] * (0.55 + 0.45 * d) * (pal.storm ? 1.45 : 1)), hazeC = mix(pal.mid, pal.low, 0.35 + b.layer * 0.2);
  const base = mix(b.mat, pal.wall, 0.9 * pal.lit + 0.15), face = mix(base, hazeC, haze);
  const roofY = b.top ? b.y - b.top.h : b.y, rx = b.top ? b.top.x : b.x, rw = b.top ? b.top.w : b.w;
  const ink = face.map(v => v * 0.7);
  g.strokeStyle = g.fillStyle = css(ink); g.lineWidth = 2;
  if (b.roof === 'spire') { g.beginPath(); g.moveTo(rx + rw * 0.32, roofY); g.lineTo(rx + rw / 2, roofY - b.h * 0.16); g.lineTo(rx + rw * 0.68, roofY); g.fill(); g.beginPath(); g.moveTo(rx + rw / 2, roofY - b.h * 0.16); g.lineTo(rx + rw / 2, roofY - b.h * 0.24); g.stroke(); }
  if (b.roof === 'antenna') { const ax = rx + rw * (0.25 + b.at * 0.5), top = roofY - 22 - b.at * 26; g.beginPath(); g.moveTo(ax, roofY); g.lineTo(ax, top); g.moveTo(ax + 9, roofY); g.lineTo(ax + 9, top + 14); g.stroke(); if (pal.lit > 0.3) { g.fillStyle = css([255, 74, 58], 0.85 * pal.lit); disc(g, ax, top, 2.4); } }
  if (b.roof === 'tank') { const tx = rx + rw * (0.2 + b.at * 0.5); g.lineWidth = 1.5; g.beginPath(); g.moveTo(tx + 2, roofY); g.lineTo(tx + 4, roofY - 9); g.moveTo(tx + 16, roofY); g.lineTo(tx + 14, roofY - 9); g.stroke(); g.fillRect(tx, roofY - 24, 18, 15); g.beginPath(); g.moveTo(tx - 1, roofY - 24); g.lineTo(tx + 9, roofY - 31); g.lineTo(tx + 19, roofY - 24); g.fill(); }
  if (b.roof === 'boxes') { g.fillRect(rx + rw * 0.15, roofY - 7, rw * 0.18, 7); g.fillRect(rx + rw * 0.55, roofY - 10, rw * 0.22, 10); }
  if (b.top) block(g, b, b.top.x, b.y - b.top.h, b.top.w, b.top.h + 2, face);
  block(g, b, b.x, b.y, b.w, b.h, face);
}
function paintCity(g) {
  paintSky(g);
  for (const b of buildings) paintBuilding(g, b);
  const road = mix([62, 64, 70], pal.wall, 0.5 + 0.4 * pal.lit);   // The street and a row of trees in front
  g.fillStyle = css(road); g.fillRect(-60, H - 24, W + 120, 30);
  g.fillStyle = css(mix(road, [235, 232, 220], 0.35 * pal.day + 0.1)); for (let x = 0; x < W; x += 46) g.fillRect(x, H - 11, 22, 2);
  const leaf = mix(mix([74, 104, 70], [58, 86, 62], 0.5), pal.wall, 0.82 * pal.lit), lit = mix(leaf, [200, 220, 150], 0.25 * pal.day);
  for (const [x, y, r, k] of trees) {
    g.fillStyle = css(leaf.map(v => v * 0.75)); g.fillRect(x - 2, y, 4, H - y);
    g.fillStyle = css(leaf); disc(g, x, y - r * 0.6, r); disc(g, x - r * 0.6, y - r * 0.2, r * 0.7); disc(g, x + r * 0.6, y - r * 0.25, r * 0.75);
    g.fillStyle = css(lit, 0.7); disc(g, x - r * 0.25 + (pal.hour > 12.5 ? r * 0.4 : 0), y - r * 0.95, r * 0.45 + k * 3);
  }
  g.globalCompositeOperation = 'lighter';
  const glowK = 0.06 + 0.94 * pal.lit ** 1.6;
  for (const l of lights) {
    const c = rgbOf(pal.bulbs[l.n % pal.bulbs.length]), a = l.a * glowK, b = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    b.addColorStop(0, css(c, a * 0.8)); b.addColorStop(0.8, css(c, a)); b.addColorStop(0.93, css(c, a * 0.7)); b.addColorStop(1, css(c, 0));
    g.fillStyle = b; disc(g, l.x, l.y, l.r);
  }
  g.globalCompositeOperation = 'source-over';
}
// A bead: a small lens with a dark top, a bright bottom, and one spark
function bead(g, x, y, r, a) {
  const s = 0.45 + 0.55 * pal.lit;                       // Softer shading against a bright day
  g.fillStyle = 'rgba(8,12,24,' + 0.34 * a * s + ')'; g.beginPath(); g.ellipse(x, y - r * 0.1, r, r * 1.08, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(214,228,250,' + 0.34 * a + ')'; g.beginPath(); g.ellipse(x, y + r * 0.26, r * 0.72, r * 0.62, 0, 0, TAU); g.fill();
  if (r > 0.9) { g.fillStyle = 'rgba(255,255,255,' + 0.8 * a + ')'; disc(g, x - r * 0.3, y - r * 0.42, r * 0.2); }
}
function paintGlass(g) {
  const mist = layerOf(Math.ceil(W / 8), Math.ceil(H / 8)), l = mist.getContext('2d'), img = l.createImageData(mist.width, mist.height), c = mix(mix(pal.mid, [205, 216, 236], 0.55), [236, 240, 246], 0.6 * pal.day), fog = P.mist * (1 + 0.5 * pal.day);   // Mist reads whiter and a little thicker against a bright day
  for (let j = 0, o = 0; j < mist.height; j++) for (let i = 0; i < mist.width; i++, o += 4) {
    const x = i * 8, y = j * 8, dry = clamp((room.at(x, y) - P.sigma * 0.25) / (P.sigma * 0.9 + 1), 0, 1);
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2];
    img.data[o + 3] = 255 * fog * dry * (0.05 + 0.26 * fbm(x / 260, y / 200) + 0.06 * y / H) + hash2(i, j) * 2;
  }
  l.putImageData(img, 0, 0);
  g.imageSmoothingQuality = 'high'; g.drawImage(mist, 0, 0, mist.width * 8, mist.height * 8);
  const rnd = rngOf(seed + 5);
  for (let i = W * H / 170; i > 0; i--) {
    const x = rnd() * W, y = rnd() * H, k = rnd(), d = room.at(x, y);
    if (d < P.sigma * (0.35 + rnd() * 0.6)) continue;
    const r = 0.6 + k * k * k * k * 1.9 + (rnd() < 0.035 ? 1.4 + rnd() * 2.6 : 0);
    bead(g, x, y, r, 0.55 + 0.45 * rnd());
  }
}
// Which picture of the city belongs to this moment. Colors are rounded, so the city is painted again only when it would look different
// (the sun moves in ten-minute steps; the whole night is one picture).
function cityTag(w, h) {
  const p = lookNow(), cols = [p.top, p.mid, p.low, p.wall].map(c => c.map(v => v / 3 | 0).join('.'));
  return [w, h, W, H, P.city, P.storm, seed, cols, Math.round(p.lit * 40), p.day > 0.2 ? Math.round(p.hour * 6) : ''].join();
}
function buildCity(w, h) {
  builtFor = cityTag(w, h);
  pal = lookNow();
  const raw = layerOf(Math.ceil(W / 2), Math.ceil(H / 2)), r = raw.getContext('2d'); r.setTransform(0.5, 0, 0, 0.5, 0, 0); paintCity(r);
  const soft = layerOf(raw.width, raw.height), s = soft.getContext('2d');
  s.filter = 'blur(' + (3.5 - 1.4 * pal.day * (pal.storm ? 0.6 : 1)).toFixed(2) + 'px)';   // Lights at night need the deep blur; by day the buildings stay a little sharper
  s.drawImage(raw, -6, -6, raw.width + 12, raw.height + 12);
  sharp = layerOf(Math.ceil(W / 4), Math.ceil(H / 4)); const q = sharp.getContext('2d'); q.filter = 'saturate(1.25) brightness(' + (1.3 - 0.25 * pal.day) + ')'; q.drawImage(raw, 0, 0, sharp.width, sharp.height);
  city = layerOf(w, h); const c = city.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(raw, 0, 0, w, h); c.drawImage(soft, 0, 0, w, h);   // The blur is see-through at its rim
}
function newClean(w, h) { clean = layerOf(w, h); const k = clean.getContext('2d'); k.setTransform(sx, 0, 0, sy, 0, 0); paintGlass(k); }
// City and glass are kept per canvas size; the still layer is both together
function stillRain(g) {
  const w = g.canvas.width, h = g.canvas.height;
  if (builtFor !== cityTag(w, h)) buildCity(w, h);
  newClean(w, h);
  glass = layerOf(w, h); glass.getContext('2d').drawImage(clean, 0, 0);
  tiles = []; pend = [];
  for (let y = 0; y < H; y += TILE) for (let x = 0; x < W; x += TILE) tiles.push([x, y]);
  for (const d of drops) for (let i = 1; i < d.trail.length; i++) wipe(d.trail[i - 1], d.trail[i], d.r);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(city, 0, 0); g.drawImage(glass, 0, 0);
}
// Put city and glass together again inside a box. Boxes wait until the end of the step, so the glass is read once per frame.
function rebuild(b) { pend.push(b); }
function settle() {
  if (!pend.length) return;
  const boxes = join(pend);
  pend = [];
  if (!glass || still.width !== glass.width) return;
  const g = still.getContext('2d'), kx = still.width / W, ky = still.height / H;
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (const b of boxes) {
    const x = clamp(Math.floor(b[0] * kx), 0, still.width), y = clamp(Math.floor(b[1] * ky), 0, still.height), w = clamp(Math.ceil(b[2] * kx), 0, still.width) - x, h = clamp(Math.ceil(b[3] * ky), 0, still.height) - y;
    if (w <= 0 || h <= 0) continue;
    g.drawImage(city, x, y, w, h, x, y, w, h); g.drawImage(glass, x, y, w, h, x, y, w, h);
    touch(b);
  }
}
function wipe(a, b, r) {
  if (!glass) return;
  const g = glass.getContext('2d');
  g.setTransform(glass.width / W, 0, 0, glass.height / H, 0, 0);
  g.globalCompositeOperation = 'destination-out'; g.lineCap = 'round';
  g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = r * 1.7; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.42)'; g.lineWidth = r * 1.05; g.stroke();
  g.globalCompositeOperation = 'source-over';
}

/* ---------------------------------------------------------------- Lightning */

// A flash lights the sky behind the buildings. Its art is a quarter-size, blurred glow (sometimes with a bolt) with the buildings cut out.
function newStrike() {
  const x = W * (0.08 + Math.random() * 0.84), top = skyline(x), bolt = Math.random() < 0.6 && top > H * 0.25;
  const a = layerOf(Math.ceil(W / 4), Math.ceil(H / 4)), g = a.getContext('2d');
  g.scale(0.25, 0.25);
  const f = g.createRadialGradient(x, H * 0.1, 0, x, H * 0.1, W * 0.6);
  f.addColorStop(0, 'rgba(226,232,255,1)'); f.addColorStop(0.35, 'rgba(206,216,250,.55)'); f.addColorStop(1, 'rgba(190,200,240,0)');
  g.fillStyle = f; g.fillRect(0, 0, W, H);
  if (bolt) {
    const end = top - 20 - Math.random() * 60, fork = (x0, y0, y1, wide, branches) => {
      let px = x0, py = y0;
      g.lineWidth = wide; g.beginPath(); g.moveTo(px, py);
      while (py < y1) {
        py += 14 + Math.random() * 22; px += (Math.random() - 0.5) * 34;
        g.lineTo(px, py);
        if (branches && Math.random() < 0.16) { const bx = px, by = py; g.stroke(); fork(bx, by, Math.min(y1, by + 60 + Math.random() * 120), wide * 0.5, false); g.lineWidth = wide; g.beginPath(); g.moveTo(bx, by); }
      }
      g.stroke();
    };
    g.strokeStyle = 'rgba(248,250,255,1)'; g.lineJoin = g.lineCap = 'round';
    fork(x, -10, end, 9, true);
  }
  g.globalCompositeOperation = 'destination-out';         // The buildings stand dark in front of it
  g.fillStyle = '#000';
  for (const b of buildings) { g.fillRect(b.x, b.y, b.w, b.h + 2); if (b.top) g.fillRect(b.top.x, b.y - b.top.h, b.top.w, b.top.h + 2); }
  const art = layerOf(a.width, a.height), s = art.getContext('2d');
  s.filter = 'blur(1.2px)'; s.drawImage(a, 0, 0);
  const pulses = [{ at: 0, k: 0.7 + Math.random() * 0.3 }];
  for (let n = Math.random() * 3 | 0, at = 0; n > 0; n--) { at += 0.09 + Math.random() * 0.16; pulses.push({ at, k: 0.45 + Math.random() * 0.55 }); }
  return { t: 0, d: pulses[pulses.length - 1].at + 0.9, art, pulses };
}
function flashOf(s) {
  let f = 0;
  for (const p of s.pulses) { const t = s.t - p.at; if (t > 0) f += t < 0.04 ? p.k * t / 0.04 : p.k * Math.exp(-(t - 0.04) * 7); }
  return clamp(f, 0, 1);
}

/* ---------------------------------------------------------------- Rain */

function newDrop() {
  for (let i = 0; i < 8; i++) {
    const k = Math.random(), x = Math.random() * W, y = Math.random() < 0.55 ? -8 : Math.random() * H * 0.75, r = (3.4 + k * k * 5.2) * P.size;
    if (y > 0 && room.at(x, y) < P.sigma + r) continue;
    return drops.push({ id: 'd' + dropId++, x, y, r: y > 0 ? 0.8 : r, full: r, vx: 0, vy: 0, go: 0, rest: Math.random() * 2, wob: Math.random() * 99, trail: [], left: 0 });
  }
}
function stepRain(dt) {
  const heavy = P.storm ? 1.4 : 1;
  if (P.rain > 0 && T > nextDrop && drops.length < 70 * P.rain * heavy) { nextDrop = T + (0.12 + Math.random() * 0.5) * (1920 / W) / P.rain / heavy; newDrop(); }
  for (const d of drops) {
    if (d.r < d.full) d.r = Math.min(d.full, d.r + dt * 1.6);            // Grows from small beads until it is too heavy
    else if (d.rest > 0) d.rest -= dt;
    else {
      const pull = (18 + d.full * 21) * P.pace, dist = room.at(d.x, d.y + 10), near = P.sigma * 0.55 + d.r + 6;
      let vx = 9 * Math.sin(d.y * 0.045 + d.wob), vy = pull * (0.55 + 0.45 * Math.sin(T * 1.3 + d.wob));
      if (dist < near + 70) {                                            // Slide sideways along the dry edge
        const gx = room.at(d.x + 7, d.y + 10) - room.at(d.x - 7, d.y + 10), gy = room.at(d.x, d.y + 17) - room.at(d.x, d.y + 3), l = Math.hypot(gx, gy) || 1, k = clamp((near + 70 - dist) / 70, 0, 1.2);
        if (!d.side) d.side = Math.abs(gx) > 1 ? Math.sign(gx) : wayOut(d.x, d.y);
        vx += k * (gx / l * 40 + d.side * pull * 0.7 * Math.max(0, -gy / l)); vy = vy * (1 - 0.92 * clamp(k, 0, 1) * Math.max(0, -gy / l)) + k * Math.min(0, gy / l) * 12;
      } else d.side = 0;
      d.vx += (vx - d.vx) * Math.min(1, dt * 6); d.vy += (vy - d.vy) * Math.min(1, dt * 3.5);
      const from = [d.x, d.y];
      d.x += d.vx * dt; d.y += d.vy * dt;
      wipe(from, [d.x, d.y], d.r);
      d.trail.push([d.x, d.y]); if (d.trail.length > 90) d.trail.shift();
      const pad = d.r + 2;
      rebuild([Math.min(from[0], d.x) - pad, Math.min(from[1], d.y) - pad, Math.max(from[0], d.x) + pad, Math.max(from[1], d.y) + pad]);
      d.left += Math.hypot(d.x - from[0], d.y - from[1]);
      if (d.left > 9 + 16 * hash2(d.y | 0, d.wob | 0)) {                // Leaves small beads behind
        d.left = 0; d.full = d.r = Math.max(1.8, d.r - 0.022 * d.r);
        const g = glass && glass.getContext('2d'), y = d.y - d.r * 2.6, r = 0.8 + Math.random() * d.r * 0.26;
        if (g) { g.setTransform(glass.width / W, 0, 0, glass.height / H, 0, 0); bead(g, d.x + (Math.random() - 0.5) * d.r, y, r, 1); rebuild(around(d.x, y, r + d.r)); }
      }
      if (Math.random() < dt * 0.22) d.rest = 0.4 + Math.random() * 3.5;
    }
    for (const o of drops) if (o !== d && !o.gone && !d.gone && Math.abs(o.x - d.x) < (o.r + d.r) * 0.8 && Math.abs(o.y - d.y) < o.r + d.r) {   // Two drops become one
      const big = d.y > o.y ? d : o, small = big === d ? o : d;
      big.full = Math.min(11 * P.size, Math.cbrt(big.r ** 3 + small.r ** 3)); big.r = Math.max(big.r, big.full - 0.6); big.rest = 0; small.gone = true;
    }
  }
  drops = drops.filter(d => !d.gone && d.y < H + 20 && d.x > -20 && d.x < W + 20);
  if (glass && clean && T > nextTile && tiles.length) {                  // Mist and beads come back, one tile at a time
    nextTile = T + 0.12;
    const [x, y] = tiles[Math.random() * tiles.length | 0], kx = glass.width / W, ky = glass.height / H, a = Math.round(x * kx), b = Math.round(y * ky), w = Math.round((x + TILE) * kx) - a, h = Math.round((y + TILE) * ky) - b;
    const g = glass.getContext('2d');
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.12;
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fillRect(a, b, w, h);
    g.beginPath(); g.rect(a, b, w, h); g.clip();
    g.globalCompositeOperation = 'lighter'; g.drawImage(clean, a, b, Math.min(w, clean.width - a), Math.min(h, clean.height - b), a, b, Math.min(w, clean.width - a), Math.min(h, clean.height - b));
    g.restore(); rebuild([x, y, x + TILE, y + TILE]);
  }
  if (P.flicker && T > nextFlick && lights.length) {                     // A far light goes out or comes on for a while
    nextFlick = T + 2 + Math.random() * 6;
    const l = lights[Math.random() * lights.length | 0];
    if (!flashes.some(f => f.l === l) && room.at(l.x, l.y) > l.r) flashes.push({ l, t: 0, d: 1.6 + Math.random() * 3 });
  }
  for (const f of flashes) f.t += dt;
  flashes = flashes.filter(f => f.t < f.d);
  if (P.storm && P.thunder > 0 && buildings.length) {                    // Lightning now and then
    if (!nextStrike) nextStrike = T + 5 + Math.random() * 10;
    if (!strike && T > nextStrike) { strike = newStrike(); nextStrike = T + (0.4 + Math.random() * 1.2) * 45 / P.thunder; }
  } else nextStrike = 0;
  if (strike && (strike.t += dt) > strike.d) strike = null;
  if (P.daylight && glass && T > nextClock) {                            // The sky moves on with the clock
    nextClock = T + 15;
    if (builtFor !== cityTag(glass.width, glass.height)) { buildCity(glass.width, glass.height); newClean(glass.width, glass.height); rebuild([0, 0, W, H]); }
  }
  settle();
}
// Which side of the icons in the way is closer
function wayOut(x, y) {
  for (let s = 8; s < 900; s += 12) { const l = room.at(x - s, y + 24) > P.sigma * 0.55 + 16 && x - s > 8, r = room.at(x + s, y + 24) > P.sigma * 0.55 + 16 && x + s < W - 8; if (l || r) return r ? 1 : -1; }
  return Math.random() < 0.5 ? 1 : -1;
}
function paintDrop(g, d) {
  const long = clamp(d.vy / 150, 0, 0.75), r = d.r, s = 0.5 + 0.5 * pal.lit;
  const shape = () => { g.beginPath(); g.moveTo(d.x, d.y - r * (1.1 + long * 1.7)); g.bezierCurveTo(d.x + r * 0.6, d.y - r * (0.7 + long * 0.8), d.x + r, d.y - r * 0.4, d.x + r, d.y + r * 0.1); g.arc(d.x, d.y + r * 0.1, r, 0, Math.PI); g.bezierCurveTo(d.x - r, d.y - r * 0.4, d.x - r * 0.6, d.y - r * (0.7 + long * 0.8), d.x, d.y - r * (1.1 + long * 1.7)); };
  g.fillStyle = 'rgba(4,8,18,' + 0.35 * s + ')'; g.save(); g.translate(0.8, 1.6); shape(); g.fill(); g.restore();
  g.save(); shape(); g.clip();
  if (sharp) {                                                           // The city, upside down, inside the drop
    const w = r * 26, h = r * 22, u = clamp((d.x - w / 2) / 4, 0, Math.max(0, sharp.width - w / 4)), v = clamp((d.y - h * 0.3) / 4, 0, Math.max(0, sharp.height - h / 4));
    g.save(); g.translate(d.x, d.y - r * 0.4); g.scale(1, -1); g.drawImage(sharp, u, v, Math.min(w / 4, sharp.width), Math.min(h / 4, sharp.height), -r * 1.1, -r * 1.9, r * 2.2, r * 4.8); g.restore();
  }
  const f = g.createLinearGradient(0, d.y - r * 1.6, 0, d.y + r * 1.1);
  f.addColorStop(0, 'rgba(5,9,20,' + 0.5 * s + ')'); f.addColorStop(0.55, 'rgba(5,9,20,.05)'); f.addColorStop(1, 'rgba(235,242,255,.42)');
  g.fillStyle = f; g.fillRect(d.x - r, d.y - r * 3, r * 2, r * 4.4);
  g.restore();
  g.strokeStyle = 'rgba(6,10,22,' + 0.4 * s + ')'; g.lineWidth = 0.8; shape(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(d.x - r * 0.36, d.y - r * 0.34, r * 0.16, r * 0.3, 0.4, 0, TAU); g.fill();
}
function actorsRain() {
  const glowK = 0.06 + 0.94 * pal.lit ** 1.6;
  const list = flashes.map(f => ({ id: f, box: around(f.l.x, f.l.y, f.l.r + 2), key: f.t, paint(g) {
    g.globalCompositeOperation = 'lighter'; g.fillStyle = css(rgbOf(pal.bulbs[f.l.n % pal.bulbs.length]), 0.32 * glowK * Math.sin(f.t / f.d * Math.PI)); disc(g, f.l.x, f.l.y, f.l.r * 0.93);
  } }));
  if (strike) {                                                          // Soft on purpose: the sky brightens, the room barely does
    const s = strike, f = flashOf(s), k = f * (0.4 - 0.2 * pal.day);
    list.push({ id: 'strike', box: [0, 0, W, H], key: Math.round(k * 80), paint(g) {
      if (k < 0.01) return;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = k; g.drawImage(s.art, 0, 0, W, H);
      g.globalAlpha = f * 0.04; g.fillStyle = 'rgb(205,214,240)'; g.fillRect(0, 0, W, H);
    } });
  }
  for (const d of drops) list.push({ id: d.id, box: [d.x - d.r - 3, d.y - d.r * 3 - 2, d.x + d.r + 3, d.y + d.r + 4], key: d.y * 7 + d.x + d.r * 31, paint: g => paintDrop(g, d) });
  return list;
}

runTheme({
  params: [                                              // Keep in sync with themes.json
    { key: 'sigma', min: 8, max: 90, value: 30, on: 'layout' },
    { key: 'rain', min: 0, max: 3, value: 1, on: 'live' },
    { key: 'pace', min: 0.3, max: 3, value: 1, on: 'live' },
    { key: 'size', min: 0.6, max: 1.8, value: 1, on: 'live' },
    { key: 'mist', min: 0, max: 1.6, value: 1, on: 'still' },
    { key: 'daylight', min: 0, max: 1, value: 1, on: 'still' },
    { key: 'city', min: 0, max: 2, value: 1, on: 'still' },
    { key: 'flicker', min: 0, max: 1, value: 1, on: 'live' },
    { key: 'storm', min: 0, max: 1, value: 0, on: 'still' },
    { key: 'thunder', min: 0.2, max: 3, value: 1, on: 'live' },
  ],
  warm: 14,
  layout: layoutRain,
  still: stillRain,
  step: stepRain,
  actors: actorsRain,
});
