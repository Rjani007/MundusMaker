// When a world is set: fantasy, the 1920s or the present day. It only chooses
// which names and ideas the 🎲 buttons suggest (names.js, ideas.js) and how new
// maps start out; nothing already made changes. The GM's own choice is
// `world.period`; without one, the characters' sheets decide. Pure.

import { TWENTIES_TOWN } from './maps/twenties.js';

export const PERIODS = [['fantasy', 'Fantasy'], ['1920s', '1920s'], ['modern', 'Modern day']];
export const periodLabel = (key) => PERIODS.find(([k]) => k === key)?.[1] || PERIODS[0][1];

/** The game most sheets in the world belong to: a SHEET_SYSTEMS key, or ''. */
export function mainSystem(entities) {
  const votes = {};
  for (const e of entities) for (const b of e.blocks || []) if (b?.kind === 'sheet' && b.system) votes[b.system] = (votes[b.system] || 0) + 1;
  return Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

/** A first guess from the sheets the world holds, else from its towns. */
export function guessPeriod(world, entities) {
  const votes = { fantasy: 0, '1920s': 0, modern: 0 };
  for (const e of entities) {
    for (const b of e.blocks || []) {
      if (b?.kind !== 'sheet') continue;
      if (b.system === 'coc7') votes[/modern/i.test(b.data?.era || '') ? 'modern' : '1920s'] += 1;
      else if (b.system === 'vtm5') votes.modern += 1;
      else if (b.system === 'dnd2024') votes.fantasy += 1;
    }
  }
  const [best, count] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  return count ? best : world?.townEra && PERIODS.some(([k]) => k === world.townEra) ? world.townEra : 'fantasy';
}

/** The eras a town can be opened in, as the Maps page and maps offer them. */
export const TOWN_ERAS = ['historical', '1920s', 'modern'];
/** The era towns and buildings start in: the Maps page's choice, else the
 *  world's own period (views pass worldPeriod(), which also reads the sheets). */
export const townEraOf = (world, period = world?.period) => (TOWN_ERAS.includes(world?.townEra) ? world.townEra : TOWN_ERAS.includes(period) ? period : 'historical');

/** Starts a new map out in its era. The 1920s are a decade of the modern towns
 *  (maps/twenties.js); the other kinds of map only know "1920s to today". */
export function setEra(map, era) {
  if (era !== '1920s' && era !== 'modern') return map;
  if (['town', 'region', 'interior', 'outdoor'].includes(map.kind)) map.params.era = 'modern';
  if (era === '1920s' && map.kind === 'town') Object.assign(map.params, TWENTIES_TOWN);
  if (era === '1920s' && map.kind === 'region') map.params.townEra = era;
  return map;
}

export const periodOf = (world, entities) => (PERIODS.some(([k]) => k === world?.period) ? world.period : guessPeriod(world, entities));
