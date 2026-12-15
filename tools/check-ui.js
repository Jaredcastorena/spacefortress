// Used only in the loopback test page made by check_ui.py. A fresh, paused
// colony in each viewport keeps these interactions out of players' saves.
const {scene, report} = document.body.dataset;
const delay = ms => new Promise(done => setTimeout(done, ms));

async function waitFor(condition, limit = 2000) {
  const end = performance.now() + limit;
  while (!condition() && performance.now() < end) await delay(60);
  return condition();
}

async function probe(frame) {
  const w = frame.contentWindow, doc = frame.contentDocument;
  const result = {width:w.innerWidth, height:w.innerHeight, failures:[], checks:0};
  const check = (ok, message) => {
    result.checks++;
    if (!ok) result.failures.push(message);
  };
  const find = selector => {
    const node = doc.querySelector(selector);
    if (!node) throw Error('Missing ' + selector);
    return node;
  };
  function reachable(selector) {
    const el = find(selector);
    const r = el.getBoundingClientRect();
    const hit = doc.elementFromPoint(r.x+r.width/2, r.y+r.height/2);
    check(r.width && r.height && el.contains(hit), selector + ' center is covered or outside viewport');
    return el;
  }
  function fits(selector) {
    const el = find(selector), r = el.getBoundingClientRect();
    check(r.width && r.left >= -1 && r.right <= w.innerWidth+1 &&
      el.scrollWidth <= el.clientWidth+2, selector + ' extends horizontally');
  }
  function checkChamber() {
    // Drawing into the backing buffer can succeed even when CSS collapses it.
    const board = reachable('#elements').getBoundingClientRect();
    const box = find('.monitor').getBoundingClientRect();
    result.chamber = {width:Math.round(board.width), height:Math.round(board.height)};
    const available = Math.min(box.width, box.height * 36 / 22);
    check(board.width >= available - 40 && Math.abs(board.height - board.width * 22 / 36) < 2 &&
      board.left >= box.left && board.right <= box.right &&
      board.top >= box.top && board.bottom <= box.bottom, 'Lab chamber collapsed, distorted or clipped');
  }
  try {
    const ready = scene === 'lab' ? '#tools [data-tool]' : '#crew-list [data-crew]';
    await waitFor(() => doc.querySelector(ready));
    find(ready);
    const canvas = find(scene === 'lab' ? '#elements' : '#world');
    const sample = doc.createElement('canvas');
    sample.width = sample.height = 48;
    const ctx = sample.getContext('2d', {willReadFrequently:true});
    check(await waitFor(() => {
      if (!canvas.width || !canvas.height) return false;
      ctx.drawImage(canvas, 0, 0, 48, 48);
      result.canvasColors = new Set(new Uint32Array(ctx.getImageData(0, 0, 48, 48).data.buffer)).size;
      return result.canvasColors > 4;
    }), 'Canvas may be blank');
    if (scene === 'lab') {
      checkChamber();
      find('#groups button:nth-child(3)').click();
      const panel = find('[data-tool="solar"]');
      panel.scrollIntoView({block:'nearest',inline:'nearest'});
      reachable('[data-tool="solar"]').click();
      check(panel.getAttribute('aria-pressed') === 'true', 'Lab tool selection');
      fits('#palette');
      checkChamber();
    } else {
      fits('.topbar');
      fits('.orders');
      if (scene === 'navigation') {
        const context = {w,doc,find,check,reachable,waitFor};
        result.pacing = await checkMapNavigation(context);
        await checkDeckNavigation(context);
      } else if (scene === 'cycling') {
        reachable('#construction-menu').click();
        const material = find('#building-material').value;
        const open = selector => {
          find(selector).scrollIntoView({block:'center'});
          reachable(selector).click();
        };
        open('#material-chooser > summary');
        open('#material-chooser [data-panel-key="periodic-chart"] > summary');
        open('#material-chooser .thermal-trial > summary');
        const panel = find('#material-chooser .thermal-trial');
        await waitFor(() => panel.querySelector('tbody'));
        panel.scrollIntoView({block:'center'});
        const swing = reachable('.thermal-trial input[aria-label="Swing"]');
        reachable('.thermal-trial input[aria-label="Cycles"]');
        function sample(value) {
          swing.value = value;
          swing.dispatchEvent(new w.Event('input',{bubbles:true}));
          return find('.thermal-trial tbody tr').textContent;
        }
        check(sample(58).includes('Fatigue'), 'Missing repeated heat fatigue');
        check(sample(72).includes('Shock'), 'Missing shock fracture');
        check(sample(40).includes('51.6%'), 'Unexpected alloy condition after 10 cycles');
        check(find('#building-material').value === material, 'Preview changed the build material');
        check(panel.querySelectorAll('tbody svg').length === 4, 'Missing comparison bars');
        fits('.thermal-trial');
        fits('#left-drawer');
      } else if (scene === 'opening') {
        for (const id of ['begin-shift','close-hint','construction-menu','crew-menu','settings-menu',
                          'zoom-out','center','zoom-in','floor-label','power-overlay','regions-menu','events-menu']) reachable('#'+id);
        reachable('#stock-menu').click();
        fits('#stock-list');
        find('#stock-menu').click();
      } else if (scene === 'build') {
        // Pause again in the same task, before the simulation advances.
        reachable('#begin-shift').click();
        check(find('#first-shift').hidden && find('[data-speed="1"]').getAttribute('aria-pressed') === 'true',
          'Start time did not begin the shift');
        canvas.dispatchEvent(new w.KeyboardEvent('keydown', {key:' ',code:'Space',bubbles:true,cancelable:true}));
        check(find('[data-speed="0"]').getAttribute('aria-pressed') === 'true', 'Space did not pause');
        reachable('#floor-label').click();
        reachable('#floor-list [data-floor="0"]').click();
        check(!find('#floor-menu').open && find('#floor-label').textContent === 'Floor 0', 'Floor selection');
        reachable('#zoom-in');
        reachable('#construction-menu').click();
        const input = find('[data-catalog-search]');
        check(doc.activeElement === input, 'Build search focus');
        input.value = 'solar';
        input.dispatchEvent(new w.Event('input',{bubbles:true}));
        const solar = find('[data-building="solar"]');
        check(solar.getClientRects().length && !find('[data-building="bunk"]').getClientRects().length,
          'Solar search results');
        solar.scrollIntoView({block:'nearest'});
        reachable('[data-building="solar"]');
        fits('#left-drawer');
        fits('#build-menu');
        check(await waitFor(() => solar.querySelector('img').naturalWidth > 0), 'Solar thumbnail decode');
      } else if (scene === 'crew') {
        reachable('#crew-menu').click();
        const crew = find('#crew-list [data-crew]');
        crew.scrollIntoView({block:'nearest'});
        reachable('#crew-list [data-crew]').click();
        const jump = find('[data-inspector-jump]');
        const option = [...jump.options].find(o=>o.textContent === 'Work & shelter');
        if (!option) throw Error('Work & shelter missing from jump list');
        jump.value = option.value;
        jump.dispatchEvent(new w.Event('change',{bubbles:true}));
        // The map canvas also carries data-crew-area for its area overlay.
        const area = find('#inspector details[data-crew-area]');
        check(area.open, 'Crew area did not open');
        const field = area.querySelector('[data-crew-area-form] [name=shelter-area]');
        field.focus();
        const marker = find('#clock').firstChild;
        check(await waitFor(() => find('#clock').firstChild !== marker), 'No UI refresh observed');
        reachable('[data-crew-area-form] [name=shelter-area]');
        check(doc.activeElement === field && field.isConnected, 'Focus lost on refresh');
        fits('#right-drawer');
        fits('#inspector');
      }
    }
    check(!doc.body.dataset.runtimeError, 'Page reported a runtime error');
  } catch (error) {
    result.failures.push(String(error).slice(0,180));
  }
  result.ok = !result.failures.length;
  return result;
}

// The parent load event is deliberately held until this report is sent.
// Wait for child documents directly. Checking both in series keeps focus real.
window.addEventListener('DOMContentLoaded', async () => {
  const frames = [...document.querySelectorAll('iframe')];
  await waitFor(() => frames.every(frame => frame.contentDocument?.querySelector('canvas')), 6000);
  const reports = [];
  for (const frame of frames) {
    try { reports.push(await probe(frame)); }
    catch (error) { reports.push({ok:false, failures:[String(error).slice(0,180)]}); }
  }
  await delay(200);
  await fetch(report,{method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(reports)});
});
