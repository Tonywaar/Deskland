'use strict';

/* Deskland · Doodle Art.
   A packed crowd of original kawaii line characters in the style of hand-drawn doodle sheets:
   thick even outlines, white fills, cute faces, inner hatching, swirls and spots, confetti in the gaps.
   Light: black ink on white. Dark (?dark=1): pale ink on black. One accent color tints the marked fills.
   ?set=monsters swaps in the Doodle Monsters characters from doodle-monsters.js and a rougher confetti mix.
   The crowd packs every gap, overlapping like a sticker pile, and stays clear of the icons by `sigma`.

   Rendering (resident wallpaper, 30 fps on integrated graphics):
   - The whole crowd is painted once when the layout, size, or tint changes. Nothing is redrawn by default.
   - Paper and confetti live in a static back layer, so a small area can be repainted on its own.
   - Animation is local. An eye area repaints when a character blinks or glances, and one character
     at a time hops in place. The motion setting makes these more or less frequent; at 0 nothing is drawn per frame. Each repaint clips to its area and redraws only the characters that touch it, back to front.
   - When icons move, the new crowd cross-fades in over the old picture. */

const QS = new URLSearchParams(location.search);
const WALL = QS.has('wallpaper');
const PREVIEW = QS.has('preview');
const DARK = QS.has('dark');
const MONSTERS = QS.get('set') === 'monsters';
const P = { sigma: 72, size: 1, color: 1, accent: DARK ? 0xde6254 : 0xde3421, opacity: 1, motion: 1, quality: 2, cap30: true };   // Keep public defaults equal to themes.json
const DEFAULTS = Object.assign({}, P);
const SLIDERS = [
  { key: 'sigma', min: 24, max: 160 },
  { key: 'size', min: 0.7, max: 1.6 },
  { key: 'color', min: 0, max: 1 },      // Choice: 0 line art only, 1 color fills
  { key: 'accent', min: 0, max: 0xffffff },   // Accent color as one 0xRRGGBB number, so it travels like every other setting
  { key: 'opacity', min: 0.2, max: 1 },  // Whole drawing blended toward the paper, 1 full strength
  { key: 'motion', min: 0, max: 2 },      // How often characters blink, glance, and hop: 0 still, 1 normal, 2 twice as often
];
// Same desktop grid as the other themes. share.js reads these only for the offline demo clip.
const CELL_W = 76, CELL_H = 100, GRID_X0 = 4, GRID_Y0 = 6, TASKBAR = 48;

const TAU = Math.PI * 2;
const BASE = 190;            // CSS px of the 256-unit character box at size 1
const BODY = 86 / 256;       // Body radius as a share of the box (used for packing and the icon gap)
const PACK = 0.9;            // Neighbours may touch and overlap a little: centre distance >= (r1 + r2) * PACK
const GROW = 1.5;            // A character may grow up to this much to fill the room around it
const LW = 7, LD = 5.2;      // Outline and detail line widths, in box units: one chunky marker weight, details a little lighter
const FADE_S = 0.7;          // Cross-fade after an icon move, seconds
const HOP_EVERY = 2.4, HOP_LEN = 1.3;
const SENTINEL = 9.5;        // Set on the context after a full paint; a canvas resize resets it, so the next draw repaints in full
const LOOKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-0.8, 0.6], [0.8, 0.6], [0, 0]];

const cv = document.getElementById('art');
let W = 800, H = 600, sx = 1, sy = 1;
let icons = [];
let crowd = [];              // Characters, back to front
let poses = [];
let bits = [];               // Confetti on the back layer
let seed = (Math.random() * 1e6) | 0;
let layoutVer = 0, paintedVer = -1;
let back = null, backKey = '';
let fade = null;
let pal = palette();
let paused = false;
let dirty = true;            // Paused: redraw once only when something changed
let animMs = 0;
let lastT = 0;
let frameN = 0;              // share.js counts frames while it waits for the picture to settle

function hash(x, y, k) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((seed + k) | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Blend two #rrggbb colors: k = 1 gives a, k = 0 gives b.
function mix(a, b, k) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const ch = s => Math.round(((x >> s) & 255) * k + ((y >> s) & 255) * (1 - k));
  return 'rgb(' + ch(16) + ' ' + ch(8) + ' ' + ch(0) + ')';
}
function palette() {
  const paper = DARK ? '#141414' : '#ffffff';
  // Opacity blends every color toward the paper instead of using alpha, so overlapping strokes show no darker seams.
  const fade = c => (P.opacity >= 1 ? c : mix(c, paper, P.opacity));
  return {
    ink: fade(DARK ? '#f3f1ea' : '#1a1a1a'),
    paper,
    // Color fills off: every accent fill becomes paper, which leaves pure line art.
    accent: P.color ? fade('#' + ((P.accent | 0) & 0xffffff).toString(16).padStart(6, '0')) : paper,
    // Mouths, sockets and other holes stay dark in both modes; teeth and marks on them use onHole.
    hole: fade(DARK ? '#050505' : '#1a1a1a'),
    onHole: fade(DARK ? '#f3f1ea' : '#ffffff'),
  };
}

/* ---------------------------------------------------------------- Pen helpers (box units) */

function circ(g, x, y, r) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
function ell(g, x, y, rx, ry, rot) {
  rot = rot || 0;
  g.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot));
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
}
function rrect(g, x, y, w, h, r) {
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function fillOf(f) { return f === 1 ? pal.accent : f === 2 ? pal.ink : pal.paper; }
// Fill the current path (0 paper, 1 accent, 2 ink), then outline it.
function shape(g, f, w) {
  g.fillStyle = fillOf(f || 0); g.fill();
  g.strokeStyle = pal.ink; g.lineWidth = w || LW; g.stroke();
}
function stroke(g, w) { g.strokeStyle = pal.ink; g.lineWidth = w || LD; g.stroke(); }
// Overlapping parts with one clean outer outline: fat stroke of every part, then the fill hides the inner seams.
function merge(g, f, w, build) {
  g.beginPath(); build();
  g.strokeStyle = pal.ink; g.lineWidth = (w || LW) * 2; g.stroke();
  g.fillStyle = fillOf(f || 0); g.fill();
}
// A limb, stalk, or tail: an outlined tube. Draw it before the body so the body hides its root.
function tube(g, w, build) {
  g.beginPath(); build();
  g.strokeStyle = pal.ink; g.lineWidth = w; g.stroke();
  g.strokeStyle = pal.paper; g.lineWidth = w - LD * 2; g.stroke();
}
function dot(g, x, y, r, f) { g.beginPath(); circ(g, x, y, r); g.fillStyle = fillOf(f === undefined ? 2 : f); g.fill(); }
function swirl(g, x, y, r, turns, w) {
  g.beginPath();
  const n = Math.ceil(36 * turns);
  for (let i = 0; i <= n; i++) {
    const a = i / n * turns * TAU, rr = r * i / n;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
  }
  stroke(g, w || LD);
}
function heartPath(g, x, y, s) {
  g.moveTo(x, y + s * 0.9);
  g.bezierCurveTo(x - s * 1.4, y - s * 0.1, x - s * 0.6, y - s * 1.25, x, y - s * 0.4);
  g.bezierCurveTo(x + s * 0.6, y - s * 1.25, x + s * 1.4, y - s * 0.1, x, y + s * 0.9);
  g.closePath();
}

/* ---------------------------------------------------------------- Faces */

// Solid kawaii eye with two highlights. Blink: a soft closed curve.
function eyeShine(g, x, y, r, blink) {
  if (blink) { g.beginPath(); g.moveTo(x - r, y); g.quadraticCurveTo(x, y + r * 0.8, x + r, y); stroke(g, LD * 1.1); return; }
  g.beginPath(); ell(g, x, y, r * 0.82, r); g.fillStyle = pal.ink; g.fill();
  dot(g, x + r * 0.28, y - r * 0.38, r * 0.3, 0);
  dot(g, x - r * 0.3, y + r * 0.4, r * 0.13, 0);
}
function eyeDot(g, x, y, r, blink) {
  if (blink) { g.beginPath(); g.moveTo(x - r * 1.2, y); g.lineTo(x + r * 1.2, y); stroke(g, LD); return; }
  dot(g, x, y, r);
  dot(g, x + r * 0.35, y - r * 0.35, r * 0.28, 0);
}
// An eye with a white and a pupil that glances (lk is -1..1 in x and y).
function eyeRound(g, x, y, r, blink, lk) {
  if (blink) { g.beginPath(); g.moveTo(x - r, y); g.quadraticCurveTo(x, y + r * 0.7, x + r, y); stroke(g, LD * 1.1); return; }
  g.beginPath(); circ(g, x, y, r); shape(g, 0, LD);
  const px = x + lk[0] * r * 0.38, py = y + lk[1] * r * 0.32;
  dot(g, px, py, r * 0.5);
  dot(g, px + r * 0.18, py - r * 0.2, r * 0.15, 0);
}
function eyeHappy(g, x, y, w) {
  g.beginPath(); g.moveTo(x - w, y + w * 0.35); g.quadraticCurveTo(x, y - w * 0.9, x + w, y + w * 0.35); stroke(g, LD * 1.15);
}
function eyeSleepy(g, x, y, w, blink) {
  g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y); stroke(g, LD * 1.1);
  if (!blink) { g.beginPath(); g.arc(x, y, w * 0.55, 0, Math.PI); g.closePath(); g.fillStyle = pal.ink; g.fill(); }
}
function brow(g, x, y, w, tilt) { g.beginPath(); g.moveTo(x - w, y - tilt * w); g.lineTo(x + w, y + tilt * w); stroke(g, LD * 1.2); }
function mouthCat(g, x, y, s) {
  g.beginPath(); g.moveTo(x - s * 2, y);
  g.quadraticCurveTo(x - s, y + s * 1.4, x, y); g.quadraticCurveTo(x + s, y + s * 1.4, x + s * 2, y);
  stroke(g, LD);
}
function mouthSmile(g, x, y, w, d) { g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y + d, x + w, y); stroke(g, LD); }
function mouthOpen(g, x, y, w, h, tongue) {
  const path = () => { g.moveTo(x - w, y); g.quadraticCurveTo(x, y + h * 2, x + w, y); g.closePath(); };
  g.beginPath(); path(); g.fillStyle = pal.ink; g.fill();
  if (tongue) {
    g.save(); g.beginPath(); path(); g.clip();
    g.beginPath(); ell(g, x, y + h * 1.3, w * 0.62, h * 0.62); g.fillStyle = pal.accent; g.fill();
    g.restore();
  }
  g.beginPath(); path(); stroke(g, LD);
}
function teeth(g, x, y, w, h, n) {
  g.beginPath(); rrect(g, x - w, y, w * 2, h, Math.min(6, h / 2)); shape(g, 0, LD);
  g.beginPath();
  for (let i = 1; i < n; i++) { const tx = x - w + (w * 2 * i) / n; g.moveTo(tx, y); g.lineTo(tx, y + h); }
  stroke(g, LD * 0.7);
}
function blush(g, x, y) {
  g.beginPath();
  for (let i = -1; i <= 1; i++) { g.moveTo(x + i * 6 - 3, y + 4); g.lineTo(x + i * 6 + 3, y - 4); }
  stroke(g, LD * 0.75);
}
function cheek(g, x, y) { g.beginPath(); ell(g, x, y, 11, 6.5); g.fillStyle = pal.accent; g.fill(); }
function hand(g, x, y, s, ang) {
  g.save(); g.translate(x, y); g.rotate(ang);
  merge(g, 0, LD * 1.2, () => {
    ell(g, 0, 0, s, s * 0.82);
    circ(g, -s * 0.55, -s * 0.78, s * 0.36); circ(g, 0, -s * 0.98, s * 0.36);
    circ(g, s * 0.55, -s * 0.78, s * 0.34); circ(g, s * 0.98, s * 0.05, s * 0.34);
  });
  g.restore();
}

/* ---------------------------------------------------------------- Characters
   Each one is drawn in a 256-unit box centred on (0, 0) and stays inside ±124.
   blink: eyes can blink. look: eyes have whites and glance around. eyes: eye area [x0, y0, x1, y1] for local repaints. */

const CUTE = [
  { name: 'ghost', blink: true, eyes: [-42, -26, 42, 8], draw(g, b) {
    tube(g, 16, () => { g.moveTo(60, 14); g.quadraticCurveTo(84, 8, 92, -14); });
    hand(g, 96, -22, 13, 0.4);
    g.beginPath();
    g.moveTo(-70, 72); g.lineTo(-70, -12); g.arc(0, -12, 70, Math.PI, 0); g.lineTo(70, 72);
    g.quadraticCurveTo(52, 94, 35, 72); g.quadraticCurveTo(17, 94, 0, 72);
    g.quadraticCurveTo(-17, 94, -35, 72); g.quadraticCurveTo(-52, 94, -70, 72); g.closePath();
    shape(g);
    eyeShine(g, -24, -8, 15, b); eyeShine(g, 24, -8, 15, b);
    blush(g, -46, 14); blush(g, 46, 14);
    mouthOpen(g, 0, 18, 12, 9, true);
  } },
  { name: 'bean', draw(g) {
    g.beginPath(); g.moveTo(0, -56); g.quadraticCurveTo(-6, -84, 6, -100); stroke(g, LD * 1.3);
    g.beginPath(); ell(g, -18, -96, 20, 10, -0.5); shape(g, 1, LD);
    g.beginPath(); ell(g, 26, -102, 22, 11, 0.45); shape(g, 0, LD);
    g.beginPath(); g.moveTo(10, -98); g.lineTo(42, -106); stroke(g, LD * 0.7);
    g.beginPath();
    g.moveTo(-82, 2); g.bezierCurveTo(-82, -58, -22, -74, 0, -56); g.bezierCurveTo(22, -74, 84, -58, 84, 2);
    g.bezierCurveTo(84, 62, 22, 74, 0, 68); g.bezierCurveTo(-22, 74, -82, 62, -82, 2); g.closePath();
    shape(g);
    g.beginPath(); g.moveTo(-64, -18); g.quadraticCurveTo(-60, -38, -42, -46); stroke(g, LD * 0.8);
    eyeHappy(g, -28, -4, 13); eyeHappy(g, 28, -4, 13);
    cheek(g, -50, 18); cheek(g, 50, 18);
    mouthCat(g, 0, 16, 6);
  } },
  { name: 'capsule', blink: true, eyes: [-36, -58, 36, -24], draw(g, b) {
    g.save(); g.rotate(0.1);
    const pill = () => rrect(g, -50, -94, 100, 188, 50);
    const lower = () => { g.moveTo(-60, 20); g.quadraticCurveTo(0, 36, 60, 20); g.lineTo(60, 110); g.lineTo(-60, 110); g.closePath(); };
    g.beginPath(); pill(); g.fillStyle = pal.paper; g.fill();
    g.save();
    g.beginPath(); pill(); g.clip();
    g.beginPath(); lower(); g.clip();
    g.fillStyle = pal.accent; g.fillRect(-60, 10, 120, 100);
    g.beginPath();
    for (let x = -110; x <= 60; x += 13) { g.moveTo(x, 110); g.lineTo(x + 60, 10); }
    stroke(g, LD * 0.7);
    g.restore();
    g.beginPath(); g.moveTo(-60, 20); g.quadraticCurveTo(0, 36, 60, 20); stroke(g, LD);
    g.beginPath(); pill(); stroke(g, LW);
    brow(g, -20, -54, 10, -0.25); brow(g, 20, -54, 10, 0.25);
    eyeDot(g, -20, -36, 8, b); eyeDot(g, 20, -36, 8, b);
    teeth(g, 0, -14, 28, 16, 5);
    blush(g, -36, -18); blush(g, 36, -18);
    g.restore();
  } },
  { name: 'box', blink: true, look: true, eyes: [-50, -32, 40, 14], draw(g, b, lk) {
    g.beginPath(); ell(g, -40, 80, 20, 10); shape(g, 0, LD);
    g.beginPath(); ell(g, 40, 80, 20, 10); shape(g, 0, LD);
    g.beginPath(); rrect(g, -80, -72, 160, 150, 24); shape(g);
    g.beginPath(); g.moveTo(-80, -42); g.lineTo(80, -42); stroke(g, LD);
    g.beginPath(); for (let x = -60; x <= 60; x += 20) { g.moveTo(x - 3, -50); g.lineTo(x + 3, -34); } stroke(g, LD * 0.8);
    eyeRound(g, -26, -8, 20, b, lk); eyeDot(g, 28, -6, 8, b);
    mouthSmile(g, 0, 30, 22, 14);
    g.beginPath(); g.moveTo(-4, 36); g.lineTo(-4, 54); g.quadraticCurveTo(6, 66, 16, 54); g.lineTo(16, 35); shape(g, 1, LD);
    g.beginPath(); g.moveTo(6, 40); g.lineTo(6, 54); stroke(g, LD * 0.6);
    blush(g, -54, 30);
  } },
  { name: 'fluff', blink: true, eyes: [-42, -8, 42, 8], draw(g, b) {
    merge(g, 0, LW, () => {
      circ(g, 0, 0, 66);
      for (let i = 0; i < 11; i++) { const a = i / 11 * TAU; circ(g, Math.cos(a) * 66, Math.sin(a) * 66, 25); }
    });
    g.beginPath(); g.moveTo(-2, -90); g.bezierCurveTo(-22, -112, 18, -124, 12, -104); g.bezierCurveTo(8, -94, -6, -100, 2, -110); stroke(g, LD);
    eyeSleepy(g, -24, -4, 15, b); eyeSleepy(g, 24, -4, 15, b);
    mouthSmile(g, 0, 22, 10, 9);
    for (const p of [[-46, 14], [-40, 24], [-52, 25], [46, 14], [40, 24], [52, 25]]) dot(g, p[0], p[1], 2.8);
  } },
  { name: 'kitty', draw(g) {
    tube(g, 20, () => { g.moveTo(66, 44); g.bezierCurveTo(112, 40, 112, -14, 90, -22); });
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(s * 72, -24); g.lineTo(s * 62, -96); g.lineTo(s * 16, -62); g.closePath(); shape(g);
      g.beginPath(); g.moveTo(s * 58, -42); g.lineTo(s * 57, -78); g.lineTo(s * 32, -60); g.closePath(); g.fillStyle = pal.accent; g.fill();
    }
    g.beginPath(); ell(g, 0, 10, 88, 70); shape(g);
    g.beginPath(); g.moveTo(-12, -54); g.lineTo(-10, -40); g.moveTo(0, -57); g.lineTo(0, -42); g.moveTo(12, -54); g.lineTo(10, -40); stroke(g, LD);
    g.beginPath(); g.moveTo(-42, -10); g.lineTo(-26, -2); g.lineTo(-42, 6); g.moveTo(42, -10); g.lineTo(26, -2); g.lineTo(42, 6); stroke(g, LD * 1.15);
    g.beginPath(); ell(g, 0, 11, 5, 3.5); g.fillStyle = pal.accent; g.fill();
    mouthCat(g, 0, 17, 7);
    g.beginPath();
    for (const s of [-1, 1]) for (const dy of [-6, 4, 14]) { g.moveTo(s * 50, 18 + dy * 0.3); g.lineTo(s * 100, 12 + dy); }
    stroke(g, LD * 0.7);
    for (const s of [-1, 1]) {
      g.beginPath(); ell(g, s * 32, 76, 18, 10); shape(g, 0, LD);
      g.beginPath(); g.moveTo(s * 32 - 6, 70); g.lineTo(s * 32 - 6, 78); g.moveTo(s * 32 + 6, 70); g.lineTo(s * 32 + 6, 78); stroke(g, LD * 0.6);
    }
  } },
  { name: 'cyclops', blink: true, look: true, eyes: [-48, -62, 48, 30], draw(g, b, lk) {
    g.beginPath(); g.moveTo(0, -76); g.quadraticCurveTo(14, -98, -2, -108); stroke(g, LD * 1.2);
    g.beginPath(); circ(g, -2, -114, 10); shape(g, 1, LD);
    const bodyP = () => circ(g, 0, 0, 82);
    g.beginPath(); bodyP(); g.fillStyle = pal.paper; g.fill();
    g.save(); g.beginPath(); bodyP(); g.clip();
    g.fillStyle = pal.accent; g.fillRect(-90, 46, 180, 16);
    g.beginPath(); g.moveTo(-90, 46); g.lineTo(90, 46); g.moveTo(-90, 62); g.lineTo(90, 62); stroke(g, LD);
    g.restore();
    g.beginPath(); bodyP(); stroke(g, LW);
    const ey = -16, er = 32;
    g.beginPath();
    if (b) {
      g.moveTo(-er, ey); g.quadraticCurveTo(0, ey + 22, er, ey); stroke(g, LD * 1.3);
      g.beginPath();
      for (const a of [-0.5, 0, 0.5]) { const x = Math.sin(a) * er * 0.8; g.moveTo(x, ey + 10); g.lineTo(x * 1.25, ey + 22); }
      stroke(g, LD);
    } else {
      eyeRound(g, 0, ey, er, false, lk);
      g.beginPath();
      for (const a of [-2.4, -1.95, -1.57, -1.2, -0.75]) {
        g.moveTo(Math.cos(a) * (er + 3), ey + Math.sin(a) * (er + 3));
        g.lineTo(Math.cos(a) * (er + 12), ey + Math.sin(a) * (er + 12));
      }
      stroke(g, LD);
    }
    g.beginPath(); rrect(g, -10, 32, 8, 9, 2); rrect(g, 2, 32, 8, 9, 2); shape(g, 0, LD * 0.8);
    mouthSmile(g, 0, 28, 18, 10);
    blush(g, -52, 22); blush(g, 52, 22);
  } },
  { name: 'squid', blink: true, eyes: [-42, -24, 42, 10], draw(g, b) {
    for (let i = -2; i <= 2; i++) {
      const x = i * 26, d = i < 0 ? -1 : 1;
      tube(g, 22, () => {
        g.moveTo(x, 20); g.bezierCurveTo(x + d * 6, 60, x - d * 14, 78, x + d * 4, 96);
        g.quadraticCurveTo(x + d * 10, 112, x + d * 20, 100);
      });
    }
    g.beginPath(); g.moveTo(-82, 40); g.bezierCurveTo(-88, -96, 88, -96, 82, 40); g.quadraticCurveTo(0, 58, -82, 40); g.closePath(); shape(g);
    for (const s of [[-34, -36, 9], [8, -48, 7], [40, -30, 8], [-56, -4, 6]]) { g.beginPath(); circ(g, s[0], s[1], s[2]); shape(g, 1, LD * 0.8); }
    eyeShine(g, -26, -4, 14, b); eyeShine(g, 26, -4, 14, b);
    blush(g, -52, 16); blush(g, 52, 16);
    mouthCat(g, 0, 18, 5);
  } },
  { name: 'imp', blink: true, eyes: [-44, -44, 44, 2], draw(g, b) {
    tube(g, 14, () => { g.moveTo(60, 50); g.bezierCurveTo(104, 60, 112, 20, 96, 4); });
    g.beginPath(); g.moveTo(98, 8); g.lineTo(82, -8); g.lineTo(108, -14); g.closePath(); shape(g, 1, LD);
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(s * 62, -46); g.quadraticCurveTo(s * 80, -92, s * 48, -112); g.quadraticCurveTo(s * 52, -80, s * 26, -66); g.closePath();
      shape(g, 1, LD * 1.2);
    }
    g.beginPath(); ell(g, 0, 8, 82, 76); shape(g);
    brow(g, -26, -32, 15, 0.45); brow(g, 26, -32, 15, -0.45);
    eyeDot(g, -26, -12, 10, b); eyeDot(g, 26, -12, 10, b);
    const m = () => { g.moveTo(-42, 18); g.quadraticCurveTo(0, 66, 42, 18); g.closePath(); };
    g.beginPath(); m(); g.fillStyle = pal.ink; g.fill();
    g.beginPath(); g.moveTo(-28, 20); g.lineTo(-21, 36); g.lineTo(-14, 21); g.moveTo(14, 21); g.lineTo(21, 36); g.lineTo(28, 20); g.fillStyle = pal.paper; g.fill();
    g.beginPath(); m(); stroke(g, LD);
    for (const p of [[-56, 22], [-62, 32], [-50, 34]]) dot(g, p[0], p[1], 2.6);
  } },
  { name: 'chick', draw(g) {
    g.beginPath();
    for (const s of [-1, 1]) {
      g.moveTo(s * 24, 72); g.lineTo(s * 24, 90);
      g.moveTo(s * 24, 90); g.lineTo(s * 13, 99); g.moveTo(s * 24, 90); g.lineTo(s * 24, 101); g.moveTo(s * 24, 90); g.lineTo(s * 35, 99);
    }
    stroke(g, LD * 1.1);
    g.beginPath(); circ(g, 0, 4, 76); shape(g);
    g.beginPath();
    g.moveTo(-4, -70); g.quadraticCurveTo(-16, -96, -28, -98);
    g.moveTo(0, -71); g.quadraticCurveTo(4, -100, -2, -110);
    g.moveTo(4, -70); g.quadraticCurveTo(18, -94, 30, -94);
    stroke(g, LD * 1.2);
    g.beginPath(); ell(g, 66, 16, 20, 30, 0.5); shape(g, 0, LD * 1.2);
    g.beginPath(); g.moveTo(58, 6); g.quadraticCurveTo(66, 18, 64, 34); g.moveTo(70, 0); g.quadraticCurveTo(76, 14, 74, 28); stroke(g, LD * 0.7);
    eyeHappy(g, -26, -12, 11); eyeHappy(g, 26, -12, 11);
    g.beginPath(); g.moveTo(-11, 4); g.lineTo(11, 4); g.lineTo(0, 20); g.closePath(); shape(g, 1, LD);
    cheek(g, -46, 12); cheek(g, 46, 12);
    g.beginPath(); for (const x of [-24, 0, 24]) { g.moveTo(x - 10, 46); g.quadraticCurveTo(x, 56, x + 10, 46); } stroke(g, LD * 0.8);
  } },
  { name: 'bot', blink: true, look: true, eyes: [-46, -42, 46, 2], draw(g, b, lk) {
    g.beginPath(); g.moveTo(0, -70); g.lineTo(-9, -78); g.lineTo(9, -87); g.lineTo(-9, -96); g.lineTo(0, -102); stroke(g, LD);
    g.beginPath(); circ(g, 0, -110, 9); shape(g, 1, LD);
    g.beginPath(); rrect(g, -92, -22, 18, 40, 6); shape(g, 0, LD);
    g.beginPath(); rrect(g, 74, -22, 18, 40, 6); shape(g, 0, LD);
    g.beginPath(); rrect(g, -80, -72, 160, 144, 26); shape(g);
    g.beginPath(); rrect(g, -60, -54, 120, 70, 16); shape(g, 0, LD);
    for (const s of [-1, 1]) {
      const x = s * 24 + lk[0] * 5, y = -20 + lk[1] * 4;
      if (b) { g.beginPath(); g.moveTo(x - 10, y); g.lineTo(x + 10, y); stroke(g, LD * 1.2); }
      else { g.beginPath(); rrect(g, x - 8, y - 12, 16, 24, 6); g.fillStyle = pal.ink; g.fill(); dot(g, x + 2, y - 6, 3, 0); }
    }
    blush(g, -42, 4); blush(g, 42, 4);
    g.beginPath(); rrect(g, -30, 32, 60, 20, 5); shape(g, 0, LD);
    g.beginPath(); for (const x of [-15, 0, 15]) { g.moveTo(x, 32); g.lineTo(x, 52); } g.moveTo(-30, 42); g.lineTo(30, 42); stroke(g, LD * 0.7);
    for (const p of [[-62, 42], [62, 42], [-62, 56], [62, 56]]) { g.beginPath(); circ(g, p[0], p[1], 4.5); shape(g, p[1] > 50 ? 1 : 0, LD * 0.6); }
  } },
  { name: 'pot', blink: true, eyes: [-38, 2, 38, 20], draw(g, b) {
    g.beginPath();
    g.moveTo(0, -40); g.quadraticCurveTo(-4, -66, 2, -88);
    g.moveTo(-2, -56); g.quadraticCurveTo(-18, -62, -28, -74);
    g.moveTo(0, -64); g.quadraticCurveTo(18, -70, 30, -82);
    stroke(g, LD * 1.2);
    g.beginPath(); ell(g, -40, -84, 26, 12, -0.6); shape(g, 0, LD);
    g.beginPath(); g.moveTo(-58, -70); g.lineTo(-24, -96); stroke(g, LD * 0.6);
    g.beginPath(); ell(g, 42, -92, 26, 12, 0.55); shape(g, 1, LD);
    g.beginPath(); g.moveTo(22, -80); g.lineTo(62, -104); stroke(g, LD * 0.6);
    merge(g, 0, LD, () => { for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - Math.PI / 2; circ(g, 2 + Math.cos(a) * 11, -98 + Math.sin(a) * 11, 9); } });
    dot(g, 2, -98, 7, 1);
    g.beginPath(); g.moveTo(-62, -30); g.lineTo(62, -30); g.lineTo(48, 86); g.quadraticCurveTo(0, 94, -48, 86); g.closePath(); shape(g);
    g.beginPath(); rrect(g, -74, -46, 148, 30, 12); shape(g);
    g.beginPath(); g.moveTo(-48, 64); for (let i = 0; i < 8; i++) g.lineTo(-48 + (i + 1) * 12, i % 2 ? 64 : 74); stroke(g, LD * 0.8);
    eyeSleepy(g, -22, 10, 13, b); eyeSleepy(g, 22, 10, 13, b);
    dot(g, 0, 34, 7);
    cheek(g, -40, 28); cheek(g, 40, 28);
  } },
  { name: 'snail', blink: true, look: true, eyes: [-90, -90, -16, -44], draw(g, b, lk) {
    tube(g, 12, () => { g.moveTo(-62, -10); g.lineTo(-72, -62); });
    tube(g, 12, () => { g.moveTo(-42, -12); g.lineTo(-36, -66); });
    merge(g, 0, LW, () => { rrect(g, -96, 34, 194, 44, 22); ell(g, -54, 10, 36, 40); });
    g.beginPath(); circ(g, 24, -6, 60); shape(g);
    swirl(g, 24, -6, 48, 2.4, LD * 1.1);
    for (const p of [[62, -38], [70, 14], [40, 44]]) dot(g, p[0], p[1], 5, 1);
    eyeRound(g, -72, -66, 11, b, lk); eyeRound(g, -36, -70, 11, b, lk);
    mouthSmile(g, -60, 24, 10, 9);
    blush(g, -80, 12);
    g.beginPath(); for (const x of [-10, 20, 50, 80]) { g.moveTo(x, 62); g.lineTo(x + 8, 62); } stroke(g, LD * 0.7);
  } },
  { name: 'berry', blink: true, eyes: [-38, -24, 38, 8], draw(g, b) {
    g.beginPath();
    g.moveTo(0, 86); g.bezierCurveTo(-70, 62, -92, -6, -70, -38); g.bezierCurveTo(-50, -66, 50, -66, 70, -38);
    g.bezierCurveTo(92, -6, 70, 62, 0, 86); g.closePath();
    shape(g, 1);
    g.beginPath();
    for (const p of [[-52, 24], [-30, 50], [0, 66], [30, 50], [52, 24], [-62, -8], [62, -8], [0, 44]]) {
      g.moveTo(p[0], p[1] - 4); g.quadraticCurveTo(p[0] + 4, p[1] + 2, p[0], p[1] + 4); g.quadraticCurveTo(p[0] - 4, p[1] + 2, p[0], p[1] - 4);
    }
    g.fillStyle = pal.ink; g.fill();
    merge(g, 0, LD * 1.1, () => {
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.55; ell(g, Math.cos(a) * 24, -60 + Math.sin(a) * 20, 18, 8, a); }
    });
    g.beginPath(); g.moveTo(0, -76); g.quadraticCurveTo(4, -92, -6, -102); stroke(g, LD * 1.3);
    eyeShine(g, -24, -8, 13, b); eyeShine(g, 24, -8, 13, b);
    mouthOpen(g, 0, 16, 11, 8, false);
  } },
  { name: 'star', blink: true, eyes: [-34, -18, 34, 8], draw(g, b) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 46 : 96;
      const x = Math.cos(a) * r, y = Math.sin(a) * r + 8;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath(); shape(g);
    g.beginPath();
    for (const p of [[72, -66], [-74, -62]]) { g.moveTo(p[0] - 9, p[1]); g.lineTo(p[0] + 9, p[1]); g.moveTo(p[0], p[1] - 9); g.lineTo(p[0], p[1] + 9); }
    stroke(g, LD);
    eyeShine(g, -20, -4, 11, b); eyeShine(g, 20, -4, 11, b);
    mouthOpen(g, 0, 14, 9, 7, true);
    blush(g, -36, 14); blush(g, 36, 14);
  } },
  { name: 'cloud', draw(g) {
    for (const p of [[-32, 86], [8, 100], [42, 84]]) {
      g.beginPath(); g.moveTo(p[0], p[1] - 14); g.quadraticCurveTo(p[0] + 10, p[1], p[0], p[1] + 8); g.quadraticCurveTo(p[0] - 10, p[1], p[0], p[1] - 14);
      shape(g, 1, LD);
    }
    merge(g, 0, LW, () => { circ(g, -44, 12, 40); circ(g, 0, -16, 54); circ(g, 48, 8, 40); rrect(g, -84, 10, 168, 50, 25); });
    eyeHappy(g, -24, 12, 11); eyeHappy(g, 24, 12, 11);
    mouthCat(g, 0, 26, 5);
    cheek(g, -48, 30); cheek(g, 48, 30);
  } },
  { name: 'pop', blink: true, eyes: [-32, -4, 32, 20], draw(g, b) {
    g.beginPath(); rrect(g, -12, 58, 24, 56, 11); shape(g, 0, LD);
    const bodyP = () => {
      g.moveTo(-56, 70); g.lineTo(-56, -48); g.arc(0, -48, 56, Math.PI, -0.62);
      g.quadraticCurveTo(28, -64, 44, -56); g.quadraticCurveTo(32, -40, 56, -30); g.lineTo(56, 70); g.closePath();
    };
    const coat = () => {
      g.moveTo(-70, -130); g.lineTo(70, -130); g.lineTo(70, -30);
      g.quadraticCurveTo(58, -22, 46, -30); g.lineTo(46, -14); g.arc(40, -14, 6, 0, Math.PI); g.lineTo(34, -30);
      g.quadraticCurveTo(20, -20, 7, -30); g.lineTo(7, -6); g.arc(0, -6, 7, 0, Math.PI); g.lineTo(-7, -30);
      g.quadraticCurveTo(-36, -16, -70, -30); g.closePath();
    };
    g.beginPath(); bodyP(); g.fillStyle = pal.paper; g.fill();
    g.save(); g.beginPath(); bodyP(); g.clip();
    g.beginPath(); coat(); g.fillStyle = pal.accent; g.fill(); stroke(g, LD);
    g.beginPath();
    for (const s of [[-30, -64, 0.6], [-4, -80, -0.4], [20, -70, 0.2], [-40, -46, -0.7], [8, -50, 0.9]]) {
      const c = Math.cos(s[2]) * 6, n = Math.sin(s[2]) * 6;
      g.moveTo(s[0] - c, s[1] - n); g.lineTo(s[0] + c, s[1] + n);
    }
    g.strokeStyle = P.color ? pal.paper : pal.ink; g.lineWidth = LD * (P.color ? 1.2 : 0.8); g.stroke();
    g.restore();
    g.beginPath(); bodyP(); stroke(g, LW);
    eyeDot(g, -20, 8, 7, b); eyeDot(g, 20, 8, 7, b);
    mouthSmile(g, 0, 28, 16, 14);
    blush(g, -38, 28); blush(g, 38, 28);
  } },
  { name: 'bun', blink: true, eyes: [-46, -8, 46, 22], draw(g, b) {
    g.beginPath();
    g.moveTo(-22, -76); g.bezierCurveTo(-34, -88, -10, -98, -22, -112);
    g.moveTo(22, -78); g.bezierCurveTo(10, -90, 34, -100, 22, -114);
    stroke(g, LD);
    g.beginPath(); g.moveTo(-94, 52); g.bezierCurveTo(-98, -40, -30, -72, 0, -72); g.bezierCurveTo(30, -72, 98, -40, 94, 52); g.quadraticCurveTo(0, 72, -94, 52); g.closePath();
    shape(g);
    g.beginPath(); for (const x of [-30, -12, 12, 30]) { g.moveTo(x * 0.25, -66); g.quadraticCurveTo(x * 0.8, -56, x, -36); } stroke(g, LD * 0.8);
    g.beginPath(); circ(g, 0, -68, 8); shape(g, 0, LD);
    cheek(g, -56, 28); cheek(g, 56, 28);
    eyeShine(g, -30, 8, 13, b); eyeShine(g, 30, 8, 13, b);
    mouthCat(g, 0, 22, 6);
    blush(g, -56, 26); blush(g, 56, 26);
  } },
];
const KINDS = MONSTERS && window.DOODLE_MONSTERS ? window.DOODLE_MONSTERS() : CUTE;

/* ---------------------------------------------------------------- Confetti (CSS px, back layer) */

// Confetti kinds per set: the cute sheet keeps hearts and smileys; the monster sheet trades them for
// broken hearts, dollar signs, bones, skulls, pyramid eyes, and drips.
const BIT_KINDS = MONSTERS ? [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 19, 20, 21, 22, 23, 24]
  : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

function drawBit(g, b) {
  g.save();
  g.translate(b.x, b.y); g.rotate(b.rot);
  const k = b.s / 24; g.scale(k, k);
  const w = 2.3 / k;
  g.beginPath();
  switch (b.kind) {
    case 0: heartPath(g, 0, 0, 10); stroke(g, w); break;
    case 1: heartPath(g, 0, 0, 10); g.fillStyle = b.alt ? pal.accent : pal.ink; g.fill(); stroke(g, w); break;
    case 2: g.moveTo(-14, 0); for (let i = 0; i < 4; i++) g.quadraticCurveTo(-10.5 + i * 7, i % 2 ? 7 : -7, -7 + i * 7, 0); stroke(g, w); break;
    case 3: swirl(g, 0, 0, 10, 2, w); break;
    case 4: g.moveTo(0, -9); g.lineTo(9, 7); g.lineTo(-9, 7); g.closePath(); stroke(g, w); break;
    case 5: g.moveTo(-10, 0); g.lineTo(10, 0); g.moveTo(0, -10); g.lineTo(0, 10); g.moveTo(-5, -5); g.lineTo(5, 5); g.moveTo(-5, 5); g.lineTo(5, -5); stroke(g, w * 0.8); break;
    case 6: circ(g, 0, 0, 7); if (b.alt) { g.fillStyle = pal.accent; g.fill(); } stroke(g, w); break;
    case 7: g.moveTo(-8, -6); g.lineTo(-2, 6); g.moveTo(2, -6); g.lineTo(8, 6); stroke(g, w); break;
    case 8: g.moveTo(-12, 8); g.bezierCurveTo(-6, -16, 16, -8, 2, 4); g.bezierCurveTo(-6, 10, 8, 16, 13, 4); stroke(g, w); break;
    case 9: dot(g, -7, 3, 2.8); dot(g, 0, -4, 2.8); dot(g, 7, 3, 2.8); break;
    case 10:                                                   // Sun: ring and rays
      circ(g, 0, 0, 5.5); if (b.alt) { g.fillStyle = pal.accent; g.fill(); } stroke(g, w);
      g.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.moveTo(Math.cos(a) * 9, Math.sin(a) * 9); g.lineTo(Math.cos(a) * 13, Math.sin(a) * 13); } stroke(g, w * 0.85); break;
    case 11:                                                   // Eye
      g.moveTo(-13, 0); g.quadraticCurveTo(0, -11, 13, 0); g.quadraticCurveTo(0, 11, -13, 0); g.closePath(); stroke(g, w);
      dot(g, 0, 0, 3.6); break;
    case 12: g.moveTo(-7, -7); g.lineTo(7, 7); g.moveTo(-7, 7); g.lineTo(7, -7); stroke(g, w); break;
    case 13: g.moveTo(-11, 7); g.lineTo(-11, -6); g.lineTo(-5, 1); g.lineTo(0, -9); g.lineTo(5, 1); g.lineTo(11, -6); g.lineTo(11, 7); g.closePath(); stroke(g, w); break;
    case 14: g.moveTo(-10, 10); g.lineTo(-10, -10); g.lineTo(10, -10); g.lineTo(10, 10); g.lineTo(-5, 10); g.lineTo(-5, -5); g.lineTo(5, -5); g.lineTo(5, 4); stroke(g, w * 0.9); break;
    case 15: g.moveTo(3, -13); g.lineTo(-6, 2); g.lineTo(2, 2); g.lineTo(-3, 13); g.lineTo(8, -3); g.lineTo(0, -3); g.closePath(); stroke(g, w); break;
    case 16: circ(g, 0, 0, 10); stroke(g, w); dot(g, -3.5, -2.5, 1.8); dot(g, 3.5, -2.5, 1.8); g.beginPath(); g.moveTo(-5, 3); g.quadraticCurveTo(0, 8, 5, 3); stroke(g, w * 0.8); break;
    case 17: g.moveTo(-6, -8); g.lineTo(-6, 8); g.moveTo(0, -8); g.lineTo(0, 8); g.moveTo(6, -8); g.lineTo(6, 8); stroke(g, w); break;
    case 19:                                                   // Broken heart
      heartPath(g, 0, 0, 10); if (b.alt) { g.fillStyle = pal.accent; g.fill(); } stroke(g, w);
      g.beginPath(); g.moveTo(0, -4); g.lineTo(-3, 1); g.lineTo(2, 4); g.lineTo(-1, 9); stroke(g, w * 0.85); break;
    case 20:                                                   // Dollar sign
      g.moveTo(6, -6); g.bezierCurveTo(2, -11, -8, -9, -7, -3); g.bezierCurveTo(-6, 2, 7, 0, 7, 5); g.bezierCurveTo(7, 11, -4, 11, -7, 6);
      g.moveTo(0, -13); g.lineTo(0, 13); stroke(g, w); break;
    case 21:                                                   // Bone
      merge(g, 0, w, () => { rrect(g, -9, -2.5, 18, 5, 1); circ(g, -10, -3, 3.6); circ(g, -10, 3, 3.6); circ(g, 10, -3, 3.6); circ(g, 10, 3, 3.6); }); break;
    case 22:                                                   // Small skull
      merge(g, 0, w, () => { circ(g, 0, -2, 9); rrect(g, -5, 3, 10, 8, 2); });
      dot(g, -3.5, -2, 2.6); dot(g, 3.5, -2, 2.6);
      g.beginPath(); g.moveTo(-1.8, 7); g.lineTo(-1.8, 11); g.moveTo(1.8, 7); g.lineTo(1.8, 11); stroke(g, w * 0.7); break;
    case 23:                                                   // Pyramid with an eye
      g.moveTo(0, -12); g.lineTo(12, 9); g.lineTo(-12, 9); g.closePath(); stroke(g, w);
      g.beginPath(); g.moveTo(-6, 2); g.quadraticCurveTo(0, -4, 6, 2); g.quadraticCurveTo(0, 8, -6, 2); stroke(g, w * 0.8);
      dot(g, 0, 2, 1.9); break;
    case 24:                                                   // Drip
      g.moveTo(0, -11); g.quadraticCurveTo(10, 4, 0, 9); g.quadraticCurveTo(-10, 4, 0, -11);
      g.fillStyle = b.alt ? pal.accent : pal.ink; g.fill(); stroke(g, w); break;
    default:                                                   // Five-point star outline
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 5 : 12; if (i) g.lineTo(Math.cos(a) * r, Math.sin(a) * r); else g.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath(); if (b.alt) { g.fillStyle = pal.accent; g.fill(); } stroke(g, w);
  }
  g.restore();
}

/* ---------------------------------------------------------------- Layout */

// Distance from a point to every icon rectangle is at least `need`.
function clearOfIcons(x, y, need) {
  for (let i = 0; i < icons.length; i++) {
    const ic = icons[i];
    const cx = Math.max(ic.x, Math.min(x, ic.x + ic.w));
    const cy = Math.max(ic.y, Math.min(y, ic.y + ic.h));
    const dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy < need * need) return false;
  }
  return true;
}
// Distance from a point to the nearest icon rectangle (Infinity with no icons).
function iconRoom(x, y) {
  let best = Infinity;
  for (let i = 0; i < icons.length; i++) {
    const ic = icons[i];
    const dx = x - Math.max(ic.x, Math.min(x, ic.x + ic.w));
    const dy = y - Math.max(ic.y, Math.min(y, ic.y + ic.h));
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}
// Pack the crowd: candidates on a fixed jittered grid, accepted greedily in a fixed priority order.
// The grid and the order do not depend on the icons, so moving one icon changes only its neighbourhood.
function layout() {
  const S = BASE * P.size;
  const step = S * 0.26, pad = S * 0.35;
  const cand = [];
  const gx0 = Math.floor(-pad / step), gx1 = Math.ceil((W + pad) / step);
  const gy0 = Math.floor(-pad / step), gy1 = Math.ceil((H + pad) / step);
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const x = (gx + 0.5 + (hash(gx, gy, 1) - 0.5) * 0.9) * step;
      const y = (gy + 0.5 + (hash(gx, gy, 2) - 0.5) * 0.9) * step;
      const D = S * (0.62 + hash(gx, gy, 3) * 0.68), r = D * BODY;   // Mixed sizes, like an all-over doodle sheet
      if (!clearOfIcons(x, y, r + P.sigma)) continue;
      cand.push({ x, y, D, r, gx, gy, pri: hash(gx, gy, 4) });
    }
  }
  cand.sort((a, b) => a.pri - b.pri);
  const cell = S * 0.8, grid = new Map(), placed = [];
  const N = KINDS.length;
  for (const c of cand) {
    const ci = Math.floor(c.x / cell), cj = Math.floor(c.y / cell);
    const near = [];
    let ok = true;
    for (let j = cj - 2; j <= cj + 2 && ok; j++) {
      for (let i = ci - 2; i <= ci + 2 && ok; i++) {
        const list = grid.get(i + ',' + j);
        if (!list) continue;
        for (const o of list) {
          const d = Math.hypot(o.x - c.x, o.y - c.y), rr = o.r + c.r;
          if (d < rr * PACK) { ok = false; break; }
          if (d < rr * 1.6) near.push(o.kind);
        }
      }
    }
    if (!ok) continue;
    // Pick a kind none of the close neighbours already uses.
    const start = (hash(c.gx, c.gy, 5) * N) | 0;
    c.kind = start;
    for (let k = 0; k < N; k++) { const kind = (start + k * 7) % N; if (near.indexOf(kind) < 0) { c.kind = kind; break; } }
    c.flip = hash(c.gx, c.gy, 6) > 0.5;
    c.tilt = (hash(c.gx, c.gy, 7) - 0.5) * 0.26;
    c.be = 4.5 + hash(c.gx, c.gy, 8) * 5.5;     // Blink every few seconds
    c.bp = hash(c.gx, c.gy, 9) * 10;
    c.le = 3.5 + hash(c.gx, c.gy, 10) * 5;      // Glance every few seconds
    c.lp = hash(c.gx, c.gy, 11) * 9;
    c.z = c.y + (hash(c.gx, c.gy, 12) - 0.5) * S * 0.25;
    c.eyeKey = c.bodyKey = -1;
    placed.push(c);
    const key = ci + ',' + cj;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(c);
  }
  // Grow each character into the room around it (neighbours, icon gap), so the crowd reads as one packed sheet.
  for (let pass = 0; pass < 2; pass++) {
    for (const c of placed) {
      let room = Math.min(c.r * GROW, iconRoom(c.x, c.y) - P.sigma);
      const ci = Math.floor(c.x / cell), cj = Math.floor(c.y / cell);
      for (let j = cj - 3; j <= cj + 3; j++) {
        for (let i = ci - 3; i <= ci + 3; i++) {
          const list = grid.get(i + ',' + j);
          if (!list) continue;
          for (const o of list) if (o !== c) room = Math.min(room, Math.hypot(o.x - c.x, o.y - c.y) / PACK - o.r);
        }
      }
      if (room > c.r) { c.r = room; c.D = room / BODY; }
    }
  }
  placed.sort((a, b) => a.z - b.z);              // Lower characters stand in front
  crowd = placed;
  poses = crowd.map(() => ({ blink: false, li: 0, dy: 0, rot: 0, eye: 0, body: 0 }));

  bits = [];
  const bs = 30;
  for (let gy = -1; gy <= Math.ceil(H / bs); gy++) {
    for (let gx = -1; gx <= Math.ceil(W / bs); gx++) {
      const x = (gx + hash(gx, gy, 21)) * bs, y = (gy + hash(gx, gy, 22)) * bs;
      const s = 10 + hash(gx, gy, 23) * 12;
      if (!clearOfIcons(x, y, s * 0.6 + P.sigma * 0.6)) continue;
      bits.push({ x, y, s, kind: BIT_KINDS[(hash(gx, gy, 24) * BIT_KINDS.length) | 0], rot: (hash(gx, gy, 25) - 0.5) * 1.6, alt: hash(gx, gy, 26) > 0.6 });
    }
  }
  layoutVer++;
  dirty = true;
}
// share.js calls this after it moves icons in the offline demo clip.
function commit() { layout(); }

/* ---------------------------------------------------------------- Painting */

// motion scales how often things happen, not how fast: a blink and a hop keep their own length.
function poseAt(i, c, t, ps) {
  ps.blink = false; ps.li = 0; ps.dy = 0; ps.rot = 0;
  const m = P.motion;
  if (!paused && m > 0) {
    const K = KINDS[c.kind];
    if (K.blink) ps.blink = ((t + c.bp) % Math.max(0.6, c.be / m)) < 0.15;
    if (K.look) ps.li = (hash(i, Math.floor((t + c.lp) / Math.max(0.8, c.le / m)), 41) * LOOKS.length) | 0;
    // One character at a time hops and wiggles in place. Hops never overlap, so the busiest setting still has one at a time.
    const every = Math.max(HOP_LEN + 0.15, HOP_EVERY / m);
    const s = Math.floor(t / every), u = (t - s * every) / HOP_LEN;
    if (u < 1 && ((hash(s, 7, 97) * crowd.length) | 0) === i) {
      const a = 1 - u;
      ps.dy = -Math.abs(Math.sin(u * Math.PI * 3)) * 7 * a;
      ps.rot = Math.sin(u * Math.PI * 4) * 0.06 * a;
    }
  }
  ps.eye = (ps.blink ? 100 : 0) + ps.li;
  ps.body = Math.round(ps.dy * 4) * 10000 + Math.round(ps.rot * 600);
}
function drawChar(g, c, ps) {
  g.save();
  g.translate(c.x, c.y + ps.dy);
  g.rotate(c.tilt + ps.rot);
  const k = c.D / 256;
  g.scale(c.flip ? -k : k, k);
  g.lineJoin = 'round'; g.lineCap = 'round';
  KINDS[c.kind].draw(g, ps.blink, LOOKS[ps.li]);
  g.restore();
}
function ensureBack() {
  const key = cv.width + 'x' + cv.height + '|' + layoutVer + '|' + (P.accent | 0) + '|' + Math.round(P.color) + '|' + P.opacity;
  if (key === backKey && back) return false;
  backKey = key;
  pal = palette();
  if (!back) back = document.createElement('canvas');
  if (back.width !== cv.width || back.height !== cv.height) { back.width = cv.width; back.height = cv.height; }
  const g = back.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = pal.paper; g.fillRect(0, 0, back.width, back.height);
  g.setTransform(sx, 0, 0, sy, 0, 0);
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (let i = 0; i < bits.length; i++) drawBit(g, bits[i]);
  return true;
}
function fullPaint(g) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.drawImage(back, 0, 0);
  g.setTransform(sx, 0, 0, sy, 0, 0);
  for (let i = 0; i < crowd.length; i++) {
    drawChar(g, crowd[i], poses[i]);
    crowd[i].eyeKey = poses[i].eye; crowd[i].bodyKey = poses[i].body;
  }
}
// Repaint one area (CSS px box): back layer, then every character that touches it, back to front, clipped to whole device pixels.
function repaint(g, x0, y0, x1, y1) {
  const dx0 = Math.max(0, Math.floor(x0 * sx)), dy0 = Math.max(0, Math.floor(y0 * sy));
  const dx1 = Math.min(cv.width, Math.ceil(x1 * sx)), dy1 = Math.min(cv.height, Math.ceil(y1 * sy));
  if (dx1 <= dx0 || dy1 <= dy0) return;
  const w = dx1 - dx0, h = dy1 - dy0;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.beginPath(); g.rect(dx0, dy0, w, h); g.clip();
  g.drawImage(back, dx0, dy0, w, h, dx0, dy0, w, h);
  g.setTransform(sx, 0, 0, sy, 0, 0);
  const bx0 = dx0 / sx, by0 = dy0 / sy, bx1 = dx1 / sx, by1 = dy1 / sy;
  for (let i = 0; i < crowd.length; i++) {
    const o = crowd[i], r = o.D * 0.57 + 8;
    if (o.x + r < bx0 || o.x - r > bx1 || o.y + r < by0 || o.y - r > by1) continue;
    drawChar(g, o, poses[i]);
  }
  g.restore();
}
function eyeBox(c) {
  const e = KINDS[c.kind].eyes, k = c.D / 256, cs = Math.cos(c.tilt), sn = Math.sin(c.tilt);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const ux of [e[0], e[2]]) {
    for (const uy of [e[1], e[3]]) {
      const px = (c.flip ? -ux : ux) * k, py = uy * k;
      const X = c.x + px * cs - py * sn, Y = c.y + px * sn + py * cs;
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
  }
  return [x0 - 3, y0 - 3, x1 + 3, y1 + 3];
}
function copyOf(c) {
  const o = document.createElement('canvas');
  o.width = c.width; o.height = c.height;
  o.getContext('2d').drawImage(c, 0, 0);
  return o;
}
function draw(now) {
  const g = cv.getContext('2d');
  sx = cv.width / W; sy = cv.height / H;                 // CSS px to real backing pixels; W and H may be fractional
  const t = (typeof now === 'number' ? now : animMs) / 1000;
  for (let i = 0; i < crowd.length; i++) poseAt(i, crowd[i], t, poses[i]);
  const fresh = g.miterLimit !== SENTINEL;               // Canvas was resized (or never painted)
  const tinted = ensureBack();
  if (fresh || tinted || paintedVer !== layoutVer) {
    const morph = !fresh && !paused && paintedVer >= 0 && paintedVer !== layoutVer;
    const from = morph ? copyOf(cv) : null;
    fullPaint(g);
    g.miterLimit = SENTINEL;
    paintedVer = layoutVer;
    fade = null;
    if (morph) {
      fade = { from, to: copyOf(cv), t0: t };
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(from, 0, 0);
    }
    return;
  }
  if (fade) {
    const k = paused ? 1 : (t - fade.t0) / FADE_S;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(fade.to, 0, 0);
    if (k < 1) {
      g.globalAlpha = 1 - k * k * (3 - 2 * k);
      g.drawImage(fade.from, 0, 0);
      g.globalAlpha = 1;
      return;
    }
    fade = null;
    return;
  }
  for (let i = 0; i < crowd.length; i++) {
    const c = crowd[i], ps = poses[i];
    if (ps.body !== c.bodyKey) {
      const h = c.D * 0.57 + 8;
      repaint(g, c.x - h, c.y - h, c.x + h, c.y + h);
    } else if (ps.eye !== c.eyeKey) {
      const b = eyeBox(c);
      repaint(g, b[0], b[1], b[2], b[3]);
    }
  }
  for (let i = 0; i < crowd.length; i++) { crowd[i].eyeKey = poses[i].eye; crowd[i].bodyKey = poses[i].body; }
}
function frame(now) {
  requestAnimationFrame(frame);
  if (paused) {
    // Resident wallpaper: no work while paused. A layout, tint, or size change still lands in one still frame.
    lastT = 0;
    if (dirty) { dirty = false; draw(animMs); }
    return;
  }
  if (P.cap30 && lastT && now - lastT < 31) return;
  lastT = now;
  animMs = now;
  frameN++;
  // Still crowd (motion 0): nothing moves, so skip the frame unless something changed or a cross-fade is running.
  if (P.motion <= 0 && !dirty && !fade) return;
  dirty = false;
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
function applySettings(v) {
  if (!v) return;
  let place = false;
  if (typeof v.seed === 'number' && (v.seed | 0) !== seed) { seed = v.seed | 0; place = true; }
  for (let i = 0; i < SLIDERS.length; i++) {
    const key = SLIDERS[i].key;
    if (typeof v[key] !== 'number' || v[key] === P[key]) continue;
    clampParam(key, v[key]);
    if (key === 'accent' || key === 'color' || key === 'opacity' || key === 'motion') dirty = true;    // Redraw once; no new layout
    else place = true;
  }
  if (place) layout();
}
function startHostedMode() {
  document.body.classList.add('wall');
  if (PREVIEW) document.body.classList.add('preview');
  icons = [];
  layout();
  const handle = m => {
    if (!m) return;
    if (m.t === 'pause') { paused = PREVIEW ? false : !!m.v; dirty = true; return; }
    if (m.t === 'settings') { applySettings(m.v || {}); return; }
    if (m.t === 'reset') { applySettings(Object.assign({ seed: seed }, DEFAULTS, m.v || {})); return; }
    if (m.t !== 'icons') return;
    const k = window.devicePixelRatio || 1;
    icons = m.vis ? m.r.map(([l, t, r, b]) => ({ x: l / k, y: t / k, w: (r - l) / k, h: (b - t) / k })) : [];
    if (PREVIEW) drawGhosts();
    layout();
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
// Standalone page (no flags): a column of sample icons so the clearing is visible.
function startStandalone() {
  document.body.classList.add('preview');
  for (let i = 0; i < 6; i++) icons.push({ x: GRID_X0 + 8, y: GRID_Y0 + 8 + i * CELL_H, w: CELL_W, h: 92 });
  icons.push({ x: GRID_X0 + 8 + CELL_W, y: GRID_Y0 + 8, w: CELL_W, h: 92 });
  drawGhosts();
  layout();
}

let resizeT = 0;
addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(resize, 80);
});
resize();
if (WALL || PREVIEW) startHostedMode(); else startStandalone();
requestAnimationFrame(frame);
