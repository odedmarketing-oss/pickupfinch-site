// Fact-check pre-pass (Plan 213ie-5, 213ie-6; Oded's OK 2026-12-16). Code only, no model.
// For a pull request: takes every stored quote the branch ADDS or CHANGES in data/*.json (a row counts as unchanged
// only if the base branch has a row with the same source URL, quote, method and read date), opens each source page
// once and prints per row: MATCH (the quote is on the page word for word right now; spaces ignored, case kept),
// NOT ON PAGE, COULD NOT READ (robots.txt, HTTP error, bot check: never worked around), NOT TEXT (image, logo,
// screenshot, hand calculation) or NO QUOTE (a "not stated" cell).
// It is a reading aid for the fact-checker (pickupfinch-ops skills/pickupfinch-fact-checker): the checker may take
// MATCH rows as read, except rows on the medical, dental and legal files, a sample of the MATCH rows, and everything
// that is not a quote (silence cells, computed numbers, dates, page facts). A text match can be fooled (the quoted
// sentence stays while the real price changes elsewhere on the page), which is why the sample and the exceptions exist.
// It never blocks, edits, commits or merges. Exit 0 = ran; 2 = could not run.
//
// Usage: node scripts/factcheck-prepass.mjs [--base origin/main] [--dir data] [--report path.md] [--gap-ms 2000]
//        [--concurrency 3] [--limit-pages N]
//        tests only: [--base-dir <folder with the base data files>] [--pages-json file]
import { readdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from './lib/site.mjs';
import { collectRows, NON_TEXT_METHODS, pageKey, normalize, strictMatch, scanDates } from './lib/ledger-dates.mjs';

const A = parseArgs(process.argv.slice(2), { base: 'origin/main', dir: 'data', 'gap-ms': '2000', concurrency: '3' });
export const REGULATED_FILES = new Set(['medical-proof.json', 'dental-proof.json', 'legal-proof.json']);
const SAMPLE_EVERY = 5, SAMPLE_MIN = 5;

function baseText(name) {
  if (typeof A['base-dir'] === 'string') { const p = join(A['base-dir'], name); return existsSync(p) ? readFileSync(p, 'utf8') : null; }
  try { return execFileSync('git', ['show', `${A.base}:${A.dir}/${name}`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
}
function rowsOf(text, name) {
  const data = JSON.parse(text);
  const dates = scanDates(text);
  return collectRows(data, name).map((r) => ({ ...r, date: r.date_path ? dates.get(r.date_path)?.value ?? null : null }));
}
const sig = (r) => JSON.stringify([r.url, r.quote, r.method, r.date]);

// ---------- which rows changed ----------
const changed = [];
let total = 0;
for (const name of readdirSync(A.dir).filter((n) => n.endsWith('.json') && !n.endsWith('.schema.json')).sort()) {
  const text = readFileSync(join(A.dir, name), 'utf8');
  let head;
  try { head = rowsOf(text, name); } catch (e) { console.error(`${name}: not valid JSON (${e.message})`); process.exit(2); }
  total += head.length;
  const bt = baseText(name);
  const have = new Map(); // signature -> count on the base branch
  if (bt != null) { try { for (const r of rowsOf(bt, name)) have.set(sig(r), (have.get(sig(r)) || 0) + 1); } catch {} }
  for (const r of head) {
    const s = sig(r);
    if (have.get(s) > 0) { have.set(s, have.get(s) - 1); continue; }
    changed.push(r);
  }
}

// ---------- read ----------
const readable = changed.filter((r) => typeof r.quote === 'string' && !NON_TEXT_METHODS.has(r.method));
let pageList = [...new Set(readable.map((r) => pageKey(r.url)))];
if (A['limit-pages']) pageList = pageList.slice(0, Number(A['limit-pages']));
let pages = new Map();
if (typeof A['pages-json'] === 'string') {
  const given = JSON.parse(readFileSync(A['pages-json'], 'utf8'));
  for (const u of pageList) pages.set(u, u in given ? { ok: true, text: given[u] } : { ok: false, reason: 'page not given' });
} else if (pageList.length) {
  const { readPages } = await import('./lib/page-reader.mjs');
  pages = await readPages(pageList, { gapMs: Number(A['gap-ms']), concurrency: Number(A.concurrency) });
}
for (const p of pages.values()) if (p.ok) { p.text = normalize(p.text); p.squashed = p.text.replace(/ /g, ''); }

// ---------- verdicts ----------
const verdict = (r) => {
  if (typeof r.quote !== 'string') return ['NO QUOTE', 'a silence cell: the checker reads the page'];
  if (NON_TEXT_METHODS.has(r.method)) return ['NOT TEXT', `${r.method}: the checker reads it`];
  const p = pages.get(pageKey(r.url));
  if (!p) return ['COULD NOT READ', 'page not read in this run'];
  if (!p.ok) return ['COULD NOT READ', p.reason || 'no reason given'];
  return strictMatch(r.quote, p.text, p.squashed) ? ['MATCH', ''] : ['NOT ON PAGE', 'not on the page word for word'];
};
const rows = changed.map((r) => { const [v, note] = verdict(r); return { ...r, v, note, regulated: REGULATED_FILES.has(r.file) }; });
// Sample of MATCH rows on non-regulated files that the checker still reads itself: every 5th, at least 5 (or all).
const free = rows.filter((r) => r.v === 'MATCH' && !r.regulated);
const want = Math.min(free.length, Math.max(SAMPLE_MIN, Math.ceil(free.length / SAMPLE_EVERY)));
const step = free.length / (want || 1);
for (let i = 0; i < want; i++) free[Math.min(free.length - 1, Math.floor(i * step))].sample = true;

const count = (v) => rows.filter((r) => r.v === v).length;
const skip = rows.filter((r) => r.v === 'MATCH' && !r.regulated && !r.sample).length;
const cut = (s, n) => { const t = String(s ?? '').replace(/\|/g, '\\|').replace(/\s+/g, ' '); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const lines = [
  `Fact-check pre-pass (base ${typeof A['base-dir'] === 'string' ? 'folder' : A.base})`,
  '',
  `Stored quotes on this branch: ${total}. Added or changed: ${rows.length}. Pages opened: ${pageList.length}.`,
  `MATCH ${count('MATCH')} | NOT ON PAGE ${count('NOT ON PAGE')} | COULD NOT READ ${count('COULD NOT READ')} | NOT TEXT ${count('NOT TEXT')} | NO QUOTE ${count('NO QUOTE')}`,
  `The checker may take ${skip} MATCH rows as read. It still reads: every row marked "checker reads" below, and everything that is not a quote (silence, computed numbers, dates, page facts).`,
  '',
];
if (rows.length) {
  lines.push('| file | path | source | quote | result | checker reads? | note |', '|---|---|---|---|---|---|---|');
  for (const r of rows) {
    const reads = r.v !== 'MATCH' ? 'yes' : r.regulated ? 'yes (regulated file)' : r.sample ? 'yes (sample)' : 'no';
    lines.push(`| ${r.file} | ${r.path} | ${r.url} | ${cut(r.quote, 90)} | ${r.v} | ${reads} | ${cut(r.note, 80)} |`);
  }
}
const report = lines.join('\n') + '\n';
console.log(report);
if (typeof A.report === 'string') writeFileSync(A.report, report);
if (process.env.GITHUB_STEP_SUMMARY) { try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, report.slice(0, 900000)); } catch {} }
process.exit(0);
