// Entity page: title/type/tags, custom fields, block editor with per-block GM
// secrets and editable statblocks, timeline date, typed relations, backlinks,
// and an attached map. QoL: [[link]] autocomplete, rename updates mentions.

import { el, uid, esc, toast, debounce, helpTip, slugify, readSetting, writeSetting, downloadBlob, compareNames } from '../util.js';

const sheetLayout = (system) => sheetLayoutFor(system, readSetting);
import { buildCharacterPdf } from '../pdf.js';
import {
  state, types, typeOf, getEntity, visibleEntities, findByName,
  saveEntity, scheduleSave, deleteEntity, duplicateEntity,
  replaceEntity, requireSaved, worldPeriod,
} from '../state.js';
import { mdToHtml, mdInline, mdHeading, tickBox, backlinksFor, planWikiRenames, planLinkMentions } from '../render.js';
import { sourceCaret, nextLine, WIKILINK } from '../markdown.js';
import { slotsOf, formatDate, formatYear, isRecurring, weekdayName } from '../calendar.js';
import { likelyYear } from '../calendarpresets.js';
import { mapChoices, newMapFrom, renderThumbnail, hiddenOverlayLinkIds } from '../maps/mapcore.js';
import { mapReady } from '../maps/pictures.js';
import { mapFromPicture, choosePicture, uploadPicture, pictureIn } from './picturepanel.js';
import { keyBlockIds } from '../maps/mapkeys.js';
import { defaultStat, statblockHtml, ABILITIES } from '../statblock.js';
import { defaultEncounter, encounterHtml } from '../encounter.js';
import { encounterEditor, wantEncounter } from '../encountereditor.js';
import { openFightTest } from '../fight/panel.js';
import { monsterToStat, loadAllMonsters } from '../importers.js';
import { SHEET_SYSTEMS, handleSheetClick, handleSheetKey } from '../sheets/sheetcore.js';
import { familiarHtml, FAMILIAR_SYSTEMS, sheetLayoutFor, fitsFamiliar } from '../sheets/familiar.js';
import { withSkillBases } from '../sheets/cocskills.js';
import { KEY_HINT } from '../sheets/sheetaria.js';
import { characterFile, characterFileName, PORTRAIT_LIMIT } from '../sheets/charfile.js';
import { defaultRandomTable, randomTableHtml, rollTable, tableFinder, tableResultHtml, tableRows, parseTableText } from '../randomtable.js';
import { nameStyleForType, randomName } from '../names.js';
import { syncLinkedSiteNames } from '../maps/crossscale.js';
import { api } from '../api.js';
import { sessionTracker } from '../sessiontracker.js';
import { confirmReveal, revealLog } from '../reveal.js';
import { QUEST_STATUSES } from '../quests.js';

// What each suggested field is for — a hover bubble plus an example
// placeholder, so first-time GMs aren't staring at a bare "Kind" input.
// Looked up as "type:Field" first, then "Field"; custom fields get neither.
const FIELD_HINTS = {
  'Role': { tip: 'What do they do?', ph: 'e.g. harbormaster, quest-giver' },
  'Species': { tip: 'What are they?', ph: 'e.g. human, elf, dragonborn' },
  'Status': { tip: 'Alive, dead, missing?', ph: 'e.g. alive, missing, imprisoned' },
  'Disposition': { tip: 'How do they feel about the party?', ph: 'e.g. friendly, wary, hostile' },
  'Found at': { tip: 'Where can they usually be found?', ph: 'e.g. the Salt & Rope tavern' },
  'location:Kind': { tip: 'What sort of place is it?', ph: 'e.g. port city, ruin, tavern' },
  'item:Kind': { tip: 'What sort of item is it?', ph: 'e.g. longsword, wondrous item' },
  'Region': { tip: 'What larger area is it part of?', ph: 'e.g. the northern coast' },
  'Population': { tip: 'How many people live here?', ph: 'e.g. ~2,400' },
  'Goal': { tip: 'What does it want?', ph: 'e.g. control the harbor trade' },
  'Leader': { tip: 'Who runs it?', ph: 'e.g. Guildmaster Vex' },
  'Reach': { tip: 'How far does its influence go?', ph: 'e.g. one city, the whole coast' },
  'Owner': { tip: 'Who has it now?', ph: 'e.g. the party, a rival' },
  'Rarity': { tip: 'How hard is it to find?', ph: 'e.g. rare, one of a kind' },
  'Outcome': { tip: 'What changed because of it?', ph: 'e.g. the old king fell' },
  'Habitat': { tip: 'Where does it live?', ph: 'e.g. coastal caves' },
  'Threat': { tip: 'How dangerous is it?', ph: 'e.g. CR 3, deadly in packs' },
  'Played on': { tip: 'When did you play this session?', ph: 'e.g. 2026-07-12' },
  'Players': { tip: 'Who was at the table?', ph: 'e.g. Ana, Raj, Theo' },
  'quest:Status': { tip: 'Where does it stand? Quests that are not done or failed show under Open threads on the dashboard and the DM Screen.' },
  'Given by': { tip: 'Who asked for it?', ph: 'e.g. Dockmaster Hobb Merrin' },
  'Where': { tip: 'Where does it lead?', ph: 'e.g. the drowned quarter' },
  'Reward': { tip: 'What is in it for them?', ph: 'e.g. 200 gp and a favor' },
};
// Facts that are usually one of a few words get them as choices.
const FIELD_CHOICES = { 'quest:Status': QUEST_STATUSES };
// Facts whose value is usually another entry.
const NAMING_FACTS = new Set(['Given by', 'Where', 'Found at', 'Region', 'Leader', 'Owner']);
// Sections that are lists of things to do: their empty block offers boxes to tick.
const LIST_SECTIONS = /^(steps|next steps|loose threads|open threads|to[- ]?do|checklist|prep)$/i;
const fieldHint = (type, key) => FIELD_HINTS[`${type}:${key}`] || FIELD_HINTS[key] || null;

// What to call a block in the "deleted" toast, so the Undo button says what it
// would bring back.
const BLOCK_NOUN = {
  text: 'Block', heading: 'Heading', quote: 'Quote',
  statblock: '⚔ Statblock', encounter: '💀 Encounter', sheet: '🎭 Character sheet', table: '🎲 Random table',
};

export function render(container, id) {
  const e = getEntity(id);
  if (!e) {
    container.append(el('div', { class: 'page' }, el('div', { class: 'notice warn' }, 'No entry with this id exists.')));
    return;
  }
  const readOnly = !state.gm;
  if (readOnly && e.gmOnly) {
    container.append(el('div', { class: 'page' },
      el('div', { class: 'notice warn' }, '🔒 This entire entry is GM-only. In player preview it does not exist — it is hidden from lists, graph, timeline, search and exports.'),
      el('p', {}, el('a', { href: '#/' }, '← Back'))));
    return;
  }

  const save = () => scheduleSave(e); // batched + visible in the topbar Save indicator
  const t = () => typeOf(e);

  // ---------- single-step undo ----------
  // Deleting a block, a relation or a quick fact is instant and unconfirmed;
  // the safety net is the Undo button on the toast. Only one undo can be
  // pending: the toast helper shows one message at a time, so a newer deletion
  // takes the older button away with it.
  // The two guards matter because that button outlives this render. It must not
  // fire against a page that has been navigated away from or re-rendered (`e`
  // would then be a stale twin of the cached entity and saving it would clobber
  // newer edits), nor after a world switch (it would write this entry into the
  // wrong world).
  let pendingUndo = null;
  function offerUndo(msg, restore) {
    const token = { worldId: state.worldId };
    pendingUndo = token;
    toast(msg, 9000, {
      label: 'Undo',
      onAction: () => {
        if (pendingUndo !== token) return;
        pendingUndo = null;
        if (!blocksWrap.isConnected || state.worldId !== token.worldId) {
          toast('That undo has expired — check ⏳ History on the entry instead.', 4000);
          return;
        }
        restore();
        save();
      },
    });
  }

  // ---------- rename propagation ----------
  let nameAtLoad = e.name;
  // Cross-scale name sync (1.4): a world/region map that links a site to this
  // entry shows the entry's name on its label. Renaming here is authoritative —
  // the parent map's siteEdits follow without asking (the map-side rename box
  // is the place that asks). Idempotent: writes only what actually differs.
  async function syncMapLabels(oldName, newName) {
    if (!newName || oldName === newName) return;
    const entities = [...state.entities.values()].map((src) => src.id === e.id ? e : src);
    const touched = syncLinkedSiteNames(entities, e.id, newName,
      (id) => id === e.id ? e : getEntity(id), oldName);
    // a drilled region map titles itself after this entry — follow along
    // unless the user gave the map its own deliberate title
    if (e.map?.kind === 'region' && (e.map.params?.title || '').trim() === oldName.trim()) {
      e.map.params.title = newName;
      if (!touched.includes(e)) touched.push(e);
    }
    // This view already has `e` in the debounced save queue. Saving it directly
    // would replace the cached object while the older queued reference remains.
    // Keep the active object on that queue; other map entities can save now.
    for (const src of touched) {
      if (src.id === e.id) save();
      else await saveEntity(src);
    }
    if (touched.length) toast(`Updated the label on ${touched.length} linked map${touched.length === 1 ? '' : 's'}.`);
  }
  async function propagateRenameTo(requestedName) {
    const oldName = nameAtLoad.trim(), newName = String(requestedName || '').trim();
    if (!newName) return;
    // Do not put an intermediate queued name back into the input if the user
    // has already typed a newer one. The final queued commit canonicalizes it.
    if (e.name.trim() === newName && e.name !== newName) {
      e.name = newName;
      title.value = newName;
      save();
    }
    if (!oldName || oldName === newName) { nameAtLoad = newName; return; }
    nameAtLoad = newName;
    // Clear older debounced references before any whole-entity rename saves.
    // The active object is substituted below if the flush refreshed the cache.
    await requireSaved();
    // Capture the current entity objects before any direct map save replaces a
    // cached object. A pending debounced save then shares the objects the plan
    // will edit instead of racing a stale reference against the rewrite.
    const entities = [...state.entities.values()].map((src) => src.id === e.id ? e : src);
    const plan = planWikiRenames(oldName, newName, entities);
    await syncMapLabels(oldName, newName);
    if (!plan) return;
    if (!confirm(`“${oldName}” was renamed to “${newName}”.\n\nAlso update ${plan.total} [[link${plan.total === 1 ? '' : 's'}]] in ${plan.entries} other ${plan.entries === 1 ? 'entry' : 'entries'}?`)) return;
    await plan.apply();
    toast(`Updated ${plan.total} link${plan.total === 1 ? '' : 's'} in ${plan.entries} ${plan.entries === 1 ? 'entry' : 'entries'}.`);
  }
  let renameQueue = Promise.resolve();
  function propagateRename(requestedName = e.name) {
    const capturedName = String(requestedName || '');
    renameQueue = renameQueue.then(() => propagateRenameTo(capturedName)).catch((err) => {
      console.error('rename propagation failed', err);
      toast('The name was saved, but some linked labels could not be updated.');
    });
    return renameQueue;
  }

  // ---------- header ----------
  const title = readOnly
    ? el('h1', { class: 'ent-title', style: 'border:none' }, e.name)
    : el('input', {
        class: 'ent-title', value: e.name,
        oninput: (ev) => { e.name = ev.target.value; save(); },
        onchange: (ev) => propagateRename(ev.target.value),
        onblur: (ev) => propagateRename(ev.target.value),
      });
  const titleRow = readOnly ? title : el('div', { class: 'row' }, title,
    el('button', {
      class: 'ghost', title: 'Roll a fitting name for this entry type',
      onclick: async () => {
        e.name = randomName(nameStyleForType(e.type, worldPeriod()));
        title.value = e.name;
        save();
        await propagateRename(e.name);
      },
    }, '🎲'));

  const typeSel = el('select', { onchange: (ev) => { e.type = ev.target.value; save(); rerender(); } },
    Object.entries(types()).map(([key, ty]) => el('option', { value: key, selected: key === e.type }, ty.label)));

  const tagsInput = el('input', {
    value: (e.tags || []).join(', '), placeholder: 'tags, comma separated', style: 'width:200px',
    oninput: (ev) => { e.tags = ev.target.value.split(',').map((s) => s.trim()).filter(Boolean); save(); },
  });

  const gmOnlyBtn = el('button', {
    class: e.gmOnly ? 'gm-only-badge' : 'ghost small',
    title: 'GM-only entries are invisible to players everywhere: lists, graph, timeline, and player exports',
    onclick: async () => {
      // revealing an entry asks which session to log it on (1.9); hiding doesn't
      if (e.gmOnly) { if (await confirmReveal(e, { kind: 'entry' })) rerender(); return; }
      e.gmOnly = true; save(); rerender();
    },
  }, e.gmOnly ? '🔒 GM-only entry' : 'Make GM-only');

  const meta = el('div', { class: 'ent-meta' },
    readOnly
      ? [el('a', {
            class: 'type-badge', href: `#/t/${encodeURIComponent(e.type || '')}`,
            title: `Open the ${t().plural || t().label} page`,
          },
          el('span', { class: 'dot', style: `background:${t().color}` }), t().label),
         (e.tags || []).map((tag) => el('span', { class: 'tag' }, tag))]
      : [el('span', { class: 'dot', style: `background:${t().color}` }), typeSel, tagsInput, gmOnlyBtn,
         el('span', { class: 'spacer' }),
         el('button', {
           class: 'ghost small', title: 'Create a copy of this entry (great for NPC variants)',
           onclick: async () => {
             const copy = await duplicateEntity(e.id);
             if (copy) location.hash = `#/e/${copy.id}`;
           },
         }, 'Duplicate'),
         el('button', {
           class: 'ghost small', title: 'Previous versions of this entry, kept automatically as you edit',
           onclick: showHistory,
         }, '⏳ History'),
         el('button', {
           class: 'ghost danger', onclick: async () => {
              if (!confirm(`Delete “${e.name}”? Links pointing here will show as missing.\n\nYou can restore the entry from Settings → Trash & snapshots.`)) return;
             await deleteEntity(e.id);
             location.hash = '#/';
           },
         }, 'Delete')]);

  // ---------- fields ----------
  // Suggested fields come from the entry's type; the entity only stores
  // values. Hiding a suggested field is per-entry state (e.hiddenFields),
  // otherwise the type would just re-suggest it on the next render.
  const fieldsWrap = el('div', {});
  // A fact reads like one line of text everywhere: links and emphasis work.
  const factText = (val) => { const node = el('div', {}); node.innerHTML = mdInline(val); return node; };
  // Facts that name an entry offer the names there are; any other does once it starts with [[.
  const entryNames = el('datalist', { id: 'entry-names' });
  const offerNames = (input, key) => {
    if (!NAMING_FACTS.has(key) && !input.value.startsWith('[[')) return;
    if (!entryNames.children.length) entryNames.append(...visibleEntities().filter((x) => x.id !== e.id).map((x) => x.name).sort(compareNames).map((n) => el('option', { value: `[[${n}]]` })));
    input.setAttribute('list', 'entry-names');
  };
  function factInput(key, val, hint) {
    const links = el('span', { class: 'fact-links' });
    const showLinks = (value) => links.replaceChildren(...[...String(value).matchAll(WIKILINK)].map((m) => findByName(m[1])).filter(Boolean)
      .map((x) => el('a', { href: `#/e/${encodeURIComponent(x.id)}`, title: `Open ${x.name}`, 'aria-label': `Open ${x.name}` }, '↗')));
    const set = (value) => { (e.fields ??= {})[key] = value; save(); showLinks(value); };
    const input = el('input', { class: 'fval', value: val, placeholder: hint?.ph || '—', 'aria-label': key, onfocus: () => offerNames(input, key), oninput: () => { offerNames(input, key); set(input.value); }, onchange: () => refreshBacklinksSoon() });
    showLinks(val);
    const choices = FIELD_CHOICES[`${e.type}:${key}`], OTHER = '\u0000other';
    const control = !choices ? input : el('select', { class: 'fval', 'aria-label': key, onchange: (ev) => {
      if (ev.target.value !== OTHER) { set(ev.target.value); return; }
      ev.target.replaceWith(input); input.focus(); input.select();
    } }, [...new Set(['', ...choices, val])].map((c) => el('option', { value: c, selected: c === val }, c || '—')), el('option', { value: OTHER }, 'Something else…'));
    return el('div', { class: 'fval-row' }, control, links);
  }
  function refreshFields() {
    fieldsWrap.innerHTML = '';
    const suggested = t().fields || [];
    const hidden = new Set(e.hiddenFields || []);
    const keys = [...new Set([...suggested, ...Object.keys(e.fields || {})])]
      .filter((key) => !hidden.has(key) || (e.fields?.[key] ?? '') !== '');
    if (!keys.length && readOnly) return;
    const grid = el('div', { class: 'fields-grid' });
    for (const key of keys) {
      const val = e.fields?.[key] ?? '';
      if (readOnly && !val) continue;
      const hint = fieldHint(e.type, key);
      grid.append(
        el('div', { class: 'fkey' }, key, hint && !readOnly ? helpTip(hint.tip) : null),
        readOnly ? factText(val) : factInput(key, val, hint),
        readOnly ? el('span') : el('button', {
          class: 'ghost small',
          title: suggested.includes(key) ? 'Hide this field on this entry (restore below)' : 'Remove field',
          onclick: () => {
            // Restore exactly this one field at its original position — never a
            // whole-object snapshot. The undo window is long enough to edit
            // another field in, and swapping the snapshot back would silently
            // discard that edit and then persist the loss.
            const wasSuggested = suggested.includes(key);
            const prevValue = e.fields?.[key];
            const prevIndex = Object.keys(e.fields || {}).indexOf(key);
            const addedHidden = wasSuggested && !hidden.has(key);
            if (e.fields) delete e.fields[key];
            if (addedHidden) (e.hiddenFields ??= []).push(key);
            save(); refreshFields();
            offerUndo(wasSuggested ? `“${key}” hidden.` : `“${key}” removed.`, () => {
              // rebuild so the key lands back at its old display index while
              // every other field keeps whatever it holds right now
              const rest = Object.entries(e.fields || {}).filter(([k]) => k !== key);
              const at = prevIndex < 0 ? rest.length : Math.min(prevIndex, rest.length);
              rest.splice(at, 0, [key, prevValue]);
              e.fields = Object.fromEntries(rest);
              if (addedHidden && Array.isArray(e.hiddenFields)) {
                e.hiddenFields = e.hiddenFields.filter((k) => k !== key);
              }
              refreshFields();
            });
          },
        }, '✕'));
    }
    fieldsWrap.append(grid);
    if (!readOnly) {
      fieldsWrap.append(entryNames);
      const shown = new Set(keys);
      const hiddenSuggested = suggested.filter((k) => hidden.has(k) && !shown.has(k));
      if (hiddenSuggested.length) {
        fieldsWrap.append(el('div', { class: 'hidden-fields' },
          el('span', {}, 'Hidden:'),
          hiddenSuggested.map((k) => el('button', {
            class: 'ghost', title: `Show “${k}” on this entry again`,
            onclick: () => {
              e.hiddenFields = (e.hiddenFields || []).filter((h) => h !== k);
              save(); refreshFields();
            },
          }, `${k} ↺`))));
      }
      fieldsWrap.append(el('div', { style: 'margin-top:8px' },
        el('button', {
          class: 'ghost small',
          onclick: () => {
            const key = prompt('Field name (e.g. “Motto”, “Population”)');
            if (!key?.trim()) return;
            const k = key.trim();
            if (e.hiddenFields?.includes(k)) e.hiddenFields = e.hiddenFields.filter((h) => h !== k);
            (e.fields ??= {})[k] = '';
            save(); refreshFields();
          },
        }, '+ Add field')));
    }
  }
  refreshFields();

  // ---------- version history ----------
  async function showHistory() {
    let items;
    try {
      await requireSaved(); // pending edits must be on disk before we list/restore
      items = await api.entityHistory(e.id);
    } catch (err) { toast('Could not load history: ' + err.message); return; }
    const overlay = el('div', { class: 'overlay', onclick: (ev) => { if (ev.target === overlay) overlay.remove(); } });
    const list = el('div', {});
    if (!items.length) {
      list.append(el('div', { class: 'muted small' },
        'No previous versions yet. MundusMaker keeps one automatically when you come back and edit an entry (at most one every few minutes), up to the last 10.'));
    }
    for (const it of items) {
      const when = it.updated ? new Date(it.updated).toLocaleString() : it.stamp;
      list.append(el('div', { class: 'hist-row' },
        el('span', {}, when),
        el('span', { class: 'muted small' },
          `${it.name ?? '?'} · ${it.blocks ?? 0} block${it.blocks === 1 ? '' : 's'}`),
        el('span', { class: 'spacer' }),
        el('button', {
          class: 'ghost small',
          onclick: async () => {
            if (!confirm(`Restore the version from ${when}?\n\nThe current version is saved to history first, so nothing is lost.`)) return;
            try {
              await requireSaved();
              const res = await api.restoreEntityVersion(e.id, it.stamp);
              replaceEntity(res.entity);
              overlay.remove();
              rerender();
              toast('Version restored — the previous state is in history');
            } catch (err) { toast('Restore failed: ' + err.message); }
          },
        }, 'Restore')));
    }
    overlay.append(el('div', { class: 'dialog' },
      el('h3', {}, `⏳ History — ${e.name}`),
      list,
      el('div', { class: 'row', style: 'margin-top:12px' },
        el('span', { class: 'muted small' }, 'Daily whole-world snapshots also live in data/.snapshots.'),
        el('span', { class: 'spacer' }),
        el('button', { onclick: () => overlay.remove() }, 'Close'))));
    document.body.append(overlay);
  }

  // ---------- timeline date ----------
  // Dates are shaped { year?, month?, day?, special?, endYear?, recurs? } and
  // every field is optional. `month` is a POSITION in world.calendar.months (its
  // meaning is unchanged from 0.8); `special` names an intercalary day instead
  // and the two are mutually exclusive; `recurs: 'annual'` means the event comes
  // round every year and therefore has NO year at all.
  const dateWrap = el('div', {});
  const calOf = () => state.world?.calendar;
  const eraOf = () => state.world?.era || '';
  // Remembered across a recurring toggle so unticking the box restores the year
  // the entry had rather than inventing one.
  let lastYear = Number.isFinite(e.date?.year) ? e.date.year : null;

  /**
   * A believable in-world year for a brand new date. Never the real-world year
   * in a homebrew setting: seeding 2026 there was the old behaviour. Only a
   * world set in the modern day starts from it.
   */
  const defaultYear = () => likelyYear(calOf(), [...state.entities.values()].map((x) => x.date), worldPeriod());

  /** With the weekday, in a world that has them. */
  const longDate = (d) => [weekdayName(d, calOf()), formatDate(d, calOf(), eraOf())].filter(Boolean).join(', ');

  function refreshDate() {
    dateWrap.innerHTML = '';
    const cal = calOf(), era = eraOf();
    if (readOnly) {
      // Was `e.date?.year != null`, which silently hid recurring dates (they have
      // no year by design). The formatted string is the honest test.
      const shown = longDate(e.date);
      if (shown) dateWrap.append(el('div', { class: 'small muted' }, `📅 ${shown}`));
      return;
    }
    if (!e.date) {
      dateWrap.append(el('button', {
        class: 'ghost small',
        title: 'Put this entry on the timeline with an in-world date',
        onclick: () => { e.date = { year: defaultYear() }; lastYear = e.date.year; save(); refreshDate(); },
      }, '+ Add to timeline'));
      return;
    }

    const d = e.date;
    const recurs = isRecurring(d);
    const slots = slotsOf(cal);
    // the year decides how long a leap month is; "every year" gets the longest
    const slotOf = () => {
      const slot = slotsOf(cal, d.year).find((s) => (d.special ? s.kind === 'special' && s.id === d.special : !!d.month && s.kind === 'month' && s.month === d.month));
      return slot ? { ...slot, days: isRecurring(d) ? slot.most : slot.days } : null;
    };

    const readout = el('span', { class: 'cal-preview' });
    const hint = el('div', { class: 'small muted date-hint' });

    function refreshReadout() {
      const main = longDate(d);
      const tail = !isRecurring(d) && d.endYear ? ` – ${formatYear(d.endYear, cal, era)}` : '';
      readout.textContent = main ? main + tail : '—';
    }

    /**
     * Soft warnings only. NO CLAMP: a day past the end of its month is kept and
     * shown exactly as written — month lengths are declared long after dates are.
     */
    function refreshHint() {
      hint.textContent = '';
      if (!recurs && !Number.isFinite(d.year)) {
        hint.textContent = 'Give it a year, or tick “Repeats every year” — until then it stays off the timeline.';
        return;
      }
      const slot = slotOf();
      if (slot && Number.isFinite(d.day) && d.day > slot.days) {
        hint.textContent = `${slot.name || 'This month'} is ${slot.days} day${slot.days === 1 ? '' : 's'} long. The date is kept exactly as written.`;
      }
    }

    // min/step/max are set BEFORE value — a number input snaps to the default
    // step otherwise (same gotcha as the range inputs in the map editor).
    const yearInput = el('input', {
      type: 'number', step: 1, value: Number.isFinite(d.year) ? d.year : '',
      placeholder: 'year', style: 'width:84px',
      title: 'The year, counted from the start of the world. Ages only change how it prints — they never restart the numbering.',
      oninput: (ev) => {
        const raw = ev.target.value.trim();
        const v = Math.round(Number(raw));
        if (raw === '' || !Number.isFinite(v)) delete d.year;
        else { d.year = v; lastYear = v; }
        save(); refreshReadout(); refreshHint();
      },
    });

    function slotSelect() {
      const sel = el('select', {
        style: 'max-width:190px',
        title: 'Which month — or which day that belongs to no month',
        // rebuilds the whole row: the day bound depends on the slot
        onchange: (ev) => {
          const v = ev.target.value;
          if (!v) { delete d.month; delete d.special; }
          else if (v.startsWith('m:')) { d.month = Number(v.slice(2)); delete d.special; }
          else { d.special = v.slice(2); delete d.month; }
          save(); refreshDate();
        },
      }, el('option', { value: '' }, '— no month —'),
        slots.map((s) => (s.kind === 'month'
          ? el('option', { value: `m:${s.month}` }, s.name || `Month ${s.month}`)
          : el('option', { value: `s:${s.id}` }, `${s.name || s.id} (special day)`))));
      const want = d.special ? `s:${d.special}` : (d.month ? `m:${d.month}` : '');
      // A month or special day the calendar no longer declares keeps its own
      // option instead of being silently reset to "none" — no clamp, ever.
      if (want && ![...sel.options].some((o) => o.value === want)) {
        sel.append(el('option', { value: want },
          d.special ? `${d.special} (not in the calendar)` : `Month ${d.month}`));
      }
      sel.value = want;
      return sel;
    }

    /**
     * The 0.8 control, kept for a world that has not named its months yet.
     * Without it the select would offer nothing but "— no month —" and those
     * GMs would silently lose the ability to date anything by month at all.
     */
    function monthNumber() {
      return el('input', {
        type: 'number', min: 1, step: 1, value: d.month ?? '', placeholder: 'month', style: 'width:70px',
        title: 'Month number. Name your months on the Calendar page and this becomes a list.',
        oninput: (ev) => {
          const raw = ev.target.value.trim();
          const v = Math.round(Number(raw));
          if (raw === '' || !Number.isFinite(v) || v < 1) delete d.month; else d.month = v;
          delete d.special;
          save(); refreshReadout(); refreshHint();
        },
      });
    }
    const monthCtl = slots.length ? slotSelect() : monthNumber();

    const slotNow = slotOf();
    const dayInput = el('input', {
      type: 'number', min: 1, ...(slotNow ? { max: slotNow.days } : {}), step: 1,
      value: Number.isFinite(d.day) ? d.day : '', placeholder: 'day', style: 'width:64px',
      title: slotNow ? `Day of ${slotNow.name || 'the month'} (${slotNow.days} long)` : 'Day of the month',
      oninput: (ev) => {
        const raw = ev.target.value.trim();
        const v = Math.round(Number(raw));
        if (raw === '' || !Number.isFinite(v) || v < 1) delete d.day; else d.day = v;
        save(); refreshReadout(); refreshHint();
      },
    });

    const endInput = el('input', {
      type: 'number', step: 1, value: Number.isFinite(d.endYear) ? d.endYear : '',
      placeholder: '–', style: 'width:84px',
      title: 'For something that lasted — a war, a reign. Leave empty for a single date.',
      oninput: (ev) => {
        const raw = ev.target.value.trim();
        const v = Math.round(Number(raw));
        if (raw === '' || !Number.isFinite(v)) delete d.endYear; else d.endYear = v;
        save(); refreshReadout();
      },
    });

    const recurBox = el('input', {
      type: 'checkbox', checked: recurs,
      onchange: (ev) => {
        if (ev.target.checked) {
          if (Number.isFinite(d.year)) lastYear = d.year;
          d.recurs = 'annual';
          delete d.year;      // a recurring date has no year, by definition
          delete d.endYear;   // ...so it cannot span years either
        } else {
          delete d.recurs;
          d.year = Number.isFinite(lastYear) ? lastYear : defaultYear();
        }
        save(); refreshDate();
      },
    });

    refreshReadout();
    refreshHint();

    dateWrap.append(el('div', { class: 'row small date-edit' },
      el('span', { class: 'muted' }, recurs ? '📅' : '📅 Year'),
      recurs ? null : yearInput,
      monthCtl,
      dayInput,
      recurs ? null : el('span', { class: 'muted' }, 'until year'),
      recurs ? null : endInput,
      el('label', { class: 'row small', style: 'gap:5px;cursor:pointer;white-space:nowrap' },
        recurBox, 'Repeats every year'),
      helpTip('For holidays, festivals and anniversaries. A repeating date has no year — it just says “14 Harvestmoon, every year” — so it gets its own section on the Timeline instead of a spot in history.'),
      readout,
      el('button', {
        class: 'ghost small',
        onclick: () => { e.date = null; save(); refreshDate(); },
      }, 'Remove from timeline')),
      hint);
  }
  refreshDate();

  // ---------- portrait ----------
  const portrait = el('div', { class: 'portrait-box' });
  function refreshPortrait() {
    portrait.innerHTML = '';
    if (e.image) {
      portrait.append(el('img', { src: api.assetUrl(state.worldId, e.image), alt: e.name }));
      if (!readOnly) {
        portrait.append(el('div', { class: 'portrait-actions' },
          el('button', { class: 'ghost small', onclick: pickImage }, 'Change'),
          el('button', { class: 'ghost small danger', onclick: () => { e.image = null; save(); refreshPortrait(); } }, 'Remove')));
      }
    } else if (!readOnly) {
      portrait.append(el('button', { class: 'ghost small', title: 'Attach a portrait or illustration — shown here and in PDF exports', onclick: pickImage }, '+ 🖼 Image'));
    }
  }
  function pickImage() {
    const input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' });
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) { toast('Image too large (max 8 MB)'); return; }
      try {
        const b64 = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result).split(',')[1]);
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        const res = await api.uploadAsset(`${e.id}-${file.name}`, b64);
        e.image = res.file;
        save();
        refreshPortrait();
        toast('Image attached');
      } catch (err) {
        toast('Upload failed: ' + err.message);
      }
    });
    input.click();
  }
  refreshPortrait();

  // ---------- blocks ----------
  // `editable` gates every "this is clickable" style: in player preview nothing
  // here responds to a click, so it must not hover like it does.
  const blocksWrap = el('div', { class: readOnly ? 'blocks' : 'blocks editable' });

  // An empty block used to say "Click to write…" and nothing more, which is
  // useless in a fresh scaffold where five of them are stacked up. Naming the
  // section the block sits under turns each blank into an actual instruction.
  const sectionOf = (idx) => e.blocks.slice(0, idx).findLast((b) => b.kind === 'heading');
  function emptyPrompt(idx) {
    const section = sectionOf(idx), h = section?.text?.trim();
    if (h && LIST_SECTIONS.test(h)) return `${h}, one to a line, with a box to tick…`;
    return section ? (h ? (/^the /i.test(h) ? `Write t${h.slice(1)}…` : `Write the ${h} section…`) : 'Write here…') : `Write about ${e.name?.trim() || 'this entry'}…`;
  }

  function blockContentHtml(b, idx) {
    if (b.kind === 'statblock') return statblockHtml(b.stat, e.name);
    if (b.kind === 'encounter') {
      return encounterHtml(b.enc, (id) => { const m = getEntity(id); return m && (state.gm || !m.gmOnly) ? m : null; }, { gm: !readOnly });
    }
    if (b.kind === 'sheet') {
      const sys = SHEET_SYSTEMS[b.system];
      if (sys && sheetLayout(b.system) === 'familiar' && fitsFamiliar(b.system, b.data)) {
        // CoC lists every skill with its base; that needs the catalog, which
        // loads once and then re-renders the blocks
        const catalog = b.system === 'coc7' ? sys.loadedData?.() : null;
        if (b.system === 'coc7' && !catalog) sys.loadData().then(() => refreshBlocks()).catch(() => {});
        return familiarHtml(b.system, catalog ? withSkillBases(b.data || {}, catalog) : b.data, { name: e.name });
      }
      return sys ? sys.html(b.data, { gm: state.gm })
        : `<div class="notice warn">Unknown sheet system “${esc(b.system || '?')}” — from a newer MundusMaker?</div>`;
    }
    if (b.kind === 'table') return randomTableHtml(b.table, { inline: mdInline });
    // Placeholders are editor furniture. Empty text blocks never reach player
    // preview (refreshBlocks filters them out), but an *empty heading* over a
    // written section does — it must stay invisible there, exactly as before.
    const ph = (text) => (readOnly ? '' : `<span class="ph">${esc(text)}</span>`);
    const written = !!b.text?.trim();
    if (b.kind === 'heading') return `<h3>${written ? mdHeading(b.text) : ph('Section heading…')}</h3>`;
    const body = written ? mdToHtml(b.text, { tick: !readOnly }) : '';
    if (b.kind === 'quote') return `<blockquote>${body ? body.replace(/^<p>|<\/p>$/g, '') : ph('Something said, sung or carved…')}</blockquote>`;
    return body || `<p>${ph(emptyPrompt(idx))}</p>`;
  }

  // `editing` is what makes the mode change visible (accent ring + the toolbar
  // stops hiding). It is never removed by hand: every way out of an editor goes
  // through refreshBlocks(), which rebuilds the node without the class.
  function openEditor(b, blockNode, place = null) {
    if (blockNode.classList.contains('editing')) {
      blockNode.querySelector('textarea, input, select')?.focus();
      return; // already open — re-opening would throw away the caret position
    }
    blockNode.classList.add('editing');
    if (b.kind === 'statblock') editStatblock(b, blockNode);
    else if (b.kind === 'encounter') editEncounter(b, blockNode);
    else if (b.kind === 'sheet') editSheet(b, blockNode);
    else if (b.kind === 'table') editRandomTable(b, blockNode);
    else editBlock(b, blockNode, place);
  }

  // Where a tap on a rendered text block belongs in its source (markdown.js
  // sourceCaret), so the editor opens at the tapped word instead of the end.
  function tapPlace(content, ev, b) {
    if (['statblock', 'encounter', 'sheet', 'table'].includes(b.kind) || !b.text) return null;
    const hit = document.caretPositionFromPoint?.(ev.clientX, ev.clientY);
    const range = hit ? null : document.caretRangeFromPoint?.(ev.clientX, ev.clientY);
    const node = hit ? hit.offsetNode : range?.startContainer;
    const offset = hit ? hit.offset : range?.startOffset;
    if (!node || !content.contains(node)) return null;
    // the shown text before the caret, with a line break wherever a line ends
    let before = '', done = false;
    const walk = (n) => {
      if (done) return;
      if (n.nodeType === Node.TEXT_NODE) {
        before += n === node ? n.data.slice(0, offset) : n.data;
        done = n === node;
        return;
      }
      if (n.nodeName === 'BR' || (/^(P|LI|UL|OL|TABLE|TR|TD|TH|BLOCKQUOTE|H3)$/.test(n.nodeName) && before && !before.endsWith('\n'))) before += '\n';
      n.childNodes.forEach((child, i) => { if (n === node && i === offset) done = true; walk(child); });
      if (n === node) done = true;
    };
    walk(content);
    return { at: sourceCaret(b.text, before.replace(/\s/g, '').length, !before.trim() || /\s$/.test(before), b.kind === 'heading'), y: ev.clientY };
  }

  // Scroll so the caret's line sits at viewport height y. Where the caret is
  // inside the box is measured on a hidden copy laid out like the textarea.
  function keepCaretAt(ta, at, y) {
    const cs = getComputedStyle(ta);
    const copy = document.createElement('div');
    for (const prop of ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'tabSize', 'textIndent']) copy.style[prop] = cs[prop];
    Object.assign(copy.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', borderStyle: 'solid', whiteSpace: 'pre-wrap', overflowWrap: 'break-word' });
    copy.textContent = ta.value.slice(0, at);
    const mark = copy.appendChild(document.createElement('span'));
    mark.textContent = '\u200b';
    document.body.append(copy);
    const line = mark.getBoundingClientRect().top - copy.getBoundingClientRect().top + mark.offsetHeight / 2;
    copy.remove();
    let scroller = ta.parentElement;
    while (scroller && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) scroller = scroller.parentElement;
    (scroller || document.scrollingElement).scrollTop += ta.getBoundingClientRect().top + line - y;
  }

  // --- weighted random-table editor ---
  function editRandomTable(b, blockNode) {
    const table = (b.table ??= defaultRandomTable());
    table.rows = tableRows(table);
    const form = el('div', { class: 'sb-form rt-editor' });
    const rowsWrap = el('div', {});

    function refreshRows() {
      rowsWrap.innerHTML = '';
      table.rows.forEach((row, i) => {
        rowsWrap.append(el('div', { class: 'entry-row rt-edit-row' },
          el('input', {
            type: 'number', min: 0, step: 1, value: row.weight,
            title: 'Relative weight (0 disables this row)', style: 'width:76px',
            oninput: (ev) => { row.weight = Math.max(0, Number(ev.target.value) || 0); save(); },
          }),
          el('input', {
            value: row.text, placeholder: 'Result…', style: 'flex:1',
            oninput: (ev) => { row.text = ev.target.value; save(); },
          }),
          el('button', {
            type: 'button', class: 'ghost', title: 'Remove row',
            onclick: () => { table.rows.splice(i, 1); save(); refreshRows(); },
          }, '✕')));
      });
    }
    refreshRows();
    const title = el('input', {
      value: table.title || '', placeholder: 'Random encounter, Tavern rumor…',
      oninput: (ev) => { table.title = ev.target.value; save(); },
    });
    const pasted = el('textarea', { rows: 6, 'aria-label': 'Rows to add, one per line', placeholder: 'One result per line. Numbers become weights:\n1-3  2d4 giant rats\n4-5  A locked door\n6  {Treasure}' });
    const pasteBox = el('div', { class: 'rt-paste', hidden: true }, pasted, el('div', { class: 'row' },
      el('button', { type: 'button', class: 'small', onclick: () => {
        const found = parseTableText(pasted.value);
        if (!found.rows.length) return;
        table.rows = [...table.rows.filter((r) => String(r.text).trim()), ...found.rows];
        if (found.title && (!table.title?.trim() || table.title === 'Random table')) table.title = title.value = found.title;
        pasted.value = ''; pasteBox.hidden = true;
        save(); refreshRows();
        toast(`${found.rows.length} ${found.rows.length === 1 ? 'row' : 'rows'} added`);
      } }, 'Add these rows')));
    form.append(
      el('label', { class: 'field-row' }, el('span', {}, 'Table title'), title),
      el('div', { class: 'muted small', style: 'margin:8px 0 5px' },
        'Weight is relative: a row weighted 3 is three times as likely as one weighted 1. Weight 0 keeps a row without rolling it. '
        + 'Dice in a result are rolled for you (“2d6 wolves”), {Another table} rolls that table too, and [[links]] work.'),
      rowsWrap, pasteBox,
      el('div', { class: 'row', style: 'margin-top:8px' },
        el('button', {
          type: 'button', class: 'ghost small',
          onclick: () => { table.rows.push({ weight: 1, text: '' }); save(); refreshRows(); },
        }, '+ Add row'),
        el('button', { type: 'button', class: 'ghost small', onclick: () => { pasteBox.hidden = !pasteBox.hidden; if (!pasteBox.hidden) pasteBox.querySelector('textarea').focus(); } }, 'Paste a list…'),
        el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'primary', onclick: () => { save(); refreshBlocks(); } }, 'Done')));
    const content = blockNode.querySelector('.block-content');
    content.replaceWith(el('div', { class: 'block-content' }, form));
  }

  // --- character-sheet editor (form comes from the system module) ---
  function editSheet(b, blockNode) {
    const sys = SHEET_SYSTEMS[b.system];
    const form = el('div', { class: 'sb-form' });
    if (!sys) {
      form.append(el('div', { class: 'notice warn' }, `No “${b.system || '?'}” system in this build — the data is intact, not editable here.`));
    } else {
      form.append(sys.editor(b, save));
    }
    form.append(el('div', { class: 'row', style: 'margin-top:10px' },
      el('button', { class: 'primary', onclick: () => { save(); refreshBlocks(); } }, 'Done'),
      el('span', { class: 'muted small' }, 'Changes save automatically. Dots and boxes are edited on the sheet itself.')));
    // the CoC "recompute derived" button rebuilds its numbers and asks to reopen
    form.addEventListener('sheet-reopen', () => { refreshBlocks(); });
    const content = blockNode.querySelector('.block-content');
    content.replaceWith(el('div', { class: 'block-content' }, form));
  }

  // --- encounter editor ---
  function editEncounter(b, blockNode) {
    blockNode.querySelector('.block-content').replaceWith(el('div', { class: 'block-content' },
      encounterEditor(b, { save, done: () => refreshBlocks() })));
  }

  // --- plain text editor with [[ autocomplete ---
  // `place` is where a tap on the block landed ({ at, y }, from tapPlace): the
  // caret goes there, and its line stays under the finger.
  function editBlock(b, blockNode, place = null) {
    const ta = el('textarea', { spellcheck: 'false' });
    // a section of steps or loose threads starts with its first box ready
    const starter = !b.text?.trim() && b.kind === 'text' && LIST_SECTIONS.test(sectionOf(e.blocks.indexOf(b))?.text?.trim() || '') ? '- [ ] ' : '';
    ta.value = b.text || starter;
    const content = blockNode.querySelector('.block-content');
    const holder = el('div', { class: 'block-content' }, ta);
    content.replaceWith(holder);
    // Measuring means collapsing the box for a moment, which shortens the page;
    // the browser then clamps or re-anchors every scroll position above it. On
    // a phone with the keyboard up (a few hundred pixels of page) that threw
    // the text out of sight at each new line, so the positions are put back.
    const grow = () => {
      const kept = [];
      for (let n = ta.parentElement; n; n = n.parentElement) if (n.scrollTop) kept.push([n, n.scrollTop]);
      ta.style.height = 'auto';
      ta.style.height = Math.max(60, ta.scrollHeight + 4) + 'px';
      for (const [n, top] of kept) n.scrollTop = top;
    };
    grow();
    const at = place ? place.at : ta.value.length;
    ta.focus({ preventScroll: !!place });
    ta.setSelectionRange(at, at);
    if (place) keepCaretAt(ta, at, place.y);

    // One way out, shared by blur, Esc, Done and the Help link. Guarded: Done
    // closes on pointerdown (see below) and some browsers also fire blur when
    // the focused textarea is torn out of the DOM, so commit can be reached
    // twice for a single close.
    // `holding` keeps it open while the file dialog has the focus.
    let closed = false, holding = false;
    const commit = () => {
      if (closed || holding) return;
      closed = true;
      b.text = ta.value === starter ? '' : ta.value;
      save();
      refreshBlocks();
      refreshBacklinksSoon();
    };

    // [[wiki-link]] autocomplete
    let ac = null, acItems = [], acIndex = 0, acRange = null;
    const closeAc = () => { ac?.remove(); ac = null; acItems = []; };
    const renderAc = () => {
      ac.innerHTML = '';
      acItems.forEach((c, i) => {
        const item = el('div', { class: `ac-item${i === acIndex ? ' sel' : ''}` },
          el('span', { class: 'dot', style: `background:${typeOf(c).color}` }), c.name);
        item.addEventListener('pointerdown', (ev) => { ev.preventDefault(); pickAc(i); });
        ac.append(item);
      });
      ac.append(el('div', { class: 'ac-hint' }, '↑↓ choose · Enter or Tab to insert · Esc to dismiss'));
    };
    const updateAc = () => {
      const pos = ta.selectionStart;
      const m = ta.value.slice(0, pos).match(/\[\[([^\][\n|]*)$/);
      if (!m) return closeAc();
      const q = m[1].toLowerCase();
      const starts = (x) => x.name.toLowerCase().startsWith(q) ? 0 : 1;
      const cands = visibleEntities()
        .filter((x) => x.id !== e.id && x.name.toLowerCase().includes(q))
        .sort((a, b) => starts(a) - starts(b) || compareNames(a.name, b.name))
        .slice(0, 8);
      if (!cands.length) return closeAc();
      acItems = cands;
      acIndex = Math.min(acIndex, cands.length - 1);
      acRange = { start: pos - m[1].length, end: pos };
      if (!ac) { ac = el('div', { class: 'wl-autocomplete' }); holder.insertBefore(ac, hint); }
      renderAc();
    };
    const pickAc = (i) => {
      const c = acItems[i];
      if (!c) return;
      const after = ta.value.slice(acRange.end);
      const alreadyClosed = after.startsWith(']]');
      ta.value = ta.value.slice(0, acRange.start) + c.name + (alreadyClosed ? '' : ']]') + after;
      const newPos = acRange.start + c.name.length + 2;
      ta.setSelectionRange(newPos, newPos);
      b.text = ta.value;
      save();
      closeAc();
      grow();
      ta.focus();
    };

    // ---- markup helpers behind the hint row ----
    const applyEdit = (fn) => {
      fn(ta.selectionStart, ta.selectionEnd);
      b.text = ta.value; // same save-on-input contract as typing
      save();
      grow();
      closeAc(); // the query under the caret has moved; a stale list would lie
      ta.focus();
    };
    const wrapSel = (before, after) => applyEdit((start, end) => {
      const sel = ta.value.slice(start, end);
      ta.value = ta.value.slice(0, start) + before + sel + after + ta.value.slice(end);
      ta.setSelectionRange(start + before.length, start + before.length + sel.length);
    });
    const insertText = (s) => applyEdit((start, end) => {
      ta.value = ta.value.slice(0, start) + s + ta.value.slice(end);
      ta.setSelectionRange(start + s.length, start + s.length);
    });
    const prefixLines = (mark) => applyEdit((start, end) => {
      const from = ta.value.lastIndexOf('\n', start - 1) + 1; // -1 → 0, i.e. first line
      const nl = ta.value.indexOf('\n', end);
      const to = nl === -1 ? ta.value.length : nl;
      const body = ta.value.slice(from, to).split('\n').map((l) => mark + l).join('\n');
      ta.value = ta.value.slice(0, from) + body + ta.value.slice(to);
      ta.setSelectionRange(from, from + body.length);
    });

    // ---- pictures in the text ----
    // Stored with the world like a portrait; the text only names the file.
    async function addPicture(file) {
      if (!file) return;
      const world = state.worldId;
      try {
        const pic = await uploadPicture(file, e.id);
        if (state.worldId !== world) return;
        const alt = file.name.replace(/\.[^.]*$/, '').replace(/[\][()_*`-]+/g, ' ').replace(/\s+/g, ' ').trim();
        const mark = `![${/^(image|picture)?$/i.test(alt) ? 'picture' : alt}](${pic.url})`;
        if (closed) { b.text = `${b.text ? `${b.text.trimEnd()}\n` : ''}${mark}`; save(); refreshBlocks(); } // Done was pressed meanwhile
        else {
          // a picture gets a line of its own, except inside a table row
          const before = ta.value.slice(0, ta.selectionStart), after = ta.value.slice(ta.selectionEnd), row = /(^|\n)\|[^\n]*$/.test(before);
          insertText(`${row || !before || before.endsWith('\n') ? '' : '\n'}${mark}${row || !after || after.startsWith('\n') ? '' : '\n'}`);
        }
        if (pic.shrunk) toast('That picture was very large, so a smaller copy was stored.');
      } catch (err) { toast(err.message || 'The picture could not be stored.', 6000); }
    }
    const pickPicture = async () => {
      holding = true;
      let file;
      try { file = await choosePicture(); } finally { holding = false; }
      if (!closed) ta.focus();
      await addPicture(file);
    };

    // ---- formatting help at the point of editing ----
    // Every chip inserts exactly the markup it shows, so the row is the
    // cheatsheet and the toolbar at once. The full guide stays in Help; resist
    // growing this row.
    // All of these fire on pointerdown with preventDefault: on a plain click
    // the textarea would blur first, commit() would rebuild the block, and the
    // button would be gone before the click ever landed.
    const chip = (label, tip, run) => {
      const btn = el('button', { class: 'fmt-chip', title: tip }, label);
      btn.addEventListener('pointerdown', (ev) => { ev.preventDefault(); run(); });
      return btn;
    };
    // A file dialog only opens from a real click, so this one waits for it and
    // keeps the focus where it is meanwhile.
    const pictureChip = el('button', { class: 'fmt-chip', title: 'Put a picture in the text. You can also paste one or drop it here', onclick: pickPicture }, '🖼 picture');
    pictureChip.addEventListener('mousedown', (ev) => ev.preventDefault());
    const done = el('button', { class: 'fmt-done', title: 'Finish editing (Esc does the same)' }, 'Done');
    done.addEventListener('pointerdown', (ev) => { ev.preventDefault(); commit(); });
    const more = el('a', { class: 'fmt-more', href: '#/help', title: 'The full guide to links, dice and secrets' }, 'More…');
    more.addEventListener('pointerdown', (ev) => { ev.preventDefault(); commit(); location.hash = '#/help'; });

    const hint = el('div', { class: 'edit-hint' },
      chip('[[link]]', 'Link to another entry — an autocomplete opens', () => {
        wrapSel('[[', ']]');
        const p = ta.selectionEnd; // caret just inside ]] so the list can filter
        ta.setSelectionRange(p, p);
        updateAc();
      }),
      chip('**bold**', 'Bold', () => wrapSel('**', '**')),
      chip('*italic*', 'Italic', () => wrapSel('*', '*')),
      chip('- list', 'Bullet list. Enter starts the next item; Enter on an empty item ends the list', () => prefixLines('- ')),
      chip('- [ ] to do', 'A box you can tick on the page, without opening the editor', () => prefixLines('- [ ] ')),
      chip('> quote', 'Quoted line', () => prefixLines('> ')),
      chip('2d6+3', 'Dice written like this become clickable rolls', () => insertText('2d6+3')),
      pictureChip,
      more,
      el('span', { class: 'spacer' }),
      done);
    holder.append(hint);

    ta.addEventListener('input', () => {
      grow();
      b.text = ta.value; // save as you type (debounced) so nothing is ever lost
      save();
      updateAc();
    });
    ta.addEventListener('keydown', (ev) => {
      if (ac) {
        if (ev.key === 'ArrowDown') { ev.preventDefault(); acIndex = (acIndex + 1) % acItems.length; renderAc(); return; }
        if (ev.key === 'ArrowUp') { ev.preventDefault(); acIndex = (acIndex - 1 + acItems.length) % acItems.length; renderAc(); return; }
        if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); pickAc(acIndex); return; }
        if (ev.key === 'Escape') { ev.preventDefault(); closeAc(); return; }
      }
      if (ev.key === 'Escape') ta.blur();
    });
    // Enter in a list starts the next item. execCommand keeps the browser's own
    // undo working and fires the input event that saves.
    ta.addEventListener('beforeinput', (ev) => {
      if (ev.inputType !== 'insertLineBreak' || ta.selectionStart !== ta.selectionEnd || b.kind === 'heading') return;
      const next = nextLine(ta.value, ta.selectionStart);
      if (!next) return;
      ev.preventDefault();
      if (next.drop) ta.setSelectionRange(...next.drop);
      if (!document.execCommand(next.drop ? 'delete' : 'insertText', false, next.insert)) insertText(next.insert || '');
    });
    ta.addEventListener('paste', (ev) => {
      const file = ev.clipboardData && !ev.clipboardData.getData('text/plain') ? pictureIn(ev.clipboardData.files) : null;
      if (file) { ev.preventDefault(); addPicture(file); }
    });
    ta.addEventListener('dragover', (ev) => { if ([...ev.dataTransfer.types].includes('Files')) ev.preventDefault(); });
    ta.addEventListener('drop', (ev) => {
      if (!ev.dataTransfer.files.length) return;
      ev.preventDefault();
      const file = pictureIn(ev.dataTransfer.files);
      if (file) addPicture(file); else toast('Drop a PNG, JPEG, WebP or GIF picture.');
    });
    ta.addEventListener('blur', commit);
  }

  // --- statblock editor ---
  function editStatblock(b, blockNode) {
    const s = (b.stat ??= defaultStat(e.name));
    const form = el('div', { class: 'sb-form' });

    // start from a bundled SRD monster (e.g. base a guard captain on "Veteran")
    const bestiaryWrap = el('div', { style: 'margin-bottom:8px' });
    bestiaryWrap.append(el('button', {
      class: 'ghost small', title: 'Copy stats from the bundled SRD monsters or any imported library pack — your custom name is kept',
      onclick: async (ev) => {
        ev.preventDefault();
        let monsters;
        try { monsters = await loadAllMonsters(); } catch { toast('Bestiary not available'); return; }
        if (!monsters.length) { toast('Bestiary not available'); return; }
        bestiaryWrap.innerHTML = '';
        const results = el('div', { class: 'wl-autocomplete', style: 'max-width:100%' });
        const search = el('input', {
          placeholder: `Search ${monsters.length} monsters…`, style: 'width:100%',
          oninput: () => {
            const q = search.value.trim().toLowerCase();
            results.innerHTML = '';
            if (!q) return;
            for (const mon of monsters.filter((m) => m.name.toLowerCase().includes(q)).slice(0, 9)) {
              const cr = typeof mon.cr === 'object' ? mon.cr?.cr : mon.cr;
              const item = el('div', { class: 'ac-item' },
                el('span', {}, mon.name),
                el('span', { class: 'muted small', style: 'margin-left:auto' }, `CR ${cr ?? '?'}${mon._pack && mon._pack !== 'SRD' ? ` · ${mon._pack}` : ''}`));
              item.addEventListener('pointerdown', (pev) => {
                pev.preventDefault();
                const keepName = s.name?.trim();
                b.stat = monsterToStat(mon);
                if (keepName) b.stat.name = keepName; // it's your NPC, wearing the monster's stats
                save();
                editStatblock(b, blockNode);
                toast(`Loaded ${mon.name} stats`);
              });
              results.append(item);
            }
          },
        });
        bestiaryWrap.append(search, results);
        search.focus();
      },
    }, '📖 From bestiary…'));

    const fr = (label, key, placeholder = '') => el('div', { class: 'fr' },
      el('label', {}, label),
      el('input', {
        value: s[key] ?? '', placeholder,
        oninput: (ev) => { s[key] = ev.target.value; save(); },
      }));

    const abilityRow = el('div', { class: 'sb-abrow' },
      ABILITIES.map((a) => el('div', { class: 'cell' },
        el('label', {}, a),
        el('input', {
          type: 'number', value: s[a] ?? 10,
          oninput: (ev) => { s[a] = Number(ev.target.value) || 0; save(); },
        }))));

    function listEditor(listRef, key, opts) {
      const wrap = el('div', {});
      const rebuild = () => {
        wrap.innerHTML = '';
        wrap.append(el('h4', {}, opts.heading));
        (s[key] ??= []).forEach((row, i) => {
          const nameInput = el('input', {
            value: row[opts.nameKey] ?? '', placeholder: opts.namePh,
            oninput: (ev) => { row[opts.nameKey] = ev.target.value; save(); },
          });
          const textInput = opts.textarea
            ? el('textarea', { oninput: (ev) => { row[opts.textKey] = ev.target.value; save(); } })
            : el('input', {
                value: row[opts.textKey] ?? '', placeholder: opts.textPh, style: 'flex:1;width:auto',
                oninput: (ev) => { row[opts.textKey] = ev.target.value; save(); },
              });
          if (opts.textarea) textInput.value = row[opts.textKey] ?? '';
          wrap.append(el('div', { class: 'entry-row' },
            nameInput, textInput,
            el('button', { class: 'ghost', onclick: () => { s[key].splice(i, 1); save(); rebuild(); } }, '✕')));
        });
        wrap.append(el('button', {
          class: 'ghost small',
          onclick: () => { s[key].push({ [opts.nameKey]: '', [opts.textKey]: '' }); save(); rebuild(); },
        }, opts.addLabel));
      };
      rebuild();
      return wrap;
    }

    form.append(
      bestiaryWrap,
      fr('Name', 'name', e.name),
      fr('Type line', 'meta', 'Medium humanoid, any alignment'),
      fr('Armor Class', 'ac'),
      fr('Hit Points', 'hp'),
      fr('Speed', 'speed'),
      abilityRow,
      listEditor(s, 'vitals', { heading: 'Detail lines (skills, senses, languages, CR…)', nameKey: 'k', textKey: 'v', namePh: 'Label', textPh: 'Value', textarea: false, addLabel: '+ Add line' }),
      listEditor(s, 'traits', { heading: 'Traits', nameKey: 'name', textKey: 'text', namePh: 'Trait name', textarea: true, addLabel: '+ Add trait' }),
      listEditor(s, 'actions', { heading: 'Actions', nameKey: 'name', textKey: 'text', namePh: 'Action name', textarea: true, addLabel: '+ Add action' }),
      el('div', { class: 'row', style: 'margin-top:10px' },
        el('button', { class: 'primary', onclick: () => { save(); refreshBlocks(); } }, 'Done'),
        el('span', { class: 'muted small' }, 'Changes save automatically.')));

    const content = blockNode.querySelector('.block-content');
    content.replaceWith(el('div', { class: 'block-content' }, form));
  }

  // A block-toolbar button. The pointerdown guard is what lets the toolbar be
  // used while a text editor is open in the same block: on a plain click the
  // mousedown would blur the textarea, commit() would rebuild the block, and
  // the button would be gone before the click ever landed. (The old icon-only
  // toolbar had the same defect — it was simply never visible enough to notice.)
  function ctrlBtn(attrs, ...kids) {
    const btn = el('button', attrs, ...kids);
    btn.addEventListener('pointerdown', (ev) => ev.preventDefault());
    return btn;
  }

  // Only the sheet goes into the file (sheets/charfile.js), plus the portrait when it is small.
  async function downloadCharacterFile(entity, block) {
    let portrait = null;
    if (entity.image) {
      try {
        const res = await fetch(api.assetUrl(state.worldId, entity.image));
        const blob = res.ok ? await res.blob() : null;
        if (blob && blob.size <= PORTRAIT_LIMIT && /^image\/(png|jpeg|webp|gif)$/.test(blob.type)) {
          portrait = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
        }
      } catch { /* the sheet still goes out without its portrait */ }
    }
    const file = characterFile(entity, block, { portrait });
    downloadBlob(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }), characterFileName(entity.name));
  }

  function refreshBlocks() {
    blocksWrap.innerHTML = '';
    const keyNoteIds = keyBlockIds(e.map);
    // players never see secrets; empty scaffold blocks — and headings whose
    // whole section is empty — are edit-mode only
    const hasContent = (b) => b.kind === 'statblock' || b.kind === 'encounter' || b.kind === 'sheet' || b.kind === 'table' || b.text?.trim();
    let list = e.blocks;
    if (readOnly) {
      const shown = e.blocks.filter((b) => !b.secret);
      list = shown.filter((b, i) => {
        if (b.kind !== 'heading') return hasContent(b);
        for (let j = i + 1; j < shown.length && shown[j].kind !== 'heading'; j++) {
          if (hasContent(shown[j])) return true;
        }
        return false;
      });
    }
    for (const b of list) {
      const idx = e.blocks.indexOf(b);
      const node = el('div', { class: `block${b.kind === 'sheet' ? ' sheet-block' : ''}${b.secret ? ' secret' : ''}${hasContent(b) ? '' : ' empty'}` });
      if (!readOnly && keyNoteIds.has(b.id)) {
        node.append(el('a', { class: 'mapkey-badge', href: `#/map/${encodeURIComponent(e.id)}`, title: 'This block is a note in the map’s key. Open the map to see where.' }, '🗝 Map key note'));
      }
      if (b.kind === 'sheet' && SHEET_SYSTEMS[b.system]) {
        const format = el('select', { 'aria-label': 'Character PDF paper size' }, el('option', { value: 'a4' }, 'A4'), el('option', { value: 'letter' }, 'US Letter'));
        // a per-browser view choice for each game (1.9), never stored in the world
        const layout = el('select', { 'aria-label': 'Character sheet layout', title: 'Familiar arranges the sheet like the game’s own character sheet, on screen and in the PDF. Each game remembers its own choice.', onchange: () => { writeSetting(`sheetLayout.${b.system}`, layout.value); refreshBlocks(); } },
          el('option', { value: 'standard', selected: sheetLayout(b.system) !== 'familiar' }, 'Standard layout'), el('option', { value: 'familiar', selected: sheetLayout(b.system) === 'familiar' }, 'Familiar layout'));
        const print = async gm => {
          try {
            // through downloadBlob, never jsPDF's save(): the phone app can't follow its blob: link
            const doc = await buildCharacterPdf(e, { gm, blockId: b.id, format: format.value, layout: sheetLayout(b.system) });
            downloadBlob(doc.output('blob'), `${slugify(e.name)}-${gm ? 'gm' : 'player'}-sheet.pdf`);
          }
          catch (err) { toast(err.message); }
        };
        node.append(el('div', { class: 'sheet-actions row' },
          el('span', { class: 'small muted', title: KEY_HINT }, 'Character sheet ', el('span', { 'aria-hidden': 'true' }, '⌨')), el('span', { class: 'spacer' }), FAMILIAR_SYSTEMS.includes(b.system) && fitsFamiliar(b.system, b.data) ? layout : null, format,
          !e.gmOnly && !b.secret ? el('button', { class: 'small', onclick: () => print(false) }, 'Player sheet PDF') : null,
          state.gm ? el('button', { class: 'small', onclick: () => print(true) }, '🔒 GM sheet PDF') : null,
          state.gm || (!e.gmOnly && !b.secret) ? el('button', {
            class: 'small', title: 'Fill your own copy of the publisher’s fillable character sheet with this character',
            onclick: () => import('./officialsheet.js').then((m) => m.openOfficialSheet({ entity: e, block: b })).catch((err) => toast(err.message)),
          }, '📄 Official sheet…') : null,
          state.gm || (!e.gmOnly && !b.secret) ? el('button', {
            class: 'small', title: 'Download this sheet as a character file: for another world, a backup, or an online table such as Elysium',
            onclick: () => downloadCharacterFile(e, b).catch((err) => toast(err.message)),
          }, '⇩ Character file') : null,
          state.gm && b.system === 'dnd2024' ? el('button', { class: 'primary small', onclick: () => {
            if (!state.gm) return; openEditor(b, node); const panel = node.querySelector('[data-advance]'); if (panel) { panel.open = true; panel.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
          } }, 'Level up…') : null));
      }
      if (!readOnly) {
        node.append(el('div', { class: 'bctrl' },
          ctrlBtn({
            class: 'bc-edit', title: 'Edit this block — clicking its text does the same',
            onclick: () => openEditor(b, node),
          }, '✏️ Edit'),
          b.kind === 'statblock' ? ctrlBtn({ title: 'Plays this creature a thousand times against a template party, level by level', onclick: () => openFightTest({ stat: b.stat, name: b.stat?.name || e.name }) }, '🎲 Test it') : null,
          // A named picker, not the old ¶ cycle button: all three styles are
          // visible, the current one is marked, and there is no "click it three
          // more times to get back to text".
          b.kind === 'statblock' || b.kind === 'encounter' || b.kind === 'sheet' || b.kind === 'table' ? null : el('span', { class: 'bc-style' },
            [['text', 'Text'], ['heading', 'Heading'], ['quote', 'Quote']].map(([k, label]) => ctrlBtn({
              class: k === b.kind ? 'sel' : '',
              title: k === b.kind ? `Already a ${label.toLowerCase()} block` : `Turn this into a ${label.toLowerCase()} block`,
              onclick: () => { if (b.kind === k) return; b.kind = k; save(); refreshBlocks(); },
            }, label))),
          ctrlBtn({
            class: b.secret ? 'on' : '',
            title: b.secret
              ? 'Secret: visible only to you (GM). Click to reveal it to players.'
              : 'Lock this block: only you (GM) see it — players and player exports never do.',
            onclick: async () => {
              if (b.secret) {
                b.id ??= uid(); // very old blocks have no id; a logged reveal needs one
                if (await confirmReveal(e, { kind: 'block', ref: b.id })) refreshBlocks();
                return;
              }
              b.secret = true; save(); refreshBlocks();
            },
          }, b.secret ? '🔓 Reveal' : '🔒 Make secret'),
          ctrlBtn({ class: 'bc-icon', title: 'Move up', 'aria-label': 'Move block up', onclick: () => { moveBlock(idx, -1); } }, '↑'),
          ctrlBtn({ class: 'bc-icon', title: 'Move down', 'aria-label': 'Move block down', onclick: () => { moveBlock(idx, +1); } }, '↓'),
          ctrlBtn({
            class: 'bc-del',
            title: 'Delete this block (you can undo)', onclick: () => {
              const removed = e.blocks[idx];
              // A statblock or encounter represents real work and the undo toast
              // is transient (9s, and gone on navigation), so those keep an
              // explicit confirm. Text/heading/quote rely on undo alone.
              const costly = b.kind === 'statblock' || b.kind === 'encounter' || b.kind === 'sheet' || b.kind === 'table';
              if (costly && !confirm(`Delete this ${BLOCK_NOUN[b.kind] || 'block'}? You can undo for a few seconds afterwards.`)) return;
              e.blocks.splice(idx, 1);
              save(); refreshBlocks();
              offerUndo(`${BLOCK_NOUN[b.kind] || 'Block'} deleted.`, () => {
                e.blocks.splice(Math.min(idx, e.blocks.length), 0, removed);
                refreshBlocks();
              });
            },
          }, '✕ Delete')));
      }
      const content = el('div', { class: 'block-content' });
      content.innerHTML = blockContentHtml(b, idx);
      content.addEventListener('click', (ev) => {
          const rollBtn = ev.target.closest('[data-table-roll]');
          if (b.kind === 'table' && rollBtn) {
            ev.preventDefault();
            ev.stopPropagation();
            const picked = rollTable(b.table, { find: tableFinder(visibleEntities(), { gm: state.gm, first: e }) });
            const result = content.querySelector('[data-table-result]');
            if (result) {
              result.classList.remove('muted');
              result.innerHTML = tableResultHtml(picked, mdInline);
            }
            return;
          }
          if (readOnly) return;
          if (ev.target.closest('[data-test-encounter]')) { openFightTest({ enc: b.enc }); return; }
          if (ev.target.closest('[data-run-encounter]')) { b.id ??= uid(); wantEncounter(e.id, b.id); }
          if (ev.target.closest('a')) return; // let links navigate
          const ticked = tickBox(b.text, ev.target);
          if (ticked != null) { b.text = ticked; save(); return; }
          if (b.kind === 'sheet') {
            // dots and damage boxes edit in place; the roll bar is left alone
            if (ev.target.closest('select, .sheet-rollbar')) return;
            if (handleSheetClick(b, ev.target)) {
              save();
              if (!node.classList.contains('editing')) content.innerHTML = blockContentHtml(b, idx);
              return;
            }
          }
          openEditor(b, node, tapPlace(content, ev, b));
        });
      if (b.kind === 'sheet') {
        // keyboard twin of the click handling: arrow keys change the focused
        // rating or track (sheetaria.js), then focus returns to it
        content.addEventListener('keydown', (ev) => {
          if (readOnly || node.classList.contains('editing') || ev.altKey || ev.ctrlKey || ev.metaKey) return;
          const widget = ev.target.closest?.('[data-dots], [data-track]');
          const changed = widget ? handleSheetKey(b, ev.target, ev) : null;
          if (changed === null) return;
          ev.preventDefault();
          if (!changed) return;
          save();
          const [attr, value] = widget.dataset.dots != null ? ['data-dots', widget.dataset.dots] : ['data-track', widget.dataset.track];
          content.innerHTML = blockContentHtml(b, idx);
          content.querySelector(`[${attr}="${CSS.escape(value)}"][tabindex]`)?.focus();
        });
      }
      node.append(content);
      blocksWrap.append(node);
    }
    if (!readOnly) {
      blocksWrap.append(el('div', { class: 'add-block-row' },
        el('button', { class: 'ghost', title: 'A paragraph of prose', onclick: () => addBlock({ kind: 'text' }) }, '+ Text'),
        el('button', { class: 'ghost', title: 'A section title, e.g. “Appearance”', onclick: () => addBlock({ kind: 'heading' }) }, '+ Heading'),
        el('button', { class: 'ghost', title: 'Something said, sung or carved — shown indented', onclick: () => addBlock({ kind: 'quote' }) }, '+ Quote'),
        el('button', { class: 'ghost', title: 'A classic monster/NPC statblock — editable, exports to PDF', onclick: () => addBlock({ kind: 'statblock' }) }, '+ ⚔ Statblock'),
        el('button', {
          class: 'ghost', title: 'Encounter with XP budget and difficulty math — starts as a GM secret',
          onclick: () => addBlock({ kind: 'encounter', secret: true }),
        }, '+ 💀 Encounter'),
        el('button', {
          class: 'ghost', title: 'An interactive character sheet (D&D 5.5e, Vampire V5 or Call of Cthulhu). For a guided build, use Create a character instead.',
          onclick: pickSheetSystem,
        }, '+ 🎭 Sheet'),
        el('button', {
          class: 'ghost', title: 'A weighted list you can roll at the table',
          onclick: () => addBlock({ kind: 'table' }),
        }, '+ 🎲 Table'),
        // Kept as its own button rather than folded into "+ Text then lock it":
        // a GM-only paragraph is the single most-used thing in the app, and
        // folding it would hide it behind a control you must first discover.
        // "Secret text" (not "Secret block") because it is a text block that
        // starts locked, not a sixth kind of block.
        el('button', {
          style: 'border-color:var(--secret-border);color:#cbb3ef',
          title: 'A text block that starts locked: only you (GM) see it. Players, player preview and player exports never get it.',
          onclick: () => addBlock({ kind: 'text', secret: true }),
        }, '+ 🔒 Secret text')));
    }
  }

  function addBlock({ kind, secret = false, system = null }) {
    const b = { id: uid(), kind, text: '', secret };
    if (kind === 'statblock') b.stat = defaultStat(e.name);
    if (kind === 'encounter') b.enc = defaultEncounter();
    if (kind === 'sheet') { b.system = system; b.data = SHEET_SYSTEMS[system].defaults(); }
    if (kind === 'table') b.table = defaultRandomTable();
    e.blocks.push(b);
    save();
    refreshBlocks();
    openEditor(b, blocksWrap.children[e.blocks.length - 1]);
  }

  // tiny system picker for "+ Sheet" — the wizard at #/create is the guided path
  function pickSheetSystem() {
    const dialog = el('div', { class: 'dialog' },
      el('h3', {}, 'Which game system?'),
      el('div', { class: 'edition-cards', style: 'grid-template-columns:1fr' },
        Object.entries(SHEET_SYSTEMS).map(([key, sys]) => el('div', {
          class: 'edition-card',
          onclick: () => { overlay.remove(); addBlock({ kind: 'sheet', system: key }); },
        },
          el('div', { style: 'font-weight:600' }, sys.label),
          el('div', { class: 'muted small' }, sys.tagline)))),
      el('p', { class: 'muted small', style: 'margin:10px 0 0' },
        'Blank sheet — for a guided, rules-checked build use ',
        el('a', { href: '#/create', onclick: () => overlay.remove() }, 'Create a character'), '.'));
    const overlay = el('div', { class: 'overlay' }, dialog);
    overlay.addEventListener('click', (ev) => { if (ev.target === overlay) overlay.remove(); });
    document.body.append(overlay);
  }

  function moveBlock(idx, dir) {
    const j = idx + dir;
    if (j < 0 || j >= e.blocks.length) return;
    [e.blocks[idx], e.blocks[j]] = [e.blocks[j], e.blocks[idx]];
    save(); refreshBlocks();
  }
  refreshBlocks();

  // ---------- relations ----------
  const relWrap = el('div', {});
  function refreshRelations() {
    relWrap.innerHTML = '';
    const rels = readOnly ? (e.relations || []).filter((r) => !r.secret) : (e.relations || []);
    if (readOnly) {
      for (const r of rels) {
        const target = getEntity(r.to);
        if (!target || target.gmOnly) continue;
        relWrap.append(el('div', { class: 'rel-view' },
          el('span', { class: 'muted' }, `${r.label} → `),
          el('a', { href: `#/e/${target.id}` }, target.name)));
      }
      if (!relWrap.children.length) relWrap.append(el('div', { class: 'muted small' }, 'No relations.'));
      return;
    }
    const options = () => visibleEntities()
      .filter((x) => x.id !== e.id)
      .sort((a, b) => compareNames(a.name, b.name));
    (e.relations ??= []).forEach((r, i) => {
      relWrap.append(el('div', { class: 'rel-row' },
        el('input', {
          class: 'rel-label', value: r.label || '', placeholder: 'relationship (e.g. rules, ally of)',
          oninput: (ev) => { r.label = ev.target.value; save(); },
        }),
        el('select', { onchange: (ev) => { r.to = ev.target.value; save(); refreshBacklinksSoon(); } },
          el('option', { value: '' }, '— choose target —'),
          options().map((x) => el('option', { value: x.id, selected: x.id === r.to }, `${x.name} (${typeOf(x).label})`))),
        el('label', { class: 'rel-secret', title: 'Secret relations are hidden from players and player exports' },
          el('input', {
            type: 'checkbox', checked: !!r.secret,
            onchange: async (ev) => {
              if (ev.target.checked || !r.secret || !r.to) { r.secret = ev.target.checked; save(); return; }
              ev.target.checked = true; // stays secret unless the reveal goes ahead
              if (await confirmReveal(e, { kind: 'relation', relation: r })) refreshRelations();
            },
          }), '🔒 secret'),
        el('button', {
          class: 'ghost', title: 'Remove this relation (you can undo)',
          onclick: () => {
            const removed = e.relations[i];
            e.relations.splice(i, 1);
            save(); refreshRelations();
            offerUndo('Relation removed.', () => {
              e.relations.splice(Math.min(i, e.relations.length), 0, removed);
              refreshRelations();
            });
          },
        }, '✕')));
    });
    relWrap.append(el('button', {
      class: 'ghost small',
      onclick: () => { e.relations.push({ to: '', label: '', secret: false }); refreshRelations(); },
    }, '+ Add relation'));
  }
  refreshRelations();

  // ---------- backlinks ----------
  const backWrap = el('div', {});
  function refreshBacklinks() {
    backWrap.innerHTML = '';
    const links = backlinksFor(e.id);
    // maps whose markers, placed stamps, or generated cross-scale settlements
    // point at this entry
    const mapRefs = [];
    for (const src of visibleEntities()) {
      if (src.id === e.id) continue;
      let placed = false;
      for (const mk of [...(src.map?.markers || []), ...(src.map?.stamps || [])]) {
        if (mk.to !== e.id || (mk.secret && !state.gm)) continue;
        mapRefs.push({ src, secret: !!mk.secret, crossScale: false });
        placed = true;
        break; // one line per map even with several references
      }
      if (!placed && Object.values(src.map?.scaleLinks || {}).includes(e.id)) {
        mapRefs.push({ src, secret: false, crossScale: true });
      }
    }
    if (!links.length && !mapRefs.length) {
      backWrap.append(el('div', { class: 'muted small' }, 'Nothing links here yet. Mention this entry as [[', e.name, ']] elsewhere and it will show up.'));
      return;
    }
    for (const bl of links) {
      backWrap.append(el('div', { class: 'backlink-item' },
        el('span', { class: 'dot', style: `background:${typeOf(bl.entity).color};margin-right:8px` }),
        el('a', { href: `#/e/${bl.entity.id}` }, bl.entity.name),
        el('span', { class: 'muted' }, bl.via === 'mention' ? ' — mentions this entry' : ` — ${bl.label || 'related'}`),
        bl.secret ? el('span', { class: 'rel-secret-mark' }, '🔒') : null));
    }
    for (const { src, secret, crossScale } of mapRefs) {
      backWrap.append(el('div', { class: 'backlink-item' },
        el('span', { style: 'margin-right:6px' }, '📍'),
        el('a', { href: `#/map/${src.id}` }, crossScale ? `A place on the map of ${src.name}` : `Marked on the map of ${src.name}`),
        secret ? el('span', { class: 'rel-secret-mark' }, '🔒') : null));
    }
  }
  const refreshBacklinksSoon = debounce(refreshBacklinks, 900);

  // ---------- unlinked mentions (1.9): GM view, never rewritten unasked ----------
  const unlinkedWrap = el('div', {});
  function refreshUnlinked() {
    unlinkedWrap.replaceChildren();
    const plan = readOnly ? null : planLinkMentions(e);
    unlinkedWrap.hidden = !plan;
    if (!plan) return;
    const linkHits = async (hits) => {
      const preview = hits.slice(0, 8).map((h) => `• ${h.entity.name}: “…${h.snippet}…”`).join('\n');
      const n = hits.reduce((k, h) => k + h.count, 0);
      const more = hits.length > 8 ? `\n…and ${hits.length - 8} more` : '';
      if (!confirm(`Turn ${n} ${n === 1 ? 'mention' : 'mentions'} of “${e.name}” into links? The words stay the same.\n\n${preview}${more}`)) return;
      try { await plan.apply(hits); toast(`Linked ${n} ${n === 1 ? 'mention' : 'mentions'}.`); }
      catch (err) { toast(`Could not save every change: ${err.message}`, 5000); }
      refreshUnlinked(); refreshBacklinks();
    };
    unlinkedWrap.append(
      el('p', { class: 'muted small' }, `${plan.total} plain-text ${plan.total === 1 ? 'mention' : 'mentions'} of this entry’s name in ${plan.entries} other ${plan.entries === 1 ? 'entry' : 'entries'}.`),
      ...plan.hits.map((h) => el('div', { class: 'unlinked-row' },
        el('a', { href: `#/e/${encodeURIComponent(h.entity.id)}` }, h.entity.name),
        el('span', { class: 'muted small' }, `…${h.snippet}…`),
        el('button', { class: 'ghost small', onclick: () => linkHits([h]) }, 'Link'))),
      plan.hits.length > 1 ? el('button', { class: 'small', style: 'margin-top:6px', onclick: () => linkHits(plan.hits) }, 'Link all…') : '');
  }
  refreshUnlinked();
  refreshBacklinks();

  // ---------- map ----------
  const mapWrap = el('div', {});
  function refreshMap() {
    mapWrap.innerHTML = '';
    if (e.map) {
      const thumb = el('canvas', { style: 'width:100%;border-radius:6px;cursor:pointer', title: 'Open map editor' });
      const hiddenLinkIds = hiddenOverlayLinkIds(e.map, state.entities.values());
      setTimeout(() => mapReady(e.map).then(() => renderThumbnail(thumb, e.map, 760, { gm: state.gm, hiddenLinkIds })), 0);
      thumb.addEventListener('click', () => { location.hash = `#/map/${e.id}`; });
      mapWrap.append(thumb,
        el('div', { class: 'row', style: 'margin-top:8px' },
          el('a', { href: `#/map/${e.id}` }, readOnly ? 'View map' : '✏️ Open map editor'),
          el('span', { class: 'spacer' }),
          readOnly ? null : el('button', {
            class: 'ghost danger small',
            onclick: () => {
              if (!confirm(e.map.kind === 'image' ? 'Remove this map from the entry? Its markers, labels and notes on the picture will be lost.'
                : 'Remove this map from the entry? The generated terrain can be recreated from its seed, but markers and edits will be lost.')) return;
              e.map = null; save(); refreshMap();
            },
          }, 'Remove map')));
    } else if (!readOnly) {
      mapWrap.append(el('div', { class: 'row' },
        mapChoices().map((choice) =>
          el('button', {
            onclick: async () => {
              if (choice.kind === 'image') {
                try {
                  const made = await mapFromPicture();
                  if (!made || getEntity(e.id) !== e) return;
                  e.map = made.map;
                } catch (err) { toast(err.message || 'The picture could not be stored.', 6000); return; }
              } else e.map = newMapFrom(choice.value, state.world, worldPeriod());
              save();
              location.hash = `#/map/${e.id}`;
            },
          }, `+ ${choice.label}`))));
    }
  }
  refreshMap();

  // Both surfaces use the same GM-only tracker and session data.
  const trackerWrap = !readOnly && e.type === 'session'
    ? el('div', {}, el('p', { class: 'small' }, el('a', { href: `#/encounter/${encodeURIComponent(e.id)}` }, 'Open Encounter tab →')),
      sessionTracker(e, { compact: true, onBlocks: () => refreshBlocks() }).element) : null;

  // ---------- assemble ----------
  function card(titleText, node, extra) {
    return el('div', { class: 'card' }, el('h3', {}, titleText, extra || ''), node);
  }

  container.append(el('div', { class: 'page' },
    readOnly ? el('div', { class: 'notice', style: 'margin-bottom:14px' },
      '👁 Player preview — secrets and GM-only content are hidden. Toggle GM view in the top bar to edit.') : null,
    el('div', { class: 'ent-head ent-head-row' },
      el('div', { class: 'ent-head-main' }, titleRow, meta, dateWrap),
      (e.image || !readOnly) ? portrait : null),
    el('hr', { class: 'soft' }),
    (e.handout || e.type === 'handout') ? el('div', { class: 'notice handout-entry-link' },
      el('a', { href: `#/handouts/${encodeURIComponent(e.id)}` }, readOnly ? 'View printable handout →' : 'Design handout & export →'),
      el('span', { class: 'muted small' }, ' Uses the text blocks below.')) : null,
    blocksWrap,
    (!readOnly && e.type === 'session') ? card('⚔ Initiative & HP', trackerWrap) : null,
    (!readOnly && e.type === 'session' && e.handoutPacket?.length) ? card('📜 Handout packet', el('div', {},
      el('ol', { class: 'small' }, e.handoutPacket.map((hid) => getEntity(hid)).filter(Boolean).map((h) => el('li', {}, el('a', { href: `#/handouts/${encodeURIComponent(h.id)}` }, h.name)))),
      el('a', { href: '#/handouts', onclick: () => { try { writeSetting(`packet.${state.worldId}`, e.id); } catch { /* the page still opens */ } } }, 'Open the packet in Handouts →'))) : null,
    (!readOnly && e.type === 'session') ? card('👁 Revealed to players', revealLog(e, { onChange: (changed) => { if (changed === e) rerender(); } }),
      helpTip('Secrets you revealed and logged on this session. Undo hides one again, as long as nothing changed it since. Players never see this list.')) : null,
    el('hr', { class: 'soft' }),
    card('Details', fieldsWrap, readOnly ? null
      : helpTip('Quick facts, shown here and in exports. Blank fields stay hidden; ✕ hides a field you don’t need.')),
    card('Relations', relWrap),
    (e.map || !readOnly) ? card('Map', mapWrap) : null,
    card('Backlinks', backWrap),
    readOnly ? null : el('div', { class: 'unlinked-card' }, card('Unlinked mentions', unlinkedWrap, helpTip('Places where this entry’s name appears as plain text. Link turns them into [[links]] after you confirm; the words stay the same.')))));

  function rerender() {
    container.innerHTML = '';
    render(container, id);
  }
}
