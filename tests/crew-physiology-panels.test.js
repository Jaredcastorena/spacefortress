import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { executeAction } from '../src/controls.js';
import { physiologyStatus } from '../src/crew-physiology.js';
import { crewDetails, crewPhysiologyDetails } from '../src/crew-panels.js';
import { recruitmentDetails } from '../src/population-panels.js';
import { Renderer } from '../src/render.js';
import { crewArt } from '../src/sprites.js';
import { structureArt } from '../src/structure-art.js';
import { svgURL, structureBox } from '../src/vector-art.js';

const profiles=[
  ['crest','Crestkin',5,4],['mantid','Kettari',6,3],['cyclops','Lenskin',5.5,3.5],
  ['frond','Frondkin',4,5],['moth','Dustwing',6.5,2.5],['amphibian','Reedkin',3.5,5.5],['cephalid','Coilkin',4.5,4.5],
];
function assertPreview(html,[id,name,food,water],profile='native') {
  assert.ok(html.includes(`data-species-id="${id}" data-needs-profile="${profile}"`));
  assert.ok(html.includes(`<dt>Species</dt><dd>${name}</dd>`));
  assert.ok(html.includes(`<dt>Fed decrease</dt><dd>${food} points / 100 local ticks</dd>`));
  assert.ok(html.includes(`<dt>Hydration decrease</dt><dd>${water} points / 100 local ticks</dd>`));
}
const act=(s,id,args={})=>{const result=executeAction(s,id,args);assert.equal(result.ok,true,result.message);return result;};

test('crew inspectors show all seven species and exact need-point rates without changing state',()=>{
  const s=createGame(115),before=JSON.stringify(s);
  for(const [i,profile] of profiles.entries()) {
    const html=crewDetails(s.crew[i],'Surface',s.crew);
    assertPreview(html,profile);assert.match(html,/pause during shuttle transit/);
    assert.doesNotMatch(crewPhysiologyDetails(s.crew[i]),/<button|<form|<dialog/);
  }
  assert.equal(JSON.stringify(s),before);
});

test('legacy crew retain earlier meter rates while showing their persistent species',()=>{
  const s=createGame(115),c=s.crew[0];Object.assign(c,{speciesId:'moth',needsProfile:'legacy'});
  const before=JSON.stringify(s),html=crewDetails(c,'Remote floor 2',s.crew);
  assertPreview(html,['moth','Dustwing',5,4],'legacy');assert.match(html,/Individual rates/);
  assert.equal(JSON.stringify(s),before);
});

test('collapsed offered and inbound recruitment previews retain the same native species before acceptance',()=>{
  const s=createGame(115);act(s,'population.contact');const offer=s.population.offer,identity=physiologyStatus(offer);
  for(const phase of ['offered','inbound']) {
    const before=JSON.stringify(s),html=recruitmentDetails(s);
    assertPreview(html,profiles.find(p=>p[0]===identity.speciesId));
    assert.match(html,/<details [^>]*data-recruitment>/);assert.doesNotMatch(html,/<details [^>]*\bopen(?:[ >])/);
    assert.equal(recruitmentDetails(s,'wreck'),'');assert.equal(JSON.stringify(s),before);
    if(phase==='offered') {
      assert.ok(html.indexOf('data-crew-physiology')<html.indexOf('data-action="recruit-accept"'));
      act(s,'population.respond',{offer:offer.id,accept:true});
    }
  }
  assert.equal(s.population.offer.speciesId,identity.speciesId);assert.equal(s.population.offer.needsProfile,'native');
});

test('legacy recruitment preview respects saved identity and escaped candidate text',()=>{
  const s=createGame(115);act(s,'population.contact');
  Object.assign(s.population.offer,{speciesId:'amphibian',needsProfile:'legacy',name:'<img src=x>',role:'<script>bad</script>'});
  const before=JSON.stringify(s),html=recruitmentDetails(s);
  assertPreview(html,['amphibian','Reedkin',5,4],'legacy');assert.match(html,/Individual rates/);
  assert.doesNotMatch(html,/<img|<script>/);assert.match(html,/&lt;img src=x&gt;/);assert.equal(JSON.stringify(s),before);
});

// Capture the actual image URLs at the canvas boundary, including the carried cot.
function drawCrew(crew,helpers=[]) {
  const s=createGame(),sprites=[],rotations=[],cots=[];
  s.crew=[...crew,...helpers];
  const cot=svgURL(structureBox,structureArt('medicalCot'));
  const ctx=new Proxy({
    drawImage(image,x,y,w,h) {
      if(w===38&&h===52)sprites.push(image.src);
      if(image.src===cot)cots.push([x,y,w,h]);
    },
    rotate:angle=>rotations.push(angle)
  },{get:(target,key)=>target[key]??(()=>{})});
  const renderer=Object.assign(Object.create(Renderer.prototype),{
    ctx,w:800,h:560,dpr:1,zoom:1,pan:{x:0,y:0},cutaway:true
  });
  renderer.focus(s.sites.surface,crew[0]);
  renderer.draw(s,'surface','inspect',null);
  return {sprites,rotations,cots,anchor:renderer.project(crew[0].x,crew[0].y)};
}
function renderCrew() {
  return profiles.map(([speciesId],i)=>({id:`crew-${20+i}`,name:`Person ${i}`,speciesId,needsProfile:'native',health:100,oxygen:100,medical:{injury:0},color:`#abcde${i}`,job:i%2?'job-1':null,site:'surface',x:2,y:3}));
}
function assertCrewImages(result,crew,anatomies,working) {
  assert.equal(result.sprites.length,crew.length);
  for(const [i,c] of crew.entries()) {
    const expected=svgURL('0 0 38 52',crewArt(c.color,anatomies[i],working&&!!c.job));
    assert.ok(result.sprites[i]===expected,`Incorrect image for ${c.id} (${anatomies[i]})`);
  }
}

test('seven crew silhouettes stay distinct in matching gear and local save colors cannot inject markup',()=>{
  const bodies=profiles.map(([id])=>crewArt('#abc123',id));
  assert.equal(new Set(bodies).size,profiles.length);
  for(const [i,[id]] of profiles.entries()) {
    assert.ok(bodies[i].includes('#abc123'));
    assert.ok(bodies[i]!==crewArt('#abc123',id,true));
    assert.doesNotMatch(crewArt('"><script/>',id),/<script|<image|href=/i);
  }
});

test('upright art follows persisted species through roster, color, ID and work changes',()=>{
  const crew=renderCrew().reverse(),before=JSON.stringify(crew),result=drawCrew(crew);
  assertCrewImages(result,crew,crew.map(c=>c.speciesId),true);
  assert.equal(result.rotations.length,0);assert.equal(JSON.stringify(crew),before);
});

test('dependent, carried and dead crew use the same seven species art identities',()=>{
  const crew=renderCrew();for(const [i,c] of crew.entries()){c.medical.injury=65;if(i%2)c.health=0;}
  const helpers=[{rescue:{carrying:true,patient:crew[0].id}}],before=JSON.stringify({crew,helpers}),result=drawCrew(crew,helpers);
  assertCrewImages(result,crew,crew.map(c=>c.speciesId),false);
  assert.equal(result.rotations.filter(angle=>angle===Math.PI/2).length,7);
  const [x,y]=result.anchor;
  assert.deepEqual(result.cots,[[x+19-40,y+8-60,80,82]]);
  assert.equal(JSON.stringify({crew,helpers}),before);
});

test('read-only render inputs without saved species preserve the earlier ID-based bodies',()=>{
  const crew=renderCrew();for(const [i,c] of crew.entries()){c.id=`crew-${i}`;delete c.speciesId;delete c.needsProfile;if(i%2)c.health=0;}
  const before=JSON.stringify(crew),result=drawCrew(crew.reverse());
  assertCrewImages(result,crew,profiles.map(p=>p[0]).reverse(),false);
  crew.reverse();assert.equal(JSON.stringify(crew),before);
});
