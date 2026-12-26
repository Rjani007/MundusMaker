// Towns of the 1920s: what a modern town changes when its map says
// `params.years === '1920s'` (read straight from map.params; without the key a
// town is today's, and nothing about it changes). moderntown.js and
// tensorcity.js keep their own streets, water and railway, so a seed is the
// same place in both ages; this file holds the landmarks, names and lots that
// differ. Pure tables: every draw comes from the caller's own streams.

export const YEARS = { '': 'Present day', '1920s': 'The 1920s' };
export const inTwenties = (params) => params?.years === '1920s';
/** What a new map of a 1920s town starts with. */
export const TWENTIES_TOWN = { era: 'modern', years: '1920s', modernTheme: 'atlas' };

// ---------- names ----------
const TREES = ['Oak', 'Maple', 'Cedar', 'Pine', 'Elm', 'Birch', 'Willow', 'Chestnut', 'Hawthorn', 'Laurel', 'Poplar', 'Spruce', 'Sycamore', 'Walnut', 'Linden', 'Alder', 'Beech', 'Hemlock'];
const FAMILIES = ['Abbott', 'Alden', 'Bixby', 'Chandler', 'Crocker', 'Dwight', 'Eaton', 'Fiske', 'Goodwin', 'Hathaway', 'Ingalls', 'Jewett', 'Kimball', 'Lathrop', 'Merrill', 'Noyes', 'Osgood', 'Peabody', 'Quimby', 'Rowley', 'Sewall', 'Thayer', 'Upham', 'Wadsworth'];
const SAINTS = ['Agnes', 'Anne', 'Brendan', 'Columba', 'James', 'Luke', 'Mark', 'Mary', 'Michael', 'Stephen'];
const GIVEN = ['Ada', 'Bessie', 'Clara', 'Ed', 'Flora', 'Gus', 'Ida', 'Lou', 'Mabel', 'Minnie', 'Ned', 'Pearl', 'Walt'];
const STREETS = ['Bridge', 'Centre', 'Chapel', 'Cherry', 'Church', 'Court', 'Federal', 'Garden', 'Grove', 'High', 'Liberty', 'Market', 'Mechanic', 'Mill', 'Orchard', 'Pearl', 'Pleasant', 'Prospect', 'School', 'Spring', 'State', 'Summer', 'Union', 'Washington', 'Winter'];
const ROADS_OUT = ['Old Post Road', 'County Road', 'Quarry Road', 'Turnpike Road', 'Ferry Road', 'Ridge Road', 'Poor Farm Road', 'Station Road'];
const SHORE = ['Front Street', 'Wharf Street', 'Water Street', 'Harbor Street'];
const PAPERS = [['Morning', 'Evening', 'Daily', 'Weekly'], ['Courier', 'Gazette', 'Advertiser', 'Star', 'Register', 'Telegram', 'Ledger', 'Sentinel']];
const STAGES = ['Orpheum', 'Bijou', 'Majestic', 'Strand', 'Rialto', 'Empire', 'Crescent', 'Paragon'];
const MILLS = ['Woolen Mills', 'Shoe Company', 'Brass Works', 'Carriage Works', 'Canning Company', 'Furniture Works', 'Foundry', 'Paper Mill'];
const possessive = (name) => (name.endsWith('s') ? `${name}'` : `${name}'s`);

/** Names a town's landmarks: call the result for each kind in turn. Every kind
 *  is drawn for every town, so names never shift with its size, and no family
 *  puts its name on more than two. */
export function landmarkNamer(rng, size) {
  const count = new Map();
  const r = { chance: rng.chance, pick: (list) => {
    for (let k = 0; ; k++) {
      const one = rng.pick(list);
      if (list !== FAMILIES || (count.get(one) || 0) < 2 || k > 30) { if (list === FAMILIES) count.set(one, (count.get(one) || 0) + 1); return one; }
    }
  } };
  return (kind) => LANDMARK_NAMES[kind](r, size);
}
const LANDMARK_NAMES = {
  cityhall: (r, size) => (size >= 4 ? 'City Hall' : 'Town Hall'),
  courthouse: () => 'County Courthouse',
  police: (r, size) => (size >= 4 ? 'Police Headquarters' : 'Police Station'),
  bank: (r) => (r.chance(0.3) ? `${r.pick(FAMILIES)} Trust Company` : r.pick(['First National Bank', 'Merchants Bank', 'Farmers Savings Bank'])),
  store: (r) => `${possessive(r.pick(FAMILIES))} General Store`,
  newspaper: (r) => `The ${r.pick(PAPERS[0])} ${r.pick(PAPERS[1])}`,
  hotel: (r) => r.pick([() => `The ${r.pick(FAMILIES)} House`, () => `Hotel ${r.pick(FAMILIES)}`, () => 'The Commercial Hotel'])(),
  theater: (r) => `${r.pick(STAGES)} Theatre`,
  library: (r) => (r.chance(0.4) ? 'Public Library' : `${r.pick(FAMILIES)} Memorial Library`),
  museum: (r) => (r.chance(0.35) ? `${r.pick(FAMILIES)} Museum` : r.pick(['Historical Society', 'Museum of Natural History'])),
  station: (r, size) => (size >= 4 ? 'Union Station' : 'Railroad Depot'),
  church: (r) => `First ${r.pick(['Congregational', 'Baptist', 'Methodist', 'Presbyterian'])} Church`,
  parish: (r) => (r.chance(0.2) ? 'Trinity Church' : `St. ${possessive(r.pick(SAINTS))} Church`),
  undertaker: (r) => `${r.pick(FAMILIES)} & Son, Undertakers`,
  boarding: (r) => `Mrs. ${possessive(r.pick(FAMILIES))} Boarding House`,
  diner: (r) => r.pick(['Busy Bee Lunch', 'Union Café', `${possessive(r.pick(GIVEN))} Lunch Room`]),
  school: (r, size) => (size >= 3 ? 'Central High School' : `${r.pick(TREES)} Street School`),
  college: (r) => `${r.pick(FAMILIES)} College`,
  hospital: (r) => r.pick([() => 'City Hospital', () => `${r.pick(FAMILIES)} Infirmary`, () => `St. ${possessive(r.pick(SAINTS))} Hospital`])(),
  gas: (r) => (r.chance(0.5) ? `${r.pick(FAMILIES)} Bros. Garage` : `${possessive(r.pick(FAMILIES))} Filling Station`),
  mill: (r) => `${r.pick(FAMILIES)} ${r.pick(MILLS)}`,
  warehouse: (r) => (r.chance(0.4) ? `${r.pick(FAMILIES)} & Co. Warehouse` : r.pick(['Union Ice House', 'Freight House'])),
  marina: (r) => (r.chance(0.4) ? `${possessive(r.pick(FAMILIES))} Wharf` : r.pick(['Town Wharf', 'Long Wharf'])),
  cemetery: (r) => (r.chance(0.3) ? 'Old Burying Ground' : `${r.pick(TREES)} Hill Cemetery`),
  asylum: (r) => (r.chance(0.5) ? `${r.pick(TREES)} Hill Sanatorium` : 'State Asylum'),
  farm: (r) => `The Old ${r.pick(FAMILIES)} Farm`,
};

/**
 * What stands in a 1920s town, most important first: [kind, smallest and
 * largest town size, district use, frontage, depth, where]. In `where`, `e` is
 * how far out it may stand (0 the middle, 1 the edge of the streets), `want`
 * the best distance, `near` something it keeps close to instead, `roads` the
 * streets it needs, and `ground` the land that must come with it.
 */
export const OLD_LANDMARKS = [
  ['cityhall', 1, 5, 'civic', 28, 22, { e: [0, 0.55], want: 0 }],
  ['station', 1, 5, 'civic', 34, 13, null],
  ['courthouse', 3, 5, 'civic', 28, 24, { e: [0, 0.7], want: 0.22 }],
  ['bank', 2, 5, 'downtown', 16, 18, { e: [0, 0.5], want: 0.1 }],
  ['store', 1, 2, 'downtown', 16, 16, { e: [0, 0.6], want: 0.15 }],
  ['police', 2, 5, 'civic', 22, 18, { e: [0, 0.8], want: 0.34 }],
  ['newspaper', 2, 5, 'downtown', 18, 18, { e: [0, 0.6], want: 0.27 }],
  ['hotel', 2, 5, 'downtown', 26, 20, { e: [0, 0.8], near: 'station', want: 0.4 }],
  ['theater', 3, 5, 'downtown', 18, 28, { e: [0, 0.6], want: 0.36 }],
  ['library', 2, 5, 'civic', 24, 20, { e: [0.2, 0.9], want: 0.52 }],
  ['museum', 4, 5, 'civic', 30, 24, { e: [0.2, 1], want: 0.62 }],
  ['church', 1, 5, 'residential', 17, 27, { e: [0.25, 1.1], want: 0.55 }],
  ['parish', 3, 5, 'residential', 17, 27, { e: [0.4, 1.2], want: 0.85 }],
  ['school', 1, 5, 'residential', 34, 20, { e: [0.5, 1.5], want: 0.95 }],
  ['hospital', 3, 5, 'residential', 40, 26, { e: [0.5, 1.5], want: 1 }],
  ['college', 4, 5, 'civic', 44, 26, { e: [0.7, 1.7], want: 1.1 }],
  ['boarding', 1, 5, 'residential', 15, 13, { e: [0.4, 1.2], want: 0.72 }],
  ['undertaker', 2, 5, 'residential', 15, 15, { e: [0.3, 1.1], want: 0.6 }],
  ['diner', 2, 5, 'downtown', 11, 15, { e: [0.1, 0.8], want: 0.45 }],
  ['gas', 1, 5, 'suburban', 18, 14, { e: [0.6, 2], want: 1, roads: ['arterial'] }],
  ['mill', 2, 5, 'industrial', 58, 28, { e: [0.4, 2.6], near: 'rail' }],
  ['warehouse', 3, 5, 'industrial', 42, 22, { e: [0.3, 2.4], near: 'rail' }],
  ['marina', 1, 5, 'waterfront', 18, 14, { e: [0, 3], near: 'water' }],
  ['cemetery', 1, 5, 'suburban', 10, 8, { e: [0.9, 2.6], want: 1.35, ground: [66, 44, 'cemetery'] }],
  ['asylum', 3, 5, 'suburban', 46, 24, { e: [0.8, 4], want: 1.8, ground: [84, 34, 'lawn'] }],
  ['farm', 1, 5, 'suburban', 13, 9, { e: [1.3, 5], want: 1.9, ground: [84, 52, 'crop'], roads: ['arterial', 'collector'] }],
];

// ---------- lots ----------
/** Narrow lots built up to the street, as they were before the motorcar: the
 *  buildings that matter first, then sheds and shopfronts in the gaps. */
export const OLD_LOTS = [{
  downtown: { w: [9, 18], d: [12, 18], set: 0.5, side: 0.5, fill: 0.97 },
  residential: { w: [7, 10], d: [9, 13], set: 2.5, side: 2.5, fill: 0.9 },
  suburban: { w: [8, 11], d: [8, 11], set: 5, side: 8, yard: 7, fill: 0.55 },
  industrial: { w: [18, 40], d: [14, 24], set: 2.5, side: 3.5, fill: 0.72 },
  waterfront: { w: [10, 22], d: [11, 17], set: 1.5, side: 2, fill: 0.8 },
}, {
  downtown: { w: [6, 11], d: [6, 11], set: 0.5, side: 0.5, fill: 0.97 },
  residential: { w: [6, 8], d: [6, 9], set: 2, side: 1.5, fill: 0.55 },
  suburban: { w: [5, 7], d: [5, 6], set: 9, side: 2, fill: 0.03 },
  industrial: { w: [7, 13], d: [7, 11], set: 2, side: 2, fill: 0.5 },
  waterfront: { w: [6, 11], d: [6, 10], set: 1.5, side: 1, fill: 0.6 },
}];

// ---------- streets and districts ----------
const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
/** Hands out street names: call the result for each road in order. */
export function oldStreetNames(rng, size) {
  const left = { inTown: [...STREETS], trees: [...TREES], people: [...FAMILIES], out: [...ROADS_OUT], shore: [...SHORE] }, given = new Map();
  const take = (list) => left[list].splice(rng.int(0, left[list].length - 1), 1)[0];
  const next = {
    main: () => 'Main Street',
    avenue: () => `${take('people') || rng.pick(FAMILIES)} Avenue`,
    // a big city numbers the streets that run one way; a town names them all
    across: (n) => (size >= 4 ? `${ordinal(n)} Street` : `${take('inTown') || take('trees') || rng.pick(FAMILIES)} Street`),
    along: () => `${take('trees') || take('inTown') || rng.pick(FAMILIES)} Street`,
    out: () => take('out') || `${rng.pick(TREES)} Hill Road`,
    shore: () => take('shore') || 'Harbor Road',
  };
  /** `same` marks pieces of one street, which share one name. */
  return (kind, same = null, n = 1) => {
    if (same !== null && given.has(same)) return given.get(same);
    const name = next[kind](n);
    if (same !== null) given.set(same, name);
    return name;
  };
}

export const oldDistrictNames = {
  downtown: () => 'Downtown',
  residential: (r) => r.pick(['Old Town', 'The Hill', 'Church Hill', `${r.pick(FAMILIES)} Park`]),
  suburban: (r) => r.pick([`${r.pick(TREES)} Heights`, `${r.pick(TREES)}hurst`, `The ${r.pick(FAMILIES)} Tract`]),
  industrial: (r) => r.pick(['The Rail Yards', 'The Mill District', 'Tannery Flats', `${r.pick(FAMILIES)} Works`]),
  civic: () => 'Court Square',
  waterfront: (r) => r.pick(['The Docks', 'The Wharves', `${possessive(r.pick(FAMILIES))} Landing`]),
  parkland: (r) => `${r.pick(FAMILIES)} Park`,
};
export const oldParkName = (r, square) => (square ? r.pick(['The Common', 'Court Square', `${r.pick(FAMILIES)} Square`]) : r.pick([`${r.pick(TREES)} Park`, `${r.pick(FAMILIES)} Park`, 'The Fairgrounds']));

/** What the map is called until the GM titles it. */
export const oldTitle = (size) => `Plan of the ${size >= 4 ? 'City' : size > 1 ? 'Town' : 'Village'}`;

/** Storeys: few towns had a tower, and no city many. */
export const OLD_LEVELS = { cityhall: 4, courthouse: 3, police: 2, bank: 3, store: 2, newspaper: 4, hotel: 5, theater: 3, library: 2, museum: 3, station: 2, church: 4, parish: 4, undertaker: 2, boarding: 3, diner: 1, school: 3, college: 3, hospital: 4, gas: 1, mill: 4, warehouse: 3, marina: 1, cemetery: 1, asylum: 3, farm: 2 };

/** What a building is built of, for the old-atlas palette. */
const BUILT_OF = {
  cityhall: 'stone', courthouse: 'stone', bank: 'stone', library: 'stone', museum: 'stone', station: 'brick', church: 'frame', parish: 'stone', cemetery: 'stone', college: 'brick',
  store: 'frame', boarding: 'frame', undertaker: 'frame', farm: 'frame', marina: 'frame', gas: 'iron', diner: 'frame',
};
const BY_USE = {
  downtown: ['brick', 'brick', 'stone'], residential: ['frame', 'frame', 'brick'], suburban: ['frame', 'frame', 'frame'], industrial: ['brick', 'brick', 'iron'],
  waterfront: ['frame', 'brick', 'frame'], civic: ['stone', 'brick', 'stone'],
};
export const builtOf = (b) => (b.landmark ? BUILT_OF[b.landmarkKind] || 'brick' : (BY_USE[b.use] || BY_USE.residential)[b.tone || 0]);
