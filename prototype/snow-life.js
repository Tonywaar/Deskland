// Deskland · Snowy Night, part 1: snowmen, the little plow, robins, a squirrel, and a fox.
// Behavior and drawing only; snow.js holds the world (surfaces, snowballs, bits of snow) and calls in here every step and frame.
// This file loads first and runs nothing on its own.
'use strict';

let plows = [], birds = [], critters = [];
let nextPlow = 0, nextBird = 0, nextCritter = 0;

const hexMix = (a, b, k) => { const c = mixc(rgb(a), rgb(b), k); return (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]); };
function rrect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, Math.max(0.1, r), 0, TAU); g.fill(); };
const oval = (g, x, y, rx, ry, a = 0) => { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), a, 0, TAU); g.fill(); };
const lifeScale = () => U * (PREVIEW ? 1.5 : 1);

/* ---------------------------------------------------------------- Snowmen */

const HATS = ['top', 'beanie', 'bucket', 'muffs'];
const SCARVES = [[0xd8432f, 0xf2e6d0], [0x2f6fb5, 0xe8eef6], [0x3c8a4c, 0xf4d35e], [0xe08a1e, 0x6b3a2a], [0x8a4fb0, 0xf0d0ef]];
// Three stacked balls become a snowman. m.y is the line it stands on.
function makeSnowman(bottom, mid, top) {
  for (const b of [bottom, mid, top]) { const i = balls.indexOf(b); if (i >= 0) balls.splice(i, 1); if (cur.held === b) cur.held = null; }
  const m = { id: 'm' + ballId++, x: bottom.x, y: bottom.y + bottom.r * 0.9, r: [bottom.r, mid.r, top.r], s: bottom.ground, vy: 0, hat: pick(HATS), scarf: pick(SCARVES),
    hatCol: pick([0xc23b30, 0x2f5fa8, 0x3c8a4c, 0xe2a33a, 0x7a4fa0]), ph: rr(0, TAU), blink: rr(2, 5), shut: 0, look: Math.random() < 0.5 ? -1 : 1, nextLook: T + rr(4, 9), kick: 0 };
  snowmen.push(m);
  const geo = manGeo(m);
  burst(m.x, geo.c[2][1], 10, 1.6 * U, 90 * U);
  while (snowmen.length > 5) dissolve(snowmen[0]);
  return m;
}
const hatH = m => m.r[2] * (m.hat === 'top' ? 1.15 : m.hat === 'beanie' ? 0.75 : m.hat === 'bucket' ? 0.8 : 0.1);
function manGeo(m) {
  const [r0, r1, r2] = m.r, y0 = m.y - r0 * 0.9, y1 = y0 - r0 * 0.82 - r1 * 0.82, y2 = y1 - r1 * 0.82 - r2 * 0.84;
  return { c: [[m.x, y0], [m.x, y1], [m.x, y2]], top: y2 - r2 * 0.78 - hatH(m) };
}
function manHit(m, x, y, pad = 0) { const geo = manGeo(m); return geo.c.some((c, i) => Math.hypot(x - c[0], y - c[1]) < m.r[i] + pad); }
function segHitsMan(m, x0, y0, x1, y1) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (3 * U)));
  for (let i = 0; i <= n; i++) if (manHit(m, lerp(x0, x1, i / n), lerp(y0, y1, i / n))) return true;
  return false;
}
// Knocked apart: the three balls tumble, clumps fly, and the hat spins off
function knock(m, vx) {
  const i = snowmen.indexOf(m);
  if (i < 0) return;
  snowmen.splice(i, 1);
  const geo = manGeo(m);
  geo.c.forEach((c, j) => { const b = newBall(c[0], c[1], m.r[j]); b.vx = vx * (0.3 + j * 0.25) + rr(-60, 60) * U; b.vy = -rr(80, 220) * U * (j + 1) * 0.6; });
  for (let j = 0; j < 10; j++) chunk(m.x + rr(-m.r[1], m.r[1]), geo.c[1][1] + rr(-m.r[1], m.r[1]), 6 * U, vx * 0.3 + rr(-90, 90) * U, -rr(60, 240) * U);
  burst(m.x, geo.c[1][1], 14, 2.4 * U, 120 * U);
  parts.push({ k: 4, hat: m.hat, col: m.hatCol, r: m.r[2], x: m.x, y: geo.top + hatH(m) * 0.5, vx: vx * 0.3 + rr(-60, 60) * U, vy: -rr(200, 320) * U, rot: 0, vr: rr(-6, 6), life: 8, age: 0 });
  for (const b of birds) if (b.tgt.man === m) startle(b);
  limitBalls();
}
function dissolve(m) {
  const i = snowmen.indexOf(m);
  if (i >= 0) snowmen.splice(i, 1);
  for (const c of manGeo(m).c) burst(c[0], c[1], 8, 2.4 * U, 60 * U);
  for (const b of birds) if (b.tgt.man === m) startle(b);
}
function stepSnowmen(dt) {
  const g = G();
  for (const m of snowmen) {
    const [rest, s] = support(m.x, m.r[0], m.y - m.r[0]), want = rest + m.r[0] * 0.9;
    if (m.y < want - 1.5 * U) { m.vy += g * dt; m.y = Math.min(want, m.y + m.vy * dt); if (m.y >= want) { if (m.vy > 300 * U) m.kick = 0.2; m.vy = 0; } }
    else { m.y += (want - m.y) * Math.min(1, dt * 4); m.vy = 0; }
    m.s = s;
    if ((m.blink -= dt) <= 0) { m.shut = 0.14; m.blink = rr(2.2, 6); }
    if (m.shut > 0) m.shut -= dt;
    if (T > m.nextLook) { m.nextLook = T + rr(4, 11); if (Math.random() < 0.6) m.look = -m.look; }
    m.kick *= 1 - Math.min(1, dt * 2.5);
  }
}
function snowBall(g, x, y, r) {
  const f = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  f.addColorStop(0, css(pal.light)); f.addColorStop(0.65, css(pal.snow)); f.addColorStop(1, css(pal.shade));
  g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = css(pal.ink, 0.35); g.lineWidth = Math.max(0.6, 0.8 * U); g.stroke();
}
// A hat, its brim or rim at the origin, sitting on a head of radius r
function paintHat(g, kind, r, col) {
  if (kind === 'top') {
    g.fillStyle = tint(0x17181e); rrect(g, -r * 0.95, -r * 0.1, r * 1.9, r * 0.2, r * 0.08); g.fill();
    rrect(g, -r * 0.6, -r * 1.15, r * 1.2, r * 1.1, r * 0.08); g.fill();
    g.fillStyle = tint(col); g.fillRect(-r * 0.6, -r * 0.36, r * 1.2, r * 0.22);
    g.fillStyle = css(pal.light, 0.85); oval(g, 0, -r * 1.15, r * 0.55, r * 0.09);   // A little snow on top
  } else if (kind === 'beanie') {
    g.fillStyle = tint(col); g.beginPath(); g.ellipse(0, 0, r * 0.86, r * 0.72, 0, Math.PI, TAU); g.fill();
    g.fillStyle = tint(hexMix(col, 0xffffff, 0.3));
    for (let i = -2; i <= 2; i++) g.fillRect(i * r * 0.3 - r * 0.05, -r * 0.6 + Math.abs(i) * r * 0.12, r * 0.1, r * 0.5 - Math.abs(i) * r * 0.12);
    g.fillStyle = tint(hexMix(col, 0x000000, 0.25)); rrect(g, -r * 0.9, -r * 0.16, r * 1.8, r * 0.26, r * 0.1); g.fill();
    g.fillStyle = tint(0xf4f2ee); disc(g, 0, -r * 0.78, r * 0.22);
  } else if (kind === 'bucket') {
    g.fillStyle = tint(0x8b97a8); g.beginPath(); g.moveTo(-r * 0.66, 0); g.lineTo(r * 0.66, 0); g.lineTo(r * 0.5, -r * 0.8); g.lineTo(-r * 0.5, -r * 0.8); g.closePath(); g.fill();
    g.fillStyle = tint(0x6c7686); g.fillRect(-r * 0.68, -r * 0.08, r * 1.36, r * 0.12); g.fillRect(-r * 0.52, -r * 0.82, r * 1.04, r * 0.1);
    g.strokeStyle = tint(0x5d6573); g.lineWidth = Math.max(0.5, r * 0.06); g.beginPath(); g.arc(0, -r * 0.4, r * 0.62, Math.PI * 0.1, Math.PI * 0.9); g.stroke();
  } else {
    g.strokeStyle = tint(0x3a3d48); g.lineWidth = Math.max(0.6, r * 0.1); g.beginPath(); g.arc(0, r * 0.78, r * 0.98, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    g.fillStyle = tint(col); disc(g, -r * 0.96, r * 0.7, r * 0.27); disc(g, r * 0.96, r * 0.7, r * 0.27);
  }
}
function paintSnowman(g, m) {
  const [r0, r1, r2] = m.r, sway = Math.sin(T * 0.9 + m.ph) * 0.018 + m.kick * Math.sin(T * 18);
  g.save(); g.translate(m.x, m.y); g.rotate(sway);
  const y0 = -r0 * 0.9, y1 = y0 - r0 * 0.82 - r1 * 0.82, y2 = y1 - r1 * 0.82 - r2 * 0.84;
  g.fillStyle = css(pal.ink, 0.22); oval(g, 0, -r0 * 0.05, r0 * 0.95, r0 * 0.17);
  g.strokeStyle = tint(0x5b3a24); g.lineCap = 'round'; g.lineWidth = Math.max(1, r1 * 0.09);
  for (const s of [-1, 1]) {                                    // Stick arms, one waving a little
    const wave = s === m.look ? Math.sin(T * 1.4 + m.ph) * 0.18 : 0, ax = s * r1 * 0.72, ay = y1 - r1 * 0.12;
    const ex = s * r1 * 2.05, ey = y1 - r1 * (0.7 + wave * 2), mx = lerp(ax, ex, 0.62), my = lerp(ay, ey, 0.62);
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(ex, ey);
    g.moveTo(mx, my); g.lineTo(mx + s * r1 * 0.12, my - r1 * 0.34);
    g.moveTo(ex, ey); g.lineTo(ex + s * r1 * 0.22, ey - r1 * 0.12); g.moveTo(ex, ey); g.lineTo(ex + s * r1 * 0.08, ey - r1 * 0.26);
    g.stroke();
  }
  snowBall(g, 0, y0, r0); snowBall(g, 0, y1, r1); snowBall(g, 0, y2, r2);
  const coal = tint(0x1d1f26);
  g.fillStyle = coal;
  for (let i = 0; i < 3; i++) disc(g, m.look * r1 * 0.08, y1 - r1 * 0.32 + i * r1 * 0.34, Math.max(0.8 * U, r1 * 0.08));
  disc(g, m.look * r0 * 0.06, y0 - r0 * 0.3, Math.max(0.8 * U, r0 * 0.07));
  const [c1, c2] = m.scarf, ny = y1 - r1 * 0.8;                 // Scarf with a tail that the wind plays with
  const swing = clamp(wind.x / (60 * U), -2, 2) * r2 * 0.25 + Math.sin(T * 2.6 + m.ph) * r2 * 0.08, tx = -m.look * r2 * 0.55;
  g.fillStyle = tint(c1);
  g.beginPath(); g.moveTo(tx - r2 * 0.16, ny); g.quadraticCurveTo(tx - r2 * 0.2 + swing * 0.5, ny + r1 * 0.5, tx - r2 * 0.12 + swing, ny + r1 * 0.95);
  g.lineTo(tx + r2 * 0.2 + swing, ny + r1 * 0.9); g.quadraticCurveTo(tx + r2 * 0.16 + swing * 0.5, ny + r1 * 0.45, tx + r2 * 0.2, ny); g.fill();
  oval(g, 0, ny, r2 * 1.02, r2 * 0.27);
  g.fillStyle = tint(c2);
  for (let i = -2; i <= 2; i++) g.fillRect(i * r2 * 0.36 - r2 * 0.06, ny - r2 * 0.2, r2 * 0.12, r2 * 0.38);
  g.fillRect(tx - r2 * 0.18 + swing * 0.9, ny + r1 * 0.66, r2 * 0.4, r2 * 0.1);
  const lx = m.look * r2 * 0.14;
  g.fillStyle = coal; g.strokeStyle = coal; g.lineWidth = Math.max(0.6, r2 * 0.07);
  for (const s of [-1, 1]) {
    const ex = lx + s * r2 * 0.32, ey = y2 - r2 * 0.2;
    if (m.shut > 0) { g.beginPath(); g.moveTo(ex - r2 * 0.1, ey); g.lineTo(ex + r2 * 0.1, ey); g.stroke(); }
    else disc(g, ex, ey, Math.max(0.8 * U, r2 * 0.1));
  }
  for (let i = -2; i <= 2; i++) disc(g, lx + i * r2 * 0.15, y2 + r2 * 0.4 - (4 - i * i) * r2 * 0.025, Math.max(0.5 * U, r2 * 0.05));
  g.fillStyle = tint(0xf0862a);                                 // Carrot nose
  g.beginPath(); g.moveTo(lx, y2 - r2 * 0.02); g.lineTo(lx + m.look * r2 * 1.05, y2 + r2 * 0.12); g.lineTo(lx, y2 + r2 * 0.2); g.closePath(); g.fill();
  g.save(); g.translate(0, y2 - r2 * 0.78); g.rotate(m.look * 0.07); paintHat(g, m.hat, r2, m.hatCol); g.restore();
  g.restore();
}

/* ---------------------------------------------------------------- The little plow */

function newPlow(o) {
  return Object.assign({ id: 'p' + ballId++, x: 0, y: GROUND, s: ground, dir: 1, v: 62 * U, S: 0.95 * lifeScale(), load: 0, state: 'drive', t: 0, wait: 0, obj: null, done: new Set(),
    puffT: 0, beep2: 0, lastDump: 0, track: null, swarm: false, mini: false, vy: 0, fall: 0, gone: false }, o);
}
function spawnPlow() {
  const dir = Math.random() < 0.5 ? 1 : -1, p = newPlow({ dir });
  p.x = dir > 0 ? -40 * p.S : W + 40 * p.S; p.lastDump = p.x;
  plows.push(p);
}
// Clear all snow: a fast row of plows along the taskbar and a tiny one dropped onto every snowy icon
function clearAll() {
  clearing = T + 9;
  for (let i = 0; i < 5; i++) { const p = newPlow({ dir: 1, v: 430 * U, swarm: true, S: 0.8 * lifeScale() }); p.x = -40 * U - i * 70 * U; plows.push(p); }
  let k = 0;
  for (const c of caps) {
    snapIcicles(c, (c.x0 + c.x1) / 2, 99);
    if (peakOf(c) < 0.8 && !balls.some(b => b.ground === c) && !snowmen.some(m => m.s === c)) continue;
    const dir = Math.random() < 0.5 ? 1 : -1, p = newPlow({ dir, v: 75 * U, mini: true, swarm: true, s: c, S: 0.42 * lifeScale(), state: 'wait', wait: 0.2 + k++ * 0.12 });
    p.x = dir > 0 ? c.x0 + 6 * p.S : c.x1 - 6 * p.S; p.y = c.base - 70 * U;
    plows.push(p);
  }
  for (const b of birds) startle(b);
}
function scrape(s, a, b, keep) {
  let got = 0;
  const i0 = Math.max(0, Math.floor((Math.min(a, b) - s.x0) / s.dx)), i1 = Math.min(s.n - 1, Math.floor((Math.max(a, b) - s.x0) / s.dx));
  for (let i = i0; i <= i1; i++) if (s.h[i] > keep) { got += (s.h[i] - keep) * s.dx; s.h[i] = keep; }
  if (got) { s.dirty = true; if (T - s.painted > 0.08) s.urgent = true; }
  return got;
}
// A neat heap beside the road: plowed snow goes onto the bank behind the drift
function heap(x, area) {
  const w = clamp(Math.sqrt(area) * 4.5, 50 * U, 160 * U), amp = area / (w / 2);
  for (let i = Math.max(0, Math.floor((x - w / 2) / bank.dx)); i < Math.min(bank.n, Math.ceil((x + w / 2) / bank.dx)); i++) {
    const k = Math.cos(((i + 0.5) * bank.dx - x) / w * Math.PI);
    bank.h[i] = Math.min(bank.max[i], bank.h[i] + amp * k * k);
  }
  bank.dirty = bank.urgent = true;
}
function eatBall(p, b) {
  const i = balls.indexOf(b);
  if (i < 0) return;
  balls.splice(i, 1); dropStack(b);
  if (cur.held === b) cur.held = null;
  p.load += Math.PI * b.r * b.r;
  burst(b.x, b.y, 8, 2 * U, 70 * U);
}
const inFront = (p, x, r, blade) => (x - p.x) * p.dir > 0 && (x - p.dir * r - blade) * p.dir < 0;
function stepPlow(p, dt) {
  p.t += dt;
  if (p.state === 'wait') { if ((p.wait -= dt) <= 0) { p.state = 'drop'; p.vy = 0; } return; }
  if (p.state === 'drop') { p.vy += G() * dt; p.y += p.vy * dt; if (p.y >= p.s.base) { p.y = p.s.base; p.state = 'drive'; burst(p.x, p.y, 6, 1.6 * U, 60 * U); } return; }
  if (p.state === 'off') { p.vy += G() * dt; p.y += p.vy * dt; p.x += p.dir * p.v * 0.6 * dt; if ((p.fall += dt) > 0.45) { burst(p.x, p.y - 4 * p.S, 10, 2.2 * U, 80 * U); p.gone = true; } return; }
  if (p.state === 'beep') {                                      // Something in the way: it waits and beeps first
    if (p.beep2 && T > p.beep2) { p.beep2 = 0; beep(p.x + p.dir * 4 * p.S, p.y - 36 * p.S); }
    if ((p.wait -= dt) > 0) return;
    const o = p.obj;
    p.obj = null; p.state = 'drive';
    if (o && balls.includes(o)) eatBall(p, o);
    else if (o && snowmen.includes(o)) { p.state = 'nudge'; p.wait = 0.9; p.obj = o; }
    return;
  }
  if (p.state === 'nudge') {                                     // Moves the snowman aside a little, then turns back
    const m = p.obj, d = p.dir * 34 * U * dt;
    if (snowmen.includes(m)) m.x = clamp(m.x + d, m.r[0], W - m.r[0]);
    p.x += d;
    if ((p.wait -= dt) <= 0) { p.dir = -p.dir; p.state = 'drive'; p.obj = null; }
    return;
  }
  const a = p.x + p.dir * 23 * p.S;
  p.x += p.dir * p.v * dt;
  const b = p.x + p.dir * 23 * p.S;
  for (const ball of balls) if (!ball.held && !ball.on && ball.ground === p.s && !p.done.has(ball) && inFront(p, ball.x, ball.r * 0.8, b)) {
    if (p.swarm) { eatBall(p, ball); continue; }
    p.done.add(ball); p.state = 'beep'; p.wait = 1; p.obj = ball; beep(p.x + p.dir * 4 * p.S, p.y - 36 * p.S);
    p.x -= p.dir * p.v * dt;
    return;
  }
  for (const m of snowmen) if (m.s === p.s && !p.done.has(m) && inFront(p, m.x, m.r[0] * 0.85, b)) {
    p.done.add(m);
    if (p.swarm) { knock(m, p.dir * 200 * U); continue; }
    p.state = 'beep'; p.wait = 1.7; p.obj = m; p.beep2 = T + 0.7; beep(p.x + p.dir * 4 * p.S, p.y - 36 * p.S);
    p.x -= p.dir * p.v * dt;
    return;
  }
  const got = scrape(p.s, a, b, p.swarm ? 0 : 1.2 * U);
  p.load += got;
  if (p.mini) {
    const end = p.dir > 0 ? p.s.x1 : p.s.x0;
    if ((b - end) * p.dir > 0 && p.load > 0) { chunk(b, p.s.base - 3 * U, p.load, p.dir * rr(30, 70) * U, -rr(20, 60) * U); p.load = 0; snapIcicles(p.s, end, 8 * U); }
    if ((p.x - end) * p.dir > 4 * p.S) {                         // Done: nothing left behind, it hops off and vanishes in a puff
      const rest = scrape(p.s, p.s.x0, p.s.x1, 0);
      if (rest > 1) chunk(end, p.s.base - 3 * U, rest, p.dir * rr(30, 70) * U, -rr(20, 60) * U);
      p.state = 'off'; p.vy = -50 * U;
    }
  } else if (p.swarm) {
    scrape(bank, a - p.dir * 12 * p.S, b, 0);
    if (got > 1 && Math.random() < 0.5) puff(b, GROUND - 4 * U, p.dir * rr(20, 90) * U, -rr(30, 100) * U, rr(2, 4) * U);
    p.load = Math.min(p.load, 500 * U * U);
  } else {
    if (!p.track) { p.track = { x0: p.x, x1: p.x, t: T }; tracks.push(p.track); }
    p.track.x1 = p.x - p.dir * 12 * p.S; p.track.t = T;
    if (p.load > 700 * U * U || (p.load > 120 * U * U && Math.abs(p.x - p.lastDump) > 260 * U)) { heap(p.x - p.dir * 6 * p.S, p.load * 0.95); burst(p.x, GROUND - 10 * U, 5, 2.4 * U, 50 * U); p.load = 0; p.lastDump = p.x; }
  }
  if (T > p.puffT) { p.puffT = T + (p.swarm ? 0.14 : 0.34); puff(p.x - p.dir * 0.5 * p.S, p.y - 30 * p.S, -p.dir * 8 * U, -rr(25, 45) * U, rr(1.4, 2.6) * p.S, 1.1); }
  if (p.s === ground && (p.dir > 0 ? p.x > W + 60 * p.S : p.x < -60 * p.S)) p.gone = true;
}
function paintPlow(g, p) {
  if (p.state === 'wait') return;
  const S = p.S, night = pal.night, bob = p.state === 'drive' ? Math.sin(p.t * 22) * 0.35 * S : 0;
  g.save();
  g.translate(p.x, p.y - (p.s === ground ? Math.min(hAt(ground, p.x), 1.2 * U) : 0));
  g.scale(p.dir, 1);
  if (p.state === 'off') g.rotate(p.fall * 1.6);
  if (night > 0.25) {                                            // Headlight beam on the snow
    g.globalCompositeOperation = 'lighter';
    const f = g.createRadialGradient(13 * S, -12 * S, 0, 13 * S, -12 * S, 80 * S);
    f.addColorStop(0, 'rgba(255,236,180,' + (0.42 * night).toFixed(3) + ')'); f.addColorStop(1, 'rgba(255,236,180,0)');
    g.fillStyle = f; g.beginPath(); g.moveTo(13 * S, -13 * S); g.lineTo(92 * S, -30 * S); g.lineTo(92 * S, 4 * S); g.lineTo(13 * S, -10 * S); g.closePath(); g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  g.fillStyle = tint(0x2a2c33); rrect(g, -19 * S, -7 * S, 34 * S, 7 * S, 3.5 * S); g.fill();   // Tracks and wheels
  g.fillStyle = tint(0x5a5d66);
  for (const x of [-14.5, -6.5, 1.5, 9.5]) disc(g, x * S, -3.5 * S, 2.3 * S);
  g.fillStyle = tint(0xf2b705); rrect(g, -18 * S, -15 * S + bob, 30 * S, 9 * S, 2 * S); g.fill();   // Body and cab
  g.fillStyle = tint(0xc98f00); g.fillRect(-18 * S, -8 * S + bob, 30 * S, 1.8 * S);
  g.fillStyle = tint(0x24252b); for (let i = 0; i < 3; i++) g.fillRect((2 + i * 3) * S, -13.5 * S + bob, 1.4 * S, 4 * S);
  g.fillStyle = tint(0xf2b705); rrect(g, -16 * S, -27 * S + bob, 14 * S, 13 * S, 2 * S); g.fill();
  g.fillStyle = night > 0.3 ? css(mixc([90, 110, 140], [255, 214, 140], night * 0.75)) : tint(0x9fc4dc);
  rrect(g, -13.5 * S, -25 * S + bob, 9.5 * S, 6.5 * S, 1.2 * S); g.fill();
  g.fillStyle = css(pal.light); oval(g, -9 * S, -27.2 * S + bob, 8 * S, 1.6 * S);
  const lit = Math.sin(p.t * 7) > 0;                             // Amber beacon
  g.fillStyle = lit ? '#ffb020' : tint(0xa8640e); g.fillRect(-10.5 * S, -30.5 * S + bob, 3 * S, 2.6 * S);
  if (lit) {
    g.globalCompositeOperation = 'lighter';
    const f = g.createRadialGradient(-9 * S, -29 * S + bob, 0, -9 * S, -29 * S + bob, 9 * S);
    f.addColorStop(0, 'rgba(255,170,40,' + (0.25 + 0.35 * night).toFixed(3) + ')'); f.addColorStop(1, 'rgba(255,170,40,0)');
    g.fillStyle = f; g.fillRect(-18 * S, -38 * S + bob, 18 * S, 18 * S);
    g.globalCompositeOperation = 'source-over';
  }
  g.fillStyle = tint(0x3a3c44); g.fillRect(-1 * S, -22 * S + bob, 1.6 * S, 8 * S);
  g.strokeStyle = tint(0x5b5e66); g.lineWidth = 1.6 * S; g.beginPath(); g.moveTo(10 * S, -9 * S); g.lineTo(19 * S, -6 * S); g.stroke();
  g.fillStyle = tint(0x8d939c);                                  // Curved blade
  g.beginPath(); g.moveTo(18 * S, -14 * S); g.quadraticCurveTo(25.5 * S, -7 * S, 21.5 * S, 0); g.lineTo(19 * S, 0); g.quadraticCurveTo(22.5 * S, -7 * S, 16.5 * S, -13.5 * S); g.closePath(); g.fill();
  g.fillStyle = tint(0xd23c2c); g.fillRect(20.6 * S, -11 * S, 1.6 * S, 2 * S); g.fillRect(21.4 * S, -5 * S, 1.6 * S, 2 * S);
  if (p.load > 0) {                                              // The snow it is pushing
    const r = Math.min(12 * S, Math.sqrt(p.load) * 0.3 + 2 * S);
    g.fillStyle = css(pal.light); oval(g, 23 * S + r * 0.5, -r * 0.55, r * 0.9, r * 0.7);
    g.fillStyle = css(pal.shade, 0.6); oval(g, 23 * S + r * 0.6, -r * 0.3, r * 0.7, r * 0.35);
  }
  g.fillStyle = night > 0.25 ? '#fff6d8' : tint(0xe8e2c8); disc(g, 12.5 * S, -12 * S + bob, 1.6 * S);
  g.restore();
}

/* ---------------------------------------------------------------- Robins */

function spawnBird() {
  const spots = [];
  for (const c of caps) if (peakOf(c) > 2.5 * U && c.ic.y > 30 * U) spots.push({ cap: c, x: rr(c.x0 + 5, c.x1 - 5) });
  for (const m of snowmen) spots.push({ man: m }, { man: m });
  for (let i = 0; i < 2; i++) { const x = rr(0.3, 0.95) * W; if (hAt(ground, x) > 3 * U) spots.push({ x }); }
  if (!spots.length) return;
  const tgt = pick(spots), side = Math.random() < 0.5 ? -1 : 1, x0 = side < 0 ? -20 * U : W + 20 * U, y0 = rr(0.05, 0.35) * GROUND;
  birds.push({ x: x0, y: y0, x0, y0, tgt, state: 'in', t: 0, dur: rr(2.2, 3.4), dir: -side, act: '', actT: rr(0.8, 2), actAge: 9, stay: rr(7, 16), hopY: 0, peck: 0, flap: rr(0, 9), vx: 0, vy: 0, S: lifeScale() });
}
function perchOf(b) {
  const t = b.tgt;
  if (t.man) return snowmen.includes(t.man) ? [t.man.x, manGeo(t.man).top] : null;
  if (t.cap) return caps.includes(t.cap) ? [t.x, topAt(t.cap, t.x)] : null;
  return [t.x, topAt(ground, t.x)];
}
function startle(b) {
  if (b.state === 'out') return;
  if (b.state === 'perch') {                                     // Flies off and shakes a little snow loose
    burst(b.x, b.y - 2 * U, 4, 1.6 * U, 40 * U);
    if (b.tgt.cap && caps.includes(b.tgt.cap)) { const got = scoop(b.tgt.cap, b.x, 18 * U * U, 7 * U); if (got > 1) chunk(b.x, b.tgt.cap.base - 2, got, rr(-30, 30) * U, -rr(30, 80) * U); }
  }
  b.state = 'out';
  b.vx = b.dir * rr(150, 220) * U; b.vy = -rr(110, 170) * U;
}
function stepBirds(dt) {
  for (const b of birds) {
    b.flap += dt;
    if (b.state === 'in') {
      const p = perchOf(b);
      if (!p) { b.state = 'out'; b.vx = b.dir * 180 * U; b.vy = -140 * U; continue; }
      b.t += dt;
      const k = ease(b.t / b.dur), cx = (b.x0 + p[0]) / 2, cy = Math.min(b.y0, p[1]) - 70 * U;
      b.x = (1 - k) * (1 - k) * b.x0 + 2 * (1 - k) * k * cx + k * k * p[0];
      b.y = (1 - k) * (1 - k) * b.y0 + 2 * (1 - k) * k * cy + k * k * p[1];
      b.dir = p[0] >= b.x0 ? 1 : -1;
      if (k >= 1) { b.state = 'perch'; burst(p[0], p[1], 2, 1.2 * U, 25 * U); }
    } else if (b.state === 'perch') {
      const p = perchOf(b);
      if (!p) { startle(b); continue; }
      if ((b.actT -= dt) <= 0) {
        b.act = pick(['hop', 'peck', 'peck', 'turn', 'look']); b.actT = rr(0.8, 2.4); b.actAge = 0;
        if (b.act === 'turn') b.dir = -b.dir;
        if (b.act === 'hop' && !b.tgt.man) { const lo = b.tgt.cap ? b.tgt.cap.x0 + 4 : 10, hi = b.tgt.cap ? b.tgt.cap.x1 - 4 : W - 10; b.tgt.x = clamp(b.tgt.x + b.dir * rr(3, 8) * U, lo, hi); }
      }
      b.actAge += dt;
      b.hopY = b.act === 'hop' && b.actAge < 0.25 ? Math.sin(b.actAge / 0.25 * Math.PI) * 5 * U : 0;
      b.peck = b.act === 'peck' && b.actAge < 0.5 ? Math.sin(b.actAge / 0.5 * Math.PI) : 0;
      b.x += (p[0] - b.x) * Math.min(1, dt * 12); b.y = p[1];
      if ((b.stay -= dt) <= 0) startle(b);
      else if (cur.on && Math.hypot(cur.x - b.x, cur.y - b.y) < 60 * U) startle(b);
      else if (plows.some(q => q.s !== ground ? q.s === b.tgt.cap : !b.tgt.cap && !b.tgt.man && Math.abs(q.x - b.x) < 90 * U)) startle(b);
    } else {
      b.x += b.vx * dt; b.y += b.vy * dt; b.vy -= 25 * U * dt;
      if (b.x < -40 * U || b.x > W + 40 * U || b.y < -40 * U) b.gone = true;
    }
  }
  birds = birds.filter(b => !b.gone);
}
function paintBird(g, b) {
  const S = b.S, fly = b.state !== 'perch', flap = Math.sin(b.flap * 26);
  const back = tint(0x6e5240), breast = tint(0xe2683c), belly = tint(0xf1e6d8), dark = tint(0x2a2220);
  g.save(); g.translate(b.x, b.y - b.hopY); g.scale(b.dir, 1);
  if (!fly) { g.strokeStyle = dark; g.lineWidth = 0.6 * S; g.beginPath(); g.moveTo(-1 * S, -2.6 * S); g.lineTo(-1.2 * S, 0); g.moveTo(1 * S, -2.6 * S); g.lineTo(1.3 * S, 0); g.stroke(); }
  g.rotate(fly ? -0.12 : b.peck * 0.55);
  g.fillStyle = back;
  const flick = fly ? 0 : Math.max(0, Math.sin(T * 3 + b.flap)) * 0.8 * S;
  g.beginPath(); g.moveTo(-4 * S, -6.4 * S); g.lineTo(-10 * S, -9.2 * S - flick); g.lineTo(-9.6 * S, -6.6 * S - flick); g.lineTo(-4 * S, -4.4 * S); g.closePath(); g.fill();
  oval(g, 0, -6 * S, 5.6 * S, 4.4 * S);
  g.fillStyle = breast; oval(g, 1.9 * S, -5.4 * S, 3.6 * S, 3.2 * S);
  g.fillStyle = belly; oval(g, 0.6 * S, -3.2 * S, 3 * S, 1.5 * S);
  g.fillStyle = back; disc(g, 3.8 * S, -10 * S, 3 * S);
  g.fillStyle = breast; oval(g, 4.8 * S, -9 * S, 1.9 * S, 1.7 * S);
  g.fillStyle = dark; disc(g, 4.8 * S, -10.7 * S, 0.75 * S);
  g.fillStyle = 'rgba(255,255,255,.8)'; disc(g, 5 * S, -10.95 * S, 0.25 * S);
  g.fillStyle = tint(0xe0a63a); g.beginPath(); g.moveTo(6.4 * S, -10.4 * S); g.lineTo(8.8 * S, -9.9 * S); g.lineTo(6.4 * S, -9.3 * S); g.closePath(); g.fill();
  g.fillStyle = tint(0x5a4232);
  if (fly) { g.save(); g.translate(-0.5 * S, -7.5 * S); g.rotate(-0.3 - flap * 0.9); oval(g, -0.5 * S, -3.4 * S, 2.3 * S, 5 * S, -0.3); g.restore(); }
  else oval(g, -1.3 * S, -6.6 * S, 4 * S, 2.5 * S, -0.2);
  g.restore();
}

/* ---------------------------------------------------------------- A squirrel and a fox */

function spawnCritter() {
  const S = lifeScale();
  if (Math.random() < 0.5) {
    const x = rr(0.2, 0.92) * W;
    if (plows.some(p => Math.abs(p.x - x) < 120 * U)) return;
    critters.push({ kind: 'squirrel', x, t: 0, dur: rr(5, 8), look: Math.random() < 0.5 ? -1 : 1, nextLook: 1.2, acorn: Math.random() < 0.6, S });
  } else {
    const dir = Math.random() < 0.5 ? 1 : -1;
    critters.push({ kind: 'fox', dir, x: dir > 0 ? -40 * U : W + 40 * U, ph: 0, v: rr(120, 160) * U, hopY: 0, S });
  }
}
function stepCritters(dt) {
  for (const c of critters) {
    if (c.kind === 'squirrel') {                                 // Peeks up from behind the taskbar drift, looks around, ducks back down
      c.t += dt;
      if (c.t > c.nextLook) { c.nextLook = c.t + rr(0.8, 2); c.look = -c.look; }
      if (cur.on && Math.abs(cur.x - c.x) < 80 * U && Math.abs(cur.y - GROUND) < 120 * U && c.t < c.dur - 0.6) c.t = c.dur - 0.6;
      c.rise = c.t < 0.7 ? ease(c.t / 0.7) : c.t > c.dur - 0.6 ? ease((c.dur - c.t) / 0.6) : 1;
      if (c.t > c.dur) c.gone = true;
    } else {                                                     // Hops across the drift and leaves paw prints
      const was = Math.floor(c.ph);
      if (cur.on && Math.abs(cur.x - c.x) < 90 * U && Math.abs(cur.y - GROUND) < 120 * U) c.v = Math.max(c.v, 300 * U);
      c.x += c.dir * c.v * dt; c.ph += dt * c.v / (60 * U);
      c.hopY = Math.sin((c.ph % 1) * Math.PI) * 11 * c.S;
      if (Math.floor(c.ph) !== was && c.x > 0 && c.x < W) {
        marks.push({ kind: 'print', x: c.x - c.dir * 3 * c.S, t: T, pts: [] }, { kind: 'print', x: c.x + c.dir * 2 * c.S, t: T, pts: [] });
        if (marks.length > 60) marks.splice(0, marks.length - 60);
        const i = Math.floor(c.x / ground.dx);
        if (i >= 0 && i < ground.n) ground.h[i] = Math.max(0, ground.h[i] - 1 * U);
        ground.dirty = true;
        puff(c.x, topAt(ground, c.x), rr(-15, 15) * U, -25 * U, 1.6 * U, 0.5);
      }
      if (c.dir > 0 ? c.x > W + 50 * U : c.x < -50 * U) c.gone = true;
    }
  }
  critters = critters.filter(c => !c.gone);
}
function paintCritter(g, c) {
  const S = c.S;
  if (c.kind === 'squirrel') {
    g.save();                                                    // Only what is above the drift shows
    g.beginPath(); g.moveTo(c.x - 30 * S, -10);
    for (let x = c.x - 30 * S; x <= c.x + 30 * S; x += 2) g.lineTo(x, topAt(ground, x));
    g.lineTo(c.x + 30 * S, -10); g.closePath(); g.clip();
    g.translate(c.x, topAt(ground, c.x) + (1 - c.rise) * 30 * S + 3 * S); g.scale(c.look, 1);
    const fur = tint(0xb5652e);
    g.fillStyle = tint(0x9a5226);
    g.beginPath(); g.moveTo(-3 * S, -4 * S); g.bezierCurveTo(-15 * S, -6 * S, -15 * S, -23 * S, -6 * S, -25 * S);
    g.bezierCurveTo(-1 * S, -26 * S, -1.5 * S, -19 * S, -5.5 * S, -18.5 * S); g.bezierCurveTo(-9 * S, -15 * S, -6 * S, -8 * S, -1 * S, -8 * S); g.closePath(); g.fill();
    g.fillStyle = fur; oval(g, 0, -9 * S, 4.6 * S, 7 * S);
    g.fillStyle = tint(0xf0dcc0); oval(g, 1.6 * S, -8 * S, 2.4 * S, 4.8 * S);
    g.fillStyle = fur; disc(g, 1.6 * S, -17 * S, 3.6 * S);
    g.beginPath(); g.moveTo(-0.4 * S, -19.6 * S); g.lineTo(0.6 * S, -23.6 * S); g.lineTo(2.2 * S, -19.8 * S); g.closePath(); g.fill();
    g.fillStyle = tint(0x1d1814); disc(g, 3.1 * S, -17.6 * S, 0.75 * S); disc(g, 5.1 * S, -16.5 * S, 0.5 * S);
    if (c.acorn) { g.fillStyle = tint(0x8a5a2b); oval(g, 4.4 * S, -11.6 * S, 1.4 * S, 1.7 * S); g.fillStyle = tint(0x5a3a1c); oval(g, 4.4 * S, -12.9 * S, 1.6 * S, 0.8 * S); }
    g.restore();
    return;
  }
  const fur = tint(0xd8692a), white = tint(0xf4efe8), dark = tint(0x2a2220), air = c.hopY > 2 * S;
  g.save(); g.translate(c.x, topAt(ground, c.x) - c.hopY + 1 * S); g.scale(c.dir, 1);
  g.fillStyle = fur;
  g.beginPath(); g.moveTo(-7 * S, -10 * S); g.bezierCurveTo(-14 * S, -13 * S, -22 * S, -12 * S, -25 * S, -8 * S); g.bezierCurveTo(-20 * S, -6 * S, -13 * S, -6 * S, -7 * S, -7 * S); g.closePath(); g.fill();
  g.fillStyle = white; oval(g, -23.5 * S, -8.3 * S, 2.6 * S, 1.7 * S);
  g.strokeStyle = dark; g.lineWidth = 1.3 * S; g.lineCap = 'round';
  g.beginPath();
  if (air) { g.moveTo(6 * S, -7 * S); g.lineTo(11 * S, -3 * S); g.moveTo(-5 * S, -7 * S); g.lineTo(-11 * S, -4 * S); }
  else { g.moveTo(5 * S, -7 * S); g.lineTo(6 * S, 0); g.moveTo(-5 * S, -7 * S); g.lineTo(-6 * S, 0); }
  g.stroke();
  g.fillStyle = fur; oval(g, 0, -9.5 * S, 8.5 * S, 4.4 * S);
  g.fillStyle = white; oval(g, 6 * S, -8 * S, 3 * S, 2.8 * S);
  g.fillStyle = fur; oval(g, 9.5 * S, -13 * S, 3.6 * S, 3.2 * S);
  g.beginPath(); g.moveTo(11 * S, -14.5 * S); g.lineTo(16 * S, -11.8 * S); g.lineTo(11 * S, -11 * S); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(7.6 * S, -15 * S); g.lineTo(8.4 * S, -19.5 * S); g.lineTo(10.6 * S, -15.6 * S); g.closePath(); g.fill();
  g.fillStyle = dark; disc(g, 16 * S, -11.9 * S, 0.7 * S); disc(g, 11 * S, -13.8 * S, 0.6 * S);
  g.restore();
}

/* ---------------------------------------------------------------- Schedule */

function stepLife(dt) {
  if (P.plow > 0) {
    if (!nextPlow) nextPlow = T + (PREVIEW ? 6 : P.plow === 2 ? rr(30, 60) : rr(90, 160));
    if (T > nextPlow) {
      nextPlow = T + (P.plow === 2 ? rr(55, 100) : rr(200, 340)) * (PREVIEW ? 0.3 : 1);
      if (!warming && !plows.some(p => !p.swarm) && (P.plow === 2 || peakOf(ground) > 6 * U || balls.length || snowmen.length)) spawnPlow();
    }
  } else nextPlow = 0;
  if (P.wildlife) {
    if (!nextBird) nextBird = T + (PREVIEW ? 2 : rr(25, 60));
    if (T > nextBird) { nextBird = T + rr(45, 120) * (PREVIEW ? 0.25 : 1); if (!warming && birds.length < 2) spawnBird(); }
    if (!nextCritter) nextCritter = T + (PREVIEW ? 8 : rr(60, 140));
    if (T > nextCritter) { nextCritter = T + rr(90, 200) * (PREVIEW ? 0.2 : 1); if (!warming && !critters.length) spawnCritter(); }
  } else {
    nextBird = nextCritter = 0;
    for (const b of birds) startle(b);
  }
  for (const p of plows) stepPlow(p, dt);
  plows = plows.filter(p => !p.gone);
  stepBirds(dt);
  stepCritters(dt);
}
// The settings preview and ?snowman=1 open on a finished snowman, a spare snowball, and a robin on the snowman's hat
function showpiece() {
  const x = W * 0.6, r0 = 21 * U, top = topAt(ground, x);
  const m = makeSnowman({ x, y: top - r0 * 0.9, r: r0, ground }, { r: 14.5 * U }, { r: 10 * U });
  m.look = -1;
  const b = newBall(x + 62 * U, topAt(ground, x + 62 * U) - 9 * U * 0.9, 9 * U);
  b.ground = ground;
  if (P.wildlife) birds.push({ x, y: manGeo(m).top, x0: x, y0: 0, tgt: { man: m }, state: 'perch', t: 0, dur: 1, dir: 1, act: '', actT: 2, actAge: 9, stay: rr(14, 22), hopY: 0, peck: 0, flap: 0, vx: 0, vy: 0, S: lifeScale() });
}
