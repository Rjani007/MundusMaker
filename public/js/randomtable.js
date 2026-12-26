// Weighted random-table blocks. The result is intentionally ephemeral: rolling
// is table play, while the rows themselves are the world data that gets saved.
// A result may ask for more: dice in it are rolled, and {Another table} rolls
// that table too. Pure: callers say which tables may be found.

import { esc, rollDice } from './util.js';

export function defaultRandomTable() {
  return {
    title: 'Random table',
    rows: [
      { weight: 1, text: '' },
      { weight: 1, text: '' },
    ],
  };
}

export function tableRows(table) {
  return (Array.isArray(table?.rows) ? table.rows : [])
    .map((row) => ({
      text: String(row?.text ?? ''),
      weight: Number.isFinite(Number(row?.weight)) ? Math.max(0, Number(row.weight)) : 1,
    }));
}

export function rollRandomTable(table, rng = Math.random) {
  const rows = tableRows(table).filter((row) => row.text.trim() && row.weight > 0);
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  if (!total) return null;
  let pick = Math.max(0, Math.min(0.999999999999, Number(rng()) || 0)) * total;
  for (const row of rows) {
    pick -= row.weight;
    if (pick < 0) return row;
  }
  return rows[rows.length - 1];
}

const DICE_IN_TEXT = /\b\d{0,3}d\d{1,4}(?:(?:kh|kl|dh|dl)\d{1,2})?(?:\s*[+-]\s*\d{1,3})?\b/gi;
const TABLE_IN_TEXT = /\{([^{}\n]{1,80})\}/;
const DEEPEST = 6; // "roll twice" may name its own table; this is where that stops
const titled = (title) => String(title ?? '').trim().toLowerCase();

/** Look up a table by title: the entry's own tables first, then any the reader may see. */
export function tableFinder(entities, { gm = true, first = null } = {}) {
  const tables = [];
  for (const e of [first, ...entities]) {
    if (!e || (!gm && e.gmOnly)) continue;
    for (const b of e.blocks || []) if (b.kind === 'table' && (gm || !b.secret)) tables.push(b.table);
  }
  return (title) => tables.find((t) => titled(t?.title) && titled(t.title) === titled(title)) || null;
}

/**
 * Roll a table and everything its result asks for. Null when nothing can be
 * rolled, else { text, dice: [{ notation, total }], tables: [titles rolled],
 * missing: [titles nobody has] }. A missing table keeps its name in the text.
 */
export function rollTable(table, { find = () => null, rng = Math.random } = {}) {
  const dice = [], tables = [], missing = [];
  const plain = (text) => text.replace(DICE_IN_TEXT, (notation) => {
    const roll = rollDice(notation, rng);
    if (!roll) return notation;
    dice.push({ notation: notation.replace(/\s+/g, ''), total: roll.total });
    return String(roll.total);
  });
  const go = (from, depth) => {
    const row = rollRandomTable(from, rng);
    if (!row) return null;
    // odd pieces are the titles between braces
    return row.text.trim().split(new RegExp(TABLE_IN_TEXT, 'g')).map((piece, i) => {
      if (i % 2 === 0) return plain(piece);
      const next = find(piece);
      if (!next) { missing.push(piece.trim()); return piece.trim(); }
      if (depth >= DEEPEST) return '…';
      tables.push(String(next.title).trim());
      return go(next, depth + 1) ?? '';
    }).join('');
  };
  const text = go(table, 1);
  return text == null ? null : { text, dice, tables, missing };
}

/** A rolled result as HTML; `inline` renders links and dice, else plain text. */
export function tableResultHtml(result, inline = esc) {
  if (!result) return 'No enabled rows to roll.';
  const notes = [
    ...result.dice.map((d) => `${d.notation} rolled ${d.total}`),
    ...result.missing.map((t) => `no table is called “${t}”`),
  ];
  return `🎲 ${inline(result.text)}${notes.length ? ` <span class="muted small">(${esc(notes.join(', '))})</span>` : ''}`;
}

/**
 * Rows from a pasted list: one per line, with bullets taken off. When every
 * line starts with a die result that follows on from the last ("1-3 Rats",
 * "4 A locked door"), the numbers become weights. A first line such as
 * "d12 Night sounds" becomes the title.
 */
export function parseTableText(text) {
  let lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\t+/g, ' ').trim()).filter(Boolean);
  let title = '';
  const range = (l) => {
    const m = l.match(/^(\d{1,3})(?:\s*(?:-|–|—|to)\s*(\d{1,3}))?\s*[.):|]?\s+(.+)$/i);
    if (!m) return null;
    const at = (n, top) => (/^0+$/.test(n) ? top : Number(n)); // 00 closes a d100 table
    const from = Number(m[1]) || 100, to = m[2] ? at(m[2], m[2].length > 1 ? 100 : 10) : from;
    return to >= from ? { from, to, text: m[3].trim() } : null;
  };
  const numbered = (list) => {
    const rows = list.map(range);
    if (list.length < 2 || rows.some((r) => !r) || rows[0].from > 3) return null;
    return rows.every((r, i) => !i || r.from === rows[i - 1].to + 1) ? rows : null;
  };
  const head = lines[0]?.match(/^\d{0,2}d\d{1,3}\b[\s.:|-]*(.*)$/i);
  if (head && lines.length > 1) { title = head[1].trim(); lines = lines.slice(1); }
  const rows = numbered(lines);
  return { title, rows: rows ? rows.map((r) => ({ weight: r.to - r.from + 1, text: r.text })) : lines.map((l) => ({ weight: 1, text: l.replace(/^(?:[-*•]|\d{1,3}[.)])\s+/, '') })) };
}

export function randomTableSearchText(table) {
  return [table?.title || '', ...tableRows(table).map((row) => row.text)].join(' ');
}

/** `inline` renders the grammar inside a row (links, dice); plain text without it. */
export function randomTableHtml(table, { inline = esc } = {}) {
  const rows = tableRows(table);
  const usable = rows.filter((row) => row.text.trim() && row.weight > 0);
  const total = usable.reduce((sum, row) => sum + row.weight, 0);
  const title = String(table?.title || 'Random table');
  const body = rows.map((row) => {
    const chance = total && row.text.trim() && row.weight > 0
      ? `${Math.round((row.weight / total) * 1000) / 10}%`
      : '—';
    return `<tr><td class="rt-weight" title="Weight ${row.weight}">${esc(String(row.weight))}</td><td>${row.text.trim() ? inline(row.text) : '<span class="ph">Empty row…</span>'}</td><td class="muted small">${chance}</td></tr>`;
  }).join('');
  return `<div class="random-table">
    <div class="rt-head"><strong>${esc(title)}</strong><button type="button" class="small" data-table-roll ${total ? '' : 'disabled'}>🎲 Roll</button></div>
    ${rows.length ? `<table><tbody>${body}</tbody></table>` : '<div class="muted small">No rows yet.</div>'}
    <div class="rt-result muted" data-table-result aria-live="polite">${total ? 'Click Roll to draw a result.' : 'Add a weighted row to roll.'}</div>
  </div>`;
}
