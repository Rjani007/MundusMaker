'use strict';
// The D&D library as the app builds it (loadCreatorData in sheets/dnd2024.js),
// read from public/ on disk, and a character levelled up in it. `packs` stand in
// for imported 5e.tools packs, the newest first: [{ name, data, meta? }].
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), load = require('./module-loader');
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

exports.dndLibrary = async (packs = []) => {
  const real = globalThis.fetch, json = (value) => new Response(JSON.stringify(value));
  globalThis.fetch = async (url) => {
    if (url === '/api/library') return json(packs.map(({ name, meta }, i) => ({ id: `pack-${i}`, name, ...meta })));
    const pack = /^\/api\/library\/pack-(\d+)$/.exec(url);
    return pack ? json(packs[pack[1]].data) : new Response(fs.readFileSync(path.join(__dirname, '../public', url)));
  };
  try {
    const sheet = await load('sheets/dnd2024.js');
    sheet.invalidateCreatorData();
    return await sheet.loadCreatorData();
  } finally { globalThis.fetch = real; }
};

/** Random numbers that are the same on every run. */
exports.seeded = (seed) => {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};

/** One level-up with everything it asks answered at random. The answers go into `draft` too, for building the same character whole. */
function levelOnce({ lib, build, choices, levels }, sheet, klass, draft, rng, subclass) {
  const to = sheet.klass.level + 1, made = { hpMethod: 'average', picks: {}, cantrips: [...(sheet.spellcasting?.cantrips || [])], prepared: [...(sheet.spellcasting?.prepared || [])], newSpells: [] };
  const fill = (names, count, have) => { const out = [...have], rest = names.filter((n) => !out.includes(n)); while (out.length < count && rest.length) out.push(...rest.splice(Math.floor(rng() * rest.length), 1)); return out; };
  if (to === 3) made.subclass = subclass;
  const needs = levels.advancementRequirements(sheet, klass, made, lib);
  // What only the book explains is read and noted.
  if (needs.noted.length) made.featuresReviewed = true;
  if (needs.abilityOrFeat && (needs.epic || to === 8)) {
    const feats = lib.feats.filter((f) => build.eligibleFeat(f, levels.asItIs(sheet, klass), to) && (!needs.epic || f.category === 'Epic Boon')), feat = feats[Math.floor(rng() * feats.length)], from = feat.ability?.[0]?.choose?.from || [];
    Object.assign(made, { improvement: 'feat', feat: feat.name, featAbilities: from.length ? { [from.find((a) => sheet.abilities[a] < 20)]: 1 } : {} });
  } else if (needs.abilityOrFeat) {
    const increases = {}; let left = 2;
    for (const a of [...klass.primaryAbility, 'con', 'dex', 'wis', 'str', 'int', 'cha']) while (left && sheet.abilities[a] + (increases[a] || 0) < 20) { increases[a] = (increases[a] || 0) + 1; left--; }
    Object.assign(made, { improvement: 'asi', abilityIncreases: increases });
  }
  for (let turn = 0; turn < 40; turn++) {
    const { now, next } = levels.levelling(sheet, klass, made, lib); next.picks = choices.nextPicks(now, next, lib);
    if (next.klass.spellcasting) {
      const { counts, cantrips, leveled } = choices.levelSpells(next, lib), book = sheet.spellcasting?.spellbook, names = (rows) => rows.map((s) => s.name);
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
  d.features = sorted(d.features.map((f) => [f.name, f.source, f.pick, f.slot, f.raised, f.text])); d.attacks = sorted(d.attacks.map((a) => [a.name, a.bonus, a.damage, a.notes]));
  for (const key of ['innateSpells', 'languages', 'saves', 'skills']) d[key] = sorted(d[key]);
  for (const key of Object.keys(d.proficiencies)) d.proficiencies[key] = sorted(d.proficiencies[key]);
  if (d.spellcasting) for (const key of ['cantrips', 'prepared', 'alwaysPrepared', 'spellbook']) if (d.spellcasting[key]) d.spellcasting[key] = sorted(d.spellcasting[key]);
  d.picks = Object.fromEntries(Object.entries(d.picks).sort().map(([k, v]) => [k, sorted(v)]));
  return d;
}

/**
 * Levels a finished level 1 draft up to `last` and checks after every level
 * that building the same character there gives the same sheet. Returns that
 * sheet. `kit`: { lib, build, choices, levels }.
 */
exports.levelsLikeBuilding = (kit, draft, last, rng, subclass = draft.klass.subclasses[0]?.name) => {
  const { lib, build, levels } = kit, { klass } = draft;
  draft.improvements = {};
  let sheet = build.buildCharacter(draft, lib).data;
  for (let to = 2; to <= last; to++) {
    const chosen = levelOnce(kit, sheet, klass, draft, rng, subclass), was = JSON.stringify(sheet), where = `${klass.name} ${to}`;
    assert.deepEqual(levels.levelProblems(sheet, klass, chosen, lib), [], where);
    const next = levels.planLevelUp(sheet, klass, chosen, lib).data;
    assert.equal(JSON.stringify(sheet), was, `${where}: planning changes nothing`);
    sheet = next;
    const cast = sheet.spellcasting, extra = sheet.picks['subclass known'] || [];
    const step = plain(sheet), whole = plain(build.buildCharacter({ ...draft, level: to, picks: sheet.picks, cantrips: cast?.cantrips, spells: cast?.prepared, spellbook: cast?.spellbook?.filter((n) => !extra.includes(n)) }, lib).data);
    for (const key of new Set([...Object.keys(step), ...Object.keys(whole)])) assert.deepEqual(step[key], whole[key], `${where}: ${key}`);
  }
  return sheet;
};
