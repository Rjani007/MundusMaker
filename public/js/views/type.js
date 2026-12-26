// Per-type landing page (#/t/<key>): every entry of one type in a sortable
// table, plus a create box. Reached from the dashboard cards, the sidebar
// group headings and the type badges — the "manage my Characters" surface.

import { el, helpTip, readSetting, writeSetting, compareNames } from '../util.js';
import { categoryGroups, connectedGroups, relatedEntries } from '../categorycore.js';
import { state, types, typeOf, visibleEntities, createEntity, worldPeriod } from '../state.js';
import { mdInline } from '../render.js';
import { lineToPlain } from '../markdown.js';
import { nameStyleForType, randomName } from '../names.js';
import { findEntry, SEARCH_HINT } from '../search.js';
import { bulkBar } from './bulkbar.js';

// Same grey state.js falls back to, so an orphan type's dot matches everywhere.
const ORPHAN = { color: '#8a8f98', fields: [] };

/** `kept` carries the search and the ticked entries over a redraw after a bulk
 *  change. `kept.page` stays the same object through every redraw, so the Undo
 *  of an earlier change still finds the page as it is now. */
export function render(container, rawKey, kept = {}) {
  const key = String(rawKey || '');
  const known = types();
  // hasOwn, not known[key] — a type named "constructor" would otherwise look defined
  const defined = Object.hasOwn(known, key);
  const all = [...state.entities.values()].filter((e) => (e.type || '') === key);
  const ents = visibleEntities().filter((e) => (e.type || '') === key);
  const nHidden = all.length - ents.length; // GM-only, so only non-zero in player preview

  const t = defined ? known[key] : { ...ORPHAN, label: key || 'Untyped', plural: key || 'Untyped' };
  const plural = t.plural || t.label || key || 'Untyped';

  // A hash someone typed or a type that was deleted after its entries were gone.
  if (!defined && !all.length) {
    container.append(el('div', { class: 'page' },
      el('h1', {}, 'Unknown type'),
      el('div', { class: 'notice warn' },
        key ? `This world has no “${key}” entry type.` : 'That entry type doesn’t exist in this world.'),
      el('p', {}, el('a', { href: '#/' }, '← Back to your world'))));
    return;
  }

  // ---------- columns ----------
  // The type's suggested fields first, then any extra field someone added by
  // hand; only keep the ones that actually hold a value somewhere, so a fresh
  // type shows a narrow table instead of six empty columns.
  const candidates = [];
  for (const k of t.fields || []) if (k && !candidates.includes(k)) candidates.push(k);
  for (const e of ents) {
    for (const k of Object.keys(e.fields || {})) if (k && !candidates.includes(k)) candidates.push(k);
  }
  const fieldCols = candidates.filter((k) => ents.some((e) => String(e.fields?.[k] ?? '').trim()));

  const fact = (e, col) => String(e.fields?.[col] ?? '').trim();
  const cellValue = (e, col) => (col === '' ? e.name : lineToPlain(fact(e, col)));

  let sortKey = '';   // '' = name
  let sortDir = 1;
  let query = kept.query || '';
  const groupSetting = `category-view.${state.worldId}.${key}`;
  let grouping = readSetting(groupSetting) || 'name';
  let relatedId = '';
  const searchBox = el('input', { type: 'search', placeholder: `Search ${plural}…`, 'aria-label': `Search ${plural}`, title: SEARCH_HINT, value: query,
    oninput: ev => { query = ev.target.value.trim(); fillTable(); } });
  const groupSelect = el('select', { 'aria-label': 'Group entries', onchange: ev => {
    grouping = ev.target.value; writeSetting(groupSetting, grouping); fillTable();
  } }, el('option', { value: 'name' }, 'All entries'), el('option', { value: 'connections' }, 'Group by connections'), el('option', { value: 'tags' }, 'Group by tag'));
  groupSelect.value = grouping;
  const relationSelect = el('select', { 'aria-label': 'Related to entry', onchange: ev => { relatedId = ev.target.value; fillTable(); } },
    el('option', { value: '' }, 'Related to anyone'),
    visibleEntities().slice().sort((a, b) => compareNames(a.name, b.name)).map(e => el('option', { value: e.id }, e.name)));
  const jump = el('select', { 'aria-label': 'Switch category', onchange: ev => { location.hash = `#/t/${encodeURIComponent(ev.target.value)}`; } },
    categoryGroups(known, visibleEntities()).map(([k, t]) => el('option', { value: k }, t.plural || t.label)));
  jump.value = key;
  const resultCount = el('span', { class: 'muted small', role: 'status' });

  let hits = new Map();
  function sortedEnts() {
    hits = new Map(ents.map((e) => [e, findEntry(e, query)]));
    const related = relatedId ? new Set(relatedEntries(visibleEntities(), relatedId, state.gm).map(x => x.entry.id)) : null;
    return ents.filter(e => (!related || related.has(e.id)) && hits.get(e)).sort((a, b) => {
      const av = cellValue(a, sortKey), bv = cellValue(b, sortKey);
      if (!av && !bv) return compareNames(a.name, b.name);
      if (!av) return 1;  // blanks sink to the bottom in both directions
      if (!bv) return -1;
      const c = av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
      return (c || compareNames(a.name, b.name)) * sortDir;
    });
  }

  const tableWrap = el('div', { class: 'type-table-wrap' });

  // ---------- several at once (GM only) ----------
  const chosen = new Set(kept.chosen); // may name entries just moved away: Undo brings them back ticked
  let picking = state.gm && !!kept.picking;
  const page = Object.assign(kept.page || {}, {
    redraw: () => { container.innerHTML = ''; render(container, key, { page, query, picking, chosen: [...chosen] }); },
  });
  const bar = !state.gm ? null : bulkBar({
    chosen: () => ents.filter((e) => chosen.has(e.id)), typeKey: key,
    current: () => page.root.isConnected, changed: () => page.redraw(), close: () => { picking = false; chosen.clear(); fillTable(); },
  });
  const pickButton = !state.gm ? null : el('button', { type: 'button', class: 'ghost', title: 'Tick several entries and change them together',
    onclick: () => { picking = !picking; if (!picking) chosen.clear(); fillTable(); } }, 'Select…');
  // an entry can stand in several groups, so every box of it follows
  function syncPicks() {
    for (const box of tableWrap.querySelectorAll('input[data-pick]')) { box.checked = chosen.has(box.dataset.pick); box.closest('tr').classList.toggle('picked', box.checked); }
    for (const box of tableWrap.querySelectorAll('input[data-pick-all]')) {
      const ids = [...box.closest('table').querySelectorAll('input[data-pick]')].map((x) => x.dataset.pick), n = ids.filter((id) => chosen.has(id)).length;
      box.checked = n > 0 && n === ids.length; box.indeterminate = n > 0 && n < ids.length;
    }
    bar.refresh();
  }
  const pickAll = (ev) => {
    for (const box of ev.target.closest('table').querySelectorAll('input[data-pick]')) ev.target.checked ? chosen.add(box.dataset.pick) : chosen.delete(box.dataset.pick);
    syncPicks();
  };
  const pickOne = (e) => el('input', { type: 'checkbox', 'data-pick': e.id, 'aria-label': `Select ${e.name}`,
    onchange: (ev) => { ev.target.checked ? chosen.add(e.id) : chosen.delete(e.id); syncPicks(); } });

  function headCell(col, label) {
    const active = sortKey === col;
    return el('th', { class: active ? 'sorted' : '' },
      el('button', {
        class: 'th-sort', title: `Sort by ${label}`,
        onclick: () => {
          if (sortKey === col) sortDir = -sortDir;
          else { sortKey = col; sortDir = 1; }
          fillTable();
        },
      }, label, el('span', { class: 'arrow' }, active ? (sortDir > 0 ? '▲' : '▼') : '')));
  }

  function factCell(value) {
    const cell = el('td', { class: 'fld' });
    cell.innerHTML = value ? mdInline(value) : '—';
    return cell;
  }

  function fillTable() {
    tableWrap.innerHTML = '';
    const sorted = sortedEnts();
    resultCount.textContent = `${sorted.length} of ${ents.length} entries`;
    if (bar) { bar.element.hidden = !picking; pickButton.textContent = picking ? 'Stop selecting' : 'Select…'; pickButton.setAttribute('aria-pressed', String(picking)); }
    if (!sorted.length) { tableWrap.append(el('p', { class: 'notice' }, 'No entries match these filters.')); if (picking) bar.refresh(); return; }
    let groups = [{ label: '', items: sorted }];
    if (grouping === 'connections') groups = connectedGroups(visibleEntities(), sorted, state.gm);
    if (grouping === 'tags') {
      const tags = [...new Set(sorted.flatMap(e => e.tags || []))].sort();
      groups = tags.map(tag => ({ label: tag, items: sorted.filter(e => e.tags?.includes(tag)) }));
      const untagged = sorted.filter(e => !e.tags?.length);
      if (untagged.length) groups.push({ label: 'Untagged', items: untagged });
    }
    for (const group of groups) {
    if (group.label) tableWrap.append(el('h3', { class: 'category-group-title' }, group.label, el('span', { class: 'muted small' }, ` · ${group.items.length}`)));
    const head = el('tr', {},
      picking ? el('th', { class: 'pick' }, el('input', { type: 'checkbox', 'data-pick-all': '', 'aria-label': group.label ? `Select everything under ${group.label}` : 'Select everything shown', onchange: pickAll })) : null,
      headCell('', 'Name'),
      fieldCols.map((k) => headCell(k, k)),
      el('th', {}, 'Tags'),
      el('th', {}, 'Flags',
        helpTip('🗺 has a map · ⚔ has a statblock · 🔒 GM-only: invisible to players everywhere, including exports.')));
    const body = el('tbody', {},
      group.items.map((e) => el('tr', {},
        picking ? el('td', { class: 'pick' }, pickOne(e)) : null,
        el('td', {},
          el('span', { class: 'dot', style: `background:${typeOf(e).color};margin-right:8px` }),
          el('a', { href: `#/e/${e.id}` }, e.name),
          query && !['fact', ''].includes(hits.get(e).where) && hits.get(e).excerpt ? el('div', { class: 'type-hit' }, hits.get(e).excerpt) : null),
        fieldCols.map((k) => factCell(fact(e, k))),
        el('td', {}, (e.tags || []).map((tag) => el('span', { class: 'tag' }, tag))),
        el('td', { class: 'flags' },
          e.map ? el('span', { title: 'has a map' }, '🗺') : null,
          (e.blocks || []).some((b) => b.kind === 'statblock' && (state.gm || !b.secret)) ? el('span', { title: 'has a statblock' }, '⚔') : null,
          (e.blocks || []).some((b) => b.kind === 'sheet' && (state.gm || !b.secret)) ? el('span', { title: 'has a character sheet' }, '🎭') : null,
          (e.blocks || []).some((b) => b.kind === 'table' && (state.gm || !b.secret)) ? el('span', { title: 'has a rollable table' }, '🎲') : null,
          e.gmOnly ? el('span', { title: 'GM-only — invisible to players' }, '🔒') : null))));
    tableWrap.append(el('table', { class: 'type-table' }, el('thead', {}, head), body));
    }
    if (picking) syncPicks();
  }
  fillTable();

  // ---------- create ----------
  const nameInput = el('input', { placeholder: `New ${t.label} name…`, style: 'flex:1' });
  const createOne = async () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }
    const e = await createEntity(name, key);
    location.hash = `#/e/${e.id}`;
  };
  nameInput.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') createOne(); });

  // createEntity() falls back to 'note' for a type the world doesn't define, so
  // offering a create box on an orphan group would quietly make the wrong thing.
  const createCard = defined
    ? el('div', { class: 'card' },
        el('h3', {}, `New ${t.label}`),
        el('div', { class: 'row' }, nameInput,
          el('button', {
            class: 'ghost', title: 'Suggest a fitting name',
            onclick: () => { nameInput.value = randomName(nameStyleForType(key, worldPeriod())); nameInput.focus(); },
          }, '🎲'),
          el('button', { class: 'primary', onclick: createOne }, '+ Create'),
          key === 'character' ? el('a', { href: '#/create', title: 'Guided, rules-checked character build with an interactive sheet' }, '🎭 …or use the character creator') : null))
    : el('div', { class: 'notice' },
        `“${key}” isn’t one of this world’s entry types — these entries came from an import, or from a type that was deleted. Select them and move them to a category to file them properly.`);

  const empty = nHidden
    ? el('div', { class: 'notice' }, '👁 Every entry here is GM-only. Switch to GM view in the top bar to see them.')
    : el('div', { class: 'notice' },
        `No ${plural} yet. `,
        defined
          ? el('button', { class: 'small', onclick: () => nameInput.focus() }, `+ New ${t.label}`)
          : null);

  page.root = el('div', { class: 'page wide', style: 'max-width:1100px;margin:0 auto' },
    el('h1', {},
      el('span', { class: 'dot', style: `background:${t.color};width:12px;height:12px;margin-right:10px` }),
      plural),
    el('p', { class: 'muted small', style: 'margin:-8px 0 16px' },
      `${ents.length} ${ents.length === 1 ? 'entry' : 'entries'}`,
      nHidden ? ` · 👁 player preview: ${nHidden} GM-only ${nHidden === 1 ? 'entry is' : 'entries are'} hidden` : ''),
    el('div', { class: 'category-toolbar row' }, jump, el('a', { href: '#/categories' }, 'Manage categories')),
    state.gm ? createCard : null,
    el('div', { class: 'category-toolbar row' }, searchBox, groupSelect, relationSelect, ents.length ? pickButton : null, resultCount),
    ents.length ? bar?.element : null,
    ents.length ? tableWrap : empty);
  container.append(page.root);
}
