// Full-screen map editor: seeded generation + hand editing.
// The per-kind parts (param rows, paint tools, brush vs grid painting, the
// reset-edits button) all come from the kind's declarative entry in MAP_KINDS
// — this file renders them generically and never branches on map.kind.
//   all kinds: draggable markers/stamps/labels/paths with GM-secret flags

import { el, toast, debounce, downloadBlob, clamp, uid, compareNames, makeRng } from '../util.js';
import {
  state, getEntity, visibleEntities, scheduleSave, saveEntity, flushSaves, requireSaved, newEntity, types, worldPeriod,
} from '../state.js';
import {
  MAP_KINDS, newMap, newMarker, newLabel, MARKER_SHAPES, MARKER_COLORS,
  newStamp, STAMP_KINDS, STAMP_COLORS, FURNITURE_STAMPS, stampLabel, stampReach, newPath, PATH_STYLES,
  drawOverlay, renderMap, hiddenOverlayLinkIds, baseAnnotations,
} from '../maps/mapcore.js';
import { PIECE_SETS, placedPiece } from '../maps/pieces.js';
import { mapLevels, hiddenSpots } from '../projection.js';
import {
  settlementSites, regionSites, landmarkSites, featureSites, settlementLinkId, linkSettlement, customKey, drilledTownEra,
  townSizeForSettlement, townSeedForSettlement, townParamsForSettlement,
  regionSeedForSite, extractCarve, regionParamsForSite, inheritedRegionSites,
  syncLinkedSiteNames,
} from '../maps/crossscale.js';
import { suggestForLandmark, landmarkWord, newPlaceMap, placeLabel, placeSeed, modernPlaces, hasSpots, spotAt } from '../maps/placemaps.js';
import { landmarkName } from '../maps/countryside.js';
import { askForPlaceMap } from './placemap.js';
import { mapReady, picturesReady } from '../maps/pictures.js';
import { picturePanel } from './picturepanel.js';
import { planWikiRenames } from '../render.js';
import { nameStyleForType, randomName } from '../names.js';
import { setEra } from '../period.js';
import { supportsUniversalVtt, universalVttText, pictureFrame } from '../maps/uvtt.js';
import { api } from '../api.js';
import { mapHistory, replaceMapData } from '../maps/history.js';
import { previewModel } from '../maps/generation.js';
import { finishCartography, drawMapLegend } from '../maps/cartography.js';
import { confirmReveal } from '../reveal.js';
import { keySpace, drawKeyBadges } from '../maps/mapkeys.js';
import { mapKeyPanel } from './mapkeypanel.js';
import { populatePanel } from './populatepanel.js';
import { canPopulate } from '../maps/populate.js';
import { journeyPanel } from './journeypanel.js';

// Spoken names for the marker, stamp and path palettes in mapcore.js; an
// unlisted color falls back to its hex code.
const SWATCH_NAMES = {
  '#e0524a': 'red', '#e0a72c': 'amber', '#4a9e6f': 'green', '#4a86e0': 'blue', '#9b59d0': 'purple', '#e8e4f0': 'white',
  '#c9b184': 'sand', '#7d5138': 'brown', '#9c3f2e': 'brick red', '#8b8fa8': 'slate grey', '#5f7f42': 'moss green', '#4a86b8': 'steel blue',
  '#5c88a8': 'river blue', '#8a2f2f': 'dark red', '#3a2a18': 'dark brown', '#4a3a28': 'stone brown',
};

export function render(container, id) {
  const e = getEntity(id);
  if (!e?.map) {
    container.append(el('div', { class: 'page' }, el('div', { class: 'notice warn' }, 'This entry has no map.')));
    return;
  }
  if (!state.gm && e.gmOnly) {
    container.append(el('div', { class: 'page' }, el('div', { class: 'notice warn' }, '🔒 GM-only content is hidden in player preview.')));
    return;
  }
  const map = e.map;
  const kind = MAP_KINDS[map.kind];
  const readOnly = !state.gm;
  const hiddenLinkIds = hiddenOverlayLinkIds(map, state.entities.values());
  const inHiddenRoom = hiddenSpots(map, !readOnly); // player preview only; nothing changes there
  const overlayHidden = (item) => readOnly && (item.secret || (item.to && hiddenLinkIds.has(item.to)) || inHiddenRoom(item));

  const history = mapHistory(map);
  var syncHistory = () => {};
  let refreshPicture = () => {}; // the Picture section, for kinds with `pictures`
  const save = () => { history.record(); syncHistory(); scheduleSave(e); };
  const layers={base:true,markers:true,stamps:true,paths:true,labels:true};
  const originWorld=state.worldId;
  let previewController=null;

  // ---------- editor state ----------
  let tool = 'move';
  let brush = { r: 0.045, strength: 0.09 };
  let squares = 1; // how many squares wide the grid maps' tools paint
  let markerOpts = { shape: 'dot', color: MARKER_COLORS[0], secret: false };
  // battle-scale maps offer furniture and props first; the rest, structures
  const symbols = kind.stampKinds || Object.keys(STAMP_KINDS).filter((k) => !FURNITURE_STAMPS.includes(k));
  const stampGroups = [
    ...(kind.pieceCell ? Object.entries(PIECE_SETS).map(([label, set]) => [label, Object.keys(set).map((k) => `piece:${k}`)]) : []),
    [kind.pieceCell ? 'Symbols' : '', symbols],
  ];
  let stampOpts = { kind: stampGroups[0][1][0], color: '', size: 1, rot: 0, secret: false }; // '' = kind default
  let drawOpts = { style: 'road', color: '', width: 0, secret: false }; // 0/'' = style default
  let labelSize = 24;
  let selected = null;
  let drawingPath = null; // path being drawn right now
  let lastDragPos = null;
  let model = null;
  let base = null;
  let W = 0, H = 0;
  let level = 0; // current floor of a multi-level kind; 0 for everything else
  let pendingAdd = null; // {kind, size?, townSize?, what?}; the next canvas click places a new site, or maps that spot
  let landmarkKind = ''; // what "+ Landmark" adds
  let siteDrag = null;   // {site, x, y, moved}; a generated/custom site mid-drag
  let siteRenameQueue = Promise.resolve();
  let suppressClick = false; // a drag or placement must not double as an open-click

  const canvas = el('canvas');
  const ctx = canvas.getContext('2d');

  const currentSettlements = () => settlementSites(map, model, [W, H]);
  const currentRegions = () => regionSites(map, model, [W, H]);
  const currentLandmarks = () => landmarkSites(map, model);
  // the map a site opens: one scale down for regions and settlements, any map
  // at all for a landmark ('')
  const drillKindOf = (site) => (site.kind === 'region' ? 'region' : site.kind === 'landmark' ? '' : 'town');
  const drillWord = (site) => `${drillKindOf(site)} map`.trim();
  const opens = (site, target) => !!target?.map && (!drillKindOf(site) || target.map.kind === drillKindOf(site));
  const brokenSiteLink = (site) => {
    const id = settlementLinkId(map, site);
    if (!id) return null;
    const target = getEntity(id);
    if (!target) return { id, reason: 'deleted' };
    if (!opens(site, target)) return { id, target, reason: 'wrong-map' };
    return null;
  };
  const linkedSite = (site) => {
    const target = getEntity(settlementLinkId(map, site));
    if (!opens(site, target)) return null;
    return state.gm || !target.gmOnly ? target : null;
  };
  const onLandmark = (site, p) => {
    if (!site.box) return Math.hypot(site.x - p.x, site.y - p.y) < 13;
    const c = Math.cos(site.box.rot), s = Math.sin(site.box.rot), dx = p.x - site.x, dy = p.y - site.y;
    return Math.abs(dx * c + dy * s) < site.box.w / 2 + 3 && Math.abs(dy * c - dx * s) < site.box.h / 2 + 3;
  };
  // settlement dots first (small targets), then landmarks and region seats,
  // then the big faint region names — a name is a click target but never a
  // drag handle
  const hitSite = (p) => {
    let best = null, distance = Infinity;
    for (const site of currentSettlements()) {
      const d = Math.hypot(site.x - p.x, site.y - p.y);
      if (d < 17 && d < distance) { best = site; distance = d; }
    }
    if (best) return { site: best, via: 'seat' };
    const landmark = currentLandmarks().find((site) => onLandmark(site, p));
    if (landmark) return { site: landmark, via: 'seat' };
    for (const site of currentRegions()) {
      const d = Math.hypot(site.x - p.x, site.y - p.y);
      if (d < 16 && d < distance) { best = site; distance = d; }
    }
    if (best) return { site: best, via: 'seat' };
    for (const site of currentRegions()) {
      ctx.font = 'bold 26px Georgia, serif';
      const hw = ctx.measureText(String(site.name || '').toUpperCase()).width / 2 + 6;
      if (Math.abs((site.labelX ?? site.x) - p.x) < hw && Math.abs((site.labelY ?? site.y) - p.y) < 18) {
        return { site, via: 'label' };
      }
    }
    return null;
  };

  function personTypeKey() {
    const worldTypes = types();
    return worldTypes.npc ? 'npc' : worldTypes.character ? 'character' : 'note';
  }

  function locationTypeKey() {
    const worldTypes = types();
    return worldTypes.location ? 'location'
      : (Object.entries(worldTypes).find(([, spec]) =>
        String(spec?.label || '').trim().toLowerCase() === 'location')?.[0] || 'note');
  }

  let openingSite = false;
  // An inherited site mirrors a site on the parent world map — link the town
  // there too, so drilling from the world later opens this same entry instead
  // of offering a duplicate.
  async function linkOrigin(site, entityId) {
    if (!site.origin || !map.parentId) return;
    const parent = getEntity(map.parentId);
    if (!parent?.map) return;
    (parent.map.scaleLinks ??= {})[site.origin] = entityId;
    await saveEntity(parent);
  }
  async function openSettlement(site) {
    if (openingSite) return;
    const linked = linkedSite(site);
    if (linked) { location.hash = `#/map/${linked.id}`; return; }
    if (readOnly) return;
    openingSite = true;
    try {
      // Offer to reuse an existing same-name town map before creating another —
      // asked, not silent, because a same-name match can be a different place.
      const existing = [...state.entities.values()].find((candidate) =>
        candidate.name.trim().toLowerCase() === site.name.trim().toLowerCase()
        && candidate.map?.kind === 'town');
      if (existing && confirm(`Link ${site.name} to the existing entry “${existing.name}” and its town map?`)) {
        linkSettlement(map, site, existing.id);
        await saveEntity(e);
        await linkOrigin(site, existing.id);
        location.hash = `#/map/${existing.id}`;
        return;
      }
      if (!confirm(`Create a location entry and town map for ${site.name}?`)) return;
      let town = newEntity(site.name, locationTypeKey());
      town.fields.Kind = site.capital ? 'Capital settlement' : 'Settlement';
      town.map = newMap('town');
      town.map.parentId = e.id; // provenance used when renames climb the chain
      town.map.seed = townSeedForSettlement(map, site);
      // the town's layout, terrain and size follow the parent's geography at
      // this spot — a coastal site gets a harbor, a desert one a desert town
      // (per-kind facts come from the kind's drillContext hook, not a branch)
      const drillCtx = kind.drillContext ? kind.drillContext(map, model) : {};
      Object.assign(town.map.params, townParamsForSettlement(map, model, site, drillCtx));
      // this map's "Towns opened here", else the world default (Maps page); a
      // coastal or riverside site still gets its water in a modern town
      setEra(town.map, drilledTownEra(map, state.world, worldPeriod()));
      town = await saveEntity(town);
      linkSettlement(map, site, town.id);
      await saveEntity(e);
      await linkOrigin(site, town.id);
      toast(`Created ${town.name}'s town map`);
      location.hash = `#/map/${town.id}`;
    } catch (err) {
      console.error(err);
      toast('Could not create the town map');
    } finally {
      openingSite = false;
    }
  }

  // Region drill-down: the region map carves its terrain out of THIS map's
  // model (a frozen snapshot), inherits the site's name as its title, and a
  // climate-matched palette. Same link mechanics as settlements → towns.
  async function openRegion(site) {
    if (openingSite) return;
    const linked = linkedSite(site);
    if (linked) { location.hash = `#/map/${linked.id}`; return; }
    if (readOnly) return;
    openingSite = true;
    try {
      const existing = [...state.entities.values()].find((candidate) =>
        candidate.name.trim().toLowerCase() === site.name.trim().toLowerCase()
        && candidate.map?.kind === 'region');
      if (existing && confirm(`Link ${site.name} to the existing entry “${existing.name}” and its region map?`)) {
        linkSettlement(map, site, existing.id);
        await saveEntity(e);
        location.hash = `#/map/${existing.id}`;
        return;
      }
      if (!confirm(`Create a location entry and region map for ${site.name}?`)) return;
      let region = newEntity(site.name, locationTypeKey());
      region.fields.Kind = 'Region';
      region.map = newMap('region');
      region.map.parentId = e.id; // provenance used when renames climb the chain
      region.map.seed = regionSeedForSite(map, site);
      const drillCtx = kind.drillContext ? kind.drillContext(map, model) : {};
      const carve = extractCarve(model, site, drillCtx);
      if (carve) region.map.carve = carve;
      Object.assign(region.map.params, regionParamsForSite(model, site, carve));
      setEra(region.map, drilledTownEra(map, state.world, worldPeriod()));
      // this world's own towns inside the carve window become sites on the new
      // region map — same names, same relative positions, capital stays seat —
      // and the region generates fewer of its own hamlets to make room
      const inherited = inheritedRegionSites(map, model, site, carve);
      if (inherited.length) {
        region.map.sites = inherited;
        const target = region.map.params.settlements ?? 4;
        region.map.params.settlements = Math.max(1, Math.min(9, target - inherited.length));
        for (const s of inherited) {
          const linkedId = map.scaleLinks?.[s.origin];
          if (linkedId) (region.map.scaleLinks ??= {})[customKey(s)] = linkedId;
        }
      }
      region = await saveEntity(region);
      linkSettlement(map, site, region.id);
      await saveEntity(e);
      toast(`Created ${region.name}'s region map`);
      location.hash = `#/map/${region.id}`;
    } catch (err) {
      console.error(err);
      toast('Could not create the region map');
    } finally {
      openingSite = false;
    }
  }

  // A landmark, a building or a bare spot opens a map of the place itself. The
  // GM picks what it is; a new entry starts out GM-only unless they untick it.
  async function savePlace({ name, value, secret, entry }, key, spot, word) {
    const place = entry || newEntity(name, locationTypeKey());
    if (!entry) {
      place.gmOnly = secret;
      place.fields.Kind = word || placeLabel(value);
      place.relations = [{ to: e.id, label: 'located in', secret: false }];
    }
    if (!place.map) {
      place.map = newPlaceMap(value, { seed: placeSeed(map, key), modern: modernPlaces(map, state.world, worldPeriod()), ground: spot?.ground, trees: spot?.trees });
      place.map.parentId = e.id;
    }
    return entry?.map ? entry : saveEntity(place);
  }
  async function openPlace(ask, record) {
    if (openingSite || readOnly) return;
    openingSite = true;
    try {
      const answer = await askForPlaceMap({ ...ask, modern: modernPlaces(map, state.world, worldPeriod()), wide: !!kind.pictures, not: e.id });
      if (!answer || state.worldId !== originWorld) return;
      const place = await record(answer);
      await saveEntity(e);
      toast(answer.entry?.map ? `Linked ${place.name}` : `Created ${place.name}${place.gmOnly ? ', hidden from players' : ''}`);
      location.hash = `#/map/${place.id}`;
    } catch (err) {
      console.error(err);
      toast('Could not create the map');
    } finally {
      openingSite = false;
    }
  }
  const openLandmark = (site) => {
    const linked = linkedSite(site);
    if (linked) { location.hash = `#/map/${linked.id}`; return null; }
    return openPlace({ title: `A map of ${site.name}`, name: site.name, value: suggestForLandmark(map, site) }, async (answer) => {
      const place = await savePlace(answer, site.key, spotAt(map, model, site.x, site.y, [W, H]), landmarkWord(map, site));
      linkSettlement(map, site, place.id);
      return place;
    });
  };
  /** Anywhere else: a secret marker holds the link. */
  const mapSpot = (p) => {
    const landmark = currentLandmarks().find((site) => onLandmark(site, p));
    if (landmark) return openLandmark(landmark);
    const spot = spotAt(map, model, p.x, p.y, [W, H]);
    if (!spot) { toast('That is open water. Click a spot on land or by the shore.'); return null; }
    return openPlace({ title: 'A map of this spot', name: (value) => `${placeLabel(value)} ${spot.near || `in ${e.name}`}`, value: spot.value }, async (answer) => {
      const place = await savePlace(answer, `spot:${Math.round(p.x)},${Math.round(p.y)}`, spot);
      (map.markers ??= []).push(newMarker(p.x / W, p.y / H, { shape: 'flag', color: '#e0524a', label: place.name, secret: true, to: place.id }));
      history.record();
      return place;
    });
  };

  async function relinkSite(site, target) {
    if (openingSite || readOnly || !opens(site, target)) return;
    openingSite = true;
    try {
      linkSettlement(map, site, target.id);
      await saveEntity(e);
      await linkOrigin(site, target.id);
      toast(`Linked ${site.name} to ${target.name}`);
      location.hash = `#/map/${target.id}`;
    } catch (err) {
      console.error(err);
      toast('Could not repair the map link');
    } finally {
      openingSite = false;
    }
  }

  const openSite = async (site) => {
    const broken = brokenSiteLink(site);
    if (broken && !readOnly) {
      const detail = broken.reason === 'deleted'
        ? `“${site.name}” was linked to an entry that has been deleted.`
        : `The entry linked to “${site.name}” no longer has a ${drillWord(site)}.`;
      if (!confirm(`${detail} Continue to reuse a same-name map or create a replacement? Use the Relink menu to choose a different existing map.`)) return;
    }
    return site.kind === 'region' ? openRegion(site) : site.kind === 'landmark' ? openLandmark(site) : openSettlement(site);
  };

  function drawSiteLinkHints() {
    ctx.save();
    for (const site of [...currentSettlements(), ...currentRegions(), ...currentLandmarks()]) {
      const linked = linkedSite(site);
      const broken = state.gm && brokenSiteLink(site);
      if (!linked && !broken) continue;
      ctx.beginPath();
      ctx.arc(site.x, site.y, 12, 0, Math.PI * 2);
      ctx.strokeStyle = broken ? '#e6a14c' : '#7fd7ff';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(site.x + 9, site.y - 9, 3, 0, Math.PI * 2);
      ctx.fillStyle = broken ? '#e6a14c' : '#7fd7ff';
      ctx.fill();
    }
    if (siteDrag) {
      // ghost ring under the cursor; the model rebuilds once on drop
      ctx.beginPath();
      ctx.arc(siteDrag.x, siteDrag.y, 14, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffd77f';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // every rebuild bumps this, so a brush rebuild still running in the worker
  // knows it has been overtaken
  let modelRev = 0;
  function rebuild() {
    modelRev++;
    const count = kind.levelCount ? kind.levelCount(map) : 1;
    if (level >= count) level = count - 1;
    model = kind.buildModel(map, level);
    base = kind.renderBase(map, model, 1, baseAnnotations({ gm: state.gm }));
    [W, H] = kind.size(map);
    canvas.width = W;
    canvas.height = H;
    // the GM's own picture may still be loading; draw again once it is here
    if (kind.pictures && !picturesReady(map)) mapReady(map).then(() => { if (canvas.isConnected) rebuild(); });
    refreshLevelChips?.();
    refreshExtraPanel?.();
    refreshKeys();
    refreshPopulate();
    journeys?.refresh();
    redraw();
  }

  // After a brush gesture the map is rebuilt from its strokes (settlements
  // re-place, erosion reruns). Kinds that generate in the worker do it there,
  // so letting go of the mouse never freezes the page; until it answers the
  // live-painted model stays on screen. A newer gesture or edit wins.
  let settling = null;
  function settleBrush() {
    settling?.abort();
    if (!kind.worker || typeof Worker === 'undefined') { rebuild(); refreshLists(); return; }
    const controller = settling = new AbortController();
    const rev = modelRev, strokes = map.strokes?.length || 0;
    previewModel(map, kind, { signal: controller.signal, level }).then((next) => {
      if (controller.signal.aborted || rev !== modelRev || (map.strokes?.length || 0) !== strokes) return;
      settling = null;
      modelRev++;
      model = next;
      base = kind.renderBase(map, model, 1, baseAnnotations({ gm: state.gm }));
      refreshExtraPanel?.(); refreshKeys(); refreshPopulate(); journeys?.refresh();
      redraw(); refreshLists();
    }).catch(() => {
      if (controller.signal.aborted || rev !== modelRev) return;
      settling = null;
      rebuild(); refreshLists();
    });
  }

  async function refreshMapFromParent() {
    const parent = getEntity(map.parentId);
    const parentKind = MAP_KINDS[parent?.map?.kind];
    if (!parent?.map || !parentKind?.buildModel || !kind.refreshFromParent) {
      toast('The parent world is not available');
      return false;
    }
    try {
      const parentModel = parentKind.buildModel(parent.map);
      const drillContext = parentKind.drillContext ? parentKind.drillContext(parent.map, parentModel) : {};
      const candidate=structuredClone(map);
      const changed = kind.refreshFromParent({ map:candidate, parentMap: parent.map, parentModel, drillContext });
      if (!changed) {
        toast('This region does not have a refreshable terrain crop');
        return false;
      }
      return await showGenerationPreview(candidate,'Refresh terrain from world');
    } catch (err) {
      console.error(err);
      toast('Could not refresh terrain from the parent world');
      return false;
    }
  }

  // a kind may declare its own panel section (town uses it for ward names);
  // it re-renders whenever the model does
  const extraWrap = el('div', {});
  // map keys (1.9): GM notes on generated places, from the kind's keys hooks
  var keyPanel = null;
  var refreshKeys = () => {};
  // populate (1.9): shown while the model has districts
  const populateWrap = el('div', {});
  var refreshPopulate = () => {};
  var journeys = null; // journey planner (1.9), for kinds with `journeys`
  var refreshExtraPanel = () => {
    if (!kind.extraPanel) return;
    extraWrap.innerHTML = '';
    const section = kind.extraPanel({
      map,
      model,
      readOnly,
      save,
      refreshFromParent: kind.refreshFromParent ? refreshMapFromParent : null,
      refreshBase: () => {
        base = kind.renderBase(map, model, 1, baseAnnotations({ gm: state.gm }));
        redraw();
      },
    });
    if (section) extraWrap.append(section);
  };

  let rafPending = false;
  function redraw() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; drawNow(); });
  }
  function drawNow() {
    {
      ctx.fillStyle='#f7f4eb';ctx.fillRect(0,0,W,H);
      if(layers.base){ctx.drawImage(base,0,0);finishCartography(canvas,map.params?.cartography);}
      const shown={...map};for(const key of ['markers','stamps','paths','labels'])if(!layers[key])shown[key]=[];
      drawOverlay(ctx, shown, W, H, { gm: state.gm, selected, level, hiddenLinkIds });
      if (state.gm && keyPanel) drawKeyBadges(ctx, keyPanel.placedOn(level), level);
      const route = state.gm && journeys?.previewPts();
      if (route?.length > 1) {
        ctx.save(); ctx.strokeStyle = 'rgba(214, 170, 60, 0.95)'; ctx.lineWidth = 4; ctx.setLineDash([10, 6]); ctx.lineJoin = 'round';
        ctx.beginPath(); route.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.restore();
      }
      drawMapLegend(ctx,map,W,H,kind.legendFor?.(map)||kind.legend);
      if(layers.base)drawSiteLinkHints();
    }
  }

  // floor buttons for maps with several; players get only floors they may know
  const levelChips = el('div', { class: 'tool-row', style: 'margin-bottom:6px' });
  var refreshLevelChips = () => {
    const floors = mapLevels(map, state.gm);
    levelChips.style.display = floors.length > 1 ? '' : 'none';
    levelChips.replaceChildren(...floors.map(({ level: i, name }) => el('button', {
      class: i === level ? 'on' : '', title: `Show ${name.toLowerCase()}`, 'aria-pressed': i === level ? 'true' : 'false',
      onclick: () => { level = i; selected = null; rebuild(); refreshLists(); },
    }, name)));
  };
  /** '-cellar' for exported file names, or nothing on a one-floor map. */
  const floorSuffix = (m, floor) => {
    const floors = mapLevels(m, true);
    return floors.length > 1 ? `-${floors[floor].name.replace(/\W+/g, '-').toLowerCase()}` : '';
  };
  rebuild();

  // ---------- pointer interaction ----------
  const pos = (ev) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) * (W / rect.width),
      y: (ev.clientY - rect.top) * (H / rect.height),
    };
  };

  function distToPath(p, path) {
    let best = Infinity;
    const pts = path.pts || [];
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1][0] * W, ay = pts[i - 1][1] * H;
      const bx = pts[i][0] * W, by = pts[i][1] * H;
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / len2));
      const d = Math.hypot(p.x - (ax + dx * t), p.y - (ay + dy * t));
      if (d < best) best = d;
    }
    return best;
  }

  const onLevel = (o) => (o.level || 0) === level;

  function hitOverlay(p) {
    for (let i = (map.markers || []).length - 1; i >= 0; i--) {
      const mk = map.markers[i];
      if (!layers.markers || overlayHidden(mk) || !onLevel(mk)) continue;
      if (Math.hypot(mk.x * W - p.x, mk.y * H - p.y) < 14) return { obj: mk, list: 'markers' };
    }
    for (let i = (map.stamps || []).length - 1; i >= 0; i--) {
      const s = map.stamps[i];
      if (!layers.stamps || overlayHidden(s) || !onLevel(s)) continue;
      const dx = p.x - s.x * W, dy = p.y - s.y * H;
      if (placedPiece(s.kind)) {
        const a = (s.rot || 0) * Math.PI / 180, [rx, ry] = stampReach(s, map);
        if (Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < rx + 2 && Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) < ry + 2) return { obj: s, list: 'stamps' };
      } else if (Math.hypot(dx, dy) < 16 * (s.size || 1)) return { obj: s, list: 'stamps' };
    }
    for (let i = (map.labels || []).length - 1; i >= 0; i--) {
      const lb = map.labels[i];
      if (!layers.labels || overlayHidden(lb) || !onLevel(lb)) continue;
      ctx.font = `italic ${lb.size}px Georgia, serif`;
      const hw = ctx.measureText(lb.text).width / 2 + 8;
      if (Math.abs(lb.x * W - p.x) < hw && Math.abs(lb.y * H - p.y) < lb.size * 0.75) return { obj: lb, list: 'labels' };
    }
    for (let i = (map.paths || []).length - 1; i >= 0; i--) {
      const path = map.paths[i];
      if (!layers.paths || (path.secret && !state.gm) || !onLevel(path)) continue;
      if (distToPath(p, path) < 8) return { obj: path, list: 'paths' };
    }
    return null;
  }

  let dragging = null, painting = false, lastPaint = null;

  // furniture settles on quarter squares, so rows line up and a wall is close
  const settleOn = (v, max) => { const step = kind.pieceCell / 4; return clamp(Math.round(v / step) * step, 0, max); };
  /** Anything put in a room players can't know about starts out secret. */
  function keepSecret(item) {
    if (item.secret || !hiddenSpots(map, false)(item)) return;
    item.secret = true;
    toast('Players can’t know about this room, so this is secret too.');
  }
  function turnPiece(s, by) {
    const next = ((s.rot || 0) + by + 360) % 360;
    if (next) s.rot = next; else delete s.rot;
    save(); redraw();
  }

  // 'brush' kinds append normalized strokes and re-apply them to the model.
  // Strokes are recorded at once, but applied and drawn once per frame
  // however fast the pointer moves, so the brush never falls behind it.
  let pendingDabs = [], dabFrame = 0;
  function flushDabs() {
    if (dabFrame) { cancelAnimationFrame(dabFrame); dabFrame = 0; }
    if (!pendingDabs.length) return;
    const dabs = pendingDabs;
    pendingDabs = [];
    if (kind.applyStrokes) kind.applyStrokes(model, dabs);
    else for (const s of dabs) kind.applyStroke(model, s);
    base = kind.renderBase(map, model, 1, baseAnnotations({ gm: state.gm }));
    drawNow();
  }
  function paintBrush(p) {
    // a tool may add fields to its strokes (the terrain style's target brushes)
    const def = (kind.tools || []).find((t) => t.name === tool);
    const stroke = {
      x: p.x / W, y: p.y / H, r: brush.r,
      d: (def?.sign ?? (tool === 'lower' ? -1 : 1)) * brush.strength,
      ...(def?.stroke || {}),
    };
    if (lastPaint && Math.hypot(lastPaint.x - stroke.x, lastPaint.y - stroke.y) < brush.r * 0.35) return;
    lastPaint = stroke;
    (map.strokes ??= []).push(stroke);
    pendingDabs.push(stroke);
    if (!dabFrame) dabFrame = requestAnimationFrame(() => { dabFrame = 0; flushDabs(); });
    save();
  }

  // 'grid' kinds paint cells; the kind serializes its own map.grid. A quick
  // drag reports few points, so every cell on the way is painted, square by
  // square: what is dug can be walked.
  function paintGrid(p) {
    const cx = Math.floor(p.x / kind.cellSize), cy = Math.floor(p.y / kind.cellSize);
    let { cx: x, cy: y } = lastPaint || { cx, cy }, changed = false;
    const wide = kind.tools.find((t) => t.name === tool)?.one ? 1 : squares, from = -Math.floor((wide - 1) / 2);
    const dab = (a, b) => { for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) changed = kind.paintCell(map, model, a + from + i, b + from + j, tool) || changed; };
    if (!lastPaint) dab(cx, cy);
    while (x !== cx || y !== cy) {
      if (Math.abs(cx - x) >= Math.abs(cy - y)) x += Math.sign(cx - x); else y += Math.sign(cy - y);
      dab(x, y);
    }
    lastPaint = { cx, cy };
    if (!changed) return;
    base = kind.renderBase(map, model, 1, baseAnnotations({ gm: state.gm }));
    redraw();
    save();
  }

  canvas.addEventListener('pointerdown', (ev) => {
    if (readOnly) return;
    history.begin();
    const p = pos(ev);
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* stale/synthetic pointer */ }
    if (pendingAdd) { placePendingSite(p); return; }
    if (tool === 'move') {
      const hitRes = hitOverlay(p);
      selected = hitRes ? hitRes.obj.id : null;
      dragging = hitRes ? hitRes.obj : null;
      lastDragPos = p;
      if (!hitRes && state.gm) {
        // generated/custom sites drag under the Move tool; region names don't
        const sh = hitSite(p);
        if (sh && sh.via === 'seat' && !sh.site.box && (sh.site.custom || sh.site.kind !== 'region')) {
          siteDrag = { site: sh.site, x: sh.site.x, y: sh.site.y, moved: false };
        }
      }
      redraw();
      refreshLists();
    } else if (tool === 'stamp') {
      const piece = placedPiece(stampOpts.kind);
      const s = newStamp((piece ? settleOn(p.x, W) : p.x) / W, (piece ? settleOn(p.y, H) : p.y) / H, {
        kind: stampOpts.kind, size: stampOpts.size, secret: stampOpts.secret,
        color: stampOpts.color || undefined, rot: piece ? stampOpts.rot : 0,
      });
      if (level) s.level = level;
      keepSecret(s);
      (map.stamps ??= []).push(s);
      selected = s.id;
      save(); redraw(); refreshLists();
    } else if (tool === 'draw') {
      drawingPath = newPath(drawOpts.style, {
        secret: drawOpts.secret,
        color: drawOpts.color || undefined,
        width: drawOpts.width || undefined,
      });
      if (level) drawingPath.level = level;
      drawingPath.pts.push([clamp(p.x / W, 0, 1), clamp(p.y / H, 0, 1)]);
      (map.paths ??= []).push(drawingPath);
    } else if (tool === 'marker') {
      const mk = newMarker(p.x / W, p.y / H, markerOpts);
      if (level) mk.level = level;
      keepSecret(mk);
      (map.markers ??= []).push(mk);
      selected = mk.id;
      save(); redraw(); refreshLists();
    } else if (tool === 'label') {
      const text = prompt('Label text:');
      if (text?.trim()) {
        const lb = newLabel(p.x / W, p.y / H, text.trim(), labelSize);
        if (level) lb.level = level;
        keepSecret(lb);
        (map.labels ??= []).push(lb);
        selected = lb.id;
        save(); redraw(); refreshLists();
      }
    } else if (tool === 'key' && keyPanel) {
      const place = kind.keys.at(map, model, level, p.x, p.y, keySpace(kind, map));
      if (place) keyPanel.pick(place);
      else toast(`Nothing to key there. Click ${kind.keyPlaces}.`);
    } else if ((kind.tools || []).some((t) => t.name === tool)) {
      painting = true; lastPaint = null;
      settling?.abort(); settling = null;
      if (kind.paint === 'brush') paintBrush(p);
      else if (kind.paint === 'grid') paintGrid(p);
    }
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (readOnly) return;
    const p = pos(ev);
    if (siteDrag) {
      siteDrag.x = clamp(p.x, 0, W);
      siteDrag.y = clamp(p.y, 0, H);
      if (Math.hypot(p.x - lastDragPos.x, p.y - lastDragPos.y) > 3) siteDrag.moved = true;
      redraw();
    } else if (dragging) {
      if (dragging.pts) {
        // paths move as a whole — translate every point by the drag delta
        const dx = (p.x - lastDragPos.x) / W, dy = (p.y - lastDragPos.y) / H;
        for (const pt of dragging.pts) { pt[0] += dx; pt[1] += dy; }
        lastDragPos = p;
      } else {
        const piece = placedPiece(dragging.kind);
        dragging.x = clamp((piece ? settleOn(p.x, W) : p.x) / W, 0, 1);
        dragging.y = clamp((piece ? settleOn(p.y, H) : p.y) / H, 0, 1);
      }
      redraw(); save();
    } else if (drawingPath) {
      const last = drawingPath.pts[drawingPath.pts.length - 1];
      if (Math.hypot(p.x - last[0] * W, p.y - last[1] * H) > 7) {
        drawingPath.pts.push([clamp(p.x / W, 0, 1), clamp(p.y / H, 0, 1)]);
        redraw();
      }
    } else if (painting) {
      if (kind.paint === 'brush') paintBrush(p);
      else if (kind.paint === 'grid') paintGrid(p);
    }
  });
  canvas.addEventListener('pointerup', () => {
    if (siteDrag) {
      const { site, moved } = siteDrag;
      const nx = clamp(siteDrag.x / W, 0, 1), ny = clamp(siteDrag.y / H, 0, 1);
      siteDrag = null;
      if (moved) {
        suppressClick = true;
        if (site.custom) {
          const s = (map.sites || []).find((o) => customKey(o) === site.key);
          if (s) { s.x = nx; s.y = ny; }
        } else {
          (map.siteEdits ??= {})[site.key] = { ...(map.siteEdits?.[site.key] || {}), x: nx, y: ny };
        }
        rebuild();
        save();
        refreshLists();
      } else {
        redraw();
      }
    }
    if (drawingPath) {
      const pts = drawingPath.pts;
      if (pts.length < 3) {
        map.paths = map.paths.filter((x) => x !== drawingPath); // stray click
      } else {
        // strokes that end near their start close into a loop; borders tint it
        const [sx, sy] = pts[0], [ex, ey] = pts[pts.length - 1];
        if (pts.length > 6 && Math.hypot((ex - sx) * W, (ey - sy) * H) < 18) {
          drawingPath.closed = true;
          if (drawingPath.style === 'border') drawingPath.fill = true;
        }
        selected = drawingPath.id;
        save();
      }
      drawingPath = null;
      redraw(); refreshLists();
    }
    const brushed=painting&&kind.paint==='brush';
    const painted=painting;
    if(brushed)flushDabs();
    dragging = null; painting = false; lastPaint = null;
    if(brushed&&(map.params?.generation==='1.8'||kind.rebuildAfterBrush?.(map)))settleBrush();
    else if(painted&&kind.rebuildAfterPaint?.(map))rebuild(); // rooms and furniture follow the new walls
    else if(painted){refreshKeys();redraw();} // a repainted room can unplace its note
    if(painted)syncClearEdits();
    history.end();syncHistory();
  });
  canvas.addEventListener('pointercancel',()=>{flushDabs();dragging=null;painting=false;drawingPath=null;siteDrag=null;history.end();syncHistory();save();redraw();});

  // double-click a linked marker/stamp to open its entry (works in player view too)
  canvas.addEventListener('dblclick', (ev) => {
    const hitRes = hitOverlay(pos(ev));
    const obj = (hitRes?.list === 'markers' || hitRes?.list === 'stamps') ? hitRes.obj : null;
    if (obj?.to && getEntity(obj.to)) location.hash = `#/e/${obj.to}`;
  });
  // Generated atlas/region sites are real navigation targets too. A linked
  // site opens on one click; the first GM click explicitly offers to create
  // and persist a normal Location with its own town or region map.
  canvas.addEventListener('click', (ev) => {
    if (suppressClick) { suppressClick = false; return; }
    if (tool !== 'move' || pendingAdd) return;
    const p = pos(ev);
    if (hitOverlay(p)) return;
    const sh = hitSite(p);
    if (sh) void openSite(sh.site);
  });
  canvas.addEventListener('mousemove', (ev) => {
    if (painting || dragging || siteDrag || pendingAdd) return;
    if (!readOnly && tool !== 'move') return; // brush/marker tools keep their crosshair
    const p = pos(ev);
    const hitRes = hitOverlay(p);
    const sh = !hitRes ? hitSite(p) : null;
    const siteClickable = sh && (state.gm || linkedSite(sh.site));
    canvas.style.cursor = hitRes?.obj?.to || siteClickable ? 'pointer' : 'default';
  });

  function placePendingSite(p) {
    const add = pendingAdd;
    pendingAdd = null;
    suppressClick = true;
    canvas.style.cursor = 'default';
    if (add.kind === 'spot') { void mapSpot(p); return; }
    const noun = add.kind === 'region' ? 'region' : add.kind === 'landmark' ? add.label.toLowerCase()
      : add.townSize === 2 ? 'village'
        : add.townSize === 3 ? 'town' : 'city';
    const name = prompt(`Name the new ${noun}:`, add.kind === 'landmark' ? landmarkName(makeRng(String(Math.random())), add.what, map.params?.era === 'modern')
      : randomName(add.kind === 'region' ? 'region' : nameStyleForType('location', worldPeriod())));
    if (!name?.trim()) { refreshLists(); return; }
    const site = { id: uid(), kind: add.kind, name: name.trim(), x: clamp(p.x / W, 0, 1), y: clamp(p.y / H, 0, 1) };
    if (add.kind === 'landmark') site.what = add.what;
    else if (add.kind !== 'region') {
      site.size = add.size;
      site.townSize = add.townSize;
    }
    (map.sites ??= []).push(site);
    rebuild();
    save();
    refreshLists();
  }

  const onKey = (ev) => {
    if((ev.ctrlKey||ev.metaKey)&&!readOnly&&!/INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) {
      if(ev.key.toLowerCase()==='z'){ev.preventDefault();restoreHistory(ev.shiftKey?'redo':'undo');return;}
      if(ev.key.toLowerCase()==='y'){ev.preventDefault();restoreHistory('redo');return;}
    }
    if (ev.key === 'Escape' && pendingAdd) {
      pendingAdd = null;
      canvas.style.cursor = 'default';
      refreshLists();
    }
    if (ev.key.toLowerCase() === 'r' && selected && !readOnly && !ev.ctrlKey && !ev.metaKey && !/INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) {
      const s = (map.stamps || []).find((o) => o.id === selected);
      if (s && placedPiece(s.kind)) turnPiece(s, ev.shiftKey ? 15 : 90);
    }
    if (ev.key === 'Delete' && selected && !readOnly) {
      map.markers = (map.markers || []).filter((m) => m.id !== selected);
      map.labels = (map.labels || []).filter((l) => l.id !== selected);
      map.stamps = (map.stamps || []).filter((s) => s.id !== selected);
      map.paths = (map.paths || []).filter((pa) => pa.id !== selected);
      selected = null;
      save(); redraw(); refreshLists();
    }
  };
  window.addEventListener('keydown', onKey);

  // ---------- panel ----------
  const panel = el('div', { class: 'mapedit-panel' });

  function toolBtn(name, label, title) {
    return el('button', {
      class: tool === name ? 'on' : '', title: title || '',
      onclick: (ev) => {
        tool = name;
        toolRow.querySelectorAll('button').forEach((b) => b.classList.remove('on'));
        ev.target.classList.add('on');
        canvas.style.cursor = name === 'move' ? 'default' : 'crosshair';
        markerOptsRow.style.display = name === 'marker' ? '' : 'none';
        labelOptsRow.style.display = name === 'label' ? '' : 'none';
        const painter = (kind.tools || []).find((t) => t.name === name);
        brushOptsRow.style.display = painter && !painter.one ? '' : 'none';
        stampOptsRow.style.display = name === 'stamp' ? '' : 'none';
        drawOptsRow.style.display = name === 'draw' ? '' : 'none';
      },
    }, label);
  }

  function paramRow(label, input) {
    return el('div', { class: 'param-row' }, el('label', {}, label), input);
  }
  function slider(value, min, max, step, oninput, onchange = null) {
    // min/max/step must be set before value, or the browser snaps value to the default step
    return el('input', {
      type: 'range', min, max, step, value,
      oninput: (ev) => oninput(Number(ev.target.value)),
      onchange: onchange ? (ev) => onchange(Number(ev.target.value)) : null,
    });
  }

  const p = map.params;

  /** A generated floor plan nobody has touched: nothing to compare or lose. */
  const untouched = () => kind.gridKind && !map.grid && !(map.grids || []).some(Boolean)
    && !['markers', 'stamps', 'labels', 'paths'].some((k) => map[k]?.length) && !Object.keys(map.keys || {}).length;
  function applyCandidate(candidate) {
    replaceMapData(map,candidate);seedInput.value=map.seed;syncParamRows();rebuild();save();refreshLists();
  }

  function confirmDiscardGrid() {
    if (kind.gridKind && (map.grid || (map.grids || []).some(Boolean))) {
      if (!confirm('This regenerates the layout and discards your painted edits. Continue?')) return false;
      map.grid = null;
      map.grids = null;
    }
    return true;
  }

  const generatedRecordCount = (records, prefixes = null) => Object.keys(records || {})
    .filter((key) => !key.startsWith('custom:')
      && (!prefixes || prefixes.some((prefix) => key.startsWith(prefix)))).length;
  function confirmGeneratedSiteChange(subject, prefixes = null) {
    if (readOnly) return false;
    const links = generatedRecordCount(map.scaleLinks, prefixes);
    const edits = generatedRecordCount(map.siteEdits, prefixes);
    if (!links && !edits) return true;
    const linkWord = links === 1 ? 'link' : 'links';
    const editWord = edits === 1 ? 'edit' : 'edits';
    return confirm(`${subject} can orphan ${links} ${linkWord} and ${edits} site ${editWord}. Continue?`);
  }

  const seedInput = el('input', { type: 'text', value: map.seed, style: 'width:110px', disabled: readOnly });
  async function commitSeed(next, force = false) {
    if (readOnly) return;
    const value = String(next);
    const changedSeed = value !== String(map.seed);
    if (!changedSeed && !force) return;
    const candidate=structuredClone(map);candidate.seed=value;
    if(kind.gridKind){candidate.grid=null;candidate.grids=null;}
    if(untouched()){applyCandidate(candidate);return;}
    await showGenerationPreview(candidate,'Regenerate map');seedInput.value=map.seed;
  }

  // generic param rows from the kind's declarative schema (see mapcore.js)
  const paramSection = el('div', {});
  const paramRowEls = [];
  let syncTools = () => {}; // paint tools may also have show(params); set once the tool row exists
  let syncVtt = () => {}; // the VTT export of a picture needs its grid
  // a select's options: [value, label] rows, in groups when the kind has them
  const optionNodes = (options) => (Array.isArray(options)
    ? options.map((g) => el('optgroup', { label: g.label }, optionNodes(g.options)))
    : Object.entries(options).map(([v, l]) => el('option', { value: v }, l)));
  const syncParamRows = () => {
    for (const { spec, row, input } of paramRowEls) {
      row.style.display = !spec.show || spec.show(p) ? '' : 'none';
      if (typeof spec.options === 'function') { // options may follow other settings
        const options = spec.options(p), now = JSON.stringify(options);
        if (input.dataset.options !== now) { input.dataset.options = now; input.replaceChildren(...optionNodes(options)); }
      }
      if(input.type==='checkbox')input.checked=!!(p[spec.key]??spec.absent);else input.value=String(p[spec.key]??spec.absent);
      if(input.tagName==='SELECT'&&input.selectedIndex<0)input.selectedIndex=input.options.length-1; // e.g. more floors than this building has
    }
    syncTools();
    syncVtt();
    numbersRow.style.display = hasRoomNumbers() ? '' : 'none';
    syncClearEdits();
  };
  // player images can show room numbers, where the map draws any
  const hasRoomNumbers = () => (typeof kind.numberedRooms === 'function' ? kind.numberedRooms(map) : !!kind.numberedRooms);
  const numbered = kind.numbered || 'room';
  const numbersRow = paramRow(`Player ${numbered} numbers`, el('input', {
    type: 'checkbox', title: `Show ${numbered} numbers on player-safe images and VTT files. GM images always show them, with their names.`,
    onchange: (ev) => { playerRoomNumbers = ev.target.checked; },
  }));
  const clearEditsButton = kind.clearEdits && !readOnly ? el('button', {
    class: 'ghost small', onclick: () => {
      if (!confirm(kind.clearEdits.confirm)) return;
      kind.clearEdits.run(map);
      rebuild(); save(); syncClearEdits();
    },
  }, kind.clearEdits.label) : el('span');
  const syncClearEdits = () => { clearEditsButton.style.display = kind.clearEdits?.has(map) ? '' : 'none'; };
  for (const spec of kind.params || []) {
    const cur = () => p[spec.key] ?? spec.absent;
    // params can add/remove/rename generated sites — the site rows must not
    // keep serving stale closures after the model changed under them
    const changed = () => { syncParamRows(); rebuild(); save(); refreshLists(); };
    const commit = async (value, restore) => {
      if (readOnly) { restore(); return; }
      if (Object.is(value, cur())) { restore(); return; }
      // settings that draw nothing (spec.noRebuild) save without rebuilding the map
      if (spec.noRebuild) {
        if (Object.is(value, spec.absent)) delete p[spec.key]; else p[spec.key] = value;
        restore(); syncParamRows(); save();
        return;
      }
      if(spec.preview){
        const candidate=structuredClone(map);candidate.params[spec.key]=value;
        spec.adjust?.(candidate.params,{...p});
        if(spec.confirmGrid){candidate.grid=null;candidate.grids=null;}
        if(untouched()){applyCandidate(candidate);return;}
        restore();await showGenerationPreview(candidate,`Preview ${spec.label.toLowerCase()}`,spec.regeneratesSites);restore();return;
      }
      if (spec.regeneratesSites
          && !confirmGeneratedSiteChange(`Changing ${spec.label.toLowerCase()}`, spec.regeneratesSites)) {
        restore();
        return;
      }
      if (spec.confirmGrid && !confirmDiscardGrid()) {
        restore();
        return;
      }
      const before = { ...p };
      p[spec.key] = value;
      spec.adjust?.(p, before);
      restore();
      changed();
    };
    let input;
    if (spec.type === 'slider') {
      if (spec.regeneratesSites || spec.preview) {
        input = slider(cur(), spec.min, spec.max, spec.step, () => {}, (v) => {
          commit(v, () => { input.value = cur(); });
        });
      } else {
        input = slider(cur(), spec.min, spec.max, spec.step, (v) => {
          commit(v, () => { input.value = cur(); });
        });
      }
    } else if (spec.type === 'checkbox') {
      input = el('input', {
        type: 'checkbox', checked: !!cur(),
        onchange: (ev) => {
          commit(ev.target.checked, () => { ev.target.checked = !!cur(); });
        },
      });
    } else if (spec.type === 'number') {
      input = el('input', {
        type: 'number', min: spec.min, max: spec.max, value: cur(), style: 'width:70px',
        onchange: (ev) => {
          const value = clamp(Number(ev.target.value), spec.min, spec.max);
          commit(value, () => { ev.target.value = cur(); });
        },
      });
    } else { // select
      input = el('select', {
        onchange: (ev) => {
          const value = spec.numeric ? Number(ev.target.value) : ev.target.value;
          commit(value, () => { ev.target.value = String(cur()); });
        },
      }, typeof spec.options === 'function' ? [] : optionNodes(spec.options)); // syncParamRows picks the value
    }
    if (spec.title) input.title = spec.title;
    input.disabled = readOnly;
    const row = paramRow(spec.label, input);
    paramRowEls.push({ spec, row, input });
    paramSection.append(row);
  }
  syncParamRows();

  function restoreHistory(direction) {
    if(readOnly||state.worldId!==originWorld||previewController)return;
    if(!history[direction]())return;
    selected=null;seedInput.value=map.seed;syncParamRows();rebuild();refreshLists();refreshPicture();syncHistory();scheduleSave(e);
  }
  async function showGenerationPreview(candidate,title,prefixes=null) {
    if(readOnly||previewController||state.worldId!==originWorld)return false;
    const original=JSON.stringify(map),controller=new AbortController();previewController=controller;
    const before=el('canvas',{'aria-label':'Current map'}),after=el('canvas',{'aria-label':'Proposed map'});
    renderMap(before,map,{gm:state.gm,model,level,hiddenLinkIds});
    const progress=el('p',{class:'muted',role:'status'},'Generating a local preview…');
    const apply=el('button',{class:'primary',disabled:true},'Apply this map');
    const cancel=el('button',{},'Keep current map');
    const links=generatedRecordCount(map.scaleLinks,prefixes),edits=generatedRecordCount(map.siteEdits,prefixes);
    const painted=!!(map.grid||map.grids?.some(Boolean))&&!candidate.grid&&!candidate.grids?.some(Boolean);
    const stray=el('div',{class:'notice warn',style:'display:none',role:'status'});
    const dialog=el('dialog',{class:'map-generation-dialog','aria-label':title},
      el('h2',{},title),el('p',{},'Compare the result before applying. Your placed objects, terrain strokes, custom sites and linked entries are retained.'),
      kind.keepPlaces?stray:links||edits?el('div',{class:'notice warn'},`${links} generated-site links and ${edits} generated-site edits may no longer match this layout. Their records stay available for repair.`):null,
      painted?el('div',{class:'notice warn'},'Applying replaces the painted floor layout. Undo can restore it.'):null,
      el('div',{class:'map-generation-compare'},el('figure',{},el('figcaption',{},'Current'),before),el('figure',{},el('figcaption',{},'Preview'),after)),
      progress,el('div',{class:'row'},cancel,apply));
    document.body.append(dialog);dialog.showModal();
    return await new Promise(resolve=>{
      let finished=false;
      const close=accepted=>{if(finished)return;finished=true;controller.abort();dialog.close();dialog.remove();previewController=null;resolve(accepted);};
      cancel.onclick=()=>close(false);dialog.addEventListener('cancel',event=>{event.preventDefault();close(false);});
      controller.signal.addEventListener('abort',()=>close(false),{once:true});
      apply.onclick=()=>{
        if(state.worldId!==originWorld||getEntity(id)!==e||JSON.stringify(map)!==original){toast('The map changed while this preview was open. Generate a fresh preview.');close(false);return;}
        applyCandidate(candidate);close(true);
      };
      const previewLevel=Math.min(level,(kind.levelCount?.(candidate)||1)-1);
      previewModel(candidate,kind,{signal:controller.signal,level:previewLevel,onProgress:p=>{progress.textContent=p<1?'Generating geography…':'Drawing the preview…';}}).then(nextModel=>{
        if(finished)return;
        if(kind.keepPlaces){ // names, maps and notes follow their places into the new layout
          const lost=kind.keepPlaces(candidate,model,nextModel),n=lost.names+lost.links;
          if(candidate.placeNames||candidate.streetNames)nextModel=kind.buildModel(candidate,previewLevel);
          const parts=[lost.names&&`${lost.names} ${lost.names===1?'name':'names'} you gave`,lost.links&&`${lost.links} linked ${lost.links===1?'map or note':'maps and notes'}`].filter(Boolean);
          if(n){stray.textContent=`${parts.join(' and ')} ${n===1?'has':'have'} no place in this layout. Undo can bring ${n===1?'it':'them'} back.`;stray.style.display='';}
        }
        renderMap(after,candidate,{gm:state.gm,model:nextModel,level:previewLevel,hiddenLinkIds});progress.textContent='Preview ready. Nothing changes until you apply.';apply.disabled=false;
      }).catch(error=>{if(error.name==='AbortError')return;progress.textContent=`Could not generate the preview: ${error.message}`;});
    });
  }
  const undoButton=el('button',{disabled:true,onclick:()=>restoreHistory('undo'),title:'Undo map edit (Ctrl+Z)'},'↶ Undo');
  const redoButton=el('button',{disabled:true,onclick:()=>restoreHistory('redo'),title:'Redo map edit (Ctrl+Shift+Z)'},'↷ Redo');
  syncHistory=()=>{undoButton.disabled=readOnly||!history.canUndo;redoButton.disabled=readOnly||!history.canRedo;};
  const layerControls=el('details',{class:'map-editor-layers'},el('summary',{},'Visible editing layers'),el('p',{class:'muted small'},'These switches affect this editor only. Exports use your normal GM/player visibility.'),
    Object.entries({base:'Generated map',markers:'Markers',stamps:'Placed objects',paths:'Drawings',labels:'Labels'}).map(([key,label])=>el('label',{},el('input',{type:'checkbox',checked:true,onchange:ev=>{layers[key]=ev.target.checked;selected=null;redraw();}}),label)));

  // tools per kind, from the registry
  const moveToolBtn = toolBtn('move', '✋ Move', 'Select and drag markers/labels');
  const toolRow = el('div', { class: 'tool-row' }, moveToolBtn);
  const shownTools = [];
  for (const t of kind.tools || []) {
    const btn = toolBtn(t.name, t.label, t.title);
    toolRow.append(btn);
    if (t.show) shownTools.push([t, btn]);
  }
  syncTools = () => {
    for (const [t, btn] of shownTools) {
      const visible = t.show(p);
      btn.style.display = visible ? '' : 'none';
      if (!visible && tool === t.name) moveToolBtn.click();
    }
  };
  syncTools();
  toolRow.append(
    kind.pieceCell ? toolBtn('stamp', '🪑 Place', 'Place furniture, props and symbols. Press R to turn the selected piece.')
      : toolBtn('stamp', '🏰 Place', 'Place a building or landmark: houses, castles, cities, forests…'),
    toolBtn('draw', '✏️ Draw', 'Draw roads, rivers, borders, travel routes and walls'),
    toolBtn('marker', '📍 Marker'),
    toolBtn('label', '🔤 Label'));
  const keyToolBtn = kind.keys && state.gm ? toolBtn('key', '🗝 Key', `Click ${kind.keyPlaces} to add a GM note`) : null;
  if (keyToolBtn) toolRow.append(keyToolBtn);
  toolRow.querySelector('button').classList.add('on');
  if (keyToolBtn) {
    keyPanel = mapKeyPanel({
      e, map, kind, model: () => model, level: () => level, save, redraw, locationType: locationTypeKey,
      useKeyTool: () => keyToolBtn.click(),
    });
    refreshKeys = () => keyPanel.refresh();
    refreshKeys();
  }
  if (kind.populate && state.gm) {
    const pop = populatePanel({
      e, map, kind, model: () => model, save, redraw, refreshLists: () => refreshLists(),
      locationType: locationTypeKey, personType: personTypeKey,
    });
    refreshPopulate = () => {
      if (canPopulate(model)) { pop.refresh(); populateWrap.replaceChildren(pop.element); } else populateWrap.replaceChildren();
    };
    refreshPopulate();
  }
  if (kind.journeys && state.gm) journeys = journeyPanel({ e, map, kind, model: () => model, save, redraw });

  const brushOptsRow = el('div', { style: 'display:none' }, ...(kind.paint === 'grid' ? [paramRow('Brush width', el('select', {
    onchange: (ev) => { squares = Number(ev.target.value); },
  }, [1, 2, 3, 5, 8].map((v) => el('option', { value: v, selected: v === squares }, v === 1 ? '1 square' : `${v} squares`))))] : [
    paramRow('Brush size', slider(brush.r, 0.015, 0.12, 0.005, (v) => { brush.r = v; })),
    paramRow('Strength', slider(brush.strength, 0.03, 0.2, 0.01, (v) => { brush.strength = v; }))]));

  const markerOptsRow = el('div', { style: 'display:none' },
    paramRow('Shape', el('select', { onchange: (ev) => { markerOpts.shape = ev.target.value; } },
      MARKER_SHAPES.map((s) => el('option', { value: s }, s)))),
    paramRow('Color', el('div', { class: 'row', style: 'gap:4px' },
      MARKER_COLORS.map((c) => colorSwatch(c, markerOpts.color === c, (ev) => {
        markerOpts.color = c;
        markSwatch(markerOptsRow, ev.currentTarget);
      })))),
    paramRow('🔒 Secret', el('input', {
      type: 'checkbox', title: 'Secret markers are only visible in GM view and GM exports (traps, hidden doors, ambushes…)',
      onchange: (ev) => { markerOpts.secret = ev.target.checked; },
    })));

  const labelOptsRow = el('div', { style: 'display:none' },
    paramRow('Size', el('select', { onchange: (ev) => { labelSize = Number(ev.target.value); } },
      [[16, 'Small'], [24, 'Medium'], [34, 'Large'], [48, 'Huge (region)']].map(([v, l]) => el('option', { value: v, selected: v === 24 }, l)))));

  // A swatch is only a color square, so it carries its name for screen
  // readers and hover, and aria-pressed says which one is picked.
  function colorSwatch(c, picked, onclick) {
    const name = SWATCH_NAMES[c.toLowerCase()] || c;
    return el('button', {
      class: 'legend-swatch', title: name, 'aria-label': `Color: ${name}`, 'aria-pressed': picked ? 'true' : 'false',
      style: `background:${c};width:20px;height:20px;padding:0;border:2px solid ${picked ? '#fff' : 'transparent'}`,
      onclick,
    });
  }
  function markSwatch(wrap, picked) {
    wrap.querySelectorAll('.legend-swatch').forEach((b) => {
      b.style.borderColor = b === picked ? '#fff' : 'transparent';
      b.setAttribute('aria-pressed', b === picked ? 'true' : 'false');
    });
  }

  function swatchRow(colors, get, set) {
    const wrap = el('div', { class: 'row', style: 'gap:4px' },
      el('button', {
        class: 'ghost small', title: 'Use the default color', 'aria-label': 'Use the default color', style: 'padding:0 6px',
        onclick: () => {
          set('');
          markSwatch(wrap, null);
        },
      }, '↺'),
      colors.map((c) => colorSwatch(c, get() === c, (ev) => {
        set(c);
        markSwatch(wrap, ev.currentTarget);
      })));
    return wrap;
  }

  const stampColorRow = paramRow('Color', swatchRow(STAMP_COLORS, () => stampOpts.color, (c) => { stampOpts.color = c; }));
  const stampTurnRow = paramRow('Turn', el('select', { title: 'Press R to turn a placed piece, Shift+R for a small turn.', onchange: (ev) => { stampOpts.rot = Number(ev.target.value); } },
    [[0, 'Back at the top'], [90, 'Back to the right'], [180, 'Back at the bottom'], [270, 'Back to the left'], [45, 'Diagonal ↗'], [135, 'Diagonal ↘'], [225, 'Diagonal ↙'], [315, 'Diagonal ↖']].map(([v, l]) => el('option', { value: v }, l))));
  const syncStampRows = () => {
    const piece = placedPiece(stampOpts.kind);
    stampColorRow.style.display = !piece || piece.tints ? '' : 'none';
    stampTurnRow.style.display = piece ? '' : 'none';
  };
  const stampOptions = (kinds) => kinds.map((v) => el('option', { value: v }, stampLabel(v)));
  const stampOptsRow = el('div', { style: 'display:none' },
    paramRow('Object', el('select', { onchange: (ev) => { stampOpts.kind = ev.target.value; syncStampRows(); } },
      stampGroups.flatMap(([label, kinds]) => (label ? [el('optgroup', { label }, stampOptions(kinds))] : stampOptions(kinds))))),
    stampTurnRow,
    paramRow('Size', slider(stampOpts.size, 0.6, 2.4, 0.1, (v) => { stampOpts.size = v; })),
    stampColorRow,
    paramRow('🔒 Secret', el('input', {
      type: 'checkbox', title: 'Secret stamps are only visible in GM view and GM exports (the hidden fortress…)',
      onchange: (ev) => { stampOpts.secret = ev.target.checked; },
    })));
  syncStampRows();

  const drawOptsRow = el('div', { style: 'display:none' },
    paramRow('Style', el('select', {
      title: 'End a border stroke near its start to close it into a tinted territory',
      onchange: (ev) => { drawOpts.style = ev.target.value; },
    }, Object.entries(PATH_STYLES).map(([v, s]) => el('option', { value: v, selected: v === drawOpts.style }, s.label)))),
    paramRow('Color', swatchRow([...new Set([...Object.values(PATH_STYLES).map((s) => s.color), '#e0a72c', '#4a9e6f'])],
      () => drawOpts.color, (c) => { drawOpts.color = c; })),
    paramRow('Width', slider(6, 2, 14, 1, (v) => { drawOpts.width = v; })),
    paramRow('🔒 Secret', el('input', {
      type: 'checkbox', title: 'Secret drawings never appear to players, such as a true border or smugglers’ route.',
      onchange: (ev) => { drawOpts.secret = ev.target.checked; },
    })));

  // marker & label lists
  const rebuildSoon = debounce(() => rebuild(), 450); // renames re-render calmly
  const listsWrap = el('div', {});
  function refreshLists() {
    listsWrap.innerHTML = '';
    // Player preview must hide secret overlay items here too, not just on the
    // canvas. drawOverlay and hitOverlay apply the same rule, including links
    // to GM-only entries.
    const shown = (list) => (list || []).filter((o) => !overlayHidden(o) && onLevel(o));
    const linkables = visibleEntities()
      .filter((x) => x.id !== e.id)
      .sort((a, b) => compareNames(a.name, b.name));
    const linkSelect = (obj) => el('select', {
      title: 'Link to an entry. Double-click the item on the map to open it. Linked items appear in that entry’s backlinks and in the PDF map key.',
      disabled: readOnly,
      onchange: (ev) => {
        obj.to = ev.target.value || null;
        const target = obj.to ? getEntity(obj.to) : null;
        if (target && !(obj.label || '').trim()) obj.label = target.name;
        save(); redraw(); refreshLists();
      },
    },
      el('option', { value: '' }, '— link —'),
      linkables.map((x) => el('option', { value: x.id, selected: x.id === obj.to }, x.name)));
    const secretBtn = (obj) => el('button', {
      class: 'ghost', title: obj.secret ? 'Secret (GM only). Click to reveal it to players.' : 'Visible to players. Click to make it secret.',
      disabled: readOnly,
      style: obj.secret ? 'color:var(--accent)' : 'opacity:.45',
      onclick: async () => {
        if (obj.secret) {
          // revealing asks which session to log it on (1.9); hiding doesn't
          const list = ['markers', 'stamps', 'labels', 'paths'].find((l) => (map[l] || []).includes(obj));
          obj.id ??= uid();
          if (!list || !(await confirmReveal(e, { kind: 'overlay', list, ref: obj.id }))) return;
        } else obj.secret = true;
        save(); redraw(); refreshLists();
      },
    }, '🔒');
    const deleteBtn = (list, obj) => el('button', {
      class: 'ghost', disabled: readOnly, onclick: () => {
        map[list] = map[list].filter((o) => o.id !== obj.id);
        if (selected === obj.id) selected = null;
        save(); redraw(); refreshLists();
      },
    }, '✕');

    // ---- regions & settlements: generated sites + everything the user added ----
    // GM rows rename in place (blank returns to the generated name), open or
    // create the linked map one scale down, and hide/remove sites. Players see
    // only linked, non-secret sites — exactly what the canvas offers them.
    const siteKinds = new Set(kind.siteKinds || []);
    const renameSite = (site, value) => {
      // keep the row's own site object current too — a Create click right
      // after typing must not resurrect the pre-rename name
      site.name = value;
      if (site.place != null) {
        map.placeNames ??= {};
        if (value.trim()) map.placeNames[site.place] = value.trim(); else delete map.placeNames[site.place];
      } else if (site.custom) {
        const s = (map.sites || []).find((o) => customKey(o) === site.key);
        if (s) s.name = value;
      } else {
        (map.siteEdits ??= {})[site.key] = { ...(map.siteEdits?.[site.key] || {}), name: value };
      }
      save();
      rebuildSoon();
    };
    // Renaming a linked site offers to carry the name across the link — asked
    // once when the edit is finished (change), never per keystroke. Declining
    // keeps the two names deliberately diverged, and we never ask again unless
    // the site is renamed again. A carried rename is a REAL entity rename, so
    // it must offer the [[wiki-link]] rewrite exactly like the entity page.
    const syncSiteRename = async (site, value) => {
      const name = value.trim();
      const linked = linkedSite(site);
      let target = linked?.id === e.id ? e : linked;
      if (!name || !target || target.name.trim() === name) return;
      const promptName = target.name.trim();
      if (!confirm(`Also rename the linked entry “${promptName}” to “${name}”?`)) return;
      // Finish any saves left by a recently closed view, then reacquire the
      // target so a stale debounced object cannot overwrite this rename.
      await flushSaves();
      const currentLinked = linkedSite(site);
      target = currentLinked?.id === e.id ? e : currentLinked;
      if (!target || target.name.trim() === name) return;
      const oldName = target.name.trim();
      target.name = name;
      const entities = [...state.entities.values()].map((src) => src.id === e.id ? e : src);
      const plan = planWikiRenames(oldName, name, entities);
      if (target.map?.kind === 'region' && (target.map.params?.title || '').trim() === oldName.trim()) {
        target.map.params.title = name;
      }
      await saveEntity(target);
      // carry the name to every other map that tracks the same entry (and up
      // to the parent world map when this site was inherited from it)
      const syncedMaps = syncLinkedSiteNames(entities, target.id, name,
        (id) => id === e.id ? e : getEntity(id), oldName);
      for (const src of syncedMaps) {
        if (src.id === e.id) save();
        else await saveEntity(src);
      }
      if (plan && confirm(`Also update ${plan.total} [[link${plan.total === 1 ? '' : 's'}]] to “${oldName}” in ${plan.entries} ${plan.entries === 1 ? 'entry' : 'entries'}?`)) {
        await plan.apply();
      }
      toast(`Renamed ${oldName} → ${name}`);
      refreshLists();
    };
    const queueSiteRename = (site, value) => {
      const capturedValue = String(value || '');
      siteRenameQueue = siteRenameQueue.then(() => syncSiteRename(site, capturedValue)).catch((err) => {
        console.error('linked site rename failed', err);
        toast('The site name was saved, but its linked entry could not be updated.');
      });
      return siteRenameQueue;
    };
    const removeSite = (site) => {
      if (site.custom && !site.inherited) {
        map.sites = (map.sites || []).filter((o) => customKey(o) !== site.key);
        if (map.scaleLinks) delete map.scaleLinks[site.key];
      } else {
        // generated AND inherited sites soft-hide with a restore row —
        // inherited ones carry seat/townSeed/origin provenance that a
        // hard delete could never reconstruct
        (map.siteEdits ??= {})[site.key] = { ...(map.siteEdits?.[site.key] || {}), hidden: true, name: site.name };
      }
      save(); rebuild(); refreshLists();
    };
    const siteRow = (site) => {
      const plain = site.kind === 'feature'; // a name on the map and nothing more
      const target = plain ? null : linkedSite(site);
      const broken = plain ? null : brokenSiteLink(site);
      const drill = drillKindOf(site) || 'map', drillMap = drillWord(site);
      const what = site.kind === 'landmark' ? `${landmarkWord(map, site)}. ` : '';
      const repairTargets = broken ? [...state.entities.values()]
        .filter((candidate) => candidate.id !== e.id && opens(site, candidate))
        .sort((a, b) => compareNames(a.name, b.name)) : [];
      if (!state.gm) {
        return el('div', { class: 'mk-row' },
          el('span', { style: 'flex:1;font-size:12.5px' }, site.name),
          el('button', {
            class: 'ghost small', title: `Open ${target.name}'s ${drillMap}`,
            onclick: () => { void openSite(site); },
          }, `Open ${drill}`));
      }
      return el('div', { class: 'mk-row' },
        el('input', {
          type: 'text', value: site.name,
          title: `${what}${site.custom ? 'Rename this site.' : 'Rename this site. Leave it blank to use the generated name.'}`,
          placeholder: site.generated || '',
          oninput: (ev) => renameSite(site, ev.target.value),
          onchange: (ev) => { void queueSiteRename(site, ev.target.value); },
        }),
        broken ? el('select', {
          title: broken.reason === 'deleted'
            ? `${site.name} was linked to a deleted entry. Choose another ${drillMap}.`
            : `Choose another ${drillMap} for ${site.name}.`,
          onchange: (ev) => {
            const chosen = getEntity(ev.target.value);
            ev.target.value = '';
            if (chosen) void relinkSite(site, chosen);
          },
        },
          el('option', { value: '' }, repairTargets.length ? 'Relink to…' : 'No maps to relink'),
          repairTargets.map((candidate) => el('option', { value: candidate.id }, candidate.name))) : null,
        plain ? null : el('button', {
          class: 'ghost small',
          title: target
            ? `Open ${target.name}'s ${drillMap}`
            : broken
              ? `This link is broken. Relink ${site.name} or create a replacement.`
              : site.kind === 'landmark' ? `Make a map of ${site.name}: a building, a dungeon or a place outdoors`
                : `Create a Location and ${drillMap} for ${site.name}`,
          onclick: () => { void openSite(site); },
        }, target ? `Open ${drill}` : broken ? `Recreate ${drill}` : `Create ${drill}`),
        site.place != null ? null : el('button', {
          class: 'ghost',
          title: site.custom && !site.inherited ? 'Remove this added site' : 'Hide this site (restore below)',
          onclick: () => removeSite(site),
        }, '✕'));
    };
    const hiddenRow = ([key, edit]) => el('div', { class: 'mk-row' },
      el('span', { style: 'flex:1;font-size:12.5px;opacity:.55;text-decoration:line-through' }, edit.name || key),
      el('button', {
        class: 'ghost', title: 'Restore this generated site',
        onclick: () => {
          delete map.siteEdits[key].hidden;
          save(); rebuild(); refreshLists();
        },
      }, '↺'));
    const siteSection = (title, sites, hidden, addButtons) => {
      const shown = state.gm ? sites : sites.filter((site) => site.kind !== 'feature' && linkedSite(site));
      if (!shown.length && !hidden.length && !addButtons?.length) return;
      listsWrap.append(el('h3', {}, title));
      const list = el('div', { class: 'marker-list' });
      for (const site of shown) list.append(siteRow(site));
      if (state.gm) for (const entry of hidden) list.append(hiddenRow(entry));
      listsWrap.append(list);
      if (addButtons?.length) listsWrap.append(el('div', { class: 'tool-row', style: 'margin-top:4px' }, addButtons));
    };
    const addBtn = (label, title, add) => el('button', {
      class: 'ghost small',
      title,
      onclick: () => {
        pendingAdd = typeof add === 'function' ? add() : add;
        canvas.style.cursor = 'crosshair';
        toast(pendingAdd.kind === 'spot' ? 'Click the spot to map (Esc cancels)' : 'Click the map to place it (Esc cancels)');
      },
    }, label);
    if (siteKinds.size) {
      const hiddenEntries = state.gm
        ? Object.entries(map.siteEdits || {}).filter(([, edit]) => edit?.hidden)
        : [];
      const canAdd = state.gm && !readOnly;
      if (siteKinds.has('region')) {
        siteSection('Regions', currentRegions(),
          hiddenEntries.filter(([key]) => key.startsWith('nation:')),
          canAdd ? [addBtn('+ Region', 'Click the map to place a region seat. You can then open its region map.', { kind: 'region' })] : []);
      }
      if (siteKinds.has('settlement')) {
        siteSection('Settlements', currentSettlements(),
          hiddenEntries.filter(([key]) => key.startsWith('world:') || key.startsWith('region:') || key.startsWith('custom:inh-')),
          canAdd ? [
            addBtn('+ Village', 'Click the map to place a village.', { kind: 'settlement', size: 2, townSize: 2 }),
            addBtn('+ Town', 'Click the map to place a town.', { kind: 'settlement', size: 2, townSize: 3 }),
            addBtn('+ City', 'Click the map to place a city.', { kind: 'settlement', size: 3, townSize: 4 }),
          ] : []);
      }
      if (siteKinds.has('landmark')) {
        const kinds = canAdd && kind.landmarkKinds?.(map);
        if (kinds && !kinds[landmarkKind]) landmarkKind = Object.keys(kinds)[0];
        siteSection('Landmarks', currentLandmarks(), hiddenEntries.filter(([key]) => key.startsWith('landmark:')), kinds ? [
          el('select', { 'aria-label': 'Kind of landmark to add', onchange: (ev) => { landmarkKind = ev.target.value; } },
            Object.entries(kinds).map(([key, label]) => el('option', { value: key, selected: key === landmarkKind }, label))),
          addBtn('+ Add', 'Click the map to place this landmark.', () => ({ kind: 'landmark', what: landmarkKind, label: kinds[landmarkKind] })),
        ] : []);
      }
      if (siteKinds.has('feature') && state.gm) {
        siteSection('Named places', featureSites(map, model), hiddenEntries.filter(([key]) => key.startsWith('feature:')), []);
      }
    }
    if (hasSpots(map) && state.gm && !readOnly) {
      listsWrap.append(el('div', { class: 'tool-row', style: 'margin-top:8px' },
        addBtn('🎯 Map a spot…', 'Click anywhere on this map to make a close-up map of that spot, to suit what is there. A secret marker links to it.', { kind: 'spot' })));
    }

    if (shown(map.markers).length) {
      listsWrap.append(el('h3', {}, 'Markers'));
      const ml = el('div', { class: 'marker-list' });
      for (const mk of shown(map.markers)) {
        ml.append(el('div', { class: 'mk-row', style: selected === mk.id ? 'outline:1px dashed #7fd7ff;border-radius:4px' : '' },
          el('span', { class: 'legend-swatch', style: `background:${mk.color}` }),
          el('input', {
            type: 'text', value: mk.label, placeholder: '(no label)',
            disabled: readOnly,
            oninput: (ev) => { mk.label = ev.target.value; save(); redraw(); },
            onfocus: () => { selected = mk.id; redraw(); },
          }),
          linkSelect(mk), secretBtn(mk), deleteBtn('markers', mk)));
      }
      listsWrap.append(ml);
    }
    if (shown(map.stamps).length) {
      listsWrap.append(el('h3', {}, 'Placed things'));
      const sl = el('div', { class: 'marker-list' });
      for (const s of shown(map.stamps)) {
        sl.append(el('div', { class: 'mk-row', style: selected === s.id ? 'outline:1px dashed #7fd7ff;border-radius:4px' : '' },
          placedPiece(s.kind) && !readOnly
            ? el('button', { class: 'ghost small', title: 'Turn a quarter (R; Shift+R turns it a little)', 'aria-label': `Turn the ${stampLabel(s.kind).toLowerCase()}`, onclick: () => { selected = s.id; turnPiece(s, 90); } }, '↻')
            : el('span', { class: 'legend-swatch', style: `background:${s.color || '#c9b184'}` }),
          el('input', {
            type: 'text', value: s.label || '', placeholder: `(${stampLabel(s.kind)})`,
            disabled: readOnly,
            oninput: (ev) => { s.label = ev.target.value; save(); redraw(); },
            onfocus: () => { selected = s.id; redraw(); },
          }),
          linkSelect(s), secretBtn(s), deleteBtn('stamps', s)));
      }
      listsWrap.append(sl);
    }
    if (shown(map.labels).length) {
      listsWrap.append(el('h3', {}, 'Labels'));
      const ll = el('div', { class: 'marker-list' });
      for (const lb of shown(map.labels)) {
        ll.append(el('div', { class: 'mk-row', style: selected === lb.id ? 'outline:1px dashed #7fd7ff;border-radius:4px' : '' },
          el('input', {
            type: 'text', value: lb.text,
            disabled: readOnly,
            oninput: (ev) => { lb.text = ev.target.value; save(); redraw(); },
            onfocus: () => { selected = lb.id; redraw(); },
          }),
          el('select', {
            disabled: readOnly,
            onchange: (ev) => { lb.size = Number(ev.target.value); save(); redraw(); },
          }, [[16, 'S'], [24, 'M'], [34, 'L'], [48, 'XL']].map(([v, l]) => el('option', { value: v, selected: Number(v) === lb.size }, l))),
          secretBtn(lb), deleteBtn('labels', lb)));
      }
      listsWrap.append(ll);
    }
    if (shown(map.paths).length) {
      listsWrap.append(el('h3', {}, 'Drawings'));
      const pl = el('div', { class: 'marker-list' });
      for (const pa of shown(map.paths)) {
        pl.append(el('div', { class: 'mk-row', style: selected === pa.id ? 'outline:1px dashed #7fd7ff;border-radius:4px' : '' },
          el('span', {
            class: 'legend-swatch', style: `background:${pa.color};cursor:pointer`,
            title: 'Select this drawing',
            onclick: () => { selected = pa.id; redraw(); refreshLists(); },
          }),
          el('span', { style: 'flex:1;font-size:12.5px' },
            (PATH_STYLES[pa.style]?.label || pa.style) + (pa.closed ? ' (closed)' : '')),
          pa.closed && pa.style === 'border' ? el('label', {
            class: 'rel-secret', title: 'Tint the enclosed territory with the border color',
          },
            el('input', {
              type: 'checkbox', checked: !!pa.fill, disabled: readOnly,
              onchange: (ev) => { pa.fill = ev.target.checked; save(); redraw(); },
            }), 'fill') : null,
          secretBtn(pa), deleteBtn('paths', pa)));
      }
      listsWrap.append(pl);
    }
  }
  refreshLists();

  let exportScale = 2; // print-friendly default; 1× matches the screen
  let playerRoomNumbers = false; // an export-time choice for player images, never stored
  let imageExport=null;
  const imageProgress=el('div',{class:'muted small',role:'status'}),imageCancel=el('button',{class:'ghost small',hidden:true,onclick:()=>imageExport?.abort()},'Cancel export');

  /** Players must not get a floor only a secret door leads to. */
  function floorForPlayers() {
    if (mapLevels(map, false).some((f) => f.level === level)) return true;
    toast('Players can’t know about this floor: only a secret door leads to it.', 5000);
    return false;
  }

  async function exportPng(gm) {
    if(imageExport||gm&&!state.gm||state.worldId!==originWorld||(!gm&&!floorForPlayers()))return;
    const controller=new AbortController();imageExport=controller;imageCancel.hidden=false;
    const valid=()=>!controller.signal.aborted&&state.worldId===originWorld&&canvas.isConnected&&(!gm||state.gm);
    try{
      imageProgress.textContent='Saving current edits…';await requireSaved();if(!valid())return;
      const draft=structuredClone(map),floor=level,scale=exportScale,snapshot=JSON.stringify([...state.entities]);
      imageProgress.textContent='Preparing image…';await new Promise(r=>setTimeout(r,30));if(!valid())return;
      const next=await previewModel(draft,kind,{signal:controller.signal,level:floor});await mapReady(draft);if(!valid())return;
      imageProgress.textContent='Drawing print resolution…';await new Promise(r=>setTimeout(r,0));if(!valid())return;
      const out=el('canvas');renderMap(out,draft,{gm,scale,level:floor,model:next,roomNumbers:playerRoomNumbers,hiddenLinkIds:hiddenOverlayLinkIds(draft,state.entities.values())});
      imageProgress.textContent='Encoding PNG…';const blob=await new Promise(resolve=>out.toBlob(resolve,'image/png'));if(!valid())return;
      if(!blob)throw Error('The browser could not encode this image. Try a lower resolution.');
      if(snapshot!==JSON.stringify([...state.entities]))throw Error('Content changed during export. Export again to use its current visibility.');
      const suffix=(gm?'gm':'player')+(scale>1?`@${scale}x`:''),floorName=floorSuffix(draft,floor);
      const name=`${e.name.replace(/\W+/g,'-').toLowerCase()}-map${floorName}-${suffix}.png`;
      downloadBlob(blob,name);imageProgress.textContent='PNG downloaded.';
      const b64=await blobToBase64(blob);if(!valid())return;
      try{const res=await api.exportFile(name,b64,originWorld);if(valid())imageProgress.textContent=`Also saved to ${res.path}`;}catch{if(valid())imageProgress.textContent='PNG downloaded; the server copy could not be saved.';}
    }catch(err){if(canvas.isConnected)imageProgress.textContent=err.name==='AbortError'?'Export cancelled.':err.message;}
    finally{if(controller.signal.aborted&&canvas.isConnected)imageProgress.textContent='Export cancelled.';imageExport=null;imageCancel.hidden=true;}
  }

  async function exportUvtt(gm) {
    if (!gm && !floorForPlayers()) return;
    await mapReady(map);
    let out = el('canvas');
    const frame = pictureFrame(map, exportScale);
    // the tabletop draws its own grid over a picture
    renderMap(out, frame ? { ...map, params: { ...map.params, grid: 'none' } } : map, { gm, scale: exportScale, level, roomNumbers: playerRoomNumbers, hiddenLinkIds });
    if (frame) {
      const cut = el('canvas', { width: frame.width, height: frame.height }), k = exportScale;
      cut.getContext('2d').drawImage(out, frame.x * k, frame.y * k, frame.w * k, frame.h * k, 0, 0, frame.width, frame.height);
      out = cut;
    }
    const imageBase64 = out.toDataURL('image/png').split(',')[1];
    const text = universalVttText(map, imageBase64, {
      gm, level, scale: exportScale, model,
    });
    const floor = floorSuffix(map, level);
    const edition = gm ? 'gm' : 'player';
    const name = `${e.name.replace(/\W+/g, '-').toLowerCase()}-map${floor}-${edition}.uvtt`;
    const blob = new Blob([text], { type: 'application/json' });
    downloadBlob(blob, name);
    try {
      const res = await api.exportFile(name, await blobToBase64(blob));
      toast(`Saved UVTT to ${res.path}`);
    } catch {
      toast('Downloaded UVTT (server copy failed)');
    }
  }

  const vttExportSection = kind.pictures ? el('div', {}) : supportsUniversalVtt(map) ? vttSection() : el('span');
  function vttSection() { return el('div', {},
    el('h3', {}, 'Export to VTT'),
    el('div', { class: 'muted small', style: 'margin-bottom:6px' },
      kind.pictures ? 'Universal VTT: the picture cut to whole squares, with the walls you drew on it.'
        : `Universal VTT for the ${kind.levelCount ? 'current floor' : 'map'}: embedded PNG, grid-aligned walls, doors, and visible drawn wall paths.`),
    el('div', { class: 'tool-row' },
      el('button', { onclick: () => exportUvtt(false) }, 'UVTT · player-safe'),
      state.gm ? el('button', { onclick: () => exportUvtt(true) }, 'UVTT · GM') : el('span')));
  }
  // a picture can go to a tabletop once it has squares
  if (kind.pictures) {
    syncVtt = () => vttExportSection.replaceChildren(supportsUniversalVtt(map) ? vttSection()
      : readOnly ? '' : el('div', { class: 'muted small', style: 'margin-top:6px' }, 'For a virtual tabletop, set the grid to Squares and line it up with the picture. Walls you draw go along.'));
    syncVtt();
  }

  const picture = kind.pictures && !readOnly ? picturePanel({ map, changed: () => { rebuild(); save(); } }) : null;
  if (picture) {
    // the seed panel's place: undo and redo change the pictures too
    refreshPicture = picture.refresh;
    canvas.addEventListener('dragover', (ev) => { if (ev.dataTransfer?.types.includes('Files')) ev.preventDefault(); });
    canvas.addEventListener('drop', (ev) => { const file = ev.dataTransfer?.files[0]; if (file) { ev.preventDefault(); void picture.drop(file); } });
  }
  // the maps this place is on, to climb back up
  const above = visibleEntities().filter((x) => x.id !== e.id && x.map && (Object.values(x.map.scaleLinks || {}).includes(e.id)
    || [...(x.map.markers || []), ...(x.map.stamps || [])].some((m) => m.to === e.id && (state.gm || !m.secret)))).slice(0, 4);
  panel.append(
    el('div', { class: 'row', style: 'margin-bottom:6px' },
      el('a', { href: `#/e/${e.id}` }, `← ${e.name}`),
      el('span', { class: 'spacer' }),
      el('span', { class: 'type-badge' }, kind.label)),
    above.length ? el('div', { class: 'small', style: 'margin:-2px 0 8px' }, '⬑ On the map of ', above.flatMap((x, i) => [i ? ', ' : '', el('a', { href: `#/map/${x.id}` }, x.name)])) : el('span'),
    readOnly ? el('div', { class: 'notice', style: 'margin-bottom:10px' }, '👁 Player preview is read-only. Secret markers are hidden.') : el('span'),
    readOnly ? el('span') : el('div', { class: 'tool-row' }, undoButton, redoButton), layerControls,
    // what a map was made from can give a secret away (a "speakeasy"), so
    // player preview leaves the generator out
    picture ? picture.element : el('span'),
    readOnly ? el('span') : el('div', {}, el('h3', {}, kind.seedless ? 'Grid and scale' : 'Generator'), kind.seedless ? el('span') : el('div', { class: 'param-row' },
      el('label', {}, 'Seed'), seedInput,
      el('button', {
        title: 'Random seed', disabled: readOnly, onclick: () => {
          commitSeed(Math.random().toString(36).slice(2, 10));
        },
      }, '🎲'),
      el('button', {
        title: 'Regenerate from the seed in the box', disabled: readOnly, onclick: () => {
          commitSeed(seedInput.value, true);
        },
      }, '↻')),
    paramSection,
    clearEditsButton,
    paramRow('Compass', el('input', {
      type: 'checkbox', checked: !!map.compass, title: 'Draw a compass rose in the corner',
      onchange: (ev) => { map.compass = ev.target.checked; save(); redraw(); },
    }))),
    levelChips,
    el('h3', {}, 'Tools'),
    readOnly ? el('div', { class: 'muted small' }, 'Editing disabled in player preview.') : toolRow,
    brushOptsRow, markerOptsRow, labelOptsRow, stampOptsRow, drawOptsRow,
    listsWrap,
    extraWrap,
    keyPanel ? keyPanel.element : el('span'),
    populateWrap,
    journeys ? journeys.element : el('span'),
    el('h3', {}, 'Export image'),
    paramRow('Resolution', el('select', {
      title: 'Higher resolutions render the map more sharply. Choose 2× or more for printing.',
      onchange: (ev) => { exportScale = Number(ev.target.value); },
    }, [[1, 'screen'], [2, 'print'], [3, 'large print'], [4, 'poster']].map(([k, use]) =>
      el('option', { value: k, selected: k === exportScale },
        `${k}× — ${W * k} × ${H * k} px (${use})`)))),
    numbersRow,
    el('div', { class: 'tool-row' },
      el('button', { onclick: () => exportPng(false) }, 'PNG · player-safe'),
      state.gm ? el('button', { onclick: () => exportPng(true) }, 'PNG · GM') : el('span')),
    imageProgress,imageCancel,
    vttExportSection,
    el('div', { class: 'muted small', style: 'margin-top:10px' },
      `Everything autosaves. Anything marked 🔒 stays hidden from players. ${kind.pieceCell ? '🪑 Place adds furniture and props; press R to turn the selected piece.' : '🏰 Place adds buildings and landmarks.'} ✏️ Draw adds roads, rivers, borders, routes and walls; finish a border where it began to enclose an area. Linked items appear in the numbered PDF key and open their entry on double-click. Select an item and press Delete to remove it.`),
    kind.siteKinds ? el('div', { class: 'muted small', style: 'margin-top:6px' },
      kind.siteKinds.includes('settlement')
        ? 'Click a settlement or region name to open the next map scale, or a landmark to make a map of it. Use ✋ Move to drag towns, landmarks and region seats. The lists on the right let you rename, add, hide and repair linked sites.'
        : 'Click a named building to make a map of it, or open the one it has.') : el('span'));

  container.append(el('div', { class: 'mapedit-layout' },
    el('div', { class: 'mapedit-canvas-wrap' }, canvas),
    panel));

  return () => {previewController?.abort();imageExport?.abort();window.removeEventListener('keydown', onKey);};
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}
