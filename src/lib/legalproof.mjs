// Legal Intake Proof Table (page #8 asset): helpers and the asset gate.
// Data: data/legal-proof.json (decisions D43 A1, D44 A1, D45 A1, Claude delegated, 2026-12-01).
// A cell counts as checked only when it rests on a quote from the vendor's own site.
// Vendor silence ("not_stated") is shown as such and does not count. The page build fails if fewer than half are checked.
import legalFile from '../../data/legal-proof.json' with { type: 'json' };

export const LEGAL = legalFile;
export const SOFTWARE = legalFile.software_names;
export const GATE_SHARE = 0.5;
export const CELLS = ['intake', 'conflict', 'software', 'bilingual'];
const SILENT = new Set(['not_stated']);

export const lRow = (vendor, data = legalFile) => data.vendors.find((v) => v.vendor === vendor);
export const cellChecked = (c) => Boolean(c && !SILENT.has(c.status) && (c.sources ?? []).length > 0);

export function legalGate(data = legalFile) {
  const checked = data.vendors.reduce((n, r) => n + CELLS.filter((k) => cellChecked(r[k])).length, 0);
  const total = data.vendors.length * CELLS.length;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Makers' lists that name a vendor, and the software a vendor names that we did not check on a maker's list.
export const listedOn = (vendor, data = legalFile) => data.official_lists.filter((l) => l.listed.some((x) => x.vendor === vendor)).map((l) => l.software);
export const checkedOn = (vendor, data = legalFile) => data.official_lists.filter((l) => l.checked_for.includes(vendor)).map((l) => l.software);
export const uncheckedNames = (vendor, data = legalFile) => {
  const r = lRow(vendor, data);
  const lists = new Set(data.official_lists.map((l) => l.software));
  return r.software.status === 'named' ? r.software.names.filter((n) => !lists.has(n)) : [];
};

// Every quote must carry url, quote and date (Rule 11). Returns a list of problems.
export function legalProblems(data = legalFile) {
  const bad = [];
  const dated = (s) => s && s.url && s.quote && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '');
  const STATUS = { intake: ['stated', 'not_stated'], conflict: ['stated', 'not_stated'], software: ['named', 'not_stated'], bilingual: ['stated', 'not_stated'], staff: ['legal_only', 'legal_trained', 'not_stated'] };
  for (const l of data.official_lists) {
    if (!l.url || !/^\d{4}-\d{2}-\d{2}$/.test(l.date || '')) bad.push(`${l.name} url/date`);
    if (!data.software_names.includes(l.software)) bad.push(`${l.name} software`);
    if (l.status !== 'read') bad.push(`${l.name} status`);
    for (const x of l.listed) if (!l.checked_for.includes(x.vendor)) bad.push(`${l.name} lists ${x.vendor} but it is not in checked_for`);
  }
  for (const v of data.vendors) {
    if (!(v.pages ?? []).length) bad.push(`${v.vendor} pages`);
    for (const k of [...CELLS, 'staff', 'pricing', 'service_type', 'related']) {
      for (const s of v[k]?.sources ?? []) if (!dated(s)) bad.push(`${v.vendor} ${k}`);
    }
    for (const k of [...CELLS, 'staff']) if (!STATUS[k].includes(v[k]?.status)) bad.push(`${v.vendor} ${k} status`);
    if (v.software.status === 'named') {
      if (!v.software.names.length) bad.push(`${v.vendor} software names empty`);
      for (const n of v.software.names) if (!data.software_names.includes(n)) bad.push(`${v.vendor} software name ${n}`);
      // a vendor that names a listed maker's software must be checked on that maker's list
      for (const n of v.software.names) {
        const l = data.official_lists.find((x) => x.software === n);
        if (l && !l.checked_for.includes(v.vendor)) bad.push(`${v.vendor} not checked on the ${n} list`);
      }
    }
  }
  // a vendor checked on a list must actually name that software
  for (const l of data.official_lists) for (const v of l.checked_for) {
    const r = data.vendors.find((x) => x.vendor === v);
    if (!r || r.software.status !== 'named' || !r.software.names.includes(l.software)) bad.push(`${l.name} checked ${v}, which does not name ${l.software}`);
  }
  return bad;
}
