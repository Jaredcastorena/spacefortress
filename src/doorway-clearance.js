import { airlockControlOwner, airlockDoorPermit } from './airlock-access.js';
import { breathable, moveCrew, roomAt } from './atmosphere.js';
import { workReadiness } from './crew.js';
import { shelterActiveHere } from './crew-areas.js';
import { crewTrafficIndex, crewTrafficStatus } from './crew-traffic.js';
import { passablePosition } from './navigation.js';
import { livingAllowed } from './rooms.js';
import { horizontalNeighbors, positionOf, sameCell, tileAt, tileEntityId } from './spatial.js';
import { suitedTemperatureSafe, temperatureAt, thermalSafe } from './thermal.js';
import { emitEvent } from './telemetry.js';

// Only consider a single physical step. Never choose a second door, a
// stair transition or an unsafe room just because it is on a shorter path.
export function idleDoorwayExit(s, site, c) {
  if (c.site !== site.id) return null;
  const from = positionOf(c), door = tileAt(site, from);
  if (door?.building !== 'door' || door.doorMode !== 'quick' || !(door.hp > 0) ||
      door.fire || airlockControlOwner(site, door) || c.airlockTraversal || c.delivery ||
      !workReadiness(c, s).available || shelterActiveHere(s, c) ||
      s.crew.some(helper => helper.rescue?.carrying && helper.rescue.patient === c.id)) return null;

  const traffic = crewTrafficIndex(s, site.id);
  const occupied = target => {
    const here = actor => actor.health > 0 && (actor.site ?? 'surface') === site.id &&
      sameCell(positionOf(actor), target);
    return s.crew.some(here) || s.creatures.some(here);
  };
  const choices = [];
  for (const target of horizontalNeighbors(from)) {
    const tile = tileAt(site, target);
    if (!passablePosition(site, target) || tile.building === 'door' || tile.liquid > 0 ||
        tile.wetShort || occupied(target) || !airlockDoorPermit(site, c, from, target)) continue;
    const { x, y, z } = target;
    const room = roomAt(site, x, y, z);
    if (room) {
      if (!breathable(room) || !thermalSafe(room) || !livingAllowed(site, x, y, z)) continue;
    } else if (!suitedTemperatureSafe(temperatureAt(site, x, y, z))) continue;
    choices.push({ target, room, cost: crewTrafficStatus(s, site.id, target, traffic).cost });
  }
  // Stay inside if possible. Equal traffic costs retain canonical hex order.
  choices.sort((a, b) => Number(!!b.room) - Number(!!a.room) || a.cost - b.cost);
  const best = choices[0];
  return best ? { target: best.target, reason: best.room ? 'habitat' : 'exterior' } : null;
}

export function stepAsideFromDoor(s, site, c) {
  const exit = idleDoorwayExit(s, site, c);
  if (!exit) return false;
  const from = tileEntityId(site.id, c.x, c.y, c.z);
  if (!moveCrew(c, site, exit.target)) return false;
  c.activity = 'Stepped clear of pressure door';
  // The normal end-of-tick threshold check still counts every occupant.
  emitEvent(s, 'door.threshold.stepped_aside', {
    entity: from, actor: c.id, site: 'site:' + site.id, from,
    to: tileEntityId(site.id, c.x, c.y, c.z), reason: exit.reason, tick: s.tick,
  });
  return true;
}
