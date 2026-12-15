import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/data.js';
import { executeAction } from '../src/controls.js';
import { createGame, deserialize, serialize } from '../src/simulation.js';
import { validateOriginalJobSupplyAssistance, validateJobSupplyAssistance } from '../src/job-supply-persistence.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
function act(s, id, args) {
  const result = executeAction(s, id, args, 'player');
  assert.ok(result.ok, result.message);
}
function roundTrip(s) {
  const bytes = serialize(s), copy = deserialize(bytes);
  assert.ok(serialize(copy) === bytes, 'all saved bytes survive reload');
  return copy;
}

test('debris cover persists only when enabled and leaves shuttle assistance intact', () => {
  const s = fresh();
  assert.ok(!Object.hasOwn(roundTrip(s), 'debrisCover'));
  act(s, 'logistics.assistance', { enabled: true, scope: 'shuttle' });
  act(s, 'expedition.debris_cover', { enabled: true });
  const enabled = roundTrip(s);
  assert.equal(enabled.debrisCover, true);
  act(enabled, 'expedition.debris_cover', { enabled: false });
  const disabled = roundTrip(enabled);
  assert.ok(!Object.hasOwn(disabled, 'debrisCover'));
  assert.equal(disabled.jobSupplyAssistance, true);
  assert.equal(disabled.jobSupplyScope, 'shuttle');
});

test('schema 148 migrates with debris cover absent and cannot opt in through a legacy field', () => {
  const current = fresh();
  const legacy = { ...current, version: 148 };
  const migrated = deserialize(serialize(legacy));
  assert.ok(!Object.hasOwn(migrated, 'debrisCover'));
  assert.ok(serialize(migrated) === serialize(current), 'only the version changes');
  const forged = serialize({ ...legacy, debrisCover: true });
  assert.throws(() => deserialize(forged), /debris cover/i);
  assert.throws(() => deserialize(forged.replace('"debrisCover"', '"debris\\u0043over"')), /debris cover/i);
  for (let version = 40; version < 149; version++) {
    const s = { version };
    validateOriginalJobSupplyAssistance(s);
    assert.ok(!Object.hasOwn(s, 'debrisCover'));
    s.debrisCover = true;
    assert.throws(() => validateJobSupplyAssistance(s), /debris cover/i);
    s.version = VERSION;
    assert.throws(() => validateOriginalJobSupplyAssistance(s, version), /debris cover/i);
  }
});

test('only the canonical true flag on the colony can request debris cover', () => {
  for (const value of [undefined, false, null, 0, 1, 'true', [], {}, new Boolean(true)]) {
    assert.throws(() => validateJobSupplyAssistance({ version: VERSION, debrisCover: value }), /debris cover/i);
  }
  const s = fresh();
  for (const extra of [{ debrisCover: false }, { debris_cover: true }, { debrisCoverBackup: true }, { other: [{ debrisCover: true }] }]) {
    assert.throws(() => deserialize(serialize({ ...s, ...extra })), /debris cover/i);
  }
});

test('debris cover rejects shared, inherited, hidden and accessor fields without reading getters', () => {
  let reads = 0;
  const getter = { enumerable: true, get() { reads++; return true; } };
  for (const change of [
    s => { s.debrisCover = true; s.nested = { back: s }; },
    s => Object.defineProperty(s, 'debrisCover', { value: true }),
    s => Object.defineProperty(s, 'debrisCover', getter),
    s => { s.extra = Object.create({ debrisCover: true }); },
    s => { s.extra = Object.create(Object.defineProperty({}, 'debrisCover', getter)); },
    s => { s.extra = { [Symbol('DEBRIS-COVER')]: true }; },
    s => Object.defineProperty(s, 'hidden', { value: { debrisCover: true } }),
  ]) {
    const s = { version: VERSION };
    change(s);
    assert.throws(() => validateJobSupplyAssistance(s), /debris cover/i);
    assert.throws(() => validateOriginalJobSupplyAssistance(s, 148), /debris cover/i);
  }
  const valid = { version: VERSION, debrisCover: true, text: 'debrisCover' };
  Object.defineProperty(valid, 'unrelated', getter);
  validateJobSupplyAssistance(valid);
  assert.equal(reads, 0);
});
