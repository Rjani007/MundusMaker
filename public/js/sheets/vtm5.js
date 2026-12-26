// Vampire: The Masquerade 5th Edition sheet. The creator is vtmcreator.js and
// the rules both share are in vtmrules.js. The data pack
// (public/systems/vtm5.json) carries names and creation math only: power
// descriptions are user-pasted, with reference links to the wiki.

import { el, esc } from '../util.js';
import {
  dotsHtml, trackHtml, rollBtn, kvHtml, sectionHtml,
  frow, textInput, numInput, areaInput, listEdit,
} from './sheetlib.js';
import {
  ATTR_GROUPS, ALL_ATTRS, SKILL_GROUPS, ALL_SKILLS, cap, lower,
  XP_SPEND_TYPES, xpSpendCost, spendXp, defaults, healthMax, willpowerMax, bloodPotencyFields, MORTAL_FIELDS,
} from './vtmrules.js';

export { XP_SPEND_TYPES, xpSpendCost, spendXp, defaults, healthMax, willpowerMax };

export const label = 'Vampire: The Masquerade 5e';
export const tagline = 'The V5 sheet: dots, hunger, and the Beast underneath.';

let cached = null;
export async function loadData() {
  if (!cached) {
    const res = await fetch('systems/vtm5.json');
    if (!res.ok) throw new Error('systems/vtm5.json missing');
    cached = await res.json();
  }
  return cached;
}

function findKey(items, wanted) {
  return items.find((item) => lower(item) === lower(wanted));
}

// The six Blood Potency effects the familiar sheet prints, in its order.
const BP_FIELDS = [
  ['bloodSurge', 'Blood surge'], ['mendAmount', 'Mend amount'], ['powerBonus', 'Power bonus'],
  ['rouseReroll', 'Rouse re-roll'], ['baneSeverity', 'Bane severity'], ['feedingPenalty', 'Feeding penalty'],
];

export function summary(data) {
  const d = data || defaults();
  if (d.mortal) return ['Mortal', d.concept].filter(Boolean).join(' · ');
  return `${d.clan || 'Clanless'} · ${d.generation}th gen${d.predatorType ? ` · ${d.predatorType}` : ''}`;
}

export function searchText(data) {
  const d = data || {};
  return [d.clan, d.predatorType, d.sire, d.concept, d.sect,
    ...(d.disciplines || []).flatMap((x) => [x.name, ...(x.powers || []).map((p) => p.name)]),
    ...(d.advantages || []).map((a) => a.name),
    ...(Array.isArray(d.rituals) ? d.rituals : []).map((r) => r?.name),
  ].filter(Boolean).join(' ');
}

// ---------- rendered sheet ----------

// the pools that come up in a fight: [label, attribute, skill]
const FIGHT_POOLS = [
  ['Brawl', 'strength', 'Brawl'], ['Melee', 'strength', 'Melee'], ['Light blades', 'dexterity', 'Melee'], ['Firearms', 'composure', 'Firearms'],
  ['Dodge', 'dexterity', 'Athletics'], ['Hide', 'dexterity', 'Stealth'], ['Notice', 'wits', 'Awareness'],
];

/** What a Storyteller needs from this sheet in a fight (the encounter
 *  tracker). Rolls work; nothing in it edits the sheet. */
export function combatHtml(data) {
  const d = { ...defaults(), ...(data || {}) }, a = d.attributes || {}, s = d.skills || {};
  const pool = ([label, attr, skill]) => {
    const dice = (Number(a[attr]) || 1) + (Number(s[skill]) || 0);
    return kvHtml(label, `${rollBtn({ kind: 'pool', pool: dice, hunger: Number(d.hunger) || 0, label: `${cap(attr)} + ${skill}` }, dice === 1 ? '1 die' : `${dice} dice`, d.mortal ? 'Roll this pool' : 'Roll this pool with the sheet’s Hunger')} <span class="muted small">${cap(attr)} + ${skill}</span>`);
  };
  const left = (max, t = {}) => Math.max(0, max - (Number(t?.superficial) || 0) - (Number(t?.aggravated) || 0));
  const frenzy = Math.max(1, left(willpowerMax(d), d.willpower) + Math.floor((Number(d.humanity) || 0) / 3));
  return `<div class="sheet sheet-vtm">
    <div class="sheet-head"><span class="sheet-title">${esc(summary(d))}</span></div>
    ${kvHtml('Health', `${left(healthMax(d), d.health)} of ${esc(healthMax(d))} on the sheet`) + kvHtml('Willpower', `${left(willpowerMax(d), d.willpower)} of ${esc(willpowerMax(d))}`) +
      (d.mortal ? '' : kvHtml('Hunger', esc(d.hunger)) + kvHtml('Blood potency', esc(d.bloodPotency)))}
    ${sectionHtml('Pools', FIGHT_POOLS.map(pool).join('') + (d.mortal ? '' : kvHtml('Resist frenzy', rollBtn({ kind: 'pool', pool: frenzy, hunger: 0, label: 'Resist frenzy' }, `${frenzy} dice`, 'Willpower left plus a third of Humanity; no Hunger dice'))))}
    ${d.disciplines?.length ? sectionHtml('Disciplines', d.disciplines.map((x) => kvHtml(x.name, `${dotsHtml(x.rating || 0, 5, { label: x.name })}<div class="small">${(x.powers || []).map((p) => `<span title="${esc(p.desc || '')}">${esc(p.name)}</span>`).join(' · ')}</div>`)).join('')) : ''}
  </div>`;
}

export function html(data) {
  const d = { ...defaults(), ...(data || {}) };
  const attrCols = Object.entries(ATTR_GROUPS).map(([group, attrs]) =>
    `<div class="sheet-col"><div class="sheet-sec-title">${cap(group)}</div>` +
    attrs.map((a) => `<div class="sheet-kv"><span class="sk">${cap(a)}</span><span class="sv">${dotsHtml(d.attributes[a] ?? 1, 5, { edit: true, path: `attributes.${a}`, label: cap(a) })}</span></div>`).join('') +
    '</div>').join('');

  const specBySkill = {};
  for (const sp of d.specialties || []) (specBySkill[sp.skill] ??= []).push(sp.name);
  const skillCols = Object.entries(SKILL_GROUPS).map(([group, skills]) =>
    `<div class="sheet-col">` +
    skills.map((s) => `<div class="sheet-kv"><span class="sk">${esc(s)}${specBySkill[s] ? ` <span class="muted small">(${esc(specBySkill[s].join(', '))})</span>` : ''}</span><span class="sv">${dotsHtml(d.skills[s] ?? 0, 5, { edit: true, path: `skills.${s}`, label: s })}</span></div>`).join('') +
    '</div>').join('');

  const attrOpts = ALL_ATTRS.map((a) => `<option data-v="${esc(d.attributes[a] ?? 1)}">${cap(a)}</option>`).join('');
  const skillOpts = ALL_SKILLS.map((s) => `<option data-v="${esc(d.skills[s] ?? 0)}">${esc(s)}</option>`).join('');
  const rollbar = `<div class="sheet-rollbar row">` +
    `<select>${attrOpts}</select><span class="muted">+</span><select>${skillOpts}</select>` +
    (d.mortal ? '' : `<span class="muted small">hunger ${esc(d.hunger)}</span>`) +
    rollBtn({ kind: 'pool', hunger: d.mortal ? 0 : d.hunger }, '🎲 Roll pool', `Roll the selected attribute + skill as a V5 pool${d.mortal ? '' : ' with hunger dice'}`) +
    '</div>';

  const disciplines = (d.disciplines || []).map((disc) =>
    `<div class="sheet-feature"><strong>${esc(disc.name)}</strong> ${dotsHtml(disc.rating || 0, 5, { label: disc.name })}` +
    (disc.powers || []).map((p) =>
      `<div class="sheet-power">• <strong>${esc(p.name)}</strong> <span class="muted small">L${esc(p.level)}</span>` +
      // typed by the GM or carried in by a backup: only web addresses become links (never javascript:)
      (/^https?:\/\//i.test(p.wikiUrl || '') ? ` <a class="muted small" href="${esc(p.wikiUrl)}" target="_blank" rel="noopener">reference ↗</a>` : '') +
      (p.desc ? `<div class="sheet-feature-text">${esc(p.desc).replace(/\n/g, '<br>')}</div>` : '') +
      '</div>').join('') +
    '</div>').join('') || '<div class="muted small">No disciplines yet.</div>';

  const advantages = (d.advantages || []).length
    ? d.advantages.map((a) => `<div class="sheet-kv"><span class="sk">${a.flaw ? '⚑ ' : ''}${esc(a.name)}</span><span class="sv">${dotsHtml(a.dots || 0, 5, { label: a.name })}${a.desc ? ` <span class="muted small">${esc(a.desc)}</span>` : ''}</span></div>`).join('')
    : '';

  const convictions = (d.convictions || []).map((c, i) => {
    const t = (d.touchstones || [])[i];
    return `<div class="small">• ${esc(c)}${t?.name ? ` <span class="muted">— touchstone: ${esc(t.name)}</span>` : ''}</div>`;
  }).join('');
  const xp = { total: 0, spent: 0, ledger: [], ...(d.xp || {}) };
  const lastSpend = xp.ledger?.[xp.ledger.length - 1];
  const rituals = (Array.isArray(d.rituals) ? d.rituals : []).filter((r) => r?.name);
  const bpLine = BP_FIELDS.filter(([k]) => d[k] != null && d[k] !== '').map(([k, name]) => `${name}: ${esc(d[k])}`).join(' · ');
  const identity = [d.mortal ? '' : d.concept, d.sect, d.chronicle].filter(Boolean).map(esc).join(' · ');

  return `<div class="sheet sheet-vtm">
    <div class="sheet-head">
      <span class="sheet-title">${esc(summary(d))}</span>
      <span class="muted small">${d.sire ? `childe of ${esc(d.sire)}` : ''}</span>
    </div>
    ${identity ? `<div class="small">${identity}</div>` : ''}
    ${d.ambition || d.desire ? `<div class="small muted">${d.ambition ? `Ambition: ${esc(d.ambition)}` : ''}${d.ambition && d.desire ? ' · ' : ''}${d.desire ? `Desire: ${esc(d.desire)}` : ''}</div>` : ''}
    ${rollbar}
    ${sectionHtml('Attributes', `<div class="sheet-cols">${attrCols}</div>`)}
    ${sectionHtml('Skills', `<div class="sheet-cols">${skillCols}</div>`)}
    ${sectionHtml('Trackers',
      kvHtml('Health', trackHtml(healthMax(d), d.health.superficial, d.health.aggravated, 'health', 'Health') + ` <span class="muted small">${esc(healthMax(d))}</span>`) +
      kvHtml('Willpower', trackHtml(willpowerMax(d), d.willpower.superficial, d.willpower.aggravated, 'willpower', 'Willpower') + ` <span class="muted small">${esc(willpowerMax(d))}</span>`) +
      (d.mortal ? '' : kvHtml('Hunger', dotsHtml(d.hunger, 5, { edit: true, path: 'hunger', label: 'Hunger' }))) +
      kvHtml('Humanity', dotsHtml(d.humanity, 10, { edit: true, path: 'humanity', label: 'Humanity' })) +
      (d.mortal ? '' : kvHtml('Blood potency', dotsHtml(d.bloodPotency, 10, { edit: true, path: 'bloodPotency', label: 'Blood potency' }))) +
      (bpLine && !d.mortal ? `<div class="muted small">${bpLine}</div>` : ''))}
    ${d.mortal && !d.disciplines?.length ? '' : sectionHtml('Disciplines', disciplines)}
    ${rituals.length ? sectionHtml('Rituals & ceremonies', rituals.map((r) =>
      `<div class="sheet-power">• <strong>${esc(r.name)}</strong>${r.level ? ` <span class="muted small">L${esc(r.level)}</span>` : ''}` +
      (r.desc ? `<div class="sheet-feature-text">${esc(r.desc).replace(/\n/g, '<br>')}</div>` : '') + '</div>').join('')) : ''}
    ${advantages ? sectionHtml('Advantages & flaws', advantages) : ''}
    ${convictions ? sectionHtml('Convictions & touchstones', convictions) : ''}
    ${xp.total || xp.spent || xp.ledger?.length ? sectionHtml('Experience',
      `<div class="small"><strong>${Math.max(0, xp.total - xp.spent)} XP available</strong> · ${esc(xp.spent)} / ${esc(xp.total)} spent</div>` +
      (lastSpend ? `<div class="muted small">Last: ${esc(lastSpend.label)} · ${esc(lastSpend.cost)} XP</div>` : '')) : ''}
    ${d.bane ? sectionHtml('Bane', `<div class="small">${esc(d.bane).replace(/\n/g, '<br>')}</div>`) : ''}
    ${d.notes ? sectionHtml('Notes', `<div class="small">${esc(d.notes).replace(/\n/g, '<br>')}</div>`) : ''}
    <div class="sheet-attrib muted">Unofficial Dark Pack fan material. Dots are click-editable in GM view.</div>
  </div>`;
}

// ---------- editor ----------

export function editor(block, save) {
  const d = block.data = { ...defaults(), ...(block.data || {}) };
  d.xp = { total: 0, spent: 0, ledger: [], ...(d.xp || {}) };
  d.xp.ledger ??= [];
  // a mortal has no clan, Hunger or Blood Potency; what a vampire had comes back if this was a slip
  let undead = null;
  const mortal = el('label', { class: 'small' }, el('input', { type: 'checkbox', checked: !!d.mortal, onchange: (ev) => {
    if (ev.target.checked) { undead = Object.fromEntries(Object.keys(MORTAL_FIELDS).map((k) => [k, d[k]])); Object.assign(d, { ...MORTAL_FIELDS, disciplines: d.disciplines || [] }); }
    else { delete d.mortal; const { mortal: _, ...was } = undead || { clan: '', generation: 13, predatorType: '', sire: '', bloodPotency: 1, hunger: 1 }; Object.assign(d, was); }
    save();
    wrap.dispatchEvent(new Event('sheet-reopen', { bubbles: true }));
  } }), ' A mortal: no clan, Hunger or Blood Potency');
  const wrap = el('div', { class: 'sb-form' },
    el('p', { class: 'muted small' }, 'Attributes, skills, hunger, humanity and damage are edited by clicking the dots and boxes on the sheet itself. Everything else lives here.'),
    el('p', {}, mortal),
    d.mortal ? '' : el('div', { class: 'row' },
      frow('Clan', textInput(d.clan, (v) => { d.clan = v; save(); })),
      frow('Generation', numInput(d.generation, (v) => { d.generation = v; save(); }, { min: 4, max: 16 })),
      frow('Predator', textInput(d.predatorType, (v) => { d.predatorType = v; save(); })),
      frow('Sire', textInput(d.sire, (v) => { d.sire = v; save(); }))),
    el('div', { class: 'row' },
      frow('Ambition', textInput(d.ambition, (v) => { d.ambition = v; save(); }, { style: 'flex:1' })),
      frow('Desire', textInput(d.desire, (v) => { d.desire = v; save(); }, { style: 'flex:1' }))),
    el('div', { class: 'row' },
      frow('Concept', textInput(d.concept, (v) => { d.concept = v; save(); }, { style: 'flex:1' })),
      frow('Sect', textInput(d.sect, (v) => { d.sect = v; save(); })),
      frow('Chronicle', textInput(d.chronicle, (v) => { d.chronicle = v; save(); }))),
    el('div', { class: 'row' },
      frow('XP total', numInput(d.xp.total, (v) => { d.xp.total = v; save(); redrawXpAssistant(); })),
      frow('XP spent', numInput(d.xp.spent, (v) => { d.xp.spent = v; save(); redrawXpAssistant(); }))));

  const xpDetails = el('details', {});
  const xpSummary = el('summary', {});
  const xpBody = el('div', {});
  xpDetails.append(xpSummary, xpBody);
  let xpMessage = '';

  function currentRating(kind, target) {
    if (kind === 'attribute') {
      const key = findKey(ALL_ATTRS, target);
      return Number(key ? d.attributes[key] : 0) || 0;
    }
    if (kind === 'skill') {
      const key = findKey(ALL_SKILLS, target);
      return Number(key ? d.skills[key] : 0) || 0;
    }
    if (['clanDiscipline', 'otherDiscipline', 'caitiffDiscipline'].includes(kind)) {
      return Number(d.disciplines.find((disc) => lower(disc.name) === lower(target))?.rating || 0);
    }
    if (kind === 'bloodPotency') return Number(d.bloodPotency || 0);
    if (kind === 'advantage') return Number(d.advantages.find((adv) => !adv.flaw && lower(adv.name) === lower(target))?.dots || 0);
    return 0;
  }

  function redrawXpAssistant() {
    const available = Math.max(0, Number(d.xp.total || 0) - Number(d.xp.spent || 0));
    xpSummary.textContent = `Spend XP · ${available} available`;
    xpBody.innerHTML = '';

    const kindSel = el('select', {}, Object.entries(XP_SPEND_TYPES).map(([key, rule]) =>
      el('option', { value: key }, rule.label)));
    kindSel.value = 'attribute';
    const targetHost = el('span', { style: 'display:flex;flex:1' });
    const levelLabel = el('span', { class: 'small muted' }, 'Level');
    const levelInput = numInput(1, () => updateCost(), { min: 1, max: 5, title: 'level' });
    const manualLabel = el('span', { class: 'small muted' }, 'Cost');
    const manualInput = numInput(1, () => updateCost(), { min: 1, max: 999, title: 'XP cost' });
    const costText = el('strong', { class: 'small' });
    const status = el('div', { class: 'muted small' }, xpMessage);
    let targetInput;

    function targetValue() {
      if (kindSel.value === 'bloodPotency') return 'Blood Potency';
      return targetInput?.value || '';
    }
    function updateCost() {
      const kind = kindSel.value, rule = XP_SPEND_TYPES[kind];
      const before = currentRating(kind, targetValue());
      const rating = rule.rating ? before + 1 : rule.level ? Number(levelInput.value) || 1 : 1;
      let cost = 0;
      try { cost = xpSpendCost(kind, rating, Number(manualInput.value)); } catch { /* incomplete */ }
      costText.textContent = `${cost} XP${rule.rating ? ` · ${before} → ${rating}` : ''}`;
      costText.style.color = cost > available ? 'var(--danger)' : '';
      levelLabel.style.display = rule.level ? '' : 'none';
      levelInput.style.display = rule.level ? '' : 'none';
      manualLabel.style.display = rule.manual ? '' : 'none';
      manualInput.style.display = rule.manual ? '' : 'none';
    }
    function rebuildTarget() {
      const kind = kindSel.value;
      if (kind === 'attribute' || kind === 'skill') {
        const choices = kind === 'attribute' ? ALL_ATTRS.map(cap) : ALL_SKILLS;
        targetInput = el('select', {}, choices.map((name) => el('option', { value: name }, name)));
        targetInput.value = choices[0];
        targetInput.addEventListener('change', updateCost);
        targetHost.replaceChildren(targetInput);
      } else if (kind === 'bloodPotency') {
        targetInput = null;
        targetHost.replaceChildren(el('span', { class: 'small' }, 'Blood Potency'));
      } else {
        const placeholder = kind === 'specialty' ? 'Skill: Specialty'
          : kind === 'ritual' ? 'Ritual name'
          : kind === 'formula' ? 'Formula name'
          : kind === 'advantage' ? 'Advantage name'
          : kind === 'manual' ? 'What the XP bought'
          : 'Discipline name';
        targetInput = textInput('', () => updateCost(), { placeholder, style: 'flex:1' });
        targetHost.replaceChildren(targetInput);
      }
      updateCost();
    }
    kindSel.addEventListener('change', rebuildTarget);

    const apply = el('button', {
      class: 'primary small',
      onclick: () => {
        try {
          const entry = spendXp(d, {
            kind: kindSel.value,
            target: targetValue(),
            rating: Number(levelInput.value),
            manualCost: Number(manualInput.value),
          });
          save();
          xpMessage = `Recorded ${entry.label} for ${entry.cost} XP.`;
          redrawXpAssistant();
        } catch (err) {
          status.textContent = err.message;
          status.style.color = 'var(--danger)';
        }
      },
    }, 'Buy & record');

    const ledger = (d.xp.ledger || []).slice(-8).reverse();
    xpBody.append(
      el('p', { class: 'muted small' },
        'The assistant buys one dot at a time and applies it to the sheet. Rating costs use the new rating; specialties and advantage dots cost 3 XP. Rituals and formulae are recorded without bundling their text.'),
      el('div', { class: 'row' }, kindSel, targetHost,
        levelLabel, levelInput,
        manualLabel, manualInput,
        costText, apply),
      status,
      ledger.length ? el('div', { class: 'card', style: 'margin-top:8px' },
        el('div', { class: 'small muted' }, 'Recent XP ledger'),
        ledger.map((entry) => el('div', { class: 'small' },
          `${entry.label} · ${entry.cost} XP`))) : '');
    rebuildTarget();
  }
  redrawXpAssistant();
  wrap.append(xpDetails);

  wrap.append(el('details', { open: true }, el('summary', {}, 'Disciplines & powers'),
    listEdit(d.disciplines, (disc) => el('span', { style: 'flex:1' },
      el('div', { class: 'row' },
        textInput(disc.name, (v) => { disc.name = v; save(); }, { placeholder: 'Discipline', style: 'flex:1' }),
        numInput(disc.rating, (v) => { disc.rating = v; save(); }, { min: 0, max: 5, title: 'rating' })),
      listEdit(disc.powers ??= [], (p) => el('span', { style: 'flex:1' },
        el('div', { class: 'row' },
          textInput(p.name, (v) => { p.name = v; save(); }, { placeholder: 'Power', style: 'flex:1' }),
          numInput(p.level, (v) => { p.level = v; save(); }, { min: 1, max: 5, title: 'level' }),
          textInput(p.wikiUrl, (v) => { p.wikiUrl = v; save(); }, { placeholder: 'reference URL', style: 'width:180px' })),
        areaInput(p.desc, (v) => { p.desc = v; save(); }, { placeholder: 'Paste the power description from your book or the wiki…', rows: 2 })),
        () => ({ name: '', level: 1, desc: '', wikiUrl: '' }), save)),
      () => ({ name: '', rating: 1, powers: [] }), save)));

  if (!Array.isArray(d.rituals)) d.rituals = [];
  if (!d.mortal || d.rituals.length) wrap.append(el('details', {}, el('summary', {}, 'Rituals & ceremonies'),
    listEdit(d.rituals, (r) => el('span', { style: 'flex:1' },
      el('div', { class: 'row' },
        textInput(r.name, (v) => { r.name = v; save(); }, { placeholder: 'Ritual, ceremony or formula', style: 'flex:1' }),
        numInput(r.level, (v) => { r.level = v; save(); }, { min: 1, max: 5, title: 'level' })),
      areaInput(r.desc, (v) => { r.desc = v; save(); }, { placeholder: 'Paste what it does from your book…', rows: 2 })),
    () => ({ name: '', level: 1, desc: '' }), save)));

  const bpBox = el('div', {});
  const drawBp = () => bpBox.replaceChildren(
    el('div', { class: 'row' }, BP_FIELDS.map(([k, name]) => frow(name, textInput(d[k], (v) => { d[k] = v; save(); }, { style: 'width:150px' })))),
    el('button', {
      type: 'button', class: 'ghost small',
      onclick: () => { Object.assign(d, bloodPotencyFields(d.bloodPotency)); save(); drawBp(); },
    }, 'Fill in from the Blood Potency rating'));
  drawBp();
  if (!d.mortal) wrap.append(el('details', {}, el('summary', {}, 'Bane & Blood Potency'),
    frow('Bane', areaInput(d.bane, (v) => { d.bane = v; save(); }, { style: 'flex:1', placeholder: 'Your clan bane, from your book' })),
    bpBox));

  wrap.append(el('details', {}, el('summary', {}, 'Story & looks'),
    el('div', { class: 'row' },
      frow('True age', textInput(d.trueAge, (v) => { d.trueAge = v; save(); }, { style: 'width:90px' })),
      frow('Apparent age', textInput(d.apparentAge, (v) => { d.apparentAge = v; save(); }, { style: 'width:90px' })),
      frow('Born', textInput(d.dateOfBirth, (v) => { d.dateOfBirth = v; save(); })),
      frow('Died', textInput(d.dateOfDeath, (v) => { d.dateOfDeath = v; save(); }))),
    frow('Appearance', areaInput(d.appearance, (v) => { d.appearance = v; save(); }, { style: 'flex:1', rows: 2 })),
    frow('Features', areaInput(d.features, (v) => { d.features = v; save(); }, { style: 'flex:1', rows: 2 })),
    frow('History', areaInput(d.history, (v) => { d.history = v; save(); }, { style: 'flex:1', rows: 4 })),
    frow('Tenets', areaInput(d.tenets, (v) => { d.tenets = v; save(); }, { style: 'flex:1', rows: 2, placeholder: 'The chronicle tenets' }))));

  wrap.append(el('details', {}, el('summary', {}, 'Specialties'),
    listEdit(d.specialties, (sp) => el('span', { class: 'row', style: 'flex:1' },
      textInput(sp.skill, (v) => { sp.skill = v; save(); }, { placeholder: 'Skill', style: 'width:140px' }),
      textInput(sp.name, (v) => { sp.name = v; save(); }, { placeholder: 'Specialty', style: 'flex:1' })),
      () => ({ skill: '', name: '' }), save)));

  wrap.append(el('details', {}, el('summary', {}, 'Advantages & flaws'),
    listEdit(d.advantages, (a) => el('span', { class: 'row', style: 'flex:1' },
      el('label', { class: 'small', style: 'display:flex;align-items:center;gap:3px' },
        el('input', { type: 'checkbox', checked: !!a.flaw, onchange: (ev) => { a.flaw = ev.target.checked; save(); } }), 'flaw'),
      textInput(a.name, (v) => { a.name = v; save(); }, { placeholder: 'Name', style: 'flex:1' }),
      numInput(a.dots, (v) => { a.dots = v; save(); }, { min: 0, max: 5 }),
      textInput(a.desc, (v) => { a.desc = v; save(); }, { placeholder: 'note', style: 'flex:1' })),
      () => ({ name: '', dots: 1, flaw: false, desc: '' }), save)));

  wrap.append(el('details', {}, el('summary', {}, 'Convictions & touchstones'),
    listEdit(d.convictions, (c, onCh) => textInput(c, () => {}, { style: 'flex:1', disabled: true, title: 'Convictions are plain strings — remove and re-add to change' }),
      () => (prompt('Conviction:') || '').trim(), save),
    listEdit(d.touchstones, (t) => el('span', { class: 'row', style: 'flex:1' },
      textInput(t.name, (v) => { t.name = v; save(); }, { placeholder: 'Touchstone', style: 'width:160px' }),
      textInput(t.desc, (v) => { t.desc = v; save(); }, { placeholder: 'who they are to you', style: 'flex:1' })),
      () => ({ name: '', conviction: '', desc: '' }), save)));

  wrap.append(frow('Notes', areaInput(d.notes, (v) => { d.notes = v; save(); }, { style: 'flex:1' })));
  return wrap;
}

// ---------- PDF ----------

export function writePdf(w, data) {
  const d = { ...defaults(), ...(data || {}) };
  w.line(summary(d), { bold: true });
  const identity = [d.concept, d.sect, d.chronicle].filter(Boolean).join(' · ');
  if (identity) w.line(identity);
  if (d.sire) w.line(`Childe of ${d.sire}`);
  if (d.ambition) w.line(`Ambition: ${d.ambition}`);
  if (d.desire) w.line(`Desire: ${d.desire}`);
  for (const [group, attrs] of Object.entries(ATTR_GROUPS)) {
    w.line(`${cap(group)}: ${attrs.map((a) => `${cap(a)} ${d.attributes[a] ?? 1}`).join(', ')}`);
  }
  const rated = ALL_SKILLS.filter((s) => (d.skills[s] ?? 0) > 0);
  if (rated.length) w.line(`Skills: ${rated.map((s) => `${s} ${d.skills[s]}`).join(', ')}`);
  if ((d.specialties || []).length) w.line(`Specialties: ${d.specialties.map((sp) => `${sp.skill} (${sp.name})`).join(', ')}`);
  w.line(`Health ${healthMax(d)}   Willpower ${willpowerMax(d)}${d.mortal ? '' : `   Hunger ${d.hunger}`}   Humanity ${d.humanity}${d.mortal ? '' : `   Blood potency ${d.bloodPotency}`}`);
  const bpLine = BP_FIELDS.filter(([k]) => d[k] != null && d[k] !== '').map(([k, name]) => `${name}: ${d[k]}`).join('; ');
  if (bpLine) w.line(bpLine);
  for (const disc of d.disciplines || []) {
    w.line(`${disc.name} ${disc.rating}: ${(disc.powers || []).map((p) => `${p.name} (L${p.level})`).join(', ')}`);
    for (const p of disc.powers || []) if (p.desc) w.para(`${p.name}. ${p.desc}`);
  }
  for (const r of (Array.isArray(d.rituals) ? d.rituals : []).filter((x) => x?.name)) {
    w.line(`Ritual: ${r.name}${r.level ? ` (L${r.level})` : ''}`);
    if (r.desc) w.para(r.desc);
  }
  const adv = (d.advantages || []).filter((a) => !a.flaw), flaws = (d.advantages || []).filter((a) => a.flaw);
  if (adv.length) w.line(`Advantages: ${adv.map((a) => `${a.name} ${a.dots}`).join(', ')}`);
  if (flaws.length) w.line(`Flaws: ${flaws.map((a) => `${a.name} ${a.dots}`).join(', ')}`);
  (d.convictions || []).forEach((c, i) => {
    const t = (d.touchstones || [])[i];
    w.line(`Conviction: ${c}${t?.name ? ` — touchstone: ${t.name}` : ''}`);
  });
  if (d.xp?.total || d.xp?.spent) {
    w.line(`Experience: ${Math.max(0, Number(d.xp.total || 0) - Number(d.xp.spent || 0))} available; ${d.xp.spent || 0} / ${d.xp.total || 0} spent`);
  }
  for (const entry of (d.xp?.ledger || []).slice(-10)) w.line(`XP: ${entry.label} (${entry.cost})`);
  if (d.bane) w.para(`Bane: ${d.bane}`);
  if (d.notes) w.para(d.notes);
}

// ---------- wizard ----------

// The creator lives in vtmcreator.js, its rules in vtmrules.js.
export { wizard } from './vtmcreator.js';
