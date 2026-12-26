// Level-up planning: what the next level asks, what is still missing, and the
// finished sheet. Pure; the sheet it is given never changes.

import { ABILITIES, lower, unique, mod, profBonus, extraHp, casterOf } from './dndrules.js';
import { whoOnSheet, asksFor, pickedFor, isOpen, nextPicks, effectsOf, applyEffects, alwaysPrepared, spellCounts, levelSpells, subclassNamed, raisedBy, notedFeatures, notedFeat } from './dndchoices.js';
import { improvementLevels, improvementProblem, improve, improvementRow, capstone, gainedFeatures, settle, spellRows } from './dndbuild.js';

/** Class and subclass features the next level brings. A subclass chosen now brings its earlier ones too. */
function newFeatures(data, klass, sub) {
  const from = Number(data.klass.level), to = from + 1, have = data.features || [];
  return [...gainedFeatures(klass, from, to, have), ...gainedFeatures(sub, data.klass.subclass ? from : 0, to, have)]
    .filter((f) => !have.some((x) => lower(x.name) === lower(f.name) && x.source === f.source));
}

/**
 * What the next level brings, besides the choices in levelAsks(). `noted`: the
 * features whose choices only the user's book explains, and `notedFeat`
 * whether the chosen feat is like that; the answers are kept as notes.
 */
export function advancementRequirements(data, klass, choices, library) {
  const { next } = levelling(data, klass, choices, library), { level: to, subclass } = next, improves = improvementLevels(klass, to).find((row) => row.level === to);
  const features = newFeatures(data, klass, subclass), open = notedFeatures(next, library);
  return { to, features, noted: features.filter((f) => open.some((x) => x.name === f.name && f.source === `${x.from} ${x.level}`)), notedFeat: notedFeat(next, library, `level ${to}`),
    subclass: to >= 3 && !data.klass.subclass && !!klass.subclasses?.length, abilityOrFeat: !!improves, epic: !!improves?.epic };
}

/** The character on this sheet, and the one these choices make of it. */
export function levelling(data, klass, choices, library) {
  const now = whoOnSheet(data, klass, library), to = now.level + 1, subclass = to >= 3 ? subclassNamed(klass, data.klass.subclass || choices.subclass) : null;
  const feat = choices.improvement === 'feat' && choices.feat ? [{ slot: `level ${to}`, name: choices.feat, from: `${klass.name} ${to}`, raised: raisedBy(choices) }] : [];
  return { now, next: { ...now, level: to, subclass, klass: casterOf(klass, subclass), abilities: improve(data.abilities, choices, library.feats), feats: [...now.feats, ...feat],
    picks: { ...now.picks, ...choices.picks }, cantrips: choices.cantrips || now.cantrips, spellbook: unique([...now.spellbook, ...(choices.newSpells || [])]) } };
}

/**
 * The choices to show at this level-up. `why` is 'new' for one this level
 * brings, 'open' for an earlier one the sheet has no answer to, 'swap' for one
 * that may be changed now; `had` is what the sheet records, `need` the least
 * that must be chosen.
 */
export function levelAsks(data, klass, choices, library) {
  const { now, next } = levelling(data, klass, choices, library), before = asksFor(now, library);
  return asksFor(next, library).flatMap((ask) => {
    const old = before.find((a) => a.key === ask.key), had = old ? pickedFor(old, now.picks) : [], more = Math.max(0, ask.pick - (old?.pick || 0));
    const why = more ? 'new' : had.length < ask.pick ? (isOpen(ask, now) ? 'open' : '') : ask.swap === 'level' ? 'swap' : '';
    return why ? [{ ...ask, had, why, need: Math.min(ask.pick, had.length + more) }] : [];
  });
}

function askProblems(data, klass, choices, library) {
  const { now, next } = levelling(data, klass, choices, library), picks = nextPicks(now, next, library);
  return levelAsks(data, klass, choices, library).flatMap((ask) => {
    const names = unique(choices.picks?.[ask.key]), good = pickedFor(ask, picks), bad = names.find((n) => !good.includes(n)), left = ask.need - good.length;
    if (names.length > ask.pick) return [`${ask.title}: choose ${ask.pick}, not ${names.length}.`];
    if (bad) return [`${ask.title}: ${bad} can’t be chosen here. ${ask.options.find((o) => o.name === bad)?.off || 'Choose another'}.`];
    if (left > 0) return [`${ask.title}: choose ${good.length > ask.had.length || ask.had.length ? `${left} more` : ask.need === 1 ? 'one' : ask.need}.`];
    const dropped = ask.had.filter((n) => !good.includes(n) && ask.options.some((o) => o.name === n && !o.off));
    if (ask.swap === 'level' && dropped.length > 1) return [`${ask.title}: you can swap one choice each level, not ${dropped.length}.`];
    return !ask.swap && dropped.length ? [`${ask.title}: ${dropped[0]} was chosen earlier and stays. Change it under Choices.`] : [];
  });
}

function pickProblem(names, count, available, label, old = []) {
  if (!Array.isArray(names) || names.length !== count || unique(names).length !== count) return `Choose exactly ${count} ${label}.`;
  const bad = names.find((n) => !available.includes(n) && !old.includes(n));
  return bad ? `Review ${label}: ${bad} is not available at this level.` : '';
}

function spellProblems(data, klass, choices, library) {
  const { now, next } = levelling(data, klass, choices, library), old = data.spellcasting || {};
  if (!next.klass.spellcasting) return [];
  next.picks = nextPicks(now, next, library);
  const { counts, grants, cantrips, leveled, learnable } = levelSpells(next, library), names = leveled.map((s) => s.name);
  if (!counts.supported) return ['This class pack lacks spell progression data. Update it in Library before advancing.'];
  const out = [pickProblem(choices.cantrips || [], counts.cantrips, cantrips.map((s) => s.name), 'class cantrips', old.cantrips)];
  if (klass.name === 'Wizard') out.push(pickProblem(choices.newSpells || [], 2, learnable.map((s) => s.name).filter((n) => !(old.spellbook || old.prepared || []).includes(n)), 'new spellbook spells'));
  out.push(pickProblem(choices.prepared || [], counts.prepared, names, 'class prepared spells (always-prepared spells are extra)', (old.prepared || []).filter((n) => !grants.includes(n))));
  const book = klass.name === 'Wizard' && [...(old.spellbook || old.prepared || []), ...(choices.newSpells || []), ...(next.picks['subclass known'] || [])];
  const loose = book && (choices.prepared || []).find((n) => !book.includes(n));
  if (loose) out.push(`${loose} isn’t in the spellbook. Prepare Wizard spells from it, including the new ones.`);
  return out.filter(Boolean);
}

/** What an improvement builds on: the sheet, and whether this character casts spells by now. */
export const asItIs = (data, klass) => ({ ...data, caster: !!casterOf(klass, subclassNamed(klass, data.klass.subclass)).spellcasting });

const hitDie = (data, klass) => Number(klass.hitDie || data.klass.hitDie);
const rolled = (choices, die) => (choices.hpMethod === 'average' ? Math.floor(die / 2) + 1 : Number(choices.hpRoll));

/** Everything that still keeps this level-up from being applied, one sentence each. */
export function levelProblems(data, klass, choices, library) {
  if (!Number.isInteger(data?.klass?.level) || data.klass.level < 1 || data.klass.level >= 20) return ['Choose a character from level 1 to 19.'];
  if (!klass || lower(klass.name) !== lower(data.klass.name)) return ['Matching class data is required.'];
  const out = [], to = data.klass.level + 1, die = hitDie(data, klass), roll = rolled(choices, die);
  if (!Number.isInteger(die) || die < 4 || die > 20) return ['This class needs a valid hit die.'];
  if (!Number.isInteger(roll) || roll < 1 || roll > die) out.push(`Enter a hit-die roll from 1 to ${die}. The Constitution modifier is added automatically.`);
  if (choices.subclass && !data.klass.subclass && to < 3) return [...out, 'Subclass features begin at level 3. Your planned subclass is saved for that level.'];
  if (data.klass.subclass && choices.subclass && lower(choices.subclass) !== lower(data.klass.subclass)) return [...out, 'Level-up cannot replace an existing subclass.'];
  const sub = subclassNamed(klass, data.klass.subclass || choices.subclass);
  if (data.klass.subclass && !sub) return [...out, 'The current subclass is missing from Library. Restore its pack before advancing so its features are retained.'];
  if (choices.subclass && !sub) return [...out, 'That subclass is not available for this class.'];
  const req = advancementRequirements(data, klass, choices, library);
  if (req.subclass && !sub) out.push('Choose a subclass before advancing.');
  if (req.abilityOrFeat) {
    const problem = improvementProblem(choices, asItIs(data, klass), to, library.feats);
    if (problem) out.push(problem);
    else if (req.notedFeat && !choices.featReviewed) out.push('Read the feat and note its other choices, then tick the box.');
  }
  out.push(...askProblems(data, klass, choices, library));
  if (req.noted.length && !choices.featuresReviewed) out.push('Read the new features, note what you chose, then tick the box.');
  return [...out, ...spellProblems(data, klass, choices, library)];
}

/** The sheet at the next level: { data, changes }. Throws the first problem, before anything is built. */
export function planLevelUp(data, klass, choices, library) {
  const [problem] = levelProblems(data, klass, choices, library);
  if (problem) throw new Error(problem);
  const { now, next: who } = levelling(data, klass, choices, library), { level: from } = now, { level: to, subclass: sub } = who;
  const asks = levelAsks(data, klass, choices, library), sheet = structuredClone(data), die = hitDie(data, klass), req = advancementRequirements(data, klass, choices, library), casts = who.klass.spellcasting;
  who.picks = nextPicks(now, who, library);
  sheet.features ??= []; sheet.skills ??= [];
  sheet.klass = { ...sheet.klass, level: to, hitDie: die, ...(sub ? { subclass: sub.name } : {}) };
  if (req.abilityOrFeat) sheet.abilities = improve(sheet.abilities, choices, library.feats);
  sheet.abilities = capstone(sheet.abilities, klass, to);
  const added = [...(req.abilityOrFeat ? [improvementRow(choices, klass, to, library.feats)] : []), ...req.features,
    ...Object.entries(choices.featureChoices || {}).filter(([, note]) => String(note).trim()).map(([name, note]) => ({ name, source: `Choice · ${klass.name} ${to}`, text: String(note).trim() }))];
  sheet.features.push(...added);
  const effects = effectsOf(who, library);
  applyEffects(sheet, effectsOf(now, library), effects, who, library);
  sheet.picks = who.picks;

  const gain = Math.max(1, rolled(choices, die) + mod(sheet.abilities.con)), earlier = (mod(sheet.abilities.con) - mod(data.abilities.con)) * from;
  sheet.hp = { ...(sheet.hp || {}), max: (Number(data.hp?.max) || 0) + gain + earlier, current: (Number(data.hp?.current) || 0) + gain + earlier };
  if (casts) {
    const old = data.spellcasting || {}, { ability } = casts, counts = spellCounts(who), bonus = profBonus(from) + mod(data.abilities[ability]);
    // Pact slots all move to the new level, spent ones included.
    const used = casts.progression === 'pact' ? Object.values(old.slots || {}).reduce((n, s) => n + (Number(s.used) || 0), 0) : null;
    sheet.spellcasting = { ...old, ability, dc: Number.isFinite(old.dc) ? old.dc : 8 + bonus, attackBonus: Number.isFinite(old.attackBonus) ? old.attackBonus : bonus,
      cantrips: [...(choices.cantrips || [])], prepared: [...(choices.prepared || [])], alwaysPrepared: alwaysPrepared(who, library, effects),
      ...(klass.name === 'Wizard' ? { spellbook: unique([...(old.spellbook || old.prepared || []), ...effects.book, ...(choices.newSpells || [])]) } : {}),
      slots: Object.fromEntries(Object.entries(counts.slots).map(([l, max]) => [l, { max, used: Math.min(used ?? (old.slots?.[l]?.used || 0), max) }])) };
  }
  settle(data, sheet, klass, library);
  sheet.spellDetails = spellRows(sheet, library);
  const hpGain = sheet.hp.max - (Number(data.hp?.max) || 0);
  if (choices.addToCurrent === false) sheet.hp.current = Number(data.hp?.current) || 0;

  const both = (get) => (get(data) === get(sheet) ? null : [get(data), get(sheet)]);
  const changes = { from, to, hpGain, retroactive: hpGain - gain - extraHp(sheet, 1), proficiency: [profBonus(from), profBonus(to)], features: added.map((f) => f.name), subclass: sheet.klass.subclass,
    abilities: Object.fromEntries(ABILITIES.map((a) => [a, both((d) => d.abilities[a])]).filter(([, pair]) => pair)), ac: both((d) => d.ac), speed: both((d) => d.speed),
    chosen: asks.map((ask) => [ask.title, pickedFor(ask, who.picks).filter((n) => !ask.had.includes(n))]).filter(([, names]) => names.length), spells: sheet.spellcasting?.slots || {} };
  sheet.advancement = { ...sheet.advancement, log: [...(sheet.advancement?.log || []), { ...changes, at: new Date().toISOString(), choices: structuredClone(choices) }].slice(-40) };
  return { data: sheet, changes };
}
