// Who Answers the Phone: AI vs Human Cost and Staffing Ledger (page #10 asset).
// Data: data/ai-vs-human.json (in-house inputs from BLS, staffing statements), decisions D61 A1, D62 A1, D63 A1
// (Claude, delegated, 2026-12-01). AI costs: src/lib/aiproof.mjs (page #9 data). Live answering service costs:
// src/lib/ledger.mjs (shared ledger). Rules: data/cost-rules.md R1-R11. Every number a page shows comes from here.
import vhFile from '../../data/ai-vs-human.json' with { type: 'json' };
import { SCENARIOS, B_LOW, B_HIGH, LEDGER, linesFor, lineCost, lowestGroup, plansFor, NOT_A_CANDIDATE } from './ledger.mjs';
import { costTable as aiCostTable, candidates as aiCandidates } from './aiproof.mjs';

export const VH = vhFile;
export const STANCES = ['no_ai', 'people_ai_not_mentioned', 'ai_assists_people', 'ai_and_people', 'not_read'];
export const GATE_SHARE = 0.5;
export const IN_HOUSE = 'In-house receptionist';
export const ABBY_HUMAN = 'Abby Connect (all human)';

// R11 in-house receptionist: annual median wage x benefits factor / 12, rounded to the dollar. Fixed at any call volume.
// Low factor = total / (wages + paid leave) (the wage may already include leave pay); high = total / wages.
export function inHouse(data = vhFile) {
  const w = data.in_house.wage.annual_median_usd;
  const b = data.in_house.benefits;
  const fLow = b.total_comp_per_hour / (b.wages_per_hour + b.paid_leave_per_hour);
  const fHigh = b.total_comp_per_hour / b.wages_per_hour;
  return { low: Math.round((w * fLow) / 12), high: Math.round((w * fHigh) / 12), fLow, fHigh, computable: true, lowTier: null, highTier: null };
}

// Abby Connect with every call answered by a person (R4 with AI share 0), at both ends of the minutes range.
export function abbyAllHuman(C) {
  const plans = plansFor(['Abby Connect']);
  const at = (B) => {
    let best = null;
    for (const p of plans) {
      const over = Math.max(0, C * B - p.minutes_included);
      const v = over === 0 ? p.price_usd_per_month : p.overage_usd_per_minute == null ? null : p.price_usd_per_month + over * p.overage_usd_per_minute;
      if (v == null) continue;
      const cost = Math.round(v * 100) / 100;
      if (!best || cost < best.cost || (cost === best.cost && p.minutes_included > best.inc)) best = { cost, tier: p.plan, inc: p.minutes_included };
    }
    return best;
  };
  const lo = at(B_LOW), hi = at(B_HIGH);
  return { low: lo?.cost ?? null, high: hi?.cost ?? null, lowTier: lo?.tier ?? null, highTier: hi?.tier ?? null, computable: Boolean(lo && hi) };
}

// Live answering services: every shared-ledger line marked live, except lines that may not win a slot (7A),
// plus Abby Connect priced all human. Lines not computable at every scenario are left out of the group.
export function liveLines() {
  const vendors = [...new Set(LEDGER.plans.filter((p) => p.service_type === 'live').map((p) => p.vendor))];
  return [...linesFor(vendors).entries()].filter(([name]) => !NOT_A_CANDIDATE.has(name));
}
// A live line from a vendor that also sells an AI receptionist gets its own name, so the two never collide.
export const liveName = (name) => (aiCandidates().includes(name) ? `${name} (human receptionists)` : name);
export function liveTable() {
  const t = Object.fromEntries(liveLines().map(([name, plans]) => [liveName(name), Object.fromEntries(SCENARIOS.map((C) => [C, lineCost(plans, C)]))]));
  t[ABBY_HUMAN] = Object.fromEntries(SCENARIOS.map((C) => [C, abbyAllHuman(C)]));
  return Object.fromEntries(Object.entries(t).filter(([, v]) => SCENARIOS.every((C) => v[C].computable)));
}
export function aiTable() {
  const all = aiCostTable();
  return Object.fromEntries(aiCandidates().map((v) => [v, all[v]]));
}

// One type at one scenario: the R6 lowest group, the highest estimate, the count.
export function typeSummary(table, C) {
  const names = Object.keys(table);
  const lowest = lowestGroup(new Map(names.map((n) => [n, table[n][C]])));
  const top = names.reduce((a, n) => (table[n][C].high > table[a][C].high ? n : a), names[0]);
  const floor = Math.min(...names.map((n) => table[n][C].low));
  return { count: names.length, lowest, top, floor, ceiling: table[top][C].high };
}

// R6 across both service types and the in-house estimate.
export function overallLowest(C, ai = aiTable(), live = liveTable(), ih = inHouse()) {
  const m = new Map([...Object.entries(ai), ...Object.entries(live)].map(([n, v]) => [n, v[C]]));
  m.set(IN_HOUSE, ih);
  return lowestGroup(m);
}

export const staffingRow = (vendor, data = vhFile) => data.staffing.find((r) => r.vendor === vendor);
export const quotedRow = (r) => Boolean(r && r.stance !== 'not_read' && (r.sources ?? []).length > 0);

export function staffingGate(data = vhFile) {
  const checked = data.staffing.filter(quotedRow).length;
  const total = data.staffing.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Every quote must carry url, quote and date (Rule 11). Returns a list of problems.
export function vhProblems(data = vhFile) {
  const bad = [];
  const dated = (s) => s && s.url && s.quote && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '');
  const fields = (block, keys) => {
    for (const k of keys) {
      if (typeof block[k] !== 'number') bad.push(`in_house ${k} missing`);
      if (!block.sources.some((s) => s.field === k && dated(s))) bad.push(`in_house ${k} without a dated quote`);
    }
    for (const s of block.sources) if (!dated(s)) bad.push(`in_house source ${s.field}`);
  };
  fields(data.in_house.wage, ['annual_median_usd', 'annual_p25_usd', 'annual_p75_usd']);
  fields(data.in_house.benefits, ['total_comp_per_hour', 'wages_per_hour', 'paid_leave_per_hour']);
  const b = data.in_house.benefits;
  if (!(b.wages_per_hour > 0 && b.paid_leave_per_hour >= 0 && b.total_comp_per_hour > b.wages_per_hour + b.paid_leave_per_hour)) bad.push('in_house benefits do not add up');
  for (const r of data.staffing) {
    if (!STANCES.includes(r.stance)) bad.push(`${r.vendor} stance`);
    if (!(r.pages ?? []).length) bad.push(`${r.vendor} pages`);
    if (r.stance !== 'not_read' && !(r.sources ?? []).length) bad.push(`${r.vendor} stance without a quote`);
    if (r.stance === 'not_read' && (r.sources ?? []).length) bad.push(`${r.vendor} not read but has quotes`);
    if (r.stance === 'not_read' && !r.note) bad.push(`${r.vendor} not read without a reason`);
    for (const s of r.sources ?? []) if (!dated(s)) bad.push(`${r.vendor} source`);
  }
  if (new Set(data.staffing.map((r) => r.vendor)).size !== data.staffing.length) bad.push('duplicate staffing row');
  for (const x of data.serp?.results ?? []) if (!x.url || !x.kind) bad.push(`serp ${x.position}`);
  return bad;
}
