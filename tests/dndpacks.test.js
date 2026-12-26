'use strict';
// Imported 5e.tools packs in the D&D creator (sheets/dndpacks.js): which book's
// version of a name counts, what the rows give a character, and that all of it
// levels up. The rows have the shape a download has; everything in them is made up.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');
const { dndLibrary, seeded, levelsLikeBuilding } = require('./dndlibrary');

let rules, choices, build, drafts, auto, levels;
before(async () => {
  [rules, choices, build, drafts, auto, levels] = await Promise.all(['dndrules', 'dndchoices', 'dndbuild', 'dnddraft', 'dndauto', 'dndadvance'].map((name) => load(`sheets/${name}.js`)));
});
const named = (rows, name) => rows.find((x) => x.name === name), names = (rows) => rows.map((x) => x.name);
const libraryOf = (data) => dndLibrary([{ name: 'Home brew', data }]);
const STEPS = ['class', 'species', 'background', 'abilities', 'features', 'improvements', 'skills', 'equipment', 'spells', 'review'];
/** A finished draft with these choices made first, checked step by step, and its sheet. */
function made(lib, klass, level, more = {}, seed = 1) {
  const draft = auto.autoDraft({ name: 'Test', level, klass: named(lib.classes, klass), species: named(lib.species, 'Orc'), background: named(lib.backgrounds, 'Soldier'), ...more }, lib, seeded(seed)), state = drafts.draftState(draft, lib);
  assert.deepEqual(STEPS.map((step) => drafts.stepProblem(state, lib, step)).filter(Boolean), []);
  const sheet = build.buildCharacter(draft, lib).data;
  assert.doesNotMatch(JSON.stringify(sheet), /undefined|NaN|\{@/);
  return { draft, sheet };
}
const asks = (lib, draft) => choices.asksFor(choices.whoIs(draft), lib), askOf = (lib, draft, key) => asks(lib, draft).find((a) => a.key === key);

const spell = (name, level, lists, more) => ({ name, level, source: 'HB', school: 'V', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 60 } }, components: { v: true },
  duration: [{ type: 'instant' }], entries: ['A spark leaps to the target.'], ...(lists ? { classes: { fromClassList: lists.map((n) => ({ name: n })) } } : {}), ...more });
const feat = (name, more) => ({ name, source: 'HB', category: 'G', entries: [`About ${name}.`], ...more });
const subFeature = (klass, sub, level, name, text) => ({ name, level, className: klass, subclassShortName: sub, subclassSource: 'HB', source: 'HB', entries: [].concat(text) });

test('one name is one row: the free rules first, then the current books, then the newest import', async () => {
  const lamp = (source, edition, text) => ({ name: 'Lamplighter', source, edition, skillProficiencies: [{ perception: true, stealth: true }], entries: [text] });
  const lib = await dndLibrary([
    { name: 'Second import', data: { feat: [feat('Kite Flyer', { entries: ['the newest'] }), feat('Grappler', { entries: ['not the free one'] })], background: [lamp('PHB', 'classic', 'the older rules')] } },
    { name: 'First import', data: { feat: [feat('Kite Flyer', { entries: ['an earlier one'] })], background: [lamp('HB', 'one', 'the current rules')] } },
  ]);
  assert.equal(named(lib.feats, 'Kite Flyer').text, 'the newest');
  assert.notEqual(named(lib.feats, 'Grappler').text, 'not the free one');
  assert.equal(lib.backgrounds.filter((b) => b.name === 'Lamplighter').length, 1);
  assert.equal(named(lib.backgrounds, 'Lamplighter').text, 'the current rules'); assert.equal(named(lib.backgrounds, 'Lamplighter')._pack, 'First import');
});

test('what a newer book printed again under another name waits until it is asked for, or stays where a sheet has it', async () => {
  const lib = await libraryOf({ spell: [spell('Old Spark', 1, ['Wizard'], { reprintedAs: ['New Spark|HB'] }), spell('New Spark', 1, ['Wizard'])] }), wizard = named(lib.classes, 'Wizard');
  const offered = (draft) => names(rules.classSpells(lib, wizard, 1, draft)).filter((n) => /Spark/.test(n)).sort();
  assert.deepEqual(offered({}), ['New Spark']);
  assert.deepEqual(offered({ replaced: true }), ['New Spark', 'Old Spark']);
  const { sheet } = made(lib, 'Wizard', 2);
  assert.deepEqual(offered(choices.whoOnSheet(sheet, wizard, lib)), ['New Spark']);
  sheet.spellcasting.spellbook.push('Old Spark');
  assert.deepEqual(offered(choices.whoOnSheet(sheet, wizard, lib)), ['New Spark', 'Old Spark']);
});

test('what a book has under a name of its own is not offered beside the free rules’ one', async () => {
  const lib = await libraryOf({ spell: [spell('Old Mab’s Tiny Hut', 3, ['Wizard'], { srd52: 'Tiny Hut' })], item: [{ name: 'Old Mab’s Handy Haversack', source: 'HB', rarity: 'rare', wondrous: true, srd52: 'Handy Haversack', entries: ['A bag.'] }],
    subclass: [{ name: 'Order of the Hut', shortName: 'Hut', source: 'HB', edition: 'one', className: 'Cleric', classSource: 'XPHB', additionalSpells: [{ prepared: { 5: ['old mab’s tiny hut|hb'] } }] }], subclassFeature: [subFeature('Cleric', 'Hut', 3, 'Order of the Hut', 'Keepers of the hut.')] });
  const huts = (draft) => names(rules.classSpells(lib, named(lib.classes, 'Wizard'), 5, draft)).filter((n) => /Tiny Hut/.test(n)).sort();
  assert.deepEqual(huts({}), ['Tiny Hut']); assert.deepEqual(huts({ replaced: ['Old Mab’s Tiny Hut'] }), ['Old Mab’s Tiny Hut', 'Tiny Hut'], 'a sheet that has it keeps it');
  assert.equal(named(lib.spells, 'Tiny Hut').aka, 'Old Mab’s Tiny Hut', 'it can be found by both');
  assert.deepEqual(names(lib.equipment.filter((e) => /Haversack/.test(e.name) && rules.isAvailable(e, {}))), ['Handy Haversack']);
  assert.ok(made(lib, 'Cleric', 5, { subclassPick: 'Order of the Hut' }).sheet.spellcasting.alwaysPrepared.includes('Tiny Hut'), 'a list from the book gives the one that counts');
  assert.ok(!('aka' in named((await dndLibrary()).spells, 'Tiny Hut')), 'and only with that book');
});

test('how often a spell is free is read from the trait when the list leaves it out', async () => {
  const trait = (name, text) => ({ name, entries: [text] }), kin = (name, lists, ...entries) => ({ name, source: 'HB', edition: 'one', size: ['M'], speed: 30, entries, additionalSpells: [{ ability: 'wis', ...lists }] });
  const lib = await libraryOf({ race: [
    kin('Lampkin', { innate: { 1: ['faerie fire'], 3: { daily: { 1: ['darkness'] } } }, known: { 1: ['light#c', 'shield'] } }, trait('Lamp Magic', 'You can cast {@spell Faerie Fire} with this trait. Once you cast it, you can’t do so again until you finish a long rest.'), trait('Lamp Oil', 'You know {@spell Light} and can cast {@spell Shield} once, and you regain the ability to do so when you finish a short or long rest.')),
    kin('Snakekin', { innate: { 1: ['animal friendship', 'jump'] } }, trait('Snake Magic', 'You can cast {@spell Animal Friendship} an unlimited number of times with this trait. You can’t cast anything else again until you finish a long rest.'), trait('Leap', 'You can cast {@spell Jump}.'))],
  subclass: [{ name: 'Order of the Hex', shortName: 'Hex', source: 'HB', edition: 'one', className: 'Cleric', classSource: 'XPHB', additionalSpells: [{ innate: { 3: ['hex', 'bane'] } }] }],
  subclassFeature: [subFeature('Cleric', 'Hex', 3, 'Order of the Hex', 'You always have the {@spell Hex} spell prepared.'), subFeature('Cleric', 'Hex', 3, 'Curses', 'You can cast {@spell Bane} without expending a spell slot.')] });
  const free = (species) => Object.fromEntries(made(lib, 'Fighter', 3, { species: named(lib.species, species) }).sheet.innateSpells.map((s) => [s.name, rules.usesText(s.uses)]));
  assert.deepEqual(free('Lampkin'), { 'Faerie Fire': '1/Long Rest', Darkness: '1/Long Rest', Light: '', Shield: '1/Short or Long Rest' });
  assert.deepEqual(free('Snakekin'), { 'Animal Friendship': 'at will', Jump: 'at will' });
  const { sheet } = made(lib, 'Cleric', 3, { subclassPick: 'Order of the Hex' });
  assert.ok(sheet.spellcasting.alwaysPrepared.includes('Hex')); assert.deepEqual(sheet.innateSpells.filter((s) => /Hex|Bane/.test(s.name)).map((s) => [s.name, s.uses]), [['Bane', 'at will']]);
});

test('backgrounds bring their gear, money, tools and feat', async () => {
  const gear = (text) => [{ type: 'list', items: [{ type: 'item', name: 'Equipment:', entry: text }] }];
  const lib = await libraryOf({
    feat: [feat('Kite Flyer', { category: 'O', skillProficiencies: [{ acrobatics: true }] })],
    background: [
      { name: 'Lamplighter', source: 'PHB', edition: 'classic', skillProficiencies: [{ perception: true, stealth: true }], toolProficiencies: [{ anyGamingSet: 1 }],
        entries: [...gear('A brass lamp, two {@item torch||torches}, 30 feet of wick, a gaming set (one of your choice), and a belt pouch containing 12 gp'), { name: 'Feature: Known by Night', entries: ['The watch lets you pass.'] }] },
      { name: 'Kite Warden', source: 'HB', edition: 'one', ability: [{ choose: { weighted: { from: ['dex', 'wis', 'cha'], weights: [2, 1] } } }], feats: [{ 'kite flyer|hb': true }], skillProficiencies: [{ choose: { from: ['nature', 'survival', 'religion'], count: 2 } }],
        toolProficiencies: [{ choose: { from: ["navigator's tools", "weaver's tools"], count: 1 } }], entries: gear('Choose A or B: (A) {@item Spear}, Kite, 8 GP; or (B) 50 GP') },
    ],
  });
  const old = made(lib, 'Fighter', 1, { background: named(lib.backgrounds, 'Lamplighter'), gearPicks: { Class: 'A' } }), bag = old.sheet.equipment, set = old.draft.picks['background tool'][0];
  assert.equal(named(bag, 'Brass lamp').qty, 1); assert.equal(named(bag, 'Torch').qty, 2); assert.equal(named(bag, '30 feet of wick').qty, 1, 'a length is one thing');
  assert.ok(named(bag, set), `${set} is the gaming set it chose`); assert.ok(old.sheet.proficiencies.tools.includes(set));
  assert.equal(old.sheet.coins.gp, 12 + 4, 'the pouch and what the Fighter has left'); assert.ok(old.sheet.features.some((f) => f.name === 'Known by Night'));
  assert.ok(old.sheet.background.feat, 'an older background leaves the origin feat to the player');

  const kite = named(lib.backgrounds, 'Kite Warden'), { draft, sheet } = made(lib, 'Rogue', 1, { background: kite, gearPicks: { Background: 'A' } });
  assert.deepEqual(kite.abilities, ['dex', 'wis', 'cha']); assert.equal(sheet.background.feat, 'Kite Flyer');
  assert.ok(sheet.features.some((f) => f.name === 'Kite Flyer')); assert.ok(sheet.skills.some((s) => s.key === 'Acrobatics'), 'the feat’s skill');
  assert.deepEqual(names(askOf(lib, draft, 'background tool').options).sort(), ["Navigator's Tools", "Weaver's Tools"]);
  assert.equal(draft.backgroundSkillPicks.length, 2); assert.ok(named(sheet.equipment, 'Spear') && named(sheet.equipment, 'Kite'));
});

test('an older class’s gear, chosen line by line, becomes an inventory', async () => {
  const lib = await libraryOf({ class: [{ name: 'Kite Knight', source: 'HB', edition: 'classic', hd: { number: 1, faces: 10 }, proficiency: ['str', 'con'], startingProficiencies: { armor: ['light', 'medium', '{@item shield|phb|shields}'], weapons: ['simple', 'martial'], skills: [{ choose: { from: ['athletics', 'history', 'survival'], count: 2 } }] },
    startingEquipment: { additionalFromBackground: true, default: ['(a) {@item chain mail|phb} or (b) {@item leather armor|phb}', 'a {@item light crossbow|phb} and 20 {@item crossbow bolts|phb|bolts}', '(a) a {@item shield|phb} or (b) any simple weapon'] } }],
  classFeature: [{ name: 'Kite Charge', level: 1, className: 'Kite Knight', classSource: 'HB', source: 'HB', entries: ['You charge.'] }] });
  const { sheet } = made(lib, 'Kite Knight', 1), bag = sheet.equipment;
  assert.ok(named(bag, 'Chain Mail') && named(bag, 'Shield')); assert.equal(bag.find((e) => /bolt/i.test(e.name)).qty, 20);
  assert.ok(sheet.attacks.some((a) => a.name === 'Light Crossbow'), 'it can be shot'); assert.ok(sheet.proficiencies.armor.includes('shield')); assert.equal(sheet.klass.hitDie, 10);
});

test('species bring skills, tools and spells, and ask what they are cast with', async () => {
  const lib = await libraryOf({
    race: [
      { name: 'Emberkin', source: 'HB', size: ['S', 'M'], speed: { walk: 35, fly: 20 }, darkvision: 60, skillProficiencies: [{ survival: true }], toolProficiencies: [{ "smith's tools": true }],
        additionalSpells: [{ ability: { choose: ['int', 'wis', 'cha'] }, known: { 1: ['fire bolt#c'] }, innate: { 3: { daily: { 1: ['burning hands'] } }, 5: { daily: { '1e': ['scorching ray'] } } } }], entries: [{ name: 'Age', entries: ['Long.'] }, { name: 'Warm Hands', entries: ['You are never cold.'] }] },
      { name: 'Watcher', source: 'HB', size: ['M'], speed: 30, skillProficiencies: [{ choose: { from: ['insight', 'perception'] } }], entries: [] },
    ],
  });
  const ember = named(lib.species, 'Emberkin'), at = (level) => made(lib, 'Fighter', level, { species: ember, picks: { size: ['Small'], 'species ability': ['Wisdom'] } }).sheet;
  const low = at(1), high = at(5);
  assert.equal(low.speed, 35); assert.equal(low.species.size, 'Small'); assert.ok(low.features.some((f) => f.name === 'Warm Hands')); assert.ok(!low.features.some((f) => f.name === 'Age'));
  assert.ok(low.skills.some((s) => s.key === 'Survival')); assert.ok(low.proficiencies.tools.includes("Smith's Tools"));
  const mine = (sheet) => sheet.innateSpells.filter((s) => s.source === 'Emberkin').map((s) => [s.name, s.ability, s.uses]);
  assert.deepEqual(mine(low), [['Fire Bolt', 'wis', undefined]]);
  assert.deepEqual(mine(high), [['Fire Bolt', 'wis', undefined], ['Burning Hands', 'wis', 1], ['Scorching Ray', 'wis', 1]]);

  // With both of its skills taken, another one takes their place.
  const taken = { species: named(lib.species, 'Watcher'), skillPicks: ['Insight', 'Perception', 'Stealth', 'Acrobatics'] }, { sheet } = made(lib, 'Rogue', 1, taken);
  assert.equal(sheet.skills.length, 4 + 2 + 1); assert.equal(new Set(sheet.skills.map((s) => s.key)).size, sheet.skills.length);
});

test('a feat checks what it needs, and gives training, spells and a save', async () => {
  const lib = await libraryOf({ feat: [
    feat('Ember Heart', { prerequisite: [{ level: 4, ability: [{ con: 13 }] }], ability: [{ choose: { from: ['int', 'wis', 'cha'], amount: 1 } }], additionalSpells: [{ ability: 'inherit', known: { _: ['light#c'] }, innate: { _: { daily: { 1: ['burning hands'] } } } }],
      entries: ['You learn two spells. Their spellcasting ability is the ability increased by this feat.'] }),
    feat('Ember Eye', { ability: [{ choose: { from: ['int', 'wis', 'cha'], amount: 1 } }], additionalSpells: [{ ability: { choose: ['int', 'wis', 'cha'] }, known: { _: ['light#c'] } }], entries: ['Intelligence, Wisdom, or Charisma is your spellcasting ability for this spell.'] }),
    feat('Ember Lord', { prerequisite: [{ level: 4, feat: ['ember heart|hb'] }] }),
    feat('Orc Song', { prerequisite: [{ race: [{ name: 'orc' }] }] }), feat('Elf Song', { prerequisite: [{ race: [{ name: 'elf' }] }] }),
    feat('Spell Smith', { prerequisite: [{ spellcasting2020: true }] }), feat('Shield Wall', { prerequisite: [{ proficiency: [{ armor: 'medium' }] }] }),
    feat('Mark of Kites', { category: 'D' }), feat('Mark of Lamps', { category: 'D', prerequisite: [{ exclusiveFeatCategory: ['D'] }] }),
    feat('Old Soldier', { armorProficiencies: [{ heavy: true }], savingThrowProficiencies: [{ choose: { from: ['str', 'dex', 'wis'] } }], expertise: [{ anyProficientSkill: 1 }], ability: [{ str: 1 }] }),
  ] });
  const { sheet } = made(lib, 'Wizard', 3), can = (name, more = {}, level = 4) => build.eligibleFeat(named(lib.feats, name), { ...levels.asItIs(sheet, named(lib.classes, 'Wizard')), ...more }, level);
  const withFeat = (name) => ({ features: [...sheet.features, { name }] });
  assert.equal(can('Ember Heart', { abilities: { ...sheet.abilities, con: 13 } }), true); assert.equal(can('Ember Heart', { abilities: { ...sheet.abilities, con: 12 } }), false); assert.equal(can('Ember Heart', { abilities: { ...sheet.abilities, con: 13 } }, 3), false);
  assert.equal(can('Ember Lord'), false); assert.equal(can('Ember Lord', withFeat('Ember Heart')), true);
  assert.equal(can('Orc Song'), true); assert.equal(can('Elf Song'), false);
  assert.equal(can('Spell Smith'), true); assert.equal(can('Spell Smith', { caster: false }), false); assert.equal(can('Shield Wall'), false);
  assert.equal(can('Mark of Lamps'), true); assert.equal(can('Mark of Lamps', withFeat('Mark of Kites')), false);

  const take = (name, featAbilities, more = {}) => made(lib, 'Rogue', 4, { improvements: { 4: { improvement: 'feat', feat: name, featAbilities } }, ...more }), high = { abilityMethod: 'manual', abilities: { str: 14, dex: 14, con: 14, int: 10, wis: 10, cha: 10 } };
  const ember = take('Ember Heart', { cha: 1 }, high);
  assert.deepEqual(ember.sheet.innateSpells.filter((s) => s.source === 'Ember Heart').map((s) => [s.name, s.ability, s.uses]), [['Light', 'cha', undefined], ['Burning Hands', 'cha', 1]], 'cast with the ability it raised');
  const ability = (who) => choices.asksFor(who, lib).find((a) => a.key === 'level 4 ability'), onSheet = choices.whoOnSheet(ember.sheet, named(lib.classes, 'Rogue'), lib);
  assert.ok(!ability(choices.whoIs(ember.draft)) && !ability(onSheet), 'which leaves nothing to ask'); assert.equal(choices.effectsOf(onSheet, lib).innate.find((s) => s.name === 'Light').ability, 'cha');
  assert.equal(ability(choices.whoIs(take('Ember Eye', { cha: 1 }, high).draft)).options.length, 3, 'a feat that lets you choose still asks');
  const soldier = take('Old Soldier', {}, high).sheet;
  assert.ok(soldier.proficiencies.armor.includes('heavy')); assert.equal(soldier.saves.length, 3); assert.equal(soldier.skills.filter((s) => s.prof === 'expert').length, 3, 'two from the Rogue, one from the feat');
});

test('a tool somebody has already is not one to choose again', async () => {
  const smith = { source: 'HB', edition: 'one', skillProficiencies: [{ history: true, survival: true }], entries: [] };
  const lib = await libraryOf({
    feat: [feat('Handy', { category: 'O', toolProficiencies: [{ anyArtisansTool: 3 }] })], race: [{ name: 'Emberkin', source: 'HB', size: ['M'], speed: 30, toolProficiencies: [{ "smith's tools": true, "weaver's tools": true }], entries: [] }],
    background: [{ name: 'Smith', ...smith, feats: [{ 'handy|hb': true }], toolProficiencies: [{ "smith's tools": true }] }, { name: 'Trader', ...smith, feats: [{ 'handy|hb': true }], toolProficiencies: [{ choose: { from: ["smith's tools", "weaver's tools"], count: 1 } }] }],
  }), off = (ask) => names(ask.options.filter((o) => o.off)).sort();
  const own = made(lib, 'Fighter', 1, { background: named(lib.backgrounds, 'Smith') });
  assert.deepEqual(off(askOf(lib, own.draft, 'origin tools')), ["Smith's Tools"]); assert.equal(new Set(own.sheet.proficiencies.tools).size, 4);
  // With both of its tools taken, any other will do.
  const both = made(lib, 'Fighter', 1, { background: named(lib.backgrounds, 'Trader'), species: named(lib.species, 'Emberkin') });
  assert.deepEqual(off(askOf(lib, both.draft, 'background tool')), ["Smith's Tools", "Weaver's Tools"]); assert.equal(new Set(both.sheet.proficiencies.tools).size, 2 + 1 + 3);
});

test('a feat is still worth taking when its ability is at 20 already', async () => {
  const lib = await libraryOf({ feat: [feat('Iron Grip', { ability: [{ choose: { from: ['str', 'con'], amount: 1 } }] }), feat('Iron Will', { ability: [{ str: 1 }] })] });
  const scores = (str, con) => ({ abilities: { str, dex: 10, con, int: 10, wis: 10, cha: 10 }, features: [] }), says = (name, featAbilities, data) => build.improvementProblem({ improvement: 'feat', feat: name, featAbilities }, data, 8, lib.feats);
  assert.match(says('Iron Grip', {}, scores(20, 14)), /Assign/); assert.equal(says('Iron Grip', { con: 1 }, scores(20, 14)), ''); assert.match(says('Iron Grip', { str: 1 }, scores(20, 14)), /can’t raise STR above 20/);
  assert.equal(says('Iron Grip', {}, scores(20, 20)), ''); assert.equal(says('Iron Will', {}, scores(20, 14)), '');
  assert.equal(build.improve(scores(20, 14).abilities, { improvement: 'feat', feat: 'Iron Will' }, lib.feats).str, 20); assert.equal(build.improve(scores(19, 14).abilities, { improvement: 'feat', feat: 'Iron Will' }, lib.feats).str, 20);
});

const LANTERN = {
  subclass: [{ name: 'Order of the Lantern', shortName: 'Lantern', source: 'HB', edition: 'one', className: 'Cleric', classSource: 'XPHB', additionalSpells: [{ prepared: { 3: ['faerie fire', 'darkvision'], 5: ['daylight'] }, expanded: { s2: ['lamp dart'] } }],
    optionalfeatureProgression: [{ name: 'Lantern Tricks', featureType: ['HB:L'], progression: { 3: 1, 6: 2 } }] }],
  subclassFeature: [
    subFeature('Cleric', 'Lantern', 3, 'Order of the Lantern', 'Keepers of the light.'),
    subFeature('Cleric', 'Lantern', 3, 'Watch Training', 'You gain proficiency with Martial weapons and training with Heavy armor. You learn to speak, read, and write Celestial. You gain proficiency in one of the following skills of your choice: {@skill Arcana}, {@skill Nature}, or {@skill Survival}.'),
    subFeature('Cleric', 'Lantern', 3, 'Lantern Tricks', 'You learn a lantern trick of your choice.'),
    subFeature('Cleric', 'Lantern', 6, 'Patron Star', 'When you gain this feature, choose one of the seven stars to guide you.'),
    subFeature('Cleric', 'Lantern', 6, 'Steady Flame', 'Whenever you cast a spell, choose a creature you can see within 30 feet of you.'),
  ],
  optionalfeature: [{ name: 'Blinding Flash', source: 'HB', featureType: ['HB:L'], entries: ['Everyone looks away.'] }, { name: 'Long Shadow', source: 'HB', featureType: ['HB:L'], entries: ['Your shadow points the way.'] }, { name: 'Night Sun', source: 'HB', featureType: ['HB:L'], prerequisite: [{ level: { level: 11, class: { name: 'Cleric' } } }], entries: ['It is noon.'] }],
  spell: [spell('Lamp Dart', 2, ['Wizard']), spell('Moth Cloud', 1, [], { classes: { fromClassList: [], fromSubclass: [{ class: { name: 'Cleric' }, subclass: { name: 'Order of the Lantern', shortName: 'Lantern' } }] } })],
};

test('a subclass trains what its text says, and brings its spells and its own list of options', async () => {
  const lib = await libraryOf(LANTERN), { draft, sheet } = made(lib, 'Cleric', 6, { subclassPick: 'Order of the Lantern' });
  assert.ok(sheet.proficiencies.weapons.includes('martial') && sheet.proficiencies.armor.includes('heavy') && sheet.languages.includes('Celestial'));
  const skill = askOf(lib, draft, 'watch training skills');
  assert.deepEqual(names(skill.options), ['Arcana', 'Nature', 'Survival']); assert.equal(skill.pick, 1);
  assert.deepEqual(sheet.spellcasting.alwaysPrepared.filter((n) => /Faerie|Darkvision|Daylight/.test(n)), ['Faerie Fire', 'Darkvision', 'Daylight']);
  const list = names(rules.classSpells(lib, draft.klass, 6, {}, { subclass: named(draft.klass.subclasses, 'Order of the Lantern'), rows: LANTERN.subclass[0].additionalSpells }));
  assert.ok(list.includes('Lamp Dart') && list.includes('Moth Cloud')); assert.ok(!names(rules.classSpells(lib, draft.klass, 6)).some((n) => /Lamp Dart|Moth Cloud/.test(n)), 'nobody else gets them');
  const tricks = askOf(lib, draft, 'lantern tricks');
  assert.equal(tricks.pick, 2); assert.match(named(tricks.options, 'Night Sun').off, /level 11/); assert.ok(sheet.features.some((f) => f.name === 'Long Shadow' && f.source === 'Lantern Tricks'));
  // Only what no question covers is left for a note; what is chosen while playing isn't.
  assert.deepEqual(names(choices.notedFeatures(choices.whoIs(draft), lib)), ['Patron Star']);
});

test('a subclass from a pack levels up to the same sheet as building it', async () => {
  const lib = await libraryOf({ ...LANTERN,
    subclass: [...LANTERN.subclass, { name: 'Rune Fencer', shortName: 'Rune Fencer', source: 'HB', edition: 'one', className: 'Fighter', classSource: 'XPHB', spellcastingAbility: 'int', casterProgression: '1/3',
      cantripProgression: [0, 0, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3], preparedSpellsProgression: [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13], additionalSpells: [{ expanded: { s0: [{ all: 'level=0|class=Wizard' }], s1: [{ all: 'level=1|class=Wizard' }], s2: [{ all: 'level=2|class=Wizard' }], s3: [{ all: 'level=3|class=Wizard' }], s4: [{ all: 'level=4|class=Wizard' }] } }],
      subclassTableGroups: [{ colLabels: ['1st', '2nd', '3rd', '4th'], rowsSpellProgression: Array.from({ length: 20 }, (_, i) => (i < 2 ? [0, 0, 0, 0] : [Math.min(4, i < 3 ? 2 : i < 6 ? 3 : 4), i < 6 ? 0 : i < 9 ? 2 : 3, i < 12 ? 0 : i < 15 ? 2 : 3, i < 18 ? 0 : 1])) }] }],
    subclassFeature: [...LANTERN.subclassFeature, subFeature('Fighter', 'Rune Fencer', 3, 'Rune Casting', 'You have learned to cast spells.')],
  });
  const kit = { lib, build, choices, levels }, start = (klass) => made(lib, klass, 1).draft;
  const cleric = levelsLikeBuilding(kit, start('Cleric'), 12, seeded(4), 'Order of the Lantern');
  assert.equal(cleric.features.filter((f) => f.source === 'Lantern Tricks').length, 2);
  const fencer = levelsLikeBuilding(kit, start('Fighter'), 20, seeded(5), 'Rune Fencer'), cast = fencer.spellcasting;
  assert.equal(cast.ability, 'int'); assert.equal(cast.cantrips.length, 3); assert.equal(cast.prepared.length, 13); assert.deepEqual(Object.values(cast.slots).map((s) => s.max), [4, 3, 3, 1]);
  assert.ok(cast.prepared.every((n) => named(lib.spells, n).classes.includes('Wizard')));
  const fighter = named(lib.classes, 'Fighter'), best = (klass) => rules.abilityOrder(klass).slice(0, 4);
  assert.deepEqual(best(fighter), ['str', 'con', 'dex', 'wis']); assert.deepEqual(best(rules.casterOf(fighter, named(fighter.subclasses, 'Rune Fencer'))), ['str', 'con', 'int', 'dex'], 'scores that suit its spells too');
});

test('a casting subclass without its spell table still makes a sheet, with its spells left to the text', async () => {
  const lib = await libraryOf({ subclass: [{ name: 'Rune Fencer', shortName: 'Rune Fencer', source: 'HB', className: 'Fighter', classSource: 'XPHB', spellcastingAbility: 'int', casterProgression: '1/3' }], subclassFeature: [subFeature('Fighter', 'Rune Fencer', 3, 'Rune Casting', 'You have learned to cast spells.')] });
  const { sheet } = made(lib, 'Fighter', 3, { subclassPick: 'Rune Fencer' });
  assert.equal(sheet.spellcasting, null); assert.ok(sheet.features.some((f) => f.name === 'Rune Casting'));
});

test('a new spell can be mastered at the level it is learned', async () => {
  const lib = await dndLibrary(), wizard = named(lib.classes, 'Wizard'), { sheet } = made(lib, 'Wizard', 17), book = sheet.spellcasting.spellbook;
  const fresh = lib.spells.filter((s) => s.level === 2 && /^(?:1 )?action/i.test(s.castingTime) && s.classes.includes('Wizard') && !book.includes(s.name)).slice(0, 2).map((s) => s.name);
  const chosen = { hpMethod: 'average', picks: { 'spell mastery 2': [fresh[0]] }, newSpells: fresh, cantrips: sheet.spellcasting.cantrips, prepared: sheet.spellcasting.prepared };
  assert.ok(!levels.levelProblems(sheet, wizard, chosen, lib).some((p) => p.includes(fresh[0])));
});

test('an entry nobody can read is left out by name, and the rest of the pack still loads', async () => {
  const quiet = console.warn; console.warn = () => {};
  try {
    const lib = await libraryOf({ background: [{ name: 'Broken One', source: 'HB', skillProficiencies: 7, entries: [] }, { name: 'Lamplighter', source: 'HB', edition: 'one', toolProficiencies: null, entries: [] }] });
    assert.ok(named(lib.backgrounds, 'Lamplighter')); assert.ok(!named(lib.backgrounds, 'Broken One'));
    assert.match(lib.warnings.join(' '), /Left out.*Broken One/);
  } finally { console.warn = quiet; }
});

test('a pack from an older download says to download it again', async () => {
  const warned = async (meta) => (await dndLibrary([{ name: 'Shelf', data: {}, meta }])).warnings.join(' ');
  assert.match(await warned({ download: { provider: '5etools' } }), /Shelf came from an older download/);
  assert.equal(await warned({ download: { provider: '5etools' }, format: 2 }), ''); assert.equal(await warned({}), '', 'a file from somebody’s own copy can’t be downloaded again');
  const { oldDownloads } = await load('sheets/dndpacks.js'), was = (sources, kinds = ['spell']) => ({ name: 'Was', kinds, download: { sources } }), now = (sources, kinds = ['spell', 'feat']) => ({ name: 'Now', format: 2, kinds, download: { sources } });
  const old = (...metas) => names(oldDownloads(metas));
  assert.deepEqual(old(was([]), now([])), [], 'until a newer download has all of it'); assert.deepEqual(old(was(['xphb']), now(['HB', 'XPHB'])), []); assert.deepEqual(old(was(['HB']), now([])), []);
  assert.deepEqual(old(was([]), now(['HB'])), ['Was'], 'one book is not every book'); assert.deepEqual(old(was([], ['spell', 'monster']), now([])), ['Was'], 'nor are spells creatures');
});
