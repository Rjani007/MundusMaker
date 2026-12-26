import { el, uid, toast, readSetting, writeSetting, compareNames } from '../util.js';
import { state, getEntity, visibleEntities, newEntity, saveEntity } from '../state.js';
import { sessionTracker } from '../sessiontracker.js';
import { combatantFromEntity, freshNames, rollHitPoints } from '../trackercore.js';
import { creaturePicker, creatureOf, loadCreatures, rowFromCreature } from '../creaturepicker.js';
import { partyPanel } from '../party.js';
import { takeWanted } from '../encountereditor.js';

const readSettingOr = (key, fallback) => { try { return readSetting(key) ?? fallback; } catch { return fallback; } };

export function render(container, requestedId = '') {
  if (!state.gm) {
    container.append(el('div', { class: 'page' }, el('div', { class: 'notice' }, '🔒 The Encounter tracker is available in GM view.')));
    return;
  }
  const worldId = state.worldId;
  const page = el('div', { class: 'page wide session-page encounter-page' });
  const current = () => state.gm && state.worldId === worldId && page.isConnected;
  const sessions = visibleEntities().filter((e) => e.type === 'session')
    .sort((a, b) => (b.updated || '').localeCompare(a.updated || '') || compareNames(a.name, b.name));
  let remembered = '';
  try { remembered = readSetting(`encounter.${worldId}`) || ''; } catch { /* private browser storage */ }
  const selected = requestedId || (sessions.some((e) => e.id === remembered) ? remembered : sessions[0]?.id);
  const session = sessions.find((e) => e.id === selected);
  const remember = (id) => { try { writeSetting(`encounter.${worldId}`, id); } catch { /* selection still works */ } };
  if (session) remember(session.id);
  const selector = el('select', { 'aria-label': 'Session to track', onchange: () => {
    if (!current() || !selector.value) return;
    location.hash = `#/encounter/${encodeURIComponent(selector.value)}`;
  } }, !session ? el('option', { value: '' }, 'Choose a session…') : null,
  sessions.map((e) => el('option', { value: e.id, selected: e.id === session?.id }, e.name)));
  const name = el('input', { required: true, maxlength: 160, placeholder: 'Session name', 'aria-label': 'New session name' });
  const createButton = el('button', { type: 'submit' }, 'Create session');
  const status = el('div', { class: 'muted small', 'aria-live': 'polite' });
  let draft = null, creating = false;
  const createForm = el('form', { class: 'row', onsubmit: async (ev) => {
    ev.preventDefault();
    if (!current() || creating || !name.value.trim()) return;
    creating = true; createButton.disabled = true; status.textContent = 'Saving…';
    name.disabled = true;
    draft ??= newEntity(name.value.trim(), 'session');
    // Worlds can customize or remove their type definitions. A tracker always
    // belongs to a Session, even if that type is currently absent from the menu.
    draft.type = 'session'; draft.name = name.value.trim(); draft.gmOnly = true;
    try {
      await saveEntity(draft);
      if (current()) location.hash = `#/encounter/${encodeURIComponent(draft.id)}`;
    } catch (err) { if (current()) status.textContent = `Could not save: ${err.message}. Retry to save this session.`; }
    finally { creating = false; createButton.disabled = false; name.disabled = false; }
  } }, name, createButton);
  page.append(el('div', { class: 'session-page-head' },
    el('div', {}, el('div', { class: 'session-eyebrow' }, '🔒 GM WORKSPACE'), el('h1', {}, 'Encounter'),
      el('p', { class: 'muted' }, 'Initiative, turns, hit points and conditions, saved with your session.')),
    el('a', { href: '#/dm-screen' }, 'Open DM Screen →')),
    el('div', { class: 'card encounter-session' },
      el('div', { class: 'row' }, el('label', {}, 'Session', selector),
        session ? el('a', { href: `#/e/${encodeURIComponent(session.id)}` }, 'Open session notes →') : null),
      el('details', { open: !sessions.length }, el('summary', {}, 'New session'), createForm,
        el('p', { class: 'muted small' }, '🔒 New sessions start GM-only. You can share their notes later from the entry page.'), status)));
  container.append(page);
  if (!session) {
    page.append(el('div', { class: 'notice' }, requestedId
      ? 'That session was removed or could not be loaded. Choose another session above, or create one.'
      : 'Create a session above to start tracking your encounter.'));
    return;
  }
  const tracker = sessionTracker(session);
  // ---------- adding combatants ----------
  const quantity = el('input', { type: 'number', min: 1, max: 200, step: 1, value: 1, class: 'hp-amount', 'aria-label': 'How many' });
  const rolledHp = el('input', { type: 'checkbox', checked: readSettingOr('tracker.rollHp', '0') === '1', onchange: (ev) => { try { writeSetting('tracker.rollHp', ev.target.checked ? '1' : '0'); } catch { /* still applies now */ } } });
  // `count` of one creature, numbered on from any already in the fight. The
  // typical hit points come from its statblock; rolled ones differ per creature.
  const several = (make, name, count, before, hpText) => freshNames([...tracker.rows(), ...before], name, count).map((label) => {
    const row = { ...make(), name: label };
    const hp = rolledHp.checked && hpText ? rollHitPoints(hpText) : null;
    return hp == null ? row : { ...row, hp, maxHp: hp };
  });
  const statHp = (entity) => (entity?.blocks?.some((b) => b.kind === 'sheet') ? '' : entity?.blocks?.find((b) => b.kind === 'statblock')?.stat?.hp);
  const fromEntity = (entity, count, before = []) => several(() => combatantFromEntity(entity, uid()), entity.name, count, before, statHp(entity));
  const fromCreature = (mon, count, before = []) => several(() => rowFromCreature(mon, uid()), mon.name, count, before, mon.hp?.formula || mon.hp?.average);
  const picker = creaturePicker({
    library: () => ['dnd2024', ''].includes(tracker.rules()),
    onPick: ({ entity, mon }) => {
      const count = quantity.valueAsNumber;
      if (!current()) return;
      if (!Number.isSafeInteger(count) || count < 1 || count > 200) { toast('Choose between 1 and 200 combatants.'); return; }
      const rows = entity ? fromEntity(entity, count) : fromCreature(mon, count);
      if (tracker.addRows(rows)) { toast(`Added ${rows.length > 1 ? `${rows.length} × ` : ''}${entity?.name || mon.name}.`); quantity.value = 1; }
    },
  });
  const additions = el('details', { class: 'encounter-additions', open: !tracker.rows().length }, el('summary', {}, 'Add combatants'),
    el('div', { class: 'reference-picker' }, picker.input, el('label', { class: 'pick-count' }, 'How many', quantity),
      el('label', { class: 'tracker-check', title: 'Otherwise every creature gets the average its statblock gives' }, rolledHp, 'Roll their hit points')),
    picker.list,
    el('p', { class: 'muted small' }, 'Hit points, AC and initiative are copied from the statblock or character sheet. Damage stays in this session; the entry never changes.'));
  const prepared = visibleEntities().flatMap((e) => (e.blocks || [])
    .filter((b) => b.kind === 'encounter' && b.enc?.rows?.length).map((b, i) => ({ entity: e, block: b, label: `${e.name} · Encounter ${i + 1}` })));
  if (prepared.length) {
    const wanted = takeWanted(), at = wanted ? prepared.findIndex((p) => p.entity.id === wanted.entityId && p.block.id === wanted.blockId) : -1;
    const choice = el('select', { 'aria-label': 'Prepared encounter' }, prepared.map((p, i) => el('option', { value: i, selected: i === at }, p.label)));
    if (at >= 0) additions.open = true;
    additions.querySelector('summary').after(el('div', { class: 'row prepared' }, el('label', {}, 'Prepared encounter', choice), el('button', { type: 'button', onclick: async () => {
      const chosen = prepared[Number(choice.value)], rows = [];
      if (!current() || !chosen || getEntity(chosen.entity.id) !== chosen.entity) return;
      if (chosen.block.enc.rows.some((row) => row.lib)) { try { await loadCreatures(); } catch { /* their names and CR still arrive */ } }
      if (!current()) return;
      for (const row of chosen.block.enc.rows) {
        const count = row.count == null || row.count === '' ? 1 : Number(row.count);
        if (!Number.isSafeInteger(count) || count < 1 || rows.length + count > 200) { toast('Each prepared count must be a whole number, with 200 combatants or fewer in total.'); return; }
        const source = row.to && getEntity(row.to), mon = !source && creatureOf(row.lib);
        rows.push(...(source ? fromEntity(source, count, rows) : mon ? fromCreature(mon, count, rows)
          : several(() => ({ ...combatantFromEntity(null, uid()), ...(tracker.rules() ? { sys: tracker.rules() } : {}), ...(row.cr ? { cr: String(row.cr) } : {}) }), row.name, count, rows)));
      }
      tracker.addRows(rows);
    } }, 'Add prepared combatants')));
  }
  page.querySelector('.encounter-session').append(additions);
  page.append(tracker.element, partyPanel({ current }).element);
}
