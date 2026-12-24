// Deskland · Tiny Spiders, part 2: behavior, drawing, and the host bridge.
// step(dt) moves the world and never draws. draw() paints the current state at any canvas size and never moves the world.
// Finished silk is baked into one still layer. Each frame repaints only the small boxes around things that moved,
// so a resident wallpaper costs almost nothing while the spiders rest.
'use strict';

const QS = new URLSearchParams(location.search);
const WALL = QS.has('wallpaper');
const PREVIEW = QS.has('preview');
const P = { sigma: 14, spiders: 3, look: 1, size: 1, pace: 1, bugs: 1, silk: 0.7, paper: 0x4f6663, cursor: 1, tear: 0, quality: 2, cap30: true };   // Keep public defaults in sync with themes.json
const DEFAULTS = Object.assign({}, P);
const SLIDERS = [
  { key: 'sigma', min: 8, max: 60 },
  { key: 'spiders', min: 1, max: 4 },
  { key: 'look', min: 0, max: 1 },     // 0 natural, 1 cute
  { key: 'size', min: 0.7, max: 1.8 },
  { key: 'pace', min: 0.5, max: 4 },
  { key: 'bugs', min: 0, max: 2 },
  { key: 'silk', min: 0.2, max: 1 },
  { key: 'paper', min: 0, max: 0xffffff },
  { key: 'cursor', min: 0, max: 1 },
  { key: 'tear', min: 0, max: 1 },
];
const CELL_W = 76, CELL_H = 100, GRID_X0 = 4, GRID_Y0 = 6;
const SENTINEL = 9.5;                // Set on the context after a full paint; a canvas resize resets it, so the next draw repaints in full
const PREVIEW_WARM = 560;            // The settings preview opens on a desktop that has been running for a while (seconds)
const DEW_AFTER = 3600, DEW_GROW = 1500;
const THICK = PREVIEW ? 2 : 1;       // The preview is a small picture of the desktop: silk needs wider lines to show up there

const cv = document.getElementById('art');
let sx = 1, sy = 1;
let seed = (Math.random() * 1e6) | 0;
let paused = false, dirty = true, lastT = 0, frameN = 0;   // share.js reads paused and counts frames with frameN
let T = 0, DT = 1 / 30;              // World clock (seconds of unpaused time) and current step
let warming = false;                 // Fast-forward: skip leg detail and snapped-silk effects
let spiders = [], bugs = [], snaps = [], glints = [];
let nextSpider = 0, nextBug = 0, nextBreeze = 0;
let pal = null;

/* ---------------------------------------------------------------- Small behavior steps
   A spider's life is a generator: it yields once per world step. An interruption simply swaps the generator. */

const LAY = 34, STROLL = 46, HURRY = 72, DART = 250;
const turnTo = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
function face(s, a, rate) {
  const d = turnTo(s.a, a), m = rate * DT;
  s.a += clamp(d, -m, m);
  return Math.abs(d);
}
function moveTo(s, x, y, v, near) {
  const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy);
  if (d <= near) return true;
  const off = face(s, Math.atan2(dy, dx), v > 150 ? 18 : 6.5);
  const m = Math.min(d, v * unit * (0.2 + 0.8 * Math.max(0, Math.cos(off))) * DT);
  s.x += dx / d * m;
  s.y += dy / d * m;
  return d - m <= near;
}
function* wait(s, secs, watch) {
  for (let t = secs; t > 0; t -= DT) {
    if (watch && called(s)) return;
    yield;
  }
}
function* walkTo(s, x, y, v, strolling) {
  let ver = worldVer, path = route(s.x, s.y, x, y), i = 0, go = rand(0.8, 2.6);
  while (path && i < path.length) {
    if (ver !== worldVer) { ver = worldVer; path = route(s.x, s.y, x, y); i = 0; continue; }
    if (strolling && (go -= DT) < 0) { yield* wait(s, rand(0.15, 0.9)); go = rand(0.8, 2.8); }
    if (moveTo(s, path[i][0], path[i][1], v, i < path.length - 1 ? 11 : 0.8)) i++; else yield;
  }
  return !!path;
}
// Something at home needs the spider: a caught bug, or a strand that was torn.
function called(s) { return !!(s.web && (prey(s.web) || (s.web.built >= 1 && s.web.threads.some(t => !t.done)))); }
function prey(web) { return bugs.find(b => b.web === web && b.state === 'stuck'); }

/* ---------------------------------------------------------------- Spider life */

const KINDS = {
  orb: { size: 1.08, hand: 1, hues: [[24, 62, 56], [36, 66, 56], [12, 58, 55]] },        // Warm amber and terracotta
  corner: { size: 0.82, hand: 0.6, hues: [[268, 34, 66], [300, 28, 64], [232, 36, 68]] },  // Dusk violet
  bridge: { size: 0.92, hand: 0.65, hues: [[158, 36, 58], [178, 38, 56], [78, 40, 56]] },   // Moss and teal
};
let lastKind = '';
function newSpider() {
  // Kinds that are not on screen come first, and the same kind never follows itself when another one fits
  const count = k => spiders.filter(s => s.kind === k).length + (k === lastKind ? 0.8 : 0) + rand(0, 0.7);
  const kinds = Object.keys(KINDS).map(k => [count(k), k]).sort((a, b) => a[0] - b[0]).map(e => e[1]);
  for (const kind of kinds) {
    const web = PLANS[kind](-1);
    if (!web) continue;
    const look = pick(KINDS[kind].hues);
    const s = { kind, x: 0, y: 0, a: 0, grow: KINDS[kind].size * rand(0.9, 1.1), hue: look[0] + rand(-7, 7), sat: look[1], lit: look[2], mark: (rnd() * 3) | 0,
      web: null, laying: null, act: '', side: 1, hidden: false, door: null, leaving: false, retire: false, gone: false, shy: 0, stare: 0, ox: 0, oy: 0, speed: 0, px: 0, py: 0, legs: [], run: null };
    adopt(s, web);
    if (!enterFrom(s)) { drop(web); continue; }
    lastKind = kind;
    s.run = life(s);
    settle(s);
    return s;
  }
  return null;
}
function adopt(s, web) {
  s.web = web;
  web.keeper = rnd() < 0.4;                              // Some webs stay up long enough to gather dew
  web.quota = web.keeper ? 999 : 12 + ((rnd() * 14) | 0);
  webs.push(web);
}
function remember(web) { recent.push(web.home); if (recent.length > 4) recent.shift(); }
function drop(web) {
  const i = webs.indexOf(web);
  if (i >= 0) webs.splice(i, 1);
  for (const b of bugs) if (b.web === web) freeBug(b);
  bugs = bugs.filter(b => !b.gone);                      // A wrapped bug falls with its web; it must not be painted again, even while paused
}
// Start just outside the screen, or behind the rim of an icon group. Icons cover it there, and drawing is clipped too.
function enterFrom(s) {
  const c = doorCell(areaAt(s.web.home[0], s.web.home[1]));
  if (c < 0) return false;
  const out = [cellX(c), cellY(c)], den = denAt(out[0], out[1]);
  s.x = den.x; s.y = den.y; s.a = Math.atan2(out[1] - den.y, out[0] - den.x);
  s.hidden = den.icon;
  s.door = out;
  return true;
}
function doorCell(area) {
  const c = wallCell(area, rnd() < 0.5 ? 'icon' : 'edge');
  return c < 0 ? wallCell(area, 'any') : c;
}
function denAt(x, y) {
  const r = iconRoom(x, y), edge = Math.min(x, W - x, y);
  if (r < pad + CELL * 1.6 && (r <= edge + 8 || edge > 40)) {
    let best = [0, 0], bd = Infinity;
    for (const ic of icons) {
      const dx = clamp(x, ic.x, ic.x + ic.w) - x, dy = clamp(y, ic.y, ic.y + ic.h) - y, d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = [dx / (d || 1), dy / (d || 1)]; }
    }
    return { x: x + best[0] * (bd + 30 * sizeNow()), y: y + best[1] * (bd + 30 * sizeNow()), icon: true };
  }
  const out = 34 * sizeNow();
  if (y === edge) return { x, y: -out, icon: false };
  return { x: x < W / 2 ? -out : W + out, y, icon: false };
}
// One web, one life: arrive, scout, build, live, take it all down, leave. It can be started again at any point after an interruption.
function* life(s) {
  if (s.door) {
    // Peek, think about it, come out
    const peek = [lerp(s.x, s.door[0], 0.55), lerp(s.y, s.door[1], 0.55)];
    while (!moveTo(s, peek[0], peek[1], 16, 0.5)) yield;
    yield* wait(s, rand(1, 3.2));
    while (!moveTo(s, s.door[0], s.door[1], 30, 0.5)) yield;
    s.door = null;
    s.hidden = false;
    yield* look(s);
  }
  for (let tries = 0; tries < 4 && !s.leaving; tries++) {
    if (!s.web) {
      const web = s.retire ? null : plan(s);
      if (!web) break;
      adopt(s, web);
    }
    const web = s.web;
    if (!web.built) yield* scout(s);
    if (!web.over && !(yield* build(s))) { collapse(web); s.web = null; continue; }
    if (!web.over) yield* home(s);
    web.over = true;
    yield* takeDown(s);
    remember(web);
    drop(web);
    s.web = null;
    s.leaving = true;
    yield* wait(s, rand(2, 5));
  }
  s.leaving = true;
  yield* leave(s);
  s.gone = true;
}
function plan(s) {
  const area = areaAt(s.x, s.y);
  for (const kind of [s.kind, ...Object.keys(PLANS).filter(k => k !== s.kind)]) {
    const web = PLANS[kind](area);
    if (web) return web;
  }
  return null;
}
function* look(s) {                                      // Turn on the spot, as if reading the room
  for (let n = 1 + ((rnd() * 2) | 0); n > 0; n--) {
    const a = s.a + rand(-1.1, 1.1);
    while (face(s, a, 2.4) > 0.05) yield;
    yield* wait(s, rand(0.4, 1.5));
  }
}
function* scout(s) {
  const ties = s.web.nodes.filter(n => n.tied), stops = 2 + ((rnd() * 2) | 0);
  for (let i = 0; i < stops; i++) {
    const n = pick(ties), c = freeCell(n.x, n.y, areaAt(s.x, s.y));
    if (c < 0) continue;
    yield* walkTo(s, cellX(c) + rand(-5, 5), cellY(c) + rand(-5, 5), STROLL, true);
    yield* look(s);
  }
}
// The part of a thread where the spider can stand. The silk itself still reaches the wall.
function reach(t) {
  if (t.ver === worldVer) return;
  const fits = (x, y) => iconRoom(x, y) >= pad && Math.min(x, W - x, y, floorY() - y) >= 9;
  const ok = u => { const p = threadAt(t, u); return fits(p[0], p[1]); };
  t.ver = worldVer; t.ua = 0; t.ub = 1; t.at = null;
  while (t.ua < 0.5 && !ok(t.ua)) t.ua += 0.02;
  while (t.ub > 0.5 && !ok(t.ub)) t.ub -= 0.02;
  if (t.ua < 0.5 || t.ub > 0.5 || ok(0.5)) return;
  // Too tight to stand on any part of it: work from the nearest clear spot beside it
  const p = threadAt(t, 0.5);
  t.ua = 0; t.ub = 1; t.at = p;
  for (let d = 4; d < 70; d += 4) for (let a = 0; a < TAU; a += 0.4) {
    const x = p[0] + Math.cos(a) * d, y = p[1] + Math.sin(a) * d;
    if (fits(x, y)) { t.at = [x, y]; return; }
  }
}
function* travel(s, t, u) {                              // To a point on a thread. Inside a finished part the spider just walks over the silk.
  const p = t.at || threadAt(t, u);
  if (Math.hypot(p[0] - s.x, p[1] - s.y) < 1.5) return true;
  return yield* walkTo(s, p[0], p[1], HURRY * Math.sqrt(P.pace));
}
function* alongThread(s, t, from, to, v) {
  reach(t);
  const len = Math.max(6, t.len * Math.abs(t.ub - t.ua)), lay = s.laying = { t, k: from }, dir = to > from ? 1 : -1;
  while (lay.k !== to) {
    lay.k = clamp(lay.k + dir * v * unit * DT / len, 0, 1);
    if (t.at) { const p = threadAt(t, lay.k); face(s, Math.atan2(p[1] - s.y, p[0] - s.x), 5); yield; continue; }
    const p = threadAt(t, lerp(t.ua, t.ub, lay.k)), dx = p[0] - s.x, dy = p[1] - s.y;
    if (dx * dx + dy * dy > 0.01) face(s, Math.atan2(dy, dx), 7);
    s.x = p[0]; s.y = p[1];
    yield;
  }
  s.laying = null;
}
function* build(s) {
  const web = s.web;
  let work = rand(10, 24);
  for (const t of web.threads) {
    if (t.done) continue;
    reach(t);
    const t0 = T;
    if (!(yield* travel(s, t, t.ua))) return false;
    yield* alongThread(s, t, 0, 1, LAY * P.pace * KINDS[web.kind].hand * (t.phase === 1 ? 1.25 : 1));
    t.done = true;
    tally(web);
    spoil(boxOf(t));
    if (s.retire) return true;
    for (let b; !s.retire && (b = prey(web));) yield* hunt(s, b);
    work -= (T - t0) * Math.max(1, P.pace);
    if (work < 0) { yield* idle(s, rand(3, 11) / P.pace); work = rand(12, 30); }
  }
  if (web.until === Infinity) web.until = T + 60 * (web.keeper ? rand(75, 130) : rand(14, 34) / Math.max(0.5, P.pace));
  return true;
}
function tally(web) {                                    // Share of the silk that is up: 0 none, 1 complete
  let n = 0, all = true;
  for (const t of web.threads) if (t.done) n += t.len; else all = false;
  web.built = all ? 1 : Math.min(0.999, n / web.total);
}
function* home(s) {
  const web = s.web;
  let there = false;
  for (;;) {
    const b = prey(web);
    if (b) { yield* hunt(s, b); there = false; continue; }
    if (s.retire || T > web.until || web.meals >= web.quota) return;
    if (web.threads.some(t => !t.done)) {
      yield* wait(s, rand(0.5, 1.6));
      if (!(yield* build(s))) return;
      there = false;
      continue;
    }
    if (!there) {
      if (!(yield* walkTo(s, web.home[0], web.home[1], STROLL))) return;
      while (face(s, web.face, 2.2) > 0.04) yield;
      there = true;
    }
    yield* idle(s, rand(5, 16), true);
  }
}
function* idle(s, secs, watch) {
  const r = rnd();
  if (r < 0.28) {                                        // Groom one front leg
    s.act = 'groom'; s.side = rnd() < 0.5 ? -1 : 1;
    yield* wait(s, rand(1.6, 3.4), watch);
    s.act = '';
  } else if (r < 0.4) {                                  // Shift weight
    const a = s.a + rand(-0.35, 0.35);
    while (face(s, a, 1.2) > 0.03) yield;
  }
  yield* wait(s, secs, watch);
}
const footing = (x, y) => iconRoom(x, y) >= pad * 0.8 && x > 4 && y > 4 && x < W - 4 && y < floorY() - 4;
function* hunt(s, b) {
  const web = s.web;
  while (face(s, Math.atan2(b.y - s.y, b.x - s.x), 12) > 0.15) yield;
  yield* wait(s, rand(0.12, 0.5));
  if (b.state !== 'stuck') return;
  // Run out along the nearest spoke, then across to the bug
  if (web.kind === 'orb') {
    const [hx, hy] = web.home, d = Math.hypot(b.x - hx, b.y - hy), a = Math.atan2(b.y - hy, b.x - hx);
    let best = null;
    for (const t of web.threads) if (t.phase === 2 && t.done) {
      const e = t.a.x === hx && t.a.y === hy ? t.b : t.a, way = Math.atan2(e.y - hy, e.x - hx), off = Math.abs(turnTo(way, a));
      if (!best || off < best.off) best = { off, way };
    }
    if (best) while (!moveTo(s, hx + Math.cos(best.way) * d * 0.8, hy + Math.sin(best.way) * d * 0.8, DART, 3)) yield;
  }
  const arm = armLen() * scaleOf(s);
  for (;;) {
    const dx = s.x - b.x, dy = s.y - b.y, d = Math.hypot(dx, dy) || 1, x = b.x + dx / d * arm, y = b.y + dy / d * arm;
    if (d <= arm + 1 || !footing(x, y) || moveTo(s, x, y, DART, 0.8)) break;
    yield;
  }
  if (b.state !== 'stuck') return;
  // Wrap: circle it a little while the front legs work
  s.act = 'wrap';
  b.state = 'wrapped';
  const turns = rand(2.4, 3.8), round = rnd() < 0.5 ? -0.5 : 0.5;
  for (let t = 0; t < turns; t += DT) {
    const a = Math.atan2(s.y - b.y, s.x - b.x) + round * DT, d = Math.hypot(s.x - b.x, s.y - b.y);
    const x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d;
    if (footing(x, y)) { s.x = x; s.y = y; }
    face(s, Math.atan2(b.y - s.y, b.x - s.x), 6);
    b.wrap = Math.max(b.wrap, Math.min(1, t / (turns * 0.85)));
    if (rnd() < DT * 2) ripple(web, b.x, b.y, 0.9);
    yield;
  }
  s.act = '';
  b.wrap = 1;
  // Carry it home and eat in peace
  b.state = 'carried'; b.by = s;
  while (!moveTo(s, web.home[0], web.home[1], 40, 1)) yield;
  while (face(s, web.face, 2.2) > 0.05) yield;
  s.act = 'feed';
  const meal = rand(12, 24);
  for (let t = 0; t < meal; t += prey(web) ? DT * 2.5 : DT) { b.left = 1 - t / meal; yield; }      // Eats faster while the next one waits
  s.act = '';
  b.gone = true;
  web.meals++;
}
function* takeDown(s) {
  const web = s.web;
  yield* wait(s, rand(1, 3));
  for (let i = web.threads.length - 1; i >= 0; i--) {
    const t = web.threads[i];
    if (!t.done) continue;
    reach(t);
    if (!(yield* travel(s, t, t.ub))) { snap(web, t); continue; }
    t.done = false;
    spoil(boxOf(t));
    yield* alongThread(s, t, 1, 0, 118 * Math.sqrt(P.pace));
    if (rnd() < 0.012) yield* wait(s, rand(0.8, 3));
  }
}
function* leave(s) {
  let c = doorCell(areaAt(s.x, s.y));
  if (c >= 0 && !(yield* walkTo(s, cellX(c), cellY(c), STROLL, true))) c = -1;
  const den = denAt(c < 0 ? s.x : cellX(c), c < 0 ? s.y : cellY(c));
  yield* wait(s, rand(0.6, 2));
  s.hidden = den.icon;
  while (!moveTo(s, den.x, den.y, 34, 1)) yield;
}
// Frightened: run to clear ground away from (x, y), freeze, then go on with life.
function* flee(s, x, y, far) {
  let best = null;
  const area = areaAt(s.x, s.y), away = Math.atan2(s.y - y, s.x - x);
  for (let i = 0; i < 24; i++) {
    const a = away + (i % 2 ? 1 : -1) * (i >> 1) * 0.22, d = far * rand(0.75, 1.15);
    const c = freeCell(clamp(s.x + Math.cos(a) * d, 20, W - 20), clamp(s.y + Math.sin(a) * d, 20, floorY() - 20));
    if (c < 0) continue;
    const gain = Math.hypot(cellX(c) - x, cellY(c) - y) + (comp[c] === area ? 80 : 0) - i * 3;
    if (!best || gain > best.gain) best = { gain, c };
  }
  if (iconRoom(s.x, s.y) < pad) {                        // An icon landed right here: straight out first
    const c = freeCell(s.x, s.y);
    const to = c >= 0 ? [cellX(c), cellY(c)] : rimOf(s.x, s.y);
    while (!moveTo(s, to[0], to[1], DART * 1.2, 2)) yield;
  }
  if (best) yield* walkTo(s, cellX(best.c), cellY(best.c), DART);
  yield* wait(s, rand(1.2, 3));
  yield* look(s);
}
// No free ground anywhere near: the closest spot just outside the icon it sits under.
function rimOf(x, y) {
  let best = [x, y], bd = Infinity;
  for (const ic of icons) {
    if (x < ic.x || y < ic.y || x > ic.x + ic.w || y > ic.y + ic.h) continue;
    for (const p of [[ic.x - 8, y], [ic.x + ic.w + 8, y], [x, ic.y - 8], [x, ic.y + ic.h + 8]]) {
      const d = Math.hypot(p[0] - x, p[1] - y) + (iconRoom(p[0], p[1]) < 2 ? 200 : 0);
      if (d < bd) { bd = d; best = p; }
    }
  }
  return best;
}
function interrupt(s, run) {
  for (const b of bugs) {
    if (!s.web || b.web !== s.web || (b.state !== 'wrapped' && b.state !== 'carried')) continue;
    b.state = 'stuck'; b.by = null; b.calm = 99; b.until = T + 120;      // Dropped. The spider comes back for it.
  }
  if (s.laying) { snaps.push({ t: s.laying.t, at: T }); s.laying = null; }
  s.act = '';
  s.door = null;
  s.hidden = false;
  s.run = (function* () { yield* run; yield* life(s); })();
}
// The whole web is lost: touched strands go at once, the rest lets go over the next seconds.
function collapse(web) {
  for (const t of web.threads) if (t.done) snap(web, t, clearLine(t.a.x, t.a.y, t.b.x, t.b.y, 1) ? rand(0.2, 4.2) : 0);
  remember(web);
  drop(web);
  spoil(grown(web.box, 8));
}

/* ---------------------------------------------------------------- Legs: planted feet that step in two alternating groups */

const REST = [[0.5, 19], [1.12, 16.5], [1.95, 16], [2.62, 20.5]];   // Angle from the head and reach, in body units
const HIP = [0.62, 1.15, 1.8, 2.4];
// The cute look has a big round body: short legs that start farther out, and arms that work in front of the face
const legLen = i => REST[i >> 1][1] * (P.look ? 0.8 : 1);
const hipAt = () => (P.look ? 6 : 3.4);
const armLen = () => (P.look ? 13.5 : 9.5);
const sizeNow = () => P.size * unit;
const scaleOf = s => s.grow * sizeNow();
function restFoot(s, i) {
  const k = scaleOf(s) * legLen(i), a = s.a + (i & 1 ? -1 : 1) * REST[i >> 1][0];
  return [s.x + Math.cos(a) * k, s.y + Math.sin(a) * k];
}
function settle(s) {
  s.px = s.x; s.py = s.y; s.speed = 0;
  s.legs = [];
  for (let i = 0; i < 8; i++) { const p = restFoot(s, i); s.legs.push({ x: p[0], y: p[1], fx: p[0], fy: p[1], tx: p[0], ty: p[1], t: 1 }); }
}
function updateLegs(s) {
  const k = scaleOf(s), vx = (s.x - s.px) / DT, vy = (s.y - s.py) / DT, v = Math.hypot(vx, vy);
  s.speed = lerp(s.speed, v, 0.35);
  s.px = s.x; s.py = s.y;
  const dur = clamp(0.17 - v * 0.0006, 0.05, 0.17), busy = [false, false];
  for (let i = 0; i < 8; i++) if (s.legs[i].t < 1) busy[((i >> 1) + (i & 1)) & 1] = true;
  for (let i = 0; i < 8; i++) {
    const g = s.legs[i], group = ((i >> 1) + (i & 1)) & 1, r = restFoot(s, i), side = i & 1 ? -1 : 1;
    if (i < 2 && (s.act === 'wrap' || s.act === 'feed' || (s.act === 'groom' && side === s.side))) {
      // Front legs at work near the mouth
      const groom = s.act === 'groom', feed = s.act === 'feed', ph = T * (feed ? 5 : groom ? 7 : 17) + (i ? Math.PI : 0);
      const fx = (groom ? 8.6 : 10.5) + (P.look ? 2.4 : 0) + Math.sin(ph) * (feed ? 0.8 : 2.2), fy = side * ((groom ? 1.6 : 3.2) + Math.cos(ph) * 1.5);
      const c = Math.cos(s.a), n = Math.sin(s.a);
      g.x = lerp(g.x, s.x + (fx * c - fy * n) * k, 0.4);
      g.y = lerp(g.y, s.y + (fx * n + fy * c) * k, 0.4);
      g.t = 1;
      continue;
    }
    if (g.t < 1) {
      g.t = Math.min(1, g.t + DT / dur);
      const e = g.t * g.t * (3 - 2 * g.t);
      g.x = lerp(g.fx, g.tx, e); g.y = lerp(g.fy, g.ty, e);
      continue;
    }
    const d = Math.hypot(r[0] - g.x, r[1] - g.y);
    if (d > (P.look ? 10 : 17) * k) { g.x = r[0]; g.y = r[1]; continue; }
    if (d > (v > 4 ? 3.2 : 2.4) * (P.look ? 0.75 : 1) * k && !busy[1 - group]) {
      const lead = dur + Math.min(0.09, 4.2 * k / (v || 1));       // Land ahead of where the body will be by then
      g.fx = g.x; g.fy = g.y; g.t = 0;
      g.tx = r[0] + vx * lead; g.ty = r[1] + vy * lead;
      busy[group] = true;
    }
  }
}

/* ---------------------------------------------------------------- Bugs */

const BUGS = {                                           // r: painted reach, body: how close silk must be to hold it
  gnat: { r: 19, v: 62, body: 4.5, fly: true },
  moth: { r: 26, v: 74, body: 7, fly: true },
  firefly: { r: 20, v: 34, body: 5, fly: true },
  beetle: { r: 16, v: 24, body: 5, fly: false },
};
const GLOW_R = 92;
function hourNow() { return QS.has('hour') ? +QS.get('hour') : new Date().getHours(); }
function newBug(force) {
  const h = hourNow(), night = h >= 19 || h < 6, evening = h >= 17 || h < 7;
  const odds = { gnat: 6, beetle: night ? 0.9 : 1.9, moth: night ? 3.4 : evening ? 2.2 : 0.6, firefly: night && T > 600 ? 1.5 : T > 5400 ? 0.2 : 0 };
  let kind = force, n = rnd() * Object.values(odds).reduce((a, b) => a + b, 0);
  if (!kind) for (const k in odds) { n -= odds[k]; if (n <= 0) { kind = k; break; } }
  const b = { kind: kind || 'gnat', x: 0, y: 0, a: 0, turn: 0, phase: rnd() * 10, state: 'free', until: T + rand(45, 110), web: null, wrap: 0, left: 1, calm: 0, by: null, hidden: false, gone: false };
  b.glow = { of: b };
  if (BUGS[b.kind].fly) {
    for (let i = 0; i < 12; i++) {
      const e = (rnd() * 3) | 0;
      b.x = e === 0 ? -20 : e === 1 ? W + 20 : rand(0.1, 0.9) * W;
      b.y = e === 2 ? -20 : rand(0.08, 0.8) * floorY();
      if (iconRoom(b.x, b.y) > 40) break;
    }
    b.a = Math.atan2(floorY() / 2 - b.y, W / 2 - b.x) + rand(-0.6, 0.6);
  } else {
    const c = wallCell(-1, icons.length && rnd() < 0.6 ? 'icon' : 'edge');
    if (c < 0) return;
    const den = denAt(cellX(c), cellY(c));
    b.x = den.x; b.y = den.y; b.hidden = den.icon;
    b.a = Math.atan2(cellY(c) - b.y, cellX(c) - b.x);
    b.run = crawl(b, [cellX(c), cellY(c)]);
  }
  bugs.push(b);
}
function* crawl(b, door) {
  while (!moveTo(b, door[0], door[1], 16, 1)) yield;
  b.hidden = false;
  const area = areaAt(b.x, b.y);
  for (let n = 3 + ((rnd() * 3) | 0); n > 0; n--) {
    // Mostly along the rim of the icons, now and then straight across the open floor
    const c = rnd() < 0.35 ? freeCell(rand(40, W - 40), rand(40, floorY() - 40), area) : wallCell(area, 'any');
    if (c < 0) continue;
    yield* trudge(b, cellX(c), cellY(c));
    for (let t = rand(0.5, 4); t > 0; t -= DT) yield;
  }
  const c = wallCell(area, 'any');
  if (c >= 0) yield* trudge(b, cellX(c), cellY(c));
  const den = denAt(b.x, b.y);
  b.hidden = den.icon;
  while (!moveTo(b, den.x, den.y, 20, 1)) yield;
  b.gone = true;
}
function* trudge(b, x, y) {
  let ver = worldVer, path = route(b.x, b.y, x, y), i = 0;
  while (path && i < path.length) {
    if (ver !== worldVer) { ver = worldVer; path = route(b.x, b.y, x, y); i = 0; continue; }
    if (moveTo(b, path[i][0], path[i][1], BUGS.beetle.v * (0.8 + 0.2 * Math.sin(T * 2.1 + b.phase)), i < path.length - 1 ? 9 : 1)) i++; else yield;
  }
}
function freeBug(b) {
  if (b.state === 'free') return;
  b.web = null; b.by = null; b.state = 'free';
  if (b.wrap > 0.5) { b.gone = true; return; }
  b.wrap = 0; b.calm = 6; b.until = T + rand(10, 25);
  if (!BUGS[b.kind].fly) b.run = crawl(b, [b.x, b.y]);
}
function flyStep(b) {
  const leaving = T > b.until;
  let v = BUGS[b.kind].v * unit;
  if (b.kind === 'gnat') {                               // Lazy loops with sudden changes of mind
    b.turn = clamp((b.turn + rand(-34, 34) * DT) * (1 - 0.8 * DT), -5.5, 5.5);
    if (rnd() < DT * 0.5) b.turn = rand(-5, 5);
    v *= 0.75 + 0.45 * Math.sin(T * 3.1 + b.phase);
  } else if (b.kind === 'moth') {                        // Long arcs, with the body thrown about by each wing beat
    b.turn = 1.5 * Math.sin(T * 0.55 + b.phase) + 1.1 * Math.sin(T * 1.7 + b.phase * 3);
    v *= 0.8 + 0.35 * Math.sin(T * 5 + b.phase);
  } else {
    b.turn = 0.9 * Math.sin(T * 0.4 + b.phase) + 0.5 * Math.sin(T * 1.1 + b.phase * 2);
    v *= 0.55 + 0.45 * Math.sin(T * 0.8 + b.phase);
  }
  if (leaving && b.kind === 'gnat') b.turn *= 0.2;
  b.a += b.turn * DT;
  // Turn away from icons and, until it is time to go, from the screen edges
  let px = 0, py = 0;
  for (const ic of icons) {
    const dx = b.x - clamp(b.x, ic.x, ic.x + ic.w), dy = b.y - clamp(b.y, ic.y, ic.y + ic.h), d = Math.hypot(dx, dy);
    if (d < 46) { const f = (46 - d) / 46 / (d || 1); px += dx * f; py += dy * f; }
  }
  if (!leaving) {
    if (b.x < 50) px += (50 - b.x) / 50;
    if (b.x > W - 50) px -= (b.x - W + 50) / 50;
    if (b.y < 40) py += (40 - b.y) / 40;
    if (b.y > floorY() - 40) py -= (b.y - floorY() + 40) / 40;
  }
  const push = Math.hypot(px, py);
  if (push > 0.02) b.a += clamp(turnTo(b.a, Math.atan2(py, px)), -1, 1) * Math.min(1, push * 1.6) * 9 * DT;
  const nx = b.x + Math.cos(b.a) * v * DT, ny = b.y + Math.sin(b.a) * v * DT, there = iconRoom(nx, ny);
  if (there > 9 || there > iconRoom(b.x, b.y)) { b.x = nx; b.y = ny; } else b.a += rand(1.6, 2.6);
  if (leaving && (b.x < -24 || b.y < -24 || b.x > W + 24 || b.y > H + 24)) b.gone = true;
}
function bugStep(b) {
  if (b.state === 'carried') {
    const s = b.by, d = (armLen() - 1) * scaleOf(s);
    b.x = s.x + Math.cos(s.a) * d; b.y = s.y + Math.sin(s.a) * d;
    return;
  }
  if (b.state === 'stuck') {
    if ((b.calm -= DT) < 0 && b.wrap === 0) { b.calm = rand(0.7, 2.6); ripple(b.web, b.x, b.y, rand(0.8, 1.9)); }
    if (T > b.until) freeBug(b);                         // Nobody came: it works itself loose
    return;
  }
  if (b.state !== 'free') return;
  if (BUGS[b.kind].fly) flyStep(b); else b.run.next();
  if (b.calm > 0) { b.calm -= DT; return; }
  for (const web of webs) {                              // A net always holds, also while it is still being built
    const x = web.box;
    if (web.over || b.x < x[0] || b.y < x[1] || b.x > x[2] || b.y > x[3] || !snared(web, b.x, b.y, BUGS[b.kind].body * sizeNow())) continue;
    b.state = 'stuck'; b.web = web; b.calm = rand(0.4, 1); b.until = T + 180;
    ripple(web, b.x, b.y, 4.2);
    break;
  }
}
// Sticky silk holds a bug. So do the spokes and the rim where they carry sticky silk; the long anchor lines do not.
function snared(web, x, y, d) {
  if (touching(web, x, y, d)) return true;
  return web.threads.some(t => t.done && t.phase < 3 && distTo(t, x, y) < d) && !!touching(web, x, y, d + 18 * unit);
}
// A finished sticky strand (or a bridge cable) within reach of a point.
function touching(web, x, y, d) {
  for (const t of web.threads) {
    if (!t.done || (t.phase < 3 && web.kind !== 'bridge')) continue;
    if (distTo(t, x, y) < d) return t;
  }
  return null;
}
function distTo(t, x, y) {
  const n = t.len > 60 ? 8 : 1;
  let best = Infinity, px = t.a.x, py = t.a.y;
  for (let i = 1; i <= n; i++) {
    const q = threadAt(t, i / n), dx = q[0] - px, dy = q[1] - py;
    const u = clamp(((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    best = Math.min(best, Math.hypot(px + dx * u - x, py + dy * u - y));
    px = q[0]; py = q[1];
  }
  return best;
}

/* ---------------------------------------------------------------- Silk in motion */

// A tremor that runs out from one point of a web.
function ripple(web, x, y, amp) {
  if (warming || !web) return;
  if (web.waves.length > 4) web.waves.shift();
  const a = rnd() * TAU;
  web.waves.push({ x, y, t: T, amp, dx: Math.cos(a), dy: Math.sin(a), w: rand(24, 34), fade: 2.6, speed: 900, plane: false });
}
// A breath of air that crosses the whole desktop and passes each web in turn.
function breeze() {
  const a = (rnd() < 0.5 ? 0 : Math.PI) + rand(-0.4, 0.4), dx = Math.cos(a), dy = Math.sin(a), amp = rand(1.6, 3);
  for (const web of webs) if (web.built) web.waves.push({ x: dx > 0 ? 0 : W, y: H / 2, t: T, amp, dx, dy, w: rand(5, 7), fade: 0.9, speed: 520, plane: true });
}
function waveAt(web, x, y, out) {
  let ox = 0, oy = 0;
  for (const v of web.waves) {
    const rx = x - v.x, ry = y - v.y, d = v.plane ? Math.max(0, rx * v.dx + ry * v.dy) : Math.hypot(rx, ry), t = T - v.t - d / v.speed;
    if (t <= 0) continue;
    const k = v.amp * Math.sin(t * v.w) * Math.exp(-t * v.fade) * (v.plane ? Math.min(1, t * 3) : Math.exp(-d / 260));
    ox += v.dx * k; oy += v.dy * k;
  }
  out.ox = ox; out.oy = oy;
}
function webStep(web) {
  if (web.built >= 1 && !web.over) {
    web.age += DT;
    const dew = Math.floor(clamp((web.age - DEW_AFTER) / DEW_GROW, 0, 1) * 12) / 12;
    if (dew !== web.dew) {
      if (!web.dewAt.length) for (const t of web.threads) if (t.phase === 3 && rnd() < 0.36) web.dewAt.push({ t, r: rand(0.55, 1.15), at: rnd() });
      web.dew = dew;
      spoil(grown(web.box, 3));
    }
    if (web.dew > 0.3 && rnd() < DT * 0.25) glints.push({ d: pick(web.dewAt), t: T, web });
  }
  if (web.waves.length) web.waves = web.waves.filter(v => {
    const far = v.plane ? Math.abs((v.dx > 0 ? web.box[2] : web.box[0]) - v.x) + 200 : 300;
    return v.amp * Math.exp(-(T - v.t - far / v.speed) * v.fade) > 0.12;
  });
  const live = web.waves.length > 0;
  if (live !== web.live) { web.live = live; spoil(grown(web.box, 8)); }
}
// A strand parts in the middle and the ends curl back.
function snap(web, t, delay) {
  if (!t.done) return;
  t.done = false;
  spoil(boxOf(t));
  if (web.age) { web.age = 0; web.dew = 0; web.dewAt = []; spoil(grown(web.box, 3)); }
  if (!warming) snaps.push({ t, at: T + (delay || 0) });
}

/* ---------------------------------------------------------------- World clock */

function restart() {
  rngState = (seed * 7919 + 17) | 0;
  T = 0;
  spiders = []; bugs = []; snaps = []; glints = []; webs = []; recent = [];
  band = null;
  lastKind = '';
  nextSpider = rand(6, 16);
  nextBug = rand(45, 90);
  nextBreeze = rand(30, 70);
  everything = true;
  dirty = true;
}
function step(dt) {
  DT = dt;
  T += dt;
  const want = Math.round(P.spiders);
  if (spiders.length < want && T > nextSpider) {
    const s = newSpider();
    if (s) spiders.push(s);
    nextSpider = T + (s ? rand(35, 95) : 20) / Math.sqrt(P.pace);
  }
  if (spiders.length > want && spiders.filter(s => !s.retire && !s.leaving).length > want) spiders[spiders.length - 1].retire = true;
  if (T > nextBug) {
    if (P.bugs > 0 && bugs.length < Math.round(2 + 3 * P.bugs)) newBug();
    nextBug = T + rand(12, 42) / Math.max(0.15, P.bugs);
  }
  if (band) sweep();
  if (T > nextBreeze) { if (!warming) breeze(); nextBreeze = T + rand(35, 100); }
  for (const s of spiders) {
    if (s.shy > 0) s.shy -= dt;
    if (s.stare > 0) {                                   // Curious about the pointer: stand still and turn to it
      s.stare -= dt;
      if (cur.on) face(s, Math.atan2(cur.y - s.y, cur.x - s.x), 3);
    } else if (s.run.next().done) s.gone = true;
    if (!warming) updateLegs(s);
    if (s.web && s.web.live) waveAt(s.web, s.x, s.y, s); else s.ox = s.oy = 0;
    if (s.gone) nextSpider = Math.max(nextSpider, T + rand(50, 160) / P.pace);
  }
  spiders = spiders.filter(s => !s.gone);
  for (const b of bugs) bugStep(b);
  bugs = bugs.filter(b => !b.gone);
  for (const w of webs) webStep(w);
  snaps = snaps.filter(n => T - n.at < 0.8);
  glints = glints.filter(g => T - g.t < 1.1 && g.web.dew > 0);
}
// Run the world quickly without drawing it.
function warm(secs) {
  warming = true;
  for (let t = 0; t < secs; t += 0.08) step(0.08);
  warming = false;
  for (const s of spiders) settle(s);
  everything = true;
  dirty = true;
}

// Icons moved, or the screen changed size. Webs that were touched break and their spiders run for it.
function layout() {
  pad = P.sigma;
  buildWorld();
  for (const web of webs.slice()) {
    if (!webHit(web)) continue;
    const s = spiders.find(o => o.web === web);
    collapse(web);
    if (!s) continue;
    const at = nearestIcon(s.x, s.y);
    s.web = null;
    interrupt(s, flee(s, at[0], at[1], rand(150, 260) * unit));
  }
  for (const s of spiders) {
    if (s.hidden || iconRoom(s.x, s.y) >= pad * 0.75) continue;
    const at = nearestIcon(s.x, s.y);
    interrupt(s, flee(s, at[0], at[1], rand(90, 170) * unit));
  }
  for (const b of bugs) {
    if (b.state !== 'free' || b.hidden || iconRoom(b.x, b.y) > 4) continue;
    const c = freeCell(b.x, b.y);
    if (c < 0) continue;
    if (BUGS[b.kind].fly) { b.x = cellX(c); b.y = cellY(c); } else b.run = crawl(b, [cellX(c), cellY(c)]);
  }
  dirty = true;
}
function nearestIcon(x, y) {
  let best = [x, y - 1], bd = Infinity;
  for (const ic of icons) { const d = Math.hypot(ic.x + ic.w / 2 - x, ic.y + ic.h / 2 - y); if (d < bd) { bd = d; best = [ic.x + ic.w / 2, ic.y + ic.h / 2]; } }
  return best;
}
function commit() { layout(); }                          // share.js calls this after its demo moves an icon

/* ---------------------------------------------------------------- Pointer awareness (optional)
   The wallpaper never receives mouse input. The host only reports where the pointer is while it is over the bare desktop. */

const cur = { on: false, x: 0, y: 0, t: 0, v: 0, calm: 0 };
function pointer(on, x, y) {
  if (!on || !P.cursor || paused) { cur.on = false; return; }
  const now = performance.now() / 1000, was = cur.on, ox = cur.x, oy = cur.y, dt = clamp(now - cur.t, 0.008, 0.25);
  cur.on = true; cur.x = x; cur.y = y; cur.t = now;
  if (!was) { cur.v = 0; return; }
  const d = Math.hypot(x - ox, y - oy);
  cur.v = lerp(cur.v, d / dt, 0.6);
  if (d < 1) return;
  for (const web of webs) {
    const b = web.box;
    if (web.built < 0.2 || Math.max(x, ox) < b[0] || Math.min(x, ox) > b[2] || Math.max(y, oy) < b[1] || Math.min(y, oy) > b[3]) continue;
    const n = Math.min(30, Math.ceil(d / 12));
    let hit = null, hx = x, hy = y;
    for (let i = 1; i <= n && !hit; i++) { hx = lerp(ox, x, i / n); hy = lerp(oy, y, i / n); hit = touching(web, hx, hy, 7); }
    if (!hit) continue;
    if (T > (web.brushed || 0)) { ripple(web, hx, hy, clamp(cur.v / 420, 0.7, 4.5)); web.brushed = T + 0.14; }
    // A whip straight through can cost one strand. Its owner walks over and mends it.
    if (cur.v > 2300 && T > cur.calm && hit.phase === 3 && web.built >= 1 && !web.over) {
      cur.calm = T + rand(5, 11);
      snap(web, hit);
    }
  }
  for (const s of spiders) {
    if (s.shy > 0 || s.hidden || s.door) continue;
    const e = clamp(((s.x - ox) * (x - ox) + (s.y - oy) * (y - oy)) / (d * d), 0, 1), near = Math.hypot(lerp(ox, x, e) - s.x, lerp(oy, y, e) - s.y);
    if (cur.v > 1500 && near < 80) {
      s.shy = rand(5, 9); s.stare = 0;
      interrupt(s, flee(s, x, y, rand(70, 130)));
    } else if (cur.v < 260 && near < 120 && near > 14 && !s.laying && !s.act && s.speed < 60 && !(s.web && prey(s.web))) {
      s.shy = rand(9, 18);
      s.stare = rand(1.4, 3.2);
    }
  }
}

/* ---------------------------------------------------------------- Selection rectangle (optional)
   Dragging on the bare desktop draws the system's selection rectangle. With this on, the silk it covers tears. */

let band = null;                     // The rectangle while it is being dragged: press point and current point
let dragging = false, iconsShown = true;
function select(down, x, y) {
  if (!down || !P.tear || paused) { dragging = down; band = null; return; }
  if (!dragging) {
    dragging = true;
    // A press on an icon drags the icon, and with the icons hidden there is no rectangle at all
    if (!iconsShown || iconRoom(x, y) <= 0) return;
    band = { ax: x, ay: y, x, y };
    for (const w of webs) { w.torn = 0; w.had = w.threads.reduce((n, t) => n + (t.done ? t.len : 0), 0); }
  }
  if (band) { band.x = x; band.y = y; }
}
function bandBox() { return [Math.min(band.ax, band.x), Math.min(band.ay, band.y), Math.max(band.ax, band.x), Math.max(band.ay, band.y)]; }
const inside = (b, x, y) => x > b[0] && y > b[1] && x < b[2] && y < b[3];
function threadIn(t, b) {
  if (!meets(boxOf(t), b)) return false;
  const n = t.len > 60 ? 8 : 1;
  let p = [t.a.x, t.a.y];
  for (let i = 1; i <= n; i++) {
    const q = threadAt(t, i / n);
    if (cutsBox(p[0], p[1], q[0], q[1], b)) return true;
    p = q;
  }
  return false;
}
// Runs every step while the rectangle is up. A small bite is mended later; losing the hub or a third of the silk costs the whole web.
function sweep() {
  const b = bandBox();
  if (b[2] - b[0] < 5 && b[3] - b[1] < 5) return;        // Only a click
  for (const web of webs.slice()) {
    if (!meets(web.box, b)) continue;
    let hit = null;
    for (const t of web.threads) if (t.done && threadIn(t, b)) { snap(web, t); web.torn = (web.torn || 0) + t.len; hit = t; }
    const s = spiders.find(o => o.web === web);
    if (hit) {
      ripple(web, clamp((hit.a.x + hit.b.x) / 2, b[0], b[2]), clamp((hit.a.y + hit.b.y) / 2, b[1], b[3]), 3.5);
      for (const g of bugs) if (g.web === web && g.state === 'stuck' && inside(b, g.x, g.y)) freeBug(g);
      bugs = bugs.filter(g => !g.gone);
    }
    if (!hit || !s || !((web.built > 0.3 && inside(b, web.home[0], web.home[1])) || web.torn > (web.had || web.total) / 3)) continue;
    if (web.over) s.leaving = true;                      // It was packing up anyway
    collapse(web);
    s.web = null;
    dodge(s, b);
  }
  for (const s of spiders) if (!s.hidden && !s.door && T > (s.dodged || 0) && inside(b, s.x, s.y)) dodge(s, b);
}
// Run for the nearest side of the rectangle that still has desktop behind it.
function dodge(s, b) {
  const ways = [[s.x - b[0], -1, 0, b[0]], [b[2] - s.x, 1, 0, W - b[2]], [s.y - b[1], 0, -1, b[1]], [b[3] - s.y, 0, 1, floorY() - b[3]]].filter(w => w[3] > 50).sort((p, q) => p[0] - q[0]);
  const w = ways[0] || [0, 0, 1, 0];
  s.dodged = T + 1.1;
  s.stare = 0;
  interrupt(s, flee(s, s.x - w[1] * 40, s.y - w[2] * 40, Math.max(0, w[0]) + rand(80, 150) * unit));
}

/* ---------------------------------------------------------------- Colors */

function palette() {
  const n = P.paper & 0xffffff, rgb = [n >> 16, (n >> 8) & 255, n & 255];
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lum = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  const light = lum > 0.42, dark = lum < 0.05;           // Silk and bodies switch so they stay readable on any wall color
  return {
    light, dark,
    paper: rgba(rgb, 1),
    glow: light ? [255, 255, 255] : rgb.map(c => Math.round(lerp(c, 255, 0.45))),
    dim: rgb.map(c => Math.round(c * (light ? 0.72 : 0.42))),
    silk: light ? [62, 70, 78] : [240, 246, 248],
    body: dark ? '#8f9697' : '#20262a',
    body2: dark ? '#a9b0b0' : '#333b40',
    leg: dark ? '#848c8e' : '#22282c',
    shadow: light ? 0.16 : 0.26,
  };
}
function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }

/* ---------------------------------------------------------------- Still layer: the wall, finished silk, dew */

let still = null, stillKey = '';
let stale = [], everything = true;   // Boxes of the still layer to bake again, or all of it
let grain = null;
function grown(b, m) { return [b[0] - m, b[1] - m, b[2] + m, b[3] + m]; }
function boxOf(t) { return [Math.min(t.a.x, t.b.x, t.cx) - 3, Math.min(t.a.y, t.b.y, t.cy) - 3, Math.max(t.a.x, t.b.x, t.cx) + 3, Math.max(t.a.y, t.b.y, t.cy) + 3]; }
function spoil(box) { if (warming || everything) return; stale.push(box); if (stale.length > 400) everything = true; }
function meets(a, b) { return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }
function paintWall(g) {
  const m = Math.max(W, H);
  g.fillStyle = pal.paper;
  g.fillRect(0, 0, W, H);
  let k = g.createRadialGradient(W * 0.3, H * 0.12, 0, W * 0.3, H * 0.12, m * 0.8);
  k.addColorStop(0, rgba(pal.glow, pal.light ? 0.5 : 0.3)); k.addColorStop(1, rgba(pal.glow, 0));
  g.fillStyle = k; g.fillRect(0, 0, W, H);
  k = g.createRadialGradient(W * 0.46, H * 0.4, m * 0.28, W * 0.46, H * 0.4, m * 0.82);
  k.addColorStop(0, rgba(pal.dim, 0)); k.addColorStop(1, rgba(pal.dim, pal.light ? 0.4 : 0.62));
  g.fillStyle = k; g.fillRect(0, 0, W, H);
  if (!grain) {                                          // Fine plaster grain. It also hides gradient banding.
    grain = document.createElement('canvas');
    grain.width = grain.height = 192;
    const q = grain.getContext('2d'), d = q.createImageData(192, 192);
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() < 0.5 ? 0 : 255;
      d.data[i + 3] = 3 + Math.random() * 6;
    }
    q.putImageData(d, 0, 0);
  }
  g.fillStyle = g.createPattern(grain, 'repeat');
  g.fillRect(0, 0, W, H);
}
function silkPath(g, web, box, sticky, moving) {
  g.beginPath();
  for (const t of web.threads) {
    if (!t.done || (t.phase === 3) !== sticky) continue;
    const a = t.a, b = t.b;
    if (!moving) {
      if (box && (Math.max(a.x, b.x, t.cx) < box[0] || Math.min(a.x, b.x, t.cx) > box[2] || Math.max(a.y, b.y, t.cy) < box[1] || Math.min(a.y, b.y, t.cy) > box[3])) continue;
      g.moveTo(a.x, a.y); g.quadraticCurveTo(t.cx, t.cy, b.x, b.y);
      continue;
    }
    let cx = (a.ox + b.ox) / 2, cy = (a.oy + b.oy) / 2;
    if (a.tied && b.tied) { waveAt(web, t.cx, t.cy, t); cx = t.ox * 2; cy = t.oy * 2; }      // A long cable swings in the middle
    g.moveTo(a.x + a.ox, a.y + a.oy);
    g.quadraticCurveTo(t.cx + cx, t.cy + cy, b.x + b.ox, b.y + b.oy);
  }
}
function paintSilk(g, web, box, moving) {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (moving) for (const n of web.nodes) if (n.w) { waveAt(web, n.x, n.y, n); n.ox *= n.w; n.oy *= n.w; }
  silkPath(g, web, box, false, moving);
  g.strokeStyle = silkInk(1); g.lineWidth = 0.95 * THICK * Math.sqrt(unit); g.stroke();
  silkPath(g, web, box, true, moving);
  g.strokeStyle = silkInk(3); g.lineWidth = 0.75 * THICK * Math.sqrt(unit); g.stroke();
  if (web.dew > 0) {
    g.fillStyle = pal.light ? 'rgba(120,150,170,' + 0.6 * web.dew + ')' : 'rgba(255,255,255,' + 0.5 * web.dew + ')';
    g.beginPath();
    for (const d of web.dewAt) {
      if (!d.t.done) continue;
      const p = threadAt(d.t, d.at), r = d.r * (0.5 + 0.5 * web.dew);
      if (moving) { p[0] += (d.t.a.ox + d.t.b.ox) / 2; p[1] += (d.t.a.oy + d.t.b.oy) / 2; }
      g.moveTo(p[0] + r, p[1]); g.arc(p[0], p[1], r, 0, TAU);
    }
    g.fill();
  }
}
function silkInk(phase, k) { return rgba(pal.silk, (phase === 3 ? 0.56 : 0.72) * P.silk * (k === undefined ? 1 : k)); }
// Clip to whole backing pixels, so a repainted box never leaves a seam.
function devBox(box) {
  const x0 = Math.max(0, Math.floor(box[0] * sx)), y0 = Math.max(0, Math.floor(box[1] * sy));
  const x1 = Math.min(cv.width, Math.ceil(box[2] * sx)), y1 = Math.min(cv.height, Math.ceil(box[3] * sy));
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}
function clipTo(g, d) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.beginPath(); g.rect(d[0], d[1], d[2], d[3]); g.clip();
  g.setTransform(sx, 0, 0, sy, 0, 0);
}
function bake(box) {
  const d = devBox(box);
  if (!d) return;
  const g = still.getContext('2d');
  g.save();
  clipTo(g, d);
  paintWall(g);
  const b = [d[0] / sx - 2, d[1] / sy - 2, (d[0] + d[2]) / sx + 2, (d[1] + d[3]) / sy + 2];
  for (const web of webs) if (!web.live && web.built && meets(grown(web.box, 4), b)) paintSilk(g, web, b, false);
  g.restore();
}
function freshStill() {                                  // Returns the boxes that changed, or null when all of it did
  const key = cv.width + 'x' + cv.height;
  if (!still || stillKey !== key) {
    if (!still) still = document.createElement('canvas');
    still.width = cv.width; still.height = cv.height;
    stillKey = key;
    everything = true;
  }
  if (everything) { bake([0, 0, W, H]); everything = false; stale = []; return null; }
  const done = stale.length ? join(stale) : [];
  for (const b of done) bake(b);
  stale = [];
  return done;
}
// Merge boxes that overlap, so nothing is painted twice.
function join(list) {
  const out = list.map(b => b.slice());
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    if (!meets(out[i], out[j])) continue;
    const a = out[i], b = out[j];
    a[0] = Math.min(a[0], b[0]); a[1] = Math.min(a[1], b[1]); a[2] = Math.max(a[2], b[2]); a[3] = Math.max(a[3], b[3]);
    out.splice(j, 1);
    j = i;
    if (i) { i = -1; break; }                            // The grown box may now touch an earlier one
  }
  return out;
}

/* ---------------------------------------------------------------- Drawing the cast */

function oval(g, x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, TAU); }
// Behind the rim of an icon: nothing shows inside its rectangle.
function clipBehind(g, o) {
  for (const ic of icons) {
    if (Math.abs(ic.x + ic.w / 2 - o.x) > ic.w / 2 + 70 || Math.abs(ic.y + ic.h / 2 - o.y) > ic.h / 2 + 70) continue;
    g.beginPath(); g.rect(o.x - 300, o.y - 300, 600, 600); g.rect(ic.x, ic.y, ic.w, ic.h); g.clip('evenodd');
  }
}
function legPath(g, s, upper) {
  const k = scaleOf(s), c = Math.cos(s.a), n = Math.sin(s.a);
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const leg = s.legs[i], side = i & 1 ? -1 : 1, h = side * HIP[i >> 1], qx = Math.cos(h) * hipAt(), qy = Math.sin(h) * hipAt();
    const hx = s.x + (qx * c - qy * n) * k, hy = s.y + (qx * n + qy * c) * k;
    let dx = leg.x - hx, dy = leg.y - hy;
    const d = Math.hypot(dx, dy) || 1;
    // Two bones from hip to foot. The front two pairs arc forward, the back two pairs arc backward.
    const span = (legLen(i) - hipAt()) * k, A = span * 0.5, B = span * 0.62, m = clamp(d, (B - A) * 1.2, (A + B) * 0.985);
    dx /= d; dy /= d;
    const u = (A * A - B * B + m * m) / (2 * m), v = Math.sqrt(Math.max(0, A * A - u * u)) * (leg.t < 1 ? 1.12 : 1);
    const out = i < 4 ? side : -side, px = -dy * out, py = dx * out;
    const kx = hx + dx * u + px * v, ky = hy + dy * u + py * v;
    leg.ex = hx + dx * m; leg.ey = hy + dy * m;          // Where the drawn leg ends; a lagging foot can be out of reach
    if (upper) { g.moveTo(hx, hy); g.lineTo(kx, ky); }
    else { g.moveTo(kx, ky); g.quadraticCurveTo(kx + dx * B * 0.55 + px * v * 0.12, ky + dy * B * 0.55 + py * v * 0.12, leg.ex, leg.ey); }
  }
}
const ORB_MARKS = [null, [[2.8, 1.7, 1.15], [2.8, -1.7, 1.15], [-0.4, 2.2, 1], [-0.4, -2.2, 1], [-3.3, 1.5, 0.75], [-3.3, -1.5, 0.75]], [[2.6, 0, 1.5], [-0.6, 0, 1.2], [-3.4, 0, 0.85]]];
const BELLY = { orb: [7.1, 6.1], corner: [6.3, 5.6], bridge: [8, 4.5] };
function paintSpider(g, s) {
  g.save();
  if (s.hidden) clipBehind(g, s);
  g.translate(s.ox, s.oy);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (P.look) paintCute(g, s); else paintNatural(g, s);
  g.restore();
}
// Eyes shut for a moment every few seconds, each spider in its own rhythm
const blinking = s => (T + s.hue * 3) % 4.3 < 0.14;
// A fluffy ball with stubby legs. The face always stays upright and slides toward where the spider is heading.
function paintCute(g, s) {
  const k = scaleOf(s), fx = Math.cos(s.a), fy = Math.sin(s.a), run = s.speed > 120 * unit, eat = s.act === 'feed', happy = eat || s.act === 'groom';
  const hop = s.speed > 5 ? Math.abs(Math.sin(T * 11)) * 1.1 : 0, breath = 1 + 0.02 * Math.sin(T * 1.7 + s.hue);
  const tone = (dl, ds) => 'hsl(' + s.hue + ' ' + (s.sat + (ds || 0)) + '% ' + (74 + dl) + '%)';
  const x0 = s.x - fx * 8.5 * k, y0 = s.y - fy * 8.5 * k;
  const q = g.createRadialGradient(s.x, s.y + 5 * k, 3 * k, s.x, s.y + 5 * k, 14 * k);
  q.addColorStop(0, 'rgba(0,0,0,' + pal.shadow * 1.3 + ')'); q.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = q; oval(g, s.x, s.y + 5 * k, 14 * k, 11 * k); g.fill();
  // Legs: thick, short, with little pale socks
  g.strokeStyle = tone(-17, -8);
  legPath(g, s, true); g.lineWidth = 2.7 * k; g.stroke();
  legPath(g, s, false); g.lineWidth = 2.5 * k; g.stroke();
  g.fillStyle = tone(14);
  for (const l of s.legs) { oval(g, l.ex, l.ey, 1.55 * k, 1.55 * k); g.fill(); }
  // Round bottom
  g.save();
  g.translate(x0, y0 - hop * 0.5 * k); g.rotate(s.a); g.scale(k * breath, k * breath);
  g.fillStyle = tone(-9); fluff(g, 6.6, 16, 0.45); g.fill();
  g.fillStyle = tone(11);
  if (s.kind === 'orb') for (const [x, y, r] of [[-2.6, 2.6, 1.2], [-2.6, -2.6, 1.2], [-4.4, 0, 1]]) { oval(g, x, y, r, r); g.fill(); }
  else if (s.kind === 'corner') { g.strokeStyle = g.fillStyle; g.lineWidth = 1.3; g.beginPath(); g.arc(1.5, 0, 5, 2.3, 4); g.stroke(); }
  else { oval(g, -4, 0, 1.2, 3); g.fill(); }
  g.restore();
  // Head
  g.translate(s.x, s.y - hop * k); g.scale(k, k);
  const coat = g.createRadialGradient(-2.6, -3.6, 1, 0, 0, 9.8);
  coat.addColorStop(0, tone(12)); coat.addColorStop(0.7, tone(0)); coat.addColorStop(1, tone(-7));
  g.save(); g.rotate(s.a * 0.3); g.fillStyle = coat; fluff(g, 8.9, 22, 0.5); g.fill(); g.restore();
  paintTopping(g, s, tone);
  // Face
  g.translate(fx * 2.3, fy * 2 + 0.4);
  g.fillStyle = 'rgba(255,120,130,.5)'; oval(g, -5.1, 2.5, 1.5, 1); g.fill(); oval(g, 5.1, 2.5, 1.5, 1); g.fill();
  g.strokeStyle = g.fillStyle = '#33262b'; g.lineWidth = 0.95;
  for (const e of [-3.1, 3.1]) {
    if (happy || (blinking(s) && !run)) {                // Smiling or shut eyes
      const up = happy ? -1.7 : 1;
      g.beginPath(); g.moveTo(e - 1.7, 0); g.quadraticCurveTo(e, up * 1.6, e + 1.7, 0); g.stroke();
      continue;
    }
    const R = run ? 2.75 : 2.45;
    g.fillStyle = '#33262b'; oval(g, e, -0.2, R, R * 1.08); g.fill();
    g.fillStyle = '#fff'; oval(g, e - 0.75 + fx * 0.35, -1.1 + fy * 0.35, 0.98, 0.98); g.fill(); oval(g, e + 0.85, 0.85, 0.45, 0.45); g.fill();
  }
  g.fillStyle = '#33262b'; g.lineWidth = 0.8;
  if (run) { oval(g, 0, 3.7, 0.85, 1.1); g.fill(); }
  else if (eat) { oval(g, 0, 3, 1.2, 0.5 + 0.55 * Math.abs(Math.sin(T * 6))); g.fill(); }
  else { g.beginPath(); g.moveTo(-1.5, 2.6); g.quadraticCurveTo(0, 4.3, 1.5, 2.6); g.stroke(); }
}
function fluff(g, r, n, tuft) {                          // A circle with a soft scalloped edge
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = i / n * TAU, m = a - Math.PI / n;
    if (!i) g.moveTo(r, 0); else g.quadraticCurveTo(Math.cos(m) * (r + tuft * 2), Math.sin(m) * (r + tuft * 2), Math.cos(a) * r, Math.sin(a) * r);
  }
}
// Something small on the head tells the kinds apart: a tuft of hair, a bow, or a sprout.
function paintTopping(g, s, tone) {
  g.save();
  g.translate(0, -8.4);
  if (s.kind === 'orb') {
    g.strokeStyle = tone(-12); g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(-0.6, 1); g.quadraticCurveTo(-1.6, -1.6, -3, -2); g.moveTo(0, 1); g.quadraticCurveTo(0.2, -2.2, -0.4, -3.4); g.moveTo(0.6, 1); g.quadraticCurveTo(1.8, -1.4, 2.9, -1.6); g.stroke();
  } else if (s.kind === 'corner') {
    g.translate(3.6, 1.4); g.rotate(0.4);
    g.fillStyle = '#f07f95';
    for (const e of [-1, 1]) { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(e * 2.2, -3, e * 3.7, -1.6); g.quadraticCurveTo(e * 4, 0.6, e * 3.3, 1.8); g.quadraticCurveTo(e * 1.8, 2, 0, 0); g.fill(); }
    g.fillStyle = '#d85e78'; oval(g, 0, 0, 1.05, 1.05); g.fill();
  } else {
    g.strokeStyle = '#4f8f4a'; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(0, 0.8); g.lineTo(0, -2); g.stroke();
    g.fillStyle = '#7cc46a'; oval(g, -1.9, -2.8, 2.1, 1.1, 0.45); g.fill();
    g.fillStyle = '#93d67e'; oval(g, 1.9, -2.8, 2.1, 1.1, -0.45); g.fill();
  }
  g.restore();
}
function paintNatural(g, s) {
  const k = scaleOf(s);
  // Soft shadow, down and to the right
  g.save();
  g.translate(1.6 * k, 2.8 * k);
  g.strokeStyle = 'rgba(0,0,0,' + pal.shadow * 0.4 + ')';
  legPath(g, s, true); g.lineWidth = 2.8 * k; g.stroke();
  legPath(g, s, false); g.lineWidth = 2 * k; g.stroke();
  g.translate(s.x, s.y); g.rotate(s.a); g.scale(k, k);
  const q = g.createRadialGradient(-6, 0, 2, -6, 0, 12.5);
  q.addColorStop(0, 'rgba(0,0,0,' + pal.shadow * 1.7 + ')'); q.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = q; oval(g, -5, 0, 13, 9.5); g.fill();
  g.restore();
  g.strokeStyle = pal.leg;
  legPath(g, s, false); g.lineWidth = 1.05 * k; g.stroke();
  legPath(g, s, true); g.lineWidth = 1.7 * k; g.stroke();
  g.translate(s.x, s.y); g.rotate(s.a); g.scale(k, k);
  // Feelers
  g.lineWidth = 1.1;
  g.beginPath(); g.moveTo(3, 1.6); g.quadraticCurveTo(6.2, 3, 7, 1.5); g.moveTo(3, -1.6); g.quadraticCurveTo(6.2, -3, 7, -1.5); g.stroke();
  // Abdomen: breathes a little, and carries the accent mark of its kind
  const [long, wide] = BELLY[s.kind], breath = 1 + 0.018 * Math.sin(T * 1.7 + s.hue);
  g.save();
  g.translate(-2.4 - long, 0); g.scale(breath, breath);
  const body = g.createRadialGradient(1.5, -2, 0.5, 0, 0, long * 1.1);
  body.addColorStop(0, pal.body2); body.addColorStop(1, pal.body);
  g.fillStyle = body; oval(g, 0, 0, long, wide); g.fill();
  g.fillStyle = g.strokeStyle = 'hsl(' + s.hue + ' ' + s.sat + '% ' + (pal.dark ? s.lit - 22 : s.lit) + '%)';
  if (s.kind === 'orb') {
    if (!s.mark) { oval(g, 2.2, 0, 1.9, 0.95); g.fill(); oval(g, 0.2, 0, 0.9, 2.5); g.fill(); oval(g, -2.6, 0, 1.6, 0.75); g.fill(); }
    else for (const m of ORB_MARKS[s.mark]) { oval(g, m[0], m[1], m[2], m[2]); g.fill(); }
  } else if (s.kind === 'corner') {
    g.lineWidth = 1.05;
    g.beginPath();
    for (const [x, w] of [[2.6, 2], [0, 2.5], [-2.6, 1.6]]) { g.moveTo(x - 1.3, w); g.lineTo(x, 0); g.lineTo(x - 1.3, -w); }
    g.stroke();
  } else {
    g.lineWidth = 1.25;
    g.beginPath(); g.moveTo(5, 0); g.lineTo(-5.6, 0); g.stroke();
    if (s.mark) { g.lineWidth = 0.7; g.beginPath(); g.moveTo(3.4, 2.2); g.quadraticCurveTo(-1, 3.2, -5, 1.6); g.moveTo(3.4, -2.2); g.quadraticCurveTo(-1, -3.2, -5, -1.6); g.stroke(); }
  }
  g.fillStyle = 'rgba(255,255,255,.2)'; oval(g, 1.6, -wide * 0.46, 1.9, 0.85, 0.2); g.fill();
  g.restore();
  // Head, with two bright eyes
  g.fillStyle = pal.body; oval(g, 0, 0, 4.4, 3.7); g.fill();
  g.fillStyle = pal.body2; oval(g, 0.6, -0.5, 2.4, 1.9); g.fill();
  g.fillStyle = '#fff'; oval(g, 2.7, 1.35, 1.12, 1.12); g.fill(); oval(g, 2.7, -1.35, 1.12, 1.12); g.fill();
  g.fillStyle = '#14181a'; oval(g, 3.05, 1.35, 0.58, 0.58); g.fill(); oval(g, 3.05, -1.35, 0.58, 0.58); g.fill();
}
// The strand that is being laid (or eaten) right now ends at the spider.
function paintStrand(g, s) {
  const t = s.laying.t, u = lerp(t.ua, t.ub, s.laying.k), end = t.at ? threadAt(t, u) : [s.x + s.ox, s.y + s.oy];
  g.beginPath(); g.moveTo(t.a.x, t.a.y); g.quadraticCurveTo(lerp(t.a.x, t.cx, u), lerp(t.a.y, t.cy, u), end[0], end[1]);
  g.strokeStyle = silkInk(t.phase); g.lineWidth = (t.phase === 3 ? 0.75 : 0.95) * THICK * Math.sqrt(unit);
  g.lineCap = 'round';
  g.stroke();
}
function paintBug(g, b) {
  const k = sizeNow(), stuck = b.state !== 'free', off = { ox: 0, oy: 0 }, t = T + b.phase;
  const beat = !stuck ? 1 : b.state === 'stuck' && b.calm < 0.35 ? 1 : 0.1;                    // Full wing beat in flight, short bursts when caught
  const ink = pal.dark ? '#aeb5b4' : '#262b2d';
  if (b.web && b.web.live) waveAt(b.web, b.x, b.y, off);
  g.save();
  if (b.hidden) clipBehind(g, b);
  g.translate(b.x + off.ox, b.y + off.oy);
  g.scale(k, k);
  if (!stuck && BUGS[b.kind].fly) {                      // In the air: the shadow falls well below
    const big = b.kind === 'moth' ? 2.4 : 1;
    g.fillStyle = 'rgba(0,0,0,' + pal.shadow * 0.55 + ')';
    oval(g, 4, 9, 2.1 * big, 1.3 * big); g.fill();
  }
  if (b.wrap < 1) {
    g.save();
    g.globalAlpha = 1 - b.wrap * 0.7;
    g.rotate(b.a);
    if (b.kind === 'gnat') {
      const f = 0.55 + 0.45 * Math.abs(Math.sin(t * 47)) * beat;
      g.fillStyle = pal.light ? 'rgba(90,105,115,.4)' : 'rgba(235,243,245,.5)';
      oval(g, -1.4, 2 * f, 2.5, 1.15 * f, -0.5); g.fill(); oval(g, -1.4, -2 * f, 2.5, 1.15 * f, 0.5); g.fill();
      g.fillStyle = ink; oval(g, -0.6, 0, 2, 0.95); g.fill(); oval(g, 1.6, 0, 1, 0.95); g.fill();
    } else if (b.kind === 'moth') {
      const f = 0.3 + 0.7 * Math.abs(Math.sin(t * 13)) * beat;
      for (const e of [1, -1]) {
        g.save(); g.scale(1, e * f);
        g.fillStyle = pal.light ? '#a08c6f' : '#d9c8a8';
        g.beginPath(); g.moveTo(1.8, 0.6); g.bezierCurveTo(5, 5, 4, 9.5, 0.4, 9.6); g.bezierCurveTo(-1.6, 8, -1.8, 3.4, -0.8, 0.6); g.fill();
        g.fillStyle = pal.light ? '#8b7860' : '#c2ae8c';
        g.beginPath(); g.moveTo(-0.4, 0.6); g.bezierCurveTo(-0.6, 4.6, -3, 7.4, -5.2, 5.8); g.bezierCurveTo(-6, 3.6, -4, 1.2, -2.4, 0.5); g.fill();
        g.fillStyle = '#6f5c46'; oval(g, 1.5, 6, 0.95, 0.95); g.fill();
        g.restore();
      }
      g.fillStyle = g.strokeStyle = pal.light ? '#5d4e3d' : '#8d7a60';
      oval(g, -0.8, 0, 4, 1.25); g.fill();
      g.lineWidth = 0.5; g.beginPath(); g.moveTo(2.8, 0.4); g.quadraticCurveTo(5, 1, 5.6, 2.6); g.moveTo(2.8, -0.4); g.quadraticCurveTo(5, -1, 5.6, -2.6); g.stroke();
    } else if (b.kind === 'beetle') {
      const walk = beat === 1 ? Math.sin(t * 15) : 0;
      g.fillStyle = 'rgba(0,0,0,' + pal.shadow + ')'; oval(g, -0.6, 1.3, 5.6, 4.1); g.fill();
      g.strokeStyle = ink; g.lineWidth = 0.8; g.lineCap = 'round';
      g.beginPath();
      for (const e of [1, -1]) for (let i = 0; i < 3; i++) { const x = 2.4 - i * 2.4; g.moveTo(x, e * 2.4); g.lineTo(x + (1 - i) * 1.4 + walk * (i % 2 ? -1 : 1) * e * 0.9, e * 5.4); }
      g.stroke();
      g.fillStyle = ink; oval(g, 3.9, 0, 1.9, 2); g.fill();
      g.fillStyle = 'hsl(' + (170 + b.phase * 12) + ' 44% ' + (pal.dark ? 46 : 34) + '%)'; oval(g, -0.9, 0, 4.5, 3.5); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(3, 0); g.lineTo(-5.2, 0); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.34)'; oval(g, 0.4, -1.6, 2, 0.65, 0.12); g.fill();
    } else {
      const f = 0.55 + 0.45 * Math.abs(Math.sin(t * 31)) * beat;
      g.fillStyle = 'rgba(255,255,255,.3)'; oval(g, -1, 2.2 * f, 3.2, 1.3 * f, -0.5); g.fill(); oval(g, -1, -2.2 * f, 3.2, 1.3 * f, 0.5); g.fill();
      g.fillStyle = ink; oval(g, 0.9, 0, 2.4, 1.15); g.fill();
      g.fillStyle = 'hsl(64 90% ' + (46 + 30 * glowOf(b)) + '%)'; oval(g, -2.2, 0, 1.7, 1.2); g.fill();
    }
    g.restore();
  }
  if (b.wrap > 0.04) {                                   // Silk bundle, smaller as it is eaten
    const r = (b.kind === 'moth' ? 5.2 : b.kind === 'gnat' ? 3.1 : 4.6) * (0.45 + 0.55 * b.left);
    g.globalAlpha = Math.min(1, b.wrap * 1.2);
    g.rotate(0.5 + b.phase);
    g.fillStyle = pal.light ? '#c9ccca' : '#e6e9e6'; oval(g, 0, 0, r * 1.25, r * 0.82); g.fill();
    g.strokeStyle = 'rgba(70,84,90,.4)'; g.lineWidth = 0.5;
    g.beginPath(); for (let i = -2; i <= 2; i++) { g.moveTo(i * r * 0.4 - r * 0.2, -r * 0.62); g.lineTo(i * r * 0.4 + r * 0.2, r * 0.62); } g.stroke();
  }
  g.restore();
}
function glowOf(b) { const p = 0.5 + 0.5 * Math.sin((T + b.phase) * 1.9); return p * p * (1 - b.wrap); }
// A firefly lights the wall a little and picks out the silk around it.
function paintGlow(g, b) {
  const a = glowOf(b), R = GLOW_R, x = b.x - Math.cos(b.a) * 2.2, y = b.y - Math.sin(b.a) * 2.2, box = [x - R, y - R, x + R, y + R];
  if (a < 0.01) return;
  let q = g.createRadialGradient(x, y, 0, x, y, R);
  for (const [at, k] of [[0, 0.42], [0.12, 0.2], [0.5, 0.055], [1, 0]]) q.addColorStop(at, 'rgba(226,236,112,' + k * a + ')');
  g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
  q = g.createRadialGradient(x, y, 0, x, y, R);
  q.addColorStop(0, 'rgba(252,255,190,' + 0.95 * a + ')'); q.addColorStop(1, 'rgba(252,255,190,0)');
  g.strokeStyle = q; g.lineWidth = 1;
  for (const web of webs) {
    if (!web.built || !meets(web.box, box)) continue;
    silkPath(g, web, box, false, web.live); g.stroke();
    silkPath(g, web, box, true, web.live); g.stroke();
  }
}
function paintSnap(g, n) {
  const t = n.t, k = clamp((T - n.at) / 0.75, 0, 1), e = 1 - (1 - k) * (1 - k), drop = 10 * e;
  g.strokeStyle = silkInk(t.phase, 1 - k * k); g.lineWidth = 0.8;
  g.beginPath();
  if (k <= 0) { g.moveTo(t.a.x, t.a.y); g.quadraticCurveTo(t.cx, t.cy, t.b.x, t.b.y); }
  else for (const p of [t.a, t.b]) {
    const ex = lerp(t.cx, p.x, e * 0.85), ey = lerp(t.cy, p.y, e * 0.85) + drop;
    g.moveTo(p.x, p.y); g.quadraticCurveTo((p.x + ex) / 2 + drop * 0.4, (p.y + ey) / 2 + drop * 0.7, ex, ey);
  }
  g.stroke();
}
function paintGlint(g, n) {
  const p = threadAt(n.d.t, n.d.at), a = Math.sin(clamp((T - n.t) / 1.1, 0, 1) * Math.PI), r = 3.4 * a;
  g.strokeStyle = 'rgba(255,255,255,' + 0.55 * a + ')'; g.lineWidth = 0.6;
  g.beginPath(); g.moveTo(p[0] - r, p[1]); g.lineTo(p[0] + r, p[1]); g.moveTo(p[0], p[1] - r); g.lineTo(p[0], p[1] + r); g.stroke();
}

/* ---------------------------------------------------------------- Frame: everything that moved, as boxes */

let lastActors = new Map();
const around = (o, r) => [o.x - r, o.y - r, o.x + r, o.y + r];
// What is on stage now. An actor with the same key as last frame did not change and is not painted again.
function actors() {
  const list = [], add = (id, z, box, key, paint) => list.push({ id, z, box, key, paint });
  for (const w of webs) if (w.live) add(w, 0, grown(w.box, 8), T, g => paintSilk(g, w, null, true));
  for (const n of snaps) add(n, 0, grown(boxOf(n.t), 16), T >= n.at ? T : 0, g => paintSnap(g, n));
  for (const s of spiders) {
    if (s.laying) { const b = boxOf(s.laying.t); add(s.laying, 1, [Math.min(b[0], s.x - 5), Math.min(b[1], s.y - 5), Math.max(b[2], s.x + 5), Math.max(b[3], s.y + 5)], T, g => paintStrand(g, s)); }
    let key = s.x * 11 + s.y * 13 + s.a * 60 + s.ox * 5 + s.oy * 7 + Math.round(Math.sin(T * 1.7 + s.hue) * 2) + (P.look && blinking(s) ? 977 : 0);
    for (const l of s.legs) key += l.x * 3 + l.y * 5;
    add(s, 3, around(s, 33 * scaleOf(s)), key, g => paintSpider(g, s));
  }
  for (const b of bugs) {
    const glows = b.kind === 'firefly' && b.wrap < 1;
    if (glows) add(b.glow, 2, around(b, GLOW_R + 4), T, g => paintGlow(g, b));
    const rests = b.state === 'stuck' && b.calm > 0.4 && !glows && !b.web.live;
    add(b, 4, around(b, BUGS[b.kind].r * sizeNow()), rests ? 1 : T, g => paintBug(g, b));
  }
  for (const n of glints) { const p = threadAt(n.d.t, n.d.at); add(n, 2, [p[0] - 5, p[1] - 5, p[0] + 5, p[1] + 5], T, g => paintGlint(g, n)); }
  return list.sort((a, b) => a.z - b.z);
}
function draw() {                                        // share.js wraps this while it records and times the clip by the argument frame() passes
  const g = cv.getContext('2d');
  sx = cv.width / W; sy = cv.height / H;                 // CSS px to real backing pixels; W and H may be fractional
  const fresh = g.miterLimit !== SENTINEL;               // Canvas was resized (or never painted)
  let boxes = freshStill();
  const now = actors(), next = new Map();
  for (const a of now) next.set(a.id, a);
  if (fresh || !boxes) boxes = [[0, 0, W, H]];
  else {
    for (const a of now) {
      const was = lastActors.get(a.id);
      if (was && was.key === a.key) continue;
      boxes.push(a.box);
      if (was) boxes.push(was.box);
    }
    for (const [id, was] of lastActors) if (!next.has(id)) boxes.push(was.box);
    boxes = join(boxes);
  }
  for (const box of boxes) {
    const d = devBox(box);
    if (!d) continue;
    g.save();
    clipTo(g, d);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(still, d[0], d[1], d[2], d[3], d[0], d[1], d[2], d[3]);
    g.setTransform(sx, 0, 0, sy, 0, 0);
    const b = [d[0] / sx, d[1] / sy, (d[0] + d[2]) / sx, (d[1] + d[3]) / sy];
    for (const a of now) if (meets(a.box, b)) { g.save(); a.paint(g); g.restore(); }
    g.restore();
  }
  g.miterLimit = SENTINEL;
  lastActors = next;
}
let pausedAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (paused) {
    // Resident wallpaper: no work while paused. An icon, color, or size change still lands in one still frame.
    if (!pausedAt) pausedAt = now;
    lastT = 0;
    if (dirty) { dirty = false; draw(now); }
    return;
  }
  if (pausedAt) {                                        // Webs keep their age while a full-screen window hides them
    for (const w of webs) if (w.built >= 1 && !w.over) w.age += (now - pausedAt) / 1000;
    pausedAt = 0;
  }
  if (P.cap30 && lastT && now - lastT < 31) return;
  const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 1 / 30;
  lastT = now;
  frameN++;
  dirty = false;
  step(dt);
  draw(now);
}

/* ---------------------------------------------------------------- Host bridge */

function resize() {
  const scale = PREVIEW ? 0.45 : Math.min(devicePixelRatio || 1, P.quality);
  const box = cv.getBoundingClientRect();
  W = box.width || innerWidth;
  H = box.height || innerHeight;
  cv.width = Math.round(W * scale);
  cv.height = Math.round(H * scale);
  cv._scale = scale;
  everything = true;
  layout();
}
function drawGhosts() {
  let box = document.getElementById('ghosts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'ghosts';
    document.body.appendChild(box);
  }
  box.innerHTML = icons.map(ic => '<div class="ghost" style="left:' + ic.x + 'px;top:' + ic.y + 'px;width:' + ic.w + 'px;height:' + ic.h + 'px"><i></i><b></b></div>').join('');
}
function clampParam(key, value) {
  const spec = SLIDERS.find(s => s.key === key);
  if (!spec || typeof value !== 'number' || !isFinite(value)) return;
  P[key] = Math.min(spec.max, Math.max(spec.min, value));
}
let warmT = 0, started = false;
// The wallpaper always starts on a clean wall. The settings preview skips ahead, so there is something to look at.
function begin() {
  restart();
  if (PREVIEW) warm(PREVIEW_WARM);
}
function applySettings(v) {
  if (!v) return;
  let again = false, place = false;
  if (typeof v.seed === 'number' && (v.seed | 0) !== seed) { seed = v.seed | 0; again = true; }
  for (let i = 0; i < SLIDERS.length; i++) {
    const key = SLIDERS[i].key;
    if (typeof v[key] !== 'number' || v[key] === P[key]) continue;
    clampParam(key, v[key]);
    dirty = true;
    if (key === 'paper' || key === 'silk') { pal = palette(); everything = true; }
    if (key === 'sigma') place = true;
    if (key === 'look' || key === 'size') { for (const s of spiders) settle(s); everything = true; }
    if (key === 'cursor' || key === 'tear') wantPointer();
    if (PREVIEW && (key === 'spiders' || key === 'pace' || key === 'bugs')) again = true;
  }
  if (place) layout();
  if (!again || !started) return;
  if (!PREVIEW) begin();
  else { clearTimeout(warmT); warmT = setTimeout(begin, 160); }
}
// Ask the host for what the settings need: 0 nothing, 1 the pointer position, 2 also drags on the desktop.
// The host forgets the request when the page changes.
let pointerSent = 0;
function wantPointer() {
  if (!P.cursor) cur.on = false;
  if (!P.tear) band = null;
  const host = WALL && window.chrome && window.chrome.webview, level = P.tear ? 2 : P.cursor ? 1 : 0;
  if (!host || !started || pointerSent === level) return;
  pointerSent = level;
  host.postMessage('pointer|' + level);
}
function startHostedMode() {
  document.body.classList.add('wall');
  if (PREVIEW) document.body.classList.add('preview');
  icons = [];
  layout();
  const handle = m => {
    if (!m) return;
    const k = window.devicePixelRatio || 1;
    if (m.t === 'pointer') { select(!!m.down, m.x / k, m.y / k); pointer(!!m.on, m.x / k, m.y / k); return; }
    if (m.t === 'pause') { paused = PREVIEW ? false : !!m.v; band = null; dirty = true; return; }
    if (m.t === 'settings') { applySettings(m.v || {}); return; }
    if (m.t === 'reset') { applySettings(Object.assign({ seed: seed }, DEFAULTS, m.v || {})); return; }
    if (m.t !== 'icons') return;
    iconsShown = !!m.vis;
    icons = m.vis ? m.r.map(([l, t, r, b]) => ({ x: l / k, y: t / k, w: (r - l) / k, h: (b - t) / k })) : [];
    if (PREVIEW) drawGhosts();
    layout();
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
// Standalone page (no flags): sample icons. ?warm=600 skips ahead ten minutes, ?hour=22 sets the time of day for bugs.
function startStandalone() {
  document.body.classList.add('preview');
  const put = (c, r) => icons.push({ x: GRID_X0 + 8 + c * CELL_W, y: GRID_Y0 + 8 + r * CELL_H, w: CELL_W, h: 92 });
  for (let i = 0; i < 6; i++) put(0, i);
  for (let i = 0; i < 3; i++) put(1, i);
  for (let i = 0; i < 4; i++) put(5 + (i % 2), 3 + (i >> 1));
  drawGhosts();
  started = true;
  if (QS.has('seed')) seed = +QS.get('seed') | 0;
  layout();
  restart();
  if (QS.has('warm')) warm(+QS.get('warm'));
}

let resizeT = 0;
addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(resize, 80);
});
if (!WALL && !PREVIEW) {                                 // The plain browser page has a pointer of its own. ?tear=1 turns on tearing and draws a stand-in rectangle.
  if (QS.has('tear')) P.tear = 1;
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;display:none;pointer-events:none;background:rgba(0,120,215,.25);border:1px solid rgba(0,120,215,.9)';
  document.body.appendChild(el);
  const on = ev => {
    select((ev.buttons & 1) === 1, ev.clientX, ev.clientY);
    pointer(true, ev.clientX, ev.clientY);
    el.style.display = band ? 'block' : 'none';
    if (band) { const b = bandBox(); Object.assign(el.style, { left: b[0] + 'px', top: b[1] + 'px', width: b[2] - b[0] + 'px', height: b[3] - b[1] + 'px' }); }
  };
  for (const t of ['pointerdown', 'pointermove', 'pointerup']) addEventListener(t, on);
  document.addEventListener('pointerleave', () => pointer(false));
}
pal = palette();
restart();
resize();
if (WALL || PREVIEW) startHostedMode(); else startStandalone();
requestAnimationFrame(frame);
