import { createGame, at } from '../../src/simulation.js';
import { initializeStorage } from '../../src/inventory.js';
import { updateRooms, fillRoom } from '../../src/atmosphere.js';
import { initializeElectrical, refreshPower } from '../../src/power.js';
import { roomHeatCapacity } from '../../src/gas-thermal.js';
import { outpostReadiness } from '../../src/outpost-readiness.js';

export function setTemperature(site,room,celsius) {
  const heat=(celsius+273.15)*roomHeatCapacity(room),delta=heat-room.heat;
  site.thermal[delta>=0?'heating':'cooling']+=Math.abs(delta);room.heat=heat;
}

// Synthetic conditions isolate the inspector. This is not a supplied ordinary
// gameplay journey: the journey suite owns construction/pressurization/warm-up.
export function habitat(template = 'wreck') {
  const s = createGame(), site = template === 'wreck' ? s.sites.wreck : Object.values(s.sites).find(site => s.region.sites[site.id].template === template);
  for (const t of site.tiles) {
    t.terrain = 'deck'; t.building = null; t.hp = 100; t.drop = null; t.cable = null;
    delete t.stock; delete t.storage; delete t.machine; delete t.imports; delete t.deposit;
  }
  for (let y = 6; y <= 10; y++) for (let x = 6; x <= 10; x++) {
    const t = at(site, x, y); t.terrain = 'floor';
    if ([6, 10].includes(x) || [6, 10].includes(y)) t.building = 'wall';
  }
  const door = at(site, 8, 10); Object.assign(door, { building: 'door', doorMode: 'auto', doorUntil: 0 });
  const device = (x, y, building) => {
    const t = at(site, x, y); t.building = building; t.hp = 100; initializeStorage(t); initializeElectrical(t); return t;
  };
  const dock = at(site, 4, 11); Object.assign(dock, { building: 'dock', imports: {} });
  const depot = device(7, 7, 'stockpile'); depot.stock = { food: 8, air: 20, water: 4 };
  const beds = [device(8, 7, 'bunk'), device(9, 7, 'bunk')];
  const scrubber = device(7, 8, 'scrubber'), climate = device(8, 8, 'climate');
  const solar = [device(7, 11, 'solar'), device(8, 11, 'solar')];
  for (let y = 7; y <= 11; y++) for (let x = 7; x <= 8; x++) at(site, x, y).cable = { hp: 100, enabled: true };
  updateRooms(site);
  const room = site.rooms.find(r => r.cells.includes('7,7'));
  const before=room.heat;fillRoom(room);const delta=room.heat-before;
  site.thermal[delta>=0?'gasLoaded':'gasVented']+=Math.abs(delta);setTemperature(site,room,20);
  refreshPower(s, site);
  const crew = s.crew.slice(0, 2);
  crew.forEach((c, i) => Object.assign(c, { site: site.id, x: 4 + i, y: 11, job: null, carry: null, delivery: null, intent: null }));
  const ids = crew.map(c => c.id);
  return { s, site, room, dock, depot, beds, scrubber, climate, solar, crew, ids, device };
}
export const inspect = f => outpostReadiness(f.s, f.site.id, f.ids);
export const codes = result => result.blockers.map(b => b.code);
