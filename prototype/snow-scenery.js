// Deskland · Snowy Night, part 2: the backdrop. Sky, clouds, mountains, hills, trees, and the cabin, painted once into the sky layer
// whenever the time of day, the screen size, or the look changes; nothing here runs per frame.
// Two looks: Natural (soft light, real shapes) and Painted (flat, bold planes and puffy clouds, like a hand-painted storybook).
// This file loads before snow.js and runs nothing on its own.
'use strict';

const painted = () => P.look === 1;
const sunSide = () => (pal.hour < 12 ? -1 : 1);                 // The low sun sits left in the morning and right in the afternoon
const ridged = x => 1 - Math.abs(2 * fbm1(x) - 1);               // Sharp crests, round valleys
const farY = x => GROUND - H * 0.19 - H * 0.13 * Math.pow(ridged(x / (W * 0.11) + (seed % 97)), 2.2) - H * 0.03 * fbm1(x / (W * 0.03) + 5);
const midY = x => GROUND - H * 0.15 - H * 0.06 * fbm1(x / (W * 0.08) + (seed % 71) + 20);
const hillY = x => GROUND - H * 0.115 - H * 0.055 * fbm1(x / (W * 0.12) + (seed % 89) + 40);

/* ---------------------------------------------------------------- Shared bits */

let grainArt = null;
// Fine paper grain over the whole backdrop: hides gradient banding (Natural) or reads as gouache on paper (Painted)
function grain(g, a) {
  if (!grainArt) {
    grainArt = layerOf(128, 128);
    const x = grainArt.getContext('2d'), d = x.createImageData(128, 128), r = rngOf(4242);
    for (let i = 0; i < d.data.length; i += 4) { const v = r() < 0.5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = r() * 255 | 0; }
    x.putImageData(d, 0, 0);
  }
  g.save(); g.globalAlpha = a; g.fillStyle = g.createPattern(grainArt, 'repeat'); g.fillRect(0, 0, W, H); g.restore();
}
function skyGradient(g) {
  const f = g.createLinearGradient(0, 0, 0, GROUND);
  f.addColorStop(0, css(pal.top)); f.addColorStop(0.55, css(pal.mid)); f.addColorStop(0.86, css(pal.low)); f.addColorStop(1, css(mixc(pal.low, pal.fog, 0.4)));
  g.fillStyle = f; g.fillRect(-2, -2, W + 4, H + 4);
  if (pal.warm > 0.02) {                                         // Low sun behind the haze
    const gx = sunSide() < 0 ? W * 0.18 : W * 0.82, gy = GROUND - H * 0.24, s = g.createRadialGradient(gx, gy, 0, gx, gy, W * 0.6);
    s.addColorStop(0, css(pal.glow, 0.55 * pal.warm)); s.addColorStop(0.35, css(pal.glow, 0.18 * pal.warm)); s.addColorStop(1, css(pal.glow, 0));
    g.fillStyle = s; g.fillRect(0, 0, W, GROUND);
  }
}
// Still stars and a faint band of the galaxy across the night sky
function starfield(g, big) {
  if (pal.night < 0.05) return;
  const r = rngOf(seed + 7), n = pal.night, top = GROUND - H * 0.3;
  for (let i = W * H / 3600; i > 0; i--) {
    const x = r() * W, y = r() * r() * top, k = r(), a = n * (0.2 + 0.7 * r()), s = (0.6 + k * k * 1.3) * Math.max(U, 0.6);
    g.fillStyle = 'rgba(232,238,255,' + a.toFixed(3) + ')'; g.fillRect(x, y, s, s);
  }
  const ax = W * (0.1 + 0.3 * hash1(seed + 3)), bx = ax + W * 0.6, ay = -H * 0.05, by = top * 0.9;   // The galaxy: a soft diagonal haze with dense small stars
  g.save(); g.translate(ax, ay); g.rotate(Math.atan2(by - ay, bx - ax));
  const len = Math.hypot(bx - ax, by - ay);
  g.save(); g.translate(len / 2, 0); g.scale(len / 2 / (H * 0.09), 1);   // A soft oval glow that fades out at both ends
  const band = g.createRadialGradient(0, 0, 0, 0, 0, H * 0.09);
  band.addColorStop(0, 'rgba(190,205,255,' + (0.1 * n).toFixed(3) + ')'); band.addColorStop(1, 'rgba(190,205,255,0)');
  g.fillStyle = band; g.fillRect(-H * 0.09, -H * 0.09, H * 0.18, H * 0.18); g.restore();
  for (let i = len / (2.2 * U); i > 0; i--) {
    const x = len * (0.5 + (r() + r() - 1) * 0.5), y = (r() + r() + r() - 1.5) * H * 0.045 * Math.sin(x / len * Math.PI), s = (0.5 + r() * 0.7) * Math.max(U, 0.6);
    g.fillStyle = 'rgba(225,232,255,' + (n * (0.15 + 0.45 * r())).toFixed(3) + ')'; g.fillRect(x, y, s, s);
  }
  g.restore();
  if (big) {                                                     // A few large four-point stars
    const q = rngOf(seed + 8);
    for (let i = 0; i < 14; i++) {
      const x = q() * W, y = q() * q() * top * 0.9, s = (2.2 + q() * 3) * U;
      g.fillStyle = 'rgba(245,248,255,' + (0.85 * n).toFixed(3) + ')';
      g.beginPath(); g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s, y); g.quadraticCurveTo(x, y, x, y + s); g.quadraticCurveTo(x, y, x - s, y); g.quadraticCurveTo(x, y, x, y - s); g.fill();
    }
  }
}
function trace(g, yOf, step) {
  g.beginPath(); g.moveTo(-4, GROUND + 2);
  for (let x = -4; x <= W + 8; x += step) g.lineTo(x, yOf(x));
  g.lineTo(W + 8, GROUND + 2); g.closePath();
}

/* ---------------------------------------------------------------- Natural look */

// Soft banks of cloud: many feathered blobs, lit on top (and toward a low sun), darker underneath
function cloudsNatural(g) {
  const cover = clamp(0.45 + 0.55 * (1 - pal.night) - 0.25 * pal.warm, 0.3, 1), r = rngOf(seed + 31), side = sunSide();
  const n = Math.round(W / (190 * U) * cover) + 2, day = 1 - pal.night;
  if (day > 0.2) {                                               // A high, even veil of overcast
    const v = g.createLinearGradient(0, 0, 0, GROUND * 0.5);
    v.addColorStop(0, css(pal.cloud, 0.45 * day)); v.addColorStop(1, css(pal.cloud, 0));
    g.fillStyle = v; g.fillRect(0, 0, W, GROUND * 0.5);
  }
  for (let c = 0; c < n; c++) {
    const cx = r() * W * 1.1 - W * 0.05, cy = (0.06 + 0.36 * r() * r()) * GROUND, w = (260 + r() * 460) * U, h = w * (0.1 + 0.05 * r());
    for (let i = 0; i < 30; i++) {
      const t = r(), bx = cx + (t - 0.5) * w, br = h * (0.45 + 0.6 * Math.sin(t * Math.PI)) * (0.7 + 0.3 * r()), by = cy - br * 0.3 * r();
      const lit = clamp(0.6 - (by - cy) / h + 0.25 * side * (bx - cx) / w * pal.warm, 0, 1);
      const col = mixc(pal.cloud, pal.cloudLit, lit), f = g.createRadialGradient(bx, by, 0, bx, by, br);
      f.addColorStop(0, css(col, 0.3)); f.addColorStop(0.5, css(col, 0.17)); f.addColorStop(1, css(col, 0));
      g.fillStyle = f; g.fillRect(bx - br, by - br, br * 2, br * 2);
    }
  }
}
// A mountain range: snow-covered upper slopes, rock showing in gullies on the shaded faces, haze toward the foot
function rangeNatural(g, yOf, body) {
  const n = pal.night, side = sunSide(), lightK = 1 - 0.5 * n;
  const snowTop = mixc(mixc(pal.snow, body, 0.3), pal.top, 0.3 * n), foot = mixc(body, pal.fog, 0.45);
  trace(g, yOf, 3);
  const f = g.createLinearGradient(0, GROUND - H * 0.36, 0, GROUND - H * 0.14);
  f.addColorStop(0, css(snowTop)); f.addColorStop(0.55, css(mixc(snowTop, body, 0.45))); f.addColorStop(1, css(foot));
  g.fillStyle = f; g.fill();
  g.save(); trace(g, yOf, 3); g.clip();
  const rock = mixc(body, pal.pine, 0.45), lit = mixc(pal.light, pal.glow, 0.3 * pal.warm);
  g.lineCap = 'round';
  for (let x = -2; x < W + 4; x += 2.2 * U) {                    // Gullies run down and away from each crest: rock on the shaded faces, glare on the sunlit ones
    const y = yOf(x), s = (yOf(x + 4) - yOf(x - 4)) / 8, k = clamp(s * -side * 2.4, -1, 1) * lightK, down = s > 0 ? 1 : -1;
    const gully = noise1(x / (4 * U) + seed) * noise1(x / (13 * U) + 7), len = H * (0.025 + 0.12 * gully), steep = 0.25 + 0.5 * Math.min(1, Math.abs(s));
    const x1 = x + down * len * steep * 0.6, y1 = y + len * 0.55, x2 = x + down * len * steep, y2 = y + len;
    if (k > 0.05) {
      const a = (0.16 + 0.5 * gully) * k;
      g.lineWidth = (0.8 + 1.8 * gully) * U;
      g.strokeStyle = css(rock, a); g.beginPath(); g.moveTo(x, y + H * 0.006); g.lineTo(x1, y1); g.stroke();
      g.strokeStyle = css(rock, a * 0.4); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    } else if (k < -0.05) {
      g.lineWidth = (1 + 1.5 * gully) * U; g.strokeStyle = css(lit, -0.3 * k);
      g.beginPath(); g.moveTo(x, y + 0.5 * U); g.lineTo(x1, y1); g.stroke();
    }
  }
  const haze = g.createLinearGradient(0, GROUND - H * 0.26, 0, GROUND - H * 0.15);   // Distance: the foot fades into the haze
  haze.addColorStop(0, css(pal.fog, 0)); haze.addColorStop(1, css(pal.fog, 0.55));
  g.fillStyle = haze; g.fillRect(0, GROUND - H * 0.26, W, H * 0.12);
  g.restore();
  g.strokeStyle = css(lit, 0.45 * lightK); g.lineWidth = 1 * U; g.beginPath();   // Light catching the crest
  for (let x = -4; x <= W + 8; x += 3) { const y = yOf(x) + 0.6 * U; if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); }
  g.stroke();
}
// A forested ridge in the distance: a dense line of tiny trees with snow between them
function forestRidge(g, yOf, col, snowCol) {
  trace(g, yOf, 5);
  const f = g.createLinearGradient(0, GROUND - H * 0.22, 0, GROUND - H * 0.08);
  f.addColorStop(0, css(snowCol)); f.addColorStop(1, css(mixc(snowCol, col, 0.35)));
  g.fillStyle = f; g.fill();
  const r = rngOf(seed + 41);
  g.fillStyle = css(col);
  for (let x = -4; x < W + 6; x += (2 + r() * 4) * U) {
    if (fbm1(x / (160 * U) + 13) < 0.42) continue;
    const y = yOf(x) + r() * 6 * U, h = (5 + r() * 9) * U, w = h * 0.32;
    g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + w, y + 1); g.lineTo(x - w, y + 1); g.closePath(); g.fill();
  }
}
// A pine: drooping layers of branches with a shaded side and snow lying on top of each layer
function pine(g, x, base, h, col, snowCol, r) {
  r = r || Math.random;
  const side = sunSide(), dark = css(mixc(rgb2(col), [0, 0, 0], 0.25)), layers = h > 40 * U ? 8 : 6, lean = (r() - 0.5) * h * 0.03;
  g.fillStyle = dark; g.fillRect(x - h * 0.025, base - h * 0.14, h * 0.05, h * 0.14);
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1), y = base - h * 0.1 - t * h * 0.8, w = h * 0.3 * (1 - t * 0.82) * (0.85 + 0.3 * r()), ax = x + lean * t, top = y - h * 0.2;
    const teeth = 3 + (w > 8 * U ? 1 : 0);
    g.beginPath(); g.moveTo(ax, top);
    g.quadraticCurveTo(ax + w * 0.5, y - h * 0.06, ax + w, y + h * 0.02);
    for (let j = 1; j <= teeth * 2; j++) { const k = j / (teeth * 2), px = ax + w - k * w * 2; g.lineTo(px, y + (j % 2 ? -h * 0.025 : h * 0.02)); }
    g.quadraticCurveTo(ax - w * 0.5, y - h * 0.06, ax, top);
    g.fillStyle = col; g.fill();
    g.beginPath(); g.moveTo(ax, top); g.quadraticCurveTo(ax - side * w * 0.5, y - h * 0.06, ax - side * w, y + h * 0.02); g.lineTo(ax, y); g.closePath();
    g.fillStyle = dark; g.fill();
    g.beginPath(); g.moveTo(ax - w * 0.62, y - h * 0.035);         // Snow on the layer: thicker toward the light
    g.quadraticCurveTo(ax - w * 0.3, y - h * 0.12, ax, top + h * 0.015);
    g.quadraticCurveTo(ax + w * 0.3, y - h * 0.12, ax + w * 0.66, y - h * 0.03);
    g.quadraticCurveTo(ax + w * 0.3, y - h * 0.065, ax + w * 0.05, y - h * 0.08);
    g.quadraticCurveTo(ax - w * 0.3, y - h * 0.06, ax - w * 0.62, y - h * 0.035);
    g.fillStyle = snowCol; g.fill();
  }
}
const rgb2 = c => typeof c === 'string' ? c.match(/\d+/g).slice(0, 3).map(Number) : c;
function paintSkyNatural(g) {
  skyGradient(g);
  starfield(g, false);
  cloudsNatural(g);
  rangeNatural(g, farY, pal.far);
  const fogY = GROUND - H * 0.2, fb = g.createLinearGradient(0, fogY - H * 0.08, 0, fogY + H * 0.06);
  fb.addColorStop(0, css(pal.fog, 0)); fb.addColorStop(0.6, css(pal.fog, 0.45)); fb.addColorStop(1, css(pal.fog, 0.12));
  g.fillStyle = fb; g.fillRect(0, fogY - H * 0.08, W, H * 0.14);
  forestRidge(g, midY, mixc(pal.pine, pal.far, 0.55), mixc(pal.hill, pal.far, 0.3));
  const fog2 = g.createLinearGradient(0, GROUND - H * 0.16, 0, GROUND - H * 0.09);
  fog2.addColorStop(0, css(pal.fog, 0)); fog2.addColorStop(1, css(pal.fog, 0.35));
  g.fillStyle = fog2; g.fillRect(0, GROUND - H * 0.16, W, H * 0.07);
  trace(g, hillY, 5);                                            // Near snowy hills, a bright rim along the crest
  const hg = g.createLinearGradient(0, GROUND - H * 0.18, 0, GROUND);
  hg.addColorStop(0, css(pal.hill)); hg.addColorStop(1, css(mixc(mixc(pal.hill, pal.shade, 0.75), pal.pine, 0.22)));
  g.fillStyle = hg; g.fill();
  g.strokeStyle = css(pal.light, 0.5); g.lineWidth = 1.4 * U; g.beginPath();
  for (let x = -4; x <= W + 8; x += 5) { const y = hillY(x) + 1.2 * U; if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); }
  g.stroke();
  const rp = rngOf(seed + 21), farPine = css(mixc(pal.pine, pal.far, 0.42)), farSnow = css(mixc(pal.hill, pal.far, 0.12));
  for (let x = -10; x < W + 10; x += (5 + rp() * 14) * U) {      // Small pines on the hills, in groves
    if (fbm1(x / (300 * U) + 7) < 0.47) continue;
    if (cabin && Math.abs(x - cabin.x) < 40 * cabin.s) continue;
    pine(g, x, hillY(x) + 4 * U, (12 + rp() * 24) * U, farPine, farSnow, rp);
  }
  if (cabin) paintCabin(g);
  const low = g.createLinearGradient(0, GROUND - H * 0.08, 0, GROUND);   // Mist over the snowfield
  low.addColorStop(0, css(pal.fog, 0)); low.addColorStop(1, css(pal.fog, 0.3));
  g.fillStyle = low; g.fillRect(0, GROUND - H * 0.08, W, H * 0.08);
  const band = g.createLinearGradient(0, GROUND - 34 * U, 0, GROUND);   // Dark undergrowth, so the drifts stand out
  band.addColorStop(0, css(pal.pine, 0)); band.addColorStop(1, css(pal.pine, 0.85));
  g.fillStyle = band; g.fillRect(0, GROUND - 34 * U, W, 34 * U + 2);
  const near = css(pal.pine), nearSnow = css(mixc(pal.snow, pal.shade, 0.12));
  for (let x = -20; x < W + 30; x += (9 + rp() * 18) * U) {      // The edge of the forest, right behind the taskbar drifts
    const k = fbm1(x / (480 * U) + 3);
    if (k < 0.18) continue;
    pine(g, x, GROUND + 10 * U, (34 + rp() * 70) * U * (0.45 + k * 0.95), near, nearSnow, rp);
  }
  grain(g, 0.035);
}

/* ---------------------------------------------------------------- Painted look */

// A puffy cumulus with a crisp outline and a flat base: shaded underneath, with soft bright billows pushed toward the light
function cumulus(g, x, y, w, r, dark, mid, lit) {
  const blobs = [], n = 6 + (r() * 3 | 0), side = sunSide() * (pal.night > 0.5 ? 0.3 : 1);
  for (let i = 0; i < n; i++) { const t = i / (n - 1); blobs.push([x + (t - 0.5) * w * 0.9, y - w * 0.03, w * (0.07 + 0.09 * Math.sin(t * Math.PI)) * (0.75 + 0.5 * r())]); }
  for (let i = 0; i < 6; i++) { const t = 0.15 + r() * 0.7; blobs.push([x + (t - 0.5) * w * 0.85, y - w * (0.08 + 0.13 * r() * Math.sin(t * Math.PI)), w * (0.05 + 0.08 * r())]); }
  let top = y;
  for (const [, by, br] of blobs) top = Math.min(top, by - br);
  g.save();
  g.beginPath(); g.rect(x - w, y - w, w * 2, w + w * 0.012); g.clip();   // Flat underside
  g.beginPath(); for (const [bx, by, br] of blobs) { g.moveTo(bx + br, by); g.arc(bx, by, br, 0, TAU); }
  const body = g.createLinearGradient(0, top, 0, y);
  body.addColorStop(0, css(mid)); body.addColorStop(0.65, css(mixc(mid, dark, 0.6))); body.addColorStop(1, css(dark));
  g.fillStyle = body; g.fill(); g.clip();
  for (const [bx, by, br] of blobs) {                            // Each billow lit on its upper, sunward side
    const cx = bx - side * br * 0.3, cy = by - br * 0.38, f = g.createRadialGradient(cx, cy, br * 0.1, cx, cy, br * 1.05);
    f.addColorStop(0, css(lit)); f.addColorStop(0.55, css(lit, 0.85)); f.addColorStop(1, css(lit, 0));
    g.fillStyle = f; g.fillRect(cx - br * 1.1, cy - br * 1.1, br * 2.2, br * 2.2);
  }
  const under = g.createLinearGradient(0, y - w * 0.06, 0, y);  // A soft shadow along the base
  under.addColorStop(0, css(dark, 0)); under.addColorStop(1, css(dark, 0.55));
  g.fillStyle = under; g.fillRect(x - w, y - w * 0.06, w * 2, w * 0.07);
  g.restore();
}
function cloudsPainted(g) {
  const r = rngOf(seed + 33), n = 3 + Math.round(W / (700 * U)), night = pal.night > 0.5;
  const dark = mixc(mixc(pal.cloud, pal.top, 0.2), pal.mid, 0.15), mid = mixc(pal.cloud, pal.cloudLit, 0.5), lit = pal.cloudLit;
  for (let i = 0; i < 6; i++) {                                  // Long thin clouds low in the sky, tapered at both ends
    const x = r() * W, y = (0.44 + 0.2 * r()) * GROUND, w = (200 + r() * 360) * U, h = (5 + r() * 6) * U;
    g.save(); g.translate(x, y); g.scale(1, h / w);
    const f = g.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    f.addColorStop(0, css(night ? mid : lit, 0.75)); f.addColorStop(0.7, css(night ? mid : lit, 0.35)); f.addColorStop(1, css(lit, 0));
    g.fillStyle = f; g.fillRect(-w / 2, -w / 2, w, w); g.restore();
  }
  for (let i = 0; i < n; i++) {
    const x = (i + 0.2 + r() * 0.6) / n * W, y = (0.14 + 0.26 * r()) * GROUND, w = (240 + r() * 320) * U;
    cumulus(g, x, y, w, r, dark, mid, lit);
    if (r() < 0.6) cumulus(g, x + (r() - 0.5) * w * 0.9, y + w * 0.07, w * (0.35 + 0.2 * r()), r, dark, mid, lit);
  }
}
// A ragged line from a to b: the middle is pushed sideways at random, again and again
function ragged(a, b, depth, amp, r, out) {
  if (depth === 0) { out.push(b); return; }
  const m = [(a[0] + b[0]) / 2 + (r() - 0.5) * amp * 0.5, (a[1] + b[1]) / 2 + (r() - 0.5) * amp];
  ragged(a, m, depth - 1, amp * 0.55, r, out); ragged(m, b, depth - 1, amp * 0.55, r, out);
}
// Peaks drawn as broad painted planes: a sunlit face and a shaded face split by a ragged ridge, a snowcap split the same way,
// and the foot fading into the haze. far 1 is the back row: paler and softer.
function peaksPainted(g, base, n, hMin, hMax, far, rs) {
  const r = rngOf(seed + rs), side = sunSide(), list = [];
  const air = mixc(pal.fog, pal.mid, 0.3), fade = 0.25 + 0.3 * far;
  const rock = mixc(mixc(pal.far, pal.top, 0.12), air, fade), rockLit = mixc(mixc(pal.far, pal.cloudLit, 0.45), air, fade * 0.7);
  const snow = mixc(mixc(pal.light, pal.cloudLit, 0.3), air, fade * 0.5), snowShade = mixc(mixc(pal.shade, pal.far, 0.3), air, fade * 0.6);
  for (let i = 0; i < n; i++) list.push({ x: (i + 0.15 + r() * 0.7) / n * W * 1.2 - W * 0.1, h: lerp(hMin, hMax, Math.pow(r(), 0.8)) });
  list.sort((a, b) => b.h - a.h);
  for (const p of list) {
    const ax = p.x, ay = base - p.h, wl = p.h * (1.0 + r() * 0.8), wr = p.h * (1.0 + r() * 0.8);
    const left = [[ax - wl, base + 2]]; ragged(left[0], [ax, ay], 3, p.h * 0.18, r, left);
    const right = [[ax, ay]]; ragged(right[0], [ax + wr, base + 2], 3, p.h * 0.18, r, right);
    const ridge = [[ax, ay]]; ragged(ridge[0], [ax + side * -p.h * 0.05 + (r() - 0.5) * p.h * 0.3, base + 2], 3, p.h * 0.22, r, ridge);
    const shape = () => { g.beginPath(); g.moveTo(left[0][0], left[0][1]); for (const q of left) g.lineTo(q[0], q[1]); for (const q of right) g.lineTo(q[0], q[1]); g.closePath(); };
    const litFace = () => { g.beginPath(); g.moveTo(ax, ay); for (const q of ridge) g.lineTo(q[0], q[1]); g.lineTo(ax + side * W, base + 2); g.lineTo(ax + side * W, ay - 10); g.closePath(); };
    g.save(); shape();
    const body = g.createLinearGradient(0, ay, 0, base);
    body.addColorStop(0, css(rock)); body.addColorStop(1, css(mixc(rock, air, 0.6)));
    g.fillStyle = body; g.fill(); g.clip();
    litFace();
    const face = g.createLinearGradient(0, ay, 0, base);
    face.addColorStop(0, css(rockLit)); face.addColorStop(1, css(mixc(rockLit, air, 0.55)));
    g.fillStyle = face; g.fill();
    const capY = ay + p.h * (0.28 + r() * 0.14);                // Snowcap with a torn lower edge, reaching down the gullies
    g.beginPath(); g.moveTo(ax - wl, ay - 10);
    for (let x = ax - wl; x <= ax + wr; x += p.h * (0.04 + r() * 0.05)) g.lineTo(x, capY + Math.abs(x - ax) * 0.22 + (r() < 0.3 ? p.h * (0.08 + r() * 0.16) : r() * p.h * 0.05));
    g.lineTo(ax + wr, ay - 10); g.closePath();
    g.fillStyle = css(snowShade); g.fill();
    g.save(); g.clip(); litFace(); g.fillStyle = css(snow); g.fill(); g.restore();
    const haze = g.createLinearGradient(0, base - p.h * 0.45, 0, base);   // The foot sinks into the haze
    haze.addColorStop(0, css(air, 0)); haze.addColorStop(1, css(air, 0.55 + 0.2 * far));
    g.fillStyle = haze; g.fillRect(ax - wl - 4, base - p.h * 0.45, wl + wr + 8, p.h * 0.45 + 4);
    g.restore();
  }
}
// Rolling hills in two tones: a bright crest and a shaded lower slope with a soft-edged line between them
function hillsPainted(g, yOf, lit, shade, band) {
  trace(g, yOf, 5);
  const f = g.createLinearGradient(0, GROUND - H * 0.2, 0, GROUND);
  f.addColorStop(0, css(shade)); f.addColorStop(1, css(mixc(shade, pal.pine, 0.12)));
  g.fillStyle = f; g.fill();
  g.save(); trace(g, yOf, 5); g.clip();
  g.beginPath(); g.moveTo(-4, -2);
  for (let x = -4; x <= W + 8; x += 6) g.lineTo(x, yOf(x) + band * (0.55 + 0.6 * noise1(x / (90 * U) + 17)));
  g.lineTo(W + 8, -2); g.closePath();
  const l = g.createLinearGradient(0, GROUND - H * 0.2, 0, GROUND - H * 0.05);
  l.addColorStop(0, css(mixc(lit, pal.glow, 0.15 * pal.warm))); l.addColorStop(1, css(mixc(lit, shade, 0.3)));
  g.fillStyle = l; g.fill();
  g.restore();
  g.strokeStyle = css(pal.light, 0.9); g.lineWidth = 1.6 * U; g.beginPath();
  for (let x = -4; x <= W + 8; x += 5) { const y = yOf(x) + 1.1 * U; if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); }
  g.stroke();
}
// A storybook fir: round-bottomed tiers, a lit half, and fat dollops of snow
function fir(g, x, base, h, col, lit, snow, snowShade, r) {
  const side = sunSide(), tiers = h > 36 * U ? 4 : 3, w0 = h * 0.36 * (0.9 + 0.2 * r());
  g.fillStyle = css(mixc(col, [60, 40, 30], 0.5)); g.fillRect(x - h * 0.03, base - h * 0.12, h * 0.06, h * 0.12);
  for (let t = 0; t < tiers; t++) {
    const k = t / tiers, y = base - h * 0.08 - k * h * 0.72, w = w0 * (1 - k * 0.55), top = y - h * 0.42 * (1 - k * 0.2);
    const tier = () => {
      g.beginPath(); g.moveTo(x, top);
      g.quadraticCurveTo(x + w * 0.45, y - (y - top) * 0.45, x + w, y);
      for (let j = 0; j < 3; j++) { const a = x + w - j * (2 * w / 3), b = a - 2 * w / 3; g.quadraticCurveTo((a + b) / 2, y + w * 0.22, b, y); }
      g.quadraticCurveTo(x - w * 0.45, y - (y - top) * 0.45, x, top); g.closePath();
    };
    tier(); g.fillStyle = css(col); g.fill();
    g.save(); tier(); g.clip();
    g.fillStyle = css(lit); g.fillRect(side < 0 ? x - w - 2 : x, top - 2, w + 2, y - top + w * 0.3);
    g.beginPath(); g.moveTo(x - w * 1.1, top - 4);                  // The snow dollop, with a wavy lower edge
    g.lineTo(x + w * 1.1, top - 4);
    const sy = top + (y - top) * 0.52;
    g.lineTo(x + w * 1.1, sy);
    for (let j = 0; j < 3; j++) { const a = x + w * 1.1 - j * (2.2 * w / 3), b = a - 2.2 * w / 3; g.quadraticCurveTo((a + b) / 2, sy + w * (j === 1 ? 0.3 : 0.18), b, sy); }
    g.closePath(); g.fillStyle = css(snowShade); g.fill();
    g.translate(0, -h * 0.03); g.fillStyle = css(snow); g.fill();
    g.restore();
  }
}
function paintSkyPainted(g) {
  skyGradient(g);
  starfield(g, true);
  cloudsPainted(g);
  peaksPainted(g, GROUND - H * 0.15, 6, H * 0.16, H * 0.34, 1, 52);
  peaksPainted(g, GROUND - H * 0.13, 5, H * 0.08, H * 0.2, 0, 51);
  const fb = g.createLinearGradient(0, GROUND - H * 0.24, 0, GROUND - H * 0.12);   // Air between the mountains and the hills
  fb.addColorStop(0, css(pal.fog, 0)); fb.addColorStop(1, css(pal.fog, 0.6));
  g.fillStyle = fb; g.fillRect(0, GROUND - H * 0.24, W, H * 0.12);
  hillsPainted(g, midY, mixc(pal.hill, pal.far, 0.18), mixc(mixc(pal.shade, pal.hill, 0.35), pal.far, 0.3), H * 0.025);
  const rf = rngOf(seed + 61), farCol = mixc(pal.pine, pal.far, 0.5), farLit = mixc(farCol, pal.cloudLit, 0.25);
  for (let x = -10; x < W + 10; x += (6 + rf() * 10) * U) {      // Clumps of small firs along the far hills
    if (fbm1(x / (220 * U) + 2) < 0.5) continue;
    fir(g, x, midY(x) + 5 * U, (9 + rf() * 12) * U, farCol, farLit, mixc(pal.hill, pal.far, 0.1), mixc(pal.shade, pal.far, 0.3), rf);
  }
  hillsPainted(g, hillY, pal.hill, mixc(pal.shade, pal.hill, 0.45), H * 0.035);
  const rp = rngOf(seed + 21), col = mixc(pal.pine, pal.far, 0.3), colLit = mixc(col, pal.glow, 0.18 + 0.12 * pal.warm);
  for (let x = -10; x < W + 10; x += (7 + rp() * 14) * U) {      // Small firs on the near hills, in groves
    if (fbm1(x / (300 * U) + 7) < 0.47) continue;
    if (cabin && Math.abs(x - cabin.x) < 40 * cabin.s) continue;
    fir(g, x, hillY(x) + 5 * U, (14 + rp() * 22) * U, col, colLit, pal.light, pal.shade, rp);
  }
  if (cabin) paintCabin(g);
  const band = g.createLinearGradient(0, GROUND - 30 * U, 0, GROUND);
  band.addColorStop(0, css(pal.pine, 0)); band.addColorStop(1, css(pal.pine, 0.7));
  g.fillStyle = band; g.fillRect(0, GROUND - 30 * U, W, 30 * U + 2);
  const near = pal.pine, nearLit = mixc(pal.pine, pal.glow, 0.16 + 0.14 * pal.warm);
  for (let x = -20; x < W + 30; x += (12 + rp() * 22) * U) {     // Big firs along the forest edge, and round snowy bushes
    const k = fbm1(x / (480 * U) + 3);
    if (k < 0.2) continue;
    if (rp() < 0.22) {
      const bw = (14 + rp() * 16) * U, by = GROUND + 4 * U;
      g.fillStyle = css(near); g.beginPath(); g.ellipse(x, by, bw, bw * 0.7, 0, Math.PI, TAU); g.fill();
      g.fillStyle = css(pal.light); g.beginPath(); g.ellipse(x - sunSide() * bw * 0.1, by - bw * 0.36, bw * 0.85, bw * 0.38, 0, Math.PI, TAU); g.fill();
      continue;
    }
    fir(g, x, GROUND + 10 * U, (34 + rp() * 64) * U * (0.45 + k * 0.95), near, nearLit, pal.light, mixc(pal.shade, pal.snow, 0.2), rp);
  }
  grain(g, 0.05);
}
function paintSky(g) { if (painted()) paintSkyPainted(g); else paintSkyNatural(g); }

/* ---------------------------------------------------------------- The cabin */

function paintCabin(g) {
  const c = cabin, s = c.s, x = c.x, y = c.y, dim = pal.night * 0.5, pt = painted();
  const wood = pt ? [150, 86, 52] : [116, 74, 50], roof = pt ? [176, 58, 48] : [92, 60, 48];
  const wall = css(mixc(mixc(wood, pal.top, dim), pal.far, 0.18)), roofSnow = css(mixc(pal.hill, [255, 255, 255], 0.3));
  g.fillStyle = css(mixc([70, 46, 36], pal.top, dim)); g.fillRect(x + 12 * s, y - 40 * s, 6 * s, 14 * s);   // Chimney
  g.fillStyle = wall; g.fillRect(x - 24 * s, y - 24 * s, 48 * s, 24 * s);
  g.fillStyle = css(mixc(mixc(wood, [40, 24, 18], 0.3), pal.top, dim));
  for (let i = 1; i < 5; i++) g.fillRect(x - 24 * s, y - 24 * s + i * 5 * s, 48 * s, 0.8 * s);   // Logs
  g.fillStyle = css(mixc(roof, pal.top, dim));                                                  // Roof edge under the snow
  g.beginPath(); g.moveTo(x - 30 * s, y - 21 * s); g.lineTo(x, y - 40 * s); g.lineTo(x + 30 * s, y - 21 * s); g.lineTo(x + 30 * s, y - 18.5 * s); g.lineTo(x, y - 37.5 * s); g.lineTo(x - 30 * s, y - 18.5 * s); g.fill();
  g.fillStyle = roofSnow;                                                                        // Thick snow on the roof
  g.beginPath(); g.moveTo(x - 31 * s, y - 22 * s); g.lineTo(x, y - 42 * s); g.lineTo(x + 31 * s, y - 22 * s);
  g.quadraticCurveTo(x + 28 * s, y - 19 * s, x + 22 * s, y - 21.5 * s); g.quadraticCurveTo(x, y - 19 * s, x - 22 * s, y - 21.5 * s); g.quadraticCurveTo(x - 29 * s, y - 19 * s, x - 31 * s, y - 22 * s); g.fill();
  g.fillRect(x + 11 * s, y - 42 * s, 8 * s, 3 * s);
  const lit = 0.18 + 0.82 * pal.night, glass = mixc([60, 72, 96], [255, 196, 110], lit);
  for (const wx of [-15, 7]) { g.fillStyle = css(glass); g.fillRect(x + wx * s, y - 17 * s, 8 * s, 7 * s); g.fillStyle = wall; g.fillRect(x + (wx + 3.6) * s, y - 17 * s, 0.8 * s, 7 * s); }
  g.fillStyle = css(mixc([58, 38, 30], pal.top, dim)); g.fillRect(x - 4 * s, y - 15 * s, 7 * s, 15 * s);
  if (pal.night > 0.15) {                                                                        // Warm light on the snow outside
    g.globalCompositeOperation = 'lighter';
    const f = g.createRadialGradient(x, y - 12 * s, 0, x, y - 12 * s, 46 * s);
    f.addColorStop(0, 'rgba(255,170,80,' + (0.34 * pal.night) + ')'); f.addColorStop(1, 'rgba(255,170,80,0)');
    g.fillStyle = f; g.fillRect(x - 50 * s, y - 60 * s, 100 * s, 70 * s);
    g.globalCompositeOperation = 'source-over';
  }
}

/* ---------------------------------------------------------------- Snowballs in either look */

function paintSnowDisc(g, x, y, r) {
  if (painted()) {                                               // Flat: a lit face, a hard crescent of shade, a bold outline
    g.fillStyle = css(pal.shade); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.save(); g.clip(); g.fillStyle = css(pal.light); g.beginPath(); g.arc(x - r * 0.2, y - r * 0.24, r * 0.92, 0, TAU); g.fill(); g.restore();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(x - r * 0.38, y - r * 0.45, r * 0.2, r * 0.12, -0.6, 0, TAU); g.fill();
    g.strokeStyle = css(mixc(pal.shade, pal.ink, 0.6)); g.lineWidth = Math.max(0.8, 1.2 * U); g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    return;
  }
  const f = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  f.addColorStop(0, css(pal.light)); f.addColorStop(0.65, css(pal.snow)); f.addColorStop(1, css(pal.shade));
  g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = css(pal.ink, 0.35); g.lineWidth = Math.max(0.6, 0.8 * U); g.stroke();
}
