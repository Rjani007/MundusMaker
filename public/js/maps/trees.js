// Trees and scrub seen from above, for outdoor maps and placed pieces. Sizes
// are relative to the radius, so the same painter works in pixels and in
// squares. `k` picks the small variations; nothing here draws from a generator
// stream.

import { hash } from './surfaces.js';

const TAU = Math.PI * 2;
/** Leaf colors: [body, shaded edge, light patches, outline]. */
export const LEAVES = {
  green: [['#8fae74', '#7c9d63', '#a9c48b', '#4e6a3a'], ['#9ab06c', '#86a05a', '#b4c787', '#566b34'], ['#7fa57c', '#6c9470', '#9bbd95', '#3f6449']],
  autumn: [['#d3a04e', '#bd8638', '#e5bd72', '#80521d'], ['#c67a45', '#ae6433', '#dc9a68', '#74391a'], ['#b8a650', '#a1903d', '#d0c173', '#6a5b1f'], ['#bd5f45', '#a34b34', '#d58267', '#6b2a1c']],
  olive: [['#a9ab6b', '#94965a', '#c0c186', '#5f6030'], ['#b6ad70', '#a1985c', '#cbc48c', '#6b6231']],
  murk: [['#7f8f66', '#6c7c56', '#96a57b', '#3f4a2d'], ['#8a8c62', '#767850', '#a1a278', '#494a2a']],
  pine: [['#6f9470', '#5a7e5e', '#8bad87', '#34523c'], ['#64896f', '#50755d', '#80a386', '#2c4b3a']],
  snowpine: [['#8fa79b', '#738d82', '#eef3f2', '#3f584d'], ['#84a08f', '#6a8676', '#f4f7f6', '#38514a']],
  dead: [['#8a7b6a', '#77695a', '#a39482', '#4a3d31']],
};

const blob = (ctx, x, y, r, n, k, deep = 0.2) => {
  const at = (a, q) => [x + Math.cos(a) * r * q, y + Math.sin(a) * r * q], turn = hash(k, 1) * TAU;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = turn + i / n * TAU, w = i % n;
    if (!i) ctx.moveTo(...at(a, 1 - deep * hash(k, w, 2)));
    else ctx.quadraticCurveTo(...at(a - TAU / n / 2, 1.18 + 0.12 * hash(k, w, 3)), ...at(a, 1 - deep * hash(k, w, 2)));
  }
  ctx.closePath();
};

const PAINT = {
  leafy(ctx, x, y, r, k, [body, edge, light, line]) {
    blob(ctx, x, y, r * 0.88, 9, k); ctx.fillStyle = edge; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = r * 0.075; ctx.stroke();
    blob(ctx, x - r * 0.07, y - r * 0.09, r * 0.66, 8, k + 5); ctx.fillStyle = body; ctx.fill();
    ctx.fillStyle = light;
    for (let i = 0; i < 5; i++) { const a = hash(k, i, 6) * TAU, d = r * (0.12 + hash(k, i, 7) * 0.38); blob(ctx, x - r * 0.13 + Math.cos(a) * d, y - r * 0.15 + Math.sin(a) * d, r * (0.13 + hash(k, i, 8) * 0.08), 5, k + i); ctx.fill(); }
  },
  pine(ctx, x, y, r, k, [body, edge, light, line]) {
    const n = 11, turn = hash(k, 1) * TAU;
    const star = (q, gap) => { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = turn + i / n * Math.PI, d = r * q * (i % 2 ? gap : 0.92 + hash(k, i, 2) * 0.16); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d); } ctx.closePath(); };
    star(1, 0.66); ctx.fillStyle = edge; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = r * 0.07; ctx.stroke();
    star(0.7, 0.62); ctx.fillStyle = body; ctx.fill();
    star(0.4, 0.55); ctx.fillStyle = light; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r * 0.07, 0, 7); ctx.fillStyle = line; ctx.fill();
  },
  palm(ctx, x, y, r, k) {
    const n = 7, turn = hash(k, 1) * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + i / n * TAU + (hash(k, i, 2) - 0.5) * 0.3, l = r * (0.92 + hash(k, i, 3) * 0.24), ux = Math.cos(a), uy = Math.sin(a), w = r * 0.2;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + ux * l * 0.55 - uy * w, y + uy * l * 0.55 + ux * w, x + ux * l, y + uy * l);
      ctx.quadraticCurveTo(x + ux * l * 0.55 + uy * w, y + uy * l * 0.55 - ux * w, x, y);
      ctx.fillStyle = i % 2 ? '#8fae67' : '#7d9d5b'; ctx.fill(); ctx.strokeStyle = '#4b6534'; ctx.lineWidth = r * 0.055; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * l * 0.86, y + uy * l * 0.86); ctx.lineWidth = r * 0.035; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, r * 0.14, 0, 7); ctx.fillStyle = '#9b7a4b'; ctx.fill(); ctx.stroke();
  },
  bare(ctx, x, y, r, k, [body, , , line]) {
    ctx.lineCap = 'round';
    for (const [color, wide] of [[line, 0.17], [body, 0.085]]) {
      ctx.strokeStyle = color;
      for (let i = 0; i < 6; i++) {
        const a = hash(k, 1) * TAU + i / 6 * TAU + (hash(k, i, 2) - 0.5) * 0.5, l = r * (0.62 + hash(k, i, 3) * 0.38), mx = x + Math.cos(a) * l * 0.55, my = y + Math.sin(a) * l * 0.55;
        ctx.lineWidth = r * wide; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(mx, my); ctx.stroke();
        ctx.lineWidth = r * wide * 0.6; ctx.beginPath();
        for (const b of [-0.45, 0.4]) { ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(a + b) * l * 0.5, my + Math.sin(a + b) * l * 0.5); }
        ctx.stroke();
      }
    }
    ctx.beginPath(); ctx.arc(x, y, r * 0.13, 0, 7); ctx.fillStyle = body; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = r * 0.05; ctx.stroke();
  },
  cactus(ctx, x, y, r, k) {
    ctx.strokeStyle = '#4c6a45';
    for (const [dx, dy, q] of [[0, 0, 0.46], [0.42, -0.2, 0.28], [-0.36, 0.26, 0.3]]) {
      const cx = x + dx * r, cy = y + dy * r;
      ctx.beginPath(); ctx.arc(cx, cy, r * q, 0, 7); ctx.fillStyle = '#8db07c'; ctx.fill(); ctx.lineWidth = r * 0.07; ctx.stroke();
      ctx.lineWidth = r * 0.045; ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + hash(k, i); ctx.moveTo(cx + Math.cos(a) * r * q * 0.35, cy + Math.sin(a) * r * q * 0.35); ctx.lineTo(cx + Math.cos(a) * r * q * 1.12, cy + Math.sin(a) * r * q * 1.12); }
      ctx.stroke();
    }
  },
  scrub(ctx, x, y, r, k, [body, edge, light, line]) {
    for (let i = 0; i < 3; i++) {
      const a = hash(k, i, 4) * TAU, d = r * 0.34;
      blob(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.34 + hash(k, i, 5) * 0.16), 6, k + i); ctx.fillStyle = i ? edge : body; ctx.fill(); ctx.strokeStyle = line; ctx.lineWidth = r * 0.055; ctx.stroke();
    }
    ctx.fillStyle = light; blob(ctx, x - r * 0.1, y - r * 0.12, r * 0.18, 5, k); ctx.fill();
  },
};

export function drawTree(ctx, kind, x, y, r, k, tones) {
  ctx.save();
  ctx.lineJoin = 'round';
  PAINT[kind](ctx, x, y, r, k, tones || (kind === 'pine' ? LEAVES.pine[k % 2] : kind === 'bare' ? LEAVES.dead[0] : LEAVES.green[k % 3]));
  ctx.restore();
}

/** What grows on each kind of ground: [kind, leaf set, share] and how large. */
export const GROVES = {
  summer: [['leafy', 'green', 0.88], ['pine', 'pine', 0.12]],
  autumn: [['leafy', 'autumn', 0.88], ['pine', 'pine', 0.12]],
  winter: [['pine', 'snowpine', 0.62], ['bare', 'dead', 0.38]],
  dry: [['leafy', 'olive', 0.7], ['scrub', 'olive', 0.3]],
  sand: [['scrub', 'olive', 0.55], ['cactus', 'olive', 0.45]],
  marsh: [['leafy', 'murk', 0.72], ['bare', 'dead', 0.28]],
  rock: [['pine', 'pine', 0.8], ['scrub', 'olive', 0.2]],
  blight: [['bare', 'dead', 1]],
};

/** The tree that stands on one square: its kind, center, radius and colors.
 *  `salt` keeps two maps from growing the same wood. */
export function treeAt(x, y, grove, tall = 1, salt = 0) {
  const own = (n) => hash(x + salt, y, n), roll = own(201), k = Math.floor(own(202) * 997);
  let sum = 0;
  const [kind, set] = grove.find(([, , share]) => { sum += share; return roll < sum; }) || grove[0];
  const small = kind === 'scrub' || kind === 'cactus' ? 0.72 : kind === 'bare' ? 0.92 : 1;
  return {
    kind, k, tones: LEAVES[set][k % LEAVES[set].length],
    x: x + 0.5 + (own(203) - 0.5) * 0.46, y: y + 0.5 + (own(204) - 0.5) * 0.46, r: (0.62 + own(205) * 0.3) * small * tall,
  };
}
