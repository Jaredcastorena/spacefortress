import { onwardRoute } from './onward-travel.js';

// Called before migrations so old schemas cannot hide a future route plan.
// Boarding is a pending plan: changing needs, passengers or stock can block
// departure without making the save corrupt. Runtime funding rechecks those.
export function validateOnward(s) {
  const pending = [s], seen = new WeakSet();
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    if (Object.hasOwn(value, 'onward')) {
      if (s.version < 87) throw new Error('Legacy save contains onward route state.');
      if (value !== s.mission) throw new Error('Invalid onward route owner.');
    }
    for (const child of Object.values(value)) if (child && typeof child === 'object') pending.push(child);
  }
  const m = s.mission;
  if (!m || !Object.hasOwn(m, 'onward')) return;
  const plan = m.onward;
  if (!plan || typeof plan !== 'object' || Array.isArray(plan) || Object.keys(plan).length !== 2 || !Object.hasOwn(plan, 'from') || !Object.hasOwn(plan, 'to') || typeof plan.from !== 'string' || typeof plan.to !== 'string') throw new Error('Invalid onward route state.');
  const route = onwardRoute(s, plan.from, plan.to);
  if (!route || !['boarding', 'outbound'].includes(m.phase) || m.site !== (m.phase === 'boarding' ? plan.from : plan.to)) throw new Error('Invalid onward route phase or site.');
  if (!Number.isInteger(m.remaining) || (m.phase === 'boarding' ? m.remaining !== 0 : m.remaining < 1 || m.remaining > route.travel)) throw new Error('Invalid onward travel time.');
}
