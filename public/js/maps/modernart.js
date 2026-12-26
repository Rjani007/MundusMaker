// Modern town rendering (1.9): flat fills, road casings by street class and
// sans-serif labels. The day/night palette is a render-level theme
// (params.modernTheme) and never touches the model. Decorative draws (park
// trees, lit windows) come from ':modern:ink', a render-only stream. The
// 'atlas' palette draws the town as an old insurance atlas does: ink on cream
// paper, serif lettering, and every building tinted by what it is built of.

import { makeRng } from '../util.js';
import { builtOf, oldTitle } from './twenties.js';

const W = 900, H = 640, TAU = Math.PI * 2;
const SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", "DejaVu Serif", serif';

const PALETTES = {
  day: {
    ground: '#eeefe9', water: '#a9d0e6', waterEdge: '#86b6d2', park: '#c5e0b0', parkEdge: '#a9c994', field: '#b9da9d',
    yard: '#e5ebd9', lot: '#e7e4df', parking: '#d3d3d0', stripe: '#f6f6f2',
    casing: { arterial: '#d6a84a', collector: '#b9b6ad', local: '#c7c4bc', culdesac: '#c7c4bc' },
    fill: { arterial: '#fbe3a0', collector: '#ffffff', local: '#ffffff', culdesac: '#ffffff' },
    rail: '#7c7a78', railTie: '#aaa7a2', bridge: '#8e8a82',
    block: { downtown: '#e2e1dd', residential: '#e9e6e0', suburban: '#e7ecdc', industrial: '#e0e0dc', waterfront: '#e4e7e6', rural: '#e3ead2' },
    path: '#f4eedc', beach: '#efe6c6', platform: '#dcd6ca',
    building: { downtown: '#b3b2c4', residential: '#d6c7b6', suburban: '#dfd0bd', industrial: '#bfc0ba', civic: '#d8c39a', waterfront: '#b8c6c9', parkland: '#c9b99f' },
    buildingEdge: '#8c887f', landmark: '#e2a86e', landmarkEdge: '#9c6a3a',
    text: '#2c2f36', halo: 'rgba(250,250,246,.92)', district: 'rgba(70,74,86,.55)', districtHalo: 'rgba(240,241,236,.6)',
    tree: ['#8fbf78', '#7fb46a', '#9cc884'], boat: '#f4f4f0', pier: '#a39d90', frame: '#9b9a92',
    tram: '#a4553f', crops: ['#e3e6c4', '#dfe3bd', '#e9e4c2'], furrow: 'rgba(120,125,70,.28)', stone: '#8d938a',
  },
  night: {
    ground: '#1b1f2a', water: '#0e2438', waterEdge: '#1d3c57', park: '#1d3025', parkEdge: '#274032', field: '#22382a',
    yard: '#20252f', lot: '#232733', parking: '#2c303b', stripe: '#474c58',
    casing: { arterial: '#0b0d12', collector: '#0b0d12', local: '#0e1016', culdesac: '#0e1016' },
    fill: { arterial: '#8a6d2c', collector: '#4a4f5c', local: '#3a3f4b', culdesac: '#3a3f4b' },
    rail: '#5c5a57', railTie: '#3e3c3a', bridge: '#555149',
    block: { downtown: '#232733', residential: '#22262f', suburban: '#20252b', industrial: '#22252a', waterfront: '#212830', rural: '#1f2a24' },
    path: '#4a5040', beach: '#3b3a31', platform: '#4b4945',
    building: { downtown: '#353a4c', residential: '#383542', suburban: '#3a3744', industrial: '#353835', civic: '#463f33', waterfront: '#2f3a40', parkland: '#3a3528' },
    buildingEdge: '#12141b', landmark: '#6a4b2c', landmarkEdge: '#e0b070',
    text: '#e9e6dc', halo: 'rgba(16,18,26,.9)', district: 'rgba(210,205,190,.5)', districtHalo: 'rgba(20,22,30,.5)',
    tree: ['#2c4a34', '#335239', '#28432f'], boat: '#c9c9c4', pier: '#4d4a44', frame: '#454a58', window: 'rgba(255,214,120,.85)',
    tram: '#a8866a', crops: ['#20291f', '#232b1f', '#262a20'], furrow: 'rgba(150,160,120,.12)', stone: '#59605c',
  },
  atlas: {
    ground: '#efe5cc', water: '#c3d3cb', waterEdge: '#5f7a76', waterLines: ['#8fa8a1', '#a3b9b1', '#b2c5bd'], park: '#cdd3a2', parkEdge: '#8b935c', field: '#d3d6a6',
    yard: '#eadfc2', lot: '#e9ddbd', lotLine: 'rgba(110,88,56,.4)', parking: '#ddd0b0', stripe: 'rgba(110,88,56,.45)',
    casing: { arterial: '#6b573c', collector: '#846f50', local: '#9a8665', culdesac: '#9a8665' },
    fill: { arterial: '#faf4e3', collector: '#f8f1de', local: '#f7f0dc', culdesac: '#f7f0dc' },
    rail: '#33291e', railTie: '#33291e', bridge: '#8f7d5e',
    block: { downtown: '#e6d9b8', residential: '#e9ddbf', suburban: '#eae0c3', industrial: '#e3d7ba', waterfront: '#e5dabb', rural: '#ece2c6' },
    path: '#efe6cb', beach: '#e6d9b2', platform: '#d9c9a4',
    built: { brick: '#dd9c8d', frame: '#efd98d', stone: '#a9bfcc', iron: '#c3bfb2' }, notable: { brick: '#c8604e', frame: '#dfb23f', stone: '#6f93ab', iron: '#918c7e' },
    building: {}, buildingEdge: '#5c4a35', landmark: '#c8604e', landmarkEdge: '#2f2419',
    text: '#2a2118', halo: 'rgba(245,237,217,.93)', district: 'rgba(126,58,40,.62)', districtHalo: 'rgba(240,230,205,.6)',
    tree: ['#8fa06a', '#7f925d', '#9cab77'], boat: '#f3ead3', pier: '#8a7857', frame: '#5b4a34', font: SERIF,
    tram: '#8c2f24', crops: ['#e2deb0', '#dad8a6', '#e8dfb4'], furrow: 'rgba(110,100,50,.3)', stone: '#6f6a5c',
  },
};
// the ink-saving print style keeps only dark lines, so the old atlas draws its
// streets and houses in them
const ATLAS_INK = { casing: { arterial: '#120c06', collector: '#120c06', local: '#120c06', culdesac: '#120c06' }, buildingEdge: '#120c06', landmarkEdge: '#000', waterEdge: '#120c06', tram: '#120c06', stone: '#120c06' };

function rect(ctx, r, pad = 0) {
  if (r.poly) { polyline(ctx, r.poly); ctx.closePath(); return; } // tensor-field cities
  ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot || 0);
  ctx.beginPath(); ctx.rect(-r.w / 2 - pad, -r.h / 2 - pad, r.w + pad * 2, r.h + pad * 2);
  ctx.restore();
}
function polyline(ctx, pts) {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}
const WIDTH = { arterial: 11, collector: 8, local: 5.6, culdesac: 5.2 };

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Thin lines along a shore, as engravers drew water: each follows the one
 *  before it further out. `shore` strokes the bank at a given width. */
function waterLines(ctx, pal, shore, width = Infinity) {
  if (!pal.waterLines) return;
  const line = (w, color) => { ctx.strokeStyle = color; ctx.lineWidth = w; shore(); };
  if (width === Infinity) [[17, 2], [9.5, 1], [4, 0]].forEach(([d, i]) => { line(2 * d + 0.9, pal.waterLines[i]); line(2 * d - 0.9, pal.water); });
  else [[3, 0], [7, 1]].forEach(([d, i]) => { if (width - 2 * d < 6) return; line(width - 2 * d + 0.9, pal.waterLines[i]); line(width - 2 * d - 0.9, pal.water); });
}

/** Rows of stones, with a path up the middle and trees at the wall. */
function graves(ctx, r, pal) {
  ctx.save(); if (r.poly) { rect(ctx, r); ctx.clip(); } ctx.translate(r.x, r.y); ctx.rotate(r.rot || 0);
  ctx.fillStyle = pal.path; ctx.fillRect(-1.4, -r.h / 2 + 1, 2.8, r.h - 2);
  ctx.fillStyle = pal.stone;
  for (let y = -r.h / 2 + 6, row = 0; y < r.h / 2 - 3; y += 6, row++) for (let x = -r.w / 2 + 6, n = 0; x < r.w / 2 - 4; x += 4.6, n++) {
    if (Math.abs(x) < 4 || (n * 7 + row * 5) % 9 === 0) continue; // a few plots stand empty
    ctx.fillRect(x - 0.8, y - 1.2, 1.6, 2.4);
  }
  ctx.fillStyle = pal.tree[1];
  for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0.45, 1], [-0.5, -1]]) { ctx.beginPath(); ctx.arc(u * (r.w / 2 - 4), v * (r.h / 2 - 3.5), 2.8, 0, TAU); ctx.fill(); }
  ctx.restore();
}

/** A plowed field, or an orchard in rows. */
function crops(ctx, r, pal) {
  ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot || 0); ctx.strokeStyle = pal.furrow; ctx.lineWidth = 0.7;
  if (r.crop === 2) {
    ctx.fillStyle = pal.tree[0];
    for (let y = -r.h / 2 + 6; y < r.h / 2 - 3; y += 8) for (let x = -r.w / 2 + 6; x < r.w / 2 - 3; x += 8) { ctx.beginPath(); ctx.arc(x, y, 2.1, 0, TAU); ctx.fill(); ctx.stroke(); }
    ctx.restore(); return;
  }
  for (let y = -r.h / 2 + 4; y < r.h / 2 - 1; y += 4.2) { ctx.beginPath(); ctx.moveTo(-r.w / 2 + 2, y); ctx.lineTo(r.w / 2 - 2, y); ctx.stroke(); }
  ctx.restore();
}

/** Labels along a straight run of each named street; returns placed boxes. */
function streetLabels(ctx, m, pal, boxes, nameOf) {
  const font = pal.font || SANS;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const road of m.roads) {
    const label = road.name ? nameOf(road) : '';
    if (!label) continue;
    const size = road.cls === 'arterial' ? 10 : 8.5;
    ctx.font = `${road.cls === 'arterial' ? '600 ' : ''}${size}px ${font}`;
    const width = ctx.measureText(label).width + 8;
    // the straightest window of the right length, nearest the middle
    const pts = road.pts, need = Math.ceil(width / 6) + 1;
    let best = null;
    for (let i = 0; i + need < pts.length; i += 2) {
      const a = pts[i], b = pts[i + need], chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let arc = 0; for (let k = i + 1; k <= i + need; k++) arc += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      if (chord < arc * 0.97 || chord < width) continue;
      const mid = pts[i + (need >> 1)], score = Math.abs(i + need / 2 - pts.length / 2);
      const box = { x: mid[0] - width / 2, y: mid[1] - width / 2, w: width, h: width };
      if (mid[0] < 30 || mid[0] > W - 30 || mid[1] < 30 || mid[1] > H - 30) continue;
      if (boxes.some((o) => Math.hypot(o.cx - mid[0], o.cy - mid[1]) < (o.r + width / 2) * 0.8)) continue;
      if (!best || score < best.score) best = { a, b, mid, score, box };
    }
    if (!best) continue;
    let ang = Math.atan2(best.b[1] - best.a[1], best.b[0] - best.a[0]);
    if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
    ctx.save(); ctx.translate(best.mid[0], best.mid[1]); ctx.rotate(ang);
    ctx.lineWidth = 3; ctx.strokeStyle = pal.halo; ctx.strokeText(label, 0, 0);
    ctx.fillStyle = pal.text; ctx.fillText(label, 0, 0);
    ctx.restore();
    boxes.push({ cx: best.mid[0], cy: best.mid[1], r: width / 2 });
  }
  ctx.restore();
}

/** Point labels (places, districts), placed around the anchor without overlap. */
function pointLabels(ctx, items, pal, boxes) {
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of [...items].sort((a, b) => (b.priority || 0) - (a.priority || 0))) {
    ctx.font = `${f.bold ? '600 ' : ''}${f.caps ? '' : ''}${f.size}px ${pal.font || SANS}`;
    const text = f.caps ? f.text.toUpperCase() : f.text, width = ctx.measureText(text).width + 6, height = f.size + 5;
    const around = [[f.x, f.y + 14], [f.x, f.y - 14], [f.x + width / 2 + 10, f.y], [f.x - width / 2 - 10, f.y]];
    // exact: a spot the model chose (a big park's name beside its pond), then the usual ones
    const spots = f.center ? [[f.x, f.y]] : f.exact ? [[f.x, f.y], ...around] : around;
    for (const [x0, y0] of spots) {
      const x = Math.min(W - width / 2 - 14, Math.max(width / 2 + 14, x0)), y = Math.min(H - 20, Math.max(20, y0));
      const collide = boxes.some((o) => (o.cx !== undefined
        ? Math.hypot(o.cx - x, o.cy - y) < o.r + height / 2
        : x - width / 2 < o.x + o.w && x + width / 2 > o.x && y - height / 2 < o.y + o.h && y + height / 2 > o.y));
      if (collide) continue;
      ctx.lineWidth = 3; ctx.strokeStyle = f.center ? pal.districtHalo : pal.halo; ctx.strokeText(text, x, y);
      ctx.fillStyle = f.center ? pal.district : pal.text; ctx.fillText(text, x, y);
      boxes.push({ x: x - width / 2, y: y - height / 2, w: width, h: height });
      break;
    }
  }
  ctx.restore();
}

/** Labels for a town of the 1920s, which names three times as much: the
 *  landmarks first, long names on two lines, then the main streets, the parks,
 *  the other streets and last the districts. Nothing is written over anything. */
function crowdedLabels(ctx, m, pal, landmarks, placeName, streetName) {
  const font = pal.font || SANS, taken = [{ x: 10, y: 6, w: 266, h: 60 }];
  const over = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const free = (b) => b.x > 9 && b.y > 9 && b.x + b.w < W - 9 && b.y + b.h < H - 9 && !taken.some((o) => over(b, o));
  const write = (text, x, y, fill, halo) => { ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.strokeStyle = halo; ctx.strokeText(text, x, y); ctx.fillStyle = fill; ctx.fillText(text, x, y); };
  const lines = (text) => {
    const words = text.split(' ');
    if (text.length < 15 || words.length < 2) return [text];
    const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
    return cuts.reduce((best, cut) => (Math.max(...cut.map((s) => s.length)) < Math.max(...best.map((s) => s.length)) ? cut : best));
  };
  const extent = (b) => { const c = Math.abs(Math.cos(b.rot || 0)), s = Math.abs(Math.sin(b.rot || 0)); return [(b.w * c + b.h * s) / 2, (b.w * s + b.h * c) / 2]; };
  const marks = landmarks.map((b) => { const [hw, hh] = extent(b); return { b, x: b.x - hw, y: b.y - hh, w: hw * 2, h: hh * 2 }; });
  /** Beside its place, on whichever side covers the fewest other landmarks. */
  const beside = (b, text, size, weight = '600 ') => {
    ctx.font = `${weight}${size}px ${font}`;
    const rows = lines(text), w = Math.max(...rows.map((r) => ctx.measureText(r).width)) + 3, h = rows.length * (size + 0.6) + 1.5, [hw, hh] = extent(b);
    let best = null;
    for (const far of [1.5, 8, 16]) for (const [i, [u, v]] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.6, 1], [-0.6, 1], [0.6, -1], [-0.6, -1]].entries()) {
      const x = b.x + u * (v ? hw + w / 2 : hw + w / 2 + far), y = b.y + v * (hh + h / 2 + far), box = { x: x - w / 2, y: y - h / 2, w, h };
      if (!free(box)) continue;
      const cost = i * 0.3 + far * 0.25 + marks.filter((o) => o.b !== b && over(box, o)).length * 6;
      if (!best || cost < best.cost) best = { x, y, box, cost };
    }
    if (!best) return;
    rows.forEach((row, i) => write(row, best.x, best.y + (i - (rows.length - 1) / 2) * (size + 0.6), pal.text, pal.halo));
    taken.push(best.box);
  };
  /** Along the straightest free stretch of a street, near its middle. */
  const along = (road, size, weight = '') => {
    const text = streetName(road);
    if (!text) return false;
    ctx.font = `${weight}${size}px ${font}`;
    const width = ctx.measureText(text).width + 6, need = Math.ceil(width / 6) + 1, pts = road.pts, bead = size + 1;
    let best = null;
    for (let i = 0; i + need < pts.length; i++) {
      const a = pts[i], b = pts[i + need], chord = Math.hypot(b[0] - a[0], b[1] - a[1]), mid = pts[i + (need >> 1)], score = Math.abs(i + need / 2 - pts.length / 2);
      if (chord < width || (best && score >= best.score)) continue;
      let arc = 0; for (let k = i + 1; k <= i + need; k++) arc += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      if (chord < arc * 0.985) continue;
      const ux = (b[0] - a[0]) / chord, uy = (b[1] - a[1]) / chord, beads = [];
      for (let t = -width / 2 + bead / 2; t <= width / 2; t += bead * 0.8) beads.push({ x: mid[0] + ux * t - bead / 2, y: mid[1] + uy * t - bead / 2, w: bead, h: bead });
      if (beads.every(free)) best = { mid, score, beads, angle: Math.atan2(uy, ux) };
    }
    if (!best) return false;
    const { angle } = best;
    ctx.save(); ctx.translate(best.mid[0], best.mid[1]); ctx.rotate(angle > Math.PI / 2 ? angle - Math.PI : angle < -Math.PI / 2 ? angle + Math.PI : angle);
    write(text, 0, 0, pal.text, pal.halo);
    ctx.restore();
    taken.push(...best.beads);
    return true;
  };
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const b of landmarks) beside(b, placeName(b), 8.6);
  // one name a street, on its longest piece that has room
  const named = new Set(), streets = (main) => m.roads.filter((r) => r.name && (r.cls === 'arterial') === main).sort((a, b) => b.pts.length - a.pts.length);
  for (const r of streets(true)) if (!named.has(r.name) && along(r, 10, '600 ')) named.add(r.name);
  for (const park of m.parks) if (park.name) beside(park.labelX === undefined ? park : { ...park, x: park.labelX, y: park.labelY, w: 0, h: 0 }, park.name, 8.2, '');
  for (const r of streets(false)) if (!named.has(r.name) && along(r, 8.2)) named.add(r.name);
  for (const d of m.districts) {
    if (d.use === 'civic' || d.use === 'parkland') continue;
    const text = d.name.toUpperCase(); ctx.font = `11px ${font}`;
    const w = ctx.measureText(text).width + 4, spots = [0, 14, 28, 42, 56].flatMap((r) => (r ? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos(k * TAU / 8) * r * 1.6, Math.sin(k * TAU / 8) * r]) : [[0, 0]]));
    const at = spots.map(([dx, dy]) => ({ x: d.cx + dx - w / 2, y: d.cy + dy - 7, w, h: 14 })).find((b) => free(b) && !marks.some((o) => over(b, o)));
    if (at) { write(text, at.x + w / 2, at.y + 7, pal.district, pal.districtHalo); taken.push(at); }
  }
  ctx.restore();
}

export function renderModernTown(map, m, scale = 1) {
  const p = map.params || {};
  // GM renames apply at render time too, so an edit shows without a rebuild
  const landmarks = m.buildings.filter((b) => b.landmark);
  const placeName = (b) => String(map.placeNames?.[landmarks.indexOf(b)] || '').trim() || b.landmark;
  const streetName = (road) => String(map.streetNames?.[road.nameIndex] || '').trim() || road.name;
  const theme = Object.hasOwn(PALETTES, p.modernTheme || '') ? p.modernTheme : 'day';
  const atlas = theme === 'atlas', pal = atlas && p.cartography === 'ink' ? { ...PALETTES.atlas, ...ATLAS_INK } : PALETTES[theme];
  const canvas = document.createElement('canvas');
  canvas.width = W * scale; canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const ink = makeRng(`${map.seed}:modern:ink`);
  ctx.fillStyle = pal.ground; ctx.fillRect(0, 0, W, H);

  // water
  if (m.water?.kind === 'sea') {
    const shore = m.water.shore, far = m.water.side === 'north' ? -20 : H + 20;
    ctx.beginPath(); ctx.moveTo(shore[0][0], shore[0][1]);
    for (const [x, y] of shore) ctx.lineTo(x, y);
    ctx.lineTo(W + 20, far); ctx.lineTo(-20, far); ctx.closePath();
    ctx.fillStyle = pal.water; ctx.fill();
    if (atlas) { ctx.save(); ctx.clip(); waterLines(ctx, pal, () => { polyline(ctx, shore); ctx.stroke(); }); ctx.restore(); }
    ctx.strokeStyle = pal.waterEdge; ctx.lineWidth = atlas ? 1.4 : 2; polyline(ctx, shore); ctx.stroke();
  } else if (m.water?.kind === 'river') {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = pal.waterEdge; ctx.lineWidth = m.water.width + 3; polyline(ctx, m.water.pts); ctx.stroke();
    ctx.strokeStyle = pal.water; ctx.lineWidth = m.water.width; polyline(ctx, m.water.pts); ctx.stroke();
    waterLines(ctx, pal, () => { polyline(ctx, m.water.pts); ctx.stroke(); }, m.water.width);
  } else if (m.water?.kind === 'metro') {
    // tensor-field cities: a sea polygon and/or a river channel. A
    // beach along the sea and green banks along the river come first; blocks
    // cover them, so they show only between the shore roads and the water
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const bands = m.shoreBands;
    if (bands && m.water.sea) { ctx.strokeStyle = pal.beach; ctx.lineWidth = bands.sea * 2; polyline(ctx, m.water.sea.coast); ctx.stroke(); }
    if (m.water.river) {
      if (bands) { ctx.strokeStyle = pal.park; ctx.lineWidth = m.water.river.width + bands.river * 2; polyline(ctx, m.water.river.pts); ctx.stroke(); }
      ctx.strokeStyle = pal.waterEdge; ctx.lineWidth = m.water.river.width + 3; polyline(ctx, m.water.river.pts); ctx.stroke();
      ctx.strokeStyle = pal.water; ctx.lineWidth = m.water.river.width; polyline(ctx, m.water.river.pts); ctx.stroke();
      waterLines(ctx, pal, () => { polyline(ctx, m.water.river.pts); ctx.stroke(); }, m.water.river.width);
    }
    if (m.water.sea) {
      polyline(ctx, m.water.sea.poly); ctx.closePath(); ctx.fillStyle = pal.water; ctx.fill();
      if (atlas) { ctx.save(); ctx.clip(); waterLines(ctx, pal, () => { polyline(ctx, m.water.sea.coast); ctx.stroke(); }); ctx.restore(); }
      ctx.strokeStyle = pal.waterEdge; ctx.lineWidth = 2; polyline(ctx, m.water.sea.coast); ctx.stroke();
    }
  }
  for (const block of m.blocks || []) { polyline(ctx, block.poly); ctx.closePath(); ctx.fillStyle = pal.block[block.use] || pal.block.residential; ctx.fill(); }

  // ground uses
  for (const lot of m.lots) { if (lot.use === 'suburban' || lot.use === 'residential') { rect(ctx, lot); ctx.fillStyle = lot.use === 'suburban' ? pal.yard : pal.lot; ctx.fill(); } }
  if (atlas) { ctx.strokeStyle = pal.lotLine; ctx.lineWidth = 0.45; for (const lot of m.lots) { rect(ctx, lot); ctx.stroke(); } }
  for (const park of m.parks) { rect(ctx, park); ctx.fillStyle = pal.park; ctx.fill(); ctx.strokeStyle = pal.parkEdge; ctx.lineWidth = 1; ctx.stroke(); }
  for (const f of m.fields) {
    if (f.kind) { // the 1920s: farmland, a burying ground, an asylum's lawn
      rect(ctx, f); ctx.fillStyle = f.kind === 'crop' ? pal.crops[f.crop] : pal.park; ctx.fill(); ctx.strokeStyle = pal.parkEdge; ctx.lineWidth = 0.8; ctx.stroke();
      if (f.kind === 'crop') crops(ctx, f, pal); else if (f.kind === 'cemetery') graves(ctx, f, pal);
      continue;
    }
    rect(ctx, f); ctx.fillStyle = pal.field; ctx.fill();
    ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.strokeStyle = pal.stripe; ctx.lineWidth = 1;
    ctx.strokeRect(-f.w / 2 + 4, -f.h / 2 + 4, f.w - 8, f.h - 8); ctx.beginPath(); ctx.moveTo(0, -f.h / 2 + 4); ctx.lineTo(0, f.h / 2 - 4); ctx.stroke();
    ctx.restore();
  }
  for (const lot of m.parking) {
    rect(ctx, lot); ctx.fillStyle = pal.parking; ctx.fill();
    ctx.save(); ctx.translate(lot.x, lot.y); ctx.rotate(lot.rot); ctx.strokeStyle = pal.stripe; ctx.lineWidth = 0.7;
    for (let x = -lot.w / 2 + 3; x < lot.w / 2 - 1; x += 3.2) { ctx.beginPath(); ctx.moveTo(x, -lot.h / 2 + 1); ctx.lineTo(x, -lot.h / 2 + lot.h * 0.35); ctx.moveTo(x, lot.h / 2 - 1); ctx.lineTo(x, lot.h / 2 - lot.h * 0.35); ctx.stroke(); }
    ctx.restore();
  }

  // bridges sit under the road fills
  ctx.lineCap = 'butt';
  for (const b of m.bridges) {
    ctx.strokeStyle = pal.bridge; ctx.lineWidth = (WIDTH[b.cls] || 6) + 6; polyline(ctx, [b.a, b.b]); ctx.stroke();
  }

  // roads: casings, then fills, minor classes first
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const classes = ['culdesac', 'local', 'collector', 'arterial'];
  for (const cls of classes) for (const road of m.roads) if (road.cls === cls) { ctx.strokeStyle = pal.casing[cls]; ctx.lineWidth = WIDTH[cls] + 2; polyline(ctx, road.pts); ctx.stroke(); }
  for (const c of m.culdesacs) { ctx.fillStyle = pal.casing.culdesac; ctx.beginPath(); ctx.arc(c.x, c.y, 7.5, 0, TAU); ctx.fill(); }
  for (const cls of classes) for (const road of m.roads) if (road.cls === cls) { ctx.strokeStyle = pal.fill[cls]; ctx.lineWidth = WIDTH[cls]; polyline(ctx, road.pts); ctx.stroke(); }
  for (const c of m.culdesacs) { ctx.fillStyle = pal.fill.culdesac; ctx.beginPath(); ctx.arc(c.x, c.y, 6.2, 0, TAU); ctx.fill(); }

  // the streetcar of the 1920s: one line down the middle of the street
  for (const pts of m.tram || []) {
    ctx.lineCap = 'butt'; ctx.strokeStyle = pal.tram; ctx.lineWidth = 1; polyline(ctx, pts); ctx.stroke();
    ctx.setLineDash([0.8, 4.4]); ctx.lineWidth = 3.6; polyline(ctx, pts); ctx.stroke(); ctx.setLineDash([]);
  }

  // the station's platforms along the tracks (tensor-field cities)
  if (m.station?.platform) {
    ctx.save(); ctx.translate(m.station.x, m.station.y); ctx.rotate(m.station.rot);
    ctx.fillStyle = pal.platform; ctx.fillRect(-28, -6.5, 56, 13);
    ctx.strokeStyle = pal.rail; ctx.lineWidth = 0.7; ctx.strokeRect(-28, -6.5, 56, 13);
    ctx.restore();
  }

  // rail: a dark line with ties
  if (m.rail) {
    ctx.lineCap = 'butt';
    ctx.strokeStyle = pal.rail; ctx.lineWidth = 3.4; polyline(ctx, m.rail.pts); ctx.stroke();
    ctx.setLineDash([1.4, 4.2]); ctx.strokeStyle = pal.railTie; ctx.lineWidth = 7; polyline(ctx, m.rail.pts); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = pal.rail; ctx.lineWidth = 1.4; polyline(ctx, m.rail.pts); ctx.stroke();
  }

  // piers and boats
  for (const pier of m.piers) { ctx.strokeStyle = pal.pier; ctx.lineWidth = 3.5; polyline(ctx, [[pier.x0, pier.y0], [pier.x1, pier.y1]]); ctx.stroke(); }
  for (const boat of m.boats) { ctx.save(); ctx.translate(boat.x, boat.y); ctx.rotate(boat.rot); ctx.fillStyle = pal.boat; ctx.beginPath(); ctx.ellipse(0, 0, 6, 2.4, 0, 0, TAU); ctx.fill(); ctx.restore(); }

  // footpaths in the big parks of tensor-field cities, under the trees
  for (const park of m.parks) {
    if (!park.paths?.length) continue;
    ctx.strokeStyle = pal.path; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const pts of park.paths) { polyline(ctx, pts); ctx.stroke(); }
  }

  // woods and gardens where the streets of the 1920s give out
  if (m.woods) {
    const leaf = makeRng(`${map.seed}:modern:woods`), tree = (x, y, r) => { ctx.fillStyle = pal.tree[leaf.int(0, 2)]; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); if (atlas) { ctx.strokeStyle = 'rgba(70,80,40,.45)'; ctx.lineWidth = 0.4; ctx.stroke(); } };
    for (const { x, y, r } of m.woods) for (let i = 0; i < r * 1.3; i++) { const a = leaf.range(0, TAU), d = Math.sqrt(leaf()) * r; tree(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.75, leaf.range(2.4, 4.4)); }
    for (const f of m.fields) if (f.kind === 'lawn') for (let i = 0; i < 12; i++) { const u = leaf.range(-f.w / 2 + 5, f.w / 2 - 5), v = leaf.range(-f.h / 2 + 5, f.h / 2 - 5), c = Math.cos(f.rot), s = Math.sin(f.rot); tree(f.x + u * c - v * s, f.y + u * s + v * c, leaf.range(2.2, 3.6)); }
  }

  // trees in parks
  for (const park of m.parks) {
    if (park.kind === 'cemetery') { graves(ctx, park, pal); continue; }
    const count = Math.round(park.w * park.h / 140);
    for (let i = 0; i < count; i++) {
      const u = ink.range(-park.w / 2 + 4, park.w / 2 - 4), v = ink.range(-park.h / 2 + 4, park.h / 2 - 4);
      const x = park.x + u * Math.cos(park.rot) - v * Math.sin(park.rot), y = park.y + u * Math.sin(park.rot) + v * Math.cos(park.rot);
      if (park.poly && !inPoly(x, y, park.poly)) continue;
      if (park.pond && inPoly(x, y, park.pond)) continue;
      ctx.fillStyle = pal.tree[i % 3]; ctx.beginPath(); ctx.arc(x, y, ink.range(2.2, 4), 0, TAU); ctx.fill();
    }
    if (park.pond) {
      polyline(ctx, park.pond); ctx.closePath(); ctx.fillStyle = pal.water; ctx.fill();
      ctx.strokeStyle = pal.waterEdge; ctx.lineWidth = 1; ctx.stroke();
    }
  }

  // shadows (tensor-field cities, which know each building's storeys): every
  // footprint swept away from the light, drawn opaque on a layer of its own
  // so overlaps don't darken, then laid over the ground at one strength
  if (theme === 'day' && m.buildings.some((b) => b.levels)) {
    const layer = document.createElement('canvas');
    layer.width = canvas.width; layer.height = canvas.height;
    const lc = layer.getContext('2d');
    lc.scale(scale, scale); lc.fillStyle = '#000';
    for (const b of m.buildings) {
      if (!b.levels || !b.poly) continue;
      const len = Math.min(18, 0.6 + b.levels * 0.45), dx = len * 0.62, dy = len * 0.78;
      // each side's sweep is filled on its own: opposite sides wind opposite
      // ways, and one path would cancel where they overlap
      for (let i = 0; i < b.poly.length; i++) {
        const [ax, ay] = b.poly[i], [bx, by] = b.poly[(i + 1) % b.poly.length];
        lc.beginPath(); lc.moveTo(ax, ay); lc.lineTo(bx, by); lc.lineTo(bx + dx, by + dy); lc.lineTo(ax + dx, ay + dy); lc.closePath(); lc.fill();
      }
      polyline(lc, b.poly.map(([x, y]) => [x + dx, y + dy])); lc.closePath(); lc.fill();
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.2; ctx.drawImage(layer, 0, 0); ctx.restore();
  }

  // buildings: flat fills; landmarks stand out
  for (const b of m.buildings) {
    rect(ctx, b);
    ctx.fillStyle = atlas ? (b.landmark ? pal.notable : pal.built)[builtOf(b)] : b.landmark ? pal.landmark : pal.building[b.use] || pal.building.residential; ctx.fill();
    ctx.strokeStyle = b.landmark ? pal.landmarkEdge : pal.buildingEdge; ctx.lineWidth = b.landmark ? 1.2 : 0.6; ctx.stroke();
    if (theme === 'night' && !b.landmark) {
      const lights = Math.floor(b.w * b.h / 45);
      ctx.save();
      if (b.poly) { rect(ctx, b); ctx.clip(); }
      ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.fillStyle = pal.window;
      for (let i = 0; i < lights; i++) if (ink.chance(b.use === 'industrial' ? 0.15 : 0.45)) ctx.fillRect(ink.range(-b.w / 2 + 1, b.w / 2 - 2), ink.range(-b.h / 2 + 1, b.h / 2 - 2), 1.3, 1.3);
      ctx.restore();
    }
  }
  if (m.station) {
    ctx.fillStyle = pal.rail; ctx.beginPath(); ctx.arc(m.station.x, m.station.y, 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = pal.halo; ctx.lineWidth = 1.2; ctx.stroke();
  }

  // labels: title box reserved first, then streets, places and districts
  const boxes = [{ x: 18, y: 14, w: 250, h: 44 }];
  if (p.labels !== false) {
    if (m.years) crowdedLabels(ctx, m, pal, landmarks, placeName, streetName);
    else streetLabels(ctx, m, pal, boxes, streetName);
    if (!m.years) pointLabels(ctx, [
      ...landmarks.map((b) => ({ text: placeName(b), x: b.x, y: b.y, size: 9, bold: true, priority: b.landmarkKind === 'cityhall' ? 9 : 8 })),
      ...m.parks.map((park) => ({ text: park.name, x: park.labelX ?? park.x, y: park.labelY ?? park.y, exact: park.labelX !== undefined, size: 8.5, center: false, priority: 5 })),
      ...m.districts.filter((d) => d.use !== 'civic' && d.use !== 'parkland').map((d) => ({ text: d.name, x: d.cx, y: d.cy, size: 11, caps: true, center: true, priority: 3 })),
    ], pal, boxes);
    ctx.fillStyle = theme === 'night' ? 'rgba(22,25,34,.94)' : atlas ? '#f6eed9' : 'rgba(250,250,246,.95)'; ctx.fillRect(18, 14, 250, 44);
    ctx.strokeStyle = pal.frame; ctx.lineWidth = 0.8; ctx.strokeRect(18, 14, 250, 44);
    if (atlas) ctx.strokeRect(21, 17, 244, 38);
    ctx.fillStyle = pal.text; ctx.font = `600 17px ${pal.font || SANS}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(p.title || (m.years ? oldTitle(m.size) : '') || { grid: 'Downtown & Neighborhoods', sprawl: 'Town & Suburbs', waterfront: 'The Waterfront City', river: 'River Town', tensor: 'City & Districts' }[m.layout] || 'Street Map', 29, 36, 230);
  }
  ctx.strokeStyle = pal.frame; ctx.lineWidth = 1; ctx.strokeRect(6, 6, W - 12, H - 12);
  if (atlas) { // the sheet's margin, and its double rule
    ctx.fillStyle = '#f6eed9'; for (const [x, y, w, h] of [[0, 0, W, 5.5], [0, H - 5.5, W, 5.5], [0, 0, 5.5, H], [W - 5.5, 0, 5.5, H]]) ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 2; ctx.strokeRect(2.5, 2.5, W - 5, H - 5);
  }
  return canvas;
}
