// Draws the dungeon plans of dungeonplans.js: hatched rock, floors with one true
// outline (rough round natural rock, square or curved round built rooms), then
// water, chasms, bridges, rails, doors, stairs and what stands in the rooms.
//
// Everything is drawn in the props' own units, 26 to a square; the caller's
// `cell` says how many native pixels a square takes. Nothing here draws from a
// generator stream: small variations hash the cell they are in.

import { SOLID, FLOOR, DOOR, SECRET, WATER, CHASM, STEP, open, curveOf } from './dungeonsite.js';
import { delvePlayerView } from './dungeonplans.js';
import { THEMES, doorOf, kitGrid } from './dungeonfit.js';
import { acrossWall } from './buildingplans.js';
import { drawFlight, drawRoomLabels, drawSecret } from './buildingart.js';
import { paver, hash, SURFACE_CELL } from './surfaces.js';
import { drawPiece } from './pieces.js';
import { SHARP, ROUGH, trace, outline, wobble, around } from './outlines.js';

const C = SURFACE_CELL;

/** Dark stone for the screen, ink on paper for the printer. */
export const DELVE_LOOKS = { stone: 'Dark stone', paper: 'Ink on paper' };
const LOOKS = {
  stone: { rock: '#2b2434', blots: ['#312940', '#251e2d'], hatch: 'rgba(160,142,176,.36)', ink: '#130d19', wall: '#8a8292', grid: 'rgba(60,42,30,.2)', shade: 0.075, tag: '#f0e3c4' },
  paper: { rock: '#f4ecda', blots: null, hatch: 'rgba(58,40,28,.7)', ink: '#2a1c14', wall: null, grid: 'rgba(70,50,35,.24)', shade: 0.03, floor: '#fffdf8', tag: '#fffdf8' },
};

// ---------- outlines ----------

/** Follow a passage's wall from a corner until it meets the curve. */
function meet(bend, x, y, [dx, dy]) {
  const was = bend.has(x, y), s = was ? 1 : -1; // inside already: go on outward
  let a = 0, b = 0;
  while (b < 6 && bend.has(x + dx * s * b, y + dy * s * b) === was) { a = b; b += 0.2; }
  if (b >= 6) return [x, y, SHARP];
  for (let k = 0; k < 10; k++) { const m = (a + b) / 2; if (bend.has(x + dx * s * m, y + dy * s * m) === was) a = m; else b = m; }
  return [x + dx * s * b, y + dy * s * b, SHARP];
}

/** Where a piece stands once a curved wall is allowed for: pushed clear of the
 *  curve, or null when there is no room for it. */
function settle(q, room, bend) {
  const [w, h] = q.rot % 2 ? [q.d, q.w] : [q.w, q.d], e = 0.08;
  const fits = (x, y) => [[x + e, y + e], [x + w - e, y + e], [x + e, y + h - e], [x + w - e, y + h - e]].every(([a, b]) => bend.has(a, b));
  let dx = room.cx + 0.5 - q.x - w / 2, dy = room.cy + 0.5 - q.y - h / 2;
  const far = Math.hypot(dx, dy) || 1;
  if (w === h) { dx /= far; dy /= far; } else [dx, dy] = STEP[(q.rot + 2) % 4];
  for (let k = 0; k < 14; k++) { const x = q.x + dx * k * 0.08, y = q.y + dy * k * 0.08; if (fits(x, y)) return k ? { ...q, x, y } : q; }
  return null;
}
// ---------- the drawing ----------

export function renderDelveBase(model, scale, show = {}, cell = 22, lookName = 'stone') {
  const m = show.guidance === false ? delvePlayerView(model) : model, look = LOOKS[lookName] || LOOKS.stone;
  const { grid, owner, raw, surface, cols, rows, rooms, style } = m, W = cols * C, H = rows * C;
  const base = document.createElement('canvas');
  base.width = cols * cell * scale; base.height = rows * cell * scale;
  const ctx = base.getContext('2d'), k = scale * cell / C;
  ctx.scale(k, k);
  const pave = paver(ctx, k);

  // cells at the edge of the page carry on past it, so a way in runs off the map
  const near = (x, y) => (x < -1 || y < -1 || x > cols || y > rows || ((x < 0 || x === cols) && (y < 0 || y === rows)) ? -1 : Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x)));
  const code = (x, y) => { const i = near(x, y); return i < 0 ? SOLID : grid[i]; };
  const dug = (x, y) => { const v = code(x, y); return v !== SOLID && v !== SECRET; };
  const rough = (x, y) => { const i = near(x, y); return i >= 0 && !!raw[i]; };
  const bends = rooms.map((r) => (r.raw ? null : curveOf(r.shape)));
  const bendAt = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows || owner[y * cols + x] < 0 ? null : bends[owner[y * cols + x]]);
  const things = m.furniture.map((q) => { const bend = q.inwall ? null : bendAt(q.x, q.y); return bend && !q.flat ? settle(q, rooms[owner[q.y * cols + q.x]], bend) : q; }).filter(Boolean);

  const floor = outline(trace(dug, cols, rows), (x, y) => {
    const cells = around(x, y).filter(([cx, cy]) => dug(cx, cy)), inRoom = cells.find(([cx, cy]) => bendAt(cx, cy));
    if (inRoom) {
      const bend = bendAt(...inRoom);
      for (const [ax, ay] of cells) for (const [bx, by] of cells) if (bendAt(ax, ay) === bend && bendAt(bx, by) !== bend && Math.abs(ax - bx) + Math.abs(ay - by) === 1) return meet(bend, x, y, [bx - ax, by - ay]);
      return bend.onto(x, y);
    }
    return cells.every(([cx, cy]) => rough(cx, cy)) ? wobble(x, y, 0.56) : [x, y, SHARP];
  });
  // water and chasms run on under bridges, and up to the wall whatever its shape
  const spanned = (x, y, v) => { const i = near(x, y), s = i < 0 ? '' : surface.get(i) || ''; return s === 'bridge-x' ? code(x, y - 1) === v || code(x, y + 1) === v : s === 'bridge-y' ? code(x - 1, y) === v || code(x + 1, y) === v : false; };
  const pool = (v) => {
    const wet = (x, y) => code(x, y) === v || spanned(x, y, v);
    const loops = trace((x, y) => wet(x, y) || (!dug(x, y) && x >= -1 && y >= -1 && x <= cols && y <= rows && STEP.some(([dx, dy]) => wet(x + dx, y + dy))), cols, rows);
    const straight = (x, y) => { const s = surface.get(near(x, y)) || ''; return s === 'canal' || s === 'basin' || s.startsWith('bridge'); };
    return loops.length ? outline(loops, (x, y) => {
      const cells = around(x, y).filter(([cx, cy]) => wet(cx, cy));
      if (v !== WATER || !cells.length || !cells.every(([cx, cy]) => straight(cx, cy))) return wobble(x, y, 0.5, v);
      return cells.some(([cx, cy]) => bendAt(cx, cy) && surface.get(near(cx, cy)) === 'basin') ? [x, y, ROUGH] : [x, y, SHARP]; // a basin follows a curved room
    }) : null;
  };
  const water = pool(WATER), chasm = pool(CHASM);

  drawRock(ctx, m, look, dug, bendAt);
  // burial niches are cut into the rock behind the wall
  for (const q of things) if (q.inwall) drawPiece(ctx, q);
  const natural = style === 'caves' || style === 'mine';
  ctx.lineJoin = natural ? 'round' : 'miter';
  const ring = (color, width) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(floor); };
  if (natural || !look.wall) ring(look.ink, 6); else { ring(look.ink, 9.4); ring(look.wall, 6.8); ring(look.ink, 2.4); }

  ctx.save();
  ctx.clip(floor);
  paveFloor(ctx, m, look, pave, natural);
  if (chasm) drawChasm(ctx, m, chasm, look);
  if (water) drawWater(ctx, m, water, look);
  ctx.strokeStyle = look.grid; ctx.lineWidth = 0.9; ctx.beginPath();
  for (let x = 1; x < cols; x++) { ctx.moveTo(x * C, 0); ctx.lineTo(x * C, H); }
  for (let y = 1; y < rows; y++) { ctx.moveTo(0, y * C); ctx.lineTo(W, y * C); }
  ctx.stroke();
  drawBridges(ctx, m);
  for (const way of m.rails) drawRails(ctx, way);
  for (const r of rooms) if (r.hoist && r.cells.length) drawHoist(ctx, r.hoist);
  for (const q of things) if (q.flat) drawPiece(ctx, q);
  // the walls' shadow, deeper along the north and west
  ctx.save();
  ctx.translate(2, 2.8);
  ctx.strokeStyle = '#1a1020'; ctx.globalAlpha = look.shade;
  for (const w of [22, 15, 9, 4]) { ctx.lineWidth = w; ctx.stroke(floor); }
  ctx.restore();
  if (m.hidden.size) { ctx.fillStyle = 'rgba(122,82,190,.13)'; for (const i of m.hidden) ctx.fillRect((i % cols) * C, ((i / cols) | 0) * C, C, C); } // only the GM sees these
  ctx.restore();
  ring(look.ink, 1.7);

  // what a label should leave in sight, bridges included
  const seen = [...surface].filter(([, s]) => s.startsWith('bridge')).map(([i]) => ({ x: i % cols, y: (i / cols) | 0, w: 1, d: 1, rot: 0, keep: true }));
  const kit = { cols, rows, grid: kitGrid(grid), furniture: [...m.furniture.filter((q) => !q.inwall && !q.wall), ...seen], stairs: m.stairs, rooms: rooms.filter((r) => !r.passage && r.cells.length) };
  const roleAt = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows || owner[y * cols + x] < 0 ? '' : rooms[owner[y * cols + x]].role);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const v = grid[y * cols + x];
    if (v === SECRET) drawSecret(ctx, kit, x, y);
    if (v !== DOOR) continue;
    const sides = STEP.map(([dx, dy]) => roleAt(x + dx, y + dy)).filter(Boolean);
    drawDoor(ctx, m, kit, x, y, look, doorOf(style, sides[0] || '', sides[1] || ''));
  }
  for (const q of m.stairs) drawFlight(ctx, m, q);
  const above = new Set(['timber', 'torch', 'web', 'webbing']);
  for (const q of things) if (!q.flat && !q.inwall && !above.has(q.kind)) drawPiece(ctx, q);
  ctx.save();
  ctx.clip(floor);
  for (const q of things) if (q.kind.startsWith('web')) drawPiece(ctx, q);
  ctx.restore();
  for (const q of things) if (above.has(q.kind) && !q.kind.startsWith('web')) drawPiece(ctx, q);
  if (show.guidance !== false) markWayIn(ctx, m, look, dug);

  // labels are sized in the map's own pixels, as on building maps
  ctx.save();
  ctx.scale(C / cell, C / cell);
  drawRoomLabels(ctx, kit, show, cell);
  ctx.restore();
  return base;
}

/** Rock: a mottled ground, and hatching that gathers along the walls. */
function drawRock(ctx, { cols, rows }, look, dug, bendAt) {
  ctx.fillStyle = look.rock; ctx.fillRect(0, 0, cols * C, rows * C);
  ctx.globalAlpha = 0.4;
  if (look.blots) for (let j = 0; j < cols * rows / 5; j++) {
    const a = hash(j, 3, 70), b = hash(j, 5, 70), h = hash(j, 7, 70);
    ctx.fillStyle = look.blots[j % 2];
    ctx.beginPath(); ctx.ellipse(a * cols * C, b * rows * C, (0.8 + h * 2) * C, (0.5 + h * 1.1) * C, h * 9, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const touches = (x, y, r) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (dug(x + a, y + b)) return true; return false; };
  ctx.strokeStyle = look.hatch; ctx.lineWidth = 1.1; ctx.lineCap = 'round'; ctx.beginPath();
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    // squares a curved wall cuts across show rock too
    const n = dug(x, y) ? (bendAt(x, y) && STEP.some(([dx, dy]) => !dug(x + dx, y + dy)) ? 2 : 0) : touches(x, y, 1) ? 2 : touches(x, y, 2) && hash(x, y, 71) < 0.42 ? 1 : 0;
    for (let j = 0; j < n; j++) {
      const a = hash(x, y, 72 + j) * Math.PI, ux = Math.cos(a), uy = Math.sin(a), len = C * (0.27 + 0.17 * hash(x, y, 78 + j));
      const cx = (x + (n > 1 ? 0.28 + j * 0.44 : 0.5) + (hash(x, y, 74 + j) - 0.5) * 0.3) * C, cy = (y + 0.5 + (hash(x, y, 76 + j) - 0.5) * 0.7) * C;
      for (const o of [-1, 0, 1]) { const px = cx - uy * o * 4.4, py = cy + ux * o * 4.4, l = len * (1 - 0.14 * Math.abs(o)); ctx.moveTo(px - ux * l, py - uy * l); ctx.lineTo(px + ux * l, py + uy * l); }
    }
  }
  ctx.stroke();
}

/** Floors, square by square: the style's stone, natural rock where it is raw,
 *  and what the years have done to it. */
function paveFloor(ctx, m, look, pave, natural) {
  const { grid, raw, cols, rows, style, state } = m;
  const ground = pave(style === 'mine' ? 'earth' : 'cavern'), laid = pave(style === 'mine' || style === 'caves' ? 'wood' : THEMES[style].floor);
  ctx.fillStyle = look.floor || (natural ? ground : laid);
  ctx.fillRect(0, 0, cols * C, rows * C);
  const dug = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && grid[y * cols + x] !== SOLID;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (!dug(x, y)) continue;
    if (!look.floor && !!raw[i] !== natural) { ctx.fillStyle = raw[i] ? ground : laid; ctx.fillRect(x * C, y * C, C, C); }
    const h = hash(x, y, 81);
    if (!look.floor && h < 0.45) { ctx.fillStyle = h < 0.24 ? 'rgba(60,40,30,.055)' : 'rgba(255,250,235,.11)'; ctx.fillRect(x * C, y * C, C, C); }
    if (grid[i] !== FLOOR) continue;
    if (state !== 'kept' && !raw[i] && hash(x, y, 82) < (state === 'ruin' ? 0.13 : 0.05)) { // a crack
      const a = hash(x, y, 83) * C, b = hash(x, y, 84) * C;
      ctx.strokeStyle = 'rgba(45,30,25,.5)'; ctx.lineWidth = 0.9; ctx.beginPath();
      ctx.moveTo(x * C + a, y * C + 2); ctx.lineTo(x * C + C * 0.45, y * C + b * 0.6 + 4); ctx.lineTo(x * C + C * 0.6, y * C + b * 0.5 + 10); ctx.lineTo(x * C + b, y * C + C - 2);
      ctx.moveTo(x * C + C * 0.45, y * C + b * 0.6 + 4); ctx.lineTo(x * C + 3, y * C + b); ctx.stroke();
    }
    if (state !== 'kept' && !look.floor && hash(x, y, 85) > (natural ? 0.93 : 0.955) && STEP.some(([dx, dy]) => !dug(x + dx, y + dy))) { // moss
      ctx.fillStyle = 'rgba(98,122,72,.34)';
      for (let j = 0; j < 7; j++) { ctx.beginPath(); ctx.arc((x + 0.15 + hash(x + j, y, 86) * 0.7) * C, (y + 0.15 + hash(x, y + j, 87) * 0.7) * C, 2 + hash(x, y, 88 + j) * 3.4, 0, 7); ctx.fill(); }
    }
  }
}

function drawWater(ctx, m, path, look) {
  const { grid, cols, rows, style, surface } = m, foul = style === 'sewer';
  const [deep, shallow, shore] = foul ? ['#7f8c5c', '#a3ab78', '#4a4f30'] : ['#6fa3ad', '#9cc5ca', '#33606c'];
  ctx.fillStyle = look.floor ? 'rgba(190,215,220,.55)' : deep; ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  ctx.strokeStyle = shallow; ctx.globalAlpha = 0.4;
  for (const w of [15, 7]) { ctx.lineWidth = w; ctx.stroke(path); }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.beginPath();
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (grid[y * cols + x] !== WATER || hash(x, y, 91) > 0.5) continue;
    const px = (x + 0.2 + hash(x, y, 92) * 0.4) * C, py = (y + 0.25 + hash(x, y, 93) * 0.5) * C;
    ctx.moveTo(px, py); ctx.quadraticCurveTo(px + 3, py - 2.4, px + 6, py); ctx.quadraticCurveTo(px + 9, py + 2.4, px + 12, py);
  }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = shore; ctx.lineWidth = [...surface.values()].some((s) => s === 'canal' || s === 'basin') ? 2.6 : 1.5; ctx.stroke(path);
}

function drawChasm(ctx, m, path, look) {
  ctx.fillStyle = look.floor ? '#4b3d3a' : '#17111f'; ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  for (const [w, a] of [[26, 0.2], [17, 0.26], [9, 0.34]]) { ctx.strokeStyle = `rgba(122,104,120,${a})`; ctx.lineWidth = w; ctx.stroke(path); }
  // ledges down the sides
  ctx.setLineDash([9, 5, 4, 7]); ctx.strokeStyle = 'rgba(10,6,14,.55)'; ctx.lineWidth = 17; ctx.stroke(path);
  ctx.setLineDash([]); ctx.strokeStyle = 'rgba(122,104,120,.55)'; ctx.lineWidth = 14; ctx.stroke(path);
  ctx.restore();
  ctx.strokeStyle = look.ink; ctx.lineWidth = 2; ctx.stroke(path);
}

function drawBridges(ctx, m) {
  const { cols, surface, grid } = m;
  for (const [i, name] of surface) {
    if (!name.startsWith('bridge') || !open(grid[i])) continue;
    ctx.save();
    ctx.translate((i % cols + 0.5) * C, (((i / cols) | 0) + 0.5) * C);
    if (name === 'bridge-y') ctx.rotate(Math.PI / 2);
    ctx.fillStyle = 'rgba(15,8,18,.35)'; ctx.fillRect(-C / 2, -C * 0.36 + 3, C, C * 0.76);
    for (let p = 0; p < 5; p++) { ctx.fillStyle = ['#a8794a', '#9b6d40', '#b28555'][Math.floor(hash(i, p, 95) * 3)]; ctx.fillRect(-C / 2 + p * C / 5, -C * 0.38 + hash(i, p, 96), C / 5 - 0.7, C * 0.74); }
    ctx.strokeStyle = '#4d3019'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(-C / 2, -C * 0.4); ctx.lineTo(C / 2, -C * 0.4); ctx.moveTo(-C / 2, C * 0.38); ctx.lineTo(C / 2, C * 0.38); ctx.stroke();
    ctx.restore();
  }
}

/** Mine rails along a list of squares, easing round the corners. */
function drawRails(ctx, way) {
  if (way.length < 2) return;
  const p = way.map(([x, y]) => [(x + 0.5) * C, (y + 0.5) * C]), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const pts = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = mid(p[i - 1], p[i]), b = mid(p[i], p[i + 1]);
    for (let t = 0; t <= 4; t++) { const s = t / 4; pts.push([a[0] * (1 - s) ** 2 + 2 * p[i][0] * s * (1 - s) + b[0] * s * s, a[1] * (1 - s) ** 2 + 2 * p[i][1] * s * (1 - s) + b[1] * s * s]); }
  }
  pts.push(p[p.length - 1]);
  const line = (list) => { ctx.beginPath(); list.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#7c5a38'; ctx.lineWidth = 14; ctx.setLineDash([2.8, 5.2]); line(pts); ctx.setLineDash([]);
  for (const side of [-4.2, 4.2]) {
    const off = pts.map(([x, y], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x - (b[1] - a[1]) / l * side, y + (b[0] - a[0]) / l * side]; });
    ctx.strokeStyle = '#4b4a52'; ctx.lineWidth = 1.9; line(off);
    ctx.strokeStyle = '#aeb2ba'; ctx.lineWidth = 0.7; line(off);
  }
}

/** The winding gear over a mine shaft: a frame of beams, a drum and a platform. */
function drawHoist(ctx, [x, y]) {
  ctx.save();
  ctx.translate(x * C, y * C);
  const S = 3 * C, beam = (bx, by, w, h) => { ctx.fillStyle = 'rgba(10,6,14,.4)'; ctx.fillRect(bx + 2, by + 3, w, h); ctx.fillStyle = '#9a6b3c'; ctx.fillRect(bx, by, w, h); ctx.strokeRect(bx, by, w, h); };
  ctx.strokeStyle = '#3f2713'; ctx.lineWidth = 1.2;
  // the platform, hanging in the dark
  ctx.fillStyle = '#5f4630'; ctx.fillRect(S * 0.27, S * 0.3, S * 0.46, S * 0.46);
  for (let j = 0; j < 5; j++) ctx.strokeRect(S * 0.27, S * (0.3 + j * 0.092), S * 0.46, S * 0.092);
  ctx.strokeStyle = '#c8b48c'; ctx.beginPath(); for (const [a, b] of [[0.27, 0.3], [0.73, 0.3], [0.27, 0.76], [0.73, 0.76]]) { ctx.moveTo(S * a, S * b); ctx.lineTo(S / 2, S / 2); } ctx.stroke();
  ctx.strokeStyle = '#3f2713';
  beam(-C * 0.2, S * 0.1, S + C * 0.4, C * 0.3); beam(-C * 0.2, S * 0.8, S + C * 0.4, C * 0.3);
  beam(S / 2 - C * 0.16, S * 0.02, C * 0.32, S * 0.96);
  ctx.beginPath(); ctx.arc(S / 2, S / 2, C * 0.46, 0, 7); ctx.fillStyle = '#6d6a72'; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(S / 2, S / 2, C * 0.16, 0, 7); ctx.fillStyle = '#c8b48c'; ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawDoor(ctx, m, kit, x, y, look, kind) {
  const across = acrossWall(kit, x, y), at = (cx, cy) => (cx < 0 || cy < 0 || cx >= m.cols || cy >= m.rows ? SOLID : m.grid[cy * m.cols + cx]);
  const prev = across ? at(x - 1, y) === DOOR : at(x, y - 1) === DOOR, next = across ? at(x + 1, y) === DOOR : at(x, y + 1) === DOOR;
  ctx.save();
  ctx.translate((x + 0.5) * C, (y + 0.5) * C);
  if (!across) ctx.rotate(Math.PI / 2); // from here the wall runs left to right
  const half = C / 2, a = prev ? -half : -half + 4, b = next ? half : half - 4;
  ctx.fillStyle = 'rgba(50,32,28,.26)'; ctx.fillRect(-half, -6, C, 12);
  ctx.fillStyle = look.wall || '#cfc3ae'; ctx.strokeStyle = look.ink; ctx.lineWidth = 1.3;
  if (!prev) { ctx.fillRect(-half - 1, -6.5, 5, 13); ctx.strokeRect(-half - 1, -6.5, 5, 13); }
  if (!next) { ctx.fillRect(half - 4, -6.5, 5, 13); ctx.strokeRect(half - 4, -6.5, 5, 13); }
  if (kind === 'bars') {
    ctx.fillStyle = '#3b3640'; ctx.fillRect(a, -1.5, b - a, 3);
    ctx.fillStyle = '#9aa0a8'; ctx.lineWidth = 0.8;
    for (let p = a + 2; p <= b - 1; p += 3.6) { ctx.beginPath(); ctx.arc(p, 0, 1.7, 0, 7); ctx.fill(); ctx.stroke(); }
  } else if (kind === 'stone') {
    ctx.fillStyle = '#b9b3bd'; ctx.fillRect(a, -3.6, b - a, 7.2); ctx.strokeRect(a, -3.6, b - a, 7.2);
    ctx.strokeStyle = 'rgba(40,30,50,.45)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(a + 2, 0); ctx.lineTo(b - 2, 0); ctx.stroke();
  } else {
    ctx.fillStyle = '#a56d3c'; ctx.strokeStyle = '#38210f'; ctx.lineWidth = 1.2; ctx.fillRect(a, -3, b - a, 6); ctx.strokeRect(a, -3, b - a, 6);
    ctx.fillStyle = '#4d4b52'; for (const p of [0.22, 0.78]) ctx.fillRect(a + (b - a) * p - 1, -3, 2, 6);
  }
  ctx.restore();
}

/** Where the party comes in, for the GM: an arrow at an opening, and a small
 *  sign on the rock beside it or beside the first stairs. */
function markWayIn(ctx, m, look, dug) {
  const e = m.entrance;
  if (!e) return;
  if (e.side >= 0) {
    ctx.save();
    ctx.translate((e.x + 0.5) * C, (e.y + 0.5) * C); ctx.rotate(e.side * Math.PI / 2 + Math.PI);
    ctx.fillStyle = '#a4483c'; ctx.strokeStyle = look.ink; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, 1); ctx.lineTo(2.6, 1); ctx.lineTo(2.6, 8); ctx.lineTo(-2.6, 8); ctx.lineTo(-2.6, 1); ctx.lineTo(-7, 1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  let best = null;
  for (let y = Math.max(0, e.y - 3); y <= Math.min(m.rows - 1, e.y + 3); y++) for (let x = Math.max(0, e.x - 3); x <= Math.min(m.cols - 1, e.x + 3); x++) {
    if (dug(x, y)) continue;
    const d = Math.hypot(x - e.x, y - e.y) + (x === 0 || y === 0 || x === m.cols - 1 || y === m.rows - 1 ? 0.3 : 0);
    if (!best || d < best.d) best = { x, y, d };
  }
  if (!best) return;
  const x = (best.x + 0.5) * C, y = (best.y + 0.5) * C;
  ctx.beginPath(); ctx.roundRect(x - 12, y - 8, 24, 16, 4); ctx.fillStyle = '#a4483c'; ctx.fill();
  ctx.strokeStyle = look.ink; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#fff8ea'; ctx.font = 'bold 11px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('IN', x, y + 0.5);
}
