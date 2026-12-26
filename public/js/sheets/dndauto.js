// "Build one for me": answers whatever a D&D draft still asks. What is already
// chosen stays. Pure; `rng` is a function returning 0 to 1.

import { ABILITIES, ABILITY_NAMES, SKILLS, lower, unique, canonSkill, isAvailable, recommendedAbilities, validateAbilities, validateBackground,
  spellProgression, parseEquipment, gearItem, basesFor, madeFrom, armorClass, armorWeight, isTrained, masteryOf } from './dndrules.js';
import { whoIs, effectsOf } from './dndchoices.js';
import { improvementLevels, improvementProblem, beforeImprovement, eligibleFeat, abilitiesAt, startingGear, higherLevelGear } from './dndbuild.js';
import { TIDIED, draftState, answered, answer, bookProblem } from './dnddraft.js';
import { MANNERS, WANTS, HIDES } from '../ideatables.js';

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
/** `count` of these names: the liked ones first, the rest at random. */
function some(rng, names, count, liked = []) {
  const out = unique(liked).filter((n) => names.includes(n)).slice(0, count), rest = names.filter((n) => !out.includes(n));
  while (out.length < count && rest.length) out.push(...rest.splice(Math.floor(rng() * rest.length), 1));
  return out;
}

// What a player of the class would usually take first.
const EXPERT = { Rogue: ['Stealth', 'Perception', 'Sleight of Hand', 'Investigation'], Bard: ['Persuasion', 'Performance', 'Deception', 'Insight'], Ranger: ['Perception', 'Survival', 'Stealth'], Wizard: ['Arcana', 'History'] };
const STYLES = { Ranger: ['Archery'], Fighter: ['Defense', 'Great Weapon Fighting'], Paladin: ['Defense', 'Great Weapon Fighting'] };
const PACTS = ['Pact of the Tome', 'Pact of the Chain', 'Pact of the Blade'];
const LIKED = {
  size: ['Medium'], 'warrior cantrips': ['Guidance', 'Sacred Flame', 'Starry Wisp'], metamagic: ['Quickened Spell', 'Twinned Spell', 'Empowered Spell'],
  'spell mastery 1': ['Magic Missile'], 'spell mastery 2': ['Misty Step', 'Scorching Ray'], 'signature spells': ['Fireball', 'Counterspell'], 'subclass known': ['Fireball'],
};
const order = (klass) => unique([...(klass.primaryAbility || []), klass.spellcasting?.ability, 'con', 'dex', 'wis', ...ABILITIES]).filter((a) => ABILITIES.includes(a));

/** Magic items of a rarity this character could use, as inventory lines. Cursed ones are left to the GM. */
export function usefulItems(rarity, draft, carried, lib) {
  const { species } = draft, who = whoIs(draft), { klass } = who, effects = effectsOf(who, lib), armor = [...klass.armor, ...effects.armor].map(lower), weapons = [...klass.weapons, ...effects.weapons];
  const worn = (e) => { const kind = String(e.kind || e.category || ''); return /shield/i.test(kind) ? armor.includes('shield') : /armor/i.test(kind) ? armor.includes(armorWeight(e)) : e.damage ? isTrained(e, weapons) : true; };
  return (lib.equipment || []).filter((e) => e.rarity === rarity && isAvailable(e, draft) && !/\bcurse/i.test(e.text || '') && !/potion of poison|bag of devouring|sneezing|vulnerability/i.test(e.name)).flatMap((e) => {
    const by = lower(e.attune).split(/ by an? /)[1];
    if (by && !by.includes(lower(klass.name)) && !by.includes(lower(species?.name || '-')) && !(by === 'spellcaster' && klass.spellcasting)) return [];
    if (e.kind === 'scroll' && !klass.spellcasting) return [];
    if (!e.from) return worn(gearItem(e.name, lib.equipment) || e) ? [e.name] : [];
    const bases = basesFor(e, lib.equipment), mine = carried.find((x) => bases.some((b) => b.name === (x.base || x.name)));
    return mine && !mine.rarity && worn(mine) ? [madeFrom(e, bases.find((b) => b.name === (mine.base || mine.name)))] : [];
  });
}

/** Gold and magic items for starting above level 1, chosen for this character: { gold, items: [names] }. */
export function higherLevelStart(draft, lib, rng = Math.random) {
  const row = higherLevelGear(Number(draft.level) || 1), items = [];
  if (!row) return { gold: 0, items };
  const carried = parseEquipment(draft.equipmentText ?? startingGear(draft), lib.equipment).items;
  for (const [rarity, count] of Object.entries(row.items)) items.push(...some(rng, usefulItems(rarity, draft, carried, lib).filter((n) => !items.includes(n)), count));
  return { gold: row.gp + (row.dice ? (1 + Math.floor(rng() * 10)) * row.dice : 0), items };
}

/** The best armor somebody trained can wear out of what they carry, and whether they carry a shield they can use. */
export function dress(draft, lib) {
  const who = whoIs(draft), effects = effectsOf(who, lib), trained = [...draft.klass.armor, ...effects.armor].map(lower), scores = abilitiesAt(draft, lib);
  const { items } = parseEquipment(draft.equipmentText, lib.equipment), features = [...effects.features, ...(who.subclass?.features || [])];
  const armors = items.filter((e) => /armor/i.test(e.kind || e.category || '') && e.ac != null && trained.includes(armorWeight(e)) && !(Number(e.strength) > scores.str));
  const shield = trained.includes('shield') && items.some((e) => /shield/i.test(e.kind || e.category || '')), value = (armor) => armorClass(scores, draft.klass, armor, false, features);
  const best = armors.sort((a, b) => value(b) - value(a))[0];
  return { armor: best && value(best) >= value(null) ? best.name : '', shield };
}

/** Whose usual equipment a pack is. */
export const packFor = (d) => `${d.klass.name} · ${d.background.custom ? 'your own background' : d.background.name}`;
/** Packs the starting equipment a draft chose, and puts on what it can wear. */
export function packBag(d, lib, gear = startingGear(d)) {
  d.equipmentText = d.gearSeed = gear; d.gearFor = packFor(d); delete d.higherGear;
  d.gold = parseEquipment(d.equipmentText, lib.equipment).gp;
  Object.assign(d, dress(d, lib));
}

/** Adds the gold and magic items for starting above level 1, in place of the ones added before. */
export function addHigherGear(d, lib, rng = Math.random) {
  const old = d.higherGear, lines = d.equipmentText.split('\n').filter((line) => !old?.items.includes(line.trim()));
  d.equipmentText = lines.join('\n');
  const more = d.higherGear = higherLevelStart(d, lib, rng);
  d.equipmentText = [...lines, ...more.items].join('\n'); d.gold = Math.max(0, (Number(d.gold) || 0) - (old?.gold || 0)) + more.gold;
  Object.assign(d, dress(d, lib));
}

/** A spellbook filled the way a Wizard fills one: six level 1 spells, then two of the highest level at every level. */
function fillBook(klass, level, spells, liked, have, rng) {
  if (have.length && !bookProblem(have, level, spells)) return some(rng, spells.filter((s) => s.level === 1).map((s) => s.name), 99, have);
  const at = (rank) => spells.filter((s) => s.level === rank).map((s) => s.name), book = some(rng, at(1), 6, liked);
  for (let n = 2; n <= level; n++) for (let rank = spellProgression(klass, n).maxLevel, left = 2; rank > 0 && left > 0; rank--) { const fresh = some(rng, at(rank).filter((s) => !book.includes(s)), left); book.push(...fresh); left -= fresh.length; }
  return book;
}

/** Prepared spells: some the class is known for, then a few of every level, the highest first. */
function prepare(spells, count, liked, have, level, rng) {
  const out = unique([...have, ...liked.filter((n) => spells.some((s) => s.name === n)).slice(0, Math.max(2, 6 - level))]).slice(0, count), top = Math.max(0, ...spells.map((s) => s.level));
  for (let turn = 0; turn < 30 && out.length < count; turn++) for (let rank = top; rank > 0 && out.length < count; rank--) out.push(...some(rng, spells.filter((s) => s.level === rank && !out.includes(s.name)).map((s) => s.name), 1));
  return out;
}

function chooseFor(ask, have, d, lib, rng) {
  const { klass: c, level } = d, liked = c.spellcasting?.recommended || [], left = ask.pick - have.length;
  let open = ask.options.filter((o) => !o.off && !have.includes(o.name)).map((o) => o.name);
  if (ask.spells && ask.key !== 'spells' && ask.key !== 'spellbook' && !/^(?:spell mastery|signature)/.test(ask.key)) {
    // A cantrip or spell that comes from somewhere else already would be wasted.
    const mine = [...(d.cantrips || []), ...effectsOf(whoIs(d), lib).innate.map((s) => s.name)], fresh = open.filter((n) => !mine.includes(n));
    if (fresh.length >= left) open = fresh;
  }
  if (ask.store === 'spellbook') return fillBook(c, level, ask.spells, liked, have, rng).slice(0, ask.pick);
  if (ask.store === 'spells') return prepare(ask.spells, ask.pick, liked, have, level, rng);
  const main = order(c)[0], scores = abilitiesAt(d, lib), mental = ['int', 'wis', 'cha'].sort((a, b) => scores[b] - scores[a]), carried = parseEquipment(d.equipmentText ?? startingGear(d), lib.equipment).items.filter((e) => e.damage && masteryOf(e).length).map((e) => e.base || e.name);
  const first = /ability$/.test(ask.key) ? [ABILITY_NAMES[['int', 'wis', 'cha'].includes(c.spellcasting?.ability) ? c.spellcasting.ability : mental[0]]] : /fighting style$/.test(ask.key) ? STYLES[c.name] || [] : / skills$/.test(ask.key) ? some(rng, open.filter((n) => SKILLS.some(([skill]) => skill === n)), left)
    : { cantrips: liked, mastery: carried, expertise: EXPERT[c.name], skillPicks: [...some(rng, SKILLS.filter(([, a]) => a === main).map(([n]) => n), 1), 'Perception'],
      invocations: ['Agonizing Blast (Eldritch Blast)', ...(have.some((n) => PACTS.includes(n)) ? [] : [pick(rng, PACTS)])] }[ask.key] || LIKED[ask.key] || [];
  // Invocations open one another, so they are chosen one at a time.
  return [...have, ...some(rng, open, ask.key === 'invocations' ? 1 : left, first)];
}

/** Fills in everything the draft still needs (it is changed), and returns it. */
export function autoDraft(d, lib, rng = Math.random) {
  const free = (rows) => (rows || []).filter((x) => isAvailable(x, d));
  d.level = Math.max(1, Math.min(20, Number(d.level) || 1)); d.role ??= 'PC'; d.picks ??= {};
  d.klass ||= pick(rng, free(lib.classes).filter((c) => spellProgression(c, d.level).supported && c.features?.length));
  const c = d.klass, main = order(c), subclasses = free(c.subclasses);
  if (d.level >= 3 && !subclasses.some((s) => s.name === d.subclassPick)) d.subclassPick = pick(rng, subclasses.filter((s) => s.features?.length))?.name || '';
  d.species ||= pick(rng, free(lib.species));
  if (!d.background) {
    const score = (b) => (b.abilities?.length ? b.abilities.includes(main[0]) * 3 + b.abilities.includes(main[1]) + b.abilities.includes('con') : 0), best = Math.max(...free(lib.backgrounds).map(score));
    d.background = pick(rng, free(lib.backgrounds).filter((b) => score(b) === best));
  }
  if (validateAbilities({ abilityMethod: 'standard', ...d })) Object.assign(d, { abilityMethod: 'standard', abilities: recommendedAbilities(c) });
  if (validateBackground(d)) { const allowed = main.filter((a) => !d.background.abilities?.length || d.background.abilities.includes(a)); d.bgBonus = { mode: '2+1', two: allowed[0], one: allowed[1], three: allowed.slice(0, 3) }; }

  const stuck = new Set(), ask = (groups) => {
    for (let turn = 0; turn < 90; turn++) {
      const state = draftState(d, lib), next = state.asks.find((a) => groups.includes(a.group) && !stuck.has(a.key) && answered(state, a).length < a.pick);
      if (!next) return;
      const have = answered(state, next), names = chooseFor(next, have, state.draft, lib, rng);
      if (names.length <= have.length) stuck.add(next.key); else answer(d, next, names);
    }
  };
  ask(['background', 'species', 'features']);
  d.improvements ??= {};
  for (const { level, epic } of improvementLevels(c, d.level)) {
    const before = beforeImprovement(d, lib, level), scores = before.abilities;
    if (!improvementProblem(d.improvements[level], before, level, lib.feats)) continue;
    const boon = epic && pick(rng, free(lib.feats).filter((f) => f.category === 'Epic Boon' && eligibleFeat(f, before, level)));
    if (boon) {
      const from = boon.ability?.[0]?.choose?.from || [], a = main.find((x) => from.includes(x) && scores[x] < 30);
      d.improvements[level] = { improvement: 'feat', feat: boon.name, featAbilities: a ? { [a]: 1 } : {} };
    } else {
      // Both points on the best score that can still grow, or on the next one.
      const increases = {}; let left = 2;
      for (const a of main) while (left && scores[a] + (increases[a] || 0) < 20) { increases[a] = (increases[a] || 0) + 1; left--; }
      d.improvements[level] = { improvement: 'asi', abilityIncreases: increases };
    }
  }
  ask(['features', 'skills', 'spells']);
  // Keep only what still fits, so nothing stale is saved.
  const { draft: tidy } = draftState(d, lib);
  for (const key of TIDIED) d[key] = tidy[key];

  if (d.equipmentText == null) { packBag(d, lib); addHigherGear(d, lib, rng); }
  const tables = [['traits', MANNERS], ['bonds', WANTS], ['flaws', HIDES]];
  d.personality ??= {};
  for (const [key, table] of tables) d.personality[key] ||= pick(rng, [...table.any, ...(table.fantasy || [])]);
  return d;
}
