import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPreDaylight } from './helpers/legacy-projection.js';

test('historical daylight projection is pure and permits only an unchanged legacy calendar',()=>{
  const old={version:119,tick:219,rng:93,resources:{air:3,water:2}},before=JSON.stringify(old);
  assert.deepEqual(projectPreDaylight(old),old);assert.equal(JSON.stringify(old),before);
  const current={...structuredClone(old),version:120,daylightCalendar:{schema:1,mode:'legacy'}},saved=JSON.stringify(current),projected=projectPreDaylight(current);
  assert.deepEqual(projected,{...old,version:120});assert.equal(JSON.stringify(current),saved);projected.resources.air=0;assert.equal(current.resources.air,3);
  assert.throws(()=>projectPreDaylight({...current,region:{schema:3},daylightCalendar:{schema:1,mode:'planetary'}}),/nonneutral/);
  assert.throws(()=>projectPreDaylight({...current,daylightCalendar:{schema:2,mode:'legacy'}}),/daylight calendar/);
  assert.throws(()=>projectPreDaylight({...old,daylight_calendar:{schema:1,mode:'legacy'}}),/daylight calendar/);
});
