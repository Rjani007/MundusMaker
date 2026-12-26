// D&D 5.5e (2024 rules) character sheet + creation wizard, powered by the
// bundled SRD 5.2 content pack (public/srd52/, CC-BY-4.0).

import { levelUpPanel, choicesPanel } from './dndlevelup.js';
import { el, esc } from '../util.js';
import { api } from '../api.js';
import { addPacks, oldDownloads } from './dndpacks.js';
import { linkDice } from '../render.js';
import {
  boxesHtml, rollBtn, kvHtml, sectionHtml,
  frow, textInput, numInput, areaInput, listEdit,
} from './sheetlib.js';

export const label = 'D&D 5.5e (2024)';
export const tagline = 'The 2024 rules, with the whole SRD in the box.';

// ---------- SRD 5.2 data (lazy, cached) ----------

const cache = {};
async function fetchPack(name) {
  if (!cache[name]) {
    const res = await fetch(`srd52/${name}.json`);
    if (!res.ok) throw new Error(`srd52/${name}.json is missing. Run npm run srd52.`);
    cache[name] = await res.json();
  }
  return cache[name];
}
export async function loadData() {
  const [classes, species, backgrounds, feats, spells, equipment, magic, options, progression] = await Promise.all(
    ['classes', 'species', 'backgrounds', 'feats', 'spells', 'equipment', 'magicitems', 'options', 'progression'].map(fetchPack));
  return {
    classes: classes.classes.map(c => {
      const p = progression.classes.find(p => p.name === c.name) || {};
      const sk = p.startingProficiencies?.skills?.[0] || {};
      return { ...c, subclass: c.subclass ? { ...c.subclass, ...p.subclassRules?.find(s => s.name === c.subclass.name) } : null,
        progression: p, skills: { choose: sk.any || sk.choose?.count || c.skills.choose,
        from: (sk.any ? SKILLS.map(([n]) => n) : sk.choose?.from || c.skills.from).map(canonSkill) } };
    }), species: species.species, backgrounds: backgrounds.backgrounds.map(b => ({ ...b,
      skills: b.skills.map(canonSkill), equipment: b.equipment || b.text.match(/Equipment:\.?\s*([^\n]+)/i)?.[1] || '' })),
    feats: feats.feats.map(f => ({ ...f, ...progression.feats?.find(p => p.name === f.name) })), spells: spells.spells,
    equipment: [...equipment.equipment, ...magic.items], options,
  };
}

// ---------- creator data: bundled SRD + the user's imported library (1.2) ----------

let creatorCache = null;
export function invalidateCreatorData() { creatorCache = null; }

/**
 * What the creation wizard and the level-up panel see: bundled SRD 5.2 plus
 * everything creation-shaped from the user's imported library packs, which
 * dndpacks.js adds to it.
 */
export async function loadCreatorData() {
  if (creatorCache) return creatorCache;
  const base = await loadData();
  const merged = {
    ...base,
    classes: base.classes.map((c) => ({
      ...c,
      subclasses: c.subclass ? [{ ...c.subclass, _pack: 'SRD 5.2' }] : [],
    })),
    species: [...base.species],
    backgrounds: [...base.backgrounds],
    feats: [...base.feats],
    spells: base.spells.map((s) => ({ ...s })),
    equipment: base.equipment.map(e => ({ ...e, kind: e.kind || e.category })),
    warnings: [],
  };
  let packs = [];
  try {
    // Re-importing an old pack must make its newer progression available.
    // Bundled rows still win; other name clashes use the newest local import.
    const metas = (await api.library()).sort((a, b) => String(b.imported || '').localeCompare(String(a.imported || '')) || String(a.id).localeCompare(String(b.id)));
    packs = (await Promise.all(metas.map(async (meta) => {
      try { return { meta, pack: await api.libraryPack(meta.id) }; } catch { merged.warnings.push(`Could not load ${meta.name || meta.id}. Reopen the creator after checking the Library.`); return null; }
    }))).filter(Boolean);
  } catch { merged.warnings.push('The local Library could not be read. Bundled SRD choices are still available.'); }

  addPacks(merged, packs.map(({ meta, pack }) => ({ name: meta.name || 'Imported pack', data: pack })));
  const old = [...new Set(oldDownloads(packs.map(({ meta }) => meta)).map((meta) => meta.name))];
  if (old.length) merged.warnings.push(`${old.join(' and ')} came from an older download. Download ${old.length > 1 ? 'them' : 'it'} again in the Library to get starting gear, spell lists and subclass spells right.`);
  creatorCache = merged;
  return merged;
}

// the wizard loads this instead of plain loadData (create.js prefers wizardData)
export const wizardData = loadCreatorData;

// ---------- rules constants ----------

export { ABILITIES, SKILLS, mod, profBonus, defaults } from './dndrules.js';
import { ABILITIES, ABILITY_NAMES, SKILLS, canonSkill, mod, profBonus, defaults, fmtMod, passivePerception, skillBonus, attackBonus, usesText } from './dndrules.js';

export function summary(data) {
  const d = data || defaults();
  return `Level ${d.klass.level} ${d.species.name} ${d.klass.name}${d.klass.subclass ? ` (${d.klass.subclass})` : ''}`.replace(/\s+/g, ' ').trim();
}

export function searchText(data) {
  const d = data || {};
  return [d.species?.name, d.klass?.name, d.klass?.subclass, d.background?.name,
    ...(d.features || []).map((f) => f.name),
    ...(d.spellcasting?.prepared || []), ...(d.spellcasting?.cantrips || []),
  ].filter(Boolean).join(' ');
}

// ---------- rendered sheet ----------

const savePills = (d, pb) => ABILITIES.map((a) => {
  const isProf = (d.saves || []).includes(a);
  const m = mod(d.abilities?.[a]) + (isProf ? pb : 0);
  return `<span class="sheet-pill${isProf ? ' on' : ''}">${rollBtn({ kind: 'check', mod: m, label: `${ABILITY_NAMES[a]} save` }, `${a.toUpperCase()} ${fmtMod(m)}`, 'Roll save — Shift/Ctrl for adv/dis')}</span>`;
}).join(' ');

const toHit = (atk) => { const b = attackBonus(atk); return b == null ? esc(atk.bonus) : rollBtn({ kind: 'check', mod: b, label: `${atk.name} attack` }, `${fmtMod(b)} to hit`, 'Attack roll — Shift/Ctrl adv/dis'); };
const attackRows = (d) => ((d.attacks || []).length
  ? d.attacks.map((atk) => `<div class="sheet-kv"><span class="sk">${esc(atk.name)}</span><span class="sv">` +
      toHit(atk) +
      ` · ${linkDice(esc(atk.damage || ''))}${atk.notes ? ` <span class="muted">${esc(atk.notes)}</span>` : ''}</span></div>`).join('')
  : '<div class="muted small">No attacks recorded.</div>');
const initiativeBonus = (d) => mod(d.abilities?.dex) + (Number(d.initiativeBonus) || 0);
const spellLine = (sc) => `${esc((sc.ability || '').toUpperCase())} · save DC ${esc(sc.dc ?? '—')} · ${rollBtn({ kind: 'check', mod: sc.attackBonus || 0, label: 'Spell attack' }, `${fmtMod(sc.attackBonus || 0)} to hit`, 'Spell attack roll')}`;

/** What a GM needs from this sheet in a fight (the encounter tracker). Rolls
 *  work; nothing in it edits the sheet. */
export function combatHtml(data) {
  const d = { ...defaults(), ...(data || {}) }, pb = profBonus(d.klass?.level), sc = d.spellcasting;
  const slots = Object.entries(sc?.slots || {}).filter(([, s]) => s.max > 0)
    .map(([lvl, s]) => `level ${lvl}: ${Math.max(0, s.max - (s.used || 0))}/${s.max}`).join(' · ');
  return `<div class="sheet sheet-dnd">
    <div class="sheet-head"><span class="sheet-title">${esc(summary({ ...d, klass: d.klass || {}, species: d.species || {} }))}</span></div>
    ${kvHtml('AC', esc(d.ac)) + kvHtml('Speed', `${esc(d.speed)} ft.`) + kvHtml('Hit points', `${esc(d.hp?.current)} / ${esc(d.hp?.max)} on the sheet`) +
      kvHtml('Initiative', rollBtn({ kind: 'check', mod: initiativeBonus(d), label: 'Initiative' }, fmtMod(initiativeBonus(d)), 'Roll initiative')) +
      kvHtml('Passive Perception', esc(passivePerception({ ...d, abilities: d.abilities || {} }, pb)))}
    ${sectionHtml('Saving throws', `<div class="sheet-pills">${savePills(d, pb)}</div>`)}
    ${sectionHtml('Attacks', attackRows(d))}
    ${sc ? sectionHtml('Spells', kvHtml('Casting', spellLine(sc)) + (slots ? kvHtml('Slots left', esc(slots)) : '') +
      (sc.cantrips?.length ? kvHtml('Cantrips', esc(sc.cantrips.join(', '))) : '') +
      ([...(sc.prepared || []), ...(sc.alwaysPrepared || [])].length ? kvHtml('Prepared', esc([...(sc.prepared || []), ...(sc.alwaysPrepared || [])].join(', '))) : '')) : ''}
    ${d.features?.length ? sectionHtml('Features', `<div class="small">${d.features.map((f) => `<span title="${esc(f.text || '')}">${esc(f.name)}</span>`).join(' · ')}</div>`) : ''}
  </div>`;
}

export function html(data) {
  const d = { ...defaults(), ...(data || {}) };
  const pb = profBonus(d.klass.level);
  const abilityTiles = ABILITIES.map((a) => {
    const m = mod(d.abilities[a]);
    return `<div class="sb-ab"><div class="ab-n">${a.toUpperCase()}</div>` +
      `<div class="ab-v">${esc(d.abilities[a] ?? 10)}</div>` +
      `<div class="ab-m">${rollBtn({ kind: 'check', mod: m, label: `${ABILITY_NAMES[a]} check` }, fmtMod(m), 'Roll — Shift for advantage, Ctrl for disadvantage')}</div></div>`;
  }).join('');

  const skillRows = SKILLS.map(([name, a]) => {
    const entry = (d.skills || []).find((s) => s.key === name);
    const bonus = skillBonus(d, name, pb);
    const mark = entry ? (entry.prof === 'expert' ? '◉' : '●') : '○';
    return `<div class="sheet-skill">${mark} ${rollBtn({ kind: 'check', mod: bonus, label: name }, `${name} ${fmtMod(bonus)}`, 'Roll — Shift/Ctrl for adv/dis')} <span class="muted">(${a.toUpperCase()})</span></div>`;
  }).join('');

  let spellsHtml = '';
  if (d.spellcasting) {
    const sc = d.spellcasting;
    const slotRows = Object.entries(sc.slots || {}).filter(([, s]) => s.max > 0)
      .map(([lvl, s]) => kvHtml(`Level ${lvl} slots`, boxesHtml(s.max, s.used || 0, `spellcasting.slots.${lvl}.used`, `Level ${lvl} spell slots`)))
      .join('');
    spellsHtml = sectionHtml('Spellcasting',
      kvHtml('Ability', spellLine(sc)) +
      slotRows +
      ((sc.cantrips || []).length ? kvHtml('Cantrips', esc(sc.cantrips.join(', '))) : '') +
      ((sc.prepared || []).length ? kvHtml('Prepared', esc(sc.prepared.join(', '))) : ''));
    if (sc.alwaysPrepared?.length) spellsHtml += sectionHtml('Always prepared', esc(sc.alwaysPrepared.join(', ')));
    if (sc.spellbook?.length) spellsHtml += sectionHtml('Spellbook', esc(sc.spellbook.join(', ')));
  }

  const features = (d.features || []).map((f) =>
    `<div class="sheet-feature"><strong>${esc(f.name)}</strong>${f.source ? ` <span class="muted small">(${esc(f.source)})</span>` : ''}<div class="sheet-feature-text">${esc(f.text || '').replace(/\n/g, '<br>')}</div></div>`).join('');

  const equipment = (d.equipment || []).map((e) => `${esc(e.name)}${e.qty > 1 ? ` ×${esc(e.qty)}` : ''}`).join(', ');

  return `<div class="sheet sheet-dnd">
    <div class="sheet-head">
      <span class="sheet-title">${esc(summary(d))}</span>
      <span class="muted">${esc(d.background.name ? `${d.background.name} background` : '')}${d.background.feat ? ` · ${esc(d.background.feat)}` : ''}</span>
    </div>
    <div class="sb-abilities">${abilityTiles}</div>
    ${sectionHtml('Combat',
      kvHtml('AC', esc(d.ac)) + kvHtml('Initiative', rollBtn({ kind: 'check', mod: initiativeBonus(d), label: 'Initiative' }, fmtMod(initiativeBonus(d)), 'Roll initiative')) +
      kvHtml('Speed', `${esc(d.speed)} ft.`) +
      kvHtml('Hit points', `${esc(d.hp.current)} / ${esc(d.hp.max)}${d.hp.temp ? ` (+${esc(d.hp.temp)} temp)` : ''}`) +
      kvHtml('Hit dice', `${boxesHtml(d.klass.level, d.hitDice.spent || 0, 'hitDice.spent', 'Hit dice spent')} d${esc(d.klass.hitDie)}`) +
      kvHtml('Death saves', `${boxesHtml(3, d.deathSaves?.success || 0, 'deathSaves.success', 'Death save successes')} successes · ${boxesHtml(3, d.deathSaves?.failure || 0, 'deathSaves.failure', 'Death save failures')} failures`) +
      kvHtml('Proficiency', fmtMod(pb)))}
    ${sectionHtml('Saving throws', `<div class="sheet-pills">${savePills(d, pb)}</div>`)}
    ${sectionHtml('Skills', `<div class="sheet-skills">${skillRows}</div>` + kvHtml('Passive Perception', String(passivePerception(d, pb))))}
    ${sectionHtml('Attacks', attackRows(d))}
    ${spellsHtml}
    ${d.innateSpells?.length ? sectionHtml('Spells from features and feats', d.innateSpells.map(s => kvHtml(s.name, `${esc(s.source)} · ${esc((s.ability || '').toUpperCase())}${s.uses ? ` · ${esc(usesText(s.uses))}` : ''}`)).join('')) : ''}
    ${d.languages?.length ? sectionHtml('Languages & proficiencies', kvHtml('Languages', esc(d.languages.join(', '))) + kvHtml('Training', esc([...(d.proficiencies?.armor || []), ...(d.proficiencies?.weapons || []), ...(d.proficiencies?.tools || [])].join(', ')))) : ''}
    ${features ? sectionHtml('Features & traits', features) : ''}
    ${equipment ? sectionHtml('Equipment', `<div class="small">${equipment}</div>` + kvHtml('Coins', `${esc(d.coins.gp || 0)} gp, ${esc(d.coins.sp || 0)} sp, ${esc(d.coins.cp || 0)} cp`)) : ''}
    ${Object.values(d.personality || {}).some(Boolean) ? sectionHtml('Personality',
      ['traits', 'ideals', 'bonds', 'flaws'].filter((k) => d.personality[k]).map((k) => kvHtml(k[0].toUpperCase() + k.slice(1), esc(d.personality[k]))).join('')) : ''}
    ${d.notes ? sectionHtml('Notes', `<div class="small">${esc(d.notes).replace(/\n/g, '<br>')}</div>`) : ''}
  </div>`;
}

// ---------- editor ----------

export function editor(block, save) {
  const d = block.data = { ...defaults(), ...(block.data || {}) };
  const wrap = el('div', { class: 'sb-form' });

  wrap.append(
    el('div', { class: 'row' },
      frow('Species', textInput(d.species.name, (v) => { d.species.name = v; save(); })),
      frow('Class', textInput(d.klass.name, (v) => { d.klass.name = v; save(); invalidateAdvancePreview(); })),
      frow('Subclass', textInput(d.klass.subclass, (v) => { d.klass.subclass = v; save(); invalidateAdvancePreview(); })),
      frow('Level', numInput(d.klass.level, (v) => { d.klass.level = Math.max(1, v); save(); invalidateAdvancePreview(); }, { min: 1, max: 20 }))),
    el('div', { class: 'row' },
      frow('Background', textInput(d.background.name, (v) => { d.background.name = v; save(); })),
      frow('Origin feat', textInput(d.background.feat, (v) => { d.background.feat = v; save(); }))),
    el('div', { class: 'sb-abrow' },
      ...ABILITIES.map((a) => el('label', {}, a.toUpperCase(),
        numInput(d.abilities[a], (v) => { d.abilities[a] = v; save(); if (a === 'con') invalidateAdvancePreview(); }, { min: 1, max: 30 })))),
    el('div', { class: 'row' },
      frow('AC', numInput(d.ac, (v) => { d.ac = v; if (d.defense) d.defense.automatic = false; save(); })),
      frow('Speed', numInput(d.speed, (v) => { d.speed = v; save(); })),
      frow('HP max', numInput(d.hp.max, (v) => { d.hp.max = v; save(); })),
      frow('HP now', numInput(d.hp.current, (v) => { d.hp.current = v; save(); })),
      frow('Temp', numInput(d.hp.temp, (v) => { d.hp.temp = v; save(); }))),
    el('div', { class: 'row small' }, 'Save proficiencies: ',
      ...ABILITIES.map((a) => el('label', { style: 'display:flex;gap:3px;align-items:center' },
        el('input', {
          type: 'checkbox', checked: d.saves.includes(a),
          onchange: (ev) => {
            d.saves = ev.target.checked ? [...d.saves, a] : d.saves.filter((x) => x !== a);
            save();
          },
        }), a.toUpperCase()))));

  const advanceDetails = levelUpPanel(d, save, loadCreatorData);
  const choices = choicesPanel(d, save, loadCreatorData);
  function invalidateAdvancePreview() { for (const panel of [advanceDetails, choices]) panel.dispatchEvent(new Event('advance-refresh')); }
  wrap.append(advanceDetails, choices);
  wrap.append(el('p', { class: 'small muted' }, 'Changing AC or an attack’s numbers here makes them manual. Level-up preserves those overrides.'));

  // skills: none / proficient / expertise
  const skillsWrap = el('div', { class: 'sheet-edit-skills' });
  for (const [name] of SKILLS) {
    const sel = el('select', {},
      el('option', { value: '' }, '—'),
      el('option', { value: 'prof' }, 'proficient'),
      el('option', { value: 'expert' }, 'expertise'));
    sel.value = (d.skills.find((s) => s.key === name) || {}).prof || '';
    sel.addEventListener('change', () => {
      d.skills = d.skills.filter((s) => s.key !== name);
      if (sel.value) d.skills.push({ key: name, prof: sel.value });
      save();
    });
    skillsWrap.append(el('label', { class: 'small' }, name, sel));
  }
  wrap.append(el('details', {}, el('summary', {}, 'Skills'), skillsWrap));

  function manualAttack(atk) {
    for (const key of ['ability', 'baseDamage', 'monkWeapon', 'weaponDamage', 'proficient', 'ranged']) delete atk[key];
  }
  wrap.append(el('details', {}, el('summary', {}, 'Attacks'),
    listEdit(d.attacks, (atk) => el('span', { class: 'row', style: 'flex:1' },
      textInput(atk.name, (v) => { atk.name = v; save(); }, { placeholder: 'Name', style: 'flex:1' }),
      numInput(atk.bonus, (v) => { atk.bonus = v; manualAttack(atk); save(); }, { title: 'to hit' }),
      textInput(atk.damage, (v) => { atk.damage = v; manualAttack(atk); save(); }, { placeholder: '1d8+3 slashing', style: 'flex:1' })),
      () => ({ name: '', bonus: 0, damage: '' }), save)));

  wrap.append(el('details', {}, el('summary', {}, 'Equipment & coins'),
    listEdit(d.equipment, (eq) => el('span', { class: 'row', style: 'flex:1' },
      textInput(eq.name, (v) => { eq.name = v; save(); }, { style: 'flex:1' }),
      numInput(eq.qty ?? 1, (v) => { eq.qty = v; save(); }, { min: 1 })),
      () => ({ name: '', qty: 1 }), save),
    el('div', { class: 'row' },
      frow('gp', numInput(d.coins.gp, (v) => { d.coins.gp = v; save(); })),
      frow('sp', numInput(d.coins.sp, (v) => { d.coins.sp = v; save(); })),
      frow('cp', numInput(d.coins.cp, (v) => { d.coins.cp = v; save(); })))));

  // spellcasting (toggleable)
  const scWrap = el('div', {});
  const renderSc = () => {
    scWrap.innerHTML = '';
    if (!d.spellcasting) {
      scWrap.append(el('button', {
        class: 'ghost small',
        onclick: () => { d.spellcasting = { ability: 'int', dc: 8 + profBonus(d.klass.level) + mod(d.abilities.int), attackBonus: profBonus(d.klass.level) + mod(d.abilities.int), slots: { 1: { max: 2, used: 0 } }, cantrips: [], prepared: [] }; save(); renderSc(); },
      }, '+ Add spellcasting'));
      return;
    }
    const sc = d.spellcasting;
    scWrap.append(
      el('div', { class: 'row' },
        frow('Ability', textInput(sc.ability, (v) => { sc.ability = v; save(); }, { style: 'width:60px' })),
        frow('Save DC', numInput(sc.dc, (v) => { sc.dc = v; save(); })),
        frow('Attack', numInput(sc.attackBonus, (v) => { sc.attackBonus = v; save(); })),
        el('button', { class: 'ghost danger small', onclick: () => { d.spellcasting = null; save(); renderSc(); } }, 'Remove')),
      el('div', { class: 'row' },
        ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => frow(`L${lvl} slots`, numInput(sc.slots?.[lvl]?.max ?? 0, (v) => {
          sc.slots ??= {};
          sc.slots[lvl] = { max: v, used: Math.min(sc.slots[lvl]?.used || 0, v) };
          save();
        }, { min: 0, max: 9 })))),
      frow('Cantrips', textInput((sc.cantrips || []).join(', '), (v) => { sc.cantrips = v.split(',').map((s) => s.trim()).filter(Boolean); save(); }, { placeholder: 'comma-separated', style: 'flex:1' })),
      ...[['Prepared', 'prepared'], ...(sc.alwaysPrepared?.length ? [['Always prepared', 'alwaysPrepared']] : []), ...(sc.spellbook ? [['Spellbook', 'spellbook']] : [])].map(([title, key]) =>
        frow(title, textInput((sc[key] || []).join(', '), (v) => { sc[key] = v.split(',').map((s) => s.trim()).filter(Boolean); save(); }, { placeholder: 'comma-separated', style: 'flex:1' }))),
      el('p', { class: 'small muted' }, 'To pick from lists instead, open Choices above.'));
  };
  renderSc();
  wrap.append(el('details', {}, el('summary', {}, 'Spellcasting'), scWrap));

  wrap.append(el('details', {}, el('summary', {}, 'Features & traits'),
    listEdit(d.features, (f) => el('span', { style: 'flex:1' },
      el('div', { class: 'row' },
        textInput(f.name, (v) => { f.name = v; save(); }, { placeholder: 'Feature', style: 'flex:1' }),
        textInput(f.source, (v) => { f.source = v; save(); }, { placeholder: 'Source', style: 'width:120px' })),
      areaInput(f.text, (v) => { f.text = v; save(); }, { placeholder: 'What it does…' })),
      () => ({ name: '', source: '', text: '' }), save)));

  wrap.append(el('details', {}, el('summary', {}, 'Personality & notes'),
    ...['traits', 'ideals', 'bonds', 'flaws'].map((k) =>
      frow(k[0].toUpperCase() + k.slice(1), textInput(d.personality[k], (v) => { d.personality[k] = v; save(); }, { style: 'flex:1' }))),
    areaInput(d.notes, (v) => { d.notes = v; save(); }, { placeholder: 'Notes…' })));

  return wrap;
}

// ---------- PDF ----------

export function writePdf(w, data) {
  const d = { ...defaults(), ...(data || {}) };
  const pb = profBonus(d.klass.level);
  w.line(summary(d), { bold: true });
  if (d.background.name) w.line(`${d.background.name} background${d.background.feat ? ` — ${d.background.feat}` : ''}`);
  w.line(ABILITIES.map((a) => `${a.toUpperCase()} ${d.abilities[a]} (${fmtMod(mod(d.abilities[a]))})`).join('   '));
  w.line(`AC ${d.ac}   Initiative ${fmtMod(initiativeBonus(d))}   Speed ${d.speed} ft.   HP ${d.hp.max}   Hit dice ${d.klass.level}d${d.klass.hitDie}   Proficiency ${fmtMod(pb)}`);
  w.line(`Passive Perception ${passivePerception(d, pb)}   Death saves: ${d.deathSaves?.success || 0} successes, ${d.deathSaves?.failure || 0} failures`);
  w.line(`Saves: ${ABILITIES.map((a) => `${a.toUpperCase()} ${fmtMod(mod(d.abilities[a]) + (d.saves.includes(a) ? pb : 0))}${d.saves.includes(a) ? '*' : ''}`).join(', ')}`);
  const profSkills = SKILLS.filter(([n]) => d.skills.some((s) => s.key === n));
  if (profSkills.length) {
    w.line(`Skills: ${profSkills.map(([n]) => `${n} ${fmtMod(skillBonus(d, n, pb))}`).join(', ')}`);
  }
  for (const atk of d.attacks || []) { const b = attackBonus(atk); w.line(`Attack: ${atk.name} ${b == null ? atk.bonus : `${fmtMod(b)} to hit`}, ${atk.damage || ''} ${atk.notes || ''}`); }
  if (d.spellcasting) {
    const sc = d.spellcasting;
    w.line(`Spellcasting (${(sc.ability || '').toUpperCase()}): DC ${sc.dc}, ${fmtMod(sc.attackBonus || 0)} to hit; slots ${Object.entries(sc.slots || {}).filter(([, s]) => s.max).map(([l, s]) => `L${l}: ${s.max}`).join(', ')}`);
    if (sc.cantrips?.length) w.line(`Cantrips: ${sc.cantrips.join(', ')}`);
    if (sc.prepared?.length) w.line(`Prepared: ${sc.prepared.join(', ')}`);
    if (sc.alwaysPrepared?.length) w.line(`Always prepared: ${sc.alwaysPrepared.join(', ')}`);
    if (sc.spellbook?.length) w.line(`Spellbook: ${sc.spellbook.join(', ')}`);
  }
  if (d.innateSpells?.length) w.line(`Spells from features and feats: ${d.innateSpells.map((s) => `${s.name} (${[s.source, usesText(s.uses)].filter(Boolean).join(', ')})`).join('; ')}`);
  if (d.equipment?.length) w.line(`Equipment: ${d.equipment.map((e) => e.qty > 1 ? `${e.name} x${e.qty}` : e.name).join(', ')}`);
  for (const f of d.features || []) w.para(`${f.name}${f.source ? ` (${f.source})` : ''}. ${f.text || ''}`);
  for (const k of ['traits', 'ideals', 'bonds', 'flaws']) {
    if (d.personality?.[k]) w.line(`${k[0].toUpperCase() + k.slice(1)}: ${d.personality[k]}`);
  }
  if (d.notes) w.para(d.notes);
}

export { wizard } from './dndcreator.js';
