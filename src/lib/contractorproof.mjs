// PickupFinch Contractor Call-Billing and Booking Table (page #14 asset): helpers and the asset gate.
// Data: data/contractor-proof.json (brief D107, Claude delegated, 2026-12-07; vendor set D108; reads Plan LATEST 213fq).
// Cells per vendor: (a) calls_not_billed, (b) booking, (c) trade_software, (d) trade_pages.
// Gate (brief D107): count the verifiable cells in (a) and (b). A cell counts only when it is stated with at least one
// quote from the vendor's own pages; vendor silence is shown as "not stated" and does not count. The page build fails
// if fewer than half are verifiable.
import cpFile from '../../data/contractor-proof.json' with { type: 'json' };

export const CP = cpFile;
export const GATE_SHARE = 0.5;
export const CELLS = ['calls_not_billed', 'booking', 'trade_software'];
export const GATE_CELLS = ['calls_not_billed', 'booking'];
export const TRADES = ['electricians', 'roofers', 'landscapers', 'pest_control'];
export const TRADE_LABEL = { electricians: 'Electricians', roofers: 'Roofers', landscapers: 'Landscapers', pest_control: 'Pest control' };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const A_STATUS = ['billing_rule', 'blocking_only', 'may_bill', 'billed', 'not_stated'];
const B_STATUS = ['books_estimates', 'books_site_visits', 'books_appointments', 'not_stated'];

export const cpRow = (vendor, data = cpFile) => data.vendors.find((v) => v.vendor === vendor);
export const cellChecked = (c) => Boolean(c && c.status !== 'not_stated' && (c.sources ?? []).length > 0);
export const tradeUrl = (row, t) => row.trade_pages[t]?.url ?? null;

export function cpGate(data = cpFile) {
  const checked = data.vendors.reduce((n, r) => n + GATE_CELLS.filter((k) => cellChecked(r[k])).length, 0);
  const total = data.vendors.length * GATE_CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

const quoteOk = (s) => s && s.url && s.quote && ISO.test(s.date || '');

// Every quote carries url, words and a YYYY-MM-DD date (Rule 11); "not stated" lists the pages read; a stated cell has a
// quote; every quote's page is in the vendor's list of pages read; each trade page named has its heading quoted.
export function cpProblems(data = cpFile) {
  const bad = [];
  for (const v of data.vendors) {
    const pages = v.pages ?? [];
    if (!v.contractor_page || !pages.includes(v.contractor_page)) bad.push(`${v.vendor} contractor_page`);
    if (!quoteOk(v.contractor_page_heading) || v.contractor_page_heading.url !== v.contractor_page) bad.push(`${v.vendor} contractor page heading`);
    if (!['live', 'ai', 'hybrid'].includes(v.type)) bad.push(`${v.vendor} type`);
    if (!A_STATUS.includes(v.calls_not_billed?.status)) bad.push(`${v.vendor} calls_not_billed status`);
    if (!B_STATUS.includes(v.booking?.status)) bad.push(`${v.vendor} booking status`);
    if (!['stated', 'not_stated'].includes(v.trade_software?.status)) bad.push(`${v.vendor} trade_software status`);
    for (const k of CELLS) {
      const c = v[k];
      if (!c) { bad.push(`${v.vendor} ${k} missing`); continue; }
      for (const s of c.sources ?? []) {
        if (!quoteOk(s)) bad.push(`${v.vendor} ${k} quote`);
        else if (!pages.includes(s.url)) bad.push(`${v.vendor} ${k}: ${s.url} is not in the pages read`);
      }
      if (c.status === 'not_stated' && !(c.pages_checked ?? []).length) bad.push(`${v.vendor} ${k}: "not stated" without the pages read`);
      if (c.status !== 'not_stated' && !(c.sources ?? []).length) bad.push(`${v.vendor} ${k}: "${c.status}" without a quote`);
    }
    if (v.trade_software.status === 'stated') {
      for (const t of v.trade_software.tools ?? []) if (!v.trade_software.sources.some((s) => s.quote.includes(t))) bad.push(`${v.vendor} trade_software: ${t} not in any quote`);
    }
    for (const t of v.booking.tools ?? []) if (!v.booking.sources.some((s) => s.quote.includes(t))) bad.push(`${v.vendor} booking: ${t} not in any quote`);
    for (const t of TRADES) {
      const tp = v.trade_pages?.[t];
      if (!tp) { bad.push(`${v.vendor} trade_pages.${t} missing`); continue; }
      if (tp.url) {
        if (!pages.includes(tp.url)) bad.push(`${v.vendor} ${t} page not in the pages read`);
        if (!(tp.sources ?? []).length || !tp.sources.every((s) => quoteOk(s) && s.url === tp.url)) bad.push(`${v.vendor} ${t} heading quote`);
      }
    }
  }
  for (const x of data.excluded ?? []) if (!x.reason || !(x.pages_checked ?? []).length || !ISO.test(x.date || '')) bad.push(`excluded ${x.vendor}`);
  for (const x of data.discrepancies ?? []) if (!(x.urls ?? []).length || !x.note || !ISO.test(x.date || '')) bad.push(`discrepancy ${x.vendor}`);
  return bad;
}

// All quotes of one vendor, cell by cell, in data order (trade-page headings last).
export const quotesOf = (vendor, data = cpFile) => {
  const r = cpRow(vendor, data);
  return [
    ...CELLS.flatMap((k) => (r[k].sources ?? []).map((s) => ({ ...s, cell: k }))),
    { ...r.contractor_page_heading, cell: 'contractor_page' },
    ...TRADES.flatMap((t) => (r.trade_pages[t].sources ?? []).map((s) => ({ ...s, cell: t }))),
  ];
};
