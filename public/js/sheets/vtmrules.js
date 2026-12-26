// Vampire: The Masquerade 5e character rules: the sheet's shape, XP purchases
// and everything the creator (vtmcreator.js) checks. Pure functions over a
// draft and public/systems/vtm5.json, so tests load it in Node. The data file
// carries names, levels, dot costs and restrictions only; rules text, power
// descriptions, dice pools and Rouse costs stay in the books.

export const ATTR_GROUPS = {
  physical: ['strength', 'dexterity', 'stamina'],
  social: ['charisma', 'manipulation', 'composure'],
  mental: ['intelligence', 'wits', 'resolve'],
};
export const ALL_ATTRS = Object.values(ATTR_GROUPS).flat();
export const SKILL_GROUPS = {
  physical: ['Athletics', 'Brawl', 'Craft', 'Drive', 'Firearms', 'Larceny', 'Melee', 'Stealth', 'Survival'],
  social: ['Animal Ken', 'Etiquette', 'Insight', 'Intimidation', 'Leadership', 'Performance', 'Persuasion', 'Streetwise', 'Subterfuge'],
  mental: ['Academics', 'Awareness', 'Finance', 'Investigation', 'Medicine', 'Occult', 'Politics', 'Science', 'Technology'],
};
export const ALL_SKILLS = Object.values(SKILL_GROUPS).flat();
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const lower = (s) => String(s || '').trim().toLowerCase();
const findKey = (items, wanted) => items.find((item) => lower(item) === lower(wanted));
const num = (v) => Number(v) || 0;

export function defaults() {
  return {
    clan: '', generation: 13, bloodPotency: 1, predatorType: '', sire: '',
    ambition: '', desire: '',
    attributes: Object.fromEntries(ALL_ATTRS.map((a) => [a, 1])),
    skills: Object.fromEntries(ALL_SKILLS.map((s) => [s, 0])),
    specialties: [],
    disciplines: [],
    advantages: [],
    convictions: [], touchstones: [],
    hunger: 1, humanity: 7,
    health: { superficial: 0, aggravated: 0 },
    willpower: { superficial: 0, aggravated: 0 },
    xp: { total: 0, spent: 0, ledger: [] },
    notes: '',
  };
}

// ---------- mortals ----------

/** The corebook's four quick templates for mortals: how many attributes and
 *  skills sit at each rating (the rest of the attributes stay at `floor`). */
export const MORTALS = {
  weak: { label: 'Weak mortal', floor: 1, attributes: { 2: 2 }, skills: { 2: 3, 1: 5 } },
  average: { label: 'Average mortal', floor: 1, attributes: { 3: 2, 2: 3 }, skills: { 3: 3, 2: 4, 1: 5 } },
  gifted: { label: 'Gifted mortal', floor: 1, attributes: { 4: 1, 3: 2, 2: 2 }, skills: { 4: 2, 3: 4, 2: 4, 1: 4 } },
  deadly: { label: 'Deadly mortal', floor: 2, attributes: { 5: 2, 4: 2, 3: 2 }, skills: { 5: 1, 4: 3, 3: 5, 2: 6 } },
};

/** What makes a sheet a mortal's: no clan, no generation, no Hunger. */
export const MORTAL_FIELDS = { mortal: true, clan: '', generation: null, predatorType: '', sire: '', bloodPotency: 0, hunger: 0, disciplines: [] };

/** A mortal's sheet from a template. `attributes` and `skills` name what matters
 *  most, best first; everything else falls where the dice put it. */
export function buildMortal({ grade = 'average', attributes = [], skills = [], concept = '' } = {}, rng = Math.random) {
  const plan = MORTALS[grade] || MORTALS.average, d = { ...defaults(), ...MORTAL_FIELDS, concept };
  const order = (first, all) => {
    const rest = all.filter((x) => !first.includes(x));
    for (let i = rest.length - 1; i > 0; i -= 1) { const j = Math.floor(rng() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    return [...first.filter((x) => all.includes(x)), ...rest];
  };
  const deal = (ratings, names, into) => {
    const values = Object.entries(ratings).sort((a, b) => b[0] - a[0]).flatMap(([v, n]) => Array(n).fill(Number(v)));
    values.forEach((v, i) => { into[names[i]] = v; });
  };
  d.attributes = Object.fromEntries(ALL_ATTRS.map((a) => [a, plan.floor]));
  deal(plan.attributes, order(attributes, ALL_ATTRS), d.attributes);
  deal(plan.skills, order(skills, ALL_SKILLS), d.skills);
  return d;
}

export const healthMax = (d) => (d.attributes?.stamina ?? 1) + 3;
export const willpowerMax = (d) => (d.attributes?.composure ?? 1) + (d.attributes?.resolve ?? 1);

// ---------- Blood Potency ----------

// Corebook table, one row per Blood Potency 0-10, in short words of our own:
// surge, mend, power bonus, Rouse re-roll, bane severity, feeding penalty.
// ASCII only: these strings reach cp1252 PDFs.
export const BLOOD_POTENCY = [
  ['None', '1 Superficial', 'None', 'None', 0, 'None'],
  ['Add 1 die', '1 Superficial', 'None', 'Level 1', 1, 'None'],
  ['Add 1 die', '2 Superficial', 'Add 1 die', 'Level 1', 1, 'Animal & bagged: half'],
  ['Add 2 dice', '2 Superficial', 'Add 1 die', 'Level 2 and below', 2, 'Animal & bagged: none'],
  ['Add 2 dice', '3 Superficial', 'Add 2 dice', 'Level 2 and below', 2, 'No animal/bagged; humans -1'],
  ['Add 3 dice', '3 Superficial', 'Add 2 dice', 'Level 3 and below', 3, 'Humans -1; kill below Hunger 2'],
  ['Add 3 dice', '3 Superficial', 'Add 3 dice', 'Level 3 and below', 3, 'Humans -2; kill below Hunger 2'],
  ['Add 4 dice', '3 Superficial', 'Add 3 dice', 'Level 4 and below', 4, 'Humans -2; kill below Hunger 2'],
  ['Add 4 dice', '4 Superficial', 'Add 4 dice', 'Level 4 and below', 4, 'Humans -2; kill below Hunger 3'],
  ['Add 5 dice', '4 Superficial', 'Add 4 dice', 'Level 5 and below', 5, 'Humans -2; kill below Hunger 3'],
  ['Add 5 dice', '5 Superficial', 'Add 5 dice', 'Level 5 and below', 5, 'Humans -3; kill below Hunger 3'],
];

/** The sheet's six Blood Potency boxes for a rating (clamped to the table). */
export function bloodPotencyFields(bp) {
  const [surge, mend, power, rouse, bane, feeding] = BLOOD_POTENCY[Math.max(0, Math.min(10, Math.floor(num(bp))))];
  return { bloodSurge: surge, mendAmount: mend, powerBonus: power, rouseReroll: rouse, baneSeverity: String(bane), feedingPenalty: feeding };
}

// ---------- XP purchases (the sheet editor's Spend XP assistant) ----------

export const XP_SPEND_TYPES = {
  attribute: { label: 'Attribute', multiplier: 5, rating: true },
  skill: { label: 'Skill', multiplier: 3, rating: true },
  clanDiscipline: { label: 'In-clan discipline', multiplier: 5, rating: true },
  otherDiscipline: { label: 'Out-of-clan discipline', multiplier: 7, rating: true },
  caitiffDiscipline: { label: 'Caitiff discipline', multiplier: 6, rating: true },
  bloodPotency: { label: 'Blood Potency', multiplier: 10, rating: true },
  specialty: { label: 'Specialty', fixed: 3 },
  advantage: { label: 'Advantage dot', fixed: 3 },
  ritual: { label: 'Blood Sorcery ritual', multiplier: 3, level: true },
  formula: { label: 'Thin-blood formula', multiplier: 3, level: true },
  manual: { label: 'Other / storyteller-approved', manual: true },
};

export function xpSpendCost(kind, rating = 1, manualCost = 0) {
  const rule = XP_SPEND_TYPES[kind];
  if (!rule) throw new Error('Choose an XP spend type.');
  if (rule.manual) return Math.max(1, Math.floor(Number(manualCost) || 0));
  if (rule.fixed) return rule.fixed;
  const next = Math.max(1, Math.floor(Number(rating) || 1));
  return next * rule.multiplier;
}

/** Record and apply one V5 XP purchase. One rating dot is bought per entry. */
export function spendXp(data, spec) {
  const kind = spec?.kind;
  const rule = XP_SPEND_TYPES[kind];
  if (!rule) throw new Error('Choose what the XP buys.');
  data.xp ??= { total: 0, spent: 0, ledger: [] };
  data.xp.ledger ??= [];

  let target = String(spec.target || '').trim();
  let before = null, after = null;
  if (kind === 'attribute') {
    data.attributes ??= {};
    const key = findKey(ALL_ATTRS, target);
    if (!key) throw new Error('Enter an attribute name from the sheet.');
    before = Number(data.attributes?.[key] || 0); after = before + 1; target = cap(key);
    if (after > 5) throw new Error(`${target} is already at 5.`);
  } else if (kind === 'skill') {
    data.skills ??= {};
    const key = findKey(ALL_SKILLS, target);
    if (!key) throw new Error('Enter a skill name from the sheet.');
    before = Number(data.skills?.[key] || 0); after = before + 1; target = key;
    if (after > 5) throw new Error(`${target} is already at 5.`);
  } else if (['clanDiscipline', 'otherDiscipline', 'caitiffDiscipline'].includes(kind)) {
    if (!target) throw new Error('Name the discipline.');
    const disc = (data.disciplines || []).find((item) => lower(item.name) === lower(target));
    before = Number(disc?.rating || 0); after = before + 1;
    if (after > 5) throw new Error(`${target} is already at 5.`);
  } else if (kind === 'bloodPotency') {
    target = 'Blood Potency'; before = Number(data.bloodPotency || 0); after = before + 1;
    if (after > 10) throw new Error('Blood Potency is already at 10.');
  } else if (kind === 'specialty') {
    if (!target) throw new Error('Use “Skill: Specialty” so the sheet knows where to put it.');
    const parts = target.split(':');
    if (parts.length < 2 || !parts.slice(1).join(':').trim()) throw new Error('Use “Skill: Specialty”.');
    const skill = findKey(ALL_SKILLS, parts[0]);
    if (!skill) throw new Error('Use a skill name from the sheet before the colon.');
    target = `${skill}: ${parts.slice(1).join(':').trim()}`;
  } else if (kind === 'advantage') {
    if (!target) throw new Error('Name the advantage.');
    const adv = (data.advantages || []).find((item) => !item.flaw && lower(item.name) === lower(target));
    before = Number(adv?.dots || 0); after = before + 1;
    if (after > 5) throw new Error(`${target} is already at 5 dots.`);
  } else if (kind === 'ritual' || kind === 'formula') {
    if (!target) throw new Error(`Name the ${kind}.`);
    after = Math.max(1, Math.min(5, Math.floor(Number(spec.rating) || 1)));
  } else if (!target) target = 'Storyteller-approved spend';

  const ratingForCost = rule.rating ? after : rule.level ? after : 1;
  const cost = xpSpendCost(kind, ratingForCost, spec.manualCost);
  const total = Math.max(0, Number(data.xp.total) || 0);
  const spent = Math.max(0, Number(data.xp.spent) || 0);
  if (cost > total - spent) throw new Error(`That costs ${cost} XP; only ${Math.max(0, total - spent)} XP is available.`);

  if (kind === 'attribute') data.attributes[findKey(ALL_ATTRS, target)] = after;
  else if (kind === 'skill') data.skills[findKey(ALL_SKILLS, target)] = after;
  else if (['clanDiscipline', 'otherDiscipline', 'caitiffDiscipline'].includes(kind)) {
    data.disciplines ??= [];
    let disc = data.disciplines.find((item) => lower(item.name) === lower(target));
    if (!disc) { disc = { name: target, rating: 0, powers: [] }; data.disciplines.push(disc); }
    disc.rating = after;
  } else if (kind === 'bloodPotency') data.bloodPotency = after;
  else if (kind === 'specialty') {
    const [skill, ...rest] = target.split(':');
    data.specialties ??= [];
    data.specialties.push({ skill: skill.trim(), name: rest.join(':').trim() });
  } else if (kind === 'advantage') {
    data.advantages ??= [];
    let adv = data.advantages.find((item) => !item.flaw && lower(item.name) === lower(target));
    if (!adv) { adv = { name: target, dots: 0, flaw: false, desc: '' }; data.advantages.push(adv); }
    adv.dots = after;
  }

  const detail = rule.rating ? `${before} → ${after}` : rule.level ? `level ${after}` : '';
  const entry = {
    at: new Date().toISOString(), kind, target, before, after, cost,
    label: `${rule.label}: ${target}${detail ? ` (${detail})` : ''}`,
  };
  data.xp.spent = spent + cost;
  data.xp.ledger.push(entry);
  if (data.xp.ledger.length > 100) data.xp.ledger.splice(0, data.xp.ledger.length - 100);
  return entry;
}

// ======================================================================
// Character creation
// ======================================================================
// The draft is plain JSON (the wizard keeps it in sessionStorage): names, not
// data objects, so a resumed draft always reads the current data file.

const nameOf = (v) => (typeof v === 'string' ? v : v?.name || '');

export const clanOf = (d, data) => data.clans.find((c) => c.name === nameOf(d.clan)) || null;
export const ageOf = (d, data) => data.ages.find((a) => a.key === d.age) || null;
export const disciplineOf = (data, name) => data.disciplines.find((x) => x.name === name) || null;
export const catalogItem = (data, name) => data.advantages.find((a) => a.name === name) || null;
export const thinBlooded = (d, data) => !!clanOf(d, data)?.thinBlood;

/** Ages a clan may start at: thin-bloods are childer, 14th to 16th generation. */
export function agesFor(clan, data) {
  return data.ages.filter((a) => !clan?.thinBlood || a.thinBloodGenerations);
}
export function generationsFor(age, clan) {
  if (!age) return [];
  return clan?.thinBlood ? age.thinBloodGenerations || [] : age.generations;
}
/** The usual pick: 13th for younger Kindred, 11th for ancillae, 14th for thin-bloods. */
export function defaultGeneration(age, clan) {
  const gens = generationsFor(age, clan);
  return clan?.thinBlood ? gens[0] : gens.at(-1);
}

// ---------- attributes and skills: placing a fixed set of ratings ----------

const counts = (values) => {
  const c = {};
  for (const v of values) if (v > 0) c[v] = (c[v] || 0) + 1;
  return c;
};

/** How many of each rating are still unplaced. */
export function quotaLeft(map, spread) {
  const used = counts(Object.values(map || {}));
  return Object.fromEntries(Object.entries(spread).map(([v, n]) => [v, n - (used[v] || 0)]));
}

// Attributes are placed strongest first, then the weakest, then the threes;
// the twos fill whatever is left.
export const ATTRIBUTE_ORDER = [4, 1, 3, 2];
export const skillOrder = (spread) => Object.keys(spread).map(Number).sort((a, b) => b - a);

/** The rating a click places next: the pen if it has some left, else the next in order. */
export function nextValue(map, spread, order, pen) {
  const left = quotaLeft(map, spread);
  if (pen && left[pen] > 0) return pen;
  return order.find((v) => left[v] > 0) ?? null;
}

/** Click on a trait: clear it if rated, else give it the next rating. Returns the new pen. */
export function placeValue(map, key, spread, order, pen, { fillTwos = false } = {}) {
  if (num(map[key]) > 0) { map[key] = 0; return nextValue(map, spread, order, pen); }
  const v = nextValue(map, spread, order, pen);
  if (v == null) return null;
  map[key] = v;
  if (fillTwos) {
    const left = quotaLeft(map, spread), open = Object.keys(map).filter((k) => !num(map[k]));
    if (open.length && Object.entries(left).every(([r, n]) => (r === '2' ? n === open.length : n === 0))) for (const k of open) map[k] = 2;
  }
  return nextValue(map, spread, order, v);
}

export function spreadError(map, spread, label) {
  const left = quotaLeft(map, spread);
  const extra = Object.keys(counts(Object.values(map || {}))).filter((v) => !(v in spread));
  if (extra.length || Object.values(left).some((n) => n < 0)) return `Some ${label} have ratings this spread doesn't use. Reset and place them again.`;
  const missing = Object.entries(left).filter(([, n]) => n > 0).sort((a, b) => b[0] - a[0]);
  if (missing.length) return `Still to place: ${missing.map(([v, n]) => `${n} at ${v}`).join(', ')}.`;
  return null;
}

export const attributeError = (d, data) => spreadError(d.attributes || {}, data.attributeSpread, 'attributes');
export const skillSpread = (d, data) => data.skillDistributions[d.skillDist]?.spread || null;
export function skillError(d, data) {
  const spread = skillSpread(d, data);
  if (!spread) return 'Pick a skill distribution.';
  return spreadError(d.skills || {}, spread, 'skills');
}

/** Specialties from the skills step: one for each rated Academics, Craft, Performance and Science, plus one free. */
export function specialtyError(d, data) {
  const skills = d.skills || {}, list = d.specialties || [];
  for (const sp of list) {
    if (sp.free && !sp.skill) return 'Choose the skill for your free specialty.';
    if (!ALL_SKILLS.includes(sp.skill)) return 'A specialty names a skill that isn’t on the sheet.';
    if (!num(skills[sp.skill])) return `${sp.skill} has no dots, so it can’t have a specialty yet.`;
    if (!String(sp.name || '').trim()) return `Name your ${sp.skill} specialty.`;
  }
  const keys = list.map((sp) => `${sp.skill}:${lower(sp.name)}`);
  if (new Set(keys).size !== keys.length) return 'Two specialties are the same.';
  const required = data.requiredSpecialties.filter((s) => num(skills[s]) > 0);
  for (const s of required) if (!list.some((sp) => sp.skill === s && !sp.free)) return `${s} needs a specialty of its own.`;
  const free = list.filter((sp) => sp.free).length;
  if (free !== data.freeSpecialties) return 'Choose your free specialty.';
  if (list.filter((sp) => !sp.free).some((sp) => !data.requiredSpecialties.includes(sp.skill))) return 'Only Academics, Craft, Performance and Science get a specialty of their own; use the free one for another skill.';
  return null;
}

// ---------- age and generation ----------

export function ageError(d, data) {
  const clan = clanOf(d, data), age = ageOf(d, data);
  if (!age) return 'Choose how long ago they were Embraced.';
  if (!agesFor(clan, data).includes(age)) return `${clan?.name || 'This clan'} can’t start as ${age.label.toLowerCase()}.`;
  if (!generationsFor(age, clan).includes(num(d.generation))) return 'Choose a generation.';
  return null;
}

/** Blood Potency before the predator type. */
export const baseBloodPotency = (d, data) => (thinBlooded(d, data) ? 0 : ageOf(d, data)?.bloodPotency ?? 1);

// ---------- predator type ----------

export const predatorOf = (d, data) => data.predatorTypes.find((p) => p.name === nameOf(d.predator)) || null;
/** Thin-bloods and childer may start without a predator type. */
export const predatorOptional = (d, data) => thinBlooded(d, data) || d.age === 'childe';

export function predatorStatus(p, d, data) {
  const clan = clanOf(d, data);
  if (clan && p.notClans?.includes(clan.name)) return `Not for the ${clan.name}`;
  if (p.maxBloodPotency != null && baseBloodPotency(d, data) > p.maxBloodPotency) return `Needs Blood Potency ${p.maxBloodPotency} or less`;
  return '';
}

/** The predator type's Discipline choices; thin-bloods get none. */
export function predatorDisciplines(p, d, data) {
  if (!p || thinBlooded(d, data)) return [];
  const clan = clanOf(d, data);
  return p.disciplines.map((x) => {
    const name = nameOf(x), clans = x.clans;
    return { name, reason: clans && !clans.includes(clan?.name) ? `${clans.join(' or ')} only` : '' };
  });
}

/** The specialty the predator type adds, or the skill dot it gives instead. */
export function predatorSpecialty(d, data) {
  const p = predatorOf(d, data), sp = p?.specialties[num(d.predSpecialty)];
  if (!sp) return null;
  const name = sp.name || String(d.predSpecialtyName || '').trim();
  const rated = num(d.skills?.[sp.skill]) > 0;
  // A specialty in a skill with no dots becomes a dot in it instead. Academics,
  // Craft, Performance and Science then need a specialty anyway, so it stays.
  return { skill: sp.skill, name, hint: sp.hint || '', dot: !rated, keep: rated || data.requiredSpecialties.includes(sp.skill) };
}

export function predatorError(d, data) {
  if (d.predator === 'none') return predatorOptional(d, data) ? null : 'Only thin-bloods and childer can start without a predator type.';
  const p = predatorOf(d, data);
  if (!p) return predatorOptional(d, data) ? 'Pick how they hunt, or no predator type.' : 'Pick how they hunt.';
  const blocked = predatorStatus(p, d, data);
  if (blocked) return `${p.name}: ${blocked.toLowerCase()}.`;
  const sp = predatorSpecialty(d, data);
  if (!sp) return 'Choose the predator type’s specialty.';
  if (sp.keep && !sp.name) return `Name the ${sp.skill} specialty (${sp.hint}).`;
  const discs = predatorDisciplines(p, d, data);
  if (discs.length && !discs.some((x) => x.name === d.predDiscipline && !x.reason)) return 'Choose the predator type’s Discipline dot.';
  for (const [i, g] of p.grants.entries()) {
    if (g.choose && !g.choose[d.predChoose?.[i]]) return `Choose one: ${g.choose.map(grantLabel).join(' or ')}.`;
    if (g.distribute) {
      const split = d.predDistribute?.[i] || {};
      const total = Object.values(split).reduce((s, v) => s + num(v), 0);
      if (total !== g.distribute) return `Share ${g.distribute} dots between ${g.label || g.among.join(' and ')} (${total} so far).`;
      for (const [name, dots] of Object.entries(split)) {
        const item = catalogItem(data, name);
        if (!g.among.includes(name)) return `${name} isn’t one of this predator type’s choices.`;
        if (num(dots) && item && (dots < item.dots[0] || dots > item.dots[1])) return `${name} can’t have ${dots} dot${dots === 1 ? '' : 's'}.`;
      }
    }
  }
  return null;
}

export const grantLabel = (g) => (g.note ? `${g.name} (${g.note})` : g.name);

/** Advantages the character gets for free: the predator type's and the Caitiff's Suspect flaw. */
export function grantedAdvantages(d, data) {
  const out = [];
  if (clanOf(d, data)?.caitiff) out.push({ name: 'Suspect', dots: 1, flaw: true, from: 'Caitiff' });
  const p = d.predator === 'none' ? null : predatorOf(d, data);
  if (p) p.grants.forEach((g, i) => {
    if (g.choose) { const opt = g.choose[d.predChoose?.[i]]; if (opt) out.push({ ...opt, flaw: !!opt.flaw, from: p.name }); }
    else if (g.distribute) {
      for (const name of g.among) { const dots = num(d.predDistribute?.[i]?.[name]); if (dots > 0) out.push({ name, dots, flaw: !!g.flaw, from: p.name }); }
    } else out.push({ ...g, flaw: !!g.flaw, from: p.name });
  });
  return out;
}

export function humanityOf(d, data) {
  const p = d.predator === 'none' ? null : predatorOf(d, data);
  return 7 + num(p?.humanity) + num(ageOf(d, data)?.humanity);
}

export function bloodPotencyOf(d, data) {
  if (thinBlooded(d, data)) return 0; // thin blood can't thicken past 0
  const p = d.predator === 'none' ? null : predatorOf(d, data);
  return baseBloodPotency(d, data) + num(p?.bloodPotency);
}

// ---------- disciplines ----------

/** Disciplines the two Embrace dots may go to. */
export function embraceDisciplines(d, data) {
  const clan = clanOf(d, data);
  if (!clan || clan.thinBlood) return [];
  if (clan.caitiff) return data.disciplines.filter((x) => !x.thinBlood).map((x) => x.name);
  return clan.disciplines;
}

const thinMerit = (d, name) => (d.thinMerits || []).includes(name);

/** Ratings at the end of creation: two dots and one from the Embrace, one from
 *  the predator type, or for thin-bloods whatever their merits grant. */
export function disciplinePlan(d, data) {
  const clan = clanOf(d, data);
  const plan = [];
  const add = (name, dots, from) => {
    if (!name || !disciplineOf(data, name)) return;
    let row = plan.find((x) => x.name === name);
    if (!row) plan.push(row = { name, rating: 0, from: [], inClan: !!clan && (clan.caitiff || clan.disciplines.includes(name)) });
    row.rating = Math.min(5, row.rating + dots);
    row.from.push(from);
  };
  if (!clan) return plan;
  if (clan.thinBlood) {
    if (thinMerit(d, 'Thin-blood Alchemist')) add('Thin-Blood Alchemy', 1, 'Thin-blood Alchemist');
    if (thinMerit(d, 'Discipline Affinity')) add(d.affinity, 1, 'Discipline Affinity');
    return plan;
  }
  const options = embraceDisciplines(d, data);
  if (options.includes(d.discPrimary)) add(d.discPrimary, 2, 'Embrace');
  if (options.includes(d.discSecondary) && d.discSecondary !== d.discPrimary) add(d.discSecondary, 1, 'Embrace');
  const p = d.predator === 'none' ? null : predatorOf(d, data);
  if (p && predatorDisciplines(p, d, data).some((x) => x.name === d.predDiscipline && !x.reason)) add(d.predDiscipline, 1, 'Predator type');
  return plan;
}

const ratingIn = (plan, name) => plan.find((x) => x.name === name)?.rating || 0;
export const pickedPowers = (d) => new Set(Object.values(d.powers || {}).flat());

/** Why a power can't be taken now ('' when it can). */
export function powerStatus(power, discName, plan, chosen) {
  if (power.level > ratingIn(plan, discName)) return `Needs ${discName} ${power.level}`;
  if (power.amalgam && ratingIn(plan, power.amalgam[0]) < power.amalgam[1]) return `Needs ${power.amalgam[0]} ${power.amalgam[1]}`;
  for (const req of power.prereq || []) {
    const any = Array.isArray(req) ? req : [req];
    if (!any.some((n) => chosen.has(n))) return `Needs ${any.join(' or ')}`;
  }
  return '';
}

/** Drops picks the current plan no longer allows, including powers whose prerequisite went. */
export function prunePowers(d, data) {
  const plan = disciplinePlan(d, data);
  const powers = d.powers || {};
  let changed = true;
  while (changed) {
    changed = false;
    for (const name of Object.keys(powers)) {
      const disc = disciplineOf(data, name), rating = ratingIn(plan, name);
      const before = powers[name] || [];
      let kept = rating ? before.filter((p, i) => before.indexOf(p) === i) : [];
      const chosen = new Set(Object.values(powers).flat());
      kept = kept.filter((n) => { const pw = disc?.powers.find((x) => x.name === n); return pw && !powerStatus(pw, name, plan, chosen); }).slice(0, rating);
      if (kept.length !== before.length) changed = true;
      if (kept.length) powers[name] = kept; else delete powers[name];
    }
  }
  d.powers = powers;
  const rituals = ratingIn(plan, 'Blood Sorcery') ? data.rituals : [];
  if (d.ritual && !rituals.some((r) => r.name === d.ritual && r.level === 1)) d.ritual = '';
  if (d.ceremony && !ceremonyOptions(d, data).some((c) => c.name === d.ceremony)) d.ceremony = '';
  return d;
}

/** Level 1 Ceremonies whose prerequisite power the character has. */
export function ceremonyOptions(d, data) {
  const chosen = pickedPowers(d);
  return data.ceremonies.filter((c) => c.level === 1 && chosen.has(c.prereq));
}

export function disciplineError(d, data) {
  const clan = clanOf(d, data);
  if (!clan) return 'Pick a clan first.';
  if (clan.thinBlood) {
    if (thinMerit(d, 'Discipline Affinity')) {
      const ok = data.disciplines.some((x) => x.name === d.affinity && !x.thinBlood);
      if (!ok) return 'Choose the Discipline your Discipline Affinity merit gives.';
    }
  } else {
    const options = embraceDisciplines(d, data);
    if (!options.includes(d.discPrimary)) return 'Choose the Discipline that gets two dots.';
    if (!options.includes(d.discSecondary) || d.discSecondary === d.discPrimary) return 'Choose a different Discipline for the third dot.';
  }
  const plan = disciplinePlan(d, data), chosen = pickedPowers(d);
  for (const row of plan) {
    const disc = disciplineOf(data, row.name), picks = d.powers?.[row.name] || [];
    const word = row.name === 'Thin-Blood Alchemy' ? 'formula' : 'power';
    if (picks.length !== row.rating) return `Choose ${row.rating} ${row.name} ${word}${row.rating === 1 ? '' : 's'} (${picks.length} so far).`;
    if (new Set(picks).size !== picks.length) return `Choose different ${row.name} ${word}s.`;
    for (const n of picks) {
      const pw = disc.powers.find((x) => x.name === n);
      const why = pw ? powerStatus(pw, row.name, plan, chosen) : 'Unknown';
      if (why) return `${n}: ${why.toLowerCase()}.`;
    }
  }
  for (const name of Object.keys(d.powers || {})) if ((d.powers[name] || []).length && !ratingIn(plan, name)) return `${name} has powers but no dots. Clear them.`;
  if (ratingIn(plan, 'Blood Sorcery') && !data.rituals.some((r) => r.name === d.ritual && r.level === 1)) return 'Blood Sorcery starts with one level 1 ritual: choose it.';
  if (d.ceremony && !ceremonyOptions(d, data).some((c) => c.name === d.ceremony)) return 'That Ceremony needs its prerequisite power.';
  return null;
}

// ---------- advantages and flaws ----------

export function advantageBudget(d, data) {
  const age = ageOf(d, data);
  const picks = d.merits || [];
  return {
    adv: data.advantagePoints + num(age?.advantages),
    flaw: data.flawPoints + num(age?.flaws),
    spentAdv: picks.filter((m) => !m.flaw).reduce((s, m) => s + num(m.dots), 0),
    spentFlaw: picks.filter((m) => m.flaw).reduce((s, m) => s + num(m.dots), 0),
  };
}

const AGE_RANK = { childe: 0, neonate: 1, ancilla: 2 };

/** Dots of this catalog item the predator type or clan already gives (bought dots join them on the sheet). */
export function grantedDotsFor(item, d, data) {
  return grantedAdvantages(d, data).filter((g) => g.name === item.name && !g.note && !!g.flaw === !!item.flaw).reduce((s, g) => s + num(g.dots), 0);
}

/** Why a catalog advantage can't be taken ('' when it can). `skip` is the pick being edited. */
export function advantageStatus(item, d, data, skip = null) {
  const clan = clanOf(d, data);
  if (item.clans && !item.clans.includes(clan?.name)) return `${item.clans.join(' or ')} only`;
  if (item.notClans?.includes(clan?.name)) return `Not for the ${clan.name}`;
  if (item.noThinBlood && clan?.thinBlood) return 'Not for thin-bloods at creation';
  if (item.minAge && (AGE_RANK[d.age] ?? 0) < AGE_RANK[item.minAge]) return `Ancillae only`;
  if (item.maxBloodPotency != null && bloodPotencyOf(d, data) > item.maxBloodPotency) return `Blood Potency ${item.maxBloodPotency} or less`;
  if (item.noDisciplines?.some((n) => disciplinePlan(d, data).some((x) => x.name === n))) return `Not with ${item.noDisciplines.join(' or ')}`;
  const granted = grantedAdvantages(d, data);
  const others = [...(d.merits || []).filter((m) => m !== skip), ...granted];
  const given = granted.find((g) => g.name === item.name && !g.note);
  if (given && !item.repeat && item.dots[0] === item.dots[1]) return `Already yours (${given.from})`;
  if (item.needs) {
    const [need, dots] = item.needs;
    const have = others.filter((m) => m.name === need && !m.flaw).reduce((s, m) => s + num(m.dots), 0);
    if (have < dots) return `Needs ${need} ${dots}`;
  }
  if (item.excl) {
    const clash = others.find((m) => m.name !== item.name && catalogItem(data, m.name)?.excl === item.excl);
    if (clash) return `Not with ${clash.name}`;
  }
  return '';
}

export function advantageError(d, data) {
  const picks = d.merits || [];
  for (const m of picks) {
    if (!String(m.name || '').trim()) return 'Name every custom advantage and flaw.';
    if (m.custom) { if (!(num(m.dots) >= 1 && num(m.dots) <= 5)) return `${m.name} needs 1 to 5 dots.`; continue; }
    const item = catalogItem(data, m.name);
    if (!item) return `${m.name} isn’t in the list any more. Remove it.`;
    if (!!item.flaw !== !!m.flaw) return `${m.name} is a ${item.flaw ? 'flaw' : 'merit'}.`;
    if (num(m.dots) < item.dots[0] || num(m.dots) > item.dots[1]) return `${m.name} can’t have ${m.dots} dot${m.dots === 1 ? '' : 's'}.`;
    const why = advantageStatus(item, d, data, m);
    if (why) return `${m.name}: ${why.toLowerCase()}.`;
    if (item.noteRequired && !String(m.note || '').trim()) return `${m.name}: write ${item.noteRequired}.`;
    if (!item.repeat && picks.filter((x) => x.name === m.name).length > 1) return `${m.name} is listed twice.`;
    const given = item.repeat ? 0 : grantedDotsFor(item, d, data);
    if (given && num(m.dots) + given > item.dots[1]) return `${m.name} already has ${given} dot${given === 1 ? '' : 's'} from your predator type: buy at most ${item.dots[1] - given} more.`;
  }
  const b = advantageBudget(d, data);
  if (b.spentAdv !== b.adv) return `Spend exactly ${b.adv} dots on advantages (${b.spentAdv} so far).`;
  if (b.spentFlaw !== b.flaw) return `Take exactly ${b.flaw} dots of flaws (${b.spentFlaw} so far).`;
  return null;
}

/** Thin-bloods take one to three thin-blood merits and as many thin-blood flaws. */
export function thinBloodError(d, data) {
  const merits = d.thinMerits || [], flaws = d.thinFlaws || [];
  if (merits.length < 1 || merits.length > 3) return 'Take one to three thin-blood merits.';
  if (flaws.length !== merits.length) return `Take as many thin-blood flaws as merits (${merits.length}).`;
  const all = [...data.thinBloodMerits.filter((x) => merits.includes(x.name)), ...data.thinBloodFlaws.filter((x) => flaws.includes(x.name))];
  if (all.length !== merits.length + flaws.length) return 'Some thin-blood choices aren’t in the list any more.';
  for (const x of all) {
    const clash = x.excl && all.find((y) => y !== x && y.excl === x.excl);
    if (clash) return `${x.name} and ${clash.name} can’t go together.`;
  }
  return null;
}

// ---------- convictions ----------

export function convictionError(d) {
  const list = (d.convictions || []).filter((c) => String(c.text || '').trim() || String(c.touchstone || '').trim());
  if (!list.length) return 'Write at least one conviction.';
  if (list.length > 3) return 'Keep it to three convictions.';
  if (list.some((c) => !String(c.text || '').trim())) return 'Every touchstone needs its conviction.';
  if (list.some((c) => !String(c.touchstone || '').trim())) return 'Every conviction needs a touchstone: a living mortal who stands for it.';
  return null;
}

// ---------- the finished sheet ----------

const powerRows = (data, name, picks) => {
  const disc = disciplineOf(data, name);
  return picks.map((n) => disc?.powers.find((p) => p.name === n)).filter(Boolean)
    .sort((a, b) => a.level - b.level)
    .map((p) => ({ name: p.name, level: p.level, desc: '', wikiUrl: disc.wikiUrl }));
};

/** The sheet block's data for a finished draft. Checks nothing: run the steps' validations first. */
export function buildCharacter(draft, data) {
  const d = JSON.parse(JSON.stringify(draft));
  prunePowers(d, data);
  const clan = clanOf(d, data), age = ageOf(d, data);
  const p = d.predator === 'none' ? null : predatorOf(d, data);
  const out = defaults();
  const bp = bloodPotencyOf(d, data);
  Object.assign(out, {
    clan: clan?.name || '', generation: num(d.generation) || 13, bloodPotency: bp,
    predatorType: p?.name || '', sire: (d.sire || '').trim(), ambition: (d.ambition || '').trim(), desire: (d.desire || '').trim(),
    humanity: Math.max(0, Math.min(10, humanityOf(d, data))),
    ...bloodPotencyFields(bp),
  });
  for (const key of ['concept', 'chronicle', 'sect', 'tenets', 'trueAge', 'apparentAge', 'dateOfBirth', 'dateOfDeath', 'appearance', 'features', 'history']) {
    const v = String(d[key] ?? '').trim();
    if (v) out[key] = v;
  }
  for (const a of ALL_ATTRS) out.attributes[a] = Math.max(1, num(d.attributes?.[a]));
  for (const s of ALL_SKILLS) out.skills[s] = num(d.skills?.[s]);
  out.specialties = (d.specialties || []).filter((sp) => num(d.skills?.[sp.skill]) > 0 && String(sp.name || '').trim())
    .map((sp) => ({ skill: sp.skill, name: sp.name.trim() }));
  const psp = p ? predatorSpecialty(d, data) : null;
  if (psp) {
    if (psp.dot) out.skills[psp.skill] = Math.min(5, out.skills[psp.skill] + 1);
    if (psp.keep && psp.name && !out.specialties.some((sp) => sp.skill === psp.skill && lower(sp.name) === lower(psp.name))) out.specialties.push({ skill: psp.skill, name: psp.name });
  }

  out.disciplines = disciplinePlan(d, data).map((row) => ({ name: row.name, rating: row.rating, powers: powerRows(data, row.name, d.powers?.[row.name] || []) }));
  const rituals = [];
  const ritual = data.rituals.find((r) => r.name === d.ritual);
  if (ritual && out.disciplines.some((x) => x.name === 'Blood Sorcery')) rituals.push({ name: ritual.name, level: ritual.level, desc: '' });
  const ceremony = ceremonyOptions(d, data).find((c) => c.name === d.ceremony);
  if (ceremony) rituals.push({ name: ceremony.name, level: ceremony.level, desc: '' });
  if (rituals.length) out.rituals = rituals;

  // Advantages: the predator type's and the clan's first, merged when they
  // name the same thing (Trapdoor's second Haven dot), then the GM's picks.
  const adv = [];
  for (const g of grantedAdvantages(d, data)) {
    const name = grantLabel(g), same = adv.find((x) => x.name === name && x.flaw === g.flaw);
    if (same) same.dots = Math.min(5, same.dots + g.dots);
    else adv.push({ name, dots: g.dots, flaw: g.flaw, desc: '' });
  }
  for (const m of d.merits || []) {
    // Dots bought on top of a granted background join it: Herd 2 from Cleaver plus one more is Herd 3.
    const name = m.note?.trim() ? `${m.name} (${m.note.trim()})` : m.name.trim(), same = adv.find((x) => x.name === name && x.flaw === !!m.flaw);
    if (same) same.dots = Math.min(5, same.dots + num(m.dots));
    else adv.push({ name, dots: num(m.dots), flaw: !!m.flaw, desc: '' });
  }
  if (clan?.thinBlood) {
    for (const n of d.thinMerits || []) adv.push({ name: n, dots: 0, flaw: false, desc: '' });
    for (const n of d.thinFlaws || []) adv.push({ name: n, dots: 0, flaw: true, desc: '' });
  }
  out.advantages = adv;

  const conv = (d.convictions || []).filter((c) => String(c.text || '').trim());
  out.convictions = conv.map((c) => c.text.trim());
  out.touchstones = conv.map((c) => ({ name: String(c.touchstone || '').trim(), conviction: c.text.trim(), desc: String(c.desc || '').trim() }));

  out.xp = { total: num(age?.xp), spent: 0, ledger: [] };
  const bane = String(d.bane || '').trim();
  const compulsion = clan?.compulsion ? `Compulsion: ${clan.compulsion}` : '';
  out.bane = [bane, compulsion && !lower(bane).includes(lower(clan.compulsion)) ? compulsion : ''].filter(Boolean).join('\n');
  if (!out.bane) delete out.bane;

  const notes = [];
  if (age) notes.push(`${age.label}: ${age.embraced.charAt(0).toLowerCase()}${age.embraced.slice(1)}.${age.xp ? ` Starts with ${age.xp} XP to spend (Spend XP in the sheet editor).` : ''}`);
  if (ritual && rituals.some((r) => r.name === ritual.name)) notes.push(`Blood Sorcery ritual: ${ritual.name} (level ${ritual.level})`);
  if (ceremony) notes.push(`Oblivion Ceremony: ${ceremony.name} (level ${ceremony.level})`);
  if (String(d.notes || '').trim()) notes.push(d.notes.trim());
  out.notes = notes.join('\n');
  return out;
}

/** Every remaining problem, step by step, for the review page. */
export function creationIssues(d, data) {
  const thin = thinBlooded(d, data);
  const checks = [
    ['Clan', () => (clanOf(d, data) ? null : 'Pick a clan.')],
    ['Attributes', () => attributeError(d, data)],
    ['Skills', () => skillError(d, data) || specialtyError(d, data)],
    ['Age & generation', () => ageError(d, data)],
    ['Predator type', () => predatorError(d, data)],
    ...(thin ? [['Thin-blood merits & flaws', () => thinBloodError(d, data)]] : []),
    ['Disciplines', () => disciplineError(d, data)],
    ['Advantages & flaws', () => advantageError(d, data)],
    ['Convictions', () => convictionError(d)],
    ['Who they are', () => (String(d.name || '').trim() ? null : 'Give the character a name.')],
  ];
  return checks.map(([step, check]) => [step, check()]).filter(([, msg]) => msg);
}
