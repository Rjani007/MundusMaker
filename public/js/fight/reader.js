// Reads a D&D statblock's text into numbers the fight simulator can use: what
// it hits for, which saves it calls for, what comes back on a recharge. Pure.
//
// Statblocks are free text, so this looks for the two house wordings, 2014
// ("+7 to hit … Hit: 11 (2d6 + 4) slashing damage") and 2024 ("Melee Attack
// Roll: +7 … Constitution Saving Throw: DC 14 … Failure: …"), and keeps a list
// of what it could not use. It never guesses at a special ability.

import { SPELLS, spellAt } from './spells.js';
import { statText } from '../stattext.js';

const ABILITY = { strength: 'str', dexterity: 'dex', constitution: 'con', intelligence: 'int', wisdom: 'wis', charisma: 'cha' };
const ABILITIES = Object.values(ABILITY);
export const DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
const NUMBER = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, once: 1, twice: 2 };
const count = (word) => NUMBER[word] || Number(word) || 0;
const mod = (score) => Math.floor((Number(score) || 10) / 2) - 5;
const plain = (s) => statText(s).replace(/[−–—]/g, '-').replace(/[’‘]/g, "'").replace(/\n• ?/g, ' • ').replace(/\s+/g, ' ').trim();
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const average = (dmg) => dmg.reduce((sum, d) => sum + d.n * (d.d + 1) / 2 + d.plus, 0);
const typeIn = (text) => { const t = String(text).toLowerCase(); return DAMAGE_TYPES.find((name) => t.includes(name)) || ''; };

/** Every "13 (2d6 + 6) slashing damage" in a piece of text. Damage that is an
 *  alternative ("or 8 (1d10 + 3) … with two hands") or conditional is left out. */
export function damageIn(text) {
  const out = [], re = /(\d+)\s*\((\d+)d(\d+)\s*(?:([+-])\s*(\d+))?\)\s*([^.;()]{0,70}?)\s*damage(?=([^.;]{0,24}))|(?:^|hit:\s*|plus |taking |takes )(\d+)\s+(\w+)\s+damage(?=([^.;]{0,24}))/gi;
  for (const m of text.matchAll(re)) {
    const before = text.slice(Math.max(0, m.index - 5), m.index), after = m[7] ?? m[10] ?? '';
    if (/\bor\s*$/i.test(before) || /^\s*,?\s*(?:if|when|unless|while)\b/i.test(after)) continue;
    if (m[2]) out.push({ n: Number(m[2]), d: Number(m[3]), plus: (m[4] === '-' ? -1 : 1) * (Number(m[5]) || 0), type: typeIn(m[6]) });
    else if (typeIn(m[9])) out.push({ n: 0, d: 0, plus: Number(m[8]), type: typeIn(m[9]) });
  }
  return out;
}

/** Damage that comes back every turn: being swallowed, burning. */
const lasting = (text) => damageIn(text.split(/(?<=\.) /).filter((s) => /at the (?:start|end) of (?:each of |each |every )?(?:its|their|the)\b[^.]*turns?/i.test(s)).join(' '));
/** The damage done at once. */
const atOnce = (text) => damageIn(text.split(/(?<=\.) /).map((s) => s.replace(/,? (?:and (?:it |the target )?)?takes? \d+ \([^)]*\)[^.]*at the (?:start|end) of (?:each of |each |every )?(?:its|their|the)\b.*$/i, '')).join(' '));

/** The first saving throw a text calls for: { dc, save, at }. */
export function saveIn(text) {
  const names = Object.keys(ABILITY).join('|');
  const m = new RegExp(`DC (\\d+) (${names}) sav`, 'i').exec(text), n = new RegExp(`(${names}) Saving Throw:? DC (\\d+)`, 'i').exec(text);
  const all = [m && { dc: Number(m[1]), save: ABILITY[m[2].toLowerCase()], at: m.index }, n && { dc: Number(n[2]), save: ABILITY[n[1].toLowerCase()], at: n.index }].filter(Boolean);
  return all.sort((a, b) => a.at - b.at)[0] || null;
}

const STEMS = [
  ['out', /paralyz/, 'paralyz'], ['out', /stunned/, 'stunned'], ['stone', /petrif/, 'petrif'], ['out', /unconscious|falls? asleep/, 'unconscious'],
  ['out', /incapacitated|under (?:the|its) [\w' ]*control|dominat|banish/, 'charmed'], ['held', /restrained|swallow|engulf/, 'restrained'],
  ['blind', /blinded/, 'blinded'], ['shaken', /frightened/, 'frightened'], ['shaken', /poisoned/, 'poisoned'], ['shaken', /charmed/, 'charmed'], ['prone', /prone/, 'prone'],
  ['grab', /grappled/, 'grappled'],
];
/** What a failed save (or a hit) does beyond damage, in the simulator's few
 *  words: out (loses turns), held (restrained), blind, shaken (attacks badly),
 *  prone, grab (only opens the way for what needs it). Being turned to stone
 *  starts as held and gets worse. */
export function conditionIn(whole) {
  // what happens to someone the damage drops, or after a charge, is no
  // condition to count on
  const text = String(whole), t = text.toLowerCase().split(/(?<=\.) /).filter((s) => !/\bmoved (?:at least )?\d+/.test(s) && !/\bdies\b/.test(s)).join(' ').split(/(?:to|has|with) 0 hit points/)[0];
  const found = STEMS.find(([, re]) => re.test(t));
  if (!found) return null;
  const [kind, , stem] = found;
  if (kind === 'stone') return { kind: 'held', until: 'save', stem: 'petrif', worsens: true, magic: true };
  const until = kind === 'prone' ? 'turn' : /repeats?(?: the)? (?:the )?sav|end of each of (?:its|their) turns/.test(t) ? 'save' : /until the (?:end|start) of/.test(t) ? 'turn' : /escape|as an action|bursting/.test(t) ? 'save' : /for \d+ (?:minute|hour|day)|until/.test(t) ? 'fight' : 'save';
  return { kind, until, stem, ...(/paralyz|unconscious/.test(stem) ? { crit: true } : {}), ...(/takes (?:any )?damage|deals? damage to/.test(t) ? { wakes: true } : {}) };
}

/** Roughly how many creatures an area catches: the size of its shape in squares
 *  a crowded fight fills. */
export function targetsIn(text) {
  if (/saving throw: dc \d+, one /i.test(text)) return 1;
  const t = text.toLowerCase(), size = (re) => { const m = re.exec(t); return m ? Number(m[1]) : 0; };
  const cone = size(/(\d+)[- ]f(?:oo|ee)?t[- .]*cone/), cube = size(/(\d+)[- ]f(?:oo|ee)?t[- .]*(?:cube|square)/), line = size(/(\d+)[- ]f(?:oo|ee)?t[- .]*(?:long )?(?:, \d+-foot-wide )?[- ]*line/) || size(/(\d+) feet long/);
  const round = size(/(\d+)[- ]f(?:oo|ee)?t[- .]*(?:radius|emanation|sphere)/) || size(/each (?:creature|enemy|target|non-undead creature)[^.]{0,60}? within (\d+) f/);
  if (cone) return Math.ceil(cone / 10);
  if (cube) return Math.ceil(cube / 5);
  if (line) return Math.ceil(line / 30);
  if (round) return Math.ceil(round / 5);
  if (/each creature in the [\w' -]+?'s space|each creature (?:that is )?(?:grappled|swallowed|restrained)/.test(t)) return 1;
  if (/each (?:creature|enemy|target|other creature)/.test(t)) return 3;
  const up = /up to (\w+) (?:creatures|targets)/.exec(t);
  return up ? count(up[1]) || 1 : 1;
}

const limits = (name) => {
  const recharge = /recharge (\d)/i.exec(name), day = /(\d+)\/day/i.exec(name);
  return { ...(recharge ? { recharge: Number(recharge[1]) } : {}), ...(day ? { uses: Number(day[1]) } : /recharges? after/i.test(name) ? { uses: 1 } : {}) };
};
const bare = (name) => plain(name).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/^(?:Legendary|Bonus Action|Reaction):\s*/i, '').trim();

/** One action's text as something a creature can do, or null. */
export function readAction(rawName, rawText) {
  // what follows a long rest is not part of the fight
  const name = bare(rawName), text = plain(rawText).replace(/(?<=\.) [^.]*\blong rest\b.*$/i, ''), more = limits(plain(rawName));
  const withLasting = (cond, from) => { const dmg = lasting(from); return dmg.length ? { ...(cond || { kind: 'grab', until: 'save', stem: 'burning' }), dmg } : cond; };
  // "one of the following": each entry is an action of its own
  const parts = text.split(' • ');
  if (parts.length > 2 && /one of the following|following (?:magical )?rays/i.test(parts[0])) {
    const of = parts.slice(1).map((p) => { const [, title, body] = /^(?:\d+(?:-\d+)?: )?([^.]{2,40})\. (.*)$/.exec(p) || [null, name, p]; return readAction(title, body); }).filter(Boolean);
    if (of.length) return { type: 'one', name, of, random: /random|roll/i.test(parts[0]), ...more };
  }
  const roll = /attack roll:\s*([+-]\d+)/i.exec(text) || /([+-]\d+) to hit/i.exec(text) || /attack:\s*([+-]\d+)/i.exec(text);
  if (roll) {
    const at = text.search(/\bhit(?: or miss)?:/i), after = at < 0 ? '' : text.slice(at).replace(/^hit(?: or miss)?:/i, '');
    const save = saveIn(after), main = save ? after.slice(0, save.at) : after;
    const dmg = damageIn(`hit: ${main.trim().split(/\. (?=[A-Z])/)[0]}`);
    const option = { type: 'hit', name, bonus: Number(roll[1]), melee: /melee|reach/i.test(text), ranged: /ranged|range \d/i.test(text), dmg, ...more };
    if (save) {
      const rest = after.slice(save.at), hurt = atOnce(rest), cond = withLasting(conditionIn(rest), rest);
      if (hurt.length || cond) option.rider = { dc: save.dc, save: save.save, dmg: hurt, half: /half/i.test(rest), cond };
    } else {
      const cond = withLasting(conditionIn(main), main), escape = /escape DC (\d+)/i.exec(after);
      if (cond) option.cond = { ...cond, dc: Number(escape?.[1]) || 12, save: 'str', sure: true };
    }
    return dmg.length || option.rider || option.cond ? option : null;
  }
  const save = saveIn(text);
  if (save) {
    // 2024 names the victims between the save and "Failure:"
    const fails = text.slice(save.at).search(/Failure:/), rest = text.slice(save.at + Math.max(0, fails)), dmg = atOnce(rest), cond = withLasting(conditionIn(rest), rest);
    if (!dmg.length && !cond) return null;
    const needs = /(?:that is|that has|that's|creature)[^.]*(?:grappled|incapacitated|restrained|stunned|paralyzed)/i.test(fails > 0 ? text.slice(save.at, save.at + fails) : text.slice(0, save.at));
    return { type: 'save', name, dc: save.dc, save: save.save, dmg, half: /half/i.test(rest), cond: cond && { ...cond, dc: save.dc, save: save.save }, targets: targetsIn(text), ...(needs ? { needs } : {}), ...more };
  }
  // no roll and no save: "each creature within 10 feet of it takes 11 (2d10) …"
  if (/(?:each|every|one|the) (?:creature|target|enemy)[^.]* takes? \d+/i.test(text)) {
    const dmg = damageIn(text);
    if (dmg.length) return { type: 'auto', name, dmg, targets: targetsIn(text), rays: 1, ...more };
  }
  return null;
}

/** Which attacks a Multiattack is made of: the alternatives, each
 *  { way: [[option, times]], also: [options used beside them] }. */
export function readMulti(rawText, options, heads = 0) {
  // "can replace one attack with …" is a choice this leaves to the attacks
  const swap = /[,;]? ?(?:and )?(?:it|he|she|they|the [\w' -]+?) can (?:replace |use [^.]* in place of ).*$/;
  const text = plain(rawText).toLowerCase().split(/(?<=\.) /).map((s) => s.replace(swap, '')).join(' '), attacks = options.filter((o) => o.type === 'hit');
  const words = Object.keys(NUMBER).join('|');
  const total = /as many [\w ]*attacks? as/.test(text) ? heads || 1 : (() => { const m = new RegExp(`(?:makes?|attacks?) (${words}|\\d+)(?: [\\w-]+){0,3}? (?:attacks?|times)`).exec(text) || /attacks? (twice)/.exec(text); return m ? count(m[1]) : 0; })();
  // names in the order they come up, with the number that goes with each
  const found = [];
  for (const o of options) {
    // "Tail Stinger" may be just "its stinger"
    const whole = o.name.toLowerCase(), end = whole.split(' ').pop(), short = !text.includes(whole.replace(/(?:es|s)$/, '')) && !options.some((x) => x !== o && x.name.toLowerCase().includes(end));
    const stem = literal((short ? end : whole).replace(/(?:es|s)$/, ''));
    if (stem.length < 3) continue;
    for (const m of text.matchAll(new RegExp(`\\b${stem}(?:es|s)?\\b`, 'g'))) {
      const end = m.index + m[0].length, later = new RegExp(`^ (?:(once|twice)|(${words}|\\d+) times)`).exec(text.slice(end));
      const before = text.slice(Math.max(0, m.index - 46), m.index), num = [...before.matchAll(new RegExp(`\\b(${words}|\\d+)\\b`, 'g'))].pop();
      const near = later ? count(later[1] || later[2]) : num && !/[.;:]/.test(before.slice(num.index)) && !/\b(?:and|or|uses?)\b/.test(before.slice(num.index + num[0].length)) ? count(num[1]) : 0;
      found.push({ o, at: m.index, end, n: near });
    }
  }
  found.sort((a, b) => a.at - b.at || b.end - a.end);
  const list = found.filter((f, i) => !found.some((g, j) => j !== i && g.at <= f.at && g.end >= f.end && (g.end - g.at) > (f.end - f.at)));
  const ways = [[]], also = [];
  let last = -1;
  for (const f of list) {
    if (f.o.type !== 'hit' && !(f.o.type === 'one' && f.o.random)) { if (!also.includes(f.o)) also.push(f.o); continue; }
    const gap = last < 0 ? '' : text.slice(last, f.at);
    if (ways[ways.length - 1].length && /\bor\b|alternatively|instead|if (?:it|the)/.test(gap) && !/\bcan also\b/.test(text.slice(last))) ways.push([]);
    const way = ways[ways.length - 1];
    if (!way.some((p) => p[0] === f.o)) way.push([f.o, f.n]);
    last = f.end;
  }
  const melee = attacks.filter((o) => o.melee), wanted = /ranged/.test(text) && !/melee/.test(text) ? attacks.filter((o) => o.ranged) : melee.length ? melee : attacks;
  let out = ways.filter((w) => w.length).map((way) => {
    // "three attacks, using Claw or Bite": each alternative may fill them all
    const given = way.reduce((s, [, n]) => s + n, 0), open = way.filter(([, n]) => !n), left = Math.max(open.length, (total || open.length) - given);
    return way.map(([o, n]) => [o, heads && total === heads ? heads : n || Math.max(1, Math.floor(left / open.length))]);
  });
  // "two attacks, only one of which can be a bite": something else fills the rest
  const made = out.length === 1 ? out[0].reduce((s, [, n]) => s + n, 0) : total;
  if (made < total) { const other = attacks.find((o) => o.melee === out[0][0][0].melee && !out[0].some(([x]) => x === o)); if (other) out[0].push([other, total - made]); }
  if (!out.length && total) out = wanted.map((o) => [[o, total]]);
  if (!out.length && also.length > 1 && !/\bor\b/.test(text)) return [{ way: [[also[0], 1]], also: also.slice(1) }];
  return out.map((way) => ({ way, also }));
}

const spellNames = Object.keys(SPELLS).sort((a, b) => b.length - a.length);
const casterOf = (text) => {
  const dc = Number(/spell save DC (\d+)/i.exec(text)?.[1]) || 0;
  return dc ? { dc, bonus: Number(/([+-]\d+) to hit with spell/i.exec(text)?.[1]) || dc - 8, level: Number(/(\d+)(?:st|nd|rd|th)-level spellcaster/i.exec(text)?.[1]) || Math.max(1, (dc - 11) * 3), mod: Math.max(3, Math.floor((dc - 8) / 2)) } : null;
};

/** Spells a creature casts in a fight, from its Spellcasting text. Each one is
 *  an option with the uses its slots or day allow. */
export function readSpells(rawText) {
  const text = plain(rawText), caster = casterOf(text), out = [];
  if (!caster) return out;
  for (const part of text.split(/ - (?=at will|\d|cantrip)/i).slice(1)) {
    const colon = part.indexOf(':'), head = part.slice(0, Math.max(0, colon)).toLowerCase(), names = part.slice(colon + 1).toLowerCase();
    const slots = /(\d+) slots?/.exec(head), day = /^(\d+)\/day/.exec(head), at = Number(/^(\d)/.exec(head)?.[1]) || 0;
    const uses = slots ? Number(slots[1]) : day ? Number(day[1]) : /will/.test(head) ? 99 : 0;
    const pool = slots ? `slot${at}` : day && !/each/.test(head) ? `day${day[1]}` : '';
    if (uses) for (const key of spellNames) {
      const m = new RegExp(`(?:^|[\\s,(])${literal(key)}(?![\\w'])(?:\\*)?(?: \\(level (\\d) version\\))?`).exec(names);
      if (m) out.push({ ...spellAt(key, Number(m[1]) || (slots ? at : SPELLS[key].level), caster), uses, ...(pool ? { pool } : {}) });
    }
  }
  return out;
}

const list = (vitals, re) => plain((vitals || []).filter((v) => re.test(v.k || '')).map((v) => v.v).join('; ')).toLowerCase();

/** The whole statblock. `missed` names what has numbers in it that went unused. */
export function readStatblock(stat, name = '') {
  const s = stat || {}, vitals = s.vitals || [], who = s.name || name || 'Creature';
  const ac = Number(/\d+/.exec(plain(s.ac))?.[0]) || 0, hpText = plain(s.hp), dice = /(\d+)d(\d+)\s*(?:([+-])\s*(\d+))?/.exec(hpText);
  const hp = Number(/^\D*(\d+)(?!d)/.exec(hpText.replace(/\(.*$/, ''))?.[1]) || (dice ? Math.floor(Number(dice[1]) * (Number(dice[2]) + 1) / 2) + (dice[3] === '-' ? -1 : 1) * (Number(dice[4]) || 0) : 0);
  const saveLine = list(vitals, /saving throw|^saves?$/i), saves = {};
  for (const [long, key] of Object.entries(ABILITY)) saves[key] = Number(new RegExp(`(?:${key}|${long})\\w*\\s*([+-]?\\d+)`).exec(saveLine)?.[1] ?? mod(s[key]));
  const typesOf = (re) => { const line = list(vitals, re), parts = line.split(/;|(?<!nonmagical )(?=(?:nonmagical )?bludgeoning, piercing,? (?:and )?slashing)/); return { types: new Set(DAMAGE_TYPES.filter((t) => parts.some((p) => p.includes(t) && !/nonmagical|aren't|not made|wielded/.test(p)))), mundane: /nonmagical/.test(line) }; };
  const resist = typesOf(/resistan/i), immune = typesOf(/damage immunit|^immunit/i), weak = typesOf(/vulnerab/i), steady = list(vitals, /condition immunit|^immunit/i);
  const initiative = /[+-]?\d+/.exec(list(vitals, /^initiative/i)), cr = /^(\d+)(?:\/(\d+))?/.exec(list(vitals, /challenge|^cr$/i));
  const creature = {
    name: who, ac: ac || 10, hp: Math.max(1, hp), saves, init: initiative ? Number(initiative[0]) : mod(s.dex),
    cr: cr ? Number(cr[1]) / (Number(cr[2]) || 1) : 0, nature: /humanoid|undead|fiend|construct|beast|dragon|fey|giant|ooze|plant|elemental|celestial|aberration|monstrosity/.exec(plain(s.meta).toLowerCase())?.[0] || '',
    resist: resist.types, immune: immune.types, weak: weak.types, mundaneResist: resist.mundane, mundaneImmune: immune.mundane,
    steady: new Set(STEMS.map(([, , stem]) => stem).concat('exhaustion').filter((c) => steady.includes(c))),
    options: [], bonus: [], legendary: [], legendaryUses: 0, traits: {}, missed: [], known: ac > 0 && hp > 0,
  };
  const clean = (list) => (list || []).map((a) => ({ name: plain(a?.name), text: plain(a?.text), raw: a?.text }));
  const actions = clean(s.actions), traits = clean(s.traits), T = creature.traits, special = /^(legendary|reaction|bonus action):/i;
  const caster = casterOf([...actions, ...traits].map((a) => a.text).find((t) => casterOf(t)) || '');
  const miss = (a) => { if (/\d+d\d+|DC \d+/.test(a.text)) creature.missed.push(bare(a.name)); };
  const keep = (into, o) => { if (o.type === 'one' && !o.random) { const pool = `choice ${o.name}`; into.push(...o.of.map((x) => ({ ...x, pool, ...(o.recharge ? { recharge: o.recharge } : {}), uses: o.uses || 1 }))); } else into.push(o); };

  for (const a of actions.filter((x) => !special.test(x.name) && !/^multiattack/i.test(x.name))) {
    if (casterOf(a.text)) { const spells = readSpells(a.raw); creature.options.push(...spells); if (!spells.length) miss(a); continue; }
    const o = readAction(a.name, a.raw);
    if (o) keep(creature.options, o); else miss(a);
  }
  for (const t of traits) {
    const n = t.name.toLowerCase(), extra = () => damageIn(t.text.replace(/ extra (\d+ \()/i, ' $1'));
    if (casterOf(t.text)) { const spells = readSpells(t.raw); creature.options.push(...spells); if (!spells.length) miss(t); }
    else if (/pack tactics/.test(n)) T.pack = true;
    else if (/magic resistance/.test(n)) T.magicResist = true;
    else if (/legendary resistance/.test(n)) T.legendaryResist = Number(/(\d+)\/day/i.exec(t.name)?.[1]) || 3;
    else if (/^regeneration/.test(n)) T.regen = { hp: Number(/regains (\d+)/i.exec(t.text)?.[1]) || 5, stops: new Set(DAMAGE_TYPES.filter((d) => new RegExp(`takes[^.]*${d}`, 'i').test(t.text))) };
    else if (/undead fortitude/.test(n)) T.fortitude = true;
    else if (/^reckless/.test(n)) T.reckless = true;
    else if (/sneak attack|martial advantage/.test(n) && extra().length) T.once = extra();
    else if (/death (?:burst|throes)/.test(n) && readAction(t.name, t.raw)) T.burst = readAction(t.name, t.raw);
    else if (/at the (?:start|end) of (?:each of )?(?:its|the [\w' -]+?) turns?/i.test(t.text) && /takes? \d+/.test(t.text) && damageIn(t.text).length) T.aura = { type: 'auto', name: bare(t.name), dmg: damageIn(t.text), targets: Math.min(2, targetsIn(t.text)), rays: 1 };
    else if (/starts? (?:its|their|a) turn/i.test(t.text) && readAction(t.name, t.raw)?.type === 'save') T.aura = { ...readAction(t.name, t.raw), targets: 1, ...(/immune to/i.test(t.text) ? { onceEach: true } : {}) };
    else miss(t);
  }
  const multi = actions.find((a) => /^multiattack/i.test(a.name));
  if (multi) {
    const heads = count((/\b(?:has|have) (\w+) heads/i.exec(traits.map((t) => t.text).join(' ')) || [])[1]?.toLowerCase());
    const ways = readMulti(multi.raw, creature.options, heads);
    for (const { way, also } of ways) creature.options.push({ type: 'multi', name: 'Multiattack', parts: way, also });
    if (!ways.length) creature.missed.push('Multiattack');
  }
  for (const a of actions) {
    const kind = special.exec(a.name)?.[1].toLowerCase();
    if (!kind || kind === 'reaction') continue;
    const cost = Number(/costs (\d)/i.exec(a.name)?.[1]) || 1, own = casterOf(a.text) ? null : readAction(a.name, a.raw), said = `${a.name} ${a.text}`.toLowerCase();
    // "makes one Rend attack", "uses Eye Rays", "casts Fear"
    const named = creature.options.find((o) => o.type !== 'multi' && !o.spell && new RegExp(`\\b(?:makes?|uses?|attacks? with|with)\\b[^.]{0,60}?\\b${literal(o.name.toLowerCase().replace(/(?:es|s)$/, ''))}`).test(said));
    const cast = (caster || casterOf(a.text)) && /\bcasts?\b/.test(said) && spellNames.find((key) => new RegExp(`\\b${literal(key)}\\b`).test(said.slice(said.search(/\bcasts?\b/))));
    const times = named && new RegExp(`makes (${Object.keys(NUMBER).join('|')}) `).exec(said);
    let o = own || (cast ? spellAt(cast, SPELLS[cast].level, casterOf(a.text) || caster) : named) || (/makes? (?:one|an?) (?:[\w-]+ )?attack/.test(said) ? creature.options.find((q) => q.type === 'hit') : null);
    if (!o) { miss(a); continue; }
    if (times && count(times[1]) > 1 && o === named) o = { type: 'multi', name: o.name, parts: [[o, count(times[1])]], also: [] };
    if (o !== named || Object.keys(limits(a.name)).length) o = { ...o, ...limits(a.name) };
    if (kind === 'legendary') creature.legendary.push({ option: o, cost, ...(/can't take this action again/.test(a.text) ? { onceRound: true } : {}) }); else creature.bonus.push(o);
  }
  if (actions.some((a) => /^legendary:/i.test(a.name))) creature.legendaryUses = 3;
  creature.missed = [...new Set(creature.missed)];
  return creature;
}
export { ABILITIES as SAVE_KEYS };
