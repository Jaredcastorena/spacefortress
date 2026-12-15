import { currentOutpost } from './current-outpost.js';
import { at } from '../../src/simulation.js';
import { initializeElectrical, refreshPower } from '../../src/power.js';
import { spill, syncResources } from '../../src/inventory.js';

// Synthetic supplied mission boundary, not a paid expedition or cell-harvest
// journey. The empty prebuilt bank and one initially supplied physical cell
// define the input; no supplies or charge are added after an order starts.
export function remotePowerFixture(options) {
  const s = currentOutpost('working-pile',options), site = s.sites.wreck;
  const bank = at(site, 5, 10), pile = at(site, 8, 10);
  bank.building = 'battery'; bank.hp = 100;
  initializeElectrical(bank); refreshPower(s, site);
  spill(pile, { cells: 1 }); syncResources(s);
  const c = s.crew.find(c => c.id === 'crew-4');
  return { s, site, bank, pile, c };
}
