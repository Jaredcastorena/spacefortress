import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize } from '../src/simulation.js';
import { createCrewArea, paintCrewArea, removeCrewArea, assignCrewAreas, setCrewShelter, setCrewAreaTraffic } from '../src/crew-areas.js';
import { crewTrafficMap, crewTrafficStatus } from '../src/crew-traffic.js';
import { startRecording, exportRecording } from '../src/telemetry.js';

const pos = (x, y, z = 0) => ({ x, y, z });
const ok = result => { assert.equal(result.ok, true, result.message); return result; };
const fixture = () => {
  const s = createGame(74219, { regionSchema: 2 }), { areaId } = ok(createCrewArea(s, 'surface', 'Traffic'));
  ok(paintCrewArea(s, areaId, [pos(8, 10), pos(9, 10)], true));
  return { s, id: areaId, area: s.crewAreas.areas[0] };
};
const events = s => exportRecording(s).trim().split('\n').map(JSON.parse).filter(row => row.event?.id === 'crew.area.traffic_changed').map(row => row.event);

test('traffic modes change explicitly while equivalent default commands preserve absence', () => {
  const { s, id, area } = fixture(), before = serialize(s);
  ok(setCrewAreaTraffic(s, id, 'normal')); assert.equal(serialize(s), before); assert.equal(Object.hasOwn(area, 'traffic'), false);
  ok(setCrewAreaTraffic(s, id, 'prefer')); assert.equal(area.traffic, 'prefer');
  ok(setCrewAreaTraffic(s, area, 'avoid')); assert.equal(area.traffic, 'avoid');
  ok(setCrewAreaTraffic(s, id, 'normal')); assert.equal(serialize(s), before); assert.equal(Object.hasOwn(area, 'traffic'), false);
  area.traffic = 'normal'; const explicit = serialize(s);
  ok(setCrewAreaTraffic(s, id, 'normal')); assert.equal(serialize(s), explicit);
});

test('invalid area IDs and mode values reject atomically without config events', () => {
  const { s, id } = fixture(); startRecording(s); const before = serialize(s);
  for (const value of [null, undefined, true, 1, {}, [], 'Normal', 'preferred', 'forbid', '', 'constructor', '__proto__']) {
    const result = setCrewAreaTraffic(s, id, value); assert.equal(result.ok, false); assert.equal(result.code, 'area_traffic');
  }
  for (const area of [null, undefined, 0, {}, [], 'missing', 'area-0']) {
    const result = setCrewAreaTraffic(s, area, 'prefer'); assert.equal(result.ok, false); assert.equal(result.code, 'area_missing');
  }
  assert.equal(serialize(s), before); assert.deepEqual(events(s), []);
});

test('traffic semantic events report only actual mode changes with stable area identity', () => {
  const { s, id } = fixture(); startRecording(s);
  ok(setCrewAreaTraffic(s, id, 'normal')); ok(setCrewAreaTraffic(s, id, 'prefer')); ok(setCrewAreaTraffic(s, id, 'prefer'));
  ok(setCrewAreaTraffic(s, id, 'avoid')); ok(setCrewAreaTraffic(s, id, 'normal')); ok(setCrewAreaTraffic(s, id, 'normal'));
  const recorded = events(s);
  assert.deepEqual(recorded.map(({ before, after }) => [before, after]), [['normal', 'prefer'], ['prefer', 'avoid'], ['avoid', 'normal']]);
  for (const event of recorded) assert.deepEqual({ entity: event.entity, area: event.area, site: event.site, cellCount: event.cellCount }, { entity: id, area: id, site: 'site:surface', cellCount: 2 });
  recorded[0].before = 'changed outside'; assert.equal(events(s)[0].before, 'normal');
});

test('traffic edits preserve crew assignment, active shelter, cargo, jobs, inventories and RNG', () => {
  const { s, id, area } = fixture();
  ok(assignCrewAreas(s, s.crew[0].id, id, id)); ok(setCrewShelter(s, [s.crew[0].id], true));
  s.crew[1].carry = { ore: 2 }; s.crew[1].intent = { type: 'haul', destination: { target: pos(8, 10), kind: 'stock' } };
  const before = structuredClone(s);
  ok(setCrewAreaTraffic(s, id, 'avoid'));
  const normalized = structuredClone(s); delete normalized.crewAreas.areas[0].traffic;
  assert.deepEqual(normalized, before); assert.equal(area.traffic, 'avoid');
});

test('traffic configuration, paint and removal affect the next read without cached state', () => {
  const { s, id } = fixture();
  assert.equal(crewTrafficMap(s, 'surface').size, 0);
  ok(setCrewAreaTraffic(s, id, 'prefer'));
  assert.deepEqual(crewTrafficStatus(s, 'surface', pos(8, 10)), { policy: 'prefer', cost: .5, areaIds: [id] });
  ok(paintCrewArea(s, id, [pos(8, 10)], false));
  assert.deepEqual(crewTrafficStatus(s, 'surface', pos(8, 10)), { policy: 'normal', cost: 1, areaIds: [] });
  ok(paintCrewArea(s, id, [pos(7, 10)], true));
  assert.equal(crewTrafficMap(s, 'surface').get('7,10,0'), .5);
  ok(setCrewAreaTraffic(s, id, 'avoid')); assert.equal(crewTrafficMap(s, 'surface').get('7,10,0'), 4);
  const before = serialize(s), detached = crewTrafficStatus(s, 'surface', pos(7, 10)); detached.areaIds.push('fake');
  assert.equal(serialize(s), before); assert.deepEqual(crewTrafficStatus(s, 'surface', pos(7, 10)).areaIds, [id]);
  ok(removeCrewArea(s, id)); assert.equal(crewTrafficMap(s, 'surface').size, 0);
});

test('empty and unassigned areas can configure site-wide traffic without creating crew policies', () => {
  const { s } = fixture(), { areaId } = ok(createCrewArea(s, 'wreck', 'Remote traffic'));
  ok(setCrewAreaTraffic(s, areaId, 'avoid')); assert.equal(crewTrafficMap(s, 'wreck').size, 0);
  assert.ok(s.crew.every(c => !Object.hasOwn(c, 'areaPolicy')));
  ok(paintCrewArea(s, areaId, [pos(0, 0)], true));
  assert.equal(crewTrafficMap(s, 'wreck').get('0,0,0'), 4); assert.equal(crewTrafficMap(s, 'surface').size, 0);
});
