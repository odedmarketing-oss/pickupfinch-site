// AI Receptionist Fine-Print Ledger (page #9 asset): cost engine, cells and the asset gate.
// Data: data/ai-receptionist.json (decisions D53 A1, D54 A1, D55 A1, D56 A1, Claude delegated, 2026-12-01).
// Frontdesk and Abby Connect prices come from the shared ledger (data/vendors.json) so every page agrees.
// Rules: data/cost-rules.md R1-R6 plus R7-R10 (AI billing). Every number a page shows comes from here.
import aiFile from '../../data/ai-receptionist.json' with { type: 'json' };
import { ASSUMPTIONS, SCENARIOS, B_LOW, B_HIGH, linesFor, lineCost, plansFor, lowestGroup } from './ledger.mjs';

export const AI = aiFile;
export const CELLS = ['counted', 'over_limit', 'contract', 'trial', 'calendar', 'transfer', 'human_backup', 'languages', 'hipaa'];
export const GATE_SHARE = 0.5;
const SILENT = new Set(['not_stated']);
const CPU = ASSUMPTIONS.calls_per_unique_customer;

export const aRow = (vendor, data = aiFile) => data.vendors.find((v) => v.vendor === vendor);
export const cellChecked = (c) => Boolean(c && !SILENT.has(c.status) && (c.sources ?? []).length > 0);

export function aiGate(data = aiFile) {
  const checked = data.vendors.reduce((n, r) => n + CELLS.filter((k) => cellChecked(r.cells[k])).length, 0);
  const total = data.vendors.length * CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Units a vendor bills at C calls a month, at one end of the range ('low' | 'high').
// call: C. minute: C x B. credit: C x B x credits per minute. unique_customer: C / calls per customer (R8), rounded up.
export function units(billing, C, end) {
  const B = end === 'low' ? B_LOW : B_HIGH;
  if (billing.unit === 'call') return C;
  if (billing.unit === 'minute') return C * B;
  if (billing.unit === 'credit') return C * B * billing.credits_per_minute;
  if (billing.unit === 'unique_customer') return Math.ceil(C / (end === 'low' ? CPU.high : CPU.low));
  throw new Error(`no unit rule for ${billing.unit}`);
}

// One plan's cost for U units; null when the terms do not allow a clean calculation.
// overage (R1/R2/R8): P + over x O. upgrade or stop (R7): the plan must cover the usage.
// packs (R9): extra units bought in whole packs, the cheapest mix that covers them.
export const packsOk = (packs) => Array.isArray(packs) && packs.length > 0 && packs.every((k) => k.credits > 0 && k.usd > 0 && k.credits % packs[0].credits === 0);
// Written on its own (largest pack count tried first, recursion) so tests can check billmath.mjs against it.
export function packsPrice(over, packs) {
  const [big, ...rest] = [...packs].sort((a, b) => b.credits - a.credits);
  if (over <= 0) return 0;
  const full = Math.ceil(over / big.credits - 1e-9);
  if (!rest.length) return full * big.usd;
  let best = full * big.usd;
  for (let k = full - 1; k >= 0; k--) best = Math.min(best, k * big.usd + packsPrice(over - k * big.credits, rest));
  return best;
}
export function planCost(p, billing, U) {
  const P = p.price_usd_per_month, I = p.included;
  if (P == null || I == null) return null;
  const over = Math.max(0, U - I);
  if (over === 0) return P;
  if (billing.over_rule === 'overage') return p.overage_usd_per_unit == null ? null : P + over * p.overage_usd_per_unit;
  if (billing.over_rule === 'packs') return P + packsPrice(over, billing.packs);
  return null; // upgrade / stop: this plan does not cover it
}

function cheapest(row, U) {
  let best = null;
  for (const p of row.plans) {
    const v = planCost(p, row.billing, U);
    if (v == null) continue;
    const cost = Math.round(v * 100) / 100;
    if (!best || cost < best.cost || (cost === best.cost && p.included > best.inc)) best = { cost, tier: p.plan, inc: p.included };
  }
  return best;
}

// Abby Connect all AI (R10): an AI minute bills half an Abby Minute, at both ends of the minutes range.
function abbyAllAI(C) {
  const plans = plansFor(['Abby Connect']);
  const at = (B) => {
    let best = null;
    for (const p of plans) {
      const used = C * B * 0.5;
      const over = Math.max(0, used - p.minutes_included);
      const v = over === 0 ? p.price_usd_per_month : p.overage_usd_per_minute == null ? null : p.price_usd_per_month + over * p.overage_usd_per_minute;
      if (v == null) continue;
      const cost = Math.round(v * 100) / 100;
      if (!best || cost < best.cost || (cost === best.cost && p.minutes_included > best.inc)) best = { cost, tier: p.plan, inc: p.minutes_included };
    }
    return best;
  };
  return { lo: at(B_LOW), hi: at(B_HIGH) };
}

// Cost of one vendor at C calls a month: { low, high, lowTier, highTier, computable }.
export function aiCost(vendor, C, data = aiFile) {
  const row = aRow(vendor, data);
  if (row.billing.unit === 'ledger') {
    if (vendor === 'Abby Connect') {
      const { lo, hi } = abbyAllAI(C);
      return { low: lo?.cost ?? null, high: hi?.cost ?? null, lowTier: lo?.tier ?? null, highTier: hi?.tier ?? null, computable: Boolean(lo && hi) };
    }
    const lines = linesFor([vendor]);
    if (lines.size !== 1) throw new Error(`${vendor}: expected one ledger line`);
    return lineCost([...lines.values()][0], C);
  }
  const lo = cheapest(row, units(row.billing, C, 'low'));
  const hi = cheapest(row, units(row.billing, C, 'high'));
  return { low: lo ? lo.cost : null, high: hi ? hi.cost : null, lowTier: lo ? lo.tier : null, highTier: hi ? hi.tier : null, computable: Boolean(lo && hi) };
}

// Vendors whose price leaves out a cost we cannot price (CallCow: your own Twilio phone charges) never win a slot.
export const candidates = (data = aiFile) => data.vendors.filter((v) => !v.billing.not_a_candidate).map((v) => v.vendor);

export function costTable(data = aiFile) {
  return Object.fromEntries(data.vendors.map((v) => [v.vendor, Object.fromEntries(SCENARIOS.map((C) => [C, aiCost(v.vendor, C, data)]))]));
}

// R6 on the candidates at one scenario.
export function lowestAt(C, table = costTable(), data = aiFile) {
  return lowestGroup(new Map(candidates(data).map((v) => [v, table[v][C]])));
}

// Every quote must carry url, quote and date (Rule 11). Returns a list of problems.
export function aiProblems(data = aiFile) {
  const bad = [];
  const dated = (s) => s && s.url && s.quote && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '');
  const STATUS = { hipaa: ['stated', 'human_only', 'not_stated'] };
  const UNITS = ['call', 'minute', 'credit', 'unique_customer', 'ledger'];
  const RULES = ['overage', 'upgrade', 'stop', 'packs'];
  for (const v of data.vendors) {
    if (!(v.pages ?? []).length) bad.push(`${v.vendor} pages`);
    if (!UNITS.includes(v.billing?.unit)) bad.push(`${v.vendor} billing unit`);
    if (!RULES.includes(v.billing?.over_rule)) bad.push(`${v.vendor} over rule`);
    if (v.billing.over_rule === 'packs' && !packsOk(v.billing.packs)) bad.push(`${v.vendor} packs`);
    if (v.billing.unit === 'credit' && !(v.billing.credits_per_minute > 0)) bad.push(`${v.vendor} credits per minute`);
    if (v.billing.unit === 'ledger' && v.plans.length) bad.push(`${v.vendor} ledger vendor with plans here`);
    if (v.billing.unit !== 'ledger' && !v.plans.length) bad.push(`${v.vendor} no plans`);
    for (const p of v.plans) {
      if (!p.sources.length) bad.push(`${v.vendor} ${p.plan} sources`);
      for (const s of p.sources) if (!dated(s)) bad.push(`${v.vendor} ${p.plan} source`);
    }
    for (const s of v.billing_sources ?? []) if (!dated(s)) bad.push(`${v.vendor} billing source`);
    for (const k of CELLS) {
      const c = v.cells?.[k];
      if (!c) { bad.push(`${v.vendor} ${k} missing`); continue; }
      const ok = STATUS[k] ?? ['stated', 'not_stated'];
      if (!ok.includes(c.status)) bad.push(`${v.vendor} ${k} status`);
      if (c.status !== 'not_stated' && !c.sources.length) bad.push(`${v.vendor} ${k} stated without a quote`);
      if (c.status === 'not_stated' && c.sources.length) bad.push(`${v.vendor} ${k} silent but has quotes`);
      for (const s of c.sources) if (!dated(s)) bad.push(`${v.vendor} ${k} source`);
    }
    for (const x of v.discrepancies ?? []) if (!x.url || !x.quotes?.length || !/^\d{4}-\d{2}-\d{2}$/.test(x.date || '')) bad.push(`${v.vendor} discrepancy`);
  }
  for (const x of data.excluded ?? []) for (const s of x.sources) if (!dated(s)) bad.push(`${x.vendor} exclusion source`);
  return bad;
}
