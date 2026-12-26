// Furniture and grounds for the building plans (buildingplans.js). Pure: it
// returns pieces for buildingart.js to draw and never touches the grid.
//
// A piece is { kind, x, y, w, d, rot, … }: x, y is the top-left cell of its
// box, w runs along its back and d away from it, and rot says which wall the
// back is against (0 north, 1 east, 2 south, 3 west). `wall: true` means it
// stands against a wall and is drawn touching it.
//
// Every solid piece is tested as it goes in: doors, archways and stairs keep a
// clear step, and each must still reach the others, so furniture never blocks
// a way through.

import { roleOf } from './buildingroles.js';

const WALL = 0, FLOOR = 1, DOOR = 2, WINDOW = 3, DOWN = 4, UP = 5, OUT = 6, SECRET = 7;
const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const walkable = (v) => v === FLOOR || v === DOWN || v === UP;

/** `rngFor(room)` gives each room dice of its own, so changing one room never
 *  moves the furniture in another. `recipeFor(room)` finds what goes in it. */
export function furnishFloor(f, { type, p, rngFor, recipeFor = (room) => FITS[roleOf(room.role).fit] }) {
  const { cols, rows, grid, owner, rooms } = f;
  const used = new Uint8Array(cols * rows); // 1 solid, 2 chairs and the like
  const keep = new Uint8Array(cols * rows); // steps that stay clear
  const laid = new Uint8Array(cols * rows); // under a rug
  const gates = rooms.map(() => []);
  const pieces = [];
  const clear = (x, y) => {
    const i = y * cols + x;
    if (x < 0 || y < 0 || x >= cols || y >= rows || owner[i] < 0 || !walkable(grid[i])) return;
    keep[i] = 1;
    gates[owner[i]].push(i);
  };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const v = grid[y * cols + x];
    if (v === DOOR || v === SECRET) for (const [dx, dy] of STEP) clear(x + dx, y + dy);
  }
  for (const l of f.links) if (l.open) for (const i of l.cells) {
    clear(i % cols, (i / cols) | 0);
    for (const [dx, dy] of STEP) clear((i % cols) + dx, ((i / cols) | 0) + dy);
  }
  for (const s of f.stairs) {
    const ends = [s.cells[0], s.cells[s.cells.length - 1]];
    for (const i of s.cells) keep[i] = 1;
    for (const i of ends) for (const [dx, dy] of STEP) clear((i % cols) + dx, ((i / cols) | 0) + dy);
  }

  const reach = new Int32Array(cols * rows);
  let stamp = 0;
  const split = new Set(); // rooms the plan itself cuts in two: nothing to protect
  /** Can everyone still get from door to door in this room? */
  const passable = (id) => {
    if (split.has(id)) return true;
    const goals = gates[id];
    if (goals.length < 2) return true;
    stamp++;
    const queue = [goals[0]];
    if (used[goals[0]] === 1) return false;
    reach[goals[0]] = stamp;
    for (let k = 0; k < queue.length; k++) {
      const i = queue[k];
      for (const j of [i - 1, i + 1, i - cols, i + cols]) {
        if (reach[j] !== stamp && owner[j] === id && walkable(grid[j]) && used[j] !== 1) { reach[j] = stamp; queue.push(j); }
      }
    }
    return goals.every((i) => reach[i] === stamp);
  };
  rooms.forEach((_, id) => { if (!passable(id)) split.add(id); });

  rooms.forEach((room, id) => {
    const recipe = recipeFor(room);
    if (!recipe || room.cells.length < 3) return;
    const kit = kitFor(room, id, rngFor(room));
    recipe(kit, room);
  });
  return pieces;

  function kitFor(room, id, rng) {
    const bw = room.x1 - room.x0 + 1, bh = room.y1 - room.y0 + 1;
    const mine = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && owner[y * cols + x] === id && grid[y * cols + x] === FLOOR;
    const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? OUT : grid[y * cols + x]);
    const boxOf = (rot, w, d) => (rot % 2 ? [d, w] : [w, d]);
    const cellsOf = (x, y, rot, w, d) => {
      const [cw, ch] = boxOf(rot, w, d), out = [];
      for (let yy = y; yy < y + ch; yy++) for (let xx = x; xx < x + cw; xx++) out.push([xx, yy]);
      return out;
    };
    const free = (cells) => cells.every(([x, y]) => mine(x, y) && !used[y * cols + x] && !keep[y * cols + x]);
    /** The cells chairs take, on the sides named in `seats` (turned with it). */
    const chairCells = (x, y, rot, w, d, seats) => {
      const [cw, ch] = boxOf(rot, w, d), out = [];
      for (const s of seats || '') {
        const side = ('nesw'.indexOf(s) + rot) % 4;
        if (side === 0) for (let k = 0; k < cw; k++) out.push([x + k, y - 1]);
        if (side === 2) for (let k = 0; k < cw; k++) out.push([x + k, y + ch]);
        if (side === 1) for (let k = 0; k < ch; k++) out.push([x + cw, y + k]);
        if (side === 3) for (let k = 0; k < ch; k++) out.push([x - 1, y + k]);
      }
      return out;
    };
    const put = (kind, x, y, rot, { w = 1, d = 1, soft = false, flat = false, seats = '', wall = false, ...more } = {}) => {
      const cells = cellsOf(x, y, rot, w, d);
      if (flat) {
        if (!cells.every(([cx, cy]) => mine(cx, cy))) return null;
        for (const [cx, cy] of cells) laid[cy * cols + cx] = 1;
      } else {
        const chairs = chairCells(x, y, rot, w, d, seats);
        if (!free(cells) || !chairs.every(([cx, cy]) => mine(cx, cy) && used[cy * cols + cx] !== 1 && !keep[cy * cols + cx])) return null;
        for (const [cx, cy] of cells) used[cy * cols + cx] = soft ? 2 : 1;
        if (!soft && !passable(id)) { for (const [cx, cy] of cells) used[cy * cols + cx] = 0; return null; }
        for (const [cx, cy] of chairs) used[cy * cols + cx] = 2;
      }
      const piece = { kind, x, y, w, d, rot, ...(wall ? { wall: true } : {}), ...(flat ? { flat: true } : {}), ...(seats ? { seats } : {}), ...more };
      pieces.push(piece);
      return piece;
    };
    /** Every place a w × d piece could stand with its back to a wall. */
    const places = (w, d, { tall = false, rots = [0, 1, 2, 3] } = {}) => {
      const list = [];
      const solid = (x, y) => { const v = at(x, y); return v === WALL || (!tall && v === WINDOW); };
      for (const rot of rots) {
        const [cw, ch] = boxOf(rot, w, d);
        for (let y = room.y0; y + ch - 1 <= room.y1; y++) for (let x = room.x0; x + cw - 1 <= room.x1; x++) {
          let backed = true, ends = 0;
          for (let k = 0; k < w && backed; k++) backed = rot === 0 ? solid(x + k, y - 1) : rot === 2 ? solid(x + k, y + ch) : rot === 3 ? solid(x - 1, y + k) : solid(x + cw, y + k);
          if (!backed || !free(cellsOf(x, y, rot, w, d))) continue;
          if (rot % 2) { if (at(x, y - 1) === WALL) ends++; if (at(x, y + ch) === WALL) ends++; } else { if (at(x - 1, y) === WALL) ends++; if (at(x + cw, y) === WALL) ends++; }
          const mx = x + cw / 2, my = y + ch / 2;
          const beyond = rot === 0 ? at(x, y - 2) : rot === 2 ? at(x, y + ch + 1) : rot === 3 ? at(x - 2, y) : at(x + cw + 1, y);
          const door = gates[id].length ? Math.min(...gates[id].map((i) => Math.hypot((i % cols) + 0.5 - mx, ((i / cols) | 0) + 0.5 - my))) : 3;
          const middle = rot % 2 ? Math.abs(my - (room.y0 + room.y1 + 1) / 2) : Math.abs(mx - (room.x0 + room.x1 + 1) / 2);
          list.push({ x, y, rot, ends, outer: beyond === OUT, door, middle });
        }
      }
      return list;
    };
    const kit = {
      room, rng, type, modern: p.modern, w: bw, h: bh, area: room.cells.length, wide: bw >= bh, under: !!f.spec.under,
      put, places, mine,
      /** Stand pieces against walls. prefer: corner, middle, outer, far, near. */
      wall(kind, { w = 1, d = 1, n = 1, tall = false, prefer = '', rots, ...more } = {}) {
        const placed = [];
        for (let k = 0; k < n; k++) {
          const list = places(w, d, { tall, rots });
          if (!list.length) break;
          const score = (c) => rng() * 1.4
            + (prefer.includes('corner') ? c.ends * 2.5 : 0) + (prefer.includes('middle') ? -c.middle * 1.2 : 0)
            + (prefer.includes('outer') && c.outer ? 3 : 0) + (prefer.includes('far') ? c.door * 0.7 : 0) - (prefer.includes('near') ? c.door * 0.7 : 0);
          let done = null;
          for (const c of list.map((c) => ({ ...c, s: score(c) })).sort((a, b) => b.s - a.s).slice(0, 12)) {
            done = put(kind, c.x, c.y, c.rot, { w, d, wall: true, ...more });
            if (done) break;
          }
          if (!done) break;
          placed.push(done);
        }
        return placed;
      },
      /** One long piece along a wall: the longest that fits, down to `least`. */
      run(kind, most, { least = 2, d = 1, ...more } = {}) {
        for (let w = Math.max(least, most); w >= least; w--) { const got = kit.wall(kind, { w, d, ...more }); if (got.length) return got[0]; }
        return null;
      },
      /** Repeat a piece along the walls, `gap` cells apart. */
      line(kind, { w = 1, d = 1, gap = 0, n = 99, rots = kit.wide ? [0, 2] : [1, 3], tall = false, ...more } = {}) {
        const placed = [];
        for (const rot of rots) {
          const list = places(w, d, { tall, rots: [rot] }).sort((a, b) => (rot % 2 ? a.y - b.y : a.x - b.x));
          let next = -99;
          for (const c of list) {
            const pos = rot % 2 ? c.y : c.x;
            if (pos < next || placed.length >= n) continue;
            const got = put(kind, c.x, c.y, rot, { w, d, wall: true, ...more });
            if (got) { placed.push(got); next = pos + w + gap; }
          }
        }
        return placed;
      },
      /** A piece in the open, as near the middle (or a point) as it will go. */
      mid(kind, { w = 1, d = 1, rot = 0, at: [fx, fy] = [0.5, 0.5], within = 99, ...more } = {}) {
        const [cw, ch] = boxOf(rot, w, d), list = [];
        const tx = room.x0 + bw * fx, ty = room.y0 + bh * fy;
        for (let y = room.y0; y + ch - 1 <= room.y1; y++) for (let x = room.x0; x + cw - 1 <= room.x1; x++) {
          const dist = Math.hypot(x + cw / 2 - tx, y + ch / 2 - ty);
          if (dist <= within) list.push({ x, y, dist });
        }
        for (const c of list.sort((a, b) => a.dist - b.dist).slice(0, 40)) { const got = put(kind, c.x, c.y, rot, { w, d, ...more }); if (got) return got; }
        return null;
      },
      /** Rows of a piece filling the room, `pad` cells off the walls (or
       *  `inset` off each: north, east, south, west). Where columns, stairs or
       *  a counter are in the way, the grid shifts to where most of it fits. */
      rows(kind, { w = 1, d = 1, gx = 1, gy = 1, rot = 0, pad = 1, inset = [pad, pad, pad, pad], n = 99, skip = 0, ...more } = {}) {
        const [cw, ch] = boxOf(rot, w, d), [top, right, bottom, left] = inset;
        const fw = bw - left - right, fh = bh - top - bottom;
        const nx = Math.floor((fw + gx) / (cw + gx)), ny = Math.floor((fh + gy) / (ch + gy));
        if (nx < 1 || ny < 1) return [];
        const spareX = fw - (nx * cw + (nx - 1) * gx), spareY = fh - (ny * ch + (ny - 1) * gy);
        const fits = (x, y) => free(cellsOf(x, y, rot, w, d)) && chairCells(x, y, rot, w, d, more.seats)
          .every(([cx, cy]) => mine(cx, cy) && used[cy * cols + cx] !== 1 && !keep[cy * cols + cx]);
        let best = null;
        for (let oy = top ? -1 : 0; oy <= spareY + (bottom ? 1 : 0); oy++) for (let ox = left ? -1 : 0; ox <= spareX + (right ? 1 : 0); ox++) {
          const x0 = room.x0 + left + ox, y0 = room.y0 + top + oy;
          let count = 0;
          for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (fits(x0 + i * (cw + gx), y0 + j * (ch + gy))) count++;
          const off = Math.abs(ox - Math.floor(spareX / 2)) + Math.abs(oy - Math.floor(spareY / 2));
          if (!best || count > best.count || (count === best.count && off < best.off)) best = { x0, y0, count, off };
        }
        const placed = [];
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          if (placed.length >= n || (skip && rng.chance(skip))) continue;
          const got = put(kind, best.x0 + i * (cw + gx), best.y0 + j * (ch + gy), rot, { w, d, ...more });
          if (got) placed.push(got);
        }
        return placed;
      },
      /** The clear w × h block nearest a point, for a group of pieces. */
      space(w, h, [fx, fy] = [0.5, 0.5]) {
        const tx = room.x0 + bw * fx, ty = room.y0 + bh * fy;
        let best = null;
        for (let y = room.y0; y + h - 1 <= room.y1; y++) for (let x = room.x0; x + w - 1 <= room.x1; x++) {
          const dist = Math.hypot(x + w / 2 - tx, y + h / 2 - ty);
          if (best && dist >= best.dist) continue;
          const cells = cellsOf(x, y, 0, w, h);
          if (free(cells) && !cells.some(([cx, cy]) => laid[cy * cols + cx])) best = { x, y, dist };
        }
        return best;
      },
      rug(tone = 0, share = 0.6) {
        const w = Math.max(2, Math.min(bw - 1, Math.round(bw * share))), d = Math.max(2, Math.min(bh - 1, Math.round(bh * share)));
        if (bw < 3 || bh < 3) return null;
        return kit.mid('rug', { w, d, flat: true, tone });
      },
      /** A counter with room behind it, shelves on the wall at its back. */
      bar(most, { back = 'bottles', front = 'bar', stools = true, least = 3, prefer = 'far' } = {}) {
        for (let w = most; w >= least; w--) {
          const list = places(w, 3, { tall: true }).map((c) => ({ ...c, s: (prefer === 'far' ? c.door : -c.middle) * 0.6 + c.ends + rng() }));
          for (const c of list.sort((a, b) => b.s - a.s).slice(0, 10)) {
            // back row on the wall, the serving lane, then the counter
            const [bx, by] = c.rot === 0 ? [c.x, c.y] : c.rot === 2 ? [c.x, c.y + 2] : c.rot === 3 ? [c.x, c.y] : [c.x + 2, c.y];
            const [fx, fy] = c.rot === 0 ? [c.x, c.y + 2] : c.rot === 2 ? [c.x, c.y] : c.rot === 3 ? [c.x + 2, c.y] : [c.x, c.y];
            const lane = c.rot % 2 ? [c.x + 1, c.y + (w >> 1)] : [c.x + (w >> 1), c.y + 1];
            const counter = put(front, fx, fy, c.rot, { w, d: 1, ...(stools ? { seats: 's' } : {}) });
            if (!counter) continue;
            const li = lane[1] * cols + lane[0];
            gates[id].push(li);
            if (!passable(id)) { // nobody could get behind it
              gates[id].pop(); pieces.pop();
              for (const [cx, cy] of [...cellsOf(fx, fy, c.rot, w, 1), ...chairCells(fx, fy, c.rot, w, 1, stools ? 's' : '')]) used[cy * cols + cx] = 0;
              continue;
            }
            put(back, bx, by, c.rot, { w, d: 1, wall: true });
            for (let k = 0; k < w; k++) { const i = c.rot % 2 ? (c.y + k) * cols + c.x + 1 : (c.y + 1) * cols + c.x + k; if (!used[i]) keep[i] = 1; }
            return counter;
          }
        }
        return null;
      },
    };
    return kit;
  }
}

// ---------- what goes in each kind of room ----------

export const size = (k, per, lo, hi) => Math.max(lo, Math.min(hi, Math.round(k.area / per)));

function fire(k) { k.wall('hearth', { w: k.area > 14 ? 2 : 1, tall: true, prefer: 'outer middle' }); }

function sleep(k, { double = false } = {}) {
  if (double && k.area >= 12 && k.wall('doublebed', { w: 2, d: 2, prefer: 'middle far' }).length) return;
  if (!k.wall('bed', { w: 1, d: 2, prefer: 'corner far' }).length) k.wall('bed', { w: 1, d: 2 });
}

/** A sofa, two armchairs and a low table on a rug, out in the room. */
function sitting(k, at) {
  const spot = k.space(4, 3, at);
  if (!spot) return false;
  const { x, y } = spot;
  k.put('rug', x, y, 0, { w: 4, d: 3, flat: true, tone: k.rng.int(0, 2) });
  k.put('sofa', x + 1, y, 0, { w: 2 });
  k.put('lowtable', x + 1, y + 1, 0, { w: 2 });
  k.put('armchair', x, y + 1, 3);
  k.put('armchair', x + 3, y + 1, 1);
  return true;
}
/** A point `t` of the way along the room's length. */
const along = (k, t, side = 0.5) => (k.wide ? [t, side] : [side, t]);
/** The end of the room people face: east or west in a wide one, else north. */
export const front = (k) => (k.wide ? (k.rng.chance(0.5) ? 1 : 3) : 0);
/** Benches in rows facing that end, `clear` cells back from it. */
export function facing(k, rot, kind, clear, { most = 4, ...more } = {}) {
  const inset = [1, 1, 1, 1];
  inset[rot] = clear;
  k.rows(kind, { w: Math.max(2, Math.min(most, (rot % 2 ? k.h : k.w) - 2)), d: 1, gx: 1, gy: 1, inset, rot: (rot + 2) % 4, n: 24, ...more });
}

const FITS = {
  bare() {},
  backstage(k) {
    k.wall('trunk', { n: 2 });
    if (Math.min(k.w, k.h) < 3) return;
    k.wall('dresser', { w: 2 }); k.wall('coatrail', { w: 2, tall: true }); k.wall('crate', { n: 3, prefer: 'corner' }); k.wall('ropes', { tall: true });
  },
  hall(k) {
    if (k.area >= 14) k.rug(1, 0.5);
    k.wall('coats', { prefer: 'near', tall: true });
    if (k.area >= 12) k.wall('sidetable', { w: 2, prefer: 'middle' });
    if (k.area >= 30) { k.wall('clock', { tall: true }); k.wall('plant', { n: 2, prefer: 'corner' }); }
    if (k.area >= 40) k.wall('statue', { n: 2, prefer: 'middle' });
  },
  landing(k) { if (k.area >= 40) sitting(k); if (k.area >= 8) k.wall('sidetable', { prefer: 'corner' }); if (k.area >= 14) k.wall('plant', { prefer: 'corner' }); },
  corridor(k) { k.wall('bench', { w: 2, n: size(k, 45, 0, 3) }); if (k.rng.chance(0.5)) k.wall('plant', { prefer: 'corner' }); },
  lobby(k) {
    k.rug(0, 0.45);
    if (/lobby/i.test(k.room.role) && k.area >= 20) k.bar(4, { back: 'pigeonholes', front: 'desk-long', stools: false, prefer: 'middle' });
    k.wall('sofa', { w: 2, n: size(k, 26, 1, 4), prefer: 'middle' });
    k.wall('plant', { n: 2, prefer: 'corner' });
    if (k.area >= 30) k.mid('roundtable', { seats: '', at: [0.5, 0.55] });
  },
  reception(k) {
    k.bar(Math.min(5, Math.max(k.w, k.h) - 2), { back: 'files', front: 'desk-long', stools: false, prefer: 'middle' });
    k.wall('bench', { w: 2, n: size(k, 18, 1, 4) });
    k.wall('plant', { prefer: 'corner' });
  },
  waiting(k) {
    k.wall('bench', { w: 2, n: size(k, 10, 2, 8) });
    if (k.area >= 24) k.rows('bench', { w: 2, d: 1, gx: 2, gy: 2, pad: 2, n: 6 });
    k.wall('plant', { prefer: 'corner' });
  },
  porch(k) { k.wall('bench', { w: 2, n: 2, rots: [1, 3] }); },
  gallery(k) {
    if (Math.min(k.w, k.h) <= 2) { k.wall('bench', { w: 2, n: size(k, 24, 0, 3) }); k.wall('plant', { n: 2, prefer: 'corner' }); return; }
    k.rows('case', { w: 2, d: 1, gx: 2, gy: 2, pad: 2, rot: k.wide ? 0 : 1, n: 8, skip: 0.15 });
    k.wall('statue', { n: size(k, 26, 1, 4), prefer: 'corner' });
    k.wall('case', { w: 2, n: size(k, 26, 1, 4), prefer: 'middle' });
  },
  taproom(k) {
    k.bar(Math.min(6, Math.max(k.w, k.h) - 3));
    fire(k);
    k.rows('longtable', { w: 3, d: 1, gx: 2, gy: 3, pad: 2, rot: k.wide ? 0 : 1, seats: 'ns', n: size(k, 70, 0, 3), skip: 0.3 });
    k.rows('roundtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: size(k, 13, 2, 14) });
    k.wall('barrel', { n: 2, prefer: 'corner' });
  },
  snug(k) { fire(k); k.mid('roundtable', { seats: 'nesw' }); k.wall('settle', { w: 2, prefer: 'corner' }); k.wall('sidetable', {}); },
  barroom(k) {
    k.bar(Math.min(6, Math.max(k.w, k.h) - 2));
    k.rows('roundtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: size(k, 13, 1, 10) });
    k.wall('sofa', { w: 2, n: size(k, 40, 0, 3) });
  },
  club(k) {
    k.bar(Math.min(6, Math.max(k.w, k.h) - 3));
    k.wall('bandstand', { w: 4, d: 2, prefer: 'middle' }).length || k.wall('piano', { w: 2, prefer: 'corner' });
    k.rows('roundtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: size(k, 16, 2, 14), skip: 0.12 });
    k.wall('sofa', { w: 2, n: 3 });
  },
  cards(k) { k.rug(2, 0.6); k.rows('cardtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: 6 }) .length || k.mid('cardtable', { seats: 'nesw' }); k.wall('sidetable', { w: 2 }); },
  dancefloor(k) { k.wall('speaker', { n: 2, prefer: 'corner', tall: true }); },
  lounge(k) {
    k.rug(2, 0.55);
    k.line('booth', { w: 2, d: 2, gap: 1, rots: k.wide ? [0] : [3], n: 4 }).length || k.wall('sofa', { w: 2, n: 2, prefer: 'middle' });
    k.rows('roundtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: size(k, 20, 1, 6) });
    k.wall('plant', { n: 2, prefer: 'corner' });
  },
  dining(k) {
    const len = Math.max(2, Math.min(7, Math.max(k.w, k.h) - 3));
    k.rug(0, 0.7);
    for (let w = len; w >= 1; w--) if (k.mid('longtable', { w, d: 1, rot: k.wide ? 0 : 1, seats: w > 1 ? 'nesw' : 'nesw', within: 2.5 })) break;
    fire(k);
    k.wall('sideboard', { w: 2, prefer: 'middle' });
    if (k.area >= 24) k.wall('plant', { n: 2, prefer: 'corner' });
  },
  restaurant(k) {
    k.wall('sideboard', { w: 2, n: 2, prefer: 'near' });
    k.rows('longtable', { w: 2, d: 1, gx: 2, gy: 2, pad: 1, seats: 'ns', n: size(k, 40, 0, 4), skip: 0.4 });
    k.rows('roundtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: 24 });
    k.wall('plant', { n: 2, prefer: 'corner' });
  },
  diner(k) {
    k.bar(Math.min(9, k.w - 3), { back: 'worktop', front: 'bar' });
    k.line('booth', { w: 2, d: 2, gap: 0, rots: [2], n: 10 });
    k.line('booth', { w: 2, d: 2, gap: 0, rots: [1, 3], n: 6 });
    k.rows('roundtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: 6 });
    k.wall('jukebox', { prefer: 'corner', tall: true });
  },
  cafe(k) { k.bar(3, { back: 'worktop', front: 'bar' }); k.rows('roundtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: 8 }); k.wall('plant', { prefer: 'corner' }); },
  greathall(k) {
    const far = k.wide ? (k.rng.chance(0.5) ? 1 : 3) : 0;
    k.wall('hightable', { w: Math.min(4, (k.wide ? k.h : k.w) - 3), d: 2, rots: [far], prefer: 'middle' });
    k.mid('rug', { w: Math.max(2, (k.wide ? k.w : k.h) - 5), d: 1, rot: k.wide ? 0 : 1, flat: true, tone: 0 });
    for (let pass = 0; pass < 1; pass++) k.rows('longtable', { w: Math.max(3, Math.floor(((k.wide ? k.w : k.h) - 9) / 2)), d: 1, gx: k.wide ? 2 : 3, gy: k.wide ? 3 : 2, pad: 2, rot: k.wide ? 0 : 1, seats: 'ns', n: 4 });
    fire(k); fire(k);
    k.wall('rack', { n: 2, tall: true });
    k.wall('barrel', { n: 2, prefer: 'corner' });
  },
  mess(k) {
    const along = k.wide ? k.w : k.h;
    k.rows('longtable', { w: Math.max(2, Math.min(6, along - 4)), d: 1, gx: 2, gy: 2, pad: 1, rot: k.wide ? 0 : 1, seats: 'ns', n: 9 });
    if (!k.modern) fire(k);
    k.wall('sideboard', { w: 2, prefer: 'near' });
    k.wall('barrel', { prefer: 'corner' });
  },
  living(k) {
    fire(k);
    if (k.area >= 40 && sitting(k, along(k, 0.35))) k.mid('roundtable', { seats: 'nesw', at: along(k, 0.78) });
    else {
      k.rug(k.rng.int(0, 2), 0.5);
      k.wall('sofa', { w: 2, prefer: 'middle' });
      k.wall('armchair', { n: k.area >= 16 ? 2 : 1, prefer: 'far' });
      if (k.area >= 20) k.mid('lowtable', { w: 2 });
    }
    k.wall('bookcase', { w: 2, tall: true, prefer: 'corner' });
    k.wall('plant', { prefer: 'corner' });
    if (k.area >= 26) k.wall('sidetable', {});
  },
  drawing(k) {
    k.rug(k.rng.int(0, 2), 0.6);
    fire(k);
    if (k.area >= 30) k.wall('grandpiano', { w: 2, d: 2, prefer: 'corner' }); else k.wall('piano', { w: 2, prefer: 'middle' });
    k.wall('sofa', { w: 2, n: 2, prefer: 'middle' });
    k.wall('armchair', { n: 2, prefer: 'far' });
    k.mid('lowtable', { w: 2 });
    k.wall('plant', { n: 2, prefer: 'corner' });
  },
  conservatory(k) { k.wall('plant', { n: size(k, 5, 3, 9) }); k.mid('roundtable', { seats: 'nesw' }); k.wall('bench', { w: 2 }); },
  billiards(k) { k.mid('billiards', { w: 4, d: 2, rot: k.wide ? 0 : 1 }) || k.mid('billiards', { w: 3, d: 2, rot: k.wide ? 0 : 1 }); fire(k); k.wall('armchair', { n: 3, prefer: 'corner' }); k.wall('sidetable', { w: 2 }); },
  shop(k) {
    k.bar(Math.min(4, Math.max(k.w, k.h) - 3), { back: 'shelf', front: 'counter', stools: false });
    k.line('shelf', { w: 2, gap: 0, rots: [0, 1, 3], tall: true, n: 8 });
    k.rows('display', { w: 2, d: 1, gx: 2, gy: 2, pad: 2, n: size(k, 18, 1, 6) });
    k.wall('crate', { n: 1, prefer: 'corner' });
  },
  ticket(k) { k.wall('counter', { w: 2, prefer: 'near' }); k.wall('files', { prefer: 'corner', tall: true }); k.wall('safe', { prefer: 'corner' }); k.mid('chair', { soft: true }); },
  forge(k) {
    k.wall('forge', { w: 2, d: 2, tall: true, prefer: 'outer far' });
    k.mid('anvil', { at: [0.5, 0.45] });
    k.wall('trough', { w: 2 });
    k.wall('workbench', { w: 3, prefer: 'middle' });
    k.wall('rack', { n: 3, tall: true });
    k.wall('coal', { prefer: 'corner' });
    k.wall('barrel', { n: 2, prefer: 'corner' });
  },
  garage(k) {
    k.rows('car', { w: 2, d: 3, gx: 2, gy: 1, pad: 1, rot: 0, n: size(k, 26, 1, 4) });
    k.wall('workbench', { w: 3, prefer: 'middle' });
    k.wall('tyres', { n: 2, prefer: 'corner' });
    k.wall('barrel', { n: 2, prefer: 'corner' });
  },
  workshop(k) {
    k.line('workbench', { w: 3, gap: 1, n: 3 });
    k.mid('worktable', { w: 2, d: 1, rot: k.wide ? 0 : 1 });
    k.wall('shelf', { w: 2, n: 2, tall: true });
    k.wall('crate', { n: 2, prefer: 'corner' });
    k.wall('barrel', { prefer: 'corner' });
  },
  guardroom(k) { k.wall('rack', { n: size(k, 14, 1, 3), tall: true }); k.mid('longtable', { w: 2, seats: 'ns', rot: k.wide ? 0 : 1 }); if (!k.under) fire(k); k.wall('chest', { prefer: 'corner' }); k.wall('bench', { w: 2 }); },
  armoury(k) { k.line('rack', { gap: 0, rots: [0, 1, 2, 3], tall: true, n: size(k, 3, 3, 12) }); k.mid('worktable', { w: 2, rot: k.wide ? 0 : 1 }); k.wall('chest', { n: 1 }); },
  lockers(k) { k.line('lockers', { w: 2, gap: 0, rots: k.wide ? [0, 2] : [1, 3], tall: true, n: 8 }); k.mid('bench', { w: Math.min(4, Math.max(k.w, k.h) - 3), rot: k.wide ? 0 : 1 }); },
  desks(k) {
    k.rows('desk', { w: 2, d: 2, gx: 1, gy: 1, pad: 1, n: size(k, 9, 2, 16) });
    k.line('files', { gap: 0, rots: [k.wide ? 1 : 0], tall: true, n: 3 });
    k.wall('bookcase', { w: 2, tall: true, prefer: 'corner' });
    k.wall('plant', { prefer: 'corner' });
  },
  office(k) {
    if (k.area >= 55) { // a grand one: the desk at one end, somewhere to sit at the other
      const end = k.rng.chance(0.5) ? 0.24 : 0.76;
      k.mid('rug', { w: 4, d: 3, flat: true, tone: k.rng.int(0, 2), at: along(k, end) });
      k.mid('desk', { w: 2, d: 2, at: along(k, end), within: 3 });
      sitting(k, along(k, 1 - end));
      if (k.area >= 100) k.mid('longtable', { w: 3, seats: 'ns', at: along(k, 0.5) });
      k.line('bookcase', { w: 2, gap: 0, tall: true, n: 4 });
      k.wall('files', { n: 2, tall: true, prefer: 'corner' }); k.wall('globe', {}); k.wall('plant', { n: 2, prefer: 'corner' }); k.wall('safe', { prefer: 'corner' });
      return;
    }
    if (k.area >= 12) k.rug(k.rng.int(0, 2), 0.5);
    (k.area >= 12 && k.mid('desk', { w: 2, d: 2, at: [0.5, 0.4], within: 2.2 })) || k.wall('writingdesk', { w: 2, prefer: 'middle' }).length || k.wall('writingdesk', { w: 1 });
    k.wall('bookcase', { w: 2, tall: true, prefer: 'corner' }).length || k.wall('files', { tall: true });
    k.wall('files', { tall: true, prefer: 'corner' });
    if (k.area >= 12) k.wall('chair', { soft: true, n: 2, prefer: 'near' });
    if (k.rng.chance(0.4)) k.wall('safe', { prefer: 'corner' }); else k.wall('plant', { prefer: 'corner' });
  },
  study(k) { k.line('bookcase', { w: 2, gap: 0, rots: [k.rng.int(0, 3)], tall: true, n: 3 }); k.wall('writingdesk', { w: 2, prefer: 'middle' }); if (k.area >= 12) { fire(k); k.wall('armchair', { n: 1, prefer: 'far' }); k.rug(1, 0.45); } },
  library(k) {
    k.line('bookcase', { w: 2, gap: 0, rots: [0, 1, 2, 3], tall: true, n: size(k, 7, 3, 14) });
    k.rug(1, 0.5);
    if (k.area >= 20) k.mid('longtable', { w: 3, rot: k.wide ? 0 : 1, seats: 'ns' }); else k.mid('roundtable', { seats: 'ns' });
    k.wall('armchair', { n: 2, prefer: 'corner' });
    k.wall('globe', {});
  },
  reading(k) {
    k.line('bookcase', { w: 2, gap: 1, rots: [0, 1, 2, 3], tall: true, n: 14 });
    k.mid('desk-round', { w: 2, d: 2, at: along(k, 0.5), within: 3 });
    k.rows('longtable', { w: Math.max(2, Math.min(5, Math.floor((k.w - 8) / 3))), d: 1, gx: 2, gy: 2, pad: 2, seats: 'ns', n: 12 });
  },
  stacks(k) {
    const rot = k.wide ? 1 : 0;
    const len = (k.wide ? k.h : k.w) - 2;
    if (len >= 2) k.rows('stack', { w: Math.min(len, 8), d: 1, gx: rot ? 1 : 2, gy: rot ? 2 : 1, pad: 1, rot, n: 20 });
    k.line('bookcase', { w: 2, gap: 0, rots: [0, 1, 2, 3], tall: true, n: 4 });
    k.wall('ladder', { tall: true });
  },
  maproom(k) { k.mid('worktable', { w: 2, d: 2 }) || k.mid('worktable', { w: 2 }); k.line('files', { w: 1, gap: 0, tall: true, n: 6 }); k.wall('globe', { prefer: 'corner' }); },
  records(k) { k.line('files', { gap: 0, rots: [0, 1, 2, 3], tall: true, n: size(k, 3, 4, 14) }); if (k.area >= 20) k.rows('files-row', { w: 3, d: 1, gx: 1, gy: 2, pad: 2, n: 4 }); k.wall('writingdesk', { w: 2 }); },
  meeting(k) {
    const len = Math.max(2, Math.min(8, Math.max(k.w, k.h) - 4)), d = Math.min(k.w, k.h) >= 6 ? 2 : 1;
    for (let w = len; w >= 2; w--) if (k.mid('longtable', { w, d, rot: k.wide ? 0 : 1, seats: 'nesw', within: 2.5 })) break;
    k.wall('sideboard', { w: 2, prefer: 'middle' });
    k.wall('plant', { n: 2, prefer: 'corner' });
  },
  council(k) {
    const rot = front(k);
    k.wall('hightable', { w: Math.max(2, Math.min(4, (rot % 2 ? k.h : k.w) - 2)), d: 2, rots: [rot], prefer: 'middle' });
    facing(k, rot, 'pew', 4);
    k.wall('plant', { n: 2, prefer: 'corner' });
  },
  court(k) {
    const rot = front(k), near = rot === 1 ? 0.7 : rot === 3 ? 0.3 : 0.3;
    k.wall('hightable', { w: Math.max(2, Math.min(4, (rot % 2 ? k.h : k.w) - 2)), d: 2, rots: [rot], prefer: 'middle' });
    k.mid('dock', { w: 2, d: 1, rot, at: along(k, near, 0.25), within: 3 });
    facing(k, rot, 'pew', 6);
  },
  assembly(k) {
    const rot = front(k);
    k.wall('dais', { w: Math.max(3, (rot % 2 ? k.h : k.w) - 4), d: 2, rots: [rot], prefer: 'middle' });
    k.wall('piano', { w: 2, prefer: 'corner' });
    facing(k, rot, 'seats', 3, { most: 6, soft: true, n: 30 });
  },
  dayroom(k) { k.rows('roundtable', { gx: 2, gy: 2, pad: 1, seats: 'nesw', n: size(k, 18, 2, 8) }); k.wall('armchair', { n: size(k, 12, 2, 6) }); k.wall('piano', { w: 2, prefer: 'corner' }); k.wall('bookcase', { w: 2, tall: true }); },
  classroom(k) {
    // two to a desk, everyone facing the board
    const inset = [0, 0, 0, 0];
    let rot = front(k);
    const board = (side) => k.wall('board', { w: 3, rots: [side], prefer: 'middle', tall: true }).length;
    if (!board(rot) && board((rot + 2) % 4)) rot = (rot + 2) % 4; // windows took that wall
    inset[rot] = 2; inset[(rot + 2) % 4] = 1;
    k.rows('schooldesk', { w: 2, gx: 1, gy: 1, inset, rot: (rot + 2) % 4, n: 24 });
    k.wall('bookcase', { w: 2, tall: true, prefer: 'corner' });
  },
  nave(k, room) {
    // seats face whichever end the altar room is at: the north
    k.mid('rug', { w: 1, d: Math.max(3, k.h - 1), flat: true, tone: 0 });
    const half = Math.max(2, Math.min(4, Math.floor((k.w - 5) / 2)));
    const cx = (room.x0 + room.x1 + 1) / 2;
    for (let y = room.y0 + 2; y <= room.y1 - 2; y += 2) for (const side of [-1, 1]) {
      const x = side < 0 ? Math.ceil(cx - 1 - half) : Math.floor(cx + 1);
      for (let w = half; w >= 2; w--) if (k.put('pew', side < 0 ? x + half - w : x, y, 2, { w, d: 1 })) break;
    }
    k.wall('font', { prefer: 'near' });
    k.wall('candles', { n: 4, prefer: 'corner' });
  },
  chancel(k) {
    k.rug(0, 0.5);
    k.wall('altar', { w: Math.min(3, Math.max(2, k.w - 3)), d: 1, rots: [0], prefer: 'middle' }).length || k.wall('altar', { w: 2, prefer: 'far middle' });
    k.wall('candles', { n: 2, prefer: 'corner' });
    if (k.area >= 24) { k.wall('organ', { w: 2, prefer: 'middle', rots: [1, 3], tall: true }); k.wall('lectern', {}); }
  },
  chapel(k) { k.wall('altar', { w: 2, prefer: 'far middle' }); k.rows('pew', { w: 2, d: 1, gx: 1, gy: 1, pad: 1, rot: 2, n: 4 }); k.wall('candles', { n: 2, prefer: 'corner' }); },
  vestry(k) { k.wall('wardrobe', { w: 2, tall: true, prefer: 'corner' }); k.wall('writingdesk', { w: 2 }); k.wall('chest', {}); k.wall('chair', { soft: true }); },
  crypt(k) { k.rows('tomb', { w: 1, d: 2, gx: 2, gy: 2, pad: 1, n: 14, skip: 0.1 }); k.wall('candles', { n: 4, prefer: 'corner' }); },
  tomb(k) { k.mid('tomb', { w: 2, d: 3 }) || k.mid('tomb', { w: 1, d: 2 }); k.wall('statue', { n: 2, prefer: 'corner' }); k.wall('candles', { n: 2 }); },
  ossuary(k) { k.line('bones', { gap: 0, rots: [0, 1, 2, 3], tall: true, n: 12 }); },
  bells(k) { k.mid('bell', { w: 2, d: 2 }); k.wall('ladder', { tall: true }); },
  kitchen(k) {
    if (k.modern) {
      k.wall('stove', { w: k.area >= 24 ? 2 : 1, prefer: 'outer middle' });
      k.wall('sink', { prefer: 'outer' });
      k.run('worktop', Math.min(5, Math.max(k.w, k.h) - 2));
      k.wall('icebox', { tall: true, prefer: 'corner' });
    } else {
      k.wall('hearth', { w: 2, tall: true, prefer: 'outer middle' });
      k.run('worktop', Math.min(4, Math.max(k.w, k.h) - 2));
      k.wall('barrel', { n: 2, prefer: 'corner' });
    }
    if (k.area >= 14) k.mid('worktable', { w: k.area >= 30 ? 3 : 2, d: 1, rot: k.wide ? 0 : 1 });
    k.wall('shelf', { w: 2, n: k.area >= 20 ? 2 : 1, tall: true });
  },
  kitchenette(k) { k.wall('stove', {}); k.wall('sink', {}); k.wall('worktop', {}); },
  scullery(k) { k.wall('sink', { w: 1 }); k.run('worktop', 3, { least: 1 }); k.wall('washtub', { n: 1 }); k.wall('shelf', { tall: true }); },
  pantry(k) { k.line('shelf', { gap: 0, rots: k.wide ? [0, 2] : [1, 3], tall: true, n: size(k, 3, 2, 8) }); k.wall('sack', { n: 2, prefer: 'corner' }); k.wall('barrel', { prefer: 'corner' }); },
  dairy(k) { k.line('worktop', { w: 2, gap: 1, n: 3 }); k.wall('churn', { n: 2 }); k.wall('barrel', { prefer: 'corner' }); },
  laundry(k) { k.wall('washtub', { n: size(k, 10, 2, 5) }); k.mid('worktable', { w: 2, rot: k.wide ? 0 : 1 }); k.wall('shelf', { w: 2, tall: true }); k.wall('basket', { n: 2, prefer: 'corner' }); },
  linen(k) { k.line('shelf', { gap: 0, tall: true, n: size(k, 3, 2, 6) }); k.wall('basket', { prefer: 'corner' }); },
  sewing(k) { k.wall('writingdesk', { w: 2, prefer: 'outer' }); k.wall('dummy', {}); k.wall('wardrobe', { tall: true, prefer: 'corner' }); k.wall('armchair', {}); },
  boiler(k) { k.wall('boiler', { w: 2, d: 2, prefer: 'far', tall: true }); k.wall('coal', { n: 2, prefer: 'corner' }); k.wall('toolrack', { tall: true }); k.wall('barrel', {}); },
  coal(k) { k.wall('coal', { n: size(k, 4, 2, 6), prefer: 'far' }); },
  staffroom(k) { k.mid('longtable', { w: Math.min(3, Math.max(k.w, k.h) - 3), rot: k.wide ? 0 : 1, seats: 'ns' }); k.wall('lockers', { w: 2, tall: true, prefer: 'corner' }); k.wall('worktop', { w: 2 }); k.wall('sofa', { w: 2 }); },
  tack(k) { k.line('rack', { gap: 0, tall: true, n: 4 }); k.wall('chest', {}); },
  hay(k) { k.wall('hay', { n: size(k, 3, 2, 6), prefer: 'far' }); },
  store(k) {
    k.wall('crate', { n: size(k, 7, 2, 7), prefer: 'corner' });
    k.wall('barrel', { n: size(k, 10, 1, 6), prefer: 'corner' });
    k.wall('shelf', { w: 2, n: size(k, 14, 1, 4), tall: true });
    k.wall('sack', { n: size(k, 16, 1, 3) });
    if (k.area >= 40) k.rows('crates', { w: 2, d: 2, gx: 2, gy: 2, pad: 2, n: size(k, 14, 3, 20), skip: 0.25 });
  },
  tools(k) { k.line('toolrack', { gap: 0, tall: true, n: 3 }); k.wall('workbench', { w: 2 }); k.wall('barrel', { prefer: 'corner' }); },
  warehouse(k) {
    k.rows('crates', { w: 2, d: 2, gx: 1, gy: 2, pad: 2, n: 40, skip: 0.22 });
    k.wall('crate', { n: 5, prefer: 'corner' });
    k.wall('barrel', { n: 5 });
    k.wall('sack', { n: 3 });
  },
  alecellar(k) { k.line('cask', { w: 1, d: 1, gap: 0, rots: [0, 1, 2, 3], n: size(k, 4, 4, 14) }); k.wall('crate', { n: 2, prefer: 'corner' }); if (k.area > 40) k.rows('cask', { gx: 1, gy: 2, pad: 3, n: 8 }); },
  winecellar(k) { k.line('winerack', { w: 2, gap: 0, rots: [0, 1, 2, 3], tall: true, n: size(k, 8, 2, 8) }); if (k.area >= 24) k.rows('winerack', { w: 3, d: 1, gx: 2, gy: 1, pad: 2, n: 4 }); k.wall('cask', { n: 2, prefer: 'corner' }); },
  still(k) { k.wall('still', { w: 2, d: 2, prefer: 'far' }); k.wall('cask', { n: 4 }); k.wall('sack', { n: 2 }); k.wall('worktop', { w: 2 }); },
  vault(k) { k.wall('chest', { n: size(k, 6, 2, 5), prefer: 'far' }); k.wall('safe', { n: 1, prefer: 'far' }); k.wall('shelf', { w: 2, tall: true }); },
  luggage(k) { k.wall('trunk', { n: size(k, 4, 2, 6) }); k.wall('shelf', { w: 2, tall: true }); },
  cloakroom(k) { k.line('coatrail', { w: 2, gap: 0, tall: true, n: 4 }); k.wall('counter', { w: 2, prefer: 'near' }); },
  props(k) { k.wall('crate', { n: size(k, 8, 2, 8) }); k.wall('statue', { n: 1 }); k.wall('wardrobe', { w: 2, tall: true }); k.wall('trunk', { n: 2 }); if (k.area >= 40) k.rows('crates', { w: 2, d: 2, gx: 2, gy: 2, pad: 2, n: 8, skip: 0.3 }); },
  attic(k) { k.wall('trunk', { n: size(k, 10, 2, 6) }); k.wall('crate', { n: size(k, 14, 1, 4), prefer: 'corner' }); k.wall('armchair', {}); k.wall('wardrobe', { tall: true }); k.wall('dummy', {}); },
  bedroom(k) { sleep(k, { double: k.area >= 16 }); k.wall('wardrobe', { w: k.area >= 14 ? 2 : 1, tall: true, prefer: 'corner' }); k.wall('writingdesk', { w: 1, prefer: 'outer' }); if (k.area >= 12) k.rug(k.rng.int(0, 2), 0.45); k.wall('chest', {}); },
  masterbed(k) { sleep(k, { double: true }); if (k.area < 50 || !sitting(k)) k.rug(k.rng.int(0, 2), 0.5); fire(k); k.wall('wardrobe', { w: 2, tall: true, prefer: 'corner' }); k.wall('dresser', { w: 1, prefer: 'outer' }); k.wall('armchair', {}); k.wall('chest', {}); },
  guestroom(k) { sleep(k, { double: k.area >= 18 && k.rng.chance(0.6) }); if (k.area >= 16) k.wall('bed', { w: 1, d: 2, prefer: 'corner' }); k.wall('chest', { prefer: 'corner' }); k.wall('washstand', {}); if (k.area >= 12) k.rug(k.rng.int(0, 2), 0.35); },
  hotelroom(k) { sleep(k, { double: k.rng.chance(0.65) }); k.wall('wardrobe', { tall: true, prefer: 'corner' }); k.wall('washstand', {}); k.wall('writingdesk', { w: 1, prefer: 'outer' }); if (k.area >= 14) k.wall('armchair', { prefer: 'corner' }); },
  studio(k) { sleep(k); k.wall('stove', { prefer: 'corner' }); k.wall('sink', {}); k.mid('roundtable', { seats: 'ns' }); k.wall('wardrobe', { tall: true }); k.wall('armchair', {}); },
  bunks(k) { k.line('bunk', { w: 1, d: 2, gap: 1, n: size(k, 7, 2, 14) }); k.wall('chest', { n: size(k, 16, 1, 5) }); if (k.area >= 40) k.mid('longtable', { w: 2, seats: 'ns' }); },
  nursery(k) { k.wall('cot', { w: 1, d: 1, n: 1 }); k.wall('bed', { w: 1, d: 2, prefer: 'corner' }); k.rug(2, 0.5); k.wall('toychest', {}); k.wall('horse', {}); k.wall('bookcase', { tall: true }); },
  dressing(k) { k.run('dresser', 3, { least: 1 }); k.wall('wardrobe', { w: k.area >= 10 ? 2 : 1, tall: true, prefer: 'corner' }); k.wall('coatrail', { tall: true }); k.wall('chair', { soft: true }); },
  bathroom(k) { k.wall('tub', { w: 1, d: 2, prefer: 'corner' }).length || k.wall('tub', { w: 2, d: 1 }); k.wall('toilet', { prefer: 'corner' }); k.wall('basin', {}); },
  privy(k) { k.wall('privy', { prefer: 'far' }); k.wall('washstand', {}); },
  washroom(k) { k.line(k.modern ? 'toilet' : 'privy', { gap: 0, rots: [k.wide ? 0 : 3], n: size(k, 6, 1, 4) }); k.line(k.modern ? 'basin' : 'washstand', { gap: 0, rots: [k.wide ? 2 : 1, k.wide ? 1 : 2], n: size(k, 7, 1, 3) }); },
  scrub(k) { k.line('basin', { gap: 0, n: 3 }); k.wall('shelf', { tall: true }); },
  cell(k) { k.wall('pallet', { w: 1, d: 2, prefer: 'far corner' }).length || k.wall('pallet', { w: 2, d: 1 }); k.wall('bucket', { prefer: 'corner' }); },
  interview(k) { k.mid('longtable', { w: k.area >= 12 ? 2 : 1, seats: 'ns' }); k.wall('chair', { soft: true, prefer: 'corner' }); },
  ward(k) { k.line('hospitalbed', { w: 1, d: 2, gap: 1, n: size(k, 6, 2, 20) }); k.wall('cabinet', { n: 2, prefer: 'corner', tall: true }); if (k.area >= 40) k.mid('desk', { w: 2, d: 2 }); },
  privateward(k) { k.wall('hospitalbed', { w: 1, d: 2, prefer: 'far middle' }); k.wall('chair', { soft: true }); k.wall('basin', {}); k.wall('cabinet', { tall: true, prefer: 'corner' }); },
  theatre(k) { k.mid('operating', { w: 1, d: 2 }); k.wall('cabinet', { n: 3, tall: true }); k.wall('basin', { n: 2 }); k.wall('trolley', { n: 2 }); },
  treatment(k) { k.mid('operating', { w: 1, d: 2 }); k.wall('cabinet', { n: 2, tall: true }); k.wall('machine', { w: 2, prefer: 'far' }); k.wall('basin', {}); },
  consulting(k) { k.wall('writingdesk', { w: 2, prefer: 'outer' }); k.wall('couch', { w: 2, prefer: 'far' }); k.wall('chair', { soft: true, n: 1 }); k.wall('cabinet', { tall: true, prefer: 'corner' }); k.wall('basin', {}); },
  dispensary(k) { k.wall('counter', { w: Math.min(3, Math.max(k.w, k.h) - 2), prefer: 'near' }); k.line('cabinet', { gap: 0, tall: true, n: 5 }); },
  hydro(k) { k.line('tub', { w: 1, d: 2, gap: 1, n: 6 }); k.wall('basin', { n: 1 }); k.wall('bench', { w: 2 }); },
  mortuary(k) { k.wall('drawers', { w: Math.min(4, Math.max(k.w, k.h) - 2), prefer: 'far', tall: true }); k.rows('slab', { w: 1, d: 2, gx: 2, gy: 1, pad: 1, n: 3 }); k.wall('basin', {}); k.wall('cabinet', { tall: true }); },
  lab(k) { k.line('labbench', { w: 3, gap: 1, n: 3 }); k.mid('labbench', { w: 3, rot: k.wide ? 0 : 1 }); k.wall('cabinet', { n: 2, tall: true }); k.wall('basin', {}); },
  observatory(k) { k.mid('telescope', { w: 2, d: 2 }); k.line('bookcase', { w: 2, gap: 1, tall: true, n: 4 }); k.wall('writingdesk', { w: 2 }); k.wall('globe', {}); },
  auditorium(k, room) {
    // rows of seats facing the stage to the north, with aisles
    const lanes = k.w >= 16 ? 3 : 2, aisle = 1;
    const each = Math.floor((k.w - 2 - (lanes - 1) * aisle) / lanes);
    if (each < 2) return;
    const x0 = room.x0 + Math.floor((k.w - (each * lanes + (lanes - 1) * aisle)) / 2);
    for (let y = room.y0 + (k.h > 6 ? 2 : 1); y <= room.y1 - 1; y++) for (let l = 0; l < lanes; l++) {
      for (let w = each; w >= 2; w--) if (k.put('seats', x0 + l * (each + aisle) + ((each - w) >> 1), y, 2, { w, d: 1, soft: true })) break;
    }
  },
  stage(k) { k.wall('backdrop', { w: Math.max(3, k.w - 4), rots: [0], prefer: 'middle', tall: true }); if (k.room.band && k.mid('bandstand', { w: 4, d: 2 })) return; if (k.rng.chance(0.6)) k.mid('piano', { w: 2, at: [0.2, 0.5] }); k.mid('chair', { soft: true, at: [0.65, 0.5] }); },
  wings(k) { k.wall('crate', { n: 2 }); k.wall('ropes', { tall: true }); },
  aisle() {},
  stable(k) { k.line('stall', { w: 2, d: 2, gap: 0, rots: k.wide ? [0] : [3], n: 8 }); k.wall('trough', { w: 2 }); k.wall('hay', { n: 2, prefer: 'corner' }); },
  barn(k) { k.wall('hay', { n: size(k, 8, 3, 9), prefer: 'corner' }); k.mid('cart', { w: 2, d: 3 }); k.wall('toolrack', { tall: true }); k.wall('barrel', { n: 2 }); },
  coachyard(k) { k.mid('well', { at: [0.3, 0.35] }); k.wall('trough', { w: 2 }); k.mid('cart', { w: 2, d: 3, at: [0.7, 0.45] }); k.wall('hay', { n: 2, prefer: 'corner' }); k.wall('barrel', { n: 2, prefer: 'corner' }); },
  platform(k) { k.wall('bench', { w: 2, n: size(k, 24, 1, 5), rots: [2] }); k.wall('trunk', { n: 2 }); k.wall('lamp', { n: 3 }); },
  battlements(k) { k.mid('brazier', {}); k.wall('crate', { n: 3, prefer: 'corner' }); k.wall('barrel', { n: 2 }); k.wall('rack', { n: 2 }); },
  brazier(k) { k.mid('brazier', {}); },
  wellroom(k) { k.mid('well', {}); k.wall('bucket', { n: 2 }); k.wall('barrel', { n: 2, prefer: 'corner' }); },
};

// ---------- outside the walls ----------

/** Paving, streets, roofs and rock for the cells no room covers, and what
 *  stands on them. Fills f.surface and f.outdoors. */
export function layGrounds(f, { type, p, below, rng }) {
  const { cols, rows, grid, surface } = f;
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? OUT : grid[y * cols + x]);
  f.outdoors = [];
  if (f.spec.under) { for (let i = 0; i < grid.length; i++) if (grid[i] === OUT) surface[i] = 'rock'; return; }
  if (f.index) {
    for (let i = 0; i < grid.length; i++) if (grid[i] === OUT) surface[i] = below && below.grid[i] !== OUT ? (surface[i] === 'void' ? 'void' : 'roof') : 'air';
    return;
  }
  const kind = type.ground;
  const front = f.foot.y + f.foot.h; // the first row past the street wall
  const base = { street: 'yard', grass: 'grass', graves: 'grass', court: 'paving', yard: 'yard' }[kind] || 'grass';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (grid[i] !== OUT) continue;
    const inside = surface[i];
    surface[i] = inside && inside !== 'rock' ? ({ garden: 'grass', graves: 'grass', yard: 'yard' }[inside] || inside) : base;
    if (kind === 'street' && y >= front) surface[i] = y < rows - 2 || rows - front <= 2 ? 'pavement' : 'road';
    else if (p.modern && y === rows - 1) surface[i] = 'pavement';
  }
  // a path from every outside door, straight on to the edge or the street
  const paths = new Set();
  const doors = f.links.filter((l) => l.b < 0 && !l.secret).flatMap((l) => l.cells.map((i) => ({ i, main: !!l.entry })));
  for (const { i, main } of doors) {
    const x = i % cols, y = (i / cols) | 0;
    const [dx, dy] = STEP.find(([sx, sy]) => at(x + sx, y + sy) === OUT) || [0, 1];
    const n = main && dy === 1 ? rows : 2;
    for (let k = 1; k <= n; k++) {
      const j = (y + dy * k) * cols + x + dx * k;
      if (at(x + dx * k, y + dy * k) !== OUT || x + dx * k < 0 || y + dy * k < 0 || x + dx * k >= cols || y + dy * k >= rows) break;
      paths.add(j);
      if (surface[j] === 'grass' || surface[j] === 'yard') surface[j] = main ? 'path' : 'step';
    }
  }
  if (!p.grounds) return;

  const taken = new Uint8Array(cols * rows);
  const outdoors = f.outdoors;
  const room = (x, y, w, h, clear, surfaces) => {
    for (let yy = y - clear; yy < y + h + clear; yy++) for (let xx = x - clear; xx < x + w + clear; xx++) {
      const core = xx >= x && xx < x + w && yy >= y && yy < y + h;
      if (xx < 0 || yy < 0 || xx >= cols || yy >= rows) { if (core) return false; continue; }
      const i = yy * cols + xx;
      if (grid[i] !== OUT) return false;
      if (core && (taken[i] || paths.has(i) || (surfaces && !surfaces.includes(surface[i])))) return false;
    }
    return true;
  };
  const add = (kindName, n, { w = 1, h = 1, clear = 0, on, rot = 0, tries = 60, ...more } = {}) => {
    for (let k = 0; k < n; k++) for (let t = 0; t < tries; t++) {
      const x = rng.int(0, cols - w), y = rng.int(0, rows - h);
      if (!room(x, y, w, h, clear, on)) continue;
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) taken[yy * cols + xx] = 1;
      outdoors.push({ kind: kindName, x, y, w: rot % 2 ? h : w, d: rot % 2 ? w : h, rot, ...more });
      break;
    }
  };
  /** Along the outside of the walls: bushes, benches, crates by a back door. */
  const beside = (kindName, n, { on, sides = [0, 1, 2, 3], w = 1, ...more } = {}) => {
    const list = [];
    for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) for (const rot of sides) {
      const cells = Array.from({ length: w }, (_, k) => (rot % 2 ? [x, y + k] : [x + k, y]));
      const back = STEP[rot];
      if (cells.every(([cx, cy]) => at(cx, cy) === OUT && !taken[cy * cols + cx] && !paths.has(cy * cols + cx) && at(cx + back[0], cy + back[1]) === WALL && (!on || on.includes(surface[cy * cols + cx])))) list.push({ x, y, rot, cells });
    }
    for (let k = 0; k < n && list.length; k++) {
      const c = list.splice(rng.int(0, list.length - 1), 1)[0];
      if (c.cells.some(([cx, cy]) => taken[cy * cols + cx])) continue;
      for (const [cx, cy] of c.cells) taken[cy * cols + cx] = 1;
      outdoors.push({ kind: kindName, x: c.x, y: c.y, w, d: 1, rot: c.rot, wall: true, ...more });
    }
  };
  const ground = grid.reduce((n, v) => n + (v === OUT ? 1 : 0), 0);
  if (type.rails) {
    const y = Math.max(0, f.foot.y - 2);
    outdoors.push({ kind: 'track', x: 0, y, w: cols, d: 2, rot: 0 });
    for (let yy = y; yy < y + 2; yy++) for (let x = 0; x < cols; x++) { taken[yy * cols + x] = 1; if (at(x, yy) === OUT) surface[yy * cols + x] = 'ballast'; }
  }
  if (kind === 'street') {
    if (p.modern) { if (rows - front >= 3) add('car', rng.int(0, 2), { w: 4, h: 2, rot: 1, on: ['road'] }); add('lamppost', Math.max(1, Math.round(cols / 14)), { on: ['pavement'], clear: 0 }); beside('bin', 2, { on: ['yard'] }); }
    else add('cart', rng.int(0, 1), { w: 3, h: 2, rot: 1, on: ['road', 'yard'] });
    beside('crate', 3, { on: ['yard'] }); beside('barrel', 2, { on: ['yard'] });
    beside('plant', 2, { on: ['pavement'], sides: [0] });
    add('tree', Math.round(ground / 160), { w: 2, h: 2, clear: 1, on: ['yard'], tone: rng.int(0, 2) });
  } else if (kind === 'yard') {
    add('cart', 1, { w: 2, h: 3, on: ['yard'] }); beside('barrel', 3, { on: ['yard'] }); beside('woodpile', 2, { w: 2, on: ['yard'] });
    add('hay', 2, { on: ['yard'] }); add('tree', Math.round(ground / 120), { w: 2, h: 2, clear: 1, tone: rng.int(0, 2) });
    beside('trough', 1, { w: 2 });
  } else {
    if (kind === 'graves') add('grave', Math.round(ground / 9), { clear: 0, on: ['grass'], tries: 25 });
    if (kind === 'court') { beside('plant', 6, {}); add('statue', 2, { clear: 1 }); }
    if (kind === 'grass') {
      beside('flowers', 8, { sides: [0], on: ['grass'] }); beside('bush', 6, { on: ['grass'] });
      if (!p.modern) { add('well', 1, { clear: 1, on: ['grass', 'yard'] }); beside('woodpile', 1, { w: 2, on: ['grass', 'yard'], sides: [1, 2, 3] }); } else add('bench', 1, { w: 2, on: ['grass'], clear: 1 });
    }
    for (let k = 0; k < Math.round(ground / 55); k++) add('tree', 1, { w: 2, h: 2, clear: 1, on: ['grass'], tone: rng.int(0, 2) });
    add('bush', Math.round(ground / 60), { on: ['grass'], tone: rng.int(0, 2) });
  }
}
