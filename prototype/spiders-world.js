// Deskland · Tiny Spiders, part 1: the world.
// Icons are solid ground that nobody walks on. This file knows how much room there is around them, finds a way
// from one free place to another, and plans webs that hang between icon borders and screen edges.
// All positions are CSS px. spiders.js (part 2) holds behavior, drawing, and the host bridge.
'use strict';

const TAU = Math.PI * 2, TASKBAR = 48;
const CELL = 18;                     // Path grid cell
const SILK_GAP = 3;                  // Silk ties on this far outside an icon rectangle
let W = 800, H = 600;
let icons = [];
let pad = 14;                        // Spiders keep their body at least this far from an icon (setting "sigma")
let unit = 1;                        // Larger on tall screens at low scaling, so spiders and webs keep their share of the desktop
let worldVer = 0;                    // Goes up on every icon or size change, so walkers plan again
let webs = [];                       // Every web on screen, planned ones included
let recent = [];                     // Last web places; a new spider looks elsewhere

/* ---------------------------------------------------------------- Random numbers */

let rngState = 1;
function rnd() {                     // mulberry32: the same seed gives the same desktop life
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rand = (a, b) => a + (b - a) * rnd();
const pick = a => a[(rnd() * a.length) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, k) => a + (b - a) * k;

/* ---------------------------------------------------------------- Room around the icons */

const floorY = () => H - TASKBAR;    // Nobody walks or lives under the taskbar; silk may still tie on below it

function iconRoom(x, y) {
  let best = Infinity;
  for (let i = 0; i < icons.length; i++) {
    const ic = icons[i];
    const dx = x - clamp(x, ic.x, ic.x + ic.w), dy = y - clamp(y, ic.y, ic.y + ic.h);
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
// Does the segment stay at least `need` outside every icon? (rectangles grown by need, slab test)
function clearLine(x0, y0, x1, y1, need) {
  const dx = x1 - x0, dy = y1 - y0;
  for (let i = 0; i < icons.length; i++) {
    const ic = icons[i];
    const l = ic.x - need, r = ic.x + ic.w + need, t = ic.y - need, b = ic.y + ic.h + need;
    let lo = 0, hi = 1;
    if (Math.abs(dx) < 1e-9) { if (x0 <= l || x0 >= r) continue; }
    else {
      const p = (l - x0) / dx, q = (r - x0) / dx;
      lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
    }
    if (Math.abs(dy) < 1e-9) { if (y0 <= t || y0 >= b) continue; }
    else {
      const p = (t - y0) / dy, q = (b - y0) / dy;
      lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
    }
    if (lo < hi) return false;
  }
  return true;
}
// Does a segment touch a box [left, top, right, bottom]?
function cutsBox(x0, y0, x1, y1, b) {
  let lo = 0, hi = 1;
  for (const [from, d, a, z] of [[x0, x1 - x0, b[0], b[2]], [y0, y1 - y0, b[1], b[3]]]) {
    if (Math.abs(d) < 1e-9) { if (from < a || from > z) return false; continue; }
    const p = (a - from) / d, q = (z - from) / d;
    lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
  }
  return lo <= hi;
}
// First wall in a direction: an icon border (grown by SILK_GAP) or a screen edge.
function cast(x, y, a, bottom) {
  const dx = Math.cos(a), dy = Math.sin(a);
  let best = Infinity, icon = false;
  if (dx > 1e-6) best = Math.min(best, (W - x) / dx);
  if (dx < -1e-6) best = Math.min(best, -x / dx);
  if (dy > 1e-6) best = Math.min(best, (bottom - y) / dy);
  if (dy < -1e-6) best = Math.min(best, -y / dy);
  for (let i = 0; i < icons.length; i++) {
    const ic = icons[i];
    const l = ic.x - SILK_GAP, r = ic.x + ic.w + SILK_GAP, t = ic.y - SILK_GAP, b = ic.y + ic.h + SILK_GAP;
    let lo = 0, hi = best;
    if (Math.abs(dx) < 1e-6) { if (x < l || x > r) continue; }
    else { const p = (l - x) / dx, q = (r - x) / dx; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); }
    if (Math.abs(dy) < 1e-6) { if (y < t || y > b) continue; }
    else { const p = (t - y) / dy, q = (b - y) / dy; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); }
    if (lo <= hi && lo < best) { best = lo; icon = true; }
  }
  return { d: best, x: x + dx * best, y: y + dy * best, icon };
}
// Something to hold on to: an icon border or a screen edge right here.
function wallNear(x, y, tol) {
  return x <= tol || x >= W - tol || y <= tol || y >= floorY() - tol || iconRoom(x, y) <= tol;
}

/* ---------------------------------------------------------------- Path grid */

let cols = 1, rows = 1, room = new Float32Array(1), comp = new Int16Array(1);   // comp: connected free area, -1 = blocked

function buildWorld() {
  worldVer++;
  unit = clamp(H / 940, 1, 1.6);
  cols = Math.max(1, Math.ceil(W / CELL));
  rows = Math.max(1, Math.floor(floorY() / CELL));
  room = new Float32Array(cols * rows);
  comp = new Int16Array(cols * rows).fill(-1);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) room[j * cols + i] = iconRoom((i + 0.5) * CELL, (j + 0.5) * CELL);
  let n = 0;
  const stack = [];
  for (let c = 0; c < comp.length; c++) {
    if (comp[c] >= 0 || room[c] < pad + 2) continue;
    comp[c] = n;
    stack.push(c);
    while (stack.length) {
      const k = stack.pop(), i = k % cols, j = (k / cols) | 0;
      if (i > 0) spread(k - 1);
      if (i < cols - 1) spread(k + 1);
      if (j > 0) spread(k - cols);
      if (j < rows - 1) spread(k + cols);
    }
    n++;
  }
  function spread(k) { if (comp[k] < 0 && room[k] >= pad + 2) { comp[k] = n; stack.push(k); } }
}
const cellX = c => ((c % cols) + 0.5) * CELL;
const cellY = c => (((c / cols) | 0) + 0.5) * CELL;
// Nearest free cell, optionally inside one connected area. Returns -1 when there is none within reach.
function freeCell(x, y, want) {
  const ci = clamp((x / CELL) | 0, 0, cols - 1), cj = clamp((y / CELL) | 0, 0, rows - 1);
  for (let r = 0; r < 16; r++) {
    let best = -1, bd = Infinity;
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= cols || j >= rows) continue;
      const c = j * cols + i;
      if (comp[c] < 0 || (want !== undefined && comp[c] !== want)) continue;
      const d = Math.hypot(cellX(c) - x, cellY(c) - y);
      if (d < bd) { bd = d; best = c; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
function areaAt(x, y) { const c = freeCell(x, y); return c < 0 ? -1 : comp[c]; }
// Way from A to B as a list of points, or null when icons seal it off. Walking along walls costs less than crossing open floor,
// so spiders and beetles follow icon borders and screen edges like branches.
function route(x0, y0, x1, y1) {
  const need = Math.min(pad, iconRoom(x0, y0), iconRoom(x1, y1)) - 0.5;
  if (clearLine(x0, y0, x1, y1, Math.max(0, need)) && Math.hypot(x1 - x0, y1 - y0) < 260) return [[x1, y1]];
  const from = freeCell(x0, y0);
  if (from < 0) return null;
  const to = freeCell(x1, y1, comp[from]);
  if (to < 0 || Math.hypot(cellX(to) - x1, cellY(to) - y1) > 90) return null;
  const cost = new Float64Array(comp.length).fill(Infinity), prev = new Int32Array(comp.length).fill(-1), shut = new Uint8Array(comp.length);
  const heap = [[0, from]];
  const tx = to % cols, ty = (to / cols) | 0;
  cost[from] = 0;
  while (heap.length) {
    const c = pop(heap)[1];
    if (c === to) break;
    if (shut[c]) continue;
    shut[c] = 1;
    const i = c % cols, j = (c / cols) | 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if (!a && !b) continue;
      const u = i + a, v = j + b;
      if (u < 0 || v < 0 || u >= cols || v >= rows) continue;
      const k = v * cols + u;
      if (comp[k] < 0 || shut[k] || (a && b && (comp[j * cols + u] < 0 || comp[v * cols + i] < 0))) continue;
      const edge = Math.min(room[k], (u + 0.5) * CELL, (cols - u - 0.5) * CELL, (v + 0.5) * CELL, (rows - v - 0.5) * CELL);
      const step = (a && b ? 1.4142 : 1) * (1 + 0.9 * clamp((edge - 40) / 140, 0, 1));
      if (cost[c] + step < cost[k]) {
        cost[k] = cost[c] + step;
        prev[k] = c;
        push(heap, [cost[k] + Math.hypot(u - tx, v - ty), k]);
      }
    }
  }
  if (prev[to] < 0 && to !== from) return null;
  const cells = [];
  for (let c = to; c >= 0; c = prev[c]) cells.push([cellX(c), cellY(c)]);
  cells.reverse();
  // Drop points that a short straight walk can skip. Long skips would cut the corners the cost above asked for.
  const out = [];
  let at = [x0, y0], k = 0;
  while (k < cells.length) {
    let n = k;
    while (n + 1 < cells.length && n - k < 5 && clearLine(at[0], at[1], cells[n + 1][0], cells[n + 1][1], Math.max(0, Math.min(pad, iconRoom(at[0], at[1])) - 0.5))) n++;
    out.push(cells[n]);
    at = cells[n];
    k = n + 1;
  }
  out.push([x1, y1]);
  return out;
}
function push(h, v) {
  let i = h.length;
  h.push(v);
  while (i && h[(i - 1) >> 1][0] > v[0]) { h[i] = h[(i - 1) >> 1]; i = (i - 1) >> 1; }
  h[i] = v;
}
function pop(h) {
  const top = h[0], v = h.pop();
  if (!h.length) return top;
  let i = 0;
  for (;;) {
    let c = i * 2 + 1;
    if (c >= h.length) break;
    if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++;
    if (h[c][0] >= v[0]) break;
    h[i] = h[c];
    i = c;
  }
  h[i] = v;
  return top;
}
// A free cell right beside a wall (an icon border or a screen edge) in one connected area.
function wallCell(area, where) {
  for (let n = 0; n < 400; n++) {
    const c = (rnd() * comp.length) | 0;
    if (comp[c] < 0 || (area >= 0 && comp[c] !== area)) continue;
    const i = c % cols, j = (c / cols) | 0;
    const edge = i === 0 || i === cols - 1 || j === 0, icon = room[c] < pad + CELL * 1.5;
    if (where === 'edge' ? edge : where === 'icon' ? icon : edge || icon) return c;
  }
  return -1;
}

/* ---------------------------------------------------------------- Webs
   A web is a list of threads in building order. A thread is a curve from node a to node b with one control point.
   Nodes are shared, so the whole web trembles as one piece. node.w: 0 tied to a wall, 1 free to swing. */

function node(x, y, w, tied) { return { x, y, w, tied: !!tied, ox: 0, oy: 0 }; }
function thread(a, b, phase, sagX, sagY) {
  return { a, b, phase, cx: (a.x + b.x) / 2 + (sagX || 0), cy: (a.y + b.y) / 2 + (sagY || 0), len: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), done: false };
}
function threadAt(t, u) {
  const v = 1 - u;
  return [v * v * t.a.x + 2 * u * v * t.cx + u * u * t.b.x, v * v * t.a.y + 2 * u * v * t.cy + u * u * t.b.y];
}
function makeWeb(kind, threads, home, face) {
  const nodes = new Set();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, total = 0;
  for (const t of threads) { nodes.add(t.a); nodes.add(t.b); total += t.len; }
  for (const n of nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  return { kind, threads, nodes: [...nodes], home, face, box: [x0, y0, x1, y1], total, waves: [], live: false,
    built: 0, age: 0, dew: 0, dewAt: [], meals: 0, quota: 3, until: Infinity, broken: false };
}
// Coarse squares that a web covers, with a margin. Threads never move, so this is worked out once.
function footprint(web) {
  if (web.cells) return web.cells;
  web.cells = new Set();
  for (const t of web.threads) for (let i = 0, n = Math.ceil(t.len / 10); i <= n; i++) {
    const p = threadAt(t, i / n), cx = Math.round(p[0] / 20), cy = Math.round(p[1] / 20);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) web.cells.add((cx + a) * 4096 + cy + b);
  }
  return web.cells;
}
// Would this web run into an icon or into another web?
function webFits(web) {
  for (const t of web.threads) if (t.len > 12 && !clearLine(t.a.x, t.a.y, t.b.x, t.b.y, t.a.tied || t.b.tied ? SILK_GAP - 0.6 : SILK_GAP)) return false;
  for (const o of webs) {
    if (o === web || o.box[0] > web.box[2] + 24 || o.box[2] < web.box[0] - 24 || o.box[1] > web.box[3] + 24 || o.box[3] < web.box[1] - 24) continue;
    const taken = footprint(o);
    for (const t of web.threads) for (let i = 0, n = Math.ceil(t.len / 10); i <= n; i++) {
      const p = threadAt(t, i / n);
      if (taken.has(Math.round(p[0] / 20) * 4096 + Math.round(p[1] / 20))) return false;
    }
  }
  return true;
}
// After an icon moved: is any thread now under an icon, is the resting place too close to one, or did a tie lose its wall?
function webHit(web) {
  if (iconRoom(web.home[0], web.home[1]) < pad * 0.75) return true;
  for (const t of web.threads) if (!clearLine(t.a.x, t.a.y, t.b.x, t.b.y, 1)) return true;
  for (const n of web.nodes) if (n.tied && !wallNear(n.x, n.y, 12)) return true;
  return false;
}
const staleness = (x, y) => recent.reduce((s, p) => s + Math.max(0, 1 - Math.hypot(x - p[0], y - p[1]) / 380), 0);

// Orb weaver: a wheel in a large open space. Frame and wheel stay inside the empty circle around the hub; mooring lines reach out to walls.
function planOrb(area) {
  const spots = [];
  for (let n = 0; n < 260; n++) {
    const x = rand(60, W - 60), y = rand(60, floorY() - 60);
    const c = ((y / CELL) | 0) * cols + ((x / CELL) | 0);
    if (!(comp[c] >= 0) || (area >= 0 && comp[c] !== area)) continue;
    const r = Math.min(iconRoom(x, y), x, W - x, y, floorY() - y);
    if (r < 64 * unit) continue;
    const far = (Math.min(x, W - x) + Math.min(y, H - y)) * 0.12;
    spots.push({ x, y, r, score: Math.min(r, 190 * unit) * 1.4 - far * (icons.length ? 0.6 : 1) - staleness(x, y) * 140 + rnd() * 50 });
  }
  spots.sort((a, b) => b.score - a.score);
  for (const s of spots.slice(0, 26)) {
    const web = orbAt(s.x, s.y, Math.min(s.r * 0.94, rand(112, 178) * unit));
    if (web && webFits(web)) return web;
  }
  return null;
}
function orbAt(x, y, R) {
  const n = 5 + ((rnd() * 3) | 0), turn = rnd() * TAU;
  const hub = node(x, y, 1), frame = [];
  for (let k = 0; k < n; k++) {
    const a = turn + (k + rand(-0.22, 0.22)) / n * TAU, r = R * rand(0.9, 1);
    const fx = x + Math.cos(a) * r, fy = y + Math.sin(a) * r;
    let best = null;
    for (let i = -6; i <= 6; i++) {
      const hit = cast(fx, fy, a + i * 0.2, H);
      const price = hit.d * (1 + Math.abs(i) * 0.05);
      if (!best || price < best.price) best = { price, hit };
    }
    if (best.hit.d > 680 * unit) continue;
    frame.push({ a, r, node: node(fx, fy, 0.45), tie: node(best.hit.x, best.hit.y, 0, true) });
  }
  const m = frame.length;
  if (m < 4) return null;
  for (let k = 0; k < m; k++) {
    const gap = (frame[(k + 1) % m].a - frame[k].a + TAU * 2) % TAU;
    if (gap > 2.5) return null;                          // The hub must sit inside the frame
  }
  const threads = [];
  // Phase 1: frame. Every strand ends on something, so no silk hangs in the air.
  threads.push(thread(frame[0].tie, frame[0].node, 1), thread(frame[0].node, frame[1].node, 1), thread(frame[1].node, frame[1].tie, 1));
  for (let k = 2; k < m; k++) threads.push(thread(frame[k].tie, frame[k].node, 1), thread(frame[k].node, frame[k - 1].node, 1));
  threads.push(thread(frame[m - 1].node, frame[0].node, 1));
  // Phase 2: spokes. The first one runs right across and makes the hub, the rest are added on alternating sides.
  const count = Math.round(clamp(R / unit / 7.5, 15, 24)), spokes = [];
  for (let i = 0; i < count; i++) {
    const a = turn + (i + rand(-0.16, 0.16)) / count * TAU;
    const q = frameReach(frame, x, y, a);
    spokes.push({ a, q, end: node(x + Math.cos(a) * q, y + Math.sin(a) * q, 0.55) });
  }
  const half = count >> 1;
  threads.push(thread(spokes[0].end, hub, 2), thread(hub, spokes[half].end, 2));
  const order = [];
  for (let i = 1; i < half; i++) order.push(i, (i + half) % count);
  if (count % 2) order.push(count - 1);
  for (const i of order) if (i !== half && i !== 0) threads.push(thread(hub, spokes[i].end, 2));
  // Phase 3: the hub rings, then the sticky spiral from the rim inward.
  const ring = (f0, f1, turns) => {
    const total = Math.round(turns * count);
    let last = null;
    for (let i = 0; i <= total; i++) {
      const s = spokes[i % count], f = lerp(f0, f1, i / total) + rand(-0.006, 0.006);
      const p = node(x + Math.cos(s.a) * s.q * f, y + Math.sin(s.a) * s.q * f, lerp(1, 0.55, f));
      if (last) {
        const mx = (last.x + p.x) / 2, my = (last.y + p.y) / 2;
        threads.push(thread(last, p, 3, (x - mx) * 0.055, (y - my) * 0.055));
      }
      last = p;
    }
  };
  ring(0.05, 0.14, 2);
  ring(0.94, 0.25, (R * 0.69) / (rand(9, 11.5) * unit));
  return makeWeb('orb', threads, [x, y], Math.PI / 2);
}
function frameReach(frame, x, y, a) {
  const dx = Math.cos(a), dy = Math.sin(a);
  for (let k = 0; k < frame.length; k++) {
    const p = frame[k].node, q = frame[(k + 1) % frame.length].node;
    const ex = q.x - p.x, ey = q.y - p.y, det = ex * dy - ey * dx;
    if (Math.abs(det) < 1e-6) continue;
    const u = ((x - p.x) * dy - (y - p.y) * dx) / det;
    const d = ((x - p.x) * ey - (y - p.y) * ex) / det;
    if (u >= -1e-6 && u <= 1.000001 && d > 0) return d;
  }
  return frame[0].r * 0.8;
}

// Corner spinner: a small hammock where two walls meet (a screen corner, or an icon column against a screen edge).
function planCorner(area) {
  const found = [];
  for (let n = 0; n < 420; n++) {
    let x, y;
    if (n < 8) { x = n & 1 ? W - 60 : 60; y = n & 2 ? floorY() - 60 : 60; } else { x = rand(30, W - 30); y = rand(30, floorY() - 30); }
    const c = ((y / CELL) | 0) * cols + ((x / CELL) | 0);
    if (!(comp[c] >= 0) || (area >= 0 && comp[c] !== area)) continue;
    const ux = n < 8 ? (n & 1 ? -1 : 1) : rnd() < 0.5 ? -1 : 1, vy = n < 8 ? (n & 2 ? -1 : 1) : rnd() < 0.5 ? -1 : 1;
    const side = cast(x, y, ux > 0 ? Math.PI : 0, floorY()), top = cast(x, y, vy > 0 ? -Math.PI / 2 : Math.PI / 2, floorY());
    if (side.d > 170 * unit || top.d > 170 * unit) continue;
    const X = side.x, Y = top.y, most = rand(100, 165) * unit;
    let lu = 0, lv = 0;
    while (lu < most && wallBehind(X + ux * (lu + 8), Y + vy * 4, 0, -vy)) lu += 8;
    while (lv < most && wallBehind(X + ux * 4, Y + vy * (lv + 8), -ux, 0)) lv += 8;
    if (lu < 64 || lv < 64) continue;
    if (lu / lv > 2 || lv / lu > 2) { lu = Math.min(lu, lv * 2); lv = Math.min(lv, lu * 2); }
    found.push({ X, Y, ux, vy, lu, lv, score: Math.min(lu, lv) + (side.icon || top.icon ? 30 : 0) - staleness(X, Y) * 130 + rnd() * 60 });
  }
  found.sort((a, b) => b.score - a.score);
  for (const f of found.slice(0, 20)) {
    const web = cornerAt(f);
    if (web && webFits(web)) return web;
  }
  return null;
}
function wallBehind(x, y, dx, dy) {
  if (x < 2 || x > W - 2 || y < 2 || y > floorY() - 2) return false;
  if (iconRoom(x, y) < 1) return false;
  const hit = cast(x, y, Math.atan2(dy, dx), floorY());
  return hit.d < 16;
}
function cornerAt(f) {
  const { X, Y, ux, vy, lu, lv } = f;
  const at = (u, v) => [X + ux * u, Y + vy * v];
  const knot = at(5, 5), hub = node(knot[0], knot[1], 0.1);
  const n = 5 + ((rnd() * 2) | 0), threads = [], rims = [];
  // Points on a curve that bows toward the corner, from one wall to the other
  const curve = (g, k) => {
    const a = k / n * Math.PI / 2, bow = 1 - 0.2 * Math.sin(a * 2);
    return at(5 + lu * g * Math.cos(a) * bow * 0.97, 5 + lv * g * Math.sin(a) * bow * 0.97);
  };
  const row = (g, phase, back) => {
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const j = k && k < n ? g * rand(0.97, 1.03) : g;
      let p = curve(j, k);
      if (k === 0) p = at(5 + lu * g, 0);
      if (k === n) p = at(0, 5 + lv * g);
      pts.push(node(p[0], p[1], k && k < n ? g : 0, !k || k === n));
    }
    if (back) pts.reverse();
    for (let k = 0; k < n; k++) {
      const a = pts[k], b = pts[k + 1], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      threads.push(thread(a, b, phase, (X - mx) * 0.07, (Y - my) * 0.07));
    }
    return back ? pts.slice().reverse() : pts;
  };
  rims.push(row(1, 1, false));
  for (let k = 1; k < n; k++) threads.push(thread(hub, rims[0][k], 2));
  const steps = Math.round(clamp(Math.min(lu, lv) / (12 * unit), 5, 11));
  for (let i = 1; i < steps; i++) row(1 - i / steps * 0.86, 3, i % 2 === 1);
  // A few loose stitches make it read as a hammock instead of a slice of a wheel
  for (let i = 0; i < 5; i++) {
    const k = 1 + ((rnd() * (n - 1)) | 0), p = curve(rand(0.35, 0.62), k), q = curve(rand(0.66, 0.96), clamp(k + (rnd() < 0.5 ? -1 : 1), 1, n - 1));
    threads.push(thread(node(p[0], p[1], 1), node(q[0], q[1], 1), 3));
  }
  let home = at(lu * 0.5, lv * 0.5);
  for (let g = 0.2; g < 0.6; g += 0.04) {
    const p = at(lu * g, lv * g);
    if (iconRoom(p[0], p[1]) >= pad + 3 && Math.min(p[0], W - p[0], p[1], floorY() - p[1]) > 16) { home = p; break; }
  }
  return makeWeb('corner', threads, home, Math.atan2(vy, ux));
}

// Bridge builder: a few long cables across a narrow channel, with a zigzag ladder between them.
function planBridge(area) {
  const found = [];
  for (let n = 0; n < 420; n++) {
    const x = rand(30, W - 30), y = rand(30, floorY() - 30);
    const c = ((y / CELL) | 0) * cols + ((x / CELL) | 0);
    if (!(comp[c] >= 0) || (area >= 0 && comp[c] !== area)) continue;
    const level = rnd() < 0.6, a = level ? 0 : Math.PI / 2;
    const p = cast(x, y, a + Math.PI, floorY()), q = cast(x, y, a, floorY()), span = p.d + q.d;
    if (span < 84 || span > 460 * unit || (!p.icon && !q.icon)) continue;
    const both = p.icon && q.icon;
    found.push({ x, y, level, span, score: (both ? 150 : 0) - Math.abs(span - 190) * 0.3 - staleness(x, y) * 130 + rnd() * 70 });
  }
  found.sort((a, b) => b.score - a.score);
  for (const f of found.slice(0, 24)) {
    const web = bridgeAt(f);
    if (web && webFits(web)) return web;
  }
  return null;
}
function bridgeAt(f) {
  const a = f.level ? 0 : Math.PI / 2, lines = f.span > 150 ? 4 : 3, gap = rand(13, 19) * unit, cables = [];
  for (let i = 0; i < lines; i++) {
    const off = (i - (lines - 1) / 2) * gap, x = f.x + (f.level ? 0 : off), y = f.y + (f.level ? off : 0);
    if (x < 20 || y < 20 || x > W - 20 || y > floorY() - 20) return null;
    const p = cast(x, y, a + Math.PI, floorY()), q = cast(x, y, a, floorY());
    if (Math.abs(p.d + q.d - f.span) > 46) return null;
    const sag = f.span * (0.045 + 0.02 * i);
    cables.push(thread(node(p.x, p.y, 0, true), node(q.x, q.y, 0, true), 1, f.level ? 0 : sag, f.level ? sag : 0));
  }
  const threads = [];
  // The spider goes back and forth: every second cable is spun from the far side
  cables.forEach((c, i) => threads.push(i % 2 ? (c.a = [c.b, c.b = c.a][0], c) : c));
  const on = (i, u) => { const p = threadAt(cables[i], i % 2 ? 1 - u : u); return node(p[0], p[1], 4 * u * (1 - u)); };
  // Phase 2: ties between neighbouring cables. Phase 3: the zigzag.
  for (let i = 0; i + 1 < lines; i++) for (const u of [0.16, 0.5, 0.84]) threads.push(thread(on(i, u), on(i + 1, u + rand(-0.03, 0.03)), 2));
  for (let i = 0; i + 1 < lines; i++) {
    const steps = Math.round(clamp(f.span / (11 * unit), 8, 30));
    let last = null;
    for (let k = 0; k <= steps; k++) {
      const s = i % 2 ? 1 - k / steps : k / steps, p = on(i + (k % 2), 0.12 + s * 0.76);
      if (last) threads.push(thread(last, p, 3));
      last = p;
    }
  }
  const h = threadAt(cables[lines >> 1], 0.5);
  return makeWeb('bridge', threads, h, f.level ? (rnd() < 0.5 ? 0 : Math.PI) : Math.PI / 2);
}

const PLANS = { orb: planOrb, corner: planCorner, bridge: planBridge };
