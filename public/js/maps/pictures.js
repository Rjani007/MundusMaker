// Pictures that maps are made of (the "Your own picture" kind). Drawing a map
// is synchronous, so its pictures are loaded ahead of time: exports and
// thumbnails wait for mapReady(map), and the editor redraws when it resolves.
// A map drawn too early shows an empty sheet, never an error.

const cache = new Map(); // url -> { img, done, promise }
const KEEP = 12;

/** Only an image file of this app's own: never another address. */
export const isPicture = (url) => typeof url === 'string' && /^\/assets\/[^/?#\\]+\/[^/?#\\]+$/.test(url) && !url.includes('..');

/** The loaded picture, or null while it is loading, missing or not one. */
export function pictureOf(url) {
  const hit = cache.get(url);
  if (!hit?.img) return null;
  cache.delete(url); cache.set(url, hit); // most recently used last
  return hit.img;
}

export function loadPicture(url) {
  if (!isPicture(url)) return Promise.resolve(null);
  const hit = cache.get(url);
  if (hit && (hit.img || !hit.done)) return hit.promise;
  const next = { img: null, done: false, promise: null };
  next.promise = new Promise((resolve) => {
    const img = new Image(), end = (got) => { next.img = got; next.done = true; resolve(got); };
    img.onload = () => end(img.naturalWidth ? img : null);
    img.onerror = () => end(null);
    img.src = url;
  });
  cache.delete(url); cache.set(url, next);
  for (const [key, old] of cache) { if (cache.size <= KEEP) break; if (old.done) cache.delete(key); }
  return next.promise;
}

const picturesIn = (map) => [map?.image, map?.gmImage].filter(isPicture);
/** Has every picture of this map loaded, or failed to? */
export const picturesReady = (map) => picturesIn(map).every((url) => cache.get(url)?.done);
/** Resolves once the map can be drawn; at once for maps without pictures. */
export const mapReady = (map) => Promise.all(picturesIn(map).map(loadPicture)).then(() => map);
