import { roomTiles } from './room-locations.js';
import { tileAt, positionOf, sameCell, cellKey } from './spatial.js';
import { distance as hexDistance } from './geometry.js';
import { crewPathToPosition as crewPathTo } from './navigation.js';
import { advanceCrewRoutePositions as advanceCrewRoute, cancelCrewTraversal } from './crew-traversal.js';
import { releaseTransport } from './animal-transport.js';
import { collectPossession, usePossession } from './possessions.js';
import { roomComfort, experienceComfort } from './comfort.js';
import { livingAllowed } from './rooms.js';
import { thermalSafe } from './thermal.js';
import { immobile } from './mobility.js';
import { roomAt, breathable } from './atmosphere.js';
import { remember, updateMorale } from './crew.js';
import { isResident } from './outposts.js';
import { crewOffShift } from './crew-shifts.js';
import { emitEvent } from './telemetry.js';
export const PASTIMES = { quiet: 'Quiet reflection', games: 'Pattern games', stories: 'Trading stories' };
export const LIFE_POLICIES = { balanced: 'Balanced', work: 'Focus on work', rest: 'Off duty' };
const clamp = (n, low = 0, high = 100) => Math.max(low, Math.min(high, n));
const distance = (a, b) => hexDistance([a.x, a.y], [b.x, b.y]);
export function initializeCrewLife(s) {
  for (const c of s.crew) {
    c.life = { leisure: 80, company: 80, stress: 0, nextBreak: 0, policy: 'balanced', pastime: c.temperament === 'social' ? 'stories' : c.temperament === 'cautious' ? 'quiet' : 'games', losses: [] };
    c.relationships = Object.fromEntries(s.crew.filter(other => other.id !== c.id).map(other => [other.id, { affinity: 0, interactions: 0, lastInteraction: null }]));
  }
}
export function setLifePolicy(s, id, policy) {
  const c = s.crew.find(c => c.id === id);
  if (!c || c.health <= 0 || !(c.site === 'surface' || !!s.sites[c.site] && isResident(s, c.id, c.site)) || !Object.hasOwn(LIFE_POLICIES, policy)) return { ok: false, message: 'Select a living surface crew member or local resident and a valid work routine.' };
  c.life.policy = policy;
  if (policy === 'work' && c.intent?.type === 'leisure') {
    if (c.intent.shiftRest) emitEvent(s, 'crew.shift.rest_finished', { entity: c.id, actor: c.id, site: `site:${c.site}`, reason: 'routine_changed' });
    cancelCrewTraversal(s,c); c.intent = null;
  }
  if (policy === 'rest' && !c.carry) { cancelCrewTraversal(s,c); const j = s.jobs.find(j => j.id === c.job); if (j) { releaseTransport(s,j,'routine_changed'); j.worker = null; } c.job = null; if (c.intent?.type === 'haul') c.intent = null; }
  return { ok: true };
}
export function prepareCrewDowntime(s, c, release) {
  const site = s.sites[c.site], local = c.site === 'surface' || !!s.sites[c.site] && isResident(s, c.id, c.site);
  const returning = s.mission?.phase === 'boarding' && s.mission.returnCrew?.includes(c.id);
  const boarding = returning || s.departure?.stage === 'boarding' && s.departure.crew.includes(c.id);
  const offShift = crewOffShift(s, c), event = { entity: c.id, actor: c.id, site: `site:${c.site}` };
  if (c.intent?.shiftRest && !c.airlockTraversal && !c.rescue && c.life.policy !== 'rest' && (!offShift || boarding || !site)) {
    cancelCrewTraversal(s,c); c.intent = null;
    emitEvent(s, 'crew.shift.rest_finished', { ...event, reason: boarding ? 'boarding' : !site ? 'site_changed' : 'on_duty' });
  }
  if ((!local && !offShift) || !site || returning || c.airlockTraversal || c.health <= 0 || c.medical?.bed || immobile(c) || c.rescue || c.carry || (boarding && c.life.policy !== 'rest')) return;
  if (offShift && ['haul', 'equipTool', 'salvage'].includes(c.intent?.type)) {
    const job = c.job; release(s,c,'shift_ended'); c.intent = null;
    emitEvent(s, 'crew.shift.work_released', { ...event, job, reason: 'uncollected_pickup' });
  }
  if (c.intent) return;
  const life = c.life, policy = offShift ? 'rest' : life.policy, j = s.jobs.find(j => j.id === c.job);
  const voluntaryBreaks = s.crew.filter(other => other.site === c.site && other.intent?.type === 'leisure' && !other.intent.shiftRest && other.life.policy === 'balanced').length;
  if (policy === 'balanced' && (voluntaryBreaks >= 2 || life.nextBreak > s.tick || !site.rooms.some(breathable))) return;
  const needs = life.leisure < 25 || life.company < 25 || life.stress >= 80;
  if (policy === 'work' || (policy !== 'rest' && !needs) || (policy !== 'rest' && j?.priority === 5 && life.stress < 95)) return;
  release(s, c); c.intent = { type: 'leisure', target: null, started: s.tick, rested: 0 };
  if (offShift && life.policy !== 'rest') {
    c.intent.shiftRest = true;
    if (j) emitEvent(s, 'crew.shift.work_released', { ...event, job: j.id, reason: 'shift_ended' });
    emitEvent(s, 'crew.shift.rest_started', { ...event, shift: c.workShift });
  }
}
export function prepareDowntime(s, release) {
  for (const c of s.crew) prepareCrewDowntime(s, c, release);
}
const commonsNear = (site, t) => site.tiles.some(other => other.building === 'commons' && other.hp > 0 && distance(t, other) <= 1 && roomAt(site,t.x,t.y,t.z) === roomAt(site,other.x,other.y,other.z));
export function leisure(s, c, site, pathTo) {
  const intent = c.intent; if (intent?.type !== 'leisure') return false;
  const resting = c.life.policy === 'rest' || crewOffShift(s, c);
  if(collectPossession(s,c,site,pathTo))return true;
  const safe = t => t && livingAllowed(site, t.x, t.y, t.z) && !['wall', 'door'].includes(t.building) && breathable(roomAt(site,t.x,t.y,t.z)) && thermalSafe(roomAt(site,t.x,t.y,t.z));
  const claimed = new Set(s.crew.filter(other => other.id !== c.id && other.site === c.site && other.intent?.type === 'leisure' && other.intent.target).map(other => cellKey(other.intent.target)));
  let target = intent.target && tileAt(site,intent.target);
  if (target && (!safe(target) || claimed.has(cellKey(intent.target)) || crewPathTo(s, site, c, [intent.target]) === null)) { intent.target = null; target = null; }
  if (!target) {
    const candidates = site.rooms.filter(breathable).flatMap(r => roomTiles(site,r)).filter(t => safe(t) && !claimed.has(cellKey(positionOf(t)))).map(t => ({ t, route: crewPathTo(s, site, c, [positionOf(t)]) })).filter(o => o.route !== null);
    const comfort = new Map(site.rooms.map(r=>[r,roomComfort(s,site,r,c).score]));
    const appeal = t => 2*Number(commonsNear(site,t)) + (comfort.get(roomAt(site,t.x,t.y,t.z)) || 0);
    candidates.sort((a, b) => appeal(b.t) - appeal(a.t) || a.route.length - b.route.length || a.t.y - b.t.y || a.t.x - b.t.x);
    target = candidates[0]?.t;
    if (!target) { c.activity = 'No reachable safe place for downtime'; if (!resting) { c.intent = null; return false; } return true; }
    intent.target = positionOf(target);
  }
  const route = crewPathTo(s, site, c, [intent.target]);
  if (route.length) { advanceCrewRoute(s, c, site, [route.at(-1)]); c.activity = 'Going to a safe place for downtime'; return true; }
  const furnished = commonsNear(site, target);
  experienceComfort(s,c,site); usePossession(s,c);
  c.life.leisure = clamp(c.life.leisure + (furnished ? .7 : c.life.pastime === 'quiet' ? .45 : .2));
  c.life.stress = clamp(c.life.stress - (furnished ? .4 : .2)); intent.rested++;
  c.activity = `${PASTIMES[c.life.pastime]}${furnished ? ' at the common table' : ' during a quiet break'}`;
  if (!resting && intent.rested >= 30 && c.life.leisure >= 75 && c.life.stress <= 30) {
    c.intent = null; c.life.nextBreak = s.tick + 120; remember(s, c, 'downtime', 'Had time for something I enjoy.', furnished ? 7 : 3);
  }
  return true;
}
function socialReady(site, c) {
  if (c.health <= 0 || c.job || c.carry || !breathable(roomAt(site,c.x,c.y,c.z))) return false;
  return !c.intent || (c.intent.type === 'meal' && c.intent.servings > 0) || (c.intent.type === 'leisure' && sameCell(c.intent.target,positionOf(c)));
}
export function socialize(s) {
  if (s.tick % 30) return;
  const matched = new Set();
  for (const c of s.crew) {
    const site = s.sites[c.site]; if (!site || matched.has(c.id) || !socialReady(site, c)) continue;
    const options = s.crew.filter(other => other.id !== c.id && other.site === c.site && !matched.has(other.id) && distance(c, other) <= 2 && roomAt(site,c.x,c.y,c.z) === roomAt(site,other.x,other.y,other.z) && socialReady(site, other));
    options.sort((a, b) => (c.relationships[a.id].lastInteraction ?? -1) - (c.relationships[b.id].lastInteraction ?? -1) || c.relationships[b.id].affinity - c.relationships[a.id].affinity || a.id.localeCompare(b.id));
    const other = options[0]; if (!other) continue;
    matched.add(c.id); matched.add(other.id);
    const tense = c.life.stress > 65 && other.life.stress > 65 && c.temperament !== other.temperament;
    for (const [person, companion] of [[c, other], [other, c]]) {
      const bond = person.relationships[companion.id], supportive = !tense && bond.affinity >= 20 && person.life.stress > 30;
      bond.affinity = clamp(bond.affinity + (tense ? -2 : commonsNear(site, person) ? 3 : 2), -100, 100); bond.interactions++; bond.lastInteraction = s.tick;
      person.life.company = clamp(person.life.company + (tense ? 2 : person.temperament === 'social' ? 8 : 5));
      person.life.stress = clamp(person.life.stress + (tense ? 2 : supportive ? -6 : -1));
      remember(s, person, `${tense ? 'argument' : supportive ? 'support' : 'company'}-${companion.id}`, `${tense ? 'Argued with' : supportive ? 'Was reassured by' : 'Spent time with'} ${companion.name}.`, tense ? -6 : supportive ? 8 : 3);
    }
  }
}
export function updateCrewLife(s) {
  for (const c of s.crew) {
    if (c.health <= 0 || c.site === 'transit') continue;
    const life = c.life, safe = breathable(roomAt(s.sites[c.site],c.x,c.y,c.z)) && thermalSafe(roomAt(s.sites[c.site],c.x,c.y,c.z));
    life.leisure = clamp(life.leisure - (c.job || c.carry ? .035 : .01));
    life.company = clamp(life.company - (c.temperament === 'social' ? .03 : .015));
    const strain = (safe ? 0 : .14) + (c.hunger < 35 ? .1 : 0) + (c.energy < 25 ? .06 : 0) + (c.job ? .015 : 0) + (life.leisure < 25 || life.company < 25 ? .04 : 0);
    life.stress = clamp(life.stress + strain - (safe && !c.job && !c.carry ? .06 : 0));
    for (const lost of s.crew.filter(other => other.id !== c.id && other.health <= 0)) if (!life.losses.some(loss => loss.id === lost.id)) {
      const affinity = c.relationships[lost.id].affinity;
      life.losses.push({ id: lost.id, tick: s.tick, strength: 4 + Math.max(0, affinity) * .17 });
      remember(s, c, `loss-${lost.id}`, `Heard that ${lost.name} died.`, -6 - Math.max(0, affinity) * .08);
    }
  }
  socialize(s);
  for (const c of s.crew) if (c.health > 0) updateMorale(s, c);
}
export function validateCrewLife(s) {
  const percent = n => Number.isFinite(n) && n >= 0 && n <= 100, time = n => Number.isSafeInteger(n) && n >= 0 && n <= s.tick;
  const seats = new Set();
  for (const c of s.crew) {
    const life = c.life, peers = s.crew.filter(other => other.id !== c.id).map(other => other.id);
    if (!life || ![life.leisure, life.company, life.stress].every(percent) || !Number.isSafeInteger(life.nextBreak) || life.nextBreak < 0 || life.nextBreak > s.tick + 120 || !Object.hasOwn(LIFE_POLICIES, life.policy) || !Object.hasOwn(PASTIMES, life.pastime) || !Array.isArray(life.losses) || life.losses.length > peers.length || new Set(life.losses.map(l => l.id)).size !== life.losses.length || life.losses.some(l => !peers.includes(l.id) || s.crew.find(p => p.id === l.id).health > 0 || !time(l.tick) || !Number.isFinite(l.strength) || l.strength < 4 || l.strength > 21)) throw new Error('Invalid personal needs or loss history.');
    if (!c.relationships || Object.keys(c.relationships).length !== peers.length || peers.some(id => { const b = c.relationships[id]; return !b || !Number.isFinite(b.affinity) || Math.abs(b.affinity) > 100 || !Number.isSafeInteger(b.interactions) || b.interactions < 0 || (b.lastInteraction !== null && !time(b.lastInteraction)); })) throw new Error('Invalid crew relationships.');
    if (c.intent?.type === 'leisure') {
      if (!time(c.intent.started) || !Number.isSafeInteger(c.intent.rested) || c.intent.rested < 0 || c.intent.rested > s.tick - c.intent.started + 1 || c.carry) throw new Error('Invalid downtime activity.');
      if (c.intent.target) { const seat = `${c.site}/${cellKey(c.intent.target)}`; if (seats.has(seat)) throw new Error('Downtime place claimed twice.'); seats.add(seat); }
    }
  }
}
