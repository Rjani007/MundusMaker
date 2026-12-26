// Furnished dungeons (dungeonplans.js and friends): every style, every
// arrangement. Pixels are checked by eye; these check the plans.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');

const SOLID = 0, FLOOR = 1, DOOR = 2, DOWN = 3, UP = 4, SECRET = 5, WATER = 6, CHASM = 7;
const open = (v) => v !== SOLID && v !== SECRET && v !== CHASM;

const mapOf = (seed, params = {}) => ({ kind: 'dungeon', seed, grid: null, params: { generation: '1.8', plan: 'full', ...params } });
const around = (i, cols, n) => [i % cols ? i - 1 : -1, i % cols < cols - 1 ? i + 1 : -1, i - cols, i + cols].filter((j) => j >= 0 && j < n);
const everyPlan = async () => {
  const { DELVE_STYLES, arrangements } = await load('maps/dungeonplans.js');
  return Object.keys(DELVE_STYLES).flatMap((style) => Object.keys(arrangements({ style })).filter((key) => key !== 'auto').map((arrange) => ({ style, arrange })));
};
/** Every cell the party can come to from the way in, stairs and all. */
function walkAll(floors, secrets) {
  const seen = floors.map((f) => new Uint8Array(f.grid.length)), queue = [], ok = (v) => open(v) || (secrets && v === SECRET);
  const visit = (n, i) => { if (!seen[n][i]) { seen[n][i] = 1; queue.push([n, i]); } };
  const e = floors[0].entrance;
  if (e) visit(0, e.y * floors[0].cols + e.x);
  while (queue.length) {
    const [n, i] = queue.pop(), f = floors[n];
    for (const j of around(i, f.cols, f.grid.length)) if (ok(f.grid[j])) visit(n, j);
    if (f.grid[i] === DOWN && floors[n + 1]?.grid[i] === UP) visit(n + 1, i);
    if (f.grid[i] === UP && floors[n - 1]?.grid[i] === DOWN) visit(n - 1, i);
  }
  return seen;
}

test('every arrangement can be walked from the way in, stairs meet, and pieces stand on floor', async () => {
  const { delveModel } = await load('maps/dungeonplans.js');
  for (const plan of await everyPlan()) for (const [seed, more] of [['a', { levels: 2 }], ['b7', { cols: 30, rows: 22, rooms: 6, water: 'flooded', state: 'ruin' }], ['c', { cols: 20, rows: 15, rooms: 4, levels: 2, state: 'kept' }]]) {
    const at = `${plan.style}/${plan.arrange} ${seed}`, map = mapOf(seed, { ...plan, ...more });
    const floors = Array.from({ length: more.levels || 1 }, (_, n) => delveModel(map, n));
    assert.ok(floors[0].entrance, `${at}: there is a way in`);
    const seen = walkAll(floors, true);
    floors.forEach((f, n) => {
      f.grid.forEach((v, i) => { if (open(v)) assert.ok(seen[n][i], `${at}: level ${n + 1} is cut off at ${i % f.cols},${(i / f.cols) | 0}`); });
      const rooms = f.rooms.filter((r) => !r.passage);
      assert.ok(rooms.length >= 2, `${at}: level ${n + 1} has rooms`);
      assert.deepEqual(rooms.map((r) => r.id).sort((a, b) => a - b), rooms.map((_, k) => k + 1));
      assert.ok(rooms.every((r) => r.name), `${at}: every room has a use`);
      for (const q of f.stairs) for (const i of q.cells) if (n || !q.up) assert.equal(floors[n + (q.up ? -1 : 1)].grid[i], q.up ? DOWN : UP, `${at}: stairs meet`);
      const taken = new Map();
      for (const p of f.furniture) {
        if (p.inwall) { assert.equal(f.grid[p.y * f.cols + p.x], SOLID, `${at}: ${p.kind} is cut into rock`); continue; }
        const [w, d] = p.rot % 2 ? [p.d, p.w] : [p.w, p.d];
        for (let y = p.y; y < p.y + d; y++) for (let x = p.x; x < p.x + w; x++) {
          const i = y * f.cols + x;
          assert.ok(p.kind === 'timber' ? open(f.grid[i]) : f.grid[i] === FLOOR, `${at}: ${p.kind} stands on floor`);
          if (p.flat || p.soft || p.wall) continue;
          assert.ok(!taken.has(i), `${at}: ${p.kind} overlaps ${taken.get(i)}`);
          taken.set(i, p.kind);
        }
      }
    });
  }
});

test('the same seed gives the same dungeon, another level never changes the ones above, and furniture can go', async () => {
  const { delveModel } = await load('maps/dungeonplans.js');
  for (const style of ['rooms', 'caves', 'crypt', 'temple', 'mine', 'sewer', 'prison']) {
    const map = mapOf('same', { style });
    assert.deepEqual(delveModel(map, 0), delveModel(structuredClone(map), 0));
    assert.notDeepEqual(delveModel(map, 0).grid, delveModel({ ...map, seed: 'other' }, 0).grid);
    const deeper = delveModel(mapOf('same', { style, levels: 2 }), 0), before = delveModel(map, 0);
    deeper.grid.forEach((v, i) => { if (v !== before.grid[i]) assert.equal(v, DOWN, `${style}: only the stairs down are new`); });
    assert.deepEqual(deeper.rooms.map((r) => r.name), before.rooms.map((r) => r.name));
    const bare = delveModel(mapOf('same', { style, furnished: false }), 0);
    assert.deepEqual(bare.grid, before.grid);
    assert.equal(bare.furniture.length, 0);
  }
});

test('settings hold: a dry dungeon has no pools, a swept one no wrecks, no hidden rooms when they are off', async () => {
  const { delveModel, fitDelve, newDelveParams } = await load('maps/dungeonplans.js');
  for (const plan of await everyPlan()) {
    const kept = delveModel(mapOf('set', { ...plan, state: 'kept', water: 'dry', vaults: false }), 0);
    assert.ok(!kept.grid.includes(SECRET) && !kept.hidden.size);
    assert.ok(!kept.rooms.some((r) => /Collapsed room|Flooded|Spider|Lake|pool/i.test(r.name)), `${plan.style}: ${kept.rooms.map((r) => r.name)}`);
    if (plan.style !== 'sewer' && plan.arrange !== 'river') assert.ok(!kept.grid.includes(WATER), `${plan.style}/${plan.arrange} is dry`);
  }
  // cells and other private rooms are dead ends
  for (const seed of ['p1', 'p2', 'p3']) for (const arrange of ['block', 'tower', 'packed']) {
    const f = delveModel(mapOf(seed, { style: 'prison', arrange }), 0);
    for (const r of f.rooms.filter((q) => q.name === 'Cell')) {
      const mine = new Set(r.cells.map(([x, y]) => y * f.cols + x));
      assert.ok(new Set([...mine].flatMap((i) => around(i, f.cols, f.grid.length)).filter((j) => open(f.grid[j]) && !mine.has(j))).size <= 1, `${seed} ${arrange}: a cell has one door`);
    }
  }
  const params = { ...newDelveParams(), generation: '1.8', style: 'temple', arrange: 'axis' };
  fitDelve(Object.assign(params, { style: 'caves' }));
  assert.equal(params.arrange, undefined, 'an arrangement goes with its style');
  fitDelve(Object.assign(params, { plan: 'plain', style: 'prison' }));
  assert.equal(params.style, 'rooms', 'plain layouts know no prison');
});

test('painting: walls split and join rooms, new ground becomes a room, water and doors stay, other levels are left alone', async () => {
  const { delveModel, delveToString, delveFromString } = await load('maps/dungeonplans.js');
  const { MAP_KINDS } = await load('maps/mapcore.js');
  const kind = MAP_KINDS.dungeon, map = mapOf('paint', { style: 'rooms', arrange: 'scatter', levels: 2, vaults: false });
  const paint = (x, y, tool, level = 0) => {
    const own = level ? { ...map, grid: map.grids?.[level] ?? null } : map;
    if (level) { const m = delveModel(map, level); kind.paintCell(own, m, x, y, tool); (map.grids ||= [])[level] = own.grid; } else kind.paintCell(map, delveModel(map, 0), x, y, tool);
  };
  const before = delveModel(map, 0), below = delveModel(map, 1);
  const real = (m) => m.rooms.filter((r) => !r.passage);
  const big = real(before).filter((r) => r.x1 - r.x0 >= 4 && r.shape.kind === 'rect').sort((a, b) => b.cells.length - a.cells.length)[0], mid = Math.round((big.x0 + big.x1) / 2);
  for (let y = big.y0; y <= big.y1; y++) paint(mid, y, 'wall');
  const split = delveModel(map, 0);
  assert.equal(real(split).length, real(before).length + 1, 'a wall across a room makes two');
  assert.equal(split.rooms.filter((r) => r.name === big.name).length, before.rooms.filter((r) => r.name === big.name).length + 1);
  assert.deepEqual(delveFromString(delveToString(split.grid, split.cols, split.rows), split.cols, split.rows), split.grid, 'every kind of cell survives saving');
  for (let y = big.y0; y <= big.y1; y++) paint(mid, y, 'floor');
  assert.equal(real(delveModel(map, 0)).length, real(before).length, 'and taking it away makes one again');
  assert.deepEqual(delveModel(map, 1), below, 'the level below never moved');
  // furniture in the other rooms stays where it was
  const place = (m, name) => { const r = m.rooms.find((q) => q.name === name && q.key !== big.key); return m.furniture.filter((q) => r.cells.some(([x, y]) => x === q.x && y === q.y)); };
  const other = real(before).find((r) => r.key !== big.key && r.name !== big.name && r.cells.length > 12).name;
  assert.deepEqual(place(delveModel(map, 0), other), place(before, other));
  // dig a chamber of its own in solid rock, off a painted door
  const f = delveModel(map, 0), rock = (x, y) => f.grid[y * f.cols + x] === SOLID;
  let spot = null;
  for (let y = 1; y < f.rows - 5 && !spot; y++) for (let x = 1; x < f.cols - 6 && !spot; x++) { let ok = true; for (let b = -1; b <= 3 && ok; b++) for (let a = -1; a <= 4 && ok; a++) ok = rock(x + a, y + b); if (ok) spot = [x, y]; }
  assert.ok(spot, 'there is room to dig');
  for (let b = 0; b < 3; b++) for (let a = 0; a < 4; a++) paint(spot[0] + a, spot[1] + b, a === 1 && b === 1 ? 'water' : 'floor');
  const dug = delveModel(map, 0);
  assert.equal(real(dug).length, real(before).length + 1);
  assert.equal(dug.grid[(spot[1] + 1) * dug.cols + spot[0] + 1], WATER);
  // an all-rock page is no reason to fall over
  map.grid = Array.from({ length: dug.rows }, () => '#'.repeat(dug.cols)).join('\n');
  assert.deepEqual(delveModel(map, 0).rooms, []);
  assert.equal(delveModel(map, 0).entrance, null);
});

test('players never learn of what lies behind a secret door: view, levels, key, overlays or VTT file', async () => {
  const { delveModel, delvePlayerView } = await load('maps/dungeonplans.js');
  const { mapLevels, mapKeyRows, hiddenSpots } = await load('projection.js');
  const { universalVttGeometry } = await load('maps/uvtt.js');
  const { MAP_KINDS } = await load('maps/mapcore.js');
  let tried = 0;
  for (const plan of await everyPlan()) {
    const map = mapOf('hush', plan), m = delveModel(map, 0), seen = delvePlayerView(m);
    if (!m.hidden.size) { assert.equal(seen, m); continue; }
    tried++;
    const at = `${plan.style}/${plan.arrange}`;
    assert.ok(!seen.grid.includes(SECRET));
    for (const i of m.hidden) assert.equal(seen.grid[i], SOLID, `${at}: hidden ground looks like rock`);
    const vaults = m.rooms.filter((r) => !r.passage && r.cells.every(([x, y]) => m.hidden.has(y * m.cols + x)));
    assert.ok(vaults.length, `${at}: a room is hidden`);
    const shown = seen.rooms.filter((r) => !r.passage && r.cells.length);
    assert.ok(vaults.every((r) => !shown.some((q) => q.id === r.id)));
    assert.deepEqual(shown.map((r) => r.id).sort((a, b) => a - b), shown.map((_, k) => k + 1), `${at}: no gap in the numbers`);
    assert.ok(!seen.furniture.some((q) => m.hidden.has(q.y * m.cols + q.x)), `${at}: nothing stands in the rock`);
    const [hx, hy] = vaults[0].cells[0], [ox, oy] = shown[0].cells[0];
    const spot = (x, y, label) => ({ id: label, x: (x + 0.5) / m.cols, y: (y + 0.5) / m.rows, label });
    map.markers = [spot(hx, hy, 'In the vault'), spot(ox, oy, 'In the open')];
    const rows = (gm) => mapKeyRows(map, { gm, entities: [], byId: new Map() }).rows.map((r) => r.label);
    assert.deepEqual(rows(true), ['In the vault', 'In the open']);
    assert.deepEqual(rows(false), ['In the open']);
    assert.ok(hiddenSpots(map, false)(map.markers[0]));
    const gm = universalVttGeometry(map, { gm: true }), player = universalVttGeometry(map, { gm: false });
    assert.ok(player.portals.length < gm.portals.length, `${at}: the player file has no secret door`);
    // the room keys name the hidden rooms for the GM, who alone sees them
    assert.ok(MAP_KINDS.dungeon.keys.places(map, m, 0, 22).some((p) => p.title === vaults[0].name));
  }
  assert.ok(tried > 15, `${tried} arrangements hid something`);
  // painting the secret door open gives the room away, as it should
  const map = mapOf('hush', { style: 'rooms', arrange: 'scatter' }), m = delveModel(map, 0), kind = MAP_KINDS.dungeon;
  m.grid.forEach((v, i) => { if (v === SECRET) kind.paintCell(map, delveModel(map, 0), i % m.cols, (i / m.cols) | 0, 'door'); });
  assert.equal(delveModel(map, 0).hidden.size, 0);
  // a whole level behind a secret door is a level players never hear of
  const deep = mapOf('hush', { style: 'rooms', arrange: 'scatter', levels: 2, vaults: false }), top = delveModel(deep, 0);
  const down = top.stairs.find((q) => !q.up).cells, room = top.rooms[top.owner[down[0]]];
  for (const [x, y] of room.cells) for (const j of around(y * top.cols + x, top.cols, top.grid.length)) if (top.owner[j] !== top.owner[down[0]] && open(top.grid[j])) kind.paintCell(deep, delveModel(deep, 0), j % top.cols, (j / top.cols) | 0, 'secretdoor');
  assert.deepEqual(mapLevels(deep, true).map((f) => f.name), ['Level 1', 'Level 2']);
  assert.deepEqual(mapLevels(deep, false).map((f) => f.name), ['Level 1']);
});

test('older dungeons keep the layout they had, and new ones start furnished', async () => {
  const { MAP_KINDS, newMap } = await load('maps/mapcore.js');
  const { dungeonGrid, gridToString } = await load('maps/dungeon.js');
  const { createHash } = require('node:crypto');
  const print = (map, level = 0) => { const m = dungeonGrid(map, level); assert.equal(m.plan, undefined); return createHash('sha256').update(gridToString(m.grid, m.cols, m.rows)).digest('hex').slice(0, 12); };
  // recorded from 1.10.0
  const KNOWN = require('./dungeon-plain.json');
  for (const { params, seed, level, hash } of KNOWN) assert.equal(print({ kind: 'dungeon', seed, params }, level), hash, `${JSON.stringify(params)} ${seed}`);
  const fresh = newMap('dungeon');
  assert.equal(fresh.params.plan, 'full');
  assert.equal(MAP_KINDS.dungeon.buildModel(fresh).plan, 'delve');
  assert.ok(MAP_KINDS.dungeon.params.find((q) => q.key === 'plan').absent === 'plain');
});
