// Ledger helpers and the cost engine for scenario costs.
// Rules: data/cost-rules.md (R1-R6). Inputs: data/vendors.json and data/assumptions.json.
// Every number a page shows comes from here; nothing is typed into page templates.
import vendorsFile from '../../data/vendors.json' with { type: 'json' };
import assumptions from '../../data/assumptions.json' with { type: 'json' };

export const LEDGER = vendorsFile;
export const ASSUMPTIONS = assumptions;
export const SCENARIOS = assumptions.scenarios_calls_per_month.value;
export const B_LOW = assumptions.minutes_per_call.low;
export const B_HIGH = assumptions.minutes_per_call.high;

// A "line" is one vendor, or one product line of a vendor that sells several (ReceptionHQ).
const RHQ_LINES = [
  ['MessageExpress', 'MessageExpress'],
  ['Message Express', 'MessageExpress'],
  ['ReceptionistPlus', 'ReceptionistPlus'],
  ['MyAssistant', 'MyAssistant'],
  ['MyDiary', 'MyDiary'],
];
export function lineOf(plan) {
  if (plan.vendor !== 'ReceptionHQ') return plan.vendor;
  const hit = RHQ_LINES.find(([prefix]) => plan.plan.startsWith(prefix));
  return hit ? `ReceptionHQ ${hit[1]}` : plan.vendor;
}

// Lines that may not win a verdict slot (decision 7A: message-taking only).
export const NOT_A_CANDIDATE = new Set(['ReceptionHQ MessageExpress']);

export function plansFor(vendors) {
  const set = new Set(vendors);
  return LEDGER.plans.filter((p) => set.has(p.vendor));
}

export function linesFor(vendors) {
  const lines = new Map();
  for (const p of plansFor(vendors)) {
    const key = lineOf(p);
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push(p);
  }
  return lines;
}

// R1 / R3 / R4 tier cost on billed minutes; null when not computable (overage not stated).
// R3: an included overage credit pool (Frontdesk) covers its minutes before the overage rate applies.
function tierByMinutes(p, used) {
  const P = p.price_usd_per_month, I = p.minutes_included, O = p.overage_usd_per_minute;
  if (P == null || I == null) return null;
  const over = Math.max(0, used - I - (p.overage_credit_pool_minutes ?? 0));
  if (over === 0) return P;
  if (O == null) return null;
  return P + over * O;
}

// R2 tier cost per call.
function tierByCalls(p, calls) {
  const P = p.price_usd_per_month, I = p.calls_included, O = p.overage_usd_per_call;
  if (P == null || I == null) return null;
  const over = Math.max(0, calls - I);
  if (over === 0) return P;
  if (O == null) return null;
  return P + over * O;
}

// Cheapest computable tier. On a tie in cost, the tier with more included minutes/calls wins
// (same price, less overage exposure).
function cheapest(plans, fn) {
  let best = null;
  for (const p of plans) {
    const v = fn(p);
    if (v == null) continue;
    const cost = Math.round(v * 100) / 100;
    const inc = p.minutes_included ?? p.calls_included ?? 0;
    if (!best || cost < best.cost || (cost === best.cost && inc > best.inc)) best = { cost, tier: p.plan, inc };
  }
  return best;
}

// Cost of ONE plan at C calls/month at one end of the range ('low' | 'high'); null when not computable.
// R2 per call; R4 Abby: low = all AI at B_low (an AI minute bills half an Abby Minute), high = all human at B_high;
// R1/R3 per minute: B_low / B_high billed minutes per call.
export function tierCost(p, C, end) {
  if (p.billing_unit === 'call') return tierByCalls(p, C);
  if (p.billing_unit === 'abby_minute') return tierByMinutes(p, end === 'low' ? C * B_LOW * 0.5 : C * B_HIGH);
  return tierByMinutes(p, C * (end === 'low' ? B_LOW : B_HIGH));
}

// Cost of one line at C calls/month: { low, high, lowTier, highTier, computable }.
export function lineCost(plans, C) {
  const lo = cheapest(plans, (p) => tierCost(p, C, 'low'));
  const hi = cheapest(plans, (p) => tierCost(p, C, 'high'));
  return {
    low: lo ? lo.cost : null,
    high: hi ? hi.cost : null,
    lowTier: lo ? lo.tier : null,
    highTier: hi ? hi.tier : null,
    computable: Boolean(lo && hi),
  };
}

// R6: the group nobody beats (A beats B only if A.high < B.low).
export function lowestGroup(costByLine) {
  const c = [...costByLine.entries()].filter(([, v]) => v.computable);
  return c.filter(([name, v]) => !c.some(([other, w]) => other !== name && w.high < v.low)).map(([name]) => name);
}

// Whole dollars without decimals; cents with 2; a derived rate like 2.995 keeps 3 (never rounded away).
export const usd = (n) => {
  if (n == null) return 'not computable';
  const dec = Number.isInteger(n) ? 0 : Math.abs(Math.round(n * 100) - n * 100) < 1e-9 ? 2 : 3;
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
};
// Setup fee cell. A vendor whose terms say a setup fee is charged but publish no amount (Nexa) carries setup_fee_text
// in the ledger; the number stays null so no cost ever uses it (ledger follow-up PR, Plan LATEST 213fx).
export const setupCell = (p) => (p.setup_fee_usd == null ? (p.setup_fee_text ?? 'not stated') : p.setup_fee_usd === 0 ? 'none' : usd(p.setup_fee_usd));
export const range = (c) => (!c.computable ? 'not computable' : c.low === c.high ? usd(c.low) : `${usd(c.low)} to ${usd(c.high)}`);

// PR-UX3 row 12 (Plan LATEST 204/208): the ledger's billing rules use AnswerConnect's and AnswerForce's term 'patch
// time' (AnswerConnect's terms: "time spent patching a customer call forward"). Pages show it in plain words; the data
// keeps the vendor's term, so the build guards that match it are unchanged.
export const plainRule = (s) => (typeof s === 'string' ? s.replace(/\bpatch time\b/g, 'time spent forwarding calls to you') : s);

export function fmtDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// Unique source quotes per vendor (field, quote, url, date, method), in ledger order.
export function quotesFor(vendor) {
  const seen = new Set();
  const out = [];
  for (const p of LEDGER.plans.filter((x) => x.vendor === vendor)) {
    for (const s of p.sources) {
      const k = [s.field, s.quote, s.url, s.date].join('|');
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(s);
    }
  }
  return out;
}

export function changeLogFor(vendors) {
  const set = new Set(vendors);
  return LEDGER.plans
    .filter((p) => set.has(p.vendor))
    .flatMap((p) => p.change_log.map((c) => ({ ...c, vendor: p.vendor, plan: p.plan })))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function checkedRange(plans) {
  const d = [...new Set(plans.map((p) => p.checked_on))].sort();
  return { first: d[0], last: d[d.length - 1] };
}

// Change-log row labels shared by every page (213gp checker note, 2026-12-10): a page's own FIELD map wins, then this
// one; a field with neither label fails the build, so no raw key such as setup_fee_text ever shows to readers.
export const CHANGE_FIELD = { minutes_included: 'included minutes', billing_increment_source: 'page the billing rule was read from', hipaa_stated: 'HIPAA statement', after_hours_surcharge: 'after-hours surcharge', price_usd_per_month: 'monthly price', overage_usd_per_minute: 'overage per minute', price_status: 'price shown', plan: 'plan name', plans: 'plans', billing_rule: 'billing and rounding', billing_increment_seconds: 'billing step', overage_credit_pool_minutes: 'included overage credit pool', contract: 'contract', free_trial: 'free trial', bilingual: 'languages', parent_company: 'parent company', price_source_url: 'page the prices were read from', setup_fee_text: 'setup fee', seasonal_pause: 'seasonal pause package' };
export function changeLabel(field, own = {}) {
  const l = own[field] ?? CHANGE_FIELD[field];
  if (!l) throw new Error(`change-log field has no reader label: ${field}`);
  return l;
}
// URL-valued change-log fields show as a host name, not a raw link.
export const URL_FIELDS = new Set(['price_source_url', 'billing_increment_source']);
