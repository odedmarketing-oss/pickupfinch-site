// PickupFinch Emergency Escalation Table (page #12 asset): helpers and the asset gate.
// Data: data/emergency-proof.json (brief D92, Claude delegated, 2026-12-05; vendor reads Plan LATEST 213cm).
// Cells per vendor: (a) who_decides, (b) reach, (c) no_answer, (d) dispatch_plans, (e) transfer_billing.
// Gate (brief D92): count the verifiable cells in (b), (c) and (e). A cell counts only when it is stated with at least
// one quote from the vendor's own pages; vendor silence is shown as "not stated" and does not count. The page build
// fails if fewer than half are verifiable.
import emFile from '../../data/emergency-proof.json' with { type: 'json' };

export const EM = emFile;
export const GATE_SHARE = 0.5;
export const CELLS = ['who_decides', 'reach', 'no_answer', 'dispatch_plans', 'transfer_billing'];
export const GATE_CELLS = ['reach', 'no_answer', 'transfer_billing'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const emRow = (vendor, data = emFile) => data.vendors.find((v) => v.vendor === vendor);
export const cellChecked = (c) => Boolean(c && c.status !== 'not_stated' && (c.sources ?? []).length > 0);

export function emGate(data = emFile) {
  const checked = data.vendors.reduce((n, r) => n + GATE_CELLS.filter((k) => cellChecked(r[k])).length, 0);
  const total = data.vendors.length * GATE_CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Every quote carries url, words and a YYYY-MM-DD date (Rule 11); "not stated" lists the pages read; "stated" has a
// quote; every quote's page is in the vendor's list of pages read. Returns a list of problems.
export function emProblems(data = emFile) {
  const bad = [];
  for (const v of data.vendors) {
    if (!v.emergency_page || !(v.pages ?? []).includes(v.emergency_page)) bad.push(`${v.vendor} emergency_page`);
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
  for (const x of data.discrepancies ?? []) if ((x.urls ?? []).length < 2 || !ISO.test(x.date || '')) bad.push(`discrepancy ${x.vendor}`);
  return bad;
}

// All quotes of one vendor, cell by cell, in data order.
export const quotesOf = (vendor, data = emFile) => {
  const r = emRow(vendor, data);
  return CELLS.flatMap((k) => (r[k].sources ?? []).map((s) => ({ ...s, cell: k })));
};
