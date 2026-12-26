// Floor and ground materials shared by building, dungeon and outdoor maps. Each
// one paints a tile of 4 × 4 cells that repeats without a seam; the variation
// hashes positions, so nothing here draws from a generator stream.

export const SURFACE_CELL = 26;
const C = SURFACE_CELL;

/** 0..1 from a few small numbers, mixed well enough that runs of them scatter. */
export function hash(x, y, k = 0) {
  let h = Math.imul(x + 11, 73856093) ^ Math.imul(y + 7, 19349663) ^ Math.imul(k + 3, 83492791);
  h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const T = C * 4;
const speckle = (c, colors, n, r = 0.9) => {
  for (let i = 0; i < n; i++) { c.fillStyle = colors[i % colors.length]; c.beginPath(); c.arc(hash(i, 1) * (T - 4) + 2, hash(i, 2) * (T - 4) + 2, r * (0.6 + hash(i, 3)), 0, 7); c.fill(); }
};
function planks(c, tones, line, per = 3) {
  const h = C / per;
  for (let r = 0; r < 4 * per; r++) {
    const cut = Math.floor(hash(r, 5) * 4) * C + C / 2;
    for (const [x0, x1, k] of [[0, cut, 1], [cut, T, 2]]) { c.fillStyle = tones[Math.floor(hash(r, k, 9) * tones.length)]; c.fillRect(x0, r * h, x1 - x0, h); }
    c.fillStyle = line; c.fillRect(0, r * h, T, 0.7); c.fillRect(cut, r * h, 0.8, h);
  }
}
function slabs(c, tones, line, w, h) {
  const nx = T / w, ny = T / h;
  for (let r = 0; r < ny; r++) for (let q = -1; q < nx; q++) {
    const x = (q + (r % 2 ? 0.5 : 0)) * w;
    c.fillStyle = tones[Math.floor(hash((q + nx) % nx, r, 4) * tones.length)]; c.fillRect(x, r * h, w, h);
    c.strokeStyle = line; c.lineWidth = 0.8; c.strokeRect(x, r * h, w, h);
  }
}
function squares(c, a, b, s, line) {
  for (let y = 0; y * s < T; y++) for (let x = 0; x * s < T; x++) { c.fillStyle = (x + y) % 2 ? a : b; c.fillRect(x * s, y * s, s, s); if (line) { c.strokeStyle = line; c.lineWidth = 0.6; c.strokeRect(x * s, y * s, s, s); } }
}
const flat = (c, color) => { c.fillStyle = color; c.fillRect(0, 0, T, T); };
/** Stones of mixed sizes, half a cell to a cell across. */
function flagstones(c, tones, line) {
  const s = C / 2, used = new Set();
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    if (used.has(y * 8 + x)) continue;
    const h = hash(x, y, 14), free = (a, b) => a < 8 && b < 8 && !used.has(b * 8 + a);
    const w = h > 0.35 && free(x + 1, y) ? 2 : 1, d = (h < 0.2 || h > 0.62) && free(x, y + 1) && (w < 2 || free(x + 1, y + 1)) ? 2 : 1;
    for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) used.add((y + b) * 8 + x + a);
    c.fillStyle = tones[Math.floor(hash(x, y, 15) * tones.length)];
    c.beginPath(); c.roundRect(x * s + 0.4, y * s + 0.4, w * s - 0.8, d * s - 0.8, 1.6); c.fill();
    c.strokeStyle = line; c.lineWidth = 0.8; c.stroke();
    if (hash(x, y, 16) > 0.86) { c.beginPath(); c.moveTo(x * s + 2, y * s + d * s * 0.3); c.lineTo(x * s + w * s * 0.5, y * s + d * s * 0.55); c.lineTo(x * s + w * s * 0.6, y * s + d * s - 2); c.stroke(); }
  }
}

export const SURFACES = {
  wood: (c) => planks(c, ['#d9bb8f', '#d3b487', '#dcc198', '#cfae80'], 'rgba(96,62,28,.28)'),
  stage: (c) => planks(c, ['#c79a66', '#c09260', '#cba06d'], 'rgba(70,40,15,.35)', 2),
  parquet(c) {
    const s = C / 2;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      c.fillStyle = (x + y) % 2 ? '#d8b27d' : '#d1a96f'; c.fillRect(x * s, y * s, s, s);
      c.strokeStyle = 'rgba(100,64,26,.22)'; c.lineWidth = 0.6; c.beginPath();
      for (let k = 0; k <= 3; k++) { const p = k * s / 3; if ((x + y) % 2) { c.moveTo(x * s, y * s + p); c.lineTo(x * s + s, y * s + p); } else { c.moveTo(x * s + p, y * s); c.lineTo(x * s + p, y * s + s); } }
      c.stroke();
    }
  },
  stone: (c) => slabs(c, ['#d3cec4', '#cdc7bc', '#d8d3ca', '#c9c3b7'], 'rgba(90,82,72,.34)', C * 1, C / 2),
  tile: (c) => squares(c, '#e6e8e2', '#dfe2dc', C / 2, 'rgba(110,120,120,.3)'),
  checker: (c) => squares(c, '#ece5d5', '#bdb6a8', C / 2, 'rgba(90,80,70,.18)'),
  lino(c) { flat(c, '#d5d4c2'); speckle(c, ['rgba(120,120,95,.35)', 'rgba(255,255,255,.5)'], 90, 0.7); },
  carpet(c) { flat(c, '#cfa396'); c.fillStyle = 'rgba(140,70,62,.35)'; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.beginPath(); c.arc((x + 0.5 + (y % 2) / 2) * C / 2 % T, (y + 0.5) * C / 2, 1.5, 0, 7); c.fill(); } },
  concrete(c) { flat(c, '#cbc8c1'); speckle(c, ['rgba(100,96,90,.3)', 'rgba(255,255,255,.35)'], 80, 0.8); },
  earth(c) { flat(c, '#cbb289'); speckle(c, ['rgba(110,80,40,.35)', 'rgba(240,220,180,.5)'], 100, 1); },
  cobble(c) { flat(c, '#a89f8d'); const s = C / 3; for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) { c.fillStyle = ['#c9c0ae', '#beb4a1', '#d0c8b8'][Math.floor(hash(x, y, 8) * 3)]; c.beginPath(); c.ellipse(((x + (y % 2) / 2) * s + s / 2) % T, y * s + s / 2, s * 0.43, s * 0.4, 0, 0, 7); c.fill(); } },
  dance: (c) => squares(c, '#e6d6b4', '#a98bab', C, 'rgba(60,40,70,.25)'),
  padded(c) { flat(c, '#ebe1cb'); c.strokeStyle = 'rgba(130,110,80,.35)'; c.lineWidth = 0.9; c.beginPath(); for (let k = -4; k < 8; k++) { c.moveTo(k * C / 2 * 2, 0); c.lineTo(k * C / 2 * 2 + T, T); c.moveTo(k * C / 2 * 2 + T, 0); c.lineTo(k * C / 2 * 2, T); } c.stroke(); },
  // underground
  flags(c) { flat(c, '#a89c86'); flagstones(c, ['#cfc4ae', '#c8bca5', '#d5cbb7', '#c1b59d'], 'rgba(74,60,42,.32)'); },
  slate(c) { flat(c, '#8f8f98'); flagstones(c, ['#bdbdc4', '#b4b4bd', '#c5c5cb', '#acacb6'], 'rgba(50,48,66,.34)'); },
  marble(c) {
    squares(c, '#ebe5d8', '#ded6c6', C, 'rgba(110,95,75,.32)');
    c.strokeStyle = 'rgba(140,125,110,.28)'; c.lineWidth = 0.7; c.beginPath();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const a = hash(x, y, 17) * C, b = hash(x, y, 18) * C; c.moveTo(x * C + 1, y * C + a); c.quadraticCurveTo(x * C + b, y * C + C / 2, x * C + C - 1, y * C + C - b * 0.7); }
    c.stroke();
  },
  brick: (c) => slabs(c, ['#bfa28d', '#b89a84', '#c6ac98', '#b0917b'], 'rgba(70,42,30,.34)', C / 2, C / 4),
  cavern(c) {
    flat(c, '#c4b496'); speckle(c, ['rgba(105,86,58,.3)', 'rgba(235,222,195,.55)', 'rgba(125,104,74,.28)'], 120, 1);
    c.strokeStyle = 'rgba(95,76,50,.26)'; c.lineWidth = 0.8;
    for (let i = 0; i < 16; i++) { const x = hash(i, 24) * (T - 12) + 6, y = hash(i, 25) * (T - 12) + 6, r = 2 + hash(i, 26) * 3; c.beginPath(); c.arc(x, y, r, hash(i, 27) * 6, hash(i, 27) * 6 + 3.4); c.stroke(); }
  },
  // outside
  grass(c) { flat(c, '#b9c698'); speckle(c, ['rgba(110,135,75,.35)', 'rgba(215,226,180,.6)'], 90, 1.1); c.strokeStyle = 'rgba(95,120,62,.35)'; c.lineWidth = 0.8; c.beginPath(); for (let i = 0; i < 22; i++) { const x = hash(i, 21) * (T - 8) + 4, y = hash(i, 22) * (T - 8) + 4; c.moveTo(x, y); c.lineTo(x - 1.5, y - 4); c.moveTo(x, y); c.lineTo(x + 1.5, y - 4); } c.stroke(); },
  leaves(c) { flat(c, '#cdc08c'); speckle(c, ['rgba(130,120,60,.3)', 'rgba(230,215,160,.6)'], 80, 1.1); for (let i = 0; i < 46; i++) { c.fillStyle = ['rgba(196,120,60,.6)', 'rgba(210,160,70,.6)', 'rgba(170,80,55,.5)'][i % 3]; c.beginPath(); c.ellipse(hash(i, 31) * (T - 8) + 4, hash(i, 32) * (T - 8) + 4, 1.9, 1.1, hash(i, 33) * 3, 0, 7); c.fill(); } },
  snow(c) { flat(c, '#edf1f1'); speckle(c, ['rgba(150,175,190,.28)', 'rgba(255,255,255,.95)'], 70, 1.2); c.strokeStyle = 'rgba(140,168,186,.3)'; c.lineWidth = 0.9; c.beginPath(); for (let i = 0; i < 9; i++) { const x = hash(i, 34) * (T - 22) + 4, y = hash(i, 35) * (T - 10) + 5; c.moveTo(x, y); c.quadraticCurveTo(x + 7, y - 3.4, x + 15, y); } c.stroke(); },
  drygrass(c) { flat(c, '#d6c892'); speckle(c, ['rgba(150,128,60,.3)', 'rgba(240,230,185,.6)'], 90, 1.1); c.strokeStyle = 'rgba(140,116,50,.42)'; c.lineWidth = 0.8; c.beginPath(); for (let i = 0; i < 26; i++) { const x = hash(i, 36) * (T - 8) + 4, y = hash(i, 37) * (T - 8) + 5; c.moveTo(x, y); c.lineTo(x - 1.6, y - 4.4); c.moveTo(x, y); c.lineTo(x + 1.4, y - 4); } c.stroke(); },
  sand(c) { flat(c, '#e7d6a9'); speckle(c, ['rgba(170,135,70,.3)', 'rgba(250,240,210,.7)'], 110, 0.9); c.strokeStyle = 'rgba(172,138,76,.24)'; c.lineWidth = 0.9; c.beginPath(); for (let i = 0; i < 8; i++) { const x = hash(i, 38) * (T - 30) + 3, y = hash(i, 39) * (T - 8) + 4; c.moveTo(x, y); c.bezierCurveTo(x + 8, y - 3, x + 16, y + 3, x + 26, y); } c.stroke(); },
  mud(c) { flat(c, '#b3ad84'); speckle(c, ['rgba(92,92,52,.34)', 'rgba(214,210,170,.5)', 'rgba(110,100,66,.3)'], 130, 1.2); c.strokeStyle = 'rgba(88,104,56,.42)'; c.lineWidth = 0.9; c.beginPath(); for (let i = 0; i < 16; i++) { const x = hash(i, 40) * (T - 8) + 4, y = hash(i, 41) * (T - 8) + 5; for (const d of [-2, 0, 2]) { c.moveTo(x, y); c.lineTo(x + d, y - 4.6); } } c.stroke(); },
  scree(c) { flat(c, '#c3bcae'); speckle(c, ['rgba(110,100,86,.34)', 'rgba(235,230,220,.6)'], 110, 1.2); c.strokeStyle = 'rgba(96,86,72,.4)'; c.lineWidth = 0.8; for (let i = 0; i < 20; i++) { const x = hash(i, 42) * (T - 10) + 5, y = hash(i, 43) * (T - 10) + 5, r = 1.6 + hash(i, 44) * 2.4; c.beginPath(); for (let j = 0; j < 5; j++) { const a = j / 5 * 6.28 + hash(i, 45); c[j ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8); } c.closePath(); c.fillStyle = 'rgba(214,208,196,.8)'; c.fill(); c.stroke(); } },
  ash(c) { flat(c, '#b9b3a8'); speckle(c, ['rgba(80,72,66,.34)', 'rgba(220,214,204,.5)'], 120, 1.1); c.strokeStyle = 'rgba(70,60,54,.36)'; c.lineWidth = 0.8; c.beginPath(); for (let i = 0; i < 9; i++) { const x = hash(i, 46) * (T - 26) + 6, y = hash(i, 47) * (T - 16) + 6; c.moveTo(x, y); c.lineTo(x + 6, y + 3); c.lineTo(x + 10, y + 1); c.moveTo(x + 6, y + 3); c.lineTo(x + 8, y + 9); } c.stroke(); },
  crops(c) { flat(c, '#c3a878'); const h = C / 2; for (let r = 0; r < 8; r++) { c.fillStyle = 'rgba(120,86,46,.28)'; c.fillRect(0, r * h + h * 0.62, T, h * 0.3); for (let i = 0; i < 16; i++) { c.fillStyle = ['#8ea65f', '#9db36c', '#84994f'][Math.floor(hash(i, r, 48) * 3)]; c.beginPath(); c.arc(i * T / 16 + 3 + hash(i, r, 49) * 1.4, r * h + h * 0.34, 2.1 + hash(i, r, 50) * 0.8, 0, 7); c.fill(); } } },
  stubble(c) { flat(c, '#d9c48c'); const h = C / 2; c.strokeStyle = 'rgba(150,116,50,.5)'; c.lineWidth = 0.9; c.beginPath(); for (let r = 0; r < 8; r++) for (let i = 0; i < 26; i++) { const x = i * T / 26 + 1, y = r * h + h * 0.6; c.moveTo(x, y); c.lineTo(x + (hash(i, r, 51) - 0.5) * 2, y - 3.6); } c.stroke(); },
  asphalt(c) { flat(c, '#8f8d8c'); speckle(c, ['rgba(50,48,50,.3)', 'rgba(190,188,184,.4)'], 170, 0.8); },
  gravel(c) { flat(c, '#c9bfa9'); speckle(c, ['rgba(110,100,82,.42)', 'rgba(240,234,218,.75)', 'rgba(140,128,106,.4)'], 210, 1.1); },
  planking: (c) => planks(c, ['#b98f5f', '#b08655', '#c29a6a', '#a87e4e'], 'rgba(60,36,14,.42)', 2),
  yard(c) { flat(c, '#cfc2a4'); speckle(c, ['rgba(120,100,65,.3)', 'rgba(240,230,205,.6)', 'rgba(150,130,95,.3)'], 120, 1); },
  pavement: (c) => { squares(c, '#d8d3c8', '#d3cdc1', C, 'rgba(110,100,85,.35)'); },
  road(c) { flat(c, '#a9a49b'); speckle(c, ['rgba(80,76,70,.3)', 'rgba(220,215,205,.35)'], 130, 0.9); },
  path: (c) => slabs(c, ['#dccfae', '#d5c7a4', '#e2d6b8'], 'rgba(120,100,65,.28)', C, C / 2),
  step: (c) => slabs(c, ['#d3cec4', '#cdc7bc'], 'rgba(90,82,72,.3)', C, C / 2),
  paving: (c) => slabs(c, ['#dcd5c6', '#d6cebd', '#e0dacc'], 'rgba(120,108,88,.3)', C * 2, C),
  ballast(c) { flat(c, '#b7afa1'); speckle(c, ['rgba(90,82,70,.45)', 'rgba(230,225,212,.6)'], 220, 1.4); },
  rock(c) { flat(c, '#352d3e'); c.strokeStyle = 'rgba(255,255,255,.05)'; c.lineWidth = 1.2; c.beginPath(); for (let d = -T; d < T; d += C / 2) { c.moveTo(d, 0); c.lineTo(d + T, T); } c.stroke(); },
  roof(c) { flat(c, '#c49a86'); c.strokeStyle = 'rgba(110,60,45,.4)'; c.lineWidth = 0.8; const s = C / 2; c.beginPath(); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const px = (x + (y % 2) / 2) * s; c.moveTo(px, y * s); c.arc(px + s / 2, y * s, s / 2, Math.PI, 0, true); } c.stroke(); },
  void(c) { flat(c, '#beb7b4'); c.strokeStyle = 'rgba(70,60,80,.3)'; c.lineWidth = 1; c.beginPath(); for (let d = -T; d < T; d += C / 2) { c.moveTo(d, 0); c.lineTo(d + T, T); c.moveTo(d + T, 0); c.lineTo(d, T); } c.stroke(); },
  air(c) { flat(c, '#ebe6da'); c.strokeStyle = 'rgba(120,105,80,.1)'; c.lineWidth = 1; c.beginPath(); for (let d = -T; d < T; d += C / 2) { c.moveTo(d, 0); c.lineTo(d + T, T); } c.stroke(); },
};

/** Fill styles for one context: pave('wood'), pave('grass') … `cell` is the
 *  map's cell size in native pixels. */
export function paver(ctx, scale, cell = C) {
  const made = new Map();
  return (name) => {
    if (made.has(name)) return made.get(name);
    const tile = document.createElement('canvas');
    tile.width = tile.height = T * scale;
    const c = tile.getContext('2d');
    c.scale(scale, scale);
    (SURFACES[name] || SURFACES.wood)(c);
    const pattern = ctx.createPattern(tile, 'repeat');
    pattern.setTransform(new DOMMatrix().scale(cell / C / scale));
    made.set(name, pattern);
    return pattern;
  };
}
