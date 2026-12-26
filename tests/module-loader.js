'use strict';
// Loads public/js ES modules into the CommonJS tests. package.json says
// "commonjs", so Node has to be told that these files are modules: by a load
// hook where it has them, else by inlining every import as a data: URL.
const fs = require('node:fs'), path = require('node:path'), nodeModule = require('node:module');
const { pathToFileURL, fileURLToPath } = require('node:url');
const cache = new Map(), root = path.resolve(__dirname, '../public/js'), base = pathToFileURL(root + path.sep).href;
const hooked = typeof nodeModule.registerHooks === 'function', folders = new Set([base]); // site/js joins when a test asks for it
if (hooked) nodeModule.registerHooks({
  load: (url, context, next) => (url.endsWith('.js') && [...folders].some((f) => url.startsWith(f)) ? { format: 'module', source: fs.readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true } : next(url, context)),
});
function moduleUrl(file) {
  const absolute = path.resolve(root, file);
  if (cache.has(absolute)) return cache.get(absolute);
  const src = fs.readFileSync(absolute, 'utf8').replace(/from '(\.\.?\/[^']+)'/g, (_, rel) => `from '${moduleUrl(path.relative(root, path.resolve(path.dirname(absolute), rel)))}'`);
  const url = 'data:text/javascript;base64,' + Buffer.from(src).toString('base64'); cache.set(absolute, url); return url;
}
module.exports = (file) => {
  if (!hooked) return import(moduleUrl(file));
  const url = new URL(file, base).href;
  if (!url.startsWith(base)) folders.add(url.slice(0, url.lastIndexOf('/') + 1));
  return import(url);
};
