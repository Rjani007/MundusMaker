// "Build one for me" in the V5 creator: makes every choice a draft leaves open
// and keeps the ones already made. The rules and their checks are vtmrules.js's;
// this file only decides, so a draft it has filled in passes creationIssues().
// What the character did in life (ideatables.js) sets what they are good at.

import { makeRng, uid } from '../util.js';
import { JOBS, v5Traits } from '../ideatables.js';
import { nameFor, rudeName } from '../names.js';
import * as R from './vtmrules.js';
import * as IDEAS from './vtmideas.js';

const num = (v) => Number(v) || 0;
const blank = (v) => !String(v ?? '').trim();

/** The lives a quick build can start from. */
export const FORMER_LIVES = JOBS.modern.map(([title]) => title).sort((a, b) => a.localeCompare(b));

export function autoKindred(d, data, { rng = makeRng(String(Math.random())), life = '', year = new Date().getFullYear() } = {}) {
  /** A shuffled copy in which the heavier items tend to come first. */
  const shuffled = (list, weight = () => 1) => list.map((x) => [x, rng() ** (1 / Math.max(0.01, weight(x)))]).sort((a, b) => b[1] - a[1]).map(([x]) => x);
  const person = (style = 'person-modern') => { let name = nameFor(rng, style); for (let k = 0; k < 20 && rudeName(name); k++) name = nameFor(rng, style); return name; };
  const suggest = (key, value) => { if (blank(d[key])) d[key] = value; };
  /** Every unrated trait, best wanted first, gets the best rating still unplaced. */
  const place = (map, wanted, spread) => {
    const over = () => Object.values(R.quotaLeft(map, spread)).some((n) => n < 0) || Object.values(map).some((v) => num(v) && !(v in spread));
    if (over()) for (const k of Object.keys(map)) map[k] = 0;
    const left = Object.entries(R.quotaLeft(map, spread)).sort((a, b) => b[0] - a[0]).flatMap(([v, n]) => Array(n).fill(Number(v)));
    wanted.filter((k) => !num(map[k])).slice(0, left.length).forEach((k, i) => { map[k] = left[i]; });
  };

  // clan and age
  if (!R.clanOf(d, data)) d.clan = shuffled(data.clans, (c) => (c.caitiff || c.thinBlood ? 0.5 : 1))[0].name;
  const clan = R.clanOf(d, data);
  d.clanKind = clan.thinBlood ? 'thin' : clan.caitiff ? 'caitiff' : '';
  if (!R.agesFor(clan, data).includes(R.ageOf(d, data))) d.age = shuffled(R.agesFor(clan, data), (a) => ({ childe: 1.5, neonate: 3 }[a.key] || 1))[0].key;
  if (R.ageError(d, data)) d.generation = R.defaultGeneration(R.ageOf(d, data), clan);

  // who they were, and when that ended
  const [first, last] = { childe: [year - 14, year - 1], neonate: [1940, year - 11] }[d.age] || [1850, 1940], since = (title) => IDEAS.SINCE[title] || 0;
  const was = v5Traits(JOBS.modern.find(([title]) => title === life) || rng.pick(JOBS.modern.filter(([title]) => since(title) < last)));
  const outlived = since(was.title) >= last; // a life picked by hand that is newer than their death: it is what they do now
  const died = rng.int(outlived ? first : Math.max(first, since(was.title) + 1), last), looks = rng.int(19, 46);

  // attributes and skills
  d.attributes = { ...Object.fromEntries(R.ALL_ATTRS.map((a) => [a, 0])), ...d.attributes };
  const others = (all, mine, useful) => [...mine, ...shuffled(all.filter((x) => !mine.includes(x)), (x) => (useful.includes(x) ? 3 : 1))];
  place(d.attributes, others(R.ALL_ATTRS, was.attributes, ['stamina', 'composure', 'resolve', 'wits']), data.attributeSpread);
  if (!R.skillSpread(d, data)) d.skillDist = shuffled(Object.keys(data.skillDistributions), (k) => ({ balanced: 4, specialist: 2 }[k] || 1))[0];
  d.skills = { ...Object.fromEntries(R.ALL_SKILLS.map((s) => [s, 0])), ...d.skills };
  place(d.skills, others(R.ALL_SKILLS, was.skills, ['Brawl', 'Stealth', 'Awareness', 'Athletics', 'Streetwise', 'Subterfuge', 'Insight']), R.skillSpread(d, data));

  const named = (d.specialties || []).filter((sp) => num(d.skills[sp.skill]) && !blank(sp.name));
  const special = (skill) => shuffled(IDEAS.SPECIALTIES[skill]).find((name) => !named.some((sp) => sp.skill === skill && R.lower(sp.name) === R.lower(name)));
  const slot = (keep, skill, more = {}) => { const mine = named.find(keep) || { skill, name: special(skill), ...more }; if (!named.includes(mine)) named.push(mine); return mine; };
  const own = data.requiredSpecialties.filter((s) => num(d.skills[s])).map((s) => slot((sp) => sp.skill === s && !sp.free, s));
  d.specialties = [...own, slot((sp) => sp.free, [...was.skills].sort((a, b) => num(d.skills[b]) - num(d.skills[a]))[0], { free: true })];

  // how they hunt
  const hunts = (p) => !R.predatorStatus(p, d, data) && (clan.thinBlood || R.predatorDisciplines(p, d, data).some((x) => !x.reason));
  if (d.predator === 'none' ? !R.predatorOptional(d, data) : !R.predatorOf(d, data) || !hunts(R.predatorOf(d, data))) {
    const p = shuffled(data.predatorTypes.filter(hunts), (x) => (x.disciplines.some((n) => clan.disciplines.includes(n.name || n)) ? 3 : 1) * (x.specialties.some((sp) => num(d.skills[sp.skill])) ? 2 : 1))[0];
    d.predator = clan.thinBlood && rng.chance(0.4) ? 'none' : p.name;
    d.predSpecialty = shuffled(p.specialties.map((_, i) => i), (i) => (num(d.skills[p.specialties[i].skill]) ? 3 : 1))[0];
    d.predSpecialtyName = ''; d.predDiscipline = ''; d.predChoose = {}; d.predDistribute = {};
  }
  const hunter = d.predator === 'none' ? null : R.predatorOf(d, data);
  if (hunter) {
    if (!hunter.specialties[num(d.predSpecialty)]) d.predSpecialty = 0;
    const sp = R.predatorSpecialty(d, data);
    if (sp.keep && !sp.name) d.predSpecialtyName = rng.pick(IDEAS.OPEN_SPECIALTIES[sp.hint] || IDEAS.SPECIALTIES[sp.skill]);
    const open = R.predatorDisciplines(hunter, d, data).filter((x) => !x.reason).map((x) => x.name);
    if (open.length && !open.includes(d.predDiscipline)) d.predDiscipline = shuffled(open, (n) => (clan.disciplines.includes(n) ? 3 : 1))[0];
    hunter.grants.forEach((g, i) => {
      if (g.choose && !g.choose[d.predChoose?.[i]]) d.predChoose = { ...d.predChoose, [i]: rng.int(0, g.choose.length - 1) };
      if (!g.distribute || Object.values(d.predDistribute?.[i] || {}).reduce((sum, v) => sum + num(v), 0) === g.distribute) return;
      for (let left = g.distribute, k = 0, split = {}; k < 200 && left; k++, left = g.distribute, split = {}) {
        for (const name of shuffled(g.among)) {
          const [lo, hi] = R.catalogItem(data, name).dots;
          if (left >= lo) { split[name] = rng.int(lo, Math.min(hi, left)); left -= split[name]; }
        }
        if (!left) { d.predDistribute = { ...d.predDistribute, [i]: split }; break; }
      }
    });
  }

  // thin blood, or the Embrace's Disciplines
  if (clan.thinBlood) {
    for (let k = 0; k < 200 && R.thinBloodError(d, data); k++) {
      const n = rng.int(1, 2);
      d.thinMerits = shuffled(data.thinBloodMerits).slice(0, n).map((x) => x.name); d.thinFlaws = shuffled(data.thinBloodFlaws).slice(0, n).map((x) => x.name);
    }
    const open = data.disciplines.filter((x) => !x.thinBlood).map((x) => x.name);
    if (d.thinMerits.includes('Discipline Affinity') && !open.includes(d.affinity)) d.affinity = rng.pick(open);
  } else {
    // the two that want a teacher are rare gifts for the clanless
    const open = R.embraceDisciplines(d, data), wanted = shuffled(open, (n) => (clan.caitiff && ['Blood Sorcery', 'Oblivion'].includes(n) ? 0.1 : 1));
    if (!open.includes(d.discPrimary)) d.discPrimary = wanted.find((n) => n !== d.discSecondary);
    if (!open.includes(d.discSecondary) || d.discSecondary === d.discPrimary) d.discSecondary = wanted.find((n) => n !== d.discPrimary);
  }

  // one power per dot, low levels first so that later ones find what they need
  R.prunePowers(d, data);
  const plan = R.disciplinePlan(d, data);
  for (let dot = 1; dot <= 5; dot++) {
    for (const { name, rating } of plan) {
      const picks = d.powers[name] || (d.powers[name] = []);
      if (dot > rating || picks.length >= dot) continue;
      const chosen = R.pickedPowers(d), open = R.disciplineOf(data, name).powers.filter((p) => !picks.includes(p.name) && !R.powerStatus(p, name, plan, chosen));
      const best = Math.max(...open.filter((p) => p.level <= dot).map((p) => p.level));
      if (best > 0) picks.push(rng.pick(open.filter((p) => p.level === best)).name);
    }
  }
  if (plan.some((x) => x.name === 'Blood Sorcery') && !d.ritual) d.ritual = rng.pick(data.rituals.filter((r) => r.level === 1)).name;
  if (!d.ceremony && R.ceremonyOptions(d, data).length) d.ceremony = rng.pick(R.ceremonyOptions(d, data)).name;

  // advantages and flaws, to the dot
  const left = (flaw) => { const b = R.advantageBudget(d, data); return flaw ? b.flaw - b.spentFlaw : b.adv - b.spentAdv; };
  d.merits = (d.merits || []).filter((m) => !blank(m.name));
  for (const flaw of [false, true]) while (left(flaw) < 0) d.merits.splice(d.merits.findLastIndex((m) => !!m.flaw === flaw), 1);
  d.merits = d.merits.filter((m) => {
    const item = m.custom ? null : R.catalogItem(data, m.name);
    return m.custom || (item && !R.advantageStatus(item, d, data, m) && (item.repeat || num(m.dots) + R.grantedDotsFor(item, d, data) <= item.dots[1]));
  });
  for (const flaw of [false, true]) {
    const add = (item, dots) => d.merits.push({ id: uid(), name: item.name, dots, flaw, note: IDEAS.NOTES[item.name] ? rng.pick(IDEAS.NOTES[item.name]) : '' });
    for (const [name, , most = 5] of shuffled(flaw ? IDEAS.FLAWS : IDEAS.MERITS, ([, weight]) => weight)) {
      const item = R.catalogItem(data, name), high = Math.min(item.dots[1], most, left(flaw));
      if (name === 'Herd' && hunter?.group === 'Excluding mortals') continue; // they don't drink from people
      if (high < item.dots[0] || d.merits.some((m) => m.name === name) || R.grantedDotsFor(item, d, data) || R.advantageStatus(item, d, data)) continue;
      add(item, Math.max(rng.int(item.dots[0], high), rng.int(item.dots[0], high)));
    }
    // whatever remains goes to something that can be taken more than once
    while (left(flaw) > 0) add(R.catalogItem(data, flaw ? 'Enemy' : 'Contacts'), Math.min(3, left(flaw)));
  }

  // what holds them to the living
  if (R.convictionError(d)) {
    const ideas = shuffled(IDEAS.CONVICTIONS), written = (d.convictions || []).filter((c) => !blank(c.text) || !blank(c.touchstone)).slice(0, 3);
    while (written.length < 2) written.push({});
    d.convictions = written.map((c, i) => ({ text: blank(c.text) ? ideas[i][0] : c.text, touchstone: blank(c.touchstone) ? `${person()}, ${ideas[i][1]}` : c.touchstone, desc: blank(c.touchstone) && blank(c.desc) ? ideas[i][2] : c.desc || '' }));
  }

  // the rest of the page
  suggest('name', person(died < 1955 ? 'person-1920s' : 'person-modern'));
  const title = /^[A-Z][A-Z]/.test(was.title) ? was.title : was.title[0].toLowerCase() + was.title.slice(1);
  suggest('concept', outlived ? was.title : `Former ${title.replace(/^retired /, '')}`);
  suggest('sect', (d.thinFlaws || []).includes('Shunned by the Anarchs') ? 'Unaligned' : rng.chance(0.2) ? 'Unaligned' : IDEAS.SECTS[clan.name] || 'Camarilla');
  suggest('ambition', rng.pick(IDEAS.AMBITIONS));
  suggest('desire', rng.pick(IDEAS.DESIRES));
  suggest('appearance', rng.pick(IDEAS.LOOKS));
  if (['trueAge', 'apparentAge', 'dateOfBirth', 'dateOfDeath'].every((k) => blank(d[k]))) Object.assign(d, { apparentAge: String(looks), trueAge: String(year - died + looks), dateOfBirth: String(died - looks), dateOfDeath: String(died) });
  return d;
}
