// A creation draft: every question it asks, what no longer fits it, and what is
// still missing in each step. Pure. The creator's steps, "Build one for me" and
// the tests all read a draft through here.

import { ABILITIES, ABILITY_NAMES, LANGUAGES, SKILLS, lower, unique, canonSkill, classSkills, isAvailable, validateAbilities, validateBackground, parseEquipment } from './dndrules.js';
import { whoIs, asksFor, isExpertise, prunePicks, spellList, levelSpells, featName, toChoose } from './dndchoices.js';
import { improvementLevels, improvementProblem, beforeImprovement, abilitiesAt } from './dndbuild.js';

/** The fields draftState() tidies. */
export const TIDIED = ['level', 'picks', 'originFeat', 'humanFeat', 'backgroundSkillPicks', 'skillPicks', 'languages', 'cantrips', 'spellbook', 'spells'];
const SKILL_NAMES = SKILLS.map(([name]) => name);
const only = (names, allowed, most = 99) => unique(names).filter((n) => allowed.includes(n)).slice(0, most);
const asOptions = (names) => names.map((name) => ({ name }));

/** A background of your own: three abilities, two skills, a tool and an origin feat, with 50 GP to spend. */
export const ownBackground = (own) => ({
  custom: true, name: own.name?.trim() || 'Custom background', abilities: ABILITIES.filter((a) => own.abilities?.includes(ABILITY_NAMES[a])), skills: own.skills || [],
  tool: own.tool || '', feat: own.feat || '', equipment: '50 GP', text: '', _pack: 'Your own',
});

/** How many spells a Wizard has written down by a level. */
export const bookSize = (level) => 6 + 2 * (level - 1);
/** What is wrong with a spellbook holding these, or ''. Every level adds two spells of a level the Wizard could cast then. */
export function bookProblem(names, level, spells) {
  const levels = names.map((n) => spells.find((s) => s.name === n)?.level || 0);
  for (let rank = 9; rank > 1; rank--) {
    const most = Math.max(0, 2 * (level - 2 * rank + 2)), have = levels.filter((l) => l >= rank).length;
    if (have > most) return `Spellbook: a level ${level} Wizard has learned at most ${most} spell${most === 1 ? '' : 's'} of level ${rank}${rank < 9 ? ' or higher' : ''}, and this book has ${have}.`;
  }
  return '';
}

/**
 * The draft as it stands: { draft, who, asks, spells }. `draft` is a copy with
 * every answer that no longer fits left out. Asks are those of dndchoices.js
 * plus the creator's own, which name the draft field that keeps their answer
 * (`store`, inside `into`; `one` for a single name).
 */
export function draftState(source, lib) {
  const d = { ...source, level: Math.max(1, Math.min(20, Number(source.level) || 1)) }, { klass: c, background: b, level } = d, asks = [];
  const ask = (group, store, title, from, options, pick, more = {}) => { if (pick > 0 && options.length) asks.push({ group, key: store, store, title, from, options, pick, ...more }); };
  const known = (lib.feats || []).filter((f) => isAvailable(f, d)), ofKind = (categories) => known.filter((f) => categories.includes(f.category));
  // Some backgrounds from packs name the feats they offer, or another kind of feat.
  const offers = b?.featChoices && [...b.featChoices.names.map((name) => ({ ...known.find((f) => lower(f.name) === lower(featName(name))), name })), ...ofKind(b.featChoices.categories)];
  const feats = (other, from = ofKind(['Origin'])) => from.map((f) => ({ name: f.name, text: f.text, off: !f.repeatable && lower(featName(other)) === lower(featName(f.name)) ? 'Your other origin feat' : '' }));
  const feat = (name, other, from) => (feats(other, from).some((f) => f.name === name && !f.off) ? name : '');
  if (d.species?.name !== 'Human') d.humanFeat = '';

  if (b?.custom) {
    const into = { into: 'own', list: true }, tools = Object.values(lib.options?.tools || {}).flat();
    ask('background', 'abilities', 'Abilities it can raise', 'Your background', asOptions(ABILITIES.map((a) => ABILITY_NAMES[a])), 3, into);
    ask('background', 'skills', 'Skills', 'Your background', asOptions(SKILL_NAMES), 2, into);
    ask('background', 'tool', 'Tool', 'Your background', asOptions(tools), 1, { ...into, one: true });
    ask('background', 'feat', 'Origin feat', 'Your background', feats(d.humanFeat), 1, { into: 'own', one: true });
  }
  if (b && !b.feat && !b.custom) ask('features', 'originFeat', offers ? 'Feat' : 'Origin feat', b.name, feats(d.humanFeat, offers), 1, { one: true });
  d.originFeat = b?.feat ? '' : feat(d.originFeat, d.humanFeat, offers);
  if (d.species?.name === 'Human') ask('features', 'humanFeat', 'Versatile · origin feat', 'Human', feats(b?.feat || d.originFeat), 1, { one: true });
  d.humanFeat = feat(d.humanFeat, b?.feat || d.originFeat);

  const inborn = (d.species?.skills || []).map(canonSkill), offered = b?.skillChoices || [], given = unique([...(b?.skills || []).map(canonSkill), ...inborn]), count = offered.reduce((n, o) => n + (o.count || 1), 0);
  const from = unique(offered.flatMap((o) => o.from || SKILL_NAMES).map(canonSkill)).filter((n) => !given.includes(n));
  ask('skills', 'backgroundSkillPicks', 'Background skills', b?.name, asOptions(from), count, { list: true });
  d.backgroundSkillPicks = only(d.backgroundSkillPicks, from, count);
  const mine = [...given, ...d.backgroundSkillPicks];
  if (c) d.skillPicks = only(d.skillPicks, classSkills(c).filter((n) => !mine.includes(n)), c.skills.choose);
  ask('skills', 'languages', 'Languages besides Common', 'Every character', asOptions(LANGUAGES.standard), 2, { list: true });
  d.languages = only(d.languages, LANGUAGES.standard, 2);

  // The class as its subclass makes it: an Eldritch Knight is a Fighter who casts.
  const wizard = c?.name === 'Wizard' && !!c.spellcasting, early = whoIs(d), casts = !!early.klass?.spellcasting, list = casts ? spellList(early, lib) : [], named = (rows) => rows.map((s) => s.name);
  d.cantrips = only(d.cantrips, named(list.filter((s) => !s.level)));
  d.spellbook = wizard ? only(d.spellbook, named(list.filter((s) => s.level)), bookSize(level)) : [];
  const who = whoIs(d);
  if (c) who.abilities = abilitiesAt(d, lib, level);
  who.picks = d.picks = prunePicks(who, lib);
  const rest = asksFor(who, lib), others = rest.filter((a) => a.skill && !isExpertise(a.key)).flatMap((a) => who.picks[a.key] || []);
  asks.push(...rest);
  if (c) ask('skills', 'skillPicks', `${c.name} skills`, `${c.name} 1`, classSkills(c).map((name) => ({ name, off: inborn.includes(name) ? 'From your species' : mine.includes(name) ? 'From your background' : others.includes(name) ? 'You already have this' : '' })), c.skills.choose, { list: true });
  const spells = casts ? levelSpells(who, lib) : null;
  d.spells = spells ? d.spells || [] : [];
  if (spells?.counts.supported) {
    const { counts, cantrips, leveled } = spells, extra = who.picks['subclass known'] || [], rowsOf = (rows, title, store, pick, more) => ask('spells', store, title, `${c.name} ${level}`, asOptions(named(rows)), pick, { spells: rows, ...more });
    d.cantrips = d.cantrips.slice(0, counts.cantrips);
    rowsOf(cantrips, 'Class cantrips', 'cantrips', counts.cantrips);
    if (wizard) rowsOf(list.filter((s) => s.level && !extra.includes(s.name)), 'Spellbook', 'spellbook', bookSize(level), { hint: 'Six level 1 spells, and two more for every level after that.' });
    const ready = wizard ? leveled.filter((s) => [...d.spellbook, ...extra].includes(s.name)) : leveled;
    d.spells = only(d.spells, named(ready), counts.prepared);
    rowsOf(ready, 'Prepared spells', 'spells', counts.prepared, { hint: wizard ? 'From the spellbook.' : '' });
  }
  // The order they are answered in: a class's own spells open some of the others.
  const first = ['cantrips', 'spellbook', 'subclass known', 'subclass prepared', 'spells', 'species skill', 'backgroundSkillPicks', 'skillPicks'], place = (a) => (first.includes(a.key) ? first.indexOf(a.key) : a.key === 'languages' && a.store ? 98 : a.key === 'languages' ? 99 : 50);
  return { draft: d, who, spells, asks: asks.map((a, i) => [a, i]).sort(([a, i], [b2, j]) => place(a) - place(b2) || i - j).map(([a]) => a) };
}

/** The names a draft has chosen for one question. */
export const answered = ({ draft, who }, ask) => (ask.store ? [(ask.into ? draft[ask.into] : draft)?.[ask.store]].flat().filter(Boolean) : who.picks[ask.key] || []);

/** Records an answer (the draft is changed). */
export function answer(draft, ask, names) {
  if (!ask.store) { draft.picks = { ...draft.picks, [ask.key]: names }; return; }
  const value = ask.one ? names[0] || '' : names;
  if (!ask.into) { draft[ask.store] = value; return; }
  draft[ask.into] = { ...draft[ask.into], [ask.store]: value };
  draft.background = ownBackground(draft.own);
}

export const MISSING_TABLE = 'This class pack has no spell progression. Import a newer copy of it in Library to build a spellcaster with it.';

/** What one step still needs, as one sentence, or ''. */
export function stepProblem(state, lib, step) {
  const { draft: d, asks, spells } = state, here = (key, rows, label) => (rows.some((x) => x.name === d[key]?.name && isAvailable(x, d)) ? '' : `Choose ${label}.`);
  const open = () => asks.filter((a) => a.group === step).map((a) => toChoose(a, answered(state, a))).find(Boolean) || '';
  switch (step) {
    case 'class': {
      const missing = here('klass', lib.classes, 'a class'), subclasses = (d.klass?.subclasses || []).filter((s) => isAvailable(s, d));
      return missing || (d.level >= 3 && subclasses.length && !subclasses.some((s) => s.name === d.subclassPick) ? `Choose a subclass: a level ${d.level} ${d.klass.name} has one.` : '');
    }
    case 'species': return here('species', lib.species, 'a species') || open();
    case 'background': return (d.background?.custom ? '' : here('background', lib.backgrounds, 'a background')) || open();
    case 'abilities': return validateAbilities(d) || validateBackground(d) || '';
    case 'improvements': return improvementLevels(d.klass, d.level).map((row) => { const problem = improvementProblem(d.improvements?.[row.level], beforeImprovement(d, lib, row.level), row.level, lib.feats); return problem && `Level ${row.level}: ${problem}`; }).find(Boolean) || '';
    case 'spells': return (spells && !spells.counts.supported ? MISSING_TABLE : '') || open() || (d.spellbook.length ? bookProblem(d.spellbook, d.level, lib.spells) : '');
    case 'equipment': {
      const { items } = parseEquipment(d.equipmentText, lib.equipment);
      if (d.armor && !items.some((e) => e.name === d.armor && e.ac != null)) return 'The armor you wear is no longer in the inventory. Choose it again.';
      if (d.shield && !items.some((e) => /shield/i.test(e.kind || e.category || e.name))) return 'Add a shield to the inventory, or untick the shield.';
      if (d.gold != null && !(Number(d.gold) >= 0)) return 'Gold can’t be less than zero.';
      return d.acOverride != null && d.acOverride !== '' && !(Number.isInteger(Number(d.acOverride)) && d.acOverride >= 1 && d.acOverride <= 40) ? 'Your own Armor Class must be a whole number from 1 to 40.' : '';
    }
    case 'review': return d.name?.trim() ? '' : 'Give your character a name.';
    default: return open();
  }
}
