// The D&D character creator: what each step shows. What a draft still needs is
// in dnddraft.js, the choices in dndchoices.js, the finished sheet in dndbuild.js.

import { el } from '../util.js';
import { randomName } from '../names.js';
import { MANNERS, WANTS, HIDES } from '../ideatables.js';
import { choicePicker, askList, pickList, improvementPicker } from './choicepicker.js';
import { field, input, area, radios, stepper, plural } from './creatorui.js';
import { familiarHtml } from './familiar.js';
import { ABILITIES, ABILITY_NAMES, STANDARD_ARRAY, POINT_BUY_COST, mod, fmtMod, unique, sourceLabel, isAvailable, finalAbilities, abilityOrder, recommendedAbilities,
  validateBackground, parseEquipment, armorWeight, basesFor, madeFrom } from './dndrules.js';
import { whoIs, effectsOf, notedFeatures, featTitle } from './dndchoices.js';
import { improvementLevels, improvementProblem, improvementRow, beforeImprovement, buildCharacter, gearOptions, startingGear, higherLevelGear, draftFeats } from './dndbuild.js';
import { TIDIED, draftState, answered, answer, stepProblem, ownBackground, MISSING_TABLE } from './dnddraft.js';
import { autoDraft, packBag, packFor, addHigherGear } from './dndauto.js';

const kept = (d, key) => (d.browse ??= {})[key] ??= {};
const rowsOf = (ctx, key, d) => ctx.data[key].filter((x) => isAvailable(x, d));
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const roll = (sides) => 1 + Math.floor(Math.random() * sides);
const prose = (rows) => (rows || []).map((f) => `${f.name}\n${f.text || ''}`).join('\n\n');
const select = (label, options, value, onPick, blank) => {
  const node = el('select', { onchange: () => onPick(node.value) }, blank == null ? null : el('option', { value: '' }, blank), options.map((o) => el('option', { value: Array.isArray(o) ? o[0] : o }, Array.isArray(o) ? o[1] : o)));
  node.value = value ?? '';
  return field(label, node);
};

// ---------- the draft so far ----------

/** Scores that suit the class, as its subclass makes it. */
const suited = (d) => recommendedAbilities(whoIs(d).klass);
/** Those scores, until somebody changes them. */
function seed(d) {
  const same = (key) => d[key] == null || JSON.stringify(d[key]) === d.seeds?.[key], put = (key, value) => { d[key] = value; (d.seeds ??= {})[key] = JSON.stringify(value); };
  d.abilityMethod ??= 'standard';
  if (d.klass && same('abilities')) put('abilities', suited(d));
  if (d.klass && d.background && (same('bgBonus') || validateBackground(d))) {
    const allowed = d.background.abilities?.length ? d.background.abilities : ABILITIES, best = abilityOrder(whoIs(d).klass).filter((a) => allowed.includes(a));
    if (best.length > 1) put('bgBonus', { mode: '2+1', two: best[0], one: best[1], three: best.slice(0, 3) });
  }
}

const ASKED = ['subclassPick', 'improvements', 'excludedSources', 'replaced', ...TIDIED], BUILT = ['abilities', 'bgBonus', 'equipmentText', 'armor', 'shield', 'gold', 'acOverride', 'hpMethod', 'hpRolls', 'featureChoices'];
let memo = {}, built = {};

/** draftState(), worked out again only when an answer it reads has changed. */
function soFar(d, data) {
  seed(d);
  const key = JSON.stringify([d.klass?.name, d.species?.name, d.background?.custom ? d.own : d.background?.name, ...ASKED.map((k) => d[k])]);
  if (memo.key !== key || memo.data !== data) memo = { key, data, state: draftState(d, data) };
  const { state } = memo, tidied = Object.fromEntries(TIDIED.map((k) => [k, state.draft[k]]));
  // A pack nobody touched follows the choices it came from.
  if (d.klass && d.background) { const gear = startingGear({ ...d, ...tidied }); if (d.equipmentText == null || (d.equipmentText === d.gearSeed && d.gearSeed !== gear)) packBag(d, data, gear); }
  return { ...state, draft: { ...d, ...tidied } };
}

/** The sheet this draft would make now, or null while there isn't enough for one. */
function sheetSoFar(d, data) {
  const { draft } = soFar(d, data);
  if (!d.klass || !d.species || !d.background) return null;
  const key = `${memo.key}${JSON.stringify(BUILT.map((k) => d[k]))}`;
  if (built.key !== key || built.data !== data) { try { built = { key, data, sheet: buildCharacter({ ...draft, name: d.name || 'New character' }, data).data }; } catch { built = { key, data, sheet: null }; } }
  return built.sheet;
}

const problem = (d, ctx, step) => stepProblem(soFar(d, ctx.data), ctx.data, step) || null;
const questions = (d, ctx, group) => askList({ asks: () => soFar(d, ctx.data).asks.filter((a) => a.group === group), get: (a) => answered(soFar(d, ctx.data), a), set: (a, names) => answer(d, a, names), changed: ctx.changed, browse: kept(d, group) });

// ---------- "Build one for me" ----------

const LATER = ['subclassPick', 'abilities', 'abilityMethod', 'bgBonus', 'seeds', 'picks', 'originFeat', 'humanFeat', 'improvements', 'backgroundSkillPicks', 'skillPicks', 'languages', 'cantrips', 'spellbook', 'spells',
  'gearPicks', 'equipmentText', 'gearSeed', 'gearFor', 'higherGear', 'gold', 'armor', 'shield', 'acOverride', 'hpMethod', 'hpRolls', 'personality', 'rolls', 'featureChoices'];

function buildForMe(d, ctx, again = false) {
  const names = ['klass', 'species', 'background'];
  if (again) { for (const key of names) if (!d.auto.fixed.includes(key)) delete d[key]; for (const key of LATER) delete d[key]; }
  const fixed = again ? d.auto.fixed : names.filter((key) => d[key]);
  if (!d.name?.trim() || d.name === d.auto?.name) d.name = randomName('person');
  autoDraft(d, ctx.data);
  d.auto = { fixed, name: d.name };
  ctx.go('review');
}

// ---------- steps ----------

const homeStep = {
  key: 'home', title: 'Character & level',
  render(d, ctx) {
    d.role ??= 'PC'; d.level ??= 1;
    const name = input(d, 'name', 'You can name them later'), all = [...['classes', 'species', 'backgrounds', 'feats', 'spells', 'equipment'].flatMap((k) => ctx.data[k]), ...ctx.data.classes.flatMap((c) => c.subclasses || [])], packs = unique(['SRD 5.2', ...all.map((x) => x._pack || 'SRD 5.2')]);
    const classes = rowsOf(ctx, 'classes', d), quick = el('select', { 'aria-label': 'Class for the quick build', onchange: () => { d.klass = classes.find((c) => c.name === quick.value) || null; d.subclassPick = ''; ctx.changed(); } }, el('option', { value: '' }, 'Any class'), classes.map((c) => el('option', {}, c.name)));
    quick.value = d.klass?.name || '';
    return el('div', {}, el('div', { class: 'v5-fields' }, el('div', { class: 'coc-story' }, field('Name', name), el('button', { type: 'button', class: 'ghost', style: 'margin-top:30px', title: 'Suggest a name', 'aria-label': 'Suggest a name', onclick: () => { d.name = name.value = randomName('person'); ctx.changed(); } }, '🎲')),
      select('Role', ['PC', 'NPC'], d.role, (v) => { d.role = v; })),
      select('Starting level', Array.from({ length: 20 }, (_, i) => String(i + 1)), String(d.level), (v) => { d.level = Number(v); ctx.update(); }),
      el('div', { class: 'choice-detail' }, el('strong', {}, 'In a hurry?'), el('p', { class: 'small muted' }, `Get a complete level ${d.level} character now, by the rules. Anything you already chose stays, and every step stays open for changes.`),
        el('div', { class: 'row' }, quick, el('button', { type: 'button', class: 'primary', onclick: () => buildForMe(d, ctx) }, '🎲 Build one for me'))),
      el('h3', {}, 'Sources'), el('p', { class: 'muted small' }, 'Untick what your table doesn’t use. Add more books from your own 5e.tools files in the ', el('a', { href: '#/library' }, 'Library'), '; this draft waits for you.'),
      el('div', { class: 'creator-checks' }, packs.map((pack) => el('label', {}, el('input', { type: 'checkbox', checked: !(d.excludedSources || []).includes(pack), onchange: (ev) => {
        d.excludedSources = ev.target.checked ? d.excludedSources.filter((s) => s !== pack) : unique([...(d.excludedSources || []), pack]);
      } }), pack))), all.some((x) => x._replaced) ? el('label', { class: 'small' }, el('input', { type: 'checkbox', checked: !!d.replaced, onchange: (ev) => { d.replaced = ev.target.checked; } }), ' Also offer older versions of what has been printed again under a new name') : null,
      (ctx.data.warnings || []).map((w) => el('p', { class: 'notice warn small' }, w)));
  },
};

const classStep = {
  key: 'class', title: 'Class',
  render(d, ctx) {
    const level = Number(d.level) || 1, c = d.klass;
    const wrap = el('div', {}, choicePicker({ items: rowsOf(ctx, 'classes', d), selected: c, browse: kept(d, 'class'), label: 'classes',
      describe: (x) => [`d${x.hitDie}`, (x.primaryAbility || []).map((a) => a.toUpperCase()).join('/'), x.spellcasting ? 'casts spells' : 'no spells'].filter(Boolean).join(' · '),
      details: (x) => el('div', {}, el('p', { class: 'small' }, `Saving throws: ${x.saves.join(', ').toUpperCase()}. ${plural(x.skills.choose, 'skill')}. Armor: ${x.armor.join(', ') || 'none'}. Weapons: ${x.weapons.join(', ') || 'none'}.`), el('div', { class: 'choice-prose' }, prose(x.features.filter((f) => f.level <= level)))),
      onPick: (x) => { if (c?.name !== x.name) Object.assign(d, { subclassPick: '', hpRolls: null, hpMethod: '' }); d.klass = x; ctx.update(); } }));
    if (!c) return wrap;
    const subclasses = (c.subclasses || []).filter((s) => isAvailable(s, d)), picker = choicePicker({ items: subclasses, selected: d.subclassPick, browse: kept(d, 'subclass'), label: 'subclasses',
      describe: (s) => unique((s.features || []).filter((f) => f.level <= 3 && f.name !== s.name).map((f) => f.name)).join(', '), details: (s) => prose((s.features || []).filter((f) => f.level <= Math.max(3, level))), onPick: (s) => { d.subclassPick = s.name; ctx.update(); } });
    wrap.append(level >= 3 ? el('section', {}, el('h3', {}, 'Subclass'), picker) : el('details', { class: 'feature-choice', open: !!d.subclassPick }, el('summary', {}, 'Plan a subclass (it begins at level 3)'), picker));
    if (level > 1) {
      const die = c.hitDie, average = Math.floor(die / 2) + 1, rolls = el('div', { class: 'coc-losses' });
      const draw = () => rolls.replaceChildren(...(d.hpMethod === 'rolled' ? [...Array.from({ length: level - 1 }, (_, i) => field(`Level ${i + 2}`, el('input', { type: 'number', min: 1, max: die, style: 'width:64px', value: d.hpRolls[i] ?? average, oninput: (ev) => { d.hpRolls[i] = Math.max(1, Math.min(die, Number(ev.target.value) || average)); } }))),
        el('button', { type: 'button', class: 'small', onclick: () => { d.hpRolls = Array.from({ length: 19 }, () => roll(die)); draw(); ctx.changed(); } }, `🎲 Roll them again`)] : []));
      wrap.append(el('h3', {}, 'Hit points after level 1'), radios('Hit points after level 1', [{ value: '', label: `Take the average (${average} a level)` }, { value: 'rolled', label: `Roll d${die} each level` }], d.hpMethod || '', (v) => { d.hpMethod = v; if (v && !d.hpRolls) d.hpRolls = Array.from({ length: 19 }, () => roll(die)); ctx.update(); }), rolls);
      draw();
    }
    return wrap;
  },
};

const speciesStep = {
  key: 'species', title: 'Species',
  render: (d, ctx) => el('div', {}, choicePicker({ items: rowsOf(ctx, 'species', d), selected: d.species, browse: kept(d, 'species'), label: 'species',
    describe: (s) => `${s.size} · ${s.speed} ft.${s.darkvision ? ` · Darkvision ${s.darkvision} ft.` : ''}`, details: (s) => prose(s.traits), onPick: (s) => { d.species = s; ctx.update(); } }), d.species ? questions(d, ctx, 'species').node : null),
};

const backgroundStep = {
  key: 'background', title: 'Background',
  render(d, ctx) {
    if (d.background?.custom) {
      const name = el('input', { value: d.own.name || '', placeholder: 'Lighthouse keeper', oninput: () => { d.own.name = name.value; d.background = ownBackground(d.own); } });
      return el('div', {}, el('p', { class: 'small muted' }, 'Your own background, by the usual pattern: three abilities it can raise, two skills, a tool, an origin feat, and 50 GP to buy equipment with.'),
        field('What to call it', name), questions(d, ctx, 'background').node, el('button', { type: 'button', class: 'ghost', onclick: () => { d.background = null; ctx.update(); } }, 'Choose a ready-made one instead'));
    }
    return el('div', {}, choicePicker({ items: rowsOf(ctx, 'backgrounds', d), selected: d.background, browse: kept(d, 'background'), label: 'backgrounds',
      describe: (b) => `${b.skills.join(', ') || 'Choose skills'} · ${featTitle(b.feat) || (b.featChoices ? 'Choose a feat' : 'Choose an origin feat')}`, details: (b) => [b.text, b.text?.includes(b.equipment) ? '' : b.equipment].filter(Boolean).join('\n\n'), onPick: (b) => { d.background = b; ctx.update(); } }),
    d.background ? questions(d, ctx, 'background').node : null,
    el('div', { class: 'choice-detail' }, el('strong', {}, 'Nothing fits?'), el('p', { class: 'small muted' }, 'Put a background together yourself. The rules allow it when the GM does.'),
      el('button', { type: 'button', class: 'ghost', onclick: () => { d.own ??= {}; d.background = ownBackground(d.own); ctx.update(); } }, 'Make your own')));
  },
};

const METHODS = [['standard', 'Standard array'], ['pointbuy', 'Point buy'], ['roll', 'Roll 4d6, drop the lowest'], ['manual', 'Type them in']];
const cost = (scores) => ABILITIES.reduce((n, a) => n + (POINT_BUY_COST[scores[a]] ?? 0), 0);

const abilityStep = {
  key: 'abilities', title: 'Ability scores', optional: true,
  render(d, ctx) {
    seed(d);
    const allowed = d.background.abilities?.length ? d.background.abilities : ABILITIES, totals = [], left = el('p', { class: 'small', role: 'status' });
    const rollAll = () => { d.rolls = ABILITIES.map(() => Array.from({ length: 4 }, () => roll(6)).sort((a, b) => b - a)); const best = d.rolls.map((r) => r[0] + r[1] + r[2]).sort((a, b) => b - a), order = abilityOrder(whoIs(d).klass); d.abilities = Object.fromEntries(order.map((a, i) => [a, best[i]])); };
    const setMethod = (method) => { d.abilityMethod = method; if (method === 'standard') d.abilities = suited(d); if (method === 'pointbuy') d.abilities = Object.fromEntries(ABILITIES.map((a) => [a, 8])); if (method === 'roll') rollAll(); ctx.update(); };
    const refresh = () => {
      const now = finalAbilities(d);
      for (const [a, node, step] of totals) { step?.refresh(); node.textContent = `${now[a] === d.abilities[a] ? '' : `${d.abilities[a]} + ${now[a] - d.abilities[a]} = `}${now[a]} (${fmtMod(mod(now[a]))})`; }
      left.textContent = d.abilityMethod === 'pointbuy' ? `${27 - cost(d.abilities)} of 27 points left.` : d.abilityMethod === 'roll' && d.rolls ? `Rolled: ${d.rolls.map((r) => `${r[0] + r[1] + r[2]} (${r.join(', ')})`).join(' · ')}` : '';
    };
    const control = (a) => {
      const label = ABILITY_NAMES[a];
      if (d.abilityMethod === 'pointbuy') return stepper({ label, get: () => d.abilities[a], can: (n) => n >= 8 && n <= 15 && cost({ ...d.abilities, [a]: n }) <= 27, set: (n) => { d.abilities = { ...d.abilities, [a]: n }; refresh(); } });
      if (d.abilityMethod === 'manual') return { node: el('input', { type: 'number', min: 3, max: 18, step: 1, 'aria-label': label, value: d.abilities[a], oninput: (ev) => { d.abilities = { ...d.abilities, [a]: ev.target.value === '' ? null : Number(ev.target.value) }; refresh(); } }), refresh() {} };
      // Choosing a score somebody else has swaps the two, so each is always used once.
      const scores = unique(ABILITIES.map((x) => d.abilities[x])).sort((x, y) => y - x), node = el('select', { 'aria-label': label, onchange: () => {
        const value = Number(node.value), other = ABILITIES.find((x) => x !== a && d.abilities[x] === value);
        d.abilities = { ...d.abilities, [a]: value, ...(other ? { [other]: d.abilities[a] } : {}) }; refresh();
      } }, scores.map((n) => el('option', {}, String(n))));
      return { node, refresh: () => { node.value = String(d.abilities[a]); } };
    };
    const tiles = el('div', { class: 'coc-chars dnd-scores' }, ABILITIES.map((a) => {
      const c = control(a), total = el('span', { class: 'small muted' });
      totals.push([a, total, c]);
      return el('div', { class: 'coc-char' }, el('span', { class: 'coc-char-name' }, ABILITY_NAMES[a]), c.node, total);
    }));
    const three = pickList({ look: 'checks', onChange: (names) => { d.bgBonus = { ...d.bgBonus, three: names }; refresh(); } }), b = d.bgBonus || {};
    if (b.mode === '1+1+1') three.update({ title: 'Raise by 1', pick: 3, items: allowed.map((name) => ({ name })), picks: (b.three || []).filter((a) => allowed.includes(a)) });
    const named = allowed.map((a) => [a, ABILITY_NAMES[a]]), swap = (key, other) => (v) => { d.bgBonus = { ...d.bgBonus, [key]: v, ...(d.bgBonus[other] === v ? { [other]: d.bgBonus[key] } : {}) }; ctx.update(); };
    refresh();
    return el('div', {}, radios('How to set ability scores', METHODS.map(([value, label]) => ({ value, label })), d.abilityMethod, setMethod), el('div', { class: 'row' }, left,
      d.abilityMethod === 'roll' ? el('button', { type: 'button', class: 'small', onclick: () => { rollAll(); ctx.update(); } }, '🎲 Roll again') : null, d.abilityMethod === 'standard' ? el('button', { type: 'button', class: 'ghost small', onclick: () => { d.abilities = suited(d); ctx.update(); } }, `What suits a ${d.klass.name}${d.klass.spellcasting || !whoIs(d).klass.spellcasting ? '' : ` (${d.subclassPick})`}`) : null), tiles,
    el('h3', {}, `${d.background.name} raises`), radios('Background increases', [{ value: '2+1', label: 'One by 2, another by 1' }, { value: '1+1+1', label: 'Three by 1' }], b.mode, (mode) => { d.bgBonus = { ...b, mode, three: b.three?.length ? b.three : allowed.slice(0, 3) }; ctx.update(); }),
    b.mode === '1+1+1' ? three.node : el('div', { class: 'v5-fields' }, select('+2', named, b.two, swap('two', 'one')), select('+1', named, b.one, swap('one', 'two'))),
    Number(d.level) >= 4 ? el('p', { class: 'small muted' }, 'Increases from higher levels come in a later step.') : null);
  },
};

/** What the user's books ask for in words only: a place to write the answer down. */
function notesFor(d, ctx) {
  const rows = notedFeatures(soFar(d, ctx.data).who, ctx.data);
  return rows.length ? el('section', {}, el('h3', {}, 'From your books'), el('p', { class: 'small muted' }, 'These ask for a choice. Write yours down and it goes on the sheet.'),
    rows.map((f) => el('details', { class: 'feature-choice', open: true }, el('summary', {}, f.name), el('div', { class: 'choice-prose small' }, f.text), field('Your choice', input(d.featureChoices ??= {}, f.name))))) : null;
}

const featureStep = {
  key: 'features', title: 'Features', optional: true,
  render(d, ctx) {
    const list = questions(d, ctx, 'features'), sheet = sheetSoFar(d, ctx.data);
    return el('div', {}, list.node.children.length ? null : el('p', { class: 'muted' }, `Nothing to choose here for a level ${d.level} ${d.klass.name}.`), list.node, notesFor(d, ctx),
      sheet ? el('details', { class: 'feature-choice' }, el('summary', {}, `Everything on the sheet so far (${sheet.features.length})`), sheet.features.map((f) => el('details', { class: 'feature-choice' }, el('summary', {}, `${f.name} `, el('span', { class: 'muted small' }, f.source)), el('div', { class: 'choice-prose small' }, f.text)))) : null);
  },
};

const improvementStep = {
  key: 'improvements', title: 'Increases & feats', when: (d) => improvementLevels(d.klass, Number(d.level) || 1).length > 0,
  render(d, ctx) {
    d.improvements ??= {};
    const rows = improvementLevels(d.klass, Number(d.level) || 1).map(({ level, epic }) => {
      const before = () => beforeImprovement(soFar(d, ctx.data).draft, ctx.data, level), summary = el('summary', {});
      const picker = improvementPicker({ level, epic, feats: rowsOf(ctx, 'feats', d), before, browse: kept(d, `improvement ${level}`), get: () => d.improvements[level], set: (pick) => {
        d.improvements = { ...d.improvements, [level]: pick };
        for (const row of rows) { if (row.level > level) row.picker.refresh(); row.title(); }
        ctx.changed();
      } });
      const missing = () => improvementProblem(d.improvements[level], before(), level, ctx.data.feats);
      const title = () => { const row = missing() ? null : improvementRow(d.improvements[level], d.klass, level, ctx.data.feats); summary.replaceChildren(`Level ${level} · `, el('span', { class: row ? 'v5-ok' : 'muted' }, row ? (row.slot ? row.name : row.text) : 'choose')); };
      return { level, picker, title, open: !!missing(), summary };
    });
    for (const row of rows) row.title();
    return el('div', {}, el('p', { class: 'small muted' }, 'At each of these levels, raise your ability scores or take a feat.'), rows.map((row, i) => el('details', { class: 'feature-choice', open: row.open && !rows.slice(0, i).some((r) => r.open) }, row.summary, row.picker.node)));
  },
};

const skillStep = {
  key: 'skills', title: 'Skills & languages',
  render: (d, ctx) => el('div', {}, [d.background, d.species].filter((x) => x.skills?.length).map((x) => el('p', { class: 'small' }, el('span', { class: 'muted' }, `${x.name} already gives you `), x.skills.join(' and '), '.')), questions(d, ctx, 'skills').node),
};

const KINDS = [['weapon', 'Weapons'], ['armor', 'Armor and shields'], ['gear', 'Everyday gear'], ['magic', 'Magic items']];
const isArmor = (e) => /armor|shield/i.test(e.kind || e.category || '');
const ofKind = (e, kind) => (kind === 'magic' ? !!e.rarity : !e.rarity && (kind === 'weapon' ? !!e.damage : kind === 'armor' ? isArmor(e) : !e.damage && !isArmor(e)));

const equipmentStep = {
  key: 'equipment', title: 'Equipment', optional: true,
  render(d, ctx) {
    const { draft } = soFar(d, ctx.data), data = ctx.data, options = gearOptions(draft), extra = higherLevelGear(Number(d.level) || 1), text = el('textarea', { rows: 8, oninput: () => { d.equipmentText = text.value; worn(); } });
    const row = el('div', {}), making = el('div', {}), effects = effectsOf(soFar(d, data).who, data), trained = [...d.klass.armor, ...effects.armor].map((a) => a.toLowerCase());
    const chosen = () => { packBag(d, data, startingGear(soFar(d, data).draft)); ctx.update(); };
    function worn() {
      const { items } = parseEquipment(d.equipmentText, data.equipment), armors = items.filter((e) => /armor/i.test(e.kind || e.category || '') && e.ac != null), armor = armors.find((e) => e.name === d.armor), weight = armor && armorWeight(armor);
      const shield = el('input', { type: 'checkbox', checked: !!d.shield, onchange: () => { d.shield = shield.checked; } });
      row.replaceChildren(...[el('div', { class: 'coc-money' }, select('Armor worn', armors.map((e) => e.name), d.armor, (v) => { d.armor = v; worn(); ctx.changed(); }, 'None'),
        field('Gold pieces', el('input', { type: 'number', min: 0, step: 0.01, value: d.gold ?? 0, oninput: (ev) => { d.gold = Number(ev.target.value); } })), field('Your own Armor Class (optional)', el('input', { type: 'number', min: 1, max: 40, value: d.acOverride ?? '', oninput: (ev) => { d.acOverride = ev.target.value; } }))),
      el('label', { class: 'small' }, shield, ' Carries a shield in one hand'),
      weight && !trained.includes(weight) ? el('p', { class: 'notice warn small' }, `A ${d.klass.name} has no training with ${weight} armor: disadvantage on everything that uses Strength or Dexterity, and no spells while wearing it.`) : null,
      d.shield && !trained.includes('shield') ? el('p', { class: 'notice warn small' }, `A ${d.klass.name} has no training with shields, so one adds nothing to Armor Class.`) : null].filter(Boolean));
    }
    const add = (line) => { d.equipmentText = text.value = `${d.equipmentText.trimEnd()}\n${line}`; making.replaceChildren(el('p', { class: 'small v5-ok', role: 'status' }, `Added ${line}.`)); worn(); ctx.changed(); };
    const library = el('div', {}), draw = (item) => library.replaceChildren(choicePicker({ items: rowsOf(ctx, 'equipment', d), selected: item, browse: kept(d, 'equipment'), label: 'items', describe: (e) => [e.rarity || '', e.kind || e.category, e.cost, e.damage, e.aka && `also called ${e.aka}`].filter(Boolean).join(' · '), details: (e) => e.text || '',
      filters: [{ label: 'Kind of item', all: 'Everything', options: KINDS, fits: ofKind }, { label: 'Rarity', all: 'Any rarity', options: unique(data.equipment.map((e) => e.rarity).filter(Boolean)).map((r) => [r, r[0].toUpperCase() + r.slice(1)]), fits: (e, r) => e.rarity === r }],
      onPick(e) {
        const bases = basesFor(e, data.equipment), base = el('select', { 'aria-label': 'Made from' }, bases.map((b) => el('option', {}, b.name)));
        making.replaceChildren(el('div', { class: 'row' }, el('strong', {}, e.name), bases.length ? base : null, el('button', { type: 'button', class: 'primary small', onclick: () => add(bases.length ? madeFrom(e, bases.find((b) => b.name === base.value)) : e.name) }, '+ Add to the pack')));
        draw(e);
      } }), making);
    text.value = d.equipmentText || ''; worn(); draw(null);
    const stale = d.gearFor && d.gearFor !== packFor(d);
    return el('div', {}, stale ? el('div', { class: 'notice warn small' }, `This pack was made for ${d.gearFor}. `, el('button', { type: 'button', class: 'small', onclick: chosen }, 'Start again with the usual equipment')) : null,
      options.map(([key, list]) => el('section', {}, el('h3', {}, key === 'Class' ? d.klass.name : d.background.name), list.length === 1 ? el('p', { class: 'small' }, list[0].text) : el('div', { class: 'gear-options' }, list.map((o) => el('label', { class: 'choice-detail' }, el('span', {}, el('input', { type: 'radio', name: `gear-${key}`, checked: (d.gearPicks?.[key] || list[0].key) === o.key, onchange: () => {
        if (d.equipmentText !== d.gearSeed && !confirm('Start the pack again with this option? What you added or changed below goes.')) { ctx.update(); return; }
        d.gearPicks = { ...d.gearPicks, [key]: o.key }; chosen();
      } }), ' ', el('strong', {}, `Option ${o.key}`)), el('span', { class: 'small' }, o.text)))))),
      extra ? el('div', { class: 'choice-detail' }, el('strong', {}, `Starting at level ${d.level}`), el('p', { class: 'small muted' }, `The rules add ${extra.gp || extra.dice ? `${extra.gp.toLocaleString('en-US')} GP + 1d10 × ${extra.dice} GP, and ` : ''}${Object.entries(extra.items).map(([r, n]) => `${n} ${r}`).join(', ').replace(/, ([^,]+)$/, ' and $1')} magic item${Object.values(extra.items).reduce((a, b) => a + b, 0) === 1 ? '' : 's'}. The GM has the last word.`),
        d.higherGear?.items.length ? el('p', { class: 'small' }, `Added: ${[d.higherGear.gold ? `${d.higherGear.gold} GP` : '', ...d.higherGear.items].filter(Boolean).join(', ')}.`) : null, el('button', { type: 'button', class: 'small', onclick: () => { addHigherGear(d, data); ctx.update(); } }, d.higherGear?.items.length ? '🎲 Pick others' : '🎲 Roll the gold and pick items for me')) : null,
      field('What they carry (commas or new lines between things)', text), row, el('details', { class: 'feature-choice', ontoggle: (ev) => { kept(d, 'equipment').open = ev.target.open; }, open: !!kept(d, 'equipment').open }, el('summary', {}, 'Add something from the Library'), library));
  },
};

const spellStep = {
  // A Fighter has this step as an Eldritch Knight, or with a spell from somewhere else to choose.
  key: 'spells', title: 'Spells', when: (d, ctx) => {
    if (!d.klass || !ctx?.data) return !!d.klass?.spellcasting;
    const { spells, asks } = soFar(d, ctx.data);
    return !!spells || asks.some((a) => a.group === 'spells');
  },
  render(d, ctx) {
    const always = el('p', { class: 'notice small' }), slots = el('p', { class: 'small muted' }), list = questions(d, { ...ctx, changed: () => { refresh(); ctx.changed(); } }, 'spells');
    function refresh() {
      const { spells } = soFar(d, ctx.data), names = spells?.grants || [], rows = Object.entries(spells?.counts.slots || {});
      always.hidden = !names.length; always.textContent = `Always prepared, on top of the ones you choose: ${names.join(', ')}.`;
      slots.hidden = !rows.length; slots.textContent = `Spell slots: ${rows.map(([l, n]) => `${n} of level ${l}`).join(', ')}.`;
    }
    refresh();
    return el('div', {}, soFar(d, ctx.data).spells?.counts.supported === false ? el('p', { class: 'notice warn' }, MISSING_TABLE) : null, slots, always, list.node);
  },
};

const STORY = [['traits', 'Traits', MANNERS], ['ideals', 'Ideals', null], ['bonds', 'Bonds', WANTS], ['flaws', 'Flaws', HIDES]];
const reviewStep = {
  key: 'review', title: 'Review & finish',
  render(d, ctx) {
    d.personality ??= {};
    const name = input(d, 'name', 'Required'), state = soFar(d, ctx.data), steps = wizard.steps.filter((s) => s.key !== 'review' && (!s.when || s.when(d, ctx)));
    const issues = steps.map((s) => [s, problem(d, ctx, s.key)]).filter(([, p]) => p), sheet = issues.length ? null : sheetSoFar(d, ctx.data);
    const asks = state.asks.filter((a) => answered(state, a).length && !['spells', 'spellbook', 'cantrips'].includes(a.key)), wrap = el('div', {});
    wrap.append(el('div', { class: 'v5-fields' }, el('div', { class: 'coc-story' }, field('Name', name), el('button', { type: 'button', class: 'ghost', style: 'margin-top:30px', title: 'Suggest a name', 'aria-label': 'Suggest a name', onclick: () => { d.name = name.value = randomName('person'); ctx.changed(); } }, '🎲')),
      select('Alignment', ['Lawful Good', 'Neutral Good', 'Chaotic Good', 'Lawful Neutral', 'Neutral', 'Chaotic Neutral', 'Lawful Evil', 'Neutral Evil', 'Chaotic Evil'], d.alignment, (v) => { d.alignment = v; }, 'Leave blank')));
    wrap.append(issues.length ? el('div', { class: 'notice warn' }, el('strong', {}, 'Still to do'), el('ul', {}, issues.map(([s, p]) => el('li', {}, el('button', { type: 'button', class: 'ghost small', onclick: () => ctx.go(s.key) }, s.title), ` ${p}`))))
      : el('div', { class: 'notice' }, 'Everything checks out. Create the character to add the sheet to your world; it stays editable there, and Level up on the sheet takes it further.'));
    if (d.auto) wrap.append(el('div', { class: 'row' }, el('button', { type: 'button', class: 'ghost small', onclick: () => buildForMe(d, ctx, true) }, '🎲 Build another'), el('span', { class: 'small muted' }, `Another level ${d.level} character${d.auto.fixed.length ? `, still ${d.auto.fixed.map((k) => d[k]?.name).filter(Boolean).join(', ')}` : ''}. This one goes.`)));
    if (asks.length) wrap.append(el('details', { class: 'feature-choice', open: !!d.auto }, el('summary', {}, 'What was chosen'), el('dl', { class: 'v5-bp small' }, asks.flatMap((a) => [el('dt', {}, a.title), el('dd', {}, answered(state, a).join(', '))]))));
    wrap.append(el('h3', {}, 'Who they are'), ...STORY.map(([key, label, table]) => { const box = input(d.personality, key); return el('div', { class: 'coc-story' }, field(label, box), table ? el('button', { type: 'button', class: 'ghost small', style: 'margin-top:32px', 'aria-label': `Suggest ${label.toLowerCase()}`, title: 'Suggest one', onclick: () => { d.personality[key] = box.value = pickOne([...table.any, ...(table.fantasy || [])]); ctx.changed(); } }, '🎲') : null); }), field('Backstory and notes', area(d, 'notes', '', 4)));
    if (sheet) { const preview = el('div', { class: 'v5-preview', inert: '' }); preview.innerHTML = familiarHtml('dnd2024', { ...sheet, personality: { ...sheet.personality, ...d.personality }, notes: d.notes || '', alignment: d.alignment || '' }, { name: d.name || '' }); wrap.append(el('h3', {}, 'The sheet'), preview); }
    return wrap;
  },
};

export const wizard = {
  intro: 'A character for any level from 1 to 20, by the 2024 rules and with the books in your Library. Every choice is checked as you go.',
  summary(d, data) {
    const sheet = sheetSoFar(d, data), scores = sheet?.abilities || (d.klass ? finalAbilities(d) : null), sc = sheet?.spellcasting;
    return el('div', {}, el('div', { class: 'creator-kicker' }, 'YOUR CHARACTER'), el('h2', {}, d.name || 'An adventurer in the making'),
      el('p', { class: 'muted small' }, [d.species?.name, d.klass && `${d.klass.name} ${d.level || 1}`, sheet?.klass.subclass, d.background?.name].filter(Boolean).join(' · ') || 'Your choices appear here.'),
      scores ? el('div', { class: 'creator-ability-summary' }, ABILITIES.map((a) => el('div', {}, el('span', { class: 'muted small' }, a.toUpperCase()), el('strong', {}, scores[a]), el('span', { class: 'small' }, fmtMod(mod(scores[a])))))) : null,
      sheet ? el('dl', { class: 'creator-facts' }, [['Armor Class', sheet.ac], ['Hit points', sheet.hp.max], ['Speed', `${sheet.speed} ft.`], ['Skills', sheet.skills.length], ...(sc ? [['Spell save DC', sc.dc], ['Spells', sc.prepared.length + sc.alwaysPrepared.length]] : []), ['Gold', `${sheet.coins.gp} GP`]].map(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))])) : null);
  },
  steps: [homeStep, classStep, speciesStep, backgroundStep, abilityStep, featureStep, improvementStep, skillStep, equipmentStep, spellStep, reviewStep].map((s) => ({ ...s, validate: (d, ctx) => problem(d, ctx, s.key) })),
  finish(d, ctx) {
    for (const step of this.steps.filter((s) => !s.when || s.when(d, ctx))) { const issue = step.validate(d, ctx); if (issue) throw new Error(`${step.title}: ${issue}`); }
    return buildCharacter(soFar(d, ctx.data).draft, ctx.data);
  },
};
