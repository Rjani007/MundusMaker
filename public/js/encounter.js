// Encounter budgeting for D&D: CR → XP against what the party can take, by the
// 2024 rules (an XP budget per character) or the 2014 ones (thresholds and a
// multiplier for the number of monsters). Stored on a block as
//   { kind: 'encounter', enc: { rules?, partySize, partyLevel, levels?, rows } }
// with rows [{ to?, name?, cr?, count, lib? }]. `rules: '2024'` is stamped on
// new encounters; without it the 2014 arithmetic applies, so encounters saved
// earlier keep the difficulty they had. `levels` lists each character's level
// (filled in from the party) and wins over partySize and partyLevel; `lib`
// ({ name, pack }) names a library creature that has no entry.

import { esc } from './util.js';

export const CR_XP = {
  '0': 10, '1/8': 25, '1/4': 50, '1/2': 100,
  '1': 200, '2': 450, '3': 700, '4': 1100, '5': 1800, '6': 2300, '7': 2900,
  '8': 3900, '9': 5000, '10': 5900, '11': 7200, '12': 8400, '13': 10000,
  '14': 11500, '15': 13000, '16': 15000, '17': 18000, '18': 20000, '19': 22000,
  '20': 25000, '21': 33000, '22': 41000, '23': 50000, '24': 62000, '25': 75000,
  '26': 90000, '27': 105000, '28': 120000, '29': 135000, '30': 155000,
};

// per-character XP thresholds by level: [easy, medium, hard, deadly]
const THRESHOLDS = [
  [25, 50, 75, 100], [50, 100, 150, 200], [75, 150, 225, 400], [125, 250, 375, 500],
  [250, 500, 750, 1100], [300, 600, 900, 1400], [350, 750, 1100, 1700], [450, 900, 1400, 2100],
  [550, 1100, 1600, 2400], [600, 1200, 1900, 2800], [800, 1600, 2400, 3600], [1000, 2000, 3000, 4500],
  [1100, 2200, 3400, 5100], [1250, 2500, 3800, 5700], [1400, 2800, 4300, 6400], [1600, 3200, 4800, 7200],
  [2000, 3900, 5900, 8800], [2100, 4200, 6300, 9500], [2400, 4900, 7300, 10900], [2800, 5700, 8500, 12700],
];

// 2024: XP budget per character by level: [low, moderate, high] (SRD 5.2.1)
const BUDGETS = [
  [50, 75, 100], [100, 150, 200], [150, 225, 400], [250, 375, 500], [500, 750, 1100],
  [600, 1000, 1400], [750, 1300, 1700], [1000, 1700, 2100], [1300, 2000, 2600], [1600, 2300, 3100],
  [1900, 2900, 4100], [2200, 3700, 4700], [2600, 4200, 5400], [2900, 4900, 6200], [3300, 5400, 7800],
  [3800, 6100, 9800], [4500, 7200, 11700], [5000, 8700, 14200], [5500, 10700, 17200], [6400, 13200, 22000],
];

export function defaultEncounter() {
  return { rules: '2024', partySize: 4, partyLevel: 3, rows: [] };
}

const clampLevel = (level) => Math.min(20, Math.max(1, Math.floor(Number(level)) || 1));
/** Each character's level: the list when there is one, else so many of one level. */
export function partyLevels(enc) {
  if (Array.isArray(enc?.levels) && enc.levels.length) return enc.levels.slice(0, 20).map(clampLevel);
  return Array(Math.min(20, Math.max(1, Math.floor(Number(enc?.partySize)) || 4))).fill(clampLevel(enc?.partyLevel));
}
/** "party of 4, level 5" or "party of 4, levels 4 to 6". */
export function partyLabel(levels) {
  const low = Math.min(...levels), high = Math.max(...levels);
  return `party of ${levels.length}, ${low === high ? `level ${low}` : `levels ${low} to ${high}`}`;
}
const sumOf = (table, levels) => levels.reduce((sum, level) => table[level - 1].map((xp, i) => xp + (sum[i] || 0)), []);

/** The 2024 budget for a party, and what a fight worth `xp` amounts to. An
 *  encounter is built by spending a budget without going over it, so the XP
 *  counts as the first difficulty whose budget covers it. */
export function budget2024(levels) {
  const [low, moderate, high] = sumOf(BUDGETS, levels);
  return { low, moderate, high };
}
export function difficulty2024(xp, budget) {
  if (xp * 2 < budget.low) return 'Trivial';
  return xp <= budget.low ? 'Low' : xp <= budget.moderate ? 'Moderate' : xp <= budget.high ? 'High' : 'Beyond high';
}

/** Things the 2024 rules warn about, in short words: [text]. */
export function encounterCautions(rows, levels) {
  const out = [], total = rows.reduce((s, r) => s + r.count, 0), lowest = Math.min(...levels);
  if (total > levels.length * 2) out.push(`More than two creatures per character. ${lowest <= 2 ? 'At this level they' : 'They'} can overwhelm a party: pick ones with few hit points.`);
  const strong = rows.filter((r) => crNumber(r.cr) > Math.max(...levels)).map((r) => r.displayName);
  if (strong.length) out.push(`${strong.join(', ')}: a challenge rating above the party’s level. One turn can take a character down.`);
  if (new Set(rows.map((r) => r.displayName)).size > 3) out.push('Many different creatures to run at once. Two or three kinds are easier.');
  return out;
}
const crNumber = (cr) => { const m = /^(\d+)(?:\/(\d+))?$/.exec(String(cr ?? '').trim()); return m ? Number(m[1]) / Number(m[2] || 1) : 0; };

function countMultiplier(n) {
  if (n <= 1) return 1;
  if (n === 2) return 1.5;
  if (n <= 6) return 2;
  if (n <= 10) return 2.5;
  if (n <= 14) return 3;
  return 4;
}

/** Pull a CR string ("1/4", "3") out of a statblock's Challenge line. */
export function crFromStat(stat) {
  const line = (stat?.vitals || []).find((v) => /challenge|^cr$/i.test(v.k || ''));
  if (!line?.v) return null;
  const m = String(line.v).trim().match(/^(\d+\/\d+|\d+)/);
  return m ? m[1] : null;
}

export function xpForCr(cr) {
  return CR_XP[String(cr ?? '').trim()] ?? 0;
}

/**
 * Compute totals + difficulty. `resolveEntity(id)` returns an entity or null,
 * so imported monsters, hand-built NPCs, and manual rows all work.
 */
const untyped = (row) => !row.to && !row.lib && !String(row.name ?? '').trim() && !String(row.cr ?? '').trim();
export function computeEncounter(enc, resolveEntity) {
  const rows = (enc.rows || []).filter((row) => !untyped(row)).map((row) => {
    const ent = row.to ? resolveEntity(row.to) : null;
    const stat = ent?.blocks?.find((b) => b.kind === 'statblock')?.stat;
    const cr = row.cr || crFromStat(stat) || '0';
    const count = Math.max(1, Number(row.count) || 1);
    return {
      ...row,
      count,
      entity: ent,
      displayName: ent?.name || row.name || '—',
      cr,
      xpEach: xpForCr(cr),
    };
  });
  const totalCount = rows.reduce((s, r) => s + r.count, 0);
  const totalXp = rows.reduce((s, r) => s + r.xpEach * r.count, 0);
  const levels = partyLevels(enc);
  const about = { rows, totalCount, totalXp, levels, partyText: partyLabel(levels) };

  if (enc.rules === '2024') {
    const party = budget2024(levels);
    return { ...about, rules: '2024', multiplier: 1, adjustedXp: totalXp, party, difficulty: difficulty2024(totalXp, party) };
  }

  const multiplier = countMultiplier(totalCount);
  const adjustedXp = Math.round(totalXp * multiplier);
  const [easy, medium, hard, deadly] = sumOf(THRESHOLDS, levels);
  const party = { easy, medium, hard, deadly };

  let difficulty = 'Trivial';
  if (adjustedXp >= party.deadly * 1.5) difficulty = 'Beyond deadly';
  else if (adjustedXp >= party.deadly) difficulty = 'Deadly';
  else if (adjustedXp >= party.hard) difficulty = 'Hard';
  else if (adjustedXp >= party.medium) difficulty = 'Medium';
  else if (adjustedXp >= party.easy) difficulty = 'Easy';

  return { ...about, rules: '2014', multiplier, adjustedXp, party, difficulty };
}

const n = (value) => value.toLocaleString('en');
/** The arithmetic in one line, the same in the app, the PDF and the wiki. */
export function encounterMath(c) {
  return c.rules === '2024'
    ? `${n(c.totalXp)} XP · ${c.partyText} · budget: low ${n(c.party.low)}, moderate ${n(c.party.moderate)}, high ${n(c.party.high)}`
    : `${n(c.totalXp)} XP raw · ×${c.multiplier} = ${n(c.adjustedXp)} adjusted · ${c.partyText} (deadly from ${n(c.party.deadly)})`;
}

/**
 * The block as the page shows it. `resolve(id)` applies the reader's view: a
 * revealed encounter must not surface a GM-only creature's name, or the CR on
 * its secret statblock, in player preview. The GM also gets the cautions.
 */
export function encounterHtml(enc, resolve, { gm = false } = {}) {
  const c = computeEncounter(enc || defaultEncounter(), resolve), xp = (value) => value.toLocaleString();
  const rows = c.rows.map((r) => `<tr>
      <td style="width:44px">${esc(r.count)}×</td>
      <td>${r.entity ? `<a href="#/e/${esc(encodeURIComponent(r.entity.id))}">${esc(r.displayName)}</a>` : esc(r.displayName)}</td>
      <td style="width:70px" class="muted">CR ${esc(r.cr)}</td>
      <td style="width:90px;text-align:right">${xp(r.xpEach * r.count)} XP</td>
    </tr>`).join('');
  const party = c.party, levels = c.rules === '2024'
    ? `budget: low ${xp(party.low)} · moderate ${xp(party.moderate)} · high ${xp(party.high)}`
    : `easy ${xp(party.easy)} · medium ${xp(party.medium)} · hard ${xp(party.hard)} · deadly ${xp(party.deadly)}`;
  return `<div class="encounter">
      <div class="enc-title">💀 Encounter <span class="enc-chip" style="background:${DIFFICULTY_COLORS[c.difficulty]}">${c.difficulty}</span>${gm && c.rows.length ? '<span class="enc-run small"><button type="button" class="ghost small" data-test-encounter title="Plays this fight a thousand times against a template party">🎲 Test this fight</button> <a href="#/encounter" data-run-encounter>Run it in the tracker →</a></span>' : ''}</div>
      ${c.rows.length ? `<table>${rows}</table>` : '<div class="muted small">Click to add monsters.</div>'}
      <div class="enc-summary">
        <span><b>${xp(c.totalXp)}</b> XP${c.rules === '2024' ? '' : ` (×${c.multiplier} = <b>${xp(c.adjustedXp)}</b> adjusted)`}</span>
        <span>${esc(c.partyText)}</span>
        <span>${levels}</span>
      </div>
      ${gm ? encounterCautions(c.rows, c.levels).map((text) => `<div class="muted small enc-caution">${esc(text)}</div>`).join('') : ''}
    </div>`;
}

export const DIFFICULTY_COLORS = {
  'Trivial': '#8a8f98', 'Easy': '#5db87e', 'Medium': '#d4a72c',
  'Hard': '#e0724a', 'Deadly': '#d4626a', 'Beyond deadly': '#b048c8',
  'Low': '#5db87e', 'Moderate': '#d4a72c', 'High': '#d4626a', 'Beyond high': '#b048c8',
};
