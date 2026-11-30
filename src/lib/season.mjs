// HVAC Seasonal Flex Table + 12-month cost model (page #4 asset, brief #4).
// Data: data/hvac-flex.json (plan-change terms), data/hvac-curve.json (Google Trends proxy), data/vendors.json (prices).
// Decisions (Oded, 2026-11-30): D20 A1 curve scaled so the 12-month average = each scenario;
// D21 A1 Frontdesk months above its stated interactions/day show "not computable"; D23 A1 after-hours surcharges excluded.
import flexFile from '../../data/hvac-flex.json' with { type: 'json' };
import curveFile from '../../data/hvac-curve.json' with { type: 'json' };
import { tierCost } from './ledger.mjs';

export const FLEX = flexFile;
export const CURVE_SRC = curveFile.source;
export const GATE_SHARE = 0.5;
export const CELLS = ['resize', 'rollover', 'notice', 'increment'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// ---- asset gate: a cell counts only when stated with a quote (D16 A2 logic)
export const cellChecked = (c) => c?.status === 'stated' && (c.sources?.length ?? 0) > 0;
export function flexGate(data = flexFile) {
  const checked = data.vendors.reduce((n, v) => n + CELLS.filter((k) => cellChecked(v[k])).length, 0);
  const total = data.vendors.length * CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}
export function flexProblems(data = flexFile) {
  const bad = [];
  const q = (where, s) => { if (!s.url || !s.quote || !/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) bad.push(where); };
  for (const v of data.vendors) {
    for (const k of CELLS) {
      const c = v[k];
      if (!c) { bad.push(`${v.vendor} ${k}: missing`); continue; }
      (c.sources ?? []).forEach((s) => q(`${v.vendor} ${k}`, s));
      if (c.status === 'stated' && !(c.sources?.length)) bad.push(`${v.vendor} ${k}: "stated" without a quote`);
      if (c.status === 'stated' && !c.rule) bad.push(`${v.vendor} ${k}: "stated" without a rule summary`);
      if (c.status === 'not_stated' && !(c.checked?.length)) bad.push(`${v.vendor} ${k}: "not stated" without the pages read`);
    }
    (v.other ?? []).forEach((o) => o.sources.forEach((s) => q(`${v.vendor} other`, s)));
    if (!['both', 'up_only', 'single_plan', 'not_stated'].includes(v.resize_model)) bad.push(`${v.vendor}: bad resize_model`);
  }
  for (const s of data.safety_sources ?? []) if (!s.url || !s.quotes?.length || !s.date) bad.push(`safety ${s.topic}`);
  return bad;
}
export const flexRow = (vendor) => flexFile.vendors.find((v) => v.vendor === vendor);

// ---- seasonal curve: Google Trends weekly interest, "ac repair" + "furnace repair" (one shared 0-100 scale).
// Each week goes to the calendar month of its midpoint (Sunday start + 3 days). Years run November to October.
// Each year is scaled to its own 12-month average, then the years are averaged month by month, so a jump in
// overall search interest between years does not tilt the shape. The result averages 1.0 over 12 months.
export function seasonalCurve(weeks = curveFile.weeks) {
  const years = new Map();
  for (const w of weeks) {
    const d = new Date(`${w.week_start}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 3);
    const m = d.getUTCMonth();
    const y = m >= 10 ? d.getUTCFullYear() + 1 : d.getUTCFullYear(); // Nov-Oct year, named by its October
    if (!years.has(y)) years.set(y, Array.from({ length: 12 }, () => []));
    years.get(y)[m].push(w.ac_repair + w.furnace_repair);
  }
  const shapes = [];
  for (const [, months] of years) {
    if (months.some((a) => a.length === 0)) continue; // incomplete year
    const mean = months.map((a) => a.reduce((x, y) => x + y, 0) / a.length);
    const avg = mean.reduce((x, y) => x + y, 0) / 12;
    shapes.push(mean.map((x) => x / avg));
  }
  const curve = MONTHS.map((_, m) => shapes.reduce((x, s) => x + s[m], 0) / shapes.length);
  return { curve, years: shapes.length };
}

// Calls per month for a scenario S (D20 A1): S x curve[m], rounded to whole calls by the largest-remainder
// method so the 12 months add up to exactly 12 x S (the same yearly total as an even year).
export function monthlyCalls(S, curve) {
  const raw = curve.map((f) => S * f);
  const out = raw.map(Math.floor);
  let left = Math.round(12 * S) - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, m) => [x - Math.floor(x), m]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let i = 0; i < left; i++) out[order[i][1]] += 1;
  return out;
}

const cents = (x) => Math.round(x * 100) / 100;
const sumCents = (a) => cents(a.reduce((x, y) => x + y, 0));
const EPS = 1e-9;

// 12-month cost of one line at one end ('low' | 'high'), two ways.
// stay   = the single plan with the lowest 12-month total (every month must be computable on it).
// resize = best case under the vendor's stated rule: 'both' = cheapest plan each month; 'up_only' = cheapest path
//          that never moves down (dynamic programming over plans ordered by price); 'single_plan' = same as stay.
// Returns { total, months:[{calls,cost,tier}], why } with total null when not computable.
export function annualCost(plans, calls, end, model, opts = {}) {
  const maxPerDay = opts.maxPerDay ?? null;
  const tooBusy = calls.map((c, m) => maxPerDay != null && c / DAYS[m] > maxPerDay);
  if (tooBusy.some(Boolean)) {
    const ms = MONTH_NAMES.filter((_, m) => tooBusy[m]);
    return { total: null, why: `above ${maxPerDay} interactions a day in ${ms.join(', ')}`, busyMonths: ms };
  }
  if (model === 'not_stated') return { total: null, why: 'plan-change terms not stated' };
  // Month costs stay unrounded; each 12-month total is rounded to the cent once (no per-month rounding drift).
  const grid = plans.map((p) => calls.map((c) => tierCost(p, c, end)));
  // stay
  let stay = null;
  plans.forEach((p, i) => {
    if (grid[i].some((v) => v == null)) return;
    const t = sumCents(grid[i]);
    if (!stay || t < stay.total - EPS) stay = { total: t, tier: p.plan, months: calls.map((c, m) => ({ calls: c, cost: grid[i][m], tier: p.plan })) };
  });
  if (!stay && model !== 'both') return { total: null, why: 'no single plan is computable in every month' };
  if (model === 'single_plan') return { stay, resize: stay };
  if (model === 'both') {
    const months = calls.map((c, m) => {
      let best = null;
      plans.forEach((p, i) => { const v = grid[i][m]; if (v != null && (!best || v < best.cost - EPS)) best = { calls: c, cost: v, tier: p.plan }; });
      return best;
    });
    if (months.some((x) => !x)) return { total: null, why: 'a month has no computable plan', stay };
    return { stay, resize: { total: sumCents(months.map((x) => x.cost)), months } };
  }
  // up_only
  const order = plans.map((p, i) => i).sort((a, b) => plans[a].price_usd_per_month - plans[b].price_usd_per_month);
  let prev = order.map((i) => (grid[i][0] == null ? null : { total: grid[i][0], path: [i] }));
  for (let m = 1; m < 12; m++) {
    const next = order.map((i, k) => {
      if (grid[i][m] == null) return null;
      let best = null;
      for (let j = 0; j <= k; j++) if (prev[j] && (!best || prev[j].total < best.total - EPS)) best = prev[j];
      return best ? { total: best.total + grid[i][m], path: [...best.path, i] } : null;
    });
    prev = next;
  }
  const end12 = prev.filter(Boolean).sort((a, b) => a.total - b.total)[0];
  if (!end12) return { total: null, why: 'no computable path', stay };
  return { stay, resize: { total: cents(end12.total), months: end12.path.map((i, m) => ({ calls: calls[m], cost: grid[i][m], tier: plans[i].plan })) } };
}

// Both ends for one line: { stay:{low,high}, resize:{low,high}, computable, why, detail }.
export function annualRange(plans, calls, model, opts) {
  const lo = annualCost(plans, calls, 'low', model, opts);
  const hi = annualCost(plans, calls, 'high', model, opts);
  const ok = Boolean(lo.stay && lo.resize && hi.stay && hi.resize);
  return {
    computable: ok,
    why: ok ? null : (hi.why || lo.why),
    busyMonths: hi.busyMonths || lo.busyMonths || [],
    stay: ok ? { low: lo.stay.total, high: hi.stay.total, computable: true, lowTier: lo.stay.tier, highTier: hi.stay.tier } : { computable: false },
    resize: ok ? { low: lo.resize.total, high: hi.resize.total, computable: true } : { computable: false },
    detail: { low: lo, high: hi },
  };
}
