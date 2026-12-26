'use strict';
// The D&D library as the app builds it (loadCreatorData in sheets/dnd2024.js),
// read from public/ on disk. `packs` stand in for imported 5e.tools packs:
// [{ name, data }].
const fs = require('node:fs'), path = require('node:path'), load = require('./module-loader');
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

exports.dndLibrary = async (packs = []) => {
  const real = globalThis.fetch, json = (value) => new Response(JSON.stringify(value));
  globalThis.fetch = async (url) => {
    if (url === '/api/library') return json(packs.map(({ name }, i) => ({ id: `pack-${i}`, name })));
    const pack = /^\/api\/library\/pack-(\d+)$/.exec(url);
    return pack ? json(packs[pack[1]].data) : new Response(fs.readFileSync(path.join(__dirname, '../public', url)));
  };
  try {
    const sheet = await load('sheets/dnd2024.js');
    sheet.invalidateCreatorData();
    return await sheet.loadCreatorData();
  } finally { globalThis.fetch = real; }
};

/** Random numbers that are the same on every run. */
exports.seeded = (seed) => {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
