// Visiting crews can pause ordinary work to weather a debris pass. Cover
// never changes the hazard, reservations, cargo ownership or shuttle clock.
import { roomAt } from './atmosphere.js';
import { advanceCrewRoutePositions } from './crew-traversal.js';
import { returnCrewIds } from './expedition.js';
import { impaired, immobile } from './mobility.js';
import { planCrewRoutePositions } from './navigation.js';
import { shuttlePresence } from './outposts.js';
import { siteDefinition, siteKind } from './region.js';
import { positionOf, sameCell, tileAt, tileEntityId } from './spatial.js';
import { emitEvent } from './telemetry.js';

export function debrisHazard(s, site) {
  return siteDefinition(s, site.id)?.debris ?? { period: 65, damage: 4 };
}

// This is physical impact protection. Air, temperature, fire and access
// are still governed independently, even while standing in a sealed room.
export function debrisProtection(site, presence, c) {
  if (presence.usable && sameCell(positionOf(c), positionOf(presence.terminal))) return 'dock';
  const room = roomAt(site, c.x, c.y, c.z);
  return tileAt(site, positionOf(c))?.terrain === 'floor' && room?.sealed && room.leakArea <= 1e-8 ? 'room' : null;
}

export function setDebrisCover(s, enabled) {
  if (typeof enabled !== 'boolean') return { ok: false, message: 'Choose whether visiting crews should take cover.' };
  const previous = s.debrisCover === true;
  if (enabled === previous) return { ok: true };
  if (enabled) s.debrisCover = true;
  else delete s.debrisCover;
  emitEvent(s, 'expedition.debris_cover.changed', { entity: 'colony', previous, enabled });
  return { ok: true };
}

function visitor(s, site, c) {
  return s.mission?.phase === 'working' && s.mission.site === site.id &&
    c.site === site.id && c.health > 0 && returnCrewIds(s).includes(c.id) &&
    !s.outposts?.[site.id]?.residents.includes(c.id);
}

function approach(s, site, presence, c) {
  const cover = debrisProtection(site, presence, c);
  const dock = presence.usable ? { x: presence.terminal.x, y: presence.terminal.y, z: 0 } : null;
  // Budget the real stair/airlock route and slower walking. No reservation:
  // queueing, a fire or a newly blocked door can still delay the traveler.
  const route = dock && !immobile(c) && !tileAt(site, dock)?.fire
    ? planCrewRoutePositions(s, site, c, [dock]) : null;
  const ticks = route ? route.cost * (impaired(c) ? 2 : 1) : null;
  return { cover, dock, ticks, steps: route?.path.length ?? null };
}

export function debrisCoverStatus(s, siteId) {
  if (typeof siteId !== 'string' || !Object.hasOwn(s.sites, siteId)) return null;
  const site = s.sites[siteId];
  if (siteKind(site) !== 'wreck') return null;
  const { period } = debrisHazard(s, site), ticksUntil = period - s.tick % period;
  const presence = shuttlePresence(s, siteId);
  const crew = s.crew.filter(c => visitor(s, site, c)).map(c => {
    const { cover, ticks, steps } = approach(s, site, presence, c);
    return { id: c.id, name: c.name, protected: !!cover, atDock: cover === 'dock',
      routeSteps: steps, coverIn: ticks === null ? null : Math.max(1, ticksUntil - ticks) };
  });
  return { enabled: s.debrisCover === true, site: siteId, period,
    nextPass: s.tick + ticksUntil, ticksUntil, crew };
}

// Crew act after the clock advances, before this tick's impact. Leave one
// walking turn in hand so a worker taking one last step away can get back.
export function dueDebrisCover(s, site, c) {
  if (s.debrisCover !== true || siteKind(site) !== 'wreck' || !visitor(s, site, c) ||
      c.airlockTraversal || c.rescue || c.medical?.bed || immobile(c)) return null;
  const { period } = debrisHazard(s, site);
  const remaining = (period - s.tick % period) % period;
  const plan = approach(s, site, shuttlePresence(s, site.id), c);
  if (plan.ticks === null && !plan.cover || remaining > (plan.ticks ?? 0)) return null;
  return { ...plan, pass: s.tick + remaining };
}

export function takeDebrisCover(s, site, c, plan) {
  const from = tileEntityId(site.id, c.x, c.y, c.z);
  const step = plan.cover ? null : advanceCrewRoutePositions(s, c, site, [plan.dock]);
  const to = tileEntityId(site.id, c.x, c.y, c.z);
  const status = plan.cover ? 'holding' : step.status;
  c.activity = plan.cover ? 'Taking cover from debris' :
    status === 'blocked' ? 'Route to debris cover blocked' : 'Heading to the dock for debris cover';
  emitEvent(s, 'wreck.debris.cover', { entity: c.id, site: 'site:' + site.id,
    pass: plan.pass, from, to, status, reason: step?.reason ?? null,
    target: plan.cover ?? 'dock', job: c.job });
}
