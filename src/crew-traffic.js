import { cellKey } from './spatial.js';

export const CREW_TRAFFIC_POLICIES = Object.freeze({
  normal: Object.freeze({ label: 'Normal', cost: 1 }),
  prefer: Object.freeze({ label: 'Preferred', cost: .5 }),
  avoid: Object.freeze({ label: 'Avoid', cost: 4 }),
});

/** A fresh site index; registry order makes overlapping contributors stable. */
export function crewTrafficIndex(s, siteId) {
  const index = new Map();
  for (const area of s.crewAreas?.areas || []) {
    if (area.site !== siteId || !['prefer', 'avoid'].includes(area.traffic)) continue;
    for (const p of area.cells) {
      const key = cellKey(p), prior = index.get(key);
      const policy = area.traffic === 'avoid' || prior?.policy === 'avoid' ? 'avoid' : 'prefer';
      index.set(key, { policy, cost: CREW_TRAFFIC_POLICIES[policy].cost, areaIds: [...(prior?.areaIds || []), area.id] });
    }
  }
  return index;
}

export function crewTrafficMap(s, siteId, preparedIndex = null) {
  const index = preparedIndex ?? crewTrafficIndex(s, siteId);
  return new Map([...index].map(([key, entry]) => [key, entry.cost]));
}

export function crewTrafficStatus(s, siteId, position, preparedIndex = null) {
  const entry = (preparedIndex ?? crewTrafficIndex(s, siteId)).get(cellKey(position));
  return entry ? { policy: entry.policy, cost: entry.cost, areaIds: [...entry.areaIds] }
    : { policy: 'normal', cost: 1, areaIds: [] };
}
