// Dental HIPAA, BAA and Software Proof Table (page #7 asset): helpers and the asset gate.
// Data: data/dental-proof.json (decisions D34 A1 and D36 A1, Claude delegated, 2026-11-30).
// A cell counts as checked only when it rests on a quote from the vendor's own site.
// Vendor silence ("not_stated") and a BAA we did not find ("not_found") are shown as such and do not count.
// The page build fails if fewer than half of the cells are checked.
import dentalFile from '../../data/dental-proof.json' with { type: 'json' };

export const DENTAL = dentalFile;
export const SOFTWARE = dentalFile.software_names;
export const GATE_SHARE = 0.5;
export const CELLS = ['hipaa', 'baa', 'software', 'emergency'];
const SILENT = new Set(['not_stated', 'not_found']);

export const dRow = (vendor, data = dentalFile) => data.vendors.find((v) => v.vendor === vendor);
export const cellChecked = (c) => Boolean(c && !SILENT.has(c.status) && (c.sources ?? []).length > 0);

export function dentalGate(data = dentalFile) {
  const checked = data.vendors.reduce((n, r) => n + CELLS.filter((k) => cellChecked(r[k])).length, 0);
  const total = data.vendors.length * CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Official lists that name a vendor, and lists we could not read.
export const listedOn = (vendor, data = dentalFile) => data.official_lists.filter((l) => l.listed.some((x) => x.vendor === vendor)).map((l) => l.software);
export const noDentalPage = (vendor, data = dentalFile) => (data.no_dental_page ?? []).find((x) => x.vendor === vendor);
export const unreadableLists = (data = dentalFile) => data.official_lists.filter((l) => l.status !== 'read');

// Every quote must carry url, quote and date (Rule 11). Returns a list of problems.
export function dentalProblems(data = dentalFile) {
  const bad = [];
  const dated = (s) => s && s.url && s.quote && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '');
  if (!dated(data.hhs)) bad.push('hhs quote');
  for (const l of data.official_lists) {
    if (!l.url || !/^\d{4}-\d{2}-\d{2}$/.test(l.date || '')) bad.push(`${l.name} url/date`);
    if (!data.software_names.includes(l.software)) bad.push(`${l.name} software`);
    if (!['read', 'not_readable'].includes(l.status)) bad.push(`${l.name} status`);
  }
  // services left off this page because their own site has no dental page (213gv: read date kept in data, not page text)
  for (const x of data.no_dental_page ?? []) {
    if (!x.vendor || !x.url || !x.finding || !/^\d{4}-\d{2}-\d{2}$/.test(x.date || '')) bad.push(`${x.vendor ?? 'no_dental_page entry'} url/date/finding`);
  }
  for (const v of data.vendors) {
    if (!(v.pages ?? []).length) bad.push(`${v.vendor} pages`);
    for (const k of [...CELLS, 'pricing', 'service_type', 'related']) {
      for (const s of v[k]?.sources ?? []) if (!dated(s)) bad.push(`${v.vendor} ${k}`);
    }
    for (const k of CELLS) if (!v[k]?.status) bad.push(`${v.vendor} ${k} status`);
    if (v.software?.status === 'named') for (const n of v.software.names) if (!data.software_names.includes(n)) bad.push(`${v.vendor} software name ${n}`);
    // a vendor that names dental software must be checked on every maker's list for that software
    for (const n of v.software?.status === 'named' ? v.software.names : []) {
      const l = data.official_lists.find((x) => x.software === n);
      if (!l || !l.checked_for.includes(v.vendor)) bad.push(`${v.vendor} not checked on the ${n} list`);
    }
  }
  return bad;
}
