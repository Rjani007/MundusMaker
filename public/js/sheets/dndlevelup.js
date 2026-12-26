// Two panels in the D&D sheet's editor: "Level up", and "Choices" for what the
// class, species, background and feats let a character pick. They only draw and
// collect answers; dndadvance.js and dndbuild.js make the changes.

import { el } from '../util.js';
import { choicePicker, askList, improvementPicker } from './choicepicker.js';
import { field, radios, plural } from './creatorui.js';
import { ABILITY_NAMES, mod, fmtMod, sourceLabel, lower, unique, isAvailable } from './dndrules.js';
import { whoOnSheet, asksFor, nextPicks, picksFromNotes, prunePicks, pickedFor, levelSpells } from './dndchoices.js';
import { changePicks, spellRows } from './dndbuild.js';
import { advancementRequirements, asItIs, levelling, levelAsks, levelProblems, planLevelUp } from './dndadvance.js';

const CHANGED = 'The sheet changed while you were choosing. Start over to use what it says now.';
const reopen = (panel) => panel.dispatchEvent(new CustomEvent('sheet-reopen', { bubbles: true }));
const prose = (rows) => rows.map((f) => `${f.name}\n${f.text || ''}`).join('\n\n');
// Spells and cantrips the sheet has that the Library doesn't know stay choosable.
const withOwn = (rows, names, level, data) => [...rows, ...names.filter((n) => !rows.some((r) => r.name === n)).map((name) => ({ name, level: data.spellDetails?.find((s) => s.name === name)?.level ?? level, text: 'Not in your Library.', _pack: 'This sheet' }))];

/**
 * The questions about spells for the character `who`. `names` holds the
 * answers: cantrips, prepared, and at a level-up a Wizard's newSpells.
 */
function casting(who, data, klass, library, names) {
  const { counts, grants, cantrips, leveled, learnable } = levelSpells(who, library), old = data.spellcasting || {}, known = klass.name === 'Wizard' ? old.spellbook || old.prepared || [] : null;
  names.prepared = names.prepared.filter((n) => !grants.includes(n));
  if (!counts.supported) return { counts, grants, asks: [] };
  const book = known && unique([...known, ...(names.newSpells || []), ...(who.picks['subclass known'] || [])]);
  // A new spell that was unticked again can't stay prepared.
  if (names.newSpells) { names.newSpells = names.newSpells.filter((n) => learnable.some((s) => s.name === n)); names.prepared = names.prepared.filter((n) => book.includes(n)); }
  const row = (store, title, spells, pick, hint = '') => ({ key: store, store, title, from: `${klass.name} ${who.level}`, pick, hint, group: 'spells', spells, options: spells.map((s) => ({ name: s.name })) });
  return { counts, grants, asks: [counts.cantrips ? row('cantrips', 'Class cantrips', withOwn(cantrips, names.cantrips, 0, data), counts.cantrips) : null,
    names.newSpells ? row('newSpells', 'Two new spells for the spellbook', learnable.filter((s) => !known.includes(s.name)), 2) : null,
    row('prepared', 'Prepared spells', withOwn(book ? leveled.filter((s) => book.includes(s.name)) : leveled, names.prepared, 1, data), counts.prepared, names.newSpells ? 'From the spellbook, the new spells included.' : book ? 'From the spellbook.' : '')].filter(Boolean) };
}

/** A folded panel that loads the Library when it opens. `draw(library, klass)` returns what goes in it. */
function panelOf(data, loadData, summary, draw, extra = {}) {
  const body = el('div', { class: 'level-up-body' }), panel = el('details', { class: 'level-up-panel', ...extra }, el('summary', {}, summary), body);
  let ticket = 0;
  async function render() {
    const mine = ++ticket, say = (text) => body.replaceChildren(el('p', { class: 'notice warn' }, text));
    body.replaceChildren(el('p', { class: 'muted' }, 'Reading the class and your Library…'));
    try {
      const library = await loadData();
      if (mine !== ticket) return;
      const klass = library.classes.find((c) => lower(c.name) === lower(data.klass.name));
      if (!klass) { say(data.klass.name ? `${data.klass.name} isn’t in your Library. Import a pack that has the class first.` : 'Give the sheet a class first.'); return; }
      body.replaceChildren(...draw(library, klass, panel, render).filter(Boolean));
    } catch (err) { console.error(err); if (mine === ticket) say(`Could not open this: ${err.message}`); }
  }
  for (const event of ['toggle', 'advance-refresh']) panel.addEventListener(event, () => { if (panel.open) render(); });
  return panel;
}

export function levelUpPanel(data, save, loadData) {
  const at = Number(data.klass.level) || 1;
  return panelOf(data, loadData, at >= 20 ? 'Level 20 reached' : `Level up · ${at} → ${at + 1}`, (library, klass, panel, again) => {
    if (data.klass.level >= 20) return [el('p', { class: 'notice' }, 'There is no level after 20.')];
    const original = JSON.stringify(data), to = at + 1, die = Number(klass.hitDie), average = Math.floor(die / 2) + 1, wizard = klass.name === 'Wizard' && !!klass.spellcasting;
    const choices = { hpMethod: 'average', hpRoll: average, addToCurrent: true, subclass: data.klass.subclass || '', improvement: '', abilityIncreases: {}, feat: '', featAbilities: {}, featNotes: '', picks: {},
      cantrips: [...(data.spellcasting?.cantrips || [])], prepared: [...(data.spellcasting?.prepared || [])], ...(wizard ? { newSpells: [] } : {}), featureChoices: {} };
    const planned = (klass.subclasses || []).find((s) => lower(s.name) === lower(data.klass.plannedSubclass));
    if (!choices.subclass && to >= 3 && planned) choices.subclass = planned.name;
    // Older books' versions are offered to a character made with them.
    const offered = (rows, chosen) => rows.filter((r) => isAvailable(r, data.creation || {}) || r.name === chosen);
    const req = () => advancementRequirements(data, klass, choices, library), first = req(), sub = el('div', {}), features = el('div', {}), slots = el('p', { class: 'small muted' }), always = el('p', { class: 'notice small' });
    const todo = el('div', { role: 'status' }), preview = el('div', { class: 'level-up-review' });
    let plan = null;
    const apply = el('button', { type: 'button', class: 'primary', disabled: true, onclick: () => {
      if (!plan) return;
      if (JSON.stringify(data) !== original) { apply.disabled = true; todo.replaceChildren(el('p', { class: 'notice warn' }, CHANGED)); return; }
      Object.assign(data, plan.data); save(); apply.disabled = true; reopen(panel);
    } }, `Apply level ${to}`);

    // ---- what this level asks ----
    const spellAsks = () => {
      const { now, next } = levelling(data, klass, choices, library);
      casts.hidden = !next.klass.spellcasting;
      if (casts.hidden) return [];
      next.picks = nextPicks(now, next, library);
      const { counts, grants, asks } = casting(next, data, klass, library, choices);
      slots.textContent = counts.supported ? `Spell slots: ${Object.entries(counts.slots).map(([l, n]) => `${n} of level ${l}`).join(', ')}. Spent ones stay spent; gaining a level isn’t a rest.` : '';
      always.hidden = !grants.length; always.textContent = `Always prepared, on top of the ones you choose: ${grants.join(', ')}.`;
      return asks;
    };
    const asked = (wanted) => () => levelAsks(data, klass, choices, library).filter((a) => (a.why === 'new') === wanted).map((a) => ({ ...a, tag: { open: 'not on the sheet yet', swap: 'can be swapped now' }[a.why] || '' }));
    const get = (ask) => (ask.store ? choices[ask.store] : unique(choices.picks[ask.key] ?? ask.had));
    const set = (ask, names) => { if (ask.store) choices[ask.store] = names; else choices.picks[ask.key] = names; };
    const lists = {}, casts = el('div', {}, el('h3', {}, 'Spells'), slots, always);
    const refresh = () => { for (const list of Object.values(lists)) list.refresh(); earlier.hidden = !lists.earlier.node.children.length; drawFeatures(); check(); };
    lists.now = askList({ asks: asked(true), get, set, changed: refresh });
    lists.earlier = askList({ asks: asked(false), get, set, changed: refresh });
    lists.spells = askList({ asks: spellAsks, get, set, changed: refresh });
    const earlier = el('details', { class: 'feature-choice' }, el('summary', {}, 'Earlier choices you may add or swap'), lists.earlier.node);

    // ---- hit points ----
    const roll = el('input', { type: 'number', min: 1, max: die, step: 1, style: 'width:72px', value: average, 'aria-label': `Roll on the d${die}`, oninput: () => { choices.hpRoll = Number(roll.value); check(); } }), con = mod(data.abilities.con), hp = el('div', {});
    const drawHp = () => hp.replaceChildren(radios('Hit points', [{ value: 'average', label: `Take the average (${average})` }, { value: 'rolled', label: `Roll the d${die}` }], choices.hpMethod, (v) => { choices.hpMethod = v; choices.hpRoll = Number(roll.value); drawHp(); check(); hp.querySelector('.v5-radio.on')?.focus(); }),
      choices.hpMethod === 'rolled' ? el('div', { class: 'row' }, roll, el('button', { type: 'button', class: 'small', onclick: () => { roll.value = choices.hpRoll = 1 + Math.floor(Math.random() * die); check(); } }, `🎲 Roll d${die}`)) : '');

    // ---- subclass, improvement and the features gained ----
    const drawSubclass = () => sub.replaceChildren(...(first.subclass ? [el('h3', {}, 'Subclass'), choicePicker({ items: offered(klass.subclasses, planned?.name), selected: choices.subclass, label: 'subclasses',
      describe: (s) => unique((s.features || []).filter((f) => f.level <= 3 && f.name !== s.name).map((f) => f.name)).join(', '), details: (s) => prose((s.features || []).filter((f) => f.level <= to)),
      onPick: (s) => { choices.subclass = s.name; choices.featuresReviewed = false; drawSubclass(); refresh(); } })] : []));
    const improvement = first.abilityOrFeat ? improvementPicker({ level: to, epic: first.epic, feats: offered(library.feats), before: () => asItIs(data, klass), get: () => (choices.improvement ? choices : null), set: (pick) => { Object.assign(choices, pick, { featReviewed: false }); refresh(); } }) : null;
    let shown = '';
    function drawFeatures() {
      const { features: rows, noted, notedFeat } = req(), key = JSON.stringify([rows.map((f) => f.name), noted.map((f) => f.name), notedFeat && choices.feat]);
      if (key === shown) return;
      shown = key;
      const review = (store, text) => el('label', { class: 'small' }, el('input', { type: 'checkbox', checked: !!choices[store], onchange: (ev) => { choices[store] = ev.target.checked; check(); } }), ` ${text}`);
      features.replaceChildren(...[rows.length ? el('h3', {}, 'Features gained') : null, ...rows.map((f) => el('details', { class: 'feature-choice', open: noted.includes(f) }, el('summary', {}, f.name), el('div', { class: 'choice-prose small' }, f.text || 'No description in this pack.'),
        noted.includes(f) ? field('What you chose', el('input', { value: choices.featureChoices[f.name] || '', oninput: (ev) => { choices.featureChoices[f.name] = ev.target.value; } })) : null)),
      noted.length ? review('featuresReviewed', 'I read these and wrote down what I chose.') : null,
      notedFeat ? review('featReviewed', `I read ${choices.feat} and noted its other choices.`) : null].filter(Boolean));
    }

    // ---- what is missing, or what will change ----
    function check() {
      const problems = JSON.stringify(data) === original ? levelProblems(data, klass, choices, library) : [CHANGED];
      plan = null;
      if (!problems.length) try { plan = planLevelUp(data, klass, choices, library); } catch (err) { problems.push(err.message); }
      apply.disabled = !plan;
      todo.replaceChildren(problems.length ? el('div', { class: 'notice' }, el('strong', {}, 'Still to choose'), el('ul', {}, problems.map((p) => el('li', {}, p)))) : '');
      if (!plan) { preview.replaceChildren(); return; }
      const c = plan.changes, was = (pair, text) => (pair ? el('li', {}, `${text}: ${pair[0]} → ${pair[1]}`) : null), sc = plan.data.spellcasting;
      preview.replaceChildren(el('strong', {}, `What level ${c.to} changes`), el('ul', {}, was([data.hp.max, plan.data.hp.max], 'Hit points'), c.retroactive ? el('li', {}, `${fmtMod(c.retroactive)} of those for earlier levels, from the better Constitution`) : null,
        c.proficiency[0] === c.proficiency[1] ? null : was(c.proficiency.map(fmtMod), 'Proficiency bonus'), Object.entries(c.abilities).map(([a, pair]) => was(pair, ABILITY_NAMES[a])), was(c.ac, 'Armor Class'), was(c.speed, 'Speed'),
        c.subclass && !data.klass.subclass ? el('li', {}, `Subclass: ${c.subclass}`) : null, c.features.length ? el('li', {}, `Features: ${c.features.join(', ')}`) : null, c.chosen.map(([title, names]) => el('li', {}, `${title}: ${names.join(', ')}`)),
        sc ? el('li', {}, `Spells: save DC ${sc.dc}, ${plural(sc.prepared.length, 'prepared spell')}${sc.alwaysPrepared.length ? ` and ${sc.alwaysPrepared.length} always prepared` : ''}`) : null));
    }

    drawHp(); drawSubclass(); refresh();
    return [el('p', { class: 'muted small' }, `${klass.name}, ${sourceLabel(klass)}. Nothing changes on the sheet until you press Apply.`), ...(library.warnings || []).map((w) => el('p', { class: 'notice warn small' }, w)),
      el('h3', {}, 'Hit points'), hp, el('p', { class: 'small muted' }, `Your Constitution modifier (${fmtMod(con)}) is added for you.`), el('label', { class: 'small' }, el('input', { type: 'checkbox', checked: true, onchange: (ev) => { choices.addToCurrent = ev.target.checked; check(); } }), ' Heal by the same amount'),
      sub, improvement ? el('h3', {}, first.epic ? 'Epic Boon' : 'Ability increase or feat') : null, improvement?.node, lists.now.node, features, casts, lists.spells.node, earlier,
      todo, preview, el('div', { class: 'row' }, apply, el('button', { type: 'button', class: 'ghost', onclick: again }, 'Start over'))];
  }, { 'data-advance': '' });
}

/** What the character picked so far, open to change: lineage, fighting style, masteries, invocations, prepared spells… */
export function choicesPanel(data, save, loadData) {
  return panelOf(data, loadData, `Choices · lineage, tools, weapon mastery${data.spellcasting ? ', prepared spells' : ''} and the like`, (library, klass, panel, again) => {
    const original = JSON.stringify(data), now = whoOnSheet(data, klass, library), noted = now.older ? picksFromNotes(now, data, library) : now.picks;
    let picks = noted;
    const casts = !!now.klass.spellcasting && !!data.spellcasting, names = { cantrips: [...(data.spellcasting?.cantrips || [])], prepared: [...(data.spellcasting?.prepared || [])] }, had = JSON.stringify(names);
    const list = () => [...asksFor({ ...now, picks }, library).filter((a) => !(now.older && a.skill)), ...(casts ? casting({ ...now, picks: prunePicks({ ...now, picks }, library) }, data, klass, library, names).asks : [])];
    const same = () => JSON.stringify(names) === had && JSON.stringify(prunePicks({ ...now, picks }, library)) === JSON.stringify(prunePicks(now, library)), get = (a) => (a.store ? names[a.store] : pickedFor(a, picks));
    const status = el('p', { class: 'small', role: 'status' }), apply = el('button', { type: 'button', class: 'primary', onclick: () => {
      if (JSON.stringify(data) !== original) { status.textContent = CHANGED; return; }
      const next = { ...now, picks }; next.picks = nextPicks(now, next, library);
      const sheet = changePicks(structuredClone(data), now, next, library);
      if (JSON.stringify(names) !== had) { Object.assign(sheet.spellcasting, names); sheet.spellDetails = spellRows(sheet, library); }
      Object.assign(data, sheet); save(); reopen(panel);
    } }, 'Apply choices');
    const check = () => {
      const off = list().map((a) => [a, get(a).length]).filter(([a, n]) => n !== a.pick).map(([a, n]) => `${a.title} (${n} of ${a.pick})`);
      apply.disabled = same(); status.textContent = off.length ? `Not settled: ${off.join(', ')}. You can apply anyway; the sheet keeps what you set by hand.` : 'Every choice is answered.';
    };
    const asks = askList({ asks: list, get, set: (a, chosen) => { if (a.store) names[a.store] = chosen; else picks = { ...picks, [a.key]: chosen }; }, changed: check });
    check();
    return [el('p', { class: 'muted small' }, 'Change one and Apply: the features, training, spells and numbers it gave come off the sheet, and the new ones go on. What you wrote yourself stays.'),
      now.older && Object.keys(noted).length > Object.keys(now.picks).length ? el('p', { class: 'notice small' }, 'Some of these were read from the notes on this sheet. Check them, then Apply.') : null,
      list().length ? asks.node : el('p', { class: 'muted' }, `A level ${now.level} ${klass.name} has nothing to choose here.`), status, el('div', { class: 'row' }, apply, el('button', { type: 'button', class: 'ghost', onclick: again }, 'Start over'))];
  });
}
