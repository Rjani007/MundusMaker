// The numbers for one combatant, beside the encounter tracker: a statblock, or
// the part of a character sheet a fight needs. Read from its entry (or the
// creature library) each time, never copied into the tracker. GM view only.

import { el } from './util.js';
import { getEntity } from './state.js';
import { statblockHtml } from './statblock.js';
import { SHEET_SYSTEMS } from './sheets/sheetcore.js';
import { mod, profBonus } from './sheets/dndrules.js';
import { monsterToStat } from './importers.js';
import { creatureOf, loadCreatures } from './creaturepicker.js';

const sheetOf = (entity) => (entity?.blocks || []).find((b) => b.kind === 'sheet' && b.data && SHEET_SYSTEMS[b.system]);
const statOf = (entity) => (entity?.blocks || []).find((b) => b.kind === 'statblock' && b.stat)?.stat;

/** Whether there is anything to show for a row. */
export function hasCard(row) {
  const entity = row.to ? getEntity(row.to) : null;
  return !!(entity || row.lib?.name);
}

/** Constitution save bonus for a concentration check, null when unknown. */
export function conSave(row) {
  const entity = row.to ? getEntity(row.to) : null;
  const sheet = sheetOf(entity);
  if (sheet?.system === 'dnd2024') return mod(sheet.data.abilities?.con) + ((sheet.data.saves || []).includes('con') ? profBonus(sheet.data.klass?.level) : 0);
  const mon = !entity && creatureOf(row.lib);
  const stat = statOf(entity) || (mon && monsterToStat(mon));
  if (!stat) return null;
  const line = (stat.vitals || []).find((v) => /sav(e|ing)/i.test(v?.k || ''));
  const listed = /con(?:stitution)?\s*([+\-−]\s*\d+)/i.exec(String(line?.v || ''));
  return listed ? Number(listed[1].replace('−', '-').replace(/\s+/g, '')) : mod(Number(stat.con) || 10);
}

const block = (html) => { const node = el('div', { class: 'block-content' }); node.innerHTML = html; return node; };

/** The card for a row. Library creatures arrive a moment later. */
export function combatCard(row) {
  const wrap = el('div', { class: 'combat-card' });
  const entity = row.to ? getEntity(row.to) : null;
  if (entity) {
    const sheet = sheetOf(entity), stat = statOf(entity);
    if (sheet?.data && SHEET_SYSTEMS[sheet.system].combatHtml) wrap.append(block(SHEET_SYSTEMS[sheet.system].combatHtml(sheet.data)));
    if (stat) wrap.append(block(statblockHtml(stat, entity.name)));
    if (!sheet && !stat) wrap.append(el('p', { class: 'muted small' }, 'This entry has no character sheet or statblock.'));
    wrap.append(el('p', { class: 'small' }, el('a', { href: `#/e/${encodeURIComponent(entity.id)}` }, `Open ${entity.name} →`)));
    return wrap;
  }
  if (!row.lib?.name) {
    wrap.append(el('p', { class: 'muted small' }, 'Typed in by hand, so there is no statblock to show.'));
    return wrap;
  }
  const show = () => {
    const mon = creatureOf(row.lib);
    wrap.replaceChildren(mon ? block(statblockHtml(monsterToStat(mon), row.lib.name))
      : el('p', { class: 'muted small' }, `${row.lib.name} is not in your creature library any more.`));
  };
  if (creatureOf(row.lib)) show();
  else {
    wrap.append(el('p', { class: 'muted small' }, 'Loading the statblock…'));
    loadCreatures().then(show, () => wrap.replaceChildren(el('p', { class: 'muted small' }, 'The creature library could not be loaded.')));
  }
  return wrap;
}
