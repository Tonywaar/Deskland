// Deskland · Zen Garden. Everything is seen from above. `field` is the distance to the nearest moss edge:
// below 0 is moss, the first rings follow its shape, and straight rows fill the rest.
'use strict';

const ROW = 9;                       // Distance between two raked lines
const LIGHT = [-0.55, -0.83];
let field = null, slope = null, rocks = [], tree = null, walk = null, walls = null;
let petals = [], monk = null, cat = null, fresh = [], nextPetal = 0, petalId = 0;
let treeArt = null;

const ringEdge = () => P.rings * ROW;
const hexes = (...l) => l.map(rgbOf);
const PINKS = hexes(0xf7c6d3, 0xf2a7bd, 0xfbe0e7, 0xe98fab);
const grain = new Float32Array(65536);
{ const r = rngOf(77); for (let i = 0; i < 65536; i++) grain[i] = r() - 0.5; }

/* ---------------------------------------------------------------- Plan */

function layoutZen() {
  const rnd = rngOf(seed);
  rocks = []; tree = null;
  const rest = (x, y) => Math.min(tree ? Math.hypot(x - tree.x, y - tree.y) - 150 : 1e4, ...rocks.map(r => Math.hypot(x - r.x, y - r.y) - r.r - 130));
  if (P.tree) {
    const s = findSpot(rnd, 100, 190, (x, y) => iconDist(x, y) - 6, 70);
    if (s) tree = { x: s[0], y: s[1], r: 34, seed: rnd() * 1e6 | 0 };
  }
  const want = Math.round(clamp(W * H / 420000, 1, 7));
  for (let i = 0; i < want; i++) {
    const s = findSpot(rnd, 46, 150, (x, y) => Math.min(iconDist(x, y) - P.sigma - 55, rest(x, y)), 60);
    if (!s) break;
    const big = 25 + rnd() * 17;
    const rock = (x, y, r) => rocks.push({ x, y, r, seed: rnd() * 1e6 | 0 });
    rock(s[0], s[1], big);
    if (rnd() < 0.75) { const a = rnd() * TAU; rock(s[0] + Math.cos(a) * big * 1.35, s[1] + Math.sin(a) * big * 1.2, big * (0.45 + rnd() * 0.2)); }
  }
  field = gridOf(6, 48, (x, y) => {
    let d = softDist(x, y, 34) - P.sigma;
    for (const r of rocks) d = smin(d, Math.hypot(x - r.x, y - r.y) - r.r - 9, 22);
    if (tree) d = smin(d, Math.hypot(x - tree.x, y - tree.y) - tree.r - 12, 22);
    return d + (noise(x / 23, y / 23) - 0.5) * 7;
  });
  const { nx, ny, v } = field, gx = new Float32Array(nx * ny), gy = new Float32Array(nx * ny);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const n = j * nx + i, a = v[n + 1] - v[n - 1], b = v[n + nx] - v[n - nx], l = Math.hypot(a, b) || 1;
    gx[n] = a / l; gy[n] = b / l;
  }
  slope = { gx, gy };
  walk = gridOf(14, 28, (x, y) => field.at(x, y));
  walls = walk.v.map((d, n) => { const i = n % walk.nx, j = n / walk.nx | 0; return d < 13 || i < 3 || j < 3 || i > walk.nx - 4 || j > walk.ny - 4 ? Infinity : 1 + 30 / Math.max(d, 8); });
  treeArt = null;
  fresh = [];
  petals = petals.filter(p => p.z > 0 || iconDist(p.x, p.y) > 0);
  monk = P.monk ? { x: 0, y: 0, a: 0, step: 0, rake: 0, life: null } : null;
  cat = P.cat ? { x: 0, y: 0, a: 0, step: 0, curl: 1, life: null } : null;
  const r2 = rngOf(seed + 9);
  for (const w of [monk, cat]) if (w) {
    const s = findSpot(r2, 14, 90, (x, y) => field.at(x, y), 40);
    if (s) { w.x = s[0]; w.y = s[1]; w.a = r2() * TAU; w.life = w === monk ? monkLife(w) : catLife(w); }
  }
  if (monk && !monk.life) monk = null;
  if (cat && !cat.life) cat = null;
}

/* ---------------------------------------------------------------- Still scenery */

function paintSand(g) {
  const c = g.canvas, w = c.width, h = c.height, img = g.createImageData(w, h), px = img.data;
  const { nx, cell, margin, v } = field, { gx, gy } = slope, edge = ringEdge(), sand = rgbOf(P.sand);
  const dark = luma(sand) < 0.45, amp = dark ? 0.24 : 0.17;
  for (let y = 0, o = 0; y < h; y++) {
    const cy = y / sy, fy = (cy + margin) / cell, j = fy | 0, q = fy - j;
    for (let x = 0; x < w; x++, o += 4) {
      const cx = x / sx, fx = (cx + margin) / cell, i = fx | 0, u = fx - i, n = j * nx + i;
      const a = (1 - u) * (1 - q), b = u * (1 - q), e = (1 - u) * q, f = u * q;
      const d = v[n] * a + v[n + 1] * b + v[n + nx] * e + v[n + nx + 1] * f;
      const s = grain[((y & 255) << 8) | (x & 255)];
      let k = 1, r = sand[0], gr = sand[1], bl = sand[2];
      if (d < edge + ROW) {
        const ux = gx[n] * a + gx[n + 1] * b + gx[n + nx] * e + gx[n + nx + 1] * f, uy = gy[n] * a + gy[n + 1] * b + gy[n + nx] * e + gy[n + nx + 1] * f;
        const lit = ux * LIGHT[0] + uy * LIGHT[1];
        if (d < 0) {                                     // Moss: a soft dome with speckles
          const m = noise(cx / 38, cy / 38), t = noise(cx / 7 + 40, cy / 7), rim = Math.exp(d / 9);
          k = 0.84 + t * 0.26 + s * 0.3 + lit * rim * 0.42 - (d > -2 ? 0.16 : 0);
          r = 62 + m * 44; gr = 92 + m * 40; bl = 48 + m * 14;
        } else if (d < edge) {
          const ph = d / ROW * TAU;
          k = 1 + amp * (Math.cos(ph) * lit * 0.75 - 0.5 * Math.sin(ph)) + s * 0.09;
          if (d < 16) k -= (1 - d / 16) * (0.1 + 0.26 * Math.max(0, -lit));   // Shadow of the moss
        } else k = 0.95 + s * 0.09;                      // The ridge where rings meet rows
      } else {
        const ph = (cy + 7 * Math.sin(cx / 210 + cy / 460)) / ROW * TAU;
        k = 1 + amp * (Math.cos(ph) * -LIGHT[1] * 0.6 - 0.25 * Math.sin(ph)) + s * 0.09;
      }
      px[o] = r * k; px[o + 1] = gr * k; px[o + 2] = bl * k; px[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}
function paintRock(g, r) {
  const rnd = rngOf(r.seed), n = 9, pts = [], tone = 122 + rnd() * 34, tilt = rnd() * TAU;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, q = r.r * (0.84 + rnd() * 0.24) * (1 - 0.2 * Math.abs(Math.sin(a - tilt)));
    pts.push([r.x + Math.cos(a) * q, r.y + Math.sin(a) * q]);
  }
  const smooth = soften(pts, 1, true);
  g.save(); g.translate(r.r * 0.22, r.r * 0.3); g.fillStyle = 'rgba(30,34,20,.38)'; trace(g, smooth, true); g.fill(); g.restore();
  const f = g.createLinearGradient(r.x - r.r, r.y - r.r, r.x + r.r, r.y + r.r);
  f.addColorStop(0, css([tone + 62, tone + 60, tone + 52])); f.addColorStop(0.5, css([tone, tone, tone - 2])); f.addColorStop(1, css([tone - 48, tone - 46, tone - 40]));
  g.fillStyle = f; trace(g, smooth, true); g.fill();
  g.save(); g.clip();
  const top = [r.x - r.r * 0.16, r.y - r.r * 0.2];
  for (let i = 0; i < n; i++) {                          // Flat faces around a raised top
    const a = smooth[i], b = smooth[(i + 1) % n], lit = Math.cos(Math.atan2((a[1] + b[1]) / 2 - top[1], (a[0] + b[0]) / 2 - top[0]) - Math.atan2(LIGHT[1], LIGHT[0]));
    g.fillStyle = lit > 0 ? 'rgba(255,252,238,' + lit * 0.2 + ')' : 'rgba(20,22,26,' + -lit * 0.22 + ')';
    trace(g, [a, b, [lerp(top[0], b[0], 0.34), lerp(top[1], b[1], 0.34)], [lerp(top[0], a[0], 0.34), lerp(top[1], a[1], 0.34)]], true); g.fill();
  }
  for (let i = 0; i < r.r * 5; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(20,20,20,.14)';
    disc(g, r.x + (rnd() - 0.5) * 2 * r.r, r.y + (rnd() - 0.5) * 2 * r.r, 0.4 + rnd() * 0.9);
  }
  g.restore();
}
function paintTree(g) {
  const { x, y } = tree, rnd = rngOf(tree.seed), tufts = [];
  for (let i = 0; i < 13; i++) { const a = i * 2.4 + rnd(), q = Math.sqrt(i / 13) * 64; tufts.push([x + Math.cos(a) * q, y + Math.sin(a) * q, 25 + rnd() * 13]); }
  g.fillStyle = 'rgba(52,48,30,.2)';
  g.beginPath(); for (const [a, b, r] of tufts) { g.moveTo(a + 20 + r, b + 27); g.arc(a + 20, b + 27, r, 0, TAU); } g.fill();
  g.strokeStyle = '#4d362c'; g.lineCap = 'round';
  for (const [a, b] of tufts) { g.lineWidth = 4.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (a - x) * 0.6 + 6, y + (b - y) * 0.4, a, b); g.stroke(); }
  for (const [a, b, r] of tufts) {
    for (let i = 0; i < 130; i++) {
      const q = Math.sqrt(rnd()) * r, w = rnd() * TAU, px = Math.cos(w) * q, py = Math.sin(w) * q, lit = -(px * 0.55 + py * 0.83) / r;
      const c = mix(lit > 0 ? PINKS[2] : PINKS[3], PINKS[i % 4], 0.45 + rnd() * 0.4);
      g.fillStyle = css(mix(c, [150, 70, 100], Math.max(0, -lit) * 0.3), 0.93);
      disc(g, a + px, b + py, 2 + rnd() * 3.2);
    }
  }
}

/* ---------------------------------------------------------------- The monk, the cat, the petals */

let DT = 1 / 30;
function* hold(secs) { for (let t = secs; t > 0; t -= DT) yield; }
function* go(w, x, y, speed) {
  for (;;) {
    const dx = x - w.x, dy = y - w.y, d = Math.hypot(dx, dy);
    if (d < 1.5) return;
    const a = Math.atan2(dy, dx);
    w.a += clamp(turnTo(w.a, a), -4 * DT, 4 * DT);
    const m = Math.min(d, speed * DT * Math.max(0.15, Math.cos(turnTo(w.a, a))));
    w.x += dx / d * m; w.y += dy / d * m; w.step += m;
    yield;
  }
}
function* goFar(w, x, y, speed) {
  const p = route(walk, walls, w.x, w.y, x, y);
  if (!p) return false;
  const line = soften(p, 3);
  for (let i = 2; i < line.length; i += 2) yield* go(w, line[i][0], line[i][1], speed);
  yield* go(w, x, y, speed);
  return true;
}
// A straight stretch of rows to rake: [x0, x1, y]
function stretch() {
  let best = null, most = 150;
  for (let k = 0; k < 24; k++) {
    const y = 40 + Math.random() * (H - 80);
    let from = -1;
    for (let x = 30; x <= W - 30; x += 12) {
      const free = x < W - 40 && field.at(x, y) > ringEdge() + 24;
      if (free && from < 0) from = x;
      if (!free && from >= 0) { const l = x - 12 - from, s = l * (0.7 + Math.random() * 0.6); if (s > most && l > 150) { most = s; best = [from, x - 12, y]; } from = -1; }
    }
  }
  if (best && best[1] - best[0] > 620) { const l = best[1] - best[0] - 520; best[0] += Math.random() * l; best[1] = best[0] + 520; }
  return best;
}
function* monkLife(m) {
  yield* hold(1);
  for (;;) {
    const s = stretch();
    if (!s) { yield* hold(20); continue; }
    const flip = Math.abs(m.x - s[0]) > Math.abs(m.x - s[1]), a = flip ? s[1] : s[0], b = flip ? s[0] : s[1];
    if (!(yield* goFar(m, a, s[2], 30))) { yield* hold(5); continue; }
    m.rake = 1;
    const band = { id: 'fresh' + T, y: s[2], a, b: a, t: 0 };
    fresh.push(band);
    const walkOn = go(m, b, s[2], 21);
    while (!walkOn.next().done) {
      band.b = m.x - Math.cos(m.a) * 38;
      if ((band.b - a) * (b - a) < 0) band.b = a;
      for (const p of petals) if (p.z <= 0 && !p.gone && Math.abs(p.y - s[2]) < 25 && Math.abs(p.x - band.b) < 9) p.gone = 0.01;
      yield;
    }
    m.rake = 0;
    band.t = 0.01;
    yield* hold(4 + Math.random() * 9);
  }
}
function* catLife(c) {
  c.curl = 1;
  yield* hold(12 + Math.random() * 30);
  for (;;) {
    while (c.curl > 0) { c.curl -= DT * 1.5; yield; }
    const s = findSpot(Math.random, 14, 40 + Math.random() * 60, (x, y) => field.at(x, y), 40);
    if (s) yield* goFar(c, s[0], s[1], 24);
    yield* hold(2);
    while (c.curl < 1) { c.curl += DT; yield; }
    yield* hold(50 + Math.random() * 120);
  }
}
function stepZen(dt) {
  DT = dt;
  if (monk) monk.life.next();
  if (cat) cat.life.next();
  for (const f of fresh) if (f.t) f.t += dt;
  fresh = fresh.filter(f => f.t < 70);
  const rests = Math.round(70 * P.petals);
  if (P.petals > 0 && T > nextPetal && petals.length < rests + 14) {
    nextPetal = T + (0.4 + Math.random() * 1.7) / P.petals;
    const from = tree && Math.random() < 0.6;
    const x = from ? tree.x + (Math.random() - 0.5) * 120 : Math.random() * W * 1.1 - W * 0.15, y = from ? tree.y + (Math.random() - 0.5) * 110 : Math.random() * H - 60;
    petals.push({ id: 'p' + petalId++, x, y, z: 60 + Math.random() * 90, a: Math.random() * TAU, spin: Math.random() * 3 - 1.5, c: PINKS[Math.random() * 4 | 0], r: 2.6 + Math.random() * 1.4, age: 0, gone: 0, w: Math.random() * TAU });
  }
  for (const p of petals) {
    if (p.z > 0) {
      const v = 16 + 9 * Math.sin(T * 0.31) + 8 * Math.sin(T * 1.7 + p.w);
      p.z -= 13 * dt; p.x += v * dt; p.y += (6 + 5 * Math.cos(T * 1.3 + p.w)) * dt; p.a += p.spin * dt;
      if (p.z <= 0 && iconDist(p.x, p.y) < 2) p.gone = 0.01;   // Not on top of an icon
    } else p.age += dt;
    if (p.age > 150) p.gone = p.gone || 0.01;
    if (p.gone) p.gone += dt / 1.5;
  }
  petals = petals.filter(p => p.gone < 1 && p.x < W + 20 && p.y < H + 20);
}
function paintPetal(g, p) {
  g.globalAlpha = 1 - p.gone;
  if (p.z > 0) { g.fillStyle = 'rgba(60,50,30,.16)'; disc(g, p.x + p.z * 0.16, p.y + p.z * 0.24, p.r * 0.8); }
  g.translate(p.x, p.y); g.rotate(p.a);
  g.fillStyle = css(p.c);
  const s = p.z > 0 ? 0.55 + 0.45 * Math.abs(Math.sin(T * 2 + p.w)) : 1;
  g.beginPath(); g.moveTo(-p.r, 0); g.quadraticCurveTo(-p.r * 0.2, -p.r * 1.15 * s, p.r, -p.r * 0.25 * s); g.lineTo(p.r * 0.7, 0); g.lineTo(p.r, p.r * 0.25 * s); g.quadraticCurveTo(-p.r * 0.2, p.r * 1.15 * s, -p.r, 0); g.fill();
}
function paintMonk(g, m) {
  const sway = Math.sin(m.step * 0.35);
  g.translate(m.x, m.y); g.scale(1.25, 1.25);
  g.fillStyle = 'rgba(40,34,20,.25)'; g.beginPath(); g.ellipse(6, 9, 15, 12, 0, 0, TAU); g.fill();
  g.rotate(m.a);
  g.strokeStyle = '#8a5f38'; g.lineWidth = 2; g.lineCap = 'round';
  if (m.rake) {                                          // The rake drags behind
    const w = sway * 1.2;
    g.beginPath(); g.moveTo(4, 7); g.lineTo(-30, w); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(-30, w - 20); g.lineTo(-30, w + 20); g.stroke();
    g.lineWidth = 1.5; g.beginPath(); for (let i = -20; i <= 20; i += 5) { g.moveTo(-30, w + i); g.lineTo(-34, w + i); } g.stroke();
  } else {                                               // Or rests on the shoulder
    g.beginPath(); g.moveTo(13, 8); g.lineTo(-20, 12); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(-20, 3); g.lineTo(-20, 21); g.stroke();
  }
  g.fillStyle = '#3a2d28'; g.beginPath(); g.ellipse(4 + sway * 3, -5, 4, 2.4, 0, 0, TAU); g.ellipse(4 - sway * 3, 5, 4, 2.4, 0, 0, TAU); g.fill();
  g.fillStyle = '#a8502c'; g.beginPath(); g.ellipse(-1, 0, 9, 13, 0, 0, TAU); g.fill();
  g.fillStyle = '#c9713a'; g.beginPath(); g.ellipse(0, -2, 6.5, 10, 0, 0, TAU); g.fill();
  g.fillStyle = '#e3c07e'; disc(g, 1, 0, 10.5);
  g.strokeStyle = 'rgba(134,94,40,.55)'; g.lineWidth = 0.8;
  g.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; g.moveTo(1, 0); g.lineTo(1 + Math.cos(a) * 10, Math.sin(a) * 10); } g.moveTo(7, 0); g.arc(1, 0, 6, 0, TAU); g.moveTo(11.5, 0); g.arc(1, 0, 10.5, 0, TAU); g.stroke();
  g.fillStyle = '#f3dca6'; disc(g, 1, 0, 2.2);
}
function paintCat(g, c) {
  const k = ease(c.curl), breath = 1 + 0.02 * Math.sin(T * 1.8) * k, s = Math.sin(c.step * 0.45) * (1 - k);
  g.translate(c.x, c.y); g.scale(1.3, 1.3);
  g.fillStyle = 'rgba(40,34,20,.25)'; g.beginPath(); g.ellipse(3, 5, 13, 9, c.a, 0, TAU); g.fill();
  g.rotate(c.a); g.scale(breath, breath);
  g.lineCap = 'round'; g.strokeStyle = '#d98a3d';
  g.lineWidth = 4.2;
  g.beginPath(); g.moveTo(-10, 0);
  if (k > 0.5) g.bezierCurveTo(-17, 9, -4, 15, 8, 9); else g.quadraticCurveTo(-18, 5 * Math.sin(T * 2.4), -25, 7 * Math.sin(T * 2.4 + 0.9));
  g.stroke();
  g.lineWidth = 3.6;
  g.beginPath(); for (const [x, y, q] of [[6, 5, s], [6, -5, -s], [-7, 5, -s], [-7, -5, s]]) { g.moveTo(x, y * 0.6); g.lineTo(x + q * 4 + 1, y * (1.25 - k * 0.6)); } g.stroke();
  g.fillStyle = '#e39a4c'; g.beginPath(); g.ellipse(0, 0, 12 - k, 6.6 + k * 3.6, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(160,82,28,.75)'; g.lineWidth = 1.5;
  g.beginPath(); for (const x of [-7, -3, 1]) { g.moveTo(x, -5 - k * 2.4); g.quadraticCurveTo(x - 1.5, 0, x, 5 + k * 2.4); } g.stroke();
  g.translate(12 - k * 4, k * 5); g.rotate(k * 1.1);
  g.fillStyle = '#d98a3d'; for (const y of [-1, 1]) { g.beginPath(); g.moveTo(-3, y * 2); g.lineTo(-1.5, y * 7.4); g.lineTo(3, y * 4); g.fill(); }
  g.fillStyle = '#ecaa5e'; disc(g, 0, 0, 5.6);
  g.fillStyle = '#fff2dd'; g.beginPath(); g.ellipse(4, 0, 2, 2.8, 0, 0, TAU); g.fill();
}
function paintFresh(g, f) {
  const l = Math.min(f.a, f.b), w = Math.abs(f.b - f.a), sand = rgbOf(P.sand), k = 0.16 * (1 - f.t / 70);
  g.fillStyle = css(mix(sand, [96, 74, 44], 0.7), k / 3);   // Freshly turned sand is a little darker, with soft edges
  for (const e of [0, 3, 6]) { g.beginPath(); g.roundRect(l + e, f.y - 25 + e, Math.max(0, w - 2 * e), 50 - 2 * e, 12); g.fill(); }
}
function actorsZen() {
  const list = [];
  for (const f of fresh) list.push({ id: f.id, box: [Math.min(f.a, f.b) - 1, f.y - 27, Math.max(f.a, f.b) + 1, f.y + 27], key: f.t ? 1 + Math.floor(f.t) : T, paint: g => paintFresh(g, f) });
  for (const p of petals) if (p.z <= 0) list.push({ id: p.id, box: around(p.x, p.y, 6), key: p.gone, paint: g => paintPetal(g, p) });
  if (cat) list.push({ id: 'cat', box: around(cat.x, cat.y, 42), key: cat.curl >= 1 ? Math.floor(T * 6) : T, paint: g => paintCat(g, cat) });
  if (monk) list.push({ id: 'monk', box: around(monk.x, monk.y, 56), key: monk.x + monk.y * 7 + monk.a * 99 + monk.rake, paint: g => paintMonk(g, monk) });
  if (tree) {                                            // The crown hangs over whoever walks below
    const b = [tree.x - 115, tree.y - 115, tree.x + 135, tree.y + 140];
    if (!treeArt || treeArt.sx !== sx) {
      treeArt = layerOf(250 * sx, 255 * sy); treeArt.sx = sx;
      const t = treeArt.getContext('2d'); t.setTransform(sx, 0, 0, sy, -b[0] * sx, -b[1] * sy); paintTree(t);
    }
    list.push({ id: 'tree', box: b, key: tree.x + tree.y * 3, paint: g => g.drawImage(treeArt, b[0], b[1], 250, 255) });
  }
  for (const p of petals) if (p.z > 0) list.push({ id: p.id, box: [p.x - 6, p.y - 6, p.x + p.z * 0.16 + 6, p.y + p.z * 0.24 + 6], key: T, paint: g => paintPetal(g, p) });
  return list;
}

runTheme({
  params: [                                              // Keep in sync with themes.json
    { key: 'sigma', min: 6, max: 70, value: 20, on: 'layout' },
    { key: 'rings', min: 2, max: 12, value: 6, on: 'layout' },
    { key: 'sand', min: 0, max: 0xffffff, value: 0xe4d7bb, on: 'still' },
    { key: 'petals', min: 0, max: 2, value: 1, on: 'live' },
    { key: 'tree', min: 0, max: 1, value: 1, on: 'layout' },
    { key: 'monk', min: 0, max: 1, value: 1, on: 'layout' },
    { key: 'cat', min: 0, max: 1, value: 1, on: 'layout' },
  ],
  warm: 45,
  layout: layoutZen,
  still(g) { paintSand(g); g.setTransform(sx, 0, 0, sy, 0, 0); for (const r of rocks) paintRock(g, r); },
  step: stepZen,
  actors: actorsZen,
});
