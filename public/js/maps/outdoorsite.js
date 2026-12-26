// The board an outdoor encounter map is laid out on: what each square can be,
// and the tools outdoorscenes.js draws a place with (roads and rivers along a
// curve, woods, houses, walls, props). Pure, and every choice comes from the
// board's own rng.

import { rockNoise, largest, clamp, STEP } from './dungeonsite.js';
import { placedPiece } from './pieces.js';

export const GROUND = 0, TREES = 1, ROCK = 2, SHALLOW = 3, DEEP = 4, ROAD = 5, PAVED = 6, WALL = 7, BUILDING = 8, ROUGH = 9, FIELD = 10, HIGH = 11;
/** Nothing walks through these, or sees past them. */
export const solid = (v) => v === ROCK || v === WALL || v === BUILDING;
export const walkable = (v) => v >= 0 && !solid(v) && v !== DEEP;
export const wet = (v) => v === SHALLOW || v === DEEP;
const STANDS = [GROUND, ROAD, PAVED, ROUGH, FIELD, HIGH]; // where props can stand

export function newBoard(cols, rows, rng, p) {
  const size = cols * rows;
  const s = {
    cols, rows, rng, p, grid: new Uint8Array(size), busy: new Uint8Array(size), high: new Uint8Array(size), surface: new Map(),
    furniture: [], lines: [], ways: [], roofs: [], spots: [], road: 'track', paved: 'flags', noise: rockNoise(rng, cols, rows, 5), fine: rockNoise(rng, cols, rows, 2.4),
  };
  s.i = (x, y) => y * cols + x;
  s.inside = (x, y, m = 0) => x >= m && y >= m && x < cols - m && y < rows - m;
  s.at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? -1 : s.grid[y * cols + x]);
  return s;
}

// ---------- shapes ----------

/** The squares whose centers pass a test. */
export function cellsWhere(s, test) {
  const out = [];
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) if (test(x + 0.5, y + 0.5, y * s.cols + x)) out.push(y * s.cols + x);
  return out;
}

/** A rough oval. `uneven` is how far its edge wanders, as a share of its size. */
export function oval(s, cx, cy, rx, ry, uneven = 0.16) {
  const waves = [[2, 0.9], [3, 0.8], [5, 0.5]].map(([k, a]) => [k, a * uneven * s.rng.range(0.4, 1), s.rng.range(0, 6.28)]);
  return cellsWhere(s, (x, y) => {
    const u = (x - cx) / rx, v = (y - cy) / ry, a = Math.atan2(v, u);
    return Math.hypot(u, v) <= 1 + waves.reduce((sum, [k, m, t]) => sum + m * Math.sin(k * a + t), 0);
  });
}

export const box = (s, x, y, w, h) => cellsWhere(s, (px, py) => px > x && px < x + w && py > y && py < y + h);

/** A smooth line through some points, as many short steps. */
export function curve(points) {
  const out = [], n = points.length, at = (i) => points[clamp(i, 0, n - 1)];
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], steps = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * 3));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, q = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([q(0), q(1)]);
    }
  }
  out.push(points[n - 1]);
  return out;
}

/** How far every square is from a line. */
export function reach(s, line) {
  const far = new Float32Array(s.grid.length);
  for (let y = 0; y < s.rows; y++) for (let x = 0; x < s.cols; x++) {
    let best = Infinity;
    for (const [px, py] of line) { const d = (px - x - 0.5) ** 2 + (py - y - 0.5) ** 2; if (d < best) best = d; }
    far[y * s.cols + x] = Math.sqrt(best);
  }
  return far;
}

/** The squares within half of `width` of a line, a little uneven. */
export const along = (s, far, width, uneven = 0.5) => cellsWhere(s, (x, y, i) => far[i] <= width / 2 + (s.fine(x, y) - 0.5) * uneven);

/** Paint squares. `over` limits what they may replace. */
export function lay(s, cells, code, { over = null, surface = null } = {}) {
  for (const i of cells) {
    if (over && !over.includes(s.grid[i])) continue;
    s.grid[i] = code;
    if (surface) s.surface.set(i, surface); else s.surface.delete(i);
  }
  return cells;
}

/** Higher ground: open where nothing else stands, and remembered under trees
 *  and roads so the ledge runs on past them. */
export function raise(s, cells) {
  for (const i of cells) { s.high[i] = 1; if (s.grid[i] === GROUND || s.grid[i] === ROUGH) s.grid[i] = HIGH; }
}

// ---------- roads and water ----------
// Bridges are paved squares whose surface is 'bridge-x' (walked east and west)
// or 'bridge-y'.

/** Where a way crosses water it runs straight for a while, so that its bridge
 *  can be a straight deck. Moves the line's own points; returns the decks. */
function decksFor(s, line, width) {
  const decks = [], n = Math.max(1, Math.round(width)), over = ([x, y]) => wet(s.at(Math.floor(x), Math.floor(y)));
  for (let k = 0; k < line.length; k++) {
    if (!over(line[k])) continue;
    let e = k;
    while (e + 1 < line.length && over(line[e + 1])) e++;
    const flat = Math.abs(line[e][0] - line[k][0]) >= Math.abs(line[e][1] - line[k][1]), p = flat ? 1 : 0, q = 1 - p;
    let mid = 0;
    for (let i = k; i <= e; i++) mid += line[i][p] / (e - k + 1);
    mid = n % 2 ? Math.floor(mid) + 0.5 : Math.round(mid);
    let lo = Math.floor(Math.min(line[k][q], line[e][q])), hi = Math.floor(Math.max(line[k][q], line[e][q]));
    const first = Math.round(mid - n / 2), across = (at) => Array.from({ length: n }, (_, j) => (flat ? s.at(at, first + j) : s.at(first + j, at))).some(wet);
    for (let t = 0; t < 8 && across(lo - 1); t++) lo--;
    for (let t = 0; t < 8 && across(hi + 1); t++) hi++;
    while (lo < hi && !across(lo)) lo++;
    while (hi > lo && !across(hi)) hi--;
    for (let i = 0; i < line.length; i++) { const t = clamp(1 - (i < k ? k - i : i > e ? i - e : 0) / 12, 0, 1); line[i][p] += (mid - line[i][p]) * t * t * (3 - 2 * t); }
    decks.push(flat ? { x: lo, y: first, w: hi - lo + 1, h: n, dir: 'x' } : { x: first, y: lo, w: n, h: hi - lo + 1, dir: 'y' });
    k = e;
  }
  return decks;
}

/** A road or trail. It bridges any water it meets, or with `wade` makes a
 *  ford there. */
export function road(s, points, width, { surface = null, uneven = 0.3, wade = false, over = [GROUND, HIGH, ROUGH, TREES, FIELD, ROCK] } = {}) {
  const line = curve(points).map((p) => [...p]), decks = wade ? [] : decksFor(s, line, width), far = reach(s, line), cells = new Set(along(s, far, width, uneven));
  // no gaps where a narrow way runs slantwise, no stray squares at its edge
  let last = null;
  const core = new Set(), add = (x, y) => { if (s.inside(x, y)) core.add(s.i(x, y)); };
  for (const [px, py] of line) { const x = Math.floor(px), y = Math.floor(py); if (last && x !== last[0] && y !== last[1]) add(x, last[1]); add(x, y); last = [x, y]; }
  const n = (i) => beside(i, s.cols, s.rows).filter((j) => cells.has(j) || core.has(j)).length;
  for (const i of [...cells]) if (n(i) < 2 && i % s.cols && i % s.cols < s.cols - 1 && i >= s.cols && i < s.grid.length - s.cols) cells.delete(i);
  for (const i of core) cells.add(i);
  for (let i = 0; i < s.grid.length; i++) if (!cells.has(i) && n(i) > 2) cells.add(i);
  if (!surface) s.ways.push({ line, width });
  for (const i of cells) {
    if (wet(s.grid[i])) { if (wade) s.grid[i] = SHALLOW; } else if (over.includes(s.grid[i])) { s.grid[i] = ROAD; if (surface) s.surface.set(i, surface); else s.surface.delete(i); }
  }
  for (const d of decks) lay(s, box(s, d.x, d.y, d.w, d.h), PAVED, { over: [GROUND, HIGH, ROUGH, TREES, FIELD, ROAD, SHALLOW, DEEP], surface: `bridge-${d.dir}` });
  return { line, far, cells: [...cells], decks };
}

/** A river: shallow at the banks, deep in the middle unless it is narrow. */
export function river(s, points, width, { deep = 2.8, uneven = 1.1 } = {}) {
  const line = curve(points), far = reach(s, line);
  const cells = along(s, far, width, uneven);
  lay(s, cells, SHALLOW);
  if (width > deep + 1) lay(s, cells.filter((i) => far[i] < width / 2 - deep / 2 + (s.fine(i % s.cols, (i / s.cols) | 0) - 0.5) * 0.6), DEEP);
  return { line, far, cells };
}

// ---------- growing things ----------

/** Woods. `amount` 0 to 1; `lean(x, y, i)` makes a square likelier (above 0) or
 *  less likely to hold a tree, and anything below -2 never does. */
export function plant(s, amount, lean = () => 0, over = [GROUND, HIGH]) {
  const { grid, cols, rows, noise, rng } = s, start = grid.slice();
  for (let i = 0; i < grid.length; i++) {
    const x = i % cols, y = (i / cols) | 0, roll = rng();
    if (!over.includes(start[i]) || s.busy[i]) continue;
    const pull = lean(x + 0.5, y + 0.5, i);
    if (pull < -2) continue;
    // single trees should not grow on a road's shoulder or against a wall
    if (STEP.some(([dx, dy]) => { const v = s.at(x + dx, y + dy); return v === ROAD || v === PAVED || solid(v); }) && roll > 0.12 + amount * 0.25) continue;
    if (noise(x, y) * 0.62 + roll * 0.38 + pull * 0.45 > 1.02 - amount * 0.86) grid[i] = TREES;
  }
}

/** Undergrowth where the woods meet open ground, and a few patches elsewhere. */
export function brush(s, amount, over = [GROUND, HIGH]) {
  const edge = (x, y) => STEP.some(([dx, dy]) => s.at(x + dx, y + dy) === TREES);
  for (let i = 0; i < s.grid.length; i++) {
    const x = i % s.cols, y = (i / s.cols) | 0, roll = s.rng();
    if (!over.includes(s.grid[i]) || s.busy[i]) continue;
    if (roll < (edge(x, y) ? amount : amount * 0.12) * (0.5 + s.fine(x, y))) s.grid[i] = ROUGH;
  }
}

// ---------- things that stand somewhere ----------

export function sizeOf(kind, rot = 0, w = 0, d = 0) {
  const known = placedPiece(`piece:${kind}`);
  const W = w || known?.w || 1, D = d || known?.d || 1;
  return { w: W, d: D, bw: rot % 2 ? D : W, bh: rot % 2 ? W : D };
}

export function free(s, x, y, w, h, on = STANDS, margin = 0) {
  for (let b = y - margin; b < y + h + margin; b++) for (let a = x - margin; a < x + w + margin; a++) {
    const own = a >= x && a < x + w && b >= y && b < y + h, v = s.at(a, b);
    if (v < 0) { if (own) return false; continue; }
    if (s.busy[b * s.cols + a] || (own && !on.includes(v))) return false;
  }
  return true;
}
export const hold = (s, x, y, w, h) => { for (let b = Math.max(0, y); b < Math.min(s.rows, y + h); b++) for (let a = Math.max(0, x); a < Math.min(s.cols, x + w); a++) s.busy[b * s.cols + a] = 1; };

/** Stand a prop with its top-left square at (x, y), if there is room. */
export function put(s, kind, x, y, rot = 0, { on, margin = 0, w, d, ...more } = {}) {
  const q = sizeOf(kind, rot, w, d);
  x = Math.round(x); y = Math.round(y);
  if (!free(s, x, y, q.bw, q.bh, on, margin)) return null;
  hold(s, x, y, q.bw, q.bh);
  const piece = { kind, x, y, w: q.w, d: q.d, rot, tone: s.rng.int(0, 2), ...more };
  s.furniture.push(piece);
  return piece;
}

/** The nearest place to (x, y) a prop fits, within `far` squares. */
export function putNear(s, kind, x, y, { far = 4, rots = [0], ...opts } = {}) {
  const spots = [];
  for (let b = Math.floor(y - far); b <= y + far; b++) for (let a = Math.floor(x - far); a <= x + far; a++) spots.push([a, b, Math.hypot(a + 0.5 - x, b + 0.5 - y) + s.rng() * 0.6]);
  for (const [a, b] of spots.sort((p, q) => p[2] - q[2])) { const got = put(s, kind, a, b, s.rng.pick(rots), opts); if (got) return got; }
  return null;
}

/** Up to `n` props wherever `where(x, y, i)` likes, best first. */
export function scatter(s, kind, n, where = () => 1, { rots = [0], tries = 26, ...opts } = {}) {
  const made = [], kinds = [kind].flat();
  for (let k = 0; k < n; k++) for (let t = 0; t < tries; t++) {
    const x = s.rng.int(0, s.cols - 1), y = s.rng.int(0, s.rows - 1);
    if (where(x + 0.5, y + 0.5, y * s.cols + x) <= s.rng()) continue;
    const got = put(s, s.rng.pick(kinds), x, y, s.rng.pick(rots), opts);
    if (got) { made.push(got); break; }
  }
  return made;
}

/** A row of the same prop from one point to another, turned to run along it. */
export function rowOf(s, kind, from, to, step, rot, opts = {}) {
  const n = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / step)), made = [];
  for (let k = 0; k <= n; k++) { const got = put(s, kind, from[0] + (to[0] - from[0]) * k / n, from[1] + (to[1] - from[1]) * k / n, rot, opts); if (got) made.push(got); }
  return made;
}

// ---------- buildings, walls and fences ----------

/** A building seen from above. It may run off the page. `door` is the side its
 *  door is on (0 north, 1 east, 2 south, 3 west), or -1 for none in sight. */
export function house(s, x, y, w, h, { roof = 'tile', door = 2, ridge = null, chimney = true, name = '', ...more } = {}) {
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(s.cols, x + w), y1 = Math.min(s.rows, y + h);
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  for (let b = y0; b < y1; b++) for (let a = x0; a < x1; a++) { const i = s.i(a, b); s.grid[i] = BUILDING; s.surface.delete(i); s.high[i] = 0; s.busy[i] = 1; }
  let way = null;
  if (door >= 0) {
    const flat = door % 2 === 0, lo = flat ? x0 + 1 : y0 + 1, hi = (flat ? x1 : y1) - 2, at = hi >= lo ? s.rng.int(lo, hi) : lo - 1;
    const [dx, dy] = door === 0 ? [at, y - 1] : door === 2 ? [at, y + h] : door === 1 ? [x + w, at] : [x - 1, at]; // the step outside
    if (s.inside(dx, dy)) { way = [dx, dy, door]; s.busy[s.i(dx, dy)] = 1; if ([TREES, ROCK, ROUGH].includes(s.at(dx, dy))) s.grid[s.i(dx, dy)] = GROUND; }
  }
  const made = { x, y, w, h, roof, ridge: ridge || (w >= h ? 'x' : 'y'), door: way, chimney: chimney && s.rng.chance(0.7), tone: s.rng.int(0, 3), name, ...more };
  s.roofs.push(made);
  return made;
}

/** A door that came to open onto another house moves along its wall, or to
 *  another side; a house with no free side has none. */
export function settleDoors(s) {
  const clear = ([x, y]) => s.inside(x, y) && walkable(s.at(x, y));
  for (const b of s.roofs) {
    if (!b.door || clear(b.door)) continue;
    const [x, y, side] = b.door, steps = [];
    for (let k = 0; k < b.w; k++) steps.push([b.x + k, b.y - 1, 0], [b.x + k, b.y + b.h, 2]);
    for (let k = 0; k < b.h; k++) steps.push([b.x + b.w, b.y + k, 1], [b.x - 1, b.y + k, 3]);
    const far = (d) => Math.hypot(d[0] - x, d[1] - y) + (d[2] === side ? 0 : 50);
    b.door = steps.filter(clear).sort((p, q) => far(p) - far(q))[0] || null;
  }
}

/** Walls round a box, with gaps where they have fallen: `ruin` is the share
 *  that has. `ways` lists squares to keep open. */
export function walls(s, x, y, w, h, { ruin = 0, ways = [], over = null } = {}) {
  const open = new Set(ways.map(([a, b]) => s.i(a, b))), noise = s.fine, made = [];
  for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) {
    if (a > x && a < x + w - 1 && b > y && b < y + h - 1) continue;
    if (!s.inside(a, b) || open.has(s.i(a, b)) || (over && !over.includes(s.at(a, b)))) continue;
    const corner = (a === x || a === x + w - 1) && (b === y || b === y + h - 1);
    if (noise(a * 1.7, b * 1.7) * 0.6 + s.rng() * 0.4 < ruin * (corner ? 0.55 : 1)) { if (s.rng.chance(0.45)) s.grid[s.i(a, b)] = ROUGH; continue; }
    s.grid[s.i(a, b)] = WALL; s.surface.delete(s.i(a, b)); s.busy[s.i(a, b)] = 1; made.push([a, b]);
  }
  return made;
}

/** A fence, hedge or rail along the lines between squares: `pts` are corners. */
export const fence = (s, pts, kind = 'fence') => s.lines.push({ kind, pts });

/** A fence round a box of squares, open where `gaps` name an edge square. */
export function fenceRound(s, x, y, w, h, { kind = 'fence', gaps = [] } = {}) {
  const gap = (a, b, side) => gaps.some(([gx, gy, gs]) => gs === side && (side % 2 ? gy === b : gx === a));
  const run = (steps) => { let part = []; for (const [p, q, open] of steps) { if (open) { if (part.length > 1) fence(s, part, kind); part = []; continue; } if (!part.length) part.push(p); part.push(q); } if (part.length > 1) fence(s, part, kind); };
  const across = Array.from({ length: w }, (_, k) => x + k), down = Array.from({ length: h }, (_, k) => y + k);
  run(across.map((a) => [[a, y], [a + 1, y], gap(a, y, 0)]));
  run(down.map((b) => [[x + w, b], [x + w, b + 1], gap(x, b, 1)]));
  run(across.map((a) => [[a, y + h], [a + 1, y + h], gap(a, y, 2)]));
  run(down.map((b) => [[x, b], [x, b + 1], gap(x, b, 3)]));
}

// ---------- places with a name ----------

/** Name a spot. '@' in a name becomes the side of the map it is on. */
export function spot(s, name, x, y, r = 2.2) {
  s.spots.push({ name, x: clamp(x, 0.5, s.cols - 0.5), y: clamp(y, 0.5, s.rows - 0.5), r });
}

/** Name a prop where it ended up; no room for it, no name. */
export function named(s, q, name, r) {
  if (q) { const { bw, bh } = sizeOf(q.kind, q.rot, q.w, q.d); spot(s, name, q.x + bw / 2, q.y + bh / 2, r); }
  return q;
}

/** Clear a way to anything that ended up cut off: ledges and rock give way to
 *  rough ground, deep water to a ford. */
export function openWays(s) {
  const { grid, cols, rows } = s;
  const goals = [...s.spots.filter((q) => s.at(Math.floor(q.x), Math.floor(q.y)) !== BUILDING).map((q) => nearestOpen(s, q.x, q.y)), ...s.roofs.filter((r) => r.door).map((r) => s.i(r.door[0], r.door[1]))].filter((i) => i >= 0);
  if (goals.length < 2) return;
  for (let guard = 0; guard < 12; guard++) {
    const seen = new Uint8Array(grid.length), queue = [goals[0]];
    seen[goals[0]] = 1;
    for (const i of queue) for (const j of beside(i, cols, rows)) if (!seen[j] && walkable(grid[j])) { seen[j] = 1; queue.push(j); }
    const lost = goals.find((i) => !seen[i]);
    if (lost === undefined) return;
    // the cheapest way back, straight through whatever is in between
    const cost = new Float32Array(grid.length).fill(Infinity), prev = new Int32Array(grid.length).fill(-1), left = [[0, lost]];
    cost[lost] = 0;
    let end = -1;
    while (left.length) {
      let k = 0;
      for (let q = 1; q < left.length; q++) if (left[q][0] < left[k][0]) k = q;
      const [d, i] = left.splice(k, 1)[0];
      if (d > cost[i]) continue;
      if (seen[i]) { end = i; break; }
      for (const j of beside(i, cols, rows)) { const v = grid[j], step = v === BUILDING ? 400 : v === WALL ? 14 : v === ROCK ? 6 : v === DEEP ? 5 : 1; if (d + step < cost[j]) { cost[j] = d + step; prev[j] = i; left.push([cost[j], j]); } }
    }
    if (end < 0) return;
    for (let i = end; i >= 0; i = prev[i]) if (!walkable(grid[i]) && grid[i] !== BUILDING) { grid[i] = grid[i] === DEEP ? SHALLOW : ROUGH; s.surface.delete(i); }
  }
}
export const beside = (i, cols, rows) => [i % cols ? i - 1 : -1, i % cols < cols - 1 ? i + 1 : -1, i - cols, i + cols].filter((j) => j >= 0 && j < cols * rows);

/** The square nearest a point where someone can stand. */
export function nearestOpen(s, x, y) {
  let best = -1, dist = Infinity;
  for (let i = 0; i < s.grid.length; i++) { if (!walkable(s.grid[i])) continue; const d = Math.hypot(i % s.cols + 0.5 - x, ((i / s.cols) | 0) + 0.5 - y); if (d < dist) { dist = d; best = i; } }
  return best;
}

/** The biggest open patch of some squares, handy for finding room. */
export const patch = (s, cells) => largest(cells, s.cols);
