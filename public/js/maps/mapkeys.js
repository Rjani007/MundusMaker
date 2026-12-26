// Map keys (1.9): GM prep notes attached to places a generator made — dungeon
// rooms, settlements, landmarks and region hexes. `map.keys` maps an anchor
// string to { block } (a block on the map's own entry) or { entity } (a place
// promoted to its own entry). Notes are ordinary blocks and entries, secret by
// default, so the existing flags govern them.
//
// Anchors never store a derived number:
//   room:<level>:<x>,<y>   a cell inside a dungeon room (numbers are recomputed
//                          from the grid on every render; the room holding the
//                          cell is the one keyed)
//   <site key>             generated settlements and landmarks keep their
//                          existing keys (world:3:vinton, landmark:1:the-old-mill)
//   landmark:<i>:<name>    town landmarks: i counts landmark buildings in model
//                          order, name is the generated one
//   hex:<col>,<row>        the region's fixed hex overlay (flat-top, R = 24)
//   square:<x>,<y>         any square of an outdoor map
//
// Everything here reads a finished model and draws in the overlay pass: no
// generator stream is read and no model is written, so a map without keys
// renders exactly as before.

import { settlementSites, landmarkSites, featureSites } from './crossscale.js';
import { dungeonRooms } from './dungeon.js';
import { roomsOf } from './interior.js';
import { squareName } from './outdoorplans.js';

export const HEX_R = 24;
const HEX_ROW = Math.sqrt(3) * HEX_R;

export function hexCenter(col, row) {
  return [col * HEX_R * 1.5, row * HEX_ROW + (col % 2) * HEX_ROW / 2];
}

/** The hex whose centre is nearest (x, y), matching region.js drawHexes. */
export function hexAt(x, y) {
  let best = null, dist = Infinity;
  const c0 = Math.round(x / (HEX_R * 1.5));
  for (let col = Math.max(0, c0 - 1); col <= c0 + 1; col++) {
    const r0 = Math.round((y - (col % 2) * HEX_ROW / 2) / HEX_ROW);
    for (let row = Math.max(0, r0 - 1); row <= r0 + 1; row++) {
      const [cx, cy] = hexCenter(col, row);
      const d = Math.hypot(cx - x, cy - y);
      if (d < dist) { dist = d; best = { col, row }; }
    }
  }
  return best;
}

const pad2 = (n) => String(n).padStart(2, '0');
export const hexName = (col, row) => `Hex ${pad2(col)}${pad2(row)}`;

/** Words for an anchor that no longer resolves (its key embeds a name). */
export function anchorFallbackLabel(anchor) {
  const [kind, a, b] = String(anchor).split(':');
  if (kind === 'room') { const [x, y] = String(b || '').split(','); return `A room${Number(a) ? ` on level ${Number(a) + 1}` : ''} (cell ${x}, ${y})`; }
  if (kind === 'hex') { const [col, row] = String(a || '').split(',').map(Number); return hexName(col, row); }
  if (kind === 'pin') return 'A note on the picture';
  if (kind === 'square') { const [x, y] = String(a || '').split(',').map(Number); return `Square ${squareName(x || 0, y || 0)}`; }
  try { return decodeURIComponent(b || '') || anchor; } catch { return anchor; }
}

export const anchorLevel = (anchor) => String(anchor).startsWith('room:') ? Number(String(anchor).split(':')[1]) || 0 : 0;

// ---------- per-kind places: [{ anchor, label, x, y, n?, level, hex? }] ----------

function roomCell(room) {
  // the cell nearest the room's centre stands for the room
  let best = room.cells[0], dist = Infinity;
  for (const c of room.cells) {
    const d = Math.hypot(c[0] - room.cx, c[1] - room.cy);
    if (d < dist) { dist = d; best = c; }
  }
  return best;
}

/** Rooms that have a number and a name of their own. The renderer leaves its
 *  label position on the room, so a key's ring sits on the number whatever
 *  furniture moved it. */
const namedRooms = (rooms, level, cell) => rooms.map((room) => {
  const [x, y] = roomCell(room);
  return { anchor: `room:${level}:${x},${y}`, label: room.name ? `${room.id}. ${room.name}` : `Room ${room.id}`, title: room.name || '', n: room.id, level,
    x: room.labelX ?? (room.cx + 0.5) * cell, y: room.labelY ?? (room.cy + 0.5) * cell, cells: room.cells };
});

export const dungeonKeys = {
  places(map, model, level, cell) {
    if (model.plan === 'delve') return namedRooms(model.rooms.filter((r) => !r.passage && r.cells.length > 1).sort((a, b) => a.id - b.id), level, cell);
    return dungeonRooms(model.grid, model.cols, model.rows).map((room, i) => {
      const [x, y] = roomCell(room);
      return { anchor: `room:${level}:${x},${y}`, label: `Room ${i + 1}`, n: i + 1, level,
        x: (room.cx + 0.5) * cell, y: (room.cy + 0.5) * cell, cells: room.cells };
    });
  },
  locate(map, model, level, anchor, cell) {
    const [kind, l, xy] = String(anchor).split(':');
    if (kind !== 'room' || Number(l) !== level) return null;
    const [x, y] = String(xy).split(',').map(Number);
    return this.places(map, model, level, cell).find((p) => p.cells.some((c) => c[0] === x && c[1] === y)) || null;
  },
  at(map, model, level, x, y, cell) {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    return this.places(map, model, level, cell).find((p) => p.cells.some((c) => c[0] === cx && c[1] === cy)) || null;
  },
};

/** Rooms of a building. Real plans name them; older ones only number them. */
export const buildingKeys = {
  places(map, model, level, cell) {
    if (model.plan === 'building') return namedRooms(model.rooms.filter((r) => r.cells.length > 1), level, cell);
    return namedRooms(roomsOf(model.grid, model.cols, model.rows).filter((r) => r.cells.length >= 4).map((r, i) => ({ ...r, id: i + 1 })), level, cell);
  },
  locate: dungeonKeys.locate,
  at: dungeonKeys.at,
};

/** Outdoor maps: the numbered spots, or any square by its name ("K9"). A note
 *  stays on its square when the place around it changes. */
export const outdoorKeys = {
  places: (map, model, level, cell) => model.rooms.map((r) => ({
    anchor: `square:${r.square.join(',')}`, label: `${r.id}. ${r.name}`, title: r.name, n: r.id, level: 0,
    x: r.labelX ?? (r.cx + 0.5) * cell, y: r.labelY ?? (r.cy + 0.5) * cell, square: r.square, cells: r.cells,
  })),
  locate(map, model, level, anchor, cell) {
    const [kind, xy] = String(anchor).split(':'), [x, y] = String(xy).split(',').map(Number);
    if (kind !== 'square' || !(x >= 0 && y >= 0 && x < model.cols && y < model.rows)) return null;
    return this.places(map, model, level, cell).find((p) => p.square[0] === x && p.square[1] === y)
      || { anchor, label: `Square ${squareName(x, y)}`, x: (x + 0.5) * cell, y: (y + 0.5) * cell, level: 0, square: [x, y], mark: squareName(x, y) };
  },
  at(map, model, level, x, y, cell) {
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    const near = this.places(map, model, level, cell).filter((p) => Math.hypot(p.x - x, p.y - y) < 14 || p.cells.some((c) => c[0] === cx && c[1] === cy))
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    return near || this.locate(map, model, level, `square:${cx},${cy}`, cell);
  },
};

/** A picture has no places the app knows of, so a note sits wherever the GM
 *  clicks: `pin:<x>,<y>` in 0..1. It is numbered, or carries the number or
 *  name the GM gives it (`map.keys[anchor].name`), such as a printed "12b". */
export const pictureKeys = {
  naming: true,
  places: () => [],
  locate(map, model, level, anchor, size) {
    const [kind, xy] = String(anchor).split(':'), [x, y] = String(xy).split(',').map(Number);
    if (kind !== 'pin' || !(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return null;
    const pins = Object.keys(map.keys || {}).filter((k) => k.startsWith('pin:')), n = pins.includes(anchor) ? pins.indexOf(anchor) + 1 : pins.length + 1, plain = `Note ${n}`;
    const name = String(map.keys?.[anchor]?.name || '').trim(), printed = /^\d+/.exec(name);
    return { anchor, label: name || plain, plain, title: name, n: printed ? Number(printed[0]) : n, x: x * size[0], y: y * size[1], level: 0, pin: true, mark: (name || String(n)).slice(0, 4) };
  },
  at(map, model, level, x, y, size) {
    const near = Object.keys(map.keys || {}).map((k) => this.locate(map, model, level, k, size)).filter((p) => p && Math.hypot(p.x - x, p.y - y) < 16)
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    return near || this.locate(map, model, level, `pin:${(x / size[0]).toFixed(4)},${(y / size[1]).toFixed(4)}`, size);
  },
};

function siteKeysFor(listPlaces) {
  return {
    places: listPlaces,
    locate(map, model, level, anchor, size) {
      if (String(anchor).startsWith('hex:')) {
        if (!map.params?.hexes) return null;
        const [col, row] = anchor.slice(4).split(',').map(Number);
        if (!Number.isInteger(col) || !Number.isInteger(row)) return null;
        const [x, y] = hexCenter(col, row);
        if (x < 0 || y < 0 || x > size[0] + HEX_R || y > size[1] + HEX_ROW) return null;
        return { anchor, label: hexName(col, row), x, y, level: 0, hex: true };
      }
      return listPlaces(map, model, level, size).find((p) => p.anchor === anchor) || null;
    },
    at(map, model, level, x, y, size) {
      let best = null, dist = 18;
      for (const p of listPlaces(map, model, level, size)) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < dist) { dist = d; best = p; }
      }
      if (best || !map.params?.hexes) return best;
      const h = hexAt(x, y);
      return h ? this.locate(map, model, level, `hex:${h.col},${h.row}`, size) : null;
    },
  };
}

const settlementPlaces = (map, model, level, size) =>
  settlementSites(map, model, size).map((s) => ({ anchor: s.key, label: s.name, x: s.x, y: s.y, level: 0 }));

export const worldKeys = siteKeysFor(settlementPlaces);

export const regionKeys = siteKeysFor((map, model, level, size) => [
  ...settlementPlaces(map, model, level, size),
  ...[...landmarkSites(map, model), ...featureSites(map, model)].map((s) => ({ anchor: s.key, label: s.name, x: s.x, y: s.y, level: 0 })),
]);

export const townKeys = siteKeysFor((map, model) => landmarkSites(map, model).map((s) => ({ anchor: s.key, label: s.name, x: s.x, y: s.y, level: 0 })));

// ---------- resolution ----------

export const hasKeys = (map) => !!map?.keys && Object.keys(map.keys).length > 0;

/** The last argument every kind's keys functions take: a grid kind's cell
 *  size, otherwise the map's native [width, height]. */
export const keySpace = (kind, map) => kind.cellSize || kind.size(map);

/** Blocks on the map's own entry that serve as key notes. */
export const keyBlockIds = (map) => new Set(Object.values(map?.keys || {}).map((t) => t?.block).filter(Boolean));

/**
 * Resolve the stored keys (all levels, or only `level`). modelFor(level)
 * returns that level's model. Returns { placed: [{ anchor, place, target }],
 * unplaced: [{ anchor, target }] }, placed in print order: level, room
 * number, label.
 */
export function resolveKeys(map, kind, modelFor, { level: only = null } = {}) {
  const placed = [], unplaced = [];
  if (!kind?.keys || !hasKeys(map)) return { placed, unplaced };
  const models = new Map();
  const model = (level) => { if (!models.has(level)) models.set(level, modelFor(level)); return models.get(level); };
  const levels = kind.levelCount ? kind.levelCount(map) : 1;
  const extra = keySpace(kind, map);
  for (const [anchor, target] of Object.entries(map.keys)) {
    const level = anchorLevel(anchor);
    if (only != null && level !== only) continue;
    const place = level < levels ? kind.keys.locate(map, model(level), level, anchor, extra) : null;
    (place ? placed : unplaced).push({ anchor, place, target: target || {} });
  }
  placed.sort((a, b) => a.place.level - b.place.level || (a.place.n ?? 0) - (b.place.n ?? 0) || a.place.label.localeCompare(b.place.label));
  return { placed, unplaced };
}

/** GM-only badges: a gold ring on every keyed place, plus the name of a hex or
 *  a plain square (rooms and sites already carry their number or name). */
export function drawKeyBadges(ctx, placed, level = 0) {
  ctx.save();
  for (const { place } of placed) {
    if ((place.level || 0) !== level) continue;
    ctx.beginPath();
    ctx.arc(place.x, place.y, place.hex ? 16 : place.pin ? 13 : 12, 0, Math.PI * 2);
    if (place.pin) { ctx.fillStyle = 'rgba(250, 243, 224, 0.95)'; ctx.fill(); }
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(214, 170, 60, 0.95)';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(40, 28, 10, 0.8)';
    ctx.stroke();
    const mark = place.hex ? place.label.replace('Hex ', '') : place.mark;
    if (mark) {
      ctx.font = `bold ${place.pin && mark.length < 3 ? 14 : 10}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(244, 239, 223, 0.9)';
      ctx.strokeText(mark, place.x, place.y);
      ctx.fillStyle = '#3a2a18';
      ctx.fillText(mark, place.x, place.y);
    }
  }
  ctx.restore();
}
