'use strict';
// The 5etools downloader (scripts/fetch-5etools.js) with a pretend site, and how
// the server stores a pack: whole rows, and only the fields the app reads. Every
// row in here is made up, and nothing goes online.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { once } = require('events');
const { REPO, download5etools, completeRows } = require('../scripts/fetch-5etools');

const named = (rows, name) => rows.find((x) => x.name === name), names = (rows) => rows.map((x) => x.name);
const SITE = {
  'spells/index.json': { HB: 'spells-hb.json', OLD: 'spells-old.json' },
  'spells/spells-hb.json': { spell: [{ name: 'Lamp Dart', source: 'HB', level: 2, entries: ['A dart of light.'] }, { name: 'Moth Cloud', source: 'HB', level: 1, entries: ['Moths.'] }, { name: 'Unlisted', source: 'HB', level: 1, entries: ['Nobody has it.'] }] },
  'spells/spells-old.json': { spell: [{ name: 'Old Dart', source: 'OLD', level: 1, entries: ['Dim.'] }] },
  'generated/gendata-spell-source-lookup.json': { hb: { 'lamp dart': { class: { XPHB: { Wizard: true } }, classVariant: { TCE: { Bard: { definedInSource: 'TCE' } } } }, 'moth cloud': { subclass: { XPHB: { Cleric: { HB: { Lantern: { name: 'Order of the Lantern' } } } } } } } },
  'items-base.json': { baseitem: [{ name: 'Kite', source: 'OLD', type: 'G', page: 4, entries: ['It flies.', 'It falls.', 'It rests.'] }], itemEntry: [{ name: 'Ring of Weather', source: 'HB', entriesTemplate: ['You have resistance to {{item.resist}} damage.'] }] },
  'items.json': { item: [
    { name: 'Storm Kite', source: 'HB', rarity: 'rare', _copy: { name: 'Kite', source: 'OLD', _mod: { entries: [{ mode: 'insertArr', index: -1, items: 'It hums.' }, { mode: 'removeArr', items: ['It falls.'] }, { mode: 'replaceTxt', replace: 'flies.', with: 'soars.' }] } } },
    { name: 'Ring of Rain', source: 'HB', resist: ['cold'], entries: ['{#itemEntry Ring of Weather|HB}', 'It is wet.'] },
  ] },
  'class/index.json': { kite: 'class-kite.json', other: 'class-other.json' },
  'generated/gendata-subclass-lookup.json': { HB: { Kite: {} }, OLD: { Other: {} } },
  'class/class-kite.json': { class: [{ name: 'Kite', source: 'HB', hd: { faces: 8 } }], subclass: [{ name: 'String', source: 'HB', className: 'Kite' }, { name: 'Old String', source: 'OLD', className: 'Kite' }] },
  'class/class-other.json': { class: [{ name: 'Other', source: 'OLD' }] },
  'optionalfeatures.json': { optionalfeature: [{ name: 'Loop', source: 'HB', featureType: ['HB:K'], entries: ['Around.'] }, { name: 'Old Loop', source: 'OLD', featureType: ['HB:K'], entries: ['Around.'] }] },
  'races.json': {
    race: [{ name: 'Moth', source: 'HB', size: ['S'], speed: 30, page: 9, skillProficiencies: [{ stealth: true }], entries: [{ name: 'Wings', entries: ['You glide.'] }, { name: 'Dust', entries: ['You shed dust.'] }] }, { name: 'Lampfolk', source: 'HB', size: ['M'], speed: 30, entries: [] },
      { name: 'Night Lampfolk', source: 'HB', _copy: { name: 'Lampfolk', source: 'HB' }, darkvision: 120, speed: null }],
    subrace: [{ name: 'Grey', raceName: 'Moth', raceSource: 'HB', source: 'HB', skillProficiencies: [{ perception: true }], entries: [{ name: 'Soft Wings', entries: ['You glide silently.'], data: { overwrite: 'Wings' } }] }, { name: 'White', raceName: 'Moth', raceSource: 'HB', source: 'HB', speed: 35 }, { raceName: 'Lampfolk', raceSource: 'HB', source: 'HB', darkvision: 60 }],
  },
  'backgrounds.json': { background: [{ name: 'Lamplighter', source: 'OLD', reprintedAs: ['Lamp Warden|HB'], entries: ['Old words.'] }, { name: 'Lamp Warden', source: 'HB', _copy: { name: 'Lamplighter', source: 'OLD', _mod: { entries: { mode: 'appendArr', items: ['New words.'] } } } }, { name: 'Lost Copy', source: 'HB', _copy: { name: 'Nobody', source: 'NOPE' } }] },
  'feats.json': { feat: [{ name: 'Kite Flyer', source: 'HB', entries: ['High.'] }] },
};
/** The pretend site, with some files missing or changed; `asked` collects what was fetched. */
const siteWith = (changes = {}, asked = []) => async (url) => {
  const rel = url.slice(`${REPO}/main/data/`.length), file = { ...SITE, ...changes }[rel];
  asked.push(rel);
  return file ? new Response(JSON.stringify(file)) : new Response('', { status: 404 });
};

test('a download holds whole rows: copies, subraces and shared texts written out', async () => {
  const pack = await download5etools({ categories: ['items', 'races', 'backgrounds'], fetchImpl: siteWith() });
  const kite = named(pack.item, 'Storm Kite');
  assert.deepEqual(kite.entries, ['It soars.', 'It rests.', 'It hums.']); assert.equal(kite.type, 'G'); assert.equal(kite.rarity, 'rare'); assert.ok(!('page' in kite) && !('_copy' in kite));
  assert.deepEqual(named(pack.item, 'Ring of Rain').entries, ['You have resistance to cold damage.', 'It is wet.']);
  assert.deepEqual(names(pack.race), ['Moth (Grey)', 'Moth (White)', 'Lampfolk', 'Night Lampfolk'], 'a species with subraces is offered as those');
  const grey = named(pack.race, 'Moth (Grey)');
  assert.deepEqual(names(grey.entries), ['Soft Wings', 'Dust']); assert.deepEqual(grey.skillProficiencies, [{ stealth: true, perception: true }]);
  assert.equal(named(pack.race, 'Moth (White)').speed, 35); assert.equal(named(pack.race, 'Lampfolk').darkvision, 60, 'a subrace without a name completes the species');
  assert.ok(!('speed' in named(pack.race, 'Night Lampfolk')), 'null means: without the original’s');
  const warden = named(pack.background, 'Lamp Warden');
  assert.deepEqual(warden.entries, ['Old words.', 'New words.']); assert.ok(!('reprintedAs' in warden), 'what replaced the original says nothing about the copy');
  assert.ok(named(pack.background, 'Lost Copy')._copy, 'a copy of nothing stays marked, and the server leaves it out');
});

test('source codes keep one book, copies of other books’ rows included', async () => {
  const asked = [], pack = await download5etools({ sources: 'hb', fetchImpl: siteWith({ 'bestiary/index.json': { HB: 'bestiary-hb.json' }, 'bestiary/bestiary-hb.json': { monster: [{ name: 'Lamp Imp', source: 'HB' }] } }, asked) });
  for (const [kind, rows] of Object.entries(pack)) if (Array.isArray(rows)) for (const row of rows) assert.equal(row.source, 'HB', `${kind}: ${row.name}`);
  assert.deepEqual(named(pack.item, 'Storm Kite').entries, ['It soars.', 'It rests.', 'It hums.']); assert.deepEqual(names(pack.optionalfeature), ['Loop']); assert.deepEqual(names(pack.subclass), ['String']);
  assert.ok(!asked.includes('class/class-other.json') && !asked.includes('spells/spells-old.json'), 'other books are not fetched');
  assert.equal(pack._download.files, asked.filter((rel) => !/index\.json$|^generated/.test(rel)).length);
});

test('spells know their classes, or the subclasses they are written for', async () => {
  const pack = await download5etools({ categories: 'spells', fetchImpl: siteWith() });
  assert.deepEqual(named(pack.spell, 'Lamp Dart').classes, { fromClassList: [{ name: 'Bard' }, { name: 'Wizard' }] });
  assert.deepEqual(named(pack.spell, 'Moth Cloud').classes, { fromClassList: [], fromSubclass: [{ class: { name: 'Cleric' }, subclass: { name: 'Order of the Lantern', shortName: 'Lantern' } }] });
  assert.equal(named(pack.spell, 'Unlisted').classes, undefined);
  const without = await download5etools({ categories: 'spells', fetchImpl: siteWith({ 'generated/gendata-spell-source-lookup.json': null }) });
  assert.equal(without.spell.length, 4, 'without the lists the spells still arrive');
});

test('completing rows leaves whole ones and odd files alone', () => {
  const pack = { feat: [{ name: 'Kite Flyer', source: 'HB', entries: ['High.'] }], race: 'nonsense' }, was = JSON.stringify(pack);
  assert.equal(JSON.stringify(completeRows(pack)), was); assert.doesNotThrow(() => completeRows(null)); assert.doesNotThrow(() => completeRows([]));
  // Two rows that copy each other never end, and stay marked.
  assert.ok(completeRows({ feat: [{ name: 'A', source: 'HB', _copy: { name: 'B', source: 'HB' } }, { name: 'B', source: 'HB', _copy: { name: 'A', source: 'HB' } }] }).feat.every((f) => f._copy));
});

test('the Library stores a file from somebody’s own copy whole, with only what the app reads', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mundusmaker-pack-test-')), listener = net.createServer();
  listener.listen(0, '127.0.0.1'); await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  const child = spawn(process.execPath, ['server.js', root, String(port), '--no-open'], { cwd: path.resolve(__dirname, '..'), stdio: 'ignore', windowsHide: true });
  t.after(async () => { if (child.exitCode === null) { child.kill(); await once(child, 'exit'); } fs.rmSync(root, { recursive: true, force: true }); });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 100 && !(await fetch(`${base}/api/status`).then((r) => r.ok, () => false)); i++) await new Promise((resolve) => setTimeout(resolve, 30));
  const stored = await (await fetch(`${base}/api/library`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'My shelf', data: { ...SITE['races.json'], ...SITE['backgrounds.json'], optionalfeature: SITE['optionalfeatures.json'].optionalfeature, spell: [{ name: 'Old Mab’s Tiny Hut', source: 'HB', level: 3, page: 9, srd52: 'Tiny Hut' }] } }) })).json();
  assert.equal(stored.format, 2); assert.deepEqual(stored.counts, { spell: 1, race: 4, background: 2, optionalfeature: 2 });
  const pack = await (await fetch(`${base}/api/library/${stored.id}`)).json(), grey = named(pack.race, 'Moth (Grey)');
  assert.deepEqual(grey.skillProficiencies, [{ stealth: true, perception: true }]); assert.ok(!('page' in named(pack.race, 'Lampfolk')));
  assert.deepEqual(named(pack.background, 'Lamplighter').reprintedAs, ['Lamp Warden|HB']); assert.ok(!named(pack.background, 'Lost Copy'));
  assert.deepEqual(pack.spell, [{ name: 'Old Mab’s Tiny Hut', level: 3, source: 'HB', srd52: 'Tiny Hut' }], 'with the name the free rules have for it');
});
