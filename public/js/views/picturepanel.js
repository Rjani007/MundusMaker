// Choosing the GM's own pictures for a map (maps/picturemap.js). GM view only.
// A map has at most two: the one everyone sees, and the GM's own version of it.

import { el, toast } from '../util.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { newMap } from '../maps/mapcore.js';

const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const MOST_BYTES = 14 * 1024 * 1024; // what one upload may carry (server.js /assets)
const MOST_SIDE = 8000;

/** Ask for one picture file; null when the GM thinks better of it. */
export function choosePicture() {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept: Object.keys(TYPES).join(',') });
    input.addEventListener('change', () => resolve(input.files[0] || null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** The first picture among dropped or pasted files, or null. */
export const pictureIn = (files) => [...files || []].find((f) => TYPES[f.type]) || null;

const open = (blob) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(blob), img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(Error('That file is not a picture this app can read. Use PNG, JPEG, WebP or GIF.')); };
  img.src = url;
});
const base64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1]);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

/** Store a picture with the world, as "<owner>-<its name>". Very large ones are made smaller first. */
export async function uploadPicture(file, owner = 'map') {
  if (!TYPES[file.type]) throw Error('Use a PNG, JPEG, WebP or GIF picture.');
  const img = await open(file);
  let blob = file, ext = TYPES[file.type], width = img.naturalWidth, height = img.naturalHeight, shrunk = false;
  if (file.size > MOST_BYTES || Math.max(width, height) > MOST_SIDE) {
    for (const [side, quality] of [[6000, 0.9], [4500, 0.85], [3200, 0.8]]) {
      const k = Math.min(1, side / Math.max(width, height)), canvas = el('canvas', { width: Math.round(width * k), height: Math.round(height * k) }), ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      canvas.width = canvas.height = 1;
      if (blob && blob.size <= MOST_BYTES) break;
    }
    if (!blob || blob.size > MOST_BYTES) throw Error('That picture is too large. Make it smaller and try again.');
    ext = 'jpg'; shrunk = true;
  }
  const stem = file.name.replace(/\.[^.]*$/, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'picture';
  const { file: stored } = await api.uploadAsset(`${String(owner).slice(0, 24)}-${stem}.${ext}`, await base64(blob));
  return { url: `/assets/${encodeURIComponent(state.worldId)}/${encodeURIComponent(stored)}`, width, height, shrunk };
}

/** Put a stored picture on the map. Returns a warning when the two don't match. */
export function setPicture(map, slot, pic) {
  map[slot] = pic.url;
  const [w, h] = map.imageSize || [], other = slot === 'image' ? map.gmImage : map.image;
  if (slot === 'image' || !map.image) map.imageSize = [pic.width, pic.height];
  return other && w > 0 && Math.abs((pic.width / pic.height) / (w / h) - 1) > 0.015
    ? 'The two pictures have different shapes, so notes and markers may not line up on both.' : '';
}

/** A new map from a file the GM picks, and a name to suggest for its entry. */
export async function mapFromPicture() {
  const file = await choosePicture();
  if (!file) return null;
  const pic = await uploadPicture(file), map = newMap('image');
  setPicture(map, 'image', pic);
  if (pic.shrunk) toast('That picture was very large, so a smaller copy was stored.');
  return { map, name: file.name.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) };
}

const fileName = (url) => { try { return decodeURIComponent(String(url).split('/').pop()).replace(/^([a-z0-9]{8}-)?map-/, ''); } catch { return 'picture'; } };

/** The editor's Picture section. `changed()` redraws and saves. */
export function picturePanel({ map, changed }) {
  const wrap = el('div', {});
  let busy = false;
  const put = async (slot, file) => {
    if (busy || !file) return;
    busy = true; refresh();
    const world = state.worldId;
    try {
      const pic = await uploadPicture(file);
      if (state.worldId !== world) return;
      const warning = setPicture(map, slot, pic);
      changed();
      toast(warning || (pic.shrunk ? 'That picture was very large, so a smaller copy was stored.' : 'Picture added'), warning ? 6000 : undefined);
    } catch (err) { toast(err.message || 'The picture could not be stored.', 6000); } finally { busy = false; refresh(); }
  };
  const move = (from, to) => { map[to] = map[from]; delete map[from]; changed(); refresh(); };
  const row = (slot, title, hint, extra) => el('div', { class: 'picture-slot' },
    el('div', { class: 'row' }, el('strong', {}, title), el('span', { class: 'spacer' }),
      el('button', { class: map.image || map.gmImage || slot !== 'image' ? 'small' : 'primary small', disabled: busy, onclick: async () => put(slot, await choosePicture()) }, map[slot] ? 'Change…' : 'Choose…'),
      map[slot] ? el('button', { class: 'ghost small', disabled: busy, title: 'Take this picture off the map', 'aria-label': `Remove: ${title}`, onclick: () => { delete map[slot]; changed(); refresh(); } }, '✕') : null),
    el('div', { class: 'muted small' }, map[slot] ? fileName(map[slot]) : hint), extra);
  function refresh() {
    wrap.replaceChildren(el('h3', {}, 'Picture'),
      row('image', 'Everyone sees', 'If the picture shows secrets, add it below instead.',
        map.image && !map.gmImage ? el('button', { class: 'ghost small', title: 'Players stop seeing this picture', onclick: () => move('image', 'gmImage') }, '🔒 Keep this one to myself') : null),
      row('gmImage', '🔒 Only you see', 'Optional: your version, with secret doors, traps or labels.',
        map.gmImage && !map.image ? el('div', { class: 'small', style: 'margin-top:4px' }, 'Players get an empty sheet until you add a picture for everyone. ',
          el('button', { class: 'ghost small', onclick: () => { if (confirm('Show this picture to players?')) move('gmImage', 'image'); } }, 'Show this one to players')) : null),
      el('div', { class: 'muted small', role: 'status' }, busy ? 'Storing the picture…' : 'You can also drop a picture on the map.'));
  }
  refresh();
  return { element: wrap, refresh, drop: (file) => put(map.image || !map.gmImage ? 'image' : 'gmImage', file) };
}
