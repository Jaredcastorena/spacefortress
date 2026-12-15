import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/simulation.js';
import { Renderer, projectTile } from '../src/render.js';

test('keyboard target keeps its outline at both zoom limits and never leaks to another floor',()=>{
  const s=createGame(74219),site=s.sites.surface,strokes=[];
  const cursor={x:8,y:9,z:0,keyboard:true};
  const camera=Object.assign(Object.create(Renderer.prototype),{
    w:390,h:782,dpr:2,hover:cursor,ctx:new Proxy({
      stroke(){strokes.push([this.strokeStyle,this.lineWidth*camera.zoom]);}
    },{get:(o,k)=>o[k]??(()=>{})})
  });
  for(const zoom of [camera.minimumZoom(site),2.2]){
    camera.zoom=zoom;
    camera.focus(site,cursor);
    strokes.length=0;
    camera.draw(s,'surface','inspect',null);
    const outline=strokes.slice(-2);
    assert.deepEqual(outline.map(([color])=>color),['#0f1627','#ffca6f']);
    assert.ok(Math.abs(outline[0][1]-5)<1e-9 && Math.abs(outline[1][1]-2)<1e-9);
    strokes.length=0;
    camera.draw(s,'surface','inspect',null,1);
    assert.ok(!strokes.some(([color])=>color==='#ffca6f'));
  }
});

test('frame grouping keeps stack order and follows crew and carried remains on the next draw', () => {
  const s = createGame(74219), site = s.sites.surface;
  const [a,b,upper,away] = s.crew;
  const start = {x:a.x, y:a.y}, end = {x:b.x, y:b.y};
  s.crew = [a,b,upper,away];
  Object.assign(b,start);
  Object.assign(upper,start,{z:1});
  Object.assign(away,start,{site:'wreck'});
  const animal = s.creatures[0];
  s.creatures = [animal];
  animal.health = 0;
  animal.death = {disposition:'fresh',owner:{kind:'crew',crew:b.id}};

  const draws = [];
  let projections = 0;
  const renderer = Object.assign(Object.create(Renderer.prototype), {
    w:800,h:600,dpr:1,zoom:1,
    ctx:new Proxy({
      drawImage(image,x,y,w,h) {
        if (w!==38 || h!==52) return;
        const crew = s.crew.find(p=>image.src.includes(encodeURIComponent(p.color)));
        draws.push([crew?.id,x,y]);
      },
    }, {get:(o,k)=>o[k]??(()=>{})}),
    carcassSprite(c,x,y) { draws.push([c.id,x,y]); },
    project(x,y) { projections++; return projectTile(x,y); },
  });
  renderer.focus(site,start);
  const draw = () => {
    draws.length = projections = 0;
    renderer.draw(s,'surface','inspect',null);
    assert.equal(projections,site.tiles.length,'one projection per hex without overlays');
  };
  const [x,y] = projectTile(start.x,start.y), [u,v] = projectTile(end.x,end.y);
  draw();
  assert.deepEqual(draws,[[animal.id,x,y],[a.id,x-19,y-48],[b.id,x-19,y-48]]);
  Object.assign(b,end);
  draw();
  assert.deepEqual(draws,[[a.id,x-19,y-48],[animal.id,u,v],[b.id,u-19,v-48]]);
});
