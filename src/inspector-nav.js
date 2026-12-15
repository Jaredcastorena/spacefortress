// The inspector is regenerated on simulation updates. Keep controls as the
// original nodes and let the inspector's normal panel-key restoration own open state.
const secondary = new Set([
  'SKILLS & LABOR', 'HOUSING', 'PERSONAL KEEPSAKE', 'WORK TOOL',
  'PERSONAL LIFE', 'RELATIONSHIPS', 'RECENT MEMORIES', 'SANITATION',
  'ROOM COMFORT', 'ROOM PURPOSE', 'ELECTRICAL CIRCUIT', 'WATER SUPPLY',
  'ACCEPTED RESOURCES', 'HAULING PRIORITY', 'SERVICE STORES ABOARD',
]);
const airReadings = new Set([
  'Pressure', 'Oxygen concentration', 'Oxygen at this pressure',
  'Exhaled gas (dry fraction)', 'Water vapor', 'Relative humidity', 'Compartment',
]);
const sentence = text => text === text.toUpperCase() ? text[0] + text.slice(1).toLowerCase() : text;

function fold(before, title, nodes) {
  const doc = before.ownerDocument;
  const panel = doc.createElement('details');
  panel.dataset.panelKey = 'inspect-' + title;
  const summary = doc.createElement('summary');
  summary.textContent = title;
  before.before(panel);
  panel.append(summary, ...nodes);
}

function shortenOverview(root) {
  const physiology = root.querySelector(':scope > [data-crew-physiology]');
  if (physiology) fold(physiology, 'Species & needs', [physiology]);
  // The tile overview can run to 18 rows. Keep the breathing verdict,
  // limiting factor, smoke, temperature and equipment status in view.
  const overview = root.querySelector(':scope > dl');
  if (!overview?.textContent.includes('Oxygen at this pressure')) return;
  const rows = [];
  for (const term of overview.querySelectorAll('dt')) {
    const value = term.nextElementSibling;
    if (value?.tagName === 'DD' && airReadings.has(term.textContent)) rows.push(term, value);
  }
  if (!rows.length) return;
  const readings = root.ownerDocument.createElement('dl');
  readings.append(...rows);
  overview.after(readings);
  fold(readings, 'Air composition & pressure', [readings]);
}

function foldSections(root) {
  // Only opt in known flat runs. Leave warnings, unknown panels, standalone
  // actions and native details (including their draft and focus hooks) alone.
  for (const heading of root.querySelectorAll(':scope > .eyebrow')) {
    const title = heading.textContent.trim();
    if (!secondary.has(title)) continue;
    const nodes = [];
    let el = heading.nextElementSibling;
    while (el?.matches('p, dl, ul, .storage-filters, .labor-controls, .job-priority, ' +
        '[data-action^="possession-"], [data-action^="tool-"], [data-panel-key^="item-pickup-"], ' +
        '[data-action="unload-shuttle"], [data-action="bank-cell"], [data-action="cable-toggle"], ' +
        '[data-action="repairCable"], [data-action="removeCable"]')) {
      // Jobs can immediately follow a heading's final hint without a separator.
      if (el.matches('.job-priority') && el.querySelector('[data-job]')) {
        while (nodes.length && !nodes.at(-1).matches('.crew-hint')) nodes.pop();
        break;
      }
      nodes.push(el);
      el = el.nextElementSibling;
    }
    if (!nodes.length) continue;
    fold(heading, sentence(title), nodes);
    heading.remove();
  }
}

function category(title) {
  const label = title.split(' · ')[0];
  if (/crew|labor|work shift|tool|medical|hydration|oxygen|life|memories|relationship|housing|bunk|species|keepsake|recruit|residents/i.test(label)) return 'Crew';
  if (/travel|freight|salvage|return|shuttle|survey|destinations|expedition|team|aboard|departure|outpost/i.test(label)) return 'Travel';
  if (/suppl|hold|reserve|depot|stock|logistics|resources|haul|sorting|ore|food|deliver|trading|move/i.test(label)) return 'Supplies';
  if (/production|construction|\bwork\b|repair|service|extraction|reclaim|tending|cultivate|material|condition|maintenance/i.test(label)) return 'Work';
  return 'Site';
}

// Only restore keyboard focus for a replaced navigation target. Real focus
// changes and selection changes retire the reference. Form focus stays with app.js.
const focused = new WeakMap();
function trackFocus(root, target, identity, key) {
  const previous = focused.get(root);
  target.addEventListener('focus', () => focused.set(root, { target, identity, key }));
  target.addEventListener('blur', () => queueMicrotask(() => {
    if (focused.get(root)?.target === target && root.ownerDocument.activeElement !== target) focused.delete(root);
  }));
  if (previous?.identity !== identity || previous?.key !== key || previous.target.isConnected) return;
  // Wait for the caller to reopen panels and restore its own controls before
  // focusing. A layout flush while panels are still closed can clamp scrollTop.
  queueMicrotask(() => {
    if (target.isConnected && root.ownerDocument.activeElement === root.ownerDocument.body) {
      target.focus({ preventScroll: true });
    }
  });
}

export function organizeInspector(root, identity) {
  if (!root.firstElementChild || root.querySelector('[data-inspector-jump]')) return;
  shortenOverview(root);
  foldSections(root);
  const doc = root.ownerDocument;
  const title = root.querySelector(':scope > h2');
  const destinations = [];
  for (const target of root.querySelectorAll(':scope > details > summary, :scope > .eyebrow, :scope > section > .eyebrow')) {
    if (target.nextElementSibling?.tagName === 'H2') continue;
    const text = target.textContent.trim().replace(/\s+/g, ' ');
    if (!text) continue;
    if (target.tagName === 'SUMMARY') {
      target.addEventListener('keydown', e => { if (e.code === 'Space') e.stopPropagation(); });
      trackFocus(root, target, identity, target.parentElement.dataset.panelKey || text);
    }
    destinations.push({ target, label: sentence(text) });
  }
  if (destinations.length < 4) return;
  const bar = doc.createElement('div');
  bar.className = 'inspector-index';
  const jump = doc.createElement('select');
  jump.setAttribute('data-inspector-jump', '');
  jump.setAttribute('aria-label', 'Jump to section');
  const prompt = doc.createElement('option');
  prompt.disabled = true;
  prompt.selected = true;
  prompt.textContent = `Jump to section (${destinations.length})`;
  jump.append(prompt);
  const groups = new Map();
  if (title) destinations.unshift({ target: title, label: 'Overview' });
  destinations.forEach(({ target, label }, index) => {
    const option = doc.createElement('option');
    option.value = String(index);
    option.textContent = label;
    if (target === title) return jump.append(option);
    const topic = category(label);
    if (!groups.has(topic)) {
      const group = doc.createElement('optgroup');
      group.label = topic;
      groups.set(topic, group);
      jump.append(group);
    }
    groups.get(topic).append(option);
  });
  jump.addEventListener('change', () => {
    const { target } = destinations[jump.value];
    jump.selectedIndex = 0;
    if (target.tagName === 'SUMMARY') target.parentElement.open = true;
    else target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start', inline: 'nearest' });
  });
  bar.append(jump);
  if (title) title.after(bar);
  else root.prepend(bar);
}
