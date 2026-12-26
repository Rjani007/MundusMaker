// How each kind of dungeon is laid out: the arrangements behind dungeonplans.js.
// Every one takes an empty site (dungeonsite.js) and the map's settings, digs
// its rooms and passages and leaves them all joined up. `s.mouth` is where the
// way in reaches the edge of the map, when there is one.

import {
  SOLID, FLOOR, DOOR, WATER, CHASM, STEP, clamp, open, clear, shapedRoom, addRoom, pickShape, moreRooms, connectAll,
  findWay, dig, live, gap, groups, fillIn, blobCells, burrow, rockNoise, cellsOf, measure, flood, largest,
} from './dungeonsite.js';

const box = (x, y, w, h) => ({ kind: 'rect', x, y, w, h });
const sum = (list) => list.reduce((a, b) => a + b, 0);
const passage = (s, cells, role = 'Passage', more = {}) => addRoom(s, cells, { passage: true, role, ...more });
const hallway = (s, x, y, w, h) => shapedRoom(s, box(x, y, w, h), { passage: true, role: 'Passage' });

// ---------- built rooms ----------

/** Rooms spread evenly over the page, one of them a hall. */
function scatter(s, p) {
  const { rng, cols, rows } = s, want = p.rooms, W = cols - 2, H = rows - 2;
  let best = null;
  for (let ny = 1; ny <= 9; ny++) for (let nx = 1; nx <= 12; nx++) {
    const extra = nx * ny - want, sw = W / nx, sh = H / ny;
    if (sw < 5 || sh < 5 || extra > 6) continue;
    const score = Math.abs(Math.log(sw / sh / 1.3)) + (extra < 0 ? -extra * 0.5 : extra * 0.07) + rng() * 0.25;
    if (!best || score < best.score) best = { nx, ny, sw, sh, score };
  }
  const { nx, ny, sw, sh } = best, slots = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) slots.push({ i, j });
  const put = (i, j, iw, jh, big) => {
    const x0 = 1 + Math.round(i * sw), y0 = 1 + Math.round(j * sh);
    const mw = Math.round((i + iw) * sw) - x0, mh = Math.round((j + jh) * sh) - y0; // a wall short of the next slot
    const part = (room, most) => clamp(Math.round(room * rng.range(big ? 0.85 : 0.5, 1)), 3, Math.min(room, most));
    const w = part(mw, big ? 17 : 11), h = part(mh, big ? 12 : 9);
    shapedRoom(s, pickShape(rng, x0 + rng.int(0, mw - w), y0 + rng.int(0, mh - h), w, h), {});
  };
  if (want >= 6) { // two slots knocked into one
    const deep = ny > 1 && rng.chance(0.4), at = slots[rng.int(0, slots.length - 1)];
    const i = deep ? at.i : Math.min(at.i, nx - 2), j = deep ? Math.min(at.j, ny - 2) : at.j;
    if (i >= 0) {
      put(i, j, deep ? 1 : 2, deep ? 2 : 1, true);
      for (const [a, b] of [[i, j], deep ? [i, j + 1] : [i + 1, j]]) slots.splice(slots.findIndex((q) => q.i === a && q.j === b), 1);
    }
  }
  while (live(s).length + slots.length > want) slots.splice(rng.int(0, slots.length - 1), 1);
  for (const { i, j } of slots) put(i, j, 1, 1, false);
  connectAll(s, p.loops);
}

/** The whole block cut up into rooms that share walls, passages between. */
function packed(s, p) {
  const { rng, cols, rows } = s;
  const leaf = (x, y, w, h) => {
    if (w < 3 || h < 3) return;
    const ww = Math.min(w, 12), hh = Math.min(h, 9);
    shapedRoom(s, pickShape(rng, x + rng.int(0, w - ww), y + rng.int(0, h - hh), ww, hh, { cut: 0.08, round: 0.08, ell: 0.06 }), {});
  };
  const cut = (x, y, w, h, n, depth) => {
    const tall = h * 1.2 > w, len = tall ? h : w;
    const lane = depth < 2 && len >= 12 && rng.chance(depth ? 0.5 : 1), lost = lane ? 3 : 1;
    if (n < 2 || len - lost < 7) { leaf(x, y, w, h); return; }
    const na = clamp(Math.round(n * rng.range(0.35, 0.65)), 1, n - 1);
    const a = clamp(Math.round((len - lost) * na / n + rng.range(-1.5, 1.5)), 3, len - lost - 3);
    if (tall) { cut(x, y, w, a, na, depth + 1); cut(x, y + a + lost, w, h - a - lost, n - na, depth + 1); if (lane) hallway(s, x, y + a + 1, w, 1); }
    else { cut(x, y, a, h, na, depth + 1); cut(x + a + lost, y, w - a - lost, h, n - na, depth + 1); if (lane) hallway(s, x + a + 1, y, 1, h); }
  };
  const ix = rng.int(1, Math.max(1, Math.floor(cols * 0.05))), iy = rng.int(1, Math.max(1, Math.floor(rows * 0.05)));
  cut(ix, iy, cols - ix * 2, rows - iy * 2, p.rooms, 0);
  connectAll(s, p.loops * 1.4);
}

/** `n` rooms side by side along a line, each a wall away from it. */
function lineRooms(s, { along, from, to, edge, dir, depth: [d0, d1], n, min = 3, cap = 11, odds, info = {} }) {
  const { rng } = s, len = to - from + 1, made = [];
  n = Math.min(n, Math.floor((len + 1) / (min + 1)));
  if (n < 1 || d1 < 3) return made;
  const weights = Array.from({ length: n }, () => rng.range(0.7, 1.5)), total = sum(weights), spare = len - (n - 1) - n * min;
  let at = from, carry = 0;
  for (const weight of weights) {
    const exact = min + spare * weight / total + carry, full = Math.floor(exact), size = Math.min(full, cap), d = rng.int(Math.max(3, Math.min(d0, d1)), d1);
    carry = exact - full;
    const a = at + rng.int(0, full - size), b = dir < 0 ? edge - d + 1 : edge;
    const at4 = along === 'x' ? [a, b, size, d] : [b, a, d, size];
    made.push(shapedRoom(s, pickShape(rng, ...at4, odds ?? { cut: 0.12, round: 0.06, ell: 0.06 }), { ...info }));
    at += full + 1;
  }
  return made;
}

/** A passage running right round one or two great rooms, with the rest outside it. */
function ringed(s, p) {
  const { rng, cols, rows } = s;
  const bx = clamp(Math.round(cols * rng.range(0.15, 0.21)), 4, 11), by = clamp(Math.round(rows * rng.range(0.21, 0.27)), 4, 10);
  const x0 = bx + 1, y0 = by + 1, x1 = cols - 2 - bx, y1 = rows - 2 - by;
  if (x1 - x0 < 8 || y1 - y0 < 8) return scatter(s, p);
  const ring = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || y === y0 || y === y1) ring.push([x, y]);
  passage(s, ring);
  const iw = x1 - x0 - 3, ih = y1 - y0 - 3, two = iw >= 15 && rng.chance(0.5);
  if (two) lineRooms(s, { along: 'x', from: x0 + 2, to: x1 - 2, edge: y0 + 2, dir: 1, depth: [ih, ih], n: 2, min: 5, cap: 99, info: { big: true } });
  else {
    const w = Math.min(iw, 17), h = Math.min(ih, 12);
    shapedRoom(s, pickShape(rng, x0 + 2 + ((iw - w) >> 1), y0 + 2 + ((ih - h) >> 1), w, h, { cut: 0.35, cross: 0.25, round: 0.2 }), { big: true });
  }
  const rest = Math.max(4, p.rooms - (two ? 2 : 1)), side = Math.max(1, Math.round(rest * 0.15)), top = Math.round((rest - side * 2) / 2 + rng.range(-0.6, 0.6));
  lineRooms(s, { along: 'x', from: 1, to: cols - 2, edge: y0 - 2, dir: -1, depth: [3, y0 - 2], n: top });
  lineRooms(s, { along: 'x', from: 1, to: cols - 2, edge: y1 + 2, dir: 1, depth: [3, rows - 3 - y1], n: rest - side * 2 - top });
  lineRooms(s, { along: 'y', from: y0, to: y1, edge: x0 - 2, dir: -1, depth: [3, x0 - 2], n: side });
  lineRooms(s, { along: 'y', from: y0, to: y1, edge: x1 + 2, dir: 1, depth: [3, cols - 3 - x1], n: side });
  connectAll(s, p.loops * 0.5);
}

/** One great hall with everything else opening off it. */
function greatHall(s, p) {
  const { rng, cols, rows } = s;
  const w = clamp(Math.round(cols * rng.range(0.3, 0.42)), 7, 22), h = clamp(Math.round(rows * rng.range(0.34, 0.46)), 5, 14);
  const x = clamp(Math.round((cols - w) * rng.range(0.32, 0.68)), 2, cols - w - 2), y = clamp(Math.round((rows - h) * rng.range(0.32, 0.68)), 2, rows - h - 2);
  shapedRoom(s, pickShape(rng, x, y, w, h, { cut: 0.35, cross: 0.25, ell: 0.12 }), { big: true });
  const most = Math.max(5, Math.round(Math.sqrt(cols * rows / p.rooms) * 0.85));
  moreRooms(s, p.rooms - 1, { w: [3, Math.min(9, most)], h: [3, Math.min(7, most)], margin: 1 });
  connectAll(s, p.loops);
}

// ---------- mirrored halls ----------

/** Rooms in a row along the middle, everything beside them mirrored. Each part
 *  is { role?, w: [least, most], tall: [least, most] as a share of the half
 *  height, shapes, sides?, spare? }. */
function axial(s, p, parts) {
  const { rng, cols, rows } = s, lo = (rows - 1) >> 1, hi = rows >> 1, avail = cols - 2;
  const list = parts.filter(Boolean), least = () => sum(list.map((q) => q.w[0])) + list.length - 1;
  while (least() > avail) { const k = list.findLastIndex((q) => q.spare); if (k < 0) break; list.splice(k, 1); }
  const pinch = Math.min(1, (avail - list.length + 1) / sum(list.map((q) => q.w[0])));
  const wish = list.map((q) => (q.w[1] - q.w[0]) * rng.range(0.55, 1)), left = Math.max(0, avail - least());
  const share = Math.min(1, left / Math.max(1, sum(wish)));
  const widths = list.map((q, k) => Math.max(3, Math.floor(q.w[0] * pinch + wish[k] * share)));
  let x = 1 + ((avail - sum(widths) - list.length + 1) >> 1);
  const middle = list.map((q, k) => {
    const kind = rng.pick(q.shapes || ['rect']);
    let w = widths[k], hh = clamp(Math.round(lo * rng.range(...q.tall)), q.tall[1] ? 1 : 0, lo - 1);
    let h = hh * 2 + hi - lo + 1;
    if (kind === 'round') { h = Math.min(h, w); if ((h - rows) % 2) h--; hh = (h - (hi - lo + 1)) / 2; }
    const pad = kind === 'round' ? (w - h) >> 1 : 0, at = { x: x + pad, y: lo - hh, w: kind === 'round' ? h : w, h };
    const low = Math.min(at.w, at.h);
    const shape = kind === 'cut' && low >= 5 ? { kind, ...at, cut: low >= 7 ? 2 : 1 } : kind === 'round' && low >= 5 ? { kind, ...at }
      : kind === 'cross' && low >= 7 ? { kind, ...at, ax: Math.floor(at.w * 0.28), ay: Math.floor(at.h * 0.28) } : kind === 'apse' && low >= 4 ? { kind, ...at, side: 1 } : box(at.x, at.y, at.w, at.h);
    const room = shapedRoom(s, shape, { role: q.role || '', passage: !!q.passage, axis: true });
    room.sides = q.sides; room.end = x + w; x += w + 1;
    return room;
  });
  // doors down the middle, through any gap a round room leaves
  middle.slice(1).forEach((b, k) => {
    const a = middle[k];
    for (const y of new Set([lo, hi])) for (let xx = a.x1 + 1; xx < b.x0; xx++) if (s.grid[s.i(xx, y)] === SOLID) s.grid[s.i(xx, y)] = xx === a.end ? DOOR : FLOOR;
    s.links.push([a.n, b.n]);
  });
  const twin = new Map(middle.map((r) => [r.n, r])), flip = (y) => rows - 1 - y;
  const pair = (shape, info) => {
    const a = shapedRoom(s, shape, info);
    const b = shapedRoom(s, { ...shape, y: rows - shape.y - shape.h, ...(shape.side !== undefined ? { side: shape.kind === 'apse' ? (shape.side % 2 ? shape.side : 2 - shape.side) : 3 - shape.side } : {}) }, info);
    twin.set(a.n, b); twin.set(b.n, a);
    return [a, b];
  };
  for (const room of middle) {
    const q = room.sides, last = room.y0 - 2;
    if (!q || last < 3) continue;
    const kind = room.shape.kind, inset = kind === 'rect' ? 0 : kind === 'cut' ? room.shape.cut : kind === 'cross' ? room.shape.ax : Math.max(0, ((room.x1 - room.x0 + 1) >> 1) - 1);
    const from = room.x0 + inset, len = room.x1 - inset - from + 1, n = clamp(q.n ?? 1, 1, Math.max(1, Math.floor((len + 1) / 4)));
    const deep = Math.min(last, rng.int(...(q.deep || [3, 6]))), step = (len + 1) / n;
    for (let k = 0; k < n; k++) {
      const w = clamp(Math.floor(step) - 1, 3, q.cap ?? 7), sx = clamp(Math.round(from + k * step + (step - 1 - w) / 2), 1, cols - 1 - w), sy = last - deep + 1;
      if (!clear(s, sx, sy, w, deep, 1)) continue;
      const door = clamp(sx + (w >> 1), from, from + len - 1), at = box(sx, sy, w, deep);
      const [a, b] = pair(q.apse && deep >= 4 ? { ...at, kind: 'apse', side: 0 } : at, { role: q.role || '' });
      for (const [r, y] of [[a, room.y0 - 1], [b, flip(room.y0 - 1)]]) { s.grid[s.i(door, y)] = q.open ? FLOOR : DOOR; s.links.push([room.n, r.n]); }
    }
  }
  // more pairs wherever they fit
  let left2 = Math.round((p.rooms - live(s).filter((r) => !r.passage).length) / 2);
  for (let guard = 0; left2 > 0 && guard < 14; guard++) {
    let best = null;
    for (let t = 0; t < 60; t++) {
      const w = rng.int(3, 8), h = rng.int(3, 6), rx = rng.int(1, cols - 1 - w), ry = rng.int(1, Math.max(1, lo - 1 - h));
      if (ry + h > lo - 1 || !clear(s, rx, ry, w, h, 1)) continue;
      const near = Math.min(...live(s).map((r) => gap({ x0: rx, y0: ry, x1: rx + w - 1, y1: ry + h - 1 }, r)));
      const score = w * h * 0.06 - near * 0.5 + rng() * 2;
      if (!best || score > best.score) best = { x: rx, y: ry, w, h, score };
    }
    if (!best) break;
    const [a, b] = pair(box(best.x, best.y, best.w, best.h), {});
    const near = live(s).filter((r) => r !== a && r !== b && r.y0 <= hi).sort((r, q) => gap(a, r) - gap(a, q)).slice(0, 5);
    let done = false;
    for (const r of near) {
      const path = findWay(s, a, r);
      if (!path) continue;
      const other = twin.get(r.n), before = path.map((i) => s.grid[i]);
      dig(s, a, r, path, 0.9);
      path.forEach((i, k) => { if (before[k] === SOLID) s.grid[s.i(i % cols, flip((i / cols) | 0))] = s.grid[i]; });
      s.links.push([b.n, other.n]);
      done = true;
      break;
    }
    if (!done) { fillIn(s, a); fillIn(s, b); } else left2--;
  }
  connectAll(s, 0);
}

const templeAxis = (s, p) => axial(s, p, [
  { w: [3, 4], tall: [0.05, 0.1], role: 'Stair' },
  { w: [5, 8], tall: [0.22, 0.34], shapes: ['rect', 'cut'], role: 'entry', spare: true },
  { w: [10, 17], tall: [0.26, 0.36], shapes: ['rect', 'rect', 'cut'], role: 'hall', sides: { n: Math.max(2, Math.round(p.rooms / 4)), deep: [3, 5], apse: s.rng.chance(0.5) } },
  s.rng.chance(0.5) ? { w: [3, 4], tall: [0.08, 0.2], role: '', spare: true } : null,
  { w: [6, 9], tall: [0.24, 0.34], shapes: ['apse', 'round', 'cut'], role: 'goal', sides: { n: 1, deep: [3, 5] } },
]);
const cross = (s, p) => axial(s, p, [
  { w: [3, 4], tall: [0.05, 0.1], role: 'Stair' },
  { w: [6, 9], tall: [0, 0], sides: { n: Math.max(1, Math.round(p.rooms / 7)), deep: [3, 5] }, role: 'Passage', passage: true },
  { w: [9, 13], tall: [0.36, 0.48], shapes: ['round', 'cut', 'cross'], role: 'hall', sides: { n: 1, deep: [4, 7], cap: 7, apse: true } },
  { w: [5, 8], tall: [0, 0], sides: { n: Math.max(1, Math.round(p.rooms / 8)), deep: [3, 5] }, role: 'Passage', passage: true, spare: true },
  { w: [5, 8], tall: [0.2, 0.32], shapes: ['apse', 'cut', 'rect'], role: 'goal' },
]);
const nave = (s, p) => axial(s, p, [
  { w: [3, 4], tall: [0.05, 0.1], role: 'Stair' },
  { w: [4, 6], tall: [0.14, 0.24], shapes: ['rect', 'cut'], role: 'entry', spare: true },
  { w: [14, 24], tall: [0.06, 0.16], sides: { n: clamp(Math.round((p.rooms - 3) / 2), 2, 6), deep: [3, 6] }, role: 'hall' },
  { w: [6, 10], tall: [0.24, 0.36], shapes: ['round', 'cut', 'apse'], role: 'goal' },
]);

/** Low galleries, one behind another, cut through with cross passages. */
function catacomb(s, p) {
  const { rng, cols, rows } = s;
  const lanes = clamp(Math.round(rows / 6.5), 2, 7), ys = Array.from({ length: lanes }, (_, k) => 2 + Math.round(k * (rows - 5) / (lanes - 1)));
  const cells = new Set(), ends = ys.map(() => [rng.int(1, 4), cols - 2 - rng.int(0, 3)]);
  ys.forEach((y, k) => { for (let x = ends[k][0]; x <= ends[k][1]; x++) cells.add(s.i(x, y)); });
  const cuts = [];
  for (let k = 0; k + 1 < lanes; k++) {
    const a = Math.max(ends[k][0], ends[k + 1][0]), b = Math.min(ends[k][1], ends[k + 1][1]), n = clamp(Math.round((b - a) / 13) + 1, 2, 5), xs = [];
    for (let c = 0; c < n; c++) {
      const x = clamp(Math.round(a + (b - a) * c / (n - 1) + (c && c < n - 1 ? rng.range(-3, 3) : 0)), a, b);
      if (c && c < n - 1 && rng.chance(0.15)) continue;
      xs.push(x);
      for (let y = ys[k]; y <= ys[k + 1]; y++) cells.add(s.i(x, y));
    }
    cuts.push(xs);
  }
  passage(s, [...cells].map((i) => [i % cols, (i / cols) | 0]), 'Gallery', { niches: true });
  // chambers in the blocks between, on whichever gallery is nearer
  const blocks = [];
  cuts.forEach((xs, k) => xs.slice(1).forEach((x, c) => blocks.push({ x0: xs[c] + 2, x1: x - 2, y0: ys[k] + 2, y1: ys[k + 1] - 2 })));
  let want = p.rooms;
  for (const b of blocks.map((q) => ({ ...q, r: rng() })).sort((q, r) => q.r - r.r)) {
    const len = b.x1 - b.x0 + 1, deep = b.y1 - b.y0 + 1;
    if (want < 1 || len < 3 || deep < 3) continue;
    const n = Math.min(want, len >= 11 ? 2 : 1), size = Math.min(8, Math.floor((len - (n - 1)) / n));
    for (let k = 0; k < n; k++) {
      const w = rng.int(Math.min(4, size), size), h = rng.int(3, deep), up = rng.chance(0.5);
      const span = Math.floor(len / n), x = b.x0 + k * span + rng.int(0, Math.max(0, span - w - (k ? 0 : 1)));
      const y = up ? b.y0 : b.y1 - h + 1;
      if (!clear(s, x, y, w, h, 1)) continue;
      shapedRoom(s, pickShape(rng, x, y, w, h, { cut: 0.2, round: 0.15 }), {});
      want--;
    }
  }
  connectAll(s, 0);
}

// ---------- mines ----------

/** A stope or cavern with a tunnel to whatever is nearest in `to`. */
function hollow(s, room, to, opts) {
  const goals = to.flatMap((r) => cellsOf(s, r)), path = burrow(s, cellsOf(s, room), goals, opts);
  if (!path) { fillIn(s, room); return null; }
  s.links.push([room.n, s.owner[path[path.length - 1]]]);
  return path;
}

/** Tunnels for rooms the first pass left alone, then a few second ways round. */
function joinHollows(s, loops, opts) {
  for (let guard = 0; guard < 60; guard++) {
    const parts = groups(s);
    if (parts.length < 2) break;
    const main = parts.reduce((a, b) => (b.length > a.length ? b : a)), lost = parts.find((q) => q !== main);
    const near = lost.map((a) => ({ a, d: Math.min(...main.map((b) => gap(a, b))) })).sort((q, r) => q.d - r.d)[0].a;
    if (!hollow(s, near, main, opts)) break;
  }
  const rooms = live(s).filter((r) => !r.passage), pairs = [];
  rooms.forEach((a, k) => rooms.slice(k + 1).forEach((b) => {
    if (gap(a, b) < 12 && !s.links.some(([q, r]) => (q === a.n && r === b.n) || (q === b.n && r === a.n))) pairs.push({ a, b, d: gap(a, b) * s.rng.range(0.7, 1.4) });
  }));
  for (const { a, b } of pairs.sort((q, r) => q.d - r.d).slice(0, Math.round(loops * rooms.length * 0.8))) if (burrow(s, cellsOf(s, a), cellsOf(s, b), opts)) s.links.push([a.n, b.n]);
}

/** Rough chambers in the rock: `spots` says where each may go. */
function stopes(s, n, spots, { size = [2.4, 4.6], flat = [1.5, 2.4], tilt }) {
  const { rng } = s, made = [];
  for (let k = 0; k < n; k++) {
    let best = [];
    for (let t = 0; t < 14 && best.length < 16; t++) {
      const [cx, cy] = spots(k, n), cells = blobCells(s, cx, cy, rng.range(...size), rng.range(...flat), tilt + rng.range(-0.15, 0.15));
      if (cells.length > best.length) best = cells;
    }
    if (best.length >= 7) made.push(addRoom(s, best, { raw: true }));
  }
  return made;
}
const veins = (rng) => rng.range(0.25, 0.75) * (rng.chance(0.5) ? 1 : -1);

/** A haulage way with rails, and tunnels off it to where the ore was. */
function branching(s, p) {
  const { rng, cols, rows } = s, noise = rockNoise(rng, cols, rows, 5);
  const base = rows * rng.range(0.42, 0.58), turn = rng.range(0.1, 0.19), at = rng.range(0, 6.28), sway = rng.range(1, rows * 0.1);
  const end = cols - rng.int(4, 8), way = [], cells = new Set(), row = (x) => clamp(Math.round(base + Math.sin(x * turn + at) * sway), 4, rows - 6);
  const x0 = s.deep ? 2 : 0;
  for (let x = x0; x <= end; x++) {
    const y = row(x), last = x > x0 ? row(x - 1) : y;
    for (let yy = Math.min(y, last); yy <= Math.max(y, last) + 1; yy++) cells.add(s.i(x, yy));
    way.push([x, y]);
  }
  const main = passage(s, [...cells].map((i) => [i % cols, (i / cols) | 0]), 'Main tunnel', { raw: true, doors: 0.6 });
  s.rails.push(way);
  if (!s.deep) s.mouth = [0, row(0)];
  const built = clamp(Math.round(p.rooms * 0.25), 1, 4), n = Math.max(2, p.rooms - built), tilt = veins(rng);
  const first = rng.chance(0.5) ? 0 : 1;
  const rooms = stopes(s, n, (k, of) => {
    const x = 6 + (k + 0.5) * (end - 6) / of + rng.range(-2, 2), up = k % 2 === first, y = row(clamp(Math.round(x), 0, end));
    return [x, up ? rng.range(3, Math.max(3.5, y - 4)) : rng.range(Math.min(rows - 4, y + 6), rows - 3)];
  }, { tilt });
  const opts = { noise, wander: 0.9 };
  for (const r of rooms) hollow(s, r, [main, ...rooms.filter((q) => q !== r && !q.gone && s.links.some(([a]) => a === q.n))], { ...opts, width: rng.chance(0.3) ? 2 : 1 });
  joinHollows(s, p.loops, opts);
  moreRooms(s, built, { w: [3, 5], h: [3, 4], margin: 1, near: [main], odds: {}, built: true });
  connectAll(s, 0);
}

/** A flat seam worked out in a grid, with pillars of rock left to hold the roof. */
function pillars(s, p) {
  const { rng, cols, rows } = s, noise = rockNoise(rng, cols, rows, 3);
  const cx = cols * rng.range(0.52, 0.6), cy = rows * rng.range(0.45, 0.55);
  const seam = new Set(blobCells(s, cx, cy, cols * rng.range(0.3, 0.36), rows * rng.range(0.34, 0.4)).map(([x, y]) => s.i(x, y)));
  const px = rng.int(5, 6), py = rng.int(5, 6), ox = rng.int(0, px - 1), oy = rng.int(0, py - 1);
  const rooms = Math.max(2, Math.round(p.rooms * 0.45)), blocks = new Map();
  for (const i of seam) { const x = i % cols, y = (i / cols) | 0, k = `${Math.floor((x - ox + px) / px)},${Math.floor((y - oy + py) / py)}`; if (!blocks.has(k)) blocks.set(k, []); blocks.get(k).push([x, y]); }
  const full = [...blocks.values()].filter((b) => b.length >= px * py * 0.8).map((b) => ({ b, r: rng() })).sort((a, b) => a.r - b.r).map((q) => q.b);
  const chosen = [];
  for (const b of full) if (chosen.length < rooms && !chosen.some((c) => gap(measure({ cells: c }), measure({ cells: b })) < 2)) chosen.push(b);
  const mine = new Set(chosen.flat().map(([x, y]) => s.i(x, y))), aisles = [];
  for (const i of seam) {
    if (mine.has(i)) continue;
    const x = i % cols, y = (i / cols) | 0, u = (x - ox + px) % px, v = (y - oy + py) % py;
    if (u < 2 || v < 2 || ((u === 2 || u === px - 1 || v === 2 || v === py - 1) && noise(x, y) > 0.66)) aisles.push([x, y]);
  }
  const old = passage(s, aisles, 'Old workings', { raw: true });
  for (const b of chosen) { const r = addRoom(s, b, { raw: true }); s.links.push([r.n, old.n]); }
  const y = clamp(Math.round(cy + rng.range(-3, 3)), 3, rows - 4);
  const drift = burrow(s, [s.i(s.deep ? 2 : 0, y)], cellsOf(s, old), { noise, wander: 0.5, width: 2, stay: 0 });
  if (!s.deep) s.mouth = [0, y];
  if (drift) s.rails.push(drift.map((i) => [i % cols, (i / cols) | 0]));
  const rest = p.rooms - chosen.length, built = clamp(Math.round(rest * 0.45), 1, 4);
  const more = stopes(s, Math.max(1, rest - built), () => [rng.range(3, cols - 3), rng.chance(0.5) ? rng.range(2.5, rows * 0.2) : rng.range(rows * 0.8, rows - 2.5)], { size: [2.2, 4], tilt: 0 });
  for (const r of more) hollow(s, r, [old], { noise, wander: 0.9 });
  moreRooms(s, built, { w: [3, 5], h: [3, 4], margin: 1, odds: {}, built: true });
  connectAll(s, 0);
}

/** A shaft with a hoist, and tunnels going out from it on every side. */
function shaft(s, p) {
  const { rng, cols, rows } = s, noise = rockNoise(rng, cols, rows, 5);
  const d = Math.min(cols, rows) >= 22 ? 9 : 7, x = clamp(Math.round(cols * rng.range(0.42, 0.58) - d / 2), 2, cols - d - 2), y = clamp(Math.round(rows * rng.range(0.42, 0.58) - d / 2), 2, rows - d - 2);
  const pit = shapedRoom(s, { kind: 'round', x, y, w: d, h: d }, { role: 'Shaft', raw: true });
  const c = x + (d >> 1), r = y + (d >> 1);
  for (let yy = r - 1; yy <= r + 1; yy++) for (let xx = c - 1; xx <= c + 1; xx++) s.grid[s.i(xx, yy)] = CHASM;
  pit.hoist = [c - 1, r - 1];
  const built = clamp(Math.round(p.rooms * 0.25), 1, 4), n = Math.max(3, p.rooms - 1 - built), start = rng.range(0, 6.28);
  const rooms = stopes(s, n, (k, of) => {
    const a = start + (k + rng.range(-0.25, 0.25)) * 6.283 / of, far = rng.range(0.55, 0.98);
    return [clamp(c + Math.cos(a) * (cols / 2 - 3) * far, 3, cols - 3), clamp(r + Math.sin(a) * (rows / 2 - 2.5) * far, 3, rows - 3)];
  }, { size: [2.4, 4.2], tilt: veins(rng) });
  const opts = { noise, wander: 0.5 };
  for (const q of rooms) {
    const path = hollow(s, q, [pit], { ...opts, width: rng.chance(0.35) ? 2 : 1 });
    if (path && s.rails.length < 2 && path.length > 6) s.rails.push(path.map((i) => [i % cols, (i / cols) | 0]));
  }
  joinHollows(s, p.loops, opts);
  moreRooms(s, built, { w: [3, 5], h: [3, 4], margin: 1, odds: {}, built: true });
  connectAll(s, 0);
}

// ---------- sewers ----------

/** Channels with a walk on each side. `runs` are [x0, y0, x1, y1, water]. */
function channels(s, runs) {
  const { cols, rows } = s, mark = new Uint8Array(cols * rows), banks = [];
  for (const [x0, y0, x1, y1, water] of runs) {
    const flat = y0 === y1, a = Math.min(flat ? x0 : y0, flat ? x1 : y1), b = Math.max(flat ? x0 : y0, flat ? x1 : y1), mid = flat ? y0 : x0;
    const lo = -((water - 1) >> 1), hi = lo + water - 1;
    for (let o = lo - 1; o <= hi + 1; o++) {
      const wet = o >= lo && o <= hi, more = wet ? [-lo, hi] : [-lo + 1, hi + 1]; // round the corners
      for (let t = a - more[0]; t <= b + more[1]; t++) {
        const [x, y] = flat ? [t, mid + o] : [mid + o, t];
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const i = s.i(x, y);
        if (wet) mark[i] = 1; else { if (!mark[i]) mark[i] = 2; if (t >= a && t <= b) banks.push([i, flat]); }
      }
    }
  }
  const cells = [];
  mark.forEach((v, i) => { if (v) cells.push([i % cols, (i / cols) | 0]); });
  const room = passage(s, cells, 'Channel', { doors: 0.9 });
  mark.forEach((v, i) => { if (v) { s.grid[i] = v === 1 ? WATER : FLOOR; s.surface.set(i, v === 1 ? 'canal' : 'walk'); } });
  // a walk cut by another channel's water carries on over a grating
  for (const flat of [true, false]) {
    const step = flat ? 1 : cols, cut = new Set(banks.filter(([i, f]) => f === flat && mark[i] === 1).map(([i]) => i));
    for (const i of cut) {
      if (cut.has(i - step)) continue;
      const run = [i];
      while (cut.has(run[run.length - 1] + step)) run.push(run[run.length - 1] + step);
      if (mark[i - step] !== 2 || mark[run[run.length - 1] + step] !== 2) continue;
      for (const j of run) { s.grid[j] = FLOOR; s.surface.set(j, flat ? 'bridge-x' : 'bridge-y'); }
    }
  }
  return room;
}

/** A chamber where channels meet: a walk round open water. */
function basin(s, cx, cy, d, info = {}) {
  const x = cx - (d >> 1), y = cy - (d >> 1), shape = { kind: s.rng.chance(0.6) ? 'round' : 'cut', x, y, w: d, h: d, cut: 2 };
  if (x < 1 || y < 1 || x + d > s.cols - 1 || y + d > s.rows - 1) return null;
  const n = s.rooms.length, before = s.owner.slice();
  const room = shapedRoom(s, shape, { ...info, basin: true });
  const mid = d / 2;
  for (const [px, py] of room.cells) {
    const wet = Math.hypot(px + 0.5 - x - mid, py + 0.5 - y - mid) < mid - 1.35;
    const i = s.i(px, py);
    s.grid[i] = wet ? WATER : FLOOR;
    s.surface.set(i, wet ? 'canal' : 'walk');
  }
  // the channels keep running through its walk, under a grating
  for (const [px, py] of room.cells) {
    const i = s.i(px, py);
    if (s.grid[i] !== FLOOR) continue;
    for (let e = 0; e < 4; e++) { const q = s.i(px + STEP[e][0], py + STEP[e][1]); if (s.own(px + STEP[e][0], py + STEP[e][1]) !== n && s.grid[q] === WATER && before[q] >= 0) s.surface.set(i, e % 2 ? 'bridge-y' : 'bridge-x'); }
  }
  for (const r of s.rooms) if (r !== room) r.cells = r.cells.filter(([a, b]) => s.owner[s.i(a, b)] === r.n);
  return room;
}

function sideRooms(s, p, main, n) {
  moreRooms(s, n, { w: [3, 7], h: [3, 6], margin: 1, near: [main], odds: { cut: 0.1, round: 0.06 } });
  connectAll(s, p.loops * 0.4);
}

/** One great channel across the map, with smaller ones running into it. */
function trunk(s, p) {
  const { rng, cols, rows } = s, runs = [], water = rows >= 20 ? 3 : 1;
  const ya = rng.int(Math.round(rows * 0.34), Math.round(rows * 0.5)), jog = rng.chance(0.7) ? rng.int(5, 8) * (ya > rows * 0.42 ? 1 : rng.chance(0.5) ? 1 : -1) : 0;
  const yb = clamp(ya + jog, 5, rows - 6), xm = Math.round(cols * rng.range(0.4, 0.6));
  if (Math.abs(yb - ya) < 4) runs.push([0, ya, cols - 1, ya, water]);
  else runs.push([0, ya, xm, ya, water], [xm, ya, xm, yb, water], [xm, yb, cols - 1, yb, water]);
  const row = (x) => (x < xm || runs.length === 1 ? ya : yb), n = clamp(Math.round(cols / 13), 1, 5), hubs = [];
  let up = rng.chance(0.5);
  for (let k = 0; k < n; k++) {
    const x = Math.round((k + 0.5) * cols / n + rng.range(-2, 2));
    if (runs.length > 1 && Math.abs(x - xm) < 5) continue;
    const y = row(x), out = up ? 0 : rows - 1, short = rng.chance(0.4), to = short ? Math.round((y + out) / 2 + (up ? -1 : 1)) : out;
    runs.push([x, y, x, to, 1]);
    hubs.push([x, y]);
    up = !up;
  }
  const main = channels(s, runs);
  s.mouth = [0, ya];
  const at = hubs.length ? rng.pick(hubs) : [xm, ya];
  const hub = basin(s, at[0], at[1], Math.min(water + 6, 9), { big: true });
  if (hub) s.links.push([hub.n, main.n]);
  sideRooms(s, p, main, p.rooms - 1);
}

/** Channels round a cistern. */
function sewerRing(s, p) {
  const { rng, cols, rows } = s;
  const x0 = Math.round(cols * rng.range(0.2, 0.28)), x1 = cols - 1 - Math.round(cols * rng.range(0.2, 0.28)), y0 = Math.round(rows * rng.range(0.2, 0.26)), y1 = rows - 1 - Math.round(rows * rng.range(0.2, 0.26));
  const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1, runs = [[x0, y0, x1, y0, 1], [x0, y1, x1, y1, 1], [x0, y0, x0, y1, 1], [x1, y0, x1, y1, 1]];
  runs.push([0, my, x0, my, 1]);
  if (rng.chance(0.7)) runs.push([x1, my, cols - 1, my, 1]);
  if (rng.chance(0.6)) runs.push([rng.int(x0 + 4, x1 - 4), 0, 0, y0, 1].map((v, k, a) => (k === 2 ? a[0] : v)));
  if (rng.chance(0.6)) runs.push([rng.int(x0 + 4, x1 - 4), y1, 0, rows - 1, 1].map((v, k, a) => (k === 2 ? a[0] : v)));
  const d = clamp(Math.min(x1 - x0, y1 - y0) - 6, 0, 13) | 1, middle = d >= 5;
  if (middle) runs.push([mx, y0, mx, y1, 1]);
  const main = channels(s, runs);
  s.mouth = [0, my];
  const hub = middle ? basin(s, mx, my, d, { big: true }) : null;
  if (hub) s.links.push([hub.n, main.n]);
  sideRooms(s, p, main, p.rooms - (hub ? 1 : 0));
}

/** Channels crossing one another under a whole district. */
function sewerGrid(s, p) {
  const { rng, cols, rows } = s, runs = [];
  const lines = (len, n) => Array.from({ length: n }, (_, k) => Math.round((k + 0.5) * len / n + rng.range(-1.5, 1.5)));
  const ys = lines(rows, clamp(Math.round(rows / 13), 1, 4)), xs = lines(cols, clamp(Math.round(cols / 15), 2, 5));
  for (const y of ys) runs.push([0, y, cols - 1, y, 1]);
  for (const x of xs) {
    const a = ys.length > 1 && rng.chance(0.4) ? ys[0] : 0, b = ys.length > 1 && rng.chance(0.4) ? ys[ys.length - 1] : rows - 1;
    runs.push([x, a, x, b, 1]);
  }
  const main = channels(s, runs);
  s.mouth = [0, ys[0]];
  const spots = xs.flatMap((x) => ys.map((y) => ({ x, y, r: rng() }))).sort((a, b) => a.r - b.r), want = clamp(Math.round(p.rooms / 5), 1, 3);
  let made = 0;
  for (const { x, y } of spots) { if (made >= want) break; const hub = basin(s, x, y, made ? 7 : 9, { big: !made }); if (hub) { s.links.push([hub.n, main.n]); made++; } }
  sideRooms(s, p, main, p.rooms - made);
}

// ---------- caves ----------

/** Spots spread out over the page, best of a few tries each. */
function spread(rng, n, x0, y0, x1, y1, taken = []) {
  const out = [];
  for (let k = 0; k < n; k++) {
    let best = null;
    for (let t = 0; t < 24; t++) {
      const x = rng.range(x0, x1), y = rng.range(y0, y1), far = Math.min(...[...taken, ...out].map(([a, b]) => Math.hypot((a - x) * 0.85, b - y)), 99);
      if (!best || far > best.far) best = { x, y, far };
    }
    out.push([best.x, best.y]);
  }
  return out;
}

function mouthTo(s, room, opts) {
  if (s.deep) return;
  const { cols, rows } = s, edge = [];
  // the shortest way out through whichever side is nearest
  const sides = [[room.x0, 3], [cols - 1 - room.x1, 1], [room.y0, 0], [rows - 1 - room.y1, 2]].sort((a, b) => a[0] - b[0])[0][1];
  const near = Math.round(sides % 2 ? room.cy : room.cx), span = sides % 2 ? rows : cols;
  for (let k = -3; k <= 3; k++) { const t = clamp(near + k, 2, span - 3); edge.push(sides === 3 ? s.i(0, t) : sides === 1 ? s.i(cols - 1, t) : sides === 0 ? s.i(t, 0) : s.i(t, rows - 1)); }
  const path = burrow(s, cellsOf(s, room), edge, { ...opts, wander: 0.6, width: 2, stay: 0 });
  if (path) { const i = path[path.length - 1]; s.mouth = [i % cols, (i / cols) | 0]; }
}

/** Separate caves joined by winding tunnels. */
function chambers(s, p) {
  const { rng, cols, rows } = s, noise = rockNoise(rng, cols, rows, 4);
  const r = Math.sqrt(cols * rows / p.rooms) * 0.36;
  const rooms = [];
  for (const [x, y] of spread(rng, p.rooms, r * 0.9 + 1, r * 0.75 + 1, cols - 1 - r * 0.9, rows - 1 - r * 0.75)) {
    const k = rng.range(0.7, 1.25), cells = blobCells(s, x, y, Math.max(1.9, r * k * 1.15), Math.max(1.7, r * k * 0.85), rng.range(-0.7, 0.7));
    if (cells.length >= 8) rooms.push(addRoom(s, cells, { raw: true }));
  }
  caveTunnels(s, p, noise);
}
function caveTunnels(s, p, noise) {
  const opts = { noise, wander: 3 };
  for (let guard = 0; guard < 80; guard++) {
    const parts = groups(s);
    if (parts.length < 2) break;
    const main = parts.reduce((a, b) => (b.length > a.length ? b : a));
    let best = null;
    for (const part of parts) if (part !== main) for (const a of part) for (const b of main) { const d = gap(a, b); if (!best || d < best.d) best = { a, b, d }; }
    if (!hollow(s, best.a, [best.b], { ...opts, width: s.rng.chance(0.45) ? 2 : 1 })) break;
  }
  joinHollows(s, p.loops, opts);
  const way = live(s).filter((r) => !r.passage).sort((a, b) => Math.min(a.x0, s.cols - 1 - a.x1, a.y0, s.rows - 1 - a.y1) - Math.min(b.x0, s.cols - 1 - b.x1, b.y0, s.rows - 1 - b.y1));
  mouthTo(s, way[0], opts);
}

/** One huge cavern with smaller caves round it. */
function cavern(s, p) {
  const { rng, cols, rows } = s, noise = rockNoise(rng, cols, rows, 4);
  const cx = cols * rng.range(0.42, 0.58), cy = rows * rng.range(0.42, 0.58), rx = cols * rng.range(0.22, 0.28), ry = rows * rng.range(0.25, 0.31);
  let cells = blobCells(s, cx, cy, rx, ry, rng.range(-0.3, 0.3));
  // columns of rock left standing
  for (const [x, y] of spread(rng, rng.int(2, 4), cx - rx * 0.6, cy - ry * 0.55, cx + rx * 0.6, cy + ry * 0.55)) { const w = rng.range(0.8, 1.7), h = rng.range(0.8, 1.6); cells = cells.filter(([a, b]) => Math.hypot((a + 0.5 - x) / w, (b + 0.5 - y) / h) > 1); }
  const great = addRoom(s, largest(cells.map(([x, y]) => s.i(x, y)), cols).map((i) => [i % cols, (i / cols) | 0]), { raw: true, big: true });
  const n = Math.max(2, p.rooms - 1), r = clamp(Math.sqrt(cols * rows / (n + 4)) * 0.3, 2, 4.6);
  for (const [x, y] of spread(rng, n, r + 1, r * 0.8 + 1, cols - 1 - r, rows - 1 - r * 0.8, great.cells.filter((_, k) => k % 7 === 0))) {
    const k = rng.range(0.8, 1.25), got = blobCells(s, x, y, r * k * 1.15, r * k * 0.85, rng.range(-0.7, 0.7));
    if (got.length >= 7) addRoom(s, got, { raw: true });
  }
  caveTunnels(s, p, noise);
}

/** Caves on both banks of an underground river. */
function riverCaves(s, p) {
  chambers(s, p);
  const { rng, cols, rows } = s, noise = rockNoise(rng, cols, rows, 5), upright = rng.chance(cols > rows ? 0.65 : 0.35);
  const at = (t) => (upright ? s.i(clamp(Math.round(cols * t), 3, cols - 4), 0) : s.i(0, clamp(Math.round(rows * t), 3, rows - 4)));
  const far = (t) => (upright ? s.i(clamp(Math.round(cols * t), 3, cols - 4), rows - 1) : s.i(cols - 1, clamp(Math.round(rows * t), 3, rows - 4)));
  const a = at(rng.range(0.25, 0.75)), b = far(rng.range(0.25, 0.75));
  const before = s.grid.slice(), path = burrow(s, [a], [b], { noise, wander: 3.2, width: rng.chance(0.6) ? 3 : 2, code: WATER, stay: 0 });
  if (path) s.river = path.map((i) => [i % cols, (i / cols) | 0]);
  for (let i = 0; i < before.length; i++) if (before[i] === SOLID && s.grid[i] === WATER) s.surface.set(i, 'river');
}

/** A cavern split by a chasm, with ways across. */
function gorge(s, p) {
  cavern(s, p);
  const { rng, cols, rows } = s, great = s.rooms.find((r) => r.big), grid = s.grid.slice();
  const upright = great.x1 - great.x0 > (great.y1 - great.y0) * 0.9, len = upright ? [great.y0, great.y1] : [great.x0, great.x1], mid = upright ? great.cx : great.cy;
  const lean = rng.range(-0.25, 0.25), wave = rng.range(0, 6.28), size = rng.range(1.3, 2.1);
  for (const [x, y] of great.cells) {
    const [t, o] = upright ? [y, x] : [x, y], c = mid + lean * (t - (len[0] + len[1]) / 2) + Math.sin(t * 0.55 + wave) * 1.2;
    if (Math.abs(o - c) < size + Math.sin(t * 1.7 + wave) * 0.5) s.grid[s.i(x, y)] = CHASM;
  }
  if (!bridge(s)) s.grid.set(grid);
}

/** Lay bridges until everywhere can be walked to again; false if that fails. */
export function bridge(s) {
  const { cols, rows, grid } = s;
  for (let guard = 0; guard < 6; guard++) {
    const start = grid.findIndex((v) => open(v));
    const seen = flood(grid, cols, [start]);
    if (!grid.some((v, i) => open(v) && !seen[i])) return true;
    let best = null;
    for (let i = 0; i < grid.length; i++) {
      if (!seen[i]) continue;
      for (const [k, step] of [[0, 1], [0, -1], [1, cols], [1, -cols]]) {
        let j = i + step, n = 0;
        while (j >= 0 && j < grid.length && grid[j] === CHASM && n < 7) { j += step; n++; }
        if (!n || n > 6 || j < 0 || j >= grid.length || !open(grid[j]) || seen[j]) continue;
        const cost = n + Math.abs((i % cols) - cols / 2) * 0.05 + Math.abs(((i / cols) | 0) - rows / 2) * 0.05;
        if (!best || cost < best.cost) best = { i, step, n, cost, k };
      }
    }
    if (!best) return false;
    for (let n = 1; n <= best.n; n++) { const j = best.i + best.step * n; grid[j] = FLOOR; s.surface.set(j, best.k ? 'bridge-y' : 'bridge-x'); }
  }
  return false;
}

// ---------- prisons ----------

/** Cells back to back inside a passage, the guards and stores around it. */
function cellBlock(s, p) {
  const { rng, cols, rows } = s, two = rows >= 23, c = (rows - 1) >> 1;
  const x0 = clamp(Math.round(cols * 0.17), 6, 10), x1 = cols - 1 - clamp(Math.round(cols * rng.range(0.1, 0.17)), 5, 9);
  const top = two ? c - 5 : Math.min(c + 1, rows - 8), low = two ? c + 5 : top;
  const lanes = [];
  for (const y of new Set([top, low])) for (let x = x0; x <= x1; x++) lanes.push([x, y]);
  if (two) for (const x of [x0, x1]) for (let y = top + 1; y < low; y++) lanes.push([x, y]);
  const main = passage(s, lanes, 'Passage');
  const link = (r, x, y) => { s.grid[s.i(x, y)] = DOOR; s.links.push([r.n, main.n]); };
  const n = Math.floor((x1 - x0 - (two ? 3 : 0) + 1) / 4), from = x0 + (two ? 2 : 0);
  for (let k = 0; k < n; k++) {
    const x = from + k * 4;
    if (two) {
      link(shapedRoom(s, box(x, top + 2, 3, 3), { role: 'Cell' }), x + 1, top + 1);
      link(shapedRoom(s, box(x, low - 4, 3, 3), { role: 'Cell' }), x + 1, low - 1);
    } else link(shapedRoom(s, box(x, top + 2, 3, 3), { role: 'Cell' }), x + 1, top + 1);
  }
  const want = Math.max(5, p.rooms), ends = 2, band = Math.max(2, Math.round((want - ends) / (two ? 2 : 1)));
  lineRooms(s, { along: 'x', from: x0 - 2, to: x1, edge: top - 2, dir: -1, depth: [3, top - 2], n: band });
  if (two) lineRooms(s, { along: 'x', from: x0 - 2, to: x1, edge: low + 2, dir: 1, depth: [3, rows - 3 - low], n: want - ends - band });
  const gate = clamp(rng.int(5, 7), 3, rows - 4);
  shapedRoom(s, box(1, clamp(two ? c - (gate >> 1) : top - 1, 1, rows - 1 - gate), x0 - 2, gate), { role: 'entry' });
  shapedRoom(s, box(x1 + 2, clamp(two ? c - 2 : top - 1, 1, rows - 6), cols - 3 - x1, 5), { role: 'goal' });
  connectAll(s, p.loops * 0.3);
}

/** Cells on every side of one watched hall. */
function tower(s, p) {
  const { rng, cols, rows } = s, h = clamp(rows - 14, 7, 13) | 1, w = clamp(cols - 20, 7, 17) | 1;
  if (rows < 19 || cols < 24) return cellBlock(s, p);
  const x = clamp(Math.round((cols - w) * rng.range(0.4, 0.6)), 6, cols - w - 6), y = clamp((rows - h) >> 1, 5, rows - h - 5);
  const hall = shapedRoom(s, { kind: 'cut', x, y, w, h, cut: 2 }, { role: 'hall', big: true });
  const link = (r, dx, dy) => { s.grid[s.i(dx, dy)] = DOOR; s.links.push([r.n, hall.n]); };
  const nx = Math.floor((w - 4 + 1) / 4), sx = x + ((w - nx * 4 + 1) >> 1), ny = Math.floor((h - 4 + 1) / 4), sy = y + ((h - ny * 4 + 1) >> 1);
  for (let k = 0; k < nx; k++) for (const up of [1, 0]) link(shapedRoom(s, box(sx + k * 4, up ? y - 4 : y + h + 1, 3, 3), { role: 'Cell' }), sx + k * 4 + 1, up ? y - 1 : y + h);
  for (let k = 0; k < ny; k++) for (const west of [1, 0]) { if (west && k === (ny >> 1)) continue; link(shapedRoom(s, box(west ? x - 4 : x + w + 1, sy + k * 4, 3, 3), { role: 'Cell' }), west ? x - 1 : x + w, sy + k * 4 + 1); }
  moreRooms(s, Math.max(4, p.rooms - 1), { w: [3, 7], h: [3, 6], margin: 1, odds: {} });
  connectAll(s, p.loops * 0.5);
}

// ---------- what each kind of dungeon can be ----------

/** Per style: its name, where the way in is ('stair' or 'mouth') and its
 *  arrangements as key: [label, layout, mirrored?]. A mirrored one is drawn
 *  along the long side of the page and may be turned round. */
export const DELVES = {
  rooms: { label: 'Rooms & corridors', way: 'stair', plans: { scatter: ['Scattered rooms', scatter], packed: ['Rooms wall to wall', packed], ring: ['Passage in a ring', ringed], hall: ['Great hall', greatHall], cross: ['Mirrored halls', cross, true] } },
  caves: { label: 'Natural caves', way: 'mouth', plans: { chambers: ['Caves and tunnels', chambers], cavern: ['Great cavern', cavern], river: ['Underground river', riverCaves], gorge: ['Chasm', gorge] } },
  crypt: { label: 'Crypt', way: 'stair', plans: { nave: ['Tombs along a hall', nave, true], cross: ['Rotunda', cross, true], catacomb: ['Catacombs', catacomb], scatter: ['Scattered tombs', scatter] } },
  temple: { label: 'Hidden temple', way: 'stair', plans: { axis: ['Processional way', templeAxis, true], cross: ['Rotunda', cross, true], ring: ['Cloister', ringed], hall: ['Great hall', greatHall] } },
  mine: { label: 'Mine', way: 'mouth', plans: { branch: ['Main tunnel and branches', branching, true], pillars: ['Pillared workings', pillars, true], shaft: ['Round a shaft', shaft] } },
  sewer: { label: 'Sewers', way: 'mouth', plans: { trunk: ['Main channel', trunk, true], ring: ['Round a cistern', sewerRing, true], grid: ['Crossing channels', sewerGrid, true] } },
  prison: { label: 'Prison', way: 'stair', plans: { block: ['Cell block', cellBlock, true], tower: ['Watched hall', tower], packed: ['Rooms wall to wall', packed] } },
};
