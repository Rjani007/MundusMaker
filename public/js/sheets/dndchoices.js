// The choices a D&D character makes besides ability scores, class skills and
// prepared spells: lineage, divine order, weapon masteries, invocations, land
// and so on. asksFor() lists what a character of this level chooses and what
// each choice gives; applyEffects() puts the difference on a sheet. Pure: the
// creator, the level-up panel and the sheet editor all work from it.
//
// Picks are stored on the sheet as `picks`: { key: [names] }, always lists.
// What a pick adds carries `pick: key`, so changing a choice takes the old
// effect back and leaves everything else on the sheet alone.

import { ABILITIES, ABILITY_NAMES, SKILLS, LANGUAGES, lower, unique, titleCase, canonSkill, classSkills, isAvailable,
  spellProgression, classGrantedSpells, fixedSpells, availableSpells, classSpells, isTrained, isRanged, masteryOf, propertyWords } from './dndrules.js';

const SKILL_NAMES = SKILLS.map(([name]) => name);
const CASTING = ['int', 'wis', 'cha'];
const castingOptions = CASTING.map((a) => ({ name: ABILITY_NAMES[a] }));
const castingAbility = (picks, key) => CASTING.find((a) => ABILITY_NAMES[a] === picks[key]?.[0]) || '';

// 5etools' names for "a tool of your choice", with ours for the list and the choice
const ANY_TOOL = { anyArtisansTool: ['artisan', "Artisan's tools"], anyMusicalInstrument: ['instrument', 'Musical instrument'], anyGamingSet: ['gaming', 'Gaming set'], anyTool: ['', 'Tool'], choose: ['', 'Tool'] };
const toolsOf = (kind, lib) => (kind ? lib.options?.tools?.[kind] : Object.values(lib.options?.tools || {}).flat()) || [];

// Training that comes with a feature or an order.
const TRAINING = { protector: { armor: ['heavy'], weapons: ['martial'] }, warden: { armor: ['medium'], weapons: ['martial'] } };
const FEATURE_SAVES = { 'slippery mind': ['wis', 'cha'], 'disciplined survivor': ABILITIES };
const FEATURE_LANGUAGES = { "thieves' cant": "Thieves' Cant", druidic: 'Druidic' };
const MORE_LANGUAGES = { "thieves' cant": 1, 'deft explorer': 2 };
const EXTRA_CANTRIP = { 'divine order': 'Thaumaturge', 'primal order': 'Magician' };
const EXPERTISE = { Rogue: { 1: 2, 6: 4 }, Bard: { 2: 2, 9: 4 }, Ranger: { 2: 1, 9: 3 }, Wizard: { 2: 1 } };
const SCHOLAR = ['Arcana', 'History', 'Investigation', 'Medicine', 'Nature', 'Religion'];
const SCHOOLS = { a: 'abjuration', c: 'conjuration', d: 'divination', e: 'enchantment', v: 'evocation', i: 'illusion', n: 'necromancy', t: 'transmutation' };

const atLevel = (table, level) => Math.max(0, ...Object.entries(table || {}).filter(([at]) => Number(at) <= level).map(([, n]) => Number(n) || 0));
export const subclassNamed = (klass, name) => (klass?.subclasses || []).find((s) => lower(s.name) === lower(name)) || null;
/** From the user's own packs, whose features may ask for things nothing here knows about. */
export const isImported = (row) => !!row?._pack && row._pack !== 'SRD 5.2';
export const asksChoice = (f) => /choose|choice/i.test(f.text || '') && !/ability score improvement|subclass|expertise|scholar|spellcasting/i.test(f.name);
/** The feat behind "Magic Initiate; Cleric": its own name, and the part a background fixes. */
export const featName = (name) => String(name || '').split(/[;(]/)[0].trim();
const featDetail = (name) => String(name || '').match(/[;(]\s*([^)]+)/)?.[1]?.trim() || '';
/** "Magic Initiate; Cleric" as people write it: "Magic Initiate (Cleric)". */
export const featTitle = (name) => (featDetail(name) ? `${featName(name)} (${featDetail(name)})` : String(name || ''));

// ---------- whose choices ----------

/** The character a creation draft describes so far. */
export function whoIs(draft) {
  const level = Math.max(1, Math.min(20, Number(draft.level) || 1)), { klass, background, species } = draft;
  return {
    klass, species, background, level, picks: draft.picks || {}, excludedSources: draft.excludedSources,
    subclass: level >= 3 ? subclassNamed(klass, draft.subclassPick) : null,
    trained: unique([...(background?.skills || []), ...(draft.backgroundSkillPicks || []), ...(draft.skillPicks || [])].map(canonSkill)), experts: [],
    feats: [
      { slot: 'origin', name: background?.feat || draft.originFeat, from: background?.name },
      { slot: 'versatile', name: species?.name === 'Human' ? draft.humanFeat : '', from: 'Versatile' },
      ...Object.entries(draft.improvements || {}).filter(([at, i]) => Number(at) <= level && i?.improvement === 'feat')
        .map(([at, i]) => ({ slot: `level ${at}`, name: i.feat, from: `${klass?.name} ${at}` })),
    ].filter((f) => f.name),
    languages: draft.languages || [], cantrips: draft.cantrips || [], spellbook: draft.spellbook || [],
  };
}

/**
 * The character on a sheet. What its picks gave it isn't counted as its own
 * training. `older`: made before picks were kept, so a choice that isn't
 * recorded may still be on the sheet.
 */
export function whoOnSheet(data, klass, lib = {}) {
  const picks = data.picks || {}, picked = new Set(Object.entries(picks).filter(([key]) => key !== 'expertise').flatMap(([, names]) => names));
  const named = (rows, name) => (rows || []).find((r) => lower(r.name) === lower(name)) || null;
  return {
    klass, picks, level: Number(data.klass?.level) || 1, older: !(data.creation?.version >= 3), sheet: { level: Number(data.klass?.level) || 1, picks }, subclass: subclassNamed(klass, data.klass?.subclass),
    species: named(lib.species, data.species?.name), background: named(lib.backgrounds, data.background?.name),
    trained: (data.skills || []).map((s) => s.key).filter((n) => !picked.has(n)),
    experts: (data.skills || []).filter((s) => s.prof === 'expert' && !picks.expertise?.includes(s.key)).map((s) => s.key),
    feats: (data.features || []).filter((f) => f.slot).map((f) => ({ slot: f.slot, name: f.name, from: f.source })),
    languages: (data.languages || []).filter((l) => !picks.languages?.includes(l)),
    cantrips: data.spellcasting?.cantrips || [], spellbook: (data.spellcasting?.spellbook || []).filter((n) => !picks['subclass known']?.includes(n)),
  };
}

// ---------- what there is to choose ----------

/** The names picked for one question that it still offers. */
export const pickedFor = (ask, picks) => unique(picks?.[ask.key]).filter((n) => ask.options.some((o) => o.name === n && !o.off)).slice(0, ask.pick);

// "level=0;1|class=Wizard|school=V", the way packs write a choice of spells
function spellFilter(text) {
  const want = Object.fromEntries(String(text).split('|').map((part) => { const [key, values] = part.split('='); return [lower(key), (values || '').split(';').map(lower)]; }));
  return {
    levels: (want.level || []).map(Number),
    fits: (s) => (!want.class || (s.classes || []).some((c) => want.class.includes(lower(c))))
      && (!want.school || want.school.some((x) => (SCHOOLS[x] || x) === lower(s.school)))
      && (!/ritual/.test(want['components & miscellaneous'] || want.miscellaneous || '') || s.ritual),
  };
}

const dealsDamage = (s) => /\d+d\d+ (?:\w+ )?damage/i.test(s.text || '');
const attacks = (s) => /spell attack/i.test(s.text || '');

/**
 * Everything this character chooses at its level, earlier levels included:
 * { key, title, from, pick, options: [{ name, note?, text?, off? }], group,
 *   list?, spells?, swap?, skill?, give? }.
 * `group` is the creator's step, `list` a long list of short names, `spells`
 * the rows behind spell options, `swap` when it may be chosen again ("level",
 * "rest"), and give(names) what the picks add to a sheet.
 */
export function asksFor(who, lib = {}) {
  const { klass, level, species, background, subclass, picks } = who, asks = [];
  const ok = (row) => isAvailable(row, who), spells = (lib.spells || []).filter(ok), feats = (lib.feats || []).filter(ok);
  const add = (key, title, from, options, pick = 1, extra = {}) => {
    if (options.length && pick > 0 && !asks.some((a) => a.key === key)) asks.push({ key, title, from, options, pick, group: 'features', ...extra });
  };
  const chosen = (key) => { const ask = asks.find((a) => a.key === key); return ask ? pickedFor(ask, picks) : []; };
  const spellAsk = (key, title, from, rows, pick, extra) => add(key, title, from, rows.map((s) => ({ name: s.name })), pick, { group: 'spells', spells: rows, ...extra });
  const spellLevel = (name) => spells.find((s) => lower(s.name) === lower(name))?.level;
  const innate = (names, source, ability, uses) => names.map((s) => (typeof s === 'string' ? { name: s } : s))
    .map((s) => ({ name: s.name, level: spellLevel(s.name), ability, source, ...(s.uses || uses ? { uses: s.uses || uses } : {}) }));
  const known = (rows, names) => rows.map((o) => (names.includes(o.name) ? { ...o, off: 'You already have this' } : o));
  const features = [...(klass?.features || []).map((f) => ({ ...f, from: klass.name })), ...(subclass?.features || []).map((f) => ({ ...f, from: subclass.name }))]
    .filter((f) => Number(f.level) <= level);
  const has = (name) => features.find((f) => lower(f.name) === name);

  // species
  const sizes = String(species?.size || '').split(/\s+or\s+/i).filter(Boolean);
  if (sizes.length > 1) add('size', 'Size', species.name, sizes.map((name) => ({ name })), 1, { group: 'species', give: ([size]) => ({ size }) });
  if (species?.pick) {
    const { trait, options } = species.pick;
    add('lineage', trait, species.name, options, 1, { group: 'species', give([name]) {
      const o = options.find((x) => x.name === name), change = (base, title, text) => ({ name: title, replaces: base, source: species.name, text });
      return {
        speed: o.speed, features: [change(trait, `${trait}: ${name}`, o.text), ...(o.traits || []).map((t) => change(t.name, t.name, t.text))],
        innate: innate([...(o.cantrips || []), ...Object.entries(o.spells || {}).filter(([at]) => Number(at) <= level).flatMap(([, list]) => list)], `${species.name} · ${name}`, castingAbility(picks, 'lineage ability')),
      };
    } });
    if (species.pick.spells) add('lineage ability', `Spellcasting ability for ${trait}`, species.name, castingOptions, 1, { group: 'species' });
  }

  // tools
  const anyTools = String(background?.tool || '').split(',').map((s) => s.trim()).filter((s) => ANY_TOOL[s]);
  if (anyTools.length) add('background tool', anyTools.length === 1 ? ANY_TOOL[anyTools[0]][1] : 'Tools', background.name,
    anyTools.flatMap((t) => toolsOf(ANY_TOOL[t][0], lib)).map((name) => ({ name })), anyTools.length, { group: 'background', list: true, give: (tools) => ({ tools }) });
  const kits = klass?.progression?.startingProficiencies?.toolProficiencies || [], anyKits = kits.flatMap((k) => Object.entries(k).filter(([t]) => ANY_TOOL[t]));
  if (anyKits.length) add('class tools', anyKits.length === 1 ? `${ANY_TOOL[anyKits[0][0]][1]}${anyKits[0][1] > 1 ? 's' : ''}` : 'Tool or instrument', `${klass.name} 1`,
    known(anyKits.flatMap(([t]) => toolsOf(ANY_TOOL[t][0], lib)).map((name) => ({ name })), chosen('background tool')), Math.max(...anyKits.map(([, n]) => Number(n) || 1)), { list: true, give: (tools) => ({ tools }) });

  // features that name their options, like Divine Order and Hunter's Prey
  for (const f of features.filter((x) => x.options && x.pick)) add(lower(f.name), f.name, `${f.from} ${f.level}`, f.options, f.pick, {
    swap: /finish a (?:short|long)/i.test(f.text || '') ? 'rest' : '',
    give: ([name]) => ({ ...TRAINING[lower(name)], features: [{ name: `${f.name}: ${name}`, replaces: f.name, source: `${f.from} ${f.level}`, text: f.options.find((o) => o.name === name).text }] }),
  });
  if (has('elemental affinity') && !subclass?._source) {
    const f = has('elemental affinity');
    add('elemental affinity', f.name, `${f.from} ${f.level}`, ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison'].map((name) => ({ name })), 1,
      { give: ([name]) => ({ features: [{ name: `${f.name}: ${name}`, replaces: f.name, source: `${f.from} ${f.level}`, text: f.text }] }) });
  }

  // fighting styles
  const styles = feats.filter((f) => f.category === 'Fighting Style'), styleRows = features.filter((f) => /fighting style$/i.test(f.name));
  for (const f of styleRows) {
    const key = lower(f.name), others = unique([...styleRows.filter((x) => x !== f).flatMap((x) => picks[lower(x.name)] || []), ...who.feats.map((x) => x.name)]);
    const options = [...known(styles.map(({ name, text }) => ({ name, text })), others), ...(f.pick ? [] : f.options || [])];
    add(key, f.name, `${f.from} ${f.level}`, options, 1, { swap: klass.name === 'Fighter' ? 'level' : '',
      give: ([name]) => ({ features: [{ name, source: 'Fighting Style', text: options.find((o) => o.name === name).text }] }) });
    const list = { 'Blessed Warrior': ['Cleric', 'cha'], 'Druidic Warrior': ['Druid', 'wis'] }[chosen(key)[0]];
    if (list) spellAsk('warrior cantrips', `${chosen(key)[0]} · ${list[0]} cantrips`, `${f.from} ${f.level}`, availableSpells({ spells }, { name: list[0] }, 0), 2,
      { swap: 'level', give: (names) => ({ innate: innate(names, chosen(key)[0], list[1]) }) });
  }

  // weapon mastery
  const kinds = atLevel(klass?.progression?.itemMasteriesProgression, level);
  if (kinds) {
    const weapons = (lib.equipment || []).filter((e) => e.damage && !e.rarity && masteryOf(e).length && ok(e) && isTrained(e, klass.weapons) && (klass.name !== 'Barbarian' || !isRanged(e)));
    const rule = (e) => (lib.options?.masteries || []).find((m) => m.name === masteryOf(e)[0]);
    add('mastery', 'Weapon Mastery', `${klass.name} 1`, weapons.map((e) => ({ name: e.name, note: masteryOf(e)[0], text: [`${e.damage}${propertyWords(e).length ? ` · ${propertyWords(e).join(', ')}` : ''}`, rule(e) && `${rule(e).name}. ${rule(e).text}`].filter(Boolean).join('\n') })), kinds, {
      list: true, swap: 'rest', give(names) {
        const rows = names.map((n) => weapons.find((e) => e.name === n)), rules = unique(rows.map(rule).filter(Boolean));
        return { mastered: names, features: [{ name: 'Weapon Mastery', replaces: 'Weapon Mastery', source: `${klass.name} 1`,
          text: [`Your weapons: ${rows.map((e) => `${e.name} (${masteryOf(e)[0]})`).join(', ')}.`, ...rules.map((m) => `${m.name}. ${m.text}`)].join('\n\n') }] };
      },
    });
  }

  // skills
  const skillAsk = (key, title, from, names, pick, extra = {}) => {
    const mine = unique([...who.trained, ...asks.filter((a) => a.skill && a.key !== 'expertise').flatMap((a) => chosen(a.key))]);
    add(key, title, from, known(names.map((name) => ({ name })), mine), pick, { group: 'skills', list: true, skill: true, give: (picked) => ({ skills: picked.filter((n) => SKILL_NAMES.includes(n)), tools: picked.filter((n) => !SKILL_NAMES.includes(n)) }), ...extra });
  };
  if (species?.name === 'Human') skillAsk('species skill', 'Skillful', 'Human', SKILL_NAMES, 1);
  if (species?.name === 'Elf') skillAsk('species skill', 'Keen Senses', 'Elf', ['Insight', 'Perception', 'Survival'], 1);
  if (klass?.name === 'Barbarian' && has('primal knowledge')) skillAsk('primal knowledge', 'Primal Knowledge', 'Barbarian 3', classSkills(klass), 1);
  if (klass?.name === 'Bard' && has('bonus proficiencies')) skillAsk('bonus proficiencies', 'Bonus Proficiencies', `${subclass.name} 3`, SKILL_NAMES, 3);

  // class options from a table: Metamagic, then the subclass's spell list
  const optional = (name) => { const row = (klass?.progression?.optionalfeatureProgression || []).find((x) => x.name === name)?.progression; return Array.isArray(row) ? row[level - 1] || 0 : atLevel(row, level); };
  add('metamagic', 'Metamagic', 'Sorcerer', lib.options?.metamagic || [], optional('Metamagic'),
    { swap: 'level', give: (names) => ({ features: names.map((name) => ({ name, source: 'Metamagic', text: lib.options.metamagic.find((m) => m.name === name).text })) }) });
  const lists = subclass?.additionalSpells || [];
  if (lists.length > 1 && lists.every((l) => l.name)) {
    const row = features.find((f) => f.from === subclass.name && lower(f.name) === `${lower(subclass.name)} spells`);
    const byLevel = (l) => Object.entries(l.prepared || {}).filter(([, names]) => Array.isArray(names)).map(([at]) => [at, fixedSpells([{ prepared: { [at]: l.prepared[at] } }], 20)]);
    const text = (l) => byLevel(l).map(([at, names]) => `Level ${at}: ${names.join(', ')}`).join('\n');
    add('spell list', /^circle of the land$/i.test(subclass.name) ? 'Land' : `${subclass.name} spells`, subclass.name, lists.map((l) => ({ name: l.name, text: text(l) })), 1, {
      swap: /finish a long rest/i.test(row?.text || '') ? 'rest' : '',
      give: ([name]) => (row ? { features: [{ name: `${row.name}: ${name}`, replaces: row.name, source: `${subclass.name} ${row.level}`, text: `${/finish a long rest/i.test(row.text) ? 'You can choose another land whenever you finish a Long Rest.\n' : ''}${text(lists.find((l) => l.name === name))}` }] } : {}),
    });
  }

  // spells a subclass lets you choose
  for (const [kind, label] of [['prepared', 'spells'], ['known', 'extra spells']]) {
    const asked = lists.filter((l) => lists.length === 1 || !l.name).flatMap((l) => Object.entries(l[kind] || {})).filter(([at, names]) => /^\d+$/.test(at) && Number(at) <= level && Array.isArray(names))
      .flatMap(([at, names]) => names.filter((s) => s?.choose).map((s) => ({ at: Number(at), n: Number(s.count) || 1, ...spellFilter(typeof s.choose === 'string' ? s.choose : s.choose.fromFilter || '') })));
    if (!asked.length || !asked.some((a) => a.levels.length)) continue;
    const top = (n) => spellProgression(klass, n).maxLevel, book = klass.name === 'Wizard' && kind === 'known', first = asked[0];
    const highest = Math.max(...asked.map((a) => (Math.max(...a.levels) >= top(a.at) ? top(level) : Math.max(...a.levels))));
    const named = features.find((f) => f.from === subclass.name && f.level === first.at && /choice|choose/i.test(f.text || '') && /spell/i.test(f.text || ''));
    spellAsk(`subclass ${kind}`, named?.name || `${subclass.name} ${label}`, `${subclass.name} ${first.at}`,
      spells.filter((s) => s.level <= highest && (s.level ? !book || !who.spellbook.includes(s.name) : !book && asked.some((a) => a.levels.includes(0))) && asked.some((a) => a.fits(s))), asked.reduce((n, a) => n + a.n, 0),
      { swap: book ? '' : 'level', give: (names) => (book ? { book: names } : { prepared: names.filter((n) => spellLevel(n)), innate: innate(names.filter((n) => spellLevel(n) === 0), named?.name || subclass.name, klass.spellcasting?.ability || '') }) });
  }

  // Warlock: invocations and what they open, then Mystic Arcanum
  const invocations = optional('Eldritch Invocations');
  if (invocations && lib.options?.invocations) {
    const mine = spells.filter((s) => s.level === 0 && who.cantrips.includes(s.name) && (s.classes || []).includes('Warlock')), picked = (picks.invocations || []).map((n) => n.replace(/ \([^()]+\)$/, ''));
    const range = (s) => parseInt(s.range, 10) >= 10;
    const options = lib.options.invocations.filter((i) => i.level <= level).flatMap((i) => {
      const missing = i.needs.filter((n) => !picked.includes(n)), row = { ...i, off: missing.length ? `Needs ${missing.join(' and ')}` : '' };
      if (i.cantrip) {
        const fits = mine.filter((s) => (i.cantrip === 'attack' ? attacks(s) : dealsDamage(s)) && (i.name !== 'Eldritch Spear' || range(s)));
        return fits.length ? fits.map((s) => ({ ...row, name: `${i.name} (${s.name})` })) : [{ ...row, off: i.cantrip === 'attack' ? 'Needs a Warlock cantrip with an attack roll' : 'Needs a Warlock cantrip that deals damage' }];
      }
      if (i.name === 'Lessons of the First Ones') return feats.filter((f) => lower(f.category) === 'origin').map((f) => ({ ...row, name: `${i.name} (${f.name})`, feat: f }));
      return [row];
    });
    add('invocations', 'Eldritch Invocations', 'Warlock 1', options, invocations, { group: 'spells', swap: 'level', give(names) {
      const rows = names.map((n) => options.find((o) => o.name === n));
      return {
        features: rows.flatMap((o) => [{ name: o.name, source: 'Eldritch Invocation', text: o.text }, ...(o.feat ? [{ name: o.feat.name, source: 'Feat · Lessons of the First Ones', text: o.feat.text }] : [])]),
        innate: rows.flatMap((o) => innate(o.spells || [], o.name, 'cha')),
      };
    } });
    if (chosen('invocations').includes('Pact of the Tome')) {
      const others = [...who.cantrips];
      const fresh = (rows) => rows.filter((s) => !others.includes(s.name));
      spellAsk('tome cantrips', 'Pact of the Tome · cantrips', 'Pact of the Tome', fresh(spells.filter((s) => s.level === 0 && s.classes?.length)), 3, { swap: 'rest', give: (names) => ({ innate: innate(names, 'Pact of the Tome', 'cha') }) });
      spellAsk('tome rituals', 'Pact of the Tome · level 1 rituals', 'Pact of the Tome', spells.filter((s) => s.level === 1 && s.ritual && s.classes?.length), 2, { swap: 'rest', give: (names) => ({ innate: innate(names, 'Pact of the Tome', 'cha') }) });
    }
  }
  if (klass?.name === 'Warlock') for (const rank of [6, 7, 8, 9]) if (level >= rank * 2 - 1 && has('mystic arcanum')) spellAsk(`arcanum ${rank}`, `Mystic Arcanum · level ${rank} spell`, `Warlock ${rank * 2 - 1}`,
    availableSpells({ spells }, klass, rank).filter((s) => s.level === rank), 1, { swap: 'level', give: (names) => ({ innate: innate(names, 'Mystic Arcanum', 'cha', 1) }) });

  // Wizard capstones choose from the spellbook
  if (klass?.name === 'Wizard') {
    const book = spells.filter((s) => [...who.spellbook, ...chosen('subclass known')].includes(s.name));
    if (has('spell mastery')) for (const rank of [1, 2]) spellAsk(`spell mastery ${rank}`, `Spell Mastery · level ${rank} spell`, 'Wizard 18', book.filter((s) => s.level === rank && /^(?:1 )?action/i.test(s.castingTime || '')), 1,
      { swap: 'rest', give: (names) => ({ prepared: names, innate: innate(names, 'Spell Mastery', 'int', 'at will') }) });
    if (has('signature spells')) spellAsk('signature spells', 'Signature Spells', 'Wizard 20', book.filter((s) => s.level === 3), 2, { give: (names) => ({ prepared: names, innate: innate(names, 'Signature Spells', 'int', '1/Short or Long Rest') }) });
  }

  // feats that ask for more
  const lessons = (chosen('invocations')).filter((n) => /^Lessons of the First Ones/.test(n)).map((n) => ({ slot: `lessons ${lower(n.match(/\((.+)\)$/)[1])}`, name: n.match(/\((.+)\)$/)[1], from: 'Lessons of the First Ones' }));
  const initiates = [];
  for (const f of [...who.feats, ...lessons]) {
    const name = lower(featName(f.name));
    if (name === 'skilled') skillAsk(`${f.slot} skills`, 'Skilled', f.from, [...SKILL_NAMES, ...toolsOf('', lib)], 3);
    if (name !== 'magic initiate') continue;
    const fixed = featDetail(f.name), key = (part) => `${f.slot} ${part}`, extra = { group: 'spells' };
    if (!fixed) add(key('list'), 'Magic Initiate · spell list', f.from, known(['Cleric', 'Druid', 'Wizard'].map((n) => ({ name: n })), initiates), 1, extra);
    const list = fixed || chosen(key('list'))[0], source = `Magic Initiate (${list})`;
    initiates.push(list);
    add(key('ability'), `Magic Initiate${list ? ` (${list})` : ''} · spellcasting ability`, f.from, castingOptions, 1, extra);
    if (!list) continue;
    const rows = availableSpells({ spells }, { name: list }, 1);
    spellAsk(key('cantrips'), `${source} · cantrips`, f.from, rows.filter((s) => !s.level), 2, { give: (names) => ({ innate: innate(names, source, castingAbility(picks, key('ability'))) }) });
    spellAsk(key('spell'), `${source} · level 1 spell`, f.from, rows.filter((s) => s.level === 1), 1, { give: (names) => ({ innate: innate(names, source, castingAbility(picks, key('ability')), 1) }) });
  }

  // expertise and languages come last: they depend on the skills above
  const trained = unique([...who.trained, ...asks.filter((a) => a.skill).flatMap((a) => chosen(a.key))]).filter((n) => SKILL_NAMES.includes(n));
  // An older sheet has the expertise its class gave so far, just not as picks.
  const table = EXPERTISE[klass?.name], credited = who.older ? Math.max(0, Math.min(who.experts.length, atLevel(table, who.sheet.level) - (who.sheet.picks.expertise?.length || 0))) : 0;
  add('expertise', klass?.name === 'Wizard' ? 'Scholar · Expertise' : 'Expertise', klass?.name, known(trained.filter((n) => klass?.name !== 'Wizard' || SCHOLAR.includes(n)).map((name) => ({ name })), who.experts),
    atLevel(table, level) - credited, { group: 'skills', list: true, skill: true, give: (expert) => ({ expert }) });
  const more = features.reduce((n, f) => n + (MORE_LANGUAGES[lower(f.name)] || 0), 0), spoken = [...who.languages, 'Common', ...features.map((f) => FEATURE_LANGUAGES[lower(f.name)])];
  if (more) add('languages', more > 1 ? 'More languages' : 'One more language', klass.name, known([...LANGUAGES.standard, ...LANGUAGES.rare].map((name) => ({ name })), spoken), more, { group: 'skills', list: true, give: (languages) => ({ languages }) });
  return asks;
}

// ---------- checking picks ----------

/** "Skilled: choose 2 more.", or '' when a question has its answer. */
export const toChoose = (ask, names) => (names.length < ask.pick ? `${ask.title}: choose ${names.length ? `${ask.pick - names.length} more` : ask.pick === 1 ? 'one' : ask.pick}.` : '');

/** What is still wrong with these picks, one sentence for each question. */
export function checkPicks(asks, picks) {
  return asks.flatMap((ask) => {
    const names = unique(picks?.[ask.key]), good = pickedFor(ask, picks), bad = names.find((n) => !good.includes(n));
    if (names.length > ask.pick) return [`${ask.title}: choose ${ask.pick}, not ${names.length}.`];
    if (bad) return [`${ask.title}: ${bad} can’t be chosen here. ${ask.options.find((o) => o.name === bad)?.off || 'Choose another'}.`];
    return [toChoose(ask, good)].filter(Boolean);
  });
}

/** Is this question still open on a sheet? One from before picks were kept has its skills already. */
export const isOpen = (ask, who) => pickedFor(ask, who.picks).length < ask.pick && !(who.older && ask.skill);

/** Picks with everything taken out that no question offers any more. */
export function prunePicks(who, lib) {
  let picks = who.picks;
  for (let turn = 0; turn < 5; turn++) {
    const next = Object.fromEntries(asksFor({ ...who, picks }, lib).map((ask) => [ask.key, pickedFor(ask, picks)]).filter(([, names]) => names.length));
    if (JSON.stringify(next) === JSON.stringify(picks)) break;
    picks = next;
  }
  return picks;
}

/**
 * The picks of `next`, tidied, for a sheet that now holds `now`. Picks for
 * questions this Library can't ask (a pack was removed) are kept as they are.
 */
export function nextPicks(now, next, lib) {
  const asked = new Set(asksFor(now, lib).map((a) => a.key)), picks = prunePicks(next, lib);
  return { ...Object.fromEntries(Object.entries(now.picks).filter(([key]) => !asked.has(key))), ...picks };
}

/** Choices an older sheet recorded as notes ("Divine Order: Protector"), as picks to start from. */
export function picksFromNotes(who, data, lib) {
  const picks = { ...who.picks }, found = (text, name) => new RegExp(`(?:^|[^a-z])${lower(name).replace(/[^a-z0-9 ]/g, '.')}(?:s|es)?(?:[^a-z]|$)`).test(lower(text));
  for (let turn = 0; turn < 3; turn++) for (const ask of asksFor({ ...who, picks }, lib)) {
    if (picks[ask.key]?.length || ask.skill || ask.spells) continue;
    const style = /fighting style$/.test(ask.key);
    const notes = (data.features || []).filter((f) => (style ? /^fighting style/i.test(f.source || '') : /choice/i.test(f.source || '') && [lower(ask.title), ask.key].includes(lower(f.name)))).map((f) => (style ? f.name : f.text || ''));
    const names = ask.options.filter((o) => !o.off && notes.some((text) => found(text, o.name))).map((o) => o.name);
    if (names.length && names.length <= ask.pick) picks[ask.key] = names;
  }
  return picks;
}

// ---------- what the picks give ----------

const LISTS = ['armor', 'weapons', 'tools', 'languages', 'saves', 'skills', 'expert', 'mastered', 'prepared', 'book'];

/** Tools a class trains outright: a Rogue's Thieves' Tools. */
function classTools(klass) {
  const kits = klass?.progression?.startingProficiencies?.toolProficiencies;
  return kits ? (kits.length > 1 ? [] : Object.entries(kits[0] || {}).filter(([, v]) => v === true).map(([name]) => titleCase(name))) : klass?.tools || [];
}

const noEffects = () => ({ size: '', speed: 0, features: [], innate: [], ...Object.fromEntries(LISTS.map((k) => [k, []])) });

/** Everything the class, its features and these picks add to a sheet. */
export function effectsOf(who, lib) {
  const out = noEffects();
  const take = (gives, key) => {
    for (const k of LISTS) out[k] = unique([...out[k], ...(gives[k] || [])]);
    if (gives.size) out.size = gives.size;
    if (gives.speed) out.speed = gives.speed;
    for (const k of ['features', 'innate']) out[k].push(...(gives[k] || []).map((x) => ({ ...x, pick: key })));
  };
  take({ tools: classTools(who.klass) });
  for (const f of [...(who.klass?.features || []), ...(who.subclass?.features || [])].filter((x) => x.level <= who.level)) {
    const name = lower(f.name);
    take({ saves: FEATURE_SAVES[name], languages: FEATURE_LANGUAGES[name] ? [FEATURE_LANGUAGES[name]] : [] });
  }
  for (const ask of asksFor(who, lib)) { const names = pickedFor(ask, who.picks); if (names.length && ask.give) take(ask.give(names), ask.key); }
  return out;
}

/** Cantrips, prepared spells and slots at this level, with the extra cantrip two orders give. */
export function spellCounts(who) {
  const p = spellProgression(who.klass, who.level), extra = Object.entries(EXTRA_CANTRIP).some(([key, name]) => who.picks[key]?.[0] === name) ? 1 : 0;
  return { ...p, cantrips: p.cantrips + extra };
}

/** Spells that are always prepared: from the class, the subclass, its land and the picks. */
export function alwaysPrepared(who, lib, effects = effectsOf(who, lib)) {
  return unique([...classGrantedSpells(who.klass || {}, who.level), ...fixedSpells(who.subclass?.additionalSpells, who.level, who.picks['spell list']?.[0]), ...effects.prepared])
    .map((n) => (lib.spells || []).find((s) => lower(s.name) === lower(n))?.name || n);
}

/** The spells a character may prepare at its level, the ones it always has, and how many of each to choose. */
export function levelSpells(who, lib) {
  const counts = spellCounts(who), grants = alwaysPrepared(who, lib), rows = classSpells(lib, who.klass, who.level, who);
  return { counts, grants, cantrips: rows.filter((s) => !s.level), leveled: rows.filter((s) => s.level && !grants.includes(s.name)) };
}

const same = (a, b) => lower(a) === lower(b);
const without = (list, gone, keep = []) => (list || []).filter((x) => !gone.some((g) => same(g, x)) || keep.some((k) => same(k, x)));
const MASTERY_NOTE = /(?:^| · )(?:Cleave|Graze|Nick|Push|Sap|Slow|Topple|Vex)$/;

/**
 * Puts the difference between two sets of effects on a sheet (mutated).
 * `before` is null for a new sheet. Whatever the GM wrote or changed by hand
 * stays; `who` is the character the sheet describes afterwards.
 */
export function applyEffects(sheet, before, after, who, lib = {}) {
  before ??= noEffects();
  const { klass } = who, ownText = (name) => [...(klass?.features || []), ...(who.subclass?.features || []), ...(who.species?.traits || [])].find((f) => same(f.name, name))?.text;
  const gone = (key) => before[key].filter((x) => !after[key].some((y) => same(x, y))), fresh = (key) => after[key].filter((x) => !before[key].some((y) => same(x, y)));
  const swap = (list, key, keep) => unique([...without(list, gone(key), keep), ...fresh(key).filter((x) => !(list || []).some((y) => same(x, y)))]);
  sheet.features ??= [];
  const twin = (list, f) => list.find((x) => same(x.name, f.name) && x.pick === f.pick);
  const slotOf = (base) => sheet.features.findIndex((x) => same(x.name, base) || lower(x.name).startsWith(`${lower(base)}: `));
  for (const f of before.features) {
    if (twin(after.features, f)) continue;
    const at = sheet.features.findIndex((x) => same(x.name, f.name) && (f.replaces || x.pick === f.pick));
    if (at < 0) continue;
    if (!f.replaces) sheet.features.splice(at, 1);
    else if (!after.features.some((x) => same(x.replaces, f.replaces))) { const { pick, ...rest } = sheet.features[at]; sheet.features[at] = { ...rest, name: f.replaces, text: ownText(f.replaces) ?? rest.text }; }
  }
  for (const { replaces, ...f } of after.features) {
    const old = twin(before.features, f), at = replaces ? slotOf(replaces) : sheet.features.findIndex((x) => same(x.name, f.name) && (x.pick ? x.pick === f.pick : !x.slot));
    if (at < 0) { if (!old) sheet.features.push(f); continue; }
    const mine = sheet.features[at], edited = old && mine.text !== old.text;
    if (old && (edited || old.text === f.text)) continue;
    sheet.features[at] = { ...mine, name: f.name, source: mine.source || f.source, text: f.text, pick: f.pick };
  }
  const spellKey = (s) => `${lower(s.name)}|${s.source}`, leaving = new Set(before.innate.map(spellKey).filter((k) => !after.innate.some((s) => spellKey(s) === k)));
  const changed = new Map(after.innate.map((s) => [spellKey(s), s]));
  sheet.innateSpells = [...(sheet.innateSpells || []).filter((s) => !leaving.has(spellKey(s))).map((s) => { const now = changed.get(spellKey(s)); changed.delete(spellKey(s)); return now ? { ...s, ...now } : s; }), ...changed.values()];
  const train = sheet.proficiencies ??= { armor: [...(klass?.armor || [])], weapons: [...(klass?.weapons || [])], tools: [] };
  train.armor = swap(train.armor, 'armor', klass?.armor); train.weapons = swap(train.weapons, 'weapons', klass?.weapons);
  // "Gaming set of your choice" was a note to choose one
  train.tools = swap(fresh('tools').length ? (train.tools || []).filter((t) => !/ of your choice$/i.test(t)) : train.tools, 'tools');
  sheet.languages = swap(sheet.languages, 'languages');
  sheet.saves = swap(sheet.saves, 'saves', klass?.saves);
  sheet.skills = (sheet.skills || []).filter((s) => !gone('skills').includes(s.key)).map((s) => (gone('expert').includes(s.key) ? { ...s, prof: 'prof' } : s));
  for (const key of fresh('skills')) if (!sheet.skills.some((s) => s.key === key)) sheet.skills.push({ key, prof: 'prof' });
  for (const key of fresh('expert')) { const row = sheet.skills.find((s) => s.key === key); if (row) row.prof = 'expert'; }
  if (after.size) sheet.species = { ...sheet.species, size: after.size };
  if (after.speed !== before.speed) sheet.species = { ...sheet.species, speed: after.speed || who.species?.speed || sheet.species?.speed };
  if (sheet.spellcasting?.spellbook) sheet.spellcasting.spellbook = swap(sheet.spellcasting.spellbook, 'book');
  if (after.mastered.length || before.mastered.length) for (const attack of sheet.attacks || []) {
    const weapon = (lib.equipment || []).find((e) => same(e.name, attack.weapon || attack.name));
    if (!weapon || !masteryOf(weapon).length) continue;
    const bare = String(attack.notes || '').replace(MASTERY_NOTE, ''), words = /^[A-Z0-9]{1,3}(?:, [A-Z0-9]{1,3})*$/.test(bare) ? propertyWords(weapon).join(', ') : bare;
    attack.notes = [words, after.mastered.some((n) => same(n, weapon.name)) ? masteryOf(weapon)[0] : ''].filter(Boolean).join(' · ');
  }
  return sheet;
}
