'use strict';
// The Call of Cthulhu investigator creator: the rules in sheets/cocrules.js,
// the data in public/systems/coc7.json, and the wizard's finish() in
// sheets/coccreator.js. Pure: no DOM, no network. The data file holds names,
// numbers and point formulas only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');
const data = require('../public/systems/coc7.json');

// the sheet modules remember settings (layout choice) through localStorage
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const rules = () => load('sheets/cocrules.js');
/** A repeatable random source. */
const seeded = (n) => () => { n = (n * 1664525 + 1013904223) % 4294967296; return n / 4294967296; };
const total = (map) => Object.values(map).reduce((a, b) => a + b, 0);
const blank = () => ({ base: {}, loss: {}, picks: {}, occ: {}, personal: {}, quick: {}, boosts: [], eduChecks: [], weapons: [], backstory: {} });

test('every occupation is eight different skills with a legal Credit Rating', async () => {
  const R = await rules();
  assert.ok(data.occupations.length >= 45);
  assert.equal(new Set(data.occupations.map((o) => o.name)).size, data.occupations.length);
  const specs = Object.entries(data.specialisms).flatMap(([g, x]) => [`${g} (any)`, ...x.list.map((n) => `${g} (${Array.isArray(n) ? n[0] : n})`)]);
  const known = new Set([...data.skills.map((s) => s.name), ...specs]);
  for (const occ of data.occupations) {
    const slots = R.slotsOf(occ);
    assert.equal(slots.length, 8, `${occ.name}: ${slots.length} skills`);
    const [lo, hi] = occ.creditRating;
    assert.ok(lo >= 0 && hi <= 99 && lo <= hi, `${occ.name}: Credit Rating`);
    for (const s of slots) for (const ref of s.refs || []) assert.ok(known.has(ref), `${occ.name}: unknown skill "${ref}"`);
    // filling every open choice gives eight distinct skills
    for (let seed = 1; seed <= 5; seed++) {
      const d = { ...blank(), era: occ.era || '1920s', occupation: occ.name, base: Object.fromEntries(R.CHARS.map((k) => [k, 50])) };
      R.autoPicks(d, data, seeded(seed));
      const names = slots.map((s) => R.slotName(s, d, data));
      assert.ok(names.every(Boolean), occ.name);
      assert.equal(new Set(names).size, 8, `${occ.name}: ${names.join(', ')}`);
      assert.ok(!names.includes('Cthulhu Mythos') && !names.includes('Credit Rating'), occ.name);
    }
  }
  const doctor = data.occupations.find((o) => /^Doctor/.test(o.name));
  assert.equal(doctor.skills.filter((s) => /^Science/.test(s)).length, 2, 'both of a doctor’s sciences are kept');
});

test('investigators built for the GM obey the book, whatever the age, era or method', async () => {
  const R = await rules();
  for (let i = 0; i < 400; i++) {
    const rng = seeded(i + 1);
    const d = { ...blank(), era: i % 3 ? '1920s' : 'Modern', age: 15 + (i * 7) % 75, method: ['quick', 'roll', 'points'][i % 3], skillMethod: i % 2 ? 'points' : 'quick', cap: i % 5 ? null : 75 };
    if (d.method === 'roll') d.base = R.rollCharacteristics(data, rng);
    R.autoInvestigator(d, data, rng);
    const label = `#${i} ${d.occupation}, ${d.age}`;
    assert.deepEqual(R.creationIssues(d, data), [], label);
    const occ = R.occupationOf(d, data), sheet = R.buildInvestigator(d, data);
    assert.ok(R.CHARS.every((k) => sheet.characteristics[k] >= 1 && sheet.characteristics[k] <= 99), label);
    const credit = sheet.skills.find((s) => s.name === 'Credit Rating').value;
    assert.ok(credit >= occ.creditRating[0] && credit <= occ.creditRating[1], `${label}: Credit Rating ${credit}`);
    if (d.skillMethod === 'points') {
      assert.equal(R.occupationSpent(d), R.occupationBudget(d, data), label);
      assert.equal(R.personalSpent(d), 2 * sheet.characteristics.INT, label);
    }
    assert.equal(new Set(sheet.skills.map((s) => s.name.toLowerCase())).size, sheet.skills.length, `${label}: a skill twice`);
    assert.ok(!sheet.skills.some((s) => s.name === 'Cthulhu Mythos' && s.value), label);
    assert.equal(sheet.hp.max, Math.floor((sheet.characteristics.CON + sheet.characteristics.SIZ) / 10), label);
    assert.equal(sheet.san.start, sheet.characteristics.POW, label);
  }
});

test('points, caps, ages and a missing Luck roll are refused with a reason', async () => {
  const R = await rules();
  const d = { ...blank(), era: '1920s', age: 30, method: 'points', skillMethod: 'points', luck: 50, occupation: 'Librarian', base: { STR: 50, CON: 50, SIZ: 60, DEX: 60, APP: 50, INT: 60, POW: 60, EDU: 70 }, eduChecks: [{ roll: 5, before: 70, gain: 0 }] };
  assert.equal(total(d.base), data.pointPool);
  assert.equal(R.characteristicsError(d, data) || R.ageError(d, data), null);
  d.base.STR = 55;
  assert.match(R.characteristicsError(d, data), /Spend exactly 460 points \(465 so far\)/);
  d.base.STR = 95;
  assert.match(R.characteristicsError(d, data), /from 15 to 90/);
  d.base.STR = 50;
  assert.match(R.ageError({ ...d, age: 45 }, data), /take 5 points from STR, CON and DEX/i);
  assert.match(R.ageError({ ...d, age: 45, loss: { STR: 5 } }, data), /EDU improvement checks/);
  assert.match(R.ageError({ ...d, luck: null }, data), /Luck/);
  assert.ok(!R.ageBracket(data, 12));
  assert.ok(!R.ageBracket(data, 90));
  R.autoPicks(d, data, seeded(2));
  R.autoOccupation(d, data);
  assert.equal(R.occupationError(d, data), null);
  d.cap = 40;
  assert.match(R.occupationError(d, data), /40/, 'a skill over the table’s own limit is refused');
});

test('age changes characteristics the way the book does', async () => {
  const R = await rules();
  const base = { STR: 60, CON: 60, SIZ: 60, DEX: 60, APP: 60, INT: 60, POW: 60, EDU: 60 };
  const at = (age, extra = {}) => R.finalChars({ base, age, method: 'roll', ageEffects: true, loss: {}, eduChecks: [], ...extra }, data);
  assert.equal(at(17).EDU, 55, 'teenagers lose 5 EDU');
  assert.equal(at(30, { eduChecks: [{ gain: 6 }] }).EDU, 66);
  assert.equal(at(45).APP, 55);
  assert.equal(at(65, { loss: { STR: 10, CON: 10 } }).STR, 50);
  assert.equal(at(65).APP, 45);
  assert.equal(at(45, { ageEffects: false }).APP, 60, 'quick-fire investigators may skip them');
});

test('move: nine only when STR and DEX both beat SIZ, seven only when both fall short', async () => {
  const R = await rules();
  const move = (STR, DEX, SIZ, age = 30, extra = {}) => R.derive({ characteristics: { STR, DEX, SIZ, CON: 50, POW: 50 }, age, ...extra }, data).move;
  assert.equal(move(70, 65, 60), 9);
  assert.equal(move(50, 50, 60), 7);
  assert.equal(move(60, 50, 60), 8, 'a tie is not a loss');
  assert.equal(move(60, 70, 60), 8, 'a tie is not a win');
  assert.equal(move(70, 50, 60), 8);
  assert.equal(move(50, 50, 60, 45), 6);
  assert.equal(move(50, 50, 60, 45, { ageEffects: false }), 7);
});

test('money follows Credit Rating and era; weapons and Dodge follow their skills', async () => {
  const R = await rules();
  assert.deepEqual(R.moneyFor(data, '1920s', 0), { label: 'Penniless', cash: '$0.50', assets: 'None', spending: '$0.50' });
  assert.equal(R.moneyFor(data, '1920s', 30).cash, '$60');
  assert.equal(R.moneyFor(data, '1920s', 30).assets, '$1,500');
  assert.equal(R.moneyFor(data, 'Modern', 30).cash, '$1,200');
  for (const era of ['1920s', 'Modern']) for (let cr = 0; cr <= 99; cr++) assert.ok(R.moneyFor(data, era, cr), `${era} ${cr}`);
  const specs = Object.entries(data.specialisms).flatMap(([g, x]) => x.list.map((n) => `${g} (${Array.isArray(n) ? n[0] : n})`));
  const known = new Set([...data.skills.map((s) => s.name), ...specs]);
  for (const w of data.weapons) assert.ok(known.has(w.skill), `${w.name}: ${w.skill}`);
  const d = { characteristics: { DEX: 50, EDU: 50 }, skills: [{ name: 'Firearms (Handgun)', value: 45 }, { name: 'Dodge', value: 40 }], weapons: [], dodge: 25 };
  d.weapons.push(R.weaponRow(data.weapons.find((w) => w.skill === 'Firearms (Handgun)'), d, data), { name: 'Chair leg', skill: 33 });
  assert.equal(d.weapons[0].skill, 45);
  d.skills[0].value = 52;
  R.syncSkills(d);
  assert.deepEqual([d.weapons[0].skill, d.weapons[1].skill, d.dodge], [52, 33, 40], 'a hand-typed percentage stays');
});

test('a development phase raises the weapon that uses the skill', async () => {
  const { runDevelopment } = await load('sheets/coc7.js');
  const d = { skills: [{ name: 'Fighting (Brawl)', value: 40, improve: true }], weapons: [{ name: 'Blackjack', skill: 40, skillName: 'Fighting (Brawl)' }], dodge: 25 };
  runDevelopment(d, () => 0.95);
  assert.ok(d.skills[0].value > 40);
  assert.equal(d.weapons[0].skill, d.skills[0].value);
});

test('the wizard refuses a half-built investigator and finishes a whole one', async () => {
  const { wizard } = await load('sheets/coccreator.js'), R = await rules();
  const ctx = { data };
  assert.throws(() => wizard.finish({ name: 'Nobody' }, ctx), /Characteristics/);
  const d = { ...blank(), era: '1920s', age: 28, name: '  Ida Penrose ', player: 'Sam', method: 'quick', skillMethod: 'points', weapons: [data.weapons[0].name], gear: 'Lantern\n\nChalk', backstory: { traits: 'Stubborn', story: 'Long' }, keyConnection: 'traits', ownLanguage: 'Welsh' };
  R.autoInvestigator(d, data, seeded(9));
  const out = wizard.finish(d, ctx);
  assert.equal(out.name, 'Ida Penrose');
  assert.equal(out.fields.Role, 'PC');
  assert.deepEqual([out.data.player, out.data.ownLanguage, out.data.keyConnection], ['Sam', 'Welsh', 'traits']);
  assert.deepEqual(out.data.gear, [{ name: 'Lantern' }, { name: 'Chalk' }]);
  assert.equal(out.data.weapons.length, 1);
  assert.match(out.data.cash, /^\$/);
  assert.equal(R.backstoryText(out.data, 'traits'), 'Key connection: Stubborn');
  assert.equal(R.backstoryText(out.data, 'story'), 'Long');
});

test('a draft from the older creator keeps its characteristics', async () => {
  const { wizard } = await load('sheets/coccreator.js');
  const old = { name: 'Harvey', age: 40, characteristics: { STR: 55, CON: 60, SIZ: 65, DEX: 50, APP: 45, INT: 70, POW: 50, EDU: 75 }, luck: 45, occupation: { name: 'Antiquarian', creditRating: [30, 70], skills: [] }, occAlloc: { Appraise: 40 }, creditRating: 35 };
  assert.throws(() => wizard.finish(old, { data }), /Occupation skills/, 'skills have to be chosen again');
  assert.equal(old.occupation, 'Antiquarian');
  assert.equal(old.base.EDU, 75);
  assert.equal(old.occAlloc, undefined);
});

test('the data file holds names and numbers, never rules text', () => {
  const banned = /^(desc|description|effect|text|rules|entries|summary|flavou?r)$/i;
  (function walk(node, path) {
    if (typeof node === 'string') { if (!path.startsWith('_meta')) assert.ok(node.length <= 60, `${path}: "${node.slice(0, 80)}"`); return; }
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) { if (path !== '_meta') assert.ok(!banned.test(k), `${path}.${k}`); walk(v, path ? `${path}.${k}` : k); }
  })(data, '');
});

test('1920s and modern names are first name and surname, and varied', async () => {
  const { nameFor } = await load('names.js'), { makeRng } = await load('util.js');
  for (const style of ['person-1920s', 'person-1920s-f', 'person-1920s-m', 'person-modern', 'person-modern-f', 'person-modern-m']) {
    const seen = new Set();
    for (let i = 0; i < 60; i++) { const n = nameFor(makeRng(`${style}:${i}`), style); assert.match(n, /^\p{Lu}[^\d]+ \p{Lu}/u, `${style}: ${n}`); seen.add(n); }
    assert.ok(seen.size > 45, `${style}: only ${seen.size} different names`);
  }
});
