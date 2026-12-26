// Small form pieces shared by the character creators (dndcreator.js,
// vtmcreator.js, coccreator.js). They only draw; every rule lives in the
// system's own module.

import { el } from '../util.js';

export const field = (title, control) => {
  control.setAttribute('aria-label', title);
  return el('label', { class: 'creator-field' }, el('span', { class: 'small' }, title), control);
};
export const input = (d, key, placeholder = '', attrs = {}) => el('input', { value: d[key] ?? '', placeholder, oninput: (ev) => { d[key] = ev.target.value; }, ...attrs });
export const area = (d, key, placeholder = '', rows = 3) => {
  const t = el('textarea', { rows, placeholder, oninput: (ev) => { d[key] = ev.target.value; } });
  t.value = d[key] || '';
  return t;
};
export const refocus = (selector) => document.querySelector(selector)?.focus();
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A number between a minus and a plus button. `can(n)` says whether it may be n; refresh() redraws it. */
export function stepper({ label, get, set, can, show = String }) {
  const value = el('strong', { class: 'step-value', 'aria-live': 'polite' }), button = (sign, by) => el('button', { type: 'button', class: 'small', 'aria-label': `${by > 0 ? 'Raise' : 'Lower'} ${label}`, onclick: () => { set(get() + by); refresh(); } }, sign);
  const minus = button('−', -1), plus = button('+', 1);
  const refresh = () => { value.textContent = show(get()); minus.disabled = !can(get() - 1); plus.disabled = !can(get() + 1); };
  refresh();
  return { node: el('span', { class: 'coc-step' }, minus, value, plus), refresh };
}

/** Choice buttons that behave as one radio group. */
export function radios(label, options, value, onPick) {
  return el('div', { class: 'v5-radios', role: 'radiogroup', 'aria-label': label }, options.map((o) => el('button', {
    type: 'button', role: 'radio', class: `v5-radio${o.value === value ? ' on' : ''}`, 'aria-checked': String(o.value === value),
    disabled: !!o.disabled, title: o.title || null, onclick: () => onPick(o.value),
  }, o.label, o.note ? el('span', { class: 'v5-why' }, o.note) : null)));
}
