// Pure operations shared by the session entry and the Encounter page, without
// imports. Existing tracker rows and their extra fields are retained as
// written, and every field past the first line is optional, so trackers saved
// by any version read the same in any other:
//   id, name, to, initiative, hp, maxHp, conditions (free notes)
//   sys       'dnd2024' | 'vtm5' | 'coc7': whose rules the row follows
//   pc        a player character (else: is the entry in the world's party?)
//   ac, cr    armor class; challenge rating of a creature without an entry
//   init      initiative bonus (D&D), DEX (CoC), Composure + Awareness (V5)
//   gun       CoC: a readied firearm acts at DEX + 50
//   armor     CoC: points taken off every blow
//   tempHp    temporary hit points, spent before hp
//   sup, agg  V5 damage; hp is then the number of boxes still empty
//   effects   [{ name, ends? }], ends = the round in which it is over
//   lib       { name, pack }: a library creature that has no entry
// The tracker itself may carry `sys` once the GM has chosen the rules by hand.

const num = (v) => (v !== '' && v != null && Number.isSafeInteger(Number(v)) ? Number(v) : null);
const lower = (s) => String(s || '').trim().toLowerCase();

export function trackerFor(session) {
  return session.sessionTracker || { round: 1, active: 0, rows: [] };
}

export function activeIndex(tracker) {
  const length = tracker.rows?.length || 0;
  const index = Number(tracker.active);
  return length && Number.isInteger(index) && index >= 0 && index < length ? index : 0;
}

export function trackerRound(tracker) {
  const round = Number(tracker.round);
  return Number.isSafeInteger(round) && round >= 1 ? round : 1;
}

// ---------- who is in the fight ----------

/** Player characters roll their own dice and are never skipped or cleared away. */
export function isParty(row, party = []) {
  return typeof row.pc === 'boolean' ? row.pc : !!row.to && party.includes(row.to);
}

/** Out of the fight: at or below 0. Unknown HP is not down. In V5 a full track
 *  only impairs; it takes every box Aggravated to put someone out. */
export function isDown(row) {
  const hp = num(row.hp);
  return hp != null && hp <= 0 && !isImpaired(row);
}
export function isImpaired(row) {
  return row.sys === 'vtm5' && num(row.maxHp) > 0 && num(row.hp) === 0 && (num(row.agg) || 0) < num(row.maxHp);
}

/** Whose rules the fight follows: the GM's choice, else what most rows say. */
export function trackerSystem(tracker, fallback = '') {
  if (typeof tracker.sys === 'string') return tracker.sys;
  const counts = new Map();
  for (const row of tracker.rows || []) if (row.sys) counts.set(row.sys, (counts.get(row.sys) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || fallback;
}

// Rows made from the same creature: they share one initiative roll.
const baseName = (name) => String(name || '').trim().replace(/\s+\d+$/, '');
function groupKey(row) {
  if (row.to) return `e:${row.to}`;
  if (row.lib?.name) return `l:${row.lib.pack || ''}:${row.lib.name}`;
  return baseName(row.name) !== String(row.name || '').trim() ? `n:${lower(baseName(row.name))}` : null;
}
export function hasTwins(rows) {
  const keys = (rows || []).map(groupKey).filter(Boolean);
  return new Set(keys).size < keys.length;
}

/** Names for `count` more of a creature: Goblin, then Goblin 2, Goblin 3… */
export function freshNames(rows, name, count = 1) {
  const base = String(name || '').trim() || 'Unnamed combatant';
  let last = 0;
  for (const row of rows || []) {
    const has = String(row.name || '').trim();
    if (lower(has) === lower(base)) last = Math.max(last, 1);
    else if (lower(baseName(has)) === lower(base)) last = Math.max(last, Number(/(\d+)$/.exec(has)[1]));
  }
  if (count === 1 && !last) return [base];
  return Array.from({ length: count }, () => `${base} ${++last}`);
}

// ---------- turns ----------

/** The next (or previous) turn. `skip(row)` passes over the fallen, unless
 *  that would leave nobody to act. */
export function stepTurn(tracker, direction = 1, skip = null) {
  const rows = tracker.rows || [];
  if (!rows.length) return false;
  let at = activeIndex(tracker), round = trackerRound(tracker);
  for (let i = 0; i < rows.length; i++) {
    const next = at + direction;
    if (next < 0 && round === 1) return false;
    at = (next + rows.length) % rows.length;
    round += next >= rows.length ? 1 : next < 0 ? -1 : 0;
    if (!skip?.(rows[at])) { tracker.active = at; tracker.round = round; return true; }
  }
  return stepTurn(tracker, direction);
}

export function sortInitiative(tracker, party = []) {
  if (!tracker.rows?.length) return false;
  const active = tracker.rows[activeIndex(tracker)];
  const score = (row) => row.initiative !== '' && row.initiative != null && Number.isFinite(Number(row.initiative))
    ? Number(row.initiative) : -Infinity;
  // Array.sort is stable; ties retain their previous order, including blank
  // rolls. V5 alone settles them: player characters act first.
  const first = (row) => (row.sys === 'vtm5' && isParty(row, party) ? 1 : 0);
  tracker.rows.sort((a, b) => score(a) === score(b) ? first(b) - first(a) : score(b) - score(a));
  tracker.active = tracker.rows.indexOf(active);
  return true;
}

export function moveCombatant(tracker, index, by) {
  const rows = tracker.rows || [], to = index + by;
  if (!rows[index] || !rows[to]) return false;
  const active = rows[activeIndex(tracker)];
  rows.splice(to, 0, ...rows.splice(index, 1));
  tracker.active = rows.indexOf(active);
  return true;
}

export function removeCombatant(tracker, index) {
  if (!tracker.rows?.[index]) return false;
  const active = activeIndex(tracker);
  tracker.rows.splice(index, 1);
  tracker.active = tracker.rows.length ? (active > index ? active - 1 : active) % tracker.rows.length : 0;
  return true;
}

// ---------- initiative ----------

/** What a row acts on without a die: DEX in Call of Cthulhu (+50 with a gun
 *  ready), Composure + Awareness in V5. Null when it isn't known. */
export function fixedInitiative(row, sys) {
  const init = num(row.init);
  if (init == null || !['coc7', 'vtm5'].includes(sys)) return null;
  return sys === 'coc7' && row.gun ? init + 50 : init;
}

/**
 * Give `rows` their initiative. D&D rolls a d20 plus the bonus, once for
 * creatures of the same kind (`together`), which also covers one that joins
 * later; `mode` is 'adv' or 'dis'. The other games read it off the character.
 * Returns { rolled: [{ name, count, total, die }], missing: [name] }.
 */
export function rollInitiative(tracker, rows, { sys = '', mode = '', together = true, rng = Math.random } = {}) {
  const rolled = [], missing = [], groups = new Map();
  for (const row of rows) {
    const label = baseName(row.name) || 'Unnamed combatant';
    const game = row.sys || sys;
    if (game === 'coc7' || game === 'vtm5') {
      const fixed = fixedInitiative(row, game);
      if (fixed == null) { if (num(row.initiative) == null) missing.push(row.name || label); continue; }
      row.initiative = fixed;
      rolled.push({ name: row.name || label, count: 1, total: fixed, die: null });
      continue;
    }
    const key = together ? groupKey(row) : null;
    let roll = key && groups.get(key);
    if (!roll) {
      const twin = key && tracker.rows.find((r) => !rows.includes(r) && groupKey(r) === key && num(r.initiative) != null);
      if (twin) roll = { name: label, count: 0, total: num(twin.initiative), die: null };
      else {
        const d20 = () => 1 + Math.floor(rng() * 20), first = d20(), second = mode ? d20() : first;
        const die = mode === 'dis' ? Math.min(first, second) : Math.max(first, second);
        roll = { name: key ? label : row.name || label, count: 0, total: die + (num(row.init) || 0), die };
      }
      if (key) groups.set(key, roll);
      rolled.push(roll);
    }
    roll.count++;
    row.initiative = roll.total;
  }
  return { rolled, missing };
}

// ---------- damage and healing ----------

export function adjustHp(row, amount) {
  // An unknown HP value stays unknown until the GM enters it. Negative HP is
  // allowed, as in the original tracker; this list does not impose a ruleset.
  if (row.hp === '' || row.hp == null || !Number.isSafeInteger(Number(row.hp))
      || !Number.isSafeInteger(amount) || !Number.isSafeInteger(Number(row.hp) + amount)) return false;
  row.hp = Number(row.hp) + amount;
  return true;
}

/** V5 boxes in use, as { sup, agg }. A row that only ever had hit points (typed
 *  by hand, or from before boxes were counted) is short of them by Superficial damage. */
export function trackMarks(row) {
  const max = num(row.maxHp) || 0, hp = num(row.hp);
  if (row.sup == null && row.agg == null) return { sup: hp == null ? 0 : Math.max(0, Math.min(max, max - hp)), agg: 0 };
  return { sup: num(row.sup) || 0, agg: num(row.agg) || 0 };
}

/** V5 damage boxes, kept within the track; hp follows them. */
export function setTrack(row, sup, agg) {
  const max = num(row.maxHp);
  if (max == null || max < 1) return false;
  row.agg = Math.max(0, Math.min(max, num(agg) || 0));
  row.sup = Math.max(0, Math.min(max - row.agg, num(sup) || 0));
  row.hp = max - row.sup - row.agg;
  return true;
}

/**
 * Damage the way the row's game counts it. D&D spends temporary hit points
 * first, Call of Cthulhu takes armor off, and both stop at 0; V5 marks boxes
 * (Superficial is halved, rounding up, and turns into Aggravated on a full
 * track). A row with no known game goes on below zero, as it always has.
 * Returns false when nothing could be applied, else what happened.
 */
export function applyDamage(row, amount, { sys = '', half = false, aggravated = false } = {}) {
  if (!Number.isSafeInteger(amount) || amount < 1) return false;
  if (sys === 'vtm5') {
    const marked = trackMarks(row);
    if (!setTrack(row, marked.sup, marked.agg)) return false;
    const was = row.hp, marks = aggravated ? amount : Math.ceil(amount / 2);
    let { sup, agg } = row;
    for (let i = 0; i < marks; i++) {
      if (sup + agg < row.maxHp) { if (aggravated) agg++; else sup++; }
      else if (sup > 0) { sup--; agg++; }
      else break;
    }
    setTrack(row, sup, agg);
    return { amount: marks, through: marks, was, hp: row.hp, over: 0 };
  }
  const hp = num(row.hp);
  if (hp == null) return false;
  const stopped = sys === 'coc7' ? Math.min(amount, Math.max(0, num(row.armor) || 0)) : 0;
  const dealt = half ? Math.floor(amount / 2) : amount - stopped;
  const temp = Math.min(dealt, Math.max(0, num(row.tempHp) || 0)), through = dealt - temp;
  const next = sys ? Math.max(Math.min(hp, 0), hp - through) : hp - through;
  if (!Number.isSafeInteger(next)) return false;
  if (temp) row.tempHp = num(row.tempHp) - temp;
  row.hp = next;
  return { amount: dealt, through, was: hp, hp: next, over: Math.max(0, through - Math.max(0, hp)), ...(stopped ? { stopped } : {}) };
}

/** Healing stops at the maximum when there is one. V5 mends Superficial damage. */
export function applyHealing(row, amount, { sys = '' } = {}) {
  if (!Number.isSafeInteger(amount) || amount < 1) return false;
  if (sys === 'vtm5') {
    const marked = trackMarks(row);
    if (!setTrack(row, marked.sup, marked.agg) || !row.sup) return false;
    return setTrack(row, row.sup - amount, row.agg);
  }
  const hp = num(row.hp), max = num(row.maxHp);
  if (hp == null || !Number.isSafeInteger(hp + amount)) return false;
  row.hp = max == null ? hp + amount : Math.max(hp, Math.min(max, hp + amount));
  return true;
}

/** Half its hit points or fewer: what the 2024 rules call Bloodied. */
export function isBloodied(row) {
  const hp = num(row.hp), max = num(row.maxHp);
  return hp != null && max != null && max > 0 && hp > 0 && hp <= max / 2;
}

/** What the rules ask for after that damage: [{ text, dc? }], dc for a Constitution save. */
export function damageNotes(row, hit, { sys = '', pc = false } = {}) {
  const notes = [], max = num(row.maxHp);
  if (hit?.stopped) notes.push({ text: hit.amount ? `Armor stopped ${hit.stopped}.` : 'Armor stopped all of it.' });
  if (!hit || !hit.amount) return notes;
  if (sys === 'dnd2024') {
    if (hit.hp > 0 && hasEffect(row, 'Concentrating')) {
      const dc = Math.min(30, Math.max(10, Math.floor(hit.amount / 2)));
      notes.push({ text: `Concentration: DC ${dc} Constitution save`, dc });
    }
    if (pc && hit.hp <= 0 && hit.was > 0) {
      notes.push({ text: max && hit.over >= max ? 'Dead: the damage left over is at least their hit point maximum.' : 'At 0 HP: death saves from their next turn.' });
    }
  }
  if (sys === 'coc7' && max) {
    if (hit.through > max) notes.push({ text: 'Dead: more damage in one blow than their maximum.' });
    else {
      if (hit.through * 2 >= max) notes.push({ text: 'Major wound: they fall prone, and a failed CON roll knocks them out.' });
      if (hit.hp <= 0 && hit.was > 0) notes.push({ text: hasEffect(row, 'Major wound') ? 'At 0 HP with a major wound: dying.' : 'At 0 HP: unconscious.' });
    }
  }
  if (sys === 'vtm5' && max && hit.hp <= 0) {
    if (num(row.agg) >= max) notes.push({ text: 'Every box is Aggravated: torpor for a vampire, death or a coma for a mortal.' });
    else if (hit.was > 0) notes.push({ text: 'Health is full: Impaired, 2 dice fewer on Physical pools.' });
  }
  return notes;
}

/** One blow for at least half their hit points (Call of Cthulhu). */
export function isMajorWound(row, hit) {
  const max = num(row.maxHp);
  return !!hit && !!max && hit.through * 2 >= max;
}

// ---------- conditions ----------

export const effectsOf = (row) => (Array.isArray(row.effects) ? row.effects.filter((e) => e && typeof e.name === 'string' && e.name) : []);
export const hasEffect = (row, name) => effectsOf(row).some((e) => lower(e.name) === lower(name));

/** Add a condition, or change how long it lasts. `rounds` counts from this one. */
export function addEffect(row, name, { rounds = 0, round = 1 } = {}) {
  const label = String(name || '').trim().slice(0, 60);
  if (!label) return false;
  const effect = { name: label, ...(Number.isSafeInteger(rounds) && rounds > 0 ? { ends: round + rounds } : {}) };
  const list = effectsOf(row), at = list.findIndex((e) => lower(e.name) === lower(label));
  if (at >= 0) list[at] = effect; else list.push(effect);
  row.effects = list;
  return true;
}

export function removeEffect(row, name) {
  const list = effectsOf(row), next = list.filter((e) => lower(e.name) !== lower(name));
  if (next.length === list.length) return false;
  if (next.length) row.effects = next; else delete row.effects;
  return true;
}

/** Rounds left, 0 or less once it is over, null when it has no end. */
export function roundsLeft(effect, round) {
  const ends = num(effect?.ends);
  return ends == null ? null : ends - round;
}

// ---------- rows from entries and creatures ----------

const leading = (v) => { const m = /^\s*(\d+)(?!\s*d\d)/i.exec(String(v ?? '')); return m ? Number(m[1]) : ''; };
const abilityMod = (score) => (num(score) == null ? '' : Math.floor(num(score) / 2) - 5);

/** A statblock's initiative bonus: its Initiative line, else its Dexterity. */
export function statInitiative(stat) {
  const line = (stat?.vitals || []).find((v) => /^\s*initiative/i.test(v?.k || ''));
  const m = /[+\-−]?\s*\d+/.exec(String(line?.v ?? ''));
  return m ? Number(m[0].replace('−', '-').replace(/\s+/g, '')) : abilityMod(stat?.dex);
}

/** "7 (2d6)" rolled, "18" as it is; null when there is nothing to go on. */
export function rollHitPoints(text, rng = Math.random) {
  const m = /(\d{1,3})d(\d{1,3})\s*(?:([+\-−])\s*(\d{1,4}))?/.exec(String(text ?? ''));
  if (!m) { const flat = leading(text); return flat === '' ? null : flat; }
  let total = m[4] ? Number(m[4]) * (m[3] === '+' ? 1 : -1) : 0;
  for (let i = 0; i < Number(m[1]); i++) total += 1 + Math.floor(rng() * Number(m[2]));
  return Math.max(1, total);
}

/** The game parts of a row made from a statblock. */
export function fromStat(stat) {
  const statHp = /^\s*(\d+)(?:\s|$)/.exec(String(stat?.hp ?? ''));
  const hp = statHp ? Number(statHp[1]) : '';
  return { hp, maxHp: hp, sys: 'dnd2024', ac: leading(stat?.ac), init: statInitiative(stat) };
}

/** The game parts of a row made from a character sheet. */
export function fromSheet(system, data) {
  const d = data || {}, hp = (value) => num(value) ?? '';
  if (system === 'dnd2024') {
    const max = hp(d.hp?.max), dex = abilityMod(d.abilities?.dex);
    return {
      hp: hp(d.hp?.current ?? d.hp?.max), maxHp: max, sys: system, ac: hp(d.ac),
      init: dex === '' ? '' : dex + (num(d.initiativeBonus) || 0), ...(num(d.hp?.temp) ? { tempHp: num(d.hp.temp) } : {}),
    };
  }
  if (system === 'coc7') return { hp: hp(d.hp?.current ?? d.hp?.max), maxHp: hp(d.hp?.max), sys: system, init: hp(d.characteristics?.DEX) };
  if (system === 'vtm5') {
    const a = d.attributes || {}, stamina = num(a.stamina), composure = num(a.composure);
    const row = { hp: '', maxHp: stamina == null ? '' : stamina + 3 + (num(d.healthMaxBonus) || 0), sys: system, init: composure == null ? '' : composure + (num(d.skills?.Awareness) || 0) };
    setTrack(row, d.health?.superficial, d.health?.aggravated);
    return row;
  }
  return { hp: '', maxHp: '' };
}

/** A new row for an entry. A character sheet speaks before a statblock. */
export function combatantFromEntity(entity, id) {
  const blocks = entity?.blocks || [];
  const sheet = blocks.find((block) => block.kind === 'sheet' && block.data);
  const stat = blocks.find((block) => block.kind === 'statblock')?.stat;
  return {
    id, name: entity?.name || '', to: entity?.id || null, initiative: '', hp: '', maxHp: '', conditions: '',
    ...(sheet ? fromSheet(sheet.system, sheet.data) : stat ? fromStat(stat) : {}),
  };
}

// ---------- after the fight ----------

/** Clear the list: everyone, or everyone but the party, whose hit points stay. */
export function endFight(tracker, { party = [], keepParty = true } = {}) {
  const rows = keepParty ? (tracker.rows || []).filter((row) => isParty(row, party)) : [];
  for (const row of rows) { row.initiative = ''; delete row.effects; }
  tracker.rows = rows;
  tracker.active = 0;
  tracker.round = 1;
  return true;
}

/** "Goblin ×3, Ogre" for a list of rows. */
export function namesOf(rows) {
  const counts = new Map();
  for (const row of rows) { const name = baseName(row.name) || 'Unnamed combatant'; counts.set(name, (counts.get(name) || 0) + 1); }
  return [...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(', ');
}
