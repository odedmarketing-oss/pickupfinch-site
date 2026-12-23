// Virtual Receptionist Bill Calculator (page #11 asset): the data behind the calculator, the static cost grid,
// the plan-step table and the billing-rule table. Decisions D65-D68 (Claude, delegated, 2026-12-01).
// Plans come from the shared ledger (data/vendors.json) and the page #9 file (data/ai-receptionist.json); this file
// only reshapes them. The cost math is src/lib/billmath.mjs; tests cross-check it against the older engines.
import { ASSUMPTIONS, LEDGER, SCENARIOS, B_LOW, B_HIGH, plansFor, quotesFor, lowestGroup } from './ledger.mjs';
import { AI, aRow, candidates as aiCandidates } from './aiproof.mjs';
import { liveLines, liveName, ABBY_HUMAN } from './aivshuman.mjs';
import { planCost, bestPlan, priceLine } from './billmath.mjs';

export { planCost, bestPlan, priceLine };
export const GRID = [10, 25, 50, 100, 200, 400];            // volumes in the static grid
export const CMAX = 600;                                     // plan steps are listed up to this many calls
export const B_DEFAULT = Math.round(((B_LOW + B_HIGH) / 2) * 100) / 100; // midpoint of the approved range
export const CPU_LOW = ASSUMPTIONS.calls_per_unique_customer.low;   // 1: every call a different person (higher cost)
export const CPU_HIGH = ASSUMPTIONS.calls_per_unique_customer.high; // 1.5: the vendor's own ratio (lower cost)
export const C_DEFAULT = 100;
export const EXAMPLE_SECONDS = 130;                          // the 2:10 call used to show each rounding rule

// A shared-ledger plan as a calculator plan.
export function fromLedger(p, factor = 1) {
  return {
    name: p.plan,
    unit: p.billing_unit === 'call' ? 'call' : 'minute',
    price: p.price_usd_per_month,
    inc: p.billing_unit === 'call' ? p.calls_included : p.minutes_included,
    over: p.billing_unit === 'call' ? p.overage_usd_per_call : p.overage_usd_per_minute,
    rule: 'overage',
    ...(factor !== 1 ? { factor } : {}),
    ...(p.overage_credit_pool_minutes ? { pool: p.overage_credit_pool_minutes } : {}),
  };
}

// A page #9 plan as a calculator plan.
function fromAI(row, p) {
  const b = row.billing;
  return {
    name: p.plan,
    unit: b.unit === 'unique_customer' ? 'unique' : b.unit,
    price: p.price_usd_per_month,
    inc: p.included,
    over: p.overage_usd_per_unit ?? null,
    rule: b.over_rule === 'overage' ? 'overage' : b.over_rule === 'packs' ? 'packs' : 'stop',
    ...(b.unit === 'credit' ? { cpm: b.credits_per_minute } : {}),
    ...(b.over_rule === 'packs' ? { pack: b.pack } : {}),
  };
}

// The plans of one page #9 service as calculator plans (also used by the picker cards on page #9, src/lib/finder.mjs).
export function aiPlans(v) {
  const row = aRow(v);
  if (row.billing.unit === 'ledger') return plansFor([v]).map((p) => fromLedger(p, v === 'Abby Connect' ? 0.5 : 1));
  return row.plans.map((p) => fromAI(row, p));
}

// Every service the calculator prices: { name, type: 'live' | 'ai', plans }.
export function buildLines() {
  const lines = [];
  for (const [name, plans] of liveLines()) lines.push({ name: liveName(name), type: 'live', plans: plans.map((p) => fromLedger(p)) });
  lines.push({ name: ABBY_HUMAN, type: 'live', plans: plansFor(['Abby Connect']).map((p) => fromLedger(p)) });
  for (const v of aiCandidates()) lines.push({ name: v, type: 'ai', plans: aiPlans(v) });
  return lines;
}

export const LINES = buildLines();
export const lineByName = (n) => LINES.find((l) => l.name === n);

// One service at C calls: the cheapest plan at both ends of the minutes range (and of calls per customer).
// low = B_LOW and the vendor's own calls-per-customer ratio; high = B_HIGH and one call per customer.
export function rangeAt(line, C) {
  const lo = bestPlan(line.plans, C, B_LOW, CPU_HIGH), hi = bestPlan(line.plans, C, B_HIGH, CPU_LOW);
  return { low: lo?.cost ?? null, high: hi?.cost ?? null, lowTier: lo?.tier ?? null, highTier: hi?.tier ?? null, computable: Boolean(lo && hi) };
}
export function pointAt(line, C, B, cpu = CPU_LOW) {
  const b = bestPlan(line.plans, C, B, cpu);
  return { cost: b?.cost ?? null, tier: b?.tier ?? null, computable: Boolean(b) };
}

// Grid and R6 lowest group per type and volume.
export function grid(type) {
  const lines = LINES.filter((l) => l.type === type);
  return lines.map((l) => ({ name: l.name, at: Object.fromEntries(GRID.map((C) => [C, rangeAt(l, C)])) }));
}
export function lowestAt(type, C) {
  const m = new Map(LINES.filter((l) => l.type === type).map((l) => [l.name, rangeAt(l, C)]));
  return lowestGroup(m);
}

// Plan steps: the cheapest plan for C = 1 .. CMAX at the default minutes per call; returns [{ tier, from, to }].
// A service stays on its current plan while that plan is still tied for cheapest (no step on a tie).
// tier null = no plan of the service can be priced there (its terms leave out the overage rate).
export function steps(line, B = B_DEFAULT, cpu = CPU_LOW, cmax = CMAX) {
  const out = [];
  for (let C = 1; C <= cmax; C++) {
    const { best, costs } = priceLine(line.plans, C, B, cpu);
    let t = best?.tier ?? null;
    const last = out.at(-1);
    if (last && last.tier !== null && best) {
      const i = line.plans.findIndex((p) => p.name === last.tier);
      if (i >= 0 && costs[i] != null && Math.round(costs[i] * 100) / 100 === best.cost) t = last.tier;
    }
    if (last && last.tier === t) last.to = C;
    else out.push({ tier: t, from: C, to: C });
  }
  return out;
}

// Billing rules: the shared-ledger billing quotes per service, and what a 2:10 call bills as under its rounding step.
export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export function billedSeconds(incSeconds, seconds = EXAMPLE_SECONDS) {
  if (!incSeconds) return null;
  return Math.ceil(seconds / incSeconds - 1e-9) * incSeconds;
}
export const BILLING_VENDORS = ['AnswerConnect', 'AnswerForce', 'MAP Communications', 'notifyMD', 'Ruby', 'PATLive', 'Moneypenny', 'Abby Connect', 'Specialty Answering Service', 'ReceptionHQ'];
export function billingRow(vendor) {
  const plans = plansFor([vendor]).filter((p) => p.billing_unit !== 'call');
  const incs = [...new Set(plans.map((p) => p.billing_increment_seconds).filter((x) => x != null))];
  const quotes = quotesFor(vendor).filter((q) => q.field === 'billing_increment');
  return { vendor, incs, quotes, perCall: plansFor([vendor]).some((p) => p.billing_unit === 'call') };
}

// Where a service sells something the ledger does not price that may cost less, so an estimate is an upper limit
// (fact-check of site PR #133, 2026-12-23). Read on each service's own pricing page on PLAN_LIMITS_READ:
//   next      price of the next larger plan above our last one: the mark shows only when our figure is higher than that
//             (AnswerForce 800 minutes, PATLive 2,000, Specialty Answering Service 2,500, ReceptionHQ MyAssistant and
//             MyDiary 600, Smith.ai's AI tier for 1,000+ calls, '$1,000+'). ReceptionHQ ReceptionistPlus has none: its
//             larger plans cost more than our figure at every number the calculator takes.
//             until = beyond this many minutes its pay-as-you-go plan beats every larger plan with a published price
//   maybe     AnswerConnect: its plans page is a lead form since 2026-12-20, so larger plans cannot be read; mark past our last plan
//   packs     ServiceAgent: bigger credit packs cost less per credit. Mark from the second small pack on, and where its
//             biggest plan is used for up to this many credits (the plan before it plus one big pack can cost less)
//   topup     BotNira: one-time top-ups with no stated minutes. Mark beyond this many minutes (its middle plan's limit)
//   low       Specialty Answering Service: a plan whose included minutes are not stated. Mark at or below this many minutes
export const PLAN_LIMITS_READ = '2026-12-23';
export const PLAN_LIMITS = {
  AnswerForce: { next: 1069 }, PATLive: { next: 2899 }, 'ReceptionHQ MyAssistant': { next: 1115, until: 2166 }, 'ReceptionHQ MyDiary': { next: 1115, until: 2166 },
  'Smith.ai': { next: 1000 }, AnswerConnect: { maybe: true }, ServiceAgent: { packs: 13000 }, BotNira: { topup: 500 },
  'Specialty Answering Service': { next: 2929, low: 100, lowPlan: 'Economy' },
};

// What the page does NOT price, with the reason, so a reader knows the edges.
export const NOT_PRICED = [
  { name: 'Posh', reason: 'ranks first in Google for this question but is not in our price ledger yet' },
  { name: 'ReceptionHQ MessageExpress', reason: 'takes messages only, with no call transfers, so it is not like-for-like' },
  { name: 'CallCow', reason: 'runs on your own Twilio account, whose phone charges its price leaves out' },
  { name: 'Nexa', reason: 'does not publish its prices' },
];

// Checks run at build and in tests: every line has plans, every plan has what the math needs.
export function billcalcProblems(lines = LINES) {
  const bad = [];
  const names = lines.map((l) => l.name);
  if (new Set(names).size !== names.length) bad.push('duplicate line name');
  for (const l of lines) {
    if (!['live', 'ai'].includes(l.type)) bad.push(`${l.name} type`);
    if (!l.plans.length) bad.push(`${l.name} has no plans`);
    for (const p of l.plans) {
      if (!['minute', 'call', 'credit', 'unique'].includes(p.unit)) bad.push(`${l.name} ${p.name} unit`);
      if (!['overage', 'packs', 'stop'].includes(p.rule)) bad.push(`${l.name} ${p.name} rule`);
      if (p.unit === 'credit' && !(p.cpm > 0)) bad.push(`${l.name} ${p.name} credits per minute`);
      if (p.rule === 'packs' && !(p.pack?.credits > 0 && p.pack?.usd > 0)) bad.push(`${l.name} ${p.name} pack`);
    }
  }
  return bad;
}
