// The markdown-lite grammar, shared by the app (render.js) and the player wiki
// export. Pure: no DOM and no state, so Node tests can import it. Callers decide
// what a [[link]], an embedded image and dice notation become through hooks,
// so the grammar itself can never drift between the two surfaces.
//
//   [[Entity Name]] / [[Entity Name|shown text]]   links
//   ![alt](/assets/…)                             images (world assets only)
//   **bold**  *italic*  `code`
//   - list item        > quoted line        3. numbered item
//   - [ ] to do        - [x] done
//   | cell | cell |    table row; |---|---| under the first row makes it a header
//   blank line         paragraph break

export const WIKILINK = /\[\[([^\][|]+)(?:\|([^\][]+))?\]\]/g;

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Undo esc(), for hooks that need the text the user typed. */
export function unesc(s) {
  return String(s ?? '').replace(/&(amp|lt|gt|quot|#39);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[k]));
}

/**
 * One line of inline markup. Hooks receive ESCAPED strings (the grammar runs
 * over escaped text) and return HTML:
 *   link(target, display)  display is undefined without a "|"
 *   image(alt, url)        url always starts with /assets/
 *   dice(html)             optional post-pass over the whole line
 */
export function renderInline(text, hooks) {
  let html = esc(text);
  html = html.replace(/\[\[([^\][|]+)(?:\|([^\][]+))?\]\]/g, (_, target, display) => hooks.link(target, display));
  // images, but ONLY from the world's own /assets/ — remote URLs stay plain
  // text, so a note can never make anything fetch off this machine
  html = html.replace(/!\[([^\]]*)\]\((\/assets\/[^\s)]+)\)/g, (_, alt, url) => hooks.image(alt, url));
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  if (hooks.dice) html = hooks.dice(html);
  return html;
}

/** How a line starts: { kind, size } with the marker's length, or null for
 *  plain text. Every reader below goes through this. Lines come trimmed at the end. */
function lineLead(line) {
  let m;
  if ((m = /^- \[([ xX])\](?: |$)/.exec(line))) return { kind: 'check', size: m[0].length, done: m[1] !== ' ' };
  if (/^- /.test(line)) return { kind: 'item', size: 2 };
  if ((m = /^(\d{1,3})[.)] /.exec(line))) return { kind: 'number', size: m[0].length, n: Number(m[1]) };
  if ((m = /^> ?/.exec(line))) return { kind: 'quote', size: m[0].length };
  if (line[0] === '|') {
    const cells = cellSpans(line);
    if (cells) return { kind: 'row', size: cells[0][0], cells, rule: /^\|(?:\s*:?-+:?\s*\|)+$/.test(line) };
  }
  return null;
}

/** Where the cells of "| a | b |" start and end, or null for a line with only
 *  one bar. The bar inside a [[Name|shown text]] link divides nothing. */
function cellSpans(line) {
  const spans = [];
  let from = 1;
  const add = (to) => { const s = line.slice(from, to); spans.push(s.trim() ? [from + s.length - s.trimStart().length, from + s.trimEnd().length] : [from, from]); from = to + 1; };
  for (let i = 1; i < line.length; i++) {
    const end = line.startsWith('[[', i) ? line.indexOf(']]', i) : -1;
    if (end > 0) i = end + 1;
    else if (line[i] === '|') add(i);
  }
  if (!spans.length) return null;
  if (line.slice(from).trim()) add(line.length); // the last bar is optional
  return spans;
}

/** A heading's own text: links and emphasis, but no lists, so "1. The road" stays as written. */
export const renderHeading = (text, hooks) => String(text || '').trim().split(/\r?\n/).map((line) => renderInline(line.trimEnd(), hooks)).join('<br>');

/** An entry's quick facts as text. They are single lines: links and emphasis only. */
export const factTexts = (entity) => Object.values(entity?.fields || {}).filter((v) => typeof v === 'string' && v);

/** The pieces of a block this grammar reads: its text, or a random table's results. */
export function markedTexts(block) {
  if (block?.kind === 'table') return (block.table?.rows || block.rows || []).map((r) => String(r?.text ?? ''));
  return block?.text ? [String(block.text)] : [];
}

export function renderMarkdown(text, hooks) {
  const lines = String(text || '').split(/\r?\n/);
  const out = [];
  let list = null, quote = null, table = null, para = [];
  const inline = (s) => renderInline(s, hooks);
  // hooks.check(line, done) draws a to-do's box; line is its place in `text`
  const box = hooks.check || ((_, done) => `<input type="checkbox" disabled${done ? ' checked' : ''}>`);

  const flushPara = () => {
    if (para.length) { out.push(`<p>${para.join('<br>')}</p>`); para = []; }
  };
  const flushList = () => {
    if (list) { out.push(`<${list.tag}>${list.items.join('')}</${list.tag}>`); list = null; }
  };
  const addItem = (tag, html) => {
    if (list?.tag !== tag) { flushList(); list = { tag, items: [] }; }
    list.items.push(html);
  };
  const flushTable = () => {
    if (!table) return;
    const row = (cells, tag) => `<tr>${cells.map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
    const body = table.head ? table.rows.slice(1) : table.rows;
    if (table.rows.length) out.push(`<table class="md-table">${table.head ? `<thead>${row(table.rows[0], 'th')}</thead>` : ''}${body.length ? `<tbody>${body.map((r) => row(r, 'td')).join('')}</tbody>` : ''}</table>`);
    table = null;
  };
  const flushQuote = () => {
    if (quote) { out.push(`<blockquote>${quote.join('<br>')}</blockquote>`); quote = null; }
  };

  lines.forEach((raw, n) => {
    const line = raw.trimEnd(), lead = lineLead(line), rest = lead ? line.slice(lead.size) : line;
    if (lead) flushPara();
    if (lead?.kind !== 'quote') flushQuote();
    if (lead?.kind !== 'row') flushTable();
    if (!['item', 'check', 'number'].includes(lead?.kind)) flushList();
    if (lead?.kind === 'item') addItem('ul', `<li>${inline(rest)}</li>`);
    else if (lead?.kind === 'check') addItem('ul', `<li class="check${lead.done ? ' done' : ''}">${box(n, lead.done)}${inline(rest)}</li>`);
    else if (lead?.kind === 'number') addItem('ol', `<li value="${lead.n}">${inline(rest)}</li>`);
    else if (lead?.kind === 'quote') (quote ??= []).push(inline(rest));
    else if (lead?.kind === 'row') {
      table ??= { head: false, rows: [] };
      if (!lead.rule) table.rows.push(lead.cells.map(([a, b]) => line.slice(a, b)));
      else if (table.rows.length === 1) table.head = true;
    } else if (line === '') flushPara();
    else para.push(inline(line));
  });
  flushPara(); flushList(); flushQuote(); flushTable();
  return out.join('');
}

/**
 * What renderMarkdown() makes of each character of `text`: 1 shown, 2 shown
 * blank, 0 not shown (markup, a link's target, an image, a line break). It
 * repeats the grammar above pass by pass on the raw text, which works because
 * escaping changes no character the patterns test; tests hold the two together.
 * `heading` reads the text as renderHeading() does.
 */
export const shownChars = (text, heading = false) => readChars(text, heading).kind;

/** shownChars, plus the bars between a table's cells, which a caret must not cross. */
function readChars(text, heading) {
  const src = String(text || '');
  const kind = new Array(src.length).fill(0), bars = new Set();
  // each pass keeps parts of every match and drops the rest, like the replace it mirrors
  const pass = (items, rx, keep) => {
    const str = items.map((x) => src[x]).join('');
    const out = [];
    let last = 0;
    for (const m of str.matchAll(rx)) {
      out.push(...items.slice(last, m.index));
      for (const [from, to] of keep(m)) out.push(...items.slice(m.index + from, m.index + to));
      last = m.index + m[0].length;
    }
    return out.concat(items.slice(last));
  };
  const trimmed = (s, at) => [[at + s.length - s.trimStart().length, at + s.trimEnd().length]];
  // one stretch of inline markup: a line, or one cell of a table's row
  const inline = (from, to) => {
    let items = Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
    items = pass(items, /\[\[([^\][|]+)(?:\|([^\][]+))?\]\]/g, (m) => (m[2] === undefined ? trimmed(m[1], 2) : trimmed(m[2], 3 + m[1].length)));
    items = pass(items, /!\[([^\]]*)\]\((\/assets\/[^\s)]+)\)/g, () => []);
    items = pass(items, /\*\*([^*]+)\*\*/g, (m) => [[2, 2 + m[1].length]]);
    items = pass(items, /(^|[^*])\*([^*\n]+)\*/g, (m) => [[0, m[1].length], [m[1].length + 1, m[1].length + 1 + m[2].length]]);
    items = pass(items, /`([^`]+)`/g, (m) => [[1, 1 + m[1].length]]);
    for (const i of items) kind[i] = /\s/.test(src[i]) ? 2 : 1;
  };
  let start = 0;
  for (const raw of src.split('\n')) {
    const line = raw.trimEnd(), lead = heading ? null : lineLead(line);
    if (lead?.kind !== 'row') inline(start + (lead?.size || 0), start + line.length);
    else if (!lead.rule) for (const [from, to] of lead.cells) { bars.add(src.lastIndexOf('|', start + from - 1)); inline(start + from, start + to); }
    start += raw.length + 1;
  }
  return { kind, bars };
}

/**
 * Where in `text` a caret goes that sits after the first `count` shown, non-blank
 * characters of its rendering: for a tap on a block, so the editor opens at
 * the word that was tapped. `startOfNext` (the caret follows a blank or starts
 * a line) puts it before the next word's opening markup, otherwise it goes
 * after the previous word's closing markup, so typing lands outside a link or
 * a bold run unless the tap was inside one.
 */
export function sourceCaret(text, count, startOfNext = false, heading = false) {
  const src = String(text || '');
  const { kind, bars } = readChars(src, heading);
  const shown = [];
  kind.forEach((k, i) => { if (k === 1) shown.push(i); });
  if (!shown.length) return src.length;
  const prev = count > 0 ? shown[Math.min(count, shown.length) - 1] : -1;
  const next = count < shown.length ? shown[count] : src.length;
  let at;
  if (startOfNext || prev < 0) {
    at = next;
    while (at > prev + 1 && kind[at - 1] === 0 && src[at - 1] !== '\n' && !bars.has(at - 1)) at--;
    if (at === 0 || src[at - 1] === '\n') at += (heading ? null : lineLead(src.slice(at).split('\n', 1)[0].trimEnd()))?.size ?? 0;
    else if (bars.has(at - 1)) while (at < next && /[ \t]/.test(src[at])) at++;
  } else {
    at = prev + 1;
    while (at < next && kind[at] === 0 && src[at] !== '\n' && src[at] !== '\r' && !(bars.size && /[ \t|]/.test(src[at]))) at++;
  }
  return at;
}

/**
 * Plain-text mentions of a name (1.9 unlinked mentions): the whole name,
 * ignoring case, with an optional plural ("s"/"es") or possessive ("'s").
 * Text inside a [[link]] or an image is never touched. link() keeps the
 * words readers see: "port vellen's" → "[[Port Vellen|port vellen]]'s".
 * Returns null for names shorter than three characters.
 */
export function mentionMatcher(rawName) {
  const name = String(rawName || '').trim();
  if (name.length < 3) return null;
  const escRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const find = () => new RegExp(`(?<![\\p{L}\\p{N}])(${escRx(name)})(es|s|'s|’s)?(?![\\p{L}\\p{N}])`, 'giu');
  const pieces = (text) => String(text || '').split(/(\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\))/);
  const wrap = (core, suffix = '') => {
    if (suffix === 's' || suffix === 'es') return `[[${name}|${core}${suffix}]]`;
    return (core === name ? `[[${name}]]` : `[[${name}|${core}]]`) + suffix;
  };
  return {
    find(text) {
      let count = 0, snippet = '';
      pieces(text).forEach((part, i) => {
        if (i % 2) return;
        for (const m of part.matchAll(find())) {
          count++;
          if (!snippet) snippet = part.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, ' ').trim();
        }
      });
      return { count, snippet };
    },
    link(text) {
      return pieces(text).map((part, i) => (i % 2 ? part : part.replace(find(), (_, core, suffix) => wrap(core, suffix || '')))).join('');
    },
  };
}

/** Enter inside a list carries the list on. For a caret at `at`: { insert } is
 *  the text to type, { drop: [from, to] } an empty item to take away (a second
 *  Enter ends the list), and null means an ordinary new line. */
export function nextLine(text, at) {
  const src = String(text || ''), from = src.lastIndexOf('\n', at - 1) + 1;
  // untrimmed, or the space that makes "3. " an empty item would be gone
  const line = src.slice(from).split('\n', 1)[0], lead = lineLead(line);
  if (!['item', 'check', 'number'].includes(lead?.kind) || at < from + lead.size) return null;
  if (!line.slice(lead.size).trim()) return { drop: [from, from + line.length] };
  return { insert: `\n${lead.kind === 'item' ? '- ' : lead.kind === 'check' ? '- [ ] ' : `${lead.n + 1}${line[lead.size - 2]} `}` };
}

/** The to-dos not ticked yet, as { line, text }: `line` counts from the top of the text. */
export function openTodos(text) {
  return String(text || '').split('\n').map((raw, line) => ({ line, lead: lineLead(raw.trimEnd()), raw })).filter((x) => x.lead?.kind === 'check' && !x.lead.done)
    .map(({ line, lead, raw }) => ({ line, text: mdToPlain(raw.trimEnd().slice(lead.size)).trim() })).filter((x) => x.text);
}

/** Tick or untick the to-do on one line. Ticking an ordinary line makes it a finished to-do. */
export function tickLine(text, line, done) {
  const lines = String(text || '').split('\n'), raw = lines[line];
  if (!raw?.trim()) return String(text || '');
  const old = raw.trimEnd(), lead = lineLead(old), mark = `- [${done ? 'x' : ' '}]`;
  lines[line] = (lead?.kind === 'check' ? mark + old.slice(5) : `${mark} ${['item', 'number'].includes(lead?.kind) ? old.slice(lead.size) : old}`) + (raw.endsWith('\r') ? '\r' : '');
  return lines.join('\n');
}

/** A text in the order it prints: { text }, { image: { alt, url } } and
 *  { table: { head, rows } } with plain-text cells. For the PDF, which draws
 *  pictures and tables itself. */
export function textParts(text) {
  const parts = [];
  let buf = [], table = null;
  const flush = () => {
    const all = buf.join('\n');
    buf = [];
    let last = 0;
    const say = (s) => { if (s.trim()) parts.push({ text: s }); };
    for (const m of all.matchAll(/!\[([^\]]*)\]\((\/assets\/[^\s)]+)\)/g)) { say(all.slice(last, m.index)); parts.push({ image: { alt: m[1], url: m[2] } }); last = m.index + m[0].length; }
    say(all.slice(last));
  };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trimEnd(), lead = lineLead(line);
    if (lead?.kind !== 'row') { table = null; buf.push(raw); continue; }
    if (!table) { flush(); table = { head: false, rows: [] }; parts.push({ table }); }
    if (!lead.rule) table.rows.push(lead.cells.map(([a, b]) => mdToPlain(line.slice(a, b))));
    else if (table.rows.length === 1) table.head = true;
  }
  flush();
  return parts.filter((p) => !p.table || p.table.rows.length);
}

/** Links and emphasis stripped, nothing else: for one line, such as a quick fact. */
export const lineToPlain = (text) => String(text ?? '').replace(WIKILINK, (_, target, display) => (display || target).trim())
  .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2').replace(/`([^`]+)`/g, '$1');

/** Plain text with markup stripped — for snippets, search and PDF export. */
export function mdToPlain(text) {
  return lineToPlain(String(text || '').replace(/!\[([^\]]*)\]\(\/assets\/[^\s)]+\)/g, '$1'))
    .replace(/^> ?/gm, '')
    .replace(/^- \[([ xX])\](?: |$)/gm, (_, x) => (x === ' ' ? '[ ] ' : '[x] '))
    .replace(/^- /gm, '• ')
    .replace(/^\|(?:\s*:?-+:?\s*\|)+[ \t\r]*\n?/gm, '')
    .replace(/^\|(.*\|.*)$/gm, (_, row) => row.trim().replace(/\|$/, '').split('|').map((c) => c.trim()).join(' | '));
}
