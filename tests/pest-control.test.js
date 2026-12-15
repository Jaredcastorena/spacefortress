import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, at, serialize } from '../src/simulation.js';
import { pestControl, planTrap, updateBiofilters } from '../src/pest-control.js';
import { horizontalNeighbors, tileAt } from '../src/spatial.js';
import { syncResources } from '../src/inventory.js';
import { removeConstructionPlan, setConstructionPlanEnabled } from '../src/construction-plans.js';

function home() {
  const s = createGame(), site = s.sites.surface, depot = at(site,8,10);
  return {s,site,depot,status:() => pestControl(s,'surface')};
}

test('preventive trap selection is pure, detached and uses a free, reachable hex', () => {
  const {s,site,depot,status} = home();
  const before = serialize(s), report = status();
  assert.equal(report.pests,0);
  assert.equal(report.exposedFood,depot.stock.food);
  assert.equal(report.proposal.bait,depot.stock.food);
  assert.equal(report.proposal.depot,'tile:surface:8:10');
  assert.equal(report.proposal.alloy,3);
  const selected = tileAt(site,report.proposal);
  assert.ok(!selected.building);
  report.traps.push({x:1}); report.proposal.x = -1;
  assert.equal(serialize(s) === before,true);
  assert.equal(status().traps.length,0);
  assert.equal(status().proposal.x,selected.x);
  assert.equal(pestControl(s,'constructor'),null);
  assert.equal(pestControl(s,'wreck'),null);
});

test('a changed bait budget or placement invalidates the offer without charging or silently substituting a new hex', () => {
  const {s,site,depot,status} = home();
  const key = status().proposal.key;
  depot.storage.withdrawalReserves = {food:depot.stock.food - .25};
  assert.equal(status().proposal.bait,.25);
  const before = serialize(s);
  assert.equal(planTrap(s,'surface',key).code,'trap_changed');
  assert.ok(serialize(s) === before);
  const offer = status().proposal;
  tileAt(site,offer).building = 'wall';
  const replacement = status().proposal;
  assert.ok(replacement && replacement.key !== offer.key);
  assert.equal(planTrap(s,'surface',offer.key).code,'trap_changed');
  assert.ok(!s.constructionPlans?.plans.length);
  depot.storage.withdrawalHolds = ['food'];
  assert.equal(status().status,'no_bait');
  assert.equal(status().proposal,null);
});

test('waiting, paused and admitted builds do not count as coverage or create duplicates', () => {
  const {s,status} = home();
  const offer = status().proposal;
  const {created} = planTrap(s,'surface',offer.key);
  assert.equal(status().status,'planned');
  assert.ok(setConstructionPlanEnabled(s,created[0],false).ok);
  assert.equal(status().proposal,null);
  assert.equal(status().pending,1);
  assert.ok(removeConstructionPlan(s,created[0]).ok);
  assert.equal(status().proposal.key,offer.key);
  s.jobs.push({site:'surface',kind:'build',building:'trap',x:offer.x,y:offer.y,z:offer.z});
  assert.equal(status().status,'planned');
  assert.equal(status().coveredFood,0);
  assert.equal(status().readyTraps,0);
});

test('walls can block every path to bait even with a tibble and food inside the radius', () => {
  const {s,site,depot,status} = home();
  const trap = at(site,8,9);
  trap.building = 'trap'; trap.hp = 100;
  s.creatures = [{species:'tibble',id:'inside',site:'surface',x:8,y:10,z:0,health:100}];
  assert.equal(status().status,'covered');
  trap.hp = 0;
  assert.equal(status().traps[0].status,'broken');
  assert.equal(status().exposedFood,depot.stock.food);
  trap.hp = 100;
  for (const p of horizontalNeighbors(trap)) tileAt(site,p).building = 'wall';
  // Restore the depot one hex beyond the wall so it cannot start a path inside the ring.
  const outside = at(site,8,11);
  Object.assign(outside,{building:'stockpile',stock:depot.stock,storage:depot.storage});
  delete depot.stock; delete depot.storage;
  syncResources(s);
  const food = outside.stock.food;
  assert.equal(status().traps[0].status,'no_bait');
  assert.equal(status().traps[0].inRange,1);
  assert.equal(status().coveredFood,0);
  s.tick=10;
  updateBiofilters(s,()=>assert.fail('capture without reachable bait'));
  assert.equal(s.creatures.length,1);
  assert.equal(outside.stock.food,food);
  for (const p of horizontalNeighbors(outside)) tileAt(site,p).building = 'wall';
  assert.equal(status().status,'no_space');
});

test('trap range is inclusive at six hexes, excludes other decks, and spends only local physical stock', () => {
  const {s,site,depot,status} = home();
  const trap = at(site,8,9);
  trap.building = 'trap'; trap.hp = 100;
  s.creatures = [[0,7,100],[1,0,100],[0,0,0],[0,6,100]].map(([z,d,health],i)=>({
    site:'surface',species:'tibble',x:trap.x,y:trap.y+d,z,health,id:'pest-'+i,
  }));
  assert.equal(status().pests,3);
  assert.equal(status().traps[0].inRange,1);
  const food = depot.stock.food;
  s.tick=10;
  updateBiofilters(s,()=>{});
  assert.deepEqual(s.creatures.map(c=>c.id),['pest-0','pest-1','pest-2']);
  assert.equal(depot.stock.food,food-.25);
  assert.equal(status().traps[0].inRange,0);
});

test('food and traps on overlapping decks need separate coverage and bait', () => {
  const {s,site,depot,status} = home();
  site.levels.push({z:1,name:'Loft'});
  const upper = site.tiles.map(t=>({x:t.x,y:t.y,z:1,building:null,terrain:'floor',hp:100}));
  site.tiles.push(...upper);
  const loft = tileAt(site,{x:8,y:10,z:1});
  Object.assign(loft,{building:'stockpile',stock:{food:3},storage:{withdrawalHolds:['food']}});
  const trap = at(site,8,9); trap.building='trap'; trap.hp=100;
  assert.equal(status().exposedFood,3);
  assert.equal(status().coveredFood,depot.stock.food);
  assert.equal(status().status,"no_bait");
  assert.equal(status().proposal,null);
  delete loft.storage.withdrawalHolds;
  assert.equal(status().proposal.z,1);
  assert.equal(status().proposal.bait,3);
  assert.equal(status().traps[0].bait,depot.stock.food);
  const other = tileAt(site,status().proposal);
  other.building='trap';
  assert.equal(status().coveredFood,depot.stock.food+3);
  assert.equal(status().status,'covered');
});
