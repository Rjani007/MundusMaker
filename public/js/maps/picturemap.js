// "Your own picture": a map the GM drew, bought or scanned. It has no
// generator; the app adds a grid, markers, labels, notes and links on top.
//
//   map.image      the picture everyone sees      /assets/<world>/<file>
//   map.gmImage    the GM's own version of it (secret doors, traps); only a
//                  render that asks for the GM's view ever draws this one
//   map.imageSize  [width, height] of the picture, so the map's shape is known
//                  before it has loaded

import { pictureOf } from './pictures.js';

const LONG = 1200; // the longer side, in map pixels
export const GRIDS = { none: 'No grid', square: 'Squares', hex: 'Hexes, flat top', hexp: 'Hexes, pointed top' };
export const GRID_INKS = { dark: 'Dark', light: 'Light', faint: 'Faint' };
const INK = { dark: 'rgba(30, 22, 16, .5)', light: 'rgba(255, 252, 240, .6)', faint: 'rgba(30, 22, 16, .22)' };

export function pictureSize(map) {
  const [w, h] = map?.imageSize || [], ratio = w > 0 && h > 0 ? Math.min(6, Math.max(1 / 6, w / h)) : 1.5;
  return ratio >= 1 ? [LONG, Math.round(LONG / ratio)] : [Math.round(LONG * ratio), LONG];
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** The grid in map pixels. `cell` is the width of a square, or a hex's radius. */
export function pictureModel(map) {
  const [W, H] = pictureSize(map), p = map.params || {}, type = Object.hasOwn(GRIDS, p.grid) ? p.grid : 'none';
  const across = clamp(Math.round(Number(p.across)) || 30, 2, 300), slide = (v) => clamp(Number(v) || 0, 0, 1);
  const cell = type === 'hex' ? W / (across * 1.5 + 0.5) : type === 'hexp' ? W / (Math.sqrt(3) * (across + 0.5)) : W / across;
  const x0 = slide(p.gridX) % 1 * cell, y0 = slide(p.gridY) % 1 * cell;
  const model = { plan: 'picture', W, H, type, across, cell, x0, y0 };
  // the whole squares, for a virtual tabletop
  if (type === 'square') Object.assign(model, { cols: Math.floor((W - x0) / cell + 1e-6), rows: Math.floor((H - y0) / cell + 1e-6) });
  return model;
}

function drawGrid(ctx, m) {
  const { W, H, cell, x0, y0 } = m;
  ctx.beginPath();
  if (m.type === 'square') {
    for (let x = x0; x <= W + 0.01; x += cell) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = y0; y <= H + 0.01; y += cell) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  } else {
    // three sides of every hex; its neighbours draw the other three
    const flat = m.type === 'hex', long = cell * 1.5, wide = cell * Math.sqrt(3), at = (cx, cy, k) => { const a = (k + (flat ? 0 : 0.5)) * Math.PI / 3; return [cx + Math.cos(a) * cell, cy + Math.sin(a) * cell]; };
    const [across, down] = flat ? [long, wide] : [wide, long];
    for (let c = -1; (c - 1) * across < W; c++) for (let r = -1; (r - 1) * down < H; r++) {
      const cx = x0 + cell + c * across + (!flat && Math.abs(r) % 2 ? wide / 2 : 0), cy = y0 + cell + r * down + (flat && Math.abs(c) % 2 ? wide / 2 : 0);
      for (let k = 0; k < 4; k++) { const [x, y] = at(cx, cy, k); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    }
  }
  ctx.stroke();
}

/** `opts.gm` must be exactly true for the GM's own version to be drawn. */
export function renderPictureBase(map, model, scale = 1, opts = {}) {
  const m = model || pictureModel(map), canvas = document.createElement('canvas');
  canvas.width = m.W * scale; canvas.height = m.H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#efe7d3';
  ctx.fillRect(0, 0, m.W, m.H);
  const gm = opts?.gm === true, img = (gm && pictureOf(map.gmImage)) || pictureOf(map.image);
  if (img) {
    const fit = Math.min(m.W / img.naturalWidth, m.H / img.naturalHeight), w = img.naturalWidth * fit, h = img.naturalHeight * fit;
    ctx.imageSmoothingQuality = 'high';
    // a rounded-off half pixel at the edge is not worth a visible seam
    if (Math.abs(w - m.W) < 2 && Math.abs(h - m.H) < 2) ctx.drawImage(img, 0, 0, m.W, m.H);
    else ctx.drawImage(img, (m.W - w) / 2, (m.H - h) / 2, w, h);
  } else if (gm) {
    ctx.fillStyle = '#8a7a5c'; ctx.font = 'italic 22px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(map.image || map.gmImage ? 'This picture is not here yet.' : 'Choose a picture for this map.', m.W / 2, m.H / 2);
  }
  if (m.type !== 'none') { ctx.strokeStyle = INK[map.params?.gridInk] || INK.dark; ctx.lineWidth = 1; drawGrid(ctx, m); }
  return canvas;
}
