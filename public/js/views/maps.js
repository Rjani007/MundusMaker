// Maps index: every entity that has a map attached, plus quick map creation.

import { el, toast } from '../util.js';
import { state, types, typeOf, visibleEntities, createEntity, saveEntity, scheduleWorldSave, worldPeriod } from '../state.js';
import { mapChoices, mapLabel, newMapFrom, renderThumbnail, hiddenOverlayLinkIds } from '../maps/mapcore.js';
import { mapReady } from '../maps/pictures.js';
import { mapFromPicture } from './picturepanel.js';
import { townEraOf, TOWN_ERAS } from '../period.js';

export function render(container) {
  const withMaps = visibleEntities().filter((e) => e.map);

  const cards = el('div', { class: 'map-cards' },
    withMaps.map((e) => {
      const canvas = el('canvas');
      const hiddenLinkIds = hiddenOverlayLinkIds(e.map, state.entities.values());
      setTimeout(() => mapReady(e.map).then(() => renderThumbnail(canvas, e.map, 480, { gm: state.gm, hiddenLinkIds })), 0);
      return el('a', { class: 'map-card', href: `#/map/${e.id}`, style: 'text-decoration:none;color:inherit' },
        canvas,
        el('div', { class: 'map-card-body' },
          el('div', {},
            el('span', { class: 'dot', style: `background:${typeOf(e).color};margin-right:8px` }),
            el('strong', {}, e.name),
            e.gmOnly && state.gm ? ' 🔒' : ''),
          el('div', { class: 'muted small' }, mapLabel(e.map))));
    }));

  const nameInput = el('input', { placeholder: 'Name (e.g. “Port Vellen”)', style: 'flex:1' });
  const own = () => kindSel.value === 'image';
  const kindSel = el('select', { 'aria-label': 'Kind of map', onchange: () => { makeBtn.textContent = own() ? 'Choose a picture…' : 'Generate'; } },
    mapChoices().map((c) => el('option', { value: c.value }, c.label)));
  const typeSel = el('select', {},
    Object.entries(types()).map(([key, t]) => el('option', { value: key, selected: key === 'location' }, t.label)));

  const createMap = async () => {
    let name = nameInput.value.trim(), map = null;
    if (own()) {
      // the picture comes first: its file name will do for a name
      const world = state.worldId;
      try {
        const made = await mapFromPicture();
        if (!made || state.worldId !== world) return;
        map = made.map; name ||= made.name || 'New map';
      } catch (err) { toast(err.message || 'The picture could not be stored.', 6000); return; }
    }
    if (!name) { nameInput.focus(); return; }
    const e = await createEntity(name, typeSel.value);
    e.map = map || newMapFrom(kindSel.value, state.world, worldPeriod());
    await saveEntity(e);
    location.hash = `#/map/${e.id}`;
  };

  const makeBtn = el('button', { class: 'primary', onclick: createMap }, 'Generate');

  container.append(el('div', { class: 'page wide', style: 'max-width:1200px;margin:0 auto' },
    el('h1', {}, 'Maps'),
    state.gm ? el('div', { class: 'card' },
      el('h3', {}, 'New map'),
      el('div', { class: 'row' },
        nameInput, kindSel,
        el('span', { class: 'muted small' }, 'as a new'), typeSel,
        makeBtn),
      el('div', { class: 'row', style: 'margin-top:8px' },
        el('label', { class: 'small' }, 'By default, towns opened from world and region maps are ',
          el('select', { 'aria-label': 'Era of towns opened from world and region maps', onchange: (ev) => {
            state.world.townEra = ev.target.value;
            scheduleWorldSave();
          } }, TOWN_ERAS.map((era) => el('option', { value: era, selected: townEraOf(state.world, worldPeriod()) === era }, era === '1920s' ? 'set in the 1920s' : era)))),
        el('span', { class: 'muted small' }, 'A world or region map can choose its own under “Towns opened here” in its Generator panel.')),
      el('div', { class: 'muted small', style: 'margin-top:6px' },
        'Maps are seeded — every map can be re-rolled, then edited by hand: paint terrain, carve dungeon rooms, plant a forest, drop markers and labels. Choose “Your own picture” to bring in a map you drew, bought or scanned. You can also attach a map to an existing entry from its page.')) : null,
    withMaps.length ? cards : el('div', { class: 'notice' },
      state.gm
        ? ['No maps yet — world, region, town, building, dungeon or outdoor place, each one generated from a seed. ',
           el('button', { class: 'small', onclick: () => nameInput.focus() }, 'Generate your first')]
        : ['No maps yet. Maps you make in GM view show up here.'])));
}
