// Universal VTT 0.3 export for grid-based building, dungeon and outdoor maps.
// Geometry is expressed in grid units; pixels_per_grid describes the embedded
// PNG. This is the coordinate contract used by Foundry's Universal Battlemap
// Importer and keeps walls aligned at every image export scale.

import { MAP_KINDS } from './mapcore.js';
import { playerView, acrossWall, WALL, WINDOW, SECRET } from './buildingplans.js';
import { delvePlayerView } from './dungeonplans.js';
import { LIGHTS } from './dungeonfit.js';
import { outdoorLights } from './outdoorplans.js';
import { ROCK, BUILDING, WALL as FIELD_WALL } from './outdoorsite.js';

const SOLID = 0;
const DOOR = 2;

// a picture qualifies once the GM has laid a square grid on it
export const supportsUniversalVtt = (map) => ['dungeon', 'interior', 'outdoor'].includes(map?.kind) || (map?.kind === 'image' && map.params?.grid === 'square');

/** A picture's squares rarely start at its corner or fall on whole pixels, so
 *  its VTT image is cut to whole squares of `pixels` each. Null for others. */
export function pictureFrame(map, scale = 1) {
  if (map?.kind !== 'image') return null;
  const m = MAP_KINDS.image.buildModel(map), pixels = Math.max(50, Math.round(m.cell * scale));
  return { x: m.x0, y: m.y0, w: m.cols * m.cell, h: m.rows * m.cell, pixels, width: m.cols * pixels, height: m.rows * pixels };
}

const point = (x, y) => ({ x, y });

function addInterval(groups, axis, a, b) {
  let list = groups.get(axis);
  if (!list) groups.set(axis, list = []);
  list.push([a, b]);
}

function mergedSegments(groups, horizontal) {
  const out = [];
  for (const [axis, intervals] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
    intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let [start, end] = intervals[0];
    for (let i = 1; i < intervals.length; i++) {
      const [nextStart, nextEnd] = intervals[i];
      if (nextStart <= end) end = Math.max(end, nextEnd);
      else {
        out.push(horizontal
          ? [point(start, axis), point(end, axis)]
          : [point(axis, start), point(axis, end)]);
        [start, end] = [nextStart, nextEnd];
      }
    }
    out.push(horizontal
      ? [point(start, axis), point(end, axis)]
      : [point(axis, start), point(axis, end)]);
  }
  return out;
}

/** Extract merged floor-to-solid boundaries in Universal VTT grid units. */
export function gridLineOfSight(grid, cols, rows) {
  const horizontal = new Map(), vertical = new Map();
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? SOLID : grid[y * cols + x];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (at(x, y) === SOLID) continue;
      if (at(x, y - 1) === SOLID) addInterval(horizontal, y, x, x + 1);
      if (at(x, y + 1) === SOLID) addInterval(horizontal, y + 1, x, x + 1);
      if (at(x - 1, y) === SOLID) addInterval(vertical, x, y, y + 1);
      if (at(x + 1, y) === SOLID) addInterval(vertical, x + 1, y, y + 1);
    }
  }
  return [...mergedSegments(horizontal, true), ...mergedSegments(vertical, false)];
}

/** Extract door cells as closed UVTT portals across each passage's narrow axis. */
export function gridPortals(grid, cols, rows, cellSize) {
  const portals = [];
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? SOLID : grid[y * cols + x];
  const inset = Math.min(0.25, 4 / cellSize);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y * cols + x] !== DOOR) continue;
      const horizontalPassage = at(x - 1, y) !== SOLID && at(x + 1, y) !== SOLID;
      const bounds = horizontalPassage
        ? [point(x + 0.5, y + inset), point(x + 0.5, y + 1 - inset)]
        : [point(x + inset, y + 0.5), point(x + 1 - inset, y + 0.5)];
      portals.push({
        position: point(x + 0.5, y + 0.5),
        bounds,
        // Universal VTT rotations are radians. The portal is a barrier across
        // the passage, not a segment running along it.
        rotation: horizontalPassage ? Math.PI / 2 : 0,
        closed: true,
        freestanding: false,
      });
    }
  }
  return portals;
}

/** Walls and doors of a real floor plan. Its walls are drawn thin, down the
 *  middle of their cells, so sight lines run there too and doors sit in the
 *  gaps. A railing blocks nobody's view. Pass the player's view of the floor
 *  for a player file: its secret doors are already wall. */
export function planGeometry({ grid, surface, cols, rows }) {
  const horizontal = new Map(), vertical = new Map(), portals = [];
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? -1 : grid[y * cols + x]);
  const wall = (x, y) => { const v = at(x, y); return (v === WALL || v === WINDOW) && surface?.[y * cols + x] !== 'rail'; };
  const door = (x, y) => at(x, y) === DOOR || at(x, y) === SECRET;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (door(x, y)) {
      const across = acrossWall({ grid, cols, rows }, x, y);
      portals.push({
        position: point(x + 0.5, y + 0.5),
        bounds: across ? [point(x, y + 0.5), point(x + 1, y + 0.5)] : [point(x + 0.5, y), point(x + 0.5, y + 1)],
        rotation: across ? 0 : Math.PI / 2, closed: true, freestanding: false,
      });
      continue;
    }
    if (!wall(x, y)) continue;
    // from the middle of this cell to the next wall's middle, or to a door's edge
    const reach = (nx, ny) => (wall(nx, ny) ? 1 : door(nx, ny) ? 0.5 : 0);
    const right = reach(x + 1, y), down = reach(x, y + 1);
    if (right) addInterval(horizontal, y + 0.5, x + 0.5, x + 0.5 + right);
    if (door(x - 1, y)) addInterval(horizontal, y + 0.5, x, x + 0.5);
    if (down) addInterval(vertical, x + 0.5, y + 0.5, y + 0.5 + down);
    if (door(x, y - 1)) addInterval(vertical, x + 0.5, y, y + 0.5);
  }
  return { lineOfSight: [...mergedSegments(horizontal, true), ...mergedSegments(vertical, false)], portals };
}

/** Outdoors, crags and buildings block sight at their edges and walls down
 *  their middle. The edge of the page blocks nothing, nor do trees. */
export function outdoorSight({ grid, cols, rows }) {
  const horizontal = new Map(), vertical = new Map();
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? -1 : grid[y * cols + x]), block = (v) => v === ROCK || v === BUILDING;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const v = at(x, y), right = at(x + 1, y), down = at(x, y + 1);
    if (right >= 0 && block(v) !== block(right)) addInterval(vertical, x + 1, y, y + 1);
    if (down >= 0 && block(v) !== block(down)) addInterval(horizontal, y + 1, x, x + 1);
    if (v === FIELD_WALL) {
      if (right === FIELD_WALL || block(right)) addInterval(horizontal, y + 0.5, x + 0.5, x + (right === FIELD_WALL ? 1.5 : 1));
      if (down === FIELD_WALL || block(down)) addInterval(vertical, x + 0.5, y + 0.5, y + (down === FIELD_WALL ? 1.5 : 1));
      if (block(at(x - 1, y))) addInterval(horizontal, y + 0.5, x, x + 0.5);
      if (block(at(x, y - 1))) addInterval(vertical, x + 0.5, y, y + 0.5);
    }
  }
  return [...mergedSegments(horizontal, true), ...mergedSegments(vertical, false)];
}

function drawnWallLines(map, cols, rows, { gm, level, square = ([x, y]) => [x * cols, y * rows] }) {
  const clamp = (n, max) => Math.max(0, Math.min(max, n));
  const lines = [];
  for (const path of map.paths || []) {
    if (path.style !== 'wall' || (path.secret && !gm) || (path.level || 0) !== level) continue;
    const pts = (path.pts || []).map(square).map(([x, y]) => point(clamp(x, cols), clamp(y, rows)));
    if (pts.length < 2) continue;
    if (path.closed) {
      const a = pts[0], b = pts[pts.length - 1];
      if (a.x !== b.x || a.y !== b.y) pts.push(point(a.x, a.y));
    }
    lines.push(pts);
  }
  return lines;
}

export function universalVttGeometry(map, opts = {}) {
  if (!supportsUniversalVtt(map)) throw new Error('Universal VTT export is only available for building, dungeon and outdoor maps, and for pictures with a square grid.');
  const level = Math.max(0, Number(opts.level) || 0);
  const kind = MAP_KINDS[map.kind];
  const full = opts.model || kind.buildModel(map, level);
  const model = opts.gm ? full : full.plan === 'building' ? playerView(full) : full.plan === 'delve' ? delvePlayerView(full) : full;
  const { cols, rows } = model;
  if (model.plan === 'picture') {
    const square = ([x, y]) => [(x * model.W - model.x0) / model.cell, (y * model.H - model.y0) / model.cell];
    return { cols, rows, cellSize: model.cell, lineOfSight: drawnWallLines(map, cols, rows, { gm: !!opts.gm, level, square }), portals: [], lights: [] };
  }
  // a dungeon's secret doors are doors in the GM's file; players' are rock by now
  const grid = model.plan === 'delve' ? model.grid.map((v) => (v === 5 ? DOOR : v)) : model.grid;
  const { lineOfSight, portals } = model.plan === 'building' ? planGeometry(model) : model.plan === 'outdoor' ? { lineOfSight: outdoorSight(model), portals: [] }
    : { lineOfSight: gridLineOfSight(grid, cols, rows), portals: gridPortals(grid, cols, rows, kind.cellSize) };
  return {
    cols,
    rows,
    cellSize: kind.cellSize,
    lineOfSight: [...lineOfSight, ...drawnWallLines(map, cols, rows, { gm: !!opts.gm, level })],
    portals,
    lights: lampsOf(model),
  };
}

/** Torches, hearths and lamps that stand on the floor being exported. */
function lampsOf(model) {
  if (model.plan === 'outdoor') return outdoorLights(model).map(({ x, y, range, color }) => ({ position: point(x, y), range, intensity: 1, color: `ff${color}`, shadows: true }));
  return [...(model.furniture || []), ...(model.outdoors || [])].filter((f) => LIGHTS[f.kind]).map((f) => {
    const [w, h] = f.rot % 2 ? [f.d, f.w] : [f.w, f.d], [range, color] = LIGHTS[f.kind];
    return { position: point(f.x + w / 2, f.y + h / 2), range, intensity: 1, color: `ff${color}`, shadows: true };
  });
}

/** Build a schema-complete Universal VTT document around a rendered PNG. */
export function buildUniversalVtt(map, imageBase64, opts = {}) {
  const scale = Math.max(1, Number(opts.scale) || 1);
  const geometry = universalVttGeometry(map, opts);
  if (typeof imageBase64 !== 'string' || !imageBase64) {
    // catches the easy mistake of passing opts in the image slot — a silent
    // "[object Object]" image would export a document Foundry can't read
    throw new Error('Universal VTT export needs an embedded map image (base64 string).');
  }
  const image = imageBase64.replace(/^data:image\/[^;]+;base64,/, '');
  return {
    format: 0.3,
    resolution: {
      map_origin: point(0, 0),
      map_size: point(geometry.cols, geometry.rows),
      pixels_per_grid: pictureFrame(map, scale)?.pixels ?? geometry.cellSize * scale,
    },
    line_of_sight: geometry.lineOfSight,
    portals: geometry.portals,
    lights: geometry.lights,
    environment: { baked_lighting: true, ambient_light: 'ffffffff' },
    image,
  };
}

export function universalVttText(map, imageBase64, opts = {}) {
  return JSON.stringify(buildUniversalVtt(map, imageBase64, opts), null, 2);
}
