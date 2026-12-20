// One date rule for the money pages (PR-UX2, Plan LATEST 208b). Every date a page shows comes from its own data:
// - "Prices checked" (the H1/title month, the line above the cost table and the per-service column) = the dates the
//   prices were checked: a ledger plan's checked_on, or the date of the quote a price comes from.
// - "Updated" (byline and JSON-LD dateModified) = the latest date anything on the page was read or changed (prices,
//   terms, quotes, change log), never earlier than the publish date. It can be later than the price check when terms
//   were read after the prices.
// A page never types a month or date by hand; the build fails on a date that is not YYYY-MM-DD.
import { fmtDate } from './ledger.mjs';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const parts = (iso) => {
  if (!ISO.test(iso)) throw new Error(`date rule: "${iso}" is not YYYY-MM-DD`);
  return iso.split('-').map(Number);
};

export const monthYear = (iso) => { const [y, m] = parts(iso); return `${MONTHS[m - 1]} ${y}`; };
export const monthYearShort = (iso) => { const [y, m] = parts(iso); return `${MONTHS[m - 1].slice(0, 3)} ${y}`; };

// "November 29 to 30, 2026", "November 29 to December 1, 2026", or one date.
export function spanText(first, last) {
  const [y1, m1, d1] = parts(first), [y2, m2, d2] = parts(last);
  if (first === last) return fmtDate(first);
  if (y1 === y2 && m1 === m2) return `${MONTHS[m1 - 1]} ${d1} to ${d2}, ${y1}`;
  if (y1 === y2) return `${MONTHS[m1 - 1]} ${d1} to ${MONTHS[m2 - 1]} ${d2}, ${y1}`;
  return `${fmtDate(first)} to ${fmtDate(last)}`;
}

// Every date carried by ledger plans: price check, quote dates and change log dates.
export const datesOfPlans = (plans) => plans.flatMap((p) => [
  p.checked_on,
  ...(p.sources ?? []).map((s) => s.date),
  ...(p.change_log ?? []).map((c) => c.date),
]);

// The cost pages (cost calculator, AI vs human, missed-call statistics) show only what the cost estimate reads: price,
// included minutes or calls, overage, billing unit and increment, setup fee and credit pool, plus plan names and price
// status. They show no trial, language, HIPAA, contract or fee-note cells. So their 'Updated' follows these fields only,
// not every term a shared plan carries; a terms re-read on a plan (bilingual, trial, HIPAA) no longer moves a date
// whose page text did not change (Plan 213ii-5 minor; design 213ip-36). A new cost field the estimate reads must be added here.
// 'included' (ReceptionHQ's minutes and calls quotes) and 'service_type' (which plans the estimate prices) are source names, not plan fields.
// 'checked_on' is left out on purpose: the price quotes carry their own dates.
export const COST_SOURCE_FIELDS = ['price', 'price_status', 'plan', 'service_type', 'included', 'minutes_included', 'calls_included', 'overage', 'billing_unit', 'billing_increment', 'setup_fee'];
export const COST_LOG_FIELDS = ['price_usd_per_month', 'price_status', 'price_source_url', 'plan', 'plans', 'minutes_included', 'calls_included', 'overage_usd_per_minute', 'overage_usd_per_call', 'overage_credit_pool_minutes', 'billing_unit', 'billing_increment_seconds', 'billing_increment_source', 'billing_rule', 'setup_fee_usd', 'setup_fee_text'];
export const datesOfCostInputs = (plans) => plans.flatMap((p) => [
  ...(p.sources ?? []).filter((s) => COST_SOURCE_FIELDS.includes(s.field)).map((s) => s.date),
  ...(p.change_log ?? []).filter((c) => COST_LOG_FIELDS.includes(c.field)).map((c) => c.date),
]);

export function pageDates({ priceDates, factDates = [], published }) {
  const prices = [...new Set(priceDates)].sort();
  if (!prices.length) throw new Error('date rule: page has no price-check dates');
  const all = [...prices, ...factDates, published].filter((d) => d != null);
  all.forEach(parts);
  const first = prices[0], last = prices.at(-1);
  const updated = all.sort().at(-1);
  return {
    checked: { first, last },
    checkedSpan: spanText(first, last),
    checkedMonth: monthYear(last),
    checkedMonthShort: monthYearShort(last),
    updated,
  };
}

// Every date in a page's own data file (keys 'date', 'updated', 'checked_on'), at any depth.
export function datesIn(obj) {
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) {
      if (['date', 'updated', 'checked_on', 'read_on'].includes(k) && typeof v === 'string') out.push(v);
      else walk(v);
    }
  };
  walk(obj);
  return out;
}

// Read date of a 'not stated' / 'not found' cell (Oded's S1, 2026-12-18, Plan 213im-7). A silence cell gets its own
// 'read_on' only when its pages are re-read for that silence (chat or ledger-mode check; never the weekly code date
// refresh, which cannot prove an absence). Until a cell has one, the page shows its old date (fallback).
export function silenceDate(cell, fallback) {
  const d = cell?.read_on;
  if (d == null) return fallback;
  parts(d);
  return d;
}
