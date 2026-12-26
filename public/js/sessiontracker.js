import { el, uid, toast, readSetting, writeSetting } from './util.js';
import { state, getEntity, scheduleSave } from './state.js';
import * as core from './trackercore.js';
import { conditionChoices, conditionText } from './conditions.js';
import { crFromStat, xpForCr, partyLabel, budget2024, difficulty2024, DIFFICULTY_COLORS } from './encounter.js';
import { trackHtml, handleSheetClick, handleSheetKey, rollCheck } from './sheets/sheetlib.js';
import { combatCard, hasCard, conSave } from './combatcard.js';
import { sheetLevels } from './partycore.js';
import { openFightTest } from './fight/panel.js';

const RULES = [['dnd2024', 'D&D'], ['coc7', 'Call of Cthulhu'], ['vtm5', 'Vampire V5'], ['', 'Something else']];
const LASTS = [[0, 'no set end'], [1, '1 round'], [2, '2 rounds'], [3, '3 rounds'], [5, '5 rounds'], [10, '10 rounds']];
const UNDO_STEPS = 20;
const remembered = (key, fallback) => { try { return readSetting(key) ?? fallback; } catch { return fallback; } };
const remember = (key, value) => { try { writeSetting(key, value); } catch { /* the choice still holds for this visit */ } };

/** The game most of this world's sheets use: the rules of an empty tracker. */
function worldSystem() {
  const counts = new Map();
  let statblocks = false;
  for (const entity of state.entities.values()) {
    for (const b of entity.blocks || []) {
      if (b.kind === 'sheet' && b.system) counts.set(b.system, (counts.get(b.system) || 0) + 1);
      if (b.kind === 'statblock') statblocks = true;
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || (statblocks ? 'dnd2024' : '');
}

/** A "⋯" button that opens a small list and closes on a click elsewhere or Esc. */
function menuButton(label, items) {
  const summary = el('summary', { class: 'cmb-tool', title: 'More', 'aria-label': label }, '⋯');
  const menu = el('details', { class: 'row-menu' }, summary, el('div', { class: 'row-menu-list' }, items));
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    const outside = (ev) => {
      if (menu.isConnected && menu.open && menu.contains(ev.target)) return;
      menu.open = false;
      document.removeEventListener('pointerdown', outside);
    };
    document.addEventListener('pointerdown', outside);
  });
  menu.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && menu.open) { ev.stopPropagation(); menu.open = false; summary.focus(); } });
  return menu;
}

/**
 * The initiative and hit point tracker of a Session entry. The entry page and
 * the Encounter page edit the very same sessionTracker object. `onBlocks` runs
 * after a fight's note was added to (or taken off) the session itself.
 */
export function sessionTracker(session, { compact = false, onBlocks = () => {} } = {}) {
  const root = el('div', { class: `session-tracker${compact ? ' compact' : ''}` });
  const none = { element: root, addRows: () => {}, rows: () => [], rules: () => '' };
  if (!state.gm || session.type !== 'session') return none;
  const worldId = state.worldId;
  let tracker = core.trackerFor(session);
  if (!tracker || typeof tracker !== 'object' || Array.isArray(tracker) || (tracker.rows != null && (!Array.isArray(tracker.rows) || tracker.rows.some((row) => !row || typeof row !== 'object')))) {
    root.append(el('div', { class: 'notice warn' }, 'This session’s tracker could not be read. Its saved data has been left intact. Check the entry’s version history to recover an earlier copy.'));
    return none;
  }

  // What the GM is looking at. None of it is saved: only the tracker is.
  const undo = [];               // [{ tracker, note? }], newest last
  const amounts = new Map();     // row key -> typed amount
  const notes = new Map();       // row key -> what the last damage calls for
  const picked = new Set();      // row keys ticked for a group action
  const noted = new Set();       // row keys whose notes field is open while still empty
  let choosing = null;           // row key (or 'picked') whose condition list is open
  let explained = null;          // `${row key}:${condition}` with its reminder open
  let peek = null;               // row key whose numbers are open
  let message = '';
  let summary, undoButton, previousButton;
  const fallback = worldSystem();
  const wide = window.matchMedia('(min-width: 1260px)');
  const panel = el('aside', { class: 'tracker-card', 'aria-label': 'Statblock' });
  let panelFor = null;

  const current = () => state.gm && state.worldId === worldId && getEntity(session.id) === session && root.isConnected;
  const party = () => (Array.isArray(state.world?.party) ? state.world.party : []);
  const isParty = (row) => core.isParty(row, party());
  const rules = () => core.trackerSystem(tracker, fallback);
  const sysOf = (row) => row.sys || rules();
  const keyOf = (row, index) => String(row.id ?? index);
  const beside = () => !compact && wide.matches;
  const round = () => core.trackerRound(tracker);
  // Redraw once a typed value is finished with, but not under a click that is
  // still going on: replacing the button being pressed would swallow it.
  const later = () => setTimeout(() => { if (current()) refresh(); }, 250);
  const save = () => { session.sessionTracker = tracker; scheduleSave(session); };

  const updateSummary = () => {
    const rows = tracker.rows || [], active = rows[core.activeIndex(tracker)];
    summary.textContent = active ? `Round ${round()} · ${active.name || 'Unnamed combatant'}’s turn` : 'Ready when you are';
    undoButton.disabled = !undo.length;
    previousButton.disabled = !rows.length || (core.activeIndex(tracker) === 0 && round() === 1);
  };
  // Typing into a field: saved at once, without redrawing what is being typed in.
  const edit = (fn) => {
    if (!current()) return;
    fn(); undo.length = 0; save(); updateSummary();
  };
  // A button: one step that Undo takes back.
  const action = (fn, focusKey, extra = {}) => {
    if (!current()) return false;
    const before = structuredClone(tracker);
    message = '';
    if (fn() === false) return false;
    undo.push({ tracker: before, ...extra });
    if (undo.length > UNDO_STEPS) undo.shift();
    save(); refresh(focusKey);
    return true;
  };
  const undoLast = () => {
    const last = undo.pop();
    if (!current() || !last) return;
    tracker = last.tracker;
    notes.clear(); message = '';
    if (last.note) {
      const at = (session.blocks || []).findIndex((b) => b.id === last.note.id && b.text === last.note.text);
      if (at >= 0) { session.blocks.splice(at, 1); onBlocks(); }
    }
    save(); refresh('undo');
  };
  const addRows = (rows) => {
    if (!current() || !rows.length) return false;
    const count = tracker.rows?.length || 0;
    if (count + rows.length > 200) { toast('Keep a tracker to 200 combatants or fewer.'); return false; }
    return action(() => { (tracker.rows ??= []).push(...rows); }, rows.length === 1 && !rows[0].name ? `name-${count}` : null);
  };
  const turn = (direction) => action(() => {
    const moved = core.stepTurn(tracker, direction, (row) => core.isDown(row) && !isParty(row));
    if (moved) { notes.clear(); peek = null; }
    return moved;
  }, direction > 0 ? 'next' : 'previous') && root.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' });

  // ---------- initiative ----------
  const isBlank = (row) => row.initiative === '' || row.initiative == null;
  const heldMode = (ev) => (ev?.shiftKey ? 'adv' : ev?.ctrlKey || ev?.altKey ? 'dis' : '');
  function roll(rows, mode, focusKey) {
    action(() => {
      const several = rows.length > 1;
      const { rolled, missing } = core.rollInitiative(tracker, rows, { sys: rules(), mode, together: several && remembered('tracker.together', '1') === '1' });
      if (several) core.sortInitiative(tracker, party());
      const what = rolled.map((r) => `${r.name}${r.count > 1 ? ` ×${r.count}` : ''} ${r.total}`).join(', ');
      message = [what && `Initiative: ${what}.`, missing.length && `Not known, so type it in: ${missing.join(', ')}.`].filter(Boolean).join(' ');
      return several || rolled.length > 0;
    }, focusKey);
  }
  // D&D players roll their own dice, so the first press covers everyone else;
  // the other two games read the order off the characters.
  function initiativeButtons(rows) {
    const sys = rules();
    if (sys === 'coc7' || sys === 'vtm5') {
      const order = sys === 'coc7' ? 'Order by DEX' : 'Order by Composure + Awareness';
      return [el('button', { type: 'button', disabled: !rows.length, dataset: { focusKey: 'roll' }, onclick: () => roll(rows, '', 'roll') }, order)];
    }
    const foes = rows.filter((row) => !isParty(row)), heroes = rows.filter((row) => isParty(row) && isBlank(row));
    const blank = foes.filter(isBlank);
    return [
      el('button', {
        type: 'button', disabled: !foes.length, dataset: { focusKey: 'roll' },
        title: `${blank.length ? 'Rolls for everyone but the party who has none yet' : 'Rolls again for everyone but the party'}, then sorts. Shift: advantage, Ctrl: disadvantage.`,
        onclick: (ev) => roll(blank.length ? blank : foes, heldMode(ev), 'roll'),
      }, blank.length || !foes.length ? '🎲 Roll initiative' : '🎲 Roll again'),
      heroes.length ? el('button', { type: 'button', class: 'ghost', dataset: { focusKey: 'roll-party' }, title: 'For players who would rather not roll', onclick: (ev) => roll(heroes, heldMode(ev), 'roll') }, '🎲 Party too') : null,
      core.hasTwins(foes) ? el('label', { class: 'tracker-check' }, el('input', {
        type: 'checkbox', checked: remembered('tracker.together', '1') === '1', onchange: (ev) => remember('tracker.together', ev.target.checked ? '1' : '0'),
      }), 'One roll per kind') : null,
    ];
  }

  // ---------- damage, healing, conditions ----------
  const readAmount = (input) => {
    const value = input.valueAsNumber;
    if (Number.isSafeInteger(value) && value > 0) return value;
    toast('Enter a positive whole amount for damage or healing.'); input.focus();
    return null;
  };
  function hurt(targets, value, options, focusKey) {
    const unknown = [];
    const done = action(() => {
      let hits = 0;
      for (const { row, key } of targets) {
        const sys = sysOf(row), hit = core.applyDamage(row, value, { ...options, sys });
        if (!hit) { unknown.push(row.name || 'Unnamed combatant'); continue; }
        hits++;
        if (sys === 'coc7' && core.isMajorWound(row, hit)) core.addEffect(row, 'Major wound');
        const said = core.damageNotes(row, hit, { sys, pc: isParty(row) });
        if (said.length) notes.set(key, said); else notes.delete(key);
      }
      return hits > 0;
    }, focusKey);
    if (unknown.length) toast(`No hit points entered for ${unknown.join(', ')}.`);
    return done;
  }
  function mend(targets, value, focusKey) {
    const unknown = [];
    action(() => {
      let healed = 0;
      for (const { row, key } of targets) {
        if (core.applyHealing(row, value, { sys: sysOf(row) })) { healed++; notes.delete(key); } else if (row.hp === '' || row.hp == null) unknown.push(row.name || 'Unnamed combatant');
      }
      return healed > 0;
    }, focusKey);
    if (unknown.length) toast(`No hit points entered for ${unknown.join(', ')}.`);
  }
  function conditionList(sys, apply) {
    const lasts = el('select', { 'aria-label': 'How long it lasts' }, LASTS.map(([n, label]) => el('option', { value: n }, sys === 'dnd2024' && n === 10 ? '10 rounds (1 minute)' : label)));
    const own = el('input', { maxlength: 60, placeholder: 'Anything else…', 'aria-label': 'Your own condition' });
    const close = () => { choosing = null; refresh(); };
    return el('div', { class: 'cond-panel', onkeydown: (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } } },
      el('form', { class: 'row', onsubmit: (ev) => { ev.preventDefault(); if (own.value.trim()) apply(own.value, Number(lasts.value)); } },
        el('label', {}, 'Lasts', lasts), own, el('button', { type: 'submit', class: 'small' }, 'Add'),
        el('button', { type: 'button', class: 'ghost small', onclick: close }, 'Close')),
      el('div', { class: 'cond-list' }, conditionChoices(sys).map(([name, text]) => el('button', { type: 'button', class: 'small', title: text, onclick: () => apply(name, Number(lasts.value)) }, name))));
  }
  const addCondition = (targets, name, rounds, focusKey) => {
    choosing = null;
    action(() => { for (const { row } of targets) core.addEffect(row, name, { rounds, round: round() }); }, focusKey);
  };

  // ---------- how hard the fight is, and ending it ----------
  const crOf = (row) => row.cr || crFromStat(row.to && getEntity(row.to)?.blocks?.find((b) => b.kind === 'statblock')?.stat);
  const xpOf = (rows) => rows.reduce((sum, row) => sum + xpForCr(crOf(row)), 0);
  // the characters in the fight, else the world's party
  const levels = (rows) => {
    const heroes = rows.filter(isParty);
    return sheetLevels(heroes.length ? heroes.map((row) => (row.to && getEntity(row.to)) || {}) : party().map((id) => getEntity(id)));
  };
  /** The creatures as the rows of an encounter, twins counted together. */
  function foeRows(rows) {
    const out = new Map();
    for (const row of rows) {
      if (isParty(row)) continue;
      const name = row.lib?.name || String(row.name || '').replace(/ \d+$/, ''), key = row.to || `${row.lib?.pack ?? ''}|${name}|${row.cr ?? ''}`, same = out.get(key);
      if (same) same.count++;
      else out.set(key, { to: row.to || null, name: row.to ? '' : name, cr: crOf(row) || '', count: 1, ...(row.lib ? { lib: row.lib } : {}) });
    }
    return [...out.values()];
  }
  function fightLine(rows) {
    const xp = rules() === 'dnd2024' ? xpOf(rows.filter((row) => !isParty(row))) : 0;
    if (!xp) return null;
    const heroes = levels(rows), n = (v) => v.toLocaleString();
    if (!heroes.length) return el('p', { class: 'tracker-fight muted small' }, `${n(xp)} XP of creatures. Add the party to see how hard the fight is.`);
    const budget = budget2024(heroes), word = difficulty2024(xp, budget);
    return el('p', { class: 'tracker-fight muted small' },
      el('span', { class: 'enc-chip', style: `background:${DIFFICULTY_COLORS[word]}` }, word), ` ${n(xp)} XP against a ${partyLabel(heroes)} · budget: low ${n(budget.low)}, moderate ${n(budget.moderate)}, high ${n(budget.high)} `,
      el('button', { type: 'button', class: 'ghost small', dataset: { focusKey: 'test' }, title: 'Plays this fight from the start, a thousand times, and shows how it tends to go', onclick: () => openFightTest({ enc: { rules: '2024', levels: heroes, rows: foeRows(rows) } }) }, '🎲 Test this fight'));
  }
  function askEndFight() {
    const rows = tracker.rows || [], foes = rows.filter((row) => !isParty(row)), heroes = rows.filter(isParty);
    const beaten = foes.filter(core.isDown), standing = foes.filter((row) => !core.isDown(row));
    const share = heroes.length || party().length, n = (v) => v.toLocaleString();
    const xp = rules() === 'dnd2024' ? { beaten: xpOf(beaten), all: xpOf(foes) } : { beaten: 0, all: 0 };
    const each = (total) => (share > 1 ? `, ${n(Math.floor(total / share))} each for ${share} characters` : '');
    const facts = [
      beaten.length && `Defeated: ${core.namesOf(beaten)}.`,
      standing.length && `Still standing: ${core.namesOf(standing)}.`,
      xp.all && (xp.beaten === xp.all || !xp.beaten ? `${n(xp.all)} XP${each(xp.all)}.` : `${n(xp.beaten)} XP for the defeated${each(xp.beaten)}. ${n(xp.all)} XP for all of them${each(xp.all)}.`),
    ].filter(Boolean);
    const keep = el('input', { type: 'checkbox', checked: heroes.length > 0, disabled: !heroes.length });
    const write = el('input', { type: 'checkbox', checked: remembered('tracker.fightNote', '0') === '1' });
    const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); root.querySelector('[data-focus-key="end"]')?.focus(); } };
    const end = el('button', { type: 'button', class: 'primary', onclick: () => {
      close();
      remember('tracker.fightNote', write.checked ? '1' : '0');
      const rounds = round();
      const note = write.checked ? { id: uid(), kind: 'text', secret: true, text: `**Fight**, ${rounds} round${rounds === 1 ? '' : 's'}. ${facts.join(' ')}`.trim() } : null;
      action(() => {
        if (note) (session.blocks ??= []).push(note);
        notes.clear(); amounts.clear(); picked.clear(); peek = choosing = explained = null;
        return core.endFight(tracker, { party: party(), keepParty: keep.checked });
      }, 'undo', note ? { note } : {});
      if (note) { onBlocks(); toast('The fight is written on this session as a secret note.'); }
    } }, 'End the fight');
    const overlay = el('div', { class: 'overlay', onclick: (ev) => { if (ev.target === overlay) close(); } },
      el('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'end-fight' },
        el('h3', { id: 'end-fight' }, 'End the fight'),
        facts.map((fact) => el('p', {}, fact)),
        el('p', {}, el('label', { class: 'tracker-check' }, keep, 'Keep the party in the list, with the hit points they have now')),
        el('p', {}, el('label', { class: 'tracker-check' }, write, '🔒 Write it down as a secret note on this session')),
        el('p', { class: 'muted small' }, 'Undo brings the fight back.'),
        el('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px' }, el('button', { type: 'button', class: 'ghost', onclick: close }, 'Cancel'), end)));
    document.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    end.focus();
  }

  // ---------- one combatant ----------
  function combatant(row, index) {
    let label = row.name || `Combatant ${index + 1}`;
    const key = keyOf(row, index), sys = sysOf(row), active = index === core.activeIndex(tracker), pc = isParty(row);
    const target = [{ row, key }];
    const numberInput = (field, title, attrs = {}, after = () => {}) => el('input', {
      type: 'number', step: 1, value: row[field] ?? '', 'aria-label': `${title} — ${label}`, dataset: { focusKey: `${field}-${index}` }, ...attrs,
      oninput: (ev) => {
        const value = ev.target.value === '' ? '' : ev.target.valueAsNumber;
        if (value === '' || Number.isSafeInteger(value)) { edit(() => { row[field] = value; }); after(); }
      },
    });
    const tool = (text, title, onclick, attrs = {}) => el('button', { type: 'button', class: 'cmb-tool', title, 'aria-label': `${title} — ${label}`, onclick, ...attrs }, text);
    const typed = el('input', {
      type: 'number', min: 1, step: 1, value: amounts.get(key) ?? 1, class: 'hp-amount', 'aria-label': `Damage or healing amount — ${label}`,
      title: 'Enter applies it as damage', dataset: { focusKey: `amount-${index}` },
      oninput: (ev) => amounts.set(key, ev.target.value),
      onkeydown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); const value = readAmount(typed); if (value) hurt(target, value, {}, `amount-${index}`); } },
    });
    const hitButton = (text, title, options, focus) => el('button', {
      type: 'button', class: 'hp-damage', title, dataset: { focusKey: `${focus}-${index}` }, 'aria-label': `${title} — ${label}`,
      onclick: () => { const value = readAmount(typed); if (value) hurt(target, value, options, `${focus}-${index}`); },
    }, text);
    const healButton = el('button', {
      type: 'button', class: 'hp-heal', dataset: { focusKey: `heal-${index}` }, title: sys === 'vtm5' ? 'Mend Superficial damage' : 'Apply healing', 'aria-label': `Apply healing — ${label}`,
      onclick: () => { const value = readAmount(typed); if (value) mend(target, value, `heal-${index}`); },
    }, sys === 'vtm5' ? 'Mend' : 'Heal');
    const apply = (...buttons) => el('div', { class: 'cmb-apply' }, typed, buttons);

    const tag = el('span', { class: 'cmb-tag is-hurt' });
    const drawTags = () => {
      const fallen = core.isDown(row), word = fallen ? 'Down' : core.isImpaired(row) ? 'Impaired' : sys === 'dnd2024' && core.isBloodied(row) ? 'Bloodied' : '';
      item.classList.toggle('is-down', fallen);
      tag.textContent = word;
      tag.title = { Bloodied: 'Half its hit points or fewer', Impaired: 'The Health track is full: 2 dice fewer on Physical pools' }[word] || '';
      tag.hidden = !tag.textContent || (fallen && !pc); // a fallen creature's name is struck out already
      details.hidden = tag.hidden && !effects.length && !noteShown;
    };

    // V5 counts boxes, the others hit points
    let health;
    if (sys === 'vtm5' && Number(row.maxHp) >= 1) {
      const track = el('span', { class: 'cmb-track' }), marked = core.trackMarks(row);
      track.innerHTML = trackHtml(Math.min(30, Number(row.maxHp)), marked.sup, marked.agg, 'health', `Health — ${label}`);
      if (track.firstElementChild) track.firstElementChild.dataset.focusKey = `track-${index}`;
      const change = (use) => {
        const block = { data: { health: { superficial: marked.sup, aggravated: marked.agg } } }, result = use(block);
        if (result) action(() => core.setTrack(row, block.data.health.superficial, block.data.health.aggravated), `track-${index}`);
        return result;
      };
      track.addEventListener('click', (ev) => change((block) => handleSheetClick(block, ev.target)));
      track.addEventListener('keydown', (ev) => { if (change((block) => handleSheetKey(block, ev.target, ev)) !== null) ev.preventDefault(); });
      health = el('div', { class: 'tracker-health' }, el('span', { class: 'cmb-cap' }, 'Health'), track,
        apply(hitButton('╱ Superficial', 'Superficial damage, halved and rounded up', {}, 'damage'), hitButton('✕ Aggravated', 'Aggravated damage', { aggravated: true }, 'agg'), healButton));
    } else {
      const hurtButtons = [hitButton('Damage', 'Apply damage', {}, 'damage'), sys === 'dnd2024' || !sys ? hitButton('½', 'Apply half of it as damage, rounded down', { half: true }, 'half') : null, healButton];
      const updateButtons = () => {
        const known = row.hp !== '' && row.hp != null && Number.isSafeInteger(Number(row.hp));
        for (const button of hurtButtons) if (button) button.disabled = !known;
      };
      const typedHp = () => { updateButtons(); drawTags(); };
      updateButtons();
      health = el('div', { class: 'tracker-health' },
        sys === 'dnd2024' || !sys ? el('label', { class: 'cmb-ac' }, el('span', { class: 'cmb-cap' }, 'AC'), numberInput('ac', 'Armor class', { min: 0 })) : null,
        sys === 'vtm5' ? el('label', {}, el('span', { class: 'cmb-cap' }, 'Health boxes'), numberInput('maxHp', 'Health boxes', { min: 1, onchange: later }, () => { const { sup, agg } = core.trackMarks(row); core.setTrack(row, sup, agg); }))
          : [el('label', {}, el('span', { class: 'cmb-cap' }, 'HP'), numberInput('hp', 'Current HP', {}, typedHp)),
            el('label', {}, el('span', { class: 'cmb-cap' }, 'of'), numberInput('maxHp', 'Max HP', { min: 0 }, drawTags)),
            sys === 'dnd2024' ? el('label', {}, el('span', { class: 'cmb-cap' }, 'Temp'), numberInput('tempHp', 'Temporary HP', { min: 0, placeholder: '0' })) : null,
            sys === 'coc7' ? el('label', { title: 'Taken off every blow. Clear it for damage that ignores armor.' }, el('span', { class: 'cmb-cap' }, 'Armor'), numberInput('armor', 'Armor', { min: 0, placeholder: '0' })) : null, apply(hurtButtons),
            sys === 'coc7' ? el('label', { class: 'tracker-check', title: 'A readied firearm acts at DEX + 50' }, el('input', { type: 'checkbox', checked: !!row.gun, 'aria-label': `Gun ready — ${label}`, dataset: { focusKey: `gun-${index}` }, onchange: (ev) => action(() => toggleGun(row, ev.target.checked), `gun-${index}`) }), 'Gun ready') : null]);
    }

    const effects = core.effectsOf(row).map((effect) => {
      const left = core.roundsLeft(effect, round()), over = left != null && left <= 0, open = explained === `${key}:${effect.name}`;
      return el('span', { class: `cond-chip${over ? ' is-over' : ''}` },
        el('button', { type: 'button', title: conditionText(sys, effect.name) || effect.name, 'aria-expanded': String(open), onclick: () => { explained = open ? null : `${key}:${effect.name}`; refresh(); } },
          effect.name, left == null ? null : el('small', {}, over ? 'over' : left === 1 ? '1 round' : `${left} rounds`)),
        el('button', { type: 'button', class: 'cond-remove', 'aria-label': `Remove ${effect.name} — ${label}`, title: 'Remove', onclick: () => { explained = null; action(() => core.removeEffect(row, effect.name), `cond-${index}`); } }, '✕'));
    });
    const reminder = core.effectsOf(row).find((effect) => explained === `${key}:${effect.name}`);
    const said = notes.get(key), save = said?.find((note) => note.dc) ? conSave(row) : null;
    const showCard = hasCard(row), cardOpen = peek === key;
    const dice = sys === 'dnd2024' || !sys, noteShown = !!row.conditions || noted.has(key);
    const details = el('div', { class: 'combatant-details' }, tag, effects,
      noteShown ? el('input', { class: 'tracker-conditions', value: row.conditions || '', placeholder: 'Fleeing, holding the key…', 'aria-label': `Notes — ${label}`, dataset: { focusKey: `note-${index}` }, oninput: (ev) => edit(() => { noted.add(key); row.conditions = ev.target.value; }) }) : null);

    const item = el('section', { class: `tracker-combatant${active ? ' is-active' : ''}${pc ? ' is-party' : ''}`, 'aria-label': label },
      el('div', { class: 'combatant-identity' },
        el('input', {
          type: 'checkbox', class: 'cmb-pick', checked: picked.has(key), 'aria-label': `Select — ${label}`, title: 'Select, to damage or mark several at once', dataset: { focusKey: `pick-${index}` },
          onchange: (ev) => { if (ev.target.checked) picked.add(key); else picked.delete(key); if (!picked.size && choosing === 'picked') choosing = null; refresh(`pick-${index}`); },
        }),
        el('button', { type: 'button', class: 'tracker-turn', 'aria-label': `Set current turn — ${label}`, title: active ? 'Their turn' : 'Make it their turn', 'aria-pressed': String(active), onclick: () => action(() => { tracker.active = index; notes.clear(); peek = null; }) }, active ? '▶' : String(index + 1)),
        el('label', { class: 'cmb-init' }, el('span', { class: 'cmb-cap' }, 'Init'), numberInput('initiative', 'Initiative')),
        el('div', { class: 'combatant-name' }, el('input', {
          class: 'tracker-name', value: row.name || '', placeholder: 'Name', 'aria-label': 'Name', dataset: { focusKey: `name-${index}` },
          oninput: (ev) => {
            edit(() => { row.name = ev.target.value; });
            const next = row.name || `Combatant ${index + 1}`;
            item.setAttribute('aria-label', next);
            item.querySelectorAll('[aria-label]').forEach((node) => {
              node.setAttribute('aria-label', node.getAttribute('aria-label').replace(` — ${label}`, ` — ${next}`));
            });
            label = next;
          },
        })),
        el('div', { class: 'cmb-tools' },
          el('button', { type: 'button', class: 'cmb-tool', dataset: { focusKey: `cond-${index}` }, 'aria-label': `Add a condition — ${label}`, 'aria-expanded': String(choosing === key), onclick: () => { choosing = choosing === key ? null : key; refresh(`cond-${index}`); } }, '+ Condition'),
          showCard ? tool('👁', cardOpen ? 'Hide their numbers' : 'Show their numbers', () => { peek = cardOpen ? null : key; refresh(`eye-${index}`); }, { dataset: { focusKey: `eye-${index}` }, 'aria-pressed': String(cardOpen) }) : null,
          menuButton(`More for ${label}`, [
            row.to && getEntity(row.to) ? el('a', { href: `#/e/${encodeURIComponent(row.to)}` }, 'Open the entry') : null,
            dice ? [['', `Roll initiative (d20${bonusText(row.init)})`], ['adv', 'Roll it with advantage'], ['dis', 'Roll it surprised (disadvantage)']].map(([mode, text]) =>
              el('button', { type: 'button', onclick: () => roll([row], mode, `initiative-${index}`) }, text)) : null,
            noteShown ? null : el('button', { type: 'button', onclick: () => { noted.add(key); refresh(`note-${index}`); } }, 'Write a note'),
            el('button', { type: 'button', onclick: () => action(() => { row.pc = !pc; }) }, pc ? 'Not a player character' : 'Player character'),
            el('button', { type: 'button', onclick: () => action(() => copyRow(row, index)) }, 'Add another one'),
            el('button', { type: 'button', disabled: index === 0, onclick: () => action(() => core.moveCombatant(tracker, index, -1), `name-${index - 1}`) }, 'Move up'),
            el('button', { type: 'button', disabled: index === tracker.rows.length - 1, onclick: () => action(() => core.moveCombatant(tracker, index, 1), `name-${index + 1}`) }, 'Move down'),
            el('button', { type: 'button', class: 'danger', onclick: () => action(() => { picked.delete(key); return core.removeCombatant(tracker, index); }, 'add') }, 'Remove'),
          ]))),
      health, details,
      reminder ? el('p', { class: 'cond-text small' }, el('b', {}, `${reminder.name}. `), conditionText(sys, reminder.name) || 'Your own condition.') : null,
      choosing === key ? conditionList(sys, (name, rounds) => addCondition(target, name, rounds, `cond-${index}`)) : null,
      said ? el('p', { class: 'cmb-note', role: 'status' }, '⚠ ', said.map((note) => note.text).join(' · '),
        save == null ? null : [' ', el('button', { type: 'button', class: 'small', onclick: (ev) => rollCheck(save, `${label}, Constitution save`, ev.shiftKey ? 'adv' : ev.ctrlKey || ev.altKey ? 'dis' : undefined) }, `🎲 ${save >= 0 ? '+' : ''}${save}`)],
        said.some((note) => note.dc) ? [' ', el('button', { type: 'button', class: 'ghost small', onclick: () => { notes.delete(key); action(() => core.removeEffect(row, 'Concentrating'), `cond-${index}`); } }, 'Lost it')] : null) : null,
      cardOpen && !beside() ? el('div', { class: 'cmb-inline-card' }, combatCard(row)) : null);
    drawTags();
    return item;
  }
  const bonusText = (init) => { const n = Number(init); return init === '' || init == null || !Number.isFinite(n) || !n ? '' : n > 0 ? `+${n}` : String(n); };
  function toggleGun(row, ready) {
    const before = core.fixedInitiative(row, 'coc7');
    if (ready) row.gun = true; else delete row.gun;
    if (before != null) row.initiative = core.fixedInitiative(row, 'coc7');
    else if (!isBlank(row) && Number.isFinite(Number(row.initiative))) row.initiative = Number(row.initiative) + (ready ? 50 : -50);
  }
  function copyRow(row, index) {
    const { effects, gun, sup, agg, pc, ...rest } = structuredClone(row);
    const copy = { ...rest, id: uid(), name: core.freshNames(tracker.rows, String(row.name || '').replace(/\s+\d+$/, ''), 1)[0], conditions: '' };
    if (copy.maxHp !== '' && copy.maxHp != null) copy.hp = copy.maxHp;
    if (sysOf(row) === 'vtm5') core.setTrack(copy, 0, 0);
    tracker.rows.splice(index + 1, 0, copy);
    if (core.activeIndex(tracker) > index) tracker.active = core.activeIndex(tracker) + 1;
  }

  // ---------- several at once ----------
  function groupBar(rows) {
    const targets = rows.map((row, i) => ({ row, key: keyOf(row, i) })).filter(({ key }) => picked.has(key));
    if (!targets.length) return null;
    const sys = rules(), dice = sys === 'dnd2024' || !sys, amount = el('input', { type: 'number', min: 1, step: 1, value: amounts.get('picked') ?? 1, class: 'hp-amount', 'aria-label': 'Amount for everyone selected', oninput: (ev) => amounts.set('picked', ev.target.value) });
    const use = (fn) => () => { const value = readAmount(amount); if (value) fn(value); };
    return el('div', { class: 'tracker-group' },
      el('div', { class: 'row' }, el('b', {}, `${targets.length} selected`), amount,
        el('button', { type: 'button', class: 'hp-damage', dataset: { focusKey: 'group-damage' }, onclick: use((v) => hurt(targets, v, {}, 'group-damage')) }, sys === 'vtm5' ? '╱ Superficial' : 'Damage'),
        sys === 'vtm5' ? el('button', { type: 'button', class: 'hp-damage', dataset: { focusKey: 'group-agg' }, onclick: use((v) => hurt(targets, v, { aggravated: true }, 'group-agg')) }, '✕ Aggravated')
          : sys === 'coc7' ? null : el('button', { type: 'button', class: 'hp-damage', title: 'For those who made their save, rounded down', dataset: { focusKey: 'group-half' }, onclick: use((v) => hurt(targets, v, { half: true }, 'group-half')) }, '½ Damage'),
        el('button', { type: 'button', class: 'hp-heal', dataset: { focusKey: 'group-heal' }, onclick: use((v) => mend(targets, v, 'group-heal')) }, sys === 'vtm5' ? 'Mend' : 'Heal'),
        el('button', { type: 'button', dataset: { focusKey: 'group-cond' }, 'aria-expanded': String(choosing === 'picked'), onclick: () => { choosing = choosing === 'picked' ? null : 'picked'; refresh('group-cond'); } }, '+ Condition'),
        dice ? el('button', { type: 'button', title: 'Surprise means disadvantage on initiative', dataset: { focusKey: 'group-surprise' }, onclick: () => roll(targets.map(({ row }) => row), 'dis', 'group-surprise') }, '🎲 Roll as surprised') : null,
        el('button', { type: 'button', class: 'ghost danger', onclick: () => action(() => { for (let i = rows.length - 1; i >= 0; i--) if (picked.has(keyOf(rows[i], i))) core.removeCombatant(tracker, i); picked.clear(); }, 'add') }, 'Remove'),
        el('button', { type: 'button', class: 'ghost', onclick: () => { rows.forEach((row, i) => { if (!isParty(row) && !core.isDown(row)) picked.add(keyOf(row, i)); }); refresh(); } }, 'All creatures'),
        el('button', { type: 'button', class: 'ghost', onclick: () => { picked.clear(); if (choosing === 'picked') choosing = null; refresh('sort'); } }, 'Select none')),
      choosing === 'picked' ? conditionList(sys, (name, rounds) => addCondition(targets, name, rounds, 'group-cond')) : null);
  }

  // ---------- the numbers beside the list ----------
  function showPanel(rows) {
    const at = peek != null ? rows.findIndex((row, i) => keyOf(row, i) === peek) : -1;
    const index = at >= 0 ? at : core.activeIndex(tracker), row = rows[index];
    if (!row) { panel.replaceChildren(); panelFor = null; return; }
    const entity = row.to && getEntity(row.to);
    const source = entity ? `e:${entity.id}:${entity.updated}` : row.lib ? `l:${row.lib.pack}:${row.lib.name}` : `t:${keyOf(row, index)}`;
    const head = el('div', { class: 'tracker-card-head' }, el('b', {}, row.name || `Combatant ${index + 1}`),
      el('span', { class: 'muted small' }, index === core.activeIndex(tracker) ? 'this turn' : ''),
      index === core.activeIndex(tracker) ? null : el('button', { type: 'button', class: 'ghost small', onclick: () => { peek = null; refresh(); } }, 'Back to this turn'));
    // the same creature keeps its card, and with it where the GM had scrolled to
    if (source === panelFor && panel.lastElementChild) panel.firstElementChild.replaceWith(head);
    else { panel.replaceChildren(head, combatCard(row)); panel.scrollTop = 0; }
    panelFor = source;
  }

  function refresh(focusKey = document.activeElement?.dataset?.focusKey) {
    const rows = tracker.rows || [];
    summary = el('div', { class: 'tracker-current', 'aria-live': 'polite' });
    undoButton = el('button', { type: 'button', class: 'ghost small', dataset: { focusKey: 'undo' }, onclick: undoLast }, 'Undo');
    previousButton = el('button', { type: 'button', dataset: { focusKey: 'previous' }, onclick: () => turn(-1) }, '← Previous');
    const absent = party().map((id) => getEntity(id)).filter((entity) => entity && !rows.some((row) => row.to === entity.id));
    const sys = rules();
    const toolbar = el('div', { class: 'tracker-toolbar' },
      el('div', {}, el('span', { class: 'muted small' }, 'INITIATIVE & HP'), summary),
      el('div', { class: 'row' },
        el('label', { class: 'tracker-round' }, 'Round', el('input', {
          type: 'number', min: 1, step: 1, value: round(), 'aria-label': 'Round',
          oninput: (ev) => {
            const value = ev.target.valueAsNumber;
            if (Number.isSafeInteger(value) && value >= 1) edit(() => { tracker.round = value; });
          },
          onchange: later,
        })),
        previousButton,
        el('button', { type: 'button', class: 'primary', disabled: !rows.length, dataset: { focusKey: 'next' }, title: 'Passes over creatures at 0 HP', onclick: () => turn(1) }, 'Next turn →')),
      groupBar(rows));
    const tools = el('div', { class: 'row tracker-tools' },
      initiativeButtons(rows),
      el('button', { type: 'button', disabled: rows.length < 2, dataset: { focusKey: 'sort' }, title: 'Highest first; keeps the current combatant active', onclick: () => action(() => core.sortInitiative(tracker, party()), 'sort') }, 'Sort initiative'),
      absent.length ? el('button', { type: 'button', dataset: { focusKey: 'party' }, onclick: () => addRows(absent.map((entity) => core.combatantFromEntity(entity, uid()))) }, rows.length ? `+ Party (${absent.length})` : '+ Add the party') : null,
      el('button', { type: 'button', dataset: { focusKey: 'add' }, onclick: () => addRows([{ id: uid(), name: '', initiative: '', hp: '', maxHp: '', conditions: '', ...(sys ? { sys } : {}) }]) }, '+ Add combatant'),
      el('span', { class: 'tracker-tools-end' },
        el('label', { class: 'tracker-rules' }, 'Rules', el('select', {
          'aria-label': 'Rules this fight follows',
          onchange: (ev) => action(() => {
            tracker.sys = ev.target.value;
            for (const row of tracker.rows || []) if (!row.to && !row.lib) { if (tracker.sys) row.sys = tracker.sys; else delete row.sys; }
          }),
        }, RULES.map(([value, name]) => el('option', { value, selected: value === sys }, name)))),
        el('button', { type: 'button', class: 'ghost small', disabled: !rows.length, dataset: { focusKey: 'end' }, onclick: askEndFight }, 'End fight…'),
        undoButton));
    const list = el('div', { class: 'tracker-list' },
      fightLine(rows),
      el('p', { class: 'tracker-message small', role: 'status' }, message),
      rows.length ? rows.map(combatant) : el('div', { class: 'tracker-empty' },
        el('h3', {}, 'Bring the encounter to the table'),
        el('p', { class: 'muted' }, 'Add combatants, roll or type initiative, then use Next turn. HP and conditions save with this session.')));
    root.replaceChildren(toolbar, tools, beside() && rows.length ? el('div', { class: 'tracker-columns' }, list, panel) : list);
    updateSummary();
    if (beside()) showPanel(rows); else panelFor = null;
    const focused = focusKey && root.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
    if (focused) {
      focused.focus({ preventScroll: !focusKey.startsWith('name-') }); // a new row's name box may be off screen
      if (focused.type === 'number') focused.select();
    }
  }
  refresh();
  const onWide = () => { if (root.isConnected) refresh(); else wide.removeEventListener('change', onWide); };
  wide.addEventListener('change', onWide);
  return { element: root, addRows, rows: () => tracker.rows || [], rules };
}
