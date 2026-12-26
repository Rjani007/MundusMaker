// Draws the countryside of region maps whose `params.land` is 'rich'
// (countryside.js), in the same hand as the 1.8 atlas: a soft wash, ink on
// top. Reads the finished model and changes nothing; small variation comes
// from hash(), never from a generator stream, so painting one wood does not
// redraw another.

import { clamp } from '../util.js';
import { hash } from './surfaces.js';
import { contour, smoothPath } from './atlasart.js';
import { HILLS, PEAKS, easeLine, reach } from './countryside.js';

const W = 960, H = 600, TAU = Math.PI * 2, INK = '#4a4231', HEX = 24;
const LOOKS = {
  green: { low: [193, 204, 150], wet: [166, 190, 131], dry: [216, 211, 164], hill: [199, 194, 149], high: [208, 200, 172], peak: [233, 229, 212], wood: [134, 160, 104], bog: [160, 182, 146],
    leaf: ['#91a96c', '#9db277', '#86a066'], pine: ['#6f8c66', '#78946b'], crop: ['#d9cf94', '#c4c98c', '#e2d7a4', '#b3bf83'], rock: ['#ebe5cf', '#a9a68f'], ink: '#4f5c3f' },
  harsh: { low: [186, 181, 142], wet: [164, 172, 130], dry: [202, 190, 152], hill: [178, 165, 132], high: [178, 168, 146], peak: [214, 208, 194], wood: [136, 142, 100], bog: [148, 156, 130],
    leaf: ['#98996a', '#a19c70', '#8c9266'], pine: ['#6e7f62', '#768566'], crop: ['#cbbd8b', '#b8b586', '#d2c597'], rock: ['#dcd3c0', '#968d7c'], ink: '#565239' },
  cold: { low: [226, 231, 223], wet: [210, 222, 214], dry: [234, 233, 222], hill: [214, 218, 212], high: [216, 219, 217], peak: [246, 247, 246], wood: [168, 188, 173], bog: [196, 211, 206],
    leaf: ['#9fb09c', '#aab8a4'], pine: ['#7d9a86', '#87a28e', '#739079'], crop: ['#dddcc4', '#d2d8c2', '#e6e3d0'], rock: ['#f6f6f2', '#a9b1b3'], ink: '#4d5f59' },
  arid: { low: [231, 210, 160], wet: [208, 201, 146], dry: [238, 217, 170], hill: [222, 194, 143], high: [214, 183, 136], peak: [232, 209, 172], wood: [186, 184, 122], bog: [184, 192, 144],
    leaf: ['#a3a668', '#adad72'], pine: ['#8f9a62', '#99a069'], crop: ['#d3c583', '#c0bd7c', '#e0cf92'], rock: ['#ecd3a4', '#bd9266'], ink: '#6d5a38' },
};
const mix = (a, b, t) => { const k = clamp(t, 0, 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// ---------- wash and water ----------

function soften(field, gw, gh, passes) {
  let out = field;
  for (let k = 0; k < passes; k++) {
    const next = new Float32Array(out.length);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const l = x ? -1 : 0, r = x < gw - 1 ? 1 : 0, u = y ? -gw : 0, d = y < gh - 1 ? gw : 0, i = y * gw + x;
      next[i] = (out[i] * 4 + (out[i + l] + out[i + r] + out[i + u] + out[i + d]) * 2 + out[i + u + l] + out[i + u + r] + out[i + d + l] + out[i + d + r]) / 16;
    }
    out = next;
  }
  return out;
}

function wash(ctx, m, look) {
  const { gw, gh, height, moisture, water } = m, bog = soften(Float32Array.from(m.marsh), gw, gh, 3), abroad = m.territory && reach(gw, gh, (i) => m.territory[i]), small = canvas(gw, gh), sc = small.getContext('2d'), img = sc.createImageData(gw, gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const i = y * gw + x, e = Math.max(0, height[i] - water), damp = moisture[i];
    let c = damp > 0.5 ? mix(look.low, look.wet, (damp - 0.5) * 2.4) : mix(look.low, look.dry, (0.5 - damp) * 2.4);
    c = mix(c, look.hill, (e - 0.05) / 0.11); c = mix(c, look.high, (e - 0.16) / 0.1); c = mix(c, look.peak, (e - 0.27) / 0.12);
    c = mix(c, look.bog, bog[i] * 0.7);
    c = mix(c, look.wood, clamp(m.woods[i], 0, 1) * 0.72);
    if (abroad) c = mix(c, [238, 232, 212], clamp((abroad[i] - 2) / 4, 0, 1) * 0.42);
    const a = height[Math.max(0, y - 1) * gw + Math.max(0, x - 1)], b = height[Math.min(gh - 1, y + 1) * gw + Math.min(gw - 1, x + 1)];
    const shade = clamp(1 + (Math.max(a, water) - Math.max(b, water)) * 3.6, 0.74, 1.12), j = i * 4;
    img.data[j] = c[0] * shade; img.data[j + 1] = c[1] * shade; img.data[j + 2] = c[2] * shade; img.data[j + 3] = 255;
  }
  sc.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, W, H);
}

/** Seas and lakes with crisp shores: the grid is far coarser than the page, so
 *  each pixel asks how deep the ground between four cells is. */
function drawWater(ctx, m, scale) {
  const { gw, gh, height, water, lakeField } = m, q = clamp(scale, 0.5, 2), w = Math.round(W * q), h = Math.round(H * q), cell = W / gw * q;
  const land = soften(Float32Array.from(height, (v) => (v >= water ? 1 : 0)), gw, gh, 9);
  const layer = canvas(w, h), lc = layer.getContext('2d'), img = lc.createImageData(w, h), d = img.data;
  const xs = Array.from({ length: w }, (_, x) => { const f = clamp((x + 0.5) / cell - 0.5, 0, gw - 1.001), k = Math.floor(f); return [k, f - k]; });
  let any = false;
  for (let y = 0; y < h; y++) {
    const f = clamp((y + 0.5) / cell - 0.5, 0, gh - 1.001), y0 = Math.floor(f), ty = f - y0, row = y0 * gw;
    for (let x = 0; x < w; x++) {
      const [x0, tx] = xs[x], a = row + x0, ha = height[a], hb = height[a + 1], hc = height[a + gw], hd = height[a + gw + 1];
      const lake = lakeField[a] || lakeField[a + 1] || lakeField[a + gw] || lakeField[a + gw + 1];
      if (!lake && ha >= water && hb >= water && hc >= water && hd >= water) continue;
      const lerp = (p, r, s, t) => (p + (r - p) * tx) * (1 - ty) + (s + (t - s) * tx) * ty;
      const sea = water - lerp(ha, hb, hc, hd), slope = Math.max(1e-4, Math.abs(ha - hd), Math.abs(hb - hc)) / cell;
      let cover = clamp(sea / slope + 0.5, 0, 1);
      if (lake) { const v = lerp(lakeField[a], lakeField[a + 1], lakeField[a + gw], lakeField[a + gw + 1]) - 0.42, s = Math.max(0.02, Math.abs(lakeField[a] - lakeField[a + gw + 1]), Math.abs(lakeField[a + 1] - lakeField[a + gw])) / cell; cover = Math.max(cover, clamp(v / s + 0.5, 0, 1)); }
      if (!cover) continue;
      any = true;
      const c = mix([196, 214, 205], [124, 163, 172], lake ? 0.35 : 1 - lerp(land[a], land[a + 1], land[a + gw], land[a + gw + 1]) * 2.2), j = (y * w + x) * 4;
      d[j] = c[0]; d[j + 1] = c[1]; d[j + 2] = c[2]; d[j + 3] = cover * 255;
    }
  }
  if (!any) return;
  lc.putImageData(img, 0, 0);
  ctx.drawImage(layer, 0, 0, W, H);
  const sx = W / gw, sy = H / gh;
  for (const [level, alpha] of [[0.3, 0.75], [0.16, 0.5], [0.06, 0.3]]) { ctx.strokeStyle = `rgba(240, 243, 226, ${alpha})`; ctx.lineWidth = 0.9; contour(ctx, land, gw, gh, level, sx, sy); }
  ctx.strokeStyle = '#5f6d5c'; ctx.lineWidth = 1.15; contour(ctx, height, gw, gh, water, sx, sy);
  if (m.lakes.length) { ctx.lineWidth = 0.85; contour(ctx, lakeField, gw, gh, 0.42, sx, sy, (x, y) => height[y * gw + x] >= water); }
}

const riverLines = (m) => m.rivers.map((line, k) => {
  const pts = line.map(([x, y]) => [(x + 0.5) * (W / m.gw), (y + 0.5) * (H / m.gh)]), flow = m.riverFlow?.[k] || [];
  return { pts, eased: easeLine(pts, 5), flow };
});
/** Rivers widen as they gather; a side stream meets the main one where the main one was drawn. */
function drawRivers(ctx, lines) {
  lines.forEach(({ pts, eased }, k) => {
    const end = pts[pts.length - 1];
    for (let j = 0; j < k; j++) { const at = lines[j].pts.findIndex((p) => p[0] === end[0] && p[1] === end[1]); if (at >= 0) { eased[eased.length - 1] = lines[j].eased[at]; break; } }
  });
  const wide = (flow, i) => clamp(0.55 + Math.sqrt(flow[i] || 150) / 21, 0.8, 4.6);
  for (const [extra, color] of [[1.9, 'rgba(238, 238, 212, 0.75)'], [0.7, '#5d8389'], [0, '#92b8bb']]) {
    ctx.strokeStyle = color;
    for (const { eased, flow } of lines) for (let i = 1; i < eased.length; i++) {
      const w = wide(flow, i);
      if (!extra && w < 1.5) continue; // a brook is a single line
      ctx.lineWidth = extra ? w + extra * Math.min(1, w / 2) : w - 0.45; ctx.beginPath(); ctx.moveTo(...eased[i - 1]); ctx.lineTo(...eased[i]); ctx.stroke();
    }
  }
}

// ---------- what grows and stands on the land ----------

function broadleaf(ctx, x, y, r, tone, look, foot) {
  if (foot) { ctx.strokeStyle = look.ink; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x, y + r * 0.6); ctx.lineTo(x, y + r * 1.55); ctx.stroke(); }
  ctx.fillStyle = tone; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(40, 58, 34, 0.16)'; ctx.beginPath(); ctx.arc(x, y, r, -0.35, Math.PI * 0.85); ctx.arc(x - r * 0.45, y - r * 0.4, r * 0.95, Math.PI * 0.62, -0.12, true); ctx.fill();
  ctx.strokeStyle = look.ink; ctx.globalAlpha = 0.72; ctx.lineWidth = 0.55; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
}
function conifer(ctx, x, y, r, tone, look, foot, snow) {
  if (foot) { ctx.strokeStyle = look.ink; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(x, y + r * 0.7); ctx.lineTo(x, y + r * 1.35); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(x, y - r * 1.75); ctx.lineTo(x + r * 0.52, y - r * 0.55); ctx.lineTo(x + r * 0.26, y - r * 0.55); ctx.lineTo(x + r * 0.86, y + r * 0.8); ctx.lineTo(x - r * 0.86, y + r * 0.8); ctx.lineTo(x - r * 0.26, y - r * 0.55); ctx.lineTo(x - r * 0.52, y - r * 0.55); ctx.closePath();
  ctx.fillStyle = tone; ctx.fill();
  ctx.fillStyle = 'rgba(34, 52, 40, 0.17)'; ctx.beginPath(); ctx.moveTo(x, y - r * 1.75); ctx.lineTo(x + r * 0.86, y + r * 0.8); ctx.lineTo(x + r * 0.1, y + r * 0.8); ctx.closePath(); ctx.fill();
  if (snow) { ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'; ctx.beginPath(); ctx.moveTo(x, y - r * 1.75); ctx.lineTo(x + r * 0.2, y - r * 1.05); ctx.lineTo(x - r * 0.42, y - r * 0.7); ctx.closePath(); ctx.fill(); }
  ctx.strokeStyle = look.ink; ctx.globalAlpha = 0.72; ctx.lineWidth = 0.55; ctx.beginPath(); ctx.moveTo(x - r * 0.86, y + r * 0.8); ctx.lineTo(x - r * 0.26, y - r * 0.55); ctx.lineTo(x - r * 0.52, y - r * 0.55); ctx.lineTo(x, y - r * 1.75); ctx.lineTo(x + r * 0.52, y - r * 0.55); ctx.lineTo(x + r * 0.26, y - r * 0.55); ctx.lineTo(x + r * 0.86, y + r * 0.8); ctx.stroke(); ctx.globalAlpha = 1;
}
function palm(ctx, x, y, r, tone, look) {
  ctx.strokeStyle = '#8a6f47'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(x, y + r * 1.3); ctx.quadraticCurveTo(x + r * 0.5, y, x, y - r * 0.7); ctx.stroke();
  ctx.strokeStyle = look.ink; ctx.lineWidth = 1; for (const a of [-2.9, -2.2, -1.2, -0.4, 0.1]) { ctx.beginPath(); ctx.moveTo(x, y - r * 0.7); ctx.quadraticCurveTo(x + Math.cos(a) * r * 0.8, y - r * 0.7 + Math.sin(a) * r * 0.9, x + Math.cos(a) * r * 1.4, y - r * 0.3 + Math.sin(a) * r * 0.5); ctx.stroke(); }
}

function peak(ctx, x, y, s, k, look, high, arid) {
  const top = y - s * (arid ? 0.95 : 1.12 + k * 0.3), lean = (k - 0.5) * s * 0.3, foot = y + s * 0.34, l = x - s, r = x + s * (0.95 + k * 0.12), ax = x + lean;
  const left = [[l, foot], [x - s * 0.66, y - s * 0.12], [x - s * 0.46, y - s * (0.34 + k * 0.1)], [ax - s * 0.1, top + s * 0.14]], right = [[ax + s * 0.13, top + s * 0.2], [x + s * 0.42, y - s * (0.36 - k * 0.14)], [x + s * 0.63, y - s * 0.1], [r, foot]];
  const spine = [[ax, top], [ax + s * 0.1, y - s * 0.62], [ax - s * 0.02, y - s * 0.3], [ax + s * 0.16, y + s * 0.02], [x + s * 0.08, foot]];
  const path = (pts, first = true) => pts.forEach(([a, b], i) => (i || !first ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
  ctx.beginPath(); path(left); ctx.lineTo(ax, top); path(right, false); ctx.quadraticCurveTo(x, foot + s * 0.1, l, foot); ctx.fillStyle = look.rock[0]; ctx.fill();
  ctx.beginPath(); path(spine); ctx.lineTo(r, foot); path([...right].reverse(), false); ctx.closePath(); ctx.fillStyle = look.rock[1]; ctx.fill();
  if (high && !arid) { ctx.fillStyle = '#fbfaf4'; ctx.beginPath(); ctx.moveTo(ax, top); ctx.lineTo(ax - s * 0.33, y - s * 0.62); ctx.lineTo(ax - s * 0.13, y - s * 0.72); ctx.lineTo(ax + s * 0.02, y - s * 0.52); ctx.lineTo(ax + s * 0.17, y - s * 0.7); ctx.lineTo(ax + s * 0.3, y - s * 0.6); ctx.closePath(); ctx.fill(); }
  ctx.strokeStyle = 'rgba(74, 70, 58, 0.5)'; ctx.lineWidth = 0.5; ctx.beginPath(); path(spine);
  for (let i = 1; i < 4; i++) { ctx.moveTo(ax + s * 0.12 * i, top + s * 0.3 * i); ctx.lineTo(ax + s * (0.2 + 0.17 * i), y + s * 0.26 - s * 0.07 * (3 - i)); }
  ctx.moveTo(x - s * 0.46, y - s * 0.26); ctx.lineTo(x - s * 0.3, y + s * 0.16); ctx.stroke();
  ctx.strokeStyle = '#5b5647'; ctx.lineWidth = 0.8; ctx.beginPath(); path(left); ctx.lineTo(ax, top); path(right, false); ctx.stroke();
}
function mesa(ctx, x, y, s, k, look) {
  const h = s * (0.62 + k * 0.25), a = s * (0.52 + k * 0.12);
  ctx.beginPath(); ctx.moveTo(x - s, y + s * 0.3); ctx.lineTo(x - a, y - h * 0.86); ctx.lineTo(x - a * 0.2, y - h); ctx.lineTo(x + a * 0.9, y - h * 0.9); ctx.lineTo(x + s, y + s * 0.3); ctx.closePath(); ctx.fillStyle = look.rock[0]; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + a * 0.25, y - h * 0.95); ctx.lineTo(x + a * 0.9, y - h * 0.9); ctx.lineTo(x + s, y + s * 0.3); ctx.lineTo(x + s * 0.3, y + s * 0.3); ctx.closePath(); ctx.fillStyle = look.rock[1]; ctx.globalAlpha = 0.8; ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(122, 88, 52, 0.55)'; ctx.lineWidth = 0.5; ctx.beginPath(); for (const t of [0.3, 0.55, 0.8]) { const w = a + (s - a) * t; ctx.moveTo(x - w, y - h * 0.86 + (h * 0.86 + s * 0.3) * t); ctx.lineTo(x + w, y - h * 0.9 + (h * 0.9 + s * 0.3) * t); } ctx.stroke();
  ctx.strokeStyle = '#7d6240'; ctx.lineWidth = 0.75; ctx.beginPath(); ctx.moveTo(x - s, y + s * 0.3); ctx.lineTo(x - a, y - h * 0.86); ctx.lineTo(x - a * 0.2, y - h); ctx.lineTo(x + a * 0.9, y - h * 0.9); ctx.lineTo(x + s, y + s * 0.3); ctx.stroke();
}
function hill(ctx, x, y, s, k, look) {
  const h = s * (0.62 + k * 0.22);
  ctx.beginPath(); ctx.moveTo(x - s, y + s * 0.22); ctx.bezierCurveTo(x - s * 0.55, y - h, x + s * 0.35, y - h * 1.12, x + s, y + s * 0.22); ctx.fillStyle = 'rgba(246, 240, 214, 0.36)'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + s * 0.12, y - h * 0.72); ctx.quadraticCurveTo(x + s * 0.72, y - h * 0.4, x + s, y + s * 0.22); ctx.lineTo(x + s * 0.35, y + s * 0.2); ctx.closePath(); ctx.fillStyle = 'rgba(92, 88, 56, 0.17)'; ctx.fill();
  ctx.strokeStyle = look.ink; ctx.globalAlpha = 0.66; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x - s, y + s * 0.22); ctx.bezierCurveTo(x - s * 0.55, y - h, x + s * 0.35, y - h * 1.12, x + s, y + s * 0.22); ctx.stroke();
  ctx.lineWidth = 0.45; ctx.beginPath(); for (let i = 1; i < 4; i++) { ctx.moveTo(x + s * (0.2 + i * 0.16), y - h * (0.62 - i * 0.12)); ctx.lineTo(x + s * (0.3 + i * 0.17), y - h * (0.62 - i * 0.12) + s * 0.24); } ctx.stroke(); ctx.globalAlpha = 1;
}
function reeds(ctx, x, y, k) {
  ctx.strokeStyle = 'rgba(86, 122, 124, 0.62)'; ctx.lineWidth = 0.75; ctx.beginPath(); ctx.moveTo(x - 5 - k * 2, y + 1.6); ctx.lineTo(x + 5, y + 1.6); ctx.moveTo(x - 2, y + 3.6); ctx.lineTo(x + 6 + k * 2, y + 3.6); ctx.stroke();
  ctx.strokeStyle = 'rgba(78, 98, 62, 0.8)'; ctx.lineWidth = 0.7; ctx.beginPath(); for (const [dx, tip] of [[-2, -3.4], [0, -4.8], [2, -3.6]]) { ctx.moveTo(x + dx * 0.6, y + 1.2); ctx.lineTo(x + dx * 1.3, y + tip); } ctx.stroke();
}

/** Everything that stands up, drawn from the back of the map to the front. */
function drawGrowth(ctx, m, look, taken) {
  const { gw, gh, height, water, climate } = m, sx = W / gw, sy = H / gh, things = [], arid = climate === 'arid', cold = climate === 'cold';
  const at = (field, x, y) => {
    const u = clamp(x / sx - 0.5, 0, gw - 1.001), v = clamp(y / sy - 0.5, 0, gh - 1.001), i = Math.floor(v) * gw + Math.floor(u), a = u % 1, b = v % 1;
    return (field[i] * (1 - a) + field[i + 1] * a) * (1 - b) + (field[i + gw] * (1 - a) + field[i + gw + 1] * a) * b;
  };
  const cell = (x, y) => clamp(Math.floor(y / sy), 0, gh - 1) * gw + clamp(Math.floor(x / sx), 0, gw - 1), wet = (x, y) => { const i = cell(x, y); return height[i] < water || m.lakeField[i] > 0.42; };
  const lofty = soften(Float32Array.from(height, (h) => h - water), gw, gh, 2);
  // peaks: the tallest first, and no peak hides another
  let peaks = [];
  for (let b = 0; b * 9 < H; b++) for (let a = 0; a * 13 < W; a++) {
    const x = (a + 0.15 + hash(a, b, 1) * 0.7) * 13, y = (b + 0.15 + hash(a, b, 2) * 0.7) * 9, e = at(lofty, x, y), k = hash(a, b, 3);
    if (e < PEAKS - 0.03 + k * 0.03 || wet(x, y)) continue;
    const s = Math.min(21, 7.5 + (e - 0.19) * 62) * (0.84 + k * 0.32);
    if (taken(x, y, s * 0.5)) continue;
    peaks.push({ x, y, s, k, e });
  }
  const kept = [];
  for (const p of peaks.sort((p, q) => q.s - p.s)) if (kept.every((q) => Math.abs(q.x - p.x) > (q.s + p.s) * 0.56 || Math.abs(q.y - p.y) > (q.s + p.s) * 0.33)) kept.push(p);
  for (const p of kept) things.push([p.y + p.s * 0.34, () => peak(ctx, p.x, p.y, p.s, p.k, look, p.e > (cold ? 0.22 : 0.31), arid)]);
  for (let b = 0; b * 14 < H; b++) for (let a = 0; a * 22 < W; a++) {
    const x = (a + (b % 2) * 0.5 + 0.2 + hash(a, b, 11) * 0.6) * 22, y = (b + 0.2 + hash(a, b, 12) * 0.6) * 14, e = at(lofty, x, y), k = hash(a, b, 13), woods = at(m.woods, x, y);
    if (e < HILLS - 0.012 + k * 0.02 || e > PEAKS + 0.02 || wet(x, y) || hash(a, b, 14) > (arid ? 0.42 : 0.62) - clamp(woods, 0, 1) * 0.5) continue;
    const s = 5.4 + (e - HILLS) * 40 + k * k * 6.5;
    if (taken(x, y, s * 0.7) || kept.some((p) => Math.abs(p.x - x) < p.s * 0.7 + s * 0.7 && Math.abs(p.y - y) < p.s * 0.5 + 2)) continue;
    things.push([y + s * 0.22, () => (arid ? mesa : hill)(ctx, x, y, s, k, look)]);
  }
  for (let b = 0; b * 5.4 < H; b++) for (let a = 0; a * 7.2 < W; a++) {
    const x = (a + (b % 2) * 0.5 + 0.16 + hash(a, b, 21) * 0.68) * 7.2, y = (b + 0.16 + hash(a, b, 22) * 0.68) * 5.4, d = at(m.woods, x, y), k = hash(a, b, 23);
    if (d < 0.12 + k * 0.75 || wet(x, y) || taken(x, y, 1)) continue;
    const e = at(lofty, x, y), foot = at(m.woods, x, y + 7) < 0.55 || wet(x, y + 6), r = 3.1 + k * 1.3;
    if (kept.some((p) => Math.abs(p.x - x) < p.s * 0.72 && y > p.y - p.s * 0.75 && y < p.y + p.s * 0.1)) continue;
    const pine = cold ? k < 0.86 : hash(a, b, 24) < clamp((e - 0.07) * 9, 0.04, 0.95), tones = pine ? look.pine : look.leaf, tone = tones[Math.floor(hash(a, b, 25) * tones.length)];
    things.push([y + r, () => (arid && !pine ? palm(ctx, x, y, r, tone, look) : pine ? conifer(ctx, x, y, r, tone, look, foot, cold && k > 0.3) : broadleaf(ctx, x, y, r, tone, look, foot))]);
  }
  for (let b = 0; b * 9 < H; b++) for (let a = 0; a * 15 < W; a++) {
    const x = (a + (b % 2) * 0.5 + hash(a, b, 31) * 0.6) * 15, y = (b + hash(a, b, 32) * 0.7) * 9, i = cell(x, y), k = hash(a, b, 33);
    if (wet(x, y) || taken(x, y, 4)) continue;
    if (m.marsh[i]) { if (k < 0.8) things.push([y, () => reeds(ctx, x, y, k)]); continue; }
    const e = at(lofty, x, y);
    if (e < 0.012 || e > 0.16 || at(m.woods, x, y) > 0.15) continue;
    if (arid) { if (e < HILLS && k < 0.34) things.push([y, () => { ctx.strokeStyle = 'rgba(160, 122, 70, 0.5)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x - 7, y + 2); ctx.quadraticCurveTo(x - 1, y - 3.4, x + 3, y - 0.4); ctx.quadraticCurveTo(x + 5, y + 1.4, x + 8, y + 1.6); ctx.stroke(); }]); }
    else if (k < (climate === 'harsh' ? 0.4 : 0.13)) things.push([y, () => { ctx.strokeStyle = climate === 'harsh' ? (k < 0.16 ? 'rgba(130, 88, 104, 0.6)' : 'rgba(102, 98, 58, 0.6)') : cold ? 'rgba(120, 138, 128, 0.5)' : 'rgba(106, 122, 72, 0.55)'; ctx.lineWidth = 0.65; ctx.beginPath(); for (const dx of [-1.8, 0, 1.8]) { ctx.moveTo(x + dx * 0.5, y + 1); ctx.lineTo(x + dx, y - 2.6 + Math.abs(dx) * 0.5); } ctx.stroke(); }]);
  }
  things.sort((p, q) => p[0] - q[0]);
  ctx.save(); ctx.beginPath(); ctx.rect(11, 11, W - 22, H - 22); ctx.clip(); // nothing stands on the frame
  for (const [, draw] of things) draw();
  ctx.restore();
}

/** Plowed land round a town, in blocks that share a direction. */
function drawFields(ctx, m, look, taken) {
  const { gw, gh, height, water } = m, dry = (x, y) => { const i = clamp(Math.floor(y / 4), 0, gh - 1) * gw + clamp(Math.floor(x / 4), 0, gw - 1); return height[i] >= water + 0.004 && m.lakeField[i] < 0.2 && height[i] < water + 0.12 && m.woods[i] < 0.45 && !m.marsh[i]; };
  for (const [n, t] of m.settlements.entries()) {
    const turn = (hash(n, t.x, 41) - 0.5) * 0.9, c = Math.cos(turn), s = Math.sin(turn), far = 36 + (t.size || 1) * 12;
    for (let b = -9; b <= 9; b++) for (let a = -7; a <= 7; a++) {
      const u = a * 12.4 + (b % 2) * 5, v = b * 8.1, d = Math.hypot(u, v), k = hash(a + n * 17, b, 42), x = t.x + u * c - v * s, y = t.y + u * s + v * c;
      if (d < 13 + (t.size || 1) * 3 || d > far || hash(a, b + n * 13, 43) > (m.climate === 'arid' ? 0.6 : 1.25) - d / far) continue;
      const w = 5.9, h = 3.8, corners = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([p, q]) => [x + p * c - q * s, y + p * s + q * c]);
      if (corners.some(([p, q]) => !dry(p, q) || p < 14 || p > W - 14 || q < 14 || q > H - 14) || taken(x, y, 5)) continue;
      ctx.globalAlpha = 0.86; ctx.fillStyle = look.crop[Math.floor(k * look.crop.length)]; ctx.beginPath(); corners.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 0.5; ctx.strokeStyle = '#8c8455'; ctx.lineWidth = 0.4; ctx.stroke(); ctx.beginPath();
      if (k > 0.35) for (const q of [-1.9, 0, 1.9]) { ctx.moveTo(x - w * c - q * s, y - w * s + q * c); ctx.lineTo(x + w * c - q * s, y + w * s + q * c); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
}

// ---------- roads, towns, landmarks ----------

function drawWays(ctx, m, params) {
  const modern = params.era === 'modern';
  if (params.roads !== false) {
    const lines = [...m.roads.map((line, k) => [line, m.roadRank?.[k] ?? 2]), ...m.exits.map((line, k) => [line, m.exitRank?.[k] ?? 2])];
    ctx.strokeStyle = 'rgba(244, 237, 210, 0.85)'; ctx.lineWidth = 3.8; for (const [line] of lines) smoothPath(ctx, line);
    for (const [line, rank] of lines) {
      if (modern && rank > 1) { ctx.strokeStyle = '#7b5f45'; ctx.lineWidth = 3; smoothPath(ctx, line); ctx.strokeStyle = '#f3e3b6'; ctx.lineWidth = 1.6; smoothPath(ctx, line); continue; }
      ctx.strokeStyle = '#84694a'; ctx.lineWidth = rank > 1 ? 1.5 : 1.15; ctx.setLineDash(rank > 1 ? [] : [4.5, 3]); smoothPath(ctx, line); ctx.setLineDash([]);
    }
    for (const b of m.bridges) { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.turn); ctx.fillStyle = '#e6d6ac'; ctx.fillRect(-4.5, -2.1, 9, 4.2); ctx.strokeStyle = '#5d4d38'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(-5.5, -2.8); ctx.lineTo(-4, -2.1); ctx.lineTo(4, -2.1); ctx.lineTo(5.5, -2.8); ctx.moveTo(-5.5, 2.8); ctx.lineTo(-4, 2.1); ctx.lineTo(4, 2.1); ctx.lineTo(5.5, 2.8); ctx.stroke(); ctx.restore(); }
    const wet = (x, y) => m.height[clamp(Math.floor(y / 4), 0, m.gh - 1) * m.gw + clamp(Math.floor(x / 4), 0, m.gw - 1)] < m.water;
    ctx.fillStyle = '#44707a';
    for (const [[ax, ay], [bx, by]] of m.ferries) { const d = Math.hypot(bx - ax, by - ay); for (let k = 6; k < d; k += 6.5) { const x = ax + (bx - ax) * k / d, y = ay + (by - ay) * k / d; if (wet(x, y)) { ctx.beginPath(); ctx.arc(x, y, 1.05, 0, TAU); ctx.fill(); } } }
  }
  for (const line of m.rails || []) {
    ctx.strokeStyle = 'rgba(244, 237, 210, 0.8)'; ctx.lineWidth = 4; smoothPath(ctx, line); ctx.strokeStyle = '#3f3b36'; ctx.lineWidth = 1.1; smoothPath(ctx, line);
    ctx.lineWidth = 0.9; ctx.beginPath(); let left = 3;
    for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i], d = Math.hypot(bx - ax, by - ay) || 1, u = (bx - ax) / d, v = (by - ay) / d; let k = left; for (; k < d; k += 6) { ctx.moveTo(ax + u * k - v * 2.4, ay + v * k + u * 2.4); ctx.lineTo(ax + u * k + v * 2.4, ay + v * k - u * 2.4); } left = k - d; }
    ctx.stroke();
  }
}

function house(ctx, x, y, w, k, modern) {
  const h = w * 0.62, tall = modern && k > 0.72 ? w * 0.5 : 0;
  ctx.fillStyle = '#efe2c2'; ctx.fillRect(x - w / 2, y - h - tall, w, h + tall); ctx.strokeStyle = INK; ctx.lineWidth = 0.55; ctx.strokeRect(x - w / 2, y - h - tall, w, h + tall);
  ctx.fillStyle = ['#a8674b', '#96604a', '#b17a55', '#8c6a56'][Math.floor(k * 4)]; ctx.beginPath();
  if (tall) ctx.rect(x - w * 0.56, y - h - tall - 1.4, w * 1.12, 1.6); else { ctx.moveTo(x - w * 0.62, y - h); ctx.lineTo(x - w * 0.22, y - h - w * 0.5); ctx.lineTo(x + w * 0.3, y - h - w * 0.5); ctx.lineTo(x + w * 0.62, y - h); ctx.closePath(); }
  ctx.fill(); ctx.stroke();
}
function steeple(ctx, x, y, s) {
  ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.fillStyle = '#ece0c4'; ctx.fillRect(x - s * 0.3, y - s * 1.3, s * 0.6, s * 1.3); ctx.strokeRect(x - s * 0.3, y - s * 1.3, s * 0.6, s * 1.3);
  ctx.fillStyle = '#7f7264'; ctx.beginPath(); ctx.moveTo(x - s * 0.42, y - s * 1.3); ctx.lineTo(x, y - s * 2.5); ctx.lineTo(x + s * 0.42, y - s * 1.3); ctx.closePath(); ctx.fill(); ctx.stroke();
}
const LANES = [[-7, -4], [5, -5], [-1, -7], [-10, 1], [9, 0], [-4, 1], [3, 2], [-7, 6], [7, 6], [0, 7], [-13, -2], [13, 4], [-12, 8], [12, -6]];
function town(ctx, t, n, modern) {
  const size = t.seat ? 3 : clamp(Math.round(t.size || 1), 1, 3), count = [0, 4, 8, 13][size], spread = [0, 0.82, 0.92, 1][size];
  ctx.save(); ctx.translate(t.x, t.y);
  if (size === 3 && !modern) { // a walled town: the far wall, the houses, the near wall
    ctx.fillStyle = 'rgba(214, 199, 164, 0.9)'; ctx.beginPath(); ctx.ellipse(0, 0, 18, 12.5, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = '#6d6252'; ctx.lineWidth = 1.7; ctx.stroke();
  }
  const spots = LANES.slice(0, count).map(([x, y], i) => [x * spread + (hash(n, i, 51) - 0.5) * 2, y * spread + (hash(n, i, 52) - 0.5) * 1.6 + 2, hash(n, i, 53)]).sort((a, b) => a[1] - b[1]);
  let church = size > 1;
  for (const [x, y, k] of spots) { if (church && y > 0) { steeple(ctx, 1, 3, size === 3 ? 4.6 : 4); church = false; } house(ctx, x, y, 4.7 + k * 1.3, k, modern); }
  if (size === 3) {
    if (!modern) for (const a of [0.12, 0.38, 0.62, 0.88]) { const x = Math.cos(a * TAU / 2) * 18, y = Math.sin(a * TAU / 2) * 12.5; ctx.fillStyle = '#d9ccac'; ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.fillRect(x - 1.7, y - 4.6, 3.4, 5.4); ctx.strokeRect(x - 1.7, y - 4.6, 3.4, 5.4); }
    if (t.seat) { ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(1, -8.2); ctx.lineTo(1, -19); ctx.stroke(); ctx.fillStyle = '#b5503c'; ctx.beginPath(); ctx.moveTo(1, -19); ctx.lineTo(9, -17.2); ctx.lineTo(1, -14.6); ctx.closePath(); ctx.fill(); ctx.lineWidth = 0.5; ctx.stroke(); }
  }
  ctx.restore();
}

/** One small drawing per kind of landmark, about 18 px wide, foot at (0, 5). */
const MARKS = {
  ruin(g) { g.box(-7, -3, 3, 8); g.box(-2.6, 1, 3, 4); g.box(3, -6, 3, 11); g.line([-9, 5], [9, 5]); g.line([3, -6], [4.2, -7.6], [6, -5]); },
  tower(g) { g.box(-3, -8, 6, 13); g.box(-4, -10.4, 8, 2.6); g.dot(0, -3, 0.9); },
  shrine(g) { g.line([-5, 5], [-5, -2]); g.line([5, 5], [5, -2]); g.shape([-7, -2], [0, -8], [7, -2]); g.dot(0, 2, 1.7); g.line([-7, 5], [7, 5]); },
  cave(g) { g.shape([-9, 5], [-6.5, -2], [-2, -7], [3, -6], [7, -1], [9, 5]); g.dark([-4, 5], [-3, 0], [0, -2], [3, 0], [4, 5]); },
  mine(g) { g.shape([-9, 5], [-6, -3], [0, -7], [6, -3], [9, 5]); g.dark([-3.4, 5], [-3.4, -1], [3.4, -1], [3.4, 5]); g.line([-4.6, -1.4], [4.6, -1.4]); g.line([-6, -10], [1, -4]); g.line([6, -10], [-1, -4]); },
  stones(g) { for (const [x, y, h] of [[-8, 1, 6], [-4, -3, 5], [1, -4, 5.4], [6, -2, 5.6], [8, 3, 6.6], [2, 5, 7], [-4, 5, 6.8]]) g.box(x - 1.3, y - h, 2.6, h); },
  barrow(g) { g.mound(0, 5, 9, 8); g.dark([-2, 5], [-2, 0.6], [2, 0.6], [2, 5]); g.line([-3, 0.4], [3, 0.4]); },
  fort(g) { g.box(-8, -2, 16, 7); for (const x of [-8.6, 5.6]) { g.box(x, -6, 3, 11); g.box(x - 0.6, -7.8, 4.2, 2); } g.dark([-1.7, 5], [-1.7, 1], [0, -0.6], [1.7, 1], [1.7, 5]); },
  abbey(g) { g.box(-8, -1, 11, 6); g.roof([-9, -1], [-6, -5], [1.4, -5], [4, -1]); g.box(3, -5, 5, 10); g.roof([2, -5], [5.5, -12], [9, -5]); },
  inn(g) { g.box(-6.5, -2, 13, 7); g.roof([-8, -2], [-4.6, -7], [4.6, -7], [8, -2]); g.box(3, -9, 2, 3.4); g.dark([-1.4, 5], [-1.4, 1], [1.4, 1], [1.4, 5]); g.line([8.4, 5], [8.4, -3], [11.4, -3]); g.box(9.2, -3, 2.4, 2.4); },
  tree(g) { g.line([-0.4, 5], [0.2, -1]); g.line([0, 1], [3, -3]); g.leaf(-3.4, -4, 4.4); g.leaf(3.6, -4.4, 4.2); g.leaf(0, -7.6, 4.6); },
  lighthouse(g) { g.shape([-3.4, 5], [-1.9, -7], [1.9, -7], [3.4, 5]); g.box(-2.6, -9.8, 5.2, 2.8); g.roof([-3, -9.8], [0, -12.6], [3, -9.8]); g.line([-4.6, -8.6], [-9.6, -10.6]); g.line([4.6, -8.6], [9.6, -10.6]); g.line([-4.8, -7.8], [-10, -7.4]); g.line([4.8, -7.8], [10, -7.4]); },
  graves(g) { for (const [x, y] of [[-6.6, 0], [0, -2], [6.6, 0], [-3.6, 5], [3.6, 5]]) { g.shape([x - 2, y], [x - 2, y - 4], [x, y - 5.8], [x + 2, y - 4], [x + 2, y]); } },
  farm(g) { g.box(-8, -1, 8.4, 6); g.roof([-9, -1], [-6.6, -5.6], [-1.2, -5.6], [1.4, -1]); g.box(3, -6, 4.6, 11); g.roof([2.6, -6], [5.3, -9], [8, -6]); g.line([-10, 5], [10, 5]); },
  mill(g) { g.box(-5, -4, 9, 9); g.roof([-6.2, -4], [-0.5, -9], [5.2, -4]); g.ring(6, 1.6, 3.9); g.line([6, -2.3], [6, 5.5]); g.line([2.1, 1.6], [9.9, 1.6]); },
  church(g) { g.box(-7.6, -1, 9.6, 6); g.roof([-8.6, -1], [-6, -5], [1, -5], [3, -1]); g.box(2, -4, 4, 9); g.roof([1.4, -4], [4, -11], [6.6, -4]); g.line([4, -11], [4, -13.6]); g.line([2.8, -12.6], [5.2, -12.6]); },
  manor(g) { g.box(-9, -2, 18, 7); g.roof([-10, -2], [-7.4, -6.4], [7.4, -6.4], [10, -2]); g.box(-2.6, -5, 5.2, 10); g.roof([-3.6, -5], [0, -9.6], [3.6, -5]); g.box(-7, -9.4, 1.8, 3.4); g.box(5.2, -9.4, 1.8, 3.4); },
  asylum(g) { g.box(-10, -3, 20, 8); g.box(-3, -7, 6, 12); g.roof([-4, -7], [0, -11.4], [4, -7]); for (const x of [-8.2, -5.4, 4.2, 7]) g.dark([x, 1.6], [x, -0.6], [x + 1.3, -0.6], [x + 1.3, 1.6]); },
  quarry(g) { g.shape([-9, 5], [-9, -4], [-4.6, -4], [-4.6, -0.6], [0.6, -0.6], [0.6, 2], [5, 2], [5, 5]); g.line([2.4, 2], [2.4, -9], [9, -6]); g.line([8.6, -6.2], [8.6, -1]); },
  cabin(g) { g.box(-5.4, -1, 10.8, 6); g.roof([-7, -1], [-0.6, -6.6], [7, -1]); g.box(2.8, -8, 1.8, 3.6); g.dark([-1.3, 5], [-1.3, 1.4], [1.3, 1.4], [1.3, 5]); },
  camp(g) { g.shape([-9, 5], [-4.6, -4.6], [-0.2, 5]); g.dark([-6, 5], [-4.6, 0.6], [-3.2, 5]); for (const [x, y] of [[4, 3.4], [7.4, 3.4], [5.7, 0.2]]) g.ring(x, y, 1.8); },
  station(g) { g.box(-7, -1, 14, 5); g.roof([-9, -1], [-6.4, -4.6], [6.4, -4.6], [9, -1]); g.line([-10, 5.2], [10, 5.2]); for (let x = -9; x < 10; x += 3) g.line([x, 4], [x, 6.6]); g.box(-1.6, -8, 3.2, 3.4); },
};
function pen(ctx) {
  const trace = (pts, close) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (close) ctx.closePath(); };
  const fill = (color) => { ctx.fillStyle = color; ctx.fill(); ctx.stroke(); };
  return {
    box(x, y, w, h) { ctx.beginPath(); ctx.rect(x, y, w, h); fill('#eee1c2'); }, shape(...pts) { trace(pts, true); fill('#ded3b4'); }, roof(...pts) { trace(pts, true); fill('#a56d50'); }, dark(...pts) { trace(pts, true); fill('#40372b'); },
    line(...pts) { trace(pts); ctx.stroke(); }, dot(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); fill(INK); }, ring(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); fill('#dcc9a0'); },
    leaf(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); fill('#93a66d'); }, mound(x, y, w, h) { ctx.beginPath(); ctx.moveTo(x - w, y); ctx.bezierCurveTo(x - w * 0.6, y - h * 1.25, x + w * 0.6, y - h * 1.25, x + w, y); ctx.closePath(); fill('#c3c08d'); },
  };
}
export function drawLandmarkMark(ctx, kind, x, y, k = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(246, 238, 212, 0.72)'; ctx.beginPath(); ctx.ellipse(0, 0.5, 12.5, 9.5, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 0.95; (MARKS[kind] || MARKS.ruin)(pen(ctx)); ctx.restore();
}

// ---------- hexes and lettering ----------

/** Flat-topped hexes, 48 px across: the same ones GM notes hang on (mapkeys.js). */
function drawHexes(ctx, numbers) {
  const row = Math.sqrt(3) * HEX; ctx.save(); ctx.strokeStyle = 'rgba(66, 56, 38, 0.3)'; ctx.lineWidth = 0.8; ctx.beginPath();
  for (let c = 0; c * HEX * 1.5 < W + HEX; c++) for (let r = 0; r * row < H + row; r++) {
    const x = c * HEX * 1.5, y = r * row + (c % 2) * row / 2;
    for (let k = 0; k < 4; k++) { const a = Math.PI / 3 * k; k ? ctx.lineTo(x + Math.cos(a) * HEX, y + Math.sin(a) * HEX) : ctx.moveTo(x + HEX, y); } // three sides: its neighbours draw the rest
  }
  ctx.stroke();
  if (numbers) {
    ctx.font = '7px "Segoe UI", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(247, 241, 220, 0.6)'; ctx.fillStyle = 'rgba(66, 54, 36, 0.78)';
    for (let c = 0; c * HEX * 1.5 < W; c++) for (let r = 0; r * row < H + row; r++) { const x = c * HEX * 1.5, y = r * row + (c % 2) * row / 2 - row / 2 + 6; if (x < 16 || x > W - 16 || y < 15 || y > H - 13) continue; const text = String(c).padStart(2, '0') + String(r).padStart(2, '0'); ctx.strokeText(text, x, y); ctx.fillText(text, x, y); }
  }
  ctx.restore();
}

/** Names, the most important first; each takes the first spot that is free. */
function letter(ctx, items, busy, wet) {
  ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
  for (const it of [...items].sort((a, b) => b.rank - a.rank)) {
    const text = String(it.text || ''), gap = it.gap || 0;
    if (!text) continue;
    let size = it.size, wide;
    const measure = () => { ctx.font = `${it.style || ''} ${size}px Georgia, "Times New Roman", serif`; return [...text].reduce((n, c) => n + ctx.measureText(c).width + gap, -gap); };
    for (wide = measure(); wide > W * 0.42 && size > 9; wide = measure()) size -= 1;
    const turn = it.turn || 0, bw = Math.abs(Math.cos(turn)) * wide + Math.abs(Math.sin(turn)) * size + 6, bh = Math.abs(Math.sin(turn)) * wide + Math.abs(Math.cos(turn)) * size + 4;
    let best = null;
    it.spots(wide, size).forEach(([dx, dy], k) => {
      const x = clamp(it.x + dx, bw / 2 + 14, W - bw / 2 - 14), y = clamp(it.y + dy, bh / 2 + 14, H - bh / 2 - 14), box = [x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2];
      if (busy.some((b) => box[0] < b[2] + 2 && box[2] + 2 > b[0] && box[1] < b[3] + 1 && box[3] + 1 > b[1])) return;
      let cost = k * 0.12;
      if (it.dry) for (let q = 0; q < 5; q++) cost += wet(x + (q / 4 - 0.5) * wide, y) ? 0.24 : 0;
      if (!best || cost < best.cost) best = { cost, x, y, box };
    });
    if (!best) continue;
    busy.push(best.box);
    ctx.save(); ctx.translate(best.x, best.y); ctx.rotate(turn); ctx.strokeStyle = it.halo; ctx.fillStyle = it.ink;
    for (const [pass, width, alpha] of [['strokeText', (it.edge || 3) + 3, 0.4], ['strokeText', it.edge || 3, 1], ['fillText', 0, 1]]) {
      ctx.lineWidth = width; ctx.globalAlpha = alpha;
      let at = -wide / 2; for (const c of [...text]) { ctx[pass](c, at, 0); at += ctx.measureText(c).width + gap; }
    }
    ctx.restore();
  }
  ctx.restore();
}

export function renderCountry(map, m, scale = 1) {
  const params = { ...m.params, ...map.params }, look = LOOKS[m.climate] || LOOKS.green, out = canvas(W * scale, H * scale), ctx = out.getContext('2d');
  ctx.scale(scale, scale); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  wash(ctx, m, look);
  // where nothing may stand: along rivers and ways, under towns and landmarks
  const mask = new Uint8Array(480 * 300), stamp = (x, y, r) => { for (let b = Math.max(0, Math.floor((y - r) / 2)); b <= Math.min(299, (y + r) / 2); b++) for (let a = Math.max(0, Math.floor((x - r) / 2)); a <= Math.min(479, (x + r) / 2); a++) if (Math.hypot(a * 2 + 1 - x, b * 2 + 1 - y) <= r) mask[b * 480 + a] = 1; };
  const rivers = riverLines(m), roads = params.roads === false ? [] : [...m.roads, ...m.exits];
  for (const { eased, flow } of rivers) eased.forEach(([x, y], i) => stamp(x, y, 2.6 + Math.sqrt(flow[i] || 150) / 26));
  for (const line of [...roads, ...(m.rails || [])]) for (let i = 1; i < line.length; i++) { const [ax, ay] = line[i - 1], [bx, by] = line[i]; stamp(ax, ay, 4.4); stamp((ax + bx) / 2, (ay + by) / 2, 4.4); }
  for (const t of m.settlements) stamp(t.x, t.y, 13 + (t.seat ? 3 : t.size || 1) * 3);
  for (const l of m.landmarks) stamp(l.x, l.y - 1, 11);
  const taken = (x, y, r) => { for (const [dx, dy] of r > 3 ? [[0, 0], [-r, 0], [r, 0], [0, -r * 0.6], [0, r * 0.4]] : [[0, 0]]) { const a = Math.floor((x + dx) / 2), b = Math.floor((y + dy) / 2); if (a >= 0 && b >= 0 && a < 480 && b < 300 && mask[b * 480 + a]) return true; } return false; };
  drawFields(ctx, m, look, taken);
  drawRivers(ctx, rivers);
  drawWater(ctx, m, scale);
  drawGrowth(ctx, m, look, taken);
  drawWays(ctx, m, params);
  if (m.territory) { ctx.strokeStyle = 'rgba(153, 94, 70, .85)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); const inland = (x, y) => { const i = clamp(y, 0, m.gh - 1) * m.gw + clamp(x, 0, m.gw - 1); return m.height[i] >= m.water && !m.lakeMask[i]; };
    contour(ctx, soften(Float32Array.from(m.territory), m.gw, m.gh, 6), m.gw, m.gh, 0.5, W / m.gw, H / m.gh, (x, y) => [[-4, 0], [4, 0], [0, -4], [0, 4], [0, 0]].every(([dx, dy]) => inland(x + dx, y + dy))); ctx.setLineDash([]); }
  if (params.hexes) drawHexes(ctx, params.hexNumbers);
  for (const l of [...m.landmarks].sort((a, b) => a.y - b.y)) drawLandmarkMark(ctx, l.kind, l.x, l.y);
  for (const [n, t] of m.settlements.entries()) town(ctx, t, n, params.era === 'modern');
  ctx.strokeStyle = '#7d8168'; ctx.lineWidth = 1.2; ctx.strokeRect(7, 7, W - 14, H - 14); ctx.lineWidth = 0.4; ctx.strokeRect(11, 11, W - 22, H - 22);
  if (params.labels !== false) {
    const title = String(params.title || m.title), busy = [[W - 100, 5, W, 105]], rows = (params.legend ? 4 : 0) + (Number(params.distance) > 0 ? 2 : 0);
    if (rows) busy.push([14, H - 42 - rows * 17, 268, H - 14]); // the legend and scale bar (drawMapLegend)
    ctx.font = 'small-caps 20px Georgia'; const tw = Math.min(370, ctx.measureText(title).width + 38);
    busy.push([(W - tw) / 2 - 4, 11, (W + tw) / 2 + 4, 50]);
    for (const t of m.settlements) busy.push([t.x - 13 - (t.seat ? 6 : 0), t.y - (t.seat ? 20 : 12), t.x + 13 + (t.seat ? 6 : 0), t.y + (t.seat ? 13 : 9)]);
    for (const l of m.landmarks) busy.push([l.x - 10, l.y - 11, l.x + 10, l.y + 6]);
    const pale = 'rgba(250, 245, 226, 0.88)', by = (up, down) => (wide, size) => [[0, down + size / 2], [0, -up - size / 2], [wide / 2 + 15, 0], [-wide / 2 - 15, 0], [wide / 2 + 8, down + size / 2], [-wide / 2 - 8, down + size / 2], [0, down + size * 1.7]];
    const wander = () => [[0, 0], [0, -14], [0, 14], [-26, 0], [26, 0], [0, -28], [0, 28], [-46, -10], [46, 10], [-46, 12], [46, -12]];
    const items = [
      ...m.settlements.map((t) => ({ text: t.name, x: t.x, y: t.y, size: t.seat ? 16 : t.size > 1 ? 13.5 : 12, style: t.seat ? 'bold' : '', rank: t.seat ? 20 : 14 + (t.size || 1), ink: '#2f2820', halo: pale, dry: true, spots: t.seat ? by(18, 14) : by(12, 9) })),
      ...m.landmarks.map((l) => ({ text: l.name, x: l.x, y: l.y, size: 11, style: 'italic', rank: 10, ink: '#3f3527', halo: pale, dry: true, spots: by(12, 6.5) })),
      ...m.features.map((f) => {
        const water = ['lake', 'river', 'sea'].includes(f.kind), big = clamp(Math.sqrt(f.size) / 7, 0, 5);
        if (f.kind === 'river') { const n = [-Math.sin(f.turn || 0), Math.cos(f.turn || 0)]; return { text: f.name, x: f.x, y: f.y, turn: f.turn, size: 10.5, style: 'italic', gap: 0.6, rank: 6, ink: '#39626c', halo: 'rgba(240, 243, 226, 0.75)', edge: 2.4, spots: () => [-9, 10, -15, 16].map((d) => [n[0] * d, n[1] * d]) }; }
        return { text: f.kind === 'lake' || f.kind === 'isle' ? f.name : f.name.toUpperCase(), x: f.x, y: f.y, turn: f.turn, size: f.kind === 'lake' ? 10.5 : f.kind === 'isle' ? 12 : 9.5 + big * 0.75, gap: f.kind === 'lake' ? 0.4 : f.kind === 'isle' ? 0.6 : 1.6 + big * 0.45, style: water || f.kind === 'isle' ? 'italic' : '', rank: 4 + big * 0.5,
          dry: !water && f.kind !== 'isle', ink: water ? '#39626c' : f.kind === 'forest' || f.kind === 'marsh' ? '#3a4a2c' : '#54493a', halo: water ? 'rgba(226, 236, 226, 0.7)' : 'rgba(246, 241, 218, 0.8)', edge: 2.8, spots: wander };
      }),
    ];
    letter(ctx, items, busy, (x, y) => { const i = clamp(Math.floor(y / 4), 0, m.gh - 1) * m.gw + clamp(Math.floor(x / 4), 0, m.gw - 1); return m.height[i] < m.water || m.lakeField[i] > 0.42; });
    ctx.font = 'small-caps 20px Georgia'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(239,234,211,.92)'; ctx.fillRect((W - tw) / 2, 13, tw, 34); ctx.strokeStyle = '#9b9b7e'; ctx.lineWidth = 0.65; ctx.strokeRect((W - tw) / 2, 13, tw, 34); ctx.fillStyle = '#505943'; ctx.fillText(title, W / 2, 36, tw - 16);
  }
  return out;
}
