import { tradeStatus, TRADE } from './trade.js';

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const remaining = (tick, now) => Math.max(0, tick - now);
const number = value => Number(value.toFixed(1));
const inventoryText = items => Object.entries(items).filter(([, amount]) => amount > 0).map(([resource, amount]) => `${number(amount)} ${resource === 'cells' ? (amount === 1 ? 'power cell' : 'power cells') : resource === 'components' && amount === 1 ? 'component' : resource}`).join(', ') || 'None';
const phases = { idle: 'Contact merchants', inbound: 'Merchant inbound', visiting: 'Merchant at home', cooldown: 'Next contact pending' };
const offerDetails = offer => `<div data-trade-offer="${esc(offer.id)}"><h3>${esc(offer.name)}</h3>
  <p>Give ${esc(inventoryText(offer.cost))} · receive ${esc(inventoryText(offer.output))}</p>
  <p class="crew-hint">${number(offer.stock)} ${esc(Object.keys(offer.output)[0])} left aboard</p>
  <button data-action="trade-order" data-offer="${esc(offer.id)}" data-simulation-action="trade.order" data-trade-focus="offer:${esc(offer.id)}" ${offer.available ? '' : 'disabled'}>${offer.direction === 'sell' ? `Sell ${esc(inventoryText(offer.cost))}` : `Buy ${esc(inventoryText(offer.output))}`}</button>
  ${offer.blocked && offer.message ? `<p class="crew-hint">${esc(offer.message)}</p>` : ''}</div>`;

export function tradeDetails(s, siteId = 'surface') {
  if (siteId !== 'surface') return '';
  const status = tradeStatus(s), { visitor, pending } = status;
  let action = '';
  if (status.phase === 'idle') {
    action = `<button data-action="trade-contact" data-simulation-action="trade.contact" data-trade-focus="contact" ${status.canContact ? '' : 'disabled'}>Contact ${esc(status.faction.name)}</button>`;
  } else if (status.phase === 'inbound') {
    action = `<p data-trade-arrival>${s.tick < visitor.arrivesAt ? `Arrival in ${remaining(visitor.arrivesAt, s.tick)}s.` : `Holding for a usable pad · diverts in ${remaining(visitor.deadline, s.tick)}s.`}</p>`;
  } else if (status.phase === 'cooldown') {
    action = `<p>Next contact in ${remaining(status.cooldownUntil, s.tick)}s.</p>`;
  }
  const offers = status.phase === 'visiting' ? `<p data-trade-departure>Departs in ${remaining(visitor.expiresAt, s.tick)}s.</p>
    <p data-trade-payout>${Object.hasOwn(visitor.stock, 'alloy') ? `Merchant export payout: ${number(visitor.stock.alloy)} alloy left aboard.` : 'This merchant buys no colony exports.'}</p>
    ${['buy', 'sell'].map(direction => {
      const group = status.offers.filter(offer => (offer.direction || 'buy') === direction);
      return group.length ? `<section data-trade-direction="${direction}"><h3>${direction === 'sell' ? 'Sell surplus' : 'Buy supplies'}</h3>${group.map(offerDetails).join('')}${direction === 'sell' ? '<p class="crew-hint">Food exports require fresh portions; crew replace any that spoil before the exchange.</p>' : ''}</section>` : '';
    }).join('')}` : '';
  const payment = pending ? `<div data-trade-pending="${esc(pending.id)}"><h3>Exchange in progress</h3>
    <dl>${Object.entries(pending.cost).filter(([, amount]) => amount > 0).map(([resource, amount]) => `<dt>${esc(resource)} payment at pad</dt><dd>${number(pending.materials[resource] || 0)} / ${number(amount)}</dd>`).join('')}
      ${pending.cost.food > 0 ? `<dt>Fresh food replacements needed</dt><dd data-trade-food-replacement>${number(pending.missingFood || 0)}</dd>${pending.foodSpoiled > 0 ? `<dt>Food spoiled during delivery</dt><dd>${number(pending.foodSpoiled)}</dd>` : ''}` : ''}
      <dt>Exchange work</dt><dd>${Math.round(100 * (1 - pending.remaining / pending.work))}% complete</dd></dl>
    <p class="crew-hint">Crew haul payment to the pad before completing the exchange. Received goods are left at the pad for hauling.</p>
    <button data-action="cancel" data-job="${esc(pending.id)}" data-simulation-action="job.cancel" data-trade-focus="cancel">Cancel exchange</button></div>` : '';
  return `<details data-panel-key="trade" data-trade><summary data-trade-focus="summary">Trading · ${phases[status.phase]}</summary>
    <p>${esc(status.faction.name)} · reputation ${status.reputation}</p>
    <p class="crew-hint">${status.reputation >= TRADE.discountAfter ? 'Trusted purchase prices: each purchase costs 1 less alloy.' : `${TRADE.discountAfter - status.reputation} completed ${TRADE.discountAfter - status.reputation === 1 ? 'exchange' : 'exchanges'} until purchases cost 1 less alloy.`} Export payments stay the same.</p>
    ${status.landing ? `<p>Home shuttle pad · ${status.landing.x} / ${status.landing.y} / ${status.landing.z}</p>` : ''}
    ${status.blocked && status.message ? `<p data-trade-blocked>${esc(status.message)}</p>` : ''}
    ${action}${offers}${payment}
    ${status.phase === 'visiting' && !pending ? '<p class="crew-hint">One exchange at a time. Payment and received goods move through the home shuttle pad.</p>' : ''}
    ${status.last ? `<p class="crew-hint">${status.last.outcome === 'diverted' ? 'Merchant diverted' : 'Merchant departed'} · tick ${status.last.tick}</p>` : ''}
    ${status.history.length ? `<details data-panel-key="trade-history"><summary data-trade-focus="history">Completed exchanges · ${status.history.length}</summary><ul>${status.history.slice(-5).reverse().map(exchange => `<li>Tick ${exchange.tick} · gave ${esc(inventoryText(exchange.cost))} · received ${esc(inventoryText(exchange.output))}</li>`).join('')}</ul>${status.history.length > 5 ? '<p class="crew-hint">Showing the latest 5 exchanges.</p>' : ''}</details>` : ''}
  </details>`;
}

export function restoreTradeFocus(inspector, key) {
  if (!key) return;
  const controls = [...inspector.querySelectorAll('[data-trade-focus]')];
  const target = controls.find(control => control.dataset.tradeFocus === key && !control.disabled)
    || controls.find(control => control.dataset.tradeFocus === 'summary');
  target?.focus({ preventScroll: true });
}
