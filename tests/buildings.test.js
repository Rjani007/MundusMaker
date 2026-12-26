// Building maps with real floor plans (buildingplans.js and friends): every
// type, every floor. Pixels are checked by eye; these check the plans.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');

const WALL = 0, FLOOR = 1, DOOR = 2, WINDOW = 3, DOWN = 4, UP = 5, OUT = 6, SECRET = 7;
const passable = (v) => v === FLOOR || v === DOOR || v === DOWN || v === UP || v === SECRET;

function mapOf(type, B, seed, extra = {}) {
  const t = B[type];
  return { kind: 'interior', seed, grid: null, params: { generation: '1.8', plan: 'building', building: type, cols: t.size[0], rows: t.size[1], floors: t.floors.length, furnished: true, ...extra } };
}
const around = (i, cols, n) => [i % cols ? i - 1 : -1, i % cols < cols - 1 ? i + 1 : -1, i - cols, i + cols].filter((j) => j >= 0 && j < n);

test('every building type plans every floor: rooms joined, stairs paired, no cellar windows', async () => {
  const { BUILDINGS, buildingModel } = await load('maps/buildingplans.js');
  for (const type of Object.keys(BUILDINGS)) for (const era of ['historical', 'modern']) for (const seed of ['a', 'b7']) {
    const map = mapOf(type, BUILDINGS, seed, { era });
    const floors = BUILDINGS[type].floors.map((_, level) => buildingModel(map, level));
    const at = `${type} ${era} ${seed}`;
    // walk the whole building from outside, through secret doors and stairs
    const seen = floors.map((f) => new Uint8Array(f.grid.length)), queue = [];
    const visit = (n, i) => { if (!seen[n][i]) { seen[n][i] = 1; queue.push([n, i]); } };
    floors[0].grid.forEach((v, i) => { if (passable(v) && around(i, floors[0].cols, floors[0].grid.length).some((j) => floors[0].grid[j] === OUT)) visit(0, i); });
    while (queue.length) {
      const [n, i] = queue.pop(), f = floors[n];
      for (const j of around(i, f.cols, f.grid.length)) if (passable(f.grid[j])) visit(n, j);
      if (f.grid[i] === UP || f.grid[i] === DOWN) floors.forEach((g, m) => { if (m !== n && g.grid[i] === (f.grid[i] === UP ? DOWN : UP)) visit(m, i); });
    }
    floors.forEach((f, n) => {
      assert.ok(f.rooms.length, `${at}: floor ${n} has rooms`);
      for (const r of f.rooms) assert.ok(r.cells.some(([x, y]) => seen[n][y * f.cols + x]), `${at}: ${r.name} on floor ${n} can be reached`);
      if (f.under) assert.ok(!f.grid.includes(WINDOW), `${at}: no windows below ground`);
      for (const s of f.stairs) for (const i of s.cells) {
        const other = floors[s.to].grid[i];
        assert.equal(other, f.grid[i] === UP ? DOWN : UP, `${at}: stairs on floor ${n} meet floor ${s.to}`);
      }
    });
  }
});

test('furniture stands on floor, never on a door, the stairs or another piece', async () => {
  const { BUILDINGS, buildingModel } = await load('maps/buildingplans.js');
  for (const type of Object.keys(BUILDINGS)) for (const seed of ['a', 'q2']) BUILDINGS[type].floors.forEach((_, level) => {
    const f = buildingModel(mapOf(type, BUILDINGS, seed), level), taken = new Map();
    for (const p of f.furniture) {
      const [w, d] = p.rot % 2 ? [p.d, p.w] : [p.w, p.d];
      for (let y = p.y; y < p.y + d; y++) for (let x = p.x; x < p.x + w; x++) {
        const i = y * f.cols + x;
        assert.equal(f.grid[i], FLOOR, `${type} floor ${level}: ${p.kind} stands on floor`);
        if (p.flat) continue;
        assert.ok(!taken.has(i), `${type} floor ${level}: ${p.kind} overlaps ${taken.get(i)}`);
        taken.set(i, p.kind);
      }
    }
    // every door still opens onto a clear square on each side
    f.grid.forEach((v, i) => {
      if (v !== DOOR && v !== SECRET) return;
      for (const j of around(i, f.cols, f.grid.length)) if (f.grid[j] === FLOOR) assert.ok(!taken.has(j), `${type} floor ${level}: ${taken.get(j)} blocks a door`);
    });
  });
});

test('the same seed gives the same building, and adding a floor never changes the others', async () => {
  const { BUILDINGS, buildingModel } = await load('maps/buildingplans.js');
  for (const type of ['tavern', 'manor', 'hotel', 'speakeasy', 'church']) {
    const map = mapOf(type, BUILDINGS, 'same');
    assert.deepEqual(buildingModel(map, 0), buildingModel(structuredClone(map), 0));
    assert.notDeepEqual(buildingModel(map, 0).grid, buildingModel({ ...map, seed: 'other' }, 0).grid);
  }
  for (const type of Object.keys(BUILDINGS)) for (let floors = 1; floors < BUILDINGS[type].floors.length; floors++) for (let level = 0; level < floors; level++) {
    const map = mapOf(type, BUILDINGS, 'same', { floors }), before = buildingModel(map, level), after = buildingModel({ ...map, params: { ...map.params, floors: floors + 1 } }, level);
    after.grid.forEach((v, i) => { if (v !== before.grid[i]) assert.ok((v === UP || v === DOWN) && before.grid[i] === FLOOR, `${type}: only stairs appear when a floor is added`); });
    assert.deepEqual(before.rooms.map((r) => r.name), after.rooms.map((r) => r.name));
  }
});

test('painted walls split and merge rooms, and survive a round trip', async () => {
  const { BUILDINGS, buildingModel, planToString, planFromString } = await load('maps/buildingplans.js');
  const { MAP_KINDS } = await load('maps/mapcore.js');
  const map = mapOf('house', BUILDINGS, 'paint'), kind = MAP_KINDS.interior;
  const before = buildingModel(map, 0);
  const big = [...before.rooms].sort((a, b) => b.cells.length - a.cells.length)[0];
  const mid = Math.round((big.x0 + big.x1) / 2);
  for (let y = big.y0; y <= big.y1; y++) kind.paintCell(map, buildingModel(map, 0), mid, y, 'wall');
  const after = buildingModel(map, 0);
  assert.equal(after.rooms.length, before.rooms.length + 1);
  assert.ok(after.rooms.some((r) => r.name === big.name), 'the larger part keeps its name');
  assert.deepEqual(planFromString(planToString(after.grid, after.cols, after.rows), after.cols, after.rows), after.grid);
  assert.equal(buildingModel(map, 1).rooms.length, buildingModel({ ...map, grid: null }, 1).rooms.length, 'other floors are left alone');
  map.grid = Array.from({ length: after.rows }, () => '#'.repeat(after.cols)).join('\n');
  assert.deepEqual(buildingModel(map, 0).rooms.filter((r) => r.cells.length), []);
});

test('players never learn of rooms behind a secret door: view, floors, key, overlay or VTT file', async () => {
  const { BUILDINGS, buildingModel, playerView } = await load('maps/buildingplans.js');
  const { mapLevels, mapKeyRows, hiddenSpots } = await load('projection.js');
  const { universalVttGeometry } = await load('maps/uvtt.js');
  for (const seed of ['one', 'two', 'three']) {
    const map = mapOf('speakeasy', BUILDINGS, seed), m = buildingModel(map, 0), seen = playerView(m);
    assert.ok(m.hidden.length, 'the bar is hidden');
    assert.ok(!seen.grid.includes(SECRET));
    for (const n of m.hidden) {
      assert.equal(seen.rooms[n].name, '');
      for (const [x, y] of m.rooms[n].cells) assert.equal(seen.grid[y * m.cols + x], WALL);
      assert.ok(!seen.furniture.some((p) => m.rooms[n].cells.some(([x, y]) => p.x === x && p.y === y)));
    }
    assert.deepEqual(mapLevels(map, true).map((f) => f.name), ['Ground floor', 'Cellar']);
    assert.deepEqual(mapLevels(map, false).map((f) => f.name), ['Ground floor']);
    const [hx, hy] = m.rooms[m.hidden[0]].cells[0], open = m.rooms.findIndex((r, i) => !m.hidden.includes(i)), [ox, oy] = m.rooms[open].cells[0];
    const spot = (x, y, label, level) => ({ id: label, x: (x + 0.5) / m.cols, y: (y + 0.5) / m.rows, label, ...(level ? { level } : {}) });
    map.markers = [spot(hx, hy, 'In the bar'), spot(ox, oy, 'In the shop'), spot(ox, oy, 'In the cellar', 1)];
    const rows = (gm) => mapKeyRows(map, { gm, entities: [], byId: new Map() }).rows.map((r) => r.label);
    assert.deepEqual(rows(true), ['In the bar', 'In the shop', 'In the cellar']);
    assert.deepEqual(rows(false), ['In the shop']);
    const hides = hiddenSpots(map, false);
    assert.ok(hides({ pts: [[(ox + 0.5) / m.cols, (oy + 0.5) / m.rows], [(hx + 0.5) / m.cols, (hy + 0.5) / m.rows]] }), 'a route into the room is hidden too');
    assert.ok(!hiddenSpots(map, true)(map.markers[0]));
    const gm = universalVttGeometry(map, { gm: true }), player = universalVttGeometry(map, { gm: false });
    assert.ok(player.portals.length < gm.portals.length, 'the player file has no secret door');
  }
  // the safety check reads the same rule: a name in the hidden bar is no leak
  const { safetyCheck } = await load('safety.js');
  const club = mapOf('speakeasy', BUILDINGS, 'one'), plan = buildingModel(club, 0), boss = { id: 'boss', name: 'Dutch Kessler', gmOnly: true, blocks: [] };
  const mark = (n) => { const [x, y] = plan.rooms[n].cells[0]; return { id: `k${n}`, x: (x + 0.5) / plan.cols, y: (y + 0.5) / plan.rows, label: 'Dutch Kessler' }; };
  const found = (n) => safetyCheck({ worldId: 'w', entities: [boss, { id: 'club', name: 'The shop', blocks: [], map: { ...club, markers: [mark(n)] } }] }).length;
  assert.equal(found(plan.hidden[0]), 0);
  assert.equal(found(plan.rooms.findIndex((r, i) => !plan.hidden.includes(i))), 1);
  // the usual case: nothing is secret, nothing is hidden
  const house = mapOf('house', BUILDINGS, 'x');
  assert.deepEqual(mapLevels(house, false), mapLevels(house, true));
});

test('VTT walls run along the drawn walls and stop at doors; railings block nothing', async () => {
  const { BUILDINGS, buildingModel } = await load('maps/buildingplans.js');
  const { planGeometry } = await load('maps/uvtt.js');
  const plan = (rows, rail = []) => ({ cols: rows[0].length, rows: rows.length, grid: Uint8Array.from([...rows.join('')].map((c) => '#.DW><,S'.indexOf(c))), surface: Object.assign([], Object.fromEntries(rail.map((i) => [i, 'rail']))) });
  const g = planGeometry(plan(['#####', '#...#', '#D###', '#...#', '#####']));
  assert.deepEqual(g.portals.map((p) => p.bounds), [[{ x: 1, y: 2.5 }, { x: 2, y: 2.5 }]]);
  const inner = g.lineOfSight.filter(([a, b]) => a.y === 2.5 && b.y === 2.5);
  assert.deepEqual(inner, [[{ x: 0.5, y: 2.5 }, { x: 1, y: 2.5 }], [{ x: 2, y: 2.5 }, { x: 4.5, y: 2.5 }]]);
  const railed = planGeometry(plan(['#####', '#...#', '#####', '#...#', '#####'], [11, 12, 13]));
  assert.ok(!railed.lineOfSight.some(([a, b]) => a.y === 2.5 && b.y === 2.5));
  for (const type of Object.keys(BUILDINGS)) {
    const f = buildingModel(mapOf(type, BUILDINGS, 'v'), 0), geometry = planGeometry(f);
    assert.equal(geometry.portals.length, f.grid.filter((v) => v === DOOR || v === SECRET).length);
    for (const [a, b] of geometry.lineOfSight) assert.ok(a.x === b.x || a.y === b.y);
  }
});

test('settings follow the building: usual size, floors on offer, period', async () => {
  const { MAP_KINDS, newMap, newMapFrom } = await load('maps/mapcore.js');
  const { BUILDINGS } = await load('maps/buildingplans.js');
  const spec = (key) => MAP_KINDS.interior.params.find((s) => s.key === key);
  const map = newMap('interior');
  assert.equal(map.params.plan, 'building');
  const before = { ...map.params };
  map.params.building = 'hotel';
  spec('building').adjust(map.params, before);
  assert.deepEqual([map.params.cols, map.params.rows], BUILDINGS.hotel.size);
  assert.equal(Object.keys(spec('floors').options(map.params)).length, BUILDINGS.hotel.floors.length);
  assert.equal(spec('era').show(map.params), false, 'a hotel is always modern');
  assert.equal(spec('era').show({ ...map.params, building: 'house' }), true);
  const offered = spec('building').options(map.params).flatMap((g) => Object.keys(g.options));
  assert.deepEqual([...offered].sort(), Object.keys(BUILDINGS).sort());
  assert.equal(newMapFrom('interior', { townEra: 'modern' }).params.era, 'modern');
  assert.equal(newMapFrom('interior', {}).params.era, undefined);
  // a map from before keeps its corridor plan and its own list of types
  const old = { kind: 'interior', seed: 'o', params: { building: 'inn', cols: 24, rows: 16, furnished: true, generation: '1.8' } };
  assert.equal(MAP_KINDS.interior.buildModel(old).plan, undefined);
  assert.equal(MAP_KINDS.interior.levelCount(old), 1);
  assert.equal(Array.isArray(spec('building').options(old.params)), false);
});

test('rooms can carry a GM note that follows them, and a placed piece keeps its size', async () => {
  const { BUILDINGS, buildingModel } = await load('maps/buildingplans.js');
  const { MAP_KINDS, newStamp, stampReach, stampLabel } = await load('maps/mapcore.js');
  const { resolveKeys, keySpace } = await load('maps/mapkeys.js');
  const map = mapOf('tavern', BUILDINGS, 'notes'), kind = MAP_KINDS.interior, model = buildingModel(map, 1);
  const places = kind.keys.places(map, model, 1, keySpace(kind, map));
  assert.equal(places.length, model.rooms.length);
  assert.ok(places.every((p) => p.title && p.label === `${p.n}. ${p.title}`));
  map.keys = { [places[2].anchor]: { block: 'b1' } };
  const { placed, unplaced } = resolveKeys(map, kind, (level) => buildingModel(map, level));
  assert.equal(unplaced.length, 0);
  assert.equal(placed[0].place.title, places[2].title);
  const bed = newStamp(0.5, 0.5, { kind: 'piece:doublebed', rot: 90 });
  assert.deepEqual([bed.kind, bed.rot, stampLabel(bed.kind)], ['piece:doublebed', 90, 'Double bed']);
  assert.deepEqual(stampReach(bed, map), [26, 26]);
  assert.equal(newStamp(0, 0, { kind: 'piece:nonsense' }).kind, 'house');
});
