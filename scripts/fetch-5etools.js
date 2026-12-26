#!/usr/bin/env node
'use strict';

// Explicit, opt-in 5etools downloader. The app never calls this automatically:
// the Library button (or this CLI) is the user action that permits network use.
// Data is fetched from the public 5etools source mirror and then passed through
// MundusMaker's server-side PACK_KEEP whitelist before it reaches .library.

const fs = require('fs');
const path = require('path');

const REPO = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src';
const ARRAY_KINDS = ['monster', 'spell', 'item', 'class', 'classFeature', 'subclass', 'subclassFeature', 'race', 'background', 'feat', 'optionalfeature'];
const VALID_CATEGORIES = new Set(['bestiary', 'spells', 'items', 'classes', 'races', 'backgrounds', 'feats']);
const MAX_FILE_BYTES = 48 * 1024 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;
const MAX_FILES = 300;
const MAX_ROWS = 250000;

function inputError(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function cleanList(value) {
  if (Array.isArray(value)) return value.map(String).map((x) => x.trim()).filter(Boolean);
  return String(value || '').split(',').map((x) => x.trim()).filter(Boolean);
}

function optionsOf(opts = {}) {
  const requestedCategories = Object.prototype.hasOwnProperty.call(opts, 'categories')
    ? opts.categories : ['bestiary', 'spells', 'items', 'classes', 'races', 'backgrounds', 'feats'];
  const categories = cleanList(requestedCategories)
    .map((x) => x.toLowerCase()).filter((x) => VALID_CATEGORIES.has(x));
  if (!categories.length) throw inputError('choose at least one category: bestiary, spells, items, classes, races, backgrounds, or feats');
  const ref = String(opts.ref || 'main').trim();
  if (!/^[A-Za-z0-9._-]+$/.test(ref)) throw inputError('invalid 5etools ref');
  const sources = new Set(cleanList(opts.sources).map((x) => x.toUpperCase()));
  return { categories, ref, sources };
}

async function responseText(res, rel, controller, consumeBytes) {
  // Real fetch responses expose a byte stream. Read it ourselves so a missing
  // or dishonest Content-Length cannot make res.text() buffer an unlimited
  // body. Test doubles and older implementations fall back to text().
  if (!res.body?.getReader) {
    const text = await res.text();
    const bytes = Buffer.byteLength(text);
    if (bytes > MAX_FILE_BYTES) throw Object.assign(new Error(`${rel} is larger than the 48 MB safety limit`), { status: 413 });
    consumeBytes?.(bytes, rel);
    return text;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = Buffer.from(value);
    bytes += chunk.length;
    if (bytes > MAX_FILE_BYTES) {
      controller.abort();
      throw Object.assign(new Error(`${rel} is larger than the 48 MB safety limit`), { status: 413 });
    }
    consumeBytes?.(chunk.length, rel);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, bytes).toString('utf8');
}

async function fetchJson(rel, { ref, fetchImpl = globalThis.fetch, consumeBytes, controllers }) {
  if (typeof fetchImpl !== 'function') throw new Error('Node 18 or newer is required (global fetch is missing)');
  const controller = new AbortController();
  controllers?.add(controller);
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetchImpl(`${REPO}/${encodeURIComponent(ref)}/data/${rel}`, {
      signal: controller.signal,
      headers: { 'User-Agent': 'MundusMaker-5etools-importer' },
    });
    if (!res.ok) throw new Error(`5etools ${rel}: HTTP ${res.status}`);
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) throw Object.assign(new Error(`${rel} is larger than the 48 MB safety limit`), { status: 413 });
    const text = await responseText(res, rel, controller, consumeBytes);
    try { return JSON.parse(text); }
    catch (err) { throw new Error(`5etools ${rel} is not valid JSON: ${err.message}`); }
  } finally {
    clearTimeout(timer);
    controllers?.delete(controller);
  }
}

// ---------- whole rows ----------
// 5etools writes some rows as "like that one, except for these changes"
// (_copy), keeps subraces apart from their species and lets items share texts.
// A pack holds whole rows. They are written out before the source filter,
// which may leave the original out.

const clone = (value) => JSON.parse(JSON.stringify(value));
const same = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
const listOf = (value) => (value == null ? [] : [value].flat());
/** 5etools writes null for "without the original's". */
const withoutBlanks = (row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null));
/** What belongs to the original's own printing. */
const NOT_COPIED = ['page', 'otherSources', 'additionalSources', 'srd', 'srd52', 'basicRules', 'basicRules2024', 'reprintedAs', 'edition', 'hasFluff', 'hasFluffImages', '_versions', '_copy'];

/** One change a copy makes to a field of the original. Texts to find are taken literally, never as patterns. */
function applyChange(row, key, change) {
  if (change === 'remove') { delete row[key]; return; }
  if (change?.mode === 'replaceTxt') {
    const words = new RegExp(String(change.replace).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), /i/.test(change.flags || '') ? 'gi' : 'g');
    if (row[key] !== undefined) row[key] = JSON.parse(JSON.stringify(row[key]), (_, v) => (typeof v === 'string' ? v.replace(words, () => String(change.with ?? '')) : v));
    return;
  }
  const list = listOf(row[key]).slice(), items = listOf(change?.items), text = (x) => JSON.stringify(x);
  const at = (what) => list.findIndex((e, i) => (what?.index != null ? i === what.index : what?.regex ? typeof e === 'string' && e.includes(String(what.regex).replace(/^\^/, '')) : (e?.name ?? e) === what));
  switch (change?.mode) {
    case 'appendArr': list.push(...items); break;
    case 'prependArr': list.unshift(...items); break;
    case 'appendIfNotExistsArr': list.push(...items.filter((x) => !list.some((y) => text(x) === text(y)))); break;
    // -1 is the end of the list
    case 'insertArr': list.splice(change.index < 0 ? list.length + 1 + change.index : change.index, 0, ...items); break;
    case 'replaceArr': case 'removeArr':
      for (const what of change.mode === 'replaceArr' ? [change.replace] : listOf(change.names ?? change.items)) { const i = at(what); if (i >= 0) list.splice(i, 1, ...(change.mode === 'replaceArr' ? items : [])); }
      break;
    default: return;
  }
  row[key] = list;
}

/** The row a _copy describes. One whose original isn't here stays as it is, and a pack leaves it out. */
function wholeRow(row, find, depth = 0) {
  if (!row?._copy || depth > 5) return row;
  const from = find(row._copy), base = from && from !== row && wholeRow(from, find, depth + 1);
  if (!base || base._copy) return row;
  const { _copy: { _mod: changes = {} }, ...own } = row, original = clone(base);
  for (const key of NOT_COPIED) delete original[key];
  const out = withoutBlanks({ ...original, ...clone(own) });
  for (const [key, change] of Object.entries(changes)) for (const one of listOf(change)) applyChange(out, key, one);
  return out;
}

/** "Genasi" and its "Air" as one species, "Genasi (Air)". A subrace without a name completes the species itself. */
function withSubrace(base, sub) {
  const { name, raceName, raceSource, entries = [], overwrite = {}, ...own } = clone(sub), row = clone(base), list = row.entries || [];
  for (const key of NOT_COPIED) delete row[key];
  for (const entry of entries) { const i = entry?.data?.overwrite ? list.findIndex((e) => e?.name === entry.data.overwrite) : -1; if (i >= 0) list[i] = entry; else list.push(entry); }
  for (const key of ['skillProficiencies', 'toolProficiencies']) if (own[key]?.[0] && row[key]?.[0] && !overwrite[key]) own[key] = [{ ...row[key][0], ...own[key][0] }];
  const [, plain, inside] = base.name.match(/^(.*?) \((.*)\)$/) || [null, base.name];
  return withoutBlanks({ ...row, source: base.source, ...own, name: name ? `${plain} (${[inside, name].filter(Boolean).join('; ')})` : base.name, entries: list });
}

/** Item texts that several items share, "{#itemEntry Ring of Resistance|XDMG}", with the item's own words filled in. */
function withSharedText(item, shared) {
  const words = (key) => listOf(item[key]).join(' and '), title = (text) => text.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
  const entries = item.entries.flatMap((e) => {
    const ref = typeof e === 'string' && e.match(/^\{#itemEntry ([^}]+)\}$/)?.[1].toLowerCase();
    return ref ? shared.get(ref) || shared.get(`${ref}|dmg`) || [] : [e];
  });
  return { ...item, entries: JSON.parse(JSON.stringify(entries), (_, v) => (typeof v !== 'string' ? v : v.replace(/\{=(\w+)(?:\/\w+)*\}/g, (all, key) => words(key))
    .replace(/\{\{getFullImmRes item\.(\w+)\}\}/g, (all, key) => title(words(key))).replace(/\{\{item\.(\w+)\}\}/g, (all, key) => words(key)))) };
}

/** Writes out the copies, subraces and shared item texts of a 5etools file (changed). */
function completeRows(data) {
  const rows = (kind) => (Array.isArray(data?.[kind]) ? data[kind] : []);
  const named = (list) => (ref) => list.find((r) => same(r?.name, ref.name) && same(r.source, ref.source) && (!ref.raceName || (same(r.raceName, ref.raceName) && same(r.raceSource, ref.raceSource))));
  const complete = (kind, find) => { if (rows(kind).some((r) => r?._copy)) data[kind] = rows(kind).map((r) => wholeRow(r, find)); };
  for (const kind of ['race', 'subrace', 'background', 'feat', 'spell', 'optionalfeature']) complete(kind, named(rows(kind)));
  complete('item', named([...rows('item'), ...rows('baseitem')]));

  if (rows('subrace').length) data.race = rows('race').flatMap((base) => {
    const own = rows('subrace').filter((s) => !s?._copy && same(s?.raceName, base?.name) && same(s.raceSource, base.source));
    // A species that only exists through its subraces isn't an option itself.
    return own.length ? own.map((s) => withSubrace(base, s)) : [base];
  });
  const shared = new Map(rows('itemEntry').map((e) => [`${e?.name}|${e?.source}`.toLowerCase(), e?.entriesTemplate]));
  for (const [i, item] of rows('item').entries()) if (Array.isArray(item?.entries) && item.entries.some((e) => typeof e === 'string' && e.startsWith('{#itemEntry '))) data.item[i] = withSharedText(item, shared);
  return data;
}

/**
 * Which classes a spell belongs to, from 5etools' generated lookup: every class
 * whose list has it, whichever book put it there. One that is only on the list
 * of a subclass (the Dunamancy spells) names those instead.
 */
function spellLists(entry) {
  const classes = new Set(['class', 'classVariant'].flatMap((kind) => Object.values(entry?.[kind] || {}).flatMap((byClass) => Object.keys(byClass || {}))));
  if (classes.size) return { fromClassList: [...classes].sort().map((name) => ({ name })) };
  const subclasses = Object.values(entry?.subclass || {}).flatMap((byClass) => Object.entries(byClass || {}).flatMap(([name, bySource]) => Object.values(bySource || {})
    .flatMap((byShort) => Object.entries(byShort || {}).map(([shortName, sub]) => ({ class: { name }, subclass: { name: sub?.name || shortName, shortName } })))));
  return subclasses.length ? { fromClassList: [], fromSubclass: subclasses } : null;
}

function selectedArrays(data, sources, filterRows = false) {
  const batches = [];
  for (const kind of ARRAY_KINDS) {
    let rows = Array.isArray(data?.[kind]) ? data[kind] : [];
    if (filterRows && sources.size) rows = rows.filter((row) => sources.has(String(row?.source || '').toUpperCase()));
    if (rows.length) batches.push([kind, rows]);
  }
  let baseItems = Array.isArray(data?.baseitem) ? data.baseitem : [];
  if (filterRows && sources.size) baseItems = baseItems.filter((row) => sources.has(String(row?.source || '').toUpperCase()));
  if (baseItems.length) batches.push(['item', baseItems]);
  return batches;
}

function mergeArrays(into, batches) {
  for (const [kind, rows] of batches) {
    const target = (into[kind] ??= []);
    // Avoid Function.prototype argument limits on large, valid source files.
    for (const row of rows) target.push(row);
  }
}

async function mapLimit(items, limit, work, onError) {
  const out = new Array(items.length);
  let next = 0;
  let firstError = null;
  async function worker() {
    while (!firstError && next < items.length) {
      const i = next++;
      try { out[i] = await work(items[i], i); }
      catch (err) {
        if (!firstError) {
          firstError = err;
          onError?.(err);
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (firstError) throw firstError;
  return out;
}

async function indexedFiles(folder, ctx) {
  const index = await fetchJson(`${folder}/index.json`, ctx);
  return Object.entries(index)
    .filter(([source]) => !ctx.sources.size || ctx.sources.has(String(source).toUpperCase()))
    .map(([source, file]) => ({ source, rel: `${folder}/${file}` }));
}

/** Resolve source codes to the per-class files that can actually contain them. */
async function classFiles(ctx) {
  const index = await fetchJson('class/index.json', ctx);
  const entries = Object.entries(index);
  if (!ctx.sources.size) return entries.map(([className, file]) => ({ source: className, rel: `class/${file}` }));

  // 5etools' class index is keyed by class name, not source. Its generated
  // subclass lookup maps both the class source and each nested subclass source
  // to those class names, letting a focused request avoid unrelated files.
  const lookup = await fetchJson('generated/gendata-subclass-lookup.json', ctx);
  const wantedClasses = new Set();
  for (const [classSource, classes] of Object.entries(lookup || {})) {
    for (const [className, subclassSources] of Object.entries(classes || {})) {
      if (ctx.sources.has(String(classSource).toUpperCase())
          || Object.keys(subclassSources || {}).some((source) => ctx.sources.has(String(source).toUpperCase()))) {
        wantedClasses.add(className.toLowerCase());
      }
    }
  }
  return entries
    .filter(([className]) => wantedClasses.has(String(className).toLowerCase()))
    .map(([className, file]) => ({ source: className, rel: `class/${file}` }));
}

/** Download selected 5etools data and return one importable raw pack object. */
async function download5etools(opts = {}) {
  const chosen = optionsOf(opts);
  let totalBytes = 0;
  const controllers = new Set();
  const ctx = {
    ...chosen,
    fetchImpl: opts.fetchImpl,
    controllers,
    consumeBytes(bytes, rel) {
      totalBytes += bytes;
      if (totalBytes > MAX_TOTAL_BYTES) {
        throw Object.assign(new Error(`the selected 5etools files exceed the 256 MB download limit (last file: ${rel}); choose source codes to narrow the pack`), { status: 413 });
      }
    },
  };
  const out = { _download: { provider: '5etools', repo: REPO, ref: chosen.ref, fetched: new Date().toISOString() } };
  const jobs = [];

  if (chosen.categories.includes('bestiary')) jobs.push(...await indexedFiles('bestiary', ctx));
  if (chosen.categories.includes('spells')) jobs.push(...await indexedFiles('spells', ctx));
  if (chosen.categories.includes('items')) jobs.push(
    // together, because items copy the plain weapons and share their texts
    { rel: 'items.json', also: 'items-base.json', filterRows: true });
  if (chosen.categories.includes('classes')) {
    const files = await classFiles(ctx);
    // maneuvers, runes, infusions: what some classes and subclasses choose from
    jobs.push(...files.map((job) => ({ ...job, filterRows: true })), { rel: 'optionalfeatures.json', filterRows: true });
  }
  // single-file categories that feed the character creator
  if (chosen.categories.includes('races')) jobs.push({ rel: 'races.json', filterRows: true });
  if (chosen.categories.includes('backgrounds')) jobs.push({ rel: 'backgrounds.json', filterRows: true });
  if (chosen.categories.includes('feats')) jobs.push({ rel: 'feats.json', filterRows: true });
  if (!jobs.length) throw inputError('no 5etools files matched those source codes');
  if (jobs.length > MAX_FILES) {
    throw Object.assign(new Error(`that selection expands to ${jobs.length} files; the safety limit is ${MAX_FILES}. Add source codes to make a focused pack.`), { status: 413 });
  }

  let done = 0;
  let totalRows = 0;
  await mapLimit(jobs, 5, async (job) => {
    const data = await fetchJson(job.rel, ctx);
    if (job.also) Object.assign(data, await fetchJson(job.also, ctx));
    const batches = selectedArrays(completeRows(data), chosen.sources, !!job.filterRows);
    const addedRows = batches.reduce((count, [, rows]) => count + rows.length, 0);
    if (totalRows + addedRows > MAX_ROWS) {
      throw Object.assign(new Error(`the selected pack exceeds the ${MAX_ROWS.toLocaleString()}-row safety limit; choose source codes to narrow it`), { status: 413 });
    }
    totalRows += addedRows;
    mergeArrays(out, batches);
    done++;
    opts.onProgress?.({ done, total: jobs.length, file: job.rel });
  }, () => {
    for (const controller of controllers) controller.abort();
  });
  // Spell entries in 5etools-src carry no class lists (those live in a
  // generated lookup). The character creator filters spells per class, so
  // enrich the stored spells once at download time. Best effort: a missing
  // lookup degrades to spells without class lists, never to a failed pack.
  if (Array.isArray(out.spell) && out.spell.length) {
    try {
      const lookup = await fetchJson('generated/gendata-spell-source-lookup.json', ctx);
      for (const spell of out.spell) {
        if (spell?.classes?.fromClassList?.length) continue;
        const lists = spellLists(lookup?.[String(spell.source || '').toLowerCase()]?.[String(spell.name || '').toLowerCase()]);
        if (lists) spell.classes = lists;
      }
    } catch { /* lookup unavailable — spells stay classless */ }
  }
  out._download.categories = chosen.categories;
  out._download.sources = [...chosen.sources];
  out._download.files = jobs.length + jobs.filter((job) => job.also).length;
  out._download.bytes = totalBytes;
  return out;
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--categories') opts.categories = argv[++i];
    else if (arg === '--sources') opts.sources = argv[++i];
    else if (arg === '--ref') opts.ref = argv[++i];
    else if (arg === '--out') opts.out = argv[++i];
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: node scripts/fetch-5etools.js [--categories bestiary,spells,items,classes,races,backgrounds,feats] [--sources XPHB,XMM] [--ref main] [--out 5etools-pack.json]');
    console.log('Only download material you own or are otherwise allowed to use. Blank --sources means every source in the selected categories.');
    return;
  }
  const data = await download5etools({ ...opts, onProgress: ({ done, total, file }) => console.log(`[${done}/${total}] ${file}`) });
  const target = path.resolve(opts.out || '5etools-pack.json');
  fs.writeFileSync(target, JSON.stringify(data));
  const counts = ARRAY_KINDS.filter((k) => data[k]?.length).map((k) => `${data[k].length} ${k}`).join(', ');
  console.log(`Saved ${counts} to ${target}`);
  console.log('Import it from MundusMaker → Library → Content packs, or use the in-app downloader there.');
}

if (require.main === module) {
  main().catch((err) => { console.error(err.message); process.exitCode = 1; });
}

module.exports = {
  ARRAY_KINDS, REPO, MAX_FILE_BYTES, MAX_TOTAL_BYTES, MAX_FILES, MAX_ROWS,
  download5etools, optionsOf, completeRows,
};
