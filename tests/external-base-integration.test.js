import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createGame, serialize, deserialize } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { siteDefinition } from '../src/region.js';
import { totalResources } from '../src/inventory.js';
import { extractionStatus } from '../src/extraction.js';
import { tileAt, positionOf, tileEntityId } from '../src/spatial.js';
import { daylightStatus } from '../src/daylight.js';
import { beginJourneyRecording, beforeJourneyAction, journeyStep } from './helpers/journey-recording-windows.js';

const destination = 'outcrop-p1l9n';
const crewIds = ['crew-2', 'crew-6'];
const positions = { ore: { x: 4, y: 9, z: 0 }, depot: { x: 4, y: 10, z: 0 },
  refinery: { x: 5, y: 10, z: 0 }, solar: { x: 5, y: 11, z: 0 }, expansion: { x: 6, y: 11, z: 0 } };
const tickCap = 800, actionCap = 128;
const hash = text => createHash('sha256').update(text).digest('hex');
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('a native external planet refines local ore into paid base expansion and exports surplus before a persistent revisit', () => {
  const s = createGame(74219), initial = serialize(s), initialResources = totalResources(s);
  const site = s.sites[destination], tile = name => tileAt(site, positions[name]);
  const trace = [], timeline = [], evidence = process.env.SPACEFORTRESS_EXTERNAL_BASE_EVIDENCE;
  const recorder = beginJourneyRecording(s, { limits: { maxRecords: 20000, maxBytes: 64_000_000 },
    maxTicks: 10, tickLimit: tickCap, stageLimit: 16, stage: 'configure',
    event: e => ['resource.extracted', 'production.batch.started', 'production.batch.completed',
      'job.created', 'job.completed', 'construction.output.reserved', 'freight.loaded', 'freight.unloaded',
      'expedition.arrived', 'expedition.recalled', 'expedition.returned'].includes(e.id) });
  let commands = 0, stage = 'configure', failure = null, rows = [], productionSave = null;
  let remotePhaseRequired = false, exportJob = null, homeUnloadJob = null;
  function snapshot() {
    return { stage, tick: s.tick, commands, phase: s.mission?.phase || s.departure?.stage || 'idle',
      daylight: daylightStatus(s, site), resources: totalResources(s), freight: structuredClone(s.shuttle.freight),
      crew: s.crew.map(c => ({ id: c.id, site: c.site, oxygen: c.oxygen, health: c.health,
        energy: c.energy, hunger: c.hunger, hydration: c.hydration, activity: c.activity })),
      tiles: Object.fromEntries(Object.keys(positions).map(name => { const t = tile(name); return [name,
        { terrain: t.terrain, building: t.building, hp: t.hp, stock: t.stock, imports: t.imports,
          drop: t.drop, machine: t.machine, deposit: t.deposit }]; })) };
  }
  function action(id, args = {}) {
    assert.ok(commands < actionCap, 'fixed action budget');
    beforeJourneyAction(s); commands++;
    const result = executeAction(s, id, args, 'test');
    trace.push({ tick: s.tick, id, args: structuredClone(args), ok: result.ok, code: result.code || null });
    assert.equal(result.ok, true, `${id}: ${result.message}`); return result;
  }
  function until(label, predicate, stageCap) {
    stage = label; recorder.checkpoint(label); const start = s.tick;
    while (!predicate() && s.tick < tickCap && s.tick - start < stageCap) {
      journeyStep(s); trace.push({ tick: s.tick - 1, id: 'simulation.step', args: { ticks: 1 }, ok: true });
      assert.ok(s.crew.every(c => c.health > 0), 'all seven crew remain alive');
      if (remotePhaseRequired) assert.equal(s.mission?.phase, 'working', `native recall during ${label} at tick ${s.tick}`);
    }
    timeline.push(snapshot());
    assert.ok(predicate(), `${label} stopped at tick ${s.tick} (stage cap ${stageCap}, total cap ${tickCap})`);
  }
  function exactSave() {
    const bytes = serialize(s); assert.equal(hash(serialize(deserialize(bytes))), hash(bytes)); return bytes;
  }
  function alloyLedger(consumed, produced = 0) { near(totalResources(s).alloy, initialResources.alloy - consumed + produced); }
  try {
    assert.notEqual(siteDefinition(s, destination).planetId, siteDefinition(s, 'surface').planetId);
    assert.deepEqual(extractionStatus(tile('ore')).output, { ore: 5 });
    for (const name of ['depot', 'refinery', 'solar', 'expansion']) {
      assert.equal(tile(name).terrain, 'ground'); assert.equal(tile(name).building, null);
      assert.equal(extractionStatus(tile(name)), null);
    }
    // Only shared controls configure this finite visit. Pausing initial machines
    // preserves transport supplies; this does not establish colony endurance.
    action('logistics.assistance', { enabled: true });
    for (const current of Object.values(s.sites)) for (const t of current.tiles)
      if (t.machine) action('production.enable', { site: current.id, ...positionOf(t), enabled: false });
    for (const c of s.crew) {
      for (const labor of Object.keys(c.labors)) action('crew.labor', { crew: c.id, labor, enabled: false });
      action('crew.routine', { crew: c.id, policy: 'work' });
      action('crew.labor', { crew: c.id, labor: 'hauling', enabled: true });
    }
    action('crew.labor', { crew: 'crew-2', labor: 'mining', enabled: true });
    for (const crew of crewIds) action('crew.labor', { crew, labor: 'construction', enabled: true });
    action('crew.labor', { crew: 'crew-6', labor: 'production', enabled: true });
    for (const resource of ['ore', 'alloy']) action('expedition.cargo', { resource, enabled: false });
    action('freight.load', { items: { alloy: 14, air: 4 } });
    until('load engineering kit', () => s.shuttle.freight.alloy === 14 && s.shuttle.freight.air === 4, 80);
    action('expedition.launch', { site: destination, crewIds });
    until('first arrival', () => s.mission?.phase === 'working', 120);
    assert.equal(s.mission.site, destination); remotePhaseRequired = true;
    action('freight.unload', { site: destination, items: { alloy: 14, air: 4 } });
    until('unload engineering kit', () => !s.shuttle.freight.alloy && !s.shuttle.freight.air && !s.jobs.some(j => j.kind === 'unloadCargo'), 80);
    action('construction.plan', { site: destination, ...positions.depot, building: 'stockpile', priority: 5 });
    action('construction.plan', { site: destination, ...positions.refinery, building: 'refinery', foundation: 'alloy', priority: 5 });
    action('construction.plan', { site: destination, ...positions.solar, building: 'solar', priority: 5 });
    until('paid local bootstrap', () => tile('depot').building === 'stockpile' && tile('refinery').building === 'refinery' && tile('solar').building === 'solar', 140);
    assert.equal(tile('refinery').terrain, 'floor'); alloyLedger(14);
    action('production.order', { site: destination, ...positions.refinery, mode: 'batches', limit: 1 });
    const mining = action('job.order', { site: destination, ...positions.ore, kind: 'mine' });
    until('native local extraction', () => !s.jobs.some(j => j.id === mining.job), 60);
    assert.equal(extractionStatus(tile('ore')), null);
    until('one locally supplied refinery batch', () => tile('refinery').machine.completed === 1, 320);
    near(totalResources(s).ore, initialResources.ore + 4); alloyLedger(14, 2);
    assert.equal(s.mission.cargo.ore || 0, 0); assert.equal(s.mission.cargo.alloy || 0, 0);
    productionSave = exactSave();
    action('construction.plan', { site: destination, ...positions.expansion, building: 'floor', priority: 5 });
    until('local output pays expansion', () => tile('expansion').terrain === 'floor', 60);
    alloyLedger(15, 2); assert.equal(tile('refinery').machine.completed, 1);
    const loaded = action('freight.load', { site: destination, items: { alloy: 1 } }); exportJob = loaded.job;
    until('physical surplus export', () => s.shuttle.freight.alloy === 1 && !s.jobs.some(j => j.kind === 'loadCargo'), 80);
    const retained = Object.fromEntries(['depot', 'refinery', 'solar', 'expansion', 'ore'].map(name => [name,
      { terrain: tile(name).terrain, building: tile(name).building, hp: tile(name).hp }]));
    remotePhaseRequired = false; action('expedition.recall');
    until('paid home return', () => !s.mission, 100);
    const unloaded = action('freight.unload', { site: 'surface', items: { alloy: 1 } }); homeUnloadJob = unloaded.job;
    until('physical home unloading', () => !s.shuttle.freight.alloy && !s.jobs.some(j => j.kind === 'unloadCargo'), 60);
    // A predetermined fresh pair uses normal launch readiness; the first crew's
    // actual condition remains untouched after the expedition.
    action('expedition.launch', { site: destination, crewIds: ['crew-0', 'crew-1'] });
    until('persistent second arrival', () => s.mission?.phase === 'working', 120);
    assert.equal(s.mission.site, destination);
    for (const [name, before] of Object.entries(retained)) {
      assert.equal(tile(name).terrain, before.terrain); assert.equal(tile(name).building, before.building);
      if (before.building) assert.ok(tile(name).hp <= before.hp, `${name} condition was not reset`);
    }
    assert.equal(extractionStatus(tile('ore')), null); assert.equal(tile('refinery').machine.completed, 1);
    near(totalResources(s).ore, initialResources.ore + 4); alloyLedger(15, 2); exactSave();
    rows = recorder.finish();
    const events = rows.flatMap(r => r.event ? [r.event] : []);
    assert.equal(events.filter(e => e.id === 'resource.extracted' && e.entity === tileEntityId(destination, 4, 9, 0)).length, 1);
    assert.equal(events.filter(e => e.id === 'production.batch.completed' && e.entity === tileEntityId(destination, 5, 10, 0)).length, 1);
    assert.ok(events.some(e => e.id === 'job.completed' && e.target === tileEntityId(destination, 6, 11, 0) && e.building === 'floor'));
    assert.ok(events.some(e => e.id === 'freight.loaded' && e.entity === exportJob && e.cargo.alloy === 1));
    assert.ok(events.some(e => e.id === 'freight.unloaded' && e.entity === homeUnloadJob && e.cargo.alloy === 1));
    assert.equal(events.filter(e => e.id === 'expedition.arrived' && e.to === `site:${destination}`).length, 2);
    assert.ok(s.crew.every(c => c.health > 0));
  } catch (error) {
    failure = { message: error.message, stage, tick: s.tick, recordingFailure: error.journeyRecordingFailure || null };
    throw error;
  } finally {
    try { if (!recorder.done) rows = recorder.finish(); }
    catch (error) { failure ||= { message: error.message, stage, tick: s.tick, recordingFailure: error.journeyRecordingFailure || null }; if (!evidence) throw error; }
    if (evidence) {
      mkdirSync(evidence, { recursive: true });
      const write = (name, value) => writeFileSync(`${evidence}/${name}`, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
      write('initial.json', initial); write('terminal.json', serialize(s)); write('actions.json', trace);
      if (productionSave) write('production.json', productionSave);
      write('timeline.json', [...timeline, snapshot()]);
      write('event-index.json', rows.filter(r => r.kind !== 'header'));
      write('result.json', { status: failure ? 'failed' : 'passed', failure, tick: s.tick, tickCap, commands, actionCap,
        sourceSHA: process.env.SPACEFORTRESS_SOURCE_SHA || null, initialSHA: hash(initial), terminalSHA: hash(serialize(s)),
        actionTraceSHA: hash(JSON.stringify(trace)), windows: recorder.windows,
        limitation: 'Finite imported engineering kit at an existing surveyed landing; local production/expansion/export/revisit, not satellite deployment or sustained habitation.' });
    }
  }
});
