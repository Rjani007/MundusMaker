// The places an outdoor encounter map can show. Each scene lays out a page that
// is wider than it is tall, with its road or water running mostly west to east;
// outdoorplans.js mirrors and turns it. `p.modern` is the 1920s to today.
//
// Everything named with spot() can be walked to (openWays sees to it), and an
// '@' in a name becomes the side of the finished map it ended up on.

import {
  GROUND, TREES, ROCK, SHALLOW, DEEP, ROAD, PAVED, BUILDING, ROUGH, FIELD, HIGH, wet,
  oval, box, curve, reach, lay, raise, road, river, plant, brush, put, putNear, scatter, house, walls, fence, fenceRound, spot, named, cellsWhere, free, hold, beside,
} from './outdoorsite.js';

const LAND = [GROUND, HIGH, ROUGH];
/** A point just off one side of the page: 0 north, 1 east, 2 south, 3 west. */
const off = (s, side, t) => (side === 0 ? [s.cols * t, -2] : side === 1 ? [s.cols + 2, s.rows * t] : side === 2 ? [s.cols * t, s.rows + 2] : [-2, s.rows * t]);
const part = (line, t) => line[Math.max(0, Math.min(line.length - 1, Math.round(t * (line.length - 1))))];
/** Turn a prop's front towards a point. */
const facing = (x, y, tx, ty) => { const dx = tx - x, dy = ty - y; return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 3 : 1) : dy > 0 ? 0 : 2; };
const least = (...fars) => (i) => Math.min(...fars.map((f) => f[i]));
const deal = (rng, list) => list.map((v) => [rng(), v]).sort((a, b) => a[0] - b[0]).map((v) => v[1]);

// ---------- the wilds ----------

/** A few boulders big enough to hide behind. */
function outcrops(s, n, where = () => true) {
  let first = null;
  for (let k = 0, t = 0; k < n && t < 60; t++) {
    const x = s.rng.range(2, s.cols - 2), y = s.rng.range(2, s.rows - 2);
    if (!where(x, y, s.i(Math.floor(x), Math.floor(y)))) continue;
    lay(s, oval(s, x, y, s.rng.range(0.9, 2.1), s.rng.range(0.8, 1.6), 0.3), ROCK, { over: [...LAND, TREES] });
    first ||= [x, y];
    k++;
  }
  return first;
}
const litter = (s, where = () => 1) => { scatter(s, 'log', s.rng.int(1, 3), where, { rots: [0, 1], w: 2, on: LAND }); scatter(s, ['stump', 'mushrooms', 'bush'], s.rng.int(4, 8), where, { on: LAND }); };

/** What makes a clearing worth stopping in. */
function oddity(s, x, y, modern) {
  const kind = s.rng.pick(['pool', 'stump', 'ring', 'boulders', 'fire', 'shrine']);
  if (kind === 'pool') {
    lay(s, oval(s, x, y, 2.9, 2.1, 0.22), SHALLOW, { over: LAND });
    scatter(s, 'reeds', 6, (a, b) => (Math.hypot(a - x, b - y) < 4 ? 1 : 0), { on: [SHALLOW, GROUND], tries: 90 });
    return spot(s, 'Pool', x, y);
  }
  if (kind === 'ring') {
    for (let k = 0; k < 9; k++) put(s, 'mushrooms', x + Math.cos(k * 0.698) * 2.6 - 0.5, y + Math.sin(k * 0.698) * 2.3 - 0.5, 0, { on: LAND });
    return spot(s, 'Ring of mushrooms', x, y);
  }
  if (kind === 'fire') {
    putNear(s, 'campfire', x, y, { on: LAND });
    for (const [dx, dy, rot] of [[-2.4, -0.5, 1], [1.5, -0.5, 1], [-0.9, 1.6, 0]]) put(s, 'log', x + dx, y + dy, rot, { w: 2, on: LAND });
    scatter(s, modern ? ['bedroll', 'crate'] : ['bedroll', 'sack'], 3, (a, b) => (Math.hypot(a - x, b - y) < 4.5 ? 1 : 0), { tries: 80, on: LAND });
    return spot(s, 'Old campfire', x, y);
  }
  if (kind === 'shrine') { putNear(s, modern ? 'cairn' : 'shrine', x, y, { on: LAND }); scatter(s, 'boulders', 1, (a, b) => (Math.hypot(a - x, b - y) < 5 ? 1 : 0), { tries: 60, on: LAND }); return spot(s, modern ? 'Cairn' : 'Forest shrine', x, y); }
  if (kind === 'boulders') { for (let k = 0; k < 4; k++) putNear(s, 'boulders', x + s.rng.range(-2.5, 2.5), y + s.rng.range(-2, 2), { on: LAND, far: 2 }); return spot(s, 'Boulders', x, y); }
  putNear(s, 'stump', x, y, { w: 3, d: 3, on: LAND });
  return spot(s, 'Great stump', x, y);
}

function clearing(s, p) {
  const { cols: W, rows: H, rng: r } = s, cx = W * r.range(0.42, 0.58), cy = H * r.range(0.44, 0.56);
  if (r.chance(0.55)) { const side = r.chance(0.5) ? 0.17 : 0.83, x = W * side, y = H * (r.chance(0.5) ? 0.2 : 0.8); raise(s, oval(s, x, y, W * 0.17, H * 0.2)); spot(s, '@ rise', x, y); }
  const glade = new Set(oval(s, cx, cy, W * r.range(0.21, 0.27), H * r.range(0.27, 0.34), 0.2));
  const trail = road(s, [off(s, 3, r.range(0.3, 0.7)), [W * 0.22, H * r.range(0.35, 0.65)], [cx - W * 0.1, cy], [cx + W * 0.12, cy + r.range(-1, 1)], [W * 0.8, H * r.range(0.35, 0.65)], off(s, 1, r.range(0.3, 0.7))], 1.5);
  const second = r.chance(0.5) ? road(s, [[cx, cy], [cx + r.range(-3, 3), cy + H * 0.25], off(s, 2, r.range(0.35, 0.65))], 1.3) : trail;
  const crag = outcrops(s, 2, (x, y, i) => !glade.has(i) && trail.far[i] > 2.4);
  if (crag) spot(s, 'Outcrop', ...crag);
  oddity(s, cx + r.range(-2, 2), cy - H * 0.12, p.modern);
  const far = least(trail.far, second.far);
  plant(s, 0.35 + p.trees * 0.65, (x, y, i) => (glade.has(i) || far(i) < 1.3 ? -3 : 0.3));
  brush(s, 0.5);
  litter(s, (x, y, i) => (glade.has(i) ? 0.3 : 1));
  for (const t of [0.1, 0.9]) { const [tx, ty] = part(trail.line, t); spot(s, '@ trail', tx, ty); }
  if (second !== trail) spot(s, '@ trail', ...part(second.line, 0.85));
}

function forestRoad(s, p) {
  const { cols: W, rows: H, rng: r } = s, y0 = H * r.range(0.42, 0.58), bend = H * r.range(0.06, 0.15) * (r.chance(0.5) ? 1 : -1);
  const pts = [[-2, y0 - bend], [W * 0.28, y0 + bend], [W * 0.68, y0 - bend], [W + 2, y0 + bend * 0.6]], line = curve(pts);
  const above = r.chance(0.5) ? -1 : 1, [lx, ly] = part(line, r.range(0.36, 0.64));
  const far0 = reach(s, line);
  const ledge = oval(s, lx, ly + above * H * 0.26, W * 0.19, H * 0.15).filter((i) => far0[i] > 2.6);
  raise(s, ledge);
  let stream = null;
  if (r.chance(0.5)) { const x = W * (r.chance(0.5) ? r.range(0.12, 0.2) : r.range(0.8, 0.88)); stream = river(s, [[x, -2], [x + r.range(-2, 2), H * 0.35], [x + r.range(-2, 2), H * 0.7], [x, H + 2]], 2.4, { uneven: 0.8 }); }
  const way = road(s, pts, 2.8);
  if (stream) for (const d of way.decks.slice(0, 1)) spot(s, 'Bridge', d.x + d.w / 2, d.y + d.h / 2);
  const at = part(way.line, above > 0 ? 0.62 : 0.4);
  if (r.chance(0.5)) {
    named(s, putNear(s, 'log', at[0], at[1] - 1, { w: 4, rots: [1], far: 3, on: [ROAD, ...LAND] }), 'Fallen tree');
  } else {
    named(s, putNear(s, 'cart', ...at, { rots: [1, 3], far: 3, on: [ROAD, ...LAND] }), 'Broken cart');
    scatter(s, ['barrel', 'crate', 'sack'], 5, (x, y) => (Math.hypot(x - at[0], y - at[1]) < 4.5 ? 1 : 0), { tries: 90 });
  }
  spot(s, 'Ledge', lx, ly + above * H * 0.24);
  const from = part(way.line, r.range(0.5, 0.75)), side = above > 0 ? 0 : 2, deer = road(s, [from, [from[0] + r.range(1, 4), from[1] - above * H * 0.2], off(s, side, from[0] / W + r.range(-0.1, 0.1))], 1.1);
  spot(s, 'Deer trail', ...part(deer.line, 0.7));
  outcrops(s, 2, (x, y, i) => way.far[i] > 4);
  const far = least(way.far, deer.far);
  plant(s, 0.4 + p.trees * 0.6, (x, y, i) => (far(i) < 1.2 || way.far[i] < 2.3 ? -3 : Math.min(0.35, (way.far[i] - 3.5) * 0.11) - (s.high[i] ? 0.35 : 0)));
  brush(s, 0.55);
  litter(s, (x, y, i) => (way.far[i] < 2 ? 0 : 1));
}
const part2 = (line, x) => { let best = 0; line.forEach(([a], i) => { if (Math.abs(a - x) < Math.abs(line[best][0] - x)) best = i; }); return best / (line.length - 1); };

function crossing(s, p) {
  const { cols: W, rows: H, rng: r } = s, cx = W * r.range(0.45, 0.55), sway = r.range(1.5, 4) * (r.chance(0.5) ? 1 : -1), wide = Math.max(4.6, Math.min(W * 0.2, r.range(6, 8.5)));
  const water = river(s, [[cx, -2], [cx + sway, H * 0.28], [cx - sway * 0.4, H * 0.55], [cx - sway, H * 0.8], [cx, H + 2]], wide);
  const y = H * (r.chance(0.5) ? r.range(0.3, 0.42) : r.range(0.58, 0.7)), kind = r.pick(['bridge', 'bridge', 'broken', 'ford']);
  const [rx] = water.line.reduce((a, b) => (Math.abs(b[1] - y) < Math.abs(a[1] - y) ? b : a));
  const way = road(s, [[-2, y + r.range(-3, 3)], [W * 0.16, y + r.range(-2, 2)], [rx - wide * 0.5 - 2, y], [rx + wide * 0.5 + 2, y], [W * 0.86, y + r.range(-2, 2)], [W + 2, y + r.range(-3, 3)]], 2.7, { wade: kind === 'ford' });
  const deck = way.decks[0], mid = deck ? deck.x + deck.w / 2 : rx;
  if (kind === 'ford') for (const i of cellsWhere(s, (a, b, k) => Math.abs(b - y) < 2.1 + (s.fine(a, b) - 0.5) && s.grid[k] === DEEP)) s.grid[i] = SHALLOW;
  if (kind === 'broken' && deck) for (const i of box(s, deck.x, deck.y, deck.w, deck.h)) if (Math.abs(i % W + 0.5 - mid) < 1.1 + s.rng() * 0.8) { s.grid[i] = DEEP; s.surface.delete(i); }
  spot(s, { ford: 'Ford', broken: 'Broken bridge', bridge: p.modern ? 'Bridge' : 'Timber bridge' }[kind], kind === 'broken' && deck ? deck.x : mid, y, 3);
  let far = least(way.far);
  if (kind !== 'ford') {
    const y2 = y < H / 2 ? H * r.range(0.74, 0.86) : H * r.range(0.14, 0.26), [fx] = water.line.reduce((a, b) => (Math.abs(b[1] - y2) < Math.abs(a[1] - y2) ? b : a));
    const trail = road(s, [part(way.line, 0.12), [fx - wide * 0.75, y2], [fx + wide * 0.75, y2], part(way.line, 0.88)], 1.4, { wade: true, over: [GROUND, HIGH, ROUGH] });
    for (const i of cellsWhere(s, (a, b, k) => Math.abs(b - y2) < 1.7 && s.grid[k] === DEEP)) s.grid[i] = SHALLOW;
    spot(s, 'Ford', fx, y2, 3);
    far = least(way.far, trail.far);
  }
  const bank = r.chance(0.5) ? -1 : 1, hx = Math.round(rx + bank * (wide / 2 + 6.5) - 2), hy = Math.round(y < H / 2 ? y + 2.6 : y - 7);
  if (r.chance(0.65) && free(s, hx, hy, 5, 4, [...LAND], 1)) { house(s, hx, hy, 5, 4, { roof: p.modern ? 'shingle' : 'thatch', door: y < H / 2 ? 0 : 2 }); spot(s, p.modern ? 'Boathouse' : r.pick(['Toll house', 'Ferry house']), hx + 2.5, hy + 2); }
  putNear(s, 'rowboat', rx + bank * wide * 0.36, y < H / 2 ? y + 4 : y - 5, { on: [SHALLOW, DEEP], far: 5 });
  scatter(s, 'reeds', 14, (a, b, i) => (s.grid[i] === SHALLOW && beside(i, W, H).some((j) => !wet(s.grid[j])) && Math.abs(b - y) > 2.5 ? 1 : 0), { on: [SHALLOW], tries: 90 });
  scatter(s, 'boulders', 3, (a, b, i) => (water.far[i] < wide * 0.6 && Math.abs(b - y) > 3 ? 1 : 0), { on: [SHALLOW, DEEP, ...LAND], tries: 90 });
  outcrops(s, 2, (a, b, i) => way.far[i] > 3 && water.far[i] > wide * 0.7);
  plant(s, p.trees * 0.8, (a, b, i) => (far(i) < 1.6 ? -3 : Math.min(0.2, (water.far[i] - wide / 2 - 3) * 0.08) + 0.05));
  brush(s, 0.5);
  litter(s, (a, b, i) => (way.far[i] < 2 ? 0 : 1));
  spot(s, '@ bank', cx - wide * 0.5 - W * 0.16, H - y);
  spot(s, '@ bank', cx + wide * 0.5 + W * 0.16, H - y);
}

/** Tents, horses and stores round a fire. */
function camp(s, p) {
  const { cols: W, rows: H, rng: r } = s, cx = W * 0.5 + r.range(-2, 2), cy = H * 0.5 + r.range(-1, 1), rx = Math.min(W * 0.21, 8.4), ry = Math.min(H * 0.26, 7);
  const glade = new Set(oval(s, cx, cy, rx + W * 0.09, ry + H * 0.11, 0.12));
  const trail = road(s, [off(s, 3, r.range(0.35, 0.65)), [W * 0.16, H * r.range(0.4, 0.6)], [cx - rx * 0.4, cy + 0.5]], 1.9);
  if (r.chance(0.5)) raise(s, oval(s, W * 0.86, H * (r.chance(0.5) ? 0.2 : 0.8), W * 0.13, H * 0.18));
  put(s, 'campfire', cx - 0.5, cy - 0.5);
  hold(s, Math.round(cx - 1.5), Math.round(cy - 1.5), 3, 3);
  for (const [dx, dy, rot] of [[-0.8, -2.6, 0], [-0.8, 1.9, 0], [2, -0.6, 1]]) put(s, 'log', cx + dx, cy + dy, rot, { w: 2 });
  named(s, putNear(s, 'pavilion', cx + rx, cy, { far: 4 }), 'Leader’s tent');
  const tents = r.int(5, 7);
  for (let k = 0; k < tents; k++) {
    const a = 0.62 + k / (tents - 1) * (Math.PI * 2 - 1.24) + (k > (tents - 1) / 2 ? 0.1 : -0.1), x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
    if (Math.abs(a - Math.PI) < 0.42) continue; // the way in
    putNear(s, 'tent', x, y, { rots: [facing(x, y, cx, cy)], far: 2 });
  }
  spot(s, 'Campfire', cx, cy, 1.4);
  const side = r.chance(0.5) ? 1 : -1, sx = cx - rx * 0.55, sy = cy + side * (ry + 2);
  for (const kind of ['cart', 'crates', 'barrel', 'barrel', 'sack', 'crate', 'woodpile']) putNear(s, kind, sx, sy, { far: 5, rots: [0, 1] });
  spot(s, 'Supplies', sx, sy);
  const hx = cx + rx * 0.45, hy = cy - side * (ry + 2.4);
  if (p.modern) { named(s, putNear(s, 'truck', hx, hy, { rots: [1, 3], far: 5 }), 'Trucks'); putNear(s, 'truck', hx + 4, hy, { rots: [1, 3], far: 4 }); } else {
    const rail = putNear(s, 'hitching', hx, hy, { w: 4, far: 3 });
    if (rail) { for (let k = 0; k < 3; k++) put(s, 'steed', rail.x + k * 1.4, rail.y + 1); spot(s, 'Horse lines', rail.x + 2, rail.y + 1.5); }
  }
  const [gx, gy] = part(trail.line, 0.62);
  putNear(s, 'barricade', gx, gy - 2.2, { rots: [1], far: 2 }); putNear(s, 'barricade', gx, gy + 2.2, { rots: [1], far: 2 }); putNear(s, p.modern ? 'lamp' : 'brazier', gx + 1, gy - 1.5, { far: 2 });
  spot(s, 'Sentry post', gx, gy);
  plant(s, 0.3 + p.trees * 0.7, (x, y, i) => (glade.has(i) || trail.far[i] < 1.6 ? -3 : 0.25));
  brush(s, 0.4);
  litter(s, (x, y, i) => (glade.has(i) ? 0 : 1));
}

function ruins(s, p) {
  const { cols: W, rows: H, rng: r } = s, w = Math.round(W * r.range(0.46, 0.54)), h = Math.round(H * r.range(0.6, 0.7)), x = Math.round((W - w) / 2 + r.range(-2, 2)), y = Math.round((H - h) / 2 - 1);
  const hw = Math.round(w * r.range(0.54, 0.62)), hh = Math.round(h * r.range(0.55, 0.62)), rh = Math.round(hh * r.range(0.6, 0.85)), wear = r.range(0.24, 0.4);
  s.paved = 'flags';
  const floor = (cells, worn) => lay(s, cells.filter((i) => s.noise(i % W, (i / W) | 0) * 0.6 + r() * 0.4 > worn), PAVED);
  floor(box(s, x + 1, y + 1, hw - 2, hh - 2), 0.2);
  floor(box(s, x + hw, y + 1, w - hw - 1, rh - 2), 0.28);
  floor(box(s, x + 1, y + hh, w - 2, h - hh - 1), 0.5);
  const mid = x + Math.round(hw / 2), gate = x + Math.round(w * r.range(0.3, 0.6));
  const doors = [[mid, y + hh - 1], [mid - 1, y + hh - 1], [x + hw - 1, y + Math.round(rh / 2)], [gate, y + h - 1], [gate + 1, y + h - 1], [gate - 1, y + h - 1]];
  walls(s, x, y, hw, hh, { ruin: wear, ways: doors });
  walls(s, x + hw - 1, y, w - hw + 1, rh, { ruin: wear + 0.06, ways: doors });
  walls(s, x, y + hh - 1, w, h - hh + 1, { ruin: wear + 0.14, ways: [...doors, ...Array.from({ length: hw }, (_, k) => [x + k, y + hh - 1])] });
  // a round tower on one corner
  const tx = x + w + (r.chance(0.5) ? 0 : -1), ty = y + h - 2, tr = Math.min(3.6, H * 0.16);
  const within = (a, b) => Math.hypot(a - tx, b - ty) <= tr, ring = cellsWhere(s, (a, b) => within(a, b) && !(within(a - 1, b) && within(a + 1, b) && within(a, b - 1) && within(a, b + 1))), edge = new Set(ring);
  lay(s, cellsWhere(s, (a, b, i) => within(a, b) && !edge.has(i)), PAVED);
  for (const i of ring) { const a = Math.atan2(((i / W) | 0) + 0.5 - ty, i % W + 0.5 - tx); if (a < -2.2 || a > 2.75) lay(s, [i], ROUGH); else if (s.fine(i % W, (i / W) | 0) * 0.6 + r() * 0.4 > wear * 0.9) { s.grid[i] = 7; s.busy[i] = 1; } else lay(s, [i], ROUGH); }
  // pillars down the hall
  const long = hw >= hh;
  for (let k = 2; k < (long ? hw : hh) - 2; k += 3) for (const o of [2, (long ? hh : hw) - 3]) put(s, r.chance(0.72) ? 'column' : 'rubble', long ? x + k : x + o, long ? y + o : y + k, 0, { on: [PAVED, GROUND, ROUGH] });
  putNear(s, 'fallencolumn', x + hw / 2, y + hh / 2, { rots: [0, 1], far: 3 });
  putNear(s, r.pick(['altar', 'statue', 'throne']), x + hw / 2, y + 2, { far: 2 });
  put(s, 'stepsdown', x + hw + Math.floor((w - hw - 3) / 2), y + Math.max(1, Math.floor(rh / 2) - 1), 0, { on: [PAVED, GROUND, ROUGH] });
  putNear(s, 'well', x + w * 0.62, y + hh + (h - hh) / 2, { far: 3 });
  spot(s, 'Fallen hall', x + hw / 2, y + hh / 2); spot(s, 'Steps down', x + hw + (w - hw) / 2 - 0.5, y + rh / 2); spot(s, 'Courtyard', x + w * 0.4, y + hh + (h - hh) / 2); spot(s, 'Broken tower', tx, ty);
  const way = road(s, [off(s, 2, r.range(0.3, 0.6)), [gate + r.range(-2, 2), H * 0.93], [gate + 0.5, y + h - 0.5]], 1.6);
  spot(s, 'Old road', ...part(way.line, 0.3));
  scatter(s, 'rubble', 10, (a, b, i) => ([PAVED, ROUGH].includes(s.grid[i]) ? 1 : 0), { tries: 60 });
  scatter(s, ['bush', 'reeds', 'bush'], 6, (a, b) => (a > x && a < x + w && b > y && b < y + h ? 1 : 0), { on: [GROUND, ROUGH], tries: 40 });
  plant(s, p.trees * 0.9, (a, b, i) => (way.far[i] < 1.5 ? -3 : a > x - 1 && a < x + w + 1 && b > y - 1 && b < y + h + 1 ? -0.6 : Math.hypot(a - tx, b - ty) < tr + 1 ? -3 : 0.15), [GROUND, HIGH, ROUGH]);
  brush(s, 0.5);
}

function stones(s, p) {
  const { cols: W, rows: H, rng: r } = s, cx = W * r.range(0.42, 0.5), cy = H * r.range(0.46, 0.54), R = Math.max(3.4, Math.min(H * 0.24, W * 0.18, 6.2));
  raise(s, oval(s, cx, cy, R + W * 0.08, R + H * 0.09, 0.1));
  const way = road(s, [off(s, 2, r.range(0.3, 0.7)), [cx + r.range(-5, 5), H * 0.84], [cx + r.range(-1, 1), cy + R + 1], [cx, cy + 1.6]], 1.5);
  const n = Math.round(R * 2.1), gone = r.int(0, n - 1);
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 - Math.PI / 2 + 0.2, x = cx + Math.cos(a) * R - 0.5, y = cy + Math.sin(a) * R - 0.5;
    if (way.far[Math.min(s.grid.length - 1, s.i(Math.round(x), Math.round(y)))] < 0.9) continue;
    if (k === gone) { const f = putNear(s, 'fallencolumn', x + 0.5, y + 0.5, { rots: [0, 1], far: 2 }); if (f) spot(s, 'Fallen stone', f.x + 0.5, f.y + 0.5); } else put(s, 'standing', x, y, 0, { on: [HIGH, GROUND, ROUGH] });
  }
  named(s, put(s, 'altarstone', cx - 1, cy - 0.6, 0) || putNear(s, 'altarstone', cx, cy), 'Altar stone', 1.5);
  if (r.chance(0.6)) scatter(s, ['candles', 'bonepile'], 3, (x, y) => (Math.hypot(x - cx, y - cy) < 3 ? 1 : 0), { tries: 80 });
  const bx = W * 0.82, by = H * (r.chance(0.5) ? 0.24 : 0.72);
  raise(s, oval(s, bx, by, 4.2, 3.2, 0.08));
  named(s, put(s, 'stepsdown', bx - 1, by, 0, { on: [HIGH, GROUND] }) || putNear(s, 'stepsdown', bx, by, { on: [HIGH, GROUND] }), 'Barrow');
  outcrops(s, 3, (x, y, i) => !s.high[i] && way.far[i] > 3);
  scatter(s, 'boulders', 3, (x, y, i) => (s.high[i] ? 0 : 1), { on: LAND });
  plant(s, p.trees * 0.62, (x, y, i) => (s.high[i] || way.far[i] < 1.6 ? -3 : Math.min(0.3, (Math.hypot(x - cx, y - cy) - R - 6) * 0.06)));
  brush(s, 0.45);
  spot(s, '@ approach', ...part(way.line, 0.25));
}

function pass(s, p) {
  const { cols: W, rows: H, rng: r } = s, y0 = H * r.range(0.44, 0.56), bend = H * 0.13 * (r.chance(0.5) ? 1 : -1);
  const pts = [[-2, y0 + bend], [W * 0.26, y0 - bend * 0.8], [W * 0.5, y0], [W * 0.74, y0 + bend * 0.9], [W + 2, y0 - bend * 0.5]], line = curve(pts), far = reach(s, line);
  const neck = W * r.range(0.44, 0.58), gap = (x, y) => 1.8 + Math.min(1, Math.abs(x - neck) / (W * 0.2)) * (2.2 + H * 0.05) + (s.noise(x, y) - 0.5) * 3.4;
  const beyond = cellsWhere(s, (x, y, i) => far[i] > gap(x, y));
  lay(s, beyond, ROCK);
  // a shelf above the road, reached by a scramble at one end
  const up = r.chance(0.5) ? -1 : 1, x0 = W * r.range(0.2, 0.28), x1 = W * r.range(0.62, 0.72);
  const yAt = (x) => part(line, part2(line, x))[1];
  const shelf = cellsWhere(s, (x, y, i) => x > x0 && x < x1 && (y - yAt(x)) * up > 0 && far[i] > gap(x, y) - 0.4 && far[i] < gap(x, y) + 3.1 + (s.fine(x, y) - 0.5));
  for (const i of shelf) if (s.grid[i] === ROCK || s.grid[i] === GROUND) { s.grid[i] = HIGH; s.high[i] = 1; }
  lay(s, oval(s, x0 + 0.5, yAt(x0) + up * (gap(x0, yAt(x0)) + 0.4), 1.9, 2.3, 0.2), ROUGH, { over: [ROCK, GROUND, HIGH] });
  const way = road(s, pts, 1.8, { over: [GROUND, ROUGH] });
  spot(s, 'Ledge', (x0 + x1) / 2 + 2, yAt((x0 + x1) / 2 + 2) + up * (gap((x0 + x1) / 2, y0) + 1.4)); spot(s, 'Narrows', neck, yAt(neck));
  const fx = neck < W / 2 ? W * r.range(0.72, 0.82) : W * r.range(0.16, 0.26), fy = yAt(fx);
  lay(s, oval(s, fx, fy - up * 1.6, 3.4, 2.6, 0.25), ROUGH, { over: [GROUND, ROAD, ROCK] });
  for (let k = 0; k < 4; k++) putNear(s, r.pick(['boulders', 'boulders', 'rubble']), fx + r.range(-3, 3), fy - up * r.range(0.6, 3), { far: 2, on: [ROUGH, GROUND, ROAD] });
  spot(s, 'Rockfall', fx, fy - up);
  // a cave in the north wall of the pass
  const doors = cellsWhere(s, (x, y, i) => x > 3 && x < W - 4 && y > 2 && [GROUND, ROUGH].includes(s.grid[i]) && s.grid[i + 1] === s.grid[i] && s.grid[i - W] === ROCK && s.grid[i - W + 1] === ROCK && Math.abs(x - neck) > 4 && Math.abs(x - fx) > 5);
  mouth(s, doors, 'Cave mouth', { on: [GROUND, ROUGH] });
  scatter(s, ['boulders', 'rubble', 'cairn'], 6, (x, y, i) => (way.far[i] > 1.6 ? 1 : 0), { on: [GROUND, ROUGH] });
  plant(s, p.trees * 0.42, (x, y, i) => (way.far[i] < 1.6 ? -3 : 0), [GROUND, HIGH]);
  brush(s, 0.35);
}

function swamp(s, p) {
  const { cols: W, rows: H, rng: r } = s;
  const y0 = H * r.range(0.4, 0.6), pts = [[-2, y0], [W * 0.25, y0 + r.range(-4, 4)], [W * 0.5, y0 + r.range(-3, 3)], [W * 0.75, y0 + r.range(-4, 4)], [W + 2, y0 + r.range(-3, 3)]];
  const hx = W * r.range(0.62, 0.74), hy = H * (r.chance(0.5) ? 0.24 : 0.76), dx = W * r.range(0.2, 0.32), dy = hy > H / 2 ? H * 0.22 : H * 0.78, pool = [W * 0.44, hy > H / 2 ? H * 0.24 : H * 0.76];
  const level = (x, y) => s.noise(x, y) * 0.62 + s.fine(x, y) * 0.38 + 0.42 * Math.max(0, 1 - Math.hypot(x - hx, (y - hy) * 1.2) / 6) + 0.4 * Math.max(0, 1 - Math.hypot(x - dx, (y - dy) * 1.2) / 5) - 0.5 * Math.max(0, 1 - Math.hypot(x - pool[0], y - pool[1]) / 5.5);
  lay(s, cellsWhere(s, (x, y) => level(x, y) < 0.53), SHALLOW);
  lay(s, cellsWhere(s, (x, y) => level(x, y) < 0.36), DEEP);
  const way = road(s, pts, 1.4, { uneven: 0 });
  const hut = house(s, Math.round(hx - 2), Math.round(hy - 2), 5, 4, { roof: 'thatch', door: hy > H / 2 ? 0 : 2 });
  if (hut?.door) {
    road(s, [part(way.line, part2(way.line, hx)), [hut.door[0] + 0.5, hut.door[1] + 0.5]], 1.1, { uneven: 0 });
    putNear(s, 'lamp', hut.door[0] + 1.5, hut.door[1] + 0.5, { far: 2 });
  }
  spot(s, 'Hut', hx + 0.5, hy); spot(s, 'Boardwalk', ...part(way.line, 0.42)); spot(s, 'Dry island', dx, dy);
  named(s, putNear(s, 'wreck', ...pool, { on: [DEEP, SHALLOW], rots: [0, 1, 2, 3], far: 5, w: 2, d: 4 }), 'Sunken boat');
  putNear(s, 'rowboat', hx - 4, hy, { on: [DEEP, SHALLOW], rots: [0, 1], far: 5 });
  scatter(s, 'reeds', 34, (x, y, i) => (s.grid[i] === SHALLOW ? 0.9 : 0), { on: [SHALLOW], tries: 60 });
  scatter(s, ['mushrooms', 'stump', 'skeleton', 'bonepile', 'stump'], 7, () => 1, { on: [GROUND, ROUGH] });
  scatter(s, 'log', 4, () => 1, { on: [SHALLOW, GROUND, ROUGH], w: 2, rots: [0, 1] });
  plant(s, 0.12 + p.trees * 0.6, (x, y, i) => (way.far[i] < 1.4 ? -3 : 0));
  plant(s, p.trees * 0.3, (x, y, i) => (way.far[i] < 1.4 ? -3 : 0), [SHALLOW]);
  brush(s, 0.7);
}

function shore(s, p) {
  const { cols: W, rows: H, rng: r } = s, cliff = r.chance(0.5) ? 0 : W, near = (x) => Math.max(0, 1 - Math.abs(x - cliff) / (W * 0.4));
  s.sea = true;
  const edge = (x) => H * 0.64 + (s.noise(x, 3) - 0.5) * H * 0.2 + near(x) * H * 0.04, depth = (x, y) => y - edge(x);
  lay(s, cellsWhere(s, (x, y) => depth(x, y) > 0), SHALLOW);
  lay(s, cellsWhere(s, (x, y) => depth(x, y) > 2.6 + s.fine(x, y) * 1.4), DEEP);
  const beach = (x, y) => depth(x, y) > -(5.2 + (s.noise(x, 9) - 0.5) * 4);
  lay(s, cellsWhere(s, (x, y, i) => beach(x, y) && s.grid[i] === GROUND), GROUND, { surface: 'sand' });
  lay(s, cellsWhere(s, (x, y) => near(x) > 0.3 + s.noise(x, y) * 0.34 + s.fine(x, y) * 0.1 && depth(x, y) < 3.4 * near(x) - 0.8), ROCK);
  const raised = oval(s, W / 2 + (W / 2 - cliff) * 0.62, H * 0.12, W * 0.2, H * 0.16);
  raise(s, raised);
  for (const i of raised) if (s.grid[i] === HIGH) s.surface.set(i, 'sand');
  const doors = cellsWhere(s, (x, y, i) => x > 2 && x < W - 3 && s.surface.get(i) === 'sand' && s.surface.get(i + 1) === 'sand' && s.grid[i - W] === ROCK && s.grid[i - W + 1] === ROCK);
  mouth(s, doors, 'Sea cave');
  const jx = Math.round(cliff ? W * r.range(0.16, 0.3) : W * r.range(0.7, 0.84)), j0 = Math.floor(edge(jx)) - 1;
  lay(s, box(s, jx, j0, 2, H - 2 - j0), PAVED, { surface: 'bridge-y' });
  putNear(s, 'rowboat', jx + 3, H * 0.88, { on: [SHALLOW, DEEP], far: 3 }); putNear(s, p.modern ? 'fishingboat' : 'rowboat', jx - 2, H * 0.86, { on: [SHALLOW, DEEP], far: 4 });
  spot(s, 'Jetty', jx + 1, edge(jx) + 2);
  const hx = Math.round(jx + (cliff ? 3 : -8)), hy = Math.round(edge(jx) - 9);
  if (free(s, hx, hy, 6, 4, [GROUND, HIGH, ROUGH], 0)) { house(s, hx, hy, 6, 4, { roof: 'shingle', door: 2 }); spot(s, 'Fisher’s hut', hx + 3, hy + 2); putNear(s, 'nets', hx + 6, hy + 5, { far: 3 }); putNear(s, 'barrel', hx - 0.5, hy + 4.5, { far: 3 }); }
  const wx = W * r.range(0.46, 0.56);
  named(s, putNear(s, 'wreck', wx, edge(wx) - 0.5, { on: [GROUND, SHALLOW], rots: [0, 1, 2, 3], far: 6 }), 'Wreck');
  scatter(s, ['crate', 'barrel', 'log'], 4, (x, y) => (Math.hypot(x - wx, y - edge(wx)) < 7 && beach(x, y) ? 1 : 0), { on: [GROUND], tries: 80 });
  const px = cliff ? W * 0.68 : W * 0.32;
  for (let k = 0; k < 4; k++) lay(s, oval(s, px + r.range(-4, 4), edge(px) - r.range(0.8, 3), r.range(0.8, 1.5), r.range(0.6, 1), 0.2), SHALLOW, { over: [GROUND] });
  scatter(s, 'boulders', 5, (x, y) => (Math.hypot(x - px, (y - edge(px)) * 1.3) < 7 ? 1 : 0), { on: [GROUND, SHALLOW], tries: 80 }); spot(s, 'Tide pools', px, edge(px) - 1.6);
  const trail = road(s, [off(s, 0, r.range(0.4, 0.6)), [W * 0.5, H * 0.2], [jx + 1, j0 + 0.5]], 1.4, { over: [GROUND, HIGH, ROUGH] });
  plant(s, p.trees * 0.62, (x, y, i) => (beach(x, y) || trail.far[i] < 1.5 ? -3 : 0));
  brush(s, 0.5);
  spot(s, 'Dunes', W / 2 + (W / 2 - cliff) * 0.6, H * 0.14);
}

function desert(s, p) {
  const { cols: W, rows: H, rng: r } = s, ox = W * r.range(0.26, 0.36), oy = H * r.range(0.4, 0.62), rx = W * r.range(0.72, 0.8);
  const trail = road(s, [off(s, 3, r.range(0.6, 0.8)), [W * 0.3, H * 0.76], [W * 0.6, H * r.range(0.5, 0.62)], off(s, 1, r.range(0.4, 0.6))], 1.8);
  lay(s, oval(s, rx, H * 0.2, W * 0.14, H * 0.15, 0.24), ROCK); lay(s, oval(s, rx - W * 0.17, H * 0.14, 2, 1.7, 0.2), ROCK); lay(s, oval(s, W * r.range(0.5, 0.62), H * 0.9, 3, 2, 0.24), ROCK);
  raise(s, oval(s, rx - W * 0.02, H * 0.4, W * 0.15, H * 0.1, 0.16).filter((i) => s.grid[i] === GROUND));
  lay(s, oval(s, ox, oy, W * 0.085, H * 0.11, 0.2), SHALLOW); lay(s, oval(s, ox, oy, W * 0.045, H * 0.055, 0.2), DEEP);
  // palms and green ground round the water
  for (const i of oval(s, ox, oy, W * 0.15, H * 0.2, 0.2)) {
    if (s.grid[i] !== GROUND) continue;
    if (r.chance(0.1 + p.trees * 0.34) && trail.far[i] > 1.4) { s.grid[i] = TREES; s.surface.set(i, 'palm'); } else s.surface.set(i, 'oasis');
  }
  spot(s, 'Oasis', ox, oy + H * 0.13); spot(s, '@ outcrop', rx, H * 0.4);
  for (let k = 0; k < 4; k++) { // the lee sides of dunes: soft and slow
    const x = r.range(0.08, 0.92) * W, y = r.range(0.1, 0.92) * H, R = r.range(4, 7), a0 = r.range(-0.5, 0.5);
    lay(s, cellsWhere(s, (a, b) => { const q = Math.hypot(a - x, (b - y) * 1.3), t = Math.atan2(b - y, a - x) - a0; return q > R - 0.9 - Math.cos(t) * 0.7 && q < R && Math.abs(t) < 1.25; }), ROUGH, { over: [GROUND], surface: 'dune' });
  }
  const bx = W * r.range(0.44, 0.56), by = H * r.range(0.26, 0.36);
  for (let k = 0; k < 5; k++) putNear(s, r.pick(['column', 'column', 'fallencolumn', 'statue']), bx + r.range(-4, 4), by + r.range(-2.5, 2.5), { rots: [0, 1], far: 2, on: [GROUND, ROUGH] });
  spot(s, 'Buried columns', bx, by);
  const kx = W * r.range(0.66, 0.86), ky = H * r.range(0.68, 0.84);
  putNear(s, 'skeleton', kx, ky, { far: 2 }); scatter(s, ['bonepile', 'skeleton', 'sack'], 3, (x, y) => (Math.hypot(x - kx, y - ky) < 3.5 ? 1 : 0), { tries: 80 }); spot(s, 'Bones', kx, ky);
  scatter(s, ['boulders', 'rubble'], 5, (x, y, i) => (trail.far[i] > 2 ? 1 : 0), { on: [GROUND, ROUGH] });
  plant(s, p.trees * 0.22, (x, y, i) => (trail.far[i] < 1.5 || s.surface.get(i) === 'oasis' ? -3 : -0.1));
}

// ---------- settled land ----------

function crossroads(s, p) {
  const { cols: W, rows: H, rng: r } = s, cx = W * r.range(0.44, 0.56), cy = H * r.range(0.44, 0.56), three = r.chance(0.35);
  s.road = p.modern && r.chance(0.6) ? 'gravel' : 'track';
  const a = road(s, [[-2, cy + r.range(-3, 3)], [cx * 0.5, cy + r.range(-1.5, 1.5)], [cx, cy], [cx + (W - cx) * 0.5, cy + r.range(-1.5, 1.5)], [W + 2, cy + r.range(-3, 3)]], 2.8);
  const b = road(s, [...(three ? [] : [[cx + r.range(-3, 3), -2], [cx + r.range(-1, 1), cy * 0.5]]), [cx, cy], [cx + r.range(-1.5, 1.5), cy + (H - cy) * 0.5], [cx + r.range(-3, 3), H + 2]], 2.4);
  const far = least(a.far, b.far), quarters = deal(r, [[-1, -1], [1, -1], [1, 1], [-1, 1]]), features = deal(r, ['field', p.modern ? 'garage' : 'inn', 'copse', r.pick(['gallows', 'pond', 'stones'])]);
  putNear(s, 'signpost', cx + quarters[0][0] * 2.6, cy + quarters[0][1] * 2.4, { far: 2, on: [GROUND, ROUGH] }); spot(s, 'Crossroads', cx, cy);
  const woods = [];
  quarters.forEach(([qx, qy], k) => {
    const x0 = Math.round(qx < 0 ? 2 : cx + 4), x1 = Math.round(qx < 0 ? cx - 4 : W - 2), y0 = Math.round(qy < 0 ? 1 : cy + 4), y1 = Math.round(qy < 0 ? cy - 4 : H - 1), w = x1 - x0, h = y1 - y0, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, kind = features[k];
    if (kind === 'field') {
      const fw = Math.max(5, Math.min(w, 13)), fh = Math.max(4, Math.min(h, 8)), fx = qx < 0 ? x1 - fw : x0, fy = qy < 0 ? y1 - fh : y0;
      const cells = box(s, fx, fy, fw, fh).filter((i) => far(i) > 1.9);
      lay(s, cells, FIELD, { over: LAND, surface: r.pick(['crops', 'stubble']) });
      fenceRound(s, fx, fy, fw, fh, { gaps: [[fx + 2, fy + (qy < 0 ? fh - 1 : 0), qy < 0 ? 2 : 0], [fx + 3, fy + (qy < 0 ? fh - 1 : 0), qy < 0 ? 2 : 0]] });
      putNear(s, 'scarecrow', fx + fw / 2, fy + fh / 2, { far: 2, on: [FIELD] }); putNear(s, 'haystack', fx + fw - 2, fy + 1, { far: 2, on: [FIELD] });
      spot(s, '@ field', fx + fw / 2, fy + fh / 2);
    } else if (kind === 'inn' || kind === 'garage') {
      const hw = Math.min(9, w), hh = Math.min(6, h - 1), hx = Math.round(qx < 0 ? x1 - hw : x0), hy = Math.round(qy < 0 ? y1 - hh - 1 : y0 + 1);
      if (hw < 4 || hh < 3) return;
      house(s, hx, hy, hw, hh, kind === 'inn' ? { roof: r.pick(['thatch', 'tile', 'shingle']), door: qy < 0 ? 2 : 0 } : { roof: 'flat', door: qy < 0 ? 2 : 0 });
      spot(s, kind === 'inn' ? 'Wayside inn' : 'Filling station', hx + hw / 2, hy + hh / 2);
      const fy = qy < 0 ? hy + hh + 1 : hy - 2, list = kind === 'inn' ? ['trough', 'hitching', 'barrel', 'cart', 'woodpile'] : ['fuelpump', 'fuelpump', 'car', 'barrel', 'pole'];
      for (const q of list) putNear(s, q, hx + r.range(0, hw), fy + 0.5, { far: 4, rots: ['cart', 'car'].includes(q) ? [1, 3] : [0], on: [GROUND, ROUGH] });
    } else if (kind === 'gallows') { named(s, putNear(s, p.modern ? 'deadtree' : 'gallows', x0 + (qx < 0 ? w - 3 : 2), y0 + (qy < 0 ? h - 2 : 1), { far: 4 }), p.modern ? 'Hanging tree' : 'Old gallows'); woods.push([mx, my, -0.3]); }
    else if (kind === 'pond') { lay(s, oval(s, mx, my, Math.min(5, w * 0.32), Math.min(3.4, h * 0.32), 0.18), SHALLOW, { over: LAND }); lay(s, oval(s, mx, my, Math.min(2.6, w * 0.17), Math.min(1.7, h * 0.17), 0.18), DEEP, { over: [SHALLOW] }); scatter(s, 'reeds', 8, (x, y) => (Math.hypot(x - mx, y - my) < 6 ? 1 : 0), { on: [SHALLOW], tries: 90 }); spot(s, 'Pond', mx, my); }
    else if (kind === 'stones') { for (let q = 0; q < 5; q++) put(s, 'standing', mx + Math.cos(q * 1.26) * 2.4, my + Math.sin(q * 1.26) * 2.1); spot(s, 'Old stones', mx, my); } else { woods.push([mx, my, 1.7]); spot(s, 'Copse', mx, my); }
  });
  plant(s, 0.1 + p.trees * 0.5, (x, y, i) => (far(i) < 1.9 ? -3 : woods.reduce((sum, [wx, wy, v]) => sum + v * Math.max(0, 1 - Math.hypot(x - wx, (y - wy) * 1.3) / 8), -0.1)));
  brush(s, 0.45);
  if (p.modern) for (let x = 3; x < W; x += 9) putNear(s, 'pole', x, cy - 3.2, { far: 2, on: [GROUND, ROUGH] });
  scatter(s, ['bush', 'boulders', 'stump'], 6, (x, y, i) => (far(i) > 2.4 ? 1 : 0), { on: LAND });
}

function farm(s, p) {
  const { cols: W, rows: H, rng: r } = s, yr = H * 0.9, yx = W * r.range(0.3, 0.36), yy = H * 0.5;
  s.road = p.modern && r.chance(0.5) ? 'gravel' : 'track';
  const lane = road(s, [[-2, yr], [W * 0.4, yr + r.range(-1, 1)], [W + 2, yr + r.range(-1, 1)]], 2.4), drive = road(s, [[yx + 2, yr], [yx + 1, H * 0.74], [yx, yy + 1]], 1.8);
  lay(s, oval(s, yx, yy, W * 0.15, H * 0.19, 0.12), GROUND, { over: [GROUND, ROAD], surface: 'yard' });
  const top = Math.round(H * 0.12), under = top + 6;
  house(s, Math.round(yx - 4), top, 8, 5, { roof: r.pick(p.modern ? ['shingle', 'tile'] : ['thatch', 'tile']), door: 2 });
  spot(s, 'Farmhouse', yx, H * 0.12 + 2.5);
  const by = Math.max(under, Math.round(yy - 3)), barn = house(s, 2, by, Math.round(Math.min(7, yx - W * 0.13)), Math.min(8, Math.round(yr - 2.5 - by)), { roof: p.modern ? 'tin' : 'shingle', door: 1, chimney: false, ridge: 'y' });
  if (barn) spot(s, 'Barn', barn.x + barn.w / 2, barn.y + barn.h / 2);
  if (p.modern) house(s, 3, Math.round(yy + 6), 3, 3, { roof: 'round', door: -1, chimney: false }); else put(s, 'haystack', 3, yy + 7);
  // two fields and an orchard, fenced
  const fx = Math.round(W * 0.54), fw = W - fx - 1, f1 = Math.round(H * 0.42);
  lay(s, box(s, fx, 2, fw, f1 - 3), FIELD, { surface: 'crops' }); fenceRound(s, fx, 2, fw, f1 - 3, { gaps: [[fx, Math.round(H * 0.2), 3], [fx, Math.round(H * 0.2) + 1, 3]] });
  const f2 = Math.round(H * 0.8) - f1 - 1, ow = Math.round(fw * 0.5);
  lay(s, box(s, fx + ow, f1 + 1, fw - ow, f2), FIELD, { surface: 'stubble' }); fenceRound(s, fx + ow, f1 + 1, fw - ow, f2, { gaps: [[fx + ow + 2, f1 + f2, 2], [fx + ow + 3, f1 + f2, 2]] });
  putNear(s, 'scarecrow', fx + fw * 0.5, f1 * 0.5, { on: [FIELD], far: 3 });
  for (const [a, b] of [[fx + ow + 3, f1 + 4], [fx + ow + fw * 0.35, f1 + f2 - 3]]) putNear(s, 'haystack', a, b, { on: [FIELD], far: 3 });
  for (let b = f1 + 2; b < f1 + f2; b += 2) for (let a = fx + 1; a < fx + ow - 1; a += 2) if (r.chance(0.9)) { s.grid[s.i(a, b)] = TREES; s.surface.set(s.i(a, b), 'orchard'); }
  spot(s, '@ field', fx + fw * 0.5, f1 * 0.42); spot(s, 'Orchard', fx + ow * 0.5, f1 + f2 * 0.5); spot(s, 'Farmyard', yx, yy);
  for (const kind of ['well', p.modern ? 'truck' : 'cart', 'trough', 'hay', 'hay', 'woodpile', 'beehive', 'barrel', 'sack', 'bucket']) putNear(s, kind, yx + r.range(-5, 5), yy + r.range(-3.5, 3.5), { far: 4, rots: ['cart', 'truck'].includes(kind) ? [0, 1] : [0], on: [GROUND] });
  lay(s, box(s, Math.round(yx + 4), Math.round(H * 0.12), 4, 4), FIELD, { over: LAND, surface: 'crops' });
  if (r.chance(0.6)) { lay(s, oval(s, W * 0.12, H * 0.14, 3.6, 2.4, 0.2), SHALLOW, { over: LAND }); spot(s, 'Pond', W * 0.12, H * 0.14); }
  const far = least(lane.far, drive.far);
  plant(s, p.trees * 0.45, (x, y, i) => (far(i) < 1.8 || s.surface.has(i) || (Math.abs(x - yx) < W * 0.17 && Math.abs(y - yy) < H * 0.24) ? -3 : -0.02));
  brush(s, 0.35);
  if (p.modern) for (let x = 4; x < W; x += 10) putNear(s, 'pole', x, yr - 2.4, { far: 1.5, on: [GROUND, ROUGH] });
}

function graveyard(s, p) {
  const { cols: W, rows: H, rng: r } = s, x = Math.round(W * 0.1), y = Math.round(H * 0.07), w = W - x * 2, h = Math.round(H * 0.76), gx = Math.round(x + w * r.range(0.42, 0.56));
  s.paved = 'flags';
  const lane = road(s, [[-2, H * 0.93], [W * 0.5, H * 0.92 + r.range(-0.6, 0.6)], [W + 2, H * 0.93]], 2.2);
  const cw = 6, ch = Math.min(8, Math.round(h * 0.4)), cx0 = gx - 2, chapel = house(s, cx0, y + 2, cw, ch, { roof: 'slate', door: 2, ridge: 'y', chimney: false });
  if (chapel) spot(s, 'Chapel', cx0 + cw / 2, y + 2 + ch / 2);
  const cross = y + 2 + ch + 2, path = road(s, [[gx + 1, H * 0.92], [gx + 1, y + h], [gx + 1, cross]], 2, { uneven: 0.1 }), side = road(s, [[x + 2, cross + 0.5], [gx + 1, cross + 0.5], [x + w - 2, cross + 0.5]], 1.4, { uneven: 0.2 });
  walls(s, x, y, w, h, { ruin: 0.12, ways: [[gx, y + h - 1], [gx + 1, y + h - 1], [gx - 1, y + h - 1], [gx + 2, y + h - 1]].slice(0, 3) });
  spot(s, 'Gate', gx + 1, y + h - 0.5);
  const mx = r.chance(0.5) ? x + 2 : x + w - 7, my = y + 2; house(s, mx, my, 5, 4, { roof: 'stone', door: 2, chimney: false }); spot(s, p.modern ? 'Family vault' : 'Mausoleum', mx + 2.5, my + 2);
  put(s, 'statue', gx + 3, cross + 1); put(s, 'statue', gx - 2, cross + 1);
  const open = r.pick([-1, 1]), ogx = gx + 1 + open * Math.round(w * 0.22), ogy = Math.round((cross + y + h) / 2);
  named(s, putNear(s, 'opengrave', ogx, ogy, { far: 3, on: [GROUND] }), 'Open grave'); putNear(s, 'toolrack', ogx + 2, ogy - 1, { far: 2, on: [GROUND] });
  const far = least(path.far, side.far);
  for (let b = y + 2; b < y + h - 2; b += 2) for (let a = x + 2; a < x + w - 2; a += 2) if (far(s.i(a, b)) > 1.3 && r.chance(0.8)) put(s, r.chance(0.05) ? 'tomb' : 'grave', a, b, 0, { on: [GROUND] });
  spot(s, 'Old graves', gx + 1 - open * w * 0.26, (cross + y + h) / 2);
  const yews = [[x + 3, y + h - 4], [x + w - 4, y + h - 4], [x + w * 0.5 + (mx < W / 2 ? 9 : -9), y + 3]];
  yews.forEach(([a, b]) => putNear(s, r.chance(0.5) ? 'tree' : 'deadtree', a, b, { far: 3, on: [GROUND] }));
  plant(s, 0.1 + p.trees * 0.75, (a, b, i) => (lane.far[i] < 1.8 || path.far[i] < 1.8 || (a > x - 0.5 && a < x + w + 0.5 && b > y - 0.5 && b < y + h + 0.5) ? -3 : 0.2));
  brush(s, 0.4);
}

const SHOPS = {
  old: ['Tavern', 'Bakery', 'Smithy', 'General store', 'Apothecary', 'Tailor', 'Cobbler', 'Candlemaker', 'Lodging house', 'Moneylender', 'Barber', 'Potter', 'Weaver', 'Butcher', 'Scribe'],
  new: ['Drugstore', 'Diner', 'Bank', 'Hotel', 'Barber shop', 'Pawnshop', 'Grocer', 'Movie house', 'Boarding house', 'Bookshop', 'Newspaper office', 'Billiard hall', 'Laundry', 'Garage', 'Tailor'],
};
const ROOFS = { old: ['tile', 'tile', 'slate', 'shingle'], new: ['flat', 'flat', 'tar', 'slate'] };

/** Buildings side by side along a street. `front` is the line their fronts
 *  stand on and `side` the way they face (0 north … 3 west). */
function terrace(s, p, { from, to, front, deep, side, names, gapAt = [], roofs = ROOFS[p.modern ? 'new' : 'old'], label = true }) {
  const { rng: r } = s, made = [], flat = side % 2 === 0;
  let q = from;
  while (q < to) {
    const gap = gapAt.find(([a, n]) => q >= a - 2 && q < a + n);
    if (gap) { q = gap[0] + gap[1]; continue; }
    const next = Math.min(to, ...gapAt.filter(([a]) => a > q).map(([a]) => a));
    if (next - q < 3) { q = next; continue; } // too narrow for a house
    let w = r.int(6, 9);
    if (next - q - w < 4) w = next - q;
    if (w > 12) w = Math.round(w / 2);
    const d = deep + r.int(-1, 1), [x, y, bw, bh] = side === 2 ? [q, front - d, w, d] : side === 0 ? [q, front, w, d] : side === 1 ? [front - d, q, d, w] : [front, q, d, w];
    const b = house(s, x, y, bw, bh, { roof: r.pick(roofs), door: side, ridge: flat ? (bw > bh ? 'x' : 'y') : (bh > bw ? 'y' : 'x'), name: names.shift() || '' });
    if (b) { made.push(b); if (label && b.name) { const c = [Math.max(0, x), Math.max(0, y), Math.min(s.cols, x + bw), Math.min(s.rows, y + bh)]; if (c[2] - c[0] > 3 && c[3] - c[1] > 1) spot(s, b.name, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2); } }
    q += w;
  }
  return made;
}
/** Things by the doors and along the walls of a street. */
const CLUTTER = { old: ['barrel', 'crate', 'crates', 'sack', 'barrel', 'bench', 'woodpile', 'basket'], new: ['bin', 'crate', 'bench', 'mailbox', 'hydrant', 'bin', 'plant', 'crates'] };

function street(s, p) {
  const { cols: W, rows: H, rng: r } = s, modern = p.modern, walk = modern ? 2 : 1, wide = modern ? 6 : 5, top = Math.round(H / 2 - wide / 2), era = modern ? 'new' : 'old';
  s.road = modern ? 'asphalt' : 'cobble'; s.paved = 'paving'; s.sharp = true;
  lay(s, box(s, 0, top - walk, W, wide + walk * 2), PAVED); lay(s, box(s, 0, top, W, wide), ROAD); s.ways.push({ line: [[-1, top + wide / 2], [W / 2, top + wide / 2], [W + 1, top + wide / 2]], width: wide });
  const names = deal(r, SHOPS[era]), a1 = r.int(Math.round(W * 0.24), Math.round(W * 0.42)), a2 = r.int(Math.round(W * 0.58), Math.round(W * 0.76)), big = r.chance(0.5), deep = Math.min(9, top - walk - 1);
  const north = [[a1, 2]], south = [[a2, big ? 5 : 2]];
  terrace(s, p, { from: -r.int(0, 4), to: W, front: top - walk, deep, side: 2, names, gapAt: north });
  terrace(s, p, { from: -r.int(0, 4), to: W, front: top + wide + walk, deep, side: 0, names, gapAt: south });
  lay(s, box(s, a1, 0, 2, top - walk), ROAD, { surface: modern ? '' : 'earth', over: [GROUND] }); spot(s, 'Alley', a1 + 1, top * 0.4);
  if (big) { lay(s, box(s, a2, top + wide, 5, H), PAVED, { over: [GROUND, PAVED] }); lay(s, box(s, a2 + 1, top + wide, 3, H), ROAD); spot(s, 'Side street', a2 + 2.5, H - 3); } else { lay(s, box(s, a2, top + wide + walk, 2, H), ROAD, { surface: modern ? '' : 'earth', over: [GROUND] }); spot(s, 'Back alley', a2 + 1, H - 3); }
  // back yards behind the houses
  lay(s, cellsWhere(s, (x, y, i) => s.grid[i] === GROUND), GROUND, { surface: 'yard' });
  scatter(s, ['privy', 'woodpile', 'barrel', 'washtub', 'laundry'], 7, (x, y, i) => (s.surface.get(i) === 'yard' ? 1 : 0), { on: [GROUND], tries: 80 });
  for (const y of [top - 1, top + wide]) for (let x = 3 + r.int(0, 3); x < W - 1; x += 8) put(s, 'lamppost', x, y, 0, { on: [PAVED] });
  for (const [y, dir] of [[top - walk, 0], [top + wide + walk - 1, 2]]) scatter(s, CLUTTER[era], Math.round(W / 6), (a, b) => (Math.floor(b) === y ? 1 : 0), { on: [PAVED], rots: [dir], tries: 200 });
  scatter(s, CLUTTER[era], 6, (x, y) => ((x > a1 && x < a1 + 2 && y < top - walk - 1) || (x > a2 && x < a2 + 2 && y > top + wide + walk + 1) ? 1 : 0), { on: [ROAD], tries: 200 });
  if (modern) for (const [y, rots] of [[top, [1]], [top + wide - 2, [3]]]) scatter(s, ['car', 'car', 'truck'], r.int(1, 3), (x, b) => (Math.floor(b) === y && Math.abs(x - a1) > 3 && Math.abs(x - a2 - 2) > 5 ? 1 : 0), { on: [ROAD], rots, tries: 300 });
  else { scatter(s, 'cart', 1, (x, y) => (y > top && y < top + 2 ? 1 : 0), { on: [ROAD], rots: [1, 3], tries: 300 }); scatter(s, 'steed', 2, (x, y) => (y > top && y < top + wide ? 1 : 0), { on: [ROAD], rots: [0, 1, 2, 3], tries: 100 }); scatter(s, 'marketstall', 2, (x, y) => (y > top - 1 && y < top + 1 ? 1 : 0), { on: [ROAD], tries: 200 }); }
}

function market(s, p) {
  const { cols: W, rows: H, rng: r } = s, era = p.modern ? 'new' : 'old', x0 = Math.round(W * 0.18), x1 = Math.round(W * 0.82), y0 = Math.round(H * 0.24), y1 = Math.round(H * 0.78);
  s.road = p.modern ? 'asphalt' : 'cobble'; s.paved = p.modern ? 'paving' : 'cobble'; s.sharp = true;
  lay(s, box(s, 0, 0, W, H), PAVED);
  const names = deal(r, SHOPS[era]), n1 = r.int(x0 + 1, Math.round(W * 0.34)), e1 = r.int(y0 + 2, y1 - 6), w1 = r.int(y0 + 2, y1 - 6), s1 = r.int(Math.round(W * 0.6), x1 - 4);
  const hall = Math.round((x0 + x1) / 2 - 1);
  house(s, hall - 5, y0 - 9, 11, 9, { roof: 'slate', door: 2, ridge: 'x', name: 'Town hall' }); spot(s, p.modern ? 'Town hall' : 'Guildhall', hall + 0.5, Math.max(2, y0 - 4));
  terrace(s, p, { from: -1, to: hall - 5, front: y0, deep: 8, side: 2, names, gapAt: [[n1, 3]] }); terrace(s, p, { from: hall + 6, to: W + 1, front: y0, deep: 8, side: 2, names });
  terrace(s, p, { from: -1, to: W + 1, front: y1, deep: 8, side: 0, names, gapAt: [[s1, 3]] });
  terrace(s, p, { from: y0, to: y1, front: x0, deep: 8, side: 1, names, gapAt: [[w1, 3]] }); terrace(s, p, { from: y0, to: y1, front: x1, deep: 8, side: 3, names, gapAt: [[e1, 3]] });
  for (const [x, y, w, h] of [[n1, 0, 3, y0], [s1, y1, 3, H - y1], [0, w1, x0, 3], [x1, e1, W - x1, 3]]) lay(s, box(s, x, y, w, h), ROAD, { over: [PAVED] });
  spot(s, '@ street', n1 + 1.5, 2); spot(s, '@ street', s1 + 1.5, H - 2);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 - 0.5, heart = r.pick(['fountain', 'fountain', 'monument', 'well']);
  named(s, putNear(s, heart, cx, cy, { far: 3 }), { fountain: 'Fountain', monument: 'Monument', well: 'Town well' }[heart]); hold(s, Math.round(cx - 3), Math.round(cy - 3), 6, 6);
  let stalls = 0;
  for (const y of [y0 + 3, y1 - 5]) for (let x = x0 + 3; x < x1 - 4; x += r.pick([3, 3, 4])) if (r.chance(0.86) && put(s, 'marketstall', x, y, y < cy ? 0 : 2, { on: [PAVED] })) stalls++;
  for (const x of [x0 + 4, x1 - 6]) for (let y = y0 + 6; y < y1 - 7; y += 3) if (r.chance(0.8) && put(s, 'marketstall', x, y, x < cx ? 3 : 1, { on: [PAVED] })) stalls++;
  if (stalls) spot(s, 'Market stalls', x0 + 5, y1 - 4);
  scatter(s, p.modern ? ['crate', 'crates', 'bin', 'sack'] : ['crate', 'barrel', 'sack', 'crates', 'basket', 'hay'], 14, (x, y) => (x > x0 + 1 && x < x1 - 1 && y > y0 + 1 && y < y1 - 1 ? 1 : 0), { on: [PAVED], tries: 60 });
  putNear(s, p.modern ? 'truck' : 'cart', x1 - 4, y0 + 7, { far: 4, rots: [0, 1] }); putNear(s, p.modern ? 'car' : 'gallows', x0 + 9, cy, { far: 4, rots: [0] });
  for (const [x, y] of [[x0, y0], [x1 - 1, y0], [x0, y1 - 1], [x1 - 1, y1 - 1]]) putNear(s, 'lamppost', x + 0.5, y + 0.5, { far: 3, on: [PAVED] });
}

function alleys(s, p) {
  const { cols: W, rows: H, rng: r } = s, era = p.modern ? 'new' : 'old', blocks = [];
  s.road = p.modern ? 'asphalt' : 'cobble'; s.paved = 'paving'; s.sharp = true;
  lay(s, box(s, 0, 0, W, H), ROAD);
  const split = (x, y, w, h, deep) => {
    const flat = w > h * 1.15 || (w > h * 0.85 && r.chance(0.5)), size = flat ? w : h;
    if (size < 14 || (w <= 10 && h <= 9)) { blocks.push({ x, y, w, h }); return; }
    const lane = deep === 0 ? 3 : 2, at = Math.round(size * r.range(0.38, 0.62) - lane / 2);
    if (flat) { split(x, y, at, h, deep + 1); split(x + at + lane, y, w - at - lane, h, deep + 1); } else { split(x, y, w, at, deep + 1); split(x, y + at + lane, w, h - at - lane, deep + 1); }
  };
  split(-3, -3, W + 6, H + 6, 0);
  const inner = blocks.filter((b) => b.x > 0 && b.y > 0 && b.x + b.w < W && b.y + b.h < H).sort((a, b) => a.w * a.h - b.w * b.h), yards = new Set((inner.length ? inner : blocks).slice(0, blocks.length > 9 ? 2 : 1)), names = deal(r, SHOPS[era]);
  let yard = null;
  for (const b of blocks) {
    if (yards.has(b)) {
      lay(s, box(s, b.x, b.y, b.w, b.h), GROUND, { surface: 'yard' });
      const door = r.int(b.x + 1, b.x + b.w - 3); walls(s, b.x, b.y, b.w, b.h, { ruin: 0.06, ways: [[door, b.y + b.h - 1], [door + 1, b.y + b.h - 1]] });
      const mx = b.x + b.w / 2, my = b.y + b.h / 2; spot(s, yard ? 'Woodyard' : 'Courtyard', mx, my);
      for (const kind of yard ? ['woodpile', 'crates', 'cart', 'barrel', 'crate'] : ['well', 'laundry', 'washtub', 'crates', 'barrel']) putNear(s, kind, mx + r.range(-2, 2), my + r.range(-2, 2), { far: 4, on: [GROUND] });
      yard ||= b; continue;
    }
    const cut = b.w > 9 && r.chance(0.6) ? Math.round(b.w / 2) : 0; // two houses back to back
    for (const [x, w] of cut ? [[b.x, cut], [b.x + cut, b.w - cut]] : [[b.x, b.w]]) {
      const sides = [0, 1, 2, 3].filter((d) => !(cut && ((d === 1 && x === b.x) || (d === 3 && x !== b.x))) && s.inside(...[[x + 1, b.y - 1], [x + w, b.y + 1], [x + 1, b.y + b.h], [x - 1, b.y + 1]][d]));
      const made = house(s, x, b.y, w, b.h, { roof: r.pick(ROOFS[era]), door: sides.length ? r.pick(sides) : -1, name: names.shift() || '' });
      if (made?.door && s.spots.length < 7 && r.chance(0.5) && made.name) spot(s, made.name, (Math.max(0, x) + Math.min(W, x + w)) / 2, (Math.max(0, b.y) + Math.min(H, b.y + b.h)) / 2);
    }
  }
  const lanes = cellsWhere(s, (x, y, i) => s.grid[i] === ROAD && x > 3 && x < W - 3 && y > 3 && y < H - 3), dead = lanes.length ? r.pick(lanes) : 0, dx = dead % W, dy = (dead / W) | 0;
  putNear(s, 'barricade', dx + 0.5, dy + 0.5, { rots: [0, 1], far: 3, on: [ROAD] }); putNear(s, 'crates', dx + 0.5, dy + 0.5, { far: 3, on: [ROAD] }); spot(s, 'Blocked alley', dx + 0.5, dy + 0.5);
  const drain = lanes.filter((i) => Math.hypot(i % W - dx, ((i / W) | 0) - dy) > 9); if (drain.length) { const i = r.pick(drain); const g = putNear(s, 'grate', i % W + 0.5, ((i / W) | 0) + 0.5, { far: 2, on: [ROAD] }); if (g) spot(s, 'Sewer grate', g.x + 0.5, g.y + 0.5); }
  const wall = (x, y, i) => (beside(i, W, H).some((j) => s.grid[j] === BUILDING) ? 1 : 0);
  scatter(s, [...CLUTTER[era], 'ladder'], Math.round(W * H / 55), wall, { on: [ROAD], tries: 40 });
  scatter(s, 'lamppost', 3, wall, { on: [ROAD], tries: 60 });
}

function park(s, p) {
  const { cols: W, rows: H, rng: r } = s, cx = W * r.range(0.44, 0.56), cy = H * r.range(0.44, 0.54);
  s.road = 'gravel'; s.paved = 'paving';
  const px = W * (r.chance(0.5) ? 0.24 : 0.77), py = H * (r.chance(0.5) ? 0.28 : 0.72);
  lay(s, oval(s, px, py, W * 0.13, H * 0.16, 0.24), SHALLOW); lay(s, oval(s, px, py, W * 0.085, H * 0.1, 0.2), DEEP); spot(s, 'Pond', px, py);
  lay(s, oval(s, cx, cy, 4.6, 4.2, 0.02), PAVED);
  const ways = [0, 1, 2, 3].map((side) => { const t = side % 2 ? cy / H : cx / W, [ex, ey] = off(s, side, t + r.range(-0.12, 0.12)); return road(s, [[ex, ey], [(ex + cx) / 2 + r.range(-3, 3), (ey + cy) / 2 + r.range(-2, 2)], [cx, cy]], 1.9, { uneven: 0.1, over: [GROUND, HIGH, ROUGH] }); });
  const far = least(...ways.map((w) => w.far));
  named(s, put(s, 'gazebo', cx - 2, cy - 2), 'Bandstand');
  const mx = W - px, my = H - py, lawn = [mx, my];
  named(s, putNear(s, 'monument', mx, my, { far: 3, on: [GROUND] }), 'Monument');
  for (const [dx, dy] of [[-2.5, -1], [2.5, -1], [-2.5, 1.5], [2.5, 1.5]]) putNear(s, 'flowers', mx + dx, my + dy, { far: 1.5, on: [GROUND] });
  const gx = W - px, gy = py; for (let k = 0; k < 6; k++) put(s, 'hedge', gx - 3 + (k % 3) * 2, gy + (k < 3 ? -2 : 2), 0, { on: [GROUND] }); for (let k = 0; k < 5; k++) put(s, 'flowers', gx - 2.5 + k, gy, 0, { on: [GROUND] }); spot(s, 'Flower garden', gx, gy);
  for (const way of ways) for (const t of [0.35, 0.62]) { const [x, y] = part(way.line, t); putNear(s, 'bench', x + r.pick([-1.6, 1.6]), y + r.pick([-1.6, 1.6]), { far: 2, on: [GROUND], rots: [0, 1, 2, 3] }); putNear(s, 'lamppost', x + 1.4, y - 1.4, { far: 2, on: [GROUND] }); }
  scatter(s, p.modern ? ['picnic', 'bin'] : ['statue', 'bush'], 4, (x, y, i) => (far(i) > 2 ? 1 : 0), { on: [GROUND] });
  fenceRound(s, 0, 0, W, H, { kind: 'iron', gaps: [] }); // the gates are where the paths cross it
  ['@ gate', '@ gate'].forEach((name, k) => { const [x, y] = part(ways[k * 2].line, 0.12); spot(s, name, x, y); });
  plant(s, 0.06 + p.trees * 0.52, (x, y, i) => (far(i) < 1.5 || Math.hypot(x - cx, y - cy) < 5.6 || Math.hypot(x - lawn[0], y - lawn[1]) < 4 || Math.hypot(x - gx, y - gy) < 4.6 ? -3 : 0));
  scatter(s, ['bush', 'flowers'], 8, (x, y, i) => (far(i) > 1.5 && far(i) < 3 ? 1 : 0), { on: [GROUND] });
}

function docks(s, p) {
  const { cols: W, rows: H, rng: r } = s, quay = Math.round(H * 0.5), era = p.modern ? 'new' : 'old', wt = Math.max(4, Math.round(H * 0.3));
  s.road = p.modern ? 'asphalt' : 'cobble'; s.paved = p.modern ? 'concrete' : 'paving'; s.sharp = true; s.sea = true;
  lay(s, box(s, 0, 0, W, quay), PAVED); lay(s, box(s, 0, quay, W, H - quay), DEEP); lay(s, box(s, 0, wt, W, 3), ROAD);
  const gap = r.int(Math.round(W * 0.42), Math.round(W * 0.56));
  const big = p.modern ? ['tin', 'tar', 'flat'] : ['slate', 'shingle', 'tile'];
  const left = house(s, -2, wt - 9, gap - 1, 9, { roof: r.pick(big), door: 2, chimney: false }), right = house(s, gap + 3, wt - 8, Math.round((W - gap) * 0.52), 8, { roof: r.pick(big), door: 2, chimney: false });
  if (left) spot(s, 'Warehouse', gap / 2, Math.max(2, wt - 4)); if (right) spot(s, p.modern ? 'Cold store' : 'Net loft', right.x + right.w / 2, Math.max(2, wt - 4));
  const ox = right ? right.x + right.w + 2 : W - 8; house(s, ox, wt - 6, Math.min(7, W - ox + 2), 6, { roof: ROOFS[era][0], door: 2 }); if (W - ox > 4) spot(s, 'Harbor office', Math.min(W - 3, ox + 3), Math.max(2, wt - 3));
  lay(s, box(s, gap - 3 + 0, 0, 6, wt), ROAD, { over: [PAVED] });
  const p1 = Math.round(W * r.range(0.14, 0.24)), p2 = Math.round(W * r.range(0.62, 0.72)), len = H - quay;
  lay(s, box(s, p1, quay, 3, Math.round(len * r.range(0.7, 0.85))), PAVED, { surface: 'bridge-y' }); lay(s, box(s, p2, quay, 3, Math.round(len * r.range(0.75, 0.95))), PAVED, { surface: 'bridge-y' });
  spot(s, 'Long pier', p2 + 1.5, quay + len * 0.5);
  const sea = { on: [DEEP] }, ship = len >= 13 ? put(s, 'ship', p1 + 4, quay + 1, 0, sea) : null;
  if (ship) spot(s, 'Moored ship', ship.x + 2, ship.y + 7); else { const b = putNear(s, 'fishingboat', p1 + 5, quay + len * 0.4, { ...sea, far: 3, rots: [0, 2] }); if (b) spot(s, 'Moored boat', b.x + 1, b.y + 2.5); }
  putNear(s, 'fishingboat', p2 + 4.5, quay + len * 0.45, { ...sea, far: 4, rots: [0, 2] }); putNear(s, 'fishingboat', p2 - 2, quay + len * 0.5, { ...sea, far: 3, rots: [0, 2] });
  scatter(s, 'rowboat', 3, (x, y) => (Math.abs(y - quay - 1) < 1.5 || Math.abs(x - p1 + 1) < 1.5 ? 1 : 0), { on: [DEEP], rots: [0, 1], tries: 90 });
  const kx = Math.round(ship ? ship.x + 1 : (p1 + p2) / 2); named(s, [0, 1, -1, 2, -2, 3, -3, 5, -5].reduce((got, d) => got || put(s, 'crane', kx + d, quay - 3, 2, { on: [PAVED, ROAD] }), null), 'Crane');
  for (let x = 2; x < W; x += 5) put(s, 'bollard', x, quay - 1, 1, { on: [PAVED] });
  scatter(s, ['crates', 'crate', 'barrel', 'sack', 'crates', 'nets', 'ropes', 'barrel'], Math.round(W * 0.5), (x, y) => (y > wt + 3 && y < quay - 1 ? 1 : 0), { on: [PAVED], tries: 40 });
  scatter(s, ['crate', 'barrel', 'nets'], 5, (x, y) => (y > quay ? 1 : 0), { on: [PAVED], tries: 80 });
  putNear(s, p.modern ? 'truck' : 'cart', gap + 0.5, wt + 1.5, { far: 5, rots: [1, 3], on: [ROAD] }); if (p.modern) putNear(s, 'car', W * 0.85, wt + 1.5, { far: 5, rots: [1, 3], on: [ROAD] });
  for (let x = 6; x < W; x += 11) put(s, 'lamppost', x, wt + 3, 0, { on: [PAVED] });
}

/** A cave in a rock wall, with nothing standing in its way in. */
function mouth(s, doors, name, opts) {
  if (!doors.length) return;
  const i = s.rng.pick(doors), x = i % s.cols, y = (i / s.cols) | 0;
  if (!put(s, 'cavemouth', x, y, 0, opts)) return;
  spot(s, name, x + 1, y + 1.4);
  for (let b = 1; b < 5; b++) for (let a = -1; a < 3; a++) if (s.at(x + a, y + b) === GROUND) s.busy[(y + b) * s.cols + x + a] = 1;
}

function railyard(s, p) {
  const { cols: W, rows: H, rng: r } = s, y0 = Math.max(6, Math.round(H * 0.3)), tracks = Math.max(2, Math.min(6, Math.floor((H - y0 - 6) / 3)));
  s.road = 'asphalt'; s.paved = 'concrete'; s.sharp = true;
  lay(s, box(s, 0, y0 - 1, W, tracks * 3 + 1), GROUND, { surface: 'ballast' });
  const ex = Math.round(W * 0.8), rails = Array.from({ length: tracks }, (_, k) => y0 + k * 3);
  const ends = rails.map((y, k) => { const end = k && k < tracks - 1 && r.chance(0.5) ? Math.round(W * r.range(0.62, 0.78)) : W; s.lines.push({ kind: 'rail', pts: [[-1, y + 1], [end, y + 1]] }); return end; });
  lay(s, box(s, 0, y0 - 4, Math.round(W * 0.56), 3), PAVED); spot(s, 'Platform', W * 0.24, y0 - 2.5);
  house(s, Math.round(W * 0.08), y0 - 10, Math.round(W * 0.34), 6, { roof: 'slate', door: 2 }); spot(s, 'Station', W * 0.25, Math.max(2, y0 - 7));
  lay(s, box(s, Math.round(W * 0.6), 0, 5, y0 - 1), ROAD); spot(s, 'Yard gate', W * 0.6 + 2.5, 2);
  house(s, ex, y0 - 7, W - ex + 2, 5, { roof: 'tin', door: 3, chimney: false }); spot(s, 'Tool shed', (ex + W) / 2, y0 - 4.5);
  let cars = null;
  for (const [k, y] of rails.entries()) for (let x = r.int(1, 8); x < Math.min(W - 6, ends[k] - 5);) { if (r.chance(0.46)) { const c = put(s, 'boxcar', x, y, 1, { on: [GROUND] }); if (c) { cars ||= c; x += 5; continue; } } x += r.int(4, 8); }
  if (cars) spot(s, 'Boxcars', cars.x + 2.5, cars.y + 1);
  const by = y0 + tracks * 3, coal = W * r.range(0.24, 0.36);
  lay(s, oval(s, coal, by + 3.2, 4.6, 2, 0.2), ROUGH, { surface: 'coal' }); scatter(s, 'coal', 8, (x, y) => (Math.hypot(x - coal, y - by - 3) < 4.5 ? 1 : 0), { on: [ROUGH], tries: 90 }); spot(s, 'Coal heap', coal, by + 3);
  const sig = house(s, Math.round(W * 0.56), by + 1, 5, 4, { roof: 'shingle', door: 0 }); if (sig) spot(s, 'Signal box', sig.x + 2.5, sig.y + 2);
  putNear(s, 'watertower', W * 0.76, by + 2.5, { far: 3, w: 3, d: 3 });
  const hole = r.int(Math.round(W * 0.8), W - 4); fence(s, [[0, H - 1], [hole, H - 1]], 'iron'); fence(s, [[hole + 2, H - 1], [W, H - 1]], 'iron'); spot(s, 'Gap in the fence', hole + 1, H - 1.4);
  scatter(s, ['crates', 'barrel', 'crate', 'trunk'], 9, (x, y, i) => (s.grid[i] === PAVED ? 1 : 0), { on: [PAVED], tries: 60 }); scatter(s, 'bench', 2, (x, y, i) => (s.grid[i] === PAVED ? 1 : 0), { on: [PAVED], tries: 60 });
  scatter(s, ['bin', 'crate', 'rubble', 'pole'], 8, (x, y) => (y > by + 0.5 ? 1 : 0), { on: [GROUND], tries: 60 });
  putNear(s, 'truck', W * 0.6 + 2.5, y0 - 5, { far: 4, on: [ROAD] });
  for (let x = 4; x < W; x += 9) put(s, 'lamppost', x, y0 - 4, 0, { on: [PAVED] });
  plant(s, p.trees * 0.2, (x, y, i) => (y < by + 1 || s.surface.has(i) ? -3 : 0));
  brush(s, 0.5);
}

/** `ground` is the season or soil a scene comes with; `only` limits a scene to
 *  one era; `wild` scenes keep an uneven edge to their roads. */
export const SCENES = {
  clearing: { label: 'Forest clearing', group: 'In the wild', make: clearing },
  forestroad: { label: 'Road through a forest', group: 'In the wild', make: forestRoad },
  crossing: { label: 'River crossing', group: 'In the wild', make: crossing },
  camp: { label: 'Camp', group: 'In the wild', make: camp },
  ruins: { label: 'Ruins', group: 'In the wild', make: ruins },
  stones: { label: 'Standing stones', group: 'In the wild', make: stones },
  pass: { label: 'Mountain pass', group: 'In the wild', ground: 'rock', make: pass },
  swamp: { label: 'Swamp', group: 'In the wild', ground: 'marsh', make: swamp },
  shore: { label: 'Shore', group: 'In the wild', make: shore },
  desert: { label: 'Desert', group: 'In the wild', ground: 'sand', make: desert },
  crossroads: { label: 'Crossroads', group: 'Town and country', make: crossroads },
  farm: { label: 'Farmstead', group: 'Town and country', make: farm },
  graveyard: { label: 'Graveyard', group: 'Town and country', make: graveyard },
  street: { label: 'Town street', group: 'Town and country', make: street },
  market: { label: 'Market square', group: 'Town and country', make: market },
  alleys: { label: 'Back alleys', group: 'Town and country', make: alleys },
  park: { label: 'Park', group: 'Town and country', make: park },
  docks: { label: 'Docks', group: 'Town and country', make: docks },
  railyard: { label: 'Rail yard', group: 'Town and country', only: 'modern', make: railyard },
};
