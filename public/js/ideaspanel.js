// The Improvise panel (DM Screen): roll a person, a place, a rumor and so on,
// change single lines, and keep what turned out to matter. The rolling is
// ideas.js; this file draws it. Results live in memory only until the GM keeps
// one, and everything kept starts out GM-only. GM view only.

import { el, uid, toast, readSetting, writeSetting, compareNames } from './util.js';
import { state, types, visibleEntities, getEntity, newEntity, saveEntity, scheduleSave, scheduleWorldSave, worldPeriod } from './state.js';
import { mdInline } from './render.js';
import { nameStyles } from './names.js';
import { PERIODS, mainSystem } from './period.js';
import { IDEA_KINDS, kindsFor, rollIdea, rerollLine, ideaText, ideaLine, ideaEntry, lineOf } from './ideas.js';
import { JOBS, PLACES, TWIST_PLACES, SEASONS, CLIMATES, TREASURE, RARITIES } from './ideatables.js';
import { GAME_NAMES, gamesFor, quickBlock } from './quickstats.js';
import { rollTable, tableFinder, tableRows, tableResultHtml } from './randomtable.js';
import { loadItems } from './compendium.js';
import { defaultSessionId } from './reveal.js';

// what each world's panel was showing, so leaving the page and coming back
// does not lose the innkeeper everyone is talking to
const memory = new Map();
const KEPT = 20;
const NOTES = 'Improvised at the table:';
/** Which category a kept name belongs to. */
const TYPE_OF_STYLE = [[/^person/, 'npc'], [/^(settlement|town|street|tavern|ward|region|landmark)/, 'location'], [/^(nation|group)/, 'faction'], [/^(item|ship)/, 'item'], [/^event/, 'event'], [/^creature/, 'creature'], [/^spell/, 'spell'], [/^quest/, 'quest']];

const rich = (tag, html) => { const node = el(tag, { class: 'idea-text' }); node.innerHTML = html; return node; };
const select = (label, options, value, onchange) => el('select', { 'aria-label': label, onchange: (ev) => onchange(ev.target.value) },
  options.map(([key, text]) => el('option', { value: key, selected: key === value }, text)));

export function ideasPanel({ current = () => true } = {}) {
  const world = state.world, worldId = state.worldId;
  const mem = memory.get(worldId) || memory.set(worldId, { kind: readSetting('ideas.kind') || 'person', opts: {}, shown: {}, past: [] }).get(worldId);
  const wrap = el('div', { class: 'card ideas' });
  let magic = null; // [{ name, rarity }] once treasure needs it

  const period = () => worldPeriod();
  const opts = (kind = mem.kind) => (mem.opts[kind] ??= {});
  const game = () => {
    const open = gamesFor(period()), saved = readSetting('ideas.game'), main = mainSystem(state.entities.values());
    return saved === 'none' ? 'none' : open.includes(saved) ? saved : open.includes(main) ? main : open[0];
  };
  /** Names players already know, so a rumor read aloud gives nothing away. */
  const known = () => {
    // an atlas or a whole region is no place to be seen after dark
    const open = visibleEntities().filter((e) => !e.gmOnly && !(world.party || []).includes(e.id) && !['world', 'region'].includes(e.map?.kind));
    const of = (type) => open.filter((e) => e.type === type).map((e) => e.name);
    return { npcs: of('npc'), places: of('location'), factions: of('faction') };
  };
  const tables = () => visibleEntities().flatMap((e) => (e.blocks || []).filter((b) => b.kind === 'table' && tableRows(b.table).some((r) => r.text.trim() && r.weight > 0))
    .map((b) => ({ ref: `${e.id}/${b.id}`, label: `${b.table?.title || 'Random table'} (${e.name})`, table: b.table, entity: e }))).sort((a, b) => compareNames(a.label, b.label));
  const rollOpts = () => ({ ...opts(), ...(mem.kind === 'person' ? { blood: game() === 'vtm5' } : {}), ...(mem.kind === 'treasure' ? { magic } : {}) });

  function show(result) {
    const before = mem.shown[mem.kind];
    if (before) { mem.past.push(before); mem.past = mem.past.slice(-KEPT); }
    mem.shown[mem.kind] = result;
    draw();
  }
  function roll() {
    if (!current()) return;
    if (mem.kind === 'table') {
      const pick = tables().find((t) => t.ref === opts().ref) || tables()[0];
      if (!pick) return;
      const result = rollTable(pick.table, { find: tableFinder(visibleEntities(), { first: pick.entity }) });
      show({ kind: 'table', title: pick.table.title || 'Random table', result, lines: [{ key: 'result', label: '', text: result?.text || '' }] });
      return;
    }
    show(rollIdea(mem.kind, { period: period(), opts: rollOpts(), known: known() }));
  }
  const back = () => { const at = mem.past.findLastIndex((r) => r.kind === mem.kind); if (at >= 0) { [mem.shown[mem.kind]] = mem.past.splice(at, 1); draw(); } };

  // ---------- keeping ----------
  const open = (entity) => ({ label: 'Open', onAction: () => { location.hash = `#/e/${encodeURIComponent(entity.id)}`; } });
  async function create({ name, type, fields = {}, blocks = [] }) {
    const entity = newEntity(name, type in types() ? type : 'note');
    entity.gmOnly = true;
    entity.fields = fields;
    if (blocks.length) entity.blocks = blocks.map((b) => ({ id: uid(), ...b }));
    try { await saveEntity(entity); } catch (err) { toast(`Could not save “${name}”: ${err.message}`, 6000); return null; }
    toast(`Kept “${entity.name}”. 🔒 Only you can see it.`, 6000, open(entity));
    return entity;
  }
  async function keep(result, button) {
    button.disabled = true;
    const plan = ideaEntry(result);
    if (result.kind === 'person' && game() !== 'none') {
      const block = await quickBlock(game(), { job: lineOf(result, 'job'), period: result.period, name: plan.name, look: lineOf(result, 'look') }).catch(() => null);
      if (block) plan.blocks.push(block);
      else toast('Those numbers could not be loaded, so the entry was kept without them.', 5000);
    }
    const entity = current() ? await create(plan) : null;
    if (entity) { result.keptAs = entity.id; draw(); } else button.disabled = false;
  }
  function note(result) {
    const session = getEntity(defaultSessionId());
    if (!session || !current()) return;
    const line = `- ${result.kind === 'table' ? `**${result.title}:** ${result.lines[0].text}` : ideaLine(result)}`;
    const last = (session.blocks ??= []).findLast((b) => b.kind === 'text' && b.secret && b.text?.startsWith(NOTES));
    if (last) last.text = `${last.text.trimEnd()}\n${line}`;
    else session.blocks.push({ id: uid(), kind: 'text', secret: true, text: `${NOTES}\n${line}` });
    scheduleSave(session);
    toast(`Added to “${session.name}”, in a secret block.`, 5000, open(session));
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('This browser would not copy it. Select the text instead.', 4000); }
  }

  // ---------- drawing ----------
  function options() {
    const o = opts(), set = (key, again = true) => (value) => { o[key] = value; if (again) roll(); };
    const any = (list) => [['', 'Anyone'], ...list.map((x) => [x, x])];
    switch (mem.kind) {
      case 'names': return [select('Kind of name', nameStyles(period()), o.style || nameStyles(period())[0][0], set('style'))];
      case 'person': return [select('Who they are', any(JOBS[period()].map(([j]) => j).sort(compareNames)), o.job || '', set('job')),
        el('label', { class: 'small' }, 'Numbers when kept ', select('Numbers when kept', [...gamesFor(period()).map((g) => [g, GAME_NAMES[g]]), ['none', 'none']], game(), (v) => {
          writeSetting('ideas.game', v);
          // only a V5 mortal has a Resonance to taste
          if (mem.shown.person && v !== 'vtm5') mem.shown.person.lines = mem.shown.person.lines.filter((l) => l.key !== 'blood');
          draw();
        }))];
      case 'place': return [select('Kind of place', [['', 'Anywhere'], ...PLACES[period()].map(([k]) => [k, k]).sort((a, b) => compareNames(a[0], b[0]))], o.type || '', set('type'))];
      case 'twist': return [select('Where they are', TWIST_PLACES, o.where || 'street', set('where'))];
      case 'treasure': return [select('Size of the find', TREASURE.tiers, o.tier || 'good', set('tier'))];
      case 'weather': return [select('Season', SEASONS, o.season || 'spring', set('season')), select('Climate', CLIMATES, o.climate || 'temperate', set('climate'))];
      case 'table': return tables().length ? [select('Table', tables().map((t) => [t.ref, t.label]), o.ref || tables()[0].ref, set('ref'))] : [];
      default: return [];
    }
  }

  function line(result, l, i) {
    const names = result.kind === 'names';
    const again = () => { if (!current()) return; const next = rerollLine(result, l.key, { known: known() }); delete next.keptAs; mem.shown[mem.kind] = next; draw(l.key); };
    return el('div', { class: `idea-line${l.secret ? ' idea-secret' : ''}` },
      names ? '' : el('span', { class: 'idea-label' }, l.label, l.secret ? el('span', { title: 'Not for the players' }, ' 🔒') : ''),
      rich('span', mdInline(l.text)),
      names ? el('button', { type: 'button', class: 'ghost small', title: 'Keep as a GM-only entry', 'aria-label': `Keep ${l.text} as an entry`, onclick: async (ev) => {
        const button = ev.currentTarget, style = result.opts.style || nameStyles(result.period)[0][0];
        button.disabled = true;
        if (await create({ name: l.text, type: TYPE_OF_STYLE.find(([rx]) => rx.test(style))?.[1] || 'note' })) button.textContent = '✓ Kept'; else button.disabled = false;
      } }, '+ Keep') : '',
      el('button', { type: 'button', class: 'ghost small idea-again', 'data-key': l.key, title: 'Roll only this line again', 'aria-label': `Roll ${names ? `name ${i + 1}` : l.label || 'this line'} again`, onclick: again }, '🎲'));
  }

  function draw(focusKey = '') {
    const kinds = [...kindsFor(period()), ['table', 'My tables', 'Any random table in this world']];
    if (!kinds.some(([k]) => k === mem.kind)) mem.kind = 'person';
    const [, label, hint] = kinds.find(([k]) => k === mem.kind);
    // a result from another period is out of place now
    if (mem.shown[mem.kind]?.period && mem.shown[mem.kind].period !== period()) delete mem.shown[mem.kind];
    const result = mem.shown[mem.kind], session = getEntity(defaultSessionId());
    const none = mem.kind === 'table' && !tables().length;
    wrap.replaceChildren(...[
      el('div', { class: 'row' }, el('h3', {}, 'Improvise'), el('span', { class: 'spacer' }),
        el('label', { class: 'small' }, 'Set in ', select('When this world is set', PERIODS, period(), (v) => { if (!current()) return; world.period = v; scheduleWorldSave(); mem.opts = {}; mem.past = []; draw(); }))),
      el('div', { class: 'idea-kinds', role: 'group', 'aria-label': 'What to improvise' }, kinds.map(([key, text, about]) => el('button', {
        type: 'button', class: `small${key === mem.kind ? ' primary' : ' ghost'}`, title: about, 'aria-pressed': String(key === mem.kind),
        onclick: () => { mem.kind = key; writeSetting('ideas.kind', key); if (key === 'treasure' && !magic) loadMagic(); if (mem.shown[key]) draw(); else roll(); if (!mem.shown[key]) draw(); },
      }, text))),
      el('div', { class: 'row idea-options' }, ...options(),
        el('button', { type: 'button', class: 'primary', disabled: none, onclick: roll }, result ? '🎲 Roll again' : `🎲 ${label}`),
        mem.past.some((r) => r.kind === mem.kind) ? el('button', { type: 'button', class: 'ghost', onclick: back }, '← Back') : ''),
      none ? el('p', { class: 'muted small' }, 'No random tables yet. Add a table block to any entry and it shows up here.') : '',
      result ? el('div', { class: `idea-lines${mem.kind === 'names' ? ' idea-names' : ''}`, 'aria-live': 'polite' },
        mem.kind === 'table' ? rich('div', tableResultHtml(result.result, mdInline)) : result.lines.map((l, i) => line(result, l, i)))
        : none ? '' : el('p', { class: 'muted small' }, `${hint}.`),
      result ? el('div', { class: 'row idea-keep' },
        result.keptAs && getEntity(result.keptAs) ? el('a', { href: `#/e/${encodeURIComponent(result.keptAs)}` }, `Open ${lineOf(result, 'name')} →`)
          : ideaEntry(result) ? el('button', { type: 'button', onclick: (ev) => keep(result, ev.currentTarget) }, { person: 'Keep as an NPC', quest: 'Keep as a quest' }[result.kind] || 'Keep as a location') : '',
        session && mem.kind !== 'names' ? el('button', { type: 'button', class: 'ghost', title: 'Adds it to a secret list on this session', onclick: () => note(result) }, `Add to “${session.name}”`) : '',
        el('button', { type: 'button', class: 'ghost', onclick: () => copy(result.kind === 'table' ? result.lines[0].text : ideaText(result)) }, 'Copy')) : '',
    ].filter(Boolean));
    if (focusKey) wrap.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
  }
  async function loadMagic() {
    const wanted = new Set(Object.values(RARITIES).flat());
    const items = await loadItems().catch(() => []);
    magic = items.filter((i) => wanted.has(String(i.rarity || '').toLowerCase())).map((i) => ({ name: i.name, rarity: String(i.rarity).toLowerCase() }));
  }
  if (mem.kind === 'treasure') loadMagic();
  draw();
  return { element: wrap };
}
