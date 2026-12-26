// Draws the building plans of buildingplans.js. Walls are cells in the grid (so
// the paint tools and exports keep working) but are drawn thin, down the middle
// of their cells, which is what makes the result read as a floor plan.
//
// Everything is drawn in native coordinates: the caller scales the context, so
// screen, print and PNG exports make the same decisions. Nothing here draws
// from a generator stream; the little variation in planks and leaves hashes the
// cell it sits in.

import { roleOf } from './buildingroles.js';
import { playerView, acrossWall } from './buildingplans.js';
import { paver, SURFACE_CELL } from './surfaces.js';
import { drawPiece } from './pieces.js';

export const BUILDING_CELL = SURFACE_CELL;
const C = BUILDING_CELL;
const WALL = 0, FLOOR = 1, DOOR = 2, WINDOW = 3, DOWN = 4, UP = 5, OUT = 6, SECRET = 7;
const INK = '#2a1f2b';
const LINE = '#3d2817';

const built = (v) => v === WALL || v === WINDOW || v === SECRET;

// ---------- the plan ----------

/** A wall cell that is only a railing: the floor below shows past it. */
const railed = (m, x, y) => m.surface?.[y * m.cols + x] === 'rail' && m.grid[y * m.cols + x] === WALL;

/** Wall strips as [x, y, w, h] in native pixels, thick outside, thin inside. */
function wallStrips(m, wantCell) {
  const { grid, cols, rows } = m;
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? OUT : grid[y * cols + x]);
  const [thick, thin] = m.stone ? [13, 9] : [9, 6];
  const out = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const v = at(x, y);
    if (!built(v) || !wantCell(v) || railed(m, x, y)) continue;
    const mx = (x + 0.5) * C, my = (y + 0.5) * C;
    const joined = (nx, ny) => { const n = at(nx, ny); return built(n) || n === DOOR; };
    const e = joined(x + 1, y), w = joined(x - 1, y), n = joined(x, y - 1), s = joined(x, y + 1);
    if (!e && !w && !n && !s) { out.push([mx - 7, my - 7, 14, 14, true]); continue; } // a column
    const outer = (cells) => cells.some(([cx, cy]) => at(cx, cy) === OUT);
    const tH = outer([[x, y - 1], [x + 1, y - 1], [x - 1, y - 1], [x, y + 1], [x + 1, y + 1], [x - 1, y + 1]]) ? thick : thin;
    const tV = outer([[x - 1, y], [x - 1, y + 1], [x - 1, y - 1], [x + 1, y], [x + 1, y + 1], [x + 1, y - 1]]) ? thick : thin;
    const hub = Math.max(e || w ? tH : 0, n || s ? tV : 0);
    out.push([mx - hub / 2, my - hub / 2, hub, hub]);
    if (e) out.push([mx, my - tH / 2, C / 2, tH]);
    if (w) out.push([mx - C / 2, my - tH / 2, C / 2, tH]);
    if (n) out.push([mx - tV / 2, my - C / 2, tV, C / 2]);
    if (s) out.push([mx - tV / 2, my, tV, C / 2]);
    // solid masonry where four wall cells meet in a block
    if (e && s && built(at(x + 1, y)) && built(at(x, y + 1)) && built(at(x + 1, y + 1))) out.push([mx, my, C, C]);
  }
  return out;
}

/** Which way a door's wall runs: true when the wall is east-west. */
export function renderBuildingBase(model, scale = 1, show = {}) {
  const m = show.guidance === false ? playerView(model) : model;
  const { grid, owner, surface, cols, rows } = m;
  const W = cols * C, H = rows * C;
  const base = document.createElement('canvas');
  base.width = W * scale; base.height = H * scale;
  const ctx = base.getContext('2d');
  ctx.scale(scale, scale);
  const pave = paver(ctx, scale);
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? OUT : grid[y * cols + x]);
  const paving = (x, y) => {
    if (x < 0 || y < 0 || x >= cols || y >= rows) return null;
    const i = y * cols + x, v = grid[i];
    if (built(v) || v === DOOR) return null;
    if (v === OUT) return surface[i] || (m.under ? 'rock' : 'yard');
    return owner[i] >= 0 ? roleOf(m.rooms[owner[i]].role).floor : 'wood';
  };

  // floors and ground; the cells walls stand in take each neighbour's paving up
  // to the middle, so rooms run right to the thin wall
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const own = paving(x, y);
    if (own) { ctx.fillStyle = pave(own); ctx.fillRect(x * C, y * C, C, C); continue; }
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const near = paving(x, y + dy) || paving(x + dx, y) || paving(x + dx, y + dy);
      const px = x * C + (dx > 0 ? C / 2 : 0), py = y * C + (dy > 0 ? C / 2 : 0);
      ctx.fillStyle = near ? pave(near) : INK;
      ctx.fillRect(px, py, C / 2, C / 2);
    }
  }
  // the battle grid, fainter outside
  for (const [inside, color] of [[true, 'rgba(70,50,35,.17)'], [false, 'rgba(70,60,40,.08)']]) {
    ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath();
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if ((at(x, y) !== OUT) !== inside) continue;
      ctx.rect(x * C + 0.5, y * C + 0.5, C - 1, C - 1);
    }
    ctx.stroke();
  }

  const back = m.stone ? 0.2 : 0.3;
  for (const f of m.outdoors || []) if (!['tree'].includes(f.kind)) drawPiece(ctx, f, back);
  const furniture = m.furniture || [];
  for (const f of furniture) if (f.flat) drawPiece(ctx, f);

  // walls: a soft shadow, the dark outline, then the body
  const strips = wallStrips(m, () => true);
  const fill = (list, grow, color, dx = 0, dy = 0) => { ctx.beginPath(); for (const [x, y, w, h] of list) ctx.rect(x - grow + dx, y - grow + dy, w + grow * 2, h + grow * 2); ctx.fillStyle = color; ctx.fill(); };
  fill(strips, 0, 'rgba(30,18,35,.2)', 3, 3.5);
  if (m.stone) { fill(strips, 0, INK); fill(strips, -2, '#8d8794'); } else fill(strips, 0, INK);

  drawBattlements(ctx, m);
  for (const f of m.stairs || []) drawFlight(ctx, m, f);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const v = at(x, y);
    if (railed(m, x, y)) drawRail(ctx, m, x, y);
    else if (v === WINDOW) drawWindow(ctx, m, x, y);
    else if (v === DOOR) drawDoor(ctx, m, x, y);
    else if (v === SECRET) drawSecret(ctx, m, x, y);
  }
  for (const f of furniture) if (!f.flat) drawPiece(ctx, f, back);
  for (const f of m.outdoors || []) if (f.kind === 'tree') drawPiece(ctx, f);
  drawRoomLabels(ctx, m, show);
  return base;
}

function drawRail(ctx, m, x, y) {
  const at = (cx, cy) => (cx < 0 || cy < 0 || cx >= m.cols || cy >= m.rows ? OUT : m.grid[cy * m.cols + cx]);
  const mx = (x + 0.5) * C, my = (y + 0.5) * C;
  const arms = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => built(at(x + dx, y + dy)) || at(x + dx, y + dy) === DOOR);
  for (const [color, width] of [[LINE, 4.4], ['#c49a68', 2.2]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
    for (const [dx, dy] of arms) { ctx.moveTo(mx, my); ctx.lineTo(mx + dx * C / 2, my + dy * C / 2); }
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5f3a'; ctx.strokeStyle = LINE; ctx.lineWidth = 0.9;
  ctx.fillRect(mx - 2.8, my - 2.8, 5.6, 5.6); ctx.strokeRect(mx - 2.8, my - 2.8, 5.6, 5.6);
}

/** Notches in the parapet round an open roof. */
function drawBattlements(ctx, m) {
  const { grid, owner, cols, rows } = m;
  const roof = (i) => owner[i] >= 0 && m.rooms[owner[i]].role === 'Battlements';
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    const i = y * cols + x;
    if (grid[i] !== WALL) continue;
    const across = (grid[i - cols] === OUT && roof(i + cols)) || (grid[i + cols] === OUT && roof(i - cols));
    if (!across && !((grid[i - 1] === OUT && roof(i + 1)) || (grid[i + 1] === OUT && roof(i - 1)))) continue;
    const mx = (x + 0.5) * C, my = (y + 0.5) * C, t = 13;
    ctx.fillStyle = '#d8d3ca'; ctx.strokeStyle = INK; ctx.lineWidth = 1;
    const [w, h] = across ? [9, t] : [t, 9];
    ctx.fillRect(mx - w / 2, my - h / 2, w, h); ctx.strokeRect(mx - w / 2, my - h / 2, w, h);
  }
}

function drawWindow(ctx, m, x, y) {
  const across = acrossWall(m, x, y), t = m.stone ? 11 : 7;
  ctx.save();
  ctx.translate((x + 0.5) * C, (y + 0.5) * C);
  if (!across) ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#f4f7f6'; ctx.fillRect(-10, -t / 2, 20, t);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.strokeRect(-10, -t / 2, 20, t);
  ctx.strokeStyle = '#6f9bb3'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.stroke();
  ctx.restore();
}

function drawDoor(ctx, m, x, y) {
  const across = acrossWall(m, x, y);
  const { grid, cols, rows, owner, rooms } = m;
  const at = (cx, cy) => (cx < 0 || cy < 0 || cx >= cols || cy >= rows ? OUT : grid[cy * cols + cx]);
  const room = (cx, cy) => { const i = cy * cols + cx; return cx >= 0 && cy >= 0 && cx < cols && cy < rows && owner[i] >= 0 ? rooms[owner[i]] : null; };
  const [a, b] = across ? [[x, y - 1], [x, y + 1]] : [[x + 1, y], [x - 1, y]];
  const ra = room(...a), rb = room(...b);
  // swing into the quieter room; a door in a pair hinges on its outer side
  const quiet = (r, cell) => (at(...cell) === OUT ? 9 : r ? roleOf(r.role).way : 5);
  const into = quiet(ra, a) <= quiet(rb, b) ? -1 : 1; // -1: toward a (north, or east when turned)
  const prev = across ? at(x - 1, y) === DOOR : at(x, y - 1) === DOOR, next = across ? at(x + 1, y) === DOOR : at(x, y + 1) === DOOR;
  const bars = ra?.role === 'Cell' || rb?.role === 'Cell' || ra?.role === 'Padded cell' || rb?.role === 'Padded cell';
  ctx.save();
  ctx.translate((x + 0.5) * C, (y + 0.5) * C);
  if (!across) ctx.rotate(Math.PI / 2); // the wall now runs along x; north turns to east
  const half = C / 2, t = m.stone ? 9 : 6;
  ctx.fillStyle = 'rgba(96,62,30,.28)'; ctx.fillRect(-half, -t / 2, C, t);
  ctx.fillStyle = INK;
  if (!prev) ctx.fillRect(-half - 0.5, -t / 2 - 1, 3, t + 2);
  if (!next) ctx.fillRect(half - 2.5, -t / 2 - 1, 3, t + 2);
  const hinge = next && !prev ? -1 : prev && !next ? 1 : (x + y) % 2 ? 1 : -1;
  if (!(prev && next)) {
    ctx.strokeStyle = 'rgba(70,45,25,.38)'; ctx.lineWidth = 0.9; ctx.beginPath();
    const hx = hinge * (half - 2.5), r = C - 5;
    const from = hinge < 0 ? 0 : Math.PI, to = into < 0 ? -Math.PI / 2 : Math.PI / 2;
    ctx.arc(hx, 0, r, from, hinge < 0 ? to : Math.PI + (into < 0 ? Math.PI / 2 : -Math.PI / 2), hinge < 0 ? into < 0 : into > 0);
    ctx.stroke();
  }
  ctx.fillStyle = bars ? '#8d939b' : '#a56d3c'; ctx.strokeStyle = '#38210f'; ctx.lineWidth = 1.1;
  ctx.fillRect(-half + 2.5, -2.3, C - 5, 4.6); ctx.strokeRect(-half + 2.5, -2.3, C - 5, 4.6);
  if (bars) { ctx.fillStyle = '#38343c'; for (let k = -8; k <= 8; k += 4) ctx.fillRect(k - 0.7, -2.3, 1.4, 4.6); }
  ctx.restore();
}

export function drawSecret(ctx, m, x, y) {
  const across = acrossWall(m, x, y);
  ctx.save();
  ctx.translate((x + 0.5) * C, (y + 0.5) * C);
  if (!across) ctx.rotate(Math.PI / 2);
  ctx.strokeStyle = '#b48cf2'; ctx.lineWidth = 2; ctx.setLineDash([4, 2.5]);
  ctx.strokeRect(-C / 2 + 2, -4, C - 4, 8);
  ctx.setLineDash([]);
  if (!across) ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#6b3fb0'; ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('S', 0, 0.5);
  ctx.restore();
}

export function drawFlight(ctx, m, f) {
  const xs = f.cells.map((i) => i % m.cols), ys = f.cells.map((i) => (i / m.cols) | 0);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
  // turned so the flight climbs toward the top of its box
  const turn = f.dir ?? 0, long = turn % 2 ? w : h, wide = turn % 2 ? h : w;
  ctx.save();
  ctx.translate((x0 + w / 2) * C, (y0 + h / 2) * C);
  ctx.rotate(turn * Math.PI / 2);
  const L = long * C - 2, B = wide * C - 3;
  ctx.fillStyle = f.up ? '#eadfc9' : '#b9ab95'; ctx.fillRect(-B / 2, -L / 2, B, L);
  const steps = Math.max(3, Math.round(L / 6.5));
  for (let i = 0; i < steps; i++) {
    const y = -L / 2 + i * L / steps;
    ctx.fillStyle = `rgba(50,30,20,${(f.up ? 0.04 : 0.1) + 0.2 * i / steps})`; ctx.fillRect(-B / 2, y, B, L / steps);
    ctx.fillStyle = 'rgba(50,30,20,.55)'; ctx.fillRect(-B / 2, y, B, 0.9);
  }
  ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.strokeRect(-B / 2, -L / 2, B, L);
  // the arrow points the way this flight takes you from this floor
  if (!f.up) ctx.rotate(Math.PI);
  ctx.strokeStyle = ctx.fillStyle = f.up ? '#7a3b22' : '#f6efdf'; ctx.lineWidth = 1.7;
  ctx.beginPath(); ctx.moveTo(0, L / 2 - 5); ctx.lineTo(0, -L / 2 + 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -L / 2 + 3); ctx.lineTo(4.5, -L / 2 + 11); ctx.lineTo(-4.5, -L / 2 + 11); ctx.closePath(); ctx.fill();
  ctx.restore();
  // UP or DN at the foot of the arrow, always the right way round
  const away = (f.up ? turn : (turn + 2) % 4), [ax, ay] = [[0, 1], [-1, 0], [0, -1], [1, 0]][away];
  const tx = (x0 + w / 2) * C + ax * (L / 2 - 8), ty = (y0 + h / 2) * C + ay * (L / 2 - 8);
  ctx.fillStyle = f.up ? '#eadfc9' : '#5d5046'; ctx.beginPath(); ctx.roundRect(tx - 9, ty - 5.5, 18, 11, 3); ctx.fill();
  ctx.fillStyle = f.up ? '#7a3b22' : '#f6efdf'; ctx.font = 'bold 8.5px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(f.up ? 'UP' : 'DN', tx, ty + 0.5);
}

/** Room numbers and names (GM), or numbers alone on a player map that asks for
 *  them, where they cover the least furniture. `C` is a square in the units
 *  the context is in; dungeon maps draw theirs smaller. */
export function drawRoomLabels(ctx, m, show, C = BUILDING_CELL) {
  if (show.roomNumbers === false) return;
  const names = show.guidance !== false;
  const busy = new Uint8Array(m.cols * m.rows);
  for (const f of m.furniture || []) {
    if (f.flat) continue;
    const [w, h] = f.rot % 2 ? [f.d, f.w] : [f.w, f.d];
    for (let y = f.y; y < f.y + h; y++) for (let x = f.x; x < f.x + w; x++) busy[y * m.cols + x] = f.keep ? 2 : 1;
  }
  for (const s of m.stairs || []) for (const i of s.cells) busy[i] = 2;
  const cost = (x0, y0, w, h) => {
    let n = 0;
    for (let y = Math.floor(y0 / C); y <= Math.floor((y0 + h - 1) / C); y++) for (let x = Math.floor(x0 / C); x <= Math.floor((x0 + w - 1) / C); x++) {
      if (x < 0 || y < 0 || x >= m.cols || y >= m.rows) return 99;
      const v = m.grid[y * m.cols + x];
      n += built(v) || v === DOOR ? 1.5 : busy[y * m.cols + x];
    }
    return n;
  };
  ctx.textBaseline = 'middle';
  const DIGITS = '"Segoe UI", system-ui, sans-serif';
  const placed = [];
  const covered = (x, y, w, h) => placed.some((p) => x < p.x + p.w + 1 && x + w + 1 > p.x && y < p.y + p.h + 1 && y + h + 1 > p.y);
  const spot = (r, w, h) => {
    let best = null;
    for (const [cx, cy] of r.cells) for (const [ox, oy] of [[0.5, 0.5], [1, 0.5], [0.5, 1], [1, 1]]) {
      const x = (cx + ox) * C - w / 2, y = (cy + oy) * C - h / 2;
      let s = cost(x, y, w, h) + Math.hypot(cx + ox - r.cx - 0.5, (cy + oy - r.cy - 0.5) * 1.2) * 0.12;
      if (best && s >= best.s) continue;
      const over = covered(x, y, w, h);
      if (over) s += 30;
      if (!best || s < best.s) best = { x, y, w, h, s, over };
    }
    return best;
  };
  // small rooms choose first: they have the fewest places to put a label
  for (const r of [...m.rooms].sort((a, b) => a.cells.length - b.cells.length || a.id - b.id)) {
    if (r.cells.length < 2) continue;
    const num = String(r.id), room = (r.x1 - r.x0 + 1.7) * C;
    let lines = [], size = 10;
    const text = names ? r.short || r.name : '';
    if (text) {
      ctx.font = `${size}px Georgia, serif`;
      if (ctx.measureText(text).width + 24 <= room) lines.push(text);
      else {
        size = 9; ctx.font = `${size}px Georgia, serif`;
        const words = text.split(' '), mid = words.length > 1 ? words.reduce((b, _, i) => (i && Math.abs(words.slice(0, i).join(' ').length - text.length / 2) < Math.abs(words.slice(0, b).join(' ').length - text.length / 2) ? i : b), 1) : 0;
        const two = mid ? [words.slice(0, mid).join(' '), words.slice(mid).join(' ')] : [text];
        if (Math.max(...two.map((t) => ctx.measureText(t).width)) + 22 <= room + 8) lines.push(...two);
      }
    }
    const tw = lines.length ? Math.max(...lines.map((t) => ctx.measureText(t).width)) : 0;
    let best = spot(r, 15 + (tw ? tw + 6 : 0), Math.max(15, lines.length * (size + 2) + 3));
    if (best.over && lines.length) { lines = []; best = spot(r, 15, 15); } // the number alone, clear of its neighbour
    placed.push(best);
    const { x, y, w, h } = best;
    r.labelX = x + 7.5; r.labelY = y + h / 2; // a key's ring goes round the number
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 4); ctx.fillStyle = 'rgba(252,247,236,.86)'; ctx.fill();
    ctx.strokeStyle = 'rgba(70,45,30,.4)'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 7.5, y + h / 2, 6.2, 0, 7); ctx.fillStyle = '#5b3a2c'; ctx.fill();
    ctx.fillStyle = '#fff8ea'; ctx.textAlign = 'center'; ctx.font = `bold ${num.length > 1 ? 8 : 9}px ${DIGITS}`; ctx.fillText(num, x + 7.5, y + h / 2 + 0.5);
    ctx.fillStyle = '#3b2a20'; ctx.textAlign = 'left'; ctx.font = `${size}px Georgia, serif`;
    lines.forEach((t, i) => ctx.fillText(t, x + 16.5, y + h / 2 + (i - (lines.length - 1) / 2) * (size + 2) + 0.5));
  }
}
