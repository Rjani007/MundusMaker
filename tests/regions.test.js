'use strict';
// The rich countryside (public/js/maps/countryside.js), and maps opened from
// places on a region or town map (placemaps.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const region = async (params = {}, seed = 'vale', extra = {}) => {
  const { newMap } = await load('maps/mapcore.js'), map = newMap('region');
  map.seed = seed;
  Object.assign(map.params, params);
  return Object.assign(map, extra);
};
const cellOf = (m, x, y) => Math.min(m.gh - 1, Math.max(0, Math.floor(y / 4))) * m.gw + Math.min(m.gw - 1, Math.max(0, Math.floor(x / 4)));
const wet = (m, x, y) => { const i = cellOf(m, x, y); return m.height[i] < m.water || !!m.lakeMask[i]; };
const names = (m) => JSON.stringify([m.title, m.settlements.map((s) => [s.key, s.name, s.x, s.y]), m.landmarks.map((l) => [l.key, l.name, l.kind, l.x, l.y])]);
const same = (a, b, what) => { let worst = 0; for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i])); assert.ok(worst < 1e-6, `${what} differ by ${worst}`); };

test('every lay of the land builds in both periods, with towns and landmarks on dry land', async () => {
  const { buildRegionModel } = await load('maps/region.js'), { LAYS } = await load('maps/countryside.js');
  const climates = ['green', 'harsh', 'cold', 'arid'];
  let n = 0, bridges = 0;
  for (const lay of Object.keys(LAYS).filter((k) => k !== 'auto')) for (const era of ['historical', 'modern']) {
    const m = buildRegionModel(await region({ lay, era, terrain: climates[n++ % 4], landmarks: 9, settlements: 6 }, `r${n}`)), at = `${lay} ${era}`;
    assert.ok(m.settlements.length >= 3, `${at}: ${m.settlements.length} towns`);
    assert.equal(m.settlements.filter((s) => s.seat).length, 1, `${at}: one seat`);
    for (const p of [...m.settlements, ...m.landmarks]) assert.ok(!wet(m, p.x, p.y), `${at}: ${p.name} stands in water`);
    assert.ok(m.landmarks.length >= 5, `${at}: ${m.landmarks.length} landmarks`);
    const all = [...m.settlements, ...m.landmarks, ...m.features].map((p) => p.name);
    assert.equal(new Set(all).size, all.length, `${at}: a name repeats`);
    assert.ok(all.every((name) => name && !/undefined|null|[@{}]/.test(name)), at);
    assert.equal(new Set([...m.settlements, ...m.landmarks, ...m.features].map((p) => p.key)).size, all.length, `${at}: keys are unique`);
    for (const b of m.bridges) { bridges++; assert.ok(b.x >= 0 && b.y >= 0 && b.x <= 960 && b.y <= 600, at); }
    // roads never cross open water: ferries do that
    for (const road of m.roads) for (const [x, y] of road) { const i = cellOf(m, x, y); assert.ok(m.height[i] >= m.water - 0.02 || m.lakeMask[i], `${at}: a road runs into the sea`); }
    assert.equal(!!m.rails?.length && era !== 'modern', false, `${at}: railways are for the later period`);
  }
  assert.ok(bridges > 5, `${bridges} bridges`);
});

test('a seed always gives the same country, and Forests changes only what grows', async () => {
  const { buildRegionModel } = await load('maps/region.js');
  const a = buildRegionModel(await region()), b = buildRegionModel(await region());
  assert.equal(names(a), names(b));
  same(a.height, b.height, 'heights');
  same(a.woods, b.woods, 'woods');
  const bare = buildRegionModel(await region({ woods: 0 })), deep = buildRegionModel(await region({ woods: 1 }));
  const share = (m) => m.woods.reduce((n, v) => n + (v > 0.5), 0) / m.woods.length;
  assert.ok(share(bare) < 0.02 && share(deep) > share(a) && share(a) > 0.05, `${share(bare)} ${share(a)} ${share(deep)}`);
  const towns = (m) => JSON.stringify(m.settlements.map((s) => [s.name, s.x, s.y]));
  assert.equal(towns(bare), towns(deep), 'towns stay where they were');
  assert.notEqual(names(buildRegionModel(await region({}, 'other'))), names(a));
});

test('painting live gives the same country as building it with the strokes', async () => {
  const { buildRegionModel } = await load('maps/region.js'), { MAP_KINDS } = await load('maps/mapcore.js');
  const strokes = [
    { x: 0.3, y: 0.3, r: 0.06, d: 0, w: 0.5 }, { x: 0.34, y: 0.3, r: 0.06, d: 0, w: 0.5 },
    { x: 0.7, y: 0.6, r: 0.06, d: 1 }, { x: 0.72, y: 0.62, r: 0.06, d: 1 }, { x: 0.6, y: 0.3, r: 0.05, d: 0, w: -0.5 }];
  const plain = buildRegionModel(await region()), live = structuredClone(plain), built = buildRegionModel(await region({}, 'vale', { strokes }));
  for (const s of strokes) MAP_KINDS.region.applyStroke(live, s);
  same(live.height, built.height, 'heights');
  assert.equal(names(built).includes(plain.settlements[0].name), true);
  assert.deepEqual(built.settlements.map((s) => s.key), plain.settlements.map((s) => s.key), 'towns keep their names and links');
  assert.deepEqual(built.landmarks.map((s) => s.key), plain.landmarks.map((s) => s.key), 'landmarks too');
  const at = cellOf(plain, 0.32 * 960, 0.3 * 600);
  assert.ok(built.woods[at] >= plain.woods[at], 'trees were planted');
  assert.ok(built.height[cellOf(plain, 0.71 * 960, 0.61 * 600)] > plain.height[cellOf(plain, 0.71 * 960, 0.61 * 600)], 'the ground rose');
});

test('landmarks and named places take the GM’s edits; added ones are landmarks, not towns', async () => {
  const { buildRegionModel } = await load('maps/region.js'), X = await load('maps/crossscale.js'), { MAP_KINDS } = await load('maps/mapcore.js');
  const map = await region({ landmarks: 6 }), before = buildRegionModel(map);
  const [one, two] = before.landmarks, wood = before.features[0];
  map.siteEdits = { [one.key]: { name: 'Grey Stair', x: 0.5, y: 0.5 }, [two.key]: { hidden: true }, [wood.key]: { name: 'Hartwood' } };
  map.sites = [{ id: 'abc', kind: 'landmark', what: 'cave', name: 'Hob’s Hole', x: 0.25, y: 0.4 }];
  const m = buildRegionModel(map), find = (key) => m.landmarks.find((l) => l.key === key);
  assert.deepEqual([find(one.key).name, find(one.key).x, find(one.key).y], ['Grey Stair', 480, 300]);
  assert.equal(find(two.key), undefined);
  assert.equal(m.features.find((f) => f.key === wood.key).name, 'Hartwood');
  assert.equal(m.settlements.length, before.settlements.length);
  const added = X.landmarkSites(map, m).find((s) => s.name === 'Hob’s Hole');
  assert.deepEqual([added.key, added.what, added.custom], ['custom:abc', 'cave', true]);
  // the GM's key can hang a note on any of them, and on the woods and rivers
  const places = MAP_KINDS.region.keys.places(map, m, 0, [960, 600]).map((p) => p.anchor);
  for (const key of [one.key, 'custom:abc', wood.key]) assert.ok(places.includes(key), key);
  // renames climb onto linked landmarks, like towns
  map.scaleLinks = { 'custom:abc': 'hobs-hole' };
  assert.equal(X.syncLinkedSiteNames([{ id: 'r', name: 'Vale', map }], 'hobs-hole', 'The Old Hole', () => null).length, 1);
  assert.equal(map.sites[0].name, 'The Old Hole');
});

test('regions made before the rich countryside keep their own drawing', async () => {
  const { buildRegionModel } = await load('maps/region.js'), { isCountry } = await load('maps/countryside.js'), { MAP_KINDS } = await load('maps/mapcore.js');
  const old = await region();
  for (const key of ['land', 'lay', 'woods', 'era', 'hexNumbers']) delete old.params[key];
  assert.equal(isCountry(old), false);
  const m = buildRegionModel(old);
  assert.equal(m.land, undefined);
  assert.ok(m.landmarks.every((l) => ['ruin', 'tower', 'shrine', 'cave'].includes(l.kind)));
  assert.equal(MAP_KINDS.region.landmarkKinds(old), null);
  // a landmark the GM adds there is still a landmark
  old.sites = [{ id: 'z', kind: 'landmark', what: 'cave', name: 'Pit', x: 0.5, y: 0.5 }];
  assert.ok(buildRegionModel(old).landmarks.some((l) => l.key === 'custom:z'));
});

test('a region opened from a world keeps the towns, rivers and lakes that were there', async () => {
  const { newMap, MAP_KINDS } = await load('maps/mapcore.js'), X = await load('maps/crossscale.js');
  const world = newMap('world');
  world.seed = 'drill';
  const wm = MAP_KINDS.world.buildModel(world), ctx = MAP_KINDS.world.drillContext(world, wm);
  const site = X.regionSites(world, wm, MAP_KINDS.world.size(world))[0], carve = X.extractCarve(wm, site, ctx);
  const map = await region({}, `${world.seed}:region:${site.key}`);
  map.carve = carve;
  Object.assign(map.params, X.regionParamsForSite(wm, site, carve));
  map.sites = X.inheritedRegionSites(world, wm, site, carve);
  assert.equal(map.params.lay, 'world');
  const m = MAP_KINDS.region.buildModel(map);
  assert.equal(m.land, 'rich');
  assert.ok(map.sites.length >= 1);
  for (const s of map.sites) {
    const t = m.settlements.find((q) => q.key === `custom:${s.id}`);
    assert.ok(t, `${s.name} is on the region map`);
    assert.ok(!wet(m, t.x, t.y), `${s.name} stands in water`);
  }
  assert.equal(m.settlements.filter((t) => t.seat).length, 1);
});

test('every place a map can be made of is offered, builds and is suggested sensibly', async () => {
  const P = await load('maps/placemaps.js'), { MAP_KINDS } = await load('maps/mapcore.js'), { LANDMARKS } = await load('maps/countryside.js');
  for (const modern of [false, true]) {
    const offered = new Set(P.placeChoices(modern).flatMap((g) => Object.keys(g.options)));
    assert.ok(offered.size > 40);
    for (const value of offered) {
      assert.ok(P.placeLabel(value), value);
      const map = P.newPlaceMap(value, { seed: 'here', modern });
      assert.equal(map.kind, value.split(':')[0]);
      assert.equal(map.seed, 'here');
      assert.ok(MAP_KINDS[map.kind].buildModel(map, 0), value);
    }
    const region = { kind: 'region', params: modern ? { era: 'modern' } : {} };
    for (const [what, k] of Object.entries(LANDMARKS)) {
      if (!k[modern ? 'new' : 'old']) continue;
      const value = P.suggestForLandmark(region, { what });
      assert.ok(offered.has(value), `${what} suggests ${value}`);
      assert.ok(P.landmarkWord(region, { what }));
    }
    assert.ok(offered.has(P.suggestForLandmark({ kind: 'town', params: modern ? { era: 'modern' } : {} }, { what: 'something odd' })));
  }
  assert.equal(P.suggestForLandmark({ kind: 'region', params: {} }, { what: 'cave' }), 'dungeon:caves');
  assert.notEqual(P.placeSeed({ seed: 'a' }, 'x'), P.placeSeed({ seed: 'a' }, 'y'));
});

test('a spot on a map suggests what is there', async () => {
  const P = await load('maps/placemaps.js'), { MAP_KINDS, newMap } = await load('maps/mapcore.js');
  const map = await region({ lay: 'coast', terrain: 'green' }, 'spots'), m = MAP_KINDS.region.buildModel(map);
  const offered = new Set(P.placeChoices(false).flatMap((g) => Object.keys(g.options)));
  const seen = new Set();
  let sea = 0;
  for (let y = 12; y < 600; y += 24) for (let x = 12; x < 960; x += 24) {
    const spot = P.spotAt(map, m, x, y, [960, 600]);
    if (!spot) { sea++; assert.ok(wet(m, x, y), `${x},${y} is dry land`); continue; }
    assert.ok(offered.has(spot.value), spot.value);
    seen.add(spot.value);
  }
  assert.ok(sea > 20, 'open water has nothing to map');
  assert.ok(seen.size >= 4, [...seen].join());
  // in a town, a building is mapped as a building and a road as a street
  const town = newMap('town');
  town.seed = 'spots';
  const tm = MAP_KINDS.town.buildModel(town), b = tm.buildings.find((q) => !q.landmark);
  assert.match(P.spotAt(town, tm, b.x, b.y, [960, 600]).value, /^interior:/);
  assert.match(P.spotAt(town, tm, 4, 4, [960, 600]).value, /^outdoor:/);
  assert.equal(P.hasSpots({ kind: 'world' }), false);
  assert.equal(P.spotAt({ kind: 'dungeon' }, {}, 1, 1), null);
});

test('older towns keep their landmark names unless the GM gives one', async () => {
  const { newMap, MAP_KINDS } = await load('maps/mapcore.js'), X = await load('maps/crossscale.js');
  const map = newMap('town');
  map.seed = 'names';
  const plain = X.landmarkSites(map, MAP_KINDS.town.buildModel(map));
  assert.ok(plain.length >= 2);
  map.placeNames = { 1: 'The Gilded Eel' };
  const named = X.landmarkSites(map, MAP_KINDS.town.buildModel(map));
  assert.deepEqual(named.map((s) => s.key), plain.map((s) => s.key), 'links and notes stay put');
  assert.equal(named[1].name, 'The Gilded Eel');
  assert.equal(named[0].name, plain[0].name);
  // an entry's rename reaches the town map it is linked from
  map.scaleLinks = { [named[0].key]: 'hall' };
  X.syncLinkedSiteNames([{ id: 't', name: 'Town', map }], 'hall', 'Moot Hall', () => null);
  assert.equal(X.landmarkSites(map, MAP_KINDS.town.buildModel(map))[0].name, 'Moot Hall');
});
