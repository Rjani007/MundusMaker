'use strict';
// Outdoor encounter maps (public/js/maps/outdoor*.js): every place lays out,
// everything it names can be reached, and painting, keys and VTT walls follow.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const walk = (site, m, from) => {
  const seen = new Uint8Array(m.grid.length), queue = [from];
  seen[from] = 1;
  for (const i of queue) for (const j of site.beside(i, m.cols, m.rows)) if (!seen[j] && site.walkable(m.grid[j])) { seen[j] = 1; queue.push(j); }
  return seen;
};
const mapOf = (params, seed = 'field') => ({ kind: 'outdoor', seed, params });

test('every place builds in both eras and sizes, with named spots people can reach', async () => {
  const plans = await load('maps/outdoorplans.js'), site = await load('maps/outdoorsite.js'), { SCENES } = await load('maps/outdoorscenes.js');
  assert.ok(Object.keys(SCENES).length >= 19);
  for (const [place, scene] of Object.entries(SCENES)) for (const era of ['historical', 'modern']) {
    if (scene.only && scene.only !== era) continue;
    for (const [cols, rows] of [[40, 28], [24, 36]]) for (const seed of ['a', 'b']) {
      const m = plans.outdoorModel(mapOf({ place, era, cols, rows }, seed)), at = `${place} ${era} ${cols}x${rows} ${seed}`;
      assert.equal(m.grid.length, cols * rows, at);
      assert.ok(m.rooms.length >= 2, `${at}: ${m.rooms.map((r) => r.name)}`);
      assert.equal(new Set(m.rooms.map((r) => r.name)).size, m.rooms.length, `${at}: names repeat`);
      assert.ok(m.rooms.every((r) => !r.name.includes('@')), at);
      const goals = m.spots.filter((q) => m.grid[Math.floor(q.y) * cols + Math.floor(q.x)] !== site.BUILDING).map((q) => site.nearestOpen(m, q.x, q.y));
      for (const b of m.roofs) if (b.door) goals.push(b.door[1] * cols + b.door[0]);
      const seen = walk(site, m, goals[0]);
      assert.ok(goals.every((i) => seen[i]), `${at}: somewhere is cut off`);
      for (const q of m.furniture) {
        const { bw, bh } = site.sizeOf(q.kind, q.rot, q.w, q.d);
        assert.ok(q.x < cols && q.y < rows && q.x + bw > 0 && q.y + bh > 0, `${at}: ${q.kind} stands off the page`);
      }
    }
  }
});

test('a seed always gives the same place, and looks change nothing in it', async () => {
  const { outdoorModel } = await load('maps/outdoorplans.js');
  const shape = (m) => JSON.stringify([[...m.grid], m.furniture, m.roofs, m.rooms]);
  const first = outdoorModel(mapOf({ place: 'camp' }));
  for (let k = 0; k < 10; k++) outdoorModel(mapOf({ place: 'farm' }, `x${k}`)); // push it out of the short memory
  assert.equal(shape(outdoorModel(mapOf({ place: 'camp' }))), shape(first));
  assert.notEqual(shape(outdoorModel(mapOf({ place: 'camp' }, 'other'))), shape(first));
  const night = outdoorModel(mapOf({ place: 'camp', time: 'night', ground: 'dry' }));
  assert.deepEqual([...night.grid], [...first.grid]);
  assert.deepEqual(night.furniture, first.furniture);
});

test('painted squares are kept, clear what stood on them and roof what the GM builds', async () => {
  const plans = await load('maps/outdoorplans.js'), site = await load('maps/outdoorsite.js');
  const map = mapOf({ place: 'camp' }), m = plans.outdoorModel(map), { cols, rows } = m;
  const tent = m.furniture.find((q) => q.kind === 'tent');
  assert.ok(tent);
  assert.equal(plans.paintSquare(m, tent.x, tent.y, site.WALL), true);
  assert.equal(plans.paintSquare(m, tent.x, tent.y, site.WALL), false, 'nothing changed the second time');
  for (let y = 1; y < 4; y++) for (let x = 1; x < 6; x++) plans.paintSquare(m, x, y, site.BUILDING);
  map.grid = plans.outdoorToString(m.grid, cols, rows);
  const again = plans.outdoorModel(map);
  assert.deepEqual([...again.grid], [...m.grid]);
  assert.ok(!again.furniture.some((q) => q.kind === 'tent' && q.x === tent.x && q.y === tent.y), 'a wall replaced the tent');
  const roofed = new Uint8Array(cols * rows);
  for (const b of again.roofs) for (let y = Math.max(0, b.y); y < Math.min(rows, b.y + b.h); y++) for (let x = Math.max(0, b.x); x < Math.min(cols, b.x + b.w); x++) roofed[y * cols + x]++;
  again.grid.forEach((v, i) => assert.equal(roofed[i], v === site.BUILDING ? 1 : 0, 'one roof over each building square'));
  assert.deepEqual([...plans.outdoorFromString('?'.repeat(cols * rows), cols, rows)].filter(Boolean), [], 'squares from a newer version read as open ground');
});

test('notes hang on named spots or on any square, and stay there', async () => {
  const { outdoorKeys, anchorFallbackLabel } = await load('maps/mapkeys.js'), { outdoorModel, squareName } = await load('maps/outdoorplans.js');
  const map = mapOf({ place: 'crossroads' }), m = outdoorModel(map), C = 26;
  const spot = outdoorKeys.places(map, m, 0, C)[0];
  assert.equal(outdoorKeys.at(map, m, 0, spot.x, spot.y, C).anchor, spot.anchor);
  assert.equal(outdoorKeys.locate(map, m, 0, spot.anchor, C).label, spot.label);
  assert.equal(squareName(10, 8), 'K9');
  assert.equal(squareName(27, 0), 'AB1');
  const plain = outdoorKeys.locate(map, m, 0, 'square:0,0', C);
  assert.equal(plain.label, 'Square A1');
  assert.equal(outdoorKeys.locate(map, m, 0, 'square:99,2', C), null, 'off the page: the note waits as unplaced');
  assert.equal(outdoorKeys.locate(map, m, 0, 'room:0:1,1', C), null);
  assert.equal(anchorFallbackLabel('square:10,8'), 'Square K9');
  const other = outdoorModel(mapOf({ place: 'farm' }, 'later'));
  assert.equal(outdoorKeys.locate(map, other, 0, spot.anchor, C).anchor.startsWith('square:'), true);
});

test('VTT files get sight walls round crags and houses, and lamps after dark', async () => {
  const { universalVttGeometry, outdoorSight, supportsUniversalVtt } = await load('maps/uvtt.js'), { outdoorModel, outdoorLights } = await load('maps/outdoorplans.js'), site = await load('maps/outdoorsite.js');
  const grid = new Uint8Array(36);
  for (const i of [7, 8, 13, 14]) grid[i] = site.ROCK; // a 2 × 2 crag
  for (const i of [27, 28]) grid[i] = site.WALL;
  const lines = outdoorSight({ grid, cols: 6, rows: 6 });
  assert.equal(lines.length, 5, JSON.stringify(lines));
  const edge = new Uint8Array(36).fill(site.ROCK);
  assert.deepEqual(outdoorSight({ grid: edge, cols: 6, rows: 6 }), [], 'the page’s own edge is no wall');
  const map = mapOf({ place: 'street', era: 'modern', time: 'night' });
  assert.ok(supportsUniversalVtt(map));
  const geometry = universalVttGeometry(map);
  assert.ok((geometry.lineOfSight || geometry.line_of_sight).length > 8);
  assert.ok(outdoorLights(outdoorModel(map)).length > 5);
  assert.deepEqual(outdoorLights(outdoorModel(mapOf({ place: 'street', era: 'modern' }))), []);
});

test('the new-map menu offers outdoor maps and matches the world’s era', async () => {
  const core = await load('maps/mapcore.js'), { outdoorPlaces } = await load('maps/outdoorplans.js');
  assert.ok(core.mapChoices().some((c) => c.value === 'outdoor'));
  const plain = core.newMapFrom('outdoor', {});
  assert.equal(core.mapLabel(plain), 'Outdoor map');
  assert.equal(plain.params.era, undefined);
  const modern = core.newMapFrom('outdoor', { townEra: 'modern' });
  assert.equal(modern.params.era, 'modern');
  assert.equal(core.mapLabel(modern), 'Modern outdoor map');
  assert.equal(core.mapLabel({ kind: 'interior', params: { era: 'modern', building: 'police' } }), 'Modern building map');
  assert.equal(core.mapLabel({ kind: 'town', params: { era: 'modern' } }), 'Modern town map');
  assert.equal(core.mapLabel({ kind: 'dungeon', params: {} }), 'Dungeon map');
  const listed = (era) => outdoorPlaces({ era }).flatMap((g) => Object.keys(g.options));
  assert.ok(listed('modern').includes('railyard') && !listed('historical').includes('railyard'));
  // the rail yard has no older self, so changing the era picks another place
  const yard = { place: 'railyard', era: 'historical' };
  core.MAP_KINDS.outdoor.params.find((s) => s.key === 'era').adjust(yard);
  assert.ok(listed('historical').includes(yard.place));
});
