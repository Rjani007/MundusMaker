// Importers: Obsidian/Markdown folders, CSV, 5e.tools JSON (bestiaries,
// spells, items), World Anvil article exports and Foundry VTT journals/actors.
// Everything runs fully in the browser — files never leave the machine.

import { uid } from './util.js';
import { xpForCr } from './encounter.js';
import { api } from './api.js';
import { SAVE_NAMES, ATTACK_NAMES } from './stattext.js';

// ---------- Markdown / Obsidian ----------

/** Parse simple YAML-ish frontmatter (---\nkey: value\n---). Best effort. */
export function parseFrontmatter(text) {
  if (!text.startsWith('---')) return { meta: {}, body: text };
  const end = text.indexOf('\n---', 3);
  if (end < 0) return { meta: {}, body: text };
  const meta = {};
  for (const line of text.slice(3, end).split('\n')) {
    const m = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (!m) continue;
    let val = m[2].trim().replace(/^["']|["']$/g, '');
    if (val.startsWith('[') && val.endsWith(']')) {
      meta[m[1]] = val.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    } else {
      meta[m[1]] = val;
    }
  }
  let body = text.slice(end + 4);
  // frontmatter lists continued on following lines ("tags:\n  - a") — cheap pass
  return { meta, body };
}

/** Markdown body → MundusMaker blocks: # headings become heading blocks. */
export function mdToBlocks(body) {
  const blocks = [];
  let buf = [];
  const flush = () => {
    const t = buf.join('\n').trim();
    if (t) blocks.push({ id: uid(), kind: 'text', text: t, secret: false });
    buf = [];
  };
  for (const raw of String(body).split(/\r?\n/)) {
    const line = raw.replace(/!\[\[([^\]]+)\]\]/g, '[[$1]]'); // embeds → links
    const h = line.match(/^#{1,6}\s+(.+)$/);
    if (h) { flush(); blocks.push({ id: uid(), kind: 'heading', text: h[1].trim(), secret: false }); }
    else buf.push(line);
  }
  flush();
  if (!blocks.length) blocks.push({ id: uid(), kind: 'text', text: '', secret: false });
  return blocks;
}

// ---------- CSV ----------

/**
 * Hand-rolled CSV parse: BOM strip, CRLF, quoted fields (embedded delimiters,
 * newlines, doubled quotes), delimiter sniffed from the header line (, ; tab).
 * Returns an array of rows; blank rows dropped.
 */
export function parseCsv(text) {
  text = String(text).replace(/^\uFEFF/, '');
  const headerEnd = text.indexOf('\n');
  const header = headerEnd < 0 ? text : text.slice(0, headerEnd);
  let delim = ',', best = 0;
  for (const d of [',', ';', '\t']) {
    const n = header.split(d).length;
    if (n > best) { best = n; delim = d; }
  }
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field !== '' || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
}

// ---------- bundled SRD bestiary ----------

let bundled = null;
/** The ~322 SRD 5.1 monsters shipped with MundusMaker (CC-BY-4.0). Cached. */
export async function loadBundledBestiary() {
  if (!bundled) {
    const res = await fetch('bestiary/srd-bestiary.json');
    if (!res.ok) throw new Error('bundled bestiary missing');
    bundled = await res.json();
  }
  return bundled;
}

// ---------- 5e.tools bestiary ----------

const SIZE_NAMES = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };
const ALIGN_NAMES = {
  L: 'lawful', N: 'neutral', C: 'chaotic', G: 'good', E: 'evil',
  U: 'unaligned', A: 'any alignment', NX: 'neutral', NY: 'neutral',
};

// What a reader sees of "{@tag one|two|three}": the third part for most tags
// ("{@item torch|XPHB|torches}"), and another one for these.
const SHOWN_PART = { filter: 0, card: 0, deity: 0, book: 0, adventure: 0, '5etools': 0, link: 0, color: 0, tip: 0, note: 0, quickref: 4, subclass: 4, classFeature: 5, subclassFeature: 7 };
const ATTACKS = { mw: 'Melee Weapon Attack:', rw: 'Ranged Weapon Attack:', 'mw,rw': 'Melee or Ranged Weapon Attack:', ms: 'Melee Spell Attack:', rs: 'Ranged Spell Attack:', 'ms,rs': 'Melee or Ranged Spell Attack:' };
const TAG_TEXT = {
  // the 2024 wording
  atkr: (kind) => `${ATTACK_NAMES[kind] || ATTACK_NAMES['m,r']} Attack Roll:`,
  hitYourSpellAttack: () => 'your spell attack modifier', dcYourSpellSave: () => 'your spell save DC',
  actSave: (ability) => `${SAVE_NAMES[ability] || ability} Saving Throw:`,
  actSaveFail: (nth) => `${nth ? (nth === '1' ? 'First ' : 'Second ') : ''}Failure:`, actSaveFailBy: (n) => `Failure by ${n} or More:`,
  actSaveSuccess: () => 'Success:', actSaveSuccessOrFail: () => 'Failure or Success:',
  actTrigger: () => 'Trigger:', actResponse: (kind) => (kind === 'd' ? 'Response: ' : 'Response:'), hom: () => 'Hit or Miss: ',
  atk: (kind) => ATTACKS[kind] || ATTACKS.mw, h: () => 'Hit: ',
  hit: (v) => (v.startsWith('-') ? v : `+${v}`), dc: (v) => `DC ${v}`,
  recharge: (from, how) => { const text = `Recharge ${from && from !== '6' ? `${from}–6` : '6'}`; return how === 'm' ? text : `(${text})`; },
  chance: (n, shown) => shown || `${n} percent`,
};
// A formula with words in it, "(summonSpellLevel - 4)d4 + 3", has a readable form beside it.
for (const tag of ['dice', 'damage']) TAG_TEXT[tag] = (roll, shown) => (shown && /[a-z]{3}/i.test(roll) ? shown : roll);

/** Strip 5etools {@tag ...} markup down to readable text. */
export function clean5eTags(s) {
  let text = String(s);
  // Tags sit inside one another: "{@i {@spell Light|XPHB}}". The inner one is read first.
  for (let depth = 0; depth < 6 && text.includes('{@'); depth++) text = text.replace(/\{@(\w+)(?: ([^{}]*))?\}/g, (_, tag, inner = '') => {
    const parts = inner.split('|');
    return TAG_TEXT[tag] ? TAG_TEXT[tag](parts[0].trim(), parts[1]) : parts[SHOWN_PART[tag] ?? 2] || parts[0];
  });
  return text;
}

function joinEntries(entries) {
  const out = [];
  for (const e of entries || []) {
    if (typeof e === 'string') out.push(clean5eTags(e));
    else if (e?.items) out.push(e.items.map((i) => `\n• ${listItem(i)}`).join(''));
    else if (e?.entries) out.push(`${e.name ? `${clean5eTags(e.name)}. ` : ''}${joinEntries(e.entries)}`);
  }
  return out.join(' ').replace(/ +\n/g, '\n');
}
/** One entry of a list: a dragon's breath weapons, a beholder's eye rays. */
function listItem(i) {
  if (typeof i === 'string') return clean5eTags(i);
  const body = joinEntries(i?.entries || (i?.entry ? [i.entry] : []));
  return [i?.name ? clean5eTags(i.name).replace(/[.:]$/, '') + (body ? '.' : '') : '', body].filter(Boolean).join(' ');
}

/** "cold; bludgeoning, piercing and slashing from nonmagical attacks" */
function listish(v) {
  if (!v) return '';
  if (!Array.isArray(v)) return clean5eTags(v);
  const group = (x) => x.special || Object.keys(x).filter((k) => Array.isArray(x[k])).map((k) => {
    const names = x[k].map((n) => (typeof n === 'string' ? n : group(n)));
    return `${x.preNote || ''} ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] || ''} ${x.note || ''}`.trim();
  }).join('; ');
  const plain = v.filter((x) => typeof x === 'string'), groups = v.filter((x) => x && typeof x === 'object').map(group);
  return clean5eTags([plain.join(', '), ...groups].filter(Boolean).join('; '));
}

/** 2024 creatures may add their proficiency bonus to initiative, once or
 *  twice; null when the data says nothing beyond Dexterity. */
function monsterInitiative(mon, cr) {
  const given = typeof mon.initiative === 'number' ? mon.initiative : mon.initiative?.initiative;
  if (Number.isFinite(given)) return given;
  const times = Number(mon.initiative?.proficiency) || 0;
  if (!times) return null;
  const [top, bottom] = String(cr).split('/').map(Number);
  const proficiency = Math.max(2, 1 + Math.ceil((bottom ? top / bottom : top || 0) / 4));
  return Math.floor((Number(mon.dex) || 10) / 2) - 5 + times * proficiency;
}

const either = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list.at(-1)}` : String(list[0] ?? ''));

/** "beast", or "" where the book leaves the choice open. */
export const creatureType = (type) => { const t = typeof type === 'string' ? type : type?.type; return typeof t === 'string' ? t.toLowerCase() : ''; };

/** "humanoid (elf)", "swarm of Tiny beasts", "celestial, fey or fiend" */
function typeText(type) {
  const kind = creatureType(type) || (Array.isArray(type?.type?.choose) ? either(type.type.choose) : 'creature');
  const many = /^(undead|fey)$/.test(kind) ? kind : kind.replace(/y$/, 'ie') + 's', tags = (type?.tags || []).map((t) => (typeof t === 'string' ? t : t.tag)).filter(Boolean);
  return `${type?.swarmSize ? `swarm of ${SIZE_NAMES[type.swarmSize] || ''} ${many}`.replace(/ {2,}/, ' ') : kind}${tags.length ? ` (${tags.join(', ')})` : ''}`;
}

/** "lawful evil"; longer lists say which alignments a creature may have. */
function alignmentText(list) {
  if (!list?.length) return '';
  if (typeof list[0] === 'object') return either(list.map((a) => `${alignmentText(a.alignment)}${a.chance ? ` (${a.chance}%)` : ''}`));
  const has = (a) => list.includes(a);
  if (list.length === 5) return `any non-${!has('G') ? 'good' : !has('E') ? 'evil' : !has('L') ? 'lawful' : 'chaotic'} alignment`;
  if (list.length === 4) return `any ${!has('L') && !has('NX') ? 'chaotic' : !has('C') && !has('NX') ? 'lawful' : !has('G') && !has('NY') ? 'evil' : 'good'} alignment`;
  if (list.length === 3) return 'any neutral alignment';
  return list.map((a) => ALIGN_NAMES[a] || '').filter(Boolean).join(' ');
}

/** "17 (natural armor)", "12 (15 with mage armor)", "11 + the spell's level" */
function acText(ac) {
  const rows = (Array.isArray(ac) ? ac : [ac]).filter((a) => a != null).map((a, i) => {
    if (typeof a !== 'object') return String(a);
    if (a.special) return clean5eTags(a.special);
    const row = `${a.ac ?? 10}${a.from?.length ? ` (${a.from.map(clean5eTags).join(', ')})` : ''}${a.condition ? ` ${clean5eTags(a.condition)}` : ''}`;
    return a.braces && i ? `(${row})` : row;
  });
  return rows.length ? rows.reduce((all, row) => (row.startsWith('(') ? `${all} ${row}` : `${all}, ${row}`)) : '10';
}

/** "30 ft., 40 ft. (wolf form only), fly 60 ft. (hover)" */
export function speedText(speed) {
  if (speed == null || speed === '') return '30 ft.';
  if (typeof speed !== 'object') return /^\d+$/.test(speed) ? `${speed} ft.` : String(speed);
  const one = (kind, v) => {
    const feet = v === true ? speed.walk?.number ?? speed.walk : typeof v === 'object' ? v?.number : v;
    if (feet == null || v === false || !Number.isFinite(Number(feet))) return '';
    let note = clean5eTags((typeof v === 'object' && v.condition) || '');
    if (kind === 'fly' && speed.canHover && !/hover/.test(note)) note = `${note} (hover)`.trim();
    return `${kind === 'walk' ? '' : `${kind} `}${feet} ft.${note ? ` ${note}` : ''}`;
  };
  const rows = ['walk', 'burrow', 'climb', 'fly', 'swim'].flatMap((kind) => [one(kind, speed[kind]), ...(speed.alternate?.[kind] || []).map((v) => one(kind, v))]);
  if (speed.choose?.from) rows.push(`${either(speed.choose.from)} ${speed.choose.amount} ft. ${clean5eTags(speed.choose.note || '')}`.trim());
  return rows.filter(Boolean).join(', ');
}

/** Convert one 5etools monster entry into a MundusMaker statblock. */
export function monsterToStat(mon) {
  const size = (mon.size || []).map((s) => SIZE_NAMES[s] || s).join(' or ') || 'Medium';
  const hp = mon.hp?.special ? clean5eTags(mon.hp.special)
    : `${mon.hp?.average ?? '?'}${mon.hp?.formula ? ` (${mon.hp.formula})` : ''}`;

  const cr = typeof mon.cr === 'object' ? (mon.cr?.cr || '0') : String(mon.cr ?? '0');
  const vitals = [], initiative = monsterInitiative(mon, cr);
  if (initiative != null) vitals.push({ k: 'Initiative', v: `${initiative < 0 ? '' : '+'}${initiative} (${10 + initiative})` });
  if (mon.save) vitals.push({ k: 'Saving Throws', v: Object.entries(mon.save).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(', ') });
  if (mon.skill) vitals.push({ k: 'Skills', v: Object.entries(mon.skill).filter(([, v]) => typeof v === 'string').map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)} ${clean5eTags(v)}`).join(', ') });
  if (mon.vulnerable) vitals.push({ k: 'Damage Vulnerabilities', v: listish(mon.vulnerable) });
  if (mon.resist) vitals.push({ k: 'Damage Resistances', v: listish(mon.resist) });
  if (mon.immune) vitals.push({ k: 'Damage Immunities', v: listish(mon.immune) });
  if (mon.conditionImmune) vitals.push({ k: 'Condition Immunities', v: listish(mon.conditionImmune) });
  const senses = [...(mon.senses || []).map(clean5eTags), ...(mon.passive ? [`passive Perception ${mon.passive}`] : [])].join(', ');
  if (senses) vitals.push({ k: 'Senses', v: senses });
  if (mon.languages?.length) vitals.push({ k: 'Languages', v: mon.languages.map((l) => clean5eTags(l).trim()).join(', ') });
  // a summoned spirit has no rating; a lair can raise the reward
  const xp = mon.cr?.xp ?? xpForCr(cr), lair = mon.cr?.xpLair;
  vitals.push({ k: 'Challenge', v: mon.cr == null ? 'None' : `${cr} (${xp.toLocaleString()} XP${lair ? `, or ${lair.toLocaleString()} in its lair` : ''})` });

  const section = (list, prefix = '') => (list || []).map((t) => ({
    name: prefix + clean5eTags(t.name || ''),
    text: joinEntries(t.entries),
  }));

  // spellcasting blocks → one line each, with slot/at-will/daily lists flattened;
  // 2024 creatures say which section it belongs to (displayAs) and which lists
  // the sentence already names (hidden)
  const ordinals = ['0th', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
  const spells = (where) => (mon.spellcasting || []).filter((sc) => (['action', 'bonus', 'reaction', 'legendary'].includes(sc.displayAs) ? sc.displayAs : 'trait') === where).map((sc) => {
    const bits = [], show = (key) => !(sc.hidden || []).includes(key);
    if (sc.headerEntries) bits.push(joinEntries(sc.headerEntries));
    const spellList = (arr) => (arr || []).map((s) => clean5eTags(typeof s === 'string' ? s : s?.entry || '')).join(', ');
    if (sc.will?.length && show('will')) bits.push(`At will: ${spellList(sc.will)}`);
    for (const [key, arr] of Object.entries((show('daily') && sc.daily) || {})) {
      bits.push(`${key.replace(/e$/, '')}/day${key.endsWith('e') ? ' each' : ''}: ${spellList(arr)}`);
    }
    for (const [lvl, obj] of Object.entries(sc.spells || {})) {
      const label = lvl === '0' ? 'Cantrips (at will)' : `${ordinals[lvl] || lvl + 'th'} level${obj.slots ? ` (${obj.slots} slot${obj.slots === 1 ? '' : 's'})` : ''}`;
      bits.push(`${label}: ${spellList(obj.spells)}`);
    }
    return { name: clean5eTags(sc.name || 'Spellcasting'), text: bits.join(' — ') };
  });

  return {
    name: mon.name,
    meta: [`${size} ${typeText(mon.type)}`, alignmentText(mon.alignment)].filter(Boolean).join(', '),
    ac: acText(mon.ac), hp, speed: speedText(mon.speed),
    str: mon.str ?? 10, dex: mon.dex ?? 10, con: mon.con ?? 10,
    int: mon.int ?? 10, wis: mon.wis ?? 10, cha: mon.cha ?? 10,
    vitals,
    traits: [...section(mon.trait), ...spells('trait')],
    actions: [
      ...section(mon.action), ...spells('action'),
      ...['bonus', 'reaction', 'legendary'].flatMap((where) => {
        const prefix = { bonus: 'Bonus Action: ', reaction: 'Reaction: ', legendary: 'Legendary: ' }[where];
        return [...section(mon[where], prefix), ...spells(where).map((t) => ({ ...t, name: prefix + t.name }))];
      }),
    ],
  };
}

// ---------- compendium library (0.14) ----------

let libraryMonstersCache = null;
/** Bundled SRD bestiary + every imported pack's monsters, tagged with a source. Cached. */
export async function loadAllMonsters() {
  if (libraryMonstersCache) return libraryMonstersCache;
  const out = [];
  try {
    const bundled = await loadBundledBestiary();
    out.push(...bundled.monster.map((m) => ({ ...m, _pack: 'SRD' })));
  } catch { /* bundled file missing — packs may still exist */ }
  try {
    for (const meta of await api.library()) {
      if (!meta.kinds?.includes('monster')) continue;
      const pack = await api.libraryPack(meta.id);
      out.push(...(pack.monster || []).map((m) => ({ ...m, _pack: meta.name })));
    }
  } catch { /* server without library routes */ }
  libraryMonstersCache = out;
  return out;
}
export function invalidateLibraryCache() { libraryMonstersCache = null; }

const SCHOOL_NAMES = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };

/** Normalize a spell — raw 5etools shape OR the bundled srd52 shape — to one display form. */
const one = (unit) => (unit === 'feet' ? 'foot' : String(unit ?? '').replace(/s$/, ''));
export function normalizeSpell(s) {
  if (s.castingTime !== undefined || typeof s.school === 'string' && s.school.length > 2) {
    // bundled srd52/spells.json shape — already formatted
    return { ...s, source: s.source || 'SRD 5.2' };
  }
  const t = s.time?.[0];
  const r = s.range;
  const dur = s.duration?.[0];
  const rangeStr = !r ? '' : r.type === 'point'
    ? (r.distance?.type === 'self' ? 'Self' : r.distance?.type === 'touch' ? 'Touch'
      : `${r.distance?.amount ?? ''} ${r.distance?.amount === 1 ? one(r.distance?.type) : r.distance?.type ?? ''}`.trim())
    : `Self (${r.distance?.amount ?? ''}-${one(r.distance?.type)} ${r.type})`;
  const durStr = !dur ? '' : dur.type === 'instant' ? 'Instantaneous'
    : dur.type === 'special' ? 'Special'
    : dur.type === 'permanent' ? 'Until dispelled'
    : `${dur.concentration ? 'Concentration, up to ' : ''}${dur.duration?.amount ?? ''} ${dur.duration?.type ?? ''}${(dur.duration?.amount ?? 1) === 1 ? '' : 's'}`;
  return {
    name: s.name,
    level: s.level ?? 0,
    school: SCHOOL_NAMES[s.school] || s.school || '',
    castingTime: t ? `${t.number} ${t.unit === 'bonus' ? 'bonus action' : t.unit}${t.number === 1 ? '' : 's'}` : '',
    ritual: !!s.meta?.ritual,
    range: rangeStr,
    components: [s.components?.v && 'V', s.components?.s && 'S',
      s.components?.m && `M (${typeof s.components.m === 'string' ? clean5eTags(s.components.m) : clean5eTags(s.components.m?.text || '')})`].filter(Boolean).join(', '),
    duration: durStr,
    concentration: !!dur?.concentration,
    classes: (s.classes?.fromClassList || []).map((c) => c.name),
    // on no class's list, but on these subclasses' own
    subclasses: (s.classes?.fromSubclass || []).map((c) => c.subclass?.name).filter(Boolean),
    text: packText(s.entries),
    higherLevel: s.entriesHigherLevel ? packText(s.entriesHigherLevel) : '',
    source: s.source || '',
  };
}

/** A run-in heading: "Rage." but "Utilize:". */
const runIn = (name) => { const s = clean5eTags(name).trim(); return /[.:!?]$/.test(s) ? s : `${s}.`; };
const LISTED = /^(?:[^\n]{0,80}\n)?• /, ENDS_LISTED = /(?:^|\n)• [^\n]*$/;

/**
 * A pack's `entries` as plain text, the way the bundled SRD text reads:
 * paragraphs, "Name. …" for run-in headings, "• …" for lists and table rows.
 * Features another one only points at are rows of their own and left out.
 */
export function packText(entries, depth = 0) {
  const parts = [], refs = [];
  for (const e of [entries ?? []].flat()) {
    const ref = /^ref(?:Optionalfeature|Feat)$/.test(e?.type) && (e.optionalfeature || e.feat);
    if (ref) refs.push(titleOf(ref)); else parts.push(entryText(e, depth));
  }
  if (refs.length) parts.push(`${refs.join(', ')}.`);
  // Sentences run on inside a paragraph; list and table rows keep their own lines.
  return parts.filter(Boolean).reduce((out, part) => (!out ? part : `${out}${!depth ? '\n\n' : LISTED.test(part) || ENDS_LISTED.test(out) ? '\n' : ' '}${part}`), '');
}
const titleOf = (ref) => { const parts = String(ref).split('|'); return parts[2] || parts[0]; };

function entryText(e, depth) {
  if (!e || typeof e !== 'object') return clean5eTags(e ?? '');
  const kind = e.type || '', bullet = (text) => (!text || text.startsWith('• ') ? text : `• ${text}`);
  if (kind === 'list') return (e.items || []).map((i) => bullet(entryText(i, depth + 1))).filter(Boolean).join('\n');
  if (kind === 'table') return tableText(e, depth);
  if (kind === 'tableGroup') return packText(e.tables, depth);
  if (kind === 'abilityDc' || kind === 'abilityAttackMod') {
    const bonus = `your Proficiency Bonus + your ${either((e.attributes || []).map((a) => SAVE_NAMES[a] || `${a} ability`))} modifier`;
    return kind === 'abilityDc' ? `${e.name} save DC = 8 + ${bonus}` : `${e.name} attack modifier = ${bonus}`;
  }
  if (/^(?:ref|image|gallery|statblock|hr$)/.test(kind)) return '';
  const inner = packText(e.entries ?? e.items ?? e.entry, e.name ? depth + 1 : depth);
  return e.name ? `${runIn(e.name)}${inner.startsWith('• ') ? '\n' : ' '}${inner}`.trim() : inner;
}

/** A table as one line for each row: "• Black: Acid", "• 01–10: Aberrations". */
function tableText(t, depth) {
  const rows = (t.rows || []).map((r) => (Array.isArray(r) ? r : r?.row || [])), pad = (n) => String(n === 100 && rows.length > 2 ? '00' : n).padStart(2, '0');
  const cell = (c) => (c?.roll ? (c.roll.exact != null ? pad(c.roll.exact) : `${pad(c.roll.min)}–${pad(c.roll.max)}`) : packText([c?.entry ?? c ?? ''], depth + 1));
  const heads = (t.colLabels || t.colLabelRows?.at(-1) || []).map(cell), caption = t.caption ? clean5eTags(t.caption) : '', columns = heads.length === 2 ? heads.join(': ') : '';
  return [caption && columns ? `${caption} (${columns})` : caption || columns, ...rows.map((r) => r.map(cell)).map((r) => (r.length < 3 ? `• ${r.join(': ')}`
    : `• ${r[0]}: ${r.slice(1).map((c, i) => [heads[i + 1], c].filter(Boolean).join(' ')).join('; ')}`))].filter(Boolean).join('\n');
}

const spellLevelStr = (lvl) => lvl === 0 ? 'Cantrip' : `Level ${lvl}`;

/** Build a MundusMaker entity from a normalized spell. */
export function spellToEntity(sp, newEntity) {
  const e = newEntity(sp.name, 'spell');
  e.fields = {
    'Level': spellLevelStr(sp.level) + (sp.ritual ? ' (ritual)' : ''),
    'School': sp.school,
    'Casting time': sp.castingTime,
    'Range': sp.range,
    'Duration': sp.duration,
    'Classes': (sp.classes || []).join(', '),
  };
  for (const k of Object.keys(e.fields)) if (!e.fields[k]) delete e.fields[k];
  e.tags = ['spell', sp.level === 0 ? 'cantrip' : `level-${sp.level}`, sp.school.toLowerCase()].filter(Boolean);
  e.blocks = [
    sp.components ? { id: uid(), kind: 'text', text: `*Components:* ${sp.components}`, secret: false } : null,
    { id: uid(), kind: 'text', text: sp.text || '', secret: false },
    // The text brings its own heading: "Using a Higher-Level Spell Slot.", "Cantrip Upgrade."
    sp.higherLevel ? { id: uid(), kind: 'text', text: sp.higherLevel.replace(/^[^.\n]{3,40}\.(?= )/, '**$&**'), secret: false } : null,
  ].filter(Boolean);
  return e;
}

const ITEM_TYPES = {
  M: 'melee weapon', R: 'ranged weapon', A: 'ammunition', AF: 'ammunition', LA: 'light armor',
  MA: 'medium armor', HA: 'heavy armor', S: 'shield', G: 'adventuring gear', EXP: 'explosive',
  P: 'potion', SC: 'scroll', RD: 'rod', RG: 'ring', WD: 'wand', ST: 'staff', SCF: 'spellcasting focus',
  T: 'tools', AT: "artisan's tools", GS: 'gaming set', INS: 'musical instrument', FD: 'food and drink',
  MNT: 'mount', TAH: 'tack and harness', VEH: 'vehicle', SHP: 'vehicle', AIR: 'vehicle', SPC: 'vehicle',
  TG: 'trade good', TB: 'trade bar', $: 'treasure', $A: 'treasure', $C: 'treasure', $G: 'treasure', OTH: 'other',
};
const DAMAGE_TYPES = {
  B: 'bludgeoning', P: 'piercing', S: 'slashing', A: 'acid', C: 'cold', F: 'fire', O: 'force', L: 'lightning',
  N: 'necrotic', I: 'poison', Y: 'psychic', R: 'radiant', T: 'thunder',
};

/** Normalize an item — raw 5etools shape OR a bundled srd52 row, everyday
 *  (equipment.json, with a category) or magic (magicitems.json, with a kind). */
export function normalizeItem(it) {
  if (it.category !== undefined || it.kind !== undefined) {
    return {
      name: it.name, kind: it.category ?? it.kind, rarity: it.rarity || '', attune: it.attune || '',
      cost: it.cost || '', weight: it.weight || 0,
      damage: it.damage || '', ac: it.ac, text: it.text || '', source: it.source || 'SRD 5.2',
      properties: it.properties || [], mastery: it.mastery || [],
      range: it.range || '', versatile: it.versatile || '', strength: it.strength || 0, stealth: !!it.stealth,
      // a magic item made from an ordinary one: "any melee weapon", +1
      from: it.from || '', bonus: it.bonus || '',
    };
  }
  const costStr = !it.value ? '' : it.value >= 100 ? `${it.value / 100} gp` : it.value >= 10 ? `${it.value / 10} sp` : `${it.value} cp`;
  const rawType = String(it.type || '').split('|')[0];
  return {
    name: it.name,
    kind: it.wondrous ? 'wondrous item' : ITEM_TYPES[rawType] || rawType || (/\bstaff\b/i.test(it.name) ? 'staff' : 'item'),
    rarity: it.rarity && it.rarity !== 'none' ? it.rarity : '',
    attune: it.reqAttune === true ? 'requires attunement' : typeof it.reqAttune === 'string' ? `requires attunement ${clean5eTags(it.reqAttune)}` : '',
    cost: costStr,
    weight: it.weight || 0,
    damage: it.dmg1 ? `${clean5eTags(it.dmg1)} ${DAMAGE_TYPES[it.dmgType] || ''}`.trim() : '',
    ac: it.ac,
    text: packText(it.entries),
    source: it.source || '',
    properties: (it.property || []).map((p) => String(typeof p === 'string' ? p : p?.uid || '').split('|')[0]).filter(Boolean),
    mastery: (it.mastery || []).map((m) => String(typeof m === 'string' ? m : m?.uid || '').split('|')[0]).filter(Boolean),
    range: it.range || '', versatile: it.dmg2 || '', strength: Number(it.strength) || 0, stealth: !!it.stealth,
    from: '', bonus: it.bonusWeapon || it.bonusAc || '',
  };
}

// 5etools weapon property codes, as the bundled SRD 5.2 equipment carries them.
const PROPERTIES = { A: 'Ammunition', AF: 'Ammunition', BF: 'Burst fire', F: 'Finesse', H: 'Heavy', L: 'Light', LD: 'Loading', R: 'Reach', RLD: 'Reload', S: 'Special', T: 'Thrown', '2H': 'Two-handed', V: 'Versatile' };

/** An item's numbers as [label, value] pairs, for the Library, its cards and new entries. */
export function itemFacts(it) {
  const props = (it.properties || []).map((p) => String(p).split('|')[0]).map((p) => PROPERTIES[p] || p)
    .map((p) => (p === 'Versatile' && it.versatile ? `Versatile (${it.versatile})` : it.range && (p === 'Thrown' || p === 'Ammunition') ? `${p} (${it.range} ft.)` : p));
  return [
    ['Damage', it.damage],
    ['Armor Class', it.ac == null || it.ac === '' ? '' : /shield/i.test(it.kind) ? `+${it.ac}` : it.ac],
    ['Properties', props.join(', ')],
    ['Mastery', (it.mastery || []).join(', ')],
    ['Strength', it.strength || ''],
    ['Stealth', it.stealth ? 'Disadvantage' : ''],
    ['Weight', it.weight ? `${it.weight} lb.` : ''],
    ['Cost', it.cost],
  ].filter(([, value]) => value != null && String(value).trim());
}
/** "weapon (any melee weapon)" */
export const itemKind = (it) => `${it.kind}${it.from ? ` (${it.from})` : ''}`;

/** Build a MundusMaker entity from a normalized item. */
export function itemToEntity(it, newEntity) {
  const e = newEntity(it.name, 'item');
  const facts = Object.fromEntries(itemFacts(it));
  e.fields = {
    'Kind': itemKind(it), 'Rarity': it.rarity, 'Attunement': it.attune, 'Cost': facts.Cost, 'Weight': facts.Weight,
    'Damage': facts.Damage, 'AC': facts['Armor Class'], 'Properties': facts.Properties, 'Mastery': facts.Mastery,
  };
  for (const k of Object.keys(e.fields)) { if (!e.fields[k]) delete e.fields[k]; else e.fields[k] = String(e.fields[k]); }
  e.tags = ['item', it.rarity || null].filter(Boolean).map((t) => t.toLowerCase());
  e.blocks = [{ id: uid(), kind: 'text', text: it.text || '', secret: false }];
  return e;
}

// ---------- HTML → blocks (World Anvil, Foundry journals) ----------

/** Convert exported HTML into MundusMaker blocks. Headings become heading
 *  blocks, blockquotes quotes, lists dashed lines; everything else is text. */
export function htmlToBlocks(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll('script, style').forEach((n) => n.remove());
  const blocks = [];
  let buf = [];
  const flush = () => {
    const t = buf.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (t) blocks.push({ id: uid(), kind: 'text', text: t, secret: false });
    buf = [];
  };
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = child.textContent.trim();
        if (t) buf.push(t);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) {
        flush();
        const t = child.textContent.trim();
        if (t) blocks.push({ id: uid(), kind: 'heading', text: t, secret: false });
      } else if (tag === 'blockquote') {
        flush();
        const t = child.textContent.trim();
        if (t) blocks.push({ id: uid(), kind: 'quote', text: t, secret: false });
      } else if (tag === 'li') {
        buf.push('- ' + child.textContent.trim());
      } else if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article') {
        walk(child);
        buf.push('');
      } else if (tag === 'br') {
        buf.push('');
      } else if (tag === 'table') {
        buf.push('(table omitted)');
      } else {
        walk(child);
      }
    }
  };
  walk(doc.body);
  flush();
  if (!blocks.length) blocks.push({ id: uid(), kind: 'text', text: '', secret: false });
  return blocks;
}

// ---------- World Anvil ----------

const WA_TYPE_MAP = {
  person: 'npc', character: 'npc', location: 'location', settlement: 'location',
  geography: 'location', landmark: 'location', building: 'location',
  organization: 'faction', ethnicity: 'faction', item: 'item', vehicle: 'item',
  species: 'creature', condition: 'note', article: 'note', spell: 'spell',
  myth: 'note', ritual: 'note', document: 'note', law: 'note', plot: 'quest',
};

/** Parse a World Anvil export (a JSON array of articles, or {articles: []},
 *  or a single article object). Returns [{name, type, html, tags}]. */
export function parseWorldAnvil(data) {
  const arts = Array.isArray(data) ? data : Array.isArray(data?.articles) ? data.articles
    : data?.title || data?.name ? [data] : Object.values(data || {}).filter((x) => x?.title || x?.name);
  return arts.map((a) => {
    const template = String(a.template || a.entityClass || a.templateType || '').toLowerCase().replace(/article$/, '');
    return {
      name: String(a.title || a.name || '').trim(),
      type: WA_TYPE_MAP[template] || 'note',
      html: a.content_parsed || a.contentParsed || a.content || a.fullcontent || '',
      tags: typeof a.tags === 'string' ? a.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
        : Array.isArray(a.tags) ? a.tags.map((t) => String(t).toLowerCase()) : [],
    };
  }).filter((a) => a.name);
}

// ---------- Foundry VTT ----------

/** Parse Foundry export text: one JSON document, an array, or NeDB .db (JSON lines). */
export function parseFoundryText(text) {
  const t = String(text).trim();
  try {
    const parsed = JSON.parse(t);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch { /* fall through to JSON-lines */ }
  const docs = [];
  for (const line of t.split('\n')) {
    const l = line.trim();
    if (!l) continue;
    try { docs.push(JSON.parse(l)); } catch { /* skip corrupt line */ }
  }
  return docs;
}

/** One Foundry journal (v10+ pages or classic content) → blocks. */
export function foundryJournalToBlocks(doc) {
  const blocks = [];
  if (Array.isArray(doc.pages)) {
    for (const page of doc.pages) {
      if (page.name && doc.pages.length > 1) blocks.push({ id: uid(), kind: 'heading', text: page.name, secret: false });
      const html = page.text?.content || page.text?.markdown || '';
      if (html) blocks.push(...htmlToBlocks(html));
    }
  } else if (doc.content) {
    blocks.push(...htmlToBlocks(doc.content));
  }
  return blocks.length ? blocks : [{ id: uid(), kind: 'text', text: '', secret: false }];
}

/** A dnd5e-system Foundry actor → statblock (best effort; other systems → null). */
export function foundryActorToStat(doc) {
  const sys = doc.system || doc.data;
  const ab = sys?.abilities;
  if (!ab?.str) return null;
  const attr = sys.attributes || {};
  const details = sys.details || {};
  const vitals = [];
  if (details.cr != null) vitals.push({ k: 'Challenge', v: `${details.cr} (${xpForCr(String(details.cr)).toLocaleString()} XP)` });
  const traits = (doc.items || [])
    .filter((it) => ['feat'].includes(it.type))
    .map((it) => ({ name: it.name, text: htmlToPlainText(it.system?.description?.value || '') }))
    .filter((t) => t.name);
  const actions = (doc.items || [])
    .filter((it) => ['weapon'].includes(it.type))
    .map((it) => ({ name: it.name, text: htmlToPlainText(it.system?.description?.value || '') }));
  return {
    name: doc.name,
    meta: [details.type?.value || details.type, details.alignment].filter(Boolean).join(', '),
    ac: String(attr.ac?.flat ?? attr.ac?.value ?? ''),
    hp: String(attr.hp?.max ?? attr.hp?.value ?? ''),
    speed: attr.movement ? Object.entries(attr.movement)
      .filter(([k, v]) => typeof v === 'number' && v > 0 && k !== 'units')
      .map(([k, v]) => `${k === 'walk' ? '' : k + ' '}${v} ft.${k === 'fly' && attr.movement.hover ? ' (hover)' : ''}`).join(', ') : '',
    str: ab.str?.value ?? 10, dex: ab.dex?.value ?? 10, con: ab.con?.value ?? 10,
    int: ab.int?.value ?? 10, wis: ab.wis?.value ?? 10, cha: ab.cha?.value ?? 10,
    vitals, traits, actions,
  };
}

function htmlToPlainText(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  return doc.body.textContent.replace(/\s+/g, ' ').trim();
}
