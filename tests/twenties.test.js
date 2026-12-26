'use strict';
// Towns of the 1920s (public/js/maps/twenties.js): a decade of the modern
// towns, in both the drawn-by-plan and the Metro street layouts.

const test = require('node:test');
const assert = require('node:assert/strict');

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const load = require('./module-loader');

const SIZE = [900, 640];
const town = (modernLayout, size, seed = 'arkham', more = {}) => ({ kind: 'town', seed, params: { era: 'modern', years: '1920s', modernTheme: 'atlas', modernLayout, size, ...more } });
const today = (map) => { const { years, modernTheme, ...params } = map.params; return { ...map, params }; };
const plain = (m) => JSON.stringify(m, (k, v) => (typeof v === 'function' ? undefined : v));
const corners = (b) => {
  if (b.poly) return b.poly;
  const c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [b.x + (u * b.w * c - v * b.h * s) / 2, b.y + (u * b.w * s + v * b.h * c) / 2]);
};
/** How deep two convex shapes sit inside each other, 0 when apart. */
function overlap(a, b) {
  let depth = Infinity;
  for (const shape of [a, b]) for (let i = 0; i < shape.length; i++) {
    const [ax, ay] = shape[i], [bx, by] = shape[(i + 1) % shape.length], len = Math.hypot(bx - ax, by - ay) || 1, nx = (by - ay) / len, ny = (ax - bx) / len;
    const on = (pts) => { const at = pts.map(([x, y]) => x * nx + y * ny); return [Math.min(...at), Math.max(...at)]; };
    const [a0, a1] = on(a), [b0, b1] = on(b);
    depth = Math.min(depth, Math.min(a1, b1) - Math.max(a0, b0));
    if (depth <= 0) return 0;
  }
  return depth;
}

test('a town of the 1920s stands on today’s water, railway and main streets', async () => {
  const { buildTownModel } = await load('maps/town.js');
  for (const [layout, seed] of [['grid', 'arkham'], ['river', 'alma'], ['waterfront', 'ginger'], ['tensor', 'arkham']]) {
    const map = town(layout, 3, seed), old = buildTownModel(map), now = buildTownModel(today(map));
    assert.equal(plain(old), plain(buildTownModel(structuredClone(map))), `${layout} is deterministic`);
    assert.equal(old.years, '1920s'); assert.equal(now.years, undefined);
    // the 1920s sheet runs to its margin, so its lines may go on a little further
    const inside = (pts) => plain(pts.filter(([x, y]) => x > 3 && y > 3 && x < SIZE[0] - 3 && y < SIZE[1] - 3));
    assert.equal(inside(old.rail.pts), inside(now.rail.pts), `${layout}: the same railway`);
    assert.equal(plain(old.water), plain(now.water), `${layout}: the same water`);
    const main = (m) => m.roads.find((r) => r.name === 'Main Street')?.pts;
    assert.ok(main(old)?.length > 10, `${layout} has a Main Street`);
    assert.equal(inside(main(old)), inside(main(now)), `${layout}: Main Street has not moved`);
  }
});

test('it has the depot, streetcars and farms of the day, and nothing built for cars', async () => {
  const { buildTownModel } = await load('maps/town.js');
  for (const layout of ['auto', 'grid', 'river', 'waterfront', 'tensor']) for (const size of [1, 2, 3, 4, 5]) {
    const m = buildTownModel(town(layout, size)), is = `${layout} ${size}`, kinds = m.buildings.filter((b) => b.landmark).map((b) => b.landmarkKind);
    assert.equal(m.culdesacs.length + m.parking.length, 0, is);
    assert.ok(!kinds.includes('motel'), is);
    for (const kind of ['cityhall', 'church', 'school', 'boarding']) assert.ok(kinds.includes(kind), `${is} has a ${kind}`);
    assert.equal(new Set(kinds).size, kinds.length, `${is} has one of each`);
    if (m.rail && layout !== 'tensor') assert.ok(kinds.includes('station'), `${is} has a depot on its railway`);
    if (size === 1) assert.equal(m.tram.length, 0, 'no village has streetcars'); else assert.ok(m.tram.length, `${is} has streetcars`);
    if (layout !== 'tensor' && size < 4) assert.ok(m.fields.some((f) => f.kind === 'crop') && m.woods.length, `${is} has farms and woods around it`);
    const names = m.buildings.filter((b) => b.landmark).map((b) => b.landmark);
    assert.equal(new Set(names).size, names.length, `${is}: ${names}`);
    for (const r of m.roads) assert.ok(!/Drive|Circle|Court$|Parkway|Boulevard/.test(r.name || ''), `${is}: ${r.name}`);
  }
});

test('its buildings, fields and burying grounds keep off each other', async () => {
  const { buildTownModel } = await load('maps/town.js');
  for (const [layout, size] of [['grid', 2], ['grid', 5], ['river', 3], ['waterfront', 4]]) {
    const m = buildTownModel(town(layout, size, 'innsmouth')), solid = [...m.buildings, ...m.fields, ...m.parks].map((b) => ({ b, pts: corners(b), r: Math.hypot(b.w, b.h) / 2 }));
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
      const a = solid[i], c = solid[j];
      if (Math.hypot(a.b.x - c.b.x, a.b.y - c.b.y) > a.r + c.r) continue;
      const deep = overlap(a.pts, c.pts);
      assert.ok(deep < 3, `${layout} ${size}: ${a.b.landmark || a.b.kind || a.b.use} and ${c.b.landmark || c.b.kind || c.b.use} overlap by ${deep.toFixed(1)}`);
    }
    for (const w of m.woods) for (const { b, r } of solid) if (Math.hypot(w.x - b.x, w.y - b.y) < w.r + r) {
      const ring = Array.from({ length: 12 }, (_, k) => [w.x + Math.cos(k * Math.PI / 6) * (w.r - 4), w.y + Math.sin(k * Math.PI / 6) * (w.r - 4)]);
      assert.ok(overlap(ring, corners(b)) < 4, `${layout} ${size}: trees on a ${b.landmark || b.kind || b.use}`);
    }
  }
});

test('its landmarks open fitting maps, and its people are of the day', async () => {
  const { buildTownModel } = await load('maps/town.js'), P = await load('maps/placemaps.js'), { OLD_LANDMARKS, OLD_LEVELS, builtOf } = await load('maps/twenties.js');
  const { townKeys } = await load('maps/mapkeys.js'), { landmarkSites } = await load('maps/crossscale.js'), { populateSuggestions, canPopulate } = await load('maps/populate.js');
  const offered = new Set(P.placeChoices(true).flatMap((g) => Object.keys(g.options)));
  for (const [kind] of OLD_LANDMARKS) {
    const site = { what: kind, generated: 'The Name It Was Given' }, map = town('grid', 3);
    assert.ok(offered.has(P.suggestForLandmark(map, site)), kind);
    assert.notEqual(P.suggestForLandmark(map, site), P.suggestForLandmark(map, { what: 'no such place' }) === 'interior:townhall' && !['cityhall', 'courthouse'].includes(kind) ? 'interior:townhall' : '', `${kind} has a place of its own`);
    assert.notEqual(P.landmarkWord(map, site), site.generated, `${kind} has a plain word`);
    assert.ok(OLD_LEVELS[kind], `${kind} has storeys`);
  }
  assert.equal(P.landmarkWord(town('grid', 3), { what: 'gas' }), 'Garage');
  assert.equal(P.landmarkWord(today(town('grid', 3)), { what: 'gas' }), 'Gas station');
  for (const layout of ['waterfront', 'tensor']) {
    const map = town(layout, 4), m = buildTownModel(map), places = townKeys.places(map, m, 0, SIZE);
    assert.ok(places.length >= 15 && places.every((p) => /^landmark:\d+:/.test(p.anchor)), `${layout}: ${places.length} landmarks to key`);
    for (const site of landmarkSites(map, m)) {
      const spot = P.spotAt(map, m, site.x, site.y, SIZE);
      if (m.buildings[m.buildings.findIndex((b) => b.landmark === site.generated)].poly) continue; // a lot's middle may lie outside an odd shape
      assert.equal(spot.value, P.suggestForLandmark(map, site), `${layout}: the ground under ${site.name}`);
    }
    for (const b of m.buildings) assert.ok(['brick', 'frame', 'stone', 'iron'].includes(builtOf(b)));
    assert.ok(canPopulate(m));
    const people = populateSuggestions(map, m, SIZE);
    assert.ok(people.some((s) => s.key === 'downtown:speakeasy') && people.some((s) => s.key === 'residential:doctor'), layout);
    assert.ok(!people.some((s) => /Homeowners|Realtor|Café owner/.test(s.title)));
    for (const s of people) assert.ok(s.name.trim() && s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1, `${s.key} ${s.name}`);
  }
  // open ground around the town
  const map = town('grid', 2), m = buildTownModel(map), on = (kind) => { const f = m.fields.find((o) => o.kind === kind); return f && P.spotAt(map, m, f.x, f.y, SIZE).value; };
  assert.equal(on('crop'), 'outdoor:farm'); assert.equal(on('cemetery'), 'outdoor:graveyard');
});

test('the era travels: new maps, maps opened from others, and the editor’s Years setting', async () => {
  const { newMapFrom, mapLabel, mapChoices, MAP_KINDS } = await load('maps/mapcore.js'), { drilledTownEra } = await load('maps/crossscale.js'), { setEra, townEraOf, guessPeriod } = await load('period.js'), P = await load('maps/placemaps.js');
  const made = newMapFrom('town:twenties');
  assert.deepEqual([made.params.era, made.params.years, made.params.modernTheme], ['modern', '1920s', 'atlas']);
  assert.equal(mapLabel(made), '1920s town map');
  assert.equal(mapLabel({ ...made, params: { ...made.params, modernLayout: 'tensor' } }), '1920s town map');
  for (const c of mapChoices()) if (c.kind !== 'image') assert.equal(mapLabel(newMapFrom(c.value)), c.label, c.value);
  // a town is whichever was chosen; the rest follow the world
  assert.equal(newMapFrom('town', { period: '1920s' }).params.era, undefined);
  assert.equal(newMapFrom('interior', { period: '1920s' }).params.era, 'modern');
  assert.equal(newMapFrom('outdoor', {}, '1920s').params.era, 'modern');
  const county = newMapFrom('region', { townEra: '1920s' });
  assert.deepEqual([county.params.era, county.params.townEra], ['modern', '1920s']);
  assert.equal(newMapFrom('world', { townEra: '1920s' }).params.townEra, undefined);
  // the Maps page's choice, the world's period, then the map's own word
  assert.equal(townEraOf({ period: '1920s' }), '1920s');
  assert.equal(townEraOf({}, '1920s'), '1920s');
  assert.equal(townEraOf({ townEra: 'historical' }, '1920s'), 'historical');
  assert.equal(townEraOf({ townEra: 'steampunk' }, 'fantasy'), 'historical');
  assert.equal(guessPeriod({ townEra: '1920s' }, []), '1920s');
  assert.equal(guessPeriod({ townEra: 'historical' }, []), 'fantasy');
  assert.equal(drilledTownEra({ params: { era: 'modern' } }, { townEra: '1920s' }), '1920s', 'a region of “1920s to today” takes the decade from the world');
  assert.equal(drilledTownEra({ params: { townEra: '1920s' } }, { townEra: 'modern' }), '1920s');
  assert.equal(P.modernPlaces({ kind: 'region', params: {} }, {}, '1920s'), true);
  assert.equal(P.modernPlaces({ kind: 'region', params: {} }, {}), false);
  assert.equal(P.modernPlaces(made, null), true);
  assert.deepEqual(setEra({ kind: 'dungeon', params: {} }, '1920s').params, {});
  assert.deepEqual(setEra({ kind: 'town', params: {} }, 'historical').params, {});
  // changing the years brings the look along, unless the GM chose night
  const spec = (key) => MAP_KINDS.town.params.find((s) => s.key === key), years = spec('years');
  const change = (p, to) => { p.years = to; years.adjust(p, {}); return p; };
  assert.equal(change({ era: 'modern' }, '1920s').modernTheme, 'atlas');
  assert.equal(change({ era: 'modern', modernTheme: 'night' }, '1920s').modernTheme, 'night');
  assert.equal(change({ era: 'modern', modernTheme: 'atlas', years: '1920s' }, '').modernTheme, 'day');
  assert.equal(change({ era: 'modern', modernLayout: 'sprawl' }, '1920s').modernLayout, 'auto');
  assert.ok(!('sprawl' in spec('modernLayout').options({ era: 'modern', years: '1920s' })) && 'sprawl' in spec('modernLayout').options({ era: 'modern' }));
  assert.ok(years.show({ era: 'modern' }) && !years.show({}));
});

test('names, maps and notes stay with their landmark when a town is laid out again', async () => {
  const { buildTownModel } = await load('maps/town.js'), { landmarkSites, keepTownPlaces } = await load('maps/crossscale.js'), { MAP_KINDS } = await load('maps/mapcore.js');
  assert.equal(MAP_KINDS.town.keepPlaces, keepTownPlaces);
  const map = { kind: 'town', seed: 'arkham', params: { era: 'modern', modernLayout: 'grid', size: 3 } }, was = buildTownModel(map);
  const site = (m, what, of = map) => landmarkSites(of, m).find((s) => s.what === what), street = (m, name) => m.streets.indexOf(name);
  for (const what of ['cityhall', 'police', 'library', 'motel']) assert.ok(site(was, what), what);
  map.placeNames = { [site(was, 'cityhall').place]: 'Arkham Town Hall', [site(was, 'library').place]: 'Orne Library', [site(was, 'motel').place]: 'Gable Motel', 99: 'Long gone' };
  map.streetNames = { [street(was, 'Main Street')]: 'Church Street' };
  map.scaleLinks = { [site(was, 'police').key]: 'precinct', 'landmark:77:nothing': 'orphan' };
  map.keys = { [site(was, 'library').key]: { block: 'b1' }, [site(was, 'motel').key]: { block: 'b2' } };
  const old = structuredClone(map); Object.assign(old.params, { years: '1920s', modernTheme: 'atlas' });
  const now = buildTownModel(old), lost = keepTownPlaces(old, was, now), again = buildTownModel(old);
  const name = (what) => site(again, what, old).name;
  assert.equal(name('cityhall'), 'Arkham Town Hall'); assert.equal(name('library'), 'Orne Library');
  assert.equal(name('police'), site(now, 'police', old).generated, 'nothing else is renamed');
  assert.equal(Object.keys(old.placeNames).length, 2);
  assert.deepEqual(old.streetNames, { [street(now, 'Main Street')]: 'Church Street' });
  assert.equal(old.scaleLinks[site(now, 'police', old).key], 'precinct');
  assert.equal(old.scaleLinks['landmark:77:nothing'], 'orphan', 'a record already orphaned is left alone');
  assert.deepEqual(old.keys[site(now, 'library', old).key], { block: 'b1' });
  assert.deepEqual(old.keys[site(was, 'motel').key], { block: 'b2' }, 'a note with nowhere to go keeps its record');
  assert.deepEqual(lost, { names: 2, links: 1 }, 'the motel’s name, one that had no place, and the motel’s note');
  // laid out the same way, nothing moves
  const same = structuredClone(map); keepTownPlaces(same, was, buildTownModel(same));
  assert.deepEqual([same.placeNames[site(was, 'motel').place], same.scaleLinks, same.keys], ['Gable Motel', map.scaleLinks, map.keys]);
  // older towns are matched by the names their places were given
  const fort = { kind: 'town', seed: 'keep', params: { generation: '1.8', layout: 'organic', size: 4 } }, a = buildTownModel(fort), first = landmarkSites(fort, a)[2];
  fort.placeNames = { [first.place]: 'The Broken Wheel' };
  const bigger = structuredClone(fort); bigger.params.size = 5;
  const b = buildTownModel(bigger); keepTownPlaces(bigger, a, b);
  const twin = landmarkSites(bigger, buildTownModel(bigger)).find((s) => s.name === 'The Broken Wheel');
  assert.ok(!twin || twin.generated === first.generated);
});
