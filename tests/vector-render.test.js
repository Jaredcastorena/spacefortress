import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Renderer, projectTile } from '../src/render.js';
import { structureURL, vectorSprite, stamp } from '../src/vector-art.js';
import { BUILDINGS, RESOURCES } from '../src/data.js';
import { step } from '../src/geometry.js';
import { emptyGas } from '../src/gas-species.js';
import { icon, stockIcon } from '../src/interface-art.js';

function sprite(site,tile,cutaway=true) {
  let src;
  const renderer=Object.assign(Object.create(Renderer.prototype),{
    cutaway,ctx:{drawImage(image){src=image.src;},fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}},
  });
  renderer.structure(tile,...projectTile(tile.x,tile.y),{tick:0},null,site);
  return src;
}

test('cutaway follows nearby floor space on the viewed deck, even far from the map center',()=>{
  const site={size:8,tiles:Array.from({length:64},(_,i)=>({x:i%8,y:i>>3,z:0,terrain:'ground'}))};
  const wall=site.tiles[18];Object.assign(wall,{building:'wall',terrain:'floor',hp:100});
  const image=()=>sprite(site,wall), full=structureURL('wall'), low=structureURL('wall',{cutaway:true});
  assert.ok(full!==low && image()===full);
  const [x,y]=step(wall.x,wall.y,'nw'),behind=site.tiles[y*8+x];
  site.tiles.push({...behind,z:1,terrain:'floor'});
  assert.ok(image()===full);
  behind.terrain='floor';
  assert.ok(image()===low);
  assert.ok(sprite(site,wall,false)===full);
});

test('network sprites distinguish open from shut without changing the underlying valve',()=>{
  for(const [building,field] of [['gasPipe','pipe'],['waterPipe','waterPipe'],['gasTank','gasStore'],['gasReservoir','gasStore'],['waterReservoir','waterStore']]){
    const t={building,x:2,y:2,hp:100,[field]:{open:true,water:0,gas:emptyGas(),smoke:0}};
    const open=sprite(null,t);assert.equal(t[field].open,true);
    t[field].open=false;
    const closed=sprite(null,t);assert.equal(t[field].open,false);
    assert.ok(open!==closed && open===structureURL(building,{open:true}) && closed===structureURL(building,{open:false}),building);
  }
});

test('every plan and every HUD glyph resolves to original local SVG geometry',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const controls=[...html.matchAll(/data-icon="([^"]+)"/g)].map(m=>icon(m[1]));
  assert.ok(controls.length>20);
  const models=Object.keys(BUILDINGS).map(id=>decodeURIComponent(structureURL(id)));
  assert.equal(new Set(models).size,models.length);
  for(const body of [...models,...controls,...RESOURCES.map(stockIcon)]) {
    assert.ok(body.includes('<svg') && /<(?:path|rect|ellipse|circle)\b/.test(body));
    assert.ok(!/(undefined|NaN|<script|<image|href=)/i.test(body));
  }
});

test('shared sprite cache reuses decoded art and skips incomplete and failed loads',()=>{
  const sprite=vectorSprite('test:pending','0 0 1 1',()=>'<rect width="1" height="1"/>');
  assert.equal(sprite,vectorSprite('test:pending','0 0 1 1',()=>assert.fail('cache miss')));
  const draws=[],ctx={drawImage(...args){draws.push(args);}};
  stamp(ctx,{complete:false},0,0,1,1);
  stamp(ctx,{complete:true,naturalWidth:0},0,0,1,1);
  stamp(ctx,sprite,10,15,3,4);
  assert.deepEqual(draws,[[sprite,10,15,3,4]]);
});

test('map pans reuse intrinsic surfaces, evict by pixels, and keep vector export intact',()=>{
  const baked=[],draws=[];
  const doc={createElement(tag){
    assert.equal(tag,'canvas');
    return {getContext(){return {drawImage(image){baked.push(image);}};}};
  }};
  const ctx={canvas:{ownerDocument:doc},drawImage(...args){draws.push(args);}};
  // Fake canvas objects allocate no pixels. Two source images fit the budget.
  const [a,b,c]=['a','b','c'].map(id=>({id,naturalWidth:2048,naturalHeight:2048,complete:true}));
  stamp(ctx,a,10,15,68,42);
  stamp(ctx,b,30,55,68,42);
  stamp(ctx,a,70,85,34,21);
  assert.equal(draws[0][0],draws[2][0]);
  assert.deepEqual(draws[2].slice(1),[70,85,34,21]);
  assert.deepEqual([draws[0][0].width,draws[0][0].height],[2048,2048]);
  stamp(ctx,c,0,0,68,42);
  stamp(ctx,b,0,0,68,42);
  assert.deepEqual(baked,[a,b,c,b]);
  const huge={naturalWidth:4096,naturalHeight:4096,complete:true};
  stamp(ctx,huge,0,0,8,8);
  assert.equal(draws.at(-1)[0],huge);
  stamp({drawImage:ctx.drawImage},b,1,2,3,4);
  assert.equal(draws.at(-1)[0],b);
});
