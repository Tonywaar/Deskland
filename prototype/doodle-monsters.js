'use strict';

/* Deskland · Doodle Monsters: the character set for doodle.html?set=monsters.
   Original rough-edged monster doodles in the same marker style as Doodle Art: one-eyed brutes, a mummy,
   an alien, a screaming ghost, a bat, a pirate, an all-seeing pyramid, a scarred alley cat, a skull and bones,
   and more. Many have one eye, heavy droopy or angry lids, screaming mouths, or rows of sharp teeth.
   doodle.js calls DOODLE_MONSTERS() once while it starts. The pen helpers, pal, P, LW, LD, LOOKS and TAU
   come from doodle.js, so this file only adds drawing code. Holes (mouths, sockets, wings, hair) use pal.hole,
   so they stay dark on the dark paper too, and teeth on them use pal.onHole.
   Each character is drawn in a 256-unit box centred on (0, 0) and stays inside ±124. */

window.DOODLE_MONSTERS = function () {
  const OPEN = [0, 0];
  // Accent strokes and dots fall back to ink when color fills are off, so the detail stays visible as line art.
  const accentInk = () => (P.color ? pal.accent : pal.ink);
  const accentGlow = () => (P.color ? pal.accent : pal.onHole);

  // A white eye with a pupil that glances and a heavy lid.
  // lid: share of the eye under the lid (0 open, 0.5 droopy). tilt: lid slope; positive lowers the right end.
  function mEye(g, x, y, r, blink, lk, lid, tilt, iris) {
    lid = lid || 0; tilt = tilt || 0; lk = lk || OPEN;
    if (blink) {
      g.beginPath(); g.moveTo(x - r, y + r * 0.15 - tilt * r * 0.5); g.quadraticCurveTo(x, y + r * 0.7, x + r, y + r * 0.15 + tilt * r * 0.5);
      stroke(g, LD * 1.2);
      return;
    }
    g.beginPath(); circ(g, x, y, r); g.fillStyle = pal.paper; g.fill();
    const px = x + lk[0] * r * 0.36, py = y + lk[1] * r * 0.28 + lid * r * 0.45;
    if (iris) { g.beginPath(); circ(g, px, py, r * 0.58); g.fillStyle = pal.accent; g.fill(); stroke(g, LD * 0.7); }
    dot(g, px, py, r * (iris ? 0.3 : 0.44));
    dot(g, px + r * 0.14, py - r * 0.16, r * 0.11, 0);
    if (lid > 0) {
      const ly = y - r + 2 * r * lid;
      g.save();
      g.beginPath(); circ(g, x, y, r); g.clip();
      g.beginPath();
      g.moveTo(x - r - 2, y - r - 2); g.lineTo(x + r + 2, y - r - 2);
      g.lineTo(x + r + 2, ly + tilt * r); g.lineTo(x - r - 2, ly - tilt * r); g.closePath();
      g.fillStyle = pal.paper; g.fill();
      g.beginPath(); g.moveTo(x - r - 2, ly - tilt * r); g.lineTo(x + r + 2, ly + tilt * r); stroke(g, LD * 1.3);
      g.restore();
    }
    g.beginPath(); circ(g, x, y, r); stroke(g, LD);
  }
  // A row of sharp teeth along a gum line. pt(t) gives the gum point for t in 0..1; h is the tooth length (negative points up).
  function fangs(g, pt, n, h) {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = pt(i / n), b = pt((i + 1) / n), m = pt((i + 0.5) / n);
      g.moveTo(a[0], a[1]); g.lineTo(m[0], m[1] + h); g.lineTo(b[0], b[1]); g.closePath();
    }
    g.fillStyle = pal.onHole; g.fill();
    g.strokeStyle = pal.ink; g.lineWidth = LD * 0.75; g.stroke();
  }
  // One pointed tooth from a gum segment (x0..x1 at y) to a tip.
  function tusk(g, x0, x1, y, tx, ty) {
    g.beginPath(); g.moveTo(x0, y); g.lineTo(tx, ty); g.lineTo(x1, y); g.closePath();
    g.fillStyle = pal.onHole; g.fill(); stroke(g, LD * 0.8);
  }
  // A mouth: ink inside, an optional accent tongue clipped to it, then the outline.
  function maw(g, build, tongue) {
    g.beginPath(); build(); g.fillStyle = pal.hole; g.fill();
    if (tongue) {
      g.save(); g.beginPath(); build(); g.clip();
      g.beginPath(); tongue(); g.fillStyle = pal.accent; g.fill();
      g.restore();
    }
    g.beginPath(); build(); stroke(g, LD);
  }
  // A striped tube: outline, paper core, then bands across it (accent with color fills, ink without).
  function stripeTube(g, w, build) {
    g.beginPath(); build();
    g.strokeStyle = pal.ink; g.lineWidth = w; g.stroke();
    g.strokeStyle = pal.paper; g.lineWidth = w - LD * 2; g.stroke();
    g.setLineDash([w * 0.55, w * 0.55]); g.lineCap = 'butt';
    g.strokeStyle = accentInk(); g.lineWidth = w - LD * 2; g.stroke();
    g.setLineDash([]); g.lineCap = 'round';
  }
  // Stitches: a line with short ticks across it.
  function stitches(g, x0, y0, x1, y1, n) {
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L * 7, ny = dx / L * 7;
    for (let i = 1; i <= n; i++) { const t = i / (n + 1), x = x0 + dx * t, y = y0 + dy * t; g.moveTo(x - nx, y - ny); g.lineTo(x + nx, y + ny); }
    stroke(g, LD * 0.8);
  }
  function drop(g, x, y, s, f) {
    g.beginPath(); g.moveTo(x, y - s); g.quadraticCurveTo(x + s * 0.9, y + s * 0.35, x, y + s * 0.8); g.quadraticCurveTo(x - s * 0.9, y + s * 0.35, x, y - s);
    shape(g, f, LD * 0.8);
  }
  // A dark mass with an outline: wings, hair, patches, sockets.
  function hole(g, w) { g.fillStyle = pal.hole; g.fill(); stroke(g, w || LD); }
  function bags(g, x, y, w) { g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y + w * 0.5, x + w, y); stroke(g, LD * 0.75); }

  return [
    { name: 'mummy', blink: true, eyes: [-64, -50, 64, -10], draw(g, b) {
      g.beginPath(); g.moveTo(56, -64); g.quadraticCurveTo(98, -76, 116, -108); g.lineTo(100, -114); g.quadraticCurveTo(88, -92, 54, -84); g.closePath();
      shape(g, 0, LD);
      const body = () => rrect(g, -74, -96, 148, 186, 46);
      g.beginPath(); body(); g.fillStyle = pal.paper; g.fill();
      g.save(); g.beginPath(); body(); g.clip();
      g.beginPath();
      for (const r of [[-92, -78], [-72, -64], [-4, -12], [12, 22], [30, 40], [48, 50], [64, 76], [82, 88]]) {
        g.moveTo(-82, r[0]); g.quadraticCurveTo(0, (r[0] + r[1]) / 2 + 7, 82, r[1]);
      }
      g.moveTo(-82, 36); g.lineTo(-30, 47); g.moveTo(82, 62); g.lineTo(32, 57);
      stroke(g, LD * 0.85);
      g.restore();
      g.beginPath(); rrect(g, -64, -50, 128, 38, 14); hole(g);
      if (b) {
        g.beginPath(); g.moveTo(-38, -30); g.lineTo(-14, -30); g.moveTo(14, -30); g.lineTo(32, -30);
        g.strokeStyle = pal.onHole; g.lineWidth = LD; g.stroke();
      } else {
        g.beginPath(); circ(g, -26, -31, 12); circ(g, 23, -30, 8.5); g.fillStyle = pal.onHole; g.fill();
        g.beginPath(); circ(g, -26, -31, 8); circ(g, 23, -30, 5.5); g.fillStyle = accentGlow(); g.fill();
        g.beginPath(); circ(g, -26, -31, 4.5); circ(g, 23, -30, 3.2); g.fillStyle = pal.hole; g.fill();
      }
      g.beginPath(); body(); stroke(g, LW);
    } },
    { name: 'alien', blink: true, eyes: [-70, -40, 70, 28], draw(g, b) {
      g.beginPath();
      g.moveTo(0, 98); g.bezierCurveTo(-48, 92, -94, 30, -92, -30);
      g.bezierCurveTo(-90, -100, 90, -100, 92, -30); g.bezierCurveTo(94, 30, 48, 92, 0, 98); g.closePath();
      shape(g);
      g.beginPath(); g.moveTo(-16, -60); g.quadraticCurveTo(0, -54, 16, -60); g.moveTo(-26, -72); g.quadraticCurveTo(0, -64, 26, -72); stroke(g, LD * 0.75);
      for (const s of [-1, 1]) {
        if (b) { g.beginPath(); g.moveTo(s * 12, 12); g.quadraticCurveTo(s * 38, 10, s * 64, -12); stroke(g, LD * 1.4); continue; }
        g.beginPath(); ell(g, s * 37, 0, 31, 15, -s * 0.45); g.fillStyle = pal.ink; g.fill();
        dot(g, s * 30, -5, 4.5, 0);
      }
      g.beginPath(); g.moveTo(-62, -34); g.lineTo(-18, -18); g.moveTo(62, -34); g.lineTo(18, -18); stroke(g, LD * 1.2);
      dot(g, -5, 38, 2.8); dot(g, 5, 38, 2.8);
      g.beginPath(); g.moveTo(-16, 62); g.quadraticCurveTo(0, 54, 16, 62); stroke(g, LD);
    } },
    { name: 'wail', blink: true, eyes: [-50, -52, 50, -10], draw(g, b) {
      tube(g, 18, () => { g.moveTo(-50, 4); g.quadraticCurveTo(-82, -2, -86, -36); });
      tube(g, 18, () => { g.moveTo(50, 14); g.quadraticCurveTo(88, 10, 94, -18); });
      hand(g, -88, -46, 15, -0.45); hand(g, 96, -28, 14, 0.5);
      g.beginPath();
      g.moveTo(-62, 92); g.lineTo(-62, -30); g.arc(0, -30, 62, Math.PI, 0); g.lineTo(62, 92);
      g.lineTo(44, 72); g.lineTo(30, 100); g.lineTo(14, 74); g.lineTo(0, 102); g.lineTo(-14, 74); g.lineTo(-30, 100); g.lineTo(-44, 72); g.closePath();
      shape(g);
      brow(g, -24, -56, 13, -0.35); brow(g, 24, -56, 13, 0.35);
      mEye(g, -24, -30, 15, b, OPEN, 0.5, -0.25); mEye(g, 24, -30, 15, b, OPEN, 0.5, 0.25);
      maw(g, () => ell(g, 0, 32, 22, 36), () => ell(g, 0, 64, 15, 11));
    } },
    { name: 'bat', blink: true, look: true, eyes: [-36, -30, 36, 6], draw(g, b, lk) {
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(s * 30, -22); g.lineTo(s * 84, -60); g.lineTo(s * 122, -42);
        g.quadraticCurveTo(s * 104, -22, s * 110, 4); g.quadraticCurveTo(s * 90, -6, s * 78, 16);
        g.quadraticCurveTo(s * 62, 2, s * 48, 26); g.lineTo(s * 30, 22); g.closePath();
        hole(g);
        g.beginPath(); g.moveTo(s * 40, -8); g.lineTo(s * 84, -54); g.moveTo(s * 40, -8); g.lineTo(s * 106, 0); g.moveTo(s * 40, -8); g.lineTo(s * 76, 12);
        g.strokeStyle = pal.onHole; g.lineWidth = LD * 0.6; g.stroke();
        g.beginPath(); g.moveTo(s * 12, -40); g.lineTo(s * 30, -88); g.lineTo(s * 44, -30); g.closePath(); shape(g);
        g.beginPath(); g.moveTo(s * 22, -42); g.lineTo(s * 30, -70); g.lineTo(s * 36, -40); g.closePath(); g.fillStyle = pal.accent; g.fill();
      }
      g.beginPath(); ell(g, 0, 0, 50, 46); shape(g);
      g.beginPath(); g.moveTo(-24, 34); for (let i = 1; i <= 8; i++) g.lineTo(-24 + i * 6, i % 2 ? 28 : 34); stroke(g, LD * 0.7);
      g.beginPath(); for (const s of [-1, 1]) { g.moveTo(s * 18, 44); g.lineTo(s * 14, 58); g.moveTo(s * 18, 44); g.lineTo(s * 22, 58); } stroke(g, LD);
      brow(g, -18, -28, 12, 0.5); brow(g, 18, -28, 12, -0.5);
      mEye(g, -18, -12, 12, b, lk, 0.4, 0.35, true); mEye(g, 18, -12, 12, b, lk, 0.4, -0.35, true);
      g.beginPath(); g.moveTo(-16, 15); g.quadraticCurveTo(0, 22, 16, 15); stroke(g, LD);
      tusk(g, -12, -4, 17, -8, 31); tusk(g, 4, 12, 17, 8, 31);
    } },
    { name: 'pirate', blink: true, look: true, eyes: [-50, -26, -6, 16], draw(g, b, lk) {
      g.beginPath(); g.moveTo(62, -40); g.quadraticCurveTo(94, -50, 112, -24); g.quadraticCurveTo(92, -26, 66, -22); g.closePath(); shape(g, 1, LD);
      g.beginPath(); g.moveTo(62, -36); g.quadraticCurveTo(84, -64, 104, -66); g.quadraticCurveTo(90, -46, 70, -26); g.closePath(); shape(g, 1, LD);
      const head = () => circ(g, 0, 10, 76);
      g.beginPath(); head(); g.fillStyle = pal.paper; g.fill();
      g.save(); g.beginPath(); head(); g.clip();
      const band = () => { g.moveTo(-90, -22); g.quadraticCurveTo(0, -52, 90, -22); g.lineTo(90, -80); g.lineTo(-90, -80); g.closePath(); };
      g.beginPath(); band(); g.fillStyle = pal.accent; g.fill();
      g.beginPath(); for (const p of [[-46, -46], [-14, -58], [20, -54], [50, -44], [-30, -30], [2, -40], [34, -34]]) circ(g, p[0], p[1], 5);
      g.fillStyle = P.color ? pal.paper : pal.ink; g.fill();
      g.beginPath(); g.moveTo(-90, -22); g.quadraticCurveTo(0, -52, 90, -22); stroke(g, LD);
      g.restore();
      g.beginPath(); head(); stroke(g, LW);
      g.beginPath(); g.moveTo(-14, -38); g.lineTo(26, -4); g.lineTo(74, 30); stroke(g, LD);
      g.beginPath(); ell(g, 28, -2, 22, 18, 0.15); hole(g);
      brow(g, -28, -24, 14, 0.4);
      mEye(g, -28, -2, 15, b, lk, 0.32, 0.3);
      stitches(g, -60, 12, -40, 42, 3);
      g.beginPath(); g.moveTo(2, 2); g.quadraticCurveTo(-14, 24, 4, 26); stroke(g, LD);
      maw(g, () => { g.moveTo(-32, 42); g.quadraticCurveTo(0, 74, 38, 36); g.quadraticCurveTo(0, 54, -32, 42); g.closePath(); });
      g.beginPath(); rrect(g, -16, 45, 10, 9, 2); g.fillStyle = pal.onHole; g.fill(); stroke(g, LD * 0.6);
      g.beginPath(); rrect(g, 8, 44, 10, 10, 2); shape(g, 1, LD * 0.6);
      for (const p of [[-20, 70], [-8, 76], [6, 76], [18, 70], [-12, 84], [10, 84], [-2, 90]]) dot(g, p[0], p[1], 2.4);
      g.beginPath(); circ(g, -74, 34, 9); stroke(g, LD);
    } },
    { name: 'pyramid', blink: true, look: true, eyes: [-56, -24, 56, 46], draw(g, b, lk) {
      g.beginPath();
      for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.32; g.moveTo(Math.cos(a) * 18, -112 + Math.sin(a) * 18 + 18); g.lineTo(Math.cos(a) * 30, -112 + Math.sin(a) * 30 + 18); }
      stroke(g, LD * 0.8);
      const tri = () => { g.moveTo(0, -104); g.lineTo(112, 86); g.lineTo(-112, 86); g.closePath(); };
      g.beginPath(); tri(); g.fillStyle = pal.paper; g.fill();
      g.save(); g.beginPath(); tri(); g.clip();
      g.beginPath(); g.moveTo(0, -104); g.lineTo(30, -54); g.lineTo(-30, -54); g.closePath(); g.fillStyle = pal.accent; g.fill(); stroke(g, LD);
      g.beginPath();
      for (let y = -54, row = 0; y < 86; y += 24, row++) {
        g.moveTo(-120, y); g.lineTo(120, y);
        for (let x = -120 + (row % 2) * 16; x < 120; x += 32) { if (Math.abs(x) < 70 && y > -40 && y < 60) continue; g.moveTo(x, y); g.lineTo(x, y + 24); }
      }
      stroke(g, LD * 0.7);
      g.beginPath(); ell(g, 0, 12, 66, 40); g.fillStyle = pal.paper; g.fill();
      g.restore();
      g.beginPath();
      for (let i = 0; i < 9; i++) { const a = Math.PI * (0.06 + i * 0.11); g.moveTo(Math.cos(a) * 54, 14 + Math.sin(a) * 30); g.lineTo(Math.cos(a) * 64, 14 + Math.sin(a) * 36); }
      stroke(g, LD * 0.8);
      const eye = () => { g.moveTo(-48, 12); g.quadraticCurveTo(0, -28, 48, 12); g.quadraticCurveTo(0, 52, -48, 12); g.closePath(); };
      if (b) {
        g.beginPath(); g.moveTo(-48, 12); g.quadraticCurveTo(0, 40, 48, 12); stroke(g, LD * 1.3);
        g.beginPath(); for (const x of [-26, -9, 9, 26]) { g.moveTo(x, 24); g.lineTo(x * 1.2, 36); } stroke(g, LD * 0.9);
      } else {
        g.beginPath(); eye(); g.fillStyle = pal.paper; g.fill();
        g.save(); g.beginPath(); eye(); g.clip();
        const px = lk[0] * 14, py = 12 + lk[1] * 6;
        g.beginPath(); circ(g, px, py, 18); g.fillStyle = pal.accent; g.fill(); stroke(g, LD * 0.8);
        dot(g, px, py, 9); dot(g, px + 3, py - 4, 3, 0);
        g.restore();
        g.beginPath(); eye(); stroke(g, LD * 1.1);
      }
      g.beginPath(); g.moveTo(-46, -18); g.lineTo(0, -4); g.lineTo(46, -18); stroke(g, LD * 1.3);
      g.beginPath(); tri(); stroke(g, LW);
    } },
    { name: 'tomcat', blink: true, look: true, eyes: [-54, -36, -8, 10], draw(g, b, lk) {
      g.beginPath(); g.moveTo(-82, -20); g.lineTo(-76, -106); g.lineTo(-60, -86); g.lineTo(-48, -98); g.lineTo(-20, -56); g.closePath(); shape(g);
      g.beginPath(); g.moveTo(-68, -36); g.lineTo(-67, -82); g.lineTo(-40, -58); g.closePath(); g.fillStyle = pal.accent; g.fill();
      g.beginPath(); g.moveTo(82, -20); g.lineTo(74, -92); g.lineTo(58, -98); g.lineTo(20, -56); g.closePath(); shape(g);
      g.beginPath(); g.moveTo(68, -36); g.lineTo(64, -82); g.lineTo(40, -58); g.closePath(); g.fillStyle = pal.accent; g.fill();
      g.beginPath(); ell(g, 0, 10, 94, 68); shape(g);
      g.beginPath(); g.moveTo(-14, -52); g.lineTo(-8, -38); g.moveTo(2, -56); g.lineTo(2, -42); g.moveTo(16, -52); g.lineTo(10, -38); stroke(g, LD * 0.8);
      brow(g, -32, -36, 17, 0.42); brow(g, 34, -32, 17, -0.42);
      mEye(g, -32, -12, 17, b, lk, 0.4, 0.38);
      g.beginPath(); g.moveTo(16, -12); g.quadraticCurveTo(34, -8, 52, -16); stroke(g, LD * 1.4);
      stitches(g, 42, -46, 26, 18, 3);
      g.beginPath(); g.moveTo(-9, 4); g.lineTo(9, 4); g.lineTo(0, 15); g.closePath(); shape(g, 1, LD * 0.8);
      const lip = x => 26 + 26 * (1 - (x / 44) * (x / 44));
      maw(g, () => { g.moveTo(-44, 26); g.quadraticCurveTo(-20, 20, 0, 24); g.quadraticCurveTo(20, 20, 44, 26); g.quadraticCurveTo(0, 78, -44, 26); g.closePath(); },
        () => ell(g, 4, 54, 16, 9));
      fangs(g, t => [-34 + 68 * t, 24], 6, 9);
      tusk(g, -30, -20, 24, -25, 46); tusk(g, 20, 30, 24, 25, 46);
      fangs(g, t => { const x = -26 + 52 * t; return [x, lip(x) - 2]; }, 5, -8);
      g.beginPath();
      for (const s of [-1, 1]) { g.moveTo(s * 52, 22); g.lineTo(s * 80, 16); g.lineTo(s * 108, 24); g.moveTo(s * 54, 32); g.lineTo(s * 84, 34); g.lineTo(s * 104, 44); }
      stroke(g, LD * 0.7);
      g.save(); g.translate(-62, 34);
      for (const a of [0.6, -0.6]) { g.save(); g.rotate(a); g.beginPath(); rrect(g, -17, -6, 34, 12, 4); shape(g, 0, LD * 0.7); g.restore(); }
      dot(g, -3, -1, 1.6); dot(g, 3, 1, 1.6);
      g.restore();
    } },
    { name: 'brute', blink: true, look: true, eyes: [-34, -74, 34, -6], draw(g, b, lk) {
      g.beginPath(); ell(g, -90, -14, 14, 22); shape(g); g.beginPath(); ell(g, 90, -14, 14, 22); shape(g);
      for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 30, -80); g.quadraticCurveTo(s * 40, -114, s * 60, -114); g.lineTo(s * 56, -80); g.closePath(); shape(g, 1, LD); }
      g.beginPath(); rrect(g, -86, -88, 172, 150, 34); shape(g);
      g.beginPath(); g.moveTo(-34, -78); g.quadraticCurveTo(0, -86, 34, -78); stroke(g, LD * 1.6);
      mEye(g, 0, -42, 28, b, lk, 0.5, 0);
      bags(g, 0, -8, 22);
      g.beginPath(); rrect(g, -94, 22, 188, 70, 26); shape(g);
      fangs(g, t => [-60 + 120 * t, 24], 6, -18);
      tusk(g, -82, -64, 24, -76, -16); tusk(g, 64, 82, 24, 76, -16);
      for (const p of [[-40, 56], [-24, 66], [-6, 58], [14, 68], [32, 56], [48, 66], [-56, 70], [62, 74]]) dot(g, p[0], p[1], 2.5);
    } },
    { name: 'skull', look: true, eyes: [-56, -44, 56, 12], draw(g, b, lk) {
      for (const a of [0.34, -0.34]) {
        g.save(); g.translate(0, 70); g.rotate(a);
        merge(g, 0, LD, () => { rrect(g, -88, -9, 176, 18, 4); circ(g, -94, -10, 12); circ(g, -94, 10, 12); circ(g, 94, -10, 12); circ(g, 94, 10, 12); });
        g.restore();
      }
      merge(g, 0, LW, () => { circ(g, 0, -26, 76); rrect(g, -46, 18, 92, 62, 18); });
      g.beginPath(); g.moveTo(14, -100); g.lineTo(6, -84); g.lineTo(18, -74); g.lineTo(10, -60); stroke(g, LD * 0.8);
      for (const s of [-1, 1]) {
        g.beginPath(); ell(g, s * 30, -18, 23, 25); hole(g);
        g.beginPath(); circ(g, s * 30 + lk[0] * 8, -18 + lk[1] * 7, 5.5); g.fillStyle = accentGlow(); g.fill();
        g.beginPath(); g.moveTo(s * 64, 4); g.quadraticCurveTo(s * 56, 20, s * 44, 22); stroke(g, LD * 0.7);
      }
      g.beginPath(); heartPath(g, 0, 18, -9); hole(g, LD * 0.7);
      g.beginPath(); rrect(g, -36, 40, 72, 30, 6); shape(g, 0, LD);
      g.beginPath(); for (const x of [-24, -12, 0, 12, 24]) { g.moveTo(x, 40); g.lineTo(x, 70); } g.moveTo(-36, 55); g.lineTo(36, 55); stroke(g, LD * 0.7);
    } },
    { name: 'scream', blink: true, eyes: [-40, -48, 40, -8], draw(g, b) {
      tube(g, 18, () => { g.moveTo(-58, 40); g.quadraticCurveTo(-74, 80, -66, 116); });
      tube(g, 18, () => { g.moveTo(58, 40); g.quadraticCurveTo(74, 80, 66, 116); });
      g.beginPath();
      g.moveTo(0, -104); g.bezierCurveTo(-64, -104, -62, -20, -54, 30); g.bezierCurveTo(-48, 92, 48, 92, 54, 30);
      g.bezierCurveTo(62, -20, 64, -104, 0, -104); g.closePath();
      shape(g);
      g.beginPath(); g.moveTo(-8, -102); g.quadraticCurveTo(-24, -112, -18, -124); g.moveTo(4, -104); g.quadraticCurveTo(8, -116, 0, -124); g.moveTo(14, -100); g.quadraticCurveTo(28, -110, 30, -120); stroke(g, LD);
      brow(g, -22, -52, 12, -0.4); brow(g, 22, -52, 12, 0.4);
      mEye(g, -22, -30, 13, b, OPEN, 0.55, -0.3); mEye(g, 22, -30, 13, b, OPEN, 0.55, 0.3);
      bags(g, -22, -10, 12); bags(g, 22, -10, 12);
      maw(g, () => ell(g, 0, 36, 20, 34), () => ell(g, 0, 64, 13, 10));
      hand(g, -50, 22, 16, 0.15); hand(g, 50, 22, 16, -0.15);
      drop(g, 72, -46, 9, 1); drop(g, 80, -20, 7, 1);
    } },
    { name: 'chomper', blink: true, look: true, eyes: [-40, -124, 16, -72], draw(g, b, lk) {
      g.beginPath(); ell(g, -50, 82, 24, 11); shape(g, 0, LD); g.beginPath(); ell(g, 50, 82, 24, 11); shape(g, 0, LD);
      tube(g, 14, () => { g.moveTo(-6, -56); g.quadraticCurveTo(-22, -80, -12, -94); });
      g.beginPath(); rrect(g, -98, -64, 196, 144, 58); shape(g);
      for (const p of [[-56, -40, 9], [-30, -52, 6], [52, -42, 8], [74, -18, 6]]) { g.beginPath(); circ(g, p[0], p[1], p[2]); shape(g, 1, LD * 0.7); }
      mEye(g, -12, -100, 20, b, lk, 0.38, 0.3);
      maw(g, () => { g.moveTo(-84, -8); g.quadraticCurveTo(0, 6, 84, -8); g.quadraticCurveTo(60, 62, 0, 64); g.quadraticCurveTo(-60, 62, -84, -8); g.closePath(); },
        () => ell(g, 12, 56, 32, 14));
      fangs(g, t => [-74 + 148 * t, -5 + 6 * Math.sin(Math.PI * t)], 9, 20);
      fangs(g, t => { const x = -54 + 108 * t; return [x, 62 - 19 * (x / 50) * (x / 50)]; }, 7, -17);
    } },
    { name: 'stitch', blink: true, eyes: [-48, -36, 48, 6], draw(g, b) {
      g.beginPath(); rrect(g, -94, 30, 26, 18, 4); shape(g, 1, LD); g.beginPath(); rrect(g, 68, 30, 26, 18, 4); shape(g, 1, LD);
      const head = () => rrect(g, -72, -92, 144, 178, 20);
      g.beginPath(); head(); g.fillStyle = pal.paper; g.fill();
      g.save(); g.beginPath(); head(); g.clip();
      g.beginPath(); g.moveTo(-80, -100); g.lineTo(80, -100); g.lineTo(80, -52);
      for (let x = 80, i = 0; x > -80; x -= 16, i++) g.lineTo(x - 8, i % 2 ? -52 : -40);
      g.lineTo(-80, -52); g.closePath(); hole(g);
      g.restore();
      g.beginPath(); head(); stroke(g, LW);
      mEye(g, -26, -14, 15, b, OPEN, 0.55, 0.06); mEye(g, 26, -14, 15, b, OPEN, 0.55, -0.06);
      bags(g, -26, 6, 14); bags(g, 26, 6, 14);
      g.beginPath(); g.moveTo(2, -2); g.lineTo(-6, 20); g.lineTo(6, 22); stroke(g, LD);
      stitches(g, -32, 46, 32, 40, 5);
      stitches(g, 34, 12, 60, 60, 3);
    } },
    { name: 'devil', blink: true, eyes: [-50, -40, 50, -2], draw(g, b) {
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(s * 30, -62); g.quadraticCurveTo(s * 48, -118, s * 92, -112); g.quadraticCurveTo(s * 62, -96, s * 60, -52); g.closePath(); shape(g, 1, LD);
        g.beginPath(); g.moveTo(s * 70, -22); g.lineTo(s * 114, -40); g.lineTo(s * 74, 10); g.closePath(); shape(g);
      }
      g.beginPath(); g.moveTo(-12, 84); g.lineTo(0, 118); g.lineTo(12, 84); g.closePath(); hole(g);
      g.beginPath();
      g.moveTo(-78, -20); g.bezierCurveTo(-82, -92, 82, -92, 78, -20); g.bezierCurveTo(74, 40, 30, 86, 0, 92); g.bezierCurveTo(-30, 86, -74, 40, -78, -20); g.closePath();
      shape(g);
      brow(g, -28, -42, 18, 0.5); brow(g, 28, -42, 18, -0.5);
      mEye(g, -28, -20, 14, b, OPEN, 0.42, 0.4, true); mEye(g, 28, -20, 14, b, OPEN, 0.42, -0.4, true);
      maw(g, () => { g.moveTo(-58, 12); g.quadraticCurveTo(0, 36, 58, 12); g.quadraticCurveTo(0, 96, -58, 12); g.closePath(); });
      fangs(g, t => { const x = -50 + 100 * t; return [x, 24 - 11 * (x / 58) * (x / 58)]; }, 8, 15);
      fangs(g, t => { const x = -36 + 72 * t; return [x, 52 - 40 * (x / 58) * (x / 58)]; }, 6, -13);
      g.beginPath(); g.moveTo(-60, 4); g.quadraticCurveTo(-52, -4, -44, -2); g.moveTo(60, 4); g.quadraticCurveTo(52, -4, 44, -2); stroke(g, LD * 0.7);
    } },
    { name: 'eyeball', blink: true, look: true, eyes: [-80, -84, 80, 72], draw(g, b, lk) {
      tube(g, 14, () => { g.moveTo(-30, 50); g.lineTo(-40, 96); }); tube(g, 14, () => { g.moveTo(30, 50); g.lineTo(40, 96); });
      g.beginPath(); ell(g, -46, 100, 20, 9); shape(g, 0, LD); g.beginPath(); ell(g, 46, 100, 20, 9); shape(g, 0, LD);
      const body = () => circ(g, 0, -6, 76);
      g.beginPath(); body(); g.fillStyle = pal.paper; g.fill();
      g.save(); g.beginPath(); body(); g.clip();
      g.beginPath();
      for (const a of [2.5, 2.9, 3.4, 0.25, 0.7, 1.15, 1.95]) {
        const c = Math.cos(a), s = Math.sin(a), n = 6;
        g.moveTo(c * 78, -6 + s * 78);
        g.quadraticCurveTo(c * 66 - s * n, -6 + s * 66 + c * n, c * 56, -6 + s * 56);
        g.moveTo(c * 66 - s * n * 0.6, -6 + s * 66 + c * n * 0.6); g.lineTo(c * 62 + s * 10, -6 + s * 62 - c * 10);
      }
      g.strokeStyle = accentInk(); g.lineWidth = LD * 0.6; g.stroke();
      const px = lk[0] * 16, py = -2 + lk[1] * 12;
      g.beginPath(); circ(g, px, py, 34); g.fillStyle = pal.accent; g.fill(); stroke(g, LD);
      dot(g, px, py, 16); dot(g, px + 6, py - 8, 5, 0);
      const ly = b ? 30 : -44;
      g.beginPath(); g.moveTo(-90, -90); g.lineTo(90, -90); g.lineTo(90, ly - 10); g.lineTo(-90, ly + 10); g.closePath(); g.fillStyle = pal.paper; g.fill();
      g.beginPath(); g.moveTo(-90, ly + 10); g.lineTo(90, ly - 10); stroke(g, LD * 1.3);
      g.restore();
      g.beginPath(); for (const x of [-40, -16, 8, 32]) { const y = ly + 10 - (x + 90) / 180 * 20; g.moveTo(x, y); g.lineTo(x - 4, y + 12); } stroke(g, LD * 0.8);
      g.beginPath(); body(); stroke(g, LW);
    } },
    { name: 'jelly', blink: true, look: true, eyes: [-30, -60, 30, -4], draw(g, b, lk) {
      for (const x of [-48, -16, 16, 48]) {
        const d = x < 0 ? -1 : 1;
        stripeTube(g, 18, () => { g.moveTo(x, 18); g.bezierCurveTo(x + d * 10, 50, x - d * 14, 76, x + d * 6, 112); });
      }
      g.beginPath();
      g.moveTo(-86, 26); g.bezierCurveTo(-90, -112, 90, -112, 86, 26);
      for (let i = 0; i < 6; i++) { const x0 = 86 - i * (172 / 6), x1 = x0 - 172 / 6; g.quadraticCurveTo((x0 + x1) / 2, 44, x1, 26); }
      g.closePath(); shape(g);
      for (const x of [-60, -36, -12, 12, 36, 60]) { g.beginPath(); circ(g, x, 12, 5); shape(g, 1, LD * 0.6); }
      mEye(g, 0, -32, 22, b, lk, 0.45, 0);
      g.beginPath(); g.moveTo(-22, -2); g.quadraticCurveTo(0, 8, 22, -2); stroke(g, LD);
      tusk(g, -14, -6, 2, -10, 14); tusk(g, 6, 14, 2, 10, 14);
    } },
    { name: 'spider', blink: true, look: true, eyes: [-42, -36, 42, 12], draw(g, b, lk) {
      for (const s of [-1, 1]) {
        for (const [y0, ky, fy] of [[-26, -80, -40], [-6, -56, 6], [16, -30, 52], [36, -4, 98]]) {
          tube(g, 11, () => { g.moveTo(s * 40, y0); g.lineTo(s * 90, ky); g.lineTo(s * 118, fy); });
        }
      }
      g.beginPath(); ell(g, 0, 6, 72, 64); shape(g);
      g.beginPath(); for (const a of [-2.6, -2.2, -1.8, -1.35, -0.95, -0.55]) { g.moveTo(Math.cos(a) * 66, 6 + Math.sin(a) * 58); g.lineTo(Math.cos(a) * 80, 6 + Math.sin(a) * 72); } stroke(g, LD * 0.7);
      g.beginPath(); g.moveTo(-9, -54); g.lineTo(9, -54); g.lineTo(-9, -36); g.lineTo(9, -36); g.closePath(); shape(g, 1, LD * 0.7);
      for (const p of [[-34, -24, 6], [34, -24, 6], [-40, -2, 5], [40, -2, 5]]) { dot(g, p[0], p[1], p[2]); dot(g, p[0] + 1.5, p[1] - 2, 1.6, 0); }
      brow(g, -14, -30, 12, 0.4); brow(g, 14, -30, 12, -0.4);
      mEye(g, 0, -8, 20, b, lk, 0.3, 0);
      g.beginPath(); g.moveTo(-18, 26); g.quadraticCurveTo(0, 32, 18, 26); stroke(g, LD);
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(s * 22, 30); g.quadraticCurveTo(s * 28, 54, s * 10, 64); g.quadraticCurveTo(s * 14, 46, s * 8, 32); g.closePath(); shape(g, 0, LD * 0.8);
      }
    } },
    { name: 'vamp', blink: true, eyes: [-42, -26, 42, 8], draw(g, b) {
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(s * 26, 62); g.lineTo(s * 112, -40); g.lineTo(s * 100, 94); g.closePath(); hole(g);
        g.beginPath(); g.moveTo(s * 44, 62); g.lineTo(s * 100, -10); g.lineTo(s * 92, 82); g.closePath(); g.fillStyle = pal.accent; g.fill();
        g.beginPath(); g.moveTo(s * 56, -16); g.lineTo(s * 98, -42); g.lineTo(s * 60, 16); g.closePath(); shape(g);
      }
      const head = () => ell(g, 0, 2, 64, 84);
      g.beginPath(); head(); g.fillStyle = pal.paper; g.fill();
      g.save(); g.beginPath(); head(); g.clip();
      g.beginPath(); g.moveTo(-80, -100); g.lineTo(80, -100); g.lineTo(80, -30); g.lineTo(70, -38);
      g.quadraticCurveTo(30, -58, 0, -26); g.quadraticCurveTo(-30, -58, -70, -38); g.lineTo(-80, -30); g.closePath();
      hole(g);
      g.beginPath(); g.moveTo(-40, -70); g.quadraticCurveTo(-20, -78, -6, -64); g.strokeStyle = pal.onHole; g.lineWidth = LD * 0.8; g.stroke();
      g.restore();
      g.beginPath(); head(); stroke(g, LW);
      brow(g, -26, -22, 13, 0.4); brow(g, 26, -22, 13, -0.4);
      mEye(g, -24, -4, 12, b, OPEN, 0.52, 0.22, true); mEye(g, 24, -4, 12, b, OPEN, 0.52, -0.22, true);
      bags(g, -24, 12, 11); bags(g, 24, 12, 11);
      g.beginPath(); g.moveTo(0, 4); g.lineTo(-4, 24); g.lineTo(4, 25); stroke(g, LD * 0.8);
      g.beginPath(); g.moveTo(-24, 42); g.quadraticCurveTo(0, 50, 28, 38); stroke(g, LD);
      tusk(g, -16, -7, 44, -11, 60); tusk(g, 8, 17, 43, 13, 58);
      drop(g, 13, 68, 6, 1);
      g.beginPath(); g.moveTo(-4, 74); g.quadraticCurveTo(0, 80, 4, 74); stroke(g, LD * 0.7);
    } },
    { name: 'licker', blink: true, eyes: [-30, -84, 30, -32], draw(g, b) {
      g.beginPath(); rrect(g, -72, -98, 144, 192, 64); shape(g);
      brow(g, 0, -88, 22, 0);
      mEye(g, 0, -58, 23, b, OPEN, 0.55, 0);
      maw(g, () => { g.moveTo(-58, -14); g.quadraticCurveTo(0, 4, 58, -14); g.quadraticCurveTo(52, 58, 0, 60); g.quadraticCurveTo(-52, 58, -58, -14); g.closePath(); });
      g.beginPath(); rrect(g, -44, -10, 88, 14, 5); g.fillStyle = pal.onHole; g.fill(); stroke(g, LD);
      g.beginPath(); for (let i = 1; i < 7; i++) { const x = -44 + i * 88 / 7; g.moveTo(x, -10); g.lineTo(x, 4); } stroke(g, LD * 0.7);
      fangs(g, t => { const x = -48 + 26 * t; return [x, 58 - 30 * (x / 54) * (x / 54)]; }, 2, -12);
      fangs(g, t => { const x = 22 + 26 * t; return [x, 58 - 30 * (x / 54) * (x / 54)]; }, 2, -12);
      g.beginPath(); g.moveTo(-20, 36); g.lineTo(-20, 98); g.quadraticCurveTo(0, 124, 20, 98); g.lineTo(20, 36); g.closePath(); shape(g, 1, LD);
      g.beginPath(); g.moveTo(0, 50); g.lineTo(0, 96); stroke(g, LD * 0.7);
      drop(g, -34, 76, 7, 0);
    } },
  ];
};
