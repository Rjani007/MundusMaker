// Outdoor encounter maps (maps of kind 'outdoor'): a forest road, a river
// crossing, a camp, a street … on a grid the GM can repaint square by square.
// outdoorscenes.js lays out the place, this file turns it to face any way,
// names its spots, and lays the GM's painted squares over it; outdoorart.js
// draws the result.
//
// Pure and deterministic. All its dice are one stream per place and era under
// '<seed>:outdoor:'. The season, the time of day and the props are not part of
// the layout, so changing them moves nothing.

import { makeRng, hashSeed } from '../util.js';
import { clamp, STEP } from './dungeonsite.js';
import { LIGHTS } from './dungeonfit.js';
import {
  GROUND, TREES, ROCK, SHALLOW, DEEP, ROAD, PAVED, WALL, BUILDING, ROUGH, FIELD, HIGH, wet, solid, newBoard, openWays, settleDoors, sizeOf,
} from './outdoorsite.js';
import { SCENES } from './outdoorscenes.js';

const CHARS = '.T#~=:_WB,fh'; // by code; a character this build doesn't know reads as open ground
export const OUTDOOR_CODES = { ground: GROUND, trees: TREES, brush: ROUGH, rock: ROCK, shallow: SHALLOW, deep: DEEP, road: ROAD, paving: PAVED, wall: WALL, building: BUILDING, field: FIELD, high: HIGH };

export const OUTDOOR_GROUNDS = { auto: 'To suit the place', summer: 'Summer', autumn: 'Autumn', winter: 'Snow', dry: 'Dry grass', sand: 'Sand', marsh: 'Marsh', rock: 'Bare rock', blight: 'Dead land' };
export const OUTDOOR_TIMES = { day: 'Day', dusk: 'Dusk', night: 'Night' };

/** The places to choose from, by group; some belong to one era only. */
export function outdoorPlaces(params) {
  const groups = [];
  for (const [key, scene] of Object.entries(SCENES)) {
    if (scene.only && (scene.only === 'modern') !== (params.era === 'modern')) continue;
    let g = groups.find((q) => q.label === scene.group);
    if (!g) groups.push(g = { label: scene.group, options: {} });
    g.options[key] = scene.label;
  }
  return groups;
}
export const placeName = (params) => (SCENES[params?.place] || SCENES.forestroad).label;

export const defaultOutdoorParams = () => ({ place: 'forestroad', ground: 'auto', time: 'day', trees: 0.5, cols: 40, rows: 28, furnished: true });

export function outdoorParams(params = {}) {
  const n = (v, lo, hi, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? clamp(Math.round(Number(v)), lo, hi) : fallback);
  const modern = params.era === 'modern', known = Object.hasOwn(SCENES, params.place) ? params.place : 'forestroad';
  const place = SCENES[known].only && !modern ? 'street' : known;
  return {
    place, modern, cols: n(params.cols, 20, 64, 40), rows: n(params.rows, 16, 48, 28), trees: Number.isFinite(Number(params.trees ?? 0.5)) ? clamp(Number(params.trees ?? 0.5), 0, 1) : 0.5,
    ground: Object.hasOwn(OUTDOOR_GROUNDS, params.ground) && params.ground !== 'auto' ? params.ground : SCENES[place].ground || 'summer',
    time: Object.hasOwn(OUTDOOR_TIMES, params.time) ? params.time : 'day', furnished: params.furnished !== false,
  };
}

/** Keep the place sensible when the era changes. */
export function fitOutdoor(params) {
  const scene = SCENES[params.place];
  if (!scene || (scene.only && (scene.only === 'modern') !== (params.era === 'modern'))) params.place = 'street';
}

export const outdoorToString = (grid, cols, rows) => Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => CHARS[grid[y * cols + x]] || '.').join('')).join('\n');

export function outdoorFromString(str, cols, rows) {
  const grid = new Uint8Array(cols * rows), lines = String(str || '').split('\n');
  for (let y = 0; y < Math.min(lines.length, rows); y++) for (let x = 0; x < Math.min(lines[y].length, cols); x++) grid[y * cols + x] = Math.max(0, CHARS.indexOf(lines[y][x]));
  return grid;
}

// ---------- laying a place out ----------

/** The same board mirrored, or turned on its side. */
function turned(s, flipX, flipY, swap) {
  const { cols, rows } = s, W = swap ? rows : cols, H = swap ? cols : rows;
  const cell = (x, y) => { const a = flipX ? cols - 1 - x : x, b = flipY ? rows - 1 - y : y; return swap ? [b, a] : [a, b]; };
  const point = (x, y) => { const a = flipX ? cols - x : x, b = flipY ? rows - y : y; return swap ? [b, a] : [a, b]; };
  const rect = (x, y, w, h) => { const [ax, ay] = point(x, y), [bx, by] = point(x + w, y + h); return [Math.min(ax, bx), Math.min(ay, by), swap ? h : w, swap ? w : h]; };
  const side = (d) => { if (flipX && d % 2) d = 4 - d; if (flipY && !(d % 2)) d = 2 - d; return swap ? 3 - d : d; };
  const out = { ...s, cols: W, rows: H, grid: new Uint8Array(s.grid.length), high: new Uint8Array(s.grid.length), surface: new Map() };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const [a, b] = cell(x, y), i = y * cols + x, j = b * W + a; out.grid[j] = s.grid[i]; out.high[j] = s.high[i]; const name = s.surface.get(i); if (name) out.surface.set(j, swap && name.startsWith('bridge-') ? (name === 'bridge-x' ? 'bridge-y' : 'bridge-x') : name); }
  out.furniture = s.furniture.map((q) => { const [bw, bh] = q.rot % 2 ? [q.d, q.w] : [q.w, q.d], [x, y] = rect(q.x, q.y, bw, bh); return { ...q, x, y, rot: (side((q.rot + 2) % 4) + 2) % 4 }; });
  out.lines = s.lines.map((l) => ({ ...l, pts: l.pts.map(([x, y]) => point(x, y)) }));
  out.ways = s.ways.map((l) => ({ ...l, line: l.line.map(([x, y]) => point(x, y)) }));
  out.roofs = s.roofs.map((b) => { const [x, y, w, h] = rect(b.x, b.y, b.w, b.h); return { ...b, x, y, w, h, ridge: swap ? (b.ridge === 'x' ? 'y' : 'x') : b.ridge, door: b.door && [...cell(b.door[0], b.door[1]), side(b.door[2])] }; });
  out.spots = s.spots.map((q) => { const [x, y] = point(q.x, q.y); return { ...q, x, y }; });
  return out;
}

const WAYS = ['East', 'South-east', 'South', 'South-west', 'West', 'North-west', 'North', 'North-east'];
/** Give '@' names the side of the map they are on, and leave out repeats. */
function nameSpots(s) {
  const seen = new Set();
  return s.spots.map((q) => {
    const far = Math.atan2((q.y / s.rows - 0.5), (q.x / s.cols - 0.5)), way = WAYS[(Math.round(far / (Math.PI / 4)) + 8) % 8];
    const name = q.name.replace('@', way);
    return { ...q, name: name[0].toUpperCase() + name.slice(1) };
  }).filter((q) => !seen.has(q.name) && seen.add(q.name));
}

function layOut(seed, p) {
  const rng = makeRng(`${seed}:outdoor:${p.place}:${p.modern ? 'modern' : 'old'}`);
  const swap = p.rows > p.cols * 1.2 || (p.rows * 1.2 > p.cols && rng.chance(0.4)), flipX = rng.chance(0.5), flipY = rng.chance(0.5);
  const s = newBoard(swap ? p.rows : p.cols, swap ? p.cols : p.rows, rng, p);
  SCENES[p.place].make(s, p);
  settleDoors(s);
  openWays(s);
  const t = turned(s, flipX, flipY, swap);
  return { cols: t.cols, rows: t.rows, grid: t.grid, high: t.high, surface: t.surface, furniture: t.furniture, lines: t.lines, ways: t.ways, roofs: t.roofs, spots: nameSpots(t), road: s.road, paved: s.paved, sharp: !!s.sharp, sea: !!s.sea };
}

const kept = new Map(); // the last few places: painting redraws the same one
function layout(seed, p) {
  const key = JSON.stringify([seed, p.place, p.modern, p.cols, p.rows, p.trees]), found = kept.get(key) || layOut(seed, p);
  kept.delete(key);
  kept.set(key, found);
  if (kept.size > 8) kept.delete(kept.keys().next().value);
  return found;
}

// ---------- the GM's painted squares ----------

const covers = (q) => { const { bw, bh } = sizeOf(q.kind, q.rot, q.w, q.d), out = []; for (let b = q.y; b < q.y + bh; b++) for (let a = q.x; a < q.x + bw; a++) out.push([a, b]); return out; };

/** Lay painted squares over a place. What stood there goes with the ground it
 *  stood on: a prop under a new wall, a fence along a new river. */
function repaint(m, grid) {
  const { cols, rows, surface, high } = m, was = m.grid, fresh = new Uint8Array(grid.length);
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === was[i]) continue;
    fresh[i] = 1;
    surface.delete(i);
    if (grid[i] === HIGH) high[i] = 1; else if (grid[i] === GROUND) high[i] = 0;
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? -1 : y * cols + x);
  const gone = (x, y) => { const i = at(x, y); return i >= 0 && fresh[i] && (solid(grid[i]) || grid[i] === TREES || wet(grid[i]) !== wet(was[i])); };
  m.furniture = m.furniture.filter((q) => !covers(q).some(([x, y]) => gone(x, y)));
  m.lines = m.lines.flatMap((l) => {
    const parts = [[l.pts[0]]];
    for (let k = 1; k < l.pts.length; k++) {
      const [a, b] = [l.pts[k - 1], l.pts[k]], flat = a[1] === b[1], x = Math.floor((a[0] + b[0]) / 2), y = Math.floor((a[1] + b[1]) / 2);
      if (gone(x, y) || gone(flat ? x : x - 1, flat ? y - 1 : y)) parts.push([b]); else parts[parts.length - 1].push(b);
    }
    return parts.filter((pts) => pts.length > 1).map((pts) => ({ ...l, pts }));
  });
  m.grid = grid;
}

/** Roofs for every building square: the ones laid out here that are still
 *  whole, and plain ones over whatever the GM painted. */
function roofsOver(m) {
  const { cols, rows, grid } = m, left = new Uint8Array(grid.length);
  grid.forEach((v, i) => { if (v === BUILDING) left[i] = 1; });
  const whole = m.roofs.filter((b) => { for (let y = Math.max(0, b.y); y < Math.min(rows, b.y + b.h); y++) for (let x = Math.max(0, b.x); x < Math.min(cols, b.x + b.w); x++) if (grid[y * cols + x] !== BUILDING) return false; return true; });
  for (const b of whole) for (let y = Math.max(0, b.y); y < Math.min(rows, b.y + b.h); y++) for (let x = Math.max(0, b.x); x < Math.min(cols, b.x + b.w); x++) left[y * cols + x] = 0;
  const lost = m.roofs.find((b) => !whole.includes(b)), made = [];
  for (let i = 0; i < left.length; i++) {
    if (!left[i]) continue;
    const x = i % cols, y = (i / cols) | 0;
    let w = 1, h = 1;
    while (x + w < cols && left[i + w]) w++;
    const full = (r) => { for (let a = 0; a < w; a++) if (!left[r * cols + x + a]) return false; return true; };
    while (y + h < rows && full(y + h)) h++;
    for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) left[b * cols + a] = 0;
    made.push({ x, y, w, h, roof: lost?.roof || m.roofs[0]?.roof || 'tile', ridge: w >= h ? 'x' : 'y', door: null, chimney: w * h >= 16, tone: lost?.tone ?? 0, name: '' });
  }
  return [...whole, ...made];
}

/** One square under the GM's brush. The rest settles when the brush lifts and
 *  the map is built again. */
export function paintSquare(m, x, y, to) {
  const i = y * m.cols + x, was = m.grid[i];
  if (was === to) return false;
  m.grid[i] = to;
  m.surface.delete(i);
  if (to === HIGH) m.high[i] = 1; else if (to === GROUND) m.high[i] = 0;
  if (was === BUILDING || to === BUILDING) m.roofs = roofsOver(m);
  return true;
}

// ---------- the finished map ----------

export function outdoorModel(map) {
  const p = outdoorParams(map.params), f = layout(map.seed, p);
  const m = { ...f, plan: 'outdoor', level: 0, salt: hashSeed(String(map.seed)) % 9973, place: p.place, modern: p.modern, ground: p.ground, time: p.time, grid: f.grid.slice(), high: f.high.slice(), surface: new Map(f.surface) };
  if (map.grid) repaint(m, outdoorFromString(map.grid, m.cols, m.rows));
  m.roofs = roofsOver(m);
  if (!p.furnished) m.furniture = [];
  if (p.ground === 'winter') m.furniture = m.furniture.filter((q) => !['mushrooms', 'flowers', 'bush'].includes(q.kind));
  // the named spots stand in for rooms: labels, numbers and keys hang on them
  m.rooms = m.spots.map((q, k) => {
    const cells = [], roof = m.roofs.find((b) => q.x > b.x && q.x < b.x + b.w && q.y > b.y && q.y < b.y + b.h); // a building's name stays on its roof
    for (let y = 0; y < m.rows; y++) for (let x = 0; x < m.cols; x++) if (roof ? x >= roof.x && x < roof.x + roof.w && y >= roof.y && y < roof.y + roof.h : Math.hypot(x + 0.5 - q.x, y + 0.5 - q.y) <= q.r) cells.push([x, y]);
    const cx = clamp(Math.floor(q.x), 0, m.cols - 1), cy = clamp(Math.floor(q.y), 0, m.rows - 1);
    if (!cells.length) cells.push([cx, cy]);
    return { id: k + 1, name: q.name, cells, cx: q.x - 0.5, cy: q.y - 0.5, x0: roof ? Math.max(0, roof.x) : cx - 3, x1: roof ? Math.min(m.cols, roof.x + roof.w) - 1 : cx + 3, y0: cy, y1: cy, square: [cx, cy] };
  });
  return m;
}

/** What gives light: fires always, lamps and doorways once it gets dark. */
export function outdoorLights(m) {
  const dark = m.time !== 'day', out = [];
  for (const q of m.furniture) {
    const light = LIGHTS[q.kind];
    if (!light || (!dark && !['campfire', 'brazier'].includes(q.kind))) continue;
    const { bw, bh } = sizeOf(q.kind, q.rot, q.w, q.d);
    out.push({ x: q.x + bw / 2, y: q.y + bh / 2, range: light[0], color: light[1] });
  }
  if (dark) for (const b of m.roofs) if (b.door) { const [dx, dy] = STEP[b.door[2]]; out.push({ x: b.door[0] + 0.5 - dx * 0.5, y: b.door[1] + 0.5 - dy * 0.5, range: 2.4, color: 'ffd9a0' }); }
  return out;
}

export const squareName = (x, y) => `${x >= 26 ? String.fromCharCode(64 + Math.floor(x / 26)) : ''}${String.fromCharCode(65 + x % 26)}${y + 1}`;

/** The place that suits a stretch of country: used when an encounter map is
 *  opened from a region map. */
export const seedForPlace = (seed, key) => `${hashSeed(`${seed}:${key}`).toString(36)}`;
