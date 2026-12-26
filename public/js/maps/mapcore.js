// Shared map plumbing: kind registry, marker/label overlay (with GM-secret
// filtering), full renders for the editor, thumbnails, PNG and PDF export.

import { uid, el } from '../util.js';
import { hiddenOverlayLinkIds, overlayVisible, hiddenSpots, mapKey } from '../projection.js';
import { LANDFORMS } from './geography.js';
import { finishCartography, drawMapLegend } from './cartography.js';
import { WORLD_W, WORLD_H, WORLD_STYLES, defaultWorldParams, buildWorldModel, renderWorldBase, applyWorldStroke, applyWorldStrokes, traceClassicRivers } from './world.js';
import { EROSION_MODES, TERRAIN_BRUSHES } from './meshterrain.js';
import { TOWN_W, TOWN_H, defaultTownParams, buildTownModel, renderTownBase, computeWards, TOWN_LAYOUTS, TOWN_TERRAINS, TOWN_PAVINGS, TOWN_SEA_SIDES } from './town.js';
import {
  CELL, FLOOR, SOLID, DOOR, STAIR_DOWN, STAIR_UP, DUNGEON_STYLES,
  defaultDungeonParams, dungeonSize, dungeonGrid, dungeonLevels, gridToString, renderDungeonBase,
} from './dungeon.js';
import { REGION_W, REGION_H, defaultRegionParams, buildRegionModel, renderRegionBase, traceRivers, resolveRegionTerrainKey } from './region.js';
import { LANDS, LAYS, LANDMARKS, isCountry, paintCountry } from './countryside.js';
import { refreshCarve, keepTownPlaces } from './crossscale.js';
import { townEraOf, setEra } from '../period.js';
import { pictureSize, pictureModel, renderPictureBase, GRIDS, GRID_INKS } from './picturemap.js';
import { worldKeys, regionKeys, townKeys, dungeonKeys, buildingKeys, outdoorKeys, pictureKeys, hasKeys, resolveKeys, drawKeyBadges } from './mapkeys.js';
import { MODERN_LAYOUTS, MODERN_THEMES } from './moderntown.js';
import { YEARS, TWENTIES_TOWN, inTwenties } from './twenties.js';
import {
  INTERIOR_CELL, defaultInteriorParams, interiorSize, interiorLevels,
  buildInteriorModel, interiorGridToString, renderInteriorBase,
} from './interior.js';
import { isDungeonPlan, delveToString, arrangements, fitDelve, DELVE_STYLES, DELVE_STATES, DELVE_WATER } from './dungeonplans.js';
import { DELVE_LOOKS } from './dungeonart.js';
import { OUTDOOR_CODES, OUTDOOR_GROUNDS, OUTDOOR_TIMES, defaultOutdoorParams, outdoorParams, outdoorPlaces, fitOutdoor, outdoorToString, outdoorModel, paintSquare } from './outdoorplans.js';
import { renderOutdoorBase } from './outdoorart.js';
import { isBuildingPlan, planToString, buildingTypeGroups, floorChoices, fitBuilding, buildingHasEra } from './buildingplans.js';
import { placedPiece, drawPlacedPiece } from './pieces.js';
import { SURFACE_CELL } from './surfaces.js';

// battle-scale stamp kinds — building maps list these first, other kinds hide them
export const FURNITURE_STAMPS = ['table', 'chair', 'bed', 'hearth', 'altar', 'counter', 'barrel', 'chest'];


// Modern towns (1.9): GM-editable place and street names, like ward names.
// Overrides live in map.placeNames / map.streetNames, keyed by the generated
// order; blank keeps the generated name, and map keys keep their anchors.
function modernNamesPanel({ map, model, save, refreshBase, title }) {
  const row = (label, placeholder, value, store) => el('div', { class: 'param-row' }, el('label', {}, label), el('input', {
    type: 'text', value, placeholder, title: 'Leave it blank to use the generated name.',
    oninput: (ev) => { const v = ev.target.value.trim(); map[store] ??= {}; if (v) map[store][ev.target.dataset.i] = v; else delete map[store][ev.target.dataset.i]; save(); refreshBase(); },
  }));
  const wrap = el('div', {}, title); // the named buildings are in the editor's Landmarks list
  const streets = model?.streets || [];
  if (streets.length) {
    const list = el('details', {}, el('summary', {}, `Street names (${streets.length})`));
    streets.forEach((name, i) => { const r = row(name.replace(/ (Street|Avenue|Boulevard|Road|Drive|Lane|Court|Way|Place|Circle|Terrace)$/, ''), name, map.streetNames?.[i] || '', 'streetNames'); r.querySelector('input').dataset.i = i; list.append(r); });
    wrap.append(list);
  }
  wrap.append(el('div', { class: 'muted small', style: 'margin-top:4px' }, 'Names print on the map and in the PDF. Blank keeps the generated one.'));
  return wrap;
}

function mapTitlePanel({ map, readOnly, save, refreshBase }) {
  if (readOnly || map.params?.generation !== '1.8') return null;
  return el('div', {}, el('h3', {}, 'Map title'), el('div', { class: 'param-row' },
    el('label', {}, 'Title'), el('input', {
      type: 'text', value: map.params?.title || '', placeholder: 'Generated title', 'aria-label': 'Map title',
      title: 'Printed on the map. Leave blank to use the generated title.',
      oninput: ev => { (map.params ??= {}).title = ev.target.value; save(); refreshBase(); },
    })));
}

/*
 * Each kind describes its own editor declaratively (0.13):
 *   params: [{ key, label, type: 'slider'|'select'|'checkbox'|'number',
 *              min/max/step, options (value→label), numeric (select stores a
 *              Number), absent (the value DISPLAYED/read when the key is
 *              missing on an old map — distinct from defaults(), which only
 *              seeds newMap), confirmGrid (route through the discard-edits
 *              confirm), regeneratesSites (site-key prefixes that may be
 *              replaced, used by the link/edit warning), show(p) (row
 *              visibility), noRebuild (a setting that draws nothing: save
 *              it without rebuilding the map, and choosing `absent` removes
 *              the key), adjust(params, before) (settings that follow a
 *              choice, such as a building type's usual size), title }]
 *              options may be a function of params, and may return groups:
 *              [{ label, options }]
 *   tools:  [{ name, label, title }] — kind-specific paint tools
 *   siteKinds: generated or addable site panels shown by the editor
 *   keepPlaces(map, was, now): after a new layout, move what the GM gave the
 *           old model's places to the new one's; returns { names, links } lost
 *   paint:  'brush' (map.strokes + applyStroke) | 'grid' (map.grid +
 *           paintCell/cellSize) | undefined; rebuildAfterPaint(map) rebuilds
 *           the model when a grid gesture ends
 *   pictures: true for maps made of the GM's own picture files (pictures.js
 *           loads them; views/picturepanel.js chooses them); seedless: nothing
 *           is generated, so the editor offers no seed
 *   levelCount(map): how many floors (projection.js mapLevels names them)
 *   pieceCell: native pixels to a square, for kinds that take furniture and
 *           props (pieces.js) as placed objects
 *   clearEdits: { has(map), label, confirm, run(map) } — the reset button
 * The editor renders all of this generically; adding a kind means writing a
 * generator module and one registry entry, not another if/else chain.
 */
export const MAP_KINDS = {
  world: {
    worker: true,
    label: 'World map',
    size: () => [WORLD_W, WORLD_H],
    defaults: defaultWorldParams,
    buildModel: buildWorldModel,
    keys: worldKeys, // map keys (1.9): notes on settlements
    keyPlaces: 'a settlement',
    renderBase: renderWorldBase,
    labelStyle: 'light',
    extraPanel: mapTitlePanel,
    siteKinds: ['region', 'settlement'],
    // the terrain style (1.9.1) as its own entry in the new-map menu
    variants: [{ key: 'terrain', label: 'Terrain world map (mapgen4-style)', params: { style: 'terrain' } }],
    params: [
      // absent = 'classic': every world map made before 0.13 keeps its exact look
      { key: 'style', label: 'Style', type: 'select', options: WORLD_STYLES, absent: 'classic',
        regeneratesSites: ['nation:', 'world:'],
        title: 'Classic is the original painted relief; Atlas adds climate, coast ink, lakes, nations and named settlements' },
      { key: 'water', label: 'Sea level', type: 'slider', min: 0.36, max: 0.64, step: 0.01, absent: 0.5,
        regeneratesSites: ['nation:', 'world:'] },
      { key: 'scale', label: 'Zoom out', type: 'slider', min: 1.5, max: 6, step: 0.25, absent: 3,
        regeneratesSites: ['nation:', 'world:'] },
      { key: 'rivers', label: 'Rivers', type: 'slider', min: 0, max: 14, step: 1, absent: 6,
        regeneratesSites: ['world:'] },
      { key: 'island', label: 'Island', type: 'checkbox', absent: false,
        show: (p) => p.generation !== '1.8' || p.style !== 'atlas',
        regeneratesSites: ['nation:', 'world:'] },
      { key: 'nations', label: 'Nations', type: 'slider', min: 0, max: 7, step: 1, absent: 3,
        regeneratesSites: ['nation:', 'world:'],
        show: (p) => ['atlas', 'terrain'].includes(p.style || 'classic') },
      { key: 'settlements', label: 'Settlements', type: 'checkbox', absent: true,
        regeneratesSites: ['world:'],
        show: (p) => ['atlas', 'terrain'].includes(p.style || 'classic') },
      { key: 'labels', label: 'Auto labels', type: 'checkbox', absent: true,
        show: (p) => ['atlas', 'terrain'].includes(p.style || 'classic') },
      // terrain style: how much rain the wind carries inland
      { key: 'rain', label: 'Rainfall', type: 'slider', min: 0, max: 1, step: 0.05, absent: 0.5,
        regeneratesSites: ['nation:', 'world:'], show: (p) => p.style === 'terrain',
        title: 'Wetter worlds grow greener and carry more rivers; drier ones turn to steppe and desert.' },
      { key: 'erosion', label: 'Erosion', type: 'select', options: EROSION_MODES, absent: 'none',
        regeneratesSites: ['nation:', 'world:'], show: (p) => p.style === 'terrain',
        title: 'Rain & sediment cuts gullies and fills valleys with silt; river networks carve valleys along branching rivers and leave ridges between them.' },
      { key: 'erosionAmount', label: 'Erosion strength', type: 'slider', min: 0.1, max: 1, step: 0.05, absent: 0.6,
        regeneratesSites: ['nation:', 'world:'], show: (p) => p.style === 'terrain' && (p.erosion || 'none') !== 'none' },
    ],
    tools: [
      { name: 'raise', label: '⛰ Raise', title: 'Brush: raise terrain' },
      { name: 'lower', label: '🌊 Lower', title: 'Brush: lower terrain' },
      // terrain style: mapgen4-style brushes that paint the land
      // toward a kind of ground rather than up or down. `sign` keeps a stroke
      // meaningful (up or down) if the map later switches to another style.
      ...TERRAIN_BRUSHES.map(({ t, label, title, sign }) => ({ name: `terrain-${t}`, label, title, sign, stroke: { t }, show: (p) => p.style === 'terrain' })),
    ],
    paint: 'brush',
    applyStroke: applyWorldStroke,
    applyStrokes: applyWorldStrokes,
    // terrain maps re-place settlements and rerun erosion after each gesture,
    // like 1.8 maps, whatever their generation
    rebuildAfterBrush: (map) => map.params?.style === 'terrain',
    clearEdits: {
      has: (map) => !!map.strokes?.length,
      label: 'Clear terrain edits',
      confirm: 'Undo all terrain brush edits?',
      run: (map) => { map.strokes = []; },
    },
    // parent-geography facts for townParamsForSettlement — the editor calls
    // this instead of branching on map.kind. Classic worlds trace their
    // rivers on demand (pure, same ':rivers' stream the render uses).
    drillContext: (map, model) => ({
      rivers: model?.rivers
        || (model ? traceClassicRivers(model, map.seed, map.params?.rivers ?? 6) : []),
      lakes: model?.lakes || [],
    }),
  },
  region: {
    worker: true,
    label: 'Region map',
    size: () => [REGION_W, REGION_H],
    // new maps get the rich countryside; `land` is read straight from the map,
    // so older regions, which lack it, keep the drawing they always had
    defaults: () => ({ ...defaultRegionParams(), land: 'rich', lay: 'auto', woods: 0.5, hexNumbers: true }),
    buildModel: buildRegionModel,
    keys: regionKeys, // notes on settlements, landmarks and hexes
    keyPlaces: 'a settlement, a landmark, the name of a wood or river or, with the hex grid on, a hex',
    journeys: true, // the journey planner routes over roads and ferries (journey.js)
    renderBase: renderRegionBase,
    labelStyle: 'dark',
    siteKinds: ['settlement', 'landmark', 'feature'],
    // what a GM may add by hand; null where every landmark looks the same
    landmarkKinds: (map) => (isCountry(map) ? Object.fromEntries(Object.entries(LANDMARKS)
      .filter(([, k]) => k[map.params.era === 'modern' ? 'new' : 'old']).map(([key, k]) => [key, k.label])) : null),
    legendFor: (map) => (isCountry(map) ? ['Solid line · Road', 'Dashed line · Track', 'Dotted line · Ferry', ...(map.params.era === 'modern' ? ['Crossed line · Railway'] : [])] : null),
    params: [
      { key: 'land', label: 'Countryside', type: 'select', absent: 'plain', options: LANDS, show: (p) => p.generation === '1.8',
        regeneratesSites: ['region:', 'landmark:', 'feature:'],
        title: 'The newer countryside has forests, hills, marshes, named places and landmarks that suit their ground.' },
      { key: 'lay', label: 'Lay of the land', type: 'select', absent: 'auto', options: LAYS, show: (p) => p.land === 'rich' && p.lay !== 'world',
        regeneratesSites: ['region:', 'landmark:', 'feature:'],
        title: 'What kind of country this is. “Surprise me” chooses one from the seed.' },
      { key: 'terrain', label: 'Terrain', type: 'select', absent: 'auto', show: (p) => p.land !== 'rich',
        options: { auto: 'Surprise me', green: 'Green lowlands', harsh: 'Harsh moors', cold: 'Cold north', arid: 'Arid badlands' },
        title: 'The province palette. “Surprise me” chooses one from the seed.' },
      // in the rich countryside the climate decides what grows and flows, too
      { key: 'terrain', label: 'Climate', type: 'select', absent: 'auto', show: (p) => p.land === 'rich',
        options: { auto: 'Surprise me', green: 'Green lowlands', harsh: 'Harsh moors', cold: 'Cold north', arid: 'Arid badlands' },
        regeneratesSites: ['landmark:', 'feature:'],
        title: 'What grows here and how many rivers run. “Surprise me” chooses one from the seed.' },
      { key: 'era', label: 'Period', type: 'select', absent: 'historical', show: (p) => p.land === 'rich',
        options: { historical: 'Fantasy or historical', modern: '1920s to today' },
        regeneratesSites: ['region:', 'landmark:', 'feature:'],
        title: 'The later period has real-world names, a railway, and farms, mills and sanatoriums among the landmarks.' },
      { key: 'relief', label: 'Relief', type: 'slider', min: 0.2, max: 0.9, step: 0.05, absent: 0.5,
        regeneratesSites: ['region:', 'landmark:', 'feature:'] },
      // max matches the world sea-level slider so a carved high-sea region
      // can hold the water level its parent actually has
      { key: 'water', label: 'Water', type: 'slider', min: 0.2, max: 0.64, step: 0.01, absent: 0.35,
        regeneratesSites: ['region:', 'landmark:', 'feature:'] },
      { key: 'woods', label: 'Forests', type: 'slider', min: 0, max: 1, step: 0.05, absent: 0.5, show: (p) => p.land === 'rich',
        regeneratesSites: ['landmark:', 'feature:'], title: 'How much of the land is wooded. The Forest and Clear trees brushes change it by hand.' },
      { key: 'settlements', label: 'Settlements', type: 'slider', min: 1, max: 9, step: 1, absent: 4,
        regeneratesSites: ['region:', 'landmark:'] },
      { key: 'landmarks', label: 'Landmarks', type: 'slider', min: 0, max: 6, step: 1, absent: 3, show: (p) => p.land !== 'rich',
        regeneratesSites: ['landmark:'] },
      { key: 'landmarks', label: 'Landmarks', type: 'slider', min: 0, max: 14, step: 1, absent: 3, show: (p) => p.land === 'rich',
        regeneratesSites: ['landmark:'] },
      { key: 'roads', label: 'Roads', type: 'checkbox', absent: true },
      { key: 'hexes', label: 'Hex grid', type: 'checkbox', absent: false,
        title: 'A travel-scale hex overlay for counting distance' },
      { key: 'hexNumbers', label: 'Hex numbers', type: 'checkbox', absent: false, show: (p) => p.land === 'rich' && !!p.hexes,
        title: 'Number every hex, as in the GM’s key.' },
      { key: 'labels', label: 'Auto labels', type: 'checkbox', absent: true },
    ],
    tools: [
      { name: 'raise', label: '⛰ Raise', title: 'Brush: raise terrain' },
      { name: 'lower', label: '🌊 Lower', title: 'Brush: lower terrain' },
      // `w` is woods in or out; builds without it leave the ground alone
      { name: 'forest', label: '🌲 Forest', title: 'Brush: plant trees', sign: 0, stroke: { w: 0.5 }, show: (p) => p.land === 'rich' },
      { name: 'clear', label: '🪓 Clear trees', title: 'Brush: clear trees', sign: 0, stroke: { w: -0.5 }, show: (p) => p.land === 'rich' },
    ],
    paint: 'brush',
    applyStroke: (model, stroke) => (model.land === 'rich' ? paintCountry : applyWorldStroke)(model, stroke),
    clearEdits: {
      has: (map) => !!map.strokes?.length,
      label: 'Clear terrain edits',
      confirm: 'Undo all terrain brush edits?',
      run: (map) => { map.strokes = []; },
    },
    drillContext: (map, model) => ({
      rivers: model ? traceRivers(model, map.seed) : [],
      regionTerrain: resolveRegionTerrainKey(map),
    }),
    // Explicit only: region maps remain frozen until the GM asks to refresh
    // the saved crop from its parent. The stored window stays fixed.
    refreshFromParent({ map, parentModel, drillContext }) {
      const carve = refreshCarve(parentModel, map.carve, drillContext);
      if (!carve) return false;
      map.carve = carve;
      (map.params ??= {}).water = Math.max(0.2, Math.min(0.64, carve.water));
      return true;
    },
    // the big faint title is a render-level override (params.title) — the
    // generated name still costs its draw, so renaming reshuffles nothing
    extraPanel({ map, model, readOnly, save, refreshBase, refreshFromParent }) {
      if (readOnly) return null;
      const wrap = el('div', {},
        el('h3', {}, 'Region name'),
        el('div', { class: 'param-row' },
          el('label', {}, 'Title'),
          el('input', {
            type: 'text', value: map.params?.title || '', placeholder: model?.title || 'Generated name',
            title: 'Rename the region. This title appears on the map and in the PDF. Leave it blank to use the generated name.',
            oninput: (ev) => {
              (map.params ??= {}).title = ev.target.value;
              save();
              refreshBase();
            },
          })));
      if (map.parentId && map.carve?.wx0 != null && refreshFromParent) {
        wrap.append(
          el('h3', {}, 'Terrain source'),
          el('div', { class: 'muted small', style: 'margin-bottom:6px' },
            'This region uses a saved crop of its parent world. Refresh it when the world terrain or sea level changes.'),
          el('button', {
            class: 'ghost',
            title: 'Read the same area from the parent world again',
            onclick: async (ev) => {
              const button = ev.currentTarget;
              button.disabled = true;
              try { await refreshFromParent(); } finally { button.disabled = false; }
            },
          }, 'Refresh terrain from world'));
      }
      return wrap;
    },
  },
  town: {
    label: 'Town map',
    size: () => [TOWN_W, TOWN_H],
    defaults: defaultTownParams,
    buildModel: buildTownModel,
    keys: townKeys, // notes on landmark buildings
    keyPlaces: 'a landmark',
    siteKinds: ['landmark'],
    keepPlaces: keepTownPlaces,
    populate: true, // people and places per district (1.8 and modern towns; populate.js)
    // new-map choices beyond the plain kind (1.9): a modern town is a town map
    // whose params carry era: 'modern'
    variants: [{ key: 'twenties', label: '1920s town map', params: TWENTIES_TOWN },
      { key: 'modern', label: 'Modern town map', params: { era: 'modern' } },
      // the tensor-field city (1.9.1) as its own entry in the new-map menu
      { key: 'metro', label: 'Modern city map (tensor-field streets)', params: { era: 'modern', modernLayout: 'tensor', size: 4 } }],
    legendFor: (map) => (map.params?.era !== 'modern' ? null : [
      ...(map.params.modernTheme === 'atlas' ? ['Pink brick · Yellow wood · Blue stone', 'Strong colors · Landmarks', 'Black ticked line · Railway']
        : ['Gold roads · Arterials', 'Dashed gray line · Railway', 'Orange buildings · Landmarks']),
      ...(inTwenties(map.params) ? ['Thin ticked line · Streetcar'] : [])]),
    renderBase: renderTownBase,
    labelStyle: 'dark',
    params: [
      { key: 'layout', label: 'Layout', type: 'select', options: TOWN_LAYOUTS, absent: 'auto',
        title: 'The overall shape of the settlement. “Surprise me” picks one from the seed.' },
      { key: 'seaSide', label: 'Sea side', type: 'select', options: TOWN_SEA_SIDES, absent: 'south',
        show: (p) => (p.layout || 'auto') === 'coastal',
        title: 'Which edge of the map faces the sea. Existing coastal maps default to south.' },
      { key: 'size', label: 'Size', type: 'select', numeric: true, absent: 2,
        options: { 1: 'Hamlet', 2: 'Village', 3: 'Town', 4: 'City', 5: 'Metropolis' } },
      { key: 'density', label: 'Density', type: 'slider', min: 0.4, max: 1.6, step: 0.1, absent: 1 },
      // maps from before themes existed default to their original look
      { key: 'terrain', label: 'Terrain', type: 'select', options: TOWN_TERRAINS, absent: 'parchment',
        title: 'The surrounding terrain changes the colors only. “Surprise me” chooses from the seed.' },
      { key: 'paving', label: 'Streets', type: 'select', options: TOWN_PAVINGS, absent: 'dirt',
        title: 'Dirt lanes, cobblestones, or grand flagstone avenues. “Auto” paves by settlement size.' },
      { key: 'walls', label: 'Walls', type: 'checkbox', absent: false },
      { key: 'wards', label: 'Wards', type: 'checkbox', absent: false,
        title: 'Tint and name the town’s quarters without moving any buildings.' },
      // river is implied by riverside and replaced by the sea for coastal
      { key: 'river', label: 'River', type: 'checkbox', absent: false,
        show: (p) => !['coastal', 'riverside'].includes(p.layout || 'auto') },
    ],
    // GM-editable ward names: overrides live in map.wardNames (plain data, so
    // thumbnails, PNG exports and the PDF all pick them up), keyed by the
    // ward's index in computeWards' deterministic order. Blank = generated name.
    extraPanel({ map, model, readOnly, save, refreshBase }) {
      const title = mapTitlePanel({ map, readOnly, save, refreshBase });
      if (map.params?.era === 'modern') return readOnly ? title : modernNamesPanel({ map, model, save, refreshBase, title });
      if (!map.params?.wards || readOnly) return title;
      const wards = computeWards(model, map.seed);
      if (!wards.length) return title;
      const wrap = el('div', {}, title, el('h3', {}, 'Wards'));
      wards.forEach((w, i) => {
        wrap.append(el('div', { class: 'param-row' },
          el('label', {}, `Ward ${i + 1}`),
          el('input', {
            type: 'text', value: map.wardNames?.[i] || '', placeholder: w.name,
            title: 'Rename this ward. Leave it blank to use the generated name.',
            oninput: (ev) => {
              const v = ev.target.value.trim();
              map.wardNames ??= {};
              if (v) map.wardNames[i] = v;
              else delete map.wardNames[i];
              save();
              refreshBase();
            },
          })));
      });
      wrap.append(el('div', { class: 'muted small', style: 'margin-top:4px' },
        'Names print on the map and in the PDF. Blank keeps the generated one.'));
      return wrap;
    },
  },
  interior: {
    label: 'Building map',
    size: interiorSize,
    defaults: defaultInteriorParams,
    buildModel: buildInteriorModel,
    renderBase: renderInteriorBase,
    keys: buildingKeys, // notes on rooms
    keyPlaces: 'a room',
    numberedRooms: isBuildingPlan,
    labelStyle: (map) => (isBuildingPlan(map) ? 'dark' : 'light'),
    pieceCell: INTERIOR_CELL,
    // 1920s and later, for games set there; the type is picked in the editor
    variants: [{ key: 'modern', label: 'Modern building map', params: { building: 'house', era: 'modern' } }],
    params: [
      // absent = 'corridor': building maps made before real floor plans keep
      // the layout they have, painted walls and all
      { key: 'plan', label: 'Floor plan', type: 'select', absent: 'corridor', confirmGrid: true, show: (p) => p.generation === '1.8',
        options: { building: 'Real rooms and floors', corridor: 'One corridor (older)' }, adjust: fitBuilding,
        title: 'Real rooms and floors lays each building type out properly, with upper floors, cellars, stairs, windows and furniture.' },
      { key: 'building', label: 'Building', type: 'select', absent: 'tavern', confirmGrid: true, adjust: fitBuilding,
        options: (p) => (isBuildingPlan({ params: p }) ? buildingTypeGroups()
          : { tavern: 'Tavern', inn: 'Inn', keep: 'Keep', temple: 'Temple', shop: 'Shop', house: 'House', manor: 'Manor', workshop: 'Workshop' }) },
      { key: 'era', label: 'Period', type: 'select', absent: 'historical', confirmGrid: true,
        options: { historical: 'Fantasy or historical', modern: '1920s to today' }, show: (p) => isBuildingPlan({ params: p }) && buildingHasEra(p),
        title: 'Modern buildings have bathrooms, stoves and sinks instead of privies and hearth kitchens.' },
      { key: 'floors', label: 'Floors', type: 'select', numeric: true, absent: 1, options: floorChoices, show: (p) => isBuildingPlan({ params: p }),
        title: 'Each floor gets its own map, joined by stairs. Adding one never changes the others.' },
      { key: 'cols', label: 'Columns', type: 'number', min: 16, max: 48, absent: 24, confirmGrid: true },
      { key: 'rows', label: 'Rows', type: 'number', min: 12, max: 36, absent: 16, confirmGrid: true },
      // furniture is draw-time only — toggling never touches a painted grid
      { key: 'furnished', label: 'Furnished', type: 'checkbox', absent: true },
      { key: 'grounds', label: 'Grounds', type: 'checkbox', absent: true, show: (p) => isBuildingPlan({ params: p }),
        title: 'Trees, carts and other things outside the walls' },
    ],
    tools: [
      { name: 'floor', label: '⬜ Floor' },
      { name: 'wall', label: '⬛ Wall' },
      { name: 'door', one: true, label: '🚪 Door' },
      { name: 'window', one: true, label: '🪟 Window' },
      { name: 'outside', label: '🌿 Outside', title: 'Open ground outside the walls', show: (p) => isBuildingPlan({ params: p }) },
      { name: 'stairup', one: true, label: '⇧ Stairs', title: 'Stairs up to the floor above', show: (p) => isBuildingPlan({ params: p }) },
      { name: 'stairdown', one: true, label: '⇩ Stairs', title: 'Stairs down to the floor below', show: (p) => isBuildingPlan({ params: p }) },
      { name: 'secretdoor', one: true, label: '🔒 Secret door', title: 'You see a secret door; players see plain wall, and rooms only it leads to stay hidden from them', show: (p) => isBuildingPlan({ params: p }) },
    ],
    paint: 'grid',
    cellSize: INTERIOR_CELL,
    paintCell(map, model, cx, cy, tool) {
      if (cx < 0 || cy < 0 || cx >= model.cols || cy >= model.rows) return false;
      // interior codes: 0 solid, 1 floor, 2 door, 3 window; real plans add
      // 4 stairs down, 5 stairs up, 6 outside, 7 secret door
      const val = { floor: 1, wall: 0, door: 2, window: 3, stairdown: 4, stairup: 5, outside: 6, secretdoor: 7 }[tool] ?? 0;
      const i = cy * model.cols + cx;
      if (model.grid[i] === val) return false;
      model.grid[i] = val;
      const str = model.plan === 'building' ? planToString(model.grid, model.cols, model.rows) : interiorGridToString(model.grid, model.cols, model.rows);
      if (!model.level) map.grid = str;
      else (map.grids ??= [])[model.level] = str;
      return true;
    },
    rebuildAfterPaint: isBuildingPlan, // rooms, furniture and stairs follow the walls
    gridKind: true,
    levelCount: interiorLevels,
    legendFor: (map) => (isBuildingPlan(map) ? ['Thin bar · Door', 'Blue line · Window', 'Arrow · Stairs'] : null),
    stampKinds: [...FURNITURE_STAMPS, 'ruin', 'camp'],
    clearEdits: {
      has: (map) => !!map.grid || (map.grids || []).some(Boolean),
      label: 'Reset painted edits',
      confirm: 'Discard painted edits on every floor and return to the generated layout?',
      run: (map) => { map.grid = null; map.grids = null; },
    },
  },
  // encounter-scale maps of places outside (outdoorplans.js)
  outdoor: {
    label: 'Outdoor map',
    size: (map) => { const { cols, rows } = outdoorParams(map.params); return [cols * SURFACE_CELL, rows * SURFACE_CELL]; },
    defaults: defaultOutdoorParams,
    buildModel: outdoorModel,
    renderBase: (map, model, scale = 1, show = {}) => renderOutdoorBase(model || outdoorModel(map), scale, { ...show, coords: !!map.params.coords }, SURFACE_CELL),
    keys: outdoorKeys, // notes on named spots, or on any square
    keyPlaces: 'a named spot or any square',
    numberedRooms: true,
    numbered: 'place',
    labelStyle: 'dark',
    pieceCell: SURFACE_CELL,
    oneGeneration: true, // there is no older look to keep
    variants: [{ key: 'modern', label: 'Modern outdoor map', params: { place: 'street', era: 'modern' } }],
    params: [
      { key: 'place', label: 'Place', type: 'select', absent: 'forestroad', confirmGrid: true, options: outdoorPlaces },
      { key: 'era', label: 'Period', type: 'select', absent: 'historical', confirmGrid: true, adjust: fitOutdoor,
        options: { historical: 'Fantasy or historical', modern: '1920s to today' }, title: 'Modern places have cars, lampposts and flat roofs, and add a rail yard.' },
      { key: 'ground', label: 'Ground', type: 'select', absent: 'auto', options: OUTDOOR_GROUNDS, title: 'The season or soil. It recolors the map and changes its trees; nothing moves.' },
      { key: 'time', label: 'Time of day', type: 'select', absent: 'day', options: OUTDOOR_TIMES, title: 'At dusk and by night fires, lamps and doorways give light. Nothing moves.' },
      { key: 'trees', label: 'Trees', type: 'slider', min: 0, max: 1, step: 0.05, absent: 0.5, confirmGrid: true },
      { key: 'cols', label: 'Columns', type: 'number', min: 20, max: 64, absent: 40, confirmGrid: true },
      { key: 'rows', label: 'Rows', type: 'number', min: 16, max: 48, absent: 28, confirmGrid: true, title: 'More rows than columns gives an upright map.' },
      { key: 'furnished', label: 'Things standing about', type: 'checkbox', absent: true },
      { key: 'coords', label: 'Square names', type: 'checkbox', absent: false, title: 'Letters across the top and numbers down the side, to call out squares at the table' },
    ],
    tools: [
      { name: 'ground', label: '🌱 Open' },
      { name: 'trees', label: '🌲 Trees' },
      { name: 'brush', label: '🌿 Rough', title: 'Undergrowth, rubble or loose stone: slow going' },
      { name: 'rock', label: '🪨 Rock', title: 'Crags nobody can walk through' },
      { name: 'high', label: '⛰ High', title: 'Higher ground, with a ledge round it. A road or rough ground makes a way up.' },
      { name: 'shallow', label: '💧 Shallow', title: 'Water you can wade through' },
      { name: 'deep', label: '🌊 Deep', title: 'Water you have to swim' },
      { name: 'road', label: '🛤 Road' },
      { name: 'paving', label: '⬜ Paving' },
      { name: 'field', label: '🌾 Field' },
      { name: 'wall', label: '🧱 Wall' },
      { name: 'building', label: '🏠 Building', title: 'A roof seen from above' },
    ],
    paint: 'grid',
    cellSize: SURFACE_CELL,
    paintCell(map, model, cx, cy, tool) {
      if (cx < 0 || cy < 0 || cx >= model.cols || cy >= model.rows) return false;
      if (!paintSquare(model, cx, cy, OUTDOOR_CODES[tool] ?? 0)) return false;
      map.grid = outdoorToString(model.grid, model.cols, model.rows);
      return true;
    },
    rebuildAfterPaint: () => true,
    gridKind: true,
    legendFor: () => ['Short strokes · A drop', 'Bushes or stones · Slow going', 'Dark water · Deep'],
    stampKinds: [...FURNITURE_STAMPS, 'ruin', 'camp'],
    clearEdits: {
      has: (map) => !!map.grid,
      label: 'Reset painted edits',
      confirm: 'Discard painted edits and return to the generated layout?',
      run: (map) => { map.grid = null; },
    },
  },
  dungeon: {
    label: 'Dungeon map',
    size: (map) => dungeonSize(map),
    defaults: defaultDungeonParams,
    buildModel: (map, level = 0) => ({ ...dungeonGrid(map, level), level }),
    renderBase: renderDungeonBase,
    keys: dungeonKeys, // notes on rooms
    keyPlaces: 'a room',
    numberedRooms: true, // exports offer room numbers on player images (baseAnnotations)
    labelStyle: (map) => (isDungeonPlan(map) && map.params.look === 'paper' ? 'dark' : 'light'),
    pieceCell: CELL,
    params: [
      // absent = 'plain': dungeons made before the furnished plans keep the
      // layout they have, painted walls and all
      { key: 'plan', label: 'Layout', type: 'select', absent: 'plain', confirmGrid: true, show: (p) => p.generation === '1.8', adjust: fitDelve,
        options: { full: 'Varied and furnished', plain: 'Plain (older)' },
        title: 'Varied and furnished gives every style several layouts, rooms with a purpose, hidden rooms, water and matching stairs.' },
      { key: 'style', label: 'Style', type: 'select', options: (p) => (isDungeonPlan({ params: p }) ? DELVE_STYLES : DUNGEON_STYLES), absent: 'rooms', confirmGrid: true, adjust: fitDelve,
        title: 'Built rooms, natural caverns, a crypt, a temple, mine workings, sewers or a prison' },
      { key: 'arrange', label: 'Arrangement', type: 'select', absent: 'auto', options: arrangements, confirmGrid: true, show: (p) => isDungeonPlan({ params: p }),
        title: 'How the rooms are laid out. Surprise me picks one from the seed, and another for each level below.' },
      { key: 'state', label: 'Condition', type: 'select', absent: 'old', options: DELVE_STATES, confirmGrid: true, show: (p) => isDungeonPlan({ params: p }),
        title: 'In use is swept and lit; an abandoned place gathers webs and dust; a ruin has fallen in here and there.' },
      { key: 'water', label: 'Water', type: 'select', absent: 'some', options: DELVE_WATER, confirmGrid: true, show: (p) => isDungeonPlan({ params: p }) },
      { key: 'look', label: 'Look', type: 'select', absent: 'stone', options: DELVE_LOOKS, show: (p) => isDungeonPlan({ params: p }),
        title: 'Ink on paper saves ink when you print the map' },
      { key: 'cols', label: 'Columns', type: 'number', min: 16, max: 70, absent: 42, confirmGrid: true },
      { key: 'rows', label: 'Rows', type: 'number', min: 12, max: 50, absent: 27, confirmGrid: true },
      { key: 'levels', label: 'Levels', type: 'number', min: 1, max: 5, absent: 1,
        title: 'Floors below the first. Stairs are carved between freshly generated levels; painted levels keep your own stairs.' },
      { key: 'rooms', label: 'Rooms', type: 'slider', min: 3, max: 18, step: 1, absent: 9, confirmGrid: true,
        show: (p) => isDungeonPlan({ params: p }) || (p.style || 'rooms') === 'rooms' },
      { key: 'loops', label: 'Loops', type: 'slider', min: 0, max: 1, step: 0.05, absent: 0.25, confirmGrid: true,
        show: (p) => isDungeonPlan({ params: p }) || (p.style || 'rooms') === 'rooms', title: 'How often there is a second way round' },
      { key: 'vaults', label: 'Hidden rooms', type: 'checkbox', absent: true, confirmGrid: true, show: (p) => isDungeonPlan({ params: p }),
        title: 'A room or two behind a secret door. Players see plain rock until you paint the door open.' },
      { key: 'furnished', label: 'Furnished', type: 'checkbox', absent: true, show: (p) => isDungeonPlan({ params: p }) },
    ],
    tools: [
      { name: 'floor', label: '⬜ Floor' },
      { name: 'wall', label: '⬛ Wall' },
      { name: 'door', one: true, label: '🚪 Door' },
      { name: 'stairdown', one: true, label: '⇩ Stairs', title: 'Stairs down to the next level' },
      { name: 'stairup', one: true, label: '⇧ Stairs', title: 'Stairs up to the level above' },
      { name: 'water', label: '💧 Water', show: (p) => isDungeonPlan({ params: p }) },
      { name: 'chasm', label: '🕳 Chasm', title: 'A drop nobody can walk across', show: (p) => isDungeonPlan({ params: p }) },
      { name: 'secretdoor', one: true, label: '🔒 Secret door', title: 'You see a secret door; players see plain rock, and rooms only it leads to stay hidden from them', show: (p) => isDungeonPlan({ params: p }) },
    ],
    paint: 'grid',
    cellSize: CELL,
    paintCell(map, model, cx, cy, tool) {
      if (cx < 0 || cy < 0 || cx >= model.cols || cy >= model.rows) return false;
      // the last three are the furnished plans' own (dungeonsite.js codes)
      const val = { floor: FLOOR, wall: SOLID, stairdown: STAIR_DOWN, stairup: STAIR_UP, secretdoor: 5, water: 6, chasm: 7 }[tool] ?? DOOR;
      const i = cy * model.cols + cx;
      if (model.grid[i] === val) return false;
      model.grid[i] = val;
      const str = (model.plan === 'delve' ? delveToString : gridToString)(model.grid, model.cols, model.rows);
      // level 1 lives in map.grid exactly as it always has; deeper floors in map.grids[n]
      if (!model.level) map.grid = str;
      else { (map.grids ??= [])[model.level] = str; }
      return true;
    },
    rebuildAfterPaint: isDungeonPlan, // rooms, furniture and stairs follow the walls
    gridKind: true,
    levelCount: dungeonLevels,
    legendFor: (map) => (isDungeonPlan(map) ? ['Bar across a gap · Door', 'Arrow · Stairs'] : null),
    clearEdits: {
      has: (map) => !!map.grid || (map.grids || []).some(Boolean),
      label: 'Reset painted edits',
      confirm: 'Discard painted edits on every level and return to the generated layout?',
      run: (map) => { map.grid = null; map.grids = null; },
    },
  },
  // last in every list: a map the GM already has, as a picture (picturemap.js)
  image: {
    label: 'Your own picture',
    pictures: true,
    seedless: true,
    oneGeneration: true,
    size: pictureSize,
    defaults: () => ({ grid: 'none', across: 30 }),
    buildModel: pictureModel,
    keys: pictureKeys,
    keyPlaces: 'anywhere on the picture',
    renderBase: renderPictureBase,
    labelStyle: 'dark',
    params: [
      { key: 'grid', label: 'Grid', type: 'select', absent: 'none', options: GRIDS, title: 'A grid drawn over the picture, for you and for players.' },
      { key: 'across', label: 'How many across', type: 'number', min: 2, max: 300, step: 1, absent: 30, show: (p) => GRIDS[p.grid] && p.grid !== 'none', title: 'How many squares or hexes fit across the picture. To match a grid already in the picture, count its squares.' },
      { key: 'gridX', label: 'Slide right', type: 'slider', min: 0, max: 1, step: 0.02, absent: 0, show: (p) => GRIDS[p.grid] && p.grid !== 'none' },
      { key: 'gridY', label: 'Slide down', type: 'slider', min: 0, max: 1, step: 0.02, absent: 0, show: (p) => GRIDS[p.grid] && p.grid !== 'none' },
      { key: 'gridInk', label: 'Grid lines', type: 'select', absent: 'dark', options: GRID_INKS, show: (p) => GRIDS[p.grid] && p.grid !== 'none' },
    ],
  },
};

for (const [key,def] of Object.entries(MAP_KINDS)) {
  if (!def.oneGeneration) def.params.unshift({key:'generation',label:'Generation',type:'select',absent:'legacy',options:{legacy:'Original generation','1.8':'1.8 · improved generation'},confirmGrid:true,regeneratesSites:['world:','nation:','region:','landmark:','feature:']});
  def.params.push(
    {key:'cartography',label:'Print style',type:'select',absent:'original',options:{original:'Original colors',parchment:'Parchment',atlas:'Clean atlas',ink:'Ink saving'}},
    ...(def.pictures ? [] : [{key:'legend',label:'Map legend',type:'checkbox',absent:false}]),
    {key:'distance',label:'Map width',type:'number',absent:0,min:0,max:100000,title:'Set the distance across the full map width. Zero hides the scale bar.'},
    {key:'units',label:'Distance unit',type:'select',absent:'km',options:{km:'Kilometers',mi:'Miles',m:'Meters',ft:'Feet'},show:p=>Number(p.distance)>0});
  def.legend = key==='world'?['Settlement symbols · Towns & capitals','Dashed boundary · Nation','Blue line · River']:key==='region'?['Settlement & landmark symbols','Dashed road   Dotted ferry','Paired bars · River crossing']:key==='town'?['Colored roofs · District uses','Heavy roads · Main streets','Brown jetties · Docks']:['D · Door','Number · Room','Stair arrows · Floor connection'];
}
MAP_KINDS.world.params.splice(2,0,
  {key:'landform',label:'Landform',type:'select',options:LANDFORMS,absent:'continents',show:p=>(p.generation==='1.8'&&p.style==='atlas')||p.style==='terrain',regeneratesSites:['world:','nation:']},
  {key:'ruggedness',label:'Mountain chains',type:'slider',min:.1,max:1,step:.1,absent:.7,show:p=>p.generation==='1.8'||p.style==='terrain',regeneratesSites:['world:','nation:']},
  {key:'wind',label:'Moisture from',type:'select',absent:'west',options:{west:'West',east:'East'},show:p=>p.generation==='1.8'||p.style==='terrain'});
MAP_KINDS.town.params.splice(1,0,{key:'character',label:'Town character',type:'select',absent:'market',options:{market:'Market town',hill:'Hill town',fortified:'Fortified settlement'},show:p=>p.generation==='1.8',confirmGrid:false});
MAP_KINDS.town.params.splice(2,0,
  {key:'harborDepth',label:'Harbor inlet',type:'slider',min:0,max:1,step:.1,absent:.6,show:p=>p.generation==='1.8'&&p.layout==='coastal',preview:true},
  {key:'docks',label:'Working docks',type:'slider',min:1,max:9,step:1,absent:5,show:p=>p.generation==='1.8'&&p.layout==='coastal',preview:true});
// settings that put a town's named buildings somewhere else, and so may lose
// the maps opened from them
for (const spec of MAP_KINDS.town.params) if (['layout', 'size', 'density', 'river', 'character', 'harborDepth'].includes(spec.key)) spec.regeneratesSites = ['landmark:'];
/** The decade brings its usual look along, and curving suburbs came later. */
function fitYears(p) {
  const old = inTwenties(p);
  if (old && (p.modernTheme || 'day') === 'day') p.modernTheme = 'atlas';
  else if (!old && p.modernTheme === 'atlas') p.modernTheme = 'day';
  if (old && p.modernLayout === 'sprawl') p.modernLayout = 'auto';
}
const { sprawl, ...OLD_LAYOUTS } = MODERN_LAYOUTS;
// modern towns (1.9): an era param read straight from map.params by town.js,
// its own layout and palette, and the historical controls hidden
for (const spec of MAP_KINDS.town.params) {
  const shown = spec.show;
  if (!['size', 'density', 'cartography', 'legend', 'distance', 'units'].includes(spec.key)) spec.show = (p) => p.era !== 'modern' && (!shown || shown(p));
}
MAP_KINDS.town.params.unshift(
  { key: 'era', label: 'Era', type: 'select', absent: 'historical', options: { historical: 'Historical', modern: 'Modern' }, confirmGrid: true, regeneratesSites: ['landmark:'],
    title: 'Modern towns have avenues and suburbs, a railway and modern landmarks. Changing the era redraws the whole town.' },
  { key: 'years', label: 'Years', type: 'select', options: YEARS, absent: '', show: (p) => p.era === 'modern', regeneratesSites: ['landmark:'], adjust: fitYears,
    title: 'The 1920s keep the water, the railway and the main streets where they are, and bring streetcars, farms at the edge of town and the landmarks of the day.' },
  { key: 'modernLayout', label: 'Layout', type: 'select', options: (p) => (inTwenties(p) ? OLD_LAYOUTS : MODERN_LAYOUTS), absent: 'auto', show: (p) => p.era === 'modern', regeneratesSites: ['landmark:'] },
  { key: 'modernTheme', label: 'Palette', type: 'select', options: MODERN_THEMES, absent: 'day', show: (p) => p.era === 'modern',
    title: 'Night recolors the map only; nothing moves.' });
// towns opened from a world or region map (1.9): this map's choice, else the
// world default; nothing on this map is drawn differently
for (const kind of ['world', 'region']) MAP_KINDS[kind].params.push({ key: 'townEra', label: 'Towns opened here', type: 'select', absent: '', noRebuild: true,
  options: { '': kind === 'region' ? 'To match' : 'World default', historical: 'Historical', '1920s': 'The 1920s', modern: 'Modern' },
  title: kind === 'region' ? 'The era of town maps you open from this map. To match follows this map’s period, or else the setting on the Maps page.'
    : 'The era of the town and region maps you open from this map. World default follows the setting on the Maps page.' });
for(const def of Object.values(MAP_KINDS))for(const spec of def.params) {
  if(spec.regeneratesSites||spec.confirmGrid||['size','density','walls','river','layout','character','levels','roads','wind'].includes(spec.key))spec.preview=true;
}

/** What a map is called in lists: its kind, or the variant it is. */
export function mapLabel(map) {
  const def = MAP_KINDS[map?.kind], p = map?.params || {};
  if (!def) return map?.kind || '';
  const is = (v) => ('era' in v.params ? p.era === v.params.era && (map.kind !== 'town' || inTwenties(p) === inTwenties(v.params)) && (!v.params.modernLayout || p.modernLayout === v.params.modernLayout) : Object.entries(v.params).every(([k, val]) => p[k] === val));
  return [...(def.variants || [])].reverse().find(is)?.label || def.label;
}

/** Every map a GM can create: each kind, plus its variants (1.9). */
export function mapChoices() {
  return Object.entries(MAP_KINDS).flatMap(([kind, def]) => [
    { value: kind, kind, label: def.label, params: {} },
    ...(def.variants || []).map((v) => ({ value: `${kind}:${v.key}`, kind, label: v.label, params: v.params })),
  ]);
}

/** newMap() for a mapChoices() value. Region, building and outdoor maps start
 *  out in the era of the world's towns; a town is whichever was chosen. */
export function newMapFrom(value, world = null, period = world?.period) {
  const choice = mapChoices().find((c) => c.value === value) || mapChoices()[0];
  const map = newMap(choice.kind);
  Object.assign(map.params, choice.params);
  if (choice.kind !== 'town') setEra(map, townEraOf(world, period));
  if (choice.kind === 'interior') fitBuilding(map.params);
  if (choice.kind === 'outdoor') fitOutdoor(map.params);
  return map;
}

export function newMap(kind) {
  const def = MAP_KINDS[kind];
  return {
    kind,
    seed: Math.random().toString(36).slice(2, 10),
    params: { ...def.defaults(), generation:'1.8' },
    compass: kind === 'world' || kind === 'region',
    strokes: [],
    grid: null,
    markers: [],
    labels: [],
    stamps: [],
    paths: [],
  };
}

export const MARKER_SHAPES = ['dot', 'star', 'triangle', 'square', 'diamond', 'cross', 'flag', 'pin'];
export const MARKER_COLORS = ['#e0524a', '#e0a72c', '#4a9e6f', '#4a86e0', '#9b59d0', '#e8e4f0'];

export function newMarker(x, y, opts = {}) {
  // `to` optionally links the marker to an entity id (like relations do)
  return { id: uid(), x, y, shape: opts.shape || 'dot', color: opts.color || '#e0524a', label: opts.label || '', secret: !!opts.secret, to: opts.to || null };
}

// Overlay visibility and the map key live in projection.js, the player
// projection every export shares; re-exported for the existing importers.
export { hiddenOverlayLinkIds, mapKey };

export function newLabel(x, y, text, size = 22) {
  return { id: uid(), x, y, text, size };
}

// ---------- stamps: placeable structures drawn as inked glyphs ----------

export const STAMP_KINDS = {
  house: 'House', village: 'Village', city: 'City', castle: 'Castle', tower: 'Tower',
  temple: 'Temple', inn: 'Inn', market: 'Market', ruin: 'Ruin', camp: 'Camp',
  mine: 'Mine', port: 'Port', forest: 'Forest', mountain: 'Mountains', graveyard: 'Graveyard',
  // battle-scale furniture (0.13) — see FURNITURE_STAMPS above
  table: 'Table', chair: 'Chair', bed: 'Bed', hearth: 'Hearth',
  altar: 'Altar', counter: 'Counter', barrel: 'Barrel', chest: 'Chest',
};

export const STAMP_COLORS = ['#c9b184', '#7d5138', '#9c3f2e', '#8b8fa8', '#5f7f42', '#4a86b8', '#e8e4f0'];

const STAMP_DEFAULT_COLOR = {
  house: '#7d5138', village: '#7d5138', city: '#c9b184', castle: '#8b8fa8', tower: '#8b8fa8',
  temple: '#e8e4f0', inn: '#7d5138', market: '#9c3f2e', ruin: '#8b8fa8', camp: '#c9b184',
  mine: '#7d5138', port: '#4a86b8', forest: '#5f7f42', mountain: '#8b8fa8', graveyard: '#8b8fa8',
  table: '#7d5138', chair: '#7d5138', bed: '#c9b184', hearth: '#9c3f2e',
  altar: '#e8e4f0', counter: '#7d5138', barrel: '#7d5138', chest: '#c9b184',
};

export function newStamp(x, y, opts = {}) {
  const kind = STAMP_KINDS[opts.kind] || placedPiece(opts.kind) ? opts.kind : 'house';
  return {
    id: uid(), x, y, kind,
    size: opts.size || 1,
    color: opts.color || STAMP_DEFAULT_COLOR[kind] || '',
    label: opts.label || '',
    secret: !!opts.secret,
    to: opts.to || null,
    ...(opts.rot ? { rot: opts.rot } : {}), // degrees; only pieces turn
  };
}

export const stampLabel = (kind) => STAMP_KINDS[kind] || placedPiece(kind)?.label || kind;

/** Half the width and height of a placed object in native pixels, before it
 *  is turned. */
export function stampReach(stamp, map) {
  const p = placedPiece(stamp.kind), size = stamp.size || 1, cell = MAP_KINDS[map.kind].pieceCell || 26;
  return p ? [p.w * cell * size / 2, p.d * cell * size / 2] : [16 * size, 16 * size];
}

const INK = '#2e2318';

/** Draw one stamp glyph centered on (x, y). `halo` gives a parchment token
 *  backing so glyphs stay readable on busy terrain (world/dungeon maps). */
export function drawStamp(ctx, stamp, x, y, halo) {
  const u = 9 * (stamp.size || 1);
  const fill = stamp.color || STAMP_DEFAULT_COLOR[stamp.kind] || '#c9b184';
  ctx.save();
  ctx.translate(x, y);
  if (halo) {
    ctx.beginPath();
    ctx.arc(0, 0, u * 1.55, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(238, 230, 205, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 35, 24, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.1, u * 0.16);
  ctx.lineJoin = 'round';

  const rect = (rx, ry, rw, rh) => { ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.fill(); ctx.stroke(); };
  const tri = (x1, y1, x2, y2, x3, y3) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath(); ctx.fill(); ctx.stroke();
  };
  const roofTri = (cx, topY, hw, baseY) => tri(cx - hw, baseY, cx, topY, cx + hw, baseY);
  const line = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };

  switch (stamp.kind) {
    case 'house':
      rect(-u * 0.7, -u * 0.2, u * 1.4, u * 1.0);
      roofTri(0, -u * 1.0, u * 0.85, -u * 0.2);
      break;
    case 'village':
      rect(-u * 1.1, 0, u * 0.9, u * 0.8);
      roofTri(-u * 0.65, -u * 0.55, u * 0.55, 0);
      rect(u * 0.2, 0, u * 0.9, u * 0.8);
      roofTri(u * 0.65, -u * 0.55, u * 0.55, 0);
      break;
    case 'city':
      rect(-u * 1.1, -u * 0.1, u * 2.2, u * 0.9); // wall base
      rect(-u * 1.0, -u * 0.7, u * 0.55, u * 0.6);
      roofTri(-u * 0.72, -u * 1.1, u * 0.36, -u * 0.7);
      rect(u * 0.45, -u * 0.7, u * 0.55, u * 0.6);
      roofTri(u * 0.72, -u * 1.1, u * 0.36, -u * 0.7);
      rect(-u * 0.28, -u * 1.1, u * 0.56, u * 1.0);
      roofTri(0, -u * 1.55, u * 0.38, -u * 1.1);
      break;
    case 'castle':
      rect(-u * 1.05, -u * 0.65, u * 0.45, u * 1.45); // left tower
      rect(u * 0.6, -u * 0.65, u * 0.45, u * 1.45);   // right tower
      rect(-u * 0.6, -u * 0.25, u * 1.2, u * 1.05);   // wall
      rect(-u * 0.3, -u * 1.05, u * 0.6, u * 0.8);    // keep
      line(-u * 0.95, -u * 0.65, -u * 0.95, -u * 0.85);
      line(-u * 0.7, -u * 0.65, -u * 0.7, -u * 0.85);
      line(u * 0.7, -u * 0.65, u * 0.7, -u * 0.85);
      line(u * 0.95, -u * 0.65, u * 0.95, -u * 0.85);
      line(0, -u * 1.05, 0, -u * 1.5);
      tri(0, -u * 1.5, u * 0.35, -u * 1.38, 0, -u * 1.26); // pennant
      break;
    case 'tower':
      rect(-u * 0.32, -u * 0.9, u * 0.64, u * 1.7);
      roofTri(0, -u * 1.5, u * 0.45, -u * 0.9);
      break;
    case 'temple':
      rect(-u * 0.95, u * 0.5, u * 1.9, u * 0.3);   // steps
      line(-u * 0.65, u * 0.5, -u * 0.65, -u * 0.35);
      line(-u * 0.22, u * 0.5, -u * 0.22, -u * 0.35);
      line(u * 0.22, u * 0.5, u * 0.22, -u * 0.35);
      line(u * 0.65, u * 0.5, u * 0.65, -u * 0.35);
      tri(-u * 0.95, -u * 0.35, 0, -u * 1.0, u * 0.95, -u * 0.35); // pediment
      break;
    case 'inn':
      rect(-u * 0.8, -u * 0.2, u * 1.3, u * 1.0);
      roofTri(-u * 0.15, -u * 0.95, u * 0.8, -u * 0.2);
      line(u * 0.65, -u * 0.5, u * 0.65, -u * 0.05);
      rect(u * 0.5, -u * 0.45, u * 0.55, u * 0.4); // hanging sign
      break;
    case 'market':
      line(-u * 0.75, u * 0.7, -u * 0.75, -u * 0.3);
      line(u * 0.75, u * 0.7, u * 0.75, -u * 0.3);
      rect(-u * 0.95, -u * 0.65, u * 1.9, u * 0.45); // awning
      line(-u * 0.95, -u * 0.2, -u * 0.55, u * 0.05);
      line(-u * 0.15, -u * 0.2, u * 0.2, u * 0.05);
      break;
    case 'ruin': {
      ctx.beginPath();
      ctx.moveTo(-u * 0.85, u * 0.6);
      ctx.lineTo(-u * 0.85, -u * 0.5);
      ctx.lineTo(-u * 0.45, -u * 0.3);
      ctx.lineTo(-u * 0.35, -u * 0.75);
      ctx.lineTo(u * 0.05, -u * 0.35);
      ctx.lineTo(u * 0.3, -u * 0.55);
      ctx.lineTo(u * 0.5, -u * 0.1);
      ctx.lineTo(u * 0.85, u * 0.0);
      ctx.lineTo(u * 0.85, u * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'camp':
      tri(-u * 0.85, u * 0.6, 0, -u * 0.85, u * 0.85, u * 0.6);
      line(0, u * 0.6, 0, -u * 0.05); // door slit
      break;
    case 'mine': {
      ctx.beginPath();
      ctx.arc(0, u * 0.5, u * 0.75, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      line(-u * 0.95, u * 0.5, u * 0.95, u * 0.5);
      line(-u * 0.75, u * 0.5, -u * 0.95, -u * 0.55);
      line(u * 0.75, u * 0.5, u * 0.95, -u * 0.55);
      line(-u * 0.95, -u * 0.55, u * 0.95, -u * 0.55);
      break;
    }
    case 'port': {
      line(0, -u * 0.55, 0, u * 0.7); // shank
      ctx.beginPath();
      ctx.arc(0, -u * 0.72, u * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      line(-u * 0.55, -u * 0.15, u * 0.55, -u * 0.15); // stock
      ctx.beginPath();
      ctx.arc(0, u * 0.25, u * 0.6, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      break;
    }
    case 'forest': {
      const treeAt = (tx, ty, r) => {
        line(tx, ty + r * 1.2, tx, ty);
        ctx.beginPath();
        ctx.arc(tx, ty, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };
      treeAt(-u * 0.55, u * 0.1, u * 0.45);
      treeAt(u * 0.55, u * 0.1, u * 0.45);
      treeAt(0, -u * 0.45, u * 0.5);
      break;
    }
    case 'mountain':
      tri(-u * 1.0, u * 0.6, -u * 0.25, -u * 0.7, u * 0.45, u * 0.6);
      tri(-u * 0.15, u * 0.6, u * 0.5, -u * 1.0, u * 1.05, u * 0.6);
      ctx.fillStyle = '#f4f2ec';
      tri(u * 0.32, -u * 0.65, u * 0.5, -u * 1.0, u * 0.68, -u * 0.65);
      break;
    case 'graveyard':
      ctx.beginPath();
      ctx.moveTo(-u * 0.75, u * 0.6);
      ctx.lineTo(-u * 0.75, -u * 0.25);
      ctx.arc(-u * 0.45, -u * 0.25, u * 0.3, Math.PI, 0);
      ctx.lineTo(-u * 0.15, u * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      line(u * 0.45, u * 0.6, u * 0.45, -u * 0.7);
      line(u * 0.15, -u * 0.35, u * 0.75, -u * 0.35);
      break;
    // furniture, top-down at battle scale
    case 'table':
      rect(-u * 0.9, -u * 0.5, u * 1.8, u * 1.0);
      line(-u * 0.9, 0, u * 0.9, 0);
      break;
    case 'chair':
      rect(-u * 0.4, -u * 0.4, u * 0.8, u * 0.8);
      line(-u * 0.4, -u * 0.4, u * 0.4, -u * 0.4);
      line(-u * 0.4, -u * 0.55, u * 0.4, -u * 0.55);
      break;
    case 'bed':
      rect(-u * 0.55, -u * 0.9, u * 1.1, u * 1.8);
      rect(-u * 0.4, -u * 0.75, u * 0.8, u * 0.45);
      break;
    case 'hearth':
      ctx.beginPath();
      ctx.arc(0, u * 0.3, u * 0.75, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      tri(-u * 0.25, u * 0.25, 0, -u * 0.4, u * 0.25, u * 0.25);
      break;
    case 'altar':
      rect(-u * 0.75, -u * 0.4, u * 1.5, u * 0.8);
      line(0, -u * 0.4, 0, -u * 0.75);
      line(-u * 0.2, -u * 0.6, u * 0.2, -u * 0.6);
      break;
    case 'counter':
      rect(-u * 0.9, -u * 0.5, u * 1.8, u * 0.5);
      rect(-u * 0.9, 0, u * 0.5, u * 0.9);
      break;
    case 'barrel':
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, u * 0.2, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'chest':
      rect(-u * 0.6, -u * 0.45, u * 1.2, u * 0.9);
      line(-u * 0.6, -u * 0.1, u * 0.6, -u * 0.1);
      ctx.beginPath();
      ctx.arc(0, u * 0.05, u * 0.1, 0, Math.PI * 2);
      ctx.stroke();
      break;
    default:
      rect(-u * 0.6, -u * 0.6, u * 1.2, u * 1.2);
  }
  ctx.restore();
}

// ---------- drawn paths: roads, rivers, borders, routes, walls ----------

export const PATH_STYLES = {
  road: { label: 'Road', color: '#c9b184', width: 8, twoPass: true },
  river: { label: 'River', color: '#5c88a8', width: 6, twoPass: true },
  border: { label: 'Border', color: '#8a2f2f', width: 3, dash: [10, 5, 3, 5] },
  route: { label: 'Travel route', color: '#3a2a18', width: 3, dash: [2, 7] },
  wall: { label: 'Wall', color: '#4a3a28', width: 5, dash: [9, 4] },
};

export function newPath(style, opts = {}) {
  const s = PATH_STYLES[style] ? style : 'road';
  return {
    id: uid(), style: s, pts: [],
    color: opts.color || PATH_STYLES[s].color,
    width: opts.width || PATH_STYLES[s].width,
    secret: !!opts.secret,
    closed: false, // set when the drawn stroke ends near its start
    fill: false,   // closed borders can tint their territory
  };
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${ch((n >> 16) & 255)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}

export function drawMapPath(ctx, path, W, H) {
  const st = PATH_STYLES[path.style] || PATH_STYLES.road;
  const pts = path.pts || [];
  if (pts.length < 2) return;
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * W, pts[i][1] * H);
    if (path.closed) ctx.closePath();
  };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (path.closed && path.fill) {
    trace();
    ctx.fillStyle = hexToRgba(path.color, 0.14);
    ctx.fill();
  }
  if (st.twoPass) {
    trace();
    ctx.strokeStyle = shade(path.color, 0.55);
    ctx.lineWidth = path.width + 3;
    ctx.stroke();
    trace();
    ctx.strokeStyle = path.color;
    ctx.lineWidth = path.width;
    ctx.stroke();
  } else {
    trace();
    if (st.dash) ctx.setLineDash(st.dash);
    ctx.strokeStyle = path.color;
    ctx.lineWidth = path.width;
    ctx.stroke();
  }
  ctx.restore();
}

function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Simple 8-point compass rose, drawn top-right. */
function drawCompass(ctx, W) {
  const cx = W - 52, cy = 52, R = 30;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R + 6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(238, 230, 205, 0.8)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(46, 35, 24, 0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const long = i % 2 === 0;
    const r = long ? R : R * 0.55;
    const wHalf = long ? 4.5 : 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.lineTo(cx + Math.cos(a + Math.PI / 2) * wHalf, cy + Math.sin(a + Math.PI / 2) * wHalf);
    ctx.lineTo(cx + Math.cos(a - Math.PI / 2) * wHalf, cy + Math.sin(a - Math.PI / 2) * wHalf);
    ctx.closePath();
    ctx.fillStyle = long ? INK : '#8a6a4a';
    ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', cx, cy - R - 14);
  ctx.restore();
}

// ---------- overlay drawing ----------

function drawShape(ctx, shape, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(10, 8, 6, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  switch (shape) {
    case 'star': {
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? r * 1.35 : r * 0.55;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx[i === 0 ? 'moveTo' : 'lineTo'](x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      }
      ctx.closePath();
      break;
    }
    case 'triangle':
      ctx.moveTo(x, y - r * 1.2);
      ctx.lineTo(x + r * 1.1, y + r * 0.9);
      ctx.lineTo(x - r * 1.1, y + r * 0.9);
      ctx.closePath();
      break;
    case 'square':
      ctx.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8);
      break;
    case 'diamond':
      ctx.moveTo(x, y - r * 1.25);
      ctx.lineTo(x + r * 1.05, y);
      ctx.lineTo(x, y + r * 1.25);
      ctx.lineTo(x - r * 1.05, y);
      ctx.closePath();
      break;
    case 'cross':
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = 'rgba(10,8,6,0.9)';
      ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r);
      ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r);
      ctx.stroke();
      return;
    case 'flag':
      ctx.lineWidth = 2;
      ctx.moveTo(x - r * 0.5, y + r * 1.3);
      ctx.lineTo(x - r * 0.5, y - r * 1.3);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - r * 0.5, y - r * 1.3);
      ctx.lineTo(x + r * 1.2, y - r * 0.75);
      ctx.lineTo(x - r * 0.5, y - r * 0.2);
      ctx.closePath();
      break;
    case 'pin':
      ctx.moveTo(x, y + r * 1.4);
      ctx.arc(x, y - r * 0.3, r, Math.PI * 0.82, Math.PI * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y - r * 0.3, r * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(10, 8, 6, 0.85)';
      ctx.fill();
      return;
    default: // dot
      ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();
}

/**
 * Draw paths, stamps, labels and markers over the base map.
 * opts.gm       — include secret overlay items (drawn with a dashed halo)
 * opts.hiddenLinkIds — gmOnly targets whose linked overlays stay out of player renders
 * opts.selected — id of the currently selected item (editor highlight)
 * opts.numbered — numbered badges on markers+stamps for the printed map key
 */
export function drawOverlay(ctx, map, W, H, opts = {}) {
  const labelStyle = MAP_KINDS[map.kind]?.labelStyle;
  const style = (typeof labelStyle === 'function' ? labelStyle(map) : labelStyle) || 'light';
  // multi-level kinds place overlay items per level; absent = the first level,
  // so every pre-levels map draws exactly as before
  const lvl = opts.level || 0;
  const onLevel = (o) => (o.level || 0) === lvl;
  const secretHalo = (x, y, r) => {
    ctx.save();
    ctx.strokeStyle = '#b48cf2';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };
  const itemLabel = (text, x, y) => {
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.strokeStyle = style === 'light' ? 'rgba(10,10,14,0.85)' : 'rgba(238,226,195,0.85)';
    ctx.lineWidth = 3;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = style === 'light' ? '#fff' : '#3a2a18';
    ctx.fillText(text, x, y);
  };

  // drawn paths sit right on the terrain, under everything hand-placed
  const inHiddenRoom = hiddenSpots(map, opts.gm);
  for (const path of map.paths || []) {
    if (path.secret && !opts.gm) continue;
    if (!onLevel(path) || inHiddenRoom(path)) continue;
    drawMapPath(ctx, path, W, H);
    if (opts.selected === path.id && path.pts?.length) {
      const [mx, my] = path.pts[(path.pts.length / 2) | 0];
      highlight(ctx, mx * W, my * H, 14);
    }
  }

  for (const s of map.stamps || []) {
    if (!overlayVisible(s, opts)) continue;
    if (!onLevel(s) || inHiddenRoom(s)) continue;
    const x = s.x * W, y = s.y * H;
    if (placedPiece(s.kind)) {
      // furniture draws at the map's own scale, without the parchment token
      const [rx, ry] = stampReach(s, map), turned = Math.abs(Math.sin((s.rot || 0) * Math.PI / 180));
      const half = ry + (rx - ry) * turned;
      drawPlacedPiece(ctx, s, x, y, MAP_KINDS[map.kind].pieceCell);
      if (s.secret) secretHalo(x, y, Math.max(rx, ry) + 4);
      if (!opts.numbered && s.label) itemLabel(s.label, x, y + half + 2);
      if (opts.selected === s.id) highlight(ctx, x, y, Math.max(rx, ry) + 6);
      continue;
    }
    drawStamp(ctx, s, x, y, style === 'light');
    if (s.secret) secretHalo(x, y, 16 * (s.size || 1));
    if (!opts.numbered && s.label) itemLabel(s.label, x, y + 13 * (s.size || 1) + 2);
    if (opts.selected === s.id) highlight(ctx, x, y, 18 * (s.size || 1));
  }

  for (const lb of map.labels || []) {
    if (!overlayVisible(lb, opts) || !onLevel(lb) || inHiddenRoom(lb)) continue;
    const x = lb.x * W, y = lb.y * H;
    ctx.font = `italic ${lb.size}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (style === 'light') {
      ctx.strokeStyle = 'rgba(10, 10, 14, 0.85)';
      ctx.lineWidth = Math.max(3, lb.size / 6);
      ctx.strokeText(lb.text, x, y);
      ctx.fillStyle = '#f4efdf';
    } else {
      ctx.strokeStyle = 'rgba(238, 226, 195, 0.8)';
      ctx.lineWidth = Math.max(3, lb.size / 6);
      ctx.strokeText(lb.text, x, y);
      ctx.fillStyle = '#3a2a18';
    }
    ctx.fillText(lb.text, x, y);
    if (lb.secret) { // a dashed rule under it, as a ring would strike through the words
      const half = ctx.measureText(lb.text).width / 2;
      ctx.save();
      ctx.strokeStyle = '#b48cf2'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(x - half, y + lb.size * 0.62); ctx.lineTo(x + half, y + lb.size * 0.62); ctx.stroke();
      ctx.restore();
    }
    if (opts.selected === lb.id) highlight(ctx, x, y, ctx.measureText(lb.text).width / 2 + 10);
  }

  for (const mk of map.markers || []) {
    if (!overlayVisible(mk, opts)) continue;
    if (!onLevel(mk) || inHiddenRoom(mk)) continue;
    const x = mk.x * W, y = mk.y * H;
    drawShape(ctx, mk.shape, x, y, 7, mk.color);
    if (mk.secret) secretHalo(x, y, 13);
    if (!opts.numbered && mk.label) itemLabel(mk.label, x, y + 11);
    if (opts.selected === mk.id) highlight(ctx, x, y, 16);
  }

  if (opts.numbered) {
    // printed-map mode: badges on markers+stamps, numbered to match mapKey().
    // The key numbering is global across levels; items just draw on their own.
    mapKey(map, opts).forEach((o, i) => {
      if (!onLevel(o)) return;
      const x = o.x * W, y = o.y * H;
      const n = String(i + 1);
      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      const r = Math.max(8, ctx.measureText(n).width / 2 + 5);
      ctx.beginPath();
      ctx.arc(x + 12, y - 12, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 16, 28, 0.88)';
      ctx.fill();
      ctx.strokeStyle = '#f4efdf';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#f4efdf';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(n, x + 12, y - 12);
    });
  }

  if (map.compass) drawCompass(ctx, W);
}

function highlight(ctx, x, y, r) {
  ctx.save();
  ctx.strokeStyle = '#7fd7ff';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ---------- full renders ----------

/**
 * Generator annotations a base render may show. GM renders keep everything;
 * player renders never show generator guidance (a dungeon's IN/GOAL) and show
 * room numbers only when the export asks for them (opts.roomNumbers). This is
 * a per-render choice, not a stored flag.
 */
export function baseAnnotations(opts = {}) {
  return opts.gm ? { gm: true, roomNumbers: true, guidance: true } : { gm: false, roomNumbers: !!opts.roomNumbers, guidance: false };
}

/**
 * Render a complete map (base + overlay) onto `canvas`. opts.scale > 1
 * renders at a multiple of the native size — a true re-render (vector strokes,
 * text, glyphs all stay sharp), not a pixel upscale. Handy for printing.
 */
export function renderMap(canvas, map, opts = {}) {
  const kind = MAP_KINDS[map.kind];
  const scale = opts.scale || 1;
  const [W, H] = kind.size(map);
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  // opts.level renders a deeper floor of a multi-level kind
  // A GM render of a keyed map builds its model once, for the base and the
  // key badges; every other render keeps the original path.
  const keyed = opts.gm && kind.keys && hasKeys(map);
  const model = opts.model ?? (opts.level || keyed ? kind.buildModel(map, opts.level || 0) : null);
  const base = opts.base || kind.renderBase(map, model, scale, baseAnnotations(opts));
  ctx.drawImage(base, 0, 0, W * scale, H * scale);
  finishCartography(canvas,map.params?.cartography);
  ctx.save();
  ctx.scale(scale, scale);
  drawOverlay(ctx, map, W, H, opts);
  if (keyed) drawKeyBadges(ctx, resolveKeys(map, kind, (level) => (level === (opts.level || 0) ? model : kind.buildModel(map, level)), { level: opts.level || 0 }).placed, opts.level || 0);
  drawMapLegend(ctx,map,W,H,kind.legendFor?.(map)||kind.legend);
  ctx.restore();
  return canvas;
}

/** JPEG data-url (for PDF embedding) rendered in GM or player mode. */
export function mapToJpeg(map, opts = {}) {
  const canvas = document.createElement('canvas');
  renderMap(canvas, map, opts);
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.85), width: canvas.width, height: canvas.height };
}

/** Draw a small thumbnail of the map into the given canvas element. */
export function renderThumbnail(canvas, map, thumbWidth = 300, opts = {}) {
  const full = document.createElement('canvas');
  renderMap(full, map, opts);
  const scale = thumbWidth / full.width;
  canvas.width = thumbWidth;
  canvas.height = Math.round(full.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(full, 0, 0, canvas.width, canvas.height);
}
