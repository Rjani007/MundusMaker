// Plays one D&D fight at a time with dice, thousands of times over, so a GM can
// see how an encounter tends to go. Pure and seeded: the same fight, party and
// seed always give the same answer.
//
// There is no map. Everyone can reach someone from the first round; foes that
// have to walk mostly meet the front row. Each side picks, every turn, whatever
// is worth most right now: hurting a target is worth the share of its hit points
// that goes, times what it would still have done to the other side. The party
// also weighs a spell slot against how dangerous the fight looks.

import { makeRng } from '../util.js';

const MAX_ROUNDS = 30;
const PHYSICAL = new Set(['bludgeoning', 'piercing', 'slashing']);
const WEIGHT = { out: 1, held: 0.45, blind: 0.5, shaken: 0.35, prone: 0.15, sapped: 0.2, baned: 0.15, lit: 0.2, grab: 0.05 };
const AREA = [0.7, 0.55, 0.4, 0.3];
const SLOT_WORTH = [0, 7, 11, 20, 24, 29, 35, 41, 48, 60];
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const mean = (dmg) => dmg.reduce((s, d) => s + d.n * (d.d + 1) / 2 + d.plus, 0);

// ---------- odds ----------

const toHit = (bonus, ac, edge) => { const p = clamp((21 + bonus - ac) / 20, 0.05, 0.95); return edge > 0 ? 1 - (1 - p) * (1 - p) : edge < 0 ? p * p : p; };
const toFail = (dc, save, edge) => { const p = clamp((dc - 1 - save) / 20, 0, 1); return edge > 0 ? p * p : edge < 0 ? 1 - (1 - p) * (1 - p) : p; };
function factor(t, type, magic) {
  const c = t.t, body = PHYSICAL.has(type);
  if (c.immune.has(type) || (body && !magic && c.mundaneImmune)) return 0;
  const f = c.resist.has(type) || (body && (t.raging || (!magic && c.mundaneResist))) ? 0.5 : 1;
  return c.weak.has(type) ? f * 2 : f;
}
const expected = (t, dmg, magic) => { let s = 0; for (const d of dmg) s += factor(t, d.type, magic) * (d.n * (d.d + 1) / 2 + d.plus); return s; };
const diceOnly = (t, dmg, magic) => { let s = 0; for (const d of dmg) s += factor(t, d.type, magic) * d.n * (d.d + 1) / 2; return s; };

// ---------- getting ready ----------

let ids = 0;
/** Gives every option an id and a counter to draw from. Runs once a template. */
function ready(t) {
  if (t.left) return t;
  t.left = { ...(t.pools || {}) }; t.back = []; t.critAt ??= 20; t.front ??= 1;
  const walk = (o) => {
    if (!o || o.id) return;
    o.id = `o${++ids}`; o.mean = o.dmg ? mean(o.dmg) : 0;
    (o.parts || []).forEach(([p]) => walk(p)); (o.also || []).forEach(walk); (o.of || []).forEach(walk);
    o.draw = o.pool || (o.recharge || (o.uses && o.uses < 99) ? o.id : '');
  };
  const all = [...t.options, ...t.bonus, ...t.legendary.map((l) => l.option), ...(t.traits.aura ? [t.traits.aura] : []), ...(t.traits.burst ? [t.traits.burst] : [])];
  all.forEach(walk);
  const count = (o) => { if (o.draw) { t.left[o.draw] ??= o.uses || 1; if (o.recharge && !t.back.some(([k]) => k === o.draw)) t.back.push([o.draw, o.recharge]); } (o.parts || []).forEach(([p]) => count(p)); (o.also || []).forEach(count); };
  all.forEach(count);
  const T = t.traits;
  Object.assign(t.left, { legendary: T.legendaryResist || 0, surge: T.surge || 0, wind: T.wind?.uses || 0, rage: T.rage?.uses || 0, hands: T.hands || 0, smite: T.smite?.free || 0, indomitable: T.indomitable || 0, cutting: T.cutting?.uses || 0, innate: T.innate ? 1 : 0 });
  return t;
}

/** A creature's usual damage a round against a side: what makes it a threat. */
function output(t, ac, save, others) {
  let steady = 0, burst = 0;
  const one = (o) => {
    if (o.type === 'multi') return o.parts.reduce((s, [p, n]) => s + n * one(p), 0) + (o.also || []).reduce((s, a) => s + one(a) * (a.recharge ? 0.4 : a.uses ? 0.3 : 1), 0);
    if (o.type === 'one') return o.of.reduce((s, x) => s + one(x), 0) / o.of.length;
    const k = Math.min(others, o.targets || 1), caught = 1 + (k - 1) * 0.6;
    if (o.type === 'hit') return (o.rays || 1) * toHit(o.bonus, ac, 0) * (o.mean + (o.rider ? toFail(o.rider.dc, save, 0) * mean(o.rider.dmg) : 0));
    if (o.type === 'save') { const f = toFail(o.dc, save, 0); return caught * (o.mean * (f + (o.half ? (1 - f) / 2 : 0)) + (o.cond ? f * 8 * (WEIGHT[o.cond.kind] || 0) : 0)); }
    if (o.type === 'auto') return caught * o.mean * (o.rays || 1);
    return o.type === 'sure' ? 20 : 0;
  };
  for (const o of t.options) { const v = one(o), limited = o.slot || o.recharge || (o.uses && o.uses < 99); if (limited) burst = Math.max(burst, v); else steady = Math.max(steady, v); }
  let more = 0;
  for (const o of t.bonus) if (!o.slot) more = Math.max(more, one(o) * (o.recharge || o.pool ? 0.5 : 1));
  if (t.traits.once) more += mean(t.traits.once.dmg) * 0.8;
  if (t.legendaryUses) more += 3 * Math.max(0, ...t.legendary.map((l) => one(l.option) / l.cost)) * 0.8;
  if (t.traits.aura) more += one(t.traits.aura);
  return Math.max(1, steady + Math.max(0, burst - steady) * 0.35 + more);
}

// ---------- a fight ----------

/** Sets up a fight that can be played any number of times. `party`: members
 *  from party.js; `foes`: [{ creature, count }] with creatures from reader.js. */
export function stage({ party, foes, worn = false, harsh = false }) {
  const us = party.map(ready), them = foes.filter((f) => f.count > 0).map((f) => ({ creature: ready(f.creature), count: Math.min(60, f.count) }));
  const average = (list, get) => list.reduce((s, x) => s + get(x), 0) / Math.max(1, list.length);
  const crowd = them.flatMap((f) => Array(f.count).fill(f.creature)), saveOf = (list) => average(list, (c) => average(Object.values(c.saves), (v) => v));
  const threats = us.map((m) => output(m, average(crowd, (c) => c.ac), saveOf(crowd), crowd.length));
  return { us, them, worn, harsh, threats, foeThreats: them.map((f) => output(f.creature, average(us, (m) => m.ac), saveOf(us), us.length)) };
}

const enter = (t, side, threat, index, worn) => ({
  t, side, threat, index, ac: t.ac, max: t.hp, hp: worn ? Math.max(1, Math.ceil(t.hp * 0.7)) : t.hp, temp: 0, saves: t.saves, conds: [],
  out: false, held: false, blind: false, shaken: false, prone: false, sapped: false, baned: false, lit: false, crit: false, grab: false,
  slots: worn ? (t.slots || []).map((n) => Math.ceil(n / 2)) : (t.slots || []).slice(), left: worn ? Object.fromEntries(Object.entries(t.left).map(([k, n]) => [k, Math.ceil(n / 2)])) : { ...t.left },
  conc: null, mark: null, blessed: 0, guard: 0, hasted: false, raging: false, react: true, cast: false, down: false, dead: false, ok: 0, bad: 0, fails: 0, dealt: 0, last: null, safe: null, hurt: false, burnt: false, legend: t.legendaryUses || 0,
});

/** Plays the fight once. */
export function play(setup, rng) {
  const S = { rng, setup, harsh: setup.harsh, round: 0, by: new Map(), drops: setup.us.map(() => 0) };
  S.us = setup.us.map((t, i) => enter(t, 'us', setup.threats[i], i, setup.worn));
  S.them = setup.them.flatMap((f, g) => Array.from({ length: f.count }, () => enter(f.creature, 'them', setup.foeThreats[g], g, false)));
  S.up = S.us.slice(); S.foes = S.them.slice();
  // creatures of one kind act together, as at most tables
  const start = setup.them.map((f) => d20(S, 0) + f.creature.init);
  const order = [...S.us.map((u) => [u, d20(S, 0) + u.t.init + 0.5]), ...S.them.map((u) => [u, start[u.index]])].sort((a, b) => b[1] - a[1]).map(([u]) => u);
  const legends = S.them.filter((u) => u.legend);
  while (S.round < MAX_ROUNDS && S.up.length && S.foes.length) {
    S.round++; S.areas = { us: 0, them: 0 };
    size(S);
    for (const u of order) {
      if (u.dead || !S.up.length || !S.foes.length) continue;
      turn(S, u);
      if (S.round === 1 && u.t.traits.swift && !u.down) turn(S, u);
      if (u.side === 'us') for (const l of legends) if (!l.dead && l.uses > 0 && !l.out && S.up.length) legendary(S, l);
    }
  }
  const won = !S.foes.length;
  return { won, lost: !S.up.length, rounds: S.round, S };
}

function size(S) {
  let ours = 0, theirs = 0, hp = 0, foeHp = 0;
  for (const u of S.up) { ours += u.threat; hp += u.hp + u.temp; }
  for (const u of S.foes) { theirs += u.out ? u.threat * 0.4 : u.threat; foeHp += u.hp; }
  S.rounds = clamp(Math.min(foeHp / Math.max(1, ours), hp / Math.max(1, theirs)), 1, 6);
  S.danger = theirs * (foeHp / Math.max(1, ours)) / Math.max(1, hp);
  S.point = theirs * (S.rounds + 1) / Math.max(1, foeHp); // what one point of damage to a foe is worth
  S.ourPoint = ours * (S.rounds + 1) / Math.max(1, hp);
  S.thrift = clamp(1.05 - S.danger * 1.5, 0.05, 1);
}

// ---------- dice ----------

function d20(S, edge) { const a = 1 + Math.floor(S.rng() * 20); if (!edge) return a; const b = 1 + Math.floor(S.rng() * 20); return edge > 0 ? Math.max(a, b) : Math.min(a, b); }
const die = (S, d) => 1 + Math.floor(S.rng() * d);
function rolled(S, t, dmg, magic, crit) {
  let sum = 0;
  for (const d of dmg) { const f = factor(t, d.type, magic); if (!f) continue; let x = d.plus; for (let i = crit ? d.n * 2 : d.n; i > 0; i--) x += die(S, d.d); if (x > 0) sum += Math.floor(x * f); }
  return sum;
}

// ---------- conditions ----------

function flags(u) {
  u.out = u.held = u.blind = u.shaken = u.prone = u.sapped = u.baned = u.lit = u.crit = u.grab = false;
  for (const c of u.conds) { u[c.kind] = true; if (c.crit) u.crit = true; }
}
const steady = (t, c) => c.stem && t.t.steady.has(c.stem);
function impose(S, by, t, c, conc) {
  if (t.dead || t.down || steady(t, c) || t.conds.some((x) => x.kind === c.kind && x.stem === c.stem)) return false;
  t.conds.push({ ...c, by, conc }); flags(t);
  if (c.kind === 'out' && t.conc) letGo(S, t);
  return true;
}
const lift = (t, test) => { const n = t.conds.length; t.conds = t.conds.filter((c) => !test(c)); if (t.conds.length !== n) flags(t); };
function letGo(S, u) {
  const o = u.conc;
  if (!o) return;
  u.conc = null;
  for (const t of u.side === 'us' ? S.them : S.us) if (t.conds.length) lift(t, (c) => c.conc && c.by === u);
  if (o.buff === 'mark') u.mark = null;
  if (o.buff === 'bless') for (const t of u.side === 'us' ? S.us : S.them) t.blessed = 0;
  if (o.buff === 'guard' || o.buff === 'haste') for (const t of u.side === 'us' ? S.us : S.them) { t.guard = 0; t.hasted = false; }
}
function wardOf(S, t) {
  if (t.side !== 'us') return 0;
  let best = 0;
  for (const u of S.up) if (u.t.traits.ward && !u.out && (u === t || t.t.front >= 2)) best = Math.max(best, u.t.traits.ward);
  return best;
}
/** Does `t` make its save? `grave`: worth a legendary resistance. */
function holds(S, t, dc, ability, magic, grave) {
  if (t.crit && (ability === 'str' || ability === 'dex')) return false;
  const T = t.t.traits, edge = (magic && T.magicResist ? 1 : 0) + (ability === 'dex' && T.dangerSense ? 1 : 0) + (ability === 'str' && t.raging ? 1 : 0) - (ability === 'dex' && t.held ? 1 : 0);
  const bonus = (t.saves[ability] || 0) + wardOf(S, t) + (t.blessed ? die(S, 4) : 0) - (t.baned ? die(S, 4) : 0);
  if (d20(S, edge) + bonus >= dc) return true;
  if (grave && t.left.indomitable > 0) { t.left.indomitable--; if (d20(S, edge) + bonus + t.t.level >= dc) return true; }
  if (grave && t.left.legendary > 0) { t.left.legendary--; return true; }
  return false;
}

// ---------- damage ----------

function harm(S, by, t, amount, o, crit) {
  if (amount <= 0 || t.dead) return;
  if (t.down) { t.bad += crit ? 2 : 1; if (t.bad >= 3) t.dead = true; return; }
  if (t.temp) { const soak = Math.min(t.temp, amount); t.temp -= soak; amount -= soak; if (!amount) return; }
  const took = Math.min(t.hp, amount);
  t.hp -= amount; t.hurt = true;
  if (by) { by.dealt += took; if (by.side === 'them') { const k = `${by.index}|${o?.name || ''}`; S.by.set(k, (S.by.get(k) || 0) + took); } }
  if (t.conds.length) lift(t, (c) => c.wakes);
  if (t.t.traits.regen && (o?.dmg || []).some((d) => t.t.traits.regen.stops.has(d.type))) t.burnt = true;
  if (t.hp <= 0) return falls(S, by, t, -t.hp, o, crit);
  if (t.conc && !holds(S, t, clamp(Math.floor(amount / 2), 10, 30), 'con')) letGo(S, t);
}
function falls(S, by, t, over, o, crit) {
  const T = t.t.traits;
  if (t.side === 'them') {
    if (T.fortitude && !crit && !(o?.dmg || []).some((d) => d.type === 'radiant') && d20(S, 0) + t.saves.con >= 5 + over + 1) { t.hp = 1; return; }
    t.hp = 0; t.dead = true; letGo(S, t); S.foes = S.foes.filter((x) => x !== t);
    if (by?.t.traits.feast) by.temp = Math.max(by.temp, by.t.traits.feast);
    if (T.burst) spread(S, t, { ...T.burst, targets: Math.min(2, T.burst.targets || 1) }, null);
    return;
  }
  if (T.relentless && t.raging && d20(S, 0) + t.saves.con >= 10 + 5 * t.fails++) { t.hp = T.relentless; return; }
  t.hp = 0; letGo(S, t); t.raging = false; t.conds = []; flags(t); t.down = true; t.ok = t.bad = 0; S.drops[t.index]++;
  S.up = S.up.filter((x) => x !== t);
  if (over >= t.max) t.dead = true;
}
function mend(S, t, amount) {
  if (t.dead || amount <= 0) return;
  if (t.down) { t.down = false; t.hp = 0; S.up.push(t); }
  t.hp = Math.min(t.max, t.hp + amount);
}

// ---------- attacks ----------

function edgeOf(S, u, t, o) {
  if (t.t.traits.elusive && !t.out) return u.blind || u.held || u.shaken || u.sapped ? -1 : 0;
  let up = t.out || t.held || t.blind || t.lit || (t.prone && o.melee) || (t.reckless && u.side !== t.side) || u.reckless && o.melee || u.innate && o.spell, bad = u.blind || u.held || u.shaken || u.prone || u.sapped || (t.prone && !o.melee);
  if (!up && u.t.traits.pack && S.foes.length > 1) up = true;
  if (!up && o.edge && S.rng() < o.edge) up = true;
  return up ? (bad ? 0 : 1) : bad ? -1 : 0;
}
function strike(S, u, t, o) {
  const T = u.t.traits, edge = edgeOf(S, u, t, o), nat = d20(S, edge), crit20 = nat >= u.t.critAt || nat === 20;
  if (u.sapped) lift(u, (c) => c.kind === 'sapped');
  let total = nat + o.bonus + (u.blessed ? die(S, 4) : 0) - (u.baned ? die(S, 4) : 0), ac = t.ac + t.guard;
  let hit = nat !== 1 && (crit20 || total >= ac);
  if (t.lit) lift(t, (c) => c.until === 'once');
  if (hit && !crit20 && t.side === 'us') {
    const heavy = o.mean > t.hp * 0.2 || S.danger > 0.35;
    if (heavy && t.t.traits.shield && t.react && !t.out && total < ac + 5) { const s = t.slots.findIndex((n) => n > 0); if (s >= 0 && s < 2) { t.slots[s]--; t.react = false; t.guard += 5; t.shielded = true; hit = false; } }
    if (hit && heavy) for (const b of S.up) if (b.left.cutting > 0 && b.react && !b.out && total < ac + b.t.traits.cutting.d * 0.7) { b.left.cutting--; b.react = false; if (total - die(S, b.t.traits.cutting.d) < ac) hit = false; break; }
  }
  if (!hit) { if (o.graze) harm(S, u, t, Math.floor(rolled(S, t, o.dmg, o.magic, false) * o.graze), o, false); return false; }
  const crit = crit20 || (t.crit && o.melee);
  let amount = rolled(S, t, o.dmg, o.magic, crit);
  if (o.melee && u.raging) amount += Math.floor(T.rage.plus * factor(t, o.dmg[0]?.type, o.magic));
  if (u.mark) amount += rolled(S, t, u.mark, true, crit);
  if (T.once && !u.onceUsed && (T.once.when !== 'rage' || u.raging) && (T.once.when !== 'hurt' || t.hurt) && (T.once.when !== 'ally' || edge > 0 || (edge === 0 && S.up.length > 1))) { u.onceUsed = true; amount += rolled(S, t, T.once.dmg || T.once, o.magic, crit); }
  if (T.smite && o.melee && !u.quick) amount += smite(S, u, t, crit, amount);
  if (t.side === 'us' && t.react && !t.out) {
    if (t.t.traits.uncanny && amount > t.hp * 0.15) { t.react = false; amount = Math.floor(amount / 2); }
    else if (t.t.traits.deflect && !o.spell && PHYSICAL.has(o.dmg[0]?.type)) { t.react = false; amount = Math.max(0, amount - die(S, t.t.traits.deflect.d) - t.t.traits.deflect.plus); }
  }
  harm(S, u, t, amount, o, crit);
  if (o.drain) u.hp = Math.min(u.max, u.hp + Math.floor(amount / 2));
  if (t.dead || t.down) return true;
  if (o.cond) impose(S, u, t, o.cond, false);
  if (o.rider && !holds(S, t, o.rider.dc, o.rider.save, false, !!o.rider.cond && WEIGHT[o.rider.cond.kind] >= 0.45)) { harm(S, u, t, rolled(S, t, o.rider.dmg, true, false), o.rider, false); if (o.rider.cond && !t.down && !t.dead) impose(S, u, t, { ...o.rider.cond, dc: o.rider.dc, save: o.rider.save }, false); }
  else if (o.rider?.half) harm(S, u, t, Math.floor(rolled(S, t, o.rider.dmg, true, false) / 2), o.rider, false);
  if (T.stun && !u.stunned && u.left.focus > 1 && !t.out && !t.t.steady.has('stunned') && !t.dead && t.threat * 3 > S.foes.reduce((s, x) => s + x.threat, 0) / S.foes.length) {
    u.stunned = true; u.left.focus--;
    if (!holds(S, t, T.stun.dc, 'con', false, true)) impose(S, u, t, { kind: 'out', until: 'turn', stem: 'stunned' }, false);
  }
  return true;
}
/** The paladin's bonus action after a hit: a free one, or a slot when it pays. */
function smite(S, u, t, crit, sofar) {
  if (t.hp <= sofar) return 0;
  let rank = -1;
  if (u.left.smite > 0) rank = 0;
  else for (let i = u.slots.length - 1; i >= 0; i--) if (u.slots[i] > 0 && !u.cast) { const gain = Math.min(t.hp - sofar, (2 + i) * 4.5 * (crit ? 2 : 1)) * S.point; if (gain > SLOT_WORTH[i + 1] * S.point * S.thrift) { rank = i; break; } }
  if (rank < 0) return 0;
  if (u.left.smite > 0) u.left.smite--; else { u.slots[rank]--; u.cast = true; }
  u.quick = true;
  const extra = /undead|fiend/.test(t.t.nature) ? 1 : 0;
  return rolled(S, t, [{ n: 2 + Math.min(4, rank) + extra, d: 8, plus: 0, type: 'radiant' }], true, crit);
}
/** A save against one creature. */
function blast(S, u, t, o) {
  const grave = (!!o.cond && WEIGHT[o.cond.kind] >= 0.45 && !steady(t, o.cond)) || (o.dmg.length > 0 && o.mean > t.hp * 0.45), made = holds(S, t, o.dc, o.save, o.magic, grave);
  const evade = o.save === 'dex' && t.t.traits.evasion && !t.out;
  let amount = o.dmg.length ? rolled(S, t, o.dmg, true, false) : 0;
  if (made) amount = o.half ? (evade ? 0 : Math.floor(amount / 2)) : o.graze ? Math.floor(amount * o.graze) : 0; else if (evade && o.half) amount = Math.floor(amount / 2);
  harm(S, u, t, amount, o, false);
  if (!made && o.cond && !t.dead && !t.down) impose(S, u, t, o.cond, !!o.conc);
}
/** Who an area catches: its first target, and most of the others that fit. */
function caught(S, u, o, first) {
  const all = (u.side === 'us' ? S.foes : S.up).filter((t) => !o.only || t.t.nature === o.only), out = first && all.includes(first) ? [first] : [];
  const rest = all.filter((t) => t !== first), many = (o.targets || 1) > 1;
  // people spread out once the fireballs start
  const odds = many ? AREA[Math.min(AREA.length - 1, S.areas[u.side]++)] : 0;
  for (let room = (o.targets || 1) - out.length; room > 0 && rest.length; room--) { const [t] = rest.splice(u.side === 'us' ? 0 : pickIndex(S, rest, true), 1); if (!out.length || S.rng() < odds) out.push(t); }
  return out;
}
function spread(S, u, o, first) {
  for (const t of caught(S, u, o, first)) if (!t.dead && !t.down) { if (o.type === 'auto') harm(S, u, t, rolled(S, t, o.dmg, true, false), o, false); else blast(S, u, t, o); }
}

// ---------- choosing ----------

const canUse = (u, o) => !(o.slot && (u.cast || !(u.slots[o.slot - 1] > 0))) && !(o.draw && !((u.left[o.draw] ?? 0) >= (o.cost || 1))) && !(o.conc && u.conc);
const spend = (u, o) => { if (o.slot) { u.slots[o.slot - 1]--; u.cast = true; } if (o.draw) u.left[o.draw] -= o.cost || 1; };
const pickIndex = (S, list, any) => {
  // the front row stands in the way of most melee attacks
  let sum = 0;
  for (const t of list) sum += any ? 1 : t.t.front;
  let x = S.rng() * sum;
  for (let i = 0; i < list.length; i++) { x -= any ? 1 : list[i].t.front; if (x <= 0) return i; }
  return list.length - 1;
};
const share = (S, t, d) => t.threat * (S.rounds + 1) * Math.min(1, d / Math.max(1, t.hp));

/** What a failed save or a hit is worth beyond damage. */
function control(S, t, c, p) {
  if (!c || steady(t, c) || t[c.kind] || (t.out && c.kind !== 'lit') || !p) return 0;
  const chance = t.left.legendary > 0 ? p * 0.2 : p, lasts = c.until === 'turn' || c.until === 'once' ? 1 : c.until === 'save' ? Math.min(S.rounds, 1 / Math.max(0.15, 1 - p)) : S.rounds * (c.wakes ? 0.5 : 0.9);
  // most creatures would rather bite than bewitch
  return chance * (WEIGHT[c.kind] || 0) * t.threat * lasts * (c.kind === 'out' ? 1.15 : 1) * (t.side === 'us' && !S.harsh ? 0.6 : 1);
}
function hitChance(S, u, t, o) {
  const up = t.out || t.held || t.blind || t.lit || (t.prone && o.melee) || u.reckless && o.melee || u.innate && o.spell, bad = u.blind || u.held || u.shaken || u.prone;
  return toHit(o.bonus + (u.blessed ? 2.5 : 0) - (u.baned ? 2.5 : 0), t.ac + t.guard, up ? (bad ? 0 : 1) : bad ? -1 : 0);
}
function hitDamage(S, u, t, o, n) {
  const p = hitChance(S, u, t, o), c = Math.min(p, (21 - u.t.critAt) / 20);
  let d = n * (p * expected(t, o.dmg, o.magic) + c * diceOnly(t, o.dmg, o.magic) + (o.graze ? (1 - p) * o.graze * o.mean : 0));
  if (u.mark) d += n * p * mean(u.mark);
  if (u.raging && o.melee) d += n * p * u.t.traits.rage.plus;
  if (u.t.traits.once && !u.onceUsed) d += (1 - (1 - p) ** n) * mean(u.t.traits.once.dmg || u.t.traits.once) * 0.85;
  if (o.rider) d += n * p * toFail(o.rider.dc, t.saves[o.rider.save], 0) * mean(o.rider.dmg);
  return d;
}
let aim = null; // the target the last value() settled on
/** What using an option now is worth, and on whom (in `aim`). */
function value(S, u, o, given) {
  const foes = given ? [given] : u.side === 'us' ? S.foes : S.up;
  aim = given || null;
  if (o.type === 'hit' || (o.type === 'multi' && o.parts[0][0].type === 'hit')) {
    let best = -1;
    for (const t of foes) {
      let v = 0, d = 0;
      if (o.type === 'hit') { const n = o.rays || 1, p = hitChance(S, u, t, o); d = hitDamage(S, u, t, o, n); v = control(S, t, o.cond || o.rider?.cond, o.rider ? p * toFail(o.rider.dc, t.saves[o.rider.save], 0) : 1 - (1 - p) ** n); }
      else { for (const [p, n] of o.parts) { d += p.type === 'hit' ? hitDamage(S, u, t, p, n) : 0; if (p.cond || p.rider?.cond) v += control(S, t, p.cond || p.rider.cond, 0.6); } }
      v += d > t.hp && foes.length > 1 && o.type === 'multi' ? share(S, t, d) + (d - t.hp) * S.point * 0.6 : share(S, t, d);
      if (v > best) { best = v; aim = t; }
    }
    if (o.type === 'multi') { const keep = aim; for (const a of o.also) if (canUse(u, a)) best += value(S, u, a, given); aim = keep; }
    return best;
  }
  if (o.type === 'multi') return o.parts.reduce((s, [p, n]) => s + n * value(S, u, p, given), 0);
  if (o.type === 'one') return o.of.reduce((s, x) => s + value(S, u, x, given), 0) / o.of.length;
  if (o.type === 'save' || o.type === 'auto') {
    const all = (u.side === 'us' ? S.foes : S.up), worth = [];
    for (const t of all) {
      if ((o.only && t.t.nature !== o.only) || (o.needs && !(t.grab || t.held || t.out))) continue;
      const p = o.type === 'auto' ? 1 : toFail(o.dc, t.saves[o.save], (o.magic && t.t.traits.magicResist) ? 1 : 0), d = o.dmg.length ? expected(t, o.dmg, true) * (o.rays && o.type === 'auto' ? o.rays : 1) * (p + (o.half ? (1 - p) / 2 : o.graze ? (1 - p) * o.graze : 0)) : 0;
      worth.push([share(S, t, d) + (o.again ? Math.min(S.rounds - 1, 3) * 0.7 * d * S.point : 0) + control(S, t, o.cond, p), t]);
    }
    if (!worth.length) return 0;
    worth.sort((a, b) => b[0] - a[0]);
    aim = given && !o.needs && !o.only && !(o.targets > 1) ? given : worth[0][1];
    let v = worth[0][0];
    for (let i = 1; i < Math.min(o.targets || 1, worth.length); i++) v += worth[i][0] * 0.75;
    return v;
  }
  if (o.type === 'sure') { let best = 0; for (const t of foes) if (t.hp <= o.limit) { const v = o.kills ? share(S, t, 9999) : control(S, t, o.cond, 1); if (v > best) { best = v; aim = t; } } return best; }
  if (o.type === 'heal') return u.side === 'us' ? healing(S, u, o) : 0;
  if (o.type === 'buff') return buffing(S, u, o);
  return 0;
}
function healing(S, u, o) {
  const h = o.heal.n * (o.heal.d + 1) / 2 + o.heal.plus;
  let best = 0, sum = 0, n = 0;
  for (const a of S.us) {
    if (a.dead) continue;
    const missing = a.max - a.hp, weak = a.hp < a.max * 0.4;
    if (o.name === 'Preserve Life' && a.hp >= a.max / 2) continue;
    const v = a.down ? a.threat * Math.max(1, S.rounds - 1) * 0.8 + h * S.ourPoint * 0.5 + a.bad * 4 * S.ourPoint : missing > 0 ? Math.min(missing, h) * S.ourPoint * (weak ? 0.9 : 0.25) : 0;
    if (v > 0) { n++; sum += v; }
    if (v > best) { best = v; aim = a; }
  }
  return o.targets > 1 ? (o.share ? Math.max(best, sum / Math.max(1, n)) : best + (sum - best) * 0.8) : best;
}
function buffing(S, u, o) {
  const left = Math.max(0, S.rounds - 0.5), friends = u.side === 'us' ? S.up : S.foes, point = u.side === 'us' ? S.point : S.ourPoint;
  if (o.buff === 'mark') { const m = u.t.options.find((x) => x.weapon || x.key === 'eldritch blast'), n = !m ? 1 : m.type === 'multi' ? m.parts.reduce((s, [, k]) => s + k, 0) : m.rays || 1; return u.mark ? 0 : mean(o.dmg) * n * 0.65 * left * point; }
  if (o.buff === 'bless') return friends.some((f) => f.blessed) ? 0 : friends.slice().sort((a, b) => b.threat - a.threat).slice(0, o.targets).reduce((s, f) => s + f.threat, 0) * 0.17 * left * point + S.ourPoint * 3;
  if (o.buff === 'haste') return friends.some((f) => f.hasted) ? 0 : Math.max(0, ...friends.filter((f) => f !== u).map((f) => f.threat)) * 0.4 * left * point;
  return u.guard ? 0 : u.threat * 0.05 * left;
}

// ---------- turns ----------

function use(S, u, o, target) {
  if (o.type === 'multi') {
    let t = target;
    spend(u, o);
    for (const a of o.also || []) if (canUse(u, a)) { value(S, u, a, u.side === 'us' ? null : target); use(S, u, a, aim); }
    for (const [p, n] of o.parts) for (let i = 0; i < n; i++) {
      if (!S.up.length || !S.foes.length || u.dead || u.down) return;
      if (!t || t.dead || t.down) t = next(S, u, p);
      if (!t) return;
      if (p.type === 'hit') { for (let r = p.rays || 1; r > 0 && t && !t.dead; r--) strike(S, u, t, p); } else use(S, u, p, t);
    }
    return;
  }
  if (o.type === 'one') { const list = o.of.filter((x) => canUse(u, x)); if (list.length) use(S, u, list[Math.floor(S.rng() * list.length)], target); return; }
  spend(u, o);
  if (o.conc) { u.conc = o; u.fresh = true; }
  if (o.type === 'hit') { let t = target; for (let r = o.rays || 1; r > 0; r--) { if (!t || t.dead || t.down) t = next(S, u, o); if (!t) break; strike(S, u, t, o); } }
  else if (o.type === 'save') spread(S, u, o, target);
  else if (o.type === 'auto') { if (o.targets > 1) spread(S, u, o, target); else { let t = target; for (let r = o.rays || 1; r > 0; r--) { if (!t || t.dead || t.down) t = next(S, u, o); if (!t) break; harm(S, u, t, rolled(S, t, o.dmg, true, false), o, false); } } }
  else if (o.type === 'sure') { if (target && target.hp <= o.limit) { if (o.kills) harm(S, u, target, target.hp + target.temp, o, false); else if (o.cond) impose(S, u, target, o.cond, false); } }
  else if (o.type === 'heal') cure(S, u, o, target);
  else if (o.type === 'buff') buff(S, u, o);
}
function cure(S, u, o, target) {
  const amount = () => { let x = o.heal.plus; for (let i = 0; i < o.heal.n; i++) x += die(S, o.heal.d); return x; };
  const hurt = S.us.filter((a) => !a.dead && a.hp < a.max && (!o.share || a.hp < a.max / 2)).sort((a, b) => (a === target ? -1 : b === target ? 1 : a.hp / a.max - b.hp / b.max)).slice(0, o.targets || 1);
  if (o.share) { let pool = amount(); for (const a of hurt) { const give = Math.min(pool, Math.floor(a.max / 2) - a.hp); if (give > 0) { mend(S, a, give); pool -= give; } } } else for (const a of hurt) mend(S, a, amount());
}
function buff(S, u, o) {
  const friends = (u.side === 'us' ? S.up : S.foes).slice().sort((a, b) => b.threat - a.threat);
  if (o.buff === 'mark') u.mark = o.dmg;
  else if (o.buff === 'bless') friends.slice(0, o.targets).forEach((f) => { f.blessed = 1; });
  else if (o.buff === 'haste') { const f = friends.find((x) => x !== u) || u; f.hasted = true; f.guard += 2; } else u.guard += 2;
}
/** Another target once the first is gone. */
function next(S, u, o) {
  if (u.side === 'us') { let best = null, v = -1; for (const t of S.foes) { const x = share(S, t, o.mean || 5); if (x > v) { v = x; best = t; } } return best; }
  return S.up.length ? S.up[pickIndex(S, S.up, !o.melee)] : null;
}
/** A foe's mind: it stays on whom it is fighting, or turns to whoever is near. */
function prey(S, u) {
  if (u.last && !u.last.down && !u.last.dead && S.rng() < 0.65) return u.last;
  const far = u.t.options.some((o) => o.ranged || o.type === 'save');
  if (S.harsh && S.rng() < 0.6) return (u.last = S.up.slice().sort((a, b) => (a.hp / a.t.ac) - (b.hp / b.t.ac))[0]);
  return (u.last = S.up[pickIndex(S, S.up, far && S.rng() < 0.4)]);
}
function choose(S, u, list) {
  let best = null, top = 0, who = null;
  const mark = u.side === 'us' ? null : prey(S, u);
  for (const o of list) {
    if (!canUse(u, o)) continue;
    let v = value(S, u, o, mark), t = aim;
    if (o.slot) v -= SLOT_WORTH[o.slot] * S.point * S.thrift; else if (u.side === 'us' && o.pool) v -= 3 * (o.cost || 1) * S.point * S.thrift;
    if (u.side === 'them') v *= 0.88 + S.rng() * 0.24;
    if (v > top) { top = v; best = o; who = t; }
  }
  aim = who;
  return best;
}

function turn(S, u) {
  const T = u.t.traits;
  u.react = true; u.cast = false; u.quick = false; u.onceUsed = false; u.stunned = false; u.uses = u.legend; u.told = null; u.fresh = false;
  if (u.shielded) { u.guard -= 5; u.shielded = false; }
  if (u.down) return dying(S, u);
  if (T.regen && !u.burnt) u.hp = Math.min(u.max, u.hp + T.regen.hp);
  u.burnt = false;
  if (T.survivor && u.hp < u.max / 2) u.hp += T.survivor;
  for (const [k, n] of u.t.back) if (!u.left[k] && die(S, 6) >= n) u.left[k] = 1;
  // what is already in the air, or in one's flesh, keeps hurting
  for (const c of u.conds.slice()) if (c.dmg) { harm(S, c.by?.dead ? null : c.by, u, rolled(S, u, c.dmg, true, false), c, false); if (u.down || u.dead) return undefined; }
  if (u.conc?.again === 'free') spread(S, u, { ...u.conc, cond: null }, null);
  if (T.aura && S.up.length) aura(S, u, T.aura);
  if (u.conds.length) lift(u, (c) => c.kind === 'prone');
  if (!u.out && S.up.length && S.foes.length) {
    if (T.rage && !u.raging && u.left.rage > 0) { u.raging = true; u.left.rage--; u.quick = true; }
    u.reckless = !!T.reckless && (u.side === 'them' || u.raging || S.danger > 0.3);
    if (u.left.innate > 0 && S.danger > 0.3 && !u.innate) { u.left.innate--; u.innate = true; u.quick = true; }
    let acts = 1;
    if (u.left.surge > 0 && S.danger > 0.3) { u.left.surge--; acts++; }
    if (!u.quick) quickly(S, u, true);
    while (acts-- > 0 && S.up.length && S.foes.length && !u.down && !u.dead) {
      const again = u.conc?.again === 'action' && !u.fresh ? [{ ...u.conc, conc: false, slot: 0, draw: '' }] : [], o = choose(S, u, again.length ? [...u.t.options, ...again] : u.t.options);
      if (o) use(S, u, o, aim);
      if (u.hasted && S.foes.length) { const w = u.t.options.find((x) => x.weapon), one = w?.type === 'multi' ? w.parts[0][0] : w; if (one) { const t = next(S, u, one); if (t) strike(S, u, t, one); } }
    }
    if (!u.quick && !u.down && !u.dead && S.up.length && S.foes.length) quickly(S, u, false);
  }
  for (const c of u.conds.slice()) {
    if (c.until === 'turn') lift(u, (x) => x === c);
    else if (c.until === 'save') { if (holds(S, u, c.dc || 12, c.save || 'con', c.magic, false)) lift(u, (x) => x === c); else if (c.worsens) { c.kind = 'out'; c.until = 'fight'; c.worsens = false; c.wakes = false; flags(u); } }
  }
}
function aura(S, u, a) {
  if (a.type === 'auto') return spread(S, u, a, null);
  const t = S.up[pickIndex(S, S.up, false)];
  if (!t || (a.onceEach && t.safe?.has(a.id))) return undefined;
  const before = t.conds.length;
  blast(S, u, t, a);
  if (a.onceEach && t.conds.length === before) (t.safe ??= new Set()).add(a.id);
  return undefined;
}
/** Bonus actions: `first` ones set up the turn, the others follow it. */
function quickly(S, u, first) {
  const T = u.t.traits;
  if (first) {
    if (u.left.hands > 0) {
      const a = S.us.find((x) => x.down && !x.dead) || (u.hp < u.max * 0.35 ? u : null);
      if (a) { const give = Math.min(u.left.hands, a.down ? Math.max(5, Math.ceil(u.t.traits.hands / 3)) : Math.ceil(u.max / 2)); u.left.hands -= give; mend(S, a, give); u.quick = true; return; }
    }
    if (u.left.wind > 0 && u.hp < u.max * 0.5) { u.left.wind--; u.hp = Math.min(u.max, u.hp + die(S, T.wind.dice.d) + T.wind.dice.plus); u.quick = true; return; }
    const early = u.t.bonus.filter((o) => o.type === 'buff' || o.type === 'heal'), o = early.length ? choose(S, u, early) : null;
    if (o && (o.type === 'buff' || aim?.down)) { use(S, u, o, aim); u.quick = true; }
    return;
  }
  const again = u.conc?.again === 'bonus' && !u.fresh ? [{ ...u.conc, conc: false, slot: 0, draw: '' }] : [], o = choose(S, u, again.length ? [...u.t.bonus, ...again] : u.t.bonus);
  if (o) { use(S, u, o, aim); u.quick = true; }
}
function dying(S, u) {
  const nat = d20(S, u.t.traits.survivor ? 1 : 0);
  if (u.ok >= 3) return;
  if (nat === 20) return mend(S, u, 1);
  if (nat === 1) u.bad += 2; else if (nat >= 10) u.ok++; else u.bad++;
  if (u.bad >= 3) u.dead = true;
  // foes that play to kill finish the fallen
  else if (S.harsh && S.foes.length && S.rng() < 0.15) { u.bad += 2; if (u.bad >= 3) u.dead = true; }
}
/** One legendary action after a party member's turn. */
function legendary(S, u) {
  const list = u.t.legendary.filter((l) => l.cost <= u.uses && canUse(u, l.option) && !(l.onceRound && u.told?.includes(l)));
  if (!list.length) return;
  const mark = prey(S, u);
  let best = null, top = 0, who = null;
  for (const l of list) { const v = value(S, u, l.option, mark) / l.cost * (0.8 + S.rng() * 0.4); if (v > top) { top = v; best = l; who = aim; } }
  if (!best) return;
  u.uses -= best.cost; (u.told ??= []).push(best);
  use(S, u, best.option, who);
}

// ---------- counting ----------

/** An empty count for a stage; add fights to it in as many goes as you like. */
export function tally(setup) {
  return { setup, fights: 0, won: 0, lost: 0, rounds: 0, dropped: 0, died: 0, deaths: 0, hp: 0, slots: 0, slotsMax: 0, bad: 0,
    members: setup.us.map((m) => ({ name: m.name, dealt: 0, down: 0, dead: 0 })), attacks: new Map(), lengths: [] };
}
export function runFights(count, n, seed) {
  const { setup } = count;
  for (let i = 0; i < n; i++) {
    const { won, lost, rounds, S } = play(setup, makeRng(`${seed}:${count.fights}`));
    count.fights++; count.rounds += rounds; count.lengths[rounds] = (count.lengths[rounds] || 0) + 1;
    if (won) count.won++; if (lost) count.lost++;
    const gone = S.us.filter((u) => u.dead || (lost && u.down)).length;
    if (S.drops.some(Boolean)) count.dropped++;
    if (gone) count.died++;
    count.deaths += gone;
    let hp = 0, max = 0;
    S.us.forEach((u, k) => {
      const m = count.members[k];
      m.dealt += u.dealt; if (S.drops[k]) m.down++; if (u.dead || (lost && u.down)) m.dead++;
      hp += u.hp; max += u.max;
      u.slots.forEach((n2, r) => { count.slots += n2 * (r + 1); }); (u.t.slots || []).forEach((n2, r) => { count.slotsMax += n2 * (r + 1); });
    });
    count.hp += hp / Math.max(1, max);
    for (const [k, v] of S.by) count.attacks.set(k, (count.attacks.get(k) || 0) + v);
  }
  return count;
}
/** The count as plain shares and averages. */
export function sum(count) {
  const n = Math.max(1, count.fights), total = count.members.reduce((s, m) => s + m.dealt, 0) || 1, hurt = [...count.attacks.values()].reduce((s, v) => s + v, 0) || 1;
  return {
    fights: count.fights, win: count.won / n, wipe: count.lost / n, drop: count.dropped / n, death: count.died / n, deaths: count.deaths / n, rounds: count.rounds / n, hp: count.hp / n, slots: count.slotsMax ? count.slots / count.slotsMax : null,
    members: count.members.map((m) => ({ name: m.name, share: m.dealt / total, perFight: m.dealt / n, down: m.down / n, dead: m.dead / n })),
    attacks: [...count.attacks].map(([k, v]) => { const [group, ...name] = k.split('|'); return { creature: count.setup.them[group].creature.name, name: name.join('|') || 'attack', share: v / hurt }; }).sort((a, b) => b.share - a.share),
  };
}

/** Plain words for a result. */
export function verdict(r) {
  if (r.win < 0.35) return { key: 'deadly', word: 'Likely defeat', text: 'The party loses this more often than not.' };
  if (r.win < 0.8) return { key: 'brutal', word: 'Could go either way', text: 'A real chance that the party is wiped out.' };
  if (r.death >= 0.25 || r.win < 0.94) return { key: 'hard', word: 'Very dangerous', text: 'The party usually wins, but someone may well die.' };
  if (r.drop >= 0.4) return { key: 'tough', word: 'Hard fought', text: 'Expect someone to go down before it is over.' };
  if (r.drop >= 0.1 || r.hp < 0.6) return { key: 'fair', word: 'A solid fight', text: 'It costs hit points and spells, and the party should hold.' };
  return { key: 'easy', word: 'Easy win', text: 'The party walks through this one.' };
}
