// Maps opened from a place on another map: a cave on a region map becomes a
// cave system, a town's inn an inn with rooms, and any bare spot the ground the
// party is standing on. This file only decides what to suggest and builds the
// map; views/placemap.js asks the GM, and the map editor saves the entry.
//
// Pure reads of a finished parent model: no generator stream is touched and
// the parent map is never written.

import { clamp } from '../util.js';
import { newMap } from './mapcore.js';
import { buildingTypeGroups, fitBuilding } from './buildingplans.js';
import { DELVE_STYLES, fitDelve } from './dungeonplans.js';
import { outdoorPlaces, fitOutdoor, seedForPlace } from './outdoorplans.js';
import { LANDMARKS, HILLS, PEAKS } from './countryside.js';
import { resolveRegionTerrainKey } from './region.js';
import { drilledTownEra } from './crossscale.js';
import { inTwenties } from './twenties.js';

const under = (kind, options) => Object.fromEntries(Object.entries(options).map(([key, label]) => [`${kind}:${key}`, label]));

/** Everything a place's map can be, as groups for a <select>. The values are
 *  '<map kind>:<type>'. Buildings of the other age come last. */
export function placeChoices(modern, wide = false) {
  const buildings = buildingTypeGroups().map((g) => ({ label: `Buildings: ${/^[A-Z][a-z]/.test(g.label) ? g.label[0].toLowerCase() + g.label.slice(1) : g.label}`, options: under('interior', g.options) }));
  if (modern) buildings.push(buildings.splice(1, 1)[0]);
  return [
    // from a picture of a world or a country
    ...(wide ? [{ label: 'Whole places', options: { 'town:any': 'Town', 'region:any': 'Region' } }] : []),
    ...outdoorPlaces(modern ? { era: 'modern' } : {}).map((g) => ({ label: `Outdoors: ${g.label.toLowerCase()}`, options: under('outdoor', g.options) })),
    ...buildings,
    { label: 'Underground', options: under('dungeon', DELVE_STYLES) },
    { label: 'Yours', options: { 'image:own': 'Your own picture' } },
  ];
}

export const placeLabel = (value) => placeChoices(true, true).concat(placeChoices(false)).map((g) => g.options[value]).find(Boolean) || 'Place';

/** A new map of a place. `trees` (0..1) and `ground` only matter outdoors. */
export function newPlaceMap(value, { seed, modern = false, ground = 'auto', trees = null } = {}) {
  const [kind, type] = String(value).split(':'), map = newMap(kind), p = map.params;
  if (seed) map.seed = seed;
  if (modern && kind !== 'dungeon' && kind !== 'image') p.era = 'modern';
  if (kind === 'interior') { p.building = type; fitBuilding(p); }
  else if (kind === 'dungeon') { p.style = type; fitDelve(p); }
  else if (kind === 'outdoor') {
    p.place = type;
    if (ground !== 'auto') p.ground = ground;
    if (trees != null) p.trees = Math.round(clamp(trees, 0, 1) * 20) / 20;
    fitOutdoor(p);
  }
  return map;
}
/** The era of a place on this map: a town's own, else what towns opened here get. */
export const modernPlaces = (map, world, period) => (map.kind === 'town' ? map.params?.era === 'modern' : drilledTownEra(map, world, period) !== 'historical');
export const placeSeed = (map, key) => seedForPlace(String(map?.seed || 'map'), key);

// ---------- landmarks ----------

const REGION_PLACES = {
  ruin: 'outdoor:ruins', tower: 'interior:tower', shrine: 'interior:temple', cave: 'dungeon:caves', mine: 'dungeon:mine', stones: 'outdoor:stones',
  barrow: 'dungeon:crypt', fort: 'interior:keep', abbey: 'interior:temple', inn: 'interior:inn', tree: 'outdoor:clearing', lighthouse: 'interior:tower',
  graves: 'outdoor:graveyard', farm: 'outdoor:farm', mill: 'interior:warehouse', church: 'interior:church', manor: 'interior:manor', asylum: 'interior:asylum',
  quarry: 'outdoor:pass', cabin: 'interior:house', camp: 'outdoor:camp', station: 'interior:station',
};
const MODERN_PLACES = {
  cityhall: 'interior:townhall', police: 'interior:police', library: 'interior:library', hospital: 'interior:hospital', school: 'interior:school', church: 'interior:church',
  diner: 'interior:diner', gas: 'interior:shop', motel: 'interior:hotel', station: 'interior:station', marina: 'outdoor:docks', warehouse: 'interior:warehouse',
  // and what else a town of the 1920s has (twenties.js)
  courthouse: 'interior:townhall', bank: 'interior:offices', newspaper: 'interior:offices', store: 'interior:shop', undertaker: 'interior:shop', hotel: 'interior:hotel',
  theater: 'interior:theatre', museum: 'interior:museum', parish: 'interior:church', college: 'interior:school', boarding: 'interior:apartments', mill: 'interior:warehouse',
  asylum: 'interior:asylum', farm: 'interior:farmhouse', cemetery: 'outdoor:graveyard',
};
// older towns only name their landmarks, so the name decides
const TOWN_PLACES = [
  [/tavern/i, 'interior:tavern'], [/\binn\b|stables/i, 'interior:inn'], [/abbey|chapel/i, 'interior:church'], [/temple|basilica|bathhouse/i, 'interior:temple'],
  [/smithy|foundry|shipwright|sailmaker|tannery/i, 'interior:workshop'], [/keep/i, 'interior:keep'], [/tower/i, 'interior:tower'], [/barracks/i, 'interior:barracks'],
  [/arena/i, 'interior:theatre'], [/fish market/i, 'outdoor:market'], [/granary|salt house|grange|mill|ferry house/i, 'interior:warehouse'],
];

/** What a landmark's map most likely is. `site` comes from landmarkSites(). */
export function suggestForLandmark(map, site) {
  if (map.kind === 'region') return site.what === 'inn' && map.params?.era === 'modern' ? 'interior:tavern' : REGION_PLACES[site.what] || 'outdoor:ruins';
  return MODERN_PLACES[site.what] || TOWN_PLACES.find(([re]) => re.test(site.what))?.[1] || 'interior:townhall';
}

const MODERN_WORDS = { cityhall: 'City hall', police: 'Police', library: 'Library', hospital: 'Hospital', school: 'School', church: 'Church', diner: 'Diner', gas: 'Gas station', motel: 'Motel', station: 'Station', marina: 'Marina', warehouse: 'Warehouse',
  courthouse: 'Courthouse', bank: 'Bank', newspaper: 'Newspaper', store: 'General store', undertaker: 'Undertaker', hotel: 'Hotel', theater: 'Theater', museum: 'Museum', parish: 'Church',
  college: 'College', boarding: 'Boarding house', mill: 'Mill', asylum: 'Asylum', farm: 'Farm', cemetery: 'Cemetery' };
const OLD_WORDS = { cityhall: 'Town hall', diner: 'Lunch room', gas: 'Garage', marina: 'Wharf' };
/** The plain word for a landmark ("Cave"), for its entry's Kind. */
export const landmarkWord = (map, site) => (map.kind === 'region' ? LANDMARKS[site.what]?.label : (inTwenties(map.params) && OLD_WORDS[site.what]) || MODERN_WORDS[site.what] || site.generated) || 'Landmark';

// ---------- any spot ----------

function farFrom(line, x, y) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best;
}
const nearestTo = (lines, x, y) => Math.min(Infinity, ...(lines || []).map((l) => farFrom(l.pts || l, x, y)));

/** The ground at a spot on a region map: which outdoor place it looks like, in
 *  which season, how wooded, and the town it is near. Null out at sea. */
export function regionSpot(map, model, x, y, [width, height]) {
  const { gw, gh } = model, at = (px, py) => clamp(Math.floor(py / height * gh), 0, gh - 1) * gw + clamp(Math.floor(px / width * gw), 0, gw - 1), i = at(x, y);
  const e = model.height[i] - model.water, step = width / gw, climate = resolveRegionTerrainKey(map), damp = model.moisture?.[i] ?? 0.5;
  const wet = (px, py) => { const j = at(px, py); return model.height[j] < model.water && !model.lakeMask?.[j]; };
  const shore = [3, 6].some((r) => [0, 1, 2, 3, 4, 5, 6, 7].some((k) => wet(x + Math.cos(k * 0.785) * r * step, y + Math.sin(k * 0.785) * r * step) !== (e < 0)));
  if (e < 0 && !shore) return null;
  const woods = model.woods ? model.woods[i] : damp > 0.6 ? 0.7 : 0.25, marsh = model.marsh?.[i], river = nearestTo((model.rivers || []).map((r) => (r.pts || r).map(([gx, gy]) => [gx * step, gy * height / gh])), x, y);
  const road = nearestTo(model.roads, x, y), towns = (model.settlements || []).map((s) => [Math.hypot(s.x - x, s.y - y), s]).sort((a, b) => a[0] - b[0]), [far, town] = towns[0] || [Infinity, null];
  const place = far < 18 ? 'street' : river < 9 ? 'crossing' : shore ? 'shore' : marsh ? 'swamp' : e > PEAKS ? 'pass' : woods > 0.5 ? (road < 12 ? 'forestroad' : 'clearing')
    : climate === 'arid' && road > 12 ? 'desert' : road < 12 ? 'crossroads' : e > HILLS ? 'pass' : far < 90 ? 'farm' : 'camp';
  const ground = climate === 'cold' ? 'winter' : place === 'swamp' || place === 'desert' ? 'auto' : climate === 'arid' ? 'dry' : climate === 'harsh' && place !== 'pass' ? 'autumn' : 'auto';
  return { value: `outdoor:${place}`, ground, trees: clamp(0.15 + woods * 0.75, 0.1, 0.9), near: town && far < 330 ? `near ${town.name}` : '' };
}

const TOWN_USES = {
  market: 'shop', craft: 'workshop', residential: 'house', garden: 'house', harbor: 'warehouse', citadel: 'barracks',
  downtown: 'offices', suburban: 'house', industrial: 'warehouse', civic: 'townhall', parkland: 'house', waterfront: 'warehouse',
};
const inside = (b, x, y, spare = 0) => {
  const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0), dx = x - b.x, dy = y - b.y;
  return Math.abs(dx * c + dy * s) <= b.w / 2 + spare && Math.abs(dy * c - dx * s) <= b.h / 2 + spare;
};
export const buildingAt = (model, x, y, spare = 2) => (model.buildings || []).find((b) => inside(b, x, y, spare)) || null;

/** What stands at a spot in a town: a building, or the street outside it. */
export function townSpot(map, model, x, y) {
  const modern = map.params?.era === 'modern', old = modern && inTwenties(map.params), b = buildingAt(model, x, y), ground = { snow: 'winter', desert: 'sand' }[map.params?.terrain] || 'auto';
  if (b?.landmarkKind && MODERN_PLACES[b.landmarkKind]) return { value: MODERN_PLACES[b.landmarkKind], ground, trees: 0.3, near: '' };
  if (b) return { value: `interior:${(b.use === 'residential' && modern && !old ? 'apartments' : TOWN_USES[b.use]) || 'house'}`, ground, trees: 0.3, near: '' };
  if (old) {
    const land = (model.fields || []).concat((model.parks || []).filter((p) => p.kind === 'cemetery')).find((f) => inside(f, x, y));
    const value = land ? { cemetery: 'graveyard', crop: 'farm' }[land.kind] || 'park' : (model.woods || []).some((w) => Math.hypot(w.x - x, w.y - y) < w.r + 4) ? 'clearing' : '';
    if (value) return { value: `outdoor:${value}`, ground, trees: value === 'clearing' ? 0.7 : 0.3, near: '' };
  }
  const place = model.plaza && Math.hypot(x - model.plaza.x, y - model.plaza.y) < (model.plaza.r || 24) + 6 ? 'market'
    : (model.piers || []).some((p) => farFrom([[p.x0, p.y0], [p.x1, p.y1]], x, y) < 34) ? 'docks' : (model.parks || []).some((p) => p.w && inside(p, x, y)) ? 'park' : 'street';
  return { value: `outdoor:${place}`, ground, trees: 0.3, near: '' };
}

// nobody can tell what a picture shows, so the GM says
const SPOTS = { region: regionSpot, town: townSpot, image: () => ({ value: 'outdoor:clearing', ground: 'auto', trees: null, near: '' }) };
/** Kinds where a click can stand for "make a map of right here". */
export const hasSpots = (map) => Object.hasOwn(SPOTS, map?.kind || '');
export const spotAt = (map, model, x, y, size) => (hasSpots(map) ? SPOTS[map.kind](map, model, x, y, size) : null);
