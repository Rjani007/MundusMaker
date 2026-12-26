'use strict';
// Improvising: the idea tables and rollers (ideas.js, ideatables.js), era-aware
// names (names.js, period.js), numbers for improvised people (quickstats.js,
// V5 mortals) and random tables that roll dice and each other. Pure: no DOM.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');
const cocData = require('../public/systems/coc7.json');
const bestiary = require('../public/bestiary/srd-bestiary.json');

const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
/** A repeatable random source. */
const seeded = (n) => () => { n = (n * 1664525 + 1013904223) % 4294967296; return n / 4294967296; };
const PERIODS = ['fantasy', '1920s', 'modern'];

test('every kind of idea fills every slot, in every period', async () => {
  const I = await load('ideas.js');
  for (const period of PERIODS) {
    const kinds = I.kindsFor(period).map(([k]) => k);
    assert.equal(kinds.includes('treasure'), period === 'fantasy', 'treasure is for fantasy');
    for (const kind of kinds) {
      for (let i = 0; i < 120; i += 1) {
        const r = I.rollIdea(kind, { period, opts: kind === 'person' ? { blood: true } : {}, rng: seeded(i * 977 + 5), known: {} });
        assert.ok(r.lines.length && r.lines.every((l) => l.text), `${period} ${kind} left a line empty`);
        for (const text of [I.ideaText(r), I.ideaLine(r)]) {
          assert.doesNotMatch(text, /[{}]|undefined|\bnull\b|NaN|\bThe The\b|\b[Aa] [aeiouAEIOU]|\.\.| ,| {2}/, `${period} ${kind}: ${text}`);
        }
      }
    }
  }
});

test('rolling one line again keeps the rest', async () => {
  const { rollIdea, rerollLine, lineOf } = await load('ideas.js');
  const rng = seeded(7), person = rollIdea('person', { period: '1920s', rng, known: {} });
  for (let i = 0; i < 40; i += 1) {
    const next = rerollLine(person, 'want', { rng, known: {} });
    assert.notEqual(lineOf(next, 'want'), lineOf(person, 'want'), 'the new line differs from the one replaced');
    assert.deepEqual(next.lines.filter((l) => l.key !== 'want'), person.lines.filter((l) => l.key !== 'want'));
  }
  // a new kind of place needs a name and a detail that suit it
  const place = rollIdea('place', { period: 'modern', rng, known: {} }), moved = rerollLine(place, 'type', { rng, known: {} });
  assert.notEqual(lineOf(moved, 'type'), lineOf(place, 'type'));
  assert.equal(lineOf(moved, 'keeper'), lineOf(place, 'keeper'));
  // a person asked for by job stays that job
  const cop = rollIdea('person', { period: '1920s', opts: { job: 'Beat cop' }, rng, known: {} });
  assert.equal(lineOf(rerollLine(cop, 'job', { rng, known: {} }), 'job'), 'Beat cop');
});

test('rumors use names the players know, and only those the caller gives', async () => {
  const { rollIdea } = await load('ideas.js');
  const known = { npcs: ['Hobb Merrin'], places: ['Port Vellen'], factions: ['The Tidewardens'] }, seen = new Set();
  for (let i = 0; i < 400; i += 1) {
    const text = rollIdea('rumor', { period: 'fantasy', rng: seeded(i + 1), known }).lines[0].text;
    for (const list of Object.values(known)) for (const n of list) if (text.includes(n)) seen.add(n);
  }
  assert.equal(seen.size, 3, 'each kind of name turns up');
});

test('what a kept person hides stays in a secret block', async () => {
  const { rollIdea, ideaEntry, lineOf } = await load('ideas.js');
  const person = rollIdea('person', { period: 'modern', opts: { blood: true }, rng: seeded(3), known: {} }), entry = ideaEntry(person);
  assert.equal(entry.type, 'npc');
  assert.equal(entry.name, lineOf(person, 'name'));
  const open = entry.blocks.filter((b) => !b.secret).map((b) => b.text).join(' ') + JSON.stringify(entry.fields);
  for (const line of person.lines.filter((l) => l.secret)) assert.ok(!open.includes(line.text), `${line.label} is on the open part`);
  assert.equal(ideaEntry(rollIdea('rumor', { rng: seeded(1), known: {} })), null);
  assert.equal(ideaEntry(rollIdea('place', { rng: seeded(1), known: {} })).type, 'location');
});

test('a quest is one piece, and kept ones link what the world knows', async () => {
  const { rollIdea, rerollLine, ideaEntry, lineOf } = await load('ideas.js');
  const known = { npcs: ['Hobb Merrin'], places: ['Port Vellen'], factions: ['The Tidewardens'] };
  let linked = 0;
  for (let i = 0; i < 300; i += 1) {
    const rng = seeded(i * 31 + 2), quest = rollIdea('quest', { period: PERIODS[i % 3], rng, known }), entry = ideaEntry(quest);
    assert.equal(entry.type, 'quest');
    assert.equal(entry.fields.Status, 'Open');
    assert.doesNotMatch(JSON.stringify(entry), /[^\\]\{\w+\}|\[\[[^\]]*\[\[/, 'no empty slot and no link inside a link');
    assert.equal(entry.blocks.filter((b) => !b.secret).some((b) => b.text.includes(lineOf(quest, 'catch'))), false, 'the catch stays secret');
    assert.equal(entry.blocks[2].text.split('\n').every((l) => l.startsWith('- [ ] ')), true, 'steps are to-dos');
    if (/\[\[The Tidewardens(\|the Tidewardens)?\]\]/.test(JSON.stringify(entry))) linked += 1;
    // rolling any part of the task again changes all of it, and nothing else
    const next = rerollLine(quest, ['name', 'ask', 'where', 'steps'][i % 4], { rng, known });
    assert.notEqual(next.got.task.from, quest.got.task.from);
    for (const key of ['from', 'reward', 'catch']) assert.equal(lineOf(next, key), lineOf(quest, key));
  }
  assert.ok(linked > 20, 'a faction the players know is linked by its own name');
});

test('blood follows the three rolls', async () => {
  const { rollBlood, diceFrom } = await load('ideas.js');
  const rng = diceFrom(seeded(11)), n = 20000, count = {};
  for (let i = 0; i < n; i += 1) { const [who, temper = 'balanced'] = rollBlood(rng).split(/[:,] /); count[who] = (count[who] || 0) + 1; count[temper] = (count[temper] || 0) + 1; }
  const near = (key, share) => assert.ok(Math.abs(count[key] / n - share) < 0.02, `${key}: ${count[key] / n}, expected ${share}`);
  near('Balanced', 0.5); near('fleeting', 0.3); near('intense', 0.16); near('acute', 0.04);
  near('Phlegmatic', 0.15); near('Melancholic', 0.15); near('Choleric', 0.1); near('Sanguine', 0.1);
});

test('the period comes from the GM, else from the sheets, else from the towns', async () => {
  const { periodOf, townEraOf, mainSystem } = await load('period.js');
  const sheet = (system, data = {}) => ({ blocks: [{ kind: 'sheet', system, data }] });
  assert.equal(periodOf({}, []), 'fantasy');
  assert.equal(periodOf({ townEra: 'modern' }, []), 'modern');
  assert.equal(periodOf({}, [sheet('coc7', { era: '1920s' }), sheet('coc7'), sheet('dnd2024')]), '1920s');
  assert.equal(periodOf({}, [sheet('coc7', { era: 'Modern' })]), 'modern');
  assert.equal(periodOf({}, [sheet('vtm5')]), 'modern');
  assert.equal(periodOf({ period: 'fantasy' }, [sheet('vtm5')]), 'fantasy');
  assert.equal(periodOf({ period: 'nonsense' }, []), 'fantasy');
  assert.equal(mainSystem([sheet('vtm5'), sheet('coc7'), sheet('coc7')]), 'coc7');
  assert.equal(mainSystem([]), '');
  // new towns follow the world's own period until the Maps page says otherwise
  assert.equal(townEraOf({ period: 'modern' }), 'modern');
  assert.equal(townEraOf({ period: 'modern', townEra: 'historical' }), 'historical');
  assert.equal(townEraOf({ period: '1920s' }), '1920s');
  assert.equal(townEraOf(null), 'historical');
});

test('every name style of every period gives names', async () => {
  const { nameStyles, nameStyleForType, randomName } = await load('names.js');
  for (const period of PERIODS) {
    const styles = nameStyles(period).map(([s]) => s);
    for (const style of styles) for (let i = 0; i < 40; i += 1) assert.match(randomName(style), /^[\p{L}\p{N}“‘"].{1,60}$/u, style);
    for (const type of ['character', 'npc', 'location', 'faction', 'item', 'event', 'creature', 'spell', 'quest', 'note', 'session', 'made-up']) {
      assert.ok(styles.includes(nameStyleForType(type, period)), `${type} in ${period} gets ${nameStyleForType(type, period)}`);
    }
  }
});

test('every improvised job has numbers in its games', async () => {
  const { JOBS } = await load('ideatables.js');
  const { investigatorFor, mortalFor, gamesFor, GAME_NAMES } = await load('quickstats.js');
  const { ALL_ATTRS: attributes, ALL_SKILLS: skills, MORTALS } = await load('sheets/vtmrules.js');
  assert.deepEqual(gamesFor('fantasy'), ['dnd2024']);
  for (const period of ['fantasy', '1920s', 'modern']) for (const game of gamesFor(period)) assert.ok(GAME_NAMES[game], game);
  const srd = new Set(bestiary.monster.map((m) => m.name));
  for (const [job, statblock] of JOBS.fantasy) assert.ok(srd.has(statblock), `${job}: no SRD statblock called ${statblock}`);
  const occupations = new Set(cocData.occupations.map((o) => o.name)), weapons = new Set(cocData.weapons.map((w) => w.name));
  for (const period of ['1920s', 'modern']) {
    for (const [i, [job, occupation, arms = []]] of JOBS[period].entries()) {
      assert.ok(occupations.has(occupation), `${job}: no occupation called ${occupation}`);
      for (const w of arms) assert.ok(weapons.has(w), `${job}: no weapon called ${w}`);
      const sheet = investigatorFor(job, period, cocData, seeded(i + 1));
      assert.equal(sheet.occupation.name, job);
      assert.ok(Object.values(sheet.characteristics).every((v) => v >= 15 && v <= 99), `${job}: characteristics out of range`);
      assert.ok(sheet.hp.max > 0 && sheet.skills.length > 5, `${job}: an empty sheet`);
      assert.equal(sheet.weapons.filter((w) => arms.some((a) => w.name.startsWith(a))).length >= arms.length, true, `${job}: its weapons are missing`);
    }
  }
  for (const [job, , , v5] of JOBS.modern) {
    assert.ok(v5 && MORTALS[v5[0]], `${job}: no mortal template`);
    for (const a of v5[1].split(' ')) assert.ok(attributes.includes(a), `${job}: ${a}`);
    const sheet = mortalFor(job, 'modern', seeded(5));
    assert.equal(sheet.concept, job);
    for (const s of v5[2].replace('Animal Ken', 'Animal_Ken').split(' ')) {
      const name = s.replace('_', ' ');
      assert.ok(skills.includes(name), `${job}: ${name}`);
      assert.ok(sheet.skills[name] >= 2, `${job} should be good at ${name}`);
    }
  }
});

test('a person can be kept as a vampire who used to do that job', async () => {
  const { JOBS } = await load('ideatables.js'), { kindredFor } = await load('quickstats.js'), { makeRng } = await load('util.js');
  const data = require('../public/systems/vtm5.json');
  for (const [job] of JOBS.modern) {
    const sheet = kindredFor(job, data, { name: 'Ivo Marsh', look: 'One clouded eye', rng: makeRng(job), year: 2026 });
    assert.ok([job, `former ${job.replace(/^Retired /, '')}`].some((c) => c.toLowerCase() === sheet.concept.toLowerCase()), `${job}: ${sheet.concept}`);
    assert.equal(sheet.appearance, 'One clouded eye');
    assert.ok(sheet.clan && !sheet.mortal && sheet.touchstones.length === 2, job);
    assert.ok(sheet.clan === 'Thin-blood' || sheet.disciplines.reduce((sum, d) => sum + d.rating, 0) >= 3, job);
  }
});

test('a mortal has the template’s dots and nothing of a vampire', async () => {
  const { buildMortal, MORTALS, ALL_ATTRS: attributes, ALL_SKILLS: skills } = await load('sheets/vtmrules.js');
  const vtm = await load('sheets/vtm5.js');
  const tally = (o, names) => names.map((n) => o[n] || 0).filter(Boolean).sort().reverse().reduce((m, v) => ({ ...m, [v]: (m[v] || 0) + 1 }), {});
  for (const [grade, plan] of Object.entries(MORTALS)) {
    const d = buildMortal({ grade, attributes: ['wits', 'resolve'], skills: ['Insight'], concept: 'Witness' }, seeded(9));
    const spent = Object.values(plan.attributes).reduce((a, b) => a + b, 0);
    assert.deepEqual(tally(d.attributes, attributes), { ...plan.attributes, [plan.floor]: 9 - spent + (plan.attributes[plan.floor] || 0) });
    assert.deepEqual(tally(d.skills, skills), plan.skills);
    assert.equal(d.attributes.wits, Math.max(...Object.keys(plan.attributes).map(Number)), 'the named attribute comes first');
    assert.equal(vtm.summary(d), 'Mortal · Witness');
    for (const html of [vtm.html(d, { gm: true }), vtm.combatHtml(d)]) assert.doesNotMatch(html, /Hunger|Blood potency|Clanless|13th|Disciplines/);
  }
  const { partyStats } = await load('partycore.js');
  const stats = JSON.stringify(partyStats({ id: 'w', name: 'Witness', blocks: [{ kind: 'sheet', system: 'vtm5', data: buildMortal({}, seeded(1)) }] }));
  assert.match(stats, /Willpower/);
  assert.doesNotMatch(stats, /Hunger/);
});

test('a table result rolls its dice and the tables it names', async () => {
  const { rollTable, tableFinder } = await load('randomtable.js');
  const table = (title, ...rows) => ({ title, rows: rows.map((text) => ({ weight: 1, text })) });
  const night = table('Night', '2d4 wolves carrying {Loot}'), loot = table('Loot', '1d6 gold and {a note}'), note = table('A Note', 'a map');
  const entry = (tables, extra = {}) => ({ id: 'e', blocks: tables.map((t) => ({ kind: 'table', table: t, ...(t.secret ? { secret: true } : {}) })), ...extra });
  const find = tableFinder([entry([loot, note])]);
  const r = rollTable(night, { find, rng: seeded(2) });
  assert.match(r.text, /^[2-8] wolves carrying [1-6] gold and a map$/);
  assert.deepEqual(r.dice.map((d) => d.notation), ['2d4', '1d6']);
  assert.deepEqual(r.tables, ['Loot', 'A Note']);
  assert.deepEqual(r.missing, []);
  // a table nobody has keeps its name, and says so
  const lost = rollTable(table('T', 'Roll on {The Lost Table}.'), { find, rng: seeded(2) });
  assert.equal(lost.text, 'Roll on The Lost Table.');
  assert.deepEqual(lost.missing, ['The Lost Table']);
  // a table that names itself stops
  const loop = table('Loop', 'and {Loop}'), looped = rollTable(loop, { find: tableFinder([entry([loop])]), rng: seeded(2) });
  assert.match(looped.text, /^(and )+…$/);
  // nothing to roll
  assert.equal(rollTable({ title: 'Empty', rows: [{ weight: 0, text: 'never' }] }), null);
});

test('player preview cannot reach a hidden table through another', async () => {
  const { rollTable, tableFinder } = await load('randomtable.js');
  const secret = { title: 'True names', rows: [{ weight: 1, text: 'VEXMORRA' }] };
  const open = { title: 'Whispers', rows: [{ weight: 1, text: 'You hear {True names}' }] };
  const entities = [{ id: 'a', blocks: [{ kind: 'table', secret: true, table: secret }] }, { id: 'b', gmOnly: true, blocks: [{ kind: 'table', table: secret }] }];
  assert.equal(rollTable(open, { find: tableFinder(entities, { gm: true }) }).text, 'You hear VEXMORRA');
  assert.equal(rollTable(open, { find: tableFinder(entities, { gm: false }) }).text, 'You hear True names');
});

test('a pasted list becomes rows, and die results become weights', async () => {
  const { parseTableText } = await load('randomtable.js');
  assert.deepEqual(parseTableText('d6 Night sounds\n1-3 Rats\n4 A locked door\n5–6. {Treasure}'),
    { title: 'Night sounds', rows: [{ weight: 3, text: 'Rats' }, { weight: 1, text: 'A locked door' }, { weight: 2, text: '{Treasure}' }] });
  assert.deepEqual(parseTableText('01-50\tNothing\n51-00\tSomething').rows, [{ weight: 50, text: 'Nothing' }, { weight: 50, text: 'Something' }]);
  assert.deepEqual(parseTableText('- a bell\n* a shout\n\n• silence').rows.map((r) => r.text), ['a bell', 'a shout', 'silence']);
  // numbers that are part of the text are left alone
  assert.deepEqual(parseTableText('3 wolves\n12 bandits').rows, [{ weight: 1, text: '3 wolves' }, { weight: 1, text: '12 bandits' }]);
  assert.deepEqual(parseTableText('1. First\n2. Second').rows, [{ weight: 1, text: 'First' }, { weight: 1, text: 'Second' }]);
  assert.deepEqual(parseTableText('  ').rows, []);
});

test('links inside a table count as links, and hidden ones are reported', async () => {
  const { projectPlayerWorld } = await load('projection.js');
  const { safetyCheck } = await load('safety.js');
  const table = { id: 't', kind: 'table', table: { title: 'Who', rows: [{ weight: 1, text: 'You meet [[Ada]]' }, { weight: 1, text: 'You meet [[Vexmorra|someone]]' }] } };
  const entities = [
    { id: 'inn', name: 'The Inn', type: 'location', fields: {}, blocks: [table], relations: [] },
    { id: 'ada', name: 'Ada', type: 'npc', fields: {}, blocks: [], relations: [] },
    { id: 'vex', name: 'Vexmorra', type: 'npc', gmOnly: true, fields: {}, blocks: [], relations: [] },
  ];
  const world = { name: 'W', types: { location: { label: 'Location' }, npc: { label: 'NPC' } } };
  const wiki = projectPlayerWorld({ world, worldId: 'w', entities });
  const ada = [...wiki.entries.values()].find((e) => e.name === 'Ada');
  assert.deepEqual(ada.backlinks.map((b) => b.via), ['mention'], 'the inn is a backlink of Ada');
  const found = safetyCheck({ worldId: 'w', entities });
  assert.ok(found.some((f) => f.hidden?.name === 'Vexmorra' || /Vexmorra/.test(f.message)), 'the link to a hidden entry is reported');
});
