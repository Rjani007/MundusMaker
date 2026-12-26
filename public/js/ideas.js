// Improvising (the DM Screen's Improvise panel): a person, a place, a rumor, a
// clue, whatever the table just asked for, rolled from ideatables.js and
// names.js for the world's period. Pure: a result is plain data
//   { kind, period, opts, lines: [{ key, label, text, secret? }], … }
// that the panel draws and may keep as an entry. Nothing is ever stored here.

import { nameFor } from './names.js';
import * as T from './ideatables.js';

/** [key, label, what it is for, periods it belongs to (absent = all)]. */
export const IDEA_KINDS = [
  ['names', 'Names', 'Eight at a time'],
  ['person', 'A person', 'Who they are, what they want and what they hide'],
  ['place', 'A place', 'Somewhere to walk into'],
  ['quest', 'A quest', 'Somebody wants something done, and is not telling all of it'],
  ['rumor', 'A rumor', 'And whether it is true'],
  ['clue', 'A clue', 'What it is, where it is and the catch'],
  ['twist', 'Something happens', 'When the scene needs a push'],
  ['pockets', 'Pockets', 'What they were carrying'],
  ['treasure', 'Treasure', 'Coins, valuables and an oddity', ['fantasy']],
  ['weather', 'Weather', 'Five days, one leading to the next'],
];
export const kindsFor = (period) => IDEA_KINDS.filter(([, , , only]) => !only || only.includes(period));

/** Add the helpers names.js and the tables use to a plain 0..1 source. */
export function diceFrom(source = Math.random) {
  const rng = () => Math.min(0.999999999, Math.max(0, source()));
  rng.pick = (list) => list[Math.floor(rng() * list.length)];
  rng.chance = (p) => rng() < p;
  rng.int = (min, max) => min + Math.floor(rng() * (max - min + 1));
  return rng;
}

const real = (period) => period !== 'fantasy';
const personStyle = (period) => (real(period) ? `person-${period}` : 'person');
const linesFor = (table, period) => [...(table.any || []), ...(table[period] || [])];
const familyOf = (name) => name.split(' ').slice(1).join(' ') || name;
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** A trade inside a sentence: "Night nurse" becomes "night nurse", and a DJ stays a DJ. */
const lowerTrade = (job) => job.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase());

/** One pick that differs from what is showing. */
function fresh(rng, list, not) {
  const others = list.filter((x) => x !== not);
  return rng.pick(others.length ? others : list);
}

/** Fill {npc}, {place}, {family}… `known` holds names from the world that
 *  players already know; an empty list falls back to invented ones. With
 *  `kept`, a slot filled once keeps its name for the next text. */
function fill(text, c, kept = null) {
  return text.replace(/\{(\w+)\}/g, (all, slot, at) => {
    const name = kept ? kept[slot] ??= slotName(all, slot, c) : slotName(all, slot, c);
    return at ? name.replace(/^The /, 'the ') : name;
  });
}
function slotName(all, slot, { rng, period, known = {} }) {
  const own = (list, make) => (list?.length && rng.chance(0.75) ? rng.pick(list) : make());
  switch (slot) {
    case 'npc': return own(known.npcs, () => nameFor(rng, personStyle(period)));
    case 'place': return own(known.places, () => rng.pick(T.SPOTS[period]));
    case 'faction': return own(known.factions, () => rng.pick(T.BODIES[period]));
    case 'person': return nameFor(rng, personStyle(period));
    case 'family': return familyOf(nameFor(rng, personStyle(period)));
    case 'given': return nameFor(rng, personStyle(period)).split(' ')[0];
    case 'street': return nameFor(rng, real(period) ? `street-${period}` : 'ward');
    case 'town': return nameFor(rng, real(period) ? `town-${period}` : 'settlement');
    case 'group': return nameFor(rng, real(period) ? `group-${period}` : 'nation');
    case 'tavern': return nameFor(rng, 'tavern');
    case 'root': return nameFor(rng, 'root');
    case 'word': return rng.pick(T.WORDS[period]);
    case 'bar': return `The ${rng.pick(T.BAR_ADJ)} ${rng.pick(T.BAR_NOUN)}`;
    default: return all;
  }
}

/** A quest whose title, task, place and steps speak of the same people. `links`
 *  are the names in it that the world already has an entry for. */
function rollTask(c, not) {
  const list = linesFor(T.QUESTS, c.period), [title, ask, where, steps] = fresh(c.rng, list, list.find((q) => q[0] === not)), kept = {};
  const say = (text) => upper(fill(text, c, kept));
  const task = { from: title, title: say(title), ask: say(ask), where: say(where), steps: steps.map(say) };
  const all = [...(c.known?.places || []), ...(c.known?.factions || [])];
  return { ...task, links: Object.values(kept).filter((name) => all.includes(name)) };
}
/** Who asks: somebody the players know, or a stranger with a trade. */
function rollAsker(c, now) {
  const people = (c.known?.npcs || []).filter((n) => n !== now);
  if (people.length && c.rng.chance(0.75)) return { text: c.rng.pick(people), known: true };
  return { text: `${nameFor(c.rng, personStyle(c.period))}, ${lowerTrade(c.rng.pick(T.JOBS[c.period])[0])}` };
}

// ---------- people of the night (V5): the blood in a mortal ----------

/** Temperament and Resonance by the corebook's three rolls. */
export function rollBlood(rng) {
  const d10 = () => rng.int(1, 10), first = d10();
  if (first <= 5) return 'Balanced: no Resonance to speak of';
  const temper = first <= 8 ? 'fleeting' : d10() >= 9 ? 'acute' : 'intense', r = d10();
  return `${r <= 3 ? 'Phlegmatic' : r <= 6 ? 'Melancholic' : r <= 8 ? 'Choleric' : 'Sanguine'}, ${temper}`;
}

// ---------- weather ----------

const season = (o) => (T.SEASONS.some(([k]) => k === o.season) ? o.season : 'spring');
const climate = (o) => (T.CLIMATES.some(([k]) => k === o.climate) ? o.climate : 'temperate');

/** One day: usually a small step from the day before, now and then a change. */
function day(rng, opts, before) {
  const [, odds] = T.WEATHER[climate(opts)][season(opts)];
  if (before && odds[before] && rng.chance(0.4)) return before;
  const all = Object.entries(odds), total = all.reduce((n, [, w]) => n + w, 0);
  let at = rng() * total;
  for (const [key, w] of all) { at -= w; if (at < 0) return key; }
  return all[0][0];
}
function dayLine(rng, opts, key) {
  const [base] = T.WEATHER[climate(opts)][season(opts)], sky = T.DAYS[key];
  const c = base + (sky.warm || 0) + rng.int(-2, 2);
  return `${rng.pick(sky.days)}. About ${c} °C (${Math.round(c * 9 / 5 + 32)} °F). ${sky.effect}`;
}

// ---------- treasure ----------

const COINS = { modest: ['3d6 silver', 1, 6, 1], good: ['', 4, 6, 5], rich: ['', 4, 6, 50], hoard: ['', 6, 6, 500] };
const WORTH = { modest: [1, 5, 10], good: [2, 5, 25], rich: [2, 5, 125], hoard: [2, 5, 500] };
const tierOf = (o) => (COINS[o.tier] ? o.tier : 'good');
const dice = (rng, n, sides) => { let t = 0; for (let i = 0; i < n; i += 1) t += rng.int(1, sides); return t; };

// ---------- each kind, line by line ----------

/** kind -> [{ key, label, roll(ctx, got, now), secret?, resets? }]; `got` holds the
 *  raw picks other lines need, `now` the text being replaced. */
const SPECS = {
  names: (o) => Array.from({ length: 8 }, (_, i) => ({ key: `n${i}`, label: '', roll: (c) => nameFor(c.rng, o.style || personStyle(c.period)) })),
  person: (o, period) => [
    { key: 'name', label: 'Name', roll: (c) => nameFor(c.rng, personStyle(c.period)) },
    { key: 'job', label: 'Who', roll: (c, got, now) => { const jobs = T.JOBS[c.period].map(([job]) => job); return o.job && jobs.includes(o.job) ? o.job : fresh(c.rng, jobs, now); } },
    { key: 'look', label: 'Looks', roll: (c, got, now) => fresh(c.rng, linesFor(T.LOOKS, c.period), now) },
    { key: 'manner', label: 'Manner', roll: (c, got, now) => fresh(c.rng, linesFor(T.MANNERS, c.period), now) },
    { key: 'want', label: 'Wants', secret: true, roll: (c, got, now) => fresh(c.rng, linesFor(T.WANTS, c.period), now) },
    { key: 'hide', label: 'Hides', secret: true, roll: (c, got, now) => fresh(c.rng, linesFor(T.HIDES, c.period), now) },
    ...(o.blood && period === 'modern' ? [{ key: 'blood', label: 'Blood', secret: true, roll: (c) => rollBlood(c.rng) }] : []),
  ],
  place: (o) => [
    { key: 'type', label: 'Kind', resets: ['name', 'notice'], roll: (c, got, now) => { const kinds = T.PLACES[c.period].map(([k]) => k); return o.type && kinds.includes(o.type) ? o.type : fresh(c.rng, kinds, now); } },
    { key: 'name', label: 'Name', roll: (c, got) => fill(c.rng.pick(T.PLACES[c.period].find(([k]) => k === got.type)[1]), c) },
    { key: 'notice', label: 'You notice', roll: (c, got, now) => fresh(c.rng, T.PLACES[c.period].find(([k]) => k === got.type)[2], now) },
    { key: 'keeper', label: 'Run by', roll: (c) => { const m = c.rng.pick(T.MANNERS.any); return `${nameFor(c.rng, personStyle(c.period))}. ${m}.`; } },
    { key: 'now', label: 'Right now', roll: (c, got, now) => fresh(c.rng, linesFor(T.NOW, c.period), now) },
  ],
  quest: () => {
    // the task is one piece: rolling any part of it again brings a new one
    const together = ['name', 'ask', 'where', 'steps'], part = (key, label, read) => ({ key, label, resets: together, roll: (c, got) => read(got.task) });
    return [
      { key: 'name', label: 'Called', resets: together, roll: (c, got) => { got.task = rollTask(c, got.task?.from); return got.task.title; } },
      part('ask', 'The job', (t) => t.ask), part('where', 'Where', (t) => t.where), part('steps', 'Steps', (t) => `${t.steps.join('. ')}.`),
      { key: 'from', label: 'Asked by', roll: (c, got, now) => { const who = rollAsker(c, now); got.known = !!who.known; return who.text; } },
      { key: 'reward', label: 'Reward', roll: (c, got, now) => fresh(c.rng, linesFor(T.REWARDS, c.period), now) },
      { key: 'catch', label: 'The catch', secret: true, roll: (c, got, now) => fresh(c.rng, linesFor(T.CATCHES, c.period), now) },
    ];
  },
  rumor: () => [
    { key: 'rumor', label: 'They say', roll: (c) => upper(fill(c.rng.pick(linesFor(T.RUMORS, c.period)), c)) },
    { key: 'truth', label: 'In truth', secret: true, roll: (c, got, now) => fresh(c.rng, T.TRUTHS, now) },
  ],
  clue: () => [
    { key: 'what', label: 'What', roll: (c, got, now) => fresh(c.rng, linesFor(T.CLUES.what, c.period), now) },
    { key: 'where', label: 'Where', roll: (c, got, now) => fresh(c.rng, linesFor(T.CLUES.where, c.period).map(upper), now) },
    { key: 'catch', label: 'The catch', secret: true, roll: (c, got, now) => fresh(c.rng, T.CLUES.catch, now) },
  ],
  twist: (o) => [
    { key: 'twist', label: T.TWIST_PLACES.find(([k]) => k === o.where)?.[1] || T.TWIST_PLACES[0][1],
      roll: (c, got, now) => fresh(c.rng, linesFor(T.TWISTS[o.where] || T.TWISTS.street, c.period), now) },
  ],
  pockets: () => [
    { key: 'money', label: 'Money', roll: (c) => (c.period === 'fantasy' ? `${dice(c.rng, 2, 6)} silver${c.rng.chance(0.4) ? ` and ${c.rng.int(1, 4)} gold` : ''}`
      : c.period === 'modern' ? `$${c.rng.int(1, 9) * 10 + c.rng.int(0, 9)} in cash` : `$${c.rng.int(0, 9)}.${String(c.rng.int(0, 19) * 5).padStart(2, '0')}`) },
    ...['one', 'two', 'three'].map((key, i) => ({ key, label: i ? '' : 'Also', roll: (c, got) => upper(fresh(c.rng, linesFor(T.POCKETS, c.period).filter((x) => !Object.values(got).includes(upper(x))), '')) })),
  ],
  treasure: (o) => [
    { key: 'coins', label: 'Coins', roll: (c) => { const [extra, n, sides, times] = COINS[tierOf(o)]; return `${extra ? `${dice(c.rng, 3, 6)} silver and ` : ''}${(dice(c.rng, n, sides) * times).toLocaleString('en-US')} gold`; } },
    ...['first', 'second'].map((key, i) => ({ key, label: i ? '' : 'Valuables', roll: (c, got) => {
      const taken = Object.values(got).map((x) => String(x).replace(/ \(.*$/, '')), [lo, hi, step] = WORTH[tierOf(o)];
      return `${upper(fresh(c.rng, T.TREASURE.valuables.filter((x) => !taken.includes(upper(x))), ''))} (${(c.rng.int(lo, hi) * step).toLocaleString('en-US')} gp)`;
    } })),
    { key: 'odd', label: 'And', roll: (c, got, now) => fresh(c.rng, T.TREASURE.oddities.map(upper), now) },
    ...(o.magic?.length ? [{ key: 'magic', label: 'Magic', roll: (c) => {
      const pool = o.magic.filter((m) => T.RARITIES[tierOf(o)].includes(m.rarity));
      if (!pool.length) return 'Nothing magical';
      const m = c.rng.pick(pool);
      return `${m.name} (${m.rarity})`;
    } }] : []),
  ],
  weather: (o) => ['Today', 'Tomorrow', 'Day 3', 'Day 4', 'Day 5'].map((label, i) => ({
    key: `d${i}`, label, roll: (c, got) => { const sky = day(c.rng, o, got[`sky${i - 1}`]); got[`sky${i}`] = sky; return dayLine(c.rng, o, sky); },
  })),
};

const context = (period, { rng = Math.random, known } = {}) => ({ rng: rng.pick ? rng : diceFrom(rng), period, known });

/** Roll a whole result. `known` = { npcs, places, factions }: names players know. */
export function rollIdea(kind, { period = 'fantasy', opts = {}, rng, known } = {}) {
  const c = context(period, { rng, known }), got = {};
  const lines = SPECS[kind](opts, period).map((spec) => {
    const text = spec.roll(c, got, '');
    got[spec.key] = text;
    return { key: spec.key, label: spec.label, text, ...(spec.secret ? { secret: true } : {}) };
  });
  return { kind, period, opts: { ...opts }, lines, got };
}

/** Roll one line again and keep the rest, except lines that depend on it. */
export function rerollLine(result, key, { rng, known } = {}) {
  const c = context(result.period, { rng, known }), got = { ...result.got }, specs = SPECS[result.kind](result.opts, result.period);
  const again = new Set([key, ...(specs.find((s) => s.key === key)?.resets || [])]);
  const lines = result.lines.map((line) => {
    const spec = specs.find((s) => s.key === line.key);
    if (!spec || !again.has(line.key)) return line;
    // the person asked for by job, or the place asked for by kind, stays that
    const text = spec.roll(c, got, line.text);
    got[line.key] = text;
    return { ...line, text };
  });
  return { ...result, lines, got };
}

export const lineOf = (result, key) => result.lines.find((l) => l.key === key)?.text || '';

/** A result as Markdown for a note: one bold title, then its lines. */
export function ideaText(result, title = '') {
  const kind = IDEA_KINDS.find(([k]) => k === result.kind)?.[1] || '';
  if (result.kind === 'names') return `Names: ${result.lines.map((l) => l.text).join(', ')}`;
  if (result.lines.length === 1) return `**${title || result.lines[0].label || kind}:** ${result.lines[0].text}`;
  const out = [`**${title || kind}**`];
  let label = '';
  for (const l of result.lines) { label = l.label || label; out.push(`- ${l.label ? `${l.label}: ` : ''}${l.text}`); }
  return out.join('\n');
}

/** A result on one line, for a running list of notes. */
export function ideaLine(result) {
  const kind = IDEA_KINDS.find(([k]) => k === result.kind)?.[1] || '';
  if (result.kind === 'person') return `**${lineOf(result, 'name')}**, ${lowerTrade(lineOf(result, 'job'))}. ${result.lines.slice(2).map((l) => `${l.label}: ${l.text.replace(/[.]$/, '')}`).join('. ')}.`;
  if (result.kind === 'place') return `**${lineOf(result, 'name')}** (${lineOf(result, 'type').toLowerCase()}). ${lineOf(result, 'notice')} Run by ${lineOf(result, 'keeper')} ${lineOf(result, 'now')}`;
  if (result.kind === 'quest') return `**${lineOf(result, 'name').replace(/([^?])$/, '$1:')}** ${lineOf(result, 'ask')} Asked by ${lineOf(result, 'from')}. Reward: ${lineOf(result, 'reward')}. The catch: ${lineOf(result, 'catch')}`;
  if (result.lines.length === 1) return `**${result.lines[0].label}:** ${result.lines[0].text}`;
  const plain = result.kind === 'clue' || result.kind === 'rumor';
  return `**${kind}:** ${result.lines.map((l) => (l.label && !plain ? `${l.label}: ` : '') + (/[.!?]$/.test(l.text) ? l.text : `${l.text}.`)).join(' ')}`;
}

/** What keeping a person, a place or a quest as an entry would save. */
export function ideaEntry(result) {
  const say = (key) => { const t = lineOf(result, key); return /[.!?]$/.test(t) ? t : `${t}.`; };
  if (result.kind === 'person') {
    return {
      name: lineOf(result, 'name'), type: 'npc', fields: { Role: lineOf(result, 'job') },
      blocks: [
        { kind: 'text', text: `${say('look')} ${say('manner')}`, secret: false },
        { kind: 'text', text: `**Wants:** ${say('want')}\n**Hides:** ${say('hide')}${lineOf(result, 'blood') ? `\n**Blood:** ${say('blood')}` : ''}`, secret: true },
      ],
    };
  }
  if (result.kind === 'place') {
    return {
      name: lineOf(result, 'name'), type: 'location', fields: { Kind: lineOf(result, 'type') },
      blocks: [
        { kind: 'text', text: `${say('notice')} Run by ${say('keeper')}`, secret: false },
        { kind: 'text', text: `**When they first came:** ${say('now')}`, secret: true },
      ],
    };
  }
  if (result.kind === 'quest') {
    const { task, known } = result.got, names = [...task.links].sort((a, b) => b.length - a.length);
    const rx = new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/^The /, '[Tt]he ')).join('|'), 'g');
    const link = (text) => (names.length ? text.replace(rx, (said) => (names.includes(said) ? `[[${said}]]` : `[[T${said.slice(1)}|${said}]]`)) : text);
    return {
      name: task.title, type: 'quest',
      fields: { Status: 'Open', 'Given by': known ? `[[${lineOf(result, 'from')}]]` : lineOf(result, 'from'), Where: link(task.where), Reward: lineOf(result, 'reward') },
      blocks: [
        { kind: 'text', text: link(task.ask), secret: false },
        { kind: 'heading', text: 'Steps', secret: false }, { kind: 'text', text: task.steps.map((s) => `- [ ] ${link(s)}`).join('\n'), secret: false },
        { kind: 'heading', text: 'The truth', secret: true }, { kind: 'text', text: lineOf(result, 'catch'), secret: true },
      ],
    };
  }
  return null;
}
