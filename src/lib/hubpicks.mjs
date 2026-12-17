// Hub picks for other pages (home page picker; UX prototype, Plan LATEST 213b-213d).
// Same data and engine as page #1 (best-small-business-answering-service): data/vendors.json, data/assumptions.json,
// src/lib/ledger.mjs. Nothing is typed: the names and costs are computed here, and page #1 checks at build time that
// its own picks equal these (so the home page can never show a different answer than the hub).
import { SCENARIOS, NOT_A_CANDIDATE, linesFor, lineCost, lowestGroup, range, plansFor } from './ledger.mjs';
import { pageDates } from './dates.mjs';

export const HUB_VENDORS = ['Abby Connect', 'AnswerConnect', 'PATLive', 'ReceptionHQ', 'Frontdesk', 'Ruby', 'Moneypenny', 'Smith.ai', 'Specialty Answering Service'];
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

// Cost ranges by service type (home page, option H1 of Plan LATEST 213g: the home page answers "what would it cost"
// with ranges and names no vendor). For each scenario and type: the lowest low and the highest high estimate across
// the candidate lines of that type, the number of vendors behind it, and each end as a share of the scenario's highest
// estimate (for the range bars). A type whose lines are not all computable fails the build rather than show a guess.
export const TYPE_ORDER = ['ai', 'live', 'hybrid'];
export function hubRanges() {
  const lines = linesFor(HUB_VENDORS);
  const candidates = [...lines.keys()].filter((k) => !NOT_A_CANDIDATE.has(k));
  const out = {};
  for (const C of SCENARIOS) {
    const rows = TYPE_ORDER.map((type) => {
      const keys = candidates.filter((k) => lines.get(k)[0].service_type === type);
      if (!keys.length) return null;
      const costs = keys.map((k) => lineCost(lines.get(k), C));
      if (costs.some((c) => !c.computable)) throw new Error(`hubRanges: a ${type} line is not computable at ${C} calls`);
      const low = Math.min(...costs.map((c) => c.low)), high = Math.max(...costs.map((c) => c.high));
      return { type, low, high, text: range({ low, high, computable: true }), vendors: new Set(keys.map((k) => lines.get(k)[0].vendor)).size };
    }).filter(Boolean);
    const max = Math.max(...rows.map((r) => r.high));
    out[C] = rows.map((r) => ({ ...r, from: Math.round((r.low / max) * 1000) / 10, width: Math.max(1.5, Math.round(((r.high - r.low) / max) * 1000) / 10) }));
  }
  return out;
}

// For the home page (fact-check of PR #36): the hub's own 'Prices checked' span (same plans, same date rule) and the
// lines left out of the cost ranges, so the home page states both instead of implying every hub line is counted.
export function hubCheckedSpan() {
  return pageDates({ priceDates: plansFor(HUB_VENDORS).map((p) => p.checked_on), published: '2026-11-30' }).checkedSpan;
}
export function hubExcluded() {
  return [...linesFor(HUB_VENDORS).keys()].filter((k) => NOT_A_CANDIDATE.has(k));
}
