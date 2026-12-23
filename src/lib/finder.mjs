// Picker + service cards (skill page-ux.md U2, U3; Plan LATEST 213bp item A1). Shared by every page that has the
// picker: the page hands over one card per service with its costs at the fixed call volumes (computed by the page's
// own engine), and this file adds what the component needs: card order per volume, bar lengths, and the plans the
// reader's browser needs to price a call number of their own.
//
// Rule 17 (computed numbers come from code, custom input uses the same shared code): the custom number is priced by
// priceLine (src/lib/billmath.mjs), the calculator's function, whose source text is copied into the page. To make sure
// that function and the page's own engine agree, finishCards() prices every card at every fixed volume BOTH ways and
// fails the build on any difference, in the number or in the text shown.
import { B_LOW, B_HIGH, ASSUMPTIONS, range } from './ledger.mjs';
import { priceLine } from './billmath.mjs';
import { fromLedger } from './billcalc.mjs';
import { affOf } from './affiliate.mjs';

export const CUSTOM_MIN = 1;
export const CUSTOM_MAX = 600; // same ceiling as the calculator page (billcalc CMAX)
export const CPU_LOW = ASSUMPTIONS.calls_per_unique_customer.low;
export const CPU_HIGH = ASSUMPTIONS.calls_per_unique_customer.high;

// Money text for the browser. ONE self-contained function, no imports: its source text is copied into the page.
// Same output as ledger.mjs usd()/range() for amounts rounded to cents (checked at build by finishCards).
export function fmtRange(lo, hi) {
  var f = function (x) { return '$' + x.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(x) ? 0 : 2, maximumFractionDigits: 2 }); };
  return lo === hi ? f(lo) : f(lo) + ' to ' + f(hi);
}

// The plans of a shared-ledger line, in the calculator's plan shape, for both ends of the range.
// Abby Connect bills an AI minute as half an Abby Minute: low end = all AI (factor 0.5), high end = all human (R4).
export function calcFromLedger(plans) {
  const abby = plans.some((p) => p.billing_unit === 'abby_minute');
  return { lo: plans.map((p) => fromLedger(p, abby ? 0.5 : 1)), hi: plans.map((p) => fromLedger(p, 1)) };
}
// A calculator line (billcalc LINES entry): the same plans at both ends.
export const calcFromLine = (line) => ({ lo: line.plans, hi: line.plans });

// A card's cost at C calls from its plans. ONE self-contained function, no imports: its source text is copied into
// the page, so the build (the check in finishCards) and the reader's browser run the very same code.
// calc is one of:
//   { lo, hi, add? }  one service: its plans for the low end and the high end (hi 0/absent = same plans); add = a
//                     per-call charge added at the high end only (page #2: ReceptionHQ's after-hours surcharge)
//   { group: [...] }  a range across services (lowest low to highest high); services that cannot be priced at C are
//                     left out and counted, so the page can say so
//   { fixed: {low, high} }  a cost that does not depend on the call number (an employee)
// low end = K.bl minutes a call and the vendor's own calls-per-caller ratio (K.ch); high end = K.bh minutes and one
// call per caller (K.cl): the same ends as billcalc rangeAt(). Returns { low, high, n, of } or null.
export function rangeOf(calc, C, priceLine, K) {
  var one = function (L) {
    var lo = priceLine(L.lo, C, K.bl, K.ch).best, hi = priceLine(L.hi || L.lo, C, K.bh, K.cl).best;
    if (!lo || !hi) return null;
    var h = hi.cost;
    if (L.add) h = Math.round((h + L.add * C) * 100) / 100;
    return { low: lo.cost, high: h };
  };
  if (calc.fixed) return { low: calc.fixed.low, high: calc.fixed.high, n: 1, of: 1 };
  if (!calc.group) { var r = one(calc); return r ? { low: r.low, high: r.high, n: 1, of: 1 } : null; }
  var low = Infinity, high = -Infinity, n = 0;
  for (var i = 0; i < calc.group.length; i++) {
    var g = one(calc.group[i]);
    if (!g) continue;
    n++; if (g.low < low) low = g.low; if (g.high > high) high = g.high;
  }
  return n ? { low: low, high: high, n: n, of: calc.group.length } : null;
}
export const K = { bl: B_LOW, bh: B_HIGH, cl: CPU_LOW, ch: CPU_HIGH };
export function calcRange(calc, C) {
  const r = rangeOf(calc, C, priceLine, K);
  return r && r.n === r.of ? { low: r.low, high: r.high, computable: true } : { low: null, high: null, computable: false };
}

// cards: [{ vendor, name, cost: { [C]: { low, high, computable } }, calc?, ... }]
// Returns the cards in the order of the default volume, each with: order { [C]: position }, bar { [C]: { solid, span } }
// (percent of the highest estimate among the cards at that volume) and text { [C]: money text }.
// Order: the low estimate, then the high estimate. A card marked rankLast (a price that leaves out a cost we cannot
// price) comes after the others, and cards that cannot be priced go last, in the order given.
export function finishCards(cards, scenarios, defaultC, { page = 'page' } = {}) {
  const fail = (m) => { throw new Error(`Finder (${page}): ${m}`); };
  if (!scenarios.includes(defaultC)) fail('default volume is not a priced volume');
  if (new Set(cards.map((c) => c.vendor)).size !== cards.length) fail('two cards for one vendor');
  for (const c of cards) {
    if (!c.calc) continue;
    for (const C of scenarios) {
      const a = c.cost[C], b = calcRange(c.calc, C);
      if (!a.computable) fail(`${c.name} has plans for a custom number but no cost at ${C} calls`);
      if (!b.computable || a.low !== b.low || a.high !== b.high) fail(`${c.name} at ${C} calls: the page's engine gives ${a.low} to ${a.high}, the calculator's function ${b.low} to ${b.high}`);
      if (fmtRange(b.low, b.high) !== range(a)) fail(`${c.name} at ${C} calls: money text differs (${fmtRange(b.low, b.high)} vs ${range(a)})`);
    }
  }
  const rank = (C) => {
    const ok = cards.filter((c) => c.cost[C].computable && !c.rankLast).sort((a, b) => a.cost[C].low - b.cost[C].low || a.cost[C].high - b.cost[C].high);
    return [...ok, ...cards.filter((c) => c.cost[C].computable && c.rankLast), ...cards.filter((c) => !c.cost[C].computable)];
  };
  const order = Object.fromEntries(scenarios.map((C) => [C, rank(C)]));
  const max = Object.fromEntries(scenarios.map((C) => [C, Math.max(0, ...cards.filter((c) => c.cost[C].computable).map((c) => c.cost[C].high))]));
  const pct = (n, C) => (max[C] ? Math.round((n / max[C]) * 1000) / 10 : 0);
  return order[defaultC].map((c) => ({
    ...c,
    aff: affOf(c.vendor), // paid link (data/affiliates.json); attached after ranking, so it can never change the order
    order: Object.fromEntries(scenarios.map((C) => [C, order[C].indexOf(c)])),
    bar: Object.fromEntries(scenarios.map((C) => [C, c.cost[C].computable ? { solid: pct(c.cost[C].low, C), span: Math.max(0, Math.round((pct(c.cost[C].high, C) - pct(c.cost[C].low, C)) * 10) / 10) } : null])),
    text: Object.fromEntries(scenarios.map((C) => [C, c.cost[C].computable ? range(c.cost[C]) : null])),
  }));
}

// Three card facts every shared-ledger line has (same reading as the hub page): the words shown are the ledger's own.
export const trialState = (s) => (/^not stated/i.test(s) ? 'unknown' : /^no\b/i.test(s) ? 'no' : 'yes');
export const contractState = (s) => (/^not stated/i.test(s) || /no contract stated/i.test(s) ? 'unknown' : /^(month to month|no contracts?)\b/i.test(s) ? 'yes' : 'no');
export const spanishState = (s) => (/add-on|\$/.test(s) ? 'extra' : /spanish/i.test(s) && !/not named/i.test(s) ? 'yes' : 'unknown');
// Card wording only (213gd plain-wording sweep, 2026-12-10): the ledger keeps its own short words and the marks are
// read from them; a card shows the same fact as a plain sentence. Unmapped values show as written, first letter upper.
export const PLAIN_TERM = {
  '14 days or 500 Abby Minutes, whichever comes first (its terms)': '14 days or 500 Abby Minutes, whichever comes first, say its terms',
  'no trial for new clients (its legal page)': 'No trial for new clients, says its legal page',
  'no trial in the US': 'No free trial in the US, says its pricing page',
  'English and Spanish, included in every live plan': 'English and Spanish, included in every live plan',
  'Spanish add-on, from $30 a month (its price sheet)': 'Spanish add-on from $30 a month, says its price sheet',
  '7 days (its trial page)': '7 days, says its trial page',
  'not stated on this page': 'Not stated on its pricing page',
  '14 days or 200 minutes, whichever comes first (its terms)': '14 days or 200 minutes, whichever comes first, say its terms',
  'Spanish-speaking staff (its bilingual page; extra cost not stated)': 'Spanish-speaking staff, says its bilingual page; whether Spanish costs extra is not stated',
  'free trial and demo offered (length not stated)': 'Free trial and demo offered; length not stated',
  "month to month (30 days' notice to cancel after the first 30 days, its terms)": "Month to month; its terms ask for 30 days' notice to cancel after the first 30 days",
  '90-day minimum, then month to month (its terms)': 'Its terms set a 90-day minimum, then month to month',
  "no contract (one full calendar month's notice to cancel, its terms)": "No contract; its terms ask for one full calendar month's notice to cancel",
  'month to month (no long-term contract)': 'Month to month, with no long-term contract',
  'month to month (10% off if you subscribe for 12 months)': 'Month to month; 10% off if you subscribe for 12 months',
  'English and Spanish (AI use not stated)': 'English and Spanish answering',
  'English and Spanish receptionists (HVAC page)': 'English and Spanish receptionists, says its HVAC page',
  '20+ languages (Spanish not named)': 'More than 20 languages; Spanish not named',
  'bilingual answering (languages not stated)': 'Bilingual answering; languages not named',
  'not stated on plans': 'Not stated on its plans',
  'Spanish line add-on $1.00 per call': 'A Spanish line costs $1.00 extra per call',
};
export const plainTerm = (t) => t.split(' / ').map((x) => PLAIN_TERM[x] ?? x.charAt(0).toUpperCase() + x.slice(1)).join(' / ');
export function ledgerFacts(plans) {
  const term = (f) => [...new Set(plans.map((p) => p[f] ?? 'not stated'))].join(' / ');
  const t = term('free_trial'), c = term('contract'), b = term('bilingual');
  return { trial: { s: trialState(t), text: plainTerm(t) }, contract: { s: contractState(c), text: plainTerm(c) }, spanish: { s: spanishState(b), text: plainTerm(b) } };
}

// Ribbon words for a card at one volume: all = the R6 lowest group of every priced service, live = of the live ones.
// A group of more than one means similar cost (no service's highest estimate is below another's lowest), so no card
// is called "the" lowest there.
export const ribbonFor = (k, all, live) => (all.includes(k) ? (all.length > 1 ? 'One of the lowest, any type' : 'Lowest cost, any type')
  : live.includes(k) ? (live.length > 1 ? 'One of the lowest with live (human) answering' : 'Lowest with live (human) answering') : null);
// A cost object for a service with no published price.
export const noCost = (scenarios) => Object.fromEntries(scenarios.map((C) => [C, { low: null, high: null, computable: false }]));

// Adds the "Other" call number to a picker's volume group, in the browser. ONE self-contained function: its source
// text is copied into the page by the picker component and by the home page. render(C) is called with a valid whole
// number each time the reader changes it. A page without JavaScript never sees the control.
export function addOther(seg, F, render) {
  var radio = document.createElement('input'); radio.type = 'radio'; radio.name = 'calls'; radio.id = 'cx'; radio.value = 'x';
  var label = document.createElement('label'); label.htmlFor = 'cx'; label.textContent = 'Other';
  var num = document.createElement('input'); num.type = 'number'; num.id = 'cnum'; num.className = 'cnum'; num.min = F.min; num.max = F.max; num.step = 1; num.value = F.start; num.inputMode = 'numeric';
  num.setAttribute('aria-label', 'Calls a month, ' + F.min + ' to ' + F.max);
  var msg = document.createElement('span'); msg.className = 'cmsg'; msg.setAttribute('role', 'status');
  seg.appendChild(radio); seg.appendChild(label); seg.appendChild(num); seg.appendChild(msg);
  var go = function () {
    var C = Number(num.value), ok = Number.isInteger(C) && C >= F.min && C <= F.max;
    msg.textContent = ok ? '' : 'Enter a whole number from ' + F.min + ' to ' + F.max + '.';
    if (ok) render(C);
  };
  num.addEventListener('input', go);
  radio.addEventListener('change', function () { go(); num.focus(); });
  go();
}

// Hand-over of the call number the reader picked on the home page to the comparison page they open next, in the URL
// fragment (#calls=137): a fragment is never sent to the server and makes no second URL for search engines. TWO
// self-contained functions (their source text is copied into the pages, like addOther). F carries min and max.
export function hubHref(base, C, F) {
  var ok = Number.isInteger(C) && C >= F.min && C <= F.max;
  return base.split('#')[0] + (ok ? '#calls=' + C : '');
}
// Returns the whole number in a "#calls=N" fragment when it is within min..max, else null (anything else is ignored).
export function callsFromHash(hash, F) {
  var m = /^#calls=(\d{1,4})$/.exec(hash || ''), C = m ? Number(m[1]) : NaN;
  return Number.isInteger(C) && C >= F.min && C <= F.max ? C : null;
}
