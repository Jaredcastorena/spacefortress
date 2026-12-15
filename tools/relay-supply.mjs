#!/usr/bin/env node
// Build the opening save entirely through the same orders available to a player.
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createGame, serialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';

export function relayOrders() {
  const tile = (x, y) => ({ site: 'surface', x, y, z: 0 });
  return [
    { id: 'door.mode', args: { ...tile(10, 12), mode: 'quick' } },
    { id: 'logistics.assistance', args: { enabled: true, scope: 'shuttle' } },
    { id: 'job.order', args: { ...tile(12, 8), kind: 'build', building: 'battery' } },
    { id: 'life_support.meter_air', args: { ...tile(7, 7), enabled: true } },
    ...[tile(7, 9), tile(13, 10)].flatMap(target =>
      ['production.daylight', 'production.standby'].map(id => ({
        id, args: { ...target, enabled: true }
      }))
    ),
    {
      id: 'supply.policy.configure',
      args: {
        site: 'wreck', crewIds: ['crew-2', 'crew-4'],
        targets: { air: 25, food: 2, water: 2, components: 1 },
        homeReserve: { air: 30, food: 8, fuel: 4 },
        interval: 60, enabled: true, prepareNext: true, protectServiceReserve: true
      }
    }
  ];
}

export function createRelayColony() {
  const state = createGame(74219, { regionSchema: 2 });
  for (const { id, args } of relayOrders()) {
    const result = executeAction(state, id, args, 'player');
    if (!result.ok) throw new Error(`Relay setup failed at ${id}: ${result.message}`);
  }
  return state;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [filename, ...extra] = process.argv.slice(2);
    if (!filename || extra.length) throw new Error('Usage: node tools/relay-supply.mjs <new-save.json>');
    await writeFile(filename, serialize(createRelayColony()), { flag: 'wx' });
    console.log(`Wrote Relay K-07 at tick 0 to ${filename}`);
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'File already exists. Choose a new save name.' : error.message);
    process.exitCode = 1;
  }
}
