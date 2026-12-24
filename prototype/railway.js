// Deskland · Tiny Railway. Track loops are the outline of the ground kept free around icons and villages.
// One main line crosses the whole screen and runs through a hill. Trains stop at the stations.
// ?night=1 is the same landscape after dark: lit windows, platform lamps, and headlights.
'use strict';

const GAUGE = 7;                     // Distance between the rails
const SEASONS = [
  { grass: 0x9cc268, grass2: 0x7fae55, field: [0xd9c56a, 0xb7cf6c, 0x86b25a], tree: [0x4f8a45, 0x6aa24b, 0x3d7547], path: 0xdcc79a, water: 0x6fb9d6, roof: [0xd0583f, 0xc97a3d, 0x4d7fa8] },
  { grass: 0xc4ad62, grass2: 0xa8924e, field: [0xd9a648, 0xb98a47, 0xcdb667], tree: [0xd9772f, 0xc24b32, 0xe0a63a], path: 0xd9c096, water: 0x6ba3bd, roof: [0x9d4634, 0x7a5a48, 0x4b6f8c] },
  { grass: 0xe9eff3, grass2: 0xd3dfe8, field: [0xf5f7f8, 0xdde6ec, 0xe4ebef], tree: [0x5e8478, 0x4a7069, 0xdfe9ee], path: 0xc9bfae, water: 0xb5d3e2, roof: [0xf4f7f9, 0xeef3f6, 0xe6edf2] },
];
const LIVERY = [[0xc8402f, 0xf0d9a4], [0x2f6fa8, 0xe9edf0], [0x3f7d4c, 0xf0d58a], [0xe0962c, 0xfaf0d8]].map(l => l.map(rgbOf));
let field = null, tracks = [], villages = [], houses = [], trees = [], patches = [], ponds = [], stations = [], tunnel = null, trains = [], puffs = [], paths = [];
let puffId = 0, hillArt = null, carArt = new Map();
const DARK = 'rgb(74,96,136)', WARM = 0xffb54a;

function layoutRail() {
  const rnd = rngOf(seed), S = P.sigma;
  tracks = []; villages = []; houses = []; trees = []; patches = []; ponds = []; stations = []; paths = []; tunnel = null; puffs = []; hillArt = null;
  const want = Math.round(clamp(W * H / 620000, 1, 5));
  for (let i = 0; i < want; i++) {
    const s = findSpot(rnd, 150, 230, (x, y) => Math.min(iconDist(x, y) - S - 40, ...villages.map(v => Math.hypot(x - v.x, y - v.y) - v.r - 100)), 110);
    if (s) villages.push({ x: s[0], y: s[1], r: 100 + rnd() * 42, sq: 0.62 + rnd() * 0.3, turn: rnd() * TAU, pond: rnd() < 0.4 });
  }
  const villageDist = (x, y) => { let d = 1e4; for (const v of villages) { const c = Math.cos(v.turn), s = Math.sin(v.turn), a = (x - v.x) * c + (y - v.y) * s, b = (y - v.y) * c - (x - v.x) * s; d = Math.min(d, Math.hypot(a, b / v.sq) * (0.5 + v.sq / 2) - v.r); } return d; };
  field = gridOf(10, 90, (x, y) => smin(softDist(x, y, 70) - S, villageDist(x, y), 40));
  for (const loop of contours(field, 0)) {
    const line = lineOf(soften(loop, 34, true), 5, true);
    if (line.len > 420) tracks.push({ line, loop: true });
  }
  // The main line goes from one side to the other, clear of the loops
  const land = gridOf(20, 80, (x, y) => field.at(x, y)), cost = land.v.map((d, n) => d < 34 ? Infinity : 1 + 60 / d + 5 * noise((n % land.nx) / 8, (n / land.nx | 0) / 8 + seed % 50));
  for (let i = 0; i < 12; i++) {
    const side = k => { const q = 0.15 + rnd() * 0.7; return [[-70, H * q], [W * q, -70], [W + 70, H * q], [W * q, H + 70]][k]; };
    const a = rnd() * 4 | 0, p = route(land, cost, ...side(a), ...side((a + (i < 6 ? 2 : 1)) % 4), 1.5);
    if (!p) continue;
    tracks.push({ line: lineOf(soften(p, 26), 5, false), loop: false });
    break;
  }
  const near = gridOf(10, 40, () => 1e4);                // Distance to the nearest track
  for (const t of tracks) for (let i = 0; i < t.line.pts.length; i += 2) {
    const [x, y] = t.line.pts[i], ci = Math.round((x + 40) / 10), cj = Math.round((y + 40) / 10);
    for (let j = Math.max(0, cj - 9); j <= Math.min(near.ny - 1, cj + 9); j++) for (let k = Math.max(0, ci - 9); k <= Math.min(near.nx - 1, ci + 9); k++) {
      const n = j * near.nx + k, d = Math.hypot(k * 10 - 40 - x, j * 10 - 40 - y);
      if (d < near.v[n]) near.v[n] = d;
    }
  }
  const main = tracks.find(t => !t.loop);
  if (main) {                                            // A hill over a stretch of the main line
    let best = null, room = 42;
    for (let s = 160; s < main.line.len - 160; s += 25) {
      const [x, y, a] = main.line.at(s);
      if (x < 90 || y < 80 || x > W - 90 || y > H - 110) continue;
      const r = Math.min((field.at(x, y) - 14) / 1.12, iconDist(x, y) - 20, 84) - rnd() * 4;
      if (r > room) { room = r; best = { x, y, a, r, seed: rnd() * 1e6 | 0, track: main }; }
    }
    tunnel = best;
  }
  const hillDist = (x, y) => tunnel ? Math.hypot(x - tunnel.x, y - tunnel.y) - tunnel.r * 1.25 : 1e4;
  for (const t of tracks) {                              // A station on the straightest stretch in view
    const L = t.line, half = 48;
    let best = null, least = 0.5;
    for (let s = 60; s < L.len - 60; s += 20) {
      const [x, y, a] = L.at(s), p = L.at(s - half), q = L.at(s + half), bend = Math.abs(turnTo(p[2], a)) + Math.abs(turnTo(a, q[2])) + rnd() * 0.12;
      if (bend > least || x < 60 || y < 50 || x > W - 60 || y > H - 90 || hillDist(x, y) < 70) continue;
      for (const side of [1, -1]) {
        const u = x - Math.sin(a) * 30 * side, v = y + Math.cos(a) * 30 * side;
        if (iconDist(u, v) > 34 && field.at(u, v) > (t.loop ? -30 : 16)) { least = bend; best = { s, side, x, y, a, track: t, half }; break; }
      }
    }
    if (best) { stations.push(best); t.station = best; }
  }
  const stationDist = (x, y) => Math.min(1e4, ...stations.map(s => Math.hypot(x - s.x + Math.sin(s.a) * 24 * s.side, y - s.y - Math.cos(s.a) * 24 * s.side) - 62));
  const S2 = SEASONS[P.season | 0];
  for (const v of villages) {
    if (v.pond) { ponds.push([v.x + 14, v.y + 8, 25, 16, rnd() * 3]); }
    for (let i = 0; i < 80 && houses.filter(h => h.v === v).length < 5 + v.r / 22; i++) {
      const a = rnd() * TAU, q = Math.sqrt(rnd()) * v.r * 0.74, x = v.x + Math.cos(a) * q, y = v.y + Math.sin(a) * q;
      if (field.at(x, y) > -26 || near.at(x, y) < 27 || stationDist(x, y) < 0 || ponds.some(p => Math.hypot(p[0] - x, p[1] - y) < 42) || houses.some(h => Math.hypot(h.x - x, h.y - y) < 31)) continue;
      houses.push({ x, y, a: (rnd() * 4 | 0) * Math.PI / 2 + (rnd() - 0.5) * 0.35 + v.turn, w: 21 + rnd() * 8, h: 15 + rnd() * 4, c: S2.roof[rnd() * 3 | 0], v, church: !houses.some(h => h.v === v) && !v.pond });
    }
    const near2 = houses.filter(h => h.v === v);
    for (const h of near2) paths.push([[h.x, h.y], [lerp(h.x, v.x, 0.5) + (rnd() - 0.5) * 16, lerp(h.y, v.y, 0.5) + (rnd() - 0.5) * 16], [v.x, v.y]]);
  }
  for (let i = 0; i < W * H / 90000; i++) {              // Plowed fields
    const s = findSpot(rnd, 40, 58, (x, y) => Math.min(field.at(x, y) + (field.at(x, y) < 0 ? -99 : 0), near.at(x, y) + 4, hillDist(x, y), stationDist(x, y) + 20, iconDist(x, y) - 30, ...patches.map(p => Math.hypot(p.x - x, p.y - y) - p.r)), 20);
    if (s) patches.push({ x: s[0], y: s[1], r: 38 + rnd() * 14, a: rnd() * 3, c: S2.field[rnd() * 3 | 0], n: 0.65 + rnd() * 0.4 });
  }
  for (let i = W * H / 700 * P.trees; i > 0; i--) {
    const x = rnd() * (W + 20) - 10, y = rnd() * (H + 20) - 10, r = 6.5 + rnd() * 7.5;
    if (noise(x / 95 + 3, y / 95 + seed % 71) < 0.5 + (rnd() < 0.12 ? -0.5 : 0)) continue;
    if (near.at(x, y) < 17 + r || iconDist(x, y) < Math.min(S * 0.5, 26) + r || hillDist(x, y) < -8 || stationDist(x, y) < r - 14) continue;
    if (houses.some(h => Math.hypot(h.x - x, h.y - y) < 19 + r) || ponds.some(p => Math.hypot(p[0] - x, p[1] - y) < 28 + r) || patches.some(p => Math.hypot(p.x - x, p.y - y) < p.r + r)) continue;
    trees.push([x, y, r, S2.tree[rnd() * 3 | 0], rnd() < 0.4]);
  }
  trees.sort((a, b) => a[1] - b[1]);
  trains = [];
  const order = tracks.slice().sort((a, b) => a.loop - b.loop || b.line.len - a.line.len);
  order.slice(0, P.trains).forEach((t, i) => {
    const cars = t.loop ? clamp(t.line.len / 230 | 0, 2, 4) : 5;
    trains.push({ id: 't' + i, t, s: t.loop ? rnd() * t.line.len : rnd() * t.line.len * 0.6, v: 0, cars, c: LIVERY[(i + seed) % 4], steam: i % 3 !== 1, hold: 0, dir: rnd() < 0.5 ? 1 : -1, last: null, puff: 0, gone: 0 });
  });
}

/* ---------------------------------------------------------------- Still scenery */

function paintTrack(g, L) {
  const pts = L.pts, closed = L.closed;
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = 'rgba(70,60,40,.2)'; g.lineWidth = 22; g.save(); g.translate(1.5, 2.5); trace(g, pts, closed); g.stroke(); g.restore();
  g.strokeStyle = '#b3a68f'; g.lineWidth = 19; trace(g, pts, closed); g.stroke();
  g.strokeStyle = '#c8bca6'; g.lineWidth = 14; g.stroke();
  const rnd = rngOf(pts.length);
  for (let i = 0; i < pts.length * 3; i++) { const p = pts[rnd() * pts.length | 0]; g.fillStyle = rnd() < 0.5 ? 'rgba(110,98,80,.42)' : 'rgba(255,250,238,.45)'; g.fillRect(p[0] + (rnd() - 0.5) * 17, p[1] + (rnd() - 0.5) * 17, 1.4, 1.4); }
  g.strokeStyle = '#6d4f38'; g.lineWidth = 2.5; g.lineCap = 'butt'; g.beginPath();
  for (let s = 3; s < L.len; s += 7) { const [x, y, a] = L.at(s), u = -Math.sin(a) * 6.8, v = Math.cos(a) * 6.8; g.moveTo(x - u, y - v); g.lineTo(x + u, y + v); }
  g.stroke();
  for (const [c, w] of [['#565c62', 2.1], ['#d5dadd', 0.9]]) for (const o of [-GAUGE / 2, GAUGE / 2]) {
    g.strokeStyle = c; g.lineWidth = w;
    trace(g, pts.map((p, i) => { const a = L.at(i * L.gap)[2]; return [p[0] - Math.sin(a) * o, p[1] + Math.cos(a) * o]; }), closed); g.stroke();
  }
}
function paintHouse(g, h) {
  const { w } = h, d = h.h, c = rgbOf(h.c);
  g.save(); g.translate(h.x + 4, h.y + 6); g.rotate(h.a); g.fillStyle = 'rgba(40,40,20,.24)'; g.fillRect(-w / 2, -d / 2, w, d); g.restore();
  g.save(); g.translate(h.x, h.y); g.rotate(h.a);
  g.fillStyle = '#f3e8d2'; g.fillRect(-w / 2 + 1, -d / 2 - 1, w - 2, d + 2);
  const up = Math.cos(h.a) >= 0 ? 1 : -1;
  g.fillStyle = css(mix(c, [255, 255, 255], 0.2)); g.fillRect(-w / 2, up > 0 ? -d / 2 : 0, w, d / 2);
  g.fillStyle = css(mix(c, [30, 20, 30], 0.18)); g.fillRect(-w / 2, up > 0 ? 0 : -d / 2, w, d / 2);
  g.strokeStyle = 'rgba(40,20,20,.16)'; g.lineWidth = 0.7; g.beginPath(); for (let x = -w / 2 + 3; x < w / 2; x += 3.4) { g.moveTo(x, -d / 2); g.lineTo(x, d / 2); } g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(w / 2, 0); g.stroke();
  if (h.church) { g.fillStyle = 'rgba(40,40,20,.24)'; g.fillRect(w / 2 - 1, -4, 14, 14); g.fillStyle = '#e9ddc6'; g.fillRect(w / 2 - 3, -6.5, 13, 13); g.fillStyle = '#5d7382'; g.beginPath(); g.moveTo(w / 2 - 3, -6.5); g.lineTo(w / 2 + 10, -6.5); g.lineTo(w / 2 + 3.5, 0); g.fill(); g.fillStyle = '#45596a'; g.beginPath(); g.moveTo(w / 2 + 10, -6.5); g.lineTo(w / 2 + 10, 6.5); g.lineTo(w / 2 - 3, 6.5); g.lineTo(w / 2 + 3.5, 0); g.fill(); }
  else { g.fillStyle = '#8b5a48'; g.fillRect(w * 0.18, -d * 0.36, 4, 4); g.fillStyle = '#4a2f28'; g.fillRect(w * 0.18 + 1, -d * 0.36 + 1, 2, 2); }
  g.restore();
}
function paintTree(g, [x, y, r, c, pine]) {
  const k = rgbOf(c), snow = P.season === 2;
  if (pine) {
    g.fillStyle = css(mix(k, [20, 40, 40], 0.35));
    for (const [q, f] of [[1, 0.35], [0.72, 0.1], [0.42, -0.18]]) {
      g.fillStyle = css(f > 0 ? mix(k, [20, 40, 45], f) : mix(k, snow ? [255, 255, 255] : [240, 250, 170], -f * 2));
      g.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + x, s = r * q * (i & 1 ? 0.72 : 1.05); g.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); } g.fill();
    }
    return;
  }
  g.fillStyle = css(mix(k, [20, 40, 40], 0.24)); disc(g, x, y, r);
  g.fillStyle = css(k); disc(g, x - r * 0.12, y - r * 0.16, r * 0.8);
  g.fillStyle = css(mix(k, snow ? [255, 255, 255] : [250, 250, 180], snow ? 0.75 : 0.3)); disc(g, x - r * 0.3, y - r * 0.34, r * 0.42); disc(g, x + r * 0.22, y - r * 0.38, r * 0.2);
}
function paintStation(g, s) {
  const c = LIVERY[(stations.indexOf(s) + 1) % 4][0];
  g.translate(s.x, s.y); g.rotate(s.a); g.scale(1, s.side);
  g.fillStyle = 'rgba(40,40,20,.2)'; g.fillRect(-48, 13, 100, 32);
  g.fillStyle = '#d9cdb7'; g.fillRect(-50, 11, 100, 14); g.fillStyle = '#f5f0e4'; g.fillRect(-50, 11, 100, 2);
  g.strokeStyle = 'rgba(120,100,70,.35)'; g.lineWidth = 0.7; g.beginPath(); for (let x = -44; x < 50; x += 7) { g.moveTo(x, 13); g.lineTo(x, 25); } g.stroke();
  g.fillStyle = '#f3e8d2'; g.fillRect(-27, 24, 54, 20);
  g.fillStyle = css(mix(c, [255, 255, 255], 0.16)); g.fillRect(-30, 22, 60, 12); g.fillStyle = css(mix(c, [20, 10, 20], 0.16)); g.fillRect(-30, 34, 60, 12);
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-30, 34); g.lineTo(30, 34); g.stroke();
  g.fillStyle = '#fdfaf0'; disc(g, 0, 34, 5.5); g.strokeStyle = '#3a3a3a'; g.lineWidth = 0.9; g.beginPath(); g.arc(0, 34, 5.5, 0, TAU); g.moveTo(0, 34); g.lineTo(0, 30.5); g.moveTo(0, 34); g.lineTo(2.6, 34.6); g.stroke();
  for (const x of [-41, 41]) { g.fillStyle = '#7a4d33'; g.fillRect(x - 5, 17, 10, 3.4); }
  const rnd = rngOf(s.s | 0);
  for (let i = 0; i < 4; i++) { const x = -38 + rnd() * 76, y = 15 + rnd() * 6; g.fillStyle = css(LIVERY[rnd() * 4 | 0][0]); disc(g, x, y, 2.6); g.fillStyle = ['#5a3a28', '#2d2522', '#d9a860'][rnd() * 3 | 0]; disc(g, x, y, 1.5); }
}
function stillRail(g) {
  const C = SEASONS[P.season | 0], a = rgbOf(C.grass), b = rgbOf(C.grass2), rnd = rngOf(seed + 3), w = Math.ceil(W / 5), h = Math.ceil(H / 5), l = layerOf(w, h), m = l.getContext('2d'), img = m.createImageData(w, h);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) { const c = mix(a, b, clamp(fbm(i / 30, j / 30) * 1.8 - 0.4, 0, 1)); img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255; }
  m.putImageData(img, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(l, 0, 0, w * 5, h * 5);
  const dark = mix(b, [30, 60, 40], 0.3), light = mix(a, [255, 255, 230], 0.45);
  for (let i = W * H / 330; i > 0; i--) { const x = rnd() * W, y = rnd() * H; g.strokeStyle = css(rnd() < 0.5 ? dark : light, 0.38); g.lineWidth = 1; g.beginPath(); g.moveTo(x - 1.6, y - 3); g.lineTo(x, y); g.lineTo(x + 1.8, y - 3.4); g.stroke(); }
  if (P.season === 0) for (let i = W * H / 5200; i > 0; i--) { g.fillStyle = ['#fff', '#ffe36b', '#f3a7bd'][rnd() * 3 | 0]; disc(g, rnd() * W, rnd() * H, 1.2 + rnd() * 0.5); }
  for (const p of patches) {
    g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.beginPath(); g.roundRect(-p.r, -p.r * p.n * 0.8, p.r * 2, p.r * p.n * 1.6, 9); g.fillStyle = css(rgbOf(p.c)); g.fill(); g.clip();
    g.strokeStyle = css(mix(rgbOf(p.c), [90, 70, 30], 0.35), 0.6); g.lineWidth = 1.8; g.beginPath(); for (let x = -p.r; x < p.r; x += 6) { g.moveTo(x, -60); g.lineTo(x, 60); } g.stroke(); g.restore();
    g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.strokeStyle = css(dark, 0.45); g.lineWidth = 1.5; g.beginPath(); g.roundRect(-p.r, -p.r * p.n * 0.8, p.r * 2, p.r * p.n * 1.6, 9); g.stroke(); g.restore();
  }
  g.lineCap = g.lineJoin = 'round';
  for (const [c, q] of [[mix(rgbOf(C.path), [90, 70, 40], 0.25), 8], [rgbOf(C.path), 6]]) { g.strokeStyle = css(c); g.lineWidth = q; for (const p of paths) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); g.quadraticCurveTo(p[1][0], p[1][1], p[2][0], p[2][1]); g.stroke(); } }
  for (const [x, y, r, s, t] of ponds) {
    g.fillStyle = css(rgbOf(C.path)); g.beginPath(); g.ellipse(x, y, r + 4, s + 4, t, 0, TAU); g.fill(); g.fillStyle = css(rgbOf(C.water)); g.beginPath(); g.ellipse(x, y, r, s, t, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - 9, y - 3); g.lineTo(x, y - 3); g.moveTo(x - 2, y + 4); g.lineTo(x + 8, y + 4); g.stroke();
  }
  for (const t of tracks) paintTrack(g, t.line);
  for (const s of stations) { g.save(); paintStation(g, s); g.restore(); }
  for (const p of trees) { g.fillStyle = 'rgba(30,45,20,.24)'; g.beginPath(); g.ellipse(p[0] + p[2] * 0.4, p[1] + p[2] * 0.55, p[2], p[2] * 0.9, 0, 0, TAU); g.fill(); }
  for (const x of houses) paintHouse(g, x);
  for (const p of trees) paintTree(g, p);
  if (NIGHT) nightRail(g);
}
function nightRail(g) {
  dusk(g.canvas, DARK);
  const k = P.glow, spot = (x, y, r, a) => shine(g, x, y, r, WARM, a * k);
  const pane = (x, y, w, h) => { g.fillStyle = 'rgba(255,214,122,' + clamp(0.95 * k, 0, 1) + ')'; g.fillRect(x, y, w, h); };
  for (const h of houses) {
    if (hash2(h.x | 0, h.y | 0) < 0.14) continue;        // Somebody is always asleep
    const c = Math.cos(h.a), s = Math.sin(h.a);
    for (const side of [-1, 1]) spot(h.x - s * side * h.h * 0.7, h.y + c * side * h.h * 0.7, 23, 0.5);
    g.save(); g.translate(h.x, h.y); g.rotate(h.a);
    for (const side of [-1, 1]) for (const x of [-0.3, 0.12]) pane(h.w * x, side > 0 ? h.h / 2 - 0.6 : -h.h / 2 - 1.6, 4.4, 2.2);
    g.restore();
  }
  for (const v of villages) { spot(v.x, v.y, 52, 0.5); if (!v.pond) { g.fillStyle = '#fff0c4'; disc(g, v.x, v.y, 1.8 * Math.min(1, k)); } }
  for (const s of stations) {
    g.save(); g.translate(s.x, s.y); g.rotate(s.a); g.scale(1, s.side);
    spot(0, 24, 74, 0.35);
    for (const x of [-34, 0, 34]) { spot(x, 18, 30, 0.75); g.fillStyle = 'rgba(255,244,208,' + Math.min(1, k) + ')'; disc(g, x, 21, 1.9); }
    g.restore();
  }
}
function paintHill(g) {
  const { x, y, r } = tunnel, C = SEASONS[P.season | 0], rnd = rngOf(tunnel.seed), top = mix(rgbOf(C.grass), [255, 255, 240], 0.15), low = mix(rgbOf(C.grass2), [40, 70, 50], 0.32), pts = [];
  for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, q = r * (0.93 + 0.13 * rnd()); pts.push([x + Math.cos(a) * q * 1.08, y + Math.sin(a) * q]); }
  const edge = soften(pts, 2, true);
  g.fillStyle = 'rgba(40,50,20,.25)'; g.save(); g.translate(7, 10); trace(g, edge, true); g.fill(); g.restore();
  const L = tunnel.track.line, s0 = (() => { let b = 0, n = 1e9; L.pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < n) { n = d; b = i * L.gap; } }); return b; })();
  for (const d of [-1, 1]) {                             // Stone mouths where the line goes in
    let s = s0; for (let i = 0; i < 60; i++) { const p = L.at(s); if (Math.hypot(p[0] - x, p[1] - y) > r * 0.97) break; s += 3 * d; }
    const [u, v, a] = L.at(s - 4 * d);
    g.save(); g.translate(u, v); g.rotate(a + (d < 0 ? Math.PI : 0)); g.fillStyle = '#9b9385'; g.beginPath(); g.roundRect(-12, -17, 18, 34, 4); g.fill(); g.fillStyle = '#6f685d'; g.fillRect(3, -17, 3, 34); g.fillStyle = '#1d1a18'; g.fillRect(-1, -9.5, 7.5, 19); g.restore();
  }
  for (let i = 0; i < 6; i++) {
    const k = 1 - i * 0.155;
    g.fillStyle = css(mix(low, top, i / 5)); trace(g, soften(edge.map(([a, b]) => [x + (a - x) * k - i * 2, y + (b - y) * k - i * 2.6]), 1, true), true);
    if (i) g.fill(); else { g.save(); const cut = new Path2D(); cut.rect(x - 200, y - 200, 400, 400); for (const d of [-1, 1]) { let s = s0; for (let q = 0; q < 60; q++) { const p = L.at(s); if (Math.hypot(p[0] - x, p[1] - y) > r * 0.97) break; s += 3 * d; } const p = L.at(s); cut.moveTo(p[0] + 11, p[1]); cut.arc(p[0], p[1], 11, 0, TAU); } g.clip(cut, 'evenodd'); trace(g, edge, true); g.fill(); g.restore(); }
  }
  for (let i = 0; i < 9; i++) { const a = rnd() * TAU, q = Math.sqrt(rnd()) * r * 0.62; paintTree(g, [x + Math.cos(a) * q - 6, y + Math.sin(a) * q - 8, 6 + rnd() * 6, C.tree[rnd() * 3 | 0], rnd() < 0.6]); }
}

/* ---------------------------------------------------------------- Trains */

const CAR = 31;                      // Length of one car with its coupling
function stepRail(dt) {
  for (const t of trains) {
    const L = t.t.line, st = t.t.station, whole = t.cars * CAR;
    if (t.gone > 0) { t.gone -= dt; if (t.gone <= 0) { t.dir = Math.random() < 0.5 ? 1 : -1; t.s = t.dir > 0 ? 0 : L.len; t.last = null; } continue; }
    let want = 58 * P.pace;
    if (t.hold > 0) { t.hold -= dt; want = 0; }
    else if (st && t.last !== st) {                      // Brakes in time and stops with the middle of the train at the platform
      const goal = st.s + t.dir * whole / 2, togo = L.closed ? (((goal - t.s) * t.dir % L.len) + L.len) % L.len : (goal - t.s) * t.dir;
      if (togo >= 0 && togo < 150) want = Math.min(want, 5 + togo * 0.9);
      if (togo >= 0 && togo < 2.5) { t.hold = 5 + Math.random() * 6; t.last = st; t.v = 0; }
    } else if (st && L.closed && Math.abs((((t.s - st.s) * t.dir % L.len) + L.len) % L.len - L.len / 2) < 30) t.last = null;
    t.v += clamp(want - t.v, -70 * dt, 16 * dt);
    t.s += t.v * t.dir * dt;
    if (L.closed) t.s = ((t.s % L.len) + L.len) % L.len;
    else if (t.dir > 0 ? t.s - whole > L.len : t.s + whole < 0) { t.gone = 6 + Math.random() * 14; t.v = 0; }
    if (t.steam && P.smoke > 0 && (t.puff += dt * (0.8 + t.v / 22) * P.smoke) > 1) {
      t.puff = 0;
      const p = where(t, 7);
      if (p && !(tunnel && Math.hypot(p[0] - tunnel.x, p[1] - tunnel.y) < tunnel.r)) puffs.push({ id: 'p' + puffId++, x: p[0], y: p[1], t: 0, r: 2.6 + Math.random() * 1.6, vx: 6 + Math.random() * 5, vy: -9 - Math.random() * 5 });
    }
  }
  for (const p of puffs) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  puffs = puffs.filter(p => p.t < 2.6);
}
// Point on the track `back` pixels behind the nose; null when it has left the line
function where(t, back) {
  const s = t.s - back * t.dir, L = t.t.line;
  if (!L.closed && (s < 0 || s > L.len)) return null;
  const p = L.at(s);
  return t.dir > 0 ? p : [p[0], p[1], p[2] + Math.PI];
}
// At night each car is painted once, darkened, and then only turned and moved
function paintCar(g, t, i, p) {
  if (!NIGHT) { carShadow(g, p); g.translate(p[0], p[1]); g.rotate(p[2]); carBody(g, t, i); return; }
  const key = LIVERY.indexOf(t.c) + (i ? 'car' : t.steam ? 'steam' : 'nose') + sx;
  let art = carArt.get(key);
  if (!art) {
    if (carArt.size > 40) carArt.clear();
    art = layerOf(40 * sx * 2, 20 * sx * 2); const c = art.getContext('2d');
    c.setTransform(2 * sx, 0, 0, 2 * sx, 40 * sx, 20 * sx); carBody(c, t, i); dusk(art, 'rgb(106,120,158)'); carArt.set(key, art);
  }
  carShadow(g, p); g.translate(p[0], p[1]); g.rotate(p[2]); g.drawImage(art, -20, -10, 40, 20);
  g.fillStyle = 'rgba(255,214,122,' + clamp(P.glow, 0, 1) + ')';
  if (i) for (const y of [-6.4, 4.8]) for (const x of [-10, -3, 4]) g.fillRect(x, y, 5, 1.6);
  else { disc(g, 13, -3.4, 1.5); disc(g, 13, 3.4, 1.5); }
}
function paintBeam(g, p) {                               // Headlights on the track ahead
  g.translate(p[0], p[1]); g.rotate(p[2]); g.globalCompositeOperation = 'lighter';
  const f = g.createRadialGradient(12, 0, 2, 12, 0, 96), k = clamp(P.glow, 0, 1.5);
  f.addColorStop(0, 'rgba(255,226,150,' + Math.min(1, 0.62 * k) + ')'); f.addColorStop(0.4, 'rgba(255,210,120,' + 0.24 * k + ')'); f.addColorStop(1, 'rgba(255,200,100,0)');
  g.fillStyle = f; g.beginPath(); g.moveTo(12, -4); g.lineTo(104, -30); g.quadraticCurveTo(116, 0, 104, 30); g.lineTo(12, 4); g.fill();
}
function carShadow(g, p) {
  g.save(); g.translate(p[0] + 2, p[1] + 4); g.rotate(p[2]); g.fillStyle = 'rgba(30,30,15,.28)'; g.beginPath(); g.roundRect(-14, -6.5, 28, 13, 4); g.fill(); g.restore();
}
function carBody(g, t, i) {
  const [main, trim] = t.c;
  g.fillStyle = '#2b2b2e'; g.fillRect(-16.5, -1.2, 33, 2.4);
  if (i === 0 && t.steam) {
    g.fillStyle = '#26282c'; g.beginPath(); g.roundRect(-14, -6.5, 28, 13, 3); g.fill();
    g.fillStyle = css(main); g.beginPath(); g.roundRect(-6, -4.6, 19, 9.2, 4.6); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(-5, -2.8, 16, 1.8);
    g.strokeStyle = css(trim); g.lineWidth = 1.1; g.beginPath(); g.moveTo(0, -4.6); g.lineTo(0, 4.6); g.moveTo(4, -4.6); g.lineTo(4, 4.6); g.stroke();
    g.fillStyle = css(mix(main, [0, 0, 0], 0.3)); g.beginPath(); g.roundRect(-14, -7, 10, 14, 2); g.fill(); g.fillStyle = css(mix(main, [255, 255, 255], 0.12)); g.fillRect(-12.5, -5.5, 7, 11);
    g.fillStyle = '#17181a'; disc(g, 8.5, 0, 3); g.fillStyle = '#4a4d52'; disc(g, 8.5, 0, 1.7); g.fillStyle = '#e2b64e'; disc(g, 1.8, 0, 2);
  } else {
    const nose = i === 0;
    g.fillStyle = css(main); g.beginPath(); g.roundRect(-14, -6.8, 28, 13.6, nose ? [3, 7, 7, 3] : 3); g.fill();
    g.fillStyle = css(trim); g.beginPath(); g.roundRect(-12, -4.4, nose ? 20 : 24, 8.8, 2.5); g.fill();
    g.fillStyle = 'rgba(60,60,70,.32)'; for (const x of nose ? [-7, 0] : [-8, 0, 8]) g.fillRect(x - 2, -1.6, 4, 3.2);
    if (nose) { g.fillStyle = '#23323d'; g.beginPath(); g.roundRect(9, -4.4, 3, 8.8, 1.5); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(-13, -6.2, 25, 1.2);
  }
}
function actorsRail() {
  const list = [];
  if (NIGHT && P.glow > 0) for (const t of trains) {
    const p = t.gone > 0 ? null : where(t, 14);
    if (!p || p[0] < -120 || p[1] < -120 || p[0] > W + 120 || p[1] > H + 120) continue;
    if (tunnel && Math.hypot(p[0] - tunnel.x, p[1] - tunnel.y) < tunnel.r) continue;   // No light through the hill
    list.push({ id: t.id + 'beam', box: around(p[0] + Math.cos(p[2]) * 60, p[1] + Math.sin(p[2]) * 60, 62), key: t.s + P.glow * 1e5, paint: g => paintBeam(g, p) });
  }
  for (const t of trains) {
    if (t.gone > 0) continue;
    for (let i = t.cars - 1; i >= 0; i--) {
      const p = where(t, i * CAR + 14);
      if (!p || p[0] < -40 || p[1] < -40 || p[0] > W + 40 || p[1] > H + 40) continue;
      list.push({ id: t.id + i, box: around(p[0], p[1], 22), key: t.s, paint: g => paintCar(g, t, i, p) });
    }
  }
  if (tunnel) {
    const { x, y, r } = tunnel, m = r * 1.35 + 14, b = around(x, y, m);
    if (!hillArt || hillArt.k !== sx || hillArt.c !== P.season) { hillArt = layerOf(2 * m * sx, 2 * m * sy); hillArt.k = sx; hillArt.c = P.season; const h = hillArt.getContext('2d'); h.setTransform(sx, 0, 0, sy, -b[0] * sx, -b[1] * sy); paintHill(h); if (NIGHT) dusk(hillArt, DARK); }
    list.push({ id: 'hill', box: b, key: x + y * 3 + P.season * 1e5, paint: g => g.drawImage(hillArt, b[0], b[1], 2 * m, 2 * m) });
  }
  for (const p of puffs) list.push({ id: p.id, box: around(p.x, p.y, p.r + p.t * 4 + 1), key: p.t, paint(g) { g.fillStyle = (NIGHT ? 'rgba(142,156,204,' : 'rgba(255,255,255,') + 0.62 * (1 - p.t / 2.6) + ')'; disc(g, p.x, p.y, p.r + p.t * 4); } });
  return list;
}

runTheme({
  params: [                                              // Keep in sync with themes.json
    { key: 'sigma', min: 24, max: 110, value: 46, on: 'layout' },
    { key: 'trains', min: 1, max: 6, value: 4, on: 'layout' },
    { key: 'pace', min: 0.3, max: 2.5, value: 1, on: 'live' },
    { key: 'smoke', min: 0, max: 2, value: 1, on: 'live' },
    { key: 'trees', min: 0, max: 2, value: 1, on: 'layout' },
    { key: 'season', min: 0, max: 2, value: 0, on: 'layout' },
    ...(NIGHT ? [{ key: 'glow', min: 0, max: 1.5, value: 1, on: 'still' }] : []),
  ],
  warm: 6,
  layout: layoutRail,
  still: stillRail,
  step: stepRail,
  actors: actorsRail,
});
