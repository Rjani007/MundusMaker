// Seeded fantasy name generator. Map kinds draw their auto-labels from here,
// always on a dedicated rng stream (seed + ':names') so a name never costs a
// draw on a generator's main stream. Pure function of the rng: draws happen in
// a fixed order, so the same rng state always yields the same name.

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// syllable pools — roots are assembled, so the space is combinatorial
const ONSETS = ['', 'b', 'br', 'c', 'cr', 'd', 'dr', 'f', 'fr', 'g', 'gl', 'gr', 'h', 'k', 'kr', 'l', 'm', 'n', 'p', 'r', 's', 'sk', 'st', 'sw', 't', 'th', 'tr', 'v', 'w', 'y'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'ae', 'ai', 'ea', 'ie', 'oa', 'ou', 'y'];
const MIDS = ['d', 'l', 'ld', 'm', 'n', 'nd', 'r', 'rd', 'rr', 's', 'st', 'th', 'v'];
const CODAS = ['l', 'ld', 'lm', 'n', 'nd', 'r', 'rn', 'rth', 's', 'sk', 'st', 'th', 'm', 'g', 'k', 'dr', 'lin', 'mar', 'ric', 'wyn'];

function root(rng) {
  // fixed draw order: onset, vowel, second-syllable roll, (mid, vowel), coda
  let s = rng.pick(ONSETS) + rng.pick(VOWELS);
  if (rng.chance(0.42)) s += rng.pick(MIDS) + rng.pick(VOWELS);
  return cap(s + rng.pick(CODAS));
}

/** Join root + suffix, merging a doubled letter at the seam. */
function joined(rng, suffixes) {
  const r = root(rng);
  const suf = rng.pick(suffixes);
  return r.charAt(r.length - 1).toLowerCase() === suf.charAt(0) ? r.slice(0, -1) + suf : r + suf;
}

const SETTLEMENT_SUFFIXES = ['ford', 'haven', 'stead', 'wick', 'mere', 'burgh', 'port', 'vale', 'ton', 'bury', 'holm', 'gate', 'field', 'bridge', 'watch', 'cross'];
const COMPASS = ['North', 'South', 'East', 'West', 'New', 'Old', 'High', 'Low'];

const ADJ = ['Ashen', 'Broken', 'Gilded', 'Sunken', 'Whispering', 'Thorned', 'Frozen', 'Verdant', 'Shattered', 'Silent', 'Amber', 'Iron', 'Misty', 'Shrouded', 'Burning', 'Pale', 'Elder', 'Hollow'];
const TERRAIN_NOUNS = ['Reach', 'Marches', 'Expanse', 'Lowlands', 'Wolds', 'Highlands', 'Moors', 'Fells', 'Barrens', 'Downs', 'Wilds', 'Heath', 'Steppes', 'Hollows'];

const NATION_ENDS = ['ia', 'ea', 'and', 'mark', 'gard', 'heim', 'oria', 'avia', 'enne', 'ath', 'ium', 'ost'];
const NATION_TITLES = ['Kingdom', 'Empire', 'Duchy', 'Grand Duchy', 'Realm', 'Principality', 'Sultanate', 'Republic', 'Confederacy', 'March', 'Palatinate', 'Protectorate'];
const NATION_TRAILERS = ['Dominion', 'Ascendancy', 'Compact', 'Hegemony', 'League', 'Concord', 'Union', 'Covenant', 'Throne', 'Pact', 'Accord', 'Crownlands'];

const TRADES = ['Copper', 'Tanner', 'Fish', 'Silk', 'Salt', 'Iron', 'Wool', 'Spice', 'Silver', 'Candle', 'Rope', 'Mill', 'Glass', 'Cooper'];
const WARD_NOUNS = ['Quarter', 'Ward', 'Row', 'End', 'Yards', 'Court', 'Commons', 'Hill', 'Cross', 'Walk', 'Side', 'Bottom'];
const WARD_FIXED = ['Old Town', 'High Town', 'Low Town', 'New Town', 'The Shambles', 'The Narrows'];

const TAVERN_ADJ = ['Prancing', 'Gilded', 'Drunken', 'Sleeping', 'Laughing', 'Wandering', 'Crooked', 'Salty', 'Rusty', 'Merry', 'Howling', 'Thirsty', 'Golden', 'Weeping', 'Lucky', 'Crimson'];
const BEASTS = ['Pony', 'Griffin', 'Boar', 'Stag', 'Raven', 'Dragon', 'Goose', 'Ox', 'Wyvern', 'Hare', 'Mermaid', 'Lion', 'Eel', 'Badger', 'Rooster', 'Toad'];
const TAVERN_OBJECTS = ['Flagon', 'Kettle', 'Crown', 'Anchor', 'Candle', 'Barrel', 'Lantern', 'Tankard'];

const FEATURES = ['Folly', 'Rest', 'Watch', 'Fall', 'Crossing', 'Barrow', 'Spire', 'Gate', 'Throne', 'Sorrow', 'Leap', 'Cairn', 'Hollow', 'Needle'];

// Person names are explicit pools rather than reusing place-name roots. They
// are intentionally setting-neutral and broad enough for a hurried GM to roll
// several people at the same table without the results feeling related.
const PERSON_GIVEN = [
  'Aderyn', 'Amara', 'Ansel', 'Aric', 'Bela', 'Bran', 'Cassia', 'Corin',
  'Dara', 'Del', 'Eira', 'Elian', 'Esme', 'Fenn', 'Galen', 'Hana', 'Ilya',
  'Iris', 'Jori', 'Kael', 'Kessa', 'Lio', 'Liora', 'Mara', 'Merek', 'Nia',
  'Niko', 'Orla', 'Perrin', 'Ravi', 'Ren', 'Sabine', 'Sable', 'Tamsin',
  'Tarin', 'Una', 'Vesper', 'Wren', 'Yara', 'Zev',
];
const PERSON_FAMILY = [
  'Ashdown', 'Blackreed', 'Brightwater', 'Cask', 'Dawnmere', 'Emberlain',
  'Fairweather', 'Fenwick', 'Grey', 'Hallow', 'Hearth', 'Ironwood', 'Kestrel',
  'Lark', 'Marrow', 'Moss', 'North', 'Oak', 'Pike', 'Quill', 'Reeve', 'Rook',
  'Sable', 'Salt', 'Stone', 'Thorne', 'Vale', 'Vell', 'Ward', 'Wilder',
];

// Real-world people for investigators, modern chronicles and their neighbours:
// [feminine, masculine] given names, then families, broad on purpose so a
// hurried GM never rolls a room full of relatives.
const REAL_PEOPLE = {
  '1920s': {
    given: [
      ['Ada', 'Agnes', 'Alma', 'Beatrice', 'Bessie', 'Clara', 'Cora', 'Daisy', 'Dorothy', 'Edith', 'Eleanor', 'Elsie', 'Esther', 'Ethel', 'Evelyn', 'Fern', 'Flora', 'Florence', 'Gertrude', 'Gladys', 'Harriet', 'Hazel', 'Ida', 'Inez', 'Irene', 'Josephine', 'Lillian', 'Lucille', 'Mabel', 'Mae', 'Martha', 'Maude', 'Mildred', 'Minnie', 'Myrtle', 'Nellie', 'Olive', 'Opal', 'Pearl', 'Rosalie', 'Ruth', 'Stella', 'Sylvia', 'Thelma', 'Vera', 'Viola', 'Wilhelmina', 'Winifred'],
      ['Albert', 'Alfred', 'Ambrose', 'Arthur', 'Bernard', 'Cecil', 'Chester', 'Clarence', 'Cornelius', 'Earl', 'Edgar', 'Edmund', 'Edwin', 'Elmer', 'Ernest', 'Eugene', 'Floyd', 'Francis', 'Frederick', 'Gus', 'Harold', 'Harvey', 'Henry', 'Herbert', 'Homer', 'Horace', 'Howard', 'Hugh', 'Irving', 'Isaac', 'Julius', 'Leon', 'Lester', 'Lloyd', 'Louis', 'Luther', 'Maurice', 'Milton', 'Morris', 'Nathaniel', 'Oscar', 'Otis', 'Otto', 'Percy', 'Ralph', 'Roscoe', 'Rufus', 'Silas', 'Theodore', 'Vernon', 'Virgil', 'Wallace', 'Walter', 'Wilbur'],
    ],
    family: ['Abbott', 'Ames', 'Babcock', 'Barlow', 'Bishop', 'Brennan', 'Calloway', 'Carmichael', 'Chandler', 'Chen', 'Cohen', 'Colby', 'Crane', 'Cullen', 'Davenport', 'DeLuca', 'Dillard', 'Donnelly', 'Doyle', 'Eastman', 'Esposito', 'Fairchild', 'Fitzgerald', 'Flynn', 'Gallagher', 'Goldberg', 'Goodwin', 'Haines', 'Halloran', 'Harrington', 'Hendricks', 'Holloway', 'Jablonski', 'Jefferson', 'Kaplan', 'Keene', 'Kessler', 'Kowalski', 'Lambert', 'Langley', 'Larsen', 'Lindstrom', 'Lombardi', 'Malone', 'McAllister', 'Mercer', 'Monroe', 'Moreau', 'Nakamura', 'Novak', 'O’Brien', 'O’Connell', 'Olsen', 'Osborne', 'Pembroke', 'Pettigrew', 'Prescott', 'Quincy', 'Ramsey', 'Riley', 'Rossi', 'Rothstein', 'Sawyer', 'Schultz', 'Sinclair', 'Sokolov', 'Stanton', 'Sterling', 'Stoddard', 'Sullivan', 'Talbot', 'Thayer', 'Tillman', 'Vandermeer', 'Wainwright', 'Washington', 'Webster', 'Weiss', 'Whitfield', 'Winslow', 'Wong', 'Yates'],
  },
  modern: {
    given: [
      ['Aaliyah', 'Aisha', 'Anika', 'Beth', 'Brianna', 'Chloe', 'Dana', 'Elena', 'Emma', 'Farah', 'Fiona', 'Grace', 'Hannah', 'Imani', 'Jada', 'Jasmine', 'Julia', 'Layla', 'Lucia', 'Maya', 'Mei', 'Nadia', 'Olivia', 'Priya', 'Rachel', 'Rosa', 'Samira', 'Sofia', 'Tessa', 'Valentina', 'Wendy', 'Yasmin', 'Zoe'],
      ['Adam', 'Amir', 'Andre', 'Blake', 'Carlos', 'Daniel', 'Diego', 'Ethan', 'Gabriel', 'Hiro', 'Ian', 'Isaac', 'Jamal', 'Jordan', 'Kai', 'Kevin', 'Leo', 'Marcus', 'Miguel', 'Nate', 'Noah', 'Omar', 'Owen', 'Rafael', 'Ravi', 'Ryan', 'Tariq', 'Theo', 'Tyler', 'Victor', 'Xavier', 'Yusuf'],
    ],
    family: ['Abbasi', 'Adeyemi', 'Ali', 'Alvarez', 'Anderson', 'Bailey', 'Banerjee', 'Brennan', 'Campbell', 'Castillo', 'Chang', 'Clarke', 'Cruz', 'Delgado', 'Dubois', 'Ekwueme', 'Evans', 'Fischer', 'Flores', 'Garza', 'Gupta', 'Haddad', 'Hernandez', 'Hollis', 'Hughes', 'Ivanova', 'Jackson', 'Jansen', 'Kapoor', 'Khan', 'Kim', 'Kowalski', 'Larsen', 'Lee', 'Lindqvist', 'Lopez', 'Martin', 'Mbeki', 'Mercer', 'Morales', 'Murphy', 'Nakamura', 'Nguyen', 'Novak', 'Okafor', 'Ortiz', 'Park', 'Patel', 'Petrov', 'Quinlan', 'Ramirez', 'Reyes', 'Santos', 'Sato', 'Schneider', 'Shah', 'Silva', 'Singh', 'Tanaka', 'Torres', 'Tran', 'Vance', 'Walsh', 'Whitaker', 'Yilmaz', 'Zhang'],
  },
};

/** "Edith Halloran" for an era; `which` 0 keeps to feminine given names, 1 to masculine. */
function realPerson(rng, era, which) {
  const pool = REAL_PEOPLE[era];
  const given = pool.given[which ?? (rng.chance(0.5) ? 1 : 0)];
  return `${rng.pick(given)} ${rng.pick(pool.family)}`;
}

// ---------- names for other things, and for the real world ----------

const TOWN_FIRST = ['Ash', 'Black', 'Briar', 'Cedar', 'Clear', 'Elm', 'Fair', 'Glen', 'Green', 'Hart', 'Hazel', 'Kings', 'Lake', 'Maple', 'Marsh', 'Mill', 'North', 'Oak', 'Pine', 'Red', 'Rock', 'Salt', 'Spring', 'Stone', 'Stock', 'West', 'White', 'Willow', 'Winter'];
const TOWN_SECOND = ['borough', 'bridge', 'brook', 'bury', 'dale', 'field', 'ford', 'ham', 'haven', 'land', 'mont', 'port', 'side', 'ton', 'vale', 'view', 'ville', 'wick', 'wood', 'worth'];
const TOWN_TAIL = ['Falls', 'Point', 'Mills', 'Junction', 'Landing', 'Springs', 'Hollow', 'Corners', 'Heights', 'Harbor', 'Crossing', 'Ridge'];
const TOWN_HEAD = ['New', 'Old', 'East', 'Port', 'Fort', 'Mount', 'South', 'Upper'];
const STREET_WORDS = ['Elm', 'Maple', 'Chestnut', 'Walnut', 'Water', 'Mill', 'Church', 'Market', 'Canal', 'River', 'Hill', 'Orchard', 'Front', 'Union', 'Foundry', 'Garden', 'College', 'Harbor'];
const STREET_KINDS = ['Street', 'Street', 'Street', 'Avenue', 'Avenue', 'Road', 'Lane', 'Court', 'Place'];
const GROUP_ADJ = ['Silent', 'Amber', 'Pale', 'Inner', 'Eastern', 'Hidden', 'Crimson', 'Ninth', 'Patient', 'Drowned', 'Gilded', 'Second'];
const GROUP_NOUN = ['Lantern', 'Gate', 'Star', 'Key', 'Tide', 'Veil', 'Mirror', 'Wheel', 'Orchard', 'Hour', 'Hand', 'Flame'];
const SOCIETIES = ['Society', 'Brotherhood', 'Sisterhood', 'Lodge', 'Circle', 'Fellowship', 'Temple', 'Order'];
const FIRMS = ['Shipping Company', 'Trust', 'Foundry Company', 'Importers', 'Detective Agency', 'Real Estate', 'Canning Company'];
const MODERN_FIRMS = ['Holdings', 'Security', 'Logistics', 'Capital', 'Pharmaceuticals', 'Properties', 'Foundation', 'Media'];
const COINED = ['Vantage', 'Meridian', 'Halcyon', 'Northgate', 'Lumen', 'Arden', 'Corvane', 'Tessel', 'Axiom', 'Brightwell', 'Sable', 'Orison'];
const THINGS = ['Blade', 'Crown', 'Lantern', 'Chalice', 'Mirror', 'Horn', 'Cloak', 'Key', 'Ring', 'Mask', 'Staff', 'Bell', 'Book', 'Shield'];
const KEEPSAKES = ['pocket watch', 'ledger', 'diary', 'cane', 'camera', 'letters', 'photograph', 'signet ring', 'music box', 'revolver', 'medicine bag', 'locket'];
const MODERN_KEEPSAKES = ['laptop', 'phone', 'camera', 'keycard', 'notebook', 'jacket', 'lighter', 'car keys', 'locket', 'hard drive', 'photograph', 'watch'];
const HAPPENINGS = ['Siege', 'Night', 'Burning', 'Feast', 'Fall', 'Crowning', 'Betrayal', 'Winter', 'Wedding', 'Battle'];
const INCIDENTS = ['Disappearance', 'Fire', 'Trial', 'Affair', 'Expedition', 'Murder', 'Séance', 'Robbery', 'Wreck', 'Auction'];
const MODERN_INCIDENTS = ['Disappearance', 'Fire', 'Trial', 'Leak', 'Gala', 'Murder', 'Raid', 'Robbery', 'Blackout', 'Funeral'];
const ERRANDS = ['Errand', 'Bargain', 'Debt', 'Vigil', 'Crossing', 'Reckoning', 'Trade', 'Hunt', 'Promise', 'Ransom'];
const QUEST_OPENERS = ['The Price of', 'The Road to', 'In Search of', 'Behind', 'Under', 'Beyond', 'The Keeper of'];
const SHIP_NOUNS = ['Widow', 'Gull', 'Promise', 'Heron', 'Fortune', 'Lady', 'Tempest', 'Star', 'Maiden', 'Kestrel', 'Pilgrim', 'Tide'];
const BEAST_NOUNS = ['Hound', 'Stalker', 'Serpent', 'Crawler', 'Stag', 'Owl', 'Moth', 'Eel', 'Boar', 'Warden', 'Weaver', 'Hare'];
const SPELL_NOUNS = ['Ward', 'Lance', 'Veil', 'Snare', 'Lament', 'Step', 'Chorus', 'Bargain', 'Shroud', 'Spark', 'Mirror', 'Tether'];

const compound = (rng) => rng.pick(TOWN_FIRST) + rng.pick(TOWN_SECOND);

const TREES = ['Oak', 'Pine', 'Cedar', 'Birch', 'Ash', 'Elm', 'Hemlock', 'Alder', 'Willow', 'Maple'];
const METALS = ['Copper', 'Iron', 'Silver', 'Tin', 'Salt', 'Coal'];
const SAINTS = ['Agnes', 'Brendan', 'Cuthbert', 'Hilda', 'Jude', 'Mary', 'Michael', 'Stephen'];
const PARTS = {
  root: (rng) => root(rng), adj: (rng) => rng.pick(ADJ), town: (rng) => compound(rng), tree: (rng) => rng.pick(TREES), metal: (rng) => rng.pick(METALS),
  saint: (rng) => rng.pick(SAINTS), family: (rng) => rng.pick(REAL_PEOPLE['1920s'].family), tavern: (rng) => tavern(rng), compass: (rng) => rng.pick(COMPASS.slice(0, 4)),
};
/** Fills in a pattern such as "The {adj} Fen", "{root}’s Tower" or "{family} Mill". */
export function patternName(rng, pattern) {
  let name = pattern;
  for (let k = 0; k < 20 && (name === pattern || rudeName(name)); k++) name = pattern.replace(/\{(\w+)\}/g, (_, part) => PARTS[part](rng)).replace(/(\w)\1\1/g, '$1$1');
  return name;
}
/** Invented syllables sometimes land on a word nobody wants on a map. */
export const rudeName = (name) => /\b(f[aou]+[ck]|s?[ck][ou]+[mn]t?s?\b|d[iy]+[ck]|c[oau]+ck|t[iu]+rd|sl[ua]+t|n[iae]+g|f[ae]+g|p[ie]+[ns]{1,2}\b|r[ae]+pe?\b|t[wi]+t|an[au]+[sl]\b|gook|spic|arse|wank|naz|hitl|crap|sh[iy]+t|poo[pf]?\b)/i.test(name);
/** "Ashbury", "Pettigrew Falls", "Port Hazelford": a town in the real world. */
function realTown(rng, era) {
  const roll = rng();
  if (roll < 0.5) return compound(rng);
  if (roll < 0.75) return `${rng.pick(REAL_PEOPLE[era].family)} ${rng.pick(TOWN_TAIL)}`;
  return `${rng.pick(TOWN_HEAD)} ${compound(rng)}`;
}
const street = (rng, era) => `${rng.chance(0.4) ? rng.pick(REAL_PEOPLE[era].family) : rng.pick(STREET_WORDS)} ${rng.pick(STREET_KINDS)}`;
function realGroup(rng, era) {
  const roll = rng(), family = () => rng.pick(REAL_PEOPLE[era].family);
  if (roll < 0.4) return `${rng.chance(0.5) ? 'The ' : ''}${rng.pick(SOCIETIES)} of the ${rng.pick(GROUP_ADJ)} ${rng.pick(GROUP_NOUN)}`;
  if (era === 'modern') return roll < 0.75 ? `${rng.pick(COINED)} ${rng.pick(MODERN_FIRMS)}` : roll < 0.9 ? `The ${family()} Foundation` : `The ${rng.pick(STREET_WORDS)} Street Crew`;
  return roll < 0.7 ? `${family()} ${rng.pick(FIRMS)}` : roll < 0.85 ? `The ${rng.pick(STREET_WORDS)} Street Boys` : `The ${compound(rng)} Historical Society`;
}
const realItem = (rng, era) => `${rng.chance(0.3) ? 'The ' : ''}${rng.pick(REAL_PEOPLE[era].family)}`.replace(/^(?!The )(.*)$/, (name) => `${name}${name.endsWith('s') ? '’' : '’s'}`)
  + ` ${rng.pick(era === 'modern' ? MODERN_KEEPSAKES : KEEPSAKES)}`;
const realEvent = (rng, era) => `The ${rng.chance(0.65) ? rng.pick(REAL_PEOPLE[era].family) : `${rng.pick(STREET_WORDS)} Street`} ${rng.pick(era === 'modern' ? MODERN_INCIDENTS : INCIDENTS)}`;
function item(rng) {
  const roll = rng();
  if (roll < 0.5) return `The ${rng.pick(ADJ)} ${rng.pick(THINGS)}`;
  if (roll < 0.8) return `${rng.pick(PERSON_GIVEN)}’s ${rng.pick(THINGS)}`;
  return `${rng.pick(THINGS)} of ${root(rng)}`;
}
const event = (rng) => (rng.chance(0.5) ? `The ${rng.pick(HAPPENINGS)} of ${root(rng)}` : `The ${rng.pick(ADJ)} ${rng.pick(HAPPENINGS)}`);
const quest = (rng) => (rng.chance(0.6) ? `The ${rng.pick(GROUP_ADJ)} ${rng.pick(ERRANDS)}` : `${rng.pick(QUEST_OPENERS)} the ${rng.pick(GROUP_ADJ)} ${rng.pick(GROUP_NOUN)}`);
const ship = (rng) => `The ${rng.pick(ADJ)} ${rng.pick(SHIP_NOUNS)}`;
const realShip = (rng, era) => (rng.chance(0.5) ? `${era === 'modern' ? 'MV' : 'SS'} ${rng.pick(REAL_PEOPLE[era].given[0])} ${rng.pick(REAL_PEOPLE[era].family)}` : `${era === 'modern' ? 'MV' : 'SS'} ${rng.pick(['Northern', 'Atlantic', 'Pale', 'Silver', 'Eastern', 'Last'])} ${rng.pick(SHIP_NOUNS)}`);
const creature = (rng) => `${rng.pick(ADJ)} ${rng.pick(BEAST_NOUNS)}`;
const spell = (rng) => (rng.chance(0.5) ? `${rng.pick(PERSON_GIVEN)}’s ${rng.pick(ADJ)} ${rng.pick(SPELL_NOUNS)}` : `${rng.pick(ADJ)} ${rng.pick(SPELL_NOUNS)}`);

function settlement(rng) {
  const name = joined(rng, SETTLEMENT_SUFFIXES);
  return rng.chance(0.12) ? rng.pick(COMPASS) + ' ' + name : name;
}

function region(rng) {
  const roll = rng();
  if (roll < 0.5) return 'The ' + rng.pick(ADJ) + ' ' + rng.pick(TERRAIN_NOUNS);
  if (roll < 0.8) return root(rng) + ' ' + rng.pick(TERRAIN_NOUNS);
  return 'The ' + rng.pick(TERRAIN_NOUNS) + ' of ' + root(rng);
}

function nation(rng) {
  const roll = rng();
  if (roll < 0.45) {
    const r = root(rng);
    const end = rng.pick(NATION_ENDS);
    return r.charAt(r.length - 1).toLowerCase() === end.charAt(0) ? r.slice(0, -1) + end : r + end;
  }
  if (roll < 0.75) return rng.pick(NATION_TITLES) + ' of ' + root(rng);
  return root(rng) + ' ' + rng.pick(NATION_TRAILERS);
}

function ward(rng) {
  const roll = rng();
  if (roll < 0.4) return rng.pick(TRADES) + ' ' + rng.pick(WARD_NOUNS);
  if (roll < 0.65) return rng.pick(TRADES) + 'gate';
  if (roll < 0.85) return rng.pick(ADJ) + ' Quarter';
  return rng.pick(WARD_FIXED);
}

function tavern(rng) {
  const roll = rng();
  if (roll < 0.7) return 'The ' + rng.pick(TAVERN_ADJ) + ' ' + rng.pick(BEASTS);
  return 'The ' + rng.pick(BEASTS) + ' & ' + rng.pick(TAVERN_OBJECTS);
}

function landmark(rng) {
  const roll = rng();
  if (roll < 0.55) return root(rng) + "'s " + rng.pick(FEATURES);
  if (roll < 0.8) return 'The ' + rng.pick(ADJ) + ' ' + rng.pick(FEATURES);
  return rng.pick(FEATURES) + ' of ' + root(rng);
}

function person(rng) {
  return `${rng.pick(PERSON_GIVEN)} ${rng.pick(PERSON_FAMILY)}`;
}

/** One name in the given style. `rng` is a makeRng instance owned by the caller. */
export function nameFor(rng, style) {
  switch (style) {
    case 'settlement': return settlement(rng);
    case 'region': return region(rng);
    case 'nation': return nation(rng);
    case 'ward': return ward(rng);
    case 'tavern': return tavern(rng);
    case 'landmark': return landmark(rng);
    case 'person': return person(rng);
    case 'person-1920s': return realPerson(rng, '1920s');
    case 'person-1920s-f': return realPerson(rng, '1920s', 0);
    case 'person-1920s-m': return realPerson(rng, '1920s', 1);
    case 'person-modern': return realPerson(rng, 'modern');
    case 'person-modern-f': return realPerson(rng, 'modern', 0);
    case 'person-modern-m': return realPerson(rng, 'modern', 1);
    case 'town-1920s': return realTown(rng, '1920s');
    case 'town-modern': return realTown(rng, 'modern');
    case 'street-1920s': return street(rng, '1920s');
    case 'street-modern': return street(rng, 'modern');
    case 'group-1920s': return realGroup(rng, '1920s');
    case 'group-modern': return realGroup(rng, 'modern');
    case 'item': return item(rng);
    case 'item-1920s': return realItem(rng, '1920s');
    case 'item-modern': return realItem(rng, 'modern');
    case 'event': return event(rng);
    case 'event-1920s': return realEvent(rng, '1920s');
    case 'event-modern': return realEvent(rng, 'modern');
    case 'ship': return ship(rng);
    case 'ship-1920s': return realShip(rng, '1920s');
    case 'ship-modern': return realShip(rng, 'modern');
    case 'creature': return creature(rng);
    case 'spell': return spell(rng);
    case 'quest': return quest(rng);
    default: return root(rng);
  }
}

/** A deliberately non-deterministic suggestion for buttons in editable UI. */
export function randomName(style = 'person') {
  const rng = () => Math.random();
  rng.pick = (arr) => arr[Math.floor(rng() * arr.length)];
  rng.chance = (p) => rng() < p;
  let name = nameFor(rng, style);
  for (let k = 0; k < 20 && rudeName(name); k++) name = nameFor(rng, style);
  return name;
}

/** The kinds of name worth offering in a period (period.js): [[style, label]]. */
export function nameStyles(period = 'fantasy') {
  if (period === 'fantasy') {
    return [['person', 'person'], ['settlement', 'settlement'], ['tavern', 'tavern'], ['ward', 'ward'], ['nation', 'nation'], ['region', 'region'],
      ['landmark', 'landmark'], ['item', 'item'], ['event', 'event'], ['ship', 'ship'], ['creature', 'creature'], ['spell', 'spell'], ['quest', 'quest']];
  }
  return [['person', 'person'], ['person-f', 'woman'], ['person-m', 'man'], ['town', 'town'], ['street', 'street'], ['group', 'group or company'], ['item', 'item'], ['event', 'event'], ['ship', 'ship']]
    .map(([key, label]) => [/^person-/.test(key) ? key.replace('person', `person-${period}`) : `${key}-${period}`, label])
    .concat([['creature', 'creature'], ['spell', 'spell'], ['quest', 'quest']]);
}

/** Best first guess for a name button beside an entity field, in the world's period. */
export function nameStyleForType(type, period = 'fantasy') {
  const real = period === 'fantasy' ? '' : `-${period}`;
  if (type === 'character' || type === 'npc') return `person${real}`;
  if (type === 'location') return real ? `town${real}` : 'settlement';
  if (type === 'faction') return real ? `group${real}` : 'nation';
  if (type === 'item' || type === 'event') return `${type}${real}`;
  if (['creature', 'spell', 'quest'].includes(type)) return type;
  return real ? `event${real}` : 'landmark';
}
