'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = import('data:text/javascript;base64,' + fs.readFileSync(path.join(__dirname, '../public/js/trackercore.js')).toString('base64'));

test('opening a session does not initialize or rewrite its tracker', async () => {
  const { trackerFor, activeIndex, trackerRound } = await core;
  const empty = { id: 'session' };
  assert.deepEqual(trackerFor(empty), { rows: [], round: 1, active: 0 });
  assert.deepEqual(empty, { id: 'session' });
  const legacy = { sessionTracker: { rows: [{ name: 'Hero', hp: '0', extra: 'keep' }], active: 99, round: 0, extra: true } };
  const before = structuredClone(legacy);
  assert.equal(trackerFor(legacy), legacy.sessionTracker);
  assert.equal(activeIndex(legacy.sessionTracker), 0);
  assert.equal(trackerRound(legacy.sessionTracker), 1);
  assert.deepEqual(legacy, before);
});

test('turns wrap across rounds in both directions and stop before round one', async () => {
  const { stepTurn } = await core;
  const tracker = { round: 1, active: 0, rows: [{ name: 'A' }, { name: 'B' }] };
  assert.equal(stepTurn(tracker, -1), false);
  stepTurn(tracker); assert.equal(tracker.active, 1); assert.equal(tracker.round, 1);
  stepTurn(tracker); assert.equal(tracker.active, 0); assert.equal(tracker.round, 2);
  stepTurn(tracker, -1); assert.equal(tracker.active, 1); assert.equal(tracker.round, 1);
  assert.equal(stepTurn({ rows: [] }), false);
});

test('initiative sorting retains the active combatant, stable ties, and unknown rolls last', async () => {
  const { sortInitiative } = await core;
  const tracker = { active: 1, round: 3, rows: [
    { name: 'Unknown', initiative: '' }, { name: 'Active', initiative: 12 },
    { name: 'High', initiative: '20' }, { name: 'Tie', initiative: 12 },
    { name: 'Negative', initiative: -2 }, { name: 'Unrolled' },
  ] };
  sortInitiative(tracker);
  assert.deepEqual(tracker.rows.map((r) => r.name), ['High', 'Active', 'Tie', 'Negative', 'Unknown', 'Unrolled']);
  assert.equal(tracker.rows[tracker.active].name, 'Active');
  assert.equal(tracker.round, 3);
});

test('removing combatants retains the current turn or advances to the next survivor', async () => {
  const { removeCombatant } = await core;
  const tracker = { active: 1, rows: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] };
  removeCombatant(tracker, 0);
  assert.equal(tracker.rows[tracker.active].name, 'B');
  removeCombatant(tracker, 0);
  assert.equal(tracker.rows[tracker.active].name, 'C');
  removeCombatant(tracker, 0);
  assert.deepEqual(tracker.rows, []); assert.equal(tracker.active, 0);
  assert.equal(removeCombatant(tracker, 0), false);
  const last = { active: 1, rows: [{ name: 'A' }, { name: 'B' }] };
  removeCombatant(last, 1); assert.equal(last.active, 0);
});

test('damage and healing preserve unknown HP and reject invalid arithmetic', async () => {
  const { adjustHp } = await core;
  for (const hp of ['', null, undefined, 'unknown']) {
    const row = { hp }; assert.equal(adjustHp(row, -3), false); assert.equal(row.hp, hp);
  }
  const row = { hp: '12', maxHp: 12 };
  assert.equal(adjustHp(row, -5), true); assert.equal(row.hp, 7);
  assert.equal(adjustHp(row, 2), true); assert.equal(row.hp, 9);
  assert.equal(adjustHp(row, -12), true); assert.equal(row.hp, -3);
  assert.equal(row.maxHp, 12);
  assert.equal(adjustHp(row, NaN), false); assert.equal(adjustHp(row, 1.5), false);
  assert.equal(adjustHp({ hp: Number.MAX_SAFE_INTEGER }, 1), false);
});

test('statblocks seed separate combatants without changing their source', async () => {
  const { combatantFromEntity, adjustHp } = await core;
  const source = { id: 'guard', name: 'Guard', blocks: [{ kind: 'statblock', stat: { hp: '18 (4d8)' } }] };
  const before = structuredClone(source);
  const row = combatantFromEntity(source, 'row-1');
  assert.equal(row.hp, 18); assert.equal(row.maxHp, 18); assert.equal(row.to, 'guard');
  adjustHp(row, -7); assert.equal(row.hp, 11); assert.deepEqual(source, before);
  assert.equal(combatantFromEntity({ blocks: [{ kind: 'statblock', stat: { hp: '4d8' } }] }, 'row-2').hp, '');
});

test('D&D sheets preserve zero current HP and other systems stay editable with unknown HP', async () => {
  const { combatantFromEntity } = await core;
  const entity = { id: 'hero', name: 'Hero', blocks: [{ kind: 'sheet', system: 'dnd2024', data: { hp: { max: 24, current: 0, temp: 5 } } }] };
  const row = combatantFromEntity(entity, 'row-3');
  assert.equal(row.hp, 0); assert.equal(row.maxHp, 24);
  row.hp = 12; assert.equal(entity.blocks[0].data.hp.current, 0);
  assert.equal(combatantFromEntity({ blocks: [{ kind: 'sheet', system: 'vtm5', data: {} }] }, 'row-4').hp, '');
  assert.equal(combatantFromEntity(null, 'row-5').name, '');
});

// ---------- 2.0 preparation: rules-aware fights ----------
const dice = (...values) => { let i = 0; return () => (values[i++ % values.length] - 1) / 20 + 0.001; }; // d20 faces in order

test('initiative: one roll per kind, latecomers join it, advantage and disadvantage', async () => {
  const { rollInitiative, hasTwins } = await core;
  const goblin = (name) => ({ name, lib: { name: 'Goblin', pack: 'SRD' }, init: 2, initiative: '', sys: 'dnd2024' });
  const tracker = { rows: [goblin('Goblin 1'), goblin('Goblin 2'), { name: 'Ogre', init: -1, initiative: '' }] };
  assert.equal(hasTwins(tracker.rows), true);
  const { rolled, missing } = rollInitiative(tracker, tracker.rows, { sys: 'dnd2024', rng: dice(10, 15) });
  assert.deepEqual(tracker.rows.map((r) => r.initiative), [12, 12, 14]);
  assert.deepEqual(rolled.map((r) => [r.name, r.count, r.total]), [['Goblin', 2, 12], ['Ogre', 1, 14]]);
  assert.deepEqual(missing, []);
  tracker.rows.push(goblin('Goblin 3'));
  rollInitiative(tracker, [tracker.rows[3]], { sys: 'dnd2024', rng: dice(20) });
  assert.equal(tracker.rows[3].initiative, 12, 'a late goblin acts with the others');
  rollInitiative(tracker, tracker.rows.slice(0, 2), { sys: 'dnd2024', together: false, rng: dice(3, 18) });
  assert.deepEqual(tracker.rows.slice(0, 2).map((r) => r.initiative), [5, 20]);
  const one = { name: 'Solo', init: 0, initiative: '' };
  rollInitiative({ rows: [one] }, [one], { mode: 'adv', rng: dice(4, 17) }); assert.equal(one.initiative, 17);
  rollInitiative({ rows: [one] }, [one], { mode: 'dis', rng: dice(4, 17) }); assert.equal(one.initiative, 4);
});

test('Call of Cthulhu and V5 read the order off the character', async () => {
  const { rollInitiative, sortInitiative, fixedInitiative } = await core;
  const coc = { rows: [{ name: 'Edith', init: 70, sys: 'coc7' }, { name: 'Cultist', init: 45, gun: true, sys: 'coc7' }, { name: 'Thing', sys: 'coc7' }] };
  const { missing } = rollInitiative(coc, coc.rows, { sys: 'coc7' });
  assert.deepEqual(coc.rows.map((r) => r.initiative), [70, 95, undefined]);
  assert.deepEqual(missing, ['Thing']);
  assert.equal(fixedInitiative({ init: 5 }, 'dnd2024'), null);
  const v5 = { rows: [{ name: 'Hunter', init: 5, sys: 'vtm5' }, { name: 'Lucien', init: 5, sys: 'vtm5', pc: true }] };
  rollInitiative(v5, v5.rows, { sys: 'vtm5' }); sortInitiative(v5);
  assert.deepEqual(v5.rows.map((r) => r.name), ['Lucien', 'Hunter'], 'player characters win a tie');
});

test('turns pass over the fallen, unless nobody else is left', async () => {
  const { stepTurn, isDown } = await core;
  const tracker = { round: 1, active: 0, rows: [{ hp: 5 }, { hp: 0 }, { hp: -3 }, { hp: '' }] };
  const skip = (row) => isDown(row);
  stepTurn(tracker, 1, skip); assert.deepEqual([tracker.active, tracker.round], [3, 1]);
  stepTurn(tracker, 1, skip); assert.deepEqual([tracker.active, tracker.round], [0, 2]);
  stepTurn(tracker, -1, skip); assert.deepEqual([tracker.active, tracker.round], [3, 1]);
  const over = { round: 2, active: 0, rows: [{ hp: 0 }, { hp: 0 }] };
  assert.equal(stepTurn(over, 1, skip), true); assert.equal(over.active, 1);
});

test('D&D damage: temporary hit points first, half rounded down, never below zero', async () => {
  const { applyDamage, applyHealing, damageNotes, addEffect, isBloodied } = await core;
  const row = { hp: 20, maxHp: 24, tempHp: 5, sys: 'dnd2024' };
  assert.deepEqual(applyDamage(row, 7, { sys: 'dnd2024' }), { amount: 7, through: 2, was: 20, hp: 18, over: 0 });
  assert.equal(row.tempHp, 0);
  applyDamage(row, 7, { sys: 'dnd2024', half: true }); assert.equal(row.hp, 15);
  assert.equal(isBloodied(row), false);
  addEffect(row, 'Concentrating');
  const big = applyDamage(row, 9, { sys: 'dnd2024' });
  assert.equal(isBloodied(row), true);
  assert.equal(damageNotes(row, big, { sys: 'dnd2024' })[0].dc, 10);
  assert.equal(damageNotes({ effects: [{ name: 'concentrating' }] }, { amount: 27, hp: 5 }, { sys: 'dnd2024' })[0].dc, 13);
  assert.equal(damageNotes({ effects: [{ name: 'Concentrating' }] }, { amount: 90, hp: 5 }, { sys: 'dnd2024' })[0].dc, 30);
  const blow = applyDamage(row, 31, { sys: 'dnd2024' });
  assert.equal(row.hp, 0); assert.equal(blow.over, 25);
  assert.match(damageNotes(row, blow, { sys: 'dnd2024', pc: true })[0].text, /^Dead/);
  assert.deepEqual(damageNotes(row, blow, { sys: 'dnd2024' }), [], 'a creature at 0 needs no reminder');
  applyHealing(row, 99, { sys: 'dnd2024' }); assert.equal(row.hp, 24);
  assert.equal(applyDamage({ hp: '' }, 3, { sys: 'dnd2024' }), false, 'unknown HP stays unknown');
  assert.equal(applyDamage(row, 0), false);
  const plain = { hp: 2 }; applyDamage(plain, 5); assert.equal(plain.hp, -3, 'without rules, HP goes on below zero');
});

test('Call of Cthulhu damage: armor, major wounds, dying', async () => {
  const { applyDamage, damageNotes, isMajorWound, addEffect } = await core;
  const row = { hp: 12, maxHp: 12, armor: 2, sys: 'coc7' };
  const first = applyDamage(row, 8, { sys: 'coc7' });
  assert.equal(row.hp, 6); assert.equal(first.stopped, 2); assert.equal(isMajorWound(row, first), true);
  addEffect(row, 'Major wound');
  const second = applyDamage(row, 9, { sys: 'coc7' });
  assert.equal(row.hp, 0);
  assert.ok(damageNotes(row, second, { sys: 'coc7' }).some((n) => /dying/.test(n.text)));
  assert.equal(damageNotes(row, applyDamage(row, 2, { sys: 'coc7' }), { sys: 'coc7' })[0].text, 'Armor stopped all of it.');
  const fresh = { hp: 10, maxHp: 10 };
  assert.match(damageNotes(fresh, applyDamage(fresh, 11, { sys: 'coc7' }), { sys: 'coc7' })[0].text, /^Dead/);
});

test('V5 damage: Superficial is halved and turns Aggravated on a full track', async () => {
  const { applyDamage, applyHealing, isDown, isImpaired } = await core;
  const row = { maxHp: 5, sys: 'vtm5' };
  applyDamage(row, 5, { sys: 'vtm5' }); assert.deepEqual([row.sup, row.agg, row.hp], [3, 0, 2]);
  applyDamage(row, 1, { sys: 'vtm5', aggravated: true }); assert.deepEqual([row.sup, row.agg, row.hp], [3, 1, 1]);
  applyDamage(row, 4, { sys: 'vtm5' }); assert.deepEqual([row.sup, row.agg, row.hp], [3, 2, 0]);
  assert.equal(isImpaired(row), true); assert.equal(isDown(row), false, 'a full track impairs; it does not end them');
  applyDamage(row, 3, { sys: 'vtm5', aggravated: true });
  assert.deepEqual([row.sup, row.agg], [0, 5]); assert.equal(isDown(row), true);
  assert.equal(applyHealing(row, 2, { sys: 'vtm5' }), false, 'mending does not touch Aggravated');
});

test('V5 rows that only have hit points count the missing ones as Superficial', async () => {
  const { applyDamage, applyHealing, trackMarks } = await core;
  const typed = { hp: 4, maxHp: 6, sys: 'vtm5' };
  assert.deepEqual(trackMarks(typed), { sup: 2, agg: 0 }); assert.equal('sup' in typed, false, 'looking writes nothing');
  applyDamage(typed, 1, { sys: 'vtm5' }); assert.deepEqual([typed.sup, typed.agg, typed.hp], [3, 0, 3]);
  const hurt = { hp: 1, maxHp: 5, sys: 'vtm5' };
  applyHealing(hurt, 2, { sys: 'vtm5' }); assert.deepEqual([hurt.sup, hurt.hp], [2, 3]);
  assert.deepEqual(trackMarks({ hp: '', maxHp: 5 }), { sup: 0, agg: 0 }, 'no hit points noted means none are missing');
  assert.deepEqual(trackMarks({ hp: 3, maxHp: 5, sup: 0, agg: 2 }), { sup: 0, agg: 2 }, 'marked boxes are taken as they are');
});

test('conditions: added once, counted in rounds, removed cleanly', async () => {
  const { addEffect, removeEffect, hasEffect, effectsOf, roundsLeft } = await core;
  const row = {};
  addEffect(row, 'Frightened', { rounds: 2, round: 3 }); addEffect(row, 'frightened', { rounds: 1, round: 3 }); addEffect(row, 'Prone');
  assert.equal(row.effects.length, 2); assert.equal(hasEffect(row, 'PRONE'), true);
  assert.equal(roundsLeft(row.effects[0], 3), 1); assert.equal(roundsLeft(row.effects[0], 4), 0); assert.equal(roundsLeft(row.effects[1], 9), null);
  assert.equal(removeEffect(row, 'Stunned'), false); removeEffect(row, 'Prone'); removeEffect(row, 'Frightened');
  assert.equal('effects' in row, false);
  assert.deepEqual(effectsOf({ effects: 'broken' }), []); assert.equal(addEffect(row, '  '), false);
});

test('names, rows from statblocks and sheets, and rolled hit points', async () => {
  const { freshNames, fromStat, combatantFromEntity, rollHitPoints } = await core;
  assert.deepEqual(freshNames([], 'Goblin', 1), ['Goblin']);
  assert.deepEqual(freshNames([], 'Goblin', 2), ['Goblin 1', 'Goblin 2']);
  assert.deepEqual(freshNames([{ name: 'Goblin' }], 'Goblin', 2), ['Goblin 2', 'Goblin 3']);
  assert.deepEqual(freshNames([{ name: 'goblin 7' }], 'Goblin'), ['Goblin 8']);
  assert.deepEqual(fromStat({ hp: '7 (2d6)', ac: '15 (leather armor, shield)', dex: 14 }), { hp: 7, maxHp: 7, sys: 'dnd2024', ac: 15, init: 2 });
  assert.equal(fromStat({ hp: '20', dex: 10, vitals: [{ k: 'Initiative', v: '+5 (15)' }] }).init, 5);
  const v5 = combatantFromEntity({ id: 'l', name: 'Lucien', blocks: [{ kind: 'sheet', system: 'vtm5', data: { attributes: { stamina: 3, composure: 2 }, skills: { Awareness: 3 }, health: { superficial: 2, aggravated: 1 } } }] }, 'x');
  assert.deepEqual([v5.maxHp, v5.hp, v5.sup, v5.agg, v5.init], [6, 3, 2, 1, 5]);
  assert.equal(rollHitPoints('7 (2d6)', () => 0.999), 12); assert.equal(rollHitPoints('26 (4d8+8)', () => 0), 12);
  assert.equal(rollHitPoints('18'), 18); assert.equal(rollHitPoints('lots'), null);
});

test('ending a fight keeps the party, with the hit points they have', async () => {
  const { endFight, isParty, namesOf } = await core;
  const rows = [{ to: 'bram', name: 'Bram', hp: 4, initiative: 12, effects: [{ name: 'Prone' }] }, { name: 'Goblin 1' }, { name: 'Goblin 2' }, { name: 'Guide', pc: true, initiative: 3 }];
  assert.equal(isParty(rows[0], ['bram']), true); assert.equal(isParty({ to: 'bram', pc: false }, ['bram']), false);
  assert.equal(namesOf(rows), 'Bram, Goblin ×2, Guide');
  const tracker = { round: 6, active: 2, rows };
  endFight(tracker, { party: ['bram'] });
  assert.deepEqual(tracker, { round: 1, active: 0, rows: [{ to: 'bram', name: 'Bram', hp: 4, initiative: '' }, { name: 'Guide', pc: true, initiative: '' }] });
  endFight(tracker, { party: ['bram'], keepParty: false }); assert.deepEqual(tracker.rows, []);
});
