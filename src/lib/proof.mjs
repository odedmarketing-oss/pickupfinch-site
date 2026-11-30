// Plumbing Integration and Dispatch Proof Table (page #3 asset): helpers and the asset gate.
// Data: data/plumbing-proof.json. Gate rule (brief #3, decision D16 A2, Oded 2026-11-30):
// a cell is checked only when it rests on the vendor's own page or an official complete list;
// vendor silence is shown as "not stated" but not counted. The page build fails if fewer than half are checked.
import proofFile from '../../data/plumbing-proof.json' with { type: 'json' };

export const PROOF = proofFile;
export const GATE_SHARE = 0.5;

const listById = (id) => proofFile.official_lists.find((l) => l.id === id);

// The three gate columns per vendor: (b) method per own docs, (c) official marketplace list, (d) dispatch terms.
// (c) counts only against a list marked complete: the ServiceTitan Marketplace (all partners read, 2026-11-30).
export const COUNTED_LIST = 'servicetitan_marketplace';
export function gateCells(row, lists = proofFile.official_lists) {
  const st = lists.find((l) => l.id === COUNTED_LIST);
  return {
    method: row.method?.status === 'stated' && row.method.sources.length > 0,
    list: Boolean(st && st.complete && ['listed', 'not_listed'].includes(row.servicetitan_list)),
    dispatch: row.dispatch?.status === 'stated' && row.dispatch.sources.length > 0,
  };
}

export function gateCount(data = proofFile) {
  const cells = data.vendors.map((r) => gateCells(r, data.official_lists));
  const checked = cells.reduce((n, c) => n + Number(c.method) + Number(c.list) + Number(c.dispatch), 0);
  const total = data.vendors.length * 3;
  return { checked, total, pass: total > 0 && checked / total >= GATE_SHARE };
}

// Every quote must carry url, quote and date (Rule 11). Returns a list of problems.
export function quoteProblems(data = proofFile) {
  const bad = [];
  const all = [
    ...data.official_lists.flatMap((l) => l.quotes.map((s) => [l.name, s])),
    ...data.vendors.flatMap((v) => ['fsm_claimed', 'method', 'dispatch', 'script'].flatMap((k) => (v[k]?.sources ?? []).map((s) => [`${v.vendor} ${k}`, s]))),
    ...data.vendors.flatMap((v) => (v.notes_sources ?? []).map((s) => [`${v.vendor} notes_sources`, s])),
    ...data.fsm_builtins.flatMap((b) => b.sources.map((s) => [b.product, s])),
  ];
  for (const [where, s] of all) if (!s.url || !s.quote || !/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) bad.push(where);
  for (const v of data.vendors) {
    for (const k of ['fsm_claimed', 'method', 'dispatch']) {
      const c = v[k];
      if (c?.status === 'not_stated' && !(c.checked?.length)) bad.push(`${v.vendor} ${k}: "not stated" without the pages read`);
      if (c?.status === 'stated' && !c.sources.length) bad.push(`${v.vendor} ${k}: "stated" without a quote`);
    }
  }
  return bad;
}

export const servicetitanList = () => listById(COUNTED_LIST);
export const servicetitanHelpList = () => listById('servicetitan');
export const proofRow = (vendor) => proofFile.vendors.find((v) => v.vendor === vendor);
