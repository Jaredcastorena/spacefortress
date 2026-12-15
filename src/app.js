import {structuralBuilding,constructionSpec} from './materials.js';
import {oreDetails} from './ore-panels.js';
import {bindMineralChart,mineralDetails} from './mineral-panels.js';
import {materialChoice,materialDetails,constructionDescription} from './material-panels.js';
import {siteDefinitions,siteDefinition,settlementSite,outpostSiteIds,planetDefinitions,planetSiteIds} from './region.js';
import {regionOverview,siteSurvey,regionNavigation} from './region-panels.js';
import {daylightChip,daylightDetails} from './daylight-panels.js';
import {satelliteLaunchDetails,naturalTileDetails} from './satellite-atlas.js';
import { recruitmentDetails, restoreRecruitmentFocus } from './population-panels.js';
import { tradeDetails, restoreTradeFocus } from './trade-panels.js';
import { jobSupplyDetails, jobSupplyFormAction, restoreJobSupplyFocus } from './job-supply-panels.js';
import { createSupplyRunDrafts, addSupplyRunItem, addSupplyRunReturnItem, restoreSupplyRunFocus, validBuildWait, canStartSupplyRun } from './supply-run-panels.js';
import { createSupplyPolicyDrafts, setSupplyPolicyResource, setSupplyPolicyReturnResource, restoreSupplyPolicyFocus } from './supply-policy-panels.js';
import { createProductionLinksDrafts, toggleProductionLink, restoreProductionLinksFocus } from './production-links-panels.js';
import { createProductionConditionsDrafts, addProductionCondition, restoreProductionConditionsFocus } from './production-conditions-panels.js';
import { createProductionPowerReserveDrafts, productionPowerReserveControlMatches, readProductionPowerReserveForm, productionPowerReserveDraftValue, restoreProductionPowerReserveFocus } from './production-power-reserve-panels.js';
import { createDepotItemFilterDrafts, readDepotItemFilterForm, depotItemFilterDraftValue, depotItemFilterFormMatches, restoreDepotItemFilterFocus } from './depot-item-filter-panels.js';
import { createDepotFoodFilterDrafts, readDepotFoodFilterForm, depotFoodFilterDraftValue, depotFoodFilterFormMatches, restoreDepotFoodFilterFocus } from './depot-food-filter-panels.js';
import { createItemReclamationDrafts, itemReclamationFormMatches, readItemReclamationForm, restoreItemReclamationFocus } from './item-reclamation-panels.js';
import { createDepotHoldDrafts, readDepotHoldForm, selectDepotHoldResource, depotHoldDraftValue, depotHoldFormMatches, restoreDepotHoldFocus } from './depot-hold-panels.js';
import { createDepotReserveDrafts, readDepotReserveForm, selectDepotReserveResource, depotReserveDraftValue, depotReserveFormMatches, restoreDepotReserveFocus } from './depot-reserve-panels.js';
import { createCrewAreaView, crewAreaEditor, crewAreaDetails, restoreCrewAreaFocus } from './crew-area-panels.js';
import { restoreOnwardFocus } from './onward-panels.js';
import { createChronicleView } from './chronicle-panels.js';
import { createCrewShiftView, crewShiftControlMatches, crewShiftDetails, restoreCrewShiftFocus } from './crew-shift-panels.js';
import {toolDetails} from './tool-panels.js';
import {discreteResource} from './item-lots.js';
import {utilityDetails} from './utility-links.js';
import { createDeckView, stairDetails, floorWarnings } from './deck-view.js';
import { createMapCursor, cursorDirections, pastTapThreshold } from './map-input.js';
import { sameCell, positionOf } from './spatial.js';
import { freightDetails, homeFlightAirPlan, residentDetails, returnManifestDetails, residenceLabel, outpostGuide, outpostWarning, localDepotStock } from './outpost-panels.js';
import { residentIds } from './outposts.js';
import { expeditionCandidates } from './expedition-readiness.js';
import { breakerDetails } from './breaker-panels.js';
import { fuseDetails, restoreFuseFocus } from './fuse-panels.js';
import { plumbingDetails } from './plumbing-panels.js';
import { waterNode } from './plumbing.js';
import { gasDetails } from './gas-panels.js';
import { airlockDetails, airlockFormAction } from './airlock-panels.js';
import { airlockControlOwner, airlockStatus } from './airlock-access.js';
import { gasNode } from './gas-networks.js';
import { liquidDetails } from './liquid-panels.js';
import { reactorDetails } from './reactor-panels.js';
import { createReactorReserveDrafts, reactorReserveControlMatches, readReactorReserveForm, reactorReserveDraftValue, restoreReactorReserveFocus } from './reactor-reserve-panels.js';
import { fireDetails, fireOverview } from './fire-panels.js';
import { animalDetails, animalButcheryDetails, postDetails, pastureDetails } from './husbandry-panels.js';
import { carcassPosition } from './animal-carcasses.js';
import { livestockDef, isLivestock } from './livestock-data.js';
import { iceAvailable, extractionStatus } from './extraction.js';
import { createExtractionOrderDrafts, extractionOrderControlMatches, readExtractionOrderForm, extractionOrderDraftValue, extractionOrderDetails, restoreExtractionOrderFocus, extractionConstructionSummaryText, extractionStockSummaryText } from './extraction-order-panels.js';
import { createConstructionPlanView, constructionPlanControlMatches, constructionPlansDetails, constructionFoundationCost, restoreConstructionPlanFocus } from './construction-plan-panels.js';
import { createExtractionAreaView, extractionAreaFormValue, extractionAreaEditor, extractionAreaPreviewText } from './extraction-area-view.js';
import { depositDetails, waterSupplyDetails } from './water-panels.js';
import { itemRelocationStatus } from './item-relocation.js';
import { createResourceRelocationDrafts, resourceRelocationFormMatches, readResourceRelocationForm, createResourceRelocationPicker, resourceRelocationDetails, resourceRelocationJobDetails, restoreResourceMoveFocus } from './resource-relocation-panels.js';
import { itemsDetails, possessionDetails, restoreItemHoldFocus, restoreItemMoveFocus, createItemRelocationPicker } from './possession-panels.js';
import { controlBindings, createAgentInterface, executeAction } from './controls.js';
import { startRecording, stopRecording, recordingStatus, exportRecording, tileEntityId } from './telemetry.js';
import { comfortDetails } from './comfort-panels.js';
import { bunkDetails, crewHousingDetails } from './housing-panels.js';
import { roomDetails } from './room-panels.js';
import { sanitationRoomDetails, sanitaryDetails } from './sanitation-panels.js';
import { foodDetails } from './food-panels.js';
import { floraDetails, handleCultivationOrderAction } from './flora-panels.js';
import { temperatureAt } from './thermal.js';
import { thermalDetails, climateDetails } from './thermal-panels.js';

import { BUILDINGS, SITES, RESOURCES, SPECIES, MAX_SAVE_BYTES } from './data.js';
import { createGame, step, deserialize, at, inside, roomAt, pathTo } from './simulation.js';
import { crewDetails, jobDetails, suitReleaseDetails, suitReleaseFormAction, createSuitReleaseView, hydrationSummary, hydrationCareDetails, hydrationCareAction } from './crew-panels.js';
import { suitReleaseStatus } from './suit-release-status.js';
import { constructionResources, reservedAt } from './construction.js';
import { requiresConstructionFloor } from './construction-placement.js';
import { quantity } from './inventory.js';
import { storageDetails, inventoryText, physicalInventoryText, syncProductionOrderForm } from './industry-panels.js';
import { exportColony } from './persistence.js';
import { loadBrowserColony, storeBrowserColony, flushBrowserColony } from './browser-storage.js';
import { atmosphereDetails, doorDetails } from './atmosphere-panels.js';
import { preflightDetails } from './preflight-panels.js';
import { expeditionDetails, shuttleDetails, missionStatus } from './expedition-panels.js';
import { maintenanceDetails, maintenanceOverview } from './maintenance-panels.js';
import { powerDetails } from './power-panels.js';
import { Renderer } from './render.js';
import { crewArt } from './sprites.js';
import { crewAnatomy } from './crew-physiology.js';
import { svgURL } from './vector-art.js';
import { createBuildCatalog } from './build-catalog.js';
import { organizeInspector } from './inspector-nav.js';
import { pestWarning, pestWarningTarget, pestPanel, fillPestPanel } from './pest-panels.js';
import { crewBufferPanel, crewBufferOrder } from './crew-buffer-panels.js';
import { updateFlightSuitPanel, flightSuitOrder } from './flight-suit-panels.js';
import { mountIcons, stockIcon } from './interface-art.js';

mountIcons();
const portraitCache = new Map();
function portraitURL(color, anatomy) {
  const key = color + ':' + anatomy;
  if (!portraitCache.has(key)) {
    if (portraitCache.size >= 128) portraitCache.clear();
    portraitCache.set(key, svgURL('0 0 38 52',crewArt(color,anatomy)));
  }
  return portraitCache.get(key);
}

const $ = id => document.getElementById(id);
window.addEventListener('error', event => {
  const box = $('toast'); box.textContent = `Colony paused: ${event.message}`; box.className = 'toast show error';
  document.body.dataset.runtimeError = event.message;
  speed = 0;
});
const esc = v => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
let buildMaterial='alloy';
let state, siteId = 'surface', mode = 'inspect', building = null, selected = null, speed = 1, previousSpeed = 1;
const saveSession = await loadBrowserColony();
state = saveSession.state; const fresh = saveSession.fresh;
const { contactRecruits, respondToRecruit, startSupplyRun, cancelSupplyRun, planNightPower, configureSupplyPolicy, setSupplyPolicyEnabled, removeSupplyPolicy, setProductionLinks, setProductionConditions, createCrewArea, renameCrewArea, paintCrewArea, fillCrewAreaRoom, removeCrewArea, setCrewAreaTraffic, assignCrewAreas, setCrewShelter, loadFreight, unloadFreight, setReturnCrew, setOutpostResidents, setBreaker, resetBreaker, setFuse, setWaterValve, setWaterPump, setWaterIntake, setWaterOutlet, setGasValve, setPriorityAir, setGasDevice, setGasExtractor, setTank, setReactor, resetReactor, setRadiator, setFireResponse, transportAnimalToPost, setBreeding, setPastureGate, setAnimalPost, setAnimalPolicy, setAnimalTreatment, setPossessionCollection, releasePossession, order, cancelJob, launch, launchSurveyedSector, cancelDeparture, recall, dischargeCell, resolveSignal, setLabor, setJobPriority, setBunkOwner, setRoomDesignation, setClimate, setHeatBoost, setDepotAccepted, setDepotPriority, setDepotLimit, setDepotItemFilter, setDepotFoodFilter, setDepotOreFilter, setDepotHold, setItemHold, orderItemRelocation, setPileHold, orderResourceRelocation, orderItemReclamation, cancelItemReclamation, createConstructionPlan, setConstructionPlanEnabled, removeConstructionPlan, configureExtractionOrder, configureExtractionArea, setExtractionOrderEnabled, removeExtractionOrder, setProductionOrder, setProductionRecipe, setProductionPriority, setMachineEnabled, setRecycleOnly, setDoorMode, setCargoAccepted, resumeExpedition, setAutoService, setCableEnabled, setPowerPriority, setLifePolicy, setCrewShift, setJobSupplyAssistance } = controlBindings(()=>state);
window.spacefortress = createAgentInterface(()=>state,()=>setSpeed(0),()=>refresh());
const renderer = new Renderer($('world'));
const mapCursor = createMapCursor(renderer, $('hex-readout'));
const crewAreaView = createCrewAreaView();
const itemRelocationPicker = createItemRelocationPicker();
const resourceRelocationPicker = createResourceRelocationPicker();
const extractionAreaView = createExtractionAreaView();
let extractionAreaEditorOwner=null;
let areaEditorOwner = null, areaEditorSite = null;
const atlasSelections=new Map();
const chronicleView = createChronicleView($('world-history'));
function centerMap(){
  mapCursor.clear();
  const site=state.sites[siteId],focus=site&&(state.crew.find(c=>c.site===siteId&&c.health>0)||site.tiles.find(t=>['shuttle','dock'].includes(t.building)));
  renderer.center(site,focus);
}
centerMap();
// Avoid replacing a pressed button between pointerdown and click, including
// touch browsers that leave focus on the canvas until the click dispatches.
let navigationPress = null, lastDestinations = null;
for (const list of [$('crew-list'),$('destinations')]) {
  list.addEventListener('pointerdown', e => { navigationPress = {list,id:e.pointerId}; });
}
function releaseNavigation(e) {
  const pending = navigationPress;
  if (!pending || (e.pointerId !== undefined && pending.id !== e.pointerId)) return;
  requestAnimationFrame(() => { if (navigationPress === pending) navigationPress = null; });
}
for (const event of ['pointerup','pointercancel','blur']) window.addEventListener(event,releaseNavigation);
function canRefreshList(list) {
  return navigationPress?.list !== list && !list.contains(document.activeElement);
}
let toastTimer, inspectorKey = null, inspectorPress = null, warningPress = null;
let inspectorView = null, inspectorOwner = null, inspectorScrubber = null;
let inspectorTank = null;
let inspectorClimate = null;
let inspectorLichen = null;
let inspectorBuffer = null;
let pestWarningOwner = null;
const deckView = createDeckView(() => state.sites[siteId], () => {
  mapCursor.clear();
  crewAreaView.stopPaint();
  extractionAreaView.cancel();renderer.extractionAreaPreview=null;
  selected = null; renderer.selection = null; renderer.hover = null; pointer = null;
  inspectorPress = null; inspectorKey = null;
  if ($('inspector').contains(document.activeElement)) document.activeElement.blur();
});
function setFloor(z) { if (deckView.select(z)) { $('floor-menu').open = false; refresh(); } }
function refreshExtractionArea(force=false) {
  const root=$('extraction-area-editor'),current=extractionAreaView.current(state,siteId,deckView.capture(),mode),sameOwner=extractionAreaEditorOwner===current.owner;
  root.hidden=mode!=='mine';
  renderer.extractionAreaPreview=extractionAreaView.overlay(state,siteId,deckView.capture(),mode);
  if(!sameOwner||force||!root.querySelector('[data-extraction-area-form]')){
    const open=sameOwner&&!!root.querySelector('details')?.open,focus=sameOwner&&root.contains(document.activeElement)?document.activeElement.name:null;
    root.innerHTML=extractionAreaEditor(current);root.querySelector('details').open=open;extractionAreaEditorOwner=current.owner;
    if(focus)[...root.querySelectorAll('[name]')].find(field=>field.name===focus&&!field.disabled)?.focus({preventScroll:true});
  }
  const status=root.querySelector('[data-extraction-area-status]');status.textContent=extractionAreaPreviewText(current.preview);status.classList.toggle('warn',current.preview?.ok===false);
  const constructionSummary=root.querySelector('[data-extraction-construction-summary]');
  constructionSummary.hidden=!current.constructionDemand;constructionSummary.textContent=extractionConstructionSummaryText(current.constructionDemand);
  if(current.draft.mode==='stock'){
    const stockSummary=root.querySelector('[data-extraction-stock-summary]');
    stockSummary.hidden=!current.stockDemand;stockSummary.textContent=extractionStockSummaryText(current.stockDemand);
  }
  return current;
}
function updateExtractionAreaOptions(e) {
  const root=$('extraction-area-editor'),form=e.target.closest('[data-extraction-area-form]');
  if(mode!=='mine'||root.hidden||!form||!root.contains(form))return;
  if(!extractionAreaView.setOptions(state,siteId,deckView.capture(),mode,form.dataset.areaOwner,extractionAreaFormValue(form)))return;
  if(pointer?.area)pointer=null;
  refreshExtractionArea(e.target.tagName==='SELECT'||e.target.type==='checkbox');
}
$('extraction-area-editor').addEventListener('input',updateExtractionAreaOptions);
$('extraction-area-editor').addEventListener('change',updateExtractionAreaOptions);
$('extraction-area-editor').addEventListener('submit',e=>e.preventDefault());
$('extraction-area-editor').addEventListener('keydown',e=>{if(e.code==='Space'&&e.target.tagName==='SUMMARY')e.stopPropagation();});
$('floor-list').onclick = e => { const button=e.target.closest('[data-floor]'); if(button)setFloor(Number(button.dataset.floor)); };
function inspectTile(site, x, y, z=0) {
  setSite(site); if(!deckView.select(z))return;
  selected={site,x,y,z}; renderer.selection=selected; renderer.focus(state.sites[site],selected); openDrawer('right','inspect'); refresh();
}
const airlockDrafts = new Map();
const suitReleaseView = createSuitReleaseView();
const airlockDraftKey = () => selected && !selected.crew ? tileEntityId(siteId,selected.x,selected.y,selected.z) : null;
$('inspector').addEventListener('toggle', e => {
  if (e.target.matches('[data-pest-control]') && inspectorOwner === state && $('inspector').contains(e.target) && !$('right-drawer').inert) {
    fillPestPanel(state, siteId, e.target);
  }
}, true);
// Keep a pressed control alive until its click dispatches, even if a tick refreshes the UI.
$('inspector').addEventListener('pointerdown', e => {
  if(e.button===0&&e.target.closest?.('button, input, select, summary, [data-action=atlas-sector]'))inspectorPress={pointerId:e.pointerId};
});
$('crew-area-editor').addEventListener('pointerdown', e => {
  if(e.button===0&&e.target.closest?.('button, input, select, summary'))inspectorPress={pointerId:e.pointerId};
});
function finishInspectorPress(e){
  const press=inspectorPress;
  if(!press||(e.pointerId!==undefined&&e.pointerId!==press.pointerId))return;
  requestAnimationFrame(()=>{if(inspectorPress===press){inspectorPress=null;refresh();}});
}
window.addEventListener('pointerup',finishInspectorPress);
window.addEventListener('pointercancel',finishInspectorPress);
window.addEventListener('blur',finishInspectorPress);
$('environment').addEventListener('pointerdown', e => {
  if(e.button===0&&e.target.closest?.('[data-outpost-warning], [data-inspect-tile], [data-pest-warning]')) warningPress={pointerId:e.pointerId};
});
function finishWarningPress(e) {
  const press=warningPress; if(!press||(e.pointerId!==undefined&&e.pointerId!==press.pointerId)) return;
  requestAnimationFrame(()=>{if(warningPress===press){warningPress=null;refresh();}});
}
window.addEventListener('pointerup',finishWarningPress);
window.addEventListener('pointercancel',finishWarningPress);
window.addEventListener('blur',finishWarningPress);
function toast(message, error = false) { $('toast').textContent = message; $('toast').className = `toast show${error ? ' error' : ''}`; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').className = 'toast', 4500); }
function result(r, success) { if (!r.ok) toast(r.message, true); else if (success) toast(success); refresh(); }
let saveRequest = 0, colonyRequest = 0;
async function save(silent = false, replace = false) {
  const target = state;
  if (replace && target !== saveSession.state) $('export').textContent = 'Export save';
  if (saveSession.error && !replace) { if (!silent) toast('Previous save could not be loaded. Export it or choose New colony before replacing it.', true); return false; }
  const request = ++saveRequest;
  try {
    await storeBrowserColony(saveSession, target, replace);
    if (state !== target || request !== saveRequest) return false;
    $('save').disabled = false; $('save-menu').disabled = false; $('save').title = 'Save in this browser'; $('export').textContent = 'Export save';
    if (!silent) toast('Colony saved on this device.');
    return true;
  } catch {
    if (state === target && request === saveRequest) toast('Browser storage unavailable. Use Export save to keep your colony.', true);
    return false;
  }
}
function setSpeed(value) {
  speed = value;
  if (value) { $('first-shift').hidden = true; previousSpeed = value; }
  document.querySelectorAll('[data-speed]').forEach(b => { const active = Number(b.dataset.speed) === value; b.classList.toggle('active', active); b.setAttribute('aria-pressed', active); }); }
function closeDrawer(side) {
  const drawer = $(`${side}-drawer`); drawer.classList.remove('open'); drawer.inert = true;
  for (const id of side === 'left' ? ['regions-menu', 'construction-menu'] : ['crew-menu', 'colony-menu']) { $(id).classList.remove('active'); $(id).setAttribute('aria-expanded', 'false'); }
}
function openDrawer(side, panel) {
  mapCursor.clear();
  closePopovers();
  closeLog();
  closeDrawer(side === 'left' ? 'right' : 'left');
  closeDrawer(side);
  $(side+'-title').textContent = {build:'Build',regions:'Regions',crew:'Crew',colony:'Colony',inspect:'Selection'}[panel];
  $(side+'-drawer').scrollTop = 0;
  $('first-shift').hidden = true;
  const drawer = $(`${side}-drawer`); drawer.dataset.panel = panel; drawer.inert = false; drawer.classList.add('open');
  const id = { regions: 'regions-menu', build: 'construction-menu', crew: 'crew-menu', colony: 'colony-menu' }[panel];
  if (id) { $(id).classList.add('active'); $(id).setAttribute('aria-expanded', 'true'); }
}
function toggleDrawer(side, panel) {
  const drawer = $(side+'-drawer');
  if (drawer.classList.contains('open') && drawer.dataset.panel === panel) closeDrawer(side);
  else openDrawer(side,panel);
}
$('regions-menu').onclick = () => toggleDrawer('left', 'regions');
$('construction-menu').onclick = () => {
  toggleDrawer('left','build');
  if ($('left-drawer').classList.contains('open')) catalog.focus();
};
$('crew-menu').onclick = () => toggleDrawer('right', 'crew');
$('crew-area-editor').addEventListener('input', e => {
  const draft = crewAreaView.current(state, siteId);
  if (e.target.name === 'area-name') draft.name = e.target.value;
  if (e.target.name === 'area-rename') draft.rename = e.target.value;
});
$('crew-area-editor').addEventListener('change', e => {
  if (e.target.matches('[data-area-traffic]')) {
    const area = crewAreaView.selected(state, siteId);
    if (areaEditorOwner !== state || areaEditorSite !== siteId || !area || area.id !== e.target.dataset.area) return;
    const r = setCrewAreaTraffic(state, area.id, e.target.value);
    inspectorPress = null; document.activeElement.blur(); result(r, 'Area traffic preference updated. Access and movement speed are unchanged.'); restoreCrewAreaFocus($('crew-area-editor'), 'traffic'); return;
  }
  if (!e.target.matches('[data-area-select]')) return;
  crewAreaView.select(state, siteId, e.target.value); inspectorPress = null; document.activeElement.blur(); refresh(); restoreCrewAreaFocus($('crew-area-editor'), 'selection');
});
$('crew-area-editor').onsubmit = e => {
  e.preventDefault();
  if (areaEditorOwner !== state || areaEditorSite !== siteId || !$('crew-area-editor').contains(e.target)) return;
  const draft = crewAreaView.current(state, siteId), area = crewAreaView.selected(state, siteId); inspectorPress = null;
  if (e.target.matches('[data-area-create-form]')) {
    const r = createCrewArea(state, siteId, e.target.elements['area-name'].value);
    if (r.ok) { draft.name = ''; crewAreaView.select(state, siteId, r.areaId); }
    document.activeElement.blur(); result(r, 'Empty area created. Mark its cells on the map.'); restoreCrewAreaFocus($('crew-area-editor'), r.ok ? 'selection' : 'name');
  } else if (e.target.matches('[data-area-rename-form]') && area) {
    const r = renameCrewArea(state, area.id, e.target.elements['area-rename'].value);
    document.activeElement.blur(); result(r, 'Area renamed.'); restoreCrewAreaFocus($('crew-area-editor'), 'rename-apply');
  }
};
$('crew-area-editor').onclick = e => {
  const button = e.target.closest('[data-area-action]');
  if (!button || areaEditorOwner !== state || areaEditorSite !== siteId) return;
  const action = button.dataset.areaAction, area = crewAreaView.selected(state, siteId); inspectorPress = null;
  if (action === 'paint-stop') { crewAreaView.stopPaint(); refresh(); return; }
  if (!area) return;
  if (action === 'paint-add' || action === 'paint-erase') { setMode('inspect'); crewAreaView.setPaint(state, siteId, deckView.z, action === 'paint-add'); refresh(); return; }
  if (action === 'remove') { const r = removeCrewArea(state, area.id); if (r.ok) crewAreaView.select(state, siteId, null); result(r, 'Area removed; its assignments cleared. Jobs and cargo remain.'); return; }
  if (action === 'room-add' || action === 'room-remove') {
    if (!selected || selected.crew || selected.site !== siteId || selected.z !== deckView.z) return;
    result(fillCrewAreaRoom(state, area.id, selected.x, selected.y, selected.z, action === 'room-add'), 'Area room cells updated.'); return;
  }
  if (action === 'shelter-call' || action === 'shelter-cancel') {
    const crewIds = state.crew.filter(crew => crew.health > 0 && crew.areaPolicy?.shelterArea === area.id).map(crew => crew.id);
    result(setCrewShelter(state, crewIds, action === 'shelter-call'), action === 'shelter-call' ? 'Shelter requested for assigned crew. Current safety and travel rules still apply.' : 'Assigned shelter calls cancelled.');
  }
};
$('crew-area-editor').addEventListener('keydown', e => { if (e.code === 'Space' && e.target.tagName === 'SUMMARY') e.stopPropagation(); });
$('colony-menu').title = 'Status and supplies for the current site';
$('colony-menu').onclick = () => { setMode('inspect'); selected = null; renderer.selection = null; refresh(); toggleDrawer('right', 'colony'); };
$('close-left').onclick = () => closeDrawer('left');
$('close-right').onclick = () => closeDrawer('right');
function closeLog() {
  $('event-log').classList.remove('open');
  $('events-menu').classList.remove('active');
  $('events-menu').setAttribute('aria-expanded','false');
}
$('close-events').onclick = closeLog;
$('events-menu').onclick = () => {
  if ($('event-log').classList.contains('open')) return closeLog();
  closePopovers(); closeDrawer('left'); closeDrawer('right');
  $('event-log').classList.add('open');
  $('events-menu').classList.add('active');
  $('events-menu').setAttribute('aria-expanded','true');
};
const popovers = [['settings-menu', document.querySelector('.file-actions')], ['stock-menu', $('stock-list')]];
function closePopovers() {
  for (const [id, box] of popovers) {
    box.classList.remove('open');
    $(id).setAttribute('aria-expanded','false');
  }
  $('floor-menu').open = false;
}
for (const [id,box] of popovers) {
  $(id).onclick = () => {
    const open = !box.classList.contains('open');
    closePopovers();
    if (open) {
      box.classList.add('open');
      $(id).setAttribute('aria-expanded','true');
    }
  };
}
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.popover,#settings-menu,#stock-menu,#floor-menu')) closePopovers();
});
document.querySelector('.file-actions').addEventListener('click', e => {
  if (e.target.closest('a, button')) closePopovers();
});
$('save-menu').onclick = () => $('save').click();
$('help-menu').onclick = () => $('help').click();
$('begin-shift').onclick = () => { setSpeed(1); $('world').focus(); };
$('close-hint').onclick = () => { $('first-shift').hidden = true; $('world').focus(); };
function chooseOrder(order) {
  closePopovers(); closeLog(); closeDrawer('left'); closeDrawer('right');
  $('first-shift').hidden = true;
  setMode(order); $('world').focus(); refresh();
}
function setMode(value, type = null, keepItemPick = false, keepResourcePick = false) {
  mapCursor.clear();
  if(!keepItemPick)itemRelocationPicker.stop(); if(!keepResourcePick)resourceRelocationPicker.stop();
  document.querySelector('[data-item-move-cancel]')?.setAttribute('hidden',''); document.querySelector('[data-resource-move-cancel]')?.setAttribute('hidden','');
  crewAreaView.stopPaint(); extractionAreaView.cancel(); renderer.extractionAreaPreview=null; pointer=null;
  mode = value; building = type; document.querySelectorAll('[data-mode]').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === value);
    b.setAttribute('aria-pressed', b.dataset.mode === value);
  });
  $('construction-menu').classList.toggle('placing',value === 'build');
  $('game').dataset.order = value; document.querySelectorAll('[data-building]').forEach(b => b.classList.toggle('active', b.dataset.building === type)); $('map-tip').textContent = value === 'build' ? `${BUILDINGS[type].name}: click a tile to plan · Esc to inspect` : value === 'inspect' ? 'Select a tile · Page Up / Down: floor · Drag to pan · Scroll to zoom' : `Click a tile to ${value === 'mine' ? 'extract material' : value === 'remove' ? 'dismantle' : 'repair'} · Esc to inspect`; }
let manifestState=null;const manifestDrafts=new Map();
function manifestDraft(destination){
  if(manifestState!==state){manifestDrafts.clear();manifestState=state;}
  if(!manifestDrafts.has(destination)){const active=state.departure?.site===destination?state.departure:state.mission?.site===destination?state.mission:null;manifestDrafts.set(destination,active?[...active.crew]:expeditionCandidates(state).filter(c=>c.eligible).slice(0,2).map(c=>c.id));}
  return manifestDrafts.get(destination);
}
let freightDraftState = null; const freightDrafts = new Map();
function freightDraft(site, operation) {
  if (freightDraftState !== state) { freightDrafts.clear(); freightDraftState = state; }
  const key = `${site}:${operation}`;
  if (!freightDrafts.has(key)) freightDrafts.set(key, { items: {}, resource: 'alloy', amount: 1 });
  return freightDrafts.get(key);
}
const supplyRunDraft = createSupplyRunDrafts();
const supplyPolicyDrafts = createSupplyPolicyDrafts();
const productionLinksDrafts = createProductionLinksDrafts();
const productionConditionsDrafts = createProductionConditionsDrafts();
const reactorReserveDrafts = createReactorReserveDrafts();
function currentReactorReserveDraft(control) {
  if (!control || inspectorOwner !== state || !selected || selected.crew || !deckView.matches(inspectorView) || !$('inspector').contains(control)) return null;
  const draft = reactorReserveDrafts.current(state,siteId,selected.x,selected.y,selected.z ?? 0);
  return reactorReserveControlMatches(control,draft,siteId,selected) ? draft : null;
}
const crewShiftView = createCrewShiftView();
function currentCrewShiftView(control) {
  if (!control || inspectorOwner !== state || !selected?.crew || !deckView.matches(inspectorView) || !$('inspector').contains(control) || control.dataset.crew !== selected.crew) return null;
  const crew = state.crew.find(c => c.id === selected.crew), view = crewShiftView.current(state,crew);
  return crewShiftControlMatches(control,view) ? view : null;
}
const productionPowerReserveDrafts = createProductionPowerReserveDrafts();
function currentProductionPowerReserveDraft(control) {
  if (!control || inspectorOwner !== state || !selected || selected.crew || !deckView.matches(inspectorView) || !$('inspector').contains(control)) return null;
  const draft = productionPowerReserveDrafts.current(state,siteId,selected.x,selected.y,selected.z ?? 0);
  return productionPowerReserveControlMatches(control,draft,siteId,selected) ? draft : null;
}
const depotItemFilterDrafts = createDepotItemFilterDrafts();
function currentDepotItemFilterDraft(form) {
  if (!form || inspectorOwner !== state || !selected || selected.crew || !deckView.matches(inspectorView) || !$('inspector').contains(form)) return null;
  const draft = depotItemFilterDrafts.current(state,siteId,selected.x,selected.y,selected.z ?? 0);
  return depotItemFilterFormMatches(form,draft,siteId,selected) ? draft : null;
}
const depotFoodFilterDrafts = createDepotFoodFilterDrafts();
function currentDepotFoodFilterDraft(form) {
  if (!form || inspectorOwner !== state || !selected || selected.crew || !deckView.matches(inspectorView) || !$('inspector').contains(form)) return null;
  const draft = depotFoodFilterDrafts.current(state,siteId,selected.x,selected.y,selected.z ?? 0);
  return depotFoodFilterFormMatches(form,draft,siteId,selected) ? draft : null;
}
const depotHoldDrafts = createDepotHoldDrafts();
const depotReserveDrafts = createDepotReserveDrafts();
function currentDepotReserveDraft(form) {
  if (!form || inspectorOwner !== state || !selected || selected.crew || !deckView.matches(inspectorView) || !$('inspector').contains(form)) return null;
  const draft = depotReserveDrafts.current(state,siteId,selected.x,selected.y,selected.z ?? 0);
  return depotReserveFormMatches(form,draft,siteId,selected) ? draft : null;
}
const resourceRelocationDrafts = createResourceRelocationDrafts();
function currentResourceRelocationDraft(control) {
  if (!control || inspectorOwner !== state || !selected || selected.crew || !deckView.matches(inspectorView) || !$('inspector').contains(control)) return null;
  const draft = resourceRelocationDrafts.current(state,siteId,selected.x,selected.y,selected.z ?? 0);
  return resourceRelocationFormMatches(control,draft,siteId,selected) ? draft : null;
}
function currentDepotHoldDraft(form) {
  if (!form || inspectorOwner !== state || !selected || selected.crew || !deckView.matches(inspectorView) || !$('inspector').contains(form)) return null;
  const draft = depotHoldDrafts.current(state,siteId,selected.x,selected.y,selected.z ?? 0);
  return depotHoldFormMatches(form,draft,siteId,selected) ? draft : null;
}
const itemReclamationDrafts = createItemReclamationDrafts();
function currentItemReclamationDraft(form) {
  if (!form || inspectorOwner !== state || !selected || selected.crew || !deckView.matches(inspectorView) || !$('inspector').contains(form)) return null;
  const draft = itemReclamationDrafts.current(state,siteId,selected.x,selected.y,selected.z ?? 0);
  return itemReclamationFormMatches(form,draft,siteId,selected) ? draft : null;
}
const constructionPlanView = createConstructionPlanView();
function currentConstructionPlanView(control) {
  if(!control||inspectorOwner!==state||!selected||selected.crew||!deckView.matches(inspectorView)||!$('inspector').contains(control))return null;
  const view=constructionPlanView.current(state,siteId,selected.x,selected.y,selected.z??0,control.dataset.planId);
  return constructionPlanControlMatches(control,view,siteId,selected)?view:null;
}
const extractionOrderDrafts = createExtractionOrderDrafts();
function currentExtractionOrderDraft(control) {
  if(!control||inspectorOwner!==state||!selected||selected.crew||!deckView.matches(inspectorView)||!$('inspector').contains(control))return null;
  const draft=extractionOrderDrafts.current(state,siteId,selected.x,selected.y,selected.z??0);
  return extractionOrderControlMatches(control,draft,siteId,selected)?draft:null;
}
const siteFreightDrafts = site => ({ load: freightDraft(site, 'load'), unload: freightDraft(site, 'unload'), supply: supplyRunDraft(state), policy: supplyPolicyDrafts.current(state) });
let returnMission = null, returnDraftIds = [], returnDraftDirty = false;
function returnDraft() {
  if (returnMission !== state.mission) { returnMission = state.mission; returnDraftDirty = false; }
  if (!returnDraftDirty) returnDraftIds = [...(state.mission?.returnCrew || [])];
  return returnDraftIds;
}
function inspectSite(id) { setSite(id); openDrawer('right', 'inspect'); refresh(); }
$('environment').addEventListener('keydown', e => {
  if (e.code !== 'Space' || !e.target.matches('[data-pest-warning]')) return;
  e.preventDefault();
  e.stopPropagation();
  if (!e.repeat) e.target.click();
});
$('environment').addEventListener('click', e => {
  const pest = e.target.closest('[data-pest-warning]');
  if (pest) {
    if (pestWarningOwner !== state || pest.dataset.pestWarning !== siteId || !$('environment').contains(pest)) return;
    const target = pestWarningTarget(state, siteId);
    if (!target) return;
    inspectTile(siteId, target.x, target.y, target.z);
    const panel = $('inspector').querySelector('[data-pest-control]');
    if (panel) {
      panel.open = true;
      fillPestPanel(state, siteId, panel);
      panel.querySelector('summary').focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'nearest' });
    }
    return;
  }
  const tile = e.target.closest('[data-inspect-tile]');
  if (tile) { inspectTile(tile.dataset.site, +tile.dataset.x, +tile.dataset.y, +tile.dataset.z); return; }
  const warning = e.target.closest('[data-outpost-warning]');
  if (warning) inspectSite(warning.dataset.outpostWarning);
});
function setSite(id,planetId=null) { siteId = id; renderer.planetId=id==='universe'?planetId:null; const activePlanet=id==='universe'?planetId:siteDefinition(state,id)?.planetId; for(const group of $('destinations').querySelectorAll('[data-planet-group]'))group.open=group.dataset.planetGroup===activePlanet; deckView.reset(); $('floor-menu').open=false; selected = null; renderer.selection = null; renderer.hover = null; centerMap(); setMode('inspect'); closeDrawer('left'); closeDrawer('right'); if (!['surface', 'universe'].includes(id) && !state.outposts[id]?.established) openDrawer('right', 'inspect'); refresh(); }
const catalog = createBuildCatalog($('build-menu'));
$('build-menu').insertAdjacentHTML('beforebegin',materialChoice());
bindMineralChart($('material-chooser'));
$('building-material').addEventListener('change',e=>{
  buildMaterial=e.target.value;
  renderer.buildMaterial=buildMaterial;
  refresh();
});
function buildBlock() {
  if (!settlementSite(state.sites[siteId])) return 'Choose a settlement-capable site for construction.';
  return null;
}
$('build-menu').addEventListener('click', e => { const b = e.target.closest('[data-building]'); if (!b) return; if (buildBlock()) { toast(buildBlock(), true); return; } setMode('build', b.dataset.building); selected = null; closeDrawer('left'); closeDrawer('right'); $('world').focus(); toast(`${BUILDINGS[building].name} selected. Click a tile to plan construction.${requiresConstructionFloor(building)?' '+constructionFoundationCost(building,buildMaterial)+'.':''}`); refresh(); });
$('destinations').addEventListener('click', e => { const b=e.target.closest('[data-site],[data-planet]');if(b)setSite(b.dataset.planet?'universe':b.dataset.site,b.dataset.planet||null); });
document.querySelector('.orders').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) chooseOrder(b.dataset.mode); });
document.querySelector('.speeds').addEventListener('click', e => { const b = e.target.closest('[data-speed]'); if (b) { setSpeed(Number(b.dataset.speed)); $('world').focus(); }; });
$('save').onclick = () => save();
$('center').onclick = () => centerMap();
$('center').title = 'Center on colony (Home) · Zoom out fully to see the whole map';
$('zoom-in').onclick = () => renderer.zoomAt(state.sites[siteId],1.15);
$('zoom-out').onclick = () => renderer.zoomAt(state.sites[siteId],1/1.15);
function setOverlay(name) { const active=!renderer[name]; renderer.powerOverlay=false;renderer.gasOverlay=false;renderer.waterOverlay=false;renderer[name]=active;for(const view of ['power','gas','water'])$(`${view}-overlay`).setAttribute('aria-pressed',renderer[`${view}Overlay`]);refresh(); }
$('power-overlay').onclick = () => setOverlay('powerOverlay');
$('gas-overlay').onclick = () => setOverlay('gasOverlay');
$('water-overlay').onclick = () => setOverlay('waterOverlay');
$('cutaway').onclick = () => { renderer.cutaway = !renderer.cutaway; $('cutaway').setAttribute('aria-pressed', renderer.cutaway); };
let guideSpeed = 0;
function openGuide() { guideSpeed = speed; setSpeed(0); $('guide').showModal(); }
$('help').onclick = openGuide;
$('close-guide').onclick = () => $('guide').close();
$('guide').addEventListener('close', () => setSpeed(guideSpeed));
let confirmSpeed;
$('new-game').onclick = () => { confirmSpeed = speed; setSpeed(0); $('confirm-new').showModal(); };
$('cancel-new').onclick = () => $('confirm-new').close();
$('confirm-new').addEventListener('close', () => setSpeed(confirmSpeed));
$('confirm-new-button').onclick = async () => {
  const request = ++colonyRequest, replacement = createGame(Math.floor(Math.random() * 2147483647) + 1);
  state = replacement; lastSave = 0; accumulator = 0; setSite('surface');
  const pending = save(true, true); confirmSpeed = 0; $('confirm-new').close(); $('first-shift').hidden = false;
  if (await pending && state === replacement && request === colonyRequest) toast('A new foothold. A new history.');
};
$('export').onclick = () => { const exported = exportColony(saveSession, state); const url = URL.createObjectURL(new Blob([exported.contents], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = exported.protectedOriginal ? 'spacefortress-unreadable-save.json' : `spacefortress-cycle-${Math.floor(state.tick / 300) + 1}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('Save exported.'); };
$('record-simulation').onclick = () => {
  if (recordingStatus(state).active) { stopRecording(state); toast('Simulation recording stopped. Export it from this menu.'); }
  else { startRecording(state); toast('Recording actions and simulation changes locally.'); }
  refresh();
};
$('export-recording').onclick = () => {
  try { const url=URL.createObjectURL(new Blob([exportRecording(state)],{type:'application/x-ndjson'}));const a=document.createElement('a');a.href=url;a.download=`spacefortress-recording-${state.tick}.ndjson`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Simulation recording exported.'); }
  catch(error){toast(error.message,true);}
};
let importSpeed = speed;
$('import').onclick = () => { importSpeed = speed; setSpeed(0); $('save-file').click(); };
$('save-file').addEventListener('cancel', () => setSpeed(importSpeed));
$('save-file').onchange = async e => {
  const request = ++colonyRequest, restoreSpeed = importSpeed, input = e.target, file = input.files[0], previousState = state;
  let imported = null;
  if (!file) { setSpeed(restoreSpeed); return; }
  setSpeed(0);
  try {
    if (file.size > MAX_SAVE_BYTES) throw new Error('Save is too large.');
    const contents = await file.text();
    if (request !== colonyRequest || state !== previousState) return;
    imported = deserialize(contents); state = imported; lastSave = state.tick; accumulator = 0; setSite('surface');
    if (await save(true, true) && request === colonyRequest && state === imported) toast('Colony restored.');
  } catch (error) {
    if (request === colonyRequest && state === (imported || previousState)) toast(`Could not import: ${error.message}`, true);
  } finally {
    if (request === colonyRequest && state === (imported || previousState)) { input.value = ''; setSpeed(restoreSpeed); }
  }
};
$('crew-list').onclick = e => { const row = e.target.closest('[data-crew]'); if (!row) return; const c = state.crew.find(c => c.id === row.dataset.crew); setMode('inspect'); if (c.site !== 'transit') { if(c.site !== siteId)setSite(c.site); deckView.select(c.z ?? 0); renderer.focus(state.sites[c.site],c); } selected = { crew: c.id }; renderer.selection = selected; openDrawer('right', 'inspect'); refresh(); };
$('inspector').addEventListener('focusin', () => suitReleaseView.remember($('inspector'), document.activeElement));
$('inspector').addEventListener('change', e => {
  const reserveForm = e.target.closest('[data-depot-reserve-form]');
  if (reserveForm) {
    const draft = currentDepotReserveDraft(reserveForm);
    if (!(e.target.name === 'depot-reserve-resource' ? selectDepotReserveResource(reserveForm,draft) : readDepotReserveForm(reserveForm,draft))) return;
    if (e.target.name !== 'depot-reserve-resource') return;
    inspectorPress = null; document.activeElement.blur(); refresh(); restoreDepotReserveFocus($('inspector'),'resource'); return;
  }
  const productionForm=e.target.closest('[data-production-form]');
  if(productionForm){syncProductionOrderForm(productionForm);return;}
  const extractionForm=e.target.closest('[data-extraction-order-form]');
  if(extractionForm){
    if(!readExtractionOrderForm(extractionForm,currentExtractionOrderDraft(extractionForm)))return;
    if(e.target.tagName!=='SELECT')return;
    const focus=e.target.dataset.extractionFocus;
    inspectorPress=null;document.activeElement.blur();refresh();restoreExtractionOrderFocus($('inspector'),focus);return;
  }
  const moveForm = e.target.closest('[data-resource-move-form]');
  if (moveForm) {
    const draft = currentResourceRelocationDraft(moveForm);
    if (!readResourceRelocationForm(moveForm,draft,e.target.name)) return;
    if (e.target.tagName !== 'SELECT') return;
    const focus=e.target.dataset.resourceMoveFocus;
    inspectorPress=null; document.activeElement.blur(); refresh(); restoreResourceMoveFocus($('inspector'),focus); return;
  }
  const reclaimForm = e.target.closest('[data-item-reclamation-form]');
  if (reclaimForm) {
    const draft = currentItemReclamationDraft(reclaimForm);
    if (!readItemReclamationForm(reclaimForm,draft)) return;
    inspectorPress = null; document.activeElement.blur(); refresh(); restoreItemReclamationFocus($('inspector'),'item'); return;
  }
  const holdForm = e.target.closest('[data-depot-hold-form]');
  if (holdForm) {
    const draft = currentDepotHoldDraft(holdForm);
    if (!(e.target.name === 'depot-hold-resource' ? selectDepotHoldResource(holdForm,draft) : readDepotHoldForm(holdForm,draft))) return;
    const focus = e.target.dataset.depotHoldFocus;
    inspectorPress = null; document.activeElement.blur(); refresh(); restoreDepotHoldFocus($('inspector'),focus); return;
  }
  const foodFilterForm = e.target.closest('[data-depot-food-filter-form]');
  if (foodFilterForm) {
    const draft = currentDepotFoodFilterDraft(foodFilterForm);
    if (!readDepotFoodFilterForm(foodFilterForm,draft)) return;
    if (e.target.tagName !== 'SELECT') return;
    const focus = e.target.dataset.depotFoodFilterFocus;
    inspectorPress = null; document.activeElement.blur(); refresh(); restoreDepotFoodFilterFocus($('inspector'),focus); return;
  }
  const itemFilterForm = e.target.closest('[data-depot-item-filter-form]');
  if (itemFilterForm) {
    const draft = currentDepotItemFilterDraft(itemFilterForm);
    if (!readDepotItemFilterForm(itemFilterForm,draft)) return;
    if (e.target.tagName !== 'SELECT') return;
    const focus = e.target.dataset.depotFilterFocus;
    inspectorPress = null; document.activeElement.blur(); refresh(); restoreDepotItemFilterFocus($('inspector'),focus); return;
  }
  if (e.target.dataset.productionLinksMode && selected && !selected.crew) {
    const draft = productionLinksDrafts.current(state, siteId, selected.x, selected.y, selected.z ?? 0);
    if (!draft) return;
    draft[e.target.dataset.productionLinksMode] = e.target.value === 'unrestricted' ? null : draft[e.target.dataset.productionLinksMode] || [];
    draft.dirty = true;
    const focus = e.target.dataset.productionLinksFocus;
    document.activeElement.blur(); refresh(); restoreProductionLinksFocus($('inspector'), focus); return;
  }
  if(e.target.closest('[data-policy-form]')&&e.target.name==='policy-construction'){
    if (inspectorOwner !== state) return;
    supplyPolicyDrafts.current(state).includeConstruction=e.target.checked===true;
    document.activeElement.blur();refresh();restoreSupplyPolicyFocus($('inspector'),'construction');return;
  }
  if (e.target.closest('[data-policy-form]') && e.target.tagName === 'SELECT') {
    if (inspectorOwner !== state) return;
    const draft = supplyPolicyDrafts.current(state), focus = e.target.dataset.policyFocus;
    if (e.target.name === 'policy-resource') { draft.target = draft.targets[draft.resource] ?? 1; draft.reserve = draft.homeReserve[draft.resource] ?? 0; }
    if (e.target.name === 'policy-return-resource') { draft.returnTarget = draft.returnPlan?.targets[draft.returnResource] ?? 1; draft.returnReserve = draft.returnPlan?.reserve[draft.returnResource] ?? 0; }
    document.activeElement.blur(); refresh(); restoreSupplyPolicyFocus($('inspector'), focus); return;
  }
  if (e.target.closest('[data-supply-form]') && e.target.tagName === 'SELECT') {
    const focus = e.target.dataset.supplyFocus;
    document.activeElement.blur(); refresh(); restoreSupplyRunFocus($('inspector'), focus);
  }
});
$('inspector').addEventListener('input', e => {
  const suitPanel = e.target.closest('[data-flight-suit]');
  if (suitPanel) {
    if (suitPanel.open && inspectorOwner === state && deckView.matches(inspectorView) && siteId === 'surface' &&
        $('inspector').contains(suitPanel) && e.target.closest('[data-flight-suit-fields]'))
      updateFlightSuitPanel(state, freightDraft(siteId, 'load'), suitPanel);
    return;
  }
  const reactorReserveForm=e.target.closest('[data-reactor-reserve-form]');
  if(reactorReserveForm){readReactorReserveForm(reactorReserveForm,currentReactorReserveDraft(reactorReserveForm));return;}
  const reserveForm = e.target.closest('[data-depot-reserve-form]');
  if (reserveForm) { if (e.target.name === 'depot-reserve-minimum') readDepotReserveForm(reserveForm,currentDepotReserveDraft(reserveForm)); return; }
  const powerReserveForm = e.target.closest('[data-production-power-reserve-form]');
  if (powerReserveForm) { readProductionPowerReserveForm(powerReserveForm,currentProductionPowerReserveDraft(powerReserveForm)); return; }
  const extractionForm=e.target.closest('[data-extraction-order-form]');
  if(extractionForm){readExtractionOrderForm(extractionForm,currentExtractionOrderDraft(extractionForm));return;}
  const moveForm = e.target.closest('[data-resource-move-form]');
  if (moveForm) { if(e.target.name === 'resource-move-amount')readResourceRelocationForm(moveForm,currentResourceRelocationDraft(moveForm)); return; }
  const holdForm = e.target.closest('[data-depot-hold-form]');
  if (holdForm) { if (e.target.name !== 'depot-hold-resource') readDepotHoldForm(holdForm,currentDepotHoldDraft(holdForm)); return; }
  const foodFilterForm = e.target.closest('[data-depot-food-filter-form]');
  if (foodFilterForm) { readDepotFoodFilterForm(foodFilterForm,currentDepotFoodFilterDraft(foodFilterForm)); return; }
  const itemFilterForm = e.target.closest('[data-depot-item-filter-form]');
  if (itemFilterForm) { readDepotItemFilterForm(itemFilterForm,currentDepotItemFilterDraft(itemFilterForm)); return; }
  const crewAreaForm = e.target.closest('[data-crew-area-form]');
  if (crewAreaForm) {
    const draft = crewAreaView.crewDraft(state, crewAreaForm.dataset.crew);
    draft.workArea = crewAreaForm.elements['work-area'].value; draft.shelterArea = crewAreaForm.elements['shelter-area'].value; draft.dirty = true; return;
  }
  const conditionsForm = e.target.closest('[data-production-conditions-form]');
  if (conditionsForm && selected && !selected.crew) {
    const draft = productionConditionsDrafts.current(state, siteId, selected.x, selected.y, selected.z ?? 0);
    if (draft) { draft.resource = conditionsForm.elements['condition-resource'].value; draft.operator = conditionsForm.elements['condition-operator'].value; draft.amount = conditionsForm.elements['condition-amount'].value; }
    return;
  }
  const policyForm = e.target.closest('[data-policy-form]');
  if (policyForm) {
    if (inspectorOwner !== state) return;
    if (e.target.name === 'policy-site') supplyPolicyDrafts.select(state, e.target.value);
    else if (policyForm.dataset.policyForm === 'return') {
      const draft = supplyPolicyDrafts.current(state);
      draft.returnResource = policyForm.elements['policy-return-resource'].value;
      draft.returnTarget = policyForm.elements['policy-return-target'].value;
      draft.returnReserve = policyForm.elements['policy-return-reserve'].value;
    }
    else {
      const draft = supplyPolicyDrafts.current(state);
      draft.resource = policyForm.elements['policy-resource'].value;
      draft.target = policyForm.elements['policy-target'].value;
      draft.reserve = policyForm.elements['policy-reserve'].value;
      draft.interval = policyForm.elements['policy-interval'].value;
      draft.enabled = policyForm.elements['policy-enabled'].checked;
      draft.includeConstruction = policyForm.elements['policy-construction']?.checked===true;
      if (policyForm.elements['policy-prepare-next']?.checked) draft.prepareNext = true;
      else delete draft.prepareNext;
      if (policyForm.elements['policy-maintain-reserve']?.checked) draft.maintainReserve = true;
      else delete draft.maintainReserve;
      if (policyForm.elements['policy-protect-service-reserve']?.checked) draft.protectServiceReserve = true;
      else delete draft.protectServiceReserve;
      const build = policyForm.elements['policy-build-wait'];
      if (build && build.value !== '0') draft.buildWait = build.value;
      else delete draft.buildWait;
      const wait = policyForm.elements['policy-haul-wait'];
      if (wait) {
        if (wait.value === '0') delete draft.haulWait;
        else draft.haulWait = wait.value;
        wait.setCustomValidity(Number(wait.value) >= Number(draft.interval) ? 'Use fewer ticks than the check interval.' : '');
        const configure = policyForm.closest('[data-panel-key="policy-editor"]').querySelector('[data-action="policy-configure"]');
        configure.disabled = !supplyPolicyDrafts.canConfigure(state, draft);
      }
    }
    return;
  }
  const supplyForm = e.target.closest('[data-supply-form]');
  if (supplyForm) {
    if (inspectorOwner !== state) return;
    const draft = supplyRunDraft(state);
    if (supplyForm.dataset.supplyForm === 'return') {
      draft.returnResource = supplyForm.elements['supply-resource'].value;
      draft.returnAmount = supplyForm.elements['supply-amount'].value;
    } else {
      draft.site = supplyForm.elements['supply-site'].value;
      draft.resource = supplyForm.elements['supply-resource'].value;
      draft.amount = supplyForm.elements['supply-amount'].value;
      const build = supplyForm.elements['supply-build-wait'];
      if (build) {
        if (build.value === '0') delete draft.buildWait;
        else draft.buildWait = build.value;
        const start = supplyForm.closest('[data-supply-run]').querySelector('[data-action="supply-start"]');
        start.disabled = !canStartSupplyRun(state, draft);
      }
    }
    return;
  }
  if (e.target.closest('[data-suit-release-form]')) { suitReleaseView.remember($('inspector'), document.activeElement); return; }
  const airlockForm=e.target.closest('[data-airlock-form]');
  if(airlockForm) {
    const key=airlockDraftKey(),draft=airlockDrafts.get(key)||{};
    for(const field of airlockForm.elements)if(field.name)draft[field.name]=field.type==='checkbox'?field.checked:field.value;
    airlockDrafts.set(key,draft);
    if(airlockForm.dataset.airlockForm==='release') {
      const a=airlockStatus(state,state.sites[siteId],at(state.sites[siteId],selected.x,selected.y,selected.z)),opposite=a?.doors[draft.side==='inner'?'outer':'inner'];
      const guarded=!opposite?.intact||opposite.open;
      airlockForm.querySelector('button[type="submit"]').disabled=guarded;
      const hint=airlockForm.querySelector('[data-airlock-release-guard]');if(hint)hint.hidden=!guarded;
    }
    return;
  }
  const form = e.target.closest('[data-freight-form]'); if (!form) return;
  const draft = freightDraft(form.dataset.site, form.dataset.operation);
  draft.resource = form.elements['freight-resource'].value; draft.amount = form.elements['freight-amount'].value;
});
$('inspector').onsubmit = e => {
  if (!deckView.matches(inspectorView) || !$('inspector').contains(e.target)) { e.preventDefault(); return; }
  if (e.target.dataset?.crewBufferForm) {
    e.preventDefault();
    if (inspectorOwner !== state || e.submitter?.disabled) return;
    const clear = e.submitter?.dataset.crewBufferFocus === 'clear';
    const args = crewBufferOrder(state, siteId, selected, deckView.z, inspectorBuffer, e.target, clear);
    inspectorPress = null;
    e.target.closest('[data-crew-buffer]')?.querySelector('summary')?.focus({ preventScroll: true });
    if (!args) { toast('Check the selected supply source and crew count.', true); refresh(); return; }
    const r = executeAction(state, 'supply.crew_buffer', args, 'player');
    result(r, clear ? 'Crew supply buffer cleared here.' : 'Crew supply buffer updated here.'); return;
  }
  const jobSupplyForm = e.target.closest('[data-job-supply-form]');
  if (jobSupplyForm) {
    e.preventDefault();
    if (inspectorOwner !== state || e.submitter?.disabled) return;
    const r = jobSupplyFormAction(jobSupplyForm, { setJobSupplyAssistance: (...args) => setJobSupplyAssistance(state, ...args) });
    inspectorPress = null; document.activeElement.blur(); result(r, 'Global supply assistance updated.'); restoreJobSupplyFocus($('inspector'), 'apply'); return;
  }
  const reactorReserveForm=e.target.closest('[data-reactor-reserve-form]');
  if(reactorReserveForm){
    e.preventDefault();const draft=currentReactorReserveDraft(reactorReserveForm);
    if(e.submitter?.disabled||!readReactorReserveForm(reactorReserveForm,draft))return;
    const value=reactorReserveDraftValue(draft);
    if(!value.ok){toast(value.message,true);return;}
    const r=executeAction(state,'reactor.reserve',{site:siteId,x:selected.x,y:selected.y,z:selected.z??0,enabled:value.enabled,startAt:value.startAt,stopAt:value.stopAt},'player');
    if(r.ok)reactorReserveDrafts.reset(state,siteId,selected.x,selected.y,selected.z??0);
    inspectorPress=null;document.activeElement.blur();result(r,value.enabled?'Automatic reactor reserve updated.':'Automatic reactor reserve removed.');restoreReactorReserveFocus($('inspector'),'apply');return;
  }
  const reserveForm = e.target.closest('[data-depot-reserve-form]');
  if (reserveForm) {
    e.preventDefault(); const draft = currentDepotReserveDraft(reserveForm);
    if (e.submitter?.disabled || !readDepotReserveForm(reserveForm,draft)) return;
    const resource = reserveForm.dataset.resource, value = depotReserveDraftValue(resource,draft.resources[resource]);
    if (!value.ok) { toast(value.message,true); return; }
    const r = executeAction(state,'depot.reserve',{site:siteId,x:selected.x,y:selected.y,z:selected.z ?? 0,resource,minimum:value.minimum},'player');
    if (r.ok) depotReserveDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0,resource);
    inspectorPress = null; document.activeElement.blur(); result(r,value.minimum ? 'Minimum reserve updated.' : 'Minimum reserve cleared.'); restoreDepotReserveFocus($('inspector'),`${resource}:apply`); return;
  }
  const powerReserveForm = e.target.closest('[data-production-power-reserve-form]');
  if (powerReserveForm) {
    e.preventDefault(); const draft = currentProductionPowerReserveDraft(powerReserveForm);
    if (e.submitter?.disabled || !readProductionPowerReserveForm(powerReserveForm,draft)) return;
    const value = productionPowerReserveDraftValue(draft);
    if (!value.ok) { toast(value.message,true); return; }
    const r = executeAction(state,'production.power_reserve',{site:siteId,x:selected.x,y:selected.y,z:selected.z ?? 0,pauseAt:value.pauseAt,resumeAt:value.resumeAt},'player');
    if (r.ok) productionPowerReserveDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0);
    inspectorPress = null; document.activeElement.blur(); result(r,'Battery reserve updated.'); restoreProductionPowerReserveFocus($('inspector'),'apply'); return;
  }
  const extractionForm=e.target.closest('[data-extraction-order-form]');
  if(extractionForm){
    e.preventDefault();const draft=currentExtractionOrderDraft(extractionForm);
    if(e.submitter?.disabled||!readExtractionOrderForm(extractionForm,draft))return;
    const value=extractionOrderDraftValue(draft);
    if(!value.ok){toast(value.message,true);return;}
    const r=configureExtractionOrder(state,siteId,selected.x,selected.y,value.mode,value.count,value.priority,selected.z??0,...(value.stock?[value.stock]:[]));
    if(r.ok)extractionOrderDrafts.reset(state,siteId,selected.x,selected.y,selected.z??0);
    inspectorPress=null;document.activeElement.blur();result(r,'Repeat extraction configured. Crew use ordinary work rules.');restoreExtractionOrderFocus($('inspector'),'apply');return;
  }
  const moveForm = e.target.closest('[data-resource-move-form]');
  if (moveForm) {
    e.preventDefault(); const draft=currentResourceRelocationDraft(moveForm);
    if(e.submitter?.disabled || !readResourceRelocationForm(moveForm,draft))return;
    const r=resourceRelocationPicker.begin(state,siteId,draft); inspectorPress=null;
    if(!r.ok){result(r);return;}
    setMode('inspect',null,false,true); pointer=null;
    closeDrawer('left'); closeDrawer('right'); $('world').focus(); refresh(); return;
  }
  const reclaimForm = e.target.closest('[data-item-reclamation-form]');
  if (reclaimForm) {
    e.preventDefault(); const draft = currentItemReclamationDraft(reclaimForm);
    if (e.submitter?.disabled || !readItemReclamationForm(reclaimForm,draft)) return;
    const r = orderItemReclamation(state,draft.item,siteId,selected.x,selected.y,selected.z ?? 0);
    if (r.ok) itemReclamationDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0);
    inspectorPress = null; document.activeElement.blur(); result(r,'Exact tool selected for one reclamation batch.'); restoreItemReclamationFocus($('inspector'),r.ok?'cancel':'item'); return;
  }
  const holdForm = e.target.closest('[data-depot-hold-form]');
  if (holdForm) {
    e.preventDefault(); const draft = currentDepotHoldDraft(holdForm);
    if (!readDepotHoldForm(holdForm,draft)) return;
    const resource = holdForm.dataset.resource, value = depotHoldDraftValue(resource,draft.resources[resource]);
    if (!value.ok) { toast(value.message,true); return; }
    const r = setDepotHold(state,siteId,selected.x,selected.y,resource,value.enabled,selected.z ?? 0);
    if (r.ok) depotHoldDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0,resource);
    inspectorPress = null; document.activeElement.blur(); result(r,value.enabled ? 'Supply hold applied.' : 'Supply hold released.'); restoreDepotHoldFocus($('inspector'),`${resource}:apply`); return;
  }
  const foodFilterForm = e.target.closest('[data-depot-food-filter-form]');
  if (foodFilterForm) {
    e.preventDefault(); const draft = currentDepotFoodFilterDraft(foodFilterForm);
    if (!readDepotFoodFilterForm(foodFilterForm,draft)) return;
    const value = depotFoodFilterDraftValue(draft.food);
    if (!value.ok) { toast(value.message,true); return; }
    const r = setDepotFoodFilter(state,siteId,selected.x,selected.y,value.filter,selected.z ?? 0);
    if (r.ok) depotFoodFilterDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0);
    inspectorPress = null; document.activeElement.blur(); result(r,'Food delivery rule updated.'); restoreDepotFoodFilterFocus($('inspector'),'apply'); return;
  }
  const itemFilterForm = e.target.closest('[data-depot-item-filter-form]');
  if (itemFilterForm) {
    e.preventDefault(); const draft = currentDepotItemFilterDraft(itemFilterForm);
    if (!readDepotItemFilterForm(itemFilterForm,draft)) return;
    const resource = itemFilterForm.dataset.resource, value = depotItemFilterDraftValue(resource,draft[resource]);
    if (!value.ok) { toast(value.message,true); return; }
    const r = setDepotItemFilter(state,siteId,selected.x,selected.y,resource,value.filter,selected.z ?? 0);
    if (r.ok) depotItemFilterDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0,resource);
    inspectorPress = null; document.activeElement.blur(); result(r,'Item delivery rule updated.'); restoreDepotItemFilterFocus($('inspector'),`${resource}:apply`); return;
  }
  const crewAreaForm = e.target.closest('[data-crew-area-form]');
  if (crewAreaForm) {
    e.preventDefault(); const id = crewAreaForm.dataset.crew; inspectorPress = null;
    const r = assignCrewAreas(state, id, crewAreaForm.elements['work-area'].value || null, crewAreaForm.elements['shelter-area'].value || null);
    if (r.ok) crewAreaView.resetCrew(state, id);
    document.activeElement.blur(); result(r, 'Work and shelter assignments updated.'); restoreCrewAreaFocus($('inspector'), 'assign'); return;
  }
  const conditionsForm = e.target.closest('[data-production-conditions-form]');
  if (conditionsForm && selected && !selected.crew) {
    e.preventDefault(); const draft = productionConditionsDrafts.current(state, siteId, selected.x, selected.y, selected.z ?? 0);
    const r = addProductionCondition(draft, conditionsForm.elements['condition-resource'].value, conditionsForm.elements['condition-operator'].value, conditionsForm.elements['condition-amount'].value);
    if (!r.ok) { toast(r.message, true); return; }
    document.activeElement.blur(); refresh(); restoreProductionConditionsFocus($('inspector'), 'add'); return;
  }
  const policyForm = e.target.closest('[data-policy-form]');
  if (policyForm) {
    e.preventDefault();
    if (inspectorOwner !== state || e.submitter?.disabled) return;
    const draft = supplyPolicyDrafts.current(state);
    if (policyForm.dataset.policyForm === 'return') {
      if (!setSupplyPolicyReturnResource(draft, policyForm.elements['policy-return-resource'].value, policyForm.elements['policy-return-target'].value, policyForm.elements['policy-return-reserve'].value)) { toast('Use finite nonnegative quantities; individual items must be whole.', true); return; }
      document.activeElement.blur(); refresh(); restoreSupplyPolicyFocus($('inspector'), 'set-return-resource'); return;
    }
    if (!setSupplyPolicyResource(draft, policyForm.elements['policy-resource'].value, policyForm.elements['policy-target'].value, policyForm.elements['policy-reserve'].value)) { toast('Use finite nonnegative quantities; individual items must be whole.', true); return; }
    document.activeElement.blur(); refresh(); restoreSupplyPolicyFocus($('inspector'), 'set-resource'); return;
  }
  const supplyForm = e.target.closest('[data-supply-form]');
  if (supplyForm) {
    e.preventDefault();
    if (inspectorOwner !== state || e.submitter?.disabled) return;
    const draft = supplyRunDraft(state), returning = supplyForm.dataset.supplyForm === 'return';
    if (!returning) draft.site = supplyForm.elements['supply-site'].value;
    const addItem = returning ? addSupplyRunReturnItem : addSupplyRunItem;
    if (!addItem(draft, supplyForm.elements['supply-resource'].value, supplyForm.elements['supply-amount'].value)) { toast('Enter a positive finite quantity; individual items must be whole.', true); return; }
    document.activeElement.blur(); refresh(); restoreSupplyRunFocus($('inspector'), returning ? 'return-add' : 'add'); return;
  }
  const suitForm = e.target.closest('[data-suit-release-form]');
  if (suitForm) {
    e.preventDefault();
    suitReleaseView.remember($('inspector'), document.activeElement);
    const request = suitReleaseFormAction(suitForm.dataset.crew, suitForm.elements.points.value);
    if (!request) { toast('Enter a whole number of suit points from 1 to 100.', true); return; }
    const r = executeAction(state, request.id, request.args, 'player');
    result(r, 'Suit oxygen released into the current room.'); return;
  }
  const airlockForm=e.target.closest('[data-airlock-form]');
  if(airlockForm&&selected&&!selected.crew) {
    e.preventDefault(); const values={};
    for(const field of airlockForm.elements)if(field.name)values[field.name]=field.type==='checkbox'?field.checked:field.value;
    const request=airlockFormAction(airlockForm.dataset.airlockForm,values,{site:siteId,x:selected.x,y:selected.y,z:selected.z},e.submitter?.dataset.direction);
    if(!request){toast('Complete the airlock fields and confirm any manual release.',true);return;}
    const r=executeAction(state,request.id,request.args,'player');
    if(r.ok&&request.id==='airlock.release'){const draft=airlockDrafts.get(airlockDraftKey());if(draft)draft.acceptAtmosphereLoss=false;}
    document.activeElement.blur(); result(r,r.ok?'Airlock command accepted.':''); return;
  }
  const freightForm = e.target.closest('[data-freight-form]');
  if (freightForm) {
    e.preventDefault(); const draft = freightDraft(freightForm.dataset.site, freightForm.dataset.operation);
    const resource = freightForm.elements['freight-resource'].value, units = Number(freightForm.elements['freight-amount'].value);
    if (!RESOURCES.includes(resource) || !Number.isFinite(units) || units <= 0 || (discreteResource(resource) && !Number.isInteger(units))) { toast('Enter a positive quantity; keepsakes must be whole items.', true); return; }
    const next = (draft.items[resource] || 0) + units; if (!Number.isFinite(next)) { toast('The manifest quantity is too large.',true); return; }
    draft.items[resource] = next; draft.resource = resource; draft.amount = units;
    document.activeElement.blur(); refresh(); return;
  }
  const priorityForm = e.target.closest('[data-priority-air-form]');
  if (priorityForm) {
    e.preventDefault();
    if (inspectorOwner !== state || !inspectorTank || !selected || selected.crew || selected.site !== siteId || e.submitter?.disabled) return;
    const { x, y, z = 0 } = selected, data = priorityForm.dataset;
    if (deckView.z !== z || data.site !== siteId || data.x !== String(x) || data.y !== String(y) || data.z !== String(z)) return;
    const site = state.sites[siteId], tile = at(site, x, y, z);
    const field = priorityForm.elements['priority-air-amount'];
    if (tile !== inspectorTank.tile || tile.building !== 'gasTank' || tile.machine !== inspectorTank.machine ||
        airlockControlOwner(site, tile) || !field || field.disabled) return;
    const clear = e.submitter?.hasAttribute('data-priority-air-clear');
    const amount = clear ? 0 : Number(field.value);
    if (!clear && (!Number.isInteger(amount) || amount < 1 || amount > 80)) return;
    inspectorPress = null;
    priorityForm.closest('[data-priority-air]').querySelector('summary').focus({ preventScroll: true });
    if (data.remaining !== String(tile.machine.priorityAir ?? 0)) {
      toast('The amount left changed. Check the new total before changing priority.', true);
      refresh(); return;
    }
    result(setPriorityAir(state, siteId, x, y, amount, z), clear ? 'Delivery priority cleared. Normal refills continue.' : 'One-time breathing mix priority set.');
    return;
  }
  const gasForm=e.target.closest('[data-gas-form]');
  if(gasForm&&selected){e.preventDefault();const target=Number(gasForm.elements['gas-target'].value),t=at(state.sites[siteId],selected.x,selected.y,selected.z);document.activeElement.blur();result(t.building==='gasExtractor'?setGasExtractor(state,siteId,t.x,t.y,t.gasDevice.enabled,t.gasDevice.mode,target, selected.z):setGasDevice(state,siteId,t.x,t.y,t.gasDevice.enabled,'ne',target, selected.z),'Pressure target updated.');return;}
  const reactorForm=e.target.closest('[data-reactor-form]');
  if(reactorForm&&selected){e.preventDefault();const percent=Number(reactorForm.elements['reactor-output'].value),t=at(state.sites[siteId],selected.x,selected.y,selected.z);document.activeElement.blur();result(setReactor(state,siteId,t.x,t.y,percent,t.machine.enabled, selected.z),'Reactor output updated.');return;}
  const climateForm = e.target.closest('[data-climate-form]');
  if (climateForm && selected) { e.preventDefault(); const target = Number(climateForm.elements['climate-target'].value), t = at(state.sites[siteId], selected.x, selected.y, selected.z); document.activeElement.blur(); result(setClimate(state, siteId, t.x, t.y, target, t.climate.enabled, selected.z), 'Temperature target updated.'); return; }
  const depotLimitForm = e.target.closest('[data-depot-limit-form]');
  if (depotLimitForm && selected && !selected.crew) {
    e.preventDefault(); const raw = depotLimitForm.elements['depot-limit'].value.trim(), limit = raw === '' ? null : Number(raw);
    document.activeElement.blur(); result(setDepotLimit(state, siteId, selected.x, selected.y, depotLimitForm.dataset.resource, limit, selected.z), 'Delivery limit updated.'); return;
  }
  const recipeForm=e.target.closest('[data-recipe-form]');
  if(recipeForm&&selected&&!selected.crew){e.preventDefault();const recipe=recipeForm.elements['production-recipe'].value;document.activeElement.blur();result(setProductionRecipe(state,siteId,selected.x,selected.y,recipe, selected.z),'Next production recipe updated.');return;}
  const form = e.target.closest('[data-production-form]'); if (!form || !selected || selected.crew) return;
  e.preventDefault(); const mode = form.elements['production-mode'].value, limit = ['continuous','construction','dispatch'].includes(mode)?0:Number(form.elements['production-limit'].value);
  document.activeElement.blur(); result(setProductionOrder(state, siteId, selected.x, selected.y, mode, limit, selected.z), 'Production order updated.');
};
$('inspector').onclick = e => {
  const button = e.target.closest('[data-action]'); if (!button || !$('inspector').contains(button) || !deckView.matches(inspectorView)) return;
  const action = button.dataset.action;
  if (action === 'trap-plan') {
    const panel = button.closest('[data-pest-control]');
    const { site, proposal } = button.dataset;
    if (inspectorOwner !== state || button.disabled || !panel?.open || !selected || selected.crew ||
        site !== siteId || selected.site !== siteId || panel.dataset.site !== siteId || !proposal ||
        panel.dataset.x !== String(selected.x) || panel.dataset.y !== String(selected.y) ||
        panel.dataset.z !== String(selected.z) || selected.z !== deckView.z) return;
    const r = executeAction(state, 'construction.trap.plan', { site, proposal }, 'player');
    inspectorPress = null;
    panel.querySelector('summary').focus({ preventScroll: true });
    result(r, 'Biofilter trap planned. Builders need alloy and the trap needs reachable bait.'); return;
  }
  if (action === 'heat-boost') {
    if (inspectorOwner !== state || !inspectorClimate || button.disabled || !selected || selected.crew || selected.site !== siteId) return;
    const { x, y, z = 0 } = selected, data = button.dataset;
    if (deckView.z !== z || data.site !== siteId || data.x !== String(x) || data.y !== String(y) || data.z !== String(z)) return;
    const tile = at(state.sites[siteId], x, y, z);
    if (tile !== inspectorClimate.tile || tile.building !== 'climate' || tile.climate !== inspectorClimate.control) return;
    const enabled = tile.climate.heatBoost !== true;
    if (data.enabled !== String(enabled)) return;
    inspectorPress = null;
    result(setHeatBoost(state, siteId, x, y, enabled, z), enabled ? 'Heat boost allowed when spare power is available.' : 'Heat boost off.');
    return;
  }
  if (action === 'recycle-only' || action === 'meter-air') {
    if (inspectorOwner !== state || button.disabled || !inspectorScrubber || !selected || selected.crew || selected.site !== siteId) return;
    const { x, y, z = 0 } = selected, data = button.dataset;
    if (deckView.z !== z || data.site !== siteId || data.x !== String(x) || data.y !== String(y) || data.z !== String(z)) return;
    const tile = at(state.sites[siteId], x, y, z);
    if (tile !== inspectorScrubber.tile || tile.building !== 'scrubber' || !tile.machine || tile.machine !== inspectorScrubber.machine) return;
    const metering = action === 'meter-air';
    if (metering && airlockControlOwner(state.sites[siteId], tile)) return;
    const enabled = tile.machine[metering ? 'meteredAir' : 'recycleOnly'] !== true;
    if (data.enabled !== String(enabled)) return;
    inspectorPress = null;
    if (metering) {
      const r = executeAction(state, 'life_support.meter_air', { site: siteId, x, y, z, enabled }, 'player');
      result(r, enabled ? 'Breathing mix meter enabled.' : 'Breathing mix meter disabled.');
    } else {
      result(setRecycleOnly(state, siteId, x, y, enabled, z), enabled ? 'Recycle only. Stored mix stays in the scrubber.' : 'Packaged breathing mix allowed again.');
    }
    return;
  }
  if (action === 'crew-shift') {
    const view = currentCrewShiftView(button);
    if (!view) return;
    const shift = button.dataset.shift, r = setCrewShift(state,view.crew.id,shift);
    inspectorPress = null; document.activeElement.blur(); result(r,'Work shift updated; personal routine retained.'); restoreCrewShiftFocus($('inspector'),shift); return;
  }
  if (action === 'depot-reserve-clear') {
    const form = button.closest('[data-depot-reserve-form]'), draft = currentDepotReserveDraft(form);
    if (!draft || button.disabled) return;
    const resource = form.dataset.resource, r = executeAction(state,'depot.reserve',{site:siteId,x:selected.x,y:selected.y,z:selected.z ?? 0,resource,minimum:0},'player');
    if (r.ok) depotReserveDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0,resource);
    inspectorPress = null; document.activeElement.blur(); result(r,'Minimum reserve cleared.'); restoreDepotReserveFocus($('inspector'),`${resource}:clear`); return;
  }
  if (['production-standby', 'production-daylight', 'production-auto-heat', 'production-surplus-heat', 'production-heat-storage'].includes(action)) {
    const draft = currentProductionPowerReserveDraft(button);
    if (!draft || button.disabled || (selected.site != null && selected.site !== siteId)) return;
    if (['production-auto-heat', 'production-surplus-heat', 'production-heat-storage'].includes(action) && draft.building !== 'iceProcessor') return;
    const { field, id, label } = {
      'production-standby': { field: 'productionStandby', id: 'production.standby', label: 'Automatic standby' },
      'production-daylight': { field: 'daylightOnly', id: 'production.daylight', label: 'Daylight-only work' },
      'production-auto-heat': { field: 'autoHeat', id: 'production.auto_heat', label: 'Automatic heating' },
      'production-surplus-heat': { field: 'surplusHeat', id: 'production.surplus_heat', label: 'Surplus heating' },
      'production-heat-storage': { field: 'heatStorage', id: 'production.heat_storage', label: 'Heat storage' },
    }[action];
    if (button.dataset.enabled !== String(draft.machine[field] !== true)) return;
    const enabled = button.dataset.enabled === 'true';
    const r = executeAction(state, id, {site:siteId, x:selected.x, y:selected.y, z:selected.z ?? 0, enabled}, 'player');
    inspectorPress = null;
    result(r, `${label} ${enabled ? 'enabled' : 'disabled'}.`);
    return;
  }
  if (action === 'production-power-reserve-clear') {
    const draft = currentProductionPowerReserveDraft(button);
    if (!draft || button.disabled) return;
    const r = executeAction(state,'production.power_reserve.clear',{site:siteId,x:selected.x,y:selected.y,z:selected.z ?? 0},'player');
    if (r.ok) productionPowerReserveDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0);
    inspectorPress = null; document.activeElement.blur(); result(r,'Battery reserve removed.'); restoreProductionPowerReserveFocus($('inspector'),'summary'); return;
  }
  if(action==='hydrate'){
    if(inspectorOwner!==state||selected?.crew!==button.dataset.patient||button.disabled)return;
    const patient=state.crew.find(c=>c.id===selected.crew),command=hydrationCareAction(state,patient,button);
    if(!command){toast('Select this crew member again before ordering water.',true);return;}
    result(executeAction(state,command.id,command.args,'player'),'Bedside water ordered. A caregiver will deliver liquid water.');return;
  }
  if(action==='construction-plan-enable'||action==='construction-plan-remove'){
    const view=currentConstructionPlanView(button);
    if(!view||button.disabled)return;
    if(action==='construction-plan-enable'&&!['true','false'].includes(button.dataset.enabled))return;
    const r=action==='construction-plan-remove'?removeConstructionPlan(state,view.record.id):setConstructionPlanEnabled(state,view.record.id,button.dataset.enabled==='true');
    inspectorPress=null;document.activeElement.blur();result(r,action==='construction-plan-remove'?'Construction plan removed.':button.dataset.enabled==='true'?'Construction plan resumed.':'Construction plan paused.');restoreConstructionPlanFocus($('inspector'),`${view.record.id}:${action==='construction-plan-remove'?'summary':'enable'}`);return;
  }
  if(action==='extraction-enable'||action==='extraction-remove'){
    const draft=currentExtractionOrderDraft(button);
    if(!draft?.record||button.disabled)return;
    if(action==='extraction-enable'&&!['true','false'].includes(button.dataset.enabled))return;
    const r=action==='extraction-remove'?removeExtractionOrder(state,draft.record.id):setExtractionOrderEnabled(state,draft.record.id,button.dataset.enabled==='true');
    inspectorPress=null;document.activeElement.blur();result(r,action==='extraction-remove'?'Repeat order removed. Active work continues.':button.dataset.enabled==='true'?'Repeat order resumed.':'Future batches paused. Active work continues.');restoreExtractionOrderFocus($('inspector'),action==='extraction-remove'?'summary':'enable');return;
  }
  if (action === 'item-reclaim-cancel') {
    const form = button.closest('[data-item-reclamation-form]'), draft = currentItemReclamationDraft(form);
    if (!draft || button.disabled) return;
    const r = cancelItemReclamation(state,siteId,selected.x,selected.y,selected.z ?? 0);
    if (r.ok) itemReclamationDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0);
    inspectorPress = null; document.activeElement.blur(); result(r,'Selected reclamation cancelled; owned supplies keep their physical custody.'); restoreItemReclamationFocus($('inspector'),'item'); return;
  }
  if (action === 'item-hold') {
    if (inspectorOwner !== state || !['true','false'].includes(button.dataset.enabled)) return;
    const itemId = button.dataset.item, enabled = button.dataset.enabled === 'true';
    inspectorPress = null; document.activeElement.blur();
    result(setItemHold(state,itemId,enabled),enabled?'Item pickup held.':'Item pickup released.');
    restoreItemHoldFocus($('inspector'),itemId); return;
  }
  if (action === 'item-move') {
    if (inspectorOwner !== state || button.disabled) return;
    const r = itemRelocationPicker.begin(state,siteId,button.dataset);
    inspectorPress = null;
    if (!r.ok) { result(r); return; }
    setMode('inspect',null,true); pointer = null;
    closeDrawer('left'); closeDrawer('right'); $('world').focus(); refresh(); return;
  }
  if (action === 'depot-hold-release') {
    const form = button.closest('[data-depot-hold-form]'), draft = currentDepotHoldDraft(form);
    if (!draft) return;
    const resource = form.dataset.resource, r = setDepotHold(state,siteId,selected.x,selected.y,resource,false,selected.z ?? 0);
    if (r.ok) depotHoldDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0,resource);
    inspectorPress = null; document.activeElement.blur(); result(r,'Supply hold released.'); restoreDepotHoldFocus($('inspector'),`${resource}:release`); return;
  }
  if (action === 'pile-hold') {
    const draft=currentResourceRelocationDraft(button);
    if(!draft || button.disabled || !RESOURCES.includes(button.dataset.resource) || !['true','false'].includes(button.dataset.enabled))return;
    const resource=button.dataset.resource, enabled=button.dataset.enabled==='true';
    inspectorPress=null; document.activeElement.blur();
    result(setPileHold(state,siteId,selected.x,selected.y,resource,enabled,selected.z ?? 0),enabled?'Ground-pile pickup held.':'Ground-pile pickup released.');
    restoreResourceMoveFocus($('inspector'),`pile:${resource}`); return;
  }
  if (action === 'depot-food-filter-clear') {
    const form = button.closest('[data-depot-food-filter-form]'), draft = currentDepotFoodFilterDraft(form);
    if (!draft) return;
    const r = setDepotFoodFilter(state,siteId,selected.x,selected.y,null,selected.z ?? 0);
    if (r.ok) depotFoodFilterDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0);
    inspectorPress = null; document.activeElement.blur(); result(r,'Food delivery rule cleared.'); restoreDepotFoodFilterFocus($('inspector'),'clear'); return;
  }
  if (action === 'depot-item-filter-clear') {
    const form = button.closest('[data-depot-item-filter-form]'), draft = currentDepotItemFilterDraft(form);
    if (!draft) return;
    const resource = form.dataset.resource, r = setDepotItemFilter(state,siteId,selected.x,selected.y,resource,null,selected.z ?? 0);
    if (r.ok) depotItemFilterDrafts.reset(state,siteId,selected.x,selected.y,selected.z ?? 0,resource);
    inspectorPress = null; document.activeElement.blur(); result(r,'Item delivery rule cleared.'); restoreDepotItemFilterFocus($('inspector'),`${resource}:clear`); return;
  }
  if (action === 'crew-shelter-call' || action === 'crew-shelter-cancel') { result(setCrewShelter(state, [button.dataset.crew], action === 'crew-shelter-call'), action === 'crew-shelter-call' ? 'Shelter requested. Current safety and travel rules still apply.' : 'Shelter call cancelled.'); return; }
  if (action === 'production-condition-remove' && selected && !selected.crew) {
    const draft = productionConditionsDrafts.current(state, siteId, selected.x, selected.y, selected.z ?? 0);
    if (draft) { draft.conditions = draft.conditions.filter(rule => rule.resource !== button.dataset.resource || rule.operator !== button.dataset.operator); draft.dirty = true; }
    refresh(); return;
  }
  if (action === 'production-conditions-apply' && selected && !selected.crew) {
    const draft = productionConditionsDrafts.current(state, siteId, selected.x, selected.y, selected.z ?? 0);
    if (!draft) return;
    const r = setProductionConditions(state, siteId, selected.x, selected.y, draft.conditions.map(rule => ({ ...rule })), selected.z ?? 0);
    if (r.ok) productionConditionsDrafts.reset(state, siteId, selected.x, selected.y, selected.z ?? 0);
    result(r, 'Start conditions updated. Carried deliveries and started batches continue under their existing rules.'); return;
  }
  if (action === 'production-link-store' && selected && !selected.crew) {
    const draft = productionLinksDrafts.current(state, siteId, selected.x, selected.y, selected.z ?? 0);
    toggleProductionLink(draft, button.dataset.side, { x: Number(button.dataset.x), y: Number(button.dataset.y), z: Number(button.dataset.z), kind: button.dataset.kind });
    refresh(); return;
  }
  if (action === 'production-links-apply' && selected && !selected.crew) {
    const draft = productionLinksDrafts.current(state, siteId, selected.x, selected.y, selected.z ?? 0);
    if (!draft) return;
    const copy = links => links === null ? null : links.map(link => ({ ...link }));
    const r = setProductionLinks(state, siteId, selected.x, selected.y, copy(draft.inputs), copy(draft.outputs), selected.z ?? 0);
    if (r.ok) productionLinksDrafts.reset(state, siteId, selected.x, selected.y, selected.z ?? 0);
    result(r, 'Supply routes updated. Already-carried deliveries continue.'); return;
  }
  if (action.startsWith('policy-') && (inspectorOwner !== state || button.disabled)) return;
  if (['policy-edit', 'policy-enable', 'policy-remove'].includes(action)) {
    const panel = button.closest('[data-supply-policy]'), policy = state.supplyPolicies?.orders.find(order => order.id === button.dataset.policy);
    if (!policy || panel?.dataset.supplyPolicy !== policy.id || panel.dataset.policyRun !== (policy.runId || '')) return;
    if (action === 'policy-enable' && !['true', 'false'].includes(button.dataset.enabled)) return;
  }
  if (action === 'policy-edit') {
    const policy = state.supplyPolicies?.orders.find(order => order.id === button.dataset.policy);
    if (policy) { supplyPolicyDrafts.select(state, policy.site); refresh(); $('inspector').querySelector('[data-panel-key=policy-editor]').open = true; restoreSupplyPolicyFocus($('inspector'), 'editor'); }
    return;
  }
  if (action === 'policy-crew') {
    const ids = supplyPolicyDrafts.current(state).crewIds, index = ids.indexOf(button.dataset.crew);
    if (index >= 0) ids.splice(index, 1); else if (ids.length < 2) ids.push(button.dataset.crew);
    refresh(); return;
  }
  if (action === 'policy-configure') {
    const draft = supplyPolicyDrafts.current(state);
    if ((state.supplyPolicies?.orders.find(order => order.site === draft.site)?.id || null) !== (draft.policy ?? null)) return;
    if (!supplyPolicyDrafts.validSchedule(draft)) return;
    const haulWait = Number(draft.haulWait ?? 0);
    const returnPlan = Object.keys(draft.returnPlan?.targets || {}).length
      ? { targets: { ...draft.returnPlan.targets }, reserve: { ...draft.returnPlan.reserve } } : undefined;
    const options = [returnPlan, haulWait || undefined, draft.prepareNext || undefined, draft.maintainReserve || undefined,
      Number(draft.buildWait) || undefined, draft.protectServiceReserve || undefined];
    while (options.length && options[options.length - 1] === undefined) options.pop();
    const r = options.length
      ? configureSupplyPolicy(state, draft.site, [...draft.crewIds], { ...draft.targets }, { ...draft.homeReserve }, Number(draft.interval), draft.enabled, draft.includeConstruction===true, ...options)
      : configureSupplyPolicy(state, draft.site, [...draft.crewIds], { ...draft.targets }, { ...draft.homeReserve }, Number(draft.interval), draft.enabled, draft.includeConstruction===true);
    if (r.ok) supplyPolicyDrafts.select(state, draft.site);
    result(r, 'Standing order saved. These settings apply to future trips.'); return;
  }
  if (action === 'policy-enable') {
    const r = setSupplyPolicyEnabled(state, button.dataset.policy, button.dataset.enabled === 'true');
    const draft = supplyPolicyDrafts.current(state);
    if (r.ok && draft.policy === button.dataset.policy) draft.enabled = button.dataset.enabled === 'true';
    result(r, 'Future dispatch updated. Any current trip continues.'); return;
  }
  if (action === 'policy-remove') {
    const r = removeSupplyPolicy(state, button.dataset.policy);
    if (r.ok && supplyPolicyDrafts.current(state).policy === button.dataset.policy) supplyPolicyDrafts.reset(state);
    result(r, 'Standing order removed. Any current trip continues.'); return;
  }
  if (action.startsWith('supply-') && (inspectorOwner !== state || button.disabled)) return;
  if (action === 'supply-night-power') {
    const { site, circuit, proposal } = button.dataset;
    const r = planNightPower(state, site, circuit, proposal);
    inspectorPress = null;
    button.closest('[data-night-power]').querySelector('summary').focus({ preventScroll: true });
    result(r, 'Power construction planned. New banks start empty.'); return;
  }
  if (action === 'supply-draft-remove') { delete supplyRunDraft(state).items[button.dataset.resource]; refresh(); return; }
  if (action === 'supply-return-draft-remove') { const draft = supplyRunDraft(state); if (draft.returnItems) delete draft.returnItems[button.dataset.resource]; refresh(); return; }
  if (action === 'supply-crew') {
    const ids = supplyRunDraft(state).crewIds, index = ids.indexOf(button.dataset.crew);
    if (index >= 0) ids.splice(index, 1); else if (ids.length < 2) ids.push(button.dataset.crew);
    refresh(); return;
  }
  if (action === 'supply-start') {
    const draft = supplyRunDraft(state);
    if (draft.buildWait !== undefined && !validBuildWait(draft)) return;
    const returnItems = Object.keys(draft.returnItems || {}).length ? { ...draft.returnItems } : undefined;
    const options = Number(draft.buildWait) ? [returnItems, undefined, Number(draft.buildWait)] : returnItems ? [returnItems] : [];
    const r = options.length
      ? startSupplyRun(state, draft.site, [...draft.crewIds], { ...draft.items }, ...options)
      : startSupplyRun(state, draft.site, [...draft.crewIds], { ...draft.items });
    result(r, 'Supply run ordered. Crew must haul, deliver and return physically.'); return;
  }
  if (action === 'supply-cancel') {
    if (button.closest('[data-supply-run-id]')?.dataset.supplyRunId !== state.supplyRun?.id) return;
    result(cancelSupplyRun(state), 'Automation stopped. Current freight and travel remain in place.'); return;
  }
  if(action==='atlas-sector'){atlasSelections.set(button.dataset.planet,{x:Number(button.dataset.x),y:Number(button.dataset.y)});refresh();return;}
  if(action==='sector-launch'){result(launchSurveyedSector(state,button.dataset.planet,Number(button.dataset.x),Number(button.dataset.y)),'Sector expedition designated. Crew must load supplies and board at home.');return;}
  if(action==='satellite-launch'){result(executeAction(state,'satellite.launch',{site:button.dataset.site,x:Number(button.dataset.x),y:Number(button.dataset.y),z:Number(button.dataset.z)},'player'),'Satellite assembly designated. Crew must deliver supplies and finish launch work.');return;}
  if(action==='trade-contact'){result(executeAction(state,'trade.contact',{},'player'));return;}
  if(action==='trade-order'){result(executeAction(state,'trade.order',{offer:button.dataset.offer},'player'),'Trade ordered. Crew must haul payment and work at the home shuttle pad.');return;}
  if(action==='onward'){result(executeAction(state,'expedition.onward',{site:button.dataset.site},'player'),'Direct travel planned. Selected passengers will board before departure.');return;}
  if(action==='recruit-contact'){result(contactRecruits(state));return;}
  if(action==='recruit-accept'||action==='recruit-decline'){result(respondToRecruit(state,button.dataset.offer,action==='recruit-accept'));return;}
  if(['stair-repair','stair-remove'].includes(action)&&selected&&!selected.crew){result(order(state,siteId,selected.x,selected.y,action==='stair-repair'?'repair':'remove',null,selected.z),'Stairwell work designated.');return;}
  if(action==='utility-toggle'){result(executeAction(state,'utility.configure',{site:siteId,connection:button.dataset.connection,enabled:button.dataset.enabled==='true'},'player'));return;}
  if(['utility-repair','utility-remove'].includes(action)&&selected&&!selected.crew){result(order(state,siteId,selected.x,selected.y,action==='utility-repair'?'repair':'remove',button.dataset.building,selected.z),'Riser work designated.');return;}
  if(action==='stair-hatch'){result(executeAction(state,'vertical.hatch',{site:siteId,connection:button.dataset.connection,mode:button.dataset.hatchMode},'player'));return;}
  if(action==='animal-treat'){result(setAnimalTreatment(state,button.dataset.animal),'Veterinary treatment ordered. A medic must deliver medicine and work at the post.');return;}
  if(['animal-dispatch','animal-butcher','animal-discard'].includes(action)){
    const id=({'animal-dispatch':'husbandry.dispatch','animal-butcher':'husbandry.butcher','animal-discard':'husbandry.discard'})[action],args={creature:button.dataset.animal};
    if(action==='animal-butcher'){args.x=Number(button.dataset.x);args.y=Number(button.dataset.y);args.z=Number(button.dataset.z??0);}
    result(executeAction(state,id,args,'player'),action==='animal-dispatch'?'Slaughter ordered. A handler must finish physical work before this animal dies.':action==='animal-butcher'?'Butchery ordered. A handler must retrieve, carry and process the body.':'Disposal ordered. A handler must work at the spoiled body.');return;
  }
  if (action === 'cutLichen') {
    const panel = button.closest('[data-lichen-cut]');
    if (inspectorOwner !== state || !inspectorLichen || !panel?.open || button.disabled || !selected || selected.crew || selected.site !== siteId) return;
    const { x, y, z = 0 } = selected, data = panel.dataset;
    if (deckView.z !== z || data.site !== siteId || data.x !== String(x) || data.y !== String(y) || data.z !== String(z)) return;
    const patch = at(state.sites[siteId], x, y, z)?.flora?.lichen;
    if (patch !== inspectorLichen || patch.generation !== data.generation) return;
    const r = executeAction(state, 'job.order', { site: siteId, x, y, z, kind: 'cutLichen' }, 'player');
    inspectorPress = null;
    panel.querySelector('summary').focus({ preventScroll: true });
    result(r, 'Lichen cut ordered. A Production worker must finish the cut before waste is available.'); return;
  }
  if(action.startsWith('cultivation-order-')) {
    const response=handleCultivationOrderAction(state,siteId,selected,button,controlBindings(()=>state));
    if(response){inspectorPress=null;document.activeElement.blur();result(response,'Bed tending updated. Existing work and supplies remain in place.');}
    return;
  }
  if(action==='gather'&&selected&&!selected.crew){result(order(state,siteId,selected.x,selected.y,'gather',button.dataset.species, selected.z),'Gathering designated. A worker must reach and harvest the plant.');return;}
  if(['plant','waterPlant'].includes(action)&&selected&&!selected.crew){result(order(state,siteId,selected.x,selected.y,action,button.dataset.species, selected.z),action==='plant'?'Planting designated. A Production worker must deliver matching raw food and plant the bed.':'Watering designated. A Production worker must deliver water and tend the bed.');return;}
  if(['airlock-enable','airlock-cancel','airlock-unbind'].includes(action)&&selected&&!selected.crew) {
    const target={site:siteId,x:selected.x,y:selected.y,z:selected.z},t=at(state.sites[siteId],selected.x,selected.y,selected.z);
    const args=action==='airlock-enable'?{...target,enabled:!t.airlock?.enabled}:action==='airlock-cancel'?{...target,crew:button.dataset.crew}:target;
    const r=executeAction(state,action.replace('airlock-','airlock.'),args,'player');
    if(r.ok&&action==='airlock-unbind')airlockDrafts.delete(airlockDraftKey());
    result(r);return;
  }
  if (action === 'inspect-outpost-tile') { inspectTile(button.dataset.site,+button.dataset.x,+button.dataset.y,Number(button.dataset.z||0)); return; }
  if (action === 'inspect-site') { inspectSite(button.dataset.site); return; }
  if(action==='inspect-planet'||action==='system-overview'){setSite('universe',action==='inspect-planet'?button.dataset.planet:null);openDrawer('right','inspect');refresh();return;}
  if (action === 'freight-draft-remove') { delete freightDraft(button.dataset.site,button.dataset.operation).items[button.dataset.resource]; refresh(); return; }
  if (action === 'freight-load-air' || action === 'freight-load-suits') {
    const panel = button.closest('[data-panel-key="freight-surface-load"]');
    if (inspectorOwner !== state || button.disabled || siteId !== 'surface' || button.dataset.site !== siteId ||
        !panel?.open || !button.closest('[data-panel-key="freight-surface"]')?.open) return;
    if (selected && (selected.crew || selected.site !== siteId || (selected.z ?? 0) !== deckView.z ||
        at(state.sites[siteId], selected.x, selected.y, selected.z)?.building !== 'shuttle')) return;
    const draft = freightDraft(siteId, 'load');
    if (action === 'freight-load-suits') {
      const suits = button.closest('[data-flight-suit]');
      if (!suits?.open) return;
      const args = flightSuitOrder(state, draft, suits, button);
      inspectorPress = null;
      suits.querySelector('summary').focus({ preventScroll: true });
      if (!args) { result({ ok: false, message: 'Review the updated suit projection and manifest.' }); return; }
      const r = executeAction(state, 'freight.load', args, 'player');
      if (r.ok) { draft.items = {}; delete draft.flightSuits; }
      result(r, 'Cargo and suit allowance ordered. Choose the launch crew separately.'); return;
    }
    const plan = homeFlightAirPlan(state, draft.items);
    inspectorPress = null;
    panel.querySelector('summary').focus({ preventScroll: true });
    if (!plan?.proposal || plan.proposal !== button.dataset.airPlan) {
      result({ ok: false, message: plan?.reason || 'Review the updated home manifest and flight air.' }); return;
    }
    const r = executeAction(state, 'freight.load', { items: { ...draft.items }, site: siteId, topUpAir: true }, 'player');
    if (r.ok) draft.items = {};
    result(r, 'Freight and flight air ordered. Crew must finish loading before departure.'); return;
  }
  if (action === 'freight-load' || action === 'freight-unload') {
    if (button.dataset.site !== siteId) { result({ok:false,message:'Select this dock again before ordering freight.'}); return; }
    const draft = freightDraft(button.dataset.site,action === 'freight-load' ? 'load' : 'unload');
    const r = action === 'freight-load' ? loadFreight(state,{...draft.items},button.dataset.site) : unloadFreight(state,button.dataset.site,{...draft.items});
    if (r.ok) draft.items = {}; result(r,'Freight job ordered. Crew must carry and finish the shipment.'); return;
  }
  if (action === 'freight-unload-all') { result(unloadFreight(state,button.dataset.site),'Unloading ordered. Goods become local only when delivered.'); return; }
  if (action === 'show-return-team') { const details=$('inspector').querySelector(`[data-panel-key="return-${siteId}"]`); if(details){details.open=true;details.scrollIntoView({block:'nearest'});} return; }
  if (action === 'return-crew-draft') {
    const ids = returnDraft(), index = ids.indexOf(button.dataset.crew); returnDraftDirty = true;
    if (index >= 0) ids.splice(index,1); else if (ids.length < 2) ids.push(button.dataset.crew); refresh(); return;
  }
  if (action === 'return-crew-apply') { const r = setReturnCrew(state,[...returnDraft()]); if (r.ok) returnDraftDirty = false; result(r,'Return team assigned. Boarding still happens physically.'); return; }
  if (action === 'cabin-plan') {
    const { site, cabinProposal: proposal } = button.dataset;
    const panel = button.closest('[data-cabin-plan]');
    if (inspectorOwner !== state || button.disabled || site !== siteId || !panel || panel.dataset.site !== site ||
        panel.dataset.cabinStatus !== 'ready' || !proposal) return;
    const r = executeAction(state, 'construction.cabin.plan', { site, proposal }, 'player');
    inspectorPress = null;
    panel.querySelector('summary').focus({ preventScroll: true });
    result(r, 'Cabin stage planned. Crew still need materials and time to build.'); return;
  }
  if (action === 'gas-feed-plan') {
    const { site, room, proposal } = button.dataset;
    const panel = button.closest('[data-gas-feed]');
    if (inspectorOwner !== state || button.disabled || site !== siteId || panel?.dataset.site !== site ||
        !room || button.closest('[data-gas-feed-room]')?.dataset.gasFeedRoom !== room || !proposal) return;
    const r = executeAction(state, 'construction.gas.plan', { site, room, proposal }, 'player');
    inspectorPress = null;
    panel.querySelector('summary').focus({ preventScroll: true });
    result(r, 'Gas supply planned. Build the line and deliver breathing mix to the tank.'); return;
  }
  if (action === 'resident-toggle') {
    const ids = residentIds(state,button.dataset.site), crew = button.dataset.crew;
    const r = setOutpostResidents(state,button.dataset.site,ids.includes(crew) ? ids.filter(id=>id!==crew) : [...ids,crew]);
    if (r.ok) returnDraftDirty = false; result(r,'Residence updated. Check the return team before recall.'); return;
  }
  if(['breaker-toggle','breaker-direction','breaker-mode','breaker-rating'].includes(action)&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z),p=t.protection;result(setBreaker(state,siteId,t.x,t.y,action==='breaker-toggle'?!p.enabled:false,action==='breaker-direction'?button.dataset.direction:p.direction,action==='breaker-mode'?button.dataset.breakerMode:p.mode, selected.z, action==='breaker-rating'?Number(button.dataset.breakerRating):undefined));}
  if(['fuse-toggle','fuse-direction','fuse-rating'].includes(action)&&selected&&!selected.crew){const t=at(state.sites[siteId],selected.x,selected.y,selected.z),p=t.protection;result(setFuse(state,siteId,t.x,t.y,action==='fuse-toggle'?!p.enabled:false,action==='fuse-direction'?button.dataset.direction:p.direction,selected.z,action==='fuse-rating'?Number(button.dataset.fuseRating):p.rating));return;}
  if(action==='order'&&button.dataset.kind==='replaceFuse'&&selected&&!selected.crew){result(order(state,siteId,selected.x,selected.y,'replaceFuse',undefined,selected.z),'Fuse replacement designated. An engineer must deliver alloy and fit the cartridge.');return;}
  if(action==='breaker-reset'&&selected)result(resetBreaker(state,siteId,selected.x,selected.y, selected.z));
  if(action==='plumbing-valve'&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z);result(setWaterValve(state,siteId,t.x,t.y,!waterNode(t).open, selected.z));}
  if(['plumbing-toggle','plumbing-direction','plumbing-mode'].includes(action)&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z),d=t.waterDevice,enabled=action==='plumbing-toggle'?!d.enabled:d.enabled,direction=action==='plumbing-direction'?button.dataset.direction:d.direction,mode=action==='plumbing-mode'?button.dataset.waterMode:d.mode;const configure=t.building==='waterPump'?setWaterPump:t.building==='waterIntake'?setWaterIntake:setWaterOutlet;result(t.building==='waterPump'?setWaterPump(state,siteId,t.x,t.y,enabled,direction,selected.z):configure(state,siteId,t.x,t.y,enabled,direction,mode,selected.z));}
  if(['repairWaterPipe','removeWaterPipe'].includes(action)&&selected)result(order(state,siteId,selected.x,selected.y,action, undefined, selected.z),'Water pipe work designated.');
  if(action==='gas-valve'&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z);result(setGasValve(state,siteId,t.x,t.y,!gasNode(t).open, selected.z));}
  if(['gas-toggle','gas-direction'].includes(action)&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z),d=t.gasDevice;result(setGasDevice(state,siteId,t.x,t.y,action==='gas-toggle'?!d.enabled:d.enabled,action==='gas-direction'?button.dataset.direction:(d.direction||'ne'),d.target??100, selected.z));}
  if(['gas-extractor-toggle','gas-extractor-mode'].includes(action)&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z),d=t.gasDevice;result(setGasExtractor(state,siteId,t.x,t.y,action==='gas-extractor-toggle'?!d.enabled:d.enabled,action==='gas-extractor-mode'?button.dataset.mode:d.mode,d.target, selected.z));}
  if(['repairPipe','removePipe'].includes(action)&&selected)result(order(state,siteId,selected.x,selected.y,action, undefined, selected.z),'Pipe work designated.');
  if(action==='animal-assign')result(setAnimalPost(state,button.dataset.animal,Number(button.dataset.x),Number(button.dataset.y),Number(button.dataset.z??0)));
  if(action==='animal-release')result(setAnimalPost(state,button.dataset.animal,null,null));
  if(action==='fire-response'){const current=state.sites[button.dataset.site];result(setFireResponse(state,current.id,!current.fireSafety.automatic));}
  if(action==='fire-suppress'&&selected)result(order(state,siteId,selected.x,selected.y,'extinguish', undefined, selected.z));
  if(action==='animal-transport')result(transportAnimalToPost(state,button.dataset.animal,+button.dataset.x,+button.dataset.y,Number(button.dataset.z??0)));
  if(action==='animal-breed'){const a=state.creatures.find(a=>a.id===button.dataset.animal);result(setBreeding(state,a.id,!a.lifecycle.enabled));}
  if(action==='animal-policy'){const a=state.creatures.find(a=>a.id===button.dataset.animal);result(setAnimalPolicy(state,a.id,button.dataset.policy,!a.husbandry[button.dataset.policy]));}
  if(action==='possession-policy'){const c=state.crew.find(c=>c.id===button.dataset.crew);result(setPossessionCollection(state,c.id,!c.possessions.collect));}
  if(action==='tool-equip')result(executeAction(state,'crew.tools.equip',{crew:button.dataset.crew,source:button.dataset.source,item:button.dataset.item},'player'));
  if(action==='tool-cancel')result(executeAction(state,'crew.tools.cancel',{crew:button.dataset.crew},'player'));
  if(action==='tool-release')result(executeAction(state,'crew.tools.release',{crew:button.dataset.crew},'player'));
  if(action==='possession-release')result(releasePossession(state,button.dataset.crew));
  if (action === 'bunk-owner') {
    if (inspectorOwner !== state || !selected || selected.crew || button.disabled) return;
    if (button.dataset.site !== siteId || button.dataset.x !== String(selected.x) || button.dataset.y !== String(selected.y) || button.dataset.z !== String(selected.z ?? 0)) return;
    result(setBunkOwner(state, siteId, selected.x, selected.y, button.dataset.owner || null, selected.z ?? 0)); return;
  }
  if (action === 'room-role' && selected) result(setRoomDesignation(state, siteId, selected.x, selected.y, button.dataset.role, selected.z));
  if(['tank-fill','tank-drain'].includes(action)&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z);result(setTank(state,siteId,t.x,t.y,action==='tank-fill'?!t.machine.enabled:t.machine.enabled,action==='tank-drain'?!t.tank.drain:t.tank.drain, selected.z));}
  if(action==='reactor-toggle'&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z);result(setReactor(state,siteId,t.x,t.y,t.reactor.output,!t.machine.enabled, selected.z));}
  if(action==='reactor-reset'&&selected)result(resetReactor(state,siteId,selected.x,selected.y, selected.z));
  if(action==='radiator-toggle'&&selected){const t=at(state.sites[siteId],selected.x,selected.y,selected.z);result(setRadiator(state,siteId,t.x,t.y,!t.radiator.enabled, selected.z));}
  if (action === 'climate-toggle' && selected) { const t = at(state.sites[siteId], selected.x, selected.y, selected.z); result(setClimate(state, siteId, t.x, t.y, t.climate.target, !t.climate.enabled, selected.z)); }
  if (action === 'depot-filter' && selected) { const t = at(state.sites[siteId], selected.x, selected.y, selected.z); result(setDepotAccepted(state, siteId, t.x, t.y, button.dataset.resource, !t.storage.accepted.includes(button.dataset.resource), selected.z)); }
  if (action === 'depot-ore-filter') {
    const owner = button.closest('[data-depot-ore-filter]')?.dataset;
    if (inspectorOwner !== state || !selected || selected.crew || button.disabled || !owner) return;
    if (owner.site !== siteId || owner.x !== String(selected.x) || owner.y !== String(selected.y) || owner.z !== String(selected.z ?? 0)) return;
    const filter = button.dataset.filter === '' ? null : button.dataset.filter;
    result(setDepotOreFilter(state, siteId, selected.x, selected.y, filter, selected.z ?? 0));
    return;
  }
  if (action === 'depot-priority' && selected) result(setDepotPriority(state, siteId, selected.x, selected.y, Number(button.dataset.priority), selected.z));
  if (action === 'production-priority' && selected) result(setProductionPriority(state, siteId, selected.x, selected.y, Number(button.dataset.priority), selected.z));
  if(action==='expedition-crew'&&!state.departure&&!state.mission){const ids=manifestDraft(siteId),id=button.dataset.crew,index=ids.indexOf(id);if(index>=0)ids.splice(index,1);else if(ids.length<2&&expeditionCandidates(state).some(c=>c.id===id&&c.eligible))ids.push(id);refresh();}
  if (action === 'launch') result(launch(state, siteId, [...manifestDraft(siteId)]), 'Departure planned. Haulers will load supplies, then crew will board.');
  if (action === 'recall') result(recall(state), 'Recall ordered. Crew will return to the shuttle before departure.');
  if (action === 'cell') result(dischargeCell(state), 'Haulers will install a stored power cell into a battery.');
  if (action === 'cancel-departure') result(cancelDeparture(state), 'Preparation cancelled. Loaded supplies remain aboard.');
  if (action === 'unload-shuttle') result(order(state, 'surface', 16, 11, 'unloadShuttle'), 'Unloading designated. Crew will recover the service stores.');
  if (action === 'refit') result(order(state, 'surface', 16, 11, 'refit', button.dataset.fit), 'Shuttle refit designated. Engineers will deliver its materials.');
  if (action === 'resume-expedition') result(resumeExpedition(state), 'Field work resumed. Watch crew safety margins.');
  if (action === 'debris-cover') {
    if (inspectorOwner !== state || button.disabled || button.closest('[data-debris-cover]')?.dataset.site !== siteId) return;
    const enabled = state.debrisCover !== true;
    if (button.dataset.enabled !== String(enabled)) return;
    inspectorPress = null;
    result(executeAction(state, 'expedition.debris_cover', { enabled }, 'player'),
      enabled ? 'Visiting crews will seek cover at all debris sites.' : 'Automatic debris cover off at all sites.');
    return;
  }
  if (action === 'cargo-policy') result(setCargoAccepted(state, button.dataset.resource, !state.shuttle.accepted.includes(button.dataset.resource)));
  if (action === 'auto-service' && selected) { const t = at(state.sites[siteId], selected.x, selected.y, selected.z); result(setAutoService(state, siteId, t.x, t.y, !t.maintenance.auto, selected.z)); }
  if (['service', 'repair-structure'].includes(action) && selected) result(order(state, siteId, selected.x, selected.y, action === 'service' ? 'service' : 'repair', undefined, selected.z), 'Engineering work designated.');
  if (action === 'repair-layer' && selected && !selected.crew) {
    result(order(state,siteId,selected.x,selected.y,'repair',null,selected.z,undefined,button.dataset.repairLayer), 'Layer work designated.');
  }
  if (action === 'inspect-maintenance') { inspectTile('surface',+button.dataset.x,+button.dataset.y,Number(button.dataset.z||0)); return; }
  if (action === 'bank-cell') {
    if (!selected || button.dataset.site !== siteId || ['x','y','z'].some(k => Number(button.dataset[k]) !== (selected[k] ?? 0))) { result({ok:false,message:'Select this battery again before ordering a power cell.'}); return; }
    result(dischargeCell(state, selected.x, selected.y, selected.z, siteId), 'Haulers will carry a local power cell to this bank.');
  }
  if (action === 'power-priority' && selected) result(setPowerPriority(state, siteId, selected.x, selected.y, Number(button.dataset.priority), selected.z));
  if (action === 'cable-toggle' && selected) { const t = at(state.sites[siteId], selected.x, selected.y, selected.z); result(setCableEnabled(state, siteId, t.x, t.y, !t.cable.enabled, selected.z)); }
  if (['repairCable', 'removeCable'].includes(action) && selected) result(order(state, siteId, selected.x, selected.y, action, undefined, selected.z), 'Cable work designated.');
  if (action === 'decode' || action === 'isolate') result(resolveSignal(state, action === 'decode'), 'Signal report recorded.');
  if (action === 'cancel') { cancelJob(state, button.dataset.job); toast('Order cancelled. Supplies remain at their current locations.'); refresh(); }
  if (action === 'life-policy') result(setLifePolicy(state, button.dataset.crew, button.dataset.policy));
  if (action === 'labor') { const c = state.crew.find(c => c.id === button.dataset.crew); result(setLabor(state, c.id, button.dataset.labor, !c.labors[button.dataset.labor])); }
  if (action === 'priority') result(setJobPriority(state, button.dataset.job, Number(button.dataset.priority)));
  if (action === 'pasture-gate' && selected) result(setPastureGate(state, siteId, selected.x, selected.y, button.dataset.gateMode, selected.z));
  if (action === 'door' && selected) result(setDoorMode(state, siteId, selected.x, selected.y, button.dataset.doorMode, selected.z));
  if (action === 'machine' && selected) { const t = at(state.sites[siteId], selected.x, selected.y, selected.z); result(setMachineEnabled(state, siteId, t.x, t.y, !t.machine.enabled, selected.z)); }
  if (action === 'clear') { selected = null; renderer.selection = null; if (siteId === 'surface') closeDrawer('right'); refresh(); }
  if (action === 'extract') result(order(state, siteId, selected.x, selected.y, 'mine', undefined, selected.z), 'Extraction designated.');
};
let pointer = null;
$('world').addEventListener('blur', mapCursor.clear);
$('world').addEventListener('pointerdown', e => {
  // A second finger cancels the first contact, even if neither finger moved.
  if (pointer?.touch && e.pointerType === 'touch' && e.pointerId !== pointer.id) {
    cancelMapPointer({pointerId:pointer.id});
    return;
  }
  if(e.isPrimary===false||pointer)return;
  mapCursor.clear();
  $('world').focus();const view=deckView.capture(),position=siteId==='universe'?null:renderer.screenToTile(e.offsetX,e.offsetY,state.sites[siteId],deckView.z);
  const area=extractionAreaView.begin(state,siteId,view,mode,e,position);
  pointer={id:e.pointerId,touch:e.pointerType==='touch',state,site:siteId,siteOwner:state.sites[siteId],mode,building,buildMaterial,area,x:e.offsetX,y:e.offsetY,lastX:e.offsetX,lastY:e.offsetY,moved:false,button:e.button,view};
  $('world').setPointerCapture(e.pointerId);if(area)refreshExtractionArea();
});
$('world').addEventListener('pointermove', e => {
  if(pointer&&pointer.id!==e.pointerId)return;
  if (e.isPrimary === false) return;
  mapCursor.clear();
  if(pointer&&(pointer.state!==state||pointer.site!==siteId||pointer.siteOwner!==state.sites[siteId]||pointer.mode!==mode||(mode==='build'&&(pointer.building!==building||pointer.buildMaterial!==buildMaterial))||!deckView.matches(pointer.view))){extractionAreaView.cancel();pointer=null;refreshExtractionArea();return;}
  if(pointer?.area){extractionAreaView.move(state,siteId,deckView.capture(),mode,e,renderer.screenToTile(e.offsetX,e.offsetY,state.sites[siteId],deckView.z));refreshExtractionArea();return;}
  if (pointer) {
    if (pastTapThreshold(pointer, e)) pointer.moved = true;
    if (pointer.moved) {
      renderer.pan.x += e.offsetX - pointer.lastX;
      renderer.pan.y += e.offsetY - pointer.lastY;
      pointer.lastX = e.offsetX; pointer.lastY = e.offsetY;
    }
  }
  if (siteId !== 'universe') renderer.hover = renderer.screenToTile(e.offsetX, e.offsetY, state.sites[siteId], deckView.z);
});
$('world').addEventListener('pointerup', e => {
  if(!pointer||pointer.id!==e.pointerId)return;
  const active=pointer;pointer=null;
  if(active.state!==state||active.site!==siteId||active.siteOwner!==state.sites[siteId]||active.mode!==mode||(mode==='build'&&(active.building!==building||active.buildMaterial!==buildMaterial))||!deckView.matches(active.view)){extractionAreaView.cancel();refreshExtractionArea();return;}
  if(active.area){
    const position=renderer.screenToTile(e.offsetX,e.offsetY,state.sites[siteId],deckView.z);
    const r=extractionAreaView.finish(state,siteId,deckView.capture(),mode,e,position,configureExtractionArea);
    refreshExtractionArea();if(r)result(r,r.ok?`${r.created.length} extraction orders created; ${r.kept.length} existing orders kept.`:undefined);return;
  }
  // Some touch drivers coalesce the movement into pointerup. Check travel
  // again and use the original contact for a tap near a hex boundary.
  const click=!active.moved && active.button===0 && !pastTapThreshold(active, e);
  if (!click) return;
  if (siteId === 'universe') { const n = renderer.regionNodes(state).find(n => Math.hypot(n.x - e.offsetX, n.y - e.offsetY) < 65); if(n)setSite(n.type==='planet'?'universe':n.id,n.type==='planet'?n.id:null);return; }
  const pos = renderer.screenToTile(active.touch ? active.x : e.offsetX, active.touch ? active.y : e.offsetY, state.sites[siteId], deckView.z);
  if (pos) selectMapHex(pos);
});
function selectMapHex(pos) {
  selected = { ...pos, site: siteId }; renderer.selection = selected;
  if (resourceRelocationPicker.current(state,siteId)) {
    const r=resourceRelocationPicker.place(state,siteId,pos,orderResourceRelocation);
    if(r.ok)openDrawer('right','inspect');
    result(r,'Supply move ordered. Ground-pile pickup will be held on arrival.'); return;
  }
  if (itemRelocationPicker.current(state,siteId)) {
    const r = itemRelocationPicker.place(state,siteId,pos,orderItemRelocation);
    if(r.ok)openDrawer('right','inspect');
    result(r,'Item move ordered. Pickup will be held on arrival.'); return;
  }
  const painting = crewAreaView.paint(state, siteId, deckView.z);
  if (painting) { result(paintCrewArea(state, painting.area, [{ x: pos.x, y: pos.y, z: pos.z }], painting.add), painting.add ? 'Hex added to the area.' : 'Hex removed from the area.'); return; }
  if (mode === 'build') result(createConstructionPlan(state,siteId,pos.x,pos.y,building,pos.z,structuralBuilding(building)?buildMaterial:undefined,3,requiresConstructionFloor(building)&&at(state.sites[siteId],pos.x,pos.y,pos.z)?.terrain!=='floor'?buildMaterial:undefined), 'Construction planned. Crew will begin when access and supplies are ready.');
  else if (mode !== 'inspect') result(order(state, siteId, pos.x, pos.y, mode, building, pos.z), 'Work designated.');
  else openDrawer('right', 'inspect');
  refresh();
}
function cancelMapPointer(e){if(pointer?.id===e.pointerId){extractionAreaView.cancel(e.pointerId);pointer=null;refreshExtractionArea();}}
$('world').addEventListener('pointercancel',cancelMapPointer);
$('world').addEventListener('lostpointercapture',cancelMapPointer);
$('world').addEventListener('pointerleave', () => { if (!mapCursor.point) renderer.hover = null; });
$('world').addEventListener('contextmenu', e => e.preventDefault());
$('world').addEventListener('wheel', e => { e.preventDefault(); renderer.zoomAt(state.sites[siteId],e.deltaY<0?1.08:.925,e.offsetX,e.offsetY); }, { passive: false });
$('inspector').addEventListener('keydown',e=>{
  if((e.target.dataset.extractionFocus||e.target.dataset.constructionPlanFocus)&&e.target.tagName==='SUMMARY'&&e.code==='Space'){e.stopPropagation();return;}
  if (e.target.dataset.resourceMoveFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.depotHoldFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.depotReserveFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.crewShiftFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.depotFoodFilterFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.depotOreFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.depotFilterFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.areaFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.productionConditionsFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.powerReserveFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if ((e.target.dataset.standbyFocus || e.target.dataset.autoHeatFocus || e.target.dataset.surplusHeatFocus || e.target.dataset.heatStorageFocus) && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.reactorReserveFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.productionLinksFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.policyFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.supplyFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.supplyFocus === 'freight-air' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.flightSuitFocus && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.debrisFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.gasFeedFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.cabinFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.recycleFocus && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.heatBoostFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.pestFocus && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.lichenFocus && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.crewBufferFocus && e.code === 'Space') { e.stopPropagation(); return; }
  if (e.target.dataset.priorityAirFocus && e.target.tagName === 'SUMMARY' && e.code === 'Space') { e.stopPropagation(); return; }
  const sector=e.target.closest('[data-action=atlas-sector]');if(!sector)return;
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(delta){
    e.preventDefault();e.stopPropagation();
    const x=Number(sector.dataset.x)+delta[0],y=Number(sector.dataset.y)+delta[1],planet=sector.dataset.planet;
    const target=[...$('inspector').querySelectorAll('[data-action=atlas-sector]')].find(el=>el.dataset.planet===planet&&Number(el.dataset.x)===x&&Number(el.dataset.y)===y);
    if(target){atlasSelections.set(planet,{x,y});refresh();[...$('inspector').querySelectorAll('[data-action=atlas-sector]')].find(el=>el.dataset.planet===planet&&Number(el.dataset.x)===x&&Number(el.dataset.y)===y)?.focus({preventScroll:true});}
  }else if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();sector.dispatchEvent(new MouseEvent('click',{bubbles:true}));}
});
function mapKey(e) {
  const world = $('world'), site = state.sites[siteId];
  if (!site || pointer || e.isComposing || e.defaultPrevented ||
      (document.activeElement !== world && document.activeElement !== document.body) ||
      $('floor-menu').open || popovers.some(([,box])=>box.classList.contains('open')) ||
      ['left-drawer','right-drawer','event-log'].some(id=>$(id).classList.contains('open'))) return false;
  const direction = cursorDirections.get(e.key.toLowerCase());
  if (!direction && e.key !== 'Enter') return false;
  e.preventDefault();
  if (e.key === 'Enter' && e.repeat) return true;
  world.focus();
  $('first-shift').hidden = true;
  if (direction || !mapCursor.point) {
    const moving = resourceRelocationPicker.current(state,siteId) || itemRelocationPicker.current(state,siteId);
    const action = moving ? 'move' : crewAreaView.paint(state,siteId,deckView.z) ? 'paint' :
      mode === 'build' ? 'plan ' + BUILDINGS[building].name : mode === 'mine' ? 'extract' : mode === 'remove' ? 'dismantle' : mode;
    mapCursor.move(site, deckView.z, direction, action);
  } else {
    const point = mapCursor.point;
    if (mode === 'mine' && extractionAreaView.current(state,siteId,deckView.capture(),mode).draft.enabled) {
      toast('Turn off area selection to extract a single hex.');
      return true;
    }
    selectMapHex(point);
    if ($('right-drawer').classList.contains('open')) $('close-right').focus();
  }
  return true;
}
document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
  if(e.key==='Escape'&&extractionAreaView.current(state,siteId,deckView.capture(),mode).dragging){e.preventDefault();extractionAreaView.cancel();pointer=null;refresh();return;}
  if (e.key === 'Escape' && resourceRelocationPicker.current(state,siteId)) { e.preventDefault(); cancelResourceRelocationPick(); return; }
  if (e.key === 'Escape' && itemRelocationPicker.current(state,siteId)) { e.preventDefault(); cancelItemRelocationPick(); return; }
  if (e.key === 'Escape' && crewAreaView.paint(state, siteId, deckView.z)) { e.preventDefault(); setMode('inspect'); refresh(); return; }
  const editing = ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName);
  if (e.key === 'Escape') {
    const searching = document.activeElement.dataset?.catalogSearch !== undefined;
    if (searching && document.activeElement.value) {
      e.preventDefault(); catalog.reset(); return;
    }
    if (editing && !searching) return;
    e.preventDefault();
    if (popovers.some(([,box])=>box.classList.contains('open')) || $('floor-menu').open) {
      closePopovers(); return;
    }
    selected = null; renderer.selection = null;
    chooseOrder('inspect'); return;
  }
  if (editing || mapKey(e)) return;
  if (e.code === 'Space' && !['BUTTON','SUMMARY'].includes(document.activeElement.tagName)) {
    e.preventDefault();
    if (!e.repeat) setSpeed(speed ? 0 : previousSpeed);
  }
  const shortcut = { b:'construction-menu', c:'crew-menu', g:'regions-menu', l:'events-menu', o:'colony-menu', '?':'help' }[e.key.toLowerCase()];
  if (typeof shortcut === 'string' && !e.repeat) { e.preventDefault(); $(shortcut).click(); return; }
  if (['1', '2', '3', '4'].includes(e.key)) chooseOrder({ 1: 'inspect', 2: 'mine', 3: 'repair', 4: 'remove' }[e.key]);
  if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); if(deckView.step(e.key==='PageUp'?1:-1)) { $('floor-menu').open=false; refresh(); } }
  if (e.key === 'Home') { e.preventDefault(); centerMap(); }
  const pan = { ArrowUp: [0, 30], ArrowDown: [0, -30], ArrowLeft: [30, 0], ArrowRight: [-30, 0] }[e.key];
  if (pan) { e.preventDefault(); mapCursor.clear(); renderer.pan.x += pan[0]; renderer.pan.y += pan[1]; }
});
function clock(tick) { return `${String(Math.floor(tick / 60)).padStart(2, '0')}:${String(tick % 60).padStart(2, '0')}`; }
function meter(value, label) { return `<div class="stat-card"><strong class="${value < 30 ? 'warn' : ''}">${Math.round(value)}<small>%</small></strong><span>${label}</span><div class="bar"><i class="${value < 30 ? 'warn' : ''}" style="width:${Math.max(0, Math.min(100, value))}%"></i></div></div>`; }
function inspector() {
  inspectorScrubber = null;
  inspectorTank = null;
  inspectorClimate = null;
  inspectorLichen = null;
  inspectorBuffer = null;
  if (selected?.crew) {
    const c = state.crew.find(c => c.id === selected.crew);
    return crewDetails(c, siteDefinition(state,c.site)?.name || 'In transit', state.crew, c.site === 'transit' ? 20 : temperatureAt(state.sites[c.site],c.x,c.y,c.z), state.jobs.filter(j => j.patient === c.id), state.tick, residenceLabel(state,c)+crewHousingDetails(state, c, pathTo)+possessionDetails(c,state.crew)+toolDetails(state,c)+foodDetails(c.medical.openedFood,c.site==='transit'?20:temperatureAt(state.sites[c.site],c.x,c.y,c.z),'Bedside ration')+foodDetails(c.intent?.openedFood,c.site==='transit'?20:temperatureAt(state.sites[c.site],c.x,c.y,c.z),'Opened ration')+state.creatures.filter(a=>a.death?.owner?.kind==='crew'&&a.death.owner.crew===c.id).map(a=>animalButcheryDetails(state,a)).join(''), c.site === 'surface' || outpostSiteIds(state).includes(c.site) && residentIds(state,c.site).includes(c.id), suitReleaseDetails(c, suitReleaseStatus(state, c.id), suitReleaseView.draft(c.id)), hydrationCareDetails(state,c), crewShiftDetails(state,c,crewShiftView.current(state,c))) + crewAreaDetails(state, c, crewAreaView.crewDraft(state, c.id));
  }
  if (mode === 'build') {
    const b = BUILDINGS[building], spec=constructionSpec(building,structuralBuilding(building)?buildMaterial:'alloy'), supplies = constructionResources(state,siteId); return `<div class="eyebrow">${esc(siteDefinition(state,siteId).name)} · FLOOR ${deckView.z} · CONSTRUCTION PLAN</div><h2>${b.name}</h2><p>${b.description}</p>${constructionDescription(building,buildMaterial)}${requiresConstructionFloor(building)?`<p>${esc(constructionFoundationCost(building,buildMaterial))}. A missing floor is planned as separate paid work before this equipment. Existing floor plans or jobs keep their selected material.</p>`:''}<dl>${Object.entries(spec.cost).map(([r, n]) => `<dt>${r}</dt><dd>${n} / ${Math.floor(supplies[r])} in stock or loose</dd>`).join('')}</dl><p>${building === 'cable' ? 'Cables can run beneath existing structures.' : ['gasPipe','waterPipe'].includes(building) ? 'Pipes can run beneath existing structures and beside cables. Pipe equipment has its own ports and occupies a clear tile.' : 'Click a clear tile.'} Plans wait for workers, access and materials. Crew then reserve reachable supplies, carry them to the site, and build. Inspect a planned tile to pause or remove it.</p>`;
  }
  if (selected && selected.site === siteId) {
    const t = at(state.sites[siteId], selected.x, selected.y, selected.z), jobs = state.jobs.filter(j => j.site === siteId && (sameCell(positionOf(j),positionOf(t)) || t.verticalLink && j.connection===t.verticalLink || j.utilityConnection && Object.values(t.risers||{}).includes(j.utilityConnection))), room = roomAt(state.sites[siteId],t.x,t.y,t.z);
    inspectorLichen = t.flora?.lichen ?? null;
    const plants=floraDetails(state,state.sites[siteId],t);
    const remains=state.creatures.filter(a=>a.health<=0&&a.death?.owner&&(()=>{const p=carcassPosition(state,a);return p?.site===siteId&&sameCell(p,positionOf(t));})()).map(a=>animalButcheryDetails(state,a)).join('');
    const creature = state.creatures.find(c => c.site === siteId && sameCell(positionOf(c),positionOf(t)) && (c.health>0||!isLivestock(c)));
    if (t.building === 'dock' || t.building === 'stockpile') inspectorBuffer = { site: state.sites[siteId], tile: t, storage: t.storage };
    const supplyDetails = (inspectorBuffer ? crewBufferPanel(state, siteId, t) : '') + pestPanel(state, siteId, t);
    if (creature && !((renderer.gasOverlay&&(gasNode(t)||t.gasDevice))||(renderer.waterOverlay&&(waterNode(t)||t.waterDevice))) && !['husbandryPost','pastureGate','fence'].includes(t.building)) return `<div class="eyebrow">FRONTIER LIFE / ${creature.species === 'tibble' ? 'BIOMASS PEST' : isLivestock(creature)?'LIVESTOCK':'WILDLIFE'}</div><h2>${esc((livestockDef(creature)||SPECIES[creature.species]).name)}</h2><p>${esc((livestockDef(creature)||SPECIES[creature.species]).description)}</p>${creature.husbandry?'':`<dl><dt>Condition</dt><dd>${creature.health}%</dd><dt>Fed</dt><dd>${Math.round(creature.fed)}%</dd></dl>`}${supplyDetails}${animalDetails(state,creature,pathTo)}${plants}${remains}<button data-action="clear">Back to region</button>`;
    const name = (t.verticalLink ? 'Stairwell landing' : null) || BUILDINGS[t.building]?.name || (iceAvailable(t) ? 'Exposed ice seam' : null) || (t.deposit?.resource==='ore'&&t.deposit.remaining>0?'Impact ore reserve':null) || ({ salvage: 'Satellite components', volatile: 'Volatile deposit', collector: 'Solar collector', dock: 'Shuttle berth', shuttle: 'Surface shuttle berth', ore: 'Metal-bearing rock', rock: 'Basalt outcrop', ground: 'Regolith', floor: 'Habitat floor', deck: 'Station deck', ice: 'Comet ice', void: 'Open space' }[t.building || t.terrain]);
    const extractable = extractionStatus(t, state.sites[siteId]);
    if (t.building === 'scrubber' && t.machine) inspectorScrubber = { tile: t, machine: t.machine };
    if (t.building === 'gasTank' && t.machine) inspectorTank = { tile: t, machine: t.machine };
    if (t.building === 'climate' && t.climate) inspectorClimate = { tile: t, control: t.climate };
    return `<div class="eyebrow">TILE ${t.x} / ${t.y} / ${t.z}</div><h2>${name}</h2><p>${BUILDINGS[t.building]?.description || (extractable ? 'Recover material with an extraction order.' : 'Part of our small foothold in the universe.')}</p>${supplyDetails}<dl>${naturalTileDetails(t)}${atmosphereDetails(room)}${thermalDetails(state.sites[siteId], t)}${sanitationRoomDetails(state, state.sites[siteId], t)}${t.building ? `<dt>Condition</dt><dd>${Math.round(t.hp)}%</dd>` : ''}${BUILDINGS[t.building]?.demand ? `<dt>Power</dt><dd>${t.powered ? 'Online' : 'Offline'}</dd>` : ''}${t.drop ? `<dt>Awaiting haul</dt><dd>${esc(physicalInventoryText(t.drop))}</dd>` : ''}</dl>${constructionPlansDetails(state,siteId,t,constructionPlanView)}${materialDetails(t)}${mineralDetails(t, extractable?.assay)}${t.drop?.ore ? oreDetails(t.drop,'Loose ore') : ''}${stairDetails(state.sites[siteId],t)}${utilityDetails(state.sites[siteId],t)}${fireDetails(state,state.sites[siteId],t)}${gasDetails(state.sites[siteId],t)}${airlockDetails(state,state.sites[siteId],t,airlockDrafts.get(airlockDraftKey()))}${plumbingDetails(state,state.sites[siteId],t)}${liquidDetails(t)}${reactorDetails(state.sites[siteId],t,state,reactorReserveDrafts.current(state,siteId,t.x,t.y,t.z??0))}${plants}${remains}${pastureDetails(state,t,siteId)}${postDetails(state,t,pathTo,siteId)}${depositDetails(t, state.sites[siteId])}${extractionOrderDetails(state,siteId,t,extractionOrderDrafts.current(state,siteId,t.x,t.y,t.z??0))}${shuttleDetails(state, t)}${satelliteLaunchDetails(state,state.sites[siteId],t)}${['shuttle','dock'].includes(t.building) ? freightDetails(state,siteId,siteFreightDrafts(siteId)) : ''}${maintenanceDetails(state, state.sites[siteId], t)}${breakerDetails(state,state.sites[siteId],t)}${fuseDetails(state,state.sites[siteId],t)}${powerDetails(state.sites[siteId], t, state)}${doorDetails(t, state.tick, state.sites[siteId])}${foodDetails(t.drop, temperatureAt(state.sites[siteId],t.x,t.y,t.z), "Loose food")}${bunkDetails(state, state.sites[siteId], t)}${itemsDetails(t.drop,null,{state,site:siteId,tile:t,source:'drop'})}${itemsDetails(t.imports,'Imported items',{state,site:siteId,tile:t,source:'imports'})}${roomDetails(state, state.sites[siteId], t)}${comfortDetails(state, state.sites[siteId], t)}${climateDetails(t, state.sites[siteId])}${sanitaryDetails(state, state.sites[siteId], t)}${storageDetails(t, state, siteId, productionLinksDrafts.current(state, siteId, t.x, t.y, t.z ?? 0), productionConditionsDrafts.current(state, siteId, t.x, t.y, t.z ?? 0), depotItemFilterDrafts.current(state, siteId, t.x, t.y, t.z ?? 0), depotFoodFilterDrafts.current(state, siteId, t.x, t.y, t.z ?? 0), depotHoldDrafts.current(state, siteId, t.x, t.y, t.z ?? 0), itemReclamationDrafts.current(state, siteId, t.x, t.y, t.z ?? 0), productionPowerReserveDrafts.current(state, siteId, t.x, t.y, t.z ?? 0), depotReserveDrafts.current(state, siteId, t.x, t.y, t.z ?? 0))}${resourceRelocationDetails(state,siteId,t,resourceRelocationDrafts.current(state,siteId,t.x,t.y,t.z ?? 0))}${quantity(reservedAt(state, siteId, t.x, t.y, t.z)) ? `<p>Reserved here: ${esc(inventoryText(reservedAt(state, siteId, t.x, t.y, t.z)))}</p>` : ''}${jobs.length ? jobs.filter(j => !['operate','gather','plant','waterPlant'].includes(j.kind) && !(j.kind === 'cutLichen' && inspectorLichen)).filter(j=>!['animalDispatch','animalButcher','animalDiscard'].includes(j.kind)).map(j=>itemRelocationDetails(j)+resourceRelocationJobDetails(state,j)+jobDetails(j)).join('<hr>') : extractable ? '<button data-action="extract">Designate extraction</button>' : ''}<button data-action="clear">Back to region</button>`;
  }
  if(siteId==='universe')return regionOverview(state,renderer.planetId,atlasSelections.get(renderer.planetId));
  if (siteId === 'surface') return `<div class="eyebrow">${state.mission ? 'EXPEDITION ACTIVE' : 'YOUR FIRST FOOTHOLD'}</div><h2>${state.mission ? siteDefinition(state,state.mission.site).name : 'Make a home out here.'}</h2><p>${state.mission ? `${missionStatus(state.mission)}` : 'Build a colony, recover forgotten technology, and push farther into the unknown.'}</p><dl><dt>Power supply · all floors</dt><dd>${state.sites.surface.power.output.toFixed(0)} / ${Number(state.sites.surface.power.demand.toFixed(2))} kW</dd><dt>Circuits short of power</dt><dd>${state.sites.surface.power.brownouts} / ${state.sites.surface.power.networks}</dd><dt>Battery</dt><dd>${Math.floor(state.sites.surface.power.battery)} / ${state.sites.surface.power.capacity} kJ</dd><dt>Breathing mix stored</dt><dd>${state.resources.air.toFixed(1)} units</dd><dt>Medicine in storage</dt><dd>${Math.floor(state.resources.medicine)} units</dd><dt>Injured crew</dt><dd>${state.crew.filter(c => c.health > 0 && c.medical.injury > 0).length}</dd><dt>Work orders</dt><dd>${state.jobs.length} pending</dd></dl>${state.mission ? '<button data-action="recall">Recall expedition</button>' : '<p>Select Relay K-07 to launch your first salvage expedition.</p>'}${daylightDetails(state,siteId)}${recruitmentDetails(state)}${tradeDetails(state)}${fireOverview(state.sites.surface)}${waterSupplyDetails(state)}${preflightDetails(state)}${freightDetails(state,'surface',siteFreightDrafts('surface'))}${jobSupplyDetails(state)}<button data-action="inspect-site" data-ui-action="site.inspect" data-site="wreck">Inspect Relay K-07</button>${maintenanceOverview(state)}${state.resources.cells > 0 ? '<button data-action="cell">Discharge a power cell</button>' : ''}${state.anomaly && !state.anomaly.resolved ? `<hr><div class="eyebrow">UNREGISTERED SIGNAL</div><h2>${esc(state.anomaly.title)}</h2><p>${esc(state.anomaly.description)}</p><button data-action="decode">Decode · 1 component</button><button data-action="isolate">Isolate channel</button>` : ''}`;
  return daylightDetails(state,siteId)+siteSurvey(state,siteId)+expeditionDetails(state, siteId, manifestDraft(siteId)) + freightDetails(state,siteId,siteFreightDrafts(siteId)) + jobSupplyDetails(state) + residentDetails(state,siteId) + returnManifestDetails(state,siteId,returnDraft()) + (siteId!=='surface'&&settlementSite(state.sites[siteId]) ? outpostGuide() : '');
}
function itemRelocationDetails(job) {
  if(job.kind!=='relocateItem')return '';
  const status=itemRelocationStatus(state,job);
  return `<div class="eyebrow">ITEM MOVE</div><p>${esc(status.item)} · ${esc(status.stage)}<br>Destination ${status.target.x} / ${status.target.y} · floor ${status.target.z}${status.carrier?`<br>Carried by ${esc(state.crew.find(c=>c.id===status.carrier)?.name||status.carrier)}`:''}${status.blockedReason?`<br>${esc(status.blockedReason)}`:''}<br>Pickup held on arrival.</p>`;
}
function cancelItemRelocationPick() {
  const pick=itemRelocationPicker.current(state,siteId); itemRelocationPicker.stop();
  if(pick){deckView.select(pick.origin.z);selected={...pick.origin,site:siteId};renderer.selection=selected;openDrawer('right','inspect');}
  refresh();
  if(pick){
    restoreItemMoveFocus($('inspector'),pick.item,true);
    // The drawer's visibility transition can defer focusability until layout.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(state===pick.state&&siteId===pick.site&&!itemRelocationPicker.current(state,siteId)&&selected?.x===pick.origin.x&&selected?.y===pick.origin.y&&selected?.z===pick.origin.z&&$('right-drawer').classList.contains('open'))restoreItemMoveFocus($('inspector'),pick.item,true);
    }));
  }
}
const itemMoveCancel=document.createElement('button'); itemMoveCancel.type='button'; itemMoveCancel.textContent='Cancel move'; itemMoveCancel.hidden=true; itemMoveCancel.dataset.itemMoveCancel='';
document.querySelector('.orders').append(itemMoveCancel); itemMoveCancel.onclick=cancelItemRelocationPick;
function cancelResourceRelocationPick() {
  const pick=resourceRelocationPicker.current(state,siteId); resourceRelocationPicker.stop();
  if(pick){deckView.select(pick.origin.z);selected={...pick.origin,site:siteId};renderer.selection=selected;openDrawer('right','inspect');}
  refresh();
  if(pick){
    restoreResourceMoveFocus($('inspector'),'amount',true);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(state===pick.state&&siteId===pick.site&&!resourceRelocationPicker.current(state,siteId)&&!itemRelocationPicker.current(state,siteId)&&selected?.x===pick.origin.x&&selected?.y===pick.origin.y&&selected?.z===pick.origin.z&&$('right-drawer').classList.contains('open'))restoreResourceMoveFocus($('inspector'),'amount',true);
    }));
  }
}
const resourceMoveCancel=document.createElement('button'); resourceMoveCancel.type='button'; resourceMoveCancel.textContent='Cancel supply move'; resourceMoveCancel.hidden=true; resourceMoveCancel.dataset.resourceMoveCancel='';
document.querySelector('.orders').append(resourceMoveCancel); resourceMoveCancel.onclick=cancelResourceRelocationPick;
function refresh() {
  const extractionArea=refreshExtractionArea();
  const painting = crewAreaView.paint(state, siteId, deckView.z);
  renderer.areaOverlay = crewAreaView.overlay(state, siteId, deckView.z);
  $('world').dataset.crewArea = renderer.areaOverlay?.id || '';
  $('world').dataset.areaMode = painting ? painting.add ? 'add' : 'erase' : '';
  const itemPick=itemRelocationPicker.current(state,siteId); itemMoveCancel.hidden=!itemPick;
  const resourcePick=resourceRelocationPicker.current(state,siteId); resourceMoveCancel.hidden=!resourcePick;
  if(resourcePick)$('map-tip').textContent=`Move ${resourcePick.amount} ${resourcePick.resource}: choose a tile · Floor ${deckView.z} · Page Up / Down: floor · Ground-pile pickup held on arrival · Esc to cancel`;
  else if(itemPick)$('map-tip').textContent=`Move ${itemPick.item}: choose a tile · Floor ${deckView.z} · Page Up / Down: floor · Pickup held on arrival · Esc to cancel`;
  else if (painting) $('map-tip').textContent = `${painting.add ? 'Add' : 'Erase'} hexes · ${renderer.areaOverlay.name} · Floor ${deckView.z} · Drag to pan · Esc to finish`;
  else if(mode==='mine')$('map-tip').textContent=extractionArea.dragging?extractionAreaPreviewText(extractionArea.preview):extractionArea.draft.enabled?'Drag to designate an extraction area · Right/middle drag: pan · Esc: inspect':'Click to extract once · Shift + drag: repeat extraction area · Drag: pan';
  else if (mode === 'inspect') {
    $('map-tip').textContent = siteId === 'universe' ? 'Choose a destination · Open Regions for the full list'
      : renderer.powerOverlay ? 'Power · Arrows point to outputs · Gaps mark open contacts'
      : renderer.gasOverlay ? 'Gas · Amber valves are closed · Coral marks leaks · Arrows show pump outlets'
      : renderer.waterOverlay ? 'Water · Dashed routes show flow · Amber valves are closed · Coral marks leaks'
      : 'Drag to pan · Scroll to zoom · Enter for hex cursor';
  }
  const areaEditor = $('crew-area-editor'), sameAreaOwner = areaEditorOwner === state && areaEditorSite === siteId;
  if (!sameAreaOwner || !inspectorPress && !document.activeElement.closest?.('[data-area-create-form], [data-area-rename-form], [data-area-select], [data-area-traffic]')) {
    const open = sameAreaOwner && !!areaEditor.querySelector('[data-crew-areas]')?.open;
    const focus = sameAreaOwner && areaEditor.contains(document.activeElement) ? document.activeElement.dataset.areaFocus : null;
    areaEditor.innerHTML = crewAreaEditor(state, siteId, deckView.z, crewAreaView.current(state, siteId), painting, selected);
    areaEditor.querySelector('[data-crew-areas]').open = open;
    areaEditorOwner = state; areaEditorSite = siteId; restoreCrewAreaFocus(areaEditor, focus);
  }
  const followed=selected?.crew&&state.crew.find(c=>c.id===selected.crew);
  if(followed?.site===siteId&&followed.z!==deckView.z){const selection=selected;deckView.select(followed.z);selected=selection;renderer.selection=selection;}
  $('floor-menu').hidden=siteId==='universe';
  $('floor-label').textContent=`Floor ${deckView.z}`;
  const levels=deckView.levels(),floorList=JSON.stringify([levels,deckView.z]);
  if($('floor-list').dataset.layout!==floorList){
    $('floor-list').innerHTML=levels.map(level=>`<button data-floor="${level.z}" aria-pressed="${level.z===deckView.z}">Floor ${level.z} · ${esc(level.name)}</button>`).join('');
    $('floor-list').dataset.layout=floorList;
  }
  const recording=recordingStatus(state);
  $('record-simulation').textContent=recording.active?'Stop recording':recording.reason==='not_started'?'Start recording':'New recording';
  $('record-simulation').title=recording.reason==='not_started'?'Capture local actions and simulation outcomes':recording.active?'Stop and retain this recording':'Replaces this session recording. Export it first to keep it.';
  $('recording-status').textContent=recording.reason==='not_started'?'Recording off':`${recording.records} records · ${recording.active?'recording':recording.reason.replaceAll('_',' ')}`;
  $('export-recording').disabled=recording.reason==='not_started';
  $('inspector').dataset.entity=selected?.crew || (selected?.x!==undefined?tileEntityId(siteId,selected.x,selected.y,selected.z):`site:${siteId}`);
  const resourceSite = state.sites[siteId] ? siteId : 'surface', localStock = localDepotStock(state,resourceSite);
  $('resources').setAttribute('aria-label', `${siteDefinition(state,resourceSite).name} depot stock · all floors`);
  $('resources').innerHTML = RESOURCES.filter(r => !['air', 'medicine', 'waste', 'fertilizer', 'keepsakes', 'ice', 'tools'].includes(r)).map(r => `<span class="resource ${localStock[r] < 3 ? 'low' : ''}" title="${esc(siteDefinition(state,resourceSite).name)} depot stock · all floors · ${r === 'alloy' ? 'Construction material. Refine mined ore.' : r === 'components' ? 'Advanced parts from the fabricator or orbital wrecks. Counts depot stock; some may be reserved.' : r === 'cells' ? 'Energy harvested at Helios Reach. Discharge into surface batteries.' : r}">${stockIcon(r)}<span class="value">${Math.floor(localStock[r] || 0)}</span><span class="label">${r}</span></span>`).join('');
  $('stock-list').innerHTML = '<h2>' + esc(siteDefinition(state,resourceSite).name) + '</h2><p>Stored across all floors · Includes reserved stock</p><dl>' +
    RESOURCES.map(r=>'<dt>'+stockIcon(r)+r+'</dt><dd>'+Math.floor(localStock[r] || 0)+'</dd>').join('')+'</dl>';
  if (canRefreshList($('destinations'))) {
    const groups = $('destinations').querySelectorAll('[data-planet-group]');
    const visible = groups.length ? [...groups].filter(el=>el.open).map(el=>el.dataset.planetGroup) : null;
    const markup = regionNavigation(state,siteId,renderer.planetId,visible);
    if (markup !== lastDestinations) {
      $('destinations').innerHTML = markup;
      lastDestinations = markup;
    }
  }
  $('build-site').textContent = siteDefinition(state,siteId)?.name || 'Choose a site';
  const canBuild = !buildBlock();
  $('build-status').textContent = buildBlock() || 'Plans wait for local workers, access and supplies.';
  catalog.render(buildMaterial,building);
  for (const button of $('build-menu').querySelectorAll('[data-building]')) button.disabled = !canBuild;
  const def=siteDefinition(state,siteId),planet=siteId==='universe'?planetDefinitions(state)[renderer.planetId]:null; $('site-label').textContent=def?.label||(planet?'PLANETARY REGION':'00 / SYSTEM OVERVIEW'); $('site-name').textContent=def?.name||planet?.name||'The Kepler frontier'; $('site-subtitle').textContent=def?.sub||(planet?`${planetSiteIds(state,planet.id).length} known sites · Supplied routes depart from home.`:'Select a planet to explore its known sites.');
  const statusSite = state.sites[siteId] || state.sites.surface, p = statusSite.power;
  if (!warningPress) {
  const pestFocused = document.activeElement.dataset?.pestWarning === siteId;
  $('environment').innerHTML = siteId === 'surface' ? `${daylightChip(state,siteId)}<span class="env-chip ${p.output < p.demand ? 'warn' : ''}">${p.output.toFixed(0)} kW generation / ${Number(p.demand.toFixed(2))} demand · all floors</span><span class="env-chip optional">${state.sites.surface.thermal.ambient}°C exterior</span>${floorWarnings(state,state.sites.surface)}` : siteId === 'universe' ? `<span class="env-chip">${planet?'Click a landing or orbital site to inspect':'Click a planet to explore'}</span>` : `${daylightChip(state,siteId)}<span class="env-chip">Exterior vacuum · suits required</span><span class="env-chip">${state.mission?.site === siteId ? state.mission.phase : 'Remote survey'}</span>${siteId === 'solar' ? `<span class="env-chip warn">${state.tick % 120 >= 90 ? 'Solar squall active' : `Next squall in ${90 - state.tick % 120}s`}</span>` : ''}`;
  $('environment').insertAdjacentHTML('beforeend',outpostWarning(state,siteId)+(!['surface','universe'].includes(siteId)?floorWarnings(state,statusSite):''));
  pestWarningOwner = state;
  $('environment').insertAdjacentHTML('afterbegin', pestWarning(state, siteId));
  if (pestFocused) $('environment').querySelector('[data-pest-warning]')?.focus({ preventScroll: true });
  }
  $('crew-count').textContent = `${state.crew.filter(c => c.health > 0).length} ALIVE`;
  $('health-summary').innerHTML = meter(statusSite.air, `${siteDefinition(state,statusSite.id).name} AIR · ALL FLOORS`) + meter(p.capacity ? p.battery / p.capacity * 100 : 0, 'BATTERY · ALL FLOORS');
  const suitReleaseFocused = suitReleaseView.remember($('inspector'), document.activeElement);
  const nextInspectorKey = JSON.stringify([siteId, deckView.z, mode, building, selected]);
  if (!inspectorPress && (nextInspectorKey !== inspectorKey || !document.activeElement.closest?.('[data-inspector-jump], [data-cultivation-order], [data-crew-buffer-form], [data-extraction-order-form], [data-resource-move-form], [data-item-reclamation-form], [data-depot-hold-form], [data-depot-reserve-form], [data-depot-item-filter-form], [data-depot-food-filter-form], [data-depot-limit-form], [data-recipe-form], [data-production-form], [data-climate-form], [data-reactor-form], [data-reactor-reserve-form], [data-job-supply-form], [data-gas-form], [data-priority-air-form], [data-crew-area-form], [data-production-conditions-form], [data-production-power-reserve-form], [data-production-links-mode], [data-policy-form], [data-freight-form], [data-flight-suit-fields], [data-supply-form], [data-airlock-form]'))) {
    const airlockFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.airlockFocus:null;
    const fuseFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.fuseFocus:null;
    const atlasFocus=nextInspectorKey===inspectorKey&&document.activeElement.dataset?.action==='atlas-sector'?document.activeElement.dataset.entity:null;
    const recruitmentFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.recruitmentFocus:null;
    const tradeFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.tradeFocus:null;
    const supplyFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.supplyFocus:null;
    const policyFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.policyFocus:null;
    const jobSupplyFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.jobSupplyFocus:null;
    const productionLinksFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.productionLinksFocus:null;
    const productionConditionsFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.productionConditionsFocus:null;
    const powerReserveFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.powerReserveFocus:null;
    const standbyFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.standbyFocus:null;
    const autoHeatFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.autoHeatFocus:null;
    const surplusHeatFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.surplusHeatFocus:null;
    const heatStorageFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.heatStorageFocus:null;
    const reactorReserveFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.reactorReserveFocus:null;
    const depotItemFilterFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.depotFilterFocus:null;
    const depotFoodFilterFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.depotFoodFilterFocus:null;
    const depotOreFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.depotOreFocus:null;
    const depotHoldFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.depotHoldFocus:null;
    const depotReserveFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.depotReserveFocus:null;
    const crewShiftFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.crewShiftFocus:null;
    const itemReclamationFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.reclaimFocus:null;
    const itemHoldFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.itemHoldFocus:null;
    const itemMoveFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.itemMoveFocus:null;
    const resourceMoveFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.resourceMoveFocus:null;
    const constructionPlanFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.constructionPlanFocus:null;
    const extractionFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.extractionFocus:null;
    const areaFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.areaFocus:null;
    const onwardFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.onwardFocus:null;
    const debrisFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.debrisFocus:null;
    const gasFeedFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.gasFeedFocus:null;
    const cabinFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.cabinFocus:null;
    const recycleFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.recycleFocus:null;
    const heatBoostFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.heatBoostFocus:null;
    const pestFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.pestFocus:null;
    const lichenFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.lichenFocus:null;
    const bufferFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.crewBufferFocus:null;
    const flightSuitFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.flightSuitFocus:null;
    const priorityAirFocus=nextInspectorKey===inspectorKey?document.activeElement.dataset?.priorityAirFocus:null;
    const assigningBunk = nextInspectorKey === inspectorKey && $('inspector').querySelector('[data-bunk-assignment]')?.open;
    const openItems=nextInspectorKey===inspectorKey?[...$('inspector').querySelectorAll('[data-gas-composition], [data-plumbing-endpoints], [data-breaker-diagnostics], [data-fuse-diagnostics], [data-expedition-roster], .animal-breeding, .animal-transport')].map(d=>d.open):[];
    const openPanels = nextInspectorKey === inspectorKey ? new Map([...$('inspector').querySelectorAll('[data-panel-key]:not([data-suit-release-panel])')].map(d=>[d.dataset.panelKey,d.open])) : new Map();
    $('inspector').innerHTML = inspector(); inspectorView=deckView.capture(); inspectorOwner=state;
    organizeInspector($('inspector'), nextInspectorKey);
    for (const details of $('inspector').querySelectorAll('[data-panel-key]:not([data-suit-release-panel])')) details.open = openPanels.get(details.dataset.panelKey) || false;
    if (!$('right-drawer').inert) fillPestPanel(state, siteId, $('inspector').querySelector('[data-pest-control][open]'));
    [...$('inspector').querySelectorAll('[data-gas-composition], [data-plumbing-endpoints], [data-breaker-diagnostics], [data-fuse-diagnostics], [data-expedition-roster], .animal-breeding, .animal-transport')].forEach((d,i)=>d.open=!!openItems[i]);
    suitReleaseView.restore($('inspector'), nextInspectorKey !== inspectorKey || suitReleaseFocused);
    if(airlockFocus)[...$('inspector').querySelectorAll('[data-airlock-focus]')].find(el=>el.dataset.airlockFocus===airlockFocus)?.focus({preventScroll:true});
    restoreRecruitmentFocus($('inspector'), recruitmentFocus);
    restoreTradeFocus($('inspector'), tradeFocus);
    restoreSupplyRunFocus($('inspector'), supplyFocus);
    restoreSupplyPolicyFocus($('inspector'), policyFocus);
    restoreJobSupplyFocus($('inspector'), jobSupplyFocus);
    restoreProductionLinksFocus($('inspector'), productionLinksFocus);
    restoreProductionConditionsFocus($('inspector'), productionConditionsFocus);
    restoreProductionPowerReserveFocus($('inspector'), powerReserveFocus);
    if (standbyFocus) {
      const target = $('inspector').querySelector(standbyFocus === 'summary' ? '[data-standby-focus="summary"]' :
        standbyFocus === 'daylight' ? '[data-production-standby][open] [data-standby-focus="daylight"]' : '[data-production-standby][open] [data-standby-focus="toggle"]');
      target?.focus({preventScroll:true});
    }
    if (autoHeatFocus) {
      const target = $('inspector').querySelector(autoHeatFocus === 'summary' ? '[data-auto-heat-focus="summary"]' : '[data-production-auto-heat][open] [data-auto-heat-focus="toggle"]');
      target?.focus({preventScroll:true});
    }
    if (surplusHeatFocus) {
      const target = $('inspector').querySelector(surplusHeatFocus === 'summary' ? '[data-surplus-heat-focus="summary"]' : '[data-production-surplus-heat][open] [data-surplus-heat-focus="toggle"]');
      target?.focus({preventScroll:true});
    }
    if (heatStorageFocus) {
      const target = $('inspector').querySelector(heatStorageFocus === 'summary' ? '[data-heat-storage-focus="summary"]' : '[data-production-heat-storage][open] [data-heat-storage-focus="toggle"]');
      target?.focus({preventScroll:true});
    }
    restoreReactorReserveFocus($('inspector'), reactorReserveFocus);
    restoreDepotItemFilterFocus($('inspector'), depotItemFilterFocus);
    restoreDepotFoodFilterFocus($('inspector'), depotFoodFilterFocus);
    if (depotOreFocus) [...$('inspector').querySelectorAll('[data-depot-ore-focus]')].find(el => el.dataset.depotOreFocus === depotOreFocus)?.focus({ preventScroll: true });
    restoreDepotHoldFocus($('inspector'), depotHoldFocus);
    restoreDepotReserveFocus($('inspector'), depotReserveFocus);
    restoreCrewShiftFocus($('inspector'), crewShiftFocus);
    restoreItemReclamationFocus($('inspector'), itemReclamationFocus);
    restoreItemHoldFocus($('inspector'), itemHoldFocus);
    restoreItemMoveFocus($('inspector'), itemMoveFocus);
    restoreResourceMoveFocus($('inspector'), resourceMoveFocus);
    restoreConstructionPlanFocus($('inspector'), constructionPlanFocus);
    restoreExtractionOrderFocus($('inspector'), extractionFocus);
    restoreCrewAreaFocus($('inspector'), areaFocus);
    restoreOnwardFocus($('inspector'), onwardFocus);
    if (debrisFocus) [...$('inspector').querySelectorAll('[data-debris-focus]')].find(el => el.dataset.debrisFocus === debrisFocus)?.focus({ preventScroll: true });
    if (gasFeedFocus) [...$('inspector').querySelectorAll('[data-gas-feed-focus]')].find(el => el.dataset.gasFeedFocus === gasFeedFocus)?.focus({ preventScroll: true });
    if (cabinFocus) [...$('inspector').querySelectorAll('[data-cabin-focus]')].find(el => el.dataset.cabinFocus === cabinFocus)?.focus({ preventScroll: true });
    if (recycleFocus) [...$('inspector').querySelectorAll('[data-recycle-focus]')].find(el => el.dataset.recycleFocus === recycleFocus)?.focus({ preventScroll: true });
    if (heatBoostFocus) [...$('inspector').querySelectorAll('[data-heat-boost-focus]')].find(el => el.dataset.heatBoostFocus === heatBoostFocus)?.focus({ preventScroll: true });
    if (pestFocus) {
      const controls = [...$('inspector').querySelectorAll('[data-pest-focus]')];
      (controls.find(el => el.dataset.pestFocus === pestFocus) || controls[0])?.focus({ preventScroll: true });
    }
    if (lichenFocus) {
      const controls = [...$('inspector').querySelectorAll('[data-lichen-focus]')];
      (controls.find(el => el.dataset.lichenFocus === lichenFocus && !el.disabled) || controls[0])?.focus({ preventScroll: true });
    }
    if (bufferFocus) $('inspector').querySelector('[data-crew-buffer-focus="summary"]')?.focus({ preventScroll: true });
    if (flightSuitFocus) {
      const controls = [...$('inspector').querySelectorAll('[data-flight-suit-focus]')];
      (controls.find(el => el.dataset.flightSuitFocus === flightSuitFocus && !el.disabled) ||
        controls.find(el => el.dataset.flightSuitFocus === 'summary'))?.focus({ preventScroll: true });
    }
    if (priorityAirFocus) $('inspector').querySelector('[data-priority-air-focus]')?.focus({ preventScroll: true });
    restoreFuseFocus($('inspector'), fuseFocus);
    if(atlasFocus)[...$('inspector').querySelectorAll('[data-action=atlas-sector]')].find(el=>el.dataset.entity===atlasFocus)?.focus({preventScroll:true});
    if (assigningBunk) { const details = $('inspector').querySelector('[data-bunk-assignment]'); if (details) details.open = true; }
  }
  if(!inspectorPress){
    if (nextInspectorKey !== inspectorKey) $('right-drawer').scrollTop = 0;
    inspectorKey = nextInspectorKey;
  }
  const actionIds={ 'cultivation-order-configure':'cultivation.configure','cultivation-order-enable':'cultivation.enable','cultivation-order-remove':'cultivation.remove', 'sector-launch':'expedition.surveyed', 'satellite-launch':'satellite.launch', order:'job.order','fuse-toggle':'power.fuse','fuse-direction':'power.fuse','fuse-rating':'power.fuse', 'trade-contact':'trade.contact','trade-order':'trade.order', 'recruit-contact':'population.contact','recruit-accept':'population.respond','recruit-decline':'population.respond', 'crew-shelter-call':'crew.shelter','crew-shelter-cancel':'crew.shelter','production-conditions-apply':'production.conditions','production-links-apply':'production.links','policy-configure':'supply.policy.configure','policy-enable':'supply.policy.enable','policy-remove':'supply.policy.remove','supply-start':'supply.start','supply-cancel':'supply.cancel','freight-load':'freight.load','freight-unload':'freight.unload','freight-unload-all':'freight.unload','return-crew-apply':'expedition.return_crew','resident-toggle':'outpost.residents', 'breaker-toggle':'power.breaker','breaker-direction':'power.breaker','breaker-mode':'power.breaker','breaker-rating':'power.breaker','breaker-reset':'power.breaker.reset', 'plumbing-valve':'plumbing.valve',repairWaterPipe:'job.order',removeWaterPipe:'job.order', 'gas-extractor-toggle':'gas.extractor','gas-extractor-mode':'gas.extractor','gas-valve':'gas.valve','gas-toggle':'gas.device','gas-direction':'gas.device',repairPipe:'job.order',removePipe:'job.order', 'tank-fill':'water.tank','tank-drain':'water.tank', 'reactor-toggle':'reactor.configure','reactor-reset':'reactor.reset','radiator-toggle':'radiator.configure', 'fire-response':'fire.response','fire-suppress':'job.order', 'animal-transport':'husbandry.transport', 'animal-breed':'husbandry.breed', 'pasture-gate':'pasture.gate', 'animal-assign':'husbandry.assign','animal-release':'husbandry.assign','animal-policy':'husbandry.policy','animal-treat':'husbandry.treat','animal-dispatch':'husbandry.dispatch','animal-butcher':'husbandry.butcher','animal-discard':'husbandry.discard', 'possession-policy':'crew.possessions.collect','possession-release':'crew.possessions.release', 'bunk-owner':'housing.assign','room-role':'room.designate','climate-toggle':'climate.configure','depot-filter':'depot.accept','depot-priority':'depot.priority','production-priority':'production.priority',launch:'expedition.launch',recall:'expedition.recall',cell:'power.discharge_cell','bank-cell':'power.discharge_cell','cancel-departure':'expedition.cancel_departure','resume-expedition':'expedition.resume','cargo-policy':'expedition.cargo','auto-service':'maintenance.auto','power-priority':'power.priority','cable-toggle':'power.cable',decode:'signal.resolve',isolate:'signal.resolve',cancel:'job.cancel','life-policy':'crew.routine',labor:'crew.labor',priority:'job.priority',door:'door.mode',machine:'production.enable',gather:'job.order',plant:'job.order',waterPlant:'job.order',extract:'job.order',service:'job.order','repair-structure':'job.order',repairCable:'job.order',removeCable:'job.order',refit:'job.order','unload-shuttle':'job.order' };
  for(const button of $('inspector').querySelectorAll('[data-action]'))if(actionIds[button.dataset.action])button.dataset.simulationAction=actionIds[button.dataset.action];
  if(selected&&!selected.crew&&state.sites[siteId]&&Number.isInteger(selected.x)&&Number.isInteger(selected.y)){const t=at(state.sites[siteId],selected.x,selected.y,selected.z),id=({waterPump:'plumbing.pump',waterIntake:'plumbing.intake',waterOutlet:'plumbing.outlet'})[t?.building];for(const button of $('inspector').querySelectorAll('[data-action="plumbing-toggle"], [data-action="plumbing-direction"], [data-action="plumbing-mode"]'))button.dataset.simulationAction=id;}
  for(const form of $('inspector').querySelectorAll('form:not([data-simulation-action]):not([data-freight-form]):not([data-airlock-form]):not([data-suit-release-form]):not([data-supply-form]):not([data-policy-form]):not([data-production-conditions-form])'))form.dataset.simulationAction=form.hasAttribute('data-depot-limit-form')?'depot.limit':form.hasAttribute('data-gas-extractor-form')?'gas.extractor':form.hasAttribute('data-gas-form')?'gas.device':form.hasAttribute('data-reactor-form')?'reactor.configure':form.hasAttribute('data-recipe-form')?'production.recipe':form.hasAttribute('data-production-form')?'production.order':'climate.configure';
  if (canRefreshList($('crew-list'))) {
    $('crew-list').innerHTML = state.crew.map(c => `<button data-entity="${c.id}" class="crew-row ${selected?.crew === c.id ? 'active' : ''}" data-crew="${c.id}"><img class="crew-portrait" src="${portraitURL(c.color, crewAnatomy(c))}" alt=""><span class="crew-text"><strong>${esc(c.name)}</strong><small>${esc(siteDefinition(state,c.site)?.name || 'In transit')}${c.site==='transit'?'':` · Floor ${c.z??0}`}${outpostSiteIds(state).some(id=>residentIds(state,id).includes(c.id)) ? ' · Resident' : ''} · ${esc(c.activity)} · ${esc(hydrationSummary(c))}</small></span><span class="crew-health">${Math.round(c.health)}%</span></button>`).join('');
  }
  const tasks = [['build', 'Build your first structure'], ['extract', 'Extract frontier materials'], ['salvage', 'Bring satellite components home'], ['advanced', 'Build an advanced solar array'], ['solar', 'Return with solar energy cells']];
  $('objectives').innerHTML = tasks.map(([id, text]) => `<div class="objective ${state.objectives[id] ? 'done' : ''}"><span class="check">${state.objectives[id] ? '✓' : ''}</span>${text}</div>`).join('');
  $('objective-count').textContent = `${tasks.filter(([id]) => state.objectives[id]).length} / 5`;
  $('clock').textContent = `CYCLE ${String(Math.floor(state.tick / 300) + 1).padStart(2, '0')} / ${clock(state.tick % 300)}`;
  $('recent-events').innerHTML = state.log.slice(0, 4).map(e => `<div class="event ${['info', 'good', 'discovery', 'danger'].includes(e.type) ? e.type : ''}"><time>${clock(e.tick)}</time>${esc(e.message)}</div>`).join('');
  chronicleView.render(state);
}
let previousTime = performance.now(), accumulator = 0, lastUI = 0, lastSave = state.tick;
function frame(now) {
  const elapsed = Math.min((now - previousTime) / 1000, .25); previousTime = now;
  if (!document.hidden) accumulator += elapsed * speed;
  let updated = false;
  while (accumulator >= 1) { step(state); accumulator--; updated = true; }
  if (updated || now - lastUI > 500) { refresh(); lastUI = now; }
  if (state.tick - lastSave >= 30) { save(true); lastSave = state.tick; }
  renderer.draw(state, siteId, mode, building, deckView.z); requestAnimationFrame(frame);
}
let lifecycleSave = null, lifecycleState = null, lifecycleTick = null;
function saveLifecycle() {
  // Hidden/pagehide/beforeunload can describe one departure. Share that write;
  // browsers may still terminate before an asynchronous transaction completes.
  if (!lifecycleSave || lifecycleState !== state || lifecycleTick !== state.tick) {
    lifecycleState = state; lifecycleTick = state.tick;
    lifecycleSave = save(true).then(() => flushBrowserColony(saveSession)).catch(() => {});
  }
  return lifecycleSave;
}
document.addEventListener('visibilitychange', () => {
  previousTime = performance.now();
  if (document.hidden) void saveLifecycle();
  else lifecycleSave = null;
});
window.addEventListener('pagehide', () => { void saveLifecycle(); });
window.addEventListener('beforeunload', () => { void saveLifecycle(); });
refresh(); renderer.draw(state, siteId, mode, building, deckView.z); requestAnimationFrame(frame);
if (saveSession.error) { setSpeed(0); $('save').disabled = true; $('save-menu').disabled = true; $('save').title = 'Original save protected. Export it or choose New colony.'; if (saveSession.original !== null) $('export').textContent = 'Export previous save'; toast(saveSession.original !== null ? 'Could not load the saved colony. Your original is preserved. Use the game menu to export it, import a save, or start a new colony.' : 'Could not read the saved colony. Automatic saving is paused. Use the game menu to import a save or start a new colony.', true); }
else if (new URLSearchParams(location.search).has('preview')) setSpeed(0);
else if (fresh) { setSpeed(0); $('first-shift').hidden = false; }
else setSpeed(speed);
