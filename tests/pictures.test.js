'use strict';
// Maps made of the GM's own pictures (public/js/maps/picturemap.js, pictures.js):
// what players can be shown, the grid, notes and the VTT cut.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const PUBLIC = '/assets/reach/harbor.png', OWN = '/assets/reach/harbor-secret.png';
const mapOf = (more = {}, params = {}) => ({ kind: 'image', seed: 's', params, image: PUBLIC, imageSize: [1500, 1000], markers: [], labels: [], stamps: [], paths: [], ...more });

// just enough of a browser to see which pictures are drawn
function browser(missing = []) {
  const drawn = [], loads = [];
  const ctx = new Proxy({}, { get: (t, key) => (key in t ? t[key] : key === 'drawImage' ? (img) => drawn.push(img.url || 'canvas') : key === 'measureText' ? () => ({ width: 10 }) : () => {}), set: (t, key, v) => { t[key] = v; return true; } });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  globalThis.Image = class {
    set src(url) { this.url = url; loads.push(url); queueMicrotask(() => { if (missing.includes(url)) return this.onerror(); this.naturalWidth = 1500; this.naturalHeight = 1000; this.onload(); }); }
  };
  return { drawn, loads };
}

test('players are only ever drawn the picture for everyone', async () => {
  const { MAP_KINDS, renderMap, baseAnnotations } = await load('maps/mapcore.js'), { mapReady, picturesReady } = await load('maps/pictures.js');
  const { drawn } = browser();
  const both = mapOf({ gmImage: OWN }), mine = mapOf({ gmImage: OWN, image: undefined }), one = mapOf();
  assert.equal(picturesReady(both), false);
  await Promise.all([both, mine, one].map(mapReady));
  assert.equal(picturesReady(both), true);
  const pictures = (map, opts) => { drawn.length = 0; renderMap(document.createElement('canvas'), map, opts); return drawn.filter((d) => d !== 'canvas'); };
  assert.deepEqual(pictures(both, { gm: true }), [OWN]);
  assert.deepEqual(pictures(both, { gm: false }), [PUBLIC]);
  assert.deepEqual(pictures(both, {}), [PUBLIC], 'saying nothing never shows the GM’s');
  assert.deepEqual(pictures(mine, { gm: false }), [], 'an empty sheet');
  assert.deepEqual(pictures(one, { gm: true }), [PUBLIC]);
  // the drawing hook on its own fails closed too
  for (const opts of [undefined, {}, { gm: 1 }, baseAnnotations({ gm: false })]) { drawn.length = 0; MAP_KINDS.image.renderBase(both, null, 1, opts); assert.deepEqual(drawn, [PUBLIC]); }
});

test('only this app’s own image files are ever loaded, and a missing one does no harm', async () => {
  const { isPicture, loadPicture, mapReady, picturesReady } = await load('maps/pictures.js');
  const { loads } = browser(['/assets/reach/gone.png']);
  for (const bad of ['https://example.com/a.png', '//example.com/a.png', '/assets/reach/../x.png', '/assets/reach/a.png?x=1', '/assets/reach/sub/a.png', 'data:image/png;base64,AA', '/api/worlds', 'javascript:1', null, 5]) {
    assert.equal(isPicture(bad), false, String(bad));
    assert.equal(await loadPicture(bad), null);
  }
  assert.deepEqual(loads, []);
  const map = mapOf({ image: '/assets/reach/gone.png' });
  await mapReady(map);
  assert.equal(picturesReady(map), true, 'a missing picture is not waited for again');
});

test('the map takes the picture’s shape and the grid fits it', async () => {
  const { pictureSize, pictureModel } = await load('maps/picturemap.js');
  assert.deepEqual(pictureSize(mapOf()), [1200, 800]);
  assert.deepEqual(pictureSize(mapOf({ imageSize: [1000, 2000] })), [600, 1200]);
  assert.deepEqual(pictureSize({ kind: 'image' }), [1200, 800], 'before there is one');
  assert.deepEqual(pictureSize(mapOf({ imageSize: ['x', -4] })), [1200, 800]);
  assert.deepEqual(pictureSize(mapOf({ imageSize: [99999, 1] })), [1200, 200]);
  const square = pictureModel(mapOf({}, { grid: 'square', across: 24 }));
  assert.deepEqual([square.cell, square.cols, square.rows], [50, 24, 16]);
  const slid = pictureModel(mapOf({}, { grid: 'square', across: 24, gridX: 0.5, gridY: 0.2 }));
  assert.deepEqual([slid.x0, Math.round(slid.y0), slid.cols, slid.rows], [25, 10, 23, 15]);
  for (const grid of ['hex', 'hexp']) assert.ok(pictureModel(mapOf({}, { grid, across: 20 })).cell > 20);
  assert.equal(pictureModel(mapOf({}, { grid: 'constructor', across: 'lots' })).type, 'none');
});

test('notes sit where the GM clicks and can carry the number printed there', async () => {
  const { pictureKeys, resolveKeys, anchorFallbackLabel } = await load('maps/mapkeys.js'), { MAP_KINDS } = await load('maps/mapcore.js');
  const map = mapOf(), kind = MAP_KINDS.image, model = kind.buildModel(map), size = kind.size(map);
  const first = pictureKeys.at(map, model, 0, 300, 200, size);
  assert.deepEqual([first.anchor, first.label], ['pin:0.2500,0.2500', 'Note 1']);
  map.keys = { [first.anchor]: { block: 'a' } };
  assert.equal(pictureKeys.at(map, model, 0, 306, 204, size).anchor, first.anchor, 'a click on a note finds it');
  const second = pictureKeys.at(map, model, 0, 900, 600, size);
  assert.equal(second.label, 'Note 2');
  map.keys[second.anchor] = { block: 'b', name: '12b' };
  map.keys['pin:0.9000,0.1000'] = { block: 'c', name: 'Chapel' };
  const { placed, unplaced } = resolveKeys(map, kind, () => model);
  assert.deepEqual(placed.map((p) => p.place.label), ['Note 1', 'Chapel', '12b']);
  assert.equal(unplaced.length, 0);
  assert.equal(pictureKeys.locate(map, model, 0, 'pin:7,1', size), null);
  assert.ok(anchorFallbackLabel('pin:0.1,0.1'));
});

test('a virtual tabletop gets whole squares and the walls drawn on the picture', async () => {
  const { supportsUniversalVtt, universalVttGeometry, buildUniversalVtt, pictureFrame } = await load('maps/uvtt.js');
  const wall = (pts, more = {}) => ({ id: 'w', style: 'wall', pts, ...more });
  const map = mapOf({ paths: [wall([[0.5, 0.25], [0.5, 0.75]]), wall([[0, 0], [1, 1]], { secret: true }), { id: 'r', style: 'road', pts: [[0, 0], [1, 1]] }] }, { grid: 'square', across: 24, gridX: 0.5 });
  assert.equal(supportsUniversalVtt(mapOf()), false, 'no squares yet');
  assert.throws(() => universalVttGeometry(mapOf()));
  assert.ok(supportsUniversalVtt(map));
  const player = universalVttGeometry(map, { gm: false }), gm = universalVttGeometry(map, { gm: true });
  assert.deepEqual(player.lineOfSight, [[{ x: 11.5, y: 4 }, { x: 11.5, y: 12 }]]);
  assert.equal(gm.lineOfSight.length, 2, 'secret walls are for the GM’s file');
  const frame = pictureFrame(map, 2), file = buildUniversalVtt(map, 'AAAA', { scale: 2, gm: false });
  assert.deepEqual([frame.x, frame.w, frame.pixels, frame.width, frame.height], [25, 1150, 100, 2300, 1600]);
  assert.deepEqual([file.resolution.map_size.x, file.resolution.map_size.y, file.resolution.pixels_per_grid], [23, 16, 100]);
  assert.equal(pictureFrame({ kind: 'dungeon' }), null);
});

test('the player wiki never names the GM’s picture, and the safety check notices a reused one', async () => {
  const { projectPlayerWorld } = await load('projection.js'), { safetyCheck } = await load('safety.js');
  const world = { name: 'Reach', types: { location: { label: 'Location', plural: 'Locations' } } };
  const harbor = { id: 'harbor', name: 'Harbor', type: 'location', tags: [], fields: {}, blocks: [], relations: [], map: mapOf({ gmImage: OWN }) };
  const proj = projectPlayerWorld({ world, worldId: 'reach', entities: [harbor] });
  assert.ok([...proj.needs.values()].some((n) => n.kind === 'map'));
  assert.ok(!JSON.stringify([proj, [...proj.needs]]).includes('harbor-secret'));
  assert.equal(safetyCheck({ worldId: 'reach', entities: [harbor] }).length, 0);
  const inn = { ...harbor, id: 'inn', name: 'Inn', image: 'harbor-secret.png', map: null };
  const found = safetyCheck({ worldId: 'reach', entities: [harbor, inn] });
  assert.equal(found.length, 1);
  assert.match(found[0].message, /only you see/);
});
