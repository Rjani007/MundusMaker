// "Test this fight": plays an encounter, or one creature, against a template
// party (or the world's own) a thousand times and shows how it tends to go.
// GM only. Nothing here writes to an entry; the choices at the top are kept as
// ordinary browser settings.

import { el, readSetting, writeSetting, compareNames } from '../util.js';
import { state, getEntity } from '../state.js';
import { computeEncounter, crFromStat, partyLevels, partyLabel } from '../encounter.js';
import { creatureOf, crOf, loadCreatures } from '../creaturepicker.js';
import { monsterToStat } from '../importers.js';
import { readStatblock } from './reader.js';
import { memberFromSheet, templateParty } from './party.js';
import { runFights, stage, sum, tally, verdict } from './sim.js';

const FIGHTS = 1000, WHAT_IF = 300, PER_LEVEL = 150;
const VERDICT_COLORS = { easy: '#5db87e', fair: '#8fb35a', tough: '#d4a72c', hard: '#e0724a', brutal: '#d4626a', deadly: '#b048c8' };
const pct = (x) => (x > 0 && x < 0.005 ? '<1%' : x < 1 && x > 0.995 ? '>99%' : `${Math.round(x * 100)}%`);
const whole = (v, lo, hi, fallback) => (Number.isFinite(Number(v)) && v !== '' ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : fallback);

// ---------- who fights ----------

/** An ordinary creature of a challenge rating, for a row that has no statblock:
 *  the middle one of the bundled bestiary by hit points. */
async function standIn(cr) {
  const all = (await loadCreatures()).filter((m) => m._pack === 'SRD' && crOf(m) === String(cr).trim()).map((m) => readStatblock(monsterToStat(m), m.name))
    .filter((c) => c.known && c.options.length).sort((a, b) => a.hp - b.hp || compareNames(a.name, b.name));
  return all[Math.floor(all.length / 2)] || null;
}

/** The creatures of an encounter as the simulator needs them, and what to tell
 *  the GM about the ones that had to be guessed. */
async function foesOf(rows) {
  const foes = [], notes = [];
  if (rows.some((r) => !r.entity && !r.stat)) await loadCreatures().catch(() => {});
  // a row typed by hand is the library creature of that name and challenge rating, if there is one
  const typed = (r) => { const mon = r.entity ? null : creatureOf({ name: r.displayName }); return mon && crOf(mon) === String(r.cr).trim() ? mon : null; };
  for (const r of rows) {
    const mon = r.lib ? creatureOf(r.lib) : typed(r), stat = r.stat || r.entity?.blocks?.find((b) => b.kind === 'statblock')?.stat || (mon ? monsterToStat(mon) : null);
    let creature = stat ? readStatblock(stat, r.displayName) : null;
    if (creature) creature.name = r.displayName;
    if (!creature?.known || !creature.options.length) {
      const twin = r.cr && r.cr !== '0' ? await standIn(r.cr).catch(() => null) : null;
      if (twin) notes.push(`${r.displayName}: ${creature ? 'its statblock has no attack this could read' : 'no statblock'}, so ${/^[aeiou]/i.test(twin.name) ? 'an' : 'a'} ${twin.name} (CR ${r.cr}) stood in.`);
      else notes.push(`${r.displayName}: nothing to fight with, so it was left out.`);
      creature = twin ? { ...twin, name: r.displayName, missed: [] } : null;
    }
    if (creature) foes.push({ creature, count: r.count });
  }
  return { foes, notes };
}

/** The world's party, as far as it has D&D sheets. */
function ownParty() {
  return (state.world?.party || []).map(getEntity).filter(Boolean).map((e) => {
    const sheet = (e.blocks || []).find((b) => b.kind === 'sheet' && b.system === 'dnd2024');
    return sheet ? { name: e.name, data: sheet.data, level: whole(sheet.data?.klass?.level, 1, 20, 1) } : null;
  }).filter(Boolean);
}

// ---------- the window ----------

/** `about`: { enc } for an encounter block, or { stat, name } for a statblock. */
export function openFightTest(about) {
  if (!state.gm) return;
  const enc = about.enc || null, cr = enc ? '' : crFromStat(about.stat) || '0', mine = ownParty();
  const given = enc ? partyLevels(enc) : null, crLevel = cr.includes('/') ? 1 : whole(cr, 1, 20, 1);
  const set = {
    who: mine.length && enc?.levels?.length ? 'own' : 'template', levels: given, size: given ? given.length : 4,
    level: given ? Math.round(given.reduce((a, b) => a + b, 0) / given.length) : crLevel, count: 1,
    start: readSetting('fight.start') === 'worn' ? 'worn' : 'fresh', foes: readSetting('fight.foes') === 'harsh' ? 'harsh' : 'sensible', gear: readSetting('fight.gear') === 'none' ? 'none' : 'typical',
  };
  let job = 0, foes = [], notes = [];

  const levelsNow = () => (set.who === 'own' ? mine.map((m) => m.level) : set.levels || Array(set.size).fill(set.level));
  const party = (levels = levelsNow(), own = set.who === 'own') => (own ? mine.map((m) => memberFromSheet(m.data, m.name)) : templateParty(levels, set.gear));
  const rowsNow = () => (enc ? computeEncounter({ ...enc, levels: levelsNow() }, getEntity).rows : [{ stat: about.stat, displayName: about.name || about.stat?.name || 'Creature', cr, count: set.count }]);
  const rules = (rows, levels) => computeEncounter({ rules: enc ? enc.rules : '2024', levels, rows: rows.map((r) => ({ name: r.displayName, cr: r.cr, count: r.count })) }, () => null);

  // ---- controls ----
  const controls = el('div', { class: 'ft-controls' });
  const number = (label, value, max, use) => el('label', {}, label, el('input', { type: 'number', min: 1, max, value, oninput: (ev) => { const v = ev.target.valueAsNumber; if (Number.isInteger(v) && v >= 1 && v <= max) { use(v); start(); } } }));
  const choice = (label, value, options, use) => el('label', {}, label, el('select', { onchange: (ev) => { use(ev.target.value); start(); } }, options.map(([v, text]) => el('option', { value: v, selected: v === value }, text))));
  function drawControls() {
    const mixed = set.levels && new Set(set.levels).size > 1;
    controls.replaceChildren(...[
      mine.length ? choice('Party', set.who, [['template', 'Template party'], ['own', `Your party (${mine.length})`]], (v) => { set.who = v; drawControls(); }) : null,
      ...(set.who === 'own' ? [] : [
        number('Characters', set.size, 12, (v) => { set.size = v; set.levels = null; }),
        mixed ? el('label', {}, 'Levels', el('button', { type: 'button', class: 'ghost small', title: 'Use one level for everyone instead', onclick: () => { set.levels = null; drawControls(); start(); } }, partyLabel(set.levels).replace(/^.*?, levels? /, '')))
          : number('Level', set.level, 20, (v) => { set.level = v; set.levels = null; }),
        choice('Magic items', set.gear, [['typical', 'Usual for the level'], ['none', 'None']], (v) => { set.gear = v; writeSetting('fight.gear', v); })]),
      enc ? null : number('Creatures', set.count, 30, (v) => { set.count = v; }),
      choice('The party is', set.start, [['fresh', 'Rested'], ['worn', 'Already worn down']], (v) => { set.start = v; writeSetting('fight.start', v); }),
      choice('Foes', set.foes, [['sensible', 'Fight sensibly'], ['harsh', 'Play to kill']], (v) => { set.foes = v; writeSetting('fight.foes', v); }),
    ].filter(Boolean));
  }

  // ---- results ----
  const head = el('div', { class: 'ft-head', 'aria-live': 'polite' }), tiles = el('div', { class: 'ft-tiles' }), detail = el('div', { class: 'ft-detail' });
  const ifs = el('div', {}), chart = el('div', {}), fine = el('div', {});
  const tile = (label, value, title) => el('div', { class: 'ft-tile', title: title || null }, el('span', { class: 'ft-value' }, value), el('span', { class: 'ft-label' }, label));

  function drawMain(count, done) {
    const r = sum(count), v = verdict(r), rows = rowsNow(), levels = levelsNow(), book = rules(rows, levels);
    head.replaceChildren(
      el('span', { class: 'enc-chip', style: `background:${VERDICT_COLORS[v.key]}` }, v.word), ' ', v.text,
      el('div', { class: 'muted small' }, `${done ? '' : 'Rolling… '}${r.fights.toLocaleString()} fights played. By the ${book.rules} rules: ${book.difficulty.toLowerCase()} difficulty, ${book.totalXp.toLocaleString()} XP.`));
    tiles.replaceChildren(...[
      tile('party wins', pct(r.win)), tile('someone drops', pct(r.drop), 'At least one character falls to 0 hit points'), tile('someone dies', pct(r.death)),
      tile('rounds', r.rounds.toFixed(1), 'How long the fight lasts on average'), tile('hit points left', pct(r.hp), 'The party’s hit points when it ends'),
      r.slots == null ? null : tile('spell slots left', pct(r.slots), 'Higher slots count for more'),
    ].filter(Boolean));
    const top = Math.max(...r.members.map((m) => m.share), 0.01);
    detail.replaceChildren(
      el('div', {}, el('h4', {}, 'Who does the damage'), el('table', { class: 'ft-table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Character'), el('th', {}, 'Share of the damage'), el('th', {}, 'Drops'))),
        el('tbody', {}, r.members.map((m) => el('tr', { title: `${m.name}: about ${Math.round(m.perFight)} damage a fight, dies in ${pct(m.dead)} of them` },
          el('td', {}, m.name), el('td', {}, el('span', { class: 'ft-bar' }, el('i', { style: `width:${(m.share / top * 100).toFixed(1)}%` })), el('span', { class: 'ft-num' }, pct(m.share))), el('td', { class: 'ft-num' }, pct(m.down))))))),
      el('div', {}, el('h4', {}, 'What hurts the party'), r.attacks.length ? el('table', { class: 'ft-table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Attack'), el('th', {}, 'Share of the damage'))),
        el('tbody', {}, r.attacks.slice(0, 5).map((a) => el('tr', {},
          el('td', {}, a.name, count.setup.them.length > 1 ? el('span', { class: 'muted small' }, ` ${a.creature}`) : ''), el('td', {}, el('span', { class: 'ft-bar' }, el('i', { style: `width:${(a.share / r.attacks[0].share * 100).toFixed(1)}%` })), el('span', { class: 'ft-num' }, pct(a.share)))))))
        : el('p', { class: 'muted small' }, 'Nothing got through.')));
  }
  function drawIfs(list) {
    ifs.replaceChildren(el('h4', {}, 'What if…'), el('table', { class: 'ft-table' },
      el('thead', {}, el('tr', {}, ['', 'Party wins', 'Someone drops', 'Someone dies'].map((t) => el('th', {}, t)))),
      el('tbody', {}, list.map(([label, r]) => el('tr', {}, el('td', {}, label), [r?.win, r?.drop, r?.death].map((x) => el('td', { class: 'ft-num' }, x == null ? '…' : pct(x))))))));
  }
  function drawChart(points, size, at) {
    const say = (p) => `Level ${p.level}: wins ${pct(p.r.win)}, someone drops ${pct(p.r.drop)}, someone dies ${pct(p.r.death)}`;
    const safe = points.find((p, i) => p.r.win >= 0.95 && points.slice(i).every((q) => q.r.win >= 0.93));
    chart.replaceChildren(el('h4', {}, `Chance to win by level, for ${set.who === 'own' ? 'a template party of ' : ''}${size}${set.who === 'own' ? '' : size === 1 ? ' character' : ' characters'}`),
      el('div', { class: 'ft-chart', role: 'img', 'aria-label': `Chance to win by party level. ${points.map(say).join('. ')}` },
        [100, 50, 0].map((y) => el('span', { class: 'ft-grid', style: `bottom:${y}%` }, el('i', {}, `${y}%`))),
        Array.from({ length: 20 }, (_, i) => { const p = points.find((x) => x.level === i + 1); return el('div', { class: `ft-col${i + 1 === at ? ' now' : ''}`, title: p ? say(p) : null }, el('i', { style: `height:${p ? Math.max(0.5, p.r.win * 100) : 0}%` }), el('b', {}, (i + 1) % 5 === 0 || !i || i + 1 === at ? String(i + 1) : '')); })),
      el('p', { class: 'muted small' }, points.length < 20 ? 'Rolling…' : safe ? `From level ${safe.level} on, a party of ${size} wins this at least 19 times in 20.` : `A party of ${size} never gets safe against this, even at level 20.`),
      points.length < 20 ? '' : el('details', {}, el('summary', { class: 'small' }, 'As a table'), el('table', { class: 'ft-table' },
        el('thead', {}, el('tr', {}, ['Level', 'Wins', 'Someone drops', 'Someone dies'].map((t) => el('th', {}, t)))),
        el('tbody', {}, points.map((p) => el('tr', {}, el('td', {}, String(p.level)), [p.r.win, p.r.drop, p.r.death].map((x) => el('td', { class: 'ft-num' }, pct(x)))))))));
  }
  function drawFine() {
    const missed = foes.flatMap((f) => f.creature.missed.map((m) => `${m} (${f.creature.name})`)), strangers = set.who === 'own' ? party().filter((m) => !m.known).map((m) => m.name) : [];
    fine.replaceChildren(
      ...notes.map((text) => el('p', { class: 'muted small' }, text)),
      strangers.length ? el('p', { class: 'muted small' }, `${strangers.join(', ')}: a class this doesn’t know, played as a plain fighter with the sheet’s numbers.`) : '',
      missed.length ? el('p', { class: 'muted small' }, `Not counted: ${[...new Set(missed)].join(', ')}.`) : '',
      el('details', {}, el('summary', { class: 'small' }, 'How this is worked out'), el('ul', { class: 'small' }, [
        set.who === 'own' ? 'Your characters play their class with the hit points, armor class, saves, best attack and prepared combat spells on their sheets.' : 'The template party is a fighter, a cleric, a rogue and a wizard, then the other classes, built from the SRD class rules with ordinary choices. No feats, species traits or potions.',
        'Every turn is rolled: attacks, saves, criticals, concentration, spell slots, death saves, legendary actions, breath weapons that come back.',
        'There is no map. Everyone can reach someone from the first round, foes mostly meet the front row, and area effects catch part of a group. Cover, flight, terrain and surprise are up to you.',
        'Creatures fight to the death, and nobody runs.',
        'From about level 17 characters have tricks this doesn’t play, so read those results as a worst case.',
      ].map((text) => el('li', {}, text)))));
  }

  // ---- rolling ----
  const rest = () => new Promise((done) => { setTimeout(done, 0); });
  async function roll(count, n, seed, id, look) {
    let shown = 0;
    while (count.fights < n) {
      if (id !== job) return false;
      const from = performance.now();
      do runFights(count, Math.min(10, n - count.fights), seed); while (count.fights < n && performance.now() - from < 14);
      if (look && performance.now() - shown > 150) { shown = performance.now(); look(); }
      await rest();
    }
    return id === job;
  }
  async function start() {
    const id = ++job, rows = rowsNow(), levels = levelsNow();
    const read = await foesOf(rows);
    if (id !== job) return;
    ({ foes, notes } = read);
    const seed = `${rows.map((r) => `${r.count}x${r.displayName}`).join('+')}|${levels}`, base = { party: party(), foes, worn: set.start === 'worn', harsh: set.foes === 'harsh' };
    drawFine();
    if (!foes.length) { head.replaceChildren(el('p', {}, rows.length ? 'None of these creatures has anything to fight with yet. Give them a statblock or a challenge rating.' : 'Add a creature first, then test the fight.')); [tiles, detail, ifs, chart].forEach((n) => n.replaceChildren()); return; }
    const main = tally(stage(base));
    [ifs, chart].forEach((n) => n.replaceChildren());
    if (!await roll(main, FIGHTS, seed, id, () => drawMain(main, false))) return;
    drawMain(main, true);
    // the same fight with one thing changed
    const most = foes.slice().sort((a, b) => b.count - a.count)[0], total = foes.reduce((s, f) => s + f.count, 0), more = (d) => foes.map((f) => (f === most ? { ...f, count: f.count + d } : f)), one = foes.length > 1 ? most.creature.name : 'creature';
    const changes = [
      // which of them can't make it matters, so a real party gets a line each
      ...(base.party.length < 2 ? [] : set.who === 'own' ? base.party.slice(0, 6) : base.party.slice(-1)).map((m) => [`Without ${set.who === 'own' ? m.name : `the ${m.name.toLowerCase()}`}`, { party: base.party.filter((x) => x !== m) }]),
      total > 1 ? [`One ${one} fewer`, { foes: more(-1).filter((f) => f.count > 0) }] : null,
      total < 40 ? [`One ${one} more`, { foes: more(1) }] : null,
      base.worn ? ['The party is rested', { worn: false }] : ['The party is already worn down', { worn: true }],
      base.harsh ? null : ['The foes play to kill', { harsh: true }],
    ].filter(Boolean), shown = changes.map(([label]) => [label, null]);
    drawIfs(shown);
    for (let i = 0; i < changes.length; i++) {
      const c = tally(stage({ ...base, ...changes[i][1] }));
      if (!await roll(c, WHAT_IF, seed, id)) return;
      shown[i][1] = sum(c); drawIfs(shown);
    }
    const points = [], at = Math.round(levels.reduce((a, b) => a + b, 0) / levels.length);
    for (let level = 1; level <= 20; level++) {
      const c = tally(stage({ ...base, party: templateParty(Array(levels.length).fill(level), set.gear) }));
      if (!await roll(c, PER_LEVEL, seed, id)) return;
      points.push({ level, r: sum(c) });
      drawChart(points, levels.length, at);
    }
  }

  // ---- window ----
  const back = document.activeElement;
  const close = () => { job++; overlay.remove(); document.removeEventListener('keydown', onKey, true); back?.focus?.(); };
  const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
  const shut = el('button', { type: 'button', class: 'primary', onclick: close }, 'Close');
  const overlay = el('div', { class: 'overlay', onclick: (ev) => { if (ev.target === overlay) close(); } },
    el('div', { class: 'dialog fight-test', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fight-test-title' },
      el('h3', { id: 'fight-test-title' }, enc ? '🎲 Test this fight' : `🎲 Test ${about.name || about.stat?.name || 'this creature'}`),
      el('p', { class: 'muted small' }, 'The app fights this a thousand times with dice and shows how it tends to go. Only you see this, and nothing is saved to the entry.'),
      controls, head, tiles, detail, ifs, chart, fine,
      el('div', { class: 'row', style: 'justify-content:flex-end;margin-top:12px' }, shut)));
  drawControls();
  document.addEventListener('keydown', onKey, true);
  document.body.append(overlay);
  shut.focus({ preventScroll: true });
  head.replaceChildren(el('span', { class: 'muted' }, 'Rolling…'));
  start();
}
