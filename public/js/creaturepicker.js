// One search over the world's own people and creatures and the creature
// library (the bundled SRD bestiary and imported packs), for the encounter
// tracker and encounter blocks. A library creature needs no entry: a row keeps
// its name and pack ({ name, pack }) and its statblock is looked up again.

import { el, compareNames } from './util.js';
import { visibleEntities, typeOf } from './state.js';
import { loadAllMonsters, monsterToStat } from './importers.js';
import { fromStat } from './trackercore.js';
import { crFromStat } from './encounter.js';

let creatures = null; // the library, once it has loaded
export async function loadCreatures() {
  creatures = await loadAllMonsters(); // cached there; an import clears that cache
  return creatures;
}

const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
/** The library creature a row names, or null: also before the library loaded. */
export function creatureOf(lib) {
  if (!lib?.name || !creatures) return null;
  const named = creatures.filter((m) => same(m.name, lib.name));
  return named.find((m) => same(m._pack, lib.pack)) || named[0] || null;
}

export const crOf = (mon) => String((typeof mon.cr === 'object' ? mon.cr?.cr : mon.cr) ?? '0');

/** A tracker row for a library creature. */
export function rowFromCreature(mon, id) {
  return {
    id, name: mon.name, to: null, initiative: '', hp: '', maxHp: '', conditions: '',
    ...fromStat(monsterToStat(mon)), cr: crOf(mon), lib: { name: mon.name, pack: mon._pack || '' },
  };
}

/** Entries that can stand in a fight: people, creatures, anything with numbers. */
export function canFight(entity) {
  return ['character', 'npc', 'creature'].includes(entity.type) || (entity.blocks || []).some((b) => ['statblock', 'sheet'].includes(b.kind));
}

const byName = (query) => (a, b) => {
  const starts = (x) => (x.name.toLowerCase().startsWith(query) ? 0 : 1);
  return starts(a) - starts(b) || compareNames(a.name, b.name);
};

/**
 * The search box and its results. `onPick({ entity } | { mon })` runs for the
 * chosen row. `library()` says whether library creatures belong in this list
 * (they are D&D creatures), `entries(entity)` which entries do.
 */
export function creaturePicker({ onPick, action = '+ Add', library = () => true, entries = canFight, placeholder = 'Search your world and the creature library…' }) {
  const LIMIT = 8;
  const input = el('input', { type: 'search', placeholder, 'aria-label': 'Find a combatant', oninput: () => { load(); update(); }, onfocus: () => load() });
  const list = el('div', { class: 'pick-results' });
  let state = creatures ? 'ready' : 'idle';
  async function load() {
    if (state !== 'idle' || !library()) return;
    state = 'loading';
    try { await loadCreatures(); state = 'ready'; } catch { state = 'failed'; }
    update();
  }
  const row = (name, note, choice) => el('div', { class: 'pick-row' },
    el('span', { class: 'pick-name' }, name), el('span', { class: 'muted small' }, note),
    el('button', { type: 'button', class: 'small', 'aria-label': `${action} — ${name}`, onclick: () => onPick(choice) }, action));
  function update() {
    const query = input.value.trim().toLowerCase();
    const mine = visibleEntities().filter((e) => entries(e) && e.name.toLowerCase().includes(query)).sort(byName(query));
    const theirs = query.length > 1 && library() && creatures
      ? creatures.filter((m) => m.name.toLowerCase().includes(query)).sort(byName(query)) : [];
    const rows = [
      ...mine.slice(0, LIMIT).map((entity) => {
        const cr = crFromStat(entity.blocks?.find((b) => b.kind === 'statblock')?.stat);
        return row(entity.name, [`your world · ${typeOf(entity).label}`, cr && `CR ${cr}`].filter(Boolean).join(' · '), { entity });
      }),
      ...theirs.slice(0, LIMIT).map((mon) => row(mon.name, [mon._pack || 'library', `CR ${crOf(mon)}`, mon.hp?.average && `${mon.hp.average} HP`].filter(Boolean).join(' · '), { mon })),
    ];
    const hidden = Math.max(0, mine.length - LIMIT) + Math.max(0, theirs.length - LIMIT);
    const note = state === 'loading' && query ? 'Loading the creature library…'
      : state === 'failed' ? 'The creature library could not be loaded. Your own entries are still listed.'
      : hidden ? `${hidden} more. Type more of the name.`
      : !rows.length ? (query ? 'Nothing by that name. Add a blank combatant and type it in.' : 'No people or creatures in this world yet.')
      : !query && library() ? 'Type a name to search the creature library too.' : '';
    list.replaceChildren(...rows, ...(note ? [el('p', { class: 'muted small' }, note)] : []));
  }
  update();
  return { input, list, refresh: update };
}
