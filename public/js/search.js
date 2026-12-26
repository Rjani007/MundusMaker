// Search over the open world, as the current view may see it (searchcore.js).

import { state, getEntity } from './state.js';
import { findIn } from './searchcore.js';
import { SHEET_SYSTEMS } from './sheets/sheetcore.js';

export const SEARCH_HINT = 'Searches names, tags, quick facts, text, statblocks, encounters, tables and sheets. Start with # to search tags only.';

const sheetText = (block) => SHEET_SYSTEMS[block.system]?.searchText(block.data);
const nameOf = (id) => { const target = getEntity(id); return target && (state.gm || !target.gmOnly) ? target.name : ''; };

/** { where, excerpt } when the entry matches, else null. */
export const findEntry = (entity, query) => findIn(entity, query, { gm: state.gm, sheetText, nameOf });
