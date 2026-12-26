// What is still open in a world: quests that are not finished, with their next
// steps, and to-dos left unticked in any other entry (a session's loose
// threads, a prep list). A quest is an ordinary entry of the built-in type
// `quest`; its state is the quick fact "Status" and its steps are to-dos in its
// text, so nothing here adds data of its own. Pure: the panel that draws this
// is threadspanel.js.

import { openTodos } from './markdown.js';
import { compareNames } from './util.js';

export const QUEST_TYPE = 'quest';
/** The statuses offered on a quest. The fact is free text; these only sort it. */
export const QUEST_STATUSES = ['Rumor', 'Open', 'In progress', 'Done', 'Failed'];

const WORDS = [
  ['done', /^(done|complete|finished|resolved|solved|success|succeeded|won|closed|over|rewarded|paid)/],
  ['failed', /^(fail|lost|abandon|dropped|refused|declined|expired|cancel)/],
  ['rumor', /^(rumou?r|hook|heard|lead|idea|planned|not (yet )?(started|offered))/],
  ['active', /^(in progress|active|accepted|started|under ?way|ongoing|current|taken)/],
];

/** rumor, open, active, done or failed. A blank or unknown status is open. */
export function questState(entity) {
  const status = String(entity?.fields?.Status ?? '').trim().toLowerCase();
  return WORDS.find(([, rx]) => rx.test(status))?.[0] || 'open';
}
export const questOver = (entity) => ['done', 'failed'].includes(questState(entity));

/** An entry's unticked to-dos: [{ block, line, text, secret }], secret ones only for the GM. */
export function todosOf(entity, gm) {
  return (entity?.blocks || []).filter((b) => (b.kind === 'text' || b.kind === 'quote') && (gm || !b.secret))
    .flatMap((b) => openTodos(b.text).map(({ line, text }) => ({ block: b, line, text, secret: !!b.secret })));
}

const ORDER = ['active', 'open', 'rumor'];
/**
 * { quests: [{ entity, state, steps }], todos: [{ entity, items }] } for the
 * entries given. Quests under way come first; other entries by their last edit,
 * so this week's prep is on top. Players never get GM-only entries, secret
 * steps, or the to-dos of other entries, which are the GM's own prep.
 */
export function openThreads(entities, { gm = false } = {}) {
  const shown = [...entities].filter((e) => gm || !e.gmOnly);
  return {
    quests: shown.filter((e) => e.type === QUEST_TYPE && !questOver(e))
      .map((entity) => ({ entity, state: questState(entity), steps: todosOf(entity, gm) }))
      .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || compareNames(a.entity.name, b.entity.name)),
    todos: !gm ? [] : shown.filter((e) => e.type !== QUEST_TYPE)
      .map((entity) => ({ entity, items: todosOf(entity, true) })).filter((x) => x.items.length)
      .sort((a, b) => String(b.entity.updated || '').localeCompare(String(a.entity.updated || '')) || compareNames(a.entity.name, b.entity.name)),
  };
}
