// PickupFinch Missed-Call Source Check (page /missed-call-statistics/, brief D123; D124 Claude delegated 2026-12-10).
// Part 1: data/stats-proof.json (one row per figure, each read on the measuring organisation's own page).
// Part 2: PickupFinch Answering Price Index, computed here from the same sets and engines as the AI vs human page
// (src/lib/aivshuman.mjs: AI receptionists from data/ai-receptionist.json, live answering services from data/vendors.json).
// Nothing numeric is typed into the page (skill Rule 17).
import statsFile from '../../data/stats-proof.json' with { type: 'json' };
import { SCENARIOS } from './ledger.mjs';
import { aiTable, liveTable, inHouse } from './aivshuman.mjs';

export const ST = statsFile;
export const KINDS = { measured: 'Measured calls', survey: 'Survey', official: 'Official data' };
export const VERDICTS = { primary: 'Primary source found and read' };

const cents = (x) => Math.round(x * 100) / 100;
export function median(xs) {
  const a = [...xs].sort((p, q) => p - q);
  if (!a.length) throw new Error('median of nothing');
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : cents((a[m - 1] + a[m]) / 2);
}

// One group at one scenario: lowest low end, median of low ends to median of high ends, how many services.
function groupAt(table, C) {
  const rows = Object.values(table).map((v) => v[C]);
  if (rows.some((c) => !c.computable)) throw new Error('price index: a service in the group is not computable');
  return {
    count: rows.length,
    lowest: Math.min(...rows.map((c) => c.low)),
    medLow: median(rows.map((c) => c.low)),
    medHigh: median(rows.map((c) => c.high)),
    highest: Math.max(...rows.map((c) => c.high)),
  };
}

export function priceIndex() {
  const ai = aiTable(), live = liveTable();
  return {
    names: { ai: Object.keys(ai), live: Object.keys(live) },
    ai: Object.fromEntries(SCENARIOS.map((C) => [C, groupAt(ai, C)])),
    live: Object.fromEntries(SCENARIOS.map((C) => [C, groupAt(live, C)])),
    inHouse: inHouse(),
  };
}

// Every figure row must carry a source page, a dated quote for the figure, its sample and its published date (Rule 11).
export function statsProblems(data = statsFile) {
  const bad = [];
  const dated = (s) => s && s.quote && /^\d{4}-\d{2}-\d{2}$/.test(s.date || '');
  const ids = new Set();
  for (const f of data.figures) {
    if (ids.has(f.id)) bad.push(`duplicate ${f.id}`);
    ids.add(f.id);
    if (!KINDS[f.kind]) bad.push(`${f.id} kind`);
    if (!VERDICTS[f.verdict]) bad.push(`${f.id} verdict`);
    if (!/^https:\/\//.test(f.url || '')) bad.push(`${f.id} url`);
    for (const k of ['headline', 'claim', 'who', 'who_is', 'sample', 'published']) if (!f[k]) bad.push(`${f.id} ${k}`);
    for (const field of ['figure', 'sample', 'published']) if (!f.quotes.some((q) => q.field === field && dated(q))) bad.push(`${f.id} no dated ${field} quote`);
    if ((f.more ?? []).length && !f.quotes.some((q) => q.field === 'more')) bad.push(`${f.id} extra figures without a quote`);
    for (const q of f.quotes) if (!dated(q)) bad.push(`${f.id} quote`);
    if (!f.quotes.find((q) => q.field === 'figure').quote.includes(f.headline))bad.push(`${f.id} headline not in its quote`);
  }
  for (const u of data.untraced) for (const s of u.seen) if (!dated(s) || !s.url) bad.push(`untraced ${u.claim}`);
  for (const m of data.misdated) {
    if (!ids.has(m.source_id)) bad.push(`misdated ${m.figure} source`);
    for (const s of m.seen) if (!dated(s) || !s.url) bad.push(`misdated ${m.figure} seen`);
  }
  return bad;
}
