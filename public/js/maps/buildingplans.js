// Real floor plans for single buildings (interior maps with
// params.plan === 'building'). Pure: no DOM, no drawing.
//
// Every building type lists its floors, and every floor is a slicing plan:
// rooms side by side (`across`, west to east) or front to back (`deep`, back
// wall first, street front last). The slicer turns that into cells for
// whatever footprint the map has room for, dropping optional rooms when it is
// tight. Stairs, doors, windows and room numbers follow from the plan, then
// buildingfit.js furnishes the rooms.
//
// The floor list is append-only: "Floors" shows the first n of it, so a floor
// keeps its index (and its painted grid, markers and notes) when the GM adds
// another. Everything draws from `<seed>:building:…` streams, which nothing
// else uses, and a map without params.plan never reaches this module.

import { makeRng } from '../util.js';
import { ROLES, roleOf } from './buildingroles.js';
import { furnishFloor, layGrounds } from './buildingfit.js';

export const WALL = 0, FLOOR = 1, DOOR = 2, WINDOW = 3, DOWN = 4, UP = 5, OUT = 6, SECRET = 7;
const CHARS = '#.DW><,S';

export const planToString = (grid, cols, rows) => Array.from({ length: rows }, (_, y) =>
  Array.from({ length: cols }, (_, x) => CHARS[grid[y * cols + x]] || '#').join('')).join('\n');

/** Characters this build doesn't know parse as wall, like every other grid. */
export function planFromString(str, cols, rows) {
  const grid = new Uint8Array(cols * rows);
  String(str || '').split('\n').slice(0, rows).forEach((line, y) => {
    for (let x = 0; x < Math.min(line.length, cols); x++) grid[y * cols + x] = Math.max(0, CHARS.indexOf(line[x]));
  });
  return grid;
}

// ---------- the plan language ----------

const parts = (list) => list.flat().filter(Boolean);
const across = (grow, ...kids) => ({ axis: 0, grow, kids: parts(kids) });
const deep = (grow, ...kids) => ({ axis: 1, grow, kids: parts(kids) });
const room = (role, grow = 1, opts = {}) => ({ role, grow, ...opts });
/** Ground outside the walls, so plans can be L, T or U shaped. */
const open = (surface, grow = 1, opts = {}) => ({ out: surface, grow, ...opts });
/** As many equal rooms as fit, each about `each` cells; make(i, n) builds one. */
const many = (axis, each, make, opts = {}) => ({ axis, each, make: typeof make === 'function' ? make : () => room(make), grow: 1, ...opts });
const fixed = (n, node) => ({ ...node, fix: n });
/** Dropped first when space runs out; higher numbers go sooner. */
const opt = (n, node) => ({ ...node, opt: n });

/** Rooms on both sides of a corridor, with the stair hall in the back row at
 *  the same spot on every floor. Deep buildings get a second corridor. */
function wing(c, { name = 'Corridor', back, front, core, hall = 'Stair hall' }) {
  const { sx, back: b, lane } = c.frame;
  const row = fixed(b, across(1, fixed(sx, back(0)), room(hall, 1, { fix: 3 }), back(1)));
  if (c.H >= 20 && core) {
    return deep(1, row, room(name, 1, { fix: lane }),
      across(1, room(name, 1, { fix: lane, name: 'Cross corridor' }), core(), room(name, 1, { fix: lane, name: 'Cross corridor' })),
      room(name, 1, { fix: lane }), fixed(b, front()));
  }
  return deep(1, row, room(name, 1, { fix: lane }), front());
}

/** A short run of private rooms: a landing across one end, a passage between. */
const lodging = (c, roomNode, each = 4) => across(1,
  room('Landing', 1, { fix: 2 }),
  c.H >= 9
    ? deep(1, many(0, each, (i) => roomNode(i, 0)), room('Passage', 1, { fix: 1 }), many(0, each, (i) => roomNode(i, 1)))
    : deep(1, many(0, each, (i) => roomNode(i, 0)), room('Passage', 1, { fix: 1 })));

const wash = (c) => (c.modern ? 'Bathroom' : 'Privy');

/** One flat: the living room opens off the corridor, the rest off that.
 *  `unit` only has to differ from the other flats on the floor; planBuilding
 *  numbers them for the whole building. */
const flat = (unit, side) => {
  const u = { unit };
  const living = room('Living room', 1, u), bed = room('Bedroom', 1, { ...u, only: true });
  const bath = room('Bathroom', 1, { ...u, min: 2, only: true }), cook = opt(1, room('Kitchenette', 1, { ...u, min: 2, only: true }));
  return side === 'back' ? across(1, deep(4, bed), deep(5, living), fixed(2, deep(1, bath, cook)))
    : across(1, deep(5, living), deep(4, bed), fixed(2, deep(1, cook, bath)));
};
const flats = (block, side) => many(0, 13, (i) => flat(`${block}${i}`, side), { least: 10 });

// ---------- building types ----------
//
// size: the map size suggested when the type is picked. block: the largest
// footprint, walls included. ground: what lies outside the walls. A floor is
// { name, plan(c), under (below ground), from (the floor its stairs come
// from), open: [[a, b, width]] doorless openings, doors: [[a, b]] extra doors,
// secret: [[a, b]], add(c) rooms outside the main block (towers, barns) }.
// c = { W, H clear cells of the block, rng, modern, frame, floor }.

const OPEN_HALLS = [['Stair hall', 'Corridor', 'wide'], ['Landing', 'Passage', 'wide'], ['Landing', 'Gallery', 'wide'], ['Entrance hall', 'Gallery', 'wide'],
  ['Corridor', 'Corridor', 'wide'], ['Stair hall', 'Lobby', 'wide'], ['Stair hall', 'Foyer', 'wide'], ['Stair hall', 'Reception', 'wide'], ['Stair hall', 'Entrance hall', 'wide'], ['Stair hall', 'Front desk', 'wide']];

const cellar = (name, plan, from = 0) => ({ name, plan, from, under: true });

const basement = (...rooms) => (c) => wing(c, {
  back: (side) => across(1, rooms.filter((_, i) => i % 3 === (side ? 1 : 0)).map((r, i) => (i ? opt(i, r) : r))),
  front: () => across(1, rooms.filter((_, i) => i % 3 === 2).map((r, i) => (i ? opt(i, r) : r))),
});

export const BUILDINGS = {
  tavern: {
    label: 'Tavern', group: 'any', size: [28, 20], block: [24, 15], ground: 'street',
    floors: [
      { name: 'Ground floor', doors: [['Kitchen', 'Yard']], plan: (c) => c.pick(
        () => across(1, room('Taproom', 62, { entry: true }),
          deep(38, room('Kitchen', 44, { exit: true }), room('Pantry', 24, { opt: 1, min: 2 }), room('Snug', 32, { opt: 2 }))),
        () => deep(1, across(38, room('Kitchen', 44, { exit: true }), room('Pantry', 24, { opt: 1, min: 2 }), room('Back room', 32, { opt: 2 })),
          across(62, room('Taproom', 72, { entry: true }), room('Snug', 28, { opt: 3 }))),
        () => across(1, deep(64, room('Back room', 34, { opt: 1 }), room('Taproom', 66, { entry: true })),
          deep(36, open('yard', 30), room('Pantry', 26, { opt: 2, min: 2 }), room('Kitchen', 44, { exit: true })))) },
      { name: 'Upstairs', plan: (c) => lodging(c, (i, row) => room(i || row ? 'Guest room' : "Landlord's room")) },
      cellar('Cellar', (c) => across(1, room('Ale cellar', 58), deep(42, room('Cellar', 60), room('Old vault', 40, { opt: 1 })))),
    ],
  },
  inn: {
    label: 'Coaching inn', group: 'old', size: [36, 28], block: [32, 23], ground: 'street',
    floors: [
      { name: 'Ground floor', open: [['Archway', 'Coach yard', 'wide']], plan: (c) => deep(1,
        across(26, room('Stable', 56, { exit: true }), room('Tack room', 20, { opt: 2, min: 2 }), room('Hay store', 24, { opt: 1 })),
        across(36, deep(28, room('Kitchen', 60), room('Larder', 40, { opt: 1, min: 2 })), room('Coach yard', 46), deep(26, room('Scullery', 45, { opt: 1, min: 2 }), room("Innkeeper's office", 55))),
        across(38, room('Common room', 50, { entry: true }), room('Archway', 1, { fix: 3, gate: true }), room('Dining room', 42))) },
      { name: 'Upstairs', plan: (c) => deep(1, open('roof', 26),
        deep(74, across(1, room('Landing', 1, { fix: 2 }), deep(1, many(0, 4, 'Guest room'), room('Passage', 1, { fix: 2 }), many(0, 5, (i) => room(i === 1 ? 'Best bedroom' : 'Guest room')))))) },
      cellar('Cellar', () => across(1, room('Ale cellar', 45), deep(55, room('Wine cellar', 50), room('Cellar', 50)))),
    ],
  },
  house: {
    label: 'House', group: 'any', size: [22, 18], block: [18, 13], ground: 'grass',
    floors: [
      { name: 'Ground floor', open: [['Living room', 'Dining room', 2]], doors: [['Kitchen', 'Dining room']], plan: (c) => (c.W < 10
        ? across(1, room('Living room', 58, { entry: true }), deep(42, room('Kitchen', 60, { exit: true }), room('Pantry', 40, { opt: 1, min: 2 })))
        : across(1, fixed(c.frame.left, deep(1, room('Kitchen', 48, { exit: true }), room('Living room', 52))),
          room('Hall', 1, { fix: c.W >= 14 ? 3 : 2, entry: true }),
          deep(1, across(40, room('Pantry', 1, { opt: 1, min: 2 }), room(wash(c), 1, { min: 2 })), room('Dining room', 60)))) },
      { name: 'Upstairs', plan: (c) => (c.W < 10
        ? across(1, room('Bedroom', 58), deep(42, room('Landing', 50), room('Bedroom', 50)))
        : across(1, fixed(c.frame.left, deep(1, room('Bedroom', 46), room('Master bedroom', 54))),
          room('Landing', 1, { fix: c.W >= 14 ? 3 : 2 }),
          deep(1, room(c.modern ? 'Bathroom' : 'Closet', 34, { min: 2 }), room('Bedroom', 66)))) },
      cellar('Cellar', (c) => across(1, room('Cellar', 62), room(c.modern ? 'Coal store' : 'Root cellar', 38, { opt: 1 }))),
      { name: 'Attic', from: 1, plan: () => across(1, room('Attic', 64), room('Box room', 36, { opt: 1 })) },
    ],
  },
  farmhouse: {
    label: 'Farmhouse', group: 'any', size: [32, 24], block: [20, 14], ground: 'grass', wide: true,
    floors: [
      { name: 'Ground floor', plan: (c) => deep(1,
        across(42, room('Dairy', 38, { exit: true }), open('yard', 62)),
        across(58, fixed(c.frame.left, room('Kitchen', 1, { exit: true })), room('Hall', 1, { fix: 3, entry: true }), room('Parlour', 40), room('Pantry', 1, { opt: 1, min: 2, fix: 2 }))),
      add: (c) => c.barn(['Barn', 'Stable']) },
      { name: 'Upstairs', plan: (c) => deep(1, open('roof', 42),
        across(58, fixed(c.frame.left, room('Master bedroom')), room('Landing', 1, { fix: 3 }), room('Bedroom', 1), room('Bedroom', 1, { opt: 1 }))) },
      cellar('Cellar', () => across(1, room('Root cellar', 60), open('rock', 40))),
    ],
  },
  shop: {
    label: 'Shop', group: 'any', size: [22, 20], block: [17, 14], ground: 'street',
    floors: [
      { name: 'Ground floor', plan: (c) => c.pick(
        () => deep(1, across(38, room('Stock room', 58, { exit: true }), room('Office', 42, { opt: 1 })), room('Shop floor', 62, { entry: true })),
        () => across(1, room('Shop floor', 60, { entry: true }), deep(40, room('Stock room', 55, { exit: true }), room('Office', 45, { opt: 1 })))) },
      { name: 'Flat above', open: [['Living room', 'Kitchen', 2]], plan: (c) => across(1, deep(48, room('Kitchen', 42), room('Living room', 58)),
        room('Landing', 1, { fix: 2 }), deep(40, room(wash(c) === 'Privy' ? 'Closet' : 'Bathroom', 34, { min: 2 }), room('Bedroom', 66))) },
      cellar('Cellar', () => across(1, room('Cellar', 60), room('Store', 40, { opt: 1 }))),
    ],
  },
  workshop: {
    label: 'Smithy & workshop', group: 'any', size: [26, 20], block: [20, 13], ground: 'yard',
    floors: [
      { name: 'Ground floor', plan: (c) => across(1, room(c.modern ? 'Garage' : 'Forge', 46, { entry: true, gate: true }),
        deep(54, room('Workshop', 56, { exit: true }), across(44, room('Store', 50), room('Office', 50, { opt: 1 })))) },
      { name: 'Upstairs', plan: () => across(1, room('Living room', 40), room('Landing', 1, { fix: 2 }), deep(40, room('Kitchen', 45), room('Bedroom', 55))) },
    ],
  },
  manor: {
    label: 'Manor or mansion', group: 'any', size: [44, 30], block: [38, 22], ground: 'grass',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, doors: [['Dining room', 'Drawing room'], ['Library', 'Study'], ['Kitchen', 'Scullery']], plan: (c) => deep(1,
        across(36, room('Kitchen', 24, { exit: true }), room('Scullery', 12, { opt: 2, min: 2 }), room("Servants' hall", 22), open('garden', 20, { opt: 3 }), room('Billiard room', 22, { opt: 1 }), room('Conservatory', 20, { opt: 4, exit: true })),
        room('Gallery', 1, { fix: 2 }),
        across(52, room('Dining room', 26), room('Drawing room', 24, { opt: 1 }), room('Entrance hall', 1, { fix: c.W >= 28 ? 6 : 4, entry: true, grand: true }), room('Library', 24), room('Study', 18, { opt: 2 }))) },
      { name: 'Upstairs', open: OPEN_HALLS, plan: (c) => deep(1,
        across(38, room('Bedroom', 22), room('Dressing room', 12, { opt: 2, min: 2 }), room('Nursery', 20, { opt: 1 }), room(c.modern ? 'Bathroom' : 'Linen room', 14, { min: 2 }), room('Bedroom', 22), room('Sewing room', 14, { opt: 3 })),
        room('Gallery', 1, { fix: 2 }),
        across(50, room('Master bedroom', 30), room('Dressing room', 14, { opt: 1, min: 2 }), room('Landing', 1, { fix: c.W >= 28 ? 6 : 4 }), room('Bedroom', 26), room('Bedroom', 24, { opt: 2 }))) },
      cellar('Cellars', (c) => deep(1,
        across(44, room('Wine cellar', 34), room(c.modern ? 'Boiler room' : 'Cold larder', 26), room('Strongroom', 18, { opt: 1 })), room('Passage', 1, { fix: 2 }),
        across(44, room('Coal store', 22), room('Cellar', 40), room('Laundry', 30, { opt: 1 })))),
      { name: 'Attic', from: 1, plan: () => deep(1, many(0, 5, (i) => room(i === 1 ? 'Box room' : "Servant's room")), room('Passage', 1, { fix: 2 }), across(1, room('Attic', 50), many(0, 5, () => room("Servant's room"), { grow: 50 }))) },
    ],
  },
  keep: {
    label: 'Keep', group: 'old', size: [38, 32], block: [27, 22], jut: 3, ground: 'yard', stone: true,
    floors: [
      { name: 'Ground floor', plan: () => deep(1,
        across(28, room('Kitchen', 38), room('Store', 26), room('Chapel', 36, { opt: 1 })), room('Great hall', 46),
        across(26, room('Guard room', 42), room('Gatehouse', 1, { fix: 3, entry: true, gate: true }), room('Armoury', 42))),
      add: (c) => c.towers('Tower'), doors: [['Great hall', 'Gatehouse']] },
      { name: 'Upper floor', plan: () => deep(1, across(40, room("Lord's chamber", 40), room('Solar', 30), room('Wardrobe', 18, { opt: 1, min: 2 })), room('Gallery', 1, { fix: 2 }),
        across(44, room('Bunk room', 40), room('Bunk room', 32, { opt: 1 }), room("Captain's room", 28))),
      add: (c) => c.towers('Tower room') },
      cellar('Dungeon', () => deep(1, across(40, room('Store', 34), room('Well room', 28), room('Treasury', 26, { opt: 1 })), room('Cell block', 1, { fix: 2 }), across(38, room('Guard post', 28), many(0, 3, () => room('Cell', 1, { min: 2, only: true }), { grow: 72 })))),
      { name: 'Battlements', from: 1, plan: () => room('Battlements'), add: (c) => c.towers('Turret') },
    ],
  },
  tower: {
    label: 'Tower', group: 'old', size: [18, 18], block: [12, 12], ground: 'grass', stone: true,
    floors: [
      { name: 'Ground floor', plan: () => deep(1, room('Store', 38), room('Entrance hall', 62, { entry: true })) },
      { name: 'First floor', plan: () => deep(1, room('Kitchen', 44), room('Living room', 56)) },
      { name: 'Second floor', from: 1, plan: () => deep(1, room('Library', 60), room('Bedroom', 40)) },
      { name: 'Top floor', from: 2, plan: () => room('Observatory') },
      cellar('Cellar', () => across(1, room('Laboratory', 62), room('Cell', 38, { opt: 1 }))),
    ],
  },
  barracks: {
    label: 'Barracks', group: 'old', size: [34, 22], block: [30, 16], ground: 'yard', stone: true,
    floors: [
      { name: 'Ground floor', plan: () => deep(1, across(46, room('Mess hall', 44), room('Kitchen', 26, { exit: true }), room('Armoury', 30)), room('Corridor', 1, { fix: 2 }),
        across(46, room("Captain's office", 26), room('Guard room', 38, { entry: true }), many(0, 3, () => room('Cell', 1, { min: 2 }), { grow: 36 }))) },
      { name: 'Upstairs', plan: () => deep(1, many(0, 8, 'Bunk room'), room('Corridor', 1, { fix: 2 }), across(1, room('Bunk room', 40), room("Sergeant's room", 24), room('Washroom', 18, { opt: 1, min: 2 }))) },
      cellar('Cellar', () => across(1, room('Store', 40), room('Cell block', 1, { fix: 2 }), deep(40, many(1, 3, () => room('Cell', 1, { min: 2, only: true })))), 0),
    ],
  },
  temple: {
    label: 'Temple', group: 'old', size: [26, 30], block: [21, 25], ground: 'court', stone: true,
    floors: [
      { name: 'Ground floor', open: [['Sanctuary', 'Portico', 3]], plan: () => deep(1,
        across(24, room('Vestry', 28), room('Inner shrine', 44), room('Scriptorium', 28)), room('Sanctuary', 62, { columns: true }), room('Portico', 1, { fix: 2, entry: true, gate: true })) },
      cellar('Crypt', () => deep(1, across(38, room('Ossuary', 32, { opt: 2 }), room('Tomb', 36), room('Treasury', 32, { opt: 1 })), room('Crypt', 62, { columns: true }))),
    ],
  },
  church: {
    label: 'Church', group: 'any', size: [26, 34], block: [21, 29], ground: 'graves', stone: true,
    floors: [
      { name: 'Ground floor', open: [['Nave', 'Chancel', 'wide']], doors: [['Chancel', 'Vestry']], plan: () => deep(1,
        across(24, room('Vestry', 26, { exit: true }), room('Chancel', 48), room('Side chapel', 26, { opt: 1 })), room('Nave', 62, { columns: true }),
        across(14, open('graves', 34), room('Porch', 1, { fix: 5, entry: true, grand: true, min: 2 }), open('graves', 34))) },
      cellar('Crypt', () => deep(1, across(38, room('Ossuary', 36, { opt: 1 }), room('Crypt', 64, { columns: true })), open('rock', 62))),
      { name: 'Tower', from: 0, plan: () => deep(1, open('roof', 70), across(30, open('roof', 30), room('Ringing chamber', 1, { fix: 5 }), open('roof', 30))) },
    ],
  },
  library: {
    label: 'Library', group: 'any', size: [34, 26], block: [30, 21], ground: 'street',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, plan: () => deep(1,
        across(28, room('Stacks', 40), room('Rare books', 22), room('Map room', 20, { opt: 1 }), room('Office', 18, { exit: true })), room('Reading room', 44),
        across(28, room('Cloakroom', 22, { min: 2 }), room('Foyer', 46, { entry: true, grand: true }), room("Librarian's office", 32))) },
      { name: 'Upstairs', plan: () => deep(1, across(42, room('Stacks', 60), room('Archive', 40)), room('Gallery', 1, { fix: 2 }), across(38, many(0, 4, 'Study room', { grow: 60 }), room('Scriptorium', 40))) },
      cellar('Basement', (c) => across(1, room('Closed stacks', 52), room('Passage', 1, { fix: 2 }), deep(40, room(c.modern ? 'Boiler room' : 'Store', 50), room('Bindery', 50)))),
    ],
  },
  warehouse: {
    label: 'Warehouse', group: 'any', size: [34, 26], block: [30, 20], ground: 'street',
    floors: [
      { name: 'Ground floor', plan: () => across(1, room('Warehouse floor', 76, { entry: true, gate: true, exit: true }), deep(24, room('Tool room', 30, { opt: 1 }), room('Washroom', 20, { opt: 2, min: 2 }), room('Office', 50, { exit: true }))) },
      { name: 'Loft', open: [['Loft', 'Walkway', 'wide']], plan: () => across(1, room('Loft', 46), deep(30, open('void'), room('Walkway', 1, { fix: 2 })), deep(24, room('Store', 45), room('Office', 55))) },
      cellar('Cellar', () => across(1, room('Cellar', 60), room('Store', 40))),
    ],
  },
  townhall: {
    label: 'Town hall or guildhall', group: 'any', size: [38, 28], block: [34, 22], ground: 'street', frame: 'wing',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, plan: (c) => wing(c, {
        back: (s) => (s ? across(1, room('Committee room', 55), room('Records', 45, { opt: 1 })) : room('Council chamber')),
        front: () => across(1, room("Clerks' office", 34), room('Entrance hall', 30, { entry: true, grand: true }), room("Mayor's office", 36)) }) },
      { name: 'Upstairs', open: OPEN_HALLS, plan: (c) => wing(c, {
        back: (s) => (s ? many(0, 6, 'Office') : room('Courtroom')),
        front: () => across(1, many(0, 6, 'Office', { grow: 55 }), room('Washroom', 15, { min: 2 }), room('Library', 30, { opt: 1 })) }) },
      { ...cellar('Basement', basement(room('Archive'), room('Strongroom'), room('Store'), room('Cell'), room('Archive'), room('Store'))), open: OPEN_HALLS },
    ],
  },
  hotel: {
    label: 'Hotel', group: 'modern', size: [40, 24], block: [36, 18], ground: 'street', frame: 'wing', always: 'modern',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, doors: [['Kitchen', 'Restaurant'], ['Lobby', 'Lounge'], ['Lobby', 'Hotel bar']], plan: (c) => deep(1,
        fixed(c.frame.back, across(1, fixed(c.frame.sx, across(1, room('Kitchen', 38, { exit: true }), room('Restaurant', 62))), room('Stair hall', 1, { fix: 3 }), room("Manager's office", 45), room('Luggage room', 25, { opt: 1, min: 2 }), room('Washroom', 30, { min: 2 }))),
        across(1, room('Hotel bar', 28), room('Lobby', 42, { entry: true, grand: true }), room('Lounge', 30))) },
      { name: 'Guest floor', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => many(0, 5, (i) => (s && i === 0 ? across(1, room('Linen room', 1, { min: 2 }), room('Bathroom', 1, { min: 2 })) : room('Hotel room'))), front: () => many(0, 5, 'Hotel room'), core: () => many(0, 5, 'Hotel room') }) },
      { name: 'Top floor', from: 1, open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? many(0, 5, 'Hotel room') : across(1, room('Suite sitting room', 55), room('Suite bedroom', 45))), front: () => across(1, many(0, 5, 'Hotel room', { grow: 55 }), room('Suite sitting room', 25), room('Suite bedroom', 20)) }) },
      { ...cellar('Basement', basement(room('Laundry'), room('Boiler room'), room('Staff room'), room('Wine cellar'), room('Store'), room('Workshop'))), open: OPEN_HALLS },
    ],
  },
  apartments: {
    label: 'Apartment building', group: 'modern', size: [42, 24], block: [38, 19], ground: 'street', frame: 'wing', always: 'modern',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => flats(s ? 'b' : 'a', 'back'),
        front: () => across(1, flat('c', 'front'), room('Lobby', 1, { fix: 5, entry: true, grand: true }), across(1, room("Caretaker's flat", 60), room('Store', 40, { opt: 1 }))) }) },
      { name: 'Upper floor', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => flats(s ? 'b' : 'a', 'back'), front: () => flats('c', 'front') }) },
      { name: 'Top floor', from: 1, open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => flats(s ? 'b' : 'a', 'back'), front: () => across(1, flat('c', 'front'), room('Studio', 40)) }) },
      { ...cellar('Basement', basement(room('Laundry'), room('Boiler room'), room('Coal store'), room('Store'), room('Store'), room('Workshop'))), open: OPEN_HALLS },
    ],
  },
  speakeasy: {
    label: 'Speakeasy', group: 'modern', size: [30, 24], block: [26, 18], ground: 'street', always: 'modern',
    floors: [
      { name: 'Ground floor', secret: [['Stock room', 'Bar room']], plan: () => deep(1,
        across(62, deep(26, room('Card room', 55), room('Office', 45, { opt: 1 })), room('Bar room', 74, { exit: 'secret' })),
        across(38, room('Washroom', 18, { min: 2 }), room('Stock room', 32), room('Shop floor', 50, { entry: true, name: 'Front shop' }))) },
      cellar('Cellar', () => across(1, room('Liquor store', 46), deep(54, room('Still room', 55), room('Tunnel', 1, { fix: 2 })))),
    ],
  },
  nightclub: {
    label: 'Nightclub', group: 'modern', size: [34, 28], block: [30, 22], ground: 'street', always: 'modern',
    floors: [
      { name: 'Ground floor', open: [['Stage', 'Dance floor', 'wide'], ['Lounge', 'Dance floor', 'wide'], ['Bar', 'Dance floor', 'wide'], ['Foyer', 'Dance floor', 2]], plan: () => deep(1,
        across(26, room('Backstage', 22, { exit: true }), room('Stage', 34, { band: true }), room('Store', 18, { opt: 1 }), room("Manager's office", 26)),
        across(50, room('Lounge', 27), room('Dance floor', 46), room('Bar', 27)),
        across(24, room('Washroom', 24, { min: 2 }), room('Foyer', 32, { entry: true, grand: true }), room('Cloakroom', 20, { min: 2 }), room('Washroom', 24, { min: 2 }))) },
      { name: 'Upstairs', plan: () => deep(1, across(40, room('Office', 30), room('Private room', 34), room('Private room', 36, { opt: 1 })), room('Gallery', 1, { fix: 2 }), across(44, room('Lounge', 60), open('void', 40))) },
      cellar('Basement', () => across(1, room('Store', 40), room('Passage', 1, { fix: 2 }), deep(44, room('Private room', 50), room('Boiler room', 50)))),
    ],
  },
  diner: {
    label: 'Diner or café', group: 'modern', size: [24, 18], block: [20, 13], ground: 'street', always: 'modern',
    floors: [
      { name: 'Ground floor', plan: () => deep(1, across(40, room('Kitchen', 46, { exit: true }), room('Cold store', 18, { opt: 1, min: 2 }), room('Office', 18, { opt: 2 }), room('Washroom', 18, { min: 2 })), room('Diner', 60, { entry: true })) },
      cellar('Cellar', () => across(1, room('Store', 60), room('Boiler room', 40, { opt: 1 }))),
    ],
  },
  theatre: {
    label: 'Theatre', group: 'any', size: [32, 36], block: [28, 32], ground: 'street',
    floors: [
      { name: 'Ground floor', open: [['Stage', 'Auditorium', 'wide'], ['Wings', 'Stage', 2]], plan: () => deep(1,
        across(15, many(0, 4, 'Dressing room', { grow: 64 }), room('Props store', 36, { exit: true })), room('Backstage', 1, { fix: 2 }),
        across(20, room('Wings', 1, { fix: 3 }), room('Stage', 1), room('Wings', 1, { fix: 3 })), room('Auditorium', 44, { min: 6 }),
        across(17, room('Box office', 22), room('Foyer', 56, { entry: true, grand: true }), room('Cloakroom', 22, { min: 2 }))) },
      { name: 'Circle', plan: () => deep(1, open('void', 52), room('Circle', 26), across(20, room('Office', 26), room('Upper foyer', 46), room('Theatre bar', 28))) },
      cellar('Under the stage', () => deep(1, across(26, room('Wardrobe', 40), room('Workshop', 60)), room('Under-stage', 34), open('rock', 40))),
    ],
  },
  museum: {
    label: 'Museum', group: 'modern', size: [40, 30], block: [36, 24], ground: 'street', always: 'modern',
    floors: [
      { name: 'Ground floor', doors: [['Gallery', 'Gallery'], ['Gallery', 'Gallery'], ['Central hall', 'Gallery'], ['Central hall', 'Gallery']], plan: () => deep(1,
        across(30, room('Gallery', 34), room('Gallery', 32), room('Gallery', 34)), across(42, room('Gallery', 28), room('Central hall', 44, { columns: true }), room('Gallery', 28)),
        across(28, room("Curator's office", 28), room('Entrance hall', 44, { entry: true, grand: true }), room('Cloakroom', 28, { min: 2 }))), open: [['Entrance hall', 'Central hall', 3]] },
      { name: 'Upstairs', plan: () => deep(1, across(30, room('Gallery', 50), room('Gallery', 50)), across(42, room('Gallery', 28), room('Upper hall', 44), room('Library', 28)), across(28, room('Office', 30), room('Laboratory', 40), room('Office', 30))) },
      cellar('Basement', () => across(1, room('Collections store', 50), room('Passage', 1, { fix: 2 }), deep(46, room('Conservation workshop', 40), room('Strongroom', 30), room('Boiler room', 30)))),
    ],
  },
  offices: {
    label: 'Offices', group: 'modern', size: [36, 22], block: [32, 17], ground: 'street', frame: 'wing', always: 'modern',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? across(1, room('Meeting room', 60), room('Washroom', 40, { min: 2 })) : room('Open office')),
        front: () => across(1, room('Office', 26), room('Lobby', 34, { entry: true, grand: true }), room('Waiting room', 20), room('Office', 20, { opt: 1 })) }) },
      { name: 'Upper floor', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? across(1, room('Kitchenette', 30, { min: 2 }), room('Washroom', 30, { min: 2 }), room('Records', 40)) : many(0, 5, 'Office')),
        front: () => across(1, room('Open office', 55), room("Director's office", 25), room('Office', 20, { opt: 1 })) }) },
      { name: 'Top floor', from: 1, open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? room('Records') : room('Boardroom')), front: () => many(0, 6, 'Office') }) },
      { ...cellar('Basement', basement(room('Archive'), room('Boiler room'), room('Store'), room('Vault'), room('Store'), room('Archive'))), open: OPEN_HALLS },
    ],
  },
  police: {
    label: 'Police station', group: 'modern', size: [36, 24], block: [32, 18], ground: 'street', frame: 'wing', always: 'modern',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? across(1, room('Locker room', 40), room('Evidence room', 34), room('Armoury', 26, { opt: 1, min: 2 })) : room('Squad room', 1, { exit: true })),
        front: () => across(1, room("Captain's office", 26), room('Front desk', 34, { entry: true, grand: true }), room('Interview room', 20), room('Interview room', 20, { opt: 1 })) }) },
      { name: 'Upstairs', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? across(1, room('Records', 60), room('Washroom', 40, { min: 2 })) : room("Detectives' office")), front: () => across(1, room('Briefing room', 45), room('Office', 25), room('Staff room', 30)) }) },
      { ...cellar('Cells', (c) => wing(c, { name: 'Cell block', back: (s) => (s ? across(1, room('Evidence store', 60), room('Boiler room', 40, { opt: 1 })) : many(0, 3, () => room('Cell', 1, { min: 2, only: true }))), front: () => across(1, many(0, 3, () => room('Cell', 1, { min: 2, only: true }), { grow: 70 }), room('Guard post', 30)) })),
        open: [['Stair hall', 'Cell block', 'wide']] },
    ],
  },
  hospital: {
    label: 'Hospital', group: 'modern', size: [42, 28], block: [38, 22], ground: 'grass', frame: 'wing', always: 'modern',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? across(1, room('Operating theatre', 44), room('Scrub room', 16, { min: 2, opt: 1 }), room('Treatment room', 40)) : room('Ward')),
        front: () => across(1, room('Dispensary', 20), room('Waiting room', 24), room('Reception', 26, { entry: true, grand: true }), many(0, 5, 'Consulting room', { grow: 30 })), core: () => many(0, 6, 'Consulting room') }) },
      { name: 'Wards', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? room('Ward') : room('Ward')), front: () => across(1, room("Nurses' station", 20), many(0, 4, 'Private ward', { grow: 60 }), room('Washroom', 20, { min: 2 })), core: () => many(0, 5, 'Private ward') }) },
      { ...cellar('Basement', basement(room('Mortuary'), room('Laboratory'), room('Laundry'), room('Records'), room('Boiler room'), room('Store'))), open: OPEN_HALLS },
    ],
  },
  asylum: {
    label: 'Asylum or sanatorium', group: 'modern', size: [42, 28], block: [38, 22], ground: 'grass', frame: 'wing', always: 'modern',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, doors: [['Kitchen', 'Dining hall']], plan: (c) => wing(c, { back: (s) => (s ? across(1, room('Treatment room', 46), room('Records', 28), room('Washroom', 26, { min: 2, opt: 1 })) : across(1, room('Kitchen', 32, { exit: true }), room('Dining hall', 68))),
        front: () => across(1, room('Day room', 40), room('Reception', 24, { entry: true, grand: true }), room("Doctor's office", 20), room('Staff room', 16, { opt: 1 })), core: () => many(0, 4, "Patient's room") }) },
      { name: 'Wards', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => many(0, 3, (i) => (s && i === 0 ? room('Washroom', 1, { min: 2 }) : room("Patient's room"))), front: () => across(1, many(0, 3, "Patient's room", { grow: 40 }), room("Nurses' station", 16), many(0, 3, "Patient's room", { grow: 40 })), core: () => many(0, 3, "Patient's room") }) },
      { ...cellar('Basement', (c) => wing(c, { back: (s) => (s ? across(1, room('Hydrotherapy', 60), room('Boiler room', 40)) : many(0, 3, 'Padded cell')), front: () => across(1, room('Records', 30), room('Isolation ward', 40), room('Store', 30, { opt: 1 })) })), open: OPEN_HALLS },
    ],
  },
  school: {
    label: 'School', group: 'modern', size: [40, 24], block: [36, 18], ground: 'grass', frame: 'wing', always: 'modern',
    floors: [
      { name: 'Ground floor', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? across(1, room('Staff room', 40), room('Washroom', 26, { min: 2 }), room('Kitchen', 34, { exit: true, opt: 1 })) : room('Assembly hall')),
        front: () => across(1, room('Classroom', 34), room('Entrance hall', 24, { entry: true, grand: true }), room("Head's office", 16), room('Classroom', 34, { opt: 1 })) }) },
      { name: 'Upstairs', open: OPEN_HALLS, plan: (c) => wing(c, { back: (s) => (s ? room('Laboratory') : room('Library')), front: () => many(0, 9, 'Classroom') }) },
      { ...cellar('Basement', basement(room('Boiler room'), room('Store'), room('Workshop'), room('Locker room'), room('Washroom', 1, { min: 2 }), room('Store'))), open: OPEN_HALLS },
    ],
  },
  station: {
    label: 'Railway station', group: 'modern', size: [40, 24], block: [36, 16], ground: 'street', always: 'modern', rails: true,
    floors: [
      { name: 'Ground floor', plan: () => deep(1, room('Platform', 1, { fix: 3, exit: false }),
        across(1, room('Parcels office', 18, { exit: false }), room('Waiting room', 22), room('Booking hall', 28, { entry: true, grand: true }), deep(16, room('Ticket office', 50), room("Stationmaster's office", 50)), room('Café', 18, { opt: 1 }), room('Washroom', 12, { opt: 2, min: 2 }))),
      doors: [['Booking hall', 'Platform'], ['Waiting room', 'Platform'], ['Parcels office', 'Platform'], ['Café', 'Platform']] },
    ],
  },
};

export const BUILDING_GROUPS = { any: 'Any age', old: 'Fantasy and historical', modern: '1920s to today' };
const TYPE_KEYS = Object.keys(BUILDINGS);

/** Settings with everything a plan needs filled in and in range. */
export function buildingParams(params = {}) {
  const building = BUILDINGS[params.building] ? params.building : 'tavern';
  const type = BUILDINGS[building];
  const n = (v, lo, hi, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : fallback);
  return {
    building,
    cols: n(params.cols, 16, 48, type.size[0]), rows: n(params.rows, 12, 36, type.size[1]),
    floors: n(params.floors, 1, type.floors.length, 1),
    modern: type.always ? type.always === 'modern' : params.era === 'modern' && type.group !== 'old',
    furnished: params.furnished !== false, grounds: params.grounds !== false,
  };
}
export const isBuildingPlan = (map) => map?.params?.generation === '1.8' && map.params.plan === 'building';
export const buildingFloors = (map) => (isBuildingPlan(map) ? buildingParams(map.params).floors : 1);
export const buildingFloorName = (map, level) => BUILDINGS[buildingParams(map.params).building].floors[level]?.name || `Level ${level + 1}`;
/** Whether the period setting changes this type (a tower is always old). */
export const buildingHasEra = (params) => { const t = BUILDINGS[buildingParams(params).building]; return t.group === 'any' && !t.always; };

/** Settings that follow a choice of building or plan: its usual map size, and
 *  no more floors than it has. A size the GM set themselves is kept. */
export function fitBuilding(params, before = null) {
  if (!isBuildingPlan({ params })) {
    if (!['tavern', 'inn', 'keep', 'temple', 'shop', 'house', 'manor', 'workshop'].includes(params.building)) params.building = 'tavern';
    return params;
  }
  const type = BUILDINGS[params.building] || BUILDINGS.tavern, was = BUILDINGS[before?.building];
  const own = was && isBuildingPlan({ params: before }) && (before.cols !== was.size[0] || before.rows !== was.size[1]);
  if (!own) [params.cols, params.rows] = type.size;
  params.floors = Math.max(1, Math.min(type.floors.length, params.floors ?? 2));
  return params;
}

/** { 1: '1: ground floor only', 2: '2: adds upstairs', … } for the editor's Floors menu. */
export function floorChoices(params) {
  const { floors } = BUILDINGS[buildingParams(params).building];
  return Object.fromEntries(floors.map((f, i) => [i + 1, i ? `${i + 1}: adds ${f.name.toLowerCase()}` : `1: ${f.name.toLowerCase()} only`]));
}
/** Building types grouped for the picker: [{ label, options: { key: label } }]. */
export const buildingTypeGroups = () => Object.entries(BUILDING_GROUPS).map(([group, label]) => ({
  label, options: Object.fromEntries(TYPE_KEYS.filter((k) => BUILDINGS[k].group === group).map((k) => [k, BUILDINGS[k].label])),
}));

// ---------- slicing ----------

const sum = (list) => list.reduce((a, b) => a + b, 0);

/** The least a part can do with along `axis`. Optional parts don't count. */
function need(n, axis, along) {
  if (along && n.fix) return n.fix;
  if (n.make) return n.axis === axis ? (n.least ?? Math.min(n.each, 3)) : need(n.make(0, 1), axis, false);
  if (!n.kids) return n.min ?? (n.out ? 1 : 3);
  const must = n.kids.filter((k) => !k.opt), kids = must.length ? must : n.kids.slice(0, 1);
  const sizes = kids.map((k) => need(k, axis, n.axis === axis));
  return n.axis === axis ? sum(sizes) + sizes.length - 1 : Math.max(...sizes);
}

/** Share `room` cells out by weight; nobody gets less than they need. */
function shares(needs, weights, total) {
  const sizes = needs.slice();
  let spare = total - sum(sizes);
  while (spare < 0) { // too tight: take from the largest
    const i = sizes.indexOf(Math.max(...sizes));
    if (sizes[i] <= 1) break;
    sizes[i]--; spare++;
  }
  if (spare <= 0) return sizes;
  if (!weights.some((w) => w > 0)) { sizes[sizes.indexOf(Math.max(...sizes))] += spare; return sizes; }
  let active = weights.map((w, i) => (w > 0 ? i : -1)).filter((i) => i >= 0);
  let pool = total - sum(needs.filter((_, i) => !active.includes(i)));
  for (;;) {
    const w = sum(active.map((i) => weights[i]));
    const low = active.filter((i) => pool * weights[i] / w < needs[i]);
    if (!low.length || low.length === active.length) break;
    for (const i of low) { pool -= needs[i]; active = active.filter((j) => j !== i); }
  }
  const w = sum(active.map((i) => weights[i]));
  const ideal = new Map(active.map((i) => [i, pool * weights[i] / w]));
  let left = pool;
  for (const i of active) { sizes[i] = Math.floor(ideal.get(i)); left -= sizes[i]; }
  for (const i of [...active].sort((a, b) => (ideal.get(b) % 1) - (ideal.get(a) % 1) || a - b)) { if (left <= 0) break; sizes[i]++; left--; }
  return sizes;
}

function slice(n, x0, y0, w, h, out, rng) {
  if (n.axis === undefined) { if (w > 0 && h > 0) out.push({ ...n, x0, y0, x1: x0 + w - 1, y1: y0 + h - 1 }); return; }
  const len = n.axis ? h : w;
  let kids;
  if (n.make) {
    const count = Math.max(1, Math.min(n.most ?? 99, Math.round((len + 1) / (n.each + 1))));
    kids = Array.from({ length: count }, (_, i) => n.make(i, count));
  } else kids = n.kids.slice();
  const wanted = () => sum(kids.map((k) => need(k, n.axis, true))) + kids.length - 1;
  while (kids.length > 1 && wanted() > len) {
    let worst = -1;
    kids.forEach((k, i) => { if (k.opt && (worst < 0 || k.opt >= kids[worst].opt)) worst = i; });
    if (worst < 0) { if (len >= kids.length * 2 + kids.length - 1) break; worst = kids.reduce((b, k, i) => (!k.fix && !k.entry && (b < 0 || (k.grow || 1) < (kids[b].grow || 1)) ? i : b), -1); if (worst < 0) worst = kids.length - 1; }
    kids.splice(worst, 1);
  }
  const needs = kids.map((k) => need(k, n.axis, true));
  const sizes = shares(needs, kids.map((k) => (k.fix ? 0 : k.grow || 1)), len - (kids.length - 1));
  // a cell of wander, so two buildings of one type don't share every wall
  if (!n.make) for (let i = 0; i + 1 < kids.length; i++) {
    if (kids[i].fix || kids[i + 1].fix || !rng.chance(0.55)) continue;
    const [from, to] = rng.chance(0.5) ? [i, i + 1] : [i + 1, i];
    if (sizes[from] - 1 >= needs[from]) { sizes[from]--; sizes[to]++; }
  }
  let at = 0;
  kids.forEach((k, i) => {
    if (n.axis) slice(k, x0, y0 + at, w, sizes[i], out, rng); else slice(k, x0 + at, y0, sizes[i], h, out, rng);
    at += sizes[i] + 1;
  });
}

// ---------- raising a floor ----------

const NESW = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const wallish = (v) => v === WALL || v === WINDOW || v === SECRET;
const near8 = (i, cols) => [i - 1, i + 1, i - cols, i + cols, i - cols - 1, i - cols + 1, i + cols - 1, i + cols + 1];

function raise(spec, index, c) {
  const { cols, rows, foot } = c;
  const size = cols * rows;
  const owner = new Int16Array(size).fill(-1);
  const surface = new Array(size).fill('');
  const rooms = [];
  const ox = foot.x + 1, oy = foot.y + 1;
  const list = [];
  slice(spec.plan(c), 0, 0, c.W, c.H, list, c.rng);
  const claim = (part, ring = false) => {
    let { x0, y0, x1, y1 } = part;
    if (c.flip) [x0, x1] = [c.W - 1 - x1, c.W - 1 - x0];
    const each = (pad, fn) => {
      for (let y = oy + y0 - pad; y <= oy + y1 + pad; y++) for (let x = ox + x0 - pad; x <= ox + x1 + pad; x++) {
        if (x > 0 && y > 0 && x < cols - 1 && y < rows - 1) fn(y * cols + x);
      }
    };
    if (part.out) { each(0, (i) => { surface[i] = part.out; }); return; }
    if (ring) each(1, (i) => { owner[i] = -1; });
    const id = rooms.length;
    rooms.push({ role: part.role, name: part.name || part.role, unit: part.unit || '', entry: !!part.entry, exit: part.exit, gate: !!part.gate, grand: !!part.grand, columns: !!part.columns, band: !!part.band, only: !!part.only, cells: [] });
    each(0, (i) => { owner[i] = id; });
  };
  for (const part of list) claim(part);
  for (const part of spec.add?.(c) || []) claim(part, true);

  const grid = new Uint8Array(size).fill(OUT);
  for (let i = 0; i < size; i++) if (owner[i] >= 0) grid[i] = FLOOR;
  // walls round every room, and round a space left open to the floor below
  const hollow = (i) => owner[i] < 0 && surface[i] === 'void';
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x;
    if (grid[i] !== OUT || hollow(i)) continue;
    let room = false, gap = false, open = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, j = ny * cols + nx;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (owner[j] >= 0) { room = true; if (roleOf(rooms[owner[j]].role).rail) open = true; } else if (hollow(j)) gap = true;
    }
    if (room || gap) grid[i] = WALL;
    if (open && gap) surface[i] = 'rail';
  }
  // only where nothing but the drop is on the other side: the ends of a
  // railing that meet the outside wall, or another room's, are wall
  for (let i = 0; i < size; i++) if (surface[i] === 'rail' && near8(i, cols).some((j) => !hollow(j) && grid[j] !== WALL && !(owner[j] >= 0 && roleOf(rooms[owner[j]].role).rail))) surface[i] = '';
  const f = { spec, index, cols, rows, grid, owner, surface, rooms, stairs: [], links: [], entrance: null, foot };
  for (const r of rooms) if (r.columns) columns(f, rooms.indexOf(r));
  openings(f, spec.open || []);
  return f;
}

/** Free-standing columns in two rows down a long hall, or beside the aisle. */
function columns(f, id) {
  const b = bounds(f, id);
  if (b.w < 7 || b.h < 6) return;
  const tall = b.h >= b.w || ['Nave', 'Sanctuary'].includes(f.rooms[id].role);
  const [len, wide] = tall ? [b.h, b.w] : [b.w, b.h];
  const inset = wide >= 13 ? 3 : wide >= 9 ? 2 : 1;
  const n = Math.max(2, Math.floor((len - 1) / 3)), gap = (len - 1) / n;
  for (let k = 0; k < n; k++) for (const side of [inset, wide - 1 - inset]) {
    const along = Math.round(gap * (k + 0.5));
    const x = tall ? b.x0 + side : b.x0 + along, y = tall ? b.y0 + along : b.y0 + side;
    const i = y * f.cols + x;
    if (f.owner[i] === id) { f.grid[i] = WALL; f.owner[i] = -1; }
  }
}

function bounds(f, id) {
  let x0 = f.cols, y0 = f.rows, x1 = -1, y1 = -1;
  for (let i = 0; i < f.owner.length; i++) {
    if (f.owner[i] !== id) continue;
    const x = i % f.cols, y = (i / f.cols) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Wall cells a door could go in: between two rooms, or a room and outside.
 *  { x, y, i, a, b, side } where b is -1 outside and side is the way out of a. */
function doorSpots(f) {
  const { cols, rows, grid, owner } = f, spots = [];
  const inRoom = (i) => owner[i] >= 0 && grid[i] === FLOOR;
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    const i = y * cols + x;
    if (grid[i] !== WALL || f.surface[i] === 'rail') continue;
    for (const [d, before, after, p, q] of [[1, i - 1, i + 1, i - cols, i + cols], [2, i - cols, i + cols, i - 1, i + 1]]) {
      if (!wallish(grid[p]) && grid[p] !== DOOR) continue;
      if (!wallish(grid[q]) && grid[q] !== DOOR) continue;
      const one = inRoom(before), two = inRoom(after);
      if (one && two && owner[before] !== owner[after]) spots.push({ x, y, i, a: owner[before], b: owner[after], side: d });
      else if (one && grid[after] === OUT) spots.push({ x, y, i, a: owner[before], b: -1, side: d });
      else if (two && grid[before] === OUT) spots.push({ x, y, i, a: owner[after], b: -1, side: (d + 2) % 4 });
    }
  }
  return spots;
}
const between = (spots, a, b) => spots.filter((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a));

/** The longest unbroken run of wall two rooms share. */
function longestRun(list) {
  let best = [];
  for (const side of [1, 2]) {
    const cells = list.filter((s) => s.side % 2 === side % 2).sort((p, q) => (side === 1 ? p.x - q.x || p.y - q.y : p.y - q.y || p.x - q.x));
    let run = [];
    for (const s of cells) {
      const last = run[run.length - 1];
      if (last && (side === 1 ? last.x === s.x && last.y === s.y - 1 : last.y === s.y && last.x === s.x - 1)) run.push(s);
      else run = [s];
      if (run.length > best.length) best = run.slice();
    }
  }
  return best;
}

/** Doorless openings: an archway of n cells, or the whole wall ('wide'). */
function openings(f, wanted) {
  for (const [ra, rb, width] of wanted) {
    f.rooms.forEach((r, a) => {
      if (r.role !== ra) return;
      f.rooms.forEach((other, b) => {
        if (other.role !== rb || a === b || (ra === rb && a > b) || f.links.some((l) => l.open && ((l.a === a && l.b === b) || (l.a === b && l.b === a)))) return;
        const run = longestRun(between(doorSpots(f), a, b));
        if (!run.length) return;
        const n = width === 'wide' ? run.length : Math.min(width, run.length);
        const from = Math.floor((run.length - n) / 2);
        const cells = run.slice(from, from + n);
        for (const s of cells) { f.grid[s.i] = FLOOR; f.owner[s.i] = a; }
        f.links.push({ a, b, open: true, cells: cells.map((s) => s.i) });
      });
    });
  }
}

// ---------- stairs ----------

function connectedWithout(f, id, taken) {
  const mine = [];
  for (let i = 0; i < f.owner.length; i++) if (f.owner[i] === id && f.grid[i] === FLOOR && !taken.has(i)) mine.push(i);
  if (mine.length < 2) return false;
  const left = new Set(mine), stack = [mine[0]];
  left.delete(mine[0]);
  while (stack.length) {
    const i = stack.pop();
    for (const j of [i - 1, i + 1, i - f.cols, i + f.cols]) if (left.delete(j)) stack.push(j);
  }
  return !left.size;
}

/** A flight between two floors: the same cells on both, in rooms people walk
 *  through, along a wall, never cutting a room in two. */
function flight(lower, upper, rng) {
  const { cols, rows } = lower;
  const at = (f, x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? OUT : f.grid[y * cols + x]);
  const landings = [...lower.stairs, ...upper.stairs].flatMap((s) => s.cells);
  // where each pair of neighbouring rooms could still have a door: a flight
  // must not stand in front of the last of them
  const shared = [lower, upper].map((f) => {
    const pairs = new Map();
    for (const s of doorSpots(f)) {
      const front = s.b < 0 && s.side === 2 && f.index === 0 && f.rooms[s.a].entry; // the front door too
      if (s.b < 0 && !front) continue;
      const key = front ? `${s.a}|front` : s.a < s.b ? `${s.a}|${s.b}` : `${s.b}|${s.a}`;
      if (!pairs.has(key)) pairs.set(key, []);
      pairs.get(key).push(s.i);
    }
    return [...pairs.values()];
  });
  const smothered = (cells) => {
    const shut = new Set(cells.flatMap((i) => [i - 1, i + 1, i - cols, i + cols]));
    return shared.reduce((n, pairs) => n + pairs.filter((spots) => spots.every((i) => shut.has(i))).length, 0);
  };
  let best = null;
  for (const len of [3, 2, 1]) {
    if (best) break;
    for (const [dx, dy] of len === 1 ? [[0, 1]] : [[0, 1], [1, 0]]) for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
      const cells = [];
      for (let k = 0; k < len; k++) cells.push((y + dy * k) * cols + x + dx * k);
      const last = cells[len - 1];
      if (last >= cols * rows || cells.some((i) => lower.grid[i] !== FLOOR || upper.grid[i] !== FLOOR)) continue;
      const a = lower.owner[cells[0]], b = upper.owner[cells[0]];
      if (a < 0 || b < 0 || cells.some((i) => lower.owner[i] !== a || upper.owner[i] !== b)) continue;
      if ([...lower.links, ...upper.links].some((l) => l.cells.some((i) => cells.includes(i)))) continue;
      const grade = (role) => { const r = roleOf(role); return r.stairs ?? [-14, 1, 4, 9][r.way]; };
      let score = grade(lower.rooms[a].role) + grade(upper.rooms[b].role) + rng() * 1.5;
      for (const f of [lower, upper]) {
        let hug = 0;
        for (const s of [-1, 1]) if (cells.every((i) => at(f, (i % cols) + dy * s, ((i / cols) | 0) + dx * s) === WALL)) hug++;
        score += hug ? 4 : 0;
        if (at(f, x - dx, y - dy) === WALL || at(f, (last % cols) + dx, ((last / cols) | 0) + dy) === WALL) score += 1;
      }
      // a second flight wants to be beside the first, like a stairwell
      if (landings.length) score -= Math.min(...landings.map((i) => Math.abs((i % cols) - x) + Math.abs(((i / cols) | 0) - y))) * 0.35;
      if (best && score <= best.score) continue;
      const taken = new Set(cells);
      if (!connectedWithout(lower, a, taken) || !connectedWithout(upper, b, taken)) continue;
      score -= smothered(cells) * 9;
      if (best && score <= best.score) continue;
      // climb away from the end that has floor in front of it downstairs
      const ahead = (f, sx, sy) => (at(f, sx, sy) === FLOOR ? 1 : 0);
      const lx = last % cols, ly = (last / cols) | 0;
      const forward = ahead(lower, x - dx, y - dy) + ahead(upper, lx + dx, ly + dy);
      const back = ahead(lower, lx + dx, ly + dy) + ahead(upper, x - dx, y - dy);
      best = { score, cells: forward >= back ? cells : cells.slice().reverse(), dir: forward >= back ? (dx ? 1 : 2) : (dx ? 3 : 0) };
    }
  }
  if (!best) return;
  for (const i of best.cells) { lower.grid[i] = UP; upper.grid[i] = DOWN; }
  lower.stairs.push({ cells: best.cells, dir: best.dir, up: true, to: upper.index });
  upper.stairs.push({ cells: best.cells, dir: best.dir, up: false, to: lower.index });
}

// ---------- doors and windows ----------

function hangDoors(f, rng) {
  const { grid, cols, rooms, spec } = f;
  const beside = (i) => near8(i, cols).some((j) => grid[j] === DOOR || grid[j] === SECRET);
  const cut = (list, { middle = false, width = 1, code = DOOR } = {}) => {
    let pick = list.filter((s) => grid[s.i] === WALL && !beside(s.i));
    if (!pick.length) pick = list.filter((s) => grid[s.i] === WALL);
    if (!pick.length) return null;
    const run = longestRun(pick);
    const n = Math.min(width, run.length);
    const from = middle || n > 1 ? Math.floor((run.length - n) / 2) : (rng.chance(0.5) ? Math.min(run.length - 1, rng.int(0, 1)) : Math.max(0, run.length - 1 - rng.int(0, 1)));
    const cells = run.slice(from, from + n);
    for (const s of cells) grid[s.i] = code;
    return cells;
  };
  const link = (a, b, list, opts) => {
    const cells = cut(list, opts);
    if (cells) f.links.push({ a, b, cells: cells.map((s) => s.i), secret: opts?.code === SECRET });
    return !!cells;
  };
  const linked = (a, b) => f.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  const way = (r) => roleOf(rooms[r].role).way;

  // rooms the way in leads to, each with its zone: 0 for the building
  // everyone sees, 1 for what lies behind its secret door
  const reached = new Map();
  const enter = (id, zone = 0) => { // a room, and every room an open archway joins to it
    const stack = [id];
    while (stack.length) {
      const r = stack.pop();
      if (reached.has(r)) continue;
      reached.set(r, zone);
      for (const l of f.links) if (l.open) { if (l.a === r) stack.push(l.b); if (l.b === r) stack.push(l.a); }
    }
  };
  const outside = (id, sides) => {
    const list = doorSpots(f).filter((s) => s.a === id && s.b < 0);
    for (const side of sides) { const here = list.filter((s) => s.side === side); if (here.length) return here; }
    return [];
  };
  const leave = (id, cells, more = {}) => { f.links.push({ a: id, b: -1, cells: cells.map((s) => s.i), ...more }); return [cells[0].x, cells[0].y]; };

  const ground = f.index === 0;
  if (ground) {
    for (const [id, r] of rooms.entries()) {
      if (!r.entry && !r.gate) continue;
      const cells = cut(outside(id, [2, 1, 3, 0]), { middle: true, width: r.gate ? 3 : r.grand ? 2 : 1 });
      if (!cells) continue;
      const at = leave(id, cells, { entry: true });
      if (r.entry || !f.entrance) f.entrance = at;
      if (r.entry) enter(id);
    }
    for (let id = 0; id < rooms.length && !f.entrance; id++) { // a plan without a usable front still needs a door
      const cells = cut(outside(id, [2, 1, 3, 0]), { middle: true });
      if (cells) { f.entrance = leave(id, cells, { entry: true }); enter(id); }
    }
  } else {
    const s = f.stairs[0];
    enter(s ? f.owner[s.cells[0]] : 0);
  }
  for (const [ra, rb] of spec.secret || []) {
    const a = rooms.findIndex((r) => r.role === ra), b = rooms.findIndex((r) => r.role === rb);
    if (a >= 0 && b >= 0 && link(a, b, between(doorSpots(f), a, b), { middle: true, code: SECRET })) enter(b, 1);
  }

  // grow a tree of doors from there: service rooms off the room they serve,
  // everything else off the halls, private rooms never a way through unless
  // there is no other
  const linkScore = (a, b, length) => {
    const from = roleOf(rooms[b].role).from, k = from ? from.indexOf(rooms[a].role) : -1;
    if (rooms[a].unit !== rooms[b].unit && rooms[a].unit && rooms[b].unit) return -200 + length;
    if (rooms[b].only && rooms[a].unit !== rooms[b].unit) return -100 + length;
    return (k >= 0 ? 70 - k * 9 : from ? -18 : 0) + way(a) * 13 + Math.min(4, length) + rng() * 2;
  };
  const shut = new Set(); // pairs with no wall left to cut
  for (;;) {
    const pairs = new Map();
    for (const s of doorSpots(f)) {
      if (s.b < 0) continue;
      const inA = reached.has(s.a), inB = reached.has(s.b);
      if (inA === inB) continue;
      const [a, b] = inA ? [s.a, s.b] : [s.b, s.a];
      const key = `${a}|${b}`;
      if (shut.has(key)) continue;
      if (!pairs.has(key)) pairs.set(key, { key, a, b, list: [] });
      pairs.get(key).list.push(s);
    }
    if (!pairs.size) {
      // a detached barn, or a wing the walls cut off: its own door outside
      const lonely = rooms.findIndex((r, id) => !reached.has(id) && doorSpots(f).some((s) => s.a === id && s.b < 0));
      if (lonely < 0) break;
      if (ground) {
        const cells = cut(outside(lonely, [2, 3, 1, 0]), { middle: true, width: /barn|stable|garage/i.test(rooms[lonely].role) ? 2 : 1 });
        if (cells) leave(lonely, cells);
      }
      enter(lonely);
      continue;
    }
    let best = null;
    for (const p of pairs.values()) { const score = linkScore(p.a, p.b, p.list.length); if (!best || score > best.score) best = { ...p, score }; }
    if (link(best.a, best.b, best.list, { middle: way(best.b) >= 2 })) enter(best.b, reached.get(best.a));
    else shut.add(best.key);
  }

  // doors the plan asks for besides, then a few more between public rooms, so
  // there is usually a second way round. None of them gives a secret away.
  const apart = (a, b) => reached.get(a) !== reached.get(b);
  for (const [ra, rb] of spec.doors || []) {
    let done = false;
    rooms.forEach((r, a) => rooms.forEach((o, b) => {
      if (done || a === b || r.role !== ra || o.role !== rb || linked(a, b) || apart(a, b)) return;
      const list = between(doorSpots(f), a, b);
      if (list.length) done = link(a, b, list, { middle: true });
    }));
  }
  const spots = doorSpots(f);
  for (let a = 0; a < rooms.length; a++) for (let b = a + 1; b < rooms.length; b++) {
    if (linked(a, b) || apart(a, b) || way(a) < 1 || way(b) < 1 || way(a) + way(b) < 3 || rooms[a].unit || rooms[b].unit) continue;
    const list = between(spots, a, b);
    if (list.length >= 3 && rng.chance(0.3)) link(a, b, list.filter((s) => grid[s.i] === WALL), { middle: true });
  }
  if (ground) for (const [id, r] of rooms.entries()) {
    if (!r.exit) continue;
    const hidden = r.exit === 'secret';
    const cells = cut(outside(id, [0, 1, 3, 2]), { middle: true, width: /warehouse/i.test(r.role) ? 2 : 1, code: hidden ? SECRET : DOOR });
    if (cells) leave(id, cells, { secret: hidden });
  }
}

function glaze(f, rng) {
  if (f.spec.under) return;
  const { grid, cols, rooms } = f;
  const groups = new Map();
  for (const s of doorSpots(f)) {
    let id = s.a, side = s.side;
    if (s.b >= 0) { // a window onto a courtyard
      const skyA = roleOf(rooms[s.a].role).sky, skyB = roleOf(rooms[s.b].role).sky;
      if (!!skyA === !!skyB) continue;
      if (skyA) { id = s.b; side = (s.side + 2) % 4; }
    }
    const key = `${id}|${side}|${side % 2 ? s.x : s.y}`;
    if (!groups.has(key)) groups.set(key, { id, side, list: [] });
    groups.get(key).list.push(s);
  }
  for (const { id, side, list } of groups.values()) {
    const role = roleOf(rooms[id].role);
    if (role.dark || role.sky) continue;
    list.sort((p, q) => (side % 2 ? p.y - q.y : p.x - q.x));
    const runs = [];
    for (const s of list) {
      const run = runs[runs.length - 1], last = run?.[run.length - 1];
      if (last && (side % 2 ? s.y - last.y : s.x - last.x) === 1) run.push(s); else runs.push([s]);
    }
    for (const run of runs) {
      const len = run.length;
      if (role.glass && side === 2) { run.forEach((s, k) => { if (k > 0 && k < len - 1 && ![s.i - 1, s.i + 1].some((j) => grid[j] === DOOR)) grid[s.i] = WINDOW; }); continue; }
      const n = Math.max(1, Math.floor((len + 1) / 3.4));
      for (let k = 0; k < n; k++) {
        const s = run[Math.min(len - 1, Math.floor((k + 0.5) * len / n))];
        const [p, q] = side % 2 ? [s.i - cols, s.i + cols] : [s.i - 1, s.i + 1];
        if (grid[p] === DOOR || grid[q] === DOOR || grid[p] === WINDOW || grid[q] === WINDOW || (role.few && rng.chance(0.5))) continue;
        grid[s.i] = WINDOW;
      }
    }
  }
}

/** Number rooms in walking order from the way in, and list their cells. */
function numberRooms(f) {
  const order = [], seen = new Set();
  const first = f.links.find((l) => l.entry)?.a ?? (f.stairs[0] ? f.owner[f.stairs[0].cells[0]] : 0);
  const queue = [first];
  seen.add(first);
  while (order.length < f.rooms.length) {
    if (!queue.length) { const next = f.rooms.findIndex((_, i) => !seen.has(i)); if (next < 0) break; seen.add(next); queue.push(next); }
    const r = queue.shift();
    order.push(r);
    for (const l of f.links) {
      const other = l.a === r ? l.b : l.b === r ? l.a : -1;
      if (other >= 0 && !seen.has(other)) { seen.add(other); queue.push(other); }
    }
  }
  const place = new Map(order.map((old, n) => [old, n]));
  f.rooms = order.map((old) => f.rooms[old]).filter(Boolean);
  f.links = f.links.map((l) => ({ ...l, a: place.get(l.a) ?? -1, b: l.b < 0 ? -1 : place.get(l.b) }));
  for (let i = 0; i < f.owner.length; i++) if (f.owner[i] >= 0) f.owner[i] = place.get(f.owner[i]) ?? -1;
  settle(f);
}

/** Refresh each room's cells, number and middle from the owner grid. */
function settle(f) {
  f.rooms.forEach((r, n) => { r.id = n + 1; r.cells = []; });
  for (let i = 0; i < f.owner.length; i++) if (f.owner[i] >= 0) f.rooms[f.owner[i]].cells.push([i % f.cols, (i / f.cols) | 0]);
  for (const r of f.rooms) {
    const xs = r.cells.map((c) => c[0]), ys = r.cells.map((c) => c[1]);
    r.x0 = Math.min(...xs); r.x1 = Math.max(...xs); r.y0 = Math.min(...ys); r.y1 = Math.max(...ys);
    r.cx = (r.x0 + r.x1) / 2; r.cy = (r.y0 + r.y1) / 2;
  }
}

// ---------- the whole building ----------

/** Every floor of a building as cells, rooms and stairs, before furnishing. */
export function planBuilding(seed, params) {
  const p = buildingParams(params), type = BUILDINGS[p.building];
  const base = `${seed}:building:${p.building}`;
  const rng = makeRng(base);
  // leave ground around the block; more of it on bigger maps
  const jut = type.jut || 0;
  const side = Math.max(1, Math.min(3, Math.floor((p.cols - 14) / 4))) + jut, top = Math.max(1, Math.min(3, Math.floor((p.rows - 11) / 4))) + jut;
  const street = Math.max(2, Math.min(3, Math.floor((p.rows - 9) / 4))) + (jut ? 1 : 0);
  const w = Math.min(type.block[0], p.cols - side * 2), h = Math.min(type.block[1], p.rows - top - street);
  const spareX = p.cols - w;
  const foot = {
    x: type.wide ? side + rng.int(0, 1) : Math.max(1, Math.floor(spareX / 2) + (spareX - side * 2 > 4 ? rng.int(-1, 1) : 0)),
    y: Math.max(1 + jut, p.rows - street - h - (p.rows - street - h > top + 2 ? rng.int(0, 1) : 0)), w, h,
  };
  const W = w - 2, H = h - 2;
  const lane = H >= 12 ? 2 : 1;
  const frame = {
    left: Math.max(4, Math.min(W - 7, Math.round(W * 0.4) + rng.int(-1, 1))), // west rooms of a hall-in-the-middle house
    lane, back: Math.max(3, Math.min(9, (H >= 20 ? Math.round((H - lane * 2 - 4) * 0.36) : Math.floor((H - lane - 2) / 2)))),
    sx: Math.max(3, Math.min(W - 9, Math.round(W * 0.46) + rng.int(-2, 1))),
  };
  const flip = rng.chance(0.5);
  const shared = { cols: p.cols, rows: p.rows, foot, W, H, frame, flip, modern: p.modern, type };
  const floors = type.floors.map((spec, i) => {
    const own = makeRng(`${base}:${i}`);
    const c = { ...shared, floor: i, rng: own, pick: (...options) => options[own.int(0, options.length - 1)]() };
    c.towers = (role) => {
      const s = 3, at = [[-2, -2], [W - s + 2, -2], [-2, H - s + 2], [W - s + 2, H - s + 2]];
      return at.map(([x, y]) => ({ role, x0: x, y0: y, x1: x + s - 1, y1: y + s - 1 }));
    };
    c.barn = (roles) => { // a second building in the yard, where the map has room for one
      const free = p.cols - 1 - (foot.x + w) - 2;
      if (free < 5) return [];
      const bw = Math.min(8, free - 1), x0 = W + 3, y0 = Math.max(1 - foot.y + 1, -1);
      const bh = Math.min(H - 1, 12), upper = Math.max(3, Math.floor(bh * 0.6));
      const barn = { role: roles[0], x0, y0, x1: x0 + bw - 1, y1: y0 + upper - 1 };
      return bh - upper - 1 >= 3 ? [barn, { role: roles[1], x0, y0: barn.y1 + 2, x1: barn.x1, y1: y0 + bh - 1 }] : [barn];
    };
    // a barn always stands to the east, so farms are never mirrored
    if (type.wide) c.flip = false;
    return raise(spec, i, c);
  });
  let flatNo = 0; // flats count up through the building
  for (const f of floors) {
    const numbers = new Map();
    for (const r of f.rooms) {
      if (!r.unit) continue;
      if (!numbers.has(r.unit)) numbers.set(r.unit, `Flat ${++flatNo}`);
      r.name = `${numbers.get(r.unit)}, ${r.role.toLowerCase()}`;
      r.short = r.role === 'Living room' ? numbers.get(r.unit) : r.role;
    }
  }
  floors.forEach((f, i) => {
    if (!i) return;
    const other = floors[f.spec.from ?? i - 1];
    const r = makeRng(`${base}:stairs:${i}`);
    if (f.spec.under) flight(f, other, r); else flight(other, f, r);
  });
  floors.forEach((f, i) => { hangDoors(f, makeRng(`${base}:doors:${i}`)); glaze(f, makeRng(`${base}:windows:${i}`)); numberRooms(f); });
  // stairs to floors this map doesn't show become plain floor. Doors, windows
  // and numbers were settled around them first, so adding a floor later never
  // changes the others.
  const shown = floors.slice(0, p.floors);
  for (const f of shown) {
    for (const s of f.stairs) if (s.to >= p.floors) for (const i of s.cells) f.grid[i] = FLOOR;
    f.stairs = f.stairs.filter((s) => s.to < p.floors);
  }
  for (const f of shown) f.rooms.forEach((r, n) => { r.key = n; }); // its furniture dice
  return { p, type, base, floors: shown, foot };
}

/** The plan with the GM's painted cells laid over it. */
function paintedPlan(map) {
  const plan = planBuilding(map.seed, map.params);
  plan.floors.forEach((floor, i) => {
    const stored = i ? map.grids?.[i] : map.grid;
    if (stored) repaint(floor, planFromString(stored, floor.cols, floor.rows));
  });
  return plan;
}

/** What players must not learn of, per floor: the cells of rooms that only a
 *  secret door leads to, and whether that is the whole floor. Null when no
 *  secret door hides anything. */
export function buildingHidden(map) {
  const { floors } = paintedPlan(map), hidden = secretRooms(floors);
  if (!hidden.some((rooms) => rooms.length)) return null;
  return floors.map((f, n) => ({
    all: hidden[n].length > 0 && f.rooms.every((r, i) => !r.cells.length || hidden[n].includes(i)), cols: f.cols, rows: f.rows,
    cells: new Set(hidden[n].flatMap((r) => f.rooms[r].cells.map(([x, y]) => y * f.cols + x))),
  }));
}

/** Whether the wall around a door or window cell runs along x. */
export function acrossWall({ grid, cols, rows }, x, y) {
  const wall = (cx, cy) => { const v = cx < 0 || cy < 0 || cx >= cols || cy >= rows ? OUT : grid[cy * cols + cx]; return v === WALL || v === WINDOW || v === SECRET || v === DOOR ? 1 : 0; };
  return wall(x - 1, y) + wall(x + 1, y) >= wall(x, y - 1) + wall(x, y + 1);
}

/** One floor ready to draw: the plan, or the GM's painted cells laid over it. */
export function buildingModel(map, level = 0) {
  const { p, type, base, floors } = paintedPlan(map);
  const index = Math.max(0, Math.min(level, floors.length - 1)), f = floors[index];
  const hidden = secretRooms(floors)[index];
  const below = index && !f.spec.under ? floors[f.spec.from ?? index - 1] : null;
  layGrounds(f, { type, p, below, rng: makeRng(`${base}:grounds:${index}`) });
  const furniture = p.furnished ? furnishFloor(f, { type, p, rngFor: (room) => makeRng(`${base}:furnish:${index}:${room.key}`) }) : [];
  return {
    plan: 'building', level: index, building: p.building, modern: p.modern, floor: f.spec.name, under: !!f.spec.under, stone: !!type.stone,
    cols: f.cols, rows: f.rows, grid: f.grid, owner: f.owner, surface: f.surface, rooms: f.rooms, stairs: f.stairs,
    entrance: f.entrance, furniture, outdoors: p.grounds ? f.outdoors || [] : [], hidden,
  };
}

/** Rooms you can only get to through a secret door, per floor (as indexes into
 *  its rooms). Walks the whole building, stairs included, twice: once with the
 *  secret doors shut and once with them open. */
function secretRooms(floors) {
  if (!floors.some((f) => f.grid.includes(SECRET))) return floors.map(() => []);
  const walk = (secret) => {
    const seen = floors.map((f) => new Uint8Array(f.grid.length)), queue = [];
    const visit = (n, i) => { if (!seen[n][i]) { seen[n][i] = 1; queue.push([n, i]); } };
    const passable = (v) => v === FLOOR || v === DOOR || v === DOWN || v === UP || (secret && v === SECRET);
    // in from outside, wherever a door or open floor meets the ground
    floors.forEach((f, n) => { if (!n) f.grid.forEach((v, i) => { if (passable(v) && [i - 1, i + 1, i - f.cols, i + f.cols].some((j) => f.grid[j] === OUT)) visit(n, i); }); });
    while (queue.length) {
      const [n, i] = queue.pop(), f = floors[n], x = i % f.cols;
      for (const j of [x ? i - 1 : -1, x < f.cols - 1 ? i + 1 : -1, i - f.cols, i + f.cols]) if (j >= 0 && j < f.grid.length && passable(f.grid[j])) visit(n, j);
      if (f.grid[i] === UP || f.grid[i] === DOWN) floors.forEach((g, m) => { if (m !== n && g.grid[i] === (f.grid[i] === UP ? DOWN : UP)) visit(m, i); });
    }
    return seen;
  };
  const shut = walk(false), all = walk(true);
  return floors.map((f, n) => f.rooms.map((_, r) => r).filter((r) => {
    const cells = f.rooms[r].cells.map(([x, y]) => y * f.cols + x);
    return cells.some((i) => all[n][i]) && !cells.some((i) => shut[n][i]);
  }));
}

/** The floor as players see it: secret doors are wall, and rooms only they
 *  lead to are solid. */
export function playerView(m) {
  if (!m.hidden?.length && !m.grid.includes(SECRET)) return m;
  const { cols, rows } = m, grid = m.grid.slice(), owner = m.owner.slice(), hide = new Set(m.hidden);
  for (let i = 0; i < grid.length; i++) {
    if (hide.has(owner[i])) { grid[i] = WALL; owner[i] = -1; }
    if (grid[i] === SECRET) grid[i] = WALL;
  }
  const around = (i) => [i % cols ? i - 1 : -1, i % cols < cols - 1 ? i + 1 : -1, i - cols, i + cols];
  for (let i = 0; i < grid.length; i++) {
    if ((grid[i] === DOOR || grid[i] === WINDOW) && !around(i).some((j) => j >= 0 && j < owner.length && owner[j] >= 0)) grid[i] = WALL;
  }
  const seen = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && owner[y * cols + x] >= 0;
  return { ...m, grid, owner, hidden: [], furniture: m.furniture.filter((f) => seen(f.x, f.y)), stairs: m.stairs.filter((s) => owner[s.cells[0]] >= 0),
    rooms: m.rooms.map((r, i) => (hide.has(i) ? { ...r, cells: [], name: '' } : r)) };
}

/** Lay painted cells over a generated floor. Rooms keep their name and number
 *  while any of them is left; knocking out a wall merges two rooms, and floor
 *  painted somewhere new becomes a room of its own. */
function repaint(f, grid) {
  const { cols } = f;
  const before = f.owner, was = f.grid;
  const walk = (v) => v === FLOOR || v === UP || v === DOWN;
  const areas = (g) => {
    const id = new Int32Array(g.length).fill(-1), list = [];
    for (let i = 0; i < g.length; i++) {
      if (!walk(g[i]) || id[i] >= 0) continue;
      const cells = [i];
      id[i] = list.length;
      for (let k = 0; k < cells.length; k++) {
        const c = cells[k], x = c % cols;
        for (const j of [x > 0 ? c - 1 : -1, x < cols - 1 ? c + 1 : -1, c - cols, c + cols]) {
          if (j >= 0 && j < g.length && id[j] < 0 && walk(g[j])) { id[j] = list.length; cells.push(j); }
        }
      }
      list.push(cells);
    }
    return { id, list };
  };
  const old = areas(was), now = areas(grid);
  const owner = new Int16Array(grid.length).fill(-1);
  const home = new Map(); // room -> the new area holding most of it
  now.list.forEach((cells, a) => {
    const count = new Map();
    for (const i of cells) if (before[i] >= 0) count.set(before[i], (count.get(before[i]) || 0) + 1);
    for (const [r, n] of count) if (!home.has(r) || home.get(r).n < n) home.set(r, { a, n });
  });
  now.list.forEach((cells, a) => {
    const here = [...home].filter(([, h]) => h.a === a).sort((p, q) => q[1].n - p[1].n || p[0] - q[0]);
    if (!here.length) { // a new room, or a piece walled off from one
      if (cells.length < 2) return;
      const from = cells.map((i) => before[i]).find((r) => r >= 0);
      const src = from >= 0 ? f.rooms[from] : null;
      const id = f.rooms.length;
      f.rooms.push({ role: src?.role || '', name: src?.name || '', unit: '', cells: [], added: true, key: `new${cells[0]}` });
      for (const i of cells) owner[i] = id;
      return;
    }
    // rooms joined by an archway stay two rooms; rooms the GM knocked together
    // become the larger of them
    const main = here[0][0], keep = new Set([main]);
    const areaOf = (r) => old.id[before.indexOf(r)];
    for (const [r] of here.slice(1)) if (areaOf(r) === areaOf(main)) keep.add(r);
    const queue = [];
    for (const i of cells) if (keep.has(before[i])) { owner[i] = before[i]; queue.push(i); }
    const inside = new Set(cells);
    for (let k = 0; k < queue.length; k++) {
      const c = queue[k];
      for (const j of [c - 1, c + 1, c - cols, c + cols]) if (inside.has(j) && owner[j] < 0) { owner[j] = owner[c]; queue.push(j); }
    }
  });
  const left = f.rooms.map((_, r) => owner.includes(r));
  const place = new Map();
  f.rooms = f.rooms.filter((r, i) => { if (left[i]) place.set(i, place.size); return left[i]; });
  for (let i = 0; i < owner.length; i++) if (owner[i] >= 0) owner[i] = place.get(owner[i]);
  f.grid = grid;
  f.owner = owner;
  f.stairs = paintedStairs(f);
  settle(f);
}

/** Group painted stair cells into flights, keeping the generated direction. */
function paintedStairs(f) {
  const known = new Map(f.stairs.flatMap((s) => s.cells.map((i) => [i, s])));
  const seen = new Set(), out = [];
  for (let i = 0; i < f.grid.length; i++) {
    if ((f.grid[i] !== UP && f.grid[i] !== DOWN) || seen.has(i)) continue;
    const cells = [i];
    const step = f.grid[i + 1] === f.grid[i] ? 1 : f.grid[i + f.cols] === f.grid[i] ? f.cols : 0;
    for (let j = i + step; step && f.grid[j] === f.grid[i] && !seen.has(j); j += step) cells.push(j);
    cells.forEach((j) => seen.add(j));
    const like = known.get(i);
    out.push({ cells, up: f.grid[i] === UP, dir: like && like.up === (f.grid[i] === UP) ? like.dir : step === 1 ? 1 : 0 });
  }
  return out;
}

export { ROLES };
