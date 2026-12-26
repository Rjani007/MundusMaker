// The editor of an encounter block: who is in it, for which party, and how
// hard that makes it, worked out as you type.

import { el, toast } from './util.js';
import { state, getEntity } from './state.js';
import { computeEncounter, encounterMath, encounterCautions, partyLevels, partyLabel, defaultEncounter, crFromStat, DIFFICULTY_COLORS } from './encounter.js';
import { creaturePicker, crOf } from './creaturepicker.js';
import { sheetLevels } from './partycore.js';
import { openFightTest } from './fight/panel.js';

// An encounter the GM asked to run: the Encounter page picks it up once.
let wanted = null;
export const wantEncounter = (entityId, blockId) => { wanted = { entityId, blockId }; };
export const takeWanted = () => { const now = wanted; wanted = null; return now; };

export function encounterEditor(block, { save, done }) {
  const enc = (block.enc ??= defaultEncounter());
  if (!Array.isArray(enc.rows)) enc.rows = [];
  const result = el('div', { class: 'enc-live', 'aria-live': 'polite' });
  const partyLine = el('div', { class: 'fr enc-party' }), rowsWrap = el('div', {});

  const show = () => {
    const c = computeEncounter(enc, getEntity);
    result.replaceChildren(
      el('div', {}, el('span', { class: 'enc-chip', style: `background:${DIFFICULTY_COLORS[c.difficulty]}` }, c.difficulty), ` ${encounterMath(c)}`),
      ...encounterCautions(c.rows, c.levels).map((text) => el('div', { class: 'muted small' }, text)));
  };
  const change = () => { save(); show(); };

  function drawParty() {
    const number = (label, value, max, use) => el('input', {
      type: 'number', min: 1, max, value, 'aria-label': label,
      oninput: (ev) => { const v = ev.target.valueAsNumber; if (Number.isSafeInteger(v) && v >= 1) { use(v); change(); } },
    });
    const mine = sheetLevels((state.world?.party || []).map(getEntity));
    const own = Array.isArray(enc.levels) && enc.levels.length > 0;
    partyLine.replaceChildren(...[
      el('label', {}, 'Party'),
      own ? el('span', {}, `Yours: ${partyLabel(partyLevels(enc)).replace(/^party of /, '')}`) : [
        number('Party size', enc.partySize, 20, (v) => { enc.partySize = v; }), el('span', { class: 'muted small' }, 'characters of level'),
        number('Party level', enc.partyLevel, 20, (v) => { enc.partyLevel = v; })],
      own ? el('button', { type: 'button', class: 'ghost small', onclick: () => {
        const levels = partyLevels(enc);
        enc.partySize = levels.length; enc.partyLevel = Math.round(levels.reduce((a, b) => a + b, 0) / levels.length);
        delete enc.levels; change(); drawParty();
      } }, 'Type it in') : null,
      !own || String(mine) !== String(enc.levels) ? el('button', { type: 'button', class: 'ghost small', title: 'Takes the levels from the character sheets of your party', onclick: () => {
        if (!mine.length) { toast('Add your D&D characters to the party first, on the Encounter page or the DM Screen.'); return; }
        enc.levels = mine; change(); drawParty();
      } }, own ? 'Use their levels now' : 'Use my party') : null,
      el('label', { class: 'enc-rules' }, 'Rules', el('select', { onchange: (ev) => { if (ev.target.value === '2024') enc.rules = '2024'; else delete enc.rules; change(); } },
        el('option', { value: '2024', selected: enc.rules === '2024' }, 'D&D 2024'), el('option', { value: '2014', selected: enc.rules !== '2024' }, 'D&D 2014'))),
    ].flat().filter(Boolean));
  }

  function drawRows(focus = null) {
    rowsWrap.replaceChildren(...enc.rows.map((row, i) => {
      const entity = row.to ? getEntity(row.to) : null, typed = !row.to && !row.lib;
      const cr = row.cr || crFromStat(entity?.blocks?.find((b) => b.kind === 'statblock')?.stat);
      const label = entity?.name || row.name || 'this row';
      return el('div', { class: 'enc-row' },
        el('input', { class: 'cnt', type: 'number', min: 1, max: 200, value: row.count || 1, 'aria-label': `How many — ${label}`, oninput: (ev) => { const v = ev.target.valueAsNumber; if (Number.isSafeInteger(v) && v >= 1) { row.count = v; change(); } } }),
        typed ? [
          el('input', { class: 'manual', placeholder: 'Name', value: row.name || '', 'aria-label': 'Name', oninput: (ev) => { row.name = ev.target.value; change(); } }),
          el('input', { class: 'cnt', placeholder: 'CR', value: row.cr || '', title: 'Challenge rating, e.g. 1/4 or 5', 'aria-label': 'Challenge rating', oninput: (ev) => { row.cr = ev.target.value; change(); } }),
        ] : el('span', { class: 'enc-who' }, entity?.name || (row.to ? 'An entry that was deleted' : row.name),
          el('span', { class: 'muted small' }, [row.lib ? row.lib.pack || 'library' : '', cr ? `CR ${cr}` : 'no CR on its statblock'].filter(Boolean).join(' · '))),
        el('button', { type: 'button', class: 'ghost', title: 'Take out', 'aria-label': `Remove ${label}`, onclick: () => { enc.rows.splice(i, 1); change(); drawRows(); } }, '✕'));
    }));
    if (focus != null) rowsWrap.children[focus]?.querySelector('.manual')?.focus();
  }

  const picker = creaturePicker({
    placeholder: 'Add from your world or the creature library…',
    onPick: ({ entity, mon }) => {
      const twin = enc.rows.find((row) => (entity ? row.to === entity.id : row.lib?.name === mon.name && row.lib.pack === (mon._pack || '')));
      // an entry's name is looked up, never copied: a hidden one must not leak
      if (twin) twin.count = (Number(twin.count) || 1) + 1;
      else enc.rows.push(entity ? { to: entity.id, name: '', cr: '', count: 1 } : { to: null, name: mon.name, cr: crOf(mon), count: 1, lib: { name: mon.name, pack: mon._pack || '' } });
      change(); drawRows();
    },
  });
  drawParty(); drawRows(); show();
  return el('div', { class: 'enc-form sb-form' }, partyLine, rowsWrap, result,
    el('div', { class: 'enc-find' }, picker.input, picker.list),
    el('div', { class: 'row', style: 'margin-top:10px' },
      el('button', { type: 'button', class: 'primary', onclick: () => { save(); done(); } }, 'Done'),
      el('button', { type: 'button', class: 'ghost small', onclick: () => { enc.rows.push({ to: null, name: '', cr: '', count: 1 }); change(); drawRows(enc.rows.length - 1); } }, '+ Type one in'),
      el('button', { type: 'button', class: 'ghost small', title: 'Plays this fight a thousand times against a template party', onclick: () => openFightTest({ enc }) }, '🎲 Test this fight'),
      el('span', { class: 'muted small' }, 'CR comes from the statblock, or type it in.')));
}
