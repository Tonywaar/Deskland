// Deskland · scene kit: the shared base of the zen, circuit, stars, rain, railway, and ants themes.
// A theme calls runTheme({...}) with:
//   params   public settings: { key, min, max, value, on }. `on` says what a change needs: 'layout', 'still', or 'live'
//   layout() plans the scene around the icons. It must depend only on icons, W, H, P, and seed
//   still(g) paints everything that does not move, in CSS pixels. It runs again at any canvas size
//   step(dt) moves the world and never draws
//   actors() returns what moves, back to front: { id, box, key, paint }. Same id and key as last frame = not painted again
//   warm     seconds to skip ahead at the start, so the first picture is not empty
// Finished scenery sits in one still layer. Each frame repaints only the small boxes around things that moved.
'use strict';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const turnTo = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

const QS = new URLSearchParams(location.search);
const WALL = QS.has('wallpaper');
const PREVIEW = QS.has('preview');
const NIGHT = QS.get('night') === '1';   // railway and ants have a night version
const TASKBAR = 0;                   // share.js reads this
const P = { quality: 2, cap30: true };
const SENTINEL = 9.5;                // Set on the context after a paint; a canvas resize resets it, so the next draw repaints in full
const WAVE = 1.5;                    // Seconds the new scenery takes to spread from the icons that moved

const cv = document.getElementById('art');
let W = innerWidth, H = innerHeight, sx = 1, sy = 1;
let icons = [];
let seed = (Math.random() * 1e6) | 0;
let paused = false, frameN = 0;      // share.js reads paused and counts frames with frameN
let T = 0;                           // World clock: seconds of unpaused time
let theme = null, DEFAULTS = null, started = false;

/* ---------------------------------------------------------------- Random numbers and noise */

function rngOf(n) {
  let a = (n | 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (x, y) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), u), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), u), v);
}
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 17, y * 2.1 + 5) * 0.29 + noise(x * 4.3 + 3, y * 4.3 + 31) * 0.16;

/* ---------------------------------------------------------------- Color */

const rgbOf = n => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const css = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')';
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const luma = c => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;

/* ---------------------------------------------------------------- Night light */

// Darken a finished layer and keep its transparent parts transparent
function dusk(layer, color) {
  const copy = layerOf(layer.width, layer.height), g = layer.getContext('2d');
  copy.getContext('2d').drawImage(layer, 0, 0);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, layer.width, layer.height);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(copy, 0, 0);
  g.restore();
  return layer;
}
const lampArt = new Map();
function shine(g, x, y, r, color, a) {                   // A soft pool of light
  let s = lampArt.get(color);
  if (!s) {
    const c = rgbOf(color); s = layerOf(128, 128); lampArt.set(color, s);
    const l = s.getContext('2d'), f = l.createRadialGradient(64, 64, 0, 64, 64, 64);
    f.addColorStop(0, css(c, 0.95)); f.addColorStop(0.18, css(c, 0.5)); f.addColorStop(0.5, css(c, 0.15)); f.addColorStop(1, css(c, 0));
    l.fillStyle = f; l.fillRect(0, 0, 128, 128);
  }
  g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha *= clamp(a, 0, 1); g.drawImage(s, x - r, y - r, 2 * r, 2 * r); g.restore();
}

/* ---------------------------------------------------------------- Space around the icons */

function boxDist(ic, x, y) {
  const dx = Math.abs(x - ic.x - ic.w / 2) - ic.w / 2, dy = Math.abs(y - ic.y - ic.h / 2) - ic.h / 2;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
function iconDist(x, y) {
  let d = 1e4;
  for (const ic of icons) { const e = boxDist(ic, x, y); if (e < d) d = e; }
  return d;
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
// Distance to the icons with neighbors melted together by k
function softDist(x, y, k) {
  let d = 1e4;
  for (const ic of icons) d = smin(d, boxDist(ic, x, y), k);
  return d;
}
// A grid of values over the screen plus a margin. at() reads between the points.
function gridOf(cell, margin, fn) {
  const nx = Math.ceil((W + 2 * margin) / cell) + 1, ny = Math.ceil((H + 2 * margin) / cell) + 1;
  const v = new Float32Array(nx * ny);
  for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) v[n] = fn(i * cell - margin, j * cell - margin);
  const at = (x, y) => {
    const fx = clamp((x + margin) / cell, 0, nx - 1.001), fy = clamp((y + margin) / cell, 0, ny - 1.001);
    const i = fx | 0, j = fy | 0, u = fx - i, w = fy - j, n = j * nx + i;
    return (v[n] * (1 - u) + v[n + 1] * u) * (1 - w) + (v[n + nx] * (1 - u) + v[n + nx + 1] * u) * w;
  };
  return { cell, margin, nx, ny, v, at };
}
// Groups of icons that sit close together: [{ icons, x, y, w, h }]
function clusters(gap) {
  const left = icons.slice(), out = [];
  while (left.length) {
    const group = [left.pop()];
    for (let i = 0; i < group.length; i++) {
      const a = group[i];
      for (let j = left.length - 1; j >= 0; j--) {
        const b = left[j];
        if (a.x - gap < b.x + b.w && b.x - gap < a.x + a.w && a.y - gap < b.y + b.h && b.y - gap < a.y + a.h) { group.push(b); left.splice(j, 1); }
      }
    }
    const x = Math.min(...group.map(i => i.x)), y = Math.min(...group.map(i => i.y));
    out.push({ icons: group, x, y, w: Math.max(...group.map(i => i.x + i.w)) - x, h: Math.max(...group.map(i => i.y + i.h)) - y });
  }
  return out.sort((a, b) => a.x - b.x || a.y - b.y);
}
// Try random points and return the one with the most room (room() says how much, at most `enough`), or null below `least`
function findSpot(rnd, least, enough, room, edge) {
  let best = null, most = least;
  const e = edge === undefined ? least : edge;
  for (let i = 0; i < 260; i++) {
    const x = e + rnd() * (W - 2 * e), y = e + rnd() * (H - 2 * e), r = Math.min(room(x, y), enough);
    if (r > most) { most = r; best = [x, y]; if (r >= enough) break; }
  }
  return best;
}
// Closed outlines where the grid crosses `level` (inside = below). The grid border counts as outside.
function contours(grid, level) {
  const { nx, ny, v, cell, margin } = grid, links = new Map(), pts = new Map();
  const val = (i, j) => (i <= 0 || j <= 0 || i >= nx - 1 || j >= ny - 1) ? Math.max(v[j * nx + i], level + 1) : v[j * nx + i];
  const point = (i, j, vert) => {
    const id = (j * nx + i) * 2 + vert;
    if (!pts.has(id)) {
      const a = val(i, j), b = vert ? val(i, j + 1) : val(i + 1, j), t = clamp((level - a) / (b - a || 1), 0.02, 0.98);
      pts.set(id, [(i + (vert ? 0 : t)) * cell - margin, (j + (vert ? t : 0)) * cell - margin]);
    }
    return id;
  };
  const link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { const l = links.get(p); if (l) l.push(q); else links.set(p, [q]); } };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = val(i, j) < level, b = val(i + 1, j) < level, c = val(i + 1, j + 1) < level, d = val(i, j + 1) < level;
    const cross = [];
    if (a !== b) cross.push(point(i, j, 0));
    if (b !== c) cross.push(point(i + 1, j, 1));
    if (c !== d) cross.push(point(i, j + 1, 0));
    if (d !== a) cross.push(point(i, j, 1));
    if (cross.length === 2) link(cross[0], cross[1]);
    else if (cross.length === 4) { link(cross[0], a ? cross[3] : cross[1]); link(cross[2], a ? cross[1] : cross[3]); }
  }
  const out = [], seen = new Set();
  for (const first of links.keys()) {
    if (seen.has(first)) continue;
    const loop = [];
    for (let at = first; at !== undefined;) {
      seen.add(at);
      loop.push(pts.get(at));
      at = links.get(at).find(n => !seen.has(n));
    }
    if (loop.length > 6) out.push(loop);
  }
  return out;
}
// Cheapest way over a grid. cost: one number per cell, Infinity = wall. turn: price of each 45 degree bend; sharp bends are not allowed with it.
const way = { n: 0, stamp: 0 };
function route(grid, cost, ax, ay, bx, by, turn) {
  const { nx, ny, cell, margin } = grid, n = nx * ny;
  if (way.n !== n) Object.assign(way, { n, g: new Float32Array(n), from: new Int32Array(n), dir: new Int8Array(n), mark: new Int32Array(n), stamp: 0 });
  const { g, from, dir, mark } = way, stamp = ++way.stamp;
  const cellOf = (x, y) => clamp(Math.round((y + margin) / cell), 0, ny - 1) * nx + clamp(Math.round((x + margin) / cell), 0, nx - 1);
  const start = cellOf(ax, ay), goal = cellOf(bx, by), gi = goal % nx, gj = (goal / nx) | 0;
  const heap = [], keys = [];
  const push = (id, k) => {
    let i = heap.length;
    while (i > 0) { const p = (i - 1) >> 1; if (keys[p] <= k) break; heap[i] = heap[p]; keys[i] = keys[p]; i = p; }
    heap[i] = id; keys[i] = k;
  };
  const pop = () => {
    const top = heap[0], id = heap.pop(), k = keys.pop(), len = heap.length;
    if (len) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= len) break;
        if (c + 1 < len && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= k) break;
        heap[i] = heap[c]; keys[i] = keys[c]; i = c;
      }
      heap[i] = id; keys[i] = k;
    }
    return top;
  };
  g[start] = 0; from[start] = -1; dir[start] = -1; mark[start] = stamp;
  push(start, 0);
  const closed = new Uint8Array(n);
  while (heap.length) {
    const at = pop();
    if (at === goal) {
      const out = [];
      for (let c = at; c !== -1; c = from[c]) out.push([(c % nx) * cell - margin, ((c / nx) | 0) * cell - margin]);
      return out.reverse();
    }
    if (closed[at]) continue;
    closed[at] = 1;
    const i = at % nx, j = (at / nx) | 0;
    for (let d = 0; d < 8; d++) {
      const di = DI[d], dj = DJ[d], x = i + di, y = j + dj;
      if (x < 0 || y < 0 || x >= nx || y >= ny) continue;
      const to = y * nx + x;
      if (closed[to] || (cost[to] === Infinity && to !== goal)) continue;
      if (d & 1 && (cost[at + di] === Infinity || cost[at + dj * nx] === Infinity)) continue;
      let c = g[at] + (d & 1 ? 1.4142 : 1) * (to === goal ? 1 : cost[to]);
      if (turn && dir[at] >= 0) { let b = Math.abs(dir[at] - d); if (b > 4) b = 8 - b; if (b > 1) continue; c += b * turn; }
      if (mark[to] === stamp && g[to] <= c) continue;
      mark[to] = stamp; g[to] = c; from[to] = at; dir[to] = d;
      const ex = Math.abs(x - gi), ey = Math.abs(y - gj);
      push(to, c + Math.max(ex, ey) + 0.4142 * Math.min(ex, ey));
    }
  }
  return null;
}
const DI = [1, 1, 0, -1, -1, -1, 0, 1], DJ = [0, 1, 1, 1, 0, -1, -1, -1];

/* ---------------------------------------------------------------- Lines to travel on */

// Average each point with its neighbors, `times` over
function soften(pts, times, closed) {
  const n = pts.length;
  for (let k = 0; k < times; k++) {
    pts = pts.map((p, i) => {
      if (!closed && (i === 0 || i === n - 1)) return p;
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
      return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  return pts;
}
// Even points every `gap` pixels. at(s) gives [x, y, angle].
function lineOf(pts, gap, closed) {
  const src = closed ? pts.concat([pts[0]]) : pts, out = [src[0]];
  let need = gap;
  for (let i = 1; i < src.length; i++) {
    let [x, y] = src[i - 1];
    const [ex, ey] = src[i];
    let d = Math.hypot(ex - x, ey - y);
    while (d >= need) {
      x += (ex - x) / d * need; y += (ey - y) / d * need;
      out.push([x, y]);
      d = Math.hypot(ex - x, ey - y);
      need = gap;
    }
    need -= d;
  }
  if (out.length < 2) out.push(src[src.length - 1].slice());
  const n = out.length, len = closed ? n * gap : (n - 1) * gap;
  const at = s => {
    if (closed) s = ((s % len) + len) % len; else s = clamp(s, 0, len - 0.001);
    const i = Math.floor(s / gap), u = s / gap - i, a = out[i % n], b = closed ? out[(i + 1) % n] : out[Math.min(i + 1, n - 1)];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), Math.atan2(b[1] - a[1], b[0] - a[0])];
  };
  return { pts: out, len, closed: !!closed, gap, at };
}
function trace(g, pts, closed) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  if (closed) g.closePath();
}
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const around = (x, y, r) => [x - r, y - r, x + r, y + r];
function layerOf(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }

/* ---------------------------------------------------------------- Painting */

let still = layerOf(1, 1), before = null, mask = null;
let stale = true, wave = null, touched = [], lastActors = new Map();
const touch = box => { touched.push(box); };             // The theme changed this part of the still layer itself

function refreshStill() {
  if (!stale && still.width === cv.width && still.height === cv.height) return false;
  still.width = cv.width; still.height = cv.height;
  const g = still.getContext('2d');
  g.setTransform(sx, 0, 0, sy, 0, 0);
  g.save();
  theme.still(g);
  g.restore();
  stale = false;
  return true;
}
function join(boxes) {
  const area = b => (b[2] - b[0]) * (b[3] - b[1]);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j], u = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
    if (area(u) <= (area(a) + area(b)) * 1.05) { boxes[i] = u; boxes.splice(j, 1); j = i; }
  }
  return boxes;
}
function paintWave(g, k) {
  if (!mask) mask = layerOf(cv.width, cv.height);
  const m = mask.getContext('2d'), far = Math.hypot(W, H), soft = 120, r = ease(k) * wave.reach;
  m.setTransform(1, 0, 0, 1, 0, 0);
  m.globalCompositeOperation = 'source-over';
  m.clearRect(0, 0, mask.width, mask.height);
  m.setTransform(sx, 0, 0, sy, 0, 0);
  for (const [x, y] of wave.from) {
    const f = m.createRadialGradient(x, y, Math.max(0, r - soft), x, y, r + 1);
    f.addColorStop(0, '#000'); f.addColorStop(1, 'transparent');
    m.fillStyle = f;
    m.beginPath(); m.arc(x, y, Math.min(r + 1, far), 0, TAU); m.fill();
  }
  m.setTransform(1, 0, 0, 1, 0, 0);
  m.globalCompositeOperation = 'source-in';
  m.drawImage(still, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(before, 0, 0);
  g.drawImage(mask, 0, 0);
}
function endWave() { wave = null; before = null; mask = null; }
function draw(now) {                                     // share.js wraps this while it records and times the clip by the argument frame() passes
  const g = cv.getContext('2d');
  sx = cv.width / W; sy = cv.height / H;
  const fresh = g.miterLimit !== SENTINEL;
  if (wave && (paused || before.width !== cv.width || before.height !== cv.height)) endWave();
  const all = refreshStill() || fresh;
  const list = theme.actors(), next = new Map();
  for (const a of list) next.set(a.id, a);
  if (wave) {
    const k = (performance.now() - wave.t) / 1000 / WAVE;
    if (k >= 1) endWave();
    else {
      paintWave(g, k);
      g.setTransform(sx, 0, 0, sy, 0, 0);
      g.globalAlpha = 1;
      for (const a of list) { g.save(); a.paint(g); g.restore(); }
      lastActors = next; touched = [];
      g.miterLimit = SENTINEL + 1;                       // Whatever comes next paints in full
      return;
    }
  }
  let boxes;
  if (all) boxes = [[0, 0, W, H]];
  else {
    boxes = touched.slice();
    for (const a of list) {
      const was = lastActors.get(a.id);
      if (was && was.key === a.key) continue;
      boxes.push(a.box);
      if (was) boxes.push(was.box);
    }
    for (const [id, was] of lastActors) if (!next.has(id)) boxes.push(was.box);
    boxes = join(boxes);
  }
  touched = [];
  for (const b of boxes) {
    const x = clamp(Math.floor(b[0] * sx) - 1, 0, cv.width), y = clamp(Math.floor(b[1] * sy) - 1, 0, cv.height);
    const w = clamp(Math.ceil(b[2] * sx) + 1, 0, cv.width) - x, h = clamp(Math.ceil(b[3] * sy) + 1, 0, cv.height) - y;
    if (w <= 0 || h <= 0) continue;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.drawImage(still, x, y, w, h, x, y, w, h);
    g.setTransform(sx, 0, 0, sy, 0, 0);
    const l = x / sx, t = y / sy, r = (x + w) / sx, d = (y + h) / sy;
    for (const a of list) if (a.box[0] < r && a.box[2] > l && a.box[1] < d && a.box[3] > t) { g.save(); a.paint(g); g.restore(); }
    g.restore();
  }
  g.miterLimit = SENTINEL;
  lastActors = next;
}

/* ---------------------------------------------------------------- Layout and frames */

let lastT = 0, dirty = true, planAt = 0, placed = [];
// Plan the scene again. share.js also calls this when a recording moves an icon.
function commit() {
  planAt = 0;
  const same = (a, b) => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2 && Math.abs(a.w - b.w) < 2;
  const from = icons.filter(a => !placed.some(b => same(a, b))).concat(placed.filter(a => !icons.some(b => same(a, b)))).map(i => [i.x + i.w / 2, i.y + i.h / 2]);
  const smooth = started && !paused && !stale && still.width === cv.width && still.width > 1;
  placed = icons.map(i => ({ x: i.x, y: i.y, w: i.w, h: i.h }));
  if (smooth) {
    before = still;
    still = layerOf(1, 1);
    const spots = from.length ? from.slice(0, 12) : [[W / 2, H / 2]];
    wave = { t: performance.now(), from: spots, reach: Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(c => Math.min(...spots.map(s => Math.hypot(s[0] - c[0], s[1] - c[1]))))) + 130 };
  }
  theme.layout();
  stale = dirty = true;
  if (smooth) { sx = cv.width / W; sy = cv.height / H; refreshStill(); wave.t = performance.now(); }   // The clock starts after the slow part
}
function skip(secs) { for (let t = 0; t < secs; t += 1 / 20) { T += 1 / 20; theme.step(1 / 20); } }
function begin() {
  commit();
  started = true;
  skip(QS.has('warm') ? +QS.get('warm') : theme.warm || 0);
}
function frame(now) {
  requestAnimationFrame(frame);
  if (!started) return;
  if (paused) {                                          // No work while paused. An icon or setting change still lands in one still frame.
    lastT = 0;
    if (planAt) commit();
    if (dirty || wave) { dirty = false; draw(now); }
    return;
  }
  if (P.cap30 && lastT && now - lastT < 31) return;
  if (planAt && now >= planAt) commit();
  const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 1 / 30;
  lastT = now;
  frameN++;
  dirty = false;
  T += dt;
  theme.step(dt);
  draw(now);
}

/* ---------------------------------------------------------------- Host bridge */

function resize() {
  const scale = PREVIEW ? 0.45 : Math.min(devicePixelRatio || 1, P.quality), box = cv.getBoundingClientRect();
  W = box.width || innerWidth;                           // May be fractional
  H = box.height || innerHeight;
  cv.width = Math.round(W * scale);
  cv.height = Math.round(H * scale);
  cv._scale = scale;
  stale = true;
  endWave();
  if (started) commit();
}
function drawGhosts() {
  document.getElementById('ghosts').innerHTML = icons.map(ic => '<div class="ghost" style="left:' + ic.x + 'px;top:' + ic.y + 'px;width:' + ic.w + 'px;height:' + ic.h + 'px"><i></i><b></b></div>').join('');
}
function applySettings(v) {
  let plan = false;
  if (typeof v.seed === 'number' && (v.seed | 0) !== seed) { seed = v.seed | 0; plan = true; }
  for (const s of theme.params) {
    const n = v[s.key];
    if (typeof n !== 'number' || !isFinite(n) || n === P[s.key]) continue;
    P[s.key] = clamp(n, s.min, s.max);
    dirty = true;
    if (s.on === 'layout') plan = true;
    if (s.on === 'still') stale = true;
    if (theme.changed) theme.changed(s.key);
  }
  if (plan && started) planAt = performance.now() + (PREVIEW ? 90 : 0) || 1;   // A dragged slider plans once per pause, not once per pixel
}
function startHostedMode() {
  document.body.classList.add('wall');
  if (PREVIEW) document.body.classList.add('preview');
  const handle = m => {
    if (!m) return;
    if (m.t === 'pause') { paused = PREVIEW ? false : !!m.v; dirty = true; return; }
    if (m.t === 'settings') { applySettings(m.v || {}); return; }
    if (m.t === 'reset') { applySettings(Object.assign({}, DEFAULTS, m.v || {})); return; }
    if (m.t !== 'icons') return;
    const k = window.devicePixelRatio || 1;
    icons = m.vis ? m.r.map(([l, t, r, b]) => ({ x: l / k, y: t / k, w: (r - l) / k, h: (b - t) / k })) : [];
    if (PREVIEW) drawGhosts();
    if (started) commit(); else begin();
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
// Plain page (no flags): sample icons to drag. Flags: ?seed=<n>, ?warm=<seconds>, and any public setting, such as ?sigma=40
function startStandalone() {
  document.body.classList.add('preview');
  const put = (c, r) => icons.push({ x: 12 + c * 76, y: 14 + r * 100, w: 76, h: 92 });
  for (let i = 0; i < 6; i++) put(0, i);
  for (let i = 0; i < 3; i++) put(1, i);
  for (let i = 0; i < 4; i++) put(7 + (i % 2), 3 + (i >> 1));
  for (const s of theme.params) if (QS.has(s.key)) P[s.key] = clamp(+QS.get(s.key), s.min, s.max);
  if (QS.has('seed')) seed = +QS.get('seed') | 0;
  let held = null;
  addEventListener('pointerdown', e => { const ic = icons.find(i => boxDist(i, e.clientX, e.clientY) < 0); if (ic) held = { ic, dx: e.clientX - ic.x, dy: e.clientY - ic.y }; });
  addEventListener('pointermove', e => { if (held) { held.ic.x = e.clientX - held.dx; held.ic.y = e.clientY - held.dy; drawGhosts(); } });
  addEventListener('pointerup', () => { if (held) { held = null; commit(); } });
  drawGhosts();
  begin();
}
function runTheme(def) {
  theme = def;
  for (const s of def.params) P[s.key] = s.value;
  DEFAULTS = Object.assign({}, P);
  let timer = 0;
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(resize, 80); });
  resize();
  if (WALL || PREVIEW) startHostedMode(); else startStandalone();
  requestAnimationFrame(frame);
}
