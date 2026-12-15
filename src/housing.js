import { tileAt, sameCell, cellKey } from './spatial.js';
import { validCrewPosition } from './crew-locations.js';
import { crewPathToPosition as crewPathTo } from './navigation.js';
import { roomAt, breathable } from './atmosphere.js';
import { thermalSafe } from './thermal.js';
import { livingAllowed, roomBenefit } from './rooms.js';
import { remember } from './crew.js';
import { emitEvent, tileEntityId } from './telemetry.js';

const same = sameCell;
export const bunkSite = c => c.housing?.bunkSite ?? 'surface';
export const assignedBunk = c => c.housing?.bunk ? { site: bunkSite(c), ...c.housing.bunk } : null;
function changeAssignment(s, c, siteId, position, reason) {
  const previous = assignedBunk(c);
  c.housing.bunk = position ? { ...position } : null;
  if (position && siteId !== 'surface') c.housing.bunkSite = siteId;
  else delete c.housing.bunkSite;
  const next = assignedBunk(c);
  emitEvent(s, 'housing.assignment.changed', { entity: c.id, previous, next, reason,
    bunk: next ? tileEntityId(next.site, next.x, next.y, next.z) : null });
}

export function initializeHousing(s) { for (const c of s.crew) c.housing ??= { bunk: null }; }
export function bunkOwner(s, siteId, x, y, z = 0) {
  return s.crew.find(c => c.health > 0 && bunkSite(c) === siteId && same(c.housing?.bunk, {x,y,z}));
}
export const ownsBunk = (c, siteId, x, y, z = 0) => bunkSite(c) === siteId && same(c.housing?.bunk, {x,y,z});
export function bunkAccessible(s, c, site, x, y, z = 0) {
  const owner = bunkOwner(s, site.id, x, y, z);
  return !owner || owner.id === c.id;
}
export function housingObstruction(s, c, pathTo = null) {
  const home = c.housing.bunk;
  if (!home) return 'Uses communal bunks';
  const site = s.sites[bunkSite(c)], t = tileAt(site,home);
  if (t?.building !== 'bunk') return 'Assigned bunk no longer exists';
  if (!t.hp) return 'Assigned bunk needs repair';
  if (!livingAllowed(site, home.x, home.y, home.z)) return 'Assigned bunk is in waste storage';
  const room = roomAt(site,home.x,home.y,home.z);
  if (!breathable(room) || !thermalSafe(room)) return 'Assigned bunk needs safe air and temperature';
  if (c.site !== site.id) return 'Home reserved while away';
  if (pathTo && crewPathTo(s, site, c, [home]) === null) return 'Assigned bunk is unreachable';
  return null;
}
function releaseUnauthorizedSleep(s) {
  for (const c of s.crew) if (s.sites[c.site] && c.intent?.type === 'rest' && c.intent.target && !bunkAccessible(s,c,s.sites[c.site],c.intent.target.x,c.intent.target.y,c.intent.target.z)) c.intent.target = null;
}
export function setBunkOwner(s, siteId, x, y, crewId,z=0) {
  const site = s.sites[siteId], t = tileAt(site,{x,y,z}), next = crewId === null ? null : s.crew.find(c=>c.id===crewId&&c.health>0);
  if (!Object.hasOwn(s.sites, siteId) || !validCrewPosition(site, {x,y,z}) || t?.building !== 'bunk' || (crewId !== null && !next)) return {ok:false,message:'Choose an existing bunk and a living crew member, or communal use.'};
  const previous = bunkOwner(s,siteId,x,y,z);
  if (previous === next || (!previous && !next)) return {ok:true};
  if (previous) { changeAssignment(s, previous, null, null, crewId === null ? 'communal' : 'reassigned'); remember(s,previous,'housing-reassigned','My assigned bunk was reassigned to someone else or made communal.',-5); }
  if (next) { changeAssignment(s, next, siteId, {x,y,z}, 'assigned'); if(next.intent?.type==='rest')next.intent.target=null; }
  releaseUnauthorizedSleep(s);return {ok:true};
}
export function reconcileHousing(s) {
  for (const c of s.crew) if (c.housing.bunk) {
    if (c.health <= 0 || tileAt(s.sites[bunkSite(c)],c.housing.bunk)?.building !== 'bunk') {
      changeAssignment(s, c, null, null, c.health <= 0 ? 'death' : 'removed');
      if(c.health>0)remember(s,c,'housing-lost','My assigned bunk is gone. I need somewhere new to sleep.',-6);
    }
  }
  releaseUnauthorizedSleep(s);
}
export function rememberHousingSleep(s,c,site) {
  if (!ownsBunk(c,site.id,c.x,c.y,c.z)) return;
  const settled = roomBenefit(s,site,c,'quarters');
  remember(s,c,'personal-bunk',settled ? 'Settled into my own bunk in comfortable living quarters.' : 'Rested in a bunk that is my own.',settled ? 8 : 4);
}
export function validateHousing(s) {
  validateHousingSiteFields(s, false);
  const owners = new Set();
  for(const c of s.crew){
    if(!c.housing || !Object.hasOwn(c.housing,'bunk'))throw new Error('Missing housing assignment.');
    const home=c.housing.bunk, siteId=bunkSite(c);
    if (Object.hasOwn(c.housing, 'bunkSite') && (home === null || typeof siteId !== 'string' || siteId === 'surface' || !Object.hasOwn(s.sites, siteId))) throw new Error('Invalid bunk site.');
    if(home===null)continue;
    const ownerKey = `${siteId}:${cellKey(home)}`;
    if(!validCrewPosition(s.sites[siteId],home)||c.health<=0||tileAt(s.sites[siteId],home).building!=='bunk'||owners.has(ownerKey))throw new Error('Invalid bunk ownership.');
    owners.add(ownerKey);
  }
  for(const c of s.crew)if(s.sites[c.site]&&c.intent?.type==='rest'&&c.intent.target&&!bunkAccessible(s,c,s.sites[c.site],c.intent.target.x,c.intent.target.y,c.intent.target.z))throw new Error('Sleeping reservation violates bunk ownership.');
}

// Site qualification is new in save117. Older assignments remain surface-only;
// reject new fields before migration rather than silently adopting their meaning.
export function gateOriginalHousing(s, version) {
  if (!Number.isSafeInteger(version) || version < 40) throw new Error('Invalid housing save version.');
  if (version < 117) validateHousingSiteFields(s, true);
}
function validateHousingSiteFields(s, legacy) {
  const owners = new Set(s.crew.map(c => c.housing)), seen = new WeakSet(), prototypes = new WeakSet(), pending = [s];
  const reserved = key => String(typeof key === 'symbol' ? key.description : key).replace(/[^a-z]/gi, '').toLowerCase() === 'bunksite';
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    for (let proto = Object.getPrototypeOf(value); proto && !prototypes.has(proto); proto = Object.getPrototypeOf(proto)) {
      prototypes.add(proto);
      if (Reflect.ownKeys(proto).some(reserved)) throw new Error('Invalid inherited bunk site.');
    }
    for (const key of Reflect.ownKeys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (reserved(key) && (legacy || key !== 'bunkSite' || !owners.has(value) || !d.enumerable || !Object.hasOwn(d, 'value'))) throw new Error('Invalid bunk site field.');
      if (Object.hasOwn(d, 'value') && d.value && typeof d.value === 'object') pending.push(d.value);
    }
  }
}
