'use strict';
// "Test this fight": reading statblocks as the books word them, the template
// party, and the simulator that plays them against each other.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./module-loader');
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const file = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../public', name), 'utf8'));
const bestiary = file('bestiary/srd-bestiary.json').monster;
async function srd(name) {
  const { monsterToStat } = await load('importers.js'), { readStatblock } = await load('fight/reader.js');
  return readStatblock(monsterToStat(bestiary.find((m) => m.name === name)), name);
}
const dice = (option) => option.dmg.map((d) => `${d.n}d${d.d}+${d.plus} ${d.type}`).join(' & ');
const parts = (multi) => multi.parts.map(([o, n]) => `${n} ${o.name}`).join(', ');

// an invented creature, worded and tagged the way the 2024 books are
const WARDEN = {
  name: 'Fen Warden', size: ['L'], type: 'monstrosity', ac: [16], hp: { average: 110, formula: '13d10 + 39' }, speed: { walk: 30 },
  str: 18, dex: 12, con: 16, int: 6, wis: 12, cha: 8, save: { con: '+6' }, resist: ['cold'], conditionImmune: ['prone'], cr: '6', passive: 11,
  trait: [{ name: 'Magic Resistance', entries: ['The warden has {@variantrule Advantage|XPHB} on saving throws against spells and other magical effects.'] }],
  action: [
    { name: 'Multiattack', entries: ['The warden makes two Root Lash attacks. It can replace one attack with a use of Mire Pull if available.'] },
    { name: 'Root Lash', entries: ['{@atkr m} {@hit 7}, reach 10 ft. {@h}13 ({@damage 2d8 + 4}) Bludgeoning damage plus 3 ({@damage 1d6}) Poison damage. If the target is a Large or smaller creature, it has the {@condition Grappled|XPHB} condition (escape {@dc 14}).'] },
    { name: 'Mire Pull', entries: ['{@actSave str} {@dc 15}, one Large or smaller creature {@condition Grappled|XPHB} by the warden. {@actSaveFail} 18 ({@damage 4d8}) Cold damage. {@actSaveSuccess} Half damage.'] },
    { name: 'Spore Breath {@recharge 5}', entries: ['{@actSave con} {@dc 14}, each creature in a 30-foot {@variantrule Cone [Area of Effect]|XPHB|Cone}. {@actSaveFail} 27 ({@damage 6d8}) Poison damage, and the target has the {@condition Poisoned|XPHB} condition until the end of its next turn. {@actSaveSuccess} Half damage only.'] },
  ],
  bonus: [{ name: 'Rampage {@recharge 6}', entries: ['Immediately after dealing damage to a creature that was already {@variantrule Bloodied|XPHB}, the warden moves up to half its Speed, and it makes one Root Lash attack.'] }],
};

test('2014 statblocks are read as they are worded', async () => {
  const dragon = await srd('Young Red Dragon');
  const bite = dragon.options.find((o) => o.name === 'Bite'), breath = dragon.options.find((o) => /Breath/.test(o.name)), multi = dragon.options.find((o) => o.type === 'multi');
  assert.deepEqual([dragon.ac, dragon.hp, bite.bonus, dice(bite)], [18, 178, 10, '2d10+6 piercing & 1d6+0 fire']);
  assert.deepEqual([breath.type, breath.dc, breath.save, breath.half, dice(breath)], ['save', 17, 'dex', true, '16d6+0 fire']);
  assert.ok(breath.recharge, 'the breath weapon has to come back first');
  assert.equal(parts(multi), '1 Bite, 2 Claw'); assert.ok(dragon.immune.has('fire'));
  const troll = await srd('Troll');
  assert.ok(troll.traits.regen); assert.equal(parts(troll.options.find((o) => o.type === 'multi')), '1 Bite, 2 Claw');
  const boss = await srd('Adult Red Dragon');
  assert.equal(boss.legendaryUses, 3); assert.equal(boss.traits.legendaryResist, 3); assert.ok(boss.legendary.length >= 2);
});

test('2024 statblocks are read through the importer, with their words in place', async () => {
  const { monsterToStat } = await load('importers.js'), { readStatblock } = await load('fight/reader.js');
  const stat = monsterToStat(WARDEN), text = JSON.stringify(stat);
  assert.doesNotMatch(text, /\{@|XPHB/);
  assert.match(text, /Melee Attack Roll: \+7, reach 10 ft\./); assert.match(text, /Strength Saving Throw: DC 15/); assert.match(text, /Failure: /);
  const before = structuredClone(stat), warden = readStatblock(stat, 'Fen Warden');
  assert.deepEqual(stat, before, 'reading changes nothing');
  const lash = warden.options.find((o) => o.name === 'Root Lash'), pull = warden.options.find((o) => o.name === 'Mire Pull'), breath = warden.options.find((o) => /Spore Breath/.test(o.name)), multi = warden.options.find((o) => o.type === 'multi');
  assert.deepEqual([lash.bonus, dice(lash), lash.cond.kind], [7, '2d8+4 bludgeoning & 1d6+0 poison', 'grab']);
  assert.ok(pull.needs, 'only someone it holds can be pulled under'); assert.equal(pull.targets || 1, 1);
  assert.deepEqual([breath.dc, breath.save, breath.half, breath.cond.kind], [14, 'con', true, 'shaken']); assert.ok(breath.targets > 1); assert.ok(breath.recharge);
  assert.equal(parts(multi), '2 Root Lash'); assert.ok(warden.traits.magicResist); assert.ok(warden.steady.has('prone')); assert.ok(warden.resist.has('cold'));
  assert.equal(warden.saves.con, 6);
});

test('text that an earlier version imported without its labels still reads right', async () => {
  const { statText, shownSpeed } = await load('stattext.js'), { readAction } = await load('fight/reader.js');
  assert.deepEqual(['30 ft., alternate undefined ft.', '30 ft., fly 60 ft. (hover)', '', undefined].map(shownSpeed), ['30 ft.', '30 ft., fly 60 ft. (hover)', '', undefined]);
  assert.equal(statText('m +8, reach 5 ft. 13 (2d8 + 4) Slashing damage.'), 'Melee Attack Roll: +8, reach 5 ft. 13 (2d8 + 4) Slashing damage.');
  const shown = statText('dex DC 17, each creature in a 60-foot Cone.  56 (16d6) Fire damage.  Half damage.');
  assert.equal(shown, 'Dexterity Saving Throw: DC 17, each creature in a 60-foot Cone. Failure: 56 (16d6) Fire damage. Success: Half damage.');
  assert.equal(statText('Melee Weapon Attack: +4 to hit, reach 5 ft.'), 'Melee Weapon Attack: +4 to hit, reach 5 ft.');
  const said = [].concat(readAction('Fire Breath', shown)).find((o) => o?.type === 'save');
  assert.deepEqual([said.dc, said.save, said.half, dice(said)], [17, 'dex', true, '16d6+0 fire']);
});

test('conditions that only follow a charge, a kill or a long rest do not count', async () => {
  const { conditionIn } = await load('fight/reader.js');
  assert.equal(conditionIn('If the target is a creature and the owlbear moved 20+ feet straight toward it, the target has the Prone condition.'), null);
  assert.equal(conditionIn('If the target is reduced to 0 Hit Points by this attack, the target becomes Stable but has the Paralyzed condition for 1 hour.'), null);
  assert.equal(conditionIn('The target has the Paralyzed condition until the start of its next turn.').kind, 'out');
});

test('nearly every bundled creature has something to fight with', async () => {
  const { monsterToStat } = await load('importers.js'), { readStatblock } = await load('fight/reader.js');
  const mute = bestiary.filter((m) => { const c = readStatblock(monsterToStat(m), m.name); assert.ok(c.hp > 0 && c.ac > 0, m.name); return !c.options.length; }).map((m) => m.name);
  assert.deepEqual(mute.sort(), ['Frog', 'Sea Horse', 'Shrieker']);
});

test('the spells characters cast match the bundled SRD spells', async () => {
  const { SPELLS } = await load('fight/spells.js'), list = file('srd52/spells.json').spells;
  for (const [key, s] of Object.entries(SPELLS)) {
    const spell = list.find((x) => x.name.toLowerCase() === key);
    assert.ok(spell, `${key} is an SRD spell`); assert.equal(s.level || 0, spell.level, key);
  }
  // the growth per slot was wrong for 50 spells once
  const growth = (name) => /\d+d\d+/.exec(list.find((s) => s.name === name).higherLevel)[0];
  assert.deepEqual(['Fireball', 'Cone of Cold', 'Disintegrate', 'Cure Wounds', 'Guiding Bolt', 'Inflict Wounds'].map(growth), ['1d6', '1d8', '3d6', '2d8', '1d6', '1d10']);
});

test('the template party grows with its level', async () => {
  const { CLASS_NAMES, templateMember, templateParty } = await load('fight/party.js');
  assert.equal(CLASS_NAMES.length, 12);
  for (const cls of CLASS_NAMES) {
    let last = 0;
    for (let level = 1; level <= 20; level++) {
      const m = templateMember(cls, level);
      assert.ok(m.hp > last, `${cls} ${level}`); last = m.hp;
      assert.ok(m.ac >= 10 && m.options.length && Object.values(m.saves).every(Number.isFinite), `${cls} ${level}`);
    }
  }
  assert.deepEqual(templateParty([5, 5, 4]).map((m) => `${m.name} ${m.level}`), ['Fighter 5', 'Cleric 5', 'Rogue 4']);
  assert.equal(new Set(templateParty(Array(14).fill(3)).map((m) => m.name)).size, 14, 'no two share a name');
});

test('a fight is the same for the same seed, however it is cut into pieces', async () => {
  const { stage, tally, runFights, sum } = await load('fight/sim.js'), { templateParty } = await load('fight/party.js');
  const setup = () => stage({ party: templateParty([5, 5, 5, 5]), foes: [{ creature: warband[0], count: 2 }, { creature: warband[1], count: 1 }] });
  const warband = [await srd('Ogre'), await srd('Manticore')];
  const whole = runFights(tally(setup()), 120, 'seed'), pieces = tally(setup());
  for (let i = 0; i < 8; i++) runFights(pieces, 15, 'seed');
  assert.deepEqual(sum(whole), sum(pieces));
  assert.notDeepEqual(sum(whole), sum(runFights(tally(setup()), 120, 'another')));
  const r = sum(whole);
  assert.equal(r.fights, 120); assert.ok(Math.abs(r.members.reduce((s, m) => s + m.share, 0) - 1) < 1e-9);
  for (const key of ['win', 'drop', 'death', 'hp', 'slots']) assert.ok(r[key] >= 0 && r[key] <= 1, key);
});

test('easy fights are won, hopeless ones lost, and more foes never help', async () => {
  const { stage, tally, runFights, sum, verdict } = await load('fight/sim.js'), { templateParty } = await load('fight/party.js');
  const fight = async (level, name, count, more = {}) => sum(runFights(tally(stage({ party: templateParty(Array(4).fill(level)), foes: [{ creature: await srd(name), count }], ...more })), 200, 'odds'));
  const easy = await fight(5, 'Goblin', 3), hopeless = await fight(3, 'Adult Red Dragon', 1);
  assert.ok(easy.win > 0.99 && easy.death < 0.02); assert.equal(verdict(easy).key, 'easy');
  assert.ok(hopeless.win < 0.05); assert.equal(verdict(hopeless).key, 'deadly');
  const odds = []; for (const n of [1, 3, 5, 8]) odds.push((await fight(4, 'Ogre', n)).win);
  assert.ok(odds.every((x, i) => !i || x <= odds[i - 1] + 0.02), String(odds)); assert.ok(odds[0] > 0.95 && odds[3] < 0.5, String(odds));
  const rested = await fight(5, 'Troll', 2), worn = await fight(5, 'Troll', 2, { worn: true }), harsh = await fight(5, 'Troll', 2, { harsh: true });
  assert.ok(worn.win <= rested.win && worn.drop > rested.drop); assert.ok(harsh.death > rested.death);
});

test('a character is read off its sheet, and a sheet full of nonsense still fights', async () => {
  const { memberFromSheet } = await load('fight/party.js'), { stage, tally, runFights, sum } = await load('fight/sim.js');
  const mage = memberFromSheet({ klass: { name: 'Wizard', level: 5 }, hp: { max: 27, current: 3 }, ac: 12, saves: ['int', 'wis'], abilities: { str: 8, dex: 14, con: 12, int: 18, wis: 10, cha: 10 },
    attacks: [{ name: 'Dagger', bonus: 5, damage: '1d4+2 piercing' }], spellcasting: { dc: 15, attackBonus: 7, slots: { 1: { max: 4, used: 0 }, 2: { max: 3, used: 0 }, 3: { max: 2, used: 0 } }, cantrips: ['Fire Bolt'], prepared: ['Fireball', 'Mage Armor', 'Shield', 'Tiny Hut'] } }, 'Odile');
  assert.deepEqual([mage.name, mage.hp, mage.ac, mage.known, mage.saves.int, mage.init], ['Odile', 27, 15, true, 7, 2]);
  assert.equal(mage.options.find((o) => o.name === 'Fireball').dc, 15); assert.equal(mage.traits.shield, true); assert.deepEqual(mage.slots.slice(0, 4), [4, 3, 2, 0]);
  assert.ok(!mage.options.some((o) => /Tiny Hut/.test(o.name)));
  const stranger = memberFromSheet({ klass: { name: 'Artificer', level: 4 }, hp: { max: '31' }, ac: '17', attacks: [{ name: 'Crossbow', bonus: '+6', damage: '1d8 + 4 piercing' }] }, 'Pim');
  assert.deepEqual([stranger.known, stranger.hp, stranger.ac, stranger.options[0].bonus], [false, 31, 17, 6]);
  const goblin = await srd('Goblin');
  for (const junk of [undefined, {}, { klass: 'Wizard', hp: 'lots', ac: null, attacks: [null, { damage: 7 }], spellcasting: { slots: 'x', prepared: [null, 4] } }]) {
    const r = sum(runFights(tally(stage({ party: [memberFromSheet(junk, 'X')], foes: [{ creature: goblin, count: 1 }] })), 20, 'junk'));
    assert.equal(r.fights, 20); assert.ok(Number.isFinite(r.rounds) && Number.isFinite(r.hp));
  }
});
