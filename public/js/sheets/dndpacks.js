// Imported 5e.tools packs as rows for the D&D creator: classes, subclasses,
// species, backgrounds, feats, spells, gear and class options, in the shape the
// bundled SRD rows have. Pure: loadCreatorData() (dnd2024.js) reads the packs,
// and nothing here is written back into them.
//
// One name is one row. The bundled SRD wins, then the current rules over the
// books from before them, then the newest import. A row that was printed again
// under another name stays, marked `_replaced`, and isAvailable() leaves it out
// until the table asks for older books. The same goes for what the free rules
// have under a name of their own, like their Tiny Hut.

import { ABILITIES, ABILITY_NAMES, SKILLS, lower, unique, titleCase, canonSkill, classSkills } from './dndrules.js';
import { clean5eTags, packText, normalizeSpell, normalizeItem } from '../importers.js';

const SKILL_NAMES = SKILLS.map(([name]) => name);
const SIZES = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan', V: 'Small or Medium' };
const FEATS = { O: 'Origin', G: 'General', FS: 'Fighting Style', EB: 'Epic Boon', D: 'Dragonmark', DG: 'Dark Gift' };
const TOOL_KINDS = { any: 'anyTool', 'gaming set': 'anyGamingSet', 'musical instrument': 'anyMusicalInstrument', "artisan's tools": 'anyArtisansTool' };
// Books for the 2014 rules, for rows that don't say which rules they are for.
const OLDER = new Set('AAG AI BAM BGDIA BGG BMT COS DMG DSOTDQ EEPC EGW ERLW FTD GGR GOS IDROTF LLK LR MM MOT MPMM MTF OGA PHB PSA PSD PSI PSK PSX PSZ SATO SCAG SCC TCE TOA TTP VGM VRGR WBTW XGE'.split(' '));

// ---------- one row for one name ----------

/** 0 for the current rules, 1 for older books, 2 for what was printed again since. */
const age = (raw) => (raw.reprintedAs ? 2 : (raw.edition ? raw.edition === 'classic' : OLDER.has(String(raw.source).toUpperCase())) ? 1 : 0);
/** Every pack's rows of one kind, the current rules first. */
const rowsOf = (packs, kind) => packs.flatMap(({ name, data }) => (data?.[kind] || []).filter((raw) => raw?.name).map((raw) => ({ raw, data, pack: name }))).sort((a, b) => age(a.raw) - age(b.raw));
const newNames = (raw) => [raw.reprintedAs || []].flat().map((x) => String(x?.uid || x).split('|')[0]);
/** What the free rules call a row, where that is another name. */
const freeNames = (raw) => [raw.srd52, raw.srd].filter((name) => typeof name === 'string');

/** Adds the rows whose name is still free. `newest(name)` finds what a book calls the newer version; what can't be read goes into `lost`. */
function addRows(list, rows, make, lost, newest = (name) => list.find((x) => lower(x.name) === lower(name))) {
  const taken = new Set(list.map((x) => lower(x.name))), added = [];
  for (const { raw, data, pack } of rows) {
    const name = clean5eTags(raw.name).trim();
    if (taken.has(lower(name))) continue;
    let row = null;
    // One bad row never keeps the rest of a pack out.
    try { row = make({ ...raw, name }, data); } catch (err) { console.warn(`${name} (${pack})`, err); lost.push(name); }
    if (!row) continue;
    taken.add(lower(name));
    list.push(Object.assign(row, { _pack: pack, _source: raw.source || '' }));
    added.push([row, raw]);
  }
  for (const [row, raw] of added) {
    const free = freeNames(raw).map((name) => list.find((x) => !x._pack && lower(x.name) === lower(name))).find(Boolean), now = newNames(raw).map(newest).find((x) => x && x !== row) || free;
    if (now) row._replaced = now.name;
    if (free) free.aka = row.name;
  }
}

// ---------- what a row gives ----------

const namesIn = (v) => (typeof v === 'string' ? [titleCase(v.split(/[|#]/)[0])] : v && typeof v === 'object' ? Object.values(v).flatMap(namesIn) : []);
/** Spell lists beside one another are alternatives; one without a name is called after its spells. */
const spellLists = (rows) => (rows?.length > 1 && !rows.every((r) => r.name) ? rows.map((r) => ({ ...r, name: r.name || namesIn([r.known, r.innate, r.prepared]).join(', ') })) : rows);

const LIMIT = /(?:can.t (?:cast|use|do so)\b[^.]*\buntil|\bregain\b[^.]*\b(?:when|after)) you finish (?:a )?(short or )?long rest/;
/**
 * How often a listed spell is free, where a pack leaves that to the text of the
 * trait that names it: "you can’t do so again until you finish a long rest" is
 * once, "you always have the spell prepared" is prepared. Without either, an
 * `innate` spell is free at will. `texts` holds the traits. `own` is for lists
 * of known spells that belong to no class.
 */
function freeUses(rows, texts, own = false) {
  const all = texts.map(lower);
  const told = (s) => {
    const name = typeof s === 'string' ? lower(s.split(/[|#]/)[0]) : '', text = (name && all.find((t) => t.includes(name))) || '', limit = text.match(LIMIT);
    if (limit && !text.split('.').some((line) => line.includes(name) && line.includes('unlimited'))) return limit[1] ? 'rest' : 'daily';
    return text.includes(`always have the ${name} spell prepared`) && !/without \w+ing a spell slot|at will/.test(text) ? 'prepared' : 'will';
  };
  return rows?.map((row) => {
    const known = { ...row.known }, prepared = { ...row.prepared }, innate = { ...row.innate }, isList = (v) => v === undefined || Array.isArray(v);
    const free = (at, how, s) => { const was = innate[at] || {}; innate[at] = { ...was, [how]: how === 'will' ? [...(was.will || []), s] : { ...was[how], 1: [...(was[how]?.[1] || []), s] } }; };
    for (const [at, list] of Object.entries(innate).filter(([, v]) => Array.isArray(v))) {
      innate[at] = {};
      for (const s of list) { const how = told(s); if (how === 'prepared' && isList(prepared[at])) prepared[at] = [...(prepared[at] || []), s]; else free(at, how === 'prepared' ? 'will' : how, s); }
    }
    if (own) for (const [at, list] of Object.entries(known).filter(([, v]) => Array.isArray(v))) {
      const once = list.filter((s) => typeof s === 'string' && !/#c/.test(s) && /daily|rest/.test(told(s)));
      known[at] = list.filter((s) => !once.includes(s));
      for (const s of once) free(at, told(s), s);
    }
    return { ...row, known, prepared, innate };
  });
}

const toolKind = (name) => TOOL_KINDS[lower(name)] || clean5eTags(name);
/** Tools as the bundled rows write them ("disguise kit, anyGamingSet"), and lists to choose from. */
function toolsGiven(rows) {
  rows ||= [];
  if (rows.length > 1) return { tool: '', toolChoices: [{ count: Math.max(...rows.map((r) => Object.keys(r).length)), from: unique(rows.flatMap((r) => Object.keys(r)).map(toolKind)) }] };
  const { choose, ...given } = rows[0] || {};
  return { tool: Object.entries(given).flatMap(([name, n]) => Array(/^any/.test(toolKind(name)) ? Number(n) || 1 : 1).fill(toolKind(name))).join(', '),
    toolChoices: choose ? [{ count: choose.count || 1, from: choose.from.map(toolKind) }] : [] };
}
const plainKeys = (rows) => unique((rows || []).flatMap((r) => Object.keys(r).filter((k) => r[k] === true)));

/** Training and spells, the same for a species, a background and a feat. */
const given = (raw) => ({
  skills: plainKeys(raw.skillProficiencies).map(canonSkill),
  skillChoices: (raw.skillProficiencies || []).flatMap((s) => (s.choose ? [{ count: s.choose.count || 1, from: s.choose.from.map(canonSkill) }] : s.any ? [{ count: s.any, from: SKILL_NAMES }] : [])),
  ...toolsGiven(raw.toolProficiencies), additionalSpells: spellLists(freeUses(raw.additionalSpells, (raw.entries || []).map((e) => packText([e])), true)),
});

// ---------- features ----------

const KITS = ['Disguise Kit', 'Forgery Kit', 'Herbalism Kit', "Navigator's Tools", "Poisoner's Kit", "Thieves' Tools"];
const HOW_MANY = { one: 1, two: 2, three: 3 };
const LEAD = /^(?:also )?(?:at \d+\w+ level|when (?:you|the \w+) (?:choose|adopt|select|join)s? [^,]+), /i;
const TRAINS = /^(?:you (?:also )?gain|he or she gains|your \S+ also causes you to gain) (?:training|proficiency)\b|\bproficiency with them\.$/i;

/**
 * What a subclass feature says it trains, as nothing but its text does: "You
 * gain proficiency with Martial weapons and training with Medium armor". Plain
 * sentences only; "if you already have it" is for the table to settle.
 * `known` is { tools, weapons, skills }: the names to look for, and the skills of the class.
 */
function training(text, known) {
  const gives = { armor: [], weapons: [], tools: [], skills: [], saves: [], languages: [] }, skillChoices = [], toolChoices = [];
  const expert = /proficiency bonus is doubled for any (?:ability )?check|you have expertise in/i.test(text);
  for (const line of String(text).split(/(?<=\.)\s+|\n/)) {
    const s = lower(line.replace(LEAD, '').replace(/,? or if you .*$/i, '')), named = (list) => list.filter((n) => s.includes(lower(n))), skills = named(SKILL_NAMES);
    const [, language, other] = s.match(/learn to speak, read, and write (\w+)( or)?/) || [], [, count, listed] = s.match(/\b(one|two|three) (?:of (?:the following|these) )?skills? of your choice|choose (one|two|three) of the following skills/) || [];
    if (language && !other) gives.languages.push(titleCase(language));
    if (!TRAINS.test(line.replace(LEAD, '')) && !listed) continue;
    const pick = HOW_MANY[count || listed];
    if (pick) skillChoices.push({ count: pick, from: /skills available to/.test(s) ? unique([...skills, ...known.skills]) : skills.length ? skills : SKILL_NAMES, expert });
    else if (skills.length && /your choice/.test(s)) skillChoices.push({ count: 1, from: skills, expert });
    else gives.skills.push(...skills);
    const any = [[/artisan.s tools of your choice/, 'anyArtisansTool'], [/gaming sets? of your choice/, 'anyGamingSet'], [/musical instruments? of your choice/, 'anyMusicalInstrument']].filter(([words]) => words.test(s)).map(([, kind]) => kind), tools = named(known.tools);
    if (any.length) toolChoices.push({ count: 1, from: any });
    if (tools.length && /your choice of/.test(s)) toolChoices.push({ count: 1, from: tools }); else gives.tools.push(...tools);
    for (const [, list] of s.matchAll(/((?:light|medium|heavy|all)(?:(?:, | and |, and )(?:light|medium|heavy))*) armor/g)) gives.armor.push(...(list === 'all' ? ['light', 'medium', 'heavy'] : list.match(/light|medium|heavy/g)));
    if (/\bshields?\b/.test(s)) gives.armor.push('shield');
    const some = s.match(/(?:melee martial|martial melee|martial ranged) weapons(?: that don.t have [^.,;]+)?/)?.[0];
    if (some || /\bmartial weapons\b/.test(s)) gives.weapons.push(some || 'martial');
    gives.weapons.push(...known.weapons.filter((n) => new RegExp(`\\bthe ${n}\\b`).test(s)).map(titleCase));
    gives.saves.push(...ABILITIES.filter((a) => s.includes(`${lower(ABILITY_NAMES[a])} saving throws`)));
  }
  if (expert) gives.expert = gives.skills;
  const full = Object.fromEntries(Object.entries(gives).filter(([, list]) => list.length));
  return { ...(Object.keys(full).length ? { gives: full } : {}), ...(skillChoices.length ? { skillChoices } : {}), ...(toolChoices.length ? { toolChoices } : {}) };
}

const optionBlock = (entries) => {
  for (const e of entries || []) { const found = e?.type === 'options' && e.count ? e : optionBlock(e?.entries); if (found) return found; }
  return null;
};

/** Features of a class or subclass. What one of them lets you choose from becomes its `options`; packs list those as features of their own. */
function featureRows(rows, known) {
  const find = (ref) => { const part = String(ref).split('|'), level = Number(part.length > 5 ? part[5] : part[3]); return rows.find((f) => lower(f.name) === lower(part[0]) && Number(f.level) === level); };
  const offered = new Set(), plain = (f) => { const text = packText(f.entries); return { level: Number(f.level), name: clean5eTags(f.name), text, ...(known ? training(text, known) : {}) }; };
  const out = rows.map((f) => {
    const block = optionBlock(f.entries), from = (block?.entries || []).map((e) => find(e.subclassFeature || e.classFeature)).filter(Boolean);
    if (from.length < 2) return [f, plain(f)];
    for (const o of from) offered.add(o);
    return [f, { ...plain(f), pick: block.count, options: from.map((o) => { const { name, text } = plain(o); return { name, text }; }) }];
  });
  return out.filter(([f]) => !offered.has(f)).map(([, row]) => row);
}

const trained = (list) => (list || []).map((x) => clean5eTags(typeof x === 'string' ? x : x?.full || (x?.optional ? '' : x?.proficiency) || '').replace(/^shields$/i, 'shield')).filter(Boolean);
/** Older classes choose their gear line by line, "(a) a mace or (b) a warhammer": the first of each. */
const firstOffer = (line) => clean5eTags(line).replace(/\(a\)\s*(.+?),?\s*(?:or\s+)?\(b\).*$/i, '$1');

function classRow(raw, data) {
  // A sidekick grows with a class table, but nobody plays one.
  if (!raw.hd && /sidekick$/i.test(raw.name)) return null;
  const start = raw.startingProficiencies || {}, offer = start.skills?.[0] || {}, from = (offer.choose?.from || []).map(canonSkill).filter((n) => SKILL_NAMES.includes(n));
  const announced = new Set((raw.classFeatures || []).filter((f) => f?.gainSubclassFeature).map((f) => { const part = f.classFeature.split('|'); return `${lower(part[0])}|${part[3]}`; }));
  const own = (data.classFeature || []).filter((f) => lower(f.className) === lower(raw.name) && (!f.classSource || !raw.source || f.classSource === raw.source) && !announced.has(`${lower(f.name)}|${f.level}`));
  const primary = unique((raw.primaryAbility || []).flatMap((a) => (typeof a === 'string' ? [a] : Object.keys(a)))).filter((a) => ABILITIES.includes(a)), gear = raw.startingEquipment || {};
  return {
    name: raw.name, hitDie: Number(raw.hd?.faces || 8), saves: (raw.proficiency || []).filter((a) => ABILITIES.includes(a)),
    armor: trained(start.armor), weapons: trained(start.weapons), tools: trained(start.tools),
    skills: { choose: offer.any || offer.choose?.count || 2, from: from.length ? from : SKILL_NAMES },
    primaryAbility: primary.length || !raw.spellcastingAbility ? primary : [raw.spellcastingAbility], progression: raw,
    startingEquipment: gear.entries ? packText(gear.entries) : (gear.default || []).map((line) => inventory(firstOffer(line))).join('\n'),
    spellcasting: raw.spellcastingAbility ? { ability: raw.spellcastingAbility, progression: raw.casterProgression || 'full' } : null,
    features: featureRows(own), subclass: null, subclasses: [],
  };
}

function subclassRow(raw, data, known) {
  const own = (data.subclassFeature || []).filter((f) => lower(f.className) === lower(raw.className) && [lower(raw.shortName), lower(raw.name)].includes(lower(f.subclassShortName || f.subclassName))
    && (!f.subclassSource || !raw.source || f.subclassSource === raw.source));
  const { spellcastingAbility: ability, casterProgression, cantripProgression, preparedSpellsProgression, spellsKnownProgression } = raw;
  const casts = ability && casterProgression && (preparedSpellsProgression || spellsKnownProgression) && raw.subclassTableGroups?.some((t) => t.rowsSpellProgression);
  return {
    name: raw.name, shortName: raw.shortName || raw.name, features: featureRows(own, known), additionalSpells: spellLists(freeUses(raw.additionalSpells, own.map((f) => packText(f.entries)))), optionalfeatureProgression: raw.optionalfeatureProgression, ability,
    // An Eldritch Knight brings the slots and spells its class doesn't have. Without its table the text has to do.
    ...(casts ? { spellcasting: { ability, progression: casterProgression },
      progression: { casterProgression, cantripProgression, preparedSpellsProgression, spellsKnownProgression, classTableGroups: raw.subclassTableGroups } } : {}),
  };
}

// ---------- species, backgrounds and feats ----------

/** Lines of older species that the sheet has its own places for. */
const covered = (e) => /^(?:age|alignment|size)$/i.test(e.name) || (/^speed$/i.test(e.name) && !/fly|swim|climb|burrow/i.test(packText(e.entries)));

function speciesRow(raw) {
  // The rules' own examples of monsters as characters aren't for players.
  if (raw.source === 'DMG' || raw.traitTags?.includes('NPC Race')) return null;
  return {
    name: raw.name, size: unique((Array.isArray(raw.size) ? raw.size : ['M']).map((s) => SIZES[s] || s)).join(' or '),
    speed: typeof raw.speed === 'number' ? raw.speed : raw.speed?.walk || 30, darkvision: raw.darkvision || 0,
    traits: (raw.entries || []).filter((e) => e?.name && !covered(e)).map((e) => ({ name: clean5eTags(e.name), text: packText(e.entries) })), ...given(raw),
  };
}

const COUNTS = { two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 };
/** "a set of common clothes" as an inventory line: "Common clothes". */
const thing = (text) => {
  const plain = text.trim().replace(/^(?:and|or)\s+/i, '').replace(/^(?:an?|one|the|your)\s+/i, '').replace(/^(?:set|pair) of\s+/i, '').replace(/^(?:two|three|four|five|six|ten)\b/i, (n) => COUNTS[lower(n)]);
  return plain ? plain[0].toUpperCase() + plain.slice(1) : '';
};

/** Older backgrounds list their gear in a sentence, "a holy symbol, … and a belt pouch containing 15 gp": as an inventory with the money apart. */
export function inventory(text) {
  if (/\([A-Z]\)/.test(text)) return text;
  return text.split(/\.(?:\s|$)/)[0].split(/,(?![^()]*\))|;/).flatMap((part) => {
    const [, what, amount, coin, more] = part.match(/^(.*?)\s*\b(?:containing|with|holding)\s+(?:[^\d(]*\()?(\d+) ([cgsp]p|ep)\b\)?(.*)$/i) || [null, part];
    return [...what.split(/ and (?=an? |\d)/i), ...(amount ? [`${amount} ${coin.toUpperCase()}`] : []), (more || '').match(/^\s*and\s+(.+)$/i)?.[1] || ''].map(thing);
  }).filter(Boolean).join(', ');
}
const writtenGear = (v) => {
  if (Array.isArray(v)) return v.map(writtenGear).find(Boolean) || '';
  if (!v || typeof v !== 'object') return '';
  return /^(?:starting )?equipment:?$/i.test(clean5eTags(v.name || '').trim()) ? packText(v.entries ?? v.entry ?? v.items) : writtenGear(v.items || v.entries);
};

function backgroundRow(raw, feats) {
  const titled = (key) => { const [name, part] = key.split('|')[0].split(';').map((s) => s.trim()); return `${feats.find((f) => lower(f.name) === lower(name))?.name || titleCase(name)}${part ? `; ${titleCase(part)}` : ''}`; };
  const offers = (raw.feats || []).flatMap((row) => Object.entries(row)), names = offers.filter(([, v]) => v === true).map(([key]) => titled(key));
  const categories = offers.flatMap(([key, v]) => (key === 'anyFromCategory' ? v.category.map((c) => FEATS[c] || c) : key === 'any' ? ['Origin'] : [])), one = names.length === 1 && !categories.length;
  const features = (raw.entries || []).filter((e) => e?.data?.isFeature || /^feature:/i.test(e?.name || '')).map((e) => ({ name: clean5eTags(e.name).replace(/^feature:\s*/i, ''), text: packText(e.entries) }));
  return {
    // 2014 backgrounds raise no abilities; the creator then offers all six.
    name: raw.name, abilities: unique((raw.ability || []).flatMap((a) => a.choose?.weighted?.from || a.choose?.from || Object.keys(a))).filter((a) => ABILITIES.includes(a)),
    ...given(raw), feat: one ? names[0] : '', ...(!one && offers.length ? { featChoices: { names, categories } } : {}),
    equipment: inventory(writtenGear(raw.entries)), features,
    text: [packText((raw.entries || []).filter((e) => !e?.name)), ...features.map((f) => `${f.name}. ${f.text}`)].filter(Boolean).join('\n\n'),
  };
}

function featRow(raw) {
  // "FS:P" and "FS:R" stand in for a fighting style; the Paladin and the Ranger ask for those themselves.
  if (/^FS:/.test(raw.category || '')) return null;
  const chosen = (rows) => (rows || []).flatMap((r) => r.choose?.from || []);
  return {
    name: raw.name, category: FEATS[raw.category] || String(raw.category || 'General'), text: packText(raw.entries), prerequisite: Array.isArray(raw.prerequisite) ? raw.prerequisite : undefined, ability: raw.ability, repeatable: raw.repeatable, ...given(raw),
    armor: plainKeys(raw.armorProficiencies), weapons: plainKeys(raw.weaponProficiencies).filter((w) => w !== 'improvised'), saveChoices: chosen(raw.savingThrowProficiencies).filter((a) => ABILITIES.includes(a)),
    expert: plainKeys(raw.expertise).map(canonSkill), expertChoices: (raw.expertise || []).reduce((n, r) => n + (r.anyProficientSkill || 0), 0),
  };
}

/** Requirements that name a kind of feat ("a Dragonmark feat", "no other Dragonmark feat"), as the names of those feats. */
function namePrerequisites(feats) {
  const ofKind = (codes) => feats.filter((f) => codes.some((c) => (FEATS[c] || c) === f.category)).map((f) => f.name);
  for (const f of feats) if (f.prerequisite?.some((p) => p.featCategory || p.exclusiveFeatCategory)) f.prerequisite = f.prerequisite.map(({ featCategory, exclusiveFeatCategory, ...p }) => ({ ...p,
    ...(featCategory ? { feat: [...(p.feat || []), ...ofKind(featCategory)] } : {}), ...(exclusiveFeatCategory ? { without: ofKind(exclusiveFeatCategory) } : {}) }));
}

/** A maneuver, rune or infusion: { name, types, level, text }. */
const optionRow = (raw) => ({ name: raw.name, types: raw.featureType || [], level: Math.max(0, ...(raw.prerequisite || []).map((p) => Number(p.level?.level || p.level) || 0)), text: packText(raw.entries) });

// ---------- all of it ----------

/** Downloads made before packs kept all that is read here (format 2), unless a newer one has the same books and kinds of rows. */
export function oldDownloads(metas) {
  const isOld = (m) => m.download && !(m.format >= 2), books = (m) => (m.download.sources || []).map(lower);
  const covers = (now, was) => (was.kinds || []).every((k) => now.kinds?.includes(k)) && (!books(now).length || (books(was).length > 0 && books(was).every((b) => books(now).includes(b))));
  return metas.filter((m) => isOld(m) && !metas.some((n) => n.download && !isOld(n) && covers(n, m)));
}

/** Adds everything creation-shaped in `packs` ([{ name, data }], the newest import first) to the creator's library (changed). */
export function addPacks(lib, packs) {
  // Lists give a spell the name its book has for it. Where the free rules have the spell, theirs counts.
  const free = new Set(lib.spells.map((s) => lower(s.name))), called = new Map(rowsOf(packs, 'spell').flatMap(({ raw }) => freeNames(raw).filter((name) => free.has(lower(name))).map((name) => [lower(raw.name), name])));
  const inFree = (lists) => JSON.parse(JSON.stringify(lists).replace(/"([^"|#]+)(?=["|#])/g, (all, name) => (called.has(lower(name)) ? `"${called.get(lower(name))}` : all)));
  const rows = (kind) => rowsOf(packs, kind).map((x) => (x.raw.additionalSpells ? { ...x, raw: { ...x.raw, additionalSpells: inFree(x.raw.additionalSpells) } } : x));
  const lost = [], more = [], add = (list, kind, make) => addRows(list, rows(kind), make, lost);
  add(lib.classes, 'class', classRow);
  add(lib.species, 'race', speciesRow);
  add(lib.feats, 'feat', featRow);
  namePrerequisites(lib.feats);
  add(lib.backgrounds, 'background', (raw) => backgroundRow(raw, lib.feats));
  add(lib.spells, 'spell', normalizeSpell);
  add(lib.equipment, 'item', (raw) => ({ ...normalizeItem(raw), properties: raw.property || [], mastery: raw.mastery || [], weaponCategory: raw.weaponCategory || '' }));
  add(more, 'optionalfeature', optionRow);
  lib.options = { ...lib.options, more };
  // Books call a subclass by a short name, "Fiend"; the SRD's own are found by the words in theirs, "Fiend Patron".
  const subclasses = rows('subclass'), isCalled = (row, short) => (row.shortName ? lower(row.shortName) === lower(short) : ` ${lower(row.name)} `.includes(` ${lower(short)} `));
  const tools = unique([...KITS, ...Object.values(lib.options.tools || {}).flat()]), weapons = lib.equipment.filter((e) => e.damage && !e.rarity).map((e) => lower(e.name)).filter((n) => /^[a-z ]+$/.test(n));
  for (const klass of lib.classes) addRows(klass.subclasses, subclasses.filter(({ raw }) => lower(raw.className) === lower(klass.name)), (raw, data) => subclassRow(raw, data, { tools, weapons, skills: classSkills(klass) }), lost, (short) => klass.subclasses.find((row) => isCalled(row, short)));
  for (const kind of ['species', 'backgrounds']) lib[kind].sort((a, b) => a.name.localeCompare(b.name));
  if (lost.length) (lib.warnings ??= []).push(`Left out, because the pack’s entry couldn’t be read: ${lost.slice(0, 6).join(', ')}${lost.length > 6 ? ` and ${lost.length - 6} more` : ''}.`);
  return lib;
}
