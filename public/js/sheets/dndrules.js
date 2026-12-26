// Pure D&D character math shared by creation, advancement and print.
export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const ABILITY_NAMES = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
export const SKILLS = [
  ['Acrobatics', 'dex'], ['Animal Handling', 'wis'], ['Arcana', 'int'], ['Athletics', 'str'],
  ['Deception', 'cha'], ['History', 'int'], ['Insight', 'wis'], ['Intimidation', 'cha'],
  ['Investigation', 'int'], ['Medicine', 'wis'], ['Nature', 'int'], ['Perception', 'wis'],
  ['Performance', 'cha'], ['Persuasion', 'cha'], ['Religion', 'int'], ['Sleight of Hand', 'dex'],
  ['Stealth', 'dex'], ['Survival', 'wis'],
];
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
export const POINT_BUY_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
// Starting above level 1 (SRD 5.2, "Starting at Higher Levels"): gold, dice of
// gold and how many magic items of each rarity, besides the usual equipment.
export const STARTING = [
  { from: 2, to: 4, gp: 0, dice: 0, items: { common: 1 } },
  { from: 5, to: 10, gp: 500, dice: 25, items: { common: 1, uncommon: 1 } },
  { from: 11, to: 16, gp: 5000, dice: 250, items: { common: 2, uncommon: 3, rare: 1 } },
  { from: 17, to: 20, gp: 20000, dice: 250, items: { common: 2, uncommon: 4, rare: 3, 'very rare': 1 } },
];
export const mod = (score) => Math.floor((score ?? 10) / 2) - 5;
export const fmtMod = (m) => (m >= 0 ? `+${m}` : String(m));
export const profBonus = (level) => 2 + Math.floor(((level || 1) - 1) / 4);
export function passivePerception(d, pb) {
  return 10 + skillBonus(d, 'Perception', pb);
}

/** An attack's to-hit bonus as a number, or null when the sheet records a save DC or other text instead ("DC 15"). */
export function attackBonus(a) {
  if (typeof a?.bonus === 'number') return a.bonus;
  const s = String(a?.bonus ?? '').trim().replace(/^\+/, '');
  if (!s) return 0;
  return /^-?\d+$/.test(s) ? Number(s) : null;
}

// Two orders add the Wisdom modifier (at least +1) to two Intelligence skills.
const ORDER_SKILLS = { 'divine order: thaumaturge': ['Arcana', 'Religion'], 'primal order: magician': ['Arcana', 'Nature'] };

export function skillBonus(d, name, pb = profBonus(d.klass?.level)) {
  const ability = SKILLS.find(([n]) => n === name)?.[1];
  const entry = (d.skills || []).find(s => s.key === name), features = (d.features || []).map(f => String(f.name).toLowerCase());
  const half = !entry && features.includes('jack of all trades');
  const order = features.some(f => ORDER_SKILLS[f]?.includes(name)) ? Math.max(1, mod(d.abilities?.wis)) : 0;
  return mod(d.abilities?.[ability]) + (entry ? pb * (entry.prof === 'expert' ? 2 : 1) : half ? Math.floor(pb / 2) : 0) + order;
}

// ---------- data shape ----------

export function defaults() {
  return {
    species: { name: '', size: 'Medium', speed: 30 },
    klass: { name: '', level: 1, hitDie: 8, subclass: '' },
    background: { name: '', feat: '' },
    abilityMethod: 'standard',
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    saves: [], skills: [], languages: [],
    ac: 10, speed: 30,
    hp: { max: 8, current: 8, temp: 0 },
    hitDice: { spent: 0 },
    deathSaves: { success: 0, failure: 0 },
    attacks: [], equipment: [], coins: { gp: 0, sp: 0, cp: 0 },
    spellcasting: null,
    features: [], personality: { traits: '', ideals: '', bonds: '', flaws: '' },
    advancement: { log: [] },
    notes: '',
  };
}

export const lower = s => String(s || '').trim().toLowerCase();
export const canonSkill = s => SKILLS.find(([n]) => lower(n) === lower(s))?.[0] || String(s);
export const unique = values => [...new Set(values || [])];
export const trainingName = s => ({ anyGamingSet: 'Gaming set of your choice', anyMusicalInstrument: 'Musical instrument of your choice', anyArtisansTool: "Artisan’s tools of your choice", choose: 'Tool of your choice' })[s] || String(s).replace(/([a-z])([A-Z])/g, '$1 $2');
export const LANGUAGES = {
  standard: ['Common Sign Language', 'Draconic', 'Dwarvish', 'Elvish', 'Giant', 'Gnomish', 'Goblin', 'Halfling', 'Orc'],
  rare: ['Abyssal', 'Celestial', 'Deep Speech', 'Druidic', 'Infernal', 'Primordial', 'Sylvan', "Thieves' Cant", 'Undercommon'],
};
/** How often a spell from a species, feat or feature is free: 1, "PB" or "at will". */
export const usesText = uses => (!uses ? '' : /^at will$/i.test(uses) || /\//.test(uses) ? String(uses) : `${uses === 'PB' ? 'Proficiency Bonus' : uses}/Long Rest`);
export const sourceLabel = item => [item?._pack || 'SRD 5.2', item?._source].filter(Boolean).join(' · ');
export const isAvailable = (item, draft) => !(draft.excludedSources || []).includes(item?._pack || 'SRD 5.2');

export function finalAbilities(draft) {
  const out = Object.fromEntries(ABILITIES.map(a => [a, Number(draft.abilities?.[a] ?? 8)]));
  const bonus = draft.bgBonus;
  if (bonus?.mode === '1+1+1') for (const a of unique(bonus.three)) { if (ABILITIES.includes(a)) out[a]++; }
  else if (bonus) {
    if (ABILITIES.includes(bonus.two)) out[bonus.two] += 2;
    if (ABILITIES.includes(bonus.one)) out[bonus.one]++;
  }
  return out;
}

export function recommendedAbilities(klass) {
  const primary = klass?.primaryAbility || [klass?.spellcasting?.ability || 'str'];
  const order = unique([...primary, 'con', 'dex', 'wis', ...ABILITIES]).filter(a => ABILITIES.includes(a));
  return Object.fromEntries(order.map((a, i) => [a, STANDARD_ARRAY[i]]));
}

export function validateAbilities(draft) {
  const vals = ABILITIES.map(a => draft.abilities?.[a]);
  if (vals.some(n => !Number.isInteger(n))) return 'Enter a whole number for every ability.';
  if (draft.abilityMethod === 'standard' && !STANDARD_ARRAY.every(n => vals.includes(n))) return 'Use each standard-array score exactly once.';
  if (draft.abilityMethod === 'pointbuy') {
    if (vals.some(n => POINT_BUY_COST[n] == null)) return 'Point-buy scores must be whole numbers from 8 to 15.';
    const spent = vals.reduce((n, v) => n + POINT_BUY_COST[v], 0);
    if (spent !== 27) return `Spend exactly 27 points (${spent} spent).`;
  }
  if (!['standard', 'pointbuy', 'roll', 'manual'].includes(draft.abilityMethod)) return 'Choose an ability method.';
  if (vals.some(n => n < 3 || n > 18)) return 'Starting ability scores must be between 3 and 18 before bonuses.';
  return null;
}

export function validateBackground(draft) {
  if (!draft.background) return 'Choose a background.';
  const allowed = draft.background.abilities?.length ? draft.background.abilities : ABILITIES;
  const b = draft.bgBonus;
  if (!b) return 'Assign your background ability increases.';
  if (b.mode === '2+1') {
    if (b.two === b.one || !allowed.includes(b.two) || !allowed.includes(b.one)) return 'Assign +2 and +1 to two different allowed abilities.';
  } else if (b.mode === '1+1+1') {
    if (unique(b.three).length !== 3 || b.three.some(a => !allowed.includes(a))) return 'Choose three different allowed abilities for +1 each.';
  } else return 'Choose an ability increase method.';
  if (Object.values(finalAbilities(draft)).some(n => n > 20)) return 'Background increases cannot raise an ability above 20.';
  return null;
}

export function classSkills(klass) {
  return unique((klass?.skills?.from?.length ? klass.skills.from : SKILLS.map(([n]) => n)).map(canonSkill));
}

// Metadata is copied from SRD-filtered class tables or the user's local packs.
// Unknown imported progression stays explicit; never guess a full-caster table.
export function spellProgression(klass, level) {
  const p = klass?.progression || klass || {};
  const row = Math.max(0, Math.min(19, level - 1));
  const tables = p.classTableGroups || [];
  let slots = null;
  for (const table of tables) {
    const counts = table.rowsSpellProgression?.[row];
    if (counts) slots = Object.fromEntries(counts.map((n, i) => [i + 1, Number(n) || 0]).filter(([, n]) => n > 0));
    const labels = (table.colLabels || []).map(lower);
    const slotCol = labels.indexOf('spell slots'), levelCol = labels.indexOf('slot level');
    if (slotCol >= 0 && levelCol >= 0 && table.rows?.[row]) {
      const values = table.rows[row]; slots = { [Number(values[levelCol])]: Number(values[slotCol]) };
    }
  }
  const casting = Boolean(klass?.spellcasting || p.casterProgression);
  if (!casting) return { cantrips: 0, prepared: 0, slots: {}, maxLevel: 0, supported: true };
  const cantrips = p.cantripProgression?.[row] ?? 0;
  const prepared = p.preparedSpellsProgression?.[row] ?? p.spellsKnownProgression?.[row];
  return { cantrips: Number(cantrips), prepared: prepared == null ? null : Number(prepared), slots,
    maxLevel: slots ? Math.max(0, ...Object.keys(slots).map(Number)) : 0, supported: slots !== null && prepared != null };
}

export function availableSpells(data, klass, maxLevel, draft = {}) {
  return (data.spells || []).filter(s => isAvailable(s, draft) && s.level <= maxLevel &&
    ((s.classes || []).some(c => lower(c) === lower(klass?.name)) || (!s.classes?.length && s._pack)));
}

/** What a class prepares from at this level. A Bard's Magical Secrets (level 10) open three more lists. */
export function classSpells(data, klass, level, draft = {}) {
  const { maxLevel } = spellProgression(klass, level), own = availableSpells(data, klass, maxLevel, draft);
  if (klass?.name !== 'Bard' || level < 10) return own;
  const more = new Set(['Cleric', 'Druid', 'Wizard']);
  return (data.spells || []).filter(s => own.includes(s) || (s.level > 0 && s.level <= maxLevel && isAvailable(s, draft) && (s.classes || []).some(c => more.has(c))));
}

/** "hold person" as a title: "Hold Person", "Aura of Life", "Thieves' Tools". */
export const titleCase = s => String(s).replace(/\b[a-z]/g, ch => ch.toUpperCase()).replace(/\b(?:With|Of|The|And|Or|From|Without)\b/g, w => w.toLowerCase()).replace(/'S\b/g, "'s");
/**
 * The always-prepared spells some `additionalSpells` rows give by a level.
 * Several named rows are alternatives, like a Druid's lands: `choice` says
 * which one. Spells you choose yourself are not in here.
 */
export function fixedSpells(rows, level, choice = '') {
  const lists = rows || [], named = lists.length > 1 && lists.every(r => r.name);
  return unique((named ? lists.filter(r => r.name === choice) : lists).flatMap(r => Object.entries(r.prepared || {})
    .filter(([at, spells]) => /^\d+$/.test(at) && Number(at) <= level && Array.isArray(spells))
    .flatMap(([, spells]) => spells.filter(s => typeof s === 'string').map(s => titleCase(s.split('|')[0].replace(/#.*$/, ''))))));
}

export function classGrantedSpells(klass, level) {
  // Wild Companion casts Find Familiar with a slot or a use of Wild Shape; it isn't prepared.
  return fixedSpells(klass?.progression?.additionalSpells, level).filter(s => klass.name !== 'Druid' || s !== 'Find Familiar');
}

export function equipmentChoices(text) {
  const value = String(text || '').replace(/^.*?Equipment:\.?\s*/i, '').trim();
  const matches = [...value.matchAll(/\(([A-Z])\)\s*([\s\S]*?)(?=\([A-Z]\)|$)/g)];
  if (!matches.length) return value ? [{ key: 'A', text: value }] : [];
  return matches.map(m => ({ key: m[1], text: m[2].replace(/(?:;?\s*(?:or|and)\s*)?;?\s*$/i, '').trim() }));
}

const withName = (catalog, name) => { const n = lower(name); return catalog.find(e => lower(e.name) === n) || catalog.find(e => [n, n.replace(/ies$/, 'y')].some(x => [`${lower(e.name)}s`, `${lower(e.name)}es`].includes(x) || (x !== n && x === lower(e.name)))); };
const PLUS_KIND = e => (/shield/i.test(e.category || e.kind) ? 'Shield' : /armor/i.test(e.category || e.kind) ? 'Armor' : e.damage ? 'Weapon' : 'Ammunition');
// Everyday gear keeps its numbers on the sheet and its description in the Library.
const everyday = ({ text, ...e }) => e;
const improved = (base, magic, name) => ({ ...everyday(base), name, base: base.name, rarity: magic?.rarity, attune: magic?.attune || undefined, text: magic?.text,
  bonus: magic?.bonus, ...(base.ac ? { ac: Number(base.ac) + (Number(magic?.bonus) || 0) } : {}) });

/** "+1 Longsword", or "Longsword +1" as people also write it: ['1', 'Longsword']. */
const plusOf = name => { const [, n, what, other, m] = name.match(/^\+([123]) (.+)$|^(.+?) \+([123])$/) || []; return n || m ? [n || m, what || other] : null; };

/**
 * One line of an inventory as an item. It knows the catalog's own names,
 * "+1 Longsword", "Flame Tongue (Longsword)" and "Arcane Focus (Quarterstaff)".
 */
export function gearItem(name, catalog = []) {
  const item = withName(catalog, name), plus = plusOf(name), plain = plus && withName(catalog, plus[1]);
  // First, because "+1 Shield" is also what the item for every such shield is called.
  if (plain && !plain.rarity) return improved(plain, { rarity: 'uncommon', ...(item || catalog.find(e => e.name === `+${plus[0]} ${PLUS_KIND(plain)}`)), bonus: `+${plus[0]}` }, name);
  if (item) {
    if (!item.rarity) return everyday(item);
    const base = item.base && catalog.find(e => e.name === item.base);
    return { ...(base ? everyday(base) : {}), ...item, category: undefined, kind: item.kind || base?.category, weaponCategory: base?.damage ? base.category : undefined, ...(item.ac ? { ac: Number(item.ac) + (Number(item.bonus) || 0) } : {}) };
  }
  const made = name.match(/^(.+?) \(([^()]+)\)$/);
  if (made) {
    const base = withName(catalog, made[2]), magic = catalog.find(e => e.rarity && e.from && lower(e.name) === lower(made[1]));
    if (base && magic) return improved(base, magic, name);
    if (base && /\bfocus$/i.test(made[1])) return { ...everyday(base), name: `${base.name} (${made[1]})`, base: base.name };
  }
  return null;
}

/** The everyday items a magic item is made from: "any melee weapon", "longbow or shortbow". */
export function basesFor(item, catalog = []) {
  const from = lower(item?.from), armor = e => /armor/i.test(e.category || e.kind || '');
  if (!from) return [];
  const fits = {
    'any weapon': e => e.damage, 'any melee weapon': e => e.damage && !isRanged(e), 'any sword': e => e.damage && /sword|rapier|scimitar/i.test(e.name),
    'any armor': armor, 'any medium or heavy armor': e => armor(e) && armorWeight(e) !== 'light', 'any shield': e => /shield/i.test(e.category || e.kind || ''),
    'any ammunition': e => /^(?:arrow|bolt|needle|sling bullet|firearm bullet)$/i.test(e.name),
  }[from] || (e => from.split(/,\s*|\s+or\s+/).includes(lower(e.name)));
  return catalog.filter(e => !e.rarity && fits(e));
}

/** An inventory line for a magic item made from an everyday one: "+1 Longsword", "Flame Tongue (Longsword)". */
export const madeFrom = (item, base) => (/^\+\d /.test(item.name) ? `${item.name.slice(0, 2)} ${base.name}` : `${item.name} (${base.name})`);

export function parseEquipment(text, catalog = []) {
  let gp = 0;
  const items = String(text || '').split(/\n|,(?![^()]*\))|;/).map(s => s.replace(/^\s*(?:and\s+|[-•])?\s*/i, '').trim()).filter(Boolean).flatMap(s => {
    if (/^\d+\s*gp$/i.test(s)) { gp += Number(s.match(/^\d+/)[0]); return []; }
    const match = s.match(/^(\d+)\s+(.+)$/), qty = match ? Number(match[1]) : 1;
    const name = match ? match[2] : s;
    const item = gearItem(name, catalog);
    return [{ ...(item || {}), name: item?.name || name, qty }];
  }).reduce((rows, item) => {
    const same = rows.find(e => lower(e.name) === lower(item.name));
    if (same) same.qty += item.qty; else rows.push(item);
    return rows;
  }, []);
  return { items, gp };
}

export function armorWeight(armor) {
  if (!armor) return '';
  const kind = lower(armor.kind || armor.category), name = lower(armor.base || armor.name);
  if (kind.includes('heavy') || /^(ring mail|chain mail|splint|splint armor|plate|plate armor)$/.test(name)) return 'heavy';
  return kind.includes('medium') || /^(hide armor|hide|chain shirt|scale mail|breastplate|half plate armor|half plate)$/.test(name) ? 'medium' : 'light';
}

/** `shield` is true for an ordinary one, or the Armor Class a better one adds. */
export function armorClass(abilities, klass, armor, shield = false, features = []) {
  const dex = mod(abilities.dex);
  let ac = 10 + dex;
  if (!armor) {
    if (lower(klass?.name) === 'barbarian') ac += mod(abilities.con);
    if (lower(klass?.name) === 'monk' && !shield) ac += mod(abilities.wis);
    if (features.some(f => lower(f.name) === 'draconic resilience')) ac += mod(abilities.cha);
  } else {
    const weight = armorWeight(armor);
    ac = Number(armor.ac) + (weight === 'heavy' ? 0 : weight === 'medium' ? Math.min(2, dex) : dex);
    if (features.some(f => lower(f.name) === 'defense')) ac++;
  }
  return ac + (shield === true ? 2 : Number(shield) || 0);
}

/** Hit points that come with every level: a Dwarf's Toughness, Tough and Draconic Resilience. */
export function extraHp(d, level) {
  const names = new Set((d.features || []).map(f => lower(f.name)));
  return level * ((lower(d.species?.name) === 'dwarf' || names.has('dwarven toughness') ? 1 : 0) + (names.has('tough') ? 2 : 0) + (names.has('draconic resilience') ? 1 : 0));
}

/** Speed in feet: the species' own, what the class adds, and heavy armor worn without the Strength for it. */
export function speedOf(base, klass, level, { armor = null, shield = false, abilities = {} } = {}) {
  const heavy = armorWeight(armor) === 'heavy';
  let speed = Number(base) || 30;
  if (klass?.name === 'Barbarian' && level >= 5 && !heavy) speed += 10;
  if (klass?.name === 'Ranger' && level >= 6 && !heavy) speed += 10;
  if (klass?.name === 'Monk' && !armor && !shield) {
    const table = (klass.progression?.classTableGroups || []).find(t => t.colLabels?.some(l => /unarmored movement/i.test(l)));
    speed += Number(table?.rows?.[level - 1]?.[table.colLabels.findIndex(l => /unarmored movement/i.test(l))]?.value) || 0;
  }
  if (armor?.strength && Number(abilities.str) < Number(armor.strength)) speed -= 10;
  return speed;
}

// 5etools weapon property codes, as the bundled SRD 5.2 equipment carries them.
const PROPERTIES = { A: 'Ammunition', AF: 'Ammunition', BF: 'Burst fire', F: 'Finesse', H: 'Heavy', L: 'Light', LD: 'Loading', R: 'Reach', RLD: 'Reload', S: 'Special', T: 'Thrown', '2H': 'Two-handed', V: 'Versatile' };
const codesOf = item => (item.properties || []).map(p => String(typeof p === 'string' ? p : p?.uid || '').split('|')[0]).filter(Boolean);
/** A weapon's properties in words: "Finesse", "Thrown 20/60", "Versatile 1d10". */
export const propertyWords = (item, detail = (name, value) => `${name} ${value}`) => codesOf(item).map(p => PROPERTIES[p] || p)
  .map(p => (p === 'Versatile' && item.versatile ? detail(p, item.versatile, '') : item.range && (p === 'Thrown' || p === 'Ammunition') ? detail(p, item.range, ' ft.') : p));
export const masteryOf = item => (item.mastery || []).map(m => String(typeof m === 'string' ? m : m?.uid || '').split('|')[0]).filter(Boolean);
// Every weapon that uses ammunition is ranged; so is the Dart.
export const isRanged = item => codesOf(item).some(p => p === 'A' || p === 'AF') || /ranged|bow|crossbow|sling|blowgun/i.test(`${item.kind || item.category} ${item.base || item.name}`) || lower(item.base || item.name) === 'dart';

/** Whether these weapon proficiencies ("simple", "Martial weapons that have the Light property") cover a weapon. */
export function isTrained(item, weapons) {
  const category = lower(item.weaponCategory || item.category || item.kind), props = codesOf(item);
  return (weapons || []).some(w => {
    const proficiency = lower(w);
    if (proficiency.includes('that have')) return category.includes('martial') && ((proficiency.includes('finesse') && props.includes('F')) || (proficiency.includes('light') && props.includes('L')));
    return category.includes(proficiency.replace(/ weapons?$/, '')) || lower(item.name).includes(proficiency);
  });
}

/** `mastered`: the weapons whose mastery property this character can use. Left out, every weapon shows its own. */
export function weaponAttack(item, abilities, klass, level = 1, features = [], mastered) {
  if (!item.damage) return null;
  const props = codesOf(item), ranged = isRanged(item), finesse = props.includes('F'), plus = Number(item.bonus) || 0;
  const category = lower(item.weaponCategory || item.category || item.kind);
  const monkWeapon = lower(klass.name) === 'monk' && klass.martialArts !== false && !ranged && (category.includes('simple') || props.includes('L'));
  const useDex = (ranged && !finesse) || ((finesse || monkWeapon) && mod(abilities.dex) > mod(abilities.str));
  const ability = useDex ? 'dex' : 'str', trained = isTrained(item, klass.weapons);
  const abilityBonus = mod(abilities[ability]);
  const bonus = abilityBonus + plus + (trained ? profBonus(level) : 0) + (ranged && features.some(f => lower(f.name) === 'archery') ? 2 : 0);
  const baseDamage = monkWeapon ? monkDamage(item.damage, level) : item.damage, more = abilityBonus + plus;
  const damage = baseDamage.replace(/^(\d+d\d+)/i, `$1${more ? fmtMod(more) : ''}`);
  const mastery = !mastered || mastered.includes(item.base || item.name) ? masteryOf(item) : [];
  return { name: item.rarity ? item.name : item.base || item.name, bonus, damage, notes: [propertyWords(item).join(', '), mastery.join(', ')].filter(Boolean).join(' · '),
    ability, proficient: trained, ranged, baseDamage, ...(plus ? { plus } : {}), ...(monkWeapon ? { monkWeapon: true, weaponDamage: item.damage } : {}) };
}

export function monkDamage(damage, level) {
  const die = level >= 17 ? 12 : level >= 11 ? 10 : level >= 5 ? 8 : 6;
  return String(damage).replace(/^1d(\d+)/i, (_, sides) => `1d${Math.max(die, Number(sides))}`);
}

export function draftSkills(draft) {
  return unique([...(draft.background?.skills || []), ...(draft.backgroundSkillPicks || []), ...(draft.skillPicks || [])].map(canonSkill));
}

export function originFeats(draft, data) {
  const names = [draft.background?.feat || draft.originFeat, draft.humanFeat].filter(Boolean);
  return names.map(name => {
    const feat = (data.feats || []).find(f => lower(f.name) === lower(name.split(/[;(]/)[0]));
    return { ...(feat || {}), name, source: 'Origin feat' };
  });
}
