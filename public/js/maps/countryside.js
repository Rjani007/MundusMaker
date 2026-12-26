// The countryside of region maps whose `params.land` is 'rich': ranges with
// valleys cut by their own water, hill country, forests, marshes, landmarks
// that suit their ground, and names for all of it. Older region maps never come
// here and stay exactly as they were; every draw is under `<seed>:v18:country…`.
//
// Order matters. The untouched land gets its towns, landmarks and names first,
// then the GM's brush strokes are replayed on it. So painting moves trees and
// coasts, and never renames a wood or shuffles the towns about.

import { makeFbm, makeRng, clamp } from '../util.js';
import { nameFor, patternName, rudeName } from '../names.js';
import { flood, heap } from './geography.js';

export const LANDS = { rich: 'Forests, hills and marshes', plain: 'Plain (older)' };
export const LAYS = { auto: 'Surprise me', vales: 'Valleys and hills', coast: 'A stretch of coast', mountains: 'Mountain country', lakes: 'Lake country', plains: 'Open plains', islands: 'Islands' };
export const isCountry = (map) => map?.params?.generation === '1.8' && map.params.land === 'rich';

/** Heights above the water where the ground changes: marsh, hills, peaks. */
export const HILLS = 0.105, PEAKS = 0.225;
const CLIMATES = {
  green: { cover: 0.78, treeline: 0.3, wet: 0.06, mouths: 6, least: 330, side: 240, spring: 34, marsh: 0.5 },
  harsh: { cover: 0.42, treeline: 0.24, wet: 0, mouths: 5, least: 380, side: 280, spring: 40, marsh: 0.46 },
  cold: { cover: 0.74, treeline: 0.27, wet: 0.02, mouths: 5, least: 360, side: 260, spring: 40, marsh: 0.52 },
  arid: { cover: 0.16, treeline: 0.2, wet: -0.24, mouths: 3, least: 900, side: 800, spring: 110, marsh: 9 },
};
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export function layOf(map) {
  const { lay } = map.params || {};
  if (LAYS[lay] && lay !== 'auto') return lay;
  const r = makeRng(`${map.seed}:v18:country:lay`)();
  return r < 0.32 ? 'vales' : r < 0.55 ? 'coast' : r < 0.7 ? 'mountains' : r < 0.82 ? 'lakes' : r < 0.92 ? 'plains' : 'islands';
}

// ---------- the ground ----------

/** Wandering lines of peaks: points with a strength, so a range has passes. */
function rangesFor(rng, lay, A) {
  const out = [];
  const range = (x, y, turn, length, w, s) => {
    const pts = [];
    let a = turn;
    for (let k = 0; k <= Math.ceil(length / 0.14); k++) {
      pts.push([x, y, s * rng.range(0.55, 1.1)]);
      a += rng.range(-0.38, 0.38); a += (turn - a) * 0.3;
      x += Math.cos(a) * 0.14; y += Math.sin(a) * 0.14;
    }
    out.push({ pts, w });
  };
  const along = (side, deep, share, w, s) => { // a range that follows one side of the map
    const flat = side % 2 === 0, from = rng.range(-0.1, (1 - share) * 0.8), at = side === 0 || side === 3 ? deep : (flat ? 1 : A) - deep;
    if (flat) range(from * A, at, rng.range(-0.16, 0.16), share * A, w, s); else range(at, from, Math.PI / 2 + rng.range(-0.16, 0.16), share, w, s);
  };
  const side = rng.int(0, 3);
  if (lay === 'vales') {
    along(side, rng.range(0.08, 0.2), rng.range(0.7, 1), rng.range(0.055, 0.075), 1);
    range(rng.range(0.3, A - 0.6), rng.range(0.35, 0.65), rng.range(-0.6, 0.6), rng.range(0.3, 0.5), 0.05, 0.75);
  } else if (lay === 'coast') {
    along((side + 2) % 4, rng.range(0.06, 0.2), rng.range(0.7, 1), rng.range(0.055, 0.075), 0.95);
  } else if (lay === 'mountains') {
    const turn = rng.range(-0.45, 0.45);
    for (const k of [0.14, 0.52, 0.9]) range(-0.05 + rng.range(0, 0.2), k + rng.range(-0.05, 0.05) - Math.tan(turn) * A * 0.5, turn, A * rng.range(0.8, 1.1), rng.range(0.06, 0.08), 1.08);
  } else if (lay === 'lakes') {
    along(side, rng.range(0.04, 0.12), rng.range(0.4, 0.7), 0.05, 0.8);
  } else if (lay === 'plains' && rng.chance(0.55)) along(side, rng.range(0.02, 0.07), rng.range(0.4, 0.8), 0.05, 0.85);
  return { ranges: out, side };
}

function shape(seed, lay, relief, gw, gh) {
  const rng = makeRng(`${seed}:v18:country`), A = gw / gh;
  const broad = makeFbm(`${seed}:v18:country:broad`, 3), rough = makeFbm(`${seed}:v18:country:rough`, 4), bend = makeFbm(`${seed}:v18:country:bend`, 4);
  const { ranges, side } = rangesFor(rng, lay, A);
  const inset = rng.range(0.3, 0.42), tilt = rng.range(-0.25, 0.25), isles = [];
  if (lay === 'islands') for (let k = 0, n = rng.int(6, 9); k < n; k++) {
    const big = k < 2;
    isles.push([k === 0 ? rng.range(0.38, 0.72) : rng.range(0.15, A - 0.15), k === 0 ? rng.range(0.35, 0.65) : rng.range(0.14, 0.86), big ? rng.range(0.22, 0.32) : rng.range(0.07, 0.16)]);
  }
  const hilly = { vales: 0.62, coast: 0.42, mountains: 0.8, lakes: 0.5, plains: 0.2, islands: 0.5 }[lay];
  const height = new Float32Array(gw * gh), land = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const X = x / gh, Y = y / gh, i = y * gw + x;
    let spine = 0, foot = 0;
    for (const { pts, w } of ranges) for (let k = 1; k < pts.length; k++) {
      const [ax, ay, as] = pts[k - 1], [bx, by, bs] = pts[k], vx = bx - ax, vy = by - ay;
      const t = clamp(((X - ax) * vx + (Y - ay) * vy) / (vx * vx + vy * vy), 0, 1), d2 = ((X - ax - t * vx) ** 2 + (Y - ay - t * vy) ** 2) / (w * w), s = as + (bs - as) * t;
      if (d2 > 22) continue;
      spine = Math.max(spine, Math.exp(-d2) * s); foot = Math.max(foot, Math.exp(-d2 / 6) * s);
    }
    // how far inland this is, in map heights; below zero is sea
    let f = 1;
    if (lay === 'coast') {
      const [t, along] = [[Y, X / A], [1 - X / A, Y], [1 - Y, X / A], [X / A, Y]][side];
      f = t - inset - (along - 0.5) * tilt - (bend(X * 2.1, Y * 2.1) - 0.5) * 0.75 - (rough(X * 7, Y * 7) - 0.5) * 0.12;
    } else if (lay === 'islands') {
      f = -1;
      for (const [cx, cy, r] of isles) f = Math.max(f, r - Math.hypot(X - cx, Y - cy) + (bend(X * 3.2, Y * 3.2) - 0.5) * 0.34 + (rough(X * 9, Y * 9) - 0.5) * 0.08);
    }
    land[i] = f;
    const low = 0.026 + smooth(0.3, 0.7, broad(X * 1.6, Y * 1.6)) * 0.058;
    const hills = smooth(0.62 - hilly * 0.3, 0.86 - hilly * 0.3, bend(X * 2.2 + 9, Y * 2.2 + 5)) * (0.05 + relief * 0.15) * (0.25 + rough(X * 6.5, Y * 6.5) * 1.1);
    const crag = 1 - Math.abs(rough(X * 7.5 + 31, Y * 7.5 + 17) * 2 - 1);
    let e = low + hills + foot * (0.03 + relief * 0.09) + spine * (0.13 + relief * 0.4) * (0.45 + crag * 0.75) + (rough(X * 15, Y * 15) - 0.5) * 0.016;
    if (lay === 'islands') e += smooth(0.05, 0.2, f) * (0.05 + relief * 0.34) * (0.35 + crag * 0.8);
    if (f < 0) e = rough(X * 7 + 3, Y * 7 + 8) > 0.68 && f > -0.2 && f < -0.035 ? 0.02 : Math.max(-0.3, f * 1.15 - 0.012);
    else if (f < 0.16) e = 0.012 + (e - 0.012) * smooth(-0.02, 0.16, f);
    height[i] = 0.35 + e;
  }
  return { rng, height, land, ranges, side, rough };
}

/** Uneven ground sends water this way and that, so rivers wander. */
function grain(seed, gw, gh) {
  const fbm = makeFbm(`${seed}:v18:country:grain`, 2), out = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) out[y * gw + x] = clamp((fbm(x / 6.5, y / 6.5) - 0.5) * 1.7 + 0.5, 0, 1);
  return out;
}

/** Running water wears valleys into the ground, and valley sides slump. */
function wear(height, water, gw, gh, relief, rough) {
  for (let pass = 0; pass < 2; pass++) {
    const { order, parent, accumulation } = flood({ height: Float32Array.from(height, (h, i) => (h < water ? h : Math.max(water, h + (rough[i] - 0.5) * 0.06))), water, gw, gh });
    for (const i of order) {
      const p = parent[i];
      if (p < 0 || accumulation[i] < 12 || height[i] < water) continue;
      const bed = Math.max(water + 0.002, height[p] + (p % gw !== i % gw && Math.abs(p - i) > 1 ? 0.07 : 0.05) / accumulation[i] ** 0.52);
      if (bed < height[i]) height[i] = Math.max(bed, height[i] - 0.075);
    }
    const lean = (i, x, y, dx, dy) => { const xx = x + dx, yy = y + dy; if (xx >= 0 && xx < gw && yy >= 0 && yy < gh) height[i] = Math.min(height[i], Math.max(height[yy * gw + xx], water) + (0.006 + rough[i] * 0.03 + relief * 0.022) * (dx && dy ? 1.41 : 1)); };
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (const [dx, dy] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) lean(y * gw + x, x, y, dx, dy);
    for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) lean(y * gw + x, x, y, dx, dy);
  }
}

/** Hollows that hold water, all scoured the same way. */
function scoop(rng, lay, { height, land, water, gw, gh }) {
  const want = { lakes: rng.int(9, 13), vales: rng.int(1, 3), mountains: rng.int(2, 4), coast: rng.int(1, 2), plains: rng.int(0, 2), islands: 0 }[lay] ?? 0;
  const turn = rng.range(0, Math.PI), made = [];
  for (let k = 0; k < want * 30 && made.length < want; k++) {
    const x = rng.int(12, gw - 13), y = rng.int(12, gh - 13), e = height[y * gw + x] - water, big = lay === 'lakes' && made.length < 3;
    const r = big ? rng.range(9, 14) : rng.range(3.5, 7), long = rng.range(1.3, 2.4), a = turn + rng.range(-0.3, 0.3);
    if (e < 0.015 || e > 0.13 || land[y * gw + x] < 0.09 || made.some((m) => Math.hypot(m[0] - x, m[1] - y) < (m[2] + r) * 1.7)) continue;
    made.push([x, y, r]);
    const wob = rng.range(0, 6), reach = Math.ceil(r * long * 1.5);
    for (let b = Math.max(1, y - reach); b < Math.min(gh - 1, y + reach); b++) for (let c = Math.max(1, x - reach); c < Math.min(gw - 1, x + reach); c++) {
      const dx = c - x, dy = b - y, u = (dx * Math.cos(a) + dy * Math.sin(a)) / (r * long), v = (-dx * Math.sin(a) + dy * Math.cos(a)) / r, t = Math.atan2(v, u);
      const q = Math.hypot(u, v) * (1 + 0.18 * Math.sin(t * 3 + wob) + 0.1 * Math.sin(t * 5 - wob));
      if (q < 1.3) { const i = b * gw + c, floor = e + water - 0.055 * smooth(1.25, 0.3, q); height[i] = Math.max(water + 0.001, Math.min(height[i], q < 1 ? floor : height[i] * (1 - smooth(1.3, 1, q)) + floor * smooth(1.3, 1, q))); }
    }
  }
}

// ---------- water, woods and marsh ----------

/** Cells to the nearest cell that passes, as the crow flies. */
export function reach(gw, gh, test) {
  const d = new Float32Array(gw * gh).fill(1e6);
  for (let i = 0; i < d.length; i++) if (test(i)) d[i] = 0;
  const pull = (i, x, y, dx, dy) => { const xx = x + dx, yy = y + dy; if (xx >= 0 && xx < gw && yy >= 0 && yy < gh) d[i] = Math.min(d[i], d[yy * gw + xx] + (dx && dy ? 1.414 : 1)); };
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (const [dx, dy] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) pull(y * gw + x, x, y, dx, dy);
  for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) pull(y * gw + x, x, y, dx, dy);
  return d;
}

/** Joined-up patches of cells that pass, largest first. */
function patches(gw, gh, test) {
  const seen = new Uint8Array(gw * gh), out = [];
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || !test(i)) continue;
    const cells = [i]; seen[i] = 1;
    for (const q of cells) for (const j of [q % gw ? q - 1 : -1, q % gw < gw - 1 ? q + 1 : -1, q - gw, q + gw]) if (j >= 0 && j < seen.length && !seen[j] && test(j)) { seen[j] = 1; cells.push(j); }
    out.push(cells);
  }
  return out.sort((a, b) => b.length - a.length || a[0] - b[0]);
}

/** No one-step puddles in the valley floors, and no specks of land at sea. */
function tidyShore({ height, water, gw, gh }) {
  for (const [wet, least, level] of [[true, 12, water + 0.001], [false, 4, water - 0.002]]) for (const cells of patches(gw, gh, (i) => height[i] < water === wet)) {
    if (cells.length < least && cells.every((i) => i >= gw && i < gw * (gh - 1) && i % gw && i % gw < gw - 1)) for (const i of cells) height[i] = level;
  }
}

/** Lakes stand where the ground holds water; rivers run from a spring down to
 *  the sea, a lake or the map's edge, and carry how full they are. */
function settleWater(model, climate, most) {
  const { height, water, gw, gh } = model, n = height.length, f = flood(model, Float32Array.from(model.rough, (v) => 1e-6 + v * v * 6e-5)), acc = f.accumulation, deep = (i) => height[i] >= water && f.filled[i] - height[i] > 0.008;
  model.lakeMask = new Uint8Array(n); model.lakeField = new Float32Array(n);
  model.lakes = patches(gw, gh, deep).filter((g) => g.length >= 12 && g.length < n * 0.04).slice(0, most);
  for (const lake of model.lakes) for (const i of lake) {
    model.lakeMask[i] = 1;
    for (const j of [i, i - 1, i + 1, i - gw, i + gw]) if (j >= 0 && j < n) model.lakeField[j] = clamp((f.filled[j] - height[j]) / 0.016, 0, 1);
  }
  const best = new Int32Array(n).fill(-1), more = new Map();
  for (let i = 0; i < n; i++) {
    const p = f.parent[i];
    if (p < 0 || acc[i] < climate.spring || height[i] < water) continue;
    const side = best[p] < 0 ? -1 : acc[i] > acc[best[p]] ? best[p] : i;
    if (side !== i) best[p] = i;
    if (side >= 0) (more.get(p) || more.set(p, []).get(p)).push(side);
  }
  const queue = [];
  for (let i = 0; i < n; i++) if (acc[i] >= climate.least && height[i] >= water && (f.parent[i] < 0 || height[f.parent[i]] < water)) queue.push([i, f.parent[i]]);
  queue.sort((a, b) => acc[b[0]] - acc[a[0]]); queue.length = Math.min(queue.length, climate.mouths);
  model.rivers = []; model.riverFlow = [];
  while (queue.length && model.rivers.length < 16) {
    const [at, end] = queue.shift(), cells = end >= 0 ? [end] : [];
    for (let i = at; i >= 0; i = best[i]) { cells.push(i); for (const side of more.get(i) || []) if (acc[side] >= climate.side) queue.push([side, i]); }
    if (cells.length < 12) continue;
    cells.reverse();
    model.rivers.push(cells.map((i) => [i % gw, (i / gw) | 0])); model.riverFlow.push(cells.map((i) => Math.round(acc[i])));
  }
  model.riverCells = bankToBank(model);
}

/** The cells rivers run through, with no gap at a diagonal step, so nothing
 *  crosses a river without setting foot in it. */
function bankToBank({ rivers, height, water, gw, gh }) {
  const out = new Set(), add = (x, y) => { const i = clamp(y, 0, gh - 1) * gw + clamp(x, 0, gw - 1); if (height[i] >= water) out.add(i); };
  for (const line of rivers) for (let k = 0; k < line.length; k++) {
    const x = Math.round(line[k][0]), y = Math.round(line[k][1]);
    add(x, y);
    if (k) { const [px, py] = [Math.round(line[k - 1][0]), Math.round(line[k - 1][1])]; for (let t = 1, n = Math.max(Math.abs(x - px), Math.abs(y - py)); t <= n; t++) { const a = Math.round(px + (x - px) * t / n), b = Math.round(py + (y - py) * t / n), c = Math.round(px + (x - px) * (t - 1) / n); add(a, b); add(c, b); } }
  }
  return out;
}

/** Water handed down by the parent world's map: its rivers and lakes, as they
 *  are, but with the corners of the world's much larger cells worn off. */
function inheritWater(model, { rivers, lakeCells }, zoom) {
  const { gw, gh, height } = model, n = height.length;
  model.rivers = rivers; model.riverFlow = rivers.map((line) => line.map((_, k) => 120 + (k / line.length) * 900));
  model.riverCells = bankToBank(model);
  let field = new Float32Array(n);
  for (const i of lakeCells) field[i] = 1;
  if (lakeCells.size) for (let pass = 0, most = clamp(Math.round((zoom * 0.42) ** 2 * 2), 4, 40); pass < most; pass++) field = blur(field, gw, gh);
  model.lakeField = field.map((v, i) => clamp(v + (model.rough[i] - 0.5) * v * (1 - v) * 1.6, 0, 1));
  model.lakeMask = Uint8Array.from(model.lakeField, (v) => (v > 0.42 ? 1 : 0));
  model.lakes = patches(gw, gh, (i) => model.lakeMask[i]);
}

function blur(field, gw, gh) {
  const out = new Float32Array(field.length), at = (x, y) => field[clamp(y, 0, gh - 1) * gw + clamp(x, 0, gw - 1)];
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) out[y * gw + x] = (at(x, y) * 4 + (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) * 2 + at(x - 1, y - 1) + at(x + 1, y - 1) + at(x - 1, y + 1) + at(x + 1, y + 1)) / 16;
  return out;
}

/** The ground's steepness at a cell. */
const steep = ({ height, gw, gh }, i) => { const x = i % gw, y = (i / gw) | 0; return Math.max(Math.abs(height[i] - height[x ? i - 1 : i + 1]), Math.abs(height[i] - height[y ? i - gw : i + gw]), x < gw - 1 ? Math.abs(height[i] - height[i + 1]) : 0, y < gh - 1 ? Math.abs(height[i] - height[i + gw]) : 0); };

function growthOn(model, seed, climate) {
  const { height, water, gw, gh } = model, A = 1 / gh;
  const stands = makeFbm(`${seed}:v18:country:forests`, 4), damp = makeFbm(`${seed}:v18:country:marshes`, 3);
  const near = reach(gw, gh, (i) => height[i] < water || model.lakeMask[i] || model.riverCells.has(i));
  const wetland = patches(gw, gh, (i) => {
    const e = height[i] - water;
    return e > 0.004 && e < 0.085 && !model.lakeMask[i] && near[i] < 11 && steep(model, i) < 0.009 && damp((i % gw) * A * 5.5, ((i / gw) | 0) * A * 5.5) > climate.marsh;
  }).filter((g) => g.length > 70).slice(0, 3);
  const marsh = new Uint8Array(height.length);
  for (const g of wetland) for (const i of g) marsh[i] = 1;
  const score = new Float32Array(height.length);
  for (let i = 0; i < score.length; i++) {
    const e = height[i] - water, X = (i % gw) * A, Y = ((i / gw) | 0) * A;
    if (e < 0.008 || model.lakeMask[i] || marsh[i] || e > climate.treeline) { score[i] = -9; continue; }
    score[i] = stands(X * 3.1, Y * 3.1) * 0.8 + stands(X * 9 + 40, Y * 9 + 40) * 0.2 + (model.moisture[i] - 0.5) * 0.3 + smooth(0.03, 0.12, e) * 0.05 - smooth(climate.treeline - 0.07, climate.treeline, e) * 0.3
      + (climate.wet < -0.1 ? Math.exp(-near[i] / 3) * 0.4 : 0);
  }
  return { marsh, near, score };
}

/** The score a cell needs to be wooded, for the share of land the GM asked for. */
function bar(score, share) {
  const all = score.filter((v) => v > -5).sort();
  return all.length && share > 0 ? all[clamp(Math.round(all.length * (1 - share)), 0, all.length - 1)] : 9;
}

// ---------- towns, landmarks and names ----------

/** Where the title and the compass are printed. */
const printed = (px, py) => (py < 62 && px > 290 && px < 670) || (py < 118 && px > 846);
const cellOf = (model, s) => clamp(Math.floor(s.y / 4), 0, model.gh - 1) * model.gw + clamp(Math.floor(s.x / 4), 0, model.gw - 1);

function placeTowns(model, rng, count) {
  const { height, water, gw, gh } = model, sea = reach(gw, gh, (i) => height[i] < water), fresh = reach(gw, gh, (i) => model.riverCells.has(i)), lake = reach(gw, gh, (i) => model.lakeMask[i]);
  const tries = [];
  for (let k = 0; k < 900; k++) {
    const x = rng.int(9, gw - 10), y = rng.int(12, gh - 10), i = y * gw + x, e = height[i] - water, luck = rng() * 0.55;
    if (e < 0.008 || e > 0.17 || model.lakeMask[i] || model.riverCells.has(i) || printed(x * 4, y * 4)) continue;
    const by = (d, near, worth) => (d[i] < near ? worth * (1 - Math.max(0, d[i] - 2) / near) : 0);
    tries.push([luck + by(sea, 6, 0.75) + by(fresh, 5, 0.8) + by(lake, 5, 0.6) - steep(model, i) * 9 - Math.max(0, e - 0.09) * 4 - model.marsh[i] * 1.2, x * 4 + 2, y * 4 + 2]);
  }
  tries.sort((a, b) => b[0] - a[0]);
  const out = [];
  for (let gap = clamp(1000 / Math.sqrt(count + 2), 120, 260); out.length < count && gap > 46; gap *= 0.86) {
    for (const [, x, y] of tries) {
      if (out.length >= count) break;
      if (out.every((s) => Math.hypot(s.x - x, (s.y - y) * 1.15) >= gap)) out.push({ x, y, size: out.length === 0 ? 3 : rng.chance(0.4) ? 2 : 1, seat: out.length === 0 });
    }
  }
  return out;
}

const OPEN = (g) => 1 - g.woods - g.marsh, HIGH = (g) => smooth(0.07, 0.2, g.e) - g.woods * 0.2, SHORE = (g) => (g.sea < 4 ? 1.6 : -1);
/** Landmarks: what each is called on the map, the ground it stands on, its
 *  names, and which periods have it. */
export const LANDMARKS = {
  ruin: { label: 'Ruins', at: (g) => 0.7 - g.marsh * 0.4, old: ['Ruins of {root}', 'The {adj} Hall', '{root}’s Folly', 'Old {root}'], new: ['Old Fort {family}', 'The Burnt Church', 'Old {family} Place'] },
  tower: { label: 'Tower', at: (g) => 0.4 + HIGH(g) * 0.7 + (g.sea < 5 ? 0.3 : 0), old: ['{root}’s Tower', 'The {adj} Spire', 'Tower of {root}'] },
  shrine: { label: 'Shrine', at: (g) => 0.6 + g.woods * 0.2, old: ['Shrine of {root}', 'The {adj} Shrine', '{root}’s Rest'] },
  cave: { label: 'Cave', at: (g) => HIGH(g) * 1.3 - 0.1, old: ['{root}’s Hollow', 'The {adj} Cave', 'The {adj} Grotto'], new: ['{family} Cave', 'Devil’s Den', 'The {adj} Cave'] },
  mine: { label: 'Mine', at: (g) => HIGH(g) * 1.2 - 0.1, old: ['{root} Mine', 'The {adj} Delve', 'Old {metal} Workings'], new: ['{family} Mine', '{metal} Hill Mine'] },
  stones: { label: 'Standing stones', at: (g) => OPEN(g) * 0.7 + 0.1, old: ['The {adj} Stones', '{root} Ring'], new: ['The {adj} Stones', 'Devil’s Table'] },
  barrow: { label: 'Barrow', at: (g) => OPEN(g) * 0.75, old: ['{root}’s Barrow', 'The {adj} Barrow', 'Barrow of {root}'] },
  fort: { label: 'Fort', at: (g) => 0.45 + HIGH(g) * 0.5 - g.marsh, old: ['Fort {root}', '{root} Keep', 'The {adj} Bastion'] },
  abbey: { label: 'Abbey', at: (g) => (g.wet < 7 ? 0.8 : 0.35) - HIGH(g) * 0.4 - g.marsh, old: ['{root} Abbey', 'The {adj} Priory', 'Abbey of {root}'] },
  inn: { label: 'Inn', at: (g) => 0.75 - HIGH(g) - g.marsh - g.woods * 0.2 - (g.town > 230 ? 0.5 : 0), old: ['{tavern}'], new: ['{tree} Tree Inn', '{family} House'] },
  tree: { label: 'Old tree', at: (g) => (g.woods > 0.2 && g.woods < 0.95 ? 0.9 : 0.25), old: ['The {adj} Oak', '{root}’s Oak', 'The Hanging Tree'] },
  lighthouse: { label: 'Lighthouse', at: SHORE, old: ['{root} Light', 'The {adj} Light'], new: ['{family} Point Light', '{town} Light'] },
  graves: { label: 'Graveyard', at: (g) => OPEN(g) * 0.55, old: ['The {adj} Graves', '{root}’s Acre'], new: ['{tree} Grove Cemetery', 'Old {family} Burying Ground'] },
  farm: { label: 'Farm', at: (g) => OPEN(g) * 0.95 - HIGH(g), new: ['{family} Farm', 'Old {family} Farm'] },
  mill: { label: 'Mill', at: (g) => (g.river < 3 ? 1.3 : -0.4) - g.marsh, new: ['{family} Mill', '{town} Mill'], old: ['{root}’s Mill', 'The {adj} Mill'] },
  church: { label: 'Church', at: (g) => OPEN(g) * 0.7 - HIGH(g) * 0.5, new: ['{family} Chapel', 'St. {saint}’s', '{town} Meeting House'] },
  manor: { label: 'Manor', at: (g) => 0.75 - g.marsh - HIGH(g) * 0.2, new: ['{family} House', '{family} Manor', '{town} Hall'] },
  asylum: { label: 'Sanatorium', at: (g) => 0.55 + g.woods * 0.35 - g.marsh, new: ['{town} Sanatorium', '{family} Asylum'] },
  quarry: { label: 'Quarry', at: (g) => HIGH(g) * 1.1, new: ['{family} Quarry'] },
  cabin: { label: 'Cabin', at: (g) => g.woods * 1.1, new: ['{family} Cabin', 'Hunters’ Lodge', 'Ranger Cabin'], old: ['{root}’s Hut', 'The Woodcutter’s Hut'] },
  camp: { label: 'Logging camp', at: (g) => g.woods * 0.95, new: ['{family} Logging Camp'] },
  station: { label: 'Railway halt', at: (g) => 0.5 - HIGH(g) - g.marsh, new: ['{family} Halt', '{town} Junction'] },
};

/** A name for a landmark the GM adds; `rng` is any dice, not a map's. */
export const landmarkName = (rng, kind, modern) => patternName(rng, rng.pick(LANDMARKS[kind]?.[modern ? 'new' : 'old'] || LANDMARKS.ruin.old));

function placeLandmarks(model, rng, count, era) {
  const { height, water, gw, gh } = model, sea = reach(gw, gh, (i) => height[i] < water), river = reach(gw, gh, (i) => model.riverCells.has(i));
  const kinds = Object.entries(LANDMARKS).filter(([, k]) => k[era]), used = {}, out = [];
  for (let k = 0; k < count; k++) {
    let best = null;
    for (let t = 0; t < 70; t++) {
      const x = rng.int(8, gw - 9), y = rng.int(13, gh - 9), i = y * gw + x, [kind, spec] = rng.pick(kinds), luck = rng() * 0.35;
      const px = x * 4 + 2, py = y * 4 + 2, e = height[i] - water;
      if (e < 0.007 || e > 0.3 || model.lakeMask[i] || river[i] < 1.5 || printed(px, py)) continue;
      const far = (list, d) => list.every((s) => Math.hypot(s.x - px, s.y - py) >= d);
      if (!far(model.settlements, 58) || !far(out, count > 6 ? 62 : 85)) continue;
      const g = { e, woods: model.woods[i], marsh: model.marsh[i], sea: sea[i], river: river[i], wet: model.near[i], town: Math.min(...model.settlements.map((s) => Math.hypot(s.x - px, s.y - py)), 999) };
      const worth = spec.at(g) + luck - (used[kind] || 0) * 0.55;
      if (!best || worth > best.worth) best = { worth, x: px, y: py, kind };
    }
    if (!best) break;
    used[best.kind] = (used[best.kind] || 0) + 1;
    out.push({ x: best.x, y: best.y, kind: best.kind });
  }
  return out;
}

const NAMES = {
  forest: { old: ['The {adj} Wood', '{root}wood', 'Forest of {root}', 'The {adj} Weald'], new: ['{family} Woods', '{tree} Hill Woods', '{town} Forest'] },
  range: { old: ['The {adj} Peaks', '{root} Fells', 'Mountains of {root}', 'The {adj} Teeth'], new: ['{family} Range', 'The {family} Mountains', 'Mount {family}', 'The {compass} Range'] },
  hills: { old: ['The {adj} Hills', '{root} Hills'], new: ['{family} Hills', '{tree} Ridge'] },
  marsh: { old: ['The {adj} Fen', '{root} Mire', 'The {adj} Marsh'], new: ['{family} Marsh', 'Great {tree} Swamp'] },
  lake: { old: ['Lake {root}', '{root} Water', 'The {adj} Mere'], new: ['Lake {family}', '{family} Pond', '{tree} Lake'] },
  river: { old: ['River {root}', '{root} Water', 'The {adj} Run'], new: ['{family} River', '{tree} Brook', '{town} Creek'] },
  sea: { old: ['{root} Sound', 'Gulf of {root}', 'The {adj} Sea', 'Bay of {root}'], new: ['{family} Bay', '{family} Sound'] },
  isle: { old: ['Isle of {root}', '{root}’s Isle'], new: ['{family} Island', '{tree} Island'] },
  sands: { old: ['The {adj} Sands', 'Sands of {root}'], new: ['{family} Flats', 'The {adj} Flats'] },
};
const TITLES = {
  vales: { old: ['Vales', 'Dales', 'Marches', 'Reach'], new: ['{family} County', '{town} County'] },
  coast: { old: ['Coast', 'Shore', 'Strand'], new: ['Cape {family}', 'The {town} Shore'] },
  mountains: { old: ['Highlands', 'Fells', 'Heights'], new: ['{family} County', 'The {family} Mountains'] },
  lakes: { old: ['Lakelands', 'Meres', 'Waters'], new: ['The {family} Lakes', '{town} County'] },
  plains: { old: ['Downs', 'Wolds', 'Steppes', 'Expanse'], new: ['{family} County', '{town} County'] },
  islands: { old: ['Isles', 'Skerries', 'Islands'], new: ['The {family} Islands'] },
};

/** Where a patch's name sits: well inside it, turned along it if it is long. */
function middle(model, cells) {
  const { gw, gh } = model, inside = new Uint8Array(gw * gh);
  for (const i of cells) inside[i] = 1;
  const deep = reach(gw, gh, (i) => !inside[i]);
  let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
  for (const i of cells) { mx += i % gw; my += (i / gw) | 0; }
  mx /= cells.length; my /= cells.length;
  let best = cells[0], most = -Infinity;
  for (const i of cells) {
    const dx = i % gw - mx, dy = ((i / gw) | 0) - my, v = Math.min(deep[i], i % gw + 1, gw - i % gw, ((i / gw) | 0) + 1, gh - ((i / gw) | 0)) - Math.hypot(dx, dy) * 0.16;
    xx += dx * dx; yy += dy * dy; xy += dx * dy;
    if (v > most) { most = v; best = i; }
  }
  const spread = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy), long = (xx + yy + spread) / Math.max(1e-6, xx + yy - spread), turn = 0.5 * Math.atan2(2 * xy, xx - yy);
  return { x: (best % gw) * 4 + 2, y: ((best / gw) | 0) * 4 + 2, turn: long > 3.2 && Math.abs(turn) < 0.75 ? Math.round(turn * 100) / 100 : 0 };
}

/** A name nothing else on this map has yet. */
function fresh(taken, make) {
  let name = make();
  for (let k = 0; k < 30 && (taken.has(name) || rudeName(name)); k++) name = make();
  taken.add(name);
  return name;
}

function nameLand(model, rng, era, climate, taken) {
  const { height, water, gw, gh } = model, out = [], n = height.length;
  const add = (kind, groups, least, most) => {
    for (const cells of groups.filter((g) => g.length >= least).slice(0, most)) out.push({ kind, name: fresh(taken, () => patternName(rng, rng.pick(NAMES[kind][era]))), size: cells.length, cells, ...middle(model, cells) });
  };
  let high = Float32Array.from(height, (h) => h - water);
  for (let k = 0; k < 5; k++) high = blur(high, gw, gh);
  const ranges = patches(gw, gh, (i) => high[i] > PEAKS - 0.04);
  add('range', ranges, 260, 3);
  if (!ranges.some((g) => g.length >= 260)) add('hills', patches(gw, gh, (i) => high[i] > HILLS - 0.01), 420, 2);
  add('forest', patches(gw, gh, (i) => model.woods[i] > 0.5), 330, 5);
  add('marsh', patches(gw, gh, (i) => model.marsh[i]), 90, 2);
  add('lake', model.lakes, 60, 5);
  add('sea', patches(gw, gh, (i) => height[i] < water), 1500, 1);
  const isles = patches(gw, gh, (i) => height[i] >= water);
  if (isles.length > 1) add('isle', isles.filter((g) => g.length < n * 0.3 && !g.some((i) => i % gw === 0 || i % gw === gw - 1 || i < gw || i >= n - gw)), 50, 6);
  if (climate.wet < -0.1) add('sands', patches(gw, gh, (i) => { const e = height[i] - water; return e > 0.02 && e < 0.08 && model.woods[i] < 0.2 && model.near[i] > 6; }), 1200, 2);
  // the longest rivers are named along a straight stretch of their lower course
  const long = model.rivers.map((line, k) => [line, k]).filter(([line]) => line.length > 42).sort((a, b) => b[0].length - a[0].length || a[1] - b[1]).slice(0, 3);
  for (const [line, k] of long) {
    let best = null;
    for (let at = Math.round(line.length * 0.3); at < line.length * 0.9; at += 3) {
      const a = line[Math.max(0, at - 11)], b = line[Math.min(line.length - 1, at + 11)], c = line[at], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (model.lakeMask[Math.round(c[1]) * gw + Math.round(c[0])] || c[0] < 16 || c[0] > gw - 16 || c[1] < 14 || c[1] > gh - 8) continue;
      const turn = Math.atan2(b[1] - a[1], b[0] - a[0]), flat = Math.abs(Math.cos(turn)), worth = d / 22 + flat * 0.4;
      if (!best || worth > best.worth) best = { worth, x: c[0] * 4 + 2, y: c[1] * 4 + 2, turn: Math.round((Math.cos(turn) < 0 ? turn - Math.sign(turn) * Math.PI : turn) * 100) / 100 };
    }
    if (best) out.push({ kind: 'river', name: fresh(taken, () => patternName(rng, rng.pick(NAMES.river[era]))), size: line.length, river: k, x: best.x, y: best.y, turn: best.turn });
  }
  return out;
}

function titleFor(rng, lay, era) {
  if (era === 'new') return patternName(rng, rng.pick(TITLES[lay].new));
  const noun = rng.pick(TITLES[lay].old);
  return patternName(rng, rng.chance(0.55) ? `The {adj} ${noun}` : rng.chance(0.5) ? `The ${noun} of {root}` : `{root} ${noun}`);
}

// ---------- the whole region ----------

/**
 * `ground` is what region.js knows already: { gw, gh, water, climate, carved }
 * where `carved` (maps opened from a world map) holds { height, moisture,
 * hydrology, zoom }. Returns the model without the GM's site edits or roads.
 */
export function countryModel(map, params, ground) {
  const { gw, gh, water, carved } = ground, climate = CLIMATES[ground.climate] || CLIMATES.green, seed = map.seed, lay = carved ? 'vales' : layOf(map);
  const relief = clamp(params.relief ?? 0.5, 0, 1), era = params.era === 'modern' ? 'new' : 'old', n = gw * gh;
  const model = { generation: '1.8', land: 'rich', lay: carved ? 'carved' : lay, climate: ground.climate, params, gw, gh, water, rough: grain(seed, gw, gh) };
  if (carved) { model.height = carved.height; model.moisture = carved.moisture; }
  else {
    const made = shape(seed, lay, relief, gw, gh), damp = makeFbm(`${seed}:v18:country:damp`, 3);
    wear(made.height, 0.35, gw, gh, relief, model.rough);
    scoop(made.rng, lay, { height: made.height, land: made.land, water: 0.35, gw, gh });
    model.height = made.height;
    model.moisture = Float32Array.from({ length: n }, (_, i) => clamp(0.12 + damp((i % gw) / gh * 2.6, ((i / gw) | 0) / gh * 2.6) * 0.76 + climate.wet, 0, 1));
  }
  const settle = () => { tidyShore(model); if (carved?.hydrology.present) inheritWater(model, carved.hydrology, carved.zoom); else settleWater(model, climate, lay === 'lakes' ? 14 : 6); };
  settle();
  let growth = growthOn(model, seed, climate);
  const line = bar(growth.score, clamp(params.woods ?? 0.5, 0, 1) ** 1.15 * climate.cover);
  const wood = (g) => Float32Array.from(g.score, (v) => smooth(-0.035, 0.035, v - line));
  Object.assign(model, { woods: wood(growth), marsh: growth.marsh, near: growth.near });

  const sites = makeRng(`${seed}:v18:country:sites`), marks = makeRng(`${seed}:v18:country:landmarks`), names = makeRng(`${seed}:v18:country:names`), named = makeRng(`${seed}:v18:country:features`);
  const taken = new Set();
  model.title = titleFor(names, lay, era);
  model.settlements = placeTowns(model, sites, clamp(Math.round(params.settlements ?? 4), 0, 14));
  for (const s of model.settlements) s.name = fresh(taken, () => nameFor(names, era === 'new' ? 'town-1920s' : 'settlement'));
  model.landmarks = placeLandmarks(model, marks, clamp(Math.round(params.landmarks ?? 3), 0, 14), era);
  for (const l of model.landmarks) l.name = fresh(taken, () => patternName(marks, marks.pick(LANDMARKS[l.kind][era])));
  model.features = nameLand(model, named, era, climate, taken);

  const strokes = map.strokes || [];
  if (strokes.length) {
    const ground = strokes.filter((s) => s.d && !s.w);
    for (const s of ground) paintCountry(model, s);
    if (ground.length) {
      settle();
      growth = growthOn(model, seed, climate);
      Object.assign(model, { woods: wood(growth), marsh: growth.marsh, near: growth.near });
    }
    for (const s of strokes) if (s.w) paintCountry(model, s);
    // a name goes when most of what it named has been painted away
    const still = { forest: (i) => model.woods[i] > 0.5, marsh: (i) => model.marsh[i], lake: (i) => model.lakeMask[i] || model.height[i] < water, sea: (i) => model.height[i] < water,
      range: (i) => model.height[i] - water > HILLS, hills: (i) => model.height[i] - water > 0.06, isle: (i) => model.height[i] >= water, sands: (i) => model.height[i] >= water };
    model.features = model.features.filter((f) => !f.cells || f.cells.filter(still[f.kind]).length > f.cells.length * 0.3);
    if (model.riverFlow) model.features = model.features.filter((f) => f.kind !== 'river' || model.near[cellOf(model, f)] < 3);
  }
  for (const f of model.features) delete f.cells;
  return model;
}

/** One dab of the brush: ground up or down, or woods in or out (`w`). */
export function paintCountry(model, s) {
  const { gw, gh } = model, cx = s.x * gw, cy = s.y * gh, r = s.r * gw;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(gh - 1, Math.ceil(cy + r)); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(gw - 1, Math.ceil(cx + r)); x++) {
    const t = 1 - Math.hypot(x - cx, y - cy) / r, i = y * gw + x;
    if (t <= 0) continue;
    if (!s.w) model.height[i] += s.d * t * t;
    else if (model.height[i] >= model.water && !model.lakeMask[i]) model.woods[i] = clamp(model.woods[i] + s.w * Math.min(1, t * 2.2), 0, 1);
  }
}

// ---------- roads, ferries and rails ----------

/** Cheapest ways out from every start at once: whose land each cell is, what
 *  it costs to get there, and the cell before it. */
function spread(model, starts, step) {
  const { gw, gh, height } = model, n = height.length, cost = new Float64Array(n).fill(Infinity), owner = new Int16Array(n).fill(-1), from = new Int32Array(n).fill(-1), queue = heap();
  starts.forEach((i, k) => { if (cost[i]) { cost[i] = 0; owner[i] = k; queue.push(i, 0); } });
  while (queue.length) {
    const { id: i, cost: c } = queue.pop();
    if (c !== cost[i]) continue;
    const x = i % gw, y = (i / gw) | 0;
    for (const [dx, dy] of ROUND) {
      const xx = x + dx, yy = y + dy, j = yy * gw + xx;
      if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
      const s = step(i, j, dx && dy ? 1.414 : 1);
      if (c + s < cost[j]) { cost[j] = c + s; owner[j] = owner[i]; from[j] = i; queue.push(j, cost[j]); }
    }
  }
  return { cost, owner, from };
}

/** A line of cells as a smooth way in map pixels, its ends left where they are. */
export function easeLine(pts, passes = 4) {
  let line = pts;
  for (let k = 0; k < passes; k++) line = line.map((p, i) => (i && i < line.length - 1 ? [(line[i - 1][0] + p[0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + p[1] * 2 + line[i + 1][1]) / 4] : p));
  return line;
}

/** Roads join every town to its neighbours over the easiest ground, with a few
 *  extra links where the way round is long, ferries where there is no way, and
 *  up to three roads that leave the map. */
export function countryRoads(model, sites) {
  const { gw, gh, height, water } = model, n = height.length, roads = [], ferries = [], bridges = [], exits = [];
  const dry = (i) => height[i] >= water && !model.lakeMask[i], px = (i) => [(i % gw) * 4 + 2, ((i / gw) | 0) * 4 + 2];
  if (!sites.length) return { roads, ferries, bridges, exits, roadRank: [], exitRank: [] };
  const step = (i, j, far) => {
    if (!dry(j)) return Infinity;
    const e = height[j] - water;
    return far * (1 + Math.abs(height[j] - height[i]) * 60 + Math.max(0, e - 0.15) * 14 + clamp(model.woods[j], 0, 1) * 0.5 + model.marsh[j] * 2) + (model.riverCells.has(j) ? 2.4 : 0);
  };
  const starts = sites.map((s) => cellOf(model, s)), { cost, owner, from } = spread(model, starts, step), best = new Map();
  for (let i = 0; i < n; i++) {
    if (owner[i] < 0) continue;
    const x = i % gw, y = (i / gw) | 0;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      const xx = x + dx, yy = y + dy, j = yy * gw + xx;
      if (xx < 0 || xx >= gw || yy >= gh || owner[j] < 0 || owner[j] === owner[i]) continue;
      const [a, b] = owner[i] < owner[j] ? [i, j] : [j, i], key = owner[a] * 64 + owner[b], c = cost[i] + cost[j] + step(i, j, dx && dy ? 1.414 : 1);
      if (c < (best.get(key)?.c ?? Infinity)) best.set(key, { c, a, b, from: owner[a], to: owner[b] });
    }
  }
  const back = (i) => { const out = []; for (let k = i; k >= 0; k = from[k]) out.push(k); return out; };
  const lay = (cells, first, last) => {
    for (let k = 1; k < cells.length - 1; k++) {
      if (!model.riverCells.has(cells[k]) || model.riverCells.has(cells[k - 1])) continue;
      let end = k;
      while (end < cells.length - 2 && model.riverCells.has(cells[end + 1])) end++;
      const mid = cells[(k + end) >> 1], [ax, ay] = px(cells[Math.max(0, k - 2)]), [bx, by] = px(cells[Math.min(cells.length - 1, end + 2)]), [x, y] = px(mid);
      if (end - k < 6 && !bridges.some((b) => Math.hypot(b.x - x, b.y - y) < 10)) bridges.push({ x, y, turn: Math.atan2(by - ay, bx - ax) });
      k = end;
    }
    const pts = cells.map(px);
    if (first) pts[0] = [first.x, first.y];
    if (last) pts[pts.length - 1] = [last.x, last.y];
    return easeLine(pts);
  };
  const home = sites.map((_, i) => i), root = (i) => { while (home[i] !== i) i = home[i]; return i; };
  const links = [...best.values()].sort((p, q) => p.c - q.c || p.from - q.from || p.to - q.to), used = [];
  const open = (l) => { used.push(l); roads.push(lay([...back(l.a).reverse(), ...back(l.b)], sites[l.from], sites[l.to])); };
  const spare = [];
  for (const l of links) { if (root(l.from) === root(l.to)) { spare.push(l); continue; } home[root(l.from)] = root(l.to); open(l); }
  const route = (a, b) => { // the shortest way by the roads there are
    const d = sites.map((_, i) => (i === a ? 0 : Infinity)), by = [], left = new Set(d.keys()), links = [];
    while (left.size) {
      let k = -1;
      for (const i of left) if (k < 0 || d[i] < d[k]) k = i;
      if (d[k] === Infinity || k === b) break;
      left.delete(k);
      used.forEach((l, n) => { const o = l.from === k ? l.to : l.to === k ? l.from : -1; if (o >= 0 && d[k] + l.c < d[o]) { d[o] = d[k] + l.c; by[o] = [n, k]; } });
    }
    for (let k = b; d[b] < Infinity && k !== a; k = by[k][1]) links.push(by[k][0]);
    return { far: d[b], links };
  };
  for (const l of spare) if (used.length < sites.length + Math.floor(sites.length / 3) && route(l.from, l.to).far > l.c * 2.3) open(l);
  while (sites.length > 1) { // no way over land: the shortest crossing
    let pair = null;
    for (let a = 0; a < sites.length; a++) for (let b = a + 1; b < sites.length; b++) if (root(a) !== root(b)) { const d = Math.hypot(sites[a].x - sites[b].x, sites[a].y - sites[b].y); if (!pair || d < pair.d) pair = { d, a, b }; }
    if (!pair) break;
    home[root(pair.a)] = root(pair.b);
    ferries.push([[sites[pair.a].x, sites[pair.a].y], [sites[pair.b].x, sites[pair.b].y]]);
  }
  const edges = [0, 1, 2, 3].map((side) => {
    let at = -1;
    for (let k = 14; k < (side % 2 ? gh : gw) - 14; k++) { const i = [k, k * gw + gw - 1, (gh - 1) * gw + k, k * gw][side]; if (cost[i] < (at < 0 ? Infinity : cost[at])) at = i; }
    return at;
  }).filter((i) => i >= 0 && cost[i] < 260).sort((a, b) => cost[a] - cost[b]).slice(0, 3);
  for (const i of edges) exits.push(lay(back(i).reverse(), sites[owner[i]], null));
  // main roads join the bigger towns and the easiest way out; the rest are tracks
  const big = sites.map((_, i) => i).filter((i) => sites[i].seat || (sites[i].size || 1) > 1), out = edges.map((i) => owner[i]);
  if (!big.length) big.push(0);
  const main = new Set([...big, ...out.slice(0, 1)].flatMap((i) => route(big[0], i).links));
  return { roads, ferries, bridges, exits, roadRank: roads.map((_, k) => (main.has(k) ? 2 : 1)), exitRank: out.map((i, k) => (!k || big.includes(i) ? 2 : 1)) };
}

/** A railway through the county seat, from one side of the map to the other,
 *  with a branch to the next big town it misses. */
export function countryRails(model, sites, roads) {
  const seat = sites.find((s) => s.seat) || sites[0], { gw, gh, height, water } = model, n = height.length;
  if (!seat) return [];
  const road = new Uint8Array(n);
  for (const line of roads) for (const [x, y] of line) road[cellOf(model, { x, y })] = 1;
  // the yard is just below the town, on dry ground the town can walk to
  const home = cellOf(model, seat), hx = home % gw, hy = (home / gw) | 0, seen = new Set([home]);
  let yard = home, least = 3;
  for (const i of seen) {
    const x = i % gw, y = (i / gw) | 0, d = Math.hypot(x - hx, y - hy - 3);
    if (d < least) { least = d; yard = i; }
    for (const [dx, dy] of ROUND.slice(0, 4)) { const xx = x + dx, yy = y + dy, j = yy * gw + xx; if (xx >= 0 && yy >= 0 && xx < gw && yy < gh && Math.hypot(xx - hx, yy - hy) < 9 && height[j] >= water && !model.lakeMask[j] && !model.riverCells.has(j)) seen.add(j); }
  }
  const { cost, from } = spread(model, [yard], (i, j, far) => (height[j] < water || model.lakeMask[j] ? Infinity
    : far * (1 + Math.abs(height[j] - height[i]) * 130 + Math.max(0, height[j] - water - 0.12) * 20 + model.marsh[j] * 1.5) + road[j] * 1.3 + (model.riverCells.has(j) ? 2.2 : 0)));
  const side = (cells) => cells.reduce((a, b) => (cost[b] < cost[a] ? b : a)), W = [], E = [], N = [], S = [];
  for (let y = 10; y < gh - 10; y++) { W.push(y * gw); E.push(y * gw + gw - 1); }
  for (let x = 14; x < gw - 14; x++) { N.push(x); S.push((gh - 1) * gw + x); }
  const ends = [W, E, N, S].map(side), pairs = [[ends[0], ends[1]], [ends[2], ends[3]]].sort((a, b) => cost[a[0]] + cost[a[1]] - cost[b[0]] - cost[b[1]]);
  const reached = (cost[pairs[0][0]] + cost[pairs[0][1]] < Infinity ? pairs[0] : ends.filter((i) => cost[i] < Infinity).slice(0, 1));
  const back = (i) => { const out = []; for (let k = i; k >= 0; k = from[k]) out.push([(k % gw) * 4 + 2, ((k / gw) | 0) * 4 + 2]); return out; };
  const lines = reached.length === 2 ? [[...back(reached[0]), ...back(reached[1]).reverse().slice(1)]] : reached.map(back);
  const next = sites.filter((s) => s !== seat && s.size > 1 && cost[cellOf(model, s)] < Infinity && !lines.some((l) => l.some(([x, y]) => Math.hypot(x - s.x, y - s.y) < 40)))[0];
  if (next) lines.push(back(cellOf(model, next)));
  return lines.filter((l) => l.length > 6).map((l) => easeLine(l, 14));
}
