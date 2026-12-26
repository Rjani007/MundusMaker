'use strict';
// Quests and open threads (quests.js), search (searchcore.js) and links in
// quick facts. Pure: no DOM.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./module-loader');

const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const text = (t, secret = false) => ({ id: `b${Math.abs(t.length * 7)}${secret}`, kind: 'text', text: t, secret });
const entry = (name, type, more = {}) => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, type, tags: [], gmOnly: false, fields: {}, blocks: [], relations: [], updated: '2026-01-01', ...more });

test('a quest is open until its status says it is over', async () => {
  const { questState, QUEST_STATUSES } = await load('quests.js');
  const state = (Status) => questState({ fields: { Status } });
  assert.deepEqual(QUEST_STATUSES.map(state), ['rumor', 'open', 'active', 'done', 'failed']);
  assert.equal(questState({}), 'open');
  assert.deepEqual(['', 'Waiting on the duke', 'completed!', 'Abandoned', 'Rumour', 'ongoing', 'RESOLVED'].map(state), ['open', 'open', 'done', 'failed', 'rumor', 'active', 'done']);
});

test('open threads: quests under way first, then to-dos by last edit', async () => {
  const { openThreads } = await load('quests.js');
  const all = [
    entry('Zeta rumor', 'quest', { fields: { Status: 'Rumor' } }),
    entry('Beta', 'quest', { blocks: [text('- [ ] one\n- [x] two\n- [ ] three')] }),
    entry('Alpha', 'quest', { fields: { Status: 'In progress' }, blocks: [text('- [ ] open step'), text('- [ ] hidden step', true)] }),
    entry('Finished', 'quest', { fields: { Status: 'Done' }, blocks: [text('- [ ] left over')] }),
    entry('Hidden quest', 'quest', { gmOnly: true }),
    entry('Session 2', 'session', { updated: '2026-02-01', blocks: [text('Recap.\n- [ ] Draw the map'), { id: 'h', kind: 'heading', text: '- [ ] not a to-do here' }] }),
    entry('Session 1', 'session', { updated: '2026-01-02', blocks: [text('- [ ] Older')] }),
    entry('Plain', 'note', { blocks: [text('nothing to do')] }),
  ];
  const gm = openThreads(all, { gm: true });
  assert.deepEqual(gm.quests.map((q) => q.entity.name), ['Alpha', 'Beta', 'Hidden quest', 'Zeta rumor']);
  assert.deepEqual(gm.quests[0].steps.map((s) => [s.text, s.secret]), [['open step', false], ['hidden step', true]]);
  assert.deepEqual(gm.quests[1].steps.map((s) => s.line), [0, 2]);
  assert.deepEqual(gm.todos.map((t) => [t.entity.name, t.items.map((i) => i.text)]), [['Session 2', ['Draw the map']], ['Session 1', ['Older']]]);
  const players = openThreads(all, { gm: false });
  assert.deepEqual(players.quests.map((q) => q.entity.name), ['Alpha', 'Beta', 'Zeta rumor'], 'a GM-only quest is not listed');
  assert.deepEqual(players.quests[0].steps.map((s) => s.text), ['open step'], 'nor is a secret step');
  assert.deepEqual(players.todos, [], 'other to-dos are the GM’s own');
});

test('quests are a built-in category everywhere one is defined', () => {
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const line = "quest: { label: 'Quest', plural: 'Quests', color: '#8fb33f', fields: ['Status', 'Given by', 'Where', 'Reward'] }";
  assert.ok(read('server.js').includes(line), 'new worlds');
  assert.ok(read('public/js/state.js').includes(line), 'worlds from before');
  assert.deepEqual(JSON.parse(read('sample/world.json')).types.quest, { label: 'Quest', plural: 'Quests', color: '#8fb33f', fields: ['Status', 'Given by', 'Where', 'Reward'] });
});

test('search reads statblocks, encounters, tables and maps, and only what the reader may see', async () => {
  const { findIn } = await load('searchcore.js');
  const e = entry('Old Mill', 'location', {
    tags: ['river'], fields: { Owner: '[[Hobb Merrin|the dockmaster]]' },
    blocks: [
      text('The **wheel** turns though the stream is low.'), text('A body lies under the floorboards.', true),
      { id: 's', kind: 'statblock', stat: { name: 'Miller', meta: 'Medium humanoid', vitals: [{ k: 'Skills', v: 'Athletics +5' }], traits: [{ name: 'Flour Cloud', text: 'Blinds everyone near.' }], actions: [{ name: 'Sack', text: 'Hits hard.' }] } },
      { id: 'n', kind: 'encounter', enc: { rows: [{ to: 'ghoul', name: '', count: 2 }, { name: 'Hired knife', count: 1 }] } },
      { id: 't', kind: 'table', table: { title: 'Mill noises', rows: [{ weight: 1, text: 'A slow drip' }] } },
      { id: 'c', kind: 'sheet', system: 'dnd2024', data: {} },
    ],
    map: { kind: 'building', markers: [{ label: 'Trapdoor' }], labels: [{ text: 'Grain loft' }], keys: { 'pin:1,2': { name: 'Loose stone' } } },
  });
  const opts = (gm) => ({ gm, nameOf: (id) => (id === 'ghoul' && gm ? 'Ghoul' : ''), sheetText: () => 'Wizard Evocation' });
  const where = (q, gm = true) => findIn(e, q, opts(gm))?.where ?? null;
  assert.deepEqual(['old mill', 'RIVER', 'owner', 'dockmaster', 'wheel turns', 'floorboards', 'flour cloud', 'athletics', 'ghoul', 'hired knife', 'slow drip', 'evocation', 'trapdoor', 'grain', 'loose stone'].map((q) => where(q)),
    ['name', 'tag', 'fact', 'fact', 'text', 'text', 'statblock', 'statblock', 'encounter', 'encounter', 'table', 'sheet', 'map', 'map', 'map']);
  assert.deepEqual(['floorboards', 'ghoul', 'trapdoor'].map((q) => where(q, false)), [null, null, null], 'secret text, hidden creatures and map notes stay unknown to players');
  assert.equal(where('hired knife', false), 'encounter');
  assert.equal(where('#riv'), 'tag');
  assert.equal(where('#wheel'), null, '# looks at tags only');
  assert.equal(where('mill athletics'), 'statblock', 'every word may come from a different part');
  assert.equal(where('mill dragon'), null);
  assert.match(findIn(e, 'stream', opts(true)).excerpt, /^The wheel turns though the stream is low\.$/);
  assert.equal(findIn(e, 'mill', opts(true)).excerpt, '', 'a name needs no excerpt');
  assert.deepEqual(findIn(e, '  ', opts(true)), { where: '', excerpt: '' });
  const long = entry('Long', 'note', { blocks: [text(`${'word '.repeat(60)}needle ${'after '.repeat(60)}`)] });
  assert.match(findIn(long, 'needle', {}).excerpt, /^…word (word )*needle (after )*after…$/);
});

test('a quick fact is plain text without its markup', async () => {
  const { lineToPlain, factTexts } = await load('markdown.js');
  assert.equal(lineToPlain('[[Hobb Merrin|the *old* man]] and **two** others'), 'the old man and two others');
  assert.equal(lineToPlain('- 3 to 5'), '- 3 to 5', 'a fact is not a list');
  assert.equal(lineToPlain(12), '12');
  assert.deepEqual(factTexts({ fields: { a: 'x', b: '', c: 4 } }), ['x']);
});
