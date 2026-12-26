// The combat spells the fight simulator knows, for characters and for creatures
// that cast. Numbers only, from the SRD 5.2.1 (CC-BY-4.0); tests check them
// against the bundled spell texts. Pure, no imports.
//
//   hit: 'r' | 'm'      a ranged or melee spell attack; `rays` for several
//   save: 'dex' …       a saving throw, `half` for half damage on a success
//   auto                always hits (Magic Missile's darts)
//   dmg / up            damage, and what each higher slot adds to its first part
//   area                creatures it can catch (cone / 10 ft, cube and radius / 5 ft)
//   more                each higher slot adds a target
//   cond                what a failed save or a hit does: see CONDITIONS
//   again               damage that comes back while the caster concentrates:
//                       'free' by itself, 'bonus' or 'action' when it costs one
//   heal, bonus, conc   healing, cast as a bonus action, needs concentration

// kind: out = loses its turns, held and blind = attacks badly and is easy to
// hit, shaken = attacks badly, prone, sapped = its next attack only, lit = easy
// to hit. stem names the condition for creatures immune to it. wakes: damage
// ends it. crit: hits in melee are critical.
const HOLD = { kind: 'out', until: 'save', stem: 'paralyz', crit: true };
const CHARM = { kind: 'out', until: 'save', stem: 'charmed', wakes: true };

export const SPELLS = {
  'acid splash': { level: 0, save: 'dex', dmg: '1d6 acid', area: 1 },
  'chill touch': { level: 0, hit: 'm', dmg: '1d10 necrotic' },
  'eldritch blast': { level: 0, hit: 'r', dmg: '1d10 force', rays: 1 },
  'fire bolt': { level: 0, hit: 'r', dmg: '1d10 fire' },
  'poison spray': { level: 0, hit: 'r', dmg: '1d12 poison' },
  'produce flame': { level: 0, hit: 'r', dmg: '1d8 fire' },
  'ray of frost': { level: 0, hit: 'r', dmg: '1d8 cold' },
  'sacred flame': { level: 0, save: 'dex', dmg: '1d8 radiant' },
  'shocking grasp': { level: 0, hit: 'm', dmg: '1d8 lightning' },
  'sorcerous burst': { level: 0, hit: 'r', dmg: '1d8 fire' },
  'starry wisp': { level: 0, hit: 'r', dmg: '1d8 radiant' },
  'vicious mockery': { level: 0, save: 'wis', dmg: '1d6 psychic', cond: { kind: 'sapped', until: 'turn' } },

  'bane': { level: 1, save: 'cha', area: 3, more: true, conc: true, cond: { kind: 'baned', until: 'fight' } },
  'bless': { level: 1, buff: 'bless', area: 3, more: true, conc: true },
  'burning hands': { level: 1, save: 'dex', half: true, dmg: '3d6 fire', up: '1d6', area: 2 },
  'chromatic orb': { level: 1, hit: 'r', dmg: '3d8 lightning', up: '1d8' },
  'color spray': { level: 1, save: 'con', area: 2, cond: { kind: 'blind', until: 'turn', stem: 'blinded' } },
  'command': { level: 1, save: 'wis', area: 1, more: true, cond: { kind: 'out', until: 'turn' } },
  'cure wounds': { level: 1, heal: '2d8', up: '2d8', area: 1 },
  'dissonant whispers': { level: 1, save: 'wis', half: true, dmg: '3d6 psychic', up: '1d6' },
  'entangle': { level: 1, save: 'str', area: 4, conc: true, cond: { kind: 'held', until: 'save', stem: 'restrained' } },
  'faerie fire': { level: 1, save: 'dex', area: 4, conc: true, cond: { kind: 'lit', until: 'fight' } },
  'guiding bolt': { level: 1, hit: 'r', dmg: '4d6 radiant', up: '1d6', cond: { kind: 'lit', until: 'once' } },
  'healing word': { level: 1, heal: '2d4', up: '2d4', area: 1, bonus: true },
  'hex': { level: 1, buff: 'mark', dmg: '1d6 necrotic', bonus: true, conc: true },
  'hideous laughter': { level: 1, save: 'wis', area: 1, more: true, conc: true, cond: { kind: 'out', until: 'save', stem: 'prone' } },
  "hunter's mark": { level: 1, buff: 'mark', dmg: '1d6 force', bonus: true, conc: true },
  'ice knife': { level: 1, save: 'dex', dmg: '2d6 cold', up: '1d6', area: 2 },
  'inflict wounds': { level: 1, save: 'con', half: true, dmg: '2d10 necrotic', up: '1d10' },
  'magic missile': { level: 1, auto: true, dmg: '1d4 + 1 force', rays: 3 },
  'ray of sickness': { level: 1, hit: 'r', dmg: '2d8 poison', up: '1d8', cond: { kind: 'shaken', until: 'turn', stem: 'poisoned' } },
  'shield of faith': { level: 1, buff: 'guard', bonus: true, conc: true },
  'sleep': { level: 1, save: 'wis', area: 2, conc: true, cond: { kind: 'out', until: 'save', wakes: true, crit: true, stem: 'exhaustion' } },
  'thunderwave': { level: 1, save: 'con', half: true, dmg: '2d8 thunder', up: '1d8', area: 3 },

  'acid arrow': { level: 2, hit: 'r', dmg: '4d4 acid, 2d4 acid', up: '1d4, 1d4' },
  'blindness/deafness': { level: 2, save: 'con', area: 1, more: true, cond: { kind: 'blind', until: 'save', stem: 'blinded' } },
  'flame blade': { level: 2, hit: 'm', dmg: '3d6 fire', up: '1d6', mod: true, conc: true, again: 'action' },
  'flaming sphere': { level: 2, save: 'dex', half: true, dmg: '2d6 fire', up: '1d6', area: 1, conc: true, again: 'bonus' },
  'heat metal': { level: 2, auto: true, dmg: '2d8 fire', up: '1d8', conc: true, again: 'bonus' },
  'hold person': { level: 2, save: 'wis', area: 1, more: true, conc: true, only: 'humanoid', cond: HOLD },
  'mind spike': { level: 2, save: 'wis', half: true, dmg: '3d8 psychic', up: '1d8' },
  'moonbeam': { level: 2, save: 'con', half: true, dmg: '2d10 radiant', up: '1d10', area: 1, conc: true, again: 'free' },
  'scorching ray': { level: 2, hit: 'r', dmg: '2d6 fire', rays: 3 },
  'shatter': { level: 2, save: 'con', half: true, dmg: '3d8 thunder', up: '1d8', area: 2 },
  'spiritual weapon': { level: 2, hit: 'm', dmg: '1d8 force', up: '1d8', mod: true, bonus: true, conc: true, again: 'bonus' },
  'suggestion': { level: 2, save: 'wis', area: 1, conc: true, cond: { ...CHARM, until: 'fight' } },
  'web': { level: 2, save: 'dex', area: 4, conc: true, cond: { kind: 'held', until: 'save', stem: 'restrained' } },

  'call lightning': { level: 3, save: 'dex', half: true, dmg: '3d10 lightning', up: '1d10', area: 1, conc: true, again: 'action' },
  'conjure animals': { level: 3, save: 'dex', dmg: '3d10 slashing', up: '1d10', area: 2, conc: true, again: 'free' },
  'fear': { level: 3, save: 'wis', area: 3, conc: true, cond: { kind: 'out', until: 'save', stem: 'frightened' } },
  'fireball': { level: 3, save: 'dex', half: true, dmg: '8d6 fire', up: '1d6', area: 4 },
  'haste': { level: 3, buff: 'haste', conc: true },
  'hypnotic pattern': { level: 3, save: 'wis', area: 6, conc: true, cond: { ...CHARM, until: 'fight' } },
  'lightning bolt': { level: 3, save: 'dex', half: true, dmg: '8d6 lightning', up: '1d6', area: 4 },
  'mass healing word': { level: 3, heal: '2d4', up: '1d4', area: 6, bonus: true },
  'slow': { level: 3, save: 'wis', area: 6, conc: true, cond: { kind: 'shaken', until: 'save' } },
  'spirit guardians': { level: 3, save: 'wis', half: true, dmg: '3d8 radiant', up: '1d8', area: 3, conc: true, again: 'free' },
  'stinking cloud': { level: 3, save: 'con', area: 4, conc: true, cond: { kind: 'out', until: 'turn', stem: 'poisoned' } },
  'vampiric touch': { level: 3, hit: 'm', dmg: '3d6 necrotic', up: '1d6', conc: true, again: 'action', drain: true },

  'banishment': { level: 4, save: 'cha', area: 1, more: true, conc: true, cond: { kind: 'out', until: 'fight' } },
  'black tentacles': { level: 4, save: 'str', dmg: '3d6 bludgeoning', area: 4, conc: true, cond: { kind: 'held', until: 'save', stem: 'restrained' } },
  'blight': { level: 4, save: 'con', half: true, dmg: '8d8 necrotic', up: '1d8' },
  'confusion': { level: 4, save: 'wis', area: 2, conc: true, cond: { kind: 'out', until: 'save' } },
  'conjure woodland beings': { level: 4, save: 'wis', half: true, dmg: '5d8 force', up: '1d8', area: 2, conc: true, again: 'free' },
  'ice storm': { level: 4, save: 'dex', half: true, dmg: '2d10 bludgeoning, 4d6 cold', up: '1d10', area: 4 },
  'phantasmal killer': { level: 4, save: 'wis', half: true, dmg: '4d10 psychic', up: '1d10', conc: true, cond: { kind: 'shaken', until: 'save', stem: 'frightened' } },
  'vitriolic sphere': { level: 4, save: 'dex', half: true, dmg: '10d4 acid', up: '2d4', area: 4 },
  'wall of fire': { level: 4, save: 'dex', half: true, dmg: '5d8 fire', up: '1d8', area: 3, conc: true, again: 'free' },

  'cloudkill': { level: 5, save: 'con', half: true, dmg: '5d8 poison', up: '1d8', area: 4, conc: true, again: 'free' },
  'cone of cold': { level: 5, save: 'con', half: true, dmg: '8d8 cold', up: '1d8', area: 6 },
  'contagion': { level: 5, save: 'con', dmg: '11d8 necrotic', cond: { kind: 'shaken', until: 'save', stem: 'poisoned' } },
  'dominate person': { level: 5, save: 'wis', area: 1, conc: true, only: 'humanoid', cond: { ...CHARM, wakes: false } },
  'flame strike': { level: 5, save: 'dex', half: true, dmg: '5d6 fire, 5d6 radiant', up: '1d6, 1d6', area: 2 },
  'hold monster': { level: 5, save: 'wis', area: 1, more: true, conc: true, cond: HOLD },
  'insect plague': { level: 5, save: 'con', half: true, dmg: '4d10 piercing', up: '1d10', area: 4, conc: true, again: 'free' },
  'mass cure wounds': { level: 5, heal: '5d8', up: '1d8', area: 6 },

  'chain lightning': { level: 6, save: 'dex', half: true, dmg: '10d8 lightning', area: 4, more: true },
  'circle of death': { level: 6, save: 'con', half: true, dmg: '8d8 necrotic', up: '2d8', area: 12 },
  'disintegrate': { level: 6, save: 'dex', dmg: '10d6 + 40 force', up: '3d6' },
  'eyebite': { level: 6, save: 'wis', area: 1, conc: true, again: 'action', cond: { kind: 'out', until: 'save', wakes: true } },
  'freezing sphere': { level: 6, save: 'con', half: true, dmg: '10d6 cold', up: '1d6', area: 12 },
  'harm': { level: 6, save: 'con', half: true, dmg: '14d6 necrotic' },
  'heal': { level: 6, heal: '70', area: 1 },
  'mass suggestion': { level: 6, save: 'wis', area: 12, cond: { ...CHARM, until: 'fight' } },
  'sunbeam': { level: 6, save: 'con', half: true, dmg: '6d8 radiant', area: 2, conc: true, again: 'action', cond: { kind: 'blind', until: 'turn', stem: 'blinded' } },

  'delayed blast fireball': { level: 7, save: 'dex', half: true, dmg: '12d6 fire', up: '1d6', area: 4 },
  'finger of death': { level: 7, save: 'con', half: true, dmg: '7d8 + 30 necrotic' },
  'fire storm': { level: 7, save: 'dex', half: true, dmg: '7d10 fire', area: 8 },

  'befuddlement': { level: 8, save: 'int', dmg: '10d12 psychic' },
  'dominate monster': { level: 8, save: 'wis', area: 1, conc: true, cond: { ...CHARM, wakes: false } },
  'incendiary cloud': { level: 8, save: 'dex', half: true, dmg: '10d8 fire', area: 4, conc: true, again: 'free' },
  'power word stun': { level: 8, sure: 150, cond: { kind: 'out', until: 'save', stem: 'stunned' } },
  'sunburst': { level: 8, save: 'con', half: true, dmg: '12d6 radiant', area: 12, cond: { kind: 'blind', until: 'save', stem: 'blinded' } },

  'mass heal': { level: 9, heal: '100', area: 6 },
  'meteor swarm': { level: 9, save: 'dex', half: true, dmg: '20d6 fire, 20d6 bludgeoning', area: 16 },
  'power word kill': { level: 9, sure: 100, dmg: '12d12 psychic', kills: true },
  'weird': { level: 9, save: 'wis', half: true, dmg: '10d10 psychic', area: 6, conc: true, cond: { kind: 'shaken', until: 'save', stem: 'frightened' } },
};

/** "8d8 + 4 cold, 2d6 fire" as [{ n, d, plus, type }]. */
export function diceOf(text) {
  return String(text || '').split(',').map((part) => /^\s*(?:(\d+)d(\d+))?\s*(?:\+?\s*(\d+))?\s*([a-z]*)\s*$/.exec(part)).filter((m) => m && (m[1] || m[3]))
    .map((m) => ({ n: Number(m[1]) || 0, d: Number(m[2]) || 0, plus: Number(m[3]) || 0, type: m[4] || '' }));
}

const title = (key) => key.replace(/(^|[\s/])([a-z])/g, (_, gap, ch) => gap + ch.toUpperCase()).replace(/ Of /g, ' of ');
export const cantripDice = (level) => (level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1);

/**
 * A spell cast from a slot of `slot` as something a combatant can do.
 * `caster`: { dc, bonus, level, mod }.
 */
export function spellAt(key, slot, caster) {
  const s = SPELLS[key];
  if (!s) return null;
  const at = Math.max(s.level, slot || 0), over = s.level ? at - s.level : 0, steps = s.level ? 1 : cantripDice(caster.level || 1);
  const dmg = diceOf(s.dmg), up = diceOf(s.up);
  if (!s.level && !s.rays) dmg.forEach((d) => { d.n *= steps; });
  dmg.forEach((d, i) => { if (up[i] && over) { d.n += up[i].n * over; d.d ||= up[i].d; } });
  if (s.mod && dmg[0]) dmg[0].plus += caster.mod || 0;
  const targets = (s.area || 1) + (s.more ? over : 0), rays = s.rays ? (s.level ? s.rays + over : steps) : 1;
  const base = { name: title(key), key, level: at, spell: true, magic: true, dmg, targets,
    ...(s.cond ? { cond: { ...s.cond, dc: caster.dc, save: s.save || 'con', magic: true } } : {}),
    ...(s.conc ? { conc: true } : {}), ...(s.again ? { again: s.again } : {}), ...(s.only ? { only: s.only } : {}), ...(s.bonus ? { quick: true } : {}) };
  if (s.heal) { const h = diceOf(s.heal)[0], g = up[0]; return { ...base, type: 'heal', dmg: [], heal: { n: h.n + (g ? g.n * over : 0), d: h.d, plus: h.plus + (h.n ? caster.mod || 0 : over * 10) } }; }
  if (s.buff) return { ...base, type: 'buff', buff: s.buff };
  if (s.sure) return { ...base, type: 'sure', limit: s.sure, ...(s.kills ? { kills: true } : {}) };
  if (s.auto) return { ...base, type: 'auto', rays };
  if (s.hit) return { ...base, type: 'hit', bonus: caster.bonus, melee: s.hit === 'm', ranged: s.hit === 'r', rays, ...(s.drain ? { drain: true } : {}) };
  return { ...base, type: 'save', dc: caster.dc, save: s.save, half: !!s.half };
}
