// PickupFinch Medical On-Call Proof Table (page #5 asset): helpers and the asset gate.
// Data: data/medical-proof.json (brief D120, Claude delegated, 2026-12-09; vendor reads Plan LATEST 213gr-2).
// Cells per vendor: hipaa (what it says about HIPAA), baa (a Business Associate Agreement), oncall (how urgent calls
// reach the on-call clinician), delivery (how patient messages reach the practice). Gate (brief D120): stated cells
// >= half of all; vendor silence ("not_stated") and a BAA we did not find ("not_found") do not count.
// Vendor statements only; no compliance verdicts (skill Rule 18).
import medFile from '../../data/medical-proof.json' with { type: 'json' };

export const MED = medFile;
export const GATE_SHARE = 0.5;
export const CELLS = ['hipaa', 'baa', 'oncall', 'delivery'];
const SILENT = new Set(['not_stated', 'not_found']);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const mRow = (vendor, data = medFile) => data.vendors.find((v) => v.vendor === vendor);
export const cellChecked = (c) => Boolean(c && !SILENT.has(c.status) && (c.sources ?? []).length > 0);

export function medGate(data = medFile) {
  const checked = data.vendors.reduce((n, r) => n + CELLS.filter((k) => cellChecked(r[k])).length, 0);
  const total = data.vendors.length * CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Every quote carries url, words and a YYYY-MM-DD date (Rule 11); silence lists the pages read; a stated cell has a
// quote; every quote's page is in the vendor's list of pages read; "not_found" is only for the BAA. Returns problems.
export function medProblems(data = medFile) {
  const bad = [];
  const dated = (s) => s && s.url && s.quote && ISO.test(s.date || '');
  if (!dated(data.hhs) || !data.hhs.reviewed) bad.push('hhs quote');
  if (!dated(data.mas) || !data.mas.site) bad.push('mas quote');
  for (const v of data.vendors) {
    if (!v.main_page || !(v.pages ?? []).includes(v.main_page)) bad.push(`${v.vendor} main_page`);
    if (!['live', 'ai', 'hybrid'].includes(v.type)) bad.push(`${v.vendor} type`);
    for (const k of CELLS) {
      const c = v[k];
      if (!c || !c.status) { bad.push(`${v.vendor} ${k} missing`); continue; }
      if (c.status === 'not_found' && k !== 'baa') bad.push(`${v.vendor} ${k}: "not found" is only for the BAA`);
      for (const s of c.sources ?? []) {
        if (!dated(s)) bad.push(`${v.vendor} ${k} quote`);
        else if (!(v.pages ?? []).includes(s.url)) bad.push(`${v.vendor} ${k}: ${s.url} is not in the pages read`);
      }
      if (SILENT.has(c.status) && !(c.pages_checked ?? []).length) bad.push(`${v.vendor} ${k}: "${c.status}" without the pages read`);
      if (!SILENT.has(c.status) && !(c.sources ?? []).length) bad.push(`${v.vendor} ${k}: "${c.status}" without a quote`);
    }
  }
  for (const x of data.excluded ?? []) if (!x.reason || !(x.pages_checked ?? []).length || !ISO.test(x.date || '')) bad.push(`excluded ${x.vendor}`);
  for (const x of data.discrepancies ?? []) if (!(x.urls ?? []).length || !ISO.test(x.date || '')) bad.push(`discrepancy ${x.vendor}`);
  return bad;
}

// All quotes of one vendor, cell by cell, in data order.
export const quotesOf = (vendor, data = medFile) => {
  const r = mRow(vendor, data);
  return CELLS.flatMap((k) => (r[k].sources ?? []).map((s) => ({ ...s, cell: k })));
};
