// The Call of Cthulhu investigator creator: the wizard steps for
// views/create.js. Rules and checks live in cocrules.js; this file only draws
// them. Its data is names and numbers from systems/coc7.json, never rules
// text, and the 🎲 prompts are our own (cocideas.js).

import { el, toast } from '../util.js';
import { randomName } from '../names.js';
import { familiarHtml } from './familiar.js';
import { withSkillBases } from './cocskills.js';
import { field, input, area, refocus, plural, radios } from './creatorui.js';
import { IDEAS, GEAR } from './cocideas.js';
import * as R from './cocrules.js';

const { CHARS, CHAR_NAMES } = R;
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const half = (v) => Math.floor(v / 2), fifth = (v) => Math.floor(v / 5);
const signed = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;
const listing = (names) => names.join(', ').replace(/, (?=[^,]*$)/, ' and ');
const article = (word) => (/^[aeiou]/i.test(word) ? 'An' : 'A');
const number = (value, onInput, attrs = {}) => el('input', { type: 'number', value: value ?? '', placeholder: '–', oninput: (ev) => onInput(ev.target.value === '' ? null : Number(ev.target.value)), ...attrs });

/** Drafts saved by the older creator kept whole occupations and other keys. */
function tidy(d) {
  if (d.occupation && typeof d.occupation === 'object') {
    d.occupation = d.occupation.name;
    if (d.characteristics) Object.assign(d, { base: { ...d.characteristics }, method: 'manual', ageEffects: false });
    for (const k of ['characteristics', 'charLog', 'occAlloc', 'occPicks', 'persAlloc', 'creditRating']) delete d[k];
  }
  d.era ||= '1920s';
  d.age ??= 30;
  d.method ||= 'quick';
  d.skillMethod ||= 'points';
  for (const k of ['base', 'loss', 'picks', 'occ', 'personal', 'quick', 'backstory']) d[k] ??= {};
  for (const k of ['eduChecks', 'boosts', 'weapons']) d[k] ??= [];
  return d;
}

const nameStyle = (d) => `person-${R.isModern(d.era) ? 'modern' : '1920s'}${/^\s*(f|w)/i.test(d.sex || '') ? '-f' : /^\s*m/i.test(d.sex || '') ? '-m' : ''}`;
const forgetAge = (d) => { d.loss = {}; d.eduChecks = []; };
const forgetOccupation = (d) => { d.picks = {}; d.occ = {}; d.quick = {}; d.credit = null; d.occupationTitle = ''; };

// ---------- one press, whole investigator ----------

const LATER = ['base', 'loss', 'eduChecks', 'luck', 'picks', 'occ', 'credit', 'quick', 'personal', 'boosts', 'weapons', 'gear', 'backstory'];
const snapshot = (d) => JSON.stringify(LATER.map((k) => d[k]));

function buildForMe(d, ctx, occupation = '') {
  if (CHARS.some((k) => d.base[k]) && d.auto !== snapshot(d) && !confirm('Replace the choices you have made in the later steps?')) return;
  if (!d.name?.trim() || d.name === d.autoName) d.name = d.autoName = randomName(nameStyle(d));
  for (const k of [...LATER, 'occupation', 'occupationTitle', 'cash', 'assets', 'spendingLevel', 'keyConnection', 'ageEffects']) delete d[k];
  tidy(d);
  d.method = 'quick';
  if (!d.ageTyped) d.age = 0;
  d.occupation = occupation;
  R.autoInvestigator(d, ctx.data);
  if (!d.ownLanguage?.trim()) d.ownLanguage = 'English';
  for (const k of ['description', 'ideology', 'significantPeople', 'meaningfulLocations', 'treasuredPossessions', 'traits']) d.backstory[k] = pickOne(IDEAS[k]);
  d.gear = [...GEAR[R.isModern(d.era) ? 'Modern' : '1920s']].sort(() => Math.random() - 0.5).slice(0, 5).join('\n');
  d.auto = snapshot(d);
  ctx.go('review');
}

// ---------- steps ----------

const whoStep = {
  key: 'basics', title: 'Investigator',
  render(d, ctx) {
    tidy(d);
    const name = input(d, 'name', 'You can name them later'), quick = el('select', { 'aria-label': 'Occupation for the quick build' },
      el('option', { value: '' }, 'Any occupation'), R.occupationsFor(ctx.data, d.era).filter((o) => !o.custom).map((o) => el('option', {}, o.name)));
    return el('div', {},
      el('p', { class: 'small muted' }, 'Who they are, and when. Only the age matters to the rules; leave the rest for later if you like.'),
      el('div', { class: 'creator-field' }, 'Era', radios('Era', [{ value: '1920s', label: '1920s' }, { value: 'Modern', label: 'Modern day' }], R.isModern(d.era) ? 'Modern' : '1920s', (v) => {
        d.era = v; d.weapons = [];
        if (d.occupation && !R.occupationsFor(ctx.data, v).some((o) => o.name === d.occupation)) { d.occupation = ''; forgetOccupation(d); }
        ctx.update();
      })),
      el('div', { class: 'row' }, field('Name', name),
        el('button', { type: 'button', class: 'ghost', title: 'Suggest a name for this era', 'aria-label': 'Suggest a name', onclick: () => { d.name = name.value = randomName(nameStyle(d)); ctx.changed(); } }, '🎲')),
      el('div', { class: 'v5-fields' },
        field('Age', number(d.age, (v) => { d.age = v; d.ageTyped = true; forgetAge(d); }, { min: 15, max: 89 })),
        field('Player', input(d, 'player', 'Who plays them')),
        field('Sex', input(d, 'sex')), field('Own language', input(d, 'ownLanguage', 'English', { list: 'coc-languages' })),
        field('Residence', input(d, 'residence', 'Where they live now')), field('Birthplace', input(d, 'birthplace'))),
      el('datalist', { id: 'coc-languages' }, R.specNames('Language', ctx.data).map((x) => el('option', { value: x }))),
      el('div', { class: 'choice-detail' }, el('strong', {}, 'In a hurry?'),
        el('p', { class: 'small muted' }, 'Build a complete, legal investigator now, backstory included. Every step stays open for changes.'),
        el('div', { class: 'row' }, quick, el('button', { type: 'button', class: 'primary', onclick: () => buildForMe(d, ctx, quick.value) }, '🎲 Build one for me'))));
  },
  validate: (d, ctx) => (R.ageBracket(ctx.data, d.age) ? null : 'Investigators start between 15 and 89 years old.'),
};

function derivedLine(d, data) {
  const c = R.finalChars(d, data);
  if (CHARS.some((k) => !c[k])) return el('span', { class: 'small muted' }, 'Hit points, sanity and the rest appear once all eight are set.');
  const x = R.derive({ characteristics: c, age: d.age, ageEffects: R.usesAge(d) }, data);
  return [['Hit points', x.hpMax], ['Magic points', x.mpMax], ['Sanity', x.sanStart], ['Move', x.move], ['Damage bonus', x.damageBonus], ['Build', x.build], ['Dodge', x.dodge]]
    .map(([k, v]) => el('span', { class: 'coc-chip' }, el('span', { class: 'muted' }, k), ' ', el('strong', {}, String(v))));
}

const charStep = {
  key: 'chars', title: 'Characteristics',
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, refreshers = [], refresh = () => { for (const f of refreshers) f(); };
    const set = (k, v) => { if (v) d.base[k] = v; else delete d.base[k]; forgetAge(d); };
    const live = (node, draw) => { const f = () => node.replaceChildren(...[draw()].flat().filter((x) => x != null && x !== false)); refreshers.push(f); f(); return node; };

    const setMethod = (m) => {
      if (m === d.method) return;
      d.method = m; forgetAge(d); d.pen = null;
      if (m === 'quick' || m === 'roll') d.base = {};
      if (m === 'points') d.base = Object.fromEntries(CHARS.map((k) => [k, 50]));
      ctx.update();
    };
    const wrap = el('div', {}, radios('How to set characteristics', R.METHODS.map(([value, label]) => ({ value, label })), d.method, setMethod),
      el('p', { class: 'small muted' }, {
        quick: `Place ${data.quickCharacteristics.join(', ')}. Pick a value, then click where it goes; click a placed value to take it back.`,
        roll: 'STR, CON, DEX, APP and POW roll 3D6 × 5; SIZ, INT and EDU roll (2D6 + 6) × 5.',
        points: `Share ${data.pointPool} points between all eight, each from ${data.pointPoolRange[0]} to ${data.pointPoolRange[1]}.`,
        manual: 'For dice rolled at the table, or an investigator you already have. Type each characteristic as it was before any changes for age.',
      }[d.method]));

    let pen = null;
    if (d.method === 'quick') {
      const left = new Map();
      for (const v of data.quickCharacteristics) left.set(v, (left.get(v) || 0) + 1);
      for (const k of CHARS) if (left.has(d.base[k])) left.set(d.base[k], left.get(d.base[k]) - 1);
      pen = left.get(d.pen) > 0 ? d.pen : [...left].find(([, n]) => n > 0)?.[0] ?? null;
      wrap.append(el('div', { class: 'v5-pens', role: 'radiogroup', 'aria-label': 'Value to place' }, [...left].map(([v, n]) => el('button', {
        type: 'button', role: 'radio', class: `v5-pen${pen === v ? ' on' : ''}`, 'aria-checked': String(pen === v), disabled: n <= 0, onclick: () => { d.pen = v; ctx.update(); },
      }, el('strong', {}, v), el('span', { class: 'small' }, `${n} left`)))));
    }

    const after = (k) => {
      const v = d.base[k], f = R.finalChars(d, data)[k];
      return v ? [el('span', {}, `${half(f)} / ${fifth(f)}`), f !== v ? el('span', { class: 'v5-why' }, `${f} at age ${d.age}`) : null] : ['–'];
    };
    wrap.append(el('div', { class: 'coc-chars' }, CHARS.map((k) => {
      const v = d.base[k], head = el('span', { class: 'coc-char-name' }, el('strong', {}, k), ' ', el('span', { class: 'muted' }, CHAR_NAMES[k]));
      const foot = live(el('span', { class: 'small muted' }), () => after(k));
      if (d.method === 'quick') return el('button', {
        type: 'button', class: `coc-char${v ? ' on' : ''}`, 'data-char': k,
        'aria-label': v ? `${CHAR_NAMES[k]}: ${v}. Press to take it back.` : `${CHAR_NAMES[k]}: empty. Press to place ${pen ?? 'nothing, all values are placed'}.`,
        onclick: () => { set(k, v ? null : pen); if (v) d.pen = v; ctx.update(); refocus(`[data-char="${k}"]`); },
      }, head, el('span', { class: 'coc-char-v' }, v || (pen ? `+${pen}` : '–')), foot);
      if (d.method === 'roll') return el('div', { class: `coc-char${v ? ' on' : ''}` }, head, el('span', { class: 'coc-char-v' }, v || '–'), foot);
      const box = number(v, (n) => { set(k, n); refresh(); }, { min: 1, max: 99, step: 5, 'aria-label': CHAR_NAMES[k] });
      const step = (by) => () => { const n = Math.max(1, Math.min(99, (Number(d.base[k]) || 0) + by)); box.value = n; set(k, n); refresh(); ctx.changed(); };
      return el('div', { class: 'coc-char on' }, head, el('span', { class: 'coc-step' },
        el('button', { type: 'button', class: 'small', 'aria-label': `Lower ${CHAR_NAMES[k]} by 5`, onclick: step(-5) }, '−'), box,
        el('button', { type: 'button', class: 'small', 'aria-label': `Raise ${CHAR_NAMES[k]} by 5`, onclick: step(5) }, '+')), foot);
    })));

    const status = live(el('span', { class: 'small', role: 'status' }), () => {
      const err = R.characteristicsError(d, data), next = err ? '' : R.ageError(d, data);
      return [el('span', { class: err ? 'muted' : 'v5-ok' }, err || '✓ All eight are set'), next ? el('span', { class: 'muted' }, ` Next: ${next}`) : null];
    });
    wrap.append(el('div', { class: 'row v5-status' }, status, el('span', { class: 'spacer' }),
      d.method === 'quick' ? el('button', { type: 'button', class: 'ghost small', title: 'Places the values, best ones where most occupations need them', onclick: () => { R.autoCharacteristics(d, data); d.luck ||= R.rollLuck(null).luck; ctx.update(); } }, '🎲 Place them for me') : null,
      d.method === 'roll' ? el('button', { type: 'button', class: CHARS.some((k) => d.base[k]) ? 'ghost small' : 'primary', onclick: () => { d.base = R.rollCharacteristics(data); forgetAge(d); ctx.update(); } }, CHARS.some((k) => d.base[k]) ? '🎲 Roll again' : '🎲 Roll all eight') : null,
      d.method === 'quick' || d.method === 'manual' ? el('button', { type: 'button', class: 'ghost small', onclick: () => { d.base = {}; forgetAge(d); ctx.update(); } }, 'Clear') : null));

    // ---- age and luck ----
    const w = R.ageWork(d, data), b = w.bracket;
    const plain = b && !b.deduct && !b.eduChecks && !b.app && !b.edu && !b.mov;
    wrap.append(el('h3', {}, `Age ${d.age}`));
    if (b && !plain) {
      wrap.append(el('label', { class: 'small coc-check' }, el('input', { type: 'checkbox', checked: w.on, onchange: (ev) => { d.ageEffects = ev.target.checked; forgetAge(d); ctx.update(); } }),
        ` Apply the changes for age${d.method === 'quick' ? ' (quick-fire investigators usually skip them)' : ''}`));
      const facts = [b.edu && `EDU ${signed(b.edu)}`, b.app && `APP ${signed(b.app)}`, b.mov && `Move ${signed(b.mov)}`].filter(Boolean);
      if (w.on && facts.length) wrap.append(el('p', { class: 'small' }, `At this age: ${facts.join(' · ')}.`));
      if (w.on && w.need) {
        const left = live(el('strong', {}), () => { const n = w.need - R.ageWork(d, data).used; return n > 0 ? `${n} points left to take` : n < 0 ? `${-n} points too many` : '✓ Done'; });
        wrap.append(el('div', { class: 'small' }, `Take ${w.need} points in total from ${listing(w.pool)}. `, left),
          el('div', { class: 'coc-losses' }, w.pool.map((k) => {
            const box = number(d.loss[k] || 0, (n) => { d.loss[k] = Math.max(0, n || 0); refresh(); }, { min: 0, max: 80, step: 5, 'aria-label': `Points taken from ${CHAR_NAMES[k]}` });
            const by = (n) => () => { d.loss[k] = Math.max(0, (Number(d.loss[k]) || 0) + n); box.value = d.loss[k]; refresh(); ctx.changed(); };
            return el('span', { class: 'coc-step' }, el('strong', {}, k), el('button', { type: 'button', class: 'small', 'aria-label': `Take 5 fewer from ${CHAR_NAMES[k]}`, onclick: by(-5) }, '−'), box,
              el('button', { type: 'button', class: 'small', 'aria-label': `Take 5 more from ${CHAR_NAMES[k]}`, onclick: by(5) }, '+'));
          })));
      }
      if (w.on && w.checks) wrap.append(el('div', { class: 'row small' },
        el('button', { type: 'button', class: w.rolled.length ? 'ghost small' : 'small', disabled: !d.base.EDU, onclick: () => { d.eduChecks = R.rollEduChecks(d, data); ctx.update(); } }, `🎲 Roll ${plural(w.checks, 'EDU improvement check')}`),
        w.rolled.map((r) => el('span', { class: `coc-chip${r.gain ? ' v5-ok' : ''}` }, r.gain ? `${r.roll} over ${r.before}: +${r.gain}` : `${r.roll} against ${r.before}: no change`))));
    }
    const luck = number(d.luck, (v) => { d.luck = v; refresh(); }, { min: 1, max: 99, 'aria-label': 'Luck' });
    wrap.append(el('div', { class: 'row small', style: 'margin-top:10px' }, el('strong', {}, 'Luck'), luck,
      el('button', { type: 'button', class: 'ghost small', onclick: () => {
        const r = R.rollLuck(w.on ? b : null);
        d.luck = luck.value = r.luck; refresh(); ctx.changed();
        if (r.rolls.length > 1) toast(`Luck: rolled ${r.rolls.join(' and ')}, kept ${r.luck}`);
      } }, `🎲 3D6 × 5${w.on && b?.luckBestOfTwo ? ', best of two' : ''}`)),
      live(el('div', { class: 'coc-derived' }), () => derivedLine(d, data)));
    return wrap;
  },
  validate: (d, ctx) => R.characteristicsError(d, ctx.data) || R.ageError(d, ctx.data),
};

/** "Accounting, a Science, 2 interpersonal skills, any 2" for a card. */
const skillLine = (occ) => occ.skills.map((s) => (typeof s === 'string' ? s.replace(' (any)', ' (your choice)')
  : s.any ? `any ${s.any}` : s.choose === 1 ? s.label : `${s.choose} ${s.label}`)).join(', ');

const occView = { text: '', group: '', sort: 'name' }; // what the occupation list shows; not part of the draft
const occupationStep = {
  key: 'occupation', title: 'Occupation',
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, chars = R.finalChars(d, data), occ = R.occupationOf(d, data), list = R.occupationsFor(data, d.era);
    const pick = (o) => { if (o.name !== d.occupation) { forgetOccupation(d); d.occupation = o.name; } ctx.update(); };
    const grid = el('div', { class: 'choice-grid v5-cards coc-occupations' });
    const draw = () => {
      const q = occView.text.trim().toLowerCase();
      const rows = list.filter((o) => (!occView.group || o.group === occView.group) && (!q || `${o.name} ${skillLine(o)}`.toLowerCase().includes(q)));
      if (occView.sort === 'points') rows.sort((a, b) => R.occupationPoints(b, chars) - R.occupationPoints(a, chars));
      grid.replaceChildren(...rows.map((o) => el('button', { type: 'button', class: `choice-card${o === occ ? ' selected' : ''}`, 'aria-pressed': String(o === occ), onclick: () => pick(o) },
        el('strong', {}, o.name), el('span', { class: 'small' }, `${R.occupationPoints(o, chars)} points · Credit Rating ${o.creditRating.join('–')}`),
        el('span', { class: 'muted small' }, o.custom ? 'Name the job yourself and choose all eight skills.' : skillLine(o)))));
      if (!rows.length) grid.append(el('p', { class: 'muted small' }, 'No occupation matches. Try a skill name, or make your own.'));
    };
    const search = el('input', { type: 'search', placeholder: 'Find an occupation or a skill', value: occView.text, 'aria-label': 'Find an occupation or a skill', oninput: (ev) => { occView.text = ev.target.value; draw(); } });
    const group = el('select', { 'aria-label': 'Kind of work', onchange: (ev) => { occView.group = ev.target.value; draw(); } }, el('option', { value: '' }, 'Every kind of work'), [...new Set(list.map((o) => o.group))].sort().map((g) => el('option', {}, g)));
    group.value = occView.group; if (group.selectedIndex < 0) { occView.group = ''; group.value = ''; }
    const sort = el('select', { 'aria-label': 'Order', onchange: (ev) => { occView.sort = ev.target.value; draw(); } }, el('option', { value: 'name' }, 'A to Z'), el('option', { value: 'points' }, 'Most points first'));
    sort.value = occView.sort;
    draw();
    return el('div', {},
      occ ? el('div', { class: 'choice-detail coc-chosen' }, el('strong', {}, occ.name),
        el('p', { class: 'small' }, `${R.occupationPoints(occ, chars)} occupation points (${R.formulaLabel(occ)}). Credit Rating ${occ.creditRating.join(' to ')}.`),
        el('p', { class: 'small muted' }, `Skills: ${skillLine(occ)}.`),
        field(occ.custom ? 'What is the job called?' : 'Shown on the sheet as', input(d, 'occupationTitle', occ.custom ? 'Lighthouse keeper' : occ.name))) : el('p', { class: 'small muted' }, 'The points shown are what each job gives this investigator’s characteristics.'),
      el('div', { class: 'row choice-filters' }, search, group, sort,
        el('button', { type: 'button', class: 'ghost small', title: 'Pick one at random', onclick: () => pick(pickOne(list.filter((o) => !o.custom))) }, '🎲 Surprise me')), grid);
  },
  validate(d, ctx) {
    const occ = R.occupationOf(d, ctx.data);
    return !occ ? 'Pick an occupation.' : occ.custom && !d.occupationTitle?.trim() ? 'Name the occupation.' : null;
  },
};

// ---------- choosing and paying for skills ----------

const specLists = (data) => Object.keys(data.specialisms).map((g, i) => el('datalist', { id: `coc-spec-${i}` }, R.specNames(g, data).map((s) => el('option', { value: s }))));
const specList = (group, data) => `coc-spec-${Object.keys(data.specialisms).indexOf(group)}`;

/** Options for "any skill": plain skills, then specialisms, then the rare ones. */
function skillOptions(data, era, taken, current) {
  const free = R.freeRefs(data, era), opt = (n) => el('option', { value: n, disabled: taken.has(n) && n !== current }, n.replace(' (any)', '…'));
  return [el('optgroup', { label: 'Skills' }, free.plain.map(opt)), el('optgroup', { label: 'With a specialty' }, free.groups.map(opt)), el('optgroup', { label: 'Uncommon' }, free.uncommon.map(opt))];
}

/** The control that settles one of the occupation's eight skills. */
function slotControl(slot, d, ctx, taken, renamed) {
  const data = ctx.data, single = slot.refs?.length === 1, ref = R.slotRef(slot, d), group = / \(any\)$/.test(ref) ? R.groupOf(ref) : '';
  if (single && !group) return el('span', {}, ref);
  const parts = [];
  if (single) parts.push(el('span', {}, group));
  else {
    const sel = el('select', { 'aria-label': `Choose ${slot.label}`, 'data-slot': slot.key, onchange: (ev) => { renamed(() => { d.picks[slot.key] = { ref: ev.target.value, spec: '' }; }); ctx.update(); refocus(`[data-slot="${slot.key}"]`); } },
      el('option', { value: '' }, slot.refs ? `Choose: ${slot.label}` : 'Choose any skill'),
      slot.refs ? slot.refs.map((r) => el('option', { value: r, disabled: taken.has(r) && r !== ref }, r.replace(' (any)', '…'))) : skillOptions(data, d.era, taken, ref));
    sel.value = ref;
    parts.push(sel);
  }
  if (group) parts.push(el('input', { value: d.picks[slot.key]?.spec || '', placeholder: group === 'Language' ? 'Which language?' : 'Which kind?', list: specList(group, data), 'aria-label': `${group}: which one?`,
    oninput: (ev) => renamed(() => { d.picks[slot.key] = { ref, spec: ev.target.value }; }), onchange: () => ctx.update() }));
  return el('span', { class: 'coc-pick' }, parts);
}

const occSkillStep = {
  key: 'occskills', title: 'Occupation skills',
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, occ = R.occupationOf(d, data);
    if (!occ) return el('p', { class: 'notice' }, 'Pick an occupation first.');
    R.prune(d, data);
    const chars = R.finalChars(d, data), quick = d.skillMethod === 'quick', budget = R.occupationPoints(occ, chars), [lo, hi] = occ.creditRating;
    if (!quick && d.credit == null) d.credit = lo;
    const slots = R.slotsOf(occ), taken = new Set(slots.map((s) => R.slotName(s, d, data)).filter(Boolean));
    const refreshers = [], refresh = () => { for (const f of refreshers) f(); };
    const bar = el('div', { class: 'v5-budget', role: 'status' }), note = el('p', { class: 'small', role: 'status' });
    refreshers.push(() => {
      if (quick) { const left = [...R.quickLeft(d, data)].filter(([, n]) => n > 0); bar.replaceChildren(left.length ? `Still to place: ${left.map(([v, n]) => Array(n).fill(v).join(', ')).join(', ')}` : '✓ Every value is placed'); }
      else { const left = budget - R.occupationSpent(d); bar.replaceChildren(`${budget} occupation points`, el('span', { class: left === 0 ? 'v5-ok' : left < 0 ? 'coc-over' : '' }, left < 0 ? `${-left} too many` : left ? `${left} left` : '✓ all spent')); }
      const err = R.occupationError(d, data);
      note.className = `small ${err ? 'muted' : 'v5-ok'}`; note.textContent = err || '✓ Occupation skills are done';
    });

    const rows = slots.map((slot) => {
      const base = el('span', { class: 'muted' }), total = el('strong', {});
      const nameNow = () => R.slotName(slot, d, data);
      // when a pick changes name, its points follow it
      const renamed = (change) => {
        const before = nameNow(); change(); const now = nameNow();
        for (const map of [d.occ, d.quick]) if (before && before !== now && map[before] != null) { if (now) map[now] = map[before]; delete map[before]; }
        refresh();
      };
      let control;
      if (quick) {
        const name = nameNow(), left = R.quickLeft(d, data), mine = d.quick[name];
        control = el('select', { 'aria-label': `Value for ${name || slot.label}`, disabled: !name, onchange: (ev) => { d.quick[name] = Number(ev.target.value) || 0; ctx.update(); } },
          el('option', { value: '' }, '–'), [...left].map(([v, n]) => el('option', { value: v, disabled: n <= 0 && v !== mine }, `${v}%`)));
        control.value = mine || '';
      } else control = number(d.occ[nameNow()] ?? null, (v) => { const n = nameNow(); if (n) d.occ[n] = v || 0; refresh(); }, { min: 0, max: 99, step: 5, disabled: !nameNow(), placeholder: '0', 'aria-label': `Points for ${nameNow() || slot.label}` });
      refreshers.push(() => {
        const n = nameNow(), b = n ? R.baseOf(n, chars, data) : null;
        base.textContent = b == null ? '' : `${b}`;
        total.textContent = b == null ? '' : `${quick ? d.quick[n] || b : b + (Number(d.occ[n]) || 0) + (Number(d.personal[n]) || 0)}%`;
        control.disabled = !n;
      });
      return el('div', { class: 'coc-row' }, slotControl(slot, d, ctx, taken, renamed), base, control, total);
    });

    // Credit Rating comes out of the same pot
    const standard = el('span', { class: 'muted small' }), creditTotal = el('strong', {});
    let credit;
    if (quick) {
      credit = el('select', { 'aria-label': 'Credit Rating', onchange: (ev) => { d.quick['Credit Rating'] = ev.target.value === '' ? '' : Number(ev.target.value); ctx.update(); } }, el('option', { value: '' }, '–'), R.quickCreditOptions(occ, data).map((v) => el('option', { value: v }, `${v}%`)));
      credit.value = d.quick['Credit Rating'] ?? '';
    } else credit = number(d.credit, (v) => { d.credit = v || 0; refresh(); }, { min: lo, max: hi, 'aria-label': 'Credit Rating' });
    refreshers.push(() => { const m = R.moneyFor(data, d.era, R.creditOf(d)); standard.textContent = ` ${lo} to ${hi}${m ? ` · ${m.label.toLowerCase()}, ${m.cash} cash` : ''}`; creditTotal.textContent = `${R.creditOf(d)}%`; });
    refresh();

    return el('div', {}, specLists(data),
      radios('How to set skills', [{ value: 'points', label: 'Spend points' }, { value: 'quick', label: 'Quick values', note: data.quickSkills.occupation.join(' ') }], d.skillMethod, (v) => { d.skillMethod = v; ctx.update(); }),
      el('p', { class: 'small muted' }, quick ? 'Give each occupation skill and Credit Rating one of the nine values. They replace the starting value.' : `${article(occ.name)} ${occ.name.toLowerCase()} has ${budget} points (${R.formulaLabel(occ)}) for these eight skills and Credit Rating.`),
      bar, el('div', { class: 'coc-rows' }, el('div', { class: 'coc-row coc-head small muted' }, el('span', {}, 'Skill'), el('span', {}, 'Base'), el('span', {}, quick ? 'Value' : 'Points'), el('span', {}, 'Total')),
        rows, el('div', { class: 'coc-row' }, el('span', {}, 'Credit Rating', standard), el('span', { class: 'muted' }, '0'), credit, creditTotal)),
      note,
      el('div', { class: 'row' },
        taken.size < slots.length ? el('button', { type: 'button', class: 'small', onclick: () => { R.autoPicks(d, data); ctx.update(); } }, '🎲 Choose the open skills for me') : null,
        el('button', { type: 'button', class: 'small', onclick: () => { R.autoPicks(d, data); R.autoOccupation(d, data); ctx.update(); } }, quick ? '🎲 Place the values for me' : '🎲 Spend the points for me'),
        el('button', { type: 'button', class: 'ghost small', onclick: () => { d.occ = {}; d.quick = {}; d.credit = lo; ctx.update(); } }, 'Clear'), el('span', { class: 'spacer' }),
        quick ? null : el('label', { class: 'small', title: 'Some tables cap starting skills, often at 75%' }, 'Highest starting skill ', number(d.cap, (v) => { d.cap = v; refresh(); }, { min: 40, max: 99, placeholder: '99', class: 'v5-num' }), '%')));
  },
  validate: (d, ctx) => R.occupationError(d, ctx.data),
};

const personalStep = {
  key: 'personal', title: 'Personal interests',
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, chars = R.finalChars(d, data), quick = d.skillMethod === 'quick';
    R.prune(d, data);
    const occNames = new Set(R.occupationSkills(d, data).map((r) => r.name).filter(Boolean)), free = R.freeRefs(data, d.era);
    const mine = quick ? d.boosts : Object.keys(d.personal), budget = R.personalBudget(d, data);
    const names = [...new Set([...free.plain, ...(quick ? [] : occNames), ...mine])].filter((n) => !quick || !occNames.has(n)).sort((a, b) => a.localeCompare(b));
    const bar = el('div', { class: 'v5-budget', role: 'status' }), refreshers = [], refresh = () => { for (const f of refreshers) f(); };
    refreshers.push(() => {
      const want = quick ? data.quickSkills.personal : budget, left = want - (quick ? d.boosts.length : R.personalSpent(d));
      bar.replaceChildren(quick ? `${want} skills to raise by ${data.quickSkills.personalBonus}` : `${want} personal interest points`, el('span', { class: left === 0 ? 'v5-ok' : left < 0 ? 'coc-over' : '' }, left < 0 ? `${-left} too many` : left ? `${left} left` : '✓ done'));
    });
    const now = (n) => R.baseOf(n, chars, data) + (quick ? 0 : occNames.has(n) ? Number(d.occ[n]) || 0 : 0);
    const cells = names.map((n) => {
      const total = el('strong', {}), typed = !free.plain.includes(n) && !occNames.has(n);
      refreshers.push(() => { const v = now(n) + (quick ? (d.boosts.includes(n) ? data.quickSkills.personalBonus : 0) : Number(d.personal[n]) || 0); total.textContent = `${v}%`; });
      const label = el('span', { class: 'coc-cell-name', title: occNames.has(n) ? 'An occupation skill' : null }, occNames.has(n) ? '● ' : '', n);
      if (quick) return el('label', { class: `coc-cell${d.boosts.includes(n) ? ' on' : ''}` }, el('input', { type: 'checkbox', checked: d.boosts.includes(n), disabled: !d.boosts.includes(n) && d.boosts.length >= data.quickSkills.personal,
        onchange: (ev) => { d.boosts = ev.target.checked ? [...d.boosts, n] : d.boosts.filter((x) => x !== n); ctx.update(); } }), label, total);
      return el('div', { class: `coc-cell${d.personal[n] ? ' on' : ''}` }, label,
        number(d.personal[n] || null, (v) => { if (v) d.personal[n] = v; else if (typed) d.personal[n] = 0; else delete d.personal[n]; refresh(); }, { min: 0, max: 99, step: 5, placeholder: '0', 'aria-label': `Points for ${n}` }), total,
        typed ? el('button', { type: 'button', class: 'ghost small', 'aria-label': `Remove ${n}`, onclick: () => { delete d.personal[n]; ctx.update(); } }, '✕') : null);
    });
    refresh();

    const refs = [...free.groups, ...free.uncommon], which = el('select', { 'aria-label': 'Skill to add' }, refs.map((r) => el('option', { value: r }, r.replace(' (any)', '…'))));
    const spec = el('input', { placeholder: 'Which kind?', 'aria-label': 'Which kind?' });
    const sync = () => { const open = / \(any\)$/.test(which.value); spec.hidden = !open; if (open) spec.setAttribute('list', specList(R.groupOf(which.value), data)); };
    which.onchange = () => { spec.value = ''; sync(); };
    sync();
    const add = () => {
      const name = R.refName(which.value, spec.value, data);
      if (!name) { toast('Say which kind, like French or Biology.'); spec.focus(); return; }
      if (quick) { if (!occNames.has(name) && !d.boosts.includes(name) && d.boosts.length < data.quickSkills.personal) d.boosts.push(name); } else d.personal[name] ??= 0;
      ctx.update();
    };
    return el('div', {}, specLists(data),
      el('p', { class: 'small muted' }, quick ? 'Four skills outside the job, each 20 above its starting value.' : 'INT × 2 points for anything the job doesn’t cover. ● marks occupation skills, which you may raise further. Cthulhu Mythos and Credit Rating can’t be bought here.'),
      bar, el('div', { class: 'coc-cells' }, cells),
      el('div', { class: 'row' }, el('span', { class: 'small' }, 'Add a skill'), which, spec, el('button', { type: 'button', class: 'small', onclick: add }, '+ Add'), el('span', { class: 'spacer' }),
        el('button', { type: 'button', class: 'small', onclick: () => { R.autoPersonal(d, data); ctx.update(); } }, '🎲 Choose for me'),
        el('button', { type: 'button', class: 'ghost small', onclick: () => { d.personal = {}; d.boosts = []; ctx.update(); } }, 'Clear')));
  },
  validate: (d, ctx) => (R.characteristicsError(d, ctx.data) ? 'Set the characteristics first.' : R.personalError(d, ctx.data)),
};

const gearStep = {
  key: 'gear', title: 'Money & gear', optional: true,
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, credit = R.creditOf(d), money = R.moneyFor(data, d.era, credit) || {};
    const sheet = { characteristics: R.finalChars(d, data), skills: R.skillTable(d, data) };
    const trained = new Set(sheet.skills.map((s) => s.name)), groups = [...new Set(data.weapons.map((w) => w.skill))];
    const gear = area(d, 'gear', 'One thing per line', 6);
    const addGear = (name) => { const lines = gear.value.split('\n').filter((x) => x.trim()); if (!lines.includes(name)) lines.push(name); d.gear = gear.value = lines.join('\n'); ctx.changed(); };
    return el('div', {},
      el('h3', {}, 'Money'), el('p', { class: 'small muted' }, `Credit Rating ${credit}: ${(money.label || '').toLowerCase()} in the ${R.isModern(d.era) ? 'modern day' : '1920s'}. Type over a figure to change it.`),
      el('div', { class: 'coc-money' }, field('Cash in hand', input(d, 'cash', money.cash)), field('Spending level', input(d, 'spendingLevel', money.spending)), field('Assets', input(d, 'assets', money.assets))),
      el('h3', {}, 'Weapons'), el('p', { class: 'small muted' }, 'Most investigators carry none. Each one takes its chance to hit from the skill on the sheet.'),
      groups.map((g) => {
        const rows = data.weapons.filter((w) => w.skill === g), pct = R.weaponRow(rows[0], sheet, data).skill;
        return el('details', { class: 'coc-weapons', open: rows.some((w) => d.weapons.includes(w.name)) }, el('summary', {}, `${g} ${pct}%`, trained.has(g) ? el('span', { class: 'v5-ok' }, ' ● trained') : ''),
          rows.map((w) => el('label', { class: 'coc-weapon' }, el('input', { type: 'checkbox', checked: d.weapons.includes(w.name), onchange: (ev) => { d.weapons = ev.target.checked ? [...d.weapons, w.name] : d.weapons.filter((x) => x !== w.name); } }),
            el('span', {}, w.name), el('span', { class: 'small muted' }, [w.damage, w.range, w.ammo && `${w.ammo} shots`, w.malf && `malfunctions on ${w.malf}`].filter(Boolean).join(' · ')))));
      }),
      field('Gear and possessions', gear),
      el('div', { class: 'coc-suggest' }, GEAR[R.isModern(d.era) ? 'Modern' : '1920s'].map((g) => el('button', { type: 'button', class: 'ghost small', onclick: () => addGear(g) }, `+ ${g}`))));
  },
  validate: () => null,
};

const PROMPTS = {
  description: 'What people notice first', ideology: 'What they hold to when everything else goes', significantPeople: 'Who matters, and why', meaningfulLocations: 'Where they go, or can’t go back to',
  treasuredPossessions: 'What they would run into a fire for', traits: 'How a friend would describe them', injuries: 'Old wounds, if any', phobias: 'Usually blank until play fills it in',
  tomes: 'Usually blank at the start', encounters: 'Usually blank at the start', story: 'Anything longer: how they got here',
};
const backstoryStep = {
  key: 'backstory', title: 'Backstory', optional: true,
  render(d, ctx) {
    tidy(d);
    const key = d.keyConnection || '';
    return el('div', {},
      el('p', { class: 'small muted' }, 'A line for each is plenty. Star the one that matters most: that is their key connection, the thing that can pull them back when their sanity slips.'),
      R.BACKSTORY.map(([k, label]) => {
        const box = area(d.backstory, k, PROMPTS[k], k === 'story' ? 5 : 2);
        const canKey = ['ideology', 'significantPeople', 'meaningfulLocations', 'treasuredPossessions', 'traits'].includes(k);
        return el('div', { class: 'coc-story' }, field(label, box), el('div', { class: 'coc-story-tools' },
          IDEAS[k] ? el('button', { type: 'button', class: 'ghost small', title: 'Suggest something', 'aria-label': `Suggest: ${label}`, onclick: () => { d.backstory[k] = box.value = pickOne(IDEAS[k].filter((x) => x !== box.value)); ctx.changed(); } }, '🎲') : null,
          canKey ? el('button', { type: 'button', class: `ghost small${key === k ? ' on' : ''}`, 'aria-pressed': String(key === k), 'aria-label': `Key connection: ${label}`, title: 'Key connection', onclick: () => { d.keyConnection = key === k ? '' : k; ctx.update(); } }, key === k ? '★' : '☆') : null));
      }),
      field('Notes for the sheet', area(d, 'notes', 'Anything else', 2)));
  },
  validate: () => null,
};

const reviewStep = {
  key: 'review', title: 'Review',
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, issues = R.creationIssues(d, data), name = input(d, 'name', 'Investigator’s name');
    const wrap = el('div', {}, el('div', { class: 'row' }, field('Name', name),
      el('button', { type: 'button', class: 'ghost', title: 'Suggest a name for this era', 'aria-label': 'Suggest a name', onclick: () => { d.name = name.value = randomName(nameStyle(d)); ctx.changed(); } }, '🎲')));
    if (issues.length) wrap.append(el('div', { class: 'notice warn' }, el('strong', {}, 'Still to do'), el('ul', {}, issues.map(([step, msg]) => el('li', {}, `${step}: ${msg}`)))));
    else wrap.append(el('div', { class: 'notice' }, 'Everything checks out. Create the character to add the sheet to your world; it stays editable there.'));
    if (d.auto) wrap.append(el('div', { class: 'row' }, el('button', { type: 'button', class: 'ghost small', onclick: () => buildForMe(d, ctx) }, '🎲 Build another'), el('span', { class: 'small muted' }, 'A different investigator with the same era.')));
    if (!issues.length) {
      const preview = el('div', { class: 'v5-preview', inert: '' });
      preview.innerHTML = familiarHtml('coc7', withSkillBases(R.buildInvestigator(d, data), data), { name: d.name || '' });
      wrap.append(el('h3', {}, 'The sheet'), preview);
    }
    return wrap;
  },
  validate: (d) => (String(d.name || '').trim() ? null : 'Give the investigator a name.'),
};

export const wizard = {
  intro: 'An investigator by the 7th-edition book: characteristics, a livelihood, skills, money, and the life they had before all this. Every sum is checked as you go, and any step can be done for you.',
  summary(d, data) {
    tidy(d);
    const c = R.finalChars(d, data), occ = R.occupationOf(d, data), ready = CHARS.every((k) => c[k]);
    const x = ready ? R.derive({ characteristics: c, age: d.age, ageEffects: R.usesAge(d) }, data) : null;
    const quick = d.skillMethod === 'quick', credit = R.creditOf(d), top = ready && occ ? R.skillTable(d, data).filter((s) => s.value > s.base).sort((a, b) => b.value - a.value).slice(0, 4) : [];
    return el('div', {}, el('div', { class: 'creator-kicker' }, 'YOUR INVESTIGATOR'), el('h2', {}, d.name || 'Not yet named'),
      el('p', { class: 'muted small' }, [d.occupationTitle || occ?.name || 'No occupation yet', d.era, d.age ? `age ${d.age}` : ''].filter(Boolean).join(' · ')),
      el('div', { class: 'creator-ability-summary coc-attrs' }, CHARS.map((k) => el('div', {}, el('span', { class: 'muted small' }, k), el('strong', {}, c[k] || '–')))),
      el('dl', { class: 'creator-facts' }, [['Hit points', x?.hpMax ?? '–'], ['Sanity', x?.sanStart ?? '–'], ['Magic points', x?.mpMax ?? '–'], ['Luck', d.luck || '–'], ['Move', x?.move ?? '–'], ['Damage bonus', x?.damageBonus ?? '–'],
        ['Credit Rating', credit || (occ ? occ.creditRating.join('–') : '–')],
        ...(quick || !ready ? [] : [['Occupation points', occ ? `${R.occupationSpent(d)} / ${R.occupationBudget(d, data)}` : '–'], ['Interest points', `${R.personalSpent(d)} / ${R.personalBudget(d, data)}`]]),
      ].map(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))])),
      top.length ? el('p', { class: 'small muted' }, `Best at ${listing(top.map((s) => `${s.name} ${s.value}%`))}`) : null);
  },
  steps: [whoStep, charStep, occupationStep, occSkillStep, personalStep, gearStep, backstoryStep, reviewStep],
  finish(d, ctx) {
    tidy(d);
    for (const step of this.steps) { const err = step.validate?.(d, ctx); if (err) throw new Error(`${step.title}: ${err}`); }
    return { name: d.name.trim(), fields: { Role: 'PC', Species: 'Human', Status: 'Sane, for now' }, data: R.buildInvestigator(d, ctx.data), tags: ['investigator', 'pc'] };
  },
};
