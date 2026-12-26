// Digging tools for the dungeon plans (dungeonplans.js): a grid of rock, rooms
// of many shapes, doors where they look right, and passages that find their own
// way between them. Pure, and every choice comes from the site's own rng.
//
// Cells are codes in `grid`; `owner` says which room a cell belongs to (-1 is a
// passage or rock) and `raw` marks natural rock, whose edges are drawn rough.

export const SOLID = 0, FLOOR = 1, DOOR = 2, DOWN = 3, UP = 4, SECRET = 5, WATER = 6, CHASM = 7;
export const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // north, east, south, west
export const back = (d) => (d + 2) % 4;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** Cells someone can stand in. */
export const open = (v) => v === FLOOR || v === DOOR || v === DOWN || v === UP || v === WATER;

export function newSite(cols, rows, rng) {
  const size = cols * rows;
  const s = {
    cols, rows, rng, rooms: [], links: [], rails: [], surface: new Map(),
    grid: new Uint8Array(size), owner: new Int16Array(size).fill(-1), raw: new Uint8Array(size),
  };
  s.i = (x, y) => y * cols + x;
  s.inside = (x, y, m = 1) => x >= m && y >= m && x < cols - m && y < rows - m;
  s.at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? SOLID : s.grid[y * cols + x]);
  s.own = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? -1 : s.owner[y * cols + x]);
  return s;
}

export function measure(r) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (const [x, y] of r.cells) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return Object.assign(r, { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
}

// ---------- rooms ----------

/** Which cells of a w × h box a shape fills. */
const SHAPES = {
  rect: () => true,
  cut: (x, y, { w, h, cut }) => Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) >= cut,
  round: (x, y, { w, h }) => ((x + 0.5 - w / 2) / (w / 2)) ** 2 + ((y + 0.5 - h / 2) / (h / 2)) ** 2 <= 1,
  cross: (x, y, { w, h, ax, ay }) => (x >= ax && x < w - ax) || (y >= ay && y < h - ay),
  // one quarter missing: side 0 north-west, 1 north-east, 2 south-east, 3 south-west
  ell: (x, y, { w, h, ax, ay, side }) => !((side === 1 || side === 2 ? x >= w - ax : x < ax) && (side >= 2 ? y >= h - ay : y < ay)),
  // one rounded end: side 0 north, 1 east, 2 south, 3 west
  apse(x, y, { w, h, side }) {
    const [u, v, W, L] = side % 2 ? [y, side === 3 ? x : w - 1 - x, h, w] : [x, side === 0 ? y : h - 1 - y, w, h];
    const r = Math.min(W / 2, L);
    return v + 0.5 >= r || ((u + 0.5 - W / 2) / (W / 2)) ** 2 + ((r - v - 0.5) / r) ** 2 <= 1;
  },
};

/** The true line of a curved room, which its squares only follow roughly: `has`
 *  tells what is inside it, `onto` moves a corner of the squares onto it (and
 *  says 1 where the wall turns sharply). */
const CURVES = {
  round({ x, y, w, h }) {
    const cx = x + w / 2, cy = y + h / 2, u = (px) => (px - cx) / (w / 2), v = (py) => (py - cy) / (h / 2);
    return {
      has: (px, py) => u(px) ** 2 + v(py) ** 2 <= 1,
      onto(px, py) { const k = Math.hypot(u(px), v(py)) || 1; return [cx + u(px) / k * w / 2, cy + v(py) / k * h / 2, 0]; },
    };
  },
  cut({ x, y, w, h, cut }) {
    const in2 = (px, py) => [Math.min(px - x, x + w - px), Math.min(py - y, y + h - py)];
    return {
      has(px, py) { const [a, b] = in2(px, py); return a >= 0 && b >= 0 && a + b >= cut; },
      onto(px, py) {
        const [a, b] = in2(px, py);
        if (a <= 0 || b <= 0) return [px, py, 1];
        const k = (a + b - cut) / 2;
        return [px + (px - x < w / 2 ? -k : k), py + (py - y < h / 2 ? -k : k), 1];
      },
    };
  },
  apse({ x, y, w, h, side }) {
    const flip = side === 1 || side === 2, turn = side % 2, W = turn ? h : w, L = turn ? w : h, r = Math.min(W / 2, L);
    const local = (px, py) => (turn ? [py - y, flip ? x + w - px : px - x] : [px - x, flip ? y + h - py : py - y]);
    const world = (a, b) => (turn ? [flip ? x + w - b : x + b, y + a] : [x + a, flip ? y + h - b : y + b]);
    return {
      has(px, py) { const [a, b] = local(px, py); return a >= 0 && a <= W && b <= L && (b >= r || ((a - W / 2) / (W / 2)) ** 2 + ((b - r) / r) ** 2 <= 1); },
      onto(px, py) {
        const [a, b] = local(px, py);
        if (b >= r) return [px, py, 1];
        const p = (a - W / 2) / (W / 2), q = (b - r) / r, k = Math.hypot(p, q) || 1;
        return [...world(W / 2 + p / k * W / 2, r + q / k * r), 0];
      },
    };
  },
};

export const curveOf = (shape) => (shape && CURVES[shape.kind] ? CURVES[shape.kind](shape) : null);

export function addRoom(s, cells, info = {}) {
  const n = s.rooms.length;
  for (const [x, y] of cells) { const i = s.i(x, y); s.grid[i] = FLOOR; s.owner[i] = n; s.raw[i] = info.raw ? 1 : 0; }
  const room = measure({ n, role: '', ...info, cells });
  s.rooms.push(room);
  return room;
}

export function shapedRoom(s, shape, info = {}) {
  const cells = [];
  for (let y = 0; y < shape.h; y++) for (let x = 0; x < shape.w; x++) if (SHAPES[shape.kind](x, y, shape)) cells.push([shape.x + x, shape.y + y]);
  return addRoom(s, cells, { ...info, shape });
}

/** A shape for a box: a plain rectangle unless the odds pick something that
 *  suits its size. */
export function pickShape(rng, x, y, w, h, odds = { cut: 0.15, round: 0.12, cross: 0.08, ell: 0.1 }) {
  const roll = rng(), low = Math.min(w, h), ratio = Math.max(w, h) / low;
  let sum = 0;
  for (const kind of Object.keys(odds)) {
    sum += odds[kind];
    if (roll >= sum) continue;
    if (low < 5) break;
    if (kind === 'cut') return { kind, x, y, w, h, cut: low >= 7 && rng.chance(0.6) ? 2 : 1 };
    if (kind === 'round' && ratio < 1.45) return { kind, x, y, w, h };
    if (kind === 'cross') return { kind, x, y, w, h, ax: Math.floor(w * 0.3), ay: Math.floor(h * 0.3) };
    if (kind === 'ell') return { kind, x, y, w, h, side: rng.int(0, 3), ax: Math.floor(w * 0.45), ay: Math.floor(h * 0.45) };
    break;
  }
  return { kind: 'rect', x, y, w, h };
}

/** Is a box untouched rock, `margin` cells of rock around it included? */
export function clear(s, x, y, w, h, margin = 1) {
  if (x < 1 || y < 1 || x + w > s.cols - 1 || y + h > s.rows - 1) return false;
  for (let yy = Math.max(0, y - margin); yy < Math.min(s.rows, y + h + margin); yy++) {
    for (let xx = Math.max(0, x - margin); xx < Math.min(s.cols, x + w + margin); xx++) if (s.grid[yy * s.cols + xx] !== SOLID) return false;
  }
  return true;
}

export const gap = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1) + Math.max(0, a.y0 - b.y1, b.y0 - a.y1);

/** Up to `n` more rooms wherever they fit best, close to what is there. */
export function moreRooms(s, n, { w: [w0, w1], h: [h0, h1], margin = 2, tries = 70, odds, near = null, ...info }) {
  const { rng, cols, rows } = s, made = [];
  let shrink = 0;
  for (let k = 0; k < n; k++) {
    let best = null;
    for (let t = 0; t < tries; t++) {
      const w = rng.int(w0, Math.max(w0, w1 - shrink)), h = rng.int(h0, Math.max(h0, h1 - shrink));
      if (w > cols - 2 || h > rows - 2) continue;
      const x = rng.int(1, cols - 1 - w), y = rng.int(1, rows - 1 - h);
      if (!clear(s, x, y, w, h, margin)) continue;
      const box = { x0: x, y0: y, x1: x + w - 1, y1: y + h - 1 };
      const close = Math.min(...(near || s.rooms).filter((r) => !r.gone).map((r) => gap(box, r)), 40);
      const score = w * h * 0.05 - close * 0.4 + rng() * 2;
      if (!best || score > best.score) best = { x, y, w, h, score };
    }
    if (!best) { shrink++; if (shrink > 4) break; k--; continue; }
    made.push(shapedRoom(s, pickShape(rng, best.x, best.y, best.w, best.h, odds), info));
  }
  return made;
}

// ---------- doors and passages ----------

/** Where a door could go: cells just outside a room, each { i, x, y, d, cost }
 *  with d pointing away from the room. The middle of a wall costs least. */
export function mouths(s, room) {
  const out = [];
  for (const [x, y] of room.cells) for (let d = 0; d < 4; d++) {
    if (!open(s.grid[s.i(x, y)])) continue; // nobody steps through a door into a chasm
    const mx = x + STEP[d][0], my = y + STEP[d][1];
    if (!s.inside(mx, my)) continue;
    const i = s.i(mx, my), v = s.grid[i];
    if (s.owner[i] >= 0 || (v !== SOLID && v !== DOOR && v !== FLOOR)) continue;
    let ok = true;
    for (let e = 0; e < 4 && ok; e++) {
      if (e === back(d)) continue;
      const o = s.own(mx + STEP[e][0], my + STEP[e][1]);
      if (o >= 0 && (e !== d || o === room.n)) ok = false; // alongside a room, or a room folding round on itself
    }
    if (!ok) continue;
    if (v !== SOLID) { out.push({ i, x: mx, y: my, d, cost: 0 }); continue; }
    const [px, py] = d % 2 ? [0, 1] : [1, 0];
    const half = Math.max(0.5, (d % 2 ? room.y1 - room.y0 + 1 : room.x1 - room.x0 + 1) / 2);
    const off = Math.abs(d % 2 ? my - room.cy : mx - room.cx) / half;
    let cost = 1 + off * (room.shape && room.shape.kind !== 'rect' ? 2.2 : 0.7);
    if (half > 1) for (const k of [-1, 1]) if (s.own(x + px * k, y + py * k) !== room.n) cost += 0.9;
    for (const k of [-1, 1]) if (s.at(mx + px * k, my + py * k) !== SOLID) cost += 2.5; // beside another door
    out.push({ i, x: mx, y: my, d, cost });
  }
  return out;
}

function heap() {
  const keys = [], values = [];
  const swap = (a, b) => { [keys[a], keys[b]] = [keys[b], keys[a]]; [values[a], values[b]] = [values[b], values[a]]; };
  return {
    get size() { return keys.length; },
    get least() { return keys[0]; },
    push(key, value) {
      let k = keys.push(key) - 1;
      values.push(value);
      while (k && keys[(k - 1) >> 1] > keys[k]) { swap(k, (k - 1) >> 1); k = (k - 1) >> 1; }
    },
    pop() {
      const top = values[0], key = keys.pop(), value = values.pop();
      if (keys.length) {
        keys[0] = key; values[0] = value;
        for (let k = 0; ;) {
          let c = 2 * k + 1;
          if (c >= keys.length) break;
          if (c + 1 < keys.length && keys[c + 1] < keys[c]) c++;
          if (keys[k] <= keys[c]) break;
          swap(k, c); k = c;
        }
      }
      return top;
    },
  };
}

/** The cheapest passage from room a to room b as cells, door to door, or null.
 *  It keeps a wall between itself and every other room, likes to join passages
 *  that are already there, and doesn't care for corners. */
export function findWay(s, a, b, { turn = 0.7, reuse = 0.35 } = {}) {
  const { cols, grid, owner } = s;
  const goals = new Map();
  for (const m of mouths(s, b)) if (!goals.has(m.i) || goals.get(m.i).cost > m.cost) goals.set(m.i, m);
  if (!goals.size) return null;
  const dist = new Float64Array(grid.length * 4).fill(Infinity), prev = new Int32Array(grid.length * 4).fill(-1);
  const queue = heap(), delta = [-cols, 1, cols, -1];
  let best = null;
  const finish = (cost, state) => { if (!best || cost < best.cost) best = { cost, state }; };
  for (const m of mouths(s, a)) {
    const state = m.i * 4 + m.d, goal = goals.get(m.i);
    if (goal && goal.d === back(m.d)) { if (m.cost + goal.cost < dist[state]) { dist[state] = m.cost + goal.cost; finish(m.cost + goal.cost, state); } continue; }
    if (m.cost < dist[state]) { dist[state] = m.cost; queue.push(m.cost, state); }
  }
  const beside = (j) => owner[j - 1] >= 0 || owner[j + 1] >= 0 || owner[j - cols] >= 0 || owner[j + cols] >= 0;
  while (queue.size && !(best && queue.least >= best.cost)) {
    const state = queue.pop(), i = state >> 2, d = state & 3, here = dist[state];
    for (let nd = 0; nd < 4; nd++) {
      if (nd === back(d)) continue;
      const j = i + delta[nd];
      if (!s.inside(j % cols, (j / cols) | 0)) continue;
      const goal = goals.get(j), v = grid[j], bend = nd === d ? 0 : turn;
      if (goal && goal.d === back(nd)) {
        const next = j * 4 + nd, cost = here + bend + (v === SOLID ? 1 : reuse);
        if (cost < dist[next]) { dist[next] = cost; prev[next] = state; }
        finish(cost + goal.cost, next);
        continue;
      }
      if (owner[j] >= 0 || (v !== SOLID && v !== FLOOR) || (v === SOLID && beside(j))) continue;
      let cost = here + bend + (v === FLOOR ? reuse : 1);
      if (v === SOLID) for (const e of [(nd + 1) % 4, (nd + 3) % 4]) if (grid[j + delta[e]] === FLOOR) cost += 1.2; // don't run alongside
      const next = j * 4 + nd;
      if (cost < dist[next]) { dist[next] = cost; prev[next] = state; queue.push(cost, next); }
    }
  }
  if (!best) return null;
  const path = [];
  for (let state = best.state; state >= 0; state = prev[state]) path.push(state >> 2);
  return path.reverse();
}

/** Dig a passage found by findWay, with doors where it meets rooms. */
export function dig(s, a, b, path, doors = 0.8) {
  const last = path.length - 1;
  path.forEach((i, k) => {
    if (s.grid[i] !== SOLID) return;
    const end = k === 0 ? a : k === last ? b : null, other = k === 0 ? b : a;
    const single = last === 0, odds = a.passage && b.passage ? 0 : Math.min(end?.doors ?? doors, single ? other.doors ?? doors : 1);
    const already = k === last && last === 1 && s.grid[path[0]] === DOOR; // two doors back to back look odd
    s.grid[i] = end && !already && s.rng.chance(odds) ? DOOR : FLOOR;
  });
  s.links.push([a.n, b.n]);
}

export const live = (s) => s.rooms.filter((r) => !r.gone);

/** Rooms grouped by whether you can already walk between them. */
export function groups(s) {
  const home = new Map(live(s).map((r) => [r.n, r.n]));
  const find = (n) => { while (home.get(n) !== n) n = home.get(n); return n; };
  for (const [a, b] of s.links) if (home.has(a) && home.has(b)) home.set(find(a), find(b));
  const out = new Map();
  for (const r of live(s)) { const g = find(r.n); if (!out.has(g)) out.set(g, []); out.get(g).push(r); }
  return [...out.values()];
}

/** How many doors apart two rooms are. */
export function hops(s, from) {
  const next = new Map(live(s).map((r) => [r.n, []]));
  for (const [a, b] of s.links) { next.get(a)?.push(b); next.get(b)?.push(a); }
  const far = new Map([[from.n, 0]]), queue = [from.n];
  for (const n of queue) for (const m of next.get(n) || []) if (!far.has(m) && next.has(m)) { far.set(m, far.get(n) + 1); queue.push(m); }
  return far;
}

/** Fill a room back in, with any door that now leads nowhere. */
export function fillIn(s, room) {
  for (const [x, y] of room.cells) { const i = s.i(x, y); s.grid[i] = SOLID; s.owner[i] = -1; s.raw[i] = 0; s.surface.delete(i); }
  room.gone = true;
  s.links = s.links.filter(([a, b]) => a !== room.n && b !== room.n);
}

/** Join every room to the rest by the shortest sensible passages, then add
 *  `loops` (0 to 1) more so there is a second way round. */
export function connectAll(s, loops = 0.25, opts = {}) {
  // nobody walks through one cell to reach the next room
  const cell = (r) => r.role === 'Cell';
  const wanting = (a, b) => gap(a, b) + (a.passage || b.passage ? 0 : 1.5 + Math.hypot(a.cx - b.cx, a.cy - b.cy) * 0.2) + (cell(a) || cell(b) ? 30 : 0);
  for (let guard = 0; guard < 200; guard++) {
    const parts = groups(s);
    if (parts.length < 2) break;
    const main = parts.reduce((a, b) => (b.length > a.length ? b : a));
    const pairs = [];
    for (const part of parts) if (part !== main) for (const b of part) for (const a of main) pairs.push({ a, b, d: wanting(a, b), part });
    pairs.sort((p, q) => p.d - q.d);
    let way = null;
    for (const p of pairs.slice(0, 8)) { const path = findWay(s, p.a, p.b, opts); if (path) { way = { ...p, path }; break; } }
    if (way) dig(s, way.a, way.b, way.path, opts.doors);
    else for (const r of pairs[0].part) fillIn(s, r);
  }
  const rooms = live(s), linked = (a, b) => s.links.some(([p, q]) => (p === a.n && q === b.n) || (p === b.n && q === a.n));
  const pairs = [];
  rooms.forEach((a, k) => rooms.slice(k + 1).forEach((b) => { const d = wanting(a, b); if (d < 14 && !linked(a, b)) pairs.push({ a, b, d: d * s.rng.range(0.7, 1.5) }); }));
  let left = Math.round(loops * rooms.length * 0.9);
  for (const { a, b } of pairs.sort((p, q) => p.d - q.d)) {
    if (!left) break;
    if ((hops(s, a).get(b.n) ?? 9) < 3) continue;
    const path = findWay(s, a, b, opts);
    if (path && path.length < 26) { dig(s, a, b, path, opts.doors); left--; }
  }
}

// ---------- natural rock ----------

/** Smooth noise, 0 to 1, with features about `size` cells across. */
export function rockNoise(rng, cols, rows, size = 4) {
  const w = Math.ceil(cols / size) + 2, h = Math.ceil(rows / size) + 2;
  const points = Array.from({ length: w * h }, () => rng());
  const ease = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = x / size, gy = y / size, x0 = Math.floor(gx), y0 = Math.floor(gy), tx = ease(gx - x0), ty = ease(gy - y0);
    const p = (a, b) => points[Math.min(h - 1, b) * w + Math.min(w - 1, a)];
    return (p(x0, y0) * (1 - tx) + p(x0 + 1, y0) * tx) * (1 - ty) + (p(x0, y0 + 1) * (1 - tx) + p(x0 + 1, y0 + 1) * tx) * ty;
  };
}

/** The largest joined piece of some cells (as indexes). */
export function largest(cells, cols) {
  let best = [];
  const left = new Set(cells);
  for (const i of cells) {
    if (!left.delete(i)) continue;
    const part = [i];
    for (const j of part) for (const k of [j - 1, j + 1, j - cols, j + cols]) if (left.delete(k)) part.push(k);
    if (part.length > best.length) best = part;
  }
  return best;
}

/** The cells of a rough oval, a wall away from every room already dug. */
export function blobCells(s, cx, cy, rx, ry, tilt = 0) {
  const { rng, cols, rows } = s;
  const waves = [[2, 0.12], [3, 0.12], [5, 0.07]].map(([k, a]) => [k, a * rng.range(0.4, 1.2), rng.range(0, 6.28)]);
  const c = Math.cos(tilt), n = Math.sin(tilt), reach = Math.ceil(Math.max(rx, ry) * 1.4) + 1;
  const got = [];
  for (let y = Math.max(1, Math.floor(cy - reach)); y <= Math.min(rows - 2, cy + reach); y++) {
    for (let x = Math.max(1, Math.floor(cx - reach)); x <= Math.min(cols - 2, cx + reach); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = (dx * c + dy * n) / rx, v = (dy * c - dx * n) / ry;
      const ang = Math.atan2(v, u);
      if (Math.hypot(u, v) > 1 + waves.reduce((sum, [k, a, t]) => sum + a * Math.sin(k * ang + t), 0)) continue;
      let near = false;
      for (let q = -1; q <= 1 && !near; q++) for (let p = -1; p <= 1; p++) if (s.at(x + p, y + q) !== SOLID) { near = true; break; }
      if (!near) got.push(y * cols + x);
    }
  }
  return largest(got, cols).map((i) => [i % cols, (i / cols) | 0]);
}

/** Dig a winding tunnel between two sets of cells, going wherever the rock is
 *  soft. Returns its cells. */
export function burrow(s, from, to, { noise, wander = 2.2, width = 1, code = FLOOR, stay = 1, avoid = null } = {}) {
  const { cols, grid } = s, goals = new Set(to);
  const dist = new Float64Array(grid.length).fill(Infinity), prev = new Int32Array(grid.length).fill(-1), queue = heap();
  for (const i of from) { dist[i] = 0; queue.push(0, i); }
  let end = -1;
  while (queue.size) {
    const i = queue.pop();
    if (goals.has(i)) { end = i; break; }
    const x = i % cols, y = (i / cols) | 0;
    for (const [dx, dy] of STEP) {
      const nx = x + dx, ny = y + dy;
      if (!s.inside(nx, ny, stay)) continue;
      const j = ny * cols + nx;
      const cost = dist[i] + (avoid?.(j) ?? 0) + (grid[j] === SOLID ? 1 + wander * (noise ? noise(nx, ny) : 0) : 0.45);
      if (cost < dist[j]) { dist[j] = cost; prev[j] = i; queue.push(cost, j); }
    }
  }
  if (end < 0) return null;
  const path = [];
  for (let i = end; i >= 0; i = prev[i]) path.push(i);
  path.reverse();
  const cells = new Set();
  path.forEach((i, k) => {
    cells.add(i);
    const next = path[Math.min(k + 1, path.length - 1)], along = Math.abs(next - i) === cols ? 1 : 0;
    // widen to one side, then the other
    for (let w = 1; w < width; w++) { const o = (w % 2 ? 1 : -1) * Math.ceil(w / 2), j = along ? i + o : i + o * cols; if (s.inside(j % cols, (j / cols) | 0)) cells.add(j); }
  });
  for (const i of cells) if (grid[i] === SOLID || (code !== FLOOR && grid[i] === FLOOR)) { if (grid[i] === SOLID) s.raw[i] = 1; grid[i] = code; }
  return path;
}

export const cellsOf = (s, room) => room.cells.map(([x, y]) => s.i(x, y));

/** Open cells in joined pieces, the largest first. */
export function pieces(s) {
  const seen = new Uint8Array(s.grid.length), out = [];
  for (let i = 0; i < s.grid.length; i++) {
    if (seen[i] || !open(s.grid[i])) continue;
    const part = [];
    flood(s.grid, s.cols, [i]).forEach((v, j) => { if (v) { seen[j] = 1; part.push(j); } });
    out.push(part);
  }
  return out.sort((a, b) => b.length - a.length);
}

/** Join `room` to the nearest of `others`: a tunnel through natural rock, or a
 *  passage with doors. */
export function join(s, room, others, { natural, noise, doors = 0.8 } = {}) {
  for (const r of [...others].sort((a, b) => gap(room, a) - gap(room, b)).slice(0, 8)) {
    if (natural) {
      const shy = new Set(live(s).filter((q) => q.vault).flatMap((q) => cellsOf(s, q)));
      const avoid = (j) => (s.grid[j] === SECRET || s.grid[j] === CHASM || shy.has(j) || STEP.some(([dx, dy]) => shy.has(j + dx + dy * s.cols)) ? 999 : 0);
      if (burrow(s, cellsOf(s, room), cellsOf(s, r).filter((i) => open(s.grid[i])), { noise, avoid })) { s.links.push([room.n, r.n]); return true; }
    } else {
      const path = findWay(s, room, r);
      if (path) { dig(s, room, r, path, doors); return true; }
    }
  }
  return false;
}

/** Every cell you can walk to from `start`. `bar` can close some cells. */
export function flood(grid, cols, start, bar = () => false) {
  const seen = new Uint8Array(grid.length), queue = [];
  for (const i of start) if (i >= 0 && !seen[i] && open(grid[i]) && !bar(i)) { seen[i] = 1; queue.push(i); }
  for (const i of queue) {
    const x = i % cols;
    for (const j of [x ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols]) if (j >= 0 && j < grid.length && !seen[j] && open(grid[j]) && !bar(j)) { seen[j] = 1; queue.push(j); }
  }
  return seen;
}
