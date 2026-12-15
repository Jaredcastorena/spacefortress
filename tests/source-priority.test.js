import test from 'node:test';
import assert from 'node:assert/strict';
import { at, cancelJob, createGame, order } from '../src/simulation.js';
import { completeExtractionOrder, configureExtractionOrder, extractionOrderAt, extractionOrderStatus, extractionSourcePlan,
  setExtractionOrderEnabled, updateExtractionOrders } from '../src/extraction-orders.js';
import { extractTile, extractionStatus } from '../src/extraction.js';
import { spill } from '../src/inventory.js';
import { setPileHold } from '../src/storage.js';

const fresh = () => createGame(74219, { regionSchema: 2 });
const ops = { order, cancelJob };
function stock(s, x, y, priority, target=6) {
  const result = configureExtractionOrder(s, 'surface', x, y, 'stock', undefined, priority, 0, {resource:'ice',target});
  assert.ok(result.ok, result.message);
  return extractionOrderAt(s, 'surface', x, y);
}
const selection = (s, record) => extractionOrderStatus(s,record).stockSources;
const ids = s => extractionSourcePlan(s).ordered.map(r=>r.id);

test('a stock priority changes only the matching slots, retaining rotation and registry order for ties', () => {
  const s = fresh(), low = stock(s,17,14,1), other = stock(s,18,14,1,12);
  const a = stock(s,17,15,5), b = stock(s,18,15,5);
  const count = configureExtractionOrder(s,'surface',17,16,'count',1,1);
  assert.ok(count.ok);
  assert.deepEqual(ids(s),[a.id,other.id,b.id,low.id,count.order]);
  s.tick = 3;
  assert.deepEqual(ids(s),[b.id,count.order,a.id,other.id,low.id]);
  assert.deepEqual(s.extractionOrders.orders.map(r=>r.id),[low.id,other.id,a.id,b.id,count.order]);
  assert.deepEqual(selection(s,low),{selected:3,active:0,ready:3,depleted:0,bestPriority:5,higherReady:2,candidate:true});
  assert.equal(selection(s,other).selected,1);
});

test('shared stock admits a second seam immediately only for the remaining shortage', () => {
  for (const [target,expected] of [[6,1],[7,2]]) {
    const s=fresh(), low=stock(s,17,14,1,target), high=stock(s,18,14,5,target);
    updateExtractionOrders(s,ops);
    assert.equal(s.jobs.length,expected);
    assert.equal(high.jobId,s.jobs[0].id);
    assert.equal(!!low.jobId,expected===2);
    assert.equal(selection(s,low).active,expected);
    assert.equal(extractionOrderStatus(s,low).stockDemand.missing,0);
  }
});

test('depletion still credits the last pile before the other seam takes over', () => {
  const s=fresh(), site=s.sites.surface, t=at(site,18,14);
  t.deposit.remaining=4;
  const other=stock(s,17,14,1,4), high=stock(s,18,14,5,4);
  updateExtractionOrders(s,ops);
  const job=s.jobs[0];
  assert.equal(job.id,high.jobId);
  const result=extractTile(t,site);
  spill(t,result.output);
  completeExtractionOrder(s,job,result);
  s.jobs.splice(s.jobs.indexOf(job),1);
  assert.equal(high.stopReason,'depleted');
  assert.equal(selection(s,other).depleted,1);
  updateExtractionOrders(s,ops);
  assert.equal(other.jobId,null);
  assert.equal(extractionOrderStatus(s,other).state,'waiting_stock');
  assert.ok(setPileHold(s,'surface',18,14,'ice',true).ok);
  updateExtractionOrders(s,ops);
  assert.equal(t.drop.ice,4);
  assert.equal(other.jobId,s.jobs[0].id);
  assert.equal(high.jobId,null);
  assert.equal(t.deposit.remaining,0);
});

test('a disabled, burning, occupied or replaced source cannot delay a free alternative', () => {
  for (const reason of ['pause','fire','claim','changed']) {
    const s=fresh(), high=stock(s,18,14,5), low=stock(s,17,14,1), t=at(s.sites.surface,18,14);
    if (reason==='pause') assert.ok(setExtractionOrderEnabled(s,high.id,false).ok);
    if (reason==='fire') t.fire=1;
    if (reason==='claim') s.jobs.push({site:'surface',x:18,y:14,z:0,kind:'build',id:'reserved'});
    if (reason==='changed') t.deposit.resource='ore';
    assert.equal(selection(s,high).candidate,false,reason);
    assert.equal(selection(s,low).higherReady,0,reason);
    updateExtractionOrders(s,ops);
    assert.ok(low.jobId,reason);
    assert.equal(high.jobId,null);
  }
});

test('ore for a pure mineral target and ore for an unrestricted target stay in separate groups', () => {
  const s=fresh(), site=s.sites.surface;
  for(const [x,priority] of [[17,1],[18,5]]) {
    const t=at(site,x,14);
    t.deposit={resource:'ore',remaining:6};
    const policy={resource:'ore',target:3};
    if (x===18) policy.mineral=extractionStatus(t,site).assay.id;
    assert.ok(configureExtractionOrder(s,'surface',x,14,'stock',undefined,priority,0,policy).ok);
  }
  assert.deepEqual(ids(s),s.extractionOrders.orders.map(r=>r.id));
  for(const r of s.extractionOrders.orders) assert.equal(selection(s,r).selected,1);
});

test('the first four eligible slots honor priority but never skip the per-tick attempt cap', () => {
  const s=fresh(), priorities=[1,3,1,3,5,5], attempts=[];
  const records=priorities.map((p,i)=>stock(s,17+i%2,14+Math.floor(i/2),p,60));
  updateExtractionOrders(s,{cancelJob,order:(state,site,x,y)=>{
    attempts.push(extractionOrderAt(state,site,x,y));
    return {ok:false};
  }});
  assert.deepEqual(attempts.map(r=>r.id),[4,5,1,3].map(i=>records[i].id));
  assert.equal(s.jobs.length,0);
});
