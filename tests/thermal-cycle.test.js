import test from 'node:test';
import assert from 'node:assert/strict';
import { LATTICES, solveLattice } from '../src/mineral-laws.js';
import { thermalHistory, thermalTrial, startThermalCycle, advanceThermalCycle, thermalCycleStatus } from '../src/thermal-cycle.js';

const { alloy, composite, sunwire, frostglass } = LATTICES;
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-9, `expected ${b}, got ${a}`);

test('the lattice sets elastic and shock limits and the cost of a 40 degree swing', () => {
  const custom = solveLattice(['Ky','Za','Mi','Du']);
  for (const [phase,elastic,shock,wear] of [
    [alloy,18,72,2.42], [composite,22,78,2.16], [sunwire,18,96,1.21],
    [frostglass,30,90,0.8], [custom,18,102,242/75],
  ]) {
    const trial = thermalTrial(phase,40,3);
    assert.deepEqual([trial.elastic,trial.shock],[elastic,shock]);
    close(trial.oneWay,wear);
    close(trial.remaining,100-6*wear);
    assert.equal(thermalTrial(phase,elastic,100).remaining,100);
    const fracture = thermalTrial(phase,shock,1);
    assert.deepEqual([fracture.oneWay,fracture.remaining,fracture.reason,fracture.failedAt],[100,0,'shock',1]);
  }
});

test('only reversals split a ramp, including an unfinished final excursion', () => {
  const path = Object.freeze([15,5,-5,-10,-10,12,12,30,27]);
  for (const samples of [path,[15,-10,30,27],[-15,10,-30,-27]]) {
    const result = thermalHistory(alloy,samples);
    // Spans 25, 40 and 3 cost 0.245, 2.42 and zero.
    close(result.remaining,97.335);
    assert.equal(result.reason,null);
    assert.equal(result.failedAt,null);
  }
  assert.equal(thermalHistory(alloy,[20]).remaining,100);
  assert.equal(thermalTrial(alloy,0,100).remaining,100);
  const shock = thermalHistory(alloy,[0,10,10,-10,-40,-62]);
  assert.deepEqual([shock.reason,shock.failedAt],['shock',2]);
});

test('fatigue stops at the first failed leg even if a later excursion would cause shock', () => {
  // Each leg loses 8 condition. Six cycles leave 4, the next outward leg breaks it.
  assert.equal(thermalTrial(alloy,58,6).remaining,4);
  const path = Array.from({length:14},(_,i)=>i%2 ? 58 : 0);
  for (const result of [thermalTrial(alloy,58,7),thermalHistory(alloy,[...path,-80])]) {
    assert.deepEqual([result.remaining,result.reason,result.failedAt],[0,'fatigue',13]);
  }
});

test('invalid temperature samples, swings and cycle counts are rejected', () => {
  for (const path of [null,[],[0,NaN],['20'],[Infinity]]) assert.throws(()=>thermalHistory(alloy,path));
  for (const swing of [-1,NaN,Infinity,'40']) assert.throws(()=>thermalTrial(alloy,swing,1));
  for (const cycles of [0,1.5,101,NaN,'2']) assert.throws(()=>thermalTrial(alloy,40,cycles));
});

test('an interrupted ramp resumes from its serialized state without losing wear', () => {
  let history = startThermalCycle(0);
  for (const temperature of [20, 40, 20]) history = advanceThermalCycle(alloy, history, temperature);
  const saved = JSON.parse(JSON.stringify(history));
  const resumed = advanceThermalCycle(alloy, saved, 0);
  assert.deepEqual(thermalCycleStatus(alloy, resumed), thermalHistory(alloy, [0, 20, 40, 20, 0]));
  close(thermalCycleStatus(alloy, resumed).remaining, 95.16);
  const broken = advanceThermalCycle(alloy, resumed, -32);
  assert.deepEqual(thermalCycleStatus(alloy, broken), {remaining:0, reason:'shock', failedAt:2});
  assert.deepEqual(advanceThermalCycle(alloy, broken, 40), broken);
});
