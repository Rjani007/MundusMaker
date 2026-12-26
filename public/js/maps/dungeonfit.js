// What the chambers of a dungeon are and what stands in them, for the plans in
// dungeonplans.js. Chambers are furnished by the same kit as building rooms
// (buildingfit.js); `dress` then adds what belongs to no room in particular:
// webs, rubble, torches, mine timbers, stalagmites and burial niches.
//
// `dress` decides by hashing the cell, never by a running stream, so painting
// one wall leaves everything else where it was.

import { furnishFloor, size, front, facing } from './buildingfit.js';
import { SOLID, FLOOR, DOOR, SECRET, STEP, open } from './dungeonsite.js';
import { hash } from './surfaces.js';

/** The same cells in the codes the building kit reads. Water and chasms are
 *  ground nothing stands on. */
export const kitGrid = (grid) => Uint8Array.from(grid, (v) => [0, 1, 2, 4, 5, 7, 6, 6][v]);

// ---------- chambers ----------

/** name: [recipe, least squares, most squares, more]. `most` 0 means any size.
 *  max: how many a level may have; pool: water in the middle; only: which
 *  conditions it suits (kept, old, ruin); leaf: only a room with one way in. */
export const CHAMBERS = {
  'Entrance hall': ['entrance', 0, 0], 'Guard post': ['guards', 0, 0], 'Stair chamber': ['bare', 0, 0], 'Gatehouse': ['guards', 0, 0],
  'Great hall': ['feast', 0, 0], 'Pillared hall': ['pillars', 0, 0], 'Throne room': ['throne', 0, 0], "Master's chamber": ['quarters', 0, 0], 'Treasury': ['treasury', 9, 60],
  'Guard room': ['guards', 9, 45, { max: 2 }], 'Barracks': ['barracks', 15, 70, { max: 2 }], 'Armory': ['armory', 9, 40], 'Kitchen': ['kitchen', 12, 54], 'Storeroom': ['stores', 6, 40, { max: 3 }],
  'Shrine': ['shrine', 12, 70], 'Training room': ['training', 24, 90], 'Library': ['library', 15, 70], 'Workshop': ['workshop', 12, 60], 'Prisoners': ['cell', 6, 30, { leaf: true }], 'Well room': ['well', 9, 49],
  'Trophy room': ['trophies', 15, 70], "Captain's room": ['quarters', 9, 36, { leaf: true }], 'Mess hall': ['feast', 20, 90], 'Kennel': ['den', 9, 36, { only: 'kept' }], 'Laboratory': ['laboratory', 15, 60],
  'Spider nest': ['spiders', 9, 70, { only: 'old ruin' }], 'Bone pit': ['bonepit', 9, 60, { only: 'old ruin' }], 'Fungus room': ['fungus', 6, 60, { only: 'old ruin' }],
  'Flooded room': ['bare', 16, 90, { only: 'old ruin', pool: true }], 'Collapsed room': ['rubble', 9, 80, { only: 'old ruin', max: 2 }], 'Empty room': ['bare', 0, 0, { max: 3 }], 'Statue room': ['statues', 12, 70],
  'Hidden treasury': ['treasury', 0, 0], 'Forgotten cell': ['cell', 0, 0], 'Hidden armory': ['armory', 0, 0], 'Secret study': ['study', 0, 0],

  'Vestibule': ['entrance', 0, 0], 'Mourning hall': ['mourning', 0, 0], "Founder's tomb": ['royaltomb', 0, 0], "King's tomb": ['royaltomb', 0, 0], "Saint's tomb": ['royaltomb', 0, 0], 'Forgotten tomb': ['royaltomb', 0, 0],
  'Family vault': ['tombs', 12, 80, { max: 3 }], 'Burial chamber': ['tombs', 9, 60, { max: 6 }], 'Ossuary': ['ossuary', 9, 60, { max: 2 }], 'Funeral chapel': ['shrine', 15, 80], 'Embalming room': ['embalming', 9, 48],
  "Priest's cell": ['quarters', 9, 30, { leaf: true }], 'Offering room': ['offerings', 9, 48], 'Urn room': ['urns', 6, 48], 'Plague pit': ['bonepit', 9, 60], 'Knights’ tomb': ['tombs', 20, 90], 'Sealed tomb': ['sealed', 0, 0], 'Grave goods': ['treasury', 0, 0],

  'Forecourt': ['forecourt', 0, 0], 'Hall of pillars': ['pillars', 0, 0], 'Sanctum': ['sanctum', 0, 0], 'Inner sanctum': ['sanctum', 0, 0], "Oracle's seat": ['throne', 0, 0], 'Ritual chamber': ['ritual', 0, 0],
  'Side chapel': ['chapel', 9, 48, { max: 6 }], 'Vestry': ['vestry', 9, 40], "Priests' cells": ['barracks', 12, 48, { leaf: true }], 'Cleansing pool': ['poolside', 16, 80, { pool: true }], 'Scriptorium': ['study', 12, 60], 'Relic room': ['trophies', 12, 54],
  'Sacrifice room': ['sacrifice', 12, 70], 'Dormitory': ['barracks', 15, 70, { leaf: true }], 'Relic vault': ['treasury', 0, 0], 'Idol room': ['idol', 12, 80],

  'Lamp room': ['minestore', 0, 0], 'Winding room': ['bare', 0, 0], 'Shaft': ['bare', 0, 0], 'Main gallery': ['ore', 0, 0], 'Deep vein': ['richore', 0, 0], 'Breakthrough': ['bonepit', 0, 0], 'Drowned face': ['ore', 12, 0, { pool: true }],
  'Ore face': ['ore', 7, 0, { max: 5 }], 'Old stope': ['rubble', 7, 0, { max: 3 }], 'Tool store': ['tools', 6, 24], 'Powder store': ['powder', 6, 24, { leaf: true }], "Miners' rest": ['rest', 9, 30], 'Pony stalls': ['stalls', 12, 40], 'Pump room': ['pump', 9, 30],
  'Flooded working': ['bare', 14, 0, { pool: true, max: 2 }], 'Crystal pocket': ['crystals', 7, 0], 'Sorting floor': ['sorting', 12, 0], 'Collapsed face': ['rubble', 7, 0, { max: 2 }], 'Walled-off working': ['sealedmine', 0, 0], "Smugglers' cache": ['stores', 0, 0],

  'Cistern': ['bare', 0, 0], 'Junction': ['bare', 0, 0], 'Nest': ['nest', 0, 0], "Thieves' den": ['hideout', 0, 0], "Workmen's store": ['tools', 6, 40], 'Settling tank': ['bare', 16, 60, { pool: true, max: 2 }], 'Rat nest': ['rats', 6, 40, { max: 2 }],
  "Smugglers' store": ['stores', 9, 48], 'Overflow': ['fungus', 6, 48, { max: 2 }], 'Valve room': ['pump', 6, 36], 'Sump': ['bare', 12, 48, { pool: true }], "Hermit's room": ['hermit', 9, 30, { leaf: true }], 'Hidden shrine': ['shrine', 0, 0], "Thieves' vault": ['treasury', 0, 0],

  'Cave mouth': ['bare', 0, 0], 'Great cavern': ['bare', 0, 0], 'Lair': ['lair', 0, 0], 'Dripping cave': ['bare', 7, 0, { max: 2 }], 'Underground lake': ['bare', 20, 0, { pool: true }], 'Mushroom cave': ['fungus', 8, 0], 'Bat roost': ['guano', 8, 0], 'Bone den': ['den', 8, 0],
  'Crystal cave': ['crystals', 8, 0], 'Campsite': ['camp', 9, 0], 'Painted cave': ['firepit', 8, 0], 'Boulder cave': ['rubble', 8, 0, { max: 2 }], 'Burial cave': ['cairns', 9, 0], 'Web cave': ['spiders', 9, 0], 'Still pool': ['bare', 14, 0, { pool: true }], 'Hidden grotto': ['treasury', 0, 0],

  'Gate room': ['guards', 0, 0], 'Guard hall': ['watch', 0, 0], "Warden's office": ['study', 0, 0], 'Deepest cell': ['oubliette', 0, 0], 'Cell': ['cell', 0, 0, { max: 99 }], 'Interrogation room': ['torture', 9, 48], 'Solitary': ['oubliette', 6, 20, { max: 2, leaf: true }], 'Property store': ['stores', 6, 48, { leaf: true }],
  'Infirmary': ['infirmary', 12, 60], 'Chapel': ['shrine', 15, 80], 'Escape tunnel': ['escape', 0, 0],
};

/** Which chambers each style draws on. `deep` replaces `entry` below the
 *  first level; each level takes another `goal`; `spare` fills what is left. */
export const THEMES = {
  rooms: { entry: { kept: 'Guard post', old: 'Entrance hall', ruin: 'Entrance hall' }, deep: 'Guard room', hall: ['Great hall', 'Pillared hall'], goal: ['Throne room', "Master's chamber", 'Ritual chamber', 'Treasury', 'Lair'], floor: 'flags',
    rooms: ['Guard room', 'Barracks', 'Armory', 'Kitchen', 'Storeroom', 'Shrine', 'Training room', 'Library', 'Workshop', 'Prisoners', 'Well room', 'Trophy room', "Captain's room", 'Mess hall', 'Kennel', 'Laboratory', 'Statue room', 'Spider nest', 'Bone pit', 'Fungus room', 'Flooded room', 'Collapsed room'],
    spare: ['Storeroom', 'Empty room'], secret: ['Hidden treasury', 'Forgotten cell', 'Hidden armory', 'Secret study'] },
  crypt: { entry: 'Vestibule', deep: 'Statue room', hall: ['Mourning hall'], goal: ["Founder's tomb", "King's tomb", "Saint's tomb", 'Forgotten tomb', 'Ritual chamber'], floor: 'slate', doors: 'stone',
    rooms: ['Family vault', 'Burial chamber', 'Ossuary', 'Funeral chapel', 'Embalming room', "Priest's cell", 'Offering room', 'Urn room', 'Plague pit', 'Knights’ tomb', 'Statue room', 'Flooded room', 'Collapsed room', 'Spider nest'],
    spare: ['Burial chamber'], secret: ['Sealed tomb', 'Grave goods'] },
  temple: { entry: 'Forecourt', deep: 'Statue room', hall: ['Hall of pillars'], goal: ['Sanctum', 'Inner sanctum', "Oracle's seat", 'Ritual chamber', 'Idol room'], floor: 'marble',
    rooms: ['Side chapel', 'Vestry', "Priests' cells", 'Cleansing pool', 'Offering room', 'Scriptorium', 'Relic room', 'Sacrifice room', 'Dormitory', 'Kitchen', 'Storeroom', 'Statue room', 'Idol room', 'Urn room', 'Collapsed room'],
    spare: ['Side chapel', 'Storeroom'], secret: ['Relic vault', 'Sealed tomb'] },
  mine: { entry: 'Lamp room', hall: ['Main gallery'], goal: ['Deep vein', 'Breakthrough', 'Drowned face', 'Lair', 'Deep vein'], floor: 'earth',
    built: ['Tool store', 'Powder store', "Miners' rest", 'Pony stalls', 'Pump room', 'Storeroom'],
    rooms: ['Ore face', 'Old stope', 'Flooded working', 'Crystal pocket', 'Sorting floor', 'Collapsed face'], spare: ['Ore face', 'Old stope'], secret: ['Walled-off working', "Smugglers' cache"] },
  sewer: { hall: ['Cistern'], basin: 'Junction', goal: ['Nest', "Thieves' den", 'Lair', 'Ritual chamber', 'Nest'], floor: 'brick',
    rooms: ["Workmen's store", 'Pump room', 'Settling tank', 'Rat nest', "Smugglers' store", 'Overflow', 'Valve room', 'Sump', "Hermit's room", 'Bone pit', 'Fungus room', 'Collapsed room', 'Guard room'],
    spare: ['Overflow', 'Storeroom'], secret: ["Thieves' vault", 'Hidden shrine'] },
  caves: { entry: 'Cave mouth', hall: ['Great cavern'], goal: ['Lair', 'Underground lake', 'Nest', 'Breakthrough', 'Lair'], floor: 'cavern',
    rooms: ['Dripping cave', 'Underground lake', 'Mushroom cave', 'Bat roost', 'Bone den', 'Crystal cave', 'Campsite', 'Painted cave', 'Boulder cave', 'Burial cave', 'Web cave', 'Still pool'],
    spare: ['Dripping cave', 'Boulder cave'], secret: ['Hidden grotto'] },
  prison: { entry: 'Gate room', deep: 'Guard room', hall: ['Guard hall'], goal: ["Warden's office", 'Deepest cell', 'Interrogation room', 'Bone pit', 'Deepest cell'], floor: 'flags',
    rooms: ['Guard room', 'Interrogation room', 'Armory', 'Barracks', 'Kitchen', 'Mess hall', 'Property store', 'Infirmary', 'Chapel', 'Solitary', 'Well room', 'Storeroom', 'Collapsed room'],
    spare: ['Storeroom', 'Solitary'], secret: ['Escape tunnel', 'Forgotten cell'] },
};

/** A room that is a cell has a barred door; tombs have stone ones. */
export const doorOf = (style, a, b) => (/Cell|Solitary|Prisoners/.test(`${a}|${b}`) ? 'bars' : THEMES[style]?.doors === 'stone' ? 'stone' : 'wood');

// ---------- recipes ----------

/** Loose things on the floor: they never block a way through. */
const litter = (k, kind, n, more = {}) => { for (let j = 0; j < n; j++) k.mid(kind, { at: [k.rng(), k.rng()], soft: true, ...more }); };
const corners = (k, kind, n) => k.wall(kind, { n, prefer: 'corner', soft: true });
/** Two rows of pillars down the room's length. */
const colonnade = (k, kind = 'pillar') => {
  const low = Math.min(k.w, k.h);
  if (low < 5 || Math.max(k.w, k.h) < 5) return;
  const inset = low >= 9 ? 2 : 1, len = k.wide ? k.w : k.h, n = Math.max(2, Math.floor((len - 1) / 3)), { x0, y0, x1, y1 } = k.room;
  for (let j = 0; j < n; j++) {
    const t = Math.round((j + 0.5) * len / n - 0.5);
    for (const side of [0, 1]) k.put(kind, k.wide ? x0 + t : side ? x1 - inset : x0 + inset, k.wide ? (side ? y1 - inset : y0 + inset) : y0 + t, 0);
  }
};
const carpet = (k, tone = 0) => { const len = (k.wide ? k.w : k.h) - 1; if (len >= 4) k.mid('rug', { w: k.wide ? len : 1, d: k.wide ? 1 : len, flat: true, tone }); };

export const RECIPES = {
  bare() {},
  entrance(k) { k.wall('brazier', { n: 2, prefer: 'corner' }); if (k.area >= 20) k.wall('statue', { n: 2, prefer: 'middle' }); if (k.area >= 30) colonnade(k); },
  guards(k) {
    k.wall('rack', { n: size(k, 16, 1, 3), prefer: 'far' });
    k.mid('cardtable', { seats: 'nesw' }) || k.mid('worktable', { w: 2, d: 1 });
    k.wall('chest', { prefer: 'corner' }); k.wall('barrel', { prefer: 'corner' }); if (k.area >= 20) k.wall('bench', { w: 2 });
  },
  barracks(k) { k.line(k.area >= 30 ? 'bunk' : 'pallet', { w: 1, d: 2, gap: 1, n: size(k, 6, 2, 14) }); k.wall('chest', { n: size(k, 16, 1, 4) }); k.wall('rack', {}); if (k.area >= 40) k.mid('longtable', { w: 3, d: 1, seats: 'ns' }); },
  armory(k) { k.line('rack', { gap: 1, n: size(k, 5, 2, 8) }); k.wall('chest', { n: 1 }); k.wall('crate', { n: 1, prefer: 'corner' }); if (k.area >= 16) k.mid('worktable', { w: 2, d: 1 }); if (k.area >= 25) k.mid('dummy', { at: [0.2, 0.8] }); },
  kitchen(k) { k.wall('hearth', { w: 2, prefer: 'middle' }); k.mid('worktable', { w: 2, d: 1 }); k.mid('cauldron', { at: [0.25, 0.4] }); k.run('worktop', 3); k.wall('barrel', { n: 2, prefer: 'corner' }); k.wall('sack', { n: 1 }); k.wall('shelf', { w: 2 }); },
  stores(k) { if (k.area >= 20) k.wall('crates', { w: 2, d: 2, n: size(k, 22, 1, 2), prefer: 'corner' }); k.wall('barrel', { n: size(k, 9, 1, 5), prefer: 'corner' }); k.wall('crate', { n: size(k, 8, 1, 5) }); k.wall('sack', { n: size(k, 12, 1, 3) }); k.wall('shelf', { w: 2 }); },
  shrine(k) {
    const rot = front(k);
    k.wall('altar', { w: 2, rots: [rot], prefer: 'middle' }).length || k.wall('altar', { w: 2, prefer: 'middle far' });
    k.wall('candles', { n: 2, rots: [rot], soft: true });
    if (k.area >= 24) facing(k, rot, 'bench', 3, { most: 3 });
    k.wall('brazier', { n: 2, prefer: 'corner' });
  },
  chapel(k) { k.wall('altar', { w: 2, prefer: 'middle far' }).length || k.wall('statue', { prefer: 'middle far' }); k.wall('candles', { n: 2, prefer: 'corner', soft: true }); if (k.area >= 20) k.mid('rug', { w: 2, d: 2, flat: true, tone: 0 }); },
  training(k) { k.mid('dummy', { at: [0.25, 0.3] }); k.mid('dummy', { at: [0.75, 0.3] }); k.mid('dummy', { at: [0.5, 0.75] }); k.wall('rack', { n: size(k, 18, 1, 4) }); k.wall('bench', { w: 2, n: 2 }); },
  library(k) { k.wall('bookcase', { w: 2, n: size(k, 7, 2, 9) }); k.mid('worktable', { w: 2, d: 1 }); k.wall('candles', { soft: true, prefer: 'corner' }); if (k.area >= 30) k.mid('lectern', { at: [0.5, 0.25] }); },
  study(k) { k.mid('desk', { w: 2, d: 2 }) || k.wall('writingdesk', { w: 2 }); k.wall('bookcase', { w: 2, n: size(k, 10, 1, 4) }); k.wall('chest', { prefer: 'corner' }); k.wall('safe', { prefer: 'corner' }); k.rug(1, 0.5); },
  workshop(k) { k.run('workbench', 3); k.wall('toolrack', { n: size(k, 14, 1, 3) }); if (k.area >= 20) { k.wall('forge', { w: 2, d: 2, prefer: 'corner' }); k.mid('anvil'); } k.wall('barrel', { prefer: 'corner' }); k.wall('crate', { n: 2 }); },
  cell(k) { k.wall('pallet', { w: 1, d: 2, prefer: 'corner far', n: size(k, 9, 1, 3) }); k.wall('bucket', { prefer: 'corner', soft: true }); k.wall('chains', { n: size(k, 8, 1, 3), prefer: 'far', soft: true }); },
  oubliette(k) { k.mid(k.area >= 9 ? 'pit' : 'chains', { flat: k.area >= 9 }); k.wall('chains', { n: 2, prefer: 'far', soft: true }); litter(k, 'skeleton', 1); },
  well(k) { k.mid('well'); k.wall('bucket', { n: 2, soft: true }); k.wall('trough', { w: 2 }); k.wall('barrel', { prefer: 'corner' }); },
  trophies(k) { k.rows('case', { w: 2, d: 1, gx: 2, gy: 2, pad: 2, rot: k.wide ? 0 : 1, n: 6 }); k.wall('statue', { n: size(k, 20, 1, 4), prefer: 'corner' }); k.wall('chest', {}); },
  quarters(k) { k.wall('bed', { w: 1, d: 2, prefer: 'corner far' }); k.wall('chest', { prefer: 'corner' }); k.wall('writingdesk', { w: 2, prefer: 'middle' }); k.wall('rack', {}); k.rug(0, 0.5); if (k.area >= 20) k.wall('wardrobe', { w: 2 }); if (k.area >= 30) { k.wall('hearth', { w: 2, prefer: 'middle' }); k.mid('roundtable', { seats: 'ns' }); } },
  feast(k) { const long = Math.min(5, (k.wide ? k.w : k.h) - 4); if (long >= 2) k.rows('longtable', { w: long, d: 1, rot: k.wide ? 0 : 1, gx: 2, gy: 2, pad: 2, seats: 'ns', n: 6 }); k.wall('hearth', { w: 2, prefer: 'middle' }); k.wall('barrel', { n: 3, prefer: 'corner' }); if (k.area >= 70) k.wall('brazier', { n: 4, prefer: 'corner' }); },
  pillars(k) { carpet(k, 0); colonnade(k); k.wall('brazier', { n: size(k, 26, 2, 6) }); k.wall('statue', { n: size(k, 45, 0, 4), prefer: 'corner' }); },
  throne(k) { carpet(k, 0); k.wall('throne', { prefer: 'middle far' }); colonnade(k); k.wall('brazier', { n: size(k, 20, 2, 6) }); k.wall('chest', { prefer: 'far corner' }); },
  treasury(k) { k.wall('chest', { n: size(k, 5, 2, 7) }); k.mid('hoard', { soft: true }); k.wall('urn', { n: size(k, 9, 1, 4), prefer: 'corner' }); if (k.area >= 12) k.wall('case', { w: 2 }); },
  statues(k) { k.line('statue', { gap: 2, n: size(k, 7, 2, 10) }); k.wall('brazier', { n: 2, prefer: 'corner' }); },
  laboratory(k) { k.run('labbench', 4); k.mid('worktable', { w: 2, d: 1 }); k.wall('shelf', { w: 2, n: size(k, 16, 1, 3) }); k.mid('cauldron', { at: [0.7, 0.7] }); k.wall('bookcase', { w: 2 }); if (k.area >= 25) k.mid('circle', { w: 3, d: 3, flat: true, at: [0.3, 0.6] }); },

  spiders(k) { corners(k, 'web', 8); litter(k, 'web', size(k, 9, 2, 8)); litter(k, 'eggs', size(k, 16, 1, 5)); litter(k, 'skeleton', size(k, 24, 1, 3)); },
  bonepit(k) { if (k.area >= 12) k.mid('pit', { w: Math.min(3, k.w - 2), d: Math.min(3, k.h - 2), flat: true }); litter(k, 'bonepile', size(k, 7, 2, 9)); litter(k, 'skeleton', size(k, 14, 1, 5)); },
  fungus(k) { litter(k, 'mushrooms', size(k, 4, 3, 16)); litter(k, 'log', size(k, 30, 0, 2)); },
  rubble(k) { litter(k, 'rubble', size(k, 5, 3, 16)); k.wall('boulders', { w: 2, d: 2, n: size(k, 24, 1, 3), prefer: 'corner', soft: true }); if (k.rng.chance(0.5)) litter(k, 'skeleton', 1); },
  den(k) { k.wall('nest', { w: 2, d: 2, n: size(k, 24, 1, 2), prefer: 'corner far', soft: true }); litter(k, 'bonepile', size(k, 10, 2, 6)); if (!k.room.raw) k.wall('trough', { w: 2 }); },
  nest(k) { k.mid('nest', { w: Math.min(3, k.w), d: Math.min(3, k.h), soft: true }); litter(k, 'eggs', size(k, 12, 1, 6)); litter(k, 'bonepile', size(k, 9, 2, 6)); litter(k, 'skeleton', 1); },
  rats(k) { k.wall('nest', { w: 2, d: 2, prefer: 'corner', soft: true }); litter(k, 'bonepile', 2); litter(k, 'sack', 2); litter(k, 'rubble', 2); },
  lair(k) { k.mid('nest', { w: Math.min(3, k.w), d: Math.min(3, k.h), at: [0.5, 0.35], soft: true }); litter(k, 'hoard', size(k, 24, 1, 4)); litter(k, 'bonepile', size(k, 10, 2, 8)); litter(k, 'skeleton', size(k, 24, 1, 3)); },

  mourning(k) { carpet(k, 1); colonnade(k); k.wall('statue', { n: size(k, 24, 0, 6) }); k.wall('candles', { n: size(k, 18, 2, 6), soft: true }); k.wall('bench', { w: 2, n: size(k, 28, 0, 4) }); },
  royaltomb(k) {
    k.mid('tomb', { w: Math.min(k.w, k.h) >= 6 ? 2 : 1, d: Math.min(k.w, k.h) >= 6 ? 3 : 2, rot: k.wide ? 1 : 0 });
    k.wall('statue', { n: size(k, 16, 2, 6) }); k.wall('urn', { n: size(k, 12, 2, 6), prefer: 'corner' }); k.wall('chest', { n: size(k, 30, 1, 2), prefer: 'far' }); k.wall('candles', { n: 2, soft: true });
  },
  tombs(k) { k.rows('tomb', { w: 1, d: 2, rot: k.wide ? 0 : 1, gx: 1, gy: 1, pad: 1, n: 12 }).length || k.wall('coffin', { w: 1, d: 2, n: size(k, 6, 1, 4) }); k.wall('urn', { n: size(k, 14, 1, 4), prefer: 'corner' }); k.wall('candles', { soft: true }); },
  sealed(k) { k.wall('coffin', { w: 1, d: 2, n: 2, prefer: 'far' }); k.wall('chest', { prefer: 'corner' }); litter(k, 'skeleton', 1); },
  ossuary(k) { k.line('bones', { n: 40, soft: true, rots: [0, 1, 2, 3] }); litter(k, 'bonepile', size(k, 9, 1, 5)); if (k.area >= 25) k.mid('altar', { w: 2 }); },
  embalming(k) { k.mid('slab', { w: 1, d: 2 }); k.wall('shelf', { w: 2, n: 2 }); k.wall('urn', { n: 3 }); k.wall('washtub', { prefer: 'corner' }); k.wall('bucket', { soft: true }); if (k.area >= 25) k.mid('slab', { w: 1, d: 2, at: [0.2, 0.5] }); },
  offerings(k) { k.mid('altar', { w: 2 }); k.wall('urn', { n: size(k, 7, 2, 6) }); k.wall('candles', { n: 2, soft: true }); k.wall('chest', { prefer: 'corner' }); },
  urns(k) { k.line('urn', { n: size(k, 3, 3, 20), rots: [0, 1, 2, 3] }); if (k.area >= 16) k.mid('statue'); },

  forecourt(k) { k.wall('statue', { n: size(k, 14, 2, 6), prefer: 'middle' }); if (k.area >= 25) k.mid('font'); k.wall('brazier', { n: 4, prefer: 'corner' }); },
  sanctum(k) { k.mid('circle', { w: 3, d: 3, flat: true }); k.wall('idol', { prefer: 'middle far' }); k.mid('altar', { w: 2, rot: front(k) === 1 ? 1 : 3 }); k.wall('brazier', { n: size(k, 16, 2, 6) }); k.wall('candles', { n: 4, soft: true }); },
  idol(k) { k.mid('idol', { w: Math.min(k.w, k.h) >= 6 ? 2 : 1, d: Math.min(k.w, k.h) >= 6 ? 2 : 1 }); k.wall('candles', { n: size(k, 10, 2, 8), soft: true }); k.wall('urn', { n: 2, prefer: 'corner' }); },
  ritual(k) { const s = Math.min(5, k.w - 1, k.h - 1); k.mid('circle', { w: s, d: s, flat: true }); k.mid('altar', { w: 2 }); k.wall('candles', { n: size(k, 9, 3, 10), soft: true }); k.wall('brazier', { n: 4, prefer: 'corner' }); k.wall('bookcase', { w: 2 }); },
  sacrifice(k) { k.mid('altar', { w: 2 }); k.mid('circle', { w: 3, d: 3, flat: true }); k.wall('brazier', { n: 2, prefer: 'corner' }); k.wall('chains', { n: 2, soft: true }); k.wall('cage', { n: size(k, 18, 1, 3), prefer: 'corner' }); litter(k, 'bonepile', 1); },
  vestry(k) { k.wall('wardrobe', { w: 2, n: size(k, 16, 1, 2) }); k.wall('coatrail', { w: 2 }); k.wall('chest', { prefer: 'corner' }); k.mid('worktable', { w: 2, d: 1 }); },
  poolside(k) { k.wall('bench', { w: 2, n: size(k, 18, 1, 4) }); k.wall('statue', { n: 2, prefer: 'corner' }); k.wall('urn', { n: 2 }); },

  minestore(k) { k.wall('minecart', { n: 1, prefer: 'near' }); k.wall('toolrack', { n: 2 }); k.wall('crate', { n: 2, prefer: 'corner' }); k.wall('lamp', { soft: true }); },
  ore(k) { k.line('ore', { n: size(k, 5, 2, 9), rots: [0, 1, 2, 3], gap: 1, soft: true }); if (k.area >= 12) k.mid('minecart', { at: [k.rng(), k.rng()] }); litter(k, 'rubble', size(k, 10, 1, 5)); },
  richore(k) { k.line('ore', { n: size(k, 3, 4, 20), rots: [0, 1, 2, 3], soft: true }); litter(k, 'crystals', size(k, 14, 1, 4)); k.mid('minecart', { at: [k.rng(), k.rng()] }); litter(k, 'rubble', 3); },
  tools(k) { k.wall('toolrack', { n: size(k, 5, 2, 5) }); k.wall('ladder', { soft: true }); k.wall('ropes', { soft: true }); k.wall('crate', { n: 2, prefer: 'corner' }); k.wall('lamp', { soft: true }); k.run('workbench', 2); },
  powder(k) { k.line('barrel', { n: size(k, 3, 3, 9), rots: [0, 1, 2, 3] }); k.wall('crate', { n: 1, prefer: 'corner' }); },
  rest(k) { k.mid('longtable', { w: 2, d: 1, seats: 'ns' }); k.wall('bench', { w: 2 }); k.wall('stove', { prefer: 'corner' }); k.wall('coats', {}); k.wall('lamp', { soft: true }); k.wall('barrel', { prefer: 'corner' }); },
  stalls(k) { k.line('stall', { w: 2, d: 2, n: 3, rots: [k.wide ? 0 : 3] }); k.wall('hay', { n: 2, prefer: 'corner' }); k.wall('trough', { w: 2 }); },
  pump(k) { k.wall('machine', { w: 2, n: size(k, 14, 1, 3), prefer: 'middle' }); k.wall('valve', { n: size(k, 9, 1, 4), soft: true }); k.wall('toolrack', {}); if (k.area >= 25) k.mid('boiler', { w: 2, d: 2 }); },
  crystals(k) { litter(k, 'crystals', size(k, 5, 3, 14)); },
  sorting(k) { k.rows('worktable', { w: 2, d: 1, gx: 2, gy: 1, pad: 1, n: 4 }); k.wall('minecart', { n: 2 }); k.wall('crate', { n: 2, prefer: 'corner' }); litter(k, 'rubble', 2); },
  sealedmine(k) { litter(k, 'skeleton', 2); k.line('ore', { n: 3, rots: [0, 1, 2, 3], soft: true }); k.wall('toolrack', {}); litter(k, 'rubble', 2); },

  hideout(k) { k.mid('roundtable', { seats: 'nesw' }); k.wall('pallet', { w: 1, d: 2, n: size(k, 14, 1, 4), prefer: 'corner' }); k.wall('chest', { n: 2 }); k.wall('crates', { w: 2, d: 2, prefer: 'corner' }); k.wall('rack', {}); k.wall('lamp', { soft: true }); },
  hermit(k) { k.wall('pallet', { w: 1, d: 2, prefer: 'corner' }); k.mid('campfire'); k.wall('shelf', { w: 2 }); k.wall('sack', { n: 2, soft: true }); k.wall('bucket', { soft: true }); },

  guano(k) { litter(k, 'guano', size(k, 6, 2, 8)); litter(k, 'bonepile', 1); },
  camp(k) { k.mid('campfire'); for (const [x, y, rot] of [[0.2, 0.5, 1], [0.8, 0.5, 3], [0.5, 0.15, 0]]) k.mid('bedroll', { w: 1, d: 2, rot, at: [x, y], within: 5 }); k.wall('sack', { n: 2, soft: true }); k.wall('crate', { n: 1 }); },
  firepit(k) { k.mid('campfire'); k.wall('painting', { n: size(k, 10, 2, 5), soft: true }); litter(k, 'bonepile', 1); },
  cairns(k) { litter(k, 'cairn', size(k, 8, 2, 6)); litter(k, 'skeleton', size(k, 16, 1, 3)); k.wall('candles', { soft: true }); },

  watch(k) { k.mid('desk', { w: 2, d: 2 }); k.mid('brazier', { at: [0.2, 0.2] }); k.mid('brazier', { at: [0.8, 0.8] }); k.wall('rack', { n: 2 }); if (k.area >= 90) colonnade(k); },
  torture(k) { k.mid('rackbed', { w: 1, d: 3 }) || k.mid('stocks'); k.wall('maiden', { prefer: 'corner' }); k.wall('chains', { n: 3, soft: true }); k.wall('brazier', { prefer: 'corner' }); if (k.area >= 16) k.mid('cage', { at: [0.2, 0.8] }); k.wall('toolrack', {}); if (k.area >= 25) k.mid('stocks', { at: [0.8, 0.3] }); },
  infirmary(k) { k.line('pallet', { w: 1, d: 2, gap: 1, n: size(k, 8, 2, 8) }); k.wall('cabinet', { n: 1 }); k.wall('washstand', {}); k.mid('worktable', { w: 2, d: 1 }); },
  escape(k) { litter(k, 'rubble', 2); k.wall('ladder', { soft: true }); litter(k, 'bucket', 1); },
};

/** Furniture for every chamber of a floor. In an old dungeon some of it has
 *  gone; in a ruin, half of it. */
export function furnishDelve(f, { p, rngFor }) {
  const { cols, rows, grid, owner, rooms } = f, links = [];
  // a way in with no door still needs its doorstep kept clear
  for (let i = 0; i < grid.length; i++) {
    if (!open(grid[i]) || grid[i] === DOOR) continue;
    const x = i % cols, mine = owner[i];
    if ([x ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols].some((j) => j >= 0 && j < grid.length && owner[j] >= 0 && owner[j] !== mine)) links.push({ open: true, cells: [i] });
  }
  const pieces = furnishFloor({ cols, rows, grid: kitGrid(grid), owner, rooms, links, stairs: f.stairs, spec: { under: true } }, {
    type: {}, p: { modern: false }, rngFor, recipeFor: (room) => (room.passage ? null : RECIPES[CHAMBERS[room.role]?.[0]]),
  });
  const gone = p.state === 'ruin' ? 0.45 : p.state === 'old' ? 0.2 : 0;
  const LASTING = new Set(['tomb', 'pillar', 'statue', 'altar', 'idol', 'throne', 'well', 'font', 'circle', 'pit', 'ore', 'crystals', 'web', 'webbing', 'eggs', 'nest', 'rubble', 'boulders', 'bonepile', 'skeleton', 'mushrooms', 'bones', 'hoard', 'cairn', 'painting', 'campfire', 'bedroll', 'guano', 'coffin']);
  // a web hangs in its corner; one out in the open is a sheet of its own
  const rock = (x, y) => x < 0 || y < 0 || x >= cols || y >= rows || grid[y * cols + x] === SOLID;
  for (const q of pieces) if (q.kind === 'web') { const rot = webCorner(STEP.map(([dx, dy]) => rock(q.x + dx, q.y + dy))); if (rot < 0) q.kind = 'webbing'; q.rot = Math.max(0, rot); q.wall = false; }
  return gone ? pieces.filter((q) => LASTING.has(q.kind) || hash(q.x, q.y, 41) > gone) : pieces;
}
/** Which corner two walls make, as quarter turns from the north-west; -1 for none. */
const webCorner = ([n, e, s, w]) => (n && w ? 0 : n && e ? 1 : s && e ? 2 : s && w ? 3 : -1);

// ---------- everything else ----------

/** Webs, rubble, torches, timbers, stalagmites, niches: what a dungeon gathers
 *  over the years, decided cell by cell. */
export function dressDelve(f, { p, seed, furniture }) {
  const { cols, rows, grid, owner, raw, rooms } = f, out = [];
  const salt = [...seed].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) & 0xffff, 7);
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? SOLID : grid[y * cols + x]);
  const roll = (x, y, k) => hash(x + salt, y + salt * 3, k);
  const taken = new Uint8Array(cols * rows);
  for (const q of furniture) {
    if (q.flat) continue;
    const [w, h] = q.rot % 2 ? [q.d, q.w] : [q.w, q.d];
    for (let y = q.y; y < q.y + h; y++) for (let x = q.x; x < q.x + w; x++) taken[y * cols + x] = 1;
  }
  for (const s of f.stairs) for (const i of s.cells) taken[i] = 1;
  const natural = p.style === 'caves', mine = p.style === 'mine', kept = p.state === 'kept', ruin = p.state === 'ruin';
  const add = (kind, x, y, more = {}) => { out.push({ kind, x, y, w: 1, d: 1, rot: 0, ...more }); taken[y * cols + x] = 1; };
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = y * cols + x, v = grid[i];
    if (v !== FLOOR || taken[i] || f.surface.get(i)) continue;
    const walls = [0, 1, 2, 3].filter((d) => at(x + STEP[d][0], y + STEP[d][1]) === SOLID), room = owner[i] >= 0 ? rooms[owner[i]] : null, hall = !room || room.passage;
    const doorstep = STEP.some(([dx, dy]) => { const n = at(x + dx, y + dy); return n === DOOR || n === SECRET; });
    // niches along the walls of a catacomb's galleries
    if (room?.niches) for (const d of [0, 2]) if (walls.includes(d) && roll(x, y, 60 + d) < 0.62 && at(x + STEP[d][0] - 1, y + STEP[d][1]) === SOLID && at(x + STEP[d][0] + 1, y + STEP[d][1]) === SOLID && at(x, y + STEP[d][1] * 2) === SOLID) {
      out.push({ kind: 'niche', x: x + STEP[d][0], y: y + STEP[d][1], w: 1, d: 1, rot: d, inwall: true, by: i });
    }
    // timbers across a mine's tunnels
    if (mine && hall && raw[i] && !doorstep) {
      const flat = !walls.includes(1) && !walls.includes(3), upright = !walls.includes(0) && !walls.includes(2);
      if (walls.includes(0) && walls.includes(2) && flat && (x + salt) % 4 === 0) { out.push({ kind: 'timber', x, y, w: 1, d: 1, rot: 1, soft: true }); continue; }
      if (walls.includes(1) && walls.includes(3) && upright && (y + salt) % 4 === 0) { out.push({ kind: 'timber', x, y, w: 1, d: 1, rot: 0, soft: true }); continue; }
      if (walls.length === 1 && walls[0] === 0 && at(x, y + 1) === FLOOR && at(x, y + 2) === SOLID && (x + salt) % 4 === 0) { out.push({ kind: 'timber', x, y, w: 2, d: 1, rot: 1, soft: true }); continue; }
    }
    if (doorstep) continue;
    const r = roll(x, y, 50);
    if (natural || (mine && !hall && raw[i])) { // caves grow their own
      const solo = CHAMBERS[room?.role]?.[0] === 'bare' || !room;
      if (room && walls.length <= 1 && r < (natural ? (solo ? 0.07 : 0.035) : 0.015)) { add('stalagmite', x, y); continue; }
      if (walls.length && r > 0.985) { add('mushrooms', x, y); continue; }
      if (r > 0.965 && r < 0.98) { add('rubble', x, y); continue; }
    }
    if (kept) { // lit and swept
      if (natural && hall) continue;
      if (walls.length && walls.length < 3 && (hall ? (x * 3 + y * 5 + salt) % 9 === 0 : r < 0.09)) { const d = walls[walls.length - 1]; out.push({ kind: 'torch', x, y, w: 1, d: 1, rot: d, wall: true, soft: true }); }
      continue;
    }
    const corner = webCorner([0, 1, 2, 3].map((d) => walls.includes(d)));
    if (corner >= 0 && !natural && room && !room.passage && roll(x, y, 51) < (ruin ? 0.12 : 0.22)) { add('web', x, y, { rot: corner }); continue; }
    if (ruin && r < (hall ? 0.05 : 0.07)) add('rubble', x, y);
    else if (!ruin && r < 0.012) add('rubble', x, y);
    else if (r > 0.993) add('skeleton', x, y, { rot: Math.floor(roll(x, y, 52) * 4) });
    else if (r > 0.985 && p.water !== 'dry') add('mushrooms', x, y);
  }
  return out;
}

/** Things that give light, for exports to virtual tabletops: [squares, color]. */
export const LIGHTS = { torch: [4, 'ffd08a'], brazier: [5, 'ffbf70'], campfire: [5, 'ffb060'], hearth: [4, 'ffb870'], candles: [2, 'ffe2a8'], lamp: [4, 'ffe6b0'], lamppost: [6, 'ffe6b0'], forge: [4, 'ff9d50'], stove: [2, 'ffb070'], crystals: [2, 'a8d8ff'] };
