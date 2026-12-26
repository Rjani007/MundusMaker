// The template party for the fight simulator: every SRD class at every level,
// built from the class rules of the SRD 5.2.1 (CC-BY-4.0) as plain numbers. Pure.
//
// These are ordinary characters, not optimized ones: the standard 17 in the main
// ability, raised at levels 4 and 8, the usual weapon and armor, the SRD subclass
// and a short list of the spells people really cast in a fight. Feats, species
// and consumables are left out.

import { SPELLS, spellAt, diceOf } from './spells.js';

export const PARTY_ORDER = ['Fighter', 'Cleric', 'Rogue', 'Wizard', 'Barbarian', 'Bard', 'Ranger', 'Sorcerer', 'Paladin', 'Druid', 'Monk', 'Warlock'];
const prof = (level) => 2 + Math.floor((level - 1) / 4);
const at = (level, steps) => steps.reduce((out, [from, value]) => (level >= from ? value : out), 0);
/** Magic gear: what characters of a level usually carry, as plain bonuses to
 *  weapons and spells, armor class and saving throws. */
export const GEAR = {
  none: () => ({ hit: 0, ac: 0, save: 0 }),
  typical: (level) => ({ hit: at(level, [[5, 1], [11, 2], [17, 3]]), ac: at(level, [[8, 1], [14, 2], [18, 3]]), save: at(level, [[11, 1], [17, 2]]) }),
};
const FULL = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
const HALF = [[2], [2], [3], [3], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3, 2], [4, 3, 2], [4, 3, 3], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2]];
const pact = (level) => { const slots = [], rank = Math.min(5, Math.ceil(level / 2)); slots[rank - 1] = at(level, [[1, 1], [2, 2], [11, 3], [17, 4]]); for (const [from, r] of [[11, 6], [13, 7], [15, 8], [17, 9]]) if (level >= from) slots[r - 1] = 1; return Array.from({ length: 9 }, (_, i) => slots[i] || 0); };

// What each caster casts from a slot of each level.
const BOOKS = {
  Wizard: { 0: ['fire bolt'], 1: ['magic missile', 'sleep', 'burning hands'], 2: ['scorching ray', 'web', 'shatter'], 3: ['fireball', 'slow'], 4: ['ice storm', 'wall of fire', 'fireball'], 5: ['cone of cold', 'hold monster'], 6: ['chain lightning', 'disintegrate'], 7: ['delayed blast fireball', 'finger of death'], 8: ['sunburst', 'delayed blast fireball'], 9: ['meteor swarm', 'power word kill'] },
  Sorcerer: { 0: ['fire bolt'], 1: ['burning hands', 'chromatic orb'], 2: ['scorching ray', 'web'], 3: ['fireball', 'slow'], 4: ['wall of fire', 'fireball'], 5: ['cone of cold', 'hold monster'], 6: ['chain lightning', 'disintegrate'], 7: ['delayed blast fireball'], 8: ['sunburst'], 9: ['meteor swarm'] },
  Cleric: { 0: ['sacred flame'], 1: ['guiding bolt', 'bless', 'healing word', 'cure wounds'], 2: ['spiritual weapon', 'hold person', 'healing word'], 3: ['spirit guardians', 'mass healing word'], 4: ['spirit guardians', 'banishment', 'cure wounds'], 5: ['flame strike', 'mass cure wounds', 'spirit guardians'], 6: ['harm', 'heal'], 7: ['fire storm', 'heal'], 8: ['sunburst', 'heal'], 9: ['mass heal'] },
  Druid: { 0: ['starry wisp'], 1: ['faerie fire', 'entangle', 'healing word', 'cure wounds'], 2: ['moonbeam', 'hold person', 'healing word'], 3: ['call lightning', 'conjure animals', 'mass healing word'], 4: ['ice storm', 'conjure woodland beings', 'blight'], 5: ['cone of cold', 'insect plague', 'conjure woodland beings'], 6: ['sunbeam', 'heal'], 7: ['fire storm', 'heal'], 8: ['sunburst', 'heal'], 9: ['fire storm', 'heal'] },
  Bard: { 0: ['vicious mockery'], 1: ['dissonant whispers', 'faerie fire', 'healing word', 'hideous laughter'], 2: ['hold person', 'shatter', 'heat metal', 'healing word'], 3: ['hypnotic pattern', 'fear', 'mass healing word'], 4: ['confusion', 'phantasmal killer', 'shatter'], 5: ['hold monster', 'mass cure wounds'], 6: ['eyebite', 'hold monster'], 7: ['hold monster', 'mass cure wounds'], 8: ['power word stun'], 9: ['power word kill'] },
  Warlock: { 0: ['eldritch blast'], 1: ['hex', 'burning hands', 'hideous laughter'], 2: ['scorching ray', 'hold person', 'hex'], 3: ['fireball', 'hypnotic pattern', 'hex'], 4: ['wall of fire', 'fireball', 'banishment'], 5: ['hold monster', 'insect plague', 'fireball'], 6: ['circle of death', 'eyebite'], 7: ['finger of death'], 8: ['power word stun'], 9: ['power word kill'] },
  Paladin: { 1: ['bless', 'cure wounds'], 2: ['bless'], 3: ['bless'], 4: ['bless', 'banishment'], 5: ['flame strike', 'bless'] },
  Ranger: { 1: ["hunter's mark", 'cure wounds'], 2: ["hunter's mark"], 3: ['conjure animals'], 4: ['conjure animals'], 5: ['conjure animals'] },
};
const spellbook = (book, slots, caster) => [
  ...(book[0] || []).map((key) => ({ ...spellAt(key, 0, caster), slot: 0 })),
  ...slots.flatMap((n, i) => (n ? (book[i + 1] || []).map((key) => ({ ...spellAt(key, i + 1, caster), slot: i + 1 })) : [])),
];
const swing = (name, bonus, dice, plus, type, more) => ({ type: 'hit', name, weapon: true, bonus, melee: true, ranged: false, dmg: diceOf(`${dice} + ${Math.max(0, plus)} ${type}`), ...more });
const times = (option, n, more) => (n > 1 || more ? { type: 'multi', name: option.name, parts: [[option, n]], also: [], weapon: true, ...more } : option);

/** What every member shares; `main` and the rest are ability modifiers. */
function body(cls, level, { die, ac, saves, trained, front, ...more }) {
  const pb = prof(level), con = saves.con;
  return {
    name: cls, cls, level, front, nature: 'humanoid', ac, critAt: 20,
    hp: die + con + (level - 1) * (die / 2 + 1 + con),
    init: saves.dex, saves: Object.fromEntries(Object.entries(saves).map(([k, v]) => [k, v + (trained.includes(k) ? pb : 0)])),
    resist: new Set(), immune: new Set(), weak: new Set(), steady: new Set(),
    options: [], bonus: [], legendary: [], legendaryUses: 0, slots: [], pools: {}, traits: {}, ...more,
  };
}

const CLASSES = {
  Fighter(L, main, gear) {
    const con = at(L, [[1, 2], [12, 3]]), pb = prof(L), n = at(L, [[1, 1], [5, 2], [11, 3], [20, 4]]);
    const sword = swing('Longsword', main + pb + gear, '1d8', main + 2 + gear, 'slashing', { magic: gear > 0, cond: { kind: 'sapped', until: 'turn', sure: true } });
    const m = body('Fighter', L, { die: 10, ac: at(L, [[1, 18], [3, 19], [6, 20]]), front: 3, trained: ['str', 'con'], saves: { str: main, dex: 1, con, int: 0, wis: 1, cha: 0 } });
    return { ...m, critAt: at(L, [[1, 20], [3, 19], [15, 18]]), options: [times(sword, n)],
      traits: { surge: at(L, [[2, 1], [17, 2]]), wind: { uses: at(L, [[1, 2], [4, 3], [10, 4]]), dice: { n: 1, d: 10, plus: L } }, indomitable: at(L, [[9, 1], [13, 2], [17, 3]]), ...(L >= 18 ? { survivor: 5 + con } : {}) } };
  },
  Barbarian(L, main, gear) {
    const con = at(L, [[1, 2], [12, 3]]) + (L >= 20 ? 2 : 0), str = main + (L >= 20 ? 2 : 0), pb = prof(L), rage = at(L, [[1, 2], [9, 3], [16, 4]]);
    const axe = swing('Greataxe', str + pb + gear, '1d12', str + gear, 'slashing', { magic: gear > 0 });
    const m = body('Barbarian', L, { die: 12, ac: at(L, [[1, 14], [2, 16], [5, 17]]), front: 3, trained: ['str', 'con'], saves: { str, dex: 2, con, int: -1, wis: 1, cha: 0 } });
    return { ...m, options: [times(axe, at(L, [[1, 1], [5, 2]]))],
      traits: { rage: { uses: at(L, [[1, 2], [3, 3], [6, 4], [12, 5], [17, 6]]), plus: rage }, ...(L >= 2 ? { reckless: true, dangerSense: true } : {}), ...(L >= 3 ? { once: { name: 'Frenzy', when: 'rage', dmg: [{ n: rage, d: 6, plus: 0, type: 'slashing' }, ...(L >= 9 ? [{ n: L >= 17 ? 2 : 1, d: 10, plus: 0, type: 'slashing' }] : [])] } } : {}), ...(L >= 11 ? { relentless: 2 * L } : {}) } };
  },
  Paladin(L, main, gear) {
    const cha = at(L, [[1, 2], [12, 3], [16, 4]]), con = 2, pb = prof(L), holy = L >= 3 ? cha : 0;
    const sword = swing('Longsword', main + pb + gear + holy, '1d8', main + 2 + gear, 'slashing', { magic: L >= 3 || gear > 0, cond: { kind: 'sapped', until: 'turn', sure: true } });
    if (L >= 11) sword.dmg.push({ n: 1, d: 8, plus: 0, type: 'radiant' });
    const slots = HALF[L - 1], caster = { dc: 8 + pb + cha, bonus: pb + cha, level: L, mod: cha };
    const m = body('Paladin', L, { die: 10, ac: at(L, [[1, 18], [3, 19], [6, 20]]), front: 3, trained: ['wis', 'cha'], saves: { str: main, dex: 0, con, int: 0, wis: 1, cha } });
    return { ...m, slots, options: [times(sword, L >= 5 ? 2 : 1), ...spellbook(BOOKS.Paladin, slots, caster)],
      traits: { hands: 5 * L, ...(L >= 2 ? { smite: { free: 1 } } : {}), ...(L >= 6 ? { ward: cha } : {}) } };
  },
  Ranger(L, main, gear) {
    const wis = at(L, [[1, 2], [12, 3], [16, 4]]), pb = prof(L);
    const bow = swing('Longbow', main + pb + gear + (L >= 2 ? 2 : 0), '1d8', main + gear, 'piercing', { magic: gear > 0, melee: false, ranged: true });
    const slots = HALF[L - 1], caster = { dc: 8 + pb + wis, bonus: pb + wis, level: L, mod: wis };
    const mark = { ...spellAt("hunter's mark", 1, caster), pool: 'mark' };
    if (L >= 20) mark.dmg = diceOf('1d10 force');
    const m = body('Ranger', L, { die: 10, ac: 12 + Math.min(5, main), front: 1, trained: ['str', 'dex'], saves: { str: 1, dex: main, con: 2, int: 0, wis, cha: 0 } });
    const spells = spellbook(BOOKS.Ranger, slots, caster);
    return { ...m, slots, pools: { mark: at(L, [[1, 2], [5, 3], [9, 4], [13, 5], [17, 6]]) }, options: [times(bow, L >= 5 ? 2 : 1), ...spells.filter((s) => !s.quick)], bonus: [mark, ...spells.filter((s) => s.quick)],
      traits: { ...(L >= 3 ? { once: { name: 'Colossus Slayer', when: 'hurt', dmg: diceOf('1d8 piercing') } } : {}), ...(L >= 17 ? { hunter: true } : {}) } };
  },
  Rogue(L, main, gear) {
    const pb = prof(L), dice = Math.ceil(L / 2);
    const sword = swing('Shortsword', main + pb + gear, '1d6', main + gear, 'piercing', { magic: gear > 0, edge: 0.6 }), second = swing('Scimitar', main + pb + gear, '1d6', gear, 'slashing', { magic: gear > 0, edge: 0.4 });
    const m = body('Rogue', L, { die: 8, ac: 12 + Math.min(5, main), front: 2, trained: ['dex', 'int', ...(L >= 15 ? ['wis', 'cha'] : [])], saves: { str: -1, dex: main, con: 2, int: 1, wis: 1, cha: 1 } });
    return { ...m, options: [{ type: 'multi', name: 'Shortsword', weapon: true, parts: [[sword, 1], [second, 1]], also: [] }],
      traits: { once: { name: 'Sneak Attack', when: 'ally', dmg: [{ n: dice, d: 6, plus: 0, type: 'piercing' }] }, ...(L >= 5 ? { uncanny: true } : {}), ...(L >= 7 ? { evasion: true } : {}), ...(L >= 17 ? { swift: true } : {}), ...(L >= 18 ? { elusive: true } : {}) } };
  },
  Monk(L, main, gear) {
    const wis = at(L, [[1, 3], [12, 4], [16, 5]]), pb = prof(L), die = at(L, [[1, 6], [5, 8], [11, 10], [17, 12]]), dc = 8 + pb + wis;
    const fist = swing('Unarmed Strike', main + pb + gear, `1d${die}`, main + gear, 'bludgeoning', { magic: L >= 6 || gear > 0 });
    const m = body('Monk', L, { die: 8, ac: 10 + main + wis, front: 2.5, trained: ['str', 'dex', ...(L >= 14 ? ['con', 'int', 'wis', 'cha'] : [])], saves: { str: 1, dex: main, con: 2, int: 0, wis, cha: 0 } });
    return { ...m, pools: { focus: L >= 2 ? L : 0 }, options: [times(fist, L >= 5 ? 2 : 1), ...(L >= 17 ? [{ type: 'save', name: 'Quivering Palm', dc, save: 'con', dmg: diceOf('10d12 force'), half: true, targets: 1, magic: true, pool: 'focus', cost: 4 }] : [])],
      bonus: [fist, ...(L >= 2 ? [times(fist, L >= 10 ? 3 : 2, { name: 'Flurry of Blows', pool: 'focus', cost: 1 })] : [])],
      traits: { ...(L >= 3 ? { deflect: { d: 10, plus: main + L } } : {}), ...(L >= 5 ? { stun: { dc } } : {}), ...(L >= 7 ? { evasion: true } : {}), ...(L >= 2 ? { wind: { uses: 1, dice: { n: 1, d: die, plus: L } } } : {}) } };
  },
  Cleric(L, main, gear) {
    const pb = prof(L), slots = FULL[L - 1], caster = { dc: 8 + pb + main + Math.floor(gear / 2), bonus: pb + main + gear, level: L, mod: main };
    const m = body('Cleric', L, { die: 8, ac: at(L, [[1, 18], [6, 19], [11, 20]]), front: 2, trained: ['wis', 'cha'], saves: { str: 1, dex: 0, con: 2, int: 0, wis: main, cha: 1 } });
    const spells = spellbook(BOOKS.Cleric, slots, caster);
    if (L >= 7) for (const s of spells) if (!s.level) s.dmg[0].plus += main;
    for (const s of spells) if (s.heal && L >= 3) { s.heal.plus += 2 + s.level; if (L >= 17) { s.heal.plus += s.heal.n * s.heal.d; s.heal.n = 0; } }
    const channel = at(L, [[2, 2], [6, 3], [18, 4]]);
    return { ...m, slots, pools: { channel }, options: [...spells.filter((s) => !s.quick), ...(L >= 3 ? [{ type: 'heal', name: 'Preserve Life', heal: { n: 0, d: 0, plus: 5 * L }, share: true, targets: 6, dmg: [], pool: 'channel' }] : []),
      ...(L >= 2 ? [{ type: 'save', name: 'Turn Undead', dc: caster.dc, save: 'wis', dmg: L >= 5 ? diceOf(`${main}d8 radiant`) : [], half: false, targets: 6, only: 'undead', magic: true, pool: 'channel', cond: { kind: 'out', until: 'fight', wakes: true, stem: 'turned', dc: caster.dc, save: 'wis' } }] : [])], bonus: spells.filter((s) => s.quick) };
  },
  Druid(L, main, gear) {
    const pb = prof(L), slots = FULL[L - 1], caster = { dc: 8 + pb + main + Math.floor(gear / 2), bonus: pb + main + gear, level: L, mod: main };
    const m = body('Druid', L, { die: 8, ac: at(L, [[1, 16], [6, 17], [11, 18]]), front: 1, trained: ['int', 'wis'], saves: { str: 0, dex: 2, con: 2, int: 1, wis: main, cha: 0 } }), spells = spellbook(BOOKS.Druid, slots, caster);
    if (L >= 7) for (const s of spells) if (!s.level) s.dmg[0].plus += main;
    return { ...m, slots, options: spells.filter((s) => !s.quick), bonus: spells.filter((s) => s.quick) };
  },
  Bard(L, main, gear) {
    const pb = prof(L), slots = FULL[L - 1], caster = { dc: 8 + pb + main + Math.floor(gear / 2), bonus: pb + main + gear, level: L, mod: main };
    const m = body('Bard', L, { die: 8, ac: at(L, [[1, 14], [5, 15], [11, 16]]), front: 1, trained: ['dex', 'cha'], saves: { str: 0, dex: 2, con: 2, int: 1, wis: 1, cha: main } });
    const spells = spellbook({ ...BOOKS.Bard, ...(L >= 6 ? { 3: ['hypnotic pattern', 'fireball', 'mass healing word'], 4: ['fireball', 'confusion'] } : {}) }, slots, caster);
    return { ...m, slots, options: spells.filter((s) => !s.quick), bonus: spells.filter((s) => s.quick), traits: { cutting: { uses: main, d: at(L, [[1, 6], [5, 8], [10, 10], [15, 12]]) } } };
  },
  Sorcerer(L, main, gear) {
    const pb = prof(L), slots = FULL[L - 1], caster = { dc: 9 + pb + main + Math.floor(gear / 2), bonus: pb + main + gear, level: L, mod: main };
    const m = body('Sorcerer', L, { die: 6, ac: (L >= 3 ? 12 + main : 15), front: 1, trained: ['con', 'cha'], saves: { str: -1, dex: 2, con: 2, int: 0, wis: 1, cha: main } });
    const spells = spellbook(BOOKS.Sorcerer, slots, caster);
    if (L >= 6) for (const s of spells) if (s.dmg[0]?.type === 'fire') s.dmg[0].plus += main;
    return { ...m, hp: m.hp + (L >= 3 ? L : 0), slots, options: spells, traits: { innate: true, shield: true } };
  },
  Warlock(L, main, gear) {
    const pb = prof(L), slots = pact(L), caster = { dc: 8 + pb + main + Math.floor(gear / 2), bonus: pb + main + gear, level: L, mod: main };
    const m = body('Warlock', L, { die: 8, ac: at(L, [[1, 14], [5, 15], [11, 16]]), front: 1, trained: ['wis', 'cha'], saves: { str: 0, dex: 2, con: 2, int: 0, wis: 1, cha: main } });
    const spells = spellbook(BOOKS.Warlock, slots, caster);
    if (L >= 2) for (const s of spells) if (s.key === 'eldritch blast') s.dmg[0].plus += main;
    return { ...m, slots, options: spells.filter((s) => !s.quick), bonus: spells.filter((s) => s.quick), traits: L >= 3 ? { feast: main + L } : {} };
  },
  Wizard(L, main, gear) {
    const pb = prof(L), slots = FULL[L - 1], caster = { dc: 8 + pb + main + Math.floor(gear / 2), bonus: pb + main + gear, level: L, mod: main };
    const m = body('Wizard', L, { die: 6, ac: 15, front: 1, trained: ['int', 'wis'], saves: { str: -1, dex: 2, con: 2, int: main, wis: 1, cha: 0 } });
    const spells = spellbook(BOOKS.Wizard, slots, caster);
    if (L >= 10) for (const s of spells) if (s.dmg.length && !['web', 'finger of death', 'disintegrate'].includes(s.key)) s.dmg[0].plus += main;
    if (L >= 3) for (const s of spells) if (!s.level) s.graze = 0.5;
    return { ...m, slots, options: spells, traits: { shield: true } };
  },
};
export const CLASS_NAMES = Object.keys(CLASSES);

/** One template character. */
export function templateMember(cls, level, gear = 'typical') {
  const L = Math.max(1, Math.min(20, Math.round(level) || 1));
  const { hit, ac, save } = (GEAR[gear] || GEAR.typical)(L), m = (CLASSES[cls] || CLASSES.Fighter)(L, at(L, [[1, 3], [4, 4], [8, 5]]), hit);
  m.ac += ac;
  for (const k of Object.keys(m.saves)) m.saves[k] += save;
  return m;
}

/** A party of these levels, in the usual order of roles. */
export function templateParty(levels, gear) {
  return levels.map((level, i) => {
    const m = templateMember(PARTY_ORDER[i % PARTY_ORDER.length], level, gear), again = Math.floor(i / PARTY_ORDER.length);
    return again ? { ...m, name: `${m.name} ${again + 1}` } : m;
  });
}

const number = (v) => { const m = /-?\d+/.exec(String(v ?? '')); return m ? Number(m[0]) : NaN; };

/** The character on a D&D sheet: its class's template, with the sheet's own hit
 *  points, armor, saves, attacks and prepared spells. */
export function memberFromSheet(data, name) {
  const d = data || {}, said = String(d.klass?.name || '').toLowerCase(), cls = CLASS_NAMES.find((c) => said.includes(c.toLowerCase())), gear = 'none';
  const level = Math.max(1, Math.min(20, number(d.klass?.level) || 1)), base = templateMember(cls || 'Fighter', level, gear), m = { ...base, name: name || base.name, own: true, known: !!cls };
  if (!cls) { m.traits = {}; m.critAt = 20; }
  const hp = number(d.hp?.max), ac = number(d.ac), mod = (a) => Math.floor((number(d.abilities?.[a]) || 10) / 2) - 5;
  if (hp > 0) m.hp = hp;
  if (ac > 0) m.ac = ac;
  if (d.abilities) { m.init = mod('dex') + (number(d.initiativeBonus) || 0); m.saves = Object.fromEntries(Object.keys(m.saves).map((a) => [a, mod(a) + ((d.saves || []).includes(a) ? prof(level) : 0)])); }
  // the sheet's best weapon, swung as often as the class allows
  const hits = (d.attacks || []).map((a) => ({ name: String(a?.name || 'Attack'), bonus: number(a?.bonus), dmg: diceOf(String(a?.damage || '').toLowerCase().replace(/-\s*\d+/, '')) }))
    .filter((a) => Number.isFinite(a.bonus) && a.dmg.length && !/^\s*dc/i.test(String((d.attacks || []).find((x) => x?.name === a.name)?.bonus)) && !SPELLS[a.name.toLowerCase()]);
  const worth = (a) => (a.bonus + 8) * a.dmg.reduce((s, x) => s + x.n * (x.d + 1) / 2 + x.plus, 0), best = hits.sort((a, b) => worth(b) - worth(a))[0];
  if (best) {
    const swap = (o) => (o.type === 'multi' && o.weapon ? { ...o, name: best.name, parts: o.parts.map(([p, n], i) => [i ? p : swap(p), n]) } : o.weapon ? { ...o, name: best.name, bonus: best.bonus, dmg: [...best.dmg, ...o.dmg.slice(1)], ranged: /bow|crossbow|sling|dart|pistol|musket/i.test(best.name), melee: !/bow|crossbow|sling|pistol|musket/i.test(best.name) } : o);
    m.options = m.options.some((o) => o.weapon) ? m.options.map(swap) : [...m.options, swap({ type: 'hit', weapon: true, name: best.name, dmg: [] })];
    if (cls === 'Monk') m.bonus = m.bonus.map(swap);
  }
  // Mage Armor is cast in the morning, not in the fight
  if (!d.defense?.armor && [...(d.spellcasting?.prepared || []), ...(d.spellcasting?.alwaysPrepared || [])].some((s) => /^mage armor$/i.test(String(s?.name ?? s).trim()))) m.ac = Math.max(m.ac, 13 + mod('dex') + (d.defense?.shield ? 2 : 0));
  const sc = d.spellcasting || {}, names = [...(sc.cantrips || []), ...(sc.prepared || []), ...(sc.alwaysPrepared || [])].map((s) => String(s?.name ?? s).toLowerCase().trim()).filter((k) => SPELLS[k]);
  if (names.length && cls && base.slots.length) {
    const caster = { dc: number(sc.dc) || 8 + prof(level) + 3, bonus: number(sc.attackBonus) || number(sc.dc) - 8 || prof(level) + 3, level, mod: Math.max(0, (number(sc.dc) || 13) - 8 - prof(level)) };
    const slots = Array.from({ length: 9 }, (_, i) => { const row = sc.slots?.[i + 1], n = number(row?.max ?? row); return n >= 0 ? n : 0; }), book = { 0: names.filter((k) => !SPELLS[k].level) };
    for (let rank = 1; rank <= 9; rank++) book[rank] = names.filter((k) => SPELLS[k].level && SPELLS[k].level <= rank && (SPELLS[k].level === rank || SPELLS[k].up || SPELLS[k].more || SPELLS[k].rays)).sort((a, b) => SPELLS[b].level - SPELLS[a].level).slice(0, 5);
    const spells = spellbook(book, slots.some(Boolean) ? slots : base.slots, caster);
    if (slots.some(Boolean)) m.slots = slots;
    m.options = [...m.options.filter((o) => !o.spell), ...spells.filter((s) => !s.quick)]; m.bonus = [...m.bonus.filter((o) => !o.spell || o.pool), ...spells.filter((s) => s.quick)];
    m.traits = { ...m.traits, shield: (sc.prepared || []).concat(sc.alwaysPrepared || []).some((s) => /^shield$/i.test(String(s?.name ?? s).trim())) };
  }
  return m;
}
