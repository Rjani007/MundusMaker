'use strict';
// The V5 character creator: the rules in sheets/vtmrules.js, the data in
// public/systems/vtm5.json, and the wizard's finish() in sheets/vtmcreator.js.
// Pure: no DOM, no network. The rules were checked against the corebook and
// the Players Guide; the data file holds names, levels and costs only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { jsPDF } = require('../public/vendor/jspdf.umd.min.js');
const load = require('./module-loader');
const data = require('../public/systems/vtm5.json');

globalThis.window = { ...(globalThis.window || {}), jspdf: { jsPDF } };

const CP1252_HIGH = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const pdfSafe = (s) => [...String(s)].every((c) => c.codePointAt(0) <= 0xFF || CP1252_HIGH.has(c));
const rules = () => load('sheets/vtmrules.js');

/** A finished Brujah neonate: every step valid. Tests change one thing at a time. */
function brujah() {
  return {
    clan: 'Brujah', clanKind: '', age: 'neonate', generation: 13,
    attributes: { strength: 4, dexterity: 3, stamina: 3, charisma: 3, manipulation: 2, composure: 2, intelligence: 2, wits: 2, resolve: 1 },
    skillDist: 'balanced',
    skills: { Athletics: 3, Brawl: 3, Craft: 0, Drive: 2, Firearms: 1, Larceny: 2, Melee: 2, Stealth: 1, Survival: 0,
      'Animal Ken': 0, Etiquette: 0, Insight: 1, Intimidation: 2, Leadership: 1, Performance: 0, Persuasion: 2, Streetwise: 3, Subterfuge: 0,
      Academics: 1, Awareness: 1, Finance: 0, Investigation: 0, Medicine: 0, Occult: 0, Politics: 0, Science: 0, Technology: 1 },
    specialties: [{ skill: 'Academics', name: 'History' }, { skill: 'Brawl', name: 'Grappling', free: true }],
    predator: 'Alleycat', predSpecialty: 0, predDiscipline: 'Celerity',
    discPrimary: 'Celerity', discSecondary: 'Potence',
    powers: { Celerity: ['Cat\'s Grace', 'Fleetness', 'Blink'], Potence: ['Lethal Body'] },
    merits: [{ name: 'Resources', dots: 2, flaw: false, note: '' }, { name: 'Haven', dots: 2, flaw: false, note: '' }, { name: 'Allies', dots: 3, flaw: false, note: 'a biker gang' },
      { name: 'Enemy', dots: 2, flaw: true, note: 'a rival gang' }],
    convictions: [{ text: 'Never sell out a friend', touchstone: 'Ray, my old cellmate', desc: '' }],
    name: 'Marisol Vega', concept: 'Ex-boxer', sect: 'Anarch', bane: 'Violent temper.',
  };
}

test('the data file names only things that exist, and stays rules-text free', () => {
  const discs = new Set(data.disciplines.map((x) => x.name));
  const powers = new Set(data.disciplines.flatMap((x) => x.powers.map((p) => p.name)));
  const advantages = new Set(data.advantages.map((a) => a.name));
  for (const c of data.clans) for (const n of c.disciplines) assert.ok(discs.has(n), `${c.name}: ${n}`);
  for (const x of data.disciplines) {
    for (const p of x.powers) {
      assert.ok(p.level >= 1 && p.level <= 5, `${p.name} level`);
      if (p.amalgam) assert.ok(discs.has(p.amalgam[0]) && p.amalgam[1] >= 1, `${p.name} amalgam`);
      for (const req of p.prereq || []) for (const n of [req].flat()) assert.ok(powers.has(n), `${p.name} needs ${n}`);
    }
  }
  for (const p of data.predatorTypes) {
    assert.ok(data.predatorGroups.includes(p.group), p.name);
    for (const x of p.disciplines) assert.ok(discs.has(typeof x === 'string' ? x : x.name), `${p.name}: ${JSON.stringify(x)}`);
    for (const sp of p.specialties) assert.ok(data.skillDistributions.balanced && (sp.name || sp.hint), p.name);
    for (const g of p.grants) {
      const names = g.choose ? g.choose.map((o) => o.name) : g.distribute ? g.among : [g.name];
      for (const n of names) assert.ok(advantages.has(n), `${p.name} grants ${n}`);
    }
  }
  for (const a of data.advantages) {
    assert.ok(data.advantageCategories.includes(a.cat), a.name);
    assert.ok(a.dots[0] >= 1 && a.dots[0] <= a.dots[1], `${a.name} dots`);
    if (a.needs) assert.ok(advantages.has(a.needs[0]), `${a.name} needs ${a.needs[0]}`);
  }
  for (const c of data.ceremonies) assert.ok(powers.has(c.prereq), `${c.name} needs ${c.prereq}`);
  assert.ok(data.rituals.some((r) => r.level === 1), 'a level 1 ritual to start with');
  assert.equal(new Set(data.advantages.map((a) => a.name)).size, data.advantages.length, 'advantage names are unique');

  // Licensing (AGENTS.md, 0.12): names, levels and costs, never descriptions or dice pools.
  const banned = /^(desc|description|text|effect|system|pool|dicePool|cost|rouse|duration|summary)$/i;
  (function walk(v, at) {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`));
    else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (at === '' && k === '_meta') continue;
        assert.ok(!banned.test(k), `${at}.${k} looks like rules text`);
        walk(x, `${at}.${k}`);
      }
    } else if (typeof v === 'string') {
      assert.ok(v.length <= 120, `${at} is long for a name: ${v.slice(0, 40)}…`);
      assert.ok(pdfSafe(v), `${at} has a character the PDFs can't print: ${v}`);
    }
  })(data, '');
});

test('a quick build is legal for every clan and age, and repeats with the same dice', async () => {
  const R = await rules(), { autoKindred } = await load('sheets/vtmauto.js'), { makeRng } = await load('util.js');
  const make = (seed, start = {}, more = {}) => autoKindred({ ...JSON.parse(JSON.stringify(start)) }, data, { rng: makeRng(seed), year: 2026, ...more });
  const plain = (d) => JSON.stringify({ ...d, merits: d.merits.map(({ id, ...m }) => m) });
  for (const clan of ['', ...data.clans.map((c) => c.name)]) {
    for (const age of ['', ...data.ages.map((a) => a.key)]) {
      for (let k = 0; k < 6; k++) {
        const seed = `${clan}/${age}/${k}`, d = make(seed, { clan, age });
        assert.deepEqual(R.creationIssues(d, data), [], seed);
        if (clan) assert.equal(d.clan, clan);
        if (age && !R.thinBlooded(d, data)) assert.equal(d.age, age, seed);
        const sheet = R.buildCharacter(d, data), [from, to] = { childe: [2012, 2025], neonate: [1940, 2015], ancilla: [1850, 1940] }[d.age];
        assert.ok(Number(sheet.dateOfDeath) >= from && Number(sheet.dateOfDeath) <= to, `${seed}: ${d.age} died ${sheet.dateOfDeath}`);
        assert.equal(Number(sheet.trueAge), 2026 - Number(sheet.dateOfBirth));
        assert.equal(sheet.touchstones.length, 2);
      }
    }
  }
  assert.equal(plain(make('same')), plain(make('same'))); assert.notEqual(plain(make('same')), plain(make('other')));
});

test('a quick build keeps what the player chose, and starts from their former life', async () => {
  const R = await rules(), { autoKindred, FORMER_LIVES } = await load('sheets/vtmauto.js'), { makeRng } = await load('util.js');
  const mine = {
    clan: 'Tremere', name: 'Odile Marchetti', attributes: { charisma: 4, strength: 1 }, skillDist: 'specialist', skills: { Occult: 4, Performance: 1 },
    specialties: [{ skill: 'Occult', name: 'Sigils', free: true }], merits: [{ name: 'Mask', dots: 2, flaw: false, note: 'a tour guide' }], convictions: [{ text: 'Never burn a book', touchstone: '', desc: '' }], discPrimary: 'Blood Sorcery',
  };
  for (let k = 0; k < 25; k++) {
    const d = autoKindred(JSON.parse(JSON.stringify(mine)), data, { rng: makeRng(`mine${k}`), year: 2026 });
    assert.deepEqual(R.creationIssues(d, data), []);
    assert.deepEqual([d.name, d.attributes.charisma, d.attributes.strength, d.skillDist, d.skills.Occult, d.skills.Performance, d.discPrimary], ['Odile Marchetti', 4, 1, 'specialist', 4, 1, 'Blood Sorcery']);
    assert.ok(d.specialties.some((sp) => sp.free && sp.name === 'Sigils') && d.specialties.some((sp) => sp.skill === 'Performance' && !sp.free));
    assert.ok(d.merits.some((m) => m.name === 'Mask' && m.note === 'a tour guide'));
    assert.equal(d.convictions[0].text, 'Never burn a book'); assert.ok(d.convictions[0].touchstone);
  }
  // a finished character has nothing left to choose
  const done = brujah(), rules0 = JSON.stringify(R.buildCharacter(done, data).skills);
  autoKindred(done, data, { rng: makeRng('done'), year: 2026 });
  assert.equal(JSON.stringify(R.buildCharacter(done, data).skills), rules0); assert.equal(done.predator, 'Alleycat'); assert.deepEqual(done.powers.Potence, ['Lethal Body']);

  assert.ok(FORMER_LIVES.includes('Homicide detective'));
  const cop = autoKindred({}, data, { rng: makeRng('cop'), life: 'Homicide detective', year: 2026 });
  assert.equal(cop.concept, 'Former homicide detective'); assert.equal(cop.attributes.resolve, 4); assert.equal(cop.skills.Investigation, Math.max(...Object.values(cop.skills)));
  // somebody who died before a job existed does it now, they did not do it then
  assert.equal(autoKindred({ clan: 'Ventrue', age: 'ancilla' }, data, { rng: makeRng('old'), life: 'Rideshare driver', year: 2026 }).concept, 'Rideshare driver');
});

test('the suggestions for a quick build name real advantages, skills and scenes', async () => {
  const R = await rules(), I = await load('sheets/vtmideas.js'), { JOBS, v5Traits } = await load('ideatables.js');
  for (const [name, weight, most] of [...I.MERITS, ...I.FLAWS]) {
    const item = R.catalogItem(data, name);
    assert.ok(item && weight > 0 && (most == null || most >= item.dots[0]), name);
    assert.equal(!!item.flaw, I.FLAWS.some(([n]) => n === name), name);
  }
  for (const name of Object.keys(I.NOTES)) assert.ok(R.catalogItem(data, name), name);
  assert.deepEqual(Object.keys(I.SPECIALTIES).sort(), [...R.ALL_SKILLS].sort());
  const hunted = data.predatorTypes.flatMap((p) => p.specialties);
  for (const [skill, names] of Object.entries(I.SPECIALTIES)) for (const n of names) assert.ok(!hunted.some((sp) => sp.skill === skill && sp.name === n), `${skill}: ${n} is a predator type's`);
  for (const sp of hunted) if (sp.hint) assert.ok(I.OPEN_SPECIALTIES[sp.hint]?.length, sp.hint);
  for (const clan of Object.keys(I.SECTS)) assert.ok(data.clans.some((c) => c.name === clan), clan);
  for (const sect of Object.values(I.SECTS)) assert.ok(data.sects.includes(sect), sect);
  for (const row of JOBS.modern) { const t = v5Traits(row); assert.ok(t.attributes.every((a) => R.ALL_ATTRS.includes(a)) && t.skills.every((s) => R.ALL_SKILLS.includes(s)), t.title); }
  for (const title of Object.keys(I.SINCE)) assert.ok(JOBS.modern.some(([t]) => t === title), title);
  for (const text of [I.CONVICTIONS, I.AMBITIONS, I.DESIRES, I.LOOKS, Object.values(I.NOTES), Object.values(I.SPECIALTIES)].flat(3)) assert.ok(pdfSafe(text), text);

  // every line fits its box on the drawn sheet (two specialties in one skill may not)
  const { familiarHtml } = await load('sheets/familiar.js'), { autoKindred, FORMER_LIVES } = await load('sheets/vtmauto.js'), { makeRng } = await load('util.js');
  const base = R.buildCharacter(autoKindred({}, data, { rng: makeRng('fits'), year: 2026 }), data);
  const cut = (more) => (familiarHtml('vtm5', { ...base, specialties: [], advantages: [], ...more }).match(/>[^<>]*…/g) || []).map((x) => x.slice(1));
  assert.equal(cut({ ambition: 'To be remembered by everyone who ever forgot my name' }).length, 1); // the measure works
  for (const ambition of I.AMBITIONS) assert.deepEqual(cut({ ambition }), []);
  for (const desire of I.DESIRES) assert.deepEqual(cut({ desire }), []);
  for (const appearance of I.LOOKS) assert.deepEqual(cut({ appearance }), []);
  for (const life of FORMER_LIVES) assert.deepEqual(cut({ concept: `Former ${life}` }), []);
  for (const [skill, names] of Object.entries(I.SPECIALTIES)) for (const name of names) assert.deepEqual(cut({ specialties: [{ skill, name }] }), []);
  for (const [name, notes] of Object.entries(I.NOTES)) for (const note of notes) assert.deepEqual(cut({ advantages: [{ name: `${name} (${note})`, dots: 1, flaw: !!R.catalogItem(data, name).flaw }] }), []);
});

test('attributes are placed 4, 1, 3s, and the twos fill themselves in', async () => {
  const R = await rules();
  const map = Object.fromEntries(R.ALL_ATTRS.map((a) => [a, 0]));
  const spread = data.attributeSpread;
  let pen = null;
  const click = (k) => { pen = R.placeValue(map, k, spread, R.ATTRIBUTE_ORDER, pen, { fillTwos: true }); };
  click('strength'); assert.equal(map.strength, 4);
  click('resolve'); assert.equal(map.resolve, 1);
  click('dexterity'); click('charisma');
  assert.match(R.spreadError(map, spread, 'attributes'), /Still to place: 1 at 3, 4 at 2/);
  click('wits');
  assert.deepEqual(Object.values(map).filter((v) => v === 2).length, 4, 'the last three filled the twos');
  assert.equal(R.spreadError(map, spread, 'attributes'), null);
  assert.equal(R.nextValue(map, spread, R.ATTRIBUTE_ORDER, pen), null, 'nothing left to place');

  click('strength'); // a rated attribute clears
  assert.equal(map.strength, 0);
  assert.equal(R.nextValue(map, spread, R.ATTRIBUTE_ORDER, null), 4, 'the free 4 is offered again');
  pen = 2; // a pen with nothing left falls through to what is left
  assert.equal(R.nextValue(map, spread, R.ATTRIBUTE_ORDER, pen), 4);

  map.stamina = 5;
  assert.match(R.spreadError(map, spread, 'attributes'), /doesn't use/);
});

test('skills follow the chosen distribution, specialties follow the skills', async () => {
  const R = await rules();
  const d = brujah();
  assert.equal(R.skillError(d, data), null);
  assert.equal(R.specialtyError(d, data), null);

  assert.equal(R.skillError({ ...d, skillDist: '' }, data), 'Pick a skill distribution.');
  assert.match(R.skillError({ ...d, skillDist: 'specialist' }, data), /doesn't use|Still to place/);

  // Academics, Craft, Performance and Science each need their own specialty once rated
  const noOwn = { ...d, specialties: [{ skill: 'Brawl', name: 'Grappling', free: true }] };
  assert.equal(R.specialtyError(noOwn, data), 'Academics needs a specialty of its own.');
  // ...and only they do: anything else uses the free one
  const extra = { ...d, specialties: [...d.specialties, { skill: 'Melee', name: 'Knives' }] };
  assert.match(R.specialtyError(extra, data), /Only Academics, Craft, Performance and Science/);
  // the free one: exactly one, in a rated skill, named, not a duplicate
  assert.equal(R.specialtyError({ ...d, specialties: d.specialties.slice(0, 1) }, data), 'Choose your free specialty.');
  assert.match(R.specialtyError({ ...d, specialties: [d.specialties[0], { skill: 'Finance', name: 'Banks', free: true }] }, data), /Finance has no dots/);
  assert.match(R.specialtyError({ ...d, specialties: [d.specialties[0], { skill: '', name: '', free: true }] }, data), /skill for your free specialty/);
  assert.equal(R.specialtyError({ ...d, specialties: [d.specialties[0], { skill: 'Academics', name: 'history', free: true }] }, data), 'Two specialties are the same.');
});

test('age sets generation, Blood Potency, XP and the advantage budget', async () => {
  const R = await rules();
  const d = brujah();
  const clan = R.clanOf(d, data);
  assert.equal(R.ageError(d, data), null);
  assert.equal(R.baseBloodPotency(d, data), 1);
  assert.match(R.ageError({ ...d, generation: 11 }, data), /generation/);
  assert.match(R.ageError({ ...d, age: '' }, data), /Embraced/);

  const ancilla = { ...d, age: 'ancilla', generation: 11 };
  assert.equal(R.ageError(ancilla, data), null);
  assert.equal(R.defaultGeneration(R.ageOf(ancilla, data), clan), 11);
  assert.equal(R.baseBloodPotency(ancilla, data), 2);
  assert.deepEqual(R.advantageBudget(ancilla, data).adv, 9);
  assert.deepEqual(R.advantageBudget(ancilla, data).flaw, 4);
  assert.equal(R.humanityOf(ancilla, data), 5, '7, -1 for an ancilla, -1 for Alleycat');

  const thin = { clan: 'Thin-blood', age: 'childe', generation: 14 };
  const thinClan = R.clanOf(thin, data);
  assert.deepEqual(R.agesFor(thinClan, data).map((a) => a.key), ['childe'], 'thin-bloods are always childer');
  assert.deepEqual(R.generationsFor(R.ageOf(thin, data), thinClan), [14, 15, 16]);
  assert.equal(R.defaultGeneration(R.ageOf(thin, data), thinClan), 14);
  assert.equal(R.ageError(thin, data), null);
  assert.match(R.ageError({ ...thin, age: 'neonate', generation: 13 }, data), /can't start as neonate/);
  assert.equal(R.bloodPotencyOf({ ...thin, predator: 'Blood Leech' }, data), 0, 'thin blood never thickens at creation');
});

test('predator types: clan limits, Blood Potency, specialties and grants', async () => {
  const R = await rules();
  const d = brujah();
  assert.equal(R.predatorError(d, data), null);
  const p = (name) => data.predatorTypes.find((x) => x.name === name);

  const ventrue = { ...d, clan: 'Ventrue' };
  assert.equal(R.predatorStatus(p('Bagger'), ventrue, data), 'Not for the Ventrue');
  assert.equal(R.predatorStatus(p('Farmer'), ventrue, data), 'Not for the Ventrue');
  assert.equal(R.predatorStatus(p('Farmer'), d, data), '');

  // Blood Sorcery from a predator type is for Tremere and Banu Haqim only
  const bagger = { ...d, predator: 'Bagger', predDiscipline: 'Blood Sorcery' };
  assert.deepEqual(R.predatorDisciplines(p('Bagger'), bagger, data).map((x) => x.reason), ['Tremere or Banu Haqim only', '']);
  assert.match(R.predatorError(bagger, data), /Discipline dot/);
  assert.equal(R.predatorError({ ...bagger, clan: 'Tremere' }, data), null);

  // childer and thin-bloods may skip the predator type; neonates may not
  assert.match(R.predatorError({ ...d, predator: 'none' }, data), /Only thin-bloods and childer/);
  assert.equal(R.predatorError({ ...d, age: 'childe', predator: 'none' }, data), null);

  // choices must be made
  const blood = { ...d, predator: 'Blood Leech', predDiscipline: 'Celerity' };
  assert.match(R.predatorError(blood, data), /Choose one: Dark Secret \(Diablerist\) or Shunned/);
  blood.predChoose = { 0: 1 };
  assert.equal(R.predatorError(blood, data), null);
  assert.equal(R.bloodPotencyOf(blood, data), 2, 'Blood Leech thickens the blood');
  assert.deepEqual(R.grantedAdvantages(blood, data).map((g) => [g.name, g.dots, g.flaw]), [['Shunned', 2, true], ['Prey Exclusion', 2, true]]);

  // dots shared between backgrounds must add up, inside each background's range
  const osiris = { ...d, clan: 'Toreador', predator: 'Osiris', predDiscipline: 'Presence', predSpecialty: 0, predSpecialtyName: 'Hermetic' };
  assert.match(R.predatorError(osiris, data), /Share 3 dots between Fame and Herd \(0 so far\)/);
  osiris.predDistribute = { 0: { Fame: 1, Herd: 2 }, 1: { Enemy: 1 } };
  assert.match(R.predatorError(osiris, data), /Share 2 dots between Enemies and Mythic flaws \(1 so far\)/);
  osiris.predDistribute[1] = { Enemy: 1, Stench: 1 };
  assert.equal(R.predatorError(osiris, data), null);
  osiris.predDistribute[1] = { Stench: 2 };
  assert.match(R.predatorError(osiris, data), /Stench can't have 2 dots/);
});

test('a predator specialty in a skill with no dots becomes a dot instead', async () => {
  const R = await rules();
  // Alleycat's Intimidation (Stickups): Intimidation 2, so it is a specialty
  const d = brujah();
  assert.deepEqual(R.predatorSpecialty(d, data), { skill: 'Intimidation', name: 'Stickups', hint: '', dot: false, keep: true });
  // Sandman's Medicine (Anesthetics): no Medicine, so Medicine 1 and no specialty
  const sandman = { ...d, predator: 'Sandman', predDiscipline: 'Obfuscate', predSpecialty: 0 };
  assert.deepEqual(R.predatorSpecialty(sandman, data), { skill: 'Medicine', name: 'Anesthetics', hint: '', dot: true, keep: false });
  const built = R.buildCharacter({ ...sandman, clan: 'Nosferatu', discPrimary: 'Obfuscate', discSecondary: 'Potence',
    powers: { Obfuscate: ['Cloak of Shadows', 'Silence of Death', 'Unseen Passage'], Potence: ['Lethal Body'] } }, data);
  assert.equal(built.skills.Medicine, 1);
  assert.ok(!built.specialties.some((sp) => sp.skill === 'Medicine'));
  // Osiris's Performance: a dot AND the specialty, since a rated Performance needs one
  const osiris = { ...d, clan: 'Toreador', predator: 'Osiris', predSpecialty: 1, predSpecialtyName: '' };
  assert.equal(R.predatorSpecialty(osiris, data).keep, true);
  assert.match(R.predatorError({ ...osiris, predDiscipline: 'Presence' }, data), /Name the Performance specialty/);
});

test('Disciplines: two dots, one dot and the predator dot, with a power per dot', async () => {
  const R = await rules();
  const d = brujah();
  assert.deepEqual(R.disciplinePlan(d, data).map((x) => [x.name, x.rating, x.inClan]), [['Celerity', 3, true], ['Potence', 1, true]]);
  assert.equal(R.disciplineError(d, data), null);

  // the predator dot can open an out-of-clan Discipline
  const toreador = { ...d, clan: 'Toreador', discPrimary: 'Celerity', discSecondary: 'Presence', predDiscipline: 'Potence',
    powers: { Celerity: ['Cat\'s Grace', 'Fleetness'], Presence: ['Awe'], Potence: ['Lethal Body'] } };
  assert.deepEqual(R.disciplinePlan(toreador, data).map((x) => [x.name, x.rating, x.inClan]), [['Celerity', 2, true], ['Presence', 1, true], ['Potence', 1, false]]);
  assert.equal(R.disciplineError(toreador, data), null);

  assert.match(R.disciplineError({ ...d, discSecondary: 'Celerity' }, data), /different Discipline/);
  assert.match(R.disciplineError({ ...d, discPrimary: 'Dominate' }, data), /two dots/);
  assert.match(R.disciplineError({ ...d, powers: { ...d.powers, Potence: [] } }, data), /Choose 1 Potence power \(0 so far\)/);

  // Caitiff: any two Disciplines, and the Suspect flaw for free
  const caitiff = { ...d, clan: 'Caitiff', discPrimary: 'Dominate', discSecondary: 'Auspex', predDiscipline: 'Celerity',
    powers: { Dominate: ['Cloud Memory', 'Mesmerize'], Auspex: ['Heightened Senses'], Celerity: ['Cat\'s Grace'] } };
  assert.equal(R.disciplineError(caitiff, data), null);
  assert.ok(!R.embraceDisciplines(caitiff, data).includes('Thin-Blood Alchemy'));
  assert.deepEqual(R.grantedAdvantages(caitiff, data)[0], { name: 'Suspect', dots: 1, flaw: true, from: 'Caitiff' });
  assert.equal(R.advantageStatus(R.catalogItem(data, 'Status'), caitiff, data), 'Not for the Caitiff');
});

test('powers: level, amalgams and prerequisites, pruned when they stop holding', async () => {
  const R = await rules();
  const d = brujah();
  const plan = R.disciplinePlan(d, data), chosen = R.pickedPowers(d);
  const power = (disc, name) => data.disciplines.find((x) => x.name === disc).powers.find((p) => p.name === name);
  assert.equal(R.powerStatus(power('Celerity', 'Blink'), 'Celerity', plan, chosen), '');
  assert.equal(R.powerStatus(power('Celerity', 'Weaving'), 'Celerity', plan, chosen), 'Needs Rapid Reflexes');
  assert.equal(R.powerStatus(power('Potence', 'Prowess'), 'Potence', plan, chosen), 'Needs Potence 2');
  assert.equal(R.powerStatus(power('Potence', 'Spark of Rage'), 'Potence', plan, chosen), 'Needs Potence 3');
  // an amalgam needs the other Discipline's rating
  const ventrue = { ...d, clan: 'Ventrue', discPrimary: 'Dominate', discSecondary: 'Fortitude', predDiscipline: 'Dominate' };
  const vplan = R.disciplinePlan(ventrue, data);
  assert.equal(R.powerStatus(power('Dominate', 'Slavish Devotion'), 'Dominate', vplan, new Set()), '', 'Fortitude 1 is enough');
  assert.equal(R.powerStatus(power('Dominate', 'Dementation'), 'Dominate', vplan, new Set()), 'Needs Obfuscate 2');

  // Weaving with Rapid Reflexes is fine; dropping Rapid Reflexes drops Weaving
  const weave = { ...d, powers: { Celerity: ['Rapid Reflexes', 'Fleetness', 'Weaving'], Potence: ['Lethal Body'] } };
  assert.equal(R.disciplineError(weave, data), null);
  weave.powers.Celerity = ['Cat\'s Grace', 'Fleetness', 'Weaving'];
  R.prunePowers(weave, data);
  assert.deepEqual(weave.powers.Celerity, ['Cat\'s Grace', 'Fleetness']);
  // losing a Discipline drops its powers
  const lost = { ...d, discSecondary: 'Presence' };
  R.prunePowers(lost, data);
  assert.equal(lost.powers.Potence, undefined);
  // a lower rating keeps only as many powers as dots
  const less = { ...d, predDiscipline: 'Potence' };
  R.prunePowers(less, data);
  assert.equal(less.powers.Celerity.length, 2);
  assert.ok(!less.powers.Celerity.includes('Blink'), 'Blink is level 3');
});

test('Blood Sorcery needs a level 1 ritual; Oblivion may take a Ceremony', async () => {
  const R = await rules();
  const tremere = { ...brujah(), clan: 'Tremere', discPrimary: 'Blood Sorcery', discSecondary: 'Auspex', predator: 'Bagger', predDiscipline: 'Blood Sorcery',
    powers: { 'Blood Sorcery': ['Corrosive Vitae', 'A Taste for Blood', 'Extinguish Vitae'], Auspex: ['Heightened Senses'] } };
  assert.match(R.disciplineError(tremere, data), /one level 1 ritual/);
  tremere.ritual = 'Ward against Ghouls';
  assert.equal(R.disciplineError(tremere, data), null);
  tremere.ritual = data.rituals.find((r) => r.level === 2).name;
  assert.match(R.disciplineError(tremere, data), /one level 1 ritual/);
  tremere.ritual = 'Ward against Ghouls';
  const built = R.buildCharacter(tremere, data);
  assert.deepEqual(built.rituals, [{ name: 'Ward against Ghouls', level: 1, desc: '' }]);
  assert.match(built.notes, /Blood Sorcery ritual: Ward against Ghouls \(level 1\)/);
  // no Blood Sorcery, no ritual
  const swapped = { ...tremere, discPrimary: 'Auspex', discSecondary: 'Dominate', predDiscipline: 'Obfuscate' };
  R.prunePowers(swapped, data);
  assert.equal(swapped.ritual, '');

  const hecata = { ...brujah(), clan: 'Hecata', discPrimary: 'Oblivion', discSecondary: 'Auspex', predator: 'Graverobber', predDiscipline: 'Fortitude',
    powers: { Oblivion: ['Shadow Cloak', 'Ashes to Ashes'], Auspex: ['Heightened Senses'], Fortitude: ['Resilience'] } };
  assert.equal(R.disciplineError(hecata, data), null, 'a Ceremony is optional');
  assert.deepEqual(R.ceremonyOptions(hecata, data).map((c) => c.name), ['The Gift of False Life']);
  hecata.ceremony = 'Summon Spirit';
  assert.match(R.disciplineError(hecata, data), /prerequisite power/);
  hecata.ceremony = 'The Gift of False Life';
  assert.equal(R.disciplineError(hecata, data), null);
  assert.deepEqual(R.buildCharacter(hecata, data).rituals, [{ name: 'The Gift of False Life', level: 1, desc: '' }]);
});

test('advantages: exact budget, restrictions, and dots on top of granted ones', async () => {
  const R = await rules();
  const d = brujah();
  assert.equal(R.advantageError(d, data), null);
  assert.match(R.advantageError({ ...d, merits: d.merits.slice(1) }, data), /Spend exactly 7 dots on advantages \(5 so far\)/);
  assert.match(R.advantageError({ ...d, merits: d.merits.slice(0, 3) }, data), /Take exactly 2 dots of flaws \(0 so far\)/);

  const item = (n) => R.catalogItem(data, n);
  assert.equal(R.advantageStatus(item('Beautiful'), { ...d, clan: 'Nosferatu' }, data), 'Not for the Nosferatu');
  assert.equal(R.advantageStatus(item('Mark of Caine'), d, data), 'Caitiff only');
  assert.equal(R.advantageStatus(item('Archaic'), d, data), 'Ancillae only');
  assert.equal(R.advantageStatus(item('Archaic'), { ...d, age: 'ancilla' }, data), '');
  assert.equal(R.advantageStatus(item('Library'), { ...d, merits: [] }, data), 'Needs Haven 1');
  assert.equal(R.advantageStatus(item('Library'), d, data), '', 'Haven 2 is bought');
  assert.equal(R.advantageStatus(item('Stunning'), { ...d, merits: [{ name: 'Beautiful', dots: 2 }] }, data), 'Not with Beautiful');
  assert.equal(R.advantageStatus(item('Tempered Will'), { ...d, clan: 'Ventrue', discPrimary: 'Dominate', discSecondary: 'Fortitude' }, data), 'Not with Dominate or Presence');
  assert.equal(R.advantageStatus(item('Nuit Mode'), { ...d, predator: 'Blood Leech' }, data), 'Blood Potency 1 or less');
  assert.equal(R.advantageStatus(item('Mawla'), { clan: 'Thin-blood', age: 'childe' }, data), 'Not for thin-bloods at creation');
  assert.equal(R.advantageStatus(item('Bloodhound'), { ...d, predator: 'Pursuer' }, data), 'Already yours (Pursuer)');
  assert.match(R.advantageError({ ...d, merits: [...d.merits, { name: 'Loresheet', dots: 1 }] }, data), /write the loresheet's name/);

  // Cleaver gives Herd 2; three more makes Herd 5, four more would be six
  const cleaver = { ...d, predator: 'Cleaver', predDiscipline: 'Dominate', clan: 'Ventrue', discPrimary: 'Dominate', discSecondary: 'Presence',
    merits: [{ name: 'Herd', dots: 3 }, { name: 'Resources', dots: 4 }, { name: 'Enemy', dots: 2, flaw: true }] };
  assert.equal(R.grantedDotsFor(item('Herd'), cleaver, data), 2);
  assert.equal(R.advantageError(cleaver, data), null);
  assert.deepEqual(R.buildCharacter(cleaver, data).advantages.find((a) => a.name === 'Herd'), { name: 'Herd', dots: 5, flaw: false, desc: '' });
  cleaver.merits = [{ name: 'Herd', dots: 4 }, { name: 'Resources', dots: 3 }, { name: 'Enemy', dots: 2, flaw: true }];
  assert.match(R.advantageError(cleaver, data), /already has 2 dots from your predator type: buy at most 3 more/);

  // custom entries count, but need a name and 1-5 dots
  const custom = { ...d, merits: [...d.merits.slice(0, 3), { name: 'Old debt', dots: 2, flaw: true, custom: true }] };
  assert.equal(R.advantageError(custom, data), null);
  assert.match(R.advantageError({ ...custom, merits: [...d.merits.slice(0, 3), { name: '', dots: 2, flaw: true, custom: true }] }, data), /Name every custom/);
});

test('thin-bloods: merits and flaws in equal numbers, Disciplines through merits', async () => {
  const R = await rules();
  const thin = { clan: 'Thin-blood', age: 'childe', generation: 15, thinMerits: [], thinFlaws: [] };
  assert.match(R.thinBloodError(thin, data), /one to three thin-blood merits/);
  thin.thinMerits = ['Thin-blood Alchemist', 'Discipline Affinity'];
  thin.thinFlaws = ['Baby Teeth'];
  assert.match(R.thinBloodError(thin, data), /as many thin-blood flaws as merits \(2\)/);
  thin.thinFlaws = ['Baby Teeth', 'Clan Curse'];
  assert.equal(R.thinBloodError(thin, data), null);
  assert.match(R.thinBloodError({ ...thin, thinMerits: ['Lifelike', 'Day Drinker'], thinFlaws: ['Dead Flesh', 'Baby Teeth'] }, data), /Lifelike and Dead Flesh can't go together/);

  assert.equal(R.predatorDisciplines(data.predatorTypes[0], thin, data).length, 0, 'no predator Discipline');
  assert.match(R.disciplineError(thin, data), /Discipline Affinity merit gives/);
  thin.affinity = 'Auspex';
  const alchemy = data.disciplines.find((x) => x.thinBlood);
  thin.powers = { [alchemy.name]: [alchemy.powers.find((p) => p.level === 1).name], Auspex: ['Heightened Senses'] };
  assert.deepEqual(R.disciplinePlan(thin, data).map((x) => [x.name, x.rating]), [['Thin-Blood Alchemy', 1], ['Auspex', 1]]);
  assert.equal(R.disciplineError(thin, data), null);
  assert.equal(R.predatorError({ ...thin, predator: 'none' }, data), null);

  const built = R.buildCharacter({ ...thin, predator: 'none' }, data);
  assert.equal(built.bloodPotency, 0);
  assert.equal(built.generation, 15);
  assert.ok(built.advantages.some((a) => a.name === 'Discipline Affinity' && a.dots === 0 && !a.flaw));
  assert.ok(built.advantages.some((a) => a.name === 'Clan Curse' && a.flaw));
  assert.equal(built.bloodSurge, 'None');
});

test('convictions need touchstones, one to three of them', async () => {
  const R = await rules();
  assert.match(R.convictionError({ convictions: [] }), /at least one/);
  assert.match(R.convictionError({ convictions: [{ text: 'Protect the weak', touchstone: '' }] }), /needs a touchstone/);
  assert.match(R.convictionError({ convictions: [{ text: '', touchstone: 'Ana' }] }), /needs its conviction/);
  const four = Array.from({ length: 4 }, (_, i) => ({ text: `C${i}`, touchstone: `T${i}` }));
  assert.match(R.convictionError({ convictions: four }), /three/);
  assert.equal(R.convictionError({ convictions: [{ text: 'Protect the weak', touchstone: 'Ana', desc: '' }, { text: '', touchstone: '' }] }), null, 'an empty row is ignored');
});

test('Blood Potency effects come from the corebook table and fit the sheet', async () => {
  const R = await rules();
  const { textWidth } = await load('sheets/familiar.js');
  assert.deepEqual(R.bloodPotencyFields(1), { bloodSurge: 'Add 1 die', mendAmount: '1 Superficial', powerBonus: 'None', rouseReroll: 'Level 1', baneSeverity: '1', feedingPenalty: 'None' });
  assert.equal(R.bloodPotencyFields(2).feedingPenalty, 'Animal & bagged: half');
  assert.equal(R.bloodPotencyFields(3).feedingPenalty, 'Animal & bagged: none');
  assert.equal(R.bloodPotencyFields(-4).bloodSurge, 'None', 'clamped low');
  assert.equal(R.bloodPotencyFields(14).baneSeverity, '5', 'clamped high');
  assert.equal(R.BLOOD_POTENCY.length, 11);
  // The familiar sheet's Blood Potency boxes are 18.3 units wide at this size: longer text would be cut with "…"
  for (const row of R.BLOOD_POTENCY) {
    for (const v of row) {
      assert.ok(textWidth(String(v), 1.35, 'serif') <= 39.4 / 2 - 1.4, `"${v}" fits its box`);
      assert.ok(/^[\x20-\x7e]*$/.test(String(v)), `"${v}" is plain ASCII`);
    }
  }
});

test('the finished sheet carries every choice', async () => {
  const R = await rules();
  const d = brujah();
  assert.deepEqual(R.creationIssues(d, data), []);
  const s = R.buildCharacter(d, data);
  assert.equal(s.clan, 'Brujah');
  assert.equal(s.generation, 13);
  assert.equal(s.predatorType, 'Alleycat');
  assert.equal(s.humanity, 6, 'Alleycat costs one Humanity');
  assert.equal(s.bloodPotency, 1);
  assert.equal(s.hunger, 1);
  assert.equal(s.attributes.strength, 4);
  assert.equal(s.attributes.resolve, 1);
  assert.equal(s.skills.Intimidation, 2, 'a specialty, not a dot');
  assert.deepEqual(s.specialties, [{ skill: 'Academics', name: 'History' }, { skill: 'Brawl', name: 'Grappling' }, { skill: 'Intimidation', name: 'Stickups' }]);
  assert.deepEqual(s.disciplines.map((x) => [x.name, x.rating, x.powers.map((p) => `${p.name} ${p.level}`)]),
    [['Celerity', 3, ['Cat\'s Grace 1', 'Fleetness 2', 'Blink 3']], ['Potence', 1, ['Lethal Body 1']]]);
  assert.ok(s.disciplines.every((x) => x.powers.every((p) => p.desc === '' && /^https:\/\//.test(p.wikiUrl))));
  assert.deepEqual(s.advantages.map((a) => [a.name, a.dots, a.flaw]),
    [['Contacts (criminals)', 3, false], ['Resources', 2, false], ['Haven', 2, false], ['Allies (a biker gang)', 3, false], ['Enemy (a rival gang)', 2, true]]);
  assert.deepEqual(s.convictions, ['Never sell out a friend']);
  assert.deepEqual(s.touchstones, [{ name: 'Ray, my old cellmate', conviction: 'Never sell out a friend', desc: '' }]);
  assert.deepEqual(s.xp, { total: 15, spent: 0, ledger: [] });
  assert.equal(s.concept, 'Ex-boxer');
  assert.equal(s.sect, 'Anarch');
  assert.equal(s.bane, `Violent temper.\nCompulsion: ${R.clanOf(d, data).compulsion}`);
  assert.equal(s.bloodSurge, 'Add 1 die');
  assert.match(s.notes, /^Neonate: embraced between/);
  assert.equal(s.health.superficial, 0);
  assert.equal(R.healthMax(s), 6);
  assert.equal(R.willpowerMax(s), 3);
  assert.equal(s.chronicle, undefined, 'empty fields stay off the sheet');
  // the draft itself is left alone
  assert.equal(d.predator, 'Alleycat');
  assert.equal(d.merits.length, 4);
  // Trapdoor gives Haven twice: one line with both dots
  const trapdoor = { ...d, predator: 'Trapdoor', predDiscipline: 'Obfuscate', predSpecialty: 1, predChoose: { 1: 2, 2: 0 }, merits: [] };
  assert.deepEqual(R.buildCharacter(trapdoor, data).advantages.filter((a) => a.name === 'Haven').map((a) => a.dots), [2]);
  // a draft from before this creator stored clan and predator as objects
  assert.equal(R.buildCharacter({ ...d, clan: { name: 'Brujah' }, predator: { name: 'Alleycat' } }, data).predatorType, 'Alleycat');
});

test('the wizard refuses to finish an incomplete draft, and finishes a complete one', async () => {
  const { wizard } = await load('sheets/vtmcreator.js');
  const ctx = { data };
  assert.deepEqual(wizard.steps.map((s) => s.key),
    ['clan', 'attributes', 'skills', 'age', 'predator', 'thinblood', 'disciplines', 'advantages', 'convictions', 'identity', 'review']);
  const d = brujah();
  assert.equal(wizard.steps.find((s) => s.key === 'thinblood').when(d), false, 'the thin-blood step only shows for thin-bloods');
  const done = wizard.finish(d, ctx);
  assert.equal(done.name, 'Marisol Vega');
  assert.deepEqual(done.tags, ['vampire', 'pc']);
  assert.equal(done.data.clan, 'Brujah');
  assert.throws(() => wizard.finish({ ...brujah(), merits: [] }, ctx), /^Error: Advantages & flaws: Spend exactly 7/);
  assert.throws(() => wizard.finish({ ...brujah(), name: ' ' }, ctx), /Who they are: Give the character a name/);
  const thin = { clan: 'Thin-blood', clanKind: 'thin' };
  assert.equal(wizard.steps.find((s) => s.key === 'thinblood').when(thin), true);
  assert.deepEqual(wizard.steps.map((s) => s.validate(thin, ctx) && s.key).filter(Boolean),
    ['attributes', 'skills', 'age', 'predator', 'thinblood', 'advantages', 'convictions', 'identity']);
});

test('a created character prints on the familiar sheet and reads back', async () => {
  const R = await rules();
  const { writeFamiliarSheet } = await load('sheets/familiar.js');
  const { readPdf, pageDrawing } = await load('sheets/pdfform.js');
  const { characterFromDrawing, powerLevels } = await load('sheets/vtmdrawnimport.js');
  const sheet = R.buildCharacter(brujah(), data);
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait', compress: false });
  const safe = (s) => [...String(s ?? '')].filter((c) => c.codePointAt(0) <= 0xFF || CP1252_HIGH.has(c)).join('');
  writeFamiliarSheet(doc, 'vtm5', sheet, { name: 'Marisol Vega', safe, firstPage: true, format: 'letter' });
  const back = characterFromDrawing(await pageDrawing(await readPdf(new Uint8Array(doc.output('arraybuffer')))), { levels: powerLevels(data) });
  const d = back.data || back;
  for (const k of ['clan', 'predatorType', 'concept', 'bloodSurge', 'mendAmount', 'powerBonus', 'rouseReroll', 'baneSeverity', 'feedingPenalty']) assert.equal(d[k], sheet[k], k);
  assert.equal(Number(d.generation), 13);
  assert.deepEqual(d.attributes, sheet.attributes);
  assert.deepEqual(d.disciplines.map((x) => [x.name, x.rating, x.powers.map((p) => p.name)]), sheet.disciplines.map((x) => [x.name, x.rating, x.powers.map((p) => p.name)]));
  assert.equal(d.humanity, 6);
});
