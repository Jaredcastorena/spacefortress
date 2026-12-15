import {
  demoElements, reactorDemoElements, TOOLS, DEVICES, cellAt, pressure, temperature, daylight,
  observeElements, actElements, ELEMENT_ACTIONS, recordingStart, recordingStop, recordingStatus, recordingExport
} from './elements.js'
import { labArt } from './lab-art.js'

const $ = id => document.getElementById(id)
const canvas = $('elements')
const ctx = canvas.getContext('2d')
let state = demoElements()
let tool = 'erase'
let running = false
let selected = null
let view = 'materials'
let pointer = null
let lastPaint = null

const labels = {
  wall: 'Wall', door: 'Door', erase: 'Erase', air: 'Air', vacuum: 'Empty air', water: 'Water',
  fuel: 'Fuel', ignite: 'Ignite', vent: 'Vent', seal: 'Seal vent', wire: 'Wire', solar: 'Solar',
  generator: 'Generator', reactor: 'Reactor', radiator: 'Radiator', battery: 'Battery',
  pump: 'Pump', fan: 'Fan', heater: 'Heater', toggle: 'Switch', inspect: 'Inspect'
}
const hints = {
  door: 'Install a closed manual door, including in an existing wall. Switch opens it. Closed doors retain contents and block air, water and heat.',
  wire: 'Exposed wires connect orthogonally. Wet wiring draws fault current and heats up.',
  solar: 'Solar produces 12 power in daylight. Darkness begins at tick 160 of each 240-tick cycle.',
  generator: 'A compact generator supplies 16 power per tick from a finite 20-unit fuel charge.',
  reactor: 'A reactor supplies up to 40 power, burns finite fuel and makes waste heat. Inspect to set output. At 120°C it trips. Cool to 60°C before resetting.',
  radiator: 'A passive radiator rejects up to 32 heat from its cell and open neighbors per tick. It needs near-vacuum (pressure ≤ 0.05). Air blocks cooling.',
  battery: 'A battery stores 100 energy, charging or discharging up to 8 per tick.',
  pump: 'A powered pump uses 3 power to lift water from the cell below into the cell above.',
  fan: 'A powered fan uses 2 power to transfer air from its left cell to its right cell.',
  heater: 'A powered heater uses 4 power to create heat. Hot fuel can ignite.',
  water: 'Water falls, levels out, cools hot cells, and suppresses flame above 0.1 depth.',
  fuel: 'Add combustible fuel. Ignition requires oxygen. Fuel alone does not create a fire.',
  vacuum: 'Remove the gas here once. A vent continually drains material to space.',
  vent: 'An open connection to space drains arriving air, water, smoke and heat.',
  seal: 'Close a vacuum outlet without building a solid wall.',
  ignite: 'Ignite fuel where oxygen is available and water depth is below 0.1.',
  air: 'Add one unit of breathing mix with 21% oxygen and 79% inert gas.',
  wall: 'Build an impermeable wall. Existing contents and equipment are removed as a recorded edit.',
  erase: 'Remove a wall or equipment to open a breach. Existing gas and water remain.',
  toggle: 'Open or close a door, or switch an electrical device on/off.',
  inspect: 'Select a cell to see its contents, circuit and controls. Select Inspect again to return to painting.'
}
const groups = {
  Structure: ['wall', 'door', 'erase', 'vent', 'seal', 'toggle'],
  Matter: ['air', 'vacuum', 'water', 'fuel', 'ignite'],
  Power: ['wire', 'solar', 'generator', 'reactor', 'radiator', 'battery'],
  Devices: ['pump', 'fan', 'heater']
}
for (const element of document.querySelectorAll('[data-symbol]')) {
  element.innerHTML = labArt(element.dataset.symbol)
}

function selectGroup(name) {
  for (const button of $('groups').children) {
    button.setAttribute('aria-pressed', String(name === button.textContent))
  }
  for (const panel of $('tools').children) {
    panel.classList.toggle('current', name === panel.dataset.group)
  }
}

for (const [name, brushes] of Object.entries(groups)) {
  const button = document.createElement('button')
  button.textContent = name
  button.onclick = () => selectGroup(name)
  $('groups').append(button)
  const panel = document.createElement('section')
  panel.dataset.group = name
  panel.innerHTML = `<h3>${name}</h3><div class="brushes">${brushes.map(id =>
    `<button data-tool="${id}" data-simulation-action="cell.paint" title="${hints[id]}">${labArt(id)}${labels[id]}</button>`
  ).join('')}</div>`
  $('tools').append(panel)
}
selectGroup('Structure')

function updateBrush() {
  for (const button of $('tools').querySelectorAll('[data-tool]')) {
    button.classList.toggle('active', tool === button.dataset.tool)
    button.setAttribute('aria-pressed', String(tool === button.dataset.tool))
  }
  const id = $('details').hidden ? tool : 'inspect'
  $('tool-icon').innerHTML = labArt(id)
  $('tool-label').textContent = labels[id]
}
updateBrush()
$('tools').onclick = e => {
  const brush = e.target.closest('[data-tool]')
  if (!brush) return
  tool = brush.dataset.tool
  updateBrush()
  $('hint').textContent = hints[tool]
}

function act(id,args,source='player'){const r=actElements(state,id,args,source);if(!r.ok)$('hint').textContent=r.message;draw();return r;}
window.elementsLab=Object.freeze({actions:()=>structuredClone(ELEMENT_ACTIONS),definitions:()=>structuredClone({devices:DEVICES,tools:TOOLS}),observe:()=>observeElements(state),act:(id,args)=>{running=false;return act(id,args,'agent');},recording:{start:()=>recordingStart(state),stop:()=>recordingStop(state),status:()=>recordingStatus(state),export:()=>recordingExport(state)}});
const views=['materials','pressure','temperature','power'];

const legends = {
  materials: ['Gravity ↓', 'Fan →', 'Pump ↑', 'Edges vent to space'],
  pressure: [['#09121b', 'Vacuum'], ['#1d3b58', '1 nominal'], ['#c69f53', '3+ compressed']],
  temperature: [['#23415a', '20 °C'], ['#604d50', '70 °C ignition'], ['#ff6e23', '200 °C+']],
  power: [['#368962', 'Active'], ['#b58346', 'Blocked or tripped'], ['#cf5042', 'Short'], ['#617287', 'Idle']]
}
$('view').onclick=()=>{view=views[(views.indexOf(view)+1)%views.length];draw();};
$('device-control').onclick=()=>{const c=state.cells.find(c=>c.id===selected);if(c?.device)act('cell.paint',{x:c.x,y:c.y,tool:'toggle'});};
$('reactor-output').onchange=()=>{const c=state.cells.find(c=>c.id===selected);if(c?.device?.kind==='reactor')act('reactor.output',{x:c.x,y:c.y,percent:Number($('reactor-output').value)});};
$('reactor-reset').onclick=()=>{const c=state.cells.find(c=>c.id===selected);if(c?.device?.kind==='reactor')act('reactor.reset',{x:c.x,y:c.y});};
$('door-control').onclick=()=>{const c=state.cells.find(c=>c.id===selected);if(c?.door)act('door.set',{x:c.x,y:c.y,open:!c.door.open});};
$('play').onclick=()=>{running=!running;draw();};$('step').onclick=()=>{running=false;act('simulation.step',{ticks:1});};
function resetDemo() {
  const reactor = $('scenario').value === 'reactor'
  state = reactor ? reactorDemoElements() : demoElements()
  running = false
  selected = null
  pointer = null
  $('hint').textContent = reactor
    ? 'Inspect the radiator above the purple reactor. Switch it off to test overheating. Resetting clears the local recording.'
    : 'Fresh chamber. The previous lab recording was cleared. Your colony save is untouched.'
  draw()
}
$('reset').onclick=resetDemo;$('scenario').onchange=resetDemo;

function toggleInspector() {
  const inspecting = $('details').hidden
  $('details').hidden = !inspecting
  $('palette').hidden = inspecting
  $('details-toggle').setAttribute('aria-expanded', String(inspecting))
  if (!inspecting) $('details-toggle').focus({ preventScroll: true })
  pointer = null
  updateBrush()
  $('hint').textContent = hints[inspecting ? 'inspect' : tool]
  draw()
}
$('details-toggle').onclick = toggleInspector
$('close').onclick = toggleInspector
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('details').hidden) toggleInspector()
})
$('record').onclick=()=>{recordingStatus(state).active?recordingStop(state):recordingStart(state);draw();};
$('export').onclick=()=>{const data=recordingExport(state);if(!data){$('hint').textContent='Start a local recording first.';return;}const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:'application/x-ndjson'}));a.href=url;a.download='spacefortress-elements.ndjson';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};

function point(e) {
  const r = canvas.getBoundingClientRect()
  return cellAt(state, Math.floor((e.clientX - r.left) / r.width * state.width),
    Math.floor((e.clientY - r.top) / r.height * state.height))
}

// Inspect pins the chosen cell so crossing the chamber to reach its controls is safe.
function applyBrush(cell) {
  if (!cell) return
  selected = cell.id
  if (!$('details').hidden) return draw()
  if (pointer !== null && lastPaint === cell.id) return
  lastPaint = cell.id
  act('cell.paint', { x: cell.x, y: cell.y, tool })
}
canvas.onpointerdown = e => {
  if (pointer !== null || e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  pointer = e.pointerId
  lastPaint = null
  applyBrush(point(e))
}
canvas.onpointermove = e => {
  if (pointer === e.pointerId) applyBrush(point(e))
  else if (pointer === null && $('details').hidden) {
    const next = point(e)?.id
    if (next !== selected) {
      selected = next
      draw()
    }
  }
}
canvas.onlostpointercapture = canvas.onpointercancel = canvas.onpointerup = e => {
  if (pointer === e.pointerId) pointer = null
}
canvas.onkeydown = e => {
  if (e.altKey || e.metaKey || e.ctrlKey) return
  const current = state.cells.find(c => c.id === selected) ?? cellAt(state, 18, 11)
  const movement = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]
  if (movement) {
    e.preventDefault()
    selected = cellAt(state, current.x + movement[0], current.y + movement[1])?.id ?? current.id
    draw()
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    if (!e.repeat) applyBrush(current)
  }
}

// One small image per static sprite. The grid, fluid depth, connections and status
// overlays are drawn from the live cells at their original coordinates.
const size = 32
const art = new Map()
const ids = [...Object.keys(DEVICES).filter(k => k !== 'battery'),
  'batteryShell', 'wall', 'openDoor', 'door', 'ignite', 'outlet']
for (const id of ids) {
  const image = new Image()
  image.onload = () => {
    art.set(id, image)
    if (art.size === ids.length) draw()
  }
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(labArt(id))
}
function sprite(id, x, y, inset = 0) {
  if (art.has(id)) ctx.drawImage(art.get(id), x + inset, y + inset, size - 2 * inset, size - 2 * inset)
}

function fieldColor(c){
 if(c.wall)return '#526b77';
 if(view==='pressure'){const p=Math.min(3,pressure(c));return `hsl(${p<=1?210:210-(p-1)*85} 50% ${7+p/3*48}%)`;}
 if(view==='temperature'){const t=Math.min(1,Math.max(0,(temperature(c)-20)/180));return `rgb(${35+Math.round(t*220)},${65+Math.round(t*45)},${90-Math.round(t*55)})`;}
 if(view==='power')return c.short?'#b74035':c.powered||c.powerStatus==='radiating'?'#286d54':['brownout','wet_unpowered','tripped','atmosphere_blocked'].includes(c.powerStatus)?'#79582f':c.wire||c.device?'#354351':'#0a1720';
 const p = Math.min(1.5, pressure(c))
 return `rgb(${9 + Math.round(p * 18)}, ${16 + Math.round(p * 30)}, ${34 + Math.round(p * 33)})`
}

function drawWire(c, x, y) {
  const color = c.short ? '#ff7956' : c.powered ? '#80f8cf' : '#ffbd63'
  const neighbors = [[1,0], [-1,0], [0,1], [0,-1]].filter(
    ([dx, dy]) => cellAt(state, c.x + dx, c.y + dy)?.wire)
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const [dx, dy] of neighbors) {
    ctx.moveTo(x + 16, y + 16)
    ctx.lineTo(x + 16 + dx * 16, y + 16 + dy * 16)
  }
  ctx.lineWidth = 8
  ctx.strokeStyle = '#10192c'
  ctx.stroke()
  ctx.lineWidth = 4
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.fillStyle = color
  ctx.fillRect(x + 12, y + 12, 8, 8)
  ctx.fillStyle = '#52372e'
  ctx.fillRect(x + 14, y + 14, 4, 4)
}

function drawCell(c) {
  const x = c.x * size, y = c.y * size
  ctx.fillStyle = fieldColor(c)
  ctx.fillRect(x, y, size - 1, size - 1)
  if (c.wall) sprite('wall', x, y, -1)
  if (view === 'materials' && c.heat > 1) {
    ctx.fillStyle = `rgba(235,106,43,${Math.min(.65,c.heat/200)})`
    ctx.fillRect(x, y, size, size)
  }
  if (view === 'materials' && c.smoke > .001) {
    ctx.fillStyle = `rgba(163,151,160,${Math.min(.7,c.smoke*3)})`
    ctx.fillRect(x + 2, y + 2, size - 4, size - 4)
  }
  if (c.water > 0) {
    const depth = c.water * (view === 'materials' ? size : 5)
    ctx.fillStyle = '#398dede0'
    ctx.fillRect(x, y + size - depth, size - 1, depth)
    ctx.fillStyle = '#84eeff'
    ctx.fillRect(x, y + size - depth, size - 1, Math.min(depth, 2))
  }
  if (c.fuel > 0) {
    ctx.fillStyle = '#bc744b'
    ctx.fillRect(x + 3, y + 22, 26, 8)
    ctx.fillStyle = '#ffcc87'
    ctx.fillRect(x + 3, y + 22, 26, 2)
  }
  if (c.vent && !c.wall) sprite('outlet', x, y)
  if (c.wire) drawWire(c, x, y)
  if (c.device) {
    ctx.globalAlpha = c.device.enabled ? 1 : .45
    const inset = view === 'power' ? 4 : 0
    if (c.device.kind === 'battery') {
      sprite('batteryShell', x, y, inset)
      const scale = (size - 2 * inset) / size
      const level = 16 * c.device.charge / DEVICES.battery.capacity
      ctx.fillStyle = '#70e1b0'
      ctx.fillRect(x + inset + 11 * scale, y + inset + (26 - level) * scale, 10 * scale, level * scale)
    } else {
      sprite(c.device.kind, x, y, inset)
    }
    ctx.globalAlpha = 1
    if (c.device.tripped || c.powered || c.short) {
      ctx.fillStyle = c.short || c.device.tripped ? '#ff7454' : '#6affb9'
      ctx.fillRect(x + 24, y + 1, 7, 7)
    }
  }
  if (c.door) sprite(c.door.open ? 'openDoor' : 'door', x, y)
  if (c.fire) sprite('ignite', x, y)
  if (c.id === selected) {
    ctx.strokeStyle = '#84eeff'
    ctx.lineWidth = 3
    ctx.strokeRect(x + 1.5, y + 1.5, size - 3, size - 3)
  }
}

function draw() {
  if (canvas.width !== state.width * size) canvas.width = state.width * size
  if (canvas.height !== state.height * size) canvas.height = state.height * size
  ctx.fillStyle = '#19273e'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  for (const cell of state.cells) drawCell(cell)
  if ($('view-label').textContent.toLowerCase() !== view || !$('legend').children.length) {
    $('view-label').textContent = view[0].toUpperCase() + view.slice(1)
    $('view').dataset.view = view
    $('legend').innerHTML = legends[view].map(item => Array.isArray(item)
      ? `<span><i style="background:${item[0]}"></i>${item[1]}</span>`
      : `<span>${item}</span>`).join('')
  }
  const day = daylight(state)
  if ($('play').dataset.running !== String(running)) {
    $('play').dataset.running = String(running)
    $('play-icon').innerHTML = labArt(running ? 'pause' : 'run')
    $('play-label').textContent = running ? 'Pause' : 'Run'
  }
  $('status').dataset.night = String(!day)
  $('status').innerHTML = `${labArt(day ? 'day' : 'night')}${running ? 'Running' : 'Paused'} · ${day ? 'Daylight' : 'Night'} · Tick ${state.tick}`
  const c = state.cells.find(c => c.id === selected)
  $('coordinates').textContent = c ? `X ${c.x}  Y ${c.y}` : `${state.width} × ${state.height}`
  $('door-control').hidden=!c?.door;$('door-control').textContent=c?.door?.open?'Close door':'Open door';$('door-control').setAttribute('aria-pressed',String(!!c?.door?.open));$('inspector').dataset.entity=c?.id||'';$('inspector').textContent=c?`${c.id}\nPressure  ${pressure(c).toFixed(3)}\nOxygen    ${c.oxygen.toFixed(3)}\nCO₂       ${c.co2.toFixed(3)}\nWater     ${c.water.toFixed(3)}\nSmoke     ${c.smoke.toFixed(3)}\nHeat      ${temperature(c).toFixed(1)} °C\nFuel      ${c.fuel.toFixed(2)}\n${c.door?`Door: ${c.door.open?'open':'sealed'}\n`:''}${c.device?`${c.device.kind}: ${c.device.enabled?'enabled':'off'}\nPower: ${c.powerStatus.replaceAll('_',' ')}${c.device.kind==='battery'?`\nCharge: ${c.device.charge.toFixed(1)}`:''}${['generator','reactor'].includes(c.device.kind)?`\nFuel remaining: ${c.device.fuel.toFixed(3)}`:''}${c.device.kind==='reactor'?`\nSpent fuel: ${c.device.waste.toFixed(3)}\nOutput: ${c.device.output}%\nShutdown: ${c.device.tripped?'latched — cool to 60°C, then reset':'armed at 120°C'}`:''}`:''}`:'Select a cell to inspect it.';
 $('device-control').hidden=!c?.device;$('device-control').setAttribute('aria-pressed',String(!!c?.device?.enabled));$('device-control').textContent=c?.device?.enabled?'Switch device off':'Switch device on';
 $('reactor-controls').hidden=c?.device?.kind!=='reactor';
 if(c?.device?.kind==='reactor'){
  if(document.activeElement!==$('reactor-output'))$('reactor-output').value=String(c.device.output);
  $('reactor-reset').disabled=!c.device.tripped||temperature(c)>DEVICES.reactor.resetTemperature;
 }
 const circuit=c?.circuit&&state.circuits.find(n=>n.id===c.circuit);
 $('circuit').textContent=circuit?`${circuit.id} · tick ${circuit.tick}
Generation ${circuit.generation.toFixed(1)}
Demand     ${circuit.demand.toFixed(1)}
Supplied   ${circuit.used.toFixed(1)}
Unmet      ${circuit.unmet.toFixed(1)}
Stored     ${circuit.stored.toFixed(1)}
Charge / discharge  +${circuit.charged.toFixed(1)} / −${circuit.discharged.toFixed(1)}
Curtailed  ${circuit.curtailed.toFixed(1)}${state.powerDirty?'\nEdited: step to recalculate.':''}`:state.powerDirty?'Step to calculate circuit conditions.':'Select a wire or device to inspect its circuit.';
 const r = recordingStatus(state)
 $('record').textContent = r.active ? 'Stop recording' : 'Start new recording'
 $('record-status').dataset.active = String(r.active)
 $('record-status').textContent = `${r.active ? 'Recording' : r.reason} · ${r.records} records · local only`
 $('events').textContent=state.events.slice(-9).reverse().map(e=>`${e.tick}: ${e.id}\n${e.entity||e.from||''}`).join('\n')+`\n\nHistory omitted: ${state.eventsDropped} older events. Recording captures events until its explicit limit.`;
}
window.addEventListener('error',e=>{running=false;document.body.dataset.runtimeError=e.message;});
setInterval(()=>{if(running)act('simulation.step',{ticks:1},'simulation');},125);draw();
