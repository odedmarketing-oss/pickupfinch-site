// PickupFinch Remote Receptionist Location Table (page #13 asset): helpers and the asset gate.
// Data: data/remote-proof.json (brief D119, Claude delegated, 2026-12-09; vendor reads Plan LATEST 213gq).
// Cells per vendor: (a) based (where the people answering are based), (b) workplace (home, office or call center),
// (c) hiring (where the vendor hires receptionists). Gate (brief D119): stated cells in (a), (b) and (c) >= half of
// all; vendor silence is "not stated" and does not count.
import rvFile from '../../data/remote-proof.json' with { type: 'json' };

export const RV = rvFile;
export const GATE_SHARE = 0.5;
export const CELLS = ['based', 'workplace', 'hiring'];
export const GATE_CELLS = ['based', 'workplace', 'hiring'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const rvRow = (vendor, data = rvFile) => data.vendors.find((v) => v.vendor === vendor);
export const cellChecked = (c) => Boolean(c && c.status !== 'not_stated' && (c.sources ?? []).length > 0);

export function rvGate(data = rvFile) {
  const checked = data.vendors.reduce((n, r) => n + GATE_CELLS.filter((k) => cellChecked(r[k])).length, 0);
  const total = data.vendors.length * GATE_CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Every quote carries url, words and a YYYY-MM-DD date (Rule 11); "not stated" lists the pages read; a stated cell
// has a quote; every quote's page is in the vendor's list of pages read. Returns a list of problems.
export function rvProblems(data = rvFile) {
  const bad = [];
  for (const v of data.vendors) {
    if (!v.main_page || !(v.pages ?? []).includes(v.main_page)) bad.push(`${v.vendor} main_page`);
    if (!['live', 'ai', 'hybrid'].includes(v.type)) bad.push(`${v.vendor} type`);
    for (const k of CELLS) {
      const c = v[k];
      if (!c) { bad.push(`${v.vendor} ${k} missing`); continue; }
      for (const s of c.sources ?? []) {
        if (!s.url || !s.quote || !ISO.test(s.date || '')) bad.push(`${v.vendor} ${k} quote`);
        else if (!(v.pages ?? []).includes(s.url)) bad.push(`${v.vendor} ${k}: ${s.url} is not in the pages read`);
      }
      if (c.status === 'not_stated' && !(c.pages_checked ?? []).length) bad.push(`${v.vendor} ${k}: "not stated" without the pages read`);
      if (c.status !== 'not_stated' && !(c.sources ?? []).length) bad.push(`${v.vendor} ${k}: "${c.status}" without a quote`);
    }
  }
  for (const x of data.excluded ?? []) if (!x.reason || !(x.pages_checked ?? []).length || !ISO.test(x.date || '')) bad.push(`excluded ${x.vendor}`);
  // a discrepancy is two of the vendor's own pages, or two parts of one page, that say different things
  for (const x of data.discrepancies ?? []) if (!(x.urls ?? []).length || ((x.urls ?? []).length < 2 && (x.quotes ?? []).length < 2) || !ISO.test(x.date || '')) bad.push(`discrepancy ${x.vendor}`);
  return bad;
}

// All quotes of one vendor, cell by cell, in data order.
export const quotesOf = (vendor, data = rvFile) => {
  const r = rvRow(vendor, data);
  return CELLS.flatMap((k) => (r[k].sources ?? []).map((s) => ({ ...s, cell: k })));
};
