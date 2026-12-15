// Included only in the disposable loopback QA page. Share one bounded fixture
// between the two frames, including a possible failure to build the stairs.
let deckFixture;

async function checkMapNavigation({w, doc, find, check}) {
  const world = find('#world'), cursor = find('#hex-readout'), panel = find('#right-drawer');
  const key = (key, repeat=false) => doc.activeElement.dispatchEvent(
    new w.KeyboardEvent('keydown', {key, repeat, bubbles:true, cancelable:true}));
  const inspecting = () => panel.classList.contains('open') && panel.dataset.panel === 'inspect';
  const tile = () => find('#inspector .eyebrow').textContent.trim();
  world.focus();
  key('1');
  key('Enter');
  const center = cursor.dataset.tile;
  check(!cursor.hidden && !!center && !inspecting(), 'First Enter did not preview a hex');
  key('w');
  check(cursor.dataset.tile !== center, 'Keyboard cursor did not move');
  key('x');
  check(cursor.dataset.tile === center, 'Opposite hex steps did not return to center');
  key('Enter', true);
  check(!inspecting(), 'Key repeat selected a hex');
  key('Enter');
  check(inspecting() && cursor.hidden, 'Enter did not inspect the highlighted hex');
  const selected = tile();
  const [, , x, y] = center.split(':');
  check(selected === `TILE ${x} / ${y} / 0`, 'Cursor and inspected coordinates differ');
  key('Escape');
  check(!inspecting() && doc.activeElement === world, 'Escape did not return focus to the map');

  // Synthetic contacts cannot own native pointer capture. Exercise the real
  // map event handlers in this disposable frame only. This is not device QA.
  const box = world.getBoundingClientRect();
  function touch(type, dx=0, id=51) {
    world.dispatchEvent(new w.PointerEvent('pointer'+type, {
      pointerId:id, isPrimary:id===51, pointerType:'touch', button:0,
      clientX:box.x+box.width/2+dx, clientY:box.y+box.height/2, bubbles:true
    }));
  }
  world.setPointerCapture = () => {};
  try {
    touch('down'); touch('cancel'); touch('up');
    check(!inspecting(), 'Cancelled contact selected a hex');
    touch('down'); touch('down', 20, 52); touch('up', 20, 52); touch('up');
    check(!inspecting(), 'Two contacts selected a hex');
    touch('down'); touch('up', 34);
    check(!inspecting(), 'Travel on release selected a hex');
    touch('down'); touch('up', 3);
    check(inspecting() && tile() === selected, 'Keyboard and synthetic touch selected different hexes');
  } finally {
    delete world.setPointerCapture;
  }
  key('Escape');
  key('Home');

  // Report the observed distribution during a fixed pan, without assuming a
  // particular display refresh rate. Both frames share one headless window.
  const intervals = [];
  let last;
  for (let i=0; i<=32; i++) {
    const now = await new Promise(resolve => w.requestAnimationFrame(resolve));
    if (i) intervals.push(now-last);
    if (i<32) key(i<16 ? 'ArrowRight' : 'ArrowLeft');
    last = now;
  }
  key('Home');
  intervals.sort((a,b)=>a-b);
  const ms = n => +intervals[n].toFixed(2);
  return {scenario:'paused pan', samples:intervals.length, medianMs:+((intervals[15]+intervals[16])/2).toFixed(2),
    p95Ms:ms(30), maxMs:ms(31)};
}

async function makeDeckFixture() {
  const [{createGame, step, serialize}, {executeAction}, {refreshPower}] = await Promise.all([
    import('/src/simulation.js'), import('/src/controls.js'), import('/src/power.js')
  ]);
  const state = createGame(74219), site = state.sites.surface;
  // Match the deck UI test's isolated builder and idle machines. The colony
  // must supply the materials and finish the actual construction order.
  for (const crew of state.crew) {
    for (const labor in crew.labors) crew.labors[labor] = false;
    crew.life.policy = 'work';
  }
  state.crew[0].labors.construction = true;
  for (const tile of site.tiles) if (tile.machine) tile.machine.enabled = false;
  refreshPower(state, site);
  const landing = site.tiles.find(t => t.terrain === 'floor' && !t.building && !t.drop && !t.pipe && !t.waterPipe);
  if (!landing) throw Error('No landing for the stairwell fixture');
  const {x,y,z} = landing;
  const order = executeAction(state, 'job.order', {site:site.id,x,y,z,kind:'build',building:'stairwell'});
  if (!order.ok) throw Error('Stairwell order rejected: ' + order.message);
  const pending = () => state.jobs.some(job => job.id === order.job);
  for (let i = 0; i < 100 && pending(); i++) step(state);
  if (pending() || !site.verticalLinks.some(link => link.upper.z === 1))
    throw Error('Stairwell incomplete at tick ' + state.tick);
  return {contents:serialize(state), tick:state.tick};
}

async function checkDeckNavigation({w,doc,find,check,reachable,waitFor}) {
  const fixture = await (deckFixture ??= makeDeckFixture());
  const input = find('#save-file'), world = find('#world');
  // Let the Import button remember the paused speed. Supply the selected
  // file in memory instead of displaying the operating system file picker.
  input.addEventListener('click', e => e.preventDefault(), {once:true});
  find('#import').click();
  const transfer = new w.DataTransfer();
  transfer.items.add(new w.File([fixture.contents], 'stairs.json', {type:'application/json'}));
  input.files = transfer.files;
  input.dispatchEvent(new w.Event('change', {bubbles:true}));
  if (!await waitFor(() => !input.files.length && doc.querySelector('#floor-list [data-floor="1"]'), 5000))
    throw Error('Could not load the two-floor colony: ' + find('#toast').textContent);

  const sample = doc.createElement('canvas');
  sample.width = sample.height = 24;
  const ctx = sample.getContext('2d', {willReadFrequently:true});
  async function pixels() {
    await new Promise(resolve => w.requestAnimationFrame(resolve));
    ctx.drawImage(world, 0, 0, 24, 24);
    return new Uint32Array(ctx.getImageData(0, 0, 24, 24).data.buffer);
  }
  function select(z, key) {
    if (key) {
      world.focus();
      world.dispatchEvent(new w.KeyboardEvent('keydown', {key,code:key,bubbles:true,cancelable:true}));
    } else {
      reachable('#floor-label').click();
      reachable(`#floor-list [data-floor="${z}"]`).click();
    }
    check(!find('#floor-menu').open && find('#floor-label').textContent === 'Floor ' + z &&
      find('#floor-list [aria-pressed="true"]').dataset.floor === String(z),
      (key || 'Floor menu') + ' did not select floor ' + z);
  }
  const lower = await pixels();
  select(1);
  const upper = await pixels();
  check(upper.some((pixel,i) => pixel !== lower[i]), 'Both installed floors rendered identically');
  select(0, 'PageDown');
  select(1, 'PageUp');
  select(0);
  check(find('[data-speed="0"]').getAttribute('aria-pressed') === 'true' &&
    w.spacefortress.observe().tick === fixture.tick, 'Floor navigation advanced the paused simulation');
  world.focus();
  world.dispatchEvent(new w.KeyboardEvent('keydown', {key:'Enter',bubbles:true,cancelable:true}));
  check(!find('#hex-readout').hidden, 'Keyboard cursor unavailable after import');
}
