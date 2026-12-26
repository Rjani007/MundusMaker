'use strict';
// The D&D creator: what a draft asks, "Build one for me", the finished sheet,
// and that levelling a character up gives the same sheet as building it there.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');
const { dndLibrary, seeded } = require('./dndlibrary');

let lib, rules, choices, build, drafts, auto, levels;
before(async () => {
  lib = await dndLibrary();
  [rules, choices, build, drafts, auto, levels] = await Promise.all(['dndrules', 'dndchoices', 'dndbuild', 'dnddraft', 'dndauto', 'dndadvance'].map((name) => load(`sheets/${name}.js`)));
});
const named = (rows, name) => rows.find((x) => x.name === name);
const STEPS = ['class', 'species', 'background', 'abilities', 'features', 'improvements', 'skills', 'equipment', 'spells', 'review'];
const problems = (draft, library = lib) => { const state = drafts.draftState(draft, library); return STEPS.map((step) => drafts.stepProblem(state, library, step)).filter(Boolean); };
/** A finished draft of this class and level; `more` is chosen before the rest is filled in. */
const drafted = (klass, level = 1, more = {}, seed = 1) => auto.autoDraft({ name: 'Test', level, klass: named(lib.classes, klass), ...more }, lib, seeded(seed * 97 + level));
const made = (draft) => build.buildCharacter(draft, lib).data;
const featureNames = (sheet) => sheet.features.map((f) => f.name);

test('"Build one for me" makes a character that passes every step, for every class', () => {
  for (const klass of lib.classes) for (const level of [1, 3, 5, 9, 14, 20]) {
    const draft = drafted(klass.name, level), where = `${klass.name} ${level}`, sheet = made(draft);
    assert.deepEqual(problems(draft), [], where);
    assert.doesNotMatch(JSON.stringify(sheet), /undefined|NaN/, where);
    assert.equal(sheet.klass.level, level); assert.equal(sheet.creation.version, 3);
    for (const list of [sheet.skills.map((s) => s.key), sheet.languages, sheet.proficiencies.tools, sheet.attacks.map((a) => a.name), [...sheet.spellcasting?.prepared || [], ...sheet.spellcasting?.alwaysPrepared || []]]) assert.equal(new Set(list).size, list.length, `${where} has something twice: ${list}`);
  }
});

test('choices made before "Build one for me" stay', () => {
  const draft = drafted('Cleric', 4, { species: named(lib.species, 'Elf'), background: named(lib.backgrounds, 'Criminal'), picks: { lineage: ['Drow'], 'divine order': ['Thaumaturge'] }, skillPicks: ['Medicine'] });
  assert.equal(draft.species.name, 'Elf'); assert.equal(draft.background.name, 'Criminal');
  assert.deepEqual(draft.picks.lineage, ['Drow']); assert.deepEqual(draft.picks['divine order'], ['Thaumaturge']); assert.ok(draft.skillPicks.includes('Medicine'));
});

/** The same choices as a level-up asks them, answered at random. */
function levelOnce(sheet, klass, draft, rng) {
  const to = sheet.klass.level + 1, made = { hpMethod: 'average', picks: {}, cantrips: [...(sheet.spellcasting?.cantrips || [])], prepared: [...(sheet.spellcasting?.prepared || [])], newSpells: [] };
  const fill = (names, count, have) => { const out = [...have], rest = names.filter((n) => !out.includes(n)); while (out.length < count && rest.length) out.push(...rest.splice(Math.floor(rng() * rest.length), 1)); return out; };
  if (to === 3) made.subclass = klass.subclasses[0].name;
  const needs = levels.advancementRequirements(sheet, klass, made.subclass || sheet.klass.subclass);
  if (needs.abilityOrFeat && (needs.epic || to === 8)) {
    const feats = lib.feats.filter((f) => build.eligibleFeat(f, { ...sheet, caster: !!klass.spellcasting }, to) && (!needs.epic || f.category === 'Epic Boon')), feat = feats[Math.floor(rng() * feats.length)], from = feat.ability?.[0]?.choose?.from || [];
    Object.assign(made, { improvement: 'feat', feat: feat.name, featAbilities: from.length ? { [from.find((a) => sheet.abilities[a] < 20)]: 1 } : {} });
  } else if (needs.abilityOrFeat) {
    const increases = {}; let left = 2;
    for (const a of [...klass.primaryAbility, 'con', 'dex', 'wis', 'str', 'int', 'cha']) while (left && sheet.abilities[a] + (increases[a] || 0) < 20) { increases[a] = (increases[a] || 0) + 1; left--; }
    Object.assign(made, { improvement: 'asi', abilityIncreases: increases });
  }
  for (let turn = 0; turn < 40; turn++) {
    const { now, next } = levels.levelling(sheet, klass, made, lib); next.picks = choices.nextPicks(now, next, lib);
    if (klass.spellcasting) {
      const { counts, cantrips, leveled } = choices.levelSpells(next, lib), book = sheet.spellcasting.spellbook, names = (rows) => rows.map((s) => s.name);
      made.cantrips = fill(names(cantrips), counts.cantrips, made.cantrips);
      if (book) made.newSpells = fill(names(leveled).filter((n) => !book.includes(n)), 2, made.newSpells);
      const known = names(leveled).filter((n) => !book || [...book, ...made.newSpells, ...(next.picks['subclass known'] || [])].includes(n));
      made.prepared = fill(known, counts.prepared, made.prepared.filter((n) => known.includes(n)));
    }
    const ask = levels.levelAsks(sheet, klass, made, lib).find((a) => a.why !== 'swap' && choices.pickedFor(a, next.picks).length < a.need);
    if (!ask) break;
    const have = choices.pickedFor(ask, next.picks);
    made.picks[ask.key] = [...have, ...fill(ask.options.filter((o) => !o.off && !have.includes(o.name)).map((o) => o.name), 1, [])];
  }
  if (needs.abilityOrFeat) draft.improvements[to] = { improvement: made.improvement, abilityIncreases: made.abilityIncreases, feat: made.feat, featAbilities: made.featAbilities };
  if (to === 3) draft.subclassPick = made.subclass;
  return made;
}

/** A sheet without the parts that only record how it was made, in one order. */
function plain(sheet) {
  const { advancement, creation, spellDetails, ...d } = structuredClone(sheet), sorted = (list) => list.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).sort();
  delete d.klass.plannedSubclass;
  d.features = sorted(d.features.map((f) => [f.name, f.source, f.pick, f.slot, f.text])); d.attacks = sorted(d.attacks.map((a) => [a.name, a.bonus, a.damage, a.notes]));
  for (const key of ['innateSpells', 'languages', 'saves', 'skills']) d[key] = sorted(d[key]);
  for (const key of Object.keys(d.proficiencies)) d.proficiencies[key] = sorted(d.proficiencies[key]);
  if (d.spellcasting) for (const key of ['cantrips', 'prepared', 'alwaysPrepared', 'spellbook']) if (d.spellcasting[key]) d.spellcasting[key] = sorted(d.spellcasting[key]);
  d.picks = Object.fromEntries(Object.entries(d.picks).sort().map(([k, v]) => [k, sorted(v)]));
  return d;
}

test('nineteen level-ups give the same sheet as building the character at that level, for every class', () => {
  for (const klass of lib.classes) {
    const rng = seeded(klass.name.length * 31), draft = drafted(klass.name, 1);
    draft.improvements = {};
    let sheet = made(draft);
    for (let to = 2; to <= 20; to++) {
      const chosen = levelOnce(sheet, klass, draft, rng), was = JSON.stringify(sheet), where = `${klass.name} ${to}`;
      assert.deepEqual(levels.levelProblems(sheet, klass, chosen, lib), [], where);
      const next = levels.planLevelUp(sheet, klass, chosen, lib).data;
      assert.equal(JSON.stringify(sheet), was, `${where}: planning changes nothing`);
      sheet = next;
      const cast = sheet.spellcasting, extra = sheet.picks['subclass known'] || [];
      const step = plain(sheet), whole = plain(made({ ...draft, level: to, picks: sheet.picks, cantrips: cast?.cantrips, spells: cast?.prepared, spellbook: cast?.spellbook?.filter((n) => !extra.includes(n)) }));
      for (const key of new Set([...Object.keys(step), ...Object.keys(whole)])) assert.deepEqual(step[key], whole[key], `${where}: ${key}`);
    }
    assert.equal(sheet.advancement.log.length, 19, klass.name);
  }
});

test('a step says what is missing, and answers that no longer fit are dropped', () => {
  const draft = { level: 3, klass: named(lib.classes, 'Fighter'), species: named(lib.species, 'Elf'), background: named(lib.backgrounds, 'Soldier'), picks: {} };
  const says = (step) => drafts.stepProblem(drafts.draftState(draft, lib), lib, step);
  assert.match(says('class'), /Choose a subclass/);
  assert.match(says('species'), /Elven Lineage/);
  assert.match(says('features'), /Fighting Style/);
  draft.picks = { lineage: ['Wood Elf'], 'fighting style': ['Archery'], mastery: ['Longbow', 'Longsword', 'Dagger'] };
  assert.deepEqual(drafts.draftState(draft, lib).draft.picks['fighting style'], ['Archery']);
  draft.klass = named(lib.classes, 'Wizard'); draft.species = named(lib.species, 'Dwarf');
  assert.deepEqual(drafts.draftState(draft, lib).draft.picks, {}, 'a Dwarf Wizard has no lineage, style or masteries');
  assert.deepEqual(draft.picks.lineage, ['Wood Elf'], 'the draft itself is not touched');
});

test('class rules that used to be free text: Bard expertise, class tools, Druid land, Divine Order', () => {
  const count = (klass, level, key, more) => choices.asksFor(choices.whoIs(drafted(klass, level, more)), lib).find((a) => a.key === key)?.pick;
  assert.equal(count('Bard', 2, 'expertise'), 2); assert.equal(count('Bard', 9, 'expertise'), 4); assert.equal(count('Rogue', 6, 'expertise'), 4);
  assert.equal(count('Barbarian', 4, 'mastery'), 3); assert.equal(count('Warlock', 5, 'invocations'), 5);
  const bard = made(drafted('Bard', 1, { picks: { 'class tools': ['Lute', 'Flute', 'Drum'] } }));
  for (const tool of ['Lute', 'Flute', 'Drum']) assert.ok(bard.proficiencies.tools.includes(tool), tool);
  const land = (name) => made(drafted('Druid', 5, { picks: { 'spell list': [name] } })).spellcasting.alwaysPrepared;
  const lands = choices.asksFor(choices.whoIs(drafted('Druid', 5)), lib).find((a) => a.key === 'spell list').options.map((o) => o.name);
  assert.equal(lands.length, 4); assert.notDeepEqual(land(lands[0]), land(lands[1]), 'each land has its own spells');
  const order = (name) => made(drafted('Cleric', 1, { picks: { 'divine order': [name] } }));
  assert.ok(order('Protector').proficiencies.armor.includes('heavy')); assert.ok(!order('Thaumaturge').proficiencies.armor.includes('heavy'));
  assert.equal(order('Thaumaturge').spellcasting.cantrips.length, order('Protector').spellcasting.cantrips.length + 1);
});

test('species, feats and levels change the numbers', () => {
  const human = named(lib.species, 'Human'), elf = (lineage) => made(drafted('Fighter', 1, { species: named(lib.species, 'Elf'), picks: { lineage: [lineage] } }));
  assert.equal(elf('Wood Elf').speed, 35); assert.equal(elf('High Elf').speed, 30);
  assert.equal(made(drafted('Monk', 6, { species: human })).speed, 45);
  assert.equal(made(drafted('Barbarian', 5, { species: human, gearPicks: { Class: 'B' } })).speed, 40);
  const dwarf = drafted('Fighter', 4, { species: named(lib.species, 'Dwarf') }), other = { ...dwarf, species: human, picks: { ...dwarf.picks } };
  assert.equal(made(dwarf).hp.max - made(other).hp.max, 4, 'Dwarven Toughness');
  assert.equal(made(drafted('Rogue', 5, { species: human, humanFeat: 'Alert' })).initiativeBonus, 3);
});

test('changing a choice on a sheet takes back what it gave and keeps what was typed by hand', () => {
  const sheet = made(drafted('Cleric', 3, { species: named(lib.species, 'Elf'), background: named(lib.backgrounds, 'Criminal'), picks: { lineage: ['Wood Elf'], 'divine order': ['Protector'] } })), klass = named(lib.classes, 'Cleric');
  sheet.proficiencies.tools.push('Dragonchess Set'); sheet.features.push({ name: 'Blessing of the lighthouse', source: 'GM', text: '' }); sheet.speed += 5;
  const now = choices.whoOnSheet(sheet, klass, lib), next = { ...now, picks: { ...now.picks, lineage: ['Drow'], 'lineage ability': ['Wisdom'], 'divine order': ['Thaumaturge'] } };
  next.picks = choices.nextPicks(now, next, lib);
  const out = build.changePicks(structuredClone(sheet), now, next, lib);
  assert.equal(sheet.speed, 40); assert.equal(out.speed, 35, 'the Wood Elf’s 5 feet are gone, the GM’s 5 stay');
  assert.ok(sheet.proficiencies.armor.includes('heavy')); assert.ok(!out.proficiencies.armor.includes('heavy'));
  assert.ok(featureNames(out).includes('Blessing of the lighthouse')); assert.ok(out.proficiencies.tools.includes('Dragonchess Set'));
  assert.ok(featureNames(out).includes('Divine Order: Thaumaturge')); assert.ok(!featureNames(out).includes('Divine Order: Protector'));
  assert.deepEqual(sheet.innateSpells.map((s) => s.name).sort(), ['Druidcraft', 'Longstrider']); assert.deepEqual(out.innateSpells.map((s) => s.name).sort(), ['Dancing Lights', 'Faerie Fire']);
});

test('older sheets level up without being asked for choices they never recorded', () => {
  const sheet = made(drafted('Fighter', 5)), klass = named(lib.classes, 'Fighter');
  delete sheet.picks; sheet.creation.version = 2; sheet.features = sheet.features.filter((f) => !f.pick);
  const chosen = { hpMethod: 'average', improvement: 'asi', abilityIncreases: { con: 2 } }, asks = levels.levelAsks(sheet, klass, chosen, lib);
  assert.ok(asks.length, 'they are offered'); assert.ok(asks.every((a) => a.need === 0), 'none is required');
  assert.deepEqual(levels.levelProblems(sheet, klass, chosen, lib), []);
  assert.equal(levels.planLevelUp(sheet, klass, chosen, lib).data.klass.level, 6);
});

test('choices written into an older sheet’s notes are read back', () => {
  const klass = named(lib.classes, 'Fighter'), sheet = made(drafted('Fighter', 1, { species: named(lib.species, 'Dragonborn') }));
  delete sheet.picks; sheet.creation.version = 2;
  sheet.features = sheet.features.filter((f) => !f.pick); sheet.features.push({ name: 'Draconic Ancestry', source: 'Character choice', text: 'Silver, from my grandmother' });
  assert.deepEqual(choices.picksFromNotes(choices.whoOnSheet(sheet, klass, lib), sheet, lib).lineage, ['Silver']);
});

test('a magic weapon or armor is made from an ordinary one, and its bonus counts', () => {
  const plus = named(lib.equipment, '+1 Weapon'), bases = rules.basesFor(plus, lib.equipment).map((b) => b.name);
  assert.ok(bases.includes('Longsword') && !bases.includes('Chain Mail'));
  assert.equal(rules.madeFrom(plus, named(lib.equipment, 'Longsword')), '+1 Longsword');
  const base = { species: named(lib.species, 'Human'), background: named(lib.backgrounds, 'Soldier') }, plain = drafted('Fighter', 1, base), wear = (text, armor, shield = false) => made({ ...plain, equipmentText: text, armor, shield });
  const sword = (name) => wear(name, '').attacks.find((a) => a.name === name), old = sword('Longsword'), better = sword('+1 Longsword');
  assert.equal(better.bonus, old.bonus + 1); assert.notEqual(better.damage, old.damage); assert.match(better.damage, /^1d8/);
  assert.equal(sword('Longsword +1').bonus, better.bonus, 'written either way round');
  const armored = wear('Chain Mail, Shield', 'Chain Mail', true), style = featureNames(armored).includes('Defense') ? 1 : 0;
  assert.equal(armored.defense.armor.name, 'Chain Mail'); assert.equal(armored.ac, 18 + style);
  assert.equal(wear('+1 Chain Mail, +1 Shield', '+1 Chain Mail', true).ac, 20 + style); assert.equal(wear('Shield of the Cavalier', '', true).defense.shield, 4);
});

test('gear for a higher starting level: gold and items somebody of the class can use', () => {
  const draft = drafted('Wizard', 11), row = build.higherLevelGear(11), items = draft.higherGear.items.map((n) => rules.gearItem(n, lib.equipment));
  assert.equal(items.length, Object.values(row.items).reduce((a, b) => a + b, 0)); assert.ok(draft.gold >= row.gp);
  for (const item of items) { assert.ok(item?.rarity, 'every one is a magic item'); assert.ok(!/armor/i.test(item.kind), `${item.name} on a Wizard`); }
  const before = draft.gold; auto.addHigherGear(draft, lib, seeded(5)); auto.addHigherGear(draft, lib, seeded(9));
  assert.equal(draft.higherGear.items.length, items.length, 'picking others replaces the first ones');
  assert.equal(rules.parseEquipment(draft.equipmentText, lib.equipment).items.filter((e) => e.rarity).length, items.length); assert.ok(Math.abs(draft.gold - before) <= 10 * row.dice);
  assert.equal(build.higherLevelGear(1), null);
});

test('your own background gives what it says', () => {
  const own = { name: 'Lighthouse keeper', abilities: ['Constitution', 'Wisdom', 'Charisma'], skills: ['Nature', 'Perception'], tool: 'Navigator’s Tools', feat: 'Alert' };
  const draft = drafted('Ranger', 1, { own, background: drafts.ownBackground(own), species: named(lib.species, 'Orc') }), sheet = made(draft);
  assert.equal(sheet.background.name, 'Lighthouse keeper'); assert.equal(sheet.background.feat, 'Alert'); assert.equal(sheet.initiativeBonus, 2);
  for (const skill of own.skills) assert.ok(sheet.skills.some((s) => s.key === skill));
  assert.ok(['con', 'wis', 'cha'].includes(draft.bgBonus.two) && ['con', 'wis', 'cha'].includes(draft.bgBonus.one));
  assert.match(problems({ ...draft, own: {}, background: drafts.ownBackground({}) })[0], /choose 3/i);
});

test('a spellbook holds no more high-level spells than its Wizard could have learned', () => {
  const at = (rank, n) => lib.spells.filter((s) => s.level === rank && s.classes?.some((c) => /wizard/i.test(c.name || c))).slice(0, n).map((s) => s.name);
  assert.equal(drafts.bookSize(5), 14);
  assert.equal(drafts.bookProblem([...at(1, 12), ...at(3, 2)], 5, lib.spells), '');
  assert.match(drafts.bookProblem([...at(1, 11), ...at(3, 3)], 5, lib.spells), /at most 2 spells of level 3/);
});

test('imported packs: their classes, subclasses and species build, and their choices are kept as notes', async () => {
  const feature = (name, level, text, more) => ({ name, level, className: 'Tinker', entries: [text], ...more });
  const pack = { name: 'Home brew', data: {
    class: [{ name: 'Tinker', hd: { faces: 8 }, proficiency: ['con', 'int'], startingProficiencies: { armor: ['light'], weapons: ['simple'], skills: [{ choose: { count: 2, from: ['arcana', 'history', 'sleight of hand'] } }] }, startingEquipment: { entries: ['{@b Choose A or B:} (A) {@item Leather Armor}, {@item Dagger}, and 10 GP; or (B) 60 GP'] } }],
    classFeature: [feature('Gadget', 1, 'Choose one gadget: a lamp or a bell.'), feature('Tinker Subclass', 3, 'Choose one.')],
    subclass: [{ name: 'Clockwright', shortName: 'Clockwright', className: 'Tinker' }, { name: 'Duelist', shortName: 'Duelist', className: 'Fighter' }],
    subclassFeature: [{ name: 'Wind the Spring', level: 3, className: 'Tinker', subclassShortName: 'Clockwright', entries: ['You always know the hour.'] }],
    race: [{ name: 'Lampfolk', size: ['S'], speed: 25, entries: [{ name: 'Glow', entries: ['You shed dim light.'] }] }],
  } };
  const library = await dndLibrary([pack]), tinker = named(library.classes, 'Tinker');
  assert.ok(tinker); assert.ok(named(library.classes, 'Fighter').subclasses.some((s) => s.name === 'Duelist'), 'it joins the bundled Fighter');
  const draft = auto.autoDraft({ name: 'Pell', level: 3, klass: tinker, species: named(library.species, 'Lampfolk'), featureChoices: { Gadget: 'The bell' } }, library, seeded(3));
  assert.deepEqual(problems(draft, library), []);
  const sheet = build.buildCharacter(draft, library).data;
  assert.equal(sheet.klass.subclass, 'Clockwright'); assert.equal(sheet.speed, 25); assert.equal(sheet.species.size, 'Small');
  assert.ok(sheet.features.some((f) => f.name === 'Gadget' && f.text === 'The bell' && f.source === 'Character choice')); assert.ok(featureNames(sheet).includes('Wind the Spring'));
  assert.ok(draft.skillPicks.every((n) => ['Arcana', 'History', 'Sleight of Hand'].includes(n)));
});
