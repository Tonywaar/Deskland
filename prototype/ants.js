// Deskland · Ant Colony. A cut through the ground. Sites (entrances, rooms, chambers around icons) are joined by tunnels into a graph.
// ?night=1 is the same nest after dark: stars above, small lamps inside, glowing mushrooms, and fireflies over the grass.
// An ant always walks a graph edge or the surface. A dig edge grows a little with every load of soil that is carried out.
'use strict';

let nodes = [], edges = [], rooms = [], rings = [], doors = [], digs = [], ants = [], food = [], crumbs = [];
let soilArt = null, soilTag = '', queen = null, store = null, nursery = null, stock = 14, nextFood = 0, foodId = 0, nextMeal = 0, extras = [];
const TUNNEL = 15, LAMP = 0xffa63d;
let flies = [], foodArt = new Map();
const soilNow = () => { const c = rgbOf(P.soil); return NIGHT ? [c[0] * 0.5, c[1] * 0.47, c[2] * 0.62] : c; };   // Matches the dusk() color below

// Ground level. It rises off the screen above icons that sit near the top, so those chambers are still underground.
function groundAt(x) {
  let y = 74 + 26 * (fbm(x / 240 + seed % 83, 4) - 0.5);
  for (const ic of icons) y = smin(y, ic.y - P.sigma - 40 + 0.5 * Math.max(0, Math.abs(x - ic.x - ic.w / 2) - ic.w / 2 - P.sigma), 40);
  return Math.max(y, -46);
}

/* ---------------------------------------------------------------- Plan */

const node = (x, y, kind) => { const n = { x, y, kind, links: [], n: nodes.length }; nodes.push(n); return n; };
function edge(a, b, pts, kind) {
  const e = { a, b, line: lineOf(pts, 3), kind, dug: 0 };
  e.dug = kind === 'dig' ? 0 : e.line.len;
  edges.push(e); a.links.push(e); b.links.push(e);
  return e;
}
function layoutAnts() {
  const rnd = rngOf(seed);
  nodes = []; edges = []; rooms = []; rings = []; doors = []; digs = []; food = []; crumbs = []; extras = []; soilTag = '';
  const near = gridOf(9, 60, (x, y) => softDist(x, y, 40) - P.sigma + (noise(x / 34, y / 34) - 0.5) * 9);
  const sites = [];
  for (const loop of contours(near, 0)) {
    const outline = soften(loop, 3, true), inner = contours(gridSlice(near, loop), -P.sigma * 0.42)[0];
    const ring = lineOf(soften(inner || loop, 3, true), 3, true);
    const r = { kind: 'icons', outline, ring, gates: [] };
    rings.push(r); sites.push(r);
  }
  const depth = (x, y) => y - groundAt(x);
  const kinds = ['store', 'queen', 'nursery', 'garden', 'seeds', 'rest', 'rest'];
  const want = Math.round(clamp(W * H / 210000 * P.rooms, 3, 12));
  for (let i = 0; i < want; i++) {
    const w = 46 + rnd() * 24, s = findSpot(rnd, w + 14, w + 60 * rnd() + 24, (x, y) => Math.min(near.at(x, y), (depth(x, y) - 24) * 1.2, (H - 62 - y) * 1.3, ...rooms.map(r => Math.hypot((x - r.x) * 0.8, (y - r.y) * 1.25) - r.w - 20)), w + 6);
    if (!s) break;
    const h = w * (0.5 + rnd() * 0.12), pts = [], z = rnd() * 99;
    for (let k = 0; k < 30; k++) { const a = k / 30 * TAU, q = 0.93 + 0.2 * (noise(Math.cos(a) * 1.6 + z, Math.sin(a) * 1.6 + z) - 0.3), up = Math.sin(a); pts.push([s[0] + Math.cos(a) * w * q, s[1] + (up > 0 ? Math.min(up * 1.3, 0.82) : up) * h * q]); }
    const r = { kind: kinds[i] || 'rest', x: s[0], y: s[1], w, h, floor: s[1] + h * 0.8, outline: soften(pts, 1, true), seed: rnd() * 1e6 | 0 };
    r.node = node(r.x, r.y + h * 0.42, r.kind);
    rooms.push(r); sites.push(r);
  }
  store = rooms.find(r => r.kind === 'store'); nursery = rooms.find(r => r.kind === 'nursery');
  const q = rooms.find(r => r.kind === 'queen');
  queen = q ? { x: q.x, y: q.floor - 15 } : null;
  for (let i = 0; i < 60 && doors.length < clamp(W / 620 | 0, 2, 4); i++) {
    const x = 50 + rnd() * (W - 100), y = groundAt(x);
    if ((y < 40 && i < 45) || doors.some(d => Math.abs(d.x - x) < W * 0.17) || near.at(x, y + 30) < 20) continue;
    const d = { kind: 'door', x, y, node: node(x, y - 2, 'door'), soil: 6 + rnd() * 8 };
    doors.push(d); sites.push(d);
  }
  const soft = gridOf(12, 48, (x, y) => {
    const d = near.at(x, y);
    if (iconDist(x, y) < 1 || depth(x, y) < 0 || x < -20 || y > H - 20) return Infinity;
    if (d < 8 || depth(x, y) < 22) return 34;            // Only to get in or out
    let c = 1 + 5 * noise(x / 52, y / 40 + seed % 61) + 26 / d;
    for (const r of rooms) { const e = Math.hypot((x - r.x) / (r.w + 14), (y - r.y) / (r.h + 14)); if (e < 1) c += 9; }
    return c;
  });
  const gate = (site, x, y) => {                         // Where a tunnel meets this site
    if (site.node) return site.node;
    let best = 0, least = 1e9;
    site.ring.pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y) + (p[0] < 6 || p[1] < 6 || p[0] > W - 6 || p[1] > H - 40 ? 1e4 : 0); if (d < least) { least = d; best = i; } });
    const old = site.gates.find(g => Math.abs(g.i - best) * 3 < 40);
    if (old) return old.node;
    const n = node(...site.ring.pts[best], 'gate');
    site.gates.push({ i: best, node: n });
    return n;
  };
  const middle = s => s.ring ? s.outline[0] : [s.x, s.y];
  const gap = (a, b) => {
    if (a.ring && b.ring) return 0.9 * Math.min(...a.ring.pts.filter((p, i) => !(i % 9)).map(p => Math.min(...b.ring.pts.filter((q, i) => !(i % 9)).map(q => Math.hypot(p[0] - q[0], p[1] - q[1])))));
    if (b.ring) return gap(b, a);
    if (a.ring) return Math.min(...a.ring.pts.map(p => Math.hypot(p[0] - b.x, p[1] - b.y)));
    return Math.hypot(a.x - b.x, a.y - b.y) + (a.kind === 'door' && b.kind === 'door' ? 1e4 : 0);
  };
  const join2 = (a, b) => {
    const pa = middle(a), g1 = gate(b, ...(a.ring ? pa : [a.x, a.y])), g0 = gate(a, g1.x, g1.y), g2 = a.ring ? gate(b, g0.x, g0.y) : g1;
    const path = route(soft, soft.v, g0.x, g0.y, g2.x, g2.y);
    if (!path) return false;
    path[0] = [g0.x, g0.y]; path[path.length - 1] = [g2.x, g2.y];
    edge(g0, g2, soften(path, 6), 'tunnel');
    return true;
  };
  // Nearest-first tree over all sites, then a few shortcuts
  const done = sites.slice(0, 1), left = sites.slice(1), pairs = new Set();
  const key = (a, b) => sites.indexOf(a) + ':' + sites.indexOf(b);
  while (left.length) {
    let best = null, least = 1e9;
    for (const a of done) for (const b of left) { const d = gap(a, b); if (d < least && !pairs.has(key(a, b))) { least = d; best = [a, b]; } }
    if (!best) break;
    pairs.add(key(...best)); pairs.add(key(best[1], best[0]));
    if (join2(...best)) { done.push(best[1]); left.splice(left.indexOf(best[1]), 1); }
  }
  for (let i = 0; i < 40 && extras.length < 1 + sites.length / 4; i++) {
    const a = done[rnd() * done.length | 0], b = done[rnd() * done.length | 0];
    if (a === b || pairs.has(key(a, b)) || gap(a, b) > 420) continue;
    pairs.add(key(a, b)); pairs.add(key(b, a));
    if (join2(a, b)) extras.push(1);
  }
  for (const r of rings) {                               // Walkways around the icons, from gate to gate
    r.gates.sort((a, b) => a.i - b.i);
    const p = r.ring.pts, n = p.length, m = r.gates.length;
    if (m === 1) { const g = r.gates[0], far = node(...p[(g.i + (n >> 1)) % n], 'gate'); r.gates.push({ i: (g.i + (n >> 1)) % n, node: far }); r.gates.sort((a, b) => a.i - b.i); }
    r.gates.forEach((g, k) => { const h = r.gates[(k + 1) % r.gates.length], pts = []; for (let i = g.i; ; i = (i + 1) % n) { pts.push(p[i]); if (i === h.i && pts.length > 1) break; } if (pts.length > 1) edge(g.node, h.node, pts, 'ring'); });
  }
  const starts = nodes.filter(n => n.links.length && n.kind !== 'door');
  for (let i = 0; i < 40 && digs.length < 5 && starts.length; i++) {   // Galleries still to dig
    const s = findSpot(rnd, 26, 52, (x, y) => Math.min(near.at(x, y), depth(x, y) - 20, H - 66 - y, ...rooms.map(r => Math.hypot((x - r.x) * 0.8, (y - r.y) * 1.2) - r.w), ...digs.map(d => Math.hypot(d.b.x - x, d.b.y - y) - 70), ...edges.filter(e => e.kind === 'tunnel').map(e => Math.min(...e.line.pts.filter((p, k) => !(k % 6)).map(p => Math.hypot(p[0] - x, p[1] - y))))), 40);
    if (!s) break;
    const a = starts.slice().sort((p, q) => Math.hypot(p.x - s[0], p.y - s[1]) - Math.hypot(q.x - s[0], q.y - s[1]))[0];
    const path = route(soft, soft.v, a.x, a.y, s[0], s[1]);
    if (!path || path.length < 5) continue;
    path[0] = [a.x, a.y];
    const e = edge(a, node(s[0], s[1], 'end'), soften(path, 6), 'dig');
    e.bulb = 17 + rnd() * 8;
    if (!digs.length) e.dug = e.line.len * 0.45;
    digs.push(e);
  }
  const homes = nodes.filter(n => n.links.some(e => e.kind !== 'dig'));
  ants = [];
  for (let i = 0; i < P.ants && homes.length; i++) {
    const at = homes[rnd() * homes.length | 0], role = i % 9 < 4 ? 'forage' : i % 9 < 6 ? 'dig' : i % 9 < 7 ? 'nurse' : 'roam';
    const a = { id: 'a' + i, at, x: at.x, y: at.y, a: rnd() * TAU, off: (rnd() - 0.5) * 6, v: 26 + rnd() * 14, walk: rnd() * 9, load: null, role, big: 0.88 + rnd() * 0.26, still: 0 };
    a.life = life(a, rnd() * 5);
    ants.push(a);
  }
}
// The part of a grid near one outline, so a walkway belongs to its own chamber
function gridSlice(grid, loop) {
  const x0 = Math.min(...loop.map(p => p[0])) - 12, x1 = Math.max(...loop.map(p => p[0])) + 12, y0 = Math.min(...loop.map(p => p[1])) - 12, y1 = Math.max(...loop.map(p => p[1])) + 12;
  const v = grid.v.slice();
  for (let j = 0, n = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++, n++) { const x = i * grid.cell - grid.margin, y = j * grid.cell - grid.margin; if (x < x0 || x > x1 || y < y0 || y > y1) v[n] = 99; }
  return Object.assign({}, grid, { v });
}

/* ---------------------------------------------------------------- Ground */

function paintNight(g) {
  dusk(g.canvas, 'rgb(128,120,158)');
  g.save(); g.beginPath(); g.moveTo(-10, -60); for (let x = -10; x <= W + 10; x += 6) g.lineTo(x, groundAt(x) + 1); g.lineTo(W + 10, -60); g.clip();
  g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgb(86,104,168)'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  const rnd = rngOf(seed + 31);
  for (let i = W / 9; i > 0; i--) { const x = rnd() * W, y = rnd() * 60; if (y > groundAt(x) - 24) continue; g.fillStyle = 'rgba(232,240,255,' + (0.3 + rnd() * 0.6) + ')'; disc(g, x, y, 0.5 + rnd() * rnd() * 1.1); }
  g.restore();
}
function paintSoil(g) {
  const soil = rgbOf(P.soil), w = Math.ceil(W / 3), h = Math.ceil(H / 3), l = layerOf(w, h), m = l.getContext('2d'), img = m.createImageData(w, h);
  const deep = mix(soil, [22, 14, 20], 0.42), warm = mix(soil, [214, 150, 84], 0.26), pale = mix(soil, [226, 200, 160], 0.2);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) {
    const x = i * 3, y = j * 3, n = fbm(x / 150, y / 110), d = y / H + (n - 0.5) * 0.34, band = noise(3, d * 9), c = mix(mix(soil, band > 0.5 ? warm : pale, Math.abs(band - 0.5) * 1.5), deep, clamp(d * 1.05 - 0.12, 0, 1)), k = 0.93 + 0.14 * noise(x / 6, y / 5);
    img.data[o] = c[0] * k; img.data[o + 1] = c[1] * k; img.data[o + 2] = c[2] * k; img.data[o + 3] = 255;
  }
  m.putImageData(img, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(l, 0, 0, w * 3, h * 3);
  const rnd = rngOf(seed + 21);
  for (let i = W * H / 260; i > 0; i--) { const r = 0.5 + rnd() * rnd() * 1.6; g.fillStyle = rnd() < 0.55 ? 'rgba(20,10,8,.22)' : 'rgba(255,226,180,.13)'; disc(g, rnd() * W, rnd() * H, r); }
  for (let i = W * H / 7600; i > 0; i--) {               // Pebbles
    const x = rnd() * W, y = rnd() * H, r = 3 + rnd() * rnd() * 11, a = rnd() * 3, t = 92 + rnd() * 62, c = mix([t + 12, t + 4, t - 6], soil, 0.35);
    g.fillStyle = 'rgba(16,8,8,.3)'; g.beginPath(); g.ellipse(x + 1, y + 2, r * 1.08, r * 0.8, a, 0, TAU); g.fill();
    g.fillStyle = css(c); g.beginPath(); g.ellipse(x, y, r, r * 0.72, a, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,246,225,.2)'; g.beginPath(); g.ellipse(x - r * 0.2, y - r * 0.24, r * 0.55, r * 0.3, a, 0, TAU); g.fill();
  }
  const clear = (x, y, r) => iconDist(x, y) > P.sigma + r && rooms.every(q => Math.hypot(x - q.x, (y - q.y) * 1.4) > q.w + r) && edges.every(e => e.line.pts.every((p, i) => i % 5 || Math.hypot(p[0] - x, p[1] - y) > r + 9)) && y > groundAt(x) + r + 10;
  for (let i = 0, n = 0; i < 160 && n < W * H / 330000; i++) {   // Old things in the ground
    const x = 40 + rnd() * (W - 80), y = rnd() * (H - 80), k = n % 4;
    if (!clear(x, y, 24)) continue;
    n++;
    g.save(); g.translate(x, y); g.rotate(rnd() * TAU); g.globalAlpha = 0.72; g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = g.fillStyle = css(mix([226, 206, 170], soil, 0.35));
    if (k === 0) { g.lineWidth = 3.4; g.beginPath(); for (let a = 0; a < 15; a += 0.2) g.lineTo(Math.cos(a) * (1.4 + a * 1.05), Math.sin(a) * (1.4 + a * 1.05)); g.stroke(); g.strokeStyle = css(mix(soil, [0, 0, 0], 0.35), 0.6); g.lineWidth = 0.9; g.beginPath(); for (let a = 5; a < 15; a += 0.42) { const r = 1.4 + a * 1.05; g.moveTo(Math.cos(a) * (r - 2.4), Math.sin(a) * (r - 2.4)); g.lineTo(Math.cos(a) * (r + 1.6), Math.sin(a) * (r + 1.6)); } g.stroke(); }
    if (k === 1) { g.lineWidth = 5; g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.stroke(); for (const s of [-1, 1]) { disc(g, 14 * s, -3.4, 4.2); disc(g, 14 * s, 3.4, 4.2); } }
    if (k === 2) { g.strokeStyle = g.fillStyle = css(mix([214, 164, 70], soil, 0.3)); g.lineWidth = 3; g.beginPath(); g.arc(-11, 0, 6, 0, TAU); g.moveTo(-5, 0); g.lineTo(16, 0); g.moveTo(11, 0); g.lineTo(11, 6); g.moveTo(16, 0); g.lineTo(16, 7); g.stroke(); }
    if (k === 3) { g.lineWidth = 1.8; g.beginPath(); g.moveTo(-17, 0); g.lineTo(9, 0); for (let q = -12; q < 7; q += 4) { const s = 7 - Math.abs(q + 2) * 0.35; g.moveTo(q, -s); g.lineTo(q + 2, 0); g.lineTo(q, s); } g.moveTo(-17, 0); g.lineTo(-23, -6); g.moveTo(-17, 0); g.lineTo(-23, 6); g.stroke(); g.beginPath(); g.moveTo(8, -5); g.lineTo(19, 0); g.lineTo(8, 5); g.fill(); g.fillStyle = css(deep); disc(g, 12, -1, 1.2); }
    g.restore();
  }
  g.lineCap = 'round';
  for (let i = W / 95; i > 0; i--) {                     // Roots
    let x = rnd() * W, y = groundAt(x) + 4, a = Math.PI / 2 + (rnd() - 0.5), t = 2.6 + rnd() * 2;
    if (y < 20) continue;
    g.strokeStyle = css(mix([222, 190, 140], soil, 0.42), 0.8);
    for (let k = 0; k < 16 && t > 0.4; k++) { const u = x + Math.cos(a) * 7, v = y + Math.sin(a) * 7; g.lineWidth = t; g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); if (k % 3 === 2) { g.moveTo(u, v); g.lineTo(u + (rnd() - 0.5) * 18, v + 7 + rnd() * 6); } g.stroke(); x = u; y = v; a += (rnd() - 0.5) * 0.8 + (Math.PI / 2 - a) * 0.1; t *= 0.88; }
  }
  const line = []; for (let x = -10; x <= W + 10; x += 6) line.push([x, groundAt(x)]);
  g.strokeStyle = css(mix(soil, [30, 18, 14], 0.5)); g.lineWidth = 16; trace(g, line.map(p => [p[0], p[1] + 5])); g.stroke();
  const sky = g.createLinearGradient(0, 0, 0, 90); sky.addColorStop(0, '#9fd3ea'); sky.addColorStop(1, '#e9f4e2');
  g.fillStyle = sky; trace(g, line.concat([[W + 10, -60], [-10, -60]]), true); g.fill();
  g.fillStyle = 'rgba(255,255,255,.7)'; for (let i = W / 380; i > 0; i--) { const x = rnd() * W, y = 8 + rnd() * 20; if (groundAt(x) > 50) for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x + k * 13 - 20, y + (k % 2) * 3, 13, 6, 0, 0, TAU); g.fill(); } }
  for (let x = -4; x < W + 4; x += 2.1) {
    const y = groundAt(x), s = 6 + rnd() * 9 + 5 * noise(x / 40, 9);
    if (y < -10 || doors.some(d => Math.abs(d.x - x) < 12)) continue;
    g.strokeStyle = ['#5f9a3c', '#7db648', '#4a8236', '#93c65a'][rnd() * 4 | 0]; g.lineWidth = 1.7; const lean = (rnd() - 0.5) * 8;
    g.beginPath(); g.moveTo(x, y + 3); g.quadraticCurveTo(x + lean * 0.2, y - s * 0.6, x + lean, y - s); g.stroke();
    if (rnd() < 0.014) { const c = ['#f2c23e', '#e8697d', '#ffffff', '#9a7be0'][rnd() * 4 | 0], t = y - s - 9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean, t); g.stroke(); g.fillStyle = c; for (let k = 0; k < 5; k++) disc(g, x + lean + Math.cos(k * 1.257) * 3, t + Math.sin(k * 1.257) * 3, 2.3); g.fillStyle = '#7a4a1c'; disc(g, x + lean, t, 1.8); }
  }
}
// Everything hollow, in one go: first all edges, then all insides, so crossings stay open
function carve(g) {
  const soil = soilNow(), edgeC = css(mix(soil, [24, 12, 12], 0.5)), lip = css(mix(soil, [255, 214, 158], NIGHT ? 0.2 : 0.34));
  const dark = mix(soil, [30, 17, 20], 0.66), lit = NIGHT ? clamp(P.glow, 0, 1.5) * 0.34 : 0;   // At night the nest is lit from inside
  const hollow = mix(dark, [150, 86, 40], lit), floor = mix(mix(soil, [44, 26, 24], 0.5), [178, 104, 46], lit);
  const tubes = edges.filter(e => e.kind !== 'ring' && e.dug > 3).map(e => ({ pts: e.dug >= e.line.len - 1 ? e.line.pts : e.line.pts.slice(0, Math.max(2, Math.ceil(e.dug / 3) + 1)), w: e.kind === 'dig' ? TUNNEL - 1.5 : TUNNEL }));
  const holes = rooms.concat(rings).map(r => r.outline), bulbs = digs.filter(e => e.dug >= e.line.len - 1);
  const all = (more, c) => {
    g.strokeStyle = g.fillStyle = c;
    for (const t of tubes) { g.lineWidth = t.w + more; trace(g, t.pts); g.stroke(); }
    for (const o of holes) { trace(g, o, true); g.fill(); if (more > 0) { g.lineWidth = more; g.stroke(); } }
    for (const b of bulbs) { g.beginPath(); g.ellipse(b.b.x, b.b.y, b.bulb * 1.3 + more / 2, b.bulb * 0.8 + more / 2, 0, 0, TAU); g.fill(); }
  };
  g.lineCap = g.lineJoin = 'round';
  g.save(); g.translate(0, 2.4); all(5, lip); g.restore();
  all(5, edgeC);
  all(0, css(hollow));
  g.save(); g.translate(0, 2.2); all(-6, css(floor)); g.restore();
  for (const r of rings) {                               // Icon chambers: a darker middle for the labels, a lit floor
    g.save(); trace(g, r.outline, true); g.clip();
    g.fillStyle = css(dark); g.fill();
    g.strokeStyle = css(floor, 0.55); g.lineWidth = Math.max(8, P.sigma * 0.9); g.save(); g.translate(0, -2); trace(g, r.outline, true); g.stroke(); g.restore();
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 7; g.save(); g.translate(0, 3); trace(g, r.outline, true); g.stroke(); g.restore();
    g.restore();
  }
  for (const d of doors) {                               // Mounds of carried soil by each entrance
    for (const s of [-1, 1]) { const w = 13 + Math.sqrt(d.soil) * 2.4, h = 5 + Math.sqrt(d.soil) * 1.5, x = d.x + s * (w * 0.72 + 7), y = groundAt(x) + 3; g.fillStyle = css(mix(soil, [214, 150, 84], 0.22)); g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.3, y - h * 1.9, x + w, y); g.fill(); const rnd = rngOf(d.x | 0); for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? 'rgba(30,14,10,.28)' : 'rgba(255,226,180,.28)'; const q = rnd() * 2 - 1; disc(g, x + q * w * 0.7, y - (1 - Math.abs(q)) * h * rnd() * 0.9, 1.2); } }
  }
  if (NIGHT) lamps(g);
  for (const r of rooms) furnish(g, r);
}
function lamps(g) {
  const k = P.glow;
  if (!k) return;
  const lamp = (x, y, r, a) => { shine(g, x, y, r, LAMP, a * k); g.fillStyle = 'rgba(255,240,196,' + Math.min(1, k) + ')'; disc(g, x, y, 1.7); };
  for (const r of rooms) if (r.kind === 'garden') { shine(g, r.x, r.floor - 12, r.w * 1.25, 0x6a8cff, 0.6 * k); }
    else { const y = r.y - r.h * 0.5; g.strokeStyle = 'rgba(20,10,10,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(r.x, y - r.h * 0.42); g.lineTo(r.x, y); g.stroke(); lamp(r.x, y, r.w * 1.3, 0.62); }
  for (const e of edges) if (e.kind !== 'ring') for (let s = 60; s < e.line.len - 30; s += 118) { if (e.kind === 'dig' && s > e.dug - 8) break; const p = e.line.at(s), up = Math.cos(p[2]) >= 0 ? 1 : -1; lamp(p[0] + Math.sin(p[2]) * 5 * up, p[1] - Math.cos(p[2]) * 5 * up, 36, 0.5); }
}
function furnish(g, r) {
  const rnd = rngOf(r.seed), y = r.floor;
  if (r.kind === 'nursery') for (let i = 0; i < 17; i++) { const k = i < 9 ? 0 : i < 14 ? 1 : 2, x = r.x - r.w * 0.5 + (i - [0, 9, 14][k]) * 9.5 + k * 5, v = y - 5 - k * 6.4; g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x + 1, v + 1.5, 5.2, 3.5, 0, 0, TAU); g.fill(); g.fillStyle = i % 4 ? '#f7edd6' : '#efdcb4'; g.beginPath(); g.ellipse(x, v, 5, 3.3, (rnd() - 0.5) * 0.7, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.75)'; disc(g, x - 1.6, v - 1.1, 0.9); }
  if (r.kind === 'garden') for (let i = 0; i < 11; i++) { const x = r.x - r.w * 0.66 + i * r.w * 0.132, h = 6 + rnd() * 13, v = y - 1 - Math.abs(i - 5) * 0.9, c = 3 + rnd() * 4; g.strokeStyle = '#efe6d2'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, v); g.lineTo(x, v - h); g.stroke(); g.fillStyle = ['#e9e0ff', '#c9b6f0', '#f6efe0'][i % 3]; g.beginPath(); g.arc(x, v - h, c, Math.PI, 0); g.closePath(); g.fill(); if (NIGHT) shine(g, x, v - h, c * 3.4, 0x7f9bff, 0.2 * P.glow); }
  if (r.kind === 'seeds') for (let i = 0; i < 26; i++) { const k = Math.floor(i / 9), x = r.x + (i % 9 - 4) * 8.4 + (rnd() - 0.5) * 4 + k * 2, v = y - 4 - k * 6; g.fillStyle = ['#d9b56a', '#b9853f', '#e6cf92', '#8d5e34'][rnd() * 4 | 0]; g.beginPath(); g.ellipse(x, v, 4.4, 2.9, rnd() * 3, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.3)'; disc(g, x - 1, v - 1, 0.9); }
  if (r.kind === 'queen') { g.fillStyle = 'rgba(214,170,96,.4)'; g.beginPath(); g.ellipse(r.x, y - 2, r.w * 0.62, 6, 0, 0, TAU); g.fill(); }
}
function stillAnts(g) {
  const c = g.canvas, tag = [c.width, c.height, P.soil].join();
  if (soilTag !== tag) { soilTag = tag; soilArt = layerOf(c.width, c.height); const s = soilArt.getContext('2d'); s.setTransform(sx, 0, 0, sy, 0, 0); paintSoil(s); if (NIGHT) paintNight(s); }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(soilArt, 0, 0); g.restore();
  carve(g);
}
// Dig progress or a bigger mound: paint one box of the ground again
function recut(box) {
  if (!soilArt || still.width !== soilArt.width || stale) return;
  const g = still.getContext('2d'), kx = still.width / W, ky = still.height / H, x = Math.floor(box[0] * kx), y = Math.floor(box[1] * ky), w = Math.ceil(box[2] * kx) - x, h = Math.ceil(box[3] * ky) - y;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.drawImage(soilArt, 0, 0);
  g.setTransform(kx, 0, 0, ky, 0, 0); carve(g); g.restore();
  touch(box);
}

/* ---------------------------------------------------------------- Ant lives */

let DT = 1 / 30;
const open = e => e.kind !== 'dig' || e.dug >= e.line.len - 1;
function pathTo(from, to) {
  const dist = new Map([[from, 0]]), via = new Map(), todo = [from];
  while (todo.length) {
    todo.sort((a, b) => dist.get(b) - dist.get(a));
    const n = todo.pop();
    if (n === to) break;
    for (const e of n.links) {
      if (!open(e)) continue;
      const m = e.a === n ? e.b : e.a, d = dist.get(n) + e.line.len;
      if (d < (dist.has(m) ? dist.get(m) : 1e9)) { dist.set(m, d); via.set(m, [e, n]); if (!todo.includes(m)) todo.push(m); }
    }
  }
  if (from !== to && !via.has(to)) return null;
  const out = [];
  for (let n = to; n !== from;) { const [e, p] = via.get(n); out.push([e, e.a === p]); n = p; }
  return out.reverse();
}
function* hold(a, secs) { for (let t = secs; t > 0; t -= DT) { a.still = 1; yield; } a.still = 0; }
function place(a, x, y) {
  const dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy);
  if (d > 0.05) { a.a += clamp(turnTo(a.a, Math.atan2(dy, dx)), -9 * DT, 9 * DT); const m = Math.min(d, a.v * 1.6 * P.pace * DT + d * 0.08); a.x += dx / d * m; a.y += dy / d * m; a.walk += m; }
  return d;
}
function* along(a, e, from, to) {
  const way = Math.sign(to - from) || 1;
  for (let s = from; (to - s) * way > 0;) {
    s += way * a.v * P.pace * (0.85 + 0.3 * noise(T * 0.7, a.off * 9)) * (a.load ? 0.82 : 1) * DT;
    const p = e.line.at(clamp(s, 0, e.line.len)), o = a.off * way;
    place(a, p[0] - Math.sin(p[2]) * o, p[1] + Math.cos(p[2]) * o);
    yield;
  }
}
function* goTo(a, to) {
  const p = pathTo(a.at, to);
  if (!p) return false;
  for (const [e, ahead] of p) { yield* along(a, e, ahead ? 0 : e.line.len, ahead ? e.line.len : 0); a.at = ahead ? e.b : e.a; }
  return true;
}
function* overland(a, x) {                               // Over the grass
  while (Math.abs(a.x - x) > 2) { const u = a.x + clamp(x - a.x, -8, 8); place(a, u, groundAt(u) - 3); yield; }
}
const pick = l => l[Math.random() * l.length | 0];
function* life(a, late) {
  yield* hold(a, late);
  for (;;) {
    let ok = false;
    if (a.role === 'forage') ok = yield* forage(a);
    else if (a.role === 'dig') ok = yield* dig(a);
    else if (a.role === 'nurse' && nursery) ok = yield* nurse(a);
    if (!ok) { a.load = null; yield* goTo(a, pick(nodes.filter(n => n.links.some(open)))); }
    yield* hold(a, 0.5 + Math.random() * 3);
  }
}
function* forage(a) {
  const f = pick(food.filter(q => q.left > 0 && q.age > 2));
  if (!f || !store || !doors.length) return false;
  const d = doors.slice().sort((p, q) => Math.abs(p.x - f.x) - Math.abs(q.x - f.x))[0];
  if (!(yield* goTo(a, d.node))) return false;
  yield* overland(a, f.x + (Math.random() - 0.5) * 16);
  if (f.left > 0) { yield* hold(a, 1 + Math.random()); if (f.left > 0) { f.left--; a.load = f.kind; } }
  yield* overland(a, d.x);
  if (!(yield* goTo(a, store.node))) return false;
  yield* hold(a, 0.7);
  if (a.load) stock = Math.min(44, stock + 1);
  a.load = null;
  return true;
}
function* nurse(a) {
  const from = queen && Math.random() < 0.5 ? rooms.find(r => r.kind === 'queen') : store;
  if (!from || !(yield* goTo(a, from.node))) return false;
  yield* hold(a, 1.5);
  a.load = from.kind === 'queen' ? 'egg' : 'crumb';
  if (!(yield* goTo(a, nursery.node))) return false;
  yield* hold(a, 1 + Math.random() * 2);
  a.load = null;
  return true;
}
function* dig(a) {
  const e = digs.find(q => !open(q));
  if (!e || !doors.length || !(yield* goTo(a, e.a))) return false;
  if (open(e)) return true;
  yield* along(a, e, 0, Math.max(0, e.dug - 4));
  const front = e.dug;
  yield* hold(a, 1.6 + Math.random() * 1.6);
  if (!open(e)) {
    e.dug = Math.min(e.line.len, e.dug + 9 + Math.random() * 6);
    const p = e.line.at(e.dug), end = open(e) ? e.bulb * 1.3 + 12 : 24;
    recut(around(p[0], p[1], end));
    for (let i = 0; i < 4; i++) crumbs.push({ id: 'c' + T + i, x: p[0], y: p[1], vx: (Math.random() - 0.5) * 34, vy: -10 - Math.random() * 16, t: 0 });
  }
  a.load = 'soil';
  yield* along(a, e, front, 0);
  a.at = e.a;
  const d = doors.slice().sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0];
  if (!(yield* goTo(a, d.node))) return false;
  const side = Math.random() < 0.5 ? -1 : 1;
  yield* overland(a, d.x + side * 17);
  a.load = null;
  d.soil = Math.min(90, d.soil + 0.6);
  recut([d.x - 90, d.y - 50, d.x + 90, d.y + 26]);
  yield* overland(a, d.x);
  return true;
}
function stepFlies(dt) {
  const want = Math.round(W / 130);
  while (flies.length < want) { const x = Math.random() * W; flies.push({ id: 'y' + foodId++, x, y: groundAt(x) - 14, a: Math.random() * TAU, t: Math.random() * 20, w: 3 + Math.random() * 4 }); }
  for (const f of flies) {
    f.t += dt; f.a += (Math.random() - 0.5) * 5 * dt;
    f.x += Math.cos(f.a) * 11 * dt; f.y += Math.sin(f.a) * 7 * dt;
    const g = groundAt(f.x); f.y = clamp(f.y, Math.max(6, g - 52), g - 9);
    if (f.x < 4 || f.x > W - 4) { f.x = clamp(f.x, 4, W - 4); f.a = Math.PI - f.a; }
  }
}
const FOOD = ['apple', 'cookie', 'leaf', 'berry'];
function stepAnts(dt) {
  DT = dt;
  if (NIGHT) stepFlies(dt);
  if (T > nextFood && food.length < 3 && doors.length) {
    nextFood = T + 9 + Math.random() * 16;
    for (let i = 0; i < 20; i++) {
      const x = 30 + Math.random() * (W - 60);
      if (groundAt(x) < 46 || doors.some(d => Math.abs(d.x - x) < 62) || food.some(f => Math.abs(f.x - x) < 80)) continue;
      const n = 10 + (Math.random() * 10 | 0);
      food.push({ id: 'f' + foodId++, x, y: groundAt(x), kind: pick(FOOD), left: n, all: n, age: 0 });
      break;
    }
  }
  for (const f of food) { f.age += dt; if (f.left <= 0) f.gone = (f.gone || 0) + dt; }
  food = food.filter(f => !(f.gone > 1));
  if (T > nextMeal) { nextMeal = T + 14; if (stock > 8) stock--; }
  for (const a of ants) a.life.next();
  for (const c of crumbs) { c.t += dt; c.vy += 90 * dt; c.x += c.vx * dt; c.y += c.vy * dt; }
  crumbs = crumbs.filter(c => c.t < 0.5);
}

/* ---------------------------------------------------------------- What moves */

const LOADS = { apple: '#e2574a', cookie: '#d9a35c', leaf: '#7fc24e', berry: '#7a5bd0', egg: '#f7edd6', crumb: '#e6cf92', soil: '#a87b52' };
function paintAnt(g, a) {
  const c = rgbOf(P.ant), dark = css(mix(c, [30, 10, 10], 0.45)), light = css(mix(c, [255, 240, 210], 0.45)), s = a.big * P.size, w = a.walk * 0.55 / s;
  g.translate(a.x, a.y); g.rotate(a.a); g.scale(s, s);
  g.strokeStyle = dark; g.lineWidth = 0.95; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) { const q = Math.sin(w + (i + (side > 0 ? 0 : 1)) * Math.PI) * 1.7, x = 1.6 - i * 1.5; g.moveTo(x, side); g.lineTo(x + (1 - i) * 1.7 + q * 0.5, side * 3.7); g.lineTo(x + (1 - i) * 3 + q, side * 5.6); }
  const f = Math.sin(T * 7 + a.off * 5) * 0.7;
  g.moveTo(6.4, -0.8); g.lineTo(8.4, -2.5 + f * 0.4); g.lineTo(10.6, -2.3 + f); g.moveTo(6.4, 0.8); g.lineTo(8.4, 2.5 + f * 0.4); g.lineTo(10.6, 2.3 + f);
  g.stroke();
  g.fillStyle = css(c);
  g.beginPath(); g.ellipse(-4.8, 0, 4, 2.9, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(0.4, 0, 2.5, 1.6, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(5, 0, 2.6, 2.3, 0, 0, TAU); g.fill();
  g.strokeStyle = dark; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-4.4, -2.7); g.quadraticCurveTo(-3.6, 0, -4.4, 2.7); g.moveTo(-6.5, -2.4); g.quadraticCurveTo(-5.7, 0, -6.5, 2.4); g.stroke();
  g.fillStyle = light; disc(g, -5, -1.3, 0.8); disc(g, 4.6, -1, 0.6);
  g.fillStyle = '#1b0d0a'; disc(g, 6, -1.3, 0.6); disc(g, 6, 1.3, 0.6);
  if (a.load) {
    g.fillStyle = LOADS[a.load]; g.strokeStyle = 'rgba(20,8,8,.4)'; g.lineWidth = 0.6;
    g.beginPath();
    if (a.load === 'leaf') { g.moveTo(6, 0); g.quadraticCurveTo(8, -8, 15, -4); g.quadraticCurveTo(15, 3, 6, 0); } else if (a.load === 'egg') g.ellipse(10, 0, 3.4, 2.4, 0, 0, TAU); else g.arc(9.8, 0, 2.7, 0, TAU);
    g.fill(); g.stroke();
  }
}
function paintQueen(g) {
  const c = rgbOf(P.ant), b = 1 + 0.035 * Math.sin(T * 1.5);
  g.translate(queen.x, queen.y);
  g.strokeStyle = css(mix(c, [30, 10, 10], 0.45)); g.lineWidth = 2; g.lineCap = 'round';
  g.beginPath(); for (const x of [8, 13, 18]) { g.moveTo(x, 3); g.lineTo(x + (x - 13) * 0.7, 9); g.lineTo(x + (x - 13) * 1.3, 13); } const f = Math.sin(T * 1.9) * 2; g.moveTo(27, -6); g.lineTo(33, -13 + f * 0.4); g.lineTo(39, -12 + f); g.moveTo(25, -7); g.lineTo(28, -15 + f * 0.4); g.lineTo(34, -18 + f); g.stroke();
  const s = g.createLinearGradient(0, -13, 0, 13); s.addColorStop(0, css(mix(c, [255, 235, 200], 0.4))); s.addColorStop(1, css(mix(c, [60, 20, 20], 0.3)));
  g.fillStyle = s; g.beginPath(); g.ellipse(-13, 0, 21 * b, 12.5 * b, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(60,20,16,.45)'; g.lineWidth = 1.5; g.beginPath(); for (const x of [-25, -17, -9, -1]) { g.moveTo(x, -10); g.quadraticCurveTo(x + 4, 0, x, 10); } g.stroke();
  g.fillStyle = s; g.beginPath(); g.ellipse(12, -1, 8, 6, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(24, -3, 6.6, 6, 0, 0, TAU); g.fill();
  g.fillStyle = '#1b0d0a'; disc(g, 26.6, -4, 1.5); g.fillStyle = '#fff'; disc(g, 27.1, -4.5, 0.55);
  g.fillStyle = '#f4c542'; g.beginPath(); g.moveTo(18.6, -8); g.lineTo(18, -15); g.lineTo(21, -11.6); g.lineTo(23.4, -16.4); g.lineTo(25.6, -11.8); g.lineTo(28.6, -14.6); g.lineTo(28, -8); g.closePath(); g.fill();
}
function paintStock(g) {
  const rnd = rngOf(store.seed), per = 11, c = Object.values(LOADS);
  for (let i = 0; i < stock; i++) {
    let row = 0, n = i; while (n >= per - row * 2) { n -= per - row * 2; row++; if (row > 4) return; }
    const x = store.x + (n - (per - row * 2 - 1) / 2) * 7.6 + (rnd() - 0.5) * 2, y = store.floor - 4 - row * 6.2, k = rnd() * 4 | 0;
    g.fillStyle = 'rgba(0,0,0,.25)'; disc(g, x + 0.8, y + 1.2, 3.9); g.fillStyle = c[k]; disc(g, x, y, 3.7); g.fillStyle = 'rgba(255,255,255,.4)'; disc(g, x - 1.1, y - 1.2, 1.1);
  }
}
function paintFood(g, f) {
  const k = 0.45 + 0.55 * f.left / f.all;
  g.globalAlpha = 1 - (f.gone || 0); g.translate(f.x, f.y - (f.age < 0.5 ? (0.5 - f.age) * 90 : 0)); g.scale(k, k);
  g.fillStyle = 'rgba(30,40,10,.25)'; g.beginPath(); g.ellipse(0, 1, 15, 3, 0, 0, TAU); g.fill();
  if (f.kind === 'apple') { g.fillStyle = '#d8453a'; disc(g, -4, -9, 9.5); disc(g, 4, -9, 9.5); g.fillStyle = 'rgba(255,255,255,.5)'; disc(g, -7, -13, 2.4); g.strokeStyle = '#6a4326'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -16); g.quadraticCurveTo(1, -21, 4, -23); g.stroke(); g.fillStyle = '#6fae45'; g.beginPath(); g.ellipse(8, -21, 5, 2.4, -0.4, 0, TAU); g.fill(); if (f.left < f.all * 0.6) { g.fillStyle = '#fbeecb'; disc(g, 11, -9, 6); } }
  if (f.kind === 'cookie') { g.fillStyle = '#c98d47'; g.beginPath(); g.arc(0, -10, 12, 0.5, TAU - 0.2); g.lineTo(5, -9); g.fill(); g.fillStyle = '#e0ac68'; disc(g, -2, -11, 9); g.fillStyle = '#5b3520'; for (const [x, y] of [[-6, -13], [0, -17], [1, -8], [-5, -6]]) disc(g, x, y, 1.9); }
  if (f.kind === 'leaf') { g.fillStyle = '#69ad42'; g.beginPath(); g.moveTo(-19, -1); g.quadraticCurveTo(-7, -19, 19, -7); g.quadraticCurveTo(6, 3, -19, -1); g.fill(); g.strokeStyle = '#a7d980'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-19, -1); g.quadraticCurveTo(0, -9, 19, -7); g.stroke(); }
  if (f.kind === 'berry') for (const [x, y] of [[-6, -5], [6, -5], [0, -5], [-3, -12], [4, -12]]) { g.fillStyle = '#6a4bc4'; disc(g, x, y, 5); g.fillStyle = 'rgba(255,255,255,.45)'; disc(g, x - 1.5, y - 1.7, 1.3); }
}
// Food lies outside, so at night it is painted once into a darkened picture
function nightFood(g, f) {
  const key = f.kind + f.left + '/' + f.all + sx;
  let art = foodArt.get(key);
  if (!art) { if (foodArt.size > 24) foodArt.clear(); art = layerOf(48 * sx, 36 * sx); const c = art.getContext('2d'); c.setTransform(sx, 0, 0, sy, 24 * sx, 30 * sy); paintFood(c, { x: 0, y: 0, kind: f.kind, left: f.left, all: f.all, age: 9 }); dusk(art, 'rgb(104,112,170)'); foodArt.set(key, art); }
  g.globalAlpha = 1 - (f.gone || 0); g.drawImage(art, f.x - 24, f.y - 30 - (f.age < 0.5 ? (0.5 - f.age) * 90 : 0), 48, 36);
}
function actorsAnts() {
  const list = [];
  if (store) list.push({ id: 'stock', box: [store.x - 52, store.floor - 38, store.x + 52, store.floor + 4], key: stock + store.x * 100, paint: paintStock });
  if (queen) list.push({ id: 'queen', box: [queen.x - 40, queen.y - 22, queen.x + 44, queen.y + 16], key: Math.floor(T * 10), paint: paintQueen });
  for (const f of food) list.push({ id: f.id, box: [f.x - 24, f.y - 72, f.x + 24, f.y + 6], key: f.age < 0.6 || f.gone ? f.age : f.left, paint: g => NIGHT ? nightFood(g, f) : paintFood(g, f) });
  for (const c of crumbs) list.push({ id: c.id, box: around(c.x, c.y, 3), key: c.t, paint(g) { g.fillStyle = LOADS.soil; disc(g, c.x, c.y, 1.5); } });
  const r = 17 * P.size;
  for (const a of ants) list.push({ id: a.id, box: around(a.x, a.y, r), key: a.still ? Math.floor(T * 5) + a.x : T, paint: g => paintAnt(g, a) });
  if (NIGHT) for (const f of flies) {
    const b = Math.max(0, Math.sin(f.t * TAU / f.w)) * clamp((iconDist(f.x, f.y) - 6) / 14, 0, 1);
    if (b > 0.03 && P.glow > 0) list.push({ id: f.id, box: around(f.x, f.y, 14), key: f.t, paint(g) { shine(g, f.x, f.y, 13, 0xc8f05a, b * P.glow); g.fillStyle = 'rgba(244,255,190,' + b + ')'; disc(g, f.x, f.y, 1.3); } });
  }
  return list;
}

runTheme({
  params: [                                              // Keep in sync with themes.json
    { key: 'sigma', min: 14, max: 60, value: 24, on: 'layout' },
    { key: 'ants', min: 4, max: 80, value: 34, on: 'layout' },
    { key: 'pace', min: 0.3, max: 3, value: 1, on: 'live' },
    { key: 'size', min: 0.7, max: 1.8, value: 1.1, on: 'live' },
    { key: 'rooms', min: 0.4, max: 1.6, value: 1, on: 'layout' },
    { key: 'ant', min: 0, max: 0xffffff, value: 0xe08a45, on: 'live' },
    { key: 'soil', min: 0, max: 0xffffff, value: 0x94663f, on: 'still' },
    ...(NIGHT ? [{ key: 'glow', min: 0, max: 1.5, value: 1, on: 'still' }] : []),
  ],
  warm: 40,
  layout: layoutAnts,
  still: stillAnts,
  step: stepAnts,
  actors: actorsAnts,
});
