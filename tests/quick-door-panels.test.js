import test from 'node:test';
import assert from 'node:assert/strict';
import { doorDetails } from '../src/atmosphere-panels.js';

const door={building:'door',x:2,y:4,z:1,hp:100,doorMode:'auto',doorUntil:0};
const modeButtons=html=>html.match(/<button data-action="door"[^>]*>[^<]*<\/button>/g) || [];

test('pressure door inspector offers Quick seal and highlights only the current mode',()=>{
  const modes=['auto','quick','open','closed'];
  for (const doorMode of modes) {
    const html=doorDetails({...door,doorMode},10);
    const buttons=modeButtons(html);
    assert.equal(buttons.length,modes.length);
    for (const mode of modes) {
      const button=buttons.find(b=>b.includes(`data-door-mode="${mode}"`));
      assert.ok(button);
      assert.ok(button.includes(`aria-pressed="${mode===doorMode}"`));
      assert.equal(button.includes('class="active"'),mode===doorMode);
      assert.doesNotMatch(button,/disabled/);
      if (mode==='quick') assert.match(button,/>Quick seal<\/button>/);
    }
  }
});

test('Quick seal explains venting and still shows the current door state and seal damage',()=>{
  const quick={...door,doorMode:'quick',hp:90,doorUntil:11};
  const html=doorDetails(quick,10);
  assert.match(html,/Quick seal closes as soon as the doorway clears/);
  assert.match(html,/let gas through while open/);
  assert.match(html,/Idle crew step out of Quick seal doors when a safe hex is free/);
  assert.match(html,/Open\. Gas can flow/);
  assert.match(doorDetails(quick,11),/Shut\. Damaged seals may leak/);
});

test('airlock ownership disables all four modes and keeps the controller link available',()=>{
  const controller={building:'airlockController',x:3,y:4,z:1,airlock:{binding:1,phase:'idle',cycle:0}};
  const owned={...door,doorMode:'closed',airlockOwner:{controller:'tile:surface:3:4:1',binding:1}};
  const html=doorDetails(owned,10,{id:'surface',tiles:[owned,controller]});
  const buttons=modeButtons(html);
  assert.equal(buttons.length,4);
  for (const button of buttons) assert.match(button,/\bdisabled\b/);
  assert.match(html,/data-door-mode="quick"/);
  assert.match(html,/data-airlock-owner/);
  assert.match(html,/<button data-action="inspect-outpost-tile"[^>]*data-z="1">Inspect airlock controller/);
});
