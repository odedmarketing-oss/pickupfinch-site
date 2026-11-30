// Property Management Software and Emergency Proof Table (page #6 asset): helpers and the asset gate.
// Data: data/pm-proof.json (decision D31 A1, Claude delegated, 2026-11-30).
// A cell counts as checked only when it rests on a quote from the vendor's own property-management page.
// Vendor silence is shown as "not stated" and does not count. The page build fails if fewer than half are checked.
import pmFile from '../../data/pm-proof.json' with { type: 'json' };

export const PM = pmFile;
export const PMS = pmFile.pms_names;
export const GATE_SHARE = 0.5;
export const CELLS = ['pms', 'emergency', 'leasing'];

export const pmRow = (vendor) => pmFile.vendors.find((v) => v.vendor === vendor);
export const cellChecked = (c) => Boolean(c && c.status !== 'not_stated' && (c.sources ?? []).length > 0);

export function pmGate(data = pmFile) {
  const checked = data.vendors.reduce((n, r) => n + CELLS.filter((k) => cellChecked(r[k])).length, 0);
  const total = data.vendors.length * CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Official lists that name a vendor (by PMS name).
export const listedOn = (vendor, data = pmFile) => data.official_lists.filter((l) => l.listed.some((x) => x.vendor === vendor)).map((l) => l.pms);

// Every quote must carry url, quote and date (Rule 11). Returns a list of problems.
export function pmProblems(data = pmFile) {
  const bad = [];
  for (const l of data.official_lists) {
    if (!l.url || !/^\d{4}-\d{2}-\d{2}$/.test(l.date || '')) bad.push(`${l.name} url/date`);
    if (!data.pms_names.includes(l.pms)) bad.push(`${l.name} pms`);
  }
  for (const v of data.vendors) {
    if (!v.page) bad.push(`${v.vendor} page`);
    for (const k of [...CELLS, 'pricing', 'service_type']) {
      for (const s of v[k]?.sources ?? []) if (!s.url || !s.quote || !/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) bad.push(`${v.vendor} ${k}`);
    }
    for (const n of v.pms?.names ?? []) if (!data.pms_names.includes(n)) bad.push(`${v.vendor} pms name ${n}`);
  }
  return bad;
}
