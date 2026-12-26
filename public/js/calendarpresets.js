// Ready-made calendars for the Calendar page. The names are everyday words or
// our own, never a published setting's. Taking one replaces the months, special
// days, week, leap days and moons. Ages, today's date and the dates on entries
// are the GM's and stay exactly as they are.

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'].flatMap((s) => [`Early ${s}`, `Mid${s.toLowerCase()}`, `Late ${s}`]);
const even = (n, days) => Array.from({ length: n }, () => days);

export const CALENDARS = [
  {
    key: 'real', label: 'The real world', note: 'January to December, with real weekdays, leap years and a moon that is right to within a day.',
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    monthDays: [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31],
    leap: { month: 2, every: 4, skip: 100, keep: 400 },
    weekdays: WEEK, weekAnchor: { year: 2000, month: 1, day: 1, weekday: 6 },
    // the mean full moon of 21 January 2000 fell 0.137 days before noon
    moons: [{ name: 'Moon', cycle: 29.530589, on: { year: 2000, month: 1, day: 21 }, age: 0.137 }],
  },
  {
    key: 'seasons', label: 'Plain seasons', note: 'Early Spring, Midspring, Late Spring and so on: twelve months of 30 days that need no explaining. The moon is full on the 15th.',
    months: seasons, monthDays: even(12, 30), weekdays: WEEK,
    moons: [{ name: 'Moon', cycle: 30, on: { year: 1, month: 1, day: 15 }, age: 0 }],
  },
  {
    key: 'feasts', label: 'Twelve months and five feasts', note: 'Months of 30 days from Frostgate to Embers, a six-day week that fits them exactly, and five feast days in between.',
    months: ['Frostgate', 'Icemelt', 'Seedtime', 'Blossom', 'Greenhill', 'Highsun', 'Goldfield', 'Firstfruit', 'Leafturn', 'Mistveil', 'Longnight', 'Embers'],
    monthDays: even(12, 30),
    intercalary: [['lantern-day', 'Lantern Day', 2], ['sowers-feast', 'Sower’s Feast', 4], ['midsummer-fair', 'Midsummer Fair', 6], ['harvest-home', 'Harvest Home', 9], ['the-quiet-night', 'The Quiet Night', 12]]
      .map(([id, name, after]) => ({ id, name, after, days: 1 })),
    weekdays: ['Sunsday', 'Moonsday', 'Windsday', 'Forgeday', 'Marketday', 'Restday'],
    moons: [{ name: 'Moon', cycle: 29.5, on: { year: 1, month: 1, day: 15 }, age: 0 }],
  },
  {
    key: 'moons', label: 'Thirteen moons', note: 'Thirteen months of four weeks, from Wolf Moon to Long Night Moon, and one day outside the year. New moon on the 1st, full moon on the 15th.',
    months: ['Wolf', 'Ice', 'Crow', 'Seed', 'Hare', 'Rose', 'Hay', 'Grain', 'Fruit', 'Hunter’s', 'Mist', 'Oak', 'Long Night'].map((n) => `${n} Moon`),
    monthDays: even(13, 28), intercalary: [{ id: 'the-day-between', name: 'The Day Between', after: 13, days: 1 }], weekdays: WEEK,
    // a thirteenth of the year, so it never drifts from the months
    moons: [{ name: 'Moon', cycle: 365 / 13, on: { year: 1, month: 1, day: 15 }, age: 0.46 }],
  },
];

const PARTS = ['months', 'monthDays', 'intercalary', 'leap', 'weekdays', 'weekAnchor', 'moons'];

/** `cal` with a ready-made calendar in it. A special day that a date in `dates`
 *  names is kept beside the new ones, so nothing loses its day. */
export function withCalendar(cal, preset, dates = []) {
  const next = { ...cal };
  for (const part of PARTS) { if (preset[part]) next[part] = structuredClone(preset[part]); else delete next[part]; }
  const kept = keptDays(cal, preset, dates).map((ic) => ({ ...ic, after: Math.min(ic.after ?? 0, preset.months.length) }));
  if (kept.length) next.intercalary = [...(next.intercalary || []), ...kept];
  return next;
}
export function keptDays(cal, preset, dates) {
  const named = new Set(dates.filter(Boolean).map((d) => d.special).filter(Boolean)), ours = new Set((preset.intercalary || []).map((ic) => ic.id));
  return (cal?.intercalary || []).filter((ic) => named.has(ic.id) && !ours.has(ic.id));
}

/** A year to begin with where nothing says which: today's, the newest age's, the
 *  newest dated entry's, else one that suits the kind of world. */
export function likelyYear(cal, dates, period) {
  if (Number.isFinite(cal?.todayDate?.year)) return cal.todayDate.year;
  const ages = (cal?.ages || []).map((a) => a?.startYear).filter(Number.isFinite);
  if (ages.length) return Math.max(...ages);
  const years = dates.filter((d) => d && d.recurs !== 'annual').map((d) => d.year).filter(Number.isFinite);
  if (years.length) return Math.max(...years);
  return period === '1920s' ? 1925 : period === 'modern' ? new Date().getFullYear() : 1;
}
