// Call of Cthulhu 7th Edition investigator sheet + creation wizard.
// Data pack (public/systems/coc7.json) carries names, base values and the
// occupation point formulas — no rules text (Chaosium fan material policy).

import { el, esc } from '../util.js';
import { linkDice } from '../render.js';
import {
  rollBtn, kvHtml, sectionHtml, boxesHtml, stepHtml,
  frow, textInput, numInput, areaInput, listEdit,
} from './sheetlib.js';
import * as R from './cocrules.js';

export const label = 'Call of Cthulhu 7e';
export const tagline = 'Percentile dice, a day job, and a sanity score to lose.';

let cached = null;
/** The catalog if it has loaded already (sync callers render without waiting). */
export const loadedData = () => cached;
export async function loadData() {
  if (!cached) {
    const res = await fetch('systems/coc7.json');
    if (!res.ok) throw new Error('systems/coc7.json missing');
    cached = await res.json();
  }
  return cached;
}

const { CHARS, CHAR_NAMES, BACKSTORY, defaults } = R;
export { defaults };

const die = (sides, rng) => 1 + Math.floor(Math.max(0, Math.min(0.999999999, rng())) * sides);
const canImprove = (skill) => String(skill?.name || '').trim().toLowerCase() !== 'cthulhu mythos';

/** Resolve one checked skill without mutating it; injectable RNG keeps it testable. */
export function rollImprovementCheck(value, rng = Math.random) {
  const before = Math.max(0, Math.min(99, Math.floor(Number(value) || 0)));
  const roll = die(100, rng);
  const improved = roll > before || roll >= 96;
  const rolledGain = improved ? die(10, rng) : 0;
  const after = Math.min(99, before + rolledGain);
  return { before, roll, improved, gain: after - before, after };
}

/** Run every marked improvement check, apply gains, clear marks, and log it. */
export function runDevelopment(data, rng = Math.random) {
  const marked = (data.skills || []).filter((skill) => skill.improve);
  if (!marked.length) throw new Error('Mark at least one skill for improvement first.');
  const results = [];
  for (const skill of marked) {
    if (!canImprove(skill)) {
      results.push({ name: skill.name, before: skill.value, skipped: true, reason: 'Cthulhu Mythos does not use improvement checks.' });
      skill.improve = false;
      continue;
    }
    const result = rollImprovementCheck(skill.value, rng);
    skill.value = result.after;
    skill.improve = false;
    results.push({ name: skill.name, ...result });
  }
  R.syncSkills(data);
  data.development ??= { log: [] };
  data.development.log ??= [];
  const phase = { at: new Date().toISOString(), results };
  data.development.log.push(phase);
  if (data.development.log.length > 30) data.development.log.splice(0, data.development.log.length - 30);
  return phase;
}

export const derive = (d, data) => R.derive(d, data || cached);

export function summary(data) {
  const d = data || defaults();
  return `${d.occupation?.name || 'Investigator'} · ${d.era}${d.age ? ` · age ${d.age}` : ''}`;
}

export function searchText(data) {
  const d = data || {};
  return [d.occupation?.name, d.era, d.player, d.residence, d.birthplace, ...(d.skills || []).map((s) => s.name), ...(d.weapons || []).map((w) => w.name)]
    .filter(Boolean).join(' ');
}

// ---------- rendered sheet ----------

const half = (v) => Math.floor(v / 2);
const fifth = (v) => Math.floor(v / 5);
const pct = (target, label) => rollBtn({ kind: 'pct', target, label }, String(target), 'Roll d100 vs this — Shift adds a bonus die, Ctrl a penalty die');

const CONDITIONS = [['majorWound', 'Major wound'], ['unconscious', 'Unconscious'], ['dying', 'Dying'], ['tempInsane', 'Temporary insanity'], ['indefInsane', 'Indefinite insanity']];
const IDENTITY = [['player', 'Player'], ['sex', 'Sex'], ['residence', 'Residence'], ['birthplace', 'Birthplace'], ['ownLanguage', 'Own language']];
const gearNames = (d) => (d.gear || []).map((g) => (typeof g === 'string' ? g : g?.name)).filter(Boolean);
/** "2 · ammo 6 · malfunction 100" after a weapon's damage and range. */
const weaponExtras = (w) => [w.attacks && `attacks ${w.attacks}`, w.ammo && `ammo ${w.ammo}`, w.malf && `malfunction ${w.malf}`].filter(Boolean);

const weaponRows = (d) => ((d.weapons || []).length
  ? d.weapons.map((w) => `<div class="sheet-kv"><span class="sk">${esc(w.name)}</span><span class="sv">` +
      rollBtn({ kind: 'pct', target: w.skill, label: `${w.name} attack` }, `${w.skill}%`, w.skillName ? `Attack roll with ${w.skillName}` : 'Attack roll') +
      ` · ${linkDice(esc(w.damage || ''))}${w.range ? ` · ${esc(w.range)}` : ''}${weaponExtras(w).map((x) => ` · ${esc(x)}`).join('')}</span></div>`).join('')
  : '<div class="muted small">Unarmed.</div>');

/** What a Keeper needs from this sheet in a fight (the encounter tracker).
 *  Rolls work; nothing in it edits the sheet. */
export function combatHtml(data) {
  const d = { ...defaults(), ...(data || {}) }, chars = d.characteristics || {};
  const handy = (d.skills || []).filter((s) => /^(Fighting|Firearms|First Aid|Medicine|Stealth|Spot Hidden|Listen|Throw)/.test(s.name || ''));
  return `<div class="sheet sheet-coc">
    <div class="sheet-head"><span class="sheet-title">${esc(summary(d))}</span></div>
    ${kvHtml('Hit points', `${esc(d.hp?.current)} of ${esc(d.hp?.max)} on the sheet`) +
      kvHtml('Dodge', pct(d.dodge, 'Dodge')) + kvHtml('Damage bonus', `${esc(d.damageBonus)} · build ${esc(d.build)}`) + kvHtml('Move', esc(String(d.move))) +
      kvHtml('STR · CON · DEX · POW', ['STR', 'CON', 'DEX', 'POW'].map((k) => pct(chars[k] ?? 50, `${CHAR_NAMES[k]} roll`)).join(' · ')) +
      kvHtml('Sanity · Luck', `${pct(d.san?.current ?? 0, 'Sanity roll')} · ${pct(d.luck ?? 0, 'Luck roll')}`)}
    ${sectionHtml('Weapons', weaponRows(d))}
    ${handy.length ? sectionHtml('Skills', `<div class="sheet-skills">${handy.map((s) => `<div class="sheet-skill">${rollBtn({ kind: 'pct', target: s.value, label: s.name }, `${s.name} ${s.value}%`, `Hard ${half(s.value)}, extreme ${fifth(s.value)}`)}</div>`).join('')}</div>`) : ''}
  </div>`;
}

export function html(data) {
  const d = { ...defaults(), ...(data || {}) };
  d.backstory ||= {};
  const charTiles = CHARS.map((k) => {
    const v = d.characteristics[k] ?? 50;
    return `<div class="sb-ab"><div class="ab-n">${k}</div>` +
      `<div class="ab-v">${rollBtn({ kind: 'pct', target: v, label: `${CHAR_NAMES[k]} roll` }, String(v), 'Roll d100 vs this — Shift bonus die, Ctrl penalty die')}</div>` +
      `<div class="ab-m muted">${half(v)} / ${fifth(v)}</div></div>`;
  }).join('');

  const skills = (d.skills || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const skillRows = skills.map((s) =>
    `<div class="sheet-skill">${s.occupational ? '●' : '○'}${s.improve ? ' <span title="Marked for a development check">✓</span>' : ''} ${rollBtn({ kind: 'pct', target: s.value, label: s.name }, `${s.name} ${s.value}%`, `Hard ${half(s.value)}, extreme ${fifth(s.value)}. Roll — Shift bonus die, Ctrl penalty die`)}</div>`).join('');

  const identity = IDENTITY.filter(([k]) => d[k]).map(([k, lab]) => kvHtml(lab, esc(d[k]))).join('');
  const back = BACKSTORY.filter(([k]) => d.backstory[k]);
  const money = [['Cash', d.cash], ['Spending level', d.spendingLevel], ['Assets', d.assets]].filter(([, v]) => v);
  const gear = gearNames(d);
  const pending = (d.skills || []).filter((s) => s.improve && canImprove(s)).length;
  const lastPhase = d.development?.log?.[d.development.log.length - 1];
  const development = lastPhase?.results?.map((result) => result.skipped
    ? `${esc(result.name)}: skipped`
    : `${esc(result.name)}: ${esc(result.roll)} vs ${esc(result.before)}${result.improved ? ` · +${esc(result.gain)} → ${esc(result.after)}` : ' · no increase'}`).join('<br>');

  return `<div class="sheet sheet-coc">
    <div class="sheet-head">
      <span class="sheet-title">${esc(summary(d))}</span>
    </div>
    ${identity ? `<div class="sheet-identity">${identity}</div>` : ''}
    <div class="sb-abilities">${charTiles}</div>
    ${sectionHtml('Derived',
      kvHtml('Hit points', `${stepHtml(d.hp.current, 'hp.current', { max: d.hp.max, label: 'Hit points' })} <span class="muted small">of ${esc(d.hp.max)}</span>`) +
      kvHtml('Magic points', `${stepHtml(d.mp.current, 'mp.current', { max: d.mp.max, label: 'Magic points' })} <span class="muted small">of ${esc(d.mp.max)}</span>`) +
      kvHtml('Sanity', `${stepHtml(d.san.current, 'san.current', { max: d.san.max ?? 99, label: 'Sanity' })} ${pct(d.san.current, 'Sanity roll')} <span class="muted small">(start ${esc(d.san.start)}, max ${esc(d.san.max)})</span>`) +
      kvHtml('Luck', `${stepHtml(d.luck, 'luck', { max: 99, label: 'Luck' })} ${pct(d.luck, 'Luck roll')}`) +
      kvHtml('Damage bonus', `${esc(d.damageBonus)} · build ${esc(d.build)}`) +
      kvHtml('Move', esc(String(d.move))) +
      kvHtml('Dodge', pct(d.dodge, 'Dodge')) +
      `<div class="sheet-conditions small">${CONDITIONS.map(([k, lab]) => `<span${d[k] ? ' class="on"' : ''}>${boxesHtml(1, d[k] ? 1 : 0, k, lab)} ${lab}</span>`).join('')}</div>`)}
    ${sectionHtml('Skills', `<div class="sheet-skills">${skillRows || '<span class="muted small">No skills recorded.</span>'}</div>`)}
    ${pending || development ? sectionHtml('Development',
      `${pending ? `<div class="small"><strong>${pending}</strong> skill${pending === 1 ? '' : 's'} marked for improvement.</div>` : ''}` +
      `${development ? `<div class="muted small">Last phase:<br>${development}</div>` : ''}`) : ''}
    ${sectionHtml('Weapons', weaponRows(d))}
    ${gear.length || money.length ? sectionHtml('Gear & possessions', (gear.length ? `<div class="small">${esc(gear.join(', '))}</div>` : '') + money.map(([k, v]) => kvHtml(k, esc(v))).join('')) : ''}
    ${back.length ? sectionHtml('Backstory', back.map(([k, lab]) => kvHtml(`${d.keyConnection === k ? '★ ' : ''}${lab}`, esc(d.backstory[k]).replace(/\n/g, '<br>'))).join('')) : ''}
    ${(d.fellows || []).length ? sectionHtml('Fellow investigators', `<div class="small">${esc(d.fellows.join(', '))}</div>`) : ''}
    ${d.notes ? sectionHtml('Notes', `<div class="small">${esc(d.notes).replace(/\n/g, '<br>')}</div>`) : ''}
  </div>`;
}

// ---------- editor ----------

export function editor(block, save) {
  const d = block.data = { ...defaults(), ...(block.data || {}) };
  d.development = { log: [], ...(d.development || {}) };
  d.development.log ??= [];
  d.backstory = { ...defaults().backstory, ...(d.backstory || {}) };
  const wrap = el('div', { class: 'sb-form coc-form' });
  const reopen = () => wrap.dispatchEvent(new CustomEvent('sheet-reopen', { bubbles: true }));
  const commit = () => { R.syncSkills(d); save(); }; // weapons and dodge follow their skills
  const text = (key, attrs = {}) => textInput(d[key], (v) => { d[key] = v; save(); }, attrs);
  const flag = (key, lab) => el('label', { class: 'small sheet-flag' }, el('input', { type: 'checkbox', checked: !!d[key], onchange: (ev) => { d[key] = ev.target.checked; save(); } }), lab);

  const recompute = el('button', {
    class: 'ghost small', title: 'Work out hit points, magic points, damage bonus, build and move from the characteristics and age, dodge from the Dodge skill or DEX, and maximum sanity from Cthulhu Mythos',
    onclick: async () => {
      await loadData();
      const der = derive(d, cached);
      d.hp.max = der.hpMax; d.hp.current = Math.min(d.hp.current, der.hpMax);
      d.mp.max = der.mpMax; d.mp.current = Math.min(d.mp.current, der.mpMax);
      d.dodge = der.dodge; d.damageBonus = der.damageBonus; d.build = der.build; d.move = der.move;
      d.san.max = 99 - (Number(d.skills.find((s) => s.name === 'Cthulhu Mythos')?.value) || 0);
      d.san.current = Math.min(d.san.current, d.san.max);
      commit();
      reopen();
    },
  }, '↻ Recompute derived');

  wrap.append(
    el('div', { class: 'row' },
      frow('Occupation', textInput(d.occupation.name, (v) => { d.occupation.name = v; save(); })),
      frow('Era', text('era', { style: 'width:90px' })),
      frow('Age', numInput(d.age, (v) => { d.age = v; save(); }, { min: 15, max: 90 })),
      recompute),
    el('div', { class: 'sheet-edit-grid' }, IDENTITY.map(([k, lab]) => frow(lab, text(k)))),
    el('div', { class: 'sb-abrow coc-edit-chars' },
      ...CHARS.map((k) => el('label', {}, k,
        numInput(d.characteristics[k], (v) => { d.characteristics[k] = v; save(); }, { min: 1, max: 99 })))),
    el('div', { class: 'row' },
      frow('HP', numInput(d.hp.current, (v) => { d.hp.current = v; save(); })),
      frow('/ max', numInput(d.hp.max, (v) => { d.hp.max = v; save(); })),
      frow('MP', numInput(d.mp.current, (v) => { d.mp.current = v; save(); })),
      frow('/ max', numInput(d.mp.max, (v) => { d.mp.max = v; save(); })),
      frow('Luck', numInput(d.luck, (v) => { d.luck = v; save(); }))),
    el('div', { class: 'row' },
      frow('SAN now', numInput(d.san.current, (v) => { d.san.current = v; save(); })),
      frow('start', numInput(d.san.start, (v) => { d.san.start = v; save(); })),
      frow('max', numInput(d.san.max, (v) => { d.san.max = v; save(); })),
      frow('Move', numInput(d.move, (v) => { d.move = v; save(); })),
      frow('Build', numInput(d.build, (v) => { d.build = v; save(); })),
      frow('Damage bonus', text('damageBonus', { style: 'width:70px' })),
      frow('Dodge', numInput(d.dodge, (v) => { d.dodge = v; const s = d.skills.find((x) => x.name === 'Dodge'); if (s) s.value = v; save(); }))),
    el('div', { class: 'row' }, CONDITIONS.map(([k, lab]) => flag(k, lab))));

  const development = el('details', {});
  const developmentSummary = el('summary', {});
  const developmentBody = el('div', {});
  development.append(developmentSummary, developmentBody);
  function redrawDevelopment() {
    const marked = d.skills.filter((skill) => skill.improve);
    const last = d.development.log[d.development.log.length - 1];
    developmentSummary.textContent = `Development phase · ${marked.length} marked`;
    const status = el('div', { class: 'muted small' });
    const roll = el('button', {
      class: 'primary', disabled: !marked.length,
      onclick: () => {
        try {
          runDevelopment(d);
          save();
          reopen();
        } catch (err) {
          status.textContent = err.message;
          status.style.color = 'var(--danger)';
        }
      },
    }, `🎲 Roll ${marked.length || ''} improvement check${marked.length === 1 ? '' : 's'}`);
    const lastRows = last?.results?.map((result) => el('div', { class: 'small' }, result.skipped
      ? `${result.name}: skipped — ${result.reason}`
      : `${result.name}: rolled ${result.roll} vs ${result.before} — ${result.improved ? `+${result.gain}, now ${result.after}` : 'no increase'}`));
    developmentBody.replaceChildren(
      el('p', { class: 'muted small' },
        'After a skill succeeds during play, mark “improve” beside it. At the development phase, this rolls every marked check, applies successful 1d10 gains, clears the marks, and keeps a short audit log.'),
      marked.length ? el('p', { class: 'small' }, `Ready: ${marked.map((skill) => skill.name).join(', ')}`)
        : el('p', { class: 'muted small' }, 'No skills are marked yet.'),
      roll, status,
      lastRows?.length ? el('div', { class: 'card', style: 'margin-top:8px' },
        el('div', { class: 'small muted' }, 'Previous phase'), lastRows) : '');
  }
  redrawDevelopment();
  wrap.append(development);

  // ---- skills: pick a known one with its starting value, or type any ----
  const skillList = () => listEdit(d.skills, (s) => el('span', { class: 'row', style: 'flex:1' },
    el('label', { class: 'small sheet-flag' },
      el('input', { type: 'checkbox', checked: !!s.occupational, onchange: (ev) => { s.occupational = ev.target.checked; save(); } }), 'occ.'),
    el('label', { class: 'small sheet-flag', title: canImprove(s) ? 'Mark this after a successful use during play' : 'Cthulhu Mythos does not use improvement checks' },
      el('input', {
        type: 'checkbox', checked: !!s.improve && canImprove(s), disabled: !canImprove(s),
        onchange: (ev) => { s.improve = ev.target.checked; save(); redrawDevelopment(); },
      }), 'improve'),
    textInput(s.name, (v) => { s.name = v; save(); }, { placeholder: 'Skill', style: 'flex:1;min-width:120px' }),
    numInput(s.value, (v) => { s.value = v; commit(); }, { min: 0, max: 99 })),
    () => ({ name: '', value: 20, occupational: false, improve: false }), save);
  const skillsBox = el('div', {}, skillList());
  const skillPick = el('select', { 'aria-label': 'Add a skill from the list' }, el('option', { value: '' }, '+ Add a skill from the list…'));
  const weaponPick = el('select', { 'aria-label': 'Add a weapon from the list' }, el('option', { value: '' }, '+ Add a weapon from the list…'));
  const weaponsBox = el('div', {});
  skillPick.onchange = () => {
    let name = skillPick.value;
    skillPick.value = '';
    if (!name) return;
    if (/ \(any\)$/.test(name)) {
      const group = R.groupOf(name), spec = prompt(`${group}: which kind?`, R.specNames(group, cached)[0] || '');
      name = R.refName(name, spec, cached);
      if (!name) return;
    }
    if (!d.skills.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      d.skills.push({ name, value: R.baseOf(name, d.characteristics, cached), occupational: false, improve: false });
      d.skills.sort((a, b) => a.name.localeCompare(b.name));
      commit();
    }
    skillsBox.replaceChildren(skillList());
  };
  wrap.append(el('details', { open: true }, el('summary', {}, 'Skills'), skillsBox, skillPick));

  const weaponList = () => listEdit(d.weapons, (w) => {
    const pctInput = numInput(w.skill, (v) => { w.skill = v; delete w.skillName; link.value = ''; save(); }, { title: 'Chance to hit' });
    const link = el('select', { 'aria-label': `Skill used with ${w.name || 'this weapon'}`, title: 'Follows this skill when it improves', onchange: () => {
      if (link.value) { w.skillName = link.value; w.skill = Number(d.skills.find((s) => s.name === link.value)?.value) || w.skill; pctInput.value = w.skill; } else delete w.skillName;
      save();
    } }, el('option', { value: '' }, 'own %'), [...new Set([...d.skills.map((s) => s.name).filter((n) => /^(fighting|firearms|throw)/i.test(n)), w.skillName].filter(Boolean))].map((n) => el('option', { value: n }, n)));
    link.value = w.skillName || '';
    const cell = (key, placeholder, width) => textInput(w[key], (v) => { w[key] = v; save(); }, { placeholder, 'aria-label': placeholder, style: `width:${width}px` });
    return el('span', { class: 'row', style: 'flex:1' },
      textInput(w.name, (v) => { w.name = v; save(); }, { placeholder: 'Weapon', style: 'flex:1;min-width:130px' }), pctInput, link,
      cell('damage', '1D8+DB', 100), cell('range', 'range', 90), cell('attacks', 'attacks', 80), cell('ammo', 'ammo', 60), cell('malf', 'malf.', 60));
  }, () => ({ name: '', skill: 25, damage: '1D3+DB', range: '' }), save);
  weaponsBox.append(weaponList());
  weaponPick.onchange = () => {
    const w = cached?.weapons.find((x) => x.name === weaponPick.value);
    weaponPick.value = '';
    if (!w) return;
    d.weapons.push(R.weaponRow(w, d, cached));
    save();
    weaponsBox.replaceChildren(weaponList());
  };
  wrap.append(el('details', {}, el('summary', {}, 'Weapons'), weaponsBox, weaponPick));

  const money = el('div', { class: 'row' }, frow('Cash', text('cash')), frow('Spending level', text('spendingLevel')), frow('Assets', text('assets')),
    el('button', { class: 'ghost small', title: 'Fill these from Credit Rating and the era', onclick: async () => {
      await loadData();
      const m = R.moneyFor(cached, d.era, d.skills.find((s) => s.name === 'Credit Rating')?.value ?? 0);
      if (!m) return;
      Object.assign(d, { cash: m.cash, spendingLevel: m.spending, assets: m.assets });
      save(); reopen();
    } }, '↻ From Credit Rating'));
  wrap.append(el('details', {}, el('summary', {}, 'Gear & money'),
    listEdit(d.gear, (g) => textInput(g.name, (v) => { g.name = v; save(); }, { style: 'flex:1' }),
      () => ({ name: '' }), save), money));

  const keySel = el('select', { onchange: () => { if (keySel.value) d.keyConnection = keySel.value; else delete d.keyConnection; save(); } }, el('option', { value: '' }, 'None marked'), BACKSTORY.slice(0, 6).map(([k, lab]) => el('option', { value: k }, lab)));
  keySel.value = d.keyConnection || '';
  wrap.append(el('details', {}, el('summary', {}, 'Backstory'),
    BACKSTORY.map(([k, lab]) => frow(lab, areaInput(d.backstory[k], (v) => { d.backstory[k] = v; save(); }, { rows: k === 'story' ? 6 : 2, style: 'flex:1' }))),
    frow('Key connection', keySel),
    frow('Fellow investigators', areaInput((d.fellows || []).join('\n'), (v) => { d.fellows = v.split('\n').map((x) => x.trim()).filter(Boolean); save(); }, { rows: 3, style: 'flex:1', placeholder: 'One per line: Investigator - player' }))));

  wrap.append(frow('Notes', areaInput(d.notes, (v) => { d.notes = v; save(); }, { style: 'flex:1' })));

  loadData().then((data) => {
    const free = R.freeRefs(data, d.era), rest = data.skills.filter((s) => s.noPersonal).map((s) => s.name);
    const group = (lab, names) => el('optgroup', { label: lab }, names.map((n) => el('option', { value: n }, n.replace(' (any)', '…'))));
    skillPick.append(group('Skills', [...free.plain, ...rest].sort()), group('With a specialty', free.groups), group('Uncommon', free.uncommon));
    for (const g of new Set(data.weapons.map((w) => w.skill))) weaponPick.append(group(g, data.weapons.filter((w) => w.skill === g).map((w) => w.name)));
  }).catch(() => { skillPick.hidden = true; weaponPick.hidden = true; });
  return wrap;
}

// ---------- PDF ----------

export function writePdf(w, data) {
  const d = { ...defaults(), ...(data || {}) };
  w.line(summary(d), { bold: true });
  const identity = IDENTITY.filter(([k]) => d[k]).map(([k, lab]) => `${lab}: ${d[k]}`);
  if (identity.length) w.line(identity.join('   '));
  w.line(CHARS.map((k) => `${k} ${d.characteristics[k]}`).join('   '));
  w.line(`HP ${d.hp.current}/${d.hp.max}   MP ${d.mp.current}/${d.mp.max}   Luck ${d.luck}   SAN ${d.san.current} (start ${d.san.start})   DB ${d.damageBonus}   Build ${d.build}   Move ${d.move}   Dodge ${d.dodge}`);
  const states = CONDITIONS.filter(([k]) => d[k]).map(([, lab]) => lab);
  if (states.length) w.line(`Condition: ${states.join(', ')}`);
  const skills = (d.skills || []).slice().sort((a, b) => a.name.localeCompare(b.name));
  if (skills.length) w.para(`Skills: ${skills.map((s) => `${s.name} ${s.value}%${s.occupational ? '*' : ''}`).join(', ')}`);
  for (const wp of d.weapons || []) w.line(`Weapon: ${[`${wp.name} ${wp.skill}%`, wp.damage, wp.range && `range ${wp.range}`, ...weaponExtras(wp)].filter(Boolean).join(', ')}`);
  const gear = gearNames(d), money = [['Cash', d.cash], ['Spending level', d.spendingLevel], ['Assets', d.assets]].filter(([, v]) => v);
  if (gear.length) w.line(`Gear: ${gear.join(', ')}`);
  if (money.length) w.line(money.map(([k, v]) => `${k}: ${v}`).join('   '));
  for (const [k, lab] of BACKSTORY) if (d.backstory?.[k]) w.para(`${lab}: ${R.backstoryText(d, k)}`);
  if ((d.fellows || []).length) w.para(`Fellow investigators: ${d.fellows.join(', ')}`);
  const pending = (d.skills || []).filter((skill) => skill.improve && canImprove(skill));
  if (pending.length) w.line(`Development checks marked: ${pending.map((skill) => skill.name).join(', ')}`);
  const last = d.development?.log?.[d.development.log.length - 1];
  for (const result of last?.results || []) {
    w.line(result.skipped
      ? `Development: ${result.name} skipped`
      : `Development: ${result.name} rolled ${result.roll} vs ${result.before}; ${result.improved ? `+${result.gain}, now ${result.after}` : 'no increase'}`);
  }
  if (d.notes) w.para(d.notes);
}

// ---------- wizard ----------

export { wizard } from './coccreator.js';
