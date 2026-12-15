import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createGame } from '../src/simulation.js';
import { injure } from '../src/medicine.js';
import { HYDRATION, hydrationStatus, hydratePatient } from '../src/hydration.js';
import { crewDetails, jobDetails, hydrationSummary, hydrationCareDetails, hydrationCareAction } from '../src/crew-panels.js';
import { executeAction } from '../src/controls.js';
import { crewAnatomy } from '../src/crew-physiology.js';
import { crewArt } from '../src/sprites.js';
import { svgURL } from '../src/vector-art.js';
import { siteDefinition, outpostSiteIds } from '../src/region.js';
import { residentIds } from '../src/outposts.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
function patient(){
  const s=createGame(114),c=s.crew[0];injure(s,c,65,'fall');c.hydration=20;
  assert.equal(hydratePatient(s,{site:c.site,patient:c.id,x:c.x,y:c.y,z:c.z??0}),c);
  return {s,c};
}
const control=c=>({disabled:false,dataset:{action:'hydrate',patient:c.id,site:c.site,x:String(c.x),y:String(c.y),z:String(c.z??0)}});
const hydrationButton=html=>html.match(/<button[^>]*data-action="hydrate"[^>]*>/)?.[0];

test('crew details use shared hydration states without changing the crew or adding a permanent panel',()=>{
  const s=createGame(114),c=s.crew[0];
  for(const percentage of [90,35,34,9,0]){
    c.hydration=percentage;const before=JSON.stringify(s),status=hydrationStatus(c),html=crewDetails(c,'Surface',s.crew);
    assert.ok(html.includes(`<dt>Hydration</dt><dd data-hydration-state="${status.state}">${percentage}%`));
    assert.equal(JSON.stringify(s),before);assert.doesNotMatch(html,/data-action="hydrate"/);
  }
});

test('the hidden crew roster shows hydration needs and preserves the percentage during transit',()=>{
  const s=createGame(114),c=s.crew[0];c.hydration=8;c.site='transit';
  // A recruit's saved anatomy need not match the numeric ID fallback. Use the
  // same suit color as a second person to catch a color-only portrait cache.
  c.speciesId='moth';c.color=s.crew[1].color;
  const before=JSON.stringify(s),roster={innerHTML:''};
  assert.match(hydrationSummary(c),/Hydration 8% · Critically thirsty/);
  const helper=app.indexOf('const portraitCache ='),helperEnd=app.indexOf('\n}',helper);
  const start=app.indexOf("  $('crew-list').innerHTML ="),end=app.indexOf('\n',start);
  assert.ok(helper>=0&&helperEnd>helper&&start>helperEnd&&end>start);
  const context={state:s,selected:null,$:()=>roster,crewArt,crewAnatomy,svgURL,siteDefinition,outpostSiteIds,residentIds,esc:String,hydrationSummary};
  vm.runInNewContext(app.slice(helper,helperEnd+2)+'\n'+app.slice(start,end),context);
  assert.ok(roster.innerHTML.includes('Hydration 8% · Critically thirsty'));
  const portraits=[...roster.innerHTML.matchAll(/<img class="crew-portrait" src="([^"]+)"/g)];
  assert.equal(portraits.length,s.crew.length);
  s.crew.forEach((person,i)=>{
    const expected=svgURL('0 0 38 52',crewArt(person.color,person.speciesId));
    assert.ok(portraits[i][1]===expected,`Incorrect roster portrait for ${person.id}`);
  });
  assert.equal(JSON.stringify(s),before);
});

test('bedside water affordance uses native eligibility and hides for mobile, carried or deceased crew',()=>{
  const f=patient(),before=JSON.stringify(f.s),html=hydrationCareDetails(f.s,f.c);
  assert.match(html,/Give water/);assert.match(html,/data-simulation-action="job.order"/);assert.ok(html.includes(`uses ${HYDRATION.portion} water and ${HYDRATION.careWork} medicine work`));
  assert.doesNotMatch(hydrationButton(html),/disabled/);assert.equal(JSON.stringify(f.s),before);
  f.s.crew[1].rescue={patient:f.c.id,carrying:true};assert.equal(hydrationCareDetails(f.s,f.c),'');f.s.crew[1].rescue=null;
  f.c.medical.injury=0;f.c.medical.bed=null;assert.equal(hydrationCareDetails(f.s,f.c),'');f.c.medical.injury=65;
  f.c.health=0;assert.equal(hydrationCareDetails(f.s,f.c),'');
});

test('bedside water stays distinct from a meal and disables duplicate water orders',()=>{
  const f=patient();f.s.jobs.push({id:'job-meal',kind:'feed',patient:f.c.id});
  assert.doesNotMatch(hydrationButton(hydrationCareDetails(f.s,f.c)),/disabled/);
  f.s.jobs.push({id:'job-water',kind:'hydrate',patient:f.c.id});const html=hydrationCareDetails(f.s,f.c);
  assert.match(hydrationButton(html),/disabled/);assert.match(html,/Water delivery ordered/);assert.equal(hydrationCareAction(f.s,f.c,control(f.c)),null);
});

test('bedside action carries the actual patient site and floor and rejects stale addresses or eligibility',()=>{
  const f=patient();f.c.site='wreck';f.c.z=1;const site=f.s.sites.wreck;site.levels.push({z:1,name:'Upper'});site.tiles.push(...site.tiles.map(tile=>({...structuredClone(tile),z:1})));
  const button=control(f.c);assert.deepEqual(hydrationCareAction(f.s,f.c,button),{id:'job.order',args:{site:'wreck',x:f.c.x,y:f.c.y,z:1,kind:'hydrate',building:f.c.id}});
  for(const [key,value] of [['patient','crew-other'],['site','surface'],['x','99'],['y','99'],['z','0']])assert.equal(hydrationCareAction(f.s,f.c,{dataset:{...button.dataset,[key]:value}}),null,key);
  button.disabled=true;assert.equal(hydrationCareAction(f.s,f.c,button),null);button.disabled=false;
  f.c.hydration=100;assert.equal(hydrationCareAction(f.s,f.c,button),null);f.c.hydration=20;
  f.c.x++;assert.equal(hydrationCareAction(f.s,f.c,button),null);f.c.x--;
  assert.equal(hydrationCareAction(f.s,{...f.c},button),null);assert.equal(hydrationCareAction(f.s,null,button),null);
});

function clickHarness(real=false){
  const f=patient(),inspector={contains:()=>true},deckView={matches:()=>true},calls=[],results=[];
  const context={state:f.s,inspectorOwner:f.s,selected:{crew:f.c.id},inspectorView:{},deckView,$:()=>inspector,hydrationCareAction,
    executeAction:(...args)=>{calls.push(args);return real?executeAction(...args):{ok:true};},result:r=>results.push(r),toast(){}};
  const start=app.indexOf("$('inspector').onclick ="),end=app.indexOf("  if(action==='construction-plan-enable'",start);vm.runInNewContext(app.slice(start,end)+'\n};',context);
  const button=control(f.c),click=()=>inspector.onclick({target:{closest:()=>button}});
  return {...f,inspector,deckView,context,calls,results,button,click};
}

test('Give water invokes shared player job.order without advancing hydration or time',()=>{
  const h=clickHarness(true),hydration=h.c.hydration,tick=h.s.tick;h.click();
  assert.equal(h.results[0].ok,true,h.results[0].message);assert.equal(h.calls[0][1],'job.order');assert.equal(h.calls[0][2].kind,'hydrate');assert.equal(h.calls[0][3],'player');
  const job=h.s.jobs.find(j=>j.kind==='hydrate'&&j.patient===h.c.id);assert.ok(job);assert.deepEqual(job.cost,{water:HYDRATION.portion});assert.equal(h.c.hydration,hydration);assert.equal(h.s.tick,tick);
  h.click();assert.equal(h.calls.length,1);
});

test('Give water app handler rejects replaced colonies, different selections, detached controls and expired floor views',()=>{
  const mutations=[h=>h.context.inspectorOwner={},h=>h.context.selected={crew:h.s.crew[1].id},h=>h.inspector.contains=()=>false,h=>h.deckView.matches=()=>false,h=>h.button.disabled=true,h=>h.c.y++];
  for(const mutate of mutations){const h=clickHarness();mutate(h);h.click();assert.equal(h.calls.length,0);}
});

test('bedside water labels retain native job controls and escape patient identity in markup',()=>{
  const f=patient();f.c.id='crew-\"><img src=x>';const html=hydrationCareDetails(f.s,f.c);assert.match(html,/data-patient="crew-&quot;&gt;&lt;img src=x&gt;"/);assert.doesNotMatch(html,/<img src=x/);
  const job={id:'job-water',kind:'hydrate',cost:{water:.25},materials:{water:.25},sources:[],work:4,remaining:2,priority:3,missingFood:0,blockedReason:null};
  const details=jobDetails(job);assert.match(details,/Bedside water · 50% complete/);assert.match(details,/0.25 water/);assert.match(details,/Cancel order/);assert.match(details,/data-action="priority"/);assert.doesNotMatch(details,/>hydrate ·/);
});
