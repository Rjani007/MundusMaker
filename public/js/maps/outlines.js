// Outlines round painted squares, shared by the dungeon and outdoor maps: the
// corners of a set of cells walked as loops, then a path whose corners are
// square, round or rough. Needs a browser's Path2D only when it draws.

import { hash, SURFACE_CELL } from './surfaces.js';

const C = SURFACE_CELL;
export const CURVE = 0, SHARP = 1, ROUGH = 2; // how a line goes round a corner

/** The outlines of a set of cells as loops of corners, walked with the cells on
 *  the right. Cells that only touch at a corner stay apart. */
export function trace(inside, cols, rows) {
  const from = new Map(), id = (x, y) => (y + 2) * (cols + 5) + x + 2;
  const add = (x0, y0, x1, y1) => { const k = id(x0, y0), e = { x0, y0, x1, y1, used: false }; if (from.has(k)) from.get(k).push(e); else from.set(k, [e]); };
  for (let y = -1; y <= rows; y++) for (let x = -1; x <= cols; x++) {
    if (!inside(x, y)) continue;
    if (!inside(x, y - 1)) add(x, y, x + 1, y);
    if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!inside(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops = [];
  for (const list of from.values()) for (const first of list) {
    if (first.used) continue;
    const loop = [];
    for (let e = first; e && !e.used;) {
      e.used = true;
      loop.push([e.x0, e.y0]);
      const dx = e.x1 - e.x0, dy = e.y1 - e.y0, next = (from.get(id(e.x1, e.y1)) || []).filter((n) => !n.used);
      e = next.find((n) => n.x1 - n.x0 === -dy && n.y1 - n.y0 === dx) || next[0]; // at a pinch, stay with the same cell
    }
    loops.push(loop);
  }
  return loops;
}

/** A path round loops of corners. `place(x, y)` moves a corner and says how the
 *  line turns there. Rough lines are evened out first, so a staircase of
 *  squares becomes a slope. */
export function outline(loops, place) {
  const path = new Path2D();
  for (const loop of loops) {
    const set = loop.map(([x, y]) => place(x, y)), n = set.length;
    const pts = set.map((p, i) => { const a = set[(i + n - 1) % n], b = set[(i + 1) % n]; return p[2] === ROUGH ? [p[0] / 2 + (a[0] + b[0]) / 4, p[1] / 2 + (a[1] + b[1]) / 4, ROUGH] : p; });
    const mid = (a, b) => [(a[0] + b[0]) / 2 * C, (a[1] + b[1]) / 2 * C];
    path.moveTo(...mid(pts[n - 1], pts[0]));
    pts.forEach((p, i) => {
      const m = mid(p, pts[(i + 1) % n]);
      if (p[2] === SHARP) { path.lineTo(p[0] * C, p[1] * C); path.lineTo(...m); } else path.quadraticCurveTo(p[0] * C, p[1] * C, ...m);
    });
    path.closePath();
  }
  return path;
}

/** A corner nudged by up to half of `by`, always the same way at one spot. */
export const wobble = (x, y, by, k = 0) => [x + (hash(x, y, 31 + k) - 0.5) * by, y + (hash(x, y, 32 + k) - 0.5) * by, ROUGH];

/** The four cells that meet at a corner. */
export const around = (x, y) => [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]];
