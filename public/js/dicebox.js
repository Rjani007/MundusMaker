// Quick dice for the DM Screen: any notation, a Call of Cthulhu percentile roll
// with bonus or penalty dice, or a V5 pool with Hunger and a difficulty. For the
// rolls that belong to no sheet: a bystander, a hunch, a stranger's 40%.

import { el, rollDice, readSetting, writeSetting } from './util.js';
import { poolResult, percentileResult } from './sheets/sheetlib.js';

const MODES = [['any', 'Any dice'], ['coc7', 'Call of Cthulhu'], ['vtm5', 'Vampire V5']];
const LAST = 5;

/** `system` picks the starting mode until the GM chooses one. */
export function diceBox({ current = () => true, system = '' } = {}) {
  const saved = readSetting('dice.mode');
  let mode = MODES.some(([k]) => k === saved) ? saved : MODES.some(([k]) => k === system) ? system : 'any';
  const form = el('form', { class: 'dice-form', onsubmit: (ev) => { ev.preventDefault(); if (current()) roll(); } });
  const result = el('output', { class: 'dm-dice-result', 'aria-live': 'polite' }, 'Ready to roll');
  const earlier = el('ol', { class: 'dice-earlier muted small', 'aria-label': 'Earlier rolls' });
  let roll = () => {};
  let showing = '';

  function say(text) {
    if (showing) { earlier.prepend(el('li', {}, showing)); while (earlier.childElementCount > LAST) earlier.lastChild.remove(); }
    result.textContent = showing = text;
  }
  const small = (label, attrs) => {
    const input = el('input', { type: 'number', ...attrs });
    return { input, field: el('label', { class: 'dice-field' }, label, input) };
  };

  function draw() {
    form.replaceChildren();
    if (mode === 'coc7') {
      const skill = small('Skill %', { min: 1, max: 100, value: 50 });
      const extra = el('select', { 'aria-label': 'Bonus or penalty dice' }, [['0', 'no extra dice'], ['1', '1 bonus die'], ['2', '2 bonus dice'], ['-1', '1 penalty die'], ['-2', '2 penalty dice']].map(([value, label]) => el('option', { value }, label)));
      roll = () => {
        const n = Number(extra.value);
        say(percentileResult(Number(skill.input.value) || 0, { bonus: Math.max(0, n), penalty: Math.max(0, -n) }).text);
      };
      form.append(skill.field, extra, el('button', { type: 'submit' }, 'Roll'));
    } else if (mode === 'vtm5') {
      const pool = small('Dice', { min: 1, max: 30, value: 5 }), hunger = small('Hunger', { min: 0, max: 5, value: 0 }), difficulty = small('Difficulty', { min: 0, max: 10, value: 2 });
      roll = () => say(poolResult(Number(pool.input.value), Number(hunger.input.value), Number(difficulty.input.value) || 0).text);
      form.append(pool.field, hunger.field, difficulty.field, el('button', { type: 'submit' }, 'Roll'));
    } else {
      const dice = el('input', { value: 'd20', 'aria-label': 'Dice expression', placeholder: '2d6+3' });
      roll = () => {
        const value = rollDice(dice.value);
        const detail = value && [
          value.kept.length > 1 || value.dropped.length || value.mod ? `${value.dropped.length ? 'kept ' : ''}${value.kept.join(', ')}` : '',
          value.dropped.length ? `dropped ${value.dropped.join(', ')}` : '',
          value.mod ? `modifier ${value.mod > 0 ? '+' : ''}${value.mod}` : '',
        ].filter(Boolean).join('; ');
        say(value ? `${dice.value}: ${value.total}${detail ? ` (${detail})` : ''}` : 'Try d20, 2d6+3, or 2d20kh1.');
      };
      form.append(dice, el('button', { type: 'submit' }, 'Roll'),
        el('div', { class: 'row' }, ['d20', '2d20kh1', '2d20kl1', '2d6', 'd100'].map((notation) => el('button', { type: 'button', class: 'small ghost', onclick: () => { dice.value = notation; roll(); } }, notation))),
        el('p', { class: 'muted small' }, 'kh1 keeps the highest die; kl1 keeps the lowest.'));
    }
  }
  const pick = el('select', { 'aria-label': 'Kind of roll', onchange: () => { mode = pick.value; writeSetting('dice.mode', mode); draw(); } },
    MODES.map(([value, label]) => el('option', { value, selected: value === mode }, label)));
  draw();
  return el('div', { class: 'card dm-dice' }, el('div', { class: 'row' }, el('h3', {}, 'Quick dice'), el('span', { class: 'spacer' }), pick), form, result, earlier);
}
