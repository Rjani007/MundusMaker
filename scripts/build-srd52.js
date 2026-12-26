// Builds the bundled SRD 5.2 content pack (D&D 2024 rules) for the character
// creator and the Library: classes, species, backgrounds, feats, spells,
// equipment, magic items, and the lists some features pick from (invocations,
// metamagic, weapon mastery, tools).
// Downloads 5etools data and keeps ONLY entries flagged `srd52`, which Wizards
// of the Coast releases under Creative Commons CC-BY-4.0 and is therefore
// legal to redistribute with attribution. The full 2024 Player's Handbook is
// NOT — do not remove the srd52 filter.
//
//   node scripts/build-srd52.js   → public/srd52/{classes,species,backgrounds,feats,spells,equipment,magicitems,options}.json
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');

const BASE = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data';
const OUT_DIR = path.join(__dirname, '..', 'public', 'srd52');
const LICENSE = 'This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License (https://creativecommons.org/licenses/by/4.0/legalcode).';

const CLASS_FILES = ['barbarian', 'bard', 'cleric', 'druid', 'fighter', 'monk',
  'paladin', 'ranger', 'rogue', 'sorcerer', 'warlock', 'wizard'];
// The spell lookup also names classes from unreleased and third-party books.
const SPELL_LISTS = new Set([...CLASS_FILES.map((c) => c[0].toUpperCase() + c.slice(1)), 'Artificer']);
// Where the source has moved on from the published SRD 5.2.1 text, the SRD wins.
const SRD_SAYS = { 'Flaming Sphere': { school: 'Conjuration' } };
// The source points at chapters of the printed book; the SRD names its own sections.
const SECTIONS = { 2: 'Character Creation', 5: 'Feats', 7: 'Spells' };
// The SRD prints these inside the Fighting Style feature that names them. The
// source files them with the feats, where they carry no flag of their own.
const FIGHTING_STYLES = new Set(['Blessed Warrior', 'Druidic Warrior']);
// The source keeps the printed books' text. Where the SRD leaves out a name, a
// sidebar or a table, or points at its own sections, the SRD's text goes here
// (compared with SRD 5.2.1). A rule that finds nothing stops the build: read
// the new text against the SRD before changing or dropping it.
const SRD_WORDING = [
  [/\b(?:Heward|Leomund|Mordenkainen|Otiluke)'s (?=[A-Z])/g, ''],
  [/Apparatus of Kwalish/g, 'Apparatus of the Crab'],
  [/Deck of Many Things/g, 'Mysterious Deck'],
  [/\n\nA Question of Enmity\.[^\n]*/, ''],
  [/ If you have a Bastion [^.]*\./, ''],
  [/^Long ago, in the Dragonlance setting[^]*?(?=An orb is an etched crystal globe)/, ''],
  [/\n\nRandom Properties\. An Orb of Dragonkind [^]*?(?=\n\nSpells\.)/, ''],
  [/\bAn Orb of Dragonkind/, 'A Dragon Orb'],
  [/(contain a creature chosen by the DM) or determined randomly [^]*$/, '$1.'],
  [/: Beholder\b/, ': Basilisk'],
  [/ or a Water Weird\b/, ''],
  [/\bSlaad Tadpole, /, ''],
  [/: Aasimar\b/, ': Roll again'],
  [/the City of Brass on the Elemental Plane of Fire or the palace of Dispater on/, 'a specific city on the Elemental Plane of Fire or palace on'],
  [/, threaten the City of Sigil, [^;]*; she shakes her head, and your wish fails/, ', your wish fails'],
  [/a demon lord such as Demogorgon or Orcus; an archdevil such as Asmodeus; or a pit fiend, [^;.]* or night hag that is/, 'a demon lord, an archdevil, or another fiend that is'],
  [/\n\nA Bard's Repertoire\.[^\n]*/, ''],
  [/see appendix B for stat block options/, 'see "Animals" in "Monsters" for stat block options'],
  [/\bappendix B\b/, '"Monsters"'],
  [/the Monster Manual or elsewhere/, 'other sources'],
  [/the Monster Manual(\.?)/g, '"Monsters$1"'],
  [/the Player's Handbook(\.?)/g, '"Equipment$1"'],
  [/\bDungeon Master\b/g, 'Game Master'],
  [/\bDM\b/g, 'GM'],
];

function fetchJson(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('too many redirects'));
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(fetchJson(new URL(res.headers.location, url).href, redirects + 1));
      }
      if (res.statusCode !== 200) return reject(new Error(`${res.statusCode} for ${url}`));
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
      res.on('error', reject);
    }).on('error', reject);
  });
}

// ---------- 5etools text → plain text ----------

function cleanTags(s) {
  return String(s)
    .replace(/\{@filter ([^}|]+)[^}]*\}/g, '$1')
    .replace(/\{@book chapter (\d+)\|[^}]*\}/g, (_, n) => `"${SECTIONS[n]}"`)
    .replace(/\{@book ([^}|]+)[^}]*\}/g, '$1')
    .replace(/\{@dc ([^}|]+)[^}]*\}/g, 'DC $1')
    .replace(/\{@chance (\d+)[^}]*\}/g, '$1 percent')
    // {@scaledamage 8d6|3-9|1d6}: what it grows by is the last part
    .replace(/\{@(?:scaledamage|scaledice) ([^}]+)\}/g, (_, inner) => { const parts = inner.split('|'); return parts[2] || parts[0]; })
    .replace(/\{@(?:damage|dice) ([^}|]+)[^}]*\}/g, '$1')
    .replace(/\{@\w+ ([^}]+)\}/g, (_, inner) => {
      const parts = inner.split('|');
      return parts[parts.length - 1].includes('{') ? parts[0] : (parts[2] || parts[0]);
    })
    .replace(/\{@\w+\}/g, '');
}

const LISTED = /^(?:[^\n]{0,80}\n)?• /, ENDS_LISTED = /(?:^|\n)• [^\n]*$/;
/** Sentences run on inside a paragraph; list and table rows keep their own lines. */
function joinParts(parts, depth) {
  const text = parts.filter(Boolean);
  if (!depth) return text.join('\n\n');
  return text.reduce((out, part) => (!out ? part : out + (LISTED.test(part) || ENDS_LISTED.test(out) ? '\n' : ' ') + part), '');
}

/** A table as one line per row: "• Black: Acid", "• 3: Aid, Bless", "• Drow: Level 1 …; Level 3 …". */
function tableText(t, depth, look) {
  const pad = (n) => String(n === 100 && t.rows.length > 2 ? '00' : n).padStart(2, '0');
  const cell = (c) => {
    if (typeof c !== 'object' || !c) return cleanTags(c ?? '');
    if (c.roll) return c.roll.exact != null ? pad(c.roll.exact) : `${pad(c.roll.min)}–${pad(c.roll.max)}`;
    return flattenEntries([c.entry ?? c], depth + 1, look);
  };
  const heads = (t.colLabels || t.colLabelRows?.at(-1) || []).map(cell);
  const caption = t.caption ? cleanTags(t.caption) : '', columns = heads.length === 2 ? heads.join(': ') : '';
  const title = caption && columns ? `${caption} (${columns})` : caption || columns;
  const rows = (t.rows || []).map((r) => (Array.isArray(r) ? r : r.row || []).map(cell));
  return [title, ...rows.map((r) => (r.length < 3 ? `• ${r.join(': ')}`
    : `• ${r[0]}: ${r.slice(1).map((c, i) => [heads[i + 1], c].filter(Boolean).join(' ')).join('; ')}`))].filter(Boolean).join('\n');
}

/**
 * Flatten a 5etools entries[] tree to readable paragraphs. `look(ref)` finds a
 * feature another one refers to ("Protector|Cleric|XPHB|1|XPHB"), so a list of
 * options is written out in full. References it can't resolve are left out:
 * they lead to books outside the SRD.
 */
/** A run-in heading: "Rage." but "Utilize:". */
const runIn = (name) => { const s = cleanTags(name); return /[.:!?]$/.test(s) ? s : `${s}.`; };
function flattenEntries(entries, depth = 0, look = () => null) {
  const out = [];
  for (const raw of entries || []) {
    if (typeof raw === 'string') { out.push(cleanTags(raw)); continue; }
    if (!raw || typeof raw !== 'object') continue;
    const ref = raw.classFeature || raw.subclassFeature || raw.feat;
    const e = ref ? look(ref) : raw;
    if (!e) continue;
    if (e.type === 'list') {
      out.push((e.items || []).map((i) => '• ' + (typeof i === 'string' ? cleanTags(i)
        : i?.name ? `${runIn(i.name)} ${flattenEntries(i.entries || (i.entry ? [i.entry] : []), depth + 1, look)}`
        : flattenEntries(i?.entries || [], depth + 1, look))).join('\n'));
    } else if (e.type === 'table') {
      out.push(tableText(e, depth, look));
    } else if (e.entries || e.entry) {
      // a section with no name is only a wrapper: what it holds are paragraphs of their own
      const inner = flattenEntries(e.entries || [e.entry], e.name ? depth + 1 : depth, look);
      out.push(e.name ? `${runIn(e.name)}${inner.startsWith('• ') ? '\n' : ' '}${inner}` : inner);
    } else if (e.items) {
      out.push(flattenEntries(e.items, depth + 1, look));
    }
  }
  return joinParts(out, depth);
}

/** Put the SRD's wording into every text below `node`; `found` collects the rules that applied. */
function useSrdWording(node, found) {
  for (const [key, value] of Object.entries(node)) {
    if (value && typeof value === 'object') useSrdWording(value, found);
    else if (typeof value === 'string') {
      node[key] = SRD_WORDING.reduce((text, rule) => {
        const next = text.replace(rule[0], rule[1]);
        if (next !== text) found.add(rule);
        return next;
      }, value);
    }
  }
  return found;
}

/** Every spell a tree names, by the name it prints. */
const spellsIn = (value) => [...JSON.stringify(value).matchAll(/\{@spell ([^|}]+)/g)].map((m) => m[1]);

const bySrdName = (x) => (typeof x.srd52 === 'string' ? { ...x, name: x.srd52 } : x);

// ---------- builders ----------

// Features whose options the source writes as plain sub-sections.
const OPTION_LISTS = new Set(["Hunter's Prey", 'Defensive Tactics']);
// Indexes of the lists that options.json carries.
const LIST_ONLY = new Set(['Metamagic Options', 'Eldritch Invocation Options']);

/** What a feature asks you to pick from, as { pick, options: [{ name, text }] }, or {}. */
function optionsOf(f, look) {
  const option = (o) => ({ name: cleanTags(o.name), text: flattenEntries(o.entries, 0, look) });
  // A Fighting Style feat, or the one option this class has besides
  const styles = (f.entries || []).flatMap((e) => e?.entries || []).filter((e) => e?.type === 'refFeat').map((e) => look(e.feat)).filter(Boolean);
  if (styles.length) return { options: styles.map(option) };
  const list = (f.entries || []).flatMap((e) => [e, ...(e?.name ? [] : e?.entries || [])]).find((e) => e?.type === 'options');
  const from = list ? list.entries.map((e) => look(e.classFeature || e.subclassFeature || '')).filter(Boolean)
    : OPTION_LISTS.has(f.name) ? f.entries.flatMap((e) => e?.entries || []).filter((e) => e?.name) : [];
  if (from.length < 2) return {};
  return { pick: list?.count || 1, options: from.map(option) };
}

async function buildClasses() {
  const classes = [];
  const styles = (await fetchJson(`${BASE}/feats.json`)).feat.filter((f) => FIGHTING_STYLES.has(f.name) && f.source === 'XPHB');
  for (const file of CLASS_FILES) {
    const data = await fetchJson(`${BASE}/class/class-${file}.json`);
    const cls = (data.class || []).find((c) => c.srd52);
    if (!cls) { console.warn(`! no srd52 class in class-${file}.json`); continue; }
    const features = (data.classFeature || []).filter((f) => f.srd52);
    const findFeature = (ref) => {
      const [name, , , level] = String(ref.classFeature || ref).split('|');
      return features.find((f) => f.name.toLowerCase() === name.toLowerCase() && f.level === Number(level));
    };
    const sub = (data.subclass || []).find((s) => s.srd52);
    const subFeatures = (data.subclassFeature || []).filter((f) => f.srd52);
    // "Protector|Cleric|XPHB|1|XPHB", "Frenzy|Barbarian|XPHB|Berserker|XPHB|3" or "Blessed Warrior|XPHB"
    const look = (ref) => {
      const parts = String(ref).split('|'), name = parts[0].toLowerCase(), level = Number(parts.length > 5 ? parts[5] : parts[3]);
      if (parts.length < 4) return styles.find((f) => f.name.toLowerCase() === name) || null;
      return (parts.length > 5 ? subFeatures : features).find((f) => f.name.toLowerCase() === name && f.level === level) || null;
    };
    const row = (f) => ({ level: f.level, name: f.name, text: flattenEntries(f.entries, 0, look), ...optionsOf(f, look) });
    const cast = features.find((f) => f.level === 1 && /^(?:Spellcasting|Pact Magic)$/.test(f.name));
    const recommended = cast ? spellsIn((JSON.stringify(cast.entries).match(/[^."]*are recommended/g) || []).join(' ')) : [];

    const skills = cls.startingProficiencies?.skills?.[0]?.choose || {};
    classes.push({
      name: cls.name,
      hitDie: cls.hd?.faces || 8,
      primaryAbility: cls.primaryAbility?.[0] ? Object.keys(cls.primaryAbility[0]).filter((k) => cls.primaryAbility[0][k]) : [],
      saves: cls.proficiency || [],
      armor: (cls.startingProficiencies?.armor || []).map((a) => (typeof a === 'string' ? a : a?.proficiency || '')).filter(Boolean),
      weapons: (cls.startingProficiencies?.weapons || []).map((w) => cleanTags(typeof w === 'string' ? w : w?.proficiency || '')).filter(Boolean),
      skills: { choose: skills.count || 2, from: (skills.from || []).map((s) => s[0].toUpperCase() + s.slice(1)) },
      startingEquipment: flattenEntries(cls.startingEquipment?.entries || cls.startingEquipment?.default || []),
      spellcasting: cls.spellcastingAbility ? {
        ability: cls.spellcastingAbility,
        progression: cls.casterProgression || 'full',
        cantrips: !!cls.cantripProgression,
        recommended,
      } : null,
      features: (cls.classFeatures || []).map((ref) => {
        const f = findFeature(ref);
        return f && !LIST_ONLY.has(f.name) && row(f);
      }).filter(Boolean),
      subclass: sub ? {
        name: sub.name,
        // The first entry only introduces the subclass: the features it lists are
        // features of their own ("Path of the Berserker", then "Frenzy").
        features: (sub.subclassFeatures || []).flatMap((ref) => {
          const f = look(ref);
          if (!f) return [];
          const listed = f.entries.map((e) => e?.subclassFeature && look(e.subclassFeature)).filter(Boolean);
          return [row({ ...f, entries: f.entries.filter((e) => !e?.subclassFeature) }), ...listed.map(row)];
        }),
      } : null,
    });
    console.log(`  class ${cls.name}: ${classes[classes.length - 1].features.length} features, subclass ${sub?.name || '—'}`);
  }
  return classes;
}

const title = (s) => String(s).replace(/\b[a-z]/g, (ch) => ch.toUpperCase()).replace(/\b(?:With|Of|The|And|Or|From|Without)\b/g, (w) => w.toLowerCase()).replace(/'S\b/g, "'s");
const spellNames = (list) => (list || []).filter((s) => typeof s === 'string').map((s) => title(s.split('|')[0]));

/**
 * The one pick a species asks for (lineage, legacy, ancestry), from the
 * source's ready-made versions of it: each option carries the traits as that
 * option reads, the cantrips it knows and the spells it learns by level.
 */
function speciesPick(r) {
  const versions = (r._versions || []).flatMap((v) => (!v._implementations ? [v] : v._implementations.map((i) => JSON.parse(
    JSON.stringify({ ...v._abstract, ...i, _variables: undefined }).replace(/\{\{(\w+)\}\}/g, (_, k) => i._variables[k])))));
  if (versions.length < 2) return null;
  const names = new Set((r.entries || []).map((e) => e?.name));
  const mods = (v) => [v._mod?.entries || []].flat();
  // The trait every version rewrites under a new name, or drops because it is only the table to choose from.
  const trait = mods(versions[0]).map((m) => (m.mode === 'removeArr' ? m.names : m.items?.name !== m.replace ? m.replace : '')).find((n) => names.has(n));
  const options = versions.map((v) => {
    const kept = mods(v).filter((m) => m.items);
    const own = kept.find((m) => m.replace === trait);
    const traits = kept.filter((m) => m !== own).map((m) => ({ name: m.replace, text: flattenEntries(m.items.entries) }));
    const name = (own?.items.name || v.name).match(/\(([^)]+)\)/)[1];
    const text = own ? flattenEntries(own.items.entries) : `Your ancestor was a ${name.toLowerCase()} dragon, so your damage type is ${title(v.resist?.[0] || '')}.`;
    const add = v.additionalSpells?.[0] || {}, spells = {};
    for (const [level, uses] of Object.entries(add.innate || {})) spells[level] = Object.entries(uses.daily).flatMap(([n, list]) => spellNames(list).map((s) => ({ name: s, uses: n === 'pb' ? 'PB' : Number(n) })));
    const known = Array.isArray(add.known?.[1]) ? spellNames(add.known[1]) : (text.match(/You know the ([A-Z][\w' ]+?) cantrip/) || []).slice(1);
    const far = (re) => Number((text.match(re) || [])[1]) || undefined;
    return { name, text, ...(traits.length ? { traits } : {}), resist: v.resist?.[0] && title(v.resist[0]),
      darkvision: far(/Darkvision increases to (\d+) feet/), speed: far(/Speed increases to (\d+) feet/),
      ...(known.length ? { cantrips: known } : {}), ...(Object.keys(spells).length ? { spells } : {}) };
  });
  return { trait, spells: options.some((o) => o.cantrips), options };
}

async function buildSpecies() {
  const data = await fetchJson(`${BASE}/races.json`);
  return (data.race || []).filter((r) => r.srd52 && !r._copy).map(bySrdName).map((r) => ({
    name: r.name,
    size: (r.size || ['M']).map((s) => ({ T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large' }[s] || s)).join(' or '),
    speed: typeof r.speed === 'number' ? r.speed : r.speed?.walk || 30,
    darkvision: r.darkvision || 0,
    traits: (r.entries || []).filter((e) => e?.name).map((e) => ({ name: cleanTags(e.name), text: flattenEntries(e.entries) })),
    pick: speciesPick(r) || undefined,
  })).sort((a, b) => a.name.localeCompare(b.name));
}

async function buildBackgrounds() {
  const data = await fetchJson(`${BASE}/backgrounds.json`);
  return (data.background || []).filter((b) => b.srd52 && !b._copy).map(bySrdName).map((b) => ({
    name: b.name,
    abilities: [...new Set((b.ability || []).flatMap((a) => a.choose?.weighted?.from || a.choose?.from || Object.keys(a).filter((k) => k !== 'choose')))],
    skills: (b.skillProficiencies || []).flatMap((s) => Object.keys(s).filter((k) => k !== 'choose' && k !== 'any')).map((s) => s[0].toUpperCase() + s.slice(1)),
    tool: (b.toolProficiencies || []).flatMap((t) => Object.keys(t)).join(', '),
    feat: (b.feats || []).flatMap((f) => Object.keys(f)).map((f) => f.split('|')[0])
      .map((f) => f.replace(/\b\w/g, (ch) => ch.toUpperCase())).join(', '),
    equipment: flattenEntries((b.entries || []).filter((e) => /equipment/i.test(e?.name || ''))),
    text: flattenEntries((b.entries || []).filter((e) => !e?.name || !/equipment/i.test(e.name))),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

async function buildFeats() {
  const data = await fetchJson(`${BASE}/feats.json`);
  return (data.feat || []).filter((f) => f.srd52 && !f._copy).map(bySrdName).map((f) => ({
    name: f.name,
    category: { O: 'Origin', G: 'General', FS: 'Fighting Style', EB: 'Epic Boon' }[f.category] || f.category || '',
    prereq: f.prerequisite ? flattenEntries([f.prerequisite.map?.((p) => JSON.stringify(p)).join('; ') || '']) : '',
    text: flattenEntries(f.entries),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

const SCHOOLS = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };

async function buildSpells() {
  const data = await fetchJson(`${BASE}/spells/spells-xphb.json`);
  // class spell lists live in a generated lookup, keyed by source → spell name
  let lookup = null;
  try {
    lookup = await fetchJson(`${BASE}/generated/gendata-spell-source-lookup.json`);
  } catch { console.warn('! spell class lookup unavailable — spells will carry no class lists'); }
  const classesFor = (spell) => {
    const entry = lookup?.[spell.source?.toLowerCase()]?.[spell.name.toLowerCase()];
    const out = new Set();
    for (const c of entry?.class ? Object.values(entry.class).flatMap((m) => Object.keys(m)) : []) if (SPELL_LISTS.has(c)) out.add(c);
    // classVariant etc. ignored — base lists only
    return [...out].sort();
  };
  const timeStr = (t) => t?.[0] ? `${t[0].number} ${t[0].unit === 'bonus' ? 'bonus action' : t[0].unit}${t[0].number === 1 ? '' : 's'}${t[0].condition ? ` (${cleanTags(t[0].condition)})` : ''}` : '';
  const one = (unit) => (unit === 'feet' ? 'foot' : String(unit ?? '').replace(/s$/, ''));
  const rangeStr = (r) => {
    if (!r) return '';
    if (r.type === 'special') return 'Special';
    if (r.type === 'point') {
      const d = r.distance || {};
      return d.type === 'self' ? 'Self' : d.type === 'touch' ? 'Touch' : d.type === 'sight' ? 'Sight' : d.type === 'unlimited' ? 'Unlimited' : `${d.amount ?? ''} ${d.amount === 1 ? one(d.type) : d.type ?? ''}`.trim();
    }
    return `Self (${r.distance?.amount ?? ''}-${one(r.distance?.type)} ${r.type})`;
  };
  const durStr = (d) => {
    const x = d?.[0];
    if (!x) return '';
    if (x.type === 'instant') return 'Instantaneous';
    if (x.type === 'permanent') return x.ends ? 'Until dispelled' : 'Permanent';
    if (x.type === 'special') return 'Special';
    const dur = x.duration ? `${x.duration.amount} ${x.duration.type}${x.duration.amount === 1 ? '' : 's'}` : '';
    return `${x.concentration ? 'Concentration, up to ' : ''}${dur}`;
  };
  // The class lists go by the book's name for a spell, so they are looked up before it gets the SRD's.
  return (data.spell || []).filter((s) => s.srd52 && !s._copy).map((s) => ({ ...bySrdName(s), classes: classesFor(s) })).map((s) => ({
    name: s.name,
    level: s.level,
    school: SCHOOLS[s.school] || s.school,
    castingTime: timeStr(s.time),
    ritual: !!s.meta?.ritual,
    range: rangeStr(s.range),
    components: [s.components?.v && 'V', s.components?.s && 'S', s.components?.m && `M (${typeof s.components.m === 'string' ? cleanTags(s.components.m) : cleanTags(s.components.m?.text || '')})`].filter(Boolean).join(', '),
    duration: durStr(s.duration),
    concentration: !!s.duration?.[0]?.concentration,
    classes: s.classes,
    text: flattenEntries(s.entries),
    higherLevel: s.entriesHigherLevel ? flattenEntries(s.entriesHigherLevel) : '',
    ...SRD_SAYS[s.name],
  })).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

const typeOf = (it) => String(it.type || '').split('|')[0];
const mundane = (it) => !it.wondrous && (!it.rarity || it.rarity === 'none');
const DAMAGE = { B: 'bludgeoning', P: 'piercing', S: 'slashing', A: 'acid', C: 'cold', F: 'fire', N: 'necrotic', R: 'radiant' };

const costStr = (v) => (v == null ? '' : v >= 100 ? `${v / 100} gp` : v >= 10 ? `${v / 10} sp` : `${v} cp`);
// Notes on everyday gear that come from the book and not from the SRD.
const BOOK_NOTES = new Set(['Lance', 'Amulet', 'Emblem', 'Reliquary']);
function gearText(it) {
  if (!it.entries || ['A', 'AF'].includes(typeOf(it)) || BOOK_NOTES.has(it.name)) return undefined;
  const text = flattenEntries(it.entries).replaceAll(" (see the Dungeon Master's Guide)", '');
  // "Lolth's Sting" is "Spider's Sting" in the SRD, in its own text too.
  return (typeof it.srd52 === 'string' ? text.replaceAll(it.name, it.srd52) : text) || undefined;
}

function buildEquipment(baseData, itemData) {
  const conv = (it, category) => ({
    name: typeof it.srd52 === 'string' ? it.srd52 : it.name,
    category,
    cost: costStr(it.value),
    weight: it.weight || 0,
    ac: it.ac || undefined,
    strength: Number(it.strength) || undefined,
    stealth: it.stealth || undefined,
    damage: it.dmg1 ? `${it.dmg1} ${DAMAGE[it.dmgType] || it.dmgType || ''}`.trim() : undefined,
    versatile: it.dmg2,
    range: it.range,
    properties: (it.property || []).map((p) => String(typeof p === 'string' ? p : p?.uid || '').split('|')[0]).filter(Boolean),
    mastery: (it.mastery || []).map((m) => String(m).split('|')[0]),
    text: gearText(it),
  });
  // Compare the whole type code: 'SCF' (spellcasting focus) also starts with
  // 'S', and armor weights are 'LA'/'MA'/'HA', not 'L'/'M'/'H'.
  const cat = (it) => {
    const type = typeOf(it);
    if (it.weaponCategory) return `${it.weaponCategory} weapon`;
    if (type === 'S') return 'shield';
    if (it.armor) return `${({ LA: 'light', MA: 'medium', HA: 'heavy' })[type] || ''} armor`.trim();
    return 'gear';
  };
  const base = (baseData.baseitem || []).filter((i) => i.srd52 && !i._copy).map((i) => conv(i, cat(i)));
  const items = (itemData.item || []).filter((i) => i.srd52 && !i._copy && mundane(i)).map((i) => conv(i, 'gear'));
  return [...base, ...items].sort((a, b) => a.name.localeCompare(b.name));
}

const MAGIC_KINDS = { P: 'potion', SC: 'scroll', RG: 'ring', RD: 'rod', WD: 'wand', M: 'melee weapon', R: 'ranged weapon', A: 'ammunition',
  LA: 'light armor', MA: 'medium armor', HA: 'heavy armor', S: 'shield', SHP: 'vehicle', AIR: 'vehicle' };

/** Magic items with their rules text, and the "+1 Weapon" sort that goes on any weapon or armor. */
function buildMagicItems(baseData, itemData, variantData) {
  const shared = new Map((baseData.itemEntry || []).map((e) => [`${e.name}|${e.source}`.toLowerCase(), e.entriesTemplate]));
  // Shared texts name the item's own numbers: {=bonusWeapon}, {{item.resist}}.
  const fill = (it, value) => JSON.parse(JSON.stringify(value)
    .replace(/\{=(\w+)(?:\/\w+)*\}/g, (_, k) => it[k] ?? '')
    .replace(/\{\{getFullImmRes item\.(\w+)\}\}/g, (_, k) => title([it[k]].flat().join(' and ')))
    .replace(/\{\{item\.(\w+)\}\}/g, (_, k) => it[k] ?? ''));
  const entriesOf = (it) => fill(it, (it.entries || []).flatMap((e) => {
    const ref = typeof e === 'string' && e.match(/^\{#itemEntry ([^}]+)\}$/);
    return ref ? shared.get(ref[1].toLowerCase()) || [] : [e];
  }));
  const kindOf = (it) => (it.staff ? 'staff' : it.wondrous ? 'wondrous item' : MAGIC_KINDS[typeOf(it)] || 'magic item');
  // "Dagger of Venom" is a Dagger: what the sheet needs to work out an attack or armor class
  const madeOf = (it) => { const b = it.baseItem && (baseData.baseitem || []).find((x) => x.srd52 && x.name.toLowerCase() === it.baseItem.split('|')[0].toLowerCase()); return b ? bySrdName(b).name : undefined; };
  const codes = (list) => (list?.length ? list.map((p) => String(typeof p === 'string' ? p : p?.uid || '').split('|')[0]).filter(Boolean) : undefined);
  const conv = (it, kind = kindOf(it)) => ({
    name: it.name.replace(/ \(\*\)$/, ''), kind, rarity: it.rarity,
    attune: !it.reqAttune ? '' : `requires attunement${typeof it.reqAttune === 'string' ? ` ${cleanTags(it.reqAttune)}` : ''}`,
    cost: costStr(it.value) || undefined, weight: it.weight || undefined, ac: it.ac || undefined,
    // the Arrow-Catching Shield's bonus only counts against ranged attacks
    bonus: it.bonusWeapon || (/ against ranged /.test(JSON.stringify(it.entries || '')) ? undefined : it.bonusAc) || undefined,
    damage: it.dmg1 ? `${it.dmg1} ${DAMAGE[it.dmgType] || ''}`.trim() : undefined,
    ...(it.dmg1 ? { base: madeOf(it) || (it.staff ? 'Quarterstaff' : undefined), versatile: it.dmg2, range: it.range, properties: codes(it.property), mastery: codes(it.mastery) } : it.ac ? { base: madeOf(it) } : {}),
    text: flattenEntries(entriesOf(it)),
  });
  // "Flame Tongue" goes on any melee weapon, "Dwarven Plate" on two suits of armor.
  const GROUPS = { M: 'any melee weapon', R: 'any ranged weapon', S: 'any shield', A: 'any ammunition', LA: 'light', MA: 'medium', HA: 'heavy' };
  const madeFrom = (v) => {
    const req = v.requires || [], armor = req.map((r) => typeOf(r)).filter((t) => /^[LMH]A$/.test(t)).map((t) => GROUPS[t]);
    if (req.some((r) => r.weapon || r.weaponCategory)) return 'any weapon';
    if (req.some((r) => r.sword)) return 'any sword';
    if (armor.length) return armor.length === 3 ? 'any armor' : `any ${armor.join(' or ')} armor`;
    if (req.some((r) => r.name)) return req.map((r) => r.name.toLowerCase()).filter(Boolean).join(', ').replace(/, ([^,]+)$/, ' or $1');
    return GROUPS[typeOf(req[0] || {})] || '';
  };
  const items = (itemData.item || []).filter((i) => i.srd52 && !i._copy && !mundane(i)).map(bySrdName).map((i) => conv(i));
  const variants = (variantData.magicvariant || []).filter((v) => v.inherits?.srd52).map((v) => {
    const from = madeFrom(v), kind = /armor|plate|chain (?:mail|shirt)/.test(from) ? 'armor' : /shield/.test(from) ? 'shield' : /ammunition/.test(from) ? 'ammunition' : 'weapon';
    return { ...conv({ ...v.inherits, name: typeof v.inherits.srd52 === 'string' ? v.inherits.srd52 : v.name }, kind), from };
  });
  return [...items, ...variants].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
}

/** The lists some class features and backgrounds pick from. */
async function buildOptions(baseData, itemData) {
  const optional = (await fetchJson(`${BASE}/optionalfeatures.json`)).optionalfeature.filter((o) => o.srd52 && !o._copy).map(bySrdName);
  const byName = (a, b) => a.name.localeCompare(b.name);
  const invocations = optional.filter((o) => o.featureType?.includes('EI')).map((o) => {
    const need = o.prerequisite?.[0] || {}, add = o.additionalSpells?.[0]?.innate?._ || {};
    const spells = [...spellNames(Array.isArray(add) ? add : add.ritual).map((name) => ({ name, uses: 'at will' })), ...Object.entries(add.daily || {}).flatMap(([n, list]) => spellNames(list).map((name) => ({ name, uses: parseInt(n, 10) })))];
    return { name: o.name, level: need.level?.level || 1, needs: (need.optionalfeature || []).map((n) => title(n.split('|')[0])),
      cantrip: need.spell ? (/attack/i.test(need.spell[0].entrySummary) ? 'attack' : 'damage') : undefined,
      repeat: /\bRepeatable\b/.test(JSON.stringify(o.entries)) || undefined, ...(spells.length ? { spells } : {}), text: flattenEntries(o.entries) };
  }).sort(byName);
  const metamagic = optional.filter((o) => o.featureType?.includes('MM')).map((o) => ({ name: o.name, text: flattenEntries(o.entries) })).sort(byName);
  const masteries = (baseData.itemMastery || []).filter((m) => m.srd52).map((m) => ({ name: m.name, text: flattenEntries(m.entries) })).sort(byName);
  const goods = [...(baseData.baseitem || []), ...(itemData.item || [])].filter((i) => i.srd52 && !i._copy && mundane(i));
  const tools = (type) => goods.filter((i) => typeOf(i) === type).map((i) => bySrdName(i).name).sort();
  return { invocations, metamagic, masteries, tools: { artisan: tools('AT'), instrument: tools('INS'), gaming: tools('GS'), other: tools('T') } };
}

// ---------- main ----------

(async () => {
  console.log('building SRD 5.2 pack from', BASE);
  const [baseData, itemData, variantData] = await Promise.all(['items-base', 'items', 'magicvariants'].map((f) => fetchJson(`${BASE}/${f}.json`)));
  const [classes, species, backgrounds, feats, spells, options] = await Promise.all([
    buildClasses(), buildSpecies(), buildBackgrounds(), buildFeats(), buildSpells(), buildOptions(baseData, itemData)]);
  const equipment = buildEquipment(baseData, itemData), magic = buildMagicItems(baseData, itemData, variantData);

  const counts = { classes: classes.length, species: species.length, backgrounds: backgrounds.length, feats: feats.length, spells: spells.length, equipment: equipment.length, magic: magic.length,
    invocations: options.invocations.length, metamagic: options.metamagic.length, masteries: options.masteries.length };
  console.log('counts:', JSON.stringify(counts));
  if (classes.length !== 12) throw new Error(`expected 12 classes, got ${classes.length} — source format changed?`);
  if (species.length < 9) throw new Error(`only ${species.length} species — source format changed?`);
  if (spells.length < 300) throw new Error(`only ${spells.length} spells — source format changed?`);
  const unlisted = spells.filter((s) => !s.classes.length).map((s) => s.name);
  if (unlisted.length) throw new Error(`no class can take ${unlisted.join(', ')} — source format changed?`);
  if (backgrounds.length < 3) throw new Error(`only ${backgrounds.length} backgrounds — source format changed?`);
  if (equipment.length < 180 || magic.length < 300) throw new Error(`only ${equipment.length} pieces of equipment and ${magic.length} magic items — source format changed?`);
  if (equipment.filter((e) => e.text).length < 100) throw new Error('everyday gear lost its descriptions — source format changed?');
  if (options.invocations.length < 25 || options.metamagic.length !== 10 || options.masteries.length !== 8 || Object.values(options.tools).some((t) => t.length < 4)) throw new Error('invocations, metamagic, weapon masteries or tools are missing — source format changed?');
  if (classes.some((c) => c.subclass.features.filter((f) => f.level === 3).length < 2)) throw new Error('a subclass lost its level 3 features — source format changed?');
  if (classes.filter((c) => c.features.some((f) => f.name === 'Fighting Style' && f.options)).length !== 2) throw new Error('Blessed Warrior and Druidic Warrior are missing — source format changed?');
  const found = useSrdWording({ classes, species, backgrounds, feats, spells, equipment, magic, options }, new Set());
  const unused = SRD_WORDING.filter((rule) => !found.has(rule)).map((rule) => rule[0]);
  if (unused.length) throw new Error(`the source no longer says ${unused.join(' or ')}: compare it with the SRD`);
  // Nothing of the source's own markup may reach a page.
  const marked = JSON.stringify({ classes, species, backgrounds, feats, spells, equipment, magic, options }).match(/.{0,60}\{[@#={].{0,60}/);
  if (marked) throw new Error(`unread markup: ${marked[0]}`);
  const lost = JSON.stringify({ classes, species, backgrounds, feats, options }).match(/.{0,60}(?:"undefined\\"|\b(?:[Ss]ee|in) \d+\b(?! (?:feet|ft|minute|hour|round|day|second)))/);
  if (lost) throw new Error(`a reference to a book page: ${lost[0]}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const write = (name, key, arr) => {
    const file = path.join(OUT_DIR, `${name}.json`);
    fs.writeFileSync(file, JSON.stringify({ _meta: { license: LICENSE, count: arr.length }, [key]: arr }));
    console.log(`✓ ${path.relative(path.join(__dirname, '..'), file)} — ${arr.length} entries, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  };
  write('classes', 'classes', classes);
  write('species', 'species', species);
  write('backgrounds', 'backgrounds', backgrounds);
  write('feats', 'feats', feats);
  write('spells', 'spells', spells);
  write('equipment', 'equipment', equipment);
  write('magicitems', 'items', magic);
  const file = path.join(OUT_DIR, 'options.json');
  fs.writeFileSync(file, JSON.stringify({ _meta: { license: LICENSE }, ...options }));
  console.log(`✓ ${path.relative(path.join(__dirname, '..'), file)} — ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
})().catch((err) => {
  console.error('build-srd52 failed:', err.message);
  process.exit(1);
});
