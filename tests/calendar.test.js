'use strict';
// The chronology kernel's weeks, leap days and moons, the ready-made calendars
// and the words the month view puts beside a day. Pure: no DOM. The real world's
// calendar is checked against JavaScript's own dates.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('./module-loader');

const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const DAY = 864e5;
const utc = (t) => { const d = new Date(t); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }; };
const preset = async (key) => (await load('calendarpresets.js')).CALENDARS.find((c) => c.key === key);

test('without weeks, leap days or moons a calendar works exactly as before', async () => {
  const c = await load('calendar.js');
  const cal = { months: ['A', 'B', 'C'], monthDays: [30, 31, 29], intercalary: [{ id: 'mid', name: 'Mid', after: 2, days: 2 }] };
  assert.deepEqual(c.slotsOf(cal, 4).map((s) => [s.name, s.days]), [['A', 30], ['B', 31], ['Mid', 2], ['C', 29]]);
  assert.deepEqual(c.slotsOf(cal), c.slotsOf(cal, 2000), 'a year changes nothing without a leap rule');
  assert.equal(c.weekdayName({ year: 5, month: 1, day: 1 }, cal), '');
  assert.equal(c.moonPhase({ year: 5, month: 1, day: 1 }, undefined, cal), null);
  assert.equal(c.formatDate({ year: 5, month: 3, day: 29 }, cal, 'AR'), '29 C 5 AR');
  assert.deepEqual(c.advanceDate({ year: 5, month: 2, day: 31 }, cal, 1), { year: 5, special: 'mid', day: 1 });
  assert.deepEqual(c.advanceDate({ year: 5, month: 3, day: 29 }, cal, 1), { year: 6, month: 1, day: 1 });
  assert.equal(c.daysUntilAnnual({ year: 5, month: 3, day: 1 }, { recurs: 'annual', month: 1, day: 1 }, cal), 29);
});

test('the real world: every day from 1880 to 2110 has its right date, weekday and distance', async () => {
  const c = await load('calendar.js'), real = await preset('real');
  let date = { year: 1880, month: 1, day: 1 };
  const start = Date.UTC(1880, 0, 1), from = { ...date };
  for (let t = start; t < Date.UTC(2110, 0, 1); t += DAY) {
    const want = utc(t);
    assert.deepEqual(date, want);
    assert.equal(c.weekdayOf(date, real), new Date(t).getUTCDay(), JSON.stringify(date));
    if ((t / DAY) % 97 === 0) assert.equal(c.daysBetween(from, date, real), (t - start) / DAY);
    date = c.advanceDate(date, real, 1);
  }
  assert.equal(c.weekdayName({ year: 1925, month: 10, day: 31 }, real), 'Saturday');
  assert.deepEqual([1900, 1924, 2000, 2023, 2100].map((y) => c.isLeapYear(y, real)), [false, true, true, false, false]);
  assert.equal(c.slotsOf(real, 1924)[1].days, 29);
  assert.deepEqual([c.slotsOf(real)[1].days, c.slotsOf(real)[1].most], [28, 29], 'no year named: 28, and 29 at most');
});

test('the real world\'s moon is right to within a day', async () => {
  const c = await load('calendar.js'), real = await preset('real'), moon = real.moons[0];
  // published full moons (UTC)
  for (const day of ['1925-10-02', '1969-07-29', '1999-12-22', '2000-01-21', '2018-01-31', '2024-08-19', '2025-03-14', '2025-11-05', '2026-12-24']) {
    const at = Date.parse(day), full = [-1, 0, 1].filter((d) => c.moonPhase(utc(at + d * DAY), moon, real).step === 0);
    assert.ok(full.length, `${day} is a full moon, give or take a day`);
  }
  // each printed phase falls on one single day of every cycle
  const seen = [0, 0, 0, 0];
  let date = { year: 2001, month: 1, day: 1 };
  for (let i = 0; i < 2953; i++) { const p = c.moonPhase(date, moon, real); if (p.main) seen[p.step / 2]++; date = c.advanceDate(date, real, 1); }
  assert.ok(seen.every((n) => Math.abs(n - 100) <= 1), `100 cycles: ${seen}`);
});

test('a date that is no real day has no weekday, moon or distance, and is never moved', async () => {
  const c = await load('calendar.js'), real = await preset('real');
  for (const bad of [{ year: 2023, month: 2, day: 29 }, { year: 2023, month: 1, day: 41 }, { year: 2023, month: 14, day: 1 }, { year: 2023, special: 'gone' }, { month: 1, day: 1 }, null]) {
    assert.equal(c.weekdayOf(bad, real), null);
    assert.equal(c.moonPhase(bad, real.moons[0], real), null);
    assert.equal(c.daysBetween({ year: 2023, month: 1, day: 1 }, bad, real), null);
  }
  const feb = c.slotsOf(real, 2023)[1], jan = c.slotsOf(real, 2023)[0];
  assert.deepEqual(c.placeOn({ year: 2023, month: 2, day: 29 }, feb, 2023), { day: 29, over: true });
  assert.deepEqual(c.placeOn({ year: 2023, month: 2 }, feb, 2023), { day: 0 });
  assert.equal(c.placeOn({ year: 2023, month: 2, day: 3 }, jan, 2023), null);
  assert.equal(c.placeOn({ year: 2022, month: 2, day: 3 }, feb, 2023), null);
  assert.deepEqual(c.placeOn({ recurs: 'annual', month: 2, day: 3 }, feb, 2023), { day: 3 }, 'every year stands on every year\'s page');
});

test('special days belong to no week; the week goes on after them', async () => {
  const c = await load('calendar.js');
  const cal = { months: ['A', 'B'], monthDays: [10, 10], weekdays: ['one', 'two', 'three', 'four'], intercalary: [{ id: 'feast', name: 'Feast', after: 1, days: 3 }], weekAnchor: { year: 7, month: 1, day: 10, weekday: 1 } };
  assert.equal(c.weekdayName({ year: 7, month: 1, day: 10 }, cal), 'two');
  assert.equal(c.weekdayName({ year: 7, special: 'feast', day: 2 }, cal), '');
  assert.equal(c.weekdayName({ year: 7, month: 2, day: 1 }, cal), 'three');
  assert.equal(c.daysBetween({ year: 7, month: 1, day: 10 }, { year: 7, month: 2, day: 1 }, cal), 4, 'though the days themselves still pass');
  // the anchor is a date, so a longer month before it moves the weekdays around it, never the day the GM set
  cal.monthDays = [12, 10];
  assert.equal(c.weekdayName({ year: 7, month: 1, day: 10 }, cal), 'two');
});

test('a leap day comes round only in its own years', async () => {
  const c = await load('calendar.js'), real = await preset('real');
  const birthday = { recurs: 'annual', month: 2, day: 29 };
  assert.equal(c.daysUntilAnnual({ year: 2024, month: 2, day: 28 }, birthday, real), 1);
  assert.equal(c.daysUntilAnnual({ year: 2024, month: 3, day: 1 }, birthday, real), (Date.UTC(2028, 1, 29) - Date.UTC(2024, 2, 1)) / DAY);
  assert.equal(c.daysUntilAnnual({ year: 2096, month: 3, day: 1 }, birthday, real), (Date.UTC(2104, 1, 29) - Date.UTC(2096, 2, 1)) / DAY, '2100 is skipped');
  assert.equal(c.daysUntilAnnual({ year: 2024, month: 3, day: 1 }, { recurs: 'annual', month: 13, day: 1 }, real), null);
});

test('what is coming up: soonest first, holidays and dated entries alike', async () => {
  const c = await load('calendar.js'), real = await preset('real');
  const list = [
    ['past', { year: 1925, month: 10, day: 1 }], ['today', { year: 1925, month: 10, day: 13 }], ['ritual', { year: 1925, month: 10, day: 31 }],
    ['halloween', { recurs: 'annual', month: 10, day: 31 }], ['new year', { recurs: 'annual', month: 1, day: 1 }], ['sometime', { year: 1925, month: 11 }], ['undated', null],
  ].map(([name, date]) => ({ name, date }));
  const next = c.comingUp(list, { year: 1925, month: 10, day: 13 }, real, (e) => e.date);
  assert.deepEqual(next.map((x) => [x.item.name, x.days]), [['today', 0], ['ritual', 18], ['halloween', 18], ['new year', 80]]);
  assert.deepEqual(c.comingUp(list, null, real, (e) => e.date), []);
});

test('ready-made calendars are whole, and do what their notes say', async () => {
  const { CALENDARS } = await load('calendarpresets.js'), c = await load('calendar.js');
  for (const cal of CALENDARS) {
    assert.equal(cal.months.length, cal.monthDays.length, cal.key);
    assert.equal(new Set(cal.months).size, cal.months.length, `${cal.key}: month names differ`);
    assert.ok(cal.months.every((m) => typeof m === 'string' && m), 'months stay plain names');
    for (const ic of cal.intercalary || []) assert.ok(ic.id && ic.name && ic.after >= 0 && ic.after <= cal.months.length && ic.days >= 1, ic.name);
    for (const moon of cal.moons || []) assert.equal(c.daysBetween(moon.on, moon.on, cal), 0, `${cal.key}: the moon hangs on a real day`);
    if (cal.weekAnchor) assert.equal(c.weekdayOf(cal.weekAnchor, cal), cal.weekAnchor.weekday);
  }
  const by = Object.fromEntries(CALENDARS.map((x) => [x.key, x]));
  for (const year of [1, 2, 730, 1026, 2999]) {
    for (let month = 1; month <= 13; month++) {
      const day = (n) => ({ year, month, day: n });
      assert.equal(c.moonPhase(day(15), by.moons.moons[0], by.moons).name, 'full moon', `${year}/${month}`);
      assert.equal(c.moonPhase(day(1), by.moons.moons[0], by.moons).name, 'new moon', `${year}/${month}`);
      assert.equal(c.weekdayName(day(1), by.moons), 'Sunday');
      if (month > 12) continue;
      assert.equal(c.moonPhase(day(15), by.seasons.moons[0], by.seasons).name, 'full moon');
      assert.equal(c.weekdayName(day(1), by.feasts), 'Sunsday', 'a six-day week fits its months exactly');
    }
  }
});

test('taking a ready-made calendar keeps ages, today and any special day something is dated on', async () => {
  const { withCalendar, keptDays } = await load('calendarpresets.js'), feasts = await preset('feasts');
  const cal = {
    months: ['One', 'Two'], monthDays: [40, 40], ages: [{ name: 'Age of Ash', startYear: 990 }], today: 'whenever', todayDate: { year: 1026, special: 'mid' },
    intercalary: [{ id: 'mid', name: 'Mid', after: 1, days: 1 }, { id: 'late', name: 'Late', after: 40, days: 2 }, { id: 'unused', name: 'Unused', after: 0, days: 1 }], leap: { month: 1, every: 3 },
  };
  const before = JSON.stringify(cal), dates = [{ year: 1, special: 'late' }, null, cal.todayDate, { year: 3, month: 2, day: 39 }];
  const next = withCalendar(cal, feasts, dates);
  assert.equal(JSON.stringify(cal), before, 'the old one is untouched, so it can be put back');
  assert.deepEqual([next.ages, next.today, next.todayDate], [cal.ages, cal.today, cal.todayDate]);
  assert.deepEqual(next.months, feasts.months);
  assert.equal('leap' in next, false);
  assert.deepEqual(next.intercalary.slice(-2).map((ic) => [ic.id, ic.after]), [['mid', 1], ['late', 12]]);
  assert.deepEqual(keptDays(cal, feasts, dates).map((ic) => ic.id), ['mid', 'late']);
  next.months[0] = 'Changed';
  assert.notEqual(feasts.months[0], 'Changed', 'the ready-made one is copied');
});

test('a year to begin with is never the real one in a homebrew world', async () => {
  const { likelyYear } = await load('calendarpresets.js');
  assert.equal(likelyYear({ todayDate: { year: 7 } }, [{ year: 900 }], 'fantasy'), 7);
  assert.equal(likelyYear({ ages: [{ startYear: 3 }, { startYear: 40 }, {}] }, [{ year: 900 }], 'fantasy'), 40);
  assert.equal(likelyYear({}, [{ year: 900 }, null, { recurs: 'annual', month: 1 }, { year: 12 }], 'fantasy'), 900);
  assert.deepEqual([likelyYear({}, [], 'fantasy'), likelyYear(undefined, [], '1920s'), likelyYear({}, [], 'modern')], [1, 1925, new Date().getFullYear()]);
});

test('the words beside a day', async () => {
  const { awayText, moonNotes } = await load('views/monthview.js'), real = await preset('real');
  assert.deepEqual([0, 1, 3, -1, -1200, null].map(awayText), ['today', 'in 1 day', 'in 3 days', '1 day ago', '1,200 days ago', '']);
  assert.deepEqual(moonNotes({ year: 2000, month: 1, day: 21 }, real).map((m) => m.text), ['Full moon']);
  assert.deepEqual(moonNotes({ year: 2000, month: 1, day: 24 }, real, { main: true }), []);
  const two = { ...real, moons: [...real.moons, { name: 'Sister', cycle: 12, on: { year: 2000, month: 1, day: 21 }, age: 6 }] };
  assert.deepEqual(moonNotes({ year: 2000, month: 1, day: 21 }, two).map((m) => m.text), ['Moon: full moon', 'Sister: new moon']);
});
