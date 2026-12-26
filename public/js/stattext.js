// Statblock text as a reader should see it. Pure, no imports.
//
// Creatures imported from 2024 packs before this was fixed were saved with the
// labels stripped out: "m +8, reach 5 ft." for "Melee Attack Roll: +8, reach 5
// ft.", "dex DC 17, each creature …  56 (16d6) Fire damage.  Half damage." for
// the save, failure and success. The words go back in when the text is shown or
// read; what is stored stays as it was.

export const SAVE_NAMES = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
export const ATTACK_NAMES = { m: 'Melee', r: 'Ranged', 'm,r': 'Melee or Ranged' };

/** Shapechangers from those imports could have a speed of "30 ft., alternate
 *  undefined ft."; the figure was never saved, so that part is left out. */
export const shownSpeed = (value) => (value == null ? value : String(value).split(', ').filter((part) => !/\bundefined ft\./.test(part)).join(', '));

export function statText(value) {
  let s = String(value ?? '').replace(/(^|[.:] +)(m,r|m|r) (?=[+-]\d)/g, (_, gap, kind) => `${gap}${ATTACK_NAMES[kind]} Attack Roll: `);
  let saves = false;
  s = s.replace(/(^|\s)d?(str|dex|con|int|wis|cha) DC (?=\d)/g, (_, gap, ability) => { saves = true; return `${gap}${SAVE_NAMES[ability]} Saving Throw: DC `; });
  if (!saves) return s;
  let step = 0;
  return s.replace(/([.!]) {2,}(\S+)/g, (all, stop, next) => {
    if (/^(?:Failure|Success)/.test(next)) return `${stop} ${next}`;
    step++;
    if (next === 'Half') return `${stop} Success: ${next}`;
    return `${stop} ${step === 1 ? 'Failure: ' : ''}${next}`;
  });
}
