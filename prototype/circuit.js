// Deskland · Circuit Board. Icons are chips. Pins, parts, and traces share one 12 px grid, so traces never touch:
// a trace takes its grid cells, and the next one has to find a way around.
'use strict';

const CELL = 12, EDGE = 24;
let parts = [], traces = [], holes = [], leds = [], runs = [], sparks = [];
let grid = null, taken = null, col = null, glowArt = null, nextRun = 0, runId = 0;

const nodeOf = v => Math.round(v / CELL) * CELL;
const slot = (x, y) => Math.round((y + EDGE) / CELL) * grid.nx + Math.round((x + EDGE) / CELL);
const inside = (x, y) => x > 2 && y > 2 && x < W - 2 && y < H - 2;

function palette() {
  const b = rgbOf(P.board), dark = luma(b) < 0.12;
  const pour = mix(b, [255, 255, 255], dark ? 0.045 : 0.03), tint = mix(b, [190, 255, 210], 0.5);
  col = { base: mix(b, [0, 0, 0], 0.34), pour, line: mix(b, tint, 0.5), shine: mix(b, [255, 255, 255], 0.42), silk: 'rgba(236,244,238,.62)', gold: '#d9b45c', goldDark: '#8d6a24', glow: rgbOf(P.glow) };
  glowArt = null;
}
function glowOf(c) {
  const s = layerOf(96, 96), g = s.getContext('2d'), f = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  f.addColorStop(0, css(mix(c, [255, 255, 255], 0.65))); f.addColorStop(0.14, css(c, 0.85)); f.addColorStop(0.4, css(c, 0.22)); f.addColorStop(1, css(c, 0));
  g.fillStyle = f; g.fillRect(0, 0, 96, 96);
  return s;
}

/* ---------------------------------------------------------------- Plan */

// Pins on one side of a box, on grid nodes. side: 0 right, 1 down, 2 left, 3 up
function pinsOn(part, side, every, inset) {
  const { x, y, w, h } = part, flat = side & 1, a = (flat ? x : y) + inset, b = (flat ? x + w : y + h) - inset, row = [];
  const edge = side === 0 ? x + w : side === 1 ? y + h : side === 2 ? x : y, out = side < 2 ? 1 : -1;
  const tip = out > 0 ? Math.ceil((edge + 7) / CELL) * CELL : Math.floor((edge - 7) / CELL) * CELL;
  for (let p = Math.ceil(a / CELL) * CELL; p <= b; p += CELL * every) {
    const px = flat ? p : tip, py = flat ? tip : p;
    if (!inside(px, py) || icons.some(ic => boxDist(ic, px, py) < 5)) continue;
    row.push({ x: px, y: py, bx: flat ? p : edge, by: flat ? edge : p, side, part, used: false });
  }
  if (row.length) part.rows.push(row);
}
function layoutCircuit() {
  const rnd = rngOf(seed);
  parts = []; traces = []; holes = []; leds = []; runs = []; sparks = [];
  let ref = { U: 1, C: 1, R: 1, L: 1, Y: 1 };
  const add = (kind, letter, x, y, w, h) => { const p = { kind, name: letter + ref[letter]++, x, y, w, h, rows: [], seed: rnd() * 1e6 | 0, n: parts.length }; parts.push(p); return p; };
  for (const ic of icons) {
    const p = add('icon', 'U', ic.x + 3, ic.y + 2, ic.w - 6, ic.h - 4);
    const next = [[ic.x + ic.w + 20, ic.y + ic.h / 2], [ic.x + ic.w / 2, ic.y + ic.h + 24], [ic.x - 20, ic.y + ic.h / 2], [ic.x + ic.w / 2, ic.y - 24]];
    next.forEach(([x, y], side) => { if (!icons.some(o => o !== ic && boxDist(o, x, y) < 0)) pinsOn(p, side, 1, 9); });
  }
  const away = (x, y) => {
    let d = iconDist(x, y) - P.sigma;
    for (const p of parts) if (p.kind !== 'icon') d = Math.min(d, boxDist(p, x, y) - 30);
    return d;
  };
  const place = (w, h, extra) => {
    const r = Math.hypot(w, h) / 2 + extra, s = findSpot(rnd, r, r + 30 * rnd(), away, r * 0.8);
    return s && [nodeOf(s[0] - w / 2), nodeOf(s[1] - h / 2)];
  };
  const area = W * H / 1e6, many = n => Math.round(n * area * P.parts);
  let s = place(132, 132, 40);
  if (s) { const p = add('cpu', 'U', s[0], s[1], 132, 132); for (let i = 0; i < 4; i++) pinsOn(p, i, 1, 12); }
  for (let i = many(8); i > 0; i--) {
    const tall = rnd() < 0.5, a = 60 + CELL * (rnd() * 4 | 0), b = 40, w = tall ? b : a, h = tall ? a : b;
    if ((s = place(w, h, 24))) { const p = add('chip', 'U', s[0], s[1], w, h); pinsOn(p, tall ? 0 : 1, 1, 7); pinsOn(p, tall ? 2 : 3, 1, 7); }
  }
  for (let i = many(6); i > 0; i--) { const d = rnd() < 0.4 ? 40 : 28; if ((s = place(d, d, 16))) { const p = add('can', 'C', s[0], s[1], d, d); pinsOn(p, 0, 9, d / 2 - 7); pinsOn(p, 2, 9, d / 2 - 7); } }
  for (let i = many(2); i > 0; i--) if ((s = place(48, 20, 16))) { const p = add('crystal', 'Y', s[0], s[1], 48, 20); pinsOn(p, 0, 9, 4); pinsOn(p, 2, 9, 4); }
  for (let i = many(11); i > 0; i--) {                   // Small parts stand in rows
    const n = 2 + rnd() * 4 | 0, led = rnd() < 0.42;
    if (!(s = place(n * 24, 14, 20))) continue;
    for (let k = 0; k < n; k++) {
      const p = add(led ? 'led' : rnd() < 0.5 ? 'res' : 'cap', led ? 'L' : 'R', s[0] + k * 24, s[1], 10, 16);
      pinsOn(p, 1, 9, 0); pinsOn(p, 3, 9, 0);
      if (led) leds.push({ p, t: rnd() * 9, on: 0.4 + rnd() * 2.2, off: 0.5 + rnd() * 3.5, flash: 0, c: rnd() < 0.6 ? null : [[255, 84, 70], [255, 190, 60], [90, 170, 255]][rnd() * 3 | 0] });
    }
  }
  for (const [x, y] of [[30, 30], [W - 30, 30], [30, H - 80], [W - 30, H - 80]]) if (away(x, y) > 6) holes.push([x, y, 11]);

  grid = gridOf(CELL, EDGE, () => 1);
  taken = grid.v;
  for (let j = 0, n = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++, n++) {
    const x = i * CELL - EDGE, y = j * CELL - EDGE;
    if (iconDist(x, y) < 5) taken[n] = Infinity;
    else if (holes.some(h => Math.hypot(h[0] - x, h[1] - y) < 24)) taken[n] = Infinity;
    else taken[n] = 1 + 1.2 * noise(x / 90, y / 90);     // Uneven ground, so long traces do not all bend at the same place
  }
  const all = [];
  for (const p of parts) {
    const i0 = Math.ceil((p.x - 6 + EDGE) / CELL), i1 = Math.floor((p.x + p.w + 6 + EDGE) / CELL), j0 = Math.ceil((p.y - 6 + EDGE) / CELL), j1 = Math.floor((p.y + p.h + 6 + EDGE) / CELL);
    for (let j = Math.max(0, j0); j <= Math.min(grid.ny - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(grid.nx - 1, i1); i++) taken[j * grid.nx + i] = Infinity;
    for (const r of p.rows) { all.push(r); for (const q of r) taken[slot(q.x, q.y)] = Infinity; }
  }
  const wire = (a, bx, by, b) => {
    const path = route(grid, taken, a.x, a.y, bx, by, 0.6);
    if (!path || path.length < 3) return false;
    for (const [x, y] of path) taken[slot(x, y)] = Infinity;
    a.used = true; if (b) b.used = true;
    const corners = path.filter((p, i) => !i || i === path.length - 1 || path[i - 1][0] + path[i + 1][0] !== 2 * p[0] || path[i - 1][1] + path[i + 1][1] !== 2 * p[1]);
    const line = lineOf([[a.bx, a.by]].concat(corners, b ? [[b.bx, b.by]] : []), 4);
    traces.push({ corners, line, a: a.part, b: b ? b.part : null, wide: !b && rnd() < 0.16, end: b ? null : [bx, by] });
    return true;
  };
  for (let i = all.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [all[i], all[j]] = [all[j], all[i]]; }
  // Buses first: neighbors on one side go to neighbors on another part
  for (const row of all) {
    const free = row.filter(q => !q.used);
    if (free.length < 2 || rnd() > 0.6 + 0.4 * P.traces) continue;
    const from = free[0];
    let best = null, near = 1e9;
    for (const o of all) {
      if (o[0].part === from.part || !o.some(q => !q.used)) continue;
      const d = Math.hypot(o[0].x - from.x, o[0].y - from.y) * (0.6 + rnd() * 0.9) + (o.length < 2 ? 120 : 0);
      if (d > 60 && d < near) { near = d; best = o; }
    }
    if (!best || near > 900) continue;
    const to = best.filter(q => !q.used), n = Math.min(free.length, to.length, 7);
    const flip = row[0].side === best[0].side || Math.abs(row[0].side - best[0].side) === 1;
    let misses = 0;
    for (let k = 0; k < n && misses < 2; k++) if (!wire(free[k], (flip ? to[n - 1 - k] : to[k]).x, (flip ? to[n - 1 - k] : to[k]).y, flip ? to[n - 1 - k] : to[k])) misses++;
  }
  // The rest run to a small plated hole somewhere near
  for (const row of all) for (const q of row) {
    if (q.used || rnd() > 0.92 * P.traces) continue;
    for (let k = 0; k < 3 && !q.used; k++) {
    const dir = [[1, 0], [0, 1], [-1, 0], [0, -1]][q.side], far = 40 + rnd() * 190, a = Math.atan2(dir[1], dir[0]) + (rnd() - 0.5) * 1.6;
    const x = nodeOf(q.x + Math.cos(a) * far), y = nodeOf(q.y + Math.sin(a) * far);
    if (inside(x, y) && taken[slot(x, y)] !== Infinity && iconDist(x, y) > 14) wire(q, x, y, null);
    }
  }
}

/* ---------------------------------------------------------------- Still scenery */

function boxPath(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function paintPart(g, p) {
  const rnd = rngOf(p.seed), { x, y, w, h } = p, cx = x + w / 2, cy = y + h / 2, small = p.kind === 'res' || p.kind === 'cap' || p.kind === 'led';
  for (const r of p.rows) for (const q of r) {           // Legs and their pads
    g.fillStyle = col.gold; if (!small) disc(g, q.x, q.y, 3.4);
    g.strokeStyle = small ? col.gold : '#c3c8cb'; g.lineWidth = small ? 7 : 4; g.lineCap = 'butt';
    g.beginPath(); g.moveTo(q.bx, q.by); g.lineTo(lerp(q.bx, q.x, small ? 0.4 : 0.85), lerp(q.by, q.y, small ? 0.4 : 0.85)); g.stroke();
  }
  g.fillStyle = 'rgba(0,0,0,.34)'; boxPath(g, x + 2, y + 4, w + 2, h + 1, 4); g.fill();
  if (p.kind === 'can') {
    const r = w / 2, f = g.createLinearGradient(x, y, x + w, y + h);
    f.addColorStop(0, '#eef1f2'); f.addColorStop(0.5, '#aeb6ba'); f.addColorStop(1, '#767f85');
    g.fillStyle = '#1b1f24'; disc(g, cx, cy, r + 1.5); g.fillStyle = f; disc(g, cx, cy, r - 1.5);
    g.save(); g.beginPath(); g.arc(cx, cy, r - 1.5, 0, TAU); g.clip(); g.fillStyle = '#23272e'; g.fillRect(x, y, w * 0.24, h); g.restore();
    g.strokeStyle = 'rgba(60,68,74,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - r * 0.2, cy); g.lineTo(cx + r * 0.6, cy); g.moveTo(cx + r * 0.2, cy - r * 0.4); g.lineTo(cx + r * 0.2, cy + r * 0.4); g.stroke();
    return;
  }
  if (p.kind === 'crystal') {
    const f = g.createLinearGradient(0, y, 0, y + h); f.addColorStop(0, '#f2f4f5'); f.addColorStop(0.45, '#b9c0c4'); f.addColorStop(1, '#848d92');
    g.fillStyle = f; boxPath(g, x, y, w, h, h / 2); g.fill(); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1; boxPath(g, x + 3, y + 3, w - 6, h - 6, h / 2 - 3); g.stroke();
    g.fillStyle = '#59636a'; g.font = '700 7px Consolas, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('16.000', cx, cy + 0.5);
    return;
  }
  if (small) {
    g.fillStyle = '#d5d9db'; boxPath(g, x, y, w, h, 1.5); g.fill();
    g.fillStyle = p.kind === 'res' ? '#1f2226' : p.kind === 'cap' ? '#b08a5a' : '#f2efe2'; g.fillRect(x, y + 3.5, w, h - 7);
    return;
  }
  const f = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  f.addColorStop(0, '#33383e'); f.addColorStop(0.5, '#25292e'); f.addColorStop(1, '#1b1e22');
  g.fillStyle = f; boxPath(g, x, y, w, h, 4); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 1; boxPath(g, x + 0.5, y + 0.5, w - 1, h - 1, 3.5); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,.35)'; boxPath(g, x + 4.5, y + 4.5, w - 9, h - 9, 2); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.2)'; disc(g, x + 9, y + 9, 2.2);
  if (p.kind === 'icon') return;
  g.fillStyle = 'rgba(226,232,236,.6)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (p.kind === 'cpu') {
    const m = g.createLinearGradient(x + 22, y + 22, x + w - 22, y + h - 22);
    m.addColorStop(0, '#dfe3e5'); m.addColorStop(0.45, '#b2b9bd'); m.addColorStop(0.55, '#c9cfd2'); m.addColorStop(1, '#899297');
    g.fillStyle = m; boxPath(g, x + 20, y + 20, w - 40, h - 40, 6); g.fill();
    g.fillStyle = '#4b545a'; g.font = '700 15px Consolas, monospace'; g.fillText('DL-0' + (1 + rnd() * 9 | 0), cx, cy - 8);
    g.font = '9px Consolas, monospace'; g.fillText((rnd() * 9e5 + 1e5 | 0) + ' 26', cx, cy + 9);
  } else {
    g.save(); g.translate(cx, cy); if (h > w) g.rotate(-Math.PI / 2);
    g.font = '8px Consolas, monospace'; g.fillText(['74HC', 'LM', 'DLX', 'MX'][rnd() * 4 | 0] + (rnd() * 900 + 100 | 0), 0, 0); g.restore();
  }
}
function stillCircuit(g) {
  g.fillStyle = css(col.pour); g.fillRect(0, 0, W, H);
  const f = g.createRadialGradient(W * 0.3, H * 0.2, 0, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.62);
  f.addColorStop(0, 'rgba(255,255,255,.07)'); f.addColorStop(1, 'rgba(0,0,0,.24)');
  g.fillStyle = f; g.fillRect(0, 0, W, H);
  g.fillStyle = css(col.base, 0.55);                     // Stitching holes in the open copper
  for (let j = 0, n = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++, n++) if (!(i % 2 || j % 2) && taken[n] !== Infinity) disc(g, i * CELL - EDGE, j * CELL - EDGE, 1.3);
  g.lineJoin = g.lineCap = 'round';
  const widths = t => t.wide ? 7 : 3;
  g.strokeStyle = css(col.base);
  for (const t of traces) { g.lineWidth = widths(t) + 5; trace(g, t.corners); g.stroke(); if (t.end) { g.fillStyle = css(col.base); disc(g, t.end[0], t.end[1], 7); } }
  for (const p of parts) { g.fillStyle = css(col.base, 0.75); boxPath(g, p.x - 7, p.y - 7, p.w + 14, p.h + 14, 6); g.fill(); }
  for (const t of traces) {
    g.strokeStyle = css(col.line); g.lineWidth = widths(t); trace(g, t.corners); g.stroke();
    g.strokeStyle = css(col.shine, 0.35); g.lineWidth = 0.8; g.save(); g.translate(-0.5, -0.7); trace(g, t.corners); g.stroke(); g.restore();
  }
  for (const t of traces) if (t.end) { g.fillStyle = col.gold; disc(g, t.end[0], t.end[1], 4.4); g.fillStyle = '#14100a'; disc(g, t.end[0], t.end[1], 1.9); }
  for (const [x, y, r] of holes) { g.fillStyle = col.gold; disc(g, x, y, r + 5); g.fillStyle = col.goldDark; disc(g, x, y, r + 0.8); g.fillStyle = '#0a0c0d'; disc(g, x, y, r); }
  g.strokeStyle = g.fillStyle = col.silk; g.lineWidth = 1; g.font = '8px Consolas, monospace'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (const p of parts) if (p.kind === 'chip' || p.kind === 'cpu' || p.kind === 'can') {
    if (p.kind === 'can') { g.beginPath(); g.arc(p.x + p.w / 2, p.y + p.h / 2, p.w / 2 + 5, 0, TAU); g.stroke(); } else { boxPath(g, p.x - 4.5, p.y - 4.5, p.w + 9, p.h + 9, 3); g.stroke(); }
    g.fillText(p.name, p.x + p.w + 7, p.y - 5);
  }
  for (const p of parts) paintPart(g, p);
}

/* ---------------------------------------------------------------- Signals */

const headOf = (r, s) => r.t.line.at(r.back ? r.t.line.len - s : s);
function send(t, from) { runs.push({ id: 'r' + runId++, t, s: 0, back: from ? t.b === from : Math.random() < 0.5 && !!t.b, v: 130 + Math.random() * 90, hops: 0 }); }
function stepCircuit(dt) {
  if (P.pulse > 0 && T > nextRun && traces.length && runs.length < 26) {
    nextRun = T + (0.12 + Math.random() * 0.5) / P.pulse;
    const t = traces[Math.random() * traces.length | 0];
    if (!runs.some(r => r.t === t)) send(t);
  }
  for (const r of runs) {
    r.s += r.v * dt;
    if (!r.done && r.s >= r.t.line.len) {
      r.done = true;
      const at = headOf(r, r.t.line.len), part = r.back ? r.t.a : r.t.b;
      sparks.push({ id: r.id + 's', x: at[0], y: at[1], t: 0 });
      for (const l of leds) if (l.p === part) l.flash = 0.7;
      if (part && P.pulse > 0 && Math.random() < 0.45) { const next = traces.filter(t => t !== r.t && (t.a === part || t.b === part) && !runs.some(q => q.t === t)); if (next.length) send(next[Math.random() * next.length | 0], part); }
    }
  }
  runs = runs.filter(r => r.s < r.t.line.len + TAIL);
  for (const s of sparks) s.t += dt;
  sparks = sparks.filter(s => s.t < 0.6);
  for (const l of leds) { l.t += dt; l.flash = Math.max(0, l.flash - dt); }
}
const TAIL = 58;
function paintRun(g, r) {
  g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';
  let a = null;
  for (let i = 11; i >= 0; i--) {
    const s = r.s - i * TAIL / 11;
    if (s < 0 || s > r.t.line.len) { a = null; continue; }
    const b = headOf(r, s), k = 1 - i / 11;
    if (a) { g.strokeStyle = css(col.glow, 0.16 + 0.7 * k * k); g.lineWidth = 1.4 + 1.8 * k; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    a = b;
  }
  if (r.s <= r.t.line.len) { const p = headOf(r, r.s); g.drawImage(glowArt, p[0] - 15, p[1] - 15, 30, 30); }
}
function actorsCircuit() {
  if (!glowArt) glowArt = glowOf(col.glow);
  const list = [];
  for (const l of leds) {
    const lit = l.flash > 0 || l.t % (l.on + l.off) < l.on, x = l.p.x + l.p.w / 2, y = l.p.y + l.p.h / 2;
    list.push({ id: l, box: around(x, y, 24), key: lit ? 1 : 0, paint(g) {
      if (!lit) return;
      if (l.c && !l.art) l.art = glowOf(l.c);
      g.globalCompositeOperation = 'lighter'; g.drawImage(l.c ? l.art : glowArt, x - 22, y - 22, 44, 44);
    } });
  }
  for (const r of runs) {
    let b = null;
    for (let i = 0; i <= 11; i++) { const [x, y] = headOf(r, clamp(r.s - i * TAIL / 11, 0, r.t.line.len)); b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y]; }
    list.push({ id: r.id, box: [b[0] - 16, b[1] - 16, b[2] + 16, b[3] + 16], key: r.s, paint: g => paintRun(g, r) });
  }
  for (const s of sparks) list.push({ id: s.id, box: around(s.x, s.y, 24), key: s.t, paint(g) { const r = 12 + 20 * s.t; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - s.t / 0.6; g.drawImage(glowArt, s.x - r, s.y - r, 2 * r, 2 * r); } });
  return list;
}

runTheme({
  params: [                                              // Keep in sync with themes.json
    { key: 'sigma', min: 16, max: 90, value: 34, on: 'layout' },
    { key: 'traces', min: 0.2, max: 1.4, value: 1, on: 'layout' },
    { key: 'parts', min: 0, max: 2, value: 1, on: 'layout' },
    { key: 'pulse', min: 0, max: 3, value: 1, on: 'live' },
    { key: 'glow', min: 0, max: 0xffffff, value: 0x5dffb0, on: 'live' },
    { key: 'board', min: 0, max: 0xffffff, value: 0x0f5a42, on: 'still' },
  ],
  warm: 3,
  layout() { if (!col) palette(); layoutCircuit(); },
  still: stillCircuit,
  step: stepCircuit,
  actors: actorsCircuit,
  changed(key) { if (key === 'board' || key === 'glow') palette(); },
});
