import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createGame,at,order,pathTo,serialize,deserialize} from '../src/simulation.js';
import {createAgentInterface,controlBindings,executeAction} from '../src/controls.js';
import {scheduleProduction,operateMachine,productionEligibility,recipeFor} from '../src/production.js';
import {initializeStorage,extract,add} from '../src/inventory.js';
import {initializeMaintenance} from '../src/maintenance.js';
import {refreshPower} from '../src/power.js';
import {roomHeatCapacity} from '../src/gas-thermal.js';
import {roomAt} from '../src/atmosphere.js';
import {temperatureAt} from '../src/thermal.js';
import {TOOL_RECIPES} from '../src/tool-data.js';
import {observe,startRecording,exportRecording,stopRecording} from '../src/telemetry.js';
import {toolDetails} from '../src/tool-panels.js';
import {horizontalNeighbors,positionOf} from '../src/spatial.js';

const address={site:'surface',x:13,y:10,z:0};
const hash=s=>createHash('sha256').update(serialize(s)).digest('hex');
const roundTrip=s=>{
  const next=deserialize(serialize(s));
  assert.equal(hash(next),hash(s));
  return next;
};
const bench=s=>at(s.sites.surface,address.x,address.y);
const eligibility=s=>productionEligibility(s,s.sites.surface,bench(s));
const act=(s,id,args)=>{const result=executeAction(s,id,{...address,...args});assert.ok(result.ok,result.message);};

// Controlled workshop boundary. Install in the starter refinery slot, use a
// qualified adjacent operator and stage ingredients directly in its input.
function workshop() {
  const s=createGame(74219), site=s.sites.surface, t=bench(s);
  t.building='toolbench'; delete t.machine;
  initializeStorage(t);initializeMaintenance(t);refreshPower(s,site);
  const c=s.crew[3];
  Object.assign(c,horizontalNeighbors(positionOf(t))[0]);
  c.skills.production.level=4;
  act(s,'production.order',{mode:'batches',limit:1});
  return s;
}
function start(s){
  scheduleProduction(s,order);
  const j=s.jobs.find(job=>job.kind==='operate'&&job.building==='toolbench');
  assert.ok(j,eligibility(s).message);
  j.worker=s.crew[3].id;s.crew[3].job=j.id;
  operateMachine(s,s.crew[3],j,s.sites.surface,pathTo);
  assert.ok(bench(s).machine.progress>0);
}
function finish(s){
  const job=s.jobs.find(j=>j.id===s.crew[3].job);
  assert.ok(job);
  for(let i=0;i<50&&s.crew[3].job;i++)operateMachine(s,s.crew[3],job,s.sites.surface,pathTo);
  assert.equal(s.crew[3].job,null);
  assert.equal(bench(s).machine.order.remaining,0);
}

test('colony and agent share reaction choices, detached assays and recipe rejection',()=>{
  const player=workshop(),agent=structuredClone(player);
  const api=createAgentInterface(()=>agent),controls=controlBindings(()=>player);
  const view=api.observe(),definitions=api.definitions().minerals;
  assert.equal(view.schemaVersion,108);assert.equal(definitions.elements.length,16);
  const beforeAnalysis=hash(agent);
  assert.equal(api.analyzeLattice(['Ky','Io','Vy','Ko']).formula,definitions.lattices.sunwire.formula);
  assert.throws(()=>api.analyzeLattice(['Ky','Ky','Vy','Ko']));
  assert.equal(hash(agent),beforeAnalysis);
  const source=Object.values(view.entities).find(e=>e.derived?.extraction?.assay);
  const assay=source.derived.extraction.assay;
  assert.deepEqual(definitions.ores[assay.id],assay);
  definitions.ores[assay.id].hardness=0;
  assert.ok(api.definitions().minerals.ores[assay.id].hardness>0);
  for (const recipe of ['sunwire_pick','frostglass_kit','reclaim_sunwire_tool','unknown_pick']) {
    const before=hash(agent);
    assert.equal(controls.setProductionRecipe(player,'surface',13,10,recipe,0).ok,recipe!=='unknown_pick');
    assert.equal(api.act('production.recipe',{...address,recipe}).ok,recipe!=='unknown_pick');
    assert.equal(hash(player),hash(agent));
    if (recipe==='unknown_pick') assert.equal(hash(agent),before);
  }
});

for (const [recipe,blockedTemp] of [['sunwire_pick',16],['frostglass_kit',26]]) {
  test(recipe+' requires the correct conditions, real feed and the matching skill',()=>{
    const s=workshop(), site=s.sites.surface, t=bench(s), room=roomAt(site,13,10);
    act(s,'production.recipe',{recipe});
    assert.equal(eligibility(s).blockedCode,'inputs');
    t.machine.input={...TOOL_RECIPES[recipe].input};
    const heat=room.heat;
    room.heat+=(blockedTemp-temperatureAt(site,13,10))*roomHeatCapacity(room);
    assert.equal(eligibility(s).blockedCode,'temperature');
    scheduleProduction(s,order);
    assert.deepEqual(t.machine.input,TOOL_RECIPES[recipe].input);
    assert.deepEqual(t.machine.batch,{});
    room.heat=heat; s.crew[3].skills.production.level=3;
    assert.equal(eligibility(s).blockedCode,'no_qualified_operator');
    s.crew[3].skills.production.level=4;
    assert.equal(eligibility(s).blockedCode,null);
    start(s);
    const paid={...t.machine.batch},progress=t.machine.progress;
    assert.deepEqual(paid,TOOL_RECIPES[recipe].input);
    t.powered=false;scheduleProduction(s,order);
    assert.deepEqual(t.machine.batch,paid);assert.equal(t.machine.progress,progress);
    t.powered=true;start(s);finish(s);
    assert.equal(t.machine.output._items[0].kind,TOOL_RECIPES[recipe].toolKind);
    assert.equal(t.machine.output._items[0].material,TOOL_RECIPES[recipe].material);
  });
}

test('a paid cure survives reselection and reload, then returns a smaller, measured stock on reclamation',()=>{
  const s=workshop(), m=bench(s).machine;
  act(s,'production.recipe',{recipe:'sunwire_pick'});
  m.input={alloy:2,components:3};
  start(s);
  act(s,'production.recipe',{recipe:'frostglass_kit'});
  assert.equal(recipeFor(bench(s)).id,'sunwire_pick');
  const peer=roundTrip(s);
  startRecording(s);
  const analysis=observe(s).entities['tile:surface:13:10'].derived.production.minerals;
  assert.equal(analysis.material,'sunwire');assert.equal(analysis.input,11);
  assert.deepEqual(analysis.range,[19,40]);
  finish(s); finish(peer);
  assert.equal(hash(peer),hash(s));
  assert.equal(m.output._items[0].material,'sunwire');
  assert.equal(recipeFor(bench(s)).id,'frostglass_kit');
  roundTrip(s);
  const itemId=m.output._items[0].id;
  act(s,'production.recipe',{recipe:'reclaim_sunwire_tool'});
  act(s,'production.order',{mode:'batches',limit:1});
  add(m.input,extract(m.output,{tools:1}));
  start(s);finish(s);
  assert.deepEqual(m.output,{alloy:1,components:2});
  stopRecording(s);
  const rows=exportRecording(s).trim().split('\n').map(JSON.parse);
  assert.equal(rows.at(-1).reason,'stopped');
  const events=rows.filter(r=>r.event).map(r=>r.event);
  assert.ok(events.some(e=>e.id==='tool.reclaimed'&&e.entity===itemId));
  assert.deepEqual(events.filter(e=>e.id==='production.minerals.converted')
    .map(e=>[e.process,e.input,e.output,e.loss]),[['bond',11,11,0],['reclaim',11,7,4]]);
  roundTrip(s);
});

test('crew panel and agent agree on the current seam, even for a higher quality tool',()=>{
  const s=createGame(),site=s.sites.surface,c=s.crew[2],t=site.tiles.find(t=>t.terrain==='ore');
  t.deposit={resource:'ore',remaining:3};
  const item={id:'item-1',kind:'mining_tool',material:'sunwire',quality:3,condition:100};
  c.possessions.inventory={tools:1,_items:[item]};
  const result=executeAction(s,'job.order',{kind:'mine',site:'surface',...positionOf(t)});
  assert.ok(result.ok,result.message);
  c.job=result.job;s.jobs.find(j=>j.id===c.job).worker=c.id;
  const tool=observe(s).entities[c.id].derived.tool;
  assert.equal(tool.mineral,'starfall');assert.equal(tool.multiplier,2.2);
  const panel=toolDetails(s,c);
  assert.match(panel,/2\.20 on Starfall/);
  assert.match(panel,/2\.5 wear/);
});

test('current saves reject arrays masquerading as a phase or recipe ID',()=>{
  const s=workshop(), t=bench(s);
  act(s,'production.recipe',{recipe:'frostglass_kit'});
  t.machine.input={...TOOL_RECIPES.frostglass_kit.input};
  start(s);
  for (const key of ['recipeId','batchRecipeId']) {
    t.machine[key]=['frostglass_kit'];
    assert.throws(()=>deserialize(serialize(s)));
    t.machine[key]='frostglass_kit';
  }
  finish(s);
  const item=t.machine.output._items[0];
  item.material=['frostglass'];
  assert.throws(()=>deserialize(serialize(s)));
  item.material='frostglass';
  t.materials={floor:['sunwire']};
  assert.throws(()=>deserialize(serialize(s)));
  t.materials={floor:'sunwire'};
  roundTrip(s);
});
