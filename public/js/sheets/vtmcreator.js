// The V5 character creator: the wizard steps for views/create.js. Rules and
// checks live in vtmrules.js; this file only draws them. Data comes from
// systems/vtm5.json (names, levels and dot costs, never rules text), so each
// step links to the community wiki for what a choice does.

import { el, uid } from '../util.js';
import { randomName } from '../names.js';
import { surprisePickButton } from './sheetlib.js';
import { familiarHtml } from './familiar.js';
import { field, input, area, refocus, plural, radios } from './creatorui.js';
import * as R from './vtmrules.js';
import { autoKindred, FORMER_LIVES } from './vtmauto.js';

const dots = (n) => '●'.repeat(Math.max(0, n));
const ring = (n, max) => dots(n) + '○'.repeat(Math.max(0, max - n));
const tag = (text, cls = '') => el('span', { class: `v5-tag${cls ? ` ${cls}` : ''}` }, text);
const srcTag = (data, src) => (src ? tag(data.sources?.[src] || src, 'src') : null);
const wiki = (href, label) => (/^https?:\/\//.test(href || '') ? el('a', { class: 'small', href, target: '_blank', rel: 'noopener' }, label) : null);
const signed = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;

/** Old drafts kept whole data objects; this one keeps names. */
function tidy(d) {
  if (d.clan && typeof d.clan === 'object') d.clan = d.clan.name;
  if (d.predator && typeof d.predator === 'object') d.predator = d.predator.name;
  return d;
}

// ---------- one press, whole vampire ----------

const CHOICES = ['clan', 'clanKind', 'attributes', 'skillDist', 'skills', 'specialties', 'age', 'generation', 'predator', 'predSpecialty', 'predSpecialtyName', 'predDiscipline', 'predChoose', 'predDistribute',
  'thinMerits', 'thinFlaws', 'affinity', 'discPrimary', 'discSecondary', 'powers', 'ritual', 'ceremony', 'merits', 'convictions', 'name', 'concept', 'sect', 'ambition', 'desire', 'appearance', 'trueAge', 'apparentAge', 'dateOfBirth', 'dateOfDeath'];
const chosen = (d) => JSON.stringify(Object.fromEntries(CHOICES.filter((k) => d[k] != null && d[k] !== '').map((k) => [k, d[k]])));

/** d.auto = { from: what the player had chosen themselves, made: what came out }, so
 *  another press starts over from their own choices and asks before undoing later edits. */
function buildForMe(d, ctx) {
  if (d.auto && d.auto.made !== chosen(d) && !confirm('Replace the changes you have made since?')) return;
  const from = d.auto?.from || chosen(d);
  for (const k of CHOICES) delete d[k];
  Object.assign(d, JSON.parse(from), d.quickAge ? { age: d.quickAge } : {});
  autoKindred(d, ctx.data, { life: d.quickLife || '' });
  d.auto = { from, made: chosen(d) };
  ctx.go('review');
}

function hurryBox(d, ctx) {
  const choice = (key, label, any, options) => {
    const select = el('select', { 'aria-label': label, onchange: (ev) => { d[key] = ev.target.value; ctx.changed(); } }, el('option', { value: '' }, any), options.map(([value, text]) => el('option', { value }, text)));
    select.value = d[key] || '';
    return select;
  };
  return el('div', { class: 'choice-detail' }, el('strong', {}, 'In a hurry?'),
    el('p', { class: 'small muted' }, 'Build a complete, legal vampire now, touchstones included. What you have chosen yourself stays, and every step stays open for changes.'),
    el('div', { class: 'row' }, choice('quickAge', 'Age for the quick build', 'Any age', ctx.data.ages.map((a) => [a.key, a.label])),
      choice('quickLife', 'Former life for the quick build', 'Any former life', FORMER_LIVES.map((x) => [x, x])),
      el('button', { type: 'button', class: 'primary', onclick: () => buildForMe(d, ctx) }, '🎲 Build one for me')));
}

// ---------- placing a fixed set of ratings (attributes and skills) ----------

function ratingPlacer({ map, spread, order, pen, setPen, groups, label, fillTwos, ctx, keyName }) {
  const left = R.quotaLeft(map, spread);
  const current = R.nextValue(map, spread, order, pen);
  const pens = el('div', { class: 'v5-pens', role: 'radiogroup', 'aria-label': `${label} rating to place` },
    order.map((v) => el('button', {
      type: 'button', role: 'radio', class: `v5-pen${current === v ? ' on' : ''}`, 'aria-checked': String(current === v),
      disabled: left[v] <= 0, onclick: () => { setPen(v); ctx.update(); },
    }, el('span', { class: 'v5-dots' }, dots(v)), el('span', { class: 'small' }, `${left[v]} left`))));
  const grid = el('div', { class: 'v5-tiles' }, Object.entries(groups).map(([group, keys]) => el('div', { class: 'v5-col' },
    el('div', { class: 'sheet-sec-title' }, R.cap(group)),
    keys.map((k) => {
      const v = Number(map[k]) || 0, shown = keyName(k);
      return el('button', {
        type: 'button', class: `v5-trait${v ? ' on' : ''}`, 'data-trait': k,
        'aria-label': v ? `${shown}: ${v}. Press to clear.` : `${shown}: unrated. Press to give it ${current ?? 'nothing (all placed)'}.`,
        onclick: () => {
          setPen(R.placeValue(map, k, spread, order, current, { fillTwos }));
          ctx.update();
          refocus(`[data-trait="${CSS.escape(k)}"]`);
        },
      }, el('span', {}, shown), el('span', { class: 'v5-dots' }, v ? ring(v, 5) : current ? `+${dots(current)}` : '–'));
    }))));
  return { pens, grid };
}

// ---------- steps ----------

const clanStep = {
  key: 'clan', title: 'Clan',
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, clan = R.clanOf(d, data);
    const pick = (c) => {
      if (clan?.name !== c.name) {
        const untouched = d.auto && d.auto.made === chosen(d);
        d.clan = c.name;
        d.clanKind = c.thinBlood ? 'thin' : c.caitiff ? 'caitiff' : '';
        d.discPrimary = ''; d.discSecondary = ''; d.powers = {}; d.ritual = ''; d.ceremony = '';
        if (!R.agesFor(c, data).some((a) => a.key === d.age)) d.age = '';
        const age = R.ageOf(d, data);
        if (age && !R.generationsFor(age, c).includes(Number(d.generation))) d.generation = R.defaultGeneration(age, c);
        const p = R.predatorOf(d, data);
        if (p && R.predatorStatus(p, d, data)) d.predator = '';
        if (!R.predatorOptional(d, data) && d.predator === 'none') d.predator = '';
        // a new clan after a quick build is the player's own choice for the next one
        if (untouched) d.auto = { from: JSON.stringify({ ...JSON.parse(d.auto.from), clan: d.clan }), made: chosen(d) };
      }
      ctx.update();
    };
    return el('div', {},
      el('p', { class: 'small muted' }, 'Your clan decides the Disciplines you wake with, your bane and the compulsion your Beast drives you to. Caitiff have no clan; thin-bloods are barely Kindred at all.'),
      hurryBox(d, ctx),
      el('div', { class: 'wiz-card-actions' }, surprisePickButton(data.clans, pick)),
      el('div', { class: 'choice-grid v5-cards' }, data.clans.map((c) => el('button', {
        type: 'button', class: `choice-card${clan?.name === c.name ? ' selected' : ''}`, 'aria-pressed': String(clan?.name === c.name), onclick: () => pick(c),
      },
        el('strong', {}, c.name),
        el('span', { class: 'small' }, c.disciplines.join(' · ') || c.note),
        c.compulsion ? el('span', { class: 'muted small' }, `Compulsion: ${c.compulsion}`) : null))),
      clan ? el('div', { class: 'choice-detail' },
        el('strong', {}, clan.name), ' ',
        clan.note ? el('span', { class: 'small' }, clan.note) : el('span', { class: 'small muted' }, `In-clan Disciplines: ${clan.disciplines.join(', ')}.`), ' ',
        wiki(clan.wikiUrl, `Read about the ${clan.name} ↗`)) : null);
  },
  validate: (d, ctx) => (R.clanOf(d, ctx.data) ? null : 'Pick a clan.'),
};

const attributeStep = {
  key: 'attributes', title: 'Attributes',
  render(d, ctx) {
    d.attributes ??= Object.fromEntries(R.ALL_ATTRS.map((a) => [a, 0]));
    const spread = ctx.data.attributeSpread;
    const { pens, grid } = ratingPlacer({
      map: d.attributes, spread, order: R.ATTRIBUTE_ORDER, pen: d.attrPen, setPen: (v) => { d.attrPen = v; },
      groups: R.ATTR_GROUPS, label: 'Attribute', fillTwos: true, ctx, keyName: R.cap,
    });
    const err = R.attributeError(d, ctx.data);
    const a = d.attributes;
    return el('div', {},
      el('p', { class: 'small muted' }, 'One attribute at 4, three at 3, four at 2 and one at 1. Click your strongest first, then your weakest, then the three at 3: the rest fill in at 2. Click a rated attribute to clear it.'),
      pens, grid,
      el('div', { class: 'row v5-status' },
        el('span', { class: `small ${err ? 'muted' : 'v5-ok'}`, role: 'status' }, err || '✓ Spread complete'),
        el('span', { class: 'spacer' }),
        a.stamina ? el('span', { class: 'small' }, `Health ${a.stamina + 3}`) : null,
        a.composure && a.resolve ? el('span', { class: 'small' }, `Willpower ${a.composure + a.resolve}`) : null,
        el('button', { type: 'button', class: 'ghost small', onclick: () => { for (const k of R.ALL_ATTRS) a[k] = 0; d.attrPen = null; ctx.update(); } }, 'Clear all')));
  },
  validate: (d, ctx) => R.attributeError(d, ctx.data),
};

/** Keep the skills step's specialties in line with the skills: one slot per rated Academics/Craft/Performance/Science. */
function syncSpecialties(d, data) {
  d.specialties = (d.specialties || []).filter((sp) => sp.free || (Number(d.skills?.[sp.skill]) > 0 && data.requiredSpecialties.includes(sp.skill)));
  for (const s of data.requiredSpecialties) {
    if (Number(d.skills?.[s]) > 0 && !d.specialties.some((sp) => sp.skill === s && !sp.free)) d.specialties.push({ skill: s, name: '' });
  }
  if (!d.specialties.some((sp) => sp.free)) d.specialties.push({ skill: '', name: '', free: true });
}

/** After a distribution change, drop ratings the new spread has no room for. */
function fitSpread(map, spread) {
  const left = R.quotaLeft(map, spread);
  for (const k of Object.keys(map).reverse()) {
    const v = Number(map[k]) || 0;
    if (!v) continue;
    if (!(v in spread)) map[k] = 0;
    else if (left[v] < 0) { left[v]++; map[k] = 0; }
  }
}

const skillStep = {
  key: 'skills', title: 'Skills',
  render(d, ctx) {
    const data = ctx.data;
    d.skills ??= Object.fromEntries(R.ALL_SKILLS.map((s) => [s, 0]));
    const dists = Object.entries(data.skillDistributions);
    const pickDist = ([key]) => { if (d.skillDist !== key) { d.skillDist = key; fitSpread(d.skills, data.skillDistributions[key].spread); d.skillPen = null; } ctx.update(); };
    const wrap = el('div', {},
      el('p', { class: 'small muted' }, 'Pick how widely your character learned, then place the dots: click a skill to give it the highlighted rating, click it again to clear it.'),
      el('div', { class: 'wiz-card-actions' }, surprisePickButton(dists, pickDist)),
      el('div', { class: 'v5-dists' }, dists.map((choice) => {
        const [key, dist] = choice;
        return el('button', { type: 'button', class: `choice-card${d.skillDist === key ? ' selected' : ''}`, 'aria-pressed': String(d.skillDist === key), onclick: () => pickDist(choice) },
          el('strong', {}, dist.label),
          el('span', { class: 'small' }, Object.entries(dist.spread).sort((a, b) => b[0] - a[0]).map(([v, n]) => `${n} at ${v}`).join(' · ')));
      })));
    const spread = R.skillSpread(d, data);
    if (!spread) return wrap;
    const { pens, grid } = ratingPlacer({
      map: d.skills, spread, order: R.skillOrder(spread), pen: d.skillPen, setPen: (v) => { d.skillPen = v; },
      groups: R.SKILL_GROUPS, label: 'Skill', fillTwos: false, ctx, keyName: (s) => s,
    });
    const err = R.skillError(d, data);
    wrap.append(pens, grid, el('div', { class: 'row v5-status' },
      el('span', { class: `small ${err ? 'muted' : 'v5-ok'}`, role: 'status' }, err || '✓ Skills placed'),
      el('span', { class: 'spacer' }),
      el('button', { type: 'button', class: 'ghost small', onclick: () => { for (const s of R.ALL_SKILLS) d.skills[s] = 0; d.skillPen = null; ctx.update(); } }, 'Clear all')));

    syncSpecialties(d, data);
    const rated = R.ALL_SKILLS.filter((s) => Number(d.skills[s]) > 0);
    const required = d.specialties.filter((sp) => !sp.free);
    const free = d.specialties.find((sp) => sp.free);
    const skillSel = el('select', { onchange: (ev) => { free.skill = ev.target.value; } },
      el('option', { value: '' }, 'Choose a skill…'), rated.map((s) => el('option', { value: s }, s)));
    skillSel.value = rated.includes(free.skill) ? free.skill : '';
    wrap.append(el('h3', {}, 'Specialties'),
      el('p', { class: 'small muted' }, 'Academics, Craft, Performance and Science each come with a specialty of their own once they have a dot. Everyone also gets one free specialty in any skill with dots. Your predator type adds one more later.'),
      ...required.map((sp) => field(`${sp.skill} specialty`, el('input', { value: sp.name, placeholder: sp.skill === 'Craft' ? 'e.g. Carpentry' : sp.skill === 'Performance' ? 'e.g. Piano' : sp.skill === 'Science' ? 'e.g. Chemistry' : 'e.g. History', oninput: (ev) => { sp.name = ev.target.value; } }))),
      el('div', { class: 'row v5-free-spec' }, field('Free specialty: skill', skillSel),
        field('Specialty', el('input', { value: free.name, placeholder: 'e.g. Knives', oninput: (ev) => { free.name = ev.target.value; } }))));
    return wrap;
  },
  validate: (d, ctx) => R.skillError(d, ctx.data) || R.specialtyError(d, ctx.data),
};

const ageStep = {
  key: 'age', title: 'Age & generation',
  render(d, ctx) {
    const data = ctx.data, clan = R.clanOf(d, data);
    const ages = R.agesFor(clan, data), age = R.ageOf(d, data);
    const pickAge = (a) => {
      d.age = a.key;
      if (!R.generationsFor(a, clan).includes(Number(d.generation))) d.generation = R.defaultGeneration(a, clan);
      if (!R.predatorOptional(d, data) && d.predator === 'none') d.predator = '';
      const p = R.predatorOf(d, data);
      if (p && R.predatorStatus(p, d, data)) d.predator = '';
      ctx.update();
    };
    const wrap = el('div', {},
      el('p', { class: 'small muted' }, 'How long have they been dead? Older Kindred start with more experience and thicker blood, but drift further from the mortal world.'),
      el('div', { class: 'v5-dists' }, ages.map((a) => el('button', {
        type: 'button', class: `choice-card${age?.key === a.key ? ' selected' : ''}`, 'aria-pressed': String(age?.key === a.key), onclick: () => pickAge(a),
      },
        el('strong', {}, a.label),
        el('span', { class: 'small' }, a.embraced),
        el('span', { class: 'small muted' }, [`Generation ${R.generationsFor(a, clan).join(' or ')}`, `Blood Potency ${clan?.thinBlood ? 0 : a.bloodPotency}`,
          a.xp ? `${a.xp} XP` : 'No XP', a.advantages ? `+${a.advantages} advantage and +${a.flaws} flaw dots` : '', a.humanity ? `Humanity ${signed(a.humanity)}` : ''].filter(Boolean).join(' · '))))));
    if (clan?.thinBlood) wrap.append(el('p', { class: 'small muted' }, 'Thin-bloods are always childer, 14th to 16th generation, with Blood Potency 0.'));
    if (age) {
      const gens = R.generationsFor(age, clan);
      wrap.append(el('h3', {}, 'Generation'), radios('Generation', gens.map((g) => ({ value: g, label: `${g}th` })), Number(d.generation), (g) => { d.generation = g; ctx.update(); }));
      const bp = R.baseBloodPotency(d, data), fx = R.bloodPotencyFields(bp);
      wrap.append(el('div', { class: 'choice-detail small' },
        el('strong', {}, `Blood Potency ${bp}`),
        el('dl', { class: 'v5-bp' }, [['Blood Surge', fx.bloodSurge], ['Mend', fx.mendAmount], ['Power bonus', fx.powerBonus], ['Rouse re-roll', fx.rouseReroll], ['Bane severity', fx.baneSeverity], ['Feeding penalty', fx.feedingPenalty]]
          .map(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
        el('p', { class: 'muted small' }, 'A Blood Leech predator type thickens the blood by one more dot.')));
    }
    return wrap;
  },
  validate: (d, ctx) => R.ageError(d, ctx.data),
};

const specText = (p) => p.specialties.map((s) => `${s.skill} (${s.name || s.hint})`).join(' or ');
const discText = (p) => p.disciplines.map((x) => (typeof x === 'string' ? x : `${x.name} (${x.clans.join('/')})`)).join(' or ');
const flawMark = (g) => (g.flaw ? ' (flaw)' : '');
function grantText(g) {
  if (g.choose) return g.choose.map((o) => `${R.grantLabel(o)} ${dots(o.dots)}${flawMark(o)}`).join(' or ');
  if (g.distribute) return `${g.distribute} dots between ${g.label || g.among.join(' and ')}${flawMark(g)}`;
  return `${R.grantLabel(g)} ${dots(g.dots)}${flawMark(g)}`;
}

function predatorDetail(d, ctx, p) {
  const data = ctx.data;
  const box = el('div', { class: 'choice-detail v5-predator' }, el('div', { class: 'row' }, el('strong', {}, p.name), srcTag(data, p.source), el('span', { class: 'spacer' }),
    wiki('https://vtm.paradoxwikis.com/Predator_types', 'Predator types ↗')));
  // specialty
  const idx = Number(d.predSpecialty) || 0;
  box.append(el('h4', {}, 'Specialty'), radios('Predator specialty', p.specialties.map((s, i) => ({ value: i, label: `${s.skill} (${s.name || s.hint})` })), idx,
    (i) => { d.predSpecialty = i; d.predSpecialtyName = ''; ctx.update(); }));
  const sp = R.predatorSpecialty(d, data);
  if (sp && !p.specialties[idx].name && sp.keep) box.append(field(`Name the ${sp.skill} specialty (${sp.hint})`, input(d, 'predSpecialtyName', sp.hint)));
  if (sp?.dot) box.append(el('p', { class: 'small v5-note' }, `You have no dots in ${sp.skill}, so you gain a dot of ${sp.skill}${sp.keep ? ' and keep the specialty, as it needs one' : ' instead of the specialty'}.`));
  // discipline
  const discs = R.predatorDisciplines(p, d, data);
  box.append(el('h4', {}, 'Discipline'));
  if (!discs.length) box.append(el('p', { class: 'small muted' }, 'Thin-bloods gain no Discipline from their predator type.'));
  else box.append(radios('Predator Discipline', discs.map((x) => ({ value: x.name, label: x.name, disabled: !!x.reason, note: x.reason })), d.predDiscipline,
    (v) => { d.predDiscipline = v; R.prunePowers(d, data); ctx.update(); }),
  el('p', { class: 'small muted' }, 'One dot, and one power to go with it. It can deepen a clan Discipline or open one outside your clan.'));
  // advantages and flaws
  box.append(el('h4', {}, 'Advantages & flaws'));
  p.grants.forEach((g, i) => {
    if (g.choose) {
      box.append(el('div', { class: 'small' }, 'Choose one:'), radios('Predator choice', g.choose.map((o, k) => ({ value: k, label: `${R.grantLabel(o)} ${dots(o.dots)}${flawMark(o)}` })),
        d.predChoose?.[i], (k) => { (d.predChoose ??= {})[i] = k; ctx.update(); }));
    } else if (g.distribute) {
      const split = ((d.predDistribute ??= {})[i] ??= {});
      const used = Object.values(split).reduce((s, v) => s + (Number(v) || 0), 0);
      box.append(el('div', { class: 'small' }, `Share ${g.distribute} dots between ${g.label || g.among.join(' and ')}${flawMark(g)}: ${used} of ${g.distribute} placed.`),
        el('div', { class: 'v5-split' }, g.among.map((name) => {
          const item = R.catalogItem(data, name), [lo, hi] = item?.dots || [1, 5];
          const values = [0, ...Array.from({ length: hi - lo + 1 }, (_, k) => lo + k)].filter((v) => v <= g.distribute);
          return el('div', { class: 'row small' }, el('span', { class: 'v5-split-name' }, name),
            radios(name, values.map((v) => ({ value: v, label: v ? dots(v) : '0', disabled: v - (Number(split[name]) || 0) > g.distribute - used })), Number(split[name]) || 0,
              (v) => { if (v) split[name] = v; else delete split[name]; ctx.update(); }));
        })));
    } else box.append(el('div', { class: 'small' }, `• ${grantText(g)}`));
  });
  const fx = [p.humanity ? `Humanity ${signed(p.humanity)}` : '', p.bloodPotency && !R.thinBlooded(d, data) ? `Blood Potency +${p.bloodPotency}` : ''].filter(Boolean);
  if (fx.length) box.append(el('h4', {}, 'Also'), el('div', { class: 'small' }, fx.join(' · ')));
  return box;
}

const predatorStep = {
  key: 'predator', title: 'Predator type',
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, current = d.predator === 'none' ? null : R.predatorOf(d, data);
    const pick = (p) => {
      if (d.predator !== p.name) {
        d.predator = p.name; d.predSpecialty = 0; d.predSpecialtyName = ''; d.predChoose = {}; d.predDistribute = {};
        const discs = R.predatorDisciplines(p, d, data).filter((x) => !x.reason);
        if (!discs.some((x) => x.name === d.predDiscipline)) d.predDiscipline = discs.length === 1 ? discs[0].name : '';
        R.prunePowers(d, data);
      }
      ctx.update();
      document.querySelector('.v5-predator')?.scrollIntoView({ block: 'nearest' });
    };
    const usable = data.predatorTypes.filter((p) => !R.predatorStatus(p, d, data));
    const wrap = el('div', {},
      el('p', { class: 'small muted' }, 'How your character feeds. It adds a specialty, a Discipline dot and some advantages and flaws, and can move Humanity. All of it goes onto the sheet for you.'),
      el('div', { class: 'wiz-card-actions' }, surprisePickButton(usable, pick)));
    if (R.predatorOptional(d, data)) {
      wrap.append(el('button', { type: 'button', class: `choice-card v5-skip${d.predator === 'none' ? ' selected' : ''}`, 'aria-pressed': String(d.predator === 'none'),
        onclick: () => { d.predator = 'none'; R.prunePowers(d, data); ctx.update(); } },
      el('strong', {}, 'No predator type'), el('span', { class: 'small' }, `${R.thinBlooded(d, data) ? 'Thin-bloods' : 'Childer'} may start without one and pick it up in play.`)));
    }
    for (const group of data.predatorGroups) {
      const list = data.predatorTypes.filter((p) => p.group === group);
      wrap.append(el('h3', { class: 'v5-group' }, group), el('div', { class: 'choice-grid v5-cards' }, list.map((p) => {
        const why = R.predatorStatus(p, d, data), on = current?.name === p.name;
        return el('button', { type: 'button', class: `choice-card${on ? ' selected' : ''}`, 'aria-pressed': String(on), disabled: !!why && !on, onclick: () => pick(p) },
          el('span', { class: 'row' }, el('strong', {}, p.name), srcTag(data, p.source)),
          el('span', { class: 'small' }, specText(p)),
          el('span', { class: 'small' }, discText(p)),
          el('span', { class: 'small muted' }, [...p.grants.map(grantText), p.humanity ? `Humanity ${signed(p.humanity)}` : '', p.bloodPotency ? `Blood Potency +${p.bloodPotency}` : ''].filter(Boolean).join(' · ')),
          why ? el('span', { class: 'v5-why' }, why) : null);
      })));
    }
    if (current) wrap.insertBefore(predatorDetail(d, ctx, current), wrap.children[2]);
    return wrap;
  },
  validate: (d, ctx) => R.predatorError(d, ctx.data),
};

const thinBloodStep = {
  key: 'thinblood', title: 'Thin-blood merits & flaws',
  when: (d) => d.clanKind === 'thin' || d.clan === 'Thin-blood',
  render(d, ctx) {
    const data = ctx.data;
    d.thinMerits ??= []; d.thinFlaws ??= [];
    const chosen = [...d.thinMerits, ...d.thinFlaws];
    const all = [...data.thinBloodMerits, ...data.thinBloodFlaws];
    const list = (items, picked, key) => el('div', { class: 'creator-checks' }, items.map((x) => {
      const on = picked.includes(x.name);
      const clash = !on && x.excl && all.find((y) => y !== x && y.excl === x.excl && chosen.includes(y.name));
      return el('label', {}, el('input', {
        type: 'checkbox', checked: on, disabled: !on && (picked.length >= 3 || !!clash),
        onchange: (ev) => {
          if (ev.target.checked) picked.push(x.name); else picked.splice(picked.indexOf(x.name), 1);
          if (x.grants === 'affinity' && !ev.target.checked) d.affinity = '';
          R.prunePowers(d, data); ctx.update(); refocus(`[data-thin="${CSS.escape(key + x.name)}"]`);
        }, 'data-thin': key + x.name,
      }), x.name, srcTag(data, x.source), clash ? el('span', { class: 'v5-why' }, `Not with ${clash.name}`) : null);
    }));
    const err = R.thinBloodError(d, data);
    return el('div', {},
      el('p', { class: 'small muted' }, 'Thin blood is half-mortal. Take one to three thin-blood merits and the same number of thin-blood flaws. They cost no dots. Thin-blood Alchemist opens Thin-Blood Alchemy; Discipline Affinity gives one dot of another Discipline.'),
      el('h3', {}, `Merits · ${d.thinMerits.length} of 1–3`), list(data.thinBloodMerits, d.thinMerits, 'm:'),
      el('h3', {}, `Flaws · ${d.thinFlaws.length} of ${d.thinMerits.length || '1–3'}`), list(data.thinBloodFlaws, d.thinFlaws, 'f:'),
      el('p', { class: `small ${err ? 'muted' : 'v5-ok'}`, role: 'status' }, err || '✓ Balanced'),
      wiki('https://vtm.paradoxwikis.com/Thin-blood', 'Read about thin-bloods ↗'));
  },
  validate: (d, ctx) => R.thinBloodError(d, ctx.data),
};

function powerList(d, ctx, row, plan) {
  const data = ctx.data, disc = R.disciplineOf(data, row.name);
  const picks = ((d.powers ??= {})[row.name] ??= []);
  const chosen = R.pickedPowers(d), full = picks.length >= row.rating;
  const levels = [...new Set(disc.powers.filter((p) => p.level <= row.rating).map((p) => p.level))];
  return el('div', { class: 'v5-powers' }, levels.map((lv) => el('div', { class: 'v5-level' },
    el('div', { class: 'small muted' }, `Level ${lv}`),
    disc.powers.filter((p) => p.level === lv).map((p) => {
      const on = picks.includes(p.name), why = R.powerStatus(p, row.name, plan, chosen);
      const reqs = [p.prereq && `Requires ${p.prereq.map((r) => (Array.isArray(r) ? r.join(' or ') : r)).join(' and ')}`, p.amalgam && `Amalgam ${p.amalgam[0]} ${p.amalgam[1]}`].filter(Boolean);
      const key = `${row.name}:${p.name}`;
      return el('label', { class: `v5-power${on ? ' on' : ''}` },
        el('input', {
          type: 'checkbox', checked: on, disabled: !on && (!!why || full), 'data-power': key,
          onchange: (ev) => {
            if (ev.target.checked) picks.push(p.name); else picks.splice(picks.indexOf(p.name), 1);
            R.prunePowers(d, data); ctx.update(); refocus(`[data-power="${CSS.escape(key)}"]`);
          },
        }),
        el('span', { class: 'v5-power-name' }, p.name), reqs.map((r) => tag(r)), srcTag(data, p.source),
        !on && why ? el('span', { class: 'v5-why' }, why) : null);
    }))));
}

const disciplineStep = {
  key: 'disciplines', title: 'Disciplines',
  render(d, ctx) {
    tidy(d);
    const data = ctx.data, clan = R.clanOf(d, data);
    R.prunePowers(d, data);
    const wrap = el('div', {});
    if (clan.thinBlood) {
      wrap.append(el('p', { class: 'small muted' }, 'Thin-bloods wake with no Disciplines. Their thin-blood merits can grant them: Thin-blood Alchemist gives Thin-Blood Alchemy with one formula, Discipline Affinity one dot of another Discipline.'));
      if ((d.thinMerits || []).includes('Discipline Affinity')) {
        const options = data.disciplines.filter((x) => !x.thinBlood).map((x) => ({ value: x.name, label: x.name }));
        wrap.append(el('h3', {}, 'Discipline Affinity'), radios('Discipline Affinity', options, d.affinity, (v) => { d.affinity = v; R.prunePowers(d, data); ctx.update(); }));
      }
    } else {
      const options = R.embraceDisciplines(d, data);
      wrap.append(el('p', { class: 'small muted' }, clan.caitiff
        ? 'Caitiff have no clan Disciplines: choose any two. Two dots go into one and one dot into the other, with a power for every dot.'
        : `Choose two of the ${clan.name}’s Disciplines: two dots in one, one dot in the other, and a power for every dot.`),
      el('h3', {}, 'Two dots'), radios('Discipline with two dots', options.map((n) => ({ value: n, label: n })), d.discPrimary,
        (v) => { if (d.discSecondary === v) d.discSecondary = d.discPrimary || ''; d.discPrimary = v; R.prunePowers(d, data); ctx.update(); }),
      el('h3', {}, 'One dot'), radios('Discipline with one dot', options.map((n) => ({ value: n, label: n, disabled: n === d.discPrimary })), d.discSecondary,
        (v) => { d.discSecondary = v; R.prunePowers(d, data); ctx.update(); }));
      const p = d.predator === 'none' ? null : R.predatorOf(d, data);
      if (p && d.predDiscipline) wrap.append(el('p', { class: 'small v5-note' }, `Your ${p.name} predator type adds one dot of ${d.predDiscipline}.`));
    }
    const plan = R.disciplinePlan(d, data);
    for (const row of plan) {
      const disc = R.disciplineOf(data, row.name), picks = d.powers?.[row.name] || [];
      const word = row.name === 'Thin-Blood Alchemy' ? 'formula' : 'power';
      wrap.append(el('div', { class: 'card v5-disc' },
        el('div', { class: 'row' }, el('strong', {}, row.name), el('span', { class: 'v5-dots' }, ring(row.rating, 5)),
          clan.thinBlood ? null : tag(row.inClan ? (clan.caitiff ? 'Caitiff' : 'in-clan') : 'out-of-clan'), el('span', { class: 'small muted' }, row.from.join(' + ')),
          el('span', { class: 'spacer' }), wiki(disc.wikiUrl, 'Reference ↗')),
        el('div', { class: `small ${picks.length === row.rating ? 'v5-ok' : ''}` }, `${picks.length} of ${plural(row.rating, word)} chosen, each of level ${row.rating} or lower.`),
        powerList(d, ctx, row, plan)));
    }
    if (plan.some((x) => x.name === 'Blood Sorcery')) {
      wrap.append(el('h3', {}, 'Blood Sorcery ritual'), el('p', { class: 'small muted' }, 'A sorcerer starts with one level 1 ritual.'),
        radios('Ritual', data.rituals.filter((r) => r.level === 1).map((r) => ({ value: r.name, label: r.name, note: r.source ? data.sources[r.source] : '' })), d.ritual,
          (v) => { d.ritual = v; ctx.update(); }));
    }
    if (plan.some((x) => x.name === 'Oblivion')) {
      const options = R.ceremonyOptions(d, data);
      wrap.append(el('h3', {}, 'Oblivion Ceremony'),
        el('p', { class: 'small muted' }, options.length ? 'You may start with one level 1 Ceremony whose prerequisite power you have.' : 'Ceremonies need a prerequisite power: Ashes to Ashes for The Gift of False Life, The Binding Fetter for Summon Spirit.'),
        options.length ? radios('Ceremony', [{ value: '', label: 'None' }, ...options.map((c) => ({ value: c.name, label: c.name, note: `needs ${c.prereq}` }))], d.ceremony || '',
          (v) => { d.ceremony = v; ctx.update(); }) : null);
    }
    if (!plan.length && clan.thinBlood) wrap.append(el('p', { class: 'small' }, 'No Disciplines to choose. Go on to advantages and flaws.'));
    return wrap;
  },
  validate: (d, ctx) => R.disciplineError(d, ctx.data),
};

function catalogRow(d, ctx, item, remaining) {
  const data = ctx.data;
  const mine = !item.repeat ? (d.merits || []).find((m) => m.name === item.name) : null;
  const why = R.advantageStatus(item, d, data, mine);
  const [lo] = item.dots, hi = item.dots[1] - (item.repeat ? 0 : R.grantedDotsFor(item, d, data));
  const values = Array.from({ length: Math.max(0, hi - lo + 1) }, (_, k) => lo + k);
  const room = remaining + (mine ? mine.dots : 0);
  return el('div', { class: `v5-adv-row${mine ? ' on' : ''}${why && !mine ? ' off' : ''}` },
    el('span', { class: 'v5-adv-name' }, item.name, item.flaw ? tag('flaw', 'flaw') : null),
    el('span', { class: 'v5-adv-meta' }, tag(item.cat), srcTag(data, item.source), item.needs ? tag(`needs ${item.needs[0]} ${item.needs[1]}`) : null),
    el('span', { class: 'v5-adv-dots' }, why && !mine ? el('span', { class: 'v5-why' }, why) : values.map((v) => el('button', {
      type: 'button', class: `v5-dotbtn${mine?.dots === v ? ' on' : ''}`, 'data-adv': `${item.name}:${v}`,
      disabled: !(mine?.dots === v) && v > room, title: v > room ? 'More dots than you have left' : null,
      'aria-label': `${item.name} ${v} dot${v === 1 ? '' : 's'}${item.repeat ? ', add' : ''}`, 'aria-pressed': String(mine?.dots === v),
      onclick: () => {
        d.merits ??= [];
        if (mine && mine.dots === v) d.merits.splice(d.merits.indexOf(mine), 1);
        else if (mine) mine.dots = v;
        else d.merits.push({ id: uid(), name: item.name, dots: v, flaw: !!item.flaw, note: '' });
        ctx.update(); refocus(`[data-adv="${CSS.escape(`${item.name}:${v}`)}"]`);
      },
    }, `${item.repeat ? '+' : ''}${dots(v)}`))));
}

const advantageStep = {
  key: 'advantages', title: 'Advantages & flaws',
  render(d, ctx) {
    const data = ctx.data, clan = R.clanOf(d, data);
    d.merits ??= [];
    const browse = (d.advBrowse ??= { q: '', cat: '', kind: '' });
    const b = R.advantageBudget(d, data);
    const granted = R.grantedAdvantages(d, data);
    const wrap = el('div', {},
      el('p', { class: 'small muted' }, `Spend ${b.adv} dots on advantages and take ${b.flaw} dots of flaws${b.adv > data.advantagePoints ? ' (ancillae get two more of each)' : ''}. What your predator type and clan give you is free.`),
      el('div', { class: 'v5-budget', role: 'status' },
        el('span', { class: b.spentAdv === b.adv ? 'v5-ok' : '' }, `Advantages ${b.spentAdv} / ${b.adv}`),
        el('span', { class: b.spentFlaw === b.flaw ? 'v5-ok' : '' }, `Flaws ${b.spentFlaw} / ${b.flaw}`)));
    if (granted.length) {
      wrap.append(el('h3', {}, 'Already yours'), el('div', { class: 'v5-picks' }, granted.map((g) => el('div', { class: 'v5-pick' },
        el('strong', {}, R.grantLabel(g)), g.flaw ? tag('flaw', 'flaw') : null, el('span', { class: 'v5-dots' }, dots(g.dots)), el('span', { class: 'small muted' }, `from ${g.from}`)))));
    }
    wrap.append(el('h3', {}, 'Your picks'));
    if (!d.merits.length) wrap.append(el('p', { class: 'small muted' }, 'Nothing yet. Pick from the list below, or add your own.'));
    wrap.append(el('div', { class: 'v5-picks' }, d.merits.map((m) => {
      const item = m.custom ? null : R.catalogItem(data, m.name);
      const why = item ? R.advantageStatus(item, d, data, m) : '';
      const remove = el('button', { type: 'button', class: 'ghost danger small', 'aria-label': `Remove ${m.name || 'this pick'}`, onclick: () => { d.merits.splice(d.merits.indexOf(m), 1); ctx.update(); } }, '✕');
      const note = el('input', { value: m.note || '', placeholder: item?.noteRequired ? `Required: ${item.noteRequired}` : 'Note (who, what, where)', oninput: (ev) => { m.note = ev.target.value; } });
      if (m.custom) {
        return el('div', { class: 'v5-pick' },
          el('input', { value: m.name, placeholder: m.flaw ? 'Flaw name' : 'Advantage name', 'aria-label': 'Name', oninput: (ev) => { m.name = ev.target.value; } }),
          m.flaw ? tag('flaw', 'flaw') : null,
          el('input', { type: 'number', min: 1, max: 5, value: m.dots, 'aria-label': 'Dots', class: 'v5-num', oninput: (ev) => { m.dots = Number(ev.target.value) || 0; } }),
          note, remove);
      }
      return el('div', { class: 'v5-pick' }, el('strong', {}, m.name), m.flaw ? tag('flaw', 'flaw') : null, el('span', { class: 'v5-dots' }, dots(m.dots)),
        note, why ? el('span', { class: 'v5-why' }, why) : null, remove);
    })),
    el('div', { class: 'row' },
      el('button', { type: 'button', class: 'ghost small', onclick: () => { d.merits.push({ id: uid(), name: '', dots: 1, flaw: false, note: '', custom: true }); ctx.update(); } }, '+ Custom advantage'),
      el('button', { type: 'button', class: 'ghost small', onclick: () => { d.merits.push({ id: uid(), name: '', dots: 1, flaw: true, note: '', custom: true }); ctx.update(); } }, '+ Custom flaw')));

    // the catalog
    const list = el('div', { class: 'v5-catalog' });
    const draw = () => {
      const q = browse.q.trim().toLowerCase();
      const now = R.advantageBudget(d, data);
      const items = data.advantages.filter((a) => (!a.clans || a.clans.includes(clan?.name))
        && (!browse.cat || a.cat === browse.cat) && (!browse.kind || (browse.kind === 'flaw') === !!a.flaw)
        && (!q || a.name.toLowerCase().includes(q) || a.cat.toLowerCase().includes(q)));
      list.replaceChildren(...(items.length ? items.map((a) => catalogRow(d, ctx, a, a.flaw ? now.flaw - now.spentFlaw : now.adv - now.spentAdv)) : [el('p', { class: 'small muted' }, 'Nothing matches.')]));
    };
    const search = el('input', { type: 'search', value: browse.q, placeholder: 'Search merits, flaws, backgrounds…', 'aria-label': 'Search advantages', oninput: (ev) => { browse.q = ev.target.value; draw(); } });
    const cats = el('select', { 'aria-label': 'Category', onchange: (ev) => { browse.cat = ev.target.value; draw(); } },
      el('option', { value: '' }, 'All categories'), data.advantageCategories.filter((c) => c !== 'Caitiff' || clan?.caitiff).map((c) => el('option', { value: c }, c)));
    cats.value = browse.cat;
    const kinds = el('select', { 'aria-label': 'Merits or flaws', onchange: (ev) => { browse.kind = ev.target.value; draw(); } },
      el('option', { value: '' }, 'Merits and flaws'), el('option', { value: 'merit' }, 'Merits & backgrounds'), el('option', { value: 'flaw' }, 'Flaws'));
    kinds.value = browse.kind;
    draw();
    wrap.append(el('h3', {}, 'Choose'), el('div', { class: 'row choice-filters' }, search, cats, kinds), list,
      el('p', { class: 'small muted' }, 'Names and dot costs only: read what each one does in your book or on the ', wiki('https://vtm.paradoxwikis.com/Merits_and_Flaws', 'wiki ↗'), '. Loresheets, Allies and other repeatable ones can be added more than once.'));
    return wrap;
  },
  validate: (d, ctx) => R.advantageError(d, ctx.data),
};

const convictionStep = {
  key: 'convictions', title: 'Convictions',
  render(d) {
    d.convictions ??= [{ text: '', touchstone: '', desc: '' }];
    if (!d.convictions.length) d.convictions.push({ text: '', touchstone: '', desc: '' });
    const list = el('div', {});
    const redraw = () => {
      list.replaceChildren(...d.convictions.map((c, i) => el('div', { class: 'card v5-conviction' },
        el('div', { class: 'row' }, el('strong', { class: 'small' }, `Conviction ${i + 1}`), el('span', { class: 'spacer' }),
          d.convictions.length > 1 ? el('button', { type: 'button', class: 'ghost danger small', onclick: () => { d.convictions.splice(i, 1); redraw(); } }, '✕ Remove') : null),
        field('What they still believe', el('input', { value: c.text || '', placeholder: 'e.g. Never harm a child', oninput: (ev) => { c.text = ev.target.value; } })),
        el('div', { class: 'row v5-touchstone' },
          field('Touchstone: the living mortal who stands for it', el('input', { value: c.touchstone || '', placeholder: 'e.g. Maya, my niece', oninput: (ev) => { c.touchstone = ev.target.value; } })),
          field('Who they are to you', el('input', { value: c.desc || '', placeholder: 'Optional', oninput: (ev) => { c.desc = ev.target.value; } }))))),
      d.convictions.length < 3 ? el('button', { type: 'button', class: 'ghost small', onclick: () => { d.convictions.push({ text: '', touchstone: '', desc: '' }); redraw(); } }, '+ Add a conviction') : '');
    };
    redraw();
    return el('div', {}, el('p', { class: 'small muted' }, 'One to three convictions, each tied to a touchstone: a living mortal who embodies it. Losing a touchstone costs Humanity, so choose people the story can reach.'), list);
  },
  validate: (d) => R.convictionError(d),
};

const identityStep = {
  key: 'identity', title: 'Who they are',
  render(d, ctx) {
    const data = ctx.data, clan = R.clanOf(d, data);
    const name = input(d, 'name', 'Character name');
    const sects = el('datalist', { id: 'v5-sects' }, data.sects.map((s) => el('option', { value: s })));
    const bane = clan?.caitiff ? 'Caitiff have no clan bane.' : clan?.thinBlood ? 'Thin-bloods have no clan bane (the Clan Curse flaw gives them one).' : '';
    return el('div', {},
      el('div', { class: 'row' }, field('Name', name), el('button', { type: 'button', class: 'ghost', onclick: () => { d.name = randomName('person-modern'); name.value = d.name; } }, '🎲 Suggest a name')),
      el('div', { class: 'v5-fields' },
        field('Concept', input(d, 'concept', 'e.g. Disgraced paramedic')),
        field('Chronicle', input(d, 'chronicle', 'The game this character is for')),
        field('Sect', input(d, 'sect', 'Camarilla, Anarch…', { list: 'v5-sects' })),
        field('Sire', input(d, 'sire', 'Who Embraced them')),
        field('Ambition', input(d, 'ambition', 'A long-term goal')),
        field('Desire', input(d, 'desire', 'What they want right now')),
        field('True age', input(d, 'trueAge')), field('Apparent age', input(d, 'apparentAge')),
        field('Date of birth', input(d, 'dateOfBirth')), field('Date of death', input(d, 'dateOfDeath'))),
      sects,
      field('Appearance', area(d, 'appearance', 'What people see', 2)),
      field('Distinguishing features', area(d, 'features', 'Scars, tattoos, a voice, a smell', 2)),
      field('History', area(d, 'history', 'Their life, and their death', 4)),
      el('h3', {}, 'Clan bane'),
      bane ? el('p', { class: 'small muted' }, bane) : el('div', {},
        el('p', { class: 'small muted' }, `MundusMaker doesn't include the bane's text. Copy it from your book or the wiki${clan?.compulsion ? `; your compulsion, ${clan.compulsion}, is added on its own line` : ''}. `, clan ? wiki(clan.wikiUrl, `${clan.name} ↗`) : null),
        field('Clan bane', area(d, 'bane', 'Paste your clan’s bane', 3))),
      field('Chronicle tenets', area(d, 'tenets', 'The chronicle’s tenets, if your Storyteller set any', 2)),
      field('Notes', area(d, 'notes', 'Anything else', 3)));
  },
  validate: (d) => (String(d.name || '').trim() ? null : 'Give the character a name.'),
};

const reviewStep = {
  key: 'review', title: 'Review',
  render(d, ctx) {
    const data = ctx.data, issues = R.creationIssues(d, data);
    const wrap = el('div', {});
    if (issues.length) wrap.append(el('div', { class: 'notice warn' }, el('strong', {}, 'Still to do'), el('ul', {}, issues.map(([step, msg]) => el('li', {}, `${step}: ${msg}`)))));
    else wrap.append(el('div', { class: 'notice' }, 'Everything checks out. Create the character to add the sheet to your world; it stays editable there.'));
    if (d.auto) wrap.append(el('div', { class: 'row' }, el('button', { type: 'button', class: 'ghost small', onclick: () => buildForMe(d, ctx) }, '🎲 Build another'), el('span', { class: 'small muted' }, 'A different vampire. What you chose yourself stays.')));
    const age = R.ageOf(d, data);
    if (age?.xp) wrap.append(el('p', { class: 'small' }, `As ${/^[aeiou]/i.test(age.label) ? 'an' : 'a'} ${age.label.toLowerCase()} they start with ${age.xp} XP. Spend it from the sheet editor’s Spend XP panel, which checks the costs and records each purchase.`));
    try {
      const sheet = R.buildCharacter(d, data);
      const preview = el('div', { class: 'v5-preview', inert: '' });
      preview.innerHTML = familiarHtml('vtm5', sheet, { name: d.name || '' });
      wrap.append(el('h3', {}, 'The sheet'), preview);
    } catch (err) {
      wrap.append(el('p', { class: 'small muted' }, `The preview appears once the earlier steps are done (${err.message}).`));
    }
    return wrap;
  },
  validate: () => null,
};

export const wizard = {
  intro: 'Build a V5 vampire the way the corebook does it, with the Players Guide’s options: clan, attributes, skills, age, how you hunt, Disciplines and powers, merits and flaws, convictions. Every rule is checked as you go, and the predator type is applied for you. The app carries names and costs only; descriptions stay in your books, one link away.',
  summary(d, data) {
    tidy(d);
    const clan = R.clanOf(d, data), age = R.ageOf(d, data);
    const p = d.predator === 'none' ? null : R.predatorOf(d, data);
    const a = d.attributes || {}, b = R.advantageBudget(d, data), plan = R.disciplinePlan(d, data);
    const line = [clan?.name, age && `${age.label}, ${d.generation}th gen.`, p?.name || (d.predator === 'none' ? 'no predator type' : '')].filter(Boolean).join(' · ');
    return el('div', {},
      el('div', { class: 'creator-kicker' }, 'YOUR KINDRED'),
      el('h2', {}, d.name || 'Not yet Embraced'),
      el('p', { class: 'muted small' }, line || 'Your choices appear here.'),
      el('div', { class: 'creator-ability-summary v5-attrs' }, R.ALL_ATTRS.map((k) => el('div', {},
        el('span', { class: 'muted small' }, R.cap(k).slice(0, 3).toUpperCase()), el('strong', {}, a[k] || '–')))),
      el('dl', { class: 'creator-facts' }, [
        ['Health', a.stamina ? a.stamina + 3 : '–'], ['Willpower', a.composure && a.resolve ? a.composure + a.resolve : '–'],
        ['Humanity', clan ? R.humanityOf(d, data) : '–'], ['Blood Potency', age ? R.bloodPotencyOf(d, data) : '–'],
        ['Disciplines', plan.map((x) => `${x.name} ${x.rating}`).join(', ') || '–'],
        ['Advantages', `${b.spentAdv} / ${b.adv}`], ['Flaws', `${b.spentFlaw} / ${b.flaw}`],
        ['Starting XP', age ? age.xp : '–'],
      ].map(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))])));
  },
  steps: [clanStep, attributeStep, skillStep, ageStep, predatorStep, thinBloodStep, disciplineStep, advantageStep, convictionStep, identityStep, reviewStep],
  finish(d, ctx) {
    tidy(d);
    for (const step of this.steps.filter((s) => !s.when || s.when(d))) {
      const err = step.validate?.(d, ctx);
      if (err) throw new Error(`${step.title}: ${err}`);
    }
    return {
      name: d.name.trim(),
      fields: { Role: 'PC', Species: 'Vampire', Status: 'Undead' },
      data: R.buildCharacter(d, ctx.data),
      tags: ['vampire', 'pc'],
    };
  },
};
