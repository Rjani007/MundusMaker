// Call of Cthulhu 7e creation rules, pure (no DOM, no imports): the wizard
// (coccreator.js), the sheet (coc7.js) and the tests share them. Names and
// numbers come from systems/coc7.json; neither file carries rules text.

export const CHARS = ['STR', 'CON', 'SIZ', 'DEX', 'APP', 'INT', 'POW', 'EDU'];
export const CHAR_NAMES = { STR: 'Strength', CON: 'Constitution', SIZ: 'Size', DEX: 'Dexterity', APP: 'Appearance', INT: 'Intelligence', POW: 'Power', EDU: 'Education' };
export const METHODS = [['quick', 'Quick-fire'], ['roll', 'Roll'], ['points', 'Point buy'], ['manual', 'Type your own']];

const num = (v) => Number(v) || 0;
const sum = (list) => list.reduce((a, b) => a + num(b), 0);
const dice = (n, sides, rng) => { let s = 0; for (let i = 0; i < n; i++) s += 1 + Math.floor(rng() * sides); return s; };
const pickOne = (list, rng) => list[Math.floor(rng() * list.length)];
const shuffled = (list, rng) => list.map((v) => [rng(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
const counts = (list) => list.reduce((m, v) => m.set(v, (m.get(v) || 0) + 1), new Map());
export const isModern = (era) => /modern/i.test(era || '');

/** An empty sheet. Every later key is additive: older sheets are read over it. */
export function defaults() {
  return {
    era: '1920s', age: 30, player: '', sex: '', residence: '', birthplace: '', ownLanguage: '',
    characteristics: { STR: 50, CON: 50, SIZ: 50, DEX: 50, APP: 50, INT: 50, POW: 50, EDU: 50 },
    occupation: { name: '', creditRange: [0, 99] },
    luck: 50,
    hp: { max: 10, current: 10 }, mp: { max: 10, current: 10 },
    san: { start: 50, current: 50, max: 99 },
    majorWound: false, unconscious: false, dying: false, tempInsane: false, indefInsane: false,
    build: 0, damageBonus: '0', move: 8, dodge: 25,
    skills: [], weapons: [], gear: [], fellows: [],
    cash: '', spendingLevel: '', assets: '',
    backstory: { description: '', ideology: '', significantPeople: '', meaningfulLocations: '', treasuredPossessions: '', traits: '', injuries: '', phobias: '', tomes: '', encounters: '', story: '' },
    development: { log: [] },
    notes: '',
  };
}

// ---------- skills and specialisms ----------

/** "Science (Biology)" -> { group, spec }. Plain skills and Language (Own) have no group. */
export function splitSkill(name, data) {
  const m = String(name || '').match(/^(.+?)\s*\((.*)\)\s*$/);
  const group = m ? m[1] : String(name || '');
  if (!data.specialisms[group] || name === 'Language (Own)') return { group: '', spec: '' };
  return { group, spec: m ? m[2] : '' };
}

export function baseOf(name, chars, data) {
  const known = data.skills.find((s) => s.name === name);
  if (known) return known.base === 'DEX/2' ? Math.floor(num(chars?.DEX) / 2) : known.base === 'EDU' ? num(chars?.EDU) : known.base;
  const { group, spec } = splitSkill(name, data);
  if (!group) return 1;
  const listed = data.specialisms[group].list.find((x) => Array.isArray(x) && x[0].toLowerCase() === spec.toLowerCase());
  return listed ? listed[1] : data.specialisms[group].base;
}

export const specNames = (group, data) => (data.specialisms[group]?.list || []).map((x) => (Array.isArray(x) ? x[0] : x));
const isOpen = (ref) => / \(any\)$/.test(ref || '');
export const groupOf = (ref) => String(ref || '').replace(/ \(any\)$/, '');

/** The skill a reference names once its specialism is filled in, or ''. */
export function refName(ref, spec, data) {
  if (!isOpen(ref)) return ref || '';
  const text = String(spec || '').trim(), group = groupOf(ref);
  if (!text) return '';
  const known = specNames(group, data).find((s) => s.toLowerCase() === text.toLowerCase());
  return `${group} (${known || text[0].toUpperCase() + text.slice(1)})`;
}

/** Everything an "any skill" slot offers, for the era. */
export function freeRefs(data, era) {
  const groups = Object.keys(data.specialisms).map((g) => `${g} (any)`);
  const generic = new Set([...Object.keys(data.specialisms), 'Language (Other)']);
  const usable = data.skills.filter((s) => !s.noPersonal && !generic.has(s.name) && (!s.era || isModern(era)));
  return { plain: usable.filter((s) => !s.uncommon).map((s) => s.name), groups, uncommon: usable.filter((s) => s.uncommon).map((s) => s.name) };
}

// ---------- occupation ----------

export const occupationsFor = (data, era) => data.occupations.filter((o) => !o.era || isModern(era));
export const occupationOf = (d, data) => data.occupations.find((o) => o.name === d.occupation) || null;

export function occupationPoints(occ, chars) {
  const base = num(chars?.[occ.points.base[0]]) * occ.points.base[1];
  return base + (occ.points.plus ? Math.max(...occ.points.plus.options.map(([k, mult]) => num(chars?.[k]) * mult)) : 0);
}
export const formulaLabel = (occ) => `${occ.points.base[0]} × ${occ.points.base[1]}` +
  (occ.points.plus ? ` + ${occ.points.plus.options.map(([k, m]) => `${k} × ${m}`).join(' or ')}` : '');

/** The occupation's eight skill slots. `refs` null = any skill. */
export function slotsOf(occ) {
  const out = [];
  (occ?.skills || []).forEach((s, i) => {
    if (typeof s === 'string') out.push({ key: `s${i}`, refs: [s], label: groupOf(s) });
    else if (s.choose) for (let k = 0; k < s.choose; k++) out.push({ key: `c${i}-${k}`, refs: s.from, label: s.label });
    else for (let k = 0; k < s.any; k++) out.push({ key: `a${i}-${k}`, refs: null, label: 'any skill' });
  });
  return out;
}

export const slotRef = (slot, d) => (slot.refs?.length === 1 ? slot.refs[0] : d.picks?.[slot.key]?.ref || '');
export const slotName = (slot, d, data) => refName(slotRef(slot, d), d.picks?.[slot.key]?.spec, data);
export function occupationSkills(d, data) {
  return slotsOf(occupationOf(d, data)).map((slot) => ({ slot, name: slotName(slot, d, data) }));
}

export function picksError(d, data) {
  const rows = occupationSkills(d, data), open = rows.filter((r) => !r.name).length;
  if (open) return `Choose the ${open === 1 ? 'last open occupation skill' : `${open} open occupation skills`}.`;
  const twice = [...counts(rows.map((r) => r.name.toLowerCase()))].find(([, n]) => n > 1);
  return twice ? `${rows.find((r) => r.name.toLowerCase() === twice[0]).name} is picked twice. Choose eight different skills.` : null;
}

// ---------- characteristics and age ----------

export const ageBracket = (data, age) => data.ageModifiers.find((m) => num(age) >= m.range[0] && num(age) <= m.range[1]) || null;

/** Quick-fire investigators usually skip age changes; every other method applies them. */
export const usesAge = (d) => d.ageEffects ?? d.method !== 'quick';

export function rollCharacteristics(data, rng = Math.random) {
  return Object.fromEntries(data.characteristics.map((c) => [c.key, 5 * (c.roll === '2d6+6' ? dice(2, 6, rng) + 6 : dice(3, 6, rng))]));
}
export function rollLuck(bracket, rng = Math.random) {
  const rolls = Array.from({ length: bracket?.luckBestOfTwo ? 2 : 1 }, () => dice(3, 6, rng) * 5);
  return { rolls, luck: Math.max(...rolls) };
}

/** The age bracket's work: deductions still to place and EDU checks still to roll. */
export function ageWork(d, data) {
  const bracket = ageBracket(data, d.age), on = usesAge(d) && !!bracket;
  const need = on ? bracket.deduct?.amount || 0 : 0, pool = on ? bracket.deduct?.pool || [] : [];
  return { bracket, on, pool, need, used: sum(pool.map((k) => d.loss?.[k])), checks: on ? bracket.eduChecks : 0, rolled: on ? (d.eduChecks || []).slice(0, bracket.eduChecks) : [] };
}

/** One EDU improvement check after another: over the current EDU gains 1D10, never past 99. */
export function rollEduChecks(d, data, rng = Math.random) {
  const { bracket, checks } = ageWork(d, data);
  let edu = num(d.base?.EDU) + (bracket?.edu || 0);
  return Array.from({ length: checks }, () => {
    const roll = dice(1, 100, rng), gain = roll > edu ? Math.min(99 - edu, dice(1, 10, rng)) : 0, before = edu;
    edu += gain;
    return { roll, gain, before };
  });
}

/** The characteristics after age: what the sheet shows. */
export function finalChars(d, data) {
  const base = d.base || {}, { bracket, on, pool, rolled } = ageWork(d, data);
  const out = Object.fromEntries(CHARS.map((k) => [k, num(base[k])]));
  if (!on) return out;
  for (const k of pool) out[k] = Math.max(1, out[k] - num(d.loss?.[k]));
  if (bracket.app) out.APP = Math.max(1, out.APP + bracket.app);
  if (bracket.edu) out.EDU = Math.max(1, out.EDU + bracket.edu);
  out.EDU = Math.min(99, out.EDU + sum(rolled.map((r) => r.gain)));
  return out;
}

export function characteristicsError(d, data) {
  const vals = CHARS.map((k) => num(d.base?.[k]));
  const missing = vals.filter((v) => !v).length;
  if (missing) return missing === 8 ? 'Set the eight characteristics.' : `Set the ${missing} missing characteristic${missing === 1 ? '' : 's'}.`;
  if (vals.some((v) => !Number.isInteger(v) || v < 1 || v > 99)) return 'Characteristics are whole numbers from 1 to 99.';
  if (d.method === 'quick') {
    const left = counts(data.quickCharacteristics);
    for (const v of vals) left.set(v, (left.get(v) || 0) - 1);
    if ([...left.values()].some((n) => n)) return `Use each quick-fire value once: ${data.quickCharacteristics.join(', ')}.`;
  }
  if (d.method === 'points') {
    const [lo, hi] = data.pointPoolRange, spent = sum(vals);
    if (vals.some((v) => v < lo || v > hi)) return `Point-buy characteristics run from ${lo} to ${hi}.`;
    if (spent !== data.pointPool) return `Spend exactly ${data.pointPool} points (${spent} so far).`;
  }
  return null;
}

export function ageError(d, data) {
  const w = ageWork(d, data);
  if (!w.bracket) return 'Investigators start between 15 and 89 years old.';
  if (w.used !== w.need) return `Age ${d.age}: take ${w.need} points from ${w.pool.join(', ').replace(/, (?=[^,]*$)/, ' and ')} (${w.used} taken).`;
  if (w.pool.some((k) => num(d.loss?.[k]) >= num(d.base?.[k]))) return 'A characteristic can’t be lowered to nothing. Share the loss out differently.';
  if (w.rolled.length < w.checks) return `Roll the ${w.checks === 1 ? 'EDU improvement check' : `${w.checks} EDU improvement checks`} for age ${d.age}.`;
  if (!(num(d.luck) >= 1 && num(d.luck) <= 99)) return 'Roll or enter Luck.';
  return null;
}

/** Hit points, magic, sanity, build, damage bonus, move and dodge from the final characteristics. */
export function derive(d, data) {
  const c = d.characteristics, strSiz = num(c.STR) + num(c.SIZ);
  const row = (data?.damageBonus || []).find((r) => strSiz >= r.min && strSiz <= r.max);
  // 9 only when both beat Size, 7 only when both fall short; ties are 8
  const mov = c.DEX > c.SIZ && c.STR > c.SIZ ? 9 : c.DEX < c.SIZ && c.STR < c.SIZ ? 7 : 8;
  const bracket = data ? (data.ageModifiers || []).find((m) => d.age >= m.range[0] && d.age <= m.range[1]) : null;
  return { hpMax: Math.floor((num(c.CON) + num(c.SIZ)) / 10), mpMax: Math.floor(num(c.POW) / 5), sanStart: num(c.POW), dodge: Math.floor(num(c.DEX) / 2),
    damageBonus: row?.db ?? '0', build: row?.build ?? 0, move: mov + (d.ageEffects === false ? 0 : bracket?.mov || 0) };
}

// ---------- spending points ----------

export const capOf = (d) => (num(d.cap) >= 40 ? Math.min(99, num(d.cap)) : 99);
export const creditOf = (d) => (d.skillMethod === 'quick' ? num(d.quick?.['Credit Rating']) : num(d.credit));

/** Drop points and values left on skills the occupation no longer holds. */
export function prune(d, data) {
  const names = new Set(occupationSkills(d, data).map((r) => r.name).filter(Boolean));
  for (const k of Object.keys(d.occ || {})) if (!names.has(k)) delete d.occ[k];
  for (const k of Object.keys(d.quick || {})) if (k !== 'Credit Rating' && !names.has(k)) delete d.quick[k];
  d.boosts = (d.boosts || []).filter((k) => !names.has(k));
  return d;
}

/** Quick values a Credit Rating may take: those in the occupation's range, else the top of the range. */
export function quickCreditOptions(occ, data) {
  const [lo, hi] = occ.creditRating, inRange = [...new Set(data.quickSkills.occupation)].filter((v) => v >= lo && v <= hi);
  return inRange.length ? inRange : [hi];
}

/** How many of each quick value are still unplaced. */
export function quickLeft(d, data) {
  const left = counts(data.quickSkills.occupation), low = Math.min(...left.keys());
  for (const [name, v] of Object.entries(d.quick || {})) {
    if (!v) continue;
    // a Credit Rating outside the nine values stands in for one of the lowest
    const key = left.has(num(v)) || name !== 'Credit Rating' ? num(v) : low;
    left.set(key, (left.get(key) || 0) - 1);
  }
  return left;
}

export const occupationBudget = (d, data) => { const occ = occupationOf(d, data); return occ ? occupationPoints(occ, finalChars(d, data)) : 0; };
export const occupationSpent = (d) => sum(Object.values(d.occ || {})) + num(d.credit);
export const personalBudget = (d, data) => finalChars(d, data).INT * (data.personalInterestMultiplier || 2);
export const personalSpent = (d) => sum(Object.values(d.personal || {}));

/** Every skill with its base, both kinds of points and the final value. */
export function skillTable(d, data) {
  const chars = finalChars(d, data), quick = d.skillMethod === 'quick';
  const occ = occupationSkills(d, data).map((r) => r.name).filter(Boolean);
  const names = [...new Set([...occ, ...(quick ? d.boosts || [] : Object.keys(d.personal || {}).filter((k) => num(d.personal[k])))])];
  const rows = names.map((name) => {
    const base = baseOf(name, chars, data), mine = occ.includes(name);
    const add = quick ? 0 : (mine ? num(d.occ?.[name]) : 0) + num(d.personal?.[name]);
    const value = quick ? (mine ? num(d.quick?.[name]) || base : base + data.quickSkills.personalBonus) : base + add;
    return { name, base, occ: quick ? 0 : mine ? num(d.occ?.[name]) : 0, personal: quick ? 0 : num(d.personal?.[name]), value, occupational: mine };
  });
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

const overCap = (d, data) => {
  const cap = capOf(d), row = skillTable(d, data).find((r) => r.value > cap && r.value > r.base);
  return row ? `${row.name} would start at ${row.value}%. Keep starting skills at ${cap}% or lower.` : null;
};

export function occupationError(d, data) {
  const occ = occupationOf(d, data);
  if (!occ) return 'Pick an occupation.';
  const picks = picksError(d, data);
  if (picks) return picks;
  const [lo, hi] = occ.creditRating, credit = creditOf(d);
  if (d.skillMethod === 'quick') {
    const rows = occupationSkills(d, data), open = rows.filter((r) => !num(d.quick?.[r.name])).length + (d.quick?.['Credit Rating'] == null || d.quick['Credit Rating'] === '' ? 1 : 0);
    if (open) return `Give ${open === 1 ? 'one more skill' : `${open} more skills`} a value.`;
    if (credit < lo || credit > hi) return `Credit Rating must be from ${lo} to ${hi} for this occupation.`;
    return [...quickLeft(d, data).values()].some((n) => n) ? `Use each value once: ${data.quickSkills.occupation.join(', ')}.` : null;
  }
  if (credit < lo || credit > hi) return `Credit Rating must be from ${lo} to ${hi} for this occupation.`;
  if (Object.values(d.occ || {}).some((v) => num(v) < 0)) return 'Skill points can’t be negative.';
  const budget = occupationBudget(d, data), spent = occupationSpent(d);
  if (spent !== budget) return `Spend exactly ${budget} occupation points, Credit Rating included (${spent} so far).`;
  return overCap(d, data);
}

export function personalError(d, data) {
  if (d.skillMethod === 'quick') {
    const n = (d.boosts || []).length;
    return n === data.quickSkills.personal ? null : `Pick ${data.quickSkills.personal} other skills to raise by ${data.quickSkills.personalBonus} (${n} so far).`;
  }
  if (Object.values(d.personal || {}).some((v) => num(v) < 0)) return 'Skill points can’t be negative.';
  const budget = personalBudget(d, data), spent = personalSpent(d);
  return spent === budget ? overCap(d, data) : `Spend exactly ${budget} personal interest points (${spent} so far).`;
}

// ---------- money and weapons ----------

const dollars = (n) => `$${n % 1 ? n.toFixed(2) : n.toLocaleString('en-US')}`;
export function moneyFor(data, era, credit) {
  const rows = data.finances?.[isModern(era) ? 'Modern' : '1920s'] || [];
  const row = rows.find((r) => num(credit) >= r.min && num(credit) <= r.max);
  if (!row) return null;
  const assets = row.assets ?? row.assetsPer * num(credit);
  return { label: row.label, cash: dollars(row.cash ?? row.cashPer * num(credit)), assets: assets ? dollars(assets) : 'None', spending: dollars(row.spending) };
}

const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
/** A weapon as the sheet stores it; `skillName` lets its % follow the skill. */
export function weaponRow(w, d, data) {
  const saved = (d.skills || []).find((s) => same(s.name, w.skill));
  return { name: w.name, skill: saved ? num(saved.value) : baseOf(w.skill, d.characteristics, data), skillName: w.skill, damage: w.damage, range: w.range, attacks: w.attacks, ammo: w.ammo, malf: w.malf };
}
/** Bring dodge and every linked weapon back in step with the skills. Hand-typed weapon percentages have no link and stay. */
export function syncSkills(d) {
  const find = (name) => (d.skills || []).find((x) => same(x.name, name));
  for (const w of d.weapons || []) {
    const s = w.skillName && find(w.skillName);
    if (s) w.skill = num(s.value);
  }
  const dodge = find('Dodge');
  if (dodge) d.dodge = num(dodge.value);
  return d;
}

// ---------- doing it for the GM ----------

const HANDY = ['Spot Hidden', 'Listen', 'Stealth', 'Dodge', 'Fighting (Brawl)', 'First Aid', 'Psychology', 'Library Use', 'Persuade', 'Charm', 'Fast Talk', 'Drive Auto', 'Firearms (Handgun)', 'Occult', 'Climb', 'Swim', 'Ride', 'Locksmith', 'Sleight of Hand', 'Natural World', 'Navigate', 'History', 'Intimidate', 'Law'];

/** Fill the open occupation picks with sensible, different skills. */
export function autoPicks(d, data, rng = Math.random) {
  d.picks ??= {};
  const slots = slotsOf(occupationOf(d, data));
  const taken = new Set(slots.map((s) => slotName(s, d, data)).filter(Boolean));
  const fill = (slot, ref) => {
    const specs = isOpen(ref) ? shuffled(specNames(groupOf(ref), data), rng).filter((s) => !taken.has(`${groupOf(ref)} (${s})`)) : [];
    const usual = { Firearms: ['Handgun', 'Rifle/Shotgun'], Fighting: ['Brawl'] }[groupOf(ref)]?.filter((s) => specs.includes(s));
    const spec = (usual?.length ? pickOne(usual, rng) : specs[0]) || '';
    const name = refName(ref, spec, data);
    if (!name || taken.has(name)) return false;
    d.picks[slot.key] = { ref, spec };
    taken.add(name);
    return true;
  };
  // fixed groups first, then "one of these", then the free picks
  for (const slot of [...slots].sort((a, b) => (a.refs?.length || 99) - (b.refs?.length || 99))) {
    if (slotName(slot, d, data)) continue;
    const refs = slot.refs?.length === 1 ? slot.refs : slot.refs ? shuffled(slot.refs, rng) : shuffled(HANDY, rng);
    const era = refs.filter((r) => { const s = data.skills.find((x) => x.name === r); return !s?.era || isModern(d.era); });
    era.some((ref) => fill(slot, ref));
  }
  return prune(d, data);
}

/** Share a budget over skills: `weights` shape it, bases count towards the target, nothing passes `cap`. */
export function shareOut(rows, budget, cap) {
  const at = (t) => rows.map((r) => Math.max(r.base, Math.min(cap, Math.round((r.weight * t) / 5) * 5)) - r.base);
  let lo = 0, hi = 400;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (sum(at(mid)) <= budget) lo = mid; else hi = mid; }
  const out = at(lo);
  let left = budget - sum(out);
  for (const ceiling of [cap, 99]) {
    for (let guard = 0; left > 0 && guard < 400; guard++) {
      const i = rows.map((r, k) => [r.base + out[k], k]).filter(([v]) => v < ceiling).sort((a, b) => a[0] - b[0])[0]?.[1];
      if (i == null) break;
      const add = Math.min(left, 5, ceiling - rows[i].base - out[i]);
      out[i] += add; left -= add;
    }
  }
  return { points: out, left };
}

const SHAPE = [1, 0.87, 0.87, 0.73, 0.73, 0.73, 0.6, 0.6];
/** Spend the occupation points (or place the quick values) in one go. */
export function autoOccupation(d, data) {
  const occ = occupationOf(d, data), chars = finalChars(d, data);
  const names = occupationSkills(d, data).map((r) => r.name).filter(Boolean), [lo, hi] = occ.creditRating;
  if (d.skillMethod === 'quick') {
    const credit = quickCreditOptions(occ, data).at(-1);
    d.quick = { 'Credit Rating': credit };
    const pool = [...quickLeft(d, data)].flatMap(([v, n]) => Array(Math.max(0, n)).fill(v)).sort((a, b) => b - a);
    names.forEach((n, i) => { d.quick[n] = pool[i]; });
    return d;
  }
  if (!(num(d.credit) >= lo && num(d.credit) <= hi) || d.credit == null) d.credit = Math.min(hi, Math.max(lo, Math.round((lo + (hi - lo) * 0.35) / 5) * 5));
  const rows = names.map((name, i) => ({ base: baseOf(name, chars, data), weight: SHAPE[i] ?? 0.6 }));
  const { points, left } = shareOut(rows, Math.max(0, occupationPoints(occ, chars) - num(d.credit)), Math.min(capOf(d), 75));
  d.occ = Object.fromEntries(names.map((n, i) => [n, points[i]]));
  if (left > 0) d.credit = Math.min(hi, num(d.credit) + left);
  return d;
}

export function autoPersonal(d, data, rng = Math.random) {
  const occ = new Set(occupationSkills(d, data).map((r) => r.name)), chars = finalChars(d, data);
  const pool = shuffled(HANDY.filter((n) => !occ.has(n)), rng);
  if (d.skillMethod === 'quick') { d.boosts = pool.slice(0, data.quickSkills.personal); return d; }
  const names = pool.slice(0, 5), rows = names.map((name) => ({ base: baseOf(name, chars, data), weight: 1 }));
  const { points } = shareOut(rows, personalBudget(d, data), Math.min(capOf(d), 75));
  d.personal = Object.fromEntries(names.map((n, i) => [n, points[i]]));
  return d;
}

/** Quick-fire values for an occupation: its best-paying characteristic and EDU first. */
export function autoCharacteristics(d, data, rng = Math.random) {
  const occ = occupationOf(d, data), first = ['EDU', ...(occ?.points.plus ? [pickOne(occ.points.plus.options, rng)[0]] : ['INT'])];
  const order = [...new Set([...first, 'INT', ...shuffled(CHARS, rng)])];
  d.method = 'quick';
  d.base = Object.fromEntries(order.map((k, i) => [k, data.quickCharacteristics[i]]));
  d.loss = {}; d.eduChecks = [];
  return d;
}

/** A complete, legal investigator in one press; everything stays editable. */
export function autoInvestigator(d, data, rng = Math.random) {
  d.era ||= '1920s';
  d.age = num(d.age) || 22 + Math.floor(rng() * 30);
  if (!occupationOf(d, data)) d.occupation = pickOne(occupationsFor(data, d.era).filter((o) => !o.custom), rng).name;
  if (characteristicsError(d, data)) autoCharacteristics(d, data, rng);
  const work = ageWork(d, data);
  if (work.on) {
    if (work.used !== work.need) { d.loss = {}; let left = work.need; while (left > 0) { const k = work.pool.slice().sort((a, b) => (num(d.base[b]) - num(d.loss[b])) - (num(d.base[a]) - num(d.loss[a])))[0]; d.loss[k] = num(d.loss[k]) + 5; left -= 5; } }
    d.eduChecks = rollEduChecks(d, data, rng);
  }
  if (!num(d.luck)) Object.assign(d, { luck: rollLuck(work.on ? work.bracket : null, rng).luck });
  autoPicks(d, data, rng);
  autoOccupation(d, data);
  autoPersonal(d, data, rng);
  return d;
}

// ---------- the finished sheet ----------

export const BACKSTORY = [['description', 'Personal description'], ['ideology', 'Ideology & beliefs'], ['significantPeople', 'Significant people'], ['meaningfulLocations', 'Meaningful locations'],
  ['treasuredPossessions', 'Treasured possessions'], ['traits', 'Traits'], ['injuries', 'Injuries & scars'], ['phobias', 'Phobias & manias'], ['tomes', 'Arcane tomes, spells & artifacts'], ['encounters', 'Encounters with strange entities'], ['story', 'My story']];

/** A backstory entry as printed: the key connection is marked in words, since the sheet fonts have no star. */
export function backstoryText(d, key) {
  const text = d.backstory?.[key] || '';
  return text && d.keyConnection === key ? `Key connection: ${text}` : text;
}

/** Sheet data for a draft. */
export function buildInvestigator(d, data) {
  const occ = occupationOf(d, data), out = defaults();
  out.era = d.era || '1920s'; out.age = num(d.age);
  for (const k of ['player', 'sex', 'residence', 'birthplace', 'ownLanguage']) if (String(d[k] || '').trim()) out[k] = String(d[k]).trim();
  out.characteristics = finalChars(d, data);
  out.occupation = { name: String(d.occupationTitle || '').trim() || occ.name, creditRange: [...occ.creditRating] };
  out.luck = num(d.luck); out.luckStart = out.luck;
  if (!usesAge(d)) out.ageEffects = false; // so recomputing the sheet later keeps the same Move
  const der = derive(out, data);
  out.hp = { max: der.hpMax, current: der.hpMax }; out.mp = { max: der.mpMax, current: der.mpMax };
  out.san = { start: der.sanStart, current: der.sanStart, max: 99 };
  Object.assign(out, { damageBonus: der.damageBonus, build: der.build, move: der.move });
  const credit = creditOf(d);
  out.skills = [...skillTable(d, data).map((r) => ({ name: r.name, value: Math.min(99, r.value), occupational: r.occupational })), { name: 'Credit Rating', value: credit, occupational: true }];
  if (!out.skills.some((s) => s.name === 'Language (Own)')) out.skills.push({ name: 'Language (Own)', value: Math.min(99, out.characteristics.EDU), occupational: false });
  out.skills.sort((a, b) => a.name.localeCompare(b.name));
  out.dodge = out.skills.find((s) => s.name === 'Dodge')?.value ?? der.dodge;
  const money = moneyFor(data, out.era, credit);
  if (money) Object.assign(out, { cash: money.cash, assets: money.assets, spendingLevel: money.spending });
  for (const k of ['cash', 'assets', 'spendingLevel']) if (String(d[k] || '').trim()) out[k] = String(d[k]).trim();
  out.weapons = (d.weapons || []).map((name) => data.weapons.find((w) => w.name === name)).filter(Boolean).map((w) => weaponRow(w, out, data));
  out.gear = String(d.gear || '').split('\n').map((s) => s.trim()).filter(Boolean).map((name) => ({ name }));
  for (const [k] of BACKSTORY) if (String(d.backstory?.[k] || '').trim()) out.backstory[k] = String(d.backstory[k]).trim();
  if (d.keyConnection && out.backstory[d.keyConnection]) out.keyConnection = d.keyConnection;
  if (String(d.notes || '').trim()) out.notes = String(d.notes).trim();
  return out;
}

/** What still stops the investigator from being finished: [step title, message]. */
export function creationIssues(d, data) {
  const at = (title, err) => (err ? [[title, err]] : []);
  return [...at('Occupation', occupationOf(d, data) ? null : 'Pick an occupation.'), ...at('Characteristics', characteristicsError(d, data) || ageError(d, data)),
    ...(occupationOf(d, data) ? at('Occupation skills', occupationError(d, data)) : []), ...at('Personal interests', personalError(d, data))];
}
