// Ways to choose while building a character: cards for one big choice, lists of
// names to tick, the questions dndchoices.js asks, and ability increases. They
// only draw; the rules decide what may be picked.

import { el } from '../util.js';
import { ABILITIES, ABILITY_NAMES, sourceLabel, unique } from './dndrules.js';
import { eligibleFeat, featCap } from './dndbuild.js';
import { field, radios, stepper } from './creatorui.js';

const selectOf = (label, all, onchange) => { const node = el('select', { 'aria-label': label, onchange }); return { node, fill(values, value, text = (v) => v) {
  if (node.dataset.has !== values.join('|')) { node.replaceChildren(el('option', { value: '' }, all), ...values.map((v) => el('option', { value: v }, text(v)))); node.dataset.has = values.join('|'); }
  node.value = values.map(String).includes(String(value ?? '')) ? value : ''; node.hidden = values.length < 2;
} }; };

/** Cards to choose one thing from, with a search, a source filter and what the chosen one says. */
export function choicePicker({ items, selected, onPick, describe = () => '', details = () => '', browse = {}, label = 'choices', filters = [] }) {
  const chosen = selected?.name || selected || '', wrap = el('div', { class: 'choice-browser' }), grid = el('div', { class: 'choice-grid', onscroll: () => { browse.scroll = grid.scrollTop; } });
  const count = el('div', { class: 'muted small', role: 'status' }), again = () => { browse.limit = 30; draw(); };
  const query = el('input', { type: 'search', value: browse.query || '', placeholder: `Search ${label}…`, 'aria-label': `Search ${label}`, oninput: () => { browse.query = query.value; again(); } });
  const source = selectOf(`Filter ${label} by source`, 'All sources', () => { browse.source = source.node.value; again(); });
  source.fill(unique(items.map(sourceLabel)).sort(), browse.source);
  const more = el('button', { type: 'button', class: 'ghost small', onclick: () => { browse.limit = (browse.limit || 30) + 30; draw(); } }, 'Show more');
  // extra filters: { label, all, options: [[value, text]], fits(item, value) }
  const extra = filters.map((f, i) => { const s = selectOf(f.label, f.all, () => { (browse.extra ??= {})[i] = s.node.value; again(); }); s.fill(f.options.map(([v]) => v), browse.extra?.[i], (v) => f.options.find(([x]) => x === v)[1]); return s; });
  function draw() {
    const q = query.value.trim().toLowerCase(), limit = browse.limit || 30;
    const matches = items.filter((item) => (!source.node.value || sourceLabel(item) === source.node.value) && filters.every((f, i) => !extra[i].node.value || f.fits(item, extra[i].node.value))
      && `${item.name} ${describe(item)} ${sourceLabel(item)}`.toLowerCase().includes(q));
    count.textContent = `${matches.length === items.length ? '' : `${matches.length} of `}${items.length} ${label}${chosen ? ` · chosen: ${chosen}` : ''}`;
    grid.replaceChildren(...matches.slice(0, limit).map((item) => el('button', {
      type: 'button', class: `choice-card${chosen === item.name ? ' selected' : ''}`, 'aria-pressed': String(chosen === item.name), onclick: () => { browse.picked = true; onPick(item); },
    }, el('strong', {}, item.name), el('span', { class: 'small muted' }, describe(item)), el('span', { class: 'choice-source' }, sourceLabel(item)))));
    if (!matches.length) grid.append(el('p', { class: 'muted' }, 'Nothing matches.'));
    more.hidden = matches.length <= limit;
  }
  wrap.append(el('div', { class: 'row choice-filters' }, query, extra.map((s) => s.node), source.node), count, grid, more);
  const pick = chosen && items.find((item) => item.name === chosen), about = pick && details(pick);
  if (pick) wrap.append(el('details', { class: 'choice-detail', open: true }, el('summary', {}, `About ${pick.name}`), typeof about === 'string' ? el('div', { class: 'choice-prose' }, about || 'No description in this source.') : about));
  draw();
  // A pick redraws the page it is on: put the list and the focus back where they were.
  if (browse.scroll || browse.picked) queueMicrotask(() => { grid.scrollTop = browse.scroll || 0; if (browse.picked) grid.querySelector('.selected')?.focus({ preventScroll: true }); browse.picked = false; });
  return wrap;
}

// ---------- names to tick ----------

const LOOKS = { cards: 'ask-options', checks: 'creator-checks', list: 'spell-choices' };
const spellLevel = (n) => (Number(n) ? `Level ${n}` : 'Cantrips');
const spellLine = (s) => [s.level ? `Level ${s.level}` : 'Cantrip', s.school, s.concentration && 'concentration', s.ritual && 'ritual', s.aka && `also called ${s.aka}`].filter(Boolean).join(' · ');
const spellAbout = (s) => [el('p', { class: 'small' }, [s.castingTime, s.range, s.components, s.duration].filter(Boolean).join(' · ')),
  !s.classes?.length && s._pack ? el('p', { class: 'notice small' }, 'This pack has no class list for this spell. Check with your GM that you can take it.') : '', el('div', { class: 'choice-prose small' }, s.text || 'No description in this source.')];
let lists = 0;

/**
 * Names to tick, or to choose one of. update({ title, items, picks, pick })
 * changes it in place, so whatever has the focus keeps it. `look`: 'cards'
 * (each with its text), 'checks' (short names; the text of the chosen ones
 * below) or 'list' (search, filters, folded details).
 */
export function pickList({ look = 'list', spells = false, browse = {}, onChange }) {
  const group = `pick-${++lists}`, rows = new Map();
  let now = { items: [], picks: [], pick: 1 };
  const title = el('h3', {}), from = el('span', { class: 'muted small' }), tag = el('span', { class: 'v5-tag', hidden: true }), count = el('span', { class: 'small ask-count', role: 'status' });
  const hint = el('p', { class: 'small muted' }), list = el('div', { class: LOOKS[look], role: 'group' }), chosen = el('div', { class: 'ask-chosen small' }), none = el('p', { class: 'muted small' }, 'Nothing matches.');
  const search = el('input', { type: 'search', value: browse.query || '', placeholder: 'Search…', oninput: () => { browse.query = search.value; draw(); } });
  const level = selectOf('Spell level', 'All levels', () => { browse.level = level.node.value; draw(); }), source = selectOf('Source', 'All sources', () => { browse.source = source.node.value; draw(); });
  const only = el('input', { type: 'checkbox', onchange: () => draw() });

  function choose(name, on) {
    now = { ...now, picks: now.pick === 1 ? (on ? [name] : []) : on ? [...now.picks, name] : now.picks.filter((n) => n !== name) };
    state(); onChange(now.picks);
  }
  function makeRow(item) {
    const input = el('input', { type: now.pick === 1 ? 'radio' : 'checkbox', name: group, onchange: () => choose(item.name, input.checked) }), why = el('span', { class: 'v5-why' });
    const note = spells ? spellLine(item) : item.note || '', name = [input, el('strong', {}, item.name), note ? el('span', { class: 'small muted' }, note) : null];
    if (look === 'checks') return { item, input, why, node: el('label', {}, input, el('span', {}, item.name, note ? el('span', { class: 'small muted' }, ` · ${note}`) : null, why)) };
    if (look === 'cards') return { item, input, why, node: el('label', { class: 'ask-option' }, el('span', { class: 'ask-name' }, name), item.text ? el('span', { class: 'small ask-text' }, item.text) : null, why) };
    const details = el('details', { ontoggle: () => { if (details.open && details.children.length === 1) details.append(...(spells ? spellAbout(item) : [el('div', { class: 'choice-prose small' }, item.text || 'No description in this source.')])); } },
      el('summary', { class: 'small muted' }, item._pack || spells ? `${sourceLabel(item)} · Details` : 'Details'));
    return { item, input, why, node: el('div', { class: 'spell-choice' }, el('label', {}, name, why), details) };
  }
  function state() {
    const full = now.pick > 1 && now.picks.length >= now.pick;
    for (const { item, node, input, why } of rows.values()) {
      const on = now.picks.includes(item.name);
      input.checked = on; input.disabled = !on && (!!item.off || full);
      node.classList.toggle('selected', on); node.classList.toggle('off', !on && !!item.off);
      why.textContent = on ? '' : item.off || '';
    }
    count.textContent = `${now.picks.length} of ${now.pick}`; count.classList.toggle('v5-ok', now.picks.length >= now.pick);
    if (look === 'checks') chosen.replaceChildren(...now.picks.map((n) => rows.get(n)?.item).filter((i) => i?.text).map((i) => el('p', {}, el('strong', {}, `${i.name}. `), i.text)));
  }
  function draw() {
    const q = search.value.trim().toLowerCase();
    const fits = (i) => look !== 'list' || ((!source.node.value || sourceLabel(i) === source.node.value) && (!level.node.value || String(i.level) === level.node.value) && (!only.checked || now.picks.includes(i.name))
      && `${i.name} ${i.aka || ''} ${i.school || ''} ${i.note || ''} ${sourceLabel(i)}`.toLowerCase().includes(q));
    const shown = now.items.filter(fits).map((i) => rows.get(i.name).node), nodes = shown.length ? shown : [none];
    if (nodes.length !== list.children.length || nodes.some((n, i) => list.children[i] !== n)) {
      const held = list.contains(document.activeElement) ? document.activeElement : null, top = list.scrollTop;
      list.replaceChildren(...nodes); list.scrollTop = top;
      if (held?.isConnected) held.focus({ preventScroll: true });
    }
    state();
  }
  const node = el('section', { class: 'ask' }, el('div', { class: 'row ask-head' }, title, from, tag, count), hint,
    look === 'list' ? el('div', { class: 'row choice-filters' }, search, level.node, source.node, el('label', { class: 'small' }, only, ' Chosen only')) : null, list, chosen);
  return { node, update(next) {
    const flip = (next.pick === 1) !== (now.pick === 1), items = spells ? next.items.slice().sort((a, b) => a.level - b.level || (a.name < b.name ? -1 : 1)) : next.items, names = new Set(items.map((i) => i.name));
    now = { ...next, items };
    title.textContent = next.title; from.textContent = next.from || ''; hint.textContent = next.hint || ''; hint.hidden = !next.hint; tag.textContent = next.tag || ''; tag.hidden = !next.tag;
    list.setAttribute('aria-label', next.title); search.setAttribute('aria-label', `Search ${next.title}`);
    if (look === 'list') { level.fill(spells ? unique(items.map((i) => i.level)).map(String) : [], browse.level, spellLevel); source.fill(unique(items.map(sourceLabel)).sort(), browse.source); }
    for (const name of [...rows.keys()]) if (flip || !names.has(name)) rows.delete(name);
    for (const item of items) { const row = rows.get(item.name); if (row && row.item.text === item.text && row.item.note === item.note) row.item = item; else rows.set(item.name, makeRow(item)); }
    draw();
  } };
}

const lookOf = (ask) => (ask.spells ? 'spells' : ask.list ? 'checks' : ask.options.length > 12 ? 'list' : 'cards');
const HINTS = { rest: 'You can choose again after a rest.', level: 'You can swap one whenever you gain a level.' };

/**
 * Draws the questions `asks()` returns and keeps them in step: an answer
 * updates the other questions in place. `get(ask)` gives the names chosen,
 * `set(ask, names)` records them.
 */
export function askList({ asks, get, set, changed = () => {}, browse = {} }) {
  const node = el('div', { class: 'asks' }), hosts = new Map();
  function refresh() {
    const list = asks();
    for (const [key, host] of hosts) if (!list.some((a) => a.key === key && lookOf(a) === host.look)) { host.list.node.remove(); hosts.delete(key); }
    list.forEach((ask, i) => {
      const look = lookOf(ask);
      if (!hosts.has(ask.key)) hosts.set(ask.key, { look, list: pickList({ look: look === 'spells' ? 'list' : look, spells: look === 'spells', browse: browse[ask.key] ??= {}, onChange: (names) => { set(hosts.get(ask.key).ask, names); refresh(); changed(); } }) });
      const host = hosts.get(ask.key);
      host.ask = ask;
      host.list.update({ title: ask.title, from: ask.from, tag: ask.tag, hint: ask.hint ?? HINTS[ask.swap], pick: ask.pick, items: ask.spells || ask.options, picks: get(ask) });
      if (node.children[i] !== host.list.node) node.insertBefore(host.list.node, node.children[i] || null);
    });
  }
  refresh();
  return { node, refresh };
}

// ---------- ability increases and feats ----------

/**
 * One improvement: an ability increase or a feat. `get()` and `set(pick)` hold
 * the choice; `before()` is what it builds on (beforeImprovement in dndbuild.js).
 */
export function improvementPicker({ level, epic, feats, before, get, set, browse = {} }) {
  const node = el('div', { class: 'improvement' });
  const change = (more) => set({ ...get(), ...more });
  function scores() {
    const { abilities } = before(), tiles = [], points = () => { const i = get()?.abilityIncreases || {}; return ABILITIES.reduce((n, a) => n + (i[a] || 0), 0); }, left = el('p', { class: 'small', role: 'status' });
    const refresh = () => { for (const t of tiles) t.refresh(); left.textContent = points() === 2 ? 'Both points are placed.' : `${2 - points()} of 2 points left. Two on one score, or one each on two; 20 is the most.`; };
    const grid = el('div', { class: 'coc-chars dnd-scores' }, ABILITIES.map((a) => {
      const added = () => get()?.abilityIncreases?.[a] || 0;
      const s = stepper({ label: ABILITY_NAMES[a], get: added, show: () => String(abilities[a] + added()), can: (n) => n >= 0 && n <= 2 && (n < added() || (points() < 2 && abilities[a] + n <= 20)),
        set: (n) => { change({ abilityIncreases: { ...get()?.abilityIncreases, [a]: n } }); refresh(); } });
      tiles.push(s);
      return el('div', { class: 'coc-char' }, el('span', { class: 'coc-char-name' }, ABILITY_NAMES[a]), s.node);
    }));
    refresh();
    return [left, grid];
  }
  function feat() {
    const pick = get(), data = before(), options = feats.filter((f) => eligibleFeat(f, data, level)).sort((a, b) => (epic ? (b.category === 'Epic Boon') - (a.category === 'Epic Boon') : 0) || (a.name < b.name ? -1 : 1));
    const chosen = options.find((f) => f.name === pick?.feat), raises = (chosen?.ability || []).filter((a) => a.choose), one = raises.length === 1 && (raises[0].choose.count || 1) === 1 ? raises[0] : null;
    const cap = featCap(chosen), amount = one?.choose.amount || 1, full = (a) => data.abilities[a] >= cap, spent = raises.length > 0 && raises.every((r) => r.choose.from.every(full));
    return [choicePicker({ items: options, selected: pick?.feat, label: 'feats', browse, describe: (f) => f.category, details: (f) => f.text || '', onPick: (f) => { change({ feat: f.name, featAbilities: {}, featNotes: '' }); draw(); } }),
      spent ? el('p', { class: 'small muted' }, `It can’t raise a score above ${cap}, so it only brings its other benefits.`) : null,
      one && !spent ? el('div', { class: 'creator-field' }, `It raises one of these by ${amount}, to ${cap} at most`, radios('Ability this feat raises', one.choose.from.map((a) => ({ value: a, label: ABILITY_NAMES[a], note: full(a) ? `${data.abilities[a]} already` : `${data.abilities[a]} → ${Math.min(cap, data.abilities[a] + amount)}`, disabled: full(a) })),
        Object.keys(pick.featAbilities || {})[0], (a) => { change({ featAbilities: { [a]: amount } }); draw('.creator-field .on'); })) : null,
      raises.length && !one && !spent ? el('div', {}, el('p', { class: 'small muted' }, raises.map((a) => `Raise ${a.choose.count || 1} of ${a.choose.from.map((x) => x.toUpperCase()).join(', ')} by ${a.choose.amount || 1}.`).join(' Or: ')),
        el('div', { class: 'creator-abilities' }, ABILITIES.map((a) => field(`${a.toUpperCase()} ${data.abilities[a]} +`, el('input', { type: 'number', min: 0, max: 2, value: pick.featAbilities?.[a] || 0, oninput: (ev) => change({ featAbilities: { ...get().featAbilities, [a]: Number(ev.target.value) } }) }))))) : null,
      chosen && sourceLabel(chosen) !== 'SRD 5.2' ? field('Anything else this feat lets you choose', el('input', { value: pick.featNotes || '', oninput: (ev) => change({ featNotes: ev.target.value }) })) : null];
  }
  function draw(focus) {
    const pick = get();
    node.replaceChildren(...[radios(`Level ${level} improvement`, [{ value: 'asi', label: 'Raise ability scores' }, { value: 'feat', label: epic ? 'Epic Boon or another feat' : 'Take a feat' }], pick?.improvement,
      (improvement) => { set({ improvement, abilityIncreases: {}, feat: '', featAbilities: {}, featNotes: '' }); draw('.v5-radio.on'); }), ...(pick?.improvement === 'asi' ? scores() : pick?.improvement === 'feat' ? feat() : [])].filter(Boolean));
    if (focus) node.querySelector(focus)?.focus();
  }
  draw();
  return { node, refresh: () => draw() };
}
