// Hub picks for other pages (home page picker; UX prototype, Plan LATEST 213b-213d).
// Same data and engine as page #1 (best-small-business-answering-service): data/vendors.json, data/assumptions.json,
// src/lib/ledger.mjs. Nothing is typed: the names and costs are computed here, and page #1 checks at build time that
// its own picks equal these (so the home page can never show a different answer than the hub).
import { SCENARIOS, NOT_A_CANDIDATE, linesFor, lineCost, lowestGroup, range } from './ledger.mjs';

export const HUB_VENDORS = ['Abby Connect', 'AnswerConnect', 'PATLive', 'ReceptionHQ', 'Frontdesk', 'Ruby', 'Moneypenny', 'Smith.ai'];
export const HUB_URL = '/best-small-business-answering-service/';

export function hubPicks() {
  const lines = linesFor(HUB_VENDORS);
  const typeOf = (k) => lines.get(k)[0].service_type;
  const candidates = [...lines.keys()].filter((k) => !NOT_A_CANDIDATE.has(k));
  const live = candidates.filter((k) => typeOf(k) === 'live');
  const at = (C, keys) => {
    const costs = new Map(keys.map((k) => [k, lineCost(lines.get(k), C)]));
    return lowestGroup(costs).map((k) => ({ name: k, type: typeOf(k), cost: range(costs.get(k)) }));
  };
  return Object.fromEntries(SCENARIOS.map((C) => [C, { overall: at(C, candidates), live: at(C, live) }]));
}
