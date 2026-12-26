// Finding entries by what is in them: names, tags, quick facts, text,
// statblocks, encounters, random tables, character sheets and map labels.
// Pure; search.js ties it to the open world.

import { mdToPlain, lineToPlain } from './markdown.js';
import { randomTableSearchText } from './randomtable.js';

const words = (list) => list.filter(Boolean).join(' ');

/** Everything a statblock says, on one line. */
export function statblockText(stat) {
  const lines = (list) => (list || []).map((x) => (typeof x === 'string' ? x : words([x?.name, x?.text])));
  return words([stat?.name, stat?.meta, ...(stat?.vitals || []).map((v) => words([v?.k, v?.v])), ...lines(stat?.traits), ...lines(stat?.actions)]);
}

/** What the GM wrote on a map. Players see only part of it, so only the GM searches it. */
function mapText(map) {
  if (!map) return '';
  const named = (o) => Object.values(o || {}).map((x) => (typeof x === 'string' ? x : x?.name));
  return words([...(map.markers || []), ...(map.stamps || []), ...(map.paths || [])].map((i) => i?.label).concat((map.labels || []).map((l) => l?.text),
    named(map.siteEdits), named(map.sites), named(map.placeNames), named(map.streetNames), named(map.wardNames), named(map.keys)));
}

/** The parts of an entry a reader may search, in the order they matter: { where, text }. */
export function* searchParts(entity, { gm = false, sheetText = () => '', nameOf = () => '' } = {}) {
  yield { where: 'name', text: entity.name || '' };
  yield { where: 'tag', text: (entity.tags || []).join(' ') };
  // the key counts too, so "population" lists every settlement
  for (const [k, v] of Object.entries(entity.fields || {})) yield { where: 'fact', text: `${k}: ${lineToPlain(v)}` };
  for (const b of entity.blocks || []) {
    if (b.secret && !gm) continue;
    if (b.kind === 'statblock') yield { where: 'statblock', text: statblockText(b.stat) };
    else if (b.kind === 'encounter') yield { where: 'encounter', text: words((b.enc?.rows || []).map((r) => (r.to ? nameOf(r.to) : r.name))) };
    else if (b.kind === 'table') yield { where: 'table', text: mdToPlain(randomTableSearchText(b.table)) };
    else if (b.kind === 'sheet') yield { where: 'sheet', text: String(sheetText(b) || '') };
    else if (b.text) yield { where: 'text', text: mdToPlain(b.text).replace(/^(\[[ x]\]|•) /gm, '') };
  }
  if (gm && entity.map) yield { where: 'map', text: mapText(entity.map) };
}

/** A few words around a hit, cut at word ends. */
function around(text, at, size) {
  const flat = (s) => s.replace(/\s+/g, ' ');
  let from = Math.max(0, at - 28), to = Math.min(text.length, at + size + 44);
  if (from) from = text.indexOf(' ', from) + 1 || from;
  if (from > at) from = at;
  if (to < text.length) to = Math.max(at + size, text.lastIndexOf(' ', to));
  return `${from ? '…' : ''}${flat(text.slice(from, to)).trim()}${to < text.length ? '…' : ''}`;
}

/**
 * Look for `query` in an entry: null when it is not there, else { where, excerpt }.
 * The whole phrase counts first; failing that, every word must turn up somewhere.
 * "#word" looks at tags only. The excerpt is empty for a hit in the name or tags.
 */
export function findIn(entity, query, options) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { where: '', excerpt: '' };
  if (q[0] === '#') return (entity.tags || []).some((t) => t.toLowerCase().includes(q.slice(1))) ? { where: 'tag', excerpt: '' } : null;
  const seen = [];
  const hit = (part, word) => ({ where: part.where, excerpt: ['name', 'tag'].includes(part.where) ? '' : around(part.text, part.low.indexOf(word), word.length) });
  for (const part of searchParts(entity, options)) {
    part.low = part.text.toLowerCase();
    if (part.low.includes(q)) return hit(part, q);
    seen.push(part);
  }
  const all = q.split(/\s+/);
  if (all.length < 2) return null;
  const at = all.map((word) => seen.findIndex((part) => part.low.includes(word)));
  if (at.includes(-1)) return null;
  const deepest = Math.max(...at);
  return hit(seen[deepest], all[at.indexOf(deepest)]);
}
