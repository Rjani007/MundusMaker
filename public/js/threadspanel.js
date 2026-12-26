// The Open threads panel (dashboard and DM Screen): unfinished quests with
// their next steps, and to-dos left in other entries. Ticking one here edits
// the entry it stands in. Nothing about the list itself is stored.

import { el, toast } from './util.js';
import { state, visibleEntities, typeOf, types, createEntity, scheduleSave, getEntity } from './state.js';
import { mdInline } from './render.js';
import { tickLine } from './markdown.js';
import { openThreads, QUEST_TYPE, QUEST_STATUSES } from './quests.js';

const STEPS = 4, TODOS = 6; // shown at first; the rest unfold
const linkTo = (entity) => `#/e/${encodeURIComponent(entity.id)}`;
const rich = (text) => { const node = el('span', {}); node.innerHTML = mdInline(text); return node; };

/** { element, refresh }. `current` says whether the page it sits on is still the
 *  one shown; `changed(entity)` runs after a change made here. */
export function threadsPanel({ current = () => true, changed = () => {} } = {}) {
  const gm = state.gm, wrap = el('div', { class: 'card threads' }), open = new Set();
  const live = (entity) => current() && state.gm && getEntity(entity.id) === entity;

  const keep = (entity) => { scheduleSave(entity); refresh(); changed(entity); };

  function tick(entity, item) {
    if (!live(entity)) return;
    const before = item.block.text;
    item.block.text = tickLine(before, item.line, true);
    const after = item.block.text;
    keep(entity);
    toast('Ticked off', 6000, { label: 'Undo', onAction: () => {
      if (!live(entity) || item.block.text !== after) { toast('That has changed since. Untick it in the entry instead.', 4000); return; }
      item.block.text = before; keep(entity);
    } });
  }

  function list(entity, items, limit) {
    const all = open.has(entity.id), shown = all ? items : items.slice(0, limit);
    return el('ul', { class: 'thread-steps' },
      shown.map((item) => el('li', {}, gm ? el('label', {},
        el('input', { type: 'checkbox', onchange: () => tick(entity, item) }), item.secret ? el('span', { title: 'In a secret block' }, '🔒 ') : '', rich(item.text)) : rich(item.text))),
      items.length > shown.length ? el('li', { class: 'thread-more' }, el('button', { type: 'button', class: 'ghost small', onclick: () => { open.add(entity.id); refresh(); } }, `${items.length - shown.length} more`)) : null);
  }

  function status(entity) {
    const now = String(entity.fields?.Status || '').trim();
    if (!gm) return now ? el('span', { class: 'tag' }, now) : null;
    return el('select', { class: 'small', 'aria-label': `Status of ${entity.name}`, onchange: (ev) => {
      if (!live(entity)) return;
      (entity.fields ??= {}).Status = ev.target.value; keep(entity);
    } }, [...new Set([now, ...QUEST_STATUSES])].map((s) => el('option', { value: s, selected: s === now }, s || 'No status')));
  }

  function quest({ entity, steps }) {
    const facts = [['from', entity.fields?.['Given by']], ['at', entity.fields?.Where]].filter(([, v]) => String(v || '').trim());
    return el('div', { class: 'thread' },
      el('div', { class: 'thread-head' },
        el('a', { href: linkTo(entity) }, entity.name), entity.gmOnly ? el('span', { title: 'GM-only: invisible to players' }, '🔒') : null, status(entity),
        facts.length ? el('span', { class: 'muted small' }, facts.map(([word, v], i) => [i ? ', ' : '', `${word} `, rich(v)])) : null),
      steps.length ? list(entity, steps, STEPS) : null);
  }

  const name = el('input', { placeholder: 'New quest…', 'aria-label': 'Name of a new quest' });
  const create = async () => {
    if (!name.value.trim() || !current()) return;
    try { location.hash = linkTo(await createEntity(name.value, QUEST_TYPE)); } catch (err) { toast(`Could not save it: ${err.message}`, 6000); }
  };
  name.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') create(); });

  function refresh() {
    const { quests, todos } = openThreads(visibleEntities(), { gm });
    wrap.hidden = !gm && !quests.length;
    wrap.replaceChildren(
      el('div', { class: 'row' }, el('h3', {}, 'Open threads'), el('span', { class: 'spacer' }),
        types()[QUEST_TYPE] ? el('a', { class: 'small', href: `#/t/${QUEST_TYPE}` }, 'All quests →') : null),
      ...quests.map(quest),
      gm && !quests.length ? el('p', { class: 'muted small' }, 'No open quests. A quest keeps its status, who gave it and its steps in one entry.') : '',
      gm && types()[QUEST_TYPE] ? el('div', { class: 'row thread-new' }, name, el('button', { type: 'button', onclick: create }, '+ Quest')) : '',
      gm && todos.length ? el('h4', {}, 'To do') : '',
      ...todos.map(({ entity, items }) => el('div', { class: 'thread' },
        el('div', { class: 'thread-head' }, el('span', { class: 'dot', style: `background:${typeOf(entity).color}` }), el('a', { href: linkTo(entity) }, entity.name)), list(entity, items, TODOS))),
      gm && !todos.length ? el('p', { class: 'muted small' }, 'Write “- [ ] something” in any entry and it waits here until you tick it.') : '');
  }
  refresh();
  return { element: wrap, refresh };
}
