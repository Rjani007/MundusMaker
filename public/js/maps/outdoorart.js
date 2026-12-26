// Draws the outdoor encounter maps of outdoorplans.js: ground, roads and water
// with one true outline each, ledges, crags, walls, roofs seen from above, what
// stands about, trees, and the light at dusk and by night.
//
// Everything is drawn in the props' own units, 26 to a square; the caller's
// `cell` says how many native pixels a square takes. Nothing here draws from a
// generator stream: small variations hash the square they are in.

import {
  GROUND, TREES, ROCK, SHALLOW, DEEP, ROAD, PAVED, WALL, BUILDING, ROUGH, FIELD, HIGH, wet, solid,
} from './outdoorsite.js';
import { STEP } from './dungeonsite.js';
import { outdoorLights, squareName } from './outdoorplans.js';
import { drawRoomLabels } from './buildingart.js';
import { paver, hash, SURFACE_CELL } from './surfaces.js';
import { drawPiece } from './pieces.js';
import { drawTree, treeAt, GROVES, LEAVES } from './trees.js';
import { SHARP, trace, outline, wobble, around } from './outlines.js';

const C = SURFACE_CELL, TAU = Math.PI * 2;
const FRESH = ['#b0d1d2', '#7aabb7', '#3f6b75'], SEA = ['#abd3cd', '#6199a9', '#33606c'], MURK = ['#a9ae84', '#7d865f', '#474e2e'], ICE = ['#d3e3e8', '#a5c3cf', '#61838f'];
const LAND = {
  summer: { tile: 'grass', blots: ['#a3b57c', '#d0d9ad'], bank: '#cfc191', shade: '#3f5530', water: FRESH, brush: 'green' },
  autumn: { tile: 'leaves', blots: ['#b9a467', '#dfd2a2'], bank: '#c9b283', shade: '#5b4726', water: FRESH, brush: 'autumn' },
  winter: { tile: 'snow', blots: ['#d5e0e4', '#ffffff'], bank: '#d9dfdd', shade: '#4d6472', water: ICE, brush: 'snowpine', snow: true },
  dry: { tile: 'drygrass', blots: ['#c2b070', '#e6dcb0'], bank: '#d8c593', shade: '#5f5426', water: FRESH, brush: 'olive' },
  sand: { tile: 'sand', blots: ['#d8c48f', '#f3e8c8'], bank: '#d9c48d', shade: '#6d5a30', water: FRESH, brush: 'olive' },
  marsh: { tile: 'mud', blots: ['#9d9a70', '#c6c39c'], bank: '#9a9063', shade: '#33401f', water: MURK, brush: 'murk' },
  rock: { tile: 'scree', blots: ['#aca495', '#d6d0c4'], bank: '#b6ab96', shade: '#454034', water: FRESH, brush: 'olive', stony: true },
  blight: { tile: 'ash', blots: ['#a19a8e', '#cbc5ba'], bank: '#a0978a', shade: '#38312c', water: MURK, brush: 'dead', stony: true },
};
const ROADS = { track: 'earth', gravel: 'gravel', cobble: 'cobble', asphalt: 'asphalt' };
const INK = '#2f2620';

export function renderOutdoorBase(m, scale, show = {}, cell = C) {
  const { grid, surface, cols, rows, high } = m, W = cols * C, H = rows * C, land = LAND[m.ground] || LAND.summer;
  const base = document.createElement('canvas');
  base.width = cols * cell * scale; base.height = rows * cell * scale;
  const ctx = base.getContext('2d'), k = scale * cell / C;
  ctx.scale(k, k);
  const pave = paver(ctx, k);

  // squares at the edge of the page carry on past it
  const near = (x, y) => (x < -1 || y < -1 || x > cols || y > rows ? -1 : Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x)));
  const code = (x, y) => { const i = near(x, y); return i < 0 ? GROUND : grid[i]; };
  const skin = (x, y) => { const i = near(x, y); return i < 0 ? '' : surface.get(i) || ''; };
  const bridge = (x, y) => code(x, y) === PAVED && skin(x, y).startsWith('bridge');
  const hard = (v) => v === PAVED || v === WALL || v === BUILDING;
  const shape = (inside, place) => { const loops = trace((x, y) => near(x, y) >= 0 && inside(x, y), cols, rows); return loops.length ? outline(loops, place) : null; };
  const rough = (by, key) => (x, y) => wobble(x, y, by, key);
  const kit = { ctx, m, land, pave, code, skin, bridge, near, shape, rough, W, H };

  drawGround(kit);
  if (high.some(Boolean)) { const path = shape((x, y) => !!high[near(x, y)] && code(x, y) !== BUILDING, rough(0.6, 3)); ctx.fillStyle = land.snow ? 'rgba(255,255,255,.5)' : 'rgba(255,250,226,.3)'; if (path) ctx.fill(path); }
  drawFields(kit);
  drawRoads(kit);
  drawPaving(kit);
  drawWater(kit, hard);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (grid[y * cols + x] === ROUGH) drawRough(kit, x, y);
  drawLedges(kit);

  ctx.strokeStyle = land.snow ? 'rgba(50,70,90,.2)' : 'rgba(58,44,28,.21)'; ctx.lineWidth = 0.9; ctx.beginPath();
  for (let x = 1; x < cols; x++) { ctx.moveTo(x * C, 0); ctx.lineTo(x * C, H); }
  for (let y = 1; y < rows; y++) { ctx.moveTo(0, y * C); ctx.lineTo(W, y * C); }
  ctx.stroke();

  drawBridges(kit);
  for (const l of m.lines) if (l.kind === 'rail') drawTrack(ctx, l.pts, cols, rows);
  for (const q of m.furniture) if (q.flat || FLAT.has(q.kind)) drawPiece(ctx, q);
  drawRocks(kit);
  drawWalls(kit);
  for (const b of m.roofs) if (b.door) drawStep(ctx, b);
  for (const l of m.lines) if (l.kind !== 'rail') drawFence(ctx, l, land);
  const tall = (q) => (q.kind === 'crane' || q.kind === 'lamppost' || q.kind === 'pole' || q.kind === 'tree' || q.kind === 'pine' || q.kind === 'palm' || q.kind === 'deadtree');
  for (const q of m.furniture) if (!q.flat && !FLAT.has(q.kind) && !tall(q)) drawPiece(ctx, q);
  for (const b of m.roofs) drawRoof(ctx, b, land);
  for (const q of m.furniture) if (tall(q)) drawPiece(ctx, q);
  drawWoods(kit);
  if (m.time !== 'day') drawDark(base, ctx, m, k);

  // labels are sized in the map's own pixels, as on building maps
  ctx.save();
  ctx.scale(C / cell, C / cell);
  drawRoomLabels(ctx, { cols, rows, grid: new Uint8Array(grid.length).fill(1), furniture: [...m.furniture.filter((q) => !q.flat), ...m.roofs.filter((b) => b.door).map((b) => ({ x: b.door[0], y: b.door[1], w: 1, d: 1, rot: 0, keep: true }))], stairs: [], rooms: m.rooms }, show, cell);
  if (show.coords) drawCoords(ctx, m, cell);
  ctx.restore();
  return base;
}
const FLAT = new Set(['flowers', 'picnic', 'opengrave', 'stepsdown', 'grate']);

// ---------- the ground ----------

function drawGround({ ctx, m, land, pave, shape, rough, skin, code, W, H }) {
  const { cols, rows } = m;
  ctx.fillStyle = pave(land.tile); ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = 0.2;
  for (let j = 0; j < cols * rows / 7; j++) {
    const a = hash(j + m.salt, 3, 170), b = hash(j + m.salt, 5, 170), h = hash(j + m.salt, 7, 170);
    ctx.fillStyle = land.blots[j % 2]; ctx.beginPath(); ctx.ellipse(a * W, b * H, (0.7 + h * 2.4) * C, (0.5 + h * 1.3) * C, h * 9, 0, 7); ctx.fill();
  }
  ctx.restore();
  // patches of other ground run on under what borders them, so no seam shows
  for (const [name, tile] of [['sand', 'sand'], ['yard', 'yard'], ['ballast', 'ballast'], ['oasis', 'grass'], ['palm', 'grass']]) {
    if (![...m.surface.values()].includes(name)) continue;
    const own = (x, y) => skin(x, y) === name || (name === 'oasis' && skin(x, y) === 'palm');
    const path = shape((x, y) => own(x, y) || (code(x, y) !== GROUND && code(x, y) !== HIGH && STEP.some(([dx, dy]) => own(x + dx, y + dy))), (x, y) => (name === 'ballast' || m.sharp ? [x, y, SHARP] : rough(0.6, 5)(x, y)));
    if (!path || (name === 'palm' && [...m.surface.values()].includes('oasis'))) continue;
    ctx.fillStyle = pave(tile); ctx.fill(path);
    if (name !== 'sand') { ctx.strokeStyle = 'rgba(80,62,36,.22)'; ctx.lineWidth = 1.2; ctx.stroke(path); }
  }
}

function drawFields({ ctx, m, land, pave, shape, rough, code, skin }) {
  const coal = [...m.surface.values()].includes('coal') && shape((x, y) => code(x, y) === ROUGH && skin(x, y) === 'coal', rough(0.7, 19));
  if (coal) { ctx.fillStyle = 'rgba(44,40,46,.82)'; ctx.fill(coal); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(coal); }
  for (const name of new Set(Array.from(m.grid, (v, i) => (v === FIELD ? m.surface.get(i) || 'crops' : '')))) {
    if (!name) continue;
    const path = shape((x, y) => code(x, y) === FIELD && (skin(x, y) || 'crops') === name, (x, y) => [x, y, SHARP]);
    ctx.fillStyle = pave(name); ctx.fill(path);
    if (land.snow) { ctx.fillStyle = 'rgba(246,250,252,.66)'; ctx.fill(path); }
    ctx.strokeStyle = 'rgba(92,66,34,.5)'; ctx.lineWidth = 1.6; ctx.stroke(path);
  }
}

/** Roads in one piece for each surface; country roads wander at the edges. */
function drawRoads({ ctx, m, land, pave, shape, rough, code, skin, bridge }) {
  const names = new Set(Array.from(m.grid, (v, i) => (v === ROAD ? m.surface.get(i) || '' : null)).filter((v) => v !== null));
  for (const name of [...names].sort()) {
    const tile = name || ROADS[m.road] || 'earth';
    const place = m.sharp ? (x, y) => [x, y, SHARP] : (x, y) => (around(x, y).some(([a, b]) => [WALL, BUILDING].includes(code(a, b))) ? [x, y, SHARP] : rough(0.5, 7)(x, y));
    const path = shape((x, y) => (code(x, y) === ROAD && skin(x, y) === name) || (!m.sharp && code(x, y) === PAVED && !bridge(x, y) && STEP.some(([dx, dy]) => code(x + dx, y + dy) === ROAD && skin(x + dx, y + dy) === name)) || (m.sharp && code(x, y) === WALL && STEP.some(([dx, dy]) => code(x + dx, y + dy) === ROAD && skin(x + dx, y + dy) === name)) || (!name && (bridge(x, y) || (code(x, y) === SHALLOW && STEP.some(([dx, dy]) => code(x + dx, y + dy) === ROAD)))), place);
    if (!path) continue;
    if (!m.sharp) { ctx.strokeStyle = land.snow ? 'rgba(120,120,110,.3)' : 'rgba(96,72,40,.26)'; ctx.lineWidth = 6; ctx.stroke(path); }
    ctx.fillStyle = pave(tile); ctx.fill(path);
    ctx.strokeStyle = tile === 'asphalt' ? 'rgba(40,38,42,.55)' : 'rgba(92,68,38,.42)'; ctx.lineWidth = 1.2; ctx.stroke(path);
    if (name) continue;
    ctx.save(); // ruts and center lines follow the way the road was laid
    ctx.clip(path);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const way of m.ways) {
      const line = (off) => { ctx.beginPath(); way.line.forEach(([x, y], i) => { const [ax, ay] = way.line[Math.max(0, i - 2)], [bx, by] = way.line[Math.min(way.line.length - 1, i + 2)], l = Math.hypot(bx - ax, by - ay) || 1, px = (x - (by - ay) / l * off) * C, py = (y + (bx - ax) / l * off) * C; ctx[i ? 'lineTo' : 'moveTo'](px, py); }); ctx.stroke(); };
      if (m.road === 'asphalt') { if (way.width >= 4) { ctx.strokeStyle = 'rgba(246,232,176,.85)'; ctx.lineWidth = 1.8; ctx.lineCap = 'butt'; ctx.setLineDash([13, 11]); line(0); ctx.setLineDash([]); } } else if (m.road !== 'cobble' && way.width >= 1.8) { ctx.strokeStyle = 'rgba(96,68,36,.2)'; ctx.lineWidth = 3.4; const off = Math.min(0.62, way.width * 0.25); line(off); line(-off); }
    }
    ctx.restore();
  }
}

function drawPaving({ ctx, m, pave, shape, rough, code, bridge }) {
  const tile = { flags: 'flags', paving: 'paving', cobble: 'cobble', concrete: 'concrete' }[m.paved] || 'flags', worn = !m.sharp;
  const path = shape((x, y) => (code(x, y) === PAVED && !bridge(x, y)) || (code(x, y) === WALL && STEP.some(([dx, dy]) => code(x + dx, y + dy) === PAVED && !bridge(x + dx, y + dy))), (x, y) => (worn && !around(x, y).some(([a, b]) => [WALL, BUILDING].includes(code(a, b))) ? rough(0.5, 9)(x, y) : [x, y, SHARP]));
  if (!path) return;
  ctx.fillStyle = pave(tile); ctx.fill(path);
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) { const h = hash(x, y, 181); if (code(x, y) === PAVED && !bridge(x, y) && h < 0.4) { ctx.fillStyle = h < 0.22 ? 'rgba(60,45,30,.05)' : 'rgba(255,252,240,.13)'; ctx.fillRect(x * C, y * C, C, C); } }
  ctx.strokeStyle = worn ? 'rgba(74,60,42,.45)' : 'rgba(74,66,56,.6)'; ctx.lineWidth = worn ? 1.2 : 1.7; ctx.stroke(path);
}

/** What makes going slow: undergrowth, or loose stone, sand and coal. */
function drawRough({ ctx, m, land, code, skin }, x, y) {
  const name = skin(x, y), px = x * C, py = y * C;
  if (name === 'dune') {
    ctx.fillStyle = 'rgba(150,116,56,.16)'; ctx.fillRect(px, py, C, C);
    ctx.strokeStyle = 'rgba(140,104,48,.42)'; ctx.lineWidth = 1.1; ctx.beginPath();
    for (const q of [0.25, 0.58, 0.9]) { ctx.moveTo(px + 1, py + q * C); ctx.quadraticCurveTo(px + C * 0.5, py + (q - 0.18) * C, px + C - 1, py + q * C); }
    ctx.stroke();
    return;
  }
  const stony = name === 'coal' || land.stony || STEP.some(([dx, dy]) => [WALL, PAVED, ROCK, ROAD].includes(code(x + dx, y + dy)));
  if (stony) {
    const tones = name === 'coal' ? ['#3d3a40', '#2f2c33', '#4b4850'] : ['#b3a996', '#c4bba9', '#a2977f'], line = name === 'coal' ? '#1b191e' : 'rgba(66,54,38,.75)';
    for (let j = 0; j < (name === 'coal' ? 9 : 6); j++) stone(ctx, px + (0.14 + hash(x, y, 190 + j) * 0.72) * C, py + (0.14 + hash(y, x, 190 + j) * 0.72) * C, (0.07 + hash(x + j, y, 197) * 0.1) * C, x * 7 + y * 3 + j, tones[j % 3], line);
    return;
  }
  const leaves = LEAVES[land.brush];
  for (let j = 0; j < 4; j++) {
    const a = (0.22 + (j % 2) * 0.46 + (hash(x, y, 200 + j) - 0.5) * 0.3) * C, b = (0.24 + (j > 1 ? 0.44 : 0) + (hash(y, x, 204 + j) - 0.5) * 0.3) * C, tone = leaves[(x + y + j) % leaves.length];
    drawTree(ctx, land.brush === 'dead' ? 'bare' : 'scrub', px + a, py + b, C * (0.24 + hash(x, y, 208 + j) * 0.13), x * 31 + y * 17 + j, tone);
  }
}
function stone(ctx, x, y, r, k, fill, line) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + hash(k, 1), q = r * (0.72 + hash(k, i, 2) * 0.5); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q * 0.84); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = 0.9; ctx.stroke();
}

// ---------- water ----------

function drawWater({ ctx, m, land, shape, rough, code, bridge }, hard) {
  const { cols, rows, grid } = m, under = (x, y) => wet(code(x, y)) || bridge(x, y);
  const edge = (x, y) => (around(x, y).some(([a, b]) => hard(code(a, b)) && !bridge(a, b)) ? [x, y, SHARP] : rough(0.62, 11)(x, y));
  const path = shape(under, edge);
  if (!path) return;
  const [shallow, deep, shore] = m.sea ? SEA : land.water;
  ctx.save();
  if (!m.sharp) { ctx.strokeStyle = land.bank; ctx.globalAlpha = 0.65; ctx.lineWidth = 9; ctx.stroke(path); ctx.globalAlpha = 1; }
  ctx.fillStyle = shallow; ctx.fill(path);
  ctx.clip(path);
  const low = shape((x, y) => code(x, y) === DEEP || (bridge(x, y) && STEP.some(([dx, dy]) => code(x + dx, y + dy) === DEEP)), edge);
  if (low) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = deep; ctx.globalAlpha = 0.3; for (const w of [15, 8]) { ctx.lineWidth = w; ctx.stroke(low); }
    ctx.globalAlpha = 1; ctx.fillStyle = deep; ctx.fill(low);
    ctx.clip(low); ctx.strokeStyle = shallow; ctx.globalAlpha = 0.16; for (const w of [26, 14]) { ctx.lineWidth = w; ctx.stroke(low); }
    ctx.restore();
  }
  if (m.sea || m.place === 'shore') { ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 7; ctx.stroke(path); ctx.setLineDash([16, 9, 26, 12]); ctx.lineWidth = 1.4; ctx.save(); ctx.translate(0, 6); ctx.stroke(path); ctx.restore(); ctx.setLineDash([]); }
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.beginPath();
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (!wet(grid[y * cols + x]) || hash(x + m.salt, y, 191) > 0.34) continue;
    const px = (x + 0.15 + hash(x, y, 192) * 0.4) * C, py = (y + 0.25 + hash(x, y, 193) * 0.5) * C;
    ctx.moveTo(px, py); ctx.quadraticCurveTo(px + 3, py - 2.4, px + 6, py); ctx.quadraticCurveTo(px + 9, py + 2.4, px + 12, py);
  }
  ctx.stroke();
  // rocks break the surface where the water is shallow
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (grid[y * cols + x] === SHALLOW && hash(x + m.salt, y, 194) > 0.93) for (let j = 0; j < 2; j++) stone(ctx, (x + 0.3 + j * 0.36) * C, (y + 0.4 + hash(x, y, 195 + j) * 0.3) * C, (0.09 + 0.05 * j) * C, x * 5 + y + j, '#b9b2a2', 'rgba(60,72,76,.7)');
  ctx.restore();
  ctx.strokeStyle = shore; ctx.lineWidth = m.sharp ? 2.4 : 1.5; ctx.stroke(path);
}

function drawBridges({ ctx, m, bridge, skin }) {
  for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) {
    if (!bridge(x, y)) continue;
    const up = skin(x, y) === 'bridge-y', side = (d) => (up ? bridge(x + d, y) : bridge(x, y + d)), i = y * m.cols + x;
    ctx.save();
    ctx.translate((x + 0.5) * C, (y + 0.5) * C);
    if (up) ctx.rotate(-Math.PI / 2); // its own up is now the page's left
    if (!side(1)) { ctx.fillStyle = 'rgba(16,24,34,.3)'; ctx.fillRect(-C / 2, C / 2, C, 5); }
    for (let p = 0; p < 4; p++) { ctx.fillStyle = ['#b98c5b', '#ad804f', '#c49966'][Math.floor(hash(i, p, 95) * 3)]; ctx.fillRect(-C / 2 + p * C / 4, -C / 2, C / 4 - 0.7, C); }
    ctx.strokeStyle = '#5a3a1d'; ctx.lineWidth = 2.4; ctx.beginPath();
    if (!side(-1)) { ctx.moveTo(-C / 2, -C / 2 + 1); ctx.lineTo(C / 2, -C / 2 + 1); }
    if (!side(1)) { ctx.moveTo(-C / 2, C / 2 - 1); ctx.lineTo(C / 2, C / 2 - 1); }
    ctx.stroke();
    ctx.restore();
  }
}

// ---------- ledges, rock and walls ----------

/** The edge of higher ground, with strokes running down it. Roads and rough
 *  ground cross it as a ramp or a scramble, so the line opens there. */
function drawLedges({ ctx, m, land, code, near }) {
  const up = (x, y) => { const i = near(x, y); return i >= 0 && !!m.high[i] && code(x, y) !== BUILDING; };
  const ramp = (v) => v === ROAD || v === PAVED || v === ROUGH || solid(v);
  ctx.save();
  ctx.lineCap = 'round';
  for (const loop of trace(up, m.cols, m.rows)) {
    const n = loop.length, set = loop.map(([x, y]) => wobble(x, y, 0.6, 3)), pts = set.map((p, i) => { const a = set[(i + n - 1) % n], b = set[(i + 1) % n]; return [(p[0] / 2 + (a[0] + b[0]) / 4) * C, (p[1] / 2 + (a[1] + b[1]) / 4) * C]; });
    const mid = (i) => { const a = pts[i], b = pts[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const open = loop.map(([x, y], i) => { // the squares on both sides of this edge
      const [nx, ny] = loop[(i + 1) % n], dx = nx - x, dy = ny - y, inn = dx === 1 ? [x, y] : dx === -1 ? [x - 1, y - 1] : dy === 1 ? [x - 1, y] : [x, y - 1], out = [inn[0] + (dy === 1 ? 1 : dy === -1 ? -1 : 0), inn[1] + (dx === 1 ? -1 : dx === -1 ? 1 : 0)];
      return ramp(code(...inn)) || ramp(code(...out));
    });
    ctx.beginPath();
    for (let i = 0; i < n; i++) { if (open[i] || open[(i + n - 1) % n]) continue; ctx.moveTo(...mid((i + n - 1) % n)); ctx.quadraticCurveTo(...pts[i], ...mid(i)); }
    ctx.save(); ctx.translate(1.5, 4); ctx.strokeStyle = land.shade; ctx.globalAlpha = 0.16; ctx.lineWidth = 9; ctx.stroke(); ctx.restore();
    ctx.strokeStyle = land.shade; ctx.globalAlpha = 0.85; ctx.lineWidth = 1.9; ctx.stroke();
    ctx.lineWidth = 1; ctx.globalAlpha = 0.6; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      if (open[i]) continue;
      const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[1] - a[1]) / l, uy = -(b[0] - a[0]) / l; // out of the high ground
      for (let q = 0; q < 4; q++) { const t = (q + 0.5) / 4, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, len = (q % 2 ? 4 : 7.5) + hash(i, q, 211) * 3; ctx.moveTo(x, y); ctx.lineTo(x + ux * len, y + uy * len); }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Crags and cliffs as facets lit from the north-west. */
function drawRocks({ ctx, m, land, code, shape, near }) {
  const { cols, rows, salt } = m, rock = (x, y) => near(x, y) >= 0 && code(x, y) === ROCK;
  const path = shape(rock, (x, y) => wobble(x, y, 0.74, 13));
  if (!path) return;
  const deep = new Float32Array((cols + 5) * (rows + 5)), at = (x, y) => (y + 2) * (cols + 5) + x + 2; // corners, by how far they are from the edge
  const swell = (x, y) => { // slow ups and downs, about four squares across
    const a = Math.floor(x / 4), b = Math.floor(y / 4), u = x / 4 - a, v = y / 4 - b, q = (i, j) => hash(a + i + salt, b + j, 226);
    return (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v;
  };
  for (let y = -1; y <= rows + 1; y++) for (let x = -1; x <= cols + 1; x++) {
    let far = 3.2;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (near(x + a, y + b) >= 0 && !rock(x + a, y + b)) far = Math.min(far, Math.hypot(a + 0.5, b + 0.5) - 0.4);
    const inside = Math.max(0, far) / 3.2;
    deep[at(x, y)] = inside * 2 + swell(x, y) * 3.2 * inside + hash(x + salt, y, 221) * (0.8 - inside * 0.42);
  }
  ctx.save(); ctx.translate(4, 6); ctx.fillStyle = land.shade; ctx.globalAlpha = 0.32; ctx.fill(path); ctx.restore();
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = '#a69b8b'; ctx.fillRect(0, 0, cols * C, rows * C);
  const corner = (x, y) => [(x + (hash(x + salt, y, 222) - 0.5) * 0.7) * C, (y + (hash(x + salt, y, 223) - 0.5) * 0.7) * C, deep[at(x, y)] * C];
  const [R, G, B] = land.snow ? [196, 204, 210] : m.ground === 'sand' ? [196, 164, 122] : [168, 158, 143];
  for (let y = -1; y <= rows; y++) for (let x = -1; x <= cols; x++) {
    if (![[x, y], [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([a, b]) => rock(a, b))) continue;
    const q = [corner(x, y), corner(x + 1, y), corner(x + 1, y + 1), corner(x, y + 1)], cut = hash(x + salt, y, 224) < 0.5 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
    for (const tri of cut) {
      const [a, b, c] = tri.map((i) => q[i]), ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1, lit = Math.max(-1, Math.min(1, (nx * -0.5 + ny * -0.62) / l * 1.5)), t = 1 + lit * 0.26;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath();
      ctx.fillStyle = `rgb(${Math.round(Math.min(255, R * t))},${Math.round(Math.min(255, G * t))},${Math.round(Math.min(255, B * t))})`; ctx.fill();
      ctx.strokeStyle = 'rgba(60,48,36,.1)'; ctx.lineWidth = 0.7; ctx.stroke();
    }
  }
  ctx.strokeStyle = land.shade; ctx.globalAlpha = 0.14; for (const w of [12, 6]) { ctx.lineWidth = w; ctx.stroke(path); }
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.9; ctx.lineJoin = 'round'; ctx.stroke(path);
}

/** Walls run from square to square, thinner than the square they stand in. */
function drawWalls({ ctx, m, code, near }) {
  const { cols, rows, grid } = m, cells = [];
  grid.forEach((v, i) => { if (v === WALL) cells.push([i % cols, (i / cols) | 0]); });
  if (!cells.length) return;
  const run = new Path2D(), T = 11.5;
  for (const [x, y] of cells) {
    const cx = (x + 0.5) * C, cy = (y + 0.5) * C;
    let n = 0;
    for (const [dx, dy] of STEP) {
      const v = near(x + dx, y + dy) >= 0 ? code(x + dx, y + dy) : -1, off = x + dx < 0 || y + dy < 0 || x + dx >= cols || y + dy >= rows;
      if (v !== WALL && v !== BUILDING) continue;
      n++;
      run.moveTo(cx, cy); run.lineTo(cx + dx * C * (off || v === BUILDING ? 0.5 : 0.5), cy + dy * C * 0.5);
    }
    if (!n) { run.moveTo(cx - 0.1, cy); run.lineTo(cx + 0.1, cy); }
  }
  ctx.save();
  ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
  ctx.save(); ctx.translate(3, 4.5); ctx.strokeStyle = 'rgba(40,28,18,.24)'; ctx.lineWidth = T + 1; ctx.stroke(run); ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = T + 2.6; ctx.stroke(run);
  ctx.strokeStyle = '#bdb3a3'; ctx.lineWidth = T - 0.4; ctx.stroke(run);
  ctx.strokeStyle = 'rgba(255,250,238,.45)'; ctx.lineWidth = T - 7; ctx.stroke(run);
  // the joints between its stones
  ctx.strokeStyle = 'rgba(70,58,44,.55)'; ctx.lineWidth = 0.9; ctx.beginPath();
  for (const [x, y] of cells) {
    const cx = (x + 0.5) * C, cy = (y + 0.5) * C, flat = [WALL, BUILDING].includes(code(x - 1, y)) || [WALL, BUILDING].includes(code(x + 1, y)), up = [WALL, BUILDING].includes(code(x, y - 1)) || [WALL, BUILDING].includes(code(x, y + 1));
    for (const q of [-0.32, 0.02, 0.36]) { const j = (q + (hash(x, y, 231) - 0.5) * 0.14) * C; if (flat && !(up && Math.abs(q) < 0.1)) { ctx.moveTo(cx + j, cy - T / 2 + 0.6); ctx.lineTo(cx + j, cy + T / 2 - 0.6); } if (up && !flat) { ctx.moveTo(cx - T / 2 + 0.6, cy + j); ctx.lineTo(cx + T / 2 - 0.6, cy + j); } }
  }
  ctx.stroke();
  ctx.restore();
}

const POSTS = { fence: ['#8a6a44', '#5b4127'], iron: ['#5c5a62', '#2c2a31'], rope: ['#b39a6b', '#6b5736'] };
/** Fences and hedges stand on the lines between squares. */
function drawFence(ctx, { kind, pts }, land) {
  const line = (dx = 0, dy = 0) => { ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x * C + dx, y * C + dy)); ctx.stroke(); };
  ctx.save();
  if (kind === 'hedge') {
    const tones = LEAVES[land.brush][0];
    for (const [r, color] of [[8, tones[3]], [6.6, tones[1]], [4, tones[0]]]) { ctx.fillStyle = color; for (let i = 1; i < pts.length; i++) for (let q = 0; q < 4; q++) { const t = q / 4, x = (pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t) * C, y = (pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t) * C; ctx.beginPath(); ctx.arc(x + hash(i, q, 1) * 2, y + hash(i, q, 2) * 2, r * (0.85 + hash(i, q, 3) * 0.3), 0, 7); ctx.fill(); } }
    ctx.restore();
    return;
  }
  const [wood, dark] = POSTS[kind] || POSTS.fence;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(40,28,18,.22)'; ctx.lineWidth = 3; line(1.6, 2.6);
  ctx.strokeStyle = dark; ctx.lineWidth = kind === 'iron' ? 2.2 : 3.4; line();
  if (kind !== 'iron') { ctx.strokeStyle = wood; ctx.lineWidth = 1.7; line(); }
  ctx.fillStyle = wood; ctx.strokeStyle = dark; ctx.lineWidth = 0.9;
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i], next = pts[i + 1];
    ctx.beginPath(); ctx.arc(x * C, y * C, kind === 'iron' ? 2.5 : 2.7, 0, 7); ctx.fill(); ctx.stroke();
    if (kind === 'iron' && next) for (const t of [0.25, 0.5, 0.75]) { ctx.beginPath(); ctx.arc((x + (next[0] - x) * t) * C, (y + (next[1] - y) * t) * C, 1.3, 0, 7); ctx.fillStyle = dark; ctx.fill(); ctx.fillStyle = wood; }
  }
  ctx.restore();
}

function drawTrack(ctx, pts, cols, rows) {
  const [[x0, y0], [x1, y1]] = [pts[0], pts[pts.length - 1]], l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l;
  ctx.save();
  ctx.lineCap = 'butt';
  const line = (off, a = 0) => { ctx.beginPath(); ctx.moveTo(x0 * C - uy * off + ux * a, y0 * C + ux * off + uy * a); ctx.lineTo(x1 * C - uy * off, y1 * C + ux * off); ctx.stroke(); };
  ctx.strokeStyle = 'rgba(40,28,18,.2)'; ctx.lineWidth = 34; ctx.setLineDash([5, 8]); line(1.5, 1.5);
  ctx.strokeStyle = '#7f6245'; ctx.lineWidth = 33; line(0); ctx.setLineDash([]);
  for (const side of [-10.5, 10.5]) { ctx.strokeStyle = '#43424a'; ctx.lineWidth = 3.2; line(side); ctx.strokeStyle = '#b9bdc6'; ctx.lineWidth = 1.2; line(side); }
  for (const [x, y] of [[x0, y0], [x1, y1]]) { // a buffer where a siding stops
    if (x <= 0 || y <= 0 || x >= cols || y >= rows) continue;
    const [w, h] = uy ? [30, 6] : [6, 30];
    ctx.fillStyle = '#7b3f2c'; ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.fillRect(x * C - w / 2, y * C - h / 2, w, h); ctx.strokeRect(x * C - w / 2, y * C - h / 2, w, h);
  }
  ctx.restore();
}

// ---------- roofs ----------

const ROOFS = {
  tile: [['#c47f62', '#a9644a'], ['#bd7558', '#a35d44'], ['#c98a6b', '#ae6b4f'], ['#b86f57', '#9d5742']],
  slate: [['#8f98a6', '#757e8d'], ['#99a0a8', '#7f868f'], ['#868fa0', '#6c7586'], ['#a0a5ad', '#858b94']],
  shingle: [['#ab8a63', '#8f7050'], ['#a08261', '#86694c'], ['#b59670', '#987a58'], ['#9a7d5f', '#7f644a']],
  thatch: [['#d9bf80', '#c0a463'], ['#d2b676', '#b89b5c'], ['#dfc88d', '#c6ab6c'], ['#cdb06f', '#b39555']],
  tin: [['#b9c0c4', '#9da5aa'], ['#b3a99c', '#978d81'], ['#aab7b2', '#8f9c97'], ['#c0b8ab', '#a49c8f']],
  stone: [['#c3bcae', '#a89f90'], ['#bab2a3', '#9f9687'], ['#c9c2b4', '#ada495'], ['#b5ad9f', '#9a9183']],
  flat: [['#b8aea0', '#a0968a'], ['#a9a7a6', '#92908f'], ['#bba898', '#a39182'], ['#aeb0ac', '#969994']],
  tar: [['#7f7a7a', '#6a6566'], ['#868078', '#706b64'], ['#77757c', '#62606a'], ['#8a8484', '#736e6e']],
  round: [['#c4c0b6', '#a39e93'], ['#b9b3a7', '#99938a'], ['#c9bfae', '#a99f8f'], ['#b4b8ba', '#94999c']],
};

function drawStep(ctx, { door: [x, y, side] }) {
  const [dx, dy] = STEP[side], cx = (x + 0.5 - dx * 0.5) * C, cy = (y + 0.5 - dy * 0.5) * C;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(side * Math.PI / 2); // from here outside is up
  ctx.fillStyle = '#d5cbb8'; ctx.strokeStyle = 'rgba(66,50,34,.8)'; ctx.lineWidth = 1.1;
  ctx.fillRect(-8, -8.5, 16, 9); ctx.strokeRect(-8, -8.5, 16, 9);
  ctx.restore();
}

function drawRoof(ctx, b, land) {
  const x = b.x * C, y = b.y * C, w = b.w * C, h = b.h * C, set = ROOFS[b.roof] || ROOFS.tile, [light, dark] = set[(b.tone ?? 0) % set.length], e = 1.5;
  ctx.save();
  ctx.lineJoin = 'round';
  if (b.roof === 'round') {
    const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) / 2 - 1;
    ctx.fillStyle = 'rgba(40,28,18,.28)'; ctx.beginPath(); ctx.arc(cx + 5, cy + 8, r, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = dark; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - r * 0.12, cy - r * 0.14, r * 0.74, 0, 7); ctx.fillStyle = light; ctx.fill();
    ctx.strokeStyle = 'rgba(50,40,30,.35)'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } ctx.stroke();
    ctx.restore();
    return;
  }
  const flat = b.roof === 'flat' || b.roof === 'tar', lift = flat ? 9 : 7;
  ctx.fillStyle = 'rgba(36,24,16,.3)'; ctx.beginPath(); ctx.moveTo(x + w, y + 4); ctx.lineTo(x + w + lift, y + 4 + lift); ctx.lineTo(x + w + lift, y + h + lift); ctx.lineTo(x + 4 + lift, y + h + lift); ctx.lineTo(x + 4, y + h); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.rect(x + e, y + e, w - e * 2, h - e * 2);
  ctx.save();
  ctx.clip();
  if (flat) flatRoof(ctx, b, x, y, w, h, light, dark); else pitchedRoof(ctx, b, x, y, w, h, light, dark, land);
  ctx.restore();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.strokeRect(x + e, y + e, w - e * 2, h - e * 2);
  if (b.chimney && !flat) {
    const along = 0.24 + hash(b.x, b.y, 241) * 0.12, side = hash(b.x, b.y, 242) < 0.5 ? along : 1 - along, cx = x + w * (b.ridge === 'x' ? side : 0.5) - 6, cy = y + h * (b.ridge === 'x' ? 0.5 : side) - 6;
    ctx.fillStyle = 'rgba(36,24,16,.3)'; ctx.fillRect(cx + 4, cy + 6, 13, 13);
    ctx.fillStyle = '#a5796a'; ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.fillRect(cx, cy, 12, 12); ctx.strokeRect(cx, cy, 12, 12);
    ctx.fillStyle = '#3a2c27'; ctx.fillRect(cx + 3.4, cy + 3.4, 5.2, 5.2);
  }
  ctx.restore();
}

function pitchedRoof(ctx, b, x, y, w, h, light, dark, land) {
  const across = b.ridge === 'x', long = across ? w : h, deep = across ? h : w, hip = b.roof === 'thatch' || b.roof === 'stone' || (b.tone ?? 0) % 2 ? Math.min(deep / 2, long / 2 - 4) : 0;
  ctx.translate(x, y);
  if (!across) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); } // from here the ridge runs left to right; the page's east is up
  const mid = deep / 2, up = across, slopes = [[up ? light : dark, [[0, 0], [long, 0], [long - hip, mid], [hip, mid]]], [up ? dark : light, [[0, deep], [long, deep], [long - hip, mid], [hip, mid]]]];
  if (hip) slopes.push([up ? light : light, [[0, 0], [hip, mid], [0, deep]]], [dark, [[long, 0], [long - hip, mid], [long, deep]]]);
  const shape = (pts) => { ctx.beginPath(); pts.forEach(([a, c], i) => ctx[i ? 'lineTo' : 'moveTo'](a, c)); ctx.closePath(); };
  slopes.forEach(([color, pts], i) => {
    ctx.save();
    shape(pts); ctx.fillStyle = color; ctx.fill(); ctx.clip();
    const flat = i < 2; // courses run along the eaves
    if (b.roof === 'thatch') {
      ctx.strokeStyle = 'rgba(120,88,34,.4)'; ctx.lineWidth = 0.9; ctx.beginPath();
      for (let j = 0; j < (flat ? long : deep) * 0.55; j++) { const a = hash(j, i, 251) * (flat ? long : hip), c = hash(j, i, 252) * deep, l = 5 + hash(j, i, 253) * 6; if (flat) { ctx.moveTo(a, c); ctx.lineTo(a + (hash(j, 1) - 0.5) * 2, c + l); } else { const q = i === 3 ? long - a : a; ctx.moveTo(q, c); ctx.lineTo(q + l, c + (hash(j, 1) - 0.5) * 2); } }
      ctx.stroke();
    } else if (b.roof === 'tin') {
      ctx.strokeStyle = 'rgba(50,56,60,.3)'; ctx.lineWidth = 0.9; ctx.beginPath(); for (let a = 4; a < Math.max(long, deep); a += 5) { if (flat) { ctx.moveTo(a, 0); ctx.lineTo(a, deep); } else { ctx.moveTo(0, a); ctx.lineTo(long, a); } } ctx.stroke();
    } else {
      const step = b.roof === 'stone' ? 13 : 6.5, brick = b.roof === 'stone' ? 13 : 8;
      ctx.strokeStyle = b.roof === 'slate' ? 'rgba(40,46,60,.34)' : 'rgba(70,34,20,.3)'; ctx.lineWidth = 0.8; ctx.beginPath();
      const n = Math.ceil((flat ? deep : long) / step);
      for (let r = 0; r <= n; r++) { const q = r * step; if (flat) { ctx.moveTo(0, q); ctx.lineTo(long, q); for (let a = (r % 2) * brick / 2; a < long; a += brick) { ctx.moveTo(a, q); ctx.lineTo(a, q + step); } } else { ctx.moveTo(q, 0); ctx.lineTo(q, deep); for (let a = (r % 2) * brick / 2; a < deep; a += brick) { ctx.moveTo(q, a); ctx.lineTo(q + step, a); } } }
      ctx.stroke();
    }
    if (land.snow) { ctx.fillStyle = color === light ? 'rgba(248,252,255,.72)' : 'rgba(236,243,248,.34)'; ctx.fillRect(0, 0, long, deep); }
    ctx.restore();
  });
  ctx.strokeStyle = 'rgba(50,30,20,.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(hip, mid); ctx.lineTo(long - hip, mid);
  if (hip) for (const [a, c, q] of [[0, 0, hip], [0, deep, hip], [long, 0, long - hip], [long, deep, long - hip]]) { ctx.moveTo(a, c); ctx.lineTo(q, mid); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,215,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hip, mid - 1.4); ctx.lineTo(long - hip, mid - 1.4); ctx.stroke();
}

function flatRoof(ctx, b, x, y, w, h, light, dark, rim = 5.5) {
  ctx.fillStyle = light; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = dark; ctx.fillRect(x + rim, y + rim, w - rim * 2, h - rim * 2);
  ctx.fillStyle = 'rgba(20,14,10,.16)'; ctx.fillRect(x + rim, y + rim, w - rim * 2, 5); ctx.fillRect(x + rim, y + rim, 5, h - rim * 2);
  for (let j = 0; j < w * h / 190; j++) { ctx.fillStyle = j % 2 ? 'rgba(255,255,255,.13)' : 'rgba(20,16,14,.13)'; ctx.fillRect(x + rim + hash(j, b.x, 261) * (w - rim * 2), y + rim + hash(j, b.y, 262) * (h - rim * 2), 1.5, 1.5); }
  ctx.strokeStyle = 'rgba(40,30,24,.6)'; ctx.lineWidth = 1; ctx.strokeRect(x + rim, y + rim, w - rim * 2, h - rim * 2);
  const box = (a, c, bw, bh, color, sky) => { ctx.fillStyle = 'rgba(20,14,10,.26)'; ctx.fillRect(a + 3, c + 4, bw, bh); ctx.fillStyle = color; ctx.fillRect(a, c, bw, bh); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(a, c, bw, bh); if (sky) { ctx.strokeStyle = 'rgba(40,60,70,.6)'; ctx.beginPath(); ctx.moveTo(a + bw / 2, c); ctx.lineTo(a + bw / 2, c + bh); ctx.moveTo(a, c + bh / 2); ctx.lineTo(a + bw, c + bh / 2); ctx.stroke(); } };
  if (b.w * b.h < 12) return;
  const q = hash(b.x, b.y, 263), r = hash(b.y, b.x, 264);
  box(x + w * (0.2 + q * 0.2), y + h * (0.22 + r * 0.16), 24, 16, '#aac3c9', true);
  if (b.w * b.h > 26) { box(x + w * (0.62 + r * 0.12), y + h * (0.55 + q * 0.12), 14, 14, '#c9c4ba'); ctx.fillStyle = '#4a4540'; ctx.beginPath(); ctx.arc(x + w * (0.62 + r * 0.12) + 7, y + h * (0.55 + q * 0.12) + 7, 3.6, 0, 7); ctx.fill(); }
}

// ---------- woods ----------

function drawWoods({ ctx, m, land, shape, rough, code, W, H }) {
  const { cols, rows, grid } = m, grove = GROVES[m.ground] || GROVES.summer;
  if (!grid.includes(TREES)) return;
  const wood = shape((x, y) => code(x, y) === TREES, rough(0.8, 15));
  const trees = [];
  for (let y = -1; y <= rows; y++) for (let x = -1; x <= cols; x++) {
    if (code(x, y) !== TREES || (x < 0 || y < 0 || x >= cols || y >= rows) && hash(x, y, 271) < 0.3) continue;
    const name = m.surface.get(Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))), thick = STEP.filter(([dx, dy]) => code(x + dx, y + dy) === TREES).length;
    const t = name === 'palm' ? treeAt(x, y, [['palm', 'green', 1]], 1.12, m.salt) : name === 'orchard' ? { ...treeAt(x, y, m.ground === 'summer' ? [['leafy', 'green', 1]] : grove, 0.84, m.salt), x: x + 0.5, y: y + 0.5 } : treeAt(x, y, grove, thick === 4 && hash(x + m.salt, y, 272) < 0.3 ? 1.36 : 1, m.salt);
    trees.push(t);
  }
  ctx.save();
  if (wood) { ctx.fillStyle = land.shade; ctx.globalAlpha = land.snow || m.ground === 'sand' ? 0.1 : 0.24; ctx.fill(wood); }
  ctx.globalAlpha = 0.26; ctx.fillStyle = land.shade; ctx.beginPath();
  for (const t of trees) { if (t.kind === 'bare') continue; ctx.moveTo((t.x + 0.16 + t.r) * C, (t.y + 0.24) * C); ctx.arc((t.x + 0.16) * C, (t.y + 0.24) * C, t.r * 0.96 * C, 0, 7); }
  ctx.fill();
  ctx.restore();
  // small ones first, so the big crowns stand over them
  for (const t of trees.sort((a, b) => a.r - b.r)) drawTree(ctx, t.kind, t.x * C, t.y * C, t.r * C, t.k, t.tones);
  if (!wood) return;
  ctx.save();
  ctx.clip(wood);
  ctx.strokeStyle = 'rgba(30,24,16,.15)'; ctx.lineWidth = 0.9; ctx.beginPath();
  for (let x = 1; x < cols; x++) { ctx.moveTo(x * C, 0); ctx.lineTo(x * C, H); }
  for (let y = 1; y < rows; y++) { ctx.moveTo(0, y * C); ctx.lineTo(W, y * C); }
  ctx.stroke();
  ctx.restore();
}

// ---------- light and lettering ----------

/** Dusk and night fall over everything, held back round each light. */
function drawDark(base, ctx, m, k) {
  const night = m.time === 'night', lights = outdoorLights(m), veil = document.createElement('canvas');
  veil.width = base.width; veil.height = base.height;
  const v = veil.getContext('2d');
  v.fillStyle = night ? 'rgba(15,20,48,.62)' : 'rgba(74,40,86,.3)'; v.fillRect(0, 0, veil.width, veil.height);
  v.scale(k, k);
  v.globalCompositeOperation = 'destination-out';
  const pool = (c, { x, y, range }, stops, reach = 1) => { const r = range * C * reach, g = c.createRadialGradient(x * C, y * C, 0, x * C, y * C, r); for (const [t, color] of stops) g.addColorStop(t, color); c.fillStyle = g; c.beginPath(); c.arc(x * C, y * C, r, 0, 7); c.fill(); };
  for (const l of lights) pool(v, l, night ? [[0, 'rgba(0,0,0,.8)'], [0.4, 'rgba(0,0,0,.42)'], [1, 'rgba(0,0,0,0)']] : [[0, 'rgba(0,0,0,.9)'], [0.45, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']]);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(veil, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  for (const l of lights) pool(ctx, l, [[0, `#${l.color}`], [0.6, `#${l.color}66`], [1, `#${l.color}00`]], 0.9);
  ctx.restore();
}

/** Letters across the top and numbers down the side: "Square K9". */
function drawCoords(ctx, m, C) {
  ctx.save();
  ctx.font = 'bold 8px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const say = (t, x, y) => { ctx.strokeStyle = 'rgba(252,247,236,.92)'; ctx.lineWidth = 3; ctx.strokeText(t, x, y); ctx.fillStyle = '#4a3324'; ctx.fillText(t, x, y); };
  for (let x = 0; x < m.cols; x++) say(squareName(x, 0).slice(0, -1), (x + 0.5) * C, 6.5);
  for (let y = 0; y < m.rows; y++) say(String(y + 1), 7, (y + 0.5) * C + (y ? 0 : 4));
  ctx.restore();
}
