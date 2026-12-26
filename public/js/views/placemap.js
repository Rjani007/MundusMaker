// "A map of this place" (map editor): a landmark, a building in a town or a
// bare spot gets an entry with a map of its own. maps/placemaps.js suggests
// what it is and the GM decides. Nothing is written here; the answer goes back
// to the map editor. GM view only.

import { el } from '../util.js';
import { state } from '../state.js';
import { placeChoices } from '../maps/placemaps.js';

/**
 * Ask what to make. `not` is the id of the entry the parent map belongs to.
 * Resolves to { name, value, secret, entry }, where `entry` is an existing
 * entry the GM chose to use, or to null when they cancel.
 */
export function askForPlaceMap({ title, name, value, modern, wide, not }) {
  return new Promise((resolve) => {
    let typed = typeof name !== 'function'; // a suggested name follows the kind until the GM types one
    const nameInput = el('input', { type: 'text', value: typed ? name : name(value), maxlength: 160, 'aria-label': 'Name of the place', oninput: () => { typed = true; sync(); } });
    const kindSel = el('select', { 'aria-label': 'What the map shows', onchange: () => { if (!typed) { nameInput.value = name(kindSel.value); sync(); } } }, placeChoices(modern, wide).map((g) => el('optgroup', { label: g.label },
      Object.entries(g.options).map(([v, label]) => el('option', { value: v, selected: v === value }, label)))));
    const secret = el('input', { type: 'checkbox', checked: true }), reuse = el('input', { type: 'checkbox', checked: true, onchange: () => sync() });
    const kindRow = el('div', { class: 'param-row' }, el('label', {}, 'Kind of map'), kindSel);
    const secretRow = el('label', { class: 'tracker-check' }, secret, '🔒 Hidden from players until you reveal it');
    const reuseText = el('span', {}), reuseRow = el('label', { class: 'tracker-check' }, reuse, reuseText);
    const make = el('button', { class: 'primary', onclick: () => finish(true) });
    let same = null;
    function sync() {
      const wanted = nameInput.value.trim().toLowerCase();
      same = wanted ? [...state.entities.values()].find((x) => x.id !== not && x.name.trim().toLowerCase() === wanted) : null;
      const using = same && reuse.checked;
      reuseRow.style.display = same ? '' : 'none';
      reuseText.textContent = !same ? '' : same.map ? `Use “${same.name}”, which already has a map` : `Put the map on your entry “${same.name}”`;
      kindRow.style.display = using && same.map ? 'none' : '';
      secretRow.style.display = using ? 'none' : '';
      make.textContent = using && same.map ? 'Link it' : 'Create map';
      make.disabled = !wanted;
    }
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); } };
    function finish(ok) {
      if (ok && make.disabled) return;
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('hashchange', leave);
      overlay.remove();
      resolve(ok ? { name: nameInput.value.trim(), value: kindSel.value, secret: secret.checked, entry: same && reuse.checked ? same : null } : null);
    }
    const leave = () => finish(false);
    const overlay = el('div', { class: 'overlay', onclick: (ev) => { if (ev.target === overlay) finish(false); } },
      el('form', { class: 'dialog place-map', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onsubmit: (ev) => { ev.preventDefault(); finish(true); } },
        el('h3', {}, title),
        el('div', { class: 'param-row' }, el('label', {}, 'Name'), nameInput),
        reuseRow, kindRow, secretRow,
        el('div', { class: 'row', style: 'justify-content:flex-end;margin-top:14px' },
          el('button', { type: 'button', class: 'ghost', onclick: () => finish(false) }, 'Cancel'), make)));
    sync();
    document.body.append(overlay);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('hashchange', leave);
    nameInput.focus(); nameInput.select();
  });
}
