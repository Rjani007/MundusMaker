// Furniture and props, drawn from above: what fills the rooms of a building
// map, dresses dungeons and outdoor maps, and can be placed by hand on any of
// them. A piece is { kind, x, y, w, d, rot }: its top-left cell, its size
// across and front to back before turning, and quarter turns clockwise.

import { hash, SURFACE_CELL } from './surfaces.js';
import { drawTree, LEAVES } from './trees.js';

const LINE = '#3d2817';
const TONES = ['#a4483c', '#4f6d8f', '#64805a'];

// Drawn in cell units with the back edge along y = 0: g.box, g.disc and g.line
// fill and outline; w and d are the piece's size.

function pen(ctx) {
  const stroke = (color = LINE, width = 0.045) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); };
  return {
    ctx,
    box(x, y, w, h, fill, r = 0.04, line = LINE) { ctx.beginPath(); ctx.roundRect(x, y, Math.max(0.02, w), Math.max(0.02, h), Math.min(r, w / 2, h / 2)); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (line) stroke(line); },
    disc(x, y, r, fill, line = LINE) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (line) stroke(line); },
    oval(x, y, rx, ry, fill, line = LINE) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (line) stroke(line); },
    line(pts, color = LINE, width = 0.045) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); stroke(color, width); },
    shape(pts, fill, line = LINE) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (line) stroke(line); },
  };
}

const W1 = '#b07f50', W2 = '#8a5f3a', W3 = '#cda273', STONE = '#bab4aa', DARK = '#8f8980', METAL = '#a3a9b1', WHITE = '#f3efe4', GLASS = '#d3e3e8', WATER = '#9dbfcb', GOLD = '#dfb85a', EMBER = '#e07a33', BONE = '#efe7d3', WEB = 'rgba(96,90,110,.6)';

/** Chairs along the sides named in `seats`, tucked under the edge. */
function chairs(g, f, w, d, { stool = false } = {}) {
  const chair = (x, y, rot) => {
    if (stool) { g.disc(x, y, 0.15, W2); return; }
    const c = g.ctx; c.save(); c.translate(x, y); c.rotate(rot);
    g.box(-0.16, -0.13, 0.32, 0.3, W3, 0.05); g.box(-0.18, -0.2, 0.36, 0.09, W2, 0.03);
    c.restore();
  };
  for (const s of f.seats || '') {
    if (s === 'n') for (let i = 0; i < w; i++) chair(i + 0.5, -0.2, 0);
    if (s === 's') for (let i = 0; i < w; i++) chair(i + 0.5, d + 0.2, Math.PI);
    if (s === 'w') for (let i = 0; i < d; i++) chair(-0.2, i + 0.5, -Math.PI / 2);
    if (s === 'e') for (let i = 0; i < d; i++) chair(w + 0.2, i + 0.5, Math.PI / 2);
  }
}
function shelves(g, w, depth, fill, bits, n = 7) {
  g.box(0.02, 0, w - 0.04, depth, fill);
  const count = Math.round(w * n);
  for (let i = 0; i < count; i++) {
    const x = 0.08 + (w - 0.16) * i / count, h = depth * (0.45 + 0.35 * hash(i, w * 7));
    g.ctx.fillStyle = bits[Math.floor(hash(i, 31, w) * bits.length)]; g.ctx.fillRect(x, depth * 0.12, (w - 0.16) / count * 0.78, h);
  }
}
const BOOKS = ['#a4483c', '#4f6d8f', '#64805a', '#caa24e', '#7a5a86', '#d9cfb8'];
function bedding(g, w, d, tone, frame = W2) {
  g.box(0.08, 0, w - 0.16, d - 0.1, frame, 0.06);
  g.box(0.13, 0.08, w - 0.26, d - 0.24, WHITE, 0.05, null);
  for (let i = 0; i < w; i++) g.box(i + 0.2, 0.12, 0.6, 0.3, '#fffdf6', 0.1, 'rgba(61,40,23,.45)');
  g.box(0.13, 0.56, w - 0.26, d - 0.74, tone, 0.04);
  g.line([[0.13, 0.7], [w - 0.13, 0.7]], 'rgba(255,255,255,.55)', 0.05);
}
function seatBack(g, w, tone, arms = true) {
  g.box(0.04, 0.02, w - 0.08, 0.68, tone, 0.12);
  g.box(0.04, 0.02, w - 0.08, 0.24, tone, 0.1);
  if (arms) { g.box(0.04, 0.02, 0.17, 0.68, tone, 0.08); g.box(w - 0.21, 0.02, 0.17, 0.68, tone, 0.08); }
  for (let i = 1; i < w; i++) g.line([[i, 0.27], [i, 0.68]], 'rgba(40,25,15,.4)', 0.03);
}
/** A cover color: the one the GM picked, else one of the usual ones. */
const pick = (f, list) => f.color || list[Math.floor(hash(f.x, f.y, 5) * list.length)];

const PIECES = {
  chair: (g) => { g.box(0.32, 0.16, 0.36, 0.34, W3, 0.05); g.box(0.3, 0.08, 0.4, 0.1, W2, 0.03); },
  rug(g, w, d, f) { const tone = f.color || TONES[(f.tone || 0) % 3]; g.ctx.globalAlpha = 0.5; g.box(0.12, 0.12, w - 0.24, d - 0.24, tone, 0.03, null); g.ctx.globalAlpha = 0.75; g.box(0.24, 0.24, w - 0.48, d - 0.48, null, 0.02, '#f0e4c8'); g.ctx.globalAlpha = 0.5; g.box(0.12, 0.12, w - 0.24, d - 0.24, null, 0.03, tone); },
  bed: (g, w, d, f) => bedding(g, w, d, pick(f, TONES)),
  doublebed: (g, w, d, f) => bedding(g, w, d, pick(f, TONES)),
  bunk(g, w, d) { bedding(g, w, d, '#8b8f79'); g.line([[0.92, 0.7], [0.92, 1.5]], W2, 0.09); },
  hospitalbed(g, w, d) { bedding(g, w, d, '#dfe7e6', METAL); g.line([[0.13, 1.05], [w - 0.13, 1.05]], '#8fb0bf', 0.08); },
  pallet(g, w, d) { g.box(0.12, 0.06, w - 0.24, d - 0.18, '#c9b98d', 0.08); g.box(0.2, 0.12, 0.5, 0.24, '#e5dbbf', 0.08); },
  cot(g) { g.box(0.16, 0.08, 0.68, 0.74, W3, 0.05); g.box(0.24, 0.16, 0.52, 0.58, WHITE, 0.05); },
  wardrobe(g, w) { g.box(0.04, 0, w - 0.08, 0.56, W2); g.line([[w / 2, 0.06], [w / 2, 0.56]]); g.disc(w / 2 - 0.07, 0.48, 0.025, GOLD, null); g.disc(w / 2 + 0.07, 0.48, 0.025, GOLD, null); },
  chest(g) { g.box(0.14, 0.04, 0.72, 0.5, W1); g.line([[0.14, 0.2], [0.86, 0.2]]); g.box(0.45, 0.17, 0.1, 0.13, GOLD, 0.02); },
  trunk(g) { g.box(0.12, 0.04, 0.76, 0.5, '#7b4f3a', 0.07); for (const x of [0.3, 0.7]) g.line([[x, 0.04], [x, 0.54]], GOLD, 0.05); },
  toychest(g) { g.box(0.14, 0.04, 0.72, 0.46, '#8fae9b'); g.disc(0.35, 0.62, 0.08, TONES[0]); g.box(0.55, 0.58, 0.14, 0.14, TONES[1]); },
  horse(g) { g.line([[0.25, 0.7], [0.5, 0.78], [0.75, 0.7]], W2, 0.07); g.oval(0.5, 0.45, 0.22, 0.12, W3); g.disc(0.74, 0.32, 0.09, W3); },
  dummy(g) { g.disc(0.5, 0.35, 0.16, '#d8c3a4'); g.line([[0.5, 0.5], [0.5, 0.75]], W2, 0.06); },
  roundtable(g, w, d, f) { chairs(g, f, w, d); g.disc(0.5, 0.5, 0.4, W1); g.disc(0.5, 0.5, 0.29, null, 'rgba(61,40,23,.3)'); },
  cardtable(g, w, d, f) { chairs(g, f, w, d); g.box(0.12, 0.12, 0.76, 0.76, W2, 0.06); g.box(0.2, 0.2, 0.6, 0.6, '#5d8464', 0.03, null); g.box(0.3, 0.34, 0.12, 0.17, WHITE, 0.01); g.box(0.56, 0.5, 0.12, 0.17, WHITE, 0.01); },
  longtable(g, w, d, f) { chairs(g, f, w, d); g.box(0.06, 0.12, w - 0.12, d - 0.24, W1, 0.06); g.line([[0.16, d / 2], [w - 0.16, d / 2]], 'rgba(61,40,23,.3)', 0.035); for (let i = 0; i < w; i++) g.disc(i + 0.5, d > 1 ? 0.42 : 0.36, 0.07, WHITE, 'rgba(61,40,23,.45)'); },
  hightable(g, w, d) { g.box(0, 0, w, d - 0.1, 'rgba(150,120,85,.35)', 0.03, 'rgba(61,40,23,.45)'); for (let i = 0; i < w; i++) { g.box(i + 0.3, 0.3, 0.4, 0.4, W2, 0.05); g.box(i + 0.28, 0.2, 0.44, 0.12, TONES[0], 0.03); } g.box(0.06, 0.95, w - 0.12, 0.62, W1, 0.04); },
  worktable(g, w, d, f) { g.box(0.08, 0.14, w - 0.16, d - 0.28, W3, 0.04); g.box(0.22, 0.28, 0.3, 0.2, WHITE, 0.02, 'rgba(61,40,23,.4)'); if (w > 1) { g.line([[w - 0.7, 0.35], [w - 0.35, 0.62]], '#6d6a70', 0.06); g.disc(w / 2, d / 2 + 0.05, 0.09, pick(f, TONES)); } },
  lowtable(g, w) { g.box(0.25, 0.25, w - 0.5, 0.5, W1, 0.1); g.box(w / 2 - 0.12, 0.4, 0.24, 0.17, WHITE, 0.02); },
  sidetable(g, w) { g.box(0.1, 0.02, w - 0.2, 0.42, W1); g.disc(w / 2, 0.22, 0.1, '#7fa06f'); },
  sideboard(g, w) { g.box(0.04, 0, w - 0.08, 0.5, W2); for (let i = 0; i < w; i++) g.disc(i + 0.5, 0.24, 0.12, WHITE); },
  desk(g, w, d, f) { g.box(w / 2 - 0.18, 0.34, 0.36, 0.34, W3, 0.07); g.box(w / 2 - 0.2, 0.26, 0.4, 0.1, W2, 0.03); g.box(0.1, 0.92, w - 0.2, 0.76, W1, 0.04); g.box(0.3, 1.1, 0.3, 0.38, WHITE, 0.02, 'rgba(61,40,23,.45)'); g.box(w - 0.62, 1.12, 0.3, 0.24, '#5b5f66', 0.03); if (hash(f.x, f.y) > 0.5) g.disc(w / 2 + 0.1, 1.3, 0.08, GOLD); },
  writingdesk(g, w) { g.box(0.06, 0, w - 0.12, 0.5, W1); g.box(w / 2 - 0.2, 0.1, 0.26, 0.28, WHITE, 0.02, 'rgba(61,40,23,.45)'); g.disc(w - 0.2, 0.16, 0.07, GOLD); g.box(w / 2 - 0.16, 0.56, 0.32, 0.26, W3, 0.05); },
  schooldesk(g, w) { for (let i = 0; i < w; i++) g.box(i + 0.34, 0.12, 0.32, 0.26, W3, 0.05); g.box(0.14, 0.48, w - 0.28, 0.36, W1, 0.03); for (let i = 0; i < w; i++) g.box(i + 0.38, 0.55, 0.2, 0.22, WHITE, 0.01, 'rgba(61,40,23,.4)'); },
  'desk-long'(g, w) { g.box(0, 0.22, w, 0.58, W2, 0.05); g.box(0.08, 0.3, w - 0.16, 0.42, W3, 0.03, null); g.disc(w / 2, 0.5, 0.07, GOLD); g.box(0.4, 0.38, 0.34, 0.24, WHITE, 0.02, 'rgba(61,40,23,.4)'); },
  'desk-round'(g) { g.disc(1, 1, 0.86, W2); g.disc(1, 1, 0.56, '#d8b27d'); g.box(0.86, 0.82, 0.3, 0.3, W3, 0.05); },
  counter(g, w) { g.box(0, 0.14, w, 0.6, W2, 0.04); g.box(0.07, 0.2, w - 0.14, 0.46, W3, 0.03, null); g.box(0.3, 0.3, 0.3, 0.22, METAL, 0.03); },
  bar(g, w, d, f) { chairs(g, { seats: f.seats }, w, d, { stool: true }); g.box(0, 0.14, w, 0.66, W2, 0.05); g.box(0.06, 0.2, w - 0.12, 0.46, W1, 0.04, null); for (let i = 0; i < w; i++) if (hash(i, f.x, f.y) > 0.45) g.disc(i + 0.3 + hash(i, 4) * 0.4, 0.44, 0.06, GOLD); },
  bottles: (g, w) => shelves(g, w, 0.36, W2, ['#6f8f6a', '#a96f3a', '#c9a94f', '#8a4b3f', '#dfe6e0'], 6),
  pigeonholes(g, w) { g.box(0.02, 0, w - 0.04, 0.34, W2); for (let i = 0; i < w * 4; i++) g.box(0.07 + i * 0.245, 0.06, 0.18, 0.2, i % 3 ? '#e9dfc6' : '#5c4029', 0.01, null); },
  shelf: (g, w) => shelves(g, w, 0.42, W2, ['#c8a56c', '#d8d0bd', '#9c6d4a', '#8d9b86', '#b7674f'], 4),
  bookcase: (g, w) => shelves(g, w, 0.4, W2, BOOKS, 8),
  stack(g, w) { g.box(0.02, 0.16, w - 0.04, 0.68, W2); shelvesRow(g, w, 0.2); shelvesRow(g, w, 0.52); g.line([[0.02, 0.5], [w - 0.02, 0.5]]); },
  display(g, w) { g.box(0.06, 0.14, w - 0.12, 0.7, W3); for (let i = 0; i < w * 3; i++) g.box(0.16 + i * 0.3, 0.26 + (i % 2) * 0.24, 0.18, 0.16, BOOKS[i % 6], 0.03); },
  case(g, w) { g.box(0.06, 0.1, w - 0.12, 0.66, W2); g.box(0.13, 0.17, w - 0.26, 0.52, GLASS, 0.02); for (let i = 0; i < w; i++) g.disc(i + 0.5, 0.43, 0.1, i % 2 ? GOLD : '#9c6d4a'); },
  files(g) { g.box(0.12, 0, 0.76, 0.44, '#8e958f'); for (const y of [0.14, 0.28]) g.line([[0.12, y], [0.88, y]], 'rgba(40,40,40,.4)', 0.03); g.box(0.42, 0.32, 0.16, 0.05, '#e6e0d0', 0.01, null); },
  'files-row'(g, w) { g.box(0.04, 0.16, w - 0.08, 0.68, '#8e958f'); for (let i = 1; i < w * 2; i++) g.line([[i / 2, 0.16], [i / 2, 0.84]], 'rgba(40,40,40,.4)', 0.03); g.line([[0.04, 0.5], [w - 0.04, 0.5]], 'rgba(40,40,40,.5)', 0.04); },
  lockers(g, w) { g.box(0.04, 0, w - 0.08, 0.44, '#8399a3'); for (let i = 1; i < w * 3; i++) g.line([[i / 3, 0.02], [i / 3, 0.44]], 'rgba(30,40,50,.5)', 0.03); },
  safe(g) { g.box(0.18, 0.02, 0.64, 0.58, '#5b626b', 0.06); g.disc(0.5, 0.32, 0.12, METAL); g.line([[0.5, 0.24], [0.5, 0.4]]); },
  sofa: (g, w, d, f) => seatBack(g, w, pick(f, ['#a55f52', '#6d86a0', '#7b8f6c'])),
  couch(g, w) { g.box(0.05, 0.04, w - 0.1, 0.62, '#8c6a58', 0.1); g.box(0.1, 0.1, 0.4, 0.5, '#a5836f', 0.1); },
  armchair(g, w, d, f) { g.ctx.save(); g.ctx.translate(0.1, 0.04); g.ctx.scale(0.8, 0.95); seatBack(g, 1, pick(f, ['#a55f52', '#6d86a0', '#7b8f6c'])); g.ctx.restore(); },
  bench(g, w) { g.box(0.06, 0.06, w - 0.12, 0.34, W1); g.line([[0.1, 0.17], [w - 0.1, 0.17]], 'rgba(61,40,23,.4)', 0.03); g.line([[0.1, 0.28], [w - 0.1, 0.28]], 'rgba(61,40,23,.4)', 0.03); },
  settle(g, w) { g.box(0.06, 0, w - 0.12, 0.5, W1); g.box(0.06, 0, w - 0.12, 0.14, W2); },
  booth(g, w, d, f) { const tone = pick(f, ['#a55f52', '#5f8686', '#8a6b86']); g.box(0.02, 0.02, 0.42, d - 0.16, tone, 0.1); g.box(w - 0.44, 0.02, 0.42, d - 0.16, tone, 0.1); g.box(0.56, 0.1, w - 1.12, d - 0.4, WHITE, 0.06); g.disc(w / 2, 0.7, 0.07, TONES[0]); },
  piano(g, w) { g.box(0.04, 0, w - 0.08, 0.44, '#3a2c26', 0.05); g.box(0.16, 0.44, w - 0.32, 0.14, WHITE, 0.01); for (let i = 0; i < 9; i++) g.line([[0.24 + i * (w - 0.5) / 9, 0.44], [0.24 + i * (w - 0.5) / 9, 0.52]], '#222', 0.05); g.box(w / 2 - 0.22, 0.68, 0.44, 0.22, W2, 0.04); },
  grandpiano(g) { g.shape([[0.12, 1.3], [1.88, 1.3], [1.88, 0.9], [1.5, 0.7], [1.2, 0.2], [0.8, 0.05], [0.3, 0.05], [0.12, 0.3]], '#3a2c26'); g.box(0.2, 1.16, 1.6, 0.14, WHITE, 0.01); g.box(0.76, 1.48, 0.48, 0.24, W2, 0.04); },
  billiards(g, w, d) { g.box(0.1, 0.12, w - 0.2, d - 0.24, W2, 0.08); g.box(0.24, 0.26, w - 0.48, d - 0.52, '#4f8063', 0.03); for (const [x, y] of [[0.26, 0.28], [w / 2, 0.24], [w - 0.26, 0.28], [0.26, d - 0.28], [w / 2, d - 0.24], [w - 0.26, d - 0.28]]) g.disc(x, y, 0.07, '#241c18', null); g.disc(w * 0.3, d / 2, 0.06, WHITE); g.disc(w * 0.66, d / 2 - 0.1, 0.06, TONES[0]); g.disc(w * 0.72, d / 2 + 0.1, 0.06, GOLD); },
  jukebox(g) { g.box(0.16, 0.02, 0.68, 0.56, '#a0523d', 0.2); g.box(0.28, 0.1, 0.44, 0.26, GOLD, 0.12); },
  speaker(g) { g.box(0.18, 0.02, 0.64, 0.56, '#3d3942', 0.06); g.disc(0.5, 0.3, 0.19, '#6c6675'); },
  bandstand(g, w, d) { g.box(0, 0, w, d - 0.08, '#c79a66', 0.05); g.disc(w / 2, 0.75, 0.36, WHITE); g.disc(w / 2 - 0.46, 0.95, 0.18, GOLD); g.disc(w / 2 + 0.46, 0.95, 0.18, GOLD); g.line([[w - 0.6, 0.4], [w - 0.6, 1.4]], W2, 0.14); g.oval(w - 0.6, 1.3, 0.2, 0.28, W1); g.box(0.25, 0.3, 0.9, 0.42, '#3a2c26'); },
  statue(g) { g.disc(0.5, 0.45, 0.36, STONE); g.disc(0.5, 0.45, 0.24, '#d8d3ca'); g.disc(0.5, 0.4, 0.11, DARK); },
  plant(g) { g.disc(0.5, 0.4, 0.17, '#a86a48'); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.oval(0.5 + Math.cos(a) * 0.19, 0.4 + Math.sin(a) * 0.19, 0.13, 0.13, '#7fa06f', 'rgba(50,80,45,.5)'); } },
  clock(g) { g.box(0.26, 0, 0.48, 0.4, W2); g.disc(0.5, 0.2, 0.13, WHITE); },
  coats(g) { g.box(0.1, 0, 0.8, 0.1, W2); for (const [x, t] of [[0.25, 0], [0.5, 1], [0.75, 2]]) g.oval(x, 0.26, 0.1, 0.17, TONES[t]); },
  coatrail(g, w) { g.box(0.04, 0, w - 0.08, 0.1, W2); for (let i = 0; i < w * 4; i++) g.oval(0.14 + i * (w - 0.28) / (w * 4 - 1), 0.27, 0.075, 0.18, ['#7a5a86', '#4f6d8f', '#a4483c', '#8d8474'][i % 4]); },
  globe(g) { g.disc(0.5, 0.42, 0.28, WATER); g.oval(0.44, 0.36, 0.11, 0.08, '#8aa877', null); g.oval(0.58, 0.52, 0.09, 0.06, '#8aa877', null); g.disc(0.5, 0.42, 0.34, null, GOLD); },
  telescope(g) { g.disc(1, 1, 0.7, null, 'rgba(61,40,23,.5)'); g.disc(1, 1, 0.24, METAL); g.ctx.save(); g.ctx.translate(1, 1); g.ctx.rotate(-0.7); g.box(-0.13, -1, 0.26, 1.6, GOLD, 0.05); g.box(-0.17, -1.08, 0.34, 0.16, '#6c6f78', 0.03); g.ctx.restore(); },
  hearth(g, w) { g.box(0, -0.14, w, 0.62, DARK, 0.03); g.box(w / 2 - 0.3 * Math.min(w, 1.6), 0, 0.6 * Math.min(w, 1.6), 0.38, '#2b1b16', 0.03); for (const [dx, r] of [[-0.14, 0.08], [0.02, 0.1], [0.17, 0.07]]) g.disc(w / 2 + dx, 0.22, r, EMBER, null); g.disc(w / 2 + 0.02, 0.22, 0.05, '#f7d06a', null); g.box(0.04, 0.48, w - 0.08, 0.12, STONE, 0.02); },
  stove(g, w) { g.box(0.08, 0, w - 0.16, 0.6, '#4d4b52', 0.05); for (let i = 0; i < w * 2; i++) { const x = 0.28 + i * (w - 0.56) / Math.max(1, w * 2 - 1); g.disc(x, 0.18, 0.1, '#26242a', '#8d8a94'); g.disc(x, 0.42, 0.1, '#26242a', '#8d8a94'); } },
  sink(g) { g.box(0.06, 0, 0.88, 0.54, WHITE, 0.05); g.box(0.2, 0.12, 0.6, 0.32, WATER, 0.08); g.line([[0.5, 0.02], [0.5, 0.18]], METAL, 0.07); },
  worktop(g, w, d, f) { g.box(0.02, 0, w - 0.04, 0.5, W3); g.line([[0.02, 0.43], [w - 0.02, 0.43]], 'rgba(61,40,23,.3)', 0.03); for (let i = 0; i < w; i++) { const k = hash(i, f.x, f.y); if (k < 0.35) g.disc(i + 0.5, 0.22, 0.12, WHITE); else if (k < 0.6) g.box(i + 0.3, 0.12, 0.36, 0.2, '#a4744a', 0.03); else if (k < 0.8) g.disc(i + 0.45, 0.22, 0.09, '#b7674f'); } },
  icebox(g) { g.box(0.1, 0, 0.8, 0.6, WHITE, 0.06); g.line([[0.2, 0.5], [0.42, 0.5]], METAL, 0.06); },
  washtub(g) { g.disc(0.5, 0.42, 0.36, W2); g.disc(0.5, 0.42, 0.28, WATER); },
  basket(g) { g.oval(0.5, 0.4, 0.3, 0.24, '#c9a368'); g.oval(0.5, 0.38, 0.22, 0.16, WHITE); },
  churn(g) { g.disc(0.5, 0.4, 0.26, W1); g.disc(0.5, 0.4, 0.16, W3); g.disc(0.5, 0.4, 0.05, W2); },
  barrel(g) { g.disc(0.5, 0.42, 0.34, W1); g.disc(0.5, 0.42, 0.26, null, 'rgba(61,40,23,.55)'); g.line([[0.28, 0.42], [0.72, 0.42]], 'rgba(61,40,23,.4)', 0.03); },
  cask(g) { g.box(0.12, 0.04, 0.76, 0.8, W1, 0.22); for (const y of [0.2, 0.44, 0.68]) g.line([[0.12, y], [0.88, y]], '#5f5a5a', 0.05); g.disc(0.5, 0.82, 0.05, GOLD); },
  crate(g, w, d, f) { const s = hash(f.x, f.y) * 0.12; g.box(0.12 + s / 2, 0.08 + s / 2, 0.76 - s, 0.76 - s, W3, 0.02); g.line([[0.16 + s / 2, 0.12 + s / 2], [0.84 - s / 2, 0.8 - s / 2]], W2, 0.05); g.line([[0.84 - s / 2, 0.12 + s / 2], [0.16 + s / 2, 0.8 - s / 2]], W2, 0.05); },
  crates(g, w, d, f) { const k = hash(f.x, f.y); const one = (x, y, s) => { g.box(x, y, s, s, k > 0.5 ? W3 : '#d4b283', 0.02); g.line([[x + 0.06, y + s / 2], [x + s - 0.06, y + s / 2]], W2, 0.05); g.line([[x + s / 2, y + 0.06], [x + s / 2, y + s - 0.06]], 'rgba(61,40,23,.35)', 0.03); }; if (k < 0.3) one(0.1, 0.1, 1.8); else { one(0.08, 0.08, 0.9); one(1.02, 0.06, 0.9); one(0.06, 1.02, 0.9); if (k > 0.55) one(1.04, 1.04, 0.84); else g.disc(1.5, 1.5, 0.34, W1); } },
  sack(g) { g.oval(0.42, 0.46, 0.26, 0.22, '#d3bf95'); g.oval(0.64, 0.34, 0.2, 0.19, '#c9b387'); },
  hay(g) { g.box(0.08, 0.06, 0.84, 0.74, '#dcc374', 0.05); for (const y of [0.24, 0.44, 0.62]) g.line([[0.12, y], [0.88, y + 0.04]], 'rgba(140,105,30,.45)', 0.03); g.line([[0.36, 0.06], [0.36, 0.8]], W2, 0.03); g.line([[0.66, 0.06], [0.66, 0.8]], W2, 0.03); },
  coal(g) { for (const [x, y, r] of [[0.35, 0.3, 0.2], [0.62, 0.26, 0.19], [0.5, 0.5, 0.23], [0.24, 0.55, 0.12], [0.76, 0.52, 0.14]]) g.disc(x, y, r, '#3b3640', '#1f1b22'); },
  boiler(g) { g.box(0.1, 0.1, 1.8, 1.6, '#7d7f88', 0.3); g.disc(1, 0.9, 0.56, '#989ba5'); g.disc(1, 0.9, 0.2, EMBER); g.line([[1.6, 0.1], [1.6, -0.2]], '#5e606a', 0.18); g.disc(0.38, 0.4, 0.1, WHITE); },
  still(g) { g.disc(0.75, 0.9, 0.6, '#c98554'); g.disc(0.75, 0.9, 0.3, '#dfa274'); g.line([[0.75, 0.9], [1.4, 0.35], [1.62, 0.9]], '#a8623a', 0.13); g.disc(1.62, 1.2, 0.26, W1); },
  winerack(g, w) { g.box(0.02, 0, w - 0.04, 0.5, W2); for (let i = 0; i < w * 5; i++) for (const y of [0.14, 0.34]) g.disc(0.12 + i * (w - 0.24) / (w * 5 - 1), y, 0.065, (i + (y > 0.2 ? 1 : 0)) % 3 ? '#4c6b50' : '#6c2f33', null); },
  toolrack(g) { g.box(0.06, 0, 0.88, 0.14, W2); for (const [x, h] of [[0.2, 0.36], [0.4, 0.5], [0.6, 0.3], [0.8, 0.44]]) { g.line([[x, 0.1], [x, h]], W3, 0.05); g.box(x - 0.06, h - 0.03, 0.12, 0.1, METAL, 0.02); } },
  rack(g) { g.box(0.06, 0, 0.88, 0.14, W2); for (const x of [0.22, 0.42, 0.62, 0.82]) { g.line([[x, 0.08], [x - 0.08, 0.58]], '#c4c9cf', 0.06); g.line([[x - 0.09, 0.2], [x + 0.06, 0.24]], GOLD, 0.05); } },
  ladder(g) { g.line([[0.3, 0.04], [0.3, 0.7]], W1, 0.07); g.line([[0.62, 0.04], [0.62, 0.7]], W1, 0.07); for (let i = 0; i < 5; i++) g.line([[0.3, 0.12 + i * 0.13], [0.62, 0.12 + i * 0.13]], W2, 0.05); },
  ropes(g) { for (const x of [0.25, 0.5, 0.75]) g.disc(x, 0.22, 0.13, null, '#a88a58'); },
  workbench(g, w) { g.box(0.03, 0, w - 0.06, 0.56, W1); g.box(w - 0.5, 0.36, 0.22, 0.28, METAL, 0.02); g.line([[0.2, 0.18], [0.62, 0.36]], '#6d6a70', 0.07); g.line([[0.85, 0.14], [0.85, 0.42]], W2, 0.07); if (w > 2) g.box(1.2, 0.12, 0.44, 0.3, W3, 0.02); },
  anvil(g) { g.disc(0.5, 0.5, 0.33, W2); g.shape([[0.2, 0.42], [0.66, 0.36], [0.84, 0.5], [0.66, 0.64], [0.34, 0.62]], '#565a62'); },
  forge(g, w, d) { g.box(0, -0.1, w, d - 0.1, DARK, 0.05); g.box(0.24, 0.14, w - 0.48, d - 0.66, '#2b1b16', 0.06); for (let i = 0; i < 14; i++) g.disc(0.4 + hash(i, 1) * (w - 0.8), 0.3 + hash(i, 2) * (d - 1), 0.07 + hash(i, 3) * 0.07, i % 3 ? EMBER : '#f7d06a', null); g.box(w - 0.4, d - 0.55, 0.36, 0.4, W2, 0.04); },
  trough(g, w) { g.box(0.05, 0.04, w - 0.1, 0.5, W2); g.box(0.13, 0.12, w - 0.26, 0.34, WATER, 0.03); },
  car(g, w, d, f) { const p = 0.18; g.ctx.fillStyle = 'rgba(30,20,30,.18)'; g.ctx.fillRect(p + 0.08, 0.16, w - p * 2, d - 0.2); g.box(p, 0.06, w - p * 2, d - 0.12, f.color || '#6b7f93', 0.4); g.box(p + 0.14, d * 0.26, w - p * 2 - 0.28, 0.42, GLASS, 0.1); g.box(p + 0.12, d * 0.42, w - p * 2 - 0.24, d * 0.3, f.color || '#7d92a6', 0.12); g.box(p + 0.16, d * 0.76, w - p * 2 - 0.32, 0.28, GLASS, 0.08); for (const x of [p + 0.2, w - p - 0.2]) g.disc(x, 0.18, 0.08, '#f7e7ae'); },
  tyres(g) { g.disc(0.5, 0.42, 0.34, '#3b3640'); g.disc(0.5, 0.42, 0.16, '#8d8a94'); },
  board(g, w) { g.box(0.04, 0, w - 0.08, 0.16, '#48604f', 0.02); g.line([[0.3, 0.08], [w - 0.6, 0.08]], 'rgba(255,255,255,.7)', 0.03); g.box(w / 2 - 0.55, 0.5, 1.1, 0.4, W1, 0.03); },
  pew(g, w) { g.box(0.02, 0.2, w - 0.04, 0.44, W1, 0.03); g.box(0.02, 0.14, w - 0.04, 0.14, W2, 0.03); },
  seats(g, w) { const n = Math.round(w * 1.6); for (let i = 0; i < n; i++) { const x = i * w / n; g.box(x + 0.05, 0.26, w / n - 0.1, 0.44, '#a4574b', 0.08); g.box(x + 0.05, 0.18, w / n - 0.1, 0.16, '#86403a', 0.06); } },
  dais(g, w, d) { g.box(0, 0, w, d - 0.08, '#c79a66', 0.03); g.box(w / 2 - 0.3, 0.7, 0.6, 0.46, W2, 0.05); g.line([[0.1, d - 0.24], [w - 0.1, d - 0.24]], 'rgba(61,40,23,.4)', 0.04); },
  dock(g, w) { g.box(0.05, 0.05, w - 0.1, 0.8, null, 0.03); for (let i = 0; i <= w * 4; i++) g.line([[0.05 + i * (w - 0.1) / (w * 4), 0.76], [0.05 + i * (w - 0.1) / (w * 4), 0.9]], W2, 0.06); g.box(w / 2 - 0.2, 0.2, 0.4, 0.3, W3, 0.05); },
  backdrop(g, w, d, f) { const c = g.ctx; c.beginPath(); c.moveTo(0, 0); for (let i = 0; i <= w * 3; i++) c.quadraticCurveTo((i - 0.5) / 3, 0.3 + (i % 2) * 0.14, i / 3, 0.2); c.lineTo(w, 0); c.closePath(); c.fillStyle = f.color || '#9c4038'; c.fill(); c.strokeStyle = '#5f211d'; c.lineWidth = 0.045; c.stroke(); },
  altar(g, w) { g.box(0.05, 0.06, w - 0.1, 0.66, STONE, 0.03); g.box(0.12, 0.06, w - 0.24, 0.52, WHITE, 0.02); g.box(w / 2 - 0.16, 0.06, 0.32, 0.6, TONES[0], 0.01, null); for (const x of [0.26, w - 0.26]) g.disc(x, 0.22, 0.07, '#f7d06a'); },
  candles(g) { for (const [x, y] of [[0.32, 0.3], [0.5, 0.2], [0.68, 0.32]]) { g.disc(x, y, 0.12, 'rgba(250,215,120,.4)', null); g.disc(x, y, 0.05, '#f3e6c0'); } },
  lectern(g) { g.shape([[0.26, 0.14], [0.74, 0.14], [0.66, 0.5], [0.34, 0.5]], W1); g.box(0.36, 0.2, 0.28, 0.2, WHITE, 0.01); },
  organ(g, w) { g.box(0.04, 0, w - 0.08, 0.6, W2); for (let i = 0; i < w * 6; i++) g.disc(0.14 + i * (w - 0.28) / (w * 6 - 1), 0.16, 0.05 + 0.02 * ((i * 7) % 3), '#d7d3c6'); g.box(w / 2 - 0.4, 0.38, 0.8, 0.14, WHITE, 0.01); },
  font(g) { g.disc(0.5, 0.48, 0.36, STONE); g.disc(0.5, 0.48, 0.23, WATER); },
  tomb(g, w, d) { g.box(0.12, 0.08, w - 0.24, d - 0.22, STONE, 0.04); g.box(0.22, 0.18, w - 0.44, d - 0.42, '#cdc8bf', 0.04); g.disc(w / 2, 0.44, 0.11, DARK, null); g.line([[w / 2, 0.6], [w / 2, d - 0.42]], DARK, 0.13); },
  bones(g) { g.box(0.04, 0, 0.92, 0.44, DARK); for (const [x, y] of [[0.22, 0.14], [0.5, 0.14], [0.78, 0.14], [0.36, 0.32], [0.64, 0.32]]) g.disc(x, y, 0.085, '#ebe3cf', null); },
  bell(g) { g.disc(1, 1, 0.82, null, W2); g.disc(1, 1, 0.62, '#b98d45'); g.disc(1, 1, 0.42, '#d0a75c'); g.disc(1, 1, 0.12, '#7d5d2b'); g.line([[0.1, 1], [1.9, 1]], W2, 0.12); },
  toilet(g) { g.box(0.26, 0, 0.48, 0.2, WHITE, 0.03); g.oval(0.5, 0.42, 0.2, 0.25, WHITE); g.oval(0.5, 0.43, 0.12, 0.16, WATER); },
  privy(g) { g.box(0.1, 0, 0.8, 0.52, W1, 0.03); g.oval(0.5, 0.28, 0.17, 0.14, '#3b2a20'); },
  basin(g) { g.box(0.2, 0, 0.6, 0.42, WHITE, 0.12); g.oval(0.5, 0.22, 0.18, 0.12, WATER); },
  washstand(g) { g.box(0.18, 0, 0.64, 0.42, W1); g.disc(0.5, 0.21, 0.14, WHITE); g.disc(0.5, 0.21, 0.09, WATER, null); },
  tub(g, w, d) { g.box(0.1, 0.04, w - 0.2, d - 0.18, WHITE, 0.3); g.box(0.2, 0.14, w - 0.4, d - 0.38, WATER, 0.24, 'rgba(61,40,23,.3)'); },
  bucket(g) { g.disc(0.5, 0.38, 0.17, METAL); g.disc(0.5, 0.38, 0.11, '#6d7278'); },
  dresser(g, w) { g.box(0.08, 0, w - 0.16, 0.42, W1); g.box(w / 2 - 0.2, -0.04, 0.4, 0.12, GLASS, 0.03); g.box(w / 2 - 0.15, 0.52, 0.3, 0.24, W3, 0.05); },
  cabinet(g) { g.box(0.1, 0, 0.8, 0.42, WHITE); g.line([[0.5, 0], [0.5, 0.42]], '#6d7278', 0.03); g.box(0.42, 0.12, 0.16, 0.16, null, 0.01, '#b0504a'); },
  operating(g, w, d) { g.box(0.16, 0.1, w - 0.32, d - 0.2, METAL, 0.08); g.box(0.24, 0.18, w - 0.48, d - 0.36, '#dbe9e4', 0.06); g.disc(w / 2, d / 2 - 0.1, 0.34, 'rgba(255,247,200,.5)', 'rgba(61,40,23,.35)'); },
  slab(g, w, d) { g.box(0.14, 0.08, w - 0.28, d - 0.16, STONE, 0.05); g.box(0.24, 0.22, w - 0.48, d - 0.44, '#e6e3da', 0.12); },
  drawers(g, w) { g.box(0.02, 0, w - 0.04, 0.6, METAL); for (let i = 0; i < w * 2; i++) { g.box(0.07 + i / 2, 0.08, 0.4, 0.44, '#c2c7cd', 0.02); g.line([[0.18 + i / 2, 0.42], [0.36 + i / 2, 0.42]], '#6d7278', 0.05); } },
  labbench(g, w) { g.box(0.03, 0.02, w - 0.06, 0.6, '#6f6a72'); for (let i = 0; i < w * 2; i++) { const x = 0.3 + i * (w - 0.6) / (w * 2 - 1); g.disc(x, 0.22 + (i % 2) * 0.16, 0.08, ['#9ec6a4', '#c98f6a', GLASS, '#b7a0c9'][i % 4]); } },
  machine(g, w) { g.box(0.06, 0.02, w - 0.12, 0.62, '#777c86', 0.05); for (let i = 0; i < w * 2; i++) g.disc(0.32 + i * 0.44, 0.24, 0.12, WHITE); g.line([[0.3, 0.5], [w - 0.3, 0.5]], EMBER, 0.05); },
  trolley(g) { g.box(0.18, 0.08, 0.64, 0.44, METAL, 0.04); g.line([[0.3, 0.2], [0.44, 0.38]], WHITE, 0.05); g.line([[0.5, 0.18], [0.62, 0.4]], WHITE, 0.05); },
  stall(g, w, d) { g.box(0.04, 0.02, w - 0.08, d - 0.1, '#dcc88d', 0.03, null); g.line([[0.04, 0], [0.04, d - 0.05]], W2, 0.12); g.line([[w - 0.04, 0], [w - 0.04, d - 0.05]], W2, 0.12); g.box(0.3, 0.04, w - 0.6, 0.3, W2, 0.03); g.box(0.36, 0.1, w - 0.72, 0.18, '#cdb768', 0.03, null); g.oval(w / 2, 1.05, 0.3, 0.55, '#8a5f3a'); g.oval(w / 2, 0.46, 0.13, 0.22, '#8a5f3a'); },
  cart(g, w, d) { g.box(0.26, 0.1, w - 0.52, d - 0.95, W1, 0.04); for (let i = 1; i < 4; i++) g.line([[0.26, 0.1 + i * (d - 0.95) / 4], [w - 0.26, 0.1 + i * (d - 0.95) / 4]], 'rgba(61,40,23,.45)', 0.035); for (const x of [0.16, w - 0.16]) g.box(x - 0.07, 0.5, 0.14, 0.8, W2, 0.05); for (const x of [0.6, w - 0.6]) g.line([[x, d - 0.85], [x, d - 0.1]], W2, 0.07); },
  well(g) { g.disc(0.5, 0.5, 0.46, STONE); g.disc(0.5, 0.5, 0.29, '#3f5866'); g.line([[0.02, 0.5], [0.98, 0.5]], W2, 0.09); g.disc(0.5, 0.5, 0.08, W1); },
  brazier(g) { g.disc(0.5, 0.5, 0.4, 'rgba(250,190,90,.35)', null); g.disc(0.5, 0.5, 0.25, '#4d4b52'); g.disc(0.5, 0.5, 0.16, EMBER, null); g.disc(0.5, 0.5, 0.07, '#f7d06a', null); },
  lamp(g) { g.disc(0.5, 0.3, 0.3, 'rgba(250,225,140,.35)', null); g.disc(0.5, 0.3, 0.1, '#f7e7ae'); },
  // underground
  pillar(g) { g.oval(0.56, 0.6, 0.42, 0.4, 'rgba(30,20,35,.28)', null); g.box(0.1, 0.1, 0.8, 0.8, DARK, 0.05); g.disc(0.5, 0.5, 0.36, STONE); g.disc(0.5, 0.5, 0.25, '#d3cec4', 'rgba(61,40,23,.35)'); },
  torch(g) { g.disc(0.5, 0.22, 0.42, 'rgba(250,190,90,.3)', null); g.line([[0.5, 0], [0.5, 0.2]], W2, 0.09); g.disc(0.5, 0.24, 0.1, EMBER, null); g.disc(0.5, 0.25, 0.05, '#f7d06a', null); },
  campfire(g) { g.disc(0.5, 0.5, 0.46, 'rgba(250,190,90,.3)', null); for (let i = 0; i < 9; i++) { const a = i * 0.698; g.disc(0.5 + Math.cos(a) * 0.33, 0.5 + Math.sin(a) * 0.33, 0.085, i % 2 ? STONE : DARK); } g.line([[0.32, 0.4], [0.68, 0.62]], W2, 0.1); g.line([[0.34, 0.64], [0.66, 0.38]], W2, 0.1); g.disc(0.5, 0.51, 0.12, EMBER, null); g.disc(0.5, 0.5, 0.06, '#f7d06a', null); },
  bedroll(g, w, d, f) { const tone = pick(f, ['#8f7350', '#7b7f63', '#7d6a7c']); g.box(0.2, 0.06, 0.6, d - 0.22, tone, 0.12); g.box(0.27, 0.12, 0.46, 0.28, '#e5dbbf', 0.08); g.line([[0.2, 0.62], [0.8, 0.62]], 'rgba(255,255,255,.5)', 0.05); },
  cauldron(g) { g.disc(0.5, 0.48, 0.36, '#3f3d45'); g.disc(0.5, 0.48, 0.27, '#7f9a5b'); for (const [x, y, r] of [[0.42, 0.42, 0.05], [0.58, 0.5, 0.06], [0.48, 0.6, 0.04]]) g.disc(x, y, r, '#a9c07e', 'rgba(60,80,40,.5)'); g.line([[0.12, 0.48], [0.02, 0.48]], '#3f3d45', 0.09); g.line([[0.88, 0.48], [0.98, 0.48]], '#3f3d45', 0.09); },
  throne(g) { g.box(0.12, 0, 0.76, 0.2, GOLD, 0.05); g.box(0.2, 0.14, 0.6, 0.56, '#8a3b35', 0.05); g.box(0.12, 0.16, 0.14, 0.52, GOLD, 0.04); g.box(0.74, 0.16, 0.14, 0.52, GOLD, 0.04); g.disc(0.5, 0.09, 0.055, TONES[0]); },
  hoard(g, w, d, f) { g.oval(0.5, 0.56, 0.44, 0.34, '#caa24e'); g.oval(0.46, 0.5, 0.32, 0.23, GOLD, 'rgba(110,75,20,.45)'); for (let i = 0; i < 16; i++) g.disc(0.18 + hash(i, f.x, 3) * 0.64, 0.32 + hash(i, f.y, 4) * 0.46, 0.045, i % 5 ? '#f0cf74' : ['#a4483c', '#4f8f80', '#6d5aa8'][i % 3], 'rgba(110,75,20,.6)'); },
  urn(g, w, d, f) { const c = ['#b0714f', '#8f7f9a', '#a08a5c'][Math.floor(hash(f.x, f.y, 6) * 3)]; g.disc(0.5, 0.4, 0.25, c); g.disc(0.5, 0.4, 0.13, '#5d4034'); g.disc(0.5, 0.4, 0.19, null, 'rgba(255,240,215,.4)'); },
  coffin(g, w, d) { g.shape([[0.36, 0.08], [0.64, 0.08], [0.8, 0.52], [0.68, d - 0.16], [0.32, d - 0.16], [0.2, 0.52]], W2); g.shape([[0.4, 0.16], [0.6, 0.16], [0.72, 0.54], [0.62, d - 0.25], [0.38, d - 0.25], [0.28, 0.54]], W1, 'rgba(61,40,23,.4)'); g.line([[0.5, 0.34], [0.5, 1.14]], GOLD, 0.06); g.line([[0.38, 0.58], [0.62, 0.58]], GOLD, 0.06); },
  niche(g, w, d, f) { g.box(0.04, 0.18, 0.92, 0.84, '#4a4152', 0.03); g.box(0.1, 0.24, 0.8, 0.6, '#6b6072', 0.03, null); if (hash(f.x, f.y, 9) > 0.25) { g.disc(0.2, 0.5, 0.075, BONE, null); g.line([[0.3, 0.5], [0.8, 0.5]], BONE, 0.05); for (const x of [0.36, 0.43, 0.5]) g.line([[x, 0.42], [x, 0.58]], BONE, 0.03); } },
  skeleton(g, w, d, f) { const c = g.ctx; c.save(); c.translate(0.5, 0.5); c.rotate(hash(f.x, f.y, 8) * 6.28); for (const [ink, grow] of [['rgba(61,40,23,.75)', 0.045], [BONE, 0]]) { g.disc(0, -0.31, 0.1 + grow / 2, ink, null); g.line([[0, -0.2], [0, 0.12]], ink, 0.05 + grow); for (const y of [-0.13, -0.05, 0.03]) g.line([[-0.11, y], [0.11, y]], ink, 0.03 + grow); g.line([[-0.11, -0.15], [-0.27, 0.02], [-0.21, 0.16]], ink, 0.035 + grow); g.line([[0.11, -0.15], [0.29, -0.2], [0.34, -0.36]], ink, 0.035 + grow); g.line([[0, 0.12], [-0.12, 0.26], [-0.1, 0.44]], ink, 0.04 + grow); g.line([[0, 0.12], [0.14, 0.24], [0.08, 0.42]], ink, 0.04 + grow); } c.restore(); },
  bonepile(g, w, d, f) { for (let i = 0; i < 9; i++) { const x = 0.22 + hash(i, f.x, 2) * 0.56, y = 0.28 + hash(i, f.y, 3) * 0.44, a = hash(i, f.x, f.y) * 3.14, u = Math.cos(a) * 0.15, v = Math.sin(a) * 0.15; g.line([[x - u, y - v], [x + u, y + v]], 'rgba(61,40,23,.7)', 0.095); g.line([[x - u, y - v], [x + u, y + v]], BONE, 0.055); } g.disc(0.5, 0.42, 0.1, BONE); g.disc(0.465, 0.42, 0.022, LINE, null); g.disc(0.535, 0.42, 0.022, LINE, null); },
  web(g) { const c = g.ctx; c.fillStyle = 'rgba(245,243,250,.35)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0.92, 0); c.quadraticCurveTo(0.4, 0.4, 0, 0.92); c.fill(); for (const [x, y] of [[0.95, 0.02], [0.72, 0.3], [0.5, 0.5], [0.3, 0.72], [0.02, 0.95]]) g.line([[0, 0], [x, y]], WEB, 0.022); for (const r of [0.3, 0.5, 0.7]) { c.beginPath(); c.moveTo(r, 0); c.quadraticCurveTo(r * 0.62, r * 0.2, r * 0.68, r * 0.68 * 0.44); c.quadraticCurveTo(r * 0.45, r * 0.45, r * 0.68 * 0.44, r * 0.68); c.quadraticCurveTo(r * 0.2, r * 0.62, 0, r); c.strokeStyle = WEB; c.lineWidth = 0.022; c.stroke(); } },
  webbing(g, w, d, f) { const turn = hash(f.x, f.y, 4) * 1.2; g.disc(0.5, 0.5, 0.42, 'rgba(245,243,250,.3)', null); for (let i = 0; i < 8; i++) { const a = turn + i * Math.PI / 4; g.line([[0.5, 0.5], [0.5 + Math.cos(a) * 0.49, 0.5 + Math.sin(a) * 0.49]], WEB, 0.022); } for (const r of [0.14, 0.25, 0.36]) g.line(Array.from({ length: 9 }, (_, i) => [0.5 + Math.cos(turn + i * Math.PI / 4) * r, 0.5 + Math.sin(turn + i * Math.PI / 4) * r]), WEB, 0.022); },
  eggs(g, w, d, f) { g.disc(0.5, 0.5, 0.38, 'rgba(240,238,245,.4)', null); for (const [x, y, r] of [[0.36, 0.42, 0.13], [0.6, 0.38, 0.14], [0.48, 0.62, 0.15], [0.7, 0.62, 0.1]]) { g.oval(x, y, r * 0.86, r, '#ebe5d2'); g.oval(x - r * 0.25, y - r * 0.3, r * 0.25, r * 0.3, '#fffdf4', null); } },
  nest(g, w, d, f) { g.oval(w / 2, d / 2, w * 0.46, d * 0.46, '#9a7f52'); g.oval(w / 2, d / 2, w * 0.3, d * 0.3, '#c4ab76', 'rgba(61,40,23,.4)'); for (let i = 0; i < 12 * w; i++) { const a = hash(i, f.x, 3) * 6.28, r = 0.33 + hash(i, f.y, 5) * 0.14, t = a + 1.2 + hash(i, 9), x = w / 2 + Math.cos(a) * r * w, y = d / 2 + Math.sin(a) * r * d; g.line([[x - Math.cos(t) * 0.17, y - Math.sin(t) * 0.17], [x + Math.cos(t) * 0.17, y + Math.sin(t) * 0.17]], i % 2 ? '#6f5632' : '#c9b27f', 0.04); } },
  mushrooms(g, w, d, f) { const red = hash(f.x, f.y, 7) > 0.5; for (const [x, y, r] of [[0.34, 0.36, 0.13], [0.62, 0.32, 0.1], [0.55, 0.6, 0.16], [0.28, 0.66, 0.08], [0.78, 0.56, 0.08]]) { g.disc(x, y, r, red ? '#b8604a' : '#a58fb5'); g.disc(x - r * 0.3, y - r * 0.3, r * 0.26, '#f3e9da', null); g.disc(x + r * 0.35, y + r * 0.15, r * 0.18, '#f3e9da', null); } },
  log(g, w = 1) {
    if (w > 2) for (const [x, y, dx, dy] of [[0.7, 0.4, 0.3, -0.42], [0.5, 0.6, 0.34, 0.4], [0.86, 0.42, 0.24, -0.34], [0.84, 0.6, 0.26, 0.34]]) g.line([[w * x, y], [w * x + dx, y + dy]], '#6b4a2c', 0.09); // boughs
    g.box(0.06, 0.34, w - 0.12, 0.32, W2, 0.12);
    for (let k = 0; k < w; k++) { g.line([[k + 0.2, 0.44], [k + 0.74, 0.42]], 'rgba(61,40,23,.45)', 0.03); g.line([[k + 0.3, 0.56], [k + 0.84, 0.55]], 'rgba(61,40,23,.45)', 0.03); }
    g.oval(0.1, 0.5, 0.06, 0.15, W3); g.oval(0.62, 0.36, 0.12, 0.06, '#7fa06f', null);
  },
  altarstone(g, w, d) { g.shape([[0.1, 0.2], [w * 0.5, 0.1], [w - 0.12, 0.18], [w - 0.06, d * 0.6], [w - 0.2, d - 0.12], [0.3, d - 0.08], [0.06, d * 0.66]], '#a39c8f'); g.line([[0.5, 0.34], [w * 0.55, d * 0.55], [w - 0.4, d * 0.5]], 'rgba(60,50,40,.5)', 0.04); g.oval(w * 0.36, d * 0.58, 0.26, 0.13, 'rgba(110,40,34,.34)', null); },
  rubble(g, w, d, f) { for (let i = 0; i < 8; i++) { const x = 0.2 + hash(i, f.x, 1) * 0.6, y = 0.2 + hash(i, f.y, 2) * 0.6, r = 0.05 + hash(i, f.x, f.y) * 0.1, a = hash(i, 5, f.x) * 3; g.shape([0, 1, 2, 3, 4].map((k) => [x + Math.cos(a + k * 1.257) * r * (0.8 + hash(i, k) * 0.4), y + Math.sin(a + k * 1.257) * r * (0.8 + hash(k, i) * 0.4)]), i % 3 ? '#a59d90' : DARK); } },
  boulders(g, w, d, f) { for (const [x, y, r] of [[0.7, 0.72, 0.56], [1.42, 1.1, 0.44], [0.66, 1.5, 0.34], [1.5, 0.42, 0.26]]) { const a = hash(f.x, f.y, x * 10) * 3; g.oval(x + 0.07, y + 0.09, r, r * 0.95, 'rgba(30,20,35,.25)', null); g.shape(Array.from({ length: 8 }, (_, k) => [x + Math.cos(a + k * 0.785) * r * (0.84 + hash(k, f.x, 3) * 0.22), y + Math.sin(a + k * 0.785) * r * (0.84 + hash(k, f.y, 4) * 0.22)]), '#9c958a'); g.line([[x - r * 0.4, y - r * 0.2], [x, y - r * 0.45], [x + r * 0.4, y - r * 0.25]], 'rgba(255,255,255,.35)', 0.05); } },
  cairn(g, w, d, f) { g.oval(0.54, 0.6, 0.38, 0.32, 'rgba(30,20,35,.22)', null); for (const [x, y, r] of [[0.3, 0.62, 0.15], [0.5, 0.68, 0.16], [0.7, 0.62, 0.15], [0.38, 0.46, 0.15], [0.61, 0.46, 0.15], [0.5, 0.32, 0.12]]) g.oval(x, y, r, r * 0.82, hash(x * 10, y * 10, f.x) > 0.5 ? STONE : '#a59d90'); },
  stalagmite(g, w, d, f) { const r = 0.2 + hash(f.x, f.y, 3) * 0.16, ring = (k, fill, line) => g.shape(Array.from({ length: 9 }, (_, i) => [0.5 + Math.cos(i * 0.698) * r * k * (0.86 + hash(i, f.x, 7) * 0.26), 0.5 + Math.sin(i * 0.698) * r * k * (0.86 + hash(i, f.y, 8) * 0.26)]), fill, line); g.oval(0.55, 0.57, r * 1.1, r, 'rgba(30,20,35,.24)', null); ring(1.1, '#a8987b'); ring(0.66, '#c5b697', 'rgba(61,40,23,.4)'); ring(0.28, '#e3d8bf', null); },
  crystals(g, w, d, f) { g.disc(0.5, 0.52, 0.44, 'rgba(150,215,240,.28)', null); const tone = ['#a5d4e8', '#bda9e6', '#a8e0c4'][Math.floor(hash(f.x, f.y, 2) * 3)]; for (const [x, y, a, l] of [[0.42, 0.56, -0.5, 0.34], [0.6, 0.55, 0.45, 0.32], [0.5, 0.5, 0, 0.42], [0.3, 0.64, -1.1, 0.24], [0.72, 0.65, 1.1, 0.22]]) { const c = g.ctx; c.save(); c.translate(x, y); c.rotate(a); g.shape([[0, -l], [0.075, -l + 0.12], [0.06, 0.12], [-0.06, 0.12], [-0.075, -l + 0.12]], tone, '#4d6f86'); g.line([[0, -l + 0.03], [0, 0.1]], 'rgba(255,255,255,.75)', 0.025); c.restore(); } },
  ore(g, w, d, f) { const vein = ['#dfb85a', '#c9743c', '#7fb0a8'][Math.floor(hash(f.x, f.y, 5) * 3)]; g.shape([[0, 0], [1, 0], [0.94, 0.2], [0.78, 0.26], [0.7, 0.4], [0.5, 0.34], [0.36, 0.44], [0.2, 0.28], [0.05, 0.24]], '#8b7f72'); for (const [x, y, r] of [[0.2, 0.12, 0.07], [0.42, 0.2, 0.09], [0.62, 0.12, 0.07], [0.82, 0.14, 0.06], [0.66, 0.28, 0.05]]) g.disc(x, y, r, vein, 'rgba(61,40,23,.6)'); },
  minecart(g, w, d, f) { for (const y of [0.24, 0.74]) for (const x of [0.12, 0.88]) g.box(x - 0.06, y - 0.1, 0.12, 0.2, '#3f3d45', 0.03); g.box(0.16, 0.06, 0.68, 0.88, '#74706f', 0.06); g.box(0.24, 0.14, 0.52, 0.72, '#4a4648', 0.04); if (hash(f.x, f.y, 3) > 0.35) for (let i = 0; i < 9; i++) g.disc(0.32 + hash(i, f.x) * 0.36, 0.24 + hash(i, f.y, 2) * 0.52, 0.085, i % 3 ? '#8b7f72' : GOLD, 'rgba(30,20,20,.6)'); },
  timber(g, w) { g.ctx.fillStyle = 'rgba(25,15,25,.25)'; g.ctx.fillRect(0, 0.6, w, 0.14); g.box(-0.02, 0.38, w + 0.04, 0.22, W2, 0.02); g.line([[0.14, 0.46], [w - 0.14, 0.45]], 'rgba(255,230,190,.3)', 0.03); for (const x of [0.07, w - 0.07]) g.box(x - 0.1, 0.33, 0.2, 0.32, W1, 0.03); },
  valve(g) { g.line([[0, 0.1], [1, 0.1]], '#6f757d', 0.16); g.line([[0.5, 0.1], [0.5, 0.36]], '#6f757d', 0.1); g.disc(0.5, 0.4, 0.2, null, '#a4483c'); g.disc(0.5, 0.4, 0.16, null, '#a4483c'); g.line([[0.32, 0.4], [0.68, 0.4]], '#a4483c', 0.05); g.line([[0.5, 0.22], [0.5, 0.58]], '#a4483c', 0.05); },
  grate(g) { g.box(0.1, 0.1, 0.8, 0.8, '#2c2830', 0.05); for (let i = 1; i < 6; i++) g.line([[0.1 + i * 0.133, 0.12], [0.1 + i * 0.133, 0.88]], METAL, 0.05); },
  pit(g, w, d) { g.box(0.06, 0.06, w - 0.12, d - 0.12, '#5a4f5e', 0.12); g.box(0.14, 0.16, w - 0.28, d - 0.28, '#2b2331', 0.1, null); g.box(0.22, 0.28, w - 0.44, d - 0.48, '#130e18', 0.08, null); for (let i = 0; i < w * 3; i++) g.line([[0.16 + i * (w - 0.3) / (w * 3), 0.08], [0.18 + i * (w - 0.3) / (w * 3), 0.22]], 'rgba(255,255,255,.18)', 0.03); },
  circle(g, w, d, f) { const c = g.ctx, x = w / 2, y = d / 2, r = Math.min(w, d) / 2 - 0.12, tone = f.color || '#8a4fb0'; c.globalAlpha = 0.16; g.disc(x, y, r, tone, null); c.globalAlpha = 0.8; for (const k of [1, 0.84]) { c.beginPath(); c.arc(x, y, r * k, 0, 7); c.strokeStyle = tone; c.lineWidth = 0.05; c.stroke(); } const n = w > 3 ? 7 : 5, step = n === 7 ? 3 : 2; g.shape(Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + i * step * 2 * Math.PI / n; return [x + Math.cos(a) * r * 0.84, y + Math.sin(a) * r * 0.84]; }), null, tone); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n; g.disc(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92, 0.035, tone, null); } c.globalAlpha = 1; },
  idol(g, w, d) { const s = Math.min(w, d); g.ctx.save(); g.ctx.scale(s, s); g.oval(0.55, 0.58, 0.42, 0.36, 'rgba(30,20,35,.28)', null); g.box(0.12, 0.14, 0.76, 0.7, DARK, 0.05); g.disc(0.5, 0.48, 0.28, '#5f7d6d'); g.shape([[0.3, 0.34], [0.16, 0.12], [0.4, 0.24]], '#e3d8bf'); g.shape([[0.7, 0.34], [0.84, 0.12], [0.6, 0.24]], '#e3d8bf'); g.disc(0.4, 0.45, 0.055, '#e8502f'); g.disc(0.6, 0.45, 0.055, '#e8502f'); g.line([[0.36, 0.62], [0.5, 0.67], [0.64, 0.62]], '#2c3b33', 0.05); g.ctx.restore(); },
  chains(g) { for (const [x, l] of [[0.3, 0.46], [0.68, 0.56]]) { g.disc(x, 0.05, 0.06, METAL); for (let y = 0.13; y < l; y += 0.09) g.oval(x + (y * 40 % 2 > 1 ? 0.012 : -0.012), y, 0.032, 0.055, null, '#565a62'); g.disc(x, l + 0.06, 0.085, null, '#565a62'); } },
  cage(g) { g.box(0.1, 0.08, 0.8, 0.8, 'rgba(60,55,65,.25)', 0.04, '#4d4b52'); for (let i = 1; i < 5; i++) { g.line([[0.1 + i * 0.16, 0.08], [0.1 + i * 0.16, 0.88]], '#565a62', 0.045); } g.line([[0.1, 0.48], [0.9, 0.48]], '#565a62', 0.06); },
  rackbed(g, w, d) { g.box(0.14, 0.12, 0.72, d - 0.26, W2, 0.04); g.box(0.24, 0.34, 0.52, d - 0.7, W3, 0.03); for (const y of [0.2, d - 0.24]) { g.box(0.06, y - 0.09, 0.88, 0.18, W1, 0.06); g.disc(0.06, y, 0.09, METAL); g.disc(0.94, y, 0.09, METAL); } for (const x of [0.34, 0.66]) { g.line([[x, 0.28], [x, 0.62]], '#c9b48a', 0.045); g.line([[x, d - 0.68], [x, d - 0.34]], '#c9b48a', 0.045); } },
  stocks(g) { g.box(0.04, 0.32, 0.92, 0.3, W1, 0.04); g.line([[0.04, 0.47], [0.96, 0.47]], LINE, 0.04); g.disc(0.5, 0.47, 0.1, '#2b1d14'); g.disc(0.22, 0.47, 0.055, '#2b1d14'); g.disc(0.78, 0.47, 0.055, '#2b1d14'); for (const x of [0.1, 0.9]) g.box(x - 0.06, 0.2, 0.12, 0.54, W2, 0.03); },
  maiden(g) { g.shape([[0.36, 0.04], [0.64, 0.04], [0.8, 0.3], [0.74, 0.72], [0.26, 0.72], [0.2, 0.3]], '#565a62'); g.line([[0.5, 0.06], [0.5, 0.72]], '#2c2a30', 0.04); g.disc(0.5, 0.2, 0.1, METAL); g.disc(0.465, 0.19, 0.018, '#2c2a30', null); g.disc(0.535, 0.19, 0.018, '#2c2a30', null); for (const y of [0.42, 0.56]) for (const x of [0.36, 0.64]) g.disc(x, y, 0.025, METAL, null); },
  painting(g, w, d, f) { const c = ['#9c4a30', '#5d3b2a'][Math.floor(hash(f.x, f.y, 3) * 2)], x = hash(f.x, f.y, 4) * 0.16; g.line([[0.16 + x, 0.3], [0.5 + x, 0.24], [0.62 + x, 0.14]], c, 0.09); g.line([[0.2 + x, 0.3], [0.16 + x, 0.5]], c, 0.04); g.line([[0.3 + x, 0.3], [0.32 + x, 0.5]], c, 0.04); g.line([[0.46 + x, 0.28], [0.44 + x, 0.48]], c, 0.04); g.line([[0.62 + x, 0.14], [0.6 + x, 0.03]], c, 0.03); g.line([[0.62 + x, 0.14], [0.7 + x, 0.04]], c, 0.03); g.disc(0.84, 0.44, 0.05, c, null); },
  guano(g, w, d, f) { for (let i = 0; i < 6; i++) g.oval(0.2 + hash(i, f.x, 6) * 0.6, 0.2 + hash(i, f.y, 7) * 0.6, 0.05 + hash(i, 4) * 0.11, 0.04 + hash(i, 5) * 0.08, i % 2 ? 'rgba(240,238,228,.75)' : 'rgba(120,112,96,.4)', null); },
  // outside
  tree(g, w, d, f) {
    const greens = [['#8fae74', '#7c9d63', '#a5c088'], ['#9ab06c', '#86a05a', '#b2c485'], ['#7fa57c', '#6c9470', '#98ba92']][(f.tone || 0) % 3];
    g.oval(w / 2 + 0.12, d / 2 + 0.16, w * 0.52, d * 0.5, 'rgba(40,45,25,.2)', null);
    const n = 9;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + hash(f.x, f.y) * 2; g.disc(w / 2 + Math.cos(a) * w * 0.3, d / 2 + Math.sin(a) * d * 0.3, w * (0.19 + hash(i, f.x, f.y) * 0.05), greens[1], 'rgba(60,80,40,.55)'); }
    g.disc(w / 2, d / 2, w * 0.36, greens[0], null);
    for (let i = 0; i < 6; i++) g.disc(w / 2 - 0.1 + (hash(i, f.x) - 0.5) * w * 0.5, d / 2 - 0.12 + (hash(i, f.y, 3) - 0.5) * d * 0.5, w * 0.07, greens[2], null);
  },
  bush(g, w, d, f) { g.oval(0.55, 0.6, 0.4, 0.34, 'rgba(40,45,25,.18)', null); for (const [x, y, r] of [[0.34, 0.5, 0.22], [0.64, 0.46, 0.24], [0.5, 0.62, 0.22]]) g.disc(x, y, r, (f.tone || 0) % 2 ? '#9ab06c' : '#86a86f', 'rgba(60,80,40,.5)'); },
  flowers(g, w, d, f) { g.box(0.06, 0.02, 0.88, 0.4, '#a89468', 0.08, null); for (let i = 0; i < 7; i++) g.disc(0.14 + i * 0.12, 0.12 + hash(i, f.x) * 0.2, 0.055, [TONES[0], GOLD, '#f3efe4', '#a083b0'][i % 4], 'rgba(60,80,40,.4)'); },
  woodpile(g, w) { for (let i = 0; i < w * 4; i++) for (const y of [0.14, 0.38]) g.disc(0.16 + i * (w - 0.3) / (w * 4 - 1), y, 0.11, i % 2 ? W3 : W1); },
  grave(g, w, d, f) { if (hash(f.x, f.y, 2) > 0.75) { g.line([[0.5, 0.14], [0.5, 0.62]], DARK, 0.11); g.line([[0.32, 0.28], [0.68, 0.28]], DARK, 0.11); } else { g.shape([[0.3, 0.56], [0.3, 0.26], [0.4, 0.14], [0.6, 0.14], [0.7, 0.26], [0.7, 0.56]], STONE); } g.oval(0.5, 0.74, 0.26, 0.12, 'rgba(120,100,60,.28)', null); },
  lamppost(g) { g.disc(0.5, 0.5, 0.42, 'rgba(250,225,140,.4)', null); g.disc(0.5, 0.5, 0.12, '#4d4b52'); g.disc(0.5, 0.5, 0.06, '#f7e7ae', null); },
  bin(g) { g.disc(0.5, 0.36, 0.24, '#8d939b'); g.disc(0.5, 0.36, 0.15, null, '#5c6168'); },
  track(g, w, d) { for (let x = 0.2; x < w; x += 0.62) g.box(x, 0.2, 0.2, d - 0.4, '#7d6248', 0.02, null); for (const y of [0.5, d - 0.5]) { g.line([[0, y], [w, y]], '#5f646c', 0.12); g.line([[0, y - 0.02], [w, y - 0.02]], '#b9bec5', 0.04); } },
  pine: (g, w, d, f) => { shade(g, w, d); drawTree(g.ctx, 'pine', w / 2, d / 2, w * 0.48, f.x * 7 + f.y); },
  palm: (g, w, d, f) => { shade(g, w, d); drawTree(g.ctx, 'palm', w / 2, d / 2, w * 0.5, f.x * 7 + f.y); },
  deadtree: (g, w, d, f) => drawTree(g.ctx, 'bare', w / 2, d / 2, w * 0.52, f.x * 7 + f.y),
  cactus: (g, w, d, f) => drawTree(g.ctx, 'cactus', 0.5, 0.52, 0.5, f.x * 7 + f.y),
  scrub: (g, w, d, f) => drawTree(g.ctx, 'scrub', 0.5, 0.52, 0.52, f.x * 7 + f.y, LEAVES.olive[f.x % 2]),
  stump(g, w, d, f) { const r = Math.min(w, d) / 2; for (let i = 0; i < 5; i++) { const a = i * 1.257 + hash(f.x, f.y); g.line([[w / 2, d / 2], [w / 2 + Math.cos(a) * r * 0.94, d / 2 + Math.sin(a) * r * 0.94]], W2, r * 0.28); } g.disc(w / 2, d / 2, r * 0.66, W2); g.disc(w / 2, d / 2, r * 0.54, W3, null); for (const q of [0.4, 0.26, 0.12]) g.disc(w / 2, d / 2, r * q, null, 'rgba(61,40,23,.4)'); },
  reeds(g, w, d, f) { for (let i = 0; i < 9; i++) { const x = 0.12 + hash(i, f.x, 11) * 0.76, y = 0.34 + hash(i, f.y, 12) * 0.56, l = 0.26 + hash(i, f.x, f.y) * 0.18, t = (hash(i, f.y, 13) - 0.5) * 0.18; g.line([[x, y], [x + t, y - l]], i % 2 ? '#6f8a4a' : '#8a9d57', 0.05); if (i % 3 === 0) g.line([[x + t * 0.8, y - l * 0.8], [x + t, y - l]], '#7a5230', 0.085); } },
  hedge(g, w) { g.box(0.02, 0.24, w - 0.04, 0.6, 'rgba(40,45,25,.2)', 0.2, null); for (let i = 0; i < w * 3; i++) g.disc(0.18 + i * (w - 0.36) / (w * 3 - 1), 0.48 + (i % 2 ? 0.04 : -0.04), 0.23, i % 2 ? '#7c9d63' : '#8bab70', '#4e6a3a'); g.line([[0.2, 0.4], [w - 0.2, 0.4]], 'rgba(200,220,170,.5)', 0.1); },
  standing(g, w, d, f) { const t = (hash(f.x, f.y, 14) - 0.5) * 0.5, c = g.ctx; g.oval(0.62, 0.7, 0.36, 0.24, 'rgba(30,20,35,.28)', null); c.save(); c.translate(0.5, 0.48); c.rotate(t); g.shape([[-0.36, -0.12], [-0.2, -0.24], [0.26, -0.22], [0.38, -0.04], [0.28, 0.2], [-0.28, 0.22]], '#a6a096'); g.shape([[-0.24, -0.08], [-0.12, -0.17], [0.2, -0.14], [0.26, -0.03], [0.16, 0.08], [-0.2, 0.09]], '#c9c4ba', 'rgba(61,40,23,.3)'); c.restore(); },
  column(g) { g.oval(0.58, 0.62, 0.4, 0.34, 'rgba(30,20,35,.25)', null); g.disc(0.5, 0.5, 0.37, STONE); g.shape([[0.3, 0.34], [0.52, 0.24], [0.74, 0.42], [0.66, 0.68], [0.42, 0.72], [0.28, 0.56]], '#d8d3ca', 'rgba(61,40,23,.45)'); },
  fallencolumn(g, w, d) { for (let i = 0; i < d - 0.3; i += 0.62) { g.box(0.24 + (i % 2) * 0.03, 0.08 + i, 0.52, 0.56, STONE, 0.06); g.line([[0.4, 0.12 + i], [0.4, 0.58 + i]], 'rgba(61,40,23,.3)', 0.03); g.line([[0.6, 0.12 + i], [0.6, 0.58 + i]], 'rgba(255,255,255,.5)', 0.03); } },
  shrine(g) { g.box(0.16, 0.12, 0.68, 0.62, DARK, 0.04); g.box(0.24, 0.18, 0.52, 0.46, '#d8d3ca', 0.03); g.shape([[0.5, 0.2], [0.66, 0.42], [0.5, 0.6], [0.34, 0.42]], '#a4483c'); g.disc(0.5, 0.4, 0.07, GOLD); for (const x of [0.24, 0.76]) g.disc(x, 0.84, 0.05, '#f7d06a', 'rgba(150,90,30,.6)'); },
  stepsdown(g, w, d) { g.box(0.06, 0.02, w - 0.12, d - 0.08, DARK, 0.04); const n = d * 3; for (let i = 0; i < n; i++) { const k = i / (n - 1), c = Math.round(205 - (1 - k) * 165); g.box(0.2, 0.16 + i * (d - 0.36) / n, w - 0.4, (d - 0.36) / n, `rgb(${c},${c - 6},${c - 12})`, 0.01, 'rgba(30,20,25,.5)'); } },
  cavemouth(g, w, d) { g.shape([[0.02, 0], [w * 0.16, d * 0.62], [w * 0.36, d * 0.9], [w * 0.64, d * 0.92], [w * 0.85, d * 0.6], [w - 0.02, 0]], '#8d857b'); g.shape([[w * 0.14, 0], [w * 0.25, d * 0.46], [w * 0.42, d * 0.68], [w * 0.6, d * 0.68], [w * 0.75, d * 0.44], [w * 0.86, 0]], '#1d1622', null); },
  // camps and the country
  tent(g, w, d, f) { const c = pick(f, ['#cdb98f', '#b7a27c', '#a9ab8a', '#c2a58a']); for (const [x, y] of [[0.06, 0.1], [w - 0.06, 0.1], [0.06, d - 0.16], [w - 0.06, d - 0.16]]) g.line([[x, y], [w / 2, y < 1 ? 0.24 : d - 0.36]], 'rgba(61,40,23,.55)', 0.03); g.box(0.28, 0.26, w - 0.44, d - 0.44, 'rgba(40,30,20,.22)', 0.03, null); g.box(0.2, 0.16, w - 0.4, d - 0.4, c, 0.03); g.ctx.fillStyle = 'rgba(255,255,255,.22)'; g.ctx.fillRect(0.2, 0.16, (w - 0.4) / 2, d - 0.4); g.line([[w / 2, 0.16], [w / 2, d - 0.24]], LINE, 0.06); g.shape([[w / 2, d - 0.62], [w / 2 + 0.24, d - 0.24], [w / 2 - 0.24, d - 0.24]], '#4a3a2c'); },
  pavilion(g, w, d, f) { const c = pick(f, ['#a4483c', '#4f6d8f', '#7a5a86']), x = w / 2, y = d / 2, r = w / 2 - 0.14, at = (a, q) => [x + Math.cos(a) * r * q, y + Math.sin(a) * r * q]; g.oval(x + 0.1, y + 0.14, r, r, 'rgba(40,30,20,.22)', null); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + 0.13; g.shape([[x, y], at(a, 1), at(a + Math.PI / 6, 1)], i % 2 ? '#efe4cc' : c, 'rgba(61,40,23,.5)'); } g.disc(x, y, 0.13, GOLD); },
  steed(g, w, d, f) { const c = ['#8a5f3a', '#6d4a30', '#a98a68', '#5b5148', '#d3c7b2'][Math.floor(hash(f.x, f.y, 15) * 5)]; g.oval(0.58, 1.08, 0.24, 0.56, 'rgba(30,20,15,.2)', null); g.line([[0.5, 1.5], [0.44, 1.86]], '#3b2a20', 0.1); g.oval(0.5, 1.02, 0.22, 0.54, c); g.oval(0.5, 0.42, 0.11, 0.24, c); g.oval(0.5, 0.2, 0.09, 0.14, c); g.line([[0.5, 0.26], [0.5, 0.72]], '#3b2a20', 0.07); g.box(0.36, 0.86, 0.28, 0.34, '#7b3f30', 0.08); },
  hitching(g, w) { g.line([[0.14, 0.2], [w - 0.14, 0.2]], W2, 0.09); for (const x of [0.16, w / 2, w - 0.16]) g.disc(x, 0.2, 0.09, W1); },
  signpost(g) { g.oval(0.56, 0.6, 0.12, 0.09, 'rgba(30,20,15,.3)', null); g.shape([[0.08, 0.3], [0.52, 0.22], [0.54, 0.38], [0.1, 0.46], [0, 0.39]], W3); g.shape([[0.46, 0.52], [0.86, 0.6], [0.96, 0.7], [0.84, 0.76], [0.46, 0.68]], W1); g.disc(0.5, 0.48, 0.09, W2); },
  barricade(g, w) { g.box(0.08, 0.34, w - 0.16, 0.24, W2, 0.05); for (let i = 0; i < w * 3; i++) { const x = 0.2 + i * (w - 0.4) / (w * 3 - 1); g.shape([[x - 0.07, 0.62], [x + 0.05, 0.62], [x + 0.1 + (i % 2) * 0.05, 0.1]], i % 2 ? W3 : W1); } },
  sandbags(g, w) { for (const [y, o] of [[0.24, 0], [0.48, 0.2]]) for (let x = 0.06 + o; x < w - 0.3; x += 0.42) g.oval(x + 0.2, y + 0.1, 0.22, 0.13, '#cbb78a'); },
  haystack(g, w, d, f) { const r = w / 2 - 0.14; g.oval(w / 2 + 0.1, d / 2 + 0.14, r, r, 'rgba(60,45,15,.24)', null); g.disc(w / 2, d / 2, r, '#d9bf6b'); for (let i = 0; i < 26; i++) { const a = hash(i, f.x, 16) * 6.28, q = 0.3 + hash(i, f.y, 17) * 0.62; g.line([[w / 2 + Math.cos(a) * r * q * 0.7, d / 2 + Math.sin(a) * r * q * 0.7], [w / 2 + Math.cos(a) * r * q, d / 2 + Math.sin(a) * r * q]], i % 2 ? 'rgba(140,105,30,.5)' : 'rgba(245,225,150,.8)', 0.045); } g.disc(w / 2, d / 2, r * 0.14, '#c2a34d'); },
  scarecrow(g) { g.line([[0.1, 0.46], [0.9, 0.46]], W2, 0.08); g.box(0.28, 0.32, 0.44, 0.34, '#8d6f4c', 0.05); g.box(0.12, 0.38, 0.18, 0.16, '#a4483c', 0.03); g.box(0.7, 0.38, 0.18, 0.16, '#a4483c', 0.03); g.disc(0.5, 0.42, 0.2, '#d8bf72'); g.disc(0.5, 0.42, 0.1, '#c2a34d'); },
  beehive(g) { for (const [x, y] of [[0.3, 0.36], [0.7, 0.4]]) { g.disc(x, y, 0.2, '#dcc374'); g.disc(x, y, 0.12, null, 'rgba(140,105,30,.6)'); g.disc(x, y, 0.04, LINE, null); } },
  gallows(g, w) { g.box(0.06, 0.14, w - 0.12, 0.72, W3, 0.03); for (let i = 1; i < w * 3; i++) g.line([[0.06 + i * (w - 0.12) / (w * 3), 0.14], [0.06 + i * (w - 0.12) / (w * 3), 0.86]], 'rgba(61,40,23,.35)', 0.03); g.line([[0.24, 0.5], [w - 0.4, 0.5]], W2, 0.13); g.disc(0.24, 0.5, 0.11, W2); g.disc(w - 0.44, 0.62, 0.1, null, '#d8c48f'); g.line([[w - 0.44, 0.5], [w - 0.44, 0.54]], '#d8c48f', 0.05); },
  opengrave(g, w, d) { g.oval(0.86, d / 2, 0.24, d * 0.4, '#9a7b52'); g.box(0.12, 0.12, 0.56, d - 0.28, '#6d5437', 0.05); g.box(0.2, 0.22, 0.42, d - 0.46, '#2c2019', 0.04, null); },
  picnic(g, w, d) { g.box(0.1, 0.16, w - 0.2, 0.26, W2, 0.04); g.box(0.1, d - 0.42, w - 0.2, 0.26, W2, 0.04); g.box(0.16, 0.56, w - 0.32, d - 1.12, W1, 0.04); g.line([[0.2, d / 2], [w - 0.2, d / 2]], 'rgba(61,40,23,.4)', 0.03); },
  // streets and squares
  marketstall(g, w, d, f) { const c = pick(f, ['#a4483c', '#4f6d8f', '#64805a', '#b98a35', '#7a5a86']); g.box(0.12, 0.2, w - 0.12, d - 0.2, 'rgba(40,30,20,.22)', 0.03, null); const n = w * 3; for (let i = 0; i < n; i++) g.box(0.06 + i * (w - 0.12) / n, 0.08, (w - 0.12) / n, d - 0.34, i % 2 ? '#f3ead6' : c, 0, null); g.box(0.06, 0.08, w - 0.12, d - 0.34, null, 0.02); for (let i = 0; i < w * 4; i++) g.disc(0.2 + i * (w - 0.4) / (w * 4 - 1), d - 0.17, 0.075, ['#c9743c', '#7f9a5b', '#dfb85a', '#a4483c'][Math.floor(hash(i, f.x, f.y) * 4)], 'rgba(61,40,23,.5)'); },
  fountain(g, w, d) { const x = w / 2, y = d / 2, r = w / 2 - 0.08; g.disc(x + 0.06, y + 0.09, r, 'rgba(30,20,35,.2)', null); g.disc(x, y, r, STONE); g.disc(x, y, r * 0.84, '#8fbcc6'); for (const q of [0.68, 0.5]) g.disc(x, y, r * q, null, 'rgba(255,255,255,.6)'); g.disc(x, y, r * 0.32, '#d8d3ca'); g.disc(x, y, r * 0.18, '#a9ced6'); g.disc(x, y, r * 0.08, WHITE); },
  monument(g, w, d) { g.box(0.16, 0.2, w - 0.2, d - 0.2, 'rgba(30,20,35,.22)', 0.03, null); g.box(0.08, 0.08, w - 0.16, d - 0.16, DARK, 0.04); g.box(0.26, 0.26, w - 0.52, d - 0.52, STONE, 0.03); g.box(0.52, 0.52, w - 1.04, d - 1.04, '#d8d3ca', 0.02); g.line([[0.52, 0.52], [w - 0.52, d - 0.52]], 'rgba(61,40,23,.4)', 0.035); g.line([[w - 0.52, 0.52], [0.52, d - 0.52]], 'rgba(61,40,23,.4)', 0.035); },
  gazebo(g, w, d) { const x = w / 2, y = d / 2, r = w / 2 - 0.12, at = (i, q) => [x + Math.cos(i * Math.PI / 4 + 0.3927) * r * q, y + Math.sin(i * Math.PI / 4 + 0.3927) * r * q]; g.oval(x + 0.14, y + 0.2, r, r, 'rgba(30,20,35,.22)', null); for (let i = 0; i < 8; i++) { g.shape([[x, y], at(i, 1), at(i + 1, 1)], ['#b0654f', '#a65b46', '#b9705a', '#a25540'][i % 4]); for (const q of [0.34, 0.58, 0.8]) g.line([at(i, q), at(i + 1, q)], 'rgba(60,25,15,.3)', 0.035); } g.disc(x, y, 0.16, GOLD); },
  laundry(g, w) { g.line([[0.1, 0.3], [w - 0.1, 0.3]], 'rgba(61,40,23,.7)', 0.03); for (const x of [0.1, w - 0.1]) g.disc(x, 0.3, 0.07, W2); for (let i = 0; i < w * 2; i++) g.box(0.26 + i * (w - 0.5) / (w * 2), 0.27, 0.32, 0.36, [WHITE, '#a9bccb', '#d8b8a8', '#cfd6b8'][i % 4], 0.03, 'rgba(61,40,23,.5)'); },
  hydrant(g) { g.box(0.28, 0.42, 0.44, 0.14, '#b8453a', 0.04); g.disc(0.5, 0.49, 0.16, '#cf5a4c'); g.disc(0.5, 0.49, 0.07, '#e9a59b'); },
  mailbox(g) { g.box(0.3, 0.26, 0.42, 0.4, '#3f5f86', 0.07); g.line([[0.36, 0.38], [0.66, 0.38]], '#d9e2ec', 0.05); },
  phonebox(g) { g.box(0.18, 0.12, 0.64, 0.64, '#a4483c', 0.04); g.box(0.27, 0.21, 0.46, 0.46, GLASS, 0.02); g.line([[0.5, 0.21], [0.5, 0.67]], '#a4483c', 0.04); g.line([[0.27, 0.44], [0.73, 0.44]], '#a4483c', 0.04); },
  fuelpump(g) { g.box(0.1, 0.2, 0.8, 0.6, '#c8c4bb', 0.05); g.box(0.3, 0.28, 0.4, 0.4, '#b8453a', 0.05); g.disc(0.5, 0.48, 0.13, WHITE); g.line([[0.7, 0.56], [0.84, 0.72]], LINE, 0.05); },
  pole(g) { g.line([[0.08, 0.5], [0.92, 0.5]], W2, 0.1); for (const x of [0.14, 0.32, 0.68, 0.86]) g.disc(x, 0.5, 0.05, GLASS); g.disc(0.5, 0.5, 0.12, W1); },
  truck(g, w, d, f) { const p = 0.14, c = f.color || ['#5f7257', '#7a4f42', '#51626f'][Math.floor(hash(f.x, f.y, 18) * 3)]; g.box(p + 0.08, 0.16, w - p * 2, d - 0.2, 'rgba(30,20,30,.2)', 0.05, null); g.box(p + 0.1, 0.06, w - p * 2 - 0.2, 0.62, c, 0.16); g.box(p, 0.6, w - p * 2, 0.74, c, 0.08); g.box(p + 0.12, 0.66, w - p * 2 - 0.24, 0.26, GLASS, 0.05); g.box(p - 0.03, 1.42, w - p * 2 + 0.06, d - 1.52, W1, 0.03); for (let y = 1.66; y < d - 0.2; y += 0.3) g.line([[p, y], [w - p, y]], 'rgba(61,40,23,.4)', 0.03); },
  // boats, docks and rails
  rowboat(g, w, d) { hull(g, w, d, '#a87d4e', '#d0ab78'); for (const q of [0.34, 0.56, 0.76]) g.box(w / 2 - 0.3, d * q, 0.6, 0.15, W2, 0.02); g.line([[0.06, d * 0.3], [w + 0.02, d * 0.72]], W3, 0.06); },
  fishingboat(g, w, d) { hull(g, w, d, '#8a5f3a', '#c79a66'); for (let i = 1; i < 4; i++) g.line([[i * w / 4, d * 0.22], [i * w / 4, d * 0.93]], 'rgba(61,40,23,.3)', 0.03); g.box(w / 2 - 0.48, d * 0.58, 0.96, 0.92, '#dcd0b4', 0.06); g.box(w / 2 - 0.34, d * 0.58 + 0.12, 0.68, 0.24, GLASS, 0.03); g.disc(w / 2, d * 0.36, 0.13, W2); g.line([[w / 2, d * 0.36], [w / 2, d * 0.12]], W2, 0.06); g.disc(w / 2 - 0.3, d * 0.9, 0.16, null, '#a88a58'); },
  ship(g, w, d) { hull(g, w, d, '#6d4a30', '#c39561'); for (let i = 1; i < w * 2; i++) g.line([[i / 2, d * (0.2 + 0.12 * Math.abs(i / w - 1))], [i / 2, d * 0.94]], 'rgba(61,40,23,.28)', 0.03); g.box(0.5, d * 0.76, w - 1, d * 0.19, '#b1824f', 0.06); g.line([[0.5, d * 0.76], [w - 0.5, d * 0.76]], LINE, 0.09); g.box(w / 2 - 0.6, d * 0.52, 1.2, 1.1, '#4c3827', 0.04); for (let i = 1; i < 4; i++) g.line([[w / 2 - 0.6, d * 0.52 + i * 0.275], [w / 2 + 0.6, d * 0.52 + i * 0.275]], W1, 0.05); for (const q of [0.3, 0.66]) { g.disc(w / 2, d * q, 0.24, W2); g.line([[-0.2, d * q], [w + 0.2, d * q]], W1, 0.13); g.disc(w / 2, d * q, 0.14, W3); } g.line([[w / 2, 0.1], [w / 2, -0.9]], W2, 0.12); g.disc(w / 2, d * 0.86, 0.2, null, W2); },
  wreck(g, w, d) { hull(g, w, d, '#7c6a55', '#5f5142'); for (let q = 0.24; q < 0.86; q += 0.12) { g.line([[0.16, d * q], [w * 0.4, d * q + 0.06]], '#a08d74', 0.1); g.line([[w - 0.16, d * q], [w * 0.62, d * q + 0.06]], '#a08d74', 0.1); } g.line([[w / 2, 0.3], [w / 2, d - 0.3]], '#a08d74', 0.12); g.shape([[w * 0.62, d * 0.5], [w * 1.06, d * 0.46], [w * 1.02, d * 0.68], [w * 0.66, d * 0.66]], '#e2cfa0', null); },
  nets(g, w, d, f) { g.oval(0.5, 0.5, 0.42, 0.34, 'rgba(150,130,90,.5)', 'rgba(61,40,23,.5)'); for (let i = 0; i < 6; i++) { g.line([[0.14 + i * 0.13, 0.26], [0.26 + i * 0.12, 0.76]], 'rgba(61,40,23,.4)', 0.025); g.line([[0.26 + i * 0.12, 0.24], [0.12 + i * 0.13, 0.74]], 'rgba(61,40,23,.4)', 0.025); } for (let i = 0; i < 4; i++) g.disc(0.2 + hash(i, f.x, 19) * 0.6, 0.3 + hash(i, f.y, 20) * 0.4, 0.05, '#c98f6a'); },
  crane(g, w, d) { g.box(w / 2 - 0.5, d - 1.12, 1, 1, W2, 0.05); g.disc(w / 2, d - 0.62, 0.36, W1); g.line([[w / 2 - 0.12, d - 0.6], [w / 2 - 0.04, 0.2]], W1, 0.13); g.line([[w / 2 + 0.12, d - 0.6], [w / 2 + 0.04, 0.2]], W1, 0.13); for (let y = 0.6; y < d - 0.9; y += 0.36) g.line([[w / 2 - 0.1, y], [w / 2 + 0.1, y + 0.2]], W2, 0.05); g.disc(w / 2, 0.18, 0.1, METAL); g.box(w / 2 - 0.26, -0.12, 0.52, 0.42, W3, 0.03); },
  bollard(g) { g.disc(0.5, 0.5, 0.2, '#4d4b52'); g.disc(0.5, 0.5, 0.1, '#77747e'); g.line([[0.68, 0.56], [0.94, 0.74]], '#c0a676', 0.07); },
  boxcar(g, w, d, f) { const c = f.color || ['#8f4a3a', '#5d6a57', '#6f5a48'][Math.floor(hash(f.x, f.y, 21) * 3)]; g.box(0.22, 0.12, w - 0.36, d - 0.14, 'rgba(30,20,30,.24)', 0.03, null); g.box(0.14, 0.05, w - 0.28, d - 0.12, c, 0.03); g.box(w / 2 - 0.16, 0.05, 0.32, d - 0.12, 'rgba(255,255,255,.16)', 0, null); for (let y = 0.5; y < d - 0.2; y += 0.46) g.line([[0.16, y], [w - 0.16, y]], 'rgba(30,15,10,.35)', 0.035); for (const y of [0.02, d - 0.06]) g.box(w / 2 - 0.09, y - 0.08, 0.18, 0.16, '#4d4b52', 0.02); },
  watertower(g, w, d) { const r = w / 2 - 0.12; g.disc(w / 2 + 0.12, d / 2 + 0.16, r, 'rgba(30,20,35,.24)', null); g.disc(w / 2, d / 2, r, W1); g.disc(w / 2, d / 2, r * 0.86, W3); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; g.line([[w / 2, d / 2], [w / 2 + Math.cos(a) * r * 0.86, d / 2 + Math.sin(a) * r * 0.86]], 'rgba(61,40,23,.35)', 0.03); } g.disc(w / 2, d / 2, 0.1, METAL); },
};
const shade = (g, w, d) => g.oval(w / 2 + 0.12, d / 2 + 0.16, w * 0.46, d * 0.44, 'rgba(40,45,25,.2)', null);
/** A boat's outline, bow to the back edge, and the deck inside it. */
function hull(g, w, d, side, deck) {
  const c = g.ctx, body = (p) => { c.beginPath(); c.moveTo(w / 2, p); c.bezierCurveTo(w - p, d * 0.14, w - p, d * 0.3, w - p, d * 0.5); c.bezierCurveTo(w - p, d * 0.8, w - p * 1.4, d - p, w * 0.72, d - p); c.lineTo(w * 0.28, d - p); c.bezierCurveTo(p * 1.4, d - p, p, d * 0.8, p, d * 0.5); c.bezierCurveTo(p, d * 0.3, p, d * 0.14, w / 2, p); c.closePath(); };
  body(0.03); c.fillStyle = side; c.fill(); c.strokeStyle = LINE; c.lineWidth = 0.05; c.stroke();
  body(0.1 + w * 0.045); c.fillStyle = deck; c.fill(); c.strokeStyle = 'rgba(61,40,23,.5)'; c.lineWidth = 0.035; c.stroke();
}
function shelvesRow(g, w, y) { const n = Math.round(w * 7); for (let i = 0; i < n; i++) { g.ctx.fillStyle = BOOKS[Math.floor(hash(i, y * 100, w) * 6)]; g.ctx.fillRect(0.07 + i * (w - 0.14) / n, y, (w - 0.14) / n * 0.8, 0.26); } }

/** What the map editor's picker offers, by group: kind → [name, squares
 *  across, squares deep, sides with chairs]. */
export const PIECE_SETS = {
  'Tables and seating': {
    roundtable: ['Round table', 1, 1, 'nesw'], longtable: ['Long table', 3, 1, 'ns'], hightable: ['High table', 4, 2], cardtable: ['Card table', 1, 1, 'nesw'],
    worktable: ['Plain table', 2, 1], lowtable: ['Low table', 2, 1], sidetable: ['Side table', 1, 1], chair: ['Chair', 1, 1], armchair: ['Armchair', 1, 1], sofa: ['Sofa', 2, 1],
    bench: ['Bench', 2, 1], settle: ['Settle', 2, 1], booth: ['Booth', 2, 2], bar: ['Bar with stools', 4, 1, 's'], counter: ['Counter', 3, 1],
  },
  'Beds and storage': {
    bed: ['Bed', 1, 2], doublebed: ['Double bed', 2, 2], bunk: ['Bunk bed', 1, 2], pallet: ['Straw pallet', 1, 2], cot: ['Cot', 1, 1], hospitalbed: ['Hospital bed', 1, 2],
    wardrobe: ['Wardrobe', 2, 1], dresser: ['Dressing table', 1, 1], chest: ['Chest', 1, 1], trunk: ['Trunk', 1, 1], shelf: ['Shelves', 2, 1], bookcase: ['Bookcase', 2, 1], stack: ['Library stack', 4, 1],
    barrel: ['Barrel', 1, 1], cask: ['Cask', 1, 1], crate: ['Crate', 1, 1], crates: ['Stacked crates', 2, 2], sack: ['Sacks', 1, 1], winerack: ['Wine rack', 2, 1], safe: ['Safe', 1, 1], files: ['Filing cabinet', 1, 1], lockers: ['Lockers', 2, 1],
  },
  'Kitchen and washing': {
    hearth: ['Fireplace', 2, 1], stove: ['Stove', 1, 1], sink: ['Sink', 1, 1], worktop: ['Worktop', 2, 1], icebox: ['Icebox', 1, 1], washtub: ['Washtub', 1, 1], bucket: ['Bucket', 1, 1], churn: ['Churn', 1, 1],
    tub: ['Bathtub', 1, 2], toilet: ['Toilet', 1, 1], privy: ['Privy', 1, 1], basin: ['Basin', 1, 1], washstand: ['Washstand', 1, 1],
  },
  'Work and study': {
    desk: ['Desk', 2, 2], writingdesk: ['Writing desk', 2, 1], schooldesk: ['School desk', 2, 1], board: ['Blackboard', 3, 1], workbench: ['Workbench', 3, 1], toolrack: ['Tool rack', 1, 1], anvil: ['Anvil', 1, 1], forge: ['Forge', 2, 2],
    labbench: ['Laboratory bench', 3, 1], still: ['Still', 2, 2], telescope: ['Telescope', 2, 2], globe: ['Globe', 1, 1], operating: ['Operating table', 1, 2], cabinet: ['Medicine cabinet', 1, 1], boiler: ['Boiler', 2, 2], machine: ['Machine', 2, 1],
    display: ['Display table', 2, 1], case: ['Glass case', 2, 1], rack: ['Weapon rack', 1, 1],
  },
  'Worship and show': {
    altar: ['Altar', 2, 1], pew: ['Pew', 3, 1], lectern: ['Lectern', 1, 1], font: ['Font', 1, 1], candles: ['Candles', 1, 1], organ: ['Organ', 2, 1], bell: ['Bell', 2, 2], tomb: ['Tomb', 1, 2], bones: ['Bone niche', 1, 1], statue: ['Statue', 1, 1],
    dais: ['Dais', 3, 2], seats: ['Theater seats', 4, 1], backdrop: ['Curtain', 4, 1], piano: ['Piano', 2, 1], grandpiano: ['Grand piano', 2, 2], bandstand: ['Bandstand', 4, 2], billiards: ['Billiard table', 4, 2], jukebox: ['Jukebox', 1, 1],
  },
  'Rugs and lights': { rug: ['Rug', 3, 2], plant: ['Plant', 1, 1], clock: ['Clock', 1, 1], coats: ['Coat hooks', 1, 1], lamp: ['Lamp', 1, 1], brazier: ['Brazier', 1, 1], ladder: ['Ladder', 1, 1], ropes: ['Ropes', 1, 1] },
  Dungeons: {
    pillar: ['Pillar', 1, 1], torch: ['Wall torch', 1, 1], campfire: ['Campfire', 1, 1], bedroll: ['Bedroll', 1, 2], cauldron: ['Cauldron', 1, 1], throne: ['Throne', 1, 1], hoard: ['Treasure hoard', 1, 1], urn: ['Urn', 1, 1],
    coffin: ['Coffin', 1, 2], skeleton: ['Skeleton', 1, 1], bonepile: ['Bones', 1, 1], webbing: ['Spider web', 1, 1], eggs: ['Eggs', 1, 1], nest: ['Nest', 2, 2], idol: ['Idol', 2, 2], circle: ['Ritual circle', 3, 3], pit: ['Pit', 2, 2],
    chains: ['Wall chains', 1, 1], cage: ['Cage', 1, 1], stocks: ['Stocks', 1, 1], rackbed: ['Torture rack', 1, 3], maiden: ['Iron maiden', 1, 1], rubble: ['Rubble', 1, 1], boulders: ['Boulders', 2, 2], cairn: ['Cairn', 1, 1],
    stalagmite: ['Stalagmite', 1, 1], mushrooms: ['Mushrooms', 1, 1], crystals: ['Crystals', 1, 1], ore: ['Ore vein', 1, 1], minecart: ['Mine cart', 1, 1], timber: ['Mine timber', 2, 1], valve: ['Pipe and valve', 1, 1], grate: ['Grate', 1, 1], log: ['Fallen log', 1, 1],
  },
  'Trees and plants': {
    tree: ['Tree', 2, 2], pine: ['Pine', 2, 2], palm: ['Palm', 2, 2], deadtree: ['Bare tree', 2, 2], bush: ['Bush', 1, 1], scrub: ['Scrub', 1, 1], cactus: ['Cactus', 1, 1], hedge: ['Hedge', 2, 1], reeds: ['Reeds', 1, 1], flowers: ['Flower bed', 1, 1], stump: ['Stump', 1, 1],
  },
  'Camp and country': {
    tent: ['Tent', 2, 2], pavilion: ['Pavilion', 3, 3], steed: ['Horse', 1, 2], hitching: ['Hitching rail', 2, 1], cart: ['Cart', 2, 3], barricade: ['Barricade', 2, 1], sandbags: ['Sandbags', 2, 1], woodpile: ['Woodpile', 2, 1],
    hay: ['Hay bale', 1, 1], haystack: ['Haystack', 2, 2], scarecrow: ['Scarecrow', 1, 1], beehive: ['Beehives', 1, 1], trough: ['Trough', 2, 1], stall: ['Stall with a horse', 2, 2], well: ['Well', 1, 1], signpost: ['Signpost', 1, 1],
    shrine: ['Roadside shrine', 1, 1], standing: ['Standing stone', 1, 1], altarstone: ['Altar stone', 2, 1], column: ['Broken column', 1, 1], fallencolumn: ['Fallen column', 1, 3], grave: ['Grave', 1, 1], opengrave: ['Open grave', 1, 2], gallows: ['Gallows', 2, 1], stepsdown: ['Steps down', 2, 2], cavemouth: ['Cave mouth', 2, 1],
  },
  'Streets and squares': {
    marketstall: ['Market stall', 2, 1, ''], fountain: ['Fountain', 3, 3], monument: ['Monument', 2, 2], gazebo: ['Bandstand roof', 4, 4], picnic: ['Picnic table', 2, 2], lamppost: ['Lamppost', 1, 1], bin: ['Dustbin', 1, 1], laundry: ['Laundry line', 3, 1],
    car: ['Car', 2, 4], truck: ['Truck', 2, 4], hydrant: ['Hydrant', 1, 1], mailbox: ['Mailbox', 1, 1], phonebox: ['Phone box', 1, 1], fuelpump: ['Fuel pump', 1, 1], pole: ['Telegraph pole', 1, 1],
  },
  'Boats and rails': {
    rowboat: ['Rowing boat', 1, 3], fishingboat: ['Fishing boat', 2, 5], ship: ['Ship', 4, 12], wreck: ['Wreck', 2, 5], nets: ['Nets', 1, 1], crane: ['Crane', 2, 3], bollard: ['Mooring post', 1, 1], boxcar: ['Boxcar', 2, 5], watertower: ['Water tower', 2, 2], track: ['Rails', 3, 2],
  },
};
const LISTED = new Map(Object.values(PIECE_SETS).flatMap((set) => Object.entries(set)));
const COVERS = new Set(['bed', 'doublebed', 'sofa', 'armchair', 'booth', 'rug', 'backdrop', 'car', 'truck', 'bedroll', 'circle', 'tent', 'pavilion', 'marketstall', 'boxcar']);

/** A placed piece's kind is 'piece:<kind>'; this gives its name and size in
 *  squares, or null for anything else. `tints` says whether a color shows. */
export function placedPiece(kind) {
  const key = String(kind).startsWith('piece:') ? kind.slice(6) : '';
  const found = LISTED.get(key);
  return found ? { key, label: found[0], w: found[1], d: found[2], seats: found[3] || '', tints: COVERS.has(key) } : null;
}

/** Draw a piece placed by hand: centered on (x, y) and turned `rot` degrees.
 *  `id` picks its small variations, so they stay put when it moves. */
export function drawPlacedPiece(ctx, { kind, id, color, size = 1, rot = 0 }, x, y, cell = SURFACE_CELL) {
  const p = placedPiece(kind), paint = PIECES[p.key];
  const n = [...String(id || '')].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) & 0xffff, 7);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot * Math.PI / 180);
  ctx.scale(cell * size, cell * size);
  ctx.translate(-p.w / 2, -p.d / 2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  paint(pen(ctx), p.w, p.d, { kind: p.key, x: n & 255, y: n >> 8, w: p.w, d: p.d, seats: p.seats, tone: n % 3, color: p.tints ? color : '' });
  ctx.restore();
}

/** Draw one piece; the context is in native map pixels, `cell` of them to a
 *  square. `back` moves a piece that stands against a wall up to it. */
export function drawPiece(ctx, f, back = 0, cell = SURFACE_CELL) {
  const paint = PIECES[f.kind];
  if (!paint) return;
  const [bw, bh] = f.rot % 2 ? [f.d, f.w] : [f.w, f.d];
  ctx.save();
  ctx.translate((f.x + bw / 2) * cell, (f.y + bh / 2) * cell);
  ctx.rotate((f.rot || 0) * Math.PI / 2);
  ctx.scale(cell, cell);
  ctx.translate(-f.w / 2, -f.d / 2 - (f.wall ? back : 0));
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  paint(pen(ctx), f.w, f.d, f);
  ctx.restore();
}
