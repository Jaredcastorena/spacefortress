// A short, explicit release gate and a separate exhaustive regression run.
// Use real file paths so Node 20 and newer discover the same tests.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const all = readdirSync(new URL('../tests/', import.meta.url))
  .filter(name => name.endsWith('.test.js')).sort();
const quick = [
  // Load the previous public save, round-trip the new scenario and inspect the interface.
  'resource-relocation-save', 'browser-storage', 'browser-storage-ui', 'relay-supply',
  'ui-142-catalog', 'hex-view', 'hex-geometry', 'hex-movement', 'navigation-decks',
  // Atmosphere, water, the laboratory and paid power.
  'elements', 'atmosphere-status', 'hex-airlock', 'gas-thermal', 'gas-work', 'gas-heat-airlocks',
  'water-phase', 'water-thermal', 'water-recovery-core', 'power-routing', 'power-topology',
  'power-work', 'night-power', 'daylight-work', 'auto-heat', 'auto-heat-save', 'auto-heat-panels',
  // Crew, resources, construction and physical custody.
  'crew-physiology-core', 'crew-physiology-save', 'crew-physiology-telemetry', 'crew-traffic-routing', 'crew-buffer',
  'hydration-core', 'food-variety', 'cultivation-orders-core', 'mineral-laws', 'ore-lots',
  'extraction-stock-core', 'ice-cargo-inventory', 'ice-extraction-heat', 'air-cargo-inventory',
  'construction-plans-core', 'construction-imports-core', 'depot-supply', 'workshop-water-core',
  // Remote operations, travel, shared actions and observation replay.
  'planetary-daylight-core', 'planetary-atlas', 'region', 'cabin', 'supply-policy-core',
  'supply-policy-telemetry', 'supply-run-telemetry', 'service-reserve', 'service-reserve-save',
  'expedition-selection-conservation', 'chronicle-telemetry'
].map(name => name + '.test.js');

const { values } = parseArgs({ options: {
  full: { type: 'boolean' }, list: { type: 'boolean' }, shard: { type: 'string', default: '1/1' }
} });
const suite = values.full ? all : quick;
if (new Set(suite).size !== suite.length) throw new Error('Duplicate test file in suite');
for (const file of suite) if (!all.includes(file)) throw new Error('Missing test file: ' + file);
const [part, total] = values.shard.split('/').map(Number);
if (!/^[1-9]\d*\/[1-9]\d*$/.test(values.shard) || part > total || total > suite.length)
  throw new Error('Expected --shard=i/n with 1 <= i <= n <= number of files');
const files = suite.filter((_, i) => i % total === part - 1).map(file => 'tests/' + file);
if (!files.length) throw new Error('No test files selected');
if (values.list) {
  console.log(files.join('\n'));
} else {
  console.error(`${values.full ? 'Full' : 'Quick'} checks, shard ${values.shard}, ${files.length} of ${all.length} files`);
  const workers = Math.min(6, availableParallelism());
  const result = spawnSync(process.execPath, ['--test', '--test-concurrency=' + workers, ...files],
    { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
