// Deskland · Rainy Window. Two layers: the blurred city outside (`city`) and the wet glass in front (`glass`: mist and small beads).
// A running drop wipes the glass where it passes, and the mist slowly creeps back. Drops steer around the icons.
'use strict';

const TILE = 120;
let city = null, sharp = null, glass = null, clean = null, room = null, builtFor = '';
let lights = [], blocks = [], drops = [], flashes = [], tiles = [];
let nextDrop = 0, nextTile = 0, nextFlick = 0, dropId = 0;
const MOODS = [
  { top: 0x2b2f52, mid: 0x7a5470, low: 0xd98a62, wall: 0x2a2540, bulbs: [0xffc46b, 0xffe2a8, 0xff8f57, 0xffd9c0, 0xf56f5a] },
  { top: 0x131d3a, mid: 0x2b3a68, low: 0x75607f, wall: 0x101935, bulbs: [0xffb454, 0xffd58a, 0xff7a45, 0x9fc4ff, 0xfff0cf, 0xf24f3d] },
  { top: 0x1b1038, mid: 0x3c1a70, low: 0x8a2f96, wall: 0x110a24, bulbs: [0xff3fa0, 0x35e0ff, 0x8a5bff, 0xffd34f, 0x3dffb5, 0xff5f6d] },
];

function layoutRain() {
  const rnd = rngOf(seed), m = MOODS[P.city | 0];
  blocks = []; lights = [];
  for (let layer = 0; layer < 3; layer++) for (let x = -40; x < W + 40;) {
    const w = 60 + rnd() * 110, h = H * (0.62 - layer * 0.13) * (0.55 + rnd() * 0.55);
    blocks.push([x, H - h, w, h, layer]);
    for (let y = H - h + 14; y < H - 40; y += 17) for (let q = x + 9; q < x + w - 9; q += 14) if (rnd() < 0.17) blocks.push([q, y, 6, 8, 3, m.bulbs[rnd() * m.bulbs.length | 0], 0.35 + rnd() * 0.5]);
    x += w * (0.75 + rnd() * 0.5);
  }
  for (let i = W / 15; i > 0; i--) {                     // Street lights and signs, far out of focus
    const k = rnd(), y = H * (0.98 - Math.pow(rnd(), 1.5) * 0.78);
    lights.push({ x: rnd() * W, y, r: 10 + k * k * 38, c: rgbOf(m.bulbs[rnd() * m.bulbs.length | 0]), a: 0.24 + rnd() * 0.5 });
  }
  room = gridOf(8, 60, iconDist);
  drops = drops.filter(d => iconDist(d.x, d.y) > d.r);
}
function paintCity(g) {
  const m = MOODS[P.city | 0], f = g.createLinearGradient(0, 0, 0, H);
  f.addColorStop(0, css(rgbOf(m.top))); f.addColorStop(0.55, css(rgbOf(m.mid))); f.addColorStop(1, css(rgbOf(m.low)));
  g.fillStyle = f; g.fillRect(-60, -60, W + 120, H + 120);
  for (const [x, y, w, h, layer, c, a] of blocks) {
    g.fillStyle = layer === 3 ? css(rgbOf(c), a) : css(mix(rgbOf(m.wall), rgbOf(m.mid), 0.55 - layer * 0.24));
    g.fillRect(x, y, w, h);
  }
  g.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    const b = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    b.addColorStop(0, css(l.c, l.a * 0.8)); b.addColorStop(0.8, css(l.c, l.a)); b.addColorStop(0.93, css(l.c, l.a * 0.7)); b.addColorStop(1, css(l.c, 0));
    g.fillStyle = b; disc(g, l.x, l.y, l.r);
  }
  g.globalCompositeOperation = 'source-over';
}
// A bead: a small lens with a dark top, a bright bottom, and one spark
function bead(g, x, y, r, a) {
  g.fillStyle = 'rgba(8,12,24,' + 0.34 * a + ')'; g.beginPath(); g.ellipse(x, y - r * 0.1, r, r * 1.08, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(214,228,250,' + 0.34 * a + ')'; g.beginPath(); g.ellipse(x, y + r * 0.26, r * 0.72, r * 0.62, 0, 0, TAU); g.fill();
  if (r > 0.9) { g.fillStyle = 'rgba(255,255,255,' + 0.8 * a + ')'; disc(g, x - r * 0.3, y - r * 0.42, r * 0.2); }
}
function paintGlass(g) {
  const mist = layerOf(Math.ceil(W / 8), Math.ceil(H / 8)), l = mist.getContext('2d'), img = l.createImageData(mist.width, mist.height), low = rgbOf(MOODS[P.city | 0].mid), c = mix(low, [205, 216, 236], 0.55);
  for (let j = 0, o = 0; j < mist.height; j++) for (let i = 0; i < mist.width; i++, o += 4) {
    const x = i * 8, y = j * 8, dry = clamp((room.at(x, y) - P.sigma * 0.25) / (P.sigma * 0.9 + 1), 0, 1);
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2];
    img.data[o + 3] = 255 * P.mist * dry * (0.05 + 0.26 * fbm(x / 260, y / 200) + 0.06 * y / H) + hash2(i, j) * 2;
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
// City and glass are kept per canvas size; the still layer is both together
function stillRain(g) {
  const w = g.canvas.width, h = g.canvas.height, tag = [w, h, W, H, P.city, seed].join();
  if (builtFor !== tag) {
    builtFor = tag;
    const raw = layerOf(Math.ceil(W / 2), Math.ceil(H / 2)), r = raw.getContext('2d'); r.setTransform(0.5, 0, 0, 0.5, 0, 0); paintCity(r);
    const soft = layerOf(raw.width, raw.height), s = soft.getContext('2d');
    s.filter = 'blur(5px)'; s.drawImage(raw, -6, -6, raw.width + 12, raw.height + 12);
    sharp = layerOf(Math.ceil(W / 4), Math.ceil(H / 4)); const q = sharp.getContext('2d'); q.filter = 'saturate(1.25) brightness(1.3)'; q.drawImage(raw, 0, 0, sharp.width, sharp.height);
    city = layerOf(w, h); const c = city.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(raw, 0, 0, w, h); c.drawImage(soft, 0, 0, w, h);   // The blur is see-through at its rim
  }
  clean = layerOf(w, h); const k = clean.getContext('2d'); k.setTransform(sx, 0, 0, sy, 0, 0); paintGlass(k);
  glass = layerOf(w, h); glass.getContext('2d').drawImage(clean, 0, 0);
  tiles = [];
  for (let y = 0; y < H; y += TILE) for (let x = 0; x < W; x += TILE) tiles.push([x, y]);
  for (const d of drops) for (let i = 1; i < d.trail.length; i++) wipe(d.trail[i - 1], d.trail[i], d.r);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(city, 0, 0); g.drawImage(glass, 0, 0);
}
// Put city and glass together again inside one box
function rebuild(b) {
  if (!glass || still.width !== glass.width) return;
  const g = still.getContext('2d'), kx = still.width / W, ky = still.height / H;
  const x = clamp(Math.floor(b[0] * kx), 0, still.width), y = clamp(Math.floor(b[1] * ky), 0, still.height), w = clamp(Math.ceil(b[2] * kx), 0, still.width) - x, h = clamp(Math.ceil(b[3] * ky), 0, still.height) - y;
  if (w <= 0 || h <= 0) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(city, x, y, w, h, x, y, w, h); g.drawImage(glass, x, y, w, h, x, y, w, h);
  touch(b);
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

/* ---------------------------------------------------------------- Rain */

function newDrop() {
  for (let i = 0; i < 8; i++) {
    const k = Math.random(), x = Math.random() * W, y = Math.random() < 0.55 ? -8 : Math.random() * H * 0.75, r = (3.4 + k * k * 5.2) * P.size;
    if (y > 0 && room.at(x, y) < P.sigma + r) continue;
    return drops.push({ id: 'd' + dropId++, x, y, r: y > 0 ? 0.8 : r, full: r, vx: 0, vy: 0, go: 0, rest: Math.random() * 2, wob: Math.random() * 99, trail: [], left: 0 });
  }
}
function stepRain(dt) {
  if (P.rain > 0 && T > nextDrop && drops.length < 70 * P.rain) { nextDrop = T + (0.12 + Math.random() * 0.5) * (1920 / W) / P.rain; newDrop(); }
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
}
// Which side of the icons in the way is closer
function wayOut(x, y) {
  for (let s = 8; s < 900; s += 12) { const l = room.at(x - s, y + 24) > P.sigma * 0.55 + 16 && x - s > 8, r = room.at(x + s, y + 24) > P.sigma * 0.55 + 16 && x + s < W - 8; if (l || r) return r ? 1 : -1; }
  return Math.random() < 0.5 ? 1 : -1;
}
function paintDrop(g, d) {
  const long = clamp(d.vy / 150, 0, 0.75), r = d.r;
  const shape = () => { g.beginPath(); g.moveTo(d.x, d.y - r * (1.1 + long * 1.7)); g.bezierCurveTo(d.x + r * 0.6, d.y - r * (0.7 + long * 0.8), d.x + r, d.y - r * 0.4, d.x + r, d.y + r * 0.1); g.arc(d.x, d.y + r * 0.1, r, 0, Math.PI); g.bezierCurveTo(d.x - r, d.y - r * 0.4, d.x - r * 0.6, d.y - r * (0.7 + long * 0.8), d.x, d.y - r * (1.1 + long * 1.7)); };
  g.fillStyle = 'rgba(4,8,18,.35)'; g.save(); g.translate(0.8, 1.6); shape(); g.fill(); g.restore();
  g.save(); shape(); g.clip();
  if (sharp) {                                                           // The city, upside down, inside the drop
    const w = r * 26, h = r * 22, u = clamp((d.x - w / 2) / 4, 0, Math.max(0, sharp.width - w / 4)), v = clamp((d.y - h * 0.3) / 4, 0, Math.max(0, sharp.height - h / 4));
    g.save(); g.translate(d.x, d.y - r * 0.4); g.scale(1, -1); g.drawImage(sharp, u, v, Math.min(w / 4, sharp.width), Math.min(h / 4, sharp.height), -r * 1.1, -r * 1.9, r * 2.2, r * 4.8); g.restore();
  }
  const f = g.createLinearGradient(0, d.y - r * 1.6, 0, d.y + r * 1.1);
  f.addColorStop(0, 'rgba(5,9,20,.5)'); f.addColorStop(0.55, 'rgba(5,9,20,.05)'); f.addColorStop(1, 'rgba(235,242,255,.42)');
  g.fillStyle = f; g.fillRect(d.x - r, d.y - r * 3, r * 2, r * 4.4);
  g.restore();
  g.strokeStyle = 'rgba(6,10,22,.4)'; g.lineWidth = 0.8; shape(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(d.x - r * 0.36, d.y - r * 0.34, r * 0.16, r * 0.3, 0.4, 0, TAU); g.fill();
}
function actorsRain() {
  const list = flashes.map(f => ({ id: f, box: around(f.l.x, f.l.y, f.l.r + 2), key: f.t, paint(g) {
    g.globalCompositeOperation = 'lighter'; g.fillStyle = css(f.l.c, 0.32 * Math.sin(f.t / f.d * Math.PI)); disc(g, f.l.x, f.l.y, f.l.r * 0.93);
  } }));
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
    { key: 'city', min: 0, max: 2, value: 1, on: 'layout' },
    { key: 'flicker', min: 0, max: 1, value: 1, on: 'live' },
  ],
  warm: 14,
  layout: layoutRain,
  still: stillRain,
  step: stepRain,
  actors: actorsRain,
});
