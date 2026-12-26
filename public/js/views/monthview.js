// One month of the world's calendar, at the top of the Calendar page: what
// happened, what comes round every year and what is still to come. Click a day
// to read it, add something to it or make it today. Looking writes nothing.

import { el, toast, compareNames } from '../util.js';
import { state, types, typeOf, visibleEntities, newEntity, saveEntity, scheduleWorldSave, worldPeriod } from '../state.js';
import { slotsOf, formatDate, formatYear, isHistoric, isRecurring, weekdaysOf, weekdayOf, weekdayName, moonPhase, placeOn, daysBetween } from '../calendar.js';
import { likelyYear } from '../calendarpresets.js';

const SHOWN = 3; // names in one day before "+2 more"
const GLYPHS = ['🌕', '🌖', '🌗', '🌘', '🌑', '🌒', '🌓', '🌔'];
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** "🌕 Full moon" for each moon; `main` keeps only the days a printed calendar marks. */
export function moonNotes(date, cal, { main = false } = {}) {
  const moons = Array.isArray(cal?.moons) ? cal.moons : [];
  return moons.map((moon) => ({ moon, phase: moonPhase(date, moon, cal) })).filter((x) => x.phase && (!main || x.phase.main))
    .map(({ moon, phase }) => ({ glyph: GLYPHS[phase.step], text: `${moons.length > 1 && moon.name ? `${moon.name}: ${phase.name}` : upper(phase.name)}` }));
}
/** "today", "in 3 days", "12 days ago", or ''. */
export function awayText(days) {
  if (days == null) return '';
  if (!days) return 'today';
  const n = Math.abs(days), said = `${n.toLocaleString()} ${n === 1 ? 'day' : 'days'}`;
  return days > 0 ? `in ${said}` : `${said} ago`;
}

let left = {}; // where each visit left off, so Back from an entry returns to the same month

/** { element, refresh, year() }. `changed` runs after this view moves today's date. */
export function monthView({ changed = () => {} } = {}) {
  const world = state.world, wrap = el('div', { class: 'card month-view' });
  const cal = () => world.calendar || {}, era = () => world.era || '', gm = state.gm;
  const today = () => { const t = cal().todayDate; return t && (t.day || t.special) && daysBetween(t, t, cal()) === 0 ? t : null; };
  if (left.world !== state.worldId) left = { world: state.worldId };
  const at = left;
  /** Turn to a date's page. A special day stands on the page of the month before it. */
  function show(date) {
    const slots = slotsOf(cal()), special = date.special ? slots.findIndex((s) => s.id === date.special) : -1;
    at.year = date.year; at.picked = { ...date };
    at.month = date.month || slots.slice(0, Math.max(0, special)).filter((s) => s.kind === 'month').pop()?.month || 1;
  }
  if (!Number.isInteger(at.year)) {
    if (today()) show(today());
    else Object.assign(at, { year: Math.round(likelyYear(cal(), visibleEntities().map((e) => e.date), worldPeriod())), month: cal().todayDate?.month || 1, picked: null });
  }

  const typed = { name: '', type: 'event' }; // survives a click on another day
  const dateOf = (slot, day) => (slot.kind === 'special'
    ? { year: at.year, special: slot.id, ...(slot.days > 1 ? { day } : {}) } : { year: at.year, month: slot.month, day });
  const same = (a, b) => !!a && !!b && a.year === b.year && (a.special || '') === (b.special || '') && (a.month || 0) === (b.month || 0) && (a.day || 1) === (b.day || 1);
  const pick = (date) => { at.picked = date; refresh(); wrap.querySelector('.mv-day.chosen .mv-num')?.focus({ preventScroll: true }); };
  function turn(by) {
    const months = slotsOf(cal()).filter((s) => s.kind === 'month').length;
    at.month += by; at.picked = null;
    if (at.month < 1) { at.year -= 1; at.month = months; } else if (at.month > months) { at.year += 1; at.month = 1; }
    refresh();
  }

  const entryLink = (e, cls = '') => el('a', { class: cls, href: `#/e/${encodeURIComponent(e.id)}`, title: `${e.name}${isRecurring(e.date) ? ' (every year)' : ''}${e.gmOnly ? ' · GM-only' : ''}` },
    el('span', { class: 'dot', style: `background:${typeOf(e).color}` }), el('span', { class: 'name' }, e.name), e.gmOnly ? el('span', { class: 'lock' }, '🔒') : null);
  const byName = (a, b) => Number(isRecurring(a.date)) - Number(isRecurring(b.date)) || compareNames(a.name, b.name);

  /** Everything dated in one slot this year: by day, without a day, and past its end. */
  function datedIn(slot, dated) {
    const days = new Map(), loose = [], over = [];
    for (const e of dated) {
      const place = placeOn(e.date, slot, at.year);
      if (!place) continue;
      if (place.over) over.push(e); else if (!place.day) loose.push(e); else days.set(place.day, [...(days.get(place.day) || []), e]);
    }
    return { days, loose: loose.sort(byName), over: over.sort(byName) };
  }

  function dayCell(slot, day, entries, name = '') {
    const date = dateOf(slot, day), chosen = same(date, at.picked), now = daysBetween(today(), date, cal()) === 0;
    const moons = moonNotes(date, cal(), { main: true });
    const said = [weekdayName(date, cal()), formatDate(date, cal(), era()), now ? 'today' : '', ...moons.map((m) => m.text), entries.length ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : ''].filter(Boolean).join(', ');
    return el('div', { class: `mv-day${chosen ? ' chosen' : ''}${now ? ' today' : ''}`, onclick: (ev) => { if (!ev.target.closest('a')) pick(date); } },
      el('div', { class: 'mv-top' }, el('button', { type: 'button', class: 'mv-num', 'aria-label': said, 'aria-pressed': String(chosen) }, name || day),
        moons.map((m) => el('span', { class: 'mv-moon', title: m.text, 'aria-hidden': 'true' }, m.glyph))),
      [...entries].sort(byName).slice(0, SHOWN).map((e) => entryLink(e, 'mv-entry')),
      entries.length > SHOWN ? el('span', { class: 'mv-more' }, `+${entries.length - SHOWN} more`) : null);
  }
  const cells = (slot, days) => Array.from({ length: slot.days }, (_, i) => dayCell(slot, i + 1, days.get(i + 1) || []));
  function specialRow(slot, days) {
    if (slot.days === 1) return el('div', { class: 'mv-special' }, dayCell(slot, 1, days.get(1) || [], slot.name || slot.id));
    return el('div', { class: 'mv-special' }, el('div', { class: 'mv-special-name' }, slot.name || slot.id),
      el('div', { class: 'mv-grid', style: `--cols:${Math.min(slot.days, 7)}` }, cells(slot, days)));
  }

  function dayPanel(slots, entries) {
    const date = at.picked;
    if (!date) return el('p', { class: 'muted small mv-hint' }, gm ? 'Click a day to add something to it, or to make it today.' : 'Click a day to see what falls on it.');
    const away = daysBetween(today(), date, cal()), weekday = weekdayName(date, cal());
    const panel = el('div', { class: 'mv-panel' },
      el('div', { class: 'row mv-panel-head' }, el('h4', {}, `${weekday ? `${weekday}, ` : ''}${formatDate(date, cal(), era())}`),
        el('span', { class: 'muted small' }, [awayText(away), ...moonNotes(date, cal()).map((m) => `${m.glyph} ${m.text}`)].filter(Boolean).join(' · ')),
        el('span', { class: 'spacer' }),
        gm && away !== 0 ? el('button', { type: 'button', class: 'small', title: 'Move the campaign clock to this day', onclick: () => {
          world.calendar.todayDate = { ...date }; world.calendar.today = formatDate(date, cal(), era());
          scheduleWorldSave(); refresh(); changed();
        } }, 'Make this today') : null),
      entries.length ? el('ul', { class: 'mv-list' }, [...entries].sort(byName).map((e) => el('li', {}, entryLink(e), isRecurring(e.date) ? el('span', { class: 'muted small' }, ' every year') : null))) : null);
    if (gm) panel.append(addForm(date, away));
    return panel;
  }

  function addForm(date, away) {
    const name = el('input', { placeholder: 'What happens?', 'aria-label': 'Name of the new entry', value: typed.name, oninput: () => { typed.name = name.value; } });
    const kind = el('select', { 'aria-label': 'Category', onchange: () => { typed.type = kind.value; } },
      Object.entries(types()).map(([key, t]) => el('option', { value: key, selected: key === typed.type }, t.label)));
    // what is still to come would be a spoiler; history and holidays are common knowledge
    let touched = false;
    const secret = el('input', { type: 'checkbox', checked: away > 0, onchange: () => { touched = true; } });
    const yearly = el('input', { type: 'checkbox', onchange: () => { if (!touched) secret.checked = away > 0 && !yearly.checked; } });
    const add = el('button', { type: 'submit' }, '+ Add');
    return el('form', { class: 'mv-add', onsubmit: async (ev) => {
      ev.preventDefault();
      if (!name.value.trim()) { name.focus(); return; }
      const { year, ...day } = date, entity = newEntity(name.value, kind.value);
      entity.date = yearly.checked ? { ...day, recurs: 'annual' } : { year, ...day };
      entity.gmOnly = secret.checked;
      add.disabled = true;
      try { await saveEntity(entity); } catch (err) { add.disabled = false; toast(`Could not save it: ${err.message}`, 6000); return; }
      typed.name = '';
      toast(`Added “${entity.name}”.`, 6000, { label: 'Open', onAction: () => { location.hash = `#/e/${encodeURIComponent(entity.id)}`; } });
      if (!wrap.isConnected) return;
      refresh(); wrap.querySelector('.mv-add input')?.focus({ preventScroll: true });
    } }, name, kind,
    el('label', { class: 'row small' }, yearly, 'Every year'), el('label', { class: 'row small', title: 'Hidden from players everywhere, exports included' }, secret, '🔒 GM-only'), add);
  }

  function refresh() {
    const c = cal(), slots = slotsOf(c, at.year), months = slots.filter((s) => s.kind === 'month');
    wrap.hidden = !months.length;
    if (!months.length) { wrap.replaceChildren(); return; }
    at.month = Math.min(Math.max(1, at.month), months.length);
    const here = slots.findIndex((s) => s.month === at.month), next = slots.findIndex((s, i) => i > here && s.kind === 'month');
    const before = at.month === 1 ? slots.slice(0, here) : [], after = slots.slice(here + 1, next < 0 ? slots.length : next);
    const dated = visibleEntities().filter((e) => e.date), found = new Map([...before, slots[here], ...after].map((s) => [s, datedIn(s, dated)]));
    const month = slots[here], mine = found.get(month), week = weekdaysOf(c), cols = week.length || 7, now = today();
    const loose = [...found].map(([s, f]) => [`Sometime in ${s.name || `month ${s.month}`}`, f.loose]);
    const over = [...found].map(([s, f]) => [`Past the end of ${s.name || `month ${s.month}`}`, f.over]);
    const year = dated.filter((e) => isHistoric(e.date) && e.date.year === at.year && !e.date.month && !e.date.special).sort(byName);
    const lasting = dated.filter((e) => isHistoric(e.date) && e.date.year < at.year && e.date.endYear >= at.year).sort(byName);
    const picked = at.picked && [...found].find(([s]) => (at.picked.special ? s.id === at.picked.special : s.month === at.picked.month) && at.picked.year === at.year);
    const suffix = formatYear(at.year, c, era()).slice(String(at.year).length).trim();
    const first = weekdayOf({ year: at.year, month: at.month, day: 1 }, c) ?? 0, days = cells(month, mine.days);
    if (first && days.length) days[0].style.gridColumnStart = first + 1;

    wrap.replaceChildren(
      el('div', { class: 'row mv-head' },
        el('button', { type: 'button', class: 'ghost', 'aria-label': 'Previous month', title: 'Previous month', onclick: () => turn(-1) }, '‹'),
        el('select', { 'aria-label': 'Month', onchange: (ev) => { at.month = Number(ev.target.value); at.picked = null; refresh(); } },
          months.map((m) => el('option', { value: m.month, selected: m.month === at.month }, m.name || `Month ${m.month}`))),
        el('input', { type: 'number', step: 1, class: 'cal-year', 'aria-label': 'Year', value: at.year, onchange: (ev) => {
          const v = Math.round(Number(ev.target.value));
          if (ev.target.value.trim() && Number.isFinite(v)) { at.year = v; at.picked = null; }
          refresh();
        } }),
        suffix ? el('span', { class: 'muted small' }, suffix) : '',
        el('button', { type: 'button', class: 'ghost', 'aria-label': 'Next month', title: 'Next month', onclick: () => turn(1) }, '›'),
        el('span', { class: 'spacer' }),
        now ? el('button', { type: 'button', class: 'small', onclick: () => { show(now); refresh(); } }, 'Today') : ''),
      ...before.map((s) => specialRow(s, found.get(s).days)),
      el('div', { class: 'mv-scroll' }, el('div', { class: 'mv-grid', style: `--cols:${cols}` },
        week.map((n) => el('div', { class: 'mv-week', title: n }, el('span', { class: 'long' }, n), el('span', { class: 'short', 'aria-hidden': 'true' }, n.slice(0, 3)))), days)),
      ...after.map((s) => specialRow(s, found.get(s).days)),
      ...[...loose, [`Sometime in ${formatYear(at.year, c, era())}`, year], ['Still going on', lasting], ...over].filter(([, list]) => list.length)
        .map(([label, list]) => el('div', { class: 'mv-loose small' }, el('span', { class: 'muted' }, `${label}: `), list.map((e) => entryLink(e)))),
      dayPanel(slots, picked ? picked[1].days.get(at.picked.day || 1) || [] : []));
  }
  refresh();
  return { element: wrap, refresh, year: () => at.year };
}
