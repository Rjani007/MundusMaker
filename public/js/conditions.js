// Conditions the encounter tracker offers for each game, as [name, reminder].
// D&D's fifteen are the DM Screen references (SRD 5.2.1). The rest are short
// reminders in our own words: a name and the numbers, never rulebook text.
// A GM can always type their own.

import { conditions as SRD } from './dmreferences.js';

const DND = [
  ['Concentrating', 'Taking damage calls for a Constitution save to keep the spell: DC 10, or half the damage if that is higher, up to 30. It also ends when they are Incapacitated or start another Concentration spell.'],
  ...SRD,
  ['Dodging', 'Until their next turn, attacks against them have Disadvantage if they can see the attacker, and their Dexterity saves have Advantage. Lost while Incapacitated or at Speed 0.'],
  ['Blessed', 'Adds 1d4 to attack rolls and saving throws.'],
  ['Baned', 'Subtracts 1d4 from attack rolls and saving throws.'],
  ['Hasted', 'Speed doubled, +2 AC, Advantage on Dexterity saves, and one more action each turn: Attack (one attack), Dash, Disengage, Hide or Utilize. When it ends they are Incapacitated with Speed 0 until the end of their next turn.'],
  ['Slowed', 'Speed halved, −2 to AC and Dexterity saves, no Reactions, an action or a Bonus Action but not both, and one attack at most. A Wisdom save at the end of each of their turns ends it.'],
  ['Raging', 'Resistance to Bludgeoning, Piercing and Slashing damage, more damage on Strength attacks, and Advantage on Strength checks and saves. No spells and no Concentration.'],
];

const COC = [
  ['Prone', 'Close attacks against them get a bonus die; shots at them get a penalty die. Shooting while prone gets a bonus die. They stand up on their turn and can still act, or right after a successful dodge or fight back.'],
  ['Major wound', 'One blow took at least half their hit points. They fall prone, and a failed CON roll knocks them out. At 0 HP they are dying.'],
  ['Unconscious', 'They can do nothing. A sincere attempt to kill them should succeed.'],
  ['Dying', 'A CON roll at the end of the next round and of every round after it; a failure is death. First Aid steadies them, then they need Medicine within the hour.'],
  ['Held', 'A penalty die on their actions until they break free.'],
  ['Outnumbered', 'They have already dodged or fought back this round, so further close attacks on them get a bonus die. Shots do not.'],
  ['Dived for cover', 'A successful Dodge gives the shooter a penalty die. Either way they lose their next attack.'],
  ['Caught off guard', 'The Keeper may let the attack succeed outright or give it a bonus die. A shot still has to hit.'],
  ['Bout of madness', 'For about 1d10 rounds the Keeper decides what they do.'],
];

const V5 = [
  ['Impaired', 'Two dice fewer: on Physical pools when Health is full, on Social and Mental pools when Willpower is.'],
  ['Grappled', 'Held in place. They can act against whoever holds them, and nobody else. Winning a contest of Strength + Brawl breaks free.'],
  ['Fury frenzy', 'The Beast goes for whatever provoked it, and anyone near. A point of Willpower buys one turn of control.'],
  ['Terror frenzy', 'The Beast flees the danger, through anyone in the way. A point of Willpower buys one turn of control.'],
  ['Hunger frenzy', 'The Beast goes for the nearest human blood. A point of Willpower buys one turn of control.'],
  ['Compulsion', 'Two dice fewer on most other actions until the urge is met or the scene ends.'],
  ['Staked', 'Paralysed but aware. A point of Willpower buys the smallest movement, such as a finger or an eyelid.'],
  ['Burning', 'Aggravated Health damage every turn until it is out: one point for a hand in the flame, three or more when engulfed.'],
  ['Blinded', 'Three dice fewer on anything that needs sight, fighting included.'],
  ['Crippled limb', 'Three dice fewer when using that limb.'],
  ['Torpor', 'Out, as good as dead, until something wakes them.'],
];

const PLAIN = ['Prone', 'Held', 'Stunned', 'Blinded', 'Frightened', 'Hidden', 'Unconscious'].map((name) => [name, '']);

export const CONDITIONS = { dnd2024: DND, coc7: COC, vtm5: V5 };
export const conditionChoices = (sys) => CONDITIONS[sys] || PLAIN;

/** The reminder for a condition, "" when it is the GM's own. A level after the
 *  name ("Exhaustion 2") doesn't matter. */
export function conditionText(sys, name) {
  const key = String(name || '').trim().toLowerCase().replace(/\s+\d+$/, '');
  return conditionChoices(sys).find(([n]) => n.toLowerCase() === key)?.[1] || '';
}
