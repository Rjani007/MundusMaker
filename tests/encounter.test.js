'use strict';
// Encounter difficulty (2014 and 2024 rules), the block's markup, condition
// reminders and the fight summaries beside the tracker.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

const nobody = () => null;

test('encounters saved before the 2024 rules keep their difficulty', async () => {
  const { computeEncounter, encounterMath } = await load('encounter.js');
  const c = computeEncounter({ partySize: 4, partyLevel: 3, rows: [{ name: 'Thug', cr: '1/2', count: 4 }] }, nobody);
  assert.deepEqual([c.rules, c.totalXp, c.multiplier, c.adjustedXp, c.difficulty], ['2014', 400, 2, 800, 'Medium']);
  assert.deepEqual(c.party, { easy: 300, medium: 600, hard: 900, deadly: 1600 });
  assert.equal(encounterMath(c), '400 XP raw · ×2 = 800 adjusted · party of 4, level 3 (deadly from 1,600)');
});

test('2024 encounters spend an XP budget, without a multiplier', async () => {
  const { computeEncounter, budget2024, difficulty2024, encounterMath, encounterCautions } = await load('encounter.js');
  const party = budget2024([1, 1, 1, 1, 1]);
  assert.deepEqual(party, { low: 250, moderate: 375, high: 500 });
  assert.deepEqual(budget2024([20]), { low: 6400, moderate: 13200, high: 22000 });
  assert.deepEqual([100, 125, 250, 375, 500, 501].map((xp) => difficulty2024(xp, party)), ['Trivial', 'Low', 'Low', 'Moderate', 'High', 'Beyond high']);
  const c = computeEncounter({ rules: '2024', levels: [3, 3, 4], partySize: 9, partyLevel: 9, rows: [{ name: 'Ogre', cr: '2', count: 2 }] }, nobody);
  assert.deepEqual([c.totalXp, c.adjustedXp, c.difficulty, c.partyText], [900, 900, 'High', 'party of 3, levels 3 to 4']);
  assert.match(encounterMath(c), /^900 XP · party of 3, levels 3 to 4 · budget: low 550, moderate 825, high 1,300$/);
  assert.equal(encounterCautions(c.rows, c.levels).length, 0);
  assert.equal(encounterCautions([{ count: 9, cr: '7', displayName: 'Mind thief' }], [2, 2]).length, 2);
});

test('an encounter block shows stored values as text and hides nothing it should not', async () => {
  const { encounterHtml } = await load('encounter.js');
  const P = '<b data-planted>x</b>';
  const html = encounterHtml({ rules: '2024', partySize: P, partyLevel: P, rows: [{ name: P, cr: P, count: P, lib: { name: P, pack: P } }] }, nobody, { gm: true });
  assert.doesNotMatch(html, /<b data-planted/i); assert.match(html, /&lt;b data-planted&gt;/);
  assert.match(html, /data-run-encounter/);
  // a GM-only creature resolves to nothing for players: no name, no CR
  const hidden = encounterHtml({ rows: [{ to: 'vex', name: '', count: 1 }] }, nobody);
  assert.match(hidden, /—/); assert.doesNotMatch(hidden, /data-run-encounter|enc-caution/);
});

test('every condition has a reminder, and the ones the tracker looks for exist', async () => {
  const { CONDITIONS, conditionChoices, conditionText } = await load('conditions.js');
  for (const [sys, names] of Object.entries({ dnd2024: ['Concentrating', 'Prone', 'Frightened'], coc7: ['Major wound', 'Prone'], vtm5: ['Fury frenzy', 'Impaired'] })) {
    assert.ok(Object.keys(CONDITIONS).includes(sys));
    const list = conditionChoices(sys);
    for (const [name, text] of list) assert.ok(name && text && text.length < 400, `${sys} ${name}`);
    for (const name of names) assert.ok(list.some(([n]) => n === name), `${sys} has ${name}`);
  }
  assert.ok(conditionText('dnd2024', 'Exhaustion 2'), 'a level number does not hide the reminder');
  assert.ok(conditionChoices('').length, 'unknown rules still offer names');
});

test('fight summaries show stored values as text', async () => {
  const P = '<b data-planted>x</b>';
  const clean = (html) => { assert.doesNotMatch(html, /<b data-planted/i); assert.match(html, /&lt;b data-planted&gt;/); };
  const dnd = await load('sheets/dnd2024.js'), d = dnd.defaults();
  Object.assign(d, { ac: P, speed: P, hp: { current: P, max: P, temp: P }, klass: { ...d.klass, name: P }, attacks: [{ name: P, bonus: P, damage: P, notes: P }] });
  clean(dnd.combatHtml(d));
  const coc = await load('sheets/coc7.js'), c = coc.defaults();
  Object.assign(c, { hp: { current: P, max: P }, build: P, move: P, dodge: P, occupation: { name: P }, characteristics: { ...c.characteristics, STR: P }, weapons: [{ name: P, skill: P, damage: P, range: P, attacks: P }] });
  clean(coc.combatHtml(c));
  const v5 = await load('sheets/vtm5.js'), v = v5.defaults();
  Object.assign(v, { hunger: P, clan: P, attributes: { ...v.attributes, strength: P }, disciplines: [{ name: P, rating: 1, powers: [{ name: P, level: P }] }] });
  clean(v5.combatHtml(v));
});

test('2024 creatures bring their own initiative bonus', async () => {
  const { monsterToStat } = await load('importers.js'), { statInitiative } = await load('trackercore.js');
  const mon = { name: 'Aboleth', dex: 9, cr: '10', hp: { average: 150, formula: '20d10 + 40' }, ac: [17] };
  const line = (stat) => stat.vitals.find((v) => v.k === 'Initiative')?.v;
  assert.equal(line(monsterToStat({ ...mon, initiative: { proficiency: 2 } })), '+7 (17)');
  assert.equal(statInitiative(monsterToStat({ ...mon, initiative: { proficiency: 2 } })), 7);
  assert.equal(line(monsterToStat({ ...mon, cr: '1/4', dex: 14, initiative: { proficiency: 1 } })), '+4 (14)');
  assert.equal(line(monsterToStat(mon)), undefined);
  assert.equal(statInitiative(monsterToStat(mon)), -1);
});

test('party levels come from the sheets; unknown ones count as typical', async () => {
  const { sheetLevels } = await load('partycore.js');
  const pc = (level) => ({ blocks: [{ kind: 'sheet', system: 'dnd2024', data: { klass: { level } } }] });
  assert.deepEqual(sheetLevels([pc(3), null, pc(5), { blocks: [] }]), [3, 5, 4]);
  assert.deepEqual(sheetLevels([{ blocks: [] }]), []);
});

test('an imported creature reads as the book prints it, whatever shape its numbers take', async () => {
  const { monsterToStat, speedText, creatureType } = await load('importers.js'), { crFromStat } = await load('encounter.js'), { readStatblock } = await load('fight/reader.js');
  const of = (o) => monsterToStat({ name: 'X', size: ['M'], type: 'beast', alignment: ['U'], hp: { average: 5, formula: '1d10' }, cr: '1', ...o }), line = (s, k) => s.vitals.find((v) => v.k === k)?.v;
  assert.equal(speedText({ walk: 30, alternate: { walk: [{ number: 40, condition: '(hybrid form only)' }, { number: 50, condition: '(wolf form only)' }] }, climb: { number: 30, condition: '(wolf form only)' } }), '30 ft., 40 ft. (hybrid form only), 50 ft. (wolf form only), climb 30 ft. (wolf form only)');
  assert.equal(speedText({ fly: { number: 40, condition: '(hover)' }, canHover: true, walk: 0 }), '0 ft., fly 40 ft. (hover)');
  assert.equal(speedText({ walk: 5, fly: 30, canHover: true }), '5 ft., fly 30 ft. (hover)');
  assert.equal(speedText({ walk: 20, choose: { from: ['climb', 'fly'], amount: 20, note: "(DM's choice)" } }), "20 ft., climb or fly 20 ft. (DM's choice)");
  assert.deepEqual([speedText(undefined), speedText('25'), speedText('Varies'), speedText({ walk: 30, swim: true })], ['30 ft.', '25 ft.', 'Varies', '30 ft., swim 30 ft.']);
  assert.equal(of({ ac: [12, { ac: 15, condition: 'with {@spell mage armor}', braces: true }] }).ac, '12 (15 with mage armor)');
  assert.equal(of({ ac: [{ ac: 10, condition: 'in humanoid form' }, { ac: 11, from: ['natural armor'], condition: 'in bear form' }] }).ac, '10 in humanoid form, 11 (natural armor) in bear form');
  assert.equal(of({ ac: [{ special: "11 + the spell's level" }] }).ac, "11 + the spell's level");
  assert.deepEqual([of({}).ac, of({ ac: 13 }).ac], ['10', '13']);
  assert.equal(of({ type: { type: 'beast', swarmSize: 'T' } }).meta, 'Medium swarm of Tiny beasts, unaligned');
  assert.equal(of({ type: { type: 'monstrosity', swarmSize: 'S' }, alignment: ['NX', 'C', 'G', 'NY', 'E'] }).meta, 'Medium swarm of Small monstrosities, any non-lawful alignment');
  assert.equal(of({ type: { type: { choose: ['celestial', 'fey', 'fiend'] } }, alignment: undefined }).meta, 'Medium celestial, fey or fiend');
  assert.equal(of({ type: { type: 'humanoid', tags: [{ tag: 'elf', prefix: 'Drow', prefixHidden: true }] }, alignment: [{ alignment: ['N', 'G'], chance: 50 }, { alignment: ['N', 'E'], chance: 50 }] }).meta, 'Medium humanoid (elf), neutral good (50%) or neutral evil (50%)');
  assert.deepEqual([creatureType({ type: 'Undead' }), creatureType({ type: { choose: ['fey'] } })], ['undead', '']);
  const golem = of({ immune: ['acid', { immune: ['bludgeoning', 'piercing', 'slashing'], note: "from nonmagical attacks that aren't adamantine", cond: true }], senses: ['darkvision 60 ft. (unimpeded by magical {@variantrule Darkness|XPHB})'], languages: ['Common '] });
  assert.equal(line(golem, 'Damage Immunities'), "acid; bludgeoning, piercing and slashing from nonmagical attacks that aren't adamantine");
  assert.equal(line(golem, 'Senses'), 'darkvision 60 ft. (unimpeded by magical Darkness)'); assert.equal(line(golem, 'Languages'), 'Common');
  // a summoned spirit has no rating, a lair adds to the reward, and some creatures give none
  const spirit = of({ cr: undefined }); assert.equal(line(spirit, 'Challenge'), 'None'); assert.equal(crFromStat(spirit), null);
  assert.equal(line(of({ cr: { cr: '10', xpLair: 7200 } }), 'Challenge'), '10 (5,900 XP, or 7,200 in its lair)'); assert.equal(line(of({ cr: { cr: '0', xp: 0 } }), 'Challenge'), '0 (0 XP)');
  // the fight test tells resistance to everyday weapons from resistance to all of them
  const mage = readStatblock(of({ ac: 12, resist: [{ special: 'damage from spells' }, { resist: ['bludgeoning', 'piercing', 'slashing'], preNote: 'nonmagical', note: '(from {@spell stoneskin})', cond: true }] }));
  assert.deepEqual([[...mage.resist], mage.mundaneResist], [[], true]);
  assert.deepEqual([...readStatblock(of({ ac: 16, vulnerable: [{ vulnerable: ['piercing'], note: 'from magic weapons wielded by good creatures', cond: true }] })).weak], []);
});
