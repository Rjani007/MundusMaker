// Furnished dungeons: maps of kind 'dungeon' with params.plan === 'full'. Each
// level is laid out by dungeonlayouts.js, given stairs, hidden rooms, water and
// a use for every chamber here, furnished by dungeonfit.js and drawn by
// dungeonart.js. Maps without `plan` keep dungeon.js's older plain layouts.
//
// Pure and deterministic. All its dice are streams under
// '<seed>:delve:<style>:<level>:', so adding a level never moves anything on
// the ones above it, and the GM's painted cells are laid over the finished plan.

import { makeRng } from '../util.js';
import {
  SOLID, FLOOR, DOOR, DOWN, UP, SECRET, WATER, CHASM, STEP, clamp, open, newSite, shapedRoom, measure, clear,
  live, mouths, fillIn, burrow, rockNoise, flood, pieces, join, largest,
} from './dungeonsite.js';
import { DELVES } from './dungeonlayouts.js';
import { CHAMBERS, THEMES, furnishDelve, dressDelve } from './dungeonfit.js';

const CHARS = '#.D><S~:'; // by code; older builds read the last three as rock

export const isDungeonPlan = (map) => map?.params?.generation === '1.8' && map.params.plan === 'full';

export const DELVE_STATES = { kept: 'In use', old: 'Abandoned', ruin: 'Ruined' };
export const DELVE_WATER = { dry: 'Dry', some: 'Some', flooded: 'Flooded' };
export const DELVE_STYLES = Object.fromEntries(Object.entries(DELVES).map(([key, d]) => [key, d.label]));
export const arrangements = (params) => ({ auto: 'Surprise me', ...Object.fromEntries(Object.entries(DELVES[delveParams(params).style].plans).map(([key, [label]]) => [key, label])) });

/** What a new dungeon map starts with. */
export const newDelveParams = () => ({ plan: 'full', style: 'rooms', cols: 42, rows: 27, rooms: 9, loops: 0.25, levels: 1 });

export function delveParams(params = {}) {
  const n = (v, lo, hi, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? clamp(Math.round(Number(v)), lo, hi) : fallback);
  const style = Object.hasOwn(DELVES, params.style) ? params.style : 'rooms';
  return {
    style, arrange: Object.hasOwn(DELVES[style].plans, params.arrange) ? params.arrange : 'auto',
    state: Object.hasOwn(DELVE_STATES, params.state) ? params.state : 'old', water: Object.hasOwn(DELVE_WATER, params.water) ? params.water : 'some',
    cols: n(params.cols, 16, 70, 42), rows: n(params.rows, 12, 50, 27), rooms: n(params.rooms, 3, 18, 9), levels: n(params.levels, 1, 5, 1),
    loops: Number.isFinite(Number(params.loops ?? 0.25)) ? clamp(Number(params.loops ?? 0.25), 0, 1) : 0.25,
    vaults: params.vaults !== false, furnished: params.furnished !== false,
  };
}

/** Keep a dungeon's settings sensible when its style or layout changes: the
 *  plain layouts know fewer styles, and each style has its own arrangements. */
export function fitDelve(params) {
  if (!isDungeonPlan({ params }) && !['rooms', 'caves', 'crypt', 'mine', 'sewer'].includes(params.style)) params.style = 'rooms';
  if (!isDungeonPlan({ params }) || !Object.hasOwn(DELVES[params.style]?.plans || {}, params.arrange)) delete params.arrange;
}

export const delveToString = (grid, cols, rows) => Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => CHARS[grid[y * cols + x]] || '#').join('')).join('\n');

export function delveFromString(str, cols, rows) {
  const grid = new Uint8Array(cols * rows), lines = String(str || '').split('\n');
  for (let y = 0; y < Math.min(lines.length, rows); y++) for (let x = 0; x < Math.min(lines[y].length, cols); x++) grid[y * cols + x] = Math.max(0, CHARS.indexOf(lines[y][x]));
  return grid;
}

// ---------- digging a level ----------

/** The same site mirrored, or turned on its side. */
function turned(s, flipX, flipY, swap) {
  const { cols, rows } = s, out = newSite(swap ? rows : cols, swap ? cols : rows, s.rng);
  const to = (x, y) => { const a = flipX ? cols - 1 - x : x, b = flipY ? rows - 1 - y : y; return swap ? [b, a] : [a, b]; };
  const cell = (i) => out.i(...to(i % cols, (i / cols) | 0));
  const side = (d) => { if (flipX && d % 2) d = 4 - d; if (flipY && !(d % 2)) d = 2 - d; return swap ? 3 - d : d; }; // a direction
  const corner = (c) => { if (flipX) c = [1, 0, 3, 2][c]; if (flipY) c = 3 - c; return swap && c % 2 ? 4 - c : c; };
  for (let i = 0; i < s.grid.length; i++) { const j = cell(i); out.grid[j] = s.grid[i]; out.owner[j] = s.owner[i]; out.raw[j] = s.raw[i]; }
  for (const [i, name] of s.surface) out.surface.set(cell(i), swap && name.startsWith('bridge-') ? (name === 'bridge-x' ? 'bridge-y' : 'bridge-x') : name);
  out.rooms = s.rooms.map((r) => {
    const made = { ...r, cells: r.cells.map(([x, y]) => to(x, y)) }, q = r.shape;
    if (q) {
      const [ax, ay] = to(q.x, q.y), [bx, by] = to(q.x + q.w - 1, q.y + q.h - 1);
      made.shape = { ...q, x: Math.min(ax, bx), y: Math.min(ay, by), w: swap ? q.h : q.w, h: swap ? q.w : q.h };
      if (q.ax !== undefined && swap) Object.assign(made.shape, { ax: q.ay, ay: q.ax });
      if (q.side !== undefined) made.shape.side = q.kind === 'apse' ? side(q.side) : corner(q.side);
    }
    if (r.hoist) { const [ax, ay] = to(...r.hoist), [bx, by] = to(r.hoist[0] + 2, r.hoist[1] + 2); made.hoist = [Math.min(ax, bx), Math.min(ay, by)]; }
    return r.cells.length ? measure(made) : made;
  });
  out.links = s.links;
  out.rails = s.rails.map((way) => way.map(([x, y]) => to(x, y)));
  if (s.mouth) out.mouth = to(...s.mouth);
  return out;
}

const isNatural = (p) => p.style === 'caves' || p.style === 'mine';
const realRooms = (s) => live(s).filter((r) => !r.passage && r.cells.length);

/** Join anything a layout left cut off, or fill it back in. */
function mend(s, p, rng) {
  for (let guard = 0; guard < 12; guard++) {
    const [main, ...rest] = pieces(s);
    if (!rest.length) break;
    const inside = new Set(main), part = new Set(rest[0]), of = (set) => live(s).filter((r) => r.cells.some(([x, y]) => set.has(s.i(x, y))));
    const lost = of(part).filter((r) => r.cells.length >= 6)[0];
    if (guard < 8 && lost && join(s, lost, of(inside).filter((r) => r !== lost), { natural: isNatural(p), noise: rockNoise(rng, s.cols, s.rows, 4) })) continue;
    for (const i of part) { s.grid[i] = SOLID; s.owner[i] = -1; s.raw[i] = 0; s.surface.delete(i); }
    for (const r of live(s)) { const left = r.cells.filter(([x, y]) => !part.has(s.i(x, y))); if (left.length < r.cells.length) { r.cells = left; r.shape = null; if (left.length) measure(r); else fillIn(s, r); } }
  }
  if (!s.mouth || open(s.at(...s.mouth))) return;
  const path = burrow(s, [s.i(...s.mouth)], pieces(s)[0] || [], { avoid: (j) => (s.grid[j] === CHASM ? 999 : 0) });
  if (path && !isNatural(p)) for (const i of path) s.raw[i] = 0;
}

function digLevel(p, n, rng, above) {
  const { plans } = DELVES[p.style], pick = rng('pick'), last = above?.arrangement;
  const names = Object.keys(plans), fresh = names.filter((k) => k !== last);
  const chosen = p.arrange !== 'auto' ? p.arrange : pick.pick(fresh.length ? fresh : names);
  const lay = (arrangement, stream) => {
    const [, layout, mirrored] = plans[arrangement];
    const swap = mirrored && (p.rows > p.cols * 1.25 || (p.rows * 1.25 >= p.cols && pick.chance(0.5)));
    const site = newSite(swap ? p.rows : p.cols, swap ? p.cols : p.rows, rng(stream));
    site.deep = n > 0;
    layout(site, p);
    mend(site, p, rng('mend'));
    return { site, arrangement, mirrored, swap, count: realRooms(site).length };
  };
  // a small page may hold too little of the arrangement: try again, then others
  let got = lay(chosen, 'plan');
  const enough = Math.min(p.rooms, 4);
  for (const [k, name] of [chosen, chosen, ...names.filter((q) => q !== chosen)].entries()) { if (got.count >= enough) break; const next = lay(name, `plan${k + 2}`); if (next.count > got.count) got = next; }
  const { site, arrangement, mirrored, swap } = got;
  const turns = [[false, false], [true, false], [false, true], [true, true]].map((t) => ({ t, r: pick() })).sort((a, b) => a.r - b.r).map(({ t }) => t);
  if (!mirrored) return Object.assign(site, { arrangement });
  let best = null;
  for (const [fx, fy] of turns) {
    const s = turned(site, fx, fy, swap), stair = above && s.rooms.find((r) => r.role === 'Stair' && !r.gone);
    // below, turn it so its stair room lies under a room of the level above
    const lap = stair ? stair.cells.filter(([x, y]) => { const o = above.own(x, y); return o >= 0 && !above.rooms[o].passage && above.at(x, y) === FLOOR; }).length : 0;
    if (!best || lap > best.lap) best = { s, lap };
  }
  return Object.assign(best.s, { arrangement });
}

/** The ways out of a room: open cells next to it that aren't its own. */
function gates(s, r) {
  const out = new Set();
  for (const [x, y] of r.cells) for (const [dx, dy] of STEP) if (s.own(x + dx, y + dy) !== r.n && (open(s.at(x + dx, y + dy)) || s.at(x + dx, y + dy) === SECRET)) out.add(s.i(x + dx, y + dy));
  return [...out];
}

/** One or two small rooms behind secret doors. */
function hideRooms(s, p, rng) {
  const natural = isNatural(p), want = 1 + (live(s).length > 8 && rng.chance(0.45) ? 1 : 0);
  let made = 0;
  for (let k = 0; k < want; k++) {
    const spots = [];
    for (const host of live(s)) {
      if (host.vault || host.basin || host.role === 'Cell' || host.role === 'Stair') continue;
      const quiet = host.passage ? -0.8 : gates(s, host).length < 2 ? 1.2 : 0;
      for (const m of mouths(s, host)) if (s.grid[m.i] === SOLID) spots.push({ m, host, v: rng() * 3 + quiet - m.cost * 0.25 });
    }
    let done = false;
    for (const { m, host } of spots.sort((a, b) => b.v - a.v).slice(0, 160)) {
      const w = rng.int(3, 5), h = rng.int(3, 4), over = rng.int(0, (m.d % 2 ? h : w) - 1);
      const x = m.d === 1 ? m.x + 1 : m.d === 3 ? m.x - w : m.x - over, y = m.d === 0 ? m.y - h : m.d === 2 ? m.y + 1 : m.y - over;
      if (!clear(s, x, y, w, h, 1)) continue;
      const room = shapedRoom(s, natural && w > 3 ? { kind: 'cut', x, y, w, h, cut: 1 } : { kind: 'rect', x, y, w, h }, { vault: true, raw: natural });
      if (s.own(m.x + STEP[m.d][0], m.y + STEP[m.d][1]) !== room.n) { fillIn(s, room); s.rooms.pop(); continue; }
      s.grid[m.i] = SECRET;
      s.links.push([host.n, room.n]);
      done = true; made++;
      break;
    }
    if (done || made) continue;
    // no rock left to hide one in: a quiet corner room loses its door instead
    const corner = live(s).filter((r) => !r.passage && !r.role && !r.big && !r.basin && r.cells.length <= 30).map((r) => ({ r, ways: gates(s, r) }))
      .filter(({ ways }) => ways.length === 1 && s.owner[ways[0]] < 0 && !s.surface.has(ways[0])).sort((a, b) => a.r.cells.length - b.r.cells.length);
    if (corner.length && live(s).length > 4) { const { r, ways } = corner[rng.int(0, Math.min(2, corner.length - 1))]; s.grid[ways[0]] = SECRET; r.vault = true; made++; }
  }
}

// ---------- stairs ----------

/** Steps from the way in to every open cell, or -1. */
function walk({ grid, cols }, starts) {
  const far = new Int32Array(grid.length).fill(-1), queue = [];
  for (const i of starts) if (far[i] < 0 && open(grid[i])) { far[i] = 0; queue.push(i); }
  for (const i of queue) {
    const x = i % cols;
    for (const j of [x ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) if (j >= 0 && j < grid.length && far[j] < 0 && open(grid[j])) { far[j] = far[i] + 1; queue.push(j); }
  }
  return far;
}
const nearest = (far, s, r) => r.cells.reduce((m, [x, y]) => { const d = far[y * s.cols + x]; return d >= 0 && d < m ? d : m; }, 9999);

/** Where a flight could stand, as cell * 4 + the way it climbs, and how well it
 *  would look: its closed end and one side against rock. Going up you step on
 *  at its foot; coming from below you step off at its head. */
function flightSpots(s, up, like) {
  const out = new Map();
  const door = (x, y) => STEP.some(([dx, dy]) => { const v = s.at(x + dx, y + dy); return v === DOOR || v === SECRET; });
  for (const r of live(s)) {
    if (r.passage || r.vault || r.basin || r.role === 'Cell' || r.role === 'Shaft') continue;
    const liking = like(r), free = (x, y) => s.own(x, y) === r.n && s.at(x, y) === FLOOR && !s.surface.has(s.i(x, y));
    for (const [x, y] of r.cells) for (let d = 0; d < 4; d++) {
      const [dx, dy] = STEP[d], hx = x + dx, hy = y + dy;
      if (!free(x, y) || !free(hx, hy) || door(x, y) || door(hx, hy)) continue;
      const [on, end] = up ? [[x - dx, y - dy], [hx + dx, hy + dy]] : [[hx + dx, hy + dy], [x - dx, y - dy]];
      if (!free(...on)) continue;
      let v = liking + (s.at(...end) === SOLID ? 2.5 : 0);
      for (const e of [1, 3]) { const [px, py] = STEP[(d + e) % 4]; if (s.at(x + px, y + py) === SOLID && s.at(hx + px, hy + py) === SOLID) v += 1.2; }
      out.set(s.i(x, y) * 4 + d, v);
    }
  }
  return out;
}
const flightCells = (s, k) => { const a = k >> 2, [dx, dy] = STEP[k & 3]; return [a, a + dx + dy * s.cols]; };

/** Would the rest of the level still hang together around this flight? */
function flightFits(s, k, up) {
  const [a, b] = flightCells(s, k), [dx, dy] = STEP[k & 3], on = up ? a - dx - dy * s.cols : b + dx + dy * s.cols;
  const count = (bar) => flood(s.grid, s.cols, [on], bar).reduce((n, v) => n + v, 0);
  return count((j) => j === a || j === b) === count(() => false) - 2;
}
function layFlight(s, k, up) {
  const cells = flightCells(s, k);
  for (const i of cells) s.grid[i] = up ? UP : DOWN;
  s.stairs.push({ cells, up, dir: k & 3 });
  return cells;
}

const byEdge = (s, r) => Math.min(r.x0, s.cols - 1 - r.x1, r.y0, s.rows - 1 - r.y1);
const liking = (s) => (r) => (r.role === 'Stair' ? 8 : r.role === 'entry' ? 4 : 0) - (r.big || r.role === 'hall' ? 3 : 0) - (r.role === 'goal' ? 5 : 0) - Math.min(6, byEdge(s, r)) * 0.5 - Math.max(0, r.cells.length - 30) * 0.05;

function wayIn(s, rng) {
  const list = [...flightSpots(s, true, liking(s))].map(([k, v]) => ({ k, v: v + rng() * 2.5 })).sort((a, b) => b.v - a.v);
  const found = list.slice(0, 200).find(({ k }) => flightFits(s, k, true));
  if (found) return layFlight(s, found.k, true);
  const any = s.grid.findIndex((v) => v === FLOOR);
  return any < 0 ? [] : [any];
}

/** A small room for stairs to come down into, joined to the rest. */
function landing(s, k, p, rng) {
  const [a, b] = flightCells(s, k), [dx, dy] = STEP[k & 3], ax = a % s.cols, ay = (a / s.cols) | 0, bx = b % s.cols, by = (b / s.cols) | 0;
  const x0 = Math.min(ax - dx, bx, dx ? 99 : ax - 1), y0 = Math.min(ay - dy, by, dy ? 99 : ay - 1);
  if (!clear(s, x0, y0, 3, 3, 1)) return false;
  return annex(s, x0, y0, 'Stair', p, rng);
}
function annex(s, x, y, role, p, rng) {
  const natural = isNatural(p), room = shapedRoom(s, { kind: 'rect', x, y, w: 3, h: 3 }, { role, raw: natural });
  if (join(s, room, live(s).filter((r) => r !== room && !r.vault && r.role !== 'Cell'), { natural, noise: rockNoise(rng, s.cols, s.rows, 4) })) return true;
  fillIn(s, room);
  return false;
}

/** Every level can hold a flight down, whether or not there is a level below:
 *  if no room has the space for one, dig one that does. */
function keepRoomForStairs(s, p, rng) {
  if ([...flightSpots(s, false, () => 0).keys()].some((k) => flightFits(s, k, false))) return;
  const spots = [];
  for (let y = 1; y < s.rows - 3; y++) for (let x = 1; x < s.cols - 3; x++) if (clear(s, x, y, 3, 3, 1)) spots.push({ x, y, v: Math.min(...live(s).map((r) => Math.hypot(r.cx - x - 1, r.cy - y - 1))) + rng() * 4 });
  for (const { x, y } of spots.sort((a, b) => a.v - b.v).slice(0, 12)) if (annex(s, x, y, '', p, rng)) return;
}

/** Stairs in the same place on both levels. */
function flightBetween(upper, lower, p, rng) {
  const far = walk(upper, upper.starts), most = Math.max(1, ...far);
  const tops = flightSpots(upper, false, (r) => nearest(far, upper, r) / most * 3 - (r.goal || r.entry ? 3 : 0) - (r.cells.length > 60 ? 1 : 0));
  const feet = flightSpots(lower, true, liking(lower));
  const sorted = (list) => list.map(([k, v]) => ({ k, v: v + rng() * 1.5 })).sort((a, b) => b.v - a.v);
  const both = sorted([...tops].filter(([k]) => feet.has(k)).map(([k, v]) => [k, v + feet.get(k)]));
  const lay = (k) => { layFlight(upper, k, false); return layFlight(lower, k, true); };
  for (const { k } of both.slice(0, 60)) if (flightFits(upper, k, false) && flightFits(lower, k, true)) return lay(k);
  for (const { k } of sorted([...tops])) if (flightFits(upper, k, false) && landing(lower, k, p, rng)) return lay(k);
  // nothing lines up: a shaft with a ladder, one square, dug through to the level below
  const by = (s, i) => STEP.some(([dx, dy]) => { const v = s.at((i % s.cols) + dx, ((i / s.cols) | 0) + dy); return v === DOOR || v === SECRET; });
  const list = [...upper.grid.keys()].filter((i) => far[i] > 0 && upper.grid[i] === FLOOR && !by(upper, i) && [FLOOR, SOLID].includes(lower.grid[i]) && !by(lower, i) && !lower.rooms[lower.owner[i]]?.vault);
  const best = list.sort((a, b) => (lower.grid[b] === FLOOR) - (lower.grid[a] === FLOOR) || far[b] - far[a])[0];
  if (best === undefined) return wayIn(lower, rng);
  if (lower.grid[best] === SOLID) burrow(lower, [best], realRooms(lower).filter((r) => !r.vault).flatMap((r) => r.cells.map(([x, y]) => lower.i(x, y))).filter((i) => open(lower.grid[i])), { avoid: (j) => (lower.grid[j] === SECRET || lower.grid[j] === CHASM ? 999 : 0) });
  upper.grid[best] = DOWN; lower.grid[best] = UP;
  upper.stairs.push({ cells: [best], up: false, dir: 0 }); lower.stairs.push({ cells: [best], up: true, dir: 0 });
  return [best];
}

// ---------- what each room is ----------

function castRoles(s, p, n, goal, rng) {
  const theme = THEMES[p.style], far = walk(s, s.starts), used = new Map();
  const rooms = live(s).filter((r) => !r.passage && !r.vault), left = new Set(rooms);
  const give = (r, role) => { r.role = role; left.delete(r); used.set(role, (used.get(role) || 0) + 1); };
  const first = theme.entry && (typeof theme.entry === 'string' ? theme.entry : theme.entry[p.state]);
  const stairs = new Set(s.stairs.flatMap((f) => f.cells)), byWay = [...rooms].sort((a, b) => nearest(far, s, a) - nearest(far, s, b));
  for (const r of rooms) {
    if (r.role === 'Stair') { r.entry = true; give(r, 'Stair chamber'); }
    else if (r.role === 'Cell' || r.role === 'Shaft') give(r, r.role);
    else if (r.basin && !r.big) give(r, theme.basin || 'Cistern');
  }
  // the way in
  const door = rooms.find((r) => r.role === 'entry') || (n ? null : DELVES[p.style].way === 'stair' ? rooms.find((r) => r.cells.some(([x, y]) => stairs.has(s.i(x, y)))) : byWay.find((r) => (p.style === 'mine' ? r.built : left.has(r))));
  if (door && left.has(door)) { door.entry = true; if (n ? theme.deep : first) give(door, n ? theme.deep : first); }
  // the heart of the place, as far in as it goes
  const depth = (r) => nearest(far, s, r) + Math.min(60, r.cells.length) * 0.15 - (r.built ? 20 : 0);
  const heart = rooms.find((r) => r.role === 'goal') || [...left].filter((r) => r.role !== 'hall' && !r.big && r.cells.length >= 9).sort((a, b) => depth(b) - depth(a))[0];
  if (heart && left.has(heart)) { heart.goal = true; give(heart, goal); }
  const sizes = rooms.map((r) => r.cells.length).sort((a, b) => a - b), usual = sizes[sizes.length >> 1] || 0;
  const hall = rooms.find((r) => r.role === 'hall' || r.big) || (p.style === 'caves' ? null : [...left].sort((a, b) => b.cells.length - a.cells.length).find((r) => r.cells.length >= 40 && r.cells.length > usual * 1.4));
  if (hall && left.has(hall)) give(hall, rng.pick(theme.hall));
  // rooms you pass through on the way to others are nobody's cell or bedroom
  const exits = new Map(rooms.map((r) => [r, new Set(r.cells.flatMap(([x, y]) => STEP.map(([dx, dy]) => [x + dx, y + dy])).filter(([x, y]) => x >= 0 && y >= 0 && x < s.cols && y < s.rows && open(s.grid[s.i(x, y)]) && s.own(x, y) !== r.n).map(([x, y]) => s.i(x, y))).size]));
  if (p.style === 'prison' && !used.get('Cell')) for (const r of [...left].sort((a, b) => a.cells.length - b.cells.length).slice(0, left.size >> 1)) if (r.cells.length <= 30 && exits.get(r) < 2) give(r, 'Cell');
  const suits = (r, role, loose) => {
    const [, lo, hi, { max = 1, only = '', pool = false, leaf = false } = {}] = CHAMBERS[role], size = r.cells.length;
    return (loose || (size >= lo && (!hi || size <= hi) && (used.get(role) || 0) < max && !(leaf && exits.get(r) > 1))) && (!only || only.includes(p.state)) && !(pool && p.water === 'dry');
  };
  for (const r of [...left].sort((a, b) => b.cells.length - a.cells.length || a.n - b.n)) {
    const list = (r.built && theme.built ? theme.built : theme.rooms).filter((role) => suits(r, role));
    give(r, list.length ? rng.pick(list) : rng.pick(theme.spare.filter((role) => suits(r, role, true)).concat(theme.spare.slice(0, 1))));
  }
  const secrets = [...theme.secret];
  for (const r of live(s)) if (r.vault) r.role = secrets.length ? secrets.splice(rng.int(0, secrets.length - 1), 1)[0] : theme.secret[0];
}

/** Pools where a chamber calls for one, and standing water when it's flooded. */
function letWaterIn(s, p, rng) {
  const noise = rockNoise(rng, s.cols, s.rows, 5), dry = new Set();
  for (const f of s.stairs) for (const i of f.cells) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) dry.add(i + dx + dy * s.cols);
  // a built basin has straight sides; natural water finds its own edge
  const pour = (i, how = 'pool') => { if (s.grid[i] === FLOOR && !s.surface.has(i) && !dry.has(i)) { s.grid[i] = WATER; s.surface.set(i, how); } };
  for (const r of live(s)) {
    if (!CHAMBERS[r.role]?.[3]?.pool) continue;
    const inner = r.cells.filter(([x, y]) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (s.own(x + dx, y + dy) !== r.n) return false; return true; });
    if (!r.raw) { for (const [x, y] of inner) pour(s.i(x, y), 'basin'); continue; }
    // a pool spreads from the widest part of the cave
    const wide = ([x, y]) => { let d = 1; while (d < 6 && s.own(x - d, y) === r.n && s.own(x + d, y) === r.n && s.own(x, y - d) === r.n && s.own(x, y + d) === r.n) d++; return d; };
    const heart = inner.reduce((a, b) => (!a || wide(b) + noise(...b) > wide(a) + noise(...a) ? b : a), null);
    if (!heart) continue;
    const reach = ([x, y]) => Math.hypot(x - heart[0], y - heart[1]) - noise(x, y) * 1.6;
    for (const [x, y] of largest(inner.sort((a, b) => reach(a) - reach(b)).slice(0, Math.max(4, Math.round(r.cells.length * (r.role === 'Underground lake' ? 0.42 : 0.3)))), s.cols)) pour(s.i(x, y));
  }
  if (p.water === 'flooded') for (let i = 0; i < s.grid.length; i++) if (s.own(i % s.cols, (i / s.cols) | 0) < 0 || !s.rooms[s.owner[i]].vault) if (noise(i % s.cols, (i / s.cols) | 0) > 0.5) pour(i);
}

// ---------- the whole dungeon ----------

function plan(seed, p) {
  const base = `${seed}:delve:${p.style}`, order = makeRng(`${base}:goals`);
  // nothing dens in rooms people still use
  const tame = p.state === 'kept' && ['rooms', 'mine', 'prison'].includes(p.style);
  const goals = THEMES[p.style].goal.map((name) => ({ name, r: order() })).sort((a, b) => a.r - b.r).map((g) => g.name).filter((name) => !(tame && ['Lair', 'Breakthrough', 'Bone pit'].includes(name)) && !(p.water === 'dry' && CHAMBERS[name][3]?.pool));
  const sites = [];
  for (let n = 0; n < p.levels; n++) {
    const rng = (what) => makeRng(`${base}:${n}:${what}`), s = digLevel(p, n, rng, sites[n - 1]);
    s.stairs = [];
    if (p.vaults) hideRooms(s, p, rng('vaults'));
    keepRoomForStairs(s, p, rng('spare'));
    if (n) s.starts = flightBetween(sites[n - 1], s, p, rng('stairs'));
    else s.starts = s.mouth ? [s.i(...s.mouth)] : wayIn(s, rng('stairs'));
    castRoles(s, p, n, goals[n % goals.length], rng('roles'));
    letWaterIn(s, p, rng('water'));
    sites.push(s);
  }
  return sites.map((s) => {
    const rooms = live(s).filter((r) => r.cells.length), place = new Map(rooms.map((r, k) => [r.n, k]));
    return {
      cols: s.cols, rows: s.rows, grid: s.grid, owner: Int16Array.from(s.owner, (o) => place.get(o) ?? -1), raw: s.raw, surface: s.surface, rails: s.rails,
      stairs: s.stairs, starts: s.starts, arrangement: s.arrangement,
      rooms: rooms.map((r) => measure({ key: r.n, role: r.role, name: r.passage ? '' : r.role, passage: !!r.passage, raw: !!r.raw, niches: !!r.niches, hoist: r.hoist || null, shape: r.shape || null, cells: r.cells })),
    };
  });
}

const kept = new Map(); // the last few plans: painting redraws the same one
function planDelve(seed, p) {
  const { furnished, ...rest } = p, key = JSON.stringify([seed, rest]);
  const found = kept.get(key) || plan(seed, p);
  kept.delete(key);
  kept.set(key, found);
  if (kept.size > 6) kept.delete(kept.keys().next().value);
  return found;
}

/** Every level with the GM's painted cells laid over it, safe to change. */
function painted(map) {
  const p = delveParams(map.params);
  const floors = planDelve(map.seed, p).map((f, n) => {
    const own = { ...f, grid: f.grid.slice(), owner: f.owner.slice(), raw: f.raw.slice(), surface: new Map(f.surface), rooms: f.rooms.map((r) => ({ ...r })), stairs: f.stairs.map((q) => ({ ...q })) };
    const stored = n ? map.grids?.[n] : map.grid;
    if (stored) repaint(own, delveFromString(stored, f.cols, f.rows), p);
    return own;
  });
  return { p, floors };
}

/** Lay painted cells over a level. Rooms keep their use while any of them is
 *  left; a wall painted across one makes two, knocking out the wall between two
 *  makes one, and new space that is wider than a passage becomes a room. */
function repaint(f, grid, p) {
  const { cols, rows, owner, raw, surface } = f, was = f.grid, natural = isNatural(p);
  const walkable = (v) => open(v) && v !== DOOR, near = (i) => [i % cols ? i - 1 : -1, i % cols < cols - 1 ? i + 1 : -1, i - cols, i + cols].filter((j) => j >= 0 && j < grid.length);
  const parts = (cells) => {
    const inside = new Set(cells), out = [];
    for (const i of cells) { if (!inside.delete(i)) continue; const part = [i]; for (const c of part) for (const j of near(c)) if (inside.delete(j)) part.push(j); out.push(part); }
    return out.sort((a, b) => b.length - a.length);
  };
  const fresh = [], touched = new Set();
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === was[i]) continue;
    if (owner[i] >= 0) touched.add(owner[i]);
    if (surface.has(i) || grid[i] === WATER) { if (grid[i] === WATER) surface.set(i, surface.get(i) === 'canal' ? 'canal' : 'pool'); else surface.delete(i); }
    if (was[i] === SOLID || was[i] === SECRET || was[i] === DOOR) { if (walkable(grid[i]) || grid[i] === CHASM) { fresh.push(i); raw[i] = natural && near(i).some((j) => raw[j]) ? 1 : 0; } }
    if (!walkable(grid[i]) && grid[i] !== CHASM) owner[i] = -1;
  }
  const add = (cells, like) => { const id = f.rooms.length; f.rooms.push({ key: `new${cells[0]}`, role: like?.role || '', name: like?.name || '', passage: false, raw: !!raw[cells[0]], niches: false, hoist: null, shape: null }); for (const i of cells) owner[i] = id; return id; };
  // rooms cut in two
  const held = f.rooms.map(() => []);
  owner.forEach((o, i) => { if (o >= 0) held[o].push(i); });
  for (const id of touched) parts(held[id]).slice(1).forEach((part) => { if (part.length >= 4 && !f.rooms[id].passage) add(part, f.rooms[id]); else for (const i of part) owner[i] = -1; });
  // new space
  for (const part of parts(fresh)) {
    const mine = new Set(part), meets = new Map();
    for (const i of part) for (const j of near(i)) if (owner[j] >= 0 && !mine.has(j)) meets.set(owner[j], (meets.get(owner[j]) || 0) + 1);
    const wide = part.some((i) => mine.has(i + 1) && mine.has(i + cols) && mine.has(i + cols + 1) && i % cols < cols - 1);
    const sides = [...meets].filter(([o, n]) => n >= 3 && !f.rooms[o].passage).sort((a, b) => held[b[0]].length - held[a[0]].length || a[0] - b[0]);
    if (sides.length > 1) { // the wall between two rooms has gone
      const [[main], ...others] = sides, gone = new Set(others.map(([o]) => o));
      for (let i = 0; i < owner.length; i++) if (gone.has(owner[i])) owner[i] = main;
      for (const i of part) owner[i] = main;
      touched.add(main);
    } else if (meets.size && (sides.length || part.length < 4 || !wide)) {
      const [to, n] = [...meets].sort((a, b) => b[1] - a[1])[0];
      if (n >= 2 || part.length === 1 || f.rooms[to].passage) { if (wide || part.length <= n) { for (const i of part) owner[i] = to; touched.add(to); } }
    } else if (wide && part.length >= 6) add(part, null);
  }
  const cells = f.rooms.map(() => []);
  owner.forEach((o, i) => { if (o >= 0) cells[o].push([i % cols, (i / cols) | 0]); });
  const place = new Map();
  f.rooms = f.rooms.filter((r, k) => { if (!cells[k].length) return false; place.set(k, place.size); if (touched.has(k)) r.shape = null; r.cells = cells[k]; measure(r); return true; });
  for (let i = 0; i < owner.length; i++) owner[i] = place.get(owner[i]) ?? -1;
  f.grid = grid;
  // painted stairs: each run of cells is one flight, climbing as it did before
  const known = new Map(f.stairs.flatMap((q) => q.cells.map((i) => [i, q]))), seen = new Set();
  f.stairs = [];
  for (let i = 0; i < grid.length; i++) {
    if ((grid[i] !== UP && grid[i] !== DOWN) || seen.has(i)) continue;
    const list = [i], step = i % cols < cols - 1 && grid[i + 1] === grid[i] ? 1 : grid[i + cols] === grid[i] ? cols : 0;
    for (let j = i + step; step && grid[j] === grid[i] && !seen.has(j) && (step > 1 || j % cols); j += step) list.push(j);
    list.forEach((j) => seen.add(j));
    const like = known.get(i), up = grid[i] === UP;
    f.stairs.push({ cells: list, up, dir: like && like.up === up ? like.dir : step === 1 ? 1 : 0 });
  }
}

/** Where people come in on the first level: stairs up, or open ground at the
 *  edge of the map. */
function waysIn(f) {
  const { grid, cols, rows } = f, out = [];
  grid.forEach((v, i) => { const x = i % cols, y = (i / cols) | 0; if (v === UP || (open(v) && (!x || !y || x === cols - 1 || y === rows - 1))) out.push(i); });
  return out.length ? out : f.starts.filter((i) => open(grid[i]));
}

/** Per level, the cells only a secret door leads to. Walks the whole dungeon,
 *  stairs included, with the secret doors shut and then open. */
function secretCells(floors) {
  if (!floors.some((f) => f.grid.includes(SECRET))) return null;
  const tour = (secrets) => {
    const seen = floors.map((f) => new Uint8Array(f.grid.length)), queue = [], ok = (v) => open(v) || (secrets && v === SECRET);
    const visit = (n, i) => { if (!seen[n][i]) { seen[n][i] = 1; queue.push([n, i]); } };
    for (const i of waysIn(floors[0])) visit(0, i);
    while (queue.length) {
      const [n, i] = queue.pop(), { grid, cols } = floors[n], x = i % cols;
      for (const j of [x ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) if (j >= 0 && j < grid.length && ok(grid[j])) visit(n, j);
      if (grid[i] === DOWN && floors[n + 1]?.grid[i] === UP) visit(n + 1, i);
      if (grid[i] === UP && floors[n - 1]?.grid[i] === DOWN) visit(n - 1, i);
    }
    return seen;
  };
  const shut = tour(false), all = tour(true);
  const sets = floors.map((f, n) => new Set([...f.grid.keys()].filter((i) => open(f.grid[i]) && all[n][i] && !shut[n][i])));
  // a chasm in a hidden room is hidden with it
  floors.forEach((f, n) => { if (sets[n].size) f.grid.forEach((v, i) => { if (v === CHASM && f.owner[i] >= 0 && f.rooms[f.owner[i]].cells.some(([x, y]) => sets[n].has(y * f.cols + x))) sets[n].add(i); }); });
  return sets;
}

/** What players must not learn of, per level, or null when nothing is hidden. */
export function delveHidden(map) {
  const { floors } = painted(map), sets = secretCells(floors);
  if (!sets?.some((set) => set.size)) return null;
  return floors.map((f, n) => ({ all: sets[n].size > 0 && !f.grid.some((v, i) => open(v) && !sets[n].has(i)), cols: f.cols, rows: f.rows, cells: sets[n] }));
}

/** One level ready to draw. */
export function delveModel(map, level = 0) {
  const { p, floors } = painted(map), index = clamp(Math.round(level) || 0, 0, floors.length - 1), f = floors[index];
  const hidden = secretCells(floors)?.[index] || new Set();
  // number the rooms in the order you come to them, hidden ones last: a gap in
  // the numbers on a player's map would give one away
  const starts = index ? f.stairs.filter((q) => q.up).flatMap((q) => q.cells) : waysIn(f);
  const shut = walk(f, starts.length ? starts : f.starts), rooms = f.rooms.filter((r) => !r.passage);
  const order = new Map(rooms.map((r) => [r, (r.cells.every(([x, y]) => hidden.has(y * f.cols + x)) ? 1e6 : 0) + nearest(shut, f, r)]));
  rooms.sort((a, b) => order.get(a) - order.get(b) || a.y0 - b.y0 || a.x0 - b.x0).forEach((r, k) => { r.id = k + 1; });
  const base = `${map.seed}:delve:${p.style}:${index}`;
  const furniture = p.furnished ? furnishDelve(f, { p, rngFor: (room) => makeRng(`${base}:dress:${room.key}`) }) : [];
  if (p.furnished) furniture.push(...dressDelve(f, { p, seed: base, furniture }));
  return {
    plan: 'delve', level: index, style: p.style, state: p.state, cols: f.cols, rows: f.rows, grid: f.grid, owner: f.owner, raw: f.raw, surface: f.surface,
    rooms: f.rooms, stairs: f.stairs, rails: f.rails, entrance: index ? null : entranceOf(f, starts), furniture, hidden, arrangement: f.arrangement,
  };
}

/** The cell to mark as the way in, and which way it faces out of the map. */
function entranceOf(f, starts) {
  let first = f.starts.find((i) => starts.includes(i)) ?? starts[0];
  if (first === undefined) return null;
  // beside a canal the way in is the walk, not the water
  const away = (i) => Math.hypot(i % f.cols - first % f.cols, ((i / f.cols) | 0) - ((first / f.cols) | 0));
  if (f.grid[first] === WATER) first = starts.filter((i) => f.grid[i] === FLOOR && away(i) < 6).sort((a, b) => away(a) - away(b))[0] ?? first;
  const x = first % f.cols, y = (first / f.cols) | 0;
  return { x, y, side: f.grid[first] === UP ? -1 : y === 0 ? 0 : x === f.cols - 1 ? 1 : y === f.rows - 1 ? 2 : x === 0 ? 3 : -1 };
}

/** The level as players see it: secret doors and all they lead to are rock. */
export function delvePlayerView(m) {
  if (!m.hidden.size && !m.grid.includes(SECRET)) return m;
  const { cols, hidden } = m, grid = m.grid.slice(), owner = m.owner.slice(), surface = new Map(m.surface);
  for (let i = 0; i < grid.length; i++) if (hidden.has(i) || grid[i] === SECRET) { grid[i] = SOLID; owner[i] = -1; surface.delete(i); }
  const gone = (x, y) => grid[y * cols + x] === SOLID;
  return {
    ...m, grid, owner, surface, hidden: new Set(), stairs: m.stairs.filter((q) => !hidden.has(q.cells[0])),
    furniture: m.furniture.filter((q) => (q.inwall ? !hidden.has(q.by) : !gone(q.x, q.y))),
    rails: m.rails.map((way) => way.filter(([x, y]) => !gone(x, y))),
    rooms: m.rooms.map((r) => { const cells = r.cells.filter(([x, y]) => !gone(x, y)); return cells.length === r.cells.length ? r : cells.length ? measure({ ...r, cells, shape: null }) : { ...r, cells, name: '', shape: null }; }),
  };
}
