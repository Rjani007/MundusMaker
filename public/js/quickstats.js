// Numbers for an improvised person (the Improvise panel): an ordinary sheet or
// statblock block, so the tracker, the sheet editor and the exports need to
// know nothing about it. D&D uses an SRD statblock, Call of Cthulhu the
// creator's own quick build, and Vampire a mortal from the corebook templates or
// a whole vampire, whose job was their life before.

import { JOBS, v5Traits } from './ideatables.js';
import { loadAllMonsters, monsterToStat } from './importers.js';
import { loadData } from './sheets/coc7.js';
import { autoInvestigator, buildInvestigator } from './sheets/cocrules.js';
import { loadData as loadVampires } from './sheets/vtm5.js';
import { autoKindred } from './sheets/vtmauto.js';
import { buildCharacter, buildMortal } from './sheets/vtmrules.js';

export const GAME_NAMES = { dnd2024: 'D&D', coc7: 'Call of Cthulhu', vtm5: 'V5 mortal', kindred: 'V5 vampire' };
/** The games whose numbers make sense for people of a period. */
export const gamesFor = (period) => (period === 'fantasy' ? ['dnd2024'] : period === '1920s' ? ['coc7'] : ['vtm5', 'kindred', 'coc7']);

const rowFor = (job, period) => JOBS[period].find(([j]) => j === job) || JOBS[period][0];

/** A Call of Cthulhu sheet for a job: its occupation, quick-fire numbers and the weapons it would carry. */
export function investigatorFor(job, period, data, rng = Math.random) {
  const [title, occupation, weapons = []] = rowFor(job, period);
  const draft = {
    era: period === 'modern' ? 'Modern' : '1920s', occupation, method: 'quick', skillMethod: 'points', weapons,
    base: {}, loss: {}, picks: {}, occ: {}, personal: {}, quick: {}, backstory: {}, eduChecks: [], boosts: [],
  };
  autoInvestigator(draft, data, rng);
  const sheet = buildInvestigator(draft, data);
  sheet.occupation.name = title;
  return sheet;
}

/** A V5 mortal's sheet for a job. */
export function mortalFor(job, period, rng = Math.random) {
  const { title, grade, attributes, skills } = v5Traits(rowFor(job, period));
  return buildMortal({ grade, attributes, skills, concept: title }, rng);
}

/** A V5 vampire's sheet: legal by the creator's rules, with the job as their former life. */
export const kindredFor = (job, data, { name = '', look = '', ...dice } = {}) => buildCharacter(autoKindred({ name, appearance: look }, data, { life: job, ...dice }), data);

/** The block for a person, without an id; null when the game has nothing to offer. */
export async function quickBlock(game, { job, period, name = '', look = '' }) {
  if (game === 'dnd2024') {
    const wanted = rowFor(job, period)[1], mon = (await loadAllMonsters()).find((m) => m.name === wanted);
    return mon ? { kind: 'statblock', stat: { ...monsterToStat(mon), name: name || mon.name }, secret: true } : null;
  }
  if (game === 'coc7') return { kind: 'sheet', system: 'coc7', data: investigatorFor(job, period, await loadData()), secret: true };
  if (game === 'vtm5') return { kind: 'sheet', system: 'vtm5', data: mortalFor(job, period), secret: true };
  if (game === 'kindred') return { kind: 'sheet', system: 'vtm5', data: kindredFor(job, await loadVampires(), { name, look }), secret: true };
  return null;
}
