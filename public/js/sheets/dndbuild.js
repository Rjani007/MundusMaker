// A D&D sheet from a creation draft at any starting level, and the numbers
// that follow from it: hit points, Armor Class, Speed, attacks, spell save DC.
// Pure. The creator, the level-up planner and the sheet editor's Choices share it.

import { ABILITIES, STARTING, lower, unique, mod, fmtMod, profBonus, defaults, finalAbilities, sourceLabel, trainingName, titleCase, equipmentChoices, parseEquipment, gearItem,
  armorClass, extraHp, speedOf, weaponAttack } from './dndrules.js';
import { whoIs, asksFor, raisedBy, prunePicks, effectsOf, applyEffects, alwaysPrepared, spellCounts, featName, featTitle } from './dndchoices.js';

// ---------- ability score improvements and feats ----------

const IMPROVES = /ability score improvement|epic boon/i;
/** The levels at which a class improves its ability scores or takes a feat. */
export const improvementLevels = (klass, level = 20) => (klass?.features || []).filter((f) => f.level <= level && IMPROVES.test(f.name)).map((f) => ({ level: f.level, epic: /epic boon/i.test(f.name) }));
const CAPSTONES = { Barbarian: ['str', 'con'], Monk: ['dex', 'wis'] };

const words = (text) => ` ${lower(text).replace(/[^a-z'-]+/g, ' ').trim()} `;
/** One set of requirements. Whatever `data` doesn't say counts as met. */
function meets(need, data, level) {
  const { armor, weapons } = data.proficiencies || {}, kin = words([data.species?.name, ...(data.picks?.lineage || [])].join(' ')), has = (name) => (data.features || []).some((f) => lower(featName(f.name)) === lower(name));
  const called = (list, mine) => !list || !mine || list.some((x) => lower(x.name) === lower(mine));
  // "a Small race" and the like say it in words only.
  const born = (r) => !!r.displayEntry || (kin.includes(words(r.name)) && (!r.subrace || kin.includes(words(r.subrace))));
  const trained = (p) => !(p.armor && armor && !armor.some((a) => lower(a).startsWith(lower(p.armor)))) && !(p.weapon && weapons && !weapons.some((w) => lower(w).includes(lower(p.weapon))))
    && !(p.weaponGroup && weapons && !weapons.some((w) => lower(w).replace(/ weapons?$/, '') === lower(p.weaponGroup)));
  return Number(need.level?.level || need.level || 0) <= level && called(need.level?.class && [need.level.class], data.klass?.name) && called(need.background, data.background?.name)
    && !(need.ability?.length && !need.ability.some((a) => Object.entries(a).every(([k, v]) => Number(data.abilities?.[k] || 0) >= v)))
    && !((need.spellcasting || need.spellcasting2020 || need.spellcastingFeature) && data.caster === false)
    && !(need.proficiency && !need.proficiency.some(trained)) && !(need.race && data.species?.name && !need.race.some(born))
    && !(need.feat && !need.feat.some((name) => has(name.split('|')[0]))) && !need.without?.some(has);
}

/** Can this character take this feat? `data` needs its abilities and features; training, spellcasting, class, species and background count when known. */
export function eligibleFeat(feat, data, level) {
  if (!feat || feat.category === 'Fighting Style' || feat.name === 'Ability Score Improvement') return false;
  if (feat.category === 'Epic Boon' && level < 19) return false;
  if (!feat.repeatable && (data.features || []).some((f) => lower(featName(f.name)) === lower(feat.name))) return false;
  let needs = feat.prerequisite;
  if (!needs && feat.prereq) { try { needs = [JSON.parse(feat.prereq)]; } catch { /* its text says what it needs */ } }
  return !needs?.length || needs.some((need) => meets(need, data, level));
}

/** The highest score a feat can raise an ability to. */
export const featCap = (feat) => Math.max(0, ...(feat?.ability || []).map((a) => Number(a.max) || 20)) || 20;
/**
 * The ability increases of a feat with these choices, or null when they don't
 * fit it. A score that is at its most already stays there, and with nothing
 * left to raise there is nothing to choose: the rest of the feat still counts.
 */
function featIncreases(feat, selected = {}, scores = {}) {
  if (!feat?.ability?.length) return {};
  const picks = Object.entries(selected).filter(([, n]) => n > 0), cap = featCap(feat), room = (a) => Math.max(0, cap - (Number(scores[a]) || 0));
  for (const option of feat.ability) {
    const out = Object.fromEntries(ABILITIES.filter((a) => Number.isFinite(option[a])).map((a) => [a, Math.min(option[a], room(a))])), choice = option.choose;
    if (!choice) { if (!picks.length) return out; continue; }
    const open = (choice.from || []).filter(room);
    if (picks.length !== Math.min(choice.count || 1, open.length) || picks.some(([a, n]) => !open.includes(a) || n !== (choice.amount || 1))) continue;
    for (const [a, n] of picks) out[a] = Math.min((out[a] || 0) + n, room(a));
    return out;
  }
  return null;
}
const featNamed = (feats, name) => (feats || []).find((f) => f.name === name);
const increasesOf = (pick, feats, scores) => (pick?.improvement === 'asi' ? pick.abilityIncreases || {} : pick?.improvement === 'feat' ? featIncreases(featNamed(feats, pick.feat), pick.featAbilities, scores) || {} : {});

/** What is wrong with one improvement choice, or '' when it is fine. */
export function improvementProblem(pick, data, level, feats) {
  if (pick?.improvement === 'asi') {
    const increases = Object.entries(pick.abilityIncreases || {});
    if (increases.some(([a, n]) => !ABILITIES.includes(a) || !Number.isInteger(n) || n < 0 || n > 2) || increases.reduce((sum, [, n]) => sum + n, 0) !== 2) return 'Assign +2 to one ability or +1 to two abilities.';
    return increases.some(([a, n]) => n > 0 && Number(data.abilities[a]) + n > 20) ? 'An Ability Score Improvement can’t raise a score above 20.' : '';
  }
  if (pick?.improvement !== 'feat') return 'Choose an ability increase or a feat.';
  const feat = featNamed(feats, pick.feat);
  if (!eligibleFeat(feat, data, level)) return 'Choose an eligible feat you do not already have.';
  const full = Object.entries(pick.featAbilities || {}).find(([a, n]) => n > 0 && Number(data.abilities[a]) >= featCap(feat))?.[0];
  if (full) return `${feat.name} can’t raise ${full.toUpperCase()} above ${featCap(feat)}.`;
  return featIncreases(feat, pick.featAbilities, data.abilities) ? '' : `Assign the ability increase ${feat.name} gives.`;
}

/** Ability scores after one improvement. */
export function improve(abilities, pick, feats) {
  const out = { ...abilities };
  for (const [a, n] of Object.entries(increasesOf(pick, feats, abilities))) if (ABILITIES.includes(a) && n > 0) out[a] = Number(out[a]) + n;
  return out;
}

/** A Barbarian's and a Monk's level 20 raises two scores by 4, to 25 at most. */
export const capstone = (abilities, klass, level) => ({ ...abilities, ...(level === 20 ? Object.fromEntries((CAPSTONES[klass?.name] || []).map((a) => [a, Math.max(abilities[a], Math.min(25, Number(abilities[a]) + 4))])) : {}) });

/** The sheet row for an improvement: the increase, or the feat with its slot and what it raised, for later choices. */
export function improvementRow(pick, klass, level, feats) {
  if (pick?.improvement === 'asi') return { name: 'Ability increase', source: `${klass.name} ${level}`, text: ABILITIES.filter((a) => pick.abilityIncreases?.[a]).map((a) => `${a.toUpperCase()} +${pick.abilityIncreases[a]}`).join(', ') };
  const feat = featNamed(feats, pick?.feat), raised = raisedBy(pick);
  return feat ? { name: feat.name, source: `Feat · ${klass.name} ${level}`, text: [feat.text, pick.featNotes].filter(Boolean).join('\n\n'), slot: `level ${level}`, ...(raised.length ? { raised } : {}) } : null;
}

/** A draft's ability scores at a level, with the improvements chosen by then. */
export function abilitiesAt(draft, lib, level = Number(draft.level) || 1) {
  const scores = improvementLevels(draft.klass, level).reduce((abilities, row) => improve(abilities, draft.improvements?.[row.level], lib.feats), finalAbilities(draft));
  return capstone(scores, draft.klass, level);
}

// ---------- features ----------

// The rows that only announce a subclass or an improvement; what was chosen is on the sheet itself.
const ANNOUNCES = /(?:^| )subclass(?: feature)?$|^(?:ability score improvement|epic boon)$/i;
// These come back at higher levels with more of the same, and the choice they ask for counts them.
const ONCE = ['expertise', 'metamagic', 'mystic arcanum'];

/** Sheet rows for what a class (or subclass) gives after level `from`, up to `to`. */
export function gainedFeatures(row, from, to, have = []) {
  const out = [];
  for (const f of row?.features || []) {
    if (f.level <= from || f.level > to || ANNOUNCES.test(f.name)) continue;
    if (ONCE.includes(lower(f.name)) && [...have, ...out].some((x) => lower(x.name) === lower(f.name))) continue;
    out.push({ name: f.name, source: `${row.name} ${f.level}`, text: f.text || '' });
  }
  return out;
}

const levelOf = (f) => Number(String(f.source).match(/(\d+)$/)?.[1]) || 0;

// ---------- numbers ----------

const UNARMED = { name: 'Unarmed Strike', category: 'simple weapon', damage: '1d6 bludgeoning' };
const has = (d, name) => (d.features || []).some((f) => lower(f.name) === name);
const armed = (d, klass) => ({ ...klass, weapons: d.proficiencies?.weapons?.length ? d.proficiencies.weapons : klass?.weapons, martialArts: !d.defense?.armor && !d.defense?.shield });

function numbers(d, klass) {
  const level = Number(d.klass.level) || 1, armor = d.defense?.armor || null, shield = d.defense?.shield || false;
  return { ac: armorClass(d.abilities, klass, armor, shield, d.features || []), speed: speedOf(d.species?.speed, klass, level, { armor, shield, abilities: d.abilities }),
    initiative: has(d, 'alert') ? profBonus(level) : 0, hp: extraHp(d, level) };
}

/** Attack rows for the weapons somebody carries. */
export function attacksFor(d, klass, mastered) {
  const who = armed(d, klass), rows = (d.equipment || []).map((e) => weaponAttack(e, d.abilities, who, d.klass.level, d.features, mastered)).filter((a, i, all) => a && all.findIndex((x) => x?.name === a.name) === i);
  return klass?.name === 'Monk' && who.martialArts ? [...rows, weaponAttack(UNARMED, d.abilities, who, d.klass.level, d.features)] : rows;
}

/**
 * Brings a changed sheet's numbers up to date (mutated) by adding what changed
 * since `before`, so numbers the GM set by hand keep their difference. Attacks
 * typed in by hand carry no formula and are left alone.
 */
export function settle(before, next, klass, lib = {}) {
  const old = numbers(before, klass), now = numbers(next, klass), oldLevel = Number(before.klass.level) || 1, level = Number(next.klass.level) || 1;
  if (next.defense?.automatic) next.ac = now.ac;
  next.speed = (Number(next.speed) || 30) + now.speed - old.speed;
  if (now.initiative !== old.initiative) next.initiativeBonus = (Number(next.initiativeBonus) || 0) + now.initiative - old.initiative;
  next.hp = { ...next.hp, max: (Number(next.hp?.max) || 0) + now.hp - old.hp, current: (Number(next.hp?.current) || 0) + now.hp - old.hp };
  for (const attack of next.attacks || []) {
    if (!ABILITIES.includes(attack.ability) || !attack.baseDamage) continue;
    const item = attack.name === UNARMED.name ? UNARMED : gearItem(attack.name, lib.equipment || []);
    const was = item && weaponAttack(item, before.abilities, armed(before, klass), oldLevel, before.features), is = item && weaponAttack(item, next.abilities, armed(next, klass), level, next.features);
    if (was && was.bonus === attack.bonus && was.damage === attack.damage) { const { name, notes, ...rest } = is; Object.assign(attack, rest); continue; }
    const auto = (d, n) => mod(d.abilities[attack.ability]) + (attack.proficient ? profBonus(n) : 0) + (attack.ranged && has(d, 'archery') ? 2 : 0);
    attack.bonus = Number(attack.bonus) + auto(next, level) - auto(before, oldLevel);
    if (attack.monkWeapon && is?.baseDamage) attack.baseDamage = is.baseDamage;
    const more = mod(next.abilities[attack.ability]) + (Number(attack.plus) || 0);
    attack.damage = attack.baseDamage.replace(/^(\d+d\d+)/i, `$1${more ? fmtMod(more) : ''}`);
  }
  const sc = next.spellcasting;
  if (sc && ABILITIES.includes(sc.ability)) {
    const auto = (d, n) => profBonus(n) + mod(d.abilities[sc.ability]), more = auto(next, level) - auto(before, oldLevel);
    if (Number.isFinite(sc.dc)) sc.dc += more;
    if (Number.isFinite(sc.attackBonus)) sc.attackBonus += more;
  }
  return next;
}

/** Full details of every spell a sheet names, for printing. */
export function spellRows(d, lib) {
  const sc = d.spellcasting || {}, names = unique([...(sc.cantrips || []), ...(sc.prepared || []), ...(sc.spellbook || []), ...(sc.alwaysPrepared || []), ...(d.innateSpells || []).map((s) => s.name)]);
  return names.map((n) => (lib.spells || []).find((s) => s.name === n) || (d.spellDetails || []).find((s) => s.name === n)).filter(Boolean).map((s) => ({ ...s }));
}

/** Changes a sheet's recorded choices: takes the old effects back and puts the new ones on (mutated). */
export function changePicks(sheet, now, next, lib) {
  const before = structuredClone(sheet), after = effectsOf(next, lib);
  applyEffects(sheet, effectsOf(now, lib), after, next, lib);
  if (sheet.spellcasting) sheet.spellcasting.alwaysPrepared = alwaysPrepared(next, lib, after);
  sheet.picks = next.picks;
  settle(before, sheet, next.klass, lib);
  sheet.spellDetails = spellRows(sheet, lib);
  return sheet;
}

// ---------- a new character ----------

/** Hit points at a level: the full die first, then the average or the dice rolled for each level. */
export function hitPoints(klass, level, con, rolls = null) {
  const die = Number(klass?.hitDie) || 8, average = Math.floor(die / 2) + 1, more = mod(con);
  return Array.from({ length: level }, (_, i) => (i === 0 ? die : Number(rolls?.[i - 1]) || average)).reduce((sum, n) => sum + Math.max(1, n + more), 0);
}

/** The feats a draft has besides fighting styles, as sheet rows. */
export function draftFeats(draft, lib) {
  return whoIs(draft).feats.map((f) => {
    const at = Number(f.slot.match(/^level (\d+)$/)?.[1]);
    if (at) return improvementRow(draft.improvements[at], draft.klass, at, lib.feats);
    return { name: featTitle(f.name), source: 'Origin feat', text: (lib.feats || []).find((x) => lower(x.name) === lower(featName(f.name)))?.text || '', slot: f.slot };
  }).filter(Boolean);
}

/** What an improvement at this level builds on: the scores, feats, training and spells from before it. */
export function beforeImprovement(draft, lib, level) {
  const earlier = { ...draft, level: level - 1 }, who = whoIs(earlier), { armor, weapons } = effectsOf(who, lib);
  return { abilities: abilitiesAt(draft, lib, level - 1), features: draftFeats(earlier, lib), caster: !!who.klass.spellcasting, klass: who.klass, species: draft.species, background: draft.background, picks: who.picks,
    proficiencies: { armor: [...(who.klass.armor || []), ...armor], weapons: [...(who.klass.weapons || []), ...weapons] } };
}

/** The finished entry for a draft: { name, fields, data, tags }. */
export function buildCharacter(draft, lib) {
  const c = draft.klass, who = whoIs(draft), { level, subclass } = who, casts = who.klass.spellcasting;
  who.abilities = abilitiesAt(draft, lib, level);
  who.picks = prunePicks(who, lib);
  const d = defaults(), effects = effectsOf(who, lib), asked = new Set(asksFor(who, lib).map((a) => a.key));
  d.species = { name: draft.species.name, size: effects.size || draft.species.size, speed: effects.speed || draft.species.speed };
  d.klass = { name: c.name, level, hitDie: c.hitDie, subclass: subclass?.name || '', plannedSubclass: draft.subclassPick || '', source: sourceLabel(c) };
  d.background = { name: draft.background.name, feat: featTitle(draft.background.feat || draft.originFeat) };
  d.abilities = who.abilities; d.abilityMethod = draft.abilityMethod; d.saves = [...c.saves];
  d.skills = who.trained.map((key) => ({ key, prof: 'prof' }));
  d.languages = unique(['Common', ...who.languages.filter(Boolean)]);
  // A tool to choose is a choice when the Library can list it, else a note to choose one.
  const tools = String(draft.background.tool || '').split(',').map((s) => s.trim()).filter((s) => s && !(asked.has('background tool') && /^(?:any|choose)/.test(s)));
  d.proficiencies = { armor: [...(c.armor || [])], weapons: [...(c.weapons || [])], tools: unique(tools.map((t) => (/^(?:any|choose)/.test(t) ? trainingName(t) : titleCase(t)))) };
  const increases = improvementLevels(c, level).filter((row) => draft.improvements?.[row.level]?.improvement === 'asi').map((row) => improvementRow(draft.improvements[row.level], c, row.level, lib.feats));
  d.features = [...[...(draft.species.traits || []).map((t) => [t, draft.species]), ...(draft.background.features || []).map((f) => [f, draft.background])].map(([f, from]) => ({ name: f.name, source: from.name, text: f.text || '' })),
    ...[...gainedFeatures(c, 0, level), ...gainedFeatures(subclass, 0, level), ...increases].sort((a, b) => levelOf(a) - levelOf(b)), ...draftFeats(draft, lib)];
  for (const [name, note] of Object.entries(draft.featureChoices || {})) if (String(note).trim()) d.features.push({ name, source: 'Character choice', text: String(note).trim() });
  applyEffects(d, null, effects, who, lib);
  d.picks = who.picks;

  const gear = parseEquipment(draft.equipmentText, lib.equipment), manual = draft.acOverride != null && draft.acOverride !== '';
  d.equipment = gear.items; d.coins.gp = Number(draft.gold ?? gear.gp);
  const armor = d.equipment.find((e) => e.name === draft.armor), shield = draft.shield ? d.equipment.find((e) => /shield/i.test(e.kind || e.category || e.name)) : null;
  d.defense = { armor: armor ? { name: armor.name, ac: armor.ac, kind: armor.kind || armor.category, ...(armor.base ? { base: armor.base } : {}), ...(armor.strength ? { strength: Number(armor.strength) } : {}), ...(armor.stealth ? { stealth: true } : {}) } : null,
    shield: draft.shield ? Number(shield?.ac) || true : false, automatic: !manual };
  const n = numbers(d, c);
  d.ac = manual ? Number(draft.acOverride) : n.ac; d.speed = n.speed; d.initiativeBonus = n.initiative;
  d.hp.max = d.hp.current = hitPoints(c, level, d.abilities.con, draft.hpMethod === 'rolled' ? draft.hpRolls : null) + n.hp;
  d.attacks = attacksFor(d, c, effects.mastered);
  if (casts) {
    const counts = spellCounts(who), { ability } = casts, bonus = profBonus(level) + mod(d.abilities[ability]);
    d.spellcasting = { ability, dc: 8 + bonus, attackBonus: bonus, slots: Object.fromEntries(Object.entries(counts.slots || {}).map(([l, max]) => [l, { max, used: 0 }])),
      cantrips: [...(draft.cantrips || [])], prepared: [...(draft.spells || [])], alwaysPrepared: alwaysPrepared(who, lib, effects),
      ...(c.name === 'Wizard' ? { spellbook: unique([...(draft.spellbook || []), ...effects.book]) } : {}) };
  }
  d.spellDetails = spellRows(d, lib);
  d.personality = { ...d.personality, ...(draft.personality || {}) };
  d.alignment = draft.alignment || ''; d.notes = draft.notes || '';
  // version 3: every choice this character made is in `picks`
  d.creation = { version: 3, sources: unique([draft.species, c, draft.background].map(sourceLabel)), baseAbilities: { ...draft.abilities }, backgroundBonus: structuredClone(draft.bgBonus), ...(draft.replaced ? { replaced: true } : {}) };
  const role = draft.role || 'PC';
  return { name: draft.name.trim(), fields: { Role: role, Species: d.species.name, Status: 'Alive' }, data: d, tags: [lower(c.name), lower(role)] };
}

// ---------- starting equipment ----------

// "Gaming Set (same as above)", "a musical instrument (one of your choice)": gear that is the tool somebody chose
const TOOL = "(?:artisan.s tools|gaming set|musical instrument)", TOOL_LINE = new RegExp(`(^|, (?:and )?)((?:any one )?${TOOL}(?: or (?:a )?${TOOL})?)(?: \\((?:same as above|one of your choice|any|matching your chosen proficiency)\\)| of your choice| (?:with which )?you are proficient(?: with)?| chosen for the tool proficiency above)?(?=,|$)`, 'gi');
const kindOfTool = (name) => (/(?:tools|supplies|utensils)$/i.test(name) ? /artisan/i : /dice|chess|cards|ante/i.test(name) ? /gaming/i : /instrument/i);

/** The options each source offers: [['Class', [{ key, text }]], ['Background', [...]]], with the tools the draft chose filled in. */
export function gearOptions(draft) {
  const named = (text, tools = []) => text.replace(TOOL_LINE, (all, before, what) => { const tool = tools.find((t) => kindOfTool(t).test(what)); return tool ? before + tool : all; });
  return [['Class', draft.klass?.startingEquipment, 'class tools'], ['Background', draft.background?.equipment, 'background tool']]
    .map(([key, text, ask]) => [key, equipmentChoices(text).map((o) => ({ ...o, text: named(o.text, draft.picks?.[ask]) }))]).filter(([, options]) => options.length);
}

/** The inventory text for the options a draft chose (the first one unless it says otherwise). */
export const startingGear = (draft) => gearOptions(draft).map(([key, options]) => (options.find((o) => o.key === draft.gearPicks?.[key]) || options[0]).text).join('\n');

/** What a new character above level 1 has besides the usual equipment: { gp, dice, items: { rarity: count } }, or null. */
export const higherLevelGear = (level) => STARTING.find((row) => level >= row.from && level <= row.to) || null;
