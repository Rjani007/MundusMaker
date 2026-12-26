'use strict';
// A tap on a rendered block opens the editor at the tapped word (entity.js):
// shownChars() repeats the markdown grammar to map shown text back to the
// source, so it is checked against renderMarkdown() itself.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./module-loader');

const EDGE_CASES = [
  'Plain words only.',
  'Go to [[Port Vellen|the port]] now, or [[ Kestrel Vane ]] will.',
  'a **bold** word, an *italic* one and `code` too',
  '***both*** and **unclosed and *half',
  'First line\nsecond line\n\n- item **one**\n- item [[Two]]\n\n> said the man\n>no space',
  'Image ![a map](/assets/w/map.png) between, ![remote](https://example.com/x.png) stays',
  "It's <b>not</b> HTML & \"quoted\" 2d6+3",
  'Windows\r\nline\r\n\r\n- ends',
  'trailing blanks   \n  leading blanks',
  'Before\n- [ ] buy **rope**\n- [x] ask [[Hobb|the dockmaster]]\n- [X] done\n- [ ]\n- [ ] \n- [y] not a box\nafter',
  '1. first\n2) second *two*\n\n10. tenth\n1026. a year, not a list',
  '| Item | Cost |\n|---|:--:|\n| **Rope** | 1 gp |\n| [[Lantern Key|a key]] | |\n| open end | 2 \nafter',
  '| only one bar\n|---|\n|a|b|\n| | |',
  '- ',
  '',
];

function sampleTexts() {
  const dir = path.join(__dirname, '..', 'sample', 'entities');
  const texts = [];
  for (const name of fs.readdirSync(dir)) {
    const entity = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    for (const block of entity.blocks || []) if (typeof block.text === 'string' && block.text) texts.push(block.text);
  }
  return texts;
}

test('shownChars marks exactly the characters renderMarkdown shows', async () => {
  const { shownChars, renderMarkdown, unesc } = await load('markdown.js');
  const hooks = { link: (target, display) => (display || target).trim(), image: () => '' };
  const texts = [...EDGE_CASES, ...sampleTexts()];
  assert.ok(texts.length > 20, 'the sample world has text to check');
  for (const text of texts) {
    const rendered = unesc(renderMarkdown(text, hooks).replace(/<[^>]*>/g, ''));
    const kind = shownChars(text);
    assert.equal(kind.length, text.length);
    assert.equal(text.split('').filter((_, i) => kind[i]).join(''), rendered, JSON.stringify(text));
  }
});

test('a heading keeps its number and its dash', async () => {
  const { shownChars, renderHeading, renderMarkdown, unesc, sourceCaret } = await load('markdown.js');
  const hooks = { link: (target, display) => (display || target).trim(), image: () => '' };
  assert.equal(renderHeading('1. The *road*', hooks), '1. The <em>road</em>');
  assert.match(renderMarkdown('1. The road', hooks), /^<ol><li value="1">The road<\/li><\/ol>$/);
  for (const text of ['1. The road', '- [ ] a **box**', '| a | b |', '> [[Hobb]]']) {
    const kind = shownChars(text, true);
    assert.equal(text.split('').filter((_, i) => kind[i]).join(''), unesc(renderHeading(text, hooks).replace(/<[^>]*>/g, '')));
  }
  assert.equal(sourceCaret('1. The road', '1.Ther'.length, false, true), '1. The r'.length);
});

test('to-dos tick on their own line, and Enter carries a list on', async () => {
  const { openTodos, tickLine, nextLine, renderMarkdown } = await load('markdown.js');
  const hooks = { link: (t, d) => d || t, image: () => '', check: (line, done) => `(${line}${done ? '+' : ''})` };
  const text = 'Prep\r\n- [ ] print the **map**\r\n- [x] pack dice\n- [ ] \n1. ask Ana\n- [ ] read [[Hobb|his page]]';
  assert.deepEqual(openTodos(text), [{ line: 1, text: 'print the map' }, { line: 5, text: 'read his page' }]);
  assert.match(renderMarkdown(text, hooks), /<li class="check">\(1\)print the <strong>map<\/strong><\/li><li class="check done">\(2\+\)pack dice/);
  const ticked = tickLine(text, 1, true);
  assert.equal(ticked, text.replace('- [ ] print', '- [x] print'), 'only that line changes, its line break included');
  assert.equal(tickLine(ticked, 1, false), text);
  assert.equal(tickLine('a\n2. two', 1, true), 'a\n- [x] two', 'a numbered line becomes a finished to-do');
  assert.equal(tickLine(text, 99, true), text);

  const enter = (value) => nextLine(value.replace('|', ''), value.indexOf('|'));
  assert.deepEqual(enter('- rope|'), { insert: '\n- ' });
  assert.deepEqual(enter('- [x] ro|pe'), { insert: '\n- [ ] ' });
  assert.deepEqual(enter('9) nine|'), { insert: '\n10) ' });
  assert.deepEqual(enter('one\n- [ ] |\nmore'), { drop: [4, 10] });
  assert.deepEqual([enter('- |'), enter('1. a\n2. |')], [{ drop: [0, 2] }, { drop: [5, 8] }], 'a plain bullet and a number end the same way');
  assert.equal(enter('plain|'), null);
  assert.equal(enter('|- rope'), null, 'before the marker, a new line is just a new line');
  assert.equal(enter('- |[ ] x'), null);
});

test('a text splits into the parts the PDF draws', async () => {
  const { textParts, mdToPlain } = await load('markdown.js');
  assert.deepEqual(textParts('One [[Hobb|he]]\n![a cat](/assets/w/cat.png) two\n\n| A | B |\n|---|---|\n| **x** | [[Hobb|he]] |\nlast'), [
    { text: 'One [[Hobb|he]]\n' }, { image: { alt: 'a cat', url: '/assets/w/cat.png' } }, { text: ' two\n' },
    { table: { head: true, rows: [['A', 'B'], ['x', 'he']] } }, { text: 'last' }]);
  assert.equal(mdToPlain('- [ ] a\n- [x] b\n- c\n1. d'), '[ ] a\n[x] b\n• c\n1. d');
  assert.equal(mdToPlain('| A | B |\n|---|---|\n| x | [[Hobb|he]] |\nend'), 'A | B\nx | he\nend');
  assert.deepEqual(textParts(''), []);
});

test('a tap lands in the source next to the word it hit, outside links and bold runs', async () => {
  const { sourceCaret } = await load('markdown.js');
  // shown: the rendered text before the caret; blanks are not counted
  const at = (text, shown, startOfNext = /\s$/.test(shown) || shown === '') => sourceCaret(text, shown.replace(/\s/g, '').length, startOfNext);
  assert.equal(at('The keeper sleeps', 'The kee'), 7);
  const link = 'Go to [[Port Vellen|the port]] now';
  assert.equal(at(link, 'Go to '), 6, 'before the link, not inside its target');
  assert.equal(at(link, 'Go to the po'), link.indexOf('rt]]'), 'inside the shown words');
  assert.equal(at(link, 'Go to the port'), link.indexOf(' now'), 'after the link');
  const bold = 'a **bold** word';
  assert.equal(at(bold, 'a '), 2);
  assert.equal(at(bold, 'a bold'), bold.indexOf(' word'));
  const lines = 'First line\n\n- item one\n> said';
  assert.equal(at(lines, 'First line'), 10, 'the end of a line');
  assert.equal(at(lines, 'First line\n', true), lines.indexOf('item'), 'the start of a list item, after its marker');
  assert.equal(at(lines, 'First line\nitem one\n', true), lines.indexOf('said'), 'after a quote marker');
  assert.equal(at(lines, ''), 0);
  assert.equal(at(lines, 'First line item one said'), lines.length, 'past the end');
  assert.equal(at('', ''), 0);
});
