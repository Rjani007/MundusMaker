// Changes to several entries at once, for a category page (type.js): GM-only
// or shown, tags, category, delete. GM view only. Every change but a delete can
// be undone from its toast, entry by entry, and only where nothing else has
// changed it since.

import { el, toast, compareNames } from '../util.js';
import { state, types, getEntity, saveEntity, deleteEntity } from '../state.js';

const count = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const read = (e, key) => (key === 'gmOnly' ? !!e.gmOnly : key === 'tags' ? e.tags || [] : e[key]);

/**
 * chosen(): the entries ticked now; changed(): redraw after a change;
 * current(): whether the page is still the one shown.
 */
export function bulkBar({ chosen, typeKey, current, changed, close }) {
  const element = el('div', { class: 'bulk-bar', role: 'group', 'aria-label': 'Change the selected entries', hidden: true });
  let busy = false;

  /** Save each in turn. Returns how many went through; the first failure stops it. */
  async function run(list, work) {
    if (busy || !current() || !state.gm) return 0;
    busy = true;
    for (const node of element.querySelectorAll('button, input, select')) node.disabled = true;
    let done = 0, failed = null;
    for (const e of list) {
      try { await work(e); done += 1; } catch (err) { failed = err; break; }
    }
    busy = false;
    if (failed) toast(`Stopped after ${count(done)} of ${list.length}: ${failed.message}`, 7000);
    return failed ? 0 : done;
  }

  /** Set one property (gmOnly, tags or type) on every chosen entry that needs it. */
  async function set(key, valueFor, said, asked = null) {
    const world = state.worldId, plan = chosen().map((e) => ({ e, before: read(e, key), after: valueFor(e) })).filter((p) => !same(p.before, p.after));
    if (!plan.length) { toast('Nothing to change: they are like that already.'); return; }
    if (asked && !confirm(asked(plan.length))) return;
    const done = await run(plan, async (p) => { p.e[key] = p.after; await saveEntity(p.e); });
    if (!current()) return;
    changed();
    if (!done) return;
    toast(said(done), 9000, { label: 'Undo', onAction: async () => {
      if (state.worldId !== world || !state.gm) { toast('Go back to that world in GM view to undo this.', 4000); return; }
      const back = plan.filter((p) => getEntity(p.e.id) === p.e && same(read(p.e, key), p.after));
      try { for (const p of back) { p.e[key] = p.before; await saveEntity(p.e); } } catch (err) { toast(`Could not undo everything: ${err.message}`, 6000); }
      if (current()) changed(); else window.dispatchEvent(new HashChangeEvent('hashchange'));
      if (back.length < plan.length) toast(`${count(plan.length - back.length)} changed since and kept as they are.`, 5000);
    } });
  }

  async function remove() {
    const list = chosen();
    if (!list.length || !confirm(`Delete ${count(list.length)}? Links pointing to them will show as missing.\n\n${list.slice(0, 8).map((e) => `• ${e.name}`).join('\n')}${list.length > 8 ? `\n… and ${list.length - 8} more` : ''}\n\nYou can restore them from Settings → Trash & snapshots.`)) return;
    const done = await run(list, (e) => deleteEntity(e.id));
    if (current()) changed();
    if (done) toast(`Deleted ${count(done)}. They are in Settings → Trash & snapshots.`, 5000);
  }

  const cleanTag = (text) => text.replace(/[,#]/g, ' ').replace(/\s+/g, ' ').trim();
  function refresh() {
    const list = chosen(), none = !list.length;
    const button = (label, title, onclick, cls = '') => el('button', { type: 'button', class: `small ${cls}`, title, disabled: none, onclick }, label);
    const allTags = [...new Set([...state.entities.values()].flatMap((e) => e.tags || []))].sort(compareNames);
    const theirTags = [...new Set(list.flatMap((e) => e.tags || []))].sort(compareNames);
    const tagInput = el('input', { list: 'bulk-tags', placeholder: 'Tag', 'aria-label': 'Tag to add', disabled: none, onkeydown: (ev) => { if (ev.key === 'Enter') addTag(); } });
    const addTag = () => {
      const tag = cleanTag(tagInput.value);
      if (!tag) { tagInput.focus(); return; }
      set('tags', (e) => ((e.tags || []).some((t) => t.toLowerCase() === tag.toLowerCase()) ? e.tags : [...(e.tags || []), tag]), (n) => `Tagged ${count(n)} “${tag}”.`);
    };
    const pick = (label, options, onpick) => el('select', { 'aria-label': label, disabled: none || !options.length, onchange: (ev) => { if (ev.target.value !== '') onpick(options[Number(ev.target.value)][0]); } },
      el('option', { value: '' }, label), options.map(([, text], i) => el('option', { value: i }, text)));
    element.replaceChildren(
      el('strong', { role: 'status' }, none ? 'Tick the entries to change' : `${list.length} selected`),
      button('🔒 Make GM-only', 'Hide them from players everywhere, exports included', () => set('gmOnly', () => true, (n) => `${count(n)} now GM-only.`)),
      button('👁 Show to players', 'Their secret blocks stay hidden', () => set('gmOnly', () => false, (n) => `Players can now see ${count(n)}.`,
        (n) => `Show ${count(n)} to players?\n\nTheir secret blocks stay hidden. A session’s reveal log only notes entries revealed from their own page.`)),
      tagInput, el('datalist', { id: 'bulk-tags' }, allTags.map((t) => el('option', { value: t }))), button('+ Add tag', 'Add this tag to all of them', addTag),
      theirTags.length ? pick('Remove tag…', theirTags.map((t) => [t, t]), (tag) => set('tags', (e) => (e.tags || []).filter((t) => t !== tag), (n) => `Took “${tag}” off ${count(n)}.`)) : '',
      pick('Move to…', Object.entries(types()).filter(([k]) => k !== typeKey).map(([k, t]) => [k, t.plural || t.label || k]), (to) => set('type', () => to, (n) => `Moved ${count(n)} to ${types()[to].plural || types()[to].label}.`)),
      button('Delete', 'Move them to the trash', remove, 'danger'),
      el('span', { class: 'spacer' }), el('button', { type: 'button', class: 'ghost small', onclick: close }, 'Done'));
  }
  return { element, refresh };
}
